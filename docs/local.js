"use strict";
// Public deployment computes the whole trace in this origin. No remote planner.
const CueLocal = (() => {
  const {catalog, examples, anchors, forbidden, model} = window.CueData;
  const {stock, points, rates} = catalog;
  const sum = a => a.reduce((s,v)=>s+v,0);
  const cost = demand => sum(Object.entries(demand).map(([k,v])=>rates[k]*v));
  const canon = x => Array.isArray(x) ? x.map(canon) : x && typeof x==="object" ?
    Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])) : x;
  async function digest(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(canon(value)));
    const hash = await crypto.subtle.digest("SHA-256",bytes);
    return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
  }
  const words = s => s.toLowerCase().match(/[a-z]+/g) || [];
  function features(s) {
    const f = new Map();
    const add = (k,n=1)=>f.set(k,(f.get(k)||0)+n);
    for(const w of words(s)) {
      add("word:"+w,2);
      const t = "^"+w+"$";
      for(let i=0;i+2<t.length;i++) add(t.slice(i,i+3));
    }
    const norm = Math.sqrt(sum([...f.values()].map(n=>n*n)))||1;
    return new Map([...f].map(([k,n])=>[k,n/norm]));
  }
  const index = Object.entries(examples).map(([k,v])=>[k,v.map(features)]);
  function interpret(text) {
    if(typeof text!=="string" || !text.trim() || text.length>500)
      throw Error("Enter up to 500 characters");
    const rows = text.split(/[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/).map(r=>r.trim()).filter(Boolean);
    if(rows.length>8) throw Error("Use at most 8 equipment lines");
    const demand={}, matches=[];
    for(const [i,row] of rows.entries()) {
      const parsed = /^([1-9]|1[0-2])\s+([a-zA-Z][a-zA-Z -]{0,60})$/.exec(row);
      if(!parsed || new RegExp(forbidden,"i").test(row))
        throw Error("Line "+(i+1)+" needs one quantity from 1 to 12 and one item name");
      const qty=Number(parsed[1]), text=parsed[2], f=[...features(text)], w=words(text);
      const scores=index.map(([item,samples])=>[item,Math.max(...samples.map(s=>sum(f.map(([k,n])=>n*(s.get(k)||0)))))]);
      scores.sort((a,b)=>b[1]-a[1]);
      const [item,score]=scores[0], gap=score-scores[1][1];
      const grounded=Object.keys(anchors).filter(k=>anchors[k].some(a=>w.includes(a)));
      if(grounded.length!==1 || grounded[0]!==item || score<.46 || gap<.14 ||
          (item==="stand"&&!["camera","tripod","tripods"].some(a=>w.includes(a))) ||
          (item==="speaker"&&["guest","keynote","presenter"].some(a=>w.includes(a))))
        throw Error("Line "+(i+1)+" is unclear. Try projector, microphone, speaker, screen or camera tripod");
      demand[item]=(demand[item]||0)+qty;
      matches.push({line:i+1,qty,item,similarity:score.toFixed(3),margin:gap.toFixed(3)});
    }
    return {demand,matches};
  }
  function travel(a,b) {
    const [x,y]=points[a], [u,v]=points[b];
    return Math.ceil(1.25*Math.hypot(x-u,y-v));
  }
  function search(demand,closed,limit) {
    const names=Object.keys(stock).filter(x=>!closed.includes(x)).sort();
    let frontier=[{mask:0,last:"Hall",elapsed:0,path:[],left:demand}];
    let best={total:cost(demand),minutes:0,path:[],rent:demand}, states=0;
    while(frontier.length) {
      const next=new Map();
      for(const {mask,last,elapsed,path,left} of frontier) {
        states++;
        const back=elapsed+travel(last,"Hall"), c=cost(left);
        if(c<best.total || (c===best.total && (back<best.minutes ||
            (back===best.minutes && (path.length<best.path.length ||
             (path.length===best.path.length && path.join("/")<best.path.join("/")))))))
          best={total:c,minutes:back,path,rent:left};
        const reachable=[], optimistic={...left};
        names.forEach((n,i)=>{
          if(mask & (1<<i)) return;
          const arrival=elapsed+travel(last,n)+2;
          if(arrival+travel(n,"Hall")>limit || !Object.keys(left).some(k=>stock[n][k]))return;
          reachable.push({name:n,arrival,bit:1<<i});
          for(const k of Object.keys(optimistic))
            optimistic[k]=Math.max(0,optimistic[k]-(stock[n][k]||0));
        });
        if(cost(optimistic)>best.total || (cost(optimistic)===best.total && back+2>best.minutes))continue;
        for(const {name,arrival,bit} of reachable) {
          const key=(mask|bit)+"/"+name, prior=next.get(key), route=[...path,name];
          if(prior && (arrival>prior.elapsed || (arrival===prior.elapsed && route.join("/")>=prior.path.join("/"))))continue;
          const leftNext={};
          for(const k of Object.keys(left))if(left[k]>(stock[name][k]||0))leftNext[k]=left[k]-(stock[name][k]||0);
          next.set(key,{mask:mask|bit,last:name,elapsed:arrival,path:route,left:leftNext});
        }
      }
      frontier=[...next.values()];
    }
    const need={...demand}, stops=[];
    let prev="Hall", minute=0;
    for(const place of best.path) {
      minute+=travel(prev,place)+2;
      const items={};
      for(const k of Object.keys(need))if(need[k] && stock[place][k]) {
        items[k]=Math.min(need[k],stock[place][k]); need[k]-=items[k];
      }
      if(!Object.keys(items).length)throw Error("Redundant stop");
      stops.push({place,items,minute}); prev=place;
    }
    if(minute+travel(prev,"Hall")!==best.minutes || best.minutes>limit ||
       Object.keys(need).some(k=>need[k]!== (best.rent[k]||0)) || cost(need)!==best.total)
      throw Error("Inventory or time mismatch");
    return [{stops,rent:best.rent,minutes:best.minutes,total:best.total},states];
  }
  async function run(req) {
    const {text,budget,minutes}=req;
    if(Object.keys(req).sort().join(",")!=="budget,closed,minutes,text" ||
        !Number.isInteger(budget)||budget<0||budget>9999||!Number.isInteger(minutes)||minutes<0||minutes>120)
      throw Error("Use whole dollars from 0 to 9999 and whole minutes from 0 to 120");
    if(!Array.isArray(req.closed)||req.closed.some(n=>typeof n!=="string"||!Object.hasOwn(stock,n)) ||
      new Set(req.closed).size!==req.closed.length) throw Error("Unknown or repeated partner");
    const closed=[...req.closed].sort(), {demand,matches}=interpret(text), trace=[];
    async function record(tool,facts) {
      const step={tool,facts,previous:trace.at(-1)?.digest??null};
      trace.push({...step,digest:await digest(step)});
    }
    const baseline=cost(demand);
    await record("interpret",{model,matches});
    await record("lookup",{catalog:await digest(catalog),closed,demand,rental_baseline:baseline,budget,limit:minutes});
    async function solve(excluded,time_limit,tool) {
      const [result,states_checked]=search(demand,excluded,time_limit);
      await record(tool,{excluded:[...excluded].sort(),time_limit,states_checked,result});
      return result;
    }
    const plan=await solve(closed,minutes,"optimize"), ready=plan.total<=budget, contingencies=[];
    let extension=null;
    if(ready) {
      for(const {place:partner} of plan.stops) {
        const fallback=await solve([...closed,partner],minutes,"replan");
        contingencies.push({partner,total:fallback.total,minutes:fallback.minutes,delta:fallback.total-plan.total,fits:fallback.total<=budget});
      }
      contingencies.sort((a,b)=>b.delta-a.delta);
    } else if(minutes<120) {
      const later=await solve(closed,120,"test_extension");
      if(later.total<=budget) {
        let lo=minutes+1,hi=later.minutes;
        while(lo<hi) {
          const mid=Math.floor((lo+hi)/2);
          if((await solve(closed,mid,"test_extension")).total<=budget)hi=mid;
          else lo=mid+1;
        }
        const fix=await solve(closed,lo,"suggest_window");
        extension={minutes:lo,total:fix.total};
      }
    }
    await record("verify",{stock:true,counts:true,minutes:true,pricing:true,within_budget:ready});
    return {decision:ready?"ready":"hold",plan,budget,minutes,closed,baseline,demand,contingencies,
        extension,trace,fingerprint:trace.at(-1).digest,catalog,synthetic:true,reservation:false};
  }
  return {run,interpret};
})();
