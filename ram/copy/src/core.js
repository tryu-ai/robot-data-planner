/* Pure arithmetic for the browser and node tests. SPDX-License-Identifier: Apache-2.0 */
const Payload = (() => {
  const natural = v => Number.isSafeInteger(v) && v >= 0 && !Object.is(v,-0);
  function validate(input) {
    const bad=()=>{throw new TypeError("Invalid saveplan-1 report")};
    if(!input || typeof input!=="object" || Array.isArray(input) ||
       Object.keys(input).sort().join(" ")!=="format rows stores together" ||
       input.format!=="saveplan-1" || !natural(input.together) || !natural(input.stores) ||
       !Array.isArray(input.rows) || !input.rows.length || input.rows.length>10000) bad();
    let count=0,totalStores=0,original=0,dense=0,selective=0,largest=0;
    const changed=[];
    input.rows.forEach((v,i)=>{
      if(!Array.isArray(v) || v.length!==5 || !v.every(natural))bad();
      const [items,stores,raw,flat,mix]=v;
      if(stores<1 || items<stores || stores>input.stores || raw>input.together ||
        mix>Math.min(raw,flat) || (!raw && flat) ||
        (stores===1 && mix!==Math.min(raw,flat)) ||
        (stores===input.stores && raw!==input.together))bad();
      count+=items; totalStores+=stores; original+=raw; dense+=flat; selective+=mix;
      if(count>100000 || ![totalStores,original,dense,selective].every(natural))bad();
      largest=Math.max(largest,raw);
      if(raw>mix)changed.push({file:i+1,saved:raw-mix,original:raw,dense:flat,selective:mix});
    });
    if(totalStores<input.stores || input.together>original ||
        (totalStores===input.stores && input.together!==original) || largest>input.together)bad();
    changed.sort((a,b)=>b.saved-a.saved||a.file-b.file);
    return {files:input.rows.length,count,stores:input.stores,
      original,together:input.together,dense,selective,changed};
  }
  function compare(keepOther, copied) {
    if(typeof keepOther!=="boolean"||typeof copied!=="boolean")throw new TypeError("Two switches expected");
    const old=(!copied||keepOther) ? 192 : 0;
    return {parent:old,own:Number(copied),bytes:(old+Number(copied))*73728};
  }
  function parse(text) {
    const bad=()=>{throw new TypeError("Expected JSON from saveplan")};
    if(typeof text!=="string" || !text.trim() || text.length>2097152)bad();
    const words=text.match(/"[^"]*"/g);
    if(!words || words.sort().join(" ")!=='"format" "rows" "saveplan-1" "stores" "together"')bad();
    const rest=text.replace(/"[^"]*"/g,"");
    // Reject rounded decimal/exponent input and duplicate keys before parsing.
    if(/[^0-9{}[\],:\x20\n\r\t]/u.test(rest))bad();
    let depth=0;
    for(const c of rest) {
      if(c==="["||c==="{")depth++;
      else if(c==="]"||c==="}")depth--;
      if(depth>3||depth<0)bad();
    }
    return validate(JSON.parse(text));
  }
  return {validate, parse, compare};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=Payload;
