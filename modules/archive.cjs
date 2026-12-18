'use strict';
const crypto = require('node:crypto');
const {spawnSync}=require('node:child_process');
const {changeDefaults,changeGeneral,changeStatusBlock,changeStatusSchema}=require('./settings.cjs');
const {changeRetry}=require('./retry.cjs');
const {changeService,changeCaller}=require('./health.cjs');
const {changeDrawer}=require('./drawer.cjs');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const ensure=(ok,message)=>{if(!ok) throw Error(message)};
function once(source,anchor,value) {
  const i=source.indexOf(anchor);
  ensure(i!==-1 && i===source.lastIndexOf(anchor),'找不到唯一兼容位置：'+anchor.slice(0,60));
  return source.slice(0,i)+value+source.slice(i+anchor.length);
}
function fingerprint(text,from,to,expected) {
  const a=text.indexOf(from), b=text.indexOf(to,a+1);
  ensure(a>=0 && b>a && sha(text.slice(a,b).replace(/\$\d+/g,'_').replace(/-\w+\.js/g,'-chunk.js'))===expected,
    '版本结构已变化，保留原文件。需要适配：'+from);
}
function checkCompatible(runtime,main,ui) {
  fingerprint(runtime,'function createRetryableWrap(options) {','// src/main/ai/runtime/aiSdk/retry/retryPolicy.ts','bf2c668ede538be8ca70291578820d71d46088eb766bac45454f314cc14e5ae3');
  fingerprint(runtime,'function readRetryPolicy() {','// src/main/core/window/types.ts','8fa2251fca97c3ede7ded3e4c046e2a63f57c5250c195d39638803c725fb3b1c');
  fingerprint(runtime,'var RetryableLanguageModel = class','// node_modules/.pnpm/ai-retry@','d15a4dedaab119b3a72e0fdd5c23c01ce5efd069c12e424b14dd380517496041');
  fingerprint(main,'function createCallerRetryWrap(','function createCaptureContext(','76b54de51c65969644220455eada7e26cea353a61c39bbb3b6aa9974297c4c33');
  fingerprint(main,'var PreferenceSeeder = class','// src/main/data/db/seeding/seeders/presetProviderSeeder.ts','6f39344b46d5da8cecb4c2424bb1e63cdaaeed10ff954838c784959a222b97a3');
  fingerprint(ui,'id: "setting-general-retry-enabled"','checked: retryBackoffEnabled,','badca3a9c9df9e8753a563487d78ebe7267d586318d692a6268a2a601dee5df3');
  ensure(main.includes('...gatewayPromptOptions(request, usageContext, config.timeoutMs),\n\t\t\tmaxRetries: 3,'),'智能体网关版本已更改');
}
function syntax(source,isModule) {
  // Cherry 2.2.8 contains 'await using'. Node 22's built-in parser rejects that stock syntax.
  const args=['-e','new Bun.Transpiler({loader:"js"}).transformSync(await Bun.stdin.text());'];
  const r=spawnSync('bun',args,{input:source,encoding:'utf8',windowsHide:true,timeout:25000,cwd:__dirname});
  ensure(!r.error && r.status===0, 'JS 语法检查失败：'+(r.error?.message||r.stderr||'').slice(0,220));
}
function unpack(buf) {
  const offset=buf.readUInt32LE(4)+8, bytes=buf.readUInt32LE(12);
  ensure(buf.readUInt32LE(0)===4 && offset<=buf.length && bytes+16<=offset && offset<80*1024*1024,'不支持的 ASAR 格式');
  const root=JSON.parse(buf.toString('utf8',16,16+bytes));
  const files=new Map();
  function walk(obj,name){
    if(obj.files) for(const [k,v] of Object.entries(obj.files))walk(v,name?name+'/'+k:k);
    else if(!obj.unpacked && obj.offset!=null){
      const pos=offset+Number(obj.offset);
      ensure(Number.isSafeInteger(pos)&&pos>=offset&&Number.isSafeInteger(obj.size)&&obj.size>=0&&pos+obj.size<=buf.length,'错误的文件位置');
      files.set(name,{entry:obj,pos,size:obj.size});
    }
  }
  walk(root,'');
  const read=name=>{const f=files.get(name);ensure(f,'未找到 '+name);return buf.subarray(f.pos,f.pos+f.size)};
  const text=name=>read(name).toString('utf8');
  const meta=JSON.parse(text('package.json'));
  ensure(meta.name==='CherryStudio' && meta.homepage==='https://github.com/CherryHQ/cherry-studio' && /^2\.\d+\.\d+$/.test(meta.version),'仅支持兼容的 Cherry Studio 2.x 正式版');
  return {files,root,read,text,offset,version:meta.version};
}
function plan(original) {
  const {files,root,read,text,offset,version}=unpack(original);
  const find=(pattern,keyword)=>{
    const names=[...files.keys()].filter(n=>pattern.test(n)&&text(n).includes(keyword));
    ensure(names.length===1,'模块缺失或不唯一：'+keyword);return names[0];
  };
  const core='out/main/main.js';
  const runtime=find(/^out\/main\/streamManager-[\w-]+\.js$/,'function readRetryPolicy()');
  const general=find(/^out\/renderer\/assets\/general-[\w-]+\.js$/,'setting-general-retry-enabled');
  const service=find(/^out\/main\/ModelService-[\w-]+\.js$/,'var providerService = new ProviderService();');
  const drawer=find(/^out\/renderer\/assets\/ProviderSettings-[\w-]+\.js$/,'function ProviderApiKeyListDrawer(');
  const prefImport=text(general).split('\n').find(x=>/^import \{ .* as usePreference,.* from "\.\/usePreference-[\w-]+\.js";/.test(x));
  ensure(prefImport,'缺少用户偏好模块');
  fingerprint(text(service),'resolveApiKey(providerId, override) {','var providerService = new ProviderService();','a83b3f700f9f29d85b27cd9d0b3b9ed59cbcd9a34af77f7181e5448c181156eb');
  fingerprint(text(drawer),'function ProviderApiKeyListDrawer(','// src/renderer/pages/settings/ProviderSettings/ConnectionSettings/AuthenticationSectionContent.tsx','4ebedb1c32c6943280f39bd27ff9d6c8847bc7434f7601a475939decd275fa91');
  const changes=new Map();
  checkCompatible(text(runtime),text(core),text(general));
  function replace(name,convert) {
    const f=files.get(name),integrity=f.entry.integrity;
    ensure(integrity?.algorithm==='SHA256'&&integrity.hash===sha(read(name))&&Number.isInteger(integrity.blockSize)&&integrity.blockSize>0,'模块校验失败：'+name);
    const code=convert(text(name),once);
    syntax(code,name.startsWith('out/renderer/'));
    const data=Buffer.from(code),blocks=[];
    for(let n=0;n<data.length;n+=integrity.blockSize) blocks.push(sha(data.subarray(n,n+integrity.blockSize)));
    changes.set(name,data);
    f.entry.size=data.length;integrity.hash=sha(data);integrity.blocks=blocks;
  }
  replace(core,src=>changeCaller(changeDefaults(src,once),once));
  for (const name of [find(/^out\/renderer\/assets\/PreferenceService-[\w-]+\.js$/,'"chat.retry.max_attempts": 3,'),find(/^out\/renderer\/assets\/preferenceSchemas-[\w-]+\.js$/,'"chat.retry.max_attempts": 3,')])replace(name,changeDefaults);
  replace(service,changeService);
  const hook=find(/^out\/renderer\/assets\/useProvider-[\w-]+\.js$/,'function useProviderMutations(providerId) {');
  ensure(text(drawer).includes('from "./'+hook.split('/').pop()+'"'),'密钥管理入口已更改');
  replace(hook,require('./key-batch.cjs').changeKeyMutations);
  replace(drawer,src=>require('./key-batch.cjs').changeBatchView(changeDrawer(src,once,prefImport),once));
  const checks=find(/^out\/renderer\/assets\/ModelList-[\w-]+\.js$/,'function ApiKeyCheckResults(');
  replace(checks,src=>require('./check-scope.cjs').changeCheckScope(require('./check-panel.cjs').changeCheckPanel(src,once,prefImport),once));
  replace(general,changeGeneral);replace(runtime,changeRetry);
  replace(find(/^out\/main\/AgentSessionMessageService-[\w-]+\.js$/,'var RetryPartDataSchema = zod.discriminatedUnion('),changeStatusSchema);
  for (const prefix of ['useMessageActivityState','useMessageListRenderConfig']){
    replace(find(new RegExp('^out/renderer/assets/'+prefix+'-[A-Za-z0-9_-]+[.]js$'),'var RetryStatusBlock = ({ data }) => {'),changeStatusBlock);
  }
  const segments=[];let delta=0,cursor=offset;
  for (const [name,f] of [...files].sort((a,b)=>a[1].pos-b[1].pos||a[1].size-b[1].size)) {
    f.entry.offset=String(f.pos-offset+delta);
    if(!changes.has(name)) continue;
    ensure(f.pos>=cursor,'文件位置重叠');
    const data=changes.get(name);
    segments.push(original.subarray(cursor,f.pos),data);
    cursor=f.pos+f.size;delta+=data.length-f.size;
  }
  segments.push(original.subarray(cursor));
  const json=Buffer.from(JSON.stringify(root));
  const header=Buffer.alloc(16+Math.ceil(json.length/4)*4);
  header.writeUInt32LE(4);header.writeUInt32LE(header.length-8,4);header.writeUInt32LE(header.length-12,8);header.writeUInt32LE(json.length,12);json.copy(header,16);
  const parts=[header,...segments], digest=crypto.createHash('sha256');
  for(const part of parts)digest.update(part);
  return {parts,hash:digest.digest('hex'),version,changes};
}
// The test harness evaluates bundled JS. Verify the exact source before reading any executable code.
function stockFile(explicit){
  const fs=require('node:fs'),path=require('node:path');
  const id='743976864fbfd5abe28196dbcd7670aed1f8a7bbc38b25917c079bf245c7fe5a';
  const requested=explicit||process.env.CHERRY_STOCK_ASAR;
  const local=process.env.LOCALAPPDATA;
  const candidates=requested?[requested]:[local&&path.join(local,'CherryRetry','originals',id+'.asar'),
    ...[local&&path.join(local,'Programs'),process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean).map(dir=>path.join(dir,'Cherry Studio','resources','app.asar'))];
  for(const file of candidates){
    if(!file||!fs.existsSync(file))continue;
    const hash=crypto.createHash('sha256'),fd=fs.openSync(file,'r'),block=Buffer.alloc(1024*1024);
    try{let n;while((n=fs.readSync(fd,block,0,block.length,null))>0)hash.update(block.subarray(0,n))}finally{fs.closeSync(fd)}
    if(hash.digest('hex')===id)return path.resolve(file);
  }
  throw Error('需要原版 Windows x64 2.2.8 app.asar，校验值不符或文件不存在。请设置 CHERRY_STOCK_ASAR。');
}
module.exports={plan,unpack,sha,ensure,once,stockFile};
