import {bodyOverlap,PIT_SERVICE_SECONDS,serviceVehicle} from './game-core.mjs';
/**
 * Browser-independent Singapore race simulation.
 * createSingaporeRace(track, {difficulty, wetness, carCount}) exposes:
 * cars, options, events, time; reset(options), step(dt, input), setOptions(options),
 * requestPit(index=0), and placeCar(index, unwrappedProgress, lane=0).
 * Cars use world-space X/Z steering. Bots and the assisted, one-way pit lane use
 * the same sampled road. serviceRemaining counts down automatically in repair.
 * input.cap is the already-adjusted gear speed limit, in metres per second.
 * Easy mode adds gradual corner-speed assistance; heading remains manual.
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const wrap = (value, size = 1) => ((value % size) + size) % size;
const angle = value => Math.atan2(Math.sin(value), Math.cos(value));
const approach = (value, target, rate, dt) => value + clamp(target - value, -rate * dt, rate * dt);
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
const HALF_WIDTH = 2.25, HALF_LENGTH = 4.05, WALL_MARGIN = .35;
const AI_LANES = [-6, 0, 6], SAFE_LENGTH = 12.5, SAFE_WIDTH = 5.25;
const DIFFICULTY = {
  easy: { speed: 59, damage: false, grip: 58, wetGripLoss: .28, alignment: 28 },
  medium: { speed: 73, damage: true, grip: 46, wetGripLoss: .32, alignment: 24 },
  hard: { speed: 84, damage: true, grip: 38, wetGripLoss: .36, alignment: 20 }
};

export function createSingaporeRace(track, initialOptions = {}) {
  const options = { difficulty: 'easy', wetness: .72, carCount: 8 };
  const cars = [], events = [];
  let simulationTime = 0;

  function setOptions(next = {}) {
    if (next.difficulty in DIFFICULTY) options.difficulty = next.difficulty;
    if (Number.isFinite(next.wetness)) options.wetness = clamp(next.wetness, 0, 1);
    if (Number.isFinite(next.carCount)) options.carCount = clamp(Math.round(next.carCount), 1, 8);
    return api;
  }

  function setPose(car, pose) {
    car.x = pose.x; car.y = pose.y; car.z = pose.z; car.yaw = pose.yaw;
    car.pitch = -Math.atan(pose.dy || 0); car.roll = 0;
  }

  function placeCar(index, routeProgress, lane = 0) {
    const car = cars[index];
    if (!car || !Number.isFinite(routeProgress) || !Number.isFinite(lane)) return false;
    lane = clamp(lane, -track.roadHalfWidth + HALF_WIDTH + WALL_MARGIN, track.roadHalfWidth - HALF_WIDTH - WALL_MARGIN);
    setPose(car, track.sample(routeProgress, lane));
    Object.assign(car, {
      routeProgress, lane, laneTarget: lane, lap: Math.floor(routeProgress), nextGate: Math.floor(routeProgress * 8) + 1,
      vx: 0, vz: 0, speed: 0, steer: 0, wheelSpin: 0, reverse: false, reverseHold: 0,
      pitMode: false, pitRequested: false, pitPhase: null, pitProgress: 0, pitTimer: 0,
      serviceRemaining: 0, _serviceDuration: 0, _mergeCommitted: false,
      wallCooldown: 0, hitCooldown: 0, sliding: false
    });
    return true;
  }

  function reset(next = {}) {
    setOptions(next); cars.length = 0; events.length = 0; simulationTime = 0;
    for (let index = 0; index < options.carCount; index++) {
      cars.push({
        index, human: index === 0, fuel: 100, tireWear: 100, damage: 0,
        pitStops: 0, pitPlanLap: 1 + index % 3, collisionCount: 0,
        think: index * .037, pace: .94 + ((index * 37) % 11) * .009,
        _pitStopProgress: track.pit.stopProgress + (index === 0 ? 0 : (index % 4 - 1.5) * .035)
      });
      const distance = 18 + Math.floor(index / 2) * 25;
      placeCar(index, -distance / track.length, index % 2 ? 3.6 : -3.6);
    }
    return api;
  }

  function requestPit(index = 0) {
    const car = cars[index];
    if (!car || car.pitMode) return false;
    car.pitRequested = true;
    return true;
  }

  function creditProgress(car, progress) {
    const old = car.routeProgress;
    // Only the next checkpoint counts; reversing or crossing the line repeatedly
    // cannot manufacture a completed lap. Pit progress traverses the same gates.
    if (progress > old) {
      const crossed = Math.floor(progress * 8 + 1e-10);
      while (car.nextGate <= crossed) {
        if (car.nextGate % 8 === 0) {
          car.lap++;
          events.push({ type: 'lap', index: car.index, lap: car.lap });
        }
        car.nextGate++;
      }
    }
    car.routeProgress = progress;
  }

  function wear(car, dt, braking, steering) {
    if (car.pitMode) return;
    const moving = car.speed > .5, load = clamp(car.speed / 80, 0, 1.3);
    car.fuel = Math.max(0, car.fuel - dt * (moving ? .035 + load * .055 : .006));
    car.tireWear = Math.max(0, car.tireWear - dt * (moving ? .035 + Math.abs(steering) * .095 + (braking ? .025 : 0) : 0) * (1 + options.wetness * .22));
    if ((car.fuel < 12 || car.tireWear < 18 || car.damage > 80) && !car.pitRequested) car.pitRequested = true;
  }

  function beginPitIfCrossed(car, previous) {
    if (!car.pitRequested || car.pitMode || car.routeProgress <= previous) return false;
    const entry = Math.floor(previous - track.pit.entry) + 1 + track.pit.entry;
    if (car.routeProgress + 1e-9 < entry) return false;
    car.pitMode = true; car.pitPhase = 'in'; car.pitProgress = 0; car.pitTimer = 0;
    car._pitBase = Math.floor(entry); car._mergeCommitted = false;
    car.pitRequested = false; car.serviceRemaining = 0;
    car.speed = Math.min(car.speed, track.pit.speedLimit);
    const pose = track.pit.sample(0);
    setPose(car, pose); car.vx = pose.dx * car.speed; car.vz = pose.dz * car.speed;
    car.lane = track.project(car.x, car.z, car.routeProgress).lane;
    creditProgress(car, entry);
    events.push({ type: 'pit-entry', index: car.index });
    return true;
  }

  function mergeIsClear(car) {
    const exit = car._pitBase + 1 + track.pit.exit;
    const untilExit = (1 - car.pitProgress) * track.pit.length / Math.max(15, track.pit.speedLimit);
    for (const other of cars) {
      if (other === car || other.pitMode) continue;
      const predicted = other.routeProgress + other.speed * untilExit / track.length;
      const gap = track.gap(exit, predicted);
      if (gap > -24 && gap < 29) return false;
    }
    return true;
  }

  function stepPit(car, dt) {
    car.pitTimer += dt; car.steer = 0; car.reverse = false; car.sliding = false;
    if (car.pitPhase === 'repair') {
      car.speed = 0; car.vx = 0; car.vz = 0;
      const fraction = Math.min(1, dt / Math.max(dt, car.serviceRemaining));
      car.fuel += (100 - car.fuel) * fraction;
      car.tireWear += (100 - car.tireWear) * fraction;
      car.damage *= 1 - fraction;
      car.serviceRemaining = Math.max(0, car.serviceRemaining - dt);
      if (car.serviceRemaining === 0) {
        serviceVehicle(car);
        car.pitPhase = 'out'; car.pitTimer = 0; car.pitStops++;
        events.push({ type: 'pit-service', index: car.index });
      }
      return;
    }
    let target = track.pit.speedLimit;
    if (car.pitPhase === 'in') {
      const remaining = Math.max(0, (car._pitStopProgress - car.pitProgress) * track.pit.length);
      target = Math.min(target, Math.sqrt(2 * 18 * remaining));
    } else if (!car._mergeCommitted && car.pitProgress >= .80) {
      if (mergeIsClear(car)) car._mergeCommitted = true;
      else target = Math.min(target, Math.sqrt(2 * 20 * Math.max(0, (.84 - car.pitProgress) * track.pit.length)));
    }
    for (const other of cars) {
      if (other === car || !other.pitMode) continue;
      const gap = (other.pitProgress - car.pitProgress) * track.pit.length;
      if (gap > 0 && gap < 90) target = Math.min(target, Math.sqrt(Math.max(0, other.speed * other.speed + 2 * 20 * (gap - SAFE_LENGTH))));
    }
    car.speed = approach(car.speed, target, target < car.speed ? 25 : 11, dt);
    let next = car.pitProgress + car.speed * dt / track.pit.length;
    for (const other of cars) {
      if (other !== car && other.pitMode && other.pitProgress > car.pitProgress) {
        next = Math.min(next, Math.max(car.pitProgress, other.pitProgress - SAFE_LENGTH / track.pit.length));
      }
    }
    if (car.pitPhase === 'in' && next >= car._pitStopProgress - .03 / track.pit.length) {
      next = car._pitStopProgress; car.speed = 0; car.pitPhase = 'repair'; car.pitTimer = 0;
      car._serviceDuration = PIT_SERVICE_SECONDS;
      car.serviceRemaining = car._serviceDuration;
      events.push({ type: 'pit-stop', index: car.index });
    }
    next = clamp(next, 0, 1);
    const pose = track.pit.sample(next), actualSpeed = Math.max(0, (next - car.pitProgress) * track.pit.length / dt);
    // Completing the final fraction of the pit curve must not discard the
    // car's momentum when it merges onto the main straight.
    if (next < 1) car.speed = Math.min(car.speed, actualSpeed);
    car.pitProgress = next;
    setPose(car, pose); car.vx = pose.dx * car.speed; car.vz = pose.dz * car.speed;
    car.wheelSpin += car.speed * dt / .588;
    car.lane = track.project(car.x, car.z, car._pitBase + pose.routeProgress).lane;
    creditProgress(car, car._pitBase + pose.routeProgress);
    if (next === 1) {
      car.pitMode = false; car.pitPhase = null; car.pitProgress = 0; car.pitTimer = 0;
      car.pitRequested = false; car.serviceRemaining = 0; car.lane = 0; car.laneTarget = 0;
      const road = track.sample(car._pitBase + 1 + track.pit.exit);
      setPose(car, road); car.vx = road.dx * car.speed; car.vz = road.dz * car.speed;
      events.push({ type: 'pit-exit', index: car.index });
    }
  }

  function applyRoadBoundary(car, previousProgress, dt) {
    let projected = track.project(car.x, car.z, previousProgress);
    const road = track.sample(projected.progress), relative = angle(car.yaw - road.yaw);
    const envelope = HALF_WIDTH * Math.abs(Math.cos(relative)) + HALF_LENGTH * Math.abs(Math.sin(relative));
    const limit = track.roadHalfWidth - envelope - WALL_MARGIN;
    car.sliding = false;
    if (Math.abs(projected.lane) > limit) {
      const side = Math.sign(projected.lane), nx = -road.dz, nz = road.dx;
      const normalVelocity = car.vx * nx + car.vz * nz;
      const impact = Math.max(0, normalVelocity * side);
      const pose = track.sample(projected.progress, side * limit);
      car.x = pose.x; car.z = pose.z;
      if (impact > 0) { car.vx -= nx * normalVelocity; car.vz -= nz * normalVelocity; }
      const friction = Math.exp(-dt * (impact > 6 ? 4 : .9));
      car.vx *= friction; car.vz *= friction;
      car.sliding = Math.hypot(car.vx, car.vz) > 1;
      if (impact > 1.8 && car.wallCooldown <= 0) {
        car.wallCooldown = .3; car.collisionCount++;
        if (DIFFICULTY[options.difficulty].damage) car.damage = Math.min(100, car.damage + Math.max(.8, impact * .35));
        events.push({ type: 'wall-contact', index: car.index, impact });
      }
      projected = track.project(car.x, car.z, projected.progress);
    }
    car.lane = projected.lane;
    car.y = track.sample(projected.progress, projected.lane).y;
    car.pitch = -Math.atan(road.dy || 0);
    car.roll = clamp(-car.steer * car.speed * .0035, -.06, .06);
    car.speed = Math.hypot(car.vx, car.vz);
    creditProgress(car, projected.progress);
  }

  function stepPlayer(car, dt, input) {
    const previous = car.routeProgress, wet = options.wetness;
    const handling = DIFFICULTY[options.difficulty];
    const throttle = input.throttle === true, brake = input.brake === true || input.brake > 0;
    const steer = clamp(finite(input.steer, 0), -1, 1);
    const defaultCap = 88 * (options.difficulty === 'easy' ? .68 : 1) * Math.max(.35, 1 - car.damage / 140) * (.65 + .35 * car.tireWear / 100) * (car.fuel > 0 ? 1 : .25);
    const cap = Math.min(input.caution ? 28 : Infinity, Math.max(0, finite(input.cap, defaultCap)));
    const reverseCap = Math.min(cap, 9.7), acceleration = Math.max(0, finite(input.accel, 30)) * (1 - wet * .09);
    const forward = Math.sin(car.yaw) * car.vx + Math.cos(car.yaw) * car.vz;
    const grip = handling.grip * (1 - handling.wetGripLoss * wet) * (.8 + .2 * car.tireWear / 100);
    let next = forward;
    if (brake) {
      if (forward > .05) { next = Math.max(0, forward - 38 * (1 - .4 * wet) * dt); car.reverseHold = 0; }
      else if (!throttle) {
        car.reverseHold += dt;
        next = car.reverseHold >= .35 ? Math.max(-reverseCap, Math.min(0, forward) - 11 * dt) : Math.min(0, forward);
      } else { next = Math.min(0, forward + 30 * dt); car.reverseHold = 0; }
    } else {
      car.reverseHold = 0;
      if (throttle) next = forward < 0 ? Math.min(0, forward + 30 * dt) : Math.min(cap, forward + acceleration * dt);
      else next = Math.sign(forward) * Math.max(0, Math.abs(forward) - (2.8 + wet * .45) * dt);
    }
    if (options.difficulty === 'easy' && next > 0) {
      // Beginner assistance changes speed only. The player's heading and lane
      // remain entirely manual, including driving straight past a turn-in.
      const assistBraking = 12 * (1 - .25 * wet);
      let cornerLimit = cap;
      for (let ahead = 0; ahead <= 180; ahead += 9) {
        const bend = Math.abs(track.curvature(previous + ahead / track.length));
        const cornerSpeedSquared = grip * .72 / Math.max(.0001, bend);
        cornerLimit = Math.min(cornerLimit, Math.sqrt(cornerSpeedSquared + 2 * assistBraking * ahead));
      }
      // Keep this separate from the gear cap below so entering the assistance
      // zone produces gradual braking, never an instant velocity clamp.
      next = Math.min(next, Math.max(cornerLimit, forward - assistBraking * dt));
    }
    const steeringLock = .8 / (1 + Math.abs(forward) / 75);
    const steeringTarget = steer * steeringLock;
    const response = steer === 0 || steer * car.steer < 0 ? 28 : 18;
    car.steer += (steeringTarget - car.steer) * (1 - Math.exp(-response * dt));
    const yawLimit = Math.min(1.75, grip / Math.max(5, Math.abs(next)));
    const yawRate = clamp(Math.tan(car.steer) * next / 5.2, -yawLimit, yawLimit);
    car.yaw += yawRate * dt;
    const lateral = Math.cos(car.yaw) * car.vx - Math.sin(car.yaw) * car.vz;
    const alignment = handling.alignment * (1 - wet * .25) / (1 + Math.abs(next) / 100);
    const slip = lateral * Math.exp(-alignment * dt);
    car.vx = Math.sin(car.yaw) * next + Math.cos(car.yaw) * slip;
    car.vz = Math.cos(car.yaw) * next - Math.sin(car.yaw) * slip;
    const norm = Math.hypot(car.vx, car.vz), speedLimit = next < 0 ? reverseCap : cap;
    if (norm > speedLimit && norm > 0) { car.vx *= speedLimit / norm; car.vz *= speedLimit / norm; }
    car.x += car.vx * dt; car.z += car.vz * dt;
    car.reverse = next < -.05;
    applyRoadBoundary(car, previous, dt);
    car.wheelSpin += (car.reverse ? -1 : 1) * car.speed * dt / .588;
    wear(car, dt, brake, steer);
    beginPitIfCrossed(car, previous);
  }

  function onMainRoad(car) {
    return !car.pitMode || (car.pitPhase === 'out' && car.pitProgress > .94);
  }

  function laneIsClear(car, target, snapshot) {
    for (const other of snapshot) {
      if (other.index === car.index || !onMainRoad(other)) continue;
      const gap = track.gap(car.routeProgress, other.routeProgress);
      // Human steering does not reserve a future AI lane: its current position
      // is the obstacle. A stale grid lane would otherwise block both sides.
      const reserved = other.index === 0 ? other.lane : cars[other.index]?.laneTarget ?? other.lane;
      const rearClearance = Math.max(SAFE_LENGTH - .75, (other.speed - car.speed) * .65 + 9);
      if (gap > -rearClearance && gap < 35 && (Math.abs(target - other.lane) < SAFE_WIDTH || (Math.abs(target - reserved) < SAFE_WIDTH && Math.abs(other.lane - reserved) > .5))) return false;
    }
    return true;
  }

  function stepBot(car, dt, input, snapshot) {
    const previous = car.routeProgress, wet = options.wetness;
    const base = DIFFICULTY[options.difficulty].speed * car.pace;
    let targetSpeed = Math.min(base, track.speedCap(previous, wet), input.caution ? 28 : Infinity) * (.72 + car.tireWear * .0028) * (car.fuel > 0 ? 1 : .3);
    if (car.lap >= car.pitPlanLap && car.pitStops === 0) car.pitRequested = true;
    car.think -= dt;
    if (car.think <= 0) {
      car.think = .33 + car.index * .011;
      const currentBend = track.curvature(previous), aheadBend = track.curvature(previous + 32 / track.length);
      const ideal = Math.abs(currentBend) > .005 ? Math.sign(currentBend) * 1.2 : Math.abs(aheadBend) > .005 ? -Math.sign(aheadBend) * 2.5 : (car.index % 2 ? 2.2 : -2.2);
      let leader = null, nearest = Infinity;
      for (const other of snapshot) {
        if (other.index === car.index || !onMainRoad(other)) continue;
        const gap = track.gap(previous, other.routeProgress);
        if (gap > 0 && gap < 90 && Math.abs(car.lane - other.lane) < SAFE_WIDTH && gap < nearest) { leader = other; nearest = gap; }
      }
      if (leader && leader.speed < targetSpeed - 1) {
        const candidates = [...AI_LANES].sort((a, b) => Math.abs(a - car.lane) - Math.abs(b - car.lane));
        const passing = candidates.find(lane => Math.abs(lane - leader.lane) >= SAFE_WIDTH && laneIsClear(car, lane, snapshot));
        if (passing !== undefined) car.laneTarget = passing;
      } else if (laneIsClear(car, ideal, snapshot)) car.laneTarget = ideal;
    }
    let nextLane = approach(car.lane, car.laneTarget, 3.2 * (1 - wet * .22), dt);
    for (const other of snapshot) {
      if (other.index === car.index || !onMainRoad(other)) continue;
      const gap = track.gap(previous, other.routeProgress);
      if (Math.abs(gap) < SAFE_LENGTH - .5 && Math.abs(nextLane - other.lane) < SAFE_WIDTH && Math.abs(nextLane - other.lane) < Math.abs(car.lane - other.lane)) nextLane = car.lane;
    }
    const braking = 27 * (1 - wet * .4);
    let maxDistance = Infinity;
    for (const other of snapshot) {
      if (other.index === car.index || !onMainRoad(other)) continue;
      const gap = track.gap(previous, other.routeProgress);
      if (gap > 0 && gap < 190 && Math.abs(nextLane - other.lane) < SAFE_WIDTH) {
        const desired = SAFE_LENGTH + car.speed * .35;
        targetSpeed = Math.min(targetSpeed, Math.sqrt(Math.max(0, other.speed * other.speed + 2 * braking * (gap - desired))));
        maxDistance = Math.min(maxDistance, Math.max(0, gap - SAFE_LENGTH));
      }
    }
    car.speed = approach(car.speed, targetSpeed, targetSpeed < car.speed ? braking : 16 * (1 - wet * .12), dt);
    car.speed = Math.min(car.speed, maxDistance / dt);
    const next = previous + car.speed * dt / track.length;
    const pose = track.sample(next, nextLane), oldYaw = car.yaw;
    const lateralSpeed = (nextLane - car.lane) / dt;
    setPose(car, pose);
    if (car.speed > 2) car.yaw = Math.atan2(pose.dx * car.speed - pose.dz * lateralSpeed, pose.dz * car.speed + pose.dx * lateralSpeed);
    car.vx = pose.dx * car.speed - pose.dz * lateralSpeed; car.vz = pose.dz * car.speed + pose.dx * lateralSpeed;
    car.steer = clamp(angle(car.yaw - oldYaw) * 5.2 / Math.max(2, car.speed) / dt, -.4, .4);
    car.lane = nextLane; car.reverse = false;
    car.wheelSpin += car.speed * dt / .588;
    creditProgress(car, next);
    wear(car, dt, targetSpeed < car.speed - .5, car.steer);
    beginPitIfCrossed(car, previous);
  }

  function resolvePlayerContacts() {
    const player = cars[0];
    if (!player || player.pitMode) return;
    for (let index = 1; index < cars.length; index++) {
      const other = cars[index];
      if (other.pitMode) continue;
      const gap = track.gap(player.routeProgress, other.routeProgress);
      const body=c=>({x:c.x,y:c.y,z:c.z,dx:Math.sin(c.yaw),dz:Math.cos(c.yaw)});
      if (!bodyOverlap(body(player),body(other),HALF_WIDTH,HALF_LENGTH)) continue;
      if (player.hitCooldown <= 0) {
        player.hitCooldown = .65; other.hitCooldown = .65; player.collisionCount++;
        if (DIFFICULTY[options.difficulty].damage) { player.damage = Math.min(100, player.damage + 2.5); other.damage = Math.min(100, other.damage + 1.5); }
        events.push({ type: 'car-contact', index: 0, other: index });
      }
      if (gap < 0) {
        // The following bot yields to a reversing or suddenly braking player.
        // gap is in metres. Apply only the missing clearance on the bot's own lap.
        other.routeProgress -= Math.max(0, SAFE_LENGTH + gap) / track.length;
        other.speed = Math.min(other.speed, player.speed);
        setPose(other, track.sample(other.routeProgress, other.lane));
        other.vx = Math.sin(other.yaw) * other.speed; other.vz = Math.cos(other.yaw) * other.speed;
      } else {
        const ratio = Math.min(1, Math.max(0, other.speed - 1) / Math.max(1, player.speed));
        player.vx *= ratio; player.vz *= ratio; player.speed = Math.hypot(player.vx, player.vz);
        const separatedProgress = player.routeProgress + (gap - 9) / track.length;
        const separated = track.sample(separatedProgress, player.lane);
        player.x = separated.x; player.y = separated.y; player.z = separated.z;
        player.routeProgress = separatedProgress;
      }
    }
  }

  function step(delta, input = {}) {
    const total = clamp(finite(delta, 0), 0, .1);
    events.length = 0;
    if (total === 0) return api;
    const subdivisions = Math.max(1, Math.ceil(total / .02)), dt = total / subdivisions;
    for (let sub = 0; sub < subdivisions; sub++) {
      simulationTime += dt;
      const snapshot = cars.map(car => ({ index: car.index, routeProgress: car.routeProgress, lane: car.lane, laneTarget: car.laneTarget, speed: car.speed, pitMode: car.pitMode, pitPhase: car.pitPhase, pitProgress: car.pitProgress }));
      for (const car of cars) {
        car.wallCooldown = Math.max(0, car.wallCooldown - dt); car.hitCooldown = Math.max(0, car.hitCooldown - dt);
        if (car.pitMode) stepPit(car, dt);
        else if (car.human) stepPlayer(car, dt, input);
        else stepBot(car, dt, input, snapshot);
      }
      resolvePlayerContacts();
    }
    return api;
  }

  const api = { cars, options, events, reset, setOptions, requestPit, placeCar, step, get time() { return simulationTime; } };
  reset(initialOptions);
  return api;
}

