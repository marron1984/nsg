/**
 * 00_constants.gs
 * 介護施設 入居問合せ管理システム - 定数定義
 *
 * シート名・列定義・ラベル名・列挙値などを集中管理する。
 * 列順を変更する際は必ずこのファイルを起点に修正すること。
 *
 * テスト方法：
 *   GAS エディタで `function testConstants() { console.log(SHEETS); }` を実行し、
 *   全定数がロードされていることを確認する。
 */

/** Script Properties に格納するキー名 */
const PROPS = {
  CLAUDE_API_KEY: 'CLAUDE_API_KEY',
  CLAUDE_MODEL: 'CLAUDE_MODEL',
  NOTIFY_EMAIL: 'NOTIFY_EMAIL',
};

/** Claude API の既定モデル ID（Script Properties で上書き可） */
const DEFAULT_CLAUDE_MODEL = 'claude-haiku-4-5-20251001';

/** Claude API のエンドポイント */
const CLAUDE_API_ENDPOINT = 'https://api.anthropic.com/v1/messages';

/** Claude API のバージョン */
const CLAUDE_API_VERSION = '2023-06-01';

/** Claude API のリトライ回数とバックオフ初期値（ms） */
const CLAUDE_RETRY_COUNT = 3;
const CLAUDE_RETRY_BACKOFF_MS = 1000;

/** メール 1 通処理ごとのスリープ（ms、レート制限対策） */
const PROCESS_SLEEP_MS = 500;

/** タイムゾーン */
const TIMEZONE = 'Asia/Tokyo';

/** Gmail ラベル名 */
const LABELS = {
  TARGET: '入居問合せ',
  DONE: '処理済',
  MANUAL: '要手動処理',
};

/** Gmail 検索クエリ：未処理メール（target かつ done でない） */
const GMAIL_QUERY = `label:${LABELS.TARGET} -label:${LABELS.DONE} -label:${LABELS.MANUAL}`;

/** シート名 */
const SHEETS = {
  MASTER: 'master',
  STATUS: 'status',
  ADL: 'adl',
  HISTORY: 'history',
  DASHBOARD: 'dashboard',
  ERRORS: 'errors',
};

/** 利用者マスタ（master）のヘッダー */
const MASTER_HEADERS = [
  '利用者ID', '姓', '名', '姓カナ', '名カナ',
  '生年月日', '年齢', '性別', '現住所', '世帯状況',
  'キーパーソン氏名', 'キーパーソン続柄', 'キーパーソン電話', 'キーパーソンメール',
  '第二連絡先氏名', '第二連絡先電話',
  '紹介元', '紹介担当者', '登録日', 'メモ',
];

/** ステータス管理（status）のヘッダー */
const STATUS_HEADERS = [
  '利用者ID', '氏名', '現ステータス',
  '問合せ日', '面談日', 'アセスメント日', '重要事項説明日', '契約日',
  '入居予定日', '入居実績日',
  '希望入居施設', '担当営業', '次アクション', '次アクション期限',
  '最終更新日', '停滞日数', '成約フラグ', '信頼度（要確認フラグ）',
];

/** ADL・介護度（adl）のヘッダー */
const ADL_HEADERS = [
  '利用者ID', '氏名',
  '要介護度', '認定有効期限', '認知症自立度', '障害高齢者自立度',
  '食事', '排泄', '移動', '入浴', '着替え', '整容', '服薬管理',
  '医療処置', '既往歴', 'かかりつけ医', '服用薬', 'アレルギー', '更新日',
];

/** ステータス履歴（history）のヘッダー */
const HISTORY_HEADERS = [
  'タイムスタンプ', '利用者ID', '氏名',
  '変更前ステータス', '変更後ステータス',
  '変更トリガー', 'メール件名', 'Gmail URL', 'メモ',
];

/** エラーログ（errors）のヘッダー */
const ERROR_HEADERS = [
  'タイムスタンプ', 'メッセージID', '件名', '送信元', 'エラー種別', 'エラー詳細', 'スタックトレース',
];

/** ステータスの列挙値 */
const STATUS_VALUES = [
  '問合せ', '面談予定', '面談済', 'アセスメント済',
  '重要事項説明済', '契約済', '入居予定', '入居済', 'キャンセル',
];

/** 性別の列挙値 */
const GENDER_VALUES = ['男性', '女性', '不明'];

/** 世帯状況の列挙値 */
const HOUSEHOLD_VALUES = ['独居', '夫婦のみ', '子世帯同居', 'その他', '不明'];

/** 紹介元の列挙値 */
const SOURCE_VALUES = ['枝美面', '自社', 'その他'];

/** 要介護度の列挙値 */
const CARE_LEVEL_VALUES = [
  '要支援1', '要支援2',
  '要介護1', '要介護2', '要介護3', '要介護4', '要介護5',
  '申請中', '未認定',
];

/** 認知症自立度の列挙値 */
const DEMENTIA_VALUES = ['自立', 'I', 'IIa', 'IIb', 'IIIa', 'IIIb', 'IV', 'M'];

/** 障害高齢者自立度の列挙値 */
const DISABILITY_VALUES = ['J1', 'J2', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** ADL（食事・排泄・入浴・着替え・整容）の列挙値 */
const ADL_3_VALUES = ['自立', '一部介助', '全介助'];

/** 移動の列挙値 */
const MOBILITY_VALUES = ['自立', '杖', '歩行器', '車椅子', '寝たきり'];

/** 服薬管理の列挙値 */
const MEDICATION_VALUES = ['自己管理', '一部介助', '全介助'];

/** 希望入居施設の列挙値 */
const FACILITY_VALUES = ['西淀川', '東淀川', 'パシフィック塚本', '老人ホーム', '未定'];

/** 変更トリガーの列挙値 */
const TRIGGER_VALUES = ['メール', '手動', '自動'];

/** confidence=low 表示時のプレフィックス */
const LOW_PREFIX = '⚠';

/** 色（条件付き書式・低信頼度フラグ用） */
const COLORS = {
  WARN_BG: '#FFE0B2',        // confidence=low：オレンジ
  MEDIUM_BG: '#FFF59D',      // confidence=medium：黄
  STALE_YELLOW: '#FFF59D',   // 停滞 3 日以上
  STALE_RED: '#EF9A9A',      // 停滞 7 日以上
  HEADER_BG: '#37474F',
  HEADER_FG: '#FFFFFF',
};

/** 停滞日数のしきい値 */
const STALE_THRESHOLDS = {
  YELLOW: 3,
  RED: 7,
};

/** 列番号（1 オリジン）のショートカット ─ status シート */
const STATUS_COL = {
  USER_ID: 1, NAME: 2, STATUS: 3,
  INQUIRY_DATE: 4, MEETING_DATE: 5, ASSESS_DATE: 6, EXPLAIN_DATE: 7, CONTRACT_DATE: 8,
  MOVE_PLAN_DATE: 9, MOVE_ACTUAL_DATE: 10,
  FACILITY: 11, SALES: 12, NEXT_ACTION: 13, NEXT_DEADLINE: 14,
  LAST_UPDATED: 15, STALE_DAYS: 16, CLOSED_FLAG: 17, CONFIDENCE_FLAG: 18,
};

/** 列番号（1 オリジン）のショートカット ─ master シート */
const MASTER_COL = {
  USER_ID: 1, SEI: 2, MEI: 3, SEI_KANA: 4, MEI_KANA: 5,
  BIRTHDATE: 6, AGE: 7, GENDER: 8, ADDRESS: 9, HOUSEHOLD: 10,
  KP_NAME: 11, KP_RELATION: 12, KP_PHONE: 13, KP_EMAIL: 14,
  SECOND_NAME: 15, SECOND_PHONE: 16,
  SOURCE: 17, SOURCE_STAFF: 18, REGISTERED_AT: 19, MEMO: 20,
};

/** 列番号（1 オリジン）のショートカット ─ adl シート */
const ADL_COL = {
  USER_ID: 1, NAME: 2,
  CARE_LEVEL: 3, CERT_EXPIRY: 4, DEMENTIA: 5, DISABILITY: 6,
  MEAL: 7, TOILET: 8, MOBILITY: 9, BATH: 10, DRESSING: 11, GROOMING: 12, MEDICATION: 13,
  TREATMENTS: 14, HISTORY: 15, DOCTOR: 16, MEDS: 17, ALLERGY: 18, UPDATED_AT: 19,
};

/** 利用者 ID の正規表現（YYYYMMDD-001 形式） */
const USER_ID_REGEX = /^(\d{8})-(\d{3,})$/;

/** メール本文の最大文字数（Claude へ投げる前にトリム） */
const MAX_BODY_LENGTH = 8000;
