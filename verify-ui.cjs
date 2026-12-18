'use strict';
// Run the emitted components with isolated React/PreferenceService stand-ins.
const assert=require('node:assert/strict');
const {parts}=require('./Rules.json');
const prefs=structuredClone(require('./modules/settings.cjs').defaults);
const target=key=>parts.find(p=>p.prefix.endsWith(key));
for(const key of ['main.js','PreferenceService-','preferenceSchemas-']){
  assert(target(key).rules.some(r=>r.to.includes('"chat.retry.local_atomic_v34": true,')));
}
const jsx=(tag,props,key)=>({tag,props,key});
const env={import_jsx_runtime:{jsx,Fragment:'Fragment'},usePreference:k=>[prefs[k],async value=>{prefs[k]=value}],SettingRow:'SettingRow',SettingRowTitle:'SettingRowTitle',Switch:'Switch',HelpTooltip:'HelpTooltip',SettingDivider:'SettingDivider'};
const src=target('/general-').rules.find(r=>r.to.includes('function CherryRetryLimit(')).to.split('var GeneralSettings =')[0];
const api=new Function(...Object.keys(env),src+'\nreturn {CherryRetryLimit,cherryRulePreview,cherryRetryCodes};')(...Object.values(env));
const pane=()=>api.CherryRetryLimit({language:'zh-CN',finite:'finite'}).props.children.filter(Boolean);
const control=id=>pane().find(row=>row.key===id)?.props.children.find(el=>el.tag==='Switch')?.props;
const rateButtons=()=>pane().find(row=>row.key==='rate429')?.props.children[1].props.children;
assert.deepEqual(rateButtons().map(x=>x.props.children),['稳妥','抢资源']);assert.equal(rateButtons()[0].props['aria-pressed'],true);
assert.equal(control('independent').checked,false);assert.match(control('independent')['aria-label'],/独立账户/);
rateButtons()[1].props.onClick();assert.equal(control('independent').checked,false);control('independent').onCheckedChange(true);
rateButtons()[0].props.onClick();assert.equal(control('independent').checked,true);assert.equal(rateButtons()[0].props['aria-pressed'],true);
rateButtons()[1].props.onClick();assert.equal(control('independent').checked,true);control('independent').onCheckedChange(false);
assert.match(control('fast-transient')['aria-label'],/PVP/);assert.equal(control('fast-transient').checked,true);control('fast-transient').onCheckedChange(false);assert.equal(control('fast-transient').checked,false);
assert.equal(control('unlimited').checked,true);assert.equal(control('protect').checked,true);
const idleSelect=()=>pane().find(r=>r.key==='idle')?.props.children[1].props;
delete prefs['chat.retry.local_atomic_v34'];assert.equal(control('protect').checked,true);assert.equal(idleSelect().value,'5');assert.deepEqual(idleSelect().children.map(o=>o.props.value),['1','3','5','10']);
idleSelect().onChange({target:{value:'1'}});assert.equal(idleSelect().value,'1');idleSelect().onChange({target:{value:'invalid'}});assert.equal(idleSelect().value,'1');
assert.equal(control('empty').checked,true);control('empty').onCheckedChange(false);assert.equal(control('empty').checked,false);
assert.equal(control('protect')['aria-label'],'断流保护');control('protect').onCheckedChange(false);assert.equal(idleSelect(),undefined);assert.equal(control('empty'),undefined);
control('protect').onCheckedChange(true);assert.equal(control('empty').checked,false);assert.equal(idleSelect().value,'1');control('protect').onCheckedChange(false);
console.log('Recovery controls persist: empty reply switch, idle timer presets, invalid selection and dependencies PASS');
assert.equal(control('protect').checked,false);control('unlimited').onCheckedChange(false);assert.equal(control('fast-transient'),undefined);
assert(pane().includes('finite'));assert.equal(rateButtons(),undefined);assert.equal(control('independent'),undefined);assert.equal(control('protect'),undefined);
control('unlimited').onCheckedChange(true);assert.equal(control('protect').checked,false);
assert.deepEqual(api.cherryRetryCodes('404 408,429，5xx; 404'),['404','408','429','5xx']);
assert.equal(api.cherryRetryCodes('401,403'),null);
const preview=(status,message,rules=[])=>api.cherryRulePreview(rules,'relay',status,message,prefs['chat.retry.local_codes_v1']);
assert.match(preview(403,'INSUFFICIENT_BALANCE'),/同服务商其他启用 Key/);
assert.match(preview(401,'Unauthorized'),/最多尝试一轮/);
assert.match(preview(401,'account_banned'),/停止/);
assert.match(preview(400,'Provider demo cannot be routed through the internal gateway for pi agents: '+'.'.repeat(5300)+' downstream invalid api key'),/网关路由拒绝/);
assert.match(preview(429,'{"error":{"type":"rate_limit_error","details":{"error_code":"enforced_spend_limit_reached"}}}'),/(共享额度|消费上限)/);
assert.match(preview(403,'endpoint_disabled'),/端点/);
assert.match(preview(401,'invalid_api_key'),/3 次独立失败/);
assert.match(preview(403,'insufficient_balance'),/同服务商其他启用 Key/);
assert.match(preview(429,JSON.stringify({error:{code:'insufficient_quota',message:'Insufficient account balance'}})),/余额\/配额不足.*其他启用 Key.*停用开启时/);
assert.match(preview(429,'insufficient_quota'),/等待至少 30 秒/);
assert.match(preview(429,'rate_limit_exceeded'),/等待后轮询/);
assert.match(preview(502,'net::ERR_CONNECTION_CLOSED'),/传输中断/);
assert.match(preview(503,JSON.stringify({error:{code:'model_not_found',type:'invalid_request_error',message:'Request body buffering capacity is exhausted; retry later'}})),/缓冲区已满/);
assert.match(preview(404,'model_not_found'),/模型或渠道/);
assert.match(preview(404,'route not found'),/路径错误/);
assert.match(preview(403,'api_key_balance_exhausted'),/其他启用 Key/);
assert.match(preview(503,'暂停线路',[{p:'relay',a:'stop',s:'5xx',q:'暂停线路'}]),/停止/);
assert.match(preview(503,'content_policy_violation'),/安全拦截/);
const drawer=target('/ProviderSettings-').rules.find(r=>r.to.includes('function keyOverview(')).to;
const overview=new Function(drawer.slice(drawer.indexOf('function keyOverview('),drawer.indexOf('function KeyHealthLink('))+'return keyOverview')();
const list=Array.from({length:231},(_,i)=>({id:i,isEnabled:i%4!==0}));
const errorKey={id:'quota-fixture',key:'synthetic-never-a-real-key',isEnabled:true},errorRow={p:'p',k:errorKey.id,reason:'balance',status:429,at:123};
const {keyOverview}=require('./modules/key-controls.cjs');
const keyDefinitions=drawer.slice(drawer.indexOf('function keyOverview('),drawer.indexOf('function ProviderApiKeyListDrawer('));
const faux=(tag,props,...children)=>({tag,props:props||{},children});
const hooks={createElement:faux,useEffect:fn=>fn(),useState:v=>[v,()=>{}],useMemo:fn=>fn(),useRef:current=>({current})};
const healthParts=new Function('import_react','useCherryHealthPref','Tooltip','HelpTooltip','Switch','Search','Input','Button','KeyRound','toast',keyDefinitions+'\nreturn {KeyHealthFlag,KeyHealthLink};')(hooks,key=>[key==='chat.retry.local_health_v2'?[errorRow]:[]],'Tooltip','HelpTooltip','Switch','Search','Input','Button','KeyRound',{});
const active=JSON.stringify(healthParts.KeyHealthFlag({flag:errorRow,entry:errorKey}));assert.match(active,/余额.*配额不足.*HTTP 429.*仍在使用/);
const disabled=JSON.stringify(healthParts.KeyHealthFlag({flag:errorRow,entry:{...errorKey,isEnabled:false}}));assert.match(disabled,/已停用/);
const link=JSON.stringify(healthParts.KeyHealthLink({providerId:'p',entries:[errorKey],show(){},refresh:async()=>{}}));assert.match(link,/1 待处理/);

const entries=overview('p',list,[{p:'p',k:39,at:12},{p:'p',k:120,at:18},{p:'other',k:11,at:21}]);
assert.deepEqual(entries.bad.map(x=>x.id),[120,39]);assert.equal(entries.items.length,231);assert.equal(entries.enabled,173);assert.equal(list[0].id,0);
console.log('Emitted UI: defaults, saved switches, finite controls, previews, ordering of 231 mock records PASS');

// Exercise the original drawer with the emitted edits, using only a mock provider.
async function verifyEndpointDrawer(){
  const fs=require('node:fs');
  const file=require('./modules/archive.cjs').stockFile(process.argv[2]);
  const fd=fs.openSync(file,'r');
  function read(offset,length){const b=Buffer.alloc(length);assert.equal(fs.readSync(fd,b,0,length,offset),length);return b}
  const h=read(0,16),base=h.readUInt32LE(4)+8,root=JSON.parse(read(16,h.readUInt32LE(12)));
  function emitted(prefix){
    const p=target(prefix),steps=p.prefix.split('/'),start=steps.pop();
    const files=steps.reduce((o,k)=>o.files[k],root).files;
    const item=files[Object.keys(files).find(k=>k.startsWith(start)&&k.endsWith('.js'))];
    let code=read(base+Number(item.offset),item.size).toString();
    for(const change of p.rules){assert.equal(code.split(change.from).length-1,change.count);code=code.split(change.from).join(change.to)}
    assert.equal(require('node:crypto').createHash('sha256').update(code).digest('hex'),p.updated);
    return code;
  }
  const providerUI=emitted('/ProviderSettings-');
  for(const prefix of ['/useMessageActivityState-','/useMessageListRenderConfig-']){
    const code=emitted(prefix);
    const ChatMarkdown='CherryChatMarkdown';
    const render=new Function('useTranslation','import_jsx_runtime','ChatMarkdown',code.slice(code.indexOf('var RetryStatusBlock = '),code.indexOf('var RetryStatusBlock_default ='))+'return RetryStatusBlock;')(()=>({t:s=>s}),{jsx,jsxs:jsx},ChatMarkdown);
    const text='## 预览\n\n| 列 | 值 |\n|---|---|\n| A | **B** |';
    const result=render({data:{state:'preview',text},partId:'retry:unique'});
    assert.equal(result.tag,ChatMarkdown);assert.equal(result.props.block.id,'retry-preview-retry:unique');assert.equal(result.props.block.content,text);assert.equal(result.props.block.status,'streaming');assert.equal(result.props.linkifyFilePaths,true);
    assert.equal(render({data:{state:'settled'},partId:'retry:unique'}),null);
    const trace={firstAt:50000,history:[{at:50000,wait:3000,n:1,why:'tool-input',kind:'safe',http:500,keyNo:1,nextNo:1,total:3},{at:55000,wait:15000,n:2,why:'limited',kind:'cooldown',http:429,keyNo:1,nextNo:2,total:3}]};
    const live=render({data:{state:'retrying',cherry:trace},partId:'retry'});assert.equal(live.tag.name,'CherryRetryLine');assert.equal(live.props.details,trace);
    const timers=new Map(),hooks=[];let now=55000,cursor=0,dispose=null;
    const runtime={createElement:(tag,props,...children)=>({tag,props,children}),useState(initial){const k=cursor++;if(!(k in hooks))hooks[k]=initial;return [hooks[k],value=>hooks[k]=typeof value==='function'?value(hooks[k]):value]},useEffect(fn){if(!dispose)dispose=fn()}};
    const makeLine=new Function('import_react','useTranslation','RefreshCw','Date','setTimeout','clearTimeout',code.slice(code.indexOf('function CherryRetryLine('),code.indexOf('var RetryStatusBlock_default ='))+'return CherryRetryLine;')(runtime,()=>({i18n:{language:'zh-CN'}}),'RefreshCw',{now:()=>now},(fn,ms)=>{const id={};timers.set(id,{fn,ms});return id},id=>timers.delete(id));
    const panel=()=>{cursor=0;return makeLine(live.props)};
    const advance=ms=>{now+=ms;assert.equal(timers.size,1);const [id,event]=[...timers][0];timers.delete(id);event.fn()};
    const button=panel().children[0];assert.equal(button.props['aria-expanded'],false);assert.match(button.props['aria-label'],/请求限流 \(429\).*冷却.*第 2 次重试.*准备切换 Key 1 → 2.*共 3 把.*15 秒后发送/);
    const saved=trace.history[1];for(const [why,label] of [['shared-quota',/额度等待/],['tool-route',/工具协议不兼容.*已选 Responses/],['key-changed',/密钥已变更/]]){trace.history[1]={...saved,why,wire:why==='tool-route'?'responses-config':undefined};assert.match(panel().children[0].props['aria-label'],label)}trace.history[1]={...saved,why:'empty',http:0};assert.match(panel().children[0].props['aria-label'],/空回复/);trace.history[1]=saved;
    trace.history[1]={...saved,total:0,keyNo:0,nextNo:0};assert.match(panel().children[0].props['aria-label'],/Key 池未知/);trace.history[1]=saved;
    button.props.onClick();assert.equal(panel().children[0].props['aria-expanded'],true);assert.match(JSON.stringify(panel()),/工具参数断流/);
    advance(14400);assert.match(panel().children[0].props['aria-label'],/0\.6 秒/);advance(600);assert.match(panel().children[0].props['aria-label'],/准备发送/);
    trace.history[1]={...saved,startedAt:now};assert.match(panel().children[0].props['aria-label'],/已切换至 Key 2.*等待响应/);
    trace.history[1]={...saved,http:503,kind:'race',why:'busy',wait:2200,n:9,total:66,keyNo:6,nextNo:7};
    const view=JSON.stringify(panel());assert.match(view,/PVP · 2\.2 秒/);assert.doesNotMatch(view,/PVP · 3 秒/);assert.match(view,/准备切换 Key 6 → 7/);
    trace.history[1]={...trace.history[1],startedAt:now};assert.match(panel().children[0].props['aria-label'],/已切换至 Key 7.*共 66 把.*等待响应/);
    trace.history[1]={...saved,n:0};assert.match(panel().children[0].props['aria-label'],/首次请求/);trace.history[1]=saved;
    dispose();assert.equal(timers.size,0);dispose=null;now=350000;assert.match(JSON.stringify(panel()),/5 分钟/);dispose();assert.equal(timers.size,0);
  }
  const agentSchema=emitted('/AgentSessionMessageService-');assert(agentSchema.includes('zod.literal("preview")'));assert(agentSchema.includes('cherry:zod.object({firstAt:zod.number()'));assert(agentSchema.includes('.min(1).max(6)'));assert(agentSchema.includes('startedAt:zod.number().optional()'));fs.closeSync(fd);
  console.log('Two renderers: 429 mode toggle, countdown, expand/collapse, long wait and timer disposal PASS');
  const body=providerUI.slice(providerUI.indexOf('function setEndpointBaseUrl('),providerUI.indexOf('// src/renderer/pages/settings/ProviderSettings/ConnectionSettings/ApiHost.tsx'));
  const slots=[],effects=[],writes=[],alerts=[],focused=[];let cursor=0,closed=0,synced=0,uid=0;
  const React={createElement:(type,props,...children)=>jsx(type,{...props,children:children.length===1?children[0]:children}),useCallback:fn=>fn,useMemo:fn=>fn(),useEffect:fn=>effects.push(fn),
    useRef(value){const i=cursor++;return slots[i]??={current:value}},
    useState(init){const i=cursor++;if(!(i in slots))slots[i]=typeof init==='function'?init():init;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v}]}};
  const provider={defaultChatEndpoint:'responses',endpointConfigs:{responses:{baseUrl:'https://initial.invalid',metadata:'keep'},image:{baseUrl:'https://img.invalid'}},settings:{extraHeaders:{'X-Test':'keep'}}};
  const ctx={import_react:React,import_jsx_runtime:{jsx,jsxs:jsx,Fragment:'Fragment'},useTranslation:()=>({t:s=>s}),useProvider:()=>({provider,updateProvider:async p=>writes.push(p)}),getProviderHostTopology:p=>({primaryEndpoint:p.defaultChatEndpoint}),useProviderModelSync:()=>({syncProviderModels:async()=>synced++}),
    ENDPOINT_TYPE:{OPENAI_CHAT_COMPLETIONS:'chat',OPENAI_RESPONSES:'responses',GOOGLE_GENERATE_CONTENT:'google',ANTHROPIC_MESSAGES:'anthropic',OPENAI_IMAGE_GENERATION:'image',OPENAI_IMAGE_EDIT:'edit'},
    trim:s=>s.trim(),isEmpty:o=>!Object.keys(o).length,validateApiHost:s=>s.startsWith('https://'),loggerService:{withContext:()=>({error:e=>{throw Error(e)}})},v4:()=>String(++uid),requestAnimationFrame:fn=>fn(),document:{getElementById:id=>({focus:()=>focused.push(id)})},toast:{success(){},error:v=>alerts.push(v)},cn:()=>'',drawerClasses:{},fieldClasses:{},customHeaderDrawerClasses:{}};
  for(const k of 'ProviderSettingsDrawer ProviderActions Button Label HelpTooltip Badge InputGroup InputGroupInput ProviderImageEndpointFields Plus Tooltip Braces List Trash2'.split(' '))ctx[k]=k;
  const view=new Function(...Object.keys(ctx),body+'\nreturn ProviderCustomHeaderDrawer;')(...Object.values(ctx));
  function render(open=true){cursor=0;const tree=view({providerId:'mock',open,onClose:()=>closed++});for(const effect of effects.splice(0))effect();return tree}
  function nodes(o){if(Array.isArray(o))return o.flatMap(nodes);if(!o?.props)return [];return [o,...nodes(o.props.children),...nodes(o.props.footer)]}
  function select(match){const el=nodes(render()).find(match);assert(el,'Missing UI: '+match.toString());return el.props}
  const toggle=()=>select(x=>x.props['aria-expanded']!==undefined);
  const click=label=>select(x=>x.tag==='Button'&&x.props.children===label).onClick();
  const field=()=>select(x=>x.props.id==='provider-request-config-endpoint-chat');
  render();assert.equal(toggle()['aria-expanded'],false);toggle().onClick();assert.equal(toggle()['aria-expanded'],true);
  const choices=select(x=>x.props.role==='group').children;assert.equal(choices.length,3);assert(!choices.some(x=>x.props.children.includes('openai_responses')));
  toggle().onClick();assert.equal(toggle()['aria-expanded'],false);toggle().onClick();click('OpenAI Chat Completions');assert.equal(field().value,'');assert.equal(focused.at(-1),'provider-request-config-endpoint-chat');assert.equal(toggle()['aria-expanded'],false);
  field().onChange({target:{value:'https://discard.invalid'}});click('common.cancel');assert.equal(closed,1);assert.equal(writes.length,0);
  render(false);render();assert(!nodes(render()).some(x=>x.props.id==='provider-request-config-endpoint-chat'));
  toggle().onClick();click('OpenAI Chat Completions');field().onChange({target:{value:'bad'}});click('common.save');assert.equal(writes.length,0);assert.equal(alerts.length,1);
  field().onChange({target:{value:'https://chat.invalid'}});toggle().onClick();assert.equal(select(x=>x.props.role==='group').children.length,2);toggle().onClick();
  click('common.save');await Promise.resolve();assert.equal(writes.length,1);assert.equal(writes[0].defaultChatEndpoint,'responses');assert.equal(writes[0].endpointConfigs.chat.baseUrl,'https://chat.invalid');assert.deepEqual(writes[0].endpointConfigs.responses,provider.endpointConfigs.responses);assert.deepEqual(writes[0].endpointConfigs.image,provider.endpointConfigs.image);assert.deepEqual(writes[0].providerSettings.extraHeaders,provider.settings.extraHeaders);assert.equal(synced,0);
  console.log('Both preview renderers and endpoint drawer: open, close, select, focus, cancel, validate, save with existing default and headers PASS');
  // Use only the compiled renderer and local, non-routable fixtures. Do not load user data.
  const batch=providerUI.slice(providerUI.indexOf('function cherryProtocolPlan('),providerUI.indexOf('function ProviderList({ selectedProviderId'));
  assert(batch.includes('function CherryProtocolPanel('));assert(providerUI.includes('createElement(CherryProtocolBatch,{providers,disabled:dragging})'));
  const mk=(id,primary='responses',configs={responses:{baseUrl:'https://a.invalid'},image:{baseUrl:'https://image.invalid'}})=>({id,defaultChatEndpoint:primary,endpointConfigs:configs,isEnabled:true,name:'Demo '+id,authType:'api-key'});
  const db=new Map(),calls=[],stateRows=[mk('one'),mk('other','responses',{responses:{baseUrl:'https://b.invalid/v1/'},chat:{baseUrl:'https://different.invalid'}}),mk('third','anthropic',{anthropic:{baseUrl:'https://other.invalid'},responses:{baseUrl:'https://c.invalid'}}),{...mk('disabled'),isEnabled:false},mk('fail')];
  for(const p of stateRows)db.set(p.id,structuredClone(p));
  const saved=async(id,patch)=>{if(id==='fail')throw Error('simulated update failure');assert.deepEqual(Object.keys(patch).filter(x=>!['endpointConfigs','defaultChatEndpoint'].includes(x)),[]);calls.push([id,patch]);Object.assign(db.get(id),structuredClone(patch))};
  const readProviderFixture=async id=>structuredClone(db.get(id)),preset=async()=>({endpointConfigs:null});
  const scope={...ctx,Input:'Input',getFancyProviderName:p=>p.name,isProviderSettingsListVisibleProvider:p=>p.id!=='hidden',isCherryAIProvider:p=>p.id==='managed',isLoginBasedProvider:p=>p.id==='login',useProviderActions:()=>({updateProviderById:saved}),useInvalidateCache:()=>async()=>{},dataApiService:{get:async(url,opts)=>{assert(url.startsWith('/providers/'));const [, ,id,suffix]=url.split('/');if(suffix){assert.equal(suffix,'preset');assert.deepEqual(opts.query.fields,['endpointConfigs']);return preset(id)}return readProviderFixture(id)}}};
  const {plan,apply,panel}=new Function(...Object.keys(scope),batch+'\nreturn {plan:cherryProtocolPlan,apply:cherryProtocolApply,panel:CherryProtocolPanel}')(...Object.values(scope));
  const change=(p,mode='switch',target='chat',drop=false)=>plan(p,mode,target,drop);
  for(const id of ['managed','hidden','login'])assert.equal(change(mk(id)),null);
  assert.equal(change({...mk('aws'),authType:'iam-aws'}),null);
  assert.equal(change(stateRows[2]).patch,undefined);
  const example=change(stateRows[0]);assert.equal(example.patch.defaultChatEndpoint,'chat');assert.equal(example.patch.endpointConfigs.chat.baseUrl,'https://a.invalid');
  assert.deepEqual(example.patch.endpointConfigs.responses,stateRows[0].endpointConfigs.responses);assert.deepEqual(example.patch.endpointConfigs.image,stateRows[0].endpointConfigs.image);assert(!stateRows[0].endpointConfigs.chat);
  assert.deepEqual(change(stateRows[1]).patch,{defaultChatEndpoint:'chat'});
  assert.equal(change(stateRows[0],'default').patch,undefined);assert.deepEqual(change(stateRows[1],'default').patch,{defaultChatEndpoint:'chat'});
  const justChat=mk('c','chat',{chat:{baseUrl:'https://c.invalid/path/v1/'}});
  const reverse=change(justChat,'switch','responses',true);assert.equal(reverse.patch.endpointConfigs.responses.baseUrl,'https://c.invalid/path/v1/');assert(!reverse.patch.endpointConfigs.chat);
  for(const addr of ['https://x.invalid/v1/responses','https://x.invalid/#','https://x.invalid/api?demo=1','bad','https://x.invalid/chat/completions/'])assert(!change(mk('s','responses',{responses:{baseUrl:addr}})).patch);
  assert(!change(stateRows[0],'delete','responses').patch);
  const del=change(stateRows[1],'delete','responses');assert.equal(del.patch.defaultChatEndpoint,'chat');assert(!del.patch.endpointConfigs.responses);
  const delAction={mode:'delete',target:'responses',drop:false};
  assert.match(await apply(del,delAction,readProviderFixture,async()=>({endpointConfigs:{responses:{}}}),saved),/内置/);
  assert.match(await apply(del,delAction,readProviderFixture,async()=>({}),saved),/无法核实/);
  assert.match(await apply(del,delAction,async()=>mk('other'),preset,saved),/变化/);assert.equal(calls.length,0);
  const dbOne=db.get('one');dbOne.endpointConfigs.image.baseUrl='https://later.invalid';
  slots.length=0;const page=()=>{cursor=0;const result=panel({providers:stateRows,close:()=>{}});for(const f of effects.splice(0))f();return nodes(result)};
  const button=name=>{const el=page().find(n=>n.props.children===name&&n.props.onClick);assert(el,'missing '+name);return el.props};
  const checks=()=>page().filter(n=>n.tag==='input'&&n.props.type==='checkbox'&&!n.props['aria-label']);
  checks()[2].props.onChange({target:{checked:true}});checks()[1].props.onChange({target:{checked:true}});
  assert.equal(page().filter(n=>n.props['aria-label']&&n.props.checked).length,3);assert.equal(calls.length,0);
  button('预览变更').onClick();button('返回').onClick();assert.equal(calls.length,0);
  button('预览变更').onClick();const confirm=button('确认切换协议').onClick;await Promise.all([confirm(),confirm()]);
  assert.deepEqual(calls.map(x=>x[0]),['one','other']);assert.equal(db.get('one').endpointConfigs.image.baseUrl,'https://later.invalid');assert.equal(db.get('one').endpointConfigs.chat.baseUrl,'https://a.invalid');assert.equal(db.get('other').endpointConfigs.chat.baseUrl,'https://different.invalid');assert.equal(db.get('disabled').defaultChatEndpoint,'responses');assert.equal(db.get('third').defaultChatEndpoint,'anthropic');
  assert(page().some(n=>n.props.children==='写入或核对失败，请检查'));
  const fixed=async()=>[{id:'pinned',endpointTypes:['responses']}];const count=calls.length;
  assert.match(await apply(change(db.get('other'),'delete','responses'),delAction,readProviderFixture,preset,saved,fixed),/固定协议/);assert.equal(calls.length,count);
  assert.match(await apply(change(db.get('other'),'delete','responses'),delAction,readProviderFixture,preset,saved,async()=>undefined),/跳过/);assert.equal(calls.length,count);
  assert.equal(await apply(change(db.get('other'),'delete','responses'),delAction,readProviderFixture,preset,saved,async()=>[]),'已完成');assert(!db.get('other').endpointConfigs.responses);
  console.log('Batch protocol panel: switch both ways, unchanged Base URL, preview, optional removal, defaults, protected items, stale edits, mixed errors, duplicate clicks PASS');
}
verifyEndpointDrawer().catch(error=>{console.error(error);process.exitCode=1});
