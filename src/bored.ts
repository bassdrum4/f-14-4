// Only the Bored hub can answer these requests. No login token enters F-14.
type Identity={name:string|null;tier:number};
let identity:Identity|null=null;
let connected=false;
let pending:Promise<Identity|null>|null=null;
const ORIGIN="https://bassdrum4.github.io";
export function hubIdentity(){return identity}
export function hubConnected(){return connected}
export function hubExpected(){try{return typeof window!=="undefined"&&window.parent!==window&&(new URLSearchParams(location.search).get("bored")==="1"||(new URL(document.referrer).origin===ORIGIN&&new URL(document.referrer).pathname.startsWith("/bored/")))}catch{return false}}
export function hubCall<T>(op:string,payload:object={}):Promise<T>{
 return new Promise((resolve,reject)=>{
  if(typeof window==="undefined"||window.parent===window){reject(Error("Bored is not connected."));return;}
  const id=crypto.randomUUID();
  const listener=(event:MessageEvent)=>{
   if(event.source!==window.parent||event.origin!==ORIGIN||event.data?.type!=="bored:f14-result"||event.data.id!==id)return;
   cleanup();if(event.data.error)reject(Error(event.data.error));else resolve(event.data.result as T);
  };
  const timer=setTimeout(()=>{cleanup();reject(Error("Bored connection timed out."));},op==="identity"?10000:15000);
  const cleanup=()=>{clearTimeout(timer);window.removeEventListener("message",listener)};
  window.addEventListener("message",listener);
  window.parent.postMessage({type:"bored:f14-call",id,op,payload},ORIGIN);
 });
}
export function connectBored():Promise<Identity|null>{
 if(pending)return pending;
 if(!hubExpected())return Promise.resolve(null);
 pending=hubCall<Identity>("identity").then(result=>{
  if(!result||!(result.name===null||typeof result.name==="string"))return null;
  connected=true;identity={name:result.name,tier:[1,2,3].includes(result.tier)?result.tier:0};return identity;
 }).catch(()=>{pending=null;return null;});
 return pending;
}
