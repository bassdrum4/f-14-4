// Public F-14 missions. All table access is service-only; anonymous clients
// may browse and submit bounded, validated data. Browser tokens are informal
// publisher/voter identities, not verified Bored accounts.
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"content-type, authorization, apikey","Access-Control-Max-Age":"86400"};
const response=(body:object,status=200)=>new Response(JSON.stringify(body),{status,headers:{...CORS,"Content-Type":"application/json","Cache-Control":"no-store"}});
const bad=(error:string,status=400)=>response({ok:false,error},status);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const token=/^[a-f0-9]{32}$/;
const int=(v:unknown,a:number,b:number)=>typeof v==="number"&&Number.isInteger(v)&&v>=a&&v<=b;
const hex=(b:Uint8Array)=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function service(){let k="";try{k=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default||""}catch{}return k||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";}
async function digest(s:string){return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))));}
async function network(req:Request){const ip=req.headers.get("x-real-ip")||req.headers.get("cf-connecting-ip")||req.headers.get("x-forwarded-for")?.split(",")[0].trim()||"unknown";const day=new Date().toISOString().slice(0,10);return digest(service()+":"+day+":"+ip);}
async function db(path:string,payload?:object){
 const key=service();if(!key)throw Error("Missing backend credentials");
 const res=await fetch(Deno.env.get("SUPABASE_URL")+"/rest/v1/"+path,{method:payload?"POST":"GET",headers:{apikey:key,...(key.startsWith("ey")?{Authorization:"Bearer "+key}:{}),...(payload?{"Content-Type":"application/json"}:{})},body:payload?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(8000)});
 const data=await res.json();if(!res.ok){if(data.code==="P0001"||data.code==="P0002")return {error:data.message};console.error("F14 community database error",res.status,data.code);throw Error("Database unavailable");}return data;
}
// Resolve authenticated Bored identity from the verified JWT, not client metadata.
async function account(req:Request){
 const auth=req.headers.get("authorization")||"";
 if(!auth.startsWith("Bearer ")||!auth.slice(7).includes("."))return null;
 const response=await fetch(Deno.env.get("SUPABASE_URL")+"/auth/v1/user",{headers:{apikey:service(),Authorization:auth},signal:AbortSignal.timeout(8000)});
 if(!response.ok)return null;
 const user=await response.json();if(!uuid.test(user.id)||user.is_anonymous)return null;
 const rows=await db("profiles?select=handle&id=eq."+user.id+"&limit=1");
 if(!rows[0]?.handle)return null;
 return {id:user.id,name:rows[0].handle};
}
async function canonical(code:string){
 if(typeof code!=="string"||code.length>4096||!/^[A-Za-z0-9+/]+={0,2}$/.test(code))throw Error("Invalid mission code");
 const reader=new Blob([bytes(code)]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
 const chunks:Uint8Array[]=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>8192)throw Error("Mission too large");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const out=new Uint8Array(n);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.length;}
 const m=JSON.parse(new TextDecoder().decode(out));
 if(!m||m.v!==1||typeof m.n!=="string"||!m.n.trim()||m.n.length>60||typeof m.d!=="string"||m.d.length>240||!int(m.l,0,1)||!int(m.w,0,2)||!int(m.t,0,23)||!int(m.o,0,1)||!int(m.s,30,600)||!Array.isArray(m.e)||m.e.length<1||m.e.length>24||m.e.some((e:unknown)=>!Array.isArray(e)||e.length!==3||!int(e[0],0,7)||!int(e[1],-270,270)||!int(e[2],-270,270))||m.e.filter((e:number[])=>e[0]===0).length>12||new Set(m.e.map((e:number[])=>e[1]+":"+e[2])).size!==m.e.length)throw Error("Invalid mission data");
 const clean={v:1,n:m.n.trim(),d:m.d.trim(),l:m.l,w:m.w,t:m.t,o:m.o,s:m.s,e:m.e};
 const json=JSON.stringify(clean);
 const gz=new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
 return {clean,hash:await digest(json),payload:"\\x"+hex(gz)};
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:CORS});
 if(req.method!=="POST")return bad("POST required",405);
 try{
  if(Number(req.headers.get("content-length")||0)>6000)return bad("Request too large",413);
  const raw=await req.text();if(raw.length>6000)return bad("Request too large",413);
  let b;try{b=JSON.parse(raw)}catch{return bad("Invalid JSON")};if(!b||typeof b!=="object")return bad("Invalid request");
  if(b.action==="list"){
   if(!int(b.page,0,99)||!["recent","top"].includes(b.sort))return bad("Invalid page or sort");
   const rows=await db("rpc/f14_account_mission_list",{p_sort:b.sort,p_page:b.page});return response({ok:true,rows:rows.slice(0,20),more:rows.length>20});
  }
  if(b.action==="get"){
   if(typeof b.id!=="string"||!uuid.test(b.id))return bad("Invalid mission ID");
   const rows=await db("f14_community_missions?select=payload&id=eq."+b.id+"&limit=1");if(!rows.length)return bad("Mission not found",404);
   const v=rows[0].payload;if(typeof v!=="string"||!v.startsWith("\\x"))throw Error("Invalid stored payload");
   const gz=Uint8Array.from(v.slice(2).match(/../g)||[],(s:string)=>parseInt(s,16));
   return response({ok:true,code:btoa(String.fromCharCode(...gz))});
  }
  if(!["publish","rate","profile_get","profile_save"].includes(b.action))return bad("Unknown action");
  const identity=await account(req);
  if(b.account===true&&!identity)return bad("Sign in to Bored first.",401);
  if(b.action==="profile_get"||b.action==="profile_save"){
   if(!identity)return bad("Sign in to Bored first.",401);
   const state=b.action==="profile_save"?b.state:null;
   if(b.action==="profile_save"&&(!state||typeof state!=="object"||Array.isArray(state)||JSON.stringify(state).length>8000))return bad("Invalid settings");
   const profile=await db("rpc/f14_account_settings",{p_user:identity.id,p_state:state});
   return response({ok:true,profile});
  }
  if(!identity&&(typeof b.key!=="string"||!token.test(b.key)))return bad("Invalid browser token");
  const key=await digest(identity?"f14-account:"+identity.id:"f14-community:"+b.key);const net=await network(req);
  if(b.action==="publish"){
   // Legacy/standalone submissions remain unverified; do not trust a claimed Bored name.
   let c;try{c=await canonical(b.code)}catch{return bad("Invalid or oversized mission")};
   const common={p_title:c.clean.n,p_description:c.clean.d,p_publisher:key,p_network:net,p_hash:c.hash,p_payload:c.payload};
   const id=identity?await db("rpc/f14_account_publish",{...common,p_user:identity.id}):await db("rpc/f14_community_publish",{...common,p_author:typeof b.author==="string"&&/^[A-Za-z0-9_.-]{2,12}$/.test(b.author)?b.author:"Guest"});
   if(id?.error)return bad(id.error,429);return response({ok:true,id});
  }
  if(typeof b.id!=="string"||!uuid.test(b.id)||!int(b.value,1,5))return bad("Invalid rating");
  const result=await db("rpc/f14_community_rate",{p_id:b.id,p_voter:key,p_network:net,p_stars:b.value});
  if(result?.error)return bad(result.error,result.error==="Mission not found"?404:429);
  return response({ok:true,...result[0]});
 }catch(e){console.error("F14 community",String(e));return bad("Community service temporarily unavailable",503);}
});