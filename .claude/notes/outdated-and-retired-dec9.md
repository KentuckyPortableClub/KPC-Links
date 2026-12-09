# Retired, outdated and old-rule list (9 Dec 2026)

Brandon, 9 Dec 5:32 AM: "Note what's retired, outdated, old rules, example robots text that's not standard robot rules." Found by reading the repo. Nothing was changed except this note. Fixing code that moves a key or bot rule goes in its own draft PR for the owner.

## 1. Robots.txt code that does NOT follow the club rule (R-NET1, RFC 9309)
Rule: robots.txt 401 / 403 / 404 / any 4xx but 429 = no rules = allowed. 429 / 5xx / no answer = skip the host this run. Only a real Disallow is a no.

| File | What it still does | Why it is wrong |
|---|---|---|
| `.github/scripts/kpc_maprep_state_layers.py` (line ~36) | robots 401 or 403 = `deny` | Old reading. Should be "no rules". Its header also says "a 401/403 robots answer counts as a disallow". It also uses `urllib.robotparser`, which the rules say never to use; and any other error = `none` (allowed), where 429 / 5xx / no answer should skip the host. |
| `.github/scripts/kpc_layer_requests.py` (lines ~10, 75, 123) | A layer request is not "on" if robots answered 403. A test pins it ("robots.txt answering 403 counts as no"). | Old Nov 10 reading. The test must change with the code. |
| `.github/scripts/kpc_checkup.py` (line ~231) comment, `kpc_ca_key.py` (line ~78) comment, `kpc_map_linkcheck.py` (line ~40) | Say "robots (403)" means a site refuses us | Comments only. A 403 robots is "no rules". `kpc_map_linkcheck` is a link check (page opens in a browser), not a robots check, so it is fine. |
| `.github/scripts/kpc_park_alerts.py` (lines ~134-141) | 404/410 and other 4xx = no rules; 429 and 5xx = skip | Correct. Keep as the model. |
| `kpc_master.py`, `kpc_inbox_manners.py`, `kpc_leadtest.py` | 4xx but 429 = no rules | Correct. |
| `.claude/notes/key-quality.md` (lines ~714-749, 816-865) | Old argument that a 403 to us is "not no rules" for ArcGIS | Old (Nov 18-21). Overruled by CLAUDE.md 24 Nov. Do not follow it. |
| `.claude/notes/plan.md` and `plan-sizes-and-page-names-nov24.md` | Say two old checks and four tests pinned the old reading | Their own list; the two files above are the ones that still carry it in this repo. |

The saved-copy-only hosts (the keeper writes, the key builder never contacts them) are a separate rule and stay.

## 2. Retired
- POTA parks retired in Kentucky: US-7969 Martin's Fork (18 Oct), US-13604 Lake Linville and US-13605 Wood Creek (22 Oct). Listed in `data/ky-retired.json`; the sweep keeps them off every list.
- Bots: only social-media, data-collecting (keeper, acreage, page reader, official links, pins) and website-feeding bots stay on (Brandon 20 Nov). The rest are switched off in GitHub Actions; the list is `.claude/inbox/REPAIRS.md` ("Bots: keep or stop"). 67 workflow files exist; 47 still have a timer line in the file, so a timer line does NOT mean the bot runs.
- Key builds, outline rebuilds, map Releases and 2-fer runs: stopped by Brandon 19-20 Nov. The US key's two daily starts and the nightly boundary rebuild are off.
- The old Pages branch deploy (`-w 372361621`) is retired; deploy is `pages-deploy.yml` since 28 Oct.
- Old 2-fer finders (`2FER-FINDER*`) are replaced by `2FER-V2`.
- Notes from before Oct 20 are in `.claude/notes/archive/`.

## 3. Down for maintenance right now (`kpc-gate.js` MAINT list)
Still down: `kpc-park-control.html`, `kpc-planner.html` (the Kentucky Trip Planner), the Access Finder (both), Am I in the Park, Kit, Park Info, Park Sheet, Overlap Preview, Multi-Park Spots, Rare, SOTA map, Lookup, Map Coverage.
Open again: Park Commander (`finder.html`, 4 Dec), US Trip Planner (`kpc-planner-us.html`) and Park Overlap Finder (6 Dec), Map Rep Tool Box (6 Dec).
Note: the US Trip Planner skips Kentucky for access points (it reads the Kentucky file instead of `data/access/US-KY.json`); `data/access/` does not exist on main for any state.

## 4. Outdated or missing data
- `kpc-ky-data.json` access points: 180 added 9 Dec (PR #427, draft).
- KPC-Data files the map tools read are missing after the history restart: `data/released/RELEASED.json`, `data/maprep/agencies.json`, `data/maprep/catalog.json`, `data/ky-answer-key.json`, `data/us-key/US-KY.json`, `data/ky-hunting.json`, `data/retired-refs.json`. Restore before the maintenance pages come down.
- `data/ky-access-extra.json` and `data/ky-wma-parking.json` are raw KDFWR leads; nothing on the site reads them directly. Their points are now in the Kentucky file where they are on a park's land.
- POTA list on the PC: 195 Kentucky parks, same as the site (checked 9 Dec).
- Branches with no PR: `key-fers-map`, `kpc-bookkeeping`. Four KPC-Data draft PRs wait on Brandon (#205-#208).
- Old save of Park Commander / planner data is not dated; the history restart gave every file today's date.

## 5. Not done (needs the owner)
Fixing the two robots files in section 1 moves bot behavior: draft PR, owner review. Say the word and I will do it.
