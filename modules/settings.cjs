'use strict';
// Seeded through Cherry's PreferenceService. Seeding only adds missing values.
const defaults = {
  'chat.retry.local_continuous_v1': true,
  'chat.retry.local_atomic_v34': true,
  'chat.retry.local_429_mode_v2': 'safe',
  'chat.retry.local_independent_v2': false,
  'chat.retry.local_codes_v1': '404, 408, 425, 429, 5xx',
  'chat.retry.local_health_v2': [],
  'chat.retry.local_auto_pause_v2': true,
  'chat.retry.local_text_rules_v3': []
};
function cherryRetryCodes(raw) {
  if (typeof raw !== 'string' || raw.length > 160) return null;
  const tokens = [...new Set(raw.toLowerCase().split(/[\s,，、;；]+/).filter(Boolean))];
  if (tokens.join(', ').length>160 || tokens.some(code => !/^(?:[45]\d\d|5xx)$/.test(code) || ['400','401','402','403','405','407','413','415','422','451'].includes(code))) return null;
  return tokens;
}
function CherryRetryCodesField({label, help, invalid}) {
  const jsx = import_jsx_runtime.jsx;
  const [saved, setSaved] = usePreference('chat.retry.local_codes_v1');
  const [draft, edit] = import_react.useState(null);
  const [saveError, setSaveError] = import_react.useState(false);
  const text = draft ?? saved ?? '';
  const tokens = cherryRetryCodes(text);
  const message = saveError ? '保存失败 / Save failed' : tokens ? null : invalid;
  const errorId = import_react.useId();
  return jsx(SettingRow, {className:'gap-6',children:[
    jsx(SettingRowTitle,{className:'flex items-center gap-1.5',children:[label,jsx(HelpTooltip,{content:help},'help')]},'label'),
    jsx('div',{className:settingsControlClasses.model,style:{minWidth:0,maxWidth:'62%'},children:[
      jsx(Input,{value:text,spellCheck:false,maxLength:160,className:'h-8 rounded-lg px-2.5',
        'aria-label':label,'aria-invalid':message ? true : undefined,'aria-describedby':message ? errorId : undefined,
        onChange:e=>{edit(e.target.value);setSaveError(false)},
        onKeyDown:e=>{if(e.nativeEvent.isComposing)return;
          if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}
          if(e.key==='Escape'){e.stopPropagation();edit(null);setSaveError(false)}},
        onBlur:async()=>{if(draft===null||!tokens)return;
          try {await setSaved(tokens.join(', '));edit(old=>old===draft?null:old)}catch{setSaveError(true)}}},'input'),
      message ? jsx('div',{id:errorId,role:'alert',className:'text-xs text-destructive',children:message},'error') : null
    ]},'control')
  ]});
}
function CherryRetryLimit({finite, language}) {
  const jsx=import_jsx_runtime.jsx;
  const [forever, toggle] = usePreference('chat.retry.local_continuous_v1');
  const [protect, setProtect] = usePreference('chat.retry.local_atomic_v34');
  const [rate429, setRate429] = usePreference('chat.retry.local_429_mode_v2');
  const [independent,setIndependent]=usePreference('chat.retry.local_independent_v2');
  const zh = /^(?:zh|auto|system)/i.test(language || document.documentElement.lang || 'zh');
  const label = zh?'无限重试':'Unlimited retries';
  const tip = zh?'临时故障时，每把已启用密钥连续尝试 3 次（含首次），再按顺序轮换。限流按冷却时间等待。手动停止、权限或配置错误、安全拦截会结束请求。':'Model errors retry until cancelled or a terminal condition is reported.';
  const protectLabel=zh?'断流保护':'Interrupted stream protection';
  const protectHint=zh?'使用 Cherry 原生 Markdown 组件实时渲染预览。断线或连续 5 分钟无进展会撤回预览并重试；成功后只保留正式回复。可能额外计费。关闭后使用原生流式显示，断流时不自动重放已显示内容。':'Render the live preview with Cherry Markdown. Drop interrupted previews and retry the current model step. A successful response replaces it.';
  const field = zh?'附加重试码':'Additional retry codes';
  const help = zh?'404 仅限模型或渠道不可用。断流、5xx 和未知模型异常默认重试。需要排除特定错误可加停止规则。':'404: missing model or channel. 5xx, interruptions and unknown upstream failures retry. Add a stop rule to exclude a case.';
  const rate429Label=zh?'429 等待策略':'429 retry timing';
  const rate429Help=zh?'稳妥档遵守 Retry-After 和服务商重置时间。抢资源档仅在服务商未声明冷却时使用短间隔探测；两档都尊重服务商明确的等待值。抢资源模式可能增加失败请求。':'Safe honors Retry-After. Fast probes more quickly only when no server cooldown is specified. Both respect an explicit server wait.';
  const race=rate429==='race';
  const choices=[['safe',zh?'稳妥':'Safe'],['race',zh?'抢资源':'Fast']];
  const rate429Controls=()=>jsx('div',{role:'group','aria-label':rate429Label,className:'inline-flex items-center rounded-lg bg-muted/50',style:{gap:3,padding:3},children:choices.map(([id,label])=>{
    const active=race===(id==='race');
    return jsx('button',{type:'button','aria-pressed':active,className:'rounded-md px-2 py-1 text-xs '+(active?'bg-background text-foreground shadow-sm':'text-muted-foreground hover:text-foreground'),style:{minHeight:28,minWidth:54},onClick:()=>{if(!active)void setRate429(id)},children:label},id);
  })},'strategy');
  const probeLabel=zh?'独立额度提前尝试':'Independent key fallback';
  const probeHelp=zh?'仅在服务商明确声明本次限流只针对单把密钥，且允许独立额度时，才在该密钥冷却期间尝试同一服务商的其他已启用密钥。共享或未知额度仍等待。只串行重试。':'Only use another enabled key while a key-specific limit is active if the provider explicitly scopes that limit to a single key. Shared and unknown scopes wait. Requests stay sequential.';
  return jsx(import_jsx_runtime.Fragment,{children:[
    jsx(SettingRow,{children:[
      jsx(SettingRowTitle,{className:'flex items-center gap-1.5',children:[label,jsx(HelpTooltip,{content:tip},'tip')]},'label'),
      jsx(Switch,{checked:forever===true,onCheckedChange:v=>void toggle(v),'aria-label':label},'switch')
    ]},'unlimited'),
    jsx(SettingDivider,{className:'my-2 bg-border/70'},'divider'),
    forever ? jsx(CherryRetryCodesField,{label:field,help,invalid:zh?'格式错误或状态码不允许，未保存':'Invalid or unsupported code. Not saved.'},'codes') : finite,
    forever ? jsx(SettingDivider,{className:'my-2 bg-border/70'},'protect-divider') : null,
    forever ? jsx(SettingRow,{children:[
      jsx(SettingRowTitle,{className:'flex items-center gap-1.5',children:[protectLabel,jsx(HelpTooltip,{content:protectHint},'help'),jsx('span',{className:'text-xs text-muted-foreground',children:zh?'实时预览，断流重试':'Stream with recovery'},'description')]},'label'),
      jsx(Switch,{checked:protect===true,onCheckedChange:v=>void setProtect(v),'aria-label':protectLabel},'switch')
    ]},'protect') : null,
    forever ? jsx(SettingDivider,{className:'my-2 bg-border/70'},'rate429-divider') : null,
    forever ? jsx(SettingRow,{children:[
      jsx(SettingRowTitle,{className:'flex items-center gap-1.5',children:[rate429Label,jsx(HelpTooltip,{content:rate429Help},'help')]},'label'),
      rate429Controls()
    ]},'rate429') : null,
    forever && race ? jsx(SettingRow,{className:'mt-1',children:[
      jsx(SettingRowTitle,{className:'flex items-center gap-1.5',children:[probeLabel,jsx(HelpTooltip,{content:probeHelp},'help')]},'label'),
      jsx(Switch,{size:'sm',checked:independent===true,onCheckedChange:v=>void setIndependent(v),'aria-label':probeLabel},'switch')
    ]},'independent') : null,
    forever ? jsx(SettingDivider,{className:'my-2 bg-border/70'},'rules-divider') : null,
    forever ? jsx(CherryRules,{language},'rules') : null
  ]});
}
function changeDefaults(code, once) {
  const anchor = '"chat.retry.max_attempts": 3,';
  const fields=Object.entries(defaults).map(([name,value])=>JSON.stringify(name)+': '+JSON.stringify(value)+',').join('\n\t');
  return once(code,anchor,anchor+'\n\t'+fields);
}
function changeGeneral(code, once) {
  for (const name of ['import_react','import_jsx_runtime','SettingRowTitle','SettingDivider','HelpTooltip','Switch','Input','settingsControlClasses.model','usePreference','const [language, setLanguage]']) {
    if(!code.includes(name)) throw Error('设置页缺少 '+name);
  }
  const {cherryBaseFailure,cherryVerdictText}=require('./retry.cjs');
  const helpers=[...Object.values(require('./match.cjs')),...Object.values(require('../rules-ui.cjs'))];
  const defs = [cherryRetryCodes,CherryRetryCodesField,CherryRetryLimit,cherryBaseFailure,cherryVerdictText,...helpers].map(fn=>fn.toString()).join('\n');
  const root = 'var GeneralSettings = () => {';
  const start = code.indexOf('t("settings.models.retry.max_attempts")');
  const end = code.indexOf('onBlur: (value) => void setRetryMaxAttempts(value ?? 1)',start);
  const from = code.lastIndexOf('(0, import_jsx_runtime.jsxs)(SettingRow,',start);
  const to = code.indexOf('})] }),',end);
  if(start<0||end<0||from<0||to<0||to-from>1050||!code.slice(from,to).includes('value: retryMaxAttempts')) throw Error('最大次数控件与预期不符');
  const finite=code.slice(from,to+6);
  const elm = '(0, import_jsx_runtime.jsx)(CherryRetryLimit, {language, finite: '+finite+'})';
  return once(once(code,finite,elm),root,defs+'\n'+root);
}
function changeStatusSchema(code,once){
  const {cherryFacts,cherryPiCategory}=require('./match.cjs');
  const fn='function serializeNestedProviderErrorAtDepth(value, depth) {';
  code=once(code,fn,cherryFacts.toString()+'\n'+cherryPiCategory.toString()+'\n'+fn);
  const anchor='const category = value instanceof ProviderContextOverflowError ? value.providerErrorCategory : require_errorCategory.classifyErrorCategory({';
  code=once(code,anchor,anchor.replace(': require_errorCategory.',': cherryPiCategory(value,require_errorCategory.classifyErrorCategory) ?? require_errorCategory.'));
  const target='var RetryPartDataSchema = zod.discriminatedUnion("state", [';
  const meta='cherry:zod.object({firstAt:zod.number(),history:zod.array(zod.object({n:zod.number(),at:zod.number(),wait:zod.number(),http:zod.number(),why:zod.enum(["limited","auth","timeout","stream","busy","capacity","server","model","request","retry","tool-input"]),kind:zod.enum(["safe","cooldown","race","independent"]),keyNo:zod.number(),nextNo:zod.number(),total:zod.number()})).min(1).max(6)}).optional()';
  code=once(code,'reason: zod.string()\n}), zod.object({ state: zod.literal("settled")', 'reason: zod.string(),\n\t'+meta+'\n}), zod.object({ state: zod.literal("settled")');
  return once(code,target,target+'zod.object({state:zod.literal("preview"),text:zod.string().max(65537)}),');
}
// Keep hooks in the timer component: retry, preview and settled can replace one another.
function CherryRetryLine({details}){
  const h=import_react.createElement;
  const {i18n}=useTranslation();
  const zh=/^(zh|auto|system)/i.test(i18n?.resolvedLanguage||i18n?.language||'zh');
  const [expanded,setExpanded]=import_react.useState(false);
  const [,tick]=import_react.useState(0);
  const rows=details.history, current=rows.at(-1), due=current.at+current.wait;
  import_react.useEffect(()=>{
    let timer;
    function schedule(){
      const now=Date.now(),left=due-now,warning=details.firstAt+300000-now;
      const wait=left>0?Math.min(left,left<=2000?100:1000):warning>0?warning:0;
      if(wait>0)timer=setTimeout(()=>{tick(t=>t+1);schedule()},Math.ceil(wait));
    }
    schedule();return ()=>clearTimeout(timer);
  },[due,details.firstAt]);
  const now=Date.now(),left=Math.max(0,due-now),long=now-details.firstAt>=300000;
  const causes=zh?{limited:'限流',auth:'认证未通过',timeout:'响应超时',stream:'连接中断',busy:'服务繁忙',capacity:'请求缓冲区已满',server:'上游故障',model:'模型不可用',request:'请求失败',retry:'请求中断','tool-input':'工具参数断流'}:{limited:'Rate limited',auth:'Authentication',timeout:'Timeout',stream:'Disconnected',busy:'Overloaded',capacity:'Request buffer full',server:'Upstream error',model:'Model unavailable',request:'Request failed',retry:'Interrupted','tool-input':'Tool input interrupted'};
  const seconds=n=>(n<2000?Math.ceil(n/100)/10:Math.ceil(n/1000))+(zh?' 秒':'s');
  const reason=row=>[row.http||'',causes[row.why]||causes.retry].filter(Boolean).join(' ');
  const key=row=>row.keyNo>0&&row.total>0?'Key '+row.keyNo+(row.nextNo!==row.keyNo?' → '+row.nextNo:'')+'/'+row.total:'';
  const label=row=>[zh?'第 '+row.n+' 次重试':'Retry '+row.n,reason(row),key(row)].filter(Boolean).join(' · ');
  const action=left?(current.kind==='cooldown'?(zh?'冷却 ':'Cooldown '):'')+seconds(left)+(zh?' 后重试':' to retry'):(zh?'正在重试':'Retrying');
  const hint=long?(zh?'已重试超过 5 分钟，可能额外计费':'Over 5 minutes. Additional charges may apply.'):'';
  const line=label(current)+' · '+action;
  return h('div',{'data-ui':'chat.retry-status-block',className:'mb-1.25 min-w-0 text-xs text-muted-foreground',style:{fontVariantNumeric:'tabular-nums'}},
    h('button',{type:'button','aria-expanded':expanded,'aria-label':line,title:line+' · '+(zh?'查看最近重试':'Recent retries'),onClick:()=>setExpanded(v=>!v),className:'flex w-full min-w-0 items-center gap-1.5 text-left hover:text-foreground',style:{minHeight:22,cursor:'pointer'}},
      h(RefreshCw,{size:12,className:'shrink-0 animate-spin','aria-hidden':true}),h('span',{className:'min-w-0 truncate'},label(current)),h('span',{className:'shrink-0'},'· '+action),h('span',{'aria-hidden':true},expanded?'▴':'▾')),
    long?h('div',{role:'status',className:'mt-1 text-xs'},hint):null,
    expanded?h('div',{className:'mt-1.5 rounded-lg border border-border p-2',style:{display:'grid',gap:5}},
      h('div',{className:'text-foreground'},zh?'最近重试 · 本次模型调用':'Recent retries · Current call'),
      ...rows.slice().reverse().map(row=>h('div',{key:row.n,className:'flex items-center justify-between gap-2'},h('span',{className:'min-w-0 truncate'},label(row)),h('span',{className:'shrink-0'},(row.kind==='independent'?(zh?'独立额度 ':'Independent '):row.kind==='race'?(zh?'抢资源 ':'Fast '):row.kind==='cooldown'?(zh?'冷却 ':'Cooldown '):'')+seconds(row.wait))))):null);
}
function changeStatusBlock(code,once){
  const target='if (data.state === "settled") return null;';
  const preview='if (data.state === "preview") return (0, import_jsx_runtime.jsx)(ChatMarkdown,{block:{id:"retry-preview-"+partId,content:data.text,status:"streaming"},linkifyFilePaths:true});';
  if(!/\bas ChatMarkdown\b/.test(code))throw Error('原版 Markdown 渲染器未加载');
  code=once(code,'var RetryStatusBlock = ({ data }) => {','var RetryStatusBlock = ({ data, partId }) => {');
  code=once(code,target,target+'\n'+preview+'\nif (data.state==="retrying" && data.cherry?.history?.length) return (0, import_jsx_runtime.jsx)(CherryRetryLine,{details:data.cherry});');
  const end='var RetryStatusBlock_default = import_react.memo(RetryStatusBlock);';
  code=once(code,end,CherryRetryLine.toString()+'\n'+end);
  return once(code,'data: rawData }, partId);','data: rawData, partId }, partId);');
}
module.exports={changeStatusSchema,changeStatusBlock,changeDefaults,changeGeneral,defaults,cherryRetryCodes,CherryRetryLimit,CherryRetryCodesField};
