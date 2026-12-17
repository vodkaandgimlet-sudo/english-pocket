import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import vm from "node:vm";

const script=await readFile(new URL("../writing-ui.js",import.meta.url),"utf8");
const source="I have not decided that one yet.";
const base={
 originalEnglish:source,originalMeaning:"まだその件について決めていません。",
 grammarAssessment:"文法上の誤りはありません。",naturalnessAssessment:"自然です。",
 minimalCorrection:"I have not decided that yet.",corrected:"We haven't decided on that yet.",
 translation:"私たちはまだその件について決めていません。",issues:[],
 naturalnessExplanation:"minimalCorrection は自然ではありません。corrected はより自然です。",
 alternative:"I haven't decided on that yet."
};
async function run(review,{ja="まだその件について決めていません。",free=false}={}){
 const nodes=new Map(), sent=[];
 const node=()=>({value:"",children:[],classList:{add(){},remove(){},toggle(){}},append(e){this.children.push(e);},replaceChildren(){this.children=[];},addEventListener(){},scrollIntoView(){}});
 const elem=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);};
 const disk=new Map([["english-pocket-sync-v1",JSON.stringify({endpoint:"https://example.test",secret:"test-only-key-long-enough"})]]);
 const context={
  window:{ENGLISH_POCKET_WRITING_PROMPTS:[{id:"1",area:"友達",ja,grammar:"現在完了"}],addEventListener(){}},
  document:{getElementById:elem,createElement:node,querySelectorAll:()=>[]},
  navigator:{onLine:true},localStorage:{getItem:k=>disk.get(k),setItem:(k,v)=>disk.set(k,v)},crypto:{randomUUID:()=>"test-id"},
  URL,fetch:async (url,req)=>{sent.push([url,JSON.parse(req.body)]);return {ok:true,json:async()=>({ok:true,correctionVersion:"3.4",correctionEngine:"Workers AI 3.5",feedback:review})};}
 };
 vm.runInNewContext(script,context);
 if(free)elem("writingTabFree").onclick();
 elem("writingInput").value=review.originalEnglish;
 elem("writingSubmit").onclick();
 await new Promise(resolve=>setImmediate(resolve));
 const shown=elem("writingFeedback").children.map(x=>x.textContent).join("\n");
 return {shown,sent,status:elem("writingStatus").textContent};
}
test("guided screenshot: section 4 preserves I, explains the correction, and syncs the shown version",async()=>{
 const r=await run(base);
 assert.match(r.shown,/④ 会話でより自然に言うと\nI haven't decided on that yet\./);
 assert.match(r.shown,/日本語訳：私はまだその件について決めていません/);
 assert.match(r.shown,/have not.*haven’t.*decide on that/);
 assert.doesNotMatch(r.shown,/minimalCorrection|corrected|We haven't|別の表現/);
 assert.equal(r.sent.length,2);
 assert.equal(r.sent[1][1].corrected,"I haven't decided on that yet.");
});
test("a prompt explicitly about we can intentionally correct the learner's pronoun",async()=>{
 const r=await run(base,{ja:"私たちはまだその件について決めていません。"});
 assert.match(r.shown,/④ 会話でより自然に言うと\nWe haven't decided on that yet\./);
 assert.doesNotMatch(r.shown,/別の表現：I haven't/);
});
test("free writing: preserve that one if it refers to a specific choice",async()=>{
 const r=await run({...base,originalMeaning:"まだそれに決めていません。"},{free:true});
 assert.match(r.shown,/④ 会話でより自然に言うと\nI haven't decided on that one yet\./);
});
test("fall back to section 3 rather than display a changed speaker or wrong translation",async()=>{
 const r=await run({...base,originalEnglish:"I have been busy.",minimalCorrection:"I have been busy.",corrected:"We've been busy.",alternative:"We were busy.",translation:"私たちは忙しかったです。"});
 assert.match(r.shown,/④ 会話でより自然に言うと\nI have been busy\./);
 assert.doesNotMatch(r.shown,/We've been|日本語訳|We were/);
 assert.equal(r.sent.length,1);
});
test("withhold both versions if no rewrite keeps the speaker",async()=>{
 const r=await run({...base,originalEnglish:"I have been busy.",minimalCorrection:"We have been busy.",corrected:"We've been busy."},{free:true});
 assert.match(r.status,/主語が変わる修正文は表示していません/);
 assert.doesNotMatch(r.shown,/We've been busy/);
});
test("no schema fields in an unrelated naturalness explanation",async()=>{
 const r=await run({...base,originalEnglish:"I have been busy.",minimalCorrection:"I have been busy.",corrected:"I've been busy.",alternative:"",translation:"忙しいです。"});
 assert.match(r.shown,/I've been busy/);
 assert.doesNotMatch(r.shown,/minimalCorrection|corrected/);
});
