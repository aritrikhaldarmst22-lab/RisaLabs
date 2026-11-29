# Final QA screenshots of the proactive copilot (production build on localhost:4173)
import asyncio
from playwright.async_api import async_playwright
import os
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]          # repository root
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}  # default: Playwright's Chromium
(ROOT / "shots").mkdir(exist_ok=True); (ROOT / "qa").mkdir(exist_ok=True)
OUT = str(ROOT / "shots")
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH, args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 1440, "height": 900})
        pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://localhost:4173/#overview"); await pg.wait_for_selector("text=Command center")
        await pg.wait_for_selector("[data-testid=copilot-peek]", timeout=6000)
        await pg.screenshot(path=f"{OUT}/copilot_peek.png")
        await pg.click("[data-testid=copilot-launcher]"); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f"{OUT}/copilot_panel.png")
        panel = pg.locator("[role=dialog][aria-label='Growth copilot']")
        ps = panel.locator("[data-testid=copilot-nudge]", has_text="Paid Social · High cost")
        await ps.locator("button:has-text('Draft task')").click(); await pg.wait_for_timeout(300)
        await ps.scroll_into_view_if_needed()
        await pg.screenshot(path=f"{OUT}/copilot_draft_task.png")
        await ps.locator("button:has-text('Confirm & save task')").click(); await pg.wait_for_timeout(700)
        await pg.screenshot(path=f"{OUT}/copilot_task_saved.png")
        await pg.keyboard.press("Escape")
        await pg.evaluate("location.hash='campaigns'"); await pg.wait_for_selector("text=New campaign")
        await pg.locator("tr", has_text="Student Referrals").first.click()
        await pg.click("text=Edit details, budget & targets")
        d = pg.locator("[role=dialog]").last
        await d.locator("label:has-text('Budget') input").fill("12000")
        await d.locator("button:has-text('Save changes')").click(); await pg.wait_for_timeout(900)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        await pg.screenshot(path=f"{OUT}/copilot_edit_impact_peek.png")
        await pg.click("[data-testid=copilot-launcher]"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{OUT}/copilot_edit_impact_panel.png")
        await panel.locator("[data-testid=copilot-nudge]").first.locator("button:has-text('Ask AI why')").click(); await pg.wait_for_timeout(1200)
        await pg.screenshot(path=f"{OUT}/copilot_ask_ai_handoff.png")
        print("errors:", errs)
        await b.close()
asyncio.run(main())
