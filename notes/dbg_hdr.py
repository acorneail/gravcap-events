import json
from playwright.sync_api import sync_playwright
TOK=json.load(open("/tmp/qa_tokens.json")); BASE="http://localhost:8803"
with sync_playwright() as p:
    b=p.chromium.launch(channel="chrome",headless=True); c=b.new_context(); c.add_cookies([{"name":"gc_session","value":TOK["owner"],"url":BASE}])
    pg=c.new_page(); pg.on("console",lambda m: print("console",m.type,m.text)); pg.on("response",lambda r: r.status>=400 and print("HTTP",r.status,r.url))
    evs=c.request.get(f"{BASE}/api/events/admin/events").json()["events"]; eid=next(e["id"] for e in evs if "Live Music" in e["title"])
    pg.goto(f"{BASE}/events.html#edit/{eid}"); pg.wait_for_selector("#evForm")
    pg.set_input_files("#hdrFile","/workspace/gravcap-events/app/qa/assets/sample-email-header.jpg"); pg.wait_for_timeout(3000)
    print(pg.inner_html("#hdrPrev")); print(pg.evaluate("document.body.innerText.slice(-300)"))
    b.close()
