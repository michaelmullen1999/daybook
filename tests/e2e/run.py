"""Runs Daybook's end-to-end checks against the test build (node build.mjs --mock, served from test/).

Each check drives the app (and the TV) in a real browser with Playwright, at a fixed time (Mon 30 Nov 2026, 11:45 am
Portland) and fixed example data, at iPad and iPhone sizes. A check fails if it prints FAIL, if the page throws an
error, or if the script itself crashes. GitHub runs this on every change before the site is published, so a change
that breaks something never reaches Deborah.

Usage: python3 tests/e2e/run.py            (starts its own server on port 8765)
"""
import os, re, subprocess, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
CHECKS = ["app_core.py", "todo_tv.py", "medications.py", "diabetes_care.py", "linked_todos.py", "note_dates.py", "tv_message.py", "tv_fit.py", "tv_old_browser.py", "tv_more_todos.py"]
BAD = [
    (re.compile(r"^\s*FAIL\b", re.M), "a check failed"),
    (re.compile(r"^ERRORS: \[(?!\])", re.M), "the page had errors"),
    (re.compile(r"^errors \[(?!\])", re.M), "the page had errors"),
    (re.compile(r"^Traceback", re.M), "the check crashed"),
    (re.compile(r"overflow:? True"), "something is wider than the screen"),
]

def server():
    try:
        urllib.request.urlopen("http://localhost:8765/", timeout=2); return None
    except Exception:
        pass
    p = subprocess.Popen([sys.executable, "-m", "http.server", "8765"], cwd=os.path.join(ROOT, "test"), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        try:
            urllib.request.urlopen("http://localhost:8765/", timeout=2); return p
        except Exception:
            time.sleep(0.2)
    sys.exit("couldn't start the test server")

def main():
    only = sys.argv[1:] or CHECKS
    srv = server(); failed = []
    try:
        for name in only:
            t0 = time.time()
            r = subprocess.run([sys.executable, os.path.join(HERE, name)], cwd=ROOT, capture_output=True, text=True, timeout=900)
            out = r.stdout + r.stderr
            why = [w for rx, w in BAD if rx.search(out)] + ([f"exit code {r.returncode}"] if r.returncode else [])
            print(f"{'ok  ' if not why else 'FAIL'} {name} ({time.time() - t0:.0f}s){'' if not why else ': ' + ', '.join(sorted(set(why)))}", flush=True)
            if why:
                failed.append(name)
                print("\n".join("    " + l for l in out.splitlines()[-60:]), flush=True)
    finally:
        if srv: srv.terminate()
    if failed:
        sys.exit(f"{len(failed)} of {len(only)} checks failed: {', '.join(failed)}")
    print(f"all {len(only)} checks passed")

if __name__ == "__main__":
    main()
