import * as THREE from 'three';
import {GLTFLoader} from './vendor/examples/jsm/loaders/GLTFLoader.js';

const COLORS=[['Original',0,0],['Blue',.55,.02],['Gold',.12,.17],['Silver',.59,.0],['Black',.74,.0],['Green',.30,.08],['Orange',.065,.12],['Purple',.79,.06]];
const dbName='nbr-car-model-v1';
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open(dbName,1);r.onupgradeneeded=()=>r.result.createObjectStore('models');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
export async function readSavedCar(){const d=await db();try{return await new Promise((resolve,reject)=>{const r=d.transaction('models').objectStore('models').get('camaro');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}finally{d.close()}}
export async function saveCar(bytes){const d=await db();try{await new Promise((resolve,reject)=>{const tx=d.transaction('models','readwrite');tx.objectStore('models').put(bytes,'camaro');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}finally{d.close()}}
// Keep the original atlas, UVs, sponsor decals and white body panels.
// Replace the main blue stripe ink only, with smooth saturation/hue masks.
const stripeColors=[null,[20,78,205],[218,157,22],[150,167,183],[49,55,66],[22,151,85],[241,95,21],[137,65,203]];
function smooth(a,b,x){const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
function colorMap(src,i){
 const im=src.image,cv=document.createElement('canvas');cv.width=im.width;cv.height=im.height;
 const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);
 const px=ctx.getImageData(0,0,cv.width,cv.height),a=px.data,target=stripeColors[i];
 if(!target)return src;
 for(let p=0;p<a.length;p+=4){
  const r=a[p],g=a[p+1],b=a[p+2],max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
  if(b<g||b<r||d<12||max<35)continue;
  const hue=(4+(r-g)/d)/6;
  const weight=smooth(.47,.54,hue)*(1-smooth(.65,.72,hue))*smooth(18,75,d)*smooth(28,85,max);
  if(weight<=0)continue;
  const tone=Math.min(1.25,Math.max(.35,max/172));
  for(let c=0;c<3;c++){const original=a[p+c],newValue=Math.min(255,target[c]*tone+min*.20);a[p+c]=Math.round(original+(newValue-original)*weight)}
 }
 ctx.putImageData(px,0,0);const tex=src.clone();tex.source=new THREE.Source(cv);tex.anisotropy=Math.max(4,src.anisotropy);tex.needsUpdate=true;return tex
}
function exactBox(o){return new THREE.Box3().setFromObject(o,true)}
function buildVisual(template,i){
 const visual=new THREE.Group(),model=template.clone(true);visual.add(model);
 // Model was authored nose toward -Z, while the driving code uses +Z.
 model.rotation.y=Math.PI;visual.updateMatrixWorld(true);
 const body=[];model.traverse(o=>{if(o.isMesh){if(/^GroundShadow/i.test(o.name)){o.visible=false;o.castShadow=false;o.receiveShadow=false}else{body.push(o);o.castShadow=true;o.receiveShadow=true}}});
 if(!body.length)throw Error('No visible car mesh');
 const box=new THREE.Box3();for(const o of body)box.union(exactBox(o));
 const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
 if(!(size.z>4.8&&size.z<5.3&&size.x>1.8&&size.x<2.2))throw Error('Unexpected Camaro geometry dimensions');
 // Preserve real proportions. Existing game uses 9.15-unit car length.
 const scale=9.15/size.z;model.scale.setScalar(scale);model.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale);visual.updateMatrixWorld(true);
 const materialCopies=new Map(),maps=new Map();
 for(const o of body){
  const clone=m=>{
   if(materialCopies.has(m))return materialCopies.get(m);
   const n=m.clone();const name=m.name||'';
   // In game scenes there is no guaranteed reflection environment.
   // Reduce metallic reflection loss on painted panels without altering glass or tire materials.
   if(/^car_body/i.test(name)){
    n.metalness=Math.min(n.metalness,.20);n.roughness=Math.max(.32,Math.min(.6,n.roughness));
    if(m.map&&i!==0){if(!maps.has(m.map))maps.set(m.map,colorMap(m.map,i));n.map=maps.get(m.map)}
   }
   if(n.map){n.map.anisotropy=Math.max(4,n.map.anisotropy);n.map.needsUpdate=true}
   materialCopies.set(m,n);return n;
  };o.material=Array.isArray(o.material)?o.material.map(clone):clone(o.material);
 }
 const wheels=[],parts=body.filter(o=>/^(Wheel_|2014_Nascar_wheel_)/i.test(o.name));
 for(const tire of parts.filter(o=>/^2014_Nascar_wheel_/i.test(o.name))){
  const center=exactBox(tire).getCenter(new THREE.Vector3()),pivot=new THREE.Group(),spin=new THREE.Group();
  pivot.position.copy(center);visual.add(pivot);pivot.add(spin);wheels.push({pivot,spin,front:center.z>0,center});
 }
 // Reparent only the tire, rim and hub. Preserve the original transform exactly,
 // including the FBX unit conversion and orientation.
 if(wheels.length===4){
  for(const part of parts){const c=exactBox(part).getCenter(new THREE.Vector3()),w=wheels.reduce((a,b)=>a.center.distanceToSquared(c)<b.center.distanceToSquared(c)?a:b);w.spin.attach(part)}
 }else{for(const w of wheels)visual.remove(w.pivot);wheels.length=0}
 visual.updateMatrixWorld(true);
 return {visual,wheels};
}
export async function installCamaro(bytes,hosts){if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<20||bytes.byteLength>30*1024*1024)throw Error('Expected a GLB below 30 MB');if(new DataView(bytes).getUint32(0,true)!==0x46546c67)throw Error('Not a GLB file');const gltf=await new GLTFLoader().parseAsync(bytes,'');let valid=false;gltf.scene.traverse(o=>{if(o.isMesh&&/^CAMARO_Body/i.test(o.name))valid=true});if(!valid)throw Error('Select the original Camaro 2018 GLB');
 const visuals=hosts.map((_,i)=>buildVisual(gltf.scene,i));for(let i=0;i<hosts.length;i++){const g=hosts[i].mesh;g.clear();g.add(visuals[i].visual);g.userData.wheels=visuals[i].wheels;g.userData.camaro=true}return COLORS.map(c=>c[0]);
}
