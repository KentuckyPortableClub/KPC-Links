/* KPC app: the 📻 RADIO tab (Opus, Oct 27; Brandon: 'a screen dedicated to changing the radio frequency and all the stuff available
   to change through cat … basically work SSB from the app when in cat and never have to touch the radio'; 'radio interface also desktop
   and power options on off for both'). The radio THIS device controls over CAT (the PC, or a tablet plugged into the radio).
   A phone on the remote link has the same controls on its REMOTE tab (that radio is the PC's), so this tab hides itself there.
   Big VFO (wheel / arrows / − + / tap to type), band + mode buttons (DATA-L too), filter width, NB / NR / NOTCH, RF power, mic gain,
   the meters (analog or digital) + 🔧 TUNE (the radio's antenna tuner), ⏻ RADIO ON / OFF, 🎙 HOLD TO TALK through this computer's
   microphone, and the voice keyer's memories. Set-only controls remember what was asked last (localStorage kpcRmEx, the same memory the
   PC uses for the phone's panel). Nothing here when the radio is not connected: a CONNECT card instead. */
(function (G) {
  'use strict';
  const AP = G.KPCApp, $ = id => document.getElementById(id); if (!AP || !G.KPCCat) return;
  const esc = AP.esc, K = G.KPCCat;
  const LS = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const SV = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const EX = Object.assign({ width: 2400, notch: 0, nb: 0, nr: 0, power: 100, mic: 50 }, LS('kpcRmEx', {}));
  const saveEx = () => SV('kpcRmEx', EX);
  const S = Object.assign({ step: 1000 }, LS('kpcAppRadio', {}));
  const save = () => SV('kpcAppRadio', S);
  const BANDS = ['160m', '80m', '60m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m', '2m'];
  const MODES = [['LSB', 'LSB'], ['USB', 'USB'], ['CW', 'CW'], ['AM', 'AM'], ['FM', 'FM'], ['DATA', 'DATA-U'], ['DATAL', 'DATA-L']];
  const WID = { ssb: [1800, 2100, 2400, 2700, 3000], cw: [100, 200, 300, 500, 800, 1200], am: [3000, 6000, 9000] };
  const STEPS = [10, 100, 500, 1000, 5000, 10000];
  let RIG = { khz: 0, mode: '' }, busy = false, SPOTS = null;

  /* the screen + its tab */
  const main = document.querySelector('main');
  if (main && !$('scrRadio')) main.insertAdjacentHTML('beforeend', `<section class="scr" id="scrRadio" aria-label="The radio">
    <div class="rdoff" id="rdOff"><h2>📻 The radio</h2><p>Connect the radio (CAT) to run it from here: frequency, band, mode, filter, noise blanker / reduction, power, mic gain, meters, the tuner, power on / off, and talk through this computer.</p>
      <div class="row"><button type="button" class="b gold" id="rdConn">📻 CONNECT THE RADIO</button><button type="button" class="b" id="rdPwrOnOff">⏻ RADIO ON</button><button type="button" class="b" id="rdSet">⚙ RADIO SETTINGS</button></div><p class="hint" id="rdOffT"></p></div>
    <div class="rdon" id="rdOn" hidden>
      <div class="rdtop">
        <div class="rdvfo"><button type="button" class="ic big" id="rdDn" aria-label="Down one step">−</button>
          <button type="button" class="rdkhz" id="rdKhz" title="Tap to type a frequency · mouse wheel or ↑ ↓ to tune"><b id="rdMhz">—</b><small id="rdHz"></small><i id="rdMode"></i></button>
          <button type="button" class="ic big" id="rdUp" aria-label="Up one step">+</button></div>
        <div class="chips rdsteps" id="rdSteps"></div>
        <div class="chips rdbands" id="rdBands"></div>
        <div class="chips rdmodes" id="rdModes"></div>
        <div class="chips spstrip" id="rdSpots" hidden aria-label="Spots on this band"></div>
      </div>
      <div class="rdgrid">
        <div class="card rdctl"><h2>Receive &amp; transmit</h2>
          <div class="grid2"><label class="e" id="rdWidthW">FILTER WIDTH<select id="rdWidth"></select></label>
            <label class="e slide" id="rdPowerW">RF POWER <b id="rdPowerT"></b><input type="range" id="rdPower" min="5" max="100" step="5"></label>
            <label class="e slide" id="rdMicW">MIC GAIN <b id="rdMicT"></b><input type="range" id="rdMic" min="0" max="100" step="5"></label></div>
          <div class="btns"><button type="button" class="b" data-rx="nb">NB</button><button type="button" class="b" data-rx="nr">NR</button><button type="button" class="b" data-rx="notch">NOTCH</button></div>
          <p class="hint" id="rdNoEx"></p></div>
        <div class="card rdmet"><h2>Meters</h2><div id="rdMet"></div></div>
      </div>
      <div class="rdbig"><button type="button" class="b rdtune" id="rdTune">🔧 TUNE (antenna tuner)</button><button type="button" class="b" id="rdPwrOn">⏻ RADIO ON</button><button type="button" class="b" id="rdPwrOff">⏻ RADIO OFF</button></div>
      <button type="button" class="chip vmodc" id="rdVmod" title="Who does the talking when the app sends voice: tap to change"></button>
      <div class="strip rdvk" id="rdVk" aria-label="Voice keyer"></div>
      <div class="rdlv" id="rdLv"></div>
      <button type="button" class="talk" id="rdTalk">🎙 HOLD TO TALK <small>(this computer's microphone)</small></button>
      <div class="row"><button type="button" class="b sm" data-lvlh="voice">🎚 SET MY VOICE LEVEL</button></div>
      <div class="strip" id="rdVoice" aria-label="Voice shaping"><span class="kv"><i>VOICE</i></span><button type="button" class="chip" data-rvoice="natural" title="Your voice as it is">NATURAL</button><button type="button" class="chip" data-rvoice="punch" title="A little brighter and tighter">PUNCH</button><button type="button" class="chip" data-rvoice="contest" title="Bright and compressed, like a contest mic: cuts through a pile-up">CONTEST</button></div>
      <p class="hint" id="rdTalkH">Voice from this computer goes to the radio's USB sound card: the radio's SSB MOD SOURCE must be REAR (or STATION → Radio control → VOICE FROM THIS DEVICE = DATA). Keyboard: hold <b>Space</b> on this screen to talk.</p>
    </div>
  </section>`);
  const tabs = document.querySelector('.tabs');
  if (tabs && !tabs.querySelector('[data-go="radio"]')) { const sp = tabs.querySelector('[data-go="spots"]'); sp.insertAdjacentHTML('afterend', '<button type="button" data-go="radio"><i>📻</i><span>RADIO</span></button>'); tabs.querySelector('[data-go="radio"]').onclick = () => AP.go('radio'); }

  const onLink = () => !!(G.KPCRemote && !KPCRemote.base && KPCRemote.link && KPCRemote.link().on);
  /* 0.9.20 (Brandon, phone as remote: 'Radio page freq doesn't match the radio on the PC'): on the link, with no radio of its own connected,
     the RADIO page shows and controls the PC's radio (its state comes with the PC's state messages). */
  const pcRig = () => { if (!G.KPCRemote || KPCRemote.base || !KPCRemote.link().paired || K.connected()) return null; const st = KPCRemote.state && KPCRemote.state(); if (!st) return null;
    const khz = (st.rig && st.rig.khz) || st.khz || 0; return { khz, mode: (st.phone || (st.rig && st.rig.mode) || st.mode || ''), catConn: !!st.catConn }; };
  function tabVis() { const t = tabs && tabs.querySelector('[data-go="radio"]'); if (t) t.hidden = onLink() && !pcRig(); }
  const mhzTxt = k => { if (!(k > 0)) return ['—', '']; const hz = Math.round(k * 1000); const m = Math.floor(hz / 1e6), r = String(hz % 1e6).padStart(6, '0'); return [m + '.' + r.slice(0, 3), '.' + r.slice(3, 6)]; };   /* 0.9.20: keep all 3 Hz digits (was 2, dropping the 1 Hz digit) */
  const kindOf = m => /CW/.test(m) ? 'cw' : /AM/.test(m) ? 'am' : 'ssb';
  function draw() {
    if (document.body.dataset.screen !== 'radio') return;
    tabVis();
    const pc = pcRig(); if (pc) { RIG = { khz: pc.khz, mode: pc.mode }; }
    { let n = $('rdPcNote'); if (!n && $('rdOn')) { n = document.createElement('div'); n.id = 'rdPcNote'; n.className = 'st'; $('rdOn').insertAdjacentElement('beforebegin', n); }
      if (n) { const lo = !!(G.KPCRemote && KPCRemote.logOnly && KPCRemote.logOnly()); n.hidden = !pc; n.className = 'st' + (lo ? ' bad' : '');
        n.textContent = !pc ? '' : lo ? '📻 Showing the PC radio. 📒 SHARE THE LOG ONLY is on for this device (STATION → Remote), so it cannot change or key the PC radio. Turn it off to control the PC radio from here.' : '📻 Showing the radio on the PC (' + ((KPCRemote.link() || {}).name || 'PC') + '). Tuning here moves that radio.'; } }   /* 0.9.20 */
    const on = K.connected() || !!(pc && pc.catConn); $('rdOff').hidden = on; $('rdOn').hidden = !on;
    if (!on) { const st = (AP.catMsg && AP.catMsg()) || {}; $('rdOffT').textContent = st.t || ''; $('rdPwrOnOff').hidden = !!(K.canOn && !K.canOn()); return; }   /* 0.9.20: RADIO ON stays on the not-connected card (wakes a radio that is off) */
    const [a, b] = mhzTxt(RIG.khz); $('rdMhz').textContent = a; $('rdHz').textContent = b; $('rdMode').textContent = RIG.mode === 'DATAL' ? 'DATA-L' : RIG.mode === 'DATA' ? 'DATA-U' : RIG.mode || '';
    const band = (G.KPCLog && KPCLog.band(RIG.khz)) || '';
    $('rdSteps').innerHTML = STEPS.map(s => `<button type="button" class="chip${S.step === s ? ' on' : ''}" data-rstep="${s}">${s >= 1000 ? s / 1000 + ' kHz' : s + ' Hz'}</button>`).join('');
    const bc = G.KPCSpots && KPCSpots.bandCounts ? KPCSpots.bandCounts() : {};
    $('rdBands').innerHTML = BANDS.map(x => `<button type="button" class="chip${x === band ? ' on' : ''}" data-rband="${x}">${x}${bc[x] ? '<small class="bn">' + bc[x] + '</small>' : ''}</button>`).join('');
    if (G.KPCSpots && KPCSpots.strip) { if (!SPOTS) SPOTS = KPCSpots.strip($('rdSpots'), { band: () => (G.KPCLog && KPCLog.band(RIG.khz)) || '', max: 16, tap: s => { tuneTo(s.khz, s.mode === 'FT8' || s.mode === 'FT4' ? 'DATA' : /^(SSB|USB|LSB)$/.test(s.mode) ? (s.khz < 10000 && !(s.khz >= 5300 && s.khz <= 5410) ? 'LSB' : 'USB') : s.mode || ''); if (G.KPCLog && KPCLog.prefill) KPCLog.prefill({ call: s.call, refs: s.refs, mode: s.mode, khz: s.khz, g: s.grid, st: s.st }); AP.toast('📻 ' + s.call + ' · ' + (s.khz / 1000).toFixed(4).replace(/0$/, '') + ' ' + (s.mode || '') + ' — the log line is filled in.', 3000); } }); else SPOTS.update(); }
    $('rdModes').innerHTML = MODES.map(([k, l]) => `<button type="button" class="chip mode${RIG.mode === k ? ' on' : ''}" data-rmode="${k}">${l}</button>`).join('');
    const ex = K.extras ? K.extras() : [], kd = kindOf(RIG.mode), wl = WID[kd];
    $('rdWidthW').hidden = !ex.includes('width'); $('rdPowerW').hidden = !ex.includes('power'); $('rdMicW').hidden = !ex.includes('mic');
    const wsel = $('rdWidth'); if (document.activeElement !== wsel) { const cur = wl.reduce((p, c) => Math.abs(c - EX.width) < Math.abs(p - EX.width) ? c : p, wl[0]); wsel.innerHTML = wl.map(w => `<option value="${w}"${w === cur ? ' selected' : ''}>${w >= 1000 ? (w / 1000).toFixed(1) + ' kHz' : w + ' Hz'}</option>`).join(''); }
    const pw = $('rdPower'); if (document.activeElement !== pw) { const m = G.KPCMeters && KPCMeters.last && KPCMeters.last(); pw.value = (m && m.pwr != null) ? m.pwr : EX.power; $('rdPowerT').textContent = pw.value + ' %'; }
    const mc = $('rdMic'); if (document.activeElement !== mc) { mc.value = EX.mic; $('rdMicT').textContent = mc.value; }
    document.querySelectorAll('[data-rx]').forEach(x => { const n = x.dataset.rx; x.hidden = !ex.includes(n); x.classList.toggle('on', !!EX[n]); x.textContent = n.toUpperCase() + (EX[n] ? ' ON' : ' OFF'); });
    $('rdNoEx').textContent = ex.length ? '' : 'This radio family takes only frequency and mode over CAT.';
    $('rdTune').hidden = !ex.includes('atu');
    $('rdPwrOn').hidden = !!(K.canOn && !K.canOn());   /* 0.9.9: the FTX-1 cannot be switched on over CAT (PS takes only 0) */
    if ($('rdLv') && !$('rdLv').innerHTML) $('rdLv').innerHTML = (AP.lvHtml ? AP.lvHtml('vc') : '') + '<div class="row"><button type="button" class="b" data-mon>🔊 HEAR HERE</button></div>' + (AP.lvHtml ? AP.lvHtml('mon') : '');
    const vk = G.KPCVoice ? KPCVoice.names().filter(x => x.has) : [];
    $('rdVk').innerHTML = vk.length ? '<span class="kv"><i>VOICE KEYER</i></span>' + vk.map(x => `<button type="button" class="chip${KPCVoice.playing() === x.i ? ' on' : ''}" data-rvk="${x.i}">${x.i + 1} ${esc(x.n)}</button>`).join('') + '<button type="button" class="chip halt" data-rvk="stop">⏹ STOP</button>' : '';
    $('rdVk').hidden = !vk.length;
    { const c = $('rdVmod'); if (c && AP.vmodName) { const t = '🎙 VOICE: ' + AP.vmodName() + ' ▾'; if (c.textContent !== t) c.textContent = t; } }
  }
  /* moving the radio */
  async function tuneTo(khz, mode) {
    if (pcRig()) { if (G.KPCRemote.logOnly && KPCRemote.logOnly()) { AP.toast('📒 SHARE THE LOG ONLY is on for this device (STATION → Remote), so it cannot change the PC radio. Turn it off to control the PC radio from here.', 6000, 'bad'); return; }
      if (!(khz > 100)) return; RIG = { khz, mode: mode || RIG.mode }; draw(); KPCRemote._out({ t: 'vfo', khz, mode: mode || RIG.mode || '' }); return; }   /* 0.9.20: the PC's radio */
    if (!(khz > 100) || busy) return; if (AP.txing()) { AP.toast('Transmitting: wait for it to end.', 2500, 'bad'); return; }
    busy = true; RIG.khz = khz; if (mode) RIG.mode = mode; draw();
    try { const ok = await K.tune(khz, mode || RIG.mode || ''); if (!ok) AP.toast('The radio did not take ' + (khz / 1000).toFixed(3) + ' MHz.', 3000, 'bad');
      const r = await K.read(); if (r && r.khz) { RIG = { khz: r.khz, mode: r.mode || RIG.mode }; AP.fire('dial', r); } }
    finally { busy = false; draw(); }
  }
  let pend = 0, pendT = 0;   /* wheel / arrows / − +: steps add up, the radio gets one command per 120 ms */
  function nudge(n) { if (!RIG.khz) return; pend += n; RIG.khz = Math.round((RIG.khz + n * S.step / 1000) * 1000) / 1000; draw(); clearTimeout(pendT); pendT = setTimeout(() => { pend = 0; tuneTo(RIG.khz, RIG.mode); }, 120); }
  document.addEventListener('click', e => {
    const st = e.target.closest('[data-rstep]'); if (st) { S.step = +st.dataset.rstep; save(); draw(); return; }
    const bd = e.target.closest('[data-rband]'); if (bd && G.KPCRigX && KPCRigX.bandMem(bd.dataset.rband)) { const mm = KPCRigX.bandMem(bd.dataset.rband);   /* Nov 6: 📍 band memory (kpc-rigx.js) */
      tuneTo(mm.khz, mm.mode).then(() => { if (mm.w && K.extras && K.extras().includes('width') && mm.w !== EX.width) { EX.width = mm.w; saveEx(); K.extra('width', mm.w); draw(); } }); return; }
    if (bd) { const b = bd.dataset.rband, m = RIG.mode || 'SSB', k = G.KPCLog && KPCLog.bandKhz ? KPCLog.bandKhz(b, /DATA/.test(m) ? 'FT8' : m) : 0; const mm = /^(LSB|USB)$/.test(m) ? (k < 10000 && !(k >= 5300 && k <= 5410) ? 'LSB' : 'USB') : m; if (k) tuneTo(k, mm); return; }
    const md = e.target.closest('[data-rmode]'); if (md) { tuneTo(RIG.khz, md.dataset.rmode); return; }
    const rx = e.target.closest('[data-rx]'); if (rx) { const n = rx.dataset.rx; EX[n] = EX[n] ? 0 : 1; saveEx(); draw(); K.extra(n, EX[n]).then(ok => { if (!ok) AP.toast('This radio does not take ' + n.toUpperCase() + ' over CAT.', 3000, 'bad'); }); return; }
    const vk = e.target.closest('[data-rvk]'); if (vk) { if (vk.dataset.rvk === 'stop') KPCVoice.stop('Stopped.'); else KPCVoice.play(+vk.dataset.rvk); setTimeout(draw, 200); return; }
  });
  $('rdUp').onclick = () => nudge(1); $('rdDn').onclick = () => nudge(-1);
  $('rdKhz').addEventListener('wheel', e => { e.preventDefault(); nudge(e.deltaY < 0 ? 1 : -1); }, { passive: false });
  if ($('rdVmod')) $('rdVmod').onclick = () => AP.vmodSheet && AP.vmodSheet();   /* Nov 19: the voice choice by the voice keyer */
  AP.on('vmod', () => draw());
  $('rdKhz').onclick = () => { AP.sheet('📻 Frequency', `<label class="e wide">FREQUENCY (MHz or kHz)<input id="rdK" inputmode="decimal" value="${RIG.khz ? (Math.round(RIG.khz * 1000) / 1e6).toFixed(6) : ''}"></label><div class="row"><button type="button" class="b gold" id="rdKGo">GO</button></div>`);
    const go = () => { let v = parseFloat($('rdK').value); if (!isFinite(v)) return; if (v < 1000) v *= 1000; AP.shut(); tuneTo(Math.round(v * 1000) / 1000, ''); }; $('rdKGo').onclick = go; $('rdK').addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); setTimeout(() => $('rdK').select(), 50); };
  $('rdWidth').onchange = () => { EX.width = +$('rdWidth').value; saveEx(); K.extra('width', EX.width).then(ok => { if (!ok) AP.toast('The radio did not take the filter width.', 3000, 'bad'); }); };
  [['rdPower', 'power', ' %'], ['rdMic', 'mic', '']].forEach(([id, n, u]) => { const r = $(id); r.oninput = () => { $(id + 'T').textContent = r.value + u; }; r.onchange = () => { EX[n] = +r.value; saveEx(); K.extra(n, EX[n]).then(ok => { if (!ok) AP.toast('The radio did not take ' + n + '.', 3000, 'bad'); }); }; });
  $('rdTune').onclick = async () => { if (AP.txing()) return; if (G.KPCRigX) { KPCRigX.tuneAsk(); return; }   /* Nov 6: asks first, then reports the SWR */ const ok = await K.extra('atu', 1); AP.toast(ok ? '🔧 The radio\'s tuner is tuning: watch the SWR.' : 'The radio did not take the tune command.', 3500, ok ? 'log' : 'bad'); };
  let PWRON = false;   /* 0.9.20 review: one RADIO ON at a time (it can take about 9 s) */
  $('rdPwrOn').onclick = async () => { if (PWRON) return; if (K.canOn && !K.canOn()) { AP.toast('This radio cannot be switched on over the cable: press its own power button, then 📻 CONNECT.', 5000); return; }   /* 0.9.9: FTX-1 */ PWRON = true; let ok = false; try { ok = K.power ? await K.power(true) : false; } finally { PWRON = false; } const pm = ok && K.powerMsg ? K.powerMsg() : ''; const fl = ok && K.get && K.get().link === 'flrig';   /* review: flrig never answers a power command, so its 'sent, no answer yet' is not a failure */
    AP.toast(ok ? (pm === 'radio is on' ? '⏻ The radio is on.' : fl ? '⏻ RADIO ON sent to flrig.' : '⏻ RADIO ON sent, no answer yet: the radio may still be starting.') : 'The radio did not take RADIO ON' + (pm ? ' (' + pm + ')' : '') + '.', 4000, ok && pm === 'radio is on' ? 'log' : ok && fl ? '' : 'bad'); if (ok) setTimeout(() => K.connect(false).then(() => { AP.keyCheck(); draw(); }), 4000); };   /* 0.9.20: says what the radio answered */
  $('rdPwrOff').onclick = () => { AP.sheet('⏻ Turn the radio OFF?', '<p>The radio switches off. RADIO ON can wake it again over the same cable (most Yaesu / Kenwood / Icom radios; some need their USB powered).</p><div class="row"><button type="button" class="b halt" id="rdOffGo">⏻ YES, TURN IT OFF</button></div>');
    $('rdOffGo').onclick = async () => { AP.shut(); if (AP.txing()) return; const ok = K.power ? await K.power(false) : false; const pm = ok && K.powerMsg ? K.powerMsg() : ''; AP.toast(ok ? (pm === 'radio off' ? '⏻ The radio is off.' : '⏻ RADIO OFF sent, no answer yet: the radio still answers.') : 'The radio did not take RADIO OFF.', 3500, ok && pm === 'radio off' ? 'log' : 'bad'); }; };
  $('rdPwrOnOff').onclick = () => $('rdPwrOn').click();   /* 0.9.20: same as RADIO ON on the connected screen */
  $('rdConn').onclick = () => { const b = $('stConn'); if (b && $('stRig') && $('stRig').value) b.click(); else { AP.go('station'); const c = $('stRig'); if (c) c.scrollIntoView({ block: 'center' }); AP.toast('Pick your radio in MY RADIO, then CONNECT RADIO.', 4000); } setTimeout(draw, 2500); setTimeout(draw, 6000); };
  $('rdSet').onclick = () => { AP.go('station'); const c = $('stRig'); if (c) c.scrollIntoView({ block: 'center' }); };

  /* 🎙 HOLD TO TALK through this computer's microphone (the voice keyer's mic choice); voice PTT = kpc-app pttOn(…, {voice}) */
  let TALK = null, HELD = false;   /* Fable Nov 19 review: HELD = the button / Space is still down (a release while the sound was still starting used to key with nobody holding) */
  async function talkDown() {
    HELD = true;
    if (TALK) return; const cls = AP.S.cls || 'E';
    if (!AP.canKey()) { AP.toast('Nothing can key the radio yet: connect it (CAT) or pick VOX.', 4000, 'bad'); return; }
    if (AP.txing()) { AP.toast('Already transmitting.', 2500, 'bad'); return; }
    if (RIG.khz && /^(LSB|USB|AM|FM|DATA|DATAL)$/.test(RIG.mode || '') && !AP.bandPlan.allowed(RIG.khz, cls, 'SSB')) { AP.toast('🎙 Voice is not allowed on ' + (RIG.khz / 1000).toFixed(3) + (AP.S.cls ? ' for your licence' : '') + ': move to the phone part of the band.', 5000, 'bad'); return; }
    if (/CW/.test(RIG.mode || '')) { AP.toast('The radio is in CW: pick LSB / USB first.', 3000, 'bad'); return; }
    if (AP.native) { AP.toast('🎙 On a phone at the radio, talk into the radio\'s own microphone.', 4000); return; }
    if (!AP.running()) { if (!(await AP.start())) return; if (!HELD || TALK) return; }
    /* Nov 8 (Brandon: 'key is little delayed'): key the radio AT ONCE, while the microphone opens (and the mic stays warm for a
       minute after you let go, so the next press does not wait for Windows to open it again) */
    TALK = { t0: Date.now() }; $('rdTalk').classList.add('on');
    const T0 = TALK; T0.key = AP.pttOn(true, { voice: true });
    try {
      const mic = (G.KPCVoice && KPCVoice.S && KPCVoice.S.mic) || '';
      clearTimeout(WARM.t);
      let st = WARM.st && WARM.dev === mic && WARM.st.getAudioTracks().some(t => t.readyState === 'live') ? WARM.st : null;
      if (!st) { AP.toast('🎙 Opening the microphone… start talking when the 🎙 bar moves.', 2500); if (WARM.st) WARM.st.getTracks().forEach(t => t.stop()); st = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: mic ? { exact: mic } : undefined, echoCancellation: false, noiseSuppression: true, autoGainControl: false } }); WARM.st = st; WARM.dev = mic; }   /* Nov 18 (OP-W2): the browser's auto gain fought the compressor: off, the limiter keeps the peaks */
      if (TALK !== T0) { coolMic(); return; }
      /* Nov 11: 🗣 DIGITAL VOICE on (kpc-dv-ui.js strip) = the mic goes out through the FreeDV modem; off = exactly the old call */
      TALK.st = st; TALK.p = G.KPCDV && KPCDV.on() ? AP.audio.pipe(st, AP.S.voice || 'natural', { dv: true }) : AP.audio.pipe(st, AP.S.voice || 'natural'); if (!TALK.p) throw new Error('the sound is not running');
      if (TALK.p.level) TALK.p.level(+AP.S.vdb || 0);
      const micAt = Date.now();
      const keyed = await T0.key; if (TALK !== T0) return; if (!keyed) throw new Error('the radio did not key');
      /* Nov 18 SSB review (1.2-D): what was said between the press and the radio keying (the DATA switch, a cold mic) is held in a delay
         line and goes out right after key-up, instead of being cut off; the release waits the same time so the tail isn't cut either */
      if (TALK.p.delay) TALK.p.delay((Date.now() - (st === WARM.st && micAt - T0.t0 < 50 ? T0.t0 : micAt)) / 1000 + 0.03);
      TALK.p.gate(true);
      TALK.lim = setTimeout(() => { talkUp(); AP.toast('🎙 Talk limit: PTT let go.', 3000); }, Math.max(30, +AP.S.rmTalk || 180) * 1000);
      /* Nov 18 (OP-W2): 🎙 TX level while talking: green = good, gold = the limiter is working, red = turn VOICE LEVEL down */
      if (TALK.p.txDb) { let mb = $('rdMicLvl'); if (!mb) { $('rdTalk').insertAdjacentHTML('afterend', '<div class="kmbar" id="rdMicLvl" style="height:8px;margin:4px 0;background:#222;border-radius:4px;overflow:hidden"><i style="display:block;height:100%;width:0"></i></div>' + (AP.lvHtml ? '<div id="rdVcLvl">' + AP.lvHtml('vc') + '</div>' : '')); mb = $('rdMicLvl'); }   /* the VOICE LEVEL slider right under the bar it moves */
        mb.hidden = false; TALK.mt = setInterval(() => { if (!TALK || !TALK.p) return; const v = TALK.p.txDb(), w = Math.max(0, Math.min(100, (v.db + 40) / 40 * 100)), i = mb.firstChild; i.style.width = w + '%'; i.style.background = v.lim <= -6 ? '#e5484d' : v.lim <= -1 ? '#e3a24a' : '#3ddc84'; mb.title = 'TX ' + v.db + ' dB · limiter ' + v.lim + ' dB'; }, 120); }
    } catch (e) { AP.toast('🎙 The microphone did not open: ' + esc(e.message || e) + '. Pick it in the voice keyer (🎙 KEYER → RECORD / EDIT → RECORD WITH).', 6000, 'bad'); talkUp(); }
  }
  async function talkUp() { HELD = false; const t = TALK; if (!t) return; TALK = null; clearTimeout(t.lim); clearInterval(t.mt); const mb = $('rdMicLvl'); if (mb) mb.hidden = true; $('rdTalk').classList.remove('on');
    const dly = t.p && t.p.delayed ? t.p.delayed() : 0; if (dly > 0) await new Promise(r => setTimeout(r, dly * 1000 + 30));   /* the held tail goes out first */
    try { if (t.p) { t.p.gate(false); t.p.stop(); } } catch (e) {} coolMic(); if (t.key) { await t.key; await AP.pttOn(false, { voice: true }); } }
  const WARM = { st: null, dev: '', t: 0 };
  function coolMic() { clearTimeout(WARM.t); WARM.t = setTimeout(() => { if (WARM.st && !TALK) { WARM.st.getTracks().forEach(x => x.stop()); WARM.st = null; } }, 60000); }
  /* Nov 8 (Brandon: 'is the contest voice changer still in the app desktop and remote?'): the same NATURAL / PUNCH / CONTEST as the
     phone's REMOTE screen, here for the PC's own HOLD TO TALK. One saved choice (AP.S.voice) for both; changing it while talking re-shapes at once. */
  const vPaint = () => document.querySelectorAll('[data-rvoice]').forEach(b => b.classList.toggle('on', b.dataset.rvoice === (AP.S.voice || 'natural')));
  document.querySelectorAll('[data-rvoice]').forEach(b => { b.onclick = () => { AP.S.voice = b.dataset.rvoice; AP.save(); vPaint(); try { if (TALK && TALK.p && TALK.p.shape) TALK.p.shape(AP.S.voice); } catch (e) {} AP.fire('voice', AP.S.voice); AP.toast('🎙 Voice: ' + b.textContent, 1500, 'log'); }; });
  vPaint(); AP.on('voice', vPaint);
  const tb = $('rdTalk');
  tb.addEventListener('pointerdown', e => { e.preventDefault(); try { tb.setPointerCapture(e.pointerId); } catch (x) {} talkDown(); });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => tb.addEventListener(n, () => talkUp())); tb.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('keydown', e => { if (document.body.dataset.screen !== 'radio' || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '') || !$('sheet').hidden) return;
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) talkDown(); } else if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); nudge(1); } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); nudge(-1); } });
  addEventListener('keyup', e => { if (e.code === 'Space') talkUp(); });
  G.addEventListener('blur', () => talkUp());

  /* the meters (the same widget as the LOG / DIGI bars, with the tuner) */
  let MW = null;
  /* Nov 19 2026: the RADIO screen's meters start open, phone too (own fold state); the look = the member's (MODERN by default) */
  function meters() { if (MW || !G.KPCMeters || !$('rdMet')) return; MW = KPCMeters.mount($('rdMet'), { own: true, tune: { ok: () => K.connected() && K.extras && K.extras().includes('atu'), go: () => $('rdTune').click() } }); }

  AP.on('dial', r => { if (r && r.khz && !busy && !pend) { RIG = { khz: r.khz, mode: r.mode || RIG.mode }; draw(); } });
  AP.on('screen', s => { tabVis(); if (s !== 'radio') { talkUp(); return; } meters(); if (K.connected() && !AP.txing()) K.read().then(r => { if (r && r.khz) { RIG = { khz: r.khz, mode: r.mode || '' }; AP.fire('dial', r); } draw(); }); draw(); });
  AP.on('key', () => draw());
  setInterval(() => { tabVis(); if (document.body.dataset.screen === 'radio') draw(); }, 3000);
  G.KPCRadio = { draw, tuneTo, nudge, rig: () => Object.assign({}, RIG), _talkDown: talkDown, _talkUp: talkUp, talking: () => !!TALK, S };
})(window);
