'use strict';
function cherryKeySearchIndex(state,providerId,marks,notes){
  const byId=new Map(),pool=new Map(state.rotation.map((id,i)=>[id,i+1]));
  const start=Array.isArray(marks)?marks.find(r=>r?.p===providerId):null;
  const last=state.ordinals.has(start?.k)?start.k:null;
  const auth=new Map(),records=[];
  if(Array.isArray(notes))for(const n of notes)if(n?.p===providerId&&n.status===401&&state.ordinals.has(n.k))auth.set(n.k,n);
  for(const k of state.items){
    const flag=state.flags.get(k.id),history=flag?.historical===true,issue=!!flag&&!history;
    const note=auth.get(k.id),current=issue?flag:note??flag;
    const ordinal=state.ordinals.get(k.id),rank=pool.get(k.id);
    const why=({inactive:'未激活 未启用 停用',suspended:'暂停 停用',banned:'封禁',invalid:'无效 失效',balance:'余额 配额 不足',blocked:'禁用 被拒绝 封禁',auth:'认证 待核实'})[current?.reason]||'';
    const detail=[why,current?.status?'http '+current.status:'',current?.code||'',current?.source==='check'?'测活':'',issue?'异常':history?'历史':'',k.isEnabled?'启用':'停用',note?'待核实':'',last===k.id?'上次起点':''].join(' ').toLowerCase();
    const mask=maskStoredApiKey(k.key).toLowerCase();
    const row={ordinal,rank,flag,note,detail,history,issue,label:String(k.label??'').normalize('NFKC').toLowerCase(),mask:mask==='••••••••'?'':mask};
    byId.set(k.id,row);
    if(current?.status===401&&(!history||note))records.push(k.id);
  }
  return {byId,last,pool,auth,records};
}
function cherryKeyMatches(row,word){
  if(!row)return false;
  if(/^#\d+$/.test(word))return row.ordinal===Number(word.slice(1));
  if(/^@\d+$/.test(word))return row.rank===Number(word.slice(1));
  if(/^\d+$/.test(word)&&!word.startsWith('0')&&row.ordinal===Number(word))return true;
  if(/^\d{3}$/.test(word)&&row.detail.includes('http '+word))return true;
  if(/^[*•]+[a-z0-9_-]{1,4}$/i.test(word))return !!row.mask&&row.mask.endsWith(word.replace(/^[*•]+/,''));
  if(row.label.includes(word)||row.mask&& (row.mask===word||row.mask.slice(-4).includes(word)))return true;
  return !/^\d+$/.test(word)&&row.detail.includes(word);
}
function CherryKeyEvidence({flag,note,rank,ordinal}){
  const h=import_react.createElement;
  const current=flag&&!flag.historical?flag:note??flag;
  if(!current)return null;
  const code=/^(?:(?:USER|ACCOUNT)_(?:INACTIVE|SUSPENDED|BANNED|DISABLED|DEACTIVATED))$/.test(current.code||'')?current.code:'';
  const why=({inactive:'账户未激活或已停用，不能据此判断永久封禁。',suspended:'服务商明确表示该用户已暂停。',banned:'服务商明确表示该用户已被封禁。',blocked:'服务商拒绝使用该密钥。',balance:'服务商报告余额或配额不足。',invalid:note===current?'检测到凭证无效提示，尚未达到自动停用条件。':'已达到密钥失效判定条件。',auth:'认证未通过，具体原因待核实。没有据此停用。'})[current.reason]||'暂无更详细的信息。';
  const decision=({mark:'关闭了自动停用，已记录',paused:'当时已自动停用',failed:'停用未成功，请核对'})[current.action];
  const date=Number.isFinite(current.at)?new Date(current.at).toLocaleString('zh-CN',{hour12:false}):'';
  const source=current.source==='check'?'手动测活':current.source==='request'?'模型调用':'历史记录';
  const heading=[current.status?'HTTP '+current.status:'',code].filter(Boolean).join(' · ');
  return h('details',{className:'text-xs text-muted-foreground',style:{flex:'1 0 100%',minWidth:0,fontSize:11,lineHeight:'17px'}},
    h('summary',{className:'cursor-pointer hover:text-foreground',style:{cursor:'pointer',overflowWrap:'anywhere',color:current===note?'var(--warning-subtle-foreground, #a16207)':undefined}},(current===note?'待核实 · ':'详情 · ')+heading),
    h('div',{className:'rounded-md bg-muted/50',style:{display:'grid',gap:3,padding:'7px 9px',marginTop:4}},
      h('strong',{className:'text-foreground'},why),
      current.detail==='not-active'?h('span',null,'User account is not active'):null,
      h('span',null,source+' · '+date),
      h('span',null,'列表 #'+ordinal+(rank?' · 当前启用池 @'+rank:' · 不在启用池')+(decision?' · '+decision:''))));
}
module.exports={cherryKeySearchIndex,cherryKeyMatches,CherryKeyEvidence};
