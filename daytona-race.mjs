import {chooseLane,clamp,PIT_SERVICE_SECONDS,serviceVehicle} from './game-core.mjs';
import {LAP,gap,advance,lapMetres,ENTRY,LIMIT,PIT_TRAVEL,PIT_LANE,accessLane,boxAt,pitProgress,pitOffset,pitSurface,surface} from './daytona-track.mjs';

// The same longitudinal clearance governs following and lateral movement.
// A bumper-to-bumper queue must still let the lead car turn into the pits.
const clearance=4.7;
export function grid(cars){
  cars.forEach((car,index)=>{
    const distance=-24-13*Math.floor(index/2)-(index%2)*2.5;
    const lane=index%2?2:-2;
    Object.assign(car,{index,distance,routeProgress:distance/LAP,lane,laneTarget:lane,
      lap:-1,speed:0,think:0,pitMode:false,pitPhase:null,pitProgress:0,repair:0,
      hitCooldown:0,wallCooldown:0,damage:0,turnSignal:0});
  });
}

export function pose(car,ahead=0){
  if(!car.pitMode)return surface(car.distance+ahead,car.lane);
  const m=car.pitProgress*PIT_TRAVEL+ahead;
  return pitSurface(m,pitOffset(m,car.index));
}
export function slipstream(car,cars){
  let boost=0;
  for(const other of cars){
    if(other===car||other.pitMode||Math.abs(car.lane-other.lane)>2.3)continue;
    const distance=gap(car,other);
    if(distance>4&&distance<28)boost=Math.max(boost,7*(28-distance)/24);
  }
  return boost;
}

function strategy(car,cars,dt,{difficulty,wet,caution}){
  car.think-=dt;
  const fast=difficulty==='hard';
  let max=car.baseSpeed*(difficulty==='easy'?.72:fast?1.08:1)*(1-car.damage/180)+slipstream(car,cars);
  const traffic=cars.filter(o=>o!==car&&!o.pitMode&&Math.abs(gap(car,o))<42);
  if(car.think<=0){
    car.think=(fast?.1:.2)+car.index*.005;
    const blocked=traffic.some(o=>gap(car,o)>0&&Math.abs(o.lane-car.lane)<2.85&&o.speed<max+2);
    const desired=blocked?[-3.65,0,3.65]:[(car.index%3-1)*3.65];
    const lane=chooseLane({current:car.lane,candidates:desired,cars:traffic,self:car,gap,
      clearance:2.85,lookAhead:29,lookBehind:15});
    car.laneTarget=lane??car.lane;
  }
  for(const o of traffic){
    const d=gap(car,o);
    if(d>0&&Math.abs(o.lane-car.lane)<2.72)max=Math.min(max,o.speed+Math.max(0,d-6)*1.4);
  }
  const target=Math.min(caution?42:96*(1-.25*wet),max);
  car.speed=clamp(car.speed+clamp(target-car.speed,-45*dt,30*dt),0,96);
  return clamp(car.laneTarget-car.lane,-4.1*dt,4.1*dt);
}

function racingLane(car){
  if(!car.pitMode)return car.lane;
  const m=car.pitProgress*PIT_TRAVEL;
  return accessLane(m)+pitOffset(m,car.index);
}
function pitStep(car,cars,dt){
  if(car.pitPhase==='repair'){
    car.repair+=dt;
    if(car.repair>=PIT_SERVICE_SECONDS){serviceVehicle(car);car.pitPhase='out'}
    return;
  }
  const box=boxAt(car.index),m=car.pitProgress*PIT_TRAVEL;
  const stop=car.pitPhase==='in'?box:PIT_TRAVEL;
  car.speed=Math.min(24.58,car.speed+12*dt,car.pitPhase==='in'?Math.sqrt(Math.max(0,30*(stop-m))):Infinity);
  let next=Math.min(stop,m+car.speed*dt);
  for(const other of cars){
    if(other===car)continue;
    if(other.pitMode){
      // Leave space for a team ahead while sharing the fast lane.
      const om=other.pitProgress*PIT_TRAVEL;
      if(om>m&&om-next<5&&Math.abs(pitOffset(om,other.index)-pitOffset(next,car.index))<2.7){
        next=Math.max(m,om-5);car.speed=Math.min(car.speed,other.speed);
      }
    }else if(Math.abs(accessLane(next)+pitOffset(next,car.index)-other.lane)<2.65){
      const d=gap(car,other);
      if(d<5+next-m&&(d>=0||(d>=-5&&Math.abs(racingLane(car)-other.lane)>=2.65))){car.speed=0;return}
    }
  }
  car.pitProgress=next/PIT_TRAVEL;
  car.distance=car.pitLap*LAP+pitProgress(next);
  if(next>=stop-1e-6){
    if(car.pitPhase==='in'){
      car.pitPhase='repair';car.speed=0;car.repair=0;
    }else{
      car.pitMode=false;car.pitPhase=null;car.lane=car.laneTarget=PIT_LANE;
    }
  }
}

// All cars use unwrapped distance, including pit travel. A line crossing
// advances the lap exactly once and never rewrites the car's world pose.
export function stepField(cars,dt,options){
  const {steer,wet,noDamage,pitRequested}=options;
  let entered=false,contact=false,wall=false;
  for(const c of cars){
    c.hitCooldown=Math.max(0,c.hitCooldown-dt);
    c.wallCooldown=Math.max(0,c.wallCooldown-dt);
    if(c.pitMode){pitStep(c,cars,dt);continue}
    const human=c===cars[0],toPit=lapMetres(-ENTRY-c.distance);
    const pitting=human?pitRequested:c.damage>=45;
    let lateral=human?-steer*6.5*(1-.34*wet)*dt*Math.min(1,c.speed/9):strategy(c,cars,dt,options);
    if(pitting&&toPit<190){
      lateral=clamp(PIT_LANE-c.lane,-6*dt,6*dt);
      c.speed=Math.min(c.speed,Math.sqrt(24.58**2+32*toPit));
    }
    if(c.lane+lateral>LIMIT&&human&&c.speed>18&&!noDamage){
      c.damage=Math.min(100,c.damage+dt*2.8);
      if(c.wallCooldown<=0){wall=true;c.wallCooldown=.8}
    }
    let lane=clamp(c.lane+lateral,-LIMIT,LIMIT);
    for(const o of cars){
      if(o===c)continue;
      const d=gap(c,o),otherLane=racingLane(o);
      if(Math.abs(d)<clearance-1e-6&&Math.abs(otherLane-lane)<2.6&&Math.abs(otherLane-lane)<Math.abs(otherLane-c.lane)){
        lane=c.lane;
        if(human&&c.hitCooldown<=0){contact=true;c.hitCooldown=.65;if(!noDamage)c.damage=Math.min(100,c.damage+2)}
      }
    }
    c.turnSignal=(lane-c.lane)/dt;
    c.lane=lane;
    let ds=advance(c.distance,lane,c.speed*dt)-c.distance;
    for(const o of cars){
      if(o===c||Math.abs(racingLane(o)-lane)>=2.6)continue;
      const d=gap(c,o);
      if(d>0&&d<ds+clearance){
        ds=Math.max(0,d-clearance);
        if(c.speed>o.speed+3&&c.hitCooldown<=0){
          if(human||o===cars[0])contact=true;
          if(!noDamage)for(const car of [c,o])car.damage=Math.min(100,car.damage+3);
          c.hitCooldown=o.hitCooldown=.65;
        }
        c.speed=Math.min(c.speed,o.speed);
      }
    }
    if(pitting&&toPit<=ds&&Math.abs(lane-PIT_LANE)<.28){
      c.distance+=toPit;c.pitLap=Math.round((c.distance+ENTRY)/LAP);
      c.pitMode=true;c.pitPhase='in';c.pitProgress=0;c.turnSignal=0;
      c.speed=Math.min(c.speed,24.58);
      if(human)entered=true;
    }else c.distance+=ds;
  }
  for(const c of cars){
    c.routeProgress=c.distance/LAP;
    c.lap=Math.floor(c.routeProgress);
  }
  return {entered,contact,wall};
}
