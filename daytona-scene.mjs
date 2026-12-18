import * as T from 'three';
import {LAP,HALF,stallNumbers,PIT_Z,PIT_LENGTH,PIT_WIDTH,PIT_TRAVEL,STALLS,stallPitch,profile,surface,pitSurface} from './daytona-track.mjs';
import {asphalt} from './scenery.mjs';

// A single set of meshes serves daylight and floodlit sessions.
export function buildDaytona(){
  const group=new T.Group(),pit=new T.Group(),lights=new T.Group();
  group.name='Daytona International Speedway';pit.name='Pit road';lights.name='Floodlights';
  group.add(pit,lights);
  let seed=500;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const palette=['#1052ac','#e02427','#ffbc20','#168479','#ff6029','#273449','#decad6','#e8edf0','#693899'];
  const pick=()=>palette[Math.floor(rand()*palette.length)];
  function paint(w,h,fn){
    const el=document.createElement('canvas');el.width=w;el.height=h;
    const c=el.getContext('2d');fn(c,w,h);
    const map=new T.CanvasTexture(el);map.colorSpace=T.SRGBColorSpace;
    map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;return map;
  }
  const lit=(color,map=null)=>new T.MeshStandardMaterial({color,map,side:T.DoubleSide,roughness:.91});
  const flat=(color,map=null)=>new T.MeshBasicMaterial({color,map,side:T.DoubleSide});
  function mesh(parent,g,m,name){
    const o=new T.Mesh(g,m);o.name=name;parent.add(o);return o;
  }
  // Group repeated solids by 160 m cells, so the mirror can cull whole sections.
  const batches=new Map(), temp=new T.Object3D();
  function box(x,y,z,w,h,d,color,yaw=0,parent=group,pitch=0,roll=0){
    const key=parent.id+'/'+Math.floor(x/160)+'/'+Math.floor(z/160);
    if(!batches.has(key))batches.set(key,{parent,items:[]});
    temp.position.set(x,y,z);temp.rotation.set(pitch,yaw,roll,'YXZ');temp.scale.set(w,h,d);
    temp.updateMatrix();batches.get(key).items.push([temp.matrix.clone(),new T.Color(color)]);
  }
  function flush(){
    const geo=new T.BoxGeometry(),solid=lit(0xffffff),bright=flat(0xfff3d8);
    for(const {parent,items} of batches.values()){
      const m=new T.InstancedMesh(geo,parent===lights?bright:solid,items.length);
      items.forEach(([matrix,color],i)=>{m.setMatrixAt(i,matrix);m.setColorAt(i,color)});
      m.computeBoundingSphere();parent.add(m);
    }
    batches.clear();
  }
  // UVs run along the course. Every cross-section samples the physics profile.
  function strip(name,start,stop,n,point,material,repeats=1,parent=group){
    const xyz=[],uv=[],idx=[];
    for(let i=0;i<=n;i++){
      const f=i/n,s=start+(stop-start)*f,k=i*2;
      for(let j=0;j<2;j++){
        const p=point(s,j);
        xyz.push(p.x,p.y,p.z);uv.push(f*repeats,j);
      }
      if(i<n)idx.push(k,k+1,k+2,k+1,k+3,k+2);
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
    return mesh(parent,g,material,name);
  }
  function noise(c,w,h,color){
    c.fillStyle=color;c.fillRect(0,0,w,h);
    const image=c.getImageData(0,0,w,h),a=image.data;
    for(let i=0;i<a.length;i+=4){
      const v=(rand()-.5)*28;a[i]+=v;a[i+1]+=v;a[i+2]+=v;
    }
    c.putImageData(image,0,0);
  }
  const grass=paint(256,256,(c,w,h)=>{
    noise(c,w,h,'#567a39');c.fillStyle='#a3ba691e';c.fillRect(0,0,128,h);
  });
  grass.repeat.set(110,90);
  const terrain=mesh(group,new T.PlaneGeometry(3500,3100),lit(0xffffff,grass),'Mown infield');
  // Prioritise the small height differences at road and lake edges from a distance.
  terrain.material.polygonOffset=true;
  terrain.material.polygonOffsetFactor=1;
  terrain.material.polygonOffsetUnits=4;
  terrain.rotation.x=-Math.PI/2;terrain.receiveShadow=true;
  const asphaltMap=paint(1024,512,(c,w,h)=>{
    noise(c,w,h,'#535457');
    for(let i=0;i<900;i++){
      c.fillStyle=rand()<.45?'#f1e9df09':'#090a0c15';c.fillRect(rand()*w,rand()*h,rand()*330,rand()*1.5);
    }
    for(const y of [46,135,218,301,386,462]){
      const g=c.createLinearGradient(0,y-36,0,y+36);
      g.addColorStop(0,'#16161c00');g.addColorStop(.5,'#10111639');g.addColorStop(1,'#16161c00');
      c.fillStyle=g;c.fillRect(0,y-36,w,72);
    }
    c.fillStyle='#28292c';for(const y of [171,341])c.fillRect(0,y,w,2);
    c.fillStyle='#f2f3ed';c.fillRect(0,5,w,6);
    c.fillStyle='#ffce28';for(const y of [491,505])c.fillRect(0,y,w,6);
  });
  const roadMaterial=lit(0xffffff,asphaltMap);asphalt(roadMaterial);
  const road=strip('Tri-oval racing surface',0,LAP,2012,(s,j)=>surface(s,j?HALF:-HALF),roadMaterial,141);
  road.receiveShadow=true;
  const apronMaterial=lit(0x686968);asphalt(apronMaterial);
  const apron=strip('Inside apron',0,LAP,2012,(s,j)=>surface(s,-HALF-(j?0:8)),apronMaterial);
  apron.receiveShadow=true;
  const check=paint(128,128,(c,w,h)=>{
    c.fillStyle='#f6f6f0';c.fillRect(0,0,w,h);c.fillStyle='#121821';c.fillRect(0,0,64,64);c.fillRect(64,64,64,64);
  });
  check.repeat.y=12;
  strip('Finish line',-.52,.52,4,(s,j)=>{const p=surface(s,j?HALF:-HALF);p.y+=.027;return p},lit(0xffffff,check));
  const outside=(s,out,y)=>{
    const p=surface(s,HALF);
    return {x:p.x-out*p.dz,y:p.y+y,z:p.z+out*p.dx};
  };
  const wall=paint(2048,128,(c,w,h)=>{
    noise(c,w,h,'#eeede6');c.fillStyle='#242e3d';c.fillRect(0,0,w,9);c.fillRect(0,115,w,13);
    c.font='italic 1000 89px Arial';c.fillText('DAYTONA',605,92);
    ['#ffd21a','#e83334','#2767cd'].forEach((v,i)=>{
      c.fillStyle=v;c.beginPath();c.moveTo(454+i*40,90);c.lineTo(490+i*40,23);c.lineTo(520+i*40,23);c.lineTo(484+i*40,90);c.fill();
    });
    for(let x=0;x<w;x+=256){c.fillStyle='#15223a52';c.fillRect(x,0,2,h)}
  });
  // The driver sees the inner face of the wall and the press box.
  wall.repeat.x=-1;
  strip('SAFER wall',0,LAP,1500,(s,j)=>outside(s,.14,j?1.32:-.25),lit(0xffffff,wall),135);
  strip('Wall cap',0,LAP,1400,(s,j)=>outside(s,.14+j*.72,1.32),lit(0xd3d6db));
  const net=paint(128,128,(c,w,h)=>{
    c.strokeStyle='#36404a';c.lineWidth=1.3;c.beginPath();
    for(let k=-128;k<=256;k+=16){c.moveTo(k,0);c.lineTo(k+128,128);c.moveTo(k,0);c.lineTo(k-128,128)}
    c.stroke();
  });
  net.repeat.y=3;
  const fence=flat(0xffffff,net);fence.transparent=true;fence.depthWrite=false;fence.opacity=.68;
  strip('Catch fence',0,LAP,1100,(s,j)=>outside(s,.64,j?6.4:1.3),fence,2000);
  strip('Catch fence hood',0,LAP,1100,(s,j)=>outside(s,.64-j,6.4+j*1.3),fence,2000);
  for(const h of [2.8,4.4,6.4,7.7])strip('Fence cable',0,LAP,1050,(s,j)=>outside(s,h>7?-.36:.64,h+j*.04),lit(0x37424b));
  function mount(s,out,y,w,h,d,color,parent=group,tilt=0){
    const p=outside(s,out,y),a=profile(s);
    box(p.x,p.y,p.z,w,h,d,color,Math.atan2(-a.dz,a.dx),parent,tilt);
  }
  for(let i=0;i<760;i++){
    const s=LAP*i/760;
    mount(s,.69,3.85,.11,5.25,.11,0x58616b);
    mount(s,.17,7.04,.11,1.71,.11,0x58616b,group,-.65);
  }
  // Multi-tier stadium. Separate seat rows and aisles, guard rails, and suites.
  const grandstand=paint(1024,256,(c,w,h)=>{
    c.fillStyle='#4e5762';c.fillRect(0,0,w,h);
    for(let y=0;y<16;y++){
      c.fillStyle='#bac1c7';c.fillRect(0,y*16+13,w,3);
      for(let x=0;x<85;x++){
        if(x%28<3)continue;
        c.fillStyle=pick();c.fillRect(x*12,y*16,11,14);
        c.fillStyle=rand()<.52?pick():'#2c3442';c.fillRect(x*12+1,y*16+3,9,10);
        c.fillStyle=rand()<.5?'#dab096':'#352528';c.fillRect(x*12+3,y*16,5,5);
      }
    }
    c.fillStyle='#fff6c1';for(let x=0;x<w;x+=336)c.fillRect(x+14,0,2,h);
  });
  const seats=lit(0xffffff,grandstand),concrete=lit(0xc1c6cc),trim=lit(0x21354c);
  function tier(a,b,y,z,dy,dz,mat,repeat){
    strip('Main grandstand',a,b,280,(s,j)=>outside(s,z+j*dz,y+j*dy),mat,repeat);
  }
  for(let row=0;row<5;row++){
    const l=505-row*38,z=9+row*14,y=1.5+row*9;
    tier(-l,l,y,z,7,12,seats,24-row*2);
    tier(-l,l,y+7,z+12,0,2,concrete,1);
    tier(-l,l,y+7,z+14,2,0,trim,1);
    tier(-l,l,y-.3,z,.55,0,concrete,1);
    tier(-l,l,y+.64,z,.12,0,trim,1);
    for(let k=-l;k<l;k+=6)mount(k,z,y+.32,.09,.72,.12,0xbac4ce);
  }
  const suites=paint(1024,128,(c,w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#142233');g.addColorStop(.7,'#698ba1');g.addColorStop(1,'#304966');
    c.fillStyle=g;c.fillRect(0,0,w,h);
    for(let i=0;i<w;i+=32){c.fillStyle='#1e2732';c.fillRect(i,0,3,h)}
    c.fillStyle='#c7d3de';c.fillRect(0,64,w,4);
  });
  tier(-340,340,44.5,79,7,0,lit(0xffffff,suites),14);
  tier(-340,340,51.5,70,0,14,concrete,1);
  function banner(text,bg,fg){
    return paint(1024,96,(c,w,h)=>{
      c.fillStyle=bg;c.fillRect(0,0,w,h);
      c.fillStyle=fg;c.textAlign='center';c.font='900 italic 70px Arial';c.fillText(text,w/2,73,w-22);
    });
  }
  tier(-70,70,52,78,9,0,lit(0xffffff,suites),3);
  const title=banner('WORLD CENTER OF RACING','#e9eced','#132137');
  title.repeat.x=-1;
  tier(-70,70,61,78,6,0,flat(0xffffff,title),1);
  for(let i=0;i<136;i++){
    const s=LAP*i/136,grand=Math.min(s,LAP-s)<510;
    const offset=grand?83:7,h=grand?65:24;
    mount(s,offset,h/2,.28,h,.28,0x889099);
    mount(s,offset,h,4.8,2,.52,0x303c4f);
    for(let k=0;k<3;k++)mount(s,offset-.34,h-.6+k*.61,4.6,.46,.24,0xf4f9ff,lights);
  }
  const lamps=[];
  mount(0,1,5,.35,10,.34,0x293244);
  mount(0,-2.8,9.1,.6,1.35,8,0x11161c);
  const lampGeo=new T.SphereGeometry(.42,12,8);
  for(let i=0;i<5;i++){
    const p=outside(0,-5.6+1.38*i,9.1),o=mesh(group,lampGeo,flat(0x370000),'Start lamp');
    o.position.set(-.32,p.y,p.z);lamps.push(o);
  }
  // Access pavement blends into the apron. The service lane, fast lane,
  // painted boxes and overhead boards use the same station coordinates as cars.
  const pitMap=paint(512,512,(c,w,h)=>{
    noise(c,w,h,'#848789');
    for(let i=0;i<25;i++){c.fillStyle='#1e252907';c.fillRect(0,rand()*h,w,25)}
    c.fillStyle='#f7f6e9';
    c.fillRect(0,4,w,5);c.fillRect(0,h-5,w,5);
    c.fillRect(0,180,166,4);c.fillRect(0,343,w,4);
    c.fillRect(0,343,5,166);c.fillRect(0,506,w,5);
    c.fillStyle='#363a4040';for(const y of [374,439])c.fillRect(66,y,304,21);
    c.fillStyle='#ffdd57';c.fillRect(55,350,6,146);
  });
  const pitMat=lit(0xffffff,pitMap);asphalt(pitMat);
  const centre=PIT_TRAVEL/2;
  const pitRoad=strip('Pit stalls',centre-PIT_LENGTH/2,centre+PIT_LENGTH/2,120,
    (s,j)=>pitSurface(s,(j-.5)*PIT_WIDTH),pitMat,STALLS,pit);
  pitRoad.receiveShadow=true;
  const entryMat=lit(0x777b80);asphalt(entryMat);
  entryMat.polygonOffset=true;entryMat.polygonOffsetFactor=-1;entryMat.polygonOffsetUnits=-2;
  for(const sign of [-1,1]){
    const start=sign<0?0:PIT_TRAVEL;
    const end=centre+sign*PIT_LENGTH/2;
    const at=(m,side)=>{
      const t=Math.abs(m-start),width=3.1+(PIT_WIDTH/2-3.1)*Math.min(1,Math.max(0,(t-85)/105));
      const p=pitSurface(m,side*width);
      p.y+=.024*Math.min(1,Math.abs(m-end)/4);
      return p;
    };
    strip('Pit access',start,end,265,(s,j)=>at(s,2*j-1),entryMat,1,pit);
    for(const side of [-1,1]){
      strip('Pit boundary',start,end,265,(s,j)=>{const p=at(s,side*(.965+j*.025));p.y+=.025;return p},flat(0xffffff),1,pit);
    }
    for(let m=125;m<225;m+=12){
      const p=at(start-sign*m,.98);
      box(p.x,.55,p.z,.25,.83,.25,0xf47728,0,pit);
    }
  }
  const pitBox=(x,y,z,w,h,d,color)=>box(x,y,PIT_Z+z,w,h,d,color,0,pit);
  pitBox(0,.7,-9.58,PIT_LENGTH,1.14,.65,0xe0e3e7);
  pitBox(0,.72,9.4,PIT_LENGTH-20,1.15,.55,0xe0e3e7);
  const numbers=paint(4096,128,(c,w,h)=>{
    const bw=w/STALLS;
    for(let i=0;i<STALLS;i++){
      const num=stallNumbers[i];
      c.fillStyle=i===21?'#f6212c':palette[i%palette.length];c.fillRect(i*bw,0,bw,h);
      c.fillStyle='#ffffff';c.font='italic 1000 78px Arial';c.textAlign='center';c.lineWidth=9;c.strokeStyle='#131521';
      c.strokeText(num,(i+.5)*bw,94,bw-8);c.fillText(num,(i+.5)*bw,94,bw-8);
    }
  });
  const board=flat(0xffffff,numbers);
  const panels=[],tex=[],tri=[];
  for(let i=0;i<STALLS;i++){
    const x=(i-21)*stallPitch,color=i===21?'#e5372c':palette[i%palette.length];
    pitBox(x,2.15,-13,10.6,4.1,5.8,0x202c39);
    pitBox(x,4.35,-13,11,.36,6.4,color);
    pitBox(x,3.05,-10.02,9.6,1.58,.15,0x547082);
    pitBox(x,1.15,-10.02,9.6,.67,.14,color);
    for(const side of [-1,1]){
      pitBox(x+side*4.8,2.3,-9.9,.18,4.6,.18,0xd5dee3);
      pitBox(x+side*4,1.02,-8.98,1.8,1.55,.63,color);
      for(let j=0;j<3;j++)pitBox(x+side*3.5,.39+j*.31,-10.6,1.05,.29,1.05,0x151a20);
    }
    // Pit consoles, cabinets, radios and coloured helmeted crew behind the wall.
    pitBox(x,1.55,-9.82,7.2,.13,.55,0xc0c7ca);
    for(let j=-1;j<=1;j++){
      pitBox(x+j*2,1.99,-9.81,1.1,.7,.09,0x0f171e);
      pitBox(x+j*2,2,-9.75,.92,.5,.04,0x406286);
      for(let k=0;k<3;k++)pitBox(x+j*2,1.88+k*.11,-9.72,.7-rand()*.4,.04,.02,k===2?color:0xd3eaf2);
    }
    for(const side of [-1,1]){
      const a=x+side*(2.75+rand()*.4);
      pitBox(a,1.72,-9.38,.53,.84,.4,color);
      pitBox(a,2.33,-9.36,.38,.4,.42,color);
      pitBox(a,2.35,-9.14,.36,.17,.055,0x112135);
      for(const arm of [-1,1])pitBox(a+arm*.3,1.73,-9.15,.15,.21,.55,color);
      for(let k=0;k<4;k++)pitBox(x+side*4,1.48-.26*k,-8.65,1.35,.045,.04,0xd9dce0);
    }
    pitBox(x-2,3.15,-9.6,.14,6.3,.14,0x1c2b36);
    pitBox(x-2,6.26,-7.6,.17,.16,4.3,color);
    const k=panels.length/3;
    for(let j=0;j<4;j++){
      const u=j%2,v=j>>1;
      panels.push(x-2,5.43+v*1.66,PIT_Z-6.25+u*1.65);
      tex.push((i+.04+u*.92)/STALLS,v);
    }
    tri.push(k,k+1,k+2,k+2,k+1,k+3);
    // Covered team rigs, pit boxes and utility carts stay behind the wall.
    pitBox(x,2.05,-30,3.8,3.9,19,color);
    pitBox(x,4.1,-30,3.9,.22,19.1,0xf4f5f6);
    pitBox(x,1.7,-41,3.55,3.3,3.45,0xe5ebf1);
    pitBox(x,2.32,-42.8,3.1,1,.12,0x34455c);
    if(i%4===1){
      pitBox(x,5.9,-17,.14,11.8,.14,0xc1c9d4);
      pitBox(x+1.35,11,-17,2.7,1.47,.06,color);
    }
  }
  const signs=new T.BufferGeometry();
  signs.setAttribute('position',new T.Float32BufferAttribute(panels,3));
  signs.setAttribute('uv',new T.Float32BufferAttribute(tex,2));signs.setIndex(tri);
  mesh(pit,signs,board,'Team pit boards');
  // Infield roads, garages and the lake occupy the interior of the oval.
  function serviceRoad(points,width,closed=false){
    const path=new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(-x,.08,z)),closed);
    strip('Infield road',0,1,180,(u,j)=>{
      const p=path.getPointAt(u),f=path.getTangentAt(u),o=(j-.5)*width;
      return {x:p.x-f.z*o,y:p.y,z:p.z+f.x*o};
    },lit(0x60676b));
  }
  serviceRoad([[-439,285],[-516,228],[-638,143],[-628,30],[-529,98],[-419,120],[-360,38],[-460,-18],[-546,-101],[-618,-63],[-688,0],[-673,-147],[-564,-234],[-425,-270],[220,-272],[518,-260],[638,-195],[714,-70],[647,121],[458,272]],13);
  serviceRoad([[-298,234],[-319,66],[-262,12],[318,16],[548,71],[404,177],[311,229],[0,229]],10,true);
  for(const x of [-321,-108,108,321]){
    serviceRoad([[x,14],[x,82],[x,190],[x,229]],7);
  }
  for(const z of [50,90,130,170,210])serviceRoad([[-321,z],[-108,z],[108,z],[321,z]],8);
  serviceRoad([[-502,-256],[-468,-178],[-446,-48],[-321,-4],[-320,28]],10);
  serviceRoad([[323,11],[432,-12],[463,-115],[482,-266]],10);
  const shape=new T.Shape();
  shape.moveTo(-390,-63);shape.lineTo(377,-63);shape.quadraticCurveTo(421,-63,421,-110);
  shape.lineTo(414,-193);shape.quadraticCurveTo(414,-230,370,-230);
  shape.lineTo(-375,-230);shape.quadraticCurveTo(-421,-230,-421,-181);
  shape.lineTo(-421,-100);shape.quadraticCurveTo(-421,-63,-390,-63);
  const water=mesh(group,new T.ShapeGeometry(shape),new T.MeshStandardMaterial({
    color:0x31708c,roughness:.24,metalness:.22,side:T.DoubleSide
  }),'Lake Lloyd');
  water.rotation.x=Math.PI/2;water.position.y=.07;
  for(const x of [-216,0,216]){
    for(let r=0;r<4;r++){
      const z=70+40*r;
      box(x,3.1,z,155,6,20,0xd2d7da);
      box(x,6.2,z,158,.45,23,r%2?0xd5d9d6:0x6d99aa);
      for(let b=-7;b<=7;b++)box(x+b*10,2.35,z+10,8.5,4.65,.35,0x384b5d);
    }
  }
  for(let j=0;j<5;j++)for(let i=0;i<51;i++){
    const x=-380+i*15,z=-46+8*j;
    box(x,1.45,z,10,2.8,4,rand()>.18?0xf2eee8:pick());
    box(x,2,z+2.02,7,.85,.08,0x253441);
    box(x,3.05,z,2.4,.42,2,0xacb4b7);
  }
  const leaves=new T.ConeGeometry(1,1,7),trees=new T.InstancedMesh(leaves,lit(0xffffff),1150);
  for(let i=0;i<trees.count;i++){
    const s=rand()*LAP,off=115+rand()*150,p=outside(s,off,0),h=7+rand()*15;
    temp.position.set(p.x,h*.38,p.z);temp.rotation.set(0,rand(),0);temp.scale.set(5+rand()*6,h,6+rand()*6);
    temp.updateMatrix();trees.setMatrixAt(i,temp.matrix);trees.setColorAt(i,new T.Color().setHSL(.23+rand()*.12,.36,.17+rand()*.11));
  }
  group.add(trees);
  // Low trees on the infield between the service roads and outside the garage lots.
  const palms=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),lit(0xffffff),144);
  for(let i=0;i<palms.count;i++){
    const x=(i%2?-1:1)*(344+rand()*30),z=44+Math.floor(i/2)*2.45,h=3+rand()*4;
    box(x,h/2,z,.36,h,.36,0x63503a);
    temp.position.set(x,h,z);temp.rotation.set(.1,rand()*6,0);temp.scale.set(2+rand()*2,1.5,2+rand()*2);
    temp.updateMatrix();palms.setMatrixAt(i,temp.matrix);palms.setColorAt(i,new T.Color().setHSL(.23+rand()*.1,.42,.18+rand()*.14));
  }
  group.add(palms);
  // The infield pylon and turf lettering make the frontstretch identifiable from above.
  box(-120,20,328,4.5,40,4,0x202b36);
  box(-120,41,328,8.5,4.6,7.5,0x1e609d);
  for(let j=0;j<16;j++)box(-120,10+j*1.7,330.1,3.1,.37,.2,j%3?0xe5e8e3:0xfcd145);
  const turf=mesh(group,new T.PlaneGeometry(163,27),flat(0xffffff,banner('DAYTONA','#28611e','#fffdf4')),'Tri-oval turf');
  turf.rotation.x=-Math.PI/2;turf.position.set(0,.07,353);
  const halo=paint(128,128,c=>{
    const g=c.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'#fffdf0');g.addColorStop(.19,'#cfedff77');g.addColorStop(1,'#acd8ff00');
    c.fillStyle=g;c.fillRect(0,0,128,128);
  });
  const lampsXYZ=[];
  for(let i=0;i<136;i++){
    const s=LAP*i/136,grand=Math.min(s,LAP-s)<510,p=outside(s,grand?82:6,grand?65:24);
    lampsXYZ.push(p.x,p.y,p.z);
  }
  const glowGeometry=new T.BufferGeometry();glowGeometry.setAttribute('position',new T.Float32BufferAttribute(lampsXYZ,3));
  const glow=new T.Points(glowGeometry,new T.PointsMaterial({map:halo,size:23,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
  lights.add(glow);
  flush();
  function lighting(night){
    glow.visible=night;
    roadMaterial.emissiveMap=asphaltMap;roadMaterial.emissive.setHex(night?0x838ba4:0);
    seats.emissiveMap=grandstand;seats.emissive.setHex(night?0x696575:0);
    pitMat.emissiveMap=pitMap;pitMat.emissive.setHex(night?0x73717b:0);
  }
  lighting(false);
  return {group,pit,lamps,roadMaterial,lighting};
}
