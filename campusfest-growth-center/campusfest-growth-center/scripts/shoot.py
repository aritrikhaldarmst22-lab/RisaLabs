import asyncio, sys
from playwright.async_api import async_playwright
import os
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]          # repository root
LAUNCH = {"executable_path": os.environ["CHROME_PATH"]} if os.environ.get("CHROME_PATH") else {}  # default: Playwright's Chromium
(ROOT / "shots").mkdir(exist_ok=True); (ROOT / "qa").mkdir(exist_ok=True)
VIEWS = sys.argv[1].split(",") if len(sys.argv) > 1 else ["overview","campaigns","trends","tasks","analyst","data","plan"]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**LAUNCH, args=["--no-sandbox"])
        pg = await b.new_page(viewport={"width": 1440, "height": 1000})
        errs = []
        pg.on("console", lambda m: errs.append(f"{m.type}: {m.text}") if m.type in ("error","warning") else None)
        pg.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        await pg.goto("http://localhost:4173/#overview")
        await pg.wait_for_selector("text=Command center", timeout=30000)
        await pg.wait_for_timeout(800)
        for v in VIEWS:
            await pg.evaluate(f"location.hash='{v}'")
            await pg.wait_for_timeout(900)
            await pg.screenshot(path=str(ROOT / "shots" / f"{v}.png"), full_page=True)
        print("\n".join(errs[:30]) or "no console errors")
        await b.close()
asyncio.run(main())
