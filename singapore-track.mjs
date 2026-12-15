/**
 * Original Marina Bay-inspired circuit geometry, in metres (Y is up).
 * This is a playable interpretation, not surveyed Singapore GP geometry.
 * sample() wraps laps; project() keeps progress unwrapped when given a hint.
 * Positive lane is the normal (-dz, dx): east/outside on the pit straight.
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const wrap = (value, size = 1) => ((value % size) + size) % size;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = value => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };

export const SINGAPORE_CONTROL_POINTS = [
  [560, 180], [560, -330], [440, -390], [480, -495], [290, -510],
  [280, -310], [35, -310], [-20, -425], [-275, -425], [-290, -260],
  [-500, -250], [-560, -100], [-515, 145], [-295, 220], [-290, 365],
  [-65, 385], [20, 270], [225, 320], [250, 480], [560, 450]
];

function roundedLoop(control) {
  const corners = control.map((point, index) => {
    const before = control[wrap(index - 1, control.length)];
    const after = control[(index + 1) % control.length];
    const a = Math.hypot(before[0] - point[0], before[1] - point[1]);
    const b = Math.hypot(after[0] - point[0], after[1] - point[1]);
    const incoming = [(point[0] - before[0]) / a, (point[1] - before[1]) / a];
    const outgoing = [(after[0] - point[0]) / b, (after[1] - point[1]) / b];
    const angle = Math.acos(clamp(incoming[0] * outgoing[0] + incoming[1] * outgoing[1], -1, 1));
    const cut = angle < .04 ? 0 : Math.min(78, Math.min(a, b) * .42);
    return {
      point,
      entry: [point[0] - incoming[0] * cut, point[1] - incoming[1] * cut],
      exit: [point[0] + outgoing[0] * cut, point[1] + outgoing[1] * cut],
      cut
    };
  });
  const result = [[...control[0]]];
  for (let index = 1; index <= control.length; index++) {
    const corner = corners[index % control.length];
    const from = corners[(index - 1) % control.length].exit;
    const lineSteps = Math.max(1, Math.ceil(Math.hypot(corner.entry[0] - from[0], corner.entry[1] - from[1]) / 2));
    for (let step = 1; step <= lineSteps; step++) {
      const t = step / lineSteps;
      result.push([mix(from[0], corner.entry[0], t), mix(from[1], corner.entry[1], t)]);
    }
    if (corner.cut > 0) {
      const curveSteps = Math.max(16, Math.ceil(corner.cut));
      for (let step = 1; step <= curveSteps; step++) {
        const t = step / curveSteps, q = 1 - t;
        result.push([
          q * q * corner.entry[0] + 2 * q * t * corner.point[0] + t * t * corner.exit[0],
          q * q * corner.entry[1] + 2 * q * t * corner.point[1] + t * t * corner.exit[1]
        ]);
      }
    }
  }
  return result;
}

function resample(raw, count, closed, metadata) {
  const distances = [0];
  for (let i = 1; i < raw.length; i++) distances.push(distances[i - 1] + Math.hypot(...raw[i].map((v, k) => v - raw[i - 1][k])));
  const length = distances.at(-1), points = [], values = [];
  let segment = 0;
  for (let i = 0; i < count; i++) {
    const distance = length * i / (closed ? count : count - 1);
    while (segment < raw.length - 2 && distances[segment + 1] < distance) segment++;
    const fraction = clamp((distance - distances[segment]) / Math.max(1e-8, distances[segment + 1] - distances[segment]), 0, 1);
    points.push(raw[segment].map((value, k) => mix(value, raw[segment + 1][k], fraction)));
    if (metadata) values.push(mix(metadata[segment], metadata[segment + 1], fraction));
  }
  return { points, length, values };
}

function buildTangents(points, closed) {
  return points.map((point, index) => {
    const a = points[closed ? wrap(index - 2, points.length) : Math.max(0, index - 2)];
    const b = points[closed ? (index + 2) % points.length : Math.min(points.length - 1, index + 2)];
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]);
    return [(b[0] - a[0]) / length, (b[2] - a[2]) / length, (b[1] - a[1]) / length];
  });
}

function pathSampler(points, tangents, closed) {
  return (progress, lane = 0) => {
    const p = closed ? wrap(progress) : clamp(progress, 0, 1);
    const at = p * (closed ? points.length : points.length - 1);
    const i = Math.min(points.length - 1, Math.floor(at));
    const j = closed ? (i + 1) % points.length : Math.min(i + 1, points.length - 1);
    const t = at - i, a = points[i], b = points[j];
    let dx = mix(tangents[i][0], tangents[j][0], t), dz = mix(tangents[i][1], tangents[j][1], t);
    const length = Math.hypot(dx, dz); dx /= length; dz /= length;
    return {
      x: mix(a[0], b[0], t) - dz * lane,
      y: mix(a[1], b[1], t),
      z: mix(a[2], b[2], t) + dx * lane,
      dx, dz, dy: mix(tangents[i][2], tangents[j][2], t), lane,
      yaw: Math.atan2(dx, dz)
    };
  };
}

export function createSingaporeTrack() {
  const count = 2048;
  const outline = roundedLoop(SINGAPORE_CONTROL_POINTS).map(([x, z]) => [x, .3, z]);
  const flat = resample(outline, count, true);
  // A low bridge in the civic district adds elevation without an abrupt seam.
  const raised = flat.points.map(([x, y, z], index) => {
    const offset = Math.abs(index / count - .55) / .052;
    return [x, y + (offset < 1 ? 2.3 * (1 + Math.cos(Math.PI * offset)) : 0), z];
  });
  const measured = resample([...raised, raised[0]], count, true);
  const points = measured.points, length = measured.length;
  const tangents = buildTangents(points, true);
  const sample = pathSampler(points, tangents, true);
  const curvature = points.map((point, index) => {
    const a = points[wrap(index - 5, count)], b = points[(index + 5) % count];
    const ux = point[0] - a[0], uz = point[2] - a[2], vx = b[0] - point[0], vz = b[2] - point[2];
    return 2 * (ux * vz - uz * vx) / Math.max(1e-6, Math.hypot(ux, uz) * Math.hypot(vx, vz) * Math.hypot(b[0] - a[0], b[2] - a[2]));
  });
  const track = {
    name: 'Singapore · Marina Night Circuit',
    description: 'Original Marina Bay-inspired street circuit',
    closed: true, points, p: points, n: count, length, roadHalfWidth: 12,
    controlPoints: SINGAPORE_CONTROL_POINTS.map(point => [...point]),
    bounds: {
      minX: Math.min(...points.map(p => p[0])), maxX: Math.max(...points.map(p => p[0])),
      minZ: Math.min(...points.map(p => p[2])), maxZ: Math.max(...points.map(p => p[2]))
    },
    sample,
    curvature(progress) { return curvature[Math.floor(wrap(progress) * count)]; },
    gap(from, to) { return (wrap(to - from + .5) - .5) * length; },
    project(x, z, previousProgress) {
      const hinted = Number.isFinite(previousProgress);
      const center = hinted ? Math.floor(previousProgress * count) : 0;
      const first = hinted ? center - 48 : 0, last = hinted ? center + 48 : count - 1;
      let best = Infinity, progress = hinted ? previousProgress : 0, lane = 0;
      for (let base = first; base <= last; base++) {
        const i = wrap(base, count), j = (i + 1) % count, a = points[i], b = points[j];
        const dx = b[0] - a[0], dz = b[2] - a[2], squared = dx * dx + dz * dz;
        const t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / squared, 0, 1);
        const ex = x - a[0] - t * dx, ez = z - a[2] - t * dz, distance = ex * ex + ez * ez;
        if (distance < best) {
          best = distance; progress = (base + t) / count;
          lane = (-dz * ex + dx * ez) / Math.sqrt(squared);
        }
      }
      return { progress, lane, distance: Math.sqrt(best) };
    },
    speedCap(progress, wetness = .72) {
      const wet = clamp(wetness, 0, 1), braking = 27 * (1 - .4 * wet), grip = 15 * (1 - .4 * wet);
      let cap = 92 * (1 - .1 * wet);
      for (let ahead = 0; ahead <= 240; ahead += 12) {
        const bend = Math.abs(curvature[Math.floor(wrap(progress + ahead / length) * count)]);
        const corner = Math.sqrt(grip / Math.max(.0001, bend));
        cap = Math.min(cap, Math.sqrt(corner * corner + 2 * braking * ahead));
      }
      return Math.max(13, cap);
    },
    landmarks: {
      bay: { x: 25, z: 45, radiusX: 270, radiusZ: 155 },
      sands: { x: 335, z: 165, yaw: 0 },
      flyer: { x: 435, z: 25 },
      esplanade: { x: -175, z: -175 },
      civic: { x: -380, z: -135 },
      cbd: { x: -520, z: 435 },
      shophouses: { x: -365, z: 80 }
    }
  };
  track.turns = SINGAPORE_CONTROL_POINTS.slice(1).map(([x, z], index) => {
    const projection = track.project(x, z), pose = sample(projection.progress);
    return { number: index + 1, progress: projection.progress, ...pose };
  });
  const entry = .945, exit = .085, span = 1 + exit - entry;
  const rawPit = [], rawProgress = [];
  for (let index = 0; index <= 600; index++) {
    const u = index / 600, progress = entry + span * u;
    const lane = 42 * smooth(u / .16) * smooth((1 - u) / .16);
    const p = sample(progress, lane);
    rawPit.push([p.x, p.y + .015, p.z]); rawProgress.push(progress);
  }
  const pitPath = resample(rawPit, 321, false, rawProgress);
  // Endpoints are exactly coincident with the track, including height.
  pitPath.points[0][1] = sample(entry).y; pitPath.points.at(-1)[1] = sample(exit).y;
  const pitSample = pathSampler(pitPath.points, buildTangents(pitPath.points, false), false);
  track.pit = {
    entry, exit, span, length: pitPath.length, points: pitPath.points,
    halfWidth: 5.5, stopProgress: .5, speedLimit: 22.22,
    sample(progress) {
      const u = clamp(progress, 0, 1), pose = pitSample(u), at = u * (pitPath.values.length - 1), i = Math.floor(at);
      pose.routeProgress = mix(pitPath.values[i], pitPath.values[Math.min(i + 1, pitPath.values.length - 1)], at - i);
      return pose;
    }
  };
  return track;
}
