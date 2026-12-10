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

  await page.waitForTimeout(3500);
  await page.keyboard.down('w');
  await page.waitForTimeout(1400);
  await page.keyboard.up('w');

  const speed = await page.locator('#speed').innerText();
  if (Number.parseInt(speed, 10) <= 0) {
    throw new Error('Player speed did not increase after pressing W on Red Bull Ring.');
  }

  if (errors.length) {
    throw new Error('Browser console/page errors: ' + errors.join(' | '));
  }

  console.log(JSON.stringify({
    result: 'PASS',
    glbResponseStatus: modelResponseStatus,
    playerSpeedAfterThrottle: speed,
    title: await page.title()
  }));
} finally {
  await browser.close();
}
