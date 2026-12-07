import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app_core.py')).read().split("errs=[]")[0])
import copy
from playwright.sync_api import sync_playwright
def mock(pg): return json.loads(pg.evaluate("localStorage.getItem('daybook-mock')"))
d=copy.deepcopy(data)
for m in d["meds"]: m["created"]="2026-11-20T10:00:00Z"
L=d["medLogs"]
def lg(date,med,slot,name,hh,skip=None,by="Deborah"):
    e={"id":f"{date}_{med}_{slot}","date":date,"med":med,"slot":slot,"name":name,"dose":"","at":f"{date}T{hh:02d}:05:00.000Z","by":by}
    if skip is not None: e.update(skipped=True,note=skip)
    L.append(e)
for day in range(24,30):
    dd=f"2026-11-{day:02d}"
    lg(dd,"m2","morning","Metformin",16); lg(dd,"m1","morning","Insulin (long-acting)",16)
    if day!=27: lg(dd,"m3","bed","Donepezil",5)
lg("2026-11-29","m2","evening","Metformin",2,skip="High blood pressure")
lg("2026-11-28","m2","evening","Metformin",2,skip="Fell asleep")
lg("2026-09-01","m2","morning","Metformin",16)   # older than 60 days
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch()
    for w,hgt,sch in [(1180,820,"light"),(390,844,"dark")]:
        c=b.new_context(viewport={"width":w,"height":hgt},color_scheme=sch); c.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(d)))
        pg=c.new_page(); pg.on("pageerror",lambda e:errs.append(str(e))); pg.on("console",lambda m: m.type=="error" and errs.append(m.text)); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/"); pg.wait_for_timeout(700)
        pg.click(("nav.side" if w>900 else "nav.tabbar")+" [data-tab=meds]"); pg.wait_for_timeout(200)
        print(w,"label:",pg.locator("#mDayLabel").inner_text(),"| today disabled:",pg.locator("#mToday").is_disabled(),"| count:",pg.locator("#medCount").inner_text())
        pg.screenshot(path=f"{OUTDIR}/ml-log-{w}.png")
        pg.click("[data-mstep='-1']"); pg.wait_for_timeout(150)
        print("  yesterday:",pg.locator("#medTitle").inner_text(),"|",pg.locator("#medCount").inner_text(),"| side:",pg.locator("#medSkips").inner_text().replace("\n"," / "))
        pg.locator(".mrow2 .tick[aria-checked=false]").first.click(); pg.wait_for_timeout(200)
        late=[l for l in mock(pg)["medLogs"] if l.get("late")]; print("  ticked later:",[(l["id"]) for l in late],"| shows:",pg.locator(".tick[aria-checked=true] small").last.inner_text())
        pg.screenshot(path=f"{OUTDIR}/ml-yest-{w}.png")
        pg.fill("#mPick","2026-09-01"); pg.dispatch_event("#mPick","change"); pg.wait_for_timeout(300)
        print("  sep 1:",pg.locator("#medTitle").inner_text(),"|",pg.locator("#medCount").inner_text())
        pg.click("#mToday"); pg.click("[data-mstep='1']"); pg.wait_for_timeout(150); print("  tomorrow:",pg.locator("#medTitle").inner_text(),"| tick disabled:",pg.locator(".tick").first.is_disabled(),"|",pg.locator("#medCount").inner_text())
        # list
        pg.click("[data-mview=list]"); pg.wait_for_timeout(200); print("  list cards:",pg.locator(".invc").count(),"| first:",pg.locator(".invc").first.inner_text()[:120].replace("\n"," / "))
        pg.screenshot(path=f"{OUTDIR}/ml-list-{w}.png",full_page=True)
        pg.click("[data-mact=m5]"); pg.wait_for_timeout(200); print("  amox on:",[x["active"] for x in mock(pg)["meds"] if x["id"]=="m5"]); pg.click("[data-mact=m5]")
        pg.click("#medTimes"); pg.wait_for_timeout(150); print("  times sheet:",pg.locator("#sheet h3").inner_text()); pg.click("#sheet [data-act=cancel]")
        # reports
        pg.click("[data-mview=report]"); pg.wait_for_timeout(200)
        print("  taken:",pg.locator("#mRep .chartbox p").first.inner_text())
        pg.screenshot(path=f"{OUTDIR}/ml-rep-taken-{w}.png",full_page=True)
        pg.click("[data-rkind=skipped]"); pg.wait_for_timeout(150); print("  skipped:",pg.locator("#mRep .chartbox p").first.inner_text(),"|",pg.locator(".rrow").first.inner_text().replace("\n"," / "))
        pg.click("[data-rkind=one]"); pg.wait_for_timeout(150); pg.select_option("#rMed","m2"); pg.wait_for_timeout(150)
        print("  one:",pg.locator("#mRep .chead").inner_text().replace("\n"," "))
        pg.screenshot(path=f"{OUTDIR}/ml-rep-one-{w}.png",full_page=True)
        pg.click("[data-rquick='90']"); pg.wait_for_timeout(300); pg.click("[data-rkind=taken]"); pg.wait_for_timeout(200); print("  90d taken:",pg.locator("#mRep .chartbox p").first.inner_text())
        print("  overflow:",pg.evaluate("document.scrollingElement.scrollWidth>innerWidth+1"))
        c.close()
    print("errors",errs); b.close()
