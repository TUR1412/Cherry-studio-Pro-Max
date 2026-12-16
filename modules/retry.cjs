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
  return {error,text,policy,permanent,facts};
}
function cherryKeyVerdict(failure) {
  const {error:err,policy}=failure;
  if(policy || !err || typeof err!=='object')return;
  const status=Number(err.statusCode??err.status);
  if(!ai.APICallError.isInstance(err)&&!err.data?.error&&!err.error?.code&&!err.code)return;
  return cherryVerdictText(failure,status);
}
function cherryVerdictText({text,facts},status) {
  if(facts){
    if(facts.denied||facts.noRetry||facts.hardQuota||facts.untrustedCause)return;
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
// Parse only retry-specific metadata. Store no headers or credentials in UI events.
function cherryRetryTiming(err,facts,now){
  const ms=value=>{
    const s=String(value??'').trim().toLowerCase();
    if(!s)return 0;
    if(/^\d+(?:\.\d+)?$/.test(s))return Number(s)*1000;
    if(/^\d+(?:\.\d+)?(?:(?:ms|s|m|h|d)\s*\d+(?:\.\d+)?)*(?:ms|s|m|h|d)$/.test(s)){
      let total=0;
      for(const m of s.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/g))total+=Number(m[1])*({ms:1,s:1000,m:60000,h:3600000,d:86400000})[m[2]];
      return total;
    }
    const date=/^[a-z]{3},|^\d{4}-\d\d-\d\d/.test(s)?Date.parse(String(value)):NaN;
    return Number.isFinite(date)?Math.max(0,date-now):0;
  };
  const reset=value=>{const n=Number(value);return n>1e9?Math.max(0,(n>1e12?n:n*1000)-now):ms(value)};
  let floor=0,keyOnly=false,shared=false;
  const seen=new Set();
  function visit(o,depth){
    if(!o||typeof o!=='object'||depth>5||seen.size>=24||seen.has(o))return;
    seen.add(o);
    const source=o.responseHeaders;
    if(source&&typeof source==='object'){
      const entries=typeof source.entries==='function'?[...source.entries()]:Object.entries(source);
      const h=Object.fromEntries(entries.map(([k,v])=>[String(k).toLowerCase(),v]));
      const retryMs=Number(h['retry-after-ms']??0);
      floor=Math.max(floor,Number.isFinite(retryMs)?retryMs:0,ms(h['retry-after']));
      if(facts.status===429){
        for(const name of ['ratelimit-reset','x-ratelimit-reset','x-ratelimit-reset-requests','x-ratelimit-reset-tokens']){
          if(Number(h[name.replace('reset','remaining')])>0)continue;
          floor=Math.max(floor,reset(h[name]));
        }
        for(const hname of ['ratelimit-scope','x-ratelimit-scope'])if(h[hname]!=null){
          if(/^(?:api[-_ ]?key|key|credential)$/i.test(String(h[hname]).trim()))keyOnly=true;else shared=true;
        }
      }
    }
    if(facts.status===429){
      floor=Math.max(floor,ms(o.retryDelay),ms(o.retry_after),ms(o.retryAfter));
      if(typeof o.retry_after_ms==='number')floor=Math.max(floor,o.retry_after_ms);
      for(const d of Array.isArray(o.details)?o.details.slice(0,6):[o.details])visit(d,depth+1);
      if(typeof o.responseBody==='string'&&o.responseBody.length<=32768){try{visit(JSON.parse(o.responseBody),depth+1)}catch{}}
    }
    for(const name of ['data','error','cause','lastError'])visit(o[name],depth+1);
  }
  visit(err,0);
  if(facts.status===429){
    for(const m of facts.text.matchAll(/(?:try again in|retry (?:after|in)|please retry in|retry-after[: ]+)\s*(\d+(?:\.\d+)?)\s*(milliseconds?|ms|seconds?|s|minutes?|m|hours?|h)\b/gi)){
      const u=m[2].toLowerCase();floor=Math.max(floor,Number(m[1])*(u.startsWith('millisecond')||u==='ms'?1:u.startsWith('m')?60000:u.startsWith('h')?3600000:1000));
    }
    for(const m of facts.text.matchAll(/(?:try again in|retry (?:after|in)|please retry in|retry-after[: ]+)\s*((?:\d+(?:\.\d+)?\s*(?:ms|s|m|h|d)\s*){2,5})\b/gi))floor=Math.max(floor,ms(m[1].replace(/\s+/g,'')));
    const cn=/(\d+(?:\.\d+)?)\s*(秒|分钟)后(?:再试|重试)/.exec(facts.localText);
    if(cn)floor=Math.max(floor,Number(cn[1])*(cn[2]==='秒'?1000:60000));
    if(/(?:shared|organi[sz]ation|workspace|project|account|per[_ -]?(?:ip|user)|共享|账户|账号|组织|项目|全局)/.test(facts.text))shared=true;
  }
  return {floor:Math.ceil(floor),keyOnly:keyOnly&&!shared};
}
function cherryRetryPlan(err,attempt,backoff,failedKey=false,cfg={}){
  const now=Date.now(),facts=cherryFacts(err),timing=cherryRetryTiming(err,facts,now);
  const fast=!failedKey&&cfg.local429Mode==='race'&&cherryFastEligible(facts);
  const base=fast?cherryRaceDelay(attempt,backoff):backoff?Math.min(60000,3000*2**Math.min(5,attempt)):3000;
  const independent=fast&&cfg.localIndependent===true&&timing.keyOnly&&timing.floor>0;
  const local=failedKey&&facts.status!==429&&timing.floor===0?0:timing.floor>0&&!fast?3000:base;
  const wait=Math.max(local,timing.floor);
  const delay=Number.isFinite(wait)&&wait<=2147483647?Math.ceil(wait):null;
  return {delay,local,now,until:now+timing.floor,independent,kind:timing.floor>0?'cooldown':fast?'race':'safe'};
}
function changeRetry(code, once) {
  const edit=(old,next)=>{code=once(code,old,next)};
  const inject=(anchor,extra)=>edit(anchor,anchor+'\n'+extra);
  const {cherryRetryCodes}=require('./settings.cjs');
  const definitions=[cherryRetryCodes,cherryFailure,cherryBaseFailure,cherryKeyVerdict,cherryVerdictText,cherryTransient,cherryRetryTiming,cherryRetryPlan,...Object.values(match),...Object.values(streamPlan),...Object.values(require('./atomic.cjs'))].map(fn=>fn.toString()).join('\n');
  inject('var RETRY_BASE_DELAY_MS = 1e3;',definitions);
  const plain='return {\n\t\tname: null,\n\t\tmessage: require_AgentSessionMessageService.getSafeProviderErrorMessage({ data: error })';
  edit(plain,'const piCategory=cherryPiCategory(error,require_errorCategory.classifyErrorCategory);\n\t'+plain.replace('name: null,','name: null,\n\t\t...(piCategory?{statusCode:400,providerErrorCategory:piCategory}:{}),'));
  inject('enabled: preferences.get("chat.retry.enabled"),',
    '\t\tlocal429Mode: preferences.get("chat.retry.local_429_mode_v2")==="race"?"race":"safe",\n'+
    '\t\tlocalIndependent: preferences.get("chat.retry.local_independent_v2")===true,\n'+
    '\t\tlocalAtomic: preferences.get("chat.retry.local_atomic_v34") !== false,\n'+
    '\t\tlocalRules: preferences.get("chat.retry.local_text_rules_v3") ?? [],\n'+
    '\t\tlocalLoop: preferences.get("chat.retry.enabled") === true && preferences.get("chat.retry.local_continuous_v1") === true,\n'+
    '\t\tlocalCodes: cherryRetryCodes(preferences.get("chat.retry.local_codes_v1")) ?? [],');
  // Only the internal gateway's agent requests opt in. Other callers keep their budget.
  inject('...configured,\n\t\t\t\tenabled,\n\t\t\t\tmaxAttempts,',
    '\t\t\t\tlocalLoop: configured.localLoop && enabled && !!(input.repairRejectedRequest || input.handlesTransportRetry),');
  inject('const retryCount = options.retryPolicy.maxAttempts;',
    '\tconst localLoop = options.retryPolicy.enabled && options.retryPolicy.localLoop === true;\n'+
    '\tconst protect = localLoop && options.retryPolicy.localAtomic !== false;');
  // Wrap both user-configured model fallbacks, including routed continuations.
  for(const lead of ['\n\t\tconst model = ','\n\t\t\t\t\t\tconst model = ']){
    const suffix='withActivation(fallback.model, () => options.onFallbackActivated?.(fallback));';
    edit(lead+suffix,lead+suffix.replace('fallback.model,','cherryStepModel(fallback.model,undefined,protect,options.onRetryEvent),'));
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
    '}'
  ].join('\n'));
  // A refusal ends the entire attempt, including repairs, alternate keys and fallback models.
  inject('async handleError(error, attempts, callOptions) {',[
    'if (this.options.cherryLoop && attempts.length >= 12) attempts.splice(1, attempts.length - 11);',
    'let blocked = false;',
    'if (this.options.cherryStopPolicy) {',
    '  const failure=cherryFailure(error);',
    '  if(cherryLockedFailure(error))blocked=true;',
    '  const response=this.options.cherryDecide?.(failure);',
    '  const reason=cherryKeyVerdict(failure);',
    '  blocked = blocked || callOptions.abortSignal?.aborted || failure.policy || failure.facts.noRetry || (failure.facts.relay && !reason) || ["stop","abort","policy","path"].includes(response);',
    '  if (!blocked && reason) {',
    '    this.options.cherryReport?.(this.currentModel,reason,Number(failure.error.statusCode??failure.error.status));',
    '    blocked = !this.options.cherryPool;',
    '  } else if(response==="terminal") {',
    '    const status=failure.facts.status;',
    '    const rotate=this.options.cherryPool && cherryPool401(failure);',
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
  // Publish before sleeping. The SDK callback after sleep is deduplicated per attempt.
  inject('const retryModel = blocked ? undefined : await findRetryModel(this.options.retries, context, resolveLanguageModel);',
    'if(this.options.cherryLoop && retryModel?.cherryKind && !callOptions.abortSignal?.aborted)this.options.cherryWait?.(context,retryModel,this.options.cherryPool);');
  inject('const resolved = require_ModelService.providerService.resolveApiKey(ctx.actualProvider.id, ctx.apiKeyOverride);',
    'require_ModelService.providerService.cherryHealth?.bind(ctx.actualProvider.id,resolved.apiKeySelection);');
  const next='model: await resolveLanguageModel$1(built.sdkConfig.providerId,';
  edit(next,'cherryReceipt: built.credentialReceipt,\n'+next);
  edit('return resolveApiKeyFallbacks(require_ModelService.providerService.getApiKeys(args.provider.id, { enabled: true }), args.primaryCredentialReceipt).map((key) => async () => {',
    'const cherryEnabled=require_ModelService.providerService.getApiKeys(args.provider.id, { enabled: true });\nconst cherryChoices=resolveApiKeyFallbacks(cherryEnabled, args.primaryCredentialReceipt).map((key) => async () => {');
  edit('args.primaryCredentialReceipt).map((key) => async () => {',[
    'args.primaryCredentialReceipt).map((key) => {',
    'const current=require_ModelService.providerService.cherryHealth.ticket(args.provider.id,key.id);',
    'return async () => { if(!current()) return null;'
  ].join('\n'));
  edit('repairToolCall: built.options.repairToolCall\n\t\t};\n\t});','repairToolCall: built.options.repairToolCall\n\t\t};\n\t}; });\nObject.defineProperty(cherryChoices,"cherryFirst",{value:cherryEnabled.filter(k=>k.isEnabled).findIndex(k=>k.id===args.primaryCredentialReceipt.id)});\nreturn cherryChoices;');
  edit('const primary = withActivation(base, options.onPrimaryActivated);',
    'const currentReceipt=r=>!r || require_ModelService.providerService.cherryHealth?.current?.(r)!==false;');
  inject('const onRetry = events.report;',[
    'const accounts = new WeakMap(), excluded = new Set(), calls = new WeakMap();',
    'const cherryWait=(context,choice,fromPool)=>{',
    '  const failure=cherryFailure(context.current.error),facts=failure.facts;',
    '  const phase=cherryToolBoundary.interrupted?.has(failure.error);',
    '  const slot=(selectedCredential?.index??-1)+1, nextSlot=choice.cherrySlot??slot;',
    '  const total=credentialResolvers.length+1, first=apiKeyFallbacks.cherryFirst??0;',
    '  const ordinal=pos=>(first+pos)%total+1;',
    '  const known=!!options.cherryReceipt?.id && first>=0 && (fromPool || context.current.model===keyPoolModel || accounts.has(context.current.model));',
    '  const meta={at:Date.now(),wait:choice.delay??0,kind:choice.cherryKind,why:phase&&(!facts.status||facts.status>=500)?"tool-input":cherryRetryReason(facts),http:facts.status||0,',
    '    keyNo:known?ordinal(slot):0,nextNo:known?ordinal(nextSlot):0,total:known?total:0};',
    '  events.report({...context,current:{...context.current,model:choice.model},cherryMeta:meta},fromPool?base.modelId:undefined);',
    '};',
    'const perStep=r=>{ if(!r)return; if(!calls.has(r))calls.set(r,require_ModelService.providerService.cherryHealth?.step?.(r)??r); return calls.get(r) };',
    'const primary = withActivation(cherryStepModel(base, perStep(options.cherryReceipt), protect, options.onRetryEvent), () => { if(!currentReceipt(options.cherryReceipt))throw cherryLocked("密钥设置已变化，请重新发送");options.onPrimaryActivated?.(); });',
    'const cherryDecide=f=>cherryDecision(f.error,f,options.retryPolicy.localCodes??[],localLoop?options.retryPolicy.localRules:[],options.cherryProvider);',
    'if(options.cherryReceipt) accounts.set(primary,options.cherryReceipt);',
    'const cherryReport=(model,reason,status)=>{',
    '  const receipt=accounts.get(model);',
    '  if(receipt) require_ModelService.providerService.cherryHealth?.fail(perStep(receipt),reason,status);',
    '};'
  ].join('\n'));
  inject('const wrapWithRetries = (model, retries) => createRetryableModel({','cherryLoop: localLoop, cherryStopPolicy: true, cherryReport,cherryDecide,cherryWait,');
  const wrap='return sameModelRetries.length ? createRetryableModel({';
  edit(wrap,'if(candidate.fallback.cherryReceipt) accounts.set(model,candidate.fallback.cherryReceipt);\n'+wrap+'\ncherryLoop: localLoop, cherryStopPolicy: true, cherryReport,cherryDecide,cherryWait,');
  inject('const keyPoolModel = credentialResolvers.length ? createRetryableModel({','cherryPool: true, cherryLoop: localLoop, cherryStopPolicy: true, cherryReport,cherryDecide,cherryWait,');
  inject('let activeCredential;', 'const cooling = new Map();');
  inject('let selectedCredential = activeCredential;',[
    'let limitAttempts=0;',
    'let consecutive=0,lastFailed=-1;',
    'const limitedRetry=async(error,current,failedKey=false,rotateTransient=false)=>{',
    '  if(current.options.abortSignal?.aborted || (!failedKey && options.shouldRetryError?.(error)===false && !protect))return;',
    '  if(!localLoop && !failedKey && !options.retryPolicy.enabled)return;',
    '  const count=credentialResolvers.length+1,start=(selectedCredential?.index??-1)+1;',
    '  if(!localLoop && !failedKey && limitAttempts>=retryCount)return;',
    '  const plan=cherryRetryPlan(error,failedKey?0:++limitAttempts,backoffEnabled,failedKey,options.retryPolicy);',
    '  if(plan.delay==null)return;',
    '  if(failedKey)excluded.add(start);',
    '  if(rotateTransient && localLoop){',
    '    consecutive=lastFailed===start?consecutive+1:1;lastFailed=start;',
    '    if(consecutive<3)return {model:current.model,options:current.options,delay:plan.delay,maxAttempts:Infinity,cherryKind:plan.kind,cherrySlot:start};',
    '  }',
    '  consecutive=0;lastFailed=-1;',
    '  if(plan.independent)cooling.set(start,plan.until);',
    '  const slots=[];',
    '  for(let offset=1;offset<=count;offset++){',
    '    const pos=(start+offset)%count;',
    '    if(excluded.has(pos))continue;',
    '    const wait=Math.max(plan.independent?plan.local:plan.delay,(cooling.get(pos)??0)-plan.now);',
    '    slots.push({pos,wait});',
    '  }',
    '  for(const {pos,wait} of slots.sort((a,b)=>a.wait-b.wait)){',
    '    if(current.options.abortSignal?.aborted)return;',
    '    const meta={delay:wait,cherrySlot:pos,maxAttempts:Infinity,cherryKind:plan.independent&&wait<plan.delay?"independent":wait>plan.delay?"cooldown":plan.kind};',
    '    if(pos===0){',
    '      if(!currentReceipt(options.cherryReceipt))continue;',
    '      const reset=withActivation(primary,()=>{selectedCredential=activeCredential=undefined;});',
    '      if(options.cherryReceipt)accounts.set(reset,options.cherryReceipt);',
    '      return {...meta,model:reset};',
    '    }',
    '    let fallback;',
    '    try{fallback=await credentialResolvers[pos-1]()}catch(cause){if(current.options.abortSignal?.aborted||cherryLockedFailure(cause))throw cause;throw cherryLocked("无法初始化备用密钥，请检查服务商配置",cause)}',
    '    if(!fallback||!currentReceipt(fallback.cherryReceipt)||current.options.abortSignal?.aborted)continue;',
    '    return {...meta,model:wrapCredential({index:pos-1,fallback}),options:fallback.options};',
    '  }',
    '};'
  ].join('\n'));
  const poolGuard='if (!ai.APICallError.isInstance(error) || error.statusCode !== 401 && error.statusCode !== 429) return;';
  edit(poolGuard,[
    'const details=cherryFailure(error);',
    'if(cherryKeyVerdict(details)||cherryPool401(details))return limitedRetry(error,current,true);',
    'const decision=cherryDecide(details);',
    'if(!cherryShouldRetry(decision))return;',
    'if(localLoop || options.retryPolicy.enabled){',
    '  if(details.facts.status===429)return limitedRetry(error,current);',
    '  if(localLoop || decision==="model" || decision==="capacity" || decision==="transport" || details.facts.status>=500 || error?.isRetryable===true)return limitedRetry(error,current,false,true);',
    '  return;',
    '}',
    poolGuard
  ].join('\n'));
  // A definitive failure must not escape through a user-selected alternative model.
  inject('if (!await canSwitchModel.evaluate(context)) return;',
    'if(localLoop && !cherryTransient(context.current.error,options.retryPolicy.localCodes,options.retryPolicy.localRules,options.cherryProvider))return;');
  edit('const model = withActivation(candidate.fallback.model, () => {','const model = withActivation(cherryStepModel(candidate.fallback.model, perStep(candidate.fallback.cherryReceipt), protect, options.onRetryEvent), () => {');
  inject('const model = withActivation(cherryStepModel(candidate.fallback.model, perStep(candidate.fallback.cherryReceipt), protect, options.onRetryEvent), () => {',
    'if(!currentReceipt(candidate.fallback.cherryReceipt))throw cherryLocked("密钥设置已变化，请重新发送");');
  // A failed stream reader after visible output must not replay already emitted data.
  inject('const retryCallOptions = finalCallOptions;',
    'if (this.options.cherryStopPolicy && isStreaming) { operationError = error; controller.enqueue({type:"error",error}); controller.close(); return; }');
  inject('function createModelRetryEvents(publish, diagnosticContext, signal) {','let localAttempt=1,cherryFirstAt;const cherrySeen=new WeakSet(),cherryHistory=[];');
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
    '  cherryHistory.push(sample);if(cherryHistory.length>6)cherryHistory.shift();',
    '  publish({...event,cherry:{firstAt:cherryFirstAt,history:cherryHistory.slice()}});',
    '}else publish?.(event);'
  ].join('\n'));
  edit('if (ai.APICallError.isInstance(error) && error.statusCode !== void 0) reason = `http ${error.statusCode}: ${error.message}`;\n\t\t\telse if (error instanceof Error) reason = `${error.name}: ${error.message}`;',
    'if (error) reason = cherryFacts(error).status ? "HTTP "+cherryFacts(error).status : "请求中断，准备重试";');
  edit('attempt: attempts.length + 1,\n\t\t\t\treason','attempt: ++localAttempt,\n\t\t\t\treason');
  inject('var MAX_RETRY_ATTEMPTS = 10;','readRetryPolicy.cherrySignal=cherrySignal;readRetryPolicy.cherryResume=cherryResume;');
  return code;
}
module.exports={changeRetry,cherryBaseFailure,cherryVerdictText};
