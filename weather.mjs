import * as T from 'three';

// A local orthographic depth map answers "what does a drop hit here?"
// for slopes, bridges, roofs and pit roads without per-particle raycasts.
const size = 160, pixels = 768;
const vertex = `
  attribute vec3 seed;
  uniform vec3 origin, centre;
  uniform sampler2D heights;
  uniform float elapsed, wet;
  varying float opacity;
  void main() {
    // World-locked horizontal cells. Wrap outside the visible radius only.
    vec2 xz = mod(seed.xy * 92.0 - origin.xz + 46.0, 92.0) + origin.xz - 46.0;
    vec2 uv = (xz-centre.xz)*vec2(1.,-1.)/160.+.5;
    uv = (floor(uv*768.)+.5)/768.;
    xz = centre.xz + (uv-.5)*vec2(160.,-160.);
    float depth = texture2D(heights,uv).r;
    float ground = centre.y + 48.0 - depth*96.0;
    float speed = 28.0 + seed.z*10.0;
    float cycle = fract(seed.z*13.71+elapsed*speed/27.);
    float h = (1.-cycle)*27.;
    vec3 p = vec3(xz.x,ground+.035,xz.y);
    float fade = wet*(1.-smoothstep(28.,45.,length(xz-origin.xz)))*float(depth<.99999);
    #ifdef SPLASH
      float age = cycle*27./speed/.14;
      opacity = fade * max(0.,1.-age)*.78;
      p.y+=.025;
      vec4 v = viewMatrix*vec4(p,1.);
      gl_PointSize=clamp((.3+age)*125./max(1.,-v.z),1.,12.);
      gl_Position=projectionMatrix*v;
    #else
      h+=position.y*(.62+seed.z*.84);
      p+=vec3(h*.085,h,h*.036);
      opacity=fade*(.24+seed.z*.34)*(1.-position.y*.76)*smoothstep(0.,.42,h);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    #endif
  }`;
const fragment = `
  varying float opacity;
  void main() {
    float a=opacity;
    #ifdef SPLASH
      vec2 q=gl_PointCoord-.5;
      float d=length(q*vec2(1.,1.85));
      a*=smoothstep(.14,.29,d)*(1.-smoothstep(.32,.5,d));
    #endif
    gl_FragColor=vec4(.61,.80,1.,a);
    #include <colorspace_fragment>
  }`;

export function createRain(renderer, scene, cars) {
  const tile=new T.WebGLRenderTarget(pixels,pixels,{depthTexture:new T.DepthTexture(pixels,pixels)});
  const top=new T.OrthographicCamera(-size/2,size/2,size/2,-size/2,0,96);
  top.up.set(0,0,-1);
  const depth=new T.MeshDepthMaterial({side:T.DoubleSide});
  const centre=new T.Vector3(), group=new T.Group();
  const uniforms={
    origin:{value:cars[0].mesh.position}, centre:{value:centre},
    elapsed:{value:0}, wet:{value:0}, heights:{value:tile.depthTexture}
  };
  const max=3200, seeds=new Float32Array(max*3);
  for(let i=0;i<seeds.length;i++)seeds[i]=Math.random();
  function particles(splash) {
    const n=splash?1:2, geometry=new T.BufferGeometry();
    const positions=new Float32Array(max*3*n), attributes=new Float32Array(max*3*n);
    for(let i=0;i<max*n;i++){
      const j=Math.floor(i/n)*3;
      positions[i*3+1]=i%n;
      attributes.set(seeds.subarray(j,j+3),i*3);
    }
    geometry.setAttribute('position',new T.BufferAttribute(positions,3));
    geometry.setAttribute('seed',new T.BufferAttribute(attributes,3));
    const material=new T.ShaderMaterial({
      vertexShader:vertex,fragmentShader:fragment,uniforms,defines:splash?{SPLASH:1}:{},
      transparent:true,depthWrite:false
    });
    const mesh=splash?new T.Points(geometry,material):new T.LineSegments(geometry,material);
    mesh.frustumCulled=false;
    mesh.renderOrder=6;
    group.add(mesh);
    return geometry;
  }
  const drops=particles(false), rings=particles(true);
  group.visible=false;
  scene.add(group);
  let lastMap='';
  const stats={tiles:0,drops:0};
  function capture(p) {
    // Keep texel centres aligned when moving between tiles.
    const step=size/pixels;
    centre.set(Math.round(p.x/step)*step,p.y,Math.round(p.z/step)*step);
    top.position.copy(centre);top.position.y+=48;top.lookAt(centre);
    const hidden=[], shadows=renderer.shadowMap.autoUpdate, override=scene.overrideMaterial;
    const hide=o=>{if(o.visible){hidden.push(o);o.visible=false}};
    hide(group);
    cars.forEach(c=>hide(c.mesh));
    scene.traverseVisible(o=>{
      if(o.isPoints || o.isLine || o.isSprite || o.userData.skipRain || o.material?.transparent)hide(o);
    });
    try {
      renderer.shadowMap.autoUpdate=false;
      scene.overrideMaterial=depth;
      renderer.setRenderTarget(tile);
      renderer.render(scene,top);
      stats.tiles++;
    } finally {
      renderer.setRenderTarget(null);
      scene.overrideMaterial=override;
      renderer.shadowMap.autoUpdate=shadows;
      hidden.forEach(o=>o.visible=true);
    }
  }
  function update(dt,map,wet,quality) {
    group.visible=wet>.02;
    if(!group.visible){stats.drops=0;lastMap='';return}
    const p=uniforms.origin.value;
    if(lastMap!==map || Math.max(Math.abs(p.x-centre.x),Math.abs(p.z-centre.z))>29 || Math.abs(p.y-centre.y)>16){
      capture(p); lastMap=map;
    }
    uniforms.elapsed.value+=dt;
    uniforms.wet.value=wet;
    stats.drops=({low:1100,balanced:2100,high:max})[quality]||2100;
    drops.setDrawRange(0,stats.drops*2);
    rings.setDrawRange(0,stats.drops);
  }
  return {update,stats};
}
