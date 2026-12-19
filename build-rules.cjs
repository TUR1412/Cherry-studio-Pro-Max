'use strict';
// Rebuild the embedded rules against the pinned official Windows 2.2.8 archive.
const fs=require('node:fs'),path=require('node:path');
const {unpack,sha,plan}=require('./modules/archive.cjs');
const {changeService,changeCaller}=require('./modules/health.cjs');
const {changeDrawer}=require('./modules/drawer.cjs');
const {changeDefaults,changeGeneral,changeStatusBlock,changeStatusSchema}=require('./modules/settings.cjs');
const {changeRetry}=require('./modules/retry.cjs');
const id='743976864fbfd5abe28196dbcd7670aed1f8a7bbc38b25917c079bf245c7fe5a';
const stock=fs.readFileSync(require('./modules/archive.cjs').stockFile(process.argv[2]));
if(sha(stock)!==id)throw Error('original');
const source=unpack(stock),test=plan(stock);
console.log('Expected V3.5.5 artifact:',test.hash);
const parts=[];
const general=[...test.changes.keys()].find(p=>p.includes('/general-'));
const pref=source.text(general).split('\n').find(t=>/^import .* as usePreference,/.test(t));
const prefName=pref.match(/usePreference-[\w-]+\.js/)[0];
function normalize(code){return code.replace(/\$\d+/g,'_').replace(/-\w+\.js/g,'-chunk.js')}
for(const [name,data] of test.changes){
  const src=source.text(name), target=data.toString();
  const prefix=name==='out/main/main.js'?name:name.replace(/-[\w-]+\.js$/,'-');
  let work=src, title='用户偏好';
  const rules=[],guards=[];
  function sub(from,to,count){
    if(work.split(from).length!==count+1)throw Error('ambiguous '+from.slice(0,24));
    rules.push({from,to,count});work=work.split(from).join(to);
  }
  function once(input,from,to){
    if(input===work)sub(from,to,1);
    if(input.split(from).length!==2)throw Error('expected unique source');
    return input.replace(from,()=>to);
  }
  function guard(from,to){const a=src.indexOf(from),b=src.indexOf(to,a+1);if(a<0||b<a)throw Error('guard '+from);guards.push({from,to,hash:sha(normalize(src.slice(a,b)))})}
  if(name==='out/main/main.js'){
    title='主程序与智能体';
    guard('var AddProviderApiKeySchema = zod.strictObject({','"/providers/:id/order": {');
    guard('this.ipcHandle(require_LoggerService.IpcChannel.Preference_Set, async (event, key, value)', 'this.ipcHandle(require_LoggerService.IpcChannel.Preference_GetMultipleRaw,');
    guard('async checkModel(request, options) {','async resolveTransportFor(');
    guard('function createCallerRetryWrap(','function createCaptureContext(');
    guard('case "input-state":','case "steer-boundary":');
    guard('deliverRuntimeChunk(entry, chunk) {','enqueueTurnChunk(turn, chunk) {');
    guard('var ReplyLedger = class ReplyLedger {','// src/main/ai/agentSession/RootMessageProjection.ts');
    guard('var PreferenceSeeder = class','// src/main/data/db/seeding/seeders/presetProviderSeeder.ts');
    guard('const onFailure = request.requestOptions?.onModelTransportFailure;','async streamSdkText(request, signal, extraFeatures, reportTransportFailure) {');
    guard('streamSimple: (model, context, options) => {','const result = await stream.result();');
    guard('const result = await stream.result();','output.result().then((message) => {');
    guard('function gatewayPromptOptions(request, usageContext, idleTimeoutMs = GATEWAY_STREAM_IDLE_TIMEOUT_MS) {','// src/main/features/apiGateway/objectStream.ts');
    guard('async function processObjectMessage(config, createAdapter) {','await startup;');
    guard('transportRetry: (message, state) => require_streamManager.planModelTransportRetry','telemetry: require_observability.createPiTelemetry');
    guard('async streamSdkText(request, signal, extraFeatures, reportTransportFailure) {','const agent = new require_streamManager.Agent({');
    guard('async generateTextWithMode(request, extraFeatures, mode, onTextDelta) {','const mediaCapabilities = require_streamManager.resolveMediaCapabilities(model);');
    const final=changeCaller(changeDefaults(src,once),once);
    const from='apiKeyFallbacks,\n\t\t\t\tretryPolicy,';
    sub(from,from+'\n\t\t\t\tcherryProvider:provider.id,cherryEndpoint:require_streamManager.getReplayEndpoint(endpointType,sdkConfig),cherrySelected:endpointType,\n\t\t\t\tcherryReceipt: request.apiKeyOverride === void 0 ? credentialReceipt : undefined,',2);
    if(work!==final)throw Error('caller');
  }else if(prefix.endsWith('AgentSessionMessageService-')){
    guard('function serializeNestedProviderErrorAtDepth(value, depth) {','function serializeNestedProviderError(value) {');
    title='智能体预览消息';guard('var RetryPartDataSchema = ','var ComposerMessageFileTokenPayloadSchema = ');changeStatusSchema(src,once);
  }else if(prefix.endsWith('useMessageActivityState-')||prefix.endsWith('useMessageListRenderConfig-')){
    guard('var MessageErrorInfo = ({ partId, error, message }) => {','var ErrorBlock_default =');
    title='实时预览与错误提示';guard('var RetryStatusBlock = ({ data }) => {','var RetryStatusBlock_default =');changeStatusBlock(src,once);
  }else if(prefix.endsWith('ModelService-')){
    title='服务商设置';guard('resolveApiKey(providerId, override) {','var providerService = new ProviderService();');changeService(src,once);
  }else if(prefix.endsWith('/useProvider-')){
    title='密钥批量操作';guard('function useProviderMutations(providerId) {','function useProviderAuthConfig(providerId) {');
    require('./modules/key-batch.cjs').changeKeyMutations(src,once);
  }else if(prefix.endsWith('/ModelList-')){
    title='密钥检查与结果';
    guard('function ModelListHealthProvider(','function useModelListHealthRun(');
    guard('function ApiKeyCheckResults(','function ModelCheckStatus(');
    guard('function ApiKeySelectField(','function ModelCheckDialog(');
    guard('function ModelCheckDialog() {','function ProviderModelCheck(');
    require('./modules/check-scope.cjs').changeCheckScope(require('./modules/check-panel.cjs').changeCheckPanel(src,once,pref),once);
  }else if(prefix.endsWith('/ProviderSettings-')){
    guard('function ProviderList({ selectedProviderId, filterModeHint, onSelectProvider, onCustomProviderCreated }) {','// src/renderer/pages/settings/ProviderSettings/hooks/providerSetting/useProviderEnable.ts');
    guard('var ENDPOINT_TYPE_LABEL_KEYS = {','// src/renderer/pages/settings/ProviderSettings/ConnectionSettings/ApiHost.tsx');
    title='密钥管理界面';guard('function ProviderApiKeyListDrawer(','// src/renderer/pages/settings/ProviderSettings/ConnectionSettings/AuthenticationSectionContent.tsx');require('./modules/key-batch.cjs').changeBatchView(changeDrawer(src,once,pref),once);
  }else if(name===general){
    title='通用设置';guard('id: "setting-general-retry-enabled"','checked: retryBackoffEnabled,');changeGeneral(src,once);
  }else if(prefix.endsWith('/streamManager-')){
    title='模型重试与流式处理';
    guard('function serializeError(error) {','// src/main/ai/runtime/aiSdk/loop/localToolTerminalOutcome.ts');
    guard('function createRetryableWrap(options) {','// src/main/ai/runtime/aiSdk/retry/retryPolicy.ts');
    guard('function readRetryPolicy() {','// src/main/core/window/types.ts');
    guard('var RetryableLanguageModel = class','// node_modules/.pnpm/ai-retry@');
    guard('function resolveApiKeyFallbacks(apiKeys, credentialReceipt, apiKeyOverride) {','// src/main/ai/runtime/aiSdk/retry/buildFallbackModels.ts');
    guard('function createModelRetryEvents(publish, diagnosticContext, signal) {','// src/main/ai/runtime/aiSdk/retry/createRetryableWrap.ts');
    changeRetry(src,once);
  }else changeDefaults(src,once);
  if(work!==target)throw Error('incomplete '+prefix);
  parts.push({prefix,title,stock:sha(src),updated:sha(target),rules,guards});
}
fs.writeFileSync(path.join(__dirname,'Rules.json'),JSON.stringify({parts,prefName}));
console.log('Verified '+parts.length+' modules, '+parts.reduce((n,p)=>n+p.rules.length,0)+' edits, '+parts.reduce((n,p)=>n+p.guards.length,0)+' compatibility checks.');
