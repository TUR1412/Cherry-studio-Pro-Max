'use strict';
function useCherrySelection({providerId,open,panel,tab,query,healthyOnly,filtered,visibleKeys,state}){
  const h=import_react;
  const [picked,setPicked]=h.useState(new Map());
  const active=open&&panel==='pick';
  // Paging preserves the reviewed scope. A changed query or scope must never
  // silently include items the user can no longer see in the filtered results.
  h.useLayoutEffect(()=>{if(picked.size)setPicked(new Map())},[providerId,open,panel,tab,query,healthyOnly]);
  function valid(k,flag){return picked.get(k.id)?.(k,flag)===true}
  const entries=h.useMemo(()=>!active?[]:filtered.filter(k=>valid(k,state.flags.get(k.id))),[active,filtered,picked,state]);
  function update(list,select){
    if(!active)return;
    const next=new Map(picked);
    for(const entry of list){
      if(!select){next.delete(entry.id);continue}
      const {id,key,label,isEnabled}=entry,flag=JSON.stringify(state.flags.get(id));
      next.set(id,(k,current)=>k.id===id&&k.key===key&&k.label===label&&k.isEnabled===isEnabled&&JSON.stringify(current)===flag);
    }
    setPicked(next);
  }
  const has=k=>valid(k,state.flags.get(k.id));
  const pageChecked=!!visibleKeys.length&&visibleKeys.every(has);
  const allChecked=!!filtered.length&&entries.length===filtered.length;
  return {active,entries,valid,has,pageChecked,allChecked,changed:picked.size>entries.length,
    toggle:k=>update([k],!has(k)),page:()=>update(visibleKeys,!pageChecked),all:()=>update(filtered,!allChecked),clear:()=>setPicked(new Map())};
}
function CherryPickedTools({selection,matched,disabled,deletePicked,mode}){
  const h=import_react.createElement, n=selection.entries.length;
  const small={fontSize:12,height:27,paddingInline:6,whiteSpace:'nowrap'};
  const button=(label,onClick,off=false)=>h('button',{type:'button',onClick,disabled:disabled||off,className:'rounded-md text-foreground hover:bg-accent disabled:opacity-50',style:small},label);
  return h('div',{role:'group','aria-label':'批量选择',className:'rounded-lg border border-border bg-muted/30',style:{padding:'7px 9px',display:'grid',gap:5}},
    h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:5,flexWrap:'wrap'}},
      h('strong',{'aria-live':'polite'},'已选 '+n+' / '+matched),
      button('退出多选',()=>mode('manage')),
      h(Button,{type:'button',size:'sm',variant:'outline',disabled:disabled||!n,style:{...small,color:'var(--destructive)',borderColor:'color-mix(in srgb, var(--destructive) 28%, transparent)'},onClick:deletePicked},'删除所选 '+n)),
    h('div',{style:{display:'flex',gap:3,flexWrap:'wrap'}},button(selection.pageChecked?'取消本页':'选本页',selection.page,!matched),
      matched>32?button(selection.allChecked?'取消全选':'全选筛选结果',selection.all,!matched):null,
      button('清空选择',selection.clear,!n&&!selection.changed)),
    h('span',{className:'text-muted-foreground',style:{fontSize:11}},selection.changed?'已跳过变化项。请重新确认选择。':'可跨页勾选。更改搜索或筛选会清空选择。'));
}
module.exports={useCherrySelection,CherryPickedTools};
