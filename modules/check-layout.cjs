'use strict';
function CherryCheckTabs({view,change,disabled,hasKeys}){
  const h=import_react.createElement;
  const tabs=[['single','单模型检查'],...(hasKeys?[['review','自选预检']]:[]),['all','全部模型']];
  return h('div',{role:'group','aria-label':'检查方式',className:'rounded-xl bg-muted/60',style:{display:'grid',gridTemplateColumns:'repeat('+tabs.length+', minmax(0,1fr))',padding:4,gap:4}},
    tabs.map(([id,label])=>h('button',{key:id,type:'button',disabled,'aria-pressed':view===id,className:'rounded-lg hover:bg-accent disabled:opacity-50',
      style:{height:32,paddingInline:3,fontSize:13,fontWeight:view===id?600:450,background:view===id?'var(--background)':undefined,color:view===id?'var(--foreground)':'var(--muted-foreground)',boxShadow:view===id?'0 1px 3px #00000015':undefined},
      onClick:()=>change(id)},label)));
}
function changeCheckLayout(source,once){
  let code=source;const edit=(a,b)=>{code=once(code,a,b)};
  const defs=[...Object.values(require('./check-review.cjs')),CherryCheckTabs];
  const top='function cherryScopeLost(view,canSelect,single,all,enabled){';
  edit(top,defs.map(fn=>fn.toString()).join('\n')+'\n'+top);
  const view='const [view, setView] = (0, import_react.useState)("single");';
  edit(view,view+`\n  const [approval,approve]=import_react.useState(null);
  const [short,setShort]=import_react.useState(null);
  const subset=short?.provider===health.providerId?short.ids:null;
  const switchView=next=>{approve(null);setView(next)};
  import_react.useEffect(()=>{if(!health.modelCheckOpen)setShort(null)},[health.modelCheckOpen,health.providerId]);`);
  const oldActive='const missingChoice=cherryScopeLost(view,health.canSelectApiKey,singleKeyId,allKeySelection,enabledApiKeyEntries);';
  edit(oldActive,`const singleList=subset?enabledApiKeyEntries.filter(k=>subset.has(k.id)):enabledApiKeyEntries;
  const missingChoice=cherryScopeLost(view,health.canSelectApiKey,singleKeyId,allKeySelection,view==='single'?singleList:enabledApiKeyEntries)||(view==='single'&&!!subset&&!singleList.length);
  const limitList=ids=>{
    const selected=new Set(ids);
    const initial=enabledApiKeyEntries.find(entry=>selected.has(entry.id));
    if(!initial)return;
    setShort({provider:health.providerId,ids:selected});
    setSingleKeyId(initial.id);health.resetSingleModelResult();switchView('single');
  };`);
  edit('const selectedKeyEntry = singleKeyId?enabledApiKeyEntries.find((entry) => entry.id === singleKeyId):enabledApiKeyEntries[0];','const selectedKeyEntry = singleKeyId?singleList.find((entry) => entry.id === singleKeyId):singleList[0];');
  edit('entries: enabledApiKeyEntries,','entries: singleList,');
  edit('enabledApiKeyEntries.length===1?import_react.createElement(Button,',`(view==='single'?singleList:enabledApiKeyEntries).length===1?import_react.createElement(Button,`);
  edit('const id=enabledApiKeyEntries[0].id;',`const id=(view==='single'?singleList:enabledApiKeyEntries)[0].id;`);
  edit('const singleModelResult = health.singleModelResult;',`const reviewing=view==='review';
  const wide=view==='all'&&showKeyScope&&effectiveAllKeySelection.mode==='all'&&enabledApiKeyEntries.length>1;
  const needsReview=wide&&(!approval||approval.entries!==health.apiKeyEntries||approval.models!==health.models||approval.provider!==health.providerId);
  const singleModelResult = health.singleModelResult;`);
  edit('setView("single");\n\t}, [health.modelCheckOpen]);','switchView("single");\n\t}, [health.modelCheckOpen]);');
  edit('if(missingChoice)return;\n\t\tsetIsStarting(true);',`if(missingChoice)return;
    if(reviewing||needsReview||isStarting||health.isModelChecking||(view==='single'&&subset&&singleKeySelection.mode!=='single'))return;
    approve(null);
    setIsStarting(true);`);
  edit('const startDisabled = missingChoice || isStarting || health.isModelChecking', 'const startDisabled = missingChoice || reviewing || needsReview || isStarting || health.isModelChecking');
  edit('className: view === "single" ? "gap-4 sm:max-w-[520px]" : "flex max-h-[calc(100vh-2rem)] flex-col gap-4 sm:max-w-145",',
    'className: "flex max-h-[calc(100vh-2rem)] flex-col gap-4 sm:max-w-145", style:{width:"min(600px,calc(100vw - 28px))",maxWidth:600,gap:14,overflowY:"auto"},');
  edit('children: t(view === "single" ? "message.api.check.model.title" : "settings.models.check.title")', 'children: "模型与密钥检查"');
  const content='view === "single" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {\n\t\t\t\t\tclassName: "space-y-4",';
  edit(content,`import_react.createElement(CherryCheckTabs,{view,change:switchView,disabled:controlsDisabled,hasKeys:health.canSelectApiKey}),
    view==='single'&&subset?import_react.createElement('div',{className:'rounded-lg bg-muted/50 text-xs',style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,padding:'8px 10px'}},
      '候选 '+singleList.length+' 把 · 每次仅检查一把',import_react.createElement('button',{type:'button',disabled:controlsDisabled,className:'text-primary',onClick:()=>{setShort(null);health.resetSingleModelResult()}},'清除限制')):null,
    reviewing?import_react.createElement(CherryReviewDesk,{health,close:health.closeModelCheck,initial:subset,apply:limitList},health.providerId):`+content);
  edit('missingChoice?import_react.createElement(\'div\',',`!reviewing&&missingChoice?import_react.createElement('div',`);
  const footer='view === "single" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, {';
  edit(footer,`wide?import_react.createElement('label',{className:'rounded-lg border border-border bg-muted/40 text-xs',style:{display:'flex',alignItems:'start',gap:8,padding:10,lineHeight:'18px'}},
    import_react.createElement('input',{type:'checkbox',style:{marginTop:3},checked:!needsReview,disabled:controlsDisabled,onChange:e=>approve(e.target.checked?{entries:health.apiKeyEntries,models:health.models,provider:health.providerId}:null)}),
    '确认检查全部 '+enabledApiKeyEntries.length+' 把启用密钥。可能产生费用并触发限流；429 不代表密钥无效。'):null,
    reviewing?null:`+footer);
  edit('onChange: setAllKeySelection','onChange: next=>{approve(null);setAllKeySelection(next)}');
  const marker='children: t("settings.models.check.model_button_caption")';
  const tail=code.indexOf(marker),start=code.lastIndexOf('/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {',tail);
  const stop=code.indexOf('})',tail)+2;
  if(start<0||tail<0||stop-start>500||!code.slice(start,stop).includes('setView("all")'))throw Error('Unexpected single-check footer');
  edit(code.slice(start,stop),`import_react.createElement('span',{className:'text-xs text-muted-foreground'},health.canSelectApiKey?'仅检查当前所选项':'使用服务商认证')`);
  // Rate limits stay visible, separate from authentication or key failures.
  edit('const failedCount = result.keyResults.filter((key) => key.status === HealthStatus.FAILED).length;',`const limitedCount=result.keyResults.filter(k=>k.kind==='failed'&&cherryCheckIssue(k.error).status===429).length;
    const failedCount = result.keyResults.filter((key) => key.status === HealthStatus.FAILED).length-limitedCount;`);
  edit('const label = result.kind === "skipped" ? t("settings.models.check.status_skipped")',`const label = limitedCount?((failedCount>0?failedCount+' 失败 · ':'')+limitedCount+' 受限'):result.kind === "skipped" ? t("settings.models.check.status_skipped")`);
  edit('const color = result.kind === "ok" ? "text-success" : result.kind === "skipped"', 'const color = limitedCount&&!failedCount?"text-warning":result.kind === "ok" ? "text-success" : result.kind === "skipped"');
  edit('const Icon = result.kind === "skipped" ? Info : result.kind === "ok" ? CircleCheck : partial ? CircleAlert : CircleX;', 'const Icon = limitedCount&&!failedCount?CircleAlert:result.kind === "skipped" ? Info : result.kind === "ok" ? CircleCheck : partial ? CircleAlert : CircleX;');
  edit('const passed = result.status === HealthStatus.SUCCESS;\n\t\t\tconst label = row.title', 'const limited=row.status===429; const passed = result.status === HealthStatus.SUCCESS;\n\t\t\tconst label = row.title');
  edit('passed ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "size-4 shrink-0 text-success" }) :','limited?import_react.createElement(CircleAlert,{className:"size-4 shrink-0 text-warning"}):passed ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "size-4 shrink-0 text-success" }) :');
  edit('className: passed ? "text-success" : "text-error",\n\t\t\t\t\t\t\t\tchildren: t(passed ? "settings.models.check.passed" : "settings.models.check.failed")', 'className:limited?"text-warning":passed?"text-success":"text-error",children:limited?"受限 · 未判定":t(passed?"settings.models.check.passed":"settings.models.check.failed")');
  edit('className: "mt-2 whitespace-pre-wrap break-words border-border-subtle border-t pt-2 text-error text-xs",\n\t\t\t\t\tchildren: row.reason','className: "mt-2 whitespace-pre-wrap break-words border-border-subtle border-t pt-2 text-xs "+(limited?"text-warning":"text-error"),children: row.reason');
  return code;
}
module.exports={changeCheckLayout};
