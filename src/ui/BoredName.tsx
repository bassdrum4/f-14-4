export function BoredName({name,tier=0}:{name:string;tier?:number}){
 const t=[1,2,3].includes(tier)?tier:0;
 return t?<span className={"inv-name inv-name-"+t} title={["","Plus One","Enabler","Bad Influence"][t]} aria-label={name+" — "+["","Plus One","Enabler","Bad Influence"][t]}>{name}</span>:<>{name}</>;
}
