import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

const source = readFileSync(new URL("../Patsy.js",import.meta.url),"utf8")
const AsyncFunction = (async()=>{}).constructor
const store = new Map()
const key = "a".repeat(64)
let clipboard = "patsy:"+key
let network = "ok"
const today = new Date(Date.now()+3*3600000).toISOString().slice(0,10)
async function render(family, param="") {
  const lines = []
  const mocks = {
    FileManager:{local:()=>({documentsDirectory(){},joinPath(){},fileExists:()=>false})},
    Keychain:{contains:k=>store.has(k),get:k=>store.get(k),set:(k,v)=>store.set(k,v),remove:k=>store.delete(k)},
    Request:class {
      async loadString(){
        assert.deepEqual(JSON.parse(this.body),{secret:key})
        if(network==="offline")throw Error()
        this.response={statusCode:200}
        return network==="revoked"?"null":JSON.stringify({today,daily:123,percent:65,remaining:1230,days:10})
      }
    },
    config:{runsInApp:!family,widgetFamily:family},
    args:{widgetParameter:param},
    Pasteboard:{pasteString:()=>clipboard,copyString:v=>clipboard=v},
    ListWidget:class {
      addText(v){lines.push(v);return {centerAlignText(){}}}
      addSpacer(){} setPadding(){} presentSmall(){}
    },
    Script:{setWidget:w=>assert.ok(w.refreshAfterDate instanceof Date),complete(){}},
    Color:class {static dynamic(){}},
    Font:{semiboldSystemFont(){},boldSystemFont(){}}
  }
  await new AsyncFunction(...Object.keys(mocks),source)(...Object.values(mocks))
  return lines.join(" ")
}
assert.match(await render(null),/123/)
assert.equal(clipboard,"")
for(const family of ["small","medium","large","accessoryRectangular","accessoryCircular","accessoryInline"]){
  assert.match(await render(family),family==="accessoryCircular"?/65%/:/123/)
  assert.doesNotMatch(await render(family,"private"),/₽/)
}
network="offline"
assert.match(await render("small"),/123.*Офлайн/)
network="revoked"
assert.doesNotMatch(await render("small"),/₽/)
network="offline"
assert.doesNotMatch(await render("small"),/₽/)
console.log("Pairing, six layouts, privacy, cache and revocation passed")
