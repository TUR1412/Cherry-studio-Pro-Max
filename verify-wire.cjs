'use strict';
// Only bundled endpoint selectors & early error converters. No provider, DB or network.
const assert=require('node:assert/strict');
const fs=require('node:fs'),arc=require('./modules/archive.cjs');
const stock=arc.unpack(fs.readFileSync(arc.stockFile(process.argv[2])));
const get=name=>stock.text([...stock.files.keys()].find(f=>f.startsWith('out/main/'+name+'-')));
const s=get('streamManager'),sdk=get('ai-sdk-openai');
const fn=(src,head)=>{const p=src.indexOf(head);assert(p>=0,head);const q=src.indexOf('\n}',p);assert(q>p);return src.slice(p,q+2)+'\n'};
const chat='openai-chat-completions',responses='openai-responses';
const typ={OPENAI_CHAT_COMPLETIONS:chat,OPENAI_RESPONSES:responses};
const env={require_model:{ENDPOINT_TYPE:typ},appProviderIds:{'openai-compatible':'openai-compatible','open-responses':'open-responses','openai':'openai','openai-chat':'openai-chat'},ENDPOINT_FALLBACK_ORDER:[chat,responses],resolveGatewayRoute:(_p,model)=>model.gateway,require_gatewayChatRouting:{resolveDmxapiChatRoute:()=>({endpointType:chat})}};
const policy=new Function(...Object.keys(env),['getBaseUrl','resolveEffectiveEndpoint','resolveProviderVariant','resolveAiSdkProviderId','getReplayEndpoint'].map(k=>fn(s,'function '+k+'(')).join('\n')+'return {resolveEffectiveEndpoint,resolveAiSdkProviderId,getReplayEndpoint}')(...Object.values(env));
const provider={defaultChatEndpoint:chat,endpointConfigs:{[chat]:{baseUrl:'https://one.invalid'},[responses]:{baseUrl:'https://two.invalid'}}};
const choose=(model,preferred)=>policy.resolveEffectiveEndpoint(provider,model,preferred);
const both={endpointTypes:[responses,chat]};
assert.equal(choose(both).endpointType,responses);assert.equal(choose(both,chat).endpointType,chat);
assert.equal(choose({gateway:{endpointType:responses}}).endpointType,responses);
assert.equal(choose({}).endpointType,chat);assert.equal(choose({endpointTypes:[responses]},chat).endpointType,responses);
assert.equal(policy.resolveAiSdkProviderId(provider,chat),'openai-compatible');assert.equal(policy.resolveAiSdkProviderId(provider,responses),'open-responses');
provider.endpointConfigs[chat].adapterFamily='openai';assert.equal(policy.resolveAiSdkProviderId(provider,chat),'openai-chat');
delete provider.endpointConfigs[responses];assert.equal(choose(both).endpointType,responses);assert.equal(choose(both).baseUrl,'https://one.invalid');
assert.equal(policy.getReplayEndpoint(responses,{providerId:'dmxapi'}),chat);assert.equal(policy.getReplayEndpoint(responses,{providerId:'open-responses'}),responses);
const bundled=require('./modules/retry.cjs').changeRetry(s,arc.once);
assert.equal(arc.sha(bundled),require('./Rules.json').parts.find(p=>p.prefix.endsWith('/streamManager-')).updated);
const helpers=bundled.slice(bundled.indexOf('function cherryRetryCodes('),bundled.indexOf('function rememberFallback('));
const api=new Function(helpers+'\nreturn {cherryBaseFailure,cherryDecision,cherryWireHint};')();
const parse=new Function('APICallError',sdk.slice(sdk.indexOf('function createOpenAIProviderStreamError$1('),sdk.indexOf('function convertOpenAIChatUsage$1('))+'return {early:createOpenAIStreamError$1,late:createOpenAIProviderStreamError$1};')(class extends Error{constructor(o){super(o.message);Object.assign(this,o)}});
const frame={type:'response.failed',response:{error:{code:'invalid_request',message:'demo requires Responses for tool calls; this account only supports Chat Completions'}}};
for(const [e,path] of [[parse.early({frame,url:'https://provider.invalid/v1/responses?private=fake'}),'responses'],[parse.late(frame),'responses-event']]){
  assert.equal(e.statusCode,400);assert.equal(e.isRetryable,false);assert.equal(api.cherryDecision(e,api.cherryBaseFailure(e),[],[],''),'tool-route');assert.equal(api.cherryWireHint(e),path);
}
console.log('PASS: stock endpoint precedence, missing base fallback, provider variants, replay override, SDK early/late response.failed (400 / isRetryable:false) and enum hints');
