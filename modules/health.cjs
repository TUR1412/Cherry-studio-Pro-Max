'use strict';
// Keep diagnostics independent of raw provider messages, labels and key values.
function createLocalHealth(service, preferences) {
  const records='chat.retry.local_health_v2', automatic='chat.retry.local_auto_pause_v2';
  const receipts=new WeakMap(), epochs=new Map();
  // Independent requests, never nested error handlers or proactive key probes.
  const pending=new Map(), lastSuccess=new Map(), lastFailure=new Map();
  let sequence=0;
  const ref=(p,k)=>JSON.stringify([p,k]);
  function rows(){const value=preferences().get(records);return Array.isArray(value)?value:[]}
  function write(list){
    const result=preferences().set(records,list);
    result?.catch(()=>{});
  }
  function bind(p,receipt) {
    const k=receipt?.id;
    if(!p || !k || !['explicit','matched'].includes(receipt.attribution)) return;
    const tag=ref(p,k);
    if(!receipts.has(receipt))receipts.set(receipt,{p,k,tag,epoch:epochs.get(tag),all:epochs.get(ref(p,null)),order:++sequence,seen:false});
  }
  function clear(p,k,keep=false) {
    epochs.set(ref(p,k??null),{});
    if(k!=null){pending.delete(ref(p,k));lastSuccess.delete(ref(p,k));lastFailure.delete(ref(p,k))}
    else for(const tag of new Set([...pending.keys(),...lastSuccess.keys(),...lastFailure.keys()]))if(JSON.parse(tag)[0]===p){pending.delete(tag);lastSuccess.delete(tag);lastFailure.delete(tag)}
    if(keep) return;
    try {
      const old=rows(),next=old.filter(x=>x.p!==p || (k!=null&&x.k!==k));
      if(next.length!==old.length) write(next);
    }catch{}
  }
  function fail(receipt,reason,status) {
    const r=receipts.get(receipt);
    if(!r || !['balance','invalid','blocked'].includes(reason))return;
    const {p,k,tag,epoch,all}=r;
    if(r.seen||epoch!==epochs.get(tag)||all!==epochs.get(ref(p,null))||r.order<=(lastSuccess.get(tag)??0))return;
    r.seen=true;
    if(reason==='invalid'){
      const now=Date.now(), recent=(pending.get(tag)||[]).filter(x=>now-x.at<3600000);
      recent.push({order:r.order,at:now});
      if(recent.length<3){pending.set(tag,recent);return}
    }
    pending.delete(tag);
    lastFailure.set(tag,Math.max(lastFailure.get(tag)||0,r.order));
    try {
      const old=rows();
      const pause=preferences().get(automatic)===true;
      if(pause) {
        // Native service performs its own transaction and managed-provider checks.
        try{service.updateApiKey(p,k,{isEnabled:false})}catch{}
      }
      const next=old.filter(x=>x.p!==p||x.k!==k);
      next.push({p,k,reason,status:Number.isInteger(status)?status:0,at:Date.now()});
      write(next);
    }catch{}
  }
  function success(receipt){
    const info=receipts.get(receipt);
    if(!info || info.seen || !current(receipt))return;
    const {tag,p,k,order}=info;
    if((lastSuccess.get(tag)||0)>order)return;
    info.seen=true;
    lastSuccess.set(tag,order);
    const fresh=(pending.get(tag)||[]).filter(x=>x.order>order);
    if(fresh.length)pending.set(tag,fresh);else pending.delete(tag);
    if((lastFailure.get(tag)||0)>order)return;
    lastFailure.delete(tag);
    try{
      const old=rows(),next=old.filter(x=>x.p!==p||x.k!==k||x.reason!=='invalid');
      if(next.length!==old.length)write(next);
    }catch{}
  }
  function step(receipt){
    const info=receipts.get(receipt);
    if(!info || !current(receipt))return receipt;
    const call={};
    receipts.set(call,{...info,order:++sequence,seen:false});
    return call;
  }
  function ticket(p,k){
    const tag=ref(p,k),epoch=epochs.get(tag),all=epochs.get(ref(p,null));
    return ()=>epoch===epochs.get(tag)&&all===epochs.get(ref(p,null));
  }
  function current(receipt){
    const r=receipts.get(receipt);
    return !r || (epochs.get(r.tag)===r.epoch&&epochs.get(ref(r.p,null))===r.all);
  }
  return {bind,fail,clear,ticket,current,success,step};
}
function changeService(code,once){
  const init='var providerService = new ProviderService();';
  code=once(code,init,init+'\n'+createLocalHealth.toString()+'\nproviderService.cherryHealth = createLocalHealth(providerService,()=>require_Application.application.get("PreferenceService"));');
  for(const [label,action] of [
    ['Updated API key','if(updates.key !== undefined || updates.isEnabled !== undefined) this.cherryHealth?.clear(providerId,keyId,updates.isEnabled===false && updates.key===undefined);'],
    ['Deleted API key from provider','this.cherryHealth?.clear(providerId,keyId);'],
    ['Replaced provider API keys','this.cherryHealth?.clear(providerId,null,true);']
  ]){
    const hits=code.split('\n').map(s=>s.trim()).filter(s=>s.startsWith('logger$') && s.endsWith('.info("'+label+'", {'));
    if(hits?.length!==1)throw Error('服务商维护方法不兼容：'+label);
    code=once(code,hits[0],action+'\n\t\t'+hits[0]);
  }
  return code;
}
function changeCaller(code,once){
  code=once(code,'this.retryStatus = event.state === "retrying" ? event : void 0;', 'this.retryStatus = event.state === "settled" ? void 0 : event;');
  code=once(code,'retryActive = event.state === "retrying";', 'retryActive = event.state !== "settled";');
  code=once(code,'let transportFailure;','let transportFailure, cherrySource;');
  const selected='const current = target?.current ?? await resolveGatewayModelAddress(model.id, true);';
  code=once(code,selected,selected+'\ncherrySource=current.provider?.id;');
  code=once(code,'transportFailure = failure;', 'if (transportFailure?.mode !== "stop") transportFailure = failure;');
  const outcome='const result = await stream.result();';
  code=once(code,outcome,outcome+'\n'+[
    'if(!transportFailure && transportFailures && !options?.readOnlyFork && !options?.signal?.aborted && result.stopReason==="error") {',
    '  const wrapped = new Error(String(result.errorMessage || "").slice(0,8192));',
    '  transportFailure = require_streamManager.readRetryPolicy.cherrySignal(wrapped,current.provider?.id,undefined,3);',
    '}'
  ].join('\n'));
  code=once(code,'const reportTransportFailure = onFailure && ((error) => {','const reportTransportFailure = onFailure && ((error, actualProvider) => {');
  code=once(code,'const failure = require_streamManager.recoverableModelTransportFailure(error);',[
    'const originalFailure = require_streamManager.recoverableModelTransportFailure(error);',
    'let service=actualProvider || request.resolvedModel?.provider?.id;',
    'if(!service&&request.uniqueModelId){try{service=require_model.parseUniqueModelId(request.uniqueModelId).providerId}catch{}}',
    'const failure = require_streamManager.readRetryPolicy.cherrySignal(error,service,originalFailure,request.requestOptions?.maxRetries);'
  ].join('\n'));
  code=once(code,'reportTransportFailure(error);','reportTransportFailure(error,provider.id);');
  code=once(code,'require_streamManager.planModelTransportRetry(owner.transportFailures.get(message), state)',
    'require_streamManager.readRetryPolicy.cherryResume(owner.transportFailures.get(message),message,state)');
  code=once(code,'if (transportFailure && reason === "error") transportFailures?.set(error, transportFailure);',
    'if (!transportFailure && transportFailures && !options?.readOnlyFork && reason === "error" && /(?:stream|connection|network|api error|gateway|HTTP|ERR_)/i.test(error.errorMessage)) transportFailure = require_streamManager.readRetryPolicy.cherrySignal(cause, cherrySource, undefined, 3);\nif (transportFailure && reason === "error") transportFailures?.set(error, transportFailure);');
  const start=code.indexOf('const apiKeyFallbacks = require_streamManager.buildApiKeyFallbackModels({');
  const end=code.indexOf('const { retryPolicy, requestRepairRetries }',start);
  const factory=code.slice(start,end).trim().replace('const apiKeyFallbacks = ','').replace(/;$/,'');
  if(start<0||end<=start||factory.length>900||!factory.includes('request.usageContext?.recordInvocation'))throw Error('不兼容的 Key 轮询入口');
  code=once(code,'function createCallerRetryWrap(request, onRetryEvent, handlesTransportRetry) {',
    'function createCallerRetryWrap(request, onRetryEvent, handlesTransportRetry, cherryReceipt, cherryPool) {');
  code=once(code,'...policy,\n\t\tfallbacks: [],\n\t\tonRetryEvent,',
    '...policy,\n\t\tcherryReceipt,\n\t\t...(policy.retryPolicy.enabled && (policy.retryPolicy.localLoop || handlesTransportRetry) && cherryPool ? cherryPool() : {}),\n\t\tfallbacks: [],\n\t\tonRetryEvent,');
  code=once(code,'}), !!reportTransportFailure) : void 0;',
    '}), !!reportTransportFailure, request.apiKeyOverride === void 0 ? credentialReceipt : undefined, () => ({cherryProvider:provider.id,apiKeyFallbacks: '+factory+', onFallbackActivated: fallback => {activeRepairToolCall=fallback.repairToolCall ?? options.repairToolCall}, onPrimaryActivated: ()=>{activeRepairToolCall=options.repairToolCall}})) : void 0;');
  code=once(code,'? createCallerRetryWrap(request) : void 0;',
    '? createCallerRetryWrap(request, undefined, false, request.apiKeyOverride === void 0 ? credentialReceipt : undefined) : void 0;');
  const anchor='apiKeyFallbacks,\n\t\t\t\tretryPolicy,';
  if(code.split(anchor).length!==3)throw Error('聊天模型的重试参数已变动');
  return code.replaceAll(anchor,anchor+'\n\t\t\t\tcherryProvider:provider.id,\n\t\t\t\tcherryReceipt: request.apiKeyOverride === void 0 ? credentialReceipt : undefined,');
}
module.exports={createLocalHealth,changeService,changeCaller};
