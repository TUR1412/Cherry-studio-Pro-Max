import assert from 'node:assert/strict';
// Run with self-test.mjs, which splices the generated code into the stock SDK.
export async function verify351({scenario,ledger,fault,audit,stream,newMain,delta,finish}){
  const chat='openai-chat-completions',responses='openai-responses';
  const routeText='mock-model requires Responses for tool calls; this account only supports Chat Completions';
  const capability=(props={})=>fault(400,'invalid_request',{data:{type:'response.failed',response:{error:{message:routeText,code:'invalid_request'}}},...props});
  const limited=(sec,scope='api-key')=>fault(429,'rate_limit_exceeded',{responseHeaders:{'Retry-After':String(sec),'X-RateLimit-Scope':scope}});
  const busy=()=>fault(503,'service busy'),rot=()=>fault(429,'rate_limit_exceeded');
  const reject=()=>fault(503,'service busy',{responseHeaders:{'X-Should-Retry':'false'}});
  const balance=()=>fault(429,'Insufficient account balance',{data:{error:{code:'insufficient_quota'}}});
  const shared=()=>fault(429,'Insufficient quota for project',{data:{error:{scope:'project',code:'insufficient_quota'}}});
  const wrapped=fault(503,'gateway',{responseHeaders:{'X-RateLimit-Reset':'60'},data:{error:{statusCode:429}}});
  for(const agent of [false,true]){
    const run=(steps,rest)=>scenario(agent,steps,{keys:'ABC',fast:true,...rest});
    for(const generate of [false,true]){
      const go=(seq,options)=>run(seq,{generate,...options});
      for(const [issue,key,path] of [[busy(),'A','AB'],[rot(),'B','AC'],[rot(),'A','AB']]){
        const r=await go([issue],{action:(n,s)=>s.health.clear('relay',key)});
        assert.equal(r.path,path);assert.equal(r.error,undefined);assert.deepEqual(r.state.writes,[]);
        assert.deepEqual(r.inputs[1],r.inputs[0]);assert.equal(r.output[0],'完整');
        if(path==='AC'||issue.statusCode===503)assert.equal(r.events.at(-2).cherry.history.at(-1).why,'key-changed');
      }
      for(const skip of ['clear','reenable','automatic']){
        const r=await go([rot()],{action:(n,s)=>{if(skip==='automatic')s.health.fail(s.receipt('B'),'balance',429);else s.health[skip]('relay','B')}});
        assert.equal(r.path,'AC');assert.deepEqual(r.state.writes,skip==='automatic'?['B']:[]);
      }
      const none=await go([busy()],{action:(n,s)=>s.health.clear('relay',null,true)});
      assert.equal(none.path,'A');assert.match(none.error.message,/Cherry:stop/);
      const single=await go([busy()],{keys:'A',action:(n,s)=>s.health.clear('relay','A')});assert.equal(single.path,'A');assert(single.error);
      const cancel=await go([rot()],{action:(n,s,ac)=>{s.health.clear('relay','B');ac.abort()}});assert.equal(cancel.path,'A');assert(cancel.error);
      for(const e of [new Error('API error (500): [Cherry:stop] 密钥设置已变化，请重新发送'),fault(503,'[Cherry:stop] 当前密钥已更改或停用'),reject(),fault(503,'user cancelled by user'),fault(503,'content_filter'),Object.assign(new Error('canceled'),{name:'AbortError'})]){
        const denied=await go([e]);assert.equal(denied.path,'A',e.message);assert(denied.error);assert.deepEqual(denied.state.writes,[]);
      }
      for(const e of [fault(503,'upstream request was aborted, please try again'),fault(503,'gateway',{cause:new DOMException('aborted','AbortError')})]){
        const r=await go([e]);assert.equal(r.path,'AA');assert(r.waits[0]>=800&&r.waits[0]<=1200);
      }
      const t=await go([wrapped]);assert.deepEqual(t.waits,[60000]);assert.equal(t.events[0].cherry.history[0].why,'limited');
      for(const keys of ['ABC','A']){
        const r=await go([shared(),shared()],{keys,independent:true,mode429:'race'});assert.equal(r.path,'AAA');assert.deepEqual(r.waits,[30000,30000]);assert.deepEqual(r.state.records(),[]);assert.equal(r.events[0].cherry.history[0].why,'shared-quota');
        const scoped=await go([limited(7,'account')],{keys,independent:true,mode429:'race'});assert.equal(scoped.path,'AA');assert.deepEqual(scoped.waits,[7000]);assert.deepEqual(scoped.state.records(),[]);
        const floor=await go([fault(429,'insufficient_quota',{responseHeaders:{'Retry-After':'75'}})],{keys});assert.equal(floor.path,'AA');assert.deepEqual(floor.waits,[75000]);
        const aborted=await go([shared()],{keys,waitAbort:true});assert.equal(aborted.path,'A');assert(aborted.error);
      }
      const unsupported=await go([capability(),capability()],{endpoint:responses,primaryRoute:'r1'});assert.equal(unsupported.path,'ABC');assert.deepEqual(unsupported.state.records(),[]);assert.equal(unsupported.events[0].cherry.history[0].why,'tool-route');assert.equal(unsupported.events[0].cherry.history[0].wire,'responses-config');
      const actual=await go([capability({url:'https://synthetic.invalid/v1/responses?x=test-never-store'})],{endpoint:responses,primaryRoute:'r1',resolve:id=>id==='B'?{cherryRoute:'r2'}:{}});
      assert.equal(actual.path,'AC');assert.equal(actual.events[0].cherry.history[0].wire,'responses');assert.doesNotMatch(JSON.stringify(actual.events),/synthetic|never-store|mock-model/);
      for(const [e,o] of [[capability({url:'https://example.invalid/v1/chat/completions'}),{endpoint:responses}],[capability(),{endpoint:chat}],[capability(),{primaryRoute:'r1',route:'r1',endpoint:responses}],[fault(400,routeText),{}],[capability(),{endpoint:responses,keys:'A'}],[capability(),{endpoint:responses,resolve:()=>({cherryEndpoint:chat})}]]){
        const mis=await go([e],o);assert.equal(mis.path,'A');assert.match(mis.error.message,/Responses/);assert.deepEqual(mis.state.records(),[]);
      }
      const out=await go([capability(),capability(),capability()],{endpoint:responses});assert.equal(out.path,'ABC');assert.match(out.error.message,/Responses/);assert.deepEqual(out.state.writes,[]);
    }
    const tools=[{type:'function',name:'demo',inputSchema:{type:'object'}}];
    const raw={type:'raw',rawValue:{type:'response.failed',response:{error:{code:'invalid_request',message:routeText}}}};
    const rr=await run([[delta('draft'),raw,finish()]],{tools,endpoint:responses});assert.equal(rr.path,'AB');assert.deepEqual(rr.output,['完整','finish']);
    const block=await run([[{type:'tool-approval-request'},raw,finish()]],{tools,endpoint:responses});assert.equal(block.path,'A');assert(block.error);
    const capped=await run([fault(429,'usage',{data:{error:{code:'organization_usage_limit_exceeded'}}})]);assert.equal(capped.path,'AA');assert.deepEqual(capped.waits,[30000]);assert.deepEqual(capped.state.writes,[]);
    const state=ledger(),timeline={now:1777000000000};
    const model=fault(404,'model_not_found',{responseHeaders:{'Retry-After':'18'}});
    await run([model],{state,timeline,waitAbort:true});timeline.now+=4000;
    const sent=await run([],{state,timeline});assert.deepEqual(sent.waits,[14000]);assert.equal(sent.path,'A');
    const fenced=await run([fault(429,'Insufficient account balance',{responseHeaders:{'Retry-After':'18'}})]);assert.equal(fenced.path,'AB');assert.deepEqual(fenced.waits,[18000]);
    for(const mode429 of ['race','safe']){
      const st=ledger(),now=Date.now();st.health.defer('relay',st.receipt('B'),now+30000,429,true);
      const r=await run([limited(8)],{timeline:{now},state:st,mode429,independent:true});assert.equal(r.path,'AC');assert(r.waits[0]<4000&&r.waits[0]>=800);
    }
    const late=ledger();const old=late.receipt('A');late.health.clear('relay','A');late.health.defer('relay',old,Date.now()+30000,429,true);assert.equal(late.health.cooldown('relay',late.receipt('B')),undefined);
    for(const issue of [fault(401,'unauthorized'),busy(),rot(),balance()]){
      const stopped=await run([issue],{enabled:false,requestLimit:3});assert.equal(stopped.path,'A');assert(stopped.error);assert.deepEqual(stopped.waits,[]);
      const finite=await run([issue,issue,issue],{mode429:'race',independent:true,continuous:false,requestLimit:1});assert.equal(finite.path,'AB');assert(finite.error);assert.deepEqual(finite.waits,[401,429].includes(issue.statusCode)&&issue.message!=='rate_limit_exceeded'?[]:[3000]);
    }
    const hidden=await run([rot(),rot(),rot()],{continuous:false,n:1,fast:true,mode429:'race',independent:true});assert.equal(hidden.path,'AB');assert.deepEqual(hidden.waits,[3000]);assert(hidden.error);
    const wrongKey=await run([rot()],{resolve:(id,state)=>id==='B'?{cherryReceipt:state.receipt('C')}:undefined});assert.equal(wrongKey.path,'AC');
    const rejectInit=async o=>run([rot()],{resolve:id=>{if(id==='B')throw o}});
    const recover=await rejectInit(busy());assert.equal(recover.path,'AC');
    for(const e of [reject(),fault(403,'permission denied'),new DOMException('aborted','AbortError'),new Error('[Cherry:stop] refused')]){const r=await rejectInit(e);assert.equal(r.path,'A');assert(r.error)}
    console.log('3.5.1',agent?'Agent':'Chat','pre-send revocation, same-route protocol, cancellation, cooldown selection, finite limits, resolver guards PASS');
  }
  for(const active of [true,false]){
    const stop=await audit(fault(503,'connection reset by peer',{responseHeaders:{'x-should-retry':'false'}}),[],{active});assert.equal(stop.status,'terminal');
  }
  for(const missing of [false,true]){
    const res=await audit(new Error('API error (429): {"error":{"code":"insufficient_quota","scope":"project"}}'),[],{fast:true,missing,retryStreak:3});assert.equal(res.status,'sleeping');assert.equal(res.delay,30000);
  }
  const native=Object.assign(new Error('connection reset by peer'),{code:'ECONNRESET',responseHeaders:{'Retry-After':'18'}});
  assert.equal((await audit(native,[],{active:false,attempt:1,retryStreak:0})).delay,18000);
  const offline=Object.assign(new Error('offline'),{code:'ENETDOWN'});
  assert.equal((await audit(offline,[],{active:false,attempt:1,retryStreak:3})).status,'terminal');
  assert.equal((await audit(wrapped)).delay,60000);
  assert.equal((await audit(capability())).status,'terminal');
  assert.equal((await audit(new Error('API error (500): [Cherry:stop] 密钥设置已变化，请重新发送'))).status,'terminal');
  console.log('3.5.1 Pi shared hold, nested rate, native deny and provider route guard PASS');
}
