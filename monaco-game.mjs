import {loadMonacoTrack,MODEL_SCALE} from './monaco-track.mjs';
import {createMonacoRace} from './monaco-race.mjs';
const FIELDS=['speed','routeProgress','lane','lap','fuel','tireWear','damage','pitMode','pitPhase','pitProgress'];
const ASSET_SHA='3b002b52b0f43252659372a8f0bae101cdcfa96183cdc44d4b90cbe646fd89b8';
const ASSET_SIZE=7040504;
const WALLS=new Set(['tex_11405','tex_11411','tex_11420','tex_11421','tex_11422','tex_11423','tex_11425']);
const COLORS=['#fff','#4ab7ff','#ffd25b','#ddd','#a5b4c8','#31dc9e','#ff9e56','#c795ff'];

export function createMonacoGame({THREE,scene,renderer,camera,player,rivals,sun,hemisphere,onHint}){
 const root=new THREE.Group();root.name='Monaco GT Racing Motor Academy';root.visible=false;scene.add(root);
 const collisionMat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
 const ray=new THREE.Raycaster(),origin=new THREE.Vector3(),dir=new THREE.Vector3(),normal=new THREE.Vector3();
 const road=[],walls=[];
 const hosts=[player,...rivals];
 function proxy(mesh){
  const p=new THREE.Mesh(mesh.geometry,collisionMat);p.matrixAutoUpdate=false;p.matrix.copy(mesh.matrixWorld);p.matrixWorld.copy(mesh.matrixWorld);
  p.userData.normalMatrix=new THREE.Matrix3().getNormalMatrix(p.matrixWorld);
  mesh.geometry.computeBoundingBox();p.userData.box=mesh.geometry.boundingBox.clone().applyMatrix4(p.matrixWorld);return p;
 }
 function hits(list,from,direction,far){
  ray.set(from,direction);ray.far=far;return ray.intersectObjects(list,false);
 }
 function vertical(h){return Math.abs(normal.copy(h.face.normal).applyNormalMatrix(h.object.userData.normalMatrix).normalize().y)<.55}
 function groundAt(x,y,z){
  origin.set(x,y+3.2,z);dir.set(0,-1,0);
  const candidates=road.filter(p=>{const b=p.userData.box;return x>=b.min.x-.1&&x<=b.max.x+.1&&z>=b.min.z-.1&&z<=b.max.z+.1});
  let best=Infinity,result;
  for(const h of hits(candidates,origin,dir,6.4)){
   const diff=Math.abs(h.point.y-y);if(h.face&&!vertical(h)&&diff<best&&diff<2.5){best=diff;result=h.point.y}
  }return result;
 }
 function hitWall(a,b){
  if(Math.hypot(a.x-b.x,a.z-b.z)<.0001&&Math.abs(a.yaw-b.yaw)<.001)return false;
  const loX=Math.min(a.x,b.x)-6,hiX=Math.max(a.x,b.x)+6,loZ=Math.min(a.z,b.z)-6,hiZ=Math.max(a.z,b.z)+6;
  const near=walls.filter(p=>{const q=p.userData.box;return q.min.x<hiX&&q.max.x>loX&&q.min.z<hiZ&&q.max.z>loZ&&q.min.y<b.y+3&&q.max.y>b.y-.2});
  if(!near.length)return false;
  for(const sx of [-1.95,1.95])for(const sz of [-3.55,3.55]){
   const ax=a.x+Math.cos(a.yaw)*sx+Math.sin(a.yaw)*sz,az=a.z-Math.sin(a.yaw)*sx+Math.cos(a.yaw)*sz;
   const bx=b.x+Math.cos(b.yaw)*sx+Math.sin(b.yaw)*sz,bz=b.z-Math.sin(b.yaw)*sx+Math.cos(b.yaw)*sz;
   origin.set(ax,a.y+1.05,az);dir.set(bx-ax,b.y-a.y,bz-az);const len=dir.length();if(len<.0001)continue;dir.divideScalar(len);
   if(hits(near,origin,dir,len).some(h=>h.face&&h.distance>.002&&vertical(h)))return true;
  }return false
 }
 let rain=null,model=null;
 function createRain(){
  const count=innerWidth<900?850:1600,buf=new Float32Array(count*6),drops=new Float32Array(count*3);
  const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.BufferAttribute(buf,3).setUsage(THREE.DynamicDrawUsage));
  for(let i=0;i<count;i++){drops[i*3]=(Math.random()-.5)*105;drops[i*3+1]=Math.random()*65;drops[i*3+2]=(Math.random()-.5)*105}
  const mesh=new THREE.LineSegments(geom,new THREE.LineBasicMaterial({color:0xa3d8ff,transparent:true,opacity:.35,depthWrite:false}));mesh.frustumCulled=false;mesh.visible=false;root.add(mesh);
  return {mesh,geom,buf,drops,count}
 }
 function clearModel(){
  if(model){const g=new Set(),m=new Set(),t=new Set();model.traverse(o=>{if(o.geometry)g.add(o.geometry);for(const mat of Array.isArray(o.material)?o.material:[o.material])if(mat){m.add(mat);for(const val of Object.values(mat))if(val?.isTexture)t.add(val)}});
   for(const geo of g){geo.disposeBoundsTree?.();geo.boundsTree=null;geo.dispose()}for(const mat of m)mat.dispose();for(const tex of t){tex.dispose();tex.image?.close?.()}root.remove(model);model=null}
  road.length=0;walls.length=0;if(rain){root.remove(rain.mesh);rain.geom.dispose();rain.mesh.material.dispose();rain=null}
 }
 async function loadBytes(file){
  if(file)return file.arrayBuffer();
  const url=new URL('./assets/monaco.glb',import.meta.url);
  const response=await fetch(url,{signal:AbortSignal.timeout(45000)});if(!response.ok)throw Error('Monaco GLB not hosted yet; select the supplied GLB file');
  return response.arrayBuffer()
 }
 async function checkAsset(bytes){
  if(bytes.byteLength!==ASSET_SIZE)throw Error('Choose the original 7.04 MB Monaco GLB (the route is specific to that model)');
  if(globalThis.crypto?.subtle){const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(hash!==ASSET_SHA)throw Error('Monaco GLB does not match the measured road')}
 }
 const game={state:'idle',active:false,promise:null,file:null,track:null,race:null,weather:'clear',wetness:0,time:0,miniTime:0,
  async load(file){
   if(this.state==='loaded'&&!file)return true;
   if(this.promise)return this.promise;
   // Remember only a validated import so Retry can still load the hosted GLB.
   this.state='loading';onHint('Monaco · loading real GLB and measured road…');
   this.promise=(async()=>{
    try{
     const [track,bytes,{GLTFLoader}]=await Promise.all([loadMonacoTrack(),loadBytes(file||this.file),import('./vendor/examples/jsm/loaders/GLTFLoader.js')]);
     await checkAsset(bytes);const gltf=await new GLTFLoader().parseAsync(bytes,new URL('./assets/',import.meta.url).href);
     clearModel();model=gltf.scene;model.scale.setScalar(MODEL_SCALE);root.add(model);root.updateMatrixWorld(true);
     let bvh;try{bvh=await import('./vendor/bvh/utils/ExtensionUtilities.js')}catch(e){console.warn('Monaco BVH unavailable',e)}
     model.traverse(o=>{if(!o.isMesh)return;o.castShadow=false;o.receiveShadow=false;const names=(Array.isArray(o.material)?o.material:[o.material]).map(m=>m?.name);
      const isRoad=names.includes('tex_11400'),isWall=names.some(n=>WALLS.has(n));if(!isRoad&&!isWall)return;
      const p=proxy(o);
      if(bvh)try{if(!o.geometry.boundsTree)bvh.computeBoundsTree.call(o.geometry,{indirect:true});p.raycast=bvh.acceleratedRaycast}catch(e){console.warn('Monaco mesh BVH fallback',e)}
      if(isRoad)road.push(p);if(isWall)walls.push(p);
     });
     if(!road.length)throw Error('Road material missing from Monaco GLB');
     // Validate alignment in world coordinates before enabling gameplay.
     for(let i=0;i<track.n;i+=19){const p=track.sample(i/track.n);if(!Number.isFinite(groundAt(p.x,p.y,p.z)))throw Error('Monaco route and model are not aligned at sample '+i)}
     track.groundAt=groundAt;track.hitWall=hitWall;this.track=track;
     this.race=createMonacoRace(track,{difficulty:'easy',wetness:this.wetness,carCount:8});
     rain=createRain();if(file)this.file=file;this.state='loaded';root.visible=this.active;
     if(this.active){this.sync();hosts.forEach(h=>this.position(h));this.drawMinimap()}
     onHint('Monaco ready · 3D road · 8 cars · NO PIT STOP');return true;
    }catch(error){clearModel();this.track=null;this.race=null;this.state='error';console.error('Monaco load failed',error);onHint(error.message+' · choose the original Monaco GLB below');return false}
    finally{this.promise=null}
   })();return this.promise
  },
  apply(active){
   this.active=active;root.visible=active&&this.state==='loaded';
   document.getElementById('monacoOptions')?.classList.toggle('hide',!active);
   document.getElementById('monacoMapHUD')?.classList.toggle('hide',!active);
   if(!active)return;
   camera.far=2400;camera.updateProjectionMatrix();this.applyWeather()
  },
  dispose(){if(this.state==='loading')return;clearModel();hosts.forEach(h=>h.monacoCar=null);this.race=null;this.track=null;this.state='idle';this.active=false;root.visible=false},
  sync(){if(!this.race)return;hosts.forEach((h,i)=>{h.monacoCar=this.race.cars[i]||null;if(h.monacoCar)for(const key of FIELDS)h[key]=h.monacoCar[key]})},
  position(h){const c=h.monacoCar;if(!c)return;h.mesh.position.set(c.x,c.y+.15,c.z);h.mesh.rotation.set(c.pitch||0,c.yaw,c.roll||0,'YXZ');for(const w of h.mesh.userData.wheels||[]){w.pivot.rotation.y=w.front?c.steer||0:0;w.spin.rotation.x=c.wheelSpin||0}},
  reset({difficulty='easy',carCount=8}={}){if(!this.race)return;this.time=0;this.race.reset({difficulty,carCount,wetness:this.wetness});this.sync();hosts.forEach(h=>this.position(h));this.drawMinimap()},
  step(dt,input){if(!this.race)return;this.time+=dt;if(this.weather==='dynamic'){const target=Math.sin(this.time/35)>.32?1:0;this.wetness+=Math.max(-dt*.12,Math.min(dt*.12,target-this.wetness));this.race.setOptions({wetness:this.wetness})}this.race.step(dt,input);this.sync();hosts.forEach(h=>this.position(h))},
  setWeather(mode){this.weather=['clear','rain','dynamic'].includes(mode)?mode:'clear';this.wetness=mode==='rain'?1:0;this.race?.setOptions({wetness:this.wetness});if(this.active)this.applyWeather()},
  applyWeather(){const wet=this.wetness;scene.background.setRGB(.61-.40*wet,.77-.46*wet,.87-.48*wet);scene.fog.color.copy(scene.background);scene.fog.near=500-270*wet;scene.fog.far=1800-950*wet;sun.intensity=2-1.35*wet;hemisphere.intensity=2-.75*wet;const label=document.getElementById('monacoConditions');if(label)label.textContent=(wet>.15?'RAIN / WET ROAD':'CLEAR / DRY ROAD')+' · NO PIT'},
  frame(dt,{paused=false}={}){if(!this.active||!this.race||!rain)return;this.applyWeather();rain.mesh.visible=this.wetness>.04;
   if(rain.mesh.visible){rain.mesh.material.opacity=.43*this.wetness;rain.mesh.position.copy(player.mesh.position);const p=rain.drops,b=rain.buf;
    for(let i=0;i<rain.count;i++){const j=i*3,k=i*6;if(!paused){p[j]+=.9*dt;p[j+1]-=dt*(30+i%9);if(p[j+1]<-4){p[j]=(Math.random()-.5)*105;p[j+1]=60+Math.random()*5;p[j+2]=(Math.random()-.5)*105}}b[k]=p[j];b[k+1]=p[j+1];b[k+2]=p[j+2];b[k+3]=p[j]-.25;b[k+4]=p[j+1]+1.7;b[k+5]=p[j+2]-.2}
    rain.geom.attributes.position.needsUpdate=true}
   this.miniTime+=dt;if(this.miniTime>.12){this.miniTime=0;this.drawMinimap()}
  },
  drawMinimap(){if(!this.track||!this.race)return;const canvas=document.getElementById('monacoMinimap'),ctx=canvas?.getContext('2d');if(!ctx)return;const b=this.track.bounds,w=canvas.width,h=canvas.height,s=Math.min((w-24)/(b.maxX-b.minX),(h-24)/(b.maxZ-b.minZ)),ox=(w-(b.maxX-b.minX)*s)/2,oz=(h-(b.maxZ-b.minZ)*s)/2,xy=(x,z)=>[ox+(x-b.minX)*s,oz+(z-b.minZ)*s];ctx.clearRect(0,0,w,h);ctx.beginPath();for(let i=0;i<=240;i++){const p=this.track.sample(i/240),[x,y]=xy(p.x,p.z);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)}ctx.strokeStyle='#243b50';ctx.lineWidth=6;ctx.stroke();ctx.strokeStyle='#7ee7ff';ctx.lineWidth=2;ctx.stroke();const p=this.track.sample(0),[sx,sy]=xy(p.x,p.z);ctx.fillStyle='#fff';ctx.fillRect(sx-3,sy-1,6,2);for(let i=this.race.cars.length-1;i>=0;i--){const c=this.race.cars[i],[x,y]=xy(c.x,c.z);ctx.beginPath();ctx.arc(x,y,i?2.4:3.6,0,Math.PI*2);ctx.fillStyle=COLORS[i];ctx.fill()}},
  diagnostics(){return {state:this.state,trackLength:this.track?.length||0,wetness:this.wetness,roadMeshes:road.length,wallMeshes:walls.length,noPit:true,cars:this.race?.cars.map(c=>({x:c.x,y:c.y,z:c.z,lap:c.lap,routeProgress:c.routeProgress,lane:c.lane,speed:c.speed,damage:c.damage,reverse:c.reverse,collisionCount:c.collisionCount,pitRequested:c.pitRequested}))||[]}}
 };return game
}
