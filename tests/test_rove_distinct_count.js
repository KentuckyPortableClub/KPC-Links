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
    const refs = stops.flat();
    const text = 'K4ZSR is on a rove today with 1 park planned, starting at ' + refs[0] + '. Come find them on the air!\n\n' +
      'Parks in the plan:\n' + refs.map((r, i) => (i + 1) + '. ' + r + ' Test park').join('\n') +
      '\n\nFollow along on the KPC spots page: https://example.com/';
    const out = run('start', text);
    assert(out.includes('with ' + expected + ' park' + (expected === 1 ? '' : 's') + ' planned,'), name + '\n' + out);
    const seen = [];
    for (const r of refs) if (!seen.includes(r.toUpperCase())) seen.push(r.toUpperCase());
    const numbered = out.split('\n').filter(l => /^\d+\./.test(l));
    assert.deepStrictEqual(numbered, refs.map(r => (seen.indexOf(r.toUpperCase()) + 1) + '. ' + r.toUpperCase() + ' Test park'), name);
    console.log('PASS', name);
  }
  const qrt = 'K4ZSR is QRT. Next park: US-1003 Test park';
  assert.strictEqual(run('qrt', qrt), qrt);
  assert.strictEqual(run('start', 'K4ZSR is on a rove today.'), 'K4ZSR is on a rove today.');
  assert.strictEqual(fs.existsSync(path.join(dir, 'kpc-social-state.json')), false);
  console.log('PASS QRT and unstructured announcements unchanged');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
