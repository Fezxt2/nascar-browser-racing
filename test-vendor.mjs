import assert from 'node:assert/strict';
import * as THREE from './vendor/three.module.js';
import {GLTFLoader} from './vendor/examples/jsm/loaders/GLTFLoader.js';
import {GLTFExporter} from './vendor/examples/jsm/exporters/GLTFExporter.js';
import {computeBoundsTree,acceleratedRaycast} from './vendor/bvh/utils/ExtensionUtilities.js';
assert.equal(THREE.REVISION,'160');assert.equal(typeof GLTFLoader,'function');assert.equal(typeof GLTFExporter,'function');
for(const indirect of [true,false]){let mesh=new THREE.Mesh(new THREE.BoxGeometry(2,2,2));computeBoundsTree.call(mesh.geometry,{indirect});mesh.raycast=acceleratedRaycast;const ray=new THREE.Raycaster(new THREE.Vector3(0,0,5),new THREE.Vector3(0,0,-1));ray.firstHitOnly=true;assert.equal(ray.intersectObject(mesh)[0].distance,4);mesh.geometry.dispose();mesh.material.dispose()}
console.log('PASS local Three r160, GLTFLoader/Exporter, BVH direct and indirect; no CDN');
