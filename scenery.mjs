import * as T from 'three';

const moisture={value:0}, dusk={value:0};
const patched=new WeakSet();
// Use world-space surface detail so imported UV atlases remain unchanged.
// Works with both unlit Seattle materials and the lit GLB/oval road surfaces.
export function asphalt(material) {
  if(patched.has(material))return;
  patched.add(material);
  material.onBeforeCompile=shader=>{
    shader.uniforms.roadWet=moisture;
    shader.uniforms.dusk=dusk;
    shader.vertexShader='varying vec3 surfacePoint;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',
      'surfacePoint=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>');
    shader.fragmentShader=`
      varying vec3 surfacePoint;
      uniform float roadWet,dusk;
      float roadHash(vec2 p) {
        vec3 q=fract(p.xyx*.1031);
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float puddle(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(roadHash(i),roadHash(i+vec2(1,0)),f.x),
                   mix(roadHash(i+vec2(0,1)),roadHash(i+1.),f.x),f.y);
      }
      `+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
      vec3 v=normalize(cameraPosition-surfacePoint);
      vec3 face=normalize(cross(dFdx(surfacePoint),dFdy(surfacePoint)));
      float angle=1.-clamp(abs(dot(v,face)),0.,1.);
      vec2 t=surfacePoint.xz;
      float fleck=roadHash(floor(t*13.))-.5;
      float grain=1.-smoothstep(15.,55.,distance(surfacePoint,cameraPosition));
      float pool=puddle(t*.32)*.62+puddle(t*1.25)*.26+puddle(t*3.4)*.12;
      float gloss=roadWet*smoothstep(.06,.85,pool+fleck*.2);
      outgoingLight*=1.+fleck*.21*grain-roadWet*.26;
      vec3 reflected=mix(vec3(.33,.46,.60),vec3(.095,.16,.25),dusk);
      outgoingLight=mix(outgoingLight,reflected,angle*angle*(.045+roadWet*.095+gloss*.19));
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=> 'asphalt-v1';
  material.needsUpdate=true;
}

export function createScenery(scene,cars) {
  const horizon={value:new T.Color()}, sky=new T.Mesh(new T.SphereGeometry(1400,36,20),
    new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,uniforms:{wet:moisture,night:dusk,horizon},
      vertexShader:`
        varying vec3 ray;
        void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`
        uniform vec3 horizon;uniform float wet,night; varying vec3 ray;
        float hash(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
        float noise(vec2 p){
          vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
        }
        void main(){
          vec3 r=normalize(ray);
          float h=max(0.,r.y),sun=max(dot(r,normalize(vec3(-.55,.43,.71))),0.);
          vec2 p=r.xz/(h+.095)*1.65;
          float cloud=noise(p)*.52+noise(p*2.2)*.3+noise(p*5.6)*.18;
          vec3 top=mix(vec3(.045,.24,.56),vec3(.002,.004,.022),night);
          top=mix(top,mix(vec3(.049,.067,.097),vec3(.006,.01,.022),night),wet);
          vec3 tint=mix(horizon,top,smoothstep(0.,.72,h));
          tint+=mix(vec3(.7,.78,.87),vec3(.018,.026,.045),night)*smoothstep(.48-wet*.26,.8,cloud)*(.82-wet*.59)*smoothstep(.0,.15,h);
          tint+=vec3(1.,.83,.53)*(pow(sun,24.)*.36+smoothstep(.9991,.9994,sun)*2.)*(1.-wet)*(1.-night);
          gl_FragColor=vec4(tint,1.);
          #include <colorspace_fragment>
        }`
    }));
  sky.userData.skipRain=true;
  sky.renderOrder=-100;
  sky.frustumCulled=false;scene.add(sky);
  const fill=new T.DirectionalLight(0xb9d8ff,.6);
  fill.position.set(60,40,-100);scene.add(fill);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d'), gradient=ctx.createRadialGradient(64,64,10,64,64,64);
  gradient.addColorStop(0,'#000d');gradient.addColorStop(.6,'#0009');gradient.addColorStop(1,'#0000');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const shadowMat=new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  const patch=new T.PlaneGeometry(8,13).rotateX(-Math.PI/2);
  const shadows=cars.map(()=>{const shadow=new T.Mesh(patch,shadowMat);scene.add(shadow);return shadow});
  function update(map,wet,camera) {
    moisture.value=wet;
    dusk.value=Number(map==='night'||map==='singapore');
    fill.intensity=map==='singapore'?.22:map==='night'?.52:.68-wet*.3;
    sky.visible=map!=='singapore';sky.position.copy(camera.position);
    horizon.value.copy(scene.fog.color);
    const offset=map==='monaco'?-.085:map==='seattle'?-.11:map==='singapore'?-.075:.035;
    shadows.forEach((s,i)=>{
      const mesh=cars[i].mesh;
      s.visible=mesh.visible;
      s.position.copy(mesh.position);s.position.y+=offset;
      s.quaternion.copy(mesh.quaternion);s.scale.copy(mesh.scale);
    });
  }
  return {update};
}
