'use strict';
// Refresh metadata lazily at the existing retry boundary. Slot zero always
// refers to the original SDK model, even after that credential is replaced.
function cherryLiveKeys(seed, receipt) {
  const source=seed?.cherryLive;
  if(!source || !receipt?.id || receipt!==source.owner)return;
  let version=source.initial, view, sequence=seed.length;
  let slots,ids,ordered;
  // No extra per-key allocation on the normal, unchanged path.
  function refresh(){
    const next=source.version();
    if(version===next && (view || source.current()))return view;
    const list=source.read();
    if(!slots){
      slots=new Map();ids=new Map();ordered=[];
      seed.cherryIds.forEach((id,i)=>{slots.set(id,i);ids.set(i,id);ordered.push(i)});
    }
    const resolvers=new Map(),order=[],ordinals=new Map();
    const primaryCurrent=source.current();
    for(const {id,build} of list){
      let pos=slots.get(id);
      if(pos==null || (pos===0 && !primaryCurrent)){
        pos=++sequence;slots.set(id,pos);ids.set(pos,id);
      }
      if(pos!==0)resolvers.set(pos,rememberFallback(build));
      order.push(pos);ordinals.set(pos,order.length);
    }
    // A retired slot resumes at its surviving successor, not at the same
    // numeric offset in a smaller array. Keep only IDs, not retired models.
    const prior=new Map();
    let successor=ordered.find(pos=>ordinals.has(pos))??order[0];
    for(let i=ordered.length-1;i>=0;i--){
      const pos=ordered[i];
      if(ordinals.has(pos))successor=pos;
      else prior.set(pos,successor);
    }
    ordered=order;version=next;
    view={order,ordinals,resolvers,ids,
      positions(start,stale){
        let first;
        const at=ordinals.get(start);
        const replacement=slots.get(ids.get(start));
        if(stale && ordinals.has(replacement))first=ordinals.get(replacement)-1;
        else if(at)first=at%order.length;
        else first=(ordinals.get(prior.get(start))??1)-1;
        return first?[...order.slice(first),...order.slice(0,first)]:order;
      }
    };
    return view;
  }
  return {refresh,view:()=>view,changed:()=>!!view||version!==source.version()||!source.current()};
}
module.exports={cherryLiveKeys};
