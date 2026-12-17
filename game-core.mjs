// Pure shared simulation primitives. Rendering never determines a physics step.
export const STEP=1/60,MAX_STEPS=6,PIT_SERVICE_SECONDS=6;
export const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export function createFixedClock(step=STEP,maxSteps=MAX_STEPS){
 let accumulator=0,dropped=0,total=0;
 return {step,reset(){accumulator=0;dropped=0;total=0},suspend(){accumulator=0},advance(seconds,active,fn){
  if(!active){accumulator=0;return 0}
  const elapsed=Math.max(0,Number.isFinite(seconds)?seconds:0),budget=step*maxSteps;
  dropped+=Math.max(0,elapsed-budget);accumulator+=Math.min(elapsed,budget);
  let n=0;while(accumulator+1e-9>=step&&n<maxSteps){accumulator=Math.max(0,accumulator-step);total++;n++;if(fn(step)===false){accumulator=0;break}}
  return n
 },get dropped(){return dropped},get ticks(){return total},get remainder(){return accumulator}}
}
// Every map uses the same gear ratio and effective cap for acceleration, RPM and shifting.
export const GEAR_RATIOS=Object.freeze([0,.23,.42,.61,.8,1]);
export function speedLimit(base,gear,wear=1,weather=1,cautionCap=Infinity){
 return Math.max(0,Math.min(base*GEAR_RATIOS[clamp(gear,1,5)]*wear*weather,cautionCap))
}
export function autoGear(gear,speed,limit){
 if(gear<5&&speed>=limit(gear)*.92&&limit(gear+1)>limit(gear)*1.02)return gear+1;
 if(gear>1&&speed<limit(gear-1)*.65)return gear-1;
 return gear
}
export function engineRpm(speed,cap,throttle,idle=900,redline=8100){
 const load=clamp(Math.abs(speed)/Math.max(1,cap),0,1);return Math.min(redline,Math.round(idle+load*(redline-idle)+(throttle&&load<.98?180:0)))
}
export function createInputs(){
 const keyboard=new Set(),pointers=new Map();
 return {keyboard,pointers,key(k,on){on?keyboard.add(k):keyboard.delete(k)},pointer(id,k){pointers.set(id,k)},release(id){pointers.delete(id)},pressed(k){return keyboard.has(k)||[...pointers.values()].includes(k)},clear(){keyboard.clear();pointers.clear()}}
}
// Oriented rectangular body SAT; dimension values are chosen by the map's model scale.
export function bodyOverlap(a,b,halfWidth,halfLength,padding=.08,vertical=1.8){
 if(Math.abs(a.y-b.y)>vertical)return false;
 const dx=b.x-a.x,dz=b.z-a.z;if(Math.hypot(dx,dz)>2*Math.hypot(halfWidth,halfLength)+padding)return false;
 for(const [x,z] of [[a.dx,a.dz],[-a.dz,a.dx],[b.dx,b.dz],[-b.dz,b.dx]]){
  const radius=c=>halfLength*Math.abs(c.dx*x+c.dz*z)+halfWidth*Math.abs(-c.dz*x+c.dx*z);
  if(Math.abs(dx*x+dz*z)>=radius(a)+radius(b)+padding)return false
 }return true
}
// Shared lane reservation based on front and rear gaps. Maps provide measured boundaries.
export function chooseLane({current,candidates,cars,self,gap,clearance=5.2,lookAhead=22,lookBehind=12}){
 const free=candidates.filter(lane=>cars.every(o=>{if(o===self||o.pitMode||o.pitPhase)return true;const g=gap(self,o);return g>lookAhead||g< -lookBehind||Math.abs(o.lane-lane)>=clearance}));
 return free.length?free.reduce((a,b)=>Math.abs(a-current)<=Math.abs(b-current)?a:b):null
}
export function serviceVehicle(car){car.damage=0;car.fuel=100;car.tireWear=100;car.repair=0}
