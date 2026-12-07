import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app_core.py')).read().split("errs=[]")[0])
import copy
from playwright.sync_api import sync_playwright
def mock(pg): return json.loads(pg.evaluate("localStorage.getItem('daybook-mock')"))
d=copy.deepcopy(data); d["settings"]["tvAlert"]={"text":"No coffee, tea, cough syrup","on":False}
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch()
    c=b.new_context(viewport={"width":1180,"height":820}); c.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(d)))
    pg=c.new_page(); pg.on("pageerror",lambda e:errs.append(str(e))); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/"); pg.wait_for_timeout(600)
    pg.click("[data-msg-edit]"); pg.fill("#msT","I am on a walk, back at 11:30 am, call if you need me 503-555-0100"); print("from default:",pg.input_value("#msF")); pg.fill("#msF","Deborah"); pg.click("#sheet [data-act=save]"); pg.wait_for_timeout(200)
    print("saved:",mock(pg)["settings"]["tvMessage"]["on"],"| header:",pg.inner_text("#msgBox").replace("\n"," "))
    pg.locator("header").screenshot(path=OUTDIR+"/hdr-1180.png")
    print("cal preview:",pg.locator("#calTv .tvmsg").inner_text())
    st=mock(pg)
    tvc=b.new_context(viewport={"width":1920,"height":1080}); tvc.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(st)))
    tv=tvc.new_page(); tv.on("pageerror",lambda e:errs.append(str(e))); tv.clock.install(time=NOW); tv.goto("http://localhost:8765/tv/"); tv.wait_for_timeout(1200)
    print("TV msg:",tv.inner_text(".msg"),"| font:",tv.evaluate("getComputedStyle(document.getElementById('msgText')).fontSize")); tv.screenshot(path=OUTDIR+"/tv-msg.png")
    tv.evaluate("document.documentElement.classList.add('dark')"); tv.screenshot(path=OUTDIR+"/tv-msg-dark.png")
    # toggle off in app -> TV normal; alert on -> alert wins
    pg.click("[data-msg-toggle]"); pg.wait_for_timeout(200); print("toggled off:",mock(pg)["settings"]["tvMessage"]["on"])
    pg.click("[data-msg-toggle]"); pg.click("[data-alert-toggle]"); pg.wait_for_timeout(200)
    st=mock(pg); tv2=b.new_context(viewport={"width":1920,"height":1080}); tv2.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(st)))
    t2=tv2.new_page(); t2.clock.install(time=NOW); t2.goto("http://localhost:8765/tv/"); t2.wait_for_timeout(1000); print("alert wins:",t2.locator(".alert").count()==1 and t2.locator(".msg").count()==0)
    m=b.new_context(viewport={"width":390,"height":844}); m.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(st)))
    mp=m.new_page(); mp.clock.install(time=NOW); mp.goto("http://localhost:8765/"); mp.wait_for_timeout(600); mp.locator("header").screenshot(path=OUTDIR+"/hdr-390.png"); print("phone overflow:",mp.evaluate("document.scrollingElement.scrollWidth>innerWidth+1"))
    print("errors",errs); b.close()
