// World-space vehicle state; the racing line is only a progress reference.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function driveStep(s,dt,input){
 const steerTarget=input.steer*.48/(1+Math.abs(s.speed)/35);
 s.steer+=(steerTarget-s.steer)*Math.min(1,dt*8);
 const forward=Math.sin(s.yaw)*s.vx+Math.cos(s.yaw)*s.vz;
 const lateral=Math.cos(s.yaw)*s.vx-Math.sin(s.yaw)*s.vz;
 // Brake to zero first; holding brake while stationary engages reverse.
 const reverseCap=Math.min(input.cap,35/3.6);
 const braking=input.brake>0,gas=input.throttle===true;
 let next=forward;
 if(braking){
  if(forward>0.05){next=Math.max(0,forward-56*dt);s.reverseHold=0}
  else if(!gas){s.reverseHold=(s.reverseHold||0)+dt;next=s.reverseHold>=.25?Math.max(-reverseCap,Math.min(0,forward)-12*dt):Math.min(0,forward)}
  else {next=Math.min(0,forward+56*dt);s.reverseHold=0}
 }else{
  s.reverseHold=0;
  if(gas)next=forward<0?Math.min(0,forward+30*dt):Math.min(input.cap,forward+Math.max(0,input.accel)*dt);
  else next=Math.sign(forward)*Math.max(0,Math.abs(forward)-5*dt);
 }
 const speed=Math.abs(forward);
 s.yaw+=Math.tan(s.steer)*next/5.2*dt;
 const grip=(braking?.9:2.7)*(1-clamp(input.wet||0,0,1)*.32)/(1+speed/45);
 const slip=lateral*Math.exp(-grip*dt)-Math.tan(s.steer)*next*dt*2.4;
 s.vx=Math.sin(s.yaw)*next+Math.cos(s.yaw)*slip;
 s.vz=Math.cos(s.yaw)*next-Math.sin(s.yaw)*slip;
 const limit=next<0?reverseCap:input.cap;
 const norm=Math.hypot(s.vx,s.vz);if(norm>limit&&norm>0){s.vx*=limit/norm;s.vz*=limit/norm}
 s.speed=Math.hypot(s.vx,s.vz);s.reverse=next<-.05;s.x+=s.vx*dt;s.z+=s.vz*dt;
 return s;
}
export function projectProgress(route,x,y,z,previous){
 const n=route.n,center=Math.round(previous*n);let best=Infinity,delta=0,lane=0;
 // Local search prevents jumps to a different street or overpass.
 for(let k=-24;k<=24;k++){
  const i=((center+k)%n+n)%n,j=(i+1)%n,a=route.p[i],b=route.p[j];
  const dx=b[0]-a[0],dz=b[2]-a[2],den=dx*dx+dz*dz;if(den<1e-9)continue;
  const t=clamp(((x-a[0])*dx+(z-a[2])*dz)/den,0,1);
  const ex=x-a[0]-t*dx,ez=z-a[2]-t*dz,ey=y-a[1]-t*(b[1]-a[1]),score=ex*ex+ez*ez+ey*ey*4;
  if(score<best){best=score;delta=(center+k+t)/n;lane=(-dz*ex+dx*ez)/Math.sqrt(den)}
 }
 return {progress:delta,lane,distance:Math.sqrt(best)};
}

// Restore the last valid pose, not the driver's input/gear state.
export function rejectMotion(s,previous){
 for(const key of ['x','y','z','yaw','pitch','roll'])s[key]=previous[key];
 s.vx=0;s.vz=0;s.speed=0;
 return s;
}
