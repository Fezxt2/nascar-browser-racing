import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { SeattleRoute } from '../seattle-route.mjs';

const model = gunzipSync(readFileSync(new URL('../assets/seattle.glb.gz', import.meta.url)));
const data = JSON.parse(readFileSync(new URL('../assets/seattle-route-with-bounds.json', import.meta.url), 'utf8'));
assert.equal(model.toString('ascii', 0, 4), 'glTF', 'The bundled file must decode to GLB');
assert.equal(model.readUInt32LE(4), 2, 'The model must use glTF 2');
assert.equal(model.readUInt32LE(8), model.length, 'The full model must be bundled');
assert.equal(createHash('sha256').update(model).digest('hex'), data.sourceSha256, 'The route must describe this exact model');
assert.equal(data.sourceSha256, '0d10865afdc1cb66bd18225303adb61ca73b50ea0b6fca13085a8c22d05c571c');
const scene = JSON.parse(model.toString('utf8', 20, 20 + model.readUInt32LE(12)));
for (const item of [...(scene.buffers || []), ...(scene.images || [])]) {
  assert.ok(!item.uri || item.uri.startsWith('data:'), 'The bundled model must not need missing external resources');
}
const route = new SeattleRoute(data);
assert.equal(route.n, data.sampleCount, 'Every measured route sample must be present');
console.log(JSON.stringify({ test: 'Seattle bundled assets', result: 'PASS', modelBytes: model.length, routeSamples: route.n }));
