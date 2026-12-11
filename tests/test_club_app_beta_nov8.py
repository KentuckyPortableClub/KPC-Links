#!/usr/bin/env python3
"""Club Room card for the KPC app download. 0.9.18 is the public release (Android, Windows, Linux, Raspberry Pi).
Older cards stay. The 0.7.9 Linux files are called out as gone."""
import pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]
s = (ROOT / 'kpc-club.html').read_text(encoding='utf-8')
ok = True
def check(c, m):
    global ok
    print(('PASS ' if c else 'FAIL ') + m); ok = ok and bool(c)
B = 'https://github.com/KentuckyPortableClub/KPC-Links/releases'
m = re.search(r'<div class="cr-app cr-tap" id="crAppBeta">.*?</div>', s)
check(bool(m), 'app beta card present')
c = m.group(0) if m else ''
check(B + '/tag/app-beta-0.9.18' in c, 'links the release page')
check(B + '/download/app-beta-0.9.18/KPC-App-beta-android-0.9.18.apk' in c and B + '/download/app-beta-0.9.18/KPC-App-beta-windows-0.9.18-setup.exe' in c, 'direct Android and Windows files')
check(B + '/download/app-beta-0.9.18/KPC-linux-x64-0.9.18.AppImage' in c and B + '/download/app-beta-0.9.18/KPC-linux-arm64-0.9.18.AppImage' in c, 'Linux and Raspberry Pi files')
check('0.7.9 Linux files are gone' in c and 'December 8, 2026' in c, 'the lost 0.7.9 Linux files are marked, not offered')
check('iPhone and Mac come later' in c and 'beta' in c.lower(), 'beta + iPhone / Mac later')
check('app-beta-0.8.0' not in c, 'the card no longer sends people to 0.8.0')
for h in ['kpc-logger.html', 'kpc-adif.html', 'kpc-hunt.html', 'kpc-top50.html', 'kpc-maprep.html', 'kpc-overlap-finder.html']:
    check(h in s, 'kept: ' + h)
print('ALL PASS' if ok else 'SOME FAILED'); sys.exit(0 if ok else 1)
