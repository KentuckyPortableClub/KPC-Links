/* Prep: Park Commander and the US Trip Planner read the website-export files.
   Tiny gzip parts, no real park data. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const ROOT = path.resolve(__dirname, '..');
let fails = 0;
const check = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const gz = o => zlib.gzipSync(Buffer.from(JSON.stringify(o)));

const part = (i, n, tag, ref) => ({
  type: 'FeatureCollection', kpc_part: [i, n, tag],
  features: [{ type: 'Feature', properties: { ref: ref, name: ref }, geometry: { type: 'Polygon', coordinates: [[[-85, 37], [-84.9, 37], [-84.9, 37.1], [-85, 37]]] } }]
});
const FILES = {
  'data/pc-export/US-KY.export.json': { format: 1, files: { 'data/outlines/US-KY.geojson.gz': 'a', 'data/outlines/US-KY.p2.geojson.gz': 'b', 'data/us-key/US-KY.json': 'c' } },
  'data/us-key/US-KY.json': { parks: { 'US-1': { n: 'One', g: 'official' }, 'US-2': { n: 'Two', g: 'official' } }, counts: { parks: 2 } }
};
const GZIP = {
  'data/outlines/US-KY.geojson.gz': gz(part(1, 2, 't', 'US-1')),
  'data/outlines/US-KY.p2.geojson.gz': gz(part(2, 2, 't', 'US-2'))
};

function fakeFetch(u) {
  const q = String(u).replace(/\?.*$/, '');
  if (FILES[q]) return Promise.resolve(new Response(JSON.stringify(FILES[q]), { status: 200 }));
  if (GZIP[q]) return Promise.resolve(new Response(GZIP[q], { status: 200 }));
  return Promise.resolve(new Response('', { status: 404 }));
}
const window = { fetch: fakeFetch, DecompressionStream, Response, Blob, TextDecoder, Uint8Array, Promise };
window.window = window;
const ctx = vm.createContext(window);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'kpc-ky-export.js'), 'utf8'), ctx);

(async () => {
  const E = window.KPCKyExport;
  const fs1 = await E.features('US-1');
  const fs2 = await E.features('US-2');
  check(fs1.length === 1 && fs2.length === 1, 'both outline parts are joined and each park is found');
  check(await E.isKyRef('US-1') && !(await E.isKyRef('US-9')), 'the key says which parks it holds');
  const key = await E.key();
  check(key && key.parks['US-2'].n === 'Two', 'the key file is read');

  /* a part from a different save is not drawn */
  GZIP['data/outlines/US-KY.p2.geojson.gz'] = gz(part(2, 2, 'OTHER', 'US-2'));
  const window2 = { fetch: fakeFetch, DecompressionStream, Response, Blob, TextDecoder, Uint8Array, Promise };
  window2.window = window2;
  const ctx2 = vm.createContext(window2);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'kpc-ky-export.js'), 'utf8'), ctx2);
  check((await window2.KPCKyExport.features('US-1')).length === 0, 'parts that do not match are left out');

  /* nothing on disk: no throw, no features */
  const window3 = { fetch: () => Promise.resolve(new Response('', { status: 404 })), DecompressionStream, Response, Blob, TextDecoder, Uint8Array, Promise };
  window3.window = window3;
  const ctx3 = vm.createContext(window3);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'kpc-ky-export.js'), 'utf8'), ctx3);
  check((await window3.KPCKyExport.features('US-1')).length === 0, 'a missing export draws nothing');

  const gate = fs.readFileSync(path.join(ROOT, 'kpc-gate.js'), 'utf8');
  const maint = /var MAINT = \[([\s\S]*?)\];/.exec(gate)[1];
  const pub = /var PUBLIC = \[([\s\S]*?)\];/.exec(gate)[1];
  check(!/'kpc-planner-us.html'/.test(maint) && !/'finder.html'/.test(maint) && !/'kpc-overlap-finder.html'/.test(maint), 'Park Commander, the US Trip Planner and the overlap finder are not on the maintenance list');
  check(/'finder.html'/.test(pub) && /'kpc-planner-us.html'/.test(pub) && /'kpc-overlap-finder.html'/.test(pub), 'all three pages are open to guests');
  console.log(fails ? 'SOME FAILED' : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
