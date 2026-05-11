/**
 * 05_writer.gs
 * 介護施設 入居問合せ管理システム - スプレッドシート書き込み
 *
 * master／status／adl／history への書き込みを「全部成功か全部ロールバック」で実行する。
 * トランザクション風実装：書き込み前のスナップショット（行 index）を保持し、失敗時に追加行を削除する。
 *
 * テスト方法：
 *   `function testWrite() { const ext = {data:{...},lowFields:[],mediumFields:[]}; writeRecord(ext, {id:'x',subject:'x',from:'x',date:new Date(),body:''}, 'http://x'); }`
 */

/**
 * Claude 抽出結果と Gmail メタを使い、master／status／adl／history を更新する。
 * トランザクション風：失敗時は追加した行をロールバックする。
 * @param {{data: Object, lowFields: string[], mediumFields: string[]}} ext
 * @param {{id: string, subject: string, from: string, date: Date, body: string}} meta
 * @param {string} threadUrl
 * @return {{userId: string, isNew: boolean, oldStatus: string|null, newStatus: string}}
 */
function writeRecord(ext, meta, threadUrl) {
  const ss = SpreadsheetApp.getActive();
  const masterSh = ss.getSheetByName(SHEETS.MASTER);
  const statusSh = ss.getSheetByName(SHEETS.STATUS);
  const adlSh = ss.getSheetByName(SHEETS.ADL);
  const historySh = ss.getSheetByName(SHEETS.HISTORY);

  const snapshot = {
    masterRows: masterSh.getLastRow(),
    statusRows: statusSh.getLastRow(),
    adlRows: adlSh.getLastRow(),
    historyRows: historySh.getLastRow(),
    masterUpdate: null,
    statusUpdate: null,
    adlUpdate: null,
  };

  try {
    const lookup = findExistingUser(ext.data);
    let userId;
    let isNew;
    if (lookup) {
      userId = lookup.userId;
      isNew = false;
      snapshot.masterUpdate = { row: lookup.row, prev: masterSh.getRange(lookup.row, 1, 1, MASTER_HEADERS.length).getValues()[0] };
      updateMasterRow_(masterSh, lookup.row, ext.data, meta);
    } else {
      userId = generateUserId_(masterSh, meta.date);
      isNew = true;
      appendMasterRow_(masterSh, userId, ext.data, meta);
    }

    const statusResult = upsertStatusRow_(statusSh, userId, ext, meta, snapshot);
    upsertAdlRow_(adlSh, userId, ext.data);
    appendHistoryRow_(historySh, userId, ext.data, meta, threadUrl, statusResult);

    flagLowConfidence_(ext, statusSh, userId);

    console.log(`writeRecord: 成功 userId=${userId} isNew=${isNew} status=${statusResult.newStatus}`);
    return { userId: userId, isNew: isNew, oldStatus: statusResult.oldStatus, newStatus: statusResult.newStatus };
  } catch (e) {
    rollback_(snapshot);
    throw e;
  }
}

/**
 * 書き込みロールバック：snapshot 時点の行数を超える行を削除する。
 * @param {Object} snapshot
 */
function rollback_(snapshot) {
  const ss = SpreadsheetApp.getActive();
  truncate_(ss.getSheetByName(SHEETS.MASTER), snapshot.masterRows);
  truncate_(ss.getSheetByName(SHEETS.STATUS), snapshot.statusRows);
  truncate_(ss.getSheetByName(SHEETS.ADL), snapshot.adlRows);
  truncate_(ss.getSheetByName(SHEETS.HISTORY), snapshot.historyRows);
  if (snapshot.masterUpdate) {
    const sh = ss.getSheetByName(SHEETS.MASTER);
    sh.getRange(snapshot.masterUpdate.row, 1, 1, MASTER_HEADERS.length)
      .setValues([snapshot.masterUpdate.prev]);
  }
  if (snapshot.statusUpdate) {
    const sh = ss.getSheetByName(SHEETS.STATUS);
    sh.getRange(snapshot.statusUpdate.row, 1, 1, STATUS_HEADERS.length)
      .setValues([snapshot.statusUpdate.prev]);
  }
  if (snapshot.adlUpdate) {
    const sh = ss.getSheetByName(SHEETS.ADL);
    sh.getRange(snapshot.adlUpdate.row, 1, 1, ADL_HEADERS.length)
      .setValues([snapshot.adlUpdate.prev]);
  }
  console.log('rollback: 完了');
}

/**
 * シートの最終行を targetLastRow まで削減する。
 * @param {Sheet} sh
 * @param {number} targetLastRow
 */
function truncate_(sh, targetLastRow) {
  const current = sh.getLastRow();
  if (current > targetLastRow) {
    sh.deleteRows(targetLastRow + 1, current - targetLastRow);
  }
}

/**
 * master シートに新規行を追加する。
 * @param {Sheet} sh
 * @param {string} userId
 * @param {Object} d 抽出データ
 * @param {Object} meta
 */
function appendMasterRow_(sh, userId, d, meta) {
  const row = new Array(MASTER_HEADERS.length).fill('');
  row[MASTER_COL.USER_ID - 1] = userId;
  row[MASTER_COL.SEI - 1] = d.applicant.name_sei || '';
  row[MASTER_COL.MEI - 1] = d.applicant.name_mei || '';
  row[MASTER_COL.SEI_KANA - 1] = d.applicant.name_kana_sei || '';
  row[MASTER_COL.MEI_KANA - 1] = d.applicant.name_kana_mei || '';
  row[MASTER_COL.BIRTHDATE - 1] = d.applicant.birthdate || '';
  // 年齢は G 列の数式が自動計算（ARRAYFORMULA）
  row[MASTER_COL.AGE - 1] = '';
  row[MASTER_COL.GENDER - 1] = d.applicant.gender || '不明';
  row[MASTER_COL.ADDRESS - 1] = d.applicant.address || '';
  row[MASTER_COL.HOUSEHOLD - 1] = d.applicant.household || '不明';
  row[MASTER_COL.KP_NAME - 1] = d.key_person.name || '';
  row[MASTER_COL.KP_RELATION - 1] = d.key_person.relation || '';
  row[MASTER_COL.KP_PHONE - 1] = d.key_person.phone || '';
  row[MASTER_COL.KP_EMAIL - 1] = d.key_person.email || '';
  row[MASTER_COL.SECOND_NAME - 1] = d.second_contact.name || '';
  row[MASTER_COL.SECOND_PHONE - 1] = d.second_contact.phone || '';
  row[MASTER_COL.SOURCE - 1] = d.intake.source || 'その他';
  row[MASTER_COL.SOURCE_STAFF - 1] = d.intake.source_staff || '';
  row[MASTER_COL.REGISTERED_AT - 1] = new Date();
  row[MASTER_COL.MEMO - 1] = d.free_memo || '';

  sh.appendRow(row);
  // ARRAYFORMULA 列（年齢 G）を空にしてスピル可能にする
  sh.getRange(sh.getLastRow(), MASTER_COL.AGE).clearContent();
}

/**
 * master シートの既存行を更新する（空欄のみ埋める）。
 * @param {Sheet} sh
 * @param {number} row
 * @param {Object} d
 * @param {Object} meta
 */
function updateMasterRow_(sh, row, d, meta) {
  const range = sh.getRange(row, 1, 1, MASTER_HEADERS.length);
  const current = range.getValues()[0];
  const next = current.slice();

  const fill = (colIdx, newValue) => {
    if ((!current[colIdx] || current[colIdx] === '') && newValue) {
      next[colIdx] = newValue;
    }
  };
  fill(MASTER_COL.SEI - 1, d.applicant.name_sei);
  fill(MASTER_COL.MEI - 1, d.applicant.name_mei);
  fill(MASTER_COL.SEI_KANA - 1, d.applicant.name_kana_sei);
  fill(MASTER_COL.MEI_KANA - 1, d.applicant.name_kana_mei);
  fill(MASTER_COL.BIRTHDATE - 1, d.applicant.birthdate);
  if (!current[MASTER_COL.GENDER - 1] || current[MASTER_COL.GENDER - 1] === '不明') {
    fill(MASTER_COL.GENDER - 1, d.applicant.gender);
  }
  fill(MASTER_COL.ADDRESS - 1, d.applicant.address);
  if (!current[MASTER_COL.HOUSEHOLD - 1] || current[MASTER_COL.HOUSEHOLD - 1] === '不明') {
    fill(MASTER_COL.HOUSEHOLD - 1, d.applicant.household);
  }
  fill(MASTER_COL.KP_NAME - 1, d.key_person.name);
  fill(MASTER_COL.KP_RELATION - 1, d.key_person.relation);
  fill(MASTER_COL.KP_PHONE - 1, d.key_person.phone);
  fill(MASTER_COL.KP_EMAIL - 1, d.key_person.email);
  fill(MASTER_COL.SECOND_NAME - 1, d.second_contact.name);
  fill(MASTER_COL.SECOND_PHONE - 1, d.second_contact.phone);
  fill(MASTER_COL.MEMO - 1, d.free_memo);

  range.setValues([next]);
  // ARRAYFORMULA 列（年齢 G）を空にしてスピル復元
  sh.getRange(row, MASTER_COL.AGE).clearContent();
}

/**
 * status シートに行を追加または更新する。
 * @param {Sheet} sh
 * @param {string} userId
 * @param {{data: Object, lowFields: string[], mediumFields: string[]}} ext
 * @param {Object} meta
 * @param {Object} snapshot
 * @return {{oldStatus: string|null, newStatus: string, row: number}}
 */
function upsertStatusRow_(sh, userId, ext, meta, snapshot) {
  const found = findStatusRowByUserId(sh, userId);
  const newStatus = decideStatus(ext, found ? found.currentStatus : null);

  if (found) {
    snapshot.statusUpdate = {
      row: found.row,
      prev: sh.getRange(found.row, 1, 1, STATUS_HEADERS.length).getValues()[0],
    };
    updateStatusRow_(sh, found.row, ext.data, meta, newStatus);
    return { oldStatus: found.currentStatus, newStatus: newStatus, row: found.row };
  }
  appendStatusRow_(sh, userId, ext.data, meta, newStatus);
  return { oldStatus: null, newStatus: newStatus, row: sh.getLastRow() };
}

/**
 * status シートに新規行を追加。
 * @param {Sheet} sh
 * @param {string} userId
 * @param {Object} d
 * @param {Object} meta
 * @param {string} newStatus
 */
function appendStatusRow_(sh, userId, d, meta, newStatus) {
  const row = new Array(STATUS_HEADERS.length).fill('');
  row[STATUS_COL.USER_ID - 1] = userId;
  row[STATUS_COL.NAME - 1] = '';  // B 列は ARRAYFORMULA 担当
  row[STATUS_COL.STATUS - 1] = newStatus;
  row[STATUS_COL.INQUIRY_DATE - 1] = meta.date;
  applyDateForStatus_(row, newStatus, meta.date);
  if (d.intake.desired_move_in_date) row[STATUS_COL.MOVE_PLAN_DATE - 1] = d.intake.desired_move_in_date;
  row[STATUS_COL.FACILITY - 1] = d.intake.desired_facility || '未定';
  row[STATUS_COL.SALES - 1] = d.intake.source_staff || '';
  row[STATUS_COL.NEXT_ACTION - 1] = '';
  row[STATUS_COL.NEXT_DEADLINE - 1] = '';
  row[STATUS_COL.LAST_UPDATED - 1] = new Date();
  // P 列（停滞日数）, Q 列（成約フラグ）は ARRAYFORMULA 担当
  row[STATUS_COL.CONFIDENCE_FLAG - 1] = false;

  sh.appendRow(row);
  const r = sh.getLastRow();
  // ARRAYFORMULA 列（氏名 B、停滞日数 P、成約フラグ Q）を空にしてスピル可能にする
  sh.getRange(r, STATUS_COL.NAME).clearContent();
  sh.getRange(r, STATUS_COL.STALE_DAYS).clearContent();
  sh.getRange(r, STATUS_COL.CLOSED_FLAG).clearContent();
}

/**
 * status シートの既存行を更新（ステータスが進んだ場合のみ）。
 * @param {Sheet} sh
 * @param {number} row
 * @param {Object} d
 * @param {Object} meta
 * @param {string} newStatus
 */
function updateStatusRow_(sh, row, d, meta, newStatus) {
  const range = sh.getRange(row, 1, 1, STATUS_HEADERS.length);
  const cur = range.getValues()[0];
  cur[STATUS_COL.STATUS - 1] = newStatus;
  applyDateForStatus_(cur, newStatus, meta.date);
  if (d.intake.desired_move_in_date && !cur[STATUS_COL.MOVE_PLAN_DATE - 1]) {
    cur[STATUS_COL.MOVE_PLAN_DATE - 1] = d.intake.desired_move_in_date;
  }
  if (d.intake.desired_facility && cur[STATUS_COL.FACILITY - 1] === '未定') {
    cur[STATUS_COL.FACILITY - 1] = d.intake.desired_facility;
  }
  if (d.intake.source_staff && !cur[STATUS_COL.SALES - 1]) {
    cur[STATUS_COL.SALES - 1] = d.intake.source_staff;
  }
  cur[STATUS_COL.LAST_UPDATED - 1] = new Date();
  range.setValues([cur]);
  // ARRAYFORMULA 列の値を消去してスピル復元
  sh.getRange(row, STATUS_COL.NAME).clearContent();
  sh.getRange(row, STATUS_COL.STALE_DAYS).clearContent();
  sh.getRange(row, STATUS_COL.CLOSED_FLAG).clearContent();
}

/**
 * ステータスに応じて該当する日付列を埋める（既に値がある場合は上書きしない）。
 * @param {Array} row 1 行分の配列
 * @param {string} status
 * @param {Date} when
 */
function applyDateForStatus_(row, status, when) {
  const map = {
    '面談予定': STATUS_COL.MEETING_DATE,
    '面談済': STATUS_COL.MEETING_DATE,
    'アセスメント済': STATUS_COL.ASSESS_DATE,
    '重要事項説明済': STATUS_COL.EXPLAIN_DATE,
    '契約済': STATUS_COL.CONTRACT_DATE,
    '入居予定': STATUS_COL.MOVE_PLAN_DATE,
    '入居済': STATUS_COL.MOVE_ACTUAL_DATE,
  };
  const col = map[status];
  if (col && !row[col - 1]) {
    row[col - 1] = when;
  }
}

/**
 * adl シートに行を追加または更新する。
 * @param {Sheet} sh
 * @param {string} userId
 * @param {Object} d
 */
function upsertAdlRow_(sh, userId, d) {
  const found = findRowByUserId_(sh, userId, ADL_COL.USER_ID);
  if (found > 0) {
    const range = sh.getRange(found, 1, 1, ADL_HEADERS.length);
    const cur = range.getValues()[0];
    mergeAdl_(cur, d);
    cur[ADL_COL.UPDATED_AT - 1] = new Date();
    range.setValues([cur]);
    // ARRAYFORMULA 列（氏名 B）を空にしてスピル復元
    sh.getRange(found, ADL_COL.NAME).clearContent();
    return;
  }
  const row = new Array(ADL_HEADERS.length).fill('');
  row[ADL_COL.USER_ID - 1] = userId;
  mergeAdl_(row, d);
  row[ADL_COL.UPDATED_AT - 1] = new Date();
  sh.appendRow(row);
  // ARRAYFORMULA 列（氏名 B）を空にしてスピル可能にする
  sh.getRange(sh.getLastRow(), ADL_COL.NAME).clearContent();
}

/**
 * ADL 行に対して非空値のみマージする。
 * @param {Array} row
 * @param {Object} d
 */
function mergeAdl_(row, d) {
  const set = (col, v) => { if (v !== null && v !== undefined && v !== '') row[col - 1] = v; };
  set(ADL_COL.CARE_LEVEL, d.care.care_level);
  set(ADL_COL.CERT_EXPIRY, d.care.certification_expiry);
  set(ADL_COL.DEMENTIA, d.care.dementia_level);
  set(ADL_COL.DISABILITY, d.care.disability_level);
  set(ADL_COL.MEAL, d.adl.meal);
  set(ADL_COL.TOILET, d.adl.toilet);
  set(ADL_COL.MOBILITY, d.adl.mobility);
  set(ADL_COL.BATH, d.adl.bath);
  set(ADL_COL.DRESSING, d.adl.dressing);
  set(ADL_COL.GROOMING, d.adl.grooming);
  set(ADL_COL.MEDICATION, d.adl.medication);
  set(ADL_COL.TREATMENTS, d.medical.treatments);
  set(ADL_COL.HISTORY, d.medical.history);
  set(ADL_COL.DOCTOR, d.medical.doctor);
  set(ADL_COL.MEDS, d.medical.medications);
  set(ADL_COL.ALLERGY, d.medical.allergies);
}

/**
 * history シートに 1 行追記する。
 * @param {Sheet} sh
 * @param {string} userId
 * @param {Object} d
 * @param {Object} meta
 * @param {string} threadUrl
 * @param {{oldStatus: string|null, newStatus: string}} statusResult
 */
function appendHistoryRow_(sh, userId, d, meta, threadUrl, statusResult) {
  const name = [d.applicant.name_sei, d.applicant.name_mei].filter(Boolean).join(' ');
  sh.appendRow([
    new Date(),
    userId,
    name,
    statusResult.oldStatus || '',
    statusResult.newStatus,
    'メール',
    meta.subject,
    threadUrl,
    `Gmail messageId=${meta.id}`,
  ]);
}

/**
 * low confidence 項目をセルにオレンジ背景＆⚠ プレフィックスで強調する。
 * status シートの該当行の R 列（信頼度フラグ）を TRUE に。
 * @param {{data: Object, lowFields: string[], mediumFields: string[]}} ext
 * @param {Sheet} statusSh
 * @param {string} userId
 */
function flagLowConfidence_(ext, statusSh, userId) {
  const row = findRowByUserId_(statusSh, userId, STATUS_COL.USER_ID);
  if (row <= 0) return;

  const hasLow = ext.lowFields.length > 0;
  const hasMedium = ext.mediumFields.length > 0;
  statusSh.getRange(row, STATUS_COL.CONFIDENCE_FLAG).setValue(hasLow);

  const statusCell = statusSh.getRange(row, STATUS_COL.STATUS);
  if (hasLow) {
    statusCell.setBackground(COLORS.WARN_BG);
    const v = statusCell.getValue();
    if (typeof v === 'string' && v && v.indexOf(LOW_PREFIX) !== 0) {
      statusCell.setValue(LOW_PREFIX + v);
    }
  } else if (hasMedium) {
    statusCell.setBackground(COLORS.MEDIUM_BG);
  } else {
    statusCell.setBackground(null);
  }
}

/**
 * 指定列に userId が一致する行番号（1 オリジン）を返す。無ければ 0。
 * @param {Sheet} sh
 * @param {string} userId
 * @param {number} col
 * @return {number}
 */
function findRowByUserId_(sh, userId, col) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const values = sh.getRange(2, col, last - 1, 1).getValues();
  for (let i = 0; i < values.length; i++) {
    if (values[i][0] === userId) return i + 2;
  }
  return 0;
}

/**
 * 利用者 ID（YYYYMMDD-001 形式）を採番する。
 * 同日に既存 ID があれば連番をインクリメント。
 * @param {Sheet} masterSh
 * @param {Date} when
 * @return {string}
 */
function generateUserId_(masterSh, when) {
  const ymd = Utilities.formatDate(when, TIMEZONE, 'yyyyMMdd');
  const last = masterSh.getLastRow();
  let maxSeq = 0;
  if (last >= 2) {
    const ids = masterSh.getRange(2, MASTER_COL.USER_ID, last - 1, 1).getValues();
    for (const [id] of ids) {
      const m = USER_ID_REGEX.exec(String(id));
      if (m && m[1] === ymd) {
        const seq = Number(m[2]);
        if (seq > maxSeq) maxSeq = seq;
      }
    }
  }
  const next = (maxSeq + 1).toString().padStart(3, '0');
  return `${ymd}-${next}`;
}
