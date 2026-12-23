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
 const flatten=x=>[x.textContent||"",...x.children.flatMap(flatten)];
 const shown=elem("writingFeedback").children.flatMap(flatten).filter(Boolean).join("\n");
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

const wh={...base,originalEnglish:"When I do my work?",originalMeaning:"私はいつ仕事をするの？",grammarAssessment:"疑問文の構成と時制の表現が正しくありません。",minimalCorrection:"When do I do my work?",corrected:"When do I do my work?",translation:"私はいつ仕事をするの？",issues:[{kind:"grammar",quote:"When I do my work",fix:"When I am doing my work",reason:"現在進行形の時制を表すために、am doingを使用します。"}],naturalnessExplanation:"時制の表現が正しいため、より自然です。",alternative:""};
test("user screenshot: correct the reason from the actual missing auxiliary",async()=>{
 const r=await run(wh,{free:true});
 assert.match(r.shown,/When I do my work\? → When do I do my work\?/);
 assert.match(r.shown,/最初の do は疑問文を作る助動詞.*2つ目の do は「する」/);
 assert.doesNotMatch(r.shown,/進行形|時制の表現|am doing/);
 assert.match(r.shown,/③と④は同じ英文/);
 assert.match(r.sent[1][1].reviewText,/助動詞/);
 assert.doesNotMatch(r.sent[1][1].reviewText,/am doing/);
});
test("the auxiliary pattern generalizes to different wh questions",async()=>{
 for(const [originalEnglish,minimalCorrection] of [["Where you work?","Where do you work?"],["Why they go there?","Why do they go there?"],["What we need?","What do we need?"]]){
  const r=await run({...wh,originalEnglish,minimalCorrection,corrected:minimalCorrection,issues:[]},{free:true});
  assert.match(r.shown,/助動詞/);assert.match(r.shown,/その後ろの動詞は原形/);
 }
});
test("unrelated or unchanged quoted edits are hidden",async()=>{
 const r=await run({...wh,originalEnglish:"She go to school.",minimalCorrection:"She goes to school.",corrected:"She goes to school.",issues:[
 {kind:"grammar",quote:"She is",fix:"She was",reason:"過去形にします。"},
 {kind:"grammar",quote:"go",fix:"going",reason:"現在進行形にします。"},
 {kind:"grammar",quote:"school",fix:"school",reason:"語順が誤りです。"},
 {kind:"grammar",quote:"go",fix:"goes",reason:"三人称単数なので s をつけます。"}]},{free:true});
 assert.match(r.shown,/go → goes/);assert.match(r.shown,/三人称単数/);
 assert.doesNotMatch(r.shown,/She was|go → going|school → school/);
 assert.doesNotMatch(r.sent[1][1].reviewText,/She was|going/);
});
test("a grounded edit with a contradictory reason retains only a cautious explanation",async()=>{
 const r=await run({...wh,originalEnglish:"She go to school.",minimalCorrection:"She goes to school.",corrected:"She goes to school.",issues:[{kind:"grammar",quote:"go",fix:"goes",reason:"現在進行形を使います。"}]},{free:true});
 assert.match(r.shown,/go → goes/);assert.match(r.shown,/正確な理由を確認できなかった/);
 assert.doesNotMatch(r.shown,/現在進行形/);
});
test("valid progressive correction stays visible when the edit demonstrates it",async()=>{
 const r=await run({...wh,originalEnglish:"She study now.",minimalCorrection:"She is studying now.",corrected:"She is studying now.",issues:[{kind:"grammar",quote:"study",fix:"is studying",reason:"今している動作なので現在進行形を使います。"}]},{free:true});
 assert.match(r.shown,/study → is studying/);assert.match(r.shown,/今している動作なので現在進行形/);
});
test("valid unchanged question does not get a hallucinated correction",async()=>{
 const r=await run({...wh,originalEnglish:"When do I work?",minimalCorrection:"When do I work?",corrected:"When do I work?",issues:[{kind:"grammar",quote:"do",fix:"am doing",reason:"現在進行形を使います。"}]},{free:true});
 assert.match(r.shown,/③は原文と同じ英文/);assert.doesNotMatch(r.shown,/am doing|現在進行形/);
});
test("an actual change with no grounded explanation is explicitly withheld",async()=>{
 const r=await run({...wh,originalEnglish:"She go to school.",minimalCorrection:"She goes to school.",corrected:"She goes to school.",issues:[{kind:"grammar",quote:"go",fix:"went",reason:"過去形にします。"}]},{free:true});
 assert.match(r.shown,/②の指摘は保留/);assert.doesNotMatch(r.shown,/went|過去形/);
});
test("a fix already elsewhere is not sufficient evidence of a correction",async()=>{
 const r=await run({...wh,originalEnglish:"I play tennis and watch TV.",minimalCorrection:"I play tennis and watch TV.",corrected:"I enjoy tennis and watch TV.",issues:[{kind:"wording",quote:"play",fix:"watch",reason:"この表現が自然です。"}]},{free:true});
 assert.doesNotMatch(r.shown,/play → watch/);
});

test("did and does explanations follow the actual verb change",async()=>{
 for(const [originalEnglish,minimalCorrection,expected] of [
 ["Why did they drank together?","Why did they drink together?",/did がすでに過去.*原形 drink/],
 ["When she works?","When does she work?",/does を置き.*原形 work/],
 ["Where she went?","Where did she go?",/did を置き.*原形 go/],
 ["Why does he likes it?","Why does he like it?",/does がすでに三人称単数.*原形 like/]]){
  const r=await run({...wh,originalEnglish,minimalCorrection,corrected:minimalCorrection},{free:true});
  assert.match(r.shown,expected);assert.doesNotMatch(r.shown,/進行形|am doing/);
 }
});
