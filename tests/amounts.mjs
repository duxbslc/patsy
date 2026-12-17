import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const cfg={},months={},error={};
let submit;
const context=vm.createContext({cfg,months,$:id=>({
  "#txForm":{addEventListener:(_,fn)=>submit=fn},
  "#fAmount":{value:"12,3,4"},"#fErr":error
})[id]});
const [parse,budget]=vm.runInContext([
  html.match(/const kopecks=[\s\S]*?\n};/)[0],
  html.match(/function budgetRemaining[\s\S]*?\n}/)[0],
  html.match(/\$\("#txForm"\).addEventListener\("submit"[\s\S]*?\n}\);/)[0],
  "[parseAmount,budgetRemaining]"
].join("\n"),context);
submit({preventDefault(){}});
assert.ok(error.textContent);
assert.deepEqual(months,{});
assert.ok(Number.isNaN(parse("40000000000000.02")));
for(const s of ["12,3,4","1.2.3","1,234","42abc","1 2","1e3","Infinity",""])assert.ok(Number.isNaN(parse(s)),s);
for(const [s,n] of [["12,3",12.3],["-0.01",-0.01],["1 000,05",1000.05],["0",0]])assert.equal(parse(s),n);

// Expected numeric totals in kopecks using supabase/widget.sql compute() rules.
// The paid bill counts only in month mode. Only unpaid, unskipped bills are reserved.
const items=[{type:"exp",amount:3.1},{type:"inc",amount:100},{type:"exp",id:"bill-a",amount:1.2}];
const bills=[{paid:true,p:{amount:1.2}},{skipped:true,p:{amount:10}},{p:{amount:2.3}}];
for(const mode of ["week","month"]){
  cfg.mode=mode;
  for(const days of [1,3,mode==="week"?7:31]){
    for(const delta of [-101,-1,0,1]){
      const cost=mode==="week"?310:660;
      const cap=cost+100*days+delta;
      const {left}=budget(items,bills,cap/100);
      assert.equal(Math.max(0,Math.floor(left/days)),Math.max(0,Math.floor((cap-cost)/(100*days))));
    }
  }
}
console.log("Amount validation and weekly/monthly SQL formula cases passed");
