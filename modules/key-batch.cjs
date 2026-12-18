'use strict';
// No automatic clipboard read. Never keep draft secrets in preferences, query strings,
// display props or reports. The renderer and the local service validate independently.
function cherryKeyToken(value){
  return typeof value==='string'&&value.length>=8&&value.length<=4096&&
    /^[a-zA-Z0-9._~+\/-]+={0,3}$/.test(value)&&!/^[-.]+$|^https?:|^(?:api[-_]?key|password|undefined|null|redacted|your[-_]?(?:api[-_]?)?key)$/i.test(value);
}
function cherryImportPlan(input,existing){
  if(typeof input!=='string'||input.length>1048576)return {error:'内容过大，每次最多 1 MB'};
  const known=new Set(existing.map(item=>item.key.trim())),seen=new Set(),keys=[];
  let duplicate=0,present=0,invalid=0,count=0;const lines=[];
  for(const [index,raw] of input.split(/\r\n?|\n/).entries()){
    const token=raw.trim();if(!token)continue;
    if(++count>1000)return {error:'每批最多 1,000 把，请分批导入'};
    if(!cherryKeyToken(token)){invalid++;if(lines.length<5)lines.push(index+1);continue}
    if(seen.has(token)){duplicate++;continue}
    seen.add(token);
    if(known.has(token)){present++;continue}
    keys.push(token);
  }
  return {keys,summary:{add:keys.length,present,duplicate,invalid,lines,count}};
}
// A single transaction appends to the CURRENT list. No renderer snapshot may
// replace a list, restore a deleted key, change flags or erase an existing label.
function cherryAppendKeys(providerId,keys,enable){
  assertManagedCherryProviderMutationAllowed(providerId,'append API keys');
  if(!Array.isArray(keys)||!keys.length||keys.length>1000||!keys.every(cherryKeyToken)||keys.join('\n').length>1048576||typeof enable!=='boolean')throw Error('导入内容格式有误');
  return require_Application.application.get('DbService').getDb().transaction(tx=>{
    const table=require_message.userProviderTable;
    const [row]=tx.select().from(table).where(require_message.eq(table.providerId,providerId)).limit(1).all();
    assertProviderAvailable(row,providerId);
    if(row.authConfig?.type&&row.authConfig.type!=='api-key')throw Error('当前服务商不支持密钥导入');
    const entries=row.apiKeys??[],known=new Set(entries.map(x=>x.key.trim())),added=[];
    for(const key of keys){
      if(known.has(key))continue;
      known.add(key);added.push({id:require_v4.v4(),key,isEnabled:enable});
    }
    if(added.length){
      const [updated]=tx.update(table).set({apiKeys:entries.concat(added)}).where(require_message.eq(table.providerId,providerId)).returning().all();
      if(!updated)throw Error('密钥列表未保存');
    }
    return {added:added.length,skipped:keys.length-added.length};
  });
}
// Synchronous guard immediately before the stock service transaction. No IPC
// or await between authorization, validation and the guarded mutation.
function cherryCanChange(providerId,keyId,check){
  if(typeof check!=='string'||!check||check.length>512)return false;
  const prefs=require_Application.application.get('PreferenceService');
  const flags=prefs.get('chat.retry.local_health_v2');
  if(!Array.isArray(flags))return false;
  const matches=flags.filter(x=>x?.p===providerId&&x.k===keyId);
  if(matches.length!==1)return false;
  const flag=matches[0];
  if(!['balance','blocked','invalid'].includes(flag.reason)||!Number.isFinite(flag.at)||
     (flag.historical!==false&&flag.historical!==undefined)||flag.reenabledAt||flag.recoveredAt)return false;
  const rows=require_ModelService.providerService.getApiKeys(providerId).filter(x=>x.id===keyId);
  if(rows.length!==1||typeof rows[0].isEnabled!=='boolean')return false;
  return JSON.stringify([flag.at,flag.reason,flag.status,rows[0].isEnabled])===check;
}
function cherryDropHistory(rows,p,drop){
  if(!Array.isArray(rows)||typeof p!=='string'||!p||!Array.isArray(drop)||drop.some(x=>typeof x!=='string'))throw Error('历史记录格式有误');
  const matches=new Set(drop),counts=new Map();
  for(const row of rows)if(row?.p===p)counts.set(row.k,(counts.get(row.k)??0)+1);
  return rows.filter(row=>!(row?.p===p&&row.historical===true&&counts.get(row.k)===1&&matches.has(JSON.stringify(row))));
}
function changeKeyService(code,once){
  const anchor='var ProviderService = class {';
  const helpers=[cherryKeyToken,cherryAppendKeys,...Object.values(require('./key-issues.cjs')),...Object.values(require('./key-route.cjs'))];
  const methods=[
    'cherryAppendKeys(providerId,keys,enable){const result=cherryAppendKeys(providerId,keys,enable);if(result.added)this.cherryHealth?.changed(providerId);return result}',
    'cherryReviewIssues(providerId,action){return cherryReviewIssues(this,providerId,action)}',
    'cherryManageIssues(providerId,payload){return cherryManageIssues(this,providerId,payload)}',
    'cherryStartCheck(providerId,id,ordinal){return cherryStartCandidate(this,providerId,id,ordinal)}',
    'cherryStart(providerId,plan){return cherryStartRotation(this,providerId,plan)}'
  ];
  return once(code,anchor,helpers.map(fn=>fn.toString()).join('\n')+'\n'+anchor+'\n\t'+methods.join('\n\t'));
}
function changeKeyHandlers(code,once){
  const anchor='var AddProviderApiKeySchema = zod.strictObject({';
  code=once(code,anchor,cherryDropHistory.toString()+'\n'+cherryCanChange.toString()+'\n'+anchor);
  const ipc='this.assertTrustedSender(event, require_LoggerService.IpcChannel.Preference_Set);';
  code=once(code,ipc,ipc+`\nif(key==='chat.retry.local_health_v2'&&value?.cherryHistory==='clear'){
    const before=this.get(key),next=cherryDropHistory(before,value.providerId,value.drop);
    if(next.length!==before.length)await this.set(key,next);
    return before.length-next.length;
  }`);
  const get='const parsed = ListProviderApiKeysQuerySchema.parse(query ?? {});';
  code=once(code,get,`if(query?.cherryStartId!==undefined && Object.keys(query).length===2)return require_ModelService.providerService.cherryStartCheck(params.providerId,query.cherryStartId,query.ordinal);
if(query?.cherryReview!==undefined && Object.keys(query).length===1)return require_ModelService.providerService.cherryReviewIssues(params.providerId,query.cherryReview);\n`+get);
  const put='const parsed = ReplaceProviderApiKeysSchema.parse(body);';
  code=once(code,put,`if(body?.cherryStart!==undefined && Object.keys(body).length===1)return require_ModelService.providerService.cherryStart(params.providerId,body.cherryStart);
if(body?.cherryManage!==undefined && Object.keys(body).length===1)return require_ModelService.providerService.cherryManageIssues(params.providerId,body.cherryManage);\n`+put);
  const post='const parsed = AddProviderApiKeySchema.parse(body);';
  code=once(code,post,`if(body?.cherryAppendKeys!==undefined)return require_ModelService.providerService.cherryAppendKeys(params.providerId,body.cherryAppendKeys,body.enable);\n`+post);
  const a=code.indexOf('"/providers/:providerId/api-keys/:keyId": {'),b=code.indexOf('"/providers/:id/order":',a);
  if(a<0||b<=a||b-a>800)throw Error('密钥操作路由不匹配');
  const original=code.slice(a,b),guard='if(query?.cherryCheck!==undefined&&!cherryCanChange(params.providerId,params.keyId,query.cherryCheck))return {cherrySkipped:true};';
  const next=original.replace('({ params, body }) => {','({ params, body, query }) => {\n'+guard).replace('({ params }) => {','({ params, query }) => {\n'+guard);
  if(next.split(guard).length!==3)throw Error('密钥操作校验不匹配');
  return once(code,original,next);
}
function changeKeyMutations(code,once){
  const add='addApiKey: (0, import_react.useCallback)(async (key, label) => {';
  code=once(code,add,`cherryManageKeys: payload=>replaceApiKeysTrigger({params:{providerId},body:{cherryManage:payload}}),\n\t\tcherryImportKeys: (keys,enable)=>addApiKeyTrigger({params:{providerId},body:{cherryAppendKeys:keys,enable}}),\n\t\t`+add);
  const del='deleteApiKey: (0, import_react.useCallback)(async (keyId) => {';
  const pat='updateApiKey: (0, import_react.useCallback)(async (keyId, updates) => {';
  for(const [anchor,name] of [[del,'deleteApiKeyTrigger'],[pat,'updateApiKeyTrigger']]){
    code=once(code,anchor,anchor.replace(') => {',', cherryCheck) => {'));
    code=once(code,'await '+name+'({','return await '+name+'({...(cherryCheck===undefined?{}:{query:{cherryCheck}}),');
  }
  return code;
}
// Paste and file reads are strictly local. Only counts and invalid line numbers
// enter React state, not key material. Requests never replace the entire list.
function CherryImportKeys({providerId,entries,submit,persist,close,busy,complete}){
  const {createElement:h,useRef,useState,useLayoutEffect}=import_react;
  const source=useRef(null),batch=useRef(null),epoch=useRef(0),saving=useRef(false);
  const [summary,show]=useState(null),[enable,toggle]=useState(true),[loading,load]=useState(false);
  const wipe=()=>{epoch.current++;batch.current=null;if(source.current)source.current.value=''};
  useLayoutEffect(()=>()=>wipe(),[providerId]);
  const disable=busy||loading;
  const read=value=>{
    if(saving.current)return;
    epoch.current++;load(false);batch.current=null;
    const parsed=cherryImportPlan(value,entries);
    if(parsed.error){show({error:parsed.error});return}
    if(parsed.keys.length)batch.current=parsed.keys;
    show(parsed.summary);
  };
  async function fileChanged(event){
    const el=event.currentTarget,file=el.files?.[0];el.value='';
    if(!file||busy||saving.current)return;
    wipe();const revision=epoch.current;
    if(file.size>1048576||!file.name.toLowerCase().endsWith('.txt')){show({error:'请选择 1 MB 以内的 UTF-8 TXT 文件'});return}
    show(null);load(true);
    try{
      const value=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      if(epoch.current!==revision)return;
      if(source.current)source.current.value=value;
      read(value);
    }catch{if(epoch.current===revision){load(false);show({error:'无法读取文件，请使用 UTF-8 文本'})}}
  }
  async function confirm(){
    if(disable||saving.current||!batch.current||!summary?.add)return;
    const keys=batch.current,revision=epoch.current;
    saving.current=true;
    try{await persist(async()=>{
      if(revision!==epoch.current||batch.current!==keys)return;
      try{
        const result=await submit(keys,enable);
        if(revision!==epoch.current)return;
        if(!Number.isInteger(result?.added)||!Number.isInteger(result.skipped)||result.added<0||result.skipped<0||result.added+result.skipped!==keys.length)throw Error();
        const skipped=summary.duplicate+summary.present+result.skipped;
        wipe();complete('已新增 '+result.added+' 把（'+(enable?'启用':'停用')+'） · 重复跳过 '+skipped+' · 格式异常 '+summary.invalid);
      }catch{if(revision===epoch.current){wipe();show({error:'未能确认保存结果，请刷新后重新导入，已有密钥会跳过'})}}
    })}finally{saving.current=false}
  }
  const row={display:'flex',gap:8,alignItems:'center',justifyContent:'space-between',flexWrap:'wrap'};
  return h('section',{'aria-label':'批量导入 API 密钥',className:'rounded-lg border border-border',style:{display:'grid',gap:10,padding:12,fontSize:12,lineHeight:'18px'}},
    h('div',{style:row},h('strong',null,'导入到当前服务商'),h('label',{className:'cursor-pointer text-primary',style:{position:'relative'}},'选择 TXT 文件',h('input',{type:'file',accept:'.txt,text/plain',disabled:disable,'aria-label':'选择 TXT 文件',onChange:fileChanged,style:{position:'absolute',inset:0,width:'100%',opacity:0,cursor:'pointer'}}))),
    h('div',{className:'text-muted-foreground'},'每行一把，只填密钥。最多 1,000 把，UTF-8，1 MB。只追加，不替换、不联网验证。'),
    h('textarea',{ref:source,rows:5,'aria-label':'批量粘贴密钥',placeholder:'粘贴多行密钥，内容自动遮挡',autoComplete:'off',autoCorrect:'off',spellCheck:false,disabled:disable,
      className:'w-full rounded-md border border-border bg-background font-mono',style:{WebkitTextSecurity:'disc',resize:'vertical',minHeight:76,maxHeight:180,padding:9,overflowWrap:'anywhere'},onChange:e=>read(e.currentTarget.value)}),
    h('div',{role:'status'},loading?'读取中…':summary?.error||(!summary?.count?'等待输入':('可新增 '+summary.add+' · 已有 '+summary.present+' · 批内重复 '+summary.duplicate+' · 无效 '+summary.invalid))),
    summary?.invalid?h('div',{className:'text-destructive'},'将跳过第 '+summary.lines.join('、')+(summary.invalid>5?' 等':'')+' 行，请检查格式。'):null,
    h('div',{style:row},h('label',{style:{...row,gap:6}},h('input',{type:'checkbox',checked:enable,disabled:disable,onChange:e=>toggle(e.currentTarget.checked)}),'新增后启用'),
      h('div',{style:row},h(Button,{type:'button',size:'sm',variant:'outline',disabled:busy,onClick:()=>{if(!saving.current){wipe();close()}}},'取消'),
        h(Button,{type:'button',size:'sm',disabled:disable||!summary?.add,onClick:confirm},'确认导入 '+(summary?.add||0)+' 把'))));
}
module.exports={cherryImportPlan,cherryKeyToken,CherryImportKeys,changeKeyService,changeKeyHandlers,changeKeyMutations,cherryDropHistory,cherryAppendKeys,cherryCanChange};
// Add only the import form and its local parser. The full drawer is shared
// between the renderer build and the component tests.
function changeBatchView(code,once){
  const anchor='function keyOverview(p,items,rows){';
  return once(code,anchor,[cherryKeyToken,cherryImportPlan,CherryImportKeys].map(fn=>fn.toString()).join('\n')+'\n'+anchor);
}
module.exports.changeBatchView=changeBatchView;
