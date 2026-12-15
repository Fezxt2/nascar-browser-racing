import assert from 'node:assert/strict';
import {updateSeattleQuality} from '../seattle-performance.mjs';
const s={avg:0,elapsed:0,scale:1,good:0};
for(let i=0;i<300;i++)updateSeattleQuality(s,50);
assert.equal(s.scale,.6);
for(let i=0;i<5000;i++)updateSeattleQuality(s,16);
assert.equal(s.scale,1);
const old={...s};assert.equal(updateSeattleQuality(s,1000),false);assert.deepEqual(s,old);
console.log('PASS adaptive resolution bounds, recovery and inactive frame rejection');
