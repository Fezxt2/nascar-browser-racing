import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const url='http://127.0.0.1:4173/?test=1';
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const errors=[];
async function prepare(options){
 const page=await browser.newPage(options);
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const u=new URL(route.request().url());return u.hostname==='127.0.0.1'?route.continue():route.abort()});
 await page.route('**/favicon.ico',route=>route.fulfill({status:204}));
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__NBR_TEST__==='function',null,{timeout:60000});
 return page
}
async function start(page,map){
 assert.equal(await page.locator('#mapSelect option[value="night"]').count(),0);
 await page.selectOption('#mapSelect','day');
 await page.click('[data-time="'+map+'"]');
 assert.equal(await page.getAttribute('[data-time="'+map+'"]','aria-pressed'),'true');
 await page.click('#startRace');
 await page.waitForFunction(()=>window.__NBR_TEST__().go,null,{timeout:90000});
}
const state=page=>page.evaluate(()=>window.__NBR_TEST__());
try{
 const desktop=await prepare({viewport:{width:1000,height:650}});
 for(const map of ['day','night']){
  assert.equal(await desktop.locator('#rotatePrompt').isVisible(),false);
  await start(desktop,map);
  await desktop.keyboard.down('w');
  await desktop.waitForFunction(()=>window.__NBR_TEST__().speed>8,null,{timeout:40000});
  await desktop.keyboard.up('w');
  await desktop.click('#pause');const before=(await state(desktop)).clock;
  await desktop.waitForTimeout(500);assert.equal((await state(desktop)).clock,before);
  await desktop.click('#resume');
  await desktop.waitForFunction(t=>window.__NBR_TEST__().clock>t,before,{timeout:40000});
  if(map==='night')await desktop.click('#pause');
  else await desktop.keyboard.down('w');
  await desktop.keyboard.press('Escape');
  assert(await desktop.locator('#mainMenu').isVisible());
  assert.equal(await desktop.locator('#overlay').isVisible(),false);
  const exited=await state(desktop);
  assert.equal(exited.raceStarted,false);
  assert.equal(exited.go,false);
  assert.equal(exited.inputs.gas,false);
  await desktop.keyboard.up('w');
  await desktop.waitForTimeout(300);
  assert.equal((await state(desktop)).clock,exited.clock);
 }
 await desktop.addInitScript(()=>{
  Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Storage denied','SecurityError')}});
 });
 await desktop.reload({waitUntil:'domcontentloaded'});
 await desktop.waitForFunction(()=>typeof window.__NBR_TEST__==='function');
 await desktop.selectOption('#raceModeSelect','qualifying');
 await desktop.click('#startRace');
 await desktop.waitForFunction(()=>window.__NBR_TEST__().raceStarted);
 assert.equal(await desktop.locator('#pos').textContent(),'POS 1/1');
 await desktop.close();
 const mobile=await prepare({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 assert(await mobile.locator('#rotatePrompt').isVisible());
 await mobile.setViewportSize({width:844,height:390});
 await mobile.waitForFunction(()=>!window.__NBR_TEST__().mobilePortrait);
 assert.equal(await mobile.locator('#rotatePrompt').isVisible(),false);
 await start(mobile,'day');
 const pointer=(id,type,pointerId)=>mobile.locator('#'+id).dispatchEvent(type,{pointerId,pointerType:'touch',bubbles:true,cancelable:true});
 await pointer('gas','pointerdown',11);await pointer('left','pointerdown',12);
 assert.deepEqual((await state(mobile)).inputs,{gas:true,left:true,right:false,brake:false});
 await pointer('left','pointerup',12);assert((await state(mobile)).inputs.gas);assert(!(await state(mobile)).inputs.left);
 await pointer('gas','pointercancel',11);assert(!(await state(mobile)).inputs.gas);
 // Chromium cannot resize a fullscreen window. Simulate a device that
 // leaves fullscreen before rotating and retain both orientation checks.
 await mobile.evaluate(async()=>{
  if(document.fullscreenElement)await document.exitFullscreen();
  screen.orientation?.unlock?.();
 });
 await mobile.waitForFunction(()=>!document.fullscreenElement);
 await mobile.setViewportSize({width:390,height:844});
 await mobile.waitForFunction(()=>window.__NBR_TEST__().mobilePortrait);
 const before=(await state(mobile)).clock;await mobile.waitForTimeout(500);
 assert.equal((await state(mobile)).clock,before);
 await mobile.setViewportSize({width:844,height:390});
 await mobile.waitForFunction(t=>window.__NBR_TEST__().clock>t,before,{timeout:30000});
 assert.equal((await state(mobile)).runtimeFault,false);
 assert.deepEqual(errors,[]);
 console.log('PASS Daytona day/night, no CDN, pause/resume, Esc to menu, landscape, multi-pointer input');
}finally{await browser.close()}
