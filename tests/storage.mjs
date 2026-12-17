import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const source=readFileSync(new URL("../index.html",import.meta.url),"utf8");
function section(start,end){
  const i=source.indexOf(start),j=source.indexOf(end,i);
  assert.ok(i>=0&&j>i,start);
  return source.slice(i,j);
}
const runtime=new Function("Store","localStorage","uid",`
  const hasCloud=true,TG={initDataUnsafe:{user:{id:42}}},window={addEventListener(){}};
  const CHUNK=100,pad=n=>String(n).padStart(2,"0"),setTimeout=()=>0,clearTimeout=()=>{};
  const setStatus=()=>{},budgetCopy=null;
  ${section("function unpackHead","/* ================= model")}
  ${section("const DEFAULT_CFG","const mkey=")}
  ${section("const cloneRecord=","function persistBudget")}
  ${section("const journalKey=","function setStatus")}
  return {loadStorage,flushStorage,writeBlob,readBlob,saveBlob,
    state:()=>({journal,pending,storageError,months})};
`);
const key="m202604",head=key+"_0";
const row=(id,note="")=>[id,1,"e",123,"","card","",note];
const original={x:[row("old")]};
const added={x:[...original.x,row("new","a".repeat(300))]};
const remote={cfg_0:'1|{"accounts":[]}',[head]:"1|"+JSON.stringify(original)};
const local=new Map();
let serial=0,fail="",lostAck=false;
function restart(){
  return runtime({
    async keys(){return Object.keys(remote)},
    async getMany(keys){return Object.fromEntries(keys.map(k=>[k,remote[k]||""]))},
    async set(k,v){
      if(fail&&k.endsWith(fail))throw Error("offline");
      remote[k]=v;
      if(k===head&&lostAck)throw Error("ack lost");
    },
    async removeMany(keys){for(const k of keys)delete remote[k]}
  },{setItem:(k,v)=>local.set(k,v),getItem:k=>local.get(k),removeItem:k=>local.delete(k)},()=>"v"+(++serial));
}
async function settled(app){
  for(let i=0;i<100&&app.state().pending;i++)await Promise.resolve();
  assert.equal(app.state().pending,false);
}
let app=restart();
await app.loadStorage();
assert.equal(app.state().months[key][0].id,"old");
for(const suffix of ["_1","_2","_3","_0"]){
  fail=suffix;
  await assert.rejects(app.writeBlob(key,added,remote[head]));
  assert.deepEqual(await app.readBlob(key,remote[head]),original);
}
await app.saveBlob(key,added);
assert.ok(app.state().storageError);
app=restart();
await app.loadStorage();
await settled(app);
assert.equal(app.state().months[key].length,2);
fail="";
remote[head]="1|"+JSON.stringify({x:[...original.x,row("other")]});
lostAck=true;
await app.flushStorage();
assert.ok(app.state().storageError);
lostAck=false;
app=restart();
await app.loadStorage();
await settled(app);
assert.deepEqual(app.state().journal.dirty,{});
assert.deepEqual(app.state().months[key].map(t=>t.id).sort(),["new","old","other"]);
const previous=remote[head];
fail="_2";
await assert.rejects(app.writeBlob(key,{x:[row("next","b".repeat(350))]},previous));
assert.equal(remote[head],previous);
assert.equal((await app.readBlob(key,previous)).x.length,3);
fail="";
await app.saveBlob(key,{x:[]});
assert.deepEqual(await app.readBlob(key,remote[head]),{x:[]});
assert.equal(remote[head],'1|{"x":[]}');
const snapshot={...remote}, backup=[...local];
delete remote.cfg_0;
delete remote[head];
await assert.rejects(restart().loadStorage(),/Previously saved/);
assert.deepEqual([...local],backup);
Object.assign(remote,snapshot);
remote.cfg_0="2|@bad|{}";
await assert.rejects(restart().loadStorage());
assert.equal(remote.cfg_0,"2|@bad|{}");
console.log("Legacy, interrupted writes, restart, concurrent addition, lost acknowledgement, empty month and corruption passed");
