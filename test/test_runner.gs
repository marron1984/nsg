/**
 * test_runner.gs
 * 介護施設 入居問合せ管理システム - テスト実行関数
 *
 * fixtures フォルダのダミーメール 5 件を順番に Claude API に投げ、
 * 抽出 JSON とスプレッドシートへの反映を確認する。
 *
 * 注意：このファイル中の TEST_FIXTURES 配列は test/fixtures/*.txt の中身を
 * 文字列リテラルとして埋め込んだもの。GAS 環境からはファイル読み込みができないため。
 *
 * テスト方法：
 *   1. `initializeSpreadsheet()` 後、Script Properties に CLAUDE_API_KEY 設定
 *   2. `runAllTests()` を実行
 *   3. 各シートに想定通りの行が追加されることを確認
 *   4. クリアしたい場合は `clearAllSheets()` を実行
 */

/** テストフィクスチャ（test/fixtures/*.txt 由来） */
const TEST_FIXTURES = [
  {
    name: 'email_emimen_01',
    subject: '【入居問合せ】山田 花子様のご紹介（要介護3／西淀川希望）',
    from: '紹介担当 <intake@emimen.example.com>',
    date: new Date('2026-05-08T14:32:00+09:00'),
    body: [
      '株式会社AA 軽い住まい ご担当者様',
      'いつもお世話になっております。枝美面（えみめん）相談員の佐藤と申します。',
      '下記の方をご紹介させていただきます。',
      '■ 氏名：山田 花子（やまだ はなこ）',
      '■ フリガナ：ヤマダ ハナコ',
      '■ 生年月日：1938-04-12（87歳）',
      '■ 性別：女性',
      '■ 現住所：大阪府大阪市西淀川区姫里2-3-4',
      '■ 世帯状況：独居（夫が3年前に他界）',
      '■ キーパーソン：山田 太郎（長男）',
      '   電話：090-1234-5678',
      '   メール：taro.yamada@example.com',
      '■ 第二連絡先：山田 美咲（長女） 電話：080-9876-5432',
      '■ 介護度：要介護3（認定有効期限：2026-12-31）',
      '■ 認知症自立度：IIa',
      '■ 障害高齢者自立度：A2',
      '■ ADL 食事：自立 排泄：一部介助 移動：歩行器 入浴：一部介助 着替え：一部介助 整容：自立 服薬：一部介助',
      '■ 既往歴：高血圧、軽度認知症、変形性膝関節症',
      '■ かかりつけ医：西淀川中央クリニック 田中医師',
      '■ 服用薬：アムロジピン、ドネペジル',
      '■ アレルギー：そば',
      '■ 希望入居施設：西淀川',
      '■ 希望入居日：2026-06-01',
      '■ ステータス：面談予定',
      '枝美面 株式会社 相談員 佐藤 健一',
    ].join('\n'),
  },
  {
    name: 'email_emimen_02',
    subject: '【入居問合せ】鈴木様（要介護2）',
    from: '紹介担当 <intake@emimen.example.com>',
    date: new Date('2026-05-09T10:15:00+09:00'),
    body: [
      '軽い住まい ご担当者様',
      '枝美面 相談員 佐藤です。取り急ぎ簡略でお知らせします。',
      'ご利用者：鈴木 一郎 様',
      '要介護度：要介護2',
      '連絡先：娘の鈴木 由美様（075-555-1234）',
      '希望施設：未定',
      '詳細は追ってお送りします。',
      '枝美面 株式会社 佐藤',
    ].join('\n'),
  },
  {
    name: 'email_inhouse_01',
    subject: '相談きました',
    from: '営業 中村 <nakamura@kareni-sumai.example.com>',
    date: new Date('2026-05-10T19:48:00+09:00'),
    body: [
      '今日ケアマネさん経由で90歳のおばあちゃんの相談きました、独居で要介護3っぽい、',
      '長男が東京住み、面談来週入れたい。お名前は田中ハルさん。長男電話は09011112222。',
      'うちは東淀川推し。',
      '中村',
    ].join('\n'),
  },
  {
    name: 'email_inhouse_02',
    subject: 'Re: 相談きました（田中ハルさん 契約済み）',
    from: '営業 中村 <nakamura@kareni-sumai.example.com>',
    date: new Date('2026-05-11T16:20:00+09:00'),
    body: [
      '先日相談きた田中ハルさん（独居・90歳・要介護3、長男電話 090-1111-2222）、',
      '本日重要事項説明と契約完了しました。',
      '入居予定日は 2026-05-25。希望通り東淀川入居です。',
      'よろしくお願いします。',
      '中村',
    ].join('\n'),
  },
  {
    name: 'email_edge_case',
    subject: '入居の件',
    from: '不明 <noreply@somewhere.example.com>',
    date: new Date('2026-05-11T08:00:00+09:00'),
    body: [
      '先日のあの件、進めたいので連絡ください。',
      '高齢のおじいさんで、結構介護必要そうです。',
      '詳細はわからない。',
    ].join('\n'),
  },
];

/**
 * 全テストフィクスチャを順番に流して結果をログに出す。
 * 実 Gmail を介さず、メタ情報を直接渡して writeRecord までを実行する。
 * @return {Array<{name: string, ok: boolean, error: string|null}>}
 */
function runAllTests() {
  console.log('runAllTests: 開始');
  const results = [];
  for (const fx of TEST_FIXTURES) {
    try {
      const meta = {
        id: `test-${fx.name}`,
        subject: fx.subject,
        from: fx.from,
        date: fx.date,
        body: fx.body,
      };
      console.log(`▶ ${fx.name}: Claude 抽出中…`);
      const raw = extractWithClaude(meta);
      const ext = normalizeExtraction(raw);
      console.log(`  抽出結果: ${JSON.stringify(ext.data).substring(0, 300)}…`);
      console.log(`  low=${ext.lowFields.length} medium=${ext.mediumFields.length}`);
      const wr = writeRecord(ext, meta, `https://example.com/test/${fx.name}`);
      console.log(`  書き込み: userId=${wr.userId} isNew=${wr.isNew} status=${wr.oldStatus || '∅'} → ${wr.newStatus}`);
      results.push({ name: fx.name, ok: true, error: null });
      Utilities.sleep(PROCESS_SLEEP_MS);
    } catch (e) {
      console.error(`✗ ${fx.name}: ${e}\n${e.stack || ''}`);
      results.push({ name: fx.name, ok: false, error: String(e) });
    }
  }
  console.log(`runAllTests: 完了 ${JSON.stringify(results)}`);
  return results;
}

/**
 * Claude を呼ばずに、ハードコードしたモック JSON を使って書き込みのみ検証する。
 * API キー未設定時のフォールバックテスト。
 * @return {void}
 */
function runWriteOnlyTest() {
  const mock = {
    applicant: {
      name_sei: { value: '山田', confidence: 'high' },
      name_mei: { value: '花子', confidence: 'high' },
      name_kana_sei: { value: 'ヤマダ', confidence: 'high' },
      name_kana_mei: { value: 'ハナコ', confidence: 'high' },
      birthdate: { value: '1938-04-12', confidence: 'high' },
      age: { value: 87, confidence: 'high' },
      gender: { value: '女性', confidence: 'high' },
      address: { value: '大阪府大阪市西淀川区姫里2-3-4', confidence: 'high' },
      household: { value: '独居', confidence: 'high' },
    },
    key_person: {
      name: { value: '山田 太郎', confidence: 'high' },
      relation: { value: '長男', confidence: 'high' },
      phone: { value: '090-1234-5678', confidence: 'high' },
      email: { value: 'taro.yamada@example.com', confidence: 'high' },
    },
    second_contact: {
      name: { value: null, confidence: 'low' },
      phone: { value: null, confidence: 'low' },
    },
    care: {
      care_level: { value: '要介護3', confidence: 'high' },
      certification_expiry: { value: '2026-12-31', confidence: 'high' },
      dementia_level: { value: 'IIa', confidence: 'high' },
      disability_level: { value: 'A2', confidence: 'high' },
    },
    adl: {
      meal: { value: '自立', confidence: 'high' },
      toilet: { value: '一部介助', confidence: 'high' },
      mobility: { value: '歩行器', confidence: 'high' },
      bath: { value: '一部介助', confidence: 'high' },
      dressing: { value: '一部介助', confidence: 'high' },
      grooming: { value: '自立', confidence: 'high' },
      medication: { value: '一部介助', confidence: 'high' },
    },
    medical: {
      treatments: { value: [], confidence: 'high' },
      history: { value: '高血圧、軽度認知症', confidence: 'high' },
      doctor: { value: '西淀川中央クリニック 田中医師', confidence: 'high' },
      medications: { value: 'アムロジピン', confidence: 'high' },
      allergies: { value: 'そば', confidence: 'high' },
    },
    intake: {
      status_estimate: { value: '面談予定', confidence: 'high' },
      desired_facility: { value: '西淀川', confidence: 'high' },
      desired_move_in_date: { value: '2026-06-01', confidence: 'high' },
      source: { value: '枝美面', confidence: 'high' },
      source_staff: { value: '佐藤 健一', confidence: 'high' },
    },
    free_memo: null,
  };
  const ext = normalizeExtraction(mock);
  const meta = {
    id: 'test-mock-001',
    subject: '【入居問合せ】山田 花子様（モック）',
    from: '紹介担当 <intake@emimen.example.com>',
    date: new Date(),
    body: '（モックテスト用）',
  };
  const r = writeRecord(ext, meta, 'https://example.com/mock');
  console.log(`runWriteOnlyTest: ${JSON.stringify(r)}`);
}

/**
 * 全シートをクリア（ヘッダーは保持）。テストの再実行前に使う。
 * @return {void}
 */
function clearAllSheets() {
  const ss = SpreadsheetApp.getActive();
  [SHEETS.MASTER, SHEETS.STATUS, SHEETS.ADL, SHEETS.HISTORY, SHEETS.ERRORS].forEach(name => {
    const sh = ss.getSheetByName(name);
    if (!sh) return;
    const last = sh.getLastRow();
    if (last >= 2) sh.deleteRows(2, last - 1);
  });
  console.log('clearAllSheets: 完了（ヘッダー以外を全削除）');
}
