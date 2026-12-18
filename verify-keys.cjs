'use strict';
// Read the pinned backup only. Never launch Cherry, load user data, or call real IPC.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {stockFile,once}=require('./modules/archive.cjs');
const {changeDrawer}=require('./modules/drawer.cjs');
const HEALTH='chat.retry.local_health_v2',AUTO='chat.retry.local_auto_pause_v2';
function emitted(){
  const pinned='743976864fbfd5abe28196dbcd7670aed1f8a7bbc38b25917c079bf245c7fe5a.asar';
  const file=stockFile(process.argv[2]||process.env.CHERRY_STOCK_ASAR||path.join(process.env.LOCALAPPDATA||'.','CherryRetry','originals',pinned));
  const fd=fs.openSync(file,'r');
  try{
    function read(pos,len){const b=Buffer.alloc(len);assert.equal(fs.readSync(fd,b,0,len,pos),len);return b}
    const h=read(0,16),base=h.readUInt32LE(4)+8,root=JSON.parse(read(16,h.readUInt32LE(12)));
    const assets=root.files.out.files.renderer.files.assets.files;
    function source(prefix){
      const names=Object.keys(assets).filter(n=>n.startsWith(prefix)&&n.endsWith('.js'));
      assert.equal(names.length,1);const o=assets[names[0]];return read(base+Number(o.offset),o.size).toString();
    }
    const stock=source('ProviderSettings-');
    const pref=source('general-').split('\n').find(x=>/^import \{ .* as usePreference,.* from "\.\/usePreference-/.test(x));
    const mask=source(stock.match(/ as maskApiKey,.* from "\.\/([^"\n]+)"/)[1]);
    const code=require('./modules/key-batch.cjs').changeBatchView(changeDrawer(stock,once,pref),once);
    assert(code.includes('as useCherryHealthPref'));assert(code.includes('function cherryProtocolPlan('));
    const slice=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+1);assert(i>=0&&j>i);return s.slice(i,j)};
    const native=slice(code,'var createEmptyDraft =','function ApiKey({').replace(/^import .* as useCherryHealthPref .*;$/m,'');
    assert(!native.includes('window.confirm'));
    return slice(mask,'function maskApiKey(','/**')+native+'\nreturn {ProviderApiKeyListDrawer,keyOverview,KeyHealthLink,KeyHealthFlag};';
  }finally{fs.closeSync(fd)}
}
const body=emitted();
const jsx=(tag,props,key)=>({tag,props:props||{},key});
const createElement=(tag,props,...children)=>jsx(tag,{...props,children:children.length===1?children[0]:children},props?.key);
function expand(n){
  if(Array.isArray(n))return n.map(expand);
  if(!n?.tag)return n;
  if(typeof n.tag==='function')return expand(n.tag(n.props));
  if(n.tag==='ProviderSettingsDrawer')return jsx(n.tag,{...n.props,children:expand([n.props.children,n.props.footer])},n.key);
  return jsx(n.tag,{...n.props,children:expand(n.props.children)},n.key);
}
const nodes=n=>Array.isArray(n)?n.flatMap(nodes):n?.tag?[n,...nodes(n.props.children)]:[];
const text=n=>Array.isArray(n)?n.map(text).join(''):n?.tag?text(n.props.children):typeof n==='string'||typeof n==='number'?String(n):'';
const event=value=>({target:{value}});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
  const keys=Array.from({length:230},(_,i)=>({id:String(i),label:i===0?'测试 Alpha':'记录 '+i,
    key:i===8?'tiny':('xy-HIDDEN-FIXTURE-'+(i===0?'AxQz':String(i).padStart(4,'0'))),isEnabled:![1,2,3,6,7].includes(i)}));
  const flag=(k,more={})=>({p:'p',k:String(k),at:1000-k,reason:'balance',status:429,...more});
  return {keys,rows:[flag(1),flag(2),flag(3),flag(4,{historical:true,reenabledAt:1100}),flag(5,{historical:true,recoveredAt:1200}),flag(6,{historical:true}),
    flag(7,{p:'other'}),flag(4,{p:'other',historical:true}),flag(999,{historical:true}),null],automatic:false};
}
function mount(db=fixture(),locks,source=body){
  let cache=structuredClone(db),cursor=0,dirty=false,inFlight=0;
  const slots=[],effects=[],writes=[],calls=[],alerts=[],reads=[];
  const ui={db,calls,writes,alerts,reads,publish:()=>{cache=structuredClone(db)}};
  function effect(run,deps){
    const i=cursor++,old=slots[i];
    if(old&&deps.every((d,n)=>Object.is(d,old.deps[n])))return;
    effects.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:run()}});
  }
  const react={createElement,useCallback:f=>f,useMemo:f=>f(),useEffect:effect,useLayoutEffect:effect,
    useRef(v){const i=cursor++;return slots[i]??={current:v}},
    useState(v){const i=cursor++;if(!(i in slots))slots[i]=v;return [slots[i],x=>{if(!Object.is(x,slots[i]))dirty=true;slots[i]=x}]}};
  const env={import_react:react,import_jsx_runtime:{jsx,jsxs:jsx},navigator:{locks},apiKeyListClasses:{keyRow:'row'},v4:()=> 'new-id',
    loggerService:{withContext:()=>({error:()=>alerts.push('persist error')})},useTranslation:()=>({t:x=>x}),
    toast:{warning:msg=>alerts.push(msg),error:msg=>alerts.push(msg)},useCopyToClipboard:()=>[false,()=>ui.copied=true],
    useProviderApiKeys:()=>({data:{keys:cache.keys}}),
    useCherryHealthPref:(k,options)=>{
      if(k==='chat.retry.local_auth_notes_v1')return [cache.notes??[]];
      if(k==='chat.retry.local_start_marks_v1')return [cache.marks??[]];
      assert([AUTO,HEALTH].includes(k));const field=k===HEALTH?'rows':'automatic';
      return [cache[field],async value=>{if(k===HEALTH)assert.equal(options.optimistic,false);writes.push(k);db[field]=structuredClone(value);ui.publish()}];
    },
    window:{api:{preference:{set:async(k,v)=>{
      assert.equal(k,HEALTH);writes.push(k);await ui.beforeClear?.();const initial=db.rows.length;
      db.rows=require('./modules/key-batch.cjs').cherryDropHistory(db.rows,v.providerId,v.drop);ui.publish();return initial-db.rows.length},get:async k=>{assert.equal(k,HEALTH);reads.push(k);const rows=structuredClone(db.rows);await ui.onRead?.();return rows}}}},
    dataApiService:{get:async (p,{query})=>{
      assert.equal(p,'/providers/p/api-keys');reads.push(p);const keys=structuredClone(db.keys);
      if(query.cherryStartId){await ui.onChoice?.();return {entry:keys.find(k=>k.id===query.cherryStartId),proof:'b'.repeat(64)}}
      const cherryChecks=keys.map(k=>{const flags=db.rows.filter(f=>f?.p==='p'&&f.k===k.id),f=flags[0];
        if(query.cherryReview==='picked')return {stamp:JSON.stringify([f??null,k.isEnabled]),proof:'a'.repeat(64)};
        return flags.length===1&&!f.historical&&!f.recoveredAt&&!f.reenabledAt?{stamp:JSON.stringify([f.at,f.reason,f.status,k.isEnabled]),proof:'a'.repeat(64)}:null});
      await ui.beforeBatch?.();return {keys,cherryChecks};
    },put:async(path,{body:{cherryStart}})=>{
      assert.equal(path,'/providers/p/api-keys');assert.deepEqual(Object.keys(cherryStart).sort(),['id','ordinal','proof']);
      calls.push(['start',cherryStart.id,cherryStart.ordinal]);db.marks=[{p:'p',k:cherryStart.id,at:1}];ui.publish();return {changed:true};
    }},
    useProviderMutations:p=>({
      async cherryImportKeys(keys,enable){calls.push(['import',keys.length,enable]);db.keys.push(...keys.map((key,i)=>({id:'import-'+i,isEnabled:enable,key})));ui.publish();return {added:keys.length,skipped:0}},
      async cherryManageKeys({action,items}){
        assert.equal(p,'p');assert.equal(++inFlight,1);
        try{
          const ids=items.map(i=>{assert.deepEqual(Object.keys(i).sort(),['id','proof']);return i.id});
          calls.push([action,ids]);await ui.onBatch?.(action,items);
          const selected=new Set(ids.filter(id=>!ui.skip?.(id)));
          if(action==='delete'||action==='picked'){db.keys=db.keys.filter(k=>!selected.has(k.id));db.rows=db.rows.filter(f=>f?.p!==p||!selected.has(f.k))}
          else db.keys=db.keys.map(k=>selected.has(k.id)?{...k,isEnabled:false}:k);
          ui.publish();return {done:selected.size,skipped:items.length-selected.size,cleanupFailed:false};
        }finally{inFlight--}
      },
      async deleteApiKey(id){
        assert.equal(p,'p');calls.push(['delete',id]);assert.equal(++inFlight,1);
        try{
          await ui.onDelete?.(id);
          db.keys=db.keys.filter(k=>k.id!==id);db.rows=db.rows.filter(r=>r?.p!==p||r.k!==id);ui.publish();
        }finally{inFlight--}
      },
      async updateApiKey(id,patch){
        assert.equal(p,'p');calls.push(['update',id,Object.keys(patch)]);
        Object.assign(db.keys.find(k=>k.id===id),patch);await ui.onUpdate?.(id,patch);ui.publish();
      },
      async addApiKey(key,label){calls.push(['add']);db.keys.push({id:'added',key,label,isEnabled:true});ui.publish()}
    })};
  for(const id of 'ProviderSettingsDrawer ScrollArea Input Button Tooltip HelpTooltip Switch ChevronDown ChevronRight Search KeyRound Plus Trash2 Copy Check X PenLine'.split(' '))env[id]=id;
  const api=new Function(...Object.keys(env),source)(...Object.values(env));
  function render(open=true,providerId='p'){
    let tree;
    for(let i=0;i<4;i++){
      dirty=false;cursor=0;tree=expand(api.ProviderApiKeyListDrawer({providerId,open,onClose(){}}));
      for(const run of effects.splice(0))run();if(!dirty)return tree;
    }
    throw Error('unexpected render loop');
  }
  const find=(pred,n=render())=>nodes(n).find(pred);
  const button=(label,n)=>find(x=>['button','Button'].includes(x.tag)&&text(x)===label,n)?.props;
  const click=(label,n)=>{const b=button(label,n);assert(b&&!b.disabled,'missing / disabled: '+label);return b.onClick()};
  const row=id=>find(x=>x.props.className==='row'&&x.key===String(id));
  const ids=()=>nodes(render()).filter(n=>n.props.className==='row').map(n=>n.key);
  const search=value=>find(n=>n.props.type==='search').props.onChange(event(value));
  return Object.assign(ui,{api,render,find,button,click,row,ids,search});
}
module.exports={mount,fixture,text,nodes,createDrawerFixture:source=>({mount:(db,locks)=>mount(db,locks,source),fixture,text,nodes})};
async function filters(){
  const a=mount();
  const list=Array.from({length:231},(_,i)=>({id:i,isEnabled:i%4!==0}));
  const overview=a.api.keyOverview('p',list,[{p:'p',k:39,at:12},{p:'p',k:120,at:18},{p:'other',k:11,at:21}]);
  assert.deepEqual(overview.bad.map(k=>k.id),[120,39]);assert.equal(overview.enabled,173);assert.equal(overview.items.length,231);assert.equal(list[0].id,0);
  const entry={id:'1',isEnabled:true},flag=a.db.rows[0];
  assert.match(JSON.stringify(a.api.KeyHealthFlag({flag,entry})),/余额.*配额不足.*HTTP 429.*仍在使用/);
  assert.match(JSON.stringify(a.api.KeyHealthFlag({flag,entry:{...entry,isEnabled:false}})),/已停用/);
  const link=mount().api.KeyHealthLink({providerId:'p',entries:[entry],refresh:async()=>{},show:()=>a.opened=true});
  assert.match(text(link),/1 待处理/);link.props.onClick();assert(a.opened);
  const dom=JSON.stringify(a.render());assert.doesNotMatch(dom,/HIDDEN-FIXTURE|tiny/);
  assert.match(JSON.stringify(a.row(1)),/destructive/);assert.match(JSON.stringify(a.row(4)),/warning-subtle/);
  assert.match(text(a.row(4)),/历史异常.*已重新启用/);assert.match(text(a.row(5)),/历史异常.*已恢复/);
  assert(!a.button('清除记录',a.row(1)));assert(!a.button('清除记录',a.row(7)));
  assert.equal(a.ids().length,32);a.click('一键管理');a.click('异常 3');assert.deepEqual(a.ids(),['1','2','3']);
  a.click('历史 3');assert.deepEqual(a.ids(),['4','5','6']);assert(!a.button('删除异常 3'));
  a.click('已停用 5');assert.deepEqual(a.ids(),['1','2','3','6','7']);assert(a.button('删除异常 3'));
  a.click('全部 230');for(const q of [' Alpha  ','axQZ','xy****axqz']){a.search(q);assert.deepEqual(a.ids(),['0'])}
  for(const q of ['hidden','tiny','xy']){a.search(q);assert.deepEqual(a.ids(),[])}
  a.render(false);assert.equal(a.ids().length,32);a.click('一键管理');
  a.find(n=>n.props['aria-label']==='自动停用故障密钥').props.onCheckedChange(true);assert.equal(a.db.automatic,true);
  a.find(n=>n.props['data-ui']==='settings.api-key-display-row.action.copy',a.row(0)).props.onClick();assert(a.copied);
  a.find(n=>n.props['aria-label']==='common.edit',a.row(0)).props.onClick();assert(a.button('删除异常 3').disabled);
  a.find(n=>n.props['aria-label']==='common.cancel').props.onClick();a.click('settings.provider.api_setup.add_key');
  a.find(n=>n.props.placeholder==='settings.provider.api.key.new_key.placeholder').props.onChange(event('demo-new'));
  await a.find(n=>n.props['aria-label']==='common.save').props.onClick();assert.deepEqual(a.calls,[['add']]);
  console.log('PASS: stock 2.2.8 injected drawer, 231 ordering, badges, masked search, filters, copy/edit/add/automatic controls');
}
async function deletion(){
  const view=(data)=>{const a=mount(data);a.click('一键管理');return a};
  const a=view();const trigger=a.button('删除异常 3').onClick;trigger();trigger();
  assert.match(text(a.render()),/永久删除 3.*含已停用 3 把.*无法撤销/);
  const stale=a.button('确认删除 3 把').onClick;a.click('取消');await stale();
  assert.deepEqual(a.calls,[]);assert.deepEqual(a.writes,[]);assert.deepEqual(a.db,fixture());
  a.click('删除异常 3');const run=a.button('确认删除 3 把').onClick;
  a.onBatch=async()=>{await tick();a.render()};await Promise.all([run(),run()]);await run();
  assert.deepEqual(a.calls,[['delete',['1','2','3']]]);assert.equal(a.reads.length,1);assert.deepEqual(a.writes,[]);
  assert.equal(a.db.keys.length,227);assert.match(text(a.render()),/已删除 3 把 · 无跳过/);
  assert(a.row(4)&&a.row(5)&&a.row(6)&&a.row(7)&&a.row(0));assert(!a.button('删除异常 3'));
  const b=view();b.click('删除异常 3');b.onBatch=async()=>{throw Error('mock failure')};
  await b.click('确认删除 3 把');assert.deepEqual(b.calls,a.calls);assert(b.row(2));assert.match(text(b.render()),/无法确认删除结果/);
  const c=view();c.click('删除异常 3');c.db.rows[0].historical=true;c.db.keys[3].isEnabled=true;
  await c.click('确认删除 3 把');assert.deepEqual(c.calls,[['delete',['2']]]);assert.match(text(c.render()),/已删除 1 把 · 跳过 2/);
  const d=view();d.click('删除异常 3');d.db.keys[1].key='replacement';d.db.rows[1].at++;d.db.rows.splice(2,1);
  await d.click('确认删除 3 把');assert.deepEqual(d.calls,[]);assert.match(text(d.render()),/跳过 3/);
  const e=view();e.search('0002');e.click('删除异常 1');await e.click('确认删除 1 把');assert.deepEqual(e.calls,[['delete',['2']]]);
  const f=view();f.click('删除异常 3');const afterClose=f.button('确认删除 3 把').onClick;f.render(false);await afterClose();assert.deepEqual(f.calls,[]);
  const g=view();g.click('删除异常 3');g.db.rows[3].historical=false;g.publish();g.render();await g.click('确认删除 3 把');assert.deepEqual(g.calls,a.calls);assert(g.row(4));
  const n=view();n.click('删除异常 3');const staleProvider=n.button('确认删除 3 把').onClick;n.render(true,'other');await staleProvider();assert.deepEqual(n.calls,[]);
  const z=view();z.click('删除异常 3');z.beforeBatch=()=>z.render(false);await z.click('确认删除 3 把');assert.deepEqual(z.calls,[]);
  const many=fixture();for(let i=10;i<200;i++)many.rows.push({p:'p',k:String(i),at:2000+i,reason:'balance',status:403});
  const multi=view(many);multi.click('删除异常 193');assert.match(text(multi.render()),/所有分页/);await multi.click('确认删除 193 把');
  assert.equal(multi.db.keys.length,37);assert.equal(multi.calls.length,1);assert.equal(multi.reads.length,1);assert.equal(multi.calls[0][1].length,193);
  console.log('PASS: 193 issues across pages, one review + one mutation, stale/disabled/renamed, cancel, error, closed and reentry guards');
}
async function history(){
  const a=mount(),before=fixture();const single=a.button('清除记录',a.row(4)).onClick;
  await Promise.all([single(),single()]);assert.deepEqual(a.calls,[]);assert.deepEqual(a.writes,[HEALTH]);
  assert.deepEqual(a.db.keys,before.keys);assert.deepEqual(a.db.rows,before.rows.filter(r=>r?.p!=='p'||r.k!=='4'));
  const b=mount();b.click('一键管理');b.click('清除历史 3');assert.match(text(b.render()),/不删除密钥，不改变开关/);b.click('取消');assert.deepEqual(b.db,before);
  b.click('清除历史 3');const go=b.button('确认清除历史').onClick;
  b.db.rows[3].historical=false;b.db.rows[4].recoveredAt++;b.db.rows.push({...b.db.rows[5],k:'7'}, {...b.db.rows[1],p:'other'});
  const expected=structuredClone(b.db.rows);expected.splice(5,1);
  await Promise.all([go(),go()]);assert.deepEqual(b.db.rows,expected);assert.deepEqual(b.db.keys,before.keys);assert.deepEqual(b.calls,[]);assert.deepEqual(b.writes,[HEALTH]);
  const c=mount();c.click('一键管理');c.search('0005');c.click('清除历史 1');await c.click('确认清除历史');
  assert.deepEqual(c.db.rows,before.rows.filter(r=>r?.k!=='5'));assert.deepEqual(c.calls,[]);
  const d=mount();d.onRead=()=>{d.onRead=null;d.db.rows[3].historical=false;d.publish();d.render()};
  await d.click('清除记录',d.row(4));assert.deepEqual(d.writes,[]);assert.equal(d.reads.length,2);
  const e=mount();const stale=e.button('清除记录',e.row(6)).onClick;e.db.rows.push({...e.db.rows[5],historical:false});await stale();assert.deepEqual(e.writes,[]);
  const shared=fixture();let queue=Promise.resolve();const locks={request(k,fn){assert.equal(k,HEALTH);return queue=queue.then(fn)}};
  const left=mount(shared,locks),right=mount(shared,locks);
  await Promise.all([left.click('清除记录',left.row(4)),right.click('清除记录',right.row(5))]);
  assert.deepEqual(shared.rows,before.rows.filter(r=>r?.p!=='p'||!['4','5'].includes(r.k)));
  console.log('PASS: single/bulk history clear, cancel, scoped snapshots, concurrent changes, duplicate records and two simulated windows; zero switch writes');
}
async function pause(){
  const db=fixture();db.keys[1].isEnabled=db.keys[2].isEnabled=true;
  const a=mount(db);a.click('一键管理');a.click('异常 3');assert.deepEqual(a.ids(),['1','2','3']);assert(a.button('删除异常 3'));
  const go=a.button('停用异常 2').onClick;
  a.skip=id=>id==='2';
  await Promise.all([go(),go()]);assert.deepEqual(a.calls,[['pause',['1','2']]]);assert.deepEqual(a.writes,[]);
  assert.match(text(a.render()),/已停用 1 把 · 跳过 1/);assert.equal(db.keys[2].isEnabled,true);
  const b=mount();b.click('一键管理');b.onUpdate=async()=>{b.db.rows[0]={...b.db.rows[0],historical:true,reenabledAt:2000}};
  b.find(n=>n.tag==='Switch',b.row(1)).props.onCheckedChange(true);await tick();
  assert.match(text(b.row(1)),/历史异常.*已重新启用/);assert(b.button('删除异常 2'));assert(!b.button('停用异常 1'));
  b.click('删除异常 2');await b.click('确认删除 2 把');assert(b.row(1));assert(b.row(7));
  console.log('PASS: only enabled pending keys paused, re-enabled history protected, manual-only disabled keys untouched');
}
async function picked(){
  const demo=mount();demo.click('一键管理');demo.click('多选删除');
  const mark=n=>demo.find(x=>x.props['aria-label']==='选择密钥 #'+n).props.onChange();
  const go=n=>demo.find(x=>x.props['aria-label']===n).props.onClick();
  mark(1);mark(2);mark(5);go('下一页');mark(45);assert(demo.button('删除所选 4'));
  demo.click('删除所选 4');assert.match(text(demo.render()),/含未标红 3 把，仍启用 3 把/);demo.click('取消');assert.equal(demo.calls.length,0);
  demo.click('删除所选 4');demo.db.keys[0].label='renamed';demo.db.keys[44].key='new-test-value';
  await demo.click('确认删除 4 把');assert.deepEqual(demo.calls,[['picked',['1','4']]]);assert.equal(demo.db.keys.length,228);
  assert(demo.button('删除所选 0').disabled);demo.click('选本页');assert(demo.button('删除所选 32'));
  demo.search('#100');assert(demo.button('删除所选 0').disabled);demo.click('选本页');demo.click('删除所选 1');demo.render(false);demo.render();assert.equal(demo.calls.length,1);
  console.log('PASS: cross-page manual delete, healthy and history opt-in, stale labels/token edits skipped, selection cleared on filter/close');
}
async function largeList(){
  const db=fixture();for(let i=db.keys.length;i<1000;i++)db.keys.push({id:String(i),label:'模拟 分组 '+i,key:'sample-for-ui-'+String(i).padStart(4,'0'),isEnabled:true});
  db.notes=[{p:'p',k:'640',at:999,status:401,reason:'auth',source:'request'},{p:'another',k:'211',at:1000,status:401,reason:'auth'}];
  db.marks=[{p:'p',k:'639',at:300}];
  db.rows.push({p:'p',k:'700',at:900,status:401,reason:'inactive',source:'check',detail:'not-active',action:'paused',code:'USER_INACTIVE'});
  db.keys[700].isEnabled=false;const a=mount(db);
  assert.equal(a.ids().length,32);assert(a.button('401 · 2'));a.click('401 · 2');assert.deepEqual(a.ids(),['700','640']);assert.match(text(a.row(700)),/手动测活/);assert.match(text(a.row(640)),/待核实/);
  a.click('一键管理');assert(a.button('删除异常 1'));a.click('清除筛选');
  a.search('USER_INACTIVE');assert.deepEqual(a.ids(),['700']);a.search('测活 401');assert.deepEqual(a.ids(),['700']);a.search('@150');assert.deepEqual(a.ids(),[db.keys.filter(k=>k.isEnabled)[149].id]);
  a.search('１５０');assert.equal(a.ids()[0],'149');a.search('＃１０００');assert.deepEqual(a.ids(),['999']);
  a.search('分组 0640');assert.deepEqual(a.ids(),['640']);a.search('sample-for-ui');assert.deepEqual(a.ids(),[]);
  a.find(x=>x.props['aria-label']==='定位上次起点 #640').props.onClick();assert.deepEqual(a.ids(),['639']);assert.equal(a.calls.length,0);
  a.render(false);db.keys.splice(100,1);a.publish();a.render();a.find(x=>x.props['aria-label']==='定位上次起点 #639').props.onClick();assert.deepEqual(a.ids(),['639']);
  console.log('PASS: 1000 records, 32 rows, numeric/Unicode/pool/multi-term search, independent 401 group, bookmark follows ID across reopen + reverse offset');
}
async function picker(){
  const a=mount();a.render();const press=(label)=>a.find(n=>n.props['aria-label']===label).props.onClick();
  press('下一页');assert.equal(a.ids().length,32);press('上一页');a.search('#218');assert.deepEqual(a.ids(),['217']);
  press('轮询起点 #218');assert.match(text(a.render()),/#218 → #219 → #220/);assert(!a.button('固定使用'));
  const set=a.button('从这里轮询').onClick;await Promise.all([set(),set()]);assert.deepEqual(a.calls,[['start','217',218]]);
  assert.deepEqual(a.db.keys,fixture().keys);a.search('');press('定位上次起点 #218');assert.deepEqual(a.ids(),['217']);assert.equal(a.calls.length,1);a.search('');a.click('仅可选');assert(!a.row(1));assert(a.row(0));
  a.click('异常 3');press('轮询起点 #2');assert(!a.button('从这里轮询'));assert.match(text(a.render()),/先启用/);
  const b=mount();b.search('#218');b.find(n=>n.props['aria-label']==='轮询起点 #218').props.onClick();b.onChoice=()=>b.render(true,'other');await b.click('从这里轮询');assert.equal(b.calls.length,0);
  const c=mount();c.search('#230');c.find(n=>n.props['aria-label']==='轮询起点 #230').props.onClick();assert.match(text(c.render()),/#230 → #1 → #5/);
  console.log('PASS: pages, # lookup, pointer selection, preview wraps and skips disabled, double click and provider change');
}
if(require.main===module)(async()=>{await filters();await deletion();await history();await pause();await picked();await largeList();await picker()})().catch(error=>{console.error('FAIL:',error.name,error.message,String(error.stack).split('\n').filter(s=>s.includes('verify-keys.cjs:')).join('\n'));process.exitCode=1});
