import { useEffect, useState } from "react";
import { type CommunityMission, type Entity, type MissionRow, readDraft, saveDraft, validateMission, encodeMission, decodeMission, publisherKey, communityApi } from "../community";
import { groundAt, carriers } from "../sim/world";
import type { Sim } from "../sim/engine";
const SIZE=540, GRID=270;
let sessionTested="";
const labels=["Fighter","Cargo ship","Patrol boat","Hangar","Tank","Warehouse","Bunker","Radar"];
const project=(n:number)=>(n+GRID)/GRID*SIZE/2;
const validSite=(kind:number,x:number,z:number)=>kind===0||(kind<=2?groundAt(x*100,z*100).kind==="water":groundAt(x*100,z*100).kind==="terrain");
// A stable grid is shared by the builder and the actual procedural theatre.
export function CommunityPanel({sim,author,onBack}:{sim:Sim|null;author:string;onBack:()=>void}){
 const [tab,setTab]=useState<"browse"|"build">("browse"),[m,setM]=useState(readDraft),[kind,setKind]=useState(0);
 const [rows,setRows]=useState<MissionRow[]>([]),[sort,setSort]=useState("recent"),[page,setPage]=useState(0),[more,setMore]=useState(false);
 const [msg,setMsg]=useState(""),[busy,setBusy]=useState(false),[tested,setTested]=useState(()=>{try{return sessionStorage.getItem("f14.community.tested")||sessionTested}catch{return sessionTested}});
 const [terrain,setTerrain]=useState<{x:number;z:number}[]>([]);
 useEffect(()=>{sim?.prepareCommunityWorld();const land=[];for(let x=-260;x<=260;x+=15)for(let z=-260;z<=260;z+=15)if(groundAt(x*100,z*100).kind!=="water")land.push({x,z});setTerrain(land)},[sim]);
 useEffect(()=>saveDraft(m),[m]);
 useEffect(()=>{if(tab!=="browse")return;let alive=true;setBusy(true);setMsg("");communityApi<{rows:MissionRow[];more:boolean}>({action:"list",sort,page}).then(r=>{if(alive){setRows(r.rows);setMore(r.more);}}).catch(e=>{if(alive)setMsg(e.message)}).finally(()=>{if(alive)setBusy(false)});return()=>{alive=false}},[tab,sort,page]);
 const change=<K extends keyof CommunityMission>(key:K,value:CommunityMission[K])=>setM(old=>({...old,[key]:value}));
 const add=(x:number,z:number)=>{const e:Entity=[kind,x,z];if(m.e.length>=24||kind===0&&m.e.filter(a=>a[0]===0).length>=12){setMsg("Target limit reached.");return;}if(!validSite(kind,x,z)){setMsg(kind<=2?"Place ships in open water.":"Place buildings on land.");return;}if(m.e.some(a=>a[1]===x&&a[2]===z)){setMsg("That grid cell is occupied.");return;}setMsg("");change("e",[...m.e,e]);};
 const checked=()=>{const draft=validateMission(m);if(draft.e.some(e=>!validSite(...e)))throw Error("Move targets to valid land or water.");return draft;};
 const playtest=()=>{try{if(!sim)throw Error("Simulator not ready");const draft=checked();const key=JSON.stringify(draft);sim.startCommunityMission(draft);sessionTested=key;setTested(key);try{sessionStorage.setItem("f14.community.tested",key)}catch{}}catch(e){setMsg(String(e instanceof Error?e.message:e))}};
 const publish=async()=>{setBusy(true);setMsg("");try{const draft=checked();if(JSON.stringify(draft)!==tested)throw Error("Playtest the current draft before publishing.");if(!author||author==="GUEST PILOT")throw Error("Set a callsign in Pilot Record before publishing.");const code=await encodeMission(draft);const result=await communityApi<{id:string}>({action:"publish",author,code,key:publisherKey()});setMsg("Published! Mission "+result.id.slice(0,8));setPage(0);setSort("recent");setTab("browse");}catch(e){setMsg(e instanceof Error?e.message:String(e))}finally{setBusy(false)}};
 const play=async(id:string)=>{setBusy(true);setMsg("");try{const r=await communityApi<{code:string}>({action:"get",id});const draft=await decodeMission(r.code);if(!sim)throw Error("Simulator not ready");sim.startCommunityMission(draft);}catch(e){setMsg(e instanceof Error?e.message:String(e));setBusy(false)}};
 const rate=async(id:string,value:number)=>{setBusy(true);setMsg("");try{const r=await communityApi<{rating_count:number;rating_sum:number}>({action:"rate",id,value,key:publisherKey()});setRows(old=>old.map(a=>a.id===id?{...a,...r}:a));setMsg("Rating saved.");}catch(e){setMsg(e instanceof Error?e.message:String(e))}finally{setBusy(false)}};
 return <div className="menu-screen community-screen">
  <h3 className="menu-h3">COMMUNITY MISSIONS</h3>
  <div className="community-tabs"><button className={"menu-btn "+(tab==="browse"?"primary":"")} onClick={()=>{setTab("browse");setMsg("")}}>BROWSE MISSIONS</button><button className={"menu-btn "+(tab==="build"?"primary":"")} onClick={()=>{setTab("build");setMsg("")}}>BUILD A MISSION</button></div>
  {tab==="browse"?<>
    <label className="menu-row"><span>Sort</span><select value={sort} onChange={e=>{setSort(e.target.value);setPage(0)}}><option value="recent">Newest</option><option value="top">Top rated</option></select></label>
    {busy&&!rows.length?<p>Loading missions…</p>:!rows.length?<p>{msg?"Unable to load the library. Try again.":"No community missions yet. Be the first to build one."}</p>:rows.map(r=><article className="community-entry" key={r.id}><strong>{r.title}</strong><small>By {r.author} · {r.rating_count? (r.rating_sum/r.rating_count).toFixed(1)+" / 5 ("+r.rating_count+")":"Not rated yet"}</small><p>{r.description||"No briefing provided."}</p><div className="community-tabs"><button className="menu-btn primary" disabled={busy} onClick={()=>play(r.id)}>PLAY MISSION</button><label>Rate <select aria-label={"Rate "+r.title} disabled={busy} value="" onChange={e=>rate(r.id,Number(e.target.value))}><option value="" disabled>★</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n} stars</option>)}</select></label></div></article>)}
    <div className="community-tabs"><button className="menu-btn" disabled={busy||!page} onClick={()=>setPage(p=>p-1)}>PREVIOUS</button><button className="menu-btn" disabled={busy||!more} onClick={()=>setPage(p=>p+1)}>NEXT</button></div>
   </>:<>
    <label className="sortie-field"><span>MISSION TITLE</span><input maxLength={60} value={m.n} onChange={e=>change("n",e.target.value)}/></label>
    <label className="sortie-field"><span>BRIEFING</span><textarea maxLength={240} value={m.d} onChange={e=>change("d",e.target.value)}/></label>
    <div className="community-fields">
      <label>Start<select value={m.l} onChange={e=>change("l",Number(e.target.value) as 0|1)}><option value="0">Carrier</option><option value="1">Airfield</option></select></label>
      <label>Weather<select value={m.w} onChange={e=>change("w",Number(e.target.value) as 0|1|2)}>{["Clear","Overcast","Storm"].map((a,i)=><option value={i} key={a}>{a}</option>)}</select></label>
      <label>Time (hour)<input type="number" min={0} max={23} value={m.t} onChange={e=>change("t",Number(e.target.value))}/></label>
      <label>Objective<select value={m.o} onChange={e=>change("o",Number(e.target.value) as 0|1)}><option value="0">Destroy all targets</option><option value="1">Survive</option></select></label>
      {m.o===1&&<label>Seconds<input type="number" min={30} max={600} value={m.s} onChange={e=>change("s",Number(e.target.value))}/></label>}
    </div>
    <label className="menu-row"><span>Place target</span><select value={kind} onChange={e=>setKind(Number(e.target.value))}>{labels.map((label,i)=><option key={label} value={i}>{label}</option>)}</select></label>
    <svg className="community-map" viewBox="0 0 540 540" aria-label="Mission placement map" onClick={e=>{const b=e.currentTarget.getBoundingClientRect();add(Math.max(-270,Math.min(270,Math.round(((e.clientX-b.left)/b.width*2-1)*270))),Math.max(-270,Math.min(270,Math.round(((e.clientY-b.top)/b.height*2-1)*270))))}}>
      <rect width="540" height="540" fill="#173047"/>
      {Array.from({length:11},(_,i)=><path key={i} d={`M${i*54} 0V540 M0 ${i*54}H540`} stroke="#395166" strokeWidth="1"/>)}
      {terrain.map(p=><rect key={p.x+","+p.z} x={project(p.x)-7.5} y={project(p.z)-7.5} width="15" height="15" fill="#526c51"/>)}
      {carriers().map((c,i)=><g key={i}><rect x={project(c.x/100)-4} y={project(c.z/100)-7} width="8" height="14" fill="#8bc9ff"/><text x={project(c.x/100)+7} y={project(c.z/100)} fill="#c5e5ff" fontSize="10">CV</text></g>)}
      {m.e.map((a,i)=><g key={i} onClick={e=>{e.stopPropagation();change("e",m.e.filter((_,j)=>i!==j))}}><circle cx={project(a[1])} cy={project(a[2])} r="9" fill="#c64848" stroke="#ffe1df"/><text x={project(a[1])} y={project(a[2])+3} textAnchor="middle" fill="white" fontSize="9">{i+1}</text><title>{labels[a[0]]} (click to remove)</title></g>)}
      <text x="10" y="20" fontSize="13" fill="white">N ↑ · 54 km across</text>
    </svg>
    <small>Click the map to add a target. Click a numbered target to remove it. {m.e.length}/24 targets.</small>
    <div className="community-targets">{m.e.map((e,i)=><button key={i} className="menu-btn" onClick={()=>change("e",m.e.filter((_,j)=>j!==i))}>{i+1}. {labels[e[0]]} ×</button>)}</div>
    <div className="community-tabs"><button className="menu-btn" disabled={!m.e.length} onClick={()=>change("e",[])}>CLEAR TARGETS</button><button className="menu-btn primary" disabled={!sim||busy} onClick={playtest}>PLAYTEST</button><button className="menu-btn primary" disabled={busy||!m.e.length} onClick={publish}>PUBLISH PUBLICLY</button></div>
    <small>Drafts save on this device. Public missions are visible to everyone. Playtest after changes before publishing.</small>
   </>}
  {msg&&<p role="status" className="community-status">{msg}</p>}
  <button className="menu-btn" onClick={onBack}>BACK</button>
 </div>;
}
