import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createSingaporeRace} from '../singapore-race.mjs';
import {createSingaporeTrack} from '../singapore-track.mjs';
import {createMonacoRace} from '../monaco-race.mjs';
import {createMonacoTrack,decodeMonacoRoute} from '../monaco-track.mjs';

const rows=await decodeMonacoRoute(await readFile(new URL('../assets/monaco-route.b64',import.meta.url),'utf8'));
for(const [track,createRace] of [[createMonacoTrack(rows),createMonacoRace],[createSingaporeTrack(),createSingaporeRace]]){
  // The same physical contact must have the same result even with lapped traffic.
  for(const start of [1.2,1.0003]) for(const direction of [-1,1]){
    let reference;
    for(const laps of [0,1,-1]){
      const race=createRace(track,{carCount:2,wetness:0});
      race.placeCar(0,start);
      race.placeCar(1,start+laps+direction*3/track.length);
      const before=race.cars.map(({routeProgress,lap,nextGate})=>({routeProgress,lap,nextGate}));
      race.step(1/60);
      assert.ok(race.events.some(e=>e.type==='car-contact'));
      const movement=race.cars.map((car,i)=>{
        assert.equal(car.lap,before[i].lap);
        assert.equal(car.nextGate,before[i].nextGate);
        const meters=(car.routeProgress-before[i].routeProgress)*track.length;
        assert.ok(Math.abs(meters)<13,track.name+' jumped '+meters+' m');
        return meters;
      });
      if(reference) movement.forEach((m,i)=>assert.ok(Math.abs(m-reference[i])<.001));
      else reference=movement;
      const [player,bot]=race.cars;
      assert.ok(direction*track.gap(player.routeProgress,bot.routeProgress)>8.2);
    }
  }
  console.log('PASS contact across laps and start line',track.name);
}
