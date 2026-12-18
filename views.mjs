import * as T from 'three';

export function createViews(renderer, scene, camera, player, bezel) {
  const forward = new T.Vector3(), heading = new T.Vector3(), up = new T.Vector3();
  const aim = new T.Vector3(), worldUp = new T.Vector3(0,1,0);
  const rear = new T.PerspectiveCamera(29, 4.2, .08, 680);
  const texture = new T.WebGLRenderTarget(504,120);
  // Mirror horizontally in the display pass, leaving culling and world transforms intact.
  texture.texture.repeat.x = -1;
  texture.texture.offset.x = 1;
  const screen = new T.Scene(), ortho = new T.OrthographicCamera(-1,1,1,-1,0,2);
  const glass = new T.Mesh(new T.PlaneGeometry(2,2), new T.MeshBasicMaterial({
    map:texture.texture, depthTest:false, depthWrite:false
  }));
  glass.position.z = -1;
  screen.add(glass);
  const stats = {captures:0, rearDirection:[0,0,0]};
  let previous = '', nextCapture = 0;
  function follow(dt, mode, map) {
    const car=player.mesh, p=car.position, scale=car.scale.x;
    forward.set(0,0,1).applyQuaternion(car.quaternion).normalize();
    up.set(0,1,0).applyQuaternion(car.quaternion);
    const speed=T.MathUtils.clamp(Math.abs(player.speed)/96,0,1);
    const fixed=mode==='bumper'||mode==='hood';
    const snap=mode!==previous;
    previous=mode;
    // Smooth only orientation. Smoothing world coordinates makes the car
    // shrink at speed and causes a fly-in through the circuit on restart.
    heading.lerp(forward, snap||fixed ? 1 : 1-Math.exp(-12*dt)).normalize();
    let distance=13.6+speed*2.6, height=6.8+speed, lead=14, pitch=1.2, fov=62+speed*8;
    if (map==='seattle') {
      // Stay under overhead signs and the expressway on the starting grid.
      height=4.95;distance=12.8+speed;pitch=.95;
    }
    if (mode==='close') { distance=10.7; height=4.4; lead=13; pitch=1.3; fov=65; }
    if (mode==='hood') { distance=-1.05; height=2.83; lead=27; pitch=.85; fov=73; }
    if (mode==='bumper') { distance=-4.95; height=1.05; lead=36; pitch=1.44; fov=78; }
    camera.position.copy(p).addScaledVector(heading,-distance*scale).addScaledVector(up,height*scale);
    aim.copy(p).addScaledVector(forward,lead*scale).addScaledVector(up,pitch*scale);
    camera.up.copy(worldUp).lerp(up,fixed ? .8 : .3).normalize();
    camera.fov=T.MathUtils.lerp(camera.fov,fov,snap ? 1 : 1-Math.exp(-5*dt));
    camera.updateProjectionMatrix();
    camera.lookAt(aim);
  }
  function hide() { bezel.hidden=true; nextCapture=0; }
  function reset() { previous=''; hide(); camera.up.copy(worldUp); }
  function drawMirror(now,quality,frameMs,paused) {
    bezel.hidden=false;
    const car=player.mesh, scale=car.scale.x;
    if (!nextCapture || (!paused && now>=nextCapture)) {
      // Avoid doubling the cost of every frame on a GPU-bound device.
      const period=1000/({low:8,balanced:15,high:24}[quality]||15);
      nextCapture=now+Math.max(period,Math.min(500,frameMs*2.5));
      rear.far=(quality==='high'?420:quality==='low'?130:220)*scale;
      rear.updateProjectionMatrix();
      rear.position.copy(car.position).addScaledVector(up,2.65*scale).addScaledVector(forward,-3.7*scale);
      aim.copy(car.position).addScaledVector(forward,-33*scale).addScaledVector(up,1.3*scale);
      rear.up.copy(worldUp).lerp(up,.65).normalize();
      rear.lookAt(aim);
      rear.getWorldDirection(aim).toArray(stats.rearDirection);
      const visible=car.visible, shadows=renderer.shadowMap.autoUpdate;
      try {
        car.visible=false;
        renderer.shadowMap.autoUpdate=false;
        renderer.setRenderTarget(texture);
        renderer.render(scene,rear);
        stats.captures++;
        stats.calls=renderer.info.render.calls;stats.triangles=renderer.info.render.triangles;
      } finally {
        renderer.setRenderTarget(null);
        renderer.shadowMap.autoUpdate=shadows;
        car.visible=visible;
      }
    }
    const r=bezel.getBoundingClientRect(), clear=renderer.autoClear;
    renderer.autoClear=false;
    renderer.setViewport(r.left,innerHeight-r.bottom,r.width,r.height);
    renderer.render(screen,ortho);
    renderer.setViewport(0,0,innerWidth,innerHeight);
    renderer.autoClear=clear;
  }
  return {follow,drawMirror,reset,hide,forward,stats};
}
