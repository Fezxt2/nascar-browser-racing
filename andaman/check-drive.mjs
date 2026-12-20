import assert from 'node:assert/strict';
import {build} from './landscape.mjs';
import {sample,length} from './route.mjs';
import {drive,spawn,surface,tick} from './physics.mjs';
// Supply just the texture canvas in Node, keeping the actual road geometry.
globalThis.document={createElement:()=>({getContext:()=>({createImageData:(w,h)=>({data:new Uint8Array(4*w*h)}),putImageData(){},fillRect(){}})})};
const world=surface(build({add(){}}));
for(let s=0;s<length;s+=2){
 for(const o of [-6.4,-2.8,2.8,6.4]){
  const c=spawn(world,s,o);
  assert.equal(c.paved,4,'wheel support at '+s);
  assert.ok(Math.abs(c.y-sample(s).y)<.01);
 }
}
function run(c,seconds,input){
 for(let i=0;i<Math.round(seconds/tick);i++)drive(c,world,input);
 return c;
}
const uphill=run(spawn(world,12000),1,{gas:true});
const downhill=run(spawn(world,15200),1,{gas:true});
assert.ok(uphill.pitch>0&&downhill.pitch<0&&uphill.speed<downhill.speed);
const c=spawn(world,3500);
run(c,4,{gas:true});
assert.ok(c.gear>=2&&c.speed>22);
run(c,4,{brake:true});assert.ok(Math.abs(c.speed)<.1);
c.gear=-1;run(c,1,{gas:true});assert.ok(c.speed< -2);
for(const [s,o,d,limit] of [[3500,-4,1,-1.8],[13400,5,1,8.55],[24000,-5,-1,8.55]]){
 const v=spawn(world,s,o),p=sample(s);
 v.yaw+=d*Math.PI/2;v.vx=Math.cos(v.yaw)*97;v.vz=Math.sin(v.yaw)*97;
 run(v,.15,{});
 const lateral=()=>d*((v.z-p.z)*p.dx-(v.x-p.x)*p.dz);
 assert.ok(v.hit>0&&lateral()<=limit,'barrier '+s);
 const start=lateral();v.gear=-1;run(v,1,{gas:true});assert.ok(lateral()<start-1);
}
const grass=spawn(world,3300,-14);
assert.equal(grass.paved,0);
const seam=spawn(world,24998);run(seam,1,{gas:true});assert.ok(seam.s<10);
console.log('PASS: four wheels on 50,000 poses, grade, shifting, braking, reverse, barriers, grass and seam');

// Test driver only. The production vehicle never receives a target line.
const lap=spawn(world,0);
let travelled=0;
for(let i=0;i<240000&&travelled<length;i++){
 const target=sample(lap.s+18,-6.4);
 const dx=target.x-lap.x,dz=target.z-lap.z;
 const lateral=dz*Math.cos(lap.yaw)-dx*Math.sin(lap.yaw);
 const steer=Math.atan2(5.68*lateral,dx*dx+dz*dz)* (1+.012*lap.speed**2)/.52;
 const prev=lap.s;
 drive(lap,world,{gas:lap.speed<17,brake:lap.speed>18,steer});
 travelled+=(lap.s-prev+length*1.5)%length-length/2;
 assert.ok(lap.paved===4&&!lap.hit,'lap at '+lap.s);
}
assert.ok(travelled>=length);
console.log('PASS: drove 25 km without leaving pavement or hitting a barrier');
assert.equal(run(spawn(world),10,{}).s,12000);
