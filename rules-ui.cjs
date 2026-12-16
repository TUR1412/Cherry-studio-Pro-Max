'use strict';

// Serialized into the settings module, with Cherry's React and preference hooks in scope.
function CherryRules({language}) {
  const {createElement:h,useState,useRef,useId}=import_react;
  const [stored,write]=usePreference('chat.retry.local_text_rules_v3');
  const [codes]=usePreference('chat.retry.local_codes_v1');
  const [open,setOpen]=useState(false);
  const {providers,isLoading,error}=useProviders(undefined,{enabled:open});
  const [draft,setDraft]=useState(null);
  const [sample,setSample]=useState(null);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const id=useId();
  const list=Array.isArray(stored)?stored:[];
  const rows=list.filter(r=>r&&typeof r.p==='string'&&typeof r.s==='string'&&typeof r.q==='string'&&['stop','retry'].includes(r.a));
  const names=new Map();
  for(const item of providers||[]) {
    if(typeof item?.id==='string'&&item.id)names.set(item.id,typeof item.name==='string'&&item.name?item.name:item.id);
  }
  const name=p=>p?(names.get(p)||'服务商不可用'):'全部服务商';
  const action=a=>a==='stop'?'停止重试':'等待重试';
  const wrap={display:'flex',alignItems:'center',flexWrap:'wrap',gap:8,minWidth:0};
  const minor={fontSize:12,lineHeight:'18px'};
  const muted='text-muted-foreground';
  const button=(caption,run,props={})=>h(Button,{type:'button',size:'sm',variant:'outline',disabled:busy,onClick:run,style:{fontSize:12,height:28},...props},caption);
  function privateText(text){
    return /(?:\b(?:sk[-_]|ak[-_]|rk[-_]|AIza|ghp_|xox[abprs]-)[A-Za-z0-9_.-]{6,}|bearer\s+\S+|(?:api[-_ ]?key|access[-_ ]?token|authorization|secret|密钥)\s*["']?\s*[:=]\s*["']?[^\s"']{4,}|[A-Za-z0-9+/]{32,}|(?=[A-Za-z0-9_-]{28,})(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{28,})/i.test(text);
  }
  function edit(index){
    const item=rows[index];
    setDraft({index,p:item?.p||'',s:item?.s==='*'?'':item?.s||'',q:item?.q||'',a:item?.a||'retry',enabled:item?.enabled!==false,snapshot:JSON.stringify(stored)});
    setSample(null);setMessage('');
  }
  async function commit(next){
    if(lock.current)return;
    if(rows.length!==list.length||!Array.isArray(stored))return setMessage('已有规则格式异常，未覆盖原设置。');
    if(next.length>60)return setMessage('最多保存 60 条自定义规则。');
    if(next.some(r=>privateText(r.q)))return setMessage('关键词疑似含有密钥，未保存。请仅填写报错短语。');
    lock.current=true;setBusy(true);
    try{await write(next);setDraft(null);setMessage('')}
    catch{setMessage('保存失败，请重试。')}
    finally{lock.current=false;setBusy(false)}
  }
  function save(){
    const {index,p,a,enabled}=draft;
    const s=draft.s.trim().toLowerCase()||'*',q=draft.q.trim();
    if(draft.snapshot!==JSON.stringify(stored))return setMessage('规则已在其他窗口更改，请取消后重试。');
    if(p&&!names.has(p))return setMessage('请重新选择服务商。');
    if(!/^(?:\*|5xx|[45]\d\d)$/.test(s))return setMessage('状态码请填 400–599、5xx 或 *，也可以留空。');
    if(q.length<2||q.length>96)return setMessage('请输入 2–96 个字符的报错关键词。');
    if(rows.some((r,i)=>i!==index&&r.p===p&&r.s===s&&r.q.toLowerCase()===q.toLowerCase()))return setMessage('已有相同条件，请编辑原规则。');
    const next=rows.slice();next[index<0?rows.length:index]={p,s,q,a,enabled};
    void commit(next);
  }
  function select(label,value,onChange,items,style){
    return h('select',{'aria-label':label,value,disabled:busy,onChange:e=>onChange(e.target.value),className:'rounded-lg border border-input bg-background text-foreground',style:{minWidth:0,height:32,fontSize:12,padding:'0 8px',colorScheme:'light dark',...style}},items.map(([k,v])=>h('option',{key:k,value:k},v)));
  }
  function toggleTest(){
    setSample(sample?null:{p:'',s:'500',q:'Upstream HTTP/2 stream failed'});setDraft(null);setMessage('');
  }
  function form(){
    const model=sample||draft;
    if(!model)return null;
    const set=(k,value)=>{(sample?setSample:setDraft)({...model,[k]:value});setMessage('')};
    const providersList=[['',sample?'仅全局规则':'全部服务商'],...names];
    if(model.p&&!names.has(model.p))providersList.push([model.p,'服务商不可用']);
    const code=model.s.trim(),text=model.q.trim();
    let result='';
    if(sample){
      if(!/^[45]\d\d$/.test(code)||!text)result='请填入实际状态码和错误文字。';
      else if(privateText(text))result='检测到疑似密钥，请先脱敏。';
      else result=cherryRulePreview(rows,sample.p,Number(code),text,codes);
    }
    return h('div',{style:{display:'grid',gap:8}},
      h('div',{style:wrap},
        select('服务商',model.p,v=>set('p',v),providersList,{flex:'1 1 132px'}),
        h(Input,{'aria-label':'HTTP 状态码',placeholder:sample?'HTTP 500':'状态码或 *',maxLength:6,value:model.s,onChange:e=>set('s',e.target.value),disabled:busy,autoComplete:'off',style:{width:107,height:32,fontSize:12}}),
        !sample&&select('匹配后',model.a,v=>set('a',v),[['retry','等待重试'],['stop','停止重试']],{width:116})),
      h('div',{style:wrap},
        h(Input,{'aria-label':sample?'测试错误文字':'包含关键词',placeholder:sample?'粘贴脱敏后的报错文字':'包含关键词，例如 upstream busy',value:model.q,onChange:e=>set('q',e.target.value),autoComplete:'off',spellCheck:false,maxLength:sample?2048:96,disabled:busy,style:{minWidth:0,flex:'1 1 164px',height:32,fontSize:13},onKeyDown:e=>{if(!sample&&e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();save()}}}),
        !sample&&button('取消',()=>{setDraft(null);setMessage('')},{variant:'ghost'}),
        !sample&&button('保存',save,{variant:'default'})),
      sample?h('div',{role:'status',style:minor},result):null,
      h('div',{className:muted,style:minor},sample?'仅测试已保存的规则。测试文字不保存，不发送请求。':'状态码可填 400–599、5xx 或留空。只填报错短语，不要填密钥。'));
  }
  function entry(r,i){
    const blocked=busy||!!draft;
    const title=name(r.p)+' · '+r.s+' · '+action(r.a);
    return h('div',{key:i,style:{...wrap,padding:'6px 0'}},
      h(Switch,{size:'xs','aria-label':'启用规则 '+(i+1),checked:r.enabled!==false,disabled:blocked,onCheckedChange:v=>void commit(rows.map((row,n)=>i===n?{...row,enabled:v}:row))}),
      h('div',{style:{minWidth:0,flex:'1 1 112px'}},
        h('div',{className:muted+' truncate',title,style:minor},title),
        h('div',{className:'truncate',title:r.q,style:{fontSize:13}},r.q)),
      button('编辑',()=>edit(i),{variant:'ghost',disabled:blocked,'aria-label':'编辑规则 '+(i+1)}),
      button('删除',()=>void commit(rows.filter((_,n)=>n!==i)),{variant:'ghost',disabled:blocked,'aria-label':'删除规则 '+(i+1)}));
  }
  return h(import_react.Fragment,null,
    h(SettingRow,null,h(SettingRowTitle,null,'报错文字规则',h(HelpTooltip,{content:'按服务商、HTTP 状态码和错误文字匹配，忽略英文大小写。安全拦截和明确的认证故障优先，多个规则命中时优先停止。'})),
      button('自定义 '+rows.length+' 条 · '+(open?'收起':'展开'),()=>{setOpen(!open);setSample(null);setMessage('')},{'aria-expanded':open,'aria-controls':id})),
    open&&h('div',{id,style:{display:'grid',gap:10,padding:'10px 0 4px',minWidth:0}},
      h('div',{style:{...wrap,justifyContent:'space-between'}},
        h('span',{style:minor,className:muted},'安全与认证故障优先，停止规则优先于重试。'),
        h('div',{style:wrap},button(sample?'结束测试':'本地测试',toggleTest,{disabled:busy||!!draft}),button('添加规则',()=>edit(-1),{disabled:busy||!!draft||rows.length>=60}))),
      (isLoading||error)&&h('div',{style:minor,className:muted},error?'服务商加载失败，仍可设置全局规则。':'正在读取服务商…'),
      form(),message&&h('div',{role:'alert',className:'text-destructive',style:minor},message),
      rows.length>0&&h('div',{style:{maxHeight:214,overflowY:'auto'}},rows.map(entry)),
      h('details',{className:muted,style:minor},h('summary',{style:{cursor:'pointer'}},'内置规则示例 · 只读'),
        h('div',{style:{paddingTop:6,lineHeight:'21px',overflowWrap:'anywhere'}},
          h('div',null,'500 · Upstream HTTP/2 stream failed → 等待重试'),
          h('div',null,'429 · 临时限流 → 等待后轮询'),
          h('div',null,'404 · model_not_found → 等待重试'),
          h('div',null,'401 · 明确密钥无效 → 1 小时内独立失败 3 次后标记'),
          h('div',null,'403 · 未指明密钥的余额不足 → 停止，保留密钥状态'),
          h('div',null,'上游安全拦截 → 停止重试')))));
}
module.exports={CherryRules};
