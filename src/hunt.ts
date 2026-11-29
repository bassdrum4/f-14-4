// Small adapter for Bored's sequential hunt. No normal flight changes.
export const HUNT_CARRIER_NAME = "UNIDENTIFIED";
type Hunt = {x:number;z:number;token:number};
function readHunt(): Hunt | null {
  if(typeof window==="undefined" || window.parent===window)return null;
  try {
    const p=new URLSearchParams(location.search), ref=new URL(document.referrer);
    if(p.get("bored")!=="1" || ref.origin!==location.origin || !ref.pathname.startsWith("/bored/"))return null;
    const c=JSON.parse(p.get("hunt")||"null");
    if(c?.game!=="f-14" || !Number.isInteger(c.token) || !Number.isFinite(c.x) || !Number.isFinite(c.z) || Math.abs(c.x)>30000 || Math.abs(c.z)>30000)return null;
    return {x:c.x,z:c.z,token:c.token};
  }catch{return null;}
}
export const flightHunt=readHunt();
let sent=false;
export function reportHuntLanding(carrierName:string, crashed=false):void {
  if(sent||!flightHunt||carrierName!==HUNT_CARRIER_NAME)return;
  sent=true;
  window.parent.postMessage({type:"bored:hunt-found",game:"f-14",event:"land",token:flightHunt.token,...(crashed?{crashed:true}:{})},location.origin);
}
