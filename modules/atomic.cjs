'use strict';
// The message tag survives the gateway's error-to-string conversion.
function cherryLocked(message,cause){
  return Object.assign(new Error('[Cherry:stop] '+message,{cause}),{name:'CherryNonRetryableStreamError'});
}
function cherryLockedFailure(error){
  for(let e=error,i=0;e&&i<10;i++,e=e.lastError??e.cause){
    if(e.name==='CherryNonRetryableStreamError'||String(e.message??e).includes('[Cherry:stop]'))return true;
  }
  return false;
}
// Estimate nested data too, including binary tool results and provider metadata.
function cherryPartBytes(value,limit){
  let total=160, stack=[value];const seen=new Set();
  while(stack.length && total<=limit){
    const v=stack.pop();
    if(typeof v==='string')total+=v.length*2;
    else if(v && typeof v==='object' && !seen.has(v)){
      seen.add(v);
      if(ArrayBuffer.isView(v)||v instanceof ArrayBuffer)total+=v.byteLength;
      else for(const k of Object.keys(v)){
        total+=16+k.length*2;
        if(total>limit)break;
        stack.push(v[k]);
      }
    }
  }
  return total;
}
// One per-attempt idle deadline. Aborting the local request must not cancel the whole turn.
async function cherryWatchStep(doStream,params,ms=300000,publish){
  const parent=params.abortSignal, local=new AbortController(), signal=local.signal;
  parent?.throwIfAborted();
  const abort=()=>local.abort(parent.reason);
  parent?.addEventListener('abort',abort,{once:true});
  let timer,notify,flush,shown=false,preview='';
  const emit=event=>{try{publish?.(event)?.catch?.(()=>{})}catch{}};
  function update(delta){
    if(!publish||signal.aborted||!delta)return;
    preview+=delta;
    if(flush!=null)return;
    flush=setTimeout(()=>{
      flush=undefined;
      if(signal.aborted||!preview)return;
      shown=true;
      emit({state:'preview',text:preview.length<=65536?preview:'…'+preview.slice(-65536)});
    },55);
  }
  const expired=()=>local.abort(Object.assign(new Error('Response stream interrupted by inactivity'),{name:'TimeoutError'}));
  const restart=()=>{clearTimeout(timer);timer=setTimeout(expired,ms)};
  const cancelled=new Promise((_,reject)=>{notify=()=>reject(signal.reason);signal.addEventListener('abort',notify,{once:true})});
  try{
    restart();
    // Keep the SDK/provider middleware chain. Its doStream closure reads params.abortSignal.
    params.abortSignal=signal;
    // Observe provider-side events before adapters have emitted a final tool-call.
    const observeRaw=params.includeRawChunks!==true&&Array.isArray(params.tools)&&params.tools.some(t=>t?.type==='provider');
    if(observeRaw)params.includeRawChunks=true;
    const pending=Promise.resolve(doStream()).then(result=>{
      if(signal.aborted){void result?.stream?.cancel(signal.reason).catch(()=>{});throw signal.reason}
      return result;
    });
    const response=await Promise.race([pending,cancelled]);
    signal.removeEventListener('abort',notify);
    restart();
    return await cherryReadStep(response,signal,restart,parent??signal,update,params.tools,observeRaw);
  }finally{
    clearTimeout(timer);clearTimeout(flush);preview='';
    if(shown)emit({state:'settled'});
    signal.removeEventListener('abort',notify);
    params.abortSignal=parent;
    parent?.removeEventListener('abort',abort);
  }
}
// This reader precedes AI SDK runToolsTransformation. No buffered local tool call
// reaches the executor before a successful finish. Remote tools can have run already.
function cherryToolBoundary(tools){
  const declared=new Map(),inputs=new Map();
  for(const t of Array.isArray(tools)?tools:[]){
    if(typeof t?.name!=='string'||!t.name)continue;
    declared.set(t.name,!declared.has(t.name)&&t.type==='function'&&t.providerExecuted!==true);
  }
  return part=>{
    if(part.type==='raw'){
      const raw=part.rawValue,item=raw?.item??raw?.output_item??raw?.content_block;
      if(/^(?:response\.)?(?:mcp_|web_search_call|file_search_call|computer_call|code_interpreter_call|image_generation_call|remote_tool|server_tool)/.test(String(raw?.type??'')))return true;
      if(item&&(item.providerExecuted===true||/^(?:mcp_|web_search_call|file_search_call|computer_call|code_interpreter_call|image_generation_call|remote_tool|server_tool)/.test(String(item.type??''))))return true;
    }
    if(part.providerExecuted===true||part.toolCall?.providerExecuted===true||part.providerExecuted===1||part.dynamic===true||part.approvalId!=null)return true;
    const type=part.type;
    if(type==='tool-input-start'){
      if(!part.id||inputs.has(part.id)||declared.get(part.toolName)!==true)return true;
      inputs.set(part.id,part.toolName);return false;
    }
    if(type==='tool-input-delta'||type==='tool-input-end')return !inputs.has(part.id)||(part.toolName!=null&&part.toolName!==inputs.get(part.id));
    if(type==='tool-call'){
      const name=inputs.get(part.toolCallId);
      return !part.toolCallId||declared.get(part.toolName)!==true||(name!=null&&part.toolName!==name);
    }
    return /^(?:tool-|provider-executed-|approval-)/.test(type);
  };
}
async function cherryReadStep(response,signal,progress,replaySignal=signal,update,tools,discardRaw=false){
  const reader=response.stream.getReader(),chunks=[];
  let size=0,tool=false,localInput=false,complete=false,closed=false;
  const unsafe=cherryToolBoundary(tools);
  const stop=()=>{void reader.cancel(signal?.reason).catch(()=>{})};
  signal?.addEventListener('abort',stop,{once:true});
  try {
    signal?.throwIfAborted();
    for(;;){
      const item=await reader.read();
      signal?.throwIfAborted();
      if(item.done){closed=true;break}
      const part=item.value;
      if(!part||typeof part.type!=='string')throw new Error('Invalid model stream event');
      if(unsafe(part))tool=true;
      else if(part.type==='tool-call'||part.type==='tool-input-start')localInput=true;
      if(discardRaw&&part.type==='raw')continue;
      if(!['raw','ping','heartbeat','response-metadata'].includes(part.type))progress?.();
      if(part.type==='error')throw part.error??new Error('Provider returned an empty error event');
      if(part.type==='abort')throw cherryLocked('模型已取消');
      if(part.type==='finish'){
        const reason=part.finishReason?.unified??part.finishReason;
        const raw=String(part.finishReason?.raw??part.rawFinishReason??'');
        const refusal=/content[_ -]?filter|safety|blocked|moderation|policy_violation|recitation|prohibited_content/i.test(raw)||reason==='content-filter';
        if(refusal && reason!=='content-filter')throw cherryLocked('服务商已拦截本次请求');
        if(reason==='error'||!reason||(reason==='other'&&!raw))throw new Error('Response stream ended without a finish reason. '+raw.slice(0,96));
        complete=true;
      }
      size+=cherryPartBytes(part,67108864-size);
      if(size>67108864||chunks.length>=120000)throw cherryLocked('回复超出断流保护缓存，请缩短输出或关闭断流保护');
      if(!tool && part.type==='text-delta' && typeof part.delta==='string')update?.(part.delta);
      chunks.push(part);
      if(complete)break;
    }
    if(!complete)throw new Error('Response stream ended without a finish reason.');
  }catch(cause){
    chunks.length=0;
    if(signal?.aborted&&signal.reason?.name!=='TimeoutError')throw signal.reason??cause;
    if(cherryLockedFailure(cause))throw cause;
    if(tool)throw cherryLocked('工具可能已执行或正在等待审批，请核对结果后继续',cause);
    const failure=signal?.aborted?signal.reason??cause:cause;
    if(localInput&&failure&&typeof failure==='object'){
      cherryToolBoundary.interrupted??=new WeakSet();
      cherryToolBoundary.interrupted.add(failure);
    }
    throw failure;
  }finally{
    signal?.removeEventListener('abort',stop);
    if(!closed)void reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
  let i=0;
  return {...response,stream:new ReadableStream({
    pull(controller){
      if(replaySignal?.aborted){chunks.length=0;controller.error(replaySignal.reason);return}
      if(i===chunks.length){chunks.length=0;controller.close();return}
      const part=chunks[i];chunks[i++]=undefined;controller.enqueue(part);
    },cancel(){chunks.length=0}
  })};
}
function cherryStepModel(model,receipt,protect,publish){
  if(!protect&&!receipt)return model;
  const success=()=>{if(receipt)require_ModelService.providerService.cherryHealth?.success?.(receipt)};
  return (0,ai.wrapLanguageModel)({model,middleware:{specificationVersion:'v3',
    // The SDK call closure captures these transformed parameters, not the caller's object.
    transformParams:async({type,params})=>protect&&type==='stream'?{...params}:params,
    wrapGenerate:async({doGenerate,params})=>{
      params.abortSignal?.throwIfAborted();
      const result=await doGenerate();
      params.abortSignal?.throwIfAborted();
      if((result.finishReason?.unified??result.finishReason)!=='error')success();
      return result;
    },
    wrapStream:async({doStream,params})=>{
      const signal=params.abortSignal;
      signal?.throwIfAborted();
      if(protect){const result=await cherryWatchStep(doStream,params,undefined,publish);signal?.throwIfAborted();success();return result}
      const response=await doStream();
      let failed=false;
      return {...response,stream:response.stream.pipeThrough(new TransformStream({transform(part,controller){
        if(part.type==='error')failed=true;
        if(part.type==='finish'&&!failed&&!signal?.aborted&&(part.finishReason?.unified??part.finishReason)!=='error')success();
        controller.enqueue(part);
      }}))};
    }
  }});
}
module.exports={cherryLocked,cherryLockedFailure,cherryPartBytes,cherryWatchStep,cherryToolBoundary,cherryReadStep,cherryStepModel};
