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
  edit('const { data: apiKeysData, isLoading: isLoadingApiKeys } = useProviderApiKeys(providerId);',
       'const { data: apiKeysData, isLoading: isLoadingApiKeys, refetch: cherryRefresh } = useProviderApiKeys(providerId);');
  const label='t("settings.provider.api_key.label") }), meta.apiKeyWebsite';
  edit(label,'t("settings.provider.api_key.label") }), import_react.createElement(KeyHealthLink,{providerId,entries:apiKeys,show:()=>setKeyListOpen(true),refresh:cherryRefresh}), meta.apiKeyWebsite');
  const enabled='const enabledCount = apiKeys.filter((item) => item.isEnabled).length;';
  edit(enabled,enabled+'\n'+[
    'const [rows]=useCherryHealthPref("chat.retry.local_health_v2");',
    'const [automatic,setAuto]=useCherryHealthPref("chat.retry.local_auto_pause_v2");',
    'const [tab,select]=import_react.useState("all"),[query,search]=import_react.useState("");',
    'import_react.useEffect(()=>{select("all");search("")},[open,providerId]);',
    'const state=import_react.useMemo(()=>keyOverview(providerId,apiKeys,rows),[providerId,apiKeys,rows]);',
    'const needle=query.toLowerCase().trim();',
    'const filtered=state.items.filter(k=>editingId===k.id || ((tab==="all"||(tab==="off"?!k.isEnabled:state.flags.has(k.id))) && (!needle||String(k.label??"").toLowerCase().includes(needle)||maskStoredApiKey(k.key).toLowerCase().includes(needle))));',
    'const pause=()=>void persist(async()=>{for(const item of state.bad){if(item.isEnabled)await updateApiKey(item.id,{isEnabled:false});}});'
  ].join('\n'));
  const list='children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {\n\t\t\t\tclassName: apiKeyListClasses.listWrap,';
  edit(list,'children: [import_react.createElement(KeyHealthTools,{state,tab,select,query,search,disabled:saving||!!draft,pause,automatic,setAuto}),'+list.slice('children: ['.length));
  edit('apiKeys.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {',
       'apiKeys.length && !filtered.length && !draft ? import_react.createElement("div",{className:"px-4 py-6 text-center text-muted-foreground text-sm"},tab==="issues"&&!needle?"暂无异常":"无匹配密钥") : null,\nfiltered.map((entry) => (0, import_jsx_runtime.jsx)("div", {\nstyle:state.flags.has(entry.id)?{background:"color-mix(in srgb, var(--destructive, #ef5555) 6%, transparent)",boxShadow:"inset 2px 0 var(--destructive, #ef5555)",paddingBlock:8}:undefined,');
  edit('className: apiKeyListClasses.listScroller,','className: apiKeyListClasses.listScroller,style:{maxHeight:"min(60vh, max(128px, calc(100vh - 320px)))"},');
  const row='(0, import_jsx_runtime.jsx)(ApiKeyDisplayRow, {';
  edit(row,row+'\nhealth: state.flags.get(entry.id),');
  edit('function ApiKeyDisplayRow({ entry, saving, onEdit, onRemove, onToggleEnabled }) {',
       'function ApiKeyDisplayRow({ entry, saving, onEdit, onRemove, onToggleEnabled, health }) {');
  const key='children: maskedKey === entry.key ? "••••••••" : maskedKey\n\t\t\t})';
  edit(key,key+',health?import_react.createElement(KeyHealthFlag,{flag:health}):null');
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
