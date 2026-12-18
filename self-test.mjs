import fs from "node:fs";
const F=fs.openSync(require('./modules/archive.cjs').stockFile(process.argv[2]),'r');
function read(offset,n){const b=Buffer.alloc(n);fs.readSync(F,b,0,n,offset);return b} const h=read(0,16), start=h.readUInt32LE(4)+8,root=JSON.parse(read(16,h.readUInt32LE(12)));const entry=x=>x.split("/").reduce((o,k)=>o.files[k],root);
function get(path){const e=entry(path);return read(start+Number(e.offset),e.size).toString("utf8")}
function* files(path="out/main",re=/\.([mc]?js|ts)$/){function* descend(path,item){if(item.files){for(const k in item.files)yield*descend(path+"/"+k,item.files[k]);}else if(!item.unpacked&&re.test(path))yield path;}yield*descend(path,entry(path))}
function main(name){const path=[...files()].find(p=>p.includes("/"+name+"-")||p.endsWith("/"+name+".js"));return get(path)}

import assert from "node:assert/strict";
const part=(s,a,b)=>s.split("\n").slice(a-1,b).join("\n")+"\n";
const stream=main("streamManager"),mm=main("main"),s=(a,b)=>part(stream,a,b);
const src=get("node_modules/ai/dist/index.js"),provider=get("node_modules/@ai-sdk/provider/dist/index.js");
const ai=new Function(part(provider,44,115)+provider.slice(provider.indexOf("// src/errors/invalid-response-data-error.ts")).split("\n// src/")[0]+"\nconst import_provider20={AISDKError};\n"+part(src,610,630)+part(src,633,635)+part(src,12182,12235)+"return {APICallError,RetryError,InvalidResponseDataError,wrapLanguageModel};")();
const original=s(28374,28377)+s(28552,28588)+s(37342,38707)+s(38800,38800)+s(39898,39932)+s(39934,39934)+s(39980,40004)+s(45179,45724);
const {changeRetry}=require("./modules/retry.cjs"); const once=(src,a,b)=>{if(src.split(a).length!==2) throw Error("missing "+a.slice(0,85)+" count="+(src.split(a).length-1));return src.replace(a,()=>b)};const augmented=changeRetry(stream,once);const updated=augmented.slice(augmented.indexOf('function getTerminalModelError('),augmented.indexOf('// src/main/ai/utils/serializeError.ts'))+s(28552,28588)+augmented.slice(augmented.indexOf('var isObject = (value) => typeof value === "object" && value !== null;',augmented.indexOf('/ai-retry/dist/guards-')),augmented.indexOf('// node_modules/.pnpm/ai-retry@',augmented.indexOf('function not(condition) {')))+s(38800,38800)+s(39898,39932)+s(39934,39934)+s(39980,40004)+augmented.slice(augmented.indexOf('// src/main/ai/runtime/aiSdk/retry/insufficientCreditRetry.ts'),augmented.indexOf('// src/main/core/window/types.ts',augmented.indexOf('function readRetryPolicy() {')));
const actualAgentMax=Number(part(mm,99795,99795).match(/maxRetries: (\d+)/)[1]);
const gateway=new Function(part(mm,99044,99044)+part(mm,99517,99532)+"return gatewayPromptOptions;")();
const agentInput={...gateway({agentSessionId:"mock",internal:true,adapterOptions:{}}),maxRetries:actualAgentMax};
const log={withContext:()=>({error(){},debug(){},warn(){},info(){}})};
const make=(code)=>{
 let prefs={}, waits=[];
 const ids=[];const env={require_errorCategory:new Function(part(main('errorCategory'),66,78)+'return {parseInsufficientCreditMaxTokens};')(),require_ModelService:{providerService:{cherryHealth:{fail:(...args)=>ids.push(args)}}},ai,APICallError:ai.APICallError,require_Application:{application:{get:()=>({get:k=>prefs[k]})}},require_LoggerService:{loggerService:log},require_ai_sdk_openai:{delay:async(ms,{abortSignal})=>{abortSignal?.throwIfAborted();waits.push(ms)},getErrorMessage:e=>e.message},require_isPlainObject:{isPlainObject:v=>!!v&&Object.getPrototypeOf(v)===Object.prototype},require_logFailure:new Function(part(main("logFailure"),43,47)+"return {isCancellation}")(),getPendingReplayRoute:prompt=>prompt?.[0]?.demoRoute};
 const api=new Function(...Object.keys(env),code+"\nreturn {readRetryPolicy,resolveModelRetryPolicy,createRetryableWrap,planModelTransportRetry,findRetryModel,getTerminalModelError,recoverableModelTransportFailure,and,error,not,RETRY_BASE_DELAY_MS}" )(...Object.values(env));
 const patchedMain=require("./modules/health.cjs").changeCaller(mm,once);const caller=new Function("require_streamManager",patchedMain.slice(patchedMain.indexOf("function createCallerRetryWrap("),patchedMain.indexOf("function createCaptureContext("))+"return createCallerRetryWrap;")(api);
 function reset({enabled=true,n=10,backoff=false,continuous=true,atomic=true,empty=true,idle=5,fast=false,mode429='safe',independent=false,rules=[],codes="404, 408, 425, 429, 5xx"}={}){waits.length=0;prefs={"chat.retry.local_empty_v350":empty,"chat.retry.local_idle_minutes_v350":idle,"chat.retry.local_fast_transient_v1":fast,"chat.retry.local_429_mode_v2":mode429,"chat.retry.local_independent_v2":independent,"chat.retry.local_atomic_v34":atomic,"chat.retry.local_text_rules_v3":rules,"chat.retry.local_continuous_v1":continuous,"chat.retry.local_codes_v1":codes,"chat.retry.enabled":enabled,"chat.retry.max_attempts":n,"chat.retry.backoff_enabled":backoff,"chat.retry.fallback_model_ids":[]};return api.readRetryPolicy()}
 return {api,caller,reset,waits,ids,setHealth:h=>{env.require_ModelService.providerService.cherryHealth=h},onWait:fn=>{env.require_ai_sdk_openai.delay=fn}};
};
const before=make(original),after=make(updated);
{
  // Exercise the actual emitted 2.2.8 pool factory, including lazy fallback builds.
  const src=augmented.slice(augmented.indexOf('function resolveApiKeyFallbacks('),augmented.indexOf('// src/main/ai/runtime/aiSdk/retry/buildFallbackModels.ts'));
  const health={ticket:(_p,id)=>()=>id!=='stale'};
  let rows=[],builds=0,reads=0;
  const providerService={cherryHealth:health,getApiKeys(p,o){assert.equal(p,'offline');assert.equal(o.enabled,true);reads++;return rows}};
  const build=async({request})=>{builds++;return {credentialReceipt:{id:request.apiKeyOverride,attribution:'matched'},sdkConfig:{},plugins:[],options:{}}};
  const factory=new Function('require_ModelService','buildAgentParams','resolveLanguageModel$1',src+'\nreturn buildApiKeyFallbackModels;')({providerService},build,async()=>({modelId:'demo'}));
  const getPool=(receipt,request={})=>factory({request,provider:{id:'offline'},primaryCredentialReceipt:receipt,createUsagePlugin:()=>({})});
  const primary={attribution:'explicit',id:'A'};
  for(const r of [undefined,{}, {attribution:'auth'}, {attribution:'unknown',id:'A'}])assert.equal(getPool(r).length,0);
  assert.equal(getPool(primary,{apiKeyOverride:'override-fixture'}).length,0);assert.equal(reads,0);
  const row=(id,isEnabled=true)=>({id,key:id,isEnabled});
  rows=[row('A'),row('inactive',false)];const only=getPool(primary);assert.equal(only.cherryTotal,1);assert.equal(only.cherryFirst,0);assert.equal(only.length,0);
  rows=[row('J'),row('inactive',false),...'ABCDEFGHI'.split('').map(k=>row(k))];
  const pool=getPool(primary);assert.equal(pool.cherryFirst,1);assert.equal(pool.cherryTotal,10);assert.equal(pool.cherryVerified,true);assert.equal(pool.length,9);assert.equal(builds,0);
  const slots=[];for(const resolve of pool)slots.push((await resolve()).cherryReceipt.id);assert.equal(slots.join(''),'BCDEFGHIJ');assert.equal(builds,9);
  rows=[row('A'),row('stale')];assert.equal(await getPool(primary)[0](),null);assert.equal(builds,9);
  rows=[row('B'),row('C')];const missing=getPool(primary);assert.equal(missing.cherryFirst,-1);assert.equal(missing.length,0);
  rows=[row('A'),{id:'B',key:'mismatch',isEnabled:true}];assert.equal(await getPool(primary)[0](),null,'receipt must match the requested slot');
  console.log('Emitted fallback factory: 10 enabled, 9 lazy alternates, single, stale, disabled, auth & override PASS');
}

async function run(v,opt={}){
 const {api,reset,caller,waits}=v;
 const {status=503,agent=false,fail=12,mode="start",extraKey=true,abort=false,headers,isRetryable}=opt;
 const pool=["A","B","C"].map(id=>({isEnabled:true,id}));const tail=new Function(s(45013,45019)+"return resolveApiKeyFallbacks;")()(pool,{id:"A"});const configured=reset(opt), ac=new AbortController(), seen=[], events=[];
 const e=typeof status==="string"?Object.assign(new Error(status),{name:status}):new ai.APICallError({statusCode:status,message:opt.msg??"mock "+status,data:{error:{code:opt.msg}},url:"https://example.invalid/chat/completions",requestBodyValues:{},responseHeaders:headers,isRetryable});
 const part={type:"text-delta",delta:"mock",id:"text"};
 const model=id=>({provider:"offline",modelId:id==="F"?"other":"local",specificationVersion:"v3",doGenerate:async()=>{throw Error("unexpected doGenerate")},async doStream(){
  seen.push(id); if(opt.limitFirst&&id==="A")throw new ai.APICallError({statusCode:429,message:"busy"});assert(seen.length<50000,"runaway");const failed=seen.length<=fail;
  if(failed&&abort)ac.abort(e);
  if(failed&&mode==="start")throw e;
  return {stream:new ReadableStream({start(c){if(!failed||mode==="mid")c.enqueue(part);c.enqueue(failed?{type:"error",error:e}:{type:"finish",finishReason:{unified:"stop"},usage:{}});c.close()}})};
 }});
 const onRetryEvent=ev=>events.push(ev.state);
 const wrap=agent?caller({...agentInput,requestOptions:{maxRetries:agentInput.maxRetries}},onRetryEvent,true,{id:"A"},()=>({cherryProvider:opt.p,apiKeyFallbacks:extraKey?tail.map(({id})=>async()=>({model:model(id),cherryReceipt:{id}})):[]})):api.createRetryableWrap({...api.resolveModelRetryPolicy(configured,{owner:"chat",hasApiKeyFallbacks:extraKey,maxRetries:opt.maxRetries}),cherryProvider:opt.p,cherryReceipt:{id:"A"},apiKeyFallbacks:extraKey?tail.map(({id})=>async()=>({model:model(id),cherryReceipt:{id}})):[],fallbacks:opt.other?[async()=>({model:model("F")})]:[],onRetryEvent});
 let outcome="ok",chunks=[];
 try{const base=model("A"),m=wrap?wrap(base):base;const r=await m.doStream({prompt:[],abortSignal:ac.signal});for await(const ch of r.stream){chunks.push(ch.type);if(ch.type==="error")throw ch.error}}
 catch(ex){const error=api.getTerminalModelError(ex); if(error!==e)throw ex;outcome="failed";}
 return {path:seen.join(""),outcome,calls:seen.length,waits:[...waits],last:seen.at(-1),chunks,events:events.filter(x=>x==="retrying").length};
}

let ok=0;for(const agent of [true,false]){for(const extraKey of [true,false]){const r=await run(after,{agent,extraKey,status:429,fail:760,headers:{"retry-after":"19"}});assert.equal(r.path,extraKey?"ABC".repeat(254).slice(0,761):"A".repeat(761));assert(r.waits.every(ms=>ms===19000));assert.equal(r.calls,761);assert.equal(r.outcome,"ok");ok++}}for (const [cfg,calls] of [[{status:503,fail:10000},10001],[{status:524,fail:1001,agent:true},1002],[{status:404,msg:"model_not_found"},13],[{status:404,msg:"上游找不到模型"},13],[{status:404,msg:"Model gpt-foo does not exist"},13],[{status:404,msg:"找不到模型，触发安全策略拦截",other:true},1],[{status:404,msg:"page not found"},1],[{status:404,msg:"model_not_found",codes:"425"},1],[{status:425,msg:"busy"},13],[{status:425,codes:""},13],[{status:418,codes:"418"},13],[{status:418},13],[{status:408},13],[{status:429},13],[{status:401},3],[{status:401,msg:"invalid_api_key"},3],[{status:403},1],[{status:401,extraKey:false},1],[{status:429,extraKey:false},13],[{status:429,msg:"content_policy_violation",other:true},1],[{status:403,msg:"blocked due to safety policy",other:true},1],[{status:500,msg:"上游安全策略拦截",other:true},1],[{status:429,msg:"insufficient_quota",extraKey:false},13],[{status:500,msg:"content_filter",other:true},1],[{status:500,continuous:false},11],[{status:503,agent:true,continuous:false},4],[{status:503,enabled:false},1],[{status:503,maxRetries:0},1],[{mode:"mid"},13],[{mode:"mid",atomic:false},1],[{mode:"pre",fail:100},101],[{status:"TimeoutError"},13],[{status:"TimeoutError",abort:true},1],[{status:"AbortError"},1]]){const r=await run(after,cfg);assert.equal(r.calls,calls,JSON.stringify(cfg));if(calls===3)assert.equal(r.path,"ABC");if(calls>11)assert.equal(r.outcome,"ok");ok++}assert.deepEqual((await run(after,{fail:6,backoff:true})).waits,[6000,12000,24000,48000,60000,60000]);assert.deepEqual((await run(after,{fail:2,headers:{"retry-after":"12"}})).waits,[12000,12000]);console.log(ok,"cases passed + 2 delay cases");
const {createLocalHealth}=require('./modules/health.cjs');const {keyOverview}=require('./modules/key-controls.cjs');
{
 const cfg={'chat.retry.local_auto_pause_v2':false,'chat.retry.local_health_v2':[]},health=createLocalHealth({},()=>({get:k=>cfg[k],set:async(k,v)=>cfg[k]=structuredClone(v)}));
 const receipt=(reason,status)=>{const r={id:'fixture',attribution:'explicit'};health.bind('p',r);health.fail(r,reason,status);return r};
 for(const [reason,status] of [['balance',429],['blocked',403],['invalid',401]]){for(let i=0;i<(reason==='invalid'?3:1);i++)receipt(reason,status);assert.equal(cfg['chat.retry.local_health_v2'][0].reason,reason);const good={id:'fixture',attribution:'explicit'};health.bind('p',good);health.success(good);assert.equal(cfg['chat.retry.local_health_v2'].length,1,reason);assert.equal(cfg['chat.retry.local_health_v2'][0].historical,true);assert(Number.isFinite(cfg['chat.retry.local_health_v2'][0].recoveredAt));}
}
const f=after.api,vals={'chat.retry.local_auto_pause_v2':true};const db={get:k=>vals[k],set:async(k,v)=>vals[k]=structuredClone(v)};const writes=[];const service={updateApiKey(p,k,u){writes.push([p,k,u]);health.clear(p,k,true)}};const health=createLocalHealth(service,()=>db);const records=()=>db.get('chat.retry.local_health_v2');const a={id:'k1',attribution:'explicit'},b={id:'k2',attribution:'matched'},f2={id:'k1',attribution:'explicit'};health.bind('p1',a);health.bind('p1',b);health.bind('p2',f2);const ticket=health.ticket('p1','k1');health.fail(a,'balance',402);health.fail(a,'balance',402);assert.equal(writes.length,1);assert.equal(ticket(),false);assert.equal(health.current(a),false);assert.equal(health.current(f2),true);health.fail(f2,'blocked',403);assert.equal(records().length,2);health.clear('p1','k1');assert.equal(records().length,1);health.clear('p1','k2');health.fail(b,'invalid',401);assert.equal(writes.length,2);db.set('chat.retry.local_auto_pause_v2',false);const c={id:'k3',attribution:'explicit'};health.bind('p2',c);health.fail(c,'invalid',401);assert.equal(records().length,1);for(let i=0;i<2;i++){const fresh={...c};health.bind('p2',fresh);health.fail(fresh,'invalid',401)}assert.equal(writes.length,2);const keys=[{id:'healthy',isEnabled:true},{id:'k3',isEnabled:true},{id:'k1',isEnabled:false}];const bar=keyOverview('p2',keys,records());assert.equal(bar.bad.length,2);assert.equal(bar.enabled,2);assert.equal(bar.items[2].id,'healthy');assert.equal(keys[0].id,'healthy');assert.deepEqual(Object.keys(records()[0]).sort(),['at','k','p','reason','status']);console.log('Health state / late response / no secret fields / platform separation / manual re-enable / flags / auto off PASS');
for(const [status,msg,reason] of [[401,'invalid_api_key','invalid'],[403,'account_banned'],[403,'账户已封禁'],[401,'令牌已过期','invalid'],[402,'账户余额不足','balance'],[429,'insufficient_balance','balance'],[401,'Unauthorized'],[403,'Permission denied'],[429,'insufficient_quota'],[429,'rate_limit_exceeded'],[429,'Insufficient account balance','balance'],[403,'content_policy_violation'],[400,'max_tokens exceeded'],[402,'insufficient credits: can only afford 43 tokens'],[429,'每日额度不足'],[503,'temporary error'],[404,'model not found']]){after.ids.length=0;const r=await run(after,{status,msg,extraKey:false,fail:1});assert.equal(after.ids[0]?.[1],reason,msg);if(reason)assert.equal(r.calls,1)}console.log('16 classification checks PASS');for(const agent of [true,false]){after.ids.length=0;const r=await run(after,{agent,status:402,msg:'api_key_balance_exhausted',limitFirst:true,fail:2});assert.equal(r.path,'ABC');assert.deepEqual(after.ids,[[{id:'B'},'balance',402]]);const cancel=await run(after,{agent,status:429,abort:true});assert.equal(cancel.calls,1);}console.log('chat and agent: per-key attribution, cancellation PASS');
for(const agent of [true,false]){
  const finite=await run(after,{agent,status:403,msg:'insufficient_balance',other:true,fail:20,continuous:false});assert.equal(finite.path,'ABC');
  const noPool=await run(after,{agent,status:403,msg:'insufficient_balance',other:true,fail:20,extraKey:false});assert.equal(noPool.path,'A');
  const rotated=await run(after,{agent,status:403,msg:'insufficient_balance',fail:2});assert.equal(rotated.path,'ABC');assert.equal(rotated.outcome,'ok');
  const exhausted=await run(after,{agent,status:403,msg:'insufficient_balance',fail:20});assert.equal(exhausted.path,'ABC');assert.equal(exhausted.calls,3);assert.equal(exhausted.outcome,'failed');
  const shared=await run(after,{agent,status:403,msg:'account_insufficient_balance',fail:20});assert.equal(shared.path,'A'.repeat(21));assert.equal(shared.calls,21);assert.equal(shared.outcome,'ok');assert.deepEqual(shared.waits,Array(20).fill(30000));
}
console.log('Chat + Agent: 402/403/429 selected-Key balance/quota failover, account-wide scope wait and optional auto-disable PASS');

const g=get('node_modules/@earendil-works/pi-durable/dist/harness/generation.js');
const newMain=require('./modules/health.cjs').changeCaller(mm,once);
const callback=newMain.slice(newMain.indexOf('const onFailure = request.requestOptions?.onModelTransportFailure;'),newMain.indexOf('if (failure) onFailure(failure);')+'if (failure) onFailure(failure);'.length)+'\n});return reportTransportFailure';
const resolvePlan=newMain.split('\n').find(t=>t.includes('transportRetry: (message, state)')).split('transportRetry: ')[1];
const localRules=[{p:'relay',s:'400',q:'bad relay response',a:'retry',enabled:true},{p:'relay',s:'5xx',q:'no retry',a:'stop',enabled:true}];
async function audit(cause,content=[],{rules=localRules,provider='relay',limit=3,active=true,fast=false,backoff=false,missing=false,signal=new AbortController().signal,attempt=8,retryStreak=39}={}){
 after.reset({rules,continuous:active,fast,backoff});const api=after.api;
 let why;const req={requestOptions:{onModelTransportFailure:f=>{why=f},maxRetries:limit}};
 const report=new Function('request','signal','require_streamManager',callback)(req,signal,api);
 if(!missing)report(cause,provider);
 const msg={role:'assistant',model:'demo',provider:'demo',stopReason:'error',errorMessage:cause.message,content,usage:{}};
 const owner={transportFailures:new WeakMap()};if(why)owner.transportFailures.set(msg,why);
 const transportRetry=new Function('owner','require_streamManager','return '+resolvePlan)(owner,api);
 let result,entries=[],toolRuns=0,clock=100,live={};const db={doc:async()=>live};
 const rt={conversationId:'test',signal,hooks:{each:async()=>{}},settings:{retry:{enabled:false,transportRetry}},now:()=>clock,commit:async f=>{result=await f(db)}};
 const env={LiveDoc:'doc',recordUsage:async()=>{},appendAssistant:async(tx,id,m)=>{entries.push(m.stopReason)},endFailedRun:async()=>{},isContextOverflow:()=>false,prepareFailure:async()=>({}),cutOffTooOften:()=>false,startToolRound:()=>{toolRuns++}};
 const classify=new Function(...Object.keys(env),part(g,616,715)+'return classify;')(...Object.values(env));
 const wake=new Function(...Object.keys(env),'return async function(task,runtime,context){'+part(g,164,183)+'}')(...Object.values(env));
 await classify(rt,{attempt,retryStreak,model:{},cutoff:'prior-step'},msg,{});
 const status=result.status;
 if(status==='sleeping'){clock=result.until;await wake({state:{checkpoint:result.checkpoint}},rt,{});assert.equal(result.checkpoint.phase,'prepare')}
 assert.equal(toolRuns,0);return {status,delay:clock-100,visible:result.checkpoint?.retryStreak,entries};
}
const h2=new ai.APICallError({statusCode:500,message:'Upstream HTTP/2 stream failed',data:{code:'upstream_http2_stream_error'},isRetryable:true});
const text=[{type:'text',text:'partial'}];const tool=[{type:'toolCall',id:'previous'}];
console.log('Stock detection',before.api.recoverableModelTransportFailure(h2));
const streamOutcome=await audit(h2,text);console.log('Agent checkpoint stream:',streamOutcome);assert.equal(streamOutcome.status,'sleeping');assert.equal(streamOutcome.delay,3000);assert.equal(streamOutcome.visible,40);
for(const [err,content,opts,state] of [
 [h2,tool,{},'terminal'],[h2,[],{active:false},'terminal'],[h2,[],{limit:0},'terminal'],[new Error('API error (500): Upstream HTTP/2 stream failed'),text,{missing:true},'sleeping'],[new Error('Network error'),[],{},'sleeping'],[new Error('API error (500): safety block'),[],{},'terminal'],[Object.assign(new Error('upstream closed'),{code:'ECONNRESET'}),text,{},'sleeping'],[new Error('API error (400): bad relay response'),[],{},'sleeping'],[new Error('API error (400): bad relay response'),[],{provider:'other'},'terminal'],[new Error('API error (500): no retry'),[],{},'terminal'],[Object.assign(new Error('Upstream HTTP/2 stream failed'),{name:'AbortError'}),[],{},'terminal']]){const r=await audit(err,content,opts);assert.equal(r.status,state,err.message)}
for(const agent of [true,false]){for(const [status,msg,p,calls] of [[400,'Bad relay response','relay',7],[400,'Bad relay response','other',1],[503,'No retry','relay',1],[503,'temporary error','relay',7],[403,'content_filter','relay',1]]){let r=await run(after,{agent,p,status,msg,fail:6,rules:localRules});assert.equal(r.calls,calls,msg)}}
console.log('12 scheduler cases + 10 qualified provider calls passed');
const scheduleEnv={cutOffTooOften:()=>false,LiveDoc:'live',PROGRESS_COMMIT:0,convertPartial:async()=>{},ensureProviderSessionId:async()=> 'session',replaySections:()=>[],renderSections:()=>[],planSystemEntries:()=>[],thresholdCompaction:()=>false,compactionPolicy:()=>null,recordUsage:async()=>{},isContextOverflow:()=>false,prepareFailure:async()=>({}),endFailedRun:async()=>{},startToolRound:()=>{throw Error('replayed a tool call')}};
async function recoverSequence(sequence){
  after.reset({rules:localRules}); const api=after.api;let clock=0,done=false,requested=0,contextCalls=0,recorded=[],live={},result={status:'running',checkpoint:{phase:'prepare',attempt:1}};
  let prior=[{role:'user',content:'job'},{role:'assistant',content:[{type:'toolCall',id:'demo'}]},{role:'toolResult',toolCallId:'demo',content:[]}];
  const tx={doc:async()=>live,latestEntryId:async()=>3};
  const owner={transportFailures:new WeakMap()};const model={modelId:'demo',provider:'relay'};
  const transportRetry=new Function('owner','require_streamManager','return '+resolvePlan)(owner,api);
  const runtime={conversationId:'test',hooks:{each:async()=>{}},signal:new AbortController().signal,settings:{retry:{enabled:false,transportRetry}},models:{getModel:()=>model},context:async()=>{contextCalls++;return {messages:prior}},env:async()=>({}),agent:async()=>({model,tools:[]}),now:()=>clock,commit:async cb=>{const next=await cb(tx);if(next)result=next}};
  const local={...scheduleEnv,appendAssistant:async(tx,id,msg)=>recorded.push(msg.stopReason),answer:async()=>{done=true},streamResponse:async(rt,model,messages)=>{
    assert.equal(messages.length,3); assert.equal(messages[2].role,'toolResult');
    const issue=sequence[requested++];if(!issue)return {stopReason:'stop',content:[{type:'text',text:'success'}]};
    let why; const report=new Function('request','signal','require_streamManager',callback)({requestOptions:{maxRetries:3,onModelTransportFailure:f=>{why=f}}},rt.signal,api);
    report(issue,'relay');const msg={stopReason:'error',content:text,errorMessage:issue.message,model:'demo',usage:{}};if(why)owner.transportFailures.set(msg,why);return msg}};
  const steps=new Function(...Object.keys(local),part(g,616,715)+'return {'+part(g,41,184)+'}')(...Object.values(local));
  for(let i=0;!done&&i<500;i++){
    if(result.status==='terminal')break;
    if(result.status==='sleeping')clock=result.until;
    await steps[result.checkpoint.phase]({state:result},runtime,{});
  }
  return {done,requested,clock,contextCalls,aborted:recorded.length};
}
const res=await recoverSequence(Array(40).fill(h2)); console.log('40 consecutive stream interrupts then success',res);assert.equal(res.done,true);assert.equal(res.requested,41);assert.equal(res.clock,120000);
const bad=await recoverSequence([new Error('Upstream HTTP/2 stream failed'),new Error('API error (500): content_filter')]);assert.equal(bad.done,false);assert.equal(bad.requested,2); console.log('safety stops after recovery',bad);

const demoInputs=[['500', 'Upstream HTTP/2 stream failed', 'transport'],['500','upstream_http2_stream_error','transport'],['500','no retry','stop'],['500','blocked by content policy','policy'],['502','Bad gateway','transient'],['403','forbidden','terminal'],['404','route not found','path'],['404','model_not_found','model'],['404','plain not found','other'],['400','bad relay response','custom'],['429','insufficient_quota','shared-quota'],['429','rate limit','transient']];
const {cherryDecision,cherryRulePreview,cherryShouldRetry}=new Function(...[],updated.slice(updated.indexOf('function cherryRetryCodes('),updated.indexOf('function rememberFallback('))+'\nreturn {cherryDecision,cherryRulePreview,cherryShouldRetry}')();
for(const [s,msg,action] of demoInputs){const status=Number(s);const sample={message:msg,statusCode:status}; const result=cherryDecision(sample,require('./modules/retry.cjs').cherryBaseFailure(sample),['404','408','425','429','5xx'],localRules,'relay');assert.equal(result,action);const preview=cherryRulePreview(localRules,'relay',status,msg,'404, 408, 425, 429, 5xx');assert.equal(preview.includes('等待'),cherryShouldRetry(result));}
console.log('12 UI / runtime decision comparisons OK');
for (const [error,content,expect] of [[new Error('Upstream HTTP/2 stream failed'),[{type:'toolResult'}],'terminal'],[new Error('upstream_http2_stream_error'),[{type:'thinking'}],'sleeping'],[new Error('API error (500): blocked by safety policy'),[],'terminal'],[new Error('API error (500): no retry'),text,'terminal'],[new Error('API error (500): busy'),text,'sleeping'],[new Error('API error (403): Permission denied'),text,'terminal']]) {const r=await audit(error,content);assert.equal(r.status,expect)}
console.log('Six additional post-stream and tool boundaries OK');
const exercised=[];let calls=0;
for(let status=500;status<600;status++){
 const pre=await run(after,{status,agent:false,extraKey:false,isRetryable:false,fail:1});
 const preAgent=await run(after,{status,agent:true,extraKey:false,isRetryable:false,fail:1});
 const part=await run(after,{status,agent:true,extraKey:false,mode:'pre',isRetryable:false,fail:1});
 const err=new ai.APICallError({statusCode:status,message:'upstream temporarily unavailable',isRetryable:false});
 const outer=await audit(err,[{type:'text',text:'partial'}]);
 const stopped=await audit(new ai.APICallError({statusCode:status,message:'content_policy_violation',isRetryable:true}),[]);
 assert.equal(pre.calls,2);assert.equal(preAgent.calls,2);assert.equal(part.calls,2);assert.equal(outer.status,'sleeping');assert.equal(stopped.status,'terminal');
 const trip=await recoverSequence([err]);assert(trip.done&&trip.requested===2);exercised.push(status);calls+=6;
}
console.log('5xx sweep',exercised.length,'codes;',calls,'stage checks');
for(const [status,msg,expect] of [[408,'timeout',true],[425,'too early',true],[429,'rate limit',true],[429,'insufficient_quota',true],[404,'model_not_found',true],[404,'route not found',false],[400,'invalid argument',false],[401,'invalid_api_key',false],[403,'Forbidden',false],[413,'payload too large',false],[422,'validation error',false],[402,'insufficient balance',false]]){
 const er=new ai.APICallError({statusCode:status,message:msg});const outcome=await recoverSequence([er]);assert.equal(outcome.done,expect,msg);assert.equal(outcome.requested,expect?2:1);}
for(const code of ['ERR_HTTP2_STREAM_ERROR','ERR_HTTP2_PROTOCOL_ERROR','ERR_INCOMPLETE_CHUNKED_ENCODING','UND_ERR_SOCKET','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','ECONNRESET','ECONNABORTED','ETIMEDOUT','EPIPE','EAI_AGAIN','ERR_CONNECTION_CLOSED','ERR_INTERNET_DISCONNECTED']){const outcome=await recoverSequence([Object.assign(new Error(code),{code})]);assert(outcome.done && outcome.requested===2,code)}
console.log('12 additional HTTP cases + 13 transport cases PASS');
const siteError = new Error('API error (500): {"error":{"message":"站点出错了，请稍后重试；多次出现请联系管理员。","type":"server_error","code":"internal_error"}}');
const siteRecovery = await recoverSequence([siteError,siteError]);
assert.equal(siteRecovery.done,true);assert.equal(siteRecovery.requested,3);
const plainGateway = await run(after,{agent:true,status:500,msg:'站点出错了，请稍后重试',fail:3});
assert.equal(plainGateway.calls,4);assert.equal(plainGateway.outcome,'ok');
console.log('Additional gateway site failure before and after stream: PASS');
assert.equal((await audit(siteError,text,{missing:true})).status,'sleeping');
assert.equal((await audit(new Error('API error (500): safety block'),text,{missing:true})).status,'terminal');
assert.equal((await audit(new Error('API error (500): no retry'),text,{missing:true})).status,'terminal');
const fallbackCode=newMain.slice(newMain.indexOf('const result = await stream.result();'),newMain.indexOf('output.end(result);',newMain.indexOf('const result = await stream.result();')));
const gatewayFallback=new Function('require_streamManager','return async (text,providerId,options={})=>{const resultMessage={stopReason:"error",content:[],errorMessage:text};const current={provider:{id:providerId}},transportFailures=new WeakMap(),stream={result:async()=>resultMessage};let transportFailure;'+fallbackCode+'return transportFailures.get(resultMessage)}')(after.api);
after.reset({rules:localRules});
assert.equal((await gatewayFallback(siteError.message,'relay')).mode,'retry');
assert.equal((await gatewayFallback('API error (500): no retry','relay')).mode,'stop');
assert.equal((await gatewayFallback('API error (500): no retry','other')).mode,'retry');
assert.equal(await gatewayFallback(siteError.message,'relay',{signal:{aborted:true}}),undefined);
console.log('7 stripped-envelope, provider scope and cancellation checks PASS');
// New cards must report the source that failed, irrespective of the preview cut point.
{
  const agOriginal=main('AgentSessionMessageService');
  const agPatched=require('./modules/settings.cjs').changeStatusSchema(agOriginal,once);
  const codeRange=(s,from,to)=>{const i=s.indexOf(from),j=s.indexOf(to,i+from.length);assert(i>=0&&j>i,from);return s.slice(i,j)};
  const cats=new Function(codeRange(main('errorCategory'),'function isContextOverflowMessage(','Object.defineProperty(exports, "classifyErrorCategory"')+'return {classifyErrorCategory,isErrorCategory}')();
  const never={isInstance:()=>false};
  const sdk={...ai,JSONParseError:never,EmptyResponseBodyError:never,TypeValidationError:never,AISDKError:{isInstance:e=>ai.RetryError.isInstance(e)||ai.APICallError.isInstance(e)}};
  const getSerializer=ag=>new Function('ai','require_errorCategory','require_LoggerService',codeRange(ag,'var MAX_PROVIDER_ERROR_MESSAGE_LENGTH','// src/shared/ai/agentSessionEdit.ts')+'return {getSafeProviderErrorMessage,serializeNestedProviderError}') (sdk,cats,{redactSecretText:value=>value.replaceAll('DEMO_PRIVATE','[redacted]')});
  const saved=getSerializer(agPatched),stock=getSerializer(agOriginal);
  const serialize=new Function('ai','require_errorCategory','require_AgentSessionMessageService','require_logFailure',codeRange(augmented,'function serializeError(error) {','// src/main/ai/runtime/aiSdk/loop/localToolTerminalOutcome.ts')+'\n'+codeRange(augmented,'function cherryRetryCodes(','function rememberFallback(')+'\nreturn serializeError;')(sdk,cats,saved,{hasReportingOwner:()=>false});
  const http=(message,code,statusCode=400)=>new ai.APICallError({statusCode,url:'https://fixture.invalid',message:'Bad Request',data:{error:{message,code}},responseBody:JSON.stringify({error:{message,code}}),requestBodyValues:{input:'DEMO_PRIVATE'}});
  const pi='Provider "mock" cannot be routed through the internal gateway for pi agents: ';
  const long=pi+'fallback route via gateway, '.repeat(24)+'downstream invalid api key';
  assert.equal(stock.serializeNestedProviderError(http(long)).providerErrorCategory,'auth');
  let cases=0;
  for(const width of [0,478,486,500,850,5300,16385])for(const tail of ['downstream invalid api key','downstream rate limit exceeded','downstream rate limit exceeded; downstream invalid api key','Authentication required for provider "demo".']){
    const message=pi.padEnd(width,'.')+tail,e=http(message);
    const test=serialize(e);assert.equal(test.providerErrorCategory,'bad_request',String(width));assert.equal(test.statusCode,400);assert(test.message.length<=501);assert.equal(test.data,null);assert.equal(test.responseBody,null);assert(!JSON.stringify(test).includes('DEMO_PRIVATE'));
    const plain=serialize({code:400,message});assert.equal(plain.providerErrorCategory,'bad_request');assert.equal(plain.statusCode,400);
    const retried=serialize(new ai.RetryError({message:'failed',reason:'maxRetriesExceeded',errors:[e]}));assert.equal(retried.lastError.providerErrorCategory,'bad_request');cases+=3;
  }
  for(const [e,expected] of [[http(long,'invalid_api_key'),'auth'],[http(long,'rate_limit_exceeded'),'rate_limit'],[http('Invalid API key. Previous error: '+long),'auth'],[http('Invalid API key'),'auth'],[http(long,undefined,503),'server'],[http(long,undefined,401),'auth'],[{statusCode:400,type:'invalid_api_key',message:long},'auth'],[{statusCode:400,finishReason:'safety',message:long},'content']])assert.equal(serialize(e).providerErrorCategory,expected);
  assert.equal(serialize({message:pi+'downstream rate limit exceeded'}).providerErrorCategory,undefined);
  assert.equal(serialize({statusCode:400,errorSource:'local',message:long}).providerErrorCategory,undefined);
  console.log('Stock vs patched 400 classification:',cases,'short/long SDK, plain and retry wrappers + precedence and redaction checks PASS');
}
const {verify34}=await import('./verify-v34.mjs');
// Use the pinned SDK's actual transformation of a remote MCP start, which does not yet emit a tool-call.
const openAiSource=main('ai-sdk-openai');
const providerTransform=part(openAiSource,8923,9725);
const checkAdded=openAiSource.indexOf('function isResponseOutputItemAddedChunk$1(');
const transformMcp=new Function('options',openAiSource.slice(checkAdded,openAiSource.indexOf('\n}',checkAdded)+2)+'\nreturn ({'+providerTransform+'}).transform;');
const {verifyLiveKeys}=await import('./verify-live-keys.mjs');
await verifyLiveKeys({ai,make,updated,agentInput,createLocalHealth,augmented});
await verify34({ai,make,updated,agentInput,createLocalHealth,audit,gatewayFallback,after,localRules,mm,stream,newMain,once,transformMcp});
await import('./verify-watch.mjs');
await import('./verify-timing.cjs');
