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
async function cherryWatchStep(doStream,params,ms=300000,publish,recoverEmpty=true){
  const parent=params.abortSignal, local=new AbortController(), signal=local.signal;
  parent?.throwIfAborted();
  const abort=()=>local.abort(parent.reason);
  parent?.addEventListener('abort',abort,{once:true});
  let timer,notify,flush,shown=false,preview='';
  const emit=event=>{try{publish?.(event)?.catch?.(()=>{})}catch{}};
  function update(delta){
    if(!publish||signal.aborted||!delta)return;
    if(preview.length>65536||preview.length+delta.length>65536)preview='…'+(preview.slice(-65536)+delta.slice(-65536)).slice(-65536);
    else preview+=delta;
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
    return await cherryReadStep(response,signal,restart,parent??signal,update,params.tools,observeRaw,recoverEmpty);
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
// Terminal provider envelopes can precede SDK error events. Keep only the
// error payload as evidence. A failed response must never commit its prefix.
function cherryRawFailure(raw){
  if(!raw||typeof raw!=='object')return;
  if(raw.type==='response.cancelled'||raw.type==='response.canceled'||raw.response?.status==='cancelled')throw cherryLocked('模型已取消');
  const failed=raw.type==='response.failed'||raw.type==='error'||raw.response?.status==='failed';
  if(!failed)return;
  const reason=raw.response?.error??raw.error??raw;
  const error=Object.assign(new Error('Response stream failed'),{name:'CherryProviderStreamError'});
  if(raw.type==='response.failed')error.type='response.failed';
  if(typeof reason==='string')error.message=reason.slice(0,8192);
  else if(reason&&typeof reason==='object'){
    const metadata={};
    for(const k of ['message','type','code','status','statusCode','should_retry','shouldRetry','retryable','retry_allowed','noRetry','no_retry','retry_after','retry_after_ms','retryDelay','scope']){
      const v=reason[k];if(typeof v==='string')metadata[k]=v.slice(0,8192);
      else if(typeof v==='number'||typeof v==='boolean')metadata[k]=v;
    }
    error.data={error:metadata};
  }
  return error;
}
async function cherryReadStep(response,signal,progress,replaySignal=signal,update,tools,discardRaw=false,recoverEmpty=true){
  const reader=response.stream.getReader(),chunks=[];
  let size=0,tool=false,localInput=false,complete=false,closed=false;
  const unsafe=cherryToolBoundary(tools);
  const pending=new Set(),calls=new Map();
  const objectTools=new Set((Array.isArray(tools)?tools:[]).filter(t=>t?.type==='function'&&t.inputSchema?.type==='object').map(t=>t.name));
  let providerFailure,hasOutput=false,invalidInput=false;
  const partial=()=>Object.assign(new Error('Response stream ended without a finish for local tool input'),{code:'incomplete_tool_input'});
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
      const sideEffect=unsafe(part);
      if(sideEffect)tool=true;
      if(part.type==='raw'){
        const raw=part.rawValue;
        providerFailure??=cherryRawFailure(raw);
        if(discardRaw)continue;
      }
      if(part.type==='tool-input-start'&&!sideEffect){localInput=true;pending.add(part.id)}
      if(part.type==='tool-call'){
        const id=part.toolCallId,old=calls.get(id);
        if(old){
          if(!tool&&!sideEffect&&typeof part.input==='string'&&old.input===part.input&&old.toolName===part.toolName)continue;
          throw cherryLocked('同一工具调用编号出现冲突，请核对工具结果');
        }
        if(id)calls.set(id,part);
        if(!sideEffect){
          localInput=true;pending.delete(id);
          // Only check truncated JSON for declared local JSON-object tools.
          // Schema validation and ordinary argument repair belong to the SDK.
          if(objectTools.has(part.toolName)&&typeof part.input==='string'&&/^\s*[\[{]/.test(part.input)){
            try{JSON.parse(part.input)}catch{invalidInput=true}
          }
        }
      }
      const delta=/^(text|reasoning|tool-input)-delta$/.test(part.type);
      const meaningful=delta&&typeof part.delta==='string'&&part.delta.trim().length>0;
      if(meaningful||['tool-call','tool-result','tool-approval-request','file','source'].includes(part.type))progress?.();
      if(meaningful||!['raw','ping','heartbeat','response-metadata','stream-start','text-start','text-end','text-delta','reasoning-start','reasoning-end','reasoning-delta','finish','error','abort'].includes(part.type))hasOutput=true;
      if(part.type==='error'){
        if(providerFailure&&part.error&&part.error!==providerFailure){
          // Keep an adapter error and the earlier raw error together. Either can
          // carry a refusal, an explicit delay, or a cancellation marker.
          if(cherryLockedFailure(part.error))throw part.error;
          providerFailure.cause=part.error;
          if(part.error.responseHeaders)providerFailure.responseHeaders=part.error.responseHeaders;
        }
        throw providerFailure??part.error??new Error('Provider returned an empty error event');
      }
      if(part.type==='abort')throw cherryLocked('模型已取消');
      if(part.type==='finish'){
        const reason=part.finishReason?.unified??part.finishReason;
        const raw=String(part.finishReason?.raw??part.rawFinishReason??'');
        const refusal=/content[_ -]?filter|safety|blocked|moderation|policy_violation|recitation|prohibited_content/i.test(raw)||reason==='content-filter';
        if(refusal && reason!=='content-filter')throw cherryLocked('服务商已拦截本次请求');
        if(refusal&&(localInput||providerFailure))throw cherryLocked('服务商已拦截本次请求');
        if(providerFailure)throw providerFailure;
        if(pending.size||invalidInput||(reason==='tool-calls'&&!calls.size&&!tool)){
          if(reason==='length'||/max[_ -]?(?:output[_ -]?)?tokens/i.test(raw))throw cherryLocked('工具参数达到输出上限，未执行本地工具');
          throw partial();
        }
        if(reason==='stop'&&recoverEmpty&&!tool&&!localInput&&!hasOutput&&!refusal&&(!raw||/^(?:stop|end_turn|completed)$/i.test(raw))){
          throw Object.assign(new Error('Response stream ended without content'),{code:'empty_model_stream'});
        }
        if(reason==='error'||!reason||(reason==='other'&&!raw))throw new Error('Response stream ended without a finish reason. '+raw.slice(0,96));
        complete=true;
      }
      size+=cherryPartBytes(part,67108864-size);
      if(size>67108864||chunks.length>=120000)throw cherryLocked('回复超出断流保护缓存，请缩短输出或关闭断流保护');
      if(!tool && part.type==='text-delta' && typeof part.delta==='string')update?.(part.delta);
      chunks.push(part);
      if(complete)break;
    }
    if(providerFailure)throw providerFailure;
    if(!complete)throw new Error('Response stream ended without a finish reason.');
  }catch(cause){
    chunks.length=0;
    if(signal?.aborted&&signal.reason?.name!=='TimeoutError')throw signal.reason??cause;
    if(cherryLockedFailure(cause))throw cause;
    if(tool)throw cherryLocked('工具可能已执行或正在等待审批，请核对结果后继续',cause);
    if(['AbortError','CanceledError','CancelledError'].includes(cause?.name)||['ABORT_ERR','ERR_CANCELED'].includes(cause?.code))throw cause;
    const failure=providerFailure??(signal?.aborted?signal.reason??cause:cause);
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
// Non-streaming model calls do not produce progress events. Use one abortable
// deadline and feed their terminal result through the same buffered checks.
async function cherryWatchGenerate(doGenerate,params,ms=300000,recoverEmpty=true){
  const parent=params.abortSignal, local=new AbortController(), signal=local.signal;
  parent?.throwIfAborted();
  const relay=()=>local.abort(parent.reason);
  parent?.addEventListener('abort',relay,{once:true});
  const timed=()=>local.abort(Object.assign(new Error('Model response timeout'),{name:'TimeoutError'}));
  const timer=setTimeout(timed,ms);
  let cancel;
  const interrupted=new Promise((_,reject)=>{cancel=()=>reject(signal.reason);signal.addEventListener('abort',cancel,{once:true})});
  const remotePossible=Array.isArray(params.tools)&&params.tools.some(t=>t?.type==='provider'||t?.providerExecuted===true);
  try{
    params.abortSignal=signal;
    let result;
    try{result=await Promise.race([Promise.resolve(doGenerate()),interrupted])}
    catch(cause){
      if(parent?.aborted)throw parent.reason??cause;
      // Provider tools may already have acted if a non-streaming reply vanished.
      if(remotePossible&&(signal.aborted||cause?.name==='TimeoutError'||/socket hang up|connection (?:closed|lost|reset)|ECONNRESET|ERR_CONNECTION_CLOSED/i.test(String(cause?.message??''))))throw cherryLocked('远端工具状态无法确认，请核对后继续',cause);
      throw signal.aborted?signal.reason??cause:cause;
    }
    signal.throwIfAborted();
    const reason=result?.finishReason?.unified??result?.finishReason,raw=String(result?.finishReason?.raw??'');
    const parts=Array.isArray(result?.content)?result.content:[], seen=new Map();
    let unsafe=false,content=false,duplicate=false;
    const localTool=cherryToolBoundary(params.tools);
    for(const part of parts){
      if(!part||typeof part.type!=='string')throw cherryLocked('无法核实模型返回内容');
      if(localTool(part))unsafe=true;
      if(part.type!=='text'||typeof part.text!=='string'||part.text.trim())content=true;
      if(part.type==='tool-call'&&part.toolCallId){
        const prev=seen.get(part.toolCallId);
        if(prev){
          if(unsafe||part.toolName!==prev.toolName||typeof part.input!=='string'||part.input!==prev.input)throw cherryLocked('工具调用编号重复，参数不一致');
          duplicate=true;
        }else seen.set(part.toolCallId,part);
      }
    }
    const refused=reason==='content-filter'||/content[_ -]?filter|safety|blocked|moderation|policy_violation|recitation|prohibited_content/i.test(raw);
    if(refused){if(reason==='content-filter'&&!seen.size)return result;throw cherryLocked('服务商已拦截本次请求')}
    if(reason==='error'||result?.error!=null||!result||!reason){
      if(unsafe||remotePossible)throw cherryLocked('工具可能已经执行，请核对结果后继续');
      const cause=result?.error;
      if(cause&&typeof cause==='object')throw cause;
      throw Object.assign(new Error('Model response failed. '+String(cause??raw).slice(0,180)),{code:'model_response_failed'});
    }
    if(!unsafe&&reason==='tool-calls'&&!seen.size)throw Object.assign(new Error('Missing model tool call'),{code:'incomplete_tool_input'});
    if(reason==='stop'&&recoverEmpty&&!unsafe&&!remotePossible&&!content&&(!raw||/^(?:stop|end_turn|completed)$/i.test(raw)))throw Object.assign(new Error('Empty model response'),{code:'empty_model_stream'});
    if(!duplicate)return result;
    const copied=new Set();return {...result,content:parts.filter(p=>{
      if(p.type!=='tool-call'||!p.toolCallId)return true;
      if(copied.has(p.toolCallId))return false;
      copied.add(p.toolCallId);return true;
    })};
  }finally{
    clearTimeout(timer);signal.removeEventListener('abort',cancel);parent?.removeEventListener('abort',relay);params.abortSignal=parent;
  }
}
function cherryStepModel(model,receipt,protect,publish,gate,onDispatch,recoverEmpty=true,idleMs=300000){
  if(!protect&&!receipt&&!gate&&!onDispatch)return model;
  async function guarded(params,dispatch){
    if(gate){await gate.wait(params.abortSignal);gate.validate()}
    params.abortSignal?.throwIfAborted();
    // Called after the abortable wait and key activation. This is a UI update,
    // not another retry or a confirmation that the provider accepted the request.
    onDispatch?.();
    try{return await dispatch()}catch(error){if(!params.abortSignal?.aborted)gate?.observe(error);throw error}
  }
  const success=()=>{if(receipt)require_ModelService.providerService.cherryHealth?.success?.(receipt)};
  return (0,ai.wrapLanguageModel)({model,middleware:{specificationVersion:'v3',
    // The SDK call closure captures these transformed parameters, not the caller's object.
    transformParams:async({params})=>protect?{...params}:params,
    wrapGenerate:({doGenerate,params})=>guarded(params,async()=>{
      params.abortSignal?.throwIfAborted();
      const result=protect?await cherryWatchGenerate(doGenerate,params,idleMs,recoverEmpty):await doGenerate();
      params.abortSignal?.throwIfAborted();
      if((result.finishReason?.unified??result.finishReason)!=='error')success();
      return result;
    }),
    wrapStream:({doStream,params})=>guarded(params,async()=>{
      const signal=params.abortSignal;
      signal?.throwIfAborted();
      if(protect){const result=await cherryWatchStep(doStream,params,idleMs,publish,recoverEmpty);signal?.throwIfAborted();success();return result}
      const response=await doStream();
      let failed=false;
      return {...response,stream:response.stream.pipeThrough(new TransformStream({transform(part,controller){
        if(part.type==='error'){failed=true;if(!signal?.aborted&&part.error)gate?.observe(part.error)}
        if(part.type==='finish'&&!failed&&!signal?.aborted&&(part.finishReason?.unified??part.finishReason)!=='error')success();
        controller.enqueue(part);
      }}))};
    })
  }});
}
module.exports={cherryLocked,cherryLockedFailure,cherryPartBytes,cherryWatchStep,cherryToolBoundary,cherryRawFailure,cherryReadStep,cherryWatchGenerate,cherryStepModel};
