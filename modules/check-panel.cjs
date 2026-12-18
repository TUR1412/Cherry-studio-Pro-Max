'use strict';
const {cherryAuthEvidence}=require('./auth-evidence.cjs');

// Serialized into ModelList. Keep the search index restricted to what we show.
function cherryCheckIssue(error){
  const message=typeof error==='string'?error:typeof error?.message==='string'?error.message:'';
  const prefix=/^\s*(?:HTTP(?:\/\d(?:\.\d)?)?\s+|(?:request failed with )?status(?: code)?[: ]+)([45]\d\d)\b/i.exec(message);
  const raw=error?.statusCode??error?.status??error?.response?.status??prefix?.[1];
  const status=(typeof raw==='number'||typeof raw==='string')&&/^[45]\d\d$/.test(raw)?Number(raw):null;
  let reason;
  if(status===401){
    // Share the direct, unambiguous account-state test only. No history or mutations.
    let kind;
    try{kind=cherryAuthEvidence(error)?.kind}catch{}
    reason=({inactive:'服务商明确提示用户账号未激活或已停用',banned:'服务商明确提示用户账号已封禁',suspended:'服务商明确提示用户账号已暂停'})[kind]||'认证未通过，账号状态未知';
  }else if(status){
    reason=({400:'请求参数有误',402:'需要付费',403:'访问被拒绝',404:'找不到接口或模型',408:'请求超时',413:'请求过大',422:'请求内容无法处理',429:'请求受限，密钥状态未判定',502:'网关错误',503:'服务暂不可用',504:'网关超时'})[status]||(status>=500?'服务端错误':'请求被拒绝');
  }else{
    const hint=[error?.name,error?.code,message].filter(x=>typeof x==='string').map(x=>x.slice(0,250)).join(' ');
    reason=/aborterror|cancelled|canceled|已取消/i.test(hint)?'检查已取消':
      /timeout|timed out|超时/i.test(hint)?'请求超时':
      /network|fetch failed|failed to fetch|econn|enotfound|网络连接/i.test(hint)?'网络连接失败':'检查失败，原因未知';
  }
  return {status,reason:(status?'HTTP '+status+' · ':'')+reason};
}
function cherryCheckIndex(entries){
  return new Map(entries.map((entry,i)=>[entry.id,{entry,number:i+1}]));
}
function cherryCheckIdentity(entry,index){
  const number=index.get(entry.id)?.number;
  const key=typeof entry.key==='string'?entry.key.trim():'';
  const suffix=key.length>8?key.slice(-4):'';
  const mask='••••'+(suffix||'••••');
  const text=typeof entry.label==='string'?entry.label.trim():'';
  const label=/^[\p{L}\p{N} _().（）、·#-]{1,64}$/u.test(text)&&!/(?:\b(?:sk-|bearer |api[_ -]?key )|[a-z0-9_-]{24,}|\.[a-z]{2,}\b)/i.test(text)&&!(key&&text.includes(key))?text:'';
  const title=[number?'#'+number:'',label].filter(Boolean).join(' · ');
  return {number,label,title,mask,caption:[title,mask].filter(Boolean).join(' · ')};
}
function cherryCheckMatches(item,search){
  const q=String(search??'').normalize('NFKC').trim().toLowerCase();
  if(!q)return true;
  if(!item)return false;
  if(/[\s,，、]/.test(q))return q.split(/[,，、]/).some(chunk=>{const terms=chunk.trim().split(/\s+/).filter(Boolean);return terms.length&&terms.every(token=>cherryCheckMatches(item,token))});
  if(/^#\d+$/.test(q))return Number(q.slice(1))===item.number;
  if(/^\d+$/.test(q))return Number(q)===item.number||item.label===q||String(item.status)===q||(q.length===4&&item.mask?.endsWith(q));
  return [item.label,item.mask,item.reason,item.state,item.outcome].some(x=>x?.toLowerCase().includes(q));
}
function useCherryCheckPanel(keyResults,apiKeyEntries){
  const h=import_react.createElement;
  const [query,setQuery]=import_react.useState('');
  const [filter,setFilter]=import_react.useState('全部');
  const [state,setState]=import_react.useState('');
  const [page,setPage]=import_react.useState(0);
  const rows=import_react.useMemo(()=>{
    const index=cherryCheckIndex(apiKeyEntries);
    return keyResults.map(result=>{
      const checked=result.credential.entry;
      const current=checked&&(index.get(checked.id)?.entry??checked);
      return {result,current,...(current?cherryCheckIdentity(current,index):{}),
        ...(result.kind==='failed'?cherryCheckIssue(result.error):{}),
        state:current?(current.isEnabled?'已启用':'已停用'):'',
        outcome:result.status===HealthStatus.SUCCESS?'成功':'失败'};
    });
  },[keyResults,apiKeyEntries]);
  if(!rows.some(x=>x.current))return {rows,toolbar:null};
  const matches=rows.filter(x=>cherryCheckMatches(x,query));
  const byState=x=>!state||state===x.state;
  const resultIs=(x,f)=>f==='全部'||(f==='429'?x.status===429:f==='401'?x.status===401:x.status!==429&&x.outcome===f);
  const byResult=x=>resultIs(x,filter);
  const shown=matches.filter(x=>byState(x)&&byResult(x));
  const size=32, pages=Math.ceil(shown.length/size), at=Math.max(0,Math.min(page,pages-1));
  const changePage=(label,to)=>h('button',{type:'button',disabled:to<0||to>=pages,onClick:()=>setPage(to),className:'rounded-md border border-border-subtle px-2 py-1 hover:bg-accent disabled:opacity-40'},label);
  const chip=(text,count,active,click)=>h('button',{type:'button',key:text,'aria-pressed':active,onClick:click,
    className:'rounded-md border px-2 py-1 text-xs '+(active?'bg-accent text-foreground':'border-border-subtle text-muted-foreground hover:bg-accent'),
    style:{borderColor:active?'currentColor':undefined,fontWeight:active?600:400}},text+' '+count);
  const line={className:'flex flex-wrap items-center gap-1'};
  const toolbar=h('div',{className:'space-y-2 text-xs',style:{fontVariantNumeric:'tabular-nums',position:'sticky',top:0,zIndex:1,paddingBottom:8,background:'var(--popover, var(--background))'}},
    h('div',line,h('input',{type:'search',autoComplete:'off','aria-label':'搜索本次检查结果',placeholder:'序号 / 标签 / 后四位 / 失败原因',
      className:'min-w-0 flex-1 rounded-md border border-border-subtle bg-transparent px-2 py-1 text-xs',value:query,
      onChange:e=>{setPage(0);setQuery(e.target.value)}}),
      h('button',{type:'button',className:'rounded-md px-2 py-1 hover:bg-accent',disabled:!query&&filter==='全部'&&!state,
        onClick:()=>{setPage(0);setQuery('');setFilter('全部');setState('')}},'重置')),
    h('div',line,['全部','成功','失败','401','429'].map(f=>chip(f,matches.filter(x=>byState(x)&&resultIs(x,f)).length,f===filter,()=>{setPage(0);setFilter(f)}))),
    h('div',line,['已启用','已停用'].map(s=>chip(s,matches.filter(x=>byResult(x)&&x.state===s).length,state===s,()=>{setPage(0);setState(state===s?'':s)})),
      h('span',{'aria-live':'polite',className:'text-muted-foreground',style:{marginLeft:'auto'}},'显示 '+shown.length+' / '+rows.length)),
    pages>1?h('nav',{'aria-label':'检查结果翻页',style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:6}},
      changePage('上一页',at-1),h('span',{'aria-live':'polite'},(at+1)+' / '+pages+' 页'),changePage('下一页',at+1)):null,
    !shown.length?h('p',{className:'text-muted-foreground'},'没有匹配的结果，请重置筛选。'):null);
  return {rows:shown.slice(at*size,(at+1)*size),toolbar};
}

function changeCheckPanel(code,once,prefImport){
  const edit=(from,to)=>{code=once(code,from,to)};
  const defs=[cherryAuthEvidence,cherryCheckIssue,cherryCheckIndex,cherryCheckIdentity,cherryCheckMatches,useCherryCheckPanel];
  if(defs.some(fn=>code.includes('function '+fn.name+'(')))throw Error('检查面板函数重名');
  const header='function ApiKeyCheckResults({ keyResults, apiKeyEntries, savingKeyId, onToggleKey }) {';
  edit(header,defs.map(fn=>fn.toString()).join('\n')+'\n'+header+'\n\tconst panel=useCherryCheckPanel(keyResults,apiKeyEntries);');
  edit('import_jsx_runtime.jsx)("div", {\n\t\t"data-ui": "settings.api-key-check-results",',
       'import_jsx_runtime.jsxs)("div", {\n\t\t"data-ui": "settings.api-key-check-results",');
  edit('children: keyResults.map((result) => {','children: [panel.toolbar,panel.rows.map((row) => {\n\t\t\tconst {result}=row;');
  edit('children: healthCheckErrorToDisplayString(result.error)\n\t\t\t\t}) : null]\n\t\t\t}, "provider-auth");',
       'children: row.reason\n\t\t\t\t}) : null]\n\t\t\t}, "provider-auth");');
  edit('const currentEntry = apiKeyEntries.find((entry) => entry.id === checkedEntry.id) ?? checkedEntry;', 'const currentEntry = row.current;');
  edit('const label = currentEntry.label?.trim() || t("settings.provider.api_key.unnamed");', 'const label = row.title || t("settings.provider.api_key.unnamed");');
  edit('children: maskApiKey(currentEntry.key)', 'children: row.mask+" · "+row.state');
  edit('children: healthCheckErrorToDisplayString(result.error)\n\t\t\t\t}) : null]\n\t\t\t}, checkedEntry.id);\n\t\t})',
       'children: row.reason\n\t\t\t\t}) : null]\n\t\t\t}, checkedEntry.id);\n\t\t})]');
  edit('children: healthCheckErrorToDisplayString(result.error)\n\t\t}) : null,', 'children: cherryCheckIssue(result.error).reason\n\t\t}) : null,');

  // The two native callers pass enabled entries only. Use the full context for numbering only.
  edit('const options = entries.map((entry) => ({\n\t\tvalue: entry.id,\n\t\tlabel: maskApiKey(entry.key)\n\t}));',
       'const index=cherryCheckIndex(useModelListHealthRun().apiKeyEntries);\n\tconst options=entries.map(entry=>{const identity=cherryCheckIdentity(entry,index);return {value:entry.id,label:identity.caption,identity}});');
  edit('filterOption: filterModelCheckOption,\n\t\t\toptions,','filterOption: (option,q)=>cherryCheckMatches(option.identity,q),\n\t\t\toptions,');
  edit('searchable: entries.length > 5,\n\t\t\tsearchPlaceholder: t("common.search")','searchable: true,\n\t\t\tsearchPlaceholder: "搜索 #序号、标签或后四位"');
  edit('function SingleApiKeyField({ entries, value, disabled, onChange }) {',
       'function SingleApiKeyField({ entries, value, disabled, onChange }) {\n\tconst allEntries=useModelListHealthRun().apiKeyEntries;');
  edit('selectedEntry ? maskApiKey(selectedEntry.key) : "—"','selectedEntry ? cherryCheckIdentity(selectedEntry,cherryCheckIndex(allEntries)).caption : "—"');
  edit('const singleErrorText = healthCheckErrorToDisplayString(singleError);','const singleErrorText = singleError ? cherryCheckIssue(singleError).reason : "";');
  edit('if (singleError) showErrorDetailPopup({ error: singleError });','if (singleError) showErrorDetailPopup({error:{name:"HealthCheckError",message:singleErrorText,stack:null}});');
  return code;
}
module.exports={changeCheckPanel};
