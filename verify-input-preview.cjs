'use strict';
// Compare the actual stock timeline with the emitted Agent dispatch + ledger.
const {get}=require('./verify-emitted.cjs');
const assert=require('node:assert/strict');
const section=(src,a,b)=>{const x=src.indexOf(a),y=src.indexOf(b,x+1);assert(x>=0&&y>x,a);return src.slice(x,y)};
const strip=new Function(section(get('streamManager'),'function stripTransientStatusParts(','function finalizeInterruptedParts(')+'return stripTransientStatusParts')();
function exercise(project,patched,mode){
  const main=get('main',patched), timeline={lastPos:1};let serial=0,latest;
  const helpers=section(main,'function partFacts(part) {','// src/main/ai/agentSession/RootMessageProjection.ts');
  const deliver=section(main,'deliverRuntimeChunk(entry, chunk) {','\n\tenqueueTurnChunk(turn, chunk) {');
  const placement=section(main,'if (pos !== void 0) ', '\n\t\t\t\t}\n\t\t\t\tthis.resolvePendingInput(entry, event.contextId, event.input);');
  const {ReplyLedger,receive,place}=new Function('ai','require_AgentSessionContextService',`
    const getAgentSessionRuntimeNativeTurn=s=>s.turn,hasAgentSessionRuntimeOpenStream=()=>true;
    ${helpers}
    return {ReplyLedger,receive:({${deliver}}).deliverRuntimeChunk, place:(entry,timeline,pos)=>{${placement}}};`)(
      {isDataUIPart:part=>part.type.startsWith('data-'),isToolUIPart:()=>false},
      {newMessagePartId:()=> 'slot-'+(++serial)});
  const ledger=new ReplyLedger('reply',timeline,new WeakSet());
  const turn={runId:'reply',controller:{part:patch=>{latest=patch}},projection:{control:(id,chunk)=>ledger.control(chunk)}};
  const entry={runtimeState:{turn}};
  const mock={currentConnection:()=>null,isTurnLive:()=>true,saveCompletedParts(){throw Error('draft persisted')},
    enqueueTurnChunk:(turn,chunk)=>assert.equal(chunk.id,latest.part.id)};
  const emit=(state,text)=>{
    const chunk=Object.freeze({type:'data-retry',id:'retry',data:{state,text}});latest=null;
    receive.call(mock,entry,chunk);assert(latest);assert.equal(chunk.id,'retry');return latest;
  };
  const add=text=>ledger.allocateSlot({kind:'source',sourceId:'mock'},{type:'text',text,state:'done'});
  const messages=[{id:'initial',role:'user',timeline:{pos:1,replyId:'reply'},parts:[]},{id:'reply',role:'assistant',metadata:{status:'pending'}}];
  let previous=[];
  const slots=()=>[...ledger.slots.values()].sort((a,b)=>a.pos-b.pos);
  function rows(){
    const all=slots();previous=project(messages,m=>m.role!=='assistant'?m:{...m,parts:all.map(s=>s.value.payload),partPositions:all.map(s=>s.pos),partIds:all.map(s=>s.partId)},previous);
    return previous;
  }
  function insert(i){
    const pos=timeline.lastPos+1;
    place(entry,timeline,pos);assert.equal(timeline.lastPos,pos);
    const part=mode==='image'?{type:'file',mediaType:'image/png',url:'memory:fixture'}:{type:'text',text:'follow-up'};
    messages.push({id:'input-'+i,role:'user',timeline:{pos,replyId:'reply'},parts:[part]});
  }
  const active=row=>row.parts.some(part=>part.type==='data-retry'&&part.data.state!=='settled');
  const first=emit('preview','old');assert.equal(first.type,'part-add');
  emit('settled');add('old answer');rows();let last=first;
  for(let i=0;i<4;i++){
    insert(i);rows();
    if(i===2)insert('extra');
    const draft=emit(i%2?'retrying':'preview','new');
    const view=rows(),at=view.findIndex(r=>r.id===messages.at(-1).id);
    assert(at>=0);assert.equal(view.filter(active).length,1);
    assert.equal(view.findIndex(active)>at,patched,'order compared with latest user row');
    assert.equal(draft.partId===last.partId,!patched);
    for(let j=0;j<45;j++)assert.equal(emit('preview','update-'+j).partId,draft.partId);
    assert.equal(emit('settled').partId,draft.partId);assert(!rows().some(active));
    assert.equal(emit('settled').partId,draft.partId);
    add('committed-'+i);const after=rows();
    assert(after.findIndex(r=>r.parts.some(part=>part.text==='committed-'+i))>after.findIndex(r=>r.id===messages.at(-1).id));
    last=draft;
  }
  if(patched){
    const ongoing=emit('preview','before interrupt');insert('late');
    assert.equal(emit('settled').partId,ongoing.partId);assert(!rows().some(active));
    const current=emit('preview','after interrupt');assert.notEqual(ongoing.partId,current.partId);
    assert.equal(rows().filter(active).length,1);emit('settled');assert(!rows().some(active));
    assert.equal(slots().filter(s=>s.value.payload.type==='data-retry').length,6);
  }
  assert.deepEqual(strip(slots().map(s=>s.value.payload)).map(p=>p.text),['old answer','committed-0','committed-1','committed-2','committed-3']);
}
for(const renderer of ['agentMessageListAdapter','selectionAgent']){
  const src=get(renderer),body=section(src,'function projectAgentTimeline(','// src/renderer/pages/agents/messages/useAgentTimeline.ts');
  const project=new Function('isTimelineMarkerPart','isHiddenPart',body+'\nreturn projectAgentTimeline;')(()=>false,part=>part.data?.state==='settled');
  for(const mode of ['text','image']){
    exercise(project,false,mode);exercise(project,true,mode);
    console.log('PASS:',renderer,mode,'old slot reproduced, new slot follows input, late settle, repeated bursts, final history');
  }
}
