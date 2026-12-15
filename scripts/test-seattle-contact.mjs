import assert from 'node:assert/strict';
import {wheelContact,resolveMotion} from '../seattle-contact.mjs';
import {driveStep,rejectMotion} from '../seattle-driving.mjs';

assert.equal(wheelContact([0,0,0,0],0,0)?.supports,4);
assert.equal(wheelContact([0,0,0,undefined],0,0)?.supports,3);
assert.ok(wheelContact([0,.5,0,.5],.25,0));
assert.ok(wheelContact([0,undefined,undefined,.4],.2,0));
assert.equal(wheelContact([0,0,undefined,undefined],0,0),null);
assert.equal(wheelContact([undefined,undefined,undefined,undefined],undefined,0),null);
assert.equal(wheelContact([4,4,4,4],4,0),null);
const prev={x:0,z:0,y:0,yaw:0},next={x:1,z:1,y:0,yaw:0};
const contact={y:0,pitch:0,roll:0,supports:4};
const slide=resolveMotion(next,prev,p=>({contact,blocked:p.x>0}),.01);
assert.ok(slide.slid&&slide.pose.x===0&&slide.pose.z===1);
assert.equal(resolveMotion(next,prev,()=>({contact,blocked:true}),.01).pose,null);

// Model a car resting against a barrier; brake hold must survive rejected motion.
const s={x:0,y:0,z:0,yaw:0,vx:0,vz:0,speed:0,steer:0};
for(let i=0;i<40;i++){
 const last={...s};
 driveStep(s,.01,{steer:0,throttle:false,accel:-5,brake:1,cap:350/3.6});
 rejectMotion(s,last);
}
assert.ok(s.reverse&&s.reverseHold>=.25);
assert.equal(s.speed,0);
driveStep(s,.01,{steer:0,throttle:false,accel:-5,brake:1,cap:350/3.6});
assert.ok(s.z<0&&s.reverse);
console.log('PASS: Seattle contact, collision sliding and reverse recovery (synthetic probes)');
