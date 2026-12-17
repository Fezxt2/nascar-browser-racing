// Runtime uses an offline profile extracted from the original GLB asphalt.
// No BVH construction or per-frame model-wide raycasts.
export const CAR_SCALE=.38, HALF_WIDTH=2.72*CAR_SCALE, HALF_LENGTH=4.65*CAR_SCALE;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
export function createRoute(rows,closed=true){
 if(rows.length<4||rows.some(r=>r.length<3||r.some(v=>!Number.isFinite(v))))throw Error('Invalid road profile');
 const points=closed?[...rows,rows[0]]:rows,dist=[0];
 for(let i=1;i<points.length;i++)dist.push(dist[i-1]+Math.hypot(...points[i].slice(0,3).map((v,j)=>v-points[i-1][j])));
 const length=dist.at(-1);
 function at(u){
  const d=(closed?((u%1)+1)%1:clamp(u,0,1))*length;let l=0,h=dist.length-1;
  while(h-l>1){let m=(l+h)>>1;if(dist[m]<=d)l=m;else h=m}
  const t=clamp((d-dist[l])/Math.max(.000001,dist[h]-dist[l]),0,1);
  return points[l].map((v,j)=>mix(v,points[h][j],t));
 }
 function tangent(u){const b=at(u-2/length),a=at(u+2/length),dx=a[0]-b[0],dz=a[2]-b[2],s=Math.hypot(dx,dz)||1;return {x:dx/s,z:dz/s}}
 function bounds(u){const a=at(u),margin=HALF_WIDTH+.28;return {lo:Math.min(0,(a[3]??0)+margin),hi:Math.max(0,(a[4]??0)-margin)}}
 function sample(u,lane=0){const a=at(u),t=tangent(u),b=bounds(u),l=closed?clamp(lane,b.lo,b.hi):0;
  const y=l<0?mix(a[1],a[5]??a[1],clamp(l/(a[3]||-1),0,1)):mix(a[1],a[6]??a[1],clamp(l/(a[4]||1),0,1));
  const x=a[0]-t.z*l,z=a[2]+t.x*l;return {x,y,z,dx:t.x,dz:t.z,lane:l}}
 return {length,at,bounds,sample,tangent};
}
// Full oriented car-body SAT, rather than relative progress/lane guesses.
export function overlaps(a,b,padding=.08){
 if(Math.abs(a.y-b.y)>1.4)return false;
 const d=[b.x-a.x,b.z-a.z],axes=[[a.dx,a.dz],[-a.dz,a.dx],[b.dx,b.dz],[-b.dz,b.dx]];
 for(const [x,z] of axes){
  const radius=c=>HALF_LENGTH*Math.abs(c.dx*x+c.dz*z)+HALF_WIDTH*Math.abs(-c.dz*x+c.dx*z);
  if(Math.abs(d[0]*x+d[1]*z)>=radius(a)+radius(b)+padding)return false;
 }
 return true;
}
export function effectiveGearLimit(base,ratio,wear,caution){return Math.min(base*ratio*wear,caution?42:Infinity)}
export function nextAutoGear(gear,speed,limit){if(gear<5&&speed>=limit(gear)*.92&&limit(gear+1)>limit(gear)*1.02)return gear+1;if(gear>1&&speed<limit(gear-1)*.65)return gear-1;return gear}
// Spatial hash of cross-sections of steep original model triangles at chassis height.
export function createWalls(segments){
 const grid=new Map(),size=8,key=(x,z)=>x+','+z;
 for(const seg of segments){const [x,z,X,Z]=seg;for(let i=Math.floor(Math.min(x,X)/size);i<=Math.floor(Math.max(x,X)/size);i++)for(let j=Math.floor(Math.min(z,Z)/size);j<=Math.floor(Math.max(z,Z)/size);j++){const k=key(i,j);if(!grid.has(k))grid.set(k,[]);grid.get(k).push(seg)}}
 function hit(car,padding=0){
  const cx=Math.floor(car.x/size),cz=Math.floor(car.z/size);
  for(let i=cx-1;i<=cx+1;i++)for(let j=cz-1;j<=cz+1;j++)for(const [x,z,X,Z,y] of grid.get(key(i,j))??[]){
   if(Math.abs(y-car.y-.55)>.85)continue;
   const local=(x,z)=>[(x-car.x)*car.dx+(z-car.z)*car.dz,-(x-car.x)*car.dz+(z-car.z)*car.dx];
   const a=local(x,z),b=local(X,Z),d=b.map((v,k)=>v-a[k]);let lo=0,hi=1;
   for(let k=0;k<2;k++){const r=(k===0?HALF_LENGTH:HALF_WIDTH)+padding;if(Math.abs(d[k])<1e-8){if(Math.abs(a[k])>r){lo=1;hi=0;break}}else{const p=(-r-a[k])/d[k],q=(r-a[k])/d[k];lo=Math.max(lo,Math.min(p,q));hi=Math.min(hi,Math.max(p,q));}}
   if(lo<=hi)return true;
  }return false
 }
 return {hit}
}
