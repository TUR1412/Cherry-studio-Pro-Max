'use strict';
const assert=require('node:assert/strict');
const {get}=require('./verify-emitted.cjs');
const {createLocalHealth}=require('./modules/health.cjs');
const service=get('main'),runtime=get('streamManager');
function take(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i,a);return s.slice(i,j)}
const api=new Function('ai',take(runtime,'function getTerminalModelError(error) {','// src/main/ai/utils/serializeError.ts')+take(runtime,'function cherryRetryCodes(raw) {','function rememberFallback(resolve) {')+'return {cherryObserveAuth,cherryBaseFailure,cherryPool401,cherryDecision};')({RetryError:{isInstance:e=>e?.name==='AI_RetryError'}});
const invoke=take(service,'if(request.cherryChecking===true','\n  return this.withRuntimeActivity("ai:generate-text"');
assert(service.includes('cherryChecking:true, requestOptions:{...probeRequest.requestOptions,maxRetries:0}'));
const check=new Function('require_ModelService','require_streamManager',`return async function(request,credentialReceipt,agent,signal){const messages=[],mode='generate',model={},onTextDelta=undefined;${invoke}}`);
const records='chat.retry.local_health_v2',auto='chat.retry.local_auto_pause_v2',notes='chat.retry.local_auth_notes_v1';
function fixture(pausing=true){
  const prefs={[records]:[],[auto]:pausing,[notes]:[]},writes=[];
  const providerService={getApiKeys:()=>[{id:'a',key:'synthetic-one'},{id:'b',key:'synthetic-two'}],updateApiKey(p,k,v){writes.push([p,k,v]);health.clear(p,k,true)}};
  const health=providerService.cherryHealth=createLocalHealth(providerService,()=>({get:k=>prefs[k],set:async(k,v)=>{prefs[k]=structuredClone(v)}}));
  function bind(id='a',attribution='matched'){const r={id,attribution};health.bind('demo',r);return r}
  const probe=check({providerService},{readRetryPolicy:api});
  async function fail(error,r=bind(),aborted=false){const expectedCurrent=health.current(r);const signal={aborted};const agent={generate(){throw error}};await assert.rejects(probe.call({withRuntimeActivity:(_,fn)=>fn()},{cherryChecking:true,apiKeyOverride:'test',requestOptions:{maxRetries:0}},r,agent,signal),err=>expectedCurrent?err===error:err.message==='密钥已变化，请重新检查')}
  return {writes,prefs,health,fail,bind,providerService};
}
const exact={statusCode:401,message:'',name:'AI_APICallError',responseBody:JSON.stringify({code:'USER_INACTIVE',message:'User account is not active'})};
(async()=>{
  const fx=fixture(),r=fx.bind();await fx.fail(exact,r);await fx.fail(exact,r);
  assert.deepEqual(fx.writes,[['demo','a',{isEnabled:false}]]);assert.equal(fx.prefs[records].length,1);
  const record=fx.prefs[records][0];assert.equal(record.code,'USER_INACTIVE');assert.equal(record.source,'check');assert.equal(record.action,'paused');assert.equal(record.detail,'not-active');
  assert(!JSON.stringify(fx.prefs).includes('synthetic'));
  const other=fixture(false);await other.fail({statusCode:401,message:'User account is not active'});assert(!other.writes.length);assert.equal(other.prefs[records][0].action,'mark');
  for(const code of ['USER_INACTIVE','USER_BANNED','USER_SUSPENDED','USER_DISABLED','ACCOUNT_DEACTIVATED']){
    const f=fixture(),e={statusCode:401,message:'Unauthorized',data:{error:{code}}};const b=api.cherryBaseFailure(e);
    assert(!api.cherryPool401(b));assert.equal(api.cherryDecision(e,b,[],[],'demo'),'terminal');api.cherryObserveAuth(f.health,f.bind('b','explicit'),e);
    assert.equal(f.writes.length,1);assert.equal(f.prefs[records][0].code,code);assert.equal(f.writes[0][1],'b');
  }
  const held=fixture();const stale=held.bind();held.health.clear('demo','a');await held.fail(exact,stale);await held.fail(exact,held.bind('a','unknown'));await held.fail(exact,held.bind('a','explicit'));await held.fail(exact,held.bind(),true);assert.equal(held.writes.length,0);
  const dupe=fixture();dupe.providerService.getApiKeys=()=>[{id:'a',key:'same'},{id:'b',key:'same'}];await dupe.fail(exact);assert.equal(dupe.writes.length,0);
  for(const e of [{statusCode:401,message:'Unauthorized'},{statusCode:401,message:'Upstream user account is not active'}, {...exact,statusCode:403},{...exact,statusCode:500}, {...exact,errorSource:'local'}, {...exact,message:'user is not banned'}, {...exact,message:'content_policy_violation'}, {...exact,message:'organization disabled'}, {...exact,data:{error:{code:'invalid_api_key'}}}, {...exact,cause:{status:401}}, {...exact,data:{scope:'project'}},{statusCode:401,message:'connection error',data:{input:'User account is not active'}},{statusCode:401,message:'API key expired'}]){
    const f=fixture();await f.fail(e);assert.equal(f.writes.length,0);assert.equal(f.prefs[records].length,0);
  }
  const generic=fixture();await generic.fail({statusCode:401,message:'Unauthorized'});await new Promise(f=>setTimeout(f,225));assert.equal(generic.prefs[notes][0].reason,'auth');assert.equal(generic.prefs[notes][0].source,'check');assert(!generic.writes.length);
  generic.health.success(generic.bind());await new Promise(resolve=>setTimeout(resolve,225));assert.deepEqual(generic.prefs[notes],[]);
  const probe=fixture(),pending=probe.bind();probe.health.clear('demo','a');api.cherryObserveAuth(probe.health,pending,exact,true);assert.deepEqual(probe.writes,[]);
  const mixed=fixture();await mixed.fail({...exact,status:500});await mixed.fail({...exact,providerErrorCategory:'permission'});assert.deepEqual(mixed.writes,[]);
  console.log('PASS: model check error with blank message and USER_INACTIVE body, safe attribution and duplicate suppression, redacted 401, auto-off, cancelled, stale, ambiguous and conflicting evidence');
})().catch(e=>{console.error(e);process.exitCode=1});
