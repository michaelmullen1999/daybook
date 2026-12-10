# The TV page on a 2017 Samsung TV (Tizen 3, Chrome 47): no BigInt, AbortController, formatToParts, etc.
# Removes those features from a modern browser and checks the TV still draws with appointments and to-dos.
import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app_core.py')).read().split("errs=[]")[0])
from playwright.sync_api import sync_playwright
OLD = """
delete window.BigInt; delete window.AbortController; delete window.AbortSignal;
delete Intl.DateTimeFormat.prototype.formatToParts; delete window.queueMicrotask;
delete window.IntersectionObserver; delete window.ResizeObserver; delete window.BroadcastChannel; delete window.structuredClone;
delete NodeList.prototype.forEach; delete Array.prototype.flat; delete Array.prototype.flatMap; delete Array.prototype.at;
delete Object.fromEntries; delete String.prototype.padStart; delete String.prototype.replaceAll;
delete Promise.prototype.finally; delete Promise.allSettled;
"""
import copy
# no fake clock here: Playwright's fake clock wraps Intl and would hide the missing formatToParts
d=copy.deepcopy(data); d["settings"]["tvAlert"]=None
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch()
    c=b.new_context(viewport={"width":1920,"height":1080}); c.add_init_script(OLD); c.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(d)))
    tv=c.new_page(); tv.on("pageerror",lambda e:errs.append(str(e))); tv.goto("http://localhost:8765/tv/"); tv.wait_for_timeout(1500)
    tv.screenshot(path=OUTDIR+"/tv-old-browser.png")
    ok = tv.locator(".box").count()==2 and tv.locator(".week > *").count()==7 and tv.locator(".si, .td").count()>0
    print(("PASS" if ok and not errs else "FAIL")+"  TV draws on an old (2017 Samsung) browser", "| errors", errs)
    b.close()
