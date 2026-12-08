# Fable book: US-NM (10 rows, 6 parks)
HANDOFF (chat 3, Oct 30): Fable work moves to CHAT 8. Angel Fire Memorial etc.: step 0 + address rows done; WAITING P-2 reading.
ONE ROW PER PARK from now on: update the park's row in place (add to its cells), don't add a new row. Read the Agency Atlas first: .claude/build/research/agency-atlas/US-NM.md

| park | name | source found | Rule G step | result | by chat | date |
|---|---|---|---|---|---|---|
| US-11797 | | PAD-US at pin: nothing (no public-land record holds the pin) | R-G7 step 4b (owner) | owner listed; Rule G decides | 2 | Oct 29 |
| US-11797 | Los Luceros Historic Site | look-up 9-p2-nm (state-gis.json layers + BLM rec polygons, FWS approved, NPS legal boundary) | R-G7 step 2 (point at the pin) | P-2: no polygon at the pin (100 m) in 5 layers read (state + BLM rec + FWS + NPS); pin stays | chat 9 | 2026-10-29 |
| US-11797 NM | Los Luceros Historic Site | https://nmhistoricsites.org/los-luceros | 253 County Road 41, Alcalde, NM 87511 | to read | 36.1156, -106.035 |
| US-11821 | | PAD-US at pin: nothing (no public-land record holds the pin) | R-G7 step 4b (owner) | owner listed; Rule G decides | 2 | Oct 29 |
| US-11821 | Bosque Redondo Memorial/Fort Sumner Historic Site | look-up 9-p2-nm (state-gis.json layers + BLM rec polygons, FWS approved, NPS legal boundary) | R-G7 step 2 (point at the pin) | P-2: no polygon at the pin (100 m) in 5 layers read (state + BLM rec + FWS + NPS); pin stays | chat 9 | 2026-10-29 |
| US-11821 NM | Bosque Redondo Memorial/Fort Sumner Historic Site | https://nmhistoricsites.org/bosque-redondo | to read | to read | 34.4018, -104.193 |
| US-2719 | Angel Fire Vietnam Veterans Memorial | our docs none; POTA link https://www.vietnamveteransmemorial.org/ | R-G7 step 3 -> 4b | pending (3-fable-low-c) | chat 3 | Oct 29 |
| US-2719 | | PAD-US at pin: VVM - Main Site (SOTH, owner UNK/UNK, manager SPR, 33 ac, Fee, PAD id 79463) | R-G7 step 4b (owner) | owner listed; Rule G decides | 2 | Oct 29 |
| US-2719 | Angel Fire Vietnam Veterans Memorial Park | look-up 9-p2-nm (state-gis.json layers + BLM rec polygons, FWS approved, NPS legal boundary) | R-G7 step 2 (point at the pin) | P-2: no polygon at the pin (100 m) in 5 layers read (state + BLM rec + FWS + NPS); pin stays | chat 9 | 2026-10-29 |
| US-2719 NM | Angel Fire Vietnam Veterans Memorial Park | https://www.vietnamveteransmemorial.org/ | to read | to read | 36.4414, -105.295 |

Chat 8 (Oct 30): **US-2719 Angel Fire VVM**: PAD-US's OWN record at the pin is named **"VVM - Main Site"** (33 ac, manager SPR = NM State Parks) -- VVM is the exact acronym of "Vietnam Veterans Memorial," a real match (T-1, abbreviation not a kind word), not a container. **TRACE CANDIDATE**, handed to chat 2. **US-11797 Los Luceros + US-11821 Bosque Redondo/Fort Sumner**: nmhistoricsites.org pages read only as the site's generic nav shell (no per-site content came through the fetch); neither has a PAD-US or P-2 hit at its pin -- both stay **no-layer**, pins unchanged, addresses on file. **STATE NM DONE** (3/3: 1 trace candidate, 2 no-layer).
| US-13654 | Monjeau Lookout National Historical Site | new park (POTA, found 2026-11-10); pin 33.4314, -105.731 | R-G7 step 1 | why-not: new park, no outline yet (GIS hunter areas-run + look-up read started) | 10 (bot) | 2026-11-10 |
| US-13667 | Wild Rivers BLM Recreation Management Area | new park (POTA, found 2026-11-18); pin 36.6804, -105.673 | R-G7 step 1 | why-not: new park, no outline yet (GIS hunter areas-run + look-up read started) | 10 (bot) | 2026-11-18 |
| US-13666 | Orilla Verde BLM Recreation Management Area | new park (POTA, found 2026-11-18); pin 36.3378, -105.731 | R-G7 step 1 | why-not: new park, no outline yet (GIS hunter areas-run + look-up read started) | 10 (bot) | 2026-11-18 |
| US-13665 | Upper Bonito Dispersed Recreation Area National Recreation Area | new park (POTA, found 2026-11-18); pin 33.4653, -105.8 | R-G7 step 1 | why-not: new park, no outline yet (GIS hunter areas-run + look-up read started) | 10 (bot) | 2026-11-18 |
| US-13672 | Balsam Glade National Recreation Area | new park (POTA, found 2026-11-21); pin 35.2136, -106.409 | R-G7 step 1 | why-not: new park, no outline yet (GIS hunter areas-run + look-up read started) | 10 (bot) | 2026-11-21 |
| US-13671 | Capulin Springs National Recreation Area | new park (POTA, found 2026-11-21); pin 35.2163, -106.416 | R-G7 step 1 | why-not: new park, no outline yet (GIS hunter areas-run + look-up read started) | 10 (bot) | 2026-11-21 |
| US-13679 | Smokey Bear Historic Site | new park (POTA, found 2026-11-30); pin 33.5457, -105.574 | R-G7 step 1 | why-not: new park, no outline yet (GIS hunter areas-run + look-up read started) | 10 (bot) | 2026-11-30 |
| US-13681 | Sitting Bull Falls National Recreation Area | new park (POTA, found 2026-12-05); pin 32.2458, -104.697 | R-G7 step 1 | why-not: new park, no outline yet (GIS hunter areas-run + look-up read started) | 10 (bot) | 2026-12-05 |
| US-13683 | Catwalk National Recreation Area | new park (POTA, found 2026-12-06); pin 33.3725, -108.842 | R-G7 step 1 | why-not: new park, no outline yet (GIS hunter areas-run + look-up read started) | 10 (bot) | 2026-12-06 |
