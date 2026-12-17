import assert from 'node:assert/strict';
import {createFixedClock,createInputs,STEP,GEAR_RATIOS,autoGear,speedLimit,engineRpm,bodyOverlap,chooseLane,PIT_SERVICE_SECONDS,serviceVehicle} from './game-core.mjs';
const run=fps=>{const sim=createFixedClock();let distance=0,speed=0,time=0;for(let i=0;i<fps*30;i++)sim.advance(1/fps,true,dt=>{speed=Math.min(60,speed+24*dt);distance+=speed*dt;time+=dt});return {distance,time,ticks:sim.ticks}};
const ref=run(60);for(const fps of [30,45,90,120,144])assert.deepEqual(run(fps),ref);assert.equal(ref.ticks,1800);
let sim=createFixedClock();let n=0;sim.advance(1,true,()=>n++);assert.equal(n,6);assert(sim.dropped>.89);sim.advance(5,false,()=>{throw Error('paused tick')});sim.advance(STEP,true,()=>n++);assert.equal(n,7);sim.reset();assert.equal(sim.ticks,0);
for(const config of [[96,1,1,Infinity],[96,.72,.76,Infinity],[92,.66,1,Infinity],[350/3.6,.72,.88,Infinity],[92,.9,1,28]]){
 let gear=1,speed=0,limit=g=>speedLimit(config[0],g,config[1],config[2],config[3]);for(let i=0;i<1800;i++){gear=autoGear(gear,speed,limit);speed=Math.min(limit(gear),speed+22*STEP)}assert(speed<=limit(gear));assert.equal(gear,config[3]===28?2:5);assert(engineRpm(speed,limit(gear),true)>=7900);
}
const input=createInputs();input.key('w',true);input.pointer(1,'a');input.pointer(2,'w');input.pointer(3,'w');input.release(2);assert(input.pressed('w')&&input.pressed('a'));input.key('w',false);assert(input.pressed('w'));input.release(3);assert(!input.pressed('w')&&input.pressed('a'));input.clear();assert(!input.pressed('a'));
const a={x:0,y:0,z:0,dx:0,dz:1};assert(bodyOverlap(a,{...a,z:8},2.7,4.6));assert(!bodyOverlap(a,{...a,x:6},2.7,4.6));assert(!bodyOverlap(a,{...a,y:4},2.7,4.6));assert(bodyOverlap(a,{...a,x:4,dx:1,dz:0},2.7,4.6));
const self={lane:0,progress:0},other={lane:0,progress:10},rear={lane:-6,progress:-8};assert.equal(chooseLane({current:0,candidates:[-6,0,6],cars:[self,other,rear],self,gap:(a,b)=>b.progress-a.progress}),6);
let car={damage:70,fuel:23,tireWear:18,repair:PIT_SERVICE_SECONDS};serviceVehicle(car);assert.deepEqual(car,{damage:0,fuel:100,tireWear:100,repair:0});
console.log('PASS fixed-step 30/45/60/90/120/144Hz, pause, catchup cap, all gear profiles, multitouch, SAT, AI lane reservation, pit service');

assert.equal(engineRpm(97.9,100,true),8100);
assert.equal(engineRpm(100,100,true),8100);
