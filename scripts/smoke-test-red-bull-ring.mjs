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
  const page = await browser.newPage();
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

  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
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
  await page.waitForFunction(
    () => document.querySelector('#mainMenu')?.classList.contains('hide'),
    null,
    { timeout: 10000 }
  );

  try {
    await page.waitForFunction(
      () => document.querySelector('#count')?.classList.contains('hide'),
      null,
      { timeout: 12000 }
    );
  } catch (error) {
    const diagnostics = await page.evaluate(() => ({
      animationFrames: window.__rbrAnimationFrames,
      mainMenuClass: document.querySelector('#mainMenu')?.className,
      countText: document.querySelector('#count')?.textContent,
      countClass: document.querySelector('#count')?.className,
      speed: document.querySelector('#speed')?.textContent,
      lap: document.querySelector('#lap')?.textContent,
      currentTime: document.querySelector('#currentTime')?.textContent,
      modelHint: document.querySelector('#modelHint')?.textContent,
      pitStatus: document.querySelector('#pitStatus')?.textContent,
      hidden: document.hidden
    }));
    throw new Error('Countdown did not advance: ' + JSON.stringify(diagnostics) + ' console=' + JSON.stringify(errors));
  }
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'w', bubbles: true, cancelable: true
  })));
  await page.waitForFunction(
    () => Number.parseInt(document.querySelector('#speed')?.textContent || '0', 10) > 0,
    null,
    { timeout: 6000 }
  );
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', {
    key: 'w', bubbles: true, cancelable: true
  })));

  const speed = await page.locator('#speed').innerText();
  const diagnostics = await page.evaluate(() => ({
    lap: document.querySelector('#lap')?.textContent,
    currentTime: document.querySelector('#currentTime')?.textContent,
    modelHint: document.querySelector('#modelHint')?.textContent,
    pitStatus: document.querySelector('#pitStatus')?.textContent
  }));
  if (Number.parseInt(speed, 10) <= 0) {
    throw new Error('Player speed stayed at zero: ' + JSON.stringify(diagnostics));
  }

  console.log(JSON.stringify({
    result: 'PASS',
    glbResponseStatus: modelResponseStatus,
    playerSpeedAfterThrottle: speed,
    diagnostics,
    browserConsoleErrors: errors,
    title: await page.title()
  }));
} finally {
  await browser.close();
}
