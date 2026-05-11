/**
 * 04_extractor.gs
 * 介護施設 入居問合せ管理システム - 抽出結果の検証・正規化
 *
 * Claude が返した JSON をスキーマに対して検証し、列挙値の表記ゆれを正規化する。
 * confidence=low の値や、列挙値の不一致をフラグとして残す。
 *
 * テスト方法：
 *   GAS エディタで `function testNormalize() { console.log(normalizeExtraction({applicant:{name_sei:{value:'山田',confidence:'high'}}})); }` を実行
 */

/**
 * Claude 抽出結果を正規化し、low confidence 項目のリストも返す。
 * @param {Object} raw  Claude の出力 JSON
 * @return {{data: Object, lowFields: string[], mediumFields: string[]}}
 */
function normalizeExtraction(raw) {
  const lowFields = [];
  const mediumFields = [];
  const data = {
    applicant: normalizeApplicant_(raw.applicant || {}, lowFields, mediumFields),
    key_person: normalizeBlock_(raw.key_person || {}, 'key_person', lowFields, mediumFields),
    second_contact: normalizeBlock_(raw.second_contact || {}, 'second_contact', lowFields, mediumFields),
    care: normalizeCare_(raw.care || {}, lowFields, mediumFields),
    adl: normalizeAdl_(raw.adl || {}, lowFields, mediumFields),
    medical: normalizeMedical_(raw.medical || {}, lowFields, mediumFields),
    intake: normalizeIntake_(raw.intake || {}, lowFields, mediumFields),
    free_memo: typeof raw.free_memo === 'string' ? raw.free_memo : null,
  };
  return { data, lowFields, mediumFields };
}

/**
 * applicant ブロックを正規化。
 * @param {Object} a
 * @param {string[]} lowFields
 * @param {string[]} mediumFields
 * @return {Object}
 */
function normalizeApplicant_(a, lowFields, mediumFields) {
  return {
    name_sei: pickField_(a.name_sei, 'applicant.name_sei', lowFields, mediumFields),
    name_mei: pickField_(a.name_mei, 'applicant.name_mei', lowFields, mediumFields),
    name_kana_sei: normalizeKana_(pickField_(a.name_kana_sei, 'applicant.name_kana_sei', lowFields, mediumFields)),
    name_kana_mei: normalizeKana_(pickField_(a.name_kana_mei, 'applicant.name_kana_mei', lowFields, mediumFields)),
    birthdate: normalizeDate_(pickField_(a.birthdate, 'applicant.birthdate', lowFields, mediumFields)),
    age: normalizeNumber_(pickField_(a.age, 'applicant.age', lowFields, mediumFields)),
    gender: normalizeEnum_(pickField_(a.gender, 'applicant.gender', lowFields, mediumFields), GENDER_VALUES, '不明'),
    address: pickField_(a.address, 'applicant.address', lowFields, mediumFields),
    household: normalizeEnum_(pickField_(a.household, 'applicant.household', lowFields, mediumFields), HOUSEHOLD_VALUES, '不明'),
  };
}

/**
 * key_person・second_contact 用の汎用ブロック正規化。
 * @param {Object} block
 * @param {string} blockName
 * @param {string[]} lowFields
 * @param {string[]} mediumFields
 * @return {Object}
 */
function normalizeBlock_(block, blockName, lowFields, mediumFields) {
  const result = {};
  for (const key of Object.keys(block)) {
    const path = `${blockName}.${key}`;
    let v = pickField_(block[key], path, lowFields, mediumFields);
    if (key === 'phone') v = normalizePhone_(v);
    if (key === 'email') v = v ? v.toLowerCase().trim() : null;
    result[key] = v;
  }
  return result;
}

/**
 * care ブロックを正規化。
 * @param {Object} c
 * @param {string[]} lowFields
 * @param {string[]} mediumFields
 * @return {Object}
 */
function normalizeCare_(c, lowFields, mediumFields) {
  return {
    care_level: normalizeCareLevel_(pickField_(c.care_level, 'care.care_level', lowFields, mediumFields)),
    certification_expiry: normalizeDate_(pickField_(c.certification_expiry, 'care.certification_expiry', lowFields, mediumFields)),
    dementia_level: normalizeEnum_(pickField_(c.dementia_level, 'care.dementia_level', lowFields, mediumFields), DEMENTIA_VALUES, null),
    disability_level: normalizeEnum_(pickField_(c.disability_level, 'care.disability_level', lowFields, mediumFields), DISABILITY_VALUES, null),
  };
}

/**
 * adl ブロックを正規化。
 * @param {Object} a
 * @param {string[]} lowFields
 * @param {string[]} mediumFields
 * @return {Object}
 */
function normalizeAdl_(a, lowFields, mediumFields) {
  return {
    meal: normalizeEnum_(pickField_(a.meal, 'adl.meal', lowFields, mediumFields), ADL_3_VALUES, null),
    toilet: normalizeEnum_(pickField_(a.toilet, 'adl.toilet', lowFields, mediumFields), ADL_3_VALUES, null),
    mobility: normalizeEnum_(pickField_(a.mobility, 'adl.mobility', lowFields, mediumFields), MOBILITY_VALUES, null),
    bath: normalizeEnum_(pickField_(a.bath, 'adl.bath', lowFields, mediumFields), ADL_3_VALUES, null),
    dressing: normalizeEnum_(pickField_(a.dressing, 'adl.dressing', lowFields, mediumFields), ADL_3_VALUES, null),
    grooming: normalizeEnum_(pickField_(a.grooming, 'adl.grooming', lowFields, mediumFields), ADL_3_VALUES, null),
    medication: normalizeEnum_(pickField_(a.medication, 'adl.medication', lowFields, mediumFields), MEDICATION_VALUES, null),
  };
}

/**
 * medical ブロックを正規化（treatments は配列をカンマ区切り文字列化）。
 * @param {Object} m
 * @param {string[]} lowFields
 * @param {string[]} mediumFields
 * @return {Object}
 */
function normalizeMedical_(m, lowFields, mediumFields) {
  const treatments = pickField_(m.treatments, 'medical.treatments', lowFields, mediumFields);
  const treatmentsStr = Array.isArray(treatments) ? treatments.join(', ')
    : (typeof treatments === 'string' ? treatments : null);
  return {
    treatments: treatmentsStr,
    history: pickField_(m.history, 'medical.history', lowFields, mediumFields),
    doctor: pickField_(m.doctor, 'medical.doctor', lowFields, mediumFields),
    medications: pickField_(m.medications, 'medical.medications', lowFields, mediumFields),
    allergies: pickField_(m.allergies, 'medical.allergies', lowFields, mediumFields),
  };
}

/**
 * intake ブロックを正規化。
 * @param {Object} i
 * @param {string[]} lowFields
 * @param {string[]} mediumFields
 * @return {Object}
 */
function normalizeIntake_(i, lowFields, mediumFields) {
  return {
    status_estimate: normalizeEnum_(pickField_(i.status_estimate, 'intake.status_estimate', lowFields, mediumFields), STATUS_VALUES, '問合せ'),
    desired_facility: normalizeEnum_(pickField_(i.desired_facility, 'intake.desired_facility', lowFields, mediumFields), FACILITY_VALUES, '未定'),
    desired_move_in_date: normalizeDate_(pickField_(i.desired_move_in_date, 'intake.desired_move_in_date', lowFields, mediumFields)),
    source: normalizeEnum_(pickField_(i.source, 'intake.source', lowFields, mediumFields), SOURCE_VALUES, 'その他'),
    source_staff: pickField_(i.source_staff, 'intake.source_staff', lowFields, mediumFields),
  };
}

/**
 * {value, confidence} を value のみに展開しつつ、low/medium の場合は配列に積む。
 * @param {Object|null|undefined} field
 * @param {string} path
 * @param {string[]} lowFields
 * @param {string[]} mediumFields
 * @return {*}
 */
function pickField_(field, path, lowFields, mediumFields) {
  if (field === null || field === undefined) return null;
  if (typeof field !== 'object') return field;
  const v = field.value;
  if (field.confidence === 'low' && v !== null && v !== undefined && v !== '') {
    lowFields.push(path);
  } else if (field.confidence === 'medium' && v !== null && v !== undefined && v !== '') {
    mediumFields.push(path);
  }
  return v === undefined ? null : v;
}

/**
 * 列挙値を正規化。一致しなければ fallback、空なら null。
 * @param {*} value
 * @param {string[]} allowed
 * @param {*} fallback
 * @return {*}
 */
function normalizeEnum_(value, allowed, fallback) {
  if (value === null || value === undefined || value === '') return null;
  const v = String(value).trim();
  if (allowed.indexOf(v) >= 0) return v;
  return fallback;
}

/**
 * 要介護度を正規化（表記ゆれ吸収）。
 * @param {*} value
 * @return {string|null}
 */
function normalizeCareLevel_(value) {
  if (!value) return null;
  let v = String(value).trim()
    .replace(/[ー－]/g, '')
    .replace(/[０-９]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0));
  if (CARE_LEVEL_VALUES.indexOf(v) >= 0) return v;
  const map = {
    '要介護１': '要介護1', '要介護２': '要介護2', '要介護３': '要介護3',
    '要介護４': '要介護4', '要介護５': '要介護5',
    '要支援１': '要支援1', '要支援２': '要支援2',
  };
  if (map[v]) return map[v];
  if (v.indexOf('申請') >= 0) return '申請中';
  if (v.indexOf('未認定') >= 0 || v.indexOf('なし') >= 0) return '未認定';
  return null;
}

/**
 * 電話番号をハイフン区切りに正規化。
 * @param {*} value
 * @return {string|null}
 */
function normalizePhone_(value) {
  if (!value) return null;
  let s = String(value).replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  s = s.replace(/[^\d]/g, '');
  if (s.length === 11 && s.startsWith('0')) {
    return `${s.substr(0,3)}-${s.substr(3,4)}-${s.substr(7,4)}`;
  }
  if (s.length === 10 && s.startsWith('0')) {
    if (s.startsWith('03') || s.startsWith('06')) {
      return `${s.substr(0,2)}-${s.substr(2,4)}-${s.substr(6,4)}`;
    }
    return `${s.substr(0,3)}-${s.substr(3,3)}-${s.substr(6,4)}`;
  }
  return value ? String(value).trim() : null;
}

/**
 * 日付文字列を YYYY-MM-DD に正規化（Date オブジェクトとして返す）。
 * @param {*} value
 * @return {Date|null}
 */
function normalizeDate_(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const s = String(value).trim();
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) {
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  return null;
}

/**
 * カナを正規化（ひらがな→カタカナ、全角化）。
 * @param {*} value
 * @return {string|null}
 */
function normalizeKana_(value) {
  if (!value) return null;
  let s = String(value).trim();
  s = s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
  return s;
}

/**
 * 数値正規化。
 * @param {*} value
 * @return {number|null}
 */
function normalizeNumber_(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return isNaN(n) ? null : n;
}
