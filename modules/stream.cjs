'use strict';
function cherrySignal(error,provider,native,limit){
  const cfg=readRetryPolicy();
  if(limit===0||cherryLockedFailure(error))return {mode:'stop'};
  const details=cherryFailure(error),e=details.error;
  const decision=cherryDecision(e,details,cfg.localLoop?cfg.localCodes:[],cfg.localLoop?cfg.localRules:[],provider);
  if(['policy','abort','stop','terminal','path','tool-route'].includes(decision)||cherryKeyVerdict(details))return {mode:'stop'};
  if(!cfg.enabled)return {mode:'stop'};
  if(!cfg.localLoop){
    if(decision==='shared-quota'||!native)return {mode:'stop'};
    const floor=cherryRetryTiming(e,details.facts,Date.now()).floor;
    return {mode:'limited',native,ms:floor,limit:Math.min(cfg.maxAttempts,limit??cfg.maxAttempts)};
  }
  if(cherryShouldRetry(decision)||native==='interrupted'||native==='network-unavailable'){
    const timing=cherryRetryTiming(e,details.facts,Date.now());
    const fast=decision!=='shared-quota'&&cherryFastMode(details.facts,cfg);
    if(timing.floor>2147483647)return {mode:'stop'};
    return {mode:'retry',ms:Math.max(decision==='shared-quota'?30000:fast?0:3000,timing.floor),fast,limited:details.facts.status===429};
  }
  return {mode:'stop'};
}
function cherryResume(failure,message,state){
  if(failure?.mode==='stop'||cherryLockedFailure(message?.errorMessage))return;
  if(message?.stopReason!=='error'||!Array.isArray(message.content))return;
  if(message.content.some(item=>!['text','thinking','reasoning','redactedThinking'].includes(item?.type)))return;
  const cfg=readRetryPolicy();
  if(!cfg.enabled)return;
  if(failure?.mode==='limited'||typeof failure==='string'){
    const native=typeof failure==='string'?failure:failure.native;
    const max=Math.min(failure?.limit??cfg.maxAttempts,cfg.maxAttempts);
    if(state.attempt>max||(state.retryStreak??0)>=max)return;
    const e={message:message.errorMessage||''},f=cherryFailure(e);
    if(!cherryShouldRetry(cherryDecision(e,f,[],[],'')))return;
    const plan=planModelTransportRetry(native,state),floor=Math.max(failure?.ms??0,cherryRetryTiming(e,f.facts,Date.now()).floor);
    if(plan&&floor<=2147483647)return {...plan,delayMs:Math.max(plan.delayMs,floor)};
    return;
  }
  if(!cfg.localLoop||(!cfg.localAtomic&&message.content.length))return;
  if(failure?.mode!=='retry'){
    // When even the provider identity was lost, only trust explicit gateway envelopes and transport errors.
    const e={message:message.errorMessage||''};
    const decision=cherryDecision(e,cherryFailure(e),cfg.localCodes,cfg.localRules,'');
    if(!cherryShouldRetry(decision))return;
    if(decision!=='transport'&&!cherryFacts(e).status&&!cherryBusy(cherryFacts(e))&&!/response-stream|stream (?:failed|error|closed)|gateway|connection (?:lost|terminated)|model error/i.test(e.message))return;
    if(cfg.localRules?.some?.(r=>r?.p&&r?.a==='stop'&&r.enabled!==false&&cherryTextRule([r],r.p,cherryFacts(e).status,cherryFacts(e).text)==='stop'))return;
  }
  const streak=(state.retryStreak??0)+1;
  const fallback={message:message.errorMessage||''};
  const facts=failure?undefined:cherryFacts(fallback);
  const floor=failure?.ms??Math.max(cherrySharedQuota(facts)?30000:0,cherryRetryTiming(fallback,facts,Date.now()).floor);
  if(floor>2147483647)return;
  const fast=failure?.fast===true||(!failure&&cherryFastMode(facts,cfg));
  const pause=fast?cherryFastDelay(streak,cfg.backoffEnabled,failure?.limited===true||facts?.status===429):cfg.backoffEnabled?Math.min(60000,3000*2**Math.min(5,streak)):3000;
  return {delayMs:Math.max(pause,floor),nextAttempt:state.attempt,retryStreak:streak,visibleAttempt:state.attempt+streak};
}
module.exports={cherrySignal,cherryResume};
