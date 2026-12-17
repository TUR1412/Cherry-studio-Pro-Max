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
    const code=changeDrawer(stock,once,pref);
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
function mount(db=fixture(),locks){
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
      assert([AUTO,HEALTH].includes(k));const field=k===HEALTH?'rows':'automatic';
      return [cache[field],async value=>{if(k===HEALTH)assert.equal(options.optimistic,false);writes.push(k);db[field]=structuredClone(value);ui.publish()}];
    },
    window:{api:{preference:{get:async k=>{assert.equal(k,HEALTH);reads.push(k);const rows=structuredClone(db.rows);await ui.onRead?.();return rows}}}},
    dataApiService:{get:async p=>{assert.equal(p,'/providers/p/api-keys');reads.push(p);return {keys:structuredClone(db.keys)}}},
    useProviderMutations:p=>({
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
  for(const id of 'ProviderSettingsDrawer ScrollArea Input Button Tooltip HelpTooltip Switch Search KeyRound Plus Trash2 Copy Check X PenLine'.split(' '))env[id]=id;
  const api=new Function(...Object.keys(env),body)(...Object.values(env));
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
async function filters(){
  const a=mount();
  const list=Array.from({length:231},(_,i)=>({id:i,isEnabled:i%4!==0}));
  const overview=a.api.keyOverview('p',list,[{p:'p',k:39,at:12},{p:'p',k:120,at:18},{p:'other',k:11,at:21}]);
  assert.deepEqual(overview.bad.map(k=>k.id),[120,39]);assert.equal(overview.enabled,173);assert.equal(overview.items.length,231);assert.equal(list[0].id,0);
  const entry={id:'1',isEnabled:true},flag=a.db.rows[0];
  assert.match(JSON.stringify(a.api.KeyHealthFlag({flag,entry})),/余额.*配额不足.*HTTP 429.*仍在使用/);
  assert.match(JSON.stringify(a.api.KeyHealthFlag({flag,entry:{...entry,isEnabled:false}})),/已停用/);
  const link=a.api.KeyHealthLink({providerId:'p',entries:[entry],refresh:async()=>{},show:()=>a.opened=true});
  assert.match(text(link),/1 待处理/);link.props.onClick();assert(a.opened);
  const dom=JSON.stringify(a.render());assert.doesNotMatch(dom,/HIDDEN-FIXTURE|tiny/);
  assert.match(JSON.stringify(a.row(1)),/destructive/);assert.match(JSON.stringify(a.row(4)),/warning-subtle/);
  assert.match(text(a.row(4)),/历史异常.*已重新启用/);assert.match(text(a.row(5)),/历史异常.*已恢复/);
  assert(!a.button('清除记录',a.row(1)));assert(!a.button('清除记录',a.row(7)));
  assert.equal(a.ids().length,230);a.click('待处理 0');assert.deepEqual(a.ids(),[]);assert.match(text(a.render()),/暂无待处理/);
  a.click('历史 3');assert.deepEqual(a.ids(),['4','5','6']);assert(!a.button('删除异常密钥 3'));
  a.click('已停用 5');assert.deepEqual(a.ids(),['1','2','3','6','7']);assert(a.button('删除异常密钥 3'));
  a.click('全部 230');for(const q of [' Alpha  ','axQZ','xy****axqz']){a.search(q);assert.deepEqual(a.ids(),['0'])}
  for(const q of ['hidden','tiny','xy']){a.search(q);assert.deepEqual(a.ids(),[])}
  a.render(false);assert.equal(a.ids().length,230);
  a.find(n=>n.props['aria-label']==='自动停用故障密钥').props.onCheckedChange(true);assert.equal(a.db.automatic,true);
  a.find(n=>n.props['data-ui']==='settings.api-key-display-row.action.copy',a.row(0)).props.onClick();assert(a.copied);
  a.find(n=>n.props['aria-label']==='common.edit',a.row(0)).props.onClick();assert(a.button('删除异常密钥 3').disabled);
  a.find(n=>n.props['aria-label']==='common.cancel').props.onClick();a.click('settings.provider.api_setup.add_key');
  a.find(n=>n.props.placeholder==='settings.provider.api.key.new_key.placeholder').props.onChange(event('demo-new'));
  await a.find(n=>n.props['aria-label']==='common.save').props.onClick();assert.deepEqual(a.calls,[['add']]);
  console.log('PASS: stock 2.2.8 injected drawer, 231 ordering, badges, masked search, filters, copy/edit/add/automatic controls');
}
async function deletion(){
  const a=mount();assert.equal(a.ids().length,230);assert(!a.button('停用待处理 3'));
  const trigger=a.button('删除异常密钥 3').onClick;trigger();trigger();
  assert.match(text(a.render()),/本服务商.*3 把红色异常密钥.*已停用 3 把.*无法撤销/);
  const stale=a.button('确认删除 3 把').onClick;a.click('取消');await stale();
  assert.deepEqual(a.calls,[]);assert.deepEqual(a.writes,[]);assert.deepEqual(a.db,fixture());
  a.click('删除异常密钥 3');const run=a.button('确认删除 3 把').onClick;
  a.onDelete=async()=>{await tick();a.render()};await Promise.all([run(),run()]);await run();
  assert.deepEqual(a.calls,[['delete','1'],['delete','2'],['delete','3']]);assert.deepEqual(a.writes,[]);
  assert.equal(a.db.keys.length,227);assert.match(text(a.render()),/成功 3 · 失败 0 · 跳过 0/);
  assert(a.row(4)&&a.row(5)&&a.row(6)&&a.row(7)&&a.row(0));assert(!a.button('删除异常密钥 3'));
  const b=mount();b.click('删除异常密钥 3');b.onDelete=async id=>{if(id==='2')throw Error('mock failure')};
  await b.click('确认删除 3 把');assert.deepEqual(b.calls,a.calls);assert(b.row(2));assert.match(text(b.render()),/成功 2 · 失败 1 · 跳过 0/);
  const c=mount();c.click('删除异常密钥 3');c.db.rows[0].historical=true;
  c.onDelete=async id=>{if(id==='2')c.db.keys[3].isEnabled=true};await c.click('确认删除 3 把');
  assert.deepEqual(c.calls,[['delete','2']]);assert.match(text(c.render()),/成功 1 · 失败 0 · 跳过 2/);
  const d=mount();d.click('删除异常密钥 3');d.db.keys[1].key='replacement';d.db.rows[1].at++;d.db.rows.splice(2,1);
  await d.click('确认删除 3 把');assert.deepEqual(d.calls,[]);assert.match(text(d.render()),/跳过 3/);
  const e=mount();e.search('0002');e.click('删除异常密钥 1');await e.click('确认删除 1 把');assert.deepEqual(e.calls,[['delete','2']]);
  const f=mount();f.click('删除异常密钥 3');const afterClose=f.button('确认删除 3 把').onClick;f.render(false);await afterClose();assert.deepEqual(f.calls,[]);
  const g=mount();g.click('删除异常密钥 3');g.db.rows[3].historical=false;g.publish();g.render();await g.click('确认删除 3 把');assert.deepEqual(g.calls,a.calls);assert(g.row(4));
  const mixed=fixture();mixed.keys[1].isEnabled=true;const m=mount(mixed);m.click('待处理 1');m.click('删除异常密钥 1');await m.click('确认删除 1 把');assert.deepEqual(m.calls,[['delete','1']]);
  const n=mount();n.click('删除异常密钥 3');const staleProvider=n.button('确认删除 3 把').onClick;n.render(true,'other');await staleProvider();assert.deepEqual(n.calls,[]);
  console.log('PASS: 230 keys → only 3 current red disabled keys, cancel, reentry, serial native delete mocks, partial failure, stale/filtered/closed protection');
}
async function history(){
  const a=mount(),before=fixture();const single=a.button('清除记录',a.row(4)).onClick;
  await Promise.all([single(),single()]);assert.deepEqual(a.calls,[]);assert.deepEqual(a.writes,[HEALTH]);
  assert.deepEqual(a.db.keys,before.keys);assert.deepEqual(a.db.rows,before.rows.filter(r=>r?.p!=='p'||r.k!=='4'));
  const b=mount();b.click('清除历史 3');assert.match(text(b.render()),/不删除密钥，不改变开关/);b.click('取消');assert.deepEqual(b.db,before);
  b.click('清除历史 3');const go=b.button('确认清除历史').onClick;
  b.db.rows[3].historical=false;b.db.rows[4].recoveredAt++;b.db.rows.push({...b.db.rows[5],k:'7'}, {...b.db.rows[1],p:'other'});
  const expected=structuredClone(b.db.rows);expected.splice(5,1);
  await Promise.all([go(),go()]);assert.deepEqual(b.db.rows,expected);assert.deepEqual(b.db.keys,before.keys);assert.deepEqual(b.calls,[]);assert.deepEqual(b.writes,[HEALTH]);
  const c=mount();c.search('0005');c.click('清除历史 1');await c.click('确认清除历史');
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
  const a=mount(db);a.click('待处理 2');assert.deepEqual(a.ids(),['1','2']);assert(a.button('删除异常密钥 2'));
  const go=a.button('停用待处理 2').onClick;
  a.onUpdate=async(id,patch)=>{assert.deepEqual(patch,{isEnabled:false});if(id==='1')db.rows[1].historical=true};
  await Promise.all([go(),go()]);assert.deepEqual(a.calls,[['update','1',['isEnabled']]]);assert.deepEqual(a.writes,[]);
  assert.match(text(a.render()),/成功 1 · 失败 0 · 跳过 1/);assert.equal(db.keys[2].isEnabled,true);
  const b=mount();b.onUpdate=async()=>{b.db.rows[0]={...b.db.rows[0],historical:true,reenabledAt:2000}};
  b.find(n=>n.tag==='Switch',b.row(1)).props.onCheckedChange(true);await tick();
  assert.match(text(b.row(1)),/历史异常.*已重新启用/);assert(b.button('删除异常密钥 2'));assert(!b.button('停用待处理 1'));
  b.click('删除异常密钥 2');await b.click('确认删除 2 把');assert(b.row(1));assert(b.row(7));
  console.log('PASS: only enabled pending keys paused, re-enabled history protected, manual-only disabled keys untouched');
}
(async()=>{await filters();await deletion();await history();await pause()})().catch(error=>{console.error('FAIL:',error.name,String(error.stack).split('\n').filter(s=>s.includes('verify-keys.cjs:')).join('\n'));process.exitCode=1});
