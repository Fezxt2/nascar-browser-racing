import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

// Run against a normal static server. The only scenario setup below is gated by
// ?test=1; keyboard input, physics, pit service, rendering, and menu actions are real.
const testUrl = new URL(process.env.NBR_TEST_URL || 'http://127.0.0.1:4173/');
testUrl.searchParams.set('test', '1');
const artifactDirectory = path.resolve(process.env.NBR_ARTIFACT_DIR || 'artifacts');
await mkdir(artifactDirectory, { recursive: true });
const report = { result: 'RUNNING', url: testUrl.href, checks: [], screenshots: [] };
const pageErrors = [], consoleErrors = [], failedRequests = [], moduleRequests = [];
let fileChoosers = 0;
const browser = await chromium.launch({
  headless: true,
  ...(process.env.NBR_BROWSER_EXECUTABLE ? { executablePath: process.env.NBR_BROWSER_EXECUTABLE } : {}),
  args: [
    '--no-sandbox', '--disable-dev-shm-usage', '--enable-webgl',
    '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader'
  ]
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1
});
const page = await context.newPage();
await page.addInitScript(() => {
  const requestFrame = window.requestAnimationFrame.bind(window);
  window.__singaporeSmokeFrames = 0;
  window.__singaporeSmokeErrors = [];
  addEventListener('error', event => {
    if (event.message) window.__singaporeSmokeErrors.push(event.message);
  });
  addEventListener('unhandledrejection', event => {
    window.__singaporeSmokeErrors.push(String(event.reason?.message || event.reason));
  });
  window.requestAnimationFrame = callback => requestFrame(time => {
    window.__singaporeSmokeFrames++;
    callback(time);
  });
});
await page.route('**/favicon.ico', route => route.fulfill({ status: 204 }));
page.on('filechooser', () => fileChoosers++);
page.on('pageerror', error => pageErrors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('requestfailed', request => {
  if (new URL(request.url()).origin === testUrl.origin) {
    failedRequests.push({ url: request.url(), error: request.failure()?.errorText });
  }
});
page.on('response', response => {
  if (/\/singapore-[^/]+\.mjs$/.test(new URL(response.url()).pathname)) {
    moduleRequests.push({ url: response.url(), status: response.status() });
  }
});

const state = () => page.evaluate(() => window.__NBR_TEST__());
async function frames(count = 3) {
  const before = await page.evaluate(() => window.__singaporeSmokeFrames);
  await page.waitForFunction(({ before, count }) => window.__singaporeSmokeFrames >= before + count,
    { before, count }, { timeout: 30000 });
}
async function waitForGame() {
  await page.waitForFunction(() => typeof window.__NBR_TEST__ === 'function' || window.__singaporeSmokeErrors.length > 0,
    null, { timeout: 90000 });
  assert.equal(await page.evaluate(() => typeof window.__NBR_TEST__), 'function',
    'Game initialization failed: ' + JSON.stringify(pageErrors));
}
async function waitForSingapore() {
  await page.waitForFunction(() => {
    const s = window.__NBR_TEST__?.();
    return s?.map === 'singapore' && ['loaded', 'error'].includes(s.modelState);
  }, null, { timeout: 180000 });
  const loaded = await state();
  assert.equal(loaded.modelState, 'loaded', 'Automatic Singapore loading failed: ' + JSON.stringify(consoleErrors));
  assert.equal(loaded.singapore.loaded, true);
  await frames();
}
async function selectSingapore() {
  await page.selectOption('#mapSelect', 'singapore');
  await waitForSingapore();
}
async function startRace() {
  await page.click('#startRace');
  await page.waitForFunction(() => {
    const s = window.__NBR_TEST__?.();
    return s?.map === 'singapore' && s.raceStarted && s.go &&
      document.querySelector('#mainMenu')?.classList.contains('hide');
  }, null, { timeout: 60000 });
  await page.waitForFunction(() => document.querySelector('#count')?.classList.contains('hide'),
    null, { timeout: 30000 });
  await frames();
}
async function menu() {
  await page.click('#pause');
  await page.click('#toMenu');
  await page.waitForFunction(() => !window.__NBR_TEST__?.().raceStarted);
}
async function weather(value) {
  await page.selectOption('#singaporeWeather', value);
  await page.waitForFunction(expected => window.__NBR_TEST__?.().singapore?.weather === expected,
    value, { timeout: 30000 });
  await frames();
  return (await state()).singapore;
}
async function quality(value) {
  await page.selectOption('#singaporeQuality', value);
  await page.waitForFunction(expected => window.__NBR_TEST__?.().singapore?.quality === expected,
    value, { timeout: 30000 });
  await frames();
  return (await state()).singapore;
}
async function screenshot(name) {
  const filename = 'singapore-' + name + '.png';
  await page.screenshot({ path: path.join(artifactDirectory, filename), animations: 'disabled' });
  report.screenshots.push(filename);
}
function check(name, details = {}) {
  report.checks.push({ name, result: 'PASS', ...details });
  console.log(JSON.stringify({ check: name, result: 'PASS', ...details }));
}
function finite(values, description) {
  assert.ok(values.every(Number.isFinite), description + ': ' + JSON.stringify(values));
}
function geometry(s, expectedCars = 8) {
  finite(s.worldPosition, 'Finite player position');
  finite(s.cameraPosition, 'Finite camera position');
  assert.equal(s.rivals.length, 7, 'Singapore quick race must initialize seven opponents');
  const sg = s.singapore;
  assert.equal(sg.cars.length, expectedCars, 'Singapore simulation must contain the requested race grid');
  for (const [index, car] of sg.cars.entries()) {
    finite([car.x, car.y, car.z, car.yaw, car.speed, car.routeProgress], 'Finite car ' + index);
    assert.equal(typeof car.pitMode, 'boolean', 'Pit mode must be reported for car ' + index);
  }
  finite([sg.trackLength, sg.drawCalls, sg.triangles, sg.wetness], 'Finite scene diagnostics');
  assert.ok(sg.trackLength > 1500, 'Singapore needs a complete city lap');
  assert.ok(sg.drawCalls > 0 && sg.triangles > 1000, 'The scene must render actual 3D geometry');
  assert.ok(sg.drawCalls <= 700, 'Scene exceeds the 700-call browser budget: ' + sg.drawCalls);
  assert.ok(sg.triangles <= 700000, 'Scene exceeds the 700k triangle browser budget: ' + sg.triangles);
  assert.ok(sg.sceneStats.buildings >= 12, 'The city needs a skyline');
  assert.ok(sg.sceneStats.shophouses >= 4, 'The city needs street-level shophouses');
  assert.ok(sg.sceneStats.lamps >= 12, 'The circuit needs lighting fixtures');
  assert.ok(sg.sceneStats.broadleafTrees >= 20, 'The circuit needs broadleaf trees');
  assert.ok(sg.sceneStats.shrubs >= 20, 'The circuit needs planted shrubs');
  assert.ok(sg.sceneStats.flowerBeds >= 4, 'The circuit needs flower beds');
  assert.equal(sg.sceneStats.greeneryClearanceViolations, 0, 'Planting must leave the road and pit lane clear');
  assert.ok(sg.sceneStats.landmarkCount >= 3, 'Singapore landmarks must be present');
  assert.ok(sg.sceneStats.rainDrops > 0, 'Rain geometry must be present in rainy weather');
}
// Model imports are optional user actions, not prerequisites for Singapore.
async function assertOptionalImports() {
  const inputs = await page.locator('input[type="file"]').evaluateAll(nodes =>
    nodes.map(node => ({ id: node.id, required: node.required })));
  assert.ok(inputs.every(input => ['camaroFile', 'monacoFile'].includes(input.id) && !input.required),
    'Only explicitly optional model imports may exist');
  assert.equal(await page.locator('#monacoFile').isVisible(), false,
    'Monaco import must stay hidden outside the Monaco menu');
  assert.equal(fileChoosers, 0, 'Singapore must not open any local file chooser');
}

function noErrors() {
  assert.deepEqual(pageErrors, [], 'Unhandled page errors');
  assert.deepEqual(consoleErrors, [], 'Browser console errors, including shader compilation failures');
  assert.deepEqual(failedRequests, [], 'Failed game resource requests');
  assert.equal(fileChoosers, 0, 'Singapore must never request a local map or route file');
  assert.ok(moduleRequests.length > 0, 'Singapore modules must load from this game');
  assert.ok(moduleRequests.every(r => r.status === 200), 'Singapore module requests must succeed');
}

try {
  await page.goto(testUrl.href, { waitUntil: 'domcontentloaded' });
  await waitForGame();
  await assertOptionalImports();
  await selectSingapore();
  await assertOptionalImports();
  assert.equal(await page.locator('#startRace').isEnabled(), true);
  const initial = await state();
  assert.equal(initial.singapore.weather, 'rain', 'Singapore must start with rain');
  assert.ok(initial.singapore.wetness > 0.3, 'Rain must affect the road conditions');
  geometry(initial);
  check('Automatic complete city loading', { scene: initial.singapore.sceneStats, calls: initial.singapore.drawCalls, triangles: initial.singapore.triangles });

  const rain = await weather('rain');
  const storm = await weather('storm');
  assert.ok(storm.wetness > rain.wetness, 'Storm must be wetter than rain');
  const dry = await weather('clear');
  assert.ok(dry.wetness < rain.wetness, 'Clear weather must reduce wetness');
  await weather('rain');
  const low = await quality('low');
  const high = await quality('high');
  assert.ok(high.sceneStats.rainDrops > low.sceneStats.rainDrops, 'High quality must increase rain detail over low quality');
  await quality('balanced');
  await quality('auto');
  await weather('rain');
  check('Weather and graphics controls', { wetness: { clear: dry.wetness, rain: rain.wetness, storm: storm.wetness }, rainDrops: { low: low.sceneStats.rainDrops, high: high.sceneStats.rainDrops } });

  await startRace();
  const grid = await state();
  const starts = grid.rivals.map(r => r.routeProgress);
  await page.waitForFunction(before => {
    const s = window.__NBR_TEST__?.();
    return s?.rivals?.length === 7 && s.rivals.every((car, i) => car.speed > 2 && car.routeProgress > before[i] + 0.0003);
  }, starts, { timeout: 90000 });
  check('Seven bots leave the grid', { rivals: (await state()).rivals });

  const beforeDriving = await state();
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(() => (window.__NBR_TEST__?.().speed || 0) > 9, null, { timeout: 90000 });
    const beforeSteer = await state();
    await page.keyboard.down('a');
    try {
      await page.waitForFunction(before => Math.abs((window.__NBR_TEST__?.().lane ?? before) - before) > 0.2,
        beforeSteer.lane, { timeout: 45000 });
    } finally { await page.keyboard.up('a'); }
  } finally { await page.keyboard.up('w'); }
  const afterDriving = await state();
  geometry(afterDriving);
  assert.ok(afterDriving.singapore.triangles <= 250000,
    'Chase render exceeds the 250k triangle driving budget: ' + afterDriving.singapore.triangles);
  assert.ok(Math.hypot(...afterDriving.worldPosition.map((v, i) => v - beforeDriving.worldPosition[i])) > 1,
    'Throttle must move the car through the 3D city');
  check('Player throttle and steering', { speed: afterDriving.speed, lane: afterDriving.lane, position: afterDriving.worldPosition });
  await screenshot('rain-chase');
  assert.equal(await page.evaluate(() => typeof window.__NBR_SINGAPORE_TEST__), 'function', 'Test-mode scenario setup must exist');
  await page.evaluate(() => window.__NBR_SINGAPORE_TEST__({ action: 'camera', view: 'aerial' }));
  await frames();
  const aerial = await state();
  geometry(aerial);
  assert.ok(aerial.cameraPosition[1] > 200, 'Aerial review view must show the city from above');
  await screenshot('rain-aerial');
  check('Driving and aerial rendering budgets', {
    chase: { calls: afterDriving.singapore.drawCalls, triangles: afterDriving.singapore.triangles },
    aerial: { calls: aerial.singapore.drawCalls, triangles: aerial.singapore.triangles }
  });
  await page.evaluate(() => window.__NBR_SINGAPORE_TEST__({ action: 'camera', view: 'chase' }));
  await frames();

  // The previous checks exercise traffic and genuine Playwright W/A key presses.
  // Isolate handling in a real qualifying session: a teleported player in a
  // live eight-car grid can otherwise be struck by an unrelated approaching AI.
  await menu();
  await page.selectOption('#raceModeSelect', 'qualifying');
  await startRace();
  assert.equal((await state()).singapore.cars.length, 1, 'First-corner handling must be tested without traffic');

  // Read-only course lookahead drives A/D/release through the same keyboard
  // listeners as normal gameplay. Decisions occur on rendered frames using
  // simulation time, not Playwright round-trip latency. No pose, velocity,
  // collision counters, physics clock or steering state is written after setup.
  const turn = await page.evaluate(async () => {
    const { createSingaporeTrack } = await import('./singapore-track.mjs?v=green-steering-1');
    const track = createSingaporeTrack();
    const setup = window.__NBR_SINGAPORE_TEST__({ action: 'placeBeforeTurn' });
    const start = setup.cars[0], startedAt = performance.now();
    const angle = value => Math.atan2(Math.sin(value), Math.cos(value));
    const key = (name, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', {
      key: name, code: 'Key' + name.toUpperCase(), bubbles: true, cancelable: true
    }));
    let held = '', maximumLane = Math.abs(start.lane), nextDecision = setup.simTime;
    let previousSteer = 0;
    const directions = new Set();
    const release = () => { if (held) key(held, false); key('w', false); };
    key('w', true);
    return new Promise((resolve, reject) => {
      const frame = () => {
        try {
          const s = window.__NBR_TEST__(), car = s.singapore.cars[0];
          if (!car || s.runtimeFault) throw Error('Singapore runtime stopped during corner');
          maximumLane = Math.max(maximumLane, Math.abs(car.lane));
          const metres = car.routeProgress * track.length;
          if (metres >= 570) {
            release();
            resolve({ setup, end: s, maximumLane, directions: [...directions] });
            return;
          }
          if (s.singapore.simTime - setup.simTime > 15 || performance.now() - startedAt > 180000)
            throw Error('First-corner driver failed to reach exit: ' + JSON.stringify({ metres, lane: car.lane, speed: car.speed, contacts: car.collisionCount }));
          if (s.singapore.simTime + 1e-6 >= nextDecision) {
            nextDecision = s.singapore.simTime + .08;
            const target = track.sample(car.routeProgress + Math.max(10, car.speed * .35) / track.length);
            const error = angle(Math.atan2(target.x - car.x, target.z - car.z) - car.yaw);
            const steer = Math.abs(error) < .035 ? 0 : Math.sign(error);
            directions.add(steer);
            if (steer !== previousSteer) {
              if (held) key(held, false);
              held = steer > 0 ? 'a' : steer < 0 ? 'd' : '';
              if (held) key(held, true);
              previousSteer = steer;
            }
          }
          requestAnimationFrame(frame);
        } catch (error) { release(); reject(error); }
      };
      requestAnimationFrame(frame);
    });
  });
  const turnSetup = turn.setup, turnStart = turnSetup.cars[0];
  const afterTurn = turn.end, turnCar = afterTurn.singapore.cars[0];
  finite([turnStart.yaw, turnStart.collisionCount], 'First-turn setup diagnostics');
  const headingChange = Math.atan2(Math.sin(turnCar.yaw - turnStart.yaw), Math.cos(turnCar.yaw - turnStart.yaw));
  geometry(afterTurn, 1);
  assert.ok(turn.directions.includes(1), 'The test must exercise the left steering key');
  assert.equal(turnCar.collisionCount, turnStart.collisionCount, 'Keyboard steering must clear the first corner without contact');
  assert.ok(turn.maximumLane < 7, 'The car must remain within the road throughout the first corner');
  assert.ok(Math.abs(turnCar.lane) < 7, 'The car must exit the first corner within the road');
  assert.ok(headingChange > 0.8 && headingChange < 1.35, 'The player must steer through the first corner and straighten');
  assert.ok(turnCar.speed > 20, 'The first corner must remain playable at a normal racing pace');
  check('Keyboard first corner', {
    simulationSeconds: afterTurn.singapore.simTime - turnSetup.simTime,
    headingChange, lane: turnCar.lane, maximumLane: turn.maximumLane, speed: turnCar.speed,
    collisionCount: turnCar.collisionCount, routeMetres: turnCar.routeProgress * afterTurn.singapore.trackLength
  });
  await screenshot('turn-greenery');

  // Restore the full grid so pit entry and safe merging are still tested in
  // actual race traffic rather than the isolated handling scenario.
  await menu();
  await page.selectOption('#raceModeSelect', 'race');
  await startRace();
  assert.equal((await state()).singapore.cars.length, 8, 'Pit regression must use a full race grid');

  // Setup only chooses the starting pose and service needs. The keyboard request,
  // entry limiter, service duration, and merge below use ordinary gameplay logic.
  await page.evaluate(() => window.__NBR_SINGAPORE_TEST__({ action: 'placeBeforePit' }));
  await frames();
  const beforePit = await state();
  const needs = beforePit.singapore.cars[0];
  assert.equal(beforePit.singapore.pitRequested, false, 'Scenario setup must wait for a real pit request');
  assert.ok(needs.fuel < 80 && needs.tireWear < 80 && needs.damage > 0, 'Pit scenario needs actual service');
  await page.keyboard.press('p');
  await page.waitForFunction(() => {
    const sg = window.__NBR_TEST__?.().singapore;
    return sg?.pitRequested || !!sg?.pitPhase;
  }, null, { timeout: 30000 });
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(() => window.__NBR_TEST__?.().singapore?.pitPhase === 'in',
      null, { timeout: 180000 });
  } finally { await page.keyboard.up('w'); }
  const entry = await state();
  assert.ok(entry.singapore.triangles <= 250000,
    'Pit entry render exceeds the 250k triangle driving budget: ' + entry.singapore.triangles);
  finite(entry.worldPosition, 'Finite pit entry');
  assert.equal(entry.singapore.cars[0].pitMode, true, 'Entry must engage the pit controller');
  assert.ok(entry.speed <= 30, 'Pit entry must enforce a safe speed limiter');
  await page.waitForFunction(() => window.__NBR_TEST__?.().singapore?.pitPhase === 'repair',
    null, { timeout: 240000 });
  const service = await state();
  assert.ok(service.speed < 1, 'Car must stop for service');
  await page.waitForFunction(() =>
    document.querySelector('#pitStatus')?.textContent.includes('PIT SERVICE') &&
    document.querySelector('#speed')?.textContent.trim() === '000',
  null, { timeout: 30000 });
  await screenshot('pit-service');
  await page.waitForFunction(() => window.__NBR_TEST__?.().singapore?.pitPhase === 'out',
    null, { timeout: 90000 });
  const serviced = await state();
  assert.ok(serviced.singapore.cars[0].fuel > 95, 'Pit service must refuel');
  assert.ok(serviced.singapore.cars[0].tireWear > 95, 'Pit service must replace tires');
  assert.ok(serviced.singapore.cars[0].damage < 1, 'Pit service must repair damage');
  await page.waitForFunction(() => {
    const sg = window.__NBR_TEST__?.().singapore;
    return sg && !sg.pitPhase && sg.cars[0].pitMode === false;
  }, null, { timeout: 240000 });
  const exited = await state();
  finite(exited.worldPosition, 'Finite pit exit');
  assert.ok(exited.routeProgress > beforePit.routeProgress, 'Pit must rejoin forward along the circuit');
  assert.equal(exited.lap - beforePit.lap, 1, 'Crossing the finish via pit lane must credit exactly one lap');
  check('Pit request, entry, service, exit, and lap credit', { before: needs, after: exited.singapore.cars[0] });

  const requestsBeforeMenu = moduleRequests.length;
  await menu();
  await weather('clear');
  await quality('low');
  await startRace();
  assert.equal(moduleRequests.length, requestsBeforeMenu, 'Later races must reuse the loaded city');
  const repeated = await state();
  assert.equal(repeated.singapore.weather, 'clear');
  assert.equal(repeated.singapore.quality, 'low');
  finite(repeated.worldPosition, 'Finite restarted race');
  check('Menu, weather changes, and scene reuse');

  const directUrl = new URL(testUrl);
  directUrl.searchParams.set('map', 'singapore');
  await page.goto(directUrl.href, { waitUntil: 'domcontentloaded' });
  await waitForGame();
  await waitForSingapore();
  assert.equal(await page.locator('#mapSelect').inputValue(), 'singapore', 'Direct link must select Singapore automatically');
  await startRace();
  await assertOptionalImports();
  check('Direct-link automatic loading', { url: directUrl.href });
  noErrors();
  report.result = 'PASS';
  report.final = await state();
} catch (error) {
  report.result = 'FAIL';
  report.error = { message: error.message, stack: error.stack };
  try { report.final = await state(); } catch {}
  try { await screenshot('failure'); } catch {}
  throw error;
} finally {
  try { await page.keyboard.up('w'); await page.keyboard.up('a'); } catch {}
  report.browser = { pageErrors, consoleErrors, failedRequests, moduleRequests, fileChoosers };
  await writeFile(path.join(artifactDirectory, 'singapore-smoke-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
  await context.close();
  await browser.close();
}
