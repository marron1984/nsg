/**
 * 08_dashboard.gs
 * 介護施設 入居問合せ管理システム - 集計関数
 *
 * dashboard シートには QUERY 式を配置済（01_setup.gs の buildDashboard_）。
 * このファイルでは、関数として呼び出せる集計ユーティリティを提供する。
 * カスタムスクリプト関数としてセルから =sourceConversionRate("枝美面", 30) のように使うこともできる。
 *
 * テスト方法：
 *   1. データが入った状態で `function testAgg() { console.log(sourceConversionRate('枝美面', 30)); }`
 *   2. dashboard シートの QUERY が更新されることを確認
 */

/**
 * 紹介元別の成約率を計算する。
 * @param {string} source 紹介元（"枝美面"／"自社"／"その他"）
 * @param {number} [days] 直近 N 日に絞る（未指定なら全期間）
 * @return {{inquiries: number, closed: number, rate: number}}
 */
function sourceConversionRate(source, days) {
  const stats = collectStatusStats_(source, days);
  const rate = stats.inquiries === 0 ? 0 : Math.round(stats.closed / stats.inquiries * 1000) / 10;
  return { inquiries: stats.inquiries, closed: stats.closed, rate: rate };
}

/**
 * 紹介元別の平均滞留日数を計算する。
 * @param {string} source
 * @return {number} 平均日数
 */
function sourceAverageDuration(source) {
  const ss = SpreadsheetApp.getActive();
  const statusSh = ss.getSheetByName(SHEETS.STATUS);
  const masterSh = ss.getSheetByName(SHEETS.MASTER);
  const statusLast = statusSh.getLastRow();
  if (statusLast < 2) return 0;

  const masterMap = buildMasterSourceMap_(masterSh);
  const statusRows = statusSh.getRange(2, 1, statusLast - 1, STATUS_HEADERS.length).getValues();
  const durations = [];
  for (const r of statusRows) {
    const uid = r[STATUS_COL.USER_ID - 1];
    const inq = r[STATUS_COL.INQUIRY_DATE - 1];
    const mov = r[STATUS_COL.MOVE_ACTUAL_DATE - 1];
    if (!uid || !inq || !mov) continue;
    if (masterMap[uid] !== source) continue;
    const days = Math.round((mov.getTime() - inq.getTime()) / 86400000);
    if (days >= 0) durations.push(days);
  }
  if (durations.length === 0) return 0;
  return Math.round(durations.reduce((a, b) => a + b, 0) / durations.length * 10) / 10;
}

/**
 * ステータス別の現在人数を集計。
 * @return {Object<string, number>}
 */
function statusCounts() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEETS.STATUS);
  const last = sh.getLastRow();
  const counts = {};
  STATUS_VALUES.forEach(s => counts[s] = 0);
  if (last < 2) return counts;
  const values = sh.getRange(2, STATUS_COL.STATUS, last - 1, 1).getValues();
  for (const [v] of values) {
    const s = stripPrefix_(String(v));
    if (counts.hasOwnProperty(s)) counts[s]++;
  }
  return counts;
}

/**
 * 担当営業別の成約数を集計。
 * @return {Object<string, number>}
 */
function salesClosedCounts() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEETS.STATUS);
  const last = sh.getLastRow();
  const counts = {};
  if (last < 2) return counts;
  const values = sh.getRange(2, 1, last - 1, STATUS_HEADERS.length).getValues();
  for (const r of values) {
    const closed = r[STATUS_COL.CLOSED_FLAG - 1];
    const sales = r[STATUS_COL.SALES - 1] || '(担当未設定)';
    if (closed === true || closed === 'TRUE') {
      counts[sales] = (counts[sales] || 0) + 1;
    }
  }
  return counts;
}

/**
 * 内部集計：source 別＋期間別の問合せ／成約件数を返す。
 * @param {string} source
 * @param {number|undefined} days
 * @return {{inquiries: number, closed: number}}
 */
function collectStatusStats_(source, days) {
  const ss = SpreadsheetApp.getActive();
  const statusSh = ss.getSheetByName(SHEETS.STATUS);
  const masterSh = ss.getSheetByName(SHEETS.MASTER);
  const last = statusSh.getLastRow();
  let inquiries = 0, closed = 0;
  if (last < 2) return { inquiries: 0, closed: 0 };
  const masterMap = buildMasterSourceMap_(masterSh);
  const cutoff = days ? new Date(Date.now() - days * 86400000) : null;

  const rows = statusSh.getRange(2, 1, last - 1, STATUS_HEADERS.length).getValues();
  for (const r of rows) {
    const uid = r[STATUS_COL.USER_ID - 1];
    if (!uid) continue;
    if (masterMap[uid] !== source) continue;
    const inq = r[STATUS_COL.INQUIRY_DATE - 1];
    if (cutoff && (!(inq instanceof Date) || inq < cutoff)) continue;
    inquiries++;
    if (r[STATUS_COL.CLOSED_FLAG - 1] === true || r[STATUS_COL.CLOSED_FLAG - 1] === 'TRUE') closed++;
  }
  return { inquiries, closed };
}

/**
 * userId → 紹介元 のマップを構築。
 * @param {Sheet} masterSh
 * @return {Object<string, string>}
 */
function buildMasterSourceMap_(masterSh) {
  const last = masterSh.getLastRow();
  const map = {};
  if (last < 2) return map;
  const rows = masterSh.getRange(2, 1, last - 1, MASTER_HEADERS.length).getValues();
  for (const r of rows) {
    map[r[MASTER_COL.USER_ID - 1]] = r[MASTER_COL.SOURCE - 1];
  }
  return map;
}

/**
 * dashboard シートを再構築し、集計値をすべて書き込む。
 * @return {void}
 */
function refreshDashboard() {
  const ss = SpreadsheetApp.getActive();
  buildDashboard_(ss);
  const sh = ss.getSheetByName(SHEETS.DASHBOARD);
  sh.getRange('A2').setValue(`最終更新： ${Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd HH:mm')}`);

  writeSourceBlock_(sh, 6, undefined);   // 全期間
  writeSourceBlock_(sh, 13, 30);         // 30日
  writeSourceBlock_(sh, 20, 90);         // 90日
  writeStatusCounts_(sh, 6);
  writeSalesClosed_(sh, 6);
  writeAvgDuration_(sh, 27);
  writeStaleList_(sh, 34);
  writeWarningList_(sh, 34);

  console.log('refreshDashboard: 完了');
}

/**
 * 紹介元別の問合せ・成約・成約率ブロックを書き込む。
 * @param {Sheet} sh
 * @param {number} startRow
 * @param {number|undefined} days
 */
function writeSourceBlock_(sh, startRow, days) {
  sh.getRange(startRow, 1, 4, 4).clearContent();
  const out = [];
  for (const src of SOURCE_VALUES) {
    const stats = sourceConversionRate(src, days);
    out.push([src, stats.inquiries, stats.closed, stats.inquiries === 0 ? '' : `${stats.rate}%`]);
  }
  sh.getRange(startRow, 1, out.length, 4).setValues(out);
}

/**
 * ステータス別の現在人数ブロック。
 * @param {Sheet} sh
 * @param {number} startRow
 */
function writeStatusCounts_(sh, startRow) {
  sh.getRange(startRow, 6, STATUS_VALUES.length, 2).clearContent();
  const counts = statusCounts();
  const out = STATUS_VALUES.map(s => [s, counts[s] || 0]);
  sh.getRange(startRow, 6, out.length, 2).setValues(out);
}

/**
 * 担当営業別の成約数ブロック。
 * @param {Sheet} sh
 * @param {number} startRow
 */
function writeSalesClosed_(sh, startRow) {
  sh.getRange(startRow, 9, 30, 2).clearContent();
  const counts = salesClosedCounts();
  const out = Object.keys(counts).sort((a, b) => counts[b] - counts[a])
    .map(k => [k, counts[k]]);
  if (out.length === 0) {
    sh.getRange(startRow, 9).setValue('（成約案件なし）');
    return;
  }
  sh.getRange(startRow, 9, out.length, 2).setValues(out);
}

/**
 * 紹介元別 平均滞留日数ブロック。
 * @param {Sheet} sh
 * @param {number} startRow
 */
function writeAvgDuration_(sh, startRow) {
  sh.getRange(startRow, 1, SOURCE_VALUES.length, 2).clearContent();
  const out = SOURCE_VALUES.map(s => [s, sourceAverageDuration(s)]);
  sh.getRange(startRow, 1, out.length, 2).setValues(out);
}

/**
 * 停滞中案件一覧ブロック。
 * @param {Sheet} sh
 * @param {number} startRow
 */
function writeStaleList_(sh, startRow) {
  sh.getRange(startRow, 1, 100, 5).clearContent();
  const statusSh = SpreadsheetApp.getActive().getSheetByName(SHEETS.STATUS);
  const last = statusSh.getLastRow();
  if (last < 2) return;
  const rows = statusSh.getRange(2, 1, last - 1, STATUS_HEADERS.length).getValues();
  const stale = rows
    .filter(r => r[STATUS_COL.USER_ID - 1])
    .map(r => ({
      id: r[STATUS_COL.USER_ID - 1],
      name: r[STATUS_COL.NAME - 1],
      status: stripPrefix_(String(r[STATUS_COL.STATUS - 1])),
      sales: r[STATUS_COL.SALES - 1],
      days: Number(r[STATUS_COL.STALE_DAYS - 1]) || 0,
    }))
    .filter(o => o.days >= STALE_THRESHOLDS.YELLOW && o.status !== '入居済' && o.status !== 'キャンセル')
    .sort((a, b) => b.days - a.days);
  if (stale.length === 0) {
    sh.getRange(startRow, 1).setValue('停滞案件なし');
    return;
  }
  const out = stale.map(o => [o.id, o.name, o.status, o.sales, o.days]);
  sh.getRange(startRow, 1, out.length, 5).setValues(out);
}

/**
 * 要確認案件一覧ブロック。
 * @param {Sheet} sh
 * @param {number} startRow
 */
function writeWarningList_(sh, startRow) {
  sh.getRange(startRow, 7, 100, 4).clearContent();
  const statusSh = SpreadsheetApp.getActive().getSheetByName(SHEETS.STATUS);
  const last = statusSh.getLastRow();
  if (last < 2) return;
  const rows = statusSh.getRange(2, 1, last - 1, STATUS_HEADERS.length).getValues();
  const warns = rows
    .filter(r => r[STATUS_COL.USER_ID - 1] && r[STATUS_COL.CONFIDENCE_FLAG - 1] === true)
    .map(r => [
      r[STATUS_COL.USER_ID - 1],
      r[STATUS_COL.NAME - 1],
      stripPrefix_(String(r[STATUS_COL.STATUS - 1])),
      r[STATUS_COL.NEXT_ACTION - 1] || '',
    ]);
  if (warns.length === 0) {
    sh.getRange(startRow, 7).setValue('要確認案件なし');
    return;
  }
  sh.getRange(startRow, 7, warns.length, 4).setValues(warns);
}
