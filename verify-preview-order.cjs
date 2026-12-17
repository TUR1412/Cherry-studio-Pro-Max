'use strict';
// node verify-preview-order.cjs [official Windows x64 2.2.8 ASAR copy]
// Read only. Execute just the relevant pinned JS fragments with synthetic data.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {stockFile,unpack,sha,once}=require('./modules/archive.cjs');
const {changeStatusBlock}=require('./modules/settings.cjs');
const {changePreviewOrder}=require('./modules/preview-order.cjs');
const copy=fs.readFileSync(stockFile(process.argv[2]));
assert.equal(sha(copy),'743976864fbfd5abe28196dbcd7670aed1f8a7bbc38b25917c079bf245c7fe5a');
const {files,text}=unpack(copy);
function bundle(prefix){
  const paths=[...files.keys()].filter(p=>p.startsWith(prefix+'-')&&p.endsWith('.js'));
  assert.equal(paths.length,1,prefix);return text(paths[0]);
}
function section(s,start,end){
  const a=s.indexOf(start),b=s.indexOf(end,a+start.length);
  assert(a>=0 && b>a,`Missing section ${start} -> ${end}`);
  return s.slice(a,b)+'\n';
}
function run(bindings,source){
  return new Function(...Object.keys(bindings),'"use strict";\n'+source)(...Object.values(bindings));
}
function imported(code,name){
  const line=code.split('\n').find(s=>s.startsWith('import ')&&s.includes(' as '+name+','));
  return text('out/renderer/assets/'+line.match(/from "\.\/([\w-]+\.js)";/)[1]);
}
// Mirror build-rules: every once must see the complete result of the last edit.
// Works both before and after changeStatusBlock delegates to changePreviewOrder.
function patch(src){
  let work=src;
  const edits=[];
  function checked(input,from,to){
    assert(input===work,'edit used a partial or stale renderer');
    work=once(work,from,to);edits.push({from,to});return work;
  }
  let result=changeStatusBlock(src,checked);
  if(!result.includes('cherryRetryTail'))result=changePreviewOrder(result,checked);
  assert(result===work);
  const orderEdits=[];
  changePreviewOrder(src,(input,from,to)=>{orderEdits.push({from,to});return once(input,from,to)});
  assert.deepEqual(edits.slice(-orderEdits.length),orderEdits);
  assert(edits.reduce((s,e)=>s.split(e.from).join(e.to),src)===result);
  assert.throws(()=>changePreviewOrder(src+'\n'+orderEdits[0].from,once),/唯一/);
  assert.throws(()=>changePreviewOrder(result,once),/唯一/);
  return result;
}

// Real Chat SDK update-by-(type,id), and the native storage boundary.
const sdk=text('node_modules/ai/dist/index.js');
const ai=run({},section(sdk,'function isDataUIPart(part) {','var getToolOrDynamicToolName =')+
  'return {isDataUIPart,isToolUIPart,isFileUIPart,getToolName}');
const chatPut=new Function('state','dataChunk',section(sdk,'const existingUIPart = dataChunk.id','onData == null'));
const strip=run({},section(bundle('out/main/streamManager'),'function stripTransientStatusParts(','function finalizeInterruptedParts(')+'return stripTransientStatusParts');
const main=text('out/main/main.js');
let serial=0;
const ReplyLedger=run({ai,require_AgentSessionContextService:{newMessagePartId:()=>`slot:${++serial}`}},
  section(main,'function partFacts(part) {','// src/main/ai/agentSession/RootMessageProjection.ts')+'return ReplyLedger');
const projectAgent=run({},section(bundle('out/main/AgentSessionMessageService'),'function isAgentToolResult(part) {','function projectResult(part,')+'return projectAgentNonTextPart');
const retry=data=>({type:'data-retry',id:'retry',data});
const preview=content=>retry({state:'preview',text:content});
const pending=()=>retry({state:'retrying',modelId:'test',attempt:2,reason:'stream',cherry:{history:[{n:1}]}});
const settled=()=>retry({state:'settled'});
const md='## 新一轮\n\n| 列 | 值 |\n|---|---|\n| A | **B** |';
const body=(content,state='done')=>({type:'text',text:content,state});
const tool={type:'dynamic-tool',toolName:'search',toolCallId:'call-1',state:'output-available',output:'ok'};
const thought={type:'reasoning',text:'thinking',state:'done'};

// Use the renderer's own addressed slot update, tree, and projection cache keys.
function makeTransport(code){
  const s=imported(code,'messageProjectionService');
  const {ProjectionRowLayout,commitParts}=run({},
    section(s,'function updatedPartValue(before, patch) {','/** Both attach')+
    section(s,'function applyLiveParts(patches,','// node_modules/')+
    'return {ProjectionRowLayout,'+section(s,'commitParts(target, entry, revision, patches) {','\n\tconnect(target, entry) {')+'}');
  const row={id:'reply',addressed:true,layout:new ProjectionRowLayout([])};
  const entry={parts:new Map(),rows:new Map([[row.id,row]]),pendingRows:new Set(),subscriptions:new Map(),layoutObservers:new Set(),textListeners:new Set()};
  const service={partReferences:new WeakMap(),commitParts};
  const ledger=new ReplyLedger(row.id,{lastPos:0},new WeakSet());
  const commit=patch=>assert.equal(service.commitParts({},entry,1,[patch]),true);
  return {
    reader:{read:id=>entry.parts.get(id)?.value,row:id=>id===row.id?row.layout:undefined},
    add(part){
      const slot=ledger.allocateSlot({kind:'source',sourceId:'test'},part);
      commit({type:'part-add',part,partId:slot.partId,placement:{messageId:row.id,pos:slot.pos}});
      return slot.partId;
    },
    put(part){
      const change=ledger.control(part);
      assert.equal(change.completed,undefined);
      const {patch}=projectAgent('agent-session:test',change.patch);
      commit(patch);return patch;
    },
    order(){const ids=[];row.layout.forEachPart(slot=>ids.push(slot.id));return ids}
  };
}

// Stub React and unrelated UI services, not the actual renderer's part assembly,
// filtering, process/tail layout, JSX ordering or retry-to-Markdown path.
const jsx=(tag,props,key)=>({tag,props,key});
const noop=()=>undefined, no=()=>false;
function renderer(code){
  const ranges=imported(code,'foldLayout');
  let parts,reader,active,keep;
  const env={
    ...ai,getToolName$2:ai.getToolName,getCanonicalToolName:ai.getToolName,
    import_react:{memo:f=>f,useMemo:f=>f(),useCallback:f=>f,useEffect:noop,useSyncExternalStore:(_,read)=>read(),
      useRef:current=>({current}),useState:v=>[typeof v==='function'?v():v,noop],useId:()=>1,use:()=>reader},
    import_jsx_runtime:{jsx,jsxs:jsx,Fragment:'Fragment'},useTranslation:()=>({t:v=>v}),
    useMessageRenderConfig:()=>({keepIntermediateAssistantText:keep,collapseCompletedToolHistory:true}),
    useMessageListActions:()=>({}),useMessageDisclosureState:()=>[false,noop],getCachedMessageUiState:()=>({}),
    useMessageListItemActivityState:()=>({isActiveTurnProcessing:active,isStreamLive:active}),
    useMessageParts:()=>parts,useMessagePriorCitationParts:noop,messageProjectionService:{ownsRowParts:no,getPartId:noop},
    getMessageListPartId:(m,i)=>m.partIds?.[i]??`${m.id}-part-${i}`,
    isAgentSessionMessagePartType:no,readExternalContentPart:noop,readAgentSessionMessagePart:noop,
    isCitationSourcePart:no,resolveMessageCitations:()=>({all:[]}),getLocalWrittenFilePaths:()=>[],
    readCherryMeta:noop,isChannelAuthQrPart:no,isGeneratedImageResultPart:no,isGenUiResultPart:no,
    agentInlineResultPresentationRegistry:{isResultPart:no},isAskUserQuestionToolName:no,
    buildToolResponseFromPart:p=>ai.isToolUIPart(p)?{tool:{name:p.toolName},status:'done'}:undefined,
    canRenderMessageTool:()=>true,isReportArtifactsToolResponse:no,isCherrySessionToolResponse:no,hasToolIntent:no,
    maxBy:(xs,f)=>xs.reduce((a,b)=>!a||f(b)>f(a)?b:a,undefined)
  };
  for(const name of ('ProjectionPartContext ProjectionLayoutContext AnimatePresence AnimatedBlockWrapper PlaceholderBlock_default '+
    'MessageCompactionStatus ActiveTurnStatusView PendingPartContent MessageProcessLayout McpAppResultCards ChatMarkdown RefreshCw').split(' '))env[name]=name;
  const {MessagePartsRenderer,collect,projectCompletedMessageParts}=run(env,[
    section(ranges,'var single = (key, item)','\n// src/renderer/hooks/'),
    section(code,'// src/renderer/components/chat/messages/tools/toolParentMetadata.ts','function stripParentFields('),
    section(code,'function joinRuns(a, b, merge)','// src/renderer/components/chat/messages/blocks/AgentPlanBlock.tsx'),
    section(code,'var HIDDEN_PART_TYPES =','\n// src/renderer/components/chat/messages/blocks/messagePartLayouts.ts'),
    section(code,'var ASSOCIATED_RESULT_PART_TYPES =','\n// src/renderer/components/chat/messages/'),
    section(code,'var RetryStatusBlock =','var RetryStatusBlock_default ='),'var RetryStatusBlock_default=RetryStatusBlock;',
    section(code,'function isImageFilePart(part)','var ErrorPartView ='),
    section(code,'function renderPart(part,','function groupNestedHistoryEntries('),
    section(code,'var MessagePartsRendererContent =','var NO_TOOLS ='),
    section(code,'var noSubscription =','var MessagePartsRenderer_default ='),
    'return {MessagePartsRenderer,collect,projectCompletedMessageParts};'
  ].join('\n'));
  return function view(input,options={}){
    parts=input;reader=options.reader;active=options.active??true;keep=options.keep??false;
    const message={id:'reply',role:'assistant',status:active?'pending':'success',...options.message};
    const content=MessagePartsRenderer({message,hoistAttachments:options.hoist}).props.children;
    const root=content.tag(content.props), result={parts:[],keys:[],entries:[],retry:[]};
    const add=(part,key)=>{result.parts.push(part);result.keys.push(key)};
    const runs=r=>r?[r.first,...collect(r.middle),...r.last?[r.last]:[]]:[];
    function inspect(node){
      if(!node)return;
      if(Array.isArray(node))return node.forEach(inspect);
      const {tag,props}=node;
      if(tag==='MessageProcessLayout'){
        const l=props.liveLayout;
        result.entries=props.entries;
        if(l){
          for(const group of runs(l.history)){
            if(group.kind==='inline')add(group.entry.part,group.entry.key);
            else for(const run of runs(group.runs))for(const e of collect(run.entries))add(e.part,e.key);
          }
          for(const e of collect(l.tail))add(e.part,e.key);
          result.open=l.openTail;
        }else{
          const items=active?props.projectedLiveItems:projectCompletedMessageParts(props.entries,{keepIntermediateAssistantText:keep}).items;
          for(const item of items)for(const e of item.kind==='part'?[item.entry]:item.entries)add(e.part,e.partId??e.index);
        }
      }else if(tag==='AnimatedBlockWrapper'){
        const leaf=props.children;
        assert.equal(leaf.tag.name,'RetryStatusBlock');
        assert.equal(leaf.key,leaf.props.partId);
        result.retry.push(leaf.tag(leaf.props));add(leaf.props.data,leaf.props.partId);
      }else if(tag==='MessageCompactionStatus')result.loading=!!props.fallback?.props.fallback;
      else if(tag==='AnimatePresence'||tag==='Fragment'||tag==='PendingPartContent')inspect(props.children);
    }
    inspect(root);return result;
  };
}

function checkPreview(view,expected,partId,content=md){
  assert.deepEqual(view.parts.slice(0,-1),expected);
  assert.equal(view.keys.at(-1),partId);
  assert.equal(view.retry.length,1);
  assert.equal(view.parts.at(-1).text,content);
  const output=view.retry[0];
  assert.equal(output.tag,'ChatMarkdown');assert.equal(output.props.linkifyFilePaths,true);
  assert.deepEqual(output.props.block,{id:'retry-preview-'+partId,content,status:'streaming'});
  assert.equal(view.loading,false);
}
function checkChat(before,after){
  const original=body('已有内容'),later=body('下一步正文');
  const state={message:{parts:[original]}};
  chatPut(state,preview('旧草稿'));chatPut(state,settled());
  state.message.parts.push(thought,tool,later);
  chatPut(state,pending());chatPut(state,preview(md));
  const parts=Object.freeze(state.message.parts.map(p=>Object.freeze(structuredClone(p))));
  assert.equal(parts.length,5);assert.equal(parts[1].data.text,md);
  assert.deepEqual(before(parts).parts,parts,'stock: old slot is before reasoning/tool/text');
  const formal=[original,thought,tool,later];
  for(const keep of [true,false]){
    const view=after(parts,{keep});checkPreview(view,formal,'reply-part-1');
    assert.deepEqual(view.entries.map(e=>e.index),[0,2,3,4]);
    assert(view.entries.every(e=>e.part===parts[e.index]));
  }
  const partIds=Object.freeze(['a','slot','b','c','d']);
  const named=after(parts,{message:{partIds}});
  assert.deepEqual(named.keys,['a','b','c','d','slot']);checkPreview(named,formal,'slot');
  chatPut(state,settled());state.message.parts.push(body('正式回答'));
  const saved=strip(state.message.parts);
  assert.deepEqual(saved,[...formal,body('正式回答')]);assert.equal(strip(saved),saved);
  for(const active of [true,false]){
    const cleared=after(state.message.parts,{active});
    assert.deepEqual(cleared.parts,saved);assert.equal(cleared.retry.length,0);
    assert.deepEqual(after(saved,{active}),before(saved,{active}));
  }
  checkPreview(after([preview(md)]),[],'reply-part-0');
  const wait=after([pending(),later]);
  assert.deepEqual(wait.parts.slice(0,-1),[later]);assert.equal(wait.retry[0].tag.name,'CherryRetryLine');
  assert.equal(wait.loading,false);
  assert.equal(after([settled()]).retry.length,0);
  assert.equal(after([preview(md),later,settled()]).retry.length,0);
  checkPreview(after([preview('旧'),later,preview(md)]),[later],'reply-part-2');
  const nested={...preview('nested'),parentToolUseId:'outer'};
  const error={type:'data-error',data:{message:'mock'}};
  const file={type:'file',mediaType:'image/png',url:'memory:image'};
  checkPreview(after([nested,preview(md),file,error,error,later],{hoist:true}),[error,later],'reply-part-1');
  assert.deepEqual(after([preview(md),later],{message:{role:'user'}}).parts,[preview(md),later]);
}
function checkAgent(code,before,after){
  const live=makeTransport(code),{reader}=live;
  const first=live.add(body('旧步骤'));
  const retryPart=live.put(preview('旧草稿'));assert.equal(retryPart.type,'part-add');
  const id=retryPart.partId;
  live.put(settled());live.add(thought);live.add(tool);
  for(let i=0;i<38;i++)live.add(body('段落 '+i)); // exercise multiple projection pages
  const last=live.add(body('正式文本','streaming'));
  const ids=live.order();assert.equal(ids[1],id);
  const next=live.put(pending());assert.equal(next.type,'part-put');assert.equal(next.partId,id);
  assert.equal(after([],{reader}).retry[0].tag.name,'CherryRetryLine');
  live.put(preview(md));
  const snapshot=Object.freeze(reader.row('reply').getSnapshot());
  assert.deepEqual(before([],{reader}).keys,ids,'stock addressed projection keeps old position');
  const fixed=after([],{reader});
  const formal=ids.filter(k=>k!==id);
  checkPreview(fixed,formal.map(reader.read),id);
  assert.deepEqual(fixed.keys,[...formal,id]);assert.equal(fixed.open,last);
  assert.equal(reader.row('reply').getSnapshot(),snapshot);assert.deepEqual(live.order(),ids);
  const segment=partIds=>after([],{reader,message:{id:'segment',sourceMessageId:'reply',partIds}});
  checkPreview(segment([id,last]),[reader.read(last)],id);
  assert.deepEqual(segment([first,last]).keys,[first,last]);
  live.put(preview('更新'));checkPreview(after([],{reader}),formal.map(reader.read),id,'更新');
  live.put(settled());assert.deepEqual(after([],{reader}).keys,formal);
  const commit=live.add(body('正式回答'));
  assert.deepEqual(after([],{reader}).keys,[...formal,commit]);
}
for(const name of ['useMessageActivityState','useMessageListRenderConfig']){
  const src=bundle('out/renderer/assets/'+name),patched=patch(src);
  const before=renderer(src),after=renderer(patched);
  checkChat(before,after);checkAgent(patched,before,after);
  console.log(name+': full-code anchors, Chat SDK snapshots, Agent ledger + live projection, withdrawal, formal order and native Markdown PASS');
}
