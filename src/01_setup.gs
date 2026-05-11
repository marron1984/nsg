/**
 * 01_setup.gs
 * 介護施設 入居問合せ管理システム - スプレッドシート初期化
 *
 * 4 つのデータシート（master／status／adl／history）と
 * dashboard・errors シートを生成し、ヘッダー・データ検証・条件付き書式を設定する。
 *
 * テスト方法：
 *   1. GAS エディタで `initializeSpreadsheet()` を実行
 *   2. スプレッドシートに 6 シートが生成されていること
 *   3. status シートの C 列ドロップダウンに STATUS_VALUES が並んでいること
 *   4. 停滞日数 P 列が 3 以上で黄色、7 以上で赤になること（テスト値で確認）
 */

/**
 * スプレッドシート全体を初期化する。既存シートはヘッダーのみ上書きしデータは保持。
 * @return {void}
 */
function initializeSpreadsheet() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(TIMEZONE);

  ensureSheet_(ss, SHEETS.MASTER, MASTER_HEADERS);
  ensureSheet_(ss, SHEETS.STATUS, STATUS_HEADERS);
  ensureSheet_(ss, SHEETS.ADL, ADL_HEADERS);
  ensureSheet_(ss, SHEETS.HISTORY, HISTORY_HEADERS);
  ensureSheet_(ss, SHEETS.DASHBOARD, []);
  ensureSheet_(ss, SHEETS.ERRORS, ERROR_HEADERS);

  applyMasterValidation_(ss);
  applyStatusValidation_(ss);
  applyAdlValidation_(ss);
  applyHistoryValidation_(ss);

  applyStatusFormulas_(ss);
  applyMasterFormulas_(ss);
  applyAdlFormulas_(ss);

  applyConditionalFormatting_(ss);
  buildDashboard_(ss);

  removeDefaultSheet_(ss);

  console.log('initializeSpreadsheet: 完了');
}

/**
 * 指定シートが無ければ作成し、ヘッダーをセット・固定行を 1 行に設定する。
 * @param {Spreadsheet} ss
 * @param {string} name
 * @param {string[]} headers
 * @return {Sheet}
 */
function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
  }
  if (headers.length > 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    sh.getRange(1, 1, 1, headers.length)
      .setBackground(COLORS.HEADER_BG)
      .setFontColor(COLORS.HEADER_FG)
      .setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.autoResizeColumns(1, headers.length);
  }
  return sh;
}

/**
 * 既定の「シート1」を削除（他にシートがあれば）。
 * @param {Spreadsheet} ss
 */
function removeDefaultSheet_(ss) {
  const def = ss.getSheetByName('シート1') || ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1) {
    ss.deleteSheet(def);
  }
}

/**
 * master シートのデータ検証を設定。
 * @param {Spreadsheet} ss
 */
function applyMasterValidation_(ss) {
  const sh = ss.getSheetByName(SHEETS.MASTER);
  const lastRow = Math.max(sh.getMaxRows() - 1, 1);
  setListValidation_(sh, 2, MASTER_COL.GENDER, lastRow, GENDER_VALUES);
  setListValidation_(sh, 2, MASTER_COL.HOUSEHOLD, lastRow, HOUSEHOLD_VALUES);
  setListValidation_(sh, 2, MASTER_COL.SOURCE, lastRow, SOURCE_VALUES);
  setDateValidation_(sh, 2, MASTER_COL.BIRTHDATE, lastRow);
}

/**
 * status シートのデータ検証を設定。
 * @param {Spreadsheet} ss
 */
function applyStatusValidation_(ss) {
  const sh = ss.getSheetByName(SHEETS.STATUS);
  const lastRow = Math.max(sh.getMaxRows() - 1, 1);
  setListValidation_(sh, 2, STATUS_COL.STATUS, lastRow, STATUS_VALUES);
  setListValidation_(sh, 2, STATUS_COL.FACILITY, lastRow, FACILITY_VALUES);
  [STATUS_COL.INQUIRY_DATE, STATUS_COL.MEETING_DATE, STATUS_COL.ASSESS_DATE,
   STATUS_COL.EXPLAIN_DATE, STATUS_COL.CONTRACT_DATE, STATUS_COL.MOVE_PLAN_DATE,
   STATUS_COL.MOVE_ACTUAL_DATE, STATUS_COL.NEXT_DEADLINE].forEach(c => {
    setDateValidation_(sh, 2, c, lastRow);
  });
}

/**
 * adl シートのデータ検証を設定。
 * @param {Spreadsheet} ss
 */
function applyAdlValidation_(ss) {
  const sh = ss.getSheetByName(SHEETS.ADL);
  const lastRow = Math.max(sh.getMaxRows() - 1, 1);
  setListValidation_(sh, 2, ADL_COL.CARE_LEVEL, lastRow, CARE_LEVEL_VALUES);
  setListValidation_(sh, 2, ADL_COL.DEMENTIA, lastRow, DEMENTIA_VALUES);
  setListValidation_(sh, 2, ADL_COL.DISABILITY, lastRow, DISABILITY_VALUES);
  setListValidation_(sh, 2, ADL_COL.MEAL, lastRow, ADL_3_VALUES);
  setListValidation_(sh, 2, ADL_COL.TOILET, lastRow, ADL_3_VALUES);
  setListValidation_(sh, 2, ADL_COL.MOBILITY, lastRow, MOBILITY_VALUES);
  setListValidation_(sh, 2, ADL_COL.BATH, lastRow, ADL_3_VALUES);
  setListValidation_(sh, 2, ADL_COL.DRESSING, lastRow, ADL_3_VALUES);
  setListValidation_(sh, 2, ADL_COL.GROOMING, lastRow, ADL_3_VALUES);
  setListValidation_(sh, 2, ADL_COL.MEDICATION, lastRow, MEDICATION_VALUES);
  setDateValidation_(sh, 2, ADL_COL.CERT_EXPIRY, lastRow);
}

/**
 * history シートのデータ検証（変更トリガー列）。
 * @param {Spreadsheet} ss
 */
function applyHistoryValidation_(ss) {
  const sh = ss.getSheetByName(SHEETS.HISTORY);
  const lastRow = Math.max(sh.getMaxRows() - 1, 1);
  setListValidation_(sh, 2, 6, lastRow, TRIGGER_VALUES);
}

/**
 * リスト型のデータ検証を設定。
 * @param {Sheet} sh
 * @param {number} startRow
 * @param {number} col
 * @param {number} numRows
 * @param {string[]} values
 */
function setListValidation_(sh, startRow, col, numRows, values) {
  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(values, true)
    .setAllowInvalid(true)
    .build();
  sh.getRange(startRow, col, numRows, 1).setDataValidation(rule);
}

/**
 * 日付型のデータ検証を設定。
 * @param {Sheet} sh
 * @param {number} startRow
 * @param {number} col
 * @param {number} numRows
 */
function setDateValidation_(sh, startRow, col, numRows) {
  const rule = SpreadsheetApp.newDataValidation()
    .requireDate()
    .setAllowInvalid(true)
    .build();
  sh.getRange(startRow, col, numRows, 1).setDataValidation(rule);
  sh.getRange(startRow, col, numRows, 1).setNumberFormat('yyyy-mm-dd');
}

/**
 * status シートの数式を再設定（氏名参照／停滞日数／成約フラグ）。
 * @param {Spreadsheet} ss
 */
function applyStatusFormulas_(ss) {
  const sh = ss.getSheetByName(SHEETS.STATUS);
  const last = sh.getMaxRows();
  if (last < 2) return;

  // B 列：氏名（master からの参照）
  sh.getRange(2, STATUS_COL.NAME).setFormula(
    `=ARRAYFORMULA(IF(A2:A="","",IFERROR(VLOOKUP(A2:A,${SHEETS.MASTER}!A:C,2,FALSE),"") & " " & IFERROR(VLOOKUP(A2:A,${SHEETS.MASTER}!A:C,3,FALSE),"")))`
  );

  // P 列：停滞日数 = TODAY() - 最終更新日
  sh.getRange(2, STATUS_COL.STALE_DAYS).setFormula(
    `=ARRAYFORMULA(IF(O2:O="","",IF(OR(C2:C="入居済",C2:C="キャンセル"),0,DATEDIF(O2:O,TODAY(),"D"))))`
  );

  // Q 列：成約フラグ
  sh.getRange(2, STATUS_COL.CLOSED_FLAG).setFormula(
    `=ARRAYFORMULA(IF(A2:A="","",IF(J2:J="",FALSE,TRUE)))`
  );

  sh.getRange(2, STATUS_COL.LAST_UPDATED, last - 1, 1).setNumberFormat('yyyy-mm-dd HH:mm:ss');
}

/**
 * master シートの数式を再設定（年齢の自動計算）。
 * @param {Spreadsheet} ss
 */
function applyMasterFormulas_(ss) {
  const sh = ss.getSheetByName(SHEETS.MASTER);
  const last = sh.getMaxRows();
  if (last < 2) return;

  // G 列：年齢 = DATEDIF(生年月日, TODAY(), "Y")
  sh.getRange(2, MASTER_COL.AGE).setFormula(
    `=ARRAYFORMULA(IF(F2:F="","",DATEDIF(F2:F,TODAY(),"Y")))`
  );

  sh.getRange(2, MASTER_COL.REGISTERED_AT, last - 1, 1).setNumberFormat('yyyy-mm-dd HH:mm:ss');
}

/**
 * adl シートの数式を再設定（氏名参照）。
 * @param {Spreadsheet} ss
 */
function applyAdlFormulas_(ss) {
  const sh = ss.getSheetByName(SHEETS.ADL);
  const last = sh.getMaxRows();
  if (last < 2) return;

  sh.getRange(2, ADL_COL.NAME).setFormula(
    `=ARRAYFORMULA(IF(A2:A="","",IFERROR(VLOOKUP(A2:A,${SHEETS.MASTER}!A:C,2,FALSE),"") & " " & IFERROR(VLOOKUP(A2:A,${SHEETS.MASTER}!A:C,3,FALSE),"")))`
  );

  sh.getRange(2, ADL_COL.UPDATED_AT, last - 1, 1).setNumberFormat('yyyy-mm-dd HH:mm:ss');
}

/**
 * 条件付き書式を設定（停滞日数の色分け、信頼度フラグの強調）。
 * @param {Spreadsheet} ss
 */
function applyConditionalFormatting_(ss) {
  const sh = ss.getSheetByName(SHEETS.STATUS);
  const lastRow = sh.getMaxRows();
  const range = sh.getRange(2, 1, lastRow - 1, STATUS_HEADERS.length);

  const rules = [];

  // 停滞日数：3 以上で黄、7 以上で赤
  rules.push(SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=AND($P2>=${STALE_THRESHOLDS.RED},$C2<>"入居済",$C2<>"キャンセル")`)
    .setBackground(COLORS.STALE_RED)
    .setRanges([range]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=AND($P2>=${STALE_THRESHOLDS.YELLOW},$C2<>"入居済",$C2<>"キャンセル")`)
    .setBackground(COLORS.STALE_YELLOW)
    .setRanges([range]).build());

  // 信頼度フラグ TRUE の行を強調
  rules.push(SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=$R2=TRUE')
    .setBackground(COLORS.WARN_BG)
    .setRanges([sh.getRange(2, STATUS_COL.STATUS, lastRow - 1, 1)]).build());

  sh.setConditionalFormatRules(rules);
}

/**
 * dashboard シートのヘッダー・ラベルを配置する。集計値は refreshDashboard() で書き込む。
 * @param {Spreadsheet} ss
 */
function buildDashboard_(ss) {
  const sh = ss.getSheetByName(SHEETS.DASHBOARD);
  sh.clear();

  sh.getRange('A1').setValue('入居問合せ管理 ダッシュボード')
    .setFontSize(16).setFontWeight('bold');
  sh.getRange('A2').setValue('（refreshDashboard() で更新）');

  // ─── 紹介元別 集計（全期間） ───
  sh.getRange('A4').setValue('紹介元別 集計（全期間）').setFontWeight('bold').setBackground('#CFD8DC');
  sh.getRange('A5:D5').setValues([['紹介元', '問合せ件数', '成約数', '成約率']]).setFontWeight('bold');

  // ─── 紹介元別 集計（過去 30 日） ───
  sh.getRange('A11').setValue('紹介元別 集計（過去 30 日）').setFontWeight('bold').setBackground('#CFD8DC');
  sh.getRange('A12:D12').setValues([['紹介元', '問合せ件数', '成約数', '成約率']]).setFontWeight('bold');

  // ─── 紹介元別 集計（過去 90 日） ───
  sh.getRange('A18').setValue('紹介元別 集計（過去 90 日）').setFontWeight('bold').setBackground('#CFD8DC');
  sh.getRange('A19:D19').setValues([['紹介元', '問合せ件数', '成約数', '成約率']]).setFontWeight('bold');

  // ─── ステータス別 現在人数 ───
  sh.getRange('F4').setValue('ステータス別 現在人数').setFontWeight('bold').setBackground('#CFD8DC');
  sh.getRange('F5:G5').setValues([['ステータス', '人数']]).setFontWeight('bold');

  // ─── 担当営業別 成約数 ───
  sh.getRange('I4').setValue('担当営業別 成約数').setFontWeight('bold').setBackground('#CFD8DC');
  sh.getRange('I5:J5').setValues([['担当営業', '成約数']]).setFontWeight('bold');

  // ─── 紹介元別 平均滞留日数 ───
  sh.getRange('A25').setValue('紹介元別 平均滞留日数（問合せ日 → 入居実績日）').setFontWeight('bold').setBackground('#CFD8DC');
  sh.getRange('A26:B26').setValues([['紹介元', '平均日数']]).setFontWeight('bold');

  // ─── 停滞中案件一覧 ───
  sh.getRange('A32').setValue('停滞中案件一覧（最終更新から 3 日以上）').setFontWeight('bold').setBackground('#CFD8DC');
  sh.getRange('A33:E33').setValues([['利用者ID', '氏名', 'ステータス', '担当営業', '停滞日数']]).setFontWeight('bold');

  // ─── 要確認案件一覧 ───
  sh.getRange('G32').setValue('要確認案件（confidence=low 含む）').setFontWeight('bold').setBackground('#CFD8DC');
  sh.getRange('G33:J33').setValues([['利用者ID', '氏名', 'ステータス', '次アクション']]).setFontWeight('bold');

  sh.autoResizeColumns(1, 10);
}
