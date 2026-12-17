'use strict';
// Standalone offline regression: same function injection and React/API contracts as drawer.cjs and verify-ui.cjs.
// Only this module's source and synthetic providers are used; no archive or generated rules are required.
const assert=require('node:assert/strict');
const batch=Object.values(require('./modules/protocols.cjs')).map(fn=>fn.toString()).join('\n');
const scope={
  ENDPOINT_TYPE:{OPENAI_CHAT_COMPLETIONS:'chat',OPENAI_RESPONSES:'responses',ANTHROPIC_MESSAGES:'anthropic',GOOGLE_GENERATE_CONTENT:'google'},
  getProviderHostTopology:p=>({primaryEndpoint:p.defaultChatEndpoint}),validateApiHost:s=>s.startsWith('https://'),
  getFancyProviderName:p=>p.name,isProviderSettingsListVisibleProvider:p=>p.id!=='hidden',isCherryAIProvider:p=>p.id==='managed',isLoginBasedProvider:p=>p.id==='login'
};
function mount(extra={}){
  const ctx={...scope,...extra};
  return new Function(...Object.keys(ctx),batch+'\nreturn {plan:cherryProtocolPlan,apply:cherryProtocolApply,panel:CherryProtocolPanel}')(...Object.values(ctx));
}
const {plan,apply}=mount();
const switchDrop={mode:'switch',target:'chat',drop:true},del={mode:'delete',target:'responses',drop:false};
const change=(p,a,view=false)=>plan(p,a.mode,a.target,a.drop,view);
const preset=async()=>({endpointConfigs:null});
function mk(primary='responses'){
  return {id:'mock/one',name:'Demo',defaultChatEndpoint:primary,authType:'api-key',isEnabled:true,settings:{extraHeaders:{test:'private-header'}},
    endpointConfigs:{
      responses:{baseUrl:'https://private-user:private-pass'+'@source.invalid:8443/private-path?private-query=1#private-fragment',headers:{test:'private-header'}},
      chat:{baseUrl:'https://target.invalid:9443/private-target?private-param#private-anchor',metadata:{keep:true}},
      image:{baseUrl:'https://image.invalid'},edit:{baseUrl:'https://edit.invalid'}
    }};
}
function fixture(p=mk()){
  const db=structuredClone(p),writes=[];
  const read=async id=>{assert.equal(id,p.id);return structuredClone(db)};
  const save=async(id,patch)=>{
    assert.equal(id,p.id);assert(Object.keys(patch).every(k=>['endpointConfigs','defaultChatEndpoint'].includes(k)));
    writes.push(structuredClone(patch));Object.assign(db,structuredClone(patch));
  };
  return {db,writes,read,save};
}
// Hold the actual model request open. Each provider read returns an independent snapshot, not a live reference.
async function duringModels(p,action,edit,view=false){
  const {db,writes,read,save}=fixture(p);
  let enter,release;
  const started=new Promise(resolve=>enter=resolve),blocked=new Promise(resolve=>release=resolve);
  const pending=apply(change(p,action,view),action,read,preset,save,id=>{enter(id);return blocked});
  assert.equal(await Promise.race([started,pending]),p.id);assert.equal(writes.length,0);
  edit(db);const edited=structuredClone(db);
  release([{id:'auto'},{id:'safe',endpointTypes:['chat']}]);
  const result=await pending;
  return {db,writes,edited,result};
}
async function verifyConcurrentEdits(){
  for(const action of [switchDrop,del]){
    for(const edit of [
      p=>p.endpointConfigs.responses.baseUrl+='-changed', // same host, different private URL
      p=>p.endpointConfigs.responses.headers.test='new',
      p=>p.endpointConfigs.chat.metadata.keep=false,
      p=>p.defaultChatEndpoint='chat',
      p=>p.presetProviderId='new-preset'
    ]){
      const {result,writes,db,edited}=await duringModels(mk(),action,edit,action===switchDrop);
      assert.match(result,/配置已变化/);assert.equal(writes.length,0);assert.deepEqual(db,edited);
    }
    const {result,db,writes,edited}=await duringModels(mk(),action,p=>{
      p.endpointConfigs.image={baseUrl:'https://new.invalid',settings:{keep:1}};
      delete p.endpointConfigs.edit;p.endpointConfigs.audio={metadata:{keep:2}};
      p.settings.extraHeaders.test='concurrent';
    },action===del);
    assert.equal(result,'已完成');delete edited.endpointConfigs.responses;edited.defaultChatEndpoint='chat';
    assert.deepEqual(db,edited);assert.deepEqual(writes,[{defaultChatEndpoint:'chat',endpointConfigs:edited.endpointConfigs}]);
  }
  const copy=mk();delete copy.endpointConfigs.chat;copy.endpointConfigs.responses.baseUrl='https://copy.invalid/private-base/v1';
  const added=await duringModels(copy,switchDrop,p=>p.endpointConfigs.chat={baseUrl:'https://added.invalid'});
  assert.match(added.result,/配置已变化/);assert.equal(added.writes.length,0);assert.deepEqual(added.db,added.edited);
  const merged=await duringModels(copy,switchDrop,p=>p.endpointConfigs.image.baseUrl='https://edited.invalid',true);
  assert.equal(merged.result,'已完成');assert.deepEqual(merged.db.endpointConfigs.chat,{baseUrl:copy.endpointConfigs.responses.baseUrl});
  assert.equal(merged.db.endpointConfigs.image.baseUrl,'https://edited.invalid');assert(!merged.db.endpointConfigs.responses);
}
async function verifyGuards(){
  for(const action of [switchDrop,del]){
    const p=mk(),{db,writes,read,save}=fixture(p),row=change(p,action);
    const attempt=(getPreset,models)=>apply(row,action,read,getPreset,save,models);
    for(const value of [null,{}, {endpointConfigs:undefined},{endpointConfigs:[]},{endpointConfigs:'bad'},{endpointConfigs:{responses:{}}}]){
      assert.match(await attempt(async()=>value,async()=>[]),/预设|内置/);
    }
    for(const value of [undefined,{},[null],[[]],[{endpointTypes:'responses'}],[{endpointTypes:[{}]}],[{endpointTypes:[' responses ']}],[{providerId:'other'}]]){
      assert.match(await attempt(preset,async()=>value),/无法核实模型/);
    }
    assert.match(await attempt(preset,async()=>[{id:'fixed',isEnabled:false,endpointTypes:['chat','responses']}]),/固定协议/);
    assert.match(await attempt(preset,async()=>{throw Error('private-error')}),/^读取失败，已跳过$/);
    let reads=0;
    assert.match(await apply(row,action,async id=>{if(++reads===2)throw Error('private-error');return read(id)},preset,save,async()=>[]),/^读取失败，已跳过$/);
    assert.equal(writes.length,0);assert.deepEqual(db,p);
    assert.match(await apply(row,action,read,preset,async()=>{},async()=>[]),/默认协议未核实/);
  }
  for(const url of ['https://user:pass'+'@api.invalid','https://api.invalid/?','https://api.invalid/#','https://api.invalid/v1/responses','https://[bad']){
    const p=mk();delete p.endpointConfigs.chat;p.endpointConfigs.responses.baseUrl=url;assert(!change(p,switchDrop).patch);
  }
}
function drawer(p,models=async()=>[]){
  const {writes,db,read,save}=fixture(p),slots=[],effects=[];let cursor=0;
  const React={createElement:(tag,props,...children)=>({tag,props:{...props,children:children.length===1?children[0]:children}}),
    useMemo:fn=>fn(),useEffect:fn=>effects.push(fn),useRef(value){const i=cursor++;return slots[i]??={current:value}},
    useState(init){const i=cursor++;if(!(i in slots))slots[i]=init;return [slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v}]}};
  const {panel}=mount({import_react:React,Input:'Input',Button:'Button',ProviderSettingsDrawer:'ProviderSettingsDrawer',
    useProviderActions:()=>({updateProviderById:save}),useInvalidateCache:()=>async()=>{},
    dataApiService:{get:async(url,opts)=>{
      if(url==='/models'){assert.deepEqual(opts.query,{providerId:p.id});return models(db)}
      const path='/providers/'+encodeURIComponent(p.id);
      if(url===path+'/preset'){assert.deepEqual(opts.query.fields,['endpointConfigs']);return preset()}
      assert.equal(url,path);return read(p.id);
    }}});
  function nodes(o){if(Array.isArray(o))return o.flatMap(nodes);if(!o?.props)return [];return [o,...nodes(o.props.children),...nodes(o.props.footer)]}
  function page(){cursor=0;const tree=panel({providers:[p],close(){}});for(const fn of effects.splice(0))fn();return nodes(tree)}
  function button(name){const node=page().find(x=>x.props.onClick&&x.props.children===name);assert(node&&!node.props.disabled,name);return node.props.onClick}
  const field=()=>page().find(x=>x.tag==='Input').props;
  const search=value=>field().onChange({target:{value}});
  const row=()=>page().find(x=>x.props['aria-label']===p.name)?.props;
  const drop=()=>page().find(x=>x.tag==='label'&&x.props.children[1]==='同时删除原协议端点').props.children[0].props.onChange({target:{checked:true}});
  const preview=()=>{assert.equal(row().disabled,false);row().onChange();button('预览变更')();assert.equal(writes.length,0)};
  const check=(...expected)=>{
    const ui=page();assert.doesNotMatch(JSON.stringify([ui,slots]),/https?:|private-|image\.invalid|edit\.invalid/);
    for(const label of expected)assert(ui.some(x=>x.props.children===label),'Missing: '+label);
  };
  return {writes,db,page,button,search,row,drop,preview,check};
}
async function verifyPanel(){
  const p=mk(),ui=drawer(p);
  const hosts=['源 Responses · source.invalid:8443','目标 OpenAI · target.invalid:9443'];
  ui.check('默认 Responses',...hosts);
  for(const key of [' SOURCE.INVALID:8443 ','target.INVALID','Demo','responses']){ui.search(key);assert(ui.row())}
  for(const key of ['private-path','private-query','private-user','private-pass','private-header','private-target','private-anchor','image.invalid']){ui.search(key);assert(!ui.row())}
  ui.search('');ui.preview();ui.check('默认 Responses → OpenAI',...hosts);
  ui.button('返回')();assert.equal(ui.writes.length,0);ui.button('预览变更')();
  const confirm=ui.button('确认切换协议');await Promise.all([confirm(),confirm()]);
  ui.check('默认 OpenAI','已完成',...hosts);assert.deepEqual(ui.writes,[{defaultChatEndpoint:'chat'}]);assert.deepEqual(p,mk());
  const pinned=drawer(p,async()=>[{id:'fixed',endpointTypes:['responses']}]);
  pinned.drop();pinned.preview();await pinned.button('确认切换并删除原端点')();
  pinned.check('有模型使用该固定协议，已跳过','预览时默认 Responses',...hosts);assert.equal(pinned.writes.length,0);
  const drop=drawer(p,async db=>{db.endpointConfigs.image.baseUrl='https://concurrent.invalid';return []});
  drop.drop();drop.preview();drop.check('默认 Responses → OpenAI',...hosts);await drop.button('确认切换并删除原端点')();
  drop.check('默认 OpenAI','已完成','已删除 Responses · source.invalid:8443',hosts[1]);
  assert.equal(drop.db.endpointConfigs.image.baseUrl,'https://concurrent.invalid');assert(!drop.db.endpointConfigs.responses);
  const reverse=drawer(mk('chat'));reverse.button('Responses')();reverse.preview();
  reverse.check('默认 OpenAI → Responses','源 OpenAI · target.invalid:9443','目标 Responses · source.invalid:8443');
  await reverse.button('确认切换协议')();reverse.check('默认 Responses','已完成');
  const third=mk('anthropic');third.endpointConfigs.anthropic={baseUrl:'https://third.invalid/private-third'};
  const defaults=drawer(third);defaults.button('设为默认')();defaults.preview();defaults.check('默认 Anthropic → OpenAI','源 Anthropic · third.invalid',hosts[1]);
  await defaults.button('确认设为默认')();defaults.check('默认 OpenAI','已完成');assert.deepEqual(defaults.writes,[{defaultChatEndpoint:'chat'}]);
  const keep=drawer(third);keep.button('删除端点')();keep.preview();keep.check('默认 Anthropic（不变）','删除 OpenAI · target.invalid:9443','保留 Anthropic · third.invalid');
  await keep.button('确认删除端点')();keep.check('默认 Anthropic','已完成','已删除 OpenAI · target.invalid:9443');
  assert(!('defaultChatEndpoint' in keep.writes[0]));assert.equal(keep.db.defaultChatEndpoint,'anthropic');
  const remove=drawer(p);remove.button('删除端点')();remove.button('Responses')();remove.preview();
  remove.check('默认 Responses → OpenAI','删除 Responses · source.invalid:8443','保留 OpenAI · target.invalid:9443');
  await remove.button('确认删除端点')();remove.check('默认 OpenAI','已完成','已删除 Responses · source.invalid:8443','保留 OpenAI · target.invalid:9443');
  const stale=drawer(p,async db=>{db.endpointConfigs.chat.baseUrl+='-changed';return []});
  stale.button('删除端点')();stale.button('Responses')();stale.preview();await stale.button('确认删除端点')();
  stale.check('配置已变化，已跳过','预览时默认 Responses');assert.equal(stale.writes.length,0);assert(!stale.page().some(x=>x.props.children==='默认 OpenAI'));
  const copy=mk();delete copy.endpointConfigs.chat;copy.endpointConfigs.responses.baseUrl='https://copy.invalid/private-base/v1';
  const create=drawer(copy);create.preview();create.check('源 Responses · copy.invalid','目标 OpenAI · copy.invalid');
  await create.button('确认切换协议')();create.check('默认 OpenAI','已完成','目标 OpenAI · copy.invalid');
}
async function verify(){
  await verifyConcurrentEdits();await verifyGuards();await verifyPanel();
  console.log('Offline protocol regressions PASS: model-wait races, endpoint merge, preset/model guards, host privacy/search, preview and verified defaults.');
}
verify();
