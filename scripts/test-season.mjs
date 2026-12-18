import assert from 'node:assert/strict';
import {rounds,stage,unlocked,progress,finishStage} from '../season.mjs';

assert.equal(stage('night'),0);
assert(!unlocked(0,'unknown'));
for(const bad of [-1,1.5,Infinity,90,NaN])assert.equal(progress(bad),0);
const finish={mode:'career',map:'day',lap:1,best:42};
for(const invalid of [{developer:true},{lap:0},{best:Infinity},{best:0},{map:'redbull'},{mode:'race'},{mode:'qualifying'}])
  assert.equal(finishStage(0,{...finish,...invalid}),0);
let done=0;
for(const [i,[map]] of rounds.entries()){
  assert(unlocked(done,map));
  if(rounds[i+1])assert(!unlocked(done,rounds[i+1][0]));
  done=finishStage(done,{...finish,map});
  assert.equal(done,i+1);
  assert.equal(finishStage(done,{...finish,map}),done);
}
assert.equal(done,5);
console.log('Career progression, locks, repeat finishes and invalid results passed');
