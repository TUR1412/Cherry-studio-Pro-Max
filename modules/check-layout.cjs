'use strict';
// Keep both native pages, the single-key picker and the scope selector. The
// previous local-only shortlist was not a check mode and is no longer mounted.
function changeCheckLayout(source,once){
  let code=source;
  function edit(a,b){code=once(code,a,b)}
  const view='const [view, setView] = (0, import_react.useState)("single");';
  edit(view,view+'\n  const [approval,approve]=import_react.useState(null);');
  const result='const singleModelResult = health.singleModelResult;';
  edit(result, [
    'const wide=view==="all"&&showKeyScope&&effectiveAllKeySelection.mode==="all"&&enabledApiKeyEntries.length>1;',
    'const needsReview=wide&&(!approval||approval.entries!==health.apiKeyEntries||approval.models!==health.models||approval.provider!==health.providerId);',
    result
  ].join('\n'));
  edit('setView("single");\n\t}, [health.modelCheckOpen]);','approve(null);setView("single");\n\t}, [health.modelCheckOpen]);');
  edit('onClick: () => setView("all"),','onClick: () => {approve(null);setView("all")},');
  edit('onChange: setAllKeySelection','onChange: next=>{approve(null);setAllKeySelection(next)}');
  edit('if(missingChoice)return;\n\t\tsetIsStarting(true);',
    'if(missingChoice)return;\n\t\tif(needsReview||isStarting||health.isModelChecking)return;\n\t\tapprove(null);setIsStarting(true);');
  edit('const startDisabled = missingChoice || isStarting || health.isModelChecking',
    'const startDisabled = missingChoice || needsReview || isStarting || health.isModelChecking');
  edit('!selectedModel : sortedModels.length === 0);','!selectedModel : checkableModels.length === 0);');
  // Closing the dialog does not cancel a running check.
  for(const depth of [6,7]){
    const close='onClick: health.closeModelCheck,\n'+'\t'.repeat(depth)+'children: t("common.cancel")';
    edit(close,close.replace('common.cancel','common.close'));
  }
  const size='className: view === "single" ? "gap-4 sm:max-w-[520px]" : "flex max-h-[calc(100vh-2rem)] flex-col gap-4 sm:max-w-145",';
  edit(size,size+'\n\t\t\tstyle:{maxHeight:"calc(100dvh - 32px)",width:"calc(100vw - 32px)",maxWidth:view==="single"?520:580,overflowY:"auto",gap:16},');
  const footer='view === "single" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, {';
  const confirm=[
    'wide?import_react.createElement("label",{className:"rounded-lg border border-border bg-muted/30 text-xs",style:{display:"flex",alignItems:"center",gap:9,padding:"10px 12px",lineHeight:"18px",cursor:"pointer"}},',
    '  import_react.createElement("input",{type:"checkbox",checked:!needsReview,disabled:controlsDisabled,style:{accentColor:"var(--primary)"},onChange:e=>approve(e.target.checked?{entries:health.apiKeyEntries,models:health.models,provider:health.providerId}:null)}),',
    '  "我确认本次范围包含全部 "+enabledApiKeyEntries.length+" 把已启用密钥"):null,'
  ].join('\n');
  edit(footer,confirm+'\n'+footer);
  const back='className: "shrink-0",\n\t\t\t\t\tchildren: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {\n\t\t\t\t\t\tvariant: "outline",\n\t\t\t\t\t\tonClick: health.closeModelCheck,';
  edit(back,back.replace('className: "shrink-0",','className: "shrink-0", style:{display:"flex",flexDirection:"row",alignItems:"center",flexWrap:"wrap",gap:8},').replace('children: [',
    'children: [import_react.createElement(Button,{type:"button",variant:"ghost",disabled:controlsDisabled,style:{marginInlineEnd:"auto"},onClick:()=>{approve(null);setView("single")}},t("common.back")),'));
  const buttons='className: "mt-1 flex-row items-center justify-between gap-3 sm:justify-between",';
  edit(buttons,buttons+'style:{flexWrap:"wrap",rowGap:8},');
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
  return require('./check-feedback.cjs').changeCheckFeedback(code,once);
}
module.exports={changeCheckLayout};
