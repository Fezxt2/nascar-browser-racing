import * as THREE from 'three';
import {GLTFLoader} from './vendor/examples/jsm/loaders/GLTFLoader.js';

const COLORS=[['Red',0,0],['Blue',.55,.02],['Gold',.12,.17],['Silver',.59,.0],['Black',.74,.0],['Green',.30,.08],['Orange',.065,.12],['Purple',.79,.06]];
const dbName='nbr-car-model-v1';
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open(dbName,1);r.onupgradeneeded=()=>r.result.createObjectStore('models');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
export async function readSavedCar(){const d=await db();try{return await new Promise((resolve,reject)=>{const r=d.transaction('models').objectStore('models').get('camaro');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}finally{d.close()}}
export async function saveCar(bytes){const d=await db();try{await new Promise((resolve,reject)=>{const tx=d.transaction('models','readwrite');tx.objectStore('models').put(bytes,'camaro');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}finally{d.close()}}
function colorMap(src,i){const im=src.image,w=im.width,h=im.height,cv=document.createElement('canvas');cv.width=w;cv.height=h;const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);const px=ctx.getImageData(0,0,w,h),a=px.data;
 for(let p=0;p<a.length;p+=4){const r=a[p]/255,g=a[p+1]/255,b=a[p+2]/255,max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;if(delta<.12||max<.18)continue;let hue=max===r?((g-b)/delta+6)%6:max===g?(b-r)/delta+2:(r-g)/delta+4;hue/=6;const red=hue<.055||hue>.94,blue=hue>.51&&hue<.72;if(!red&&!blue)continue;
  if(i===3||i===4){const value=i===3?.42+max*.45:.13+max*.24;for(let q=0;q<3;q++)a[p+q]=Math.round(value*255);continue}
  const target=COLORS[i][1],hh=((target+(blue?.035:0))*6+6)%6,c=delta,x=c*(1-Math.abs(hh%2-1)),m=min;
  const rgb=hh<1?[c,x,0]:hh<2?[x,c,0]:hh<3?[0,c,x]:hh<4?[0,x,c]:hh<5?[x,0,c]:[c,0,x];for(let q=0;q<3;q++)a[p+q]=Math.round(Math.min(1,rgb[q]+m)*255)
 }ctx.putImageData(px,0,0);const tex=src.clone();tex.source=new THREE.Source(cv);tex.needsUpdate=true;return tex}
function buildVisual(template,i){
 const visual=new THREE.Group(),model=template.clone(true);visual.add(model);model.updateMatrixWorld(true);
 const body=[];model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;if(/^GroundShadow/i.test(o.name))o.visible=false;else body.push(o)}});if(!body.length)throw Error('No visible car mesh');
 const box=new THREE.Box3();for(const o of body)box.union(new THREE.Box3().setFromObject(o));const size=box.getSize(new THREE.Vector3());if(!Number.isFinite(size.z)||size.z<=0)throw Error('Invalid vehicle dimensions');
 const scale=9.15/size.z,center=box.getCenter(new THREE.Vector3());model.rotation.y=Math.PI;model.scale.setScalar(scale);model.position.set(center.x*scale,-box.min.y*scale,center.z*scale);visual.updateMatrixWorld(true);
 const materialCopies=new Map(),maps=new Map();for(const o of body){const clone=m=>{if(!/^car_body/i.test(m.name))return m;if(!materialCopies.has(m)){const n=m.clone();if(m.map&&i!==0){if(!maps.has(m.map))maps.set(m.map,colorMap(m.map,i));n.map=maps.get(m.map)}materialCopies.set(m,n)}return materialCopies.get(m)};o.material=Array.isArray(o.material)?o.material.map(clone):clone(o.material)}
 const wheels=[];const wheelParts=body.filter(o=>/^(Wheel_|2014_Nascar_wheel_)/i.test(o.name));for(const tire of wheelParts.filter(o=>/^2014_Nascar_wheel_/i.test(o.name))){const center=new THREE.Box3().setFromObject(tire).getCenter(new THREE.Vector3());const pivot=new THREE.Group(),spin=new THREE.Group();pivot.position.copy(center);visual.add(pivot);pivot.add(spin);wheels.push({pivot,spin,front:center.z>0,center})}
 if(wheels.length===4){for(const part of wheelParts){const c=new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3());const w=wheels.reduce((a,b)=>a.center.distanceToSquared(c)<b.center.distanceToSquared(c)?a:b);w.spin.attach(part)}}else wheels.length=0;
 return {visual,wheels};
}
export async function installCamaro(bytes,hosts){if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<20||bytes.byteLength>30*1024*1024)throw Error('Expected a GLB below 30 MB');if(new DataView(bytes).getUint32(0,true)!==0x46546c67)throw Error('Not a GLB file');const gltf=await new GLTFLoader().parseAsync(bytes,'');let valid=false;gltf.scene.traverse(o=>{if(o.isMesh&&/^CAMARO_Body/i.test(o.name))valid=true});if(!valid)throw Error('Select the original Camaro 2018 GLB');
 const visuals=hosts.map((_,i)=>buildVisual(gltf.scene,i));for(let i=0;i<hosts.length;i++){const g=hosts[i].mesh;g.clear();g.add(visuals[i].visual);g.userData.wheels=visuals[i].wheels;g.userData.camaro=true}return COLORS.map(c=>c[0]);
}
