'use strict';
// Test the rendered paths, not a second copy of the classifier.
const assert = require('node:assert/strict');
const { once } = require('./modules/archive.cjs');
const { get } = require('./verify-emitted.cjs');
const { cherryRefusalCard: hint, changeRefusalCard } = require('./modules/refusal-card.cjs');
const policy = '该会话已被网络安全策略屏蔽，请开启新会话 / This session is blocked by cyber-security policy, please start a new session';
const denied = 'Upstream access forbidden, please contact administrator';
const failed = {type: 'response.failed', sequence_number: 0, response: {error: {code: 'upstream_error', message: denied}}};
const payload = {...failed, error: {...failed, message: denied, code: 'internal_error'}};
const gateway = value => ({name: 'Error', message: 'cherry-gateway/unit-test API error (500): ' + JSON.stringify(value)});
const plain403 = Object.freeze({name: 'AI_APICallError', statusCode: 403, message: policy, isRetryable: false});
const plain500 = Object.freeze({name: 'AI_APICallError', statusCode: 500, message: denied, isRetryable: true});
const wrapped500 = Object.freeze(gateway(payload));
function section(source, start, end){
  const i=source.indexOf(start), j=source.indexOf(end,i+start.length);
  assert(i>=0 && j>i, start);return source.slice(i,j)+'\n';
}
// Run the actual embedded decision and Agent checkpoint functions. SDK type guards
// and readRetryPolicy are stubs; no network operation or credential resolution occurs.
const runtime = get('streamManager');
const policyParts = section(runtime, 'function getTerminalModelError(error) {', '// src/main/ai/utils/serializeError.ts') +
  section(runtime, 'function cherryRetryCodes(raw) {', 'function rememberFallback(resolve) {');
const dispatch = new Function('ai','readRetryPolicy', '"use strict";\n'+policyParts+`
return function inspect(error){
 const failure=cherryFailure(error);
 const decision=cherryDecision(failure.error,failure,['5xx'],[],'synthetic');
 return [decision,cherryShouldRetry(decision),cherrySignal(error,'synthetic',undefined,3).mode,cherryKeyVerdict(failure)];
};`)(
  {RetryError:{isInstance:v=>v?.name==='AI_RetryError'},APICallError:{isInstance:v=>v?.name==='AI_APICallError'}},
  ()=>({enabled:true,localLoop:true,localAtomic:true,localCodes:['5xx'],localRules:[],localFast:false}));
const control = {name:'AI_APICallError',statusCode:500,message:'Upstream request failed',isRetryable:true};
const retry=(lastError, prior)=>({name:'AI_RetryError',message:'Failed after 2 attempts.',lastError,errors:[prior,lastError]});
const decisions=[
  [plain403,'policy'],[plain500,'terminal'],[wrapped500,'terminal'],
  [{...plain500,data:failed},'terminal'],[retry(plain500,plain403),'terminal'],[control,'transient']
];
for (const [err,d] of decisions) {
  const temporary=d==='transient';
  assert.deepEqual(dispatch(err),[d,temporary,temporary?'retry':'stop',undefined]);
}
console.log(`Decision replay: ${decisions.length} PASS (policy/stop, denial/stop, generic 500/retry; no key verdict)`);
const check = (err,category='permission',lang='zh-CN') => hint(err,category,lang);
const cases=[
  [plain403, 'permission', 'session'], [plain500,'server','upstream'],[wrapped500,'permission','upstream'],
  [retry(plain500, plain403),'permission','upstream'],[retry(plain403,plain500),'permission','session'],
  [retry(control,plain403),'server'], [{...plain403,message:policy.split(' / ')[0]},'permission','session'],
  [{...plain403,message:policy.split(' / ')[1],statusCode:'403'},'permission','session'],
  [control,'server'],[{...plain500,message:'Upstream HTTP/2 stream failed'},'server'],
  [{...plain403, message:'Forbidden'}, 'permission'], [{...plain403,message:'insufficient balance'},'quota'],
  [{...plain403, message:'Endpoint disabled'},'permission'],[{...plain403,message:'Previous response: '+policy},'permission'],
  [{...plain500,message:'This session is NOT blocked by cyber-security policy'},'permission'],
  [{...plain500,message:'Invalid input for tool: '+denied},'permission'],[{...plain403,code:'insufficient_balance'},'permission'],
  [{...plain403,statusCode:401},'permission'], [{...plain403,statusCode:429},'permission'],
  [{...plain403,statusCode:500},'server'],[{...plain403,status:500},'permission'],
  [{...plain403,errorSource:'local'},'permission'],[{...plain403,i18nKey:'owned'},'permission'],
  [{...plain403,toolName:'unrelated'},'permission'],[{...plain403,name:'AbortError'},'permission'],
  [{...plain403,providerErrorCodeCategory:'auth'},'permission'],[{...plain500,providerErrorCategory:'region'},'server'],
  [{...plain500,finishReason:'content-filter'},'server'],[{...plain500,responseBody:'conflict'},'server'],
  [{...wrapped500,statusCode:429},'server'],[{...wrapped500,message:wrapped500.message.slice(0,-7)},'permission'],
  [gateway({...payload,error:{...payload.error,message:policy}}),'permission'],
  [gateway({...payload,error:{...payload.error,code:'quota_exceeded'}}),'permission'],
  [gateway({...payload,response:{status:'completed',error:failed.response.error}}),'permission'],
  [gateway({...payload,error:{...payload.error,response:{error:{message:'Other'}}}}),'permission'],
  [{...plain500,message:' '.repeat(8193)+denied},'server'],[{...plain500,message:null},'server'],
  [null,'unknown'],[{statusCode:403,cause:plain403,errors:[plain403],message:'Other'},'permission'],
  [{name:'AI_RetryError',errors:[plain403],message:policy},'permission'],
  [retry({name:'Error',message:'unrelated'},plain403),'permission'],[plain500,'rate_limit'],[wrapped500,'auth'],
  [{...retry({message:policy},control),statusCode:403},'permission'],
  [{...retry(plain500,plain403),providerErrorCategory:'content'},'permission'],
  [{...retry(plain403,control),data:{type:'billing_error'}},'permission'],
  [{...plain500,error:plain403},'permission'],[{...plain403,providerErrorCategory:'server'},'permission']
];
for (const [i,[error,category,expected]] of cases.entries())assert.equal(check(error,category)?.kind,expected,'fixture '+i);
const opaque = {...plain403};
for(const key of ['url','requestBodyValues','request','responseHeaders','prompt','toolInput','stack','cause']){
  Object.defineProperty(opaque,key,{get(){throw Error('do not read '+key)}});
}
assert.equal(check(opaque).kind,'session');
assert.equal(check(plain403,'permission','fr-FR'),undefined);
assert.equal(check(plain403,'permission','en-US').kind,'session');
assert.equal(check(wrapped500).kind,'upstream'); // no memory of previous refusals
console.log(`Card evidence: ${cases.length} fixtures PASS, plus read-boundary, locale and isolation checks`);

// Exercise both copies of the real MessageErrorInfo function. Stub React's
// element factories, external services, i18n and category inputs only.
function makeView(src,changed){
  const begin=changed?'function cherryRefusalCard(':'var MessageErrorInfo =';
  const chunk=section(src,begin,'var ErrorBlock_default =');
  const jsx=(tag,props)=>({tag,props});
  const native={};
  let opened,role,language,cloud;
  const env={
    import_react:{useState:x=>[x,()=>{}],useMemo:f=>f(),useCallback:f=>f},
    import_jsx_runtime:{jsx,jsxs:jsx},useTranslation:()=>({t:k=>k,i18n:{exists:k=>k==='error.owned',resolvedLanguage:language}}),
    useMessageListActions:()=>({openErrorDetail:v=>{opened=v},navigateErrorTarget:()=>{},removeMessageErrorPart:()=>{}}),
    usePreference:()=>[false],useTimer:()=>({}),getClaudeCodeExitCategory:()=>undefined,
    getProviderAuthenticationFailure:()=>null,getMessageListItemModel:()=>undefined,
    classifyError:()=>({category:role,i18nKey:'error.diagnosis.'+role,navTarget:role==='permission'?'/settings/provider':null}),
    parseInsufficientCreditMaxTokens:()=>undefined,getLocalModelResolutionFailure:()=>null,
    getCherryCloudErrorPresentation:()=>({quota:cloud,text:cloud?'CLOUD':''}),isUnattributedClaudeCodeExit:()=>false,
    cn:()=>'',X:'x',Button:'Button',TriangleAlert:'TriangleAlert',ChevronRight:'ChevronRight',ErrorMessage:native,
    ERROR_DESCRIPTION_COLOR:'',ERROR_DETAIL_COLOR:''
  };
  const render=new Function(...Object.keys(env),'"use strict";\n'+chunk+'return MessageErrorInfo;')(...Object.values(env));
  return (error,category='permission',locale='zh-CN',quota=false)=>{
    role=category;language=locale;cloud=quota;opened=undefined;
    const message={id:'fixture'};const result=render({error,message,partId:'block'});
    result.props.onClick();assert.equal(opened.error,error);assert.equal(opened.message,message);assert.equal(opened.partId,'block');
    const [dismiss,head,body,,actions]=result.props.children;
    assert.equal(dismiss.props['aria-label'],'close');
    const title=head.props.children[1].props.children;
    assert.equal(opened.localizedErrorMessage,title);
    const content=body.props.children;
    return [title,content?.tag===native?'native':content,actions.props.children.some(c=>c?.tag==='Button')];
  };
}
for(const name of ['useMessageActivityState','useMessageListRenderConfig']){
  const source=get(name,false),after=get(name);
  assert(after.includes('function cherryRefusalCard('));
  assert.throws(()=>changeRefusalCard(after,once));
  assert.throws(()=>changeRefusalCard(source+'\nvar MessageErrorInfo = ({ partId, error, message }) => {',once));
  const beforeView=makeView(source,false),afterView=makeView(after,true);
  const direct={statusCode:401, message:'User account is not active',providerErrorCategory:'auth'};
  assert.match(afterView(direct,'auth')[0],/未激活/);
  assert.match(afterView({message:'cherry-gateway/unit-test API error (401): '+JSON.stringify({code:'USER_INACTIVE',message:direct.message})},'auth')[1],/USER_INACTIVE/);
  for(const sample of [{statusCode:401,message:'Unauthorized'},{...direct,errorSource:'local'},{...direct,status:500}])assert.deepEqual(afterView(sample,'auth'),beforeView(sample,'auth'));
  for(const [sample,category] of [[plain403,'permission'],[plain500,'server'],[wrapped500,'permission'],[retry(plain500,plain403),'permission']]){
    for(const locale of ['zh-CN','en-US']){
      const h=check(sample,category,locale),view=afterView(sample,category,locale);
      assert.equal(view[0],h.title);assert.equal(view[1],h.detail);
      assert.equal(view[2],category==='permission' && h.kind!=='session');
      assert(!JSON.stringify(view).includes('unit-test'));
      assert.notDeepEqual(view,beforeView(sample,category,locale));
    }
  }
  for(const args of [[control,'server'],[plain403,'permission','fr'],[plain403,'permission','zh',true],
    [{...plain403,i18nKey:'owned'}],[{...plain500,name:'AbortError'}],[{...plain403,message:'Endpoint disabled'}],
    [retry(control,plain403),'server'],[{...plain403,errorSource:'local'}],[{...plain403,message:'insufficient balance'},'quota']]){
    assert.deepEqual(afterView(...args),beforeView(...args));
  }
  console.log(name+': 8 specific + 9 native card paths PASS; detail payload retained; unsafe anchors rejected');
}
