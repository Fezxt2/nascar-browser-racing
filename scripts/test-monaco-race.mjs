import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {decodeMonacoRoute,createMonacoTrack} from '../monaco-track.mjs';
import {createMonacoRace} from '../monaco-race.mjs';

const rows=await decodeMonacoRoute(await readFile(new URL('../assets/monaco-route.b64',import.meta.url),'utf8'));
const track=createMonacoTrack(rows);
assert.equal(rows.length,950);
assert.equal(track.noPit,true);
assert.ok(track.length>3200&&track.length<3500,'course length');
assert.ok(Math.max(...rows.map(p=>p[1]))-Math.min(...rows.map(p=>p[1]))>35,'elevation');
for(let i=0;i<rows.length;i++){
 const a=rows[i],b=rows[(i+1)%rows.length];
 assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<5,'continuous closed loop');
 assert.ok(a[3]>3&&a[4]>3,'usable measured road bounds');
 const u=i/rows.length,p=track.sample(u),projection=track.project(p.x,p.z,u);
 assert.ok(Math.abs(projection.progress-u)<.0003,'sample/project agreement');
 assert.ok(Math.abs(track.speedCap(u,1))<=track.speedCap(u,0)+.01,'wet grip cap');
}
assert.ok(Math.hypot(track.sample(0).x-track.sample(1).x,track.sample(0).z-track.sample(1).z)<.001,'loop seam');
const race=createMonacoRace(track,{difficulty:'medium',wetness:0,carCount:1});
assert.equal(race.requestPit(),false);
race.placeCar(0,.01,0);let car=race.cars[0];
Object.assign(car,{fuel:8,tireWear:10,damage:90});
for(let i=0;i<120;i++)race.step(1/60,{brake:true,cap:30});
assert.equal(car.reverse,true,'reverse is supported');
assert.ok(car.routeProgress<.01,'reverse moves backwards');
assert.equal(car.pitRequested,false,'critical wear never requests pit');
assert.equal(car.pitMode,false);
race.reset({difficulty:'medium',carCount:1,wetness:0});
race.placeCar(0,-.003,0);
for(let i=0;i<300;i++)race.step(1/60,{throttle:true,cap:35,accel:24,steer:0});
assert.ok(race.cars[0].lap>=0,'forward crossing starts lap');
race.reset({difficulty:'hard',carCount:8,wetness:.55});
race.placeCar(0,.45,-7);
let maxLap=-1;
for(let i=0;i<60*260;i++){
 race.step(1/60,{throttle:false,brake:false,steer:0,cap:95});
 for(const c of race.cars){
  assert.ok([c.x,c.y,c.z,c.speed,c.lane,c.routeProgress,c.yaw].every(Number.isFinite),'finite race state');
  assert.equal(c.pitMode,false);assert.equal(c.pitRequested,false);
  if(c.index){const bounds=track.boundsAt(c.routeProgress,2.6);assert.ok(c.lane>=bounds.min-.02&&c.lane<=bounds.max+.02,'AI respects measured lane bounds');maxLap=Math.max(maxLap,c.lap)}
 }
}
assert.ok(maxLap>=1,'at least one AI completes a full lap');
console.log('Monaco route, slopes, road widths, reverse, timing, AI laps and no-pit regression passed',JSON.stringify({length:track.length,samples:rows.length,maxLap}));
