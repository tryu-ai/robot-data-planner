// SPDX-License-Identifier: Apache-2.0
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {join}=require("node:path");
const {parse,compare,validate}=require("../src/core.js");
const file=n=>fs.readFileSync(join(__dirname,"../study",n),"utf8");
const reports=JSON.parse(file("reports.json"));
const mixed={format:"saveplan-1",stores:2,together:8208,rows:[[4,2,8208,64,32],[1,1,8192,8,8],[1,1,16,16,16]]};
test("one copy only releases a parent if the last view goes away",()=>{
  assert.deepEqual([false,true].flatMap(other=>[false,true].map(own=>compare(other,own).bytes)),
    [192*73728,73728,192*73728,193*73728]);
  assert.throws(()=>compare("false",false));
});
test("compare public plan estimates to measured payload across versions",()=>{
  for(const version of ["2.8.0","2.9.0","2.15.0"]){
    const rows=file("export-"+version+".csv").trim().split("\n").slice(1);
    assert.equal(rows.length,27);
    for(const r of rows){
      assert(!r.includes('"')); // fixed, generated, unquoted fields
      const [name,group,method,,tensors,files,payload]=r.split(",");
      const report=parse(JSON.stringify(reports[name+"-"+group]));
      assert.equal(report.files,+files);
      assert.equal(report.count,+tensors);
      assert.equal(method==="copy"?report.dense:report.original,+payload);
      assert.equal(report.together,validate(reports[name+"-all"]).original);
      assert.equal(report.selective,Math.min(report.dense,report.original));
    }
  }
});
test("per storage beats a whole-file decision, with useful review order",()=>{
  const a=validate(mixed);
  assert.equal(a.files,3);assert.equal(a.count,6);assert.equal(a.stores,2);
  assert.deepEqual([a.original,a.together,a.dense,a.selective],[16416,8208,88,56]);
  assert.deepEqual(a.changed.map(v=>[v.file,v.saved]),[[2,8184],[1,8176]]);
});
test("allow an empty view of a non-empty backing, zero sizes, or expansions",()=>{
  function one(raw,dense){return validate({format:"saveplan-1",stores:1,together:raw,
    rows:[[1,1,raw,dense,Math.min(raw,dense)]]})}
  assert.equal(one(4,0).selective,0);
  assert.equal(one(0,0).changed.length,0);
  assert.equal(one(4,400).original,4);
});
test("limits, duplicate keys, rounded decimals and extraneous data fail closed",()=>{
  const good=JSON.stringify(mixed),bad=TypeError;
  assert.equal(parse(" \n "+good+" \t ").original,16416);
  for(const text of ["",null,0,undefined,[],{},'{"stores":2,'+good.slice(1),
        good.replace("8208","8.208e3"),good.replace("8208","8208.000000000000001"),
        good.replace("8208","-8208"),good.replace("8208","9007199254740992"),
        good.replace("rows","path"),good.replace("rows","\\u0072ows"),
        " ".repeat(2097153),good.replace("[[","[[[").replace("]]","]]]")]){
    assert.throws(()=>parse(text),bad);
  }
  for(const obj of [null,{},[],Object.assign({},mixed,{path:"redacted"}),
    {...mixed,stores:1},{...mixed,together:1},{...mixed,rows:[]},
    {...mixed,rows:[[2,2,8208,20,21]]},{...mixed,rows:[[2,2,0,0,0]]},
    {...mixed,rows:[[1,2,8208,16,16]]},{...mixed,rows:[[1,1,8208,4,1],[1,1,100,2,2]]},
    {...mixed,rows:[[3,2,8208,6,-0]]},{...mixed,rows:[[100001,2,8208,16,16]]},
    {...mixed,rows:Array(10001).fill([2,2,8208,16,16])},
    {...mixed,together:2**52,rows:Array(2).fill([2,2,2**52,16,16])}]){
    assert.throws(()=>validate(obj),bad);
  }
});
test("maximum file count and stable ranking",()=>{
  const x={format:"saveplan-1",stores:1,together:4,rows:Array(10000).fill([10,1,4,0,0])};
  assert.equal(validate(x).changed.at(-1).file,10000);
  assert.equal(parse(JSON.stringify(x)).count,100000);
});
