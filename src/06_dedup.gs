/**
 * 06_dedup.gs
 * 介護施設 入居問合せ管理システム - 重複チェック・利用者 ID 採番
 *
 * 抽出データから既存利用者を検索する：
 *   1. 姓カナ＋名カナ＋生年月日（プライマリキー）
 *   2. キーパーソン電話番号（フォールバックキー）
 *
 * テスト方法：
 *   `function testDedup() { console.log(findExistingUser({applicant:{name_kana_sei:'ヤマダ',name_kana_mei:'タロウ',birthdate:new Date('1940-01-01')},key_person:{phone:'090-1111-2222'}})); }`
 */

/**
 * 抽出データを使って既存利用者を検索。見つかれば {userId, row}、無ければ null。
 * @param {Object} data normalizeExtraction の結果 data
 * @return {{userId: string, row: number}|null}
 */
function findExistingUser(data) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(SHEETS.MASTER);
  const last = sh.getLastRow();
  if (last < 2) return null;

  const primary = buildPrimaryKey_(data);
  const fallback = buildFallbackKey_(data);
  if (!primary && !fallback) return null;

  const values = sh.getRange(2, 1, last - 1, MASTER_HEADERS.length).getValues();
  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const rowPrimary = buildRowPrimaryKey_(row);
    const rowFallback = normalizePhoneForKey_(row[MASTER_COL.KP_PHONE - 1]);
    if (primary && rowPrimary && primary === rowPrimary) {
      return { userId: row[MASTER_COL.USER_ID - 1], row: i + 2 };
    }
    if (fallback && rowFallback && fallback === rowFallback) {
      return { userId: row[MASTER_COL.USER_ID - 1], row: i + 2 };
    }
  }
  return null;
}

/**
 * 抽出データから姓カナ＋名カナ＋生年月日 のキーを作成。
 * @param {Object} data
 * @return {string|null}
 */
function buildPrimaryKey_(data) {
  const sei = data.applicant.name_kana_sei;
  const mei = data.applicant.name_kana_mei;
  const bd = data.applicant.birthdate;
  if (!sei || !mei || !bd) return null;
  const bdStr = bd instanceof Date
    ? Utilities.formatDate(bd, TIMEZONE, 'yyyy-MM-dd')
    : String(bd);
  return `${String(sei).trim()}|${String(mei).trim()}|${bdStr}`;
}

/**
 * master シート 1 行分から同様のキーを作成。
 * @param {Array} row
 * @return {string|null}
 */
function buildRowPrimaryKey_(row) {
  const sei = row[MASTER_COL.SEI_KANA - 1];
  const mei = row[MASTER_COL.MEI_KANA - 1];
  const bd = row[MASTER_COL.BIRTHDATE - 1];
  if (!sei || !mei || !bd) return null;
  const bdStr = bd instanceof Date
    ? Utilities.formatDate(bd, TIMEZONE, 'yyyy-MM-dd')
    : String(bd);
  return `${String(sei).trim()}|${String(mei).trim()}|${bdStr}`;
}

/**
 * 抽出データからキーパーソン電話のフォールバックキーを作成。
 * @param {Object} data
 * @return {string|null}
 */
function buildFallbackKey_(data) {
  return normalizePhoneForKey_(data.key_person && data.key_person.phone);
}

/**
 * 電話番号からハイフン・空白を除去した「キー比較用」文字列を返す。
 * @param {*} phone
 * @return {string|null}
 */
function normalizePhoneForKey_(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/[^\d]/g, '');
  return digits.length >= 9 ? digits : null;
}

/**
 * 重複行のマージ補助（手動運用支援）：同じ姓カナ＋名カナ＋生年月日 で複数行ある場合、
 * 最古の userId に統一し、status／adl／history の userId を一括書き換える。
 * @return {number} マージした行数
 */
function mergeDuplicates() {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(SHEETS.MASTER);
  const last = sh.getLastRow();
  if (last < 3) return 0;

  const values = sh.getRange(2, 1, last - 1, MASTER_HEADERS.length).getValues();
  const groups = {};
  values.forEach((row, idx) => {
    const key = buildRowPrimaryKey_(row);
    if (!key) return;
    if (!groups[key]) groups[key] = [];
    groups[key].push({ userId: row[MASTER_COL.USER_ID - 1], rowIndex: idx + 2 });
  });

  let merged = 0;
  for (const key of Object.keys(groups)) {
    const arr = groups[key];
    if (arr.length < 2) continue;
    arr.sort((a, b) => a.userId.localeCompare(b.userId));
    const primary = arr[0].userId;
    for (let i = 1; i < arr.length; i++) {
      replaceUserIdInAllSheets_(arr[i].userId, primary);
      sh.deleteRow(arr[i].rowIndex - (i - 1));  // 削除済みオフセット補正
      merged++;
    }
  }
  console.log(`mergeDuplicates: ${merged} 行を統合`);
  return merged;
}

/**
 * status／adl／history の userId を一括置換。
 * @param {string} oldId
 * @param {string} newId
 */
function replaceUserIdInAllSheets_(oldId, newId) {
  [SHEETS.STATUS, SHEETS.ADL, SHEETS.HISTORY].forEach(name => {
    const sh = SpreadsheetApp.getActive().getSheetByName(name);
    const last = sh.getLastRow();
    if (last < 2) return;
    const col = (name === SHEETS.HISTORY) ? 2 : 1;
    const range = sh.getRange(2, col, last - 1, 1);
    const v = range.getValues();
    let changed = false;
    for (let i = 0; i < v.length; i++) {
      if (v[i][0] === oldId) {
        v[i][0] = newId;
        changed = true;
      }
    }
    if (changed) range.setValues(v);
  });
}
