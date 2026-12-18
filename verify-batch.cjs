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
const cache=new Map();
const store={[health]:[],[auto]:true};
let transactions=0,providerWrites=0,healthWrites=0,failHealth=false;
let seq=0,commits=0,rolledBack=false,failDb=false,managed=false;
const prefs={get:k=>store[k],async set(k,v){if(k===health){if(failHealth)throw Error('write failed');healthWrites++}store[k]=structuredClone(v)}};
const row={providerId:'demo',apiKeys:[{id:'A',key:'fixture-0000',label:'local',isEnabled:true},{id:'B',key:'fixture-1111',isEnabled:false}]};
const tx={select(){return this},from(){return this},where(){return this},limit(){return this},all(){return [row]},update(){return this},set({apiKeys}){providerWrites++;row.apiKeys=apiKeys;return this},returning(){return this}};
const db={transaction(fn){transactions++;const old=structuredClone(row.apiKeys);try{const r=fn(tx);if(failDb)throw Error('fixture IO failure');commits++;return r}catch(e){rolledBack=true;row.apiKeys=old;throw e}},select:()=>tx};
const fake={require,require_format:{maskApiKey:()=> '****'},require_Application:{application:{get:k=>k==='DbService'?{getDb:()=>db}:k==='CacheService'?cache:prefs}},require_message:{userProviderTable:{providerId:1},eq:()=>0},require_v4:{v4:()=>String(++seq)},assertProviderAvailable:(r,p)=>assert.equal(r.providerId,p),assertManagedCherryProviderMutationAllowed:()=>{if(managed)throw Error('managed provider')},logger$1:{info(){}},rowToRuntimeProvider:r=>({id:r.providerId}),normalizeApiKeyEntries:r=>structuredClone(r)};
const build=(env,code)=>new Function(...Object.keys(env),code)(...Object.values(env));
const svc=build(fake,slice(model,'function rotationCacheKey(','var ProviderService = class {')+slice(model,'function toResolvedProviderApiKey(','/**')+slice(model,'function maskApiKeyForSnapshot(','function assertManagedCherryProviderPatchAllowed(')+`\nconst providerService=new (class {
${slice(model,'cherryAppendKeys(providerId,keys,enable){const result=','\n\trethrowOrderError(')}
${slice(model,'addApiKey(providerId, key, label) {','\n\t/**')}
${slice(model,'resolveApiKey(providerId, override) {','\n\t/**')}
${slice(model,'getAuthConfig(providerId) {','\n\t/**')}
${slice(model,'getApiKeys(providerId, options = {}) {','\n\t/**')}
${slice(model,'replaceApiKeys(providerId, apiKeys) {','\n\t/**')}
${slice(model,'updateApiKey(providerId, keyId, updates) {','\n\t/**')}
${slice(model,'deleteApiKey(providerId, keyId) {','\n\t/**')}
})();\n`+slice(model,'function createLocalHealth(service, preferences) {','providerService.cherryHealth = createLocalHealth(')+'\nproviderService.cherryHealth=createLocalHealth(providerService,()=>require_Application.application.get("PreferenceService"));return providerService');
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
async function verifySelection(){
  const providerId='demo',params={providerId};
  const route=handlers['/providers/:providerId/api-keys'];
  const synthetic=(id,isEnabled=true)=>({id,label:'record-'+id,key:'fixture-value-'+id,isEnabled});
  row.apiKeys=Array.from({length:200},(_,i)=>synthetic(String(i+1)));
  store[health]=[];
  const native='settings.provider.demo.last_used_key_id',unrelated='settings.provider.other.last_used_key_id';
  cache.clear();cache.set(unrelated,'none');
  const choose=async ordinal=>{
    const id=row.apiKeys[ordinal-1].id;
    const check=await route.GET({params,query:{cherryStartId:id,ordinal}});
    if(!check)return null;
    assert.equal(check.entry.id,id);
    return {id,ordinal,proof:check.proof};
  };
  const apply=cherryStart=>route.PUT({params,body:{cherryStart}});
  const keys=structuredClone(row.apiKeys),beforePrefs=structuredClone(store),beforeWrites=providerWrites;
  const pick=()=>Number(svc.resolveApiKey(providerId).apiKeySelection.id);
  assert.equal(pick(),1);assert.equal(pick(),2);
  assert.deepEqual(await apply(await choose(150)),{changed:true});assert.equal(cache.get(native),'149');
  assert.equal(svc.resolveApiKey(providerId,keys[0].key).apiKeySelection.id,'1');assert.equal(cache.get(native),'149');
  const calls=await Promise.all(Array.from({length:401},()=>Promise.resolve().then(pick)));
  assert.deepEqual(calls,Array.from({length:401},(_,i)=>(149+i)%200+1));
  assert.equal(cache.get(unrelated),'none');assert.equal(providerWrites,beforeWrites);
  const marks='chat.retry.local_start_marks_v1';
  assert.deepEqual(row.apiKeys,keys);assert.deepEqual(store[health],beforePrefs[health]);
  assert.equal(store[marks][0].k,'150');assert.deepEqual(Object.keys(store[marks][0]).sort(),['at','k','p']);
  assert(!JSON.stringify(store[marks]).includes('fixture'));
  const stream=emitted('/streamManager-');
  const factory=build({require_ModelService:{providerService:svc}},slice(stream,'function resolveApiKeyFallbacks(','// src/main/ai/runtime/aiSdk/retry/buildFallbackModels.ts')+'return buildApiKeyFallbackModels;');
  const raw=u.text([...u.files.keys()].find(k=>k.startsWith('out/main/ModelService-')&&u.text(k).includes('function rotationCacheKey(')));
  const part=s=>slice(s,'resolveApiKey(providerId, override) {','\n\t/**');
  assert.equal(part(model),part(raw),'the entire native API key resolver must stay byte-for-byte identical');
  await apply(await choose(200)); const selected=svc.resolveApiKey(providerId).apiKeySelection;
  assert.equal(selected.id,'200');const pool=factory({request:{},provider:{id:providerId},primaryCredentialReceipt:selected});
  assert.equal(pool.length,199);assert.deepEqual(pool.cherryIds.slice(0,4),['200','1','2','3']);assert.equal(pick(),1);
  row.apiKeys[148].isEnabled=false;row.apiKeys[150].isEnabled=false;
  assert.equal(await choose(149),null);await apply(await choose(150));assert.equal(cache.get(native),'148');assert.equal(pick(),150);assert.equal(pick(),152);
  await apply(await choose(1));assert.equal(pick(),1);
  const changed=await choose(150);row.apiKeys[149].key='synthetic-change';assert.deepEqual(await apply(changed),{changed:false});
  const old=await choose(150);row.apiKeys.splice(6,1);assert.deepEqual(await apply(old),{changed:false});
  assert.equal(cache.get(native),'1');assert.equal(pick(),2);assert.equal(store[marks][0].k,'1');
  store[health]=[{p:providerId,k:'1',reason:'blocked',at:100,status:403}];assert.equal(await choose(1),null);
  row.authConfig={type:'oauth'};assert.equal(await choose(2),null);delete row.authConfig;
  managed=true;await assert.rejects(choose(3));managed=false;
  row.apiKeys=[synthetic('1')];store[health]=[];await apply(await choose(1));assert.equal(pick(),1);
  const beforeAdd=service.revision(providerId), other=service.revision('elsewhere');
  svc.addApiKey(providerId,'fixture-extra','local');const added=service.revision(providerId);
  assert.notEqual(beforeAdd,added);assert.equal(service.revision('elsewhere'),other);
  svc.addApiKey(providerId,'fixture-extra','duplicate');assert.equal(service.revision(providerId),added);
  await mutations.cherryImportKeys(['fixture-imported'],true);const imported=service.revision(providerId);
  assert.notEqual(added,imported);await mutations.cherryImportKeys(['fixture-imported'],true);assert.equal(imported,service.revision(providerId));
  await mutations.updateApiKey('1',{label:'changed-only'});assert.equal(imported,service.revision(providerId));
  const pending=receipt('1');await mutations.updateApiKey('1',{key:'fixture-replacement'});
  assert.notEqual(service.revision(providerId),imported);assert(!service.current(pending));assert.deepEqual(store[marks],[]);
  service.fail(pending,'balance',403);assert.deepEqual(store[health],[]);
  assert.equal((await apply({id:'1',ordinal:1,proof:'bad'})).changed,false);
  console.log('PASS: unmodified native selector; 401 queued selections over 200: '+calls.slice(0,3)+' ... '+calls.slice(49,54)+' ... '+calls.at(-1)+'; 199 fallback entries, override, disabled, edits, OAuth, provider isolation');
}
async function verifyBulk(){
  const route=handlers['/providers/:providerId/api-keys'];
  const make=(n)=>{
    row.apiKeys=Array.from({length:n+3},(_,i)=>({key:'fixture-'+i,label:'test-'+i,id:'id'+i,isEnabled:i%3!==1}));
    store[health]=Array.from({length:n},(_,i)=>({p:'demo',k:'id'+i,at:100+i,reason:'balance',status:403}));
    store[health].push({p:'elsewhere',k:'id0',reason:'blocked',at:300},{p:'demo',k:'id'+n,reason:'invalid',at:300,historical:true});
    transactions=providerWrites=healthWrites=0;
  };
  async function review(action='delete'){
    const checked=await route.GET({params:{providerId:'demo'},query:{cherryReview:action}});
    const items=checked.keys.flatMap((item,i)=>checked.cherryChecks[i]?[{id:item.id,proof:checked.cherryChecks[i].proof}]:[]);
    assert(!JSON.stringify(items).includes('fixture-'));return {action,items};
  }
  make(3);const manual=await review('picked');assert.equal(manual.items.length,6);
  const selected=manual.items.slice(-3);row.apiKeys[5].label='changed';
  assert.equal((await mutations.cherryManageKeys({action:'delete',items:selected})).done,0);
  assert.deepEqual(await mutations.cherryManageKeys({action:'picked',items:selected}),{done:2,skipped:1,cleanupFailed:false});
  assert.deepEqual(row.apiKeys.map(k=>k.id),['id0','id1','id2','id5']);assert.equal(providerWrites,1);
  make(231);const retained=structuredClone(row.apiKeys.slice(-3)),late=receipt('id0');
  const snap=await review();assert.equal(snap.items.length,231);
  const result=await mutations.cherryManageKeys(snap);
  assert.deepEqual(result,{done:231,skipped:0,cleanupFailed:false});assert.deepEqual([transactions,providerWrites,healthWrites],[1,1,1]);
  assert.deepEqual(row.apiKeys,retained);assert.equal(store[health].length,2);assert(!service.current(late));
  service.fail(late,'invalid',401);assert.equal(store[health].length,2);
  assert.equal((await mutations.cherryManageKeys(snap)).done,0);assert.equal(providerWrites,1);
  make(9);const outdated=await review();
  row.apiKeys[0].key='fixture-other';row.apiKeys[1].isEnabled=true;row.apiKeys[2].label='new';store[health][3].historical=true;
  store[health][4].at++;store[health].push({...store[health][5]});row.apiKeys.push({...row.apiKeys[6]});
  store[health][7].recoveredAt=999;
  assert.deepEqual(await mutations.cherryManageKeys(outdated),{done:1,skipped:8,cleanupFailed:false});
  assert(!row.apiKeys.some(k=>k.id==='id8'));assert(row.apiKeys.some(k=>k.id==='id0'));
  make(5);const pause=await review('pause');const stale=receipt('id0');assert.equal(pause.items.length,3);
  assert.equal((await mutations.cherryManageKeys({...pause,action:'delete'})).done,0);
  assert.equal((await mutations.cherryManageKeys(pause)).done,3);assert(!service.current(stale));
  assert.equal(healthWrites,0);assert.equal(row.apiKeys.length,8);assert(!row.apiKeys.slice(0,5).some(k=>k.isEnabled));
  const next=await review();await assert.rejects(mutations.cherryManageKeys({action:'delete',items:[next.items[0],next.items[0]]}));
  const original=structuredClone(row.apiKeys),oldHealth=structuredClone(store[health]),safe=receipt('id0');failDb=true;
  await assert.rejects(mutations.cherryManageKeys(next));failDb=false;
  assert.deepEqual(row.apiKeys,original);assert.deepEqual(store[health],oldHealth);assert(service.current(safe));
  failHealth=true;const partial=await mutations.cherryManageKeys(next);failHealth=false;
  assert.equal(partial.cleanupFailed,true);assert.equal(partial.done,5);assert.equal(row.apiKeys.length,3);
  managed=true;await assert.rejects(mutations.cherryManageKeys(next));managed=false;
  make(1000);const input=await review();assert.equal((await mutations.cherryManageKeys(input)).done,1000);
  assert.deepEqual([transactions,providerWrites,healthWrites],[1,1,1]);
  console.log('PASS: 231 / 1,000 issues → one key-list transaction, one key-list update, one health write; stale proofs, rollback, post-commit error, duplicate, stale receipt and disabled protections');
}
async function run(){
  assert(drawer.includes("'一键导入'"));assert(drawer.includes("'一键管理'"));assert(drawer.includes('cherryImportKeys } = useProviderMutations(providerId)'));
  assert(drawer.includes('submit:cherryImportKeys'));assert(drawer.includes('await cherryManageKeys({action,items})'));assert(!drawer.includes('await deleteApiKey(id,check)'));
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
  await verifySelection();await verifyBulk();
}
if(require.main===module)run().catch(e=>{console.error(e.name,e.message,e.stack.split('\n').filter(l=>l.includes('verify-batch.cjs:')).slice(0,3));process.exitCode=1});
