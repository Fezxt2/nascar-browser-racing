import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage',
  '--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:844,height:390}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{if(msg.text().includes('Shader Error'))errors.push(msg.text())});
  // Exercise the same fixed-step simulation while avoiding a real-time wait for pit entry.
  await page.route('**/?test=1&map=night',async route=>{
    const response=await route.fetch();
    const body=(await response.text()).replace('</script></body>',`
      window.driveToPit=()=>{
        keys.w=true;
        const phases=new Set();
        for(let i=0;i<11000&&!raceOver;i++){
          simulationStep(1/60);
          if(player.pitMode)phases.add(player.pitPhase);
          else if(phases.size)break;
        }
        keys.w=false;
        return {phases:[...phases],lap:player.lap,fuel:player.fuel,exited:!player.pitMode};
      };
    </script></body>`);
    await route.fulfill({response,body});
  });
  const state=()=>page.evaluate(()=>window.__NBR_TEST__());
  await page.goto('http://127.0.0.1:4173/?test=1&map=night');
  await page.waitForFunction(()=>window.__NBR_BOOTED__);
  assert.equal(await page.inputValue('#mapSelect'),'day');
  assert.equal(await page.getAttribute('[data-time="night"]','aria-pressed'),'true');
  await page.tap('#settingsTab');
  assert.equal(await page.inputValue('#mobileSteering'),'arrows');
  await page.selectOption('#mobileSteering','wheel');
  await page.reload();
  await page.waitForFunction(()=>window.__NBR_BOOTED__);
  assert.equal(await page.inputValue('#mobileSteering'),'wheel');
  await page.tap('#startRace');
  await page.waitForFunction(()=>window.__NBR_TEST__().go,null,{timeout:90000});
  assert((await state()).daytona.night);
  assert(await page.isVisible('#dayMap'));
  assert(await page.isVisible('#steeringWheel'));
  assert(!await page.isVisible('#left'));
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const centre=async (id,n)=>{
    const {x,y,width,height}=await page.locator('#'+id).boundingBox();
    return {x:Math.round(x+width/2),y:Math.round(y+height/2),id:n};
  };
  const gas=await centre('gas',1),wheel=await centre('steeringWheel',2);
  const radius=(await page.locator('#steeringWheel').boundingBox()).width/2;
  const at=(x,y)=>({...wheel,x:wheel.x+x*radius,y:wheel.y+y*radius});
  await touch('touchStart',gas);
  await touch('touchStart',gas,wheel);
  await touch('touchMove',gas,at(.65,0));
  await page.waitForFunction(()=>window.__NBR_TEST__().steering<-.4);
  assert((await state()).inputs.gas);
  await page.waitForFunction(()=>window.__NBR_TEST__().speed>5,null,{timeout:30000});
  await touch('touchMove',gas,at(-.7,0));
  await page.waitForFunction(()=>window.__NBR_TEST__().steering>.4);
  await touch('touchEnd',wheel);
  assert.equal((await state()).steering,0);
  assert((await state()).inputs.gas);
  await touch('touchEnd');
  assert(!(await state()).inputs.gas);
  await touch('touchStart',at(0,-.83));
  await touch('touchMove',at(.83,0));
  await page.waitForFunction(()=>window.__NBR_TEST__().steering<-.45);
  await touch('touchCancel');
  assert.equal((await state()).steering,0);
  await touch('touchStart',wheel);
  await touch('touchMove',at(-.65,0));
  await page.waitForFunction(()=>window.__NBR_TEST__().steering>.35);
  await page.click('#pause');
  assert.equal((await state()).steering,0);
  await touch('touchEnd');
  await page.click('#resume');
  await page.tap('#pit');
  const service=await page.evaluate(()=>window.driveToPit());
  assert.deepEqual(service,{phases:['in','repair','out'],lap:1,fuel:100,exited:true});
  await page.keyboard.press('Escape');
  await page.tap('#settingsTab');
  await page.selectOption('#mobileSteering','arrows');
  await page.tap('#backSetup');
  await page.tap('#startRace');
  await page.waitForFunction(()=>window.__NBR_TEST__().raceStarted);
  assert(!await page.isVisible('#steeringWheel'));
  assert(await page.isVisible('#left'));
  await touch('touchStart',await centre('left',1));
  assert.equal((await state()).steering,1);
  await touch('touchEnd');
  assert.equal((await state()).steering,0);
  assert.equal((await state()).runtimeFault,false);
  assert.deepEqual(errors,[]);
  console.log('PASS legacy night link, saved controls, two fingers, rim, slide, cancel, pause, pit, switch to arrows');
}finally{await browser.close()}
