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
  const ordinals=new Map(),rotation=[];
  items.forEach((item,i)=>{ordinals.set(item.id,i+1);if(item.isEnabled)rotation.push(item.id)});
  return {flags,bad,active,history,enabled,ordinals,rotation,items:bad.concat(items.filter(k=>!flags.has(k.id)))};
}
function KeyHealthLink({providerId,entries,show,refresh}){
  const [rows]=useCherryHealthPref('chat.retry.local_health_v2');
  const {bad,active,history,enabled}=import_react.useMemo(()=>keyOverview(providerId,entries,rows),[providerId,entries,rows]);
  const disabledBad=bad.length-active.length-history.length;
  const h=import_react.createElement;
  const latest=import_react.useRef(refresh);
  latest.current=refresh;
  import_react.useEffect(()=>{void latest.current?.()?.catch?.(()=>{})},[providerId,rows]);
  if(!entries.length)return h('button',{type:'button',className:'text-primary text-xs',onClick:show,'aria-haspopup':'dialog'},'导入 / 管理');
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
  const why=({inactive:'账户未启用',suspended:'账户已暂停',banned:'用户已封禁',blocked:'密钥被拒绝',balance:'余额 / 配额不足',invalid:'密钥无效'})[flag.reason]||'需检查';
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
function cherryKeySelection(state,tab,query,editingId,healthyOnly=false){
  const needle=query.normalize('NFKC').trim().toLowerCase(),issues=[],pending=[],histories=[],filtered=[];
  const words=needle.split(/[\s,，]+/).filter(Boolean);
  const exact=[],more=[];
  for(const k of state.items){
    const row=state.index.byId.get(k.id),{history,issue}=row;
    if(k.id!==editingId){
      if(tab==='off'?k.isEnabled:tab==='issues'?!issue:tab==='history'?!history:tab==='auth'?(!row.note&&(!issue||row.flag?.status!==401)):tab!=='all')continue;
      if(healthyOnly&&(!k.isEnabled||issue))continue;
      if(!words.every(w=>cherryKeyMatches(row,w)))continue;
    }
    if(/^\d+$/.test(needle)&&row.ordinal===Number(needle))exact.push(k);else more.push(k);
    if(history)histories.push(k);
    if(issue){issues.push(k);if(k.isEnabled===true)pending.push(k)}
  }
  filtered.push(...exact,...more);
  return {filtered,needle,issues,pending,histories};
}
function useCherryKeyActions({providerId,open,state,rows,persist,cherryManageKeys,refetch,pending,histories,issues,matched,selection}){
  const pref='chat.retry.local_health_v2';
  const live=import_react.useRef(null),ticket=import_react.useRef(null);
  const [review,setReview]=import_react.useState(null),[report,setReport]=import_react.useState('');
  const [progress,setProgress]=import_react.useState('');
  import_react.useLayoutEffect(()=>{
    setProgress('');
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
      const retained=new Set(keep);
      const drop=data.latest.filter(row=>!retained.has(row)).map(row=>JSON.stringify(row));
      const done=drop.length?await window.api.preference.set(pref,{cherryHistory:'clear',providerId,drop}):0;
      if(live.current!==session)return;
      if(!Number.isInteger(done)||done<0||done>chosen.size)throw Error('无法核实清除结果');
      setReport('清除历史：成功 '+done+' · 跳过 '+(chosen.size-done));
    };
  }
  function batch(entries,action){
    const session=live.current,chosen=snapshot(entries),manual=action==='picked';
    const valid=()=>session && live.current===session && session.providerId===providerId;
    // Keep key comparisons in this closure. Only IDs and operation-specific
    // proofs are submitted. The main process rechecks inside the transaction.
    const unique=list=>{
      const result=new Map();
      for(const item of list)result.set(item.id,result.has(item.id)?null:item);
      return result;
    };
    const checks=unique(entries.map(k=>({id:k.id,key:k.key,label:k.label,isEnabled:k.isEnabled}))),total=entries.length;
    return async()=>{
      if(!valid())return;
      if(total>10000){setReport('一次最多处理 10,000 把，请先缩小筛选范围。');return}
      const verb=action==='pause'?'停用':'删除';
      setReport('');setProgress('正在核对 '+total+' 把密钥…');
      let sent=false;
      try{
        const result=await dataApiService.get('/providers/'+encodeURIComponent(providerId)+'/api-keys',{query:{cherryReview:action}});
        if(!valid())return;
        if(!Array.isArray(result?.keys)||!Array.isArray(result.cherryChecks)||result.keys.length!==result.cherryChecks.length)throw Error();
        const current=unique(session.state.items),items=[],counts=new Map();
        for(const k of result.keys)counts.set(k.id,(counts.get(k.id)||0)+1);
        for(const [index,k] of result.keys.entries()){
          const prev=checks.get(k.id),flag=session.state.flags.get(k.id),check=result.cherryChecks[index];
          if(!prev||!check||counts.get(k.id)!==1||chosen.get(k.id)!==JSON.stringify(flag))continue;
          if(!manual&&(!flag||!Number.isFinite(flag.at)||flag.historical||flag.reenabledAt||flag.recoveredAt||!['balance','invalid','blocked','inactive','suspended','banned'].includes(flag.reason)))continue;
          if(manual&&!selection.valid(k,flag))continue;
          const same=x=>x&&x.key===prev.key&&x.label===prev.label&&x.isEnabled===prev.isEnabled;
          if(!same(k)||!same(current.get(k.id))||typeof k.isEnabled!=='boolean'||action==='pause'&&!k.isEnabled)continue;
          const stamp=manual?JSON.stringify([flag??null,k.isEnabled]):JSON.stringify([flag.at,flag.reason,flag.status,k.isEnabled]);
          if(check.stamp!==stamp||typeof check.proof!=='string'||!/^[a-f0-9]{64}$/.test(check.proof))continue;
          items.push({id:k.id,proof:check.proof});
        }
        if(!valid())return;
        let done=0,cleanupFailed=false;
        if(items.length){
          setProgress('正在'+verb+' '+items.length+(manual?' 把已选密钥…':' 把异常密钥…'));
          sent=true;
          const outcome=await cherryManageKeys({action,items});
          if(!valid())return;
          if(!Number.isInteger(outcome?.done)||!Number.isInteger(outcome.skipped)||outcome.done<0||outcome.skipped<0||
            outcome.done+outcome.skipped!==items.length||typeof outcome.cleanupFailed!=='boolean')throw Error();
          done=outcome.done;cleanupFailed=outcome.cleanupFailed;
        }
        if(manual)selection.clear();
        if(!items.length||done<total)void refetch?.()?.catch?.(()=>{});
        setReport('已'+verb+' '+done+' 把'+(done<total?' · 跳过 '+(total-done)+' 把（状态已变化或无法核实）':' · 无跳过')+
          (cleanupFailed?'。列表已保存，异常标记可能未同步，请刷新核对。':''));
      }catch{
        if(!valid())return;
        setReport(sent?'无法确认'+verb+'结果，请刷新核对。请勿重复提交。':'未能核对最新状态，未提交操作。请刷新后重试。');
        if(sent)void refetch?.()?.catch?.(()=>{});
      }finally{if(valid())setProgress('')}
    };
  }
  function prepare(kind,entries,run){
    if(ticket.current||!entries.length||live.current?.providerId!==providerId)return;
    const next={kind,count:entries.length,off:entries.filter(k=>!k.isEnabled).length,multi:matched>32,
      nonRed:kind==='picked'?entries.filter(k=>!state.flags.get(k.id)||state.flags.get(k.id)?.historical).length:0};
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
  return {review,report,progress,cancelReview,confirmReview,resetNotice:()=>setReport(''),
    pause:()=>!ticket.current&&persist(()=>locked(batch(pending,'pause'))),
    deleteIssues:()=>prepare('delete',issues,batch(issues,'delete')),
    deletePicked:()=>prepare('picked',selection.entries,batch(selection.entries,'picked')),
    clearHistory:entry=>!ticket.current&&persist(()=>locked(clear([entry]))),
    clearAllHistory:()=>prepare('clear',histories,clear(histories))};
}
module.exports={keyOverview,KeyHealthLink,KeyHealthFlag,...require('./key-toolbar.cjs'),...require('./key-picker.cjs'),...require('./key-selection.cjs'),...require('./key-search.cjs'),cherryKeySelection,useCherryKeyActions};
