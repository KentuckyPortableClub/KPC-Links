/* Shared hunted-parks parser for Hunters Lounge and Live Spots. Files stay on this device. */
(function () {
  'use strict';
  const nref = r => {
    r = String(r || '').toUpperCase().trim();
    let m = r.match(/^K-(\d{4,5})$/); if (m) return 'US-' + m[1];
    m = r.match(/^VE-(\d{4,5})$/); if (m) return 'CA-' + m[1];
    return r;
  };
  function scan(text) {
    const out = new Set(), T = String(text || '').toUpperCase();
    (T.match(/\b[A-Z0-9]{1,4}\/[A-Z]{2}-\d{3}\b/g) || []).forEach(x => out.add(x));
    (T.match(/\b(?=[A-Z0-9]*[A-Z])[A-Z0-9]{1,4}-\d{4,5}\b/g) || []).forEach(x => { const r = nref(x); if (/FF-\d{4}$/.test(r) || /^[A-Z0-9]{1,3}-\d{4,5}$/.test(r)) out.add(r); });
    return out;
  }

  window.KPCHuntedParser = { key: 'kpcHuntLog', nref: nref, scan: scan };
})();
