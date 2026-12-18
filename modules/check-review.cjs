'use strict';
// Local read-only inspection. No requests or changes to provider credentials.
function cherryReviewQuery(row,raw){
  const query=String(raw??'').normalize('NFKC').toLowerCase().trim();
  if(!query)return true;
  const groups=query.split(/[,，;；、]+/).map(x=>x.trim()).filter(Boolean);
  return groups.some(group=>group.replace(/(\d)\s*[-~至–—]\s*#?(?=\d)/g,'$1-').split(/\s+/).every(term=>{
    const range=/^([#@]?)(\d+)(?:-(\d+))?$/.exec(term);
    if(range){
      const n=range[1]==='@'?row.rank:row.number,a=Number(range[2]),b=Number(range[3]??a);
      if(range[1]||range[3])return n>=Math.min(a,b)&&n<=Math.max(a,b);
      if(String(n)===term||String(row.status)===term)return true;
    }
    return row.label.toLowerCase().includes(term)||row.mask.slice(-4).toLowerCase().includes(term)||row.search.includes(term);
  }));
}
function cherryReviewRange(snapshot,list,a,b,on){
  const next=new Set(snapshot);
  for(let i=Math.max(0,Math.min(a,b));i<=Math.min(list.length-1,Math.max(a,b));i++){
    const id=list[i].id;
    if(on)next.add(id);else next.delete(id);
  }
  return next;
}
function cherryReviewRows(health,flags,notes,marks){
  const list=health.apiKeyEntries??[],idx=cherryCheckIndex(list),info=new Map(),old=new Map(),observed=new Map();
  for(const item of Array.isArray(flags)?flags:[])if(item?.p===health.providerId)old.set(item.k,item);
  for(const item of Array.isArray(notes)?notes:[])if(item?.p===health.providerId&&item.status===401)observed.set(item.k,item);
  const start=Array.isArray(marks)?marks.find(x=>x?.p===health.providerId)?.k:null;
  const results=[health.singleModelResult,...(health.completedModelStatuses??[])];
  for(const result of results){
    if(!Array.isArray(result?.keyResults))continue;
    for(const item of result.keyResults){
      const entry=item?.credential?.entry;
      if(!entry||idx.get(entry.id)?.entry.key!==entry.key)continue;
      const group=info.get(entry.id)??{passed:0,limited:0,failed:0,auth:0};
      if(item.kind==='ok')group.passed++;
      else if(item.kind==='failed'){
        const {status}=cherryCheckIssue(item.error);
        if(status===429)group.limited++;else if(status===401)group.auth++;else group.failed++;
      }
      info.set(entry.id,group);
    }
  }
  let rank=0;
  return list.map(entry=>{
    const id=entry.id,meta=cherryCheckIdentity(entry,idx),enabled=entry.isEnabled===true,history=old.get(id),note=observed.get(id),summary=info.get(id);
    const problem=history&&!history.historical?history:note;
    const mixed=!!summary?.passed&&!!(summary.failed||summary.auth||summary.limited);
    const limited=!!summary?.limited||problem?.status===429,auth=!!summary?.auth||problem?.status===401;
    const status=auth?401:limited?429:problem?.status;
    const result=mixed?'结果不一':auth?'401 认证':limited?'429 未判定':summary?.failed?'检查失败':summary?.passed?'曾通过':problem?'有异常':history?'历史记录':'无记录';
    const reason=({inactive:'账户未启用',suspended:'账户暂停',banned:'账户已封禁',balance:'余额 / 配额不足',invalid:'凭证异常',blocked:'密钥受限',auth:'认证待核实'})[problem?.reason];
    const state=enabled?'已启用':'已停用';
    const label=reason||result;
    const search=[result,state,label,start===id?'上次起点':'',limited?'受限 429 限流':'',auth?'401 认证':''].join(' ').toLowerCase();
    return {id,number:meta.number,rank:enabled?++rank:0,label:meta.label,mask:meta.mask,state,enabled,status,auth,limited,result,problem:!!problem||!!summary?.failed,labelText:label,start:id===start,search};
  });
}
function CherryReviewDesk({health,close,initial,apply}){
  const h=import_react.createElement;
  const [flags]=usePreference('chat.retry.local_health_v2'),[notes]=usePreference('chat.retry.local_auth_notes_v1'),[marks]=usePreference('chat.retry.local_start_marks_v1');
  const [query,search]=import_react.useState(''),[group,filter]=import_react.useState('全部'),[page,go]=import_react.useState(0);
  const [picked,choose]=import_react.useState(()=>new Set(initial??[])),[amount,edit]=import_react.useState('20'),[review,setReview]=import_react.useState(false);
  const anchor=import_react.useRef(null),drag=import_react.useRef(null),box=import_react.useRef(null);
  const rows=import_react.useMemo(()=>cherryReviewRows(health,flags,notes,marks),[health.providerId,health.apiKeyEntries,health.singleModelResult,health.completedModelStatuses,flags,notes,marks]);
  const selected=rows.filter(x=>picked.has(x.id)),count=selected.length;
  const eligible=selected.filter(x=>x.enabled);
  const match=(x,f)=>f==='全部'||(f==='401'?x.auth:f==='429'?x.limited:f==='已停用'?!x.enabled:f==='无记录'?x.result==='无记录':false);
  const found=import_react.useMemo(()=>rows.filter(x=>cherryReviewQuery(x,query)),[rows,query]);
  const list=review?selected:found.filter(x=>match(x,group));
  const size=24,pages=Math.max(1,Math.ceil(list.length/size)),at=Math.min(page,pages-1),first=at*size;
  const amountOk=/^\d{1,5}$/.test(amount)&&Number(amount)>0&&Number(amount)<=list.length;
  function reset(){go(0);anchor.current=null;drag.current=null;if(box.current)box.current.scrollTop=0}
  function scope(next){filter(next);reset()}
  function selectRange(a,b,on=true){choose(cherryReviewRange(picked,list,a,b,on));anchor.current=null}
  function begin(e,index){
    if(e.button!==0||e.isPrimary===false||review||e.pointerType==='touch')return;
    e.preventDefault();e.currentTarget.focus({preventScroll:true});
    const start=e.shiftKey&&anchor.current!=null?anchor.current:index, on=!picked.has(list[index].id);
    drag.current={id:e.pointerId,base:picked,start,last:index,on,list};
    if(!e.shiftKey||anchor.current==null)anchor.current=index;
    e.currentTarget.setPointerCapture?.(e.pointerId);choose(cherryReviewRange(picked,list,start,index,on));
  }
  function move(e){
    const d=drag.current;if(!d||d.id!==e.pointerId||!(e.buttons&1)||review)return;
    const hit=e.currentTarget.ownerDocument.elementFromPoint(e.clientX,e.clientY)?.closest('[data-review-row]');
    if(!hit||!box.current?.contains(hit))return;
    const i=Number(hit.getAttribute('data-review-row'));
    if(!d.list[i]||d.list[i].id!==list[i]?.id||i===d.last)return;
    d.last=i;choose(cherryReviewRange(d.base,d.list,d.start,i,d.on));
  }
  function end(){drag.current=null}
  function toggle(e,i){
    if(e.detail!==0&&(e.pointerType??e.nativeEvent?.pointerType)!=='touch')return;
    const start=e.shiftKey&&anchor.current!=null?anchor.current:i;
    choose(cherryReviewRange(picked,list,start,i,!picked.has(list[i].id)));anchor.current=i;
  }
  const bar={display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',minWidth:0};
  const chip=(name,action,disabled=false,active=false)=>h('button',{key:name,type:'button',disabled,onClick:action,className:'rounded-md border border-border hover:bg-accent disabled:opacity-40',style:{height:29,fontSize:12,paddingInline:9,fontWeight:active?600:450,color:active?'var(--foreground)':'var(--muted-foreground)',background:active?'var(--accent)':undefined,cursor:disabled?'default':'pointer'}},name);
  const title=review?'已选记录':'选择要查看的密钥';
  const mark=rows.find(x=>x.start);
  const warning=selected.filter(x=>x.limited).length;
  return h('section',{'aria-label':'自选预检',style:{display:'grid',gap:10,minWidth:0,fontSize:12,lineHeight:'18px',fontVariantNumeric:'tabular-nums'}},
    h('div',{style:{...bar,justifyContent:'space-between'}},h('strong',{style:{fontSize:14}},title),h('span',{className:'text-muted-foreground'},'仅查看本地记录 · 不发请求')),
    !review?h('div',{style:{display:'grid',gap:8}},
      h('div',{style:{...bar,position:'relative'}},h(Search,{size:15,className:'text-muted-foreground',style:{position:'absolute',left:10,pointerEvents:'none'}}),
        h('input',{type:'search',value:query,autoComplete:'off',spellCheck:false,maxLength:140,'aria-label':'搜索自选清单',placeholder:'备注、后四位、#150-180、@池位',className:'rounded-lg border border-border bg-background',style:{height:36,padding:'0 9px 0 32px',flex:'1 1 190px',minWidth:0},onChange:e=>{search(e.target.value);reset()},onKeyDown:e=>{if(e.key==='Escape'&&query){e.preventDefault();e.stopPropagation();search('');reset()}}}),
        chip('重置筛选',()=>{search('');scope('全部')},!query&&group==='全部')),
      h('div',{style:bar},['全部','401','429','已停用','无记录'].map(f=>chip(f+' '+found.filter(x=>match(x,f)).length,()=>scope(f),false,f===group)),mark?chip('起点 #'+mark.number,()=>{scope('全部');search('#'+mark.number)}):null),
      h('div',{style:{...bar,background:'var(--muted)',borderRadius:10,padding:7}},
        chip('选本页',()=>selectRange(first,first+size-1),!list.length),chip('全选匹配项',()=>selectRange(0,list.length-1),!list.length),
        h('div',{style:{...bar,marginLeft:'auto'}},h('input',{type:'number',min:1,max:list.length,step:1,'aria-label':'前几项',value:amount,onChange:e=>edit(e.target.value),className:'rounded-md border border-border bg-background',style:{width:63,height:29,paddingInline:7}}),chip('选前 N 项',()=>{choose(cherryReviewRange(new Set(),list,0,Number(amount)-1,true));anchor.current=null},!amountOk))),
      h('div',{className:'text-muted-foreground',style:{fontSize:11}},'拖动连选或 Shift 选区间。翻页保留选择，选前 N 项会替换清单。')):
      h('div',{className:'rounded-lg bg-muted/50',style:{padding:10,fontSize:12}},'共 '+count+' 项 · 含 401 的记录 '+selected.filter(x=>x.auth).length+' 项 · 429 '+warning+' 项 · 无记录 '+selected.filter(x=>x.result==='无记录').length+' 项。',warning?' 429 只能说明请求受限，无法据此判断密钥是否有效。':''),
    h('div',{style:{...bar,justifyContent:'space-between'}},h('span',{className:'text-muted-foreground'},(review?'已选':'匹配')+' '+list.length+' / '+rows.length),
      pages>1?h('div',{style:bar},chip('上一页',()=>{go(at-1);if(box.current)box.current.scrollTop=0},at===0),h('span',null,(at+1)+' / '+pages),chip('下一页',()=>{go(at+1);if(box.current)box.current.scrollTop=0},at+1>=pages)):null),
    h('div',{ref:box,role:'group','aria-label':'本地清单',className:'rounded-xl border border-border',style:{maxHeight:'min(38vh,320px)',overflowY:'auto',overscrollBehavior:'contain',userSelect:'none'}},
      !list.length?h('div',{className:'text-muted-foreground',style:{padding:'24px 10px',textAlign:'center'}},review?'没有已选记录':'没有匹配项，请更换关键词或重置筛选。'):null,
      list.slice(first,first+size).map((r,offset)=>{
        const i=first+offset,on=picked.has(r.id);
        const props={type:'button',role:'checkbox','aria-checked':on,'aria-label':'选择 #'+r.number,'data-review-row':i,onPointerDown:e=>begin(e,i),onPointerMove:move,onPointerUp:end,onPointerCancel:end,onLostPointerCapture:end,onClick:e=>toggle(e,i)};
        return h(review?'div':'button',{key:r.id,...(review?{}:props),className:'hover:bg-accent/50',style:{display:'flex',alignItems:'center',gap:9,width:'100%',minHeight:48,padding:'8px 11px',borderTop:offset?'1px solid var(--border)':'none',textAlign:'left',cursor:review?'default':'pointer',background:on&&!review?'color-mix(in srgb,var(--primary) 9%,transparent)':undefined}},
          !review?h('span',{'aria-hidden':true,style:{display:'grid',placeItems:'center',width:16,height:16,flexShrink:0,border:'1px solid '+(on?'var(--primary)':'var(--border)'),background:on?'var(--primary)':'var(--background)',borderRadius:5,color:'var(--primary-foreground)'}},on?h(Check,{size:12}):null):null,
          h('span',{style:{width:43,flexShrink:0,fontWeight:600}},'#'+r.number),
          h('span',{style:{flex:1,minWidth:0}},h('span',{className:'block truncate',style:{display:'block',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}},r.label||'未命名'),h('span',{className:'text-muted-foreground',style:{fontSize:11}},r.mask,' · ',r.enabled?'@'+r.rank:'已停用')),
          h('span',{className:'rounded-md bg-muted/50',style:{padding:'2px 6px',fontSize:11,color:r.limited?'var(--warning-subtle-foreground)':r.auth?'var(--destructive)':'var(--muted-foreground)'}},r.labelText));
      })),
    h('div',{style:{...bar,justifyContent:'space-between',borderTop:'1px solid var(--border)',paddingTop:10}},h('span',{'aria-live':'polite',style:{fontWeight:600}},'已选 '+count+' 项'),
      h('div',{style:bar},review?chip('返回选择',()=>{setReview(false);reset()}):chip('清空选择',()=>{choose(new Set());anchor.current=null},!count),
        review?chip('关闭',close):chip('查看所选记录',()=>{setReview(true);reset()},!count),
        h(Button,{type:'button',size:'sm',disabled:!eligible.length||health.isModelChecking,onClick:()=>apply(eligible.map(r=>r.id)),title:'只缩小单项检查的下拉列表，需手动选择一把检查'},'用于单项检查 ('+eligible.length+')'))));
}
module.exports={cherryReviewQuery,cherryReviewRange,cherryReviewRows,CherryReviewDesk};
