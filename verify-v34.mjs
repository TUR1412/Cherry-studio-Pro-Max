import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
export async function verify34({ai,make,updated,agentInput,createLocalHealth,audit,gatewayFallback,after,localRules,mm,stream,newMain,once,transformMcp}){
  const fault=(statusCode=200,message='Failed to process successful response',extra={})=>new ai.APICallError({statusCode,message,url:'https://example.invalid',responseHeaders:{'content-type':'text/event-stream'},requestBodyValues:{},cause:statusCode===200?new Error('net::ERR_CONNECTION_CLOSED'):undefined,isRetryable:false,...extra});
  const delta=delta=>({type:'text-delta',delta,id:'t'});
  const finish=(unified='stop',raw)=>({type:'finish',finishReason:{unified,raw},usage:{}});
  function ledger(automatic=true){
    const disabled=new Set(),pref={'chat.retry.local_auto_pause_v2':automatic,'chat.retry.local_health_v2':[]},writes=[];
    const health=createLocalHealth({updateApiKey(p,k,x){assert.deepEqual(x,{isEnabled:false});writes.push(k);disabled.add(k);health.clear(p,k,true)}},()=>({get:k=>pref[k],set:async(k,v)=>pref[k]=structuredClone(v)}));
    function receipt(id){const r={id,attribution:id==='A'?'explicit':'matched'};health.bind('relay',r);return r}
    return {health,writes,disabled,receipt,pref,records:()=>pref['chat.retry.local_health_v2']};
  }
  // Test the SDK boundary with two concurrent calls that share a frozen parent object.
  const createStep=new Function('ai',updated.slice(updated.indexOf('function cherryLocked('),updated.indexOf('function rememberFallback('))+'\nreturn cherryStepModel;')(ai);
  for(const wire of ['openai','openai-compatible']){
    const caller=new AbortController(),signals=[],input=Object.freeze({abortSignal:caller.signal,prompt:[],tools:[{type:'function',name:'test'}],providerOptions:{[wire]:{option:'demo'}}});
    const timers=new Map();let transformations=0,wraps=0;
    const base={specificationVersion:'v3',provider:wire,modelId:'mock',async doStream(params){
      assert.equal(params.demo,true);assert.equal(params.tools,input.tools);assert.deepEqual(params.providerOptions,input.providerOptions);
      signals.push(params.abortSignal);
      if(signals.length===1)return new Promise((_,reject)=>params.abortSignal.addEventListener('abort',()=>reject(params.abortSignal.reason),{once:true}));
      const done={...finish(),usage:{inputTokens:3,outputTokens:7}};
      return {stream:new ReadableStream({start(c){c.enqueue(delta('保留'));c.enqueue(done);c.close()}})};
    }};
    const plugin=ai.wrapLanguageModel({model:base,middleware:{specificationVersion:'v3',transformParams:({params})=>{transformations++;return {...params,demo:true}},wrapStream:({doStream})=>{wraps++;return doStream()}}});
    const step=new Function('ai','setTimeout','clearTimeout',updated.slice(updated.indexOf('function cherryLocked('),updated.indexOf('function rememberFallback('))+'\nreturn cherryStepModel;')(ai,(cb,ms)=>{assert.equal(ms,300000);const key={};timers.set(key,cb);return key},id=>timers.delete(id));
    const protectedModel=step(plugin,undefined,true);
    const pending=protectedModel.doStream(input);const other=await protectedModel.doStream(input);
    assert.equal(timers.size,1);const expired=assert.rejects(pending,{name:'TimeoutError'});[...timers.values()][0]();await expired;
    assert.equal(input.abortSignal,caller.signal);assert.equal(caller.signal.aborted,false);assert.equal(signals[0].aborted,true);assert.equal(signals[1].aborted,false);assert.notEqual(signals[0],signals[1]);assert.equal(timers.size,0);
    const received=[];for await(const piece of other.stream)received.push(piece);
    assert.equal(received[0].delta,'保留');assert.deepEqual(received[1].usage,{inputTokens:3,outputTokens:7});assert.equal(transformations,2);assert.equal(wraps,2);
    assert.equal(createStep(base,undefined,false),base);
  }
  console.log('Two SDK routes, frozen parameters, concurrent stream timeout isolation, middleware, tools and usage preservation PASS');
  const v=make(updated);
  // Only the test clock advances early. Verify the duration requested by the emitted wrapper.
  const clock=make('const setTimeout=(fn,ms)=>{if(ms===55)return globalThis.setTimeout(fn,4);if(ms!==300000)throw Error("Unexpected idle interval "+ms);return globalThis.setTimeout(fn,35)};'+updated);
  async function scenario(agent,steps,{keys='A',atomic=true,empty=true,idle=5,state=ledger(),waitAbort=false,rules=localRules,generate=false,runtime=v,tools=[],fast=false,verified=true,timeline={now:Date.now()},mode429='safe',independent=false,first=0,backoff=false,continuous=true,n=10,codes,stale=[],enabled=true,action=()=>{},dispatch=()=>{},resolve,endpoint,route,primaryRoute,requestLimit}={}){
    const {api,reset,caller}=runtime,ac=new AbortController(),seen=[],output=[],events=[],waits=[],reasoning=[];
    runtime.setHealth(state.health);
    const cfg=reset({enabled,atomic,empty,idle,rules,fast,mode429,independent,backoff,continuous,n,codes});
    const waitSamples=[],calls=[],inputs=[],realNow=Date.now;
    runtime.onWait(async(ms,{abortSignal})=>{waitSamples.push(events.at(-1));waits.push(ms);action(seen.length,state,ac);if(waitAbort)ac.abort();abortSignal?.throwIfAborted();timeline.now+=ms});
    const model=id=>({provider:'offline',modelId:'test',specificationVersion:'v3',
      async doGenerate({abortSignal,prompt}){
        inputs.push(structuredClone(prompt));const i=seen.length,step=steps[i];seen.push(id);dispatch(id,state,ac);
        if(seen.length>steps.length+3)throw new Error('[Cherry:stop] unexpected generate replay');
        if(!steps.length&&i===0)throw fault(503,'retry');
        if(step instanceof Error)throw step;
        if(step==='gen-cancel'){ac.abort();abortSignal.throwIfAborted()}
        if(step==='gen-stall')return new Promise((resolve,reject)=>abortSignal.addEventListener('abort',()=>reject(abortSignal.reason),{once:true}));
        return step??{content:[{type:'text',text:'完整'}],finishReason:{unified:'stop'},usage:{}};
      },
      async doStream({abortSignal,includeRawChunks,prompt}){
        inputs.push(structuredClone(prompt));
        const item=steps[seen.length]??'ok';seen.push(id);dispatch(id,state,ac);
        if(seen.length>steps.length+1){ac.abort();throw Error('unexpected replay')}
        if(item instanceof Error)throw item;
        if(item==='no-headers')return new Promise((_,reject)=>abortSignal.addEventListener('abort',()=>reject(new DOMException('network aborted','AbortError')),{once:true}));
        return {stream:new ReadableStream({start(c){
          if(item==='ok'){c.enqueue(delta('完整'));c.enqueue(finish());c.close();return}
          if(item==='preview-error'||item==='preview-success'||item==='preview-stop'){
            const later=(fn,ms)=>setTimeout(()=>{if(!abortSignal.aborted)fn()},ms);
            c.enqueue({type:'reasoning-delta',delta:'hidden'});c.enqueue(delta(item==='preview-success'?'新':'旧'));
            later(()=>c.enqueue(delta('段')),180);
            later(()=>{if(item==='preview-stop'){ac.abort();return}c.enqueue(item==='preview-error'?{type:'error',error:fault()}:finish());c.close()},500);return;
          }
          if(item==='sdk-mcp'||item==='sdk-mcp-success'){
            const wire={type:'response.output_item.added',output_index:0,item:{type:'mcp_call',status:'in_progress',id:'mock-call'}};
            const transform=transformMcp({includeRawChunks});
            transform({rawValue:wire,value:wire,success:true},c);
            if(item==='sdk-mcp')c.enqueue({type:'error',error:fault()});
            else {c.enqueue(delta('完成'));c.enqueue(finish())}
            c.close();return;
          }
          if(item==='silent'){c.enqueue(delta('半截'));return}
          if(item==='local-stall'){c.enqueue({type:'tool-input-start',toolName:'demo',id:'f1'});return}
          if(item==='silent-tool'){c.enqueue({type:'tool-call',toolCallId:'t'});return}
          if(item==='cancel'){c.enqueue(delta('partial'));queueMicrotask(()=>ac.abort());return}
          if(item==='socket'){c.enqueue(delta('partial'));queueMicrotask(()=>c.error(fault()));return}
          for(const part of item)c.enqueue(part);c.close();
        }})};
      }});
    const a=state.receipt('A');
    const tickets=new Map([...keys].map(id=>[id,state.health.ticket('relay',id)]));
    const pool=()=>({cherryProvider:'relay',cherryEndpoint:endpoint,cherrySelected:endpoint,primaryReplayRouteId:primaryRoute,apiKeyFallbacks:Object.assign([...keys.slice(1)].map(id=>async()=>{
      if(stale.includes(id)||!tickets.get(id)())return null;
      const extra=await resolve?.(id,state,ac);
      if(!tickets.get(id)())return null;
      return {model:model(id),cherryReceipt:state.receipt(id),cherryRoute:primaryRoute,cherryEndpoint:endpoint,...extra};
    }),verified?{cherryIds:[...keys],cherryFirst:first,cherryTotal:keys.length,cherryVerified:true}:{})});
    const onRetryEvent=e=>events.push(e);
    const wrap=agent?caller({...agentInput,requestOptions:{maxRetries:requestLimit??agentInput.maxRetries}},onRetryEvent,true,a,pool):api.createRetryableWrap({...api.resolveModelRetryPolicy(cfg,{owner:'chat',maxRetries:requestLimit,hasApiKeyFallbacks:keys.length>1}),...pool(),cherryReceipt:a,fallbacks:[],onRetryEvent});
    let error;
    Date.now=()=>timeline.now;
    try{
      const m=wrap?wrap(model('A')):model('A'),args={prompt:[{demoRoute:route,role:'user',content:[{type:'text',text:'fixture'}]}],tools,abortSignal:ac.signal};
      if(generate){const response=await m.doGenerate(args);for(const part of response.content){if(part.type==='tool-call')calls.push(part.toolCallId);output.push(part.text??part.type)}}
      else for await(const chunk of (await m.doStream(args)).stream){if(chunk.type==='error')throw chunk.error;if(chunk.type==='tool-call')calls.push(chunk.toolCallId);if(chunk.type==='reasoning-delta')reasoning.push(chunk.delta);else output.push(chunk.delta??chunk.type)}
    }catch(e){error=api.getTerminalModelError(e)}finally{Date.now=realNow}
    return {path:seen.join(''),output,reasoning,error,state,waits,waitSamples,events,calls,inputs};
  }
  const error={type:'error',error:fault()},partial=delta('半截');let streamed=0;
  for(const agent of [false,true]){
    for(const issue of [fault(),[error],[partial,error],'socket',[partial],[],[partial,finish('error')],[partial,finish('other')],fault(502,'Connection interrupted while receiving the response. Retry the turn.'),new Error('unknown provider event')]){
      const r=await scenario(agent,[issue]);assert.equal(r.error,undefined);assert.equal(r.path,'AA');assert.deepEqual(r.output,['完整','finish']);assert.deepEqual(r.waits,[3000]);assert.deepEqual(r.events.map(e=>e.state),['retrying','retrying','settled']);assert.equal(r.events[0].cherry.history[0].startedAt,undefined);assert(r.events[1].cherry.history[0].startedAt);streamed++;
    }
    const preview=await scenario(agent,['preview-error','preview-success'],{keys:'ABC'});
    assert.equal(preview.path,'AA');assert.deepEqual(preview.reasoning,['hidden']);assert.deepEqual(preview.output,['新','段','finish']);
    assert.deepEqual(preview.events.map(e=>e.state==='preview'?e.text:e.state),['旧','旧段','settled','retrying','retrying','新','新段','settled','settled']);
    const cancelled=await scenario(agent,['preview-stop']);assert(cancelled.error);assert.equal(cancelled.path,'A');assert.deepEqual(cancelled.reasoning,[]);assert.deepEqual(cancelled.output,[]);
    assert.deepEqual(cancelled.events.map(e=>e.state),['preview','preview','settled']);
    const tools=[{type:'function',name:'demo',inputSchema:{type:'object'}},{type:'provider',name:'remote'}];
    const open={type:'tool-input-start',toolName:'demo',id:'f1'},piece={type:'tool-input-delta',id:'f1',delta:'{"x":1}'},end={type:'tool-input-end',id:'f1'},call={type:'tool-call',toolCallId:'f1',toolName:'demo',input:'{"x":1}'};
    const success=[{...call,toolCallId:'f2'},finish('tool-calls')];
    for(const failed of [[open,error],[open,piece,error],[open,piece,end,error],[open,piece,end,call,error],[call,error],[call],[open,piece,finish('error')],[open,{type:'error',error:fault(500,'Failed to process successful response')}],'local-stall']){
      const result=await scenario(agent,[failed,success],{keys:'ABC',tools,runtime:failed==='local-stall'?clock:v});
      assert.equal(result.path,'AA');assert.equal(result.error,undefined);assert.deepEqual(result.calls,['f2']);assert.equal(result.waitSamples[0]?.cherry?.history?.at(-1)?.why,'tool-input');assert.deepEqual(result.output,['tool-call','finish']);assert.deepEqual(result.state.writes,[]);
    }
    for(const failed of [[open,{...call,providerExecuted:true},error],[open,{type:'tool-result'},error],[open,{type:'tool-approval-request'},error],[{...open,toolName:'remote'},error],[{...call,toolName:'unknown'},error],[piece,error],[open,{...piece,id:'other'},error],[open,{type:'tool-error'},error],[open,{type:'tool-input-start',id:'remote2',toolName:'remote'},error]]){
      const result=await scenario(agent,[failed],{tools,keys:'ABC'});assert.equal(result.path,'A');assert.deepEqual(result.calls,[]);assert.equal(result.error?.name,'CherryNonRetryableStreamError');assert.equal((await audit(result.error)).status,'terminal');
    }
    const oldStop=new Error('API error (500): '+JSON.stringify({error:{cause:{name:'AI_APICallError',message:'Failed to process successful response'},message:'[Cherry:stop] 工具调用期间断流，已停止自动重放',type:'server_error',code:'internal_error'}}));
    assert.equal((await audit(oldStop,[],{missing:true})).status,'terminal');
    const policy=await scenario(agent,[[open,{type:'error',error:fault(500,'content_filter')}]],{keys:'ABC',tools});assert.equal(policy.path,'A');assert.deepEqual(policy.calls,[]);
    const stoppedEarly=await scenario(agent,[[open,error]],{tools,waitAbort:true});assert.equal(stoppedEarly.path,'A');assert.deepEqual(stoppedEarly.calls,[]);
    const mismatch=fault(200,'Received a Chat Completions stream while using the OpenAI Responses API. Check the base URL.');
    const wrongWire=await scenario(agent,[mismatch],{keys:'ABC'});assert.equal(wrongWire.path,'A','mismatched wire must stop');assert(wrongWire.error);
    const rawMcp={type:'raw',rawValue:{type:'response.output_item.added',item:{type:'mcp_call',status:'in_progress',id:'remote'}}};
    const remote=await scenario(agent,[[rawMcp,error]],{tools:[{type:'provider',id:'openai.mcp',name:'mcp'}],keys:'ABC'});
    assert.equal(remote.path,'A','remote MCP activity must stop replay');assert.equal(remote.error?.name,'CherryNonRetryableStreamError');
    const remoteTools=[{type:'provider',id:'openai.mcp',name:'mcp'}];
    const adapterInterrupted=await scenario(agent,['sdk-mcp'],{tools:remoteTools,keys:'ABC'});
    assert.equal(adapterInterrupted.path,'A');assert.equal(adapterInterrupted.error?.name,'CherryNonRetryableStreamError');
    const adapterOK=await scenario(agent,['sdk-mcp-success'],{tools:remoteTools});assert.deepEqual(adapterOK.output,['完成','finish']);
    const live=await scenario(agent,[[partial,error]],{atomic:false});assert.equal(live.path,'A');assert.deepEqual(live.output,['半截']);assert(live.error);
    const filtered=await scenario(agent,[[finish('content-filter')]]);assert.equal(filtered.path,'A');assert.deepEqual(filtered.output,['finish']);
    const tool=await scenario(agent,[[{type:'tool-call',toolCallId:'demo'},finish('tool-calls')]]);assert.equal(tool.path,'A');assert.deepEqual(tool.output,['tool-call','finish']);
    for(const issue of [[{type:'tool-input-start'},error],[{type:'tool-call'},error],[{type:'tool-result'}],[{type:'reasoning-delta',providerExecuted:true},error],[finish('error','SAFETY')],[{type:'abort'}]]){
      const s=await scenario(agent,[issue],{keys:'ABC'});assert.equal(s.path,'A');assert.deepEqual(s.output,[]);assert.equal(s.error?.name,'CherryNonRetryableStreamError');
      assert.equal((await audit(s.error)).status,'terminal');assert.equal((await audit(new Error(s.error.message),[],{missing:true})).status,'terminal');
    }
    for(const [cause,waitAbort] of [['cancel',false],[fault(503,'busy'),true],[fault(429,'busy'),true]]){
      const stopped=await scenario(agent,[cause],{keys:'ABC',waitAbort});assert.equal(stopped.path,'A');assert.deepEqual(stopped.output,[]);assert(stopped.error);
    }
    const generated=await scenario(agent,[],{generate:true});assert.equal(generated.path,'AA');assert(!generated.error);
    const trip=await scenario(agent,Array(40).fill([partial,error]),{keys:'ABC'});assert.equal(trip.path,'AAABBBCCC'.repeat(5).slice(0,41));assert.deepEqual(trip.output,['完整','finish']);
  }
  console.log('18 buffered local tool interruptions: only one final call delivered per case; 18 remote/approval/unknown tool cases stopped; prior stop markers, policy and cancellation PASS');
  console.log(streamed,'stream recovery cases, 40x partial streams, live display, tool, policy and cancel checks PASS');
  console.log('Chat + Agent partial previews, withdrawal before retry, no duplicate commit and user stop PASS');
  const envelope={error:{cause:{name:'Error',message:'net::ERR_CONNECTION_CLOSED'},message:'Failed to process successful response',type:'server_error',code:'internal_error'}};
  const gatewayFixture='响应传输中断，请检查网络稳定性或重试 (cherry-gateway/mock API error (502): '+JSON.stringify(envelope)+')';
  const payload=fault(502,'Failed to process successful response',{responseBody:JSON.stringify(envelope),data:envelope});
  for(const agent of [false,true]){
    for(const item of [new Error(gatewayFixture),payload,[partial,{type:'error',error:payload}],[partial,{type:'error',error:new Error(gatewayFixture)}],new Error(''),[partial,{type:'error'}]]){
      const result=await scenario(agent,[item],{keys:'ABC'});
      assert.equal(result.error,undefined);assert.equal(result.path,'AA');assert.deepEqual(result.output,['完整','finish']);assert.deepEqual(result.state.records(),[]);
    }
    for(const stage of ['no-headers','silent']){
      const result=await scenario(agent,[stage],{runtime:clock});
      assert.equal(result.error,undefined);assert.equal(result.path,'AA');assert.deepEqual(result.waits,[3000]);assert.deepEqual(result.output,['完整','finish']);
    }
    const locked=await scenario(agent,['silent-tool'],{runtime:clock});assert.equal(locked.path,'A');assert.equal(locked.error.name,'CherryNonRetryableStreamError');
    for(let status=500;status<=599;status++){
      const result=await scenario(agent,[[partial,{type:'error',error:fault(status,'server_error')}]]);
      assert.equal(result.path,'AA');assert.deepEqual(result.output,['完整','finish']);assert.equal(result.error,undefined);
    }
  }
  after.reset({rules:localRules});
  assert.equal((await gatewayFallback(gatewayFixture,'relay')).mode,'retry');
  for(const missing of [false,true])assert.equal((await audit(new Error(gatewayFixture),[{type:'text',text:'半截'}],{missing})).status,'sleeping');
  console.log('Synthetic 502 envelope, no-code failures, simulated 300000ms stalls, 200 midstream 5xx cases PASS');
  // Gateway capacity and model visibility can report inconsistent generic error labels.
  const capacity={error:{code:'model_not_found',message:'Request body buffering capacity is exhausted; retry later',type:'invalid_request_error'}};
  const makeCapacity=(extras={})=>fault(503,'Service Unavailable',{data:capacity,responseBody:JSON.stringify(capacity),...extras});
  const capacityString=new Error('API error (503): '+JSON.stringify(capacity));
  const localizedCapacity=new Error('模型不存在，或你无权访问该模型 (cherry-gateway/mock API error (503): '+JSON.stringify(capacity)+')');
  const relayMiss=fault(404,'model_not_found',{data:{error:{code:'model_not_found',type:'invalid_request_error'}}});
  const countPaths=(count,keys)=>Array.from({length:count},(_,i)=>keys[Math.floor(i/3)%keys.length]).join('');
  for(const agent of [true,false]){
    const reset=new Error('net::ERR_CONNECTION_CLOSED');
    for(const problem of [makeCapacity(),capacityString,localizedCapacity,new ai.RetryError({message:'wrapped',reason:'maxRetriesExceeded',errors:[makeCapacity()]}),[partial,{type:'error',error:makeCapacity()}],fault(522,'Gateway timeout'),reset,[partial,error],new Error(''),relayMiss,fault(400,'Bad request',{data:{error:{code:'model_not_found',type:'invalid_request_error'}}}),fault(404,'模型不存在')]){
      const replay=await scenario(agent,Array(12).fill(problem),{keys:'ABC'});
      assert.equal(replay.path,'AAABBBCCCAAAB');assert.equal(replay.error,undefined);assert.deepEqual(replay.output,['完整','finish']);assert.equal(replay.waits.length,12);assert.equal(replay.events.length,25);
      assert.equal(replay.waitSamples[2].cherry.history.at(-1).nextNo,2);assert.deepEqual(replay.state.writes,[]);assert.deepEqual(replay.state.records(),[]);
    }
    const ids=Array.from({length:65},(_,i)=>String.fromCharCode(65+i));
    const long=await scenario(agent,Array(201).fill(null).map((_,i)=>i%2===0?reset:fault(522,'Timeout')),{keys:ids,first:2});
    assert.equal(long.path,countPaths(202,ids));assert.equal(new Set(long.path).size,65);assert.equal(long.waitSamples.length,201);
    for(let i=0;i<long.waitSamples.length;i++){
      const row=long.waitSamples[i].cherry.history.at(-1);assert.equal(row.total,65);assert.equal(row.n,i+1);assert.equal(row.keyNo,1+(Math.floor(i/3)+2)%65);assert.equal(row.nextNo,1+(Math.floor((i+1)/3)+2)%65);
    }
    const backoff=await scenario(agent,Array(6).fill(makeCapacity()),{keys:'ABC',backoff:true});assert.deepEqual(backoff.waits,[6000,12000,24000,48000,60000,60000]);
    assert(backoff.waitSamples.every(x=>x.cherry.history.at(-1).why==='capacity'));
    const one=await scenario(agent,Array(14).fill(makeCapacity()),{keys:'A'});assert.equal(one.path,'A'.repeat(15));
    const gone=await scenario(agent,Array(7).fill(makeCapacity()),{keys:'ABC',stale:['B']});assert.equal(gone.path,'AAACCCAA');assert.equal(gone.waits.length,7);
    const last=await scenario(agent,[fault(401,'Unauthorized'),...Array(8).fill(reset)],{keys:'AB'});assert.equal(last.path,'A'+'B'.repeat(9));
    const cooled=await scenario(agent,Array(3).fill(makeCapacity({responseHeaders:{'Retry-After':'12'}})),{keys:'ABC'});assert.equal(cooled.path,'AAAB');assert.deepEqual(cooled.waits,[12000,12000,12000]);
    const limited=await scenario(agent,Array(8).fill(makeCapacity()),{keys:'ABC',continuous:false,n:2});assert.equal(limited.path,'ABC');assert(limited.error);
    const direct=await scenario(agent,Array(3).fill(relayMiss),{keys:'ABC',codes:'408,429,5xx'});assert.equal(direct.path,'A');assert(direct.error);
    const custom=await scenario(agent,[makeCapacity()],{keys:'ABC',rules:[{s:'5xx',p:'relay',q:'buffering capacity',a:'stop'}]});assert.equal(custom.path,'A');assert(custom.error);
    for(const e of [fault(503,'model_not_found',{data:{error:{statusCode:403,message:'Forbidden'}}}),fault(503,'model_not_found',{data:{error:{statusCode:402,message:'Payment required'}}}),fault(404,'route not found'),fault(404,'model_not_found: route not found'),fault(400,'invalid_parameter'),fault(400,'model_not_found: invalid parameter'),fault(503,'invalid_request_error',{data:{error:{type:'invalid_request_error'}}}),fault(503,'permission denied',{data:capacity}),fault(503,'context_length_exceeded',{data:capacity}),fault(503,'insufficient_balance',{data:capacity}),fault(503,'content_filter',{data:capacity}),fault(403,'model_not_found'),makeCapacity({responseHeaders:{'X-Should-Retry':'false'}})]){
      const stopped=await scenario(agent,[e],{keys:'ABC'});assert.equal(stopped.path,'A',e.message);assert(stopped.error);assert.deepEqual(stopped.state.writes,[]);
    }
  }
  assert.equal((await audit(capacityString,[],{missing:true})).status,'sleeping');
  assert.equal((await audit(localizedCapacity,[],{missing:true})).status,'sleeping');
  assert.equal((await gatewayFallback(capacityString.message,'relay')).mode,'retry');
  console.log('503 capacity / 522 / missing models / socket rotation, 65-key wrap, cooldown, finite budget and stop conditions PASS');
  for(const agent of [true,false]){
    const absent=await scenario(agent,[fault(522,'gateway timeout')],{verified:false});
    assert.equal(absent.waitSamples[0].cherry.history[0].total,0,'unverified pool must not be 1/1');
    for(const failure of [makeCapacity(),fault(522,'Timeout'),fault(529,'overloaded_error'),new Error('upstream overloaded'),new Error('net::ERR_CONNECTION_CLOSED'),[partial,error],[partial],fault(502,'bad gateway')]){
      const result=await scenario(agent,Array(6).fill(failure),{fast:true,keys:'ABC'});
      assert.equal(result.path,'AAABBBC');assert.deepEqual(result.output,['完整','finish']);
      result.waits.forEach((ms,i)=>assert(ms>=(i<3?800:1600)&&ms<=(i<3?1200:2400),'fast wait '+ms+' '+(failure.message||'stream')));
    }
    const cpuMsg='system CPU overloaded (current: 93.0%, threshold: 90%)';
    const cpuOpt={fast:true,backoff:false,keys:'ABC'};
    const cpu=await scenario(agent,Array(10).fill(new Error(cpuMsg)),cpuOpt);
    assert.equal(cpu.path,'AAABBBCCCAA');assert.equal(cpu.waits.length,10);assert.deepEqual(cpu.output,['完整','finish']);
    cpu.waits.forEach((ms,i)=>{assert(ms>=(i<3?800:1600)&&ms<=(i<3?1200:2400));const row=cpu.waitSamples[i].cherry.history.at(-1);assert.equal(row.kind,'race');assert.equal(row.why,'cpu')});
    assert.deepEqual(cpu.state.writes,[]);assert.deepEqual(cpu.state.records(),[]);
    console.log('CPU after',agent?'Agent':'Chat',cpu.path,cpu.waits.join(','));
    for(const problem of [fault(503,cpuMsg),new Error('upstream: CPU overloaded'),new Error('上游 CPU 负载过高'),new Error('cpu_usage_above_threshold'),[partial,{type:'error',error:fault(503,cpuMsg)}]]){
      const r=await scenario(agent,[problem],{...cpuOpt,keys:'A'});assert.equal(r.path,'AA');assert(r.waits[0]>=800&&r.waits[0]<=1200);assert.deepEqual(r.output,['完整','finish']);assert.equal(r.waitSamples[0].cherry.history[0].why,'cpu');
    }
    const normal=await scenario(agent,[new Error(cpuMsg)],{...cpuOpt,fast:false});assert.deepEqual(normal.waits,[3000]);
    const waitByHeader=await scenario(agent,[fault(503,cpuMsg,{responseHeaders:{'Retry-After':'15'}})],cpuOpt);assert.deepEqual(waitByHeader.waits,[15000]);
    const waitByText=await scenario(agent,[new Error(cpuMsg+'; retry in 8 seconds')],cpuOpt);assert.deepEqual(waitByText.waits,[8000]);
    const throttleCpu=await scenario(agent,[fault(429,cpuMsg)],cpuOpt);assert.deepEqual(throttleCpu.waits,[3000]);
    const cooldownCpu=await scenario(agent,[fault(429,cpuMsg,{responseHeaders:{'Retry-After':'19'}})],{...cpuOpt,mode429:'race'});assert.deepEqual(cooldownCpu.waits,[19000]);
    for(const problem of [fault(503,cpuMsg,{responseHeaders:{'x-should-retry':'false'}}),fault(403,cpuMsg),fault(503,cpuMsg+' content_filter')]){
      const r=await scenario(agent,[problem],cpuOpt);assert(r.error);assert.equal(r.path,'A');assert.equal(r.waits.length,0);
    }
    const cancelledCpu=await scenario(agent,[new Error(cpuMsg)],{...cpuOpt,waitAbort:true});assert.equal(cancelledCpu.path,'A');assert(cancelledCpu.error);
    const cooled=await scenario(agent,[makeCapacity({responseHeaders:{'Retry-After':'17'}})],{fast:true,keys:'ABC'});assert.deepEqual(cooled.waits,[17000]);
    const only429=await scenario(agent,[fault(429,'rate_limit_exceeded')],{fast:true,keys:'ABC'});assert.deepEqual(only429.waits,[3000]);
    for(const scope of ['account','project','organization','tenant']){
      const shared=await scenario(agent,[fault(403,'insufficient_balance',{data:{error:{code:'insufficient_balance',scope}}})],{keys:'ABC'});assert.equal(shared.path,'AA');assert.equal(shared.error,undefined);assert(shared.waits[0]>=30000);
    }
  }
  console.log('Chat + Agent fast 5xx/522, no-status overload, CPU, dropped stream, unknown pool and scoped billing PASS');
  for(const agent of [false,true]){
    const broken={type:'error',error:fault(503,'upstream overloaded')};
    const incomplete='function add(a,b) { return a +',complete='function add(a,b) { return a + b; }';
    const code=await scenario(agent,[[delta(incomplete),broken],[delta(complete),finish()]],{fast:true,keys:'ABC'});
    assert.deepEqual(code.output,[complete,'finish']);assert.deepEqual(code.inputs[1],code.inputs[0]);assert.equal(code.inputs.length,2);assert(!JSON.stringify(code.inputs).includes(incomplete));
    const tools=[{type:'function',name:'editFile',inputSchema:{type:'object'}}];
    const change={type:'tool-call',toolCallId:'stale',toolName:'editFile',input:JSON.stringify({from:'a',to:'b'})};
    const recovered=await scenario(agent,[[change,broken],[{...change,toolCallId:'confirmed'},finish('tool-calls')]],{keys:'ABC',fast:true,tools});
    assert.deepEqual(recovered.calls,['confirmed']);assert.deepEqual(recovered.inputs[1],recovered.inputs[0]);
    const remote=await scenario(agent,[[{...change,providerExecuted:true},broken]],{keys:'ABC',fast:true,tools});
    assert.equal(remote.path,'A');assert.deepEqual(remote.calls,[]);assert.equal(remote.error?.name,'CherryNonRetryableStreamError');
    for(const message of ['socket hang up','fetch failed','unexpected EOF','server is busy','no healthy upstream','SSE stream closed','no available channel','上游无可用渠道','queue is full','upstream request timeout','Request body buffering capacity is exhausted','temporary failure in name resolution']){
      const s=await scenario(agent,[new Error(message)],{fast:true,keys:'ABC'});assert.equal(s.path,'AA',message);assert.equal(s.waitSamples[0].cherry.history[0].kind,'race',message);
    }
    for(const message of ['未配置 API key','API error (502): invalid endpoint','API error (503): please do not retry','HTTP 522: content_filter']){
      const s=await scenario(agent,[new Error(message)],{fast:true,keys:'ABC'});assert.equal(s.path,'A',message);assert(s.error);
    }
    for(const status of [429,503]){
      const state=ledger(),timeline={now:1731000000000},opts={keys:'ABC',fast:true,state,timeline};
      const delayed=fault(status,status===429?'rate_limit_exceeded':'upstream busy',{responseHeaders:{'Retry-After':'18'}});
      const cancel=await scenario(agent,[delayed],{...opts,waitAbort:true});assert(cancel.error);assert.equal(cancel.path,'A');assert.deepEqual(cancel.waits,[18000]);
      timeline.now+=4000;
      const next=await scenario(!agent,[],opts);assert.equal(next.path,'A');assert.deepEqual(next.waits,[14000]);assert.equal(next.waitSamples[0].cherry.history.at(-1).kind,'cooldown');
      const later=await scenario(agent,[],opts);assert.deepEqual(later.waits,[]);
    }
    const advice=await scenario(agent,[new Error('API error (503): upstream overloaded. Please retry in 8 seconds')],{fast:true,keys:'ABC'});assert.deepEqual(advice.waits,[8000]);
  }
  console.log('Partial-code replay, unchanged prompt, one final local edit, remote no-replay, 12 no-status routes and cross-wrapper deadlines PASS');
  // Full PVP sweep with the 2.2.8 backoff setting enabled, across both request owners.
  for(const agent of [false,true]){
    const options={keys:'ABC',fast:true,backoff:true};
    const loss=Array.from({length:45},(_,i)=>[fault(503,'busy'),fault(502,'bad gateway'),fault(522,'Timeout'),new Error('socket hang up'),[partial,error]][i%5]);
    const long=await scenario(agent,loss,options);assert.equal(long.path,countPaths(46,'ABC'));assert.equal(long.waits.length,45);
    long.waits.forEach((ms,i)=>{const [lo,hi]=i<3?[800,1200]:i<6?[1600,2400]:[3200,4000];assert(ms>=lo&&ms<=hi,'PVP step '+i+' wait '+ms)});
    for(let code=500;code<=599;code++){
      const rec=await scenario(agent,[fault(code,'temporary upstream failure')],options);assert.equal(rec.path,'AA');assert(rec.waits[0]>=800&&rec.waits[0]<=1200);assert.deepEqual(rec.output,['完整','finish']);
    }
    for(const problem of [fault(503,'busy',{data:{error:{should_retry:false}}}),fault(503,'busy',{data:{retry_allowed:false}})]){
      const rec=await scenario(agent,[problem],{keys:'ABC',fast:true});assert.equal(rec.path,'A',problem.message);assert(rec.error);assert.deepEqual(rec.state.writes,[]);
    }
    const keyQuota=await scenario(agent,[fault(429,'insufficient_balance')],options);assert.equal(keyQuota.path,'AB');assert.equal(keyQuota.error,undefined);assert.deepEqual(keyQuota.state.writes,['A']);
    for(const [problem,ms] of [[fault(522,'Retry-After: 11'),11000],[fault(503,'上游繁忙，15 秒后重试'),15000],[fault(503,'busy',{data:{error:{retry_after_ms:'9000'}}}),9000],[fault(429,'rate_limit_exceeded',{responseHeaders:{'retry-after':'25'}}),25000]]){
      const rec=await scenario(agent,[problem],options);assert.deepEqual(rec.waits,[ms]);
    }
    const short=await scenario(agent,[fault(403,'insufficient_balance'),fault(403,'insufficient_balance'),fault(403,'insufficient_balance')],options);assert.equal(short.path,'ABC');assert(short.error);assert.deepEqual(short.state.writes,['A','B','C']);
    const stale=await scenario(agent,[fault(403,'insufficient_balance')],{...options,stale:['B']});assert.equal(stale.path,'AC');
    const cold=await scenario(agent,[fault(503,'busy')],{...options,fast:false});assert.deepEqual(cold.waits,[6000]);
  }
  for(const missing of [true,false]){
    const a=await audit(new Error('API error (503): upstream overloaded'),[{type:'text',text:'half'}],{fast:true,backoff:true,missing,retryStreak:32});assert.equal(a.status,'sleeping');assert(a.delay>=3200&&a.delay<=4000);
    const b=await audit(new Error('API error (503): busy, retry in 17 seconds'),[],{fast:true,backoff:true,missing,retryStreak:26});assert.equal(b.delay,17000);
  }
  console.log('PVP: 200 server status cases, 45 consecutive faults per path with bounded backoff, Pi scheduler, explicit cooldown, scope and stop precedence PASS');
  for(const missing of [true,false]){
    const cpu=await audit(new Error('system CPU overloaded (current: 93.0%, threshold: 90%)'),[],{fast:true,backoff:false,missing,retryStreak:12});
    assert.equal(cpu.status,'sleeping');assert(cpu.delay>=1600&&cpu.delay<=2400);
  }
  console.log('CPU PVP: Chat + Agent, Pi scheduler, no backup model, stream, cooldown, cancel and denial PASS');
  const {verifyRetry49}=await import('./verify-retry49.mjs');
  await verifyRetry49({scenario,fault,ledger});
  const {verify351}=await import('./verify351.mjs');
  await verify351({scenario,ledger,clock,make,updated,agentInput,fault,delta,finish,audit,stream,mm,newMain});
  const {finalAudit}=await import('./verify-final.mjs');
  await finalAudit({scenario,ledger,clock,make,updated,agentInput,fault,delta,finish,audit});
  const upgraded=make(updated);
  const saved=upgraded.reset({mode429:undefined});assert.equal(saved.local429Mode,'safe');assert.equal(saved.localIndependent,false);
  const throttle=(headers={},message='rate_limit_exceeded')=>fault(429,message,{responseHeaders:headers});
  const compound=await scenario(true,[throttle({},'rate_limit_exceeded. Please try again in 1m30s.')],{keys:'ABC'});assert.deepEqual(compound.waits,[90000]);
  const scoped=throttle({'Retry-After':'18','X-RateLimit-Scope':'api-key'});
  for(const agent of [false,true]){
    for(const keys of ['A','ABC']){
      const safe=await scenario(agent,[throttle()],{keys,mode429:'safe'});assert.deepEqual(safe.waits,[3000]);
      const quick=await scenario(agent,Array(10).fill(throttle()),{keys,first:keys==='ABC'?1:0,mode429:'race'});
      assert.equal(quick.error,undefined);assert.equal(quick.waits.length,10);assert.equal(quick.events.length,21);assert.equal(quick.events.at(-1).state,'settled');
      for(let i=0;i<10;i++){
        const wait=quick.waits[i],atWait=quick.waitSamples[i],row=atWait?.cherry?.history?.at(-1);
        assert(wait>=(i<3?800:1600)&&wait<=(i<3?1200:2400),String(wait));assert(row,'status must be published before sleeping');assert.equal(row.n,i+1);assert.equal(row.wait,wait);assert.equal(row.kind,'race');assert.equal(row.why,'limited');assert.equal(row.http,429);assert.equal(atWait.cherry.history.length,Math.min(i+1,6));
        assert.equal(row.total,keys.length);assert.equal(row.keyNo,keys.length===1?1:1+(1+i)%3);assert.equal(row.nextNo,keys.length===1?1:1+(2+i)%3);
      }
      assert.deepEqual(quick.state.records(),[]);
      const uncertain=await scenario(agent,[throttle({},'quota unknown')],{keys,mode429:'race'});assert.deepEqual(uncertain.waits,[3000]);
      for(const [issue,minimum] of [[throttle({'Retry-After':'23'}),23000],[throttle({'Retry-After':'7','retry-after-ms':'11000'}),11000],[throttle({'X-RateLimit-Reset-Requests':'1m3s'}),63000],[throttle({'Retry-After':'6','X-RateLimit-Scope':'account'}),6000],[throttle({},'rate_limit_exceeded, please retry in 13 seconds'),13000],[throttle({},'限流，8 秒后再试'),8000],[fault(429,'rate_limit_error',{data:{error:{details:[{retryDelay:'14s'}]}}}),14000]]){
        const cooled=await scenario(agent,[issue],{keys,mode429:'race',independent:true});assert.deepEqual(cooled.waits,[minimum]);assert.equal(cooled.waitSamples[0].cherry.history[0].kind,'cooldown');
      }
      const off=await scenario(agent,[scoped],{keys,mode429:'race'});assert.deepEqual(off.waits,[18000]);
      const opt=await scenario(agent,[scoped],{keys,mode429:'race',independent:true});
      if(keys==='ABC'){assert.equal(opt.path,'AB');assert(opt.waits[0]>=800&&opt.waits[0]<=1200);assert.equal(opt.waitSamples[0].cherry.history[0].kind,'independent')}
      else assert.deepEqual(opt.waits,[18000]);
      const stop=await scenario(agent,[throttle()],{keys,mode429:'race',waitAbort:true});assert.equal(stop.path,'A');assert.deepEqual(stop.events.map(x=>x.state),['retrying','settled']);
      const capped=await scenario(agent,[throttle({},'rate_limit_exceeded: monthly spend cap')],{keys,mode429:'race'});assert.equal(capped.path,'AA');assert.deepEqual(capped.waits,[30000]);assert.deepEqual(capped.state.writes,[]);assert.equal(capped.error,undefined);
    }
    const pool=await scenario(agent,[scoped,scoped,scoped],{keys:'ABC',mode429:'race',independent:true});
    assert.equal(pool.path,'ABCA');assert(pool.waits[0]<1300&&pool.waits[1]<1300&&pool.waits[2]>15000);
    const shared=await scenario(agent,[throttle({'X-RateLimit-Scope':'api-key','Retry-After':'16'},'organization rate_limit_exceeded')],{keys:'ABC',mode429:'race',independent:true});assert.deepEqual(shared.waits,[16000]);
    const tick=make(updated),client=tick.api,top=tick.reset({mode429:'race',independent:true});
    const order=[],sleeps=[];tick.onWait(async ms=>{sleeps.push(ms)});
    const synthetic=id=>({provider:'mock',modelId:'mock',specificationVersion:'v3',async doStream(){
      order.push(id);if(order.length===1)throw scoped;if(order.length===3)throw throttle();
      return {stream:new ReadableStream({start(c){c.enqueue(delta('ok'));c.enqueue(finish());c.close()}})};
    }});
    const acrossSteps=()=>({cherryProvider:'relay',apiKeyFallbacks:[async()=>({model:synthetic('B'),cherryReceipt:{id:'B'}})]});
    const wrap=agent?tick.caller({...agentInput,requestOptions:{maxRetries:3}},()=>{},true,{id:'A'},acrossSteps):client.createRetryableWrap({...client.resolveModelRetryPolicy(top,{owner:'chat',hasApiKeyFallbacks:true}),...acrossSteps(),cherryReceipt:{id:'A'},fallbacks:[]});
    const model=wrap(synthetic('A'));for(let step=0;step<2;step++){const result=await model.doStream({prompt:[],abortSignal:new AbortController().signal});for await(const event of result.stream)assert.notEqual(event.type,'error')}
    assert.deepEqual(order,['A','B','B','B'],'key A should remain cooling across steps');
    const transport=await scenario(agent,[fault(502,'net::ERR_CONNECTION_CLOSED')]);assert.equal(transport.waitSamples[0].cherry.history[0].why,'stream');
  }
  console.log('429 modes, cooldown precedence, key scope, countdown-before-delay, retry history, ordinals and cancel PASS');
  const invalid=fault(401,'invalid_api_key'),busy=fault(429,'rate_limit_exceeded', {responseHeaders:{'retry-after':'17'}});
  for(const agent of [false,true]){
    for(const auto of [false,true]){
      const state=ledger(auto);
      const issue=fault(401,'',{responseBody:JSON.stringify({code:'USER_INACTIVE',message:'User account is not active'})});
      const cn=await scenario(agent,[fault(401,'用户已被禁用')],{keys:'ABC'});assert.equal(cn.path,'A');assert.deepEqual(cn.state.writes,['A']);
      const result=await scenario(agent,[issue],{keys:'ABC',state});
      assert.equal(result.path,'A');assert(result.error);assert.deepEqual(state.writes,auto?['A']:[]);
      assert.equal(state.records().length,1);assert.equal(state.records()[0].code,'USER_INACTIVE');
      assert.equal(state.records()[0].reason,'inactive');assert.equal(state.records()[0].source,'request');
      const fallback=ledger(true);const nested=await scenario(agent,[fault(503,'busy'),fault(503,'busy'),fault(503,'busy'),issue],{keys:'ABC',state:fallback});
      assert.equal(nested.path,'AAAB');assert.deepEqual(fallback.writes,['B']);assert.equal(fallback.records()[0].k,'B');
    }
    const ambiguous=ledger();
    for(const event of [fault(401,'Unauthorized'),fault(401,'not classified'),fault(502,'proxy failure',{data:{error:{statusCode:401,message:'Unauthorized'}}}),new ai.RetryError({message:'mock',reason:'maxRetriesExceeded',errors:[fault(401,'Unauthorized')]})]){
      const recovered=await scenario(agent,[event],{keys:'ABC',state:ambiguous});assert.equal(recovered.path,'AB');assert.deepEqual(recovered.output,['完整','finish']);assert(!recovered.error);
    }
    const plain=fault(401,'Unauthorized');
    const all=await scenario(agent,[plain,plain,plain],{keys:'ABC',state:ambiguous});assert.equal(all.path,'ABC');assert(all.error);assert.deepEqual(all.output,[]);
    assert.deepEqual(ambiguous.writes,[]);assert.deepEqual(ambiguous.records(),[]);
    const alone=await scenario(agent,[plain],{keys:'A'});assert.equal(alone.path,'A');assert(alone.error);
    const blocked=await scenario(agent,[plain],{keys:'ABC',rules:[{s:'401',p:'relay',q:'unauthorized',a:'stop'}]});assert.equal(blocked.path,'A');assert(blocked.error);
    const pi='Provider "demo" cannot be routed through the internal gateway for pi agents: ';
    const quoted=ledger();
    for(const n of [0,480,715,5300,16400])for(const reason of ['downstream invalid api key','downstream rate limit exceeded','Authentication required for provider "demo".']){
      const err=fault(400,'Bad Request',{responseBody:JSON.stringify({error:{message:pi.padEnd(n,'.')+reason}})});
      const result=await scenario(agent,[err],{state:quoted,keys:'ABC'});assert.equal(result.path,'A');assert(result.error);assert.deepEqual(quoted.writes,[]);assert.deepEqual(quoted.records(),[]);
    }
    const owned=await scenario(agent,[fault(400,'Bad request',{data:{error:{message:pi+'downstream invalid api key',code:'invalid_api_key'}}})],{keys:'ABC'});
    assert.equal(owned.path,'AB');assert.deepEqual(owned.state.writes,[]);
    const stopCases=[fault(401,'Permission denied'),fault(401,'account is suspended'),fault(401,'insufficient_balance'),fault(401,'endpoint_disabled'),fault(401,'api_key_missing'),fault(403,'endpoint_disabled'),fault(401,'user account suspended invalid_api_key'),fault(401,'上游用户已被禁用'),fault(503,'busy',{responseHeaders:{'X-Should-Retry':'false'}}),fault(503,'busy',{responseHeaders:new Headers({'x-should-retry':'false'})}),fault(429,'rate_limit_exceeded',{data:{error:{type:'rate_limit_error',details:{error_code:'enforced_spend_limit_reached'}}}}),fault(429,'busy',{data:{error:{code:'billing_hard_limit_reached'}}}),fault(200,'stream error',{data:{error:{type:'permission_error'}}}),fault(200,'stream error',{data:{error:{status:'INVALID_ARGUMENT'}}}),fault(200,'stream error',{data:{error:{type:'request_too_large'}}}),fault(200,'stream error',{data:{error:{code:403,message:'blocked'}}}),fault(502,'bad gateway',{data:{error:{statusCode:401,message:'account is disabled'}}})];
    for(const issue of stopCases){const result=await scenario(agent,[issue],{keys:'ABC'});assert.equal(result.path,'A',issue.message);assert(result.error);assert.deepEqual(result.state.writes,[]);assert.deepEqual(result.state.records(),[]);}
    const delayed=await scenario(agent,[fault(429,'RESOURCE_EXHAUSTED',{responseHeaders:{'Retry-After':'13'}})],{keys:'ABC'});assert.equal(delayed.path,'AB');assert.deepEqual(delayed.waits,[13000]);
    const capacity=await scenario(agent,[fault(529,'overloaded_error')],{keys:'ABC'});assert.equal(capacity.path,'AA');assert.deepEqual(capacity.state.writes,[]);
    const state=ledger();
    for(const [seq,count] of [[[invalid],0],[[invalid],0],[[],0],[[invalid],0],[[invalid],0],[[invalid],1]]){
      const r=await scenario(agent,seq,{state,keys:'ABC'});assert.equal(r.path,seq.length?'AB':'A');assert.deepEqual(r.output,['完整','finish']);assert.equal(state.writes.length,count);
    }
    assert.deepEqual(state.writes,['A']);assert.equal(state.records()[0].reason,'invalid');assert.equal(state.records()[0].status,401);
    for(const issue of [fault(403,'INSUFFICIENT_BALANCE'),fault(402,'余额不足')]){
      const r=await scenario(agent,[issue],{keys:'ABC'});assert.equal(r.path,'AB',issue.message);assert.deepEqual(r.state.records().map(x=>({k:x.k,reason:x.reason,status:x.status})),[{k:'A',reason:'balance',status:issue.statusCode}]);assert.deepEqual(r.state.writes,['A']);assert.deepEqual(r.output,['完整','finish']);
    }
    const keyScoped429=await scenario(agent,[fault(429,'insufficient_quota',{data:{error:{scope:'api-key'}}})],{keys:'ABC'});assert.equal(keyScoped429.path,'AB');assert.deepEqual(keyScoped429.state.writes,['A']);assert.equal(keyScoped429.state.records()[0].reason,'balance');
    for(const issue of [fault(403,'API blocked',{responseBody:'{"error":{"code":"INSUFFICIENT_BALANCE"}}'}),fault(401,'account_banned'),fault(403,'account_banned'),fault(403,'Permission denied'),fault(502,'API error (403): insufficient_balance'),fault(503,'no retry'),fault(403,'content_filter invalid_api_key')]){
      const r=await scenario(agent,[issue],{keys:'ABC'});assert.equal(r.path,'A',issue.message);assert.deepEqual(r.state.records(),[]);assert.deepEqual(r.state.writes,[]);assert(r.error);
    }
    for(const msg of ['api_key_balance_exhausted','令牌额度已耗尽','API_KEY_DISABLED']){
      const r=await scenario(agent,[fault(403,msg)],{keys:'ABC'});assert.equal(r.path,'AB',msg);assert.deepEqual(r.state.writes,['A']);assert.deepEqual(r.output,['完整','finish']);
    }
    const exhausted=await scenario(agent,[invalid,invalid,invalid],{keys:'ABC'});assert.equal(exhausted.path,'ABC');assert(exhausted.error);assert.deepEqual(exhausted.state.records(),[]);
    const mixed=await scenario(agent,[invalid,busy,busy,busy],{keys:'ABC'});assert.equal(mixed.path,'ABCBC');assert.deepEqual(mixed.waits,[17000,17000,17000]);assert.deepEqual(mixed.state.records(),[]);
    const fallback=await scenario(agent,[invalid,[partial,error]],{keys:'ABC'});assert.equal(fallback.path,'ABB');assert.deepEqual(fallback.output,['完整','finish']);
    const stop=await scenario(agent,[invalid],{keys:'ABC',rules:[{p:'relay',s:'401',q:'invalid_api_key',a:'stop'}]});assert.equal(stop.path,'A');assert.deepEqual(stop.state.records(),[]);
    const redacted=await scenario(agent,[fault(502,'SENSITIVE_DUMMY_VALUE')]);assert(!JSON.stringify(redacted.events).includes('SENSITIVE_DUMMY_VALUE'));
  }
  console.log('Chat + Agent plain/retry-wrapped/structured 401, full pool, scoped stops, 30 Pi relay fixtures, spend caps, 529, SSE errors and cooldown PASS');
  console.log('Bundled Responses transformer: MCP in progress blocked, internal raw events hidden, protocol mismatch stopped, cross-step cooldown and 1m30s parsing PASS');
  const {health,receipt,records,writes}=ledger();
  const fail=r=>health.fail(r,'invalid',401);
  const one=receipt('A');fail(one);fail(one);fail(one);assert.equal(records().length,0);
  const old=receipt('A');health.success(receipt('A'));fail(old);fail(receipt('A'));fail(receipt('A'));assert.equal(records().length,0);
  const stale=receipt('A');health.clear('relay','A');fail(stale);fail(receipt('A'));fail(receipt('A'));assert.equal(records().length,0);
  const realNow=Date.now;try{Date.now=()=>realNow()+3600001;fail(receipt('A'));assert.equal(records().length,0);fail(receipt('A'));fail(receipt('A'));assert.deepEqual(writes,['A'])}finally{Date.now=realNow}
  const hold=receipt('B');health.clear('relay',null,true);health.fail(hold,'balance',403);assert.deepEqual(writes,['A']);
  console.log('Independent 401s, stale requests, success, expiry, 403 scope, cooldown, inactive keys, redaction PASS');
  const {cherryReadStep}=require('./modules/atomic.cjs');
  const over={stream:new ReadableStream({start(c){c.enqueue({type:'file',data:new Uint8Array(67108864)});c.close()}})};
  await assert.rejects(cherryReadStep(over),{name:'CherryNonRetryableStreamError'});
  for(const msg of ['Connection interrupted while receiving the response. Retry the turn.','API error (502): Failed to process successful response','net::ERR_CONNECTION_CLOSED','response-stream']){
    assert.equal((await audit(new Error(msg),[{type:'text',text:'mid'}],{missing:true})).status,'sleeping');
  }
  after.reset({rules:localRules});assert.equal((await gatewayFallback('API error (403): INSUFFICIENT_BALANCE','relay')).mode,'stop');
  assert.equal((await gatewayFallback('[Cherry:stop] tool error','relay')).mode,'stop');
  assert.equal((await gatewayFallback('API error (502): upstream failed','relay')).mode,'retry');
  console.log('Replay budget, stripped gateway failures and clean stops PASS');
}
