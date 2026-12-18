import assert from 'node:assert/strict';
import {STEP,PIT_SERVICE_SECONDS} from '../game-core.mjs';
import {LAP,HALF,WIDTH,ENTRY,LIMIT,PIT_LANE,PIT_TRAVEL,PIT_LENGTH,PIT_WIDTH,STALLS,
  stallNumbers,stallPitch,boxAt,gap,profile,surface,pitSurface,pitProgress,pitOffset,advance} from '../daytona-track.mjs';
import {grid,pose,slipstream,stepField} from '../daytona-race.mjs';
const close=(a,b,eps=1e-6)=>assert(Math.abs(a-b)<eps,`${a} differs from ${b}`);
const dist=(a,b)=>Math.hypot(a.x-b.x,(a.y||0)-(b.y||0),a.z-b.z);
const degrees=s=>profile(s).bank*180/Math.PI;
close(degrees(0),18);
close(degrees(930),31);
close(degrees(-930),31);
close(degrees(LAP/2),3);
close(profile(930).curvature,1/304.8);
close(profile(1650).z,profile(2350).z);
assert(profile(0).z>profile(450).z+75);
assert(advance(930,4,30)<advance(930,-4,30));
for(const seam of [0,LAP/2,LAP]){
  const a=profile(seam-.001),b=profile(seam+.001);
  close(dist(a,b),.002);
  close(a.dx,b.dx,.00001);close(a.dz,b.dz,.00001);
}
let metres=0,previous=profile(0);
for(let i=1;i<=24000;i++){
  const s=i*LAP/24000,p=profile(s);
  const inside=surface(s,-HALF),wall=surface(s,HALF);
  close(dist(wall,inside),WIDTH);
  close(wall.y-inside.y,12.192*Math.sin(p.bank));
  assert(dist(previous,p)<.168);
  metres+=dist(previous,p);previous=p;
}
close(metres,4023.36,.001);
close(PIT_LENGTH,487.68);close(PIT_WIDTH,18.288);
assert.equal(STALLS,43);
assert.equal(new Set(stallNumbers).size,43);
[24,3,7,11,15,19,23,27].forEach((number,index)=>{
  const p=pitSurface(boxAt(index));
  assert.equal(stallNumbers[Math.round(p.x/stallPitch)+21],number);
  close(pitOffset(boxAt(index),index),-5.8);
});
close(dist(surface(-ENTRY,PIT_LANE),pitSurface(0)),0);
close(dist(surface(ENTRY,PIT_LANE),pitSurface(PIT_TRAVEL)),0);
close(pitProgress(PIT_TRAVEL/2),0);
for(let i=1;i<=5000;i++){
  const a=(i-1)*PIT_TRAVEL/5000,b=i*PIT_TRAVEL/5000;
  assert(pitProgress(b)>pitProgress(a));
  assert(dist(pitSurface(a,pitOffset(a,0)),pitSurface(b,pitOffset(b,0)))<.26);
}
const options={wet:0,difficulty:'medium',steer:0,pitRequested:false,noDamage:false,caution:false};
const field=n=>{const cars=Array.from({length:n},(_,i)=>({baseSpeed:76+((i+3)%4)*4}));grid(cars);return cars};
{
  const [p,other]=field(2);
  Object.assign(p,{distance:LAP-4,lane:1,speed:60});
  Object.assign(other,{distance:3,lane:1,speed:12});
  close(gap(p,other),7);assert(slipstream(p,[p,other])>0);
  let contact=false;
  for(let i=0;i<12;i++){
    contact=stepField([p,other],STEP,options).contact||contact;
    assert(gap(p,other)>=4.69);
  }
  assert(contact&&p.damage>0);
  p.lane=LIMIT;p.speed=45;
  assert(stepField([p],STEP,{...options,steer:-1}).wall);
  stepField([p],STEP,{...options,steer:1});
  assert(p.lane<LIMIT);
}
{
  const [p]=field(1);
  Object.assign(p,{distance:LAP-ENTRY-175,speed:96,lane:4,damage:68,fuel:5,tireWear:7,lap:0});
  const phases=new Set();
  let service=0,crossings=0;
  for(let i=0;i<60*65;i++){
    const before=pose(p),lap=p.lap;
    stepField([p],STEP,{...options,pitRequested:true});
    assert(dist(before,pose(p))<1.7);
    if(p.lap!==lap)crossings++;
    if(p.pitMode){
      assert(p.speed<=24.58);phases.add(p.pitPhase);
      if(p.pitPhase==='repair'){service+=STEP;close(p.speed,0);close(pose(p).x,0)}
    }else if(phases.size)break;
  }
  assert.deepEqual([...phases],['in','repair','out']);
  close(service,PIT_SERVICE_SECONDS,STEP+.00001);
  assert.equal(crossings,1);
  close(p.distance,LAP+ENTRY);close(p.lane,PIT_LANE);
  assert.deepEqual([p.fuel,p.tireWear,p.damage,p.pitMode],[100,100,0,false]);
}
// A follower at the minimum following distance used to veto every move
// toward the pits. The same input must still reject actual side contact.
{
  const [p,r]=field(2);
  Object.assign(p,{distance:LAP-ENTRY-105,speed:54,lane:-1.72});
  Object.assign(r,{distance:p.distance-4.7,speed:54,lane:-2,laneTarget:-2,think:10});
  const request={...options,pitRequested:true};
  stepField([p,r],STEP,request);
  assert(p.lane< -1.72,'a queue behind the player must allow pit entry');
  for(let i=0;i<240&&!p.pitMode;i++){
    p.speed=Math.min(p.speed+.45,65);
    stepField([p,r],STEP,request);
  }
  assert(p.pitMode&&p.pitPhase==='in');
  grid([p,r]);
  Object.assign(p,{distance:360,speed:40,lane:0});
  Object.assign(r,{distance:360,speed:40,lane:-2.6,laneTarget:-2.6,think:10});
  assert(stepField([p,r],STEP,{...options,steer:1}).contact);
  close(p.lane,0);
}
// Simultaneous pit exit and traffic on the inside lane.
{
  const [p,r]=field(2);
  Object.assign(r,{pitMode:true,pitPhase:'out',pitLap:1,pitProgress:1-53/PIT_TRAVEL,distance:LAP+ENTRY-53,speed:24});
  Object.assign(p,{distance:r.distance-31,lane:-4.7,speed:68});
  for(let i=0;i<360;i++){
    stepField([p,r],STEP,options);
    const a=pose(p),b=pose(r);
    assert(Math.abs((a.x-b.x)*a.dx+(a.z-b.z)*a.dz)>4.2||Math.abs((a.x-b.x)*a.dz-(a.z-b.z)*a.dx)>2.4);
  }
  assert(!r.pitMode);
}
for(const wet of [0,1]){
  const cars=field(8);
  for(let i=0;i<60*105;i++){
    cars[0].speed=Math.min(82-wet*16,cars[0].speed+.5);
    stepField(cars,STEP,{...options,wet});
    for(const c of cars){
      assert(Math.abs(c.lane)<=LIMIT);
      assert(Number.isFinite(c.routeProgress));
      for(const o of cars)if(o.index>c.index&&Math.abs(c.lane-o.lane)<2.59)assert(Math.abs(gap(c,o))>=4.69);
    }
  }
  assert(cars.every(c=>c.lap>=1));
}
console.log('PASS Daytona 4023.36 m, bank, seam, pit service and merge, position, contact, eight-car dry and wet laps');
