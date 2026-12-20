import {sample} from './route.mjs';

// Opposite carriageway runs toward decreasing chainage. All exits turn left.
const plans=[
 ['Village',400,2350,3500,24,[[.12,.5],[.26,1],[.5,.81],[.67,.96],[.86,.61]]],
 ['Fuel station',2900,3350,700,20,[[.2,.85],[.4,1],[.65,1],[.82,.8]]],
 ['Viewpoint',11900,15200,4000,249,[[.13,.51],[.31,1],[.45,.79],[.63,1.04],[.76,.61],[.88,.58]]],
 ['Beach',19900,18500,2500,4,[[.13,.53],[.32,.88],[.54,1],[.75,.87],[.88,.46]]],
 ['Sea parking',18100,17600,800,26,[[.22,.77],[.4,1],[.62,1],[.8,.71]]],
 ['Harbour',22400,21000,2500,5,[[.14,.58],[.38,1],[.55,.95],[.72,1.04],[.87,.47]]],
 ['Garage',960,400,800,14,[[.2,.78],[.43,1],[.7,.94],[.87,.53]]],
 ['Test track',2320,1280,1800,17,[[.12,.74],[.28,1],[.74,1],[.9,.73]]],
 ['Skyway',4920,2900,2400,52,[[.17,.65],[.41,.96],[.71,.98],[.9,.51]]],
 ['Camp',6090,5300,1200,43,[[.22,.7],[.47,1],[.74,.6]]],
 ['Hill temple',7370,6580,1400,92,[[.16,.61],[.43,1],[.74,.86],[.85,.42]]],
 ['Dam',9170,7800,1800,63,[[.13,.56],[.33,1],[.69,1],[.86,.6]]],
 ['Waterfall',10900,10060,1400,94,[[.12,.53],[.46,1],[.67,.85],[.83,.6]]],
 ['Turnback bridge',2500,2500,520,24,[]]
];
export const turns=[400,2900,5100,7600,9850,12250,14700,17350,20100,22700];
export const opening=s=>turns.some(u=>Math.abs(s-u)<32);
export const titles=['หมู่บ้าน','ปั๊มน้ำมัน','จุดชมวิว','ชายหาด','ลานจอดริมทะเล','ท่าเรือ','อู่รถ','สนามทดสอบ','ทางด่วนยกระดับ','ลานกางเต็นท์','วัดบนเขา','สันเขื่อน','น้ำตก','สะพานกลับรถ'];

function makeBranch([name,start,end,size,level,shape],id){
 const bridge=start===end,dir=bridge?1:Math.sign(end-start),out=bridge?-1:dir;
 const a=sample(start,-10*dir),b=sample(end,-10*out);
 const x=b.x-a.x,z=b.z-a.z,h=Math.hypot(x,z);
 function lead(p,sign){
  return {x:p.x+dir*(sign*p.dx*36+p.dz*33),z:p.z+dir*(sign*p.dz*36-p.dx*33)};
 }
 const ease=t=>t*t*(3-2*t);
 function ramp(t){
  const r=.11;
  return (t<r?t*t/(2*r):t>1-r?1-r-(1-t)**2/(2*r):t-r/2)/(1-r);
 }
 function altitude(t){
  return t<.46?a.y+(level-a.y)*ramp(t/.46):t>.54?level+(b.y-level)*ramp((t-.54)/.46):level;
 }
 function trace(scale){
  const pts=bridge?[a,lead(a,1),...[[83,-77],[.8*scale,-81],[scale,-42],[scale,42],[.8*scale,81],[83,77],[36,43]].map(([d,o])=>sample(start+d,o)),b]:[a,lead(a,1),...shape.map(([u,v])=>({x:a.x+x*u+z/h*v*scale,z:a.z+z*u-x/h*v*scale})),lead(b,-1),b];
  if(id===2){pts[pts.length-3]={x:b.x+160,z:b.z-160};}
  const raw=[];let run=0;
  for(let i=0;i<pts.length-1;i++){
   const A=pts[Math.max(0,i-1)],B=pts[i],C=pts[i+1],D=pts[Math.min(pts.length-1,i+2)];
   const dist=(p,q)=>Math.sqrt(Math.hypot(p.x-q.x,p.z-q.z));
   const t0=dist(A,B),t1=dist(B,C),t2=dist(C,D);
   function value(k,t){
    const chord=C[k]-B[k];
    const m=t0?(chord*t0*t0+(B[k]-A[k])*t1*t1)/(t0*t0+t1*t1):chord;
    const n=t2?(chord*t2*t2+(D[k]-C[k])*t1*t1)/(t2*t2+t1*t1):chord;
    return B[k]+(C[k]-B[k])*ease(t)+t*(1-t)*((1-t)*m-t*n);
   }
   for(let j=i?1:0;j<=256;j++){
    const p={x:value('x',j/256),z:value('z',j/256)},prev=raw.at(-1);
    if(prev)run+=Math.hypot(p.x-prev.x,p.z-prev.z);
    raw.push({...p,run});
   }
  }
  let metres=0,k=1;
  const points=[];
  for(let d=0;d<=size;d+=2){
   const r=d/size*run;
   while(k<raw.length-1&&raw[k].run<r)k++;
   const u=raw[k-1],v=raw[k],t=(r-u.run)/(v.run-u.run);
   const p={x:u.x+t*(v.x-u.x),z:u.z+t*(v.z-u.z),y:altitude(d/size)};
   // Match the main road grade across the entire junction apron.
   const join=d<size/2?start:end,m=d<size/2?a:b;
   const gap=Math.min(d,size-d);
   if(gap<105){
    const along=(p.x-m.x)*m.dx+(p.z-m.z)*m.dz;
    p.y+=(sample(join+along).y-p.y)*(1-ease(Math.min(1,Math.max(0,(gap-34)/71))));
   }
   const prev=points.at(-1);
   if(prev)metres+=Math.hypot(p.x-prev.x,p.y-prev.y,p.z-prev.z);
   points.push(p);
  }
  return {points,metres};
 }
 let lo=bridge?132:0,hi=size;
 for(let n=0;n<24;n++){
  const mid=(lo+hi)/2;
  if(trace(mid).metres<size)lo=mid;else hi=mid;
 }
 const {points,metres}=trace(hi);
 for(let i=0;i<points.length;i++){
  const p=points[i],u=points[Math.max(i-1,0)],v=points[Math.min(i+1,points.length-1)];
  const r=Math.hypot(v.x-u.x,v.z-u.z);
  p.dx=(v.x-u.x)/r;p.dz=(v.z-u.z)/r;p.grade=(v.y-u.y)/r;
  const t=Math.abs(i*2-size/2);
  p.lift=(bridge?8:id===8?12:0)*ease(Math.min(1,i*2/130,(size-i*2)/130));
  p.width=(bridge||id===8||id===7)?5:5+((id===4||id===1)?10:6)*ease(Math.min(1,Math.max(0,(75-t)/38)));
 }
 return {id,name,start,end,dir,out,size,points,metres};
}
export const branches=plans.map(makeBranch);

// Coordinates of the temporary left lane closure in each travel direction.
export const repairs=[{s:1450,dir:1},{s:16300,dir:1},{s:21600,dir:-1},{s:11500,dir:-1}];
export function repairOffset(d){
 return 9-4*Math.min(1,d/44,(144-d)/44);
}
