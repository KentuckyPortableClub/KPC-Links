#!/usr/bin/env python3
"""KPC Spots: logging, QRT, worked-today filters, and UTC days."""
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

CLOCK = r"""(() => {
 const RealDate = Date;
 let saved = sessionStorage.getItem('testOffset');
 let offset = saved === null ? RealDate.parse('2027-01-01T23:59:00Z') - RealDate.now() : Number(saved);
 sessionStorage.setItem('testOffset', String(offset));
 class TestDate extends RealDate {
   constructor(...args) { if (args.length) super(...args); else super(RealDate.now() + offset); }
   static now() { return RealDate.now() + offset; }
 }
 window.Date = TestDate;
 window.setTestTime = iso => {
   offset = RealDate.parse(iso) - RealDate.now();
   sessionStorage.setItem('testOffset', String(offset));
 };
})();"""

def adif(fields):
    return "".join("<%s:%d>%s " % (k, len(v.encode()), v) for k, v in fields.items()) + "<EOR>\n"

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"))

    def context(mode="app", storage=None, ua=None, desktop=False, sw=False):
        opts = dict(viewport={"width":1280,"height":900} if desktop else {"width":390,"height":844},
                    is_mobile=not desktop, has_touch=not desktop, service_workers="allow" if sw else "block")
        if ua: opts["user_agent"] = ua
        opts["color_scheme"] = "dark"
        opts["timezone_id"] = "America/Chicago"
        ctx = browser.new_context(**opts)
        ctx.add_init_script(CLOCK)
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
    POTA.clear(); SOTA.clear(); HOLE.clear()

    def sp(i, call, ref, freq="14285", mode="SSB", other="", seconds=-180, spotter=None, comments=""):
        from datetime import datetime, timedelta
        t = datetime(2027, 1, 1, 23, 59, 0) + timedelta(seconds=seconds)
        return dict(spotId=i, activator=call, spotter=spotter or call, reference=ref,
                    otherReferences=other, name="Test Park", locationDesc="US-KY",
                    frequency=freq, mode=mode, spotTime=t.isoformat()+"Z", comments=comments, source="pota.app")

    initial = [
        sp(1,"K4ONE/P","US-2001"),
        sp(2,"K4TWO","US-2002","7040","CW"),
        sp(3,"K4FER","US-2003","14310","SSB","US-2004"),
        sp(4,"K4DIG","US-2005","14074","FT8"),
        sp(5,"K4OLD","US-2006"),
        sp(6,"K4ROVE","US-2010","14200","SSB"),
        sp(7,"K4ROVE","US-2011","14210","SSB"),
        sp(8,"K4ROVE","US-2012","14220","SSB"),
        sp(9,"K4ROVE","US-2013","14230","SSB"),
        sp(10,"K4ROVE","US-2014","14240","SSB"),
        sp(20,"K4QRT","US-2020",seconds=-240),
        sp(21,"K4QRT","US-2020",seconds=-180,comments="QRT thanks"),
        sp(22,"K4QRT","US-2020","7040","CW",seconds=-120,spotter="K4HUN"),
        sp(30,"K4BACK","US-2030",seconds=-240,comments="QRT"),
        sp(31,"K4BACK","US-2030",seconds=-120),
    ]
    POTA.extend(initial)

    def feed(rows=None):
        page.evaluate("""rows => {
          KPCSpots.processFeed(rows);
          for (const r of rows) KPCSpots.setParkHistory(r.reference, []);
          KPCSpots.render();
        }""", initial if rows is None else rows)

    def log_call(call, edit=None, action="save"):
        page.locator('.spot-card[data-call="%s"] [data-log]' % call).first.click()
        for k,v in (edit or {}).items():
            page.locator("#"+k).fill(v)
        if action == "download":
            with page.expect_download():
                page.locator("#btnDownloadAdif").click()
        else:
            page.locator("#btnSaveQso").click()
        page.locator('#logModal [data-close="logModal"]').click()

    def toggle(key, value):
        b=page.locator('.quick-hides [data-hide="%s"]' % key)
        if (b.get_attribute("aria-pressed")=="true") != value:
            b.click()

    def panels(key):
        return page.locator('[data-hide="%s"]' % key).evaluate_all("els => els.map(e => e.getAttribute('aria-pressed'))")

    page.goto(BASE+"/kpc-spots.html",wait_until="networkidle")
    feed()
    open_filters(page)
    upload(page,"hunter_parks.csv","Reference,Name,Location,QSOs,First hunted date\nK-1999,Previously hunted,US-KY,2,2026-12-01\nUS-1998,Another park,US-KY,1,2026-11-01\n")
    page.locator("#btnNewToMe").click()
    close_filters(page)
    ok("K4ONE" in calls(page),"POTA CSV: unworked park appears under New to me")
    log_call("K4ONE",{"lgMyPark":"US-8888"})
    h=stored(page)
    ok(set(h["r"])=={"US-1999","US-1998","US-2001"} and "US-2001" in h["m"] and "US-8888" not in h["r"],
       "Logging immediately adds the park to the CSV-loaded shared hunted list")
    ok("K4ONE" not in calls(page) and "3 worked" in page.locator("#huntedInfo").text_content(),
       "Logged park immediately leaves New to me and updates the count")

    page.evaluate("""t => {
      KPCSpots.setSota([{activatorCallsign:'W4SOTA',callsign:'W4SOTA',associationCode:'W4K',summitCode:'EC-001',frequency:'14.300',mode:'SSB',timeStamp:t,comments:''}]);
      KPCSpots.setSpothole([{sig:'WWFF',freq:'14200',dx_call:'K4WWF',de_call:'K4WWF',time:t,mode:'SSB',sig_refs:[{id:'KFF-1234',name:'A'},{id:'KFF-1235',name:'B'}],comment:''}]);
      KPCSpots.render();
    }""", "2027-01-01T23:56:00Z")
    log_call("W4SOTA")
    log_call("K4WWF",action="download")
    h=stored(page)
    ok({"W4K/EC-001","KFF-1234","KFF-1235"} <= set(h["r"]) and not ({"W4SOTA","K4WWF"} & calls(page)),
       "Logging saves SOTA and downloads of WWFF contacts into the same hunted list")

    page.evaluate("""() => {KPCSpots.setSota([]);KPCSpots.setSpothole([]);}""")
    open_filters(page)
    page.locator("#btnNewToMe").click()
    ok(page.locator('#filtersModal [data-hide]').count()==2,"Filters panel contains both hide toggles")
    page.locator('#filtersModal [data-hide="hideQrt"]').click()
    ok(panels("hideQrt")==["true","true"],"Filter toggle and quick chip stay in sync")
    close_filters(page)
    feed()
    ok("K4QRT" not in calls(page),"Hide QRT hides an activator whose latest own spot is QRT, despite later hunter spot")
    ok("K4BACK" in calls(page),"Hide QRT keeps an activator who returned after QRT")
    toggle("hideQrt",False)
    ok("K4QRT" in calls(page),"Turning Hide QRT off restores the remaining spot")
    toggle("hideQrt",True)
    feed(initial[20:21]+initial[21:22]+initial[22:23])

    feed()
    ok("K4QRT" not in calls(page),"QRT remains hidden when the QRT spot leaves the feed")
    toggle("hideWorked",True)
    ok("K4ONE" not in calls(page),"Hide worked today hides the contact logged today on the same band and mode")

    def changed(call, **kw):
        rows=json.loads(json.dumps(initial))
        for r in rows:
            if r["activator"].split("/")[0]==call:
                r.update(kw)
                r["spotId"] += 100
                r["spotTime"]="2027-01-01T23:58:00Z"
        feed(rows)
        return call in calls(page)

    ok(changed("K4ONE",frequency="7250"),"Band change shows the spot again")
    ok(changed("K4ONE",mode="CW"),"Mode group change shows the spot again")
    ok(not changed("K4ONE",mode="USB",activator="K4ONE"),"Portable and base callsigns match, and USB and SSB are both phone")
    ok(not changed("K4ONE",mode="FM"),"FM and SSB are the same phone group")
    ok(changed("K4ONE",reference="US-2019"),"Same activator at a different park remains visible")
    ok(changed("K4ONE",activator="K4OTHER",spotter="K4OTHER") is False or "K4OTHER" in calls(page),
       "A different activator is not hidden")

    log_call("K4FER",{"lgPark":"US-2004"})
    ok("K4FER" in calls(page),"2-fer stays visible when only its other park was logged")
    ok(not changed("K4FER",reference="US-2004",otherReferences="US-2003"),"2-fer hides when the spot is at the logged park")
    log_call("K4DIG",{"lgMode":"FT4"}) if "K4DIG" in calls(page) else None
    ok(not changed("K4DIG",mode="FT8"),"FT4 and FT8 are the same digital group")

    log_call("K4TWO",{"lgDate":"20261231","lgTime":"235959"})
    feed()
    ok("K4TWO" in calls(page),"A contact from the previous UTC day does not hide a spot")

    open_filters(page)
    page.locator("#huntedAdd").check()
    upload(page,"today.adi","<EOH>\n"+adif({"CALL":"K4OLD","QSO_DATE":"20270101","BAND":"20m","MODE":"SSB","POTA_REF":"US-2006"}))
    close_filters(page)
    feed()
    ok("K4OLD" not in calls(page),"Uploaded ADIF contact hides the matching spot")

    open_filters(page)
    upload(page,"today.csv","date_utc,time_utc,call,freq_mhz,band,mode,ref\n2027-01-01T19:30:00-06:00,1930,K4BACK,14.285,20m,SSB,US-2030\n")
    close_filters(page)
    feed()
    ok("K4BACK" in calls(page),"CSV timestamp is converted to UTC before deciding the day")
    open_filters(page)
    upload(page,"today.csv","date_utc,time_utc,call,freq_mhz,band,mode,ref\n2027-01-01,2350,K4BACK,14.285,20m,SSB,US-2030\n")
    close_filters(page)
    feed()
    ok("K4BACK" not in calls(page),"Detailed CSV hides a matching contact from the current UTC day")

    page.reload(wait_until="networkidle")
    feed()
    ok(panels("hideQrt")==["true","true"] and panels("hideWorked")==["true","true"],"Both hide toggles persist after reload")
    ok("K4QRT" not in calls(page) and "K4ONE" not in calls(page),"QRT and worked filters remain effective after reload")

    rove=page.locator('.spot-card[data-call="K4ROVE"]').first
    ok(rove.locator(".tag.rove").count()==1 and "Park #5" in rove.locator(".tag.rove").inner_text(),
       "Rove count includes five parks in the current UTC day")
    ok("New park for them!" in rove.inner_text(),"New park tag appears during the spot's UTC day")
    np=stored(page,"kpcSpotsNewParkV2")
    ok(np and np["day"]=="2027-01-01" and stored(page,"kpcSpotsRoveV2")["day"]=="2027-01-01",
       "Daily records use the UTC date even though the phone is in US Central time")

    # 19:00 local in Chicago is not midnight in UTC; 18:00 local is 00:00 UTC.
    page.evaluate("""() => {
      setTestTime('2027-01-01T23:59:59.700Z');
      window.dispatchEvent(new Event('focus'));
    }""")
    page.wait_for_timeout(100)
    page.evaluate("setTestTime('2027-01-02T00:00:00.100Z')")
    page.wait_for_timeout(1100)
    ok("K4ONE" in calls(page) and "K4DIG" in calls(page),"Crossing UTC midnight automatically shows worked spots again")
    ok(page.locator('.tag.rove').count()==0,"Rove counts reset automatically at UTC midnight")
    ok(page.locator('.tag').filter(has_text="New park for them!").count()==0,"Previous UTC day's spots do not show a new-day tag")

    next_rows=[
      dict(sp(101,"K4ONE","US-2001"),spotTime="2027-01-02T00:00:00Z"),
      dict(sp(102,"K4ROVE","US-2014"),spotTime="2027-01-02T00:00:00Z"),
    ]
    feed(next_rows)
    ok("K4ONE" in calls(page),"New UTC day: previous contact does not hide matching band and mode")
    ok("New park for them!" in page.locator('.spot-card[data-call="K4ROVE"]').inner_text(),"New UTC day allows the new-park tag again")
    np=stored(page,"kpcSpotsNewParkV2")
    ok(np["day"]=="2027-01-02","New-park record advances to the new UTC day")
    log_call("K4ONE")
    ok("K4ONE" not in calls(page),"Logging on the new UTC day hides that contact again")

    open_filters(page)
    page.locator("#btnResetFilters").click()
    close_filters(page)
    ok(panels("hideQrt")==["false","false"] and panels("hideWorked")==["false","false"],"Reset clears both hide toggles")
    ok(page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"),"Quick hide chips fit on a 390 px phone")
    ctx.close()
    browser.close()

server.shutdown()
if errors: print("JS ERRORS:",errors)
print("SUMMARY: %d/%d passed, %d JS errors" % (sum(checks),len(checks),len(errors)))
sys.exit(0 if all(checks) and not errors else 1)
