'use strict';
const controls=require('./key-controls.cjs');
function changeDrawer(code,once,preferenceImport) {
  const match=preferenceImport.match(/import \{ (\w+) as usePreference,.* from ("[^"\n]+")/);
  if(!match || code.includes('useCherryHealthPref'))throw Error('偏好入口不兼容');
  const additional='import { '+match[1]+' as useCherryHealthPref } from '+match[2]+';\n';
  const defs=Object.values(controls).map(x=>x.toString()).join('\n');
  const edit=(a,b)=>{code=once(code,a,b)};
  const batch=Object.values(require('./protocols.cjs')).map(fn=>fn.toString()).join('\n');
  const listHeader='function ProviderList({ selectedProviderId, filterModeHint, onSelectProvider, onCustomProviderCreated }) {';
  for(const dep of ['useProviderActions','dataApiService','useInvalidateCache','isLoginBasedProvider','isProviderSettingsListVisibleProvider','getFancyProviderName','ProviderSettingsDrawer','getProviderHostTopology','validateApiHost','isCherryAIProvider']){
    if(!code.includes(dep))throw Error('缺少协议管理接口：'+dep);
  }
  edit(listHeader,batch+'\n'+listHeader);
  edit('className: providerListClasses.addFooter,\n\t\t\t\tchildren: addProviderButton',
       'className: providerListClasses.addFooter,\n\t\t\t\tchildren: import_react.createElement("div",{style:{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:6}},addProviderButton,import_react.createElement(CherryProtocolBatch,{providers,disabled:dragging}))');
  const top='function ProviderApiKeyListDrawer({ providerId, open, onClose }) {';
  edit(top,additional+defs+'\n'+top);
  // Remount the SWR reader on provider changes: it keeps the previous data by default.
  const mount='(0, import_jsx_runtime.jsx)(ProviderApiKeyListDrawer, {\n\t\tproviderId,\n\t\topen: keyListOpen,\n\t\tonClose: () => setKeyListOpen(false)\n\t}';
  edit(mount+')',mount+', providerId)');
  edit('const { data: apiKeysData, isLoading: isLoadingApiKeys } = useProviderApiKeys(providerId);',
       'const { data: apiKeysData, isLoading: isLoadingApiKeys, refetch: cherryRefresh } = useProviderApiKeys(providerId);');
  const label='t("settings.provider.api_key.label") }), meta.apiKeyWebsite';
  edit(label,'t("settings.provider.api_key.label") }), import_react.createElement(KeyHealthLink,{providerId,entries:isLoadingApiKeys?[]:apiKeys,show:()=>setKeyListOpen(true),refresh:cherryRefresh}), meta.apiKeyWebsite');
  for(const dep of ['ChevronRight','ChevronDown','Trash2','Plus','Search']){
    if(!code.includes(' as '+dep+' } from'))throw Error('密钥管理图标缺失：'+dep);
  }
  edit('const { data: apiKeysData } = useProviderApiKeys(providerId);','const { data: apiKeysData, refetch: refreshKeys } = useProviderApiKeys(providerId);');
  edit('const { addApiKey, updateApiKey, deleteApiKey } = useProviderMutations(providerId);','const { addApiKey, updateApiKey, deleteApiKey, cherryManageKeys, cherryImportKeys } = useProviderMutations(providerId);');
  const enabled='const enabledCount = apiKeys.filter((item) => item.isEnabled).length;';
  edit(enabled,[
    'const [rows]=useCherryHealthPref("chat.retry.local_health_v2",{optimistic:false});',
    'const [automatic,setAuto]=useCherryHealthPref("chat.retry.local_auto_pause_v2");',
    'const [tab,setTab]=import_react.useState("all"),[query,setQuery]=import_react.useState("");',
    'const [page,setPage]=import_react.useState(0),pageSize=32,[healthyOnly,setHealthyOnly]=import_react.useState(false);',
    'const [keyPanel,setKeyPanel]=import_react.useState(""),[importNotice,showImport]=import_react.useState("");',
    'const importing=open&&keyPanel==="import";',
    'import_react.useLayoutEffect(()=>{setKeyPanel("");showImport("");setTab("all");setQuery("");setPage(0);setHealthyOnly(false)},[open,providerId]);',
    'const [marks]=useCherryHealthPref("chat.retry.local_start_marks_v1");',
    'const [notes]=useCherryHealthPref("chat.retry.local_auth_notes_v1");',
    'const state=import_react.useMemo(()=>{const s=keyOverview(providerId,apiKeys,rows);s.index=cherryKeySearchIndex(s,providerId,marks,notes);return s},[providerId,apiKeys,rows,marks,notes]);',
    'const enabledCount=state.enabled;',
    'const {filtered,needle,pending,histories,issues}=import_react.useMemo(()=>cherryKeySelection(state,tab,query,editingId,healthyOnly),[state,tab,query,editingId,healthyOnly]);',
    'const editIndex=editingId?filtered.findIndex(entry=>entry.id===editingId):-1;',
    'const currentPage=editIndex>=0?Math.floor(editIndex/pageSize):Math.max(0,Math.min(page,Math.ceil(filtered.length/pageSize)-1));',
    'import_react.useLayoutEffect(()=>{if(page!==currentPage)setPage(currentPage)},[page,currentPage]);',
    'const visibleKeys=open&&!importing&&!draft?.isNew?filtered.slice(currentPage*pageSize,(currentPage+1)*pageSize):[];'
  ].join('\n'));
  const toggle='await persist(() => updateApiKey(entry.id, { isEnabled }));\n\t}, [persist, updateApiKey]);';
  edit(toggle,toggle+'\n'+[
    'const matched=filtered.length;',
    'const selection=useCherrySelection({providerId,open,panel:keyPanel,tab,query,healthyOnly,filtered,visibleKeys,state});',
    'const keyActions=useCherryKeyActions({providerId,open,state,rows,persist,cherryManageKeys,refetch:refreshKeys,pending,histories,issues,matched,selection});',
    'const {review,clearHistory}=keyActions;',
    'const resetNotice=()=>{showImport("");keyActions.resetNotice()};',
    'const picker=useCherryKeyPicker({providerId,open,state,persist,refetch:refreshKeys,resetNotice,setNotice:showImport});',
    'const select=v=>{resetNotice();picker.expand(null);setTab(v);setPage(0);setHealthyOnly(false)};',
    'const search=v=>{resetNotice();picker.expand(null);setQuery(v);setPage(0)};',
    'const filterHealthy=()=>{select("all");setHealthyOnly(!healthyOnly)};',
    'const resetFilters=()=>{select("all");search("")};',
    'const locate=()=>{const id=state.index.last,n=state.ordinals.get(id);if(n){select("all");search("#"+n);setKeyPanel("");picker.expand(id)}};',
    'const numberMatch=/^#\\d+$/.test(needle)?filtered[0]?.id:null;',
    'const lastMatch=import_react.useRef(null),listNode=import_react.useRef(null);',
    'import_react.useLayoutEffect(()=>{const node=listNode.current?.querySelector?.("[data-slot=scroll-area-viewport]");if(node)node.scrollTop=0},[needle]);',
    'import_react.useLayoutEffect(()=>{const prev=lastMatch.current;lastMatch.current={needle,id:numberMatch};if(prev?.needle===needle&&prev.id&&numberMatch&&numberMatch!==prev.id){setQuery("");picker.expand(null);setPage(0)}},[needle,numberMatch]);',
    'import_react.useEffect(()=>{if(!importNotice)return;const timer=setTimeout(()=>showImport(""),4200);return ()=>clearTimeout(timer)},[importNotice]);',
    'import_react.useLayoutEffect(()=>{if(review||draft)picker.expand(null)},[review,!!draft]);',
    'const toolbar=importing?import_react.createElement(CherryImportKeys,{providerId,entries:apiKeys,submit:cherryImportKeys,persist,busy:saving,close:()=>setKeyPanel(""),complete:msg=>{setKeyPanel("");select("all");search("");showImport(msg)}},providerId):import_react.createElement(KeyHealthTools,{state,tab,select,query,search,selection,locate,resetFilters,disabled:saving||!!draft,automatic,setAuto,pending,histories,issues,matched,healthyOnly,filterHealthy,...keyActions,panel:keyPanel,notice:importNotice,mode:id=>{resetNotice();picker.expand(null);setKeyPanel(id)}});',
    'const pages=!importing&&!draft?.isNew&&import_react.createElement(CherryKeyPages,{count:matched,page:currentPage,size:pageSize,go:n=>{setPage(n);picker.expand(null)},disabled:saving||!!draft||!!review});'
  ].join('\n'));
  const summary='className: apiKeyListClasses.summaryMeta,';
  edit(summary,summary+'style:{display:"flex",alignItems:"center",justifyContent:"space-between",gap:6,flexWrap:"wrap",width:"100%",fontVariantNumeric:"tabular-nums"},');
  const summaryItems='enabledCount,\n\t\t\t\t" / ",\n\t\t\t\tapiKeys.length,\n\t\t\t\t" ",\n\t\t\t\tt("settings.provider.api_key.enabled_suffix")';
  edit(summaryItems,'import_react.createElement("span",null,'+summaryItems+'),pages');
  const list='children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {\n\t\t\t\tclassName: apiKeyListClasses.listWrap,';
  edit(list,'children: [toolbar,!importing&&'+list.slice('children: ['.length)+'ref:listNode,');
  const bottom='}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {\n\t\t\t\tclassName: "w-full",\n\t\t\t\tvariant: "secondary",\n\t\t\t\tsize: "sm",\n\t\t\t\tdisabled: !!draft || saving,\n\t\t\t\tonClick: startAdd,';
  edit(bottom,bottom.replace('}), /*','},tab+":"+currentPage+":"+healthyOnly+":"+!!draft?.isNew),!importing&& /*').replace('!!draft || saving,','!!draft || saving || !!review || selection.active,'));
  edit('apiKeys.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {',
       'apiKeys.length && !filtered.length && !draft ? import_react.createElement("div",{role:"status",className:"px-4 py-6 text-center text-muted-foreground text-sm"},tab==="issues"&&!needle?"暂无异常密钥":tab==="history"&&!needle?"暂无历史异常":"无匹配密钥") : null,\nvisibleKeys.map((entry) => (0, import_jsx_runtime.jsx)("div", {\nstyle:{paddingBlock:9,paddingInline:12,...(state.flags.has(entry.id)&&state.flags.get(entry.id).historical!==true?{background:"color-mix(in srgb, var(--destructive, #dc2626) 3%, transparent)",boxShadow:"inset 2px 0 var(--destructive, #dc2626)"}:{})},');
  edit('className: apiKeyListClasses.listScroller,','className: apiKeyListClasses.listScroller,style:{maxHeight:review?"min(48vh, max(116px, calc(100vh - 496px)))":keyPanel==="manage"||keyPanel==="pick"?"min(52vh, max(124px, calc(100vh - 472px)))":"min(60vh, max(132px, calc(100vh - 394px)))"},');
  const row='(0, import_jsx_runtime.jsx)(ApiKeyDisplayRow, {';
  edit(row,row+'\nhealth: state.flags.get(entry.id), onClearHistory: draft||selection.active?undefined:()=>clearHistory(entry),picker,selection,searchInfo:state.index.byId.get(entry.id),ordinal:state.ordinals.get(entry.id),blockPick:!!draft,');
  edit('saving,\n\t\t\t\t\t\t\t\tonEdit: () => startEdit(entry),','saving: saving || !!review,\n\t\t\t\t\t\t\t\tonEdit: () => startEdit(entry),');
  edit('function ApiKeyDisplayRow({ entry, saving, onEdit, onRemove, onToggleEnabled }) {',
       'function ApiKeyDisplayRow({ entry, saving, onEdit, onRemove, onToggleEnabled, health, onClearHistory, picker, selection, searchInfo, ordinal, blockPick }) {');
  const display='className: apiKeyListClasses.keyDisplayRow,\n\t\tchildren: [';
  edit(display,'className: apiKeyListClasses.keyDisplayRow,style:{flexWrap:"wrap",rowGap:5,columnGap:7},\n\t\tchildren: [selection.active?import_react.createElement("input",{type:"checkbox",checked:selection.has(entry),disabled:saving,"aria-label":"选择密钥 #"+ordinal,onChange:()=>selection.toggle(entry),style:{width:16,height:16,cursor:"pointer",accentColor:"var(--primary)"}}):null,import_react.createElement(CherryKeyNumber,{entry,picker,ordinal,disabled:saving||blockPick||selection.active}),');
  edit('title: t("settings.provider.api_key.copy"),\n\t\t\t\tclassName:', 'title: t("settings.provider.api_key.copy"),disabled:saving||selection.active,\n\t\t\t\tclassName:');
  const keyActionsAnchor='className: apiKeyListClasses.keyRowActions,\n\t\t\tchildren: [\n\t\t\t\t/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Tooltip, {\n\t\t\t\t\tcontent: t("settings.provider.api_key.copy"),';
  edit(keyActionsAnchor,'style:selection.active?{display:"none"}:undefined,'+keyActionsAnchor);
  const actionsEnd='onCheckedChange: onToggleEnabled\n\t\t\t\t})\n\t\t\t]\n\t\t})';
  edit(actionsEnd+']',actionsEnd+',health?import_react.createElement(KeyHealthFlag,{flag:health,entry,disabled:saving,onClear:onClearHistory}):null,health||searchInfo.note?import_react.createElement(CherryKeyEvidence,{flag:health,note:searchInfo.note,rank:searchInfo.rank,ordinal}):null,picker.expanded===entry.id?import_react.createElement("div",{style:{flex:"1 0 100%",minWidth:0}},import_react.createElement(CherryKeyChoice,{entry,ordinal,health,picker,rank:searchInfo.rank,disabled:saving||blockPick})):null]');
  edit('checked: entry.isEnabled,\n\t\t\t\t\tdisabled: saving,','checked: entry.isEnabled,\n"aria-label": (entry.isEnabled?"停用 ":"启用 ")+maskStoredApiKey(entry.key),\n\t\t\t\t\tdisabled: saving,');
  // Keep the chooser inside the scroll area so a nested portal cannot hide it.
  const start=code.indexOf('addableEndpointTypes.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DropdownMenu, {');
  const stop=code.indexOf('/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ProviderImageEndpointFields, {',start);
  const original=code.slice(start,stop).trimEnd();
  if(start<0||stop<start||original.length>1700||!original.includes('onSelect: () => handleAddEndpoint(type)'))throw Error('请求配置的端点选择组件已变化');
  edit('const label = labelKey ? t(labelKey) : isInitialPrimary ? t("settings.provider.api_host") : type;',
       'const label = type === ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS ? "OpenAI Chat Completions" : labelKey ? t(labelKey) : isInitialPrimary ? t("settings.provider.api_host") : type;');
  edit(original, [
    'addableEndpointTypes.length > 0 && import_react.createElement("div",{className:"space-y-1.5",',
    ' onKeyDown:e=>{if(addEndpointOpen && e.key==="Escape"){e.preventDefault();e.stopPropagation();setAddEndpointOpen(false);e.currentTarget.querySelector("button")?.focus()}}},',
    ' import_react.createElement(Button,{type:"button",variant:"ghost",className:customHeaderDrawerClasses.addRowButton,',
    '  "aria-expanded":addEndpointOpen,"aria-controls":addEndpointOpen?"endpoint-options-"+providerId:undefined,',
    '  onClick:()=>setAddEndpointOpen(v=>!v)},',
    '  import_react.createElement(Plus,{className:"size-2.5 shrink-0","aria-hidden":true,style:{transform:addEndpointOpen?"rotate(45deg)":undefined}}),',
    '  import_react.createElement("span",null,t("settings.provider.more_endpoints.add"))),',
    ' addEndpointOpen && import_react.createElement("div",{id:"endpoint-options-"+providerId,role:"group",',
    '  "aria-label":t("settings.provider.more_endpoints.add"),className:"rounded-lg border border-border p-1",style:{display:"grid",gap:2}},',
    '  addableEndpointTypes.map(type=>import_react.createElement(Button,{key:type,type:"button",variant:"ghost",size:"sm",',
    '   className:"w-full justify-start text-xs",onClick:()=>{handleAddEndpoint(type);requestAnimationFrame(()=>document.getElementById("provider-request-config-endpoint-"+type)?.focus())}},',
    '   type===ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS ? "OpenAI Chat Completions" : t(ENDPOINT_TYPE_LABEL_KEYS[type]))))),'
  ].join('\n'));
  return code;
}
module.exports={changeDrawer};
