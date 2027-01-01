// Offline test for the Trip Planner copy/share list. Run: node tests/test_trip_copy_list.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const script = read('kpc-trip-go.js');
const link = (la, lo) => 'https://www.google.com/maps/dir/?api=1&destination=' + la + ',' + lo + '&travelmode=driving&dir_action=navigate';
const trip = [
  { p: 'POTA', c: 'US-1285', n: 'Lake Cumberland', la: 37.0, lo: -84.8 },
  { p: 'POTA', c: 'US-1273', n: 'Mammoth Cave', la: 37.123456, lo: -86.654321, upin: true, dla: 37.2, dlo: -86.1 },
  { p: 'PIN', c: 'PIN-test', n: 'Parking lot', la: 36.5, lo: -85.5 }
];

function setup(opts = {}) {
  const elements = new Map();
  class Element {
    constructor() { this.dataset = {}; this.listeners = {}; this.children = []; this.style = {}; this.html = ''; this.textContent = ''; }
    set id(v) { this._id = v; if (v && ['kpcGo', 'kpc-go-css'].includes(v)) elements.set(v, this); }
    get id() { return this._id; }
    set innerHTML(v) {
      this.html = v;
      if (this === elements.get('kgBody')) {
        elements.delete('kgCopyList'); elements.delete('kgCopyOut');
      }
      for (const m of v.matchAll(/\bid="([^"]+)"/g)) {
        if (!elements.has(m[1])) elements.set(m[1], Object.assign(new Element(), { id: m[1] }));
      }
    }
    get innerHTML() { return this.html; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    insertBefore() {}
    append(...items) { this.children.push(...items); }
    appendChild(item) { this.children.push(item); }
    replaceChildren() { this.children = []; this.textContent = ''; }
    setAttribute(k, v) { this[k] = v; }
    focus() {}
    select() { this.selected = true; }
    closest() { return this; }
  }
  const get = id => {
    if (!elements.has(id)) elements.set(id, Object.assign(new Element(), { id }));
    return elements.get(id);
  };
  const store = new Map();
  if (!opts.empty) store.set('kpcUsTrip', JSON.stringify(trip));
  if (opts.waze) store.set('kpcTripGoApp', JSON.stringify('waze'));
  const copied = [], shared = [];
  const navigator = { userAgent: opts.phone ? 'Mozilla/5.0 (Linux; Android 14) Mobile' : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' };
  if (opts.clipboard !== 'missing') navigator.clipboard = { writeText: async text => {
    if (opts.clipboard === 'fail') throw new Error('denied');
    copied.push(text);
  } };
  if (opts.share) navigator.share = async data => {
    if (opts.share !== true) { const e = new Error('share failed'); e.name = opts.share; throw e; }
    shared.push(data.text);
  };
  const document = {
    readyState: 'complete', head: new Element(),
    getElementById: id => id === 'usmap' || id === 'trip-list' ? null :
      (['kpcGo', 'kpc-go-css', 'kgBody', 'kgCopyList', 'kgCopyOut'].includes(id) ? elements.get(id) || null : get(id)),
    createElement: () => new Element()
  };
  const storage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const context = { document, navigator, window: { addEventListener() {} }, localStorage: storage, sessionStorage: storage,
    fetch: () => { throw new Error('network blocked'); }, console };
  vm.runInNewContext(script, context);
  const click = async button => {
    document.getElementById('kpcGo').listeners.click({ target: button });
    await new Promise(resolve => setImmediate(resolve));
  };
  return { document, copied, shared, click,
    copy: () => click(elements.get('kgCopyList')),
    done: i => click(Object.assign(new Element(), { id: '', dataset: { done: String(i) } })),
    el: id => elements.get(id),
    html: () => elements.get('kgBody').innerHTML
  };
}

(async () => {
  const pages = ['kpc-planner-us.html', 'kpc-trip-planner-test.html'];
  const versions = pages.map(p => {
    const m = read(p).match(/src="kpc-trip-go\.js\?v=([^"]+)"/);
    assert(m, p + ' loads the shared trip planner script');
    return m[1];
  });
  assert.strictEqual(versions[0], versions[1]);

  for (const waze of [false, true]) {
    const t = setup({ waze });
    const first = ['My trip stops',
      '1. US-1285 Lake Cumberland ' + link('37.000000', '-84.800000'),
      '2. US-1273 Mammoth Cave ' + link('37.123456', '-86.654321'),
      '3. Parking lot ' + link('36.500000', '-85.500000')];
    assert.strictEqual((t.html().match(/id="kgCopyList"/g) || []).length, 1);
    assert(t.html().includes('>Copy list</button>'));
    await t.copy();
    assert.strictEqual(t.copied[0], first.join('\n'));
    assert.strictEqual(t.el('kgCopyOut').textContent, 'Copied');

    await t.done(0);
    first[1] = '1. US-1285 Lake Cumberland (done) ' + link('37.000000', '-84.800000');
    assert(t.html().includes('NEXT STOP (2 OF 3)'));
    assert(t.html().includes('href="' + link('37.123456', '-86.654321') + '"'));
    if (waze) assert(t.html().includes('GO WITH WAZE'));
    await t.copy();
    assert.strictEqual(t.copied[1], first.join('\n'));
    await t.done(1); await t.done(2);
    await t.copy();
    assert.strictEqual((t.copied[2].match(/\(done\)/g) || []).length, 3);
    assert(!/\*\*|__|`/.test(t.copied[2]));
    assert(!t.copied[2].includes('waze.com'));
  }

  const phone = setup({ phone: true, share: true, waze: true });
  assert(phone.html().includes('>Share</button>'));
  await phone.done(0); await phone.copy();
  assert.strictEqual(phone.shared.length, 1);
  assert(phone.shared[0].includes('1. US-1285 Lake Cumberland (done)'));
  assert(phone.shared[0].includes(link('37.123456', '-86.654321')));
  assert.strictEqual(phone.copied.length, 0);

  for (const opts of [{ phone: true }, { share: true }, { phone: true, share: 'NotAllowedError' }]) {
    const t = setup(opts);
    await t.copy();
    assert.strictEqual(t.shared.length, 0);
    assert.strictEqual(t.copied.length, 1);
  }
  const cancelled = setup({ phone: true, share: 'AbortError' });
  await cancelled.copy();
  assert.strictEqual(cancelled.copied.length, 0);
  assert.strictEqual(cancelled.el('kgCopyOut').children.length, 0);

  for (const clipboard of ['fail', 'missing']) {
    const t = setup({ clipboard });
    await t.done(0); await t.copy(); await t.copy();
    const box = t.el('kgCopyOut').children.find(e => e.readOnly);
    assert(box && box.selected);
    assert.strictEqual(t.el('kgCopyOut').children.length, 2);
    const expected = setup(); await expected.done(0); await expected.copy();
    assert.strictEqual(box.value, expected.copied[0]);
  }
  assert(!setup({ empty: true }).html().includes('kgCopyList'));
  console.log('PASS trip list copy, share, done stops, Waze preference, and clipboard fallback');
})().catch(e => { console.error(e); process.exit(1); });
