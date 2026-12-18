'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {stockFile,unpack,once}=require('./modules/archive.cjs');
const {changeCheckPanel}=require('./modules/check-panel.cjs');
const stock=unpack(readFileSync(stockFile())).text('out/renderer/assets/ModelList-Hw7xqyoA.js');
let work=stock;
const ranges=[];
const source=changeCheckPanel(stock,(input,from,to)=>{
  assert.equal(input,work);
  assert.notEqual(from,to);
  const i=stock.indexOf(from),j=i+from.length;
  assert(i>=0&&i===stock.lastIndexOf(from));
  assert(ranges.every(([a,b])=>j<=a||b<=i));
  ranges.push([i,j]);
  return work=once(input,from,to);
});
assert.throws(()=>changeCheckPanel(source,once));
assert.throws(()=>changeCheckPanel(stock+'\nfunction ApiKeyCheckResults({ keyResults, apiKeyEntries, savingKeyId, onToggleKey }) {',once));
if(globalThis.Bun)new Bun.Transpiler({loader:'js'}).transformSync(source);
else require('node:child_process').execFileSync('bun',['-e','new Bun.Transpiler({loader:"js"}).transformSync(await Bun.stdin.text())'],{input:source});
function section(from,to){
  const i=source.indexOf(from),j=source.indexOf(to,i+1);
  assert(i>=0&&j>i);
  return source.slice(i,j);
}
const entries=[
  ['disabled','hidden','fake-unused',false],['a','商用 A','fake-secret-aBcD',true],
  ['b','https://example.invalid/secret','fake-token-3957',false],['c','tinyKEY','tinyKEY',true],['d','备用','fake-value-WXYZ',true]
].map(([id,label,key,isEnabled])=>({id,label,key,isEnabled}));
const leak='https://example.invalid/secret';
const errors=[null,{statusCode:401,responseBody:JSON.stringify({error:{message:'User account is not active.'},private:leak})},
  {status:401,message:'Unauthorized',cause:{message:'User account is not active.'},url:leak}, {message:'HTTP 429 '+leak}];
const keyResults=errors.map((error,i)=>({credential:{kind:'api-key',entry:{...entries[i+1],isEnabled:true}},
  status:error?'bad':'pass',kind:error?'failed':'ok',latency:12,error}));
let cursor=0,states=[];
const jsx=(type,props,key)=>({type,props,key});
const mocks={import_jsx_runtime:{jsx,jsxs:jsx},import_react:{
  useState(x){const i=cursor++;return [states[i]??x,v=>states[i]=v]},useMemo:fn=>fn(),useId:()=>'label',
  createElement:(type,p,...children)=>jsx(type,{...p,children:children.length===1?children[0]:children})
},HealthStatus:{SUCCESS:'pass'},Switch:'Switch',Label:'Label',Combobox:'Combobox',CircleCheck:'pass',CircleX:'failed',KeyRound:'auth',
  useModelListHealthRun:()=>({apiKeyEntries:entries}),useTranslation:()=>({t:(s,o)=>o?.name||o?.latency||s})};
const panel=section('function cherryAuthEvidence(','function getSkipText(');
const select=section('function ApiKeySelectField(','function ApiKeyScopeField(');
const details=section('const singleErrorText = ','(0, import_react.useEffect)(')+section('const handleShowConnectionErrorDetail = ','const startDisabled = ');
const {render,choose,single,issue,detail}=Function(...Object.keys(mocks),panel+select+`\nreturn {render:ApiKeyCheckResults,choose:ApiKeySelectField,single:SingleApiKeyField,issue:cherryCheckIssue,
  detail(singleError,showErrorDetailPopup){${details}handleShowConnectionErrorDetail()}}`)(...Object.values(mocks));
function nodes(tree,type){
  if(Array.isArray(tree))return tree.flatMap(x=>nodes(x,type));
  if(!tree?.props)return [];
  return (tree.type===type?[tree.props]:[]).concat(nodes(tree.props.children,type));
}
function safe(tree){assert.doesNotMatch(JSON.stringify(tree),/secret|tinyKEY|example\.invalid|https?:|fake-|responseBody|User account is not active/i)}
const events=[];
function view(props={}){
  cursor=0;
  return render({apiKeyEntries:entries,keyResults,onToggleKey:async(...args)=>events.push(args),...props});
}
const ids=()=>view().props.children[1].map(row=>row.key);
const click=label=>nodes(view(),'button').find(b=>b.children===label).onClick();
const search=value=>nodes(view(),'input')[0].onChange({target:{value}});
safe(view());
assert.match(JSON.stringify(view()),/12\.00/);
assert.deepEqual(ids(),['a','b','c','d']);
click('429 1');assert.deepEqual(ids(),['d']);click('失败 2');click('401 2');click('已停用 1');
assert.deepEqual(ids(),['b']);
const toggle=nodes(view({savingKeyId:'b'}),'Switch')[0];
assert(toggle.disabled&&toggle.loading&&!toggle.checked);
assert.deepEqual(events,[]);
nodes(view(),'Switch')[0].onCheckedChange(true);
assert.deepEqual(events,[['b',true]]);
search('无结果');assert.match(JSON.stringify(view()),/没有匹配/);
click('重置');click('成功 1');assert.deepEqual(ids(),['a']);click('重置');
for(const [q,expected] of [['#2',['a']],['02',['a']],['商用',['a']],['Abcd',['a']],['3957',['b']],['未激活',['b']],['状态未知',['c']],['401',['b','c']],['HTTP 429',['d']],['secret',[]],['tinyKEY',[]]]){
  search(q);assert.deepEqual(ids(),expected,q);
}
assert.equal(issue({message:'request id 401'}).status,null);
assert.match(issue({statusCode:401,errorSource:'local',message:'user inactive'}).reason,/状态未知/);
assert.match(issue({statusCode:401,data:{error:{code:'USER_INACTIVE'}}}).reason,/未激活/);
assert.match(issue({name:'TimeoutError'}).reason,/超时/);
const provider=view({keyResults:[{credential:{kind:'provider-auth'},kind:'failed',error:errors[2]}]});
safe(provider);assert.equal(nodes(provider,'input').length,0);assert.match(JSON.stringify(provider),/HTTP 401/);
assert.equal(nodes(view({keyResults:[]}),'button').length,0);
let selected;
const enabled=entries.filter(x=>x.isEnabled);
const field=nodes(choose({entries:enabled,value:'a',disabled:true,onChange:id=>selected=id}),'Combobox')[0];
safe(field);assert(field.disabled&&field.searchable);
assert.deepEqual(field.options.map(x=>x.value),['a','c','d']);
for(const q of ['#4','4'])assert.deepEqual(field.options.filter(x=>field.filterOption(x,q)).map(x=>x.value),['c']);
assert.equal(field.filterOption(field.options[0],'#1'),false);
field.onChange(['d']);assert.equal(selected,'d');
const one=single({entries:[entries[3]]});safe(one);assert.match(JSON.stringify(one),/#4/);
let popup;detail(errors[1],p=>popup=p);safe(popup);assert.match(popup.error.message,/HTTP 401.*未激活/);
console.log(`Check panel OK: ${ranges.length} distinct stock edits, full syntax, synthetic hooks, filters, masking, account evidence, selection and toggle wiring.`);
