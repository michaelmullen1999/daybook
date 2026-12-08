import os
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'app_core.py')).read().split("errs=[]")[0])
# The TV shows every appointment and every completed task: the normal size when it fits, then closer lines, then smaller writing.
import copy
from playwright.sync_api import sync_playwright
R=[]; errs=[]
def ok(n,c): R.append(("PASS" if c else "FAIL")+"  "+n)
titles=["Labs at AIM BG CLINICAL SUPPORT for Brian Edward Garrison","Lecture class","BG Dentist","Lunch with Nancy at Top Burmese","Dan stopping by after work","Physical therapy","Haircut","Pick up prescriptions at Walgreens","Choir practice","Call with Mary O","Walk in the park","Dinner at Phyllis's","Book club","Movie night"]
def case(n_appts, n_done, msg=False, shot=None, b=None):
    d=copy.deepcopy(data)
    d["calEvents"]=[{"id":f"e{i}","uid":f"u{i}","date":"2026-11-30","time":f"{8+i%12:02d}:00","endTime":f"{8+i%12:02d}:45","title":titles[i%len(titles)],"allDay":False} for i in range(n_appts)]
    d["appts"]=[]
    d["todos"]=[{"id":f"t{i}","text":f"Daily job number {i+1}","repeat":"daily","start":"2026-11-25","due":"2026-11-25","doneDays":["2026-11-30"],"prio":i} for i in range(n_done)]+[{"id":"open","text":"Bedtime pills 1","repeat":"daily","start":"2026-11-25","due":"2026-11-25","doneDays":[],"prio":99}]
    d["settings"]["tvAlert"]=None
    if msg: d["settings"]["tvMessage"]={"text":"I am on a walk, back at 11:30 am","from":"Deborah","on":True}
    c=b.new_context(viewport={"width":1920,"height":1080}); c.add_init_script("localStorage.setItem('daybook-mock',%s)"%json.dumps(json.dumps(d)))
    pg=c.new_page(); pg.on("pageerror",lambda e:errs.append(str(e))); pg.clock.install(time=NOW); pg.goto("http://localhost:8765/tv/"); pg.wait_for_timeout(1200)
    r=pg.evaluate("""[...document.querySelectorAll('.box')].map(b=>({over:b.scrollHeight>b.clientHeight+1,g:+getComputedStyle(b).getPropertyValue('--g')||30,s:+getComputedStyle(b).getPropertyValue('--s')||1,
      items:b.querySelectorAll('.si,.td,.donebox p').length, hidden:[...b.querySelectorAll('.si,.td,.donebox p')].filter(p=>{const r=p.getBoundingClientRect(),q=b.getBoundingClientRect();return r.bottom>q.bottom+1||p.offsetParent===null}).length,
      more:/more/.test(b.innerText)}))""")
    if shot: pg.screenshot(path=f"{OUTDIR}/{shot}.png")
    c.close(); return r
with sync_playwright() as p:
    b=p.chromium.launch()
    for n_a,n_d,msg in [(3,2,False),(5,6,False),(8,10,False),(14,14,False),(8,8,True)]:
        sch,todo=case(n_a,n_d,msg,f"tvfit-{n_a}-{n_d}{'-msg' if msg else ''}",b)
        print(f"  {n_a} appts / {n_d} done{' + message' if msg else ''}: schedule g={sch['g']} s={sch['s']} | to-do g={todo['g']} s={todo['s']}")
        ok(f"{n_a} appts, {n_d} done{' + message' if msg else ''}: all shown, nothing cut off, no '+ more'", sch["items"]==n_a and todo["items"]==n_d+1 and not sch["hidden"] and not todo["hidden"] and not sch["more"] and not todo["more"] and not sch["over"] and not todo["over"])
        if (n_a,n_d)==(3,2): ok("normal size when it fits", sch["g"]==30 and sch["s"]==1 and todo["s"]==1)
        if (n_a,n_d)==(5,6): ok("closes gaps before shrinking", sch["s"]==1 or sch["g"]==15)
    b.close()
print("\n".join(R)); print("errors",errs)
