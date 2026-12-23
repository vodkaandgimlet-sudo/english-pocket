/* English Pocket writing: Japanese-to-English tasks and free composition. */
(function(){
'use strict';
const prompts=window.ENGLISH_POCKET_WRITING_PROMPTS||[];
const key='english-pocket-writing-v1';
const $=id=>document.getElementById(id);
let records=[];
try{const v=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(v))records=v;}catch(e){}
let current=null,category='友達',mode='guided',busy=false;
const DRAFT_KEY='english-pocket-writing-drafts-v1';
let drafts={guided:'',free:''};
try{
 const stored=JSON.parse(localStorage.getItem(DRAFT_KEY)||'{}');
 if(stored&&typeof stored==='object'){
  for(const name of ['guided','free']){
   if(typeof stored[name]==='string')drafts[name]=stored[name].slice(0,500);
  }
 }
}catch(e){}
function saveDraft(){
 drafts[mode]=$('writingInput').value;
 try{localStorage.setItem(DRAFT_KEY,JSON.stringify(drafts));}catch(e){}
}
const save=()=>{try{localStorage.setItem(key,JSON.stringify(records.slice(-150)))}catch(e){}};
const QUEUE_KEY='english-pocket-writing-notion-queue-v1';
let pending=[];
try{const saved=JSON.parse(localStorage.getItem(QUEUE_KEY)||'[]');if(Array.isArray(saved))pending=saved;}catch(e){}
let sending=false;
function storePending(){try{localStorage.setItem(QUEUE_KEY,JSON.stringify(pending.slice(-200)))}catch(e){}}
function showWritingSync(text=''){
 const e=$('writingSyncStatus');if(e)e.textContent=text||(pending.length?'Notion未送信 '+pending.length+'件':'英作文のNotion同期：待機中');
}
function topicsFromReview(review){
 const tags=new Set();
 for(const issue of review.issues||[]){
  const t=(issue.quote||'')+' '+(issue.fix||'')+' '+(issue.reason||'');
  if(/weren't|wasn't|isn't|aren't|\bbe動詞\b|一般動詞/i.test(t))tags.add('be動詞・一般動詞');
  if(/didn't|doesn't|don't|否定|疑問/i.test(t))tags.add('疑問文・否定文');
  if(/現在完了|have been|has been/i.test(t))tags.add('現在完了');
  if(/過去形|未来形|時制|進行形/i.test(t))tags.add('時制');
  if(/前置詞|\b(in|on|at|for|to|with)\b/i.test(t))tags.add('前置詞');
  if(/語順|主語|目的語/i.test(t))tags.add('語順');
  if(issue.kind==='wording'||/単語|語彙|表現|大文字/i.test(t))tags.add('語彙・表現');
 }
 if(!tags.size)tags.add('その他');
 return [...tags].slice(0,8);
}
function enqueueWriting(record){
 if(!record.review||record.syncQueued)return;
 const review=record.review;
 const id=record.syncId||(typeof crypto.randomUUID==='function'?crypto.randomUUID():'w'+Date.now()+Math.random().toString(36).slice(2));
 record.syncId=id;
 record.syncQueued=true;
 const reviewText=(review.issues||[]).map(x=>(x.kind==='wording'?'表現':'文法')+'：'+x.quote+' → '+x.fix+'／'+x.reason).join('\n');
 pending.push({id,date:record.date,mode:record.mode,answer:record.answer,intent:record.mode==='guided'?(record.ja||''):(record.intent||''),reviewText:reviewText.slice(0,1800),minimalCorrection:review.minimalCorrection||review.corrected,corrected:review.corrected,translation:review.translation,topics:topicsFromReview(review),engine:record.engine||'3.4'});
 storePending();showWritingSync('英作文をNotion送信待ちに追加しました（'+pending.length+'件）');
 void flushWriting();
}
async function flushWriting(){
 if(sending||!pending.length||!navigator.onLine)return;
 const settings=safeUrl();if(!settings){showWritingSync('Notion未送信 '+pending.length+'件：記録画面で同期設定を確認してください');return;}
 sending=true;
 try{
  while(pending.length){
   const response=await fetch(settings.origin+'/writing-sync',{method:'POST',headers:{'Content-Type':'application/json','X-Sync-Key':settings.secret},body:JSON.stringify(pending[0]),cache:'no-store'});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||!data.ok){
    if(data.error==='writing_not_configured')throw new Error('Cloudflareに英作文DBのIDを設定してください');
    throw new Error('送信待ち（HTTP '+response.status+'）');
   }
   pending.shift();storePending();
   showWritingSync('英作文のNotion同期が完了しました');
  }
 }catch(e){showWritingSync('Notion未送信 '+pending.length+'件：'+e.message);}
 finally{sending=false;}
}

const add=(parent,tag,text,klass)=>{const e=document.createElement(tag);if(klass)e.className=klass;e.textContent=text;parent.append(e);return e};
const safeUrl=()=>{
  try{const obj=JSON.parse(localStorage.getItem('english-pocket-sync-v1')||'{}');
   const url=new URL(String(obj.endpoint||'').replace(/\/+$/,''));
   if(url.protocol!=='https:'||url.pathname!=='/'||url.search||url.hash||!obj.secret||obj.secret.length<16)return null;
   return {origin:url.origin,secret:obj.secret};
  }catch(e){return null;}
};
function renderStats(){
 const el=$('writingStats');if(!el)return;
 const checked=records.filter(x=>x.review);
 el.textContent='記録 '+records.length+'件 / AI添削 '+checked.length+'件';
}
function next(){
 const list=prompts.filter(x=>x.area===category);
 if(!list.length)return;
 const attempted=new Set(records.filter(x=>x.mode==='guided').slice(-60).map(x=>x.promptId));
 const pool=list.filter(x=>!attempted.has(x.id));
 current=(pool.length?pool:list)[Math.floor(Math.random()*(pool.length?pool:list).length)];
 $('writingJapanese').textContent=current.ja;
 $('writingGrammar').textContent='学習ポイント：'+current.grammar;
 $('writingInput').value='';
 drafts.guided='';
 saveDraft();
 $('writingFeedback').replaceChildren();
 $('writingFeedback').classList.add('hide');
 $('writingExample').classList.add('hide');
 $('writingStatus').textContent='';
 $('writingClarification').classList.add('hide');
}
function setMode(v){
 if(busy)return;
 saveDraft();
 mode=v;
 $('writingInput').value=drafts[v]||'';
 $('writingClarification').classList.add('hide');
 $('writingGuided').classList.toggle('hide',v!=='guided');
 $('writingFreeHint').classList.toggle('hide',v!=='free');
 $('writingCategory').classList.toggle('hide',v!=='guided');
 $('writingNext').classList.toggle('hide',v!=='guided');
 $('writingClearFree').classList.toggle('hide',v!=='free');
 $('writingTabGuided').classList.toggle('active',v==='guided');
 $('writingTabFree').classList.toggle('active',v==='free');
 $('writingInput').placeholder=v==='guided'?'ここに英語の答えを入力':'友達に伝えたいことや仕事の話など、自由に英文を書いてください';
 $('writingFeedback').replaceChildren();$('writingFeedback').classList.add('hide');
 $('writingExample').classList.add('hide');$('writingStatus').textContent='';
}
// Cross-check model explanations against the sentence the learner actually sees.
// Never display an ungrounded correction or guess a grammar reason.
const reviewTokens=text=>String(text||'').replace(/[’‘]/g,"'").match(/[A-Za-z]+(?:'[A-Za-z]+)*|\d+|[^\s]/g)||[];
const tokenKey=t=>t.join(' ');
const sameTokens=(a,b)=>tokenKey(a)===tokenKey(b);
function editDistance(a,b){
 let prev=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=0;i<a.length;i++){
  const row=[i+1];
  for(let j=0;j<b.length;j++)row.push(Math.min(row[j]+1,prev[j+1]+1,prev[j]+(a[i]===b[j]?0:1)));
  prev=row;
 }
 return prev[b.length];
}
function hasTokens(hay,needle){
 return needle.length>0&&hay.some((_,i)=>sameTokens(hay.slice(i,i+needle.length),needle));
}
function matchesEdit(original,final,quote,fix){
 const a=reviewTokens(original),b=reviewTokens(final),q=reviewTokens(quote),f=reviewTokens(fix);
 if(!q.length||!f.length||sameTokens(q,f)||!hasTokens(b,f))return false;
 const distance=editDistance(a,b);
 if(!distance)return false;
 for(let i=0;i<=a.length-q.length;i++){
  if(!sameTokens(a.slice(i,i+q.length),q))continue;
  const proposed=[...a.slice(0,i),...f,...a.slice(i+q.length)];
  // The proposed local change must actually move the original toward the chosen final sentence.
  if(editDistance(proposed,b)<distance)return true;
 }
 return false;
}
function questionDoIssue(original,minimal){
 const a=reviewTokens(original),b=reviewTokens(minimal);
 if(a.length<4||a.at(-1)!=='?'||b.at(-1)!=='?')return null;
 const wh=/^(when|where|what|why|how)$/i;
 const pronoun=/^(i|you|we|they|he|she|it)$/i;
 const lc=t=>t.toLowerCase();
 const third=base=>base==='have'?'has':base==='do'?'does':base==='go'?'goes':/[^aeiou]y$/.test(base)?base.slice(0,-1)+'ies':/(?:s|sh|ch|x|z|o)$/.test(base)?base+'es':base+'s';
 const past=base=>({do:'did',go:'went',drink:'drank',eat:'ate',see:'saw',take:'took',make:'made',have:'had',come:'came',get:'got',buy:'bought',write:'wrote',read:'read',say:'said',meet:'met',leave:'left',think:'thought',sleep:'slept'}[base]||(/[^aeiou]y$/.test(base)?base.slice(0,-1)+'ied':base.endsWith('e')?base+'d':base+'ed'));
 const issue=reason=>({kind:'grammar',quote:original,fix:minimal,reason});
 if(!wh.test(a[0])||a[0]!==b[0])return null;
 // An existing auxiliary must be followed by the base form of the main verb.
 if(a.length===b.length&&/^(did|does)$/i.test(a[1])&&pronoun.test(a[2])&&sameTokens(a.slice(0,3),b.slice(0,3))&&sameTokens(a.slice(4),b.slice(4))){
  const aux=lc(a[1]),base=lc(b[3]),old=lc(a[3]);
  if(base!==old&&(aux==='did'?past(base)===old:third(base)===old))
   return issue(aux+' がすでに'+(aux==='did'?'過去':'三人称単数')+'を表しているため、その後ろの動詞は原形 '+b[3]+' にします。');
 }
 if(b.length!==a.length+1||!pronoun.test(a[1])||a[1]!==b[2]||!sameTokens(a.slice(3),b.slice(4)))return null;
 const aux=lc(b[1]),subject=lc(a[1]),base=lc(b[3]),old=lc(a[2]);
 if(/^(am|is|are|was|were|can|could|will|would|shall|should|must|may|might)$/.test(base))return null;
 if(aux==='do'&&/^(i|you|we|they)$/.test(subject)&&base===old)
  return issue('一般動詞の疑問文は「疑問詞 ＋ do ＋ 主語 ＋ 動詞」の順にします。最初の do は疑問文を作る助動詞です。'+(old==='do'?'2つ目の do は「する」という意味の動詞です。':'その後ろの動詞は原形のままです。'));
 if(aux==='does'&&/^(he|she|it)$/.test(subject)&&(old===base||old===third(base)))
  return issue('主語が '+a[1]+' の一般動詞の疑問文は、主語の前に does を置き、後ろの動詞は原形 '+b[3]+' にします。');
 if(aux==='did'&&old===past(base)&&old!==base)
  return issue('過去の疑問文は、主語の前に did を置き、後ろの動詞は原形 '+b[3]+' にします。did が過去を表します。');
 return null;
}
const progressive=text=>String(text||'').replace(/[’‘]/g,"'").match(/\b(?:am|is|are|was|were|be|been)\s+(?:\w+\s+){0,1}\w+ing\b|\b\w+'(?:m|s|re)\s+\w+ing\b/gi)||[];
const perfect=text=>String(text||'').replace(/[’‘]/g,"'").match(/\b(?:have|has|had)\s+(?:not\s+)?\w+|\b\w+'(?:ve|d|s)\s+\w+/gi)||[];
const internalFeedback=/\b(?:minimalCorrection|corrected|naturalnessExplanation|originalMeaning|grammarAssessment|naturalnessAssessment)\b/i;
function suspectReason(reason,from,to){
 if(typeof reason!=='string'||!reason.trim()||internalFeedback.test(reason))return true;
 // A reason claiming a tense change needs matching evidence in the actual edit.
 if(/進行形|progressive|continuous/i.test(reason)&&tokenKey(progressive(from))===tokenKey(progressive(to)))return true;
 if(/完了形|present perfect|past perfect/i.test(reason)&&tokenKey(perfect(from))===tokenKey(perfect(to)))return true;
 if(/(?:時制|現在形|過去形|未来形).{0,12}(?:変更|変え|直|する必要)/.test(reason)&&sameTokens(reviewTokens(from).map(t=>t.toLowerCase()),reviewTokens(to).map(t=>t.toLowerCase())))return true;
 return false;
}
function groundedIssues(data,original){
 const minimal=data.minimalCorrection||data.corrected||'';
 const corrected=data.corrected||minimal;
 const known=questionDoIssue(original,minimal);
 if(known)return [known];
 const issues=[];
 for(const issue of Array.isArray(data.issues)?data.issues:[]){
  if(!issue||typeof issue.quote!=='string'||typeof issue.fix!=='string')continue;
  const grammar=issue.kind==='grammar';
  const from=original;
  const targets=grammar?[minimal]:[minimal,corrected];
  if(!targets.some(to=>matchesEdit(from,to,issue.quote,issue.fix)))continue;
  const reason=suspectReason(issue.reason,issue.quote,issue.fix)
   ?'この修正箇所は英文に反映されていますが、正確な理由を確認できなかったため、追加の説明は保留します。'
   :issue.reason;
  if(!issues.some(x=>x.quote===issue.quote&&x.fix===issue.fix))issues.push({...issue,reason});
 }
 return issues;
}
function reconcileReview(result,original){
 const minimal=result.minimalCorrection||result.corrected||'';
 const corrected=result.corrected||minimal;
 const known=questionDoIssue(original,minimal);
 const oldIssues=Array.isArray(result.issues)?result.issues:[];
 result.issues=groundedIssues(result,original);
 if(known){
  result.grammarAssessment='一般動詞の疑問文では、助動詞と動詞の形を確認しましょう。';
 }else if(sameTokens(reviewTokens(original),reviewTokens(minimal))){
  result.grammarAssessment='③は原文と同じ英文です。';
 }else if(!result.issues.some(x=>x.kind==='grammar')||suspectReason(result.grammarAssessment,original,minimal)||
    oldIssues.filter(x=>x?.kind==='grammar').length!==result.issues.filter(x=>x.kind==='grammar').length){
  result.grammarAssessment='修正文を確認してください。確認できない指摘は保留しています。';
 }
 if(sameTokens(reviewTokens(minimal),reviewTokens(corrected))){
  result.naturalnessExplanation='③と④は同じ英文です。別の言い換えはありません。';
  result.naturalnessAssessment='③と同じ言い方です。';
 }else if(suspectReason(result.naturalnessExplanation,minimal,corrected)){
  result.naturalnessExplanation='言い換えの理由を正確に確認できなかったため、説明は保留しました。';
 }
 return result;
}

// Keep the feedback shown, saved and synced consistent, without another AI request.
function learnerReview(data, record, intent=''){
 const result={...data};
 const context=intent||record.ja||'';
 const explicit=(/^\s*(?:私たち|私達|わたしたち|僕たち|僕ら|我々|うちのチーム)(?:は|が|で)/.test(context)?'we':
                 /^\s*(?:私|わたし|僕|自分)(?:は|が|ひとりで)/.test(context)?'i':'');
 const speaker=text=>/^(i|we)\b/i.exec((text||'').trim())?.[1].toLowerCase()||'';
 const original=record.answer.trim();
 const prior=speaker(original);
 const target=explicit||prior;
 const decision=/^(i|we)(?:\s+have\s+not|['’]ve\s+not|\s+haven['’]t)\s+decided\s+(?:on\s+)?(that(?:\s+one)?)\s+yet\.?$/i.exec(original);
 const conflicting=target&&[result.minimalCorrection,result.corrected,result.alternative].some(x=>speaker(x)&&speaker(x)!==target);
 const topic=/その件|そのこと|その話/.test(context||result.originalMeaning||'');
 // Only standardize this short pattern when there is no additional intended meaning to lose.
 const plainIntent=!context||/^\s*(?:(?:私たち|私達|わたしたち|僕たち|僕ら|我々|私|わたし|僕)は[、,\s]*)?(?:まだ[、,\s]*)?(?:(?:その件|そのこと|その話)(?:について|に関して)?[はを、,\s]*)?(?:まだ[、,\s]*)?(?:決めていません|決めていない|決めてない|決めてません)[。\s]*$/.test(context);
 const internal=/\b(?:minimalCorrection|corrected|naturalnessExplanation|originalMeaning|grammarAssessment|naturalnessAssessment)\b/i;
 if(decision&&plainIntent&&(conflicting||internal.test(result.naturalnessExplanation)||decision[2].toLowerCase()==='that')){
  const subject=(target||prior)==='we'?'We':'I';
  const that=topic?'that':decision[2].toLowerCase().replace(/\s+/g,' ');
  result.corrected=subject+" haven't decided on "+that+" yet.";
  if(conflicting&&speaker(result.minimalCorrection)!==target)result.minimalCorrection=result.corrected;
  result.translation=(subject==='We'?'私たちは':'私は')+(that==='that one'?'まだそれに決めていません。':'まだその件について決めていません。');
  result.naturalnessAssessment='会話で使える言い方です。';
  result.naturalnessExplanation='have not は会話では haven’t と短く言えます。decide on '+that+' は'+(that==='that one'?'「それに決める」':'「その件について決める」')+'という意味です。';
  if(prior!==target)result.naturalnessExplanation='お題の主語に合わせています。'+result.naturalnessExplanation;
  result.alternative='';
 }else if(conflicting){
  if(speaker(result.minimalCorrection)!==target){
   // Neither a blind pronoun substitution nor a guessed Japanese translation is safe.
   return null;
  }
  if(speaker(result.corrected)&&speaker(result.corrected)!==target){
   result.corrected=result.minimalCorrection;
   result.translation='';
   result.naturalnessAssessment='主語を保った英文を表示しています。';
   result.naturalnessExplanation='「私」と「私たち」で意味が変わるため、元の主語を保った言い方を表示しています。';
  }
  if(speaker(result.alternative)&&speaker(result.alternative)!==target)result.alternative='';
 }
 if(internal.test(result.naturalnessExplanation))result.naturalnessExplanation='';
 if(internal.test(result.naturalnessAssessment))result.naturalnessAssessment='';
 if(result.alternative?.trim()===result.corrected?.trim())result.alternative='';
 return reconcileReview(result,original);
}
function feedback(data,intent=''){
 const box=$('writingFeedback');box.replaceChildren();
 add(box,'h3','添削結果');
 if(intent){add(box,'div','確認した意図','writing-subtitle');add(box,'p',intent,'writing-intent-confirmed');}
 if(data.originalEnglish){add(box,'div','添削対象：あなたが送信した原文','writing-subtitle');add(box,'p',data.originalEnglish,'writing-original');}
 add(box,'p','文法：'+(data.grammarAssessment||'確認中')+' / 自然さ：'+(data.naturalnessAssessment||'確認中'),'writing-eval');
 const part=(num,title,value,klass='writing-explain')=>{
  add(box,'h4',num+' '+title,'writing-step-title');
  add(box,'p',value||'説明が得られませんでした。',klass);
 };
 part('①','あなたの英文はどう伝わる？',data.originalMeaning);
 if(data.meaningDifference&& !/^(意味のずれは(確認できません|ありません))/.test(data.meaningDifference)){
  add(box,'p','意味について：'+data.meaningDifference,'writing-meaning-difference');
 }
 add(box,'h4','② どこを、なぜ直す？','writing-step-title');
 if(Array.isArray(data.issues)){
   if(!data.issues.length)add(box,'p',sameTokens(reviewTokens(data.originalEnglish),reviewTokens(data.minimalCorrection||data.corrected))?'③は原文と同じ英文です。明確な文法修正は表示されていません。':'修正文と一致する正確な解説を確認できなかったため、②の指摘は保留しました。③・④は参考案として確認してください。','writing-explain');
   data.issues.forEach((issue,i)=>{
    const item=add(box,'div','','writing-issue');
    add(item,'div',(i+1)+'. '+(issue.kind==='grammar'?'文法・表記':'表現の改善'),'writing-issue-kind');
    add(item,'div',issue.quote+' → '+issue.fix,'writing-issue-change');
    add(item,'p',issue.reason,'writing-explain');
   });
 }else add(box,'p','古い添削エンジンからの応答です。Cloudflare Workerを最新版に更新してください。','writing-meaning-difference');
 part('③','まず文法を直すと',data.minimalCorrection||data.corrected,'writing-corrected');
 part('④','会話でより自然に言うと',data.corrected,'writing-corrected');
 if(data.translation)add(box,'p','日本語訳：'+data.translation,'writing-ja');
 if(data.naturalnessExplanation)add(box,'p',data.naturalnessExplanation,'writing-explain');
 if(data.alternative)add(box,'p','別の表現：'+data.alternative,'writing-ja');
 box.classList.remove('hide');
}
function showInitialGrammar(data){
 const box=$('writingFeedback');box.replaceChildren();
 add(box,'h3','文法の確認（意味の確定前）');
 add(box,'div','添削対象：あなたが送信した原文','writing-subtitle');
 add(box,'p',data.originalEnglish||'','writing-original');
 const mistakes=groundedIssues(data,data.originalEnglish||'').filter(issue=>issue.kind==='grammar');
 if(!mistakes.length)add(box,'p','原文に一致する明確な文法ミスはまだ特定できませんでした。','writing-explain');
 mistakes.forEach((issue,i)=>{
  const item=add(box,'div','','writing-issue');
  add(item,'div',(i+1)+'. 文法・表記','writing-issue-kind');
  add(item,'div',issue.quote+' → '+issue.fix,'writing-issue-change');
  add(item,'p',issue.reason,'writing-explain');
 });
 add(box,'p','意味を確認した後に、意図に合わせた修正文と自然な言い方を表示します。','writing-ja');
 box.classList.remove('hide');
}
function showPartialReview(data,intent,record){
 const box=$('writingFeedback');box.replaceChildren();
 add(box,'h3','文法の確認結果');
 add(box,'div','添削した元の英文','writing-subtitle');
 add(box,'p',data.originalEnglish||record.answer,'writing-original');
 if(intent){add(box,'div','確認した意図','writing-subtitle');add(box,'p',intent,'writing-intent-confirmed');}
 add(box,'p','意図に合う修正文を検証できませんでした。不確かな修正文や解説は表示していません。','writing-meaning-difference');
 const items=groundedIssues(data,record.answer).filter(issue=>issue.kind==='grammar');
 items.forEach((issue,i)=>{
  const item=add(box,'div','','writing-issue');
  add(item,'div',(i+1)+'. 文法・表記','writing-issue-kind');
  add(item,'div',issue.quote+' → '+issue.fix,'writing-issue-change');
  add(item,'p',issue.reason,'writing-explain');
 });
 if(Array.isArray(data.reviewProblems)&&data.reviewProblems.length){
  add(box,'div','修正文を保留した理由','writing-subtitle');
  data.reviewProblems.forEach(x=>add(box,'p','・'+x,'writing-ja'));
 }
 const retry=add(box,'button','同じ意図で修正文を再生成','btn wide');
 retry.type='button';
 retry.onclick=()=>{void check(intent,record);};
 box.classList.remove('hide');
 box.scrollIntoView({behavior:'smooth',block:'nearest'});
}
function clarificationPanel(question,options,onChoose){
 const el=$('writingClarification');
 el.replaceChildren();
 add(el,'h3','伝えたい意味を確認させてください');
 add(el,'p',question||'どちらの意味で書きましたか？','writing-explain');
 options.forEach((option,i)=>{
  const button=add(el,'button',String.fromCharCode(65+i)+'. '+option,'writing-intent-option');
  button.type='button';button.onclick=()=>onChoose(option);
 });
 const custom=add(el,'textarea','','writing-intent-custom');
 custom.placeholder='どちらでもない場合、言いたかったことを日本語で入力';
 custom.maxLength=300;custom.rows=2;
 const choose=add(el,'button','この意味で添削する','btn wide');
 choose.type='button';choose.onclick=()=>{
  if(custom.value.trim())onChoose(custom.value.trim());
  else $('writingStatus').textContent='伝えたかった意味を入力してください。';
 };
 el.classList.remove('hide');
 el.scrollIntoView({behavior:'smooth',block:'nearest'});
}
async function check(intent='',original=null){
 if(busy)return;
 const answer=original?.answer||$('writingInput').value.trim();
 if(!answer){$('writingStatus').textContent='英文を入力してください。';return;}
 if(answer.length>500){$('writingStatus').textContent='500文字以内で入力してください。';return;}
 const prefs=safeUrl();
 const record=original||{date:new Date().toLocaleDateString('sv-SE'),mode,promptId:mode==='guided'?current.id:null,ja:mode==='guided'?current.ja:null,answer,review:null};
 busy=true;$('writingSubmit').disabled=true;
 $('writingClarification').classList.add('hide');
 $('writingStatus').textContent=intent?'選んだ意味に合わせて添削中…':'添削しています…';
 try{
   if(!prefs)throw new Error('先に「記録」からNotion同期のWorker URLと同期キーを設定してください。');
   const response=await fetch(prefs.origin+'/correct',{method:'POST',headers:{'Content-Type':'application/json','X-Sync-Key':prefs.secret},body:JSON.stringify({mode:record.mode,answer,ja:record.ja,reference:record.mode==='guided'?(prompts.find(x=>x.id===record.promptId)?.example||''):null,intent:intent||null}),cache:'no-store'});
   const body=await response.json().catch(()=>({}));
   if(!response.ok||!body.ok){
     if(response.status===422&&body.error==='revision_inconsistent')throw new Error('確認した意図と修正文が一致しないため、添削を確定しませんでした。再試行してください。');
     if(response.status===503&&body.error==='ai_not_configured')throw new Error('Cloudflare WorkerにWorkers AIの「AI」バインディングを追加してください。');
     if(response.status===401)throw new Error('同期キーを確認してください。');
     if(response.status===429)throw new Error('AIの利用上限に達した可能性があります。時間をおいてお試しください。');
     if(body.error==='ai_invalid_output')throw new Error('添削結果を読み取れませんでした。もう一度お試しください。');
     throw new Error('添削に失敗しました（'+response.status+'）。');
   }
   if(body.correctionVersion!=='3.4')throw new Error('Cloudflare Workerが旧バージョンです。最新のworker.jsをDeployしてください。');
   if(body.partial===true){
     if(body.originalEnglish!==answer||!Array.isArray(body.issues))throw new Error('添削対象の原文が一致しません。');
     showPartialReview(body,intent,record);
     $('writingStatus').textContent='文法の確認はできましたが、修正文は未確定です。必要に応じて再生成してください。';
     return;
   }
   if(!Array.isArray(body.feedback?.issues)||body.feedback?.originalEnglish!==answer)throw new Error('添削対象の原文が一致しません。');
   if(body.clarification && !intent && Array.isArray(body.clarification.options)){
     showInitialGrammar(body.feedback);
     clarificationPanel(body.clarification.question,body.clarification.options,selected=>{void check(selected,record);});
     $('writingStatus').textContent='文法の確認は完了しました。意味を選ぶと、意図に合わせた添削結果を表示します。';
     return;
   }
   record.intent=intent||'';
   const review=learnerReview(body.feedback,record,intent);
   if(!review){
     showPartialReview({...body.feedback,issues:body.feedback.issues.filter(x=>x.kind==='grammar')},intent,record);
     $('writingStatus').textContent='主語が変わる修正文は表示していません。必要に応じて再生成してください。';
     return;
   }
   record.review=review;
   record.engine=typeof body.correctionEngine==='string'?body.correctionEngine.slice(0,50):'3.4';
   if(review.translation)enqueueWriting(record);
   feedback(review,record.intent);
   $('writingStatus').textContent=review.translation?'AI添削が完了しました（'+record.engine+'）':'添削結果を表示しました。日本語訳を確認できなかったため、Notionには同期していません。';
 }catch(e){
   $('writingStatus').textContent=e.message;
   $('writingExample').classList.toggle('hide',record.mode!=='guided');
   if(record.mode==='guided')$('writingExampleText').textContent='参考例：'+(prompts.find(x=>x.id===record.promptId)?.example||'')+'（正解は一通りではありません）';
 }finally{
   if(record.review){if(!records.includes(record)){records.push(record);save();renderStats();}}
   busy=false;$('writingSubmit').disabled=false;
 }
}
$('writingOpen').onclick=()=>{show('writing');renderStats();};
$('writingInput').addEventListener('input',saveDraft);
$('writingClearFree').onclick=()=>{
 if(mode!=='free'||busy)return;
 if(!$('writingInput').value){$('writingInput').focus();return;}
 if(!window.confirm('自由作文の入力を消去しますか？（保存済みの添削履歴・Notionの記録は残ります）'))return;
 $('writingInput').value='';
 drafts.free='';
 saveDraft();
 $('writingFeedback').replaceChildren();
 $('writingFeedback').classList.add('hide');
 $('writingClarification').replaceChildren();
 $('writingClarification').classList.add('hide');
 $('writingExample').classList.add('hide');
 $('writingStatus').textContent='自由作文の入力をクリアしました。';
 $('writingInput').focus();
};

$('writingTabGuided').onclick=()=>setMode('guided');
$('writingTabFree').onclick=()=>setMode('free');
$('writingCategory').onchange=e=>{category=e.target.value;next()};
$('writingNext').onclick=next;
$('writingSubmit').onclick=()=>{void check();};
$('writingExampleToggle').onclick=()=>{if(mode!=='guided')return;$('writingExampleText').textContent='参考例：'+current.example+'（別の自然な英文も正解です）';$('writingExample').classList.toggle('hide')};
$('writingCopy').onclick=()=>{const txt=records.filter(x=>x.review).slice(-30).map(x=>x.answer+'\n→ '+x.review.corrected).join('\n\n');navigator.clipboard?.writeText(txt)};
document.querySelectorAll('[data-nav="writing"]').forEach(b=>b.addEventListener('click',renderStats));
$('writingSyncNow').onclick=()=>{void flushWriting();};
window.addEventListener('online',()=>{void flushWriting();});
next();setMode('guided');renderStats();showWritingSync();
void flushWriting();
})();