'use strict';
// Set a position in Cherry's existing per-provider rotation. Never take over
// resolveApiKey, make a model call, rewrite a list or keep a second cursor.
function cherryStartCandidate(service, providerId, id, ordinal) {
  assertManagedCherryProviderMutationAllowed(providerId,'position API key rotation');
  if (typeof id !== 'string' || !id || id.length > 512 || !Number.isSafeInteger(ordinal) || ordinal < 1) return null;
  const keys=service.getApiKeys(providerId), entry=keys[ordinal-1];
  if (entry?.id!==id || entry.isEnabled!==true || !entry.key) return null;
  const auth=service.getAuthConfig(providerId);
  if (auth?.type && auth.type!=='api-key') return null;
  const flags=require_Application.application.get('PreferenceService').get('chat.retry.local_health_v2');
  if (!Array.isArray(flags) || flags.some(f=>f?.p===providerId && f.k===id && f.historical!==true)) return null;
  const enabled=keys.filter(k=>k.isEnabled);
  if (keys.some(k=>typeof k.id!=='string'||!k.id) || new Set(keys.map(k=>k.id)).size!==keys.length) return null;
  const index=enabled.indexOf(entry), predecessor=enabled[(index+enabled.length-1)%enabled.length];
  const crypto=require('node:crypto');
  const secret=cherryStartCandidate.secret??=crypto.randomBytes(32);
  const proof=crypto.createHmac('sha256',secret).update(JSON.stringify([providerId,id,ordinal,entry.label,entry.key,predecessor.id])).digest('hex');
  return {entry,proof,previous:predecessor.id};
}
function cherryStartRotation(service,providerId,plan){
  if(!plan||Object.keys(plan).length!==3||typeof plan.proof!=='string'||!/^[a-f0-9]{64}$/.test(plan.proof))return {changed:false};
  const checked=cherryStartCandidate(service,providerId,plan.id,plan.ordinal);
  if(!checked||checked.proof!==plan.proof)return {changed:false};
  // Cherry increments LAST USED before selecting. The first key follows the last.
  require_Application.application.get('CacheService').set(rotationCacheKey(providerId),checked.previous);
  const prefs=require_Application.application.get('PreferenceService'),name='chat.retry.local_start_marks_v1';
  try{
    const marks=prefs.get(name)??[];
    if(!Array.isArray(marks))throw Error();
    const next=marks.filter(mark=>mark?.p!==providerId);
    next.push({p:providerId,k:plan.id,at:Date.now()});
    return Promise.resolve(prefs.set(name,next)).then(()=>({changed:true}),()=>({changed:true,unsaved:true}));
  }catch{return {changed:true,unsaved:true}}
}
module.exports={cherryStartCandidate,cherryStartRotation};
