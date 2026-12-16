'use strict';
function keyOverview(p,items,rows){
  const flags=new Map((Array.isArray(rows)?rows:[]).filter(r=>r?.p===p).map(r=>[r.k,r]));
  const bad=items.filter(k=>flags.has(k.id)).sort((a,b)=>flags.get(b.id).at-flags.get(a.id).at);
  const enabled=items.filter(k=>k.isEnabled).length;
  return {flags,bad,enabled,items:bad.concat(items.filter(k=>!flags.has(k.id)))};
}
function KeyHealthLink({providerId,entries,show,refresh}){
  const [rows]=useCherryHealthPref('chat.retry.local_health_v2');
  const {bad,enabled}=keyOverview(providerId,entries,rows);
  const h=import_react.createElement;
  import_react.useEffect(()=>{void refresh()?.catch(()=>{})},[providerId,rows,refresh]);
  if(!entries.length)return null;
  return h('button',{type:'button',onClick:show,title:'管理 API 密钥','aria-haspopup':'dialog',
    style:{fontSize:12,lineHeight:'18px',fontVariantNumeric:'tabular-nums'},className:'inline-flex items-center gap-2 text-muted-foreground hover:text-foreground'},
    h('span',{},enabled+' / '+entries.length+' 启用'),
    bad.length?h('span',{style:{color:'var(--destructive, #ef5555)',fontWeight:500}},bad.length+' 异常'):null,
    h('span',{className:'text-primary'},'管理'));
}
function KeyHealthFlag({flag}){
  const h=import_react.createElement;
  const why=({blocked:'封禁 / 停用',balance:'余额不足',invalid:'密钥失效'})[flag.reason]||'需检查';
  const title=why+' · HTTP '+flag.status+' · '+new Date(flag.at).toLocaleString('zh-CN',{hour12:false});
  return h(Tooltip,{content:title},h('span',{tabIndex:0,'aria-label':title,className:'block truncate',
    style:{fontSize:11,lineHeight:'16px',color:'var(--destructive, #ef5555)'}},why+' · '+flag.status));
}
function KeyHealthTools({state,tab,select,query,search,disabled,pause,automatic,setAuto}){
  const h=import_react.createElement;
  const count=state.bad.filter(e=>e.isEnabled).length;
  const tabs=[['all','全部',state.items.length],['issues','异常',state.bad.length],['off','已停用',state.items.length-state.enabled]];
  return h('div',{style:{display:'grid',gap:10,minWidth:0,marginBottom:12}},
    h('div',{style:{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',justifyContent:'space-between'}},
      h('div',{'aria-label':'密钥筛选',role:'group',className:'inline-flex items-center rounded-lg bg-muted/50',style:{padding:2,gap:1}},
        tabs.map(([id,title,n])=>h('button',{type:'button',key:id,'aria-pressed':id===tab,onClick:()=>select(id),disabled,
          className:'rounded-md hover:bg-accent/50 text-muted-foreground',style:{fontSize:12,padding:'4px 6px',lineHeight:'18px',whiteSpace:'nowrap',
          background:id===tab?'var(--accent)':undefined,color:id==='issues'&&n?'var(--destructive, #ef5555)':id===tab?'var(--foreground)':undefined}},title+' '+n))),
      h('div',{className:'inline-flex items-center gap-1.5',style:{fontSize:12}},'自动停用',
        h(HelpTooltip,{content:'明确的密钥无效在一小时内由三次独立调用确认，成功会清零。单把密钥额度耗尽或停用时立即标记。账户余额不足、网络错误与临时限流不计。'}),
        h(Switch,{size:'xs',checked:automatic===true,'aria-label':'自动停用故障密钥',disabled,onCheckedChange:v=>void setAuto(v).catch(()=>toast.error('设置未保存'))}))),
    h('div',{style:{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}},
      h('div',{style:{position:'relative',flex:'1 1 140px',minWidth:0}},
        h(Search,{size:14,className:'text-muted-foreground',style:{position:'absolute',top:9,left:9,pointerEvents:'none',zIndex:1}}),
        h(Input,{type:'search',value:query,disabled,autoComplete:'off',spellCheck:false,maxLength:64,style:{height:32,paddingLeft:29,fontSize:12},
          placeholder:'搜索备注或密钥尾号','aria-label':'搜索备注或密钥尾号',onChange:e=>search(e.target.value)})),
      h(Button,{size:'sm',variant:'outline',type:'button',disabled:disabled||!count,onClick:pause,
        title:'仅停用当前服务商中已标红、仍启用的密钥',style:{fontSize:12,height:32}},h(KeyRound,{size:13}),count?'停用异常 '+count:'停用异常')));
}
module.exports={keyOverview,KeyHealthLink,KeyHealthFlag,KeyHealthTools};
