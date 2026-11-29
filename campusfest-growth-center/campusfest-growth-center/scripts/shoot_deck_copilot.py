# Slide 3 image: the copilot's page-aware notification on the Campaigns page at the 31 Mar 2025 snapshot
import asyncio, json
from playwright.async_api import async_playwright
from PIL import Image
import os
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]          # repository root
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}  # default: Playwright's Chromium
(ROOT / "shots").mkdir(exist_ok=True); (ROOT / "qa").mkdir(exist_ok=True)
OUT = str(ROOT / "deck")
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH, args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 1440, "height": 1000}, device_scale_factor=2.5)
        pg = await ctx.new_page()
        await pg.goto("http://localhost:4173/#overview"); await pg.wait_for_selector("text=Command center")
        await pg.fill("input[aria-label='Snapshot date']", "2025-03-31"); await pg.wait_for_timeout(400)
        peek = pg.locator("[data-testid=copilot-peek]")
        await peek.wait_for(timeout=6000)
        await peek.locator("button[aria-label='Hide notification']").click()
        await pg.evaluate("location.hash='campaigns'")
        await peek.wait_for(timeout=6000); await pg.wait_for_timeout(300)
        print(await peek.inner_text())
        await peek.screenshot(path=f"{OUT}/gc_copilot_thumb.png")
        await b.close()
    im = Image.open(f"{OUT}/gc_copilot_thumb.png")
    json.dump({"w": im.size[0], "h": im.size[1]}, open(f"{OUT}/gc_copilot_thumb.json", "w"))
    print(im.size)
asyncio.run(main())
