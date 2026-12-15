// Mesh contact acceptance and collision sliding; no route constraints.
export function wheelContact(ys,center,previousY){
 const valid=ys.filter(Number.isFinite),hasCenter=Number.isFinite(center);
 if(valid.length<3&&!(valid.length===2&&hasCenter))return null;
 if(valid.length===2&&((Number.isFinite(ys[0])&&Number.isFinite(ys[1]))||(Number.isFinite(ys[2])&&Number.isFinite(ys[3]))||(Number.isFinite(ys[0])&&Number.isFinite(ys[2]))||(Number.isFinite(ys[1])&&Number.isFinite(ys[3]))))return null;
 const mean=valid.reduce((a,b)=>a+b,0)/valid.length;
 const base=hasCenter?center:mean;
 if(base-previousY>1.1||previousY-base>1.4||Math.max(...valid,base)-Math.min(...valid,base)>2.5)return null;
 const h=ys.map((y,i)=>Number.isFinite(y)?y:hasCenter&&Number.isFinite(ys[3-i])?2*center-ys[3-i]:mean);
 return {y:h.reduce((a,b)=>a+b,0)/4,pitch:-Math.atan2((h[2]+h[3]-h[0]-h[1])/2,4.8),roll:Math.atan2((h[1]+h[3]-h[0]-h[2])/2,3.8),supports:valid.length};
}
export function resolveMotion(next,previous,probe,dt){
 const direct=probe(next,previous);
 if(direct.contact&&!direct.blocked)return {pose:{...next,...direct.contact},reason:null,slid:false};
 const dx=next.x-previous.x,dz=next.z-previous.z;
 const choices=[];
 if(Math.abs(dx)>1e-5&&Math.abs(dz)>1e-5){
  choices.push({...next,z:previous.z},{...next,x:previous.x});
 }
 if(Math.abs(next.yaw-previous.yaw)>1e-5)choices.push({...next,yaw:previous.yaw});
 choices.sort((a,b)=>Math.hypot(b.x-previous.x,b.z-previous.z)-Math.hypot(a.x-previous.x,a.z-previous.z));
 for(const candidate of choices){
  const check=probe(candidate,previous);
  if(check.contact&&!check.blocked){
   const vx=(candidate.x-previous.x)/dt,vz=(candidate.z-previous.z)/dt;
   return {pose:{...candidate,...check.contact,vx,vz,speed:Math.hypot(vx,vz),reverse:Math.sin(candidate.yaw)*vx+Math.cos(candidate.yaw)*vz<-.05},reason:direct.blocked?'wall':'ground',slid:true};
  }
 }
 return {pose:null,reason:direct.blocked?'wall':'ground',slid:false};
}
