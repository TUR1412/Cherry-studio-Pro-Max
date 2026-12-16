'use strict';
// Only endpoint names and addresses enter a plan. Read fresh settings just before writing.
function cherryProtocolPlan(p,mode,target,drop=false){
  const chat=ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS,res=ENDPOINT_TYPE.OPENAI_RESPONSES;
  if(!p?.id||![chat,res].includes(target)||!['switch','default','delete'].includes(mode))return null;
  if(!isProviderSettingsListVisibleProvider(p)||isCherryAIProvider(p)||isLoginBasedProvider(p)||(p.authType&&p.authType!=='api-key'))return null;
  const configs=p.endpointConfigs??{},source=target===chat?res:chat;
  const addr=k=>typeof configs[k]?.baseUrl==='string'?configs[k].baseUrl.trim():'';
  if(!addr(chat)&&!addr(res))return null;
  const primary=getProviderHostTopology(p).primaryEndpoint;
  const label=k=>k===chat?'OpenAI':k===res?'Responses':'其他';
  const valid=k=>!!addr(k)&&validateApiHost(addr(k));
  const host=k=>{try{return new URL(addr(k)).host}catch{return ''}};
  const row={id:p.id,name:getFancyProviderName(p)||p.name||p.id,enabled:p.isEnabled===true,primary,from:label(primary),
    host:host(primary)||host(target)||host(source),status:[addr(chat)&&'OpenAI',addr(res)&&'Responses'].filter(Boolean).join(' + ')};
  const skip=note=>({...row,note});
  const desired=label(target),other=label(source);
  const patch={};let next=primary,removed,copyFrom,note;
  if(mode==='delete'){
    if(!configs[target])return skip('未配置 '+desired);
    if(primary===target){
      if(!valid(source))return skip('请先配置其他默认端点');
      next=source;
    }else if(!valid(primary)&&!valid(source))return skip('需保留一个可用端点');
    removed=target;
    note='删除 '+desired+(primary===target?'，默认改为 '+other:'，保留当前默认');
  }else{
    if(mode==='switch'&&primary!==source)return skip(primary===target?'已是默认协议':'当前默认不是 '+other);
    if(mode==='switch'&&!addr(source))return skip('没有可转换的 '+other+' 地址');
    if(!addr(target)){
      if(mode==='default')return skip('尚未配置 '+desired+' 地址');
      if(!valid(source))return skip('原地址无效');
      const url=new URL(addr(source));
      if(url.username||url.password||url.search||url.hash||addr(source).endsWith('#')||/\/(?:responses|chat\/completions)\/?$/i.test(url.pathname))return skip('完整请求路径或特殊地址，请手动配置');
      copyFrom=addr(source);
      patch.endpointConfigs={...configs,[target]:{...configs[target],baseUrl:copyFrom}};
    }else if(!valid(target))return skip('目标地址无效，请先修正');
    next=target;
    if(mode==='switch'&&drop)removed=source;
    if(next===primary&&!removed&&!copyFrom)return skip('已是默认协议');

    note=(copyFrom?'沿用原地址':mode==='switch'?'保留已有地址':'保留两端地址')+'，默认用 '+desired;
    if(removed)note+='，删除 '+other;
  }
  if(next!==primary)patch.defaultChatEndpoint=next;
  if(removed){patch.endpointConfigs??={...configs};delete patch.endpointConfigs[removed]}
  // Keep only a signature of the two relevant endpoints in the UI. Never include credentials or headers.
  const signature=JSON.stringify([p.id,p.presetProviderId,p.name,p.isEnabled,primary,configs[chat],configs[res],addr(primary)]);
  return {...row,note,signature,next,removed,copyFrom,patch};
}
async function cherryProtocolApply(row,action,read,readPreset,save,readModels){
  // An inherited endpoint would be re-created from the registry on the next read.
  let sent=false;
  try{
    if(!row?.patch)return '已跳过';
    if(row.removed){
      const preset=await readPreset(row.id);
      if(!preset||!Object.prototype.hasOwnProperty.call(preset,'endpointConfigs'))return '无法核实预设，已跳过';
      if(preset.endpointConfigs?.[row.removed])return '内置端点不可删除，已跳过';
    }
    const fresh=await read(row.id);
    const plan=cherryProtocolPlan(fresh,action.mode,action.target,action.drop);
    if(!plan?.patch||plan.signature!==row.signature||plan.removed!==row.removed||plan.next!==row.next||plan.copyFrom!==row.copyFrom)return '配置已变化，已跳过';
    if(plan.removed){
      const models=await readModels?.(row.id);
      if(!Array.isArray(models)||models.some(m=>!m||typeof m!=='object'||(m.endpointTypes!=null&&!Array.isArray(m.endpointTypes))))return '无法核实模型协议，已跳过';
      if(models.some(m=>m.endpointTypes?.includes(plan.removed)))return '有模型使用该固定协议，已跳过';
    }
    sent=true;
    await save(row.id,plan.patch);
    const current=await read(row.id);
    if(!current||current.id!==row.id||getProviderHostTopology(current).primaryEndpoint!==plan.next)return '默认协议未核实，请检查';
    if(plan.removed&&current.endpointConfigs?.[plan.removed])return '端点仍存在，请检查';
    const expected=plan.patch.endpointConfigs??fresh.endpointConfigs;
    for(const [key,value] of Object.entries(expected??{})){
      if(value?.baseUrl&&current.endpointConfigs?.[key]?.baseUrl!==value.baseUrl)return '地址变化，请检查';
    }
    return '已完成';
  }catch{return sent?'写入或核对失败，请检查':'读取失败，已跳过'}
}
function CherryProtocolBatch({providers,disabled}){
  const h=import_react.createElement;
  const [open,setOpen]=import_react.useState(false);
  return h(import_react.Fragment,null,
    h('button',{type:'button',className:providerListClasses.addButton,disabled,'aria-haspopup':'dialog',title:'批量切换 OpenAI 和 Responses、设默认或删除端点',onClick:()=>setOpen(true)},'协议管理'),
    open?h(CherryProtocolPanel,{providers,close:()=>setOpen(false)}):null);
}
function CherryProtocolPanel({providers,close}){
  const h=import_react.createElement, state=import_react.useState;
  const chat=ENDPOINT_TYPE.OPENAI_CHAT_COMPLETIONS,res=ENDPOINT_TYPE.OPENAI_RESPONSES;
  const {updateProviderById}=useProviderActions(), invalidate=useInvalidateCache();
  const [mode,setMode]=state('switch'),[target,setTarget]=state(chat),[drop,setDrop]=state(false);
  const [query,setQuery]=state(''),[onlyEnabled,setEnabled]=state(false),[selected,setSelected]=state(new Set());
  const [review,setReview]=state(null),[reports,setReports]=state(null),[busy,setBusy]=state(false);
  const lock=import_react.useRef(false),mounted=import_react.useRef(true);
  import_react.useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
  const rows=import_react.useMemo(()=>{
    const result=[],seen=new Set();
    for(const p of providers??[]){
      if(!p||seen.has(p.id))continue;
      seen.add(p.id);
      const row=cherryProtocolPlan(p,mode,target,drop);
      if(row)result.push(row);
    }
    return result.sort((a,b)=>Number(!!b.patch)-Number(!!a.patch)||Number(b.enabled)-Number(a.enabled));
  },[providers,mode,target,drop]);
  const needle=query.trim().toLowerCase();
  const visible=rows.filter(x=>(!onlyEnabled||x.enabled)&&(!needle||[x.name,x.host,x.from,x.status].join(' ').toLowerCase().includes(needle)));
  const allowed=visible.filter(x=>x.patch),chosen=allowed.filter(x=>selected.has(x.id));
  const all=allowed.length>0&&chosen.length===allowed.length;
  const reset=()=>{setSelected(new Set());setReports(null);setReview(null)};
  const toggle=id=>setSelected(prev=>{const next=new Set(prev);if(next.has(id))next.delete(id);else next.add(id);return next});
  const from=target===chat?'Responses':'OpenAI',to=target===chat?'OpenAI':'Responses';
  const destructive=mode==='delete'||(mode==='switch'&&drop);
  const description=mode==='switch'?from+' → '+to+' 并设为默认。已有目标地址保留，缺少时沿用同一服务商的 Base URL。':mode==='default'?'只改默认协议，保留现有端点和地址。':'删除所选服务商的 '+to+' 端点。若它是默认端点，将切到已配置的 '+from+'。';
  const actionLabel=mode==='delete'?'删除端点':mode==='default'?'设为默认':drop?'切换并删除原端点':'切换协议';
  const run=async()=>{
    if(lock.current||!review?.length||reports)return;
    lock.current=true;setBusy(true);const log=new Map();setReports(new Map());
    const read=id=>dataApiService.get('/providers/'+encodeURIComponent(id));
    const preset=id=>dataApiService.get('/providers/'+encodeURIComponent(id)+'/preset',{query:{fields:['endpointConfigs']}});
    try{
      for(const row of review){
        if(!mounted.current)break;
        const msg=await cherryProtocolApply(row,{mode,target,drop},read,preset,updateProviderById,id=>dataApiService.get('/models',{query:{providerId:id}}));
        log.set(row.id,msg);if(mounted.current)setReports(new Map(log));
      }
      try{await invalidate(['/providers','/models','/models/*'])}catch{if(mounted.current)toast.error('列表刷新失败，请重新打开模型服务')}
    }finally{lock.current=false;if(mounted.current)setBusy(false)}
  };
  const block={display:'grid',gap:8,minWidth:0},line={display:'flex',alignItems:'center',gap:6,minWidth:0};
  const muted='text-xs text-muted-foreground';
  const segment=(list,current,choose)=>h('div',{className:'rounded-lg bg-muted/50',style:{display:'grid',gridTemplateColumns:'repeat('+list.length+',minmax(0,1fr))',padding:3,gap:2}},list.map(([id,name])=>h('button',{key:id,type:'button','aria-pressed':current===id,onClick:()=>{if(id!==current){reset();choose(id)}},className:'rounded-md text-xs '+(current===id?'bg-background shadow-sm text-foreground':'text-muted-foreground hover:text-foreground'),style:{minHeight:30,padding:'3px 4px'}},name)));
  const checkbox=(checked,onChange,text,disabled=false)=>h('label',{style:{...line,cursor:disabled?'default':'pointer'},className:'text-xs'},h('input',{type:'checkbox',checked,disabled,onChange:e=>onChange(e.target.checked),style:{accentColor:'var(--primary)'}}),text);
  const button=(label,fn,disabled=false,variant='outline')=>h(Button,{type:'button',variant,size:'sm',disabled,onClick:fn},label);
  const list=review??visible;
  const good=reports?[...reports.values()].filter(s=>s==='已完成').length:0;
  const footer=h('div',{style:{...line,justifyContent:'space-between',width:'100%',flexWrap:'wrap'}},
    h('span',{className:muted,role:'status'},reports?busy?'处理中 '+reports.size+' / '+list.length:'完成 '+good+'，其他 '+(list.length-good):'已选 '+(review?list:chosen).length+' 家'),
    h('div',{style:line},review?button(reports?'返回列表':'返回',()=>{if(reports)reset();else setReview(null)},busy):null,
      reports?button('完成',close,busy,'default'):review?button('确认'+actionLabel,run,busy,destructive?'destructive':'default'):button('预览变更',()=>setReview(chosen),!chosen.length,'default')));
  return h(ProviderSettingsDrawer,{open:true,onClose:()=>{if(!lock.current)close()},showHeaderCloseButton:!busy,title:'批量管理 OpenAI 协议',footer},
    h('div',{style:{...block,gap:12}},
      !review?h('div',{style:block},segment([['switch','切换协议'],['default','设为默认'],['delete','删除端点']],mode,v=>{setMode(v);setDrop(false)}),
        segment([[chat,'OpenAI（Chat）'],[res,'Responses']],target,setTarget),
        h('div',{className:muted,style:{lineHeight:1.6}},description),
        mode==='switch'?checkbox(drop,v=>{reset();setDrop(v)},'同时删除原协议端点'):null,
        h(Input,{type:'search',value:query,onChange:e=>{reset();setQuery(e.target.value)},placeholder:'搜索名称、域名或协议','aria-label':'搜索服务商',autoComplete:'off',className:'h-8 text-xs'}),
        h('div',{style:{...line,justifyContent:'space-between'}},checkbox(all,v=>setSelected(new Set(v?allowed.map(x=>x.id):[])),'全选可操作项 ('+allowed.length+')',!allowed.length),checkbox(onlyEnabled,v=>{reset();setEnabled(v)},'仅已启用'))):
       h('div',{style:block},h('strong',{className:'text-sm'},actionLabel+' · '+to),h('div',{className:muted},description)),
      destructive&&!reports?h('div',{className:'text-xs text-destructive',style:{lineHeight:1.6}},'将移除端点及其专用设置。保留服务商、模型和密钥。内置预设、模型固定使用的端点会跳过。'):null,
      h('div',{className:'rounded-lg border border-border',style:{minWidth:0,maxHeight:review?'49vh':'max(136px,calc(100vh - 425px))',overflowY:'auto'}},
        list.length?list.map(x=>{
          const outcome=reports?.get(x.id),inactive=!review&&!x.patch;
          return h(review?'div':'label',{key:x.id,style:{...line,padding:'9px 10px',gap:9,cursor:review||inactive?'default':'pointer',opacity:inactive?0.62:1},className:'border-b border-border/60 last:border-b-0'},
            review?null:h('input',{type:'checkbox',disabled:inactive,'aria-label':x.name,checked:!!x.patch&&selected.has(x.id),onChange:()=>toggle(x.id),style:{accentColor:'var(--primary)'}}),
            h('div',{style:{...block,gap:3,flex:1}},h('div',{style:{...line,justifyContent:'space-between'}},h('span',{className:'truncate text-sm font-medium',title:x.name},x.name),h('span',{className:muted,style:{whiteSpace:'nowrap'}},x.enabled?'':'未启用 · ','默认 ',x.from)),
              h('div',{className:muted+' truncate'},x.status,x.host?' · '+x.host:''),
              h('div',{className:'text-xs '+(outcome&&outcome!=='已完成'?'text-destructive':inactive?'text-muted-foreground':'text-primary')},outcome??(reports?'等待处理':x.note))));
        }):h('div',{className:muted,style:{padding:18,textAlign:'center'}},'暂无匹配的 OpenAI 服务商')),
      h('div',{className:muted},'仅调整服务商端点。模型单独指定的协议保持原样。')));
}
module.exports={cherryProtocolPlan,cherryProtocolApply,CherryProtocolBatch,CherryProtocolPanel};
