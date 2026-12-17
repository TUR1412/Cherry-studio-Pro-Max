import assert from 'node:assert/strict';
// These fixtures cover distinct retry windows. Verify them separately.
export async function verifyRetry49({scenario,fault,ledger}){
  const keys=Array.from({length:66},(_,i)=>String.fromCharCode(65+i));
  for(const agent of [false,true]){
    for(const [first,fail] of [[2,5],[3,9],[65,10]]){
      const rand=Math.random,timeline={now:1731000000000};let result;
      try{Math.random=()=>0.75;result=await scenario(agent,Array(fail).fill(fault(503,'server is busy')),{keys,first,timeline,fast:true,backoff:false})}finally{Math.random=rand}
      assert.equal(result.error,undefined);assert.equal(result.path,'AAABBBCCCDDD'.slice(0,fail+1));
      assert.equal(result.events.length,2*fail+1);assert.equal(result.events.at(-1).state,'settled');
      for(let i=0;i<fail;i++){
        const planned=result.events[i*2],sent=result.events[i*2+1],row=planned.cherry.history.at(-1),active=sent.cherry.history.at(-1);
        assert.equal(row.n,i+1);assert.equal(row.total,66);assert.equal(row.http,503);assert.equal(row.kind,'race');assert.equal(row.why,'busy');
        assert.equal(row.keyNo,(first+Math.floor(i/3))%66+1);assert.equal(row.nextNo,(first+Math.floor((i+1)/3))%66+1);
        assert.equal(row.wait,i<3?1100:2200);assert.equal(row.wait,result.waits[i]);assert.equal(row.startedAt,undefined);
        assert.equal(active.startedAt,row.at+row.wait);assert.equal(sent.attempt,planned.attempt);assert.equal(active.n,row.n);
        assert.equal(sent.cherry.history.length,Math.min(i+1,6));assert.equal(planned.cherry.history.length,sent.cherry.history.length);
      }
      console.log('66-key fixture',agent?'Agent':'Chat','start',first+1,'requests',result.path,'last retry',fail,'wait',result.waits.at(-1));
    }
    const stop=await scenario(agent,[fault(503,'server busy')],{keys,fast:true,waitAbort:true});
    assert.equal(stop.path,'A');assert.equal(stop.events.length,2);assert.equal(stop.events[0].cherry.history[0].startedAt,undefined);assert.equal(stop.events[1].state,'settled');
    const state=ledger(),timeline={now:1731000000000};
    const opts={state,timeline,fast:true,keys,first:3};
    await scenario(agent,[fault(429,'rate_limit_exceeded',{responseHeaders:{'retry-after':'14'}})],{...opts,waitAbort:true});
    timeline.now+=5000;
    const next=await scenario(!agent,[fault(503,'service busy')],opts);
    assert.equal(next.path,'AA');assert.equal(next.waits[0],9000);assert.equal(next.events[0].cherry.history[0].n,0);assert.equal(next.events[1].cherry.history[0].n,0);
    assert.equal(next.events[2].cherry.history.at(-1).n,1);assert.equal(next.events[3].cherry.history.at(-1).n,1);assert.equal(next.events[4].state,'settled');
  }
  console.log('Planned vs started retry, 66→1, cancellation, preflight, snapshots, six-row history PASS');
}
