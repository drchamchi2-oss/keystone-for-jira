"""Capture real screenshots of the built Keystone UI running against the demo backend.

The page is the production Custom UI bundle; only the Forge bridge is replaced by the
local one. Frames land in downloads/codegeist2026_frames/.
"""

import os
import sys

from playwright.sync_api import sync_playwright

BASE = os.environ.get("KEYSTONE_BASE", "http://127.0.0.1:4100")
OUT = os.environ.get("KEYSTONE_OUT", "/workspace/downloads/codegeist2026_frames")
PANEL_VIEWPORT = {"width": 1040, "height": 900}
MAP_VIEWPORT = {"width": 1420, "height": 900}


def shot(page, name: str):
    path = os.path.join(OUT, f"{name}.png")
    page.screenshot(path=path)
    print(f"  captured {path}")
    return path


def main():
    os.makedirs(OUT, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()

        panel_ctx = browser.new_context(viewport=PANEL_VIEWPORT, device_scale_factor=2, locale="en-US")
        page = panel_ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(f"console:{m.type}:{m.text}") if m.type == "error" else None)

        print("issue panel · PAY-412")
        page.goto(f"{BASE}/?view=issue&issue=PAY-412", wait_until="networkidle")
        page.wait_for_selector(".hero", timeout=20000)
        page.wait_for_timeout(400)
        shot(page, "01-issue-panel")

        rows = page.query_selector_all(".expert")
        if len(rows) > 1:
            rows[1].click()
            page.wait_for_timeout(350)
        shot(page, "02-issue-evidence")

        page.click("button.btn-primary")
        page.wait_for_selector(".modal", timeout=20000)
        page.wait_for_timeout(500)
        shot(page, "03-handoff-brief")
        page.locator(".modal").screenshot(path=os.path.join(OUT, "03b-modal.png"))
        print("  captured", os.path.join(OUT, "03b-modal.png"))
        page.click(".icon-btn")
        page.wait_for_timeout(250)

        page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        page.wait_for_timeout(350)
        shot(page, "07-issue-panel-bottom")

        print("knowledge map")
        map_ctx = browser.new_context(viewport=MAP_VIEWPORT, device_scale_factor=2, locale="en-US")
        page = map_ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"{BASE}/?view=map", wait_until="networkidle")
        page.wait_for_selector(".stats", timeout=20000)
        page.wait_for_timeout(500)
        shot(page, "04-knowledge-map")

        buttons = page.query_selector_all(".table-body-row")
        for b in buttons:
            if b.inner_text().lower().startswith("fraud-rules"):
                b.click()
                break
        page.wait_for_timeout(400)
        page.evaluate("window.scrollTo(0, 300)")
        page.wait_for_timeout(300)
        shot(page, "05-knowledge-map-detail")

        page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        page.wait_for_timeout(300)
        shot(page, "06-knowledge-map-table")

        browser.close()

    if errors:
        print("PAGE ERRORS:")
        for e in errors[:10]:
            print(" ", e)
    print("done")


if __name__ == "__main__":
    sys.exit(main())
