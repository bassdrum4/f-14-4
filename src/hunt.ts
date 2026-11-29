// Small adapter for Bored's sequential hunt. No normal flight changes.
type Hunt = {x:number;z:number;token:number};
function readHunt(): Hunt | null {
  if(typeof window==="undefined" || window.parent===window)return null;
  try {
    const p=new URLSearchParams(location.search), ref=new URL(document.referrer);
    if(p.get("bored")!=="1" || ref.origin!==location.origin || !ref.pathname.startsWith("/bored/"))return null;
    const c=JSON.parse(p.get("hunt")||"null");
    if(c?.game!=="f-14" || !Number.isInteger(c.token) || !Number.isFinite(c.x) || !Number.isFinite(c.z) || Math.abs(c.x)>25000 || Math.abs(c.z)>25000)return null;
    return {x:c.x,z:c.z,token:c.token};
  }catch{return null;}
}
export const flightHunt=readHunt();
export function huntRunway(x:number,z:number):boolean {
  return !!flightHunt && Math.abs(x-flightHunt.x)<=500 && Math.abs(z-flightHunt.z)<=1100;
}
export function huntHeight(x:number,z:number,base:number):number {
  if(!flightHunt)return base;
  const d=Math.hypot(Math.max(0,Math.abs(x-flightHunt.x)-500),Math.max(0,Math.abs(z-flightHunt.z)-1100));
  if(d<=600)return 35-80*d/600;
  return d<1000 ? -45+(base+45)*(d-600)/400 : base;
}
let sent=false;
export function reportHuntLanding(x:number,z:number):void {
  if(sent||!flightHunt||!huntRunway(x,z))return;
  sent=true;
  window.parent.postMessage({type:"bored:hunt-found",game:"f-14",event:"land",token:flightHunt.token},location.origin);
}
