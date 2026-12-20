import assert from 'node:assert/strict';
import {branches} from './branches.mjs';
import {sample} from './route.mjs';
import {surface,spawn,drive,enter,recover,tick} from './physics.mjs';
import {build} from './landscape.mjs';
globalThis.document={createElement:()=>({getContext:()=>({createImageData:(w,h)=>({data:new Uint8Array(4*w*h)}),putImageData(){},fillRect(){}})})};
const terrainData=build({add(){}});
const world=surface(terrainData);
assert.equal(branches.length,14);
assert.equal(branches.slice(0,6).reduce((sum,r)=>sum+r.size,0),14000);
for(const b of branches){
 const {id,start,end,size,dir,out,points}=b;
 assert.ok(Math.abs(b.metres-size)<.01);
 const path=[];
 for(let i=-60;i<0;i+=2)path.push(sample(start+i*dir,-6.4*dir));
 let min=Infinity,max=-Infinity;
 for(const [i,p] of points.entries()){
  for(const offset of [-p.width+.1,0,p.width-.1]){
   const x=p.x-offset*p.dz,z=p.z+offset*p.dx;
   const deck=world.groundAt(x,z,p.y);
   if(i>=10&&i<points.length-10)assert.equal(deck.road,id,b.name+' at '+i*2);
   if(deck.s!==null){
    const gap=deck.y-terrainData.land(x,z);
    min=Math.min(min,gap);max=Math.max(max,gap);
   }
  }
  path.push({x:p.x+2*p.dz,z:p.z-2*p.dx});
 }
 assert.ok(min>0&&max<(id===8||id===13?14:1.6),b.name+' ground '+min+' '+max);
 for(let i=2;i<=80;i+=2)path.push(sample(end+i*out,-6.4*out));
 const reset=recover(world,enter(world,id,size/2));
 assert.equal(reset.road,id);
 const car=spawn(world,start-60*dir,-6.4*dir);
 if(dir<0)car.yaw+=Math.PI;
 let k=0,visited=false;
 for(let step=0;step<(size+140)*30;step++){
  const gap=p=>Math.hypot(p.x-car.x,p.z-car.z);
  while(k+1<path.length&&gap(path[k+1])<gap(path[k]))k++;
  if(k>path.length-14)break;
  const p=path[k+4],x=p.x-car.x,z=p.z-car.z;
  const lateral=z*Math.cos(car.yaw)-x*Math.sin(car.yaw);
  const steer=Math.atan2(5.68*lateral,x*x+z*z)*(1+.012*car.speed**2)/.52;
  drive(car,world,{gas:car.speed<7,brake:car.speed>8,steer});
  if(car.road===id)visited=true;
  assert.ok(car.paved===4&&!car.hit,b.name+' contact at '+(k-30)*2+' road '+car.road+' wheels '+car.paved);
 }
 assert.ok(visited&&car.road===-1&&(car.s-end)*out>35,b.name+' exit '+car.s+' k '+k);
 console.log(b.name,b.metres.toFixed(3),min.toFixed(2),max.toFixed(2),'PASS');
}
