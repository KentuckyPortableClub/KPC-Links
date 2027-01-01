// Offline test: always a dry run, and all network access is blocked.
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const assert = require('assert');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rove-count-'));
const root = path.resolve(__dirname, '..');
const preload = path.join(dir, 'block.js');
fs.writeFileSync(preload, "global.fetch = async () => { throw new Error('network blocked'); };");

function run(kind, text) {
  const payload = { key: '2026-12-31|K4ZSR|' + kind, kind, text };
  const r = cp.spawnSync(process.execPath, ['--require', preload, path.join(root, '.github/scripts/kpc_rove_posts.js')], {
    cwd: dir,
    env: { PATH: process.env.PATH, DRY_RUN: 'true', PAYLOAD: Buffer.from(JSON.stringify(payload)).toString('base64') },
    encoding: 'utf8',
  });
  assert.strictEqual(r.status, 0, r.stderr || r.stdout);
  const m = r.stdout.match(/----- rove \w+ post [^\n]*-----\n([\s\S]*?)\n-{10,}/);
  assert(m, r.stdout);
  return m[1];
}

try {
  const A = 'US-1001', B = 'US-1002', C = 'US-1003', D = 'US-1004';
  const cases = [
    ['2-fer', [[A, B]], 2],
    ['3-fer', [[A, B, C]], 3],
    ['same ref at four stops', [[A], [A, B], [C, A], [A]], 3],
    ['only the same ref', [[A], [A], [A], [A]], 1],
    ['mixed stops', [[A], [A, B], [C, D, A]], 4],
    ['case and return', [[A], [B], [A.toLowerCase()]], 2],
  ];
  for (const [name, stops, expected] of cases) {
    // Complete each planned rove to five distinct parks while preserving the stops under test.
    const refs = stops.flat();
    for (const extra of ['US-2001', 'US-2002', 'US-2003', 'US-2004', 'US-2005']) {
      if (new Set(refs.map(r => r.toUpperCase())).size >= 5) break;
      refs.push(extra);
    }
    const expectedCount = expected + refs.length - stops.flat().length;
    const text = 'K4ZSR is on a rove today with 1 park planned, starting at ' + refs[0] + '. Come find them on the air!\n\n' +
      'Parks in the plan:\n' + refs.map((r, i) => (i + 1) + '. ' + r + ' Test park').join('\n') +
      '\n\nFollow along on the KPC spots page: https://example.com/';
    const out = run('start', text);
    assert(out.includes('with ' + expectedCount + ' park' + (expectedCount === 1 ? '' : 's') + ' planned,'), name + '\n' + out);
    const seen = [];
    for (const r of refs) if (!seen.includes(r.toUpperCase())) seen.push(r.toUpperCase());
    const numbered = out.split('\n').filter(l => /^\d+\./.test(l));
    assert.deepStrictEqual(numbered, refs.map(r => (seen.indexOf(r.toUpperCase()) + 1) + '. ' + r.toUpperCase() + ' Test park'), name);
    console.log('PASS', name);
  }
  const NL = String.fromCharCode(10);
  const announcement = refs => ['K4ZSR is on a rove today with ' + refs.length + ' parks planned, starting at ' + refs[0] +
    '. Come find them on the air!', '', 'Parks in the plan:',
    ...refs.map((r, i) => (i + 1) + '. ' + r + ' Test park'), '',
    'Follow along on the KPC spots page: https://example.com/'].join(NL);

  function simulated(kind, text, key) {
    const payload = { key: '2026-12-31|K4ZSR|' + key, rove: '2026-12-31|K4ZSR', kind, text };
    const r = cp.spawnSync(process.execPath, ['--require', path.join(dir, 'mock.js'), path.join(root, '.github/scripts/kpc_rove_posts.js')], {
      cwd: dir,
      env: { PATH: process.env.PATH, DRY_RUN: 'false', PAYLOAD: Buffer.from(JSON.stringify(payload)).toString('base64'),
        ROVE_WEBHOOK_URL: 'https://discord.com/api/webhooks/1/test', FB_PAGE_ID: '1', FB_PAGE_TOKEN: 'test' },
      encoding: 'utf8',
    });
    assert.strictEqual(r.status, 0, r.stderr || r.stdout);
    return r.stdout;
  }
  fs.writeFileSync(path.join(dir, 'mock.js'),
    "const fs=require('fs');global.fetch=async(url,opt)=>{fs.appendFileSync('requests.jsonl',JSON.stringify({url:String(url),body:String(opt&&opt.body||'')})+String.fromCharCode(10));return {ok:true,json:async()=>({id:'123'})};};");
  const requests = () => fs.existsSync(path.join(dir, 'requests.jsonl'))
    ? fs.readFileSync(path.join(dir, 'requests.jsonl'), 'utf8').trim().split(NL).filter(Boolean).map(l => JSON.parse(l)) : [];

  for (const refs of [[A, B, C, D], [A, B, C, D, A.toLowerCase()]]) {
    const payload = { key: '2026-12-31|K4ZSR|start', kind: 'start', text: announcement(refs) };
    const r = cp.spawnSync(process.execPath, ['--require', preload, path.join(root, '.github/scripts/kpc_rove_posts.js')], {
      cwd: dir, env: { PATH: process.env.PATH, DRY_RUN: 'true', PAYLOAD: Buffer.from(JSON.stringify(payload)).toString('base64') },
      encoding: 'utf8',
    });
    assert.strictEqual(r.status, 0, r.stderr || r.stdout);
    assert(r.stdout.includes('A rove needs at least 5 different parks'), r.stdout);
    assert(!r.stdout.includes('----- rove start post'), r.stdout);
    assert(!/^\d+\./m.test(r.stdout), r.stdout);
  }
  assert.strictEqual(fs.existsSync(path.join(dir, 'kpc-social-state.json')), false);

  simulated('start', announcement([A, B, C, D]), 'short');
  simulated('qrt', 'K4ZSR is QRT. Next park: US-1002 Test park', 'short-qrt');
  assert.deepStrictEqual(requests(), []);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'kpc-social-state.json'))).rovePosts, {});
  console.log('PASS four distinct parks give no numbered announcement or update');

  const five = run('start', announcement([A, B, C, D, 'US-1005']));
  assert(five.split(NL).includes('1. US-1001 Test park'), five);
  assert(five.split(NL).includes('5. US-1005 Test park'), five);
  simulated('start', announcement([A, B, C, D, 'US-1005']), 'start');
  assert.strictEqual(requests().length, 2);
  assert(requests()[0].body.includes('1. US-1001 Test park'));
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'kpc-social-state.json'))).shortRovePlans, {});
  console.log('PASS five distinct parks are numbered from 1 of 5');
  fs.rmSync(path.join(dir, 'kpc-social-state.json'));

  const qrt = 'K4ZSR is QRT. Next park: US-1003 Test park';
  assert.strictEqual(run('qrt', qrt), qrt);
  assert.strictEqual(run('start', 'K4ZSR is on a rove today.'), 'K4ZSR is on a rove today.');
  assert.strictEqual(fs.existsSync(path.join(dir, 'kpc-social-state.json')), false);
  console.log('PASS QRT and unstructured announcements unchanged');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
