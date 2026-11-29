import asyncio
from playwright.async_api import async_playwright
import os
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]          # repository root
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}  # default: Playwright's Chromium
(ROOT / "shots").mkdir(exist_ok=True); (ROOT / "qa").mkdir(exist_ok=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH, args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://localhost:4173/#overview"); await pg.wait_for_selector("text=Command center")
        await pg.wait_for_selector("[data-testid=copilot-peek]", timeout=6000)
        await pg.screenshot(path=str(ROOT / "shots" / "mobile_peek.png"))
        await pg.click("[data-testid=copilot-launcher]"); await pg.wait_for_timeout(400)
        await pg.screenshot(path=str(ROOT / "shots" / "mobile_panel.png"))
        print("errors", errs)
        await b.close()
asyncio.run(main())
