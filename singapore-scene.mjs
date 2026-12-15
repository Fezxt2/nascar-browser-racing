/**
 * Original Marina Bay-inspired city, built from small procedural meshes and textures.
 * All coordinates come from singapore-track.mjs; visual quality never changes the road.
 * No downloaded model, external texture, or per-frame reflection pass is required.
 */
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const wrap = value => ((value % 1) + 1) % 1;
const TAU = Math.PI * 2;
const QUALITY = {
  low: { rain: 420, spray: 12, crowd: 360, splashes: 90 },
  balanced: { rain: 1000, spray: 24, crowd: 800, splashes: 200 },
  high: { rain: 1800, spray: 36, crowd: 1200, splashes: 320 }
};
function randomSequence(seed = 73691) {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function createSingaporeScene(THREE, track, options = {}) {
  if (!track?.sample || !track?.pit?.sample || track.points.length < 20) {
    throw new Error('Singapore scene needs a complete circuit and pit route');
  }
  const group = new THREE.Group();
  group.name = 'SG_Singapore_City';
  const random = randomSequence();
  const landscapeRandom = randomSequence(914205);
  const materials = new Set(), textures = new Set(), geometries = new Set();
  const pools = new Map(), detailGroups = [];
  const landscapeLodGeometries = new Map(), landscapeLodBatches = [];
  let landscapeLodX = Infinity, landscapeLodZ = Infinity, landscapeLodQuality = '', sceneTrianglesReady = false;
  const landscapeObstacles = [], plantingFootprints = [], treeLocations = [];
  const mutableColor = new THREE.Color();
  const dummy = new THREE.Object3D();
  const halfWidth = track.roadHalfWidth || 12;
  const bounds = track.bounds || { minX: -560, maxX: 560, minZ: -510, maxZ: 480 };
  const bay = { x: 25, z: 45, rx: 270, rz: 155 };
  let quality = QUALITY[options.quality] ? options.quality : 'balanced';
  let weather = options.weather || 'rain';
  let wetness = weather === 'clear' ? 0 : weather === 'storm' ? 1 : 0.72;
  let rainStrength = wetness;
  let elapsed = 0;
  let disposed = false;
  const stats = {
    buildings: 0, shophouses: 0, lamps: 0, palms: 0, garages: 8, rainDrops: 0,
    broadleafTrees: 0, shrubs: 0, flowerBeds: 0, landscapedPockets: 0, parkBenches: 0,
    greeneryClearanceViolations: 0, minGreeneryRoadMargin: Infinity, minGreeneryPitMargin: Infinity,
    crowd: 0, landmarkCount: 5,
    landmarks: ['Marina Skypark', 'Singapore Flyer', 'ArtScience Garden', 'Esplanade Domes', 'Civic Hotel'],
    sceneryDrawCalls: 0, sceneryTriangles: 0, nonFinitePositions: 0, quality, weather, wetness,
    model: 'Original procedural Singapore night city'
  };

  const keepMaterial = material => { materials.add(material); return material; };
  const keepGeometry = geometry => { geometries.add(geometry); return geometry; };
  function canvasTexture(width, height, paint, repeat = false) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('A 2D canvas is required to build the Singapore textures');
    paint(context, width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(4, options.renderer?.capabilities?.getMaxAnisotropy?.() || 1);
    if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    textures.add(texture);
    return texture;
  }
  const asphalt = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#353e49'; ctx.fillRect(0, 0, w, h);
    const image = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < image.data.length; i += 4) {
      const n = Math.floor(random() * 22);
      image.data[i] = 39 + n; image.data[i + 1] = 47 + n; image.data[i + 2] = 56 + n;
      image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    for (let i = 0; i < 38; i++) {
      ctx.fillStyle = 'rgba(120,145,166,' + (0.02 + random() * 0.035) + ')';
      ctx.fillRect(random() * w, 0, 1 + random() * 5, h);
    }
  }, true);
  const windows = canvasTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#0c1c29'; ctx.fillRect(0, 0, w, h);
    for (let row = 0; row < 16; row++) for (let col = 0; col < 8; col++) {
      const on = random();
      ctx.fillStyle = on > 0.34
        ? (on > 0.82 ? '#bde7ed' : on > 0.58 ? '#efd3a0' : '#8b9e9a')
        : '#142a39';
      ctx.fillRect(col * 32 + 6, row * 32 + 6, 20, 19);
      ctx.fillStyle = 'rgba(3,14,23,.42)';
      ctx.fillRect(col * 32 + 15, row * 32 + 6, 2, 19);
      ctx.fillStyle = '#263a48'; ctx.fillRect(col * 32, row * 32 + 30, 32, 2);
    }
    ctx.fillStyle = '#0b1a27'; ctx.fillRect(0, 0, 4, h); ctx.fillRect(0, 0, w, 4);
  }, true);
  const paving = canvasTexture(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#5b646c'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#3e4c58'; ctx.lineWidth = 2;
    for (let i = 0; i <= 128; i += 32) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 128); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(128, i); ctx.stroke();
    }
  }, true);
  const glowTexture = canvasTexture(64, 64, ctx => {
    const gradient = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.18, 'rgba(255,255,255,.65)');
    gradient.addColorStop(0.5, 'rgba(255,255,255,.12)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, 64, 64);
  });
  const fenceTexture = canvasTexture(64, 64, ctx => {
    ctx.clearRect(0, 0, 64, 64);
    ctx.strokeStyle = 'rgba(180,210,229,.9)'; ctx.lineWidth = 1;
    for (let x = -64; x < 128; x += 16) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 64, 64); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x - 64, 64); ctx.stroke();
    }
  }, true);
  const signLabels = [
    'SINGAPORE NIGHT RACE', 'MARINA BAY', 'PIT LANE 80', 'PIT SERVICE',
    'PIT EXIT  →', '150', '100', '50', 'CIVIC DISTRICT', 'MARINA SKYPARK',
    'SINGAPORE FLYER', 'NBR MOTORSPORT', '‹  ‹  ‹', '›  ›  ›',
    'GARAGE 01', 'GARAGE 02', 'GARAGE 03', 'GARAGE 04', 'GARAGE 05',
    'GARAGE 06', 'GARAGE 07', 'GARAGE 08', 'CITY CIRCUIT', 'PIT  →'
  ];
  const signAtlas = canvasTexture(1024, 768, ctx => {
    for (let i = 0; i < signLabels.length; i++) {
      const x = (i % 4) * 256, y = Math.floor(i / 4) * 128;
      ctx.fillStyle = i >= 5 && i <= 7 ? '#eff4ed' : '#102b38';
      ctx.fillRect(x, y, 256, 128);
      ctx.fillStyle = i >= 5 && i <= 7 ? '#151e29' : i === 0 ? '#f3c87d' : '#57d6df';
      ctx.fillRect(x, y, 256, 6);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = i >= 5 && i <= 7 ? '900 86px Arial' : i === 12 || i === 13 ? '900 86px Arial' : '900 24px Arial';
      ctx.fillText(signLabels[i], x + 128, y + 66, 236);
      if ((i < 5 || i > 7) && i !== 12 && i !== 13) {
        ctx.font = '12px Arial'; ctx.fillStyle = '#afc6d0';
        ctx.fillText(i >= 14 && i <= 21 ? 'TYRES / FUEL / REPAIR' : 'SINGAPORE • CITY UNDER LIGHTS', x + 128, y + 105, 234);
      }
    }
  });
  const panorama = canvasTexture(512, 256, (ctx, w, h) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#060d20'); gradient.addColorStop(0.38, '#193348');
    gradient.addColorStop(0.53, '#5a8191'); gradient.addColorStop(0.57, '#1a2b38');
    gradient.addColorStop(1, '#07131d');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 56; i++) {
      const x = i * 10, height = 10 + random() * 36;
      ctx.fillStyle = '#112431'; ctx.fillRect(x, 140 - height, 8, height);
      for (let y = 142 - height; y < 139; y += 4) {
        ctx.fillStyle = random() > 0.5 ? '#dfb97a' : '#79bbc9'; ctx.fillRect(x + 2, y, 2, 1);
        if (random() > 0.35) ctx.fillRect(x + 5, y, 2, 1);
      }
    }
    ctx.fillStyle = '#b8ced7'; ctx.fillRect(30, 143, 450, 1);
  });
  panorama.mapping = THREE.EquirectangularReflectionMapping;
  let environment = panorama;
  let environmentTarget = null;
  if (options.renderer && THREE.PMREMGenerator) {
    const generator = new THREE.PMREMGenerator(options.renderer);
    environmentTarget = generator.fromEquirectangular(panorama);
    environment = environmentTarget.texture;
    generator.dispose();
  }

  const standard = (name, parameters = {}) => {
    const material = keepMaterial(new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.75, metalness: 0.08, vertexColors: false, ...parameters
    }));
    material.name = name;
    return material;
  };
  const basic = (name, parameters = {}) => {
    const material = keepMaterial(new THREE.MeshBasicMaterial({
      color: 0xffffff, vertexColors: false, ...parameters
    }));
    material.name = name;
    return material;
  };
  const stone = standard('SG_Stone', { roughness: 0.82 });
  const metal = standard('SG_Metal', { roughness: 0.35, metalness: 0.65, envMap: environment });
  const planted = standard('SG_Planting', { roughness: 0.92 });
  const glass = standard('SG_Window_Facades', {
    map: windows, emissive: 0xffffff, emissiveMap: windows, emissiveIntensity: 0.72,
    roughness: 0.29, metalness: 0.42, envMap: environment, envMapIntensity: 0.5
  });
  glass.userData.windowScale = true;
  glass.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>', '#include <common>\nattribute vec2 aWindowScale;'
    ).replace('#include <uv_vertex>', [
      '#include <uv_vertex>',
      '#ifdef USE_MAP', 'vMapUv *= aWindowScale;', '#endif',
      '#ifdef USE_EMISSIVEMAP', 'vEmissiveMapUv *= aWindowScale;', '#endif'
    ].join('\n'));
  };
  glass.customProgramCacheKey = () => 'sg-instanced-facade-v1';
  const emissive = basic('SG_Luminous_Detail', { toneMapped: false });
  const paint = standard('SG_Road_Paint', { roughness: 0.55, metalness: 0.03, emissive: 0x12212c });
  const roadMaterial = keepMaterial(new THREE.MeshStandardMaterial({
    name: 'SG_Wet_Asphalt_Material', map: asphalt, bumpMap: asphalt, bumpScale: 0.022,
    color: 0x7f929f, roughness: 0.19, metalness: 0.32, envMap: environment,
    envMapIntensity: 1.3
  }));
  const sidewalkMaterial = keepMaterial(new THREE.MeshStandardMaterial({
    name: 'SG_Paving', map: paving, color: 0x697b86, roughness: 0.75
  }));
  const fenceMaterial = keepMaterial(new THREE.MeshBasicMaterial({
    name: 'SG_Catch_Fencing', map: fenceTexture, color: 0xb2ccd9,
    transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false
  }));
  const reflectionMaterial = keepMaterial(new THREE.MeshBasicMaterial({
    name: 'SG_Wet_Light_Reflections', map: glowTexture, color: 0xffffff, vertexColors: false,
    transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending, depthWrite: false,
    toneMapped: false
  }));
  const haloMaterial = keepMaterial(new THREE.MeshBasicMaterial({
    name: 'SG_Lamp_Halos', map: glowTexture, color: 0xffffff, vertexColors: false,
    transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, side: THREE.DoubleSide
  }));
  const signMaterial = keepMaterial(new THREE.MeshBasicMaterial({
    name: 'SG_Street_Signs', map: signAtlas, color: 0xffffff, side: THREE.DoubleSide
  }));
  const unitBox = keepGeometry(new THREE.BoxGeometry(1, 1, 1));
  const unitCylinder = keepGeometry(new THREE.CylinderGeometry(1, 1, 1, 7));
  const unitSphere = keepGeometry(new THREE.SphereGeometry(1, 9, 6));
  const unitPlane = keepGeometry(new THREE.PlaneGeometry(1, 1));
  const roofGeometry = (() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
      -.5, 0, -.5, .5, 0, -.5, 0, 1, -.5,
      -.5, 0, .5, 0, 1, .5, .5, 0, .5,
      -.5, 0, -.5, 0, 1, -.5, 0, 1, .5, -.5, 0, .5,
      .5, 0, -.5, .5, 0, .5, 0, 1, .5, 0, 1, -.5
    ], 3));
    geometry.setIndex([0, 2, 1, 3, 5, 4, 6, 7, 8, 6, 8, 9, 10, 11, 12, 10, 12, 13]);
    geometry.computeVertexNormals();
    return keepGeometry(geometry);
  })();
  const namedGroup = (name, x = 0, y = 0, z = 0, yaw = 0) => {
    const item = new THREE.Group(); item.name = name;
    item.position.set(x, y, z); item.rotation.y = yaw; group.add(item); return item;
  };
  function instance(geometry, material, x, y, z, sx, sy, sz, color = 0xffffff, yaw = 0, parent = group, pitch = 0, roll = 0) {
    const key = parent.uuid + '/' + geometry.uuid + '/' + material.uuid;
    let pool = pools.get(key);
    if (!pool) {
      pool = { geometry, material, parent, entries: [] };
      pools.set(key, pool);
    }
    pool.entries.push({ x, y, z, sx, sy, sz, color, yaw, pitch, roll });
  }
  function box(w, h, d, x, y, z, color, material = stone, yaw = 0, parent = group, pitch = 0, roll = 0) {
    instance(unitBox, material, x, y, z, w, h, d, color, yaw, parent, pitch, roll);
  }
  function pole(radius, height, x, y, z, color = 0x8b9eaa, parent = group, roll = 0, yaw = 0) {
    instance(unitCylinder, metal, x, y, z, radius, height, radius, color, yaw, parent, 0, roll);
  }
  function sphere(radius, x, y, z, color, material = planted, parent = group, sx = 1, sy = 1, sz = 1) {
    instance(unitSphere, material, x, y, z, radius * sx, radius * sy, radius * sz, color, 0, parent);
  }
  function mesh(geometry, material, name, parent = group) {
    keepGeometry(geometry);
    const item = new THREE.Mesh(geometry, material);
    item.name = name; item.receiveShadow = false; item.castShadow = false;
    parent.add(item); return item;
  }
  const normal = pose => ({ x: -pose.dz, z: pose.dx });
  function offset(pose, distance) {
    return { x: pose.x - pose.dz * distance, y: pose.y || 0, z: pose.z + pose.dx * distance };
  }
  const signVertices = [], signUvs = [], signIndices = [];
  function sign(index, w, h, x, y, z, yaw = 0) {
    const base = signVertices.length / 3, cosine = Math.cos(yaw), sine = Math.sin(yaw);
    for (const [u, v] of [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]]) {
      signVertices.push(x + u * w * cosine, y + v * h, z - u * w * sine);
    }
    const col = index % 4, row = Math.floor(index / 4), inset = 0.002;
    signUvs.push(col / 4 + inset, 1 - (row + 1) / 6 + inset,
      (col + 1) / 4 - inset, 1 - (row + 1) / 6 + inset,
      (col + 1) / 4 - inset, 1 - row / 6 - inset,
      col / 4 + inset, 1 - row / 6 - inset);
    signIndices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  function ribbon(sample, segments, left, right, y, material, name, length, closed = false) {
    const positions = [], uv = [], indices = [];
    const lanes = [Math.max(left, right), Math.min(left, right)];
    for (let i = 0; i <= segments; i++) {
      const u = i / segments, p = sample(closed && i === segments ? 0 : u);
      for (const lane of lanes) {
        positions.push(p.x - p.dz * lane, p.y + y, p.z + p.dx * lane);
        uv.push(lane / 6, u * length / 9);
      }
      if (i < segments) {
        const k = i * 2; indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    return mesh(geometry, material, name);
  }
  function worldClearance(x, z) {
    let best = Infinity;
    const points = track.points, step = Math.max(1, Math.floor(points.length / 550));
    for (let i = 0; i < points.length; i += step) {
      const a = points[i], b = points[(i + step) % points.length];
      const dx = b[0] - a[0], dz = b[2] - a[2], denominator = dx * dx + dz * dz;
      const t = denominator ? clamp(((x - a[0]) * dx + (z - a[2]) * dz) / denominator, 0, 1) : 0;
      best = Math.min(best, (x - a[0] - t * dx) ** 2 + (z - a[2] - t * dz) ** 2);
    }
    return Math.sqrt(best);
  }
  function inBay(x, z, margin = 0) {
    return ((x - bay.x) / (bay.rx + margin)) ** 2 + ((z - bay.z) / (bay.rz + margin)) ** 2 < 1;
  }
  const exclusionZones = [
    [335, 165, 108], [435, 25, 78], [238, 105, 42], [-175, -175, 100], [-407, 120, 74]
  ];
  function canPlace(x, z, radius = 12) {
    return worldClearance(x, z) > halfWidth + radius + 7 && !inBay(x, z, radius + 12) &&
      !exclusionZones.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r + radius) &&
      !(x > 575 && x < 670 && z > -220 && z < 400);
  }
  function reserveLandscapeSpace(x, z, width, depth, yaw = 0) {
    landscapeObstacles.push({ x, z, halfWidth: width / 2, halfDepth: depth / 2, c: Math.cos(yaw), s: Math.sin(yaw) });
  }
  function pitClearance(x, z) {
    let best = Infinity;
    const points = track.pit.points;
    for (let i = 0; i < points.length - 1; i += 2) {
      const a = points[i], b = points[Math.min(points.length - 1, i + 2)];
      const dx = b[0] - a[0], dz = b[2] - a[2], lengthSquared = dx * dx + dz * dz;
      const t = lengthSquared ? clamp(((x - a[0]) * dx + (z - a[2]) * dz) / lengthSquared, 0, 1) : 0;
      best = Math.min(best, (x - a[0] - dx * t) ** 2 + (z - a[2] - dz * t) ** 2);
    }
    return Math.sqrt(best);
  }
  function clearForPlanting(x, z, radius, tall = false) {
    if (worldClearance(x, z) < halfWidth + radius + 2.1 ||
        pitClearance(x, z) < (track.pit.halfWidth || 5.5) + radius + 2.1 || inBay(x, z, radius + 3)) return false;
    if (tall && exclusionZones.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r + radius)) return false;
    for (const obstacle of landscapeObstacles) {
      const dx = x - obstacle.x, dz = z - obstacle.z;
      const localX = dx * obstacle.c - dz * obstacle.s, localZ = dx * obstacle.s + dz * obstacle.c;
      const ex = Math.max(0, Math.abs(localX) - obstacle.halfWidth);
      const ez = Math.max(0, Math.abs(localZ) - obstacle.halfDepth);
      if (ex * ex + ez * ez < (radius + 0.9) ** 2) return false;
    }
    return true;
  }
  function recordPlanting(x, z, radius, tall = false) {
    plantingFootprints.push({ x, z, radius, tall });
  }
  function finalizePools() {
    // Flatten static local transforms into a few world-space instance batches.
    // Landmark/garage marker groups remain inspectable, while moving wheel and crew
    // batches stay under their animated parents. This avoids a draw call per house.
    group.updateMatrixWorld(true);
    const worldToGroup = new THREE.Matrix4().copy(group.matrixWorld).invert();
    const merged = new Map();
    for (const source of pools.values()) {
      let ancestor = source.parent, dynamic = false;
      while (ancestor && ancestor !== group) {
        if (ancestor.userData.sgDynamic) { dynamic = true; break; }
        ancestor = ancestor.parent;
      }
      const parent = dynamic ? source.parent : group;
      for (const item of source.entries) {
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(item.pitch, item.yaw, item.roll, 'YXZ');
        dummy.scale.set(item.sx, item.sy, item.sz); dummy.updateMatrix();
        const matrix = dummy.matrix.clone();
        if (!dynamic) matrix.premultiply(source.parent.matrixWorld).premultiply(worldToGroup);
        const cellSize = source.parent.userData.spatialBatchCell || 0;
        const cell = cellSize ? Math.floor(matrix.elements[12] / cellSize) + '_' + Math.floor(matrix.elements[14] / cellSize) : '';
        const key = parent.uuid + '/' + source.geometry.uuid + '/' + source.material.uuid + '/' + cell;
        let destination = merged.get(key);
        if (!destination) {
          destination = { geometry: source.geometry, material: source.material, parent, entries: [], sources: new Set(), cell };
          merged.set(key, destination);
        }
        destination.sources.add(source.parent.name);
        destination.entries.push({ ...item, matrix });
      }
    }
    for (const pool of merged.values()) {
      let geometry = pool.geometry;
      if (pool.material.userData.windowScale) {
        geometry = keepGeometry(geometry.clone());
        const repeats = new Float32Array(pool.entries.length * 2);
        pool.entries.forEach((item, i) => {
          repeats[i * 2] = Math.max(0.3, Math.max(item.sx, item.sz) / 24);
          repeats[i * 2 + 1] = Math.max(0.15, item.sy / 48);
        });
        geometry.setAttribute('aWindowScale', new THREE.InstancedBufferAttribute(repeats, 2));
      }
      const batched = new THREE.InstancedMesh(geometry, pool.material, pool.entries.length);
      batched.name = pool.parent.name + '_' + pool.material.name + '_Batch' + (pool.cell ? '_' + pool.cell : '');
      batched.userData.sourceGroups = [...pool.sources];
      for (let i = 0; i < pool.entries.length; i++) {
        const item = pool.entries[i];
        batched.setMatrixAt(i, item.matrix);
        batched.setColorAt(i, mutableColor.set(item.color));
      }
      batched.instanceMatrix.needsUpdate = true;
      if (batched.instanceColor) batched.instanceColor.needsUpdate = true;
      batched.computeBoundingSphere();
      const distantGeometry = landscapeLodGeometries.get(geometry);
      if (distantGeometry) landscapeLodBatches.push({
        mesh: batched, near: geometry, far: distantGeometry,
        x: batched.boundingSphere.center.x, z: batched.boundingSphere.center.z,
        radius: batched.boundingSphere.radius
      });
      pool.parent.add(batched);
    }
    pools.clear();
  }

  // Main road, painted margins, repeated kerbs, and physical-looking catch fences.
  const roadSegments = Math.min(1800, Math.max(700, track.n));
  ribbon(u => track.sample(u), roadSegments, halfWidth, -halfWidth, 0.025, roadMaterial, 'SG_Wet_Asphalt', track.length, true);
  for (const side of [-1, 1]) {
    ribbon(u => track.sample(u), roadSegments, side * (halfWidth + 1.4), side * (halfWidth + 5.4), -0.02,
      sidewalkMaterial, 'SG_Trackside_Pavement_' + side, track.length, true);
    ribbon(u => track.sample(u), roadSegments, side * (halfWidth - 0.45), side * (halfWidth - 0.65), 0.05,
      paint, 'SG_Edge_Line_' + side, track.length, true);
  }
  const terrain = mesh(new THREE.PlaneGeometry(4000, 3600), standard('SG_Urban_Ground', {
    color: 0x172c2b, vertexColors: false, roughness: 1
  }), 'SG_City_Ground');
  terrain.rotation.x = -Math.PI / 2; terrain.position.y = -0.8;
  const pitSpan = 1 - track.pit.entry + track.pit.exit;
  const inPitOpening = u => {
    const d = wrap(u - track.pit.entry);
    return d < pitSpan && (d < 0.031 || d > pitSpan - 0.032);
  };
  const fencePositions = [], fenceUv = [], fenceIndices = [];
  function fencePanel(a, b, side) {
    const left = offset(a, side * (halfWidth + 0.7)), right = offset(b, side * (halfWidth + 0.7));
    const base = fencePositions.length / 3, length = Math.hypot(left.x - right.x, left.z - right.z);
    fencePositions.push(left.x, a.y + 1.35, left.z, right.x, b.y + 1.35, right.z,
      right.x, b.y + 4.9, right.z, left.x, a.y + 4.9, left.z);
    fenceUv.push(0, 0, length / 3.3, 0, length / 3.3, 1.8, 0, 1.8);
    fenceIndices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const furnitureCount = Math.ceil(track.length / 8);
  for (let i = 0; i < furnitureCount; i++) {
    const u = i / furnitureCount, pose = track.sample(u), yaw = Math.atan2(pose.dx, pose.dz);
    for (const side of [-1, 1]) {
      if (side === 1 && inPitOpening(u)) continue;
      const p = offset(pose, side * (halfWidth + 0.6));
      box(1.2, 1.3, track.length / furnitureCount + 0.12, p.x, pose.y + 0.65, p.z,
        i % 12 < 6 ? 0x9babb3 : 0x287c8e, stone, yaw);
      box(0.14, 0.15, track.length / furnitureCount + 0.05, p.x, pose.y + 1.33, p.z,
        0xc9dbdf, metal, yaw);
      if (i % 2 === 0) {
        pole(0.07, 3.75, p.x, pose.y + 3.15, p.z, 0x7e9daa);
        fencePanel(pose, track.sample((i + 2) / furnitureCount), side);
      }
    }
  }
  const fenceGeometry = new THREE.BufferGeometry();
  fenceGeometry.setAttribute('position', new THREE.Float32BufferAttribute(fencePositions, 3));
  fenceGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(fenceUv, 2));
  fenceGeometry.setIndex(fenceIndices); fenceGeometry.computeVertexNormals();
  const catchFences = mesh(fenceGeometry, fenceMaterial, 'SG_Catch_Fences');
  detailGroups.push(catchFences);
  const kerbCount = Math.ceil(track.length / 3.8);
  for (let i = 0; i < kerbCount; i++) {
    const u = i / kerbCount, pose = track.sample(u), yaw = Math.atan2(pose.dx, pose.dz);
    for (const side of [-1, 1]) {
      if (side === 1 && inPitOpening(u)) continue;
      const p = offset(pose, side * (halfWidth - 0.7));
      box(1.25, 0.12, track.length / kerbCount + 0.03, p.x, pose.y + 0.025, p.z,
        i % 2 ? 0xc7d5d4 : 0xa72b3e, paint, yaw);
    }
  }
  const lamps = Math.floor(track.length / 34);
  for (let i = 0; i < lamps; i++) {
    const pose = track.sample(i / lamps), side = i % 2 ? 1 : -1;
    const p = offset(pose, side * (halfWidth + 3.8)), yaw = Math.atan2(pose.dx, pose.dz);
    pole(0.13, 11.8, p.x, pose.y + 5.9, p.z, 0x7e929d);
    const arm = offset(pose, side * (halfWidth + 1.1));
    box(6.3, 0.2, 0.22, arm.x, pose.y + 11.7, arm.z, 0xa2b4b9, metal, yaw);
    const head = offset(pose, side * (halfWidth - 1.6));
    box(1.7, 0.13, 1.1, head.x, pose.y + 11.55, head.z, 0xdde9e9, emissive, yaw);
    const reflection = offset(pose, side * 4.9);
    instance(unitPlane, reflectionMaterial, reflection.x, pose.y + 0.065, reflection.z,
      6.8, 23, 1, i % 7 ? 0x8ebeca : 0xfbdca7, yaw, group, -Math.PI / 2);
    instance(unitPlane, haloMaterial, head.x, pose.y + 11.4, head.z,
      3.7, 3.7, 1, 0xc8e6ee, yaw + Math.PI / 2);
    stats.lamps++;
  }
  const start = track.sample(0), startYaw = Math.atan2(start.dx, start.dz);
  for (let row = 0; row < 2; row++) for (let col = 0; col < 12; col++) {
    const p = track.sample((row * 1.6 - 1.6) / track.length, (col - 5.5) * (halfWidth * 2 / 12));
    box(halfWidth * 2 / 12, 0.05, 1.6, p.x, p.y + 0.065, p.z, (row + col) % 2 ? 0x111c27 : 0xdce8e7, paint, startYaw);
  }
  for (let row = 0; row < 6; row++) for (const side of [-1, 1]) {
    const progress = -(18 + row * 18 + (side > 0 ? 3 : 0)) / track.length;
    const p = track.sample(progress, side * 4.6), yaw = Math.atan2(p.dx, p.dz);
    box(4.7, 0.025, 0.16, p.x, p.y + 0.055, p.z, 0xe0dfb8, paint, yaw);
    for (const edge of [-1, 1]) {
      const q = offset(p, edge * 2.35);
      box(0.14, 0.025, 7, q.x - p.dx * 3.5, p.y + 0.055, q.z - p.dz * 3.5, 0xe0dfb8, paint, yaw);
    }
  }
  function gantry(progress, textIndex, color = 0x57d4d4) {
    const p = track.sample(progress), yaw = Math.atan2(p.dx, p.dz);
    for (const side of [-1, 1]) {
      const q = offset(p, side * (halfWidth + 1.9));
      box(0.65, 11.8, 0.65, q.x, p.y + 5.9, q.z, 0x6c8491, metal, yaw);
    }
    box(halfWidth * 2 + 4.8, 1, 1.4, p.x, p.y + 11.5, p.z, 0x193447, metal, yaw);
    sign(textIndex, halfWidth * 1.8, 2.9, p.x - p.dx * 0.8, p.y + 10.2, p.z - p.dz * 0.8, yaw + Math.PI);
    box(halfWidth * 2 + 3.5, 0.12, 0.2, p.x, p.y + 12.06, p.z, color, emissive, yaw);
  }
  gantry(0.0025, 0, 0xe9c57e);
  gantry(0.4, 8);
  gantry(0.75, 1);
  for (const corner of (track.turns || []).filter((_, i) => [0, 3, 6, 9, 12, 15, 18].includes(i)).map(turn => turn.progress)) {
    for (let i = 0; i < 3; i++) {
      const p = track.sample(corner - (150 - i * 50) / track.length, -(halfWidth + 1.5));
      sign(5 + i, 2.4, 3, p.x, p.y + 3.6, p.z, Math.atan2(p.dx, p.dz) + Math.PI);
    }
  }
  // Every turn has conspicuous chevrons facing the approach, including turn one.
  for (const corner of track.turns || []) {
    const before = track.sample(corner.progress - 28 / track.length);
    const after = track.sample(corner.progress + 28 / track.length);
    const cross = before.dx * after.dz - before.dz * after.dx;
    const outside = cross < 0 ? 1 : -1;
    const yaw = Math.atan2(before.dx, before.dz) + Math.PI;
    for (let i = 0; i < 3; i++) {
      const p = track.sample(corner.progress + (i * 6 - 2) / track.length, outside * (halfWidth + 1.4));
      sign(cross < 0 ? 12 : 13, 4.9, 1.9, p.x, p.y + 2.8, p.z, yaw);
    }
  }

  // A pit road with a separate entrance, working stop box, garages and hospitality floor.
  const pit = track.pit;
  ribbon(u => pit.sample(u), 240, 5.5, -5.5, 0.04, roadMaterial, 'SG_Pit_Road', pit.length);
  for (const side of [-1, 1]) ribbon(u => pit.sample(u), 240, side * 5.2, side * 5.4, 0.06,
    paint, 'SG_Pit_Edge_' + side, pit.length);
  for (let i = 0; i < 70; i++) {
    const u = i / 69, p = pit.sample(u), yaw = Math.atan2(p.dx, p.dz);
    if (u > 0.13 && u < 0.86) {
      const q = offset(p, -6.2);
      box(0.8, 1.15, pit.length / 69 + 0.1, q.x, p.y + 0.58, q.z, 0x338b96, stone, yaw);
    }
    if (i % 3 === 0 && u < 0.95) box(0.2, 0.025, 3.8, p.x, p.y + 0.075, p.z, 0xe4bf64, paint, yaw);
  }
  const pitEntry = pit.sample(0.08);
  sign(2, 8, 3.1, pitEntry.x, pitEntry.y + 5.7, pitEntry.z, Math.atan2(pitEntry.dx, pitEntry.dz) + Math.PI);
  const pitExit = pit.sample(0.86);
  sign(4, 8, 2.5, pitExit.x, pitExit.y + 4.7, pitExit.z, Math.atan2(pitExit.dx, pitExit.dz) + Math.PI);
  const pitGroup = namedGroup('SG_Pit_Garages');
  for (let i = 0; i < 8; i++) {
    const p = pit.sample(0.25 + i * 0.064);
    const n = normal(p), yaw = Math.atan2(-n.x, -n.z);
    const g = new THREE.Group(); g.name = 'SG_Garage_' + (i + 1);
    g.position.set(p.x + n.x * 15.4, p.y, p.z + n.z * 15.4); g.rotation.y = yaw; pitGroup.add(g);
    reserveLandscapeSpace(g.position.x, g.position.z, 19.3, 18.6, yaw);
    const teamColor = [0x59d4dc, 0xdd575c, 0xe8c967, 0x6baad7, 0x9381bb, 0x69b4a0, 0xd79862, 0x8ea5bd][i];
    box(17.8, 0.15, 17, 0, 0, 0, 0x81929c, stone, 0, g);
    box(17.8, 9.4, 0.65, 0, 4.7, -8, 0x203948, stone, 0, g);
    for (const side of [-1, 1]) box(0.6, 9.4, 16.5, side * 8.8, 4.7, 0, 0x526b79, metal, 0, g);
    box(18.5, 0.6, 17.8, 0, 9.5, 0, 0x859ba4, metal, 0, g);
    box(18, 3.2, 16.5, 0, 11.4, 0, 0x91a9b0, glass, 0, g);
    box(18.7, 0.45, 18, 0, 13.25, 0, 0x243f4c, metal, 0, g);
    box(18, 0.15, 0.18, 0, 9.16, 8.9, teamColor, emissive, 0, g);
    box(16, 0.12, 0.2, 0, 5.8, -7.6, 0xb8d8d6, emissive, 0, g);
    for (const x of [-5.5, 0, 5.5]) box(0.45, 0.08, 9.5, x, 9.1, 0, 0xbadbdc, emissive, 0, g);
    box(4, 1.7, 1.3, -5, 0.9, -5.9, teamColor, metal, 0, g);
    box(2.8, 2.5, 0.8, 4.8, 1.3, -6.8, 0x172d3a, metal, 0, g);
    for (let j = 0; j < 3; j++) {
      instance(unitCylinder, stone, 6.6, 0.35 + j * 0.48, 4.6, 0.82, 0.43, 0.82, 0x111b25, 0, g);
    }
    const frontX = g.position.x + Math.sin(yaw) * 8.94, frontZ = g.position.z + Math.cos(yaw) * 8.94;
    sign(14 + i, 14, 2, frontX, p.y + 7.8, frontZ, yaw);
  }
  const stop = pit.sample(pit.stopProgress ?? 0.51);
  const stopYaw = Math.atan2(stop.dx, stop.dz);
  for (const lane of [-2.8, 2.8]) {
    const p = offset(stop, lane);
    box(0.2, 0.035, 9.5, p.x, p.y + 0.1, p.z, 0xf2c45b, paint, stopYaw);
  }
  for (const d of [-4.75, 4.75]) box(5.8, 0.035, 0.2, stop.x + stop.dx * d, stop.y + 0.1, stop.z + stop.dz * d, 0xf2c45b, paint, stopYaw);
  const serviceGantry = offset(stop, 5.5);
  pole(0.12, 4.8, serviceGantry.x, stop.y + 2.4, serviceGantry.z, 0xd8bd72);
  box(6.6, 0.16, 0.2, stop.x + normal(stop).x * 2.4, stop.y + 4.8, stop.z + normal(stop).z * 2.4, 0xe3c274, metal, stopYaw);
  sign(3, 4.2, 1.2, stop.x, stop.y + 5.1, stop.z, stopYaw + Math.PI);
  const crew = namedGroup('SG_Pit_Crew', stop.x, stop.y, stop.z, stopYaw);
  crew.userData.sgDynamic = true;
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1, z = [-3.1, 0, 3.1][i % 3], x = side * 3.8;
    box(0.72, 1.05, 0.5, x, 1.25, z, 0x4ebec9, stone, 0, crew);
    sphere(0.32, x, 2.02, z, 0xf0cf83, metal, crew);
    for (const s of [-1, 1]) {
      box(0.24, 0.8, 0.27, x + s * 0.2, 0.45, z, 0x1a2b38, stone, 0, crew);
      box(0.2, 0.68, 0.22, x + s * 0.48, 1.18, z + 0.18, 0x65c7cc, stone, 0, crew, -0.45);
    }
  }
  const pitLamp = new THREE.PointLight(0xc8e5ee, 190, 70, 1.65);
  pitLamp.name = 'SG_Pit_Service_Light'; pitLamp.position.set(stop.x, stop.y + 8, stop.z);
  group.add(pitLamp);

  // Buildings share a single window atlas and instance their walls and roof furniture.
  function building(x, z, w, d, height, yaw = 0, color = 0x90a7b3, parent = group) {
    reserveLandscapeSpace(x, z, w + 1.2, d + 1.2, yaw);
    box(w, height, d, x, height / 2, z, color, glass, yaw, parent);
    box(w + 0.7, 0.8, d + 0.7, x, height + 0.4, z, 0x526775, metal, yaw, parent);
    box(w * 0.6, 2.6, d * 0.6, x, height + 2.1, z, 0x213d4e, stone, yaw, parent);
    stats.buildings++;
  }
  const skyline = namedGroup('SG_City_Skyline');
  for (let i = 0; i < 210; i++) {
    const x = bounds.minX - 285 + random() * (bounds.maxX - bounds.minX + 570);
    const z = bounds.minZ - 230 + random() * (bounds.maxZ - bounds.minZ + 460);
    const w = 13 + random() * 26, d = 14 + random() * 27;
    if (!canPlace(x, z, Math.hypot(w, d) * 0.55 + 6)) continue;
    const centerDistance = Math.hypot(x - 40, z + 140);
    const height = (z > 280 && x < -320 ? 70 : 24) + random() * (centerDistance > 500 ? 125 : 74);
    building(x, z, w, d, height, (Math.round(random() * 3) * Math.PI) / 2,
      [0x9aa9ae, 0x6c9baa, 0x9aa8c2, 0xafaa9f][i % 4], skyline);
    if (i % 5 === 0) pole(0.2, 13, x, height + 9.5, z, 0x638791, skyline);
  }
  // A few composed skyline clusters give recognisable silhouettes instead of random boxes.
  for (const [x, z, h, w, d] of [[-700, 320, 185, 45, 42], [-620, 420, 158, 36, 34], [-670, 505, 215, 39, 35],
    [-780, 410, 142, 31, 48], [730, -360, 150, 35, 35], [810, -240, 170, 42, 32], [60, -615, 132, 33, 31]]) {
    if (!canPlace(x, z, Math.hypot(w, d) * 0.55)) continue;
    building(x, z, w, d, h, 0, 0x9bb2bd, skyline);
    box(w * 0.63, 6, d * 0.65, x, h + 4, z, 0xbad8de, metal);
    box(w * 0.66, 0.16, d * 0.68, x, h + 7.1, z, 0x64c4d0, emissive);
  }
  const shops = namedGroup('SG_Street_Shophouses');
  const shopColors = [0xa8b6a7, 0xc3a28f, 0x8fb3b2, 0xbdba9d, 0xb39ba8, 0x9ea7b8];
  for (let i = 0; i < 70; i++) {
    const u = 0.14 + (i / 70) * 0.57, p = track.sample(u), side = i % 2 ? 1 : -1;
    const near = offset(p, side * (halfWidth + 22));
    if (!canPlace(near.x, near.z, 10.5)) continue;
    const yaw = Math.atan2(-p.dz * -side, p.dx * -side);
    const height = 9.8 + (i % 3) * 1.6;
    const parent = new THREE.Group(); parent.position.set(near.x, 0, near.z); parent.rotation.y = yaw;
    parent.name = 'SG_Shophouse_Row_' + i; shops.add(parent);
    reserveLandscapeSpace(near.x + Math.sin(yaw) * 0.55, near.z + Math.cos(yaw) * 0.55, 11.2, 17.4, yaw);
    box(9.8, height, 14, 0, height / 2, 0, shopColors[i % shopColors.length], stone, 0, parent);
    instance(roofGeometry, stone, 0, height + 0.2, 0, 10.8, 2.6, 15.2, 0x784c48, 0, parent);
    box(10.5, 0.2, 1.7, 0, 4.1, 7.45, 0xc4c6b6, stone, 0, parent);
    for (const x of [-3.2, 0, 3.2]) {
      box(1.8, 2.9, 0.1, x, 6.8, 7.08, 0xc4d9ca, emissive, 0, parent);
      box(2.5, 0.14, 0.55, x, 5.25, 7.25, 0xc9c4a6, stone, 0, parent);
      pole(0.14, 3.8, x, 1.9, 8, 0xc8c0a7, parent);
    }
    box(7.5, 2.8, 0.15, 0, 1.6, 7.1, 0x183345, metal, 0, parent);
    box(8.8, 0.42, 0.18, 0, 3.5, 8.2, i % 2 ? 0x4fc4ca : 0xd7b977, emissive, 0, parent);
    stats.shophouses++;
  }

  // Iconic three-tower skypark. This is an original stylised architectural model.
  const skypark = namedGroup('SG_Marina_Skypark', 335, 0, 165, -0.17);
  reserveLandscapeSpace(335, 165, 186, 48, -0.17);
  for (let i = -1; i <= 1; i++) {
    const x = i * 42;
    box(26, 116, 29, x, 58, 0, 0xacbac1, glass, 0, skypark);
    box(8, 113, 31, x - 13.5, 56.5, 0, 0x8b9ea4, stone, 0, skypark, 0, -0.035);
    box(0.55, 115, 0.7, x + 12.6, 57.5, 14.6, 0xb5e2df, emissive, 0, skypark);
    for (let j = 1; j < 9; j++) box(27, 0.8, 30, x, j * 13, 0, 0x70828a, metal, 0, skypark);
    stats.buildings++;
  }
  const boatShape = new THREE.Shape();
  boatShape.moveTo(-83, 0); boatShape.bezierCurveTo(-74, -14, 66, -15, 84, -3);
  boatShape.quadraticCurveTo(95, 3, 79, 12); boatShape.bezierCurveTo(37, 18, -68, 15, -83, 0);
  const boatGeometry = new THREE.ExtrudeGeometry(boatShape, { depth: 4.3, bevelEnabled: true, bevelSize: 1.3, bevelThickness: 1, bevelSegments: 2, steps: 1, curveSegments: 12 });
  boatGeometry.rotateX(-Math.PI / 2);
  const boat = mesh(boatGeometry, standard('SG_Skypark_Hull', { color: 0xcbd0c1, vertexColors: false, metalness: 0.4, roughness: 0.36, envMap: environment }), 'SG_Skypark_Deck', skypark);
  boat.position.y = 117;
  box(140, 0.2, 12, 0, 122.6, -1, 0x264c44, planted, 0, skypark);
  box(95, 0.12, 5, 1, 122.85, 6.5, 0x58becb, emissive, 0, skypark);
  box(151, 0.35, 0.3, 0, 120.8, 12.9, 0xe9c48a, emissive, 0, skypark);
  for (let i = 0; i < 14; i++) {
    pole(0.12, 3.4, -66 + i * 10, 124.5, -6, 0x6b6b4c, skypark);
    sphere(1.3, -66 + i * 10, 126.5, -6, 0x2c6d55, planted, skypark, 1.6, 0.5, 1.6);
  }
  sign(9, 21, 3.3, 335, 10, 188, 0);

  // The observation wheel has a slow rotating rim and upright-looking rounded capsules.
  const flyer = namedGroup('SG_Singapore_Flyer', 435, 0, 25, -0.34);
  reserveLandscapeSpace(435, 25, 112, 47, -0.34);
  box(58, 5, 37, 0, 2.5, 0, 0x233e4d, glass, 0, flyer);
  box(63, 0.6, 41, 0, 5.3, 0, 0x839b9e, metal, 0, flyer);
  for (const x of [-22, 22]) {
    pole(1.3, 65, x * 0.5, 34, 0, 0xc7d2cf, flyer, x > 0 ? 0.35 : -0.35);
    pole(0.8, 58, x * 0.55, 31, 8, 0xa1b7bc, flyer, x > 0 ? 0.3 : -0.3);
  }
  const wheel = new THREE.Group(); wheel.name = 'SG_Flyer_Rotating_Wheel'; wheel.position.y = 59; flyer.add(wheel);
  wheel.userData.sgDynamic = true;
  mesh(new THREE.TorusGeometry(49, 0.7, 6, 96), emissive, 'SG_Flyer_Lit_Rim', wheel);
  const innerRim = mesh(new THREE.TorusGeometry(45.7, 0.45, 5, 88), metal, 'SG_Flyer_Inner_Rim', wheel);
  innerRim.material = metal;
  const spokes = [];
  for (let i = 0; i < 28; i++) {
    const a = i * TAU / 28, x = Math.cos(a) * 49, y = Math.sin(a) * 49;
    spokes.push(0, 0, 0, x, y, 0);
    sphere(2.4, x, y, 0, 0xabcbd5, glass, wheel, 1.65, 0.9, 0.8);
  }
  const spokeGeometry = keepGeometry(new THREE.BufferGeometry());
  spokeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(spokes, 3));
  const spokeMaterial = keepMaterial(new THREE.LineBasicMaterial({ color: 0x96cad4, transparent: true, opacity: 0.72 }));
  const spokesMesh = new THREE.LineSegments(spokeGeometry, spokeMaterial); wheel.add(spokesMesh);
  sphere(3.3, 0, 59, 0, 0xd4eceb, emissive, flyer);
  sign(10, 30, 4, 435, 8.5, 47, -0.34);

  // Lotus-inspired waterfront pavilion.
  const arts = namedGroup('SG_ArtScience_Garden', 238, 0, 105, 0.2);
  reserveLandscapeSpace(238, 105, 66, 66, 0.2);
  instance(unitCylinder, metal, 0, 1.4, 0, 32, 2.8, 28, 0x456976, 0, arts);
  instance(unitCylinder, glass, 0, 7, 0, 13, 12, 13, 0xbbc5c6, 0, arts);
  const petalPositions = [], petalIndices = [];
  for (let petal = 0; petal < 10; petal++) {
    const angle = petal * TAU / 10, base = petalPositions.length / 3, rows = 8, cols = 5;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const u = i / rows, v = j / cols * 2 - 1;
      const radius = 5 + 24 * u, spread = (3 + 5 * Math.sin(u * Math.PI * 0.8)) * v;
      const x = radius * Math.cos(angle) - spread * Math.sin(angle);
      const z = radius * Math.sin(angle) + spread * Math.cos(angle);
      const y = 8 + 20 * u * u + 3.3 * v * v * u;
      petalPositions.push(x, y, z);
      if (i < rows && j < cols) {
        const k = base + i * (cols + 1) + j;
        petalIndices.push(k, k + 1, k + cols + 1, k + 1, k + cols + 2, k + cols + 1);
      }
    }
  }
  const petalGeometry = new THREE.BufferGeometry();
  petalGeometry.setAttribute('position', new THREE.Float32BufferAttribute(petalPositions, 3));
  petalGeometry.setIndex(petalIndices); petalGeometry.computeVertexNormals();
  mesh(petalGeometry, standard('SG_Lotus_Petals', { color: 0xd3d7ca, vertexColors: false, roughness: 0.4, metalness: 0.16, side: THREE.DoubleSide, emissive: 0x1b2529 }), 'SG_Lotus_Pavilion', arts);
  sign(13, 17, 2.7, 237, 4.5, 140, 0.2);

  const domes = namedGroup('SG_Esplanade_Domes', -175, 0, -175, 0.2);
  reserveLandscapeSpace(-175, -175, 156, 64, 0.2);
  const domeMaterial = standard('SG_Dome_Skin', { color: 0x8ca79f, vertexColors: false, metalness: 0.6, roughness: 0.48, emissive: 0x123b3a });
  const domeLineMaterial = keepMaterial(new THREE.LineBasicMaterial({ color: 0x2a4f53, transparent: true, opacity: 0.65 }));
  for (const x of [-37, 37]) {
    const geometry = new THREE.SphereGeometry(1, 24, 14, 0, TAU, 0, Math.PI / 2);
    const dome = mesh(geometry, domeMaterial, 'SG_Esplanade_Dome', domes);
    dome.position.set(x, 2, 0); dome.scale.set(38, 24, 28);
    const lines = new THREE.LineSegments(keepGeometry(new THREE.WireframeGeometry(geometry)), domeLineMaterial);
    lines.position.copy(dome.position); lines.scale.copy(dome.scale); domes.add(lines); detailGroups.push(lines);
    box(78, 3, 60, x, 1.4, 0, 0x8e9b97, stone, 0, domes);
    box(69, 0.18, 0.3, x, 3.1, 29.8, 0xe4c89b, emissive, 0, domes);
  }
  const civic = namedGroup('SG_Civic_Hotel', -407, 0, 120, -0.28);
  reserveLandscapeSpace(-407, 120, 102, 57, -0.28);
  box(93, 22, 46, 0, 11, 0, 0xb5b8a7, stone, 0, civic);
  box(98, 1.4, 50, 0, 22.7, 0, 0xc2c1ab, stone, 0, civic);
  box(75, 1.3, 36, 0, 24.1, 0, 0x697d70, metal, 0, civic);
  for (let col = 0; col < 18; col++) {
    const x = -42 + col * 4.94;
    pole(0.45, 8.3, x, 4.2, 24.3, 0xc9cab4, civic);
    for (const row of [10.3, 15.3, 20]) box(1.9, 2.8, 0.12, x, row, 23.1, col % 4 ? 0xcab47b : 0x5b797d, emissive, 0, civic);
  }
  box(99, 0.65, 4.5, 0, 8.7, 24.3, 0xd2ccb2, stone, 0, civic);
  box(100, 0.2, 0.2, 0, 24.9, 25.2, 0xe9c685, emissive, 0, civic);

  // Promenade and twin-helix footbridge frame the water from the racing circuit.
  const promenadeSample = u => {
    const a = u * TAU, dx = -Math.sin(a) * bay.rx, dz = Math.cos(a) * bay.rz, length = Math.hypot(dx, dz);
    return { x: bay.x + Math.cos(a) * (bay.rx + 5), y: -0.16, z: bay.z + Math.sin(a) * (bay.rz + 5), dx: dx / length, dz: dz / length };
  };
  ribbon(promenadeSample, 220, 3, -3, 0, sidewalkMaterial, 'SG_Waterfront_Promenade', 1450, true);
  for (let i = 0; i < 85; i++) {
    const p = promenadeSample(i / 85), yaw = Math.atan2(p.dx, p.dz);
    pole(0.055, 1.2, p.x, 0.48, p.z, 0x82a3ae);
    box(0.08, 0.08, 17.6, p.x, 1.1, p.z, 0xb2dbd8, emissive, yaw);
  }
  const bridge = namedGroup('SG_Helix_Footbridge', 290, 0, 32, -0.28);
  reserveLandscapeSpace(290, 32, 12, 98, -0.28);
  box(7.6, 1.1, 92, 0, 4.9, 0, 0x62828f, metal, 0, bridge);
  const helixPositions = [];
  for (let strand = 0; strand < 2; strand++) for (let i = 0; i < 120; i++) {
    const t = i / 120, t2 = (i + 1) / 120, a = t * TAU * 4 + strand * Math.PI, b = t2 * TAU * 4 + strand * Math.PI;
    helixPositions.push(Math.cos(a) * 5.6, 8.8 + Math.sin(a) * 4.2, t * 94 - 47,
      Math.cos(b) * 5.6, 8.8 + Math.sin(b) * 4.2, t2 * 94 - 47);
  }
  const helixGeometry = keepGeometry(new THREE.BufferGeometry());
  helixGeometry.setAttribute('position', new THREE.Float32BufferAttribute(helixPositions, 3));
  const helixMaterial = keepMaterial(new THREE.LineBasicMaterial({ color: 0x87d5dd, toneMapped: false }));
  bridge.add(new THREE.LineSegments(helixGeometry, helixMaterial));

  // Trackside grandstand: seats and people are batched rather than individual characters.
  const stand = namedGroup('SG_Pit_Grandstand');
  const crowdPositions = [], crowdColors = [];
  for (let section = 0; section < 10; section++) {
    const p = track.sample((section * 20 - 90) / track.length), yaw = Math.atan2(p.dx, p.dz);
    for (let row = 0; row < 6; row++) {
      const q = offset(p, -(halfWidth + 7 + row * 2.7));
      box(2.8, 0.65 + row * 0.9, 18.4, q.x, row * 0.45 + 0.3, q.z, 0x546b7b, stone, yaw, stand);
      box(1.8, 0.18, 17.8, q.x, row * 0.9 + 0.85, q.z, row % 2 ? 0x306d8f : 0x8b5360, stone, yaw, stand);
      for (let person = 0; person < 20; person++) {
        const along = -8.2 + person * 0.86;
        crowdPositions.push(q.x + p.dx * along, row * 0.9 + 1.6, q.z + p.dz * along);
        mutableColor.set([0x9cb8c2, 0xc99c80, 0x75a7bb, 0xcac49e, 0x7c839a][(section + row + person) % 5]);
        crowdColors.push(mutableColor.r, mutableColor.g, mutableColor.b);
      }
    }
    const back = offset(p, -(halfWidth + 23));
    for (const d of [-8.3, 8.3]) pole(0.21, 12.7, back.x + p.dx * d, 6.3, back.z + p.dz * d, 0x71919e, stand);
    const roof = offset(p, -(halfWidth + 15.8));
    reserveLandscapeSpace(roof.x, roof.z, 22, 20.5, yaw);
    box(20, 0.45, 19.5, roof.x, 12.65, roof.z, 0x284e62, metal, yaw, stand, 0, 0.06);
    box(0.2, 0.12, 18.7, roof.x - normal(p).x * 9.5, 12.5, roof.z - normal(p).z * 9.5, 0x92d3da, emissive, yaw, stand);
  }
  const crowdGeometry = keepGeometry(new THREE.BufferGeometry());
  crowdGeometry.setAttribute('position', new THREE.Float32BufferAttribute(crowdPositions, 3));
  crowdGeometry.setAttribute('color', new THREE.Float32BufferAttribute(crowdColors, 3));
  const crowdMaterial = keepMaterial(new THREE.PointsMaterial({ size: 1.05, vertexColors: true, map: glowTexture, transparent: true, alphaTest: 0.12, depthWrite: false }));
  const crowd = new THREE.Points(crowdGeometry, crowdMaterial); crowd.name = 'SG_Grandstand_Crowd'; stand.add(crowd);

  // Tropical planting uses a few shared meshes, with full canopy clearance from
  // the roads, pit lane and the real building/garage/grandstand footprints above.
  const landscape = namedGroup('SG_Tropical_Landscape');
  // A city-wide instance bound submits every tree even when most are behind the
  // camera. Local cells let the renderer cull whole off-camera planting pockets.
  landscape.userData.spatialBatchCell = 220;
  const leafGeometry = (() => {
    const positions = [], indices = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, width = Math.sin(t * Math.PI) * 0.65;
      positions.push(-width, Math.sin(t * Math.PI) * 1.5 - t * t * 1.8, t * 5.3,
        width, Math.sin(t * Math.PI) * 1.5 - t * t * 1.8, t * 5.3);
      if (i < 8) { const k = i * 2; indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices); geometry.computeVertexNormals(); return keepGeometry(geometry);
  })();
  const leaves = standard('SG_Palm_Fronds', {
    side: THREE.DoubleSide, roughness: 0.85, emissive: 0x173d28, emissiveIntensity: 0.3
  });
  const foliageMaterial = standard('SG_Tropical_Leaf_Canopies', {
    roughness: 0.88, metalness: 0, emissive: 0x23492f, emissiveIntensity: 0.34
  });
  const barkMaterial = standard('SG_Tropical_Bark', { roughness: 1, metalness: 0 });
  const flowerMaterial = standard('SG_Tropical_Flowers', {
    roughness: 0.78, metalness: 0, emissive: 0x3e2624, emissiveIntensity: 0.32
  });
  const canopyGeometry = keepGeometry(new THREE.IcosahedronGeometry(1, 1));
  const canopyVertices = canopyGeometry.attributes.position;
  for (let i = 0; i < canopyVertices.count; i++) {
    const x = canopyVertices.getX(i), y = canopyVertices.getY(i), z = canopyVertices.getZ(i);
    const ripple = 1 + 0.065 * Math.sin(x * 8 + y * 7 + z * 6) + 0.035 * Math.cos(y * 11 - z * 9);
    canopyVertices.setXYZ(i, x * ripple, y * ripple, z * ripple);
  }
  canopyGeometry.computeVertexNormals(); canopyGeometry.computeBoundingSphere();
  const shrubGeometry = keepGeometry(new THREE.IcosahedronGeometry(1, 0));
  landscapeLodGeometries.set(canopyGeometry, shrubGeometry);
  // Branch ends sit inside other branches, leaves or soil; hidden caps add no
  // visible detail. Garden islands need only their upward-facing surface.
  const trunkGeometry = keepGeometry(new THREE.CylinderGeometry(0.58, 1, 1, 5, 1, true));
  const gardenDisk = keepGeometry(new THREE.CircleGeometry(1, 10));
  gardenDisk.rotateX(-Math.PI / 2);
  const flowerGeometry = keepGeometry(new THREE.OctahedronGeometry(1, 0));
  const leafColors = [0x619565, 0x4f8658, 0x72a06b, 0x3c7b51, 0x699b60, 0x487d59];
  const flowerColors = [0xf19ab1, 0xf5c68a, 0xdb8ccc, 0xf2de9e, 0xe5a17f];
  function clearTreeSpacing(x, z, radius) {
    return !treeLocations.some(tree => Math.hypot(x - tree.x, z - tree.z) < (tree.radius + radius) * 0.7);
  }
  function shrub(x, z, radius = 1.3, baseY = -0.52, colorIndex = 0) {
    const footprint = radius * 1.12;
    if (!clearForPlanting(x, z, footprint)) return false;
    instance(shrubGeometry, foliageMaterial, x, baseY + radius * 0.64, z,
      radius, radius * 0.64, radius * 0.87, leafColors[colorIndex % leafColors.length],
      landscapeRandom() * TAU, landscape);
    recordPlanting(x, z, footprint); stats.shrubs++; return true;
  }
  function branch(ax, ay, az, bx, by, bz, radius, color) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, length = Math.hypot(dx, dy, dz);
    instance(trunkGeometry, barkMaterial, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2,
      radius, length, radius, color, Math.atan2(dx, dz), landscape,
      Math.atan2(Math.hypot(dx, dz), dy));
  }
  function tropicalTree(x, z, radius, height, form = 0) {
    const footprint = radius * 1.13 + 0.85;
    if (!clearForPlanting(x, z, footprint, true) || !clearTreeSpacing(x, z, footprint)) return false;
    treeLocations.push({ x, z, radius: footprint }); recordPlanting(x, z, footprint, true);
    const index = stats.broadleafTrees++, rotation = landscapeRandom() * TAU;
    const leanX = Math.sin(rotation) * radius * 0.065, leanZ = Math.cos(rotation) * radius * 0.065;
    const baseY = -0.6, splitY = height * (form === 1 ? 0.54 : 0.44);
    const trunkRadius = 0.25 + radius * 0.045;
    branch(x, baseY, z, x + leanX * 0.45, splitY, z + leanZ * 0.45, trunkRadius, 0x7d7359);
    for (let root = 0; root < 3; root++) {
      const a = rotation + root * TAU / 3;
      branch(x + Math.cos(a) * trunkRadius * 2.8, baseY + 0.12, z + Math.sin(a) * trunkRadius * 2.8,
        x, 0.9, z, trunkRadius * 0.58, 0x69644d);
    }
    for (let arm = 0; arm < 5; arm++) {
      const a = rotation + arm * TAU / 5;
      const spread = radius * (form === 1 ? 0.3 : 0.44);
      const cx = x + leanX + Math.cos(a) * spread, cz = z + leanZ + Math.sin(a) * spread;
      const cy = height * (0.69 + (arm % 2) * 0.055);
      branch(x + leanX * 0.45, splitY - 0.2, z + leanZ * 0.45, cx, cy - 0.4, cz,
        trunkRadius * 0.54, arm % 2 ? 0x7d7359 : 0x6d684f);
      instance(canopyGeometry, foliageMaterial, cx, cy, cz,
        radius * 0.49, height * (form === 1 ? 0.19 : 0.145), radius * 0.44,
        leafColors[(index + arm) % leafColors.length], a, landscape, 0, (arm - 2) * 0.045);
    }
    instance(canopyGeometry, foliageMaterial, x + leanX, height * (form === 1 ? 0.88 : 0.8), z + leanZ,
      radius * (form === 1 ? 0.57 : 0.66), height * (form === 1 ? 0.17 : 0.13), radius * 0.59,
      leafColors[(index + 2) % leafColors.length], rotation, landscape);
    instance(gardenDisk, planted, x, -0.69, z, radius * 0.72, 0.2, radius * 0.59,
      0x436b46, rotation, landscape);
    stats.landscapedPockets++;
    for (let plant = 0; plant < 2; plant++) {
      const a = rotation + plant * 2.6;
      shrub(x + Math.cos(a) * radius * 0.62, z + Math.sin(a) * radius * 0.62,
        0.95 + landscapeRandom() * 0.55, -0.52, index + plant);
    }
    if (index % 9 === 0) {
      const bx = x + Math.cos(rotation) * (radius + 1.7), bz = z + Math.sin(rotation) * (radius + 1.7);
      if (clearForPlanting(bx, bz, 2.25)) {
        const yaw = rotation + Math.PI / 2;
        box(3.7, 0.16, 1.1, bx, 0.25, bz, 0x9a8a63, stone, yaw, landscape);
        box(3.7, 0.8, 0.13, bx - Math.sin(yaw) * 0.52, 0.85, bz - Math.cos(yaw) * 0.52,
          0x857859, stone, yaw, landscape);
        for (const side of [-1, 1]) box(0.14, 0.85, 0.85,
          bx + Math.cos(yaw) * side * 1.35, -0.1, bz - Math.sin(yaw) * side * 1.35,
          0x466562, metal, yaw, landscape);
        recordPlanting(bx, bz, 2.25); stats.parkBenches++;
      }
    }
    return true;
  }
  function flowerBed(x, z, width, depth, yaw = 0) {
    const radius = Math.hypot(width, depth) / 2 + 0.18;
    if (!clearForPlanting(x, z, radius)) return false;
    const index = stats.flowerBeds++, c = Math.cos(yaw), s = Math.sin(yaw);
    box(width + 0.2, 1, depth + 0.2, x, -0.22, z, 0x778d79, stone, yaw, landscape);
    box(width - 0.25, 0.12, depth - 0.25, x, 0.31, z, 0x333f30, planted, yaw, landscape);
    for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) {
      const lx = (row - 1) * width * 0.27, lz = (col - 2) * depth * 0.165;
      const px = x + lx * c + lz * s, pz = z - lx * s + lz * c;
      const radius = 0.48 + landscapeRandom() * 0.16;
      shrub(px, pz, radius, 0.37, index + row + col);
      for (let blossom = 0; blossom < 3; blossom++) {
        const a = blossom * TAU / 3 + index;
        instance(flowerGeometry, flowerMaterial, px + Math.sin(a) * 0.24, 0.97 + blossom * 0.1,
          pz + Math.cos(a) * 0.24, 0.2, 0.17, 0.2,
          flowerColors[(index + row) % flowerColors.length], a, landscape);
      }
    }
    box(width * 0.75, 0.07, 0.07, x + Math.sin(yaw) * depth * 0.51, 0.32,
      z + Math.cos(yaw) * depth * 0.51, 0xd4bb81, emissive, yaw, landscape);
    recordPlanting(x, z, radius); stats.landscapedPockets++; return true;
  }

  // A composed green median makes the addition visible from the first chase view.
  // Main straight x=560; pit centre x=602. Canopies fit wholly between the lanes.
  for (let i = 0; i < 14; i++) {
    const p = pit.sample(0.19 + i * 0.046), q = offset(p, -17);
    tropicalTree(q.x, q.z, 4.1 + (i % 3) * 0.35, 10.8 + (i % 3) * 1.25, i % 2);
    if (i % 2 === 0) {
      const bed = pit.sample(0.213 + i * 0.046), b = offset(bed, -17);
      flowerBed(b.x, b.z, 4.2, 8.8, Math.atan2(bed.dx, bed.dz));
    }
  }

  // Relocate palms that would otherwise pass through a building or a grandstand.
  for (let i = 0; i < 220 && stats.palms < 150; i++) {
    const side = i % 2 ? 1 : -1;
    let location = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const p = track.sample(i / 220 + (attempt % 2 ? 8 : -8) / track.length);
      const q = offset(p, side * (halfWidth + 11 + landscapeRandom() * 5 + attempt * 7));
      if (clearForPlanting(q.x, q.z, 5.6, true) && clearTreeSpacing(q.x, q.z, 5.6)) { location = q; break; }
    }
    if (!location) continue;
    const q = location, height = 8 + landscapeRandom() * 4.5;
    instance(unitCylinder, planted, q.x, height / 2 - 0.55, q.z, 0.24, height, 0.24, 0x7e795b, 0, landscape);
    for (let leaf = 0; leaf < 7; leaf++) instance(leafGeometry, leaves, q.x, height - 0.55, q.z,
      1, 1, 1, leaf % 2 ? 0x669667 : 0x4e875d, leaf * TAU / 7 + i, landscape);
    box(3.8, 0.7, 3.8, q.x, -0.4, q.z, 0x547458, stone, 0, landscape);
    treeLocations.push({ x: q.x, z: q.z, radius: 5.6 }); recordPlanting(q.x, q.z, 5.6, true);
    stats.palms++;
  }

  // Small roadside rain trees alternate with larger, spreading park canopies.
  for (let i = 0; i < 340 && stats.broadleafTrees < 220; i++) {
    const side = i % 2 ? 1 : -1, p = track.sample(i / 340 + 7 / track.length);
    const compact = i % 3 !== 0, radius = compact ? 3.2 + landscapeRandom() : 5.4 + landscapeRandom() * 2;
    const footprint = radius * 1.13 + 0.85;
    for (const extra of [2.9, 14, 28]) {
      const q = offset(p, side * (halfWidth + footprint + extra));
      if (tropicalTree(q.x, q.z, radius, compact ? 8.5 + landscapeRandom() * 3.2 : 13 + landscapeRandom() * 4,
        compact ? 1 : 0)) break;
    }
  }
  for (let i = 0; i < 52 && stats.broadleafTrees < 250; i++) {
    const a = i * TAU / 52, radius = 5.4 + landscapeRandom() * 2.6;
    tropicalTree(bay.x + Math.cos(a) * (bay.rx + 28), bay.z + Math.sin(a) * (bay.rz + 28),
      radius, 13 + landscapeRandom() * 4.4, i % 3 === 0 ? 1 : 0);
  }
  for (let i = 0; i < 85; i++) {
    const p = track.sample(i / 85 + 13 / track.length), side = i % 2 ? 1 : -1;
    const q = offset(p, side * (halfWidth + 8.2));
    flowerBed(q.x, q.z, 2.7, 7.1, Math.atan2(p.dx, p.dz));
  }
  for (let i = 0; i < 72; i++) {
    const a = i * TAU / 72, x = bay.x + Math.cos(a) * (bay.rx + 17), z = bay.z + Math.sin(a) * (bay.rz + 17);
    shrub(x, z, 1.8 + landscapeRandom() * 0.75, -0.52, i);
    if (i % 6 === 0) flowerBed(x, z, 4, 8, Math.atan2(-Math.sin(a) * bay.rx, Math.cos(a) * bay.rz));
  }
  // Audit the accepted footprints once; no placement query runs in the frame loop.
  for (const plantedArea of plantingFootprints) {
    const { x, z, radius, tall } = plantedArea;
    if (!clearForPlanting(x, z, radius, tall)) stats.greeneryClearanceViolations++;
    stats.minGreeneryRoadMargin = Math.min(stats.minGreeneryRoadMargin, worldClearance(x, z) - halfWidth - radius);
    stats.minGreeneryPitMargin = Math.min(stats.minGreeneryPitMargin, pitClearance(x, z) - (pit.halfWidth || 5.5) - radius);
  }
  stats.minGreeneryRoadMargin = Math.round(stats.minGreeneryRoadMargin * 100) / 100;
  stats.minGreeneryPitMargin = Math.round(stats.minGreeneryPitMargin * 100) / 100;
  landscape.userData.plantingFootprints = plantingFootprints;
  if (signVertices.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(signVertices, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(signUvs, 2));
    geometry.setIndex(signIndices); geometry.computeVertexNormals();
    mesh(geometry, signMaterial, 'SG_Illuminated_Signage');
  }
  finalizePools();

  // The shaders animate rain, spray and water without rebuilding geometry.
  const skyUniforms = { uTime: { value: 0 }, uWetness: { value: wetness }, uFlash: { value: 0 } };
  const skyMaterial = keepMaterial(new THREE.ShaderMaterial({
    name: 'SG_Night_Atmosphere', uniforms: skyUniforms, side: THREE.BackSide,
    depthWrite: false, depthTest: false, toneMapped: false,
    vertexShader: [
      'varying vec3 vDirection;',
      'void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}'
    ].join('\n'),
    fragmentShader: [
      'varying vec3 vDirection; uniform float uTime; uniform float uWetness; uniform float uFlash;',
      'void main(){',
      ' vec3 d=normalize(vDirection); float h=clamp(d.y,0.0,1.0);',
      ' vec3 c=mix(vec3(.065,.14,.20),vec3(.008,.018,.054),pow(h,.43));',
      ' float clouds=sin(d.x*8.0+uTime*.008)*sin(d.z*9.0-uTime*.006)+sin((d.x+d.z)*19.0)*.3;',
      ' c+=vec3(.025,.034,.041)*smoothstep(-.2,1.1,clouds)*(0.4+uWetness*.7)*smoothstep(.0,.5,h);',
      ' float moon=pow(max(0.0,dot(d,normalize(vec3(-.56,.48,-.8)))),460.0);',
      ' c+=vec3(.35,.44,.48)*moon*(1.0-uWetness*.7);c+=vec3(.26,.32,.4)*uFlash;',
      ' gl_FragColor=vec4(c,1.0);',
      ' #include <colorspace_fragment>',
      '}'
    ].join('\n')
  }));
  const sky = mesh(new THREE.SphereGeometry(1650, 28, 16), skyMaterial, 'SG_Storm_Sky');
  sky.renderOrder = -100; sky.frustumCulled = false;
  const waterUniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    { uTime: { value: 0 }, uWetness: { value: wetness }, uFlash: { value: 0 } }
  ]);
  const waterMaterial = keepMaterial(new THREE.ShaderMaterial({
    name: 'SG_Bay_Water', uniforms: waterUniforms, fog: true,
    vertexShader: [
      '#include <fog_pars_vertex>', 'varying vec3 vWorld;',
      'void main(){ vec3 p=position;',
      ' p.y+=sin(p.x*.035+p.z*.03)*.035;',
      ' vec4 world=modelMatrix*vec4(p,1.0);vWorld=world.xyz;',
      ' vec4 mvPosition=viewMatrix*world;gl_Position=projectionMatrix*mvPosition;',
      ' #include <fog_vertex>', '}'
    ].join('\n'),
    fragmentShader: [
      '#include <fog_pars_fragment>', 'varying vec3 vWorld;',
      'uniform float uTime;uniform float uWetness;uniform float uFlash;',
      'void main(){',
      ' float r=sin(vWorld.x*.09+uTime*.55)*sin(vWorld.z*.12-uTime*.42);',
      ' vec3 n=normalize(vec3(r*.1,1.0,sin(vWorld.z*.07+uTime*.5)*.1));',
      ' vec3 view=normalize(cameraPosition-vWorld);float fresnel=pow(1.0-max(0.0,dot(view,n)),2.0);',
      ' vec3 c=mix(vec3(.012,.047,.063),vec3(.068,.16,.21),fresnel);',
      ' float line=pow(max(0.0,sin(vWorld.x*.18+r*.4)),15.0);',
      ' float line2=pow(max(0.0,sin(vWorld.x*.057+1.2+r*.3)),23.0);',
      ' float falloff=.15+.75*smoothstep(-110.0,190.0,vWorld.z);',
      ' c+=vec3(.36,.25,.11)*line*falloff*.34;',
      ' c+=vec3(.07,.32,.4)*line2*falloff*.42;',
      ' c+=vec3(.04,.08,.11)*r*(.3+uWetness*.7)+vec3(.18,.23,.3)*uFlash;',
      ' gl_FragColor=vec4(c,1.0);',
      ' #include <tonemapping_fragment>', ' #include <colorspace_fragment>', ' #include <fog_fragment>',
      '}'
    ].join('\n')
  }));
  const waterShape = new THREE.Shape();
  waterShape.absellipse(0, 0, bay.rx + 1, bay.rz + 1, 0, TAU, false, 0);
  const waterGeometry = new THREE.ShapeGeometry(waterShape, 72); waterGeometry.rotateX(-Math.PI / 2);
  const water = mesh(waterGeometry, waterMaterial, 'SG_Marina_Bay');
  water.position.set(bay.x, -0.38, bay.z);

  const rainGeometry = keepGeometry(new THREE.BufferGeometry());
  const rainPositions = new Float32Array(QUALITY.high.rain * 2 * 3);
  const rainSeeds = new Float32Array(QUALITY.high.rain * 2 * 4);
  const rainEnds = new Float32Array(QUALITY.high.rain * 2);
  for (let i = 0; i < QUALITY.high.rain; i++) {
    const seed = [random(), random() * 75, random(), random()];
    for (let end = 0; end < 2; end++) {
      rainSeeds.set(seed, (i * 2 + end) * 4); rainEnds[i * 2 + end] = end;
    }
  }
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  rainGeometry.setAttribute('aSeed', new THREE.BufferAttribute(rainSeeds, 4));
  rainGeometry.setAttribute('aEnd', new THREE.BufferAttribute(rainEnds, 1));
  const rainUniforms = { uTime: { value: 0 }, uWetness: { value: wetness }, uOrigin: { value: new THREE.Vector3(start.x, start.y, start.z) } };
  const rainMaterial = keepMaterial(new THREE.ShaderMaterial({
    name: 'SG_Rain_Streaks', uniforms: rainUniforms, transparent: true, depthWrite: false,
    vertexShader: [
      'attribute vec4 aSeed;attribute float aEnd;',
      'uniform float uTime;uniform float uWetness;uniform vec3 uOrigin;varying float vAlpha;',
      'void main(){float height=mod(aSeed.y-uTime*(35.0+aSeed.w*19.0),75.0);',
      ' vec3 p=vec3((aSeed.x-.5)*150.0,height-5.0,(aSeed.z-.5)*150.0);',
      ' p.x+=height*.18;p.y-=aEnd*(1.0+uWetness*2.4);p.x+=aEnd*.5;',
      ' vAlpha=(.2+aSeed.w*.27)*uWetness*(1.0-smoothstep(14.0,84.0,length(p.xz)));',
      ' gl_Position=projectionMatrix*viewMatrix*vec4(p+uOrigin,1.0);}'
    ].join('\n'),
    fragmentShader: [
      'varying float vAlpha;',
      'void main(){gl_FragColor=vec4(.6,.78,.88,vAlpha); #include <colorspace_fragment> }'
    ].join('\n').replace('; #include', ';\n #include').replace('fragment> }', 'fragment>\n}')
  }));
  const rain = new THREE.LineSegments(rainGeometry, rainMaterial);
  rain.name = 'SG_Rain'; rain.frustumCulled = false; rain.renderOrder = 5; group.add(rain);

  const sprayGeometry = keepGeometry(new THREE.BufferGeometry());
  const spraySeeds = new Float32Array(8 * QUALITY.high.spray * 4);
  const sprayPositions = new Float32Array(8 * QUALITY.high.spray * 3);
  // Interleave cars so shortening drawRange reduces every car's spray equally.
  for (let particle = 0; particle < QUALITY.high.spray; particle++) for (let car = 0; car < 8; car++) {
    spraySeeds.set([random(), random(), random(), car], (particle * 8 + car) * 4);
  }
  sprayGeometry.setAttribute('position', new THREE.BufferAttribute(sprayPositions, 3));
  sprayGeometry.setAttribute('aSeed', new THREE.BufferAttribute(spraySeeds, 4));
  const sprayUniforms = {
    uTime: { value: 0 }, uWetness: { value: wetness },
    uCars: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uDirections: { value: Array.from({ length: 8 }, () => new THREE.Vector2(0, 1)) }
  };
  const sprayMaterial = keepMaterial(new THREE.ShaderMaterial({
    name: 'SG_Tyre_Spray_Material', uniforms: sprayUniforms, transparent: true,
    depthWrite: false, vertexShader: [
      'attribute vec4 aSeed;uniform float uTime;uniform float uWetness;',
      'uniform vec4 uCars[8];uniform vec2 uDirections[8];varying float vAlpha;',
      'void main(){vec4 car=vec4(0.0);vec2 forward=vec2(0.0,1.0);',
      ' for(int i=0;i<8;i++){if(abs(float(i)-aSeed.w)<.1){car=uCars[i];forward=uDirections[i];}}',
      ' float age=fract(aSeed.x+uTime*(.55+aSeed.y*.35));vec2 side=vec2(forward.y,-forward.x);',
      ' vec3 p=car.xyz; p.xz-=forward*(3.8+age*(4.0+car.w*.18));',
      ' p.xz+=side*((aSeed.y-.5)*(3.5+age*5.5));p.y+=.35+age*(.8+aSeed.z*1.8);',
      ' vec4 mvPosition=viewMatrix*vec4(p,1.0);',
      ' gl_Position=projectionMatrix*mvPosition;gl_PointSize=clamp((1.0+age*2.2)*180.0/max(1.0,-mvPosition.z),1.0,25.0);',
      ' vAlpha=(1.0-age)*uWetness*clamp(car.w/30.0,0.0,1.0)*.16;}'
    ].join('\n'),
    fragmentShader: [
      'varying float vAlpha;',
      'void main(){float a=1.0-smoothstep(.05,.5,length(gl_PointCoord-.5));',
      'gl_FragColor=vec4(.62,.75,.8,a*vAlpha);',
      '#include <colorspace_fragment>', '}'
    ].join('\n')
  }));
  const spray = new THREE.Points(sprayGeometry, sprayMaterial);
  spray.name = 'SG_Tyre_Spray'; spray.frustumCulled = false; spray.renderOrder = 4; group.add(spray);
  const splashGeometry = keepGeometry(new THREE.BufferGeometry());
  const splashSeeds = new Float32Array(QUALITY.high.splashes * 3);
  for (let i = 0; i < splashSeeds.length; i++) splashSeeds[i] = random();
  splashGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(splashSeeds.length), 3));
  splashGeometry.setAttribute('aSeed', new THREE.BufferAttribute(splashSeeds, 3));
  const splashUniforms = { uTime: { value: 0 }, uWetness: { value: wetness }, uOrigin: rainUniforms.uOrigin };
  const splashMaterial = keepMaterial(new THREE.ShaderMaterial({
    name: 'SG_Rain_Splashes', uniforms: splashUniforms, transparent: true, depthWrite: false,
    vertexShader: [
      'attribute vec3 aSeed;uniform float uTime;uniform float uWetness;uniform vec3 uOrigin;',
      'varying float vAge;varying float vAlpha;',
      'void main(){vAge=fract(aSeed.z+uTime*(.8+aSeed.x));',
      'vec3 p=uOrigin+vec3((aSeed.x-.5)*60.0,.09,(aSeed.y-.5)*60.0);',
      'vec4 mvPosition=viewMatrix*vec4(p,1.0);gl_Position=projectionMatrix*mvPosition;',
      'gl_PointSize=clamp((.2+vAge*.8)*150.0/max(1.0,-mvPosition.z),1.0,12.0);vAlpha=(1.0-vAge)*uWetness*.17;}'
    ].join('\n'),
    fragmentShader: [
      'varying float vAge;varying float vAlpha;',
      'void main(){float d=length(gl_PointCoord-.5);float ring=smoothstep(.12,.23,d)*(1.0-smoothstep(.28,.46,d));',
      'gl_FragColor=vec4(.5,.7,.8,ring*vAlpha);',
      '#include <colorspace_fragment>', '}'
    ].join('\n')
  }));
  const splashes = new THREE.Points(splashGeometry, splashMaterial);
  splashes.name = 'SG_Road_Splashes'; splashes.frustumCulled = false; splashes.renderOrder = 3; group.add(splashes);

  // One actual headlight illuminates the drivable road; all other lamp glows are batched.
  const headlight = new THREE.SpotLight(0xd3e7f2, 1350, 115, 0.52, 0.72, 1.65);
  headlight.name = 'SG_Player_Headlights'; headlight.castShadow = false;
  const headlightTarget = new THREE.Object3D(); headlightTarget.name = 'SG_Headlight_Target';
  headlight.target = headlightTarget; group.add(headlight, headlightTarget);
  const vehicleGlows = new THREE.InstancedMesh(unitPlane, haloMaterial, 32);
  vehicleGlows.name = 'SG_Car_Light_Glows'; vehicleGlows.frustumCulled = false; vehicleGlows.renderOrder = 4;
  for (let i = 0; i < 32; i++) vehicleGlows.setColorAt(i, mutableColor.set(i % 4 < 2 ? 0xc0e2f3 : 0xef3d42));
  group.add(vehicleGlows);
  const greenLights = new THREE.InstancedMesh(unitSphere, emissive, 5);
  greenLights.name = 'SG_Start_Lights';
  for (let i = 0; i < 5; i++) {
    const p = track.sample(0.0025, (i - 2) * 2.5);
    dummy.position.set(p.x - p.dx * 1.0, p.y + 8.1, p.z - p.dz * 1.0);
    dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(0.48); dummy.updateMatrix();
    greenLights.setMatrixAt(i, dummy.matrix); greenLights.setColorAt(i, mutableColor.setHex(0x294444));
  }
  greenLights.computeBoundingSphere(); group.add(greenLights);

  function setStartLights(stage) {
    const redCount = stage === 'green' ? 5 : ([0, 1, 3, 5][stage] ?? 0);
    for (let i = 0; i < 5; i++) greenLights.setColorAt(i, mutableColor.setHex(
      stage === 'green' ? 0x42ef8a : i < redCount ? 0xf64242 : 0x18343f
    ));
    greenLights.instanceColor.needsUpdate = true;
  }
  function setQuality(level) {
    quality = QUALITY[level] ? level : 'balanced';
    const settings = QUALITY[quality];
    rainGeometry.setDrawRange(0, settings.rain * 2);
    sprayGeometry.setDrawRange(0, settings.spray * 8);
    splashGeometry.setDrawRange(0, settings.splashes);
    crowdGeometry.setDrawRange(0, Math.min(settings.crowd, crowdPositions.length / 3));
    detailGroups.forEach(item => { item.visible = quality !== 'low'; });
    stats.quality = quality; stats.rainDrops = rainStrength > 0.01 ? settings.rain : 0;
    stats.crowd = Math.min(settings.crowd, crowdPositions.length / 3);
  }
  function updateLandscapeLod(x, z) {
    if (landscapeLodQuality === quality && Math.abs(x - landscapeLodX) + Math.abs(z - landscapeLodZ) < 18) return;
    landscapeLodX = x; landscapeLodZ = z; landscapeLodQuality = quality;
    const nearDistance = quality === 'low' ? 95 : quality === 'high' ? 230 : 150;
    for (const batch of landscapeLodBatches) {
      // Include the cell radius so a tree close to the car always keeps its full
      // silhouette even when its cell centre is farther down the street.
      const distance = Math.hypot(x - batch.x, z - batch.z) - batch.radius;
      const next = distance < nearDistance ? batch.near : batch.far;
      if (next === batch.mesh.geometry) continue;
      if (sceneTrianglesReady) {
        const previous = batch.mesh.geometry;
        const before = (previous.index?.count ?? previous.attributes.position.count) / 3;
        const after = (next.index?.count ?? next.attributes.position.count) / 3;
        stats.sceneryTriangles += (after - before) * batch.mesh.count;
      }
      batch.mesh.geometry = next;
    }
  }
  function setWeather(mode) {
    weather = ['clear', 'rain', 'storm'].includes(mode) ? mode : 'rain';
    wetness = weather === 'clear' ? 0 : weather === 'storm' ? 1 : 0.72;
    rainStrength = wetness;
    stats.weather = weather; stats.wetness = wetness;
    rain.visible = spray.visible = splashes.visible = rainStrength > 0.01;
    stats.rainDrops = rainStrength > 0.01 ? QUALITY[quality].rain : 0;
    roadMaterial.roughness = 0.81 - wetness * 0.64;
    roadMaterial.metalness = 0.05 + wetness * 0.28;
    roadMaterial.envMapIntensity = 0.35 + wetness * 1.05;
    reflectionMaterial.opacity = 0.035 + wetness * 0.19;
    skyUniforms.uWetness.value = waterUniforms.uWetness.value = wetness;
    rainUniforms.uWetness.value = sprayUniforms.uWetness.value = splashUniforms.uWetness.value = rainStrength;
  }
  function update(dt, context = {}) {
    if (disposed) return;
    elapsed = Number.isFinite(context.time) ? context.time : elapsed + Math.max(0, dt || 0);
    if (context.quality && context.quality !== quality) setQuality(context.quality);
    if (Number.isFinite(context.wetness)) {
      wetness = clamp(context.wetness, 0, 1); stats.wetness = wetness;
      roadMaterial.roughness = 0.81 - wetness * 0.64;
      roadMaterial.envMapIntensity = 0.35 + wetness * 1.05;
    }
    const player = context.player || start, cars = context.cars || [];
    const px = Number.isFinite(player.x) ? player.x : start.x;
    const py = Number.isFinite(player.y) ? player.y : start.y;
    const pz = Number.isFinite(player.z) ? player.z : start.z;
    updateLandscapeLod(px, pz);
    const yaw = Number.isFinite(player.yaw) ? player.yaw : Math.atan2(start.dx, start.dz);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    rainUniforms.uOrigin.value.set(px, py, pz);
    rainUniforms.uTime.value = sprayUniforms.uTime.value = splashUniforms.uTime.value = elapsed;
    skyUniforms.uTime.value = waterUniforms.uTime.value = elapsed;
    const cycle = elapsed % 23;
    const lightning = weather === 'storm' && ((cycle > 18.42 && cycle < 18.52) || (cycle > 18.7 && cycle < 18.77)) ? 0.72 : 0;
    skyUniforms.uFlash.value = waterUniforms.uFlash.value = lightning;
    sky.position.set(px, -20, pz);
    wheel.rotation.z = elapsed * 0.012;
    crew.position.y = stop.y + (player.pitPhase === 'repair' ? Math.sin(elapsed * 8) * 0.055 : 0);
    headlight.position.set(px + dx * 3.6, py + 1.55, pz + dz * 3.6);
    headlightTarget.position.set(px + dx * 43, py + 0.18, pz + dz * 43);
    headlight.intensity = weather === 'clear' ? 1050 : 1350;
    let glowIndex = 0;
    for (let i = 0; i < 8; i++) {
      const car = cars[i];
      if (!car || !Number.isFinite(car.x)) {
        sprayUniforms.uCars.value[i].set(0, -1000, 0, 0);
        for (let j = 0; j < 4; j++) {
          dummy.position.set(0, -1000, 0); dummy.scale.setScalar(0.001); dummy.updateMatrix();
          vehicleGlows.setMatrixAt(glowIndex++, dummy.matrix);
        }
        continue;
      }
      const carYaw = car.yaw || 0, fx = Math.sin(carYaw), fz = Math.cos(carYaw);
      sprayUniforms.uCars.value[i].set(car.x, car.y + 0.1, car.z, car.speed || 0);
      sprayUniforms.uDirections.value[i].set(fx, fz);
      for (let j = 0; j < 4; j++) {
        const front = j < 2, side = j % 2 ? 1 : -1, along = front ? 3.82 : -3.82;
        dummy.position.set(car.x + fx * along + fz * side * 1.2, car.y + 1.25, car.z + fz * along - fx * side * 1.2);
        dummy.rotation.set(0, carYaw + (front ? 0 : Math.PI), 0);
        dummy.scale.setScalar(front ? 1.9 : 1.5); dummy.updateMatrix();
        vehicleGlows.setMatrixAt(glowIndex++, dummy.matrix);
      }
    }
    vehicleGlows.instanceMatrix.needsUpdate = true;
  }
  function dispose() {
    if (disposed) return; disposed = true;
    geometries.forEach(item => item.dispose());
    materials.forEach(item => item.dispose());
    textures.forEach(item => item.dispose());
    environmentTarget?.dispose();
    group.removeFromParent();
  }
  setWeather(weather); setQuality(quality); update(0, { player: start });
  group.updateMatrixWorld(true);
  const checkedGeometries = new Set();
  group.traverse(object => {
    if (object.isMesh || object.isLine || object.isPoints) stats.sceneryDrawCalls++;
    if (object.isMesh && object.geometry) {
      const indices = object.geometry.index?.count ?? object.geometry.attributes.position?.count ?? 0;
      stats.sceneryTriangles += indices / 3 * (object.isInstancedMesh ? object.count : 1);
    }
    if (object.geometry && !checkedGeometries.has(object.geometry)) {
      checkedGeometries.add(object.geometry);
      const positions = object.geometry.attributes.position?.array;
      if (positions) for (const value of positions) if (!Number.isFinite(value)) stats.nonFinitePositions++;
    }
  });
  stats.sceneryTriangles = Math.round(stats.sceneryTriangles);
  sceneTrianglesReady = true;
  group.userData.sceneStats = stats;
  group.userData.originalModel = true;
  return { group, environment, update, setQuality, setWeather, setStartLights, stats, dispose };
}
