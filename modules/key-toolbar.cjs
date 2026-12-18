'use strict';
// Standalone functions serialized into both the test and installed drawer.
function KeyHealthTools({state,tab,select,query,search,panel,notice,mode,locate,resetFilters,disabled:busy,automatic,setAuto,
  pending,histories,issues,pause,deleteIssues,selection,deletePicked,clearAllHistory,review,cancelReview,confirmReview,report,progress,matched,healthyOnly,filterHealthy}){
  const h=import_react.createElement, disabled=busy||!!review||!!progress,picked=review?.kind==='picked',remove=picked||review?.kind==='delete';
  const red='var(--destructive, #dc2626)',amber='var(--warning-subtle-foreground, #a16207)';
  const muted='text-muted-foreground', issueCount=state.bad.length-state.history.length;
  const tabs=[['all','全部',state.items.length],['issues','异常',issueCount],['history','历史',state.history.length],['off','已停用',state.items.length-state.enabled]];
  const row={display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',minWidth:0};
  const button={height:30,fontSize:12,paddingInline:6,minWidth:0,gap:3};
  const icon=(tag,size=14)=>h(tag,{size,'aria-hidden':true,style:{flexShrink:0}});
  const hint=report||notice,manage=panel==='manage'||selection.active,authCount=state.index.records.length;
  const filtering=!!query||tab!=='all'||healthyOnly;
  const compact={fontSize:11,padding:'3px 7px',borderRadius:6,lineHeight:'17px',whiteSpace:'nowrap'};
  const total=matched>32?'跨全部分页':'当前筛选';
  return h('section',{'aria-label':'密钥管理工具','aria-busy':!!progress,style:{display:'grid',gap:9,minWidth:0,fontSize:12,lineHeight:'18px',fontVariantNumeric:'tabular-nums'}},
    h('div',{style:{...row,justifyContent:'space-between'}},
      h('div',{style:row},
        h(Button,{type:'button',size:'sm',variant:'outline',disabled:disabled||selection.active,style:button,onClick:()=>mode('import')},icon(Plus),'一键导入'),
        h(Button,{type:'button',size:'sm',variant:manage?'secondary':'outline',disabled,style:button,'aria-expanded':manage,onClick:()=>mode(manage?'':'manage')},'一键管理',icon(manage?ChevronDown:ChevronRight,13))),
      h('div',{style:{...row,gap:3,marginLeft:'auto'}},h('span',{className:muted},'自动停用'),
        h(HelpTooltip,{content:'明确的账户未启用、暂停或封禁会标红，并按此开关停用对应密钥。普通 401 仅待核实，凭证无效需 1 小时内 3 次独立失败。不会自动测活。'}),
        h(Switch,{size:'xs',checked:automatic===true,'aria-label':'自动停用故障密钥',disabled,onCheckedChange:v=>void setAuto(v).catch(()=>toast.error('设置未保存'))}))),
    h('div',{'aria-label':'密钥筛选',role:'group',className:'rounded-lg bg-muted/50',style:{...row,padding:3,gap:2}},
      tabs.map(([id,title,n])=>h('button',{type:'button',key:id,'aria-pressed':id===tab,onClick:()=>select(id),disabled,
        className:'rounded-md hover:bg-accent text-muted-foreground disabled:opacity-60',style:{...row,justifyContent:'center',gap:4,flex:'1 0 auto',padding:'4px',fontSize:12,whiteSpace:'nowrap',cursor:disabled?'default':'pointer',
          background:id===tab?'var(--background)':undefined,boxShadow:id===tab?'0 1px 3px #00000015':undefined,fontWeight:id===tab?600:400,color:id===tab?'var(--foreground)':undefined}},
        title+' ',h('span',{style:{fontSize:11,fontWeight:600,color:id==='issues'&&n?red:id==='history'&&n?amber:'inherit'}},n)))),
    h('div',{style:{position:'relative',minWidth:0}},
      h(Search,{size:14,className:muted,style:{position:'absolute',top:9,left:10,pointerEvents:'none',zIndex:1}}),
      h(Input,{type:'search',value:query,disabled,autoComplete:'off',spellCheck:false,maxLength:64,style:{height:32,paddingLeft:31,fontSize:12,width:'100%'},
        placeholder:'备注、尾号、#序号、@池位或错误码','aria-label':'搜索密钥、编号或故障原因',onChange:e=>search(e.target.value),
        onKeyDown:e=>{if(e.key==='Escape'&&query&&!e.nativeEvent?.isComposing){e.preventDefault();e.stopPropagation();search('')}}})),
    !review&&!progress?h('div',{style:{...row,gap:4}},
      h('div',{style:{flex:'1 1 auto'}},h(CherryRouteSummary,{state,disabled,healthyOnly,filterHealthy,locate,selection})),
      authCount||tab==='auth'?h('button',{type:'button','aria-pressed':tab==='auth',className:'hover:bg-accent',style:{...compact,fontWeight:550,background:tab==='auth'?'var(--accent)':'var(--muted)'},disabled,onClick:()=>{resetFilters();select(tab==='auth'?'all':'auth')}},'401 · '+authCount):null):null,
    filtering&&!review&&!progress?h('div',{style:{...row,justifyContent:'space-between',fontSize:11},className:muted},
      h('span',{'aria-live':'polite'},'匹配 '+matched+' / '+state.items.length+' 把'+(matched===0?' · 可清除筛选重新查找':'')),
      h('button',{type:'button',disabled,onClick:resetFilters,style:compact,className:'text-foreground hover:bg-accent'},'清除筛选')):null,
    progress?h('div',{role:'status',className:'rounded-lg bg-muted/50 text-muted-foreground',style:{...row,padding:'9px 10px'}},
      h('span',{'aria-hidden':true,className:'animate-spin rounded-full',style:{width:12,height:12,border:'2px solid currentColor',borderRightColor:'transparent'}}),progress)
      :review?h('div',{role:'group','aria-label':picked?'确认删除所选密钥':remove?'确认删除异常密钥':'确认清除历史',className:'rounded-lg border border-border',
        style:{display:'grid',gap:7,padding:'10px 11px',borderColor:remove?'color-mix(in srgb, '+red+' 28%, transparent)':undefined,background:remove?'color-mix(in srgb, '+red+' 4%, transparent)':undefined}},
        h('div',{role:'alert'},h('strong',{style:{display:'block',color:remove?red:undefined,marginBottom:3}},picked?'永久删除所选 '+review.count+' 把密钥？':remove?'永久删除 '+review.count+' 把异常密钥？':'清除 '+review.count+' 条历史记录？'),
          h('span',{className:muted},picked?'含未标红 '+review.nonRed+' 把，仍启用 '+(review.count-review.off)+' 把。将删除所有分页中勾选的密钥，已变化的项目会跳过。无法撤销。':remove
            ?'本服务商 · 当前筛选'+(review.multi?'（所有分页）':'')+' · 含已停用 '+review.off+' 把。正常、历史和已变化的密钥不会删除。此操作无法撤销。'
            :'只清除当前筛选'+(review.multi?'所有分页':'')+'的历史，不删除密钥，不改变开关。已变化的记录会保留。')),
        h('div',{style:{...row,justifyContent:'flex-end'}},
          h(Button,{type:'button',size:'sm',style:button,variant:'outline',disabled:busy,onClick:cancelReview},'取消'),
          h(Button,{type:'button',size:'sm',style:button,variant:remove?'destructive':'default',disabled:busy,onClick:confirmReview},remove?'确认删除 '+review.count+' 把':'确认清除历史')))
      :selection.active?h(CherryPickedTools,{selection,matched,disabled,deletePicked,mode}):manage?h('div',{className:'rounded-lg border border-border bg-muted/30',style:{display:'grid',gap:7,padding:'8px 10px'}},
        h('div',{className:muted,style:{...row,justifyContent:'space-between'}},
          h('span',null,'筛选 '+matched+' 把'+(matched>32?' · 跨页':'')),
          h(Button,{size:'sm',variant:'outline',type:'button',disabled:disabled||!matched,onClick:()=>mode('pick'),style:button},'多选删除'),
          !!issues.length&&h('strong',{style:{color:red,fontWeight:500}},'异常 '+issues.length+' · 已停用 '+(issues.length-pending.length))),
        (issues.length||histories.length)?h('div',{style:{...row,gap:4}},
          pending.length?h(Button,{size:'sm',variant:'outline',type:'button',disabled,onClick:pause,title:'停用'+total+'中仍启用的异常密钥',style:button},'停用异常 '+pending.length):null,
          histories.length?h(Button,{size:'sm',variant:'outline',type:'button',disabled,onClick:clearAllHistory,title:'只清除历史标记，不删除密钥',style:button},'清除历史 '+histories.length):null,
          issues.length?h(Button,{size:'sm',variant:'outline',type:'button',disabled,onClick:deleteIssues,title:'删除'+total+'的异常密钥，含异常已停用项',style:{...button,color:red,marginLeft:'auto',borderColor:'color-mix(in srgb, '+red+' 32%, transparent)'}},'删除异常 '+issues.length):null):null):null,
    !progress&&!review&&hint?h('div',{role:'status','aria-live':'polite',className:muted,style:{fontSize:12,overflowWrap:'anywhere'}},hint):null);
}
function CherryKeyPages({count,page,size,go,disabled}){
  const h=import_react.createElement;
  if(count<=size)return h('span',{className:'text-xs text-muted-foreground',title:'已发送的请求不受影响。下次取用时按最新设置选择密钥。'},'新请求即时生效');
  const pageButton=(back,enabled)=>h('button',{type:'button',disabled:!enabled||disabled,'aria-label':back?'上一页':'下一页',
    className:'inline-flex items-center justify-center rounded-md hover:bg-accent disabled:opacity-35',
    onClick:()=>go(back?page-1:page+1),style:{width:28,height:26,cursor:enabled&&!disabled?'pointer':'default'}},
    h(ChevronRight,{size:14,style:{transform:back?'rotate(180deg)':undefined},'aria-hidden':true}));
  return h('nav',{'aria-label':'密钥分页',className:'flex items-center justify-between text-xs text-muted-foreground',
    style:{display:'flex',alignItems:'center',justifyContent:'flex-end',gap:4,fontVariantNumeric:'tabular-nums'},title:'当前筛选共 '+count+' 把 · 新请求即时生效'},
    h('div',{style:{display:'flex',gap:4,alignItems:'center'}},pageButton(true,page>0),
      h('span',{'aria-live':'polite'},(page+1)+' / '+Math.ceil(count/size)+' 页'),pageButton(false,(page+1)*size<count)));
}
module.exports={KeyHealthTools,CherryKeyPages};
