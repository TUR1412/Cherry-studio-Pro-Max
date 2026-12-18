'use strict';
// Storage and the live row patcher key retry parts by ID. Rotate the transient
// ID only on a placed input, never on every text delta or retry attempt.
function cherryPlacedInput(entry,pos){
  const boundaries=cherryPlacedInput.boundaries??=new WeakMap();
  if(Number.isSafeInteger(pos)&&pos>0)boundaries.set(entry,pos);
}
function cherryInputPreview(entry,turn,chunk){
  if(chunk.type!=='data-retry'||chunk.id!=='retry'||!['preview','retrying','settled'].includes(chunk.data?.state))return chunk;
  const ids=cherryInputPreview.ids??=new WeakMap();
  let active=ids.get(turn);
  const settled=chunk.data.state==='settled';
  // A late settle belongs to the previous slot, even if the user has already
  // inserted a new message. A repeated settle must not allocate a fresh slot.
  if(!active||(!active.live&&!settled)){
    const pos=cherryPlacedInput.boundaries?.get(entry);
    active={id:pos?'retry:input:'+pos:'retry',live:true};
    ids.set(turn,active);
  }
  active.live=!settled;
  return active.id===chunk.id?chunk:{...chunk,id:active.id};
}
function changeInputPreview(code,once){
  const ledger='var ReplyLedger = class ReplyLedger {';
  code=once(code,ledger,[cherryPlacedInput,cherryInputPreview].map(fn=>fn.toString()).join('\n')+'\n'+ledger);
  const placed='if (pos !== void 0) timeline.lastPos = pos;';
  code=once(code,placed,'if (pos !== void 0) { timeline.lastPos = pos; cherryPlacedInput(entry,pos); }');
  const before='if (chunk.type !== "message-metadata") {';
  return once(code,before,'if(chunk.type==="data-retry")chunk=cherryInputPreview(entry,turn,chunk);\n\t\t'+before);
}
module.exports={changeInputPreview};
