import {branches} from './branches.mjs';
import * as T from '../vendor/three.module.js';
import {sample,length,edge} from './route.mjs';
const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b);
const mix=T.MathUtils.lerp;
const windowAt=(s,a,b,w)=>smooth(a,a+w,s)*(1-smooth(b-w,b,s));
function noise(x,z){
 const hash=(i,j)=>{let h=Math.imul(i,374761393)+Math.imul(j,668265263);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296};
 const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j);
 return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);
}
export function terrain(scene){
 // Rasterise signed distance near the road once; keep terrain below the deck.
 const N=800,cell=12,index=new Int32Array(N*N),dist=new Float32Array(N*N).fill(Infinity);
 const refs=[];
 for(let s=0;s<length;s+=10){
  const p=sample(s),x=p.x/cell+N/2,z=p.z/cell+N/2;
  const grade=(sample(s+5).y-sample(s-5).y)/10;
  refs.push({...p,slopeX:grade*p.dx,slopeZ:grade*p.dz});
  for(let j=Math.floor(z)-17;j<=z+17;j++)for(let i=Math.floor(x)-17;i<=x+17;i++){
   const k=j*N+i,d=(i-x)**2+(j-z)**2;
   if(d<dist[k]){dist[k]=d;index[k]=s/10}
  }
 }
 const color=new T.Color(),rock=new T.Color('#887f68'),sand=new T.Color('#e1c896');
 const heights=new Float32Array(N*N);
 for(let k=0;k<N*N;k++){
  const x=(k%N-N/2)*cell,z=(Math.floor(k/N)-N/2)*cell;
  const n=noise(x/460,z/460),f=noise(x/110,z/110),r=noise(x/38,z/38);
  const coast=x+2750+240*Math.sin(z/480)+250*(f-.5);
  const bay=3200-z-1100*windowAt(x,500,2850,520);
  const shore=Math.min(coast,bay+180*(n-.5));
  let y=-14+smooth(-45,205,shore)*(22+20*f+7*r+
   (1-smooth(-2500,1700,z))*(320*smooth(.42,.84,n+.13*f)+50*f+16*r));
  if(coast < -280)y+=135*smooth(.7,.95,n+.08*f)+8*r;
  const d=Math.sqrt(dist[k])*cell;
  if(d<190){
   const p=refs[index[k]],s=index[k]*10;
   const side=(z-p.z)*p.dx-(x-p.x)*p.dz;
   const base=p.y+(x-p.x)*p.slopeX+(z-p.z)*p.slopeZ;
   const sea=windowAt(s,14800,21800,650)*smooth(0,25,-side);
   const dry=mix(base-.55,base-1+(f*26+r*7)*smooth(0,120,d),smooth(22,85,d));
   y=mix(mix(dry,y,smooth(65,189,d)),-12,sea*smooth(22,138,d)*(1-smooth(142,189,d)));
   // Follow a hillside with the inland ridge on the left and an open right shoulder.
   const pass=windowAt(s,11200,15700,750)*(1-smooth(112,189,d));
   const relief=side<0?(78+44*f+15*r):-(74+25*f+10*r);
   const slope=base-.55+relief*smooth(26,120,d);
   y=mix(y,Math.max(4,slope),pass);
   y=mix(y,-15,windowAt(s,23000,25000,125));
  }
  heights[k]=y;

 }
 // Grade the ground to the new pavement. Keep the highway bed intact.
 const nearest=new Float32Array(N*N).fill(Infinity);
 const graded=heights.slice();
 for(const road of branches)for(const p of road.points){
  const a=Math.round(p.x/cell+N/2),b=Math.round(p.z/cell+N/2);
  for(let j=b-9;j<=b+9;j++)for(let i=a-9;i<=a+9;i++){
   const k=j*N+i,x=(i-N/2)*cell-p.x,z=(j-N/2)*cell-p.z;
   const d=Math.hypot(x,z);
   if(d>=nearest[k]||Math.sqrt(dist[k])*cell<26)continue;
   nearest[k]=d;
   const y=p.y+p.grade*(x*p.dx+z*p.dz)-.55;
   graded[k]=mix(y,heights[k],smooth(p.width+18,p.width+88,d));
  }
 }
 heights.set(graded);
 for(let row=0;row<N-1;row+=50)for(let col=0;col<N-1;col+=50){
  const pos=[],colors=[],ix=[],w=Math.min(50,N-1-col)+1;
  for(let j=row;j<=Math.min(N-1,row+50);j++)for(let i=col;i<col+w;i++){
   const k=j*N+i,h=heights[k],x=(i-N/2)*cell,z=(j-N/2)*cell;
   const slope=Math.hypot(heights[k+1]-h,heights[k+N]-h)||0;
   color.set('#356637').multiplyScalar(.55+noise(i/3,j/3)*.85)
    .lerp(rock,smooth(8,25,slope)).lerp(sand,1-smooth(1,6,h));
   const v=pos.length/3;
   pos.push(x,h,z);colors.push(color.r,color.g,color.b);
   if(i>col&&j>row)ix.push(v-w-1,v-1,v,v-w-1,v,v-w);
  }
  mesh(scene,pos,ix,ground,null,colors);
 }
 // Match the diagonal used by each pair of terrain triangles.
 return (x,z)=>{
  const u=x/cell+N/2,v=z/cell+N/2,i=Math.floor(u),j=Math.floor(v);
  if(i<0||j<0||i>=N-1||j>=N-1)return -15;
  const k=j*N+i,a=u-i,b=v-j;
  return heights[k]*(1-Math.max(a,b))+heights[k+N+1]*Math.min(a,b)
    +heights[k+N]*Math.max(0,b-a)+heights[k+1]*Math.max(0,a-b);
 };
}
function mesh(scene,pos,ix,material,uv,colors){
 const g=new T.BufferGeometry();
 for(const [key,data,size] of [['position',pos,3],['uv',uv,2],['color',colors,3]])
  if(data)g.setAttribute(key,new T.Float32BufferAttribute(data,size));
 g.setIndex(ix);g.computeVertexNormals();g.computeBoundingSphere();
 const m=new T.Mesh(g,material);scene.add(m);return m;
}
const ground=new T.MeshLambertMaterial({vertexColors:true});
function roadPaint(local=false){
 const c=document.createElement('canvas');c.width=1024;c.height=512;
 const ctx=c.getContext('2d'),img=ctx.createImageData(1024,512);
 for(let j=0;j<512;j++)for(let i=0;i<1024;i++){
  const x=Math.abs(i/51.2-10),k=(j*1024+i)*4;
  const tire=Math.abs((x-1)%3.6-1.8);
  const b=79+(Math.random()-.5)*29+6*Math.sin(i*.31)+
   (x>8.35?12:0)-12*Math.exp(-((tire-.88)**2)/.06);
  img.data.set([b,b+2,b+5,255],k);
 }
 ctx.putImageData(img,0,0);
 if(!local)for(const sign of [-1,1]){
  ctx.fillStyle='#ffc943';ctx.fillRect(508+sign*51,0,8,512);
  ctx.fillStyle='#f4f4ef';ctx.fillRect(508+sign*420,0,8,512);
  ctx.fillRect(508+sign*236,0,8,162);
 }
 const map=new T.CanvasTexture(c);map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
 return new T.MeshLambertMaterial({map,side:T.DoubleSide});
}
export function build(scene){
 const land=terrain(scene),decks=[];
 const sea=new T.Mesh(new T.PlaneGeometry(30000,30000),new T.MeshPhongMaterial({color:0x167e88,specular:0x437878,shininess:18}));
 sea.rotation.x=-Math.PI/2;scene.add(sea);
 const paint=roadPaint(),concrete=new T.MeshLambertMaterial({color:0xbac0bd,side:T.DoubleSide});
 const footing=new T.MeshLambertMaterial({color:0x736f68,side:T.DoubleSide});
 const rail=new T.MeshLambertMaterial({color:0xb9c6ce,side:T.DoubleSide});
 const posts=new T.InstancedMesh(new T.BoxGeometry(.15,.84,.15),rail,900);
 const markers=new T.InstancedMesh(new T.BoxGeometry(.18,.12,.18),new T.MeshBasicMaterial({color:0xffbb22}),225);
 scene.add(posts,markers);
 let postIndex=0,markerIndex=0;
 const matrix=new T.Matrix4();
 const pier=new T.BoxGeometry(2,1,13);
 for(let start=0;start<length;start+=500){
  function strip(profile,mat){
   const pos=[],uv=[],ix=[],w=profile.length;
   for(let s=start;s<=start+500;s+=2){
    const p=sample(s);
    for(const [i,[o,h]] of profile.entries()){
     const v=pos.length/3;
     pos.push(p.x-p.dz*o,p.y+h,p.z+p.dx*o);uv.push(.5+o/20,s/10);
     if(i&&s>start)ix.push(v-w-1,v-w,v,v-w-1,v,v-1);
    }
   }
   return mesh(scene,pos,ix,mat,uv);
  }
  decks.push(strip([[-edge,0],[edge,0]],paint).geometry);
  strip([[-.8,0],[-.56,.67],[.56,.67],[.8,0]],concrete);
  strip([[-10,0],[-10,-1.6],[10,-1.6],[10,0]],footing);
  if(start>=11500&&start<16000){
   strip([[9.65,.48],[9.55,.57],[9.65,.66],[9.55,.75],[9.65,.84]],rail);
   for(let d=start;d<start+500;d+=5){
    const p=sample(d,9.76);
    matrix.makeTranslation(p.x,p.y+.42,p.z);
    posts.setMatrixAt(postIndex++,matrix);
    if(d%20===0){
     matrix.makeTranslation(p.x,p.y+.89,p.z);
     markers.setMatrixAt(markerIndex++,matrix);
    }
   }
  }
  if(start>=23000){
   for(const side of [-1,1])strip([[side*9.6,0],[side*9.6,.78],[side*10,.78],[side*10,0]],concrete);
   for(let s=start+25;s<start+500;s+=50){
    const p=sample(s),m=new T.Mesh(pier,concrete);
    m.position.set(p.x,(p.y-3)/2,p.z);m.scale.y=p.y+3;m.rotation.y=Math.atan2(-p.dz,p.dx);scene.add(m);
   }
  }
 }
 const sideDecks=[];
 const localPaint=roadPaint(true);
 const shoulder=new T.MeshLambertMaterial({color:0x66645c,side:T.DoubleSide});
 const white=new T.MeshBasicMaterial({color:0xfaf5df,side:T.DoubleSide});
 const yellow=new T.MeshBasicMaterial({color:0xf8c743,side:T.DoubleSide});
 for(const road of branches){
  const {id,points,size,start,end,dir}=road;
  const pos=[],uv=[],ix=[],sides=[],tri=[],lines=[],li=[],middle=[],mi=[];
  function pair(arr,indices,a,b){
   const v=arr.length/3;arr.push(...a,...b);
   if(v)indices.push(v-2,v-1,v+1,v-2,v+1,v);
  }
  for(const [i,p] of points.entries()){
   const d=i*2,remain=Math.min(d,size-d);
   function vertex(offset,lift=0){
    const t=smooth(0,16,remain);
    const x=p.x-p.dz*offset,z=p.z+p.dx*offset;
    if(t===1)return [x,p.y+lift,z];
    // Shear the end cross-section onto the highway shoulder.
    const atStart=d<size/2;
    const join=atStart?start:end;
    const m=sample(join,-dir*10);

    const sine=p.dz*m.dx-p.dx*m.dz;
    const along=T.MathUtils.clamp(-1/sine,-2,2)*offset;
    const q=sample(join+along,-dir*9.45);
    return [mix(q.x+x-m.x+p.dz*offset,x,t),mix(q.y+p.y-m.y,p.y,t)+lift,
     mix(q.z+z-m.z-p.dx*offset,z,t)];
   }
   const a=vertex(-p.width),b=vertex(p.width);
   pair(pos,ix,a,b);uv.push(.09,d/10,.91,d/10);
   for(const [j,v] of [a,b].entries()){
    sides.push(...v,v[0],v[1]-1.6,v[2]);
    const k=4*i+2*j;if(i)tri.push(k-4,k-3,k+1,k-4,k+1,k);
   }
   if(remain>=16){
    pair(lines,li,vertex(-p.width+.3,.025),vertex(-p.width+.45,.025));
    pair(middle,mi,vertex(-.07,.025),vertex(.07,.025));
   }
  }
  const deck=mesh(scene,pos,ix,localPaint,uv);
  sideDecks.push(deck.geometry);
  mesh(scene,sides,tri,shoulder);mesh(scene,lines,li,white);mesh(scene,middle,mi,yellow);
  const edgeLine=[],ei=[];
  for(const p of points.slice(8,-8)){
   const v=o=>[p.x-p.dz*o,p.y+.025,p.z+p.dx*o];
   pair(edgeLine,ei,v(p.width-.45),v(p.width-.3));
  }
  mesh(scene,edgeLine,ei,white);
  // Parking bays share the flat midpoint platform with the through lanes.
  const bays=[],bi=[];
  for(const side of [-1,1])for(let j=-10;j<=10;j++){
   const p=points[size/4],w=p.width;
   const point=(l,o)=>{
    const q=points[Math.round((size/2+l)/2)],r=l-Math.round(l/2)*2;
    return [q.x+q.dx*r-q.dz*o*side,q.y+.045,q.z+q.dz*r+q.dx*o*side];
   };
   const v=bays.length/3;
   for(const l of [j*3-.07,j*3+.07])for(const o of [w-6,w-1])bays.push(...point(l,o));
   bi.push(v,v+1,v+3,v,v+3,v+2);
  }
  mesh(scene,bays,bi,white);
 }
 return {land,decks,sideDecks};
}
