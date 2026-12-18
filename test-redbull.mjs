import {chooseLane,PIT_SERVICE_SECONDS,serviceVehicle} from './game-core.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRoute,createWalls,overlaps as rbrOverlaps,CAR_SCALE,HALF_WIDTH,HALF_LENGTH,effectiveGearLimit,nextAutoGear} from './redbull-physics.mjs';
let rng=Number(process.env.NBR_SEED||14);Math.random=()=>((rng=Math.imul(1664525,rng)+1013904223|0)>>>0)/4294967296;
const profile=JSON.parse(fs.readFileSync('assets/redbull-ring-profile.json','utf8')),rbrRoad=createRoute(profile.samples),rbrPit=createRoute(profile.pit,false),rbrWalls=createWalls(profile.walls);
const rbrTrackLength=rbrRoad.length,rbrPitLength=rbrPit.length,rbrPitEntry=profile.pitEntry,rbrPitExit=profile.pitExit;
for(let i=0;i<10000;i++){const u=i/10000,b=rbrRoad.bounds(u);for(const lane of [b.lo,0,b.hi])assert(!rbrWalls.hit(rbrRoad.sample(u,lane)),`road wall ${u} ${lane}`)}
for(let i=0;i<=5000;i++)assert(!rbrWalls.hit(rbrPit.sample(i/5000)));
assert(Math.hypot(rbrRoad.sample(rbrPitEntry).x-rbrPit.sample(0).x,rbrRoad.sample(rbrPitExit).z-rbrPit.sample(1).z)<.01);
let count=0;for(let i=0;i<1000;i++){let u=i/1000,b=rbrRoad.bounds(u);if(!rbrOverlaps(rbrRoad.sample(u,b.lo),rbrRoad.sample(u,b.hi)))count++}assert(count>950);
const make=()=>({routeProgress:-.008,lane:0,speed:0,damage:0,lap:-1,pitMode:false,hitCooldown:0,wallCooldown:0,think:0,baseSpeed:80,laneTarget:0});
const player=make(),rivals=Array.from({length:7},(_,i)=>({...make(),routeProgress:-.035-i*32/rbrTrackLength,lane:i%2===0?-1.5:1.5,laneTarget:i%2===0?-1.5:1.5,baseSpeed:76+i%4*4}));
let selectedRaceMode='race',selectedDifficulty='easy',selectedGearbox='auto',cautionTimer=0,rbrCollisionCount=0,pitRequested=false,currentGear=1;
const dayWet=0,updateDayWeather=()=>{}; // Isolated dry physics run without WebGL.
const difficultySettings={easy:{noDamage:true}},THREE={MathUtils:{clamp:(x,l,h)=>Math.min(h,Math.max(l,x)),lerp:(a,b,t)=>a+(b-a)*t}};
const $=()=>({textContent:''}),effect=()=>{},pos=()=>{},updateVehicleWear=()=>{},updateRaceControl=()=>{},updateHUD=()=>{},playerSpeedFactor=()=>.72,GEAR_POWER=[0,1.42,1.18,1,.86,.74],REDLINE_RPM=8100;
const getRbrGearLimit=(g=currentGear)=>effectiveGearLimit(92*(1-player.damage/130),[0,.23,.42,.61,.8,1][g],playerSpeedFactor(),false),getEngineRPM=()=>900+7200*player.speed/getRbrGearLimit();
const updateAutomaticGear=()=>{currentGear=nextAutoGear(currentGear,player.speed,getRbrGearLimit)};
const advanceRbrLap=(c,a,b)=>{if(Math.floor(b)>Math.floor(a))c.lap++;return false};
const rbrBounds=u=>rbrRoad.bounds(u);
const html=fs.readFileSync('index.html','utf8'),source=html.slice(html.indexOf('function rbrCars()'),html.indexOf('const sharedWheelGeometry'));
const run=eval(source+`
(()=>{let maxGear=1,passed=0,overlap=0;
 for(let i=0;i<14000;i++){let dt=.025;player.hitCooldown=Math.max(0,player.hitCooldown-dt);player.wallCooldown=Math.max(0,player.wallCooldown-dt);tickRedBullRing(dt,true,false,Math.sin(i*.006)*.5);maxGear=Math.max(maxGear,currentGear);const cars=rbrCars();for(let j=0;j<cars.length;j++)for(let k=j+1;k<cars.length;k++)if(rbrOverlaps(rbrPose(cars[j]),rbrPose(cars[k])))overlap++}
 console.log('race',player.lap,player.routeProgress,'gear',maxGear,'overlap',overlap,'collisions',rbrCollisionCount);if(player.lap<3)console.log('stuck',rbrCars().map(c=>({p:c.routeProgress,l:c.lane,s:c.speed,b:rbrBounds(c.routeProgress),pose:rbrPose(c),blocked:rbrBlock(c,rbrRoad.sample(c.routeProgress+.00001,c.lane))==='wall'?'wall':rbrCars().indexOf(rbrBlock(c,rbrRoad.sample(c.routeProgress+.00001,c.lane)))})));assert(player.lap>=3);assert(maxGear===5);assert(overlap===0);
 selectedRaceMode='qualifying';Object.assign(player,make(),{routeProgress:rbrPitEntry-.008,speed:20,damage:70,fuel:50,tireWear:30});currentGear=1;pitRequested=true;let entered=false,repaired=false,exited=false;
 for(let i=0;i<10000;i++){tickRedBullRing(.025,true,player.pitPhase==='repair',0);if(player.pitMode)entered=true;if(player.damage===0)repaired=true;if(entered&&!player.pitMode){exited=true;break}}
 console.log('pit',entered,repaired,exited,player.routeProgress,player.lap);assert(entered&&repaired&&exited);assert(Math.abs(player.routeProgress-rbrPitExit)<.001)
})()`);
console.log('pass road geometry, original obstacle cross-sections, car SAT, race and pit simulation');

assert.throws(()=>createRoute(Array.from({length:4},()=>[0,0,0])),/Invalid road profile length/);
