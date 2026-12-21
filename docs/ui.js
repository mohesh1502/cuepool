"use strict";
const $=id=>document.getElementById(id);
const partners=["Arcade","Studio","Annex","Library"];
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
let version=0,current=null;
function clear(state="Edited • Run again"){
  version++;current=null;
  $("error").textContent="";
  $("status").className="badge warning";
  $("status").textContent=state;
  $("heading").textContent="Plan pickups to see your route";
  $("detail").hidden=true;
  $("lab").hidden=$("labels").hidden=true;
  $("experiment").replaceChildren();
  $("signals").replaceChildren();
  $("coverage").replaceChildren();
  $("trace").replaceChildren();
  $("download").disabled=true;
}
const checked=name=>$("on"+name).checked;
for(const name of partners){
  const label=node("label",name), input=document.createElement("input");
  input.id="on"+name;input.type="checkbox";input.checked=true;
  label.prepend(input);$("partners").append(label);
}
const list=items=>Object.entries(items).map(([name,n])=>n+" × "+name).join(", ");
function chart(doc){
  const map=$("map");map.replaceChildren();
  function shape(tag,attributes,text=""){
    const n=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [k,v] of Object.entries(attributes))n.setAttribute(k,String(v));
    n.textContent=text;map.append(n);
  }
  // Project the actual extent into the SVG, preserving distances and centering flat axes.
  const entries=Object.entries(doc.catalog.points);
  const xs=entries.map(([,v])=>v[0]), ys=entries.map(([,v])=>v[1]);
  const left=Math.min(...xs),right=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys);
  const {width,height}=map.viewBox.baseVal;
  const insetX=46,insetTop=23,insetBottom=46;
  const scale=Math.min((width-2*insetX)/(right-left||1),(height-insetTop-insetBottom)/(top-bottom||1));
  const cx=width/2,cy=(height+insetTop-insetBottom)/2;
  const points=Object.fromEntries(entries.map(([name,[x,y]])=>[name,
    [cx+(x-(left+right)/2)*scale,cy-(y-(bottom+top)/2)*scale]]));
  const path=["Hall",...doc.plan.stops.map(x=>x.place),"Hall"];
  const coords=path.map(name=>points[name].join(",")).join(" ");
  shape("polyline",{points:coords,fill:"none",stroke:"#dafa84","stroke-width":3,"stroke-linejoin":"round"});
  for(const [name,[x,y]] of Object.entries(points)){
    const active=path.includes(name), closed=doc.closed.includes(name);
    shape("circle",{cx:x,cy:y,r:14,fill:active?"#dafa84":"#514a78",stroke:active?"#211d42":"#aaa4cf","stroke-width":2});
    shape("text",{x,y:y+5,class:active?"index":""},name==="Hall"?"H":active?path.indexOf(name):closed?"×":"·");
    shape("text",{x,y:y+32,class:active?"":"dim"},name);
    const label=map.lastElementChild;
    const limit=2*(Math.min(x,width-x)-5);
    if(label.getComputedTextLength()>limit){
      label.setAttribute("textLength",String(limit));
      label.setAttribute("lengthAdjust","spacingAndGlyphs");
    }
  }
}
function step(title,caption){
  const li=node("li","");li.append(node("strong",title),node("p",caption));$("stops").append(li);
}
function explain(doc,study){
  for (const row of doc.trace[0].facts.matches) {
    const line=node("div","");
    line.append(node("b",row.line+" · "+row.qty+" × "+row.item),
      node("p","Similarity "+row.similarity+" · Lead "+row.margin));
    $("signals").append(line);
  }
  $("signals").append(node("p","The lead compares the two closest classes. These scores are not probabilities."));
  $("oracle").textContent=study.tours+" tours · cost and time verified";
  for(const s of study.summary){
    const panel=node("div","");
    const delta=Math.max(0,s.ceiling-doc.budget);
    panel.append(node("div",s.n===1?"SINGLE OUTAGE":"DOUBLE OUTAGE"),
      node("b",s.covered+" / "+s.count+" within budget"),
      node("p","Worst rental cost $"+s.ceiling+" at "+doc.minutes+" min."+
        (!delta?" No extra budget needed.":" Add $"+delta+" for full coverage.")),
      node("p",s.time===null?"Extra time alone cannot cover every case.":"Shortest window covering all cases at $"+doc.budget+" is "+s.time+" min."));
    if(delta && s.ceiling<=9999){
      const accept=node("button","Try $"+s.ceiling+" cap");
      accept.onclick=()=>{$("budget").value=s.ceiling;submit(true)};
      panel.append(accept);
    }
    $("coverage").append(panel);
  }
  if(!study.summary.length)$("coverage").append(node("p","All partners are already closed. Only rental stock remains."));
  for (const c of study.cases.slice(1).sort((a,b)=>a.missing.length-b.missing.length||b.extra-a.extra)){
    const button=node("button","");
    button.append(node("b",c.missing.join(" + ")),
      node("span","$"+c.chosen.dollars+" · "+c.chosen.elapsed+" min · "+(c.extra?"$"+c.extra+" over":"Fits")));
    button.onclick=()=>{
      for(const n of c.missing)$("on"+n).checked=false;
      $("outages").open=false;
      submit(true);
    };
    $("experiment").append(button);
  }
  $("outages").hidden=study.cases.length===1;
  $("lab").hidden=$("labels").hidden=false;
}
function render(doc){
  explain(doc,resilience(doc));
  const plan=doc.plan,ready=doc.decision==="ready";
  $("status").textContent=ready?"Within budget":"Over budget";
  $("status").className=ready?"badge":"badge warning";
  $("heading").textContent=ready?(plan.stops.length?"Collect from "+plan.stops.length+" partner"+(plan.stops.length===1?"":"s"):"Rent at the hall"):"Hold • $"+(plan.total-doc.budget)+" over budget";
  $("total").textContent="$"+plan.total;
  $("saved").textContent="$"+(doc.baseline-plan.total);
  $("time").textContent=plan.minutes+" min";
  chart(doc);$("stops").replaceChildren();
  $("order").textContent=ready?"Pickup order":"Lowest-cost option";
  for(const [i,stop] of plan.stops.entries())step((i+1)+". "+stop.place+" · "+stop.minute+" min",list(stop.items));
  if(plan.stops.length)step("Return to Hall · "+plan.minutes+" min","Travel and loading included");
  if(plan.total)step("Rent at Hall · $"+plan.total,list(plan.rent));
  const box=$("whatif"),hold=$("recovery");box.replaceChildren();hold.replaceChildren();
  if(!ready){
    hold.append(node("h3","No plan approved"));
    if(doc.extension){
      const adjust=node("button","Try "+doc.extension.minutes+" minutes");
      adjust.onclick=()=>{$("minutes").value=doc.extension.minutes;submit(true)};
      hold.append(node("p","The shortest feasible pickup window costs $"+doc.extension.total+" in rentals."),adjust);
    }else hold.append(node("p","Even 120 minutes is insufficient. Recheck availability, item counts or rental cap."));
  }else if(doc.contingencies.length){
    box.append(node("h3","What if a partner drops out?"));
    for(const alt of doc.contingencies){
      const b=node("button","Lose "+alt.partner+" · +$"+alt.delta+(alt.fits?" · Within budget":" · Over budget"));
      b.onclick=()=>{$("on"+alt.partner).checked=false;submit(true)};
      box.append(b);
    }
    box.append(node("p","Every alternative uses the same pickup window. Select a loss to rerun the plan."));
  }
  $("trace").replaceChildren();
  const names={interpret:"Classify equipment",lookup:"Read inventory & rates",optimize:"Minimize rentals",replan:"Test loss",verify:"Check every constraint",test_extension:"Search longer window",suggest_window:"Shortest feasible window"};
  for(const [i,record] of doc.trace.entries()){
    const item=document.createElement("details"),f=record.facts;
    let text=names[record.tool];
    if(f.states_checked)text+=" · "+f.states_checked+" route states";
    if(f.excluded?.length)text+=" · excluding "+f.excluded.join(", ");
    if(record.tool==="interpret")text+=" · "+f.matches.length+" lines";
    item.append(node("summary",String(i+1).padStart(2,"0")+"   "+text),node("pre",JSON.stringify(f,null,2)));
    $("trace").append(item);
  }
  const catalog=document.createElement("details");
  catalog.append(node("summary","Inspect sample inventory and rental prices"),node("pre",JSON.stringify(doc.catalog,null,2)));
  $("trace").append(catalog);
  $("download").disabled=false;
  $("detail").hidden=false;
  current=doc;
}
async function submit(refocus=false){
  clear("Planning…");
  const stamp=version;
  const payload={text:$("text").value,minutes:$("minutes").valueAsNumber,budget:$("budget").valueAsNumber,closed:partners.filter(name=>!checked(name))};
  try{
    let doc;
    if(typeof CueLocal!=="undefined"){
      try{doc=await CueLocal.run(payload)}
      catch(e){if(stamp===version){clear("Clarify request");$("error").textContent=e.message}return}
      if(stamp!==version)return;
    }else{
    const r=await fetch("/run",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    doc=await r.json();
    if(stamp!==version)return;
    if(!r.ok){clear("Clarify request");$("error").textContent=doc.error;return}
    }
    render(doc);
    if(refocus)$("heading").focus();
  }catch{if(stamp===version){clear("Unavailable");$("error").textContent="The plan could not be verified. Check the planner and retry."}}
}
$("brief").oninput=()=>clear();
$("brief").onsubmit=e=>{e.preventDefault();submit()};
$("download").onclick=()=>{
 if(!current)return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download="cuepool-"+current.fingerprint.slice(0,10)+".json";a.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
};
async function reset(preset={}){
 clear("Loading…");const stamp=version;
 try{
  const data={...(window.CueData?.example??await (await fetch("/example")).json()),...preset};
  if(stamp!==version)return;
  for(const k of ["text","budget","minutes"])$(k).value=data[k];
  partners.forEach(k=>$("on"+k).checked=!data.closed.includes(k));
  await submit();
 }catch{if(stamp===version)clear("Unable to load example")}
}
$("reset").onclick=$("showcase").onclick=()=>reset();
$("deadline").onclick=()=>reset({minutes:15});
$("outage").onclick=()=>reset({closed:["Studio"],budget:20});
$("festival").onclick=()=>reset({text:"2 projectors\n6 wireless mics\n3 speakers\n2 screens\n2 camera tripods",minutes:38,budget:70});
reset();
