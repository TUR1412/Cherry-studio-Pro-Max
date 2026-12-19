'use strict';
const assert=require('node:assert/strict');
const {get}=require('./verify-emitted.cjs');
const src=get('ModelList');
function part(a,b){const i=src.indexOf(a),j=src.indexOf(b,i+1);assert(i>=0&&j>i,a);return src.slice(i,j)}
// Keep the old verification entry point; the retired preview must not ship.
const entries=Array.from({length:4},(_,i)=>({id:String(i+1),key:'offline-'+i,label:'demo '+i,isEnabled:true}));
const dialog=part('function ModelCheckDialog() {','function ProviderModelCheck(');
assert.doesNotMatch(src,/CherryReviewDesk|CherryCheckTabs|筛选单项候选|自选预检|本地记录 · 不发起/);
assert.match(dialog,/settings.models.check.model_button_caption/);
assert.match(dialog,/common.back/);assert.match(dialog,/needsReview/);
assert.match(dialog,/CherryRunSummary/);assert.match(dialog,/CherrySingleFeedback/);
assert.match(dialog,/entries: enabledApiKeyEntries,/);
assert(!dialog.includes('setShort('));
assert.equal((dialog.match(/void handleStart\(\)/g)||[]).length,2);
const original=get('ModelList',false);
for(const [from,to] of [['function resolveModelCheckCredentials(','function aggregateApiKeyResults('],['async function checkApi(','function getRefetchedApiKeyEntries(']]){
  const begin=original.indexOf(from),end=original.indexOf(to,begin);assert(begin>=0&&end>begin);
  assert.equal(part(from,to),original.slice(begin,end));
}
const report=Function(part('function cherryAuthEvidence(','function useCherryCheckPanel(')+part('function cherryCheckReport(','function CherrySingleFeedback(')+'return cherryCheckReport;')();
const modelResult=(kind,n,err)=>({kind,keyResults:[{kind,credential:{kind:'api-key',entry:entries[n-1]},latency:88.9,error:err}]});
const ok=report(modelResult('ok',2),entries);assert.equal(ok.kind,'ok');assert.equal(ok.latency,'89 ms');assert.match(ok.title,/#2/);
assert.equal(report(modelResult('failed',2,{statusCode:429}),entries).kind,'limited');
assert.equal(report(modelResult('failed',2,{statusCode:401}),entries).kind,'failed');
assert.equal(report(modelResult('ok',2),[]).kind,'stale');
const changed=entries.map((e,i)=>i===1?{...e,key:'offline-changed'}:e);
assert.equal(report(modelResult('ok',2),changed).kind,'stale');
const advice=Function(part('function cherryCheckAdvice(','function CherrySingleFeedback(')+'return cherryCheckAdvice;')();
assert.match(advice(401),/不能判定/);assert.match(advice(503),/服务端/);
assert.equal((dialog.match(/common.close/g)||[]).length,2);
assert(!src.includes('if (outcome === "passed") setModelCheckOpen(false);'));
assert(src.includes('if (started) setModelCheckOpen(false);'));
console.log('PASS: stock controls, no shortlist, unchanged request layer, 429, feedback, latency and stale entries');
