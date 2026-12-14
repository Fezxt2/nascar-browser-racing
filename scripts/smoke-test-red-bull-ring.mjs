import { chromium } from 'playwright';

const errors = [];
let modelResponseStatus = null;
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

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    const nativeRequestAnimationFrame = window.requestAnimationFrame.bind(window);
    window.__rbrAnimationFrames = 0;
    window.requestAnimationFrame = callback => nativeRequestAnimationFrame(time => {
      window.__rbrAnimationFrames += 1;
      callback(time);
    });
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', response => {
    if (response.url().includes('/assets/redbull-ring-2025-layout.glb')) {
      modelResponseStatus = response.status();
    }
  });

  await page.goto('http://127.0.0.1:4173/?test=1', { waitUntil: 'domcontentloaded' });
  await page.selectOption('#mapSelect', 'redbull');

  await page.waitForFunction(
    () => document.querySelector('#modelHint')?.textContent?.includes('โหลดโมเดล 3D ต้นฉบับสำเร็จ'),
    null,
    { timeout: 180000 }
  );
  if (modelResponseStatus !== 200) {
    throw new Error('Expected same-origin GLB response 200; got ' + modelResponseStatus);
  }

  await page.click('#startRace');
  try {
    await page.waitForFunction(
      () => document.querySelector('#mainMenu')?.classList.contains('hide'),
      null,
      { timeout: 10000 }
    );
  } catch (error) {
    const diagnostics = await page.evaluate(() => ({
      mainMenuClass: document.querySelector('#mainMenu')?.className,
      countText: document.querySelector('#count')?.textContent,
      modelHint: document.querySelector('#modelHint')?.textContent,
      pitStatus: document.querySelector('#pitStatus')?.textContent
    }));
    throw new Error('Race start did not complete: ' + JSON.stringify(diagnostics) + ' console=' + JSON.stringify(errors));
  }

  const countdownTrace = [];
  for (const expected of ['3', '2', '1', 'GO!']) {
    await page.waitForFunction(
      value => document.querySelector('#count')?.textContent === value,
      expected,
      { timeout: 8000 }
    );
    countdownTrace.push(expected);
  }
  await page.waitForFunction(
    () => document.querySelector('#count')?.classList.contains('hide'),
    null,
    { timeout: 8000 }
  );
  const launchCollisions = await page.evaluate(() => window.__NBR_TEST__?.().rbrCollisionCount);
  if (launchCollisions !== 0) {
    throw new Error('Unexpected collision during race launch: ' + launchCollisions);
  }

  await page.keyboard.down('w');
  await page.waitForFunction(
    () => Number.parseInt(document.querySelector('#speed')?.textContent || '0', 10) > 0,
    null,
    { timeout: 8000 }
  );
  await page.waitForTimeout(1200);
  const speedWhileAccelerating = Number.parseInt(await page.locator('#speed').innerText(), 10);
  if (speedWhileAccelerating <= 0) {
    throw new Error('Player speed stayed at zero while accelerating');
  }

  const laneBeforeSteering = await page.evaluate(() => window.__NBR_TEST__?.().lane);
  await page.keyboard.down('a');
  await page.waitForTimeout(800);
  await page.keyboard.up('a');
  const laneAfterA = await page.evaluate(() => window.__NBR_TEST__?.().lane);
  if (typeof laneBeforeSteering !== 'number' || typeof laneAfterA !== 'number' || laneAfterA <= laneBeforeSteering + 0.02) {
    throw new Error('A must move the player toward the left side (increasing lane): before=' + laneBeforeSteering + ', after=' + laneAfterA);
  }
  await page.keyboard.down('d');
  await page.waitForTimeout(800);
  await page.keyboard.up('d');
  const laneAfterD = await page.evaluate(() => window.__NBR_TEST__?.().lane);
  await page.keyboard.up('w');
  if (typeof laneAfterD !== 'number' || laneAfterD >= laneAfterA - 0.02) {
    throw new Error('D must move the player toward the right side (decreasing lane): afterA=' + laneAfterA + ', afterD=' + laneAfterD);
  }
  if (Math.abs(laneAfterA) > 1.5 || Math.abs(laneAfterD) > 1.5) {
    throw new Error('Player lane exceeded the safe asphalt envelope: A=' + laneAfterA + ', D=' + laneAfterD);
  }

  const diagnostics = await page.evaluate(() => ({
    testState: window.__NBR_TEST__?.(),
    lap: document.querySelector('#lap')?.textContent,
    position: document.querySelector('#pos')?.textContent,
    currentTime: document.querySelector('#currentTime')?.textContent,
    modelHint: document.querySelector('#modelHint')?.textContent,
    pitStatus: document.querySelector('#pitStatus')?.textContent,
    animationFrames: window.__rbrAnimationFrames
  }));

  if (errors.length) {
    throw new Error('Browser console errors: ' + JSON.stringify(errors));
  }

  console.log(JSON.stringify({
    result: 'PASS',
    glbResponseStatus: modelResponseStatus,
    countdownTrace,
    speedWhileAccelerating,
    diagnostics,
    browserConsoleErrors: errors,
    title: await page.title()
  }));
} finally {
  await browser.close();
}
