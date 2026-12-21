"use strict";
// Independent oracle. Exhaust all simple tours of the four example depots.
// Each outage reuses the eligible tours. Coverage counts are not probabilities.
function resilience(doc) {
  const {catalog:{stock,points,rates},budget,minutes,closed,demand}=doc;
  const open=Object.keys(stock).filter(n=>!closed.includes(n)).sort();
  if(open.length>4)throw Error("Outage lab is limited to the sample catalog");
  const tours=[];
  function walk(path) {
    const names=new Set(path);
    let dollars=0, elapsed=2*path.length, last="Hall";
    for(const n of [...path,"Hall"]) {
      const x=points[n][0]-points[last][0],y=points[n][1]-points[last][1];
      elapsed+=Math.ceil(Math.sqrt(x*x+y*y)*1.25);
      last=n;
    }
    for(const [item,qty] of Object.entries(demand)) {
      let need=qty;
      for(const n of names)need-=stock[n][item]||0;
      dollars+=Math.max(0,need)*rates[item];
    }
    tours.push({path,dollars,elapsed});
    for(const n of open)if(!names.has(n))walk([...path,n]);
  }
  walk([]);
  tours.sort((a,b)=>a.dollars-b.dollars||a.elapsed-b.elapsed||a.path.length-b.path.length);
  const cases=[];
  for(let mask=0;mask<1<<open.length;mask++) {
    const missing=open.filter((n,i)=>mask & (1<<i));
    const valid=tours.filter(t=>!t.path.some(n=>missing.includes(n)));
    const chosen=valid.find(t=>t.elapsed<=minutes);
    const time=Math.min(...valid.filter(t=>t.dollars<=budget&&t.elapsed<=120).map(t=>t.elapsed));
    cases.push({missing,chosen,extra:Math.max(0,chosen.dollars-budget),time:Number.isFinite(time)?time:null});
  }
  if(cases[0].chosen.dollars!==doc.plan.total || cases[0].chosen.elapsed!==doc.plan.minutes)
    throw Error("Independent route check failed");
  const summarize=n=>{
    const rows=cases.filter(c=>c.missing.length===n);
    if(!rows.length)return null;
    const ceiling=Math.max(...rows.map(c=>c.chosen.dollars));
    const time=rows.some(c=>c.time===null)?null:Math.max(...rows.map(c=>c.time));
    return {n,covered:rows.filter(c=>!c.extra).length,count:rows.length,ceiling,time};
  };
  return {tours:tours.length,cases,summary:[summarize(1),summarize(2)].filter(Boolean)};
}
