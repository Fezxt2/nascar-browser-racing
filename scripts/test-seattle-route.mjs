import assert from 'node:assert/strict';
import {bodyOverlap} from '../game-core.mjs';
import fs from 'node:fs';
import {SeattleRoute,stepSeattleAI,trafficCap} from '../seattle-route.mjs';
// Synthetic geometry only for regression tests, never loaded by the game.
const n=2400,points=Array.from({length:n},(_,i)=>{const a=2*Math.PI*i/n;return [400*Math.cos(a),10*Math.sin(a*2),400*Math.sin(a)]});
const fixture={closed:true,points,laneBounds:points.map(()=>[-8,8]),laneOffsets:Array.from({length:49},(_,i)=>i*.5-12),laneHeights:points.map(p=>Array(49).fill(p[1]))};
const data=process.env.SEATTLE_ROUTE_JSON?JSON.parse(fs.readFileSync(process.env.SEATTLE_ROUTE_JSON,'utf8')):fixture;
const route=new SeattleRoute(data);
assert.throws(()=>new SeattleRoute({...data,closed:false}));
for(let i=0;i<route.n;i++){
 for(const fraction of [0,.25,.5,.75]){
  const progress=(i+fraction)/route.n,[lo,hi]=route.limits(progress);
  assert(lo<=hi);
  for(const lane of [lo-10,0,hi+10]){
   const p=route.sample(progress,lane);
   assert(Object.values(p).every(Number.isFinite));
   assert(p.lane>=lo-1e-8&&p.lane<=hi+1e-8);
  }
 }
}
assert.deepEqual(route.sample(0),route.sample(1));
const cars=Array.from({length:8},(_,i)=>({routeProgress:-(15+32*i)/route.length,lane:0,speed:0,lap:-1,baseSpeed:64+i*2}));
let minGap=Infinity,steps=0,contacts=0;
for(;steps<60000&&cars.some(c=>c.lap<5);steps++){
 stepSeattleAI(route,cars,.05);
 for(let i=0;i<cars.length;i++){
  const c=cars[i],p=route.sample(c.routeProgress,c.lane);
  assert(Object.values(p).every(Number.isFinite));
  for(let j=i+1;j<cars.length;j++){const o=cars[j],q=route.sample(o.routeProgress,o.lane);if(Math.abs(c.lane-o.lane)<5.5)minGap=Math.min(minGap,Math.abs(route.gap(c.routeProgress,o.routeProgress)));if(bodyOverlap(p,q,2.72*.84,4.65*.84))contacts++;}
 }
}
console.log({contacts,minGap,laps:cars.map(c=>c.lap)});assert(cars.every(c=>c.lap>=5));assert.equal(contacts,0);assert(minGap>7.8);
const human={routeProgress:0,lane:0,speed:0,lap:0,human:true};
const follower={routeProgress:-10/route.length,lane:0,speed:25,lap:-1,baseSpeed:80};
assert.equal(trafficCap(route,follower,[human,follower]),0);
stepSeattleAI(route,[human,follower],.04);assert.equal(follower.speed,0);assert.equal(human.routeProgress,0);
console.log(JSON.stringify({test:'Seattle route regression',fixture:process.env.SEATTLE_ROUTE_JSON?'measured':'synthetic',laps:cars.map(c=>c.lap),minimumGap:minGap,simulatedSeconds:steps*.05}));

