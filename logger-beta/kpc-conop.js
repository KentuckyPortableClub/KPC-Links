/* KPC app: BAND MANNERS (Dec 9 2026, Brandon: 'this guide also be nice to have pop up a warning AM window or SSTV etc').
   From the ARRL's "Considerate Operator's Frequency Guide" (QST, November 2013; arrl.org/files/file/conop.pdf): the spots
   hams keep for one kind of use by custom (AM calling, SSTV, QRP calling, beacons, DX windows, automatic data stations).
   These are good manners, not rules: the app only gives a heads-up and never stops a transmission.
   KPCConop.check(khz, mode) -> [{id, txt}] = what the frequency I am on (my signal's width counted) is kept for, when my mode
   is not the one it is kept for. Used by (1) the 📣 SPOT ME sheets (kpc-spotme.js), (2) a 'Band manners' alert (kpc-alerts.js
   kind 'band', switch in STATION → Alerts) when the radio settles on such a frequency for 3 s, at most once per spot per 30 min.
   kHz. A point entry = [f, f, kind, room kHz]; a range = [lo, hi, kind]. */
(function (G) {
  'use strict';
  const T = [
    /* 160 m */
    [1800, 1810, 'dig'], [1810, 1810, 'qrpcw', 1], [1910, 1910, 'qrpssb', 3], [1995, 2000, 'exp'], [1999, 2000, 'beacon'],
    /* 80 m */
    [3500, 3510, 'dxcw'], [3560, 3560, 'qrpcw', 1], [3570, 3600, 'data'], [3585, 3600, 'auto'], [3590, 3590, 'datadx', 1],
    [3790, 3800, 'dx'], [3845, 3845, 'sstv', 3], [3885, 3885, 'am', 5], [3985, 3985, 'qrpssb', 3],
    /* 40 m */
    [7030, 7030, 'qrpcw', 1], [7040, 7040, 'datadx', 1], [7070, 7125, 'data'], [7100, 7105, 'auto'], [7171, 7171, 'sstv', 3],
    [7173, 7173, 'dsstv', 2], [7285, 7285, 'qrpssb', 3], [7290, 7290, 'am', 5],
    /* 30 m */
    [10130, 10140, 'data'], [10140, 10150, 'auto'],
    /* 20 m */
    [14060, 14060, 'qrpcw', 1], [14070, 14095, 'data'], [14095, 14099.5, 'auto'], [14100, 14100, 'beacon', 1], [14100.5, 14112, 'auto'],
    [14230, 14230, 'sstv', 3], [14233, 14233, 'dsstv', 2], [14236, 14236, 'dv', 3], [14285, 14285, 'qrpssb', 3], [14286, 14286, 'am', 5],
    /* 17 m */
    [18100, 18105, 'data'], [18105, 18110, 'auto'], [18110, 18110, 'beacon', 1], [18162.5, 18162.5, 'dv', 3],
    /* 15 m */
    [21060, 21060, 'qrpcw', 1], [21070, 21110, 'data'], [21090, 21100, 'auto'], [21150, 21150, 'beacon', 1], [21340, 21340, 'sstv', 3], [21385, 21385, 'qrpssb', 3],
    /* 12 m */
    [24920, 24925, 'data'], [24925, 24930, 'auto'], [24930, 24930, 'beacon', 1],
    /* 10 m */
    [28060, 28060, 'qrpcw', 1], [28070, 28120, 'data'], [28120, 28189, 'auto'], [28190, 28225, 'beacon'], [28385, 28385, 'qrpssb', 3],
    [28680, 28680, 'sstv', 3], [29000, 29200, 'amr'], [29300, 29510, 'sat'], [29520, 29580, 'rin'], [29600, 29600, 'fms', 10], [29620, 29680, 'rout']
  ];
  const WHAT = {
    dig: 'the digital-mode end of 160 m', qrpcw: 'the QRP CW calling frequency', qrpssb: 'the QRP SSB calling frequency', exp: 'experimental use',
    beacon: 'beacons (please never transmit on them)', dxcw: 'the CW DX window (keep it for long-distance contacts)', data: 'RTTY and data modes',
    auto: 'automatically controlled data stations (they cannot hear you)', datadx: 'the RTTY / data DX frequency', dx: 'the DX window (keep it for long-distance contacts)',
    sstv: 'SSTV (slow-scan pictures)', dsstv: 'digital SSTV', am: 'the AM calling frequency', dv: 'digital voice', amr: 'AM', sat: 'satellite downlinks (please never transmit here)',
    rin: 'repeater inputs', rout: 'repeater outputs', fms: 'the FM simplex calling frequency'
  };
  /* my mode -> group + how wide my signal is (kHz either side, or the FT8 / FT4 audio above the dial) */
  function grp(mode) {
    const m = String(mode || '').toUpperCase();
    if (/^(AM)$/.test(m)) return 'am';
    if (/^(FM|NFM|WFM)$/.test(m)) return 'fm';
    if (/^(DV|FREEDV|DIGITALVOICE|DSTAR|DMR|C4FM|M17)$/.test(m)) return 'dv';
    if (/^SSTV/.test(m)) return 'sstv';
    if (/^(CW|CW-R|CWR)$/.test(m)) return 'cw';
    if (/^(USB|LSB|SSB|PHONE|VOICE)$/.test(m)) return 'voice';
    return 'data';   /* FT8 FT4 RTTY PSK DATA DATAL JS8 WSPR … */
  }
  function span(khz, mode) {
    const g = grp(mode), m = String(mode || '').toUpperCase();
    if (/^(FT8|FT4|FT2|JS8|WSPR|FST4|Q65|DATA|PKTUSB|USB-D)$/.test(m)) return [khz + 0.2, khz + 3];   /* the dial is the bottom edge: the tones go 200-3000 Hz above it */
    if (/^(DATAL|PKTLSB|LSB-D)$/.test(m)) return [khz - 3, khz - 0.2];
    const w = { am: 4, fm: 7, dv: 1, sstv: 1.5, cw: 0.2, voice: 1.5, data: 0.3 }[g];
    if (m === 'USB') return [khz + 0.2, khz + 2.8];
    if (m === 'LSB') return [khz - 2.8, khz - 0.2];
    return [khz - w, khz + w];
  }
  function mine(kind, g, qrp) {   /* true = this spot is kept for what I am doing: no warning */
    switch (kind) {
      case 'am': case 'amr': return g === 'am';
      case 'sstv': return g === 'sstv';
      case 'dsstv': return g === 'sstv' || g === 'data';
      case 'dv': return g === 'dv';
      case 'qrpcw': return g === 'cw' && qrp;
      case 'qrpssb': return g === 'voice' && qrp;
      case 'data': case 'datadx': case 'dig': return g === 'data' || g === 'cw';
      case 'auto': return g === 'data';   /* FT4's 10 m dial (28.180) and WSPR (14.0956) sit in these: a data mode there is not nagged */
      case 'fms': case 'rin': case 'rout': return g === 'fm';
      case 'dxcw': return false;
      default: return false;   /* beacon, auto, dx, exp, sat */
    }
  }
  function check(khz, mode, o) {
    khz = +khz; if (!khz) return [];
    const AP = G.KPCApp, g = grp(mode), [a, b] = span(khz, mode);
    const pw = o && o.pwr != null ? +o.pwr : AP && AP.S ? +AP.S.pwr : NaN, qrp = isFinite(pw) && pw > 0 && pw <= 5;
    const out = [];
    for (const [lo, hi, kind, room] of T) {
      const L = lo - (room || 0), H = hi + (room || 0);
      if (b < L || a > H) continue;
      if (mine(kind, g, qrp)) continue;
      const where = lo === hi ? (lo / 1000).toFixed(lo % 1 ? 4 : 3) : (lo / 1000).toFixed(3) + '–' + (hi / 1000).toFixed(3);
      const id = kind + '@' + lo;
      if (out.some(x => x.id === id)) continue;
      out.push({ id, kind, txt: where + ' MHz is ' + WHAT[kind] + '.' });
    }
    return out;
  }
  const SRC = 'ARRL Considerate Operator\'s Frequency Guide';
  /* one line for a sheet (the spot-me sheets): '' when nothing */
  function line(khz, mode) {
    const w = check(khz, mode); if (!w.length) return '';
    return '<p class="bad">📻 Band manners: ' + w.map(x => x.txt.replace(/&/g, '&amp;').replace(/</g, '&lt;')).join(' ') + ' <span class="hint">(' + SRC + ': good manners, not rules)</span></p>';
  }
  /* the alert when the radio settles on such a spot */
  let T0 = null, LASTK = 0;
  function onDial(r) {
    const AP = G.KPCApp; if (!AP || !r || !r.khz) return;
    clearTimeout(T0); LASTK = r.khz;
    T0 = setTimeout(() => {
      if (LASTK !== r.khz || (AP.txing && AP.txing()) || !AP.notify) return;
      let mode = r.mode || '';
      const md = G.KPCModes && KPCModes.active && KPCModes.active();
      if (/^DATA/i.test(mode) && md && document.body.dataset.screen === 'digi') mode = md.id;
      const w = check(r.khz, mode); if (!w.length) return;   /* one heads-up per stop, however many spots it touches */
      AP.notify('band', w.map(x => x.txt).join(' ') + ' (' + SRC + ': good manners, not rules.)', { key: w.map(x => x.id).join('+'), every: 30 * 60000, ms: 9000 });
    }, 3000);
  }
  function boot() { const AP = G.KPCApp; if (!AP || !AP.on) return setTimeout(boot, 300); AP.on('dial', onDial); }
  G.KPCConop = { check, line, grp, span, TABLE: T, SRC, _onDial: onDial };
  boot();
})(window);
