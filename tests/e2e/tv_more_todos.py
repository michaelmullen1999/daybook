# To Do Next on the TV: the top BG task, plus others switched to "TV" in the app, in order; the first bright, the rest grey.
import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app_core.py')).read().split("errs=[]")[0])
import copy
from playwright.sync_api import sync_playwright
d=copy.deepcopy(data); d["settings"]["tvAlert"]=None
d["todos"]=[
 {"id":"m1","text":"Take morning pills","due":"2026-11-30","repeat":"daily","done":False,"prio":1,"created":"2026-11-01T10:00:00Z"},
 {"id":"m2","text":"Sinus rinse","due":"2026-11-30","repeat":"daily","done":False,"prio":2,"tv":True,"created":"2026-11-01T10:00:00Z"},
 {"id":"m3","text":"Take blood pressure","due":"2026-11-30","repeat":"daily","done":False,"prio":3,"tv":True,"created":"2026-11-01T10:00:00Z"},
 {"id":"m4","text":"Take out the trash","due":"2026-11-30","done":False,"prio":4,"created":"2026-11-01T10:00:00Z"},
 {"id":"m5","text":"Deborah's call","due":"2026-11-30","done":False,"prio":5,"tv":True,"who":"DW","created":"2026-11-01T10:00:00Z"}]
errs=[]; ok=True
def check(name, cond, extra=""):
    global ok; ok = ok and bool(cond); print(("PASS" if cond else "FAIL")+"  "+name, extra)
mk=lambda pg: json.loads(pg.evaluate("localStorage.getItem('daybook-mock')"))
def tv(b, m):
    c=b.new_context(viewport={"width":1920,"height":1080}); c.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(m)))
    pg=c.new_page(); pg.on("pageerror",lambda e:errs.append(str(e))); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/tv/"); pg.wait_for_timeout(1200)
    rows=pg.evaluate("[...document.querySelectorAll('.td')].map(e=>({t:e.innerText.trim(),later:e.classList.contains('later'),c:getComputedStyle(e).color}))")
    pg.screenshot(path=OUTDIR+f"/tv-more-{len(rows)}.png"); c.close(); return rows
with sync_playwright() as p:
    b=p.chromium.launch()
    rows=tv(b,d)
    check("TV shows top + switched-on tasks, numbered, DW left out", [r["t"] for r in rows]==["1. Take morning pills","2. Sinus rinse","3. Take blood pressure"], [r["t"] for r in rows])
    check("first bright, rest grey", (not rows[0]["later"]) and rows[1]["later"] and rows[2]["later"] and rows[0]["c"]!=rows[1]["c"], [r["c"] for r in rows])
    # the app: switches, preview, toggle
    c=b.new_context(viewport={"width":1180,"height":820}); c.add_init_script("if(!sessionStorage.getItem('s')){localStorage.setItem('daybook-mock',%s);sessionStorage.setItem('s','1')}"%json.dumps(json.dumps(d)))
    pg=c.new_page(); pg.on("pageerror",lambda e:errs.append(str(e))); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/"); pg.wait_for_timeout(700)
    pg.click("nav.side [data-tab=todo]"); pg.wait_for_timeout(250)
    sw=pg.evaluate("[...document.querySelectorAll('#tList li')].map(li=>{const s=li.querySelector('.tvsw .switch');return [li.querySelector('.tx b').innerText, s? s.getAttribute('aria-checked'):null, s? s.disabled:null]})")
    check("app: top locked on, others show their switch, DW has none", sw==[["Take morning pills","true",True],["Sinus rinse","true",False],["Take blood pressure","true",False],["Take out the trash","false",False],["Deborah's call",None,None]], sw)
    prev=pg.locator("#tvBox .cbx").all_inner_texts(); check("app TV preview matches", prev==["☐ 1. Take morning pills","☐ 2. Sinus rinse","☐ 3. Take blood pressure"], prev)
    pg.click("#tList li:has-text('Take out the trash') [data-ttv]"); pg.wait_for_timeout(250)
    check("switch on trash saves tv:true", [t.get("tv") for t in mk(pg)["todos"] if t["id"]=="m4"]==[True])
    pg.click("#tList li:has-text('Take out the trash') [data-ttv]"); pg.wait_for_timeout(250)
    check("switch off again saves tv:false", [t.get("tv") for t in mk(pg)["todos"] if t["id"]=="m4"]==[False])
    pg.screenshot(path=OUTDIR+"/todo-tv-switches.png")
    pg.click("#tList li:has-text('Take morning pills') .cb"); pg.wait_for_timeout(250)
    m=mk(pg); c.close()
    rows=tv(b,m)
    check("after pills ticked, sinus moves up and turns bright", [r["t"] for r in rows]==["1. Sinus rinse","2. Take blood pressure"] and not rows[0]["later"] and rows[1]["later"], [r["t"] for r in rows])
    # alone: only the trash left on, no number
    m2=copy.deepcopy(d); m2["todos"]=[t for t in m2["todos"] if t["id"] in ("m4","m5")]
    rows=tv(b,m2); check("a task alone shows without a number", [r["t"] for r in rows]==["Take out the trash"] and not rows[0]["later"], [r["t"] for r in rows])
    # iPhone row fits
    c=b.new_context(viewport={"width":390,"height":844}); c.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(d)))
    pg=c.new_page(); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/"); pg.wait_for_timeout(600)
    pg.evaluate("document.querySelector('[data-tab=todo]').click()"); pg.wait_for_timeout(300)
    check("iPhone: no sideways scroll", not pg.evaluate("document.scrollingElement.scrollWidth>innerWidth+1")); pg.screenshot(path=OUTDIR+"/todo-tv-phone.png",full_page=True); c.close()
    check("no page errors", not errs, errs); b.close()
print("ALL PASS" if ok else "SOME FAILED")
