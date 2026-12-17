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
  if (!(await page.locator('[data-gearbox="auto"]').count()) || !(await page.locator('[data-gearbox="manual"]').count())) {
    throw new Error('Race setup is missing automatic/manual gearbox choices');
  }
  await page.click('[data-difficulty="medium"]');
  await page.click('[data-gearbox="manual"]');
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
      { timeout: 180000 }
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

  // Software WebGL on CI can render far below 60 FPS. The game deliberately
  // bounds physics catch-up, so countdown and race progress use simulation time.
  // Keep all gameplay assertions; allow a bounded real-time watchdog instead.
  const waitForState = async (label, predicate, arg = null, timeout = 180000) => {
    try { await page.waitForFunction(predicate, arg, { timeout }); }
    catch (error) {
      const diagnostics = await page.evaluate(() => ({
        state: window.__NBR_TEST__?.(), count: document.querySelector('#count')?.textContent,
        countClass: document.querySelector('#count')?.className,
        frames: window.__rbrAnimationFrames, menu: document.querySelector('#mainMenu')?.className
      })).catch(() => null);
      throw new Error(label + ': ' + error.message + ' diagnostics=' + JSON.stringify(diagnostics) + ' console=' + JSON.stringify(errors));
    }
  };
  const countdownTrace = [];
  await waitForState('Red Bull countdown reaches GO', () => window.__NBR_TEST__?.().go === true);
  countdownTrace.push('GO!');
  await waitForState('Red Bull countdown overlay clears', () => document.querySelector('#count')?.classList.contains('hide'));
  const aiGridStart = await page.evaluate(() => window.__NBR_TEST__?.().rivals || []);
  await waitForState('Red Bull AI grid advances', before => {
    const rivals = window.__NBR_TEST__?.().rivals || [];
    return rivals.length === 7 && rivals.filter((car, index) => car.speed > 8 && car.routeProgress > before[index].routeProgress).length >= 6;
  }, aiGridStart);
  const aiGridEnd = await page.evaluate(() => window.__NBR_TEST__?.().rivals || []);
  if (aiGridStart.length !== 7 || aiGridEnd.length !== 7 ||
      aiGridEnd.filter((car, index) => car.speed > 8 && car.routeProgress > aiGridStart[index].routeProgress).length < 6) {
    throw new Error('Red Bull Ring AI grid is not advancing: ' + JSON.stringify({ start: aiGridStart, end: aiGridEnd }));
  }
  await page.keyboard.press('e');
  const manualGearUp = await page.evaluate(() => window.__NBR_TEST__?.().gear);
  if (manualGearUp !== 2) throw new Error('E must shift manual gearbox from 1 to 2; got ' + manualGearUp);
  await page.keyboard.press('q');
  const manualGearDown = await page.evaluate(() => window.__NBR_TEST__?.().gear);
  if (manualGearDown !== 1) throw new Error('Q must shift manual gearbox from 2 to 1; got ' + manualGearDown);
  const launchCollisions = await page.evaluate(() => window.__NBR_TEST__?.().rbrCollisionCount);
  if (launchCollisions !== 0) {
    throw new Error('Unexpected collision during race launch: ' + launchCollisions);
  }

  await page.keyboard.down('w');
  await page.waitForFunction(
    () => Number.parseInt(document.querySelector('#speed')?.textContent || '0', 10) > 0,
    null,
    { timeout: 180000 }
  );
  // Wait for actual acceleration rather than elapsed wall time.
  const speedWhileAccelerating = Number.parseInt(await page.locator('#speed').innerText(), 10);
  if (speedWhileAccelerating <= 0) {
    throw new Error('Player speed stayed at zero while accelerating');
  }
  await waitForState('Manual gearbox reaches redline', () => (window.__NBR_TEST__?.().rpm || 0) >= 7900);
  const manualRpmAtLimit = await page.evaluate(() => window.__NBR_TEST__?.().rpm);
  const limiterActive = await page.evaluate(() => window.__NBR_TEST__?.().revLimiter);
  const shiftWarningActive = await page.evaluate(() => window.__NBR_TEST__?.().shiftWarning);
  if (!limiterActive || !shiftWarningActive || manualRpmAtLimit < 7900) {
    throw new Error('Manual gearbox must show shift warning and rev limiter near redline: rpm=' + manualRpmAtLimit + ', limiter=' + limiterActive + ', warning=' + shiftWarningActive);
  }
  await page.keyboard.press('e');
  const rpmAfterUpshift = await page.evaluate(() => window.__NBR_TEST__?.().rpm);
  if ((await page.evaluate(() => window.__NBR_TEST__?.().gear)) !== 2 || rpmAfterUpshift >= manualRpmAtLimit) {
    throw new Error('Upshifting must reduce engine RPM: before=' + manualRpmAtLimit + ', after=' + rpmAfterUpshift);
  }

  const laneBeforeSteering = await page.evaluate(() => window.__NBR_TEST__?.().lane);
  await page.keyboard.down('a');
  try {
    await page.waitForFunction(before => { const lane=window.__NBR_TEST__?.().lane; return typeof lane==='number' && lane > before + 0.02; }, laneBeforeSteering, { timeout: 180000 });
  } finally { await page.keyboard.up('a'); }
  const laneAfterA = await page.evaluate(() => window.__NBR_TEST__?.().lane);
  if (typeof laneBeforeSteering !== 'number' || typeof laneAfterA !== 'number' || laneAfterA <= laneBeforeSteering + 0.02) {
    throw new Error('A must move the player toward the left side (increasing lane): before=' + laneBeforeSteering + ', after=' + laneAfterA);
  }
  await page.keyboard.down('d');
  try {
    await page.waitForFunction(before => { const lane=window.__NBR_TEST__?.().lane; return typeof lane==='number' && lane < before - 0.02; }, laneAfterA, { timeout: 180000 });
  } finally { await page.keyboard.up('d'); }
  const laneAfterD = await page.evaluate(() => window.__NBR_TEST__?.().lane);
  await page.keyboard.up('w');
  if (typeof laneAfterD !== 'number' || laneAfterD >= laneAfterA - 0.02) {
    throw new Error('D must move the player toward the right side (decreasing lane): afterA=' + laneAfterA + ', afterD=' + laneAfterD);
  }
  if (Math.abs(laneAfterA) > 1.5 || Math.abs(laneAfterD) > 1.5) {
    throw new Error('Player lane exceeded the safe asphalt envelope: A=' + laneAfterA + ', D=' + laneAfterD);
  }

  await page.keyboard.up('w');
  await page.click('#pause');
  await page.click('#toMenu');
  await page.click('[data-gearbox="auto"]');
  await page.selectOption('#mapSelect', 'day');
  await page.click('#startRace');
  await page.waitForFunction(() => document.querySelector('#mainMenu')?.classList.contains('hide'), null, { timeout: 180000 });
  await waitForState('Daytona countdown reaches GO', () => window.__NBR_TEST__?.().go === true);
  await waitForState('Daytona countdown overlay clears', () => document.querySelector('#count')?.classList.contains('hide'));
  await page.keyboard.down('w');
  await waitForState('Daytona automatic upshift', () => (window.__NBR_TEST__?.().gear || 1) >= 2);
  const automaticGear = await page.evaluate(() => window.__NBR_TEST__?.().gear);
  await page.keyboard.up('w');
  if (automaticGear < 2) throw new Error('Automatic gearbox did not shift up under acceleration');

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
    manualGearUp,
    manualGearDown,
    automaticGear,
    diagnostics,
    browserConsoleErrors: errors,
    title: await page.title()
  }));
} finally {
  await browser.close();
}


await import('./smoke-test-shared.mjs');
