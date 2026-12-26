// Dec 26 2026: remembers which week's Monday events post already went out, per channel (kpc-events-posted.json), so the
// Monday post goes out once a week even when the watchdog or the relay starts the run and GitHub's own late scheduled run
// follows it (Dec 21: posted at 5:44 AM CT by the watchdog restart, then again at 2:15 PM CT by the late scheduled run).
// The workflow saves the file after posting; each posting step first resets to the newest main.
const fs = require('fs');
const FILE = 'kpc-events-posted.json';

function read() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) || {}; } catch (e) { return {}; }
}
function alreadyPosted(channel, week) {
  const st = read();
  return !!(st[channel] && st[channel].week === week);
}
function markPosted(channel, week) {
  const st = read();
  st[channel] = { week, at: new Date().toISOString().replace(/\.\d+Z$/, 'Z') };
  fs.writeFileSync(FILE, JSON.stringify(st, null, 1) + '\n');
}
module.exports = { alreadyPosted, markPosted, FILE };
