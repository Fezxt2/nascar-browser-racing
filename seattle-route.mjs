import {chooseLane,bodyOverlap} from './game-core.mjs';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const wrap=(x,n)=>((x%n)+n)%n;
export class SeattleRoute {
 constructor(d){
  if(d?.closed!==true||!Array.isArray(d.points)||d.points.length<100||d.points.length>20000||d.points.some(p=>p.length!==3||!p.every(Number.isFinite)))throw Error('Invalid closed Seattle route');
  this.p=d.points;this.n=this.p.length;this.bounds=d.laneBounds;this.heights=d.laneHeights;this.offsets=d.laneOffsets;
  if(!Array.isArray(this.bounds)||this.bounds.length!==this.n||!Array.isArray(this.heights)||this.heights.length!==this.n||!Array.isArray(this.offsets)||this.offsets.length!==49||this.bounds.some(b=>b.length!==2||!b.every(Number.isFinite)||b[1]-b[0]<6)||this.heights.some(h=>h.length!==49))throw Error('Missing measured road bounds');
  this.length=this.p.reduce((sum,p,i)=>sum+Math.hypot(...p.map((v,k)=>v-this.p[(i+1)%this.n][k])),0);
  this.caps=this.p.map((p,i)=>{const a=this.p[wrap(i-12,this.n)],b=this.p[(i+12)%this.n];const u=[p[0]-a[0],p[2]-a[2]],v=[b[0]-p[0],b[2]-p[2]];const angle=Math.acos(clamp((u[0]*v[0]+u[1]*v[1])/(Math.hypot(...u)*Math.hypot(...v)),-1,1));return clamp(Math.sqrt(11*12/Math.max(.002,angle)),12,80)});
 }
 index(progress){const f=wrap(progress,1)*this.n,i=Math.floor(f);return [i,(i+1)%this.n,f-i]}
 limits(progress){const [i,j]=this.index(progress);return [Math.max(this.bounds[i][0],this.bounds[j][0])+3,Math.min(this.bounds[i][1],this.bounds[j][1])-3]}
 height(i,lane){const x=clamp((lane-this.offsets[0])/.5,0,48),a=Math.floor(x),b=Math.min(48,a+1);const h=this.heights[i];return Number.isFinite(h[a])&&Number.isFinite(h[b])?h[a]+(h[b]-h[a])*(x-a):this.p[i][1]}
 sample(progress,lane=0){const [i,j,f]=this.index(progress),a=this.p[i],b=this.p[j],before=this.p[wrap(i-3,this.n)],after=this.p[(i+3)%this.n],dx=after[0]-before[0],dz=after[2]-before[2],len=Math.hypot(dx,dz),[lo,hi]=this.limits(progress);lane=clamp(lane,lo,hi);return {x:a[0]+(b[0]-a[0])*f-dz/len*lane,y:this.height(i,lane)*(1-f)+this.height(j,lane)*f,z:a[2]+(b[2]-a[2])*f+dx/len*lane,dx:dx/len,dz:dz/len,lane}}
 speedCap(progress){const [i]=this.index(progress);let cap=80;for(let k=0;k<=100;k+=5)cap=Math.min(cap,Math.sqrt(this.caps[(i+k)%this.n]**2+2*18*k*this.length/this.n));return cap}
 gap(a,b){return wrap(b-a+.5,1)*this.length-this.length/2}
}
export function trafficCap(route,car,cars){let cap=Infinity;for(const other of cars){if(other===car)continue;const gap=route.gap(car.routeProgress,other.routeProgress);if(gap>0&&gap<150&&Math.abs(other.lane-car.lane)<5.5)cap=Math.min(cap,Math.sqrt(Math.max(0,other.speed**2+2*18*(gap-12))));}return cap}
export function stepSeattleAI(route,cars,dt,caution=false,scale=1){
 const snapshot=cars.map(c=>({...c}));
 for(let i=0;i<cars.length;i++){
  const c=cars[i],old=snapshot[i];if(c.human)continue;
  let [lo,hi]=route.limits(old.routeProgress),[aheadLo,aheadHi]=route.limits(old.routeProgress+Math.max(12,old.speed*.5)/route.length);
  lo=Math.max(lo,aheadLo);hi=Math.min(hi,aheadHi);
  const candidates=lo<=hi?[lo,clamp(0,lo,hi),hi]:[0];
  const targetLane=chooseLane({current:old.lane,candidates,cars:snapshot,self:old,gap:(a,b)=>route.gap(a.routeProgress,b.routeProgress),clearance:5.5,lookAhead:Math.max(25,old.speed*.7),lookBehind:15})??old.lane;
  const [nowLo,nowHi]=route.limits(old.routeProgress);
  let lane=clamp(old.lane+clamp(targetLane-old.lane,-2.5*dt,2.5*dt),nowLo,nowHi);
  const target=Math.min(c.baseSpeed*scale,route.speedCap(old.routeProgress),trafficCap(route,{...old,lane},snapshot.filter(o=>o!==old)),caution?42:Infinity);
  c.speed=Math.max(0,Math.min(target,old.speed+15*dt));
  let next=old.routeProgress+c.speed*dt/route.length;
  let pose=route.sample(next,lane);
  // Do not enter an occupied body footprint; preserve the previous pose if needed.
  for(let j=0;j<snapshot.length;j++){if(i===j)continue;const other=route.sample(snapshot[j].routeProgress,snapshot[j].lane);if(bodyOverlap(pose,other,2.72*.84,4.65*.84)){next=old.routeProgress;pose=route.sample(next,old.lane);c.speed=Math.min(c.speed,snapshot[j].speed);break}}
  c.lap+=Math.floor(next)-Math.floor(old.routeProgress);c.routeProgress=next;c.lane=pose.lane
 }
}
