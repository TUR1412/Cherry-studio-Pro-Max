'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {stockFile,unpack,sha}=require('./modules/archive.cjs');
const u=unpack(fs.readFileSync(stockFile(process.argv[2])));
const {parts}=require('./Rules.json');
function emitted(prefix){
  const part=parts.find(p=>p.prefix.endsWith(prefix));
  const path=[...u.files.keys()].find(f=>f.startsWith(part.prefix)&&f.endsWith('.js')&&sha(u.text(f))===part.stock);
  let code=u.text(path);
  for(const r of part.rules){assert.equal(code.split(r.from).length,r.count+1);code=code.split(r.from).join(r.to)}
  assert.equal(sha(code),part.updated);return code;
}
const slice=(s,start,end)=>{const a=s.indexOf(start),b=s.indexOf(end,a+1);assert(a>=0&&b>a,start);return s.slice(a,b)};
const main=emitted('/main.js'),model=emitted('/ModelService-'),hook=emitted('/useProvider-'),drawer=emitted('/ProviderSettings-');
const health='chat.retry.local_health_v2',auto='chat.retry.local_auto_pause_v2';
const store={[health]:[],[auto]:true};
let seq=0,commits=0,rolledBack=false,failDb=false,managed=false;
const prefs={get:k=>store[k],async set(k,v){store[k]=structuredClone(v)}};
const row={providerId:'demo',apiKeys:[{id:'A',key:'fixture-0000',label:'local',isEnabled:true},{id:'B',key:'fixture-1111',isEnabled:false}]};
const tx={select(){return this},from(){return this},where(){return this},limit(){return this},all(){return [row]},update(){return this},set({apiKeys}){row.apiKeys=apiKeys;return this},returning(){return this}};
const db={transaction(fn){const old=structuredClone(row.apiKeys);try{const r=fn(tx);if(failDb)throw Error('fixture IO failure');commits++;return r}catch(e){rolledBack=true;row.apiKeys=old;throw e}},select:()=>tx};
const fake={require_Application:{application:{get:k=>k==='DbService'?{getDb:()=>db}:prefs}},require_message:{userProviderTable:{providerId:1},eq:()=>0},require_v4:{v4:()=>String(++seq)},assertProviderAvailable:(r,p)=>assert.equal(r.providerId,p),assertManagedCherryProviderMutationAllowed:()=>{if(managed)throw Error('managed provider')},logger$1:{info(){}},rowToRuntimeProvider:r=>({id:r.providerId}),normalizeApiKeyEntries:r=>structuredClone(r)};
const build=(env,code)=>new Function(...Object.keys(env),code)(...Object.values(env));
const svc=build(fake,slice(model,'function cherryKeyToken(','var ProviderService = class {')+`\nconst providerService={
${slice(model,'cherryAppendKeys(providerId,keys,enable){return','\n\trethrowOrderError(')},
${slice(model,'getApiKeys(providerId, options = {}) {','\n\t/**')},
${slice(model,'replaceApiKeys(providerId, apiKeys) {','\n\t/**')},
${slice(model,'updateApiKey(providerId, keyId, updates) {','\n\t/**')},
${slice(model,'deleteApiKey(providerId, keyId) {','\n\t/**')}
};\n`+slice(model,'function createLocalHealth(service, preferences) {','providerService.cherryHealth = createLocalHealth(')+'\nproviderService.cherryHealth=createLocalHealth(providerService,()=>require_Application.application.get("PreferenceService"));return providerService');
const guards=slice(main,'function cherryDropHistory(','var AddProviderApiKeySchema =');
const handlers=build({...fake,require_ModelService:{providerService:svc},UpdateApiKeySchema:{parse:x=>x}},guards+'\nreturn {'+slice(main,'"/providers/:providerId/api-keys": {','"/providers/:providerId/auth-config":')+slice(main,'"/providers/:providerId/api-keys/:keyId": {','"/providers/:id/order":')+'}');
const ipc=build({},guards+'\nreturn async function(key,value){'+slice(main,"if(key==='chat.retry.local_health_v2'&&value?.cherryHistory==='clear')",'\n\t\t});')+'}').bind(prefs);
const use=build({import_react:{useCallback:fn=>fn},providerRefreshPaths:()=>[],useMutation:(method,path)=>({trigger:arg=>handlers[path][method](arg)})},slice(hook,'function useProviderMutations(providerId) {','function useProviderAuthConfig(providerId) {')+'return useProviderMutations;');
const mutations=use('demo');
const ui=slice(drawer,'function cherryKeyToken(','function keyOverview(');
const {cherryImportPlan:plan}=build({},ui+'\nreturn {cherryImportPlan};');
const service=svc.cherryHealth,receipt=id=>{const r={id,attribution:'matched'};service.bind('demo',r);return r};
function view(){
  const h=(tag,props,...children)=>({tag,props:props??{},children});
  const slots=[],reports=[];let index=0,cleanup,submits=0,closed=false;
  const react={createElement:h,useRef:v=>slots[index++]??={current:v},useState:v=>{const i=index++;if(!(i in slots))slots[i]=v;return [slots[i],x=>slots[i]=x]},useLayoutEffect:fn=>{cleanup??=fn()}};
  const component=build({import_react:react,Button:'Button'},ui+'return CherryImportKeys');
  const props={providerId:'demo',entries:row.apiKeys,submit:async(...args)=>{submits++;return mutations.cherryImportKeys(...args)},persist:fn=>fn(),complete:msg=>reports.push(msg),close:()=>{closed=true}};
  const render=()=>{index=0;return component(props)};
  const nodes=x=>!x?.tag?[]:[x,...x.children.flatMap(nodes)];
  const find=f=>nodes(render()).find(f)?.props;
  const button=label=>find(x=>x.tag==='Button'&&x.children[0]===label);
  const input=find(x=>x.tag==='textarea'),el={value:''};input.ref.current=el;
  return {props,render,find,button,reports,clear:()=>cleanup(),submits:()=>submits,closed:()=>closed,el,paste:txt=>{el.value=txt;input.onChange({currentTarget:el})},file:(file)=>find(x=>x.props.type==='file').onChange({currentTarget:{value:'',files:[file]}})};
}
async function run(){
  assert(drawer.includes("'一键导入'"));assert(drawer.includes("'一键管理'"));assert(drawer.includes('cherryImportKeys } = useProviderMutations(providerId)'));
  assert(drawer.includes('submit:cherryImportKeys'));assert(drawer.includes('await deleteApiKey(id,check)'));
  const batch=Array.from({length:231},(_,i)=>'fixture-batch-'+i);
  const raw='\uFEFFfixture-0000\r\nfixture-1111\n\n'+batch.join('\r\n')+'\nfixture-batch-0\nshort\nhttps://invalid.test\nkey: invalid';
  const parsed=plan(raw,row.apiKeys);assert.deepEqual(parsed.keys,batch);assert.equal(parsed.summary.present,2);assert.equal(parsed.summary.invalid,3);assert.equal(parsed.summary.duplicate,1);
  for(const bad of ['a'.repeat(1048577),Array(1001).fill('fixture-aa').join('\n')])assert(plan(bad,[]).error);
  const input=view();input.paste(raw);assert(input.button('确认导入 231 把'));assert.equal(commits,0);assert(!JSON.stringify(input.render(),(key,value)=>key==='ref'?undefined:value).includes('fixture-batch'));assert.equal(input.el.value,raw);
  input.find(n=>n.props.type==='checkbox').onChange({currentTarget:{checked:false}});
  const ticket=service.ticket('demo','A');
  row.apiKeys.push({id:'C',key:batch[0],isEnabled:true});
  const before=structuredClone(row.apiKeys),go=input.button('确认导入 231 把').onClick;
  await Promise.all([go(),go()]);await go();assert.equal(input.submits(),1);assert.equal(commits,1);assert.equal(input.el.value,'');
  assert.equal(row.apiKeys.length,233);assert.deepEqual(row.apiKeys.slice(0,3),before);assert(row.apiKeys.slice(3).every(k=>!k.isEnabled));assert(ticket());assert.match(input.reports[0],/新增 230 把（停用）.*跳过 4.*格式异常 3/);
  const file=view();await file.file({name:'demo.TXT',size:19,arrayBuffer:async()=>new TextEncoder().encode('fixture-from-txt').buffer});
  await file.button('确认导入 1 把').onClick();assert.equal(row.apiKeys.at(-1).isEnabled,true);assert.equal(row.apiKeys.at(-1).key,'fixture-from-txt');
  const cancel=view();cancel.paste('fixture-cancel');const prior=cancel.button('确认导入 1 把').onClick;cancel.button('取消').onClick();await prior();assert.equal(cancel.submits(),0);assert(cancel.closed());assert.equal(cancel.el.value,'');
  let finish;const stale=view();const pending=stale.file({name:'demo.txt',size:10,arrayBuffer:()=>new Promise(r=>finish=r)});stale.clear();finish(new TextEncoder().encode('fixture-late').buffer);await pending;assert.equal(stale.el.value,'');assert.equal(stale.submits(),0);
  const broken=view();await broken.file({name:'bad.txt',size:2,arrayBuffer:async()=>Uint8Array.of(255,255).buffer});assert.match(JSON.stringify(broken.render()),/UTF-8/);assert(broken.button('确认导入 0 把').disabled);
  const count=row.apiKeys.length;const disk=view();disk.paste('fixture-not-saved');failDb=true;await disk.button('确认导入 1 把').onClick();failDb=false;assert(rolledBack);assert.equal(row.apiKeys.length,count);assert.equal(disk.el.value,'');
  managed=true;await assert.rejects(mutations.cherryImportKeys(['fixture-no'],true));managed=false;
  await assert.rejects(mutations.cherryImportKeys(['invalid line'],true));assert.equal(row.apiKeys.length,count);
  console.log('PASS: emitted drawer → useProvider → mock local IPC → transaction; 231 imports, TXT, dedup, cancel, limits, rollback and unchanged active requests');
  const r=receipt('A'),late=receipt('A');service.fail(r,'balance',429);assert(!service.current(late));assert(!row.apiKeys[0].isEnabled);
  const stamp=flag=>JSON.stringify([flag.at,flag.reason,flag.status,row.apiKeys[0].isEnabled]);
  const original=stamp(store[health][0]);assert(!store[health][0].historical);
  await mutations.updateApiKey('A',{isEnabled:true});assert(store[health][0].historical);assert(store[health][0].reenabledAt);assert(!store[health][0].recoveredAt);
  service.fail(late,'blocked',403);assert(store[health][0].historical);
  const again=receipt('A');await mutations.updateApiKey('A',{key:'fixture-0000',label:'renamed',isEnabled:true});assert(service.current(again));service.success(again);assert(store[health][0].recoveredAt);
  assert((await mutations.deleteApiKey('A',original)).cherrySkipped);assert.equal(row.apiKeys[0].id,'A');
  const snapshot=JSON.stringify(store[health][0]);store[auto]=false;service.fail(receipt('A'),'balance',429);assert.equal(row.apiKeys[0].isEnabled,true);
  assert.equal(await ipc(health,{cherryHistory:'clear',providerId:'demo',drop:[snapshot]}),0);
  const repeat=stamp(store[health][0]);assert.notEqual(original,repeat);
  service.success(receipt('A'));assert((await mutations.updateApiKey('A',{isEnabled:false},repeat)).cherrySkipped);
  const fresh=JSON.stringify(store[health][0]);store[health].push({...store[health][0],p:'other'});
  assert.equal(await ipc(health,{cherryHistory:'clear',providerId:'demo',drop:[fresh]}),1);assert.equal(store[health].length,1);assert.equal(store[health][0].p,'other');
  service.fail(receipt('A'),'balance',429);const old=receipt('A'),other=receipt('B');
  const updated=structuredClone(row.apiKeys);updated[0].key='fixture-replaced';svc.replaceApiKeys('demo',updated);
  assert(!service.current(old));assert(service.current(other));assert.equal(store[health].length,1);assert.equal(row.apiKeys[0].label,'renamed');
  service.fail(receipt('A'),'balance',429);const check=stamp(store[health].at(-1));
  await mutations.deleteApiKey('A',check);assert(!row.apiKeys.some(k=>k.id==='A'));assert.equal(store[health].length,1);assert.equal(store[health][0].p,'other');
  console.log('PASS: actual injected service methods, re-enable, label edit, recovery, stale confirmations, guarded delete, replace and exact history clear');
}
run().catch(e=>{console.error(e.name,e.stack.split('\n').filter(l=>l.includes('verify-batch.cjs:')).slice(0,3));process.exitCode=1});
