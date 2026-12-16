import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../cloudflare-worker.js', import.meta.url), 'utf8');
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const origin = 'https://vodkaandgimlet-sudo.github.io';
const answer = 'I am going to stay home today.';
const env = { SYNC_KEY: 'test-only', WRITING_AI_PROVIDER: 'openai', OPENAI_API_KEY: 'test-api-key' };
const feedback = {
  originalMeaning: '今日は家にいる予定です。', meaningDifference: '意味のずれはありません。',
  issues: [], minimalCorrection: answer, corrected: "I'm going to stay home today.",
  translation: '今日は家にいる予定です。', grammarAssessment: '文法上の誤りはありません。',
  naturalnessAssessment: '元の英文も自然です。', naturalnessExplanation: '会話では I am を短縮できます。',
  alternative: '', clarificationNeeded: false, clarificationQuestion: '', clarificationOptions: []
};
const completion = data => Response.json({ status: 'completed', output: [
  { type: 'reasoning' }, { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(data) }] }
] });
const call = (path = '/correct', key = 'test-only', requestBody = { mode:'free', answer }, settings = env) =>
  worker.fetch(new Request('https://test.example' + path, {
    method: 'POST', headers: { Origin: origin, 'X-Sync-Key': key }, body: JSON.stringify(requestBody)
  }), settings);
const mock = (t, fn) => t.mock.method(globalThis, 'fetch', fn);

test('GPT option uses Responses with strict schema, preserves the UI contract, and does not need Workers AI', async t => {
  const f = mock(t, async (url, req) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(req.headers.Authorization, 'Bearer test-api-key');
    const payload = JSON.parse(req.body);
    assert.equal(payload.model, 'gpt-5.4-mini-2026-03-17');
    assert.equal(payload.store, false);
    assert.equal(payload.text.format.strict, true);
    assert.deepEqual(Object.keys(payload.text.format.schema.properties), payload.text.format.schema.required);
    assert.deepEqual(JSON.parse(payload.input[1].content), {mode:'free',japanesePrompt:'',sampleAnswer:'',learnerSentence:answer,confirmedIntent:''});
    return completion(feedback);
  });
  const res = await call();
  assert.equal(res.status, 200);
  const result = await res.json();
  assert.equal(result.correctionVersion, '3.4');
  assert.match(result.correctionEngine, /^GPT:/);
  assert.deepEqual(result.feedback.issues, []);
  assert.equal(result.feedback.minimalCorrection, answer);
  assert.equal(result.feedback.originalEnglish, answer);
  assert.equal(f.mock.callCount(), 1);
});

test('authentication and missing key both stop before any external call', async t => {
  const f = mock(t, () => assert.fail('unexpected fetch'));
  assert.equal((await call('/correct', 'wrong')).status, 401);
  const res = await call('/correct', 'test-only', {mode:'free',answer}, {...env,OPENAI_API_KEY:''});
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, 'gpt_not_configured');
  assert.equal(f.mock.callCount(), 0);
});

test('GPT rate limit is clear and does not silently fall back to Workers AI', async t => {
  const f = mock(t, async () => new Response('', {status:429}));
  const res = await call('/correct', 'test-only', {mode:'free',answer}, {...env,AI:{run:()=>assert.fail('unexpected fallback')}});
  assert.equal(res.status, 429);
  assert.equal(f.mock.callCount(), 1);
});

test('an incomplete GPT response is rejected rather than returned as a correction', async t => {
  mock(t, async () => Response.json({status:'incomplete',output:[]}));
  const res = await call();
  assert.equal(res.status, 502);
  assert.equal((await res.json()).error, 'ai_invalid_output');
});

test('Japanese localization uses the same provider and a strict schema', async t => {
  let n = 0;
  mock(t, async (url, req) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    if (++n === 1) return completion({...feedback,grammarAssessment:'This is grammatically correct.'});
    const schema = JSON.parse(req.body).text.format.schema.properties.fields;
    assert.deepEqual(schema.required, ['grammarAssessment']);
    assert.equal(schema.additionalProperties, false);
    return completion({fields:{grammarAssessment:'文法上の誤りはありません。'},reasons:[],options:[]});
  });
  const res = await call();
  assert.equal((await res.json()).feedback.grammarAssessment, feedback.grammarAssessment);
  assert.equal(n, 2);
});

test('leaving the GPT switch off makes no OpenAI request and keeps the old provider', async t => {
  mock(t, () => assert.fail('unexpected fetch'));
  let n = 0;
  const res = await call('/correct', 'test-only', {mode:'free',answer}, {
    SYNC_KEY: 'test-only', AI: {run: async model => {
      n++;
      assert.match(model, /^@cf\//);
      return {response:feedback};
    }}
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).correctionEngine, 'Workers AI 3.4');
  assert.equal(n, 1);
});

test('writing-sync still sends only to Notion, with the engine label', async t => {
  let n = 0;
  mock(t, async (url, req) => {
    assert.match(url, /^https:\/\/api\.notion\.com\/v1\//);
    if (++n === 1) return Response.json({results:[]});
    assert.equal(JSON.parse(req.body).properties['添削エンジン'].rich_text[0].text.content, 'GPT: test-model');
    return Response.json({});
  });
  const res = await call('/writing-sync', 'test-only', {
    id:'test-record-123',date:'2026-12-16',mode:'free',answer,intent:'',minimalCorrection:answer,
    corrected:answer,translation:'今日は家にいます。',reviewText:'',topics:[],engine:'GPT: test-model'
  }, {...env,NOTION_TOKEN:'test-only',NOTION_WRITING_DATA_SOURCE_ID:'test-db'});
  assert.equal(res.status, 200);
  assert.equal(n, 2);
});
