import json, datetime, sys, os
OUTDIR=os.environ.get('DAYBOOK_TEST_OUT','/tmp/daybook-shots'); os.makedirs(OUTDIR, exist_ok=True)
from playwright.sync_api import sync_playwright
NOW=datetime.datetime(2026,11,30,19,45,tzinfo=datetime.timezone.utc)  # Mon 30 Nov 11:45 am Portland
iso=lambda d,h,m: (datetime.datetime(2026,11,d,h,m)+datetime.timedelta(hours=8)).strftime("%Y-%m-%dT%H:%M:00.000Z")
data={"settings":{"name":"Brian","tvAlert":{"text":"No coffee, tea, cough syrup, allergy medication today","on":True}},
 "private":{"url":"webcal://p01-caldav.icloud.com/published/2/abc","lastRun":iso(30,11,40),"count":6},
 "calEvents":[
  {"id":"e1_2026-11-30","uid":"e1","date":"2026-11-30","time":"09:20","endTime":"10:00","title":"Office visit with Annie S. Mack, MD","location":"Aim Health Primary Care\n123 Example St, Beaverton, OR","notes":"Bring the blood sugar log."},
  {"id":"e2_2026-11-30","uid":"e2","date":"2026-11-30","time":"12:00","endTime":"13:30","title":"Lunch with Nancy","location":"Top Burmese"},
  {"id":"e3_2026-11-30","uid":"e3","date":"2026-11-30","allDay":True,"title":"Dan stopping by after work"},
  {"id":"e4_2026-12-02","uid":"e4","date":"2026-12-02","time":"10:00","endTime":"11:00","title":"Physio"},
  {"id":"e5_2026-11-26","uid":"e5","date":"2026-11-26","time":"15:00","title":"Thanksgiving at Dan's"},
  {"id":"e6_2026-12-14","uid":"e6","date":"2026-12-14","time":"14:00","title":"Eye test with a very long title that goes on and on to check wrapping"}],
 "calTags":[{"id":"e1","who":"BG & DW"},{"id":"e2","who":"DW"},{"id":"e4","who":"BG"}],
 "meds":[
  {"id":"m1","name":"Insulin (long-acting)","qty":"10 units","dose":"","slots":["morning"],"stock":"","perDose":1,"active":True},
  {"id":"m2","name":"Metformin","qty":"1 tablet","dose":"500 mg","slots":["morning","evening"],"stock":42,"perDose":1,"warnDays":7,"active":True},
  {"id":"m3","name":"Donepezil","qty":"1 tablet","dose":"5 mg","slots":["bed"],"stock":5,"perDose":1,"warnDays":7,"active":True},
  {"id":"m4","name":"Vitamin D","qty":"N/A","dose":"N/A","slots":["noon"],"stock":"","active":True},
  {"id":"m5","name":"Amoxicillin","qty":"1 capsule","slots":["evening"],"stock":"","active":False}],
 "medLogs":[{"id":"2026-11-30_m1_morning","date":"2026-11-30","med":"m1","slot":"morning","name":"Insulin (long-acting)","at":iso(30,8,5),"by":"Deborah"}],
 "health":[{"id":f"h{i}","metric":"sugar","v1":v,"t1":"Before breakfast","local":f"2026-11-{d:02d} 07:30","at":iso(d,7,30),"by":"Deborah"} for i,(d,v) in enumerate([(20,118),(22,142),(24,109),(26,156),(28,121),(29,98),(30,112)])]
   +[{"id":"b1","metric":"bp","v1":128,"v2":80,"v3":70,"local":"2026-11-29 09:00","at":iso(29,9,0)},{"id":"b2","metric":"bp","v1":134,"v2":84,"v3":"","local":"2026-11-30 09:00","at":iso(30,9,0)},
     {"id":"w1","metric":"water","v1":2,"local":"2026-11-30 08:00","at":iso(30,8,0)},{"id":"w2","metric":"water","v1":3,"local":"2026-11-30 11:00","at":iso(30,11,0)},
     {"id":"f1","metric":"food","t1":"Breakfast","t2":"Oatmeal and berries","local":"2026-11-30 08:15","at":iso(30,8,15)}],
 "todos":[
  {"id":"t1","text":"Call lab Sunday - will they accept sample","due":"2026-11-29","done":False,"by":"Deborah","created":"2026-11-28T10:00:00Z"},
  {"id":"t2","text":"Vaseline and change bandaid on biopsy wound","due":"2026-11-30","repeat":"daily","done":False,"by":"Deborah","created":"2026-11-27T10:00:00Z","lastDone":iso(29,9,0)},
  {"id":"t3","text":"Unstick kitchen drawer","due":"2026-11-30","done":False,"created":"2026-11-29T10:00:00Z"},
  {"id":"t4","text":"Shower","due":"2026-12-01","repeat":"daily","done":False,"lastDone":iso(30,8,0),"created":"2026-11-01T10:00:00Z"},
  {"id":"t5","text":"Fix the gate latch","due":"2026-12-01","done":False,"created":"2026-11-29T10:00:00Z"}],
 "shopping":[{"id":"s1","text":"Milk","added":"2026-11-29T10:00:00Z","bought":None},{"id":"s2","text":"Test strips","added":"2026-11-29T11:00:00Z","bought":None},
   {"id":"s3","text":"Eggs","added":"2026-11-27T10:00:00Z","bought":iso(28,15,0)},{"id":"s4","text":"Oatmeal","added":"2026-11-27T10:00:00Z","bought":iso(28,15,0)}],
 "appts":[],"family":[{"id":"nic@example.com","by":"Michael"}],"devices":[{"id":"tv1","name":"Living room TV","by":"Nicole","added":"2026-11-29T10:00:00Z"}],"logs":[]}
errs=[]
def ctx(b,w,h,scheme="light",d=data):
    c=b.new_context(viewport={"width":w,"height":h},color_scheme=scheme,device_scale_factor=1)
    c.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('daybook-mock',%s);sessionStorage.setItem('seeded','1')}"%json.dumps(json.dumps(d)))
    pg=c.new_page(); pg.on("pageerror",lambda e:errs.append(f"{w}:{e}")); pg.on("console",lambda m: errs.append(f"{w} console:{m.text}") if m.type=="error" else None)
    pg.clock.install(time=NOW); pg.goto("http://localhost:8765/"); pg.wait_for_timeout(700); return c,pg
def over(pg,tag): 
    o=pg.evaluate("()=>{const r=[];if(document.scrollingElement.scrollWidth>innerWidth+1)r.push('page '+document.scrollingElement.scrollWidth);document.querySelectorAll('main *').forEach(e=>{if(e.offsetParent&&e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflowX==='visible'&&!['svg','SVG'].includes(e.tagName)&&e.children.length===0)r.push(e.className+':'+e.textContent.slice(0,25))});return r.slice(0,6)}")
    if o: print("  OVERFLOW",tag,o)
def tab(pg,n): pg.click(f"nav.side button[data-tab={n}]" if pg.viewport_size["width"]>=900 else (f"nav.tabbar button[data-tab={n}]" if n!="settings" else "button.gear")); pg.wait_for_timeout(250)
def mock(pg): return json.loads(pg.evaluate("localStorage.getItem('daybook-mock')"))
with sync_playwright() as p:
    b=p.chromium.launch()
    # ---------- iPad landscape: full walk-through ----------
    c,pg=ctx(b,1180,820)
    print("header:",pg.locator("#when").inner_text(),"|",pg.locator("#alertBox").inner_text().replace("\n"," "))
    print("cal day:",pg.locator("#dayTitle").inner_text(),"| events:",pg.locator("#dayList .ev").count(),"| status:",pg.locator("#calStatus").inner_text())
    pg.screenshot(path=OUTDIR+"/r-cal.png"); over(pg,"cal")
    print("order:",pg.locator("#dayList .ev .t").all_inner_texts())
    pg.click("#dayList .ev:nth-child(1) .tagbtns button.BG"); pg.wait_for_timeout(200)
    print("tagged e3:",[t["who"] for t in mock(pg)["calTags"] if t["id"]=="e3"], "| stripe:",pg.locator("#dayList .ev:nth-child(1)").evaluate("e=>e.style.borderLeftColor"))
    pg.click("#dayList .ev:nth-child(1) .tagbtns button.BGDW"); pg.wait_for_timeout(200)
    print("retag e3:",[t["who"] for t in mock(pg)["calTags"] if t["id"]=="e3"])
    pg.click("#dayList .ev:nth-child(1) .tagbtns button.BGDW"); pg.wait_for_timeout(200)
    print("untag e3:",[t["who"] for t in mock(pg)["calTags"] if t["id"]=="e3"])
    pg.click("#calNext"); print("next month:",pg.locator("#calTitle").inner_text()); pg.click("button[data-day='2026-12-14']"); print("  14 Dec:",pg.locator("#dayList").inner_text()[:80].replace("\n"," "))
    pg.click("#calToday"); print("back:",pg.locator("#calTitle").inner_text())
    # alert toggle
    pg.click("[data-alert-toggle]"); pg.wait_for_timeout(150); print("alert after toggle:",mock(pg)["settings"]["tvAlert"]["on"])
    pg.click("[data-alert-edit]"); pg.fill("#alT","No food after midnight"); pg.check("#alOn"); pg.click(".sheet [data-act=save]"); pg.wait_for_timeout(150); print("alert edited:",mock(pg)["settings"]["tvAlert"])
    # meds
    tab(pg,"meds"); pg.screenshot(path=OUTDIR+"/r-meds.png"); over(pg,"meds")
    print("meds count:",pg.locator("#medCount").inner_text(),"| low:",pg.locator("#medLow").inner_text())
    pg.click("button.tick[data-med=m2][data-slot=morning]"); pg.wait_for_timeout(150)
    m=mock(pg); print("tick metformin: stock",[x["stock"] for x in m["meds"] if x["id"]=="m2"],"logs",len(m["medLogs"]))
    pg.click("button.tick[data-med=m2][data-slot=morning]"); pg.wait_for_timeout(150)
    m=mock(pg); print("untick: stock",[x["stock"] for x in m["meds"] if x["id"]=="m2"],"logs",len(m["medLogs"]))
    pg.click("[data-mview=list]"); pg.wait_for_timeout(150)
    pg.click("#medAdd"); pg.click(".sheet [data-act=save]"); print("empty add msg:",pg.locator(".sheet .warn").inner_text())
    pg.fill("#mN","Lisinopril"); pg.click(".sheet [data-act=save]"); print("no slot msg:",pg.locator(".sheet .warn").inner_text())
    pg.check("[data-mslot=morning]"); pg.fill("#mS","abc"); pg.click(".sheet [data-act=save]"); print("bad stock msg:",pg.locator(".sheet .warn").inner_text())
    pg.fill("#mS","25"); pg.fill("#mQ","1 tablet"); pg.fill("#mD","10 mg"); pg.click(".sheet [data-act=save]"); pg.wait_for_timeout(150)
    print("added:",[x["name"] for x in mock(pg)["meds"]])
    pg.screenshot(path=OUTDIR+"/r-manage.png")
    pg.click("[data-mact=m4]"); pg.wait_for_timeout(150); print("vit D active:",[x["active"] for x in mock(pg)["meds"] if x["id"]=="m4"])
    pg.click("#medTimes"); pg.fill("#mt-noon","12:30"); pg.click(".sheet [data-act=save]"); pg.wait_for_timeout(150); print("times:",mock(pg)["settings"].get("medTimes"))
    pg.click("[data-stock=m3]"); pg.fill("#sN","60"); pg.click(".sheet [data-act=save]"); pg.wait_for_timeout(150); print("low after restock:",repr(pg.locator("#medLow2").inner_text())); pg.click("[data-mview=log]")
    # health
    tab(pg,"health"); pg.screenshot(path=OUTDIR+"/r-health.png"); over(pg,"health")
    print("default pressed:",pg.locator("#hMetrics [aria-pressed=true]").inner_text())
    pg.click("[data-metric=diabetes]"); pg.wait_for_timeout(150)
    print("report:",pg.locator(".chartbox p:first-child").inner_text())
    pg.click("#hForm button.pri"); print("empty save toast:",pg.locator("#toastMsg").inner_text())
    pg.fill("#df-r","131"); pg.select_option("#df-w","After a meal"); pg.fill("#hTime","10:15"); pg.click("#hForm button.pri"); pg.wait_for_timeout(200)
    hs=[e for e in mock(pg)["health"] if e["metric"]=="sugar"]; print("saved sugar:",len(hs),[ (e["local"],e["v1"],e["t1"]) for e in hs if e["v1"]==131])
    pg.click("[data-metric=bp]"); print("bp:",pg.locator(".chartbox p:first-child").inner_text()); pg.screenshot(path=OUTDIR+"/r-bp.png")
    pg.click("[data-metric=water]"); print("water:",pg.locator(".chartbox p:first-child").inner_text())
    pg.click("[data-metric=food]"); print("food:",pg.locator(".chartbox p:first-child").inner_text(),"| row:",pg.locator(".hrow .v").first.inner_text())
    pg.click("[data-metric=diabetes]"); pg.click("[data-hedit=h0]"); pg.fill("#de-r","119"); pg.click(".sheet [data-act=save]"); pg.wait_for_timeout(150)
    print("edited h0:",[e["v1"] for e in mock(pg)["health"] if e["id"]=="h0"])
    pg.fill("#hFrom","2026-11-25"); pg.dispatch_event("#hFrom","change"); pg.wait_for_timeout(150); print("range report:",pg.locator(".chartbox p:first-child").inner_text())
    # to-do
    tab(pg,"todo"); pg.screenshot(path=OUTDIR+"/r-todo.png"); over(pg,"todo")
    order=lambda: [x.strip() for x in pg.locator("#tList li .tx b").all_inner_texts()]
    print("today order:",order(),"| tv:",pg.locator("#tvBox").inner_text().replace("\n"," / "))
    pg.click("#tList li:nth-child(3) [data-tmove='-1']"); pg.wait_for_timeout(200); print("after up:",order())
    # drag: last to first
    h=pg.locator("#tList li:nth-child(3) .hd").bounding_box(); t=pg.locator("#tList li:nth-child(1) .hd").bounding_box()
    pg.mouse.move(h["x"]+10,h["y"]+10); pg.mouse.down(); pg.mouse.move(h["x"]+10,h["y"]-30,steps=5); pg.mouse.move(t["x"]+10,t["y"]+2,steps=8); pg.mouse.up(); pg.wait_for_timeout(250)
    print("after drag:",order(),"| tv top:",pg.locator("#tvBox .cbx").inner_text())
    pg.fill("#tText","Ring Andrew"); pg.click("#tForm button"); pg.wait_for_timeout(150); print("added:",order()[-1])
    first=order()[0]; pg.click("#tList li:nth-child(1) .cb"); pg.wait_for_timeout(200); print("ticked",first,"->",order()[:2],"| done:",pg.locator("#tDone").inner_text().replace("\n"," / "))
    pg.click("#tList li:nth-child(1) .cb"); pg.wait_for_timeout(200)
    t2=[x for x in mock(pg)["todos"] if x["id"]=="t2"][0]; print("repeating moved:",t2["due"],"prev",t2.get("prev"))
    pg.click("[data-tundo=t2]"); pg.wait_for_timeout(200); t2=[x for x in mock(pg)["todos"] if x["id"]=="t2"][0]; print("undo t2:",t2["due"],t2.get("lastDone"))
    pg.click("[data-tday='2026-12-01']"); print("tomorrow:",order()); pg.fill("#tText","Buy stamps"); pg.click("#tForm button"); pg.wait_for_timeout(150)
    print("tomorrow added:",order(),[x["due"] for x in mock(pg)["todos"] if x["text"]=="Buy stamps"])
    pg.click("#tList li:nth-child(1) [data-tedit]"); pg.fill("#teT","Shower and shave"); pg.click(".sheet [data-act=save]"); pg.wait_for_timeout(150); print("edited:",order()[0])
    # shopping
    tab(pg,"shopping"); pg.screenshot(path=OUTDIR+"/r-shop.png"); over(pg,"shop")
    pg.fill("#sText","Bananas"); pg.press("#sText","Enter"); pg.wait_for_timeout(150); pg.fill("#sText","milk"); pg.press("#sText","Enter"); print("dup toast:",pg.locator("#toastMsg").inner_text())
    pg.click("[data-sbuy=s1]"); pg.wait_for_timeout(150); print("log:",pg.locator("#sLog").inner_text().replace("\n"," / "))
    pg.click("[data-sagain=s1]"); pg.wait_for_timeout(150); print("list:",pg.locator("#sList").inner_text().replace("\n"," / "))
    pg.click("[data-sdel=s2]"); pg.wait_for_timeout(100); pg.click("#toastUndo"); pg.wait_for_timeout(150); print("undo delete:",pg.locator("#sList").inner_text().replace("\n"," / "))
    # settings
    tab(pg,"settings"); pg.screenshot(path=OUTDIR+"/r-settings.png",full_page=True); over(pg,"settings")
    pg.fill("#calUrl","hello"); pg.click("#calForm button"); print("bad link:",pg.locator("#calMsg").inner_text())
    pg.fill("#calUrl","webcal://p99-caldav.icloud.com/published/2/xyz"); pg.click("#calForm button"); pg.wait_for_timeout(150); print("link saved:",mock(pg).get("private",{}).get("url"))
    print("fam:",pg.locator("#famList").inner_text().replace("\n"," / "))
    c.close()
    # ---------- other sizes and dark ----------
    for name,w,h,sch in [("ipad-portrait",820,1180,"light"),("iphone",390,844,"light"),("iphone-dark",390,844,"dark"),("ipad-dark",1180,820,"dark")]:
        c,pg=ctx(b,w,h,sch)
        for n in ["calendar","meds","health","todo","shopping","settings"]:
            if n!="calendar": tab(pg,n)
            over(pg,f"{name}/{n}")
            if n in ("calendar","meds","todo") or name=="ipad-dark": pg.screenshot(path=f"{OUTDIR}/r-{name}-{n}.png")
        c.close()
    print("ERRORS:",errs); b.close()
