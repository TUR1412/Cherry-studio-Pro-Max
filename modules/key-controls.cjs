'use strict';
// These functions are serialized into ProviderSettings; keep keyOverview standalone.
function keyOverview(p,items,rows){
  const flags=new Map();
  for(const r of Array.isArray(rows)?rows:[]){
    if(!r || r.p!==p || r.k==null)continue;
    const prev=flags.get(r.k);
    if(!prev || !(prev.at>r.at))flags.set(r.k,r);
  }
  const bad=items.filter(k=>flags.has(k.id)).sort((a,b)=>{
    const left=flags.get(a.id),right=flags.get(b.id);
    return Number(left.historical===true)-Number(right.historical===true)||right.at-left.at;
  });
  const active=bad.filter(k=>flags.get(k.id).historical!==true && k.isEnabled===true);
  const history=bad.filter(k=>flags.get(k.id).historical===true);
  const enabled=items.filter(k=>k.isEnabled===true).length;
  return {flags,bad,active,history,enabled,items:bad.concat(items.filter(k=>!flags.has(k.id)))};
}
function KeyHealthLink({providerId,entries,show,refresh}){
  const [rows]=useCherryHealthPref('chat.retry.local_health_v2');
  const {bad,active,history,enabled}=keyOverview(providerId,entries,rows);
  const disabledBad=bad.length-active.length-history.length;
  const h=import_react.createElement;
  import_react.useEffect(()=>{void refresh?.()?.catch?.(()=>{})},[providerId,rows,refresh]);
  if(!entries.length)return null;
  return h('button',{type:'button',onClick:show,title:'管理 API 密钥','aria-haspopup':'dialog',
    style:{fontSize:12,lineHeight:'18px',fontVariantNumeric:'tabular-nums',flexWrap:'wrap'},className:'inline-flex items-center gap-2 text-muted-foreground hover:text-foreground'},
    h('span',{},enabled+' / '+entries.length+' 启用'),
    active.length?h('span',{style:{color:'var(--destructive, #dc2626)',fontWeight:600}},active.length+' 待处理'):null,
    disabledBad?h('span',{style:{color:'var(--destructive, #dc2626)'}},disabledBad+' 异常已停用'):null,
    history.length?h('span',{style:{color:'var(--warning-subtle-foreground, #a16207)',fontWeight:500}},history.length+' 历史异常'):null,
    h('span',{className:'text-primary'},'管理'));
}
function KeyHealthFlag({flag,entry,onClear,disabled=false}){
  const h=import_react.createElement;
  const why=({blocked:'密钥被拒绝',balance:'余额 / 配额不足',invalid:'密钥无效'})[flag.reason]||'需检查';
  const historical=flag.historical===true,off=entry?.isEnabled===false;
  const state=off?'已停用':!historical?'仍在使用':flag.recoveredAt?'已恢复':flag.reenabledAt?'已重新启用':'已启用';
  const badge=historical?'历史异常':off?'异常 · 已停用':'待处理';
  const http=flag.status?' · HTTP '+flag.status:'';
  const time=ms=>new Date(ms).toLocaleString('zh-CN',{hour12:false});
  const title=why+http+' · '+(historical?'历史异常 · ':'')+state+' · '+time(flag.at)
    +(flag.reenabledAt?' · 重新启用于 '+time(flag.reenabledAt):'')+(flag.recoveredAt?' · 恢复于 '+time(flag.recoveredAt):'');
  const color=historical?'var(--warning-subtle-foreground, #a16207)':'var(--destructive, #dc2626)';
  const background=historical?'var(--warning-subtle, #f59e0b20)':'color-mix(in srgb, var(--destructive, #dc2626) 10%, transparent)';
  return h('div',{className:'flex min-w-0 items-center gap-1.5',style:{flex:'1 0 100%',fontSize:11,lineHeight:'16px'}},
    h(Tooltip,{content:title},h('span',{tabIndex:0,'aria-label':title,className:'inline-flex min-w-0 items-center gap-1.5'},
      h('span',{style:{color,background,borderRadius:5,padding:'1px 5px',fontWeight:600,whiteSpace:'nowrap'}},badge),
      h('span',{className:'truncate text-muted-foreground'},historical?state+' · ':'',why,http))),
    historical&&typeof onClear==='function'?h('button',{type:'button',disabled,'aria-label':'清除该 Key 的历史异常记录',title:'只清除此条历史，不改变启用状态',
      onClick:onClear,className:'shrink-0 rounded text-muted-foreground hover:text-foreground hover:bg-accent',style:{marginLeft:'auto',padding:'2px 4px',whiteSpace:'nowrap'}},'清除记录'):null);
}
function KeyHealthTools({state,tab,select,query,search,disabled:busy,pause,automatic,setAuto,clearAllHistory,pending=state.active,histories=state.history,issues=[],deleteIssues,review,cancelReview,confirmReview,report}){
  const h=import_react.createElement;
  const disabled=busy||!!review,remove=review?.kind==='delete';
  const tabs=[['all','全部',state.items.length],['issues','待处理',state.active.length],['history','历史',state.history.length],['off','已停用',state.items.length-state.enabled]];
  const row={display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'};
  return h('div',{style:{display:'grid',gap:10,minWidth:0}},
    h('div',{'aria-label':'密钥筛选',role:'group',className:'rounded-lg bg-muted/50',style:{...row,padding:2,gap:1}},
      tabs.map(([id,title,n])=>h('button',{type:'button',key:id,'aria-pressed':id===tab,onClick:()=>select(id),disabled,
        className:'rounded-md hover:bg-accent/50 text-muted-foreground',style:{flex:'1 0 auto',fontSize:12,padding:'4px 6px',lineHeight:'18px',whiteSpace:'nowrap',fontVariantNumeric:'tabular-nums',
          background:id===tab?'var(--accent)':undefined,color:id==='issues'&&n?'var(--destructive, #dc2626)':id==='history'&&n?'var(--warning-subtle-foreground, #a16207)':id===tab?'var(--foreground)':undefined}},title+' '+n))),
    h('div',{style:row},
      h('div',{style:{position:'relative',flex:'1 1 145px',minWidth:0}},
        h(Search,{size:14,className:'text-muted-foreground',style:{position:'absolute',top:9,left:9,pointerEvents:'none',zIndex:1}}),
        h(Input,{type:'search',value:query,disabled,autoComplete:'off',spellCheck:false,maxLength:64,style:{height:32,paddingLeft:29,fontSize:12},
          placeholder:'搜索备注或密钥尾号','aria-label':'搜索备注或密钥尾号',onChange:e=>search(e.target.value)})),
      h('div',{className:'inline-flex items-center gap-1.5',style:{fontSize:12}},'自动停用',
        h(HelpTooltip,{content:'明确的密钥无效在一小时内由三次独立调用确认，成功会清零。单把密钥额度耗尽或停用时立即标记。账户余额不足、网络错误与临时限流不计。'}),
        h(Switch,{size:'xs',checked:automatic===true,'aria-label':'自动停用故障密钥',disabled,onCheckedChange:v=>void setAuto(v).catch(()=>toast.error('设置未保存'))}))),
    review?h('div',{role:'group','aria-label':remove?'确认删除异常密钥':'确认清除历史',className:'rounded-lg border border-border',style:{display:'grid',gap:8,padding:10,fontSize:12,lineHeight:'18px'}},
      h('div',{role:'alert'},remove
        ?'将永久删除本服务商当前筛选的 '+review.count+' 把红色异常密钥（含已停用 '+review.off+' 把），无法撤销。历史、正常、仅手动停用及已变化的密钥不会删除。'
        :'仅清除本服务商当前筛选的 '+review.count+' 条历史记录，不删除密钥，不改变开关。新增或变化的记录会保留。'),
      h('div',{style:{...row,justifyContent:'flex-end'}},
        h(Button,{type:'button',size:'sm',variant:'outline',disabled:busy,onClick:cancelReview},'取消'),
        h(Button,{type:'button',size:'sm',variant:remove?'destructive':'default',disabled:busy,onClick:confirmReview},remove?'确认删除 '+review.count+' 把':'确认清除历史')))
      :histories.length||issues.length?h('div',{style:{...row,gap:4,justifyContent:'flex-end'}},
        histories.length?h(Button,{size:'sm',variant:'ghost',type:'button',disabled,onClick:clearAllHistory,title:'仅清除本服务商当前筛选出的历史，不改变启用状态',style:{fontSize:12,height:28,paddingInline:6}},'清除历史 '+histories.length):null,
        pending.length?h(Button,{size:'sm',variant:'outline',type:'button',disabled,onClick:pause,title:'仅停用本服务商当前筛选出的、仍启用的待处理密钥',style:{fontSize:12,height:28,paddingInline:7}},'停用待处理 '+pending.length):null,
        issues.length?h(Button,{size:'sm',variant:'outline',type:'button',disabled,onClick:deleteIssues,title:'删除本服务商当前筛选的红色异常密钥，含已自动停用的异常，不含历史',style:{fontSize:12,height:28,paddingInline:7,color:'var(--destructive, #dc2626)'}},'删除异常密钥 '+issues.length):null):null,
    report?h('div',{role:'status',className:'text-muted-foreground',style:{fontSize:12}},report):null);
}
function cherryKeySelection(state,tab,query,editingId){
  const needle=query.trim().toLowerCase();
  const source=tab==='all'?state.items:tab==='issues'?state.active:tab==='history'?state.history:tab==='off'?state.items.filter(k=>!k.isEnabled):[];
  const ids=new Set(source.map(k=>k.id));
  const filtered=state.items.filter(k=>{
    if(k.id===editingId)return true;
    if(!ids.has(k.id))return false;
    if(!needle||String(k.label??'').toLowerCase().includes(needle))return true;
    // Never search the secret, including short keys masked in their entirety.
    const masked=maskStoredApiKey(k.key).toLowerCase();
    return masked!=='••••••••' && (masked.slice(-4).includes(needle)||masked===needle);
  });
  const shown=new Set(filtered.map(k=>k.id));
  const issues=state.bad.filter(k=>shown.has(k.id)&&state.flags.get(k.id).historical!==true);
  return {filtered,needle,issues,pending:state.active.filter(k=>shown.has(k.id)),histories:state.history.filter(k=>shown.has(k.id))};
}
function useCherryKeyActions({providerId,open,state,rows,persist,updateApiKey,deleteApiKey,setHealthRows,pending,histories,issues}){
  const pref='chat.retry.local_health_v2';
  const live=import_react.useRef(null),ticket=import_react.useRef(null);
  const [review,setReview]=import_react.useState(null),[report,setReport]=import_react.useState('');
  import_react.useLayoutEffect(()=>{
    if(open)live.current={providerId};
    setReview(null);setReport('');
    return ()=>{live.current=null;ticket.current=null};
  },[open,providerId]);
  import_react.useLayoutEffect(()=>{if(live.current)Object.assign(live.current,{state,rows})},[open,providerId,state,rows]);
  // Serialize renderer actions across same-origin windows when Web Locks are available.
  // The preference setter takes a whole value, not a React functional updater.
  function locked(run){
    const locks=typeof navigator!=='undefined'&&navigator.locks;
    return locks?.request?locks.request(pref,run):run();
  }
  function snapshot(entries){
    return new Map(entries.map(k=>[k.id,JSON.stringify(state.flags.get(k.id))]));
  }
  async function fresh(session){
    for(let attempt=0;attempt<3;attempt++){
      if(!session||live.current!==session||session.providerId!==providerId)return;
      const before=session.rows;
      const latest=await window.api.preference.get(pref);
      if(live.current!==session)return;
      if(before!==session.rows)continue;
      if(!Array.isArray(latest))break;
      // Ambiguous duplicates must not trigger a destructive action.
      const unique=new Map();
      for(const r of latest)if(r?.p===providerId)unique.set(r.k,unique.has(r.k)?null:r);
      return {latest,unique};
    }
    throw Error('密钥记录已变化或不可用，请刷新后重试');
  }
  function clear(entries){
    const session=live.current,chosen=snapshot(entries);
    return async()=>{
      const data=await fresh(session);
      if(!data||live.current!==session)return;
      const keep=data.latest.filter(r=>!(r?.p===providerId && r.historical===true && chosen.has(r.k)
        && data.unique.get(r.k)===r && chosen.get(r.k)===JSON.stringify(r)
        && chosen.get(r.k)===JSON.stringify(session.state.flags.get(r.k))));
      if(keep.length!==data.latest.length)await setHealthRows(keep);
      if(data.latest.length-keep.length<chosen.size)toast.warning('已跳过发生变化的记录');
    };
  }
  function batch(entries,remove){
    const session=live.current,chosen=snapshot(entries);
    // Keep comparisons in the click closure; never put a credential in the dialog or logs.
    const checks=entries.map(({id,key,label,isEnabled})=>({id,isEnabled,
      matches:k=>k.id===id&&k.key===key&&k.isEnabled===isEnabled&&k.label===label}));
    return async()=>{
      let done=0,failed=0;
      for(const {id,isEnabled,matches} of checks){
        if(!session||live.current!==session||session.providerId!==providerId)return;
        if(typeof isEnabled!=='boolean'||(!remove&&!isEnabled))continue;
        try{
          // Both reads are local IPC. Revalidate even the first key after confirmation,
          // then check again for every subsequent key after the previous mutation.
          const result=await dataApiService.get('/providers/'+providerId+'/api-keys');
          const found=result.keys.filter(k=>k.id===id);
          if(found.length!==1||!matches(found[0]))continue;
          const data=await fresh(session);
          if(!data||live.current!==session)return;
          const flag=data.unique.get(id),stamp=chosen.get(id);
          if(!flag||(flag.historical!==undefined&&flag.historical!==false)||!Number.isFinite(flag.at)||!['balance','blocked','invalid'].includes(flag.reason))continue;
          if(stamp!==JSON.stringify(flag)||stamp!==JSON.stringify(session.state.flags.get(id)))continue;
          if(!session.state.bad.some(matches))continue;
          if(remove)await deleteApiKey(id);
          else await updateApiKey(id,{isEnabled:false});
          done++;
        }catch{failed++}
      }
      if(live.current===session)setReport((remove?'删除异常':'停用待处理')+'：成功 '+done+' · 失败 '+failed+' · 跳过 '+(checks.length-done-failed));
    };
  }
  function prepare(kind,entries,run){
    if(ticket.current||!entries.length||live.current?.providerId!==providerId)return;
    const next={kind,count:entries.length,off:entries.filter(k=>!k.isEnabled).length};
    ticket.current={next,run};
    setReport('');setReview(next);
  }
  function cancelReview(){
    if(ticket.current?.next!==review)return;
    ticket.current=null;setReview(null);
  }
  function confirmReview(){
    const request=ticket.current;
    if(!request||request.next!==review)return;
    return persist(async()=>{
      try{await locked(()=>ticket.current===request?request.run():undefined)}
      finally{cancelReview()}
    });
  }
  return {review,report,cancelReview,confirmReview,
    pause:()=>!ticket.current&&persist(()=>locked(batch(pending,false))),
    deleteIssues:()=>prepare('delete',issues,batch(issues,true)),
    clearHistory:entry=>!ticket.current&&persist(()=>locked(clear([entry]))),
    clearAllHistory:()=>prepare('clear',histories,clear(histories))};
}
module.exports={keyOverview,KeyHealthLink,KeyHealthFlag,KeyHealthTools,cherryKeySelection,useCherryKeyActions};
