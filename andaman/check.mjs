import assert from 'node:assert/strict';
import {length,wrap,sample,lanes,zones,edge,zone} from './route.mjs';
assert.equal(length,25000);
assert.equal(lanes.length,4);
assert.equal(wrap(-1),24999);
zones.forEach(([s],i)=>assert.equal(zone(s),i));
let metres=0,maxGrade=0,minRadius=Infinity;
const cells=new Map();
for(let s=0;s<length;s+=2){
 const a=sample(s),b=sample(s+2),run=Math.hypot(b.x-a.x,b.z-a.z);
 metres+=Math.hypot(run,b.y-a.y);
 maxGrade=Math.max(maxGrade,Math.abs(b.y-a.y)/run);
 minRadius=Math.min(minRadius,run/Math.hypot(a.dx-b.dx,a.dz-b.dz));
 for(const o of [-edge,...lanes,edge]){
  const p=sample(s,o),q=sample(s+2,o);
  assert.ok((q.x-p.x)*a.dx+(q.z-p.z)*a.dz>1.5,'folded road at '+s);
  assert.ok(Math.abs(Math.hypot(p.x-a.x,p.z-a.z)-Math.abs(o))<1e-7);
 }
 const i=Math.floor(a.x/24),j=Math.floor(a.z/24);
 for(let x=i-1;x<=i+1;x++)for(let z=j-1;z<=j+1;z++){
  for(const p of cells.get(x+','+z)||[]){
   if(Math.min(s-p.s,length-s+p.s)>32)assert.ok(Math.hypot(a.x-p.x,a.z-p.z)>22);
  }
 }
 const k=i+','+j;if(!cells.has(k))cells.set(k,[]);cells.get(k).push({...a,s});
}
assert.ok(Math.abs(metres-length)<1);
assert.ok(maxGrade<.08&&minRadius>50);
assert.deepEqual(sample(length),sample(0));
console.log({metres,maxGrade,minRadius});

// Read actual triangulated tile vertices, including both sides of each seam.
import {terrain} from './landscape.mjs';
const grid=new Map();
terrain({add(m){
 const pos=m.geometry.attributes.position;
 for(let i=0;i<pos.count;i++){
  const key=pos.getX(i)*10000+pos.getZ(i),y=pos.getY(i);
  if(grid.has(key))assert.equal(grid.get(key),y);
  grid.set(key,y);
 }
 m.geometry.dispose();
}});
function elevation(x,z){
 const a=Math.floor(x/12)*12,b=Math.floor(z/12)*12,u=(x-a)/12,v=(z-b)/12;
 const y=(i,j)=>grid.get((a+i)*10000+b+j);
 return y(0,0)*(1-Math.max(u,v))+y(12,12)*Math.min(u,v)+y(0,12)*Math.max(v-u,0)+y(12,0)*Math.max(u-v,0);
}
let clearance=Infinity,drop=0;
for(let s=0;s<length;s++){
 for(let offset=-10;offset<=10;offset+=2){
  const p=sample(s,offset),gap=p.y-elevation(p.x,p.z);
  clearance=Math.min(clearance,gap);
  if(s<23000)drop=Math.max(drop,gap);
 }
}
console.log({clearance,drop});
assert.ok(clearance>.05&&drop<1.6);

// Pass climbs without intermediate flats. Sample both hillsides off the pavement.
assert.equal(sample(14800).y,247);
let ridge=Infinity,valley=Infinity;
for(let s=12000;s<14800;s+=10){
 const p=sample(s),left=sample(s,-60),right=sample(s,60);
 assert.ok(sample(s+10).y>p.y);
 ridge=Math.min(ridge,elevation(left.x,left.z)-p.y);
 valley=Math.min(valley,p.y-elevation(right.x,right.z));
}
console.log({ridge,valley});
assert.ok(ridge>12&&valley>12);
