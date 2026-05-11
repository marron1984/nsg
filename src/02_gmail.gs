/**
 * 02_gmail.gs
 * 介護施設 入居問合せ管理システム - Gmail 取得・ラベル管理
 *
 * ラベル「入居問合せ」が付いていて、まだ「処理済」「要手動処理」が付いていないメールを取得する。
 *
 * テスト方法：
 *   1. Gmail で適当なメールに「入居問合せ」ラベルを付ける
 *   2. GAS エディタで `function testFetch() { console.log(fetchPendingMessages()); }` を実行
 *   3. メールが取得できることを確認
 */

/**
 * 未処理の問合せメールを取得する。
 * @return {Array<{message: GmailMessage, threadUrl: string}>}
 */
function fetchPendingMessages() {
  const threads = GmailApp.search(GMAIL_QUERY, 0, 50);
  const results = [];

  for (const thread of threads) {
    const messages = thread.getMessages();
    for (const message of messages) {
      results.push({
        message: message,
        threadUrl: `https://mail.google.com/mail/u/0/#inbox/${thread.getId()}`,
      });
    }
  }
  console.log(`fetchPendingMessages: ${results.length} 件取得`);
  return results;
}

/**
 * 指定スレッドに「処理済」ラベルを付与し「入居問合せ」を外す。
 * @param {GmailThread} thread
 */
function markAsDone(thread) {
  const doneLabel = getOrCreateLabel_(LABELS.DONE);
  const targetLabel = getOrCreateLabel_(LABELS.TARGET);
  thread.addLabel(doneLabel);
  thread.removeLabel(targetLabel);
}

/**
 * 指定スレッドに「要手動処理」ラベルを付与する。
 * @param {GmailThread} thread
 */
function markAsManual(thread) {
  const manualLabel = getOrCreateLabel_(LABELS.MANUAL);
  thread.addLabel(manualLabel);
}

/**
 * ラベルを取得（無ければ作成）。
 * @param {string} name
 * @return {GmailLabel}
 */
function getOrCreateLabel_(name) {
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}

/**
 * メール本文を取得し、長すぎる場合は MAX_BODY_LENGTH まで切り詰める。
 * プレーンテキスト優先、無ければ HTML をタグ除去。
 * @param {GmailMessage} message
 * @return {string}
 */
function getBodyText(message) {
  let body = message.getPlainBody() || '';
  if (!body) {
    body = (message.getBody() || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
  }
  body = body.replace(/\r\n/g, '\n').trim();
  if (body.length > MAX_BODY_LENGTH) {
    body = body.substring(0, MAX_BODY_LENGTH) + '\n...[truncated]';
  }
  return body;
}

/**
 * メールメタ情報を抽出。
 * @param {GmailMessage} message
 * @return {{id: string, subject: string, from: string, date: Date, body: string}}
 */
function extractMessageMeta(message) {
  return {
    id: message.getId(),
    subject: message.getSubject() || '(件名なし)',
    from: message.getFrom() || '',
    date: message.getDate(),
    body: getBodyText(message),
  };
}

/**
 * Gmail メッセージ URL を生成。
 * @param {GmailMessage} message
 * @return {string}
 */
function getMessageUrl(message) {
  const threadId = message.getThread().getId();
  return `https://mail.google.com/mail/u/0/#inbox/${threadId}`;
}

/**
 * 氏名・電話番号をマスキング（ログ出力用）。
 * @param {string} text
 * @return {string}
 */
function maskPII(text) {
  if (!text) return '';
  return text
    .replace(/0\d{1,4}[- ]?\d{1,4}[- ]?\d{4}/g, '***-****-****')
    .replace(/[一-龥]{2,4}(?=さん|様|氏)/g, '***');
}
