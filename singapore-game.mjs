import {updateSeattleQuality} from './seattle-performance.mjs';

const WEATHER={
 clear:{wetness:0,label:'CLEAR NIGHT · DRY ROAD'},
 rain:{wetness:.72,label:'NIGHT RAIN · WET ROAD'},
 storm:{wetness:1,label:'HEAVY RAIN · LOW GRIP'}
};
const CAR_FIELDS=['speed','routeProgress','lane','lap','fuel','tireWear','damage','pitMode','pitPhase','pitProgress'];
const COLORS=['#ffffff','#4ab7ff','#ffd25b','#ccd5e5','#a5b4c8','#31dc9e','#ff9e56','#c795ff'];

// Adapter for the existing game's UI, car meshes and race clock.
// Track geometry and race simulation remain in their own pure modules.
export function createSingaporeGame({THREE,scene,renderer,camera,player,rivals,onHint,getAudioContext}){
 const game={
  state:'idle',track:null,race:null,visual:null,promise:null,
  weather:'rain',wetness:.72,quality:'auto',actualQuality:'balanced',
  qualityState:{avg:0,elapsed:0,scale:1,good:0},active:false,
  time:0,simTime:0,minimapTime:0,audioUpdateAt:0,aerial:false,rainAudio:null,
  hostCars:[player,...rivals],
  async load(){
   if(this.state==='loaded')return true;
   if(this.promise)return this.promise;
   this.state='loading';onHint('กำลังเตรียม Singapore · เมือง แสงไฟ และสนามแข่ง…');
   this.promise=(async()=>{
    try{
     const [{createSingaporeTrack},{createSingaporeRace},{createSingaporeScene}]=await Promise.all([
      import('./singapore-track.mjs?v=green-steering-1'),import('./singapore-race.mjs?v=green-steering-1'),import('./singapore-scene.mjs?v=green-steering-1')
     ]);
     this.track=createSingaporeTrack();
     this.race=createSingaporeRace(this.track,{difficulty:'easy',wetness:this.wetness,carCount:8});
     this.visual=createSingaporeScene(THREE,this.track,{renderer,quality:this.actualQuality,weather:this.weather});
     this.visual.group.visible=false;scene.add(this.visual.group);
     this.state='loaded';if(this.active)this.sync();
     onHint('Singapore พร้อมเล่น · ฝน ไฟเมือง คู่แข่ง และ pit stop');
     return true;
    }catch(error){
     console.error('Singapore loading failed',error);
     if(this.visual){scene.remove(this.visual.group);this.visual.dispose?.()}
     this.visual=null;this.race=null;this.state='error';
     onHint('โหลด Singapore ไม่สำเร็จ · กดลองโหลดสนามอีกครั้ง');return false;
    }finally{this.promise=null}
   })();
   return this.promise;
  },
  dispose(){
   if(this.state!=='loaded')return;
   if(this.rainAudio){this.rainAudio.source.stop();this.rainAudio.source.disconnect();this.rainAudio.filter.disconnect();this.rainAudio.gain.disconnect();this.rainAudio=null}
   if(this.visual){scene.remove(this.visual.group);this.visual.dispose()}
   this.hostCars.forEach(host=>{host.singaporeCar=null});this.visual=null;this.race=null;this.track=null;this.promise=null;this.state='idle';this.active=false
  },
  sync(){
   if(!this.race)return;
   this.hostCars.forEach((host,i)=>{
    const car=this.race.cars[i];host.singaporeCar=car||null;
    if(!car)return;
    for(const field of CAR_FIELDS)if(car[field]!==undefined)host[field]=car[field];
   });
  },
  position(host){
   const car=host.singaporeCar;if(!car)return;
   host.mesh.position.set(car.x,car.y+.15,car.z);
   host.mesh.rotation.set(car.pitch||0,car.yaw,car.roll||0,'YXZ');
   for(const wheel of host.mesh.userData.wheels||[]){
    wheel.pivot.rotation.y=wheel.front?(car.steer||0):0;
    wheel.spin.rotation.x=car.wheelSpin||0;
   }
  },
  reset({difficulty='easy',carCount=8}={}){
   if(!this.race)return;
   this.race.reset({difficulty,carCount,wetness:this.wetness});
   this.simTime=0;this.aerial=false;this.sync();
   this.hostCars.forEach(host=>this.position(host));this.drawMinimap();
  },
  step(dt,input){
   if(!this.race)return;
   this.race.step(dt,input);this.simTime+=dt;this.sync();
   this.hostCars.forEach(host=>this.position(host));
  },
  requestPit(){
   if(!this.race)return false;
   this.race.requestPit(0);return !!this.race.cars[0]?.pitRequested;
  },
  setWeather(value){
   this.weather=WEATHER[value]?value:'rain';this.wetness=WEATHER[this.weather].wetness;
   this.race?.setOptions({wetness:this.wetness});this.visual?.setWeather(this.weather);
   const label=document.getElementById('singaporeConditions');if(label)label.textContent=WEATHER[this.weather].label;
   if(this.active)this.apply(true);
  },
  setQuality(value){
   this.quality=['auto','low','balanced','high'].includes(value)?value:'auto';
   Object.assign(this.qualityState,{avg:0,elapsed:0,scale:1,good:0});
   this.actualQuality=this.quality==='auto'?'balanced':this.quality;
   this.visual?.setQuality(this.actualQuality);if(this.active)this.applyPixels();
  },
  applyPixels(){
   const cap=this.quality==='high'?1.8:this.quality==='low'?.85:1.25;
   const ratio=Math.min(devicePixelRatio,cap)*(this.quality==='auto'?this.qualityState.scale:1);
   if(Math.abs(renderer.getPixelRatio()-ratio)>.015)renderer.setPixelRatio(ratio);
  },
  apply(active){
   this.active=active;
   document.getElementById('singaporeOptions')?.classList.toggle('hide',!active);
   document.getElementById('singaporeMapHUD')?.classList.toggle('hide',!active);
   if(this.visual)this.visual.group.visible=active&&this.state==='loaded';
   if(!active){this.aerial=false;return}
   const storm=this.weather==='storm';
   scene.background.setHex(storm?0x071322:0x071323);scene.fog.color.copy(scene.background);
   scene.fog.near=storm?380:this.weather==='clear'?900:650;
   scene.fog.far=storm?1600:this.weather==='clear'?2800:2200;
   scene.environment=this.visual?.environment||null;
   renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
   renderer.shadowMap.enabled=false;
   camera.far=3600;camera.updateProjectionMatrix();this.applyPixels();
   const label=document.getElementById('singaporeConditions');if(label)label.textContent=WEATHER[this.weather].label;
  },
  frame(dt,now,{frameMs,raceStarted,paused}){
   if(!this.active||!this.visual||!this.race){if(this.rainAudio&&now>=this.audioUpdateAt){this.audioUpdateAt=now+100;this.updateAudio(false)}return}
   if(!paused)this.time+=dt;
   if(this.quality==='auto'&&raceStarted&&!paused&&document.visibilityState==='visible'&&frameMs<2000){
    if(updateSeattleQuality(this.qualityState,Math.min(200,frameMs))){
     const level=this.qualityState.scale<.75?'low':'balanced';
     if(level!==this.actualQuality){this.actualQuality=level;this.visual.setQuality(level)}
     this.applyPixels();
    }
   }
   this.visual.update(paused?0:dt,{time:this.time,player:this.race.cars[0],cars:this.race.cars,wetness:this.wetness,quality:this.actualQuality});
   this.minimapTime+=dt;if(this.minimapTime>.1){this.minimapTime=0;this.drawMinimap()}
   if(this.aerial){
    const b=this.track.bounds,mx=(b.minX+b.maxX)/2,mz=(b.minZ+b.maxZ)/2;
    camera.position.set(mx+690,850,mz+880);camera.fov=48;camera.updateProjectionMatrix();camera.lookAt(mx,20,mz);
   }
   if(now>=this.audioUpdateAt){this.audioUpdateAt=now+100;this.updateAudio(raceStarted&&!paused)}
  },
  updateAudio(racing){
   const ctx=getAudioContext?.();if(!ctx)return;
   if(!this.rainAudio&&this.active&&racing&&this.wetness>0){
    const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*.65;
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    source.buffer=buffer;source.loop=true;filter.type='lowpass';filter.frequency.value=1700;gain.gain.value=0;
    source.connect(filter);filter.connect(gain);gain.connect(ctx.destination);source.start();
    this.rainAudio={source,filter,gain};
   }
   if(this.rainAudio)this.rainAudio.gain.gain.setTargetAtTime((this.active&&racing)? .04*this.wetness:0,ctx.currentTime,.3);
  },
  drawMinimap(){
   if(!this.track||!this.race)return;
   const canvas=document.getElementById('singaporeMinimap'),ctx=canvas?.getContext('2d');if(!ctx)return;
   const b=this.track.bounds,pad=13,w=canvas.width,h=canvas.height,scale=Math.min((w-pad*2)/(b.maxX-b.minX),(h-pad*2)/(b.maxZ-b.minZ));
   const ox=(w-(b.maxX-b.minX)*scale)/2,oz=(h-(b.maxZ-b.minZ)*scale)/2;
   const xy=(x,z)=>[ox+(x-b.minX)*scale,oz+(z-b.minZ)*scale];
   ctx.clearRect(0,0,w,h);ctx.lineJoin='round';ctx.lineCap='round';
   ctx.beginPath();for(let i=0;i<=180;i++){const p=this.track.sample(i/180);const [x,y]=xy(p.x,p.z);i?ctx.lineTo(x,y):ctx.moveTo(x,y)}
   ctx.strokeStyle='#1b4059';ctx.lineWidth=7;ctx.stroke();ctx.strokeStyle='#86d9ef';ctx.lineWidth=2;ctx.stroke();
   ctx.beginPath();for(let i=0;i<=36;i++){const p=this.track.pit.sample(i/36),[x,y]=xy(p.x,p.z);i?ctx.lineTo(x,y):ctx.moveTo(x,y)}
   ctx.strokeStyle='#ffce76';ctx.lineWidth=2;ctx.stroke();
   const start=this.track.sample(0),[sx,sy]=xy(start.x,start.z);ctx.fillStyle='#fff';ctx.fillRect(sx-3,sy-1,6,2);
   for(let i=this.race.cars.length-1;i>=0;i--){const c=this.race.cars[i],[x,y]=xy(c.x,c.z);ctx.beginPath();ctx.arc(x,y,i===0?3.8:2.3,0,Math.PI*2);ctx.fillStyle=COLORS[i];ctx.fill();if(i===0){ctx.strokeStyle='#071323';ctx.lineWidth=1;ctx.stroke()}}
  },
  pitStatus(){
   const c=this.race?.cars[0];if(!c)return 'P = REQUEST PIT';
   if(c.pitPhase==='repair')return 'PIT SERVICE · '+Math.max(0,c.serviceRemaining??c.pitTimer??0).toFixed(1)+'s';
   if(c.pitPhase==='in')return 'PIT ENTRY · SPEED LIMITER';
   if(c.pitPhase==='out')return 'PIT EXIT · REJOIN SAFELY';
   return c.pitRequested?'PIT REQUESTED · NEXT ENTRY':'P = PIT · FUEL / TIRES / REPAIR';
  },
  diagnostics(){
   const c=this.race?.cars[0];
   return {loaded:this.state==='loaded',weather:this.weather,wetness:this.wetness,quality:this.quality,actualQuality:this.actualQuality,
    graphicsScale:this.qualityState.scale,pitRequested:!!c?.pitRequested,pitPhase:c?.pitPhase??null,pitProgress:c?.pitProgress??0,
    serviceTime:c?.serviceRemaining??c?.pitTimer??0,trackLength:this.track?.length??0,simTime:this.simTime,
    drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,sceneStats:this.visual?.stats??{},
    fuel:c?.fuel??100,tireWear:c?.tireWear??100,damage:c?.damage??0,
    cars:this.race?.cars.map(car=>({x:car.x,y:car.y,z:car.z,yaw:car.yaw,speed:car.speed,steer:car.steer,collisionCount:car.collisionCount,routeProgress:car.routeProgress,lane:car.lane,lap:car.lap,pitMode:!!car.pitMode,pitPhase:car.pitPhase,pitRequested:car.pitRequested,fuel:car.fuel,tireWear:car.tireWear,damage:car.damage}))??[]};
  },
  testControl(control){
   if(control?.action==='placeBeforeTurn'&&this.race){
    // Scenario setup only. Subsequent cornering uses ordinary keyboard input.
    const progress=420/this.track.length,pose=this.track.sample(progress,0);
    this.race.placeCar(0,progress,0);const car=this.race.cars[0];
    Object.assign(car,{fuel:100,tireWear:100,damage:0,pitRequested:false,speed:30,vx:pose.dx*30,vz:pose.dz*30});
    this.sync();this.position(player);this.drawMinimap();
   }else if(control?.action==='placeBeforePit'&&this.race){
    const progress=this.track.pit.entry-20/this.track.length;
    this.race.placeCar(0,progress,0);const car=this.race.cars[0];
    Object.assign(car,{fuel:35,tireWear:40,damage:35,pitRequested:false});this.sync();this.position(player);
   }else if(control?.action==='camera')this.aerial=control.view==='aerial';
   return this.diagnostics();
  }
 };
 return game;
}

