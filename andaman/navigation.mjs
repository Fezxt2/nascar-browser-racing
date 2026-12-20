import {sample,wrap} from './route.mjs';
import {turns,branches,titles,repairs} from './branches.mjs';

export function direction(car){
 const p=sample(car.s);
 return (car.z-p.z)*p.dx-(car.x-p.x)*p.dz>0?-1:1;
}
// Both arcs of the ring are directed. Compare direct travel, a turn and a
// pair of turns, including the one-way flyover as an alternative crossover.
export function guide(s,dir,goal){
 const choices=[];
 const dist=(a,b,d)=>wrap((b-a)*d);
 const add=(u,via,d,total)=>choices.push({u,via,d,total:total+goal.size/2});
 if(dir===goal.dir){
  const d=dist(s,goal.start,dir);
  add(goal.start,'exit',d,d);
 }
 for(const u of [...turns,...(dir===1?[2500]:[])]){
  const first=dist(s,u,dir),before=first+(u===2500?520:20);
  const via=u===2500?'bridge':'turn';
  if(dir!==goal.dir)add(u,via,first,before+dist(u,goal.start,-dir));
  else for(const v of turns){
   const between=dist(u,v,-dir);
   if(between>0)add(u,via,first,before+between+20+dist(v,goal.start,dir));
  }
 }
 return choices.sort((a,b)=>a.total-b.total)[0];
}
export function instructions(car,id,works=false){
 const dir=direction(car),b=branches[car.road],goal=branches[id];
 const metres=d=>Math.round(d)+' ม.';
 if(b){
  if(goal===b&&car.d<b.size/2+45)return titles[id]+' · '+metres(Math.abs(b.size/2-car.d));
  return 'ทางออก · '+metres(b.size-car.d);
 }
 if(works)for(const r of repairs){
  const d=(r.s-car.s)*dir;
  if(dir!==r.dir||d>300||d< -210)continue;
  if(d< -150)return 'พ้นเขตซ่อม · กลับเข้าซ้าย';
  return 'ซ่อมทาง · เบี่ยงขวา'+(d>0?' · '+metres(d):'');
 }
 if(goal){
  const route=guide(car.s,dir,goal);
  const message=route.via==='bridge'?'ขึ้นสะพานกลับรถ':route.via==='turn'?'กลับรถ':'เลี้ยวซ้าย '+titles[id];
  return message+' · '+metres(route.d);
 }
 const nearby=turns.find(u=>Math.abs(u-car.s)<32);
 if(nearby)return nearby===5100?'วงเวียน · วนตามเข็มนาฬิกา':'ช่องกลับรถ · ขับช้า ๆ';
 const upcoming=branches.filter(b=>b.dir===dir).map(b=>({d:wrap((b.start-car.s)*dir),label:'เลี้ยวซ้าย · '+titles[b.id]}));
 for(const u of turns)upcoming.push({d:wrap((u-car.s)*dir),label:'ชิดขวา · จุดกลับรถ'});
 const next=upcoming.sort((a,b)=>a.d-b.d||Number(b.label.startsWith('ชิด'))-Number(a.label.startsWith('ชิด')))[0];
 if(next.d>300)return '';
 return upcoming.filter(v=>Math.abs(v.d-next.d)<.01).map(v=>v.label).join(' / ')+' · '+metres(next.d);
}
