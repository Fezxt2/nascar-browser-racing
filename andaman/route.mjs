// Metres, Y up, north = -Z. Positive offset is right of forward travel.
export const length=25000, lanes=[-6.4,-2.8,2.8,6.4], edge=10;
export const zones=[[0,'Andaman Town'],[3000,'Palm Highway'],[7000,'Limestone Valley'],
 [12000,'Mountain Pass'],[15000,'Andaman Coast'],[20000,'Fisherman Village'],[23000,'Sunset Bridge']];
export const wrap=s=>((s%length)+length)%length;
export const zone=s=>zones.findLastIndex(([start])=>wrap(s)>=start);
const knots=[[2400,2200],[2630,1600],[2580,780],[2720,0],[2700,-1100],[2480,-1780],
 [2080,-2070],[1890,-2700],[1350,-3100],[810,-2900],[280,-3150],[-270,-2880],
 [-690,-2420],[-1220,-2780],[-1770,-2700],[-1640,-2250],[-1950,-1900],
 [-2450,-1730],[-2510,-1500],[-2190,-1210],[-2170,-1020],[-2630,-780],[-2330,-260],[-2730,200],
 [-2480,720],[-2900,1200],[-2670,1750],[-2350,1960],[-2030,2370],
 [-1350,2560],[-680,2420],[0,2290],[1000,2310],[1920,2390]];
const profile=[[0,9],[2200,13],[4100,31],[5600,21],[7000,55],[8300,34],[9800,92],
 [11400,52],[14800,247],[17700,46],
 [18600,47],[20000,11],[21700,6],[23000,9],[24000,21],[25000,9]];
export function height(s){
 const i=profile.findIndex(([d])=>s<=d);
 if(i<=0)return 9;
 const [a,h]=profile[i-1],[b,k]=profile[i],t=(s-a)/(b-a);
 // Blend the first and last 250 metres into a sustained grade.
 if(a===11400||a===14800){
  const span=b-a,d=s-a,ramp=250;
  const rise=d<ramp?d*d/(2*ramp):d>span-ramp?
   span-ramp-(span-d)**2/(2*ramp):d-ramp/2;
  return h+(k-h)*rise/(span-ramp);
 }
 return h+(k-h)*t*t*(3-2*t);
}
function spline(i,t,axis){
 const get=j=>knots[(i+j+knots.length)%knots.length][axis];
 const a=get(-1),b=get(0),c=get(1),d=get(2);
 return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
}
const step=2;
function buildPath(){
 const raw=[],table=[];
 let total=0;
 for(let i=0;i<knots.length;i++)for(let j=0;j<256;j++){
  const x=spline(i,j/256,0),z=spline(i,j/256,1),p=raw.at(-1);
  if(p)total+=Math.hypot(x-p.x,z-p.z);
  raw.push({x,z,d:total});
 }
 total+=Math.hypot(raw[0].x-raw.at(-1).x,raw[0].z-raw.at(-1).z);
 raw.push({...raw[0],d:total});
 // Allocate horizontal length after subtracting the vertical component.
 let run=0;
 for(let s=0;s<=length;s+=step){
  if(s)run+=Math.sqrt(step**2-(height(s)-height(s-step))**2);
  table.push({y:height(s),run});
 }
 let j=1;
 for(const p of table){
  const d=p.run/run*total;
  while(j<raw.length-1&&raw[j].d<d)j++;
  const a=raw[j-1],b=raw[j],t=(d-a.d)/(b.d-a.d);
  p.x=(a.x+t*(b.x-a.x))*run/total;
  p.z=(a.z+t*(b.z-a.z))*run/total;
 }
 table.pop();
 return table;
}
const path=buildPath();
export function sample(s,offset=0){
 const u=wrap(s)/step,i=Math.floor(u),t=u-i,n=path.length;
 const a=path[i],b=path[(i+1)%n],prev=path[(i+n-1)%n],next=path[(i+2)%n];
 let dx=(b.x-prev.x)*(1-t)+(next.x-a.x)*t,dz=(b.z-prev.z)*(1-t)+(next.z-a.z)*t;
 const norm=Math.hypot(dx,dz);
 dx/=norm;dz/=norm;
 return {x:a.x+(b.x-a.x)*t-offset*dz,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t+offset*dx,dx,dz};
}
