import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);

export async function finalAudit({scenario,ledger,clock,make,updated,agentInput,fault,delta,finish,audit}){
  const tools=[{type:'function',name:'editFile',inputSchema:{type:'object'}}];
  const input={type:'tool-input-start',id:'mock-edit',toolName:'editFile'};
  const part={type:'tool-input-delta',id:input.id,delta:'{"file":'};
  const end={type:'tool-input-end',id:input.id};
  const call={type:'tool-call',toolCallId:input.id,toolName:'editFile',input:'{"file":"a"}'};
  const committed={...call,toolCallId:'final'};
  const fail={type:'error',error:fault(503,'overloaded')};
  const success=[committed,finish('tool-calls')];
  const raw=error=>({type:'raw',rawValue:{type:'response.failed',response:{error}}});
  const forbidden=raw({code:'content_filter',message:'blocked by content policy'});
  const busy=raw({code:'server_error',message:'upstream overloaded',statusCode:503});
  const remote={type:'raw',rawValue:{type:'response.output_item.added',item:{type:'mcp_call',status:'in_progress'}}};
  const cases=[];
  for(const agent of [false,true]){
    for(const automatic of [true,false]){
      const ids='A'+Array.from({length:65},(_,i)=>String.fromCharCode(400+i)).join('');
      const errors=Array.from({length:66},()=>fault(429,'API error (429): '+JSON.stringify({error:{code:'insufficient_quota',message:'Insufficient account balance',type:'insufficient_quota'}})));
      const result=await scenario(agent,errors,{keys:ids,state:ledger(automatic),fast:true});
      assert.equal(result.path.length,66);assert.equal(new Set(result.path).size,66);assert.equal(result.error?.statusCode,429);
      assert.equal(result.state.records().length,66);assert.equal(result.state.writes.length,automatic?66:0);assert.equal(result.state.disabled.size,automatic?66:0);
      const {keyOverview}=require('./modules/key-controls.cjs');
      const list=Array.from(result.path,id=>({id,key:'[redacted fixture]',isEnabled:!result.state.disabled.has(id)}));
      const overview=keyOverview('relay',list,result.state.records());assert.equal(overview.bad.length,66);assert.equal(overview.enabled,automatic?0:66);
    }
    for(const automatic of [true,false]){
      const ids='A'+Array.from({length:65},(_,i)=>String.fromCharCode(400+i)).join('');
      const state=ledger(automatic),failure=fault(429,'API error (429): '+JSON.stringify({code:'insufficient_quota',message:'Insufficient account balance',type:'insufficient_quota'}));
      const full=await scenario(agent,Array(66).fill(failure),{fast:true,keys:ids,state});
      assert.equal(full.path.length,66);assert.equal(new Set(full.path).size,66);assert.equal(full.error?.statusCode,429);assert.equal(full.output.length,0);
      assert.equal(full.state.records().length,66);assert.equal(new Set(full.state.records().map(r=>r.k)).size,66);assert.equal(full.state.writes.length,automatic?66:0);assert.equal(full.state.disabled.size,automatic?66:0);
      const {keyOverview}=require('./modules/key-controls.cjs');
      const entries=Array.from(full.path,id=>({id,key:'fixture-redacted',isEnabled:!full.state.disabled.has(id)}));
      const overview=keyOverview('relay',entries,full.state.records());assert.equal(overview.bad.length,66);assert.equal(overview.enabled,automatic?0:66);
    }
    console.log('66 Key quota exhaustion: serial one-pass failover, visible anomaly markers, optional auto-disable PASS');
    const opts={fast:true,backoff:false,keys:'ABC',tools};
    const go=(steps,o)=>scenario(agent,steps,{...opts,...o});
    for(const seq of [[input,part,end,finish('tool-calls')],[input,part,finish()],[{...call,input:'{"file":'},finish('tool-calls')],[finish('tool-calls')],[delta('incomplete'),busy,finish()],[busy,fail],[busy]]){
      const r=await go([seq,success]);assert.equal(r.path,'AA');assert.deepEqual(r.calls,['final']);assert.equal(r.error,undefined);assert.deepEqual(r.inputs[0],r.inputs[1]);assert.deepEqual(r.output,['tool-call','finish']);
    }
    for(const seq of [[call,call,finish('tool-calls')],[input,part,end,call,call,finish('tool-calls')]]){
      const r=await go([seq]);assert.equal(r.path,'A');assert.deepEqual(r.calls,['mock-edit']);assert.equal(r.error,undefined);
    }
    const multi=await go([[call,committed,finish('tool-calls')]]);assert.deepEqual(multi.calls,['mock-edit','final']);
    const collision=await go([[call,{...call,input:'{"file":"different"}'},finish('tool-calls')]]);assert.equal(collision.path,'A');assert.equal(collision.error?.name,'CherryNonRetryableStreamError');assert.deepEqual(collision.calls,[]);
    for(const seq of [[input,part,finish('length')],[call,finish('content-filter')],[call,{...call,input:'{"file":"b"}'},finish('tool-calls')],[forbidden,finish()],[forbidden,fail],[remote,busy,finish()],[busy,finish('content-filter')],[remote,fail],[{type:'tool-approval-request'},fail],[{type:'raw',rawValue:{type:'response.cancelled'}},finish()]]){
      const r=await go([seq]);assert.equal(r.path,'A',JSON.stringify(seq.map(x=>x.type)));assert.deepEqual(r.calls,[]);assert.deepEqual(r.output,[]);assert(r.error);assert.deepEqual(r.state.writes,[]);
    }
    const len=await go([[delta('partial due to budget'),finish('length')]]);assert.deepEqual(len.output,['partial due to budget','finish']);assert.equal(len.path,'A');
    const safe=await go([[finish('content-filter')]]);assert.deepEqual(safe.output,['finish']);assert.equal(safe.path,'A');
    const answer=await go([[{type:'file',data:'fixture'},finish()]]);assert.deepEqual(answer.output,['file','finish']);
    const ordinary=await go([[delta('ok'),finish()]]);assert.equal(ordinary.path,'A');assert.deepEqual(ordinary.output,['ok','finish']);
    const failed=await go([fault(503,'server overloaded',{data:{error:{type:'invalid_request_error',code:'overloaded_error'}}})]);assert.equal(failed.path,'AA');assert.equal(failed.waitSamples[0].cherry.history[0].kind,'race');
    for(const issue of [new Error('API error (503): upstream says do not retry'),new Error('上游服务禁止重试'),fault(402,'Payment required'),fault(403,'billing_disabled'),fault(429,'billing_hard_limit_reached'),fault(503,'busy',{data:{error:{retryable:false}}}),fault(503,'content_filter',{data:{code:'overloaded_error'}})]){
      const r=await go([issue]);assert.equal(r.path,'A',issue.message);assert(r.error);assert.deepEqual(r.state.writes,[]);
    }
    const wrappedQuotaError=fault(429,'API error (429): {"error":{"message":"Insufficient account balance","code":"insufficient_quota","param":null,"type":"insufficient_quota"}}',{data:{error:{message:'Insufficient account balance',code:'insufficient_quota',type:'insufficient_quota'}},responseBody:'{"error":{"message":"Insufficient account balance","code":"insufficient_quota","param":null,"type":"insufficient_quota"}}'});
    const reproduced=await go([wrappedQuotaError]);assert.equal(reproduced.path,'AB');assert.equal(reproduced.error,undefined);assert.equal(reproduced.state.records()[0].reason,'balance');assert.equal(reproduced.state.records()[0].status,429);assert.deepEqual(reproduced.state.writes,['A']);
    const quotaFixtureError=fault(429,'API error (429): '+JSON.stringify({error:{message:'Insufficient account balance',type:'insufficient_quota',code:'insufficient_quota'}}),{data:{error:{message:'Insufficient account balance',type:'insufficient_quota',code:'insufficient_quota'}}});
    const quotaFixture=await go([quotaFixtureError]);assert.equal(quotaFixture.path,'AB');assert.equal(quotaFixture.error,undefined);assert.deepEqual(quotaFixture.waits,[],'a selected-key balance error immediately fails over');assert.equal(quotaFixture.state.records()[0].reason,'balance');assert.equal(quotaFixture.state.records()[0].status,429);assert.deepEqual(quotaFixture.state.writes,['A']);assert.deepEqual(quotaFixture.output,['完整','finish']);
    const balanceAfter=await go([fault(429,'API error (429): '+JSON.stringify({error:{message:'Insufficient account balance',type:'insufficient_quota',code:'insufficient_quota'}}),{responseHeaders:{'Retry-After':'120','X-RateLimit-Scope':'api-key'}})]);assert.equal(balanceAfter.path,'AB');assert.deepEqual(balanceAfter.waits,[],'do not apply one key balance cooldown to the next key');
    for(const message of ['Insufficient account balance','账户额度已用尽','账号总余额不足']){
      const item=fault(429,'API error (429): '+JSON.stringify({code:'insufficient_quota',message}));
      const result=await go([item]);assert.equal(result.path,'AB',message);assert.equal(result.error,undefined);assert.equal(result.state.records()[0].reason,'balance');assert.deepEqual(result.state.writes,['A']);assert.deepEqual(result.output,['完整','finish']);
    }
    for(const message of ['quota exceeded for project','organization balance is insufficient','subscription quota exhausted','billing budget exceeded']){
      const item=fault(429,'API error (429): '+JSON.stringify({code:'insufficient_quota',message}));const result=await go([item]);assert.equal(result.path,'AA',message);assert.equal(result.error,undefined);assert.deepEqual(result.waits,[30000]);assert.deepEqual(result.state.records(),[]);assert.deepEqual(result.state.writes,[]);
    }
    for(const automatic of [true,false]){
      const state=ledger(automatic),response=fault(429,'API error (429): '+JSON.stringify({code:'insufficient_quota',message:'Insufficient account balance',type:'insufficient_quota'}));
      const result=await go([response],{state});assert.equal(result.path,'AB');assert.equal(result.error,undefined);assert.equal(result.waits.length,0,'key-specific balance rotates without an unnecessary wait');assert.equal(result.state.records()[0].reason,'balance');assert.equal(result.state.records()[0].status,429);
      assert.deepEqual(result.state.writes,automatic?['A']:[]);assert.equal(result.state.disabled.has('A'),automatic);
      console.log('BALANCE',agent?'Agent':'Chat','automatic',automatic,'path',result.path,'marker',result.state.records()[0].reason);
    }
    const keyBalanceState=ledger();
    const keyBalance=await go([fault(429,'insufficient_quota')],{state:keyBalanceState});
    assert.equal(keyBalance.path,'AA');assert.equal(keyBalance.error,undefined);assert.deepEqual(keyBalance.output,['完整','finish']);assert.deepEqual(keyBalanceState.records(),[]);assert.deepEqual(keyBalanceState.writes,[]);assert.deepEqual(keyBalance.waits,[30000]);
    for(const issue of [new Error('Insufficient account balance'),new Error('account balance is insufficient'),new Error('quota exceeded for account'),fault(503,'account quota exceeded')]){
      const hold=await go([issue]);assert.equal(hold.path,'AA');assert.deepEqual(hold.waits,[30000]);assert.equal(hold.error,undefined);assert.deepEqual(hold.state.writes,[]);
    }
    for(const [issue,delay] of [[new Error('Rate limit exceeded, please retry in 11 seconds'),11000],[fault(429,'Too Many Requests, retry after 35'),35000],[new Error('API error (429): {"error":{"code":"rate_limit_exceeded","retry_after":15}}'),15000],[fault(429,'Please try again in 1 minute 30 seconds'),90000],[fault(429,'请在 1 分 30 秒后重试'),90000],[fault(503,'upstream busy',{data:{error:{retryAfterMs:12345}}}),12345],[fault(429,'rate limit',{responseHeaders:{'X-Rate-Limit-Reset-Requests':'1m 12s'}}),72000]]){
      const r=await go([issue]);assert.deepEqual(r.waits,[delay],issue.message);assert.equal(r.waitSamples[0].cherry.history[0].kind,'cooldown');assert.equal(r.path.length,2);assert.equal(r.error,undefined);
    }
    for(const incomplete of [[finish()],[delta('  '),finish()],[{type:'stream-start'},{type:'text-start',id:'t'},delta(''),{type:'text-end',id:'t'},finish()]]){
      const recovered=await go([incomplete]);assert.equal(recovered.path,'AA');assert.equal(recovered.waitSamples[0].cherry.history[0].why,'empty');assert.deepEqual(recovered.output,['完整','finish']);
      const disabled=await go([incomplete],{empty:false});assert.equal(disabled.path,'A');assert(!disabled.error);
    }
    for(const idle of [1,3,5,10,0,999,'3',null]){
      const ms=60000*([1,3,5,10].includes(idle)?idle:5);
      const fakeClock=make('const setTimeout=(fn,ms)=>{if(ms===55)return globalThis.setTimeout(fn,2);if(ms!=='+ms+')throw Error("Unexpected idle interval "+ms);return globalThis.setTimeout(fn,9)};'+updated);
      const stuck=await go(['silent'],{idle,runtime:fakeClock});assert.equal(stuck.path,'AA');assert.equal(stuck.waitSamples[0].cherry.history[0].why,'timeout');assert.deepEqual(stuck.output,['完整','finish']);
      const blocked=await go(['gen-stall'],{idle,runtime:fakeClock,generate:true});assert.equal(blocked.path,'AA');assert.deepEqual(blocked.output,['完整']);
    }
    const generated=(steps,options)=>go(steps,{...options,generate:true});
    for(const status of ['error','stop']){
      const res=await generated([{content:[],finishReason:{unified:status}}]);assert.equal(res.path,'AA');assert.deepEqual(res.output,['完整']);assert.deepEqual(res.inputs[0],res.inputs[1]);
    }
    const disabledGen=await generated([{content:[],finishReason:{unified:'stop'}}],{empty:false});assert.equal(disabledGen.path,'A');
    const timeout=await generated(['gen-stall'],{runtime:clock});assert.equal(timeout.path,'AA');assert.equal(timeout.error,undefined);
    const stop=await generated(['gen-cancel']);assert.equal(stop.path,'A');assert(stop.error);
    const nonstreamFail=await generated([{content:[],finishReason:{unified:'error'},error:fault(429,'slow down',{responseHeaders:{'Retry-After':'15'}})}]);assert.deepEqual(nonstreamFail.waits,[15000]);
    const refusal=await generated([{content:[],finishReason:{unified:'content-filter'}}]);assert.equal(refusal.path,'A');
    const tokenLimit=await generated([{content:[{type:'text',text:'partial'}],finishReason:{unified:'length'}}]);assert.equal(tokenLimit.path,'A');assert.deepEqual(tokenLimit.output,['partial']);
    const remoteLoss=await generated(['gen-stall'],{runtime:clock,tools:[{type:'provider',name:'remote'}]});assert.equal(remoteLoss.path,'A');assert.equal(remoteLoss.error?.name,'CherryNonRetryableStreamError');
    const remoteAction=await generated([{content:[{...call,providerExecuted:true}],finishReason:{unified:'error'}}]);assert.equal(remoteAction.path,'A');assert.equal(remoteAction.error?.name,'CherryNonRetryableStreamError');assert.deepEqual(remoteAction.calls,[]);
    const duplicates=await generated([{content:[call,call],finishReason:{unified:'tool-calls'}}]);assert.equal(duplicates.path,'A');assert.deepEqual(duplicates.calls,[call.toolCallId]);
    cases.push(agent?'Agent':'Chat');
  }
  for(const missing of [true,false]){
    const t=await audit(new Error('API error (429): {"error":{"code":"rate_limit_exceeded","retry_after":15}}'),[],{fast:true,missing});assert.equal(t.delay,15000);
    const stopped=await audit(new Error('API error (503): upstream says do not retry'),[],{fast:true,missing});assert.equal(stopped.status,'terminal');
  }
  console.log('3.5.1',cases.join('+'),'partial tool streams, duplicate calls, raw failures, cancellation, refusals, billing and cooldown evidence PASS');
  console.log('66 selected-key insufficient_quota failures: one serial attempt per Key, visible failure flags and automatic pause PASS');
}
