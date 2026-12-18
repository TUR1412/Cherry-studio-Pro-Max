'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {stockFile,unpack,sha}=require('./modules/archive.cjs');
const source=unpack(fs.readFileSync(stockFile(process.argv[2])));
const {parts}=require('./Rules.json');
function get(name,apply=true){
  const prefix=name==='main'?'out/main/main.js':'out/'+(['AgentSessionMessageService','streamManager','ModelService'].includes(name)?'main/':'renderer/assets/')+name+'-';
  const part=parts.find(p=>p.prefix===prefix);
  const paths=[...source.files.keys()].filter(p=>p.startsWith(prefix)&&p.endsWith('.js')&&(!part||sha(source.text(p))===part.stock));
  assert.equal(paths.length,1,'Expected one pinned asset: '+name);
  let code=source.text(paths[0]);
  if(!apply||!part)return code;
  for(const r of part.rules){assert.equal(code.split(r.from).length,r.count+1);code=code.split(r.from).join(r.to)}
  assert.equal(sha(code),part.updated);return code;
}
module.exports={get};
