'use strict';
// Render the current dialog's own result only. Never carry a raw credential
// or upstream payload into a tooltip, history cache or log.
function cherryCheckReport(result,entries){
  if(!result||!['ok','failed'].includes(result.kind))return null;
  const items=result.keyResults??[];
  const first=items.length===1?items[0]:null;
  const previous=first?.credential?.kind==='api-key'?first.credential.entry:null;
  const number=previous?entries.findIndex(e=>e.id===previous.id&&e.key===previous.key)+1:0;
  if(previous&&!number)return {kind:'stale',title:'检查对象已变更',detail:'已隐藏旧结果，避免与新密钥混淆。'};
  const identity=number?'#'+number:first?.credential?.kind==='provider-auth'?'服务商认证':'本次检查';
  const elapsed=first?.latency??result.latency;
  const at=Number.isFinite(result.cherryFinishedAt)?new Date(result.cherryFinishedAt).toLocaleTimeString('zh-CN',{hour12:false}):'';
  if(result.kind==='ok')return {kind:'ok',title:identity+' · 连接成功',at,detail:'本次请求已通过。',latency:Number.isFinite(elapsed)&&elapsed>=0?Math.round(elapsed)+' ms':''};
  const problem=cherryCheckIssue(first?.error??result.error);
  if(problem.status===429)return {kind:'limited',title:identity+' · 请求受限 (429)',at,detail:'无法据此判断密钥是否有效，请按服务商要求等待。'};
  return {kind:'failed',title:identity+' · 检查未通过',at,detail:problem.reason};
}
// Details add context without copying any provider payload or headers.
function cherryCheckAdvice(status){
  if(status===401)return '请在服务商控制台核对账号状态和授权范围。仅凭 401 不能判定账号被封禁。';
  if(status===403)return '请检查当前项目是否有权使用该模型，以及服务商是否限制了本次访问。';
  if(status===404)return '请核对服务商的接口地址和模型名称。找不到模型不代表密钥失效。';
  if(status===402)return '请在服务商控制台查看余额和计费状态。';
  if(status===408||status===504)return '请求没有及时完成。请检查网络和服务商的响应状态。';
  if(status>=500)return '服务端或网关未能完成请求。请先查看服务商状态，不能据此判定密钥失效。';
  return '请核对网络、接口地址和模型设置。这里仅显示本次请求的摘要，不展示原始响应。';
}
function CherrySingleFeedback({report,busy,detail}){
  const h=import_react.createElement;
  const data=busy?{kind:'busy',title:'正在检查…',detail:'等待服务商响应'}:report;
  if(!data)return null;
  const tone=({ok:'var(--success, #15803d)',limited:'var(--warning-subtle-foreground, #a16207)',failed:'var(--destructive, #dc2626)',busy:'var(--primary)'})[data.kind]||'var(--muted-foreground)';
  return h('section',{'aria-live':'polite',role:'status',className:'rounded-lg',style:{padding:'10px 12px',border:'1px solid color-mix(in srgb,'+tone+' 24%,var(--border))',background:'color-mix(in srgb,'+tone+' 5%,transparent)',display:'grid',gap:4,fontSize:12,lineHeight:'18px'}},
    h('div',{style:{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}},
      h('span',{'aria-hidden':true,style:{height:8,width:8,borderRadius:'50%',background:tone}}),h('strong',{style:{fontSize:13}},data.title),
      data.latency?h('span',{style:{marginLeft:'auto',fontVariantNumeric:'tabular-nums',fontWeight:550}},data.latency):null,
      data.kind==='failed'&&detail?h('button',{type:'button',onClick:detail,className:'text-muted-foreground hover:text-foreground',style:{marginLeft:'auto'}},'查看详情 ›'):null),
    h('div',{className:'text-muted-foreground',style:{paddingLeft:16,overflowWrap:'anywhere'}},data.at?'上次检测 '+data.at+' · ':'',data.detail));
}
function CherryRunSummary({models,entries,selection,usesKeys}){
  const h=import_react.createElement;
  const n=usesKeys?selection.mode==='single'?Number(entries.some(x=>x.id===selection.keyId)):entries.length:0;
  const total=models*(usesKeys?n:1);
  const count=usesKeys?n+' 把密钥':'服务商认证';
  return h('div',{'aria-label':'本次检查范围',className:'rounded-lg bg-muted/50 text-xs',style:{padding:'9px 12px',display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap',lineHeight:'18px'}},
    h('span',{className:'text-muted-foreground'},models+' 个可检测模型 × '+count),
    h('strong',{style:{fontVariantNumeric:'tabular-nums'}},'共 '+total+' 个组合'));
}
function changeCheckFeedback(source,once){
  let out=source;
  const replace=(from,to)=>{out=once(out,from,to)};
  const scope='function cherryScopeLost(view,canSelect,single,all,enabled){';
  replace(scope,[cherryCheckReport,cherryCheckAdvice,CherrySingleFeedback,CherryRunSummary].map(f=>f.toString()).join('\n')+'\n'+scope);
  replace('if (outcome === "passed") setModelCheckOpen(false);','// Keep the single result in place until explicitly closed.');
  replace('const openModelCheck = (0, import_react.useCallback)(() => {\n\t\tresetSingleModelResult();\n\t\tsetModelCheckOpen(true);\n\t}, [resetSingleModelResult]);','const openModelCheck = (0, import_react.useCallback)(() => { setModelCheckOpen(true); }, []);');
  replace('setSingleModelResult(result);','setSingleModelResult({...result,cherryFinishedAt:Date.now()});');
  replace('message:singleErrorText,stack:null', 'message:singleErrorText+"\\n\\n"+cherryCheckAdvice(cherryCheckIssue(singleError).status),stack:null');
  const start=out.indexOf('singleErrorText ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {');
  const end=out.indexOf(' : null]\n\t\t\t\t}) : /* @__PURE__ */',start);
  const legacy=out.slice(start,end);
  if(start<0||end<=start||legacy.length>3600||!legacy.includes('onClick: handleShowConnectionErrorDetail'))throw Error('单模型检查反馈结构变更');
  replace(legacy+' : null',`import_react.createElement(CherrySingleFeedback,{report:showSingleResult?cherryCheckReport(singleModelResult,health.apiKeyEntries):null,busy:health.isSingleModelChecking,detail:singleError?handleShowConnectionErrorDetail:undefined})`);
  const all='showKeyScope ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ApiKeyScopeField, {';
  replace(all,`import_react.createElement(CherryRunSummary,{models:checkableModels.length,entries:enabledApiKeyEntries,selection:effectiveAllKeySelection,usesKeys:showKeyScope}),\n`+all);
  replace('const showSingleResult = singleModelResult != null && selectedModel != null && singleModelResult.model.id === selectedModel.id;',
    `const previousKey=singleModelResult?.keyResults?.find(r=>r.credential?.kind==='api-key')?.credential?.entry;
  const showSingleResult=!!singleModelResult&&!!selectedModel&&singleModelResult.model?.id===selectedModel.id&&(!previousKey||previousKey.id===singleKeyId);`);
  const begin=out.indexOf('function ModelCheckDialog() {'),endDialog=out.indexOf('function ProviderModelCheck(',begin);
  const area=out.slice(begin,endDialog);
  if(begin<0||endDialog<begin||area.split('children: t("settings.models.check.start")').length!==3)throw Error('检查按钮入口不兼容');
  const action='children: t("settings.models.check.start")';
  const first=area.indexOf(action),last=area.lastIndexOf(action);
  const buttonText=`children: health.isSingleModelChecking?'检查中…':health.canSelectApiKey&&selectedKeyEntry?'检查 #'+(health.apiKeyEntries.indexOf(selectedKeyEntry)+1):t('settings.models.check.start')`;
  const afterText=`children: needsReview?'请先确认范围':isStarting?'正在启动…':t('settings.models.check.start')`;
  for(const [pos,label] of [[first,buttonText],[last,afterText]]){
    const from=area.lastIndexOf('loading:',pos);
    const marker=area.slice(from,pos+action.length);
    if(from<0||marker.length>300||!marker.includes('handleStart()'))throw Error('检查按钮行为变更');
    replace(marker,marker.slice(0,-action.length)+label);
  }
  return out;
}
module.exports={changeCheckFeedback};
