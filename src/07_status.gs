/**
 * 07_status.gs
 * 介護施設 入居問合せ管理システム - ステータス遷移ロジック
 *
 *   - Claude の status_estimate が high の場合：自動で現ステータス更新
 *   - medium：黄色背景にして要確認フラグ
 *   - low：現ステータスを変更せず free_memo を残す
 *   - 変更時は history シートに必ず 1 行追記（writer.gs 側で実施）
 *
 * テスト方法：
 *   `function testStatus() { console.log(decideStatus({data:{intake:{status_estimate:'面談済'}},lowFields:[],mediumFields:[]}, '問合せ')); }`
 */

/** ステータスの順序（インデックスが大きいほど進行している） */
const STATUS_ORDER = [
  '問合せ', '面談予定', '面談済', 'アセスメント済',
  '重要事項説明済', '契約済', '入居予定', '入居済',
];

/**
 * 新ステータスを決定。
 *  - 推定 confidence=low → currentStatus を維持
 *  - currentStatus が無い（新規）→ 推定値を採用
 *  - 推定値が currentStatus より後ろなら採用
 *  - 推定値が「キャンセル」なら無条件で採用
 * @param {{data: Object, lowFields: string[], mediumFields: string[]}} ext
 * @param {string|null} currentStatus
 * @return {string}
 */
function decideStatus(ext, currentStatus) {
  const estimate = ext.data.intake.status_estimate || '問合せ';
  const estConfidenceLow = ext.lowFields.indexOf('intake.status_estimate') >= 0;

  if (!currentStatus) {
    return estConfidenceLow ? '問合せ' : estimate;
  }
  const cur = stripPrefix_(currentStatus);
  if (estimate === 'キャンセル') return 'キャンセル';
  if (estConfidenceLow) return cur;

  const curIdx = STATUS_ORDER.indexOf(cur);
  const estIdx = STATUS_ORDER.indexOf(estimate);
  if (curIdx < 0 || estIdx < 0) return cur;
  return estIdx > curIdx ? estimate : cur;
}

/**
 * ⚠ プレフィックスを取り除く。
 * @param {string} s
 * @return {string}
 */
function stripPrefix_(s) {
  if (typeof s !== 'string') return s;
  return s.indexOf(LOW_PREFIX) === 0 ? s.substring(LOW_PREFIX.length) : s;
}

/**
 * status シートで指定 userId の行を探し、現ステータスを返す。
 * @param {Sheet} sh
 * @param {string} userId
 * @return {{row: number, currentStatus: string}|null}
 */
function findStatusRowByUserId(sh, userId) {
  const last = sh.getLastRow();
  if (last < 2) return null;
  const values = sh.getRange(2, 1, last - 1, STATUS_HEADERS.length).getValues();
  for (let i = 0; i < values.length; i++) {
    if (values[i][STATUS_COL.USER_ID - 1] === userId) {
      return {
        row: i + 2,
        currentStatus: stripPrefix_(values[i][STATUS_COL.STATUS - 1]),
      };
    }
  }
  return null;
}

/**
 * onEdit トリガー本体：status シートの C 列（現ステータス）が手動編集された場合、
 * 最終更新日と history を自動更新する。
 * @param {Object} e onEdit イベント
 */
function onEditHandler(e) {
  if (!e || !e.range) return;
  const sh = e.range.getSheet();
  if (sh.getName() !== SHEETS.STATUS) return;
  const col = e.range.getColumn();
  if (col !== STATUS_COL.STATUS) return;
  if (e.range.getRow() === 1) return;

  const row = e.range.getRow();
  const oldStatus = stripPrefix_(e.oldValue || '');
  const newStatus = stripPrefix_(String(e.value || ''));
  if (oldStatus === newStatus) return;

  sh.getRange(row, STATUS_COL.LAST_UPDATED).setValue(new Date());

  const userId = sh.getRange(row, STATUS_COL.USER_ID).getValue();
  const name = sh.getRange(row, STATUS_COL.NAME).getValue();
  appendManualHistory_(userId, name, oldStatus, newStatus);
}

/**
 * history シートに手動編集の履歴を追記。
 * @param {string} userId
 * @param {string} name
 * @param {string} oldStatus
 * @param {string} newStatus
 */
function appendManualHistory_(userId, name, oldStatus, newStatus) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEETS.HISTORY);
  sh.appendRow([
    new Date(),
    userId,
    name,
    oldStatus,
    newStatus,
    '手動',
    '',
    '',
    'onEdit による自動記録',
  ]);
}
