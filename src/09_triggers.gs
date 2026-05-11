/**
 * 09_triggers.gs
 * 介護施設 入居問合せ管理システム - トリガー設定
 *
 *   時間トリガー：5 分おきに processNewEmails を実行
 *   onEdit トリガー：手動でステータスを編集したとき history と最終更新日を更新
 *
 * テスト方法：
 *   1. `installTriggers()` を実行
 *   2. GAS エディタ左サイドの「時計」アイコンで 2 つのトリガーが登録されたことを確認
 *   3. `removeTriggers()` で削除可能
 */

/**
 * 既存トリガーを全削除してから、必要なトリガーを登録する。
 * @return {void}
 */
function installTriggers() {
  removeTriggers();
  ScriptApp.newTrigger('processNewEmails')
    .timeBased()
    .everyMinutes(5)
    .create();
  ScriptApp.newTrigger('onEditHandler')
    .forSpreadsheet(SpreadsheetApp.getActive())
    .onEdit()
    .create();
  console.log('installTriggers: 完了（5分時間トリガー + onEdit）');
}

/**
 * このスクリプトに紐付くトリガーを全削除する。
 * @return {void}
 */
function removeTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  for (const t of triggers) {
    ScriptApp.deleteTrigger(t);
  }
  console.log(`removeTriggers: ${triggers.length} 件のトリガーを削除`);
}
