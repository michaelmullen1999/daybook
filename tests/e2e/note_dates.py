import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app_core.py')).read().split("errs=[]")[0])
import copy
from playwright.sync_api import sync_playwright
def mock(pg): return json.loads(pg.evaluate("localStorage.getItem('daybook-mock')"))
d=copy.deepcopy(data)
d["notes"]=[{"id":"old1","text":"Old note from before","by":"Deborah","created":"2026-11-28T18:30:00Z","pinned":False,"done":False,"photos":[]},
            {"id":"old2","text":"Pinned old note","by":"Nicole","created":"2026-11-20T18:30:00Z","pinned":True,"done":False,"photos":[]}]
from PIL import Image, ImageDraw, ImageFont
def _img(path, lines, h):
    try: f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',40)
    except Exception: f=ImageFont.load_default(size=40)
    im=Image.new('RGB',(1400,h),'white'); dr=ImageDraw.Draw(im)
    for i,l in enumerate(lines): dr.text((40,40+i*120),l,fill='black',font=f)
    im.save(path)
_img('/tmp/mack.png',['From: Annie S. Mack, MD','Sent: 11/26/26 10:45 AM','Your blood pressure readings look better.','Next visit 12/18/26 at 2:00 PM.'],600)
_img('/tmp/dateonly.png',['November 26, 2026','Please bring your medicine list.'],300)
_img('/tmp/nodate.png',['Take one tablet with food.'],200)
errs=[]; R=[]
def ok(n,c): R.append(("PASS" if c else "FAIL")+"  "+n)
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={"width":1180,"height":820}); c.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(d)))
    pg=c.new_page(); pg.on("pageerror",lambda e:errs.append(str(e))); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/"); pg.wait_for_timeout(700)
    pg.click("nav.side [data-tab=notes]"); pg.wait_for_timeout(200)
    ok("typed note defaults to now", pg.input_value("#nDate")=="2026-11-30" and pg.input_value("#nTime")=="11:45" and "Filled in with now" in pg.inner_text("#nWhenHint"))
    ok("old notes show saved date/time", "Sat 28 Nov, 10:30 am" in pg.inner_text("#nList"))
    pg.fill("#nText","Typed note"); pg.fill("#nTime","09:15"); pg.click("#nForm button.pri"); pg.wait_for_timeout(200)
    n=[x for x in mock(pg)["notes"] if x["text"]=="Typed note"][0]; ok("typed note saved with edited time", n["when"]=="2026-11-30" and n["whenTime"]=="09:15")
    # photo with date+time
    pg.set_input_files("#nFile","/tmp/mack.png"); pg.wait_for_function("document.getElementById('nOcr').textContent.includes('Check them') || document.getElementById('nOcr').textContent.includes('No words') || document.getElementById('nOcr').textContent.includes(\"Couldn't\")", timeout=120000)
    print("  ocr:",pg.inner_text("#nOcr"),"|",pg.input_value("#nText")[:80].replace("\n"," / "))
    ok("photo fills date and time", pg.input_value("#nDate")=="2026-11-26" and pg.input_value("#nTime")=="10:45" and "from the photo" in pg.inner_text("#nWhenHint"))
    print("  got:",pg.input_value("#nDate"),pg.input_value("#nTime"),pg.inner_text("#nWhenHint"))
    pg.click("#nForm button.pri"); pg.wait_for_timeout(200)
    ok("form resets to now after save", pg.input_value("#nDate")=="2026-11-30" and "Filled in with now" in pg.inner_text("#nWhenHint"))
    # date only
    pg.set_input_files("#nFile","/tmp/dateonly.png"); pg.wait_for_function("document.getElementById('nOcr').textContent.includes('Check them') || document.getElementById('nOcr').textContent.includes('No words')", timeout=120000)
    ok("date only: time blank", pg.input_value("#nDate")=="2026-11-26" and pg.input_value("#nTime")=="" ); print("  dateonly:",pg.input_value("#nDate"),repr(pg.input_value("#nTime")),pg.inner_text("#nWhenHint"))
    pg.click("#nForm button.pri"); pg.wait_for_timeout(200)
    # no date
    pg.set_input_files("#nFile","/tmp/nodate.png"); pg.wait_for_function("document.getElementById('nOcr').textContent.includes('Check them') || document.getElementById('nOcr').textContent.includes('No words')", timeout=120000)
    ok("no date: stays now", pg.input_value("#nDate")=="2026-11-30" and pg.input_value("#nTime")=="11:45")
    pg.click("#nForm button.pri"); pg.wait_for_timeout(200)
    cards=pg.locator("#nList .note .nwhen").all_inner_texts(); print("  order:",cards)
    texts=[t.split("\n")[0][:30] for t in pg.locator("#nList .note .tx").all_inner_texts()]; print("  texts:",texts)
    ok("pinned first, then newest by note date", texts[0].startswith("Pinned") and cards[1].startswith("Mon 30 Nov"))
    ok("date-only note shows only date", "Thu 26 Nov" in cards and any(c=="Thu 26 Nov" for c in cards))
    # edit the date
    nid=[x for x in mock(pg)["notes"] if (x.get("whenTime")=="" and x.get("when")=="2026-11-26")]
    pg.click(f"[data-nedit='{nid[0]['id']}']"); pg.fill("#neH","14:20"); pg.click("#sheet [data-act=save]"); pg.wait_for_timeout(200)
    ok("edit adds a time", "Thu 26 Nov, 2:20 pm" in pg.inner_text("#nList"))
    pg.fill("#nSearch","11/26"); pg.wait_for_timeout(150); ok("search by date", pg.locator("#nList .note").count()==2); pg.fill("#nSearch","")
    pg.screenshot(path=OUTDIR+"/notes.png",full_page=True)
    b.close()
print("\n".join(R)); print("errors",errs)
