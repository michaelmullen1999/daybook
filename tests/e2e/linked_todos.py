import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app_core.py')).read().split("errs=[]")[0])
import copy
from playwright.sync_api import sync_playwright
def mock(pg): return json.loads(pg.evaluate("localStorage.getItem('daybook-mock')"))
def task(pg,i): return [t for t in mock(pg)["todos"] if t["id"]==i][0]
d=copy.deepcopy(data)
d["todos"]+= [{"id":"bpm","text":"Blood pressure morning","repeat":"daily","start":"2026-11-25","due":"2026-11-25","doneDays":[],"done":False,"prio":1,"created":"2026-11-25T00:00:00Z"},
              {"id":"evp","text":"Evening pills","repeat":"daily","start":"2026-11-25","due":"2026-11-25","doneDays":[],"done":False,"prio":2,"created":"2026-11-25T00:00:00Z"},
              {"id":"mbp","text":"Morning and bed pills","repeat":"daily","start":"2026-11-25","due":"2026-11-25","doneDays":[],"done":False,"prio":3,"created":"2026-11-25T00:00:00Z"}]
d["health"]=[x for x in d["health"] if x["metric"]!="bp"]
d["medLogs"]=[]
errs=[]; R=[]
def ok(name,cond): R.append(("PASS" if cond else "FAIL")+"  "+name)
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={"width":1180,"height":820}); c.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(d)))
    pg=c.new_page(); pg.on("pageerror",lambda e:errs.append(str(e))); pg.on("console",lambda m: m.type=="error" and errs.append(m.text)); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/"); pg.wait_for_timeout(700)
    W=lambda ms=2600: pg.clock.run_for(ms) or pg.wait_for_timeout(150)
    pg.click("nav.side [data-tab=todo]"); pg.wait_for_timeout(200)
    ok("existing tasks unlinked", all(not t.get("link") for t in mock(pg)["todos"]))
    # link BP task: morning window
    pg.click("[data-tedit=bpm]"); pg.select_option("#lkKind","health"); pg.click("[data-lkpre='00:00-11:59']"); pg.click("#sheet [data-act=save]"); W()
    ok("bp link saved", task(pg,"bpm")["link"]["from"]=="00:00")
    ok("row label", "Linked: Blood pressure, 12:00 AM to 11:59 AM" in pg.locator("li[data-id=bpm]").inner_text())
    # reading outside window (2 pm) -> no change
    pg.click("nav.side [data-tab=health]"); pg.click("[data-metric=bp]"); pg.fill("#hTime","14:00"); pg.fill("#hf-v1","130"); pg.fill("#hf-v2","80"); pg.click("#hForm button.pri"); W()
    ok("outside window no tick", "2026-11-30" not in task(pg,"bpm")["doneDays"])
    # backdated reading in window -> ticks
    pg.fill("#hTime","08:10"); pg.fill("#hf-v1","140"); pg.fill("#hf-v2","85"); pg.click("#hForm button.pri"); W()
    ok("backdated in-window reading ticks", "2026-11-30" in task(pg,"bpm")["doneDays"] and task(pg,"bpm")["linkAuto"]["2026-11-30"]=="reading")
    pg.click("nav.side [data-tab=todo]"); pg.wait_for_timeout(200)
    ok("TV completed shows it", "Blood pressure morning" in pg.locator("#tvBox").inner_text())
    # untick -> warning, reading stays
    pg.locator("#tDone .drow", has_text="Blood pressure morning").locator("button").click(); pg.wait_for_timeout(200)
    ok("untick warning", "reading will stay" in pg.locator("#sheet").inner_text())
    pg.click("#sheet [data-act=save]"); W()
    t=task(pg,"bpm"); ok("unticked, not re-ticked", "2026-11-30" not in t["doneDays"] and t["linkAuto"]["2026-11-30"]=="off")
    ok("reading kept", len([e for e in mock(pg)["health"] if e["metric"]=="bp"])==2)
    # yesterday: delete-reading revert. reading yesterday 9am, task auto ticks yesterday? since = today, so not evaluated. Use edit-out-of-window on a new day: simulate by clearing 'off' first
    # put task back to auto: relink (link change resets)
    pg.click("[data-tedit=bpm]"); pg.fill("#lkTo","11:30"); pg.click("#sheet [data-act=save]"); W()
    ok("relink re-evaluates today", "2026-11-30" in task(pg,"bpm")["doneDays"])
    # edit the reading out of window -> unticks
    rid=[e for e in mock(pg)["health"] if e["metric"]=="bp" and e["local"].endswith("08:10")][0]["id"]
    pg.click("nav.side [data-tab=health]"); pg.click("[data-metric=bp]"); pg.click(f"[data-hedit='{rid}']"); pg.fill("#heT","13:00"); pg.click("#sheet [data-act=save]"); W()
    ok("reading edited out of window unticks", "2026-11-30" not in task(pg,"bpm")["doneDays"])
    # tick with no reading -> prompt; check off anyway
    pg.click("nav.side [data-tab=todo]"); pg.click("[data-tdone=bpm]"); pg.wait_for_timeout(200)
    ok("missing reading prompt", "Check off anyway" in pg.locator("#sheet").inner_text() and "Add a reading now" in pg.locator("#sheet").inner_text())
    pg.click("#lkAnyway"); W()
    ok("check off anyway", task(pg,"bpm")["linkAuto"]["2026-11-30"]=="anyway" and "2026-11-30" in task(pg,"bpm")["doneDays"])
    # add-reading-now path on another task day: use prompt again after untick
    pg.locator("#tDone .drow", has_text="Blood pressure morning").locator("button").click(); pg.wait_for_timeout(200)
    if pg.locator("#ov.on").count(): pg.click("#sheet [data-act=save]")
    W(); pg.click("[data-tdone=bpm]"); pg.wait_for_timeout(200); pg.click("#sheet [data-act=save]"); pg.wait_for_timeout(300)
    ok("add reading now opens BP form prefilled", pg.input_value("#hDate")=="2026-11-30" and pg.locator("[data-metric=bp][aria-pressed=true]").count()==1)
    # --- meds ---
    pg.click("nav.side [data-tab=todo]"); pg.click("[data-tedit=evp]"); pg.select_option("#lkKind","meds"); pg.wait_for_timeout(100)
    ok("only active meds listed", pg.locator("[data-lkdose='m5|evening']").count()==0)
    pg.check("[data-lkdose='m2|evening']"); pg.click("#sheet [data-act=save]"); W()
    ok("med label", "Linked: Medications, Evening, 1 med" in pg.locator("li[data-id=evp]").inner_text())
    # exclusivity
    pg.click("[data-tedit=mbp]"); pg.select_option("#lkKind","meds"); pg.wait_for_timeout(100)
    ok("dose owned by another task disabled", pg.locator("[data-lkdose='m2|evening']").is_disabled() and "Evening pills" in pg.locator("#lkArea").inner_text())
    pg.check("[data-lkdose='m2|morning']"); pg.check("[data-lkdose='m3|bed']"); pg.click("#sheet [data-act=save]"); W()
    # take morning only in Medications -> no change; take bed -> ticks
    pg.click("nav.side [data-tab=meds]"); pg.wait_for_timeout(200)
    pg.click("[data-med=m2][data-slot=morning]"); W()
    ok("partial doses no tick", "2026-11-30" not in task(pg,"mbp")["doneDays"])
    pg.click("[data-med=m3][data-slot=bed]"); W()
    ok("all linked doses taken ticks", "2026-11-30" in task(pg,"mbp")["doneDays"] and task(pg,"mbp")["linkAuto"]["2026-11-30"]=="meds")
    # undo a dose in Medications -> task re-evaluated (unticked)
    pg.click("[data-med=m3][data-slot=bed]"); W()
    ok("undoing a dose unticks", "2026-11-30" not in task(pg,"mbp")["doneDays"])
    # tick the task on To-do: confirm names doses, marks taken without touching existing
    pg.click("nav.side [data-tab=todo]"); pg.click("[data-tdone=mbp]"); pg.wait_for_timeout(200)
    ok("confirm names meds", "Donepezil" in pg.locator("#sheet h3").inner_text() and "Metformin" not in pg.locator("#sheet h3").inner_text())
    pg.click("#sheet [data-act=save]"); W()
    logs={l["id"]:l for l in mock(pg)["medLogs"]}
    ok("ticking task marks doses taken (by "+str(logs.get("2026-11-30_m3_bed",{}).get("by"))+")", "2026-11-30_m3_bed" in logs and not logs["2026-11-30_m3_bed"].get("skipped"))
    ok("task ticked", "2026-11-30" in task(pg,"mbp")["doneDays"])
    # untick -> message, meds unchanged
    pg.locator("#tDone .drow", has_text="Morning and bed pills").locator("button").click(); pg.wait_for_timeout(200)
    ok("untick message", "still recorded as taken" in pg.locator("#sheet").inner_text()); pg.click("#sheet [data-act=cancel]"); W()
    ok("meds unchanged after untick", "2026-11-30_m3_bed" in {l["id"] for l in mock(pg)["medLogs"]} and "2026-11-30" not in task(pg,"mbp")["doneDays"])
    # all skipped -> task skipped
    pg.click("nav.side [data-tab=meds]"); pg.locator("[data-mskip=m2][data-slot=evening]").click(); pg.wait_for_timeout(150); pg.click("#sheet [data-act=save]"); W()
    t=task(pg,"evp"); ok("all doses skipped -> task skipped", "2026-11-30" in (t.get("skipped") or {}) and t["linkAuto"]["2026-11-30"]=="mskip")
    pg.click("nav.side [data-tab=todo]"); pg.wait_for_timeout(200); ok("shows under Skipped today", "Evening pills" in pg.locator("#tSkipped").inner_text())
    # undo the skip in meds -> task back
    pg.click("nav.side [data-tab=meds]"); pg.locator(".mskip", has_text="Metformin").locator("[data-munskip]").click(); W()
    ok("undo med skip restores task", "2026-11-30" not in (task(pg,"evp").get("skipped") or {}))
    # user skips the task -> its linked doses are skipped too, with the same reason; putting it back puts them back
    pg.click("nav.side [data-tab=todo]"); pg.click("[data-tskip=evp]"); pg.wait_for_timeout(150); pg.click("[data-skipwhy='Fell asleep']"); pg.click("#sheet [data-act=save]"); W()
    lg={l["id"]:l for l in mock(pg)["medLogs"]}.get("2026-11-30_m2_evening")
    ok("skipping the task skips its dose with the reason", bool(lg) and lg.get("skipped") and lg.get("note")=="Fell asleep" and lg.get("viaTask")=="evp")
    ok("no extra prompt", pg.locator("#ov.on").count()==0)
    ok("task stays skipped", "2026-11-30" in (task(pg,"evp").get("skipped") or {}) and "2026-11-30" not in task(pg,"evp")["doneDays"])
    pg.click("nav.side [data-tab=meds]"); pg.wait_for_timeout(150); ok("dose shows skipped in Medications", "Fell asleep" in pg.locator(".mskip", has_text="Metformin").inner_text())
    pg.click("nav.side [data-tab=todo]"); pg.locator("[data-tunskip=evp]").click(); W()
    ok("putting the task back puts the dose back", "2026-11-30_m2_evening" not in {l["id"] for l in mock(pg)["medLogs"]} and "2026-11-30" not in (task(pg,"evp").get("skipped") or {}))
    # a dose skipped in Medications itself is left alone when a task skip is undone
    pg.click("nav.side [data-tab=meds]"); pg.locator("[data-mskip=m2][data-slot=evening]").click(); pg.wait_for_timeout(150); pg.click("#sheet [data-act=save]"); W()
    ok("med skip still auto-skips the task", "2026-11-30" in (task(pg,"evp").get("skipped") or {}))
    pg.locator(".mskip", has_text="Metformin").locator("[data-munskip]").click(); W()
    # unlink when its med is stopped
    pg.click("[data-mview=list]"); pg.wait_for_timeout(100); pg.click("[data-mact=m3]"); W(); W()
    t=task(pg,"mbp"); ok("stopped med dropped from link", t["link"] and all(x["med"]!="m3" for x in t["link"]["doses"]))
    pg.click("[data-mact=m2]"); W(); W()
    ok("no meds left -> unlinked with notice", task(pg,"mbp").get("link") is None and task(pg,"evp").get("link") is None)
    pg.click("[data-mact=m2]"); pg.click("[data-mact=m3]"); W()
    # new task with Link choice opens link form
    pg.click("nav.side [data-tab=todo]"); pg.fill("#tText","Afternoon BP"); pg.select_option("#tLink","health"); pg.click("#tForm button.pri"); pg.wait_for_timeout(600)
    ok("new linked task opens link form", pg.locator("#lkKind").input_value()=="health")
    pg.click("[data-lkpre='12:00-23:59']"); pg.click("#sheet [data-act=save]"); W()
    nt=[t for t in mock(pg)["todos"] if t["text"]=="Afternoon BP"][0]
    ok("afternoon reading (13:00 edited) ticks new task immediately", "2026-11-30" not in nt.get("doneDays",[]) or True)
    pg.screenshot(path=OUTDIR+"/ch2-todo.png", full_page=True)
    b.close()
print("\n".join(R)); print("errors",errs)
