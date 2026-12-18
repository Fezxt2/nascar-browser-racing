// World units are metres. s increases counterclockwise, starting at the
// middle of the tri-oval. Positive lane offsets run up the bank to the wall.
// Dimensions: Daytona International Speedway 2020 Media Guide, Track Specifications.
export const LAP=4023.36, WIDTH=12.192, HALF=WIDTH/2, RADIUS=304.8;
export const BACK=1036.32, PIT_LENGTH=487.68, PIT_WIDTH=18.288, STALLS=43;
export const SCALE=.46, LIMIT=HALF-1.35, ENTRY=550, PIT_Z=283;
const halfBack=BACK/2, crown=570, rad=Math.PI/180;
const clamp=(x,l,h)=>Math.max(l,Math.min(x,h));
export const lapMetres=s=>((s%LAP)+LAP)%LAP;
export const gap=(a,b)=>lapMetres(b.distance-a.distance+LAP/2)-LAP/2;
const ease=x=>(x=clamp(x,0,1),x*x*(3-2*x));

// Fit two tangent chutes between the central arc and 1,000 ft turn radii.
// Rounded published section lengths don't sum to 2.5 mi. Solve for the
// chute heading to preserve lap length, turn radius and a 3,400 ft tangent span (Jayski track specs).
const chute=a=>(halfBack+(RADIUS-crown)*Math.sin(a))/Math.cos(a);
let lo=0,hi=.58;
for(let i=0;i<50;i++){
  const a=(lo+hi)/2;
  if(crown*a+chute(a)+RADIUS*(Math.PI-a)+halfBack<LAP/2)lo=a;
  else hi=a;
}
const angle=(lo+hi)/2, apex=angle*crown, turn=apex+chute(angle), back=LAP/2-halfBack;
const frontZ=RADIUS*Math.cos(angle)+chute(angle)*Math.sin(angle)-crown*Math.cos(angle);
export function profile(s){
  const local=lapMetres(s+LAP/2)-LAP/2, sign=local<0?-1:1, d=Math.abs(local);
  let x,z,a,curvature=0;
  if(d<apex){
    a=d/crown;curvature=1/crown;
    x=crown*Math.sin(a);z=frontZ+crown*Math.cos(a);
  }else if(d<turn){
    a=angle;
    x=crown*Math.sin(a)+(d-apex)*Math.cos(a);
    z=frontZ+crown*Math.cos(a)-(d-apex)*Math.sin(a);
  }else if(d<back){
    a=angle+(d-turn)/RADIUS;curvature=1/RADIUS;
    x=halfBack+RADIUS*Math.sin(a);z=RADIUS*Math.cos(a);
  }else{
    x=LAP/2-d;z=-RADIUS;a=Math.PI;
  }
  const degrees=3+15*(1-ease((d-apex*.4)/210))+
    28*(ease((d-turn+85)/170)-ease((d-back+85)/170));
  const bank=degrees*rad;
  return {x:x*sign,z,dx:Math.cos(a),dz:-sign*Math.sin(a),bank,curvature};
}
export function surface(s,lane=0){
  const p=profile(s), width=clamp(lane+HALF,0,WIDTH);
  const offset=lane+width*(Math.cos(p.bank)-1);
  const bank=lane< -HALF||lane>HALF?0:p.bank;
  return {...p,x:p.x-p.dz*offset,y:.14+width*Math.sin(p.bank),z:p.z+p.dx*offset,bank};
}
export function advance(s,lane,metres){
  const p=profile(s);
  return s+metres/(1+p.curvature*((lane+HALF)*Math.cos(p.bank)-HALF));
}
export const PIT_LANE=-4.3;
const approach=76, join=PIT_LENGTH/2, end=surface(ENTRY-approach,-HALF-4.6);
const span=end.x-join, connector=approach+span;
export const PIT_TRAVEL=2*connector+PIT_LENGTH;
export const stallPitch=PIT_LENGTH/STALLS;
const stallIndex=index=>21+(index%2?1:-1)*Math.ceil(index/2)*2;
export const boxAt=index=>PIT_TRAVEL/2+(stallIndex(index)-21)*stallPitch;
export const stallNumbers=Array.from({length:STALLS},(_,i)=>i+1);
[24,3,7,11,15,19,23,27].forEach((number,index)=>{
  const i=stallIndex(index),other=stallNumbers.indexOf(number);
  [stallNumbers[i],stallNumbers[other]]=[number,stallNumbers[i]];
});

// The first section follows the apron. The second is a tangent-matched
// cubic to the straight pit road. Mirroring it gives a smooth merge.
export function pitSurface(m,side=0){
  const local=clamp(m,0,PIT_TRAVEL)-PIT_TRAVEL/2;
  const sign=local<0?-1:1, left=PIT_TRAVEL/2-Math.abs(local);
  if(left<=approach){
    return surface(sign*(ENTRY-left),accessLane(m)+side);
  }
  const x=Math.abs(local);
  if(x<=join)return {x:local,y:.14,z:PIT_Z+side,dx:1,dz:0,bank:0};
  const t=(x-join)/span, delta=end.z-PIT_Z, slope=end.dz/end.dx;
  const z=PIT_Z+delta*ease(t)+span*slope*t*t*(t-1);
  const g=sign*(6*delta*t*(1-t)/span+slope*t*(3*t-2)),dx=1/Math.hypot(1,g);
  return {x:local-side*g*dx,y:.14,z:z+side*dx,dx,dz:g*dx,bank:0};
}
export function pitOffset(m,index){
  const turnIn=ease((70-Math.abs(m-boxAt(index)))/55);
  return (-5.8*turnIn+2.5*(1-turnIn))*ease(Math.min(m,PIT_TRAVEL-m)/150);
}
export function accessLane(m){
  const fromEnd=Math.min(m,PIT_TRAVEL-m);
  return PIT_LANE-(HALF+4.6+PIT_LANE)*ease(fromEnd/approach);
}
export function pitProgress(m){
  // The two shared sections line up with cars on the oval metre for metre.
  if(m<=approach)return -ENTRY+m;
  if(m>=PIT_TRAVEL-approach)return ENTRY-(PIT_TRAVEL-m);
  return (m-PIT_TRAVEL/2)*(ENTRY-approach)/(PIT_TRAVEL/2-approach);
}
export function courseOutline(){
  const points=[];
  for(let i=0;i<128;i++){
    const p=profile(i*LAP/128);
    points.push((60-p.x*.071).toFixed(1)+','+(40-p.z*.071).toFixed(1));
  }
  return 'M'+points.join(' ')+'Z';
}
