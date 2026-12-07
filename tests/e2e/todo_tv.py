import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app_core.py')).read().split("errs=[]")[0])
import copy
from playwright.sync_api import sync_playwright
d=copy.deepcopy(data)
d["todos"]=[
 {"id":"t1","text":"Call lab - will they accept sample","due":"2026-11-29","done":False,"created":"2026-11-28T10:00:00Z"},
 {"id":"t2","text":"Blood pressure morning","due":"2026-11-30","repeat":"daily","done":False,"lastDone":iso(29,9,0),"created":"2026-11-27T10:00:00Z","by":"Deborah"},
 {"id":"t4","text":"Shower","due":"2026-12-01","repeat":"daily","done":False,"lastDone":iso(30,8,0),"created":"2026-11-01T10:00:00Z"},
 {"id":"t6","text":"Flonase spray every evening","due":"2026-11-27","repeat":"daily","done":False,"created":"2026-11-20T10:00:00Z"},
 {"id":"t7","text":"Weekly example task","due":"2026-12-03","repeat":"weekly","done":False,"created":"2026-11-20T10:00:00Z"},
 {"id":"t8","text":"Fix the gate latch","due":"2026-12-01","done":False,"created":"2026-11-29T10:00:00Z"}]
errs=[]
mk=lambda pg: json.loads(pg.evaluate("localStorage.getItem('daybook-mock')"))
with sync_playwright() as p:
    b=p.chromium.launch()
    c=b.new_context(viewport={"width":1180,"height":820}); c.add_init_script("if(!sessionStorage.getItem('s')){localStorage.setItem('daybook-mock',%s);sessionStorage.setItem('s','1')}"%json.dumps(json.dumps(d)))
    pg=c.new_page(); pg.on("pageerror",lambda e:errs.append(str(e))); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/"); pg.wait_for_timeout(700)
    # calendar TV preview + show-on-TV switch
    print("CAL TV:",pg.locator("#calTv").inner_text().replace("\n"," / "))
    pg.click("#dayList .ev:has-text('Lunch') [data-tvshow]"); pg.wait_for_timeout(200)
    tg=[t for t in mk(pg)["calTags"] if t["id"]=="e2"][0]; print("hide lunch:",tg,"| preview:",pg.locator("#calTv").inner_text().replace("\n"," / "))
    pg.click("#dayList .ev:has-text('Lunch') .tagbtns .BG"); pg.wait_for_timeout(200); print("retag keeps hidden:",[t for t in mk(pg)["calTags"] if t["id"]=="e2"][0])
    pg.click("#dayList .ev:has-text('Dan') [data-tvshow]"); pg.click("#dayList .ev:has-text('Dan') [data-tvshow]"); pg.wait_for_timeout(200)
    print("untagged off+on removes doc:",[t for t in mk(pg)["calTags"] if t["id"]=="e3"])
    pg.screenshot(path=OUTDIR+"/cal-tv.png")
    m=mk(pg)
    # to-do repeating
    pg.click("nav.side [data-tab=todo]"); pg.wait_for_timeout(200)
    L=lambda: pg.locator("#tList li .tx b").all_inner_texts()
    print("TODAY:",L(),"| meta:",pg.locator("#tList li .tx small").all_inner_texts())
    print("  done today:",pg.locator("#tDone .drow span").all_inner_texts(),"| TV:",pg.locator("#tvBox .cbx").inner_text())
    for k in ["2026-12-01","2026-12-02","2026-12-03"]:
        pg.click(f"[data-tday='{k}']"); pg.wait_for_timeout(150); print(" ",k,":",L())
    pg.fill("#tPick","2026-12-10"); pg.dispatch_event("#tPick","change"); pg.wait_for_timeout(150); print("  2026-12-10 :",L())
    pg.click("[data-tday='2026-11-30']"); pg.wait_for_timeout(150)
    pg.click("#tList li:has-text('Blood pressure') .cb"); pg.wait_for_timeout(200)
    t2=[t for t in mk(pg)["todos"] if t["id"]=="t2"][0]; print("tick BP: doneDays",t2.get("doneDays"),"due",t2["due"],"| today:",L())
    pg.click("[data-tday='2026-12-01']"); pg.wait_for_timeout(150); print("  tomorrow has BP:", "Blood pressure morning" in L())
    pg.click("#tList li:has-text('Shower') .cb"); pg.wait_for_timeout(200); print("  tick shower tomorrow:",[t.get("doneDays") for t in mk(pg)["todos"] if t["id"]=="t4"],"| tomorrow:",L())
    pg.click("[data-tday='2026-11-30']"); pg.wait_for_timeout(150); pg.click("[data-tundo=t2]"); pg.wait_for_timeout(200)
    t2=[t for t in mk(pg)["todos"] if t["id"]=="t2"][0]; print("undo BP:",t2.get("doneDays"),"lastDone",t2.get("lastDone"),"| today has BP:", "Blood pressure morning" in L())
    m2=mk(pg); c.close()
    # TV: hidden appointment gone, tasks agree
    c=b.new_context(viewport={"width":1920,"height":1080}); m2["settings"]["tvAlert"]["on"]=False; c.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(m2)))
    pg=c.new_page(); pg.on("pageerror",lambda e:errs.append(str(e))); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/tv/"); pg.wait_for_timeout(1000)
    print("TV schedule:",pg.locator(".si").all_inner_texts()); print("TV to do:",pg.locator(".td").all_inner_texts(),"| done:",pg.locator(".donebox p").all_inner_texts()); c.close()
    # iPhone calendar
    c=b.new_context(viewport={"width":390,"height":844}); c.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(m)))
    pg=c.new_page(); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/"); pg.wait_for_timeout(600)
    print("iphone overflow:",pg.evaluate("document.scrollingElement.scrollWidth>innerWidth+1")); pg.screenshot(path=OUTDIR+"/cal-tv-phone.png",full_page=True); c.close()
    print("errors",errs); b.close()
