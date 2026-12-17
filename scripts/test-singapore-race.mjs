import '../test-game-core.mjs';
import '../test-vendor.mjs';
import '../test-redbull.mjs';
import assert from 'node:assert/strict';
import {createSingaporeTrack} from '../singapore-track.mjs';
import {createSingaporeRace} from '../singapore-race.mjs';

const track = createSingaporeTrack();
const close = (actual, expected, epsilon, message) => assert.ok(Math.abs(actual - expected) <= epsilon, `${message}: ${actual} vs ${expected}`);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const reports = [];
function check(name, run) {
  const result = run();
  reports.push({test: name, result: result ?? 'passed'});
}
function finiteCar(car) {
  for (const key of ['x', 'y', 'z', 'yaw', 'speed', 'vx', 'vz', 'routeProgress', 'lane', 'lap', 'fuel', 'tireWear', 'damage', 'pitProgress', 'serviceRemaining']) {
    assert.ok(Number.isFinite(car[key]), `car ${car.index} has non-finite ${key}`);
  }
  assert.ok(car.fuel >= 0 && car.fuel <= 100 && car.tireWear >= 0 && car.tireWear <= 100 && car.damage >= 0 && car.damage <= 100);
}
function boxesOverlap(a, b) {
  const ax = [Math.sin(a.yaw), Math.cos(a.yaw)], az = [Math.cos(a.yaw), -Math.sin(a.yaw)];
  const bx = [Math.sin(b.yaw), Math.cos(b.yaw)], bz = [Math.cos(b.yaw), -Math.sin(b.yaw)];
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1];
  const delta = [b.x - a.x, b.z - a.z];
  for (const axis of [ax, az, bx, bz]) {
    const extentA = 4.05 * Math.abs(dot(axis, ax)) + 2.25 * Math.abs(dot(axis, az));
    const extentB = 4.05 * Math.abs(dot(axis, bx)) + 2.25 * Math.abs(dot(axis, bz));
    if (Math.abs(dot(delta, axis)) >= extentA + extentB) return false;
  }
  return true;
}

check('Closed circuit, uniform distance, clear geometry and local projection', () => {
  assert.equal(track.n, track.points.length);
  assert.equal(track.turns.length, 19);
  assert.ok(track.length > 3500 && track.length < 4500);
  close(distance(track.sample(0), track.sample(1)), 0, 1e-9, 'closed start line');
  const before = track.sample(-1e-6), after = track.sample(1e-6);
  assert.ok(before.dx * after.dx + before.dz * after.dz > .99999, 'continuous heading at seam');
  const lengths = track.points.map((point, index) => Math.hypot(...point.map((v, k) => v - track.points[(index + 1) % track.n][k])));
  assert.ok(Math.max(...lengths) / Math.min(...lengths) < 1.005, 'samples use uniform distance');
  for (const progress of [-.01, 0, .038, .182, .55, .94, .9999, 1.002, 3.75]) {
    for (const lane of [-8, 0, 8]) {
      const pose = track.sample(progress, lane), projected = track.project(pose.x, pose.z, progress);
      close(projected.progress, progress, .00005, 'unwrapped projected progress');
      close(projected.lane, lane, .03, 'projected lane');
      close(projected.distance, Math.abs(lane), .03, 'distance from road center');
      close(Math.hypot(pose.dx, pose.dz), 1, 1e-10, 'unit tangent');
    }
  }
  const orientation = (a, b, c) => (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
  const coarse = track.points.filter((_, index) => index % 4 === 0);
  for (let i = 0; i < coarse.length; i++) {
    const a = coarse[i], b = coarse[(i + 1) % coarse.length];
    for (let j = i + 2; j < coarse.length; j++) {
      if (i === 0 && j === coarse.length - 1) continue;
      const c = coarse[j], d = coarse[(j + 1) % coarse.length];
      assert.ok(!(orientation(a, b, c) * orientation(a, b, d) < 0 && orientation(c, d, a) * orientation(c, d, b) < 0), `road crosses itself at ${i}/${j}`);
    }
  }
  close(distance(track.pit.sample(0), track.sample(track.pit.entry)), 0, 1e-8, 'pit entry joins road');
  close(distance(track.pit.sample(1), track.sample(track.pit.exit)), 0, 1e-8, 'pit exit joins road');
  let last = -Infinity;
  for (let i = 0; i <= 320; i++) {
    const pose = track.pit.sample(i / 320);
    assert.ok(pose.routeProgress > last, 'pit progresses in one direction');
    last = pose.routeProgress;
  }
  return {lengthMetres: +track.length.toFixed(2), pitMetres: +track.pit.length.toFixed(2), turns: track.turns.length};
});

check('Seven bots escape stationary traffic, race five laps, and all complete service', () => {
  const race = createSingaporeRace(track, {difficulty: 'medium', wetness: .72, carCount: 8});
  const phases = race.cars.map(() => new Set()), overtook = new Set();
  let minSeparation = Infinity, frames = 0;
  for (; frames < 20000; frames++) {
    race.step(.05, {}); // A stopped human remains a real obstacle throughout.
    for (const car of race.cars) {
      finiteCar(car);
      phases[car.index].add(car.pitPhase);
      if (car.index > 0 && car.routeProgress > .05) overtook.add(car.index);
      if (car.pitMode) assert.ok(car.speed <= track.pit.speedLimit + 1e-7, 'pit limiter');
      else assert.ok(Math.abs(car.lane) < track.roadHalfWidth - 2.25, 'car stays within walls');
    }
    for (let a = 1; a < race.cars.length; a++) for (let b = a + 1; b < race.cars.length; b++) {
      const first = race.cars[a], second = race.cars[b];
      assert.ok(!boxesOverlap(first, second), `opponents ${a}/${b} overlap at ${race.time.toFixed(2)}s`);
      if (first.pitMode || second.pitMode) continue;
      minSeparation = Math.min(minSeparation, Math.max(Math.abs(track.gap(first.routeProgress, second.routeProgress)) / 9, Math.abs(first.lane - second.lane) / 4.7));
    }
    if (race.cars.slice(1).every(car => car.lap >= 5 && car.pitStops >= 1 && !car.pitMode)) break;
  }
  assert.ok(frames < 20000, 'all bots finish five laps without a stationary-traffic deadlock');
  assert.equal(overtook.size, 7, 'all bots passed the stationary player');
  assert.ok(minSeparation >= 1, `full-car traffic clearance: ${minSeparation}`);
  for (const car of race.cars.slice(1)) {
    assert.ok(car.pitStops >= 1);
    assert.deepEqual([...phases[car.index]].filter(Boolean).sort(), ['in', 'out', 'repair']);
    assert.equal(car.lap, Math.floor(car.routeProgress), 'pit credited exactly the crossed lap seams');
  }
  return {seconds: +race.time.toFixed(2), laps: race.cars.slice(1).map(car => car.lap), pitStops: race.cars.slice(1).map(car => car.pitStops), minimumClearanceRatio: +minSeparation.toFixed(3)};
});

check('Player pit request, limiter, repair, automatic exit and single seam lap', () => {
  const race = createSingaporeRace(track, {difficulty: 'hard', wetness: .72, carCount: 1});
  assert.ok(race.placeCar(0, track.pit.entry - 20 / track.length, 0));
  const car = race.cars[0], initialLap = car.lap, phases = [];
  Object.assign(car, {fuel: 35, tireWear: 40, damage: 35});
  assert.ok(race.requestPit(0));
  assert.equal(car.pitRequested, true);
  let previous = null, oldRemaining = Infinity;
  for (let step = 0; step < 4000; step++) {
    race.step(.02, {throttle: true, steer: 0, cap: 45, accel: 30});
    finiteCar(car);
    if (car.pitPhase !== previous) { phases.push(car.pitPhase); previous = car.pitPhase; }
    if (car.pitMode) assert.ok(car.speed <= track.pit.speedLimit + 1e-6);
    if (car.pitPhase === 'repair') {
      close(car.speed, 0, 1e-8, 'stationary during service');
      close(distance(car, track.pit.sample(track.pit.stopProgress)), 0, .001, 'service in the marked player pit box');
      assert.ok(car.serviceRemaining <= oldRemaining, 'service countdown decreases');
      oldRemaining = car.serviceRemaining;
    }
    if (car.pitStops === 1 && !car.pitMode) break;
  }
  assert.deepEqual(phases, ['in', 'repair', 'out', null]);
  assert.equal(car.lap, initialLap + 1);
  assert.equal(car.pitStops, 1);
  assert.equal(car.pitRequested, false);
  assert.equal(car.serviceRemaining, 0);
  close(car.fuel, 100, 1e-7, 'refuel'); close(car.tireWear, 100, 1e-7, 'new tires'); close(car.damage, 0, 1e-7, 'repaired body');
  close(car.routeProgress, 1 + track.pit.exit, 1e-8, 'correct exit progress');
  close(car.speed, track.pit.speedLimit, 1e-6, 'momentum retained at merge');
  assert.ok(distance(car, track.sample(car.routeProgress)) < .001, 'seamless merge');
  return {seconds: +race.time.toFixed(2), phases, creditedLaps: car.lap - initialLap};
});

check('Pit merge waits for occupied exit and releases when traffic clears', () => {
  const race = createSingaporeRace(track, {difficulty: 'medium', carCount: 2});
  race.placeCar(0, 1 + track.pit.exit);
  race.placeCar(1, track.pit.entry - 10 / track.length);
  race.requestPit(1);
  const bot = race.cars[1];
  for (let i = 0; i < 2500; i++) race.step(.02, {});
  assert.equal(bot.pitPhase, 'out');
  assert.ok(bot.pitProgress >= .80 && bot.pitProgress <= .841);
  assert.ok(bot.speed < .05, 'wait before merging into occupied exit');
  const waitingProgress = bot.pitProgress;
  for (let i = 0; i < 500 && bot.pitMode; i++) race.step(.02, {throttle: true, cap: 45, accel: 30});
  assert.equal(bot.pitMode, false, 'traffic clearance releases exit hold');
  assert.equal(bot.pitStops, 1);
  return {waitProgress: +waitingProgress.toFixed(3), safelyMerged: true};
});

check('Wet conditions lengthen braking and reduce available corner grip', () => {
  function brakingDistance(wetness) {
    const race = createSingaporeRace(track, {carCount: 1, wetness});
    race.placeCar(0, .02);
    const car = race.cars[0], pose = track.sample(.02);
    Object.assign(car, {speed: 35, vx: pose.dx * 35, vz: pose.dz * 35});
    let travelled = 0;
    for (let i = 0; i < 300; i++) {
      const {x, z} = car;
      race.step(.02, {brake: true, cap: 60});
      travelled += Math.hypot(car.x - x, car.z - z);
      if (car.speed < .05) return travelled;
    }
    assert.fail('brakes must stop the car');
  }
  function turn(wetness) {
    const race = createSingaporeRace(track, {carCount: 1, wetness});
    race.placeCar(0, .02);
    const car = race.cars[0], initialYaw = car.yaw;
    Object.assign(car, {speed: 40, vx: 0, vz: -40});
    for (let i = 0; i < 30; i++) race.step(.02, {throttle: true, cap: 40, steer: .5});
    assert.ok(car.lane < -.4, 'steering changes the free world-space trajectory');
    return car.yaw - initialYaw;
  }
  const dry = brakingDistance(0), wet = brakingDistance(1);
  assert.ok(wet > dry * 1.4, 'wet asphalt increases braking distance');
  const dryTurn = turn(0), wetTurn = turn(1);
  assert.ok(dryTurn > wetTurn * 1.3, 'wet grip limits yaw rate');
  assert.ok(track.speedCap(.2, 1) < track.speedCap(.2, 0), 'AI braking looks ahead with wet grip');
  return {dryStopMetres: +dry.toFixed(2), wetStopMetres: +wet.toFixed(2), dryTurnRadians: +dryTurn.toFixed(3), wetTurnRadians: +wetTurn.toFixed(3)};
});

check('First bend is negotiable with throttle and one keyboard steering hold', () => {
  const race = createSingaporeRace(track, {carCount: 1, difficulty: 'easy', wetness: .72});
  // Actual course distances: the first curved segment spans about 449–561 m.
  race.placeCar(0, 420 / track.length);
  const car = race.cars[0], heading = car.yaw;
  Object.assign(car, {speed: 30, vx: Math.sin(heading) * 30, vz: Math.cos(heading) * 30});
  let holding = false, released = false, maximumLane = 0;
  const angle = value => Math.atan2(Math.sin(value), Math.cos(value));
  for (let i = 0; i < 400 && car.routeProgress * track.length < 570; i++) {
    if (!holding && !released && car.routeProgress * track.length >= 470) holding = true;
    if (holding && angle(car.yaw - heading) > 1.055) { holding = false; released = true; }
    race.step(.02, {throttle: true, steer: holding ? 1 : 0, cap: 62.56, accel: 25.8});
    maximumLane = Math.max(maximumLane, Math.abs(car.lane));
  }
  assert.ok(released && car.routeProgress * track.length >= 570, 'manual input clears the first bend');
  assert.equal(car.collisionCount, 0, 'first corner has no wall contacts');
  assert.ok(maximumLane < 7, 'room remains to correct the line');
  assert.ok(Math.abs(angle(car.yaw - track.sample(car.routeProgress).yaw)) < .15, 'steering release leaves the car aimed along the exit');
  return {seconds: +race.time.toFixed(2), maximumLaneMetres: +maximumLane.toFixed(2), contacts: car.collisionCount};
});

check('Digital steering clears the first switchbacks and tight bend in rain', () => {
  const results = [];
  for (const wetness of [.72, 1]) {
    const race = createSingaporeRace(track, {carCount: 1, difficulty: 'easy', wetness});
    race.placeCar(0, 420 / track.length);
    const car = race.cars[0];
    Object.assign(car, {speed: 45, vx: 0, vz: -45});
    let nextDecision = 0, steer = 0, maximumLane = 0, minimumSpeed = Infinity;
    const directions = new Set();
    // A test driver chooses ordinary A / release / D input every 120 ms.
    // Production handling receives no target heading or centerline correction.
    for (let i = 0; i < 750 && car.routeProgress * track.length < 790; i++) {
      if (race.time >= nextDecision) {
        nextDecision = race.time + .12;
        const target = track.sample(car.routeProgress + Math.max(10, car.speed * .35) / track.length);
        const difference = Math.atan2(target.x - car.x, target.z - car.z) - car.yaw;
        const headingError = Math.atan2(Math.sin(difference), Math.cos(difference));
        steer = Math.abs(headingError) < .035 ? 0 : Math.sign(headingError);
        directions.add(steer);
      }
      race.step(.02, {throttle: true, steer, cap: 62.56, accel: 25.8});
      finiteCar(car);
      maximumLane = Math.max(maximumLane, Math.abs(car.lane));
      minimumSpeed = Math.min(minimumSpeed, car.speed);
    }
    assert.ok(car.routeProgress * track.length >= 790, 'clears turns 1–3, including the 22 m radius corner');
    assert.equal(car.collisionCount, 0, 'ordinary steering avoids the walls');
    assert.ok(maximumLane < 4, 'digital steering stays comfortably within the road');
    assert.deepEqual([...directions].sort(), [-1, 0, 1], 'course requires turning both ways and releasing');
    assert.ok(minimumSpeed > 20 && minimumSpeed < 35, 'assistance keeps the tight corner driveable without stopping');
    results.push({wetness, seconds: +race.time.toFixed(2), maximumLaneMetres: +maximumLane.toFixed(2), minimumSpeed: +minimumSpeed.toFixed(2)});
  }
  return results;
});

check('Steering release, counter-steer and low-speed lock respond promptly', () => {
  const race = createSingaporeRace(track, {carCount: 1, difficulty: 'easy', wetness: .72});
  race.placeCar(0, .025);
  const car = race.cars[0];
  Object.assign(car, {speed: 20, vx: 0, vz: -20});
  for (let i = 0; i < 8; i++) race.step(.02, {throttle: true, steer: 1, cap: 20});
  const heldHeading = car.yaw;
  for (let i = 0; i < 10; i++) race.step(.02, {throttle: true, steer: 0, cap: 20});
  const releasedHeading = car.yaw;
  assert.ok(Math.abs(car.steer) < .004, 'wheel returns promptly after key release');
  assert.ok(releasedHeading - heldHeading < .09, 'release does not cause a long extra turn');
  assert.ok(Math.abs(Math.cos(car.yaw) * car.vx - Math.sin(car.yaw) * car.vz) < .2, 'tires align motion with the chosen heading');
  for (let i = 0; i < 8; i++) race.step(.02, {throttle: true, steer: -1, cap: 20});
  assert.ok(car.steer < -.5 && car.yaw < releasedHeading - .2, 'counter-steer changes direction without a sluggish delay');
  race.placeCar(0, .025);
  const recoveryHeading = car.yaw;
  Object.assign(car, {speed: 4, vx: 0, vz: -4});
  for (let i = 0; i < 30; i++) race.step(.02, {throttle: true, steer: 1, cap: 4});
  assert.ok(car.yaw - recoveryHeading > .35, 'low-speed lock helps recover after a stop or impact');
  return {releaseTurnRadians: +(releasedHeading - heldHeading).toFixed(3), lowSpeedTurnRadians: +(car.yaw - recoveryHeading).toFixed(3)};
});

check('Easy corner assistance is gradual and preserves manual heading', () => {
  const results = [];
  for (const difficulty of ['easy', 'medium', 'hard']) {
    const race = createSingaporeRace(track, {carCount: 1, difficulty, wetness: .72});
    race.placeCar(0, 660 / track.length);
    const car = race.cars[0], pose = track.sample(car.routeProgress);
    Object.assign(car, {speed: 60, vx: pose.dx * 60, vz: pose.dz * 60});
    race.step(.02, {throttle: true, steer: 0, cap: 62.56, accel: 30});
    close(car.yaw, pose.yaw, 1e-12, 'speed assistance never turns the car');
    assert.ok(car.speed > 59.7, 'approaching a tight corner never clamps speed instantly');
    if (difficulty === 'easy') assert.ok(car.speed < 60, 'easy mode eases excessive approach speed');
    else assert.ok(car.speed > 60, 'medium and hard leave braking to the player');
    // A straight with a deliberate heading offset must keep that heading.
    race.placeCar(0, .025);
    const manualHeading = Math.PI + .08;
    Object.assign(car, {yaw: manualHeading, speed: 20, vx: Math.sin(manualHeading) * 20, vz: Math.cos(manualHeading) * 20});
    for (let i = 0; i < 20; i++) race.step(.02, {throttle: true, steer: 0, cap: 20});
    close(car.yaw, manualHeading, 1e-12, 'no involuntary alignment to the route tangent');
    assert.ok(car.lane < -.5, 'unsteered car follows its chosen world-space heading');
    race.placeCar(0, .025);
    Object.assign(car, {speed: 40, vx: 0, vz: -40});
    const startHeading = car.yaw;
    for (let i = 0; i < 20; i++) race.step(.02, {throttle: true, steer: 1, cap: 40});
    results.push({difficulty, turnRadians: car.yaw - startHeading});
  }
  assert.ok(results[0].turnRadians > results[1].turnRadians && results[1].turnRadians > results[2].turnRadians, 'higher difficulty retains more demanding grip');
  return results.map(({difficulty, turnRadians}) => ({difficulty, turnRadians: +turnRadians.toFixed(3)}));
});

check('Wall impact stays finite and sustained brake recovers in reverse', () => {
  const race = createSingaporeRace(track, {carCount: 1, difficulty: 'hard'});
  race.placeCar(0, .04, 8.7);
  const car = race.cars[0];
  Object.assign(car, {yaw: Math.PI / 2, speed: 12, vx: 12, vz: 0});
  for (let i = 0; i < 25; i++) { race.step(.02, {throttle: true, cap: 30}); finiteCar(car); }
  const wallLane = car.lane;
  assert.ok(car.damage > 0 && car.collisionCount > 0, 'impact produces damage');
  assert.ok(car.x < 568 && car.speed < .1, 'car cannot pass through the wall');
  for (let i = 0; i < 100; i++) { race.step(.02, {brake: true, cap: 30}); finiteCar(car); }
  assert.equal(car.reverse, true);
  assert.ok(car.lane < wallLane - 8, 'reverse moves the car away from the wall');
  assert.ok(car.speed <= 9.7 + 1e-8, 'reverse is speed-limited');
  return {recoveredMetres: +(wallLane - car.lane).toFixed(2), reverseSpeed: car.speed};
});

check('Reversing across start cannot credit a second lap', () => {
  const race = createSingaporeRace(track, {carCount: 1, wetness: 0});
  race.placeCar(0, .9995);
  const car = race.cars[0];
  Object.assign(car, {speed: 8, vx: 0, vz: -8});
  for (let i = 0; i < 25; i++) race.step(.02, {});
  assert.equal(car.lap, 1, 'first forward crossing counts');
  for (let i = 0; i < 120; i++) race.step(.02, {brake: true, cap: 45});
  assert.ok(car.routeProgress < 1, 'reverse crosses back behind the start');
  for (let i = 0; i < 100; i++) race.step(.02, {throttle: true, cap: 45});
  assert.ok(car.routeProgress > 1, 'drive across line again');
  assert.equal(car.lap, 1, 'next checkpoint prevents duplicate lap credit');
});

check('Live weather preserves state; repeated simulation is deterministic', () => {
  const first = createSingaporeRace(track), second = createSingaporeRace(track);
  const carsReference = first.cars;
  for (let i = 0; i < 500; i++) {
    const input = {throttle: true, steer: i > 100 ? .15 : 0, cap: 45, accel: 30};
    first.step(.02, input); second.step(.02, input);
  }
  assert.deepEqual(first.cars, second.cars, 'identical inputs produce identical states');
  const state = JSON.stringify(first.cars);
  first.setOptions({wetness: 0});
  assert.equal(first.cars, carsReference);
  assert.equal(JSON.stringify(first.cars), state, 'weather changes do not reset the grid');
  first.reset({carCount: 1});
  assert.equal(first.cars, carsReference, 'reset retains exported array reference');
  assert.equal(first.cars.length, 1, 'qualifying runs one car');
  assert.equal(first.cars[0].lap, -1);
});

console.log(JSON.stringify({passed: reports.length, tests: reports}, null, 2));


// Run the independent Monaco regression on the same existing CI job.
await import('./test-monaco-race.mjs');
