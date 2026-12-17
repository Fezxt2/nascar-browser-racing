import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Start a static server first, as in the Red Bull Ring browser smoke test.
const testUrl = new URL(process.env.NBR_TEST_URL || 'http://127.0.0.1:4173/');
testUrl.searchParams.set('test', '1');
const assetNames = ['seattle.glb.gz', 'seattle-route-with-bounds.json'];
const browser = await chromium.launch({
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader'
  ]
});

async function openGame() {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1
  });
  const page = await context.newPage();
  const requests = Object.fromEntries(assetNames.map(name => [name, 0]));
  const responses = Object.fromEntries(assetNames.map(name => [name, []]));
  const pageErrors = [];
  const consoleErrors = [];
  let fileChoosers = 0;
  await page.route('**/favicon.ico', route => route.fulfill({ status: 204 }));
  page.on('filechooser', () => { fileChoosers++; });
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('request', request => {
    for (const name of assetNames) {
      if (new URL(request.url()).pathname.endsWith('/assets/' + name)) requests[name]++;
    }
  });
  page.on('response', response => {
    for (const name of assetNames) {
      if (new URL(response.url()).pathname.endsWith('/assets/' + name)) responses[name].push(response.status());
    }
  });
  await page.goto(testUrl.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.__NBR_TEST__ === 'function', null, { timeout: 60000 });
  await assertOptionalImports(page);
  assert.deepEqual(requests, { 'seattle.glb.gz': 0, 'seattle-route-with-bounds.json': 0 }, 'Seattle assets must load only when selected');
  return { context, page, requests, responses, pageErrors, consoleErrors, fileChoosers: () => fileChoosers };
}

// Optional user-driven Camaro/Monaco imports are allowed; automatic Seattle
// loading must not require them or open a file chooser.
async function assertOptionalImports(page) {
  const inputs = await page.locator('input[type="file"]').evaluateAll(nodes =>
    nodes.map(node => ({id: node.id, required: node.required})));
  assert.ok(inputs.every(input => ['camaroFile', 'monacoFile'].includes(input.id) && !input.required),
    'Only explicitly optional model imports may exist');
  assert.equal(await page.locator('#monacoFile').isVisible(), false, 'Monaco import must not be shown in other map menus');
}

async function waitForModel(page, state = 'loaded') {
  await page.waitForFunction(expected => window.__NBR_TEST__?.().modelState === expected, state, { timeout: 180000 });
}

async function waitForRace(page) {
  await page.waitForFunction(() => {
    const state = window.__NBR_TEST__?.();
    return state?.map === 'seattle' && state.modelState === 'loaded' && state.raceStarted &&
      document.querySelector('#mainMenu')?.classList.contains('hide');
  }, null, { timeout: 180000 });
}

async function returnToMenu(page) {
  await page.click('#pause');
  await page.click('#toMenu');
  await page.waitForFunction(() => !window.__NBR_TEST__?.().raceStarted);
}

function assertNoUnexpectedErrors(game) {
  assert.deepEqual(game.pageErrors, [], 'Unhandled browser errors');
  assert.deepEqual(game.consoleErrors, [], 'Unexpected browser console errors');
  assert.equal(game.fileChoosers(), 0, 'Loading a bundled map must not open a file chooser');
}

const results = [];
try {
  const game = await openGame();
  try {
    const { page, requests, responses } = game;
    let releaseModel;
    const modelGate = new Promise(resolve => { releaseModel = resolve; });
    await page.route('**/assets/seattle.glb.gz', async route => {
      await modelGate;
      await route.continue();
    });
    await page.selectOption('#mapSelect', 'seattle');
    try {
      await waitForModel(page, 'loading');
      assert.equal(await page.locator('#startRace').isDisabled(), true, 'Play must wait for a complete map/route pair');
    } finally {
      releaseModel();
    }
    await waitForModel(page);
    assert.equal(await page.locator('#startRace').isEnabled(), true, 'Play must become available after loading');
    for (const name of assetNames) {
      assert.equal(requests[name], 1, name + ' should be requested once');
      assert.deepEqual(responses[name], [200], name + ' must be served by this game');
    }
    await page.click('#startRace');
    await waitForRace(page);
    await page.waitForFunction(() => window.__NBR_TEST__?.().go, null, { timeout: 15000 });
    const state = await page.evaluate(() => window.__NBR_TEST__());
    assert.equal(state.rivals.length, 7, 'A full Seattle race must initialize');
    assert.ok(state.worldPosition.every(Number.isFinite), 'Player spawn must be finite');
    assert.ok(state.seattlePerformance.triangles > 0, 'The race must render geometry');

    await returnToMenu(page);
    await page.click('#startRace');
    await waitForRace(page);
    await page.click('#pause');
    await page.click('#restart');
    await waitForRace(page);
    for (const name of assetNames) assert.equal(requests[name], 1, 'Menu/restart must reuse ' + name);

    // A new document has no File objects or previous JavaScript scene to rely on.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window.__NBR_TEST__ === 'function', null, { timeout: 60000 });
    await page.selectOption('#mapSelect', 'seattle');
    await waitForModel(page);
    await page.click('#startRace');
    await waitForRace(page);
    await assertOptionalImports(page);
    assertNoUnexpectedErrors(game);
    results.push({ scenario: 'automatic load, session reuse, and page reload', result: 'PASS', responses });
  } finally {
    await game.context.close();
  }

  for (const missingAsset of assetNames) {
    const game = await openGame();
    try {
      const { page } = game;
      let missing = true;
      await page.route('**/assets/' + missingAsset, route => missing
        ? route.fulfill({ status: 404, contentType: 'text/plain', body: 'Missing test asset' })
        : route.continue());
      await page.selectOption('#mapSelect', 'seattle');
      await waitForModel(page, 'error');
      assert.equal(await page.locator('#mainMenu').isVisible(), true, 'Failure must keep race setup open');
      assert.equal(await page.locator('#startRace').isEnabled(), true, 'Failure must leave a retry action');
      assert.equal(await page.evaluate(() => window.__NBR_TEST__().raceStarted), false);
      assert.match(await page.locator('#modelHint').innerText(), /Seattle/);
      assert.match(await page.locator('#startRace').innerText(), /อีกครั้ง/);
      assert.deepEqual(game.pageErrors, [], 'Asset failures must be handled');

      // Expected 404 and handled load error are not errors of the recovery attempt.
      await page.waitForLoadState('networkidle');
      game.consoleErrors.length = 0;
      missing = false;
      await page.click('#startRace');
      await waitForRace(page);
      for (const name of assetNames) assert.equal(game.responses[name].at(-1), 200, 'Retry must load ' + name);
      assertNoUnexpectedErrors(game);
      results.push({ scenario: 'retry after missing ' + missingAsset, result: 'PASS' });
    } finally {
      await game.context.close();
    }
  }
  console.log(JSON.stringify({ result: 'PASS', tests: results }));
} finally {
  await browser.close();
}
