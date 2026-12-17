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
    if(k!=null){if(!keep)deadlines.delete(ref(p,k));pending.delete(ref(p,k));lastSuccess.delete(ref(p,k));lastFailure.delete(ref(p,k))}
    else for(const tag of new Set([...pending.keys(),...lastSuccess.keys(),...lastFailure.keys()]))if(JSON.parse(tag)[0]===p){pending.delete(tag);lastSuccess.delete(tag);lastFailure.delete(tag)}
    if(keep) return;
    try {
      const old=rows(),next=old.filter(x=>x?.p!==p || (k!=null&&x.k!==k));
      if(next.length!==old.length) write(next);
    }catch{}
  }
  // Keep the last failure on re-enable and after real recovery. Neither state is
  // an active fault or a reason for automatic/bulk removal.
  function markHistory(p,k,field){
    try{
      const old=rows();let changed=false;
      const next=old.map(x=>{
        if(!x||x.p!==p||x.k!==k||x.historical===true&&x[field])return x;
        changed=true;return {...x,historical:true,[field]:Date.now()};
      });
      if(changed)write(next);
    }catch{}
  }
  function reenable(p,k){clear(p,k,true);markHistory(p,k,'reenabledAt')}
  function replaced(p,changes){
    for(const [id,action] of changes){
      if(action==='reenable')reenable(p,id);
      else clear(p,id,action==='disable');
    }
  }
  function fail(receipt,reason,status) {
    const r=receipts.get(receipt);
    if(!r || !['balance','invalid','blocked'].includes(reason))return;
    const {p,k,tag,epoch,all}=r;
    if(r.seen||r.order<(lastFailure.get(tag)??0)||epoch!==epochs.get(tag)||all!==epochs.get(ref(p,null))||r.order<=(lastSuccess.get(tag)??0))return;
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
      const next=old.filter(x=>x?.p!==p||x.k!==k);
      const at=Math.max(Date.now(),...old.filter(x=>x?.p===p&&x.k===k&&Number.isFinite(x.at)).map(x=>x.at+1));
      next.push({p,k,reason,status:Number.isInteger(status)?status:0,at});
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
    markHistory(p,k,'recoveredAt');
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
  // Process-local deadlines. Keys are internal IDs only. A shared limit is not
  // cleared by a new conversation, credential selection, or cancellation.
  const deadlines=new Map();
  function defer(provider,receipt,until,status,keyOnly){
    const r=receipts.get(receipt),p=r?.p||provider;
    if(!p||!Number.isFinite(until)||until<=Date.now())return;
    if(keyOnly&&r&&!current(receipt))return;
    const id=keyOnly&&r?r.tag:ref(p,null);
    if(deadlines.size>=64){const now=Date.now();for(const [k,v] of deadlines)if(v.until<=now)deadlines.delete(k)}
    if((deadlines.get(id)?.until??0)<until)deadlines.set(id,{until,status});
  }
  function deadline(provider,id){
    if(!provider||!id)return 0;
    const key=ref(provider,id),row=deadlines.get(key);
    if(!row)return 0;
    if(row.until<=Date.now()){deadlines.delete(key);return 0}
    return row.until;
  }
  function cooldown(provider,receipt){
    const r=receipts.get(receipt),p=r?.p||provider;
    if(!p)return;
    const now=Date.now();let next;
    for(const id of [ref(p,null),r?.tag]){
      if(!id)continue;
      const row=deadlines.get(id);
      if(!row)continue;
      if(row.until<=now)deadlines.delete(id);
      else if(!next||next.until<row.until)next=row;
    }
    return next;
  }
  return {bind,fail,clear,reenable,replaced,ticket,current,success,step,defer,cooldown,deadline};
}
function changeService(code,once){
  code=require('./key-batch.cjs').changeKeyService(code,once);
  const replaceStart=code.indexOf('replaceApiKeys(providerId, apiKeys) {');
  const replaceEnd=code.indexOf('updateApiKey(providerId, keyId, updates) {',replaceStart);
  if(replaceStart<0||replaceEnd<0)throw Error('密钥更新事务不兼容');
  const fragment=code.slice(replaceStart,replaceEnd);
  let replacement=once(fragment,'replaceApiKeys(providerId, apiKeys) {','replaceApiKeys(providerId, apiKeys) {\nconst cherryChanges=[];');
  replacement=once(replacement,'tx.select(providerAvailabilityColumns)','tx.select()');
  const normalized='const normalizedApiKeys = normalizeApiKeyEntries(apiKeys);';
  replacement=once(replacement,normalized,normalized+`
    const next=new Map(normalizedApiKeys.map(item=>[item.id,item]));
    for(const prev of current.apiKeys??[]){
      const item=next.get(prev.id);
      if(!item||item.key!==prev.key)cherryChanges.push([prev.id,'remove']);
      else if(item.isEnabled!==prev.isEnabled)cherryChanges.push([prev.id,item.isEnabled?'reenable':'disable']);
    }`);
  code=once(code,fragment,replacement);
  const single=code.indexOf('updateApiKey(providerId, keyId, updates) {');
  const end=code.indexOf('deleteApiKey(providerId, keyId)',single);
  if(single<0||end<0)throw Error('密钥更新入口不兼容');
  let body=code.slice(single,end);
  body=once(body,'updateApiKey(providerId, keyId, updates) {','updateApiKey(providerId, keyId, updates) {\nlet cherryKeyReplaced=false,cherryToggle=false;');
  body=once(body,'const nextKeyValue = updates.key?.trim();','const nextKeyValue = updates.key?.trim();\ncherryToggle=updates.isEnabled!==undefined&&updates.isEnabled!==existingKeys[keyIndex].isEnabled;cherryKeyReplaced=updates.key!==undefined&&nextKeyValue!==existingKeys[keyIndex].key;');
  code=once(code,code.slice(single,end),body);
  const init='var providerService = new ProviderService();';
  code=once(code,init,init+'\n'+createLocalHealth.toString()+'\nproviderService.cherryHealth = createLocalHealth(providerService,()=>require_Application.application.get("PreferenceService"));');
  for(const [label,action] of [
    ['Updated API key','if(cherryKeyReplaced) this.cherryHealth?.clear(providerId,keyId); else if(cherryToggle&&updates.isEnabled===true) this.cherryHealth?.reenable(providerId,keyId); else if(cherryToggle&&updates.isEnabled===false) this.cherryHealth?.clear(providerId,keyId,true);'],
    ['Deleted API key from provider','this.cherryHealth?.clear(providerId,keyId);'],
    ['Replaced provider API keys','this.cherryHealth?.replaced(providerId,cherryChanges);']
  ]){
    const hits=code.split('\n').map(s=>s.trim()).filter(s=>s.startsWith('logger$') && s.endsWith('.info("'+label+'", {'));
    if(hits?.length!==1)throw Error('服务商维护方法不兼容：'+label);
    code=once(code,hits[0],action+'\n\t\t'+hits[0]);
  }
  return code;
}
function changeCaller(code,once){
  code=require('./key-batch.cjs').changeKeyHandlers(code,once);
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
    '}), !!reportTransportFailure, request.apiKeyOverride === void 0 ? credentialReceipt : undefined, () => ({cherryProvider:provider.id,primaryReplayRouteId,cherryEndpoint:require_streamManager.getReplayEndpoint(endpointType,sdkConfig),cherrySelected:endpointType,apiKeyFallbacks: '+factory+', onFallbackActivated: fallback => {activeRepairToolCall=fallback.repairToolCall ?? options.repairToolCall}, onPrimaryActivated: ()=>{activeRepairToolCall=options.repairToolCall}})) : void 0;');
  const generatedStart=code.lastIndexOf('const apiKeyFallbacks = require_streamManager.buildApiKeyFallbackModels({');
  const generatedEnd=code.indexOf('const { retryPolicy, requestRepairRetries }',generatedStart);
  const generateFactory=code.slice(generatedStart,generatedEnd).trim().replace('const apiKeyFallbacks = ','').replace(/;$/,'');
  if(generatedStart<=start||generatedEnd<=generatedStart||generateFactory.length>900||!generateFactory.includes('primaryCredentialReceipt: credentialReceipt'))throw Error('生成请求备用密钥入口不匹配');
  code=once(code,'? createCallerRetryWrap(request) : void 0;',
    '? createCallerRetryWrap(request, undefined, false, request.apiKeyOverride === void 0 ? credentialReceipt : undefined, () => ({cherryProvider:provider.id,primaryReplayRouteId,cherryEndpoint:require_streamManager.getReplayEndpoint(endpointType,sdkConfig),cherrySelected:endpointType,apiKeyFallbacks: '+generateFactory+',onFallbackActivated:fallback=>{activeRepairToolCall=fallback.repairToolCall??options.repairToolCall},onPrimaryActivated:()=>{activeRepairToolCall=options.repairToolCall}})) : void 0;');
  const anchor='apiKeyFallbacks,\n\t\t\t\tretryPolicy,';
  if(code.split(anchor).length!==3)throw Error('聊天模型的重试参数已变动');
  return code.replaceAll(anchor,anchor+'\n\t\t\t\tcherryProvider:provider.id,cherryEndpoint:require_streamManager.getReplayEndpoint(endpointType,sdkConfig),cherrySelected:endpointType,\n\t\t\t\tcherryReceipt: request.apiKeyOverride === void 0 ? credentialReceipt : undefined,');
}
module.exports={createLocalHealth,changeService,changeCaller};
