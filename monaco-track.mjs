// Monaco course extracted from tex_11400 road triangles in the supplied GLB.
// 100x uniform world scaling; model is a game interpretation, not survey data.
const wrap=(v,n=1)=>((v%n)+n)%n;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
export const MODEL_SCALE=100;
export async function decodeMonacoRoute(base64){
 const packed=Uint8Array.from(atob(base64.trim()),c=>c.charCodeAt(0));
 const decoded=await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 if(decoded.byteLength!==950*6*2)throw Error('Invalid Monaco route length');
 const view=new DataView(decoded),acc=[0,0,0,0,0,0],rows=[];
 for(let i=0;i<950;i++){const row=[];for(let j=0;j<6;j++){acc[j]+=view.getInt16((i*6+j)*2,true);row.push(acc[j]/(j===5?1000:10))}rows.push(row)}
 return rows;
}
export async function loadMonacoTrack(){
 const r=await fetch(new URL('./assets/monaco-route.b64',import.meta.url));if(!r.ok)throw Error('Monaco route download failed');
 return createMonacoTrack(await decodeMonacoRoute(await r.text()));
}
export function createMonacoTrack(rows){
 if(!Array.isArray(rows)||rows.length!==950||rows.some(p=>p.length!==6||!p.every(Number.isFinite)||p[3]<3||p[4]<3))throw Error('Invalid Monaco road profile');
 const n=rows.length,idx=i=>wrap(i,n),get=i=>rows[idx(i)];
 const length=rows.reduce((d,p,i)=>{const q=get(i+1);return d+Math.hypot(q[0]-p[0],q[2]-p[2],q[1]-p[1])},0);
 const tangent=rows.map((p,i)=>{const a=get(i-2),b=get(i+2),d=Math.hypot(b[0]-a[0],b[2]-a[2]);return [(b[0]-a[0])/d,(b[2]-a[2])/d,(b[1]-a[1])/d]});
 const bend=rows.map((p,i)=>{const a=get(i-4),b=get(i+4),ux=p[0]-a[0],uz=p[2]-a[2],vx=b[0]-p[0],vz=b[2]-p[2];return 2*(ux*vz-uz*vx)/Math.max(.001,Math.hypot(ux,uz)*Math.hypot(vx,vz)*Math.hypot(b[0]-a[0],b[2]-a[2]))});
 function profile(u){const at=wrap(u)*n,i=Math.floor(at),t=at-i,a=get(i),b=get(i+1);return {a,b,i,t,left:mix(a[3],b[3],t),right:mix(a[4],b[4],t),camber:mix(a[5],b[5],t)}}
 function boundsAt(u,margin=0){
  const p=profile(u);return {min:-Math.max(.05,p.left-margin),max:Math.max(.05,p.right-margin)}
 }
 function safeLane(u,lane,margin=2.6){const b=boundsAt(u,margin);return clamp(lane,b.min,b.max)}
 function sample(u,lane=0){
  const p=profile(u),a=tangent[p.i],b=tangent[idx(p.i+1)];
  let dx=mix(a[0],b[0],p.t),dz=mix(a[1],b[1],p.t),d=Math.hypot(dx,dz);dx/=d;dz/=d;
  return {x:mix(p.a[0],p.b[0],p.t)-dz*lane,y:mix(p.a[1],p.b[1],p.t)+p.camber*lane,z:mix(p.a[2],p.b[2],p.t)+dx*lane,dx,dz,dy:mix(a[2],b[2],p.t),camber:p.camber,lane,yaw:Math.atan2(dx,dz)}
 }
 return {name:'Monaco street circuit',noPit:true,closed:true,n,length,points:rows.map(p=>p.slice(0,3)),boundsAt,safeLane,sample,
  bounds:{minX:Math.min(...rows.map(p=>p[0])),maxX:Math.max(...rows.map(p=>p[0])),minZ:Math.min(...rows.map(p=>p[2])),maxZ:Math.max(...rows.map(p=>p[2]))},
  gap(a,b){return (wrap(b-a+.5)-.5)*length},
  curvature(u){return bend[Math.floor(wrap(u)*n)]},
  project(x,z,previous){
   const hinted=Number.isFinite(previous),center=hinted?Math.floor(previous*n):0,first=hinted?center-12:0,last=hinted?center+12:n-1;
   let score=Infinity,out={progress:hinted?previous:0,lane:0,distance:Infinity};
   for(let base=first;base<=last;base++){const a=get(base),b=get(base+1),dx=b[0]-a[0],dz=b[2]-a[2],sq=dx*dx+dz*dz;if(sq<.001)continue;
    const t=clamp(((x-a[0])*dx+(z-a[2])*dz)/sq,0,1),ex=x-a[0]-dx*t,ez=z-a[2]-dz*t,dist=ex*ex+ez*ez,progress=(base+t)/n;
    const cost=dist+(hinted?Math.pow((progress-previous)*length*.075,2):0);
    if(cost<score){score=cost;out={progress,lane:(-dz*ex+dx*ez)/Math.sqrt(sq),distance:Math.sqrt(dist)}}
   }return out
  },
  speedCap(progress,wetness=0){
   const wet=clamp(wetness,0,1),braking=24*(1-.4*wet),grip=12*(1-.4*wet);let cap=350/3.6*(1-.1*wet);
   for(let ahead=0;ahead<=210;ahead+=9){const u=progress+ahead/length,k=Math.abs(bend[Math.floor(wrap(u)*n)]),corner=Math.sqrt(grip/Math.max(.0001,k));cap=Math.min(cap,Math.sqrt(corner*corner+2*braking*ahead))}
   return Math.max(8,cap)
  }
 }
}
