# Retired, outdated and old-rule list (9 Dec 2026)

Brandon, 9 Dec 5:32 AM: "Note what's retired, outdated, old rules, example robots text that's not standard robot rules." Found by reading the repo. Nothing was changed except this note. Fixing code that moves a key or bot rule goes in its own draft PR for the owner.

## 1. Robots.txt code that does NOT follow the club rule (R-NET1, RFC 9309)
Rule (RFC 9309, exact): robots.txt any 4xx (400-499, including 401 / 403 / 404 / 429) = no rules = allowed. 5xx or no answer = skip the host this run. Only a real Disallow is a no. Separate rule: the page or data request itself answering 401 / 403 / 429 still stops that host for the run.

| File | What it still does | Why it is wrong |
|---|---|---|
| `.github/scripts/kpc_maprep_state_layers.py` (line ~36) | robots 401 or 403 = `deny` | Old reading. Should be "no rules". Its header also says "a 401/403 robots answer counts as a disallow". It also uses `urllib.robotparser` (the rules say: parse with our own parser; never `urllib.robotparser` internals); and any other error = `none` (allowed), where 5xx / no answer should skip the host. Fixed in https://github.com/KentuckyPortableClub/KPC-Links/pull/430. |
| `.github/scripts/kpc_layer_requests.py` (lines ~10, 75, 123) | A layer request is not "on" if robots answered 403. A test pins it ("robots.txt answering 403 counts as no"). | Old Nov 10 reading, in the comments and self-test label only (the check only needs robots result "allowed"). Wording fixed in https://github.com/KentuckyPortableClub/KPC-Links/pull/430. |
| `.github/scripts/kpc_checkup.py` (line ~231) comment, `kpc_ca_key.py` (line ~78) comment, `kpc_map_linkcheck.py` (line ~40) | Say "robots (403)" means a site refuses us | The `kpc_ca_key.py` comment was old wording (fixed in https://github.com/KentuckyPortableClub/KPC-Links/pull/430). The `kpc_checkup.py` and `kpc_map_linkcheck.py` comments are about the page itself answering 403 (a link check: the page opens in a browser), not robots, so they are fine. |
| `.github/scripts/kpc_park_alerts.py` (lines ~134-141) | 404/410 and other 4xx = no rules; 429 and 5xx = skip | Wrong on 429 (RFC 9309: 429 is a 4xx = allowed). Fixed in https://github.com/KentuckyPortableClub/KPC-Links/pull/430. |
| `kpc_master.py`, `kpc_inbox_manners.py`, `kpc_leadtest.py` | 4xx but 429 = no rules | Wrong on 429 (RFC 9309: 429 is a 4xx = allowed). Fixed in https://github.com/KentuckyPortableClub/KPC-Links/pull/430. |
| `.github/scripts/kpc_state_gis.py` (line ~160) | robots 401 / 403 / 429 = no; only 404 / 410 = no rules. Uses `urllib.robotparser` | Old reading. Fixed in https://github.com/KentuckyPortableClub/KPC-Links/pull/430. Its workflow is marked retired (14 Nov) but can still be run by hand. |
| `.github/scripts/kpc_watcher.py` (lines ~86-89) | robots 401 / 403 = keep out; 5xx and no answer = allowed | Old reading, and too loose on no answer. Fixed in https://github.com/KentuckyPortableClub/KPC-Links/pull/430. Its workflow is switched off. |
| `.claude/notes/key-quality.md` (lines ~714-749, 816-865) | Mostly agrees with the rule: lines ~726-727 and ~861-865 say robots.txt 403 = no rules = allowed | Only the 19 Nov grey area (lines ~709-718) is stale: it asks whether a 401/403 robots is allowed or blocked, and recommends "ask". |
| `.claude/notes/plan.md` and `plan-sizes-and-page-names-nov24.md` | Say two old checks and four tests pinned the old reading | Their own list; the two files above are the ones that still carry it in this repo. |

9 Dec 2026 (owner): RFC 9309 is the only robots rule. The saved-copy-only and never-contact host lists are removed (branch rfc9309-only-robots-rule).

## 2. Retired
- POTA parks retired in Kentucky: US-7969 Martin's Fork (18 Oct), US-13604 Lake Linville and US-13605 Wood Creek (22 Oct). Listed in `data/ky-retired.json`; the sweep keeps them off every list.
- Bots: only social-media, data-collecting (keeper, acreage, page reader, official links, pins) and website-feeding bots stay on (Brandon 20 Nov). The rest are switched off in GitHub Actions; the list is `.claude/inbox/REPAIRS.md` ("Bots: keep or stop"). 67 workflow files exist; 39 have a live timer line (42 counting commented-out timers), and 7 workflows are switched off in GitHub Actions, so a timer line does NOT mean the bot runs.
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
- KPC-Data files the map tools read are missing after the history restart: `data/released/RELEASED.json`, `data/maprep/agencies.json`, `data/maprep/catalog.json`, `data/ky-answer-key.json`, `data/us-key/US-KY.json`, `data/ky-hunting.json`, `data/retired-refs.json`. They are present on KPC-Links, and the pages try KPC-Data first and then fall back to the KPC-Links copy, so they still get data.
- `data/ky-access-extra.json` and `data/ky-wma-parking.json` are raw KDFWR leads; nothing on the site reads them directly. Their points are now in the Kentucky file where they are on a park's land.
- POTA list on the PC: 195 Kentucky parks, same as the site (checked 9 Dec).
- `key-fers-map` has no PR (it adds a Key + 2-Fer Map page). `kpc-bookkeeping` is the intentional orphan branch made by the merged PR #424, not a leftover. KPC-Data #205-#208 were closed unmerged on 8 Dec; KPC-Data has 0 open PRs.
- Old save of Park Commander / planner data is not dated; the history restart gave every file today's date.

## 5. Not done (needs the owner)
The robots fixes are in draft PR https://github.com/KentuckyPortableClub/KPC-Links/pull/430. Brandon merges.
