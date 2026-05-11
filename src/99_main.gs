/**
 * 99_main.gs
 * 介護施設 入居問合せ管理システム - エントリーポイント
 *
 *   processNewEmails: 時間トリガーから 5 分おきに呼ばれる。
 *   1 通ずつ Claude 抽出 → 書き込み → ラベル更新を行う。
 *   失敗時は errors シートに記録し、要手動処理ラベルへ移動。
 *
 * テスト方法：
 *   1. 「入居問合せ」ラベルを付けたメールを 1 通用意
 *   2. GAS エディタで `processNewEmails()` を実行
 *   3. status／master／adl／history に 1 行追加され、Gmail のラベルが「処理済」に変わる
 */

/**
 * 未処理メールを取得して順番に処理するメイン関数。
 * @return {{processed: number, failed: number}}
 */
function processNewEmails() {
  console.log('processNewEmails: 開始');
  const pending = fetchPendingMessages();
  if (pending.length === 0) {
    console.log('processNewEmails: 対象メールなし');
    return { processed: 0, failed: 0 };
  }

  let processed = 0, failed = 0;
  for (const item of pending) {
    try {
      processSingleMessage_(item.message, item.threadUrl);
      processed++;
    } catch (e) {
      failed++;
      handleProcessingError_(item.message, e);
    }
    Utilities.sleep(PROCESS_SLEEP_MS);
  }
  try {
    refreshDashboard();
  } catch (e) {
    console.error(`processNewEmails: dashboard 更新失敗 ${e}`);
  }
  console.log(`processNewEmails: 完了 processed=${processed} failed=${failed}`);
  return { processed: processed, failed: failed };
}

/**
 * 1 通のメッセージを処理する。
 * @param {GmailMessage} message
 * @param {string} threadUrl
 */
function processSingleMessage_(message, threadUrl) {
  const meta = extractMessageMeta(message);
  console.log(`processSingleMessage: id=${meta.id} subject=${maskPII(meta.subject)} from=${maskPII(meta.from)}`);

  if (isAlreadyProcessed_(meta.id)) {
    console.log(`processSingleMessage: 既処理 (history で検出) id=${meta.id}`);
    markAsDone(message.getThread());
    return;
  }

  const raw = extractWithClaude(meta);
  const ext = normalizeExtraction(raw);
  writeRecord(ext, meta, threadUrl);

  markAsDone(message.getThread());
}

/**
 * 既処理判定：history シートに同じ Gmail messageId のレコードがあるか。
 * @param {string} messageId
 * @return {boolean}
 */
function isAlreadyProcessed_(messageId) {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEETS.HISTORY);
  const last = sh.getLastRow();
  if (last < 2) return false;
  const values = sh.getRange(2, 9, last - 1, 1).getValues();  // I 列：メモ
  const needle = `messageId=${messageId}`;
  for (const [v] of values) {
    if (typeof v === 'string' && v.indexOf(needle) >= 0) return true;
  }
  return false;
}

/**
 * 処理中のエラーをハンドリング：errors シートに記録、要手動処理ラベル付与、通知メール送信。
 * @param {GmailMessage} message
 * @param {Error} error
 */
function handleProcessingError_(message, error) {
  console.error(`handleProcessingError: ${error}\n${error.stack || ''}`);
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(SHEETS.ERRORS);
    sh.appendRow([
      new Date(),
      message.getId(),
      maskPII(message.getSubject() || ''),
      maskPII(message.getFrom() || ''),
      error.name || 'Error',
      String(error.message || error).substring(0, 500),
      String(error.stack || '').substring(0, 1000),
    ]);
  } catch (e) {
    console.error(`handleProcessingError: errors シート書き込み失敗 ${e}`);
  }
  try {
    markAsManual(message.getThread());
  } catch (e) {
    console.error(`handleProcessingError: ラベル付与失敗 ${e}`);
  }
  notifyError_(message, error);
}

/**
 * NOTIFY_EMAIL が設定されていれば通知メールを送信。
 * @param {GmailMessage} message
 * @param {Error} error
 */
function notifyError_(message, error) {
  const props = PropertiesService.getScriptProperties();
  const to = props.getProperty(PROPS.NOTIFY_EMAIL);
  if (!to) return;
  try {
    MailApp.sendEmail({
      to: to,
      subject: '[入居問合せ管理] 処理エラー',
      body: [
        '処理エラーが発生しました。要手動処理ラベルを確認してください。',
        '',
        `メッセージID: ${message.getId()}`,
        `件名: ${message.getSubject()}`,
        `エラー: ${error.message || error}`,
      ].join('\n'),
    });
  } catch (e) {
    console.error(`notifyError: 通知メール送信失敗 ${e}`);
  }
}

/**
 * 手動でメールを再キュー（要手動処理ラベルを外し、入居問合せラベルを付け直す）。
 * @param {string} messageId Gmail messageId
 */
function requeueEmail(messageId) {
  const message = GmailApp.getMessageById(messageId);
  if (!message) throw new Error(`メッセージが見つかりません: ${messageId}`);
  const thread = message.getThread();
  const manual = getOrCreateLabel_(LABELS.MANUAL);
  const target = getOrCreateLabel_(LABELS.TARGET);
  thread.removeLabel(manual);
  thread.addLabel(target);
  console.log(`requeueEmail: ${messageId} を再キュー`);
}
