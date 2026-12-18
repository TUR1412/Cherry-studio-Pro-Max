'use strict';
// Seeded through Cherry's PreferenceService. Seeding only adds missing values.
const defaults = {
  'chat.retry.local_continuous_v1': true,
  'chat.retry.local_atomic_v34': true,
  'chat.retry.local_empty_v350': true,
  'chat.retry.local_idle_minutes_v350': 5,
  'chat.retry.local_fast_transient_v1': true,
  'chat.retry.local_429_mode_v2': 'safe',
  'chat.retry.local_independent_v2': false,
  'chat.retry.local_codes_v1': '404, 408, 425, 429, 5xx',
  'chat.retry.local_health_v2': [],
  'chat.retry.local_auth_notes_v1': [],
  'chat.retry.local_start_marks_v1': [],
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
  const [recoverEmpty,setRecoverEmpty]=usePreference('chat.retry.local_empty_v350');
  const [savedIdle,setIdle]=usePreference('chat.retry.local_idle_minutes_v350');
  const idle=[1,3,5,10].includes(savedIdle)?savedIdle:5;
  const [fastTransient,setFastTransient]=usePreference('chat.retry.local_fast_transient_v1');
  const [rate429, setRate429] = usePreference('chat.retry.local_429_mode_v2');
  const [independent,setIndependent]=usePreference('chat.retry.local_independent_v2');
  const zh = /^(?:zh|auto|system)/i.test(language || document.documentElement.lang || 'zh');
  const label = zh?'无限重试':'Unlimited retries';
  const tip = zh?'临时故障每把 Key 连试 3 次（含首次），再按顺序轮换。普通限流遵守冷却；共享额度或余额归属不明时，至少等 30 秒后自动重试。明确的单 Key 余额不足最多轮换一轮。取消、禁止重试、安全拦截或不可重放的工具会停止。':'Transient errors: three tries per key, then rotate. Respect cooldowns. Shared or unscoped quota: wait at least 30 s and retry. Explicit key balance: one pass. Stop on cancellation, refusal or unsafe replay.';
  const protectLabel=zh?'断流保护':'Interrupted stream protection';
  const protectHint=zh?'中断或长时间没有进展时，撤回草稿并重试当前步骤。工具可能已执行或需要审批时停止重放。关闭后使用原生流式显示。':'Withdraw an interrupted draft and retry just this step. Stop if a tool may have run or needs approval.';
  const emptyLabel=zh?'空回复自动恢复':'Recover empty replies';
  const emptyHint=zh?'模型正常结束但没有文字、推理内容、附件或工具时重试。长度上限和安全拦截不会触发。服务商可能重复计费。':'Retry a completed reply with no text, reasoning, file or tool. Length limits and safety stops are preserved. May incur charges.';
  const idleLabel=zh?'无进展超时':'Idle timeout';
  const idleHint=zh?'连续多久没收到有效内容就重新请求。心跳和空片段不计进展。非流式请求从发送开始计时。慢推理模型可适当调长。':'Time to retry when no content arrives. Heartbeats and empty chunks do not count. For non-streaming models the timer starts at dispatch.';
  const field = zh?'附加重试码':'Additional retry codes';
  const help = zh?'404 仅限模型或渠道不可用。断流、5xx 和未知模型异常默认重试。需要排除特定错误可加停止规则。':'404: missing model or channel. 5xx, interruptions and unknown upstream failures retry. Add a stop rule to exclude a case.';
  const fastLabel=zh?'临时故障快速恢复（PVP）':'Fast recovery (PVP)';
  const fastHelp=zh?'对话和智能体遇到 CPU 过载、服务繁忙、可恢复的 5xx 或断流时，前 3 次重试各等约 1 秒，之后各等约 2 秒。开启指数退避后第 7 次起最多约 4 秒。间隔从上一次失败算起，不含请求耗时。服务商指定的冷却时间优先，429 单独设置。无需备用模型。重试可能额外计费。':'For CPU overload, server congestion, recoverable 5xx or interrupted streams, wait about 1 s after each of the first three failures, then about 2 s. With backoff, wait up to 4 s from retry seven. Request time is separate. Server cooldowns take priority; 429 has its own setting. No fallback model required. Retries may incur charges.';
  const rate429Label=zh?'429 等待策略':'429 retry timing';
  const rate429Help=zh?'稳妥档遵守 Retry-After 和服务商重置时间。抢资源档仅在服务商未声明冷却时使用短间隔探测；两档都尊重服务商明确的等待值。抢资源模式可能增加失败请求。':'Safe honors Retry-After. Fast probes more quickly only when no server cooldown is specified. Both respect an explicit server wait.';
  const race=rate429==='race';
  const choices=[['safe',zh?'稳妥':'Safe'],['race',zh?'抢资源':'Fast']];
  const rate429Controls=()=>jsx('div',{role:'group','aria-label':rate429Label,className:'inline-flex items-center rounded-lg bg-muted/50',style:{gap:3,padding:3},children:choices.map(([id,label])=>{
    const active=race===(id==='race');
    return jsx('button',{type:'button','aria-pressed':active,className:'rounded-md px-2 py-1 text-xs '+(active?'bg-background text-foreground shadow-sm':'text-muted-foreground hover:text-foreground'),style:{minHeight:28,minWidth:54},onClick:()=>{if(!active)void setRate429(id)},children:label},id);
  })},'strategy');
  const probeLabel=zh?'独立账户切换（每账户一把 Key）':'Independent accounts (one key each)';
  const probeHelp=zh?'两档都可用。仅在账户彼此独立且服务商允许时开启。单把 Key 明确限流时保留它的冷却，串行尝试下一把可用 Key。共享或范围不明的冷却不会跳过。无指定冷却的普通 429 本来就会轮换。':'Available in both modes. Only enable for independent, permitted accounts. Try another enabled key during explicit per-key cooldowns. Shared or unknown cooldowns still apply. Ordinary unscoped 429s without a cooldown already rotate.';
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
      jsx(Switch,{checked:protect!==false,onCheckedChange:v=>void setProtect(v),'aria-label':protectLabel},'switch')
    ]},'protect') : null,
    forever&&protect!==false ? jsx(SettingRow,{children:[
      jsx(SettingRowTitle,{className:'flex items-center gap-1.5',children:[idleLabel,jsx(HelpTooltip,{content:idleHint},'help')]},'label'),
      jsx('select',{'aria-label':idleLabel,value:String(idle),onChange:e=>{const n=Number(e.target.value);if([1,3,5,10].includes(n))void setIdle(n)},className:'rounded-lg border border-input bg-background text-foreground',style:{minWidth:96,padding:'0 9px',height:30,fontSize:12,colorScheme:'light dark'},children:[1,3,5,10].map(n=>jsx('option',{value:String(n),children:n+(zh?' 分钟':' min')+(n===5?(zh?'（默认）':' (default)'):'')},String(n)))},'idle')
    ]},'idle') : null,
    forever&&protect!==false ? jsx(SettingRow,{children:[
      jsx(SettingRowTitle,{className:'flex items-center gap-1.5',children:[emptyLabel,jsx(HelpTooltip,{content:emptyHint},'help')]},'label'),
      jsx(Switch,{checked:recoverEmpty!==false,onCheckedChange:v=>void setRecoverEmpty(v),'aria-label':emptyLabel},'switch')
    ]},'empty') : null,
    forever ? jsx(SettingRow,{children:[
      jsx(SettingRowTitle,{className:'flex items-center gap-1.5',children:[fastLabel,jsx(HelpTooltip,{content:fastHelp},'help')]},'label'),
      jsx(Switch,{checked:fastTransient!==false,onCheckedChange:v=>void setFastTransient(v),'aria-label':fastLabel},'switch')
    ]},'fast-transient') : null,
    forever ? jsx(SettingDivider,{className:'my-2 bg-border/70'},'rate429-divider') : null,
    forever ? jsx(SettingRow,{children:[
      jsx(SettingRowTitle,{className:'flex items-center gap-1.5',children:[rate429Label,jsx(HelpTooltip,{content:rate429Help},'help')]},'label'),
      rate429Controls()
    ]},'rate429') : null,
    forever ? jsx(SettingRow,{className:'mt-1',children:[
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
  const meta='cherry:zod.object({firstAt:zod.number(),history:zod.array(zod.object({n:zod.number(),at:zod.number(),wait:zod.number(),http:zod.number(),authHint:zod.enum(["invalid","unspecified"]).optional(),why:zod.enum(["limited","auth","balance","empty","cpu","timeout","stream","busy","capacity","server","model","request","retry","tool-input","shared-quota","tool-route","key-changed"]),wire:zod.enum(["chat","responses","chat-config","responses-config","responses-event","unknown"]).optional(),kind:zod.enum(["safe","cooldown","race","independent"]),keyNo:zod.number(),nextNo:zod.number(),total:zod.number(),startedAt:zod.number().optional()})).min(1).max(6)}).optional()';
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
  const started=Number.isFinite(current.startedAt);
  import_react.useEffect(()=>{
    let timer;
    function schedule(){
      const now=Date.now(),left=started?0:due-now,warning=details.firstAt+300000-now;
      const ms=left>0?Math.min(left,left<=10000?100:1000,warning>0?warning:Infinity):warning>0?warning:0;
      if(ms>0)timer=setTimeout(()=>{tick(t=>t+1);schedule()},Math.ceil(ms));
    }
    schedule();return ()=>clearTimeout(timer);
  },[started,due,details.firstAt]);
  const now=Date.now(),left=started?0:Math.max(0,due-now),long=now-details.firstAt>=300000;
  const causes=zh?{'key-changed':'密钥已变更，跳过未发送请求','shared-quota':'额度等待，稍后自动重试','tool-route':'工具协议不兼容',empty:'空回复，自动重试',balance:'余额不足',cpu:'CPU 过载',limited:'请求限流',auth:'认证未通过',timeout:'响应超时',stream:'连接中断',busy:'服务繁忙',capacity:'请求缓冲区已满',server:'上游故障',model:'模型不可用',request:'请求失败',retry:'请求中断','tool-input':'工具参数断流'}:{'key-changed':'Changed key skipped before send','shared-quota':'Quota cooldown, retrying automatically','tool-route':'Tool protocol mismatch',empty:'Empty reply',balance:'Insufficient balance',cpu:'CPU overloaded',limited:'Rate limited',auth:'Authentication failed',timeout:'Timeout',stream:'Disconnected',busy:'Service busy',capacity:'Request buffer full',server:'Upstream error',model:'Model unavailable',request:'Request failed',retry:'Interrupted','tool-input':'Tool input interrupted'};
  const duration=(ms,live=false)=>{
    if(ms<=0)return zh?'立即':'Now';
    const unit=zh?' 秒':'s';
    if(!live&&ms<100)return ms+(zh?' 毫秒':' ms');
    const seconds=live?(ms<=10000?Math.ceil(ms/100)/10:Math.ceil(ms/1000)):Math.max(0.1,Math.round(ms/100)/10);
    if(seconds<60)return seconds+unit;
    const min=Math.floor(seconds/60),sec=Math.round((seconds-60*min)*10)/10;
    return min+(zh?' 分':'m')+(sec?' '+sec+unit:'');
  };
  const hint=zh?{responses:'Responses 路径',chat:'Chat 路径','responses-config':'已选 Responses','chat-config':'已选 Chat','responses-event':'Responses 事件'}:{responses:'Responses path',chat:'Chat path','responses-config':'Responses selected','chat-config':'Chat selected','responses-event':'Responses event'};
  const reason=row=>(row.authHint==='invalid'?(zh?'凭证无效提示':'Invalid credential reported'):row.authHint==='unspecified'?(zh?'认证未通过 · 原因待核实':'Authentication failed · unconfirmed'):causes[row.why]||causes.retry)+(hint[row.wire]?' · '+hint[row.wire]:'')+(row.http?' ('+row.http+')':'');
  const pool=row=>row.total>0&&row.keyNo>0&&row.keyNo<=row.total&&row.nextNo>0&&row.nextNo<=row.total;
  const unknown=zh?'Key 池未知':'Key pool unknown';
  const mode=row=>row.kind==='cooldown'?(zh?'冷却':'Cooldown'):row.kind==='independent'?(zh?'独立额度':'Independent'):row.kind==='race'?(row.http===429?(zh?'快速限流重试':'Fast 429'):'PVP'):(zh?'普通':'Standard');
  const route=row=>!pool(row)?unknown:'Key '+row.keyNo+(row.nextNo!==row.keyNo?' → '+row.nextNo:'');
  const switched=pool(current)&&current.keyNo!==current.nextNo;
  const target=!pool(current)?unknown:switched?(started?(zh?'已切换至 Key ':'Switched to Key ')+current.nextNo:(zh?'准备切换 ':'Switching ')+route(current)):(zh?'当前 Key ':'Current Key ')+current.keyNo;
  const total=pool(current)?(zh?'共 '+current.total+' 把':current.total+' in pool'):'';
  const count=current.n===0?(zh?'首次请求':'First request'):(zh?'第 '+current.n+' 次重试':'Retry '+current.n);
  const action=started?(zh?'等待响应':'Awaiting response'):left>0?duration(left,true)+(zh?'后发送':' until send'):(zh?'准备发送':'Preparing');
  const title=current.n===0?(started?(zh?'正在发送请求':'Sending request'):(zh?'等待冷却结束':'Waiting for cooldown')):reason(current);
  const summary=[title,mode(current),count,target,total,action].filter(Boolean).join(' · ');
  const subtle='color-mix(in srgb, currentColor 12%, transparent)';
  const badge={borderRadius:5,padding:'1px 6px',background:'color-mix(in srgb, currentColor 8%, transparent)',fontSize:11,fontWeight:600,whiteSpace:'nowrap'};
  const flex={display:'flex',alignItems:'center',flexWrap:'wrap',gap:'4px 8px',minWidth:0};
  const muted={opacity:0.8};
  const history=expanded?h('div',{'data-retry':'history',style:{borderTop:'1px solid '+subtle,padding:'8px 12px 7px'}},
    h('div',{style:{...flex,justifyContent:'space-between',marginBottom:4,fontSize:11,fontWeight:500}},
      h('span',null,zh?'最近 '+rows.length+' 条 · 最新在前':'Latest '+rows.length+' · Newest first'),
      h('span',{title:zh?'不含接口响应耗时':'Excludes response time'},zh?'计划等待':'Planned wait')),
    h('ol',{style:{margin:0,padding:0,listStyle:'none'}},...rows.slice().reverse().map((row,i)=>h('li',{key:row.n,'data-retry-row':row.n,style:{...flex,padding:'5px 0',borderTop:i?'1px solid '+subtle:undefined}},
      h('span',{style:{minWidth:'2.3em',...muted}},row.n?'#'+row.n:(zh?'初始':'Start')),
      h('span',{className:'text-foreground',style:{fontWeight:row.keyNo!==row.nextNo?600:400,whiteSpace:'nowrap'}},route(row)),
      h('span',{style:muted},row.n===0?(zh?'已有冷却':'Prior cooldown'):reason(row)),
      h('span',{style:{marginInlineStart:'auto',whiteSpace:'nowrap'},title:(zh?'计划等待 ':'Planned wait ')+row.wait+' ms'},mode(row)+' · '+duration(row.wait))
    ))),
    h('div',{style:{...muted,fontSize:11,paddingTop:4}},zh?'等待从上次失败算起，不含请求耗时。箭头表示计划换 Key。':'Wait excludes response time. An arrow marks a planned key change.')
  ):null;
  return h('div',{'data-ui':'chat.retry-status-block',className:'mb-1.25 text-xs text-muted-foreground',style:{width:'100%',maxWidth:460,minWidth:0,boxSizing:'border-box',border:'1px solid '+subtle,borderRadius:10,fontVariantNumeric:'tabular-nums',lineHeight:1.5,overflowWrap:'anywhere'}},
    h('button',{type:'button','aria-expanded':expanded,'aria-label':summary,title:zh?(expanded?'收起重试记录':'查看重试记录'):(expanded?'Hide retries':'Show retries'),onClick:()=>setExpanded(v=>!v),className:'hover:bg-muted/50',style:{display:'block',width:'100%',padding:'9px 12px',borderRadius:9,textAlign:'start',cursor:'pointer',boxSizing:'border-box',color:'inherit',font:'inherit'}},
      h('span',{style:flex},
        h(RefreshCw,{size:13,className:'shrink-0 animate-spin','aria-hidden':true}),
        h('span',{className:'text-foreground',style:{fontWeight:600}},title),
        h('span',{style:badge},mode(current)),
        h('span',{className:'text-foreground',style:{fontWeight:500,marginInlineStart:'auto',whiteSpace:'nowrap'}},action),
        h('span',{'aria-hidden':true},expanded?'▴':'▾')),
      h('span',{style:{...flex,marginTop:4}},h('span',null,count),h('span',{style:{fontWeight:switched?600:400}},target),total?h('span',{style:muted},total):null)) ,
    long?h('div',{role:'status',style:{padding:'0 12px 8px'}},zh?'已等待超过 5 分钟，继续重试可能额外计费。':'Over 5 minutes. Retries may incur charges.'):null,
    history);
}
function changeStatusBlock(code,once){
  code=require('./refusal-card.cjs').changeRefusalCard(code,once);
  const target='if (data.state === "settled") return null;';
  const preview='if (data.state === "preview") return (0, import_jsx_runtime.jsx)(ChatMarkdown,{block:{id:"retry-preview-"+partId,content:data.text,status:"streaming"},linkifyFilePaths:true});';
  if(!/\bas ChatMarkdown\b/.test(code))throw Error('原版 Markdown 渲染器未加载');
  code=once(code,'var RetryStatusBlock = ({ data }) => {','var RetryStatusBlock = ({ data, partId }) => {');
  code=once(code,target,target+'\n'+preview+'\nif (data.state==="retrying" && data.cherry?.history?.length) return (0, import_jsx_runtime.jsx)(CherryRetryLine,{details:data.cherry});');
  const end='var RetryStatusBlock_default = import_react.memo(RetryStatusBlock);';
  code=once(code,end,CherryRetryLine.toString()+'\n'+end);
  code=once(code,'data: rawData }, partId);','data: rawData, partId }, partId);');
  return require('./preview-order.cjs').changePreviewOrder(code,once);
}
module.exports={changeStatusSchema,changeStatusBlock,changeDefaults,changeGeneral,defaults,cherryRetryCodes,CherryRetryLimit,CherryRetryCodesField};
