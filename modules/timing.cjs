'use strict';
// Emitted into the main-process wrapper. Only consult whitelisted response fields.
// All durations and deadlines at this boundary are milliseconds. No wall-clock sleep here.
function cherryRetryTiming(err,facts,now){
  let floor=0,keyOnly=false,shared=!!facts.sharedBilling||!!facts.nestedRate;
  const seen=new Set();
  const extend=ms=>{if(ms>0)floor=Math.max(floor,ms)};
  const factor=unit=>/^(?:ms|millisecond|毫秒)/.test(unit)?1:/^(?:s|秒)/.test(unit)?1000:/^(?:m|分)/.test(unit)?60000:/^(?:h|小时)/.test(unit)?3600000:86400000;
  // Consume adjacent units (1m30s, 1 minute and 30 seconds, 1 分 30 秒).
  // A bounded, forward-only parser prevents an unrelated duration later in the response being added.
  function duration(raw,strict=false){
    const s=raw.toLowerCase().slice(0,220);
    let total=0,i=0;
    const parts=/\s*(?:,\s*|and\s+|又\s*)?(\d+(?:\.\d+)?)\s*(milliseconds?|ms|seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d|毫秒|秒|分钟|分|小时|天)(?![a-z])/y;
    for(let j=0;j<6;j++){
      parts.lastIndex=i;
      const match=parts.exec(s);
      if(!match)break;
      total+=Number(match[1])*factor(match[2]);i=parts.lastIndex;
    }
    return {ms:strict&&s.slice(i).trim()?0:total,end:i};
  }
  function time(value,reset=false){
    if(value&&typeof value==='object'){
      const sec=String(value.seconds??''),ns=String(value.nanos??0);
      return /^\d+$/.test(sec)&&/^\d{1,9}$/.test(ns)?Number(sec)*1000+Number(ns)/1e6:0;
    }
    if(typeof value!=='number'&&typeof value!=='string')return 0;
    const s=String(value).trim();if(!s||s.length>220)return 0;
    if(/^\d+(?:\.\d+)?$/.test(s)){
      const n=Number(s);return reset&&n>=1e9?Math.max(0,(n>=1e12?n:n*1000)-now):n*1000;
    }
    if(/^[a-z]{3},|^\d{4}-\d\d-\d\d/i.test(s)){
      const date=Date.parse(s);return Number.isFinite(date)?Math.max(0,date-now):0;
    }
    return duration(s,true).ms;
  }
  function parseBody(v,depth){
    if(typeof v!=='string'||v.length>32768||depth>6||seen.size>=32)return;
    const plain=v.trim();
    const envelope=/^(?:(?:error|streamerror|ai_apicallerror)\s*:\s*)?(?:api error\s*\([45]\d\d\)|http\s+[45]\d\d|[45]\d\d)\s*:\s*/i;
    const localized=/\(cherry-gateway\/[\w.-]+\s+(api error\s*\([45]\d\d\):\s*\{[\s\S]*\})\)\s*$/i.exec(plain);
    const body=(localized?.[1]??plain).replace(envelope,'');
    if(body[0]!=='{'&&body[0]!=='[')return;
    try{visit(JSON.parse(body),depth)}catch{}
  }
  function visit(o,depth){
    if(!o||depth>6||seen.size>=32)return;
    if(typeof o==='string')return parseBody(o,depth+1);
    if(typeof o!=='object'||seen.has(o))return;
    seen.add(o);
    if(Array.isArray(o)){for(const v of o.slice(0,8))visit(v,depth+1);return}
    const source=o.responseHeaders;
    if(source&&typeof source==='object'){
      const h=Object.create(null);
      for(const [key,value] of typeof source.entries==='function'?source.entries():Object.entries(source)){
        const name=String(key).toLowerCase();
        if(!/^(?:retry-after(?:-ms)?|(?:x-)?rate-?limit-(?:reset|remaining|scope)(?:-requests|-tokens)?)$/.test(name))continue;
        h[name.replace('rate-limit-','ratelimit-')]=value;
      }
      extend(time(h['retry-after']));
      if(/^\d+(?:\.\d+)?$/.test(String(h['retry-after-ms']??'')))extend(Number(h['retry-after-ms']));
      const objectCode=[o.code,o.type,o.error_code,o.errorCode].filter(x=>typeof x==='string').join(' ').toLowerCase();
      const isRate=facts.nestedRate||o.status===429||o.statusCode===429||facts.status===429||/rate[_ -]?limit|too[_ -]many[_ -]requests/.test(objectCode);
      if(isRate){
        for(const prefix of ['ratelimit-','x-ratelimit-']){
          const scope=h[prefix+'scope'];
          if(scope!=null){if(/^(?:api[-_ ]?key|key|credential)$/i.test(String(scope).trim()))keyOnly=true;else shared=true}
          for(const suffix of ['','-requests','-tokens']){
            if(Number(h[prefix+'remaining'+suffix])>0)continue;
            extend(time(h[prefix+'reset'+suffix],true));
          }
        }
      }
    }
    for(const key of ['retry_after','retryAfter','retryDelay','retry_after_seconds','retryAfterSeconds'])extend(time(o[key]));
    for(const key of ['retry_after_ms','retryAfterMs','retryDelayMs'])if(/^\d+(?:\.\d+)?$/.test(String(o[key]??'')))extend(Number(o[key]));
    if(facts.status===429||facts.nestedRate||/rate[_ -]?limit|too[_ -]many[_ -]requests/i.test([o.code,o.type,o.error_code,o.errorCode].filter(x=>typeof x==='string').join(' ')))for(const key of ['reset_at','resetAt','rate_limit_reset','retry_at'])extend(time(o[key],true));
    if(o.type==='response.failed'&&o.response?.error)visit(o.response.error,depth+1);
    for(const name of ['message','errorMessage','responseBody','details','data','error','cause','lastError','innererror','inner_error'])visit(o[name],depth+1);
  }
  visit(err,0);
  const text=facts.text;
  const marker=/\b(?:try again (?:in|after)|retry (?:after|in)|retry-after(?:\s*[:=])?|please wait)\s*[:=]?\s*(?=\d)/gi;
  for(const hit of text.matchAll(marker)){
    const tail=text.slice(hit.index+hit[0].length,hit.index+hit[0].length+220);
    const span=duration(tail);
    if(span.end){extend(span.ms);continue}
    const n=/^(\d+(?:\.\d+)?)(?=$|[\s.,;，。)\]}])/.exec(tail);
    if(n&&(facts.status===429||/retry-after/i.test(hit[0]))&&!/^\d+\s*(?:requests?|tokens?|attempts?|times?)\b/i.test(tail))extend(time(n[1]));
  }
  for(const hit of text.matchAll(/(\d+(?:\.\d+)?\s*(?:毫秒|分钟|分|秒|小时|天)(?:\s*\d+(?:\.\d+)?\s*(?:毫秒|分钟|分|秒|小时|天)){0,4})\s*后(?:再试|重试|再请求)/g))extend(duration(hit[1]).ms);
  if(/(?:shared|organi[sz]ation|workspace|project|per[_ -]?(?:ip|user)|account[_ -]?(?:wide|level|quota|billing|spend|usage)|(?:账户|账号|组织|项目).{0,12}(?:共享|统一|全局)|(?:共享|全局|组织|项目).{0,12}(?:账户|账号|额度|配额))/.test(text))shared=true;
  return {floor:Math.ceil(floor),keyOnly:(keyOnly||!!facts.keyScope)&&!shared,shared};
}
module.exports={cherryRetryTiming};
