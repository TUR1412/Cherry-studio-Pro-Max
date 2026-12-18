'use strict';
// A selected entry becoming unavailable must never expand the scope of a
// pending manual check. This affects the dialog only, not actual dispatch.
function cherryScopeLost(view,canSelect,single,all,enabled){
  if(!canSelect)return false;
  const id=view==='single'?single:all.mode==='single'?all.keyId:null;
  return !!id&&!enabled.some(k=>k.id===id);
}
function changeCheckScope(source,once){
  let code=source;
  function edit(from,to){code=once(code,from,to)}
  const resultButton='onToggleKey ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Switch, {';
  edit(resultButton,'onToggleKey && row.current && !row.stale ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Switch, {');
  edit('const current=checked&&(index.get(checked.id)?.entry??checked);',
    'const fresh=checked&&index.get(checked.id)?.entry;const stale=!!checked&&(!fresh||checked.key!==fresh.key);const current=stale?checked:fresh;');
  edit('return {result,current,...(current?cherryCheckIdentity(current,index):{}),',
    'return {result,current,stale,...(current?cherryCheckIdentity(current,stale?new Map():index):{}),');
  edit('state:current?(current.isEnabled?', 'state:stale?"已变更，请重新检查":current?(current.isEnabled?');
  const top='function ModelCheckDialog() {';
  edit(top,cherryScopeLost.toString()+'\n'+top);
  edit('const effectiveAllKeySelection = getEffectiveKeySelection(allKeySelection, health.apiKeyEntries);','const effectiveAllKeySelection = allKeySelection;');
  edit('const selectedKeyEntry = enabledApiKeyEntries.find((entry) => entry.id === singleKeyId) ?? enabledApiKeyEntries[0];',`const missingChoice=cherryScopeLost(view,health.canSelectApiKey,singleKeyId,allKeySelection,enabledApiKeyEntries);
  const selectedKeyEntry = singleKeyId?enabledApiKeyEntries.find((entry) => entry.id === singleKeyId):enabledApiKeyEntries[0];`);
  edit('setSingleKeyId((current) => current && enabledApiKeyEntries.some((entry) => entry.id === current) ? current : enabledApiKeyEntries[0]?.id ?? "");','setSingleKeyId((current)=>current || enabledApiKeyEntries[0]?.id || "");');
  edit('const handleStart = async () => {\n\t\tsetIsStarting(true);','const handleStart = async () => {\n\t\tif(missingChoice)return;\n\t\tsetIsStarting(true);');
  const display='const singleErrorText = singleError ? cherryCheckIssue(singleError).reason : "";';
  edit(display,`const lastChecked=showSingleResult?singleModelResult?.keyResults?.find(r=>r.kind==='failed'&&r.credential?.kind==='api-key')?.credential?.entry:undefined;
  const lastNumber=lastChecked?health.apiKeyEntries.findIndex(k=>k.id===lastChecked.id&&k.key===lastChecked.key)+1:0;
  const singleErrorText=singleError?((lastNumber?'上次检查 #'+lastNumber+' · ':'')+cherryCheckIssue(singleError).reason):'';`);
  edit('const startDisabled = isStarting || health.isModelChecking || health.requiresApiKey', 'const startDisabled = missingChoice || isStarting || health.isModelChecking || health.requiresApiKey');
  const footer='view === "single" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, {';
  edit(footer,`missingChoice?import_react.createElement('div',{role:'status',className:'rounded-lg border border-border bg-muted/30 p-3 text-xs',style:{display:'grid',gap:6}},
    import_react.createElement('strong',null,'上次选择的密钥已停用或移除'),
    import_react.createElement('span',null,'请重新选择。不会自动改测其他密钥。可在密钥管理里查看上次的异常详情。'),
    enabledApiKeyEntries.length===1?import_react.createElement(Button,{size:'sm',variant:'outline',type:'button',disabled:controlsDisabled,onClick:()=>{
      const id=enabledApiKeyEntries[0].id;
      if(view==='single'){setSingleKeyId(id);health.resetSingleModelResult()}else setAllKeySelection({mode:'single',keyId:id});
    }},'选用剩余的一把'):null):null,
  `+footer);
  return require('./check-layout.cjs').changeCheckLayout(code,once);
}
module.exports={cherryScopeLost,changeCheckScope};
