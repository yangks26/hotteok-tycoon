#!/usr/bin/env python3
"""달콤 바삭 호떡 타이쿤 — 카톡/SNS 공유 미리보기 카드(og-image.png, 1200×630) 생성기

  python3 tests/make_og_image.py [배경 스크린샷 경로]

  · Playwright(Chromium)로 HTML 카드를 렌더해 프로젝트 루트의 og-image.png 로 저장한다.
  · 배경 스크린샷 기본값: docs/e2e_live/14_rev14_desktop1280x800.png (2.5D 골목 트럭 실제 플레이 화면)
  · 타이틀 '달콤 바삭 호떡 타이쿤' + 부제 + 기능 배지 + 게임 화면 프레임을 밤 포장마차 톤으로 합성.
"""
import base64
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.abspath(os.path.join(ROOT, "..", ".."))
if os.path.isdir(os.path.join(WS, ".pw", "browsers")):
    os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", os.path.join(WS, ".pw", "browsers"))
_sysroot = os.path.join(WS, ".pw", "sysroot", "usr", "lib", "x86_64-linux-gnu")
if os.path.isdir(_sysroot):
    os.environ.setdefault("LD_LIBRARY_PATH", _sysroot)

from playwright.sync_api import sync_playwright

DEFAULT_SHOT = os.path.join(ROOT, "docs", "e2e_live", "14_rev14_desktop1280x800.png")
OUT = os.path.join(ROOT, "og-image.png")
W, H = 1200, 630

HTML = """<!doctype html><html lang="ko"><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jua&family=Noto+Sans+KR:wght@500;700;900&display=swap">
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { width: 1200px; height: 630px; overflow: hidden; }
body {
  position: relative; font-family: 'Noto Sans KR', sans-serif; color: #f7eedf;
  background:
    radial-gradient(680px 420px at 12% -10%, rgba(255,186,80,0.30), transparent 70%),
    radial-gradient(560px 420px at 100% 110%, rgba(120,170,255,0.16), transparent 70%),
    radial-gradient(2.4px 2.4px at 8% 22%, rgba(255,255,255,0.8), transparent 60%),
    radial-gradient(2px 2px at 36% 12%, rgba(255,255,255,0.6), transparent 60%),
    radial-gradient(1.8px 1.8px at 47% 40%, rgba(255,255,255,0.5), transparent 60%),
    radial-gradient(2px 2px at 28% 70%, rgba(255,255,255,0.45), transparent 60%),
    radial-gradient(1.6px 1.6px at 55% 82%, rgba(255,255,255,0.45), transparent 60%),
    linear-gradient(155deg, #17233c 0%, #0c1322 52%, #070b16 100%);
}
/* 전구 줄 */
.bulbs { position: absolute; left: 0; right: 0; top: 0; height: 26px;
  background-image: radial-gradient(circle at 13px 10px, #ffe08a 0 5px, rgba(255,180,60,0.55) 6.5px, transparent 13px);
  background-size: 72px 26px; background-repeat: repeat-x;
  filter: drop-shadow(0 3px 10px rgba(255,170,50,0.75)); opacity: 0.95; }
.bulbs::before, .bulbs::after { content: ''; position: absolute; top: 9px; width: 26px; height: 26px; border-radius: 50%; }
.left { position: absolute; left: 48px; top: 74px; width: 506px; display: flex; flex-direction: column; gap: 15px; }
.badge { display: inline-flex; align-items: center; gap: 8px; align-self: flex-start;
  padding: 7px 16px; border-radius: 999px; font-weight: 900; font-size: 18px; letter-spacing: .01em;
  color: #ffe3a6; background: rgba(74,50,12,0.72); border: 1.5px solid #a97a22; }
h1 { font-family: 'Jua', 'Noto Sans KR', sans-serif; font-weight: 400; line-height: 1.02; letter-spacing: .01em; }
h1 .l1 { display: block; font-size: 80px; color: #ffd45e; text-shadow: 0 4px 0 #7a4405, 0 0 34px rgba(255,170,60,0.55); }
h1 .l2 { display: block; font-size: 98px; color: #fff0c8; text-shadow: 0 5px 0 #6b3d05, 0 0 40px rgba(255,170,60,0.55); margin-top: -4px; }
.sub { font-size: 22px; font-weight: 700; color: #e8dcc6; line-height: 1.42; word-break: keep-all; }
.sub b { color: #ffd45e; }
.pills { display: flex; flex-wrap: nowrap; gap: 8px; margin-top: 4px; }
.pill { display: inline-flex; align-items: center; gap: 5px; font-size: 17px; font-weight: 900; white-space: nowrap;
  padding: 8px 12px; border-radius: 13px; background: rgba(34,48,74,0.92); border: 1.5px solid #3c5480; color: #ffeccb; }
.pill.hot { background: linear-gradient(180deg, #ffcf5c, #f29f1e); color: #3b2300; border-color: #ffe08a; box-shadow: 0 3px 0 #9c6006; }
/* 게임 화면 카드 */
.shotwrap { position: absolute; right: -26px; top: 88px; width: 662px; height: 474px; transform: rotate(-1.8deg); }
.glow { position: absolute; inset: 14px; border-radius: 34px; background: radial-gradient(closest-side, rgba(255,170,60,0.55), transparent); filter: blur(26px); }
.frame { position: absolute; inset: 0; border-radius: 30px; border: 7px solid #ffcf5c; overflow: hidden;
  background: #0c1220; box-shadow: 0 28px 60px rgba(0,0,0,0.65), 0 0 0 2px rgba(255,224,138,0.35) inset; }
.frame img { width: 100%; height: 100%; object-fit: cover; object-position: 28% 38%; display: block; }
.tag { position: absolute; left: -36px; bottom: 34px; transform: rotate(4deg);
  font-family: 'Jua', sans-serif; font-size: 30px; color: #3b2300; padding: 10px 26px 12px; border-radius: 18px;
  background: linear-gradient(180deg, #ffe08a, #ffb627); border: 3px solid #fff3c4; box-shadow: 0 8px 0 #9c6006, 0 16px 30px rgba(0,0,0,0.5); }
.steam { position: absolute; right: 64px; top: 26px; font-size: 46px; transform: rotate(8deg); filter: drop-shadow(0 6px 12px rgba(0,0,0,0.55)); }
</style></head><body>
<div class="bulbs"></div>
<div class="left">
  <div class="badge">🌙 겨울 밤 골목 트럭 시뮬레이터</div>
  <h1><span class="l1">달콤 바삭</span><span class="l2">호떡 타이쿤</span></h1>
  <div class="sub">직접 반죽 <b>누르고 굽는</b> 3D 호떡 장사 게임!<br>친구와 같이 해 보자 🍯</div>
  <div class="pills">
    <span class="pill hot">🥞 1인 플레이</span>
    <span class="pill">🔥 AI 사장님 대결</span>
    <span class="pill">👥 친구와 멀티</span>
  </div>
</div>
<div class="shotwrap">
  <div class="glow"></div>
  <div class="frame"><img src="data:image/png;base64,__SHOT__" alt=""></div>
  <div class="tag">🍯 달콤 바삭 3D 호떡 장사</div>
  <div class="steam">🥞</div>
</div>
</body></html>"""


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SHOT
    with open(src, "rb") as f:
        b64 = base64.b64encode(f.read()).decode("ascii")
    html = HTML.replace("__SHOT__", b64)
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        pg = b.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
        pg.set_content(html, wait_until="load")
        pg.wait_for_timeout(1200)   # Google Fonts(Jua) 로드 대기
        pg.screenshot(path=OUT, clip={"x": 0, "y": 0, "width": W, "height": H})
        b.close()
    with open(OUT, "rb") as f:
        head = f.read(24)
    w = int.from_bytes(head[16:20], "big"); h = int.from_bytes(head[20:24], "big")
    print("saved", OUT, "%dx%d" % (w, h), os.path.getsize(OUT), "bytes")
    if (w, h) != (W, H):
        sys.exit("unexpected size")


if __name__ == "__main__":
    main()
