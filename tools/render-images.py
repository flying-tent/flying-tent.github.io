"""OGP 画像・apple-touch-icon・favicon.ico を作り直すための補助スクリプト。

サイトのビルドには不要です(生成済みの画像を static/ にコミットしています)。
ロゴや OGP のデザインを変えたときだけ、手元で実行してください。

    pip install playwright pillow && playwright install chromium
    python tools/render-images.py
"""
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
STATIC = ROOT / "static"

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1200, "height": 630})
    page.goto((ROOT / "tools" / "og-image.html").as_uri())
    page.wait_for_timeout(300)
    page.screenshot(path=str(STATIC / "og-image.png"))

    icon = browser.new_page(viewport={"width": 180, "height": 180})
    icon.set_content(
        "<style>html,body{margin:0;background:#f7f1e8}img{width:180px;height:180px;display:block}</style>"
        f"<img src='{(STATIC / 'favicon.svg').as_uri()}'>"
    )
    icon.wait_for_timeout(200)
    icon.screenshot(path=str(STATIC / "apple-touch-icon.png"))
    browser.close()

img = Image.open(STATIC / "apple-touch-icon.png").convert("RGBA")
img.save(STATIC / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
print("updated: og-image.png, apple-touch-icon.png, favicon.ico")
