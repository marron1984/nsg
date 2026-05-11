/**
 * 03_claude_api.gs
 * 介護施設 入居問合せ管理システム - Claude API 呼び出し
 *
 * Claude Messages API を呼び出して JSON 抽出する。
 * 3 回リトライ・指数バックオフ。fenced code block を含むレスポンスもサニタイズして JSON.parse する。
 *
 * テスト方法：
 *   1. Script Properties に CLAUDE_API_KEY を設定
 *   2. `function testClaude() { console.log(extractWithClaude({subject:'問合せ',from:'a@b',date:new Date(),body:'山田太郎さん、要介護3'})); }` を実行
 *   3. JSON が返ることを確認
 */

/**
 * メールメタ情報を Claude API に投げて構造化抽出する。
 * @param {{id: string, subject: string, from: string, date: Date, body: string}} meta
 * @return {Object} 抽出 JSON（スキーマ準拠）
 */
function extractWithClaude(meta) {
  const props = PropertiesService.getScriptProperties();
  const apiKey = props.getProperty(PROPS.CLAUDE_API_KEY);
  if (!apiKey) {
    throw new Error('CLAUDE_API_KEY が Script Properties に設定されていません');
  }
  const model = props.getProperty(PROPS.CLAUDE_MODEL) || DEFAULT_CLAUDE_MODEL;

  const systemPrompt = buildSystemPrompt_();
  const userPrompt = buildUserPrompt_(meta);

  const payload = {
    model: model,
    max_tokens: 4096,
    temperature: 0,
    system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
  };

  const responseText = callClaudeWithRetry_(apiKey, payload);
  return parseClaudeJson_(responseText);
}

/**
 * Claude API を 3 回リトライしながら呼び出す。
 * @param {string} apiKey
 * @param {Object} payload
 * @return {string} content[0].text
 */
function callClaudeWithRetry_(apiKey, payload) {
  let lastErr = null;
  for (let attempt = 0; attempt < CLAUDE_RETRY_COUNT; attempt++) {
    try {
      const response = UrlFetchApp.fetch(CLAUDE_API_ENDPOINT, {
        method: 'post',
        contentType: 'application/json',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': CLAUDE_API_VERSION,
        },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true,
      });
      const code = response.getResponseCode();
      const text = response.getContentText();
      if (code >= 200 && code < 300) {
        const parsed = JSON.parse(text);
        if (!parsed.content || parsed.content.length === 0) {
          throw new Error(`Claude レスポンスに content が含まれていません: ${text}`);
        }
        return parsed.content[0].text;
      }
      if (code === 429 || code >= 500) {
        lastErr = new Error(`Claude API HTTP ${code}: ${text}`);
        const wait = CLAUDE_RETRY_BACKOFF_MS * Math.pow(2, attempt);
        console.log(`Claude API リトライ (${attempt + 1}/${CLAUDE_RETRY_COUNT}) ${wait}ms 待機: HTTP ${code}`);
        Utilities.sleep(wait);
        continue;
      }
      throw new Error(`Claude API HTTP ${code}: ${text}`);
    } catch (e) {
      lastErr = e;
      if (attempt < CLAUDE_RETRY_COUNT - 1) {
        const wait = CLAUDE_RETRY_BACKOFF_MS * Math.pow(2, attempt);
        console.log(`Claude API 例外リトライ (${attempt + 1}/${CLAUDE_RETRY_COUNT}) ${wait}ms 待機: ${e}`);
        Utilities.sleep(wait);
      }
    }
  }
  throw lastErr || new Error('Claude API 呼び出し失敗（原因不明）');
}

/**
 * Claude のテキストレスポンスから JSON 部分を抽出して parse する。
 * fenced code block・前後の説明文を許容する。
 * @param {string} text
 * @return {Object}
 */
function parseClaudeJson_(text) {
  let cleaned = text.trim();

  // fenced code block 除去
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  // 先頭の { から最後の } までを抽出
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    cleaned = cleaned.substring(firstBrace, lastBrace + 1);
  }

  try {
    return JSON.parse(cleaned);
  } catch (e) {
    throw new Error(`Claude JSON parse 失敗: ${e}\n生レスポンス: ${text.substring(0, 500)}`);
  }
}

/**
 * システムプロンプトを構築。
 * @return {string}
 */
function buildSystemPrompt_() {
  return [
    'あなたは介護施設の入居問合せメールから情報を抽出する専門アシスタントです。',
    '日本の介護業界の用語・略語に精通しており、表記ゆれを正規化できます。',
    '出力は必ず指定された JSON スキーマに準拠してください。',
    '説明文・前置き・コードブロック記号は一切出力せず、JSON のみを返してください。',
  ].join('\n');
}

/**
 * ユーザープロンプトを構築。
 * @param {{subject: string, from: string, date: Date, body: string}} meta
 * @return {string}
 */
function buildUserPrompt_(meta) {
  const dateStr = Utilities.formatDate(meta.date, TIMEZONE, 'yyyy-MM-dd HH:mm');
  const todayStr = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');

  return [
    '以下のメールから、入居希望者の情報を抽出してください。',
    '',
    `本日の日付：${todayStr}（年齢から生年月日を逆算する際の基準日）`,
    '',
    '【抽出ルール】',
    '- メール本文に明記されていない項目は必ず null を返す（推測で埋めない）',
    '- 各項目に confidence（high／medium／low）を付与',
    '  - high: 本文に明示的に記載',
    '  - medium: 文脈から確実に推定可能',
    '  - low: 推測の域を出ない',
    '- 要介護度は「要支援1」「要支援2」「要介護1」〜「要介護5」「申請中」「未認定」のいずれかに正規化',
    '- 氏名は姓と名を分割し、フリガナを推定してカタカナで付与',
    '- 電話番号はハイフン区切りに統一（例：090-1234-5678）',
    '- 生年月日は YYYY-MM-DD 形式。年齢のみ記載の場合は本日の日付から逆算した推定値を返し confidence=medium',
    '- ステータスは本文の表現から「問合せ」「面談予定」「面談済」「アセスメント済」「契約済」「入居予定」のいずれかを推定',
    '- 紹介元は送信元ドメインや署名から判定（枝美面／自社／その他）',
    '- ADL 項目は記載があるもののみ埋める',
    '',
    '【出力スキーマ】',
    getSchemaText_(),
    '',
    `【件名】${meta.subject}`,
    `【送信元】${meta.from}`,
    `【受信日時】${dateStr}`,
    '【本文】',
    meta.body,
  ].join('\n');
}

/**
 * 出力スキーマのドキュメント文字列。
 * @return {string}
 */
function getSchemaText_() {
  return JSON.stringify({
    applicant: {
      name_sei: { value: 'string|null', confidence: 'high|medium|low' },
      name_mei: { value: 'string|null', confidence: 'high|medium|low' },
      name_kana_sei: { value: 'string|null', confidence: 'high|medium|low' },
      name_kana_mei: { value: 'string|null', confidence: 'high|medium|low' },
      birthdate: { value: 'YYYY-MM-DD|null', confidence: 'high|medium|low' },
      age: { value: 'number|null', confidence: 'high|medium|low' },
      gender: { value: '男性|女性|不明', confidence: 'high|medium|low' },
      address: { value: 'string|null', confidence: 'high|medium|low' },
      household: { value: '独居|夫婦のみ|子世帯同居|その他|不明', confidence: 'high|medium|low' },
    },
    key_person: {
      name: { value: 'string|null', confidence: 'high|medium|low' },
      relation: { value: 'string|null', confidence: 'high|medium|low' },
      phone: { value: 'string|null', confidence: 'high|medium|low' },
      email: { value: 'string|null', confidence: 'high|medium|low' },
    },
    second_contact: {
      name: { value: 'string|null', confidence: 'high|medium|low' },
      phone: { value: 'string|null', confidence: 'high|medium|low' },
    },
    care: {
      care_level: { value: 'string|null', confidence: 'high|medium|low' },
      certification_expiry: { value: 'YYYY-MM-DD|null', confidence: 'high|medium|low' },
      dementia_level: { value: 'string|null', confidence: 'high|medium|low' },
      disability_level: { value: 'string|null', confidence: 'high|medium|low' },
    },
    adl: {
      meal: { value: '自立|一部介助|全介助|null', confidence: 'high|medium|low' },
      toilet: { value: '自立|一部介助|全介助|null', confidence: 'high|medium|low' },
      mobility: { value: '自立|杖|歩行器|車椅子|寝たきり|null', confidence: 'high|medium|low' },
      bath: { value: '自立|一部介助|全介助|null', confidence: 'high|medium|low' },
      dressing: { value: '自立|一部介助|全介助|null', confidence: 'high|medium|low' },
      grooming: { value: '自立|一部介助|全介助|null', confidence: 'high|medium|low' },
      medication: { value: '自己管理|一部介助|全介助|null', confidence: 'high|medium|low' },
    },
    medical: {
      treatments: { value: ['string'], confidence: 'high|medium|low' },
      history: { value: 'string|null', confidence: 'high|medium|low' },
      doctor: { value: 'string|null', confidence: 'high|medium|low' },
      medications: { value: 'string|null', confidence: 'high|medium|low' },
      allergies: { value: 'string|null', confidence: 'high|medium|low' },
    },
    intake: {
      status_estimate: { value: '問合せ|面談予定|面談済|アセスメント済|契約済|入居予定', confidence: 'high|medium|low' },
      desired_facility: { value: '西淀川|東淀川|パシフィック塚本|老人ホーム|未定', confidence: 'high|medium|low' },
      desired_move_in_date: { value: 'YYYY-MM-DD|null', confidence: 'high|medium|low' },
      source: { value: '枝美面|自社|その他', confidence: 'high|medium|low' },
      source_staff: { value: 'string|null', confidence: 'high|medium|low' },
    },
    free_memo: 'string|null',
  }, null, 2);
}
