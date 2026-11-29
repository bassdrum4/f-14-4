import { connectBored, hubConnected, hubExpected, hubCall } from "./bored";
export const KINDS = ["fighter","ship","patrol","hangar","tank","warehouse","bunker","radar"] as const;
export type EntityKind = typeof KINDS[number];
export type Entity = [kind: number, x: number, z: number]; // 100 m grid, absolute procedural-world coordinates
export type CommunityMission = {v:1; n:string; d:string; l:0|1; w:0|1|2; t:number; o:0|1; s:number; e:Entity[]};
export const DRAFT_KEY="f14.community.draft.v1";
export const DEFAULT_MISSION:CommunityMission={v:1,n:"New mission",d:"",l:0,w:0,t:12,o:0,s:120,e:[]};
const integer=(x:unknown,a:number,b:number):x is number=>typeof x==="number"&&Number.isInteger(x)&&x>=a&&x<=b;
export function validateMission(x:unknown):CommunityMission {
  if(!x||typeof x!=="object") throw Error("Invalid mission");
  const m=x as CommunityMission;
  if(m.v!==1||typeof m.n!=="string"||!m.n.trim()||m.n.length>60||typeof m.d!=="string"||m.d.length>240||
    !integer(m.l,0,1)||!integer(m.w,0,2)||!integer(m.t,0,23)||!integer(m.o,0,1)||!integer(m.s,30,600)||
    !Array.isArray(m.e)||m.e.length<1||m.e.length>24||m.e.some(e=>!Array.isArray(e)||e.length!==3||!integer(e[0],0,KINDS.length-1)||!integer(e[1],-270,270)||!integer(e[2],-270,270))||
    m.e.filter(e=>e[0]===0).length>12||new Set(m.e.map(e=>e[1]+":"+e[2])).size!==m.e.length) throw Error("Mission must have 1–24 valid targets (maximum 12 fighters), a title and valid settings.");
  return {v:1,n:m.n.trim(),d:m.d.trim(),l:m.l,w:m.w,t:m.t,o:m.o,s:m.s,e:m.e.map(e=>[...e])};
}
export async function encodeMission(m:CommunityMission):Promise<string>{
  const bytes=new TextEncoder().encode(JSON.stringify(validateMission(m)));
  const gz=await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  return btoa(String.fromCharCode(...new Uint8Array(gz)));
}
export async function decodeMission(code:string):Promise<CommunityMission>{
  if(typeof code!=="string"||code.length>4096||!/^[A-Za-z0-9+/]+={0,2}$/.test(code))throw Error("Invalid mission code");
  const bytes=Uint8Array.from(atob(code),c=>c.charCodeAt(0));
  const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  let n=0; const chunks:Uint8Array[]=[];
  try {for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>8192)throw Error("Mission too large");chunks.push(value);}}
  finally {await reader.cancel().catch(()=>{});}
  const out=new Uint8Array(n);let pos=0;for(const c of chunks){out.set(c,pos);pos+=c.length;}
  return validateMission(JSON.parse(new TextDecoder().decode(out)));
}
export function readDraft():CommunityMission {try{const raw=localStorage.getItem(DRAFT_KEY);if(raw){const m=JSON.parse(raw);if(m.v===1&&Array.isArray(m.e)){const empty=m.e.length===0;const clean=validateMission({...m,e:empty?[[0,0,0]]:m.e});return {...clean,e:empty?[]:clean.e};}}}catch{}return {...DEFAULT_MISSION,e:[]};}
export function saveDraft(m:CommunityMission){try{localStorage.setItem(DRAFT_KEY,JSON.stringify(m));}catch{}}
let sessionPublisher="";
export function publisherKey():string {const k="f14.community.publisher";let id=sessionPublisher;try{id=localStorage.getItem(k)||id;}catch{}if(!/^[a-f0-9]{32}$/.test(id)){id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");try{localStorage.setItem(k,id);}catch{}}sessionPublisher=id;return id;}
export type MissionRow={id:string;title:string;description:string;author:string;created_at:string;rating_count:number;rating_sum:number;verified?:boolean;tier?:number};
export async function communityApi<T>(body:object):Promise<T>{
 await connectBored();
 const action=(body as {action?:string}).action;
 if(hubConnected()&&action&&action!=="get")return hubCall<T>(action,body);
 if(hubExpected()&&["publish","rate"].includes(action??""))throw Error("Bored connection unavailable. Reopen F-14 from Bored and try again.");
 const res=await fetch("https://djdpttltfmwkofdrvkem.supabase.co/functions/v1/f14-community",{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 const out=await res.json();if(!res.ok||!out.ok)throw Error(out.error||"Community service unavailable");return out as T;
}
