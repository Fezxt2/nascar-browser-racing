import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage',
  '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:844,height:390}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{if(msg.text().includes('Shader Error'))errors.push(msg.text())});
  const state=()=>page.evaluate(()=>window.__NBR_TEST__());
  // Accelerate time only in this test response. The same 60 Hz game steps
  // drive through both crossings, without setting a time, progress or finish.
  await page.route('**/?test=1',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace('</script></body>',`
      window.driveLap=()=>{
        keys.w=true;
        for(let i=0;i<7200&&!raceOver;i++)simulationStep(1/60);
        keys.w=false;
      };
    </script></body>`);
    await route.fulfill({response,body});
  });
  await page.goto('http://127.0.0.1:4173/?test=1');
  await page.waitForFunction(()=>window.__NBR_BOOTED__);
  await page.click('#settingsTab');
  await page.selectOption('#cameraSelect','hood');
  await page.selectOption('#detail','low');
  await page.fill('#traffic','54');
  await page.click('#careerTab');
  assert.equal(await page.locator('#tour button:disabled').count(),4);
  await page.selectOption('#dayWeather','rain');
  await page.click('#startRace');
  await page.waitForFunction(()=>window.__NBR_TEST__().mirror.captures>=2,null,{timeout:60000});
  const s=await state();
  assert.equal(s.view,'hood');
  assert.equal(s.mode,'career');
  assert(s.rain.tiles>0 && s.rain.drops===1100);
  assert(s.mirror.triangles>1000 && s.mirror.rearDirection[0]<-.9);
  assert(s.sound.active && s.sound.rivals>0);
  await page.keyboard.press('m');
  await page.waitForSelector('#mirror',{state:'hidden'});
  await page.click('#cycleView');
  assert.equal((await state()).view,'bumper');
  await page.keyboard.press('Escape');
  assert.equal((await state()).completed,0);
  assert.equal((await state()).sound.active,false);
  await page.click('#startRace');
  await page.evaluate(()=>window.driveLap());
  await page.waitForSelector('#nextRound');
  assert.equal((await state()).completed,1);
  assert.equal((await state()).lap,1);
  await page.reload();
  await page.waitForFunction(()=>window.__NBR_BOOTED__);
  await page.click('#settingsTab');
  assert.equal(await page.inputValue('#traffic'),'54');
  assert.equal(await page.inputValue('#cameraSelect'),'bumper');
  assert.equal(await page.isChecked('#rearEnabled'),false);
  await page.click('#careerTab');
  assert.equal(await page.inputValue('#mapSelect'),'redbull');
  assert.equal(await page.locator('#tour button:disabled').count(),3);
  await page.click('#playTab');
  assert.equal(await page.locator('#tour button:disabled').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS settings, sound, reflective view, surface rain, aborted race, real Daytona lap, unlock and reload');
}finally{await browser.close()}
