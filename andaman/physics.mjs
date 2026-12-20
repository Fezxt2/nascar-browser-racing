import {branches,opening,repairs,repairOffset} from './branches.mjs';
import {sample,wrap,length} from './route.mjs';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const key=(x,z)=>Math.floor(x/16)*65536+Math.floor(z/16);
const wheels=[[1.42,-.83],[1.42,.83],[-1.42,-.83],[-1.42,.83]];
export const tick=1/120;

// Index the rendered triangles, plus finite barrier segments. Coordinates in metres.
export function surface({land,decks,sideDecks,works}){
 const cells=new Map();
 for(let s=0;s<length;s+=2){
  const a=sample(s),b=sample(s+2),g=decks[Math.floor(s/500)];
  const i=s%500,v=g.attributes.position.array;
  const walls=[];
  for(const [offset,width] of [...(opening(s+1)?[]:[[0,.8]]),...(s>=23000?[[9.8,.25],[-9.8,.25]]:
    s>=11500&&s<16000?[[9.7,.16]]:[])]){
   const p=sample(s,offset),q=sample(s+2,offset);
   walls.push({x:p.x,z:p.z,dx:q.x-p.x,dz:q.z-p.z,width});
  }
  for(const r of repairs){
   const d=(s-r.s)*r.dir;
   if(Math.min(d,d+2*r.dir)<0||Math.max(d,d+2*r.dir)>144)continue;
   const p=sample(s,-r.dir*repairOffset(d)),q=sample(s+2,-r.dir*repairOffset(d+2*r.dir));
   walls.push({x:p.x,z:p.z,dx:q.x-p.x,dz:q.z-p.z,width:.24,temporary:true});
  }
  if(s===5100)walls.push({x:a.x,z:a.z,dx:.01,dz:0,width:3.4});
  insert(a,{s,v,i,walls},16);
 }
 for(const road of branches){
  const v=sideDecks[road.id].attributes.position.array;
  for(let d=0;d<road.size;d+=2){
   const a=road.points[d/2],b=road.points[d/2+1],walls=[];
   if((road.id===8||road.id===13)&&d>=28&&d<road.size-28){
    for(const o of [-4.88,4.88]){
     const x=a.x-o*a.dz,z=a.z+o*a.dx;
     walls.push({x,z,dx:b.x-o*b.dz-x,dz:b.z+o*b.dx-z,width:.12,y:a.y});
    }
   }
   insert(a,{s:road.start,v,i:d,walls,road,d},21);
  }
 }
 function insert(a,part,r){
  for(let x=Math.floor((a.x-r)/16);x<=Math.floor((a.x+r)/16);x++)
   for(let z=Math.floor((a.z-r)/16);z<=Math.floor((a.z+r)/16);z++){
    const id=x*65536+z;
    if(!cells.has(id))cells.set(id,[]);
    cells.get(id).push(part);
   }
 }
 const near=(x,z)=>cells.get(key(x,z))||[];
 function groundAt(x,z,refY){
  for(const {v,i,s,road,d} of near(x,z)){
   const a=i*3;
   for(let j=0;j<2;j++){
    const b=a+(j?9:3),c=a+(j?6:9);
    const dx=x-v[a],dz=z-v[a+2],bx=v[b]-v[a],bz=v[b+2]-v[a+2],cx=v[c]-v[a],cz=v[c+2]-v[a+2];
    const det=bx*cz-bz*cx,u=(dx*cz-dz*cx)/det,w=(bx*dz-bz*dx)/det;
    if(u>=-1e-6&&w>=-1e-6&&u+w<=1.000001){
     const y=v[a+1]+u*(v[b+1]-v[a+1])+w*(v[c+1]-v[a+1]);
     if(refY!==undefined&&Math.abs(y-refY)>2.3)continue;
     return {y,s:road?s:wrap(s+2*(j?u+w:w)),road:road?.id,d:road?d+2*(j?u+w:w):0};
    }
   }
  }
  return {y:land(x,z),s:null};
 }
 return {near,groundAt,works};
}
function contact(car,world){
 const f=Math.cos(car.yaw),g=Math.sin(car.yaw);
 const pts=wheels.map(([l,o])=>world.groundAt(car.x+l*f-o*g,car.z+l*g+o*f,car.y));
 const [a,b,c,d]=pts.map(p=>p.y);
 car.y=(a+b+c+d)/4;
 car.pitch=Math.atan2(a+b-c-d,5.68);
 car.roll=Math.atan2(b+d-a-c,3.32);
 car.paved=pts.filter(p=>p.s!==null).length;
 const center=world.groundAt(car.x,car.z,car.y);
 if(center.s!==null){
  car.s=wrap(Math.round(center.s*1000)/1000);
  car.road=center.road??-1;car.d=center.d;
 }
}
export function spawn(world,s=12000,offset=-6.4){
 const p=sample(s,offset);
 const car={x:p.x,z:p.z,s:wrap(s),yaw:Math.atan2(p.dz,p.dx),vx:0,vz:0,steer:0,speed:0,gear:1,hit:0};
 contact(car,world);
 return car;
}
export function enter(world,id,d=10){
 const road=branches[id];
 const p=road.points[clamp(Math.round(d/2),3,road.points.length-4)];
 const car=spawn(world,road.start,-6.4*road.dir);
 car.y=p.y;car.x=p.x+2*p.dz;car.z=p.z-2*p.dx;car.yaw=Math.atan2(p.dz,p.dx);
 contact(car,world);
 return car;
}
export function recover(world,car){
 if(car.road>=0)return enter(world,car.road,car.d);
 const p=sample(car.s);
 const reverseSide=(car.z-p.z)*p.dx-(car.x-p.x)*p.dz>0;
 const next=spawn(world,car.s,reverseSide?6.4:-6.4);
 if(reverseSide)next.yaw+=Math.PI;
 return next;
}
// Four overlapping circles along the body. Resolve only incoming normal velocity.
function collide(car,world){
 const f=Math.cos(car.yaw),g=Math.sin(car.yaw);
 for(let pass=0;pass<3;pass++){
  let depth=0,nx=0,nz=0;
  for(const {walls} of world.near(car.x,car.z))for(const wall of walls){
   if(wall.temporary&&!world.works?.visible)continue;
   const {x,z,dx,dz,width}=wall;
   if(wall.y!==undefined&&Math.abs(car.y-wall.y)>2.3)continue;
   if(wall.y===undefined&&car.road===13&&car.d>160&&car.d<360)continue;
   if(Math.abs(car.x-x)>6||Math.abs(car.z-z)>6)continue;
   for(let i=0;i<4;i++){
    const l=i*.94-1.41,X=car.x+l*f-x,Z=car.z+l*g-z;
    const t=clamp((X*dx+Z*dz)/(dx*dx+dz*dz),0,1);
    const a=X-t*dx,b=Z-t*dz,d=Math.sqrt(a*a+b*b);
    if(d>0&&1.04+width-d>depth){depth=1.04+width-d;nx=a/d;nz=b/d}
   }
  }
  if(!depth)break;
  car.x+=nx*(depth+.001);car.z+=nz*(depth+.001);
  const vn=car.vx*nx+car.vz*nz;
  if(vn<0){
   car.vx-=vn*nx;car.vz-=vn*nz;
   if(vn< -1.5)car.hit=.4;
  }
 }
}
const limits=[0,22,36,50,66,83,350/3.6];
export function drive(car,world,input){
 const dt=tick,abs=Math.abs(car.speed),grip=.4+.15*car.paved;
 const target=clamp(input.steer||0,-1,1)*(.52/(1+.012*abs*abs));
 car.steer+=(target-car.steer)*(1-Math.exp(-dt*9));
 if(car.gear>0&&!input.manual){
  if(car.gear<6&&abs>limits[car.gear]*.93)car.gear++;
  else if(car.gear>1&&abs<limits[car.gear-1]*.76)car.gear--;
 }
 const f=Math.cos(car.yaw),g=Math.sin(car.yaw);
 let v=car.vx*f+car.vz*g,side=car.vz*f-car.vx*g;
 const reverse=car.gear===-1;
 const holding=!input.gas&&Math.abs(v)<.12;
 const engine=input.gas&&!input.brake?(reverse?-4:9.2-.034*abs)*grip:0;
 v=holding?0:v+(engine-9.81*Math.sin(car.pitch))*dt;
 const drag=(input.brake?12*grip:0)+.22+(1-grip)*4+.00054*v*v;
 v=Math.sign(v)*Math.max(0,Math.abs(v)-drag*dt);
 const cap=reverse?12:limits[car.gear];
 if(Math.abs(v)>cap)v=Math.sign(v)*Math.max(cap,Math.abs(v)-14*dt);
 // Limit yaw at the tyre grip threshold and bleed slip on loose ground.
 const maxYaw=11*grip/Math.max(1,Math.abs(v));
 const rate=clamp(v*Math.tan(car.steer)/2.84,-maxYaw,maxYaw);
 car.yaw+=rate*dt;
 const rotation=rate*dt;
 const forward=v*Math.cos(rotation)+side*Math.sin(rotation);
 side=side*Math.cos(rotation)-v*Math.sin(rotation);
 v=forward;
 side-=clamp(side*dt*14,-11*grip*dt,11*grip*dt);
 const fx=Math.cos(car.yaw),fz=Math.sin(car.yaw);
 car.vx=fx*v-fz*side;car.vz=fz*v+fx*side;
 const speed=Math.hypot(car.vx,car.vz);
 if(speed>limits[6]){car.vx*=limits[6]/speed;car.vz*=limits[6]/speed}
 car.x+=dt*car.vx;car.z+=dt*car.vz;
 car.hit=Math.max(0,car.hit-dt);
 collide(car,world);contact(car,world);
 car.speed=car.vx*fx+car.vz*fz;
 if(car.y<.4||Math.abs(car.roll)>1||Math.abs(car.pitch)>1)Object.assign(car,recover(world,car));
}
