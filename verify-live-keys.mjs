import assert from 'node:assert/strict';
// Real emitted resolver factory and retry engine; no IPC, requests or user keys.
export async function verifyLiveKeys({ai,make,updated,agentInput,createLocalHealth,augmented}){
  const factoryText=augmented.slice(augmented.indexOf('function resolveApiKeyFallbacks('),augmented.indexOf('// src/main/ai/runtime/aiSdk/retry/buildFallbackModels.ts'));
  const factory=new Function('require_ModelService','buildAgentParams','resolveLanguageModel$1','cherryLocked',factoryText+'\nreturn buildApiKeyFallbackModels;');
  const problem=(message='transient',statusCode=503,headers={})=>new ai.APICallError({statusCode,message,responseHeaders:headers,url:'https://fixture.invalid/',requestBodyValues:{}});
  const fake=id=>({id,key:'fixture-'+id,isEnabled:true});
  let cases=0;
  async function run(agent,generate,config={}){
    const {initial='ABC',fail=1,issue=problem(),edit,editAt=1,dispatch,route,unrelated,changeRoute,abort,override,wrongEndpoint,cleanup}=config;
    const v=make(updated),cfg=v.reset({enabled:true,continuous:true,atomic:true});
    const ac=new AbortController(),provider='local',data={'chat.retry.local_health_v2':[]},seen=[],events=[],waits=[];
    let keys=[...initial].map(fake),reads=0,changed=false;
    const health=createLocalHealth({},()=>({get:k=>data[k],set:async(k,val)=>{data[k]=val}}));
    const ctx={
      add(id){keys.push(fake(id));health.changed(provider)},
      replace(id){keys.find(k=>k.id===id).key+='-new';health.clear(provider,id)},
      enable(id,flag){keys.find(k=>k.id===id).isEnabled=flag;if(flag)health.reenable(provider,id);else health.clear(provider,id,true)},
      drop(id){keys=keys.filter(k=>k.id!==id);health.clear(provider,id)},
      removeProvider(){keys=[];health.clear(provider,null,true)},
      all(){keys=[];health.retireBatch(provider,[...initial],true)},
      elsewhere(){health.changed('unrelated')}
    };
    const service={cherryHealth:health,getApiKeys(p,{enabled}){assert.equal(p,provider);assert(enabled);reads++;return structuredClone(keys.filter(k=>k.isEnabled))}};
    function receipt(id,kind){const r={id,attribution:kind};health.bind(provider,r);return r}
    v.setHealth(health);
    const clock=Date.now;let now=clock();Date.now=()=>now;
    try{
      v.onWait(async(ms,{abortSignal})=>{
        waits.push(ms);now+=ms;
        if(!changed&&edit&&waits.length===editAt){changed=true;edit(ctx)}
        if(abort)ac.abort();abortSignal?.throwIfAborted();
      });
      const send=name=>{
        seen.push(name);if(seen.length>fail+1)throw Error('[Cherry:stop] duplicate dispatch');
        if(dispatch&&seen.length===1)dispatch(ctx);
        if(seen.length<=fail)throw issue;
      };
      const model=name=>({modelId:'test',provider:'offline',specificationVersion:'v3',
        async doGenerate(){send(name);return {content:[{type:'text',text:'ok'}],finishReason:{unified:'stop'},usage:{}}},
        async doStream(){send(name);return {stream:new ReadableStream({start(c){c.enqueue({type:'text-delta',delta:'ok',id:'demo'});c.enqueue({type:'finish',finishReason:{unified:'stop'},usage:{}});c.close()}})}}});
      const builder=async({request})=>{
        const k=keys.find(x=>x.isEnabled&&x.key===request.apiKeyOverride);
        if(!k)throw Error('[Cherry:stop] unavailable');
        return {credentialReceipt:receipt(k.id,'matched'),replayRouteId:changeRoute?'else':'route',endpointType:wrongEndpoint?'else':'wire',sdkConfig:{providerId:'local',modelId:k.key.slice(8)},options:{},plugins:[]};
      };
      const build=factory({providerService:service},builder,async(p,settings,id)=>model(id),text=>Error('[Cherry:stop] '+text));
      const owner=receipt('A','explicit');
      const pool=()=>({apiKeyFallbacks:build({request:override?{apiKeyOverride:'fixture-A'}:{},provider:{id:provider},primaryCredentialReceipt:owner,createUsagePlugin:()=>({})}),cherryProvider:provider,primaryReplayRouteId:'route',cherrySelected:'wire',cherryEndpoint:'wire'});
      const onRetryEvent=e=>events.push(e);
      const wrap=agent?v.caller({...agentInput,requestOptions:{maxRetries:agentInput.maxRetries}},onRetryEvent,true,owner,pool):v.api.createRetryableWrap({...v.api.resolveModelRetryPolicy(cfg,{owner:'chat',hasApiKeyFallbacks:initial.length>1}),...pool(),cherryReceipt:owner,fallbacks:[],onRetryEvent});
      const task=wrap(model('A')),args={prompt:[{role:'user',demoRoute:route,content:[{type:'text',text:'fixture'}]}],abortSignal:ac.signal};
      if(unrelated)ctx.elsewhere();
      let error;
      try{
        if(generate)await task.doGenerate(args);
        else for await(const chunk of (await task.doStream(args)).stream)if(chunk.type==='error')throw chunk.error;
      }catch(e){error=v.api.getTerminalModelError(e)}
      assert(!JSON.stringify(events).includes('fixture-'));if(cleanup)cleanup(data,health);
      return {path:seen.join(' '),error,reads,waits};
    }finally{Date.now=clock}
  }
  for(const agent of [false,true])for(const generate of [false,true]){
    async function test(expected,config,failed=false){
      const res=await run(agent,generate,config),label=`agent=${agent} generate=${generate} case=${cases} ${res.error?.message??''}`;
      assert.equal(res.path,expected,label);assert.equal(!!res.error,failed,label);cases++;return res;
    }
    const ordinary=await test('A A A B',{fail:3,unrelated:true});assert.equal(ordinary.reads,1);
    const swapped=await test('A A-new',{initial:'A',edit:c=>c.replace('A')});assert.equal(swapped.reads,2);
    await test('A B',{initial:'A',edit:c=>{c.add('B');c.drop('A')}});
    await test('A A A B',{initial:'A',fail:3,edit:c=>c.add('B')});
    await test('A B',{edit:c=>c.enable('A',false)});
    await test('A C',{edit:c=>{c.drop('B');c.drop('A')}});
    await test('A A A B-new',{fail:3,edit:c=>c.replace('B')});
    await test('A A A B-new',{fail:3,editAt:3,edit:c=>c.replace('B')});
    await test('A A A C',{fail:3,editAt:3,edit:c=>c.drop('B')});
    await test('A A A B C',{fail:4,editAt:4,edit:c=>c.enable('B',false)});
    await test('A A A B B B A',{initial:'A',fail:6,edit:c=>c.add('B')});
    await test('A A A B B B C',{initial:'AB',fail:6,edit:c=>c.add('C')});
    await test('A B-new',{edit:c=>{c.replace('B');c.enable('A',false)}});
    await test('A B',{edit:c=>{c.enable('B',false);c.enable('B',true);c.drop('A')}});
    await test('A',{edit:c=>c.all()},true);
    await test('A',{edit:c=>c.removeProvider()},true);
    await test('A',{abort:true,edit:c=>c.replace('A')},true);
    await test('A',{route:'route',edit:c=>c.drop('A')},true);
    await test('A',{wrongEndpoint:true,edit:c=>c.drop('A')},true);
    await test('A',{changeRoute:true,edit:c=>c.drop('A')},true);
    await test('A',{override:true,edit:c=>c.drop('A')},true);
    await test('A',{fail:0,dispatch:c=>c.drop('A')});
    await test('A',{issue:problem('access forbidden',403),dispatch:c=>c.replace('A')},true);
    await test('A',{issue:problem('content_policy_violation',500),dispatch:c=>c.add('D')},true);
    await test('A',{issue:problem('server',503,{'x-should-retry':'false'}),dispatch:c=>c.add('D')},true);
    const cool=await test('A B',{issue:problem('busy',503,{'Retry-After':'21'}),edit:c=>c.drop('A')});assert(cool.waits[0]>=21000);
  }
  console.log('PASS: '+cases+' live list fixtures; Chat/Agent streaming and generate; 1→many, replacement, removal, no replay, cancellation, cooldown and route guards');
}
