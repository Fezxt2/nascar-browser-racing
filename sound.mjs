import {GEAR_RATIOS, engineRpm, clamp} from './game-core.mjs';

// Half-crank frequency is the fundamental of a four-stroke engine. The
// eighth harmonic carries the eight firing pulses in two revolutions.
export function createSound(ctx, count) {
  const bus = ctx.createGain(), limiter = ctx.createDynamicsCompressor();
  bus.gain.value = 0;
  limiter.threshold.value = -10;
  limiter.ratio.value = 5;
  bus.connect(limiter).connect(ctx.destination);
  const set = (param, target, tau=.04) => param.setTargetAtTime(target, ctx.currentTime, tau);
  const exhaust = ctx.createPeriodicWave(new Float32Array(33), Float32Array.from(
    [0,.04,.31,.09,.62,.19,.24,.12,1,.1,.12,.08,.3,.05,.08,.06,.46,.04,.06,0,.14,0,0,0,.26,0,0,0,.08,0,0,0,.12]));
  function motor(index) {
    const source = ctx.createOscillator(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.setPeriodicWave(exhaust);
    source.detune.value = index ? (index % 2 ? -5 : 5) * index : 0;
    filter.Q.value = .9;
    gain.gain.value = 0;
    source.connect(filter).connect(gain);
    const stereo = index && ctx.createStereoPanner?.();
    if (stereo) gain.connect(stereo).connect(bus);
    else gain.connect(bus);
    source.start();
    return (rpm, load, level, pan=0) => {
      set(source.frequency, rpm / 120);
      set(filter.frequency, 190 + rpm * (.12 + load * .22), .07);
      set(gain.gain, level, .05);
      if (stereo) set(stereo.pan, pan);
    };
  }
  const drive = motor(0), opponents = Array.from({length:count}, (_,i) => motor(i+1));
  const intake = ctx.createOscillator(), growl = ctx.createGain();
  intake.type = 'triangle'; growl.gain.value = 0;
  intake.connect(growl).connect(bus); intake.start();
  const noise = ctx.createBufferSource(), rain = ctx.createBiquadFilter(), hiss = ctx.createGain();
  noise.buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noise.buffer.getChannelData(0);
  for (let i=0; i<data.length; i++) data[i] = Math.random()*2-1;
  noise.loop = true; hiss.gain.value = 0;
  noise.connect(rain).connect(hiss).connect(bus); noise.start();

  const stats = {active:false, rivals:0, rpm:0};
  function mute() { set(bus.gain, 0, .015); stats.active=false; stats.rivals=0; }
  function update({player, rivals, rpm, throttle, wet, volume, traffic, forward}) {
    stats.active=true; stats.rivals=0; stats.rpm=rpm;
    set(bus.gain, volume);
    const load = throttle ? 1 : .25;
    drive(rpm, load, .16 + .14*load);
    set(intake.frequency, rpm / 30.2);
    set(growl.gain, .025 + load * rpm / 88000);
    set(rain.frequency, 550+wet*1450+player.speed*5);
    set(hiss.gain, wet*.085 + Math.abs(player.speed)*.00045);
    const p = player.mesh.position, scale=player.mesh.scale.x;
    rivals.forEach((r,i) => {
      const q=r.mesh.position, dx=q.x-p.x, dz=q.z-p.z;
      const distance = p.distanceTo(q) / scale;
      if (!r.mesh.visible || distance > 145 || !traffic) { opponents[i](900,0,0); return; }
      const pan = clamp((dz*forward.x-dx*forward.z)/Math.max(4*scale,distance*scale*.8),-1,1);
      const relative = (r.speed-player.speed)*(dx*forward.x+dz*forward.z)/Math.max(1,scale*distance);
      const doppler = 343 / (343+clamp(relative,-70,70));
      const gear = GEAR_RATIOS.findIndex(ratio => ratio*92 > Math.abs(r.speed));
      const revs = engineRpm(r.speed,98*(GEAR_RATIOS[gear]||1),true);
      const level = traffic * .16 * (1-distance/145) / (1+(distance/26)**2);
      opponents[i](revs*doppler,.72,level,pan);
      stats.rivals++;
    });
  }
  return {bus, stats, update, mute};
}
