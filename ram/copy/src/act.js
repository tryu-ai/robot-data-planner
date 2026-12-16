/* SPDX-License-Identifier: Apache-2.0 */
(() => {
  "use strict";
  const data = __PACK__;
  const shell = __SHELL__;
  const script = document.currentScript.textContent;
  const sha = document.querySelector('meta[http-equiv="Content-Security-Policy"]').content.match(/sha256-([^']+)'/)[1];
  const zh = document.documentElement.lang.startsWith("zh");
  const L = (cn,en)=>zh?cn:en;
  const el = id=>document.getElementById(id);
  const say = (id,v)=>el(id).textContent=v;
  const node = (kind,cls,text)=>{
    const obj = document.createElement(kind);
    if(cls)obj.className=cls;
    if(text!==undefined)obj.textContent=text;
    return obj;
  };
  const state = id=>el(id).getAttribute("aria-pressed")==="true";
  const toggle = (id,on)=>el(id).setAttribute("aria-pressed",String(on));
  const num = n=>n.toLocaleString("en-US");
  function size(n) {
    let k=0;
    while(n>=1024 && k<5){k++;n/=1024}
    return num(n)+" "+["B","KiB","MiB","GiB","TiB","PiB"][k];
  }
  function label(n){return num(n)+L(" 个文件",n===1?" file":" files")}
  function save(content,mime,name) {
    const url=URL.createObjectURL(new Blob([content],{type:mime+";charset=utf-8"}));
    const a=node("a");a.href=url;a.download=name;
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  el("offline").onclick=()=>{
    // Only the immutable source is exported, even after editing the comparison.
    const doc=shell.replace("@@sha@@",()=>sha).replace("@@js@@",()=>script);
    save(doc,"text/html","framehold-copy"+L("-zh","")+".html");
  };
  el("tool").onclick=()=>save(data.py,"text/plain","saveplan.py");
  function group(ids,change) {
    for(const selected of ids) el(selected).onclick=()=>{
      ids.forEach(id=>toggle(id,id===selected));
      change();
    };
  }
  function table(target,headers,rows) {
    const tab=node("table"),thead=node("thead"),tbody=node("tbody");
    const head=node("tr");
    for(const val of headers) {
      const cell=node("th","",val);cell.scope="col";head.append(cell);
    }
    thead.append(head);
    rows.forEach(row=>{
      const tr=node("tr");
      row.forEach((value,i)=>{
        const cell=node(i?"td":"th","",value);
        if(i===0)cell.scope="row";
        tr.append(cell);
      });
      tbody.append(tr);
    });
    tab.append(thead,tbody);el(target).replaceChildren(tab);
  }
  function bars(target,labels,values) {
    const top=Math.max(1,...values);
    const list=values.map((bytes,i)=>{
      const row=node("div","rail"+(i===values.length-1?" positive":i?" middle":""));
      const line=node("i","line"),track=node("div","track");
      track.setAttribute("aria-hidden","true");
      line.style.width=(bytes*100/top)+"%";
      const value=node("b","",size(bytes));value.title=num(bytes)+" B";
      track.append(line);row.append(node("span","",labels[i]),value,track);
      return row;
    });
    el(target).replaceChildren(...list);
  }
  function play() {
    const copy=state("take"),other=state("other"),result=Payload.compare(other,copy);
    el("play").classList.toggle("copy",copy);
    el("tiles").classList.toggle("extra",other);
    el("tiles").classList.toggle("copied",copy);
    el("tiles").classList.toggle("isFree",!result.parent);
    el("buddy").hidden=!other;
    say("reading",size(result.bytes));
    say("parentKey",result.parent?L("一批 192 帧","192-frame batch"):L("原批次可释放","Batch can be freed"));
    say("readwhy",copy
      ? other
        ? L("另一帧还在引用整批。现在多占了一个副本的 72 KiB。","The second view keeps the batch alive. The copy adds 72 KiB.")
        : L("原批次的最后一个引用消失了。只剩下这一份副本。","The last reference to the batch is gone. Only the copy remains.")
      : other
        ? L("两个视图都指向同一批。整批只计一次。","Both views point into the same batch. Count its storage once.")
        : L("一个视图还指向原批次，192 帧都得留着。","One view keeps all 192 frames alive."));
  }
  for(const id of ["take","other"])el(id).onclick=()=>{toggle(id,!state(id));play()};
  play();

  function field(){
    const worker=state("worker"),start=worker?1:3;
    const pairs=data.field.map(point=>{
      const pair=node("div","pair");
      pair.append(node("span","",num(point[0])+L(" 个样本"," samples")));
      for(let i=0;i<=1;i++) {
        const [low,high]=point[start+i];
        const row=node("div","range");
        row.dataset.i=i;
        const track=node("i"),mark=node("b");
        track.setAttribute("aria-hidden","true");
        mark.style.left=(low/21*100)+"%";mark.style.width=((high-low)/21*100)+"%";
        track.append(mark);
        row.append(track,node("small","",low.toFixed(1)+"–"+high.toFixed(1)));
        const desc=node("span","sr",i?L("逐帧复制，","Copies, "):L("保留视图，","Views, "));
        row.querySelector("small").prepend(desc);pair.append(row);
      }
      return pair;
    });
    el("ranges").replaceChildren(...pairs);
    say("fieldNote",worker
     ? L("250 个样本时，复制版进程内存更高。到 4,250 个样本，两个区间已经分开，方向相反。","At 250 samples, the copy workers used more memory. At 4,250, every copy worker used less.")
     : L("这里只数队列中画面还引用的存储。250 个样本时两个区间有重叠，到 4,250 个样本已经分开。","This counts storage held by queued images. Ranges overlap at 250 samples and separate by 4,250."));
  }
  group(["worker","held"],field);field();

  const methods=["view","contiguous","copy"];
  function trial(){
    const name=["last","sibling","windows"].find(state);
    const prop=state("union")?"union":"resident_delta";
    say("trialCase",{
      last:L("12 批，每批只留一帧，原批次没有别的引用。","12 batches, one frame each. No other reference to a batch survives."),
      sibling:L("仍取这 12 帧，另一个列表还留下每批的下一帧。","Same 12 frames. A second list still holds a view of the next frame from each batch."),
      windows:L("12 组各 64 帧，每组取 57 个长度为 8 的窗口。相邻窗口共享 7 帧。","12 sequences of 64 frames. Each gives 57 windows of 8 frames, with 7 frames shared by adjacent windows.")
    }[name]);
    const vals=methods.map(m=>data.ram[name][m][prop]);
    bars("trial",[L("保留视图","Keep views"),"ascontiguousarray","copy"],vals);
    const explanation = state("resident")
      ? L("实测进程常驻内存相对起点的变化，中位数。它还包括分配器留下的内存。","Median change in resident memory since startup. This can include allocator caches.")
      : ({
        last:L("底层存储缩小到原来的 1/192。此处选中的 12 帧各占 72 KiB。","Each of the 12 frames takes 72 KiB. Copying retains 1/192 of the original storage."),
        sibling:L("两个列表的底层存储合并去重。两个列表共享原批次时最省。","Count shared storage once across both lists. Sharing the original batch now wins."),
        windows:L("复制后要保存 57 × 8 帧的像素，原来只需 64 帧。复制使底层存储变为 7.125 倍。","Copies store 57 × 8 frames where 64 used to suffice. That takes 7.125 times as much storage.")
      })[name];
    say("trialNote",explanation);
  }
  group(["last","sibling","windows"],trial);group(["union","resident"],trial);trial();

  function disk() {
    const kind=state("diskRows")?"rows":state("diskSingle")?"single":"windows";
    const grouping=["one","eight","all"].find(state);
    const key=kind+"-"+grouping;
    const result=data.disk[el("version").value][key];
    const labels=[L("保留视图","Views"),".contiguous()",".clone()"];
    const index=state("payload")?0:1;
    const rows=methods.map(m=>result[m]);
    const values=rows.map(row=>row[index]);
    bars("records",labels,values);
    say("fileCount",label(result.files));
    say("diskNote",{
      rows:L("每行已经连续。试试把 128 行合在一个文件里。","Each row is already contiguous. Try saving all 128 rows together."),
      single:L("只有一行，三种分组都会产生一个文件。","One row always gives one file, regardless of grouping."),
      windows:L("从 64 行取 57 组相邻的 8 行，每行 4 KiB。试试从逐个文件切到全放一起。","57 overlapping slices of 8 rows from 64 rows of 4 KiB each. Compare separate files with one save.")
    }[kind]);
    const [v,,c]=values;
    const ratio=v===c?"":num(Math.max(v,c)/Math.min(v,c));
    const resultText=v===c ? L("三种写法的体积相同。","All three approaches use the same space.")
      : v>c ? L("原视图写出的字节数约为逐个克隆的 "+ratio+" 倍。","Views use about "+ratio+" times the bytes of individual clones.")
      : L("逐个克隆写出的字节数约为原视图的 "+ratio+" 倍。","Clones use about "+ratio+" times the bytes of views.");
    say("verdict",resultText+" "+(index?
      L("这里加上了每个文件的元数据、文件头和对齐填充。","Includes metadata, headers and padding for each file.")
      : L("这里只数张量存储。切换到含文件开销，查看实际总字节数。","Counts only tensor storage. Switch to full files for actual byte counts.")));
    table("table",[L("写法","Method"),L("存储 B","Payload B"),L("合计 B","Total B")],
      rows.map((r,i)=>[labels[i],num(r[0]),num(r[1])]));
  }
  for(const ids of [["diskRows","diskSingle","diskWindows"],["one","eight","all"],["payload","total"]])group(ids,disk);
  el("version").onchange=disk;disk();

  let savedResult="";
  function reset(){
    savedResult="";
    el("summary").hidden=true;
    el("bad").hidden=true;
    for(const id of ["summaryTitle","summaryIntro","ownBars","ownDetails","ranking","bad","status"])el(id).replaceChildren();
  }
  function calculate(example=false) {
    reset();
    let report;
    try{report=example?Payload.validate(data.example):Payload.parse(el("paste").value)}
    catch{
      el("bad").hidden=false;
      say("bad",L("无法读取。请粘贴 saveplan 输出的完整 JSON 行，或试用上方样例。","Paste one complete JSON line from saveplan, or try the mixed example."));
      return;
    }
    const {files,count,stores,original,together,dense,selective,changed}=report;
    const labels=[L("按原计划","As planned"),L("视图合入一份","One file, views"),L("逐个紧凑复制","Copy each entry"),L("按存储择小","Smaller per storage")];
    const values=[original,together,dense,selective];
    const title=(example?L("样例 · ","Example · "):"")+label(files)+" · "+num(count)+L(" 项"," entries");
    const intro=(example?L("第 1 份既有大张量的小切片，也重复引用了一个小张量。","File 1 mixes a small slice of a large tensor with repeated references to a small tensor. "):"")+
      num(stores)+L(" 块底层存储。以下只估算张量存储的字节数，未计入文件开销。", (stores===1?" backing storage. ":" backing storages. ")+"Estimates cover tensor payload alone, before file overhead.");
    const note=L("合并可能改变读取方式。复制可能打破共享或改变布局。先检查数据的使用方式，再决定是否改动。","Grouping changes access patterns. Copies can break sharing and change layout. Check how the data will be used before changing your plan.");
    const summary=changed.length
     ? L("保持分组不变，按存储择小的估计体积比原计划少 ","Choosing per storage within each file could reduce payload by ")+size(original-selective)+L("。",".")
     : L("保持当前分组，逐块改成独立副本没有体积优势。","Per-storage copies offer no payload reduction with these groups.");
    say("summaryTitle",title);say("summaryIntro",intro);
    bars("ownBars",labels,values);
    say("ownDetails",summary+" "+note);
    const headings=[L("文件序号","File no."),L("原计划 B","Planned B"),L("可减少 B","Reduction B")];
    const top=changed.slice(0,5).map(r=>["#"+r.file,num(r.original),num(r.saved)]);
    if(top.length){
      table("ranking",headings,top);
      if(changed.length>5)el("ranking").append(node("p","fine",num(changed.length)+L(" 个候选，仅列前五。保存结果可查看全部。"," candidates. Save the result for the full list.")));
    }else say("ranking",L("没有需要复查的文件。还可以比较上面的合并结果。","No candidates. Also compare grouping all views in one file."));
    savedResult=["FrameHold / saveplan-1",title,intro,"",
       ...labels.map((name,i)=>name+"\t"+values[i]+" B"),"",summary,note,"",
       headings.join("\t"),...changed.map(r=>[r.file,r.original,r.saved].join("\t")),""].join("\n");
    el("summary").hidden=false;
    el("summaryTitle").focus({preventScroll:true});
    el("summary").scrollIntoView({block:"start"});
  }
  el("paste").oninput=reset;
  el("compare").onclick=()=>calculate();
  el("clear").onclick=()=>{el("paste").value="";reset();el("paste").focus()};
  el("try").onclick=()=>{
    if(!el("paste").value)el("paste").value=JSON.stringify(data.example);
    calculate(true);
  };
  el("txt").onclick=()=>{if(savedResult)save(savedResult,"text/plain","framehold-plan.txt")};
  el("copyCode").onclick=async()=>{
    try{
      await navigator.clipboard.writeText(el("example").textContent);
      say("status",L("示例已复制。","Example copied."));
    } catch{
      const range=document.createRange(),selection=window.getSelection();
      range.selectNodeContents(el("example"));
      selection.removeAllRanges();selection.addRange(range);el("example").focus();
      say("status",L("示例已选中。请用系统复制功能。","Example selected. Use your system copy command."));
    }
  };
  // Clear cached controls and results when returning from another page.
  function fresh(){
    el("paste").value="";reset();
  }
  window.addEventListener("pagehide",fresh);
  window.addEventListener("pageshow",event=>{if(event.persisted)fresh()});
})();
