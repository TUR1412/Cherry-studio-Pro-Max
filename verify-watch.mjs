'use strict';
import assert from 'node:assert/strict';
import atomic from './modules/atomic.cjs';
const {cherryWatchStep}=atomic;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function once(timeout,make,signal){const params={prompt:[],abortSignal:signal};return cherryWatchStep(()=>make(params),params,timeout)}
await (async()=>{
 let cancelled=0;
 await assert.rejects(once(20,async()=>new Promise(()=>{})),e=>e.name==='TimeoutError');
 const stalled=()=>new ReadableStream({cancel(){cancelled++}});
 await assert.rejects(once(20,async()=>({stream:stalled()})),e=>e.name==='TimeoutError');
 await wait(2);assert(cancelled>0);
 const xhr=new AbortController();const cancelTask=once(200,async()=>({stream:stalled()}),xhr.signal);setTimeout(()=>xhr.abort(Object.assign(new Error('User stopped'),{name:'AbortError'})),10);
 await assert.rejects(cancelTask,e=>e.name==='AbortError');
 // Meaningful model data resets the timer; liveness-only pings do not.
 const progressed=await once(120,async({signal})=>({stream:new ReadableStream({async start(c){
   await wait(55);c.enqueue({type:'text-delta',delta:'one'});
   await wait(55);c.enqueue({type:'text-delta',delta:'two'});
   await wait(55);c.enqueue({type:'finish',finishReason:{unified:'stop'}});c.close();
 },cancel(){}})}));
 const got=[];for await(const p of progressed.stream)got.push(p.type);assert.deepEqual(got,['text-delta','text-delta','finish']);
 await assert.rejects(once(40,async()=>({stream:new ReadableStream({async start(c){for(let i=0;i<5;i++){await wait(10);c.enqueue({type:'ping'})}}})})),e=>e.name==='TimeoutError');
 let middlewareSignal;
 const parent=new AbortController();
 const passed=await once(80,async({abortSignal})=>{middlewareSignal=abortSignal;return {stream:new ReadableStream({start(c){c.enqueue({type:'text-delta',delta:'middleware'});c.enqueue({type:'finish',finishReason:{unified:'stop'}});c.close()}})}},parent.signal);
 assert(middlewareSignal&&middlewareSignal!==parent.signal);const passedParts=[];for await(const p of passed.stream)passedParts.push(p.type);assert.deepEqual(passedParts,['text-delta','finish']);
 console.log('No-header timeout, 5-minute-equivalent idle timeout, cancel, progress-reset, heartbeat-only timeout, middleware signal preservation PASS');
})();

{
  for(const item of [{type:'text-delta',delta:''},{type:'reasoning-delta',delta:'  '},{type:'stream-start'},{type:'response-metadata'},{type:'ping'}]){
    let running,cleared=false;
    const src=new ReadableStream({start(c){running=setInterval(()=>c.enqueue(item),8)},cancel(){clearInterval(running);cleared=true}});
    const bail=setTimeout(()=>clearInterval(running),200);
    try{await assert.rejects(once(40,async()=>({stream:src})),e=>e.name==='TimeoutError');assert(cleared)}finally{clearInterval(running);clearTimeout(bail)}
  }
  console.log('Empty text, blank reasoning, repeated stream-start, metadata and ping do not renew idle timer PASS');
}
