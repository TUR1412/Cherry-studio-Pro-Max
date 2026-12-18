'use strict';
// Evaluate the full emitted drawer and the same per-row fixture as verify-keys.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {stockFile,unpack,sha}=require('./modules/archive.cjs');
const u=unpack(fs.readFileSync(stockFile(process.argv[2])));
const part=require('./Rules.json').parts.find(p=>p.prefix.endsWith('/ProviderSettings-'));
const keyFile=[...u.files.keys()].find(f=>f.startsWith(part.prefix)&&f.endsWith('.js'));
let source=u.text(keyFile);assert.equal(sha(source),part.stock);
for(const r of part.rules){assert.equal(source.split(r.from).length,r.count+1);source=source.split(r.from).join(r.to)}
assert.equal(sha(source),part.updated);
const mask=u.text('out/renderer/assets/'+source.match(/ as maskApiKey,.* from "\.\/([^"\n]+)"/)[1]);
const body=mask.slice(mask.indexOf('function maskApiKey('),mask.indexOf('/**',mask.indexOf('function maskApiKey(')))+
  source.slice(source.indexOf('var createEmptyDraft ='),source.indexOf('function ApiKey({')).replace(/^import .* as useCherryHealthPref .*;$/m,'')+
  '\nreturn {ProviderApiKeyListDrawer,keyOverview,KeyHealthLink,KeyHealthFlag};';
const {mount,fixture:make,text,nodes}=require('./verify-keys.cjs').createDrawerFixture(body);
async function run(){
  const db=make();db.keys.push({id:'extra',key:'fixture-extra',isEnabled:true});for(const id of [9,10,11,12]){db.keys[id].isEnabled=false;db.rows.push({p:'p',k:String(id),at:2026,reason:'balance',status:403})}
  const a=mount(db);assert.equal(a.ids().length,32);assert(a.button('一键导入'));assert.equal(a.button('一键管理')['aria-expanded'],false);assert(!a.button('删除异常 7'));
  a.click('一键管理');assert.equal(a.button('一键管理')['aria-expanded'],true);a.click('异常 7');assert.equal(a.ids().length,7);assert(!a.button('清除历史 3'));
  a.click('删除异常 7');assert(a.button('一键导入').disabled);assert.match(text(a.render()),/含已停用 7 把/);a.click('取消');assert.equal(a.calls.length,0);
  a.skip=id=>id==='9';a.click('删除异常 7');const go=a.button('确认删除 7 把').onClick;await Promise.all([go(),go()]);assert.equal(a.calls.length,1);assert.equal(a.calls[0][1].length,7);assert.match(text(a.render()),/已删除 6 把 · 跳过 1/);assert.deepEqual(a.ids(),['9']);
  a.click('历史 3');a.click('清除历史 3');a.beforeClear=async()=>{const fresh=db.rows.find(x=>x?.p==='p'&&x.k==='4');fresh.historical=false;fresh.at=3500;delete fresh.reenabledAt;db.rows.push({p:'q',k:'4',reason:'balance',at:3000})};await a.click('确认清除历史');assert.match(text(a.render()),/清除历史：成功 2 · 跳过 1/);assert(db.rows.some(x=>x?.p==='q'));
  a.click('异常 2');assert(a.button('停用异常 1'));await a.click('停用异常 1');assert.deepEqual(a.calls.at(-1),['pause',['4']]);assert(a.row(9));
  const b=mount({keys:[],rows:[],automatic:false});assert(b.button('一键导入'));b.click('一键导入');const input=b.find(n=>n.tag==='textarea').props;assert.equal(input.style.WebkitTextSecurity,'disc');input.onChange({currentTarget:{value:'fixture-demo-A\nfixture-demo-B\nfixture-demo-A\n?'}});
  assert.match(text(b.render()),/可新增 2 · 已有 0 · 批内重复 1 · 无效 1/);assert(!text(b.render()).includes('fixture-demo'));const submit=b.button('确认导入 2 把').onClick;await Promise.all([submit(),submit()]);assert.deepEqual(b.calls,[['import',2,true]]);assert.equal(b.ids().length,2);assert.match(text(b.render()),/已新增 2 把/);
  console.log('PASS: full Rules.json drawer; 231 rows, 7 disabled issues, last-moment skip, recovery vs clear, empty list import, duplicate confirm and filter actions');
}
run().catch(e=>{console.error(e.name,e.message,e.stack.split('\n').filter(l=>l.includes('verify-drawer351.cjs:')).slice(0,3));process.exitCode=1});
