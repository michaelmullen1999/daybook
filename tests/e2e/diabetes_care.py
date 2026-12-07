import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app_core.py')).read().split("errs=[]")[0])
import copy
from playwright.sync_api import sync_playwright
def mock(pg): return json.loads(pg.evaluate("localStorage.getItem('daybook-mock')"))
d=copy.deepcopy(data)
d["health"]=[x for x in d["health"] if x["metric"] not in ("sugar","insulin","low")]+[
 {"id":"r148","metric":"insulin","v1":148,"v2":0,"note":"","local":"2026-11-24 16:20","at":iso(25,0,20),"by":"Deborah"},
 {"id":"s176","metric":"sugar","v1":176,"t1":"Before breakfast","note":"","local":"2026-11-25 08:21","at":iso(25,16,21),"by":"Deborah"},
 {"id":"s178","metric":"sugar","v1":178,"t1":"Before breakfast","note":"","local":"2026-11-26 15:03","at":iso(26,23,3),"by":"Deborah"},
 {"id":"low1","metric":"low","v1":62,"t1":"Juice","v3":98,"note":"Shaky","local":"2026-11-28 21:40","at":iso(29,5,40),"by":"Deborah"},
 {"id":"ins2","metric":"insulin","v1":245,"v2":6,"note":"","local":"2026-11-29 14:10","at":iso(29,22,10),"by":"Deborah"}]
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch()
    for w,hgt,sch in [(1180,820,"light"),(390,844,"dark")]:
        c=b.new_context(viewport={"width":w,"height":hgt},color_scheme=sch); c.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(d)))
        pg=c.new_page(); pg.on("pageerror",lambda e:errs.append(str(e))); pg.on("console",lambda m: m.type=="error" and errs.append(m.text)); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/"); pg.wait_for_timeout(700)
        nav="nav.side" if w>900 else "nav.tabbar"
        print(w,"sections:",[x for x in pg.locator(nav+" [data-tab]").all_inner_texts()])
        pg.click(nav+" [data-tab=health]"); pg.wait_for_timeout(200)
        print("  subs:",pg.locator("#hMetrics button").all_inner_texts())
        pg.click("[data-metric=diabetes]"); pg.wait_for_timeout(250)
        print("  banner:",pg.locator("#hBanner").inner_text().replace("\n"," | "))
        print("  summary:",pg.locator("#hReport .cbtop p").inner_text(),"|",pg.locator("#hReport .chead").inner_text().replace("\n"," "))
        print("  rows:",pg.locator("#hReport .irow").count(),[x.replace("\n"," ") for x in pg.locator("#hReport .irow .v").all_inner_texts()])
        print("  when default at 11:45:",pg.input_value("#df-w"))
        pg.screenshot(path=f"{OUTDIR}/dc-{w}.png",full_page=True)
        if w==1180:
            # reading only
            pg.fill("#df-r","190"); pg.click("#hForm button.pri"); pg.wait_for_timeout(200)
            # dose only
            pg.fill("#df-u","4"); pg.click("#hForm button.pri"); pg.wait_for_timeout(200)
            # reading + dose
            pg.fill("#df-r","210"); pg.fill("#df-u","6"); pg.click("#hForm button.pri"); pg.wait_for_timeout(200)
            # low: typing 55 shows the low box
            pg.fill("#df-r","55"); print("  lowbox shown:",pg.locator("#df-lowbox").is_visible())
            pg.click("[data-lowdid='Juice']"); pg.fill("#df-after","101"); pg.click("#hForm button.pri"); pg.wait_for_timeout(200)
            # toggle low with an in-range number
            pg.fill("#df-r","75"); print("  75 lowbox:",pg.locator("#df-lowbox").is_visible()); pg.click("#df-low"); print("  after toggle:",pg.locator("#df-lowbox").is_visible()); pg.fill("#df-did","Rested"); pg.click("#hForm button.pri"); pg.wait_for_timeout(200)
            # nothing
            pg.fill("#df-u","0"); pg.click("#hForm button.pri"); print("  empty:",pg.locator("#toastMsg").inner_text())
            print("  banner now:",pg.locator("#hBanner").inner_text().replace("\n"," | "))
            print("  today rows:",[x.replace("\n"," ") for x in pg.locator("#hReport .irow .v").all_inner_texts()][:6])
            print("  summary:",pg.locator("#hReport .chead").inner_text().replace("\n"," "))
            # edit the old insulin 148 entry into a dose
            pg.click("[data-hedit=r148]"); pg.wait_for_timeout(200); print("  edit prefill:",pg.input_value("#de-r"),pg.input_value("#de-u"))
            pg.fill("#de-u","3"); pg.click("#sheet [data-act=save]"); pg.wait_for_timeout(200)
            e=[x for x in mock(pg)["health"] if x["id"]=="r148"][0]; print("  edited doc:",{k:e.get(k) for k in ("metric","v1","units","t1","by","local")})
            pg.click("[data-hedit=low1]"); pg.wait_for_timeout(200); print("  low edit:",pg.input_value("#de-r"),pg.input_value("#de-did"),pg.input_value("#de-after"),pg.locator("#de-lowbox").is_visible()); pg.click("#sheet [data-act=cancel]")
            pg.locator("#sheet").screenshot(path=OUTDIR+"/dc-sheet.png") if False else None
            pg.screenshot(path=OUTDIR+"/dc-after.png",full_page=True)
            pg.click("[data-metric=bp]"); pg.wait_for_timeout(200); print("  bp banner hidden:",pg.locator("#hBanner").is_hidden())
        print("  overflow:",pg.evaluate("document.scrollingElement.scrollWidth>innerWidth+1"))
        c.close()
    print("errors",errs); b.close()
