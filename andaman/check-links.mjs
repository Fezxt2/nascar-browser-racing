import assert from 'node:assert/strict';
import {sample,wrap,length} from './route.mjs';
import {turns,branches,opening,repairs} from './branches.mjs';
import {surface,drive,spawn,tick} from './physics.mjs';
import {build} from './landscape.mjs';
import {guide,instructions} from './navigation.mjs';
globalThis.document={createElement:()=>({getContext:()=>({createImageData:(w,h)=>({data:new Uint8Array(4*w*h)}),putImageData(){},fillRect(){}})})};
const world=surface(build({add(){}}));
for(const u of turns){
 assert.ok(opening(u)&&!opening(u+33));
 for(const dir of [-1,1]){
  const car=spawn(world,u,-6.4*dir);
  if(dir<0)car.yaw+=Math.PI;
  const theta=car.yaw;
  let i=0;
  while(car.yaw-theta<Math.PI-.045&&i++<1400){
   drive(car,world,{steer:1,gas:car.speed<3.6,brake:car.speed>4});
   assert.ok(car.paved===4&&!car.hit,'turn at '+u+' dir '+dir+' fails '+car.s);
  }
  const p=sample(car.s);
  const lat=(car.z-p.z)*p.dx-(car.x-p.x)*p.dz;
  assert.ok(i<1400&&lat*dir>2,'cross '+u);
 }
}
console.log('10 openings × both directions PASS');
for(const goal of branches.slice(0,13))for(const d of [-1,1]){
 const route=guide(8500,d,goal);
 assert.ok(route.total>0&&route.total<=length+goal.size);
 if(goal.dir!==d)assert.notEqual(route.via,'exit');
}
const reverse=spawn(world,0,6.4);
reverse.yaw+=Math.PI;
let distance=0;
for(let i=0;i<240000&&distance<length;i++){
 const t=sample(reverse.s-18,6.4),x=t.x-reverse.x,z=t.z-reverse.z;
 const steering=Math.atan2(5.68*(z*Math.cos(reverse.yaw)-x*Math.sin(reverse.yaw)),x*x+z*z)*(1+.012*reverse.speed**2)/.52;
 const prev=reverse.s;
 drive(reverse,world,{gas:reverse.speed<17,brake:reverse.speed>18,steer:steering});
 distance+=wrap(prev-reverse.s+length/2)-length/2;
 assert.ok(reverse.paved===4&&!reverse.hit);
}
assert.ok(distance>=length);
console.log('Opposite loop PASS',distance);
const hint=instructions(spawn(world,180),-1);
assert.ok(hint.includes('หมู่บ้าน')&&hint.includes('กลับรถ'));
world.works.visible=true;
for(const {s,dir} of repairs){
 for(const lane of [6.4,2.8]){
  const c=spawn(world,s-dir*12,-lane*dir);
  if(dir<0)c.yaw+=Math.PI;
  assert.match(instructions(c,-1,true),/เบี่ยงขวา/);
  let hit=false;
  for(let i=0;i<2300&&!hit&&(c.s-s)*dir<160;i++){
   const q=sample(c.s+12*dir,-lane*dir),x=q.x-c.x,z=q.z-c.z;
   drive(c,world,{gas:c.speed<13,steer:Math.atan2(5.68*(z*Math.cos(c.yaw)-x*Math.sin(c.yaw)),x*x+z*z)*(1+.012*c.speed**2)/.52});
   const p=sample(c.s);
   const lateral=dir*((c.x-p.x)*p.dz-(c.z-p.z)*p.dx);
   hit=!!c.hit||Math.abs(lateral-lane)>1;
  }
  assert.equal(hit,lane===6.4,'closure at '+s+' '+lane);
  if(!hit)assert.ok((c.s-s)*dir>=160);
 }
}
console.log('Dual hints and roadworks PASS');
