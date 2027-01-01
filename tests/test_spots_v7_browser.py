#!/usr/bin/env python3
"""Live Spots: shared hunted list, filters, Favorites, and installed-app behavior."""
import json, os, sys, threading, time
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

REPO = Path(os.environ.get("KPC_REPO", Path(__file__).resolve().parent.parent))
OUT = os.environ.get("KPC_SCREENSHOTS")

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(REPO), **kw)
    def log_message(self, *a):
        pass

Handler.extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".webmanifest": "application/manifest+json"}
server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d" % server.server_address[1]
now = time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(time.time() - 60))

def spot(i, call, ref, name, freq="14285", mode="SSB", other=""):
    return dict(spotId=i, activator=call, spotter=call, reference=ref, otherReferences=other,
                name=name, locationDesc="US-KY", frequency=freq, mode=mode,
                spotTime=now, comments="", source="pota.app")

POTA = [
    spot(1, "K4ONE", "US-1001", "Mammoth Cave National Park"),
    spot(2, "K4TWO", "US-1002", "Daniel Boone National Forest", "7040", "CW"),
    spot(3, "K4FER", "US-1001", "Land Between the Lakes", "14310", "SSB", "US-1003"),
    spot(4, "K4FRI", "US-1004", "Cumberland Gap", "7074", "FT8"),
]
SOTA = [dict(activatorCallsign="W4SOTA", callsign="W4SOTA", associationCode="W4K", summitCode="EC-001",
             summitDetails="Big Black Mountain", frequency="14.300", mode="SSB", timeStamp=now+"Z", comments="")]
HOLE = [
    dict(sig="WWFF", freq="14200", dx_call="K4WWF", de_call="K4WWF", time=now+"Z", mode="SSB",
         sig_refs=[{"id":"KFF-1234","name":"Wildlife Refuge"}], comment=""),
    dict(sig="DX", freq="14025", dx_call="JA1DXC", de_call="K4HUN", time=now+"Z", mode="CW",
         dx_country="Japan", comment=""),
]

checks, errors = [], []
def ok(c, msg):
    checks.append(bool(c))
    print(("PASS" if c else "FAIL") + ": " + msg, flush=True)

STANDALONE = """(() => {
 const original = window.matchMedia.bind(window);
 window.matchMedia = q => {
   const m = original(q);
   if (q.split(' ').join('') === '(display-mode:standalone)') {
     return Object.defineProperties({}, {
       matches:{value:true}, media:{value:q},
       addListener:{value:()=>{}}, removeListener:{value:()=>{}},
       addEventListener:{value:()=>{}}, removeEventListener:{value:()=>{}}
     });
   }
   return m;
 };
})();"""

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"))

    def context(mode="app", storage=None, ua=None, desktop=False, sw=False):
        opts = dict(viewport={"width":1280,"height":900} if desktop else {"width":390,"height":844},
                    is_mobile=not desktop, has_touch=not desktop, service_workers="allow" if sw else "block")
        if ua: opts["user_agent"] = ua
        opts["color_scheme"] = "dark"
        ctx = browser.new_context(**opts)
        if mode == "app": ctx.add_init_script(STANDALONE)
        if mode == "ios": ctx.add_init_script("Object.defineProperty(navigator,'standalone',{value:true});")
        if storage:
            ctx.add_init_script("""if (!sessionStorage.getItem('testSeeded')) {
              const d = %s; for (const [k,v] of Object.entries(d)) localStorage.setItem(k,JSON.stringify(v));
              sessionStorage.setItem('testSeeded','1');
            }""" % json.dumps(storage))
        requests = []
        def route(r):
            u = r.request.url
            host = urlparse(u).hostname or ""
            if host in ("127.0.0.1","localhost"):
                r.continue_(); return
            requests.append(u)
            body = []
            if "kpc-spots.kentuckyportableclub.workers.dev" in host: body = POTA
            elif "sota.org.uk" in host: body = SOTA
            elif "spothole.app" in host: body = HOLE
            r.fulfill(status=200, content_type="application/json",
                      headers={"access-control-allow-origin":"*"}, body=json.dumps(body))
        ctx.route("**/*", route)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        return ctx, page, requests

    def calls(page):
        return set(page.locator(".spot-card").evaluate_all("els => els.map(e => e.dataset.call)"))

    def stored(page, key="kpcHuntLog"):
        return page.evaluate("k => JSON.parse(localStorage.getItem(k) || 'null')", key)

    def open_filters(page):
        page.locator("#btnFilters").click()

    def close_filters(page):
        page.locator('#filtersModal [data-close="filtersModal"]').first.click()

    def upload(page, name, text):
        page.locator("#huntedFile").set_input_files({"name":name,"mimeType":"text/plain","buffer":text.encode()})
        page.wait_for_timeout(150)

    ctx, page, req = context()
    page.goto(BASE+"/kpc-spots.html",wait_until="networkidle")
    ok(page.locator("main.shell").is_visible() and page.locator("#installScreen").is_hidden(), "Standalone app shows spots")
    ok(calls(page) == {"K4ONE","K4TWO","K4FER","K4FRI","W4SOTA","K4WWF","JA1DXC"}, "All sample spots load in installed app: "+str(sorted(calls(page))))
    ok(page.locator(".spot-card").filter(has_text="New to you").count()==0, "No new tags before a hunted list is loaded")

    open_filters(page)
    upload(page,"hunter_parks.csv",'"Reference","Name","Location"\n"K-1001","Park one","US-KY"\n"US-1001","Park one","US-KY"\n')
    log=stored(page)
    ok(log and log["r"]==["US-1001"] and log["m"]==[] and log["file"]=="hunter_parks.csv" and log["t"]>0,
       "CSV loads into Hunters Lounge storage and normalizes old references")
    info=page.locator("#huntedInfo").inner_text()
    ok("1 worked on this device" in info and "loaded " in info and "every couple of weeks" in page.locator("#filtersModal").inner_text(),
       "Shows loaded count, date, and reload reminder")
    ok(calls(page) >= {"K4ONE","K4TWO"}, "Loading a list leaves all spots visible until filtered")
    ok(page.locator('.spot-card[data-call="K4ONE"]').get_by_text("New to you").count()==0 and
       page.locator('.spot-card[data-call="K4TWO"]').get_by_text("New to you").count()==1,
       "New to you tag appears only on unworked parks")
    ok(page.locator('.spot-card[data-call="K4FER"]').get_by_text("New to you").count()==1,
       "2-fer with one unworked park is tagged New to you")

    if OUT:
        page.locator("#filtersModal .sheet").evaluate("e => e.scrollTop=0")
        page.screenshot(path=str(Path(OUT)/"spots-filters-v7.png"))

    page.locator("#btnNewToMe").click()
    ok("K4ONE" not in calls(page) and {"K4TWO","K4FER","W4SOTA","K4WWF"} <= calls(page) and "JA1DXC" not in calls(page),
       "New to me shows only unworked park and summit references")
    ok("K4FER" in calls(page), "New to me includes a partially new 2-fer")

    def adif(fields):
        return "".join("<%s:%d>%s " % (k,len(v.encode()),v) for k,v in fields.items())+"<EOR>\n"
    adif_text="<EOH>\n"+adif({"CALL":"K4ONE","SIG":"POTA","SIG_INFO":"US-1001"})+adif({"POTA_REF":"US-1002"})+adif({"SOTA_REF":"W4K/EC-001"})+adif({"WWFF_REF":"KFF-1234"})+adif({"SIG2":"POTA","SIG2_INFO":"US-1005"})
    upload(page,"log.adi",adif_text)
    ok(set(stored(page)["r"])=={"US-1001","US-1002","W4K/EC-001","KFF-1234","US-1005"}, "ADIF loads POTA, SOTA, and WWFF references")
    ok(calls(page)=={"K4FER","K4FRI"}, "ADIF updates the New to me results")

    before=stored(page)
    upload(page,"activator_parks.csv",'"Reference","Attempts","Activations"\n"US-9999",1,1\n')
    ok(stored(page)==before and "ACTIVATOR" in page.locator("#huntedMsg").inner_text(), "Activator file does not replace hunted parks")
    upload(page,"empty.csv","hello")
    ok(stored(page)==before, "File without parks keeps the existing list")
    page.locator("#huntedAdd").check()
    upload(page,"more.csv","Reference\nUS-1006\n")
    ok("US-1006" in stored(page)["r"] and "US-1001" in stored(page)["r"], "Add to my list keeps previous parks")
    page.locator("#huntedAdd").uncheck()

    labels=page.locator("#progPills button").all_inner_texts()
    ok(labels==["All","POTA","SOTA","WWFF","DX Cluster","SES","Other","⭐ Favorites","New to me"], "Filters panel contains all program and personal choices")
    synced=True
    for prog in ["ALL","POTA","SOTA","WWFF","DX","SES","OTHER","FRIENDS"]:
        page.locator('#progPills [data-prog="%s"]'%prog).click()
        top=page.locator('#progRow [data-prog][aria-pressed="true"]').get_attribute("data-prog")
        panel=page.locator('#progPills [data-prog][aria-pressed="true"]').get_attribute("data-prog")
        synced = synced and top==panel==prog
    ok(synced,"Every panel choice selects the same top tab")
    page.locator('#progPills [data-prog="POTA"]').click()
    page.locator('#modePills [data-mode="CW"]').click()
    page.locator('#bandPills [data-band="40m"]').click()
    ok(calls(page)==set(),"New to me combines with program, band, and mode")
    page.locator("#btnNewToMe").click()
    ok(calls(page)=={"K4TWO"},"Band and mode filters still work")
    page.locator("#btnResetFilters").click()
    ok(page.locator('#progRow [data-prog="ALL"]').get_attribute("aria-pressed")=="true" and
       page.locator("#btnNewToMe").get_attribute("aria-pressed")=="false","Reset clears panel and tab filters")
    close_filters(page)

    synced=True
    for prog in ["FRIENDS","SOTA","DX","ALL"]:
        page.locator('#progRow [data-prog="%s"]'%prog).click()
        synced=synced and page.locator('#progPills [data-prog][aria-pressed="true"]').get_attribute("data-prog")==prog
    ok(synced,"Top tabs update the Filters panel")
    ok(page.locator('#progRow [data-prog="FRIENDS"]').inner_text().startswith("⭐ Favorites"),"Favorites tab has the new name")

    page.locator('.spot-card[data-call="K4FER"] [data-log]').click()
    page.locator("#lgMyPark").fill("US-8888")
    page.locator("#btnSaveQso").click()
    log=stored(page)
    ok({"US-1001","US-1003"} <= set(log["r"]) and "US-1003" in log["m"] and "US-8888" not in log["r"],
       "Logging a contact adds contacted parks, not your own park")
    page.locator('#logModal [data-close="logModal"]').click()
    ok(page.locator('.spot-card[data-call="K4FER"]').get_by_text("New to you").count()==0,"Logged park loses its New to you tag")

    open_filters(page)
    page.locator("#btnNewToMe").click()
    close_filters(page)
    page.reload(wait_until="networkidle")
    ok(calls(page)=={"K4FRI"} and page.locator("#btnNewToMe").get_attribute("aria-pressed")=="true",
       "Hunted list and New to me persist after reload")

    ok(page.title()=="KPC Spots" and page.locator("main.shell h1").inner_text()=="KPC Spots" and
       page.locator('meta[name="application-name"]').get_attribute("content")=="KPC Spots" and
       page.locator('meta[name="apple-mobile-web-app-title"]').get_attribute("content")=="KPC Spots",
       "App names are KPC Spots")
    ok(page.locator(".site-nav, .kpc-about-footer, .kpc-disclaim, .kpc-disc").count()==0 and
       page.evaluate("document.documentElement.scrollWidth <= innerWidth"),"Phone app has no site header or footer and no horizontal overflow")
    page.set_viewport_size({"width":1280,"height":900})
    ok(page.locator(".site-nav").count()==0 and page.locator("main.shell").is_visible(),"Desktop app has no site header")
    page.set_viewport_size({"width":390,"height":844})
    page.locator("#btnMenu").click()
    ok(page.locator("#menuModal #spotsTheme").is_visible(),"Theme choices are in the menu")
    page.locator('[data-theme-choice="dark"]').click()
    ok(page.evaluate("KPCTheme.get()")=="dark","Manual theme choice works")
    page.locator('[data-theme-choice="auto"]').click()
    ok(page.locator("#btnInstallPwa").is_hidden(),"Installed app hides the browser install button")
    ctx.close()

    # A list already loaded on the Hunters page is used immediately.
    old={"t":int((time.time()-20*86400)*1000),"file":"hunter_parks.csv","r":["US-1001","US-1002"],"m":["US-1002"]}
    ctx,page,req=context(storage={
        "kpcHuntLog":old,
        "kpcSpotsFriendsV2":["K4FRI"],
        "kpcSpotsWatchedParksV1":["US-1003"],
        "kpcSpotsPrefsV3":{"prog":"FRIENDS","mode":"ALL","band":"ALL","q":""}
    })
    page.goto(BASE+"/kpc-spots.html",wait_until="networkidle")
    ok(calls(page)=={"K4FRI","K4FER"},"Existing Favorites settings show saved friends and watched parks")
    ok(stored(page)==old,"Reading existing Hunters list does not change it")
    open_filters(page)
    info=page.locator("#huntedInfo").inner_text()
    ok("2 worked" in info and "over 2 weeks ago" in info,"Existing Hunters list count and old-list reminder are shown")
    page.locator("#btnNewToMe").click()
    ok(calls(page)=={"K4FRI","K4FER"},"Favorites combines with New to me")
    page.locator("#btnNewToMe").click()
    close_filters(page)

    page.locator("#btnMenu").click()
    page.locator("#addFriendInput").fill("K4TWO")
    page.locator("#btnAddFriend").click()
    page.locator('#menuModal [data-close="menuModal"]').click()
    ok(calls(page)=={"K4FRI","K4FER","K4TWO"},"Typed friend joins Favorites")
    ok(set(stored(page,"kpcSpotsFriendsV2"))=={"K4FRI","K4TWO"} and stored(page,"kpcSpotsWatchedParksV1")==["US-1003"],
       "Favorites keep the existing friend and watched-park keys")

    page.locator('#progRow [data-prog="ALL"]').click()
    other=ctx.new_page()
    other.on("pageerror",lambda e:errors.append(str(e)))
    other.goto(BASE+"/kpc-hunters.html",wait_until="domcontentloaded")
    other.wait_for_function("window.KPCHunt && document.getElementById('hFile')")
    other.wait_for_timeout(500)
    ok("2 worked on this device" in other.locator("#hMsg").text_content(),"Hunters page reads the same saved list")
    other.locator("#hFile").set_input_files({"name":"hunters.csv","mimeType":"text/csv","buffer":b"Reference\nUS-1004\n"})
    other.wait_for_timeout(250)
    ok("US-1004" in stored(page)["r"] and
       page.locator('.spot-card[data-call="K4FRI"]').get_by_text("New to you").count()==0,
       "Upload on Hunters page updates an open Spots page")
    open_filters(page)
    upload(page,"spots.csv","Reference\nUS-1001\nUS-1003\n")
    close_filters(page)
    other.wait_for_timeout(200)
    ok("US-1001" not in stored(page)["m"] and "US-1003" in stored(page)["r"] and
       "3 worked on this device" in other.locator("#hMsg").text_content(),
       "Upload on Spots updates an open Hunters page and preserves manual entries: "+other.locator("#hMsg").text_content())

    # Older cached Hunters HTML did not include the shared parser tag.
    legacy=ctx.new_page()
    def legacy_route(r):
        text=(REPO/"kpc-hunters.html").read_text(encoding="utf-8")
        text=text.replace('<script src="kpc-hunted-parser.js?v=20270101"></script>',"")
        r.fulfill(status=200,content_type="text/html",body=text)
    legacy.route("**/kpc-hunters.html?legacy=1",legacy_route)
    legacy.goto(BASE+"/kpc-hunters.html?legacy=1",wait_until="domcontentloaded")
    legacy.wait_for_function("window.KPCHunt !== undefined",timeout=5000)
    ok(legacy.evaluate("KPCHunt.scan('US-1234').has('US-1234')"),"Cached Hunters page can still load the shared parser")
    ctx.close()

    ios,page,_=context(mode="ios")
    page.goto(BASE+"/kpc-spots.html",wait_until="networkidle")
    ok(page.locator("main.shell").is_visible() and page.locator("#installScreen").is_hidden(),"iOS home-screen app shows spots")
    ios.close()

    agents = {
      "android":"Mozilla/5.0 (Linux; Android 14; SM-S911U) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36",
      "ios":"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1",
      "duck":"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 DuckDuckGo/5",
      "firefox":"Mozilla/5.0 (Android 14; Mobile; rv:121.0) Gecko/121.0 Firefox/121.0",
      "desktop":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36",
    }
    expected={"android":"Install app","ios":"Add to Home Screen","duck":"Open the link in Chrome","firefox":"Open the link in Chrome","desktop":"install icon in the address bar"}
    for kind,ua in agents.items():
        ctx,page,req=context(mode="browser",ua=ua,desktop=kind=="desktop")
        page.clock.install()
        page.goto(BASE+"/kpc-spots.html",wait_until="networkidle")
        ok(page.locator("#installScreen").is_visible() and page.locator("main.shell").is_hidden() and
           page.locator("#installScreen h1").inner_text()=="KPC Spots",kind+": browser tab shows only the install screen")
        page.locator("#btnInstallScreen").click()
        ok(page.locator("#installScreenHelp").is_visible() and expected[kind] in page.locator("#installSteps").inner_text(),
           kind+": install help appears when there is no prompt")
        if kind in ("duck","firefox"):
            ctx.grant_permissions(["clipboard-read","clipboard-write"],origin=BASE)
            page.locator("#copyInstallLink").click()
            ok(page.evaluate("navigator.clipboard.readText()")==BASE+"/kpc-spots.html",kind+": Copy link copies the app address")
        page.clock.fast_forward(180000)
        page.wait_for_timeout(100)
        spots=[u for u in req if any(x in u for x in ("pota.app","workers.dev","sota.org","spothole.app"))]
        ok(not spots and page.evaluate("typeof window.KPCSpots === 'undefined'"),kind+": install screen does not load or poll spots "+str(spots))
        ctx.close()

    ctx,page,req=context(mode="browser")
    page.goto(BASE+"/kpc-spots.html",wait_until="networkidle")
    page.evaluate("""() => {
      const e=new Event('beforeinstallprompt',{cancelable:true});
      e.prompt=async()=>{window.prompted=(window.prompted||0)+1;};
      e.userChoice=Promise.resolve({outcome:'accepted'});
      window.dispatchEvent(e);
    }""")
    page.locator("#btnInstallScreen").click()
    ok(page.evaluate("window.prompted")==1,"Install button uses the browser install prompt")
    page.evaluate("window.dispatchEvent(new Event('appinstalled'))")
    ok(page.locator("#installDone").is_visible() and "home screen" in page.locator("#installDone").inner_text() and
       page.locator("main.shell").is_hidden(),"After installing, tells visitor to open the app from the home screen")
    ctx.close()

    ctx,page,req=context(mode="browser")
    page.goto(BASE+"/kpc-spots.html",wait_until="networkidle")
    page.evaluate("""() => {
      const e=new Event('beforeinstallprompt',{cancelable:true});
      e.prompt=async()=>{window.prompted=true;};
      e.userChoice=Promise.resolve({outcome:'dismissed'});
      window.dispatchEvent(e);
    }""")
    page.get_by_text("View in browser instead",exact=True).click()
    page.wait_for_selector(".spot-card")
    ok(page.locator("main.shell").is_visible() and page.locator("#installScreen").is_hidden() and
       page.evaluate("localStorage.getItem('kpcSpotsViewInBrowser')")=="1","View in browser instead opens spots and remembers the choice")
    page.locator("#btnMenu").click()
    ok(page.locator("#btnInstallPwa").is_visible(),"Browser viewer has Install app in the menu")
    page.locator("#btnInstallPwa").click()
    ok(page.evaluate("window.prompted===true"),"Menu install button keeps the available install prompt")
    page.reload(wait_until="networkidle")
    ok(page.locator("main.shell").is_visible() and page.locator("#installScreen").is_hidden(),"Browser choice persists after returning")
    page.locator("#btnMenu").click()
    page.locator("#btnInstallPwa").click()
    ok(page.locator("#installModal").is_visible() and page.locator("#installModal li").count()>0,
       "Browser viewer gets menu install help when there is no prompt")
    ctx.close()

    # System theme changes live; manual choices override it.
    ctx,page,req=context(mode="app")
    page.emulate_media(color_scheme="light")
    page.goto(BASE+"/kpc-spots.html",wait_until="networkidle")
    theme=lambda:page.evaluate("document.documentElement.dataset.spotsTheme")
    cardbg=lambda:page.locator(".spot-card").first.evaluate("e=>getComputedStyle(e).backgroundColor")
    ok(theme()=="light" and page.evaluate("KPCTheme.get()")=="auto","Auto follows a light device setting by default")
    light_bg=cardbg()
    ok(page.locator('meta[name="theme-color"][media="(prefers-color-scheme: light)"]').get_attribute("content")=="#f6f4ef" and
       page.locator('meta[name="theme-color"][media="(prefers-color-scheme: dark)"]').get_attribute("content")=="#0f172a",
       "Browser theme color has separate light and dark settings")

    contrast=page.evaluate("""() => {
      const parse=c=>(c.match(/[0-9.]+/g)||[]).map(Number);
      const lum=c=>{const a=c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*a[0]+.7152*a[1]+.0722*a[2];};
      const bg=e=>{for(;e;e=e.parentElement){const c=parse(getComputedStyle(e).backgroundColor);if(c.length>=3&&(c.length<4||c[3]>.8))return c;}return [255,255,255];};
      const bad=[];
      for(const e of document.querySelectorAll('.spot-card,.c-call,.c-freq,.c-park,.p-ref,.tag,.pill,.c-mode,.c-meta,.act-btn,.pchip')){
        const fg=parse(getComputedStyle(e).color);
        let back=parse(getComputedStyle(e).backgroundColor);
        const base=bg(e.parentElement);
        if(back.length<3)back=base;
        const alpha=back.length>3?back[3]:1;
        const mixed=back.slice(0,3).map((v,i)=>v*alpha+base[i]*(1-alpha));
        const x=lum(fg),y=lum(mixed),ratio=(Math.max(x,y)+.05)/(Math.min(x,y)+.05);
        if(ratio<4.5)bad.push(e.className+': '+ratio.toFixed(2));
      }
      return bad;
    }""")
    ok(not contrast,"Light-mode cards, tags, and tabs have readable contrast "+str(contrast))
    page.locator('[data-star="K4FRI"]').click()
    open_filters(page)
    upload(page,"hunter_parks.csv","Reference\nUS-1001\nKFF-1234\n")
    if OUT:
        page.screenshot(path=str(Path(OUT)/"spots-filters-v7-light.png"))
    close_filters(page)
    if OUT:
        page.evaluate("window.scrollTo(0,0)")
        page.screenshot(path=str(Path(OUT)/"spots-phone-v7-light.png"))

    page.emulate_media(color_scheme="dark")
    page.wait_for_function("document.documentElement.dataset.spotsTheme==='dark'")
    ok(theme()=="dark" and cardbg()!=light_bg,"Auto switches live to dark when the device changes")
    page.emulate_media(color_scheme="light")
    page.wait_for_function("document.documentElement.dataset.spotsTheme==='light'")
    ok(theme()=="light","Auto switches live back to light")
    page.locator("#btnMenu").click()
    ok(page.locator("#spotsTheme button").all_inner_texts()==["Auto (match device)","Light","Dark"] and
       page.locator('[data-theme-choice="auto"]').get_attribute("aria-pressed")=="true","Menu defaults to Auto (match device)")
    page.locator('[data-theme-choice="dark"]').click()
    page.emulate_media(color_scheme="dark")
    page.emulate_media(color_scheme="light")
    ok(theme()=="dark","Dark override ignores the device setting")
    page.reload(wait_until="networkidle")
    ok(theme()=="dark","Manual theme choice persists after reload")
    page.locator("#btnMenu").click()
    page.locator('[data-theme-choice="light"]').click()
    page.emulate_media(color_scheme="dark")
    ok(theme()=="light","Light override ignores a dark device setting")
    page.locator('[data-theme-choice="auto"]').click()
    ok(theme()=="dark","Returning to Auto uses the current device setting")
    ctx.close()

    ctx,page,req=context(mode="browser")
    page.emulate_media(color_scheme="light")
    page.goto(BASE+"/kpc-spots.html",wait_until="networkidle")
    ok(theme()=="light" and page.locator("#installScreen").is_visible(),"Install screen follows light mode")
    page.emulate_media(color_scheme="dark")
    page.wait_for_function("document.documentElement.dataset.spotsTheme==='dark'")
    ok(theme()=="dark","Install screen switches live to dark mode")
    ctx.close()

    ctx,page,req=context(mode="app",sw=True)
    page.goto(BASE+"/kpc-spots.html",wait_until="networkidle")
    data=page.evaluate("""async () => {
      const link=document.querySelector('link[rel=manifest]');
      const m=await (await fetch(link.href)).json();
      const icons=[];
      for(const i of m.icons){
        const im=new Image(); im.src=new URL(i.src,link.href).href;
        await im.decode(); icons.push(im.naturalWidth+'x'+im.naturalHeight);
      }
      const reg=await navigator.serviceWorker.ready;
      const sw=await (await fetch(reg.active.scriptURL)).text();
      return {m,icons,start:new URL(m.start_url,link.href).href,scope:new URL(m.scope,link.href).href,
              active:!!reg.active,fetch:sw.includes("addEventListener('fetch'")};
    }""")
    m=data["m"]
    ok(m["name"]=="KPC Spots" and m["short_name"]=="KPC Spots" and m["display"]=="standalone",
       "Manifest names the app KPC Spots and opens standalone")
    ok(data["start"]==BASE+"/kpc-spots.html" and data["start"].startswith(data["scope"]),"Manifest starts inside its scope at the spots page")
    ok("192x192" in data["icons"] and "512x512" in data["icons"] and data["active"] and data["fetch"],
       "Install icons and service worker meet Chrome requirements")
    cdp=ctx.new_cdp_session(page)
    manifest=cdp.send("Page.getAppManifest")
    install=cdp.send("Page.getInstallabilityErrors")
    # Playwright's temporary browser contexts are private windows, where Chrome cannot install apps.
    problems=[e for e in install.get("installabilityErrors",[]) if e.get("errorId")!="in-incognito"]
    ok(not manifest.get("errors") and not problems,
       "Chrome reports no manifest or installability errors: "+str([manifest.get("errors"),install.get("installabilityErrors")]))

    if OUT:
        open_filters(page)
        upload(page,"hunter_parks.csv","Reference\nUS-1001\nKFF-1234\n")
        close_filters(page)
        page.locator('.spot-card[data-call="K4FRI"] [data-star]').click()
        page.evaluate("window.scrollTo(0,0)")
        page.screenshot(path=str(Path(OUT)/"spots-phone-v7.png"))
    ctx.close()
    browser.close()

server.shutdown()
if errors: print("JS ERRORS:",errors)
print("SUMMARY: %d/%d passed, %d JS errors" % (sum(checks),len(checks),len(errors)))
sys.exit(0 if all(checks) and not errors else 1)
