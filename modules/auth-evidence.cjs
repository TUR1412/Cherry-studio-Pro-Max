'use strict';
// Only direct service fields qualify. Never infer account state from a quoted
// upstream, historical attempt, trace, request, header, or translated title.
function cherryAuthEvidence(e){
  if(!e || typeof e!=='object'||e.errorSource==='local'||Number(e.statusCode??e.status)!==401||e.name==='AbortError')return;
  const safe={USER_INACTIVE:'inactive',USER_DISABLED:'inactive',USER_DEACTIVATED:'inactive',USER_BANNED:'banned',USER_SUSPENDED:'suspended',ACCOUNT_INACTIVE:'inactive',ACCOUNT_DISABLED:'inactive',ACCOUNT_DEACTIVATED:'inactive',ACCOUNT_SUSPENDED:'suspended',ACCOUNT_BANNED:'banned'};
  const texts=[],codes=[],seen=new Set();let conflict=false;
  function inspect(o,level){
    if(o==null||level>3||seen.size>12)return;
    if(typeof o==='string'){
      if(o.length>16384){conflict=true;return}
      if(/^\s*\{/.test(o)){try{inspect(JSON.parse(o),level+1)}catch{conflict=true}}
      else if(o.trim())texts.push(o.trim().slice(0,480));
      return;
    }
    if(typeof o!=='object'||seen.has(o)||Array.isArray(o))return;
    seen.add(o);
    if(o.status!=null&&o.statusCode!=null&&String(o.status)!=='failed'&&Number(o.status)!==Number(o.statusCode))conflict=true;
    const status=o.statusCode??o.status;
    if(status!=null && String(status)!=='401' && String(status)!=='failed')conflict=true;
    if(o.scope!=null&&!/^(?:key|api[_-]?key|user)$/i.test(String(o.scope)))conflict=true;
    if(o.errorSource==='local'||o.providerExecuted||o.toolName||o.promptFeedback||o.finishReason==='content-filter')conflict=true;
    for(const field of ['code','errorCode','error_code']){
      if(typeof o[field]==='string'&&o[field].length<80)codes.push(o[field].trim().toUpperCase());
    }
    if(typeof o.type==='string'&&/policy|safety|permission|organi[sz]ation|region|quota|oauth|billing|proxy|gateway|content_filter/i.test(o.type))conflict=true;
    if(typeof o.message==='string')inspect(o.message,level+1);
    if(o.cause!=null||o.lastError!=null||o.originalError!=null)conflict=true;
    if(o.error)inspect(o.error,level+1);
    if(o.type==='response.failed'&&o.response?.error)inspect(o.response.error,level+1);
  }
  inspect(e,0);inspect(e.data,0);inspect(e.responseBody,0);
  if(conflict||e.cause!=null||e.lastError!=null||e.errors!=null||e.originalError!=null||e.providerErrorCategory&&e.providerErrorCategory!=='auth'&&e.providerErrorCategory!=='unknown')return;
  const msg=texts.join(' ');
  if(/(?:gateway|upstream|downstream|prior error|previous|forbidden|permission|oauth|token expired|organi[sz]ation|tenant|workspace|project|billing|region|policy|content[_ -]?filter|safety|blocked by|proxy|not banned|not disabled|上游|中转|代理|组织|项目|区域|风控|策略|权限|余额|引述|此前|上次)/i.test(msg))return;
  const names=codes.filter(c=>Object.hasOwn(safe,c));
  const kinds=new Set(names.map(c=>safe[c]));
  for(const s of texts){
    const t=s.replace(/[。.!！]$/,'').trim();
    if(/^(?:user account is not active|(?:this |the )?user(?: account)? (?:is |has been )?(?:inactive|disabled|deactivated)|(?:该)?用户(?:账户|账号)?(?:未激活|非活跃|处于未激活状态|已(?:被)?禁用|已(?:被)?停用))$/i.test(t))kinds.add('inactive');
    if(/^(?:(?:this |the )?user(?: account)? (?:is |has been )?banned|(?:该)?用户(?:账户|账号)?已(?:被)?封禁)$/i.test(t))kinds.add('banned');
    if(/^(?:(?:this |the )?user(?: account)? (?:is |has been )?suspended|(?:该)?用户(?:账户|账号)?已(?:被)?暂停)$/i.test(t))kinds.add('suspended');
  }
  if(kinds.size!==1||codes.some(c=>!Object.hasOwn(safe,c)&&!['401','UNAUTHORIZED','AUTHENTICATION_ERROR','AUTH_ERROR','UNAUTHENTICATED'].includes(c)))return;
  if(texts.some(s=>/\b(?:is active|not (?:suspended|deactivated|inactive)|invalid api key|revoked|expired|missing key)\b/i.test(s)))return;
  const kind=[...kinds][0];
  return {kind,code:names[0]||'ACCOUNT_STATUS',detail:texts.some(s=>/^User account is not active[.!]?$/i.test(s))?'not-active':undefined};
}
function cherryObserveAuth(health,receipt,error,probe=false){
  if(!health||!receipt||!error)return;
  try{
    const current=getTerminalModelError(error);
    if(Number(current?.statusCode??current?.status)!==401||current.errorSource==='local'||current.name==='AbortError')return;
    const f=cherryBaseFailure(current);
    if(f.policy||f.facts.quoted||f.facts.relay||f.facts.untrustedCause||f.facts.hardQuota||f.facts.sharedBilling)return;
    const result=f.facts.accountState;
    if(result){health.fail(receipt,result.kind,401,{code:result.code,detail:result.detail,source:probe?'check':'request'});return}
    const reason=cherryVerdictText(f,401);
    if(reason==='blocked'&&probe){health.fail(receipt,'blocked',401,{source:'check'});return}
    if(reason==='invalid'&&probe)health.fail(receipt,'invalid',401,{source:'check'});
    health.note401?.(receipt,reason==='invalid'?'invalid':'auth',probe);
  }catch{}
}
module.exports={cherryAuthEvidence,cherryObserveAuth};
