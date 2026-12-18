import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright';

const url=new URL(process.env.NBR_TEST_URL||'http://127.0.0.1:4173/');
url.searchParams.set('test','1');
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__NBR_TEST__==='function');
 const hosted=existsSync(new URL('../assets/monaco.glb',import.meta.url));
 await page.selectOption('#mapSelect','monaco');
 await page.waitForFunction(expected=>window.__NBR_TEST__?.().modelState===expected,hosted?'loaded':'error',{timeout:120000});
 assert.equal(await page.locator('#pit').isVisible(),false);
 assert.equal(await page.locator('#pitHelp').isVisible(),false);
 if(!hosted){
  assert.equal(await page.locator('#mainMenu').isVisible(),true);
  assert.equal(await page.evaluate(()=>window.__NBR_TEST__().raceStarted),false);
  assert.equal(await page.locator('#monacoFile').isVisible(),true);
  assert.deepEqual(errors,[]);
  console.log('Monaco missing-asset browser recovery passed; real-model driving skipped until assets/monaco.glb is hosted');
 }else{
  await page.setInputFiles('#monacoFile',{name:'invalid.glb',mimeType:'model/gltf-binary',buffer:Buffer.from('invalid')});
  await page.waitForFunction(()=>window.__NBR_TEST__().monaco.state==='error');
  assert.equal(await page.locator('#mainMenu').isVisible(),true);
  await page.selectOption('#dayWeather','rain');
  await page.click('#startRace');
  await page.waitForFunction(()=>window.__NBR_TEST__?.().raceStarted&&window.__NBR_TEST__?.().go,null,{timeout:90000});
  const state=await page.evaluate(()=>window.__NBR_TEST__());
  assert.equal(state.monaco.cars.length,8);
  assert.equal(state.monaco.noPit,true);
  assert.equal(state.monaco.wetness,1);
  assert.ok(state.monaco.roadMeshes>0);
  assert.ok(state.monaco.wallMeshes>0);
  await page.keyboard.down('w');
  await page.waitForFunction(()=>window.__NBR_TEST__().speed>1,null,{timeout:30000});
  await page.keyboard.up('w');
  assert.ok((await page.evaluate(()=>window.__NBR_TEST__())).speed>1);
  await page.keyboard.press('p');
  assert.ok((await page.evaluate(()=>window.__NBR_TEST__())).monaco.cars.every(c=>!c.pitRequested));
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!window.__NBR_TEST__?.().raceStarted);
  await page.selectOption('#mapSelect','day');
  assert.deepEqual(errors,[]);
  console.log('Monaco real-model auto-loading, driving, rain, no-pit and track switching browser smoke passed');
 }
}finally{await browser.close()}
