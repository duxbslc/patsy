import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import vm from "node:vm"

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8")
const section=(from,to)=>html.slice(html.indexOf(from),html.indexOf(to,html.indexOf(from)))
const source=section("function sameRecord(","function persistBudget(")+
  section("function persistBudget(","function saveCloudLocal(")+
  section("async function syncBudget(","function cloudPanel(")
const row=(amount,note="")=>({"tx/test":{amount,note}})
const base=row(10), updated=row(20), edited=row(10,"новая")
const json=x=>JSON.parse(JSON.stringify(x))
const disk=new Map()
let server=updated, writes=0, choice=null, fail=false, stale=false, duringSave
function start(copy){
  const ctx=vm.createContext({
    session:{user:{id:"test"},expires_at:Infinity},navigator:{onLine:true},cloneRecord:json,
    budgetCopy:copy,syncing:false,cfg:{mode:"month"},cloudMessage:"",clearTimeout,syncTimer:null,
    window:{prompt:()=>choice},copyKey:id=>id,localStorage:{setItem:(k,v)=>disk.set(k,v)},
    render(){},setStatus(){},applyCloudRecords(){},scheduleSync(){},
    async cloudRequest(path,body){
      if(fail)throw Error("offline")
      if(!body)return [{records:json(server),revision:1}]
      writes++
      if(stale){stale=false;return false}
      server=json(body.payload)
      duringSave?.(ctx)
      return true
    }
  })
  vm.runInContext(source,ctx)
  return ctx
}
let app=start({base,local:edited})
for(const [a,b] of [[updated,edited],[edited,updated]]){
  assert.deepEqual(json(app.mergeChanges(base,a,b)),row(20,"новая"))
}
assert.equal(app.sameRecord({a:1,b:2},{b:2,a:1}),true)
const transfer=(acc,to)=>({"tx/test":{type:"tr",acc,to}})
for(const [a,b] of [[transfer("C","B"),transfer("A","C")],[transfer("A","C"),transfer("C","B")]]){
  choice=null
  assert.throws(()=>app.mergeChanges(transfer("A","B"),a,b),e=>e.conflict)
  choice="1"
  assert.deepEqual(json(app.mergeChanges(transfer("A","B"),a,b)),a)
}
for(const [a,b] of [[{},edited],[edited,{}],[updated,row(30)]]){
  choice=null
  assert.throws(()=>app.mergeChanges(base,a,b),e=>e.conflict)
  for(const [key,expected] of [["1",a],["2",b]]){
    choice=key
    assert.deepEqual(json(app.mergeChanges(base,a,b)),expected)
  }
}
choice=null
app.persistBudget()
fail=true
await app.syncBudget()
assert.equal(writes,0)
app=start(JSON.parse(disk.get("test")))
fail=false
stale=true
await app.syncBudget()
assert.deepEqual(app.budgetCopy.local,edited)
duringSave=ctx=>{ctx.budgetCopy.local=row(10,"ещё новее")}
await app.syncBudget()
assert.deepEqual(server,row(20,"новая"))
assert.deepEqual(json(app.budgetCopy.local),row(20,"ещё новее"))
duringSave=null
await app.syncBudget()
await app.syncBudget()
assert.equal(writes,3)
assert.deepEqual(server,row(20,"ещё новее"))
app=start({base,local:row(30)})
await app.syncBudget()
assert.equal(writes,3)
assert.match(app.cloudMessage,/Конфликт/)
choice="2"
await app.syncBudget()
assert.deepEqual(json(app.budgetCopy.local),server)
console.log("Sync passed: merge, deletion, cancellation, retry, restart and concurrent edits")
