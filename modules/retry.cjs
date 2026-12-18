'use strict';
const match = require('./match.cjs');
const {cherryFacts}=match;
const streamPlan = require('./stream.cjs');

// Only examine error metadata. Never match against the outgoing request or headers.
function cherryFailure(cause) {
  return cherryBaseFailure(getTerminalModelError(cause));
}
function cherryBaseFailure(error) {
  const facts=cherryFacts(error),{text}=facts;
  const policy= /content[ _-]?(?:filter|policy|moderation|safety|blocked|violation)|safety[ _-]?(?:block|filter|policy|violation|system|check)|policy[ _-]?(?:violation|blocked|restriction)|responsible[ _-]?ai|output_blocked|prohibited_content|prompt[ _-]?(?:blocked|filter)|moderation_blocked|\b(?:safety|recitation|blocklist|guardrail|moderation)\b|(?:blocked|rejected|violates?).{0,60}(?:policy|policies|guidelines)|安全(?:策略|拦截|限制|审核|审查|检查|过滤|风控)|内容.{0,12}(?:违规|审核|政策|策略|安全|过滤|敏感|拦截)|触发.{0,10}(?:风控|审查)|上游.{0,12}拦截|敏感词|违反.{0,12}(?:规定|政策|策略)/i.test(text);
  const permanent= /(?:account|user|organization|project|workspace)[_ -]?(?:is[_ -]?)?(?:blocked|deactivated|suspended|disabled|banned)|(?:账号|账户|用户).{0,10}(?:禁用|封禁|冻结|欠费)|(?:balance|credits?)[_ -]?(?:exhausted|depleted)|credit balance is too low|insufficient[_ -]?(?:(?:account|project)[_ -]?)?(?:quota|balance|credit|funds)|quota[_ -]?exhausted|billing[_ -]?hard[_ -]?limit|context[_ -]length[_ -]exceeded|invalid[_ -]api[_ -]key|permission[_ -]denied|access[_ -]denied|do not have access|no access to|unauthorized|余额不足|额度不足|无权限|没有权限/.test(text);
  if(!policy&&facts.explicit===401&&!facts.untrustedCause&&!facts.relay&&!facts.quoted&&!facts.sharedBilling&&!facts.hardQuota)facts.accountState=cherryAuthEvidence(error);
  return {error,text,policy,permanent,facts};
}
function cherryKeyVerdict(failure) {
  const {error:err,policy}=failure;
  if(policy || !err || typeof err!=='object')return;
  const status=Number(err.statusCode??err.status);
  if(cherryBalanceFallback(failure.facts))return 'balance';
  if(!ai.APICallError.isInstance(err)&&!err.data?.error&&!err.error?.code&&!err.code)return;
  return cherryVerdictText(failure,status);
}
function cherryVerdictText({text,facts},status) {
  if(facts){
    if(facts.denied||facts.noRetry||facts.hardQuota||facts.untrustedCause||facts.sharedBilling||facts.quoted)return;
    text=facts.localText;
  }
  if(![400,401,402,403,429].includes(status))return;
  if(/(?:can (?:only )?afford|reduce (?:your )?(?:max|output)|max[_ ]tokens|token budget|本次请求|预扣费|减少.{0,8}token|当前请求需要|每分钟|每小时|每日|日限额|per (?:minute|hour|day)|try again in|reset at|rate[_ -]?limit[_ -]?exceeded)/i.test(text))return;
  // Unscoped billing errors are not evidence about the active key.
  if(/(?:account|user|project|organi[sz]ation|workspace)[_ -]?(?:is[_ -]?)?(?:banned|blocked|suspended|deactivated|disabled|balance|quota|limit|insufficient)|(?:账户|账号|用户|项目|组织).{0,12}(?:封禁|冻结|停用|禁用|余额|欠费|额度)/i.test(text))return;
  if(/(?:api[_ -]?key|token)[_ -]?(?:is[_ -]?)?(?:banned|blocked|suspended|deactivated|disabled)|(?:令牌|密钥|api ?key).{0,12}(?:封禁|冻结|已被禁用|被停用|已禁用)/i.test(text))return 'blocked';
  if(/invalid[_ -]?api[_ -]?key|incorrect api key|api[_ -]?key[_ -]?(?:is[_ -]?)?(?:invalid|expired|not[_ -]?found|revoked)|(?:无效的|已过期的)(?:密钥|令牌|api ?key)|(?:令牌|密钥|api ?key).{0,6}(?:无效|已过期|不存在|已撤销)/i.test(text))return 'invalid';
  if(/(?:api[_ -]?key|token|密钥|令牌)[_ :\u3000-]{0,3}(?:(?:remaining|可用|剩余)[_ -]?)?(?:balance|credits?|quota|余额|额度|配额)[_ -]?(?:is[_ -]?)?(?:exhausted|depleted|insufficient|empty|zero|(?:已|为|已被|已经)?(?:不足|用尽|耗尽|用完|零|0))|insufficient[_ -](?:api[_ -]?key|token)[_ -](?:balance|credits?|quota)/i.test(text))return 'balance';
}
function cherryTransient(cause,codes,rows,p) {
  const details=cherryFailure(cause);
  return cherryShouldRetry(cherryDecision(details.error,details,codes,rows,p));
}
// Duration parsing is shared by key failover, ordinary retries and Pi checkpoints.
const {cherryRetryTiming}=require('./timing.cjs');
// A locally branded, pre-dispatch condition. A gateway message (including a
// copied [Cherry:stop] string) must never be able to manufacture this event.
function cherryStale(slot){
  const err=cherryLocked('当前密钥已更改或停用，暂无可安全接续的备用密钥');
  cherryStale.slots??=new WeakMap();cherryStale.slots.set(err,slot);
  return err;
}
function cherryWireHint(error,configured){
  // Emit an enum only. Never keep a URL, request payload, headers or account ID.
  let path='';
  try{if(typeof error?.url==='string')path=new URL(error.url).pathname.replace(/\/+$/,'')}catch{}
  if(/\/chat\/completions$/i.test(path))return 'chat';
  if(/\/responses$/i.test(path))return 'responses';
  if(configured==='openai-chat-completions')return 'chat-config';
  if(configured==='openai-responses')return 'responses-config';
  if(error?.data?.type==='response.failed'||error?.type==='response.failed')return 'responses-event';
  return 'unknown';
}
function cherryRouteMessage(error,configured){
  const source=cherryWireHint(error,configured);
  const detail=({chat:'SDK 请求路径为 Chat Completions，请检查模型固定协议与请求地址',responses:'SDK 请求路径为 Responses，但服务商返回账户只支持 Chat，请核对工具权限或网关路由','chat-config':'客户端选中 Chat，未确认出站路径，请核对模型固定协议','responses-config':'客户端选中 Responses，未确认出站路径，请核对服务商工具能力','responses-event':'收到 Responses 错误事件，未确认出站路径'})[source]||'未确认本次请求的协议';
  return cherryLocked('工具调用需要 Responses。'+detail+'。没有可继续的兼容密钥，未停用任何密钥。');
}
function cherryRetryPlan(err,attempt,backoff,failedKey=false,cfg={}){
  const now=Date.now(),facts=cherryFacts(err),timing=cherryRetryTiming(err,facts,now);
  const shared=cherrySharedQuota(facts),rate=facts.status===429||facts.nestedRate;
  const fast=cfg.localLoop===true&&!shared&&!failedKey&&cherryFastMode(facts,cfg);
  const base=fast?cherryFastDelay(attempt,backoff,rate):backoff?Math.min(60000,3000*2**Math.min(5,attempt)):3000;
  const local=failedKey?0:shared?30000:timing.floor>0&&!fast?3000:base;
  const floor=shared?Math.max(30000,timing.floor):timing.floor;
  const independent=!shared&&timing.keyOnly&&floor>0&&(failedKey&&cherryBalanceFallback(facts)||cfg.localLoop&&rate&&cfg.localIndependent===true&&cherryFastEligible(facts));
  const wait=Math.max(local,floor);
  const delay=Number.isFinite(wait)&&wait<=2147483647?Math.ceil(wait):null;
  return {delay,local,now,until:now+floor,shared,sharedRate:cherryScopedRate(facts),rate,independent,kind:floor>0?'cooldown':fast?'race':'safe'};
}
function cherryCooldownGate(provider,receipt,notify,cfg,slot){
  const health=require_ModelService.providerService.cherryHealth;
  if(!health?.defer||!health?.cooldown)return;
  return {
    validate(){if(receipt&&health.current?.(receipt)===false)throw cherryStale(slot)},
    observe(error){
      const e=getTerminalModelError(error),facts=cherryFacts(e);
      if(facts.explicit===401)cherryObserveAuth(health,receipt,error,false);
      if(facts.noRetry||facts.denied||facts.untrustedCause||cherryLockedFailure(error))return;
      const shared=cherrySharedQuota(facts),balance=cherryBalanceFallback(facts);
      const now=Date.now(),timing=cherryRetryTiming(e,facts,now);
      const floor=shared&&cfg.localLoop?Math.max(timing.floor,30000):timing.floor;
      if(!floor)return;
      if(timing.keyOnly&&receipt&&health.current?.(receipt)===false)return;
      const keyOnly=!shared&&timing.keyOnly&&(balance||cfg.localLoop&&cfg.localIndependent===true&&facts.status===429&&cherryFastEligible(facts));
      health.defer(provider,receipt,now+floor,facts.status,keyOnly);
    },
    async wait(signal){
      for(;;){
        signal?.throwIfAborted();
        if(receipt&&health.current?.(receipt)===false)throw cherryStale(slot);
        const row=health.cooldown(provider,receipt);
        if(!row)return;
        const ms=Math.ceil(row.until-Date.now());
        if(ms<=0)return;
        if(ms>2147483647)throw cherryLocked('服务商冷却时间过长，请稍后再试');
        notify(ms,row.status);
        await require_ai_sdk_openai.delay(ms,{abortSignal:signal});
      }
    }
  };
}
function changeRetry(code, once) {
  const edit=(old,next)=>{code=once(code,old,next)};
  const inject=(anchor,extra)=>edit(anchor,anchor+'\n'+extra);
  const {cherryRetryCodes}=require('./settings.cjs');
  const definitions=[cherryRetryCodes,cherryFailure,cherryBaseFailure,cherryKeyVerdict,cherryVerdictText,cherryTransient,cherryRetryTiming,cherryStale,cherryWireHint,cherryRouteMessage,cherryRetryPlan,cherryCooldownGate,require('./live-keys.cjs').cherryLiveKeys,...Object.values(match),...Object.values(streamPlan),...Object.values(require('./atomic.cjs'))].map(fn=>fn.toString()).join('\n');
  inject('var RETRY_BASE_DELAY_MS = 1e3;',definitions);
  const plain='return {\n\t\tname: null,\n\t\tmessage: require_AgentSessionMessageService.getSafeProviderErrorMessage({ data: error })';
  edit(plain,'const piCategory=cherryPiCategory(error,require_errorCategory.classifyErrorCategory);\n\t'+plain.replace('name: null,','name: null,\n\t\t...(piCategory?{statusCode:400,providerErrorCategory:piCategory}:{}),'));
  inject('enabled: preferences.get("chat.retry.enabled"),',
    '\t\tlocalEmpty: preferences.get("chat.retry.local_empty_v350")!==false,\n'+
    '\t\tlocalIdle: preferences.get("chat.retry.local_idle_minutes_v350"),\n'+
    '\t\tlocalFast: preferences.get("chat.retry.enabled")===true && preferences.get("chat.retry.local_continuous_v1")===true && preferences.get("chat.retry.local_fast_transient_v1")!==false,\n'+
    '\t\tlocal429Mode: preferences.get("chat.retry.enabled")===true && preferences.get("chat.retry.local_continuous_v1")===true && preferences.get("chat.retry.local_429_mode_v2")==="race"?"race":"safe",\n'+
    '\t\tlocalIndependent: preferences.get("chat.retry.enabled")===true && preferences.get("chat.retry.local_continuous_v1")===true && preferences.get("chat.retry.local_independent_v2")===true,\n'+
    '\t\tlocalAtomic: preferences.get("chat.retry.local_atomic_v34") !== false,\n'+
    '\t\tlocalRules: preferences.get("chat.retry.local_text_rules_v3") ?? [],\n'+
    '\t\tlocalLoop: preferences.get("chat.retry.enabled") === true && preferences.get("chat.retry.local_continuous_v1") === true,\n'+
    '\t\tlocalCodes: cherryRetryCodes(preferences.get("chat.retry.local_codes_v1")) ?? [],');
  // A caller budget cannot re-enable a disabled Chat/Agent retry policy.
  edit('const enabled = maxRetries !== void 0 && maxRetries > 0;', 'const enabled = maxRetries !== void 0 && maxRetries > 0 && (configured.enabled || !(input.handlesTransportRetry || input.repairRejectedRequest));');
  edit('} : !configured.enabled && input.hasApiKeyFallbacks && maxRetries !== void 0 && maxRetries > 0 ? {','} : configured.enabled && !configured.localLoop && maxRetries !== void 0 && maxRetries > 0 ? {');
  edit('maxAttempts: Math.max(1, Math.trunc(maxRetries)),','maxAttempts: Math.min(configured.maxAttempts,Math.max(1,Math.trunc(maxRetries))),');
  edit('maxAttempts: Math.min(configured.maxAttempts,Math.max(1,Math.trunc(maxRetries))),\n\t\tfallbackModelIds: []','maxAttempts: Math.min(configured.maxAttempts,Math.max(1,Math.trunc(maxRetries)))');
  edit('const maxAttempts = enabled ? Math.max(1, Math.trunc(maxRetries)) : MAX_REQUEST_REPAIR_RETRIES;', 'const maxAttempts = enabled ? Math.min(input.handlesTransportRetry || input.repairRejectedRequest ? configured.maxAttempts : Infinity, Math.max(1, Math.trunc(maxRetries))) : MAX_REQUEST_REPAIR_RETRIES;');
  // Only the internal gateway's agent requests opt in. Other callers keep their budget.
  inject('...configured,\n\t\t\t\tenabled,\n\t\t\t\tmaxAttempts,',
    '\t\t\t\tlocalLoop: configured.localLoop && enabled && !!(input.repairRejectedRequest || input.handlesTransportRetry),');
  inject('const retryCount = options.retryPolicy.maxAttempts;',
    '\tconst localLoop = options.retryPolicy.enabled && options.retryPolicy.localLoop === true;\n'+
    '\tconst protect = localLoop && options.retryPolicy.localAtomic !== false;\n'+
    '\tconst recoverEmpty=options.retryPolicy.localEmpty!==false;\n'+
    '\tconst idleMs=60000*([1,3,5,10].includes(options.retryPolicy.localIdle)?options.retryPolicy.localIdle:5);');
  // Wrap both user-configured model fallbacks, including routed continuations.
  for(const lead of ['\n\t\tconst model = ','\n\t\t\t\t\t\tconst model = ']){
    const suffix='withActivation(fallback.model, () => options.onFallbackActivated?.(fallback));';
    edit(lead+suffix,lead+suffix.replace('fallback.model,','cherryStepModel(fallback.model,undefined,protect,options.onRetryEvent,undefined,undefined,recoverEmpty,idleMs),'));
  }
  edit('shouldRetryError: input.handlesTransportRetry ?', 'shouldRetryError: input.handlesTransportRetry && !(configured.localLoop && enabled && configured.localAtomic) ?');
  edit('error.isRetryable(true), ...apiKeyFallbacks.length',
    '(localLoop ? error(cause => cherryTransient(cause, options.retryPolicy.localCodes,options.retryPolicy.localRules,options.cherryProvider)) : error.isRetryable(true)), ...apiKeyFallbacks.length');
  edit('maxAttempts: retryCount + 1,\n\t\tdelay: RETRY_BASE_DELAY_MS,\n\t\t...backoffEnabled && { backoffFactor: 2 }',
    'maxAttempts: localLoop ? Infinity : retryCount + 1,\n\t\tdelay: localLoop ? 3000 : RETRY_BASE_DELAY_MS,\n\t\t...backoffEnabled && !localLoop && { backoffFactor: 2 }');
  // All transient errors from a multi-key request share ONE per-call pool. Secondary models retain parameter repairs, never a second infinite retry loop.
  inject('const retry = await transientRetry(context);',[
    'if(apiKeyFallbacks.length && isErrorAttempt(context.current))return;',
    'if (localLoop && retry) {',
    '  if (context.current.options.abortSignal?.aborted) return;',
    '  const last = getTerminalModelError(context.current.error);',
    '  const plan = cherryRetryPlan(last,context.attempts.length,backoffEnabled,false,options.retryPolicy);',
    '  retry.delay = plan.delay; retry.cherryKind=plan.kind;',
    '  if (retry.delay==null) return;',
    '  retry.backoffFactor = 1;',
    '}else if(retry&&isErrorAttempt(context.current)){',
    '  const last=getTerminalModelError(context.current.error);',
    '  const floor=cherryRetryTiming(last,cherryFacts(last),Date.now()).floor;',
    '  if(floor>2147483647)return;',
    '  if(floor>0){retry.delay=Math.max(floor,retry.delay||0);retry.backoffFactor=1}',
    '}'
  ].join('\n'));
  // A refusal ends the entire attempt, including repairs, alternate keys and fallback models.
  inject('async handleError(error, attempts, callOptions) {',[
    'if (this.options.cherryLoop && attempts.length >= 12) attempts.splice(1, attempts.length - 11);',
    'let blocked = false;',
    'if (this.options.cherryStopPolicy) {',
    '  const failure=cherryFailure(error);',
    '  const stale=cherryStale.slots?.has(failure.error)===true;',
    '  if(cherryLockedFailure(error)&&!(stale&&(this.options.cherryPool||this.options.cherryReselect)&&this.options.cherryLoop))blocked=true;',
    '  const response=this.options.cherryDecide?.(failure);',
    '  const reason=cherryKeyVerdict(failure);',
    '  blocked = blocked || callOptions.abortSignal?.aborted || failure.policy || failure.facts.noRetry || (failure.facts.relay && !reason) || (!stale&&["stop","abort","policy","path"].includes(response));',
    '  if(response==="tool-route"&&(!this.options.cherryLoop||!this.options.cherryPool))blocked=true;',
    '  if(response==="shared-quota"&&!this.options.cherryLoop)blocked=true;',
    '  if (!blocked && reason) {',
    '    this.options.cherryReport?.(this.currentModel,reason,failure.facts.status);',
    '    blocked = !this.options.cherryPool;',
    '  } else if(response==="terminal") {',
    '    const status=failure.facts.status;',
    '    const rotate=this.options.cherryPool && (cherryPool401(failure) || this.options.cherryLoop && cherryBalanceFallback(failure.facts));',
    '    if(![400,422].includes(status) && !(status===402 && isNumberedInsufficientCredit(failure.error)) && !rotate)blocked=true;',
    '  }',
    '}'
  ].join('\n'));
  const ix = code.indexOf('async handleError(error, attempts, callOptions) {');
  const end = code.indexOf('emitFailure(attempts, error) {',ix);
  if(end<ix) throw Error('重试模块签名不兼容');
  const region=code.slice(ix,end);
  edit(region,once(region,'await findRetryModel(this.options.retries, context, resolveLanguageModel)',
                    'blocked ? undefined : await findRetryModel(this.options.retries, context, resolveLanguageModel)'));
  const last='finalError: retryModel ? void 0 : updatedAttempts.length > 1 ? prepareRetryError(error, updatedAttempts) : error';
  edit(last,'finalError: !retryModel && this.options.cherryLoop && !callOptions.abortSignal?.aborted && !cherryLockedFailure(error) && this.options.cherryDecide?.(cherryFailure(error))==="tool-route" && (this.options.cherryPool || !this.options.cherryChild) ? cherryRouteMessage(getTerminalModelError(error), this.options.cherryEndpoint) : '+last.slice(12));
  // Publish before sleeping. The SDK callback after sleep is deduplicated per attempt.
  inject('const retryModel = blocked ? undefined : await findRetryModel(this.options.retries, context, resolveLanguageModel);',
    'if(this.options.cherryLoop && retryModel?.cherryKind && !callOptions.abortSignal?.aborted)this.options.cherryWait?.(context,retryModel,this.options.cherryPool);');
  inject('const resolved = require_ModelService.providerService.resolveApiKey(ctx.actualProvider.id, ctx.apiKeyOverride);',
    'require_ModelService.providerService.cherryHealth?.bind(ctx.actualProvider.id,resolved.apiKeySelection);');
  const next='model: await resolveLanguageModel$1(built.sdkConfig.providerId,';
  edit('const usagePlugin = args.createUsagePlugin(built.credentialReceipt);', 'if(!current()||built.credentialReceipt?.id!==key.id||!["explicit","matched"].includes(built.credentialReceipt.attribution))return null;\nconst usagePlugin = args.createUsagePlugin(built.credentialReceipt);');
  edit(next,'cherryReceipt: built.credentialReceipt, cherryRoute: built.replayRouteId, cherryEndpoint: built.endpointType,\n'+next);
  edit('if (args.request.apiKeyOverride !== void 0 || !("id" in args.primaryCredentialReceipt)) return [];',
    'if (args.request.apiKeyOverride !== void 0 || !args.primaryCredentialReceipt?.id || !["explicit","matched"].includes(args.primaryCredentialReceipt.attribution)) return [];');
  // Reuse the existing same-route builder on a confirmed local list change.
  const makePool='return resolveApiKeyFallbacks(require_ModelService.providerService.getApiKeys(args.provider.id, { enabled: true }), args.primaryCredentialReceipt).map((key) => async () => {';
  edit(makePool,`const service=require_ModelService.providerService, health=service.cherryHealth;
const cherryEnabled=service.getApiKeys(args.provider.id, { enabled: true });
const cherryBuild=(key)=>{
  const current=health.ticket(args.provider.id,key.id);
  return async () => { if(!current()) return null;`);
  edit('repairToolCall: built.options.repairToolCall\n\t\t};\n\t});',`repairToolCall: built.options.repairToolCall
    };
  };
};
const enabled=cherryEnabled.filter(k=>k.isEnabled), owner=args.primaryCredentialReceipt;
const others=resolveApiKeyFallbacks(enabled,owner),cherryChoices=others.map(cherryBuild);
const verified=enabled.every(k=>!!k.id)&&new Set(enabled.map(k=>k.id)).size===enabled.length;
Object.defineProperties(cherryChoices,{
  cherryIds:{value:[owner.id,...others.map(k=>k.id)]},cherryFirst:{value:enabled.findIndex(k=>k.id===owner.id)},
  cherryTotal:{value:enabled.length},cherryVerified:{value:verified}
});
if(verified && health?.revision && health?.current && owner.attribution==='explicit'){
  const provider=args.provider.id, valid=health.ticket(provider,null);
  Object.defineProperty(cherryChoices,'cherryLive',{value:{
    owner,initial:health.revision(provider),version:()=>health.revision(provider),current:()=>health.current(owner),
    read(){
      if(!valid())throw cherryLocked('服务商已变更，请重新发起请求');
      const entries=service.getApiKeys(provider,{enabled:true}).filter(k=>k.isEnabled===true);
      if(entries.some(k=>!k.id)||new Set(entries.map(k=>k.id)).size!==entries.length)throw cherryLocked('密钥列表不一致，请检查服务商设置');
      return entries.map(k=>({id:k.id,build:cherryBuild(k)}));
    }
  }});
}
return cherryChoices;`);
  edit('const primary = withActivation(base, options.onPrimaryActivated);',
    'const currentReceipt=r=>!r || require_ModelService.providerService.cherryHealth?.current?.(r)!==false;');
  inject('const onRetry = events.report;',[
    'const accounts = new WeakMap(), excluded = new Set(), calls = new WeakMap();',
    'const cherryWait=(context,choice,fromPool)=>{',
    '  const failure=cherryFailure(context.current.error),facts=failure.facts;',
    '  const phase=cherryToolBoundary.interrupted?.has(failure.error);',
    '  const slot=cherryStale.slots?.get(failure.error)??((selectedCredential?.index??-1)+1), nextSlot=choice.cherrySlot??slot;',
    '  const view=liveKeys?.view(),total=view?view.order.length:apiKeyFallbacks.cherryTotal, first=apiKeyFallbacks.cherryFirst;',
    '  const ordinal=pos=>view?view.ordinals.get(pos)??0:(first+pos)%total+1;',
    '  const known=view?!!ordinal(slot)&&!!ordinal(nextSlot):apiKeyFallbacks.cherryVerified===true && total===credentialResolvers.length+1 && Number.isInteger(first) && first>=0 && first<total && !!options.cherryReceipt?.id && ["explicit","matched"].includes(options.cherryReceipt.attribution) && (fromPool || context.current.model===keyPoolModel || accounts.has(context.current.model));',
    '  const meta={at:Date.now(),wait:choice.delay??0,kind:choice.cherryKind,why:cherryStale.slots?.has(failure.error)?"key-changed":phase&&(!facts.status||facts.status>=500)?"tool-input":cherryRetryReason(facts),http:facts.status||0,',
    '    ...(facts.explicit===401?{authHint:cherryVerdictText(failure,401)==="invalid"?"invalid":"unspecified"}:{}),',
    '    ...(cherryToolRoute(facts)?{wire:cherryWireHint(failure.error,options.cherryEndpoint)}:{}),keyNo:known?ordinal(slot):0,nextNo:known?ordinal(nextSlot):0,total:known?total:0};',
    '  events.report({...context,current:{...context.current,model:choice.model},cherryMeta:meta,cherryGate:choice.cherryGate===true},fromPool&&slot!==nextSlot?base.modelId:undefined);',
    '};',
    'const perStep=r=>{ if(!r)return; if(!calls.has(r))calls.set(r,require_ModelService.providerService.cherryHealth?.step?.(r)??r); return calls.get(r) };',
    'const gateFor=(r,pos)=>cherryCooldownGate(options.cherryProvider,perStep(r),(ms,status)=>{',
    '  const current={type:"error",error:{statusCode:status},model:base,options:params};',
    '  cherryWait({current,attempts:[current]},{delay:ms,cherryKind:"cooldown",cherrySlot:pos,model:base,cherryGate:true},true);',
    '},options.retryPolicy,pos);',
    'const primary = withActivation(cherryStepModel(base, perStep(options.cherryReceipt), protect, options.onRetryEvent,gateFor(options.cherryReceipt,0),events.cherryDispatch,recoverEmpty,idleMs), () => { if(!currentReceipt(options.cherryReceipt))throw cherryStale(0);options.onPrimaryActivated?.(); });',
    'const cherryDecide=f=>cherryDecision(f.error,f,localLoop?(options.retryPolicy.localCodes??[]):[],localLoop?options.retryPolicy.localRules:[],options.cherryProvider);',
    'if(options.cherryReceipt) accounts.set(primary,options.cherryReceipt);',
    'const cherryReport=(model,reason,status)=>{',
    '  const receipt=accounts.get(model);',
    '  if(receipt) require_ModelService.providerService.cherryHealth?.fail(perStep(receipt),reason,status);',
    '};'
  ].join('\n'));
  inject('const wrapWithRetries = (model, retries) => createRetryableModel({','cherryReselect: !!liveKeys && !credentialResolvers.length, cherryLoop: localLoop, cherryEndpoint:options.cherryEndpoint, cherryStopPolicy: true, cherryReport,cherryDecide,cherryWait,');
  const wrap='return sameModelRetries.length ? createRetryableModel({';
  edit(wrap,'if(candidate.fallback.cherryReceipt) accounts.set(model,candidate.fallback.cherryReceipt);\nif(liveKeys&&!credentialResolvers.length)return model;\n'+wrap+'\ncherryChild:true, cherryLoop: localLoop, cherryEndpoint:options.cherryEndpoint, cherryStopPolicy: true, cherryReport,cherryDecide,cherryWait,');
  inject('const keyPoolModel = credentialResolvers.length ? createRetryableModel({','cherryPool: true, cherryLoop: localLoop, cherryEndpoint:options.cherryEndpoint, cherryStopPolicy: true, cherryReport,cherryDecide,cherryWait,');
  inject('let activeCredential;', 'const cooling = new Map();const liveKeys=localLoop?cherryLiveKeys(apiKeyFallbacks,options.cherryReceipt):undefined;');
  inject('let selectedCredential = activeCredential;',`let limitAttempts=0,consecutive=0,lastFailed=-1;
const limitedRetry=async(error,current,failedKey=false,rotateTransient=false)=>{
  const signal=current.options.abortSignal;
  if(signal?.aborted||!options.retryPolicy.enabled)return;
  if(!failedKey&&options.shouldRetryError?.(error)===false&&!protect)return;
  if(!localLoop&&limitAttempts>=retryCount)return;
  if(!localLoop||!failedKey)limitAttempts++;
  const health=require_ModelService.providerService.cherryHealth;
  const stale=cherryStale.slots?.get(error);
  const count=credentialResolvers.length+1,start=stale??((selectedCredential?.index??-1)+1);
  let view=liveKeys?.view();
  if(liveKeys && !route && (stale!=null||!failedKey)){
    try{view=liveKeys.refresh()}catch{throw cherryLocked('密钥列表已变化，无法确认最新配置。请检查服务商设置')}
    if(view && !view.order.length)throw cherryLocked('该服务商没有已启用的密钥，请在密钥管理中检查');
  }
  const plan=cherryRetryPlan(error,failedKey?0:limitAttempts,backoffEnabled,failedKey,options.retryPolicy);
  if(plan.delay==null)return;
  if(failedKey&&!(view&&stale!=null))excluded.add(start);
  if((plan.shared||plan.sharedRate||route)&&!failedKey){
    if(plan.shared&&!localLoop)return;
    consecutive=0;lastFailed=-1;
    return {model:current.model,options:current.options,delay:plan.delay,maxAttempts:Infinity,cherryKind:plan.kind,cherrySlot:start};
  }
  if(rotateTransient&&localLoop){
    consecutive=lastFailed===start?consecutive+1:1;lastFailed=start;
    if(consecutive<3)return {model:current.model,options:current.options,delay:plan.delay,maxAttempts:Infinity,cherryKind:plan.kind,cherrySlot:start};
  }
  consecutive=0;lastFailed=-1;
  if(plan.independent)cooling.set(start,Math.max(cooling.get(start)??0,plan.until));
  const slots=[];
  const liveOrder=view?.positions(start,stale!=null);
  for(let offset=1;offset<=(liveOrder?.length??count);offset++){
    const pos=liveOrder?liveOrder[offset-1]:(start+offset)%count;
    if(excluded.has(pos))continue;
    const keyId=view?view.ids.get(pos):apiKeyFallbacks.cherryIds?.[pos];
    const blockedUntil=Math.max(cooling.get(pos)??0,health?.deadline?.(options.cherryProvider,keyId)??0);
    const wait=Math.max(plan.independent?plan.local:plan.delay,blockedUntil-plan.now);
    slots.push({pos,wait});
  }
  for(const {pos,wait} of slots.sort((a,b)=>a.wait-b.wait)){
    if(signal?.aborted)return;
    if(wait>2147483647)continue;
    const meta={delay:wait,cherrySlot:pos,maxAttempts:Infinity,cherryKind:plan.independent&&wait<plan.delay?'independent':wait>plan.delay?'cooldown':plan.kind};
    if(pos===0){
      if(!currentReceipt(options.cherryReceipt))continue;
      const reset=withActivation(primary,()=>{selectedCredential=activeCredential=undefined;});
      if(options.cherryReceipt)accounts.set(reset,options.cherryReceipt);
      return {...meta,model:reset};
    }
    let fallback;
    const resolve=view?view.resolvers.get(pos):credentialResolvers[pos-1];
    if(!resolve)continue;
    try{fallback=await resolve()}catch(cause){
      if(signal?.aborted||cherryLockedFailure(cause))throw cause;
      const init=cherryFailure(cause),result=cherryDecide(init);
      if(result==='abort')throw cause;
      if(!localLoop||!cherryShouldRetry(result)||result==='shared-quota'||init.facts.nestedRate||init.facts.noRetry||init.policy||init.facts.denied||init.facts.hardQuota||init.facts.status===429||cherryRetryTiming(cause,init.facts,Date.now()).floor>0||!(init.facts.transport||init.facts.status>=500||cherryBusy(init.facts)))throw cherryLocked('备用密钥初始化被拒绝，请检查服务商配置',cause);
      continue;
    }
    if(!fallback||!currentReceipt(fallback.cherryReceipt)||signal?.aborted)continue;
    if((view||apiKeyFallbacks.cherryIds)&&fallback.cherryReceipt?.id!==(view?view.ids.get(pos):apiKeyFallbacks.cherryIds[pos]))continue;
    if(options.primaryReplayRouteId&&options.primaryReplayRouteId!==fallback.cherryRoute)continue;
    if(options.cherrySelected&&options.cherrySelected!==fallback.cherryEndpoint)continue;
    return {...meta,model:wrapCredential({index:pos-1,fallback}),options:fallback.options};
  }
};`);
  const poolGuard='if (!ai.APICallError.isInstance(error) || error.statusCode !== 401 && error.statusCode !== 429) return;';
  // Only this pool owns credential selection. Do not let an old native rule run again.
  const nativeStart=code.indexOf(poolGuard),nativeEnd=code.indexOf('}],',nativeStart);
  const native=code.slice(nativeStart,nativeEnd).trimEnd();
  if(nativeStart<0||nativeEnd<0||native.length>1400||!native.includes('maxAttempts: credentialResolvers.length + 1'))throw Error('备用密钥轮换结构发生变化');
  edit(native,`const details=cherryFailure(error), decision=cherryDecide(details);
if(current.options.abortSignal?.aborted||!options.retryPolicy.enabled)return;
const changed=cherryStale.slots?.has(error)===true;
if(changed){if(localLoop&&!route)return limitedRetry(error,current,true);return;}
if(cherryLockedFailure(error)||['stop','abort','path','policy'].includes(decision))return;
if(decision==='tool-route'){
  const wire=cherryWireHint(error,options.cherryEndpoint);
  if(localLoop&&!route&&options.cherryEndpoint!=='openai-chat-completions'&&['responses','responses-config','responses-event'].includes(wire))return limitedRetry(error,current,true);
  return;
}
if(decision==='shared-quota')return localLoop?limitedRetry(error,current):undefined;
if(cherryKeyVerdict(details)||cherryPool401(details))return route?undefined:limitedRetry(error,current,true);
if(!cherryShouldRetry(decision))return;
if(details.facts.status===429||details.facts.nestedRate)return limitedRetry(error,current);
if(localLoop||decision==='model'||decision==='capacity'||decision==='transport'||details.facts.status>=500||error?.isRetryable===true)return limitedRetry(error,current,false,true);`);
  // For a call started with a single credential, use the same safe retry
  // boundary only after a local edit. Unchanged single-key requests stay native.
  const single='const retries = [...sameModelRetries.map((rule) => (context) => selectedCredential && context.current.model === keyPoolModel ? void 0 : rule(context)), ...crossModelRetries];';
  inject(single,`if(liveKeys&&!credentialResolvers.length&&!route){
  retries.unshift(async({current,attempts})=>{
    if(!isErrorAttempt(current)||current.options.abortSignal?.aborted||!liveKeys.changed())return;
    const error=getTerminalModelError(current.error);
    if(cherryStale.slots?.has(error))return limitedRetry(error,current,true);
    if(current.model!==primary&&!accounts.has(current.model))return;
    const failure=cherryFailure(error),decision=cherryDecide(failure);
    if(!cherryShouldRetry(decision)||cherryLockedFailure(error)||cherryKeyVerdict(failure))return;
    if(!liveKeys.view() && current.model===primary){
      limitAttempts=Math.max(0,attempts.length-1);lastFailed=0;consecutive=limitAttempts;
    }
    return limitedRetry(error,current,false,!(failure.facts.status===429||failure.facts.nestedRate));
  });
}`);
  // A definitive failure must not escape through a user-selected alternative model.
  inject('if (!await canSwitchModel.evaluate(context)) return;',
    'if(!cherryShouldRetry(cherryDecision(getTerminalModelError(context.current.error),cherryFailure(context.current.error),localLoop?options.retryPolicy.localCodes:[],localLoop?options.retryPolicy.localRules:[],options.cherryProvider)))return;');
  const secondary='const model = withActivation(cherryStepModel(candidate.fallback.model, perStep(candidate.fallback.cherryReceipt), protect, options.onRetryEvent, gateFor(candidate.fallback.cherryReceipt,candidate.index+1),events.cherryDispatch,recoverEmpty,idleMs), () => {';
  edit('const model = withActivation(candidate.fallback.model, () => {',secondary);
  inject(secondary,
    'if(!currentReceipt(candidate.fallback.cherryReceipt))throw cherryStale(candidate.index+1);');
  // A failed stream reader after visible output must not replay already emitted data.
  inject('const retryCallOptions = finalCallOptions;',
    'if (this.options.cherryStopPolicy && isStreaming) { operationError = error; controller.enqueue({type:"error",error}); controller.close(); return; }');
  inject('function createModelRetryEvents(publish, diagnosticContext, signal) {',[
    'let localAttempt=1,cherryFirstAt,cherryPending;const cherrySeen=new WeakSet(),cherryHistory=[];',
    'const cherryPublish=event=>{',
    '  if(settled||signal?.aborted||!publish)return;',
    '  try{publish({...event,cherry:{firstAt:cherryFirstAt,history:cherryHistory.slice()}})?.catch?.(()=>{})}catch{}',
    '};'
  ].join('\n'));
  edit('report(context, credentialModelId) {',[
    'cherryDispatch(){',
    '  if(!cherryPending||settled||signal?.aborted)return;',
    '  const current=cherryHistory.at(-1);',
    '  const event=cherryPending;cherryPending=undefined;',
    '  if(!current||current.startedAt!=null)return;',
    '  cherryHistory[cherryHistory.length-1]={...current,startedAt:Date.now()};',
    '  cherryPublish(event);',
    '},',
    'report(context, credentialModelId) {'
  ].join('\n'));
  inject('report(context, credentialModelId) {',[
    'const prev=context.attempts.at(-1);',
    'if(prev && cherrySeen.has(prev))return;',
    'if(prev && context.cherryMeta)cherrySeen.add(prev);'
  ].join('\n'));
  edit('active = true;\n\t\t\tpublish?.(event);',[
    'active = true;',
    'if(context.cherryMeta && publish){',
    '  const sample={...context.cherryMeta,n:localAttempt-1};',
    '  cherryFirstAt??=sample.at;',
    '  const last=cherryHistory.at(-1);',
    '  if(context.cherryGate&&last&&last.startedAt==null){',
    '    cherryHistory[cherryHistory.length-1]={...sample,n:last.n,at:last.at,wait:Math.max(last.wait,sample.at+sample.wait-last.at),keyNo:last.keyNo,nextNo:last.nextNo,total:last.total};',
    '  }else{cherryHistory.push(sample);if(cherryHistory.length>6)cherryHistory.shift()}',
    '  cherryPending=event;cherryPublish(event);',
    '}else publish?.(event);'
  ].join('\n'));
  edit('if (ai.APICallError.isInstance(error) && error.statusCode !== void 0) reason = `http ${error.statusCode}: ${error.message}`;\n\t\t\telse if (error instanceof Error) reason = `${error.name}: ${error.message}`;',
    'if(error){const f=cherryFailure(error),s=f.facts.status;reason=s?"HTTP "+s:"请求中断，准备重试";if(s===401)reason+=" · "+(f.facts.accountState?.code||(cherryVerdictText(f,401)==="invalid"?"INVALID_CREDENTIAL":"AUTH_UNSPECIFIED"))}');
  edit('attempt: attempts.length + 1,\n\t\t\t\treason','attempt: context.cherryGate ? localAttempt : ++localAttempt,\n\t\t\t\treason');
  inject('var MAX_RETRY_ATTEMPTS = 10;','readRetryPolicy.cherrySignal=cherrySignal;readRetryPolicy.cherryResume=cherryResume;readRetryPolicy.cherryObserveAuth=cherryObserveAuth;');
  return code;
}
module.exports={changeRetry,cherryBaseFailure,cherryVerdictText};
