#!/usr/bin/env python3
"""KPC Spots pwa-12: hidden scan, local logging before QRZ, modes and grouped contacts. Offline mocks only."""
import json, os, sys, threading, time
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import parse_qs
from playwright.sync_api import sync_playwright

REPO = Path(os.environ.get("KPC_REPO", Path(__file__).resolve().parent.parent))
class H(SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a, directory=str(REPO), **k)
    def log_message(s,*a): pass
srv=ThreadingHTTPServer(('127.0.0.1',0),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
B=f'http://127.0.0.1:{srv.server_address[1]}'
checks=[]
def ok(c,m):
    checks.append(bool(c)); print(('PASS' if c else 'FAIL')+': '+m, flush=True)
def ago(m):
    return time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime(time.time()-m*60))
def spot(i, call, ref, freq, mode, comments='', other=''):
    d={"spotId": i, "activator": call, "spotter": call, "reference": ref, "locationDesc": "US-KY", "name": "Park "+ref, "frequency": str(freq), "mode": mode, "spotTime": ago(3), "comments": comments}
    if other: d["otherReferences"]=other
    return d
SERIAL_MOCK = """
(() => {
  const listeners = {};
  window.__tx = [];
  const mkPort = () => {
    let ctrl;
    const port = {
      readable: new ReadableStream({ start(c) { ctrl = c; } }),
      writable: new WritableStream({ write(chunk) {
        const b = Array.from(chunk); window.__tx.push(b);
        const r = window.__radio || 'yaesu';
        const txt = String.fromCharCode(...b);
        const reply = (arr) => setTimeout(() => { try { ctrl.enqueue(new Uint8Array(arr)); } catch (e) {} }, 10);
        if (r === 'icom' || r === 'xiegu') {
          const addr = b[2];
          if (b[4] === 0x03) reply([0xFE,0xFE,0xE0,addr,0x03,0x00,0x00,0x25,0x14,0x00,0xFD]);
          if (b[4] === 0x04) reply([0xFE,0xFE,0xE0,addr,0x04,0x01,0x01,0xFD]);
        } else if (r === 'yaesuold') {
          if (b[4] === 0x03) reply([0x01,0x42,0x50,0x00,0x01]);
        } else if (txt === 'FA;') {
          reply([...(r === 'kenwood' ? 'FA00014250000;' : r === 'yaesu8' ? 'FA14250000;' : 'FA014250000;')].map(c => c.charCodeAt(0)));
        } else if (txt === 'MD0;') reply([...('MD02;')].map(c => c.charCodeAt(0)));
        else if (txt === 'IF;') reply([...('IF00014250000     +000000000020000001;')].map(c => c.charCodeAt(0)));
      } }),
      async open(o) { window.__openOpts = o; },
      async close() { window.__closed = true; },
      async setSignals() {},
      getInfo() { return {}; },
      addEventListener() {},
    };
    return port;
  };
  Object.defineProperty(navigator, 'serial', { configurable: true, value: {
    async requestPort() { window.__port = mkPort(); return window.__port; },
    async getPorts() { return []; },
    addEventListener(t, f) { listeners[t] = f; },
  } });
})();
"""

with sync_playwright() as p:
    opts = {"executable_path": "/usr/bin/google-chrome"} if os.path.exists("/usr/bin/google-chrome") else {}
    b = p.chromium.launch(headless=True, **opts)
    ctx = b.new_context(viewport={"width":1280,"height":900}, accept_downloads=True, service_workers="block")
    ctx.add_init_script("try{localStorage.setItem('kpcSpotsViewInBrowser','1')}catch(e){}")
    ctx.add_init_script(SERIAL_MOCK)
    pg = ctx.new_page()
    qrz = []
    mode = {"qrz":"ok"}
    def route(r):
        u = r.request.url
        if u.startswith(B + "/"):
            r.continue_(); return
        if "logbook.qrz.com" in u:
            qrz.append({"body":parse_qs(r.request.post_data or ""), "log":pg.evaluate("() => JSON.parse(localStorage.getItem('kpcSpotsLogV2')||'[]')")})
            if mode["qrz"] == "fail":
                r.abort("failed"); return
            r.fulfill(status=200, body="RESULT=OK"); return
        r.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin":"*"}, body="[]")
    pg.route("**/*", route)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))

    def reset(key="TEST-KEY"):
        pg.goto(B + "/kpc-spots.html", wait_until="networkidle")
        pg.evaluate("""k => { localStorage.clear(); localStorage.setItem('kpcSpotsViewInBrowser','1');
            localStorage.setItem('kpcSpotsStationV2', JSON.stringify({myCall:'KZ4CP',myPark:'',qrzKey:k})); }""", key)
        pg.reload(wait_until="networkidle")
        qrz.clear()
        mode["qrz"] = "ok"
    def feed(rows):
        pg.evaluate("(f)=>{KPCSpots.processFeed(f);KPCSpots.render();}", rows)
    def logs():
        return pg.evaluate("() => JSON.parse(localStorage.getItem('kpcSpotsLogV2')||'[]')")
    def groups():
        return pg.evaluate("""() => KPCSpots.v11.groupCards(KPCSpots.getProcessed()).map(g => g.map(x => x.displayCall))""")
    def open_card(call):
        cards = pg.locator(".spot-card")
        for i in range(cards.count()):
            if call in (cards.nth(i).get_attribute("data-call") or "").split(","):
                cards.nth(i).locator("[data-log]").click()
                return
        raise AssertionError("No card for " + call + ": " + pg.locator("#feedRoot").inner_text())
    def close():
        pg.locator('[data-close="logModal"]').click()
    def click(id):
        pg.locator("#" + id).click()
        pg.wait_for_timeout(350)
    def adif():
        return pg.evaluate("() => KPCSpots.buildAdifFile(KPCSpots.getSavedLog())")

    reset()
    ok(pg.evaluate("KPCSpots.version") == "v2027.01.01-spots-pwa-12", "page version is pwa-12")
    ok(pg.locator('meta[name="kpc-version"]').get_attribute("content") == "v2027.01.01-spots-pwa-12", "version metadata is pwa-12")
    ok("kpc-spots-shell-v20270101j" in (REPO/"kpc-spots-sw.js").read_text(), "service worker cache changed")

    # Sidebands
    f = [
        spot(1,"K4USB","US-1271",14250,"USB"),
        spot(2,"K4USB2","US-1271",14250.5,"USB"),
        spot(3,"K4LSB","US-1271",14250,"LSB"),
        spot(4,"K4LSB2","US-1271",14250.5,"LSB"),
    ]
    feed(f)
    gg = sorted(sorted(g) for g in groups())
    ok(gg == [["K4LSB","K4LSB2"],["K4USB","K4USB2"]], f"USB and LSB stay separate; matching sidebands group {gg}")
    feed([spot(1,"K4GEN","US-1271",14250,"SSB"),spot(2,"K4USB","US-1271",14250,"USB"),spot(3,"K4LSB","US-1271",14250,"LSB"),spot(4,"K4PH","US-1271",14250,"PHONE")])
    gg = groups()
    ok(not any("K4USB" in g and "K4LSB" in g for g in gg), f"generic SSB or PHONE cannot join USB to LSB {gg}")
    for side, freq in [("USB",14250),("LSB",7230)]:
        reset()
        feed([spot(1,"K4ONE","US-1271",freq,side)])
        open_card("K4ONE")
        ok(pg.locator("#lgMode").input_value()==side, f"single spot log keeps {side}")
        click("btnSaveQso")
        a=adif()
        ok(logs()[0]["mode"]==side and "<MODE:3>SSB" in a and f"<SUBMODE:3>{side}" in a, f"single {side} saved and exported as SSB with submode")

    # Each member's own frequency, references and mode
    reset()
    f=[
        spot(1,"K4ONE","US-1271",14250,"USB",other="US-1272"),
        spot(2,"K4TWO","US-1272",14250.5,"SSB",other="US-1271"),
    ]
    f[1]["spotTime"]=ago(4)
    feed(f)
    ok(len(groups())==1 and len(groups()[0])==2, f"reversed references form one group {groups()}")
    items={x["displayCall"]:x for x in pg.evaluate("() => KPCSpots.getProcessed().map(i=>({displayCall:i.displayCall,parks:i.parks,frequency:i.spot.frequency,mode:i.spot.mode}))")}
    open_card("K4ONE")
    pg.locator("#btnSaveQso").click()
    by={q["call"]:q for q in logs()}
    expected={c:(f'{float(x["frequency"])/1000:.4f}' if float(x["frequency"])%1 else f'{float(x["frequency"])/1000:.3f}', ",".join(x["parks"]), x["mode"]) for c,x in items.items()}
    got={c:(q["freq"],q["park"],q["mode"]) for c,q in by.items()}
    ok(len(by)==2 and got==expected and by["K4ONE"]["park"]!=by["K4TWO"]["park"], f"grouped log keeps each member's frequency, refs and mode {got}")
    a=adif()
    ok("<SUBMODE:3>USB" in a and a.count("<MODE:3>SSB")==2, "grouped USB spot exports with USB submode")

    pg.fill("#lgFreq","7.220")
    pg.fill("#lgPark","US-3333")
    pg.fill("#lgMode","CW")
    built=pg.evaluate("() => KPCSpots.v11.buildQsos()")
    ok(all(q["freq"]=="7.220" and q["band"]=="40m" and q["park"]=="US-3333" and q["mode"]=="CW" for q in built), "changes typed into a grouped log apply to every call")
    close()

    # Manual log stays manual after a grouped log
    click("btnLogTab")
    pg.fill("#lgCall","K4ONE, K4TWO"); pg.fill("#lgFreq","14.250"); pg.fill("#lgMode","USB"); pg.fill("#lgPark","US-4444")
    built=pg.evaluate("() => KPCSpots.v11.buildQsos()")
    ok(all(q["park"]=="US-4444" and q["freq"]=="14.250" for q in built), "manual log does not reuse the previous group")

    # Editing with commas
    pg.fill("#lgCall","K4ONE")
    click("btnSaveQso")
    before=logs(); idx=len(before)-1
    pg.locator(f'#logRecent [data-logedit="{idx}"]').click()
    pg.fill("#lgCall","K4ONE, K4TWO, K4THREE")
    click("btnSaveQso")
    after=logs()
    ok(len(after)==len(before)+2 and after[:idx]==before[:idx] and [q["call"] for q in after[idx:]]==["K4ONE","K4TWO","K4THREE"], f"editing with commas keeps every call as its own contact {[q['call'] for q in after]}")
    pg.locator('#logRecent [data-logedit="0"]').click()
    pg.fill("#lgCall","K4EDIT, K4SEND")
    click("btnSendQrz")
    after=logs()
    ok(len(qrz)==2 and all("CALL:6>K4EDIT" in x["body"]["ADIF"][0] or "CALL:6>K4SEND" in x["body"]["ADIF"][0] for x in qrz), f"sending an edited multi-call entry sends every call ({len(qrz)})")
    ok({"K4EDIT","K4SEND"}.issubset({q["call"] for q in after}) and len(after)==len(before)+3, "sending an edited multi-call entry saves every call locally")

    # QRZ saves locally first, regardless of the network result
    pair=[spot(1,"K4ONE","US-1271",14250,"USB"),spot(2,"K4TWO","US-1271",14250.5,"USB")]
    for kind in ["ok","fail"]:
        reset()
        mode["qrz"]=kind
        feed(pair); open_card("K4ONE")
        pg.evaluate("""() => {
          window.__hunts=0;
          const orig=Storage.prototype.setItem;
          Storage.prototype.setItem=function(k,v){ if(k==='kpcHuntLog') window.__hunts++; return orig.call(this,k,v); };
        }""")
        click("btnSendQrz")
        ll=logs()
        ok(len(ll)==2 and sorted(q["call"] for q in ll)==["K4ONE","K4TWO"], f"QRZ {kind}: both contacts saved locally")
        ok(len(qrz)==2 and len(qrz[0]["log"])==2, f"QRZ {kind}: contacts saved before the first upload")
        ok(all("OPTION" not in x["body"] and x["body"].get("ACTION")==["INSERT"] for x in qrz), f"QRZ {kind}: upload never asks to replace a contact")
        other=pg.evaluate("() => JSON.parse(localStorage.getItem('kpcSpotsOtherContactsV1')||'[]')")
        hunts=pg.evaluate("() => window.__hunts")
        ok(other==[] and hunts==2, f"QRZ {kind}: only the local save marks contacts worked ({hunts}, {len(other)})")
        if kind=="ok":
            ok(pg.locator("#logMsg").inner_text()=="Sent to QRZ. QRZ doesn't let web pages confirm, so check your QRZ logbook if you're unsure.", "QRZ message unchanged")
        close()
        pg.locator('[data-hide="hideWorked"]').first.click(); feed(pair)
        ok(pg.locator(".spot-card").count()==0, f"QRZ {kind}: Hide worked today hides locally saved contacts")

    reset()
    feed(pair); open_card("K4ONE")
    click("btnSaveQso"); click("btnSendQrz"); click("btnSendQrz")
    ok(len(logs())==2 and len(qrz)==4, "saving first or sending again keeps one local copy")
    close()

    reset(key="")
    feed([spot(1,"K4ONE","US-1271",7230,"LSB")]); open_card("K4ONE")
    click("btnSendQrz")
    ok(len(logs())==1 and not qrz, "Send to QRZ without a key still saves the contact locally")

    reset()
    feed([spot(1,"K4ONE","US-1271",7230,"LSB")]); open_card("K4ONE")
    pg.evaluate("""() => { window.__native=[]; window.kpcNet={fetch:async(u,o)=>{__native.push({body:o.body,log:KPCSpots.getSavedLog().length});return {text:'RESULT=OK'};}}; }""")
    click("btnSendQrz")
    native=pg.evaluate("() => window.__native")
    ok(len(native)==1 and native[0]["log"]==1 and "OPTION" not in native[0]["body"] and pg.evaluate("() => JSON.parse(localStorage.getItem('kpcSpotsOtherContactsV1')||'[]')")==[], "app QRZ path also saves locally first without replacing")

    # Digital CAT modes
    reset()
    pg.locator("#btnMenu").click(); pg.locator("#btnCatMenu").click()
    def select(radio):
        pg.evaluate("""r => {const s=document.getElementById('catRadio'); s.value=r; s.dispatchEvent(new Event('change',{bubbles:true}));}""", radio)
    def tune(k,m):
        return pg.evaluate("""([k,m]) => {const v=KPCSpots.v11;return v.catTuneBytes(k,m).map(b=>({b:Array.from(b),ok:v.catAllowed(b)}));}""", [k,m])
    def allowed(cmd):
        return pg.evaluate("""c => KPCSpots.v11.catAllowed(Array.isArray(c)?new Uint8Array(c):new TextEncoder().encode(c))""", cmd)

    for radio in ["kx2","kx3","k4","k3","k2","kh1"]:
        select(radio)
        d,l=tune(14074,"FT8"),tune(7074,"FT8")
        ok([bytes(x["b"]).decode() for x in d][1]=="MD6;" and [bytes(x["b"]).decode() for x in l][1]=="MD9;" and all(x["ok"] for x in d+l), f"{radio}: digital uses MD6 and MD9")
    for radio in ["ts890","ts990"]:
        select(radio)
        d,l=tune(14074,"FT8"),tune(7074,"FT8")
        ok([bytes(x["b"]).decode() for x in d][1]=="OM0D;" and [bytes(x["b"]).decode() for x in l][1]=="OM0C;" and all(x["ok"] for x in d+l), f"{radio}: digital uses OM0D and OM0C")
    for radio in ["ft817","ft818","ft857","ft897"]:
        select(radio)
        d,l=tune(14074,"FT8"),tune(7074,"FT8")
        ok(d[1]["b"]==[10,0,0,0,7] and l[1]["b"]==[10,0,0,0,7] and all(x["ok"] for x in d+l), f"{radio}: digital uses 0x0A")
        ok(not allowed([0,0,0,0,8]) and not allowed([0,0,0,0,0x88]) and not allowed([10,0,0,0,8]) and not allowed([10,1,0,0,7]), f"{radio}: transmit and altered data commands blocked")

    for radio in ["kx3","ts890","ts990","ts590"]:
        select(radio)
        bad=["TX;","TX1;","RX;","PS1;","MD6;TX;","OM0D;TX;","DA1;","OM0G;","MD10;"]
        ok(not any(allowed(c) for c in bad), f"{radio}: transmit, power and combined commands blocked")
    select("ts590")
    ok(bytes(tune(14074,"FT8")[1]["b"]).decode()=="MD2;", "other Kenwood radios unchanged")
    ok(not any(allowed(c) for c in ["MD6;","MD9;","OM0C;","OM0D;"]), "new data commands blocked on other radios")

    # Hidden tab pauses scanning
    pg.evaluate("() => window.__radio='yaesu'")
    pg.select_option("#catRadio","ftx1")
    pg.locator("#btnCatConnect").click(); pg.wait_for_timeout(1000)
    pg.locator('[data-close="catModal"]').click()
    feed([spot(1,"K4ONE","US-1271",14250,"USB"),spot(2,"K4TWO","US-1272",14260,"USB"),spot(3,"K4THREE","US-1273",14270,"USB")])
    def hidden(h, event=True):
        pg.evaluate("""([h,e]) => {Object.defineProperty(document,'hidden',{configurable:true,get:()=>h});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>h?'hidden':'visible'});if(e)document.dispatchEvent(new Event('visibilitychange'));}""",[h,event])
    def tune_writes():
        return pg.evaluate("""() => window.__tx.map(b=>String.fromCharCode(...b)).filter(t=>/^(FA\\d+;|MD0.+;)$/.test(t))""")
    def scan():
        return pg.evaluate("() => ({on:KPCSpots.v11.SCAN.on,paused:KPCSpots.v11.SCAN.paused,left:KPCSpots.v11.SCAN.left})")

    pg.locator("#scanDwell").fill("3"); pg.locator("#scanDwell").dispatch_event("change")
    pg.locator("#scanStart").click(); pg.wait_for_timeout(500)
    ok(scan()["on"] and not scan()["paused"] and len(tune_writes())>=2, "scan starts and tunes while visible")
    hidden(True)
    ok(scan()["on"] and scan()["paused"], "hiding the tab pauses scan")
    pg.evaluate("() => window.__tx=[]")
    pg.evaluate("""() => {for(const id of ['scanNext','scanPrev','scanPause'])document.getElementById(id).click();}""")
    pg.wait_for_timeout(3500)
    ok(tune_writes()==[], f"hidden tab does not tune {tune_writes()}")
    hidden(False); pg.wait_for_timeout(1500)
    ok(scan()["paused"] and "Resume" in pg.locator("#scanPause").inner_text() and "paused" in pg.locator("#scanNow").inner_text(), "returning to the tab shows scan paused")
    ok(tune_writes()==[], "returning to the tab does not resume tuning")
    pg.locator("#scanPause").click()
    ok(not scan()["paused"], "Resume restarts scan")
    pg.wait_for_timeout(3600)
    ok(len(tune_writes())>=2, "scan tunes again after Resume")

    # Even without a visibility event, the timer must pause.
    pg.evaluate("() => window.__tx=[]")
    hidden(True,False); pg.wait_for_timeout(3500)
    ok(scan()["paused"] and tune_writes()==[], "scan timer pauses when hidden without an event")
    hidden(False)

    # A queued scan tune must not write after the tab is hidden.
    pg.evaluate("""() => {
      const c=KPCSpots.v11.CAT;
      let release;
      const gate=new Promise(r=>release=r);
      window.__release=release;
      c.queue=c.queue.then(()=>gate);
      window.__tx=[];
    }""")
    pg.evaluate("() => document.getElementById('scanNext').click()")
    hidden(True)
    pg.evaluate("() => window.__release()")
    pg.wait_for_timeout(400)
    ok(tune_writes()==[], "queued scan tune is cancelled when hidden")

    # Hide and return before the queued tune runs.
    hidden(False)
    pg.evaluate("""() => {
      const c=KPCSpots.v11.CAT;
      c.queue=c.queue.then(()=>new Promise(r=>window.__release=r));
      window.__tx=[];
    }""")
    pg.wait_for_timeout(100)
    pg.evaluate("() => document.getElementById('scanNext').click()")
    hidden(True); hidden(False)
    pg.evaluate("() => window.__release()")
    pg.wait_for_timeout(400)
    ok(tune_writes()==[], "queued scan tune stays cancelled after quickly returning")

    # Hide between frequency and mode writes.
    pg.evaluate("""() => {
      const w=KPCSpots.v11.CAT.writer;
      window.__write=w.write.bind(w);
      window.__tx=[];
      w.write=async function(b){
        await window.__write(b);
        const t=String.fromCharCode(...b);
        if(/^FA\\d+;$/.test(t)){
          Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
          document.dispatchEvent(new Event('visibilitychange'));
        }
      };
      document.getElementById('scanNext').click();
    }""")
    pg.wait_for_timeout(500)
    ok(len(tune_writes())==1 and tune_writes()[0].startswith("FA") and scan()["paused"] and pg.evaluate("KPCSpots.v11.CAT.on"), f"hiding between writes stops the remaining scan command {tune_writes()}")

    pg.evaluate("() => {document.getElementById('scanStop').click();}")
    pg.evaluate("() => window.__tx=[]")
    pg.evaluate("() => document.getElementById('scanStart').click()")
    pg.wait_for_timeout(300)
    ok(scan()["paused"] and tune_writes()==[], "starting scan in a hidden tab starts paused")
    hidden(False)

    ok(not errs, f"no page errors {errs}")
    b.close()
srv.shutdown()
print(f"{sum(checks)}/{len(checks)} passed")
sys.exit(0 if all(checks) else 1)
