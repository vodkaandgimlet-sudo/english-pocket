import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const path=process.env.BASELINE_WORKER ? new URL(process.env.BASELINE_WORKER, import.meta.url) : new URL("../cloudflare-worker.js", import.meta.url);
const src=await readFile(path,"utf8");
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(src).toString("base64"));
const label="https://vodkaandgimlet-sudo.github.io";
const issue=(quote,fix,reason="動詞の形を直します。",kind="grammar")=>({quote,fix,reason,kind});
const reply=(text, delta={})=>({
  originalMeaning:"元の英文の意味です。",meaningDifference:"意味のずれはありません。",
  issues:[],minimalCorrection:text,corrected:text,translation:"元の意味です。",
  grammarAssessment:"文法上の誤りはありません。",naturalnessAssessment:"自然です。",
  naturalnessExplanation:"元の表現も使えます。",alternative:"",
  clarificationNeeded:false,clarificationQuestion:"",clarificationOptions:[],...delta
});
const call=(path,body,env,key="unit-test-key")=>worker.fetch(new Request("https://test.example"+path,{
  method:"POST",headers:{"Origin":label,"X-Sync-Key":key,"Content-Type":"application/json"},body:JSON.stringify(body)
}),env);
async function correct(answer, outputs, extra={}) {
  let count=0;
  const res=await call("/correct",{mode:"free",answer,...extra},{SYNC_KEY:"unit-test-key",AI:{run:async model=>{
    assert.equal(model,"@cf/meta/llama-3.3-70b-instruct-fp8-fast");
    assert.ok(count<outputs.length,"unexpected extra model request");
    const output=outputs[count++];
    if(output instanceof Error)throw output;
    return {response:structuredClone(output)};
  }}});
  return {status:res.status,data:await res.json(),count};
}
test("present third-person negation uses doesn't, not don't",async()=>{
  const r=await correct("He isn't work on Sundays.",[reply("He doesn't work on Sundays.",{issues:[issue("isn't work","doesn't work")]})]);
  assert.equal(r.data.feedback.issues[0].fix,"doesn't work");
  assert.equal(r.data.feedback.minimalCorrection,"He doesn't work on Sundays.");
});
test("past negation uses didn't for the same structure",async()=>{
  const r=await correct("She wasn't know him.",[reply("She didn't know him.")]);
  assert.equal(r.data.feedback.issues[0].fix,"didn't know");
});
test("future going to takes the base verb even if the model missed it",async()=>{
  const r=await correct("I am going to studying tonight.",[reply("I am going to studying tonight.")]);
  assert.equal(r.data.feedback.corrected,"I am going to study tonight.");
  assert.match(r.data.feedback.issues[0].reason,/原形 study/);
});
test("going to the store expresses a destination, not going to + verb",async()=>{
  const r=await correct("I am going to the store.",[reply("I am going to the store.",{naturalnessExplanation:"the store は行き先です。"})]);
  assert.deepEqual(r.data.feedback.issues,[]);
  assert.match(r.data.feedback.naturalnessExplanation,/行き先/);
});
test("a correct plan needs no grammar correction; contraction is optional",async()=>{
  const s="I am going to study tonight.";
  const r=await correct(s,[reply("I'm going to study tonight.",{issues:[issue("I am","I'm","短縮できます。")]})]);
  assert.equal(r.data.feedback.minimalCorrection,s);
  assert.equal(r.data.feedback.issues[0].kind,"wording");
});
test("that morning does not mean wondered that a claim was true",async()=>{
  const s="I wondered that morning whether it would rain.";
  const r=await correct(s,[reply(s)]);
  assert.deepEqual(r.data.feedback.issues,[]);
  assert.equal(r.data.clarification,null);
});
test("did explanation names base form, not past form",async()=>{
  const r=await correct("Why did they drank together?",[reply("Why did they drink together?",{issues:[issue("drank","drink","後ろには過去形が必要です。")]})]);
  assert.match(r.data.feedback.issues[0].reason,/原形 drink/);
  assert.doesNotMatch(r.data.feedback.issues[0].reason,/過去形が必要/);
});
test("past be uses inversion, not did",async()=>{
  const r=await correct("Why did they be at the office?",[reply("Why were they at the office?")]);
  assert.equal(r.data.feedback.issues[0].fix,"were they");
  assert.match(r.data.feedback.issues[0].reason,/主語の前/);
});
test("missing question mark is not a grammatical error",async()=>{
  const r=await correct("Where do they go now",[reply("Where do they go now?",{issues:[issue("now","now?","記号が必要です。")]})]);
  assert.equal(r.data.feedback.issues[0].kind,"wording");
  assert.equal(r.data.feedback.corrected,"Where do they go now?");
});
test("space before punctuation is not a grammatical error",async()=>{
  const r=await correct("Why do they study French ?",[reply("Why do they study French?",{issues:[issue("French ?","French?","空白を削ります。")]})]);
  assert.equal(r.data.feedback.issues[0].kind,"wording");
  assert.equal(r.data.feedback.minimalCorrection,"Why do they study French?");
});
test("genuinely ambiguous wondered that asks before final feedback",async()=>{
  const r=await correct("I wondered that she left.",[reply("I was surprised that she had left.")]);
  assert.equal(r.data.clarification.options.length,2);
  assert.match(r.data.clarification.options[1],/その事実/);
});
test("stay home is not interchangeable with relax at home",async()=>{
  const s="I'm going to stay home tomorrow.";
  const r=await correct(s,[reply("I'm going to relax at home tomorrow.",{translation:"明日は家でくつろぎます。",issues:[issue("stay home","relax at home","より自然です。","wording")]})]);
  assert.equal(r.data.feedback.corrected,s);
  assert.equal(r.data.feedback.translation,"明日は家にいる予定です。");
  assert.deepEqual(r.data.feedback.issues,[]);
});
test("re-running with confirmed intent rebuilds issue list and wording",async()=>{
  const original="They goed over.";
  const r=await correct(original,[
    reply(original,{issues:[issue("goed","went")]}),
    reply("They went over.",{issues:[issue("goed over","went over","go over の過去形は went over です。")]})
  ],{intent:"彼らは向こうへ行った。"});
  assert.equal(r.count,2);
  assert.equal(r.data.feedback.issues[0].quote,"goed over");
  assert.equal(r.data.feedback.corrected,"They went over.");
});
test("unlocalized grammar reasoning is withheld, not sent as confirmed feedback",async()=>{
  const r=await correct("They goed home.",[
    reply("They went home.",{issues:[issue("goed","went","Use the irregular past form.")]}),
    new Error("localization unavailable")
  ]);
  assert.equal(r.data.partial,true);
  assert.deepEqual(r.data.issues,[]);
  assert.equal(r.data.feedback,undefined);
});
test("a different guided answer with the same intent remains valid",async()=>{
  const s="I am working from home tomorrow.";
  const r=await correct(s,[reply(s)],{mode:"guided",ja:"明日は家で仕事します。",reference:"I'll work from home tomorrow."});
  assert.deepEqual(r.data.feedback.issues,[]);
  assert.equal(r.data.feedback.minimalCorrection,s);
});
test("rate limit is reported without trying a different provider",async()=>{
  const r=await correct("I am ready.",[new Error("429 daily limit")]);
  assert.equal(r.status,429);
  assert.equal(r.count,1);
});
test("writing-sync still writes the same Notion properties without using AI", async t=>{
  let calls=0;
  t.mock.method(globalThis,"fetch",async (url,req)=>{
    assert.match(url,/^https:\/\/api\.notion\.com\/v1\//);
    if (++calls===1) return Response.json({results:[]});
    const data=JSON.parse(req.body);
    assert.equal(data.properties["添削エンジン"].rich_text[0].text.content,"Workers AI 3.5");
    assert.equal(data.properties["原文"].rich_text[0].text.content,"I am ready.");
    return Response.json({});
  });
  const r=await call("/writing-sync",{id:"sample-record-123",date:"2026-12-16",mode:"free",answer:"I am ready.",
    corrected:"I am ready.",minimalCorrection:"I am ready.",translation:"準備できています。",reviewText:"",topics:[],intent:"",engine:"Workers AI 3.5"
  },{SYNC_KEY:"unit-test-key",NOTION_TOKEN:"unit-test-notion",NOTION_WRITING_DATA_SOURCE_ID:"test-only"});
  assert.equal(r.status,200);
  assert.equal(calls,2);
});

test("live finding: a misleading motion explanation is replaced",async()=>{
  const s="I am going to the store.";
  const r=await correct(s,[reply(s,{naturalnessExplanation:"現在進行形で、ここは未来の予定の be going to です。"})]);
  assert.match(r.data.feedback.naturalnessExplanation,/to の後ろは行き先/);
});
test("live finding: why cannot be translated as what",async()=>{
  const r=await correct("Why did they drank together?",[reply("Why did they drink together?",{translation:"彼らは一緒に何を飲んだのか？"})]);
  assert.equal(r.data.feedback.translation,"なぜ彼らは一緒に飲んだのですか？");
  assert.match(r.data.feedback.naturalnessExplanation,/原形 drink/);
});
test("live finding: now is not from now on",async()=>{
  const r=await correct("Where do they go now",[reply("Where will they go from now on",{issues:[issue("now","from now on","より自然です。","wording")],translation:"彼らは今後どこに行くのか？"})]);
  assert.equal(r.data.feedback.corrected,"Where do they go now?");
  assert.doesNotMatch(r.data.feedback.translation,/今後/);
  assert.equal(r.data.feedback.issues[0].kind,"wording");
});
test("live finding: clarification does not label the unclear source as correct",async()=>{
  const r=await correct("I wondered that she left.",[reply("I was surprised that she left.")]);
  assert.match(r.data.feedback.grammarAssessment,/意味によって直し方/);
  assert.equal(r.data.clarification.options.length,2);
});
