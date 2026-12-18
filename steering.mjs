// Drag the rim around its centre, or slide the centre horizontally.
// Only the owning pointer can turn or release the wheel.
export function mountWheel(element,canDrive){
  const dial=element.querySelector('svg'),limit=Math.PI*.72;
  let owner=null,angle=0,cx,cy,radius,previous,origin,slide;
  function show(value){
    angle=Math.max(-limit,Math.min(limit,value));
    dial.style.transform='rotate('+angle+'rad)';
    element.setAttribute('aria-valuenow',String(Math.round(angle/limit*100)));
  }
  function clear(){
    const previousOwner=owner;
    owner=null;
    if(previousOwner!==null&&element.hasPointerCapture(previousOwner))element.releasePointerCapture(previousOwner);
    element.classList.remove('turning');
    show(0);
  }
  const direction=e=>Math.atan2(e.clientY-cy,e.clientX-cx);
  element.addEventListener('pointerdown',e=>{
    if(owner!==null||element.hidden||!canDrive()||e.button!==0)return;
    e.preventDefault();
    const rect=element.getBoundingClientRect();
    radius=rect.width/2;cx=rect.left+radius;cy=rect.top+rect.height/2;
    owner=e.pointerId;origin=e.clientX;previous=direction(e);
    slide=Math.hypot(e.clientX-cx,e.clientY-cy)<radius*.5;
    element.classList.add('turning');
    try{element.setPointerCapture(owner)}catch{}
  });
  element.addEventListener('pointermove',e=>{
    if(owner!==e.pointerId)return;
    if(!canDrive()){clear();return}
    if(slide){show((e.clientX-origin)/radius*limit);return}
    const a=direction(e),change=a-previous;previous=a;
    show(angle+Math.atan2(Math.sin(change),Math.cos(change)));
  });
  const release=e=>{if(e.pointerId===owner)clear()};
  for(const event of ['pointercancel','pointerup','lostpointercapture'])element.addEventListener(event,release);
  window.addEventListener('pointerup',release);
  window.addEventListener('pointercancel',release);
  return {clear,read:()=>owner===null?0:-angle/limit};
}
