'use strict';
function useCherryKeyPicker({providerId,open,state,persist,refetch,resetNotice,setNotice}){
  const [expanded,expand]=import_react.useState(null),active=import_react.useRef(null);
  import_react.useLayoutEffect(()=>{
    active.current=open?{providerId}:null;
    expand(null);
    return ()=>{active.current=null};
  },[providerId,open]);
  function preview(id){
    const list=state.rotation,index=list.indexOf(id);
    if(index<0)return '';
    return Array.from({length:Math.min(3,list.length)},(_,offset)=>'#'+state.ordinals.get(list[(index+offset)%list.length])).join(' → ');
  }
  function start(entry){
    const scope=active.current,id=entry.id,ordinal=state.ordinals.get(id),flag=state.flags.get(id);
    if(!scope||scope.providerId!==providerId||!entry.isEnabled||flag&&flag.historical!==true)return;
    const path='/providers/'+encodeURIComponent(providerId)+'/api-keys';
    return persist(async()=>{
      resetNotice();
      try{
        const check=await dataApiService.get(path,{query:{cherryStartId:id,ordinal}});
        if(scope!==active.current)return;
        const k=check?.entry;
        if(!k||k.id!==id||k.isEnabled!==true||k.key!==entry.key||k.label!==entry.label||typeof check.proof!=='string'){
          setNotice('密钥或位置已变化，未调整起点。请刷新后重试。');void refetch?.()?.catch?.(()=>{});return;
        }
        const result=await dataApiService.put(path,{body:{cherryStart:{id,ordinal,proof:check.proof}}});
        if(scope!==active.current)return;
        if(result?.changed!==true){setNotice('未调整起点，请重新选择。');void refetch?.()?.catch?.(()=>{});return}
        expand(null);
        setNotice(result.unsaved?'起点已生效，定位记录保存失败。':'已从 #'+ordinal+' 开始轮询，后续按原顺序取用。');
      }catch{if(scope===active.current)setNotice('无法确认起点是否设置成功，请重新核对。')}
    });
  }
  return {expanded,expand,start,preview,last:state.index.last};
}
function CherryRouteSummary({state,disabled,healthyOnly,filterHealthy,locate,selection}){
  const h=import_react.createElement,index=state.index,id=index.last,n=state.ordinals.get(id);
  const enabled=index.pool.get(id);
  const action={type:'button',disabled,style:{borderRadius:6,padding:'3px 7px',fontSize:12,lineHeight:'18px',whiteSpace:'nowrap',cursor:disabled?'default':'pointer'}};
  return h('div',{style:{display:'flex',alignItems:'center',gap:5,flexWrap:'wrap',fontSize:12,lineHeight:'18px',minWidth:0}},
    n?h('button',{...action,onClick:locate,disabled:disabled||selection.active,className:'bg-accent hover:bg-muted text-foreground',title:'只定位到上次手动选择的密钥，不重置轮询',style:{...action.style,display:'inline-flex',alignItems:'center',gap:3,fontWeight:560},'aria-label':'定位上次起点 #'+n},
      '上次起点 #'+n+(enabled?'':' · 停用'),h(ChevronRight,{size:12,'aria-hidden':true})):h('span',{className:'text-muted-foreground'},'点序号设起点'),
    h(HelpTooltip,{content:'上次起点仅供定位。按 # 列表序号或 @ 当前启用池位置查找。手动设起点不会锁定密钥，后台请求也会取用。重启保留定位记录，不重设轮询。'}),
    h('button',{...action,style:{...action.style,marginLeft:'auto',background:healthyOnly?'var(--accent)':undefined},className:'text-muted-foreground hover:bg-accent','aria-pressed':healthyOnly,onClick:filterHealthy,title:'只显示启用且没有当前红标的密钥，不改变轮询顺序'},healthyOnly?'✓ 仅可选':'仅可选'));
}
function CherryKeyChoice({entry,ordinal,health,picker,rank,disabled}){
  const h=import_react.createElement;
  const reason=!entry.isEnabled?'已停用。先启用此密钥，再设置起点。':health&&health.historical!==true?'此密钥有未处理的异常，暂时不能指定。':'';
  return h('div',{role:'group','aria-label':'密钥 #'+ordinal+' 的轮询起点',className:'rounded-md bg-muted/50',style:{display:'grid',gap:6,padding:8,fontSize:12,lineHeight:'17px'},
    onKeyDown:e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();picker.expand(null);e.currentTarget.parentElement?.parentElement?.querySelector('[aria-expanded]')?.focus()}}},
    reason?h('span',{className:'text-muted-foreground'},reason):h('div',{style:{display:'grid',gap:6}},
      h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:6}},
        h('strong',{style:{fontVariantNumeric:'tabular-nums',fontWeight:550}},picker.preview(entry.id)),
        h(Button,{type:'button',size:'sm',style:{height:29,paddingInline:9,fontSize:12},disabled,onClick:()=>picker.start(entry)},'从这里轮询')),
      h('span',{className:'text-muted-foreground'},'列表 #'+ordinal+' · 启用池 @'+rank+' · 后台请求也会取用')));
}
function CherryKeyNumber({entry,picker,ordinal,disabled}){
  const h=import_react.createElement,expanded=picker.expanded===entry.id,marked=picker.last===entry.id;
  return h('button',{type:'button',disabled,'aria-expanded':expanded,'aria-label':'轮询起点 #'+ordinal,title:marked?'上次设置的起点 · 点击重新设置':'点击设置轮询起点',
    className:'inline-flex shrink-0 items-center rounded-md hover:bg-accent',
    style:{display:'inline-flex',alignItems:'center',flexShrink:0,gap:1,height:26,padding:'0 4px',fontSize:11,fontWeight:550,fontVariantNumeric:'tabular-nums',
      cursor:disabled?'default':'pointer',background:expanded||marked?'color-mix(in srgb,var(--primary) 13%,transparent)':'var(--muted)',color:expanded||marked?'var(--foreground)':'var(--muted-foreground)',boxShadow:marked?'inset 0 0 0 1px var(--primary)':undefined},
    onClick:()=>picker.expand(expanded?null:entry.id)},'#'+ordinal,h(expanded?ChevronDown:ChevronRight,{size:11,'aria-hidden':true}));
}
module.exports={useCherryKeyPicker,CherryRouteSummary,CherryKeyChoice,CherryKeyNumber};
