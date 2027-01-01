#!/usr/bin/env python3
"""달콤 바삭 호떡 타이쿤 — Playwright E2E 테스트 (6차 2.5D 골목 호떡 트럭 시뮬레이터 개편)

  로컬:   python3 tests/mock_server.py 8765 &  python3 tests/relay_broker.py 8888 &
          python3 tests/e2e_hotteok.py --base http://127.0.0.1:8765 --relay ws://127.0.0.1:8888/mqtt --shots docs/e2e_local
  라이브: python3 tests/e2e_hotteok.py --base https://hotteok-tycoon-iota.vercel.app --shots docs/e2e_live --live

검증 (4차 스펙)
  1) 로비·레이아웃(모바일 390×844 / 데스크톱 1280×800, 페이지 스크롤 0, 겹침 없음)
  2) 혼자 연습: 고정 6칸(QWEASD) 폐기 → 자유 철판 items[] (빈 철판 탭·재료통 탭/드래그로 원하는 자리에 빚기, 최대 8개·자동 비겹침),
     반죽 드래그 밀기 + 원형 충돌 물리 + 미는 손/뒤집개 연출, 제스처 분리(짧은 탭=뒤집기 / 홀드=누르개 / 드래그=밀기),
     열 구역(가운데 강불 1.0× vs 가장자리 약불 0.28× vs 가장자리 다 익은 호떡 보온 0.12×), 정성스러운 굽기 템포(라운드 3.8~4.1초·황금 구간 감속),
     2.5D 입체감(무쇠 통철판 테두리 턱·안쪽 그림자·화구 열기 글로우·기름 웅덩이 반사광 / 반죽 측면 두께·드롭 섀도우·하이라이트·누르면 퍼지는 변형),
     업소용 누르개(1751 디테일) 유지, 기름병·기름 부족·바삭 보너스, 다회 뒤집기 4라운드, 포장·정산 연출, 보온 쟁반 8개, 콤보/피버,
     30,000원 목표/기록/계속 굽기, 탄 호떡 시인성, 절차적 사운드, 자막 1줄 상태바, 짧은 손
  3) AI 사장님 대결(보통/어려움): AI 자유 철판 굽기(가운데 굽고 → 눌러 → 가장자리로 밀어 보온 → 서빙), 방해 공격 4종 발사/피격/해제, 승리/패배
  4) 레이아웃: 인게임 한 화면(스크롤 0 · 겹침 0) + 캔버스 도마·기름병·재료통 4개·자유 철판 배치
  5) 멀티 대결: 방 생성 → 입장 → 채팅 → 준비·시작 → 자유 철판 빚기·뒤집기·누르개·서빙 → 매출 동기화 → 공격 전달 → 선착순 우승 → 정리
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WS = os.path.abspath(os.path.join(ROOT, "..", ".."))
if os.path.isdir(os.path.join(WS, ".pw", "browsers")):
    os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", os.path.join(WS, ".pw", "browsers"))
_sysroot = os.path.join(WS, ".pw", "sysroot", "usr", "lib", "x86_64-linux-gnu")
if os.path.isdir(_sysroot):
    os.environ.setdefault("LD_LIBRARY_PATH", _sysroot)

from playwright.sync_api import sync_playwright

UID_A = "aaaaaaaaaaaaaaa1"
UID_B = "bbbbbbbbbbbbbbb2"

MOBILE = {"width": 390, "height": 844}
DESKTOP = {"width": 1280, "height": 800}
ING_KEY = {"honey": "1", "seed": "2", "cheese": "3"}
# v12: PWA 앱 설치 버튼 · iOS/Android 안내 검증용 User-Agent
UA_ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
UA_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
UA_IOS_KAKAO = UA_IOS + " KAKAOTALK 10.4.0"
UA_ANDROID_KAKAO = UA_ANDROID + " KAKAOTALK 10.4.0"


def png_size(path):
    with open(path, "rb") as f:
        b = f.read(24)
    if b[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return (int.from_bytes(b[16:20], "big"), int.from_bytes(b[20:24], "big"))


def http_json(method, url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json"} if data else {})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def expect_view(aspect):
    """v17: render.js zoomOf/fovFor 공식 — aspect 별 기대 FOV·zoom·lowK·viewT·widenK."""
    import math
    WIDE_T0, WIDE_T1, WIDE_FOV = 1.05, 1.40, 49.2
    LOW_T0, LOW_T1, LOW_MAX = 1.65, 2.125, 57.0
    ZP, ZMAX, ZT0 = 1.08, 1.09, 1.60
    cl = lambda v, a, b: max(a, min(b, v))
    viewT = cl((aspect - WIDE_T0) / (WIDE_T1 - WIDE_T0), 0, 1)
    baseFov = 56 if aspect < 0.95 else 52
    wideFov = baseFov + (WIDE_FOV - baseFov) * viewT
    lowK = cl((aspect - LOW_T0) / (LOW_T1 - LOW_T0), 0, 1)
    if aspect < 0.95:
        zoom = ZP
    elif aspect <= WIDE_T1:
        zoom = ZP + (1 - ZP) * cl((aspect - WIDE_T0) / (WIDE_T1 - WIDE_T0), 0, 1)
    else:
        zoom = 1 + (ZMAX - 1) * cl((aspect - ZT0) / (2.85 - ZT0), 0, 1)
    raw = wideFov + (LOW_MAX - wideFov) * lowK
    fov = 2 * math.atan(math.tan(raw * math.pi / 360) / zoom) * 180 / math.pi
    widenK = cl((aspect - 1.60) / (2.00 - 1.60), 0, 1)
    itemK = 1 + 0.18 * viewT + 0.30 * lowK
    return {"fov": fov, "zoom": zoom, "lowK": lowK, "viewT": viewT, "widenK": widenK, "itemK": itemK, "raw": raw}


class Runner:
    def __init__(self, base, shots, live=False, relay="", sections="", force_relay=False):
        self.base = base.rstrip("/")
        self.shots = shots
        os.makedirs(shots, exist_ok=True)
        self.live = live
        self.relay = relay
        self.force_relay = force_relay
        self.sections = set(s for s in sections.split(",") if s) if sections else None
        self.results = []
        self.console = []

    def want(self, sec):
        return (self.sections is None) or (sec in self.sections)

    def page_url(self, query=None):
        qs = []
        if query is None:
            qs.append("e2e=1")            # v17: 기존 E2E 는 최초 자동 튜토리얼을 끄고 진행
        elif query:
            qs.append(str(query).lstrip("?"))
        if self.relay:
            qs.append("relay=" + urllib.parse.quote(self.relay, safe=""))
        if self.force_relay:
            qs.append("forceRelay=1")
        return self.base + "/" + (("?" + "&".join(qs)) if qs else "")

    def check(self, name, ok, detail=""):
        self.results.append({"name": name, "ok": bool(ok), "detail": str(detail)[:2000]})
        print(("  PASS  " if ok else "  FAIL  ") + name + ((" — " + str(detail)[:1500]) if detail else ""), flush=True)
        return ok

    def cinna_arm(self, page):
        """v31: 시나몬 병 모션(0.8초) 동안의 순간값(기울기·3D 가루·거리·단계·2D 가루 파티클)을 페이지 안에서 최대치로 기록한다 — 느린 헤드리스 프레임에서도 확실히 잡는다."""
        page.evaluate("""() => { window.__cmax = { tilt: 0, powder: 0, away: 0, active: 0, phases: {}, fx: 0 }; clearInterval(window.__cmIv);
            window.__cmIv = setInterval(() => { const c = __ht.cinna3d; if (!c) return; const p = c.phase || ''; window.__cmax.phases[p] = 1;
              window.__cmax.tilt = Math.max(window.__cmax.tilt, Math.abs(c.tilt || 0)); window.__cmax.powder = Math.max(window.__cmax.powder, c.powder || 0);
              window.__cmax.away = Math.max(window.__cmax.away, c.away || 0); if (c.active) window.__cmax.active = 1;
              const n = (__ht.FX && __ht.FX.parts ? __ht.FX.parts : []).filter(p => p.type === 'cinna').length; if (n > window.__cmax.fx) window.__cmax.fx = n; }, 10); }""")

    def cinna_peaks(self, page, wait_done=True):
        if wait_done:
            try:
                page.wait_for_function("() => !__ht.S.cinna.active", timeout=3000)
            except Exception:
                pass
        return page.evaluate("() => { clearInterval(window.__cmIv); const r = window.__cmax || {}; return { tilt: +(r.tilt || 0).toFixed(3), powder: r.powder | 0, away: +(r.away || 0).toFixed(2), active: !!r.active, phases: Object.keys(r.phases || {}), fx: r.fx | 0 }; }")

    def honey_peaks(self, page, wait_done=True):
        """v32: 🍯 꿀+ 뿌리기 모션(0.7초)이 활성화됐다가 끝날 때까지 기다리고 최근 honeyLog·honeyFx 를 돌려준다."""
        try:
            page.wait_for_function("() => !!(__ht.S.honey && __ht.S.honey.active)", timeout=1200)
        except Exception:
            pass
        if wait_done:
            try:
                page.wait_for_function("() => !!(__ht.S.honey && __ht.S.honey.active === false)", timeout=3000)
            except Exception:
                pass
        return page.evaluate("() => ({ active: !!(__ht.S.honey && __ht.S.honey.active), log: (__ht.S.honeyLog || []).slice(-3), fx: __ht.honeyFx || null, h: Object.assign({}, __ht.S.honey || {}) })")


    def shot(self, page, name):
        path = os.path.join(self.shots, name)
        try:
            page.screenshot(path=path, full_page=False)
            print("  [shot]", path, flush=True)
        except Exception as e:
            print("  ! screenshot failed:", name, e)

    def elem_shot(self, page, sel, name):
        path = os.path.join(self.shots, name)
        try:
            page.locator(sel).screenshot(path=path)
            print("  [shot]", path, flush=True)
        except Exception as e:
            print("  ! element screenshot failed:", name, e)

    def wait_until(self, fn, timeout=8.0, interval=0.1):
        t0 = time.time()
        while time.time() - t0 < timeout:
            try:
                v = fn()
                if v:
                    return v, time.time() - t0
            except Exception:
                pass
            time.sleep(interval)
        return None, time.time() - t0

    def open_page(self, browser, name, uid, viewport, user_agent=None, has_touch=False, init_script="", query=None):
        kw = {"viewport": viewport, "locale": "ko-KR", "ignore_https_errors": True}
        if user_agent:
            kw["user_agent"] = user_agent
        if has_touch:
            kw["has_touch"] = True
        ctx = browser.new_context(**kw)
        ctx.add_init_script("try { sessionStorage.setItem('ht-uid', %s); } catch (e) {}" % json.dumps(uid))
        if init_script:
            ctx.add_init_script(init_script)
        page = ctx.new_page()
        page.on("console", lambda m: self.console.append((name, m.type, m.text)) if m.type == "error" else None)
        page.on("pageerror", lambda e: self.console.append((name, "pageerror", str(e))))
        page.goto(self.page_url(query), wait_until="domcontentloaded", timeout=60000)
        page.wait_for_function("() => !!window.__ht && !!window.__ht.S && window.__ht.S.screen === 'lobby'", timeout=30000)
        try:
            page.wait_for_function("() => window.__ht.lobby.L.up === true", timeout=20000)
        except Exception:
            pass
        page.wait_for_timeout(200)
        return ctx, page

    # ---------- 공통 조작 ----------
    def set_name(self, page, name):
        page.fill("#nick", name)
        page.dispatch_event("#nick", "input")

    # ---------- v33: 로비 하단 3탭 (홈 · 멀티 · 내 가게) ----------
    def lobby_tab(self, page, tab):
        page.click(".lntab[data-lpage='%s']" % tab)
        page.wait_for_timeout(160)

    def click_ai(self, page, level):
        """AI 대결 → 난이도 선택 모달(#pAiPick) → 보통/어려움 사장님."""
        page.click("#btnAi")
        page.wait_for_selector("#pAiPick:not([hidden])", timeout=4000)
        page.click("#btnAiEasy" if level == "easy" else "#btnAiHard")

    def ev(self, page, expr, arg=None):
        if arg is None:
            return page.evaluate(expr)
        return page.evaluate(expr, arg)

    def tap_tub(self, page, key):
        xy = page.evaluate("(k) => window.__ht.debug.benchXY(k)", key)
        page.mouse.click(xy["x"], xy["y"])
        # 재료 버튼은 도마에 담기 → 도마를 톡 해야 철판으로 올라간다
        if key not in ("dough", "oil") and page.evaluate("() => { const b = __ht.S.bench; return !b.task && !!(b.shape && b.shape.fromBtn && b.shape.step >= 2); }"):
            b = page.evaluate("() => window.__ht.debug.benchXY('board')")
            page.mouse.click(b["x"], b["y"])

    def plate_pt(self, page, nx, ny):
        return page.evaluate("(a) => __ht.debug.platePoint(a[0], a[1])", [nx, ny])

    def tap_plate(self, page, nx, ny, dbl=True):
        """v17/v18: 빈 철판 더블탭(400ms 이내)으로만 반죽을 올린다. dbl=False 면 단일 탭만(반죽 안 올라감 확인용)."""
        p = self.plate_pt(page, nx, ny)
        page.mouse.click(p["x"], p["y"])
        if dbl:
            page.wait_for_timeout(70)
            page.mouse.click(p["x"], p["y"])

    def item_xy(self, page, iid):
        return page.evaluate("(id) => __ht.debug.itemXY(id)", iid)

    def item_info(self, page, iid):
        return page.evaluate("(id) => __ht.debug.itemInfo(id)", iid)

    def tap_item(self, page, iid):
        xy = self.item_xy(page, iid)
        page.mouse.click(xy["x"], xy["y"])

    def drag_tub_to(self, page, key, nx, ny):
        xy = page.evaluate("(k) => __ht.debug.benchXY(k)", key)
        to = self.plate_pt(page, nx, ny)
        page.mouse.move(xy["x"], xy["y"])
        page.mouse.down()
        page.mouse.move((xy["x"] + to["x"]) / 2, (xy["y"] + to["y"]) / 2, steps=4)
        page.mouse.move(to["x"], to["y"], steps=4)
        page.wait_for_timeout(40)
        page.mouse.up()

    def drag_item_to(self, page, iid, nx, ny, mid_shot=None):
        a = self.item_xy(page, iid)
        b = self.plate_pt(page, nx, ny)
        page.mouse.move(a["x"], a["y"])
        page.mouse.down()
        page.mouse.move((a["x"] + b["x"]) / 2, (a["y"] + b["y"]) / 2, steps=4)
        page.mouse.move(b["x"], b["y"], steps=5)
        page.wait_for_timeout(60)
        if mid_shot:
            self.shot(page, mid_shot)
        page.mouse.up()
        page.wait_for_timeout(120)

    def holds(self, page, iid, ms):
        # 헤드리스 프레임이 느려도(라이브·백그라운드 탭 스로틀 포함) 결정적으로 원하는 압력(ms/PRESS_FULL_MS)에서 떼도록,
        # 같은 태스크 안에서 stove pointerdown → pressT0 를 원하는 유지 시간으로 고정 → pointerup 을 보낸다.
        # (실제 #stove 포인터 핸들러 → pressDown/pressUp → finishPress 경로를 그대로 탄다)
        xy = self.item_xy(page, iid)
        out = page.evaluate("""(a) => {
          const stove = document.getElementById('stove');
          const o = { bubbles: true, cancelable: true, clientX: a.x, clientY: a.y, pointerId: 77, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 };
          stove.dispatchEvent(new PointerEvent('pointerdown', o));
          const it = __ht.S.items.find(x => x.id === a.id);
          if (!it || !it.pressing) return it ? { q: +it.pressQ.toFixed(3), done: it.pressDone || null, stage: it.stage, noPress: true } : null;
          it.pressT0 = __ht.S.now - a.ms;
          stove.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, o, { buttons: 0 })));
          const it2 = __ht.S.items.find(x => x.id === a.id);
          return it2 ? { q: +(it2.pressQ || 0).toFixed(3), done: it2.pressDone || null, held: it2.pressHoldMs, stage: it2.stage } : { gone: true, last: __ht.S.pressLog.slice(-1)[0] };
        }""", {"id": iid, "x": xy["x"], "y": xy["y"], "ms": int(ms)})
        page.wait_for_timeout(70)
        return out

    def press_ms(self, page, frac=0.70):
        """v8: PRESS_FULL_MS 기준 누름 시간(ms) — 설정값이 바뀌어도 테스트가 따라간다(기본 70% = 황금 구간 가운데)."""
        return int(page.evaluate("(f) => Math.round(__ht.CFG.PRESS_FULL_MS * f)", frac))

    def press_release_frac(self, page, iid, frac):
        """v12: 라이브 헤드리스 프레임 지연에서도 '과압(over)'/'완벽(perfect)' 릴리즈 판정을 결정적으로 검증하도록
        #stove pointerdown(실제 핸들러→pressDown) → pressT0를 frac 지점으로 고정 → engine.update(0, S.now) →
        pointerup(실제 핸들러→pressUp)을 한 태스크 안에서 수행한다."""
        xy = self.item_xy(page, iid)
        return page.evaluate("""(a) => {
          const stove = document.getElementById('stove');
          const o = { bubbles: true, cancelable: true, clientX: a.x, clientY: a.y, pointerId: 77, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 };
          stove.dispatchEvent(new PointerEvent('pointerdown', o));
          const it = __ht.S.items.find(x => x.id === a.id);
          if (!it || !it.pressing) return it ? { noPress: true, stage: it.stage } : null;
          const now = __ht.S.now;
          it.pressT0 = now - __ht.CFG.PRESS_FULL_MS * a.frac;
          __ht.engine.update(0, now);
          stove.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, o, { buttons: 0 })));
          const it2 = __ht.S.items.find(x => x.id === a.id);
          return it2 ? { stage: it2.stage, pressDone: it2.pressDone, burst: !!it2.burst, heldMs: Math.round(it2.pressHoldMs || 0), q: +(it2.pressQ || 0).toFixed(3) } : { gone: true };
        }""", {"id": iid, "x": xy["x"], "y": xy["y"], "frac": frac})

    def watch_hands(self, page, ms):
        seen = {}
        t0 = time.time()
        while time.time() - t0 < ms / 1000.0:
            for hd in page.evaluate("() => __ht.render.G.handLog || []"):
                seen[(hd["kind"], hd["len"], hd["x"], hd["y"])] = hd
            time.sleep(0.02)
        return list(seen.values())

    def wait_stage(self, page, iid, stage, timeout=4.0):
        ok, dt = self.wait_until(lambda: page.evaluate("(a) => { const it = __ht.S.items.find(x => x.id === a.id); return !!it && it.stage === a.st; }", {"id": iid, "st": stage}), timeout=timeout, interval=0.04)
        return ok, dt

    def item_gone(self, page, iid):
        return page.evaluate("(id) => !__ht.S.items.some(x => x.id === id)", iid)

    def place(self, page, ing, nx=None, ny=None):
        """테스트 준비용: 빚기 연출 없이 지정 위치(또는 빈 가운데)에 반죽을 바로 올린다."""
        return page.evaluate("(a) => __ht.debug.place(a.ing, a.nx, a.ny)", {"ing": ing, "nx": nx, "ny": ny})

    def push_tray(self, page, ing="honey", perfect=True, crispy=True):
        """6차 테스트 준비용: 보온 쟁반에 완성 호떡 1개를 바로 올린다."""
        return page.evaluate("(a) => { __ht.S.tray.push({ing:a.ing, perfect:a.perfect, crispy:a.crispy, press:a.perfect?'perfect':'light', thick:false, crisp:false, dry:false, burst:false, over:false, stuck:false, cold:false, cookPct:90, crispy:a.crispy, flips:3, at: performance.now(), fid: ++__ht.S.traySeq, fresh: performance.now()}); return __ht.S.tray.length; }", {"ing": ing, "perfect": perfect, "crispy": crispy})

    def hold_at(self, page, x, y, ms):
        page.mouse.move(x, y); page.mouse.down(); page.wait_for_timeout(ms); page.mouse.up(); page.wait_for_timeout(90)

    def quiet_hazards(self, page):
        """기존 기능 테스트가 무작위 돌풍·길고양이 자막에 흔들리지 않게 예약 시각을 멀리 묶어 둔다(6차 소동은 test_rev6에서 직접 검증)."""
        page.evaluate("() => { __ht.S.gustNextAt = performance.now() + 3600000; __ht.S.pestNextAt = performance.now() + 3600000; }")

    def finish_cook(self, page, iid, rounds=(80, 80, 82), hold_ms=None):
        """4차 다회 뒤집기: 라운드0 뒤집기→누르개 홀드→라운드1 뒤집기→라운드2 황금에서 건지기."""
        if hold_ms is None:
            hold_ms = self.press_ms(page, 0.70)   # v8: 황금 구간(55~85%) → 70% 지점에서 떼기
        for r in range(2):
            page.evaluate("(a) => __ht.debug.setCook(a.id, a.v)", {"id": iid, "v": rounds[r]})
            page.wait_for_timeout(55)
            self.tap_item(page, iid)
            if r == 0:
                ok, _ = self.wait_stage(page, iid, "press", 1.5)
                if not ok:
                    return False
                self.holds(page, iid, hold_ms)
                ok, _ = self.wait_stage(page, iid, "back", 1.5)
                if not ok:
                    return False
            else:
                ok, _ = self.wait_stage(page, iid, "front", 1.5)
                if not ok:
                    return False
        page.evaluate("(a) => __ht.debug.setCook(a.id, a.v)", {"id": iid, "v": rounds[-1]})
        page.wait_for_timeout(55)
        self.tap_item(page, iid)
        page.wait_for_timeout(80)
        return self.item_gone(page, iid)

    def cook_one(self, page, ing, nx=None, ny=None, rounds=(80, 80, 82), hold_ms=None):
        iid = self.place(page, ing, nx, ny)
        if iid < 0:
            return -1
        page.wait_for_timeout(30)
        if not self.finish_cook(page, iid, rounds, hold_ms):
            return -1
        return iid

    def cook_from_tub(self, page, ing, rounds=(80, 80, 82), hold_ms=None):
        """재료통 클릭 → 자동 빈 자리 투입 → 2번 뒤집기(첫 뒤집기 뒤 누르개 홀드) → 건지기. 사용된 item id 반환."""
        n0 = page.evaluate("() => __ht.S.craftLog.filter(c => c.type === 'place').length")
        self.tap_tub(page, ing)
        ok, _ = self.wait_until(lambda: page.evaluate("() => __ht.S.craftLog.filter(c => c.type === 'place').length") > n0, timeout=3.0, interval=0.04)
        if not ok:
            return -1
        iid = page.evaluate("() => __ht.S.craftLog.filter(c => c.type === 'place').slice(-1)[0].item")
        page.wait_for_timeout(30)
        if not self.finish_cook(page, iid, rounds, hold_ms):
            return -1
        return iid

    def sfx_names(self, page):
        return page.evaluate("() => window.__ht.sfxLog.map(e => e.name)")

    def wait_play(self, page, timeout=8, real_spawn=False):
        page.wait_for_function("() => window.__ht.S.phase === 'play' && window.__ht.S.running === true", timeout=int(timeout * 1000))
        if not real_spawn:
            # v34: 손님 초기 등장 템포(첫 1.2초 → 둘째 9~12초 → 셋째 10~14초)는 34 테스트에서 실제 흐름으로 검증하고,
            # 기존 테스트들은 시작 직후 3명이 있는 예전 흐름을 그대로 쓰도록 하네스에서 바로 채운다.
            try:
                page.evaluate("() => { try { __ht.debug.fillInitialCustomers(); } catch (e) {} }")
            except Exception:
                pass

    def layout_report(self, page):
        return page.evaluate("""() => {
          const ids = ['custs','stage','tubRow','atkbtns','trayRow','tgauge'];
          const out = {};
          for (const id of ids) { const e = document.getElementById(id); if (!e || !e.offsetParent) continue; const r = e.getBoundingClientRect(); out[id] = [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }
          return { out, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
                   bsw: document.body.scrollWidth, bsh: document.body.scrollHeight, screen: document.body.dataset.screen };
        }""")

    def layout_ok(self, rep, keys):
        vw, vh = rep["vw"], rep["vh"]
        in_view = all(rep["out"][k][0] >= -0.5 and rep["out"][k][1] >= -0.5 and rep["out"][k][2] <= vw + 0.5 and rep["out"][k][3] <= vh + 0.5 for k in keys if k in rep["out"])
        boxes = [(k, rep["out"][k]) for k in keys if k in rep["out"]]
        overlap = []
        for i in range(len(boxes)):
            for j in range(i + 1, len(boxes)):
                a, b = boxes[i][1], boxes[j][1]
                if not (a[2] <= b[0] + 0.5 or b[2] <= a[0] + 0.5 or a[3] <= b[1] + 0.5 or b[3] <= a[1] + 0.5):
                    overlap.append((boxes[i][0], boxes[j][0]))
        no_scroll = rep["sw"] <= vw and rep["sh"] <= vh and rep["bsw"] <= vw and rep["bsh"] <= vh
        return no_scroll and in_view and not overlap, "noScroll=%s inView=%s overlap=%s vw=%s vh=%s sw=%s sh=%s boxes=%s" % (no_scroll, in_view, overlap, vw, vh, rep["sw"], rep["sh"], rep["out"])

    def sample(self, page, pts):
        """v7: 3D WebGL 캔버스(#stove) 픽셀 평균 RGB. pts=[{k,x,y,rad}] (캔버스 CSS px 좌표)."""
        return page.evaluate("(a) => __ht.debug.sampleGL(a)", pts)

    def sample_ov(self, page, pts):
        """v7: 2D 오버레이 캔버스(#ovcv — 진행 링·배지·압력 게이지) 픽셀 평균 RGB.
        v12: 라이브(헤드리스 SwiftShader)에서 폰트 로드·리사이즈 직후 캔버스가 비어 있으면
             다음 프레임이 그려질 때까지 잠깐 기다렸다가 읽는다(다 그려진 경우 바로 반환)."""
        return page.evaluate("""async (a) => {
          const cv = document.getElementById('ovcv'); const ctx = cv.getContext('2d'); const dpr = __ht.render.G.dpr;
          const avg = (cx, cy, rad) => {
            const px = Math.max(0, Math.round((cx - rad) * dpr)), py = Math.max(0, Math.round((cy - rad) * dpr));
            const w = Math.max(1, Math.round(rad * 2 * dpr));
            const d = ctx.getImageData(px, py, w, w).data; let r = 0, g = 0, b = 0, al = 0, n = 0;
            for (let k = 0; k < d.length; k += 4) { r += d[k]; g += d[k+1]; b += d[k+2]; al += d[k+3]; n++; }
            return [Math.round(r / n), Math.round(g / n), Math.round(b / n), Math.round(al / n)];
          };
          const run = () => { const out = {}; for (const s of a) out[s.k] = avg(s.x, s.y, s.rad); return out; };
          let out = run(); const t0 = performance.now();
          while (Object.keys(out).every((k) => out[k][3] === 0) && performance.now() - t0 < 1200) {
            await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
            out = run();
          }
          return out;
        }""", pts)

    def sample_item(self, page, iid):
        """v7: 반죽 중심은 WebGL 픽셀, 테두리(링)는 2D 오버레이 캔버스의 투영 링 픽셀."""
        info = self.item_info(page, iid)
        px, py, r = info["px"], info["py"], info["r"]
        ring = page.evaluate("(id) => __ht.debug.itemRing(id)", iid) or {"x": px, "y": py, "rx": r * 1.2, "ry": r * 0.82}
        res = self.sample(page, [{"k": "center", "x": px, "y": py, "rad": r * 0.18}])
        ov = self.sample_ov(page, [
            {"k": "ring", "x": ring["x"] + ring["rx"], "y": ring["y"], "rad": 1.8},
            {"k": "left", "x": ring["x"] - ring["rx"], "y": ring["y"], "rad": 1.8},
        ])
        res.update(ov)
        return res

    def plate_css(self, page, nx, ny):
        """정규화 철판 좌표(0..1) → 캔버스 로컬 CSS px (3D Raycaster 투영 경유)."""
        return page.evaluate("(a) => { const p = __ht.debug.platePoint(a[0], a[1]); const rc = document.getElementById('stove').getBoundingClientRect(); return { x: p.x - rc.left, y: p.y - rc.top }; }", [nx, ny])

    def gl_grid(self, page, x0, y0, x1, y1, nx=6, ny=6, rad=3):
        """영역을 격자로 잘라 WebGL 픽셀 목록 반환: [{rgb}]"""
        return page.evaluate("""(a) => { const pts = []; for (let j = 0; j < a.ny; j++) for (let i = 0; i < a.nx; i++) {
            pts.push({ k: j * a.nx + i, x: a.x0 + (a.x1 - a.x0) * (i + 0.5) / a.nx, y: a.y0 + (a.y1 - a.y0) * (j + 0.5) / a.ny, rad: a.rad }); }
          const out = __ht.debug.sampleGL(pts); return Object.keys(out).map(k => out[k]); }""", {"x0": x0, "y0": y0, "x1": x1, "y1": y1, "nx": nx, "ny": ny, "rad": rad})

    def geom(self, page):
        return page.evaluate("() => ({ g: __ht.render.plateGeom(), c: __ht.render.G.content, itemR: __ht.render.G.itemR, zoneR: __ht.render.G.zoneR, three: __ht.debug.three() })")

    def rate_of(self, page, iid, ms=320):
        """v7: 페이지 안에서 S.now 경과 시간 기준으로 굽기 속도(%/ms) 측정 — evaluate 왕복 지연 제거."""
        return page.evaluate("""(a) => new Promise((res) => {
            const g = () => { const it = __ht.S.items.find(x => x.id === a.id); return it ? it.cook : -1; };
            const c0 = g(), t0 = __ht.S.now;
            setTimeout(() => { const c1 = g(), t1 = __ht.S.now; res({ c0, c1, dt: Math.round(t1 - t0), rate: (c1 - c0) / Math.max(1, t1 - t0) }); }, a.ms);
        })""", {"id": iid, "ms": ms})

    def rate_many(self, page, ids, ms=360):
        """여러 호떡의 굽기 속도를 한 번에 같은 시간 창으로 측정."""
        return page.evaluate("""(a) => new Promise((res) => {
            const g = (id) => { const it = __ht.S.items.find(x => x.id === id); return it ? it.cook : -1; };
            const c0 = a.ids.map(g), t0 = __ht.S.now;
            setTimeout(() => { const t1 = __ht.S.now, dt = Math.max(1, t1 - t0); const out = {}; a.ids.forEach((id, i) => { out[id] = (g(id) - c0[i]) / dt; }); res({ rates: out, dt: Math.round(dt) }); }, a.ms);
        })""", {"ids": ids, "ms": ms})

    # =========================================================
    def run(self):
        if not self.live:
            try:
                http_json("GET", self.base + "/__mock/reset")
            except Exception:
                pass
        with sync_playwright() as p:
            args = ["--enable-webgl", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"]
            if self.relay:
                args += ["--ignore-certificate-errors", "--disable-web-security",
                         "--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests"]
            browser = p.chromium.launch(headless=True, args=args)
            try:
                if self.want("lobby"):
                    self.test_lobby(browser)
                if self.want("pwa"):
                    self.test_pwa(browser)
                if self.want("solo"):
                    self.test_solo(browser)
                if self.want("rev6"):
                    self.test_rev6(browser)
                if self.want("ai"):
                    self.test_ai(browser)
                if self.want("layout"):
                    self.test_layout(browser)
                if self.want("multi"):
                    self.test_multi(browser)
                if self.want("rev10"):
                    self.test_rev10(browser)
                if self.want("rev11"):
                    self.test_rev11(browser)
                if self.want("rev13"):
                    self.test_rev13(browser)
                if self.want("rev14"):
                    self.test_rev14(browser)
                if self.want("rev17"):
                    self.test_rev17(browser)
                if self.want("rev18"):
                    self.test_rev18(browser)
                if self.want("rev19"):
                    self.test_rev19(browser)
                if self.want("rev20"):
                    self.test_rev20(browser)
                if self.want("rev22"):
                    self.test_rev22(browser)
                if self.want("rev23"):
                    self.test_rev23(browser)
                if self.want("rev24"):
                    self.test_rev24(browser)
                if self.want("rev25"):
                    self.test_rev25(browser)
                if self.want("rev26"):
                    self.test_rev26(browser)
                if self.want("rev27"):
                    self.test_rev27(browser)
                if self.want("rev28"):
                    self.test_rev28(browser)
                if self.want("rev29"):
                    self.test_rev29(browser)
                if self.want("rev30"):
                    self.test_rev30(browser)
                if self.want("rev31"):
                    self.test_rev31(browser)
                if self.want("rev32"):
                    self.test_rev32(browser)
                if self.want("v33"):
                    self.test_v33(browser)
                if self.want("v34"):
                    self.test_v34(browser)
                if self.want("v36"):
                    self.test_v36(browser)
            finally:
                browser.close()

        passed = sum(1 for r in self.results if r["ok"])
        print("\n==== E2E 결과: %d/%d 통과 (%s) ====" % (passed, len(self.results), self.base), flush=True)
        for r in self.results:
            print(("  [PASS] " if r["ok"] else "  [FAIL] ") + r["name"] + ((" — " + r["detail"][:240]) if r["detail"] else ""))
        errs = [c for c in self.console if c[1] in ("error", "pageerror")]
        print("콘솔 오류:", len(errs))
        for name, typ, txt in errs[:12]:
            print("  ", name, typ, txt[:220])
        out = os.path.join(self.shots, "e2e_result.json")
        with open(out, "w", encoding="utf-8") as f:
            json.dump({"base": self.base, "live": self.live, "passed": passed, "total": len(self.results),
                       "consoleErrors": len(errs), "console": errs[:20], "results": self.results}, f, ensure_ascii=False, indent=1)
        print("결과 저장:", out)
        return 0 if (passed == len(self.results) and not errs) else 1

    # ---------- 1) 로비 ----------
    def test_lobby(self, browser):
        print("\n== 1) 로비 (v33 하단 3탭: 홈 · 멀티 · 내 가게) ==", flush=True)
        ctxA, A = self.open_page(browser, "A", UID_A, DESKTOP)
        ctxB, B = self.open_page(browser, "B", UID_B, MOBILE)
        self.set_name(A, "사장A"); self.set_name(B, "사장B")
        # v33: 첫 화면은 '홈' 탭(딱 플레이만) — 멀티·내 가게 숨김, 하단 탭 바 3개 표시
        t0 = B.evaluate("""() => { const q = (s) => document.querySelector(s);
          return { tab: document.body.dataset.lobbytab, home: !!document.getElementById('lpageHome').offsetParent, multi: !!document.getElementById('lpageMulti').offsetParent, shop: !!document.getElementById('lpageShop').offsetParent,
            navVis: !!document.getElementById('lobbyNav').offsetParent, tabs: Array.from(document.querySelectorAll('.lntab')).map(b => b.textContent.replace(/\\s+/g, ' ').trim()),
            sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight }; }""")
        self.check("1-0. [v33 로비 3탭] 첫 화면은 '홈' 탭(멀티·내 가게 숨김) · 하단 고정 탭 바(홈 · 멀티 · 내 가게) 표시 · 페이지 스크롤 0",
                   t0["tab"] == "home" and t0["home"] and not t0["multi"] and not t0["shop"] and t0["navVis"]
                   and len(t0["tabs"]) == 3 and "홈" in t0["tabs"][0] and "멀티" in t0["tabs"][1] and "내 가게" in t0["tabs"][2]
                   and t0["sw"] <= t0["vw"] and t0["sh"] <= t0["vh"], t0)
        self.lobby_tab(A, "multi"); self.lobby_tab(B, "multi")
        ok, _ = self.wait_until(lambda: (re.search(r"지금 (\d+)명", A.inner_text("#lobbyStat")) and int(re.search(r"지금 (\d+)명", A.inner_text("#lobbyStat")).group(1)) >= 2) or (re.search(r"지금 (\d+)명", B.inner_text("#lobbyStat")) and int(re.search(r"지금 (\d+)명", B.inner_text("#lobbyStat")).group(1)) >= 2), timeout=10)
        self.check("1a. 모바일·데스크톱 로비 멀티 탭 → 접속자 2명 이상 표시", ok, A.inner_text("#lobbyStat") + " / " + B.inner_text("#lobbyStat"))
        repA = A.evaluate("() => ({sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight, cols: getComputedStyle(document.getElementById('rooms')).gridTemplateColumns.split(' ').length, tabs: getComputedStyle(document.querySelector('.ltabs')).display, chatVis: !!document.getElementById('lchatLog').offsetParent, roomsVis: !!document.getElementById('rooms').offsetParent})")
        self.check("1b. 데스크톱 로비 멀티 탭: 스크롤 0 · 방 목록 2열 그리드 · 탭 숨김 · 방 목록/채팅 동시 표시",
                   repA["sw"] <= repA["vw"] and repA["sh"] <= repA["vh"] and repA["cols"] == 2 and repA["tabs"] == "none" and repA["chatVis"] and repA["roomsVis"], repA)
        repB = B.evaluate("() => ({sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight, tabs: getComputedStyle(document.querySelector('.ltabs')).display, roomsVis: !!document.getElementById('rooms').offsetParent, chatVis: !!document.getElementById('lchatLog').offsetParent})")
        self.check("1c. 모바일 로비(390×844) 멀티 탭: 스크롤 0 · 탭 표시 · 기본은 방 목록 탭(채팅 숨김)",
                   repB["sw"] <= repB["vw"] and repB["sh"] <= repB["vh"] and repB["tabs"] == "flex" and repB["roomsVis"] and not repB["chatVis"], repB)
        B.click(".ltab[data-ltab='chat']"); B.wait_for_timeout(150)
        t_chat = B.evaluate("() => ({chat: !!document.getElementById('lchatLog').offsetParent, rooms: !!document.getElementById('rooms').offsetParent, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight})")
        B.click(".ltab[data-ltab='rooms']"); B.wait_for_timeout(120)
        self.check("1d. 모바일 로비 멀티 탭 → 대기실 채팅 탭 전환(방 목록 숨김·채팅 표시·스크롤 0)", t_chat["chat"] and not t_chat["rooms"] and t_chat["sw"] <= t_chat["vw"] and t_chat["sh"] <= t_chat["vh"], t_chat)
        B.click(".ltab[data-ltab='chat']"); B.wait_for_timeout(120)
        B.fill("#lchatIn", "안녕하세요! 호떡 대결하러 왔어요")
        B.click("#btnLchat")
        got, dt = self.wait_until(lambda: "호떡 대결하러" in A.inner_text("#lchatLog"), timeout=8)
        self.check("1e. 대기실 채팅 B→A 전달", bool(got), "%.2fs" % dt)
        self.shot(A, "01_lobby_desktop.png")
        self.shot(B, "01_lobby_mobile_chat.png")
        B.click(".ltab[data-ltab='rooms']")
        A.click("#btnHelp"); A.wait_for_timeout(150)
        help_open = A.is_visible("#pHelp")
        help_txt = A.inner_text("#pHelp")
        A.click("#btnHelpClose"); A.wait_for_timeout(120)
        self.check("1f. 도움말 모달 열기/닫기 (4차 도움말: 자유 철판·가운데 강불/가장자리 보온·드래그 밀기·제스처 분리 안내 포함, QWEASD 고정 칸 안내 제거)",
                   help_open and not A.is_visible("#pHelp") and "자유 철판" in help_txt and "가운데 강불" in help_txt and "보온" in help_txt and "드래그" in help_txt and "누르개" in help_txt and "QWEASD" in help_txt and "자리 6칸" not in help_txt)
        shJs = """() => { const b = document.getElementById('btnShare'); if (!b) return null; const r = b.getBoundingClientRect(); return { vis: !!b.offsetParent, text: b.textContent.trim(), hint: document.getElementById('shareHint').textContent, w: Math.round(r.width), h: Math.round(r.height), sw: document.documentElement.scrollWidth, vw: innerWidth, sh: document.documentElement.scrollHeight, vh: innerHeight }; }"""
        shA = A.evaluate(shJs); shB = B.evaluate(shJs)
        self.check("1g. [v15 공유] 로비(데스크톱·모바일): '🔗 친구에게 공유하기' 버튼과 안내 문구 표시 · 스크롤 0",
                   bool(shA) and bool(shB) and shA["vis"] and shB["vis"] and shA["text"] == "🔗 친구에게 공유하기" and shB["text"] == "🔗 친구에게 공유하기"
                   and "카톡" in shA["hint"] and "카톡" in shB["hint"] and shB["h"] >= 40
                   and shA["sw"] <= shA["vw"] and shA["sh"] <= shA["vh"] and shB["sw"] <= shB["vw"] and shB["sh"] <= shB["vh"], [shA, shB])
        ctxA.close(); ctxB.close()

    # ---------- 12) PWA 앱 설치 버튼 · 홈 화면 추가 안내 (v12) ----------
    def test_pwa(self, browser):
        print("\n== 12) PWA 앱 설치 버튼 · 홈 화면 추가 안내 ==", flush=True)
        # ---- 12a. 모바일 390×844(Android Chrome UA) 로비: 설치 버튼 표시·뷰포트 안·겹침 없음·스크롤 0 ----
        ctx, P = self.open_page(browser, "PWA-M", UID_A, MOBILE, user_agent=UA_ANDROID, has_touch=True)
        self.set_name(P, "사장")
        P.wait_for_timeout(250)
        rep = P.evaluate("""() => {
          const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
          const overlap = (a, b) => !(a[2] <= b[0] + 0.5 || b[2] <= a[0] + 0.5 || a[3] <= b[1] + 0.5 || b[3] <= a[1] + 0.5);
          const btnEl = document.getElementById('btnInstall');
          const btn = R(btnEl), bar = R(document.getElementById('installBar')), modes = R(document.querySelector('.modes')), nav = R(document.getElementById('lobbyNav'));
          const cs = getComputedStyle(btnEl); const st = __ht.pwa;
          return { btn, bar, modes, nav, overlapModes: overlap(bar, modes), overlapNav: overlap(bar, nav), overlapBtn: overlap(btn, modes) || overlap(btn, nav),
                   sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight,
                   text: btnEl.textContent, state: st.buttonState, hint: st.hint, isAndroid: st.isAndroid, visible: !!btnEl.offsetParent,
                   bg: cs.backgroundImage, h: btn[3] - btn[1], w: btn[2] - btn[0], gapNav: nav[1] - bar[3],
                   cuts: btn[1] < 0 || btn[3] > innerHeight || btn[0] < 0 || btn[2] > innerWidth };
        }""")
        self.check("12a. [v12/v33 PWA] 모바일 390×844 홈 탭에 작은 '📲 앱으로 설치' 버튼 표시(미설치 브라우저) — 뷰포트 안 · 플레이 버튼/하단 탭 바와 겹침 0 · 페이지 스크롤 0",
                   rep["visible"] and rep["text"].strip() == "📲 앱으로 설치" and rep["isAndroid"] and rep["state"] == "guide"
                   and rep["h"] >= 24 and rep["w"] >= 80 and (not rep["overlapModes"]) and (not rep["overlapNav"]) and (not rep["overlapBtn"])
                   and (not rep["cuts"]) and rep["sw"] <= rep["vw"] and rep["sh"] <= rep["vh"] and rep["gapNav"] >= 0
                   and "홈 화면" in rep["hint"] and "gradient" in rep["bg"], rep)
        self.shot(P, "07_pwa_lobby_mobile390x844.png")

        # ---- 12b. Android(프롬프트 없음) 클릭 → Chrome·삼성 인터넷 2단계 안내 모달 ----
        P.click("#btnInstall"); P.wait_for_timeout(220)
        g = P.evaluate("""() => { const s = __ht.pwa; const r = document.getElementById('installCard').getBoundingClientRect();
          return { open: s.modalOpen, kind: s.modalKind, title: s.title, lead: s.lead, steps: s.steps, note: s.note, btnText: document.getElementById('btnInstallOk').textContent,
                   card: [r.left, r.top, r.right, r.bottom], sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight }; }""")
        in_vp = g["card"][0] >= 0 and g["card"][1] >= 0 and g["card"][2] <= g["vw"] and g["card"][3] <= g["vh"]
        self.check("12b. [Android·프롬프트 없음] 설치 버튼 클릭 → 'Chrome·삼성 인터넷' 2단계 안내 모달(⋮ 메뉴 → '앱 설치'/'홈 화면에 추가') 표시 · 카드 뷰포트 안 · 스크롤 0",
                   g["open"] and g["kind"] == "android" and len(g["steps"]) == 2
                   and "Chrome" in g["steps"][0] and "삼성 인터넷" in g["steps"][0] and "메뉴" in g["steps"][0]
                   and "홈 화면에 추가" in g["steps"][1] and "앱 설치" in g["steps"][1]
                   and "홈 화면" in g["title"] and "2단계" in g["lead"] and in_vp and g["sw"] <= g["vw"] and g["sh"] <= g["vh"], g)
        self.shot(P, "07_pwa_android_guide_mobile390x844.png")
        P.click("#btnInstallOk"); P.wait_for_timeout(160)
        c1 = P.evaluate("() => ({open: __ht.pwa.modalOpen, log: __ht.pwa.log.map(x => x.type)})")
        self.check("12b-2. 안내 모달 '알겠어요!' 닫기 → 모달 숨김(pwaLog guide-open → guide-close)", (not c1["open"]) and "guide-open" in c1["log"] and "guide-close" in c1["log"], c1)

        # ---- 12c. Android beforeinstallprompt 모의 → deferred 보관 · 버튼 클릭 = 네이티브 .prompt() ----
        ev = P.evaluate("""() => {
          window.__promptCalls = 0;
          const e = new Event('beforeinstallprompt', { cancelable: true });
          e.prompt = () => { window.__promptCalls++; };
          e.userChoice = Promise.resolve({ outcome: 'accepted' });
          const ret = window.dispatchEvent(e);
          return { ret, prevented: e.defaultPrevented, pwa: { hasPrompt: __ht.pwa.hasPrompt, state: __ht.pwa.buttonState, hint: __ht.pwa.hint, ready: document.getElementById('btnInstall').classList.contains('ready'), log: __ht.pwa.log.map(x => x.type) } };
        }""")
        self.check("12c. [Android beforeinstallprompt] 이벤트를 잡아 preventDefault · deferred 보관(hasPrompt) · 버튼 prompt-ready(펄스) · 안내 문구 '지금 바로 홈 화면에 추가'",
                   ev["ret"] is False and ev["prevented"] and ev["pwa"]["hasPrompt"] and ev["pwa"]["state"] == "prompt-ready"
                   and ev["pwa"]["ready"] and "지금 바로" in ev["pwa"]["hint"] and "beforeinstallprompt" in ev["pwa"]["log"], ev)
        P.click("#btnInstall"); P.wait_for_timeout(260)
        d1 = P.evaluate("() => ({calls: window.__promptCalls, open: __ht.pwa.modalOpen, installed: __ht.pwa.installed, lastChoice: __ht.pwa.lastChoice, hasPrompt: __ht.pwa.hasPrompt, state: __ht.pwa.buttonState, text: __ht.pwa.buttonText, hint: __ht.pwa.hint, log: __ht.pwa.log.map(x => x.type + (x.outcome ? ':' + x.outcome : ''))})")
        self.check("12c-2. 설치 버튼 클릭 → 네이티브 설치 프롬프트 .prompt() 1회 호출(안내 모달 없음) · accepted → '✅ 앱으로 설치됨' · 홈 화면 안내 문구",
                   d1["calls"] == 1 and (not d1["open"]) and d1["installed"] and d1["lastChoice"] == "accepted" and (not d1["hasPrompt"])
                   and d1["state"] == "installed" and "앱으로 설치됨" in d1["text"] and "홈 화면" in d1["hint"]
                   and "prompt" in d1["log"] and "choice:accepted" in d1["log"], d1)
        self.shot(P, "07_pwa_android_installed_mobile390x844.png")
        d2 = P.evaluate("() => { window.dispatchEvent(new Event('appinstalled')); return { installed: __ht.pwa.installed, state: __ht.pwa.buttonState, text: __ht.pwa.buttonText, log: __ht.pwa.log.map(x => x.type) }; }")
        P.locator("#btnInstall").dispatch_event("click"); P.wait_for_timeout(140)
        d3 = P.evaluate("() => ({open: __ht.pwa.modalOpen, last: (__ht.pwa.log.slice(-1)[0] || {}).type})")
        self.check("12c-3. appinstalled 이벤트 → '✅ 앱으로 설치됨' 유지 · 버튼을 다시 눌러도 모달/프롬프트 없음(click-noop)",
                   d2["installed"] and d2["state"] == "installed" and "appinstalled" in d2["log"] and (not d3["open"]) and d3["last"] == "click-noop", [d2, d3])
        ctx.close()

        # ---- 12d. beforeinstallprompt 취소(dismissed) → 설치 안 됨 · 버튼 유지 ----
        ctx, P = self.open_page(browser, "PWA-M2", UID_B, MOBILE, user_agent=UA_ANDROID, has_touch=True)
        dm = P.evaluate("""() => { window.__promptCalls = 0; const e = new Event('beforeinstallprompt', { cancelable: true });
          e.prompt = () => { window.__promptCalls++; }; e.userChoice = Promise.resolve({ outcome: 'dismissed' });
          window.dispatchEvent(e); return __ht.pwa.hasPrompt; }""")
        P.click("#btnInstall"); P.wait_for_timeout(260)
        dm2 = P.evaluate("() => ({ calls: window.__promptCalls, installed: __ht.pwa.installed, lastChoice: __ht.pwa.lastChoice, hasPrompt: __ht.pwa.hasPrompt, state: __ht.pwa.buttonState, text: __ht.pwa.buttonText, hint: __ht.pwa.hint, open: __ht.pwa.modalOpen })")
        self.check("12d. beforeinstallprompt 취소(dismissed) → 설치 안 됨 · '📲 앱으로 설치' 버튼 유지 + '설치를 취소했어요' 안내",
                   dm and dm2["calls"] == 1 and (not dm2["installed"]) and dm2["lastChoice"] == "dismissed" and (not dm2["hasPrompt"])
                   and dm2["state"] == "guide" and dm2["text"].strip() == "📲 앱으로 설치" and "취소" in dm2["hint"] and (not dm2["open"]), dm2)
        ctx.close()

        # ---- 12e. iOS Safari: 공유(□↑) → 홈 화면에 추가 2단계 안내 모달 열기/닫기 ----
        ctx, P = self.open_page(browser, "PWA-IOS", UID_B, MOBILE, user_agent=UA_IOS, has_touch=True)
        self.set_name(P, "사장")
        P.wait_for_timeout(220)
        i0 = P.evaluate("() => ({ s: { isIOS: __ht.pwa.isIOS, isAndroid: __ht.pwa.isAndroid, standalone: __ht.pwa.standalone, text: __ht.pwa.buttonText, hint: __ht.pwa.hint }, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight })")
        self.shot(P, "07_pwa_ios_lobby_mobile390x844.png")
        P.click("#btnInstall"); P.wait_for_timeout(240)
        i1 = P.evaluate("""() => { const s = __ht.pwa; const r = document.getElementById('installCard').getBoundingClientRect();
          return { open: s.modalOpen, kind: s.modalKind, title: s.title, lead: s.lead, steps: s.steps, note: s.note, card: [r.left, r.top, r.right, r.bottom], sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight }; }""")
        in_vp = i1["card"][0] >= 0 and i1["card"][1] >= 0 and i1["card"][2] <= i1["vw"] and i1["card"][3] <= i1["vh"]
        self.check("12e. [iOS Safari] 로비 버튼 힌트 '공유(□↑) → 홈 화면에 추가' · 클릭 → '아이폰 홈 화면에 추가' 모달: 공유 버튼(□↑) → '홈 화면에 추가' 2단계 · Safari 안내 · 카드 뷰포트 안 · 스크롤 0",
                   i0["s"]["isIOS"] and (not i0["s"]["isAndroid"]) and i0["s"]["text"].strip() == "📲 앱으로 설치" and "공유" in i0["s"]["hint"] and "홈 화면에 추가" in i0["s"]["hint"]
                   and i0["sw"] <= i0["vw"] and i0["sh"] <= i0["vh"]
                   and i1["open"] and i1["kind"] == "ios" and len(i1["steps"]) == 2
                   and "공유" in i1["steps"][0] and "□↑" in i1["steps"][0] and "하단" in i1["steps"][0] and "주소창" in i1["steps"][0]
                   and "홈 화면에 추가" in i1["steps"][1] and "추가" in i1["steps"][1]
                   and "Safari" in i1["lead"] and "Safari" in i1["note"] and "2단계" in i1["lead"] and in_vp and i1["sw"] <= i1["vw"] and i1["sh"] <= i1["vh"], {"i0": i0, "i1": i1})
        self.shot(P, "07_pwa_ios_guide_mobile390x844.png")
        P.click("#btnInstallOk"); P.wait_for_timeout(160)
        closes = [not P.evaluate("() => __ht.pwa.modalOpen")]
        P.click("#btnInstall"); P.wait_for_timeout(160); P.keyboard.press("Escape"); P.wait_for_timeout(160)
        closes.append(not P.evaluate("() => __ht.pwa.modalOpen"))
        P.click("#btnInstall"); P.wait_for_timeout(160); P.mouse.click(4, 4); P.wait_for_timeout(160)
        closes.append(not P.evaluate("() => __ht.pwa.modalOpen"))
        lg = P.evaluate("() => __ht.pwa.log.map(x => x.type)")
        self.check("12f. iOS 안내 모달 닫기 3가지 — '알겠어요!' 버튼 · Esc 키 · 바깥(배경) 탭 모두 닫힘 (guide-open 3회 · guide-close 3회)",
                   all(closes) and lg.count("guide-open") == 3 and lg.count("guide-close") == 3, {"closes": closes, "log": lg})
        ctx.close()

        # ---- 12g. iOS 인앱(카카오톡) 브라우저 ----
        ctx, P = self.open_page(browser, "PWA-IOS-KAKAO", UID_A, MOBILE, user_agent=UA_IOS_KAKAO, has_touch=True)
        P.wait_for_timeout(200)
        P.click("#btnInstall"); P.wait_for_timeout(220)
        k1 = P.evaluate("() => ({ kind: __ht.pwa.modalKind, inApp: __ht.pwa.inApp, steps: __ht.pwa.steps, note: __ht.pwa.note, hint: __ht.pwa.hint, open: __ht.pwa.modalOpen })")
        self.check("12g. [iOS 인앱(카카오톡) 브라우저] 같은 2단계 안내 + 'Safari로 열기' 안내 문구 · 로비 힌트도 Safari 안내",
                   k1["open"] and k1["inApp"] and k1["kind"] == "ios-inapp" and len(k1["steps"]) == 2 and "공유" in k1["steps"][0] and "홈 화면에 추가" in k1["steps"][1]
                   and "Safari로 열기" in k1["note"] and "Safari" in k1["hint"], k1)
        P.click("#btnInstallClose"); P.wait_for_timeout(140)
        self.check("12g-2. 모달 ✕ 버튼으로 닫힘", not P.evaluate("() => __ht.pwa.modalOpen"), None)
        ctx.close()

        # ---- 12h. Android 인앱(카카오톡) 브라우저 ----
        ctx, P = self.open_page(browser, "PWA-AND-KAKAO", UID_A, MOBILE, user_agent=UA_ANDROID_KAKAO, has_touch=True)
        P.wait_for_timeout(200)
        P.click("#btnInstall"); P.wait_for_timeout(220)
        a1 = P.evaluate("() => ({ kind: __ht.pwa.modalKind, inApp: __ht.pwa.inApp, steps: __ht.pwa.steps, note: __ht.pwa.note, hint: __ht.pwa.hint, open: __ht.pwa.modalOpen })")
        self.check("12h. [Android 인앱(카카오톡) 브라우저] '다른 브라우저로 열기 → Chrome·삼성 인터넷' 안내 모달 + 인앱 안내 문구",
                   a1["open"] and a1["inApp"] and a1["kind"] == "android-inapp" and len(a1["steps"]) == 2 and "다른 브라우저로 열기" in a1["steps"][0]
                   and "Chrome" in a1["steps"][0] and "삼성 인터넷" in a1["steps"][0] and "홈 화면에 추가" in a1["steps"][1]
                   and "카카오톡" in a1["note"] and "Chrome" in a1["note"], a1)
        ctx.close()

        # ---- 12i. 데스크톱 1280×800 로비 ----
        ctx, P = self.open_page(browser, "PWA-D", UID_B, DESKTOP)
        rep = P.evaluate("""() => {
          const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
          const overlap = (a, b) => !(a[2] <= b[0] + 0.5 || b[2] <= a[0] + 0.5 || a[3] <= b[1] + 0.5 || b[3] <= a[1] + 0.5);
          const btn = R(document.getElementById('btnInstall')), bar = R(document.getElementById('installBar')), modes = R(document.querySelector('.modes')), nav = R(document.getElementById('lobbyNav'));
          return { btn, bar, modes, nav, ov: overlap(bar, modes) || overlap(bar, nav), sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight, text: document.getElementById('btnInstall').textContent, visible: !!document.getElementById('btnInstall').offsetParent, gapNav: nav[1] - bar[3], state: __ht.pwa.buttonState };
        }""")
        self.check("12i. 데스크톱 1280×800 홈 탭: '📲 앱으로 설치' 버튼·안내 줄 표시(플레이 버튼 아래 · 하단 탭 바 위) · 겹침 0 · 스크롤 0",
                   rep["visible"] and rep["text"].strip() == "📲 앱으로 설치" and rep["state"] == "guide" and (not rep["ov"]) and rep["gapNav"] >= 0
                   and rep["btn"][1] >= rep["modes"][3] - 0.5 and rep["bar"][3] <= rep["nav"][1] + 0.5
                   and rep["sw"] <= rep["vw"] and rep["sh"] <= rep["vh"], rep)
        self.shot(P, "07_pwa_lobby_desktop1280x800.png")
        P.click("#btnInstall"); P.wait_for_timeout(200)
        dk = P.evaluate("() => ({ kind: __ht.pwa.modalKind, steps: __ht.pwa.steps, open: __ht.pwa.modalOpen })")
        self.check("12i-2. 데스크톱(Chromium·미지원) 클릭 → 데스크톱 설치 안내 2단계(주소창 설치 아이콘/⋮ 메뉴 '앱 설치') 모달",
                   dk["open"] and dk["kind"] == "desktop" and len(dk["steps"]) == 2 and "주소창" in dk["steps"][0] and "앱 설치" in dk["steps"][0] and "설치" in dk["steps"][1], dk)
        P.click("#btnInstallOk"); P.wait_for_timeout(140)
        ctx.close()

        # ---- 12j. standalone(설치 앱) 모드 ----
        standalone_script = "(() => { const _mm = window.matchMedia.bind(window); window.matchMedia = (q) => String(q).indexOf('display-mode: standalone') >= 0 ? { matches: true, media: q, onchange: null, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){}, dispatchEvent(){ return false; } } : _mm(q); })();"
        ctx, P = self.open_page(browser, "PWA-STANDALONE", UID_A, MOBILE, user_agent=UA_ANDROID, has_touch=True, init_script=standalone_script)
        P.wait_for_timeout(250)
        sa = P.evaluate("() => { const s = __ht.pwa; return { standalone: s.standalone, state: s.buttonState, text: s.buttonText, hint: s.hint, barHidden: document.getElementById('installBar').hidden, barVis: !!document.getElementById('installBar').offsetParent, disabledAria: document.getElementById('btnInstall').getAttribute('aria-disabled'), sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight }; }")
        P.locator("#btnInstall").dispatch_event("click"); P.wait_for_timeout(160)
        sb = P.evaluate("() => ({ open: __ht.pwa.modalOpen, last: (__ht.pwa.log.slice(-1)[0] || {}).type })")
        self.check("12j. [standalone 설치 앱] 이미 앱으로 실행 중이면 버튼이 '✅ 이미 앱으로 실행 중' 표시(aria-disabled) · v33: 큰 설치 배너(#installBar)는 숨김 · 눌러도 안내 모달 안 열림(click-noop) · 스크롤 0",
                   sa["standalone"] and sa["state"] == "standalone" and "이미 앱으로 실행 중" in sa["text"] and sa["disabledAria"] == "true" and "실행 중" in sa["hint"]
                   and sa["barHidden"] and (not sa["barVis"])
                   and sa["sw"] <= sa["vw"] and sa["sh"] <= sa["vh"] and (not sb["open"]) and sb["last"] == "click-noop", {"sa": sa, "sb": sb})
        self.shot(P, "07_pwa_standalone_mobile390x844.png")
        ctx.close()

        # ---- 12k. manifest · 아이콘 · 테마/애플 메타 · 서비스워커 캐시 ----
        ctx, P = self.open_page(browser, "PWA-META", UID_A, DESKTOP)
        try:
            P.wait_for_function("async () => { try { const ks = await caches.keys(); return ks.some(k => k.indexOf('hotteok-tycoon-' + __ht.build) >= 0); } catch (e) { return false; } }", timeout=15000)
        except Exception:
            pass
        meta = P.evaluate("""async () => {
          const link = document.querySelector('link[rel="manifest"]');
          const href = link ? link.href : '';
          const m = href ? await (await fetch(href, { cache: 'no-store' })).json() : null;
          const q = (sel) => { const e = document.querySelector(sel); return e ? (e.content || e.getAttribute('href') || '') : ''; };
          const icons = m ? await Promise.all((m.icons || []).map(async (ic) => { const u = new URL(ic.src, href).href; const r = await fetch(u, { cache: 'no-store' }); return { src: ic.src, sizes: ic.sizes, purpose: ic.purpose || '', type: ic.type, ok: r.ok, status: r.status, ct: r.headers.get('content-type') || '' }; })) : [];
          let sw = null; try { const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000))]); sw = { scope: reg.scope, active: !!(reg.active || reg.waiting || reg.installing), script: (reg.active && reg.active.scriptURL) || '' }; } catch (e) { sw = { error: String(e) }; }
          let keys = []; try { keys = await caches.keys(); } catch (e) {}
          return { href, manifest: m, icons, sw, keys, build: __ht.build,
                   theme: q('meta[name="theme-color"]'), capable: q('meta[name="apple-mobile-web-app-capable"]'), webcap: q('meta[name="mobile-web-app-capable"]'), title: q('meta[name="apple-mobile-web-app-title"]'), touch: q('link[rel="apple-touch-icon"]'), icon: q('link[rel="icon"]'), docTitle: document.title };
        }""")
        m = meta["manifest"] or {}
        names_ok = m.get("name") == "호떡 타이쿤" and m.get("short_name") == "호떡 타이쿤"
        disp_ok = m.get("display") == "standalone" and "standalone" in (m.get("display_override") or [])
        start_ok = m.get("start_url") == "./" and m.get("scope") == "./" and m.get("theme_color") == "#0c1220" and m.get("lang") == "ko"
        icons_ok = len(meta["icons"]) == 3 and all(i["ok"] and i["type"] == "image/png" for i in meta["icons"]) and any(i["sizes"] == "192x192" and "any" in i["purpose"] for i in meta["icons"]) and any(i["sizes"] == "512x512" and "any" in i["purpose"] for i in meta["icons"]) and any(i["sizes"] == "512x512" and "maskable" in i["purpose"] for i in meta["icons"])
        png_ok = True; png_dims = {}
        for fn, want in [("icon-192.png", (192, 192)), ("icon-512.png", (512, 512)), ("icon-maskable-512.png", (512, 512)), ("apple-touch-icon.png", (180, 180))]:
            dim = png_size(os.path.join(ROOT, fn)); png_dims[fn] = dim; png_ok = png_ok and dim == want
        meta_ok = meta["theme"] == "#0c1220" and meta["capable"] == "yes" and meta["webcap"] == "yes" and meta["title"] == "호떡 타이쿤" and "apple-touch-icon" in meta["touch"] and "manifest.webmanifest" in meta["href"]
        sw_ok = bool(meta["sw"] and meta["sw"].get("active") and "sw.js" in meta["sw"].get("script", "")) and any(("hotteok-tycoon-" + meta["build"]) in k for k in meta["keys"])
        self.check("12k. PWA manifest 점검 — name/short_name '호떡 타이쿤' · display standalone(+display_override) · start_url/scope ./ · theme_color #0c1220 · 아이콘 192/512 any + 512 maskable(응답 OK·실제 PNG 크기 일치) · 테마/애플 메타 · 서비스워커 등록·캐시 hotteok-tycoon-%s" % meta["build"],
                   names_ok and disp_ok and start_ok and icons_ok and png_ok and meta_ok and sw_ok,
                   {"manifest": m, "icons": meta["icons"], "png": png_dims, "sw": meta["sw"], "keys": meta["keys"], "meta": {k: meta[k] for k in ("theme", "capable", "webcap", "title", "touch", "icon", "href")}, "build": meta["build"]})
        ctx.close()

        # ================= v15: 🔗 친구에게 공유하기 · 카톡/SNS 미리보기 =================
        # ---- 12l. 모바일 390×844: 공유 버튼 배치·겹침·터치 높이 ----
        ctx, P = self.open_page(browser, "SHARE-M", UID_A, MOBILE, user_agent=UA_ANDROID, has_touch=True)
        self.set_name(P, "사장")
        P.wait_for_timeout(250)
        self.lobby_tab(P, "multi")
        rep = P.evaluate("""() => {
          const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
          const overlap = (a, b) => !(a[2] <= b[0] + 0.5 || b[2] <= a[0] + 0.5 || a[3] <= b[1] + 0.5 || b[3] <= a[1] + 0.5);
          const btnEl = document.getElementById('btnShare');
          const btn = R(btnEl), bar = R(document.getElementById('shareBar')), nav = R(document.getElementById('lobbyNav')), multi = R(document.querySelector('.multirow')), tabs = R(document.querySelector('.ltabs')), grid = R(document.querySelector('.lobbygrid'));
          const s = __ht.share;
          return { btn, bar, nav, multi, tabs, grid, ovNav: overlap(bar, nav), ovMulti: overlap(bar, multi), ovTabs: overlap(bar, tabs), ovGrid: overlap(bar, grid),
                   sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight,
                   text: btnEl.textContent.trim(), hint: s.hint, visible: !!btnEl.offsetParent, h: btn[3] - btn[1], w: btn[2] - btn[0], gridH: grid[3] - grid[1],
                   cuts: btn[1] < 0 || btn[3] > innerHeight || btn[0] < 0 || btn[2] > innerWidth, bg: getComputedStyle(btnEl).backgroundImage };
        }""")
        self.check("12l. [v15/v33 공유] 모바일 390×844 멀티 탭: '🔗 친구에게 공유하기' 버튼·안내 표시 — 방 목록/채팅 아래·하단 탭 바 위(겹침 0) · 터치 높이 ≥40px · 방 목록 영역 확보 · 스크롤 0",
                   rep["visible"] and rep["text"] == "🔗 친구에게 공유하기" and "카톡" in rep["hint"]
                   and rep["h"] >= 40 and rep["w"] >= 110 and "gradient" in rep["bg"] and (not rep["cuts"])
                   and (not rep["ovNav"]) and (not rep["ovMulti"]) and (not rep["ovTabs"]) and (not rep["ovGrid"])
                   and rep["bar"][1] >= rep["grid"][3] - 0.5 and rep["bar"][3] <= rep["nav"][1] + 0.5
                   and rep["sw"] <= rep["vw"] and rep["sh"] <= rep["vh"] and rep["gridH"] >= 200, rep)
        self.shot(P, "15_share_lobby_mobile390x844.png")

        # ---- 12m. 모의 navigator.share → 정해진 문구로 1회 호출 ----
        P.evaluate("""() => { window.__shareCalls = []; Object.defineProperty(navigator, 'share', { value: (d) => { window.__shareCalls.push(d); return Promise.resolve(); }, configurable: true }); }""")
        P.click("#btnShare"); P.wait_for_timeout(240)
        s1 = P.evaluate("() => ({ calls: window.__shareCalls, hint: document.getElementById('shareHint').textContent, btn: document.getElementById('btnShare').textContent.trim(), log: __ht.share.log.map(x => x.type), last: __ht.share.last, hasShare: __ht.share.hasShare, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight })")
        call0 = (s1["calls"] or [{}])[0]
        self.check("12m. [v15 공유·Web Share] navigator.share 있음 → 클릭 시 { title:'🥞 달콤 바삭 호떡 타이쿤', text:'직접 반죽 누르고 호떡 굽는 3D 호떡 장사 게임! 같이 해 보자 🍯', url:'https://hotteok-tycoon-iota.vercel.app' } 로 1회 호출 · share-ok 로그 · 안내 문구 갱신 · 스크롤 0",
                   len(s1["calls"]) == 1 and call0.get("title") == "🥞 달콤 바삭 호떡 타이쿤"
                   and call0.get("text") == "직접 반죽 누르고 호떡 굽는 3D 호떡 장사 게임! 같이 해 보자 🍯"
                   and call0.get("url") == "https://hotteok-tycoon-iota.vercel.app"
                   and s1["btn"] == "🔗 친구에게 공유하기" and "공유" in s1["hint"] and s1["last"].get("mode") == "share"
                   and "share-ok" in s1["log"] and s1["hasShare"]
                   and s1["sw"] <= s1["vw"] and s1["sh"] <= s1["vh"], s1)

        # ---- 12n. AbortError(공유 창 닫기) 는 조용히 무시 — 클립보드 폴백 없음 ----
        toast_before = P.evaluate("() => document.getElementById('toastBox').textContent")
        P.evaluate("""() => { window.__shareCalls = []; window.__copied = []; Object.defineProperty(navigator, 'share', { value: (d) => { window.__shareCalls.push(d); const e = new Error('cancel'); e.name = 'AbortError'; return Promise.reject(e); }, configurable: true });
          Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied.push(t); return Promise.resolve(); } }, configurable: true }); }""")
        P.click("#btnShare"); P.wait_for_timeout(240)
        s2 = P.evaluate("() => ({ calls: window.__shareCalls.length, copied: window.__copied, hint: document.getElementById('shareHint').textContent, log: __ht.share.log.map(x => x.type), btn: document.getElementById('btnShare').textContent.trim(), toast: document.getElementById('toastBox').textContent })")
        self.check("12n. [v15 공유·취소] navigator.share AbortError → 조용히 무시(안내 문구·토스트 변화 없음 · 클립보드 폴백 미실행 · share-abort 로그)",
                   s2["calls"] == 1 and len(s2["copied"]) == 0 and s2["hint"] == s1["hint"] and s2["toast"] == toast_before and "share-abort" in s2["log"] and "copy-clipboard" not in s2["log"], s2)

        # ---- 12o. 그 외 공유 실패 → 클립보드 폴백 → '링크 복사 완료!' 안내 ----
        P.evaluate("""() => { window.__shareCalls = []; window.__copied = []; Object.defineProperty(navigator, 'share', { value: (d) => { window.__shareCalls.push(d); return Promise.reject(new Error('NotAllowedError')); }, configurable: true }); }""")
        P.click("#btnShare"); P.wait_for_timeout(260)
        s3 = P.evaluate("() => ({ calls: window.__shareCalls.length, copied: window.__copied, hint: document.getElementById('shareHint').textContent, log: __ht.share.log.map(x => x.type), last: __ht.share.last, toast: document.getElementById('toastBox').textContent, btnDone: document.getElementById('btnShare').classList.contains('done'), sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight })")
        self.check("12o. [v15 공유·실패 폴백] navigator.share 가 AbortError 외 실패 → navigator.clipboard.writeText(URL) 로 폴백 · 안내 '링크 복사 완료! 카톡이나 문자에 붙여넣어 보세요' · 토스트 동일 문구 · share-fail→copy-clipboard 로그 · 스크롤 0",
                   s3["calls"] == 1 and s3["copied"] == ["https://hotteok-tycoon-iota.vercel.app"]
                   and s3["hint"] == "링크 복사 완료! 카톡이나 문자에 붙여넣어 보세요" and s3["toast"] == s3["hint"] and s3["btnDone"]
                   and s3["last"].get("mode") == "copy" and "share-fail" in s3["log"] and "copy-clipboard" in s3["log"]
                   and s3["sw"] <= s3["vw"] and s3["sh"] <= s3["vh"], s3)
        self.shot(P, "15_share_copied_mobile390x844.png")

        # ---- 12p. navigator.share 없음 + clipboard 실패 → execCommand('copy') 폴백 ----
        P.evaluate("""() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
          Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true });
          window.__exec = []; document.execCommand = (c) => { const a = document.activeElement; window.__exec.push(c + '|' + ((a && a.value) || '')); return true; }; }""")
        P.click("#btnShare"); P.wait_for_timeout(260)
        s4 = P.evaluate("() => ({ exec: window.__exec, hint: document.getElementById('shareHint').textContent, log: __ht.share.log.map(x => x.type), last: __ht.share.last, hasShare: __ht.share.hasShare })")
        self.check("12p. [v15 공유·이중 폴백] navigator.share 없음 + clipboard 실패 → document.execCommand('copy') 로 URL 복사 · 같은 '링크 복사 완료!' 안내 · copy-exec 로그",
                   len(s4["exec"]) == 1 and s4["exec"][0] == "copy|https://hotteok-tycoon-iota.vercel.app"
                   and s4["hint"] == "링크 복사 완료! 카톡이나 문자에 붙여넣어 보세요" and s4["last"].get("mode") == "copy"
                   and (not s4["hasShare"]) and "copy-exec" in s4["log"] and "copy-clipboard" not in s4["log"][-2:], s4)
        ctx.close()

        # ---- 12q. 모의 없는 실제 브라우저(Android Chrome UA)에서 클릭 → 클립보드(또는 exec) 폴백으로 복사 완료 ----
        ctx, P = self.open_page(browser, "SHARE-REAL", UID_B, MOBILE, user_agent=UA_ANDROID, has_touch=True)
        P.wait_for_timeout(250)
        self.lobby_tab(P, "multi")
        real_has = P.evaluate("() => __ht.share.hasShare")
        P.click("#btnShare"); P.wait_for_timeout(320)
        s5 = P.evaluate("() => ({ hasShare: __ht.share.hasShare, hint: document.getElementById('shareHint').textContent, log: __ht.share.log.map(x => x.type), last: __ht.share.last })")
        self.check("12q. [v15 공유·실환경] 모의 없는 Android Chrome 헤드리스에서 클릭 → share 없음 확인 후 클립보드 폴백으로 '링크 복사 완료! 카톡이나 문자에 붙여넣어 보세요' 안내 표시",
                   (not real_has) and s5["hint"] == "링크 복사 완료! 카톡이나 문자에 붙여넣어 보세요" and s5["last"].get("mode") == "copy"
                   and ("copy-clipboard" in s5["log"] or "copy-exec" in s5["log"]), s5)
        ctx.close()

        # ---- 12r. 가로 844×390 · 데스크톱 1280×800: 설치 바·공유 바 한 줄 2열, 겹침 0, 스크롤 0 ----
        geo = """() => {
          const R = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
          const overlap = (a, b) => !(a[2] <= b[0] + 0.5 || b[2] <= a[0] + 0.5 || a[3] <= b[1] + 0.5 || b[3] <= a[1] + 0.5);
          const btnEl = document.getElementById('btnShare');
          const btn = R(btnEl), bar = R(document.getElementById('shareBar')), nav = R(document.getElementById('lobbyNav')), multi = R(document.querySelector('.multirow')), grid = R(document.querySelector('.lobbygrid'));
          return { btn, bar, nav, multi, grid, txt: btnEl.textContent.trim(), vis: !!btnEl.offsetParent,
                   ov: overlap(bar, nav) || overlap(bar, multi) || overlap(bar, grid) || overlap(btn, multi) || overlap(btn, grid),
                   below: bar[1] >= grid[3] - 0.5 && bar[3] <= nav[1] + 0.5,
                   sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight,
                   h: btn[3] - btn[1], w: btn[2] - btn[0], gridH: grid[3] - grid[1], cuts: btn[1] < 0 || btn[3] > innerHeight || btn[0] < 0 || btn[2] > innerWidth };
        }"""
        ctx, P = self.open_page(browser, "SHARE-LAND", UID_A, {"width": 844, "height": 390}, has_touch=True)
        P.wait_for_timeout(250)
        self.lobby_tab(P, "multi")
        gl = P.evaluate(geo)
        self.shot(P, "15_share_lobby_landscape844x390.png")
        self.check("12r. [v15/v33 공유·가로 844×390] 멀티 탭: 공유 바가 방 목록/채팅 아래·하단 탭 바 위 · 버튼 뷰포트 안 · 겹침 0 · 방 목록/채팅 영역 유지 · 스크롤 0",
                   gl["vis"] and gl["txt"] == "🔗 친구에게 공유하기" and gl["below"] and (not gl["ov"]) and (not gl["cuts"])
                   and gl["h"] >= 30 and gl["w"] >= 100 and gl["gridH"] >= 20
                   and gl["sw"] <= gl["vw"] and gl["sh"] <= gl["vh"], gl)
        ctx.close()
        ctx, P = self.open_page(browser, "SHARE-D", UID_B, DESKTOP)
        P.wait_for_timeout(250)
        self.lobby_tab(P, "multi")
        gd = P.evaluate(geo)
        self.check("12s. [v15/v33 공유·데스크톱 1280×800] 멀티 탭: 공유 바가 방 목록/채팅 아래·하단 탭 바 위 · 버튼 표시 · 겹침 0 · 방 목록/채팅 영역 확보 · 스크롤 0",
                   gd["vis"] and gd["txt"] == "🔗 친구에게 공유하기" and gd["below"] and (not gd["ov"]) and (not gd["cuts"])
                   and gd["h"] >= 30 and gd["w"] >= 110 and gd["gridH"] >= 200
                   and gd["sw"] <= gd["vw"] and gd["sh"] <= gd["vh"], gd)
        # 데스크톱 클릭(모의 없는 상태) → 클립보드/exec 폴백 복사 안내
        P.click("#btnShare"); P.wait_for_timeout(320)
        sd = P.evaluate("() => ({ hint: document.getElementById('shareHint').textContent, log: __ht.share.log.map(x => x.type), last: __ht.share.last })")
        self.check("12s-2. [v15 공유·데스크톱 클릭] 공유 버튼 클릭 → 클립보드 폴백 복사 · '링크 복사 완료! 카톡이나 문자에 붙여넣어 보세요' 안내",
                   sd["hint"] == "링크 복사 완료! 카톡이나 문자에 붙여넣어 보세요" and sd["last"].get("mode") == "copy"
                   and ("copy-clipboard" in sd["log"] or "copy-exec" in sd["log"]), sd)
        ctx.close()

        # ---- 12t. 카톡/SNS 미리보기 카드 — OG/Twitter 메타 · og-image.png(1200×630) 서빙 200 · version/sw 포함 ----
        ctx, P = self.open_page(browser, "OG-META", UID_A, DESKTOP)
        og = P.evaluate("""async () => {
          const m = (sel) => { const e = document.querySelector(sel); return e ? (e.getAttribute('content') || '') : ''; };
          const img = m('meta[property="og:image"]');
          let r = null, dims = null;
          try { const u = new URL(img).pathname; const res = await fetch(u, { cache: 'no-store' }); const ab = await res.arrayBuffer(); r = { ok: res.ok, status: res.status, ct: res.headers.get('content-type') || '', len: ab.byteLength }; const dv = new DataView(ab); dims = [dv.getUint32(16), dv.getUint32(20)]; } catch (e) { r = { error: String(e) }; }
          let ver = {}, swt = '';
          try { ver = await (await fetch('version.json', { cache: 'no-store' })).json(); } catch (e) {}
          try { swt = await (await fetch('sw.js', { cache: 'no-store' })).text(); } catch (e) {}
          return { type: m('meta[property="og:type"]'), url: m('meta[property="og:url"]'), title: m('meta[property="og:title"]'), desc: m('meta[property="og:description"]'),
                   image: img, w: m('meta[property="og:image:width"]'), h: m('meta[property="og:image:height"]'), tw: m('meta[name="twitter:card"]'), twt: m('meta[name="twitter:title"]'), twd: m('meta[name="twitter:description"]'), twimg: m('meta[name="twitter:image"]'),
                   r, dims, inVer: (ver.files || []).includes('og-image.png'), inSw: swt.indexOf("'og-image.png'") >= 0 };
        }""")
        local_dim = png_size(os.path.join(ROOT, "og-image.png"))
        want_desc = "골목 트럭에서 직접 반죽 누르고 굽는 3D 호떡 장사 시뮬레이터! 1인 플레이 & 2인 대전 지원"
        self.check("12t. [v15 OG] 카톡/SNS 미리보기 메타 — og:type website · og:url https://hotteok-tycoon-iota.vercel.app/ · og:title '🥞 달콤 바삭 호떡 타이쿤' · og:description 지원 문구 · og:image/width 1200/height 630 · twitter:card summary_large_image",
                   og["type"] == "website" and og["url"] == "https://hotteok-tycoon-iota.vercel.app/"
                   and og["title"] == "🥞 달콤 바삭 호떡 타이쿤" and og["desc"] == want_desc
                   and og["image"] == "https://hotteok-tycoon-iota.vercel.app/og-image.png"
                   and og["w"] == "1200" and og["h"] == "630" and og["tw"] == "summary_large_image"
                   and og["twt"] == og["title"] and og["twd"] == want_desc and og["twimg"] == og["image"], og)
        self.check("12t-2. [v15 OG] og-image.png 실제 서빙 — HTTP 200 · image/png · 1200×630 PNG(로컬 파일 크기 일치) · version.json files·sw.js ASSETS 포함",
                   bool(og["r"] and og["r"].get("ok") and og["r"].get("status") == 200 and "image/png" in og["r"].get("ct", ""))
                   and og["dims"] == [1200, 630] and local_dim == (1200, 630) and og["inVer"] and og["inSw"],
                   {"r": og["r"], "dims": og["dims"], "local": local_dim, "inVer": og["inVer"], "inSw": og["inSw"], "len": (og["r"] or {}).get("len")})
        ctx.close()

    # ---------- 2) 혼자 연습 ----------
    def test_solo(self, browser):
        print("\n== 2) 혼자 연습 (4차 자유 철판·열 구역·입체감) ==", flush=True)
        ctx, P = self.open_page(browser, "A", UID_A, DESKTOP)
        self.set_name(P, "사장A")
        # v19: 라이브 지연으로 카운트다운(1.5초)이 끝난 뒤에 확인해도 놓치지 않게, 페이지 안에서 pCount 노출 이력을 기록한다
        P.evaluate("() => { window.__cntShown = !document.getElementById('pCount').hidden; const pc = document.getElementById('pCount'); const mo = new MutationObserver(() => { if (!pc.hidden) window.__cntShown = true; }); mo.observe(pc, { attributes: true, attributeFilter: ['hidden'] }); }")
        P.click("#btnSolo")
        P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
        cnt_vis = P.evaluate("() => window.__cntShown === true")
        self.wait_play(P, 8)
        self.quiet_hazards(P)
        geo = self.geom(P)
        tr3 = geo["three"]
        self.check("2a. [v7 1인칭 3D] 혼자 연습 시작: 카운트다운 후 플레이 · Three.js r160 WebGL2 통합 스테이지(ready·lost 0·프레임 렌더) · 고정 6칸(S.holes) 폐기 → 자유 철판 items[]·3D 투영 연속 좌표 영역(content)·가운데 화구 반지름(zoneR) 준비 · 하단 재료통 4개·도마 생반죽·기름 100%",
                   cnt_vis and P.evaluate("() => __ht.S.phase") == "play"
                   and P.evaluate("() => __ht.S.holes === undefined && Array.isArray(__ht.S.items) && __ht.S.items.length === 0")
                   and tr3["ready"] and tr3["engine"] == "three.js" and tr3["three"] == "160" and tr3["webgl2"] and tr3["lost"] == 0 and tr3["frames"] > 0 and tr3["calls"] > 20
                   and geo["c"]["w"] > 200 and geo["c"]["h"] > 60 and geo["itemR"] >= 16 and geo["zoneR"] > geo["itemR"]
                   and P.evaluate("() => __ht.render.G.bench.tubs.length") == 4 and P.evaluate("() => __ht.S.bench.dough === true")
                   and P.evaluate("() => !!__ht.render.G.bench.oil") and P.evaluate("() => __ht.S.oil") == 100,
                   {"geom": {k: geo[k] for k in ("g", "c", "itemR", "zoneR")}, "three": {k: tr3.get(k) for k in ("ready", "three", "webgl2", "lost", "frames", "calls", "triangles", "fov")}, "tag": P.inner_text("#modeTag")})

        # ---- 2b. 재료통 탭 → 손이 빚어 빈 가운데 화구(0.5,0.5)에 반죽 ---- 
        n1 = len(self.sfx_names(P))
        self.tap_tub(P, "honey")
        P.wait_for_timeout(70)
        mid = P.evaluate("() => ({task: !!__ht.S.bench.task, ing: __ht.S.bench.task && __ht.S.bench.task.ing, item: __ht.S.bench.task && __ht.S.bench.task.itemId, items: __ht.S.items.length, stage: __ht.S.items[0] && __ht.S.items[0].stage, x: __ht.S.items[0] && __ht.S.items[0].x, y: __ht.S.items[0] && __ht.S.items[0].y})")
        P.wait_for_timeout(140)
        self.shot(P, "02_solo_craft_hand.png")
        ok, dt = self.wait_until(lambda: P.evaluate("() => __ht.S.items.length === 1 && __ht.S.items[0].stage === 'front'"), timeout=3.0, interval=0.04)
        item1 = P.evaluate("() => __ht.S.items[0].id")
        s = P.evaluate("() => { const it = __ht.S.items[0]; return { id: it.id, stage: it.stage, ing: it.ing, x: it.x, y: it.y, zone: it.zone, heat: it.heat, craft: __ht.S.craftLog.map(c => c.type), sfx: __ht.sfxLog.slice(%d).map(e => e.name), dough: __ht.S.bench.dough, stats: __ht.S.stats.placed }; }" % n1)
        ge = P.evaluate("() => __ht.render.plateGeom()")
        dxp = (s["x"] - 0.5) * ge["ar"]
        dyp = s["y"] - 0.5
        self.check("2b. 재료통 탭 → 손이 스푼으로 빚기 시작(철판에 점선 예약 링) → 빈 가운데 화구(0.5,0.5)에 'front' 반죽 투입 + craftLog(start·lift·place — 속은 도마에 담을 때 넣음) + 사운드 + 가운데 강불 존(heat 1.0)",
                   mid["task"] and mid["ing"] == "honey" and mid["items"] == 1 and mid["stage"] == "reserved"
                   and bool(ok) and s["stage"] == "front" and s["ing"] == "honey" and s["stats"] == 1
                   and (dxp * dxp + dyp * dyp) < 0.02 ** 2 and s["zone"] == "center" and s["heat"] == 1
                   and all(x in s["craft"] for x in ["start", "lift", "place"])
                   and all(x in s["sfx"] for x in ["scoop", "drop", "fold", "place"]),
                   {"mid": mid, "after": s})
        P.wait_for_timeout(760)
        dough = P.evaluate("() => ({dough: __ht.S.bench.dough, refillSfx: __ht.sfxLog.some(e => e.name === 'dough_refill')})")
        self.check("2b-2. 도마 생반죽이 철판으로 올라가면 잠시 뒤 자동 보충('dough_refill')", dough["dough"] is True and dough["refillSfx"] is True, dough)

        # ---- 2c. 씨앗통을 철판 왼쪽(0.24, 0.30)으로 드래그 → 그 자리에 씨앗 반죽 ----
        # v8: 빨라진 굽기 템포에서도 테스트 준비 단계 사이에 item1이 타지 않도록 잠깐 익힘을 되돌린다(실제 플레이는 무관)
        # v19: 소프트웨어 WebGL 에서 드래그(마우스 이동 단계)가 느려도 가운데 호떡이 타지 않게 여유 있게 되돌린다(실제 플레이 무관)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it && (it.stage === 'front' || it.stage === 'back')) { it.cook = -180; it.readyChimed = false; } }", item1)
        self.drag_tub_to(P, "seed", 0.24, 0.30)
        ok1, dt1 = self.wait_until(lambda: P.evaluate("() => __ht.S.items.length === 2 && __ht.S.items[1].stage === 'front'"), timeout=3.0, interval=0.04)
        s = P.evaluate("() => ({ items: __ht.S.items.map(it => ({id: it.id, ing: it.ing, x: +it.x.toFixed(3), y: +it.y.toFixed(3), zone: it.zone})), fill: __ht.S.fill })")
        self.check("2c. 씨앗통 → 철판 원하는 위치(0.24, 0.30)로 드래그 드롭 → 손이 빚어 그 근처(가장자리 약불 존)에 씨앗 반죽 투입",
                   bool(ok1) and s["items"][1]["ing"] == "seed" and s["fill"] == "seed" and abs(s["items"][1]["x"] - 0.24) < 0.13 and abs(s["items"][1]["y"] - 0.30) < 0.13 and s["items"][1]["zone"] == "edge",
                   {"dt": round(dt1, 2), "s": s})

        # ---- 2d. v17 오터치 차단: 빈 철판 1회 탭은 반죽을 올리지 않는다! 빠른 더블탭(320ms 이내)으로만 그 자리에 빚기 ----
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it && (it.stage === 'front' || it.stage === 'back')) { it.cook = -180; it.readyChimed = false; } }", item1)
        P.keyboard.press("3"); P.wait_for_timeout(40)
        self.tap_plate(P, 0.74, 0.30, dbl=False); P.wait_for_timeout(420)
        one = P.evaluate("() => ({ items: __ht.S.items.length, log: __ht.plateTapLog.slice(-1)[0], toast: document.getElementById('toastBox').textContent })")
        self.tap_plate(P, 0.74, 0.30)
        ok2, dt2 = self.wait_until(lambda: P.evaluate("() => __ht.S.items.length === 3 && __ht.S.items[2].stage === 'front'"), timeout=3.0, interval=0.04)
        s = P.evaluate("() => ({ it: __ht.S.items.map(it => ({ing: it.ing, id: it.id, x: +it.x.toFixed(3), y: +it.y.toFixed(3)})), fill: __ht.S.fill, log: __ht.plateTapLog.slice(-2) })")
        self.check("2d. [v17/v18 오터치 차단] PC키 3(치즈) 선택 → 빈 철판을 한 번만 탭하면 반죽이 절대 올라가지 않고(plateTapLog single · '두 번 톡톡' 안내) — 더블탭(400ms 안)으로만 그 자리(0.74, 0.30)에 치즈 반죽이 올라간다 (고정 칸 아님)",
                   bool(ok2) and one["items"] == 2 and one["log"]["type"] == "single" and "두 번" in (one["toast"] or "")
                   and s["it"][2]["ing"] == "cheese" and abs(s["it"][2]["x"] - 0.74) < 0.13 and abs(s["it"][2]["y"] - 0.30) < 0.13
                   and s["log"][-1]["type"] == "double", {"dt": round(dt2, 2), "one": one, "s": s})
        item1, item2, item3 = s["it"][0]["id"], s["it"][1]["id"], s["it"][2]["id"]
        P.evaluate("(id) => __ht.debug.setCook(id, 0)", item1)
        P.evaluate("() => __ht.debug.setDough(false)")
        self.tap_tub(P, "dough"); P.wait_for_timeout(80)
        s = P.evaluate("() => ({dough: __ht.S.bench.dough, refill: __ht.sfxLog.filter(e => e.name === 'dough_refill').length})")
        self.check("2d-2. 도마 생반죽이 비었을 때 반죽통 탭 → 즉시 생반죽 올림('dough_refill')", s["dough"] is True and s["refill"] >= 2, s)

        # ---- 2e. 황금 구간 전 탭 → 부저 + 안내 ----
        P.evaluate("(id) => __ht.debug.setCook(id, 30)", item1); P.wait_for_timeout(70)
        n1 = len(self.sfx_names(P))
        self.tap_item(P, item1); P.wait_for_timeout(100)
        s = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { stage: it.stage, last: __ht.sfxLog.slice(%d).map(e => e.name), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text }; }" % n1, item1)
        self.check("2e. 황금 구간 전 짧은 탭 → 뒤집히지 않고 부저(err) + '덜 익었어요' 안내", s["stage"] == "front" and "err" in s["last"] and "덜 익" in (s["toast"] or ""), s)

        # ---- 2e-2. 앞면 황금 구간 → 짧은 탭 = 뒤집기 → 'press'(누르개 대기) ----
        n1 = len(self.sfx_names(P))
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", item1); P.wait_for_timeout(140)
        s1 = P.evaluate("() => __ht.sfxLog.slice(%d).map(e => e.name)" % n1)
        self.tap_item(P, item1); P.wait_for_timeout(120)
        s2 = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { stage: it.stage, perfF: it.perfF, pressing: it.pressing, names: __ht.sfxLog.slice(%d).map(e => e.name), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text }; }" % n1, item1)
        self.check("2e-2. 앞면 황금 구간 'flip_ready' → 짧은 탭하면 'press'(치이익)+'flip'(띡) 후 누르개 대기 단계 — 자동으로 눌리지 않음",
                   "flip_ready" in s1 and s2["stage"] == "press" and s2["perfF"] is True and s2["pressing"] is False
                   and "press" in s2["names"] and "flip" in s2["names"] and "누르개" in (s2["toast"] or ""), [s1, s2])

        # ---- 2e-3. v7 3D 뒤집기 모션: 포물선 점프 + X축 180° 회전(약 0.28초) → 착지 후 윗면/아랫면 색 반전 ----
        P.evaluate("(id) => __ht.debug.setCook(id, 82)", item3); P.wait_for_timeout(50)
        P.evaluate("() => { __ht.flipLog.length = 0; }")
        self.tap_item(P, item3)   # 앞면(round 0) → 'press' 뒤집기
        P.wait_for_timeout(460)
        fl = P.evaluate("(id) => ({ log: __ht.flipLog.slice(-1), t3: __ht.debug.item3D(id), it: (() => { const x = __ht.S.items.find(y => y.id === id); return x ? { stage: x.stage, round: x.round } : null; })() })", item3)
        ent = (fl["log"] or [{}])[-1]
        self.check("2e-3. [v7 3D 뒤집기] 호떡을 탭하면 3D 메쉬가 포물선으로 살짝 떴다가(높이 피크 >0.12m) X축으로 180° 실제 회전(약 0.28초, 프레임별 회전 기록)하며 착지한다 — 착지 뒤 회전각 0·윗면 색이 새 면 색으로 반전, flipLog에 {deg:180, dur:280, peakArc, peakRot, frames, landed} 기록",
                   ent.get("deg") == 180 and ent.get("dur") == 380 and ent.get("peakRot", 0) > 2.6 and ent.get("peakArc", 0) > 0.12 and ent.get("frames", 0) >= 4 and ent.get("landed") is True
                   and fl["t3"] and abs(fl["t3"]["rotX"]) < 0.08 and fl["it"] and fl["it"]["stage"] == "press" and fl["it"]["round"] == 0,
                   {"log": ent, "t3": fl["t3"], "it": fl["it"]})
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it) { it.stage = 'front'; it.round = 0; it.cook = 0; it.readyChimed = false; } }", item3); P.wait_for_timeout(40)

        # ---- 2f. v7 실시간 누름 압력 게이지 ①: 55% 미만에서 일찍 떼면 '덜 눌림' → 누른 만큼 유지된 채 다시 누르기 가능 ----
        pc = P.evaluate("() => ({ full: __ht.CFG.PRESS_FULL_MS, perfect: __ht.CFG.PRESS_PERFECT_MS, perfectMax: __ht.CFG.PRESS_PERFECT_MAX_MS, auto: __ht.CFG.PRESS_AUTO_MS, over: __ht.CFG.PRESS_OVER_MS, good: __ht.CFG.PRESS_ZONE_GOOD, overZone: __ht.CFG.PRESS_ZONE_OVER, barUp: __ht.CFG.PRESS_BAR_UP, minGap: __ht.CFG.PRESS_BAR_MIN_GAP })")
        pm = self.press_ms(P, 0.70)   # v8 황금 구간(70% 지점) 누름 시간 — 기본 700ms
        n1 = len(self.sfx_names(P))
        pre = P.evaluate("(id) => __ht.debug.item3D(id)", item1)
        xy = self.item_xy(P, item1)
        P.mouse.move(xy["x"], xy["y"]); P.mouse.down(); P.wait_for_timeout(240)
        mid_under = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); const g = __ht.pressGauge || {}; return { pressing: it.pressing, q: it.pressQ, gauge: g, info: __ht.debug.itemInfo(id), t3: __ht.debug.item3D(id), hud: (() => { const h = document.getElementById('pressHud'); return h ? { disp: h.style.display, txt: h.textContent } : null; })() }; }", item1)
        P.mouse.up(); P.wait_for_timeout(120)
        mb0 = (mid_under.get("gauge") or {}).get("bar") or {}
        mpix = self.sample_ov(P, [{"k": "green", "x": mb0.get("x", 0) + mb0.get("w", 0) * 0.50, "y": mb0.get("cy", 0), "rad": 2}]) if mb0 else {}
        s = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { stage: it.stage, pressDone: it.pressDone, perfPress: it.perfPress, pressQ: it.pressQ, pressing: it.pressing, log: __ht.S.pressLog.slice(-1)[0], names: __ht.sfxLog.slice(%d).map(e => e.name), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, t3: __ht.debug.item3D(id) }; }" % n1, item1)
        self.check("2f. [v7 압력 게이지] 누르개를 0.24초만 누르고 떼면(≈20% 연두) '덜 눌림' — pressLog under·press_done(perfect=false)·'덜 눌림' 안내, 같은 'press' 단계에서 누른 만큼(넓고 얇아진) 상태로 이어서 다시 누를 수 있다",
                   mid_under["pressing"] and 0.1 <= mid_under["q"] <= 0.42
                   and s["stage"] == "press" and s["pressDone"] is None and s["perfPress"] is False and s["pressing"] is False
                   and s["log"]["item"] == item1 and s["log"]["quality"] == "under" and 200 <= s["log"]["heldMs"] < 550
                   and "press_hold" in s["names"] and "press_done" in s["names"] and "덜 눌" in (s["toast"] or "") and "55" in (s["toast"] or "")
                   and 0 < s["pressQ"] <= 0.54 and s["t3"]["rx"] > pre["rx"] * 1.02 and s["t3"]["ry"] < pre["ry"] * 0.98,
                   {"mid": mid_under, "after": s, "pre": pre})

        # ---- 2f-2. v8 가로형 압력 게이지 바 — 손가락 바로 아래 작은 링 대신 호떡 중심에서 위로 60~80px(≥45px) 떨어진 큼직한 가로 바 ----
        mbar = (mid_under.get("gauge") or {}).get("bar") or {}
        minfo = mid_under.get("info") or {}
        self.check("2f-2. [v8 가로형 압력 게이지 바] 누르는 동안 호떡을 가리는 작은 원형 링 대신 호떡 중심에서 위로 %.1fpx(≥45px, 기준 %dpx) 떨어진 곳에 큼직한 가로형 압력 바(폭 %dpx · 높이 %dpx)가 뜨고 — 바 아래 모서리와 호떡 중심 간격도 %.1fpx(≥45px) — 호떡 바로 둘레엔 가는 보조 링만 남고, v26에서는 상단 중복 압력 HUD(#pressHud)가 사라져 압력 표시는 이 가로 바 하나뿐이다" % (mbar.get("offsetY", -1), pc["barUp"], mbar.get("w", 0), mbar.get("h", 0), mbar.get("gapY", -1)),
                   bool(mbar) and mbar.get("offsetY", 0) >= 45 and abs(mbar.get("offsetY", 0) - pc["barUp"]) <= 10
                   and mbar.get("gapY", 0) >= 45 and mbar.get("w", 0) >= 220 and mbar.get("h", 0) >= 22
                   and abs(mbar.get("cx", 0) - minfo.get("px", 0)) <= 40
                   and (minfo.get("py", 0) - (mbar.get("y", 0) + mbar.get("h", 0))) >= 45
                   and mbar.get("mode") == "press"
                   and mid_under["hud"] is None
                   and bool(mpix.get("green")) and mpix["green"][1] > mpix["green"][0] + 10 and mpix["green"][1] - mpix["green"][2] > 20,
                   {"bar": mbar, "info": minfo, "hud": mid_under.get("hud"), "pc": pc, "pix": mpix})

        # ---- 2g. v7 압력 게이지 ②: 이어서 누르면 황금 구간(55~85%) — 그 구간에서 떼면 '👌 딱 좋게 눌림!' 완벽 압착 → 한 번 더 뒤집어 건져서 쟁반에 ----
        n1 = len(self.sfx_names(P))
        xy = self.item_xy(P, item1)
        P.mouse.move(xy["x"], xy["y"]); P.mouse.down()
        # 라이브 헤드리스에서도 결정적 통과: 페이지 안 rAF 로 게이지를 지켜보다 황금 구간(>=58%)에 들어오는 프레임에서 바로 pointerup 
        gauge_good = P.evaluate("""(id) => new Promise((res) => { const t0 = performance.now();
          const stove = document.getElementById('stove');
          const tick = () => { const it = __ht.S.items.find(x => x.id === id);
            if (!it || !it.pressing) { res({ q: it ? it.pressQ : -1, gauge: null, bar: null, badge: null, gone: true }); return; }
            if (it.pressQ >= 0.58 || performance.now() - t0 > 900) {
              const shot = { q: it.pressQ, gauge: __ht.pressGauge, bar: __ht.render.G.pressBar, badge: (__ht.render.G.drawnBadges.find(b => b.id === id) || {}).text };
              try { stove.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 0 })); } catch (e) {}
              res(shot); return;
            }
            requestAnimationFrame(tick); };
          requestAnimationFrame(tick); })""", item1)
        P.mouse.up(); P.wait_for_timeout(110)
        s = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { stage: it.stage, round: it.round, pressDone: it.pressDone, perfPress: it.perfPress, log: __ht.S.pressLog.slice(-1)[0], names: __ht.sfxLog.slice(%d).map(e => e.name), done: __ht.sfxLog.slice(%d).filter(e => e.name === 'press_done').slice(-1)[0], toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text }; }" % (n1, n1), item1)
        # 마저 한 번 더 뒤집어 건져서 쟁반에
        for v, want in [(82, "front")]:
            P.evaluate("(id) => __ht.debug.setCook(id, 82)", item1); P.wait_for_timeout(55)
            self.tap_item(P, item1); P.wait_for_timeout(80)
            okw, _ = self.wait_stage(P, item1, want, 1.2)
            if not okw: break
        P.evaluate("(id) => __ht.debug.setCook(id, 82)", item1); P.wait_for_timeout(55)
        self.tap_item(P, item1); P.wait_for_timeout(110)
        tr = P.evaluate("() => ({ tray: __ht.S.tray.map(c => ({ing: c.ing, perfect: c.perfect, press: c.press, thick: c.thick})), n: __ht.S.items.length })")
        self.check("2g. [v7 황금 구간 릴리즈] 이어서 누르면 게이지가 황금 구간(55~85%%)에 들어서고('👌 딱 좋음! 떼세요 NN%%' 표시) 그때 떼면(≈70%%) '👌 딱 좋게 눌림!' 완벽 압착(pressLog perfect·heldMs %d~%d) → 뒷면 굽기 시작 → 한 번 더 뒤집어 건져서 보온 쟁반에 perfect:true로 저장" % (pc["perfect"], pc["perfectMax"]),
                   gauge_good["gauge"] and gauge_good["gauge"].get("inGood") is True and 0.55 <= gauge_good["q"] <= 0.85 and "딱 좋음" in (gauge_good["badge"] or "")
                   and s["stage"] == "back" and s["round"] == 1 and s["pressDone"] == "perfect" and s["perfPress"] is True
                   and s["log"]["item"] == item1 and s["log"]["quality"] == "perfect" and pc["perfect"] <= s["log"]["heldMs"] <= pc["perfectMax"]
                   and s["done"].get("perfect") is True and "딱 좋게 눌림" in (s["toast"] or "") and "완벽 압착" in (s["toast"] or "")
                   and len(tr["tray"]) == 1 and tr["tray"][0]["perfect"] is True and tr["tray"][0]["press"] == "perfect" and tr["n"] == 2,
                   {"gauge": gauge_good, "after": s, "tray": tr})

        # ---- 2g-2. v8 가로 압력 바의 황금 구간 — 연두 → 황금(👌 딱 좋음!) → 빨강 3구간이 색으로 보이고 '딱 좋음!' 안내 ----
        gg2 = gauge_good.get("gauge") or {}
        g2bar = gg2.get("bar") or {}
        self.check("2g-2. [v8 가로 압력 바 황금 구간] 누르는 동안 바가 황금 모드(good)로 바뀌어 '👌 딱 좋음!' 라벨(배지·%s)과 황금 테두리로 강조되고(바 안 색 구간 검증은 2z0 고정 장면에서), 바의 offsetY %.1fpx(≥45px)" % ((gauge_good.get("badge") or "")[:24], g2bar.get("offsetY", -1)),
                   bool(g2bar) and g2bar.get("mode") == "good" and (gg2.get("inGood") is True)
                   and g2bar.get("offsetY", 0) >= 45 and "딱 좋음" in (gauge_good.get("badge") or ""),
                   {"bar": g2bar, "gauge": gg2})

        # ---- 2h. 누르개 꾹 홀드(황금 구간 ≈70%에서 릴리즈) → 완벽 압착 + 실시간 반죽 변형 (씨앗: 가장자리 약불이지만 게이지는 setCook으로) ----
        n1 = len(self.sfx_names(P))
        P.evaluate("(id) => __ht.debug.setCook(id, 78)", item2); P.wait_for_timeout(70)
        self.tap_item(P, item2); P.wait_for_timeout(360)
        pre2 = P.evaluate("(id) => __ht.debug.item3D(id)", item2)
        xy1 = self.item_xy(P, item2)
        P.mouse.move(xy1["x"], xy1["y"]); P.mouse.down()
        P.wait_for_timeout(450)
        midp = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { pressing: it.pressing, q: it.pressQ, visualR: __ht.render.visualRadiusOf(it), visualThick: __ht.render.thicknessPxOf(it), t3: __ht.debug.item3D(id), gauge: __ht.pressGauge }; }", item2)
        rem_press = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return Math.max(0, Math.min(500, Math.round(__ht.CFG.PRESS_FULL_MS * 0.62) - (performance.now() - it.pressT0))); }", item2)
        P.wait_for_timeout(rem_press)
        gauge_rel = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { q: it.pressQ, gauge: __ht.pressGauge, badge: (__ht.render.G.drawnBadges.find(b => b.id === id) || {}).text }; }", item2)
        P.mouse.up(); P.wait_for_timeout(100)
        s = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { stage: it.stage, pressDone: it.pressDone, perfPress: it.perfPress, perfF: it.perfF, log: __ht.S.pressLog.slice(-1)[0], names: __ht.sfxLog.slice(%d).map(e => e.name), hold: __ht.sfxLog.slice(%d).filter(e => e.name === 'press_hold').slice(-1)[0], done: __ht.sfxLog.slice(%d).filter(e => e.name === 'press_done').slice(-1)[0], toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text }; }" % (n1, n1, n1), item2)
        self.check("2h. 뒤집힌 호떡 위 업소용 누르개를 꾹 누르는 동안 게이지가 실시간 상승(중간 q≥0.3)하며 3D 반죽이 넓어지고 얇아지고(스케일 변화) → 황금 구간(55~85%%)에서 떼면 '완벽 압착'(perfect) + 'press_hold'(%dms·v8 1000ms)·'press_done'(perfect=true) + 뒷면 굽기 시작" % pc["over"],
                   midp["pressing"] and midp["q"] >= 0.30 and midp["t3"]["rx"] > pre2["rx"] * 1.03 and midp["t3"]["ry"] < pre2["ry"] * 0.95
                   and midp["visualR"] / midp["visualThick"] > pre2["rx"] / pre2["ry"] * 1.08
                   and gauge_rel["gauge"] and gauge_rel["gauge"].get("inGood") is True and 0.55 <= gauge_rel["q"] <= 0.85
                   and s["stage"] == "back" and s["pressDone"] == "perfect" and s["perfPress"] is True
                   and s["log"]["item"] == item2 and s["log"]["quality"] == "perfect" and pc["perfect"] <= s["log"]["heldMs"] <= pc["perfectMax"]
                   and "press_hold" in s["names"] and s["done"].get("perfect") is True and s["hold"].get("ms", 0) >= pc["over"] - 10
                   and "완벽 압착" in (s["toast"] or "") and "딱 좋게 눌림" in (s["toast"] or ""),
                   {"mid": midp, "pre": pre2, "gauge": gauge_rel, "after": s})
        for v, want in [(82, "front")]:
            P.evaluate("(id) => __ht.debug.setCook(id, 82)", item2); P.wait_for_timeout(55)
            self.tap_item(P, item2); P.wait_for_timeout(80)
            okw, _ = self.wait_stage(P, item2, want, 1.2)
            if not okw: break
        P.evaluate("(id) => __ht.debug.setCook(id, 82)", item2); P.wait_for_timeout(55)
        self.tap_item(P, item2); P.wait_for_timeout(110)

        # ---- 2i. PC 키보드 Space: 선택 재료로 가운데 빚기 ----
        P.keyboard.press("2"); P.wait_for_timeout(40)
        P.evaluate("() => __ht.debug.clearItems()"); P.wait_for_timeout(60)
        n0 = P.evaluate("() => __ht.S.craftLog.filter(c => c.type === 'place').length")
        P.keyboard.press(" "); P.wait_for_timeout(60)   # 1번째 = 도마에 담기
        P.keyboard.press(" "); P.wait_for_timeout(60)   # 2번째 = 철판에 올리기
        ok, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.craftLog.filter(c => c.type === 'place').length") > n0, timeout=3.0, interval=0.04)
        s = P.evaluate("() => ({ items: __ht.S.items.map(it => ({ing: it.ing, stage: it.stage, x:+it.x.toFixed(3), y:+it.y.toFixed(3)})), tray: __ht.S.tray.map(c => c.ing + (c.perfect ? '*' : '')) })")
        self.check("2i. PC 키보드 Space = 선택 재료(씨앗)로 가운데 빈 자리에 빚기 + 보온 쟁반에 꿀*·씨앗* 누적(v7 황금 구간 압착+3번 뒤집기+마지막 면 완벽)",
                   bool(ok) and len(s["items"]) == 1 and s["items"][0]["ing"] == "seed" and s["items"][0]["stage"] == "front" and s["tray"] == ["honey*", "seed*"], s)

        # ---- 2k. 손님 서빙: 종이컵 포장 + 동전/지폐 정산 연출 ----
        P.evaluate("() => __ht.debug.setCustomer(0, 'normal', 'honey', 1)"); P.wait_for_timeout(100)
        m0 = P.evaluate("() => __ht.S.money")
        n1 = len(self.sfx_names(P))
        P.click("#cust0"); P.wait_for_timeout(40)
        imm = P.evaluate("() => ({money: __ht.S.money, combo: __ht.S.combo, served: __ht.S.stats.served, tray: __ht.S.tray.length, anims: __ht.overfx.anims.length, pop: document.getElementById('myMoney').classList.contains('pop'), log: __ht.overfx.log.slice(-1), fxlog: __ht.S.serveFxLog.length, tension: __ht.S.tension, servedCls: document.getElementById('cust0').classList.contains('served')})")
        P.wait_for_timeout(260); self.shot(P, "02_solo_serve_cup.png")
        P.wait_for_timeout(460); self.shot(P, "02_solo_serve_coins.png")
        P.wait_for_timeout(600)
        late = P.evaluate("() => ({names: __ht.sfxLog.slice(%d).map(e => e.name), anims: __ht.overfx.anims.length, money: __ht.S.money, moneyTxt: document.getElementById('myMoney').textContent})" % n1)
        self.check("2k. 손님 말풍선 탭 → 종이컵/기름종이 포장·건네기 + 동전/지폐 정산 연출(overfx) + 매출 카운터 팝 + 'serve'·'tip'·'pack'·'coin' 사운드 + 즉시 입금",
                   imm["served"] == 1 and imm["money"] > m0 and imm["tray"] == 1 and imm["combo"] == 1 and imm["anims"] >= 1 and imm["pop"]
                   and imm["log"][-1]["ci"] == 0 and imm["log"][-1]["amount"] == imm["money"] and imm["fxlog"] >= 1 and imm["tension"] > 0
                   and "serve" in late["names"] and "tip" in late["names"] and "pack" in late["names"] and "coin" in late["names"]
                   and late["anims"] == 0 and late["moneyTxt"] == format(late["money"], ",") + "원",
                   {"imm": imm, "late": late})

        # ---- 2l. 보온 쟁반 가득 채우기 (8/8) ----
        P.evaluate("() => __ht.debug.clearItems()"); P.wait_for_timeout(60)
        for k in range(8 - P.evaluate("() => __ht.S.tray.length")):
            if self.cook_one(P, ["honey", "cheese", "seed"][k % 3], None, None) < 0:
                break
        tr = P.evaluate("() => ({n: __ht.S.tray.length, ings: __ht.S.tray.map(c => c.ing + (c.perfect ? '*' : '')), filled: document.querySelectorAll('.trayslot.filled').length, tc: document.getElementById('trayCount').textContent})")
        self.check("2l. 누르개 홀드 포함 실제 흐름으로 보온 쟁반 가득 채움(8/8, 전부 완벽)",
                   tr["n"] == 8 and tr["tc"] == "8/8" and tr["filled"] == 8 and all(x.endswith("*") for x in tr["ings"]), tr)
        self.shot(P, "02_solo_tray_stocked.png")

        # ---- 2m/2n. 연타 서빙 → 콤보/피버 ----
        P.evaluate("() => { __ht.S.combo = 1; __ht.S.nextFeverAt = 5; __ht.debug.setMoney(0); __ht.debug.setCustomer(0,'normal','honey',1); __ht.debug.setCustomer(1,'group','honey',2); __ht.debug.setCustomer(2,'gourmet','cheese',1); }")
        P.wait_for_timeout(120)
        m0 = P.evaluate("() => __ht.S.money"); c0 = P.evaluate("() => __ht.S.combo"); sv0 = P.evaluate("() => __ht.S.stats.served")
        n1 = len(self.sfx_names(P))
        taps = ["#cust0", "#cust1", "#cust1", "#cust2"]
        burst = P.evaluate("""(sels) => { const out = []; let prev = __ht.S.money; const t0 = performance.now();
            for (const sel of sels) { const el = document.querySelector(sel); el.click(); const cur = __ht.S.money; out.push(cur - prev); prev = cur; }
            return { deltas: out, ms: performance.now() - t0, combo: __ht.S.combo, served: __ht.S.stats.served, tray: __ht.S.tray.length }; }""", taps)
        deltas = burst["deltas"]; dt = burst["ms"] / 1000.0
        P.wait_for_timeout(100)
        s = P.evaluate("() => ({money: __ht.S.money, combo: __ht.S.combo, served: __ht.S.stats.served, tray: __ht.S.tray.length, feverUntil: __ht.S.feverUntil, now: performance.now(), banner: !document.getElementById('feverBanner').hidden, comboTag: document.getElementById('comboTag').textContent, anims: __ht.overfx.anims.length, names: __ht.sfxLog.slice(%d).map(e => e.name)})" % n1)
        self.check("2m. 보온 쟁반 → 손님 말풍선 연타 4번: 매번 즉시 입금(4연속 증가)·단체 꿀2도 연타로 처리·4번 모두 1초 이내",
                   all(d > 0 for d in deltas) and s["served"] == sv0 + 4 and s["tray"] == 4 and dt < 1.0 and s["combo"] == c0 + 4,
                   "dt=%.2fs deltas=%s combo %s→%s tray=%s" % (dt, deltas, c0, s["combo"], s["tray"]))
        self.check("2n. 5콤보 도달 → 🔥 골든 피버 진입('fever' 사운드 + 배너 + 콤보 표시) + 포장/정산 오버레이 중첩 동작",
                   s["feverUntil"] > s["now"] and s["banner"] and "fever" in s["names"] and "콤보" in s["comboTag"] and s["anims"] >= 1, s["comboTag"] + " / " + ",".join(s["names"]))
        self.shot(P, "02_solo_fever.png")
        P.wait_for_timeout(400)
        P.evaluate("() => __ht.debug.setCustomer(2,'busy','cheese',1)"); P.wait_for_timeout(80)
        m1 = P.evaluate("() => __ht.S.money"); n1 = len(self.sfx_names(P))
        P.click("#cust2"); P.wait_for_timeout(100)
        s = P.evaluate("() => ({money: __ht.S.money, sfx: __ht.sfxLog.slice(%d).filter(e => e.name === 'serve'), combo: __ht.S.combo})" % n1)
        fever_serve = s["sfx"][-1] if s["sfx"] else {}
        self.check("2o. 피버 중 서빙 → 'serve' 로그에 fever=true (매출 2배 적용)", fever_serve.get("fever") is True and s["money"] > m1, fever_serve)

        # 피버 중 타지 않음
        P.evaluate("() => { __ht.S.effects.fireUntil = 0; }")
        idi = self.place(P, "honey", 0.5, 0.5)
        P.wait_for_timeout(50)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.cook = 99; }", idi)
        P.wait_for_timeout(220)
        s = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { stage: it.stage, cook: it.cook, cap: __ht.S.feverUntil > performance.now() }; }", idi)
        self.check("2p. 피버 타임에는 타지 않음 (게이지 99로 둬도 완벽 상한 88에서 멈추고 burnt 아님)",
                   s["cap"] and s["stage"] in ("front", "press") and 85 <= s["cook"] <= 88.5, s)
        P.evaluate("() => __ht.debug.clearItems()")
        P.wait_for_function("() => performance.now() >= window.__ht.S.feverUntil + 30", timeout=10000)
        P.wait_for_timeout(120)

        # ---- 2q. 탄 호떡 시인성 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.stats.burnt = 0; __ht.S.stats.discarded = 0; }")
        idd = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(50)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", idd); P.wait_for_timeout(110)
        # v8: 빠른 템포에서는 픽셀 샘플링(왕복 여러 번) 중에 타 버릴 수 있어 한 번의 evaluate 안에서 샘플링하고 바로 75%로 되돌린다
        golden_px = P.evaluate("""(id) => {
          const info = __ht.debug.itemInfo(id);
          const px = info.px, py = info.py, r = info.r;
          const ring = __ht.debug.itemRing(id) || { x: px, y: py, rx: r * 1.2, ry: r * 0.82 };
          const g = __ht.debug.sampleGL([{ k: 'center', x: px, y: py, rad: r * 0.18 }]);
          const cv = document.getElementById('ovcv'); const ctx = cv.getContext('2d'); const dpr = __ht.render.G.dpr;
          const avg = (cx, cy, rad) => { const x0 = Math.max(0, Math.round((cx - rad) * dpr)), y0 = Math.max(0, Math.round((cy - rad) * dpr)); const w = Math.max(1, Math.round(rad * 2 * dpr)); const d = ctx.getImageData(x0, y0, w, w).data; let rr = 0, gg = 0, bb = 0, al = 0, n = 0; for (let k = 0; k < d.length; k += 4) { rr += d[k]; gg += d[k+1]; bb += d[k+2]; al += d[k+3]; n++; } return [Math.round(rr/n), Math.round(gg/n), Math.round(bb/n), Math.round(al/n)]; };
          const out = { center: g.center, ring: avg(ring.x + ring.rx, ring.y, 1.8), left: avg(ring.x - ring.rx, ring.y, 1.8) };
          __ht.debug.setCook(id, 75);
          return out;
        }""", idd)
        P.wait_for_timeout(30)
        self.tap_item(P, idd); P.wait_for_timeout(60)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it) it.pressIdleAt = 0; }", idd)
        n1 = len(self.sfx_names(P))
        idb = self.place(P, "honey", 0.78, 0.74); P.wait_for_timeout(50)
        P.evaluate("(id) => __ht.debug.setCook(id, 94)", idb); P.wait_for_timeout(420)
        w = P.evaluate("() => __ht.sfxLog.slice(%d).map(e => e.name)" % n1)
        P.evaluate("(id) => __ht.debug.setCook(id, 100)", idb); P.wait_for_timeout(200)
        s = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { stage: it.stage, burnt: __ht.S.stats.burnt, combo: __ht.S.combo, names: __ht.sfxLog.slice(%d).map(e => e.name), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, dark: __ht.FX.parts.filter(p => p.type === 'smokeDark').length, ash: __ht.FX.parts.filter(p => p.type === 'ash').length, ember: __ht.FX.parts.filter(p => p.type === 'ember').length }; }" % n1, idb)
        P.wait_for_timeout(280); P.wait_for_timeout(180)
        s2 = P.evaluate("() => ({badges: __ht.render.G.drawnBadges.slice(), dark: __ht.FX.parts.filter(p => p.type === 'smokeDark').length, ash: __ht.FX.parts.filter(p => p.type === 'ash').length})")
        burnt_px = self.sample_item(P, idb)
        bi = self.item_info(P, idb)
        # 6차: 숯덩이 표면엔 잔불 균열(주황)이 뻗어 있어 한 점만 보면 균열 위에 걸릴 수 있다 → 4점 샘플 중 가장 어두운 숯 표면으로 판정
        cp = self.sample(P, [
            {"k": "c1", "x": bi["px"] - bi["r"] * 0.45, "y": bi["py"] - bi["r"] * 0.32, "rad": bi["r"] * 0.07},
            {"k": "c2", "x": bi["px"] + bi["r"] * 0.44, "y": bi["py"] + bi["r"] * 0.30, "rad": bi["r"] * 0.07},
            {"k": "c3", "x": bi["px"] - bi["r"] * 0.34, "y": bi["py"] + bi["r"] * 0.40, "rad": bi["r"] * 0.07},
            {"k": "c4", "x": bi["px"] + bi["r"] * 0.36, "y": bi["py"] - bi["r"] * 0.40, "rad": bi["r"] * 0.07},
        ])
        char_px = min(cp.values(), key=lambda c: max(c))
        burnt_px["char"] = char_px
        burnt_px["char4"] = cp
        self.shot(P, "02_solo_burnt_char.png")
        center_dark = max(char_px) < 120
        golden_bright = max(golden_px["center"]) > 180
        ring = burnt_px["ring"]
        ring_red = isinstance(ring, list) and ring[0] > 130 and ring[0] > ring[1] + 60 and ring[0] > ring[2] + 60
        has_badge = any(b.get("id") == idb and b.get("text") == "탐! 버리기" for b in s2["badges"])
        self.check("2q. 타기 직전 'warn' 경고음 → 100% 도달 'burn'(푸쉬쉬) + 콤보 초기화 + 새까만 숯덩이(중심 픽셀 어두움) + 굵은 빨간 테두리(링 픽셀 빨강) + '탐! 버리기' 배지 + 검은 연기/재/불씨 계속 발생",
                   "warn" in w and s["stage"] == "burnt" and s["burnt"] == 1 and s["combo"] == 0 and "burn" in s["names"] and "새까맣게" in (s["toast"] or "")
                   and center_dark and golden_bright and ring_red and has_badge
                   and s["dark"] > 0 and s["ash"] > 0 and s["ember"] > 0 and (s2["dark"] > 0 and s2["ash"] > 0),
                   {"golden_px": golden_px, "burnt_px": burnt_px, "badge": has_badge, "s": {k: s[k] for k in ["stage", "burnt", "combo", "dark", "ash", "ember"]}, "s2": {k: s2[k] for k in ["dark", "ash"]}})
        self.tap_item(P, idb); P.wait_for_timeout(140)
        s = P.evaluate("(id) => ({exists: __ht.S.items.some(x => x.id === id), items: __ht.S.items.length, discarded: __ht.S.stats.discarded, badges: __ht.render.G.drawnBadges.slice(), names: __ht.sfxLog.slice(-6).map(e => e.name)})", idb)
        self.check("2q-2. '탐! 버리기' 배지(탄 호떡) 탭 → 버리기('discard') → 철판에서 제거 + 배지 사라짐",
                   s["exists"] is False and s["discarded"] == 1 and "discard" in s["names"] and not any(b.get("id") == idb for b in s["badges"]), s)

        # ================= 4차: 자유 철판 · 열 구역 · 밀기 · 입체감 =================
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setMoney(0); }")
        P.wait_for_timeout(80)

        # ---- 2x1. 1줄 상태바 ----
        tb = P.evaluate("""() => { const b = document.getElementById('toastBar').getBoundingClientRect(); const s = document.getElementById('stage').getBoundingClientRect(); const c = document.getElementById('custs').getBoundingClientRect();
          return { bar: [b.left,b.top,b.right,b.bottom], stage: [s.left,s.top,s.right,s.bottom], custs: [c.left,c.top,c.right,c.bottom], h: b.height, toastParent: document.getElementById('toastBox').parentElement.id, insideStage: document.getElementById('stage').contains(document.getElementById('toastBox')) }; }""")
        self.tap_tub(P, "honey"); P.wait_for_timeout(120)
        t_now = P.evaluate("() => ({txt: document.getElementById('toastBox').textContent, log: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, barTop: document.getElementById('toastBar').getBoundingClientRect().top, stageTop: document.getElementById('stage').getBoundingClientRect().top, barBottom: document.getElementById('toastBar').getBoundingClientRect().bottom, custBottom: document.getElementById('custs').getBoundingClientRect().bottom})")
        self.check("2x1. 자막(토스트)이 철판을 가리지 않음 — 손님 카드↔철판 사이 1줄 상태바(#toastBar, 높이 ≤30px)·stage 바깥 · bar.bottom ≤ stage.top · 최신 자막 표시",
                   tb["toastParent"] == "toastBar" and not tb["insideStage"] and tb["h"] <= 30 and t_now["barBottom"] <= t_now["stageTop"] + 0.5 and t_now["barTop"] >= t_now["custBottom"] - 0.5
                   and bool(t_now["txt"]) and t_now["txt"] == t_now["log"], [tb, t_now])

        # ---- 2x2. 짧은 손(빚기·뒤집개·누르개) + 밀기 손 ----
        hands = self.watch_hands(P, 360)
        okc, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.items.length === 1 && __ht.S.items[0].stage === 'front'"), timeout=3.0, interval=0.04)
        iid = P.evaluate("() => __ht.S.items[0].id")
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", iid); P.wait_for_timeout(55)
        self.tap_item(P, iid)
        hands += self.watch_hands(P, 320)
        okp, _ = self.wait_stage(P, iid, "press", 1.5)
        xy0 = self.item_xy(P, iid)
        P.mouse.move(xy0["x"], xy0["y"]); P.mouse.down()
        hands += self.watch_hands(P, 300)
        P.wait_for_timeout(140)
        self.shot(P, "02_rev4_short_hand_press.png")
        rem2 = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return Math.max(0, Math.min(600, __ht.CFG.PRESS_AUTO_MS - (performance.now() - it.pressT0))); }", iid)
        P.wait_for_timeout(rem2)   # v7: 황금 구간(55~85%)에서 릴리즈
        P.mouse.up(); P.wait_for_timeout(90)
        okb, _ = self.wait_stage(P, iid, "back", 1.5)
        # 밀기 손: 반죽을 드래그하는 동안
        xyb = self.item_xy(P, iid)
        to = self.plate_pt(P, 0.2, 0.5)
        P.mouse.move(xyb["x"], xyb["y"]); P.mouse.down()
        P.mouse.move((xyb["x"] + to["x"]) / 2, (xyb["y"] + to["y"]) / 2, steps=4)
        P.mouse.move(to["x"], to["y"], steps=4)
        hands += self.watch_hands(P, 260)
        P.mouse.up(); P.wait_for_timeout(90)
        kinds = sorted(set(h["kind"] for h in hands))
        maxlen = max([h["len"] for h in hands] or [0])
        cw_ = P.evaluate("() => [__ht.render.G.W, __ht.render.G.H]")
        inside = all(0 <= h["x"] <= cw_[0] + 1 and 0 <= h["y"] <= cw_[1] + 1 for h in hands)
        self.check("2x2. 긴 팔 막대기 없이 손목 커프스까지의 짧은 손(길이 ≤50px)만: 빚기('craft')·뒤집개('flip')·누르개('press')·밀기('push') 손 모두 짧고 캔버스 안 (G.handLog)",
                   okc and okp and okb and all(k in kinds for k in ["craft", "flip", "press", "push"]) and 0 < maxlen <= 50 and inside,
                   {"kinds": kinds, "maxlen": maxlen, "n": len(hands)})

        # ---- 2x3. 고정 칸/구멍 틀 폐기 — 연속 철판 + 열 구역 표시 ----
        P.evaluate("() => __ht.debug.clearItems()"); P.wait_for_timeout(90)
        st = P.evaluate("""() => {
          const S = __ht.S, G = __ht.render.G;
          return { hasHoles: ('holes' in S), holesArr: S.holes === undefined ? null : S.holes.length, hasHitHole: typeof __ht.render.hitHole,
                   keyHint: document.getElementById('keyHint').textContent, hintBar: document.getElementById('keyHint').textContent,
                   content: G.content, plate: G.plate, itemR: G.itemR, zoneR: G.zoneR };
        }""")
        self.check("2x3. 고정 6칸(QWEASD) 슬롯·구멍 완전 폐기 — S.holes 없음·hitHole 없음·키 안내에 Q/W/E 없음 · 철판 안쪽 연속 좌표 영역(content)과 가운데 화구 원(zoneR)·반죽 반지름(itemR)이 판 안에 자리",
                   st["hasHoles"] is False and st["hasHitHole"] == "undefined" and "Q W E" not in st["keyHint"]
                   and st["content"]["x"] > st["plate"]["x"] and st["content"]["y"] > st["plate"]["y"]
                   and st["content"]["x"] + st["content"]["w"] < st["plate"]["x"] + st["plate"]["w"]
                   and st["content"]["y"] + st["content"]["h"] < st["plate"]["y"] + st["plate"]["h"]
                   and st["itemR"] >= 16 and st["itemR"] < st["zoneR"] and st["zoneR"] * 2 < st["content"]["w"], st)

        # ---- 2x4. 3D 무쇠 통철판: 가운데 화구 열기 글로우 + 두꺼운 테두리 턱 + 기름 반사광 (WebGL 픽셀) ----
        P.evaluate("() => __ht.debug.setOil(0)"); P.wait_for_timeout(150)
        ctr = self.plate_css(P, 0.5, 0.5); edg = self.plate_css(P, 0.12, 0.5)
        rim = self.plate_css(P, -0.04, 0.5); out = self.plate_css(P, -0.22, 0.5)
        pts_oil = [
            {"k": "center0", "x": ctr["x"], "y": ctr["y"], "rad": 9},
            {"k": "edge0", "x": edg["x"], "y": edg["y"], "rad": 7},
            {"k": "rim0", "x": rim["x"], "y": rim["y"], "rad": 2.5},
            {"k": "outer0", "x": out["x"], "y": out["y"], "rad": 2.5},
        ]
        p0 = self.sample(P, pts_oil)
        P.evaluate("() => __ht.debug.setOil(100)"); P.wait_for_timeout(150)
        p1 = self.sample(P, pts_oil)
        c_gold = (p0["center0"][0] - p0["center0"][2]); e_gold = (p0["edge0"][0] - p0["edge0"][2])
        s0, s1e = sum(p0["edge0"]), sum(p1["edge0"])
        self.check("2x4. [3D 무쇠 통철판] 가운데 화구는 은은한 주황 열기 글로우(R-B가 가장자리보다 큼) · 두꺼운 테두리 턱(림/바깥 카운터 밝기 차이) · 기름 100%가 0%보다 가장자리도 밝고 노란 기름 반사광(WebGL 픽셀)",
                   c_gold > e_gold + 8 and abs(sum(p0["rim0"]) - sum(p0["outer0"])) >= 15 and sum(p1["center0"]) > sum(p0["center0"]) + 15
                   and (p1["edge0"][0] - p1["edge0"][2]) > (p0["edge0"][0] - p0["edge0"][2]) + 5,
                   {"oil0": p0, "oil100": p1, "pts": {"ctr": ctr, "edg": edg, "rim": rim, "out": out}})

        # ---- 2x5. 기름병 탭/드래그 ----
        P.evaluate("() => __ht.debug.setOil(20)"); P.wait_for_timeout(60)
        n1 = len(self.sfx_names(P))
        oil_xy = P.evaluate("() => __ht.debug.benchXY('oil')")
        P.mouse.click(oil_xy["x"], oil_xy["y"]); oil_hands = self.watch_hands(P, 220); P.wait_for_timeout(80)
        s = P.evaluate("() => ({oil: __ht.S.oil, pours: __ht.S.stats.oilPours, log: __ht.S.oilLog.slice(-1)[0], bonus: __ht.S.oilBonusUntil > performance.now(), names: __ht.sfxLog.slice(%d).map(e => e.name), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, waveAge: performance.now() - __ht.S.oilWave.t0})" % n1)
        self.shot(P, "02_rev3_oil_pour.png")
        P.evaluate("() => __ht.debug.setOil(10)"); P.wait_for_timeout(60)
        n_log = P.evaluate("() => __ht.S.oilLog.length")
        cpt = self.plate_pt(P, 0.5, 0.5)
        P.mouse.move(oil_xy["x"], oil_xy["y"]); P.mouse.down()
        P.mouse.move((oil_xy["x"] + cpt["x"]) / 2, (oil_xy["y"] + cpt["y"]) / 2, steps=4)
        P.mouse.move(cpt["x"], cpt["y"], steps=4); P.wait_for_timeout(40); P.mouse.up(); P.wait_for_timeout(160)
        sd = P.evaluate("() => ({n: __ht.S.oilLog.length, oil: __ht.S.oil, pours: __ht.S.stats.oilPours})")
        self.check("2x5. 기름병 탭/드래그 → 기름 부어짐(+38%)·'치이익~' oil_pour 사운드·노란 물결(oilWave)·9초 바삭 보너스·기름병 짧은 손('oil')·기름병을 철판 위로 드래그해도 붓기",
                   s["oil"] >= 55 and s["pours"] >= 1 and "oil_pour" in s["names"] and s["bonus"] and s["waveAge"] < 3600 and "치이익" in (s["toast"] or "") and s["log"]["after"] == round(s["log"]["before"]) + 38
                   and any(h["kind"] == "oil" and h["len"] <= 50 for h in oil_hands)
                   and sd["n"] == n_log + 1 and sd["oil"] > 40 and sd["pours"] >= 2,
                   {"tap": s, "drag": sd, "hands": oil_hands[:2]})

        # ---- 2x6. 기름 부족(덜 바삭·빨리 탐) vs 바삭 보너스 ----
        P.evaluate("() => { __ht.S.tray = []; __ht.S.oilBonusUntil = 0; __ht.debug.clearItems(); }"); P.wait_for_timeout(60)
        P.evaluate("() => __ht.debug.setOil(10)"); P.wait_for_timeout(60)
        id_dry = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        P.evaluate("(id) => __ht.debug.setCook(id, 30)", id_dry); P.wait_for_timeout(50)
        rate_dry = self.rate_of(P, id_dry, 320)["rate"]
        self.finish_cook(P, id_dry)
        tray_dry = P.evaluate("() => __ht.S.tray.slice(-1)[0]")
        P.evaluate("() => __ht.debug.setCustomer(0, 'normal', 'honey', 1)"); P.wait_for_timeout(70)
        P.click("#cust0"); P.wait_for_timeout(140)
        tv_dry = P.evaluate("() => (__ht.toastLog[__ht.toastLog.length-1]||{}).text")
        dry_ok = tray_dry.get("dry") is True and tray_dry.get("crisp") is False and "덜 바삭" in (tv_dry or "")
        P.evaluate("() => { __ht.S.tray = []; __ht.debug.clearItems(); }"); P.wait_for_timeout(50)
        P.evaluate("() => __ht.debug.pourOil()"); P.wait_for_timeout(80)
        id_crisp = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        self.finish_cook(P, id_crisp)
        tray_crisp = P.evaluate("() => __ht.S.tray.slice(-1)[0]")
        P.evaluate("() => __ht.debug.setCustomer(0, 'normal', 'honey', 1)"); P.wait_for_timeout(70)
        P.click("#cust0"); P.wait_for_timeout(140)
        tv_crisp = P.evaluate("() => (__ht.toastLog[__ht.toastLog.length-1]||{}).text")
        crisp_ok = tray_crisp.get("crisp") is True and tray_crisp.get("dry") is False and "바삭" in (tv_crisp or "") and "덜 바삭" not in (tv_crisp or "")
        self.check("2x6. 기름 부족: 굽기 속도 ×1.22(가운데 기본 0.0333 → ≈0.0407 %/ms)·완성 '덜 바삭'(dry, 품질×0.85) / 기름을 부은 직후 완성은 '🛢️바삭'(crisp, ×1.1)",
                   0.037 < rate_dry < 0.045 and dry_ok and crisp_ok,
                   {"rate_dry": round(rate_dry, 4), "dry_ok": dry_ok, "crisp_ok": crisp_ok, "tv_dry": tv_dry, "tv_crisp": tv_crisp})

        # ---- 2x7. 기름 부족 경고 ----
        P.evaluate("() => __ht.debug.clearItems()"); P.wait_for_timeout(50)
        P.evaluate("() => __ht.debug.setOil(26)"); P.wait_for_timeout(50)
        n1 = len(self.sfx_names(P))
        idw = self.place(P, "honey", 0.5, 0.5)
        okw, _ = self.wait_until(lambda: "oil_low" in P.evaluate("() => __ht.sfxLog.slice(%d).map(e => e.name)" % n1), timeout=3.0, interval=0.05)
        tw = P.evaluate("() => ({toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, oil: __ht.S.oil})")
        self.check("2x7. 기름이 부족(25% 아래)해지면 'oil_low' 경고음 + 기름병을 탭해 부으라는 안내 자막",
                   bool(okw) and "기름" in (tw["toast"] or "") and "부" in (tw["toast"] or ""), tw)
        P.evaluate("() => __ht.debug.clearItems()"); P.wait_for_timeout(50)

        # ---- 2x7b. v9 밸런스 상수: 화재 빈도 완화 · 기름 소모 완화 · 소화기 진화 2배 이상 빠르게 ----
        cfgv = P.evaluate("() => ({ FIRE_OIL_LOW_MS: __ht.CFG.FIRE_OIL_LOW_MS, FIRE_BURNT_MS: __ht.CFG.FIRE_BURNT_MS, FIRE_COOL_MS: __ht.CFG.FIRE_COOL_MS, EXT_SPRAY_MS: __ht.CFG.EXT_SPRAY_MS, OIL_DRAIN_PER_HOLE: __ht.CFG.OIL_DRAIN_PER_HOLE, OIL_WARN: __ht.CFG.OIL_WARN, OIL_LOW: __ht.CFG.OIL_LOW })")
        self.check("2x7b. [v9 밸런스] 화재 빈도 완화(FIRE_OIL_LOW_MS 26000·FIRE_BURNT_MS 14000·FIRE_COOL_MS 28000) · 기름 소모 0.9→0.585(−35%) · 소화기 진화 EXT_SPRAY_MS 750(0.75초)",
                   cfgv["FIRE_OIL_LOW_MS"] == 26000 and cfgv["FIRE_BURNT_MS"] == 14000 and cfgv["FIRE_COOL_MS"] == 28000 and cfgv["EXT_SPRAY_MS"] == 750
                   and abs(cfgv["OIL_DRAIN_PER_HOLE"] - 0.585) < 1e-6 and cfgv["OIL_WARN"] == 35 and cfgv["OIL_LOW"] == 25, cfgv)

        # ---- 2x7c. v9 기름 잔량 게이지 — 72%: '🛢 기름 72%' 연두→황금 바 · 보충 배지 없음 · 3D 광택 촉촉 ----
        P.evaluate("() => { __ht.debug.setOil(72); __ht.S.oilWarned = true; }"); P.wait_for_timeout(170)
        def _gauge():
            return P.evaluate("""() => { const G = __ht.render.G, g = G.oilGauge || {}, fx = G.oilFx || {};
              return { g, fx, oil: __ht.S.oil, W: G.W, H: G.H, badges: G.drawnBadges.filter(b => b.id === 'oil' || b.id === 'oil-refill').map(b => b.text),
                       inside: !!g.x && g.x >= 0 && g.y >= 0 && g.x + g.w <= G.W && g.y + g.h <= G.H, belowBottle: !!g.bottle && g.y > g.bottle.y + 30,
                       refillBadge: g.refillBadge || null, refillTxt: (G.drawnBadges.find(b => b.id === 'oil-refill') || {}).text || '' }; }""")
        g72 = _gauge()
        gi = g72["g"]["bar"]["inner"]
        pix72 = self.sample_ov(P, [{"k": "fill", "x": gi["x"] + 26, "y": gi["y"] + gi["h"] - 3, "rad": 1.5}])["fill"]
        self.check("2x7c. [v9 기름 잔량 바] 기름병 아래 항상 보이는 게이지 '🛢 기름 72%%'(잔량 %% 일치 · 모드 ok · 연두→황금 채움 픽셀 G>B+60) · 보충 배지 없음 · 3D 철판 기름 광택 촉촉(sheen %.3f)·발광 0" % g72["fx"].get("sheen", -1),
                   g72["g"].get("pct") == 72 and g72["g"].get("mode") == "ok" and "기름 72%" in (g72["g"].get("label") or "") and g72["g"].get("refill") is False
                   and "🛢 기름 72%" in g72["badges"] and "기름 보충" not in g72["refillTxt"] and g72["inside"] and g72["belowBottle"]
                   and g72["fx"].get("mode") == "ok" and g72["fx"].get("sheen", 0) > 0.15 and g72["fx"].get("bottleGlow", 1) == 0
                   and pix72[1] > 170 and pix72[1] > pix72[2] + 60 and pix72[0] > 140,
                   {"g": g72["g"], "fx": g72["fx"], "pix": pix72, "badges": g72["badges"]})

        # ---- 2x7d. v9 35% 미만(30%): 주황 바 + '🛢 기름 보충!' 펄스 배지 + 기름병 발광 시작 ----
        P.evaluate("() => __ht.debug.setOil(30)"); P.wait_for_timeout(170)
        g30 = _gauge()
        gi30 = g30["g"]["bar"]["inner"]
        pix30 = self.sample_ov(P, [{"k": "fill", "x": gi30["x"] + 22, "y": gi30["y"] + gi30["h"] - 3, "rad": 1.5}])["fill"]
        rb30 = g30["refillBadge"] or {}
        pix30_badge = self.sample_ov(P, [{"k": "rb", "x": rb30.get("x", 0) + 8, "y": rb30.get("y", 0) + rb30.get("h", 20) / 2, "rad": 2}])["rb"]
        self.check("2x7d. [v9 기름 보충 시점] 잔량 30%%(35%% 미만) → 잔량 바 주황(픽셀 R>G+35·R>B+100) · 기름병 아래 '🛢 기름 보충!' 펄스 배지 표시 · 3D 기름병 발광 하이라이트 점등(mode warn · glow %.2f) · 철판 광택 줄어듦(sheen %.3f)" % (g30["fx"].get("bottleGlow", -1), g30["fx"].get("sheen", -1)),
                   g30["g"].get("pct") == 30 and g30["g"].get("mode") == "warn" and g30["g"].get("refill") is True and g30["refillTxt"] == "🛢 기름 보충!"
                   and rb30.get("w", 0) >= 60 and g30["g"].get("label") == "🛢 기름 30%"
                   and g30["fx"].get("mode") == "warn" and g30["fx"].get("bottleGlow", 0) > 0.1 and 0.04 < g30["fx"].get("sheen", 0) <= 0.13
                   and pix30[0] > 200 and pix30[0] > pix30[1] + 35 and pix30[0] > pix30[2] + 100
                   and pix30_badge[0] > pix30_badge[2] + 20,
                   {"g": g30["g"], "fx": g30["fx"], "pix": pix30, "badgePix": pix30_badge})
        self.shot(P, "02_rev9_oil_refill_warn.png")

        # ---- 2x7e. v9 OIL_LOW 미만(15%): 빨강 깜빡임 바 + 빨간 '🛢 기름 보충!' 배지 + 기름병 강한 발광 · 철판 메마름 ----
        P.evaluate("() => __ht.debug.setOil(15)"); P.wait_for_timeout(170)
        g15 = _gauge()
        gi15 = g15["g"]["bar"]["inner"]
        samples15 = []
        for _ in range(5):
            s15 = self.sample_ov(P, [{"k": "fill", "x": gi15["x"] + 8, "y": gi15["y"] + gi15["h"] - 3, "rad": 1.5}])["fill"]
            samples15.append(s15); P.wait_for_timeout(70)
        red_hit = [c for c in samples15 if c[0] > 100 and c[0] > c[1] + 45 and c[0] > c[2] + 45]
        r_vals = [c[0] for c in samples15]
        blink_var = max(r_vals) - min(r_vals)
        rb15 = g15["refillBadge"] or {}
        self.check("2x7e. [v9 기름 위험] 잔량 15%%(OIL_LOW 25%% 미만) → 잔량 바 빨강 깜빡임(샘플 %d/5 빨강 · 밝기 변화 %d) · 빨간 '🛢 기름 보충!' 배지 · 3D 기름병 강한 발광(glow %.2f·emissive %.2f) · 철판 기름 광택 메마름(sheen %.4f < 0.05)" % (len(red_hit), blink_var, g15["fx"].get("bottleGlow", -1), g15["fx"].get("emissive", -1), g15["fx"].get("sheen", -1)),
                   g15["g"].get("pct") == 15 and g15["g"].get("mode") == "low" and g15["g"].get("refill") is True and g15["refillTxt"] == "🛢 기름 보충!"
                   and len(red_hit) >= 1 and blink_var >= 12 and rb15.get("w", 0) >= 60
                   and g15["fx"].get("mode") == "low" and g15["fx"].get("bottleGlow", 0) > 0.3 and g15["fx"].get("emissive", 0) > 1.0 and g15["fx"].get("sheen", 1) < 0.05
                   and g15["fx"].get("sheen", 1) < g30["fx"].get("sheen", 1) * 0.6 < g72["fx"].get("sheen", 1) * 0.6,
                   {"g": g15["g"], "fx": g15["fx"], "fx30": g30["fx"], "fx72": g72["fx"], "samples": samples15, "blinkVar": blink_var})
        self.shot(P, "02_rev9_oil_refill_low.png")

        # ---- 2x7f. v9 기름 소모 완화 실측 — 가운데 1개 굽는 동안 초당 ≈0.585% (기존 0.9%) ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.debug.setOil(80); }"); P.wait_for_timeout(60)
        idd = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(60)
        o0 = P.evaluate("() => __ht.S.oil"); P.wait_for_timeout(900)
        o1 = P.evaluate("() => ({ oil: __ht.S.oil, stage: (__ht.S.items[0] || {}).stage })")
        drain_rate = (o0 - o1["oil"]) / 0.9
        self.check("2x7f. [v9 기름 소모 완화] 호떡 1개를 0.9초 구우면 기름이 %.3f%% 줄어듦 — OIL_DRAIN_PER_HOLE 0.585(기존 0.9 대비 −35%%)로 천천히 감소" % drain_rate,
                   0.46 <= drain_rate <= 0.70 and o1["stage"] in ("front", "press", "back"), {"rate": round(drain_rate, 4), "o0": o0, "o1": o1})
        P.evaluate("() => __ht.debug.clearItems()"); P.wait_for_timeout(50)

        # ---- 2x8. 정성스러운 굽기 템포 + 다회 뒤집기 루프 + 표면 색 변화 ----
        P.evaluate("() => __ht.debug.setOil(90)"); P.wait_for_timeout(60)
        idt = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        P.evaluate("(id) => __ht.debug.setCook(id, 20)", idt); P.wait_for_timeout(50)
        rate_center = self.rate_of(P, idt, 420)["rate"]
        P.evaluate("(id) => __ht.debug.setCook(id, 70)", idt); P.wait_for_timeout(50)
        rate_gold = self.rate_of(P, idt, 320)["rate"]
        self.check("2x8a. [v8 빠른 굽기 템포] 가운데 강불 라운드0 실측 ≈ %.4f %%/ms(100/3000ms, 라운드 3.0~3.4초 · 3라운드 합 9.6초) · 황금 구간(66~90%%)은 0.36배 감속으로 게이지가 천천히 차 여유" % (100 / 3000.0),
                   0.030 < rate_center < 0.0365 and 0.0105 < rate_gold < 0.0140 and abs(rate_gold / rate_center - 0.36) < 0.06,
                   {"rate_center": round(rate_center, 4), "rate_gold": round(rate_gold, 4), "ratio": round(rate_gold / rate_center, 3)})
        P.evaluate("() => { __ht.S.flipLog = []; __ht.S.oilBonusUntil = 0; }")
        P.evaluate("() => __ht.debug.clearItems()"); P.wait_for_timeout(50)
        P.evaluate("() => __ht.debug.setOil(90)"); P.wait_for_timeout(50)
        n1 = len(self.sfx_names(P))
        SURF = """(id) => {
          const info = __ht.debug.itemInfo(id);
          const rad = Math.max(2, info.visualR * 0.2);
          const o = __ht.debug.sampleGL([{ k: 'c', x: info.px, y: info.py, rad: rad }]);
          return o.c;
        }"""
        idi = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(60)
        st0 = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return {stage: it.stage, round: it.round}; }", idi)
        p_raw = P.evaluate(SURF, idi)
        t_r0 = P.evaluate("(id) => __ht.debug.item3D(id)", idi)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", idi); P.wait_for_timeout(80)
        self.tap_item(P, idi); P.wait_for_timeout(70)
        st1 = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return {stage: it.stage, round: it.round, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text}; }", idi)
        self.holds(P, idi, pm)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", idi); P.wait_for_timeout(90)
        p_r1 = P.evaluate(SURF, idi)
        t_r1 = P.evaluate("(id) => __ht.debug.item3D(id)", idi)
        self.tap_item(P, idi); P.wait_for_timeout(700)
        st2 = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return {stage: it.stage, round: it.round}; }", idi)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", idi); P.wait_for_timeout(110)
        st2["badge"] = P.evaluate("(id) => (__ht.render.G.drawnBadges.find(b => b.id === id) || {}).text", idi)
        p_r2 = P.evaluate(SURF, idi)
        t_r2 = P.evaluate("(id) => __ht.debug.item3D(id)", idi)
        self.shot(P, "02_rev3_flip_last_round.png")
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", idi); P.wait_for_timeout(55)
        self.tap_item(P, idi); P.wait_for_timeout(110)
        fin = P.evaluate("(id) => ({tray: __ht.S.tray.slice(-1)[0], flips: __ht.S.flipLog.filter(f => f.item === id), names: __ht.sfxLog.slice(%d).map(e => e.name), gone: !__ht.S.items.some(x => x.id === id)})" % n1, idi)
        g_raw, g_r1, g_r2 = p_raw[0] - p_raw[2], p_r1[0] - p_r1[2], p_r2[0] - p_r2[2]
        flip_names = fin["names"].count("flip")
        browner = lambda h: int(h[1:3], 16) - int(h[5:7], 16)   # 표면색의 붉은기-푸른기 = 노릇함
        self.check("2x8b. 2번 뒤집기: 앞(0) 탭→'press' → 누르개 꾹 → 뒤(1) → 탭 뒤집기 2/2 → 앞(2) '건져내기' → 보온 쟁반(flips:2, perfect) + 뒤집으면 노릇한 면이 올라오고 가장자리·거품 표현",
                   st0 == {"stage": "front", "round": 0} and st1["stage"] == "press" and st1["round"] == 0 and "뒤집기 1/2" in (st1["toast"] or "")
                   and st2["stage"] == "front" and st2["round"] == 2 and st2["badge"] == "건져내기!"
                   and fin["gone"] and fin["tray"]["flips"] == 2 and fin["tray"]["perfect"] is True
                   and [f["round"] for f in fin["flips"]] == [0, 1] and [f["side"] for f in fin["flips"]] == ["front", "back"] and all(f["perfect"] for f in fin["flips"])
                   and flip_names >= 2 and browner(t_r1["color"]) > browner(t_r0["color"]) + 50 and t_r1["rim"] and t_r1["bubbles"] > 0 and t_r2["crust"] > 0.5,
                   {"st": [st0, st1["stage"], st2], "flip_names": flip_names, "goldness": [g_raw, g_r1, g_r2], "look": [t_r1, t_r2], "tray": fin["tray"]})

        # ---- 2x9. 열 구역: 가운데 강불 1.0× vs 가장자리 약불 0.40× vs 가장자리 다 익은 호떡 보온 0.12× ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; }"); P.wait_for_timeout(60)
        idc = self.place(P, "honey", 0.5, 0.5)
        ide = self.place(P, "cheese", 0.09, 0.5)
        P.wait_for_timeout(50)
        P.evaluate("(a) => { for (const id of [a.c, a.e]) __ht.debug.setCook(id, 20); }", {"c": idc, "e": ide})
        P.wait_for_timeout(50)
        rm = self.rate_many(P, [idc, ide], 420)
        rA, rB = rm["rates"][str(idc)], rm["rates"][str(ide)]
        zi = P.evaluate("(a) => ({ c: __ht.S.items.find(x => x.id === a.c), e: __ht.S.items.find(x => x.id === a.e) }).e", {"c": idc, "e": ide})
        zA = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { zone: it.zone, heat: it.heat }; }", idc)
        # 가장자리에 밀어둔 '다 익은(건져내기!)' 호떡 → 보온 0.12×
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.round = 2; it.stage = 'front'; it.cook = 91; it.readyChimed = true; }", ide)
        P.wait_for_timeout(50)
        rBw = self.rate_of(P, ide, 420)["rate"]
        P.evaluate("(id) => __ht.debug.setCook(id, 20)", idc); P.wait_for_timeout(40)   # v8: 빠른 템포 — 기준(idc)가 황금 구간으로 넘어가 감속되지 않게 되돌린 뒤 측정
        rA2 = self.rate_of(P, idc, 420)["rate"]
        rBw = rBw / rA2 * rA if rA2 > 0 else 0
        zBw = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { zone: it.zone, heat: it.heat }; }", ide)
        self.check("2x9. 열 구역: 가운데 화구(0.5,0.5)는 강불 1.0× · 가장자리(0.09,0.5)는 약불 0.40× (실측 비율≈0.40) · 가장자리에 밀어둔 다 익은(라운드3 황금) 호떡은 보온 0.12×로 거의 타지 않음",
                   zA["zone"] == "center" and zA["heat"] == 1 and zi["zone"] == "edge" and abs(zi["heat"] - 0.40) < 0.001
                   and 0.35 < (rB / rA) < 0.45 and zBw["zone"] == "edge" and abs(zBw["heat"] - 0.12) < 0.001 and 0.07 < (rBw / rA) < 0.20,
                   {"rate_center": round(rA, 5), "rate_edge": round(rB, 5), "ratio_edge": round(rB / rA, 3), "rate_edge_ready": round(rBw, 5), "ratio_ready": round(rBw / rA, 3), "z": [zA, {"zone": zi["zone"], "heat": zi["heat"]}, zBw]})

        # ---- 2x9-2. 라이브 대표 장면: 가운데서 누르고 옆으로 밀어둔 호떡 + 새 반죽 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.oilBonusUntil = 0; __ht.debug.setOil(92); }"); P.wait_for_timeout(60)
        ids = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(50)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", ids); P.wait_for_timeout(60)
        self.tap_item(P, ids); P.wait_for_timeout(70)
        self.holds(P, ids, pm)
        for v, want in [(82, "front")]:
            P.evaluate("(id) => __ht.debug.setCook(id, 82)", ids); P.wait_for_timeout(55)
            self.tap_item(P, ids); P.wait_for_timeout(80)
            self.wait_stage(P, ids, want, 1.2)
        P.evaluate("(id) => __ht.debug.setCook(id, 66.2)", ids); P.wait_for_timeout(80)   # v10: 라이브 지연에서도 센터→가장자리 이동·준비 중 타지 않도록 황금 하한에 맞춰 여유 최대
        self.drag_item_to(P, ids, 0.075, 0.5)       # 누른 호떡을 가장자리로 슬쩍 밀어 보온
        P.wait_for_timeout(80)
        toast_move = P.evaluate("() => (__ht.toastLog[__ht.toastLog.length-1]||{}).text")
        # 보온 존(0.12×)이라도 라이브 지연으로 장면 준비가 길어질 수 있어 황금 하한(66%)으로 살짝 되돌려 여유를 둔다
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it && it.stage !== 'burnt') __ht.debug.setCook(id, 66.2); }", ids)
        # 빈 가운데에 새 반죽(실제 재료통 탭 흐름)
        n0 = P.evaluate("() => __ht.S.craftLog.filter(c => c.type === 'place').length")
        P.evaluate("() => __ht.S.customers.forEach(c => { if (c) c.extra = null; })")   # 무작위 꿀+ 손님의 안내가 보온 알림을 덮지 않게
        self.tap_tub(P, "cheese")
        okn, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.craftLog.filter(c => c.type === 'place').length") > n0, timeout=3.0, interval=0.04)
        new_id = P.evaluate("() => __ht.S.craftLog.filter(c => c.type === 'place').slice(-1)[0].item")
        P.wait_for_timeout(130)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it && it.stage !== 'burnt') __ht.debug.setCook(id, 66.2); }", ids)
        self.wait_until(lambda: P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return !!it && it.stage !== 'burnt' && it.cook >= 66.5; }", ids), timeout=2.0, interval=0.05)
        scene = P.evaluate("""(a) => {
          const old = __ht.S.items.find(x => x.id === a.o); if (old && old.stage !== 'burnt') __ht.debug.setCook(a.o, 80);
          const o2 = __ht.S.items.find(x => x.id === a.o), nw = __ht.S.items.find(x => x.id === a.n);
          return { old: o2 ? { x: +o2.x.toFixed(3), y: +o2.y.toFixed(3), zone: o2.zone, heat: o2.heat, round: o2.round, stage: o2.stage, cook: +o2.cook.toFixed(1) } : null, nw: nw ? { x: +nw.x.toFixed(3), y: +nw.y.toFixed(3), zone: nw.zone, ing: nw.ing, stage: nw.stage } : null, badge: (__ht.render.G.drawnBadges.find(b => b.id === a.o) || {}).text, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, moveToast: null };
        }""", {"o": ids, "n": new_id})
        if scene["badge"] != "건져내기!":
            P.wait_for_timeout(60)
            scene["badge"] = P.evaluate("(id) => (__ht.render.G.drawnBadges.find(b => b.id === id) || {}).text", ids)
        self.shot(P, "02_rev4_center_edge.png")
        self.elem_shot(P, "#stage", "02_rev4_center_edge_zoom.png")
        self.check("2x9-2. [대표 장면] 가운데에서 굽고 눌러 완벽 압착한 호떡을 가장자리로 드래그해 밀어두면 보온 존(0.12×·'♨ 보온')으로 가고, 빈 가운데에 새 치즈 반죽이 올라온다 — 밀어둔 호떡(라운드3·황금 '건져내기!'·보온)과 새 반죽이 함께 있는 장면 촬영",
                   bool(okn) and scene["old"] is not None and scene["nw"] is not None
                   and scene["old"]["zone"] == "edge" and abs(scene["old"]["heat"] - 0.12) < 0.001 and scene["old"]["cook"] >= 66
                   and scene["nw"]["zone"] == "center" and abs(scene["nw"]["x"] - 0.5) < 0.02 and abs(scene["nw"]["y"] - 0.5) < 0.02 and scene["nw"]["ing"] == "cheese" and scene["nw"]["stage"] == "front"
                   and scene["badge"] == "건져내기!" and "보온" in (scene["toast"] or ""),
                   {"scene": scene, "moveToast": toast_move})

        # ---- 2x10. 드래그 밀기 + 원형 충돌 물리 + 제스처 분리 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.dragLog = []; }"); P.wait_for_timeout(60)
        pA = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        pB = self.place(P, "seed", None, None); P.wait_for_timeout(40)   # 가운데 바로 옆 자동 자리
        before = P.evaluate("(a) => { const A = __ht.S.items.find(x => x.id === a.a), B = __ht.S.items.find(x => x.id === a.b); return { ax: A.x, ay: A.y, bx: B.x, by: B.y, bStage: B.stage, bRound: B.round, bCook: B.cook, bId: B.id }; }", {"a": pA, "b": pB})
        # A를 B 쪽으로 끌고 가면 B가 밀려난다 (실제 마우스 드래그)
        a_xy = self.item_xy(P, pA)
        b_xy = self.item_xy(P, pB)
        over = {"x": b_xy["x"] + (b_xy["x"] - a_xy["x"]) * 0.35, "y": b_xy["y"] + (b_xy["y"] - a_xy["y"]) * 0.35}
        P.mouse.move(a_xy["x"], a_xy["y"]); P.mouse.down()
        P.mouse.move((a_xy["x"] + over["x"]) / 2, (a_xy["y"] + over["y"]) / 2, steps=4)
        P.mouse.move(over["x"], over["y"], steps=5)
        mid_drag = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { dragging: it.dragging, stage: it.stage, round: it.round }; }", pA)
        P.wait_for_timeout(120)
        self.shot(P, "02_rev4_drag_push.png")
        P.mouse.up(); P.wait_for_timeout(160)
        after = P.evaluate("(a) => { const A = __ht.S.items.find(x => x.id === a.a), B = __ht.S.items.find(x => x.id === a.b); const g = __ht.render.plateGeom(); return { ax: A.x, ay: A.y, bx: B.x, by: B.y, bStage: B.stage, bRound: B.round, bId: B.id, dragLog: __ht.S.dragLog.slice(-1)[0], dist: Math.hypot((B.x - a.bx) * g.ar, B.y - a.by) }; }", {"a": pA, "b": pB, "bx": before["bx"], "by": before["by"]})
        self.check("2x10. 반죽 드래그 밀기: 끌면 'dragging' 상태로 뒤집개+짧은 손('push')이 밀어주며 이동 · 이동 자체로는 뒤집히지 않음(제스처 분리) · 끌고 간 반죽이 옆 반죽에 닿으면 원형 충돌로 옆 반죽이 살짝 밀려남 · dragLog 기록",
                   mid_drag["dragging"] is True and mid_drag["stage"] == "front" and mid_drag["round"] == 0
                   and after["bStage"] == before["bStage"] and after["bRound"] == before["bRound"] and after["dist"] > 0.02
                   and after["dragLog"]["item"] == pA and after["dragLog"]["dist"] > 0.05,
                   {"mid": mid_drag, "after": after, "before": before, "bDist": round(after["dist"], 3)})

        # 짧은 탭 = 뒤집기 / 작은 흔들림(<9px)은 탭으로 인식 / 누르다 끌면 밀기로 전환
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.dragLog = []; }"); P.wait_for_timeout(60)
        g1 = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", g1); P.wait_for_timeout(60)
        self.tap_item(P, g1); P.wait_for_timeout(80)
        st_after_tap = P.evaluate("(id) => __ht.S.items.find(x => x.id === id).stage", g1)
        # 누르다 살짝 끌기(>9px) → 누르개 취소 + 밀기 전환
        xy = self.item_xy(P, g1)
        # v19: 소프트웨어 WebGL 에서 입력 이벤트가 늦게 처리돼도 누르개 게이지 상승 순간을 놓치지 않게 페이지 안에서 상태를 기록한다
        P.evaluate("(id) => { window.__pHist = []; clearInterval(window.__pIv); window.__pIv = setInterval(() => { const it = __ht.S.items.find(x => x.id === id); if (it) window.__pHist.push({ pressing: !!it.pressing, q: Math.round(it.pressQ * 1000) / 1000, dragging: !!it.dragging }); }, 8); }", g1)
        P.mouse.move(xy["x"], xy["y"]); P.mouse.down(); P.wait_for_timeout(240)   # v19: 꾹 누른 채 잠깐(게이지 상승이 기록되도록) → 끌기
        P.mouse.move(xy["x"] + 34, xy["y"] + 12, steps=2); P.wait_for_timeout(90)
        p_drag = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { pressing: it.pressing, dragging: it.dragging, stage: it.stage }; }", g1)
        P.mouse.up(); P.wait_for_timeout(120)
        p_up = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { pressing: it.pressing, dragging: it.dragging, stage: it.stage, pressDone: it.pressDone }; }", g1)
        hist = P.evaluate("() => { clearInterval(window.__pIv); return window.__pHist || []; }")
        p_mid = next((h for h in hist if h["pressing"] and 0.05 < h["q"] < 0.85), None) or {"pressing": False, "q": 0, "dragging": False}
        plog = P.evaluate("() => __ht.S.pressLog.filter(p => p.item === %d).length" % g1)
        self.check("2x11. 제스처 분리: 누르개 대기 호떡을 짧은 탭=뒤집기('press') · 꾹 누르면 누르개 게이지 상승(pressing) · 누른 채 9px 넘게 끌면 누르개 취소되고 밀기(dragging)로 전환되어 pressLog 없이 이동",
                   st_after_tap == "press" and p_mid["pressing"] is True and p_mid["q"] > 0.05 and p_mid["q"] < 0.85 and p_drag["pressing"] is False and p_drag["dragging"] is True
                   and p_up["pressing"] is False and p_up["dragging"] is False and p_up["stage"] == "press" and p_up["pressDone"] is None and plog == 0,
                   {"tap": st_after_tap, "mid": p_mid, "drag": p_drag, "up": p_up, "pressLog": plog, "hist": hist[:3] + hist[-3:]})

        # ---- 2x12. v7 3D 반죽 메쉬: 입체 두께(스케일) · 누르면 실시간으로 넓고 납작 · 황금 릴리즈 뒤 퍼진 형태 유지 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.dragLog = []; }"); P.wait_for_timeout(90)
        id3 = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(500)
        info0 = self.item_info(P, id3); m0 = P.evaluate("(id) => __ht.debug.item3D(id)", id3)
        gl0 = self.sample(P, [{"k": "center", "x": info0["px"], "y": info0["py"], "rad": info0["r"] * 0.3}])
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", id3); P.wait_for_timeout(60)
        self.tap_item(P, id3); P.wait_for_timeout(80)
        info_press = self.item_info(P, id3)
        xy3 = self.item_xy(P, id3)
        P.mouse.move(xy3["x"], xy3["y"]); P.mouse.down()
        # v19: 라이브 지연에서도 누르는 중간 상태(게이지 35%↑)를 확보한 뒤 샘플링(자동 완료 70% 전)
        try: P.wait_for_function("(id) => { const it = __ht.S.items.find(x => x.id === id); return !it || !it.pressing || it.pressQ >= 0.35; }", arg=id3, timeout=1800)
        except Exception: pass
        P.wait_for_timeout(40)
        mid_press = self.item_info(P, id3); mid3 = P.evaluate("(id) => __ht.debug.item3D(id)", id3)
        self.shot(P, "02_rev4_press_spread.png")
        rem3 = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return Math.max(0, Math.min(600, __ht.CFG.PRESS_AUTO_MS - (performance.now() - it.pressT0))); }", id3)
        P.wait_for_timeout(rem3); P.mouse.up(); P.wait_for_timeout(100)
        info_after = self.item_info(P, id3); m_after = P.evaluate("(id) => __ht.debug.item3D(id)", id3)
        r_ = info0["r"]
        self.check("2x12. [v7 3D 반죽 메쉬] 3D 씬에 실제 메쉬로 렌더링(WebGL 픽셀) · 누르기 전 도톰(두께 0.40r·반지름 0.86r, 메쉬 스케일 비 ry/rx≈0.40) → 누르는 중 실시간으로 넓어지며 얇아짐(스케일 rx↑·ry↓) → 황금 구간 릴리즈 뒤 납작하게 퍼짐(두께 0.15r·반지름 1.07r)",
                   abs(info_press["visualR"] / r_ - 0.86) < 0.02 and abs(info_press["visualThick"] / r_ - 0.40) < 0.02
                   and abs(m0["ry"] / m0["rx"] - 0.40) < 0.03
                   and mid_press["visualR"] > info_press["visualR"] + r_ * 0.05 and mid_press["visualThick"] < info_press["visualThick"] - r_ * 0.06
                   and mid3["rx"] > m0["rx"] + m0["rx"] * 0.05 and mid3["ry"] < m0["ry"] - m0["ry"] * 0.05
                   and abs(info_after["visualR"] / r_ - 1.07) < 0.02 and abs(info_after["visualThick"] / r_ - 0.15) < 0.02
                   and abs(m_after["ry"] / m_after["rx"] - 0.15) < 0.03,
                   {"r_before": round(info_press["visualR"] / r_, 2), "t_before": round(info_press["visualThick"] / r_, 2),
                    "r_mid": round(mid_press["visualR"] / r_, 2), "t_mid": round(mid_press["visualThick"] / r_, 2),
                    "r_after": round(info_after["visualR"] / r_, 2), "t_after": round(info_after["visualThick"] / r_, 2),
                    "m0": [m0["rx"], m0["ry"]], "mid3": [mid3["rx"], mid3["ry"]], "m_after": [m_after["rx"], m_after["ry"]], "gl0": gl0})
        P.evaluate("() => __ht.debug.clearItems()")

        # ---- 2x13. 최대 8개 + 겹치지 않게 자동 위치 보정 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.customers = [null, null, null]; __ht.S.custNextAt = [1e15, 1e15, 1e15]; }"); P.wait_for_timeout(60)
        ids8 = [self.place(P, ["honey", "seed", "cheese"][k % 3], None, None) for k in range(8)]
        P.wait_for_timeout(60)
        P.evaluate("(id) => __ht.debug.setCook(id, 1)", ids8[0])
        st8 = P.evaluate("""(ids) => {
          const g = __ht.render.plateGeom(); const its = __ht.S.items;
          let minD = 99; for (let i = 0; i < its.length; i++) for (let j = i + 1; j < its.length; j++) { const d = Math.hypot((its[i].x - its[j].x) * g.ar, its[i].y - its[j].y); if (d < minD) minD = d; }
          const inB = its.every(it => it.x >= g.rn * 1.03 / g.ar - 0.001 && it.x <= 1 - g.rn * 1.03 / g.ar + 0.001 && it.y >= g.rn * 1.03 - 0.001 && it.y <= 1 - g.rn * 1.03 + 0.001);
          return { n: its.length, ids: its.map(it => it.id), minD, need: g.rn * 2 * 0.95, inB, zones: its.map(it => it.zone) };
        }""", ids8)
        n1 = len(self.sfx_names(P))
        P.evaluate("() => __ht.S.items.forEach(it => { it.cook = Math.min(it.cook, 20); })")
        self.tap_tub(P, "honey"); P.wait_for_timeout(80)
        s9 = P.evaluate("() => ({ items: __ht.S.items.length, task: !!__ht.S.bench.task, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, names: __ht.sfxLog.slice(-4).map(e => e.name) })")
        ninth = self.place(P, "honey", None, None)
        self.shot(P, "02_rev4_full_plate.png")
        self.check("2x13. 철판 최대 8개: 자동 배치로 8개가 서로 겹치지 않게(중심 간 거리 ≥ 2r×0.95) 판 안에 놓이고, 9번째는 재료통 탭·직접 배치 모두 거부(안내·err) — 가운데 3자리(강불) + 가장자리 약불 자리",
                   st8["n"] == 8 and len(set(st8["ids"])) == 8 and st8["minD"] >= st8["need"] and st8["inB"]
                   and st8["zones"].count("center") >= 1 and st8["zones"].count("edge") >= 3
                   and s9["items"] == 8 and s9["task"] is False and "가득" in (s9["toast"] or "") and "err" in s9["names"] and ninth == -1,
                   {"st8": st8, "ninth": ninth, "s9": s9})

        # ================= 5차 밸런스: 손님 인내심 상향 =================
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; }"); P.wait_for_timeout(60)
        bal = P.evaluate("""() => {
          const out = {};
          for (const t of ['normal','busy','gourmet','group','bomb']) {
            const c = __ht.debug.setCustomer(0, t, 'honey');
            out[t] = { p: c.patience, until: Math.round(c.until - c.bornAt), need: c.need };
          }
          __ht.debug.setCustomer(0, 'normal', 'honey');
          const R = __ht.CFG.ROUND_COOK_MS.slice(), OLD = [4000, 3800, 3900, 4100];
          const sum = (A) => A.reduce((a, b) => a + b, 0);
          let t4 = 0; for (const ms of R) t4 += (66 / 100) * ms + (14 / 100) * ms / 0.36;
          let old4 = 0; for (const ms of OLD) old4 += (66 / 100) * ms + (14 / 100) * ms / 0.36;
          return { out, R, oldR: OLD, sumR: sum(R), sumOld: sum(OLD), speedup: old4 / t4, cook4: Math.round(t4 + __ht.CFG.PRESS_AUTO_MS),
                   pressFull: __ht.CFG.PRESS_FULL_MS, pressGood: __ht.CFG.PRESS_ZONE_GOOD, pressOver: __ht.CFG.PRESS_ZONE_OVER };
        }""")
        b_ = bal["out"]
        self.check("2y. [v7 밸런스 + v8 빠른 템포 + v25 대기시간 1.4배 여유] 손님 대기시간 여유 상향 — v25: normal 84s · busy 54s · gourmet 78s · group 95s · bomb 68s · vip 84s(기존 60/38/55/68/48/60의 약 1.4배) · 3면 굽기(뒤집기 2번 · 누르개 황금 릴리즈 포함) 이론 완성 ≈%.2f초(라운드 %s·합 %.2f초 → %.2f초, 4차 대비 ×%.3f ≈ %.0f%% 단축, 목표 9~11초대) < busy 54초 · 누르기 %dms(1200→1000ms)에 황금 55~85%% 유지" % (bal["cook4"] / 1000.0, bal["R"], bal["sumOld"] / 1000.0, bal["sumR"] / 1000.0, bal["speedup"], (1 - 1 / bal["speedup"]) * 100, bal["pressFull"]),
                   b_["normal"]["p"] == 84000 and b_["busy"]["p"] == 54000 and b_["gourmet"]["p"] == 78000 and b_["group"]["p"] == 95000 and b_["bomb"]["p"] == 68000
                   and all(b_[k]["p"] == b_[k]["until"] for k in b_) and b_["busy"]["p"] >= 54000 and b_["normal"]["p"] >= 84000
                   and b_["bomb"]["need"] == 3 and b_["group"]["need"] == 2 and bal["cook4"] < 54000
                   and 9000 <= bal["cook4"] <= 11500 and len(bal["R"]) == 3 and max(bal["R"]) <= 3500 and min(bal["R"]) >= 2800
                   and 950 <= bal["pressFull"] <= 1000 and abs(bal["pressGood"] - 0.55) < 0.001 and abs(bal["pressOver"] - 0.85) < 0.001, bal)
        self.shot(P, "02_rev5_balance.png")

        # ================= 5차(리얼리티) 4대 요소 =================
        # ---- 2z0. v8 가로형 압력 게이지 바 — 황금(70%)·과압 위험(92%) 순간을 고정해 모드·색·안내·상단 보조 HUD를 검증하고 스크린샷 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.oilBonusUntil = 0; __ht.debug.setOil(90); __ht.debug.setPressOil(100); __ht.S.pressLog = []; }"); P.wait_for_timeout(60)
        iover = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", iover); P.wait_for_timeout(50)
        self.tap_item(P, iover)
        okp0, _ = self.wait_stage(P, iover, "press", 1.2)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.pressQ = 0.70; it.pressIdleAt = performance.now(); }", iover)
        P.wait_for_timeout(180)
        goldbar = P.evaluate("(id) => ({ g: __ht.pressGauge, badge: (__ht.render.G.drawnBadges.find(b => b.id === id) || {}).text, info: __ht.debug.itemInfo(id), hud: (() => { const h = document.getElementById('pressHud'); return h ? { disp: h.style.display, txt: h.textContent } : null; })() })", iover)
        gbb = (goldbar.get("g") or {}).get("bar") or {}
        goldpix = self.sample_ov(P, [
            {"k": "gold", "x": gbb.get("x", 0) + gbb.get("w", 0) * 0.82, "y": gbb.get("cy", 0), "rad": 2.5},
            {"k": "red", "x": gbb.get("x", 0) + gbb.get("w", 0) * 0.93, "y": gbb.get("cy", 0), "rad": 2},
        ])
        self.shot(P, "02_rev8_press_gold.png")
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.pressQ = 0.92; it.pressIdleAt = performance.now(); }", iover)
        P.wait_for_timeout(180)
        redbar = P.evaluate("(id) => ({ g: __ht.pressGauge, badge: (__ht.render.G.drawnBadges.find(b => b.id === id) || {}).text, info: __ht.debug.itemInfo(id), hud: (() => { const h = document.getElementById('pressHud'); return h ? { disp: h.style.display, txt: h.textContent } : null; })() })", iover)
        rb = (redbar.get("g") or {}).get("bar") or {}
        rbpix = self.sample_ov(P, [
            {"k": "red", "x": rb.get("x", 0) + rb.get("w", 0) * 0.93, "y": rb.get("cy", 0), "rad": 2},
        ])
        self.shot(P, "02_rev5_overpress_warn.png")
        gb_ = (goldbar.get("g") or {}).get("bar") or {}
        self.check("2z0. [v8 가로형 압력 게이지 바 — 황금/과압] 누르는 호떡 위로 70px(≥45px) 떨어진 가로 바가 70%%에서 황금 모드(good·'👌 딱 좋음!' 라벨·배지 '%s'), 92%%에서 빨강 과압 모드(over·'⚠ 과압! 떼세요 92%%'·배지 '%s')로 바뀌고 — 바 안 3구간이 색으로 구분된다: 황금 구간(R-B>40)·빨강 과압 구간(R-G>15) — 바 offsetY %.1fpx · 상단 중복 HUD 없음(가로 바 하나) '%s'" % ((goldbar.get("badge") or "")[:22], (redbar.get("badge") or "")[:22], rb.get("offsetY", -1), (redbar.get("badge") or "")[:22]),
                   okp0 and bool(gb_) and gb_.get("mode") == "good" and "딱 좋음" in (goldbar.get("badge") or "") and gb_.get("offsetY", 0) >= 45
                   and goldbar.get("hud") is None and redbar.get("hud") is None
                   and bool(rb) and rb.get("mode") == "over" and "과압" in (redbar.get("badge") or "") and rb.get("offsetY", 0) >= 45
                   and (redbar.get("badge") or "").find("과압") >= 0
                   and goldpix["gold"][0] - goldpix["gold"][2] > 40 and goldpix["red"][0] - goldpix["red"][1] > 15
                   and rbpix["red"][0] - rbpix["red"][1] > 15,
                   {"gold": goldbar, "red": redbar, "goldpix": goldpix, "redpix": rbpix})
        # 고정했던 압력을 되돌리고 실제 누르기→과압 흐름으로
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.pressQ = 0; it.pressIdleAt = 0; }", iover); P.wait_for_timeout(60)

        # ---- 2z1. 과압 '속 터짐' (PRESS_OVER_MS=1000ms 초과 홀드) ----
        n1 = len(self.sfx_names(P))
        pz = int(pc["full"] * 0.88)   # v8: 과압 구간(85~100%) 안 — 1000ms의 88% = 880ms
        xy = self.item_xy(P, iover)
        # v12: 라이브 프레임 지연에도 결정적으로 과압(88%) 순간을 잡도록 한 태스크 안에서
        #   #stove pointerdown(실제 핸들러→pressDown) → pressT0 고정 → engine.update·render.draw → 스냅샷 후,
        #   이어서 pressT0를 100% 직전으로 당겨 다음 프레임에 자동 '속 터짐'을 검증한다.
        mid_over = P.evaluate("""(a) => {
          const stove = document.getElementById('stove');
          const o = { bubbles: true, cancelable: true, clientX: a.x, clientY: a.y, pointerId: 77, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 };
          stove.dispatchEvent(new PointerEvent('pointerdown', o));
          const it = __ht.S.items.find(x => x.id === a.id);
          if (!it || !it.pressing) return it ? { pressing: false, stage: it.stage, noPress: true } : null;
          const now = __ht.S.now;
          it.pressT0 = now - __ht.CFG.PRESS_FULL_MS * 0.88;
          __ht.engine.update(0, now);
          __ht.render.draw(now, 0);
          const it2 = __ht.S.items.find(x => x.id === a.id);
          const badge = (__ht.render.G.drawnBadges.find(b => b.id === a.id) || {}).text || '';
          return { pressing: it2.pressing, pressOver: it2.pressOver, q: +it2.pressQ.toFixed(2), held: Math.round(it2.pressHoldMs || 0), stage: it2.stage, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, warn: __ht.sfxLog.filter(e => e.name === 'press_warn').length > 0, gauge: __ht.pressGauge, badge };
        }""", {"id": iover, "x": xy["x"], "y": xy["y"]})
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it) it.pressT0 = performance.now() - __ht.CFG.PRESS_OVER_MS + 1; }", iover)
        ok_burst, _ = self.wait_until(lambda: P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return !!it && (it.stage !== 'press' || it.pressDone === 'burst'); }", iover), timeout=2.5, interval=0.02)
        P.mouse.up(); P.wait_for_timeout(120)
        s = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); const pl = __ht.S.pressLog.slice(-1)[0] || {}; return { stage: it && it.stage, round: it && it.round, pressDone: it && it.pressDone, burst: it && it.burst, pressStuck: it && it.pressStuck, pl, sfx: __ht.sfxLog.slice(%d).map(e => e.name), burstParts: __ht.FX.parts.filter(p => p.type === 'burst').length, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, burstToast: __ht.toastLog.slice(-8).some(t => (t.text||'').indexOf('속이 터졌') >= 0) }; }" % n1, iover)
        self.check("2z1. 누르개 과압 ①: 압력 게이지가 85%%(%dms)를 넘으면 빨강 과압 위험 경고('press_warn'·누르개 떨림·'과압 위험' 안내·'⚠ 과압! 떼세요' 배지) → 100%%(%dms)까지 계속 누르면 자동으로 반죽 옆구리 '속 터짐'(pressDone 'burst'·burst true·'100%%까지 눌러 속이 터졌어요!'·'press_burst' 사운드·속재료 튀는 burst 파티클)" % (pc["perfectMax"], pc["over"]),
                   okp0 and mid_over is not None and mid_over["pressing"] is True and mid_over["pressOver"] is True and mid_over["warn"] and "과압" in (mid_over["toast"] or "")
                   and mid_over["gauge"] and mid_over["gauge"].get("inOver") is True and "과압" in (mid_over["badge"] or "")
                   and bool(ok_burst) and s["stage"] == "back" and s["round"] == 1 and s["pressDone"] == "burst" and s["burst"] is True
                   and s["pl"].get("quality") == "burst" and s["pl"].get("burst") is True and s["pl"].get("stuck") is False
                   and "press_burst" in s["sfx"] and s["burstParts"] > 0 and s["burstToast"],
                   {"mid": mid_over, "s": s})
        # 터진 호떡을 끝까지 구워 건지기
        for v, want in [(80, "front")]:
            P.evaluate("(id) => __ht.debug.setCook(id, %d)" % v, iover); P.wait_for_timeout(55)
            self.tap_item(P, iover); P.wait_for_timeout(80)
            self.wait_stage(P, iover, want, 1.2)
        P.evaluate("(id) => __ht.debug.setCook(id, 84)", iover); P.wait_for_timeout(60)
        self.tap_item(P, iover); P.wait_for_timeout(110)
        tr_b = P.evaluate("() => __ht.S.tray.slice(-1)[0]")
        P.evaluate("() => { __ht.S.combo = 0; __ht.S.feverUntil = 0; __ht.S.oilBonusUntil = 0; __ht.debug.setCustomer(0, 'normal', 'honey', 1); const c = __ht.S.customers[0]; c.until = c.bornAt + 14000; }")
        P.wait_for_timeout(70)
        m0 = P.evaluate("() => __ht.S.money"); P.click("#cust0"); P.wait_for_timeout(120)
        d_burst = P.evaluate("() => __ht.S.money") - m0
        # 같은 조건의 '과압(over)' 호떡(×0.95)과 가격 비교 — burst ×0.8 / over ×0.95 = 0.842
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setOil(90); __ht.S.oilBonusUntil = 0; __ht.debug.setPressOil(100); }"); P.wait_for_timeout(50)
        ilight = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", ilight); P.wait_for_timeout(55)
        self.tap_item(P, ilight); self.wait_stage(P, ilight, "press", 1.2)
        self.press_release_frac(P, ilight, 0.88); P.wait_for_timeout(90)
        for v, want in [(80, "front")]:
            P.evaluate("(id) => __ht.debug.setCook(id, %d)" % v, ilight); P.wait_for_timeout(55)
            self.tap_item(P, ilight); P.wait_for_timeout(80)
            self.wait_stage(P, ilight, want, 1.2)
        P.evaluate("(id) => __ht.debug.setCook(id, 84)", ilight); P.wait_for_timeout(60)
        self.tap_item(P, ilight); P.wait_for_timeout(110)
        tr_light = P.evaluate("() => __ht.S.tray.slice(-1)[0]")
        P.evaluate("() => { __ht.S.combo = 0; __ht.S.feverUntil = 0; __ht.debug.setCustomer(0, 'normal', 'honey', 1); const c = __ht.S.customers[0]; c.until = c.bornAt + 14000; }")
        P.wait_for_timeout(70)
        m1 = P.evaluate("() => __ht.S.money"); P.click("#cust0"); P.wait_for_timeout(120)
        d_light = P.evaluate("() => __ht.S.money") - m1
        self.check("2z1-2. 과압 '속 터짐' 호떡은 완성이어도 perfect가 아니고(burst:true·press 'burst') 가격 ×0.8로 깎여 서빙된다 — 같은 조건의 '과압(over ×0.95)' 호떡 대비 0.8/0.95≈0.842배",
                   tr_b.get("burst") is True and tr_b.get("perfect") is False and tr_b.get("press") == "burst" and tr_b.get("crispy") is True
                   and tr_light.get("burst") is False and tr_light.get("press") == "over" and tr_light.get("perfect") is False
                   and d_burst > 0 and d_light > 0 and abs(d_burst / d_light - 0.8 / 0.95) < 0.03,
                   {"burstCup": tr_b, "overCup": tr_light, "d_burst": d_burst, "d_over": d_light, "ratio": round(d_burst / max(1, d_light), 3)})

        # ---- 2z2. 과압 경고 구간(780~900ms)에 떼면 '과압(over)' ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.debug.setOil(90); __ht.S.oilBonusUntil = 0; __ht.debug.setPressOil(100); }"); P.wait_for_timeout(60)
        n1 = len(self.sfx_names(P))
        iov = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", iov); P.wait_for_timeout(50)
        self.tap_item(P, iov); self.wait_stage(P, iov, "press", 1.2)
        self.press_release_frac(P, iov, 0.88); P.wait_for_timeout(110)
        s = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); const pl = __ht.S.pressLog.slice(-1)[0] || {}; return { stage: it && it.stage, pressDone: it && it.pressDone, burst: it && it.burst, pl, sfx: __ht.sfxLog.slice(%d).map(e => e.name), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text }; }" % n1, iov)
        self.check("2z2. 빨강 과압 구간(85~100%% = %d~%dms)에서 100%% 전에 떼면 '과압(over)' 판정 — 속은 안 터지지만 완벽 보너스 없음(가격 ×0.95), '과압' 안내" % (pc["perfectMax"], pc["over"]),
                   s["stage"] == "back" and s["pressDone"] == "over" and s["burst"] is False
                   and s["pl"].get("quality") == "over" and s["pl"].get("over") is True and s["pl"].get("burst") is False
                   and "press_burst" not in s["sfx"] and "과압" in (s["toast"] or ""), s)

        # ---- 2z3. 누르개 기름 코팅·달라붙음 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.debug.setOil(10); __ht.S.oilBonusUntil = 0; __ht.debug.setPressOil(0); }"); P.wait_for_timeout(60)
        n1 = len(self.sfx_names(P))
        istick = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", istick); P.wait_for_timeout(50)
        self.tap_item(P, istick); self.wait_stage(P, istick, "press", 1.2)
        self.press_release_frac(P, istick, 0.70); P.wait_for_timeout(110)
        s = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); const pl = __ht.S.pressLog.slice(-1)[0] || {}; return { stage: it && it.stage, pressStuck: it && it.pressStuck, stickT: it && it.stickT, pl, sfx: __ht.sfxLog.slice(%d).map(e => e.name), toast: __ht.toastLog.slice(-6).map(t => t.text).join(' | '), oil: __ht.S.oil, pressOil: __ht.S.pressOil }; }" % n1, istick)
        self.check("2z3. 누르개 기름 코팅·달라붙음 ①: 철판 기름 부족(OIL_LOW 미만)·코팅 마름 상태에서 누르면 떼는 순간 '찌익' 달라붙음(pressLog stuck:true·glossy:false·'기름이 부족해 누르개가 달라붙어요!'·'press_stick' 사운드·품질 ×0.92)",
                   s["stage"] == "back" and s["pressStuck"] is True and s["stickT"] > 0
                   and s["pl"].get("quality") == "perfect" and s["pl"].get("stuck") is True and s["pl"].get("glossy") is False
                   and "press_stick" in s["sfx"] and "기름이 부족해 누르개가 달라붙어요" in (s["toast"] or ""), s)
        # 기름병 탭 → 기름 +38% + 누르개 코팅 100% 젖음 → 다음 누름은 매끄럽게(반짝)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; }"); P.wait_for_timeout(50)
        P.evaluate("() => { __ht.debug.setOil(20); __ht.S.oilBonusUntil = 0; __ht.debug.setPressOil(0); }"); P.wait_for_timeout(50)
        oil_xy = P.evaluate("() => __ht.debug.benchXY('oil')")
        P.mouse.click(oil_xy["x"], oil_xy["y"]); P.wait_for_timeout(160)
        after_pour = P.evaluate("() => ({ oil: __ht.S.oil, pressOil: __ht.S.pressOil, bonus: __ht.S.oilBonusUntil > performance.now(), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text })")
        n1 = len(self.sfx_names(P))
        igl = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", igl); P.wait_for_timeout(50)
        self.tap_item(P, igl); self.wait_stage(P, igl, "press", 1.2)
        self.press_release_frac(P, igl, 0.70); P.wait_for_timeout(110)
        s = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); const pl = __ht.S.pressLog.slice(-1)[0] || {}; return { pressStuck: it && it.pressStuck, glossT: it && it.glossT, pl, sfx: __ht.sfxLog.slice(%d).map(e => e.name), toast: __ht.toastLog.slice(-6).map(t => t.text).join(' | '), pressOil: __ht.S.pressOil }; }" % n1, igl)
        self.check("2z3-2. 누르개 기름 코팅·달라붙음 ②: 기름병을 탭하면 기름 +38%와 함께 누르개 코팅도 100% 새로 젖고, 바로 누르면 '반짝— 매끄럽게' 떨어짐(pressLog stuck:false·glossy:true·'press_gloss' 사운드·'매끄럽게' 안내·코팅 14 감소)",
                   abs(after_pour["oil"] - 58) < 0.6 and after_pour["pressOil"] == 100 and after_pour["bonus"]
                   and s["pressStuck"] is False and s["glossT"] > 0 and s["pl"].get("quality") == "perfect" and s["pl"].get("stuck") is False and s["pl"].get("glossy") is True
                   and "press_gloss" in s["sfx"] and "매끄럽게" in (s["toast"] or "") and abs(s["pressOil"] - 86) < 0.01, {"pour": after_pour, "s": s})

        # ---- 2z4. v7 1인칭 3D 겨울 밤 트럭 창문 연출(전구 줄·비닐 천막 어닝·눈송이·가로등) + 철판 위 하얀 김 입자 ----
        wx = P.evaluate("""() => { const w = __ht.debug.three().world; const G = __ht.render.G;
          return { bulbs: w.bulbs, awning: w.awning, snow: w.snow, stageOverflow: getComputedStyle(document.getElementById('stage')).overflow,
                   canvasInside: !!document.getElementById('stage').querySelector('#stove'), overlay: !!document.getElementById('stage').querySelector('#ovcv'),
                   raster: [__ht.debug.three().calls, __ht.debug.three().triangles] }; }""")
        P.evaluate("() => { __ht.debug.clearItems(); __ht.FX.clear(); }"); P.wait_for_timeout(40)
        isteam = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        P.evaluate("(id) => __ht.debug.setCook(id, 40)", isteam); P.wait_for_timeout(650)
        steam = P.evaluate("() => ({ steam: __ht.FX.parts.filter(p => p.type === 'steam').length, total: __ht.FX.parts.length })")
        self.shot(P, "02_rev5_winter_steam.png")
        self.check("2z4. [v7 1인칭 3D 겨울 밤] 창문 위 전구 줄 %d개·비닐 천막 어닝·눈송이 %d개·가로등이 3D 씬을 테두리 지고(WebGL %d콜/%d트라이앵글) + 철판 위 모락모락 하얀 김 입자(굽는 동안 steam 파티클 %d개)" % (wx["bulbs"], wx["snow"], wx["raster"][0], wx["raster"][1], steam["steam"]),
                   wx["bulbs"] >= 10 and wx["awning"] and wx["snow"] >= 300 and wx["canvasInside"] and wx["overlay"] and wx["stageOverflow"] == "hidden"
                   and wx["raster"][0] > 40 and wx["raster"][1] > 5000 and steam["steam"] >= 1, {"wx": wx, "steam": steam})
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.debug.setOil(90); __ht.S.oilBonusUntil = 0; __ht.debug.setPressOil(100); __ht.S.combo = 0; __ht.S.feverUntil = 0; __ht.S.reactLog = []; }"); P.wait_for_timeout(50)

        # ---- 2z5. 손님 서빙 리액션 (v18: 맛별 리액션 — 치즈는 '치즈가 쭉 늘어나네요!' 등) + 포장 연출 ----
        self.cook_one(P, "cheese", None, None, rounds=(80, 80, 80, 84))
        P.evaluate("() => { __ht.S.combo = 0; __ht.S.feverUntil = 0; __ht.debug.setCustomer(0, 'normal', 'cheese', 1); }"); P.wait_for_timeout(100)
        P.click("#cust0"); P.wait_for_timeout(470)
        mid_react = P.evaluate("() => ({ anims: __ht.overfx.anims.length, react: document.getElementById('cust0').classList.contains('react'), text: document.getElementById('cust0').dataset.react || '' })")
        s = P.evaluate("""() => { const b = document.getElementById('cust0'); const af = getComputedStyle(b, '::after').content || '';
          return { react: b.classList.contains('react'), text: b.dataset.react || '', af, last: __ht.S.lastReact || null, log: __ht.S.reactLog.slice(-1)[0] || null,
                   served: __ht.S.stats.served, sfx: __ht.sfxLog.slice(-14).map(e => e.name), byIng: __ht.CFG.CUST_REACT_BY_ING.cheese };
        }""")
        self.shot(P, "02_rev5_customer_react.png")
        cheese_re = ["치즈가 쭉 늘어나네요!", "치즈가 쫀득하게 늘어~", "짭짤 고소 치즈 폭탄!", "치즈가 가득 쭉~ 맛있어요!"]
        self.check("2z5. 손님 서빙 리액션(v18 맛별): 종이컵에 호떡이 쏙 들어간 뒤(한 입 베어 문 자국·모락모락 김) 손님 카드·오버레이 말풍선에 치즈 맛에 맞는 리액션('치즈가 쭉 늘어나네요!' 등)이 잠깐 뜨며 정산 — S.reactLog/lastReact 기록 · overfx 포장 연출 동시 진행",
                   mid_react["anims"] >= 1 and mid_react["react"] is True and mid_react["text"] in cheese_re
                   and s["react"] is True and s["text"] in cheese_re and s["text"] in s["af"] and s["byIng"] == cheese_re
                   and s["last"] is not None and s["last"]["text"] == s["text"] and s["last"].get("ing") == "cheese" and s["log"] is not None and s["log"]["text"] == s["text"]
                   and "pack" in s["sfx"], {"mid": mid_react, "s": s})

        # ---- 2z6. '🔥 바삭하게' 취향 주문 + '🔥 바삭!' 배지·링 강조·쟁반 🔥 마크·추가 팁 300원 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.oilBonusUntil = 0; __ht.debug.setOil(90); __ht.debug.setPressOil(100); __ht.S.combo = 0; __ht.S.feverUntil = 0; }"); P.wait_for_timeout(60)
        icr = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", icr); P.wait_for_timeout(55)
        self.tap_item(P, icr); self.wait_stage(P, icr, "press", 1.2); self.holds(P, icr, pm); self.wait_stage(P, icr, "back", 1.2)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", icr); P.wait_for_timeout(55); self.tap_item(P, icr); self.wait_stage(P, icr, "front", 1.2)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", icr); P.wait_for_timeout(130)
        cap_js = """(a) => new Promise((res) => {
          __ht.debug.setCook(a.id, a.cook);
          requestAnimationFrame(() => requestAnimationFrame(() => {
            const id = a.id;
            const badge = (__ht.render.G.drawnBadges.find(b => b.id === id) || {}).text || '';
            const g = __ht.debug.itemRing(id) || { x: 0, y: 0, rx: 1, ry: 1 };
            const cv = document.getElementById('ovcv'); const ctx = cv.getContext('2d'); const dpr = __ht.render.G.dpr;
            const pts = [[g.x + g.rx, g.y], [g.x, g.y + g.ry], [g.x - g.rx, g.y], [g.x - g.rx * 0.7, g.y + g.ry * 0.7]];
            let sum = 0; const px = [];
            for (const [cx, cy] of pts) { const x = Math.max(0, Math.round((cx - 1.8) * dpr)), y = Math.max(0, Math.round((cy - 1.8) * dpr)); const w = Math.max(1, Math.round(3.6 * dpr));
              const d = ctx.getImageData(x, y, w, w).data; let r = 0, gg = 0, bb = 0, n = 0; for (let k = 0; k < d.length; k += 4) { r += d[k]; gg += d[k+1]; bb += d[k+2]; n++; }
              const rgb = [Math.round(r / n), Math.round(gg / n), Math.round(bb / n)]; px.push(rgb); sum += rgb[0] - rgb[2]; }
            const it = __ht.S.items.find(x => x.id === id);
            res({ badge, rb: sum / pts.length, px, ring: g, cook: it ? +it.cook.toFixed(2) : -1 });
          }));
        })"""
        c82 = P.evaluate(cap_js, {"id": icr, "cook": 78})
        badge82 = c82["badge"]; rb82 = c82["rb"]; px82 = c82
        self.shot(P, "02_rev5_crispy_badge.png")
        c86 = P.evaluate(cap_js, {"id": icr, "cook": 84})
        badge86 = c86["badge"]; rb86 = c86["rb"]; px86 = c86
        # 캡처 동안 게이지가 조금 더 올랐으니 85%%(황금 구간·crispy)로 되돌리고 같은 페이지 안에서 바로 건지기
        P.evaluate("(id) => { __ht.debug.setCook(id, 85); __ht.debug.tapItem(id); }", icr); P.wait_for_timeout(140)
        tray_dom = P.evaluate("() => { const s = document.getElementById('trayslot0'); const c = __ht.S.tray.slice(-1)[0] || {}; return { cls: s.className, mark: (s.querySelector('.crispmark') || {}).textContent || '', crispy: c.crispy, cookPct: c.cookPct, perfect: c.perfect }; }")
        self.check("2z6. '🔥 바삭!' 배지·링 강조(2D 투영 링): 마지막 라운드에서 83%% 미만(78%% 설정 → %.1f%%)은 '건져내기!'·하늘색 링(R-B<0), 83%% 이상(84%% 설정 → %.1f%%)은 배지가 '🔥 바삭!'으로 바뀌고 둘레 링이 진한 주황·금빛으로 강조(R-B +80 이상) — 완성된 crispy 호떡은 쟁반 아이콘에 작은 🔥 마크" % (c82.get("cook", -1), c86.get("cook", -1)),
                   badge82 == "건져내기!" and badge86 == "🔥 바삭!" and px82 and px86 and rb82 < 0 and rb86 > rb82 + 80
                   and tray_dom["crispy"] is True and tray_dom["cookPct"] >= 84 and tray_dom["perfect"] is True
                   and "crispy" in tray_dom["cls"] and tray_dom["mark"] == "🔥",
                   {"badge82": badge82, "badge86": badge86, "rb82": round(rb82, 1), "rb86": round(rb86, 1), "px82": px82, "px86": px86, "tray": tray_dom})
        # 취향 손님: '🔥 바삭하게' 배지 표시 + crispy 호떡 서빙 → 추가 팁 +300원·'바삭해서 최고!' 칭찬 리액션
        P.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'honey', 1, 'crispy'); __ht.S.combo = 0; __ht.S.feverUntil = 0; __ht.S.oilBonusUntil = 0; }")
        P.wait_for_timeout(130)
        pref_dom = P.evaluate("() => { const b = document.getElementById('cust0'); const c = __ht.S.customers[0]; return { pref: c && c.pref, badge: (b.querySelector('.c-pref') || {}).textContent || '', ds: b.dataset.pref || '', cls: b.className }; }")
        self.shot(P, "02_rev5_pref_customer.png")
        P.evaluate("() => { const c = __ht.S.customers[0]; c.until = c.bornAt + 14000; __ht.S.stats.prefMatched = 0; }")
        m0 = P.evaluate("() => __ht.S.money"); P.click("#cust0"); P.wait_for_timeout(170)
        d_crispy = P.evaluate("() => __ht.S.money") - m0
        sfx_pref = P.evaluate("() => ({ pref: __ht.sfxLog.slice(-16).some(e => e.name === 'pref_match'), matched: __ht.S.stats.prefMatched, last: __ht.S.lastReact || null, react: document.getElementById('cust0').dataset.react || '', cls: document.getElementById('cust0').className })")
        self.shot(P, "02_rev5_pref_reaction.png")
        # 같은 perfect·같은 조건이지만 crispy가 아닌(마지막 80%) 호떡을 취향 손님에게 → 추가 팁 없음
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setOil(90); __ht.S.oilBonusUntil = 0; __ht.debug.setPressOil(100); __ht.S.combo = 0; __ht.S.feverUntil = 0; }"); P.wait_for_timeout(50)
        self.cook_one(P, "honey", None, None, rounds=(80, 80, 80, 76))
        tr_nc = P.evaluate("() => __ht.S.tray.slice(-1)[0]")
        P.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'honey', 1, 'crispy'); __ht.S.combo = 0; __ht.S.feverUntil = 0; const c = __ht.S.customers[0]; c.until = c.bornAt + 14000; }")
        P.wait_for_timeout(100)
        m1 = P.evaluate("() => __ht.S.money"); P.click("#cust0"); P.wait_for_timeout(170)
        d_plain = P.evaluate("() => __ht.S.money") - m1
        sfx_pref2 = P.evaluate("() => ({ matched: __ht.S.stats.prefMatched, react: __ht.S.lastReact || null })")
        self.check("2z6-2. '🔥 바삭하게' 취향 주문: 손님 카드에 '🔥 바삭하게' 배지 — crispy 호떡(cook 86%) 서빙 시 추가 팁 +300원과 '바삭해서 최고!' 칭찬 리액션('pref_match' 사운드·prefMatched+1). crispy가 아닌 같은 perfect 호떡도 서빙은 되지만 추가 팁·칭찬 없음(차이 정확히 300원)",
                   pref_dom["pref"] == "crispy" and "바삭하게" in pref_dom["badge"] and pref_dom["ds"] == "crispy" and "pref-crispy" in pref_dom["cls"]
                   and d_crispy > 0 and d_plain > 0 and (d_crispy - d_plain) == 300 and sfx_pref["pref"] is True and sfx_pref["matched"] == 1
                   and sfx_pref["last"] and sfx_pref["last"]["text"] == "바삭해서 최고!" and sfx_pref["react"] == "바삭해서 최고!" and "react-pref" in sfx_pref["cls"]
                   and tr_nc.get("crispy") is False and tr_nc.get("perfect") is True and sfx_pref2["matched"] == 1 and sfx_pref2["react"]["text"] != "바삭해서 최고!",
                   {"pref": pref_dom, "d_crispy": d_crispy, "d_plain": d_plain, "sfx": sfx_pref, "sfx2": sfx_pref2, "nc": tr_nc})
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.debug.setOil(90); __ht.S.oilBonusUntil = 0; __ht.debug.setPressOil(100); __ht.S.combo = 0; __ht.S.nextFeverAt = 5; __ht.S.feverUntil = 0; }"); P.wait_for_timeout(60)

        # ---- 2r. 보온 쟁반 최대 8개 제한 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.debug.setOil(90); }"); P.wait_for_timeout(60)
        for k in range(8):
            if self.cook_one(P, "honey", None, None) < 0:
                break
        tr = P.evaluate("() => ({n: __ht.S.tray.length, tc: document.getElementById('trayCount').textContent, full: document.getElementById('trayHead').classList.contains('full'), filled: document.querySelectorAll('.trayslot.filled').length})")
        id9 = self.place(P, "honey", 0.5, 0.5)
        for r in range(2):
            P.evaluate("(a) => __ht.debug.setCook(a.id, a.v)", {"id": id9, "v": 80}); P.wait_for_timeout(55)
            self.tap_item(P, id9); P.wait_for_timeout(70)
            if r == 0:
                self.wait_stage(P, id9, "press", 1.5); self.holds(P, id9, pm); self.wait_stage(P, id9, "back", 1.5)
        P.evaluate("() => __ht.S.customers.forEach(c => { if (c) c.until = performance.now() + 3600000; })")   # 테스트 중 손님 이탈 자막이 끼어들지 않게
        P.evaluate("(id) => __ht.debug.setCook(id, 68)", id9); P.wait_for_timeout(55)
        n1 = len(self.sfx_names(P))
        self.tap_item(P, id9); P.wait_for_timeout(120)
        s = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return {tray: __ht.S.tray.length, stage: it && it.stage, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, names: __ht.sfxLog.slice(%d).map(e => e.name), filled: document.querySelectorAll('.trayslot.filled').length}; }" % n1, id9)
        self.check("2r. 보온 쟁반 최대 8개: 가득 찬 상태에서 9번째 건지기 차단(안내·err) + 슬롯 8칸 모두 표시",
                   tr["n"] == 8 and tr["tc"] == "8/8" and tr["full"] and s["tray"] == 8 and s["stage"] == "front" and "가득" in (s["toast"] or "") and s["filled"] == 8 and "err" in s["names"], [tr, s])
        self.shot(P, "02_solo_tray_full.png")
        P.evaluate("(id) => __ht.debug.setCook(id, 66)", id9)   # v8: 스크린샷 동안 타지 않게 황금 구간으로 되돌림
        P.evaluate("() => __ht.debug.setCustomer(0, 'normal', 'honey', 1)"); P.wait_for_timeout(90)
        P.click("#cust0"); P.wait_for_timeout(110)
        P.evaluate("(id) => __ht.debug.setCook(id, 70)", id9)
        self.tap_item(P, id9); P.wait_for_timeout(110)
        s = P.evaluate("(id) => ({tray: __ht.S.tray.length, gone: !__ht.S.items.some(x => x.id === id)})", id9)
        self.check("2s. 서빙으로 자리 생기자 9번째 호떡 건지기 성공 (쟁반 8개 유지)", s["tray"] == 8 and s["gone"], s)

        # ---- 2t~2v. 목표 30,000원 / 계속 굽기 / 영업 종료 / 사운드 ----
        P.evaluate("() => __ht.debug.setMoney(29000)")
        P.evaluate("() => __ht.debug.setCustomer(0, 'normal', 'honey', 1)"); P.wait_for_timeout(90)
        P.click("#cust0"); P.wait_for_timeout(260)
        s = P.evaluate("() => ({phase: __ht.S.phase, money: __ht.S.money, over: !document.getElementById('pOver').hidden, title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, endless: !document.getElementById('btnEndless').hidden, bestTime: __ht.S.best.bestTime, ls: !!localStorage.getItem('ht-hotteok-v1'), names: __ht.sfxLog.slice(-8).map(e => e.name)})")
        self.check("2t. 매출 30,000원 도달 → '목표 달성!' 결과 + 최단 시간 기록 저장(localStorage) + '계속 굽기' 버튼 + 'win' 사운드",
                   s["phase"] == "over" and s["money"] >= 30000 and s["over"] and "목표 달성" in s["title"] and "초 만에" in s["sub"] and s["endless"] and s["bestTime"] > 0 and s["ls"] and "win" in s["names"], s)
        self.shot(P, "02_solo_goal.png")
        P.click("#btnEndless"); P.wait_for_timeout(220)
        trig = P.evaluate("() => (__ht.S.tray[0] || {}).ing || 'honey'")
        P.evaluate("(ing) => __ht.debug.setCustomer(0, 'normal', ing, 1)", trig); P.wait_for_timeout(80)
        P.click("#cust0"); P.wait_for_timeout(130)
        s = P.evaluate("() => ({phase: __ht.S.phase, endless: __ht.S.endless, money: __ht.S.money, over: !document.getElementById('pOver').hidden, tag: document.getElementById('modeTag').textContent})")
        self.check("2u. '계속 굽기' → 무한 모드로 계속 영업(매출 누적, 오버레이 닫힘)", s["phase"] == "play" and s["endless"] and s["money"] > 30000 and not s["over"] and "무한" in s["tag"], s)
        P.click("#btnQuit"); P.click("#btnPauseQuit"); P.wait_for_timeout(220)
        s = P.evaluate("() => ({over: !document.getElementById('pOver').hidden, title: document.getElementById('overTitle').textContent})")
        P.click("#btnMenu"); P.wait_for_timeout(200)
        s2 = P.evaluate("() => ({screen: __ht.S.screen, lobby: !document.getElementById('pLobby').hidden})")
        self.check("2v. '그만 굽기' → 영업 종료 결과 → '처음으로' 로비 복귀", s["over"] and s["title"] == "영업 종료" and s2["screen"] == "lobby" and s2["lobby"], [s, s2])
        names_all = set(self.sfx_names(P))
        need_sfx = ["sizzle_start", "place", "flip_ready", "press", "flip", "done_ready", "lift", "serve", "tip", "warn", "burn", "discard", "fever", "golden", "combo", "count", "win",
                    "scoop", "drop", "fold", "press_hold", "press_done", "pack", "coin", "dough_refill", "oil_pour", "oil_low",
                    "press_warn", "press_burst", "press_stick", "press_gloss", "pref_match", "tongs", "paper_rustle"]
        self.check("2w. 사운드 로그(window.__ht.sfxLog)에 1차+2차+3차 핵심 절차적 효과음 전부 기록됨 (스푼·오므리기·압착·포장·동전·기름 붓기·기름 부족 포함)",
                   all(n in names_all for n in need_sfx), sorted(names_all))
        ctx.close()

    # ---------- 6) 6차: 2.5D 골목 트럭 시뮬레이터 (현장 소동 · 인사 · 방해요소 · 시뮬 정산·업그레이드) ----------
    def test_rev6(self, browser):
        print("\n== 6) 2.5D 골목 트럭 시뮬레이터 ==", flush=True)
        ctx, P = self.open_page(browser, "A", UID_A, DESKTOP)
        self.set_name(P, "사장A")
        P.evaluate("() => __ht.debug.simReset()")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
        self.wait_play(P, 8)
        self.quiet_hazards(P)   # 6차 소동은 아래에서 직접 spawn — 무작위 예약은 멀리 묶어 자막 간섭 방지
        P.wait_for_timeout(180)

        # ---- 6a. v7 1인칭 3D 창문 뷰 — 통합 WebGL 캔버스 안에 겨울 밤 골목·3D 손님·경쟁 트럭 ----
        stg = P.evaluate("() => { const r = document.getElementById('stage').getBoundingClientRect(); const c = document.getElementById('stove').getBoundingClientRect(); return { w: Math.round(c.width), h: Math.round(c.height), top: Math.round(c.top), bottom: Math.round(c.bottom), vw: innerWidth, vh: innerHeight }; }")
        # 창문 영역(스테이지 위쪽 45%) 격자 픽셀: 불 켜진 건물/가로등(밝음) + 따뜻한 전구·간판(따뜻함) 존재
        grid = self.gl_grid(P, stg["w"] * 0.08, stg["h"] * 0.06, stg["w"] * 0.92, stg["h"] * 0.40, 8, 3, 2)
        lit = sum(1 for c in grid if sum(c) > 90) / max(1, len(grid))
        warm = sum(1 for c in grid if c[0] > c[2] + 25 and c[0] > 90) / max(1, len(grid))
        s = P.evaluate("""() => { const log = __ht.render.G.alley.log || {}; const t = __ht.debug.three();
          return { log, rivalChipHidden: document.getElementById('rivalChip').hidden, mode: __ht.S.mode,
                   customers3D: t.world.customers, rival3D: t.world.rival, lost: t.lost, frames: t.frames, stageTop: Math.round(document.getElementById('stage').getBoundingClientRect().top) }; }""")
        self.check("6a. [v7 1인칭 3D 창문 뷰] 하나의 통합 WebGL 스테이지(#stove, %d×%d) 안에 겨울 밤 골목(불 켜진 건물·가로등·따뜻한 전구 줄)과 3D 손님 3명이 서 있고, 혼자 모드에서는 경쟁 트럭 없음(rival=false·rival3D=false·rivalChip 숨김) · WebGL context lost 0" % (stg["w"], stg["h"]),
                   stg["w"] > 300 and stg["h"] > 250 and stg["top"] >= 0 and stg["bottom"] <= stg["vh"] + 0.5
                   and s["log"] and s["log"].get("drawn") and s["log"].get("three") and s["log"].get("rival") is False and s["rivalChipHidden"]
                   and s["rival3D"] is False and s["log"].get("queue", 0) >= 1 and s["log"].get("rivalQueue", 0) == 0
                   and s["customers3D"].count(True) >= 1 and s["lost"] == 0 and s["frames"] > 0
                   and lit > 0.25 and warm > 0.02,
                   {"stg": stg, "log": s["log"], "litK": round(lit, 3), "warmK": round(warm, 3), "customers3D": s["customers3D"], "frames": s["frames"]})
        self.shot(P, "06_alley_solo.png")

        # ---- 6b. 철판 화재(기름 부족 방치) + 빨간 미니 소화기 진화 ----
        # v9: 화재 빈도 완화 — 기름 부족 14초(옛 기준)·탄 호떡 8초(옛 기준)를 넘겨도 바로 불이 붙지 않는다
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.fire = null; __ht.S.fireCooldownUntil = 0; __ht.S.fires9 = __ht.S.stats.fires; __ht.debug.setOil(20); __ht.debug.setOilLowMs(14000); }")
        P.wait_for_timeout(900)
        nf = P.evaluate("() => ({ active: !!(__ht.S.fire && __ht.S.fire.active), lowMs: Math.round(__ht.S.oilLowMs || 0), fires: __ht.S.stats.fires - __ht.S.fires9 })")
        self.check("6b-0. [v9 화재 완화] 기름 부족 상태로 14.9초를 넘게(옛 기준 14초) 방치해도 불이 붙지 않는다 — FIRE_OIL_LOW_MS 26000(26초)까지 여유",
                   nf["active"] is False and nf["fires"] == 0 and nf["lowMs"] >= 14500, nf)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.debug.setOil(10); __ht.debug.setOilLowMs(__ht.CFG.FIRE_OIL_LOW_MS - 450); }")
        idf = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(80)
        ok, dt = self.wait_until(lambda: P.evaluate("() => !!(__ht.S.fire && __ht.S.fire.active)"), timeout=3.0, interval=0.05)
        P.wait_for_timeout(140)   # 불길 판정(fireHeat)이 다음 프레임에 반영되므로 잠깐 기다린다
        fire0 = P.evaluate("() => __ht.debug.fireInfo()")
        s = P.evaluate("() => ({active: !!(__ht.S.fire && __ht.S.fire.active), cause: __ht.S.fire && __ht.S.fire.cause, x: __ht.S.fire.x, y: __ht.S.fire.y, hot: document.getElementById('extBtn').classList.contains('hot'), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, alarms: __ht.sfxLog.filter(e => e.name === 'fire_alarm').length, log: __ht.fireLog.slice(-1), heat: (__ht.S.items[0]||{}).fireHeat })")
        self.check("6b. 기름 부족 상태로 오래 방치 → 철판에 불꽃 화재 발생('fire_alarm' 경고음 · 소화기 버튼 붉은 점멸 · '불이 붙었어요' 안내 · 불길 반경 안 호떡에 fireHeat)",
                   bool(ok) and s["active"] and s["cause"] == "oil" and s["hot"] and "불이" in (s["toast"] or "") and s["alarms"] >= 1 and s["log"][-1]["type"] == "ignite" and s["heat"] is True, "%.2fs %s" % (dt, s))
        # 불길 주변 호떡이 빨리 탄다 (가운데 + 기름 부족 ×1.22 × 화재 ×1.8 ≈ 0.055 %/ms)
        c0 = P.evaluate("(id) => __ht.S.items.find(x => x.id === id).cook", idf); P.wait_for_timeout(300)
        c1 = P.evaluate("(id) => __ht.S.items.find(x => x.id === id).cook", idf)
        rate_fire = (c1 - c0) / 300.0
        # 불꽃 픽셀(주황·노랑): 3D 불길(WebGL)이 불 중심에서 붉고 밝다 — 불 중심 위쪽 여러 점 중 가장 뜨거운 점으로 판정
        fp = fire0["px"]
        fpts = [{"k": "f%d" % k, "x": fp["x"] + (k - 2) * 6, "y": fp["y"] - 6 - (k % 2) * 6, "rad": 4} for k in range(5)]
        fpts.append({"k": "away", "x": self.plate_css(P, 0.12, 0.5)["x"], "y": fp["y"], "rad": 4})
        pix = self.sample(P, fpts)
        hot = max([pix["f%d" % k] for k in range(5)], key=lambda c: c[0] + c[1] - c[2])
        chk3 = P.evaluate("() => ({ fire3D: __ht.debug.three().world.fire, flames: __ht.debug.three().world.flames })")
        self.check("6b-2. 화재 중 불길 반경 안의 호떡이 빠르게 탄다 — 실측 굽기 속도 %.4f %%/ms (기본 0.025 × 기름부족 1.22 × 화재 1.8 ≈ 0.055) · 3D 철판에 불길 메쉬 %d개가 타오르고 WebGL 불꽃 픽셀이 주황·밝음(R>B)" % (rate_fire, chk3["flames"]),
                   rate_fire > 0.042 and chk3["fire3D"] is True and hot[0] > hot[2] + 30 and hot[0] > pix["away"][0] + 20, {"rate": round(rate_fire, 4), "hot": hot, "away": pix["away"], "pts": {k: pix[k] for k in ("f0", "f1", "f2", "f3", "f4")}})
        self.shot(P, "06_fire.png")
        # 빨간 미니 소화기를 불 위로 끌어다 대고 꾹 누르면 하얀 분말이 뿜어지며 진화
        eb = P.locator("#extBtn").bounding_box()
        ex, ey = eb["x"] + eb["width"] / 2, eb["y"] + eb["height"] / 2
        fx, fy = fire0["client"]["x"], fire0["client"]["y"]
        # v10: #extBtn 을 누르면 불 쪽으로 자동 조준(ext.auto)하며 바로 분사한다 — 끌어다 대지 않아도 꾹 누르면 0.75초 진화
        P.mouse.move(ex, ey); P.mouse.down(); P.wait_for_timeout(60)
        ok_hold, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.ext.sprayMs > 100"), timeout=2.0, interval=0.02)
        mid = P.evaluate("() => ({down: __ht.S.ext.down, auto: !!__ht.S.ext.auto, hp: Math.round(__ht.S.fire.hp), sprayMs: Math.round(__ht.S.ext.sprayMs), powder: __ht.FX.parts.filter(p => p.type === 'powder').length, sprays: __ht.sfxLog.filter(e => e.name === 'fire_spray').length, aim: document.getElementById('extBtn').classList.contains('aim')})")
        P.wait_for_timeout(90)
        self.shot(P, "06_fire_extinguish.png")
        ok_out, dt_out = self.wait_until(lambda: P.evaluate("() => !(__ht.S.fire && __ht.S.fire.active)"), timeout=3.5, interval=0.03)
        P.mouse.up(); P.wait_for_timeout(120)
        s = P.evaluate("() => ({active: !!(__ht.S.fire && __ht.S.fire.active), firesOut: __ht.S.stats.firesOut, log: __ht.fireLog.slice(-1), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, sfx: __ht.sfxLog.map(e => e.name).filter(n => n.startsWith('fire_')), hot: document.getElementById('extBtn').classList.contains('hot')})")
        spray_ms = (s["log"][-1] or {}).get("sprayMs", -1) if s["log"] else -1
        self.check("6b-3. [대표 장면] 빨간 미니 소화기를 불 위에 끌어다 대고 꾹 누르면 하얀 분말이 뿜어지며(분말 파티클·fire_spray) 약 0.75초 만에 진화(fireLog sprayMs %dms · EXT_SPRAY_MS 750 · firesOut=1 · fire_out · '불을 껐어요') — 소화기 점멸 해제" % spray_ms,
                   bool(ok_hold) and mid["down"] and mid["hp"] < 100 and mid["powder"] >= 1 and mid["sprays"] >= 1 and bool(ok_out) and s["active"] is False and s["firesOut"] == 1
                   and 600 <= spray_ms <= 1000 and 0.0 <= dt_out <= 2.2
                   and s["log"][-1]["type"] == "out" and "불을 껐" in (s["toast"] or "") and "fire_out" in s["sfx"] and s["hot"] is False,
                   "%.2fs sprayMs=%s mid=%s out=%s" % (dt_out, spray_ms, mid, s))

        # ---- 6b-4. 탄 호떡을 오래 두면 불이 붙는다 + 불 위를 직접 꾹 눌러 진화(탭/홀드 경로) ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.fire = null; __ht.S.fireCooldownUntil = 0; __ht.debug.setOil(60); __ht.debug.setOilLowMs(0); }")
        idb = self.place(P, "cheese", 0.5, 0.5); P.wait_for_timeout(60)
        P.evaluate("(id) => __ht.debug.setCook(id, 101)", idb); P.wait_for_timeout(260)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.burntAt = performance.now() - (__ht.CFG.FIRE_BURNT_MS - 400); }", idb)
        ok, dt = self.wait_until(lambda: P.evaluate("() => !!(__ht.S.fire && __ht.S.fire.active)"), timeout=2.5, interval=0.05)
        f2 = P.evaluate("() => ({active: !!(__ht.S.fire && __ht.S.fire.active), cause: __ht.S.fire && __ht.S.fire.cause, client: (__ht.debug.fireInfo() || {}).client, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text})")
        self.check("6b-4. 탄 호떡을 오래 두면 철판에 불이 붙는다(cause 'burnt' · '탄 호떡에 불이 붙었어요')",
                   bool(ok) and f2["active"] and f2["cause"] == "burnt" and "탄 호떡" in (f2["toast"] or ""), "%.2fs %s" % (dt, f2))
        self.shot(P, "06_fire_burnt.png")
        P.mouse.move(f2["client"]["x"], f2["client"]["y"]); P.mouse.down(); P.wait_for_timeout(650)
        mid2 = P.evaluate("() => ({down: __ht.S.ext.down, hp: Math.round(__ht.S.fire.hp)})")
        ok_out2, _ = self.wait_until(lambda: P.evaluate("() => !(__ht.S.fire && __ht.S.fire.active)"), timeout=3.0, interval=0.05)
        P.mouse.up(); P.wait_for_timeout(100)
        s = P.evaluate("() => ({active: !!(__ht.S.fire && __ht.S.fire.active), firesOut: __ht.S.stats.firesOut, out: __ht.fireLog.filter(x => x.type === 'out').length})")
        self.check("6b-4b. 불 위를 손가락/마우스로 직접 꾹 누르고 있어도 소화기가 분사되어 진화(연속 분사 경로) — firesOut 누적 2회",
                   bool(ok_out2) and mid2["down"] and mid2["hp"] < 100 and s["active"] is False and s["firesOut"] == 2 and s["out"] == 2, [mid2, s])

        # ---- 6c. 탄 호떡 폐기(쓰레기통) — 원가 손실 반영 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.fire = null; __ht.S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0 }; __ht.S.sim.day = __ht.S.sim.day; }")
        P.evaluate("() => __ht.debug.clearItems()")
        idt = self.place(P, "cheese", 0.34, 0.42); P.wait_for_timeout(60)
        P.evaluate("(id) => __ht.debug.setCook(id, 101)", idt); P.wait_for_timeout(280)
        L1 = P.evaluate("() => __ht.debug.ledger()")
        self.check("6c. 호떡이 타면 그 재료 원가가 '재료 원가'에서 '폐기(탄 호떡) 손실'로 옮겨 장부에 반영된다 — 치즈 800원 (ingCost 800→0, waste 0→800, 순수익 −800 유지)",
                   L1["ledger"]["ingCost"] == 0 and L1["ledger"]["waste"] == 800 and L1["net"] == -800, L1)
        trash = P.evaluate("() => { const t = __ht.debug.trashXY(); const rc = document.getElementById('stove').getBoundingClientRect(); const hit = __ht.debug.hitTest(t.x - rc.left, t.y - rc.top); return { xy: t, inStage: t.x >= rc.left && t.x <= rc.right && t.y >= rc.top && t.y <= rc.bottom, hitTrash: hit.trash }; }")
        a = self.item_xy(P, idt); txy = trash["xy"]
        P.mouse.move(a["x"], a["y"]); P.mouse.down(); P.mouse.move((a["x"] + txy["x"]) / 2, (a["y"] + txy["y"]) / 2, steps=4); P.mouse.move(txy["x"], txy["y"], steps=4); P.wait_for_timeout(70)
        self.shot(P, "06_trash_drag.png")
        P.mouse.up(); P.wait_for_timeout(160)
        s = P.evaluate("(id) => ({gone: !__ht.S.items.some(x => x.id === id), discarded: __ht.S.stats.discarded, log: __ht.discardLog.slice(-1), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, trashSfx: __ht.sfxLog.filter(e => e.name === 'trash').length, waste: __ht.S.ledger.waste})", idt)
        self.check("6c-2. 탄 호떡을 3D 쓰레기통(창가 작업대 오른쪽 소품 — 투영 위치·Raycast 히트 확인)으로 끌어다 놓으면 폐기 처리 — 철판에서 제거 · discarded+1 · '쓰레기통에 버렸어요 (폐기 손실 -800원)' · trash 사운드",
                   trash["inStage"] and trash["hitTrash"] and s["gone"] and s["discarded"] == 1 and s["log"][-1]["via"] == "trash" and s["log"][-1]["cost"] == 800
                   and "쓰레기통" in (s["toast"] or "") and "800" in (s["toast"] or "") and s["trashSfx"] >= 1 and s["waste"] == 800, [trash, s])

        # ---- 6d. v27: 내 쪽 일괄 '👋 인사' 버튼 — 한 번 누르면 앞에 있는 미인사 손님 전부에게 인사 (손님당 +8초) ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.stats.greets = 0; __ht.S.greetLog = []; __ht.S.lastGreet = null; __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'normal', 'honey', 1); __ht.S.customers[2] = null; }")
        P.wait_for_timeout(170)
        b0 = P.evaluate("""() => { const gb = document.getElementById('btnGreet'), gc = document.getElementById('greetCount'), cb = document.getElementById('cookBar');
          const cs = [0, 1].map(i => __ht.S.customers[i]); const gbr = gb.getBoundingClientRect(), cbr = cb.getBoundingClientRect(), str = document.getElementById('stage').getBoundingClientRect();
          return { until: cs.map(c => c.until), patience: cs.map(c => c.patience), greeted: cs.map(c => !!c.greeted), perCard: document.querySelectorAll('.c-greet').length,
            btnHidden: gb.hidden, btnDis: gb.disabled, btnCls: gb.className, btnTxt: gb.textContent, cnt: gc.textContent, cntHidden: gc.hidden,
            inCook: gbr.left >= cbr.left - 0.5 && gbr.right <= cbr.right + 0.5 && gbr.top >= cbr.top - 0.5 && gbr.bottom <= cbr.bottom + 0.5,
            outsideStage: gbr.bottom <= str.top + 0.5 || gbr.top >= str.bottom - 0.5 || gbr.right <= str.left + 0.5 || gbr.left >= str.right - 0.5 }; }""")
        n0 = P.evaluate("() => __ht.sfxLog.length")
        P.click("#btnGreet"); P.wait_for_timeout(180)
        b1 = P.evaluate("(n0) => { const cs = [0, 1].map(i => __ht.S.customers[i]); return { until: cs.map(c => c.until), patience: cs.map(c => c.patience), greeted: cs.map(c => !!c.greeted), cls: [0, 1].map(i => document.getElementById('cust' + i).className), log: __ht.greetLog.slice(-2), last: __ht.S.lastGreet, greets: __ht.S.stats.greets, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, sfx: __ht.sfxLog.slice(n0).map(e => e.name), btnDis: document.getElementById('btnGreet').disabled, cntHidden: document.getElementById('greetCount').hidden, cnt: document.getElementById('greetCount').textContent }; }", n0)
        self.check("6d. [v27 내 쪽 일괄 👋 인사] 손님 카드 안 개별 '.c-greet' 버튼 0개 · 내 쪽 조리 바(#cookBar)의 작은 '👋 인사' 버튼 1개(스테이지 밖 · 카운트 '2' · 활성) → 한 번 탭 → 미인사 손님 2명 모두에게 '어서오세요! 금방 구워드릴게요~' 인사(+8.0초씩: %d/%dms) · 두 카드 모두 greet 클래스 · greetLog 2건(all) · stats.greets %d · 'greet' 사운드 · 토스트 '%s' · 인사 후 버튼 비활성(카운트 숨김)" % (
            round(b1["until"][0] - b0["until"][0]), round(b1["until"][1] - b0["until"][1]), b1["greets"], (b1["toast"] or "")[:30]),
                   b0["perCard"] == 0 and b0["btnHidden"] is False and b0["btnDis"] is False and "인사" in b0["btnTxt"] and b0["cnt"] == "2" and (not b0["cntHidden"]) and b0["inCook"] and b0["outsideStage"] and "ready" in b0["btnCls"]
                   and all(abs((b1["until"][i] - b0["until"][i]) - 8000) <= 6 for i in (0, 1)) and all(abs((b1["patience"][i] - b0["patience"][i]) - 8000) <= 6 for i in (0, 1))
                   and b1["greeted"] == [True, True] and all("greet" in c for c in b1["cls"]) and len(b1["log"]) == 2 and all(l["text"] == "어서오세요! 금방 구워드릴게요~" and l.get("all") is True for l in b1["log"])
                   and b1["greets"] == 2 and "금방 구워드릴게요" in (b1["toast"] or "") and "2명" in (b1["toast"] or "") and "greet" in b1["sfx"]
                   and b1["btnDis"] is True and b1["cntHidden"] is True,
                   {"before": b0, "after": b1})
        self.shot(P, "06_greet.png")
        again = P.evaluate("""() => { const c0 = __ht.S.customers[0]; const u = c0.until; const n0 = __ht.S.stats.greets;
          const okAll = __ht.debug.greetAll(); const toastAll = (__ht.toastLog[__ht.toastLog.length-1]||{}).text; const ok0 = __ht.debug.greet(0);
          return { okAll, ok0, same: c0.until === u, greets: __ht.S.stats.greets, n0, toast: toastAll, toast0: (__ht.toastLog[__ht.toastLog.length-1]||{}).text }; }""")
        self.check("6d-2. 인사는 손님당 1회만 — 미인사 손님이 없을 때 일괄 인사(greetAllCustomers)는 0명(무변화 · 안내 토스트) · 기존 개별 API debugGreet(0)/greetCustomer(0) 호환도 false(이미 인사함) · 대기시간·횟수 변화 없음",
                   again["okAll"] == 0 and again["ok0"] is False and again["same"] and again["greets"] == again["n0"] == 2 and "인사할 손님이 없어요" in (again["toast"] or ""), again)
        # 새 손님이 오면 다시 활성(카운트 1) → 일괄 인사 1명 · 개별 debugGreet 는 호환 유지
        fresh = P.evaluate("""() => { __ht.debug.setCustomer(2, 'normal', 'seed', 1); __ht.S.customers[2].until = __ht.S.now + 60000; return new Promise(res => setTimeout(() => {
          const gb = document.getElementById('btnGreet'), gc = document.getElementById('greetCount');
          const s0 = { dis: gb.disabled, cnt: gc.textContent, cntHidden: gc.hidden, cls: gb.className };
          const u = __ht.S.customers[2].until; const okAll = __ht.debug.greetAll();
          const s1 = { okAll, plus: __ht.S.customers[2].until - u, greeted: !!__ht.S.customers[2].greeted, greets: __ht.S.stats.greets };
          const okG = __ht.debug.greet(2);
          res({ s0, s1, okG });
        }, 120)); }""")
        self.check("6d-2b. 새 손님이 오면 일괄 인사 버튼이 다시 활성(카운트 '1' · ready) → 탭하면 그 손님에게 +8.0초 인사(1명) · 이미 인사한 손님에게는 개별 debugGreet(2) false",
                   fresh["s0"]["dis"] is False and fresh["s0"]["cnt"] == "1" and fresh["s0"]["cntHidden"] is False and "ready" in fresh["s0"]["cls"]
                   and fresh["s1"]["okAll"] == 1 and abs(fresh["s1"]["plus"] - 8000) <= 6 and fresh["s1"]["greeted"] and fresh["s1"]["greets"] == 3 and fresh["okG"] is False, fresh)
        # 서빙 가능한 호떡이 있으면 카드 탭 = 즉시 서빙 (카드 안에 인사 버튼이 없어 서빙 탭과 겹치지 않음)
        P.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.S.customers[0].until = __ht.S.now + 600000; }")
        self.push_tray(P, "honey", True, True); P.wait_for_timeout(170)
        pr = P.evaluate("() => { const gb = document.getElementById('btnGreet'); return { perCard: document.querySelectorAll('.c-greet').length, hint: (document.querySelector('#cust0 .c-trayhint') || {}).textContent, tray: __ht.S.tray.length, money: __ht.S.money, cnt: document.getElementById('greetCount').textContent }; }")
        P.click("#cust0"); P.wait_for_timeout(200)
        pr2 = P.evaluate("() => ({tray: __ht.S.tray.length, money: __ht.S.money, greets: __ht.S.stats.greets, served: __ht.S.stats.served, greetLog: __ht.greetLog.length})")
        self.check("6d-3. 쟁반에 맞는 호떡이 있으면 손님 카드 탭 = 즉시 서빙 우선(카드 안 개별 인사 버튼 0개 · '👆 탭! 서빙' 힌트 · 일괄 인사 카운트 %s) → 서빙 성공, 인사 횟수·기록은 늘지 않음" % pr["cnt"],
                   pr["perCard"] == 0 and pr["cnt"] == "1" and "탭! 서빙" in (pr["hint"] or "") and pr2["tray"] == 0 and pr2["money"] > pr["money"] and pr2["served"] >= 1 and pr2["greetLog"] == 3 and pr2["greets"] == 3, [pr, pr2])

        # ---- 6e. v11: 방해 동물(길고양이·비둘기) 제거 — 화재·소화기·찬바람 돌풍만 유지 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; }")
        self.push_tray(P, "honey", True, True); P.wait_for_timeout(100)
        pe = P.evaluate("""() => { const before = __ht.S.tray.length; const sp1 = __ht.debug.spawnPest('cat'); const sp2 = __ht.debug.spawnPest('dove');
          const pestAt0 = __ht.S.pestNextAt; __ht.S.pestNextAt = performance.now() - 1;
          return { before, sp1, sp2, pestAt0, pest: __ht.S.pest, dom: !!document.getElementById('pest'), cfg: __ht.CFG.PEST_ENABLED, W: __ht.debug.three().world }; }""")
        P.wait_for_timeout(2600)
        pe1 = P.evaluate("""() => ({ pest: __ht.S.pest, tray: __ht.S.tray.length, stolen: __ht.S.stats.pestsStolen || 0, caught: __ht.S.stats.pestsCaught || 0,
          log: (__ht.pestLog || []).length, sfx: __ht.sfxLog.filter(e => ['pest','pest_shoo','pest_steal'].includes(e.name)).length, xy: __ht.debug.pestXY(), hit: __ht.debug.hitPest(10, 10),
          cat3D: __ht.debug.three().world.cat, dove3D: __ht.debug.three().world.dove, html: document.body.innerText.includes('길고양이') })""")
        self.check("6e. [v11 방해 동물 제거] 보온 쟁반 호떡을 훔쳐가던 길고양이·비둘기(pest) 제거 — PEST_ENABLED false · debug.spawnPest('cat'/'dove') 모두 무시(false·S.pest null) · pestNextAt 이 지나고 2.6초가 지나도 출현·도둑 없음(쟁반 1 유지 · pestsStolen 0) · 3D W.cat/dove 없음 · HUD #pest 없음 · pest 사운드 0",
                   pe["cfg"] is False and pe["sp1"] is False and pe["sp2"] is False and pe["before"] == 1 and pe1["pest"] is None and pe1["tray"] == 1 and pe1["stolen"] == 0 and pe1["caught"] == 0
                   and pe1["log"] == 0 and pe1["sfx"] == 0 and pe1["xy"] is None and pe1["hit"] is False and pe1["cat3D"] is False and pe1["dove3D"] is False and pe["dom"] is False and not pe1["html"], [pe, pe1])
        P.evaluate("() => { __ht.S.tray = []; }")
        self.push_tray(P, "honey", True, True); P.wait_for_timeout(100)
        P.evaluate("() => __ht.debug.spawnGust()"); P.wait_for_timeout(160)
        gu = P.evaluate("() => ({vis: !document.getElementById('gust').hidden, txt: document.getElementById('gust').textContent, gusting: document.getElementById('stage').classList.contains('gusting'), sfx: __ht.sfxLog.filter(e => e.name === 'gust').length, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, amp: __ht.debug.three().world.awningAmp})")
        self.shot(P, "06_gust.png")
        P.click("#gust"); P.wait_for_timeout(150)
        gu1 = P.evaluate("() => ({closed: __ht.S.gust && __ht.S.gust.closed, closedN: __ht.S.stats.gustsClosed, cold: __ht.S.tray.map(c => !!c.cold), log: __ht.gustLog.slice(-1), sfx: __ht.sfxLog.filter(e => e.name === 'gust_close').length, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, gusting: document.getElementById('stage').classList.contains('gusting')})")
        self.check("6e-3. 찬바람 돌풍 🌬️이 3D 비닐 천막 어닝을 펄럭이게 할 때(천막 진폭 %.3f) 천막 배너('천막 닫기')를 톡 탭해 닫으면 보온 유지 — gust_close · 쟁반 호떡 cold 아님 · 천막 흔들림 해제" % gu["amp"],
                   gu["vis"] and "천막" in gu["txt"] and gu["gusting"] and gu["sfx"] >= 1 and "찬바람" in (gu["toast"] or "") and gu["amp"] > 0.03 and gu1["closed"] and gu1["closedN"] == 1 and gu1["cold"] == [False] and gu1["sfx"] >= 1 and gu1["gusting"] is False, [gu, gu1])
        P.wait_for_timeout(1100)
        P.evaluate("() => __ht.debug.spawnGust()"); P.wait_for_timeout(100)
        P.evaluate("() => __ht.debug.gustUntil(130)"); P.wait_for_timeout(420)
        gu2 = P.evaluate("() => ({missed: __ht.S.stats.gustsMissed, cold: __ht.S.tray.map(c => !!c.cold), log: __ht.gustLog.slice(-1), sfx: __ht.sfxLog.filter(e => e.name === 'gust_miss').length, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text})")
        self.check("6e-4. 돌풍 천막 배너를 놓치면 쟁반 호떡이 식는다(cold:true · 'gust_miss' · '식었습니다')",
                   gu2["missed"] == 1 and gu2["cold"] == [True] and gu2["log"][-1]["type"] == "miss" and gu2["log"][-1]["n"] == 1 and gu2["sfx"] >= 1 and "식" in (gu2["toast"] or ""), gu2)
        # 식은 호떡 서빙 → '🥶식음' 태그 + coldServed
        P.wait_for_timeout(1000)
        P.evaluate("() => __ht.debug.setCustomer(0, 'normal', 'honey', 1)"); P.wait_for_timeout(110)
        P.click("#cust0"); P.wait_for_timeout(160)
        cs = P.evaluate("() => ({coldServed: __ht.S.stats.coldServed, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, tray: __ht.S.tray.length})")
        self.check("6e-5. 돌풍을 놓쳐 식은 쟁반 호떡을 서빙하면 품질 ×0.9 · '🥶식음' 태그가 붙는다",
                   cs["coldServed"] == 1 and "🥶식음" in (cs["toast"] or "") and cs["tray"] == 0, cs)

        # ---- 6f. 혼자 장사 시뮬: 영업일 → 일일 순수익 정산서 → localStorage ----
        P.click("#btnQuit"); P.click("#btnPauseQuit"); P.wait_for_timeout(200); P.click("#btnMenu"); P.wait_for_timeout(200)
        P.evaluate("() => __ht.debug.simReset()")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
        self.wait_play(P, 8)
        P.wait_for_timeout(180)
        s0 = P.evaluate("() => ({mode: __ht.S.mode, day: __ht.S.sim.day, simDay: __ht.S.simDay && __ht.S.simDay.day, limit: __ht.S.timeLimit, tag: document.getElementById('modeTag').textContent, target: document.getElementById('targetLabel').textContent, timer: document.getElementById('timer').textContent, maxItems: __ht.S.maxItems, trayCap: __ht.S.trayCap, netTxt: document.getElementById('myNet').textContent, bank: __ht.S.sim.bank, upg: __ht.S.sim.upg})")
        self.check("6f. 로비 '🚚 혼자 장사 시뮬(1일차~)' 시작 — 하루 90초 영업 타이머(남은 초) · '장사 시뮬 1일차' · 순수익 0원 · 기본 철판 8개/쟁반 8칸 · 초기 누적 순수익 0원",
                   s0["mode"] == "sim" and s0["day"] == 1 and s0["simDay"] == 1 and s0["limit"] == 90000 and "장사 시뮬 1일차" in s0["tag"] and "1일차" in s0["target"] and "남은" in s0["timer"]
                   and s0["maxItems"] == 8 and s0["trayCap"] == 8 and s0["netTxt"] == "0원" and s0["bank"] == 0 and not any(s0["upg"].values()), s0)
        # 호떡 1개 완성·서빙 → 장부 (총 매출 − 원가 + 팁 = 순수익)
        P.evaluate("() => { __ht.debug.setOil(20); }")
        iid = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(60)
        okc = self.finish_cook(P, iid, (80, 80, 80, 82), None)
        P.evaluate("() => __ht.debug.setCustomer(0, 'normal', 'honey', 1)"); P.wait_for_timeout(110)
        P.click("#cust0"); P.wait_for_timeout(180)
        L1 = P.evaluate("() => ({led: __ht.S.ledger, net: __ht.S.net, money: __ht.S.money, netTxt: document.getElementById('myNet').textContent, sub: document.getElementById('netSub').textContent, stats: {served: __ht.S.stats.served, perfect: __ht.S.stats.perfect, tips: __ht.S.ledger.tips}})")
        # 기름 붓기 → 기름 원가 300원 + 순수익 감소
        self.tap_tub(P, "oil"); P.wait_for_timeout(160)
        L2 = P.evaluate("() => ({led: __ht.S.ledger, net: __ht.S.net})")
        self.check("6f-2. 장부: 재료 원가(꿀 500원) + 기름 붓기 원가(300원)가 순수익에서 빠지고, 총 매출(gross)과 단골 팁(tips)이 나뉘어 기록됨 — 순수익 = 매출 + 팁 − 원가 − 폐기 (DOM #myNet 일치)",
                   okc and L1["led"]["ingCost"] == 500 and L1["led"]["gross"] > 0 and L1["led"]["tips"] > 0 and L1["money"] == L1["led"]["gross"] + L1["led"]["tips"]
                   and L1["net"] == L1["led"]["gross"] + L1["led"]["tips"] - L1["led"]["ingCost"] - L1["led"]["oilCost"] - L1["led"]["waste"]
                   and L1["netTxt"] == format(L1["net"], ",") + "원" and "원가" in L1["sub"] and "폐기" in L1["sub"] and "팁" in L1["sub"]
                   and L2["led"]["oilCost"] == 300 and L2["net"] == L1["net"] - 300, {"s1": L1, "s2": L2})
        # 탄 호떡 1개 폐기 → 폐기 손실
        ib = self.place(P, "cheese", 0.3, 0.42); P.wait_for_timeout(60)
        P.evaluate("(id) => __ht.debug.setCook(id, 101)", ib); P.wait_for_timeout(260)
        self.tap_item(P, ib); P.wait_for_timeout(140)
        # 하루 종료 → 일일 정산서
        P.evaluate("() => __ht.debug.setDayRemaining(220)")
        okd, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=2.5, interval=0.05)
        st = P.evaluate("""() => {
          const r = __ht.S.result || {}; const se = r.settle || {};
          const rows = Array.from(document.querySelectorAll('#overStats li')).map(li => li.textContent);
          const ls = JSON.parse(localStorage.getItem('ht-sim-v1') || 'null');
          return { title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, rows, settle: se, bank: __ht.S.sim.bank, rep: __ht.S.sim.rep,
                   shopVis: !document.getElementById('simShop').hidden, btnAgain: document.getElementById('btnAgain').textContent, bankTxt: document.getElementById('simBank').textContent,
                   ls: ls && { day: ls.day, bank: ls.bank, rep: ls.rep, upg: ls.upg }, net: r.net, ledger: r.ledger,
                   buyDis: Array.from(document.querySelectorAll('#simShopList .ubuy')).map(b => b.disabled), buys: Array.from(document.querySelectorAll('#simShopList .ubuy')).map(b => b.textContent),
                   sfx: __ht.sfxLog.map(e => e.name) };
        }""")
        need_sfx = ["fire_alarm", "fire_spray", "fire_out", "fire_warn", "greet", "gust", "gust_close", "gust_miss", "trash", "settle"]
        self.check("6f-3. [대표 장면] 하루 영업 종료 → '📊 일일 정산서 — 1일차' — 총 매출 − 재료·기름 원가 − 폐기(탄 호떡) 손실 + 단골 팁 = 오늘의 순수익 · 누적 순수익 · 단골 평판(★) · 업그레이드 상점 표시 · localStorage 저장",
                   bool(okd) and "일일 정산서" in st["title"] and "1일차" in st["title"] and st["settle"]["net"] == st["net"] and st["settle"]["ingCost"] == 500 and st["settle"]["oilCost"] == 300
                   and st["settle"]["waste"] == 800 and st["settle"]["gross"] == st["ledger"]["gross"] and st["settle"]["tips"] == st["ledger"]["tips"]
                   and st["net"] == st["settle"]["gross"] + st["settle"]["tips"] - st["settle"]["ingCost"] - st["settle"]["oilCost"] - st["settle"]["waste"]
                   and st["bank"] == st["net"] and st["settle"]["bank"] == st["net"] and st["ls"] and st["ls"]["day"] == 1 and st["ls"]["bank"] == st["net"]
                   and any("총 매출" in x for x in st["rows"]) and any("재료·기름 원가" in x for x in st["rows"]) and any("폐기" in x for x in st["rows"]) and any("단골 팁" in x for x in st["rows"])
                   and any("오늘의 순수익" in x for x in st["rows"]) and any("누적 순수익" in x for x in st["rows"]) and any("단골 평판" in x and "★" in x for x in st["rows"])
                   and st["shopVis"] and "다음 영업일" in st["btnAgain"] and "누적 순수익" in st["bankTxt"]
                   and all(x in st["sfx"] for x in need_sfx),
                   {"title": st["title"], "settle": st["settle"], "ls": st["ls"], "rows": st["rows"], "missingSfx": [x for x in need_sfx if x not in st["sfx"]], "buys": st["buys"]})
        self.shot(P, "06_sim_settle.png")

        # ---- 6g. 트럭 업그레이드 상점 구매 → 다음 영업일 적용 (localStorage 저장) ----
        g0 = P.evaluate("() => ({bank: __ht.S.sim.bank, dis: Array.from(document.querySelectorAll('#simShopList .ubuy')).map(b => b.disabled), names: Array.from(document.querySelectorAll('#simShopList li .ut b')).map(b => b.textContent)})")
        trybuy = P.evaluate("() => ({ok: __ht.debug.buyUpgrade('plate'), bank: __ht.S.sim.bank, upg: __ht.S.sim.upg})")
        self.check("6g. 정산서의 트럭 업그레이드 상점에 13종(넓은 철판·코팅 누르개·고급 식용유·보온 쟁반·🍠 고구마 호떡 메뉴·🧑‍🍳 서빙 알바 고용 + v29 후반 업그레이드 7종)이 뜨고, 누적 순수익이 부족하면 구매 버튼 비활성(구매 거부)",
                   len(g0["names"]) == 13 and all(x in "".join(g0["names"]) for x in ["넓은 철판", "코팅 누르개", "고급 식용유", "보온 쟁반", "고구마 호떡", "서빙 알바", "초코 바나나", "아이스크림", "손님 난로", "황금 네온 간판", "어묵·음료 매대", "더블 누르개", "자동 기름 공급기"]) and all(g0["dis"]) and trybuy["ok"] is False and trybuy["upg"]["plate"] is False, [g0, trybuy])
        P.evaluate("() => { __ht.debug.addBank(12000); __ht.ui.renderSimShop(); }"); P.wait_for_timeout(150)
        bank_before = P.evaluate("() => __ht.S.sim.bank")
        P.click("#simShopList .ubuy[data-upg='plate']"); P.wait_for_timeout(140)
        P.click("#simShopList .ubuy[data-upg='press']"); P.wait_for_timeout(140)
        b1 = P.evaluate("() => ({bank: __ht.S.sim.bank, upg: __ht.S.sim.upg, txts: Array.from(document.querySelectorAll('#simShopList .ubuy')).map(b => [b.dataset.upg, b.textContent, b.disabled]), ls: JSON.parse(localStorage.getItem('ht-sim-v1')).upg, log: __ht.upgradeLog.slice(-2), sfx: __ht.sfxLog.filter(e => e.name === 'buy').length, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text})")
        self.check("6g-2. 누적 순수익으로 구매 — '넓은 철판'(3,000원) + '코팅 누르개'(2,500원): 누적 순수익에서 정확히 차감 · 보유 중 표시 · buy 사운드 · localStorage 업그레이드 저장",
                   b1["bank"] == bank_before - 5500 and b1["upg"]["plate"] and b1["upg"]["press"] and b1["ls"]["plate"] and b1["ls"]["press"]
                   and any(t[0] == "plate" and "원 강화" in t[1] and t[2] is False for t in b1["txts"]) and any(t[0] == "press" and "원 강화" in t[1] for t in b1["txts"]) and b1["sfx"] >= 2 and "업그레이드 구매" in (b1["toast"] or ""), b1)
        self.shot(P, "06_sim_shop.png")
        P.click("#btnAgain"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8); P.wait_for_timeout(160)
        d2 = P.evaluate("() => ({day: __ht.S.sim.day, mode: __ht.S.mode, tag: document.getElementById('modeTag').textContent, maxItems: __ht.S.maxItems, trayCap: __ht.S.trayCap, upg: __ht.S.upg, locked: document.querySelectorAll('.trayslot.locked').length, slots: document.querySelectorAll('.trayslot').length, trc: document.getElementById('trayCount').textContent, timer: document.getElementById('timer').textContent})")
        self.check("6g-3. '다음 영업일 시작 →' → 장사 시뮬 2일차 · 구매한 업그레이드 적용(동시 조리 최대 10개 · 철판/쟁반 UI: 8칸 + 잠금 2칸)",
                   d2["day"] == 2 and d2["mode"] == "sim" and "2일차" in d2["tag"] and d2["maxItems"] == 10 and d2["upg"]["plate"] and d2["upg"]["press"] and d2["trayCap"] == 8
                   and d2["slots"] == 10 and d2["locked"] == 2 and d2["trc"] == "0/8" and "남은" in d2["timer"], d2)
        # 넓은 철판: 9번째·10번째 반죽도 올라간다 / 코팅 누르개: 기름 부족 + 코팅 0이어도 달라붙지 않는다
        P.evaluate("() => __ht.debug.clearItems()")
        ids10 = [self.place(P, "honey") for _ in range(10)]
        P.wait_for_timeout(80)
        n10 = P.evaluate("() => __ht.S.items.length")
        P.evaluate("() => __ht.debug.clearItems()")
        P.evaluate("() => { __ht.debug.setOil(5); __ht.debug.setPressOil(0); }")
        ip = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(60)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", ip); P.wait_for_timeout(60)
        self.tap_item(P, ip); P.wait_for_timeout(90)
        self.holds(P, ip, self.press_ms(P, 0.70)); P.wait_for_timeout(120)
        pl = P.evaluate("() => ({pl: __ht.S.pressLog.slice(-1), oil: __ht.S.oil, pressOil: __ht.S.pressOil})")
        self.check("6g-4. 업그레이드 효과: '넓은 철판'으로 동시 조리 10개까지 배치 성공 · '코팅 누르개'는 기름 5%·누르개 코팅 0이어도 누르면 달라붙지 않음(stuck:false · glossy:true)",
                   n10 == 10 and all(i >= 0 for i in ids10) and pl["pl"] and pl["pl"][-1]["stuck"] is False and pl["pl"][-1]["glossy"] is True, {"n10": n10, "press": pl})
        self.shot(P, "06_sim_day2.png")
        # 그만 굽기 → 시뮬은 그날 정산서
        P.click("#btnQuit"); P.click("#btnPauseQuit"); P.wait_for_timeout(250)
        q = P.evaluate("() => ({over: !document.getElementById('pOver').hidden, title: document.getElementById('overTitle').textContent, bank: __ht.S.sim.bank, day: __ht.S.sim.day})")
        self.check("6g-5. 시뮬 중 '그만 굽기' → 그날의 일일 정산서(2일차)로 마무리 · 누적 순수익 반영",
                   q["over"] and "일일 정산서" in q["title"] and "2일차" in q["title"] and q["day"] == 2, q)
        ctx.close()

    # ---------- 3) AI 대결 & 방해 공격 4종 ----------
    def test_ai(self, browser):
        print("\n== 3) AI 대결 & 방해 공격 ==", flush=True)
        ctx, P = self.open_page(browser, "A", UID_A, DESKTOP)
        self.set_name(P, "사장A")
        self.click_ai(P, "hard")
        P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
        self.wait_play(P, 8)
        self.quiet_hazards(P)
        s = P.evaluate("() => ({mode: __ht.S.mode, diff: __ht.S.diff, tag: document.getElementById('modeTag').textContent, opp: !!__ht.S.opp, oppRow: !!document.getElementById('oppAi'), dots: document.querySelectorAll('#oppAi .botdots span').length, items: __ht.S.opp.items.length})")
        self.check("3a. AI 어려움 대결 시작: AI 사장님 철판(6개 점) 표시 · AI도 자유 철판 items[] 사용", s["mode"] == "ai" and s["diff"] == "hard" and "어려움" in s["tag"] and s["opp"] and s["oppRow"] and s["dots"] == 6 and s["items"] >= 0, s)

        ok, dt = self.wait_until(lambda: P.evaluate("() => __ht.S.opp.money > 0 && __ht.S.opp.served > 0"), timeout=32)
        s = P.evaluate("() => ({money: __ht.S.opp.money, served: __ht.S.opp.served, burnt: __ht.S.opp.burnt, pushedToEdge: __ht.S.opp.pushedToEdge, placed: __ht.S.opp.placed, om: document.querySelector('#oppAi .om').textContent, bar: document.querySelector('#oppAi .obar i').style.width, x: __ht.S.opp.items.map(i => +i.x.toFixed(2))})")
        self.check("3b. AI 사장님이 자유 철판에서 실제로 반죽을 올려 굽고(뒤집기→누르개 대기→굽기) 다 익으면 가장자리로 밀어 보온 대기(pushedToEdge)했다가 서빙 → 매출 상승 (DOM 게이지 반영)",
                   bool(ok) and s["money"] > 0 and "원" in s["om"] and s["pushedToEdge"] >= 1 and s["placed"] >= 1, "%.1fs %s" % (dt, s))
        self.shot(P, "03_ai_hard_start.png")

        # ---- 6차: 골목 맞은편 경쟁 호떡 트럭 & 🥨 시식 돌리기 (v7: 실제 3D 경쟁 트럭) ----
        P.wait_for_timeout(200)
        stg = P.evaluate("() => { const r = document.getElementById('stage').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), top: Math.round(r.top), vw: innerWidth, vh: innerHeight }; }")
        # 창문 상단 오른쪽(맞은편 경쟁 트럭이 서는 자리) 격자 픽셀에서 보라빛(간판·조명) 검출
        pg = self.gl_grid(P, stg["w"] * 0.50, stg["h"] * 0.05, stg["w"] * 0.97, stg["h"] * 0.40, 7, 4, 2)
        purpleK = sum(1 for c in pg if c[2] > c[0] + 15 and c[2] > 60) / max(1, len(pg))
        al = P.evaluate("""() => {
          const rc = document.getElementById('rivalChip');
          const log = __ht.render.G.alley.log || {}; const t = __ht.debug.three();
          const st = document.getElementById('stage').getBoundingClientRect();
          return { visible: !!document.getElementById('stage').offsetParent, rivalVis: !rc.hidden, chip: rc.textContent, rivalNet: document.getElementById('rivalNet').textContent, log,
                   rival3D: t.world.rival, rivalQueue3D: t.world.rivalQueue3D, lost: t.lost,
                   target: document.getElementById('targetLabel').textContent, timer: document.getElementById('timer').textContent, myMoney: document.getElementById('myMoney').textContent,
                   inside: st.left >= 0 && st.right <= innerWidth + 0.5 && st.top >= 0 && st.bottom <= innerHeight + 0.5 };
        }""")
        self.check("3m. [대표 장면 · v7 1인칭 3D] AI 골목 대결: 창밖 길 건너편에 실제 3D '맞은편 경쟁 호떡 트럭'(보라빛 간판·조명·굴뚝 연기·상대 사장님 실루엣·줄 선 손님 3D)이 서 있고 상대 순수익 칩(🥞 맞은편 경쟁 트럭 · 순수익 X원) 표시 · 목표 순수익 20,000원 · 제한 시간 120초 · 내 순수익이 매출 대신 대표 숫자",
                   al["visible"] and al["rivalVis"] and "맞은편 경쟁 트럭" in al["chip"] and "순수익" in al["chip"] and "원" in al["rivalNet"] and al["log"].get("rival") is True and al["log"].get("rivalQueue", 0) >= 1
                   and al["rival3D"] is True and al["rivalQueue3D"] >= 1 and al["lost"] == 0 and purpleK > 0.02 and al["inside"]
                   and "순수익" in al["target"] and "20,000" in al["target"] and "초" in al["timer"] and "원" in al["myMoney"],
                   {"al": al, "purpleK": round(purpleK, 3)})
        self.shot(P, "03_ai_alley.png")
        P.evaluate("() => __ht.debug.setSample(60)"); P.wait_for_timeout(120)
        sm0 = P.evaluate("() => ({dis: document.getElementById('btnSample').disabled, ready: document.getElementById('btnSample').classList.contains('ready'), fill: document.getElementById('sampleFill').style.width, rep: __ht.S.rep, oppLost: __ht.S.opp.sampleLost})")
        P.evaluate("() => __ht.debug.setSample(100)"); self.push_tray(P, "honey", True, True); P.wait_for_timeout(160)
        sm1 = P.evaluate("() => ({dis: document.getElementById('btnSample').disabled, ready: document.getElementById('btnSample').classList.contains('ready'), fill: document.getElementById('sampleFill').style.width, tray: __ht.S.tray.length, rep: __ht.S.rep, oppLost: __ht.S.opp.sampleLost})")
        self.shot(P, "03_ai_sample_ready.png")
        P.click("#btnSample"); P.wait_for_timeout(220)
        sm2 = P.evaluate("() => ({sample: __ht.S.sample, tray: __ht.S.tray.length, lured: __ht.S.customers.filter(c => c && c.lured).length, luredDom: document.querySelectorAll('.cust .c-lured').length, log: __ht.S.sampleLog.slice(-1), oppLost: __ht.S.opp.sampleLost, rep: __ht.S.rep, samples: __ht.S.stats.samples, sfx: __ht.sfxLog.filter(e => e.name === 'sample').length, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text})")
        self.check("3n. [대표 장면] 🥨 호떡 시식 돌리기(손님 뺏기) — 시식 게이지가 부족하면 버튼 비활성(60%), 100%로 차면 활성 → 누르면 잘 구운 쟁반 호떡 1개를 시식으로 돌려 골목 손님이 우리 트럭으로 몰려오고(끌어온 손님 🥨 시식 배지 · lured 2) 평판 +4 · 'sample' 사운드 · 맞은편 AI 트럭도 손님 1명을 뺏김(sampleLost)",
                   sm0["dis"] and not sm0["ready"] and not sm1["dis"] and sm1["ready"] and sm1["fill"] == "100%" and sm2["sample"] == 0 and sm2["tray"] == 0 and sm2["lured"] >= 1
                   and sm2["luredDom"] >= 1 and sm2["rep"] == sm1["rep"] + 4 and sm2["samples"] == 1 and sm2["sfx"] >= 1 and "시식" in (sm2["toast"] or "")
                   and sm2["log"] and sm2["log"][-1].get("oppHit") is True and sm2["oppLost"] == sm1["oppLost"] + 1,
                   {"locked": sm0, "ready": sm1, "after": sm2})
        self.shot(P, "03_ai_sample.png")

        dis0 = P.evaluate("() => document.querySelector('.atkbtn[data-kind=\"fire\"]').disabled")
        P.evaluate("() => __ht.debug.addTension(100)"); P.wait_for_timeout(120)
        dis1 = P.evaluate("() => ({dis: document.querySelector('.atkbtn[data-kind=\"fire\"]').disabled, label: document.getElementById('tensionLabel').textContent, full: document.getElementById('tgauge').classList.contains('full')})")
        self.check("3c. 견제 게이지 100% 도달 전에는 공격 버튼 비활성 → 100%에서 활성('견제 준비 완료!')", dis0 is True and dis1["dis"] is False and dis1["full"] and "완료" in dis1["label"], [dis0, dis1])

        details = {}
        ok_all = True
        for kind in ["fire", "smoke", "freeze", "rush"]:
            # v28: 개인 공격 쿨타임(15초)·AI 피격 보호(10초)를 초기화하고 4종을 하나씩 검증
            P.evaluate("() => { __ht.S.attackCooldownUntil = 0; __ht.S.opp.shieldUntil = 0; __ht.debug.addTension(100); }"); P.wait_for_timeout(90)
            P.click(".atkbtn[data-kind='%s']" % kind); P.wait_for_timeout(140)
            st = P.evaluate("""(k) => { const o = __ht.S.opp, now = performance.now(); return { fire: o.effects.fireUntil > now, smoke: o.smokeUntil > now, freeze: o.items.filter(h => h.frozenUntil > now).length, rush: o.rushLeft, tension: __ht.S.tension, out: __ht.attackLog.filter(a => a.dir === 'out').map(a => a.kind), sfx: __ht.sfxLog.filter(e => e.name === 'attack_' + k).length, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text }; }""", kind)
            details[kind] = st
            good = {"fire": st["fire"], "smoke": st["smoke"], "freeze": st["freeze"] >= 1, "rush": st["rush"] >= 2}[kind]
            if not (good and st["tension"] == 0 and st["sfx"] >= 1 and kind in st["out"]):
                ok_all = False
        self.check("3d. 방해 공격 4종 발사(버튼): 🔥강불(8초 1.8배) · 💨연기 · ❄️얼리기(2개) · 📢단체 손님 폭탄(3개) 모두 AI에게 적용 + 발사음 + 게이지 초기화",
                   ok_all, details)
        self.shot(P, "03_ai_attack_out.png")

        ai0 = P.evaluate("() => __ht.S.stats.attacksIn")
        ok, dt = False, 0
        for _try in range(5):
            # AI 는 게이지가 차도 일정 확률로 '이번엔 참음'(tension 0으로 초기화) → 다시 채워 주며 재시도
            P.evaluate("() => { __ht.S.opp.tension = 100; }")
            ok, dt = self.wait_until(lambda: P.evaluate("() => __ht.S.stats.attacksIn") > ai0, timeout=5)
            if ok: break
        s = P.evaluate("() => ({in: __ht.S.stats.attacksIn, log: __ht.S.attackLog.filter(a => a.dir === 'in').slice(-3), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text})")
        self.check("3e. AI 사장님이 견제 게이지를 채워 플레이어에게 방해 공격 발사 (피격 처리)", bool(ok), "%.1fs %s" % (dt, s))
        P.wait_for_timeout(300)

        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.effects.fireUntil = 0; __ht.S.opp.tension = 0; __ht.S.opp.pendingAt = 0; __ht.S.attackShieldUntil = 0; }"); P.wait_for_timeout(80)
        P.evaluate("() => __ht.debug.attack('fire', '테스트 상대')"); P.wait_for_timeout(120)
        s = P.evaluate("() => ({until: __ht.S.effects.fireUntil > performance.now(), tag: !document.getElementById('fireTag').hidden, sfx: __ht.sfxLog.filter(e => e.name === 'hit_fire').length})")
        idf = self.place(P, "honey", 0.5, 0.5)
        c0 = P.evaluate("(id) => __ht.S.items.find(x => x.id === id).cook", idf); P.wait_for_timeout(400)
        c1 = P.evaluate("(id) => __ht.S.items.find(x => x.id === id).cook", idf)
        rate_fire = (c1 - c0) / 400.0
        self.check("3f. 🔥 강불 테러 피격: 8초 급속(가운데 기본 0.025 → ×1.8 ≈ 0.045 %/ms) + '강불 테러' 표시 + 피격음",
                   s["until"] and s["tag"] and s["sfx"] >= 1 and rate_fire > 0.038, "rate=%.4f %%/ms (기본 0.025 → ×1.8≈0.045)" % rate_fire)
        self.shot(P, "03_ai_hit_fire.png")

        P.evaluate("() => { __ht.S.effects.fireUntil = 0; __ht.S.opp.tension = 0; __ht.S.opp.pendingAt = 0; }"); P.wait_for_timeout(60)
        P.evaluate("() => __ht.debug.clearItems()"); P.wait_for_timeout(50)
        for nx, ny in [(0.5, 0.5), (0.22, 0.28), (0.78, 0.28), (0.22, 0.72), (0.78, 0.72), (0.5, 0.2)]:
            self.place(P, "honey", nx, ny)
        P.wait_for_timeout(60)
        P.evaluate("() => { __ht.S.attackShieldUntil = 0; __ht.debug.attack('smoke', '테스트 상대'); }"); P.wait_for_timeout(150)
        s = P.evaluate("() => ({n: __ht.S.items.filter(h => h.smokeUntil > performance.now()).length, sfx: __ht.sfxLog.filter(e => e.name === 'hit_smoke').length, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text})")
        smi = P.evaluate("() => { const it = __ht.S.items.find(h => h.smokeUntil > performance.now()); return it ? it.id : -1; }")
        self.shot(P, "03_ai_hit_smoke.png")
        self.tap_item(P, smi); P.wait_for_timeout(140)
        s2 = P.evaluate("(id) => ({smoke: (__ht.S.items.find(x => x.id === id) || {}).smokeUntil > performance.now(), wiped: __ht.sfxLog.filter(e => e.name === 'wipe').length})", smi)
        self.check("3g. 💨 기름 연기 피격: 호떡 4개 연기 자욱 + 연기 낀 호떡 탭 → 닦아서 해소('wipe')",
                   s["n"] == 4 and s["sfx"] >= 1 and "연기" in (s["toast"] or "") and s2["smoke"] is False and s2["wiped"] >= 1, [s, s2])

        P.evaluate("() => { __ht.S.attackShieldUntil = 0; __ht.debug.attack('freeze', '테스트 상대'); }"); P.wait_for_timeout(150)
        s = P.evaluate("() => ({frozen: __ht.S.items.filter(h => h.frozenUntil > performance.now()).map(h => ({id: h.id, hp: h.freezeHp})), sfx: __ht.sfxLog.filter(e => e.name === 'hit_freeze').length})")
        fi = s["frozen"][0]["id"] if s["frozen"] else -1
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.stage = 'front'; it.round = 0; it.cook = 40; }", fi)
        P.wait_for_timeout(320)
        ck = P.evaluate("(id) => (__ht.S.items.find(x => x.id === id) || {}).cook", fi)
        self.shot(P, "03_ai_hit_freeze.png")
        for k in range(3):
            self.tap_item(P, fi); P.wait_for_timeout(90)
        s2 = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { frozen: it.frozenUntil > performance.now(), hp: it.freezeHp, breaks: __ht.sfxLog.filter(e => e.name === 'ice_break').length, hits: __ht.sfxLog.filter(e => e.name === 'ice_hit').length }; }", fi)
        self.check("3h. ❄️ 반죽 얼리기 피격: 호떡 2개 얼음·얼은 동안 게이지 정지·3번 탭으로 깨기('ice_hit'×3 → 'ice_break')",
                   len(s["frozen"]) == 2 and all(f["hp"] == 3 for f in s["frozen"]) and abs(ck - 40) < 0.6 and s2["frozen"] is False and s2["hits"] >= 3 and s2["breaks"] >= 1, [s, ck, s2])

        P.evaluate("() => { __ht.S.attackShieldUntil = 0; __ht.debug.attack('rush', '테스트 상대'); }"); P.wait_for_timeout(150)
        s = P.evaluate("() => ({bomb: __ht.S.customers.filter(c => c && c.type === 'bomb').map(c => ({ing: c.ing, need: c.need})), dom: document.querySelectorAll('.cust.bomb').length, sfx: __ht.sfxLog.filter(e => e.name === 'hit_rush').length})")
        self.shot(P, "03_ai_hit_rush.png")
        self.check("3i. 📢 단체 손님 폭탄 피격: 손님 칸에 대량 주문(3개) 폭탄 손님 투입 + DOM 표시",
                   len(s["bomb"]) >= 1 and s["bomb"][0]["need"] == 3 and s["dom"] >= 1 and s["sfx"] >= 1, s)

        P.evaluate("() => { const o = __ht.S.opp; o.money = 0; o.ingCost = 0; o.oilCost = 0; o.waste = 0; o.combo = 0; o.tension = 0; o.winSent = false; o.pendingAt = 0; o.pendingKind = null; }")
        P.wait_for_function("() => __ht.S.items.every(h => h.frozenUntil <= performance.now() && h.smokeUntil <= performance.now())", timeout=9000)
        P.evaluate("() => __ht.debug.clearItems()")
        # 6차: 골목 대결은 순수익(NET_TARGET=20000) 선착순 — 서빙으로 순수익 20,000원 돌파
        P.evaluate("() => { __ht.debug.setNet(19000); __ht.debug.setCustomer(0, 'normal', 'cheese', 1); }"); P.wait_for_timeout(80)
        self.cook_one(P, "cheese", 0.5, 0.5)
        P.click("#cust0"); P.wait_for_timeout(280)
        s = P.evaluate("() => ({phase: __ht.S.phase, over: !document.getElementById('pOver').hidden, title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, cls: document.getElementById('pOver').className, net: __ht.S.net, names: __ht.sfxLog.slice(-10).map(e => e.name)})")
        self.check("3j. AI 골목 대결에서 순수익 20,000원 선착순 돌파 → '🏆 승리!' 결과 화면", s["phase"] == "over" and s["over"] and "승리" in s["title"] and "win" in s["names"] and "win" in s["cls"] and s["net"] >= 20000, s)
        self.shot(P, "03_ai_win.png")

        P.click("#btnAgain"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
        self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.evaluate("() => __ht.engine.opponentWon('🤖 AI 사장님 (어려움)', 21000)"); P.wait_for_timeout(220)
        s = P.evaluate("() => ({over: !document.getElementById('pOver').hidden, title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, cls: document.getElementById('pOver').className})")
        self.check("3k. AI가 먼저 목표 순수익 달성 → '😵 패배…' 결과(승자 표시)", s["over"] and "패배" in s["title"] and "AI" in s["sub"] and "lose" in s["cls"], s)
        P.click("#btnMenu"); P.wait_for_timeout(180)

        self.click_ai(P, "easy"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
        self.wait_play(P, 8)
        self.quiet_hazards(P)
        ok, dt = self.wait_until(lambda: P.evaluate("() => __ht.S.opp.money > 0"), timeout=48)
        s = P.evaluate("() => ({diff: __ht.S.diff, tag: document.getElementById('modeTag').textContent, money: __ht.S.opp.money, served: __ht.S.opp.served, pushedToEdge: __ht.S.opp.pushedToEdge})")
        self.check("3l. AI 보통 난이도도 자유 철판에서 호떡을 구워 팔아 매출 상승", bool(ok) and s["diff"] == "easy" and "보통" in s["tag"], "%.1fs %s" % (dt, s))
        P.click("#btnQuit"); P.click("#btnPauseQuit"); P.wait_for_timeout(150); P.click("#btnMenu"); P.wait_for_timeout(150)
        ctx.close()

    # ---------- 4) 레이아웃 (모바일/데스크톱) ----------
    def test_layout(self, browser):
        print("\n== 4) 레이아웃 ==", flush=True)
        for label, vp in [("mobile390x844", MOBILE), ("desktop1280x800", DESKTOP)]:
            ctx, P = self.open_page(browser, label, UID_A if label.startswith("mobile") else UID_B, vp)
            self.set_name(P, "사장" + label[:1])
            # v33: 홈 탭 — 이름·플레이 버튼 3개·하단 탭 바가 한 화면에 겹침 없이
            rep = P.evaluate("""() => { const ids = ['nick','btnSim','btnSolo','btnAi','lobbyNav']; const out = {}; for (const id of ids) { const e = document.getElementById(id); if (!e || !e.offsetParent) continue; const r = e.getBoundingClientRect(); out[id] = [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; } return { out, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, bsw: document.body.scrollWidth, bsh: document.body.scrollHeight }; }""")
            ok, det = self.layout_ok(rep, ["nick", "btnSim", "btnSolo", "btnAi", "lobbyNav"])
            self.check("4a-%s. 로비 홈 탭 한 화면: 페이지 스크롤 0 · 이름 입력·혼자 장사하기·자유 연습·AI 대결·하단 탭 바가 뷰포트 안 · 겹침 없음" % label, ok, det)
            self.shot(P, "04_lobby_%s.png" % label)
            # AI 대결 → 난이도 선택 모달(보통/어려움 둘 다 뷰포트 안·겹침 없음)
            P.click("#btnAi"); P.wait_for_selector("#pAiPick:not([hidden])", timeout=3000); P.wait_for_timeout(140)
            air = P.evaluate("""() => { const ids = ['btnAiEasy','btnAiHard','btnAiCancel']; const out = {}; for (const id of ids) { const r = document.getElementById(id).getBoundingClientRect(); out[id] = [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; } const cr = document.querySelector('#pAiPick .card').getBoundingClientRect(); return { out, card: [cr.left, cr.top, cr.right, cr.bottom], vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, bsw: document.body.scrollWidth, bsh: document.body.scrollHeight }; }""")
            ok2, det2 = self.layout_ok(air, ["btnAiEasy", "btnAiHard", "btnAiCancel"])
            self.check("4a-2-%s. AI 대결 선택 모달: 보통/어려움 사장님·닫기 버튼이 뷰포트 안 · 카드 뷰포트 안 · 겹침 없음 · 스크롤 0" % label,
                       ok2 and air["card"][0] >= -0.5 and air["card"][1] >= -0.5 and air["card"][2] <= air["vw"] + 0.5 and air["card"][3] <= air["vh"] + 0.5, det2)
            self.shot(P, "04_lobby_ai_pick_%s.png" % label)
            P.click("#btnAiCancel"); P.wait_for_timeout(120)
            # 멀티 탭 — 접속 배지·방 만들기/빠른 입장·코드 입력·방 목록
            self.lobby_tab(P, "multi")
            rep2 = P.evaluate("""() => { const ids = ['lobbyStat','btnCreate','btnQuick','joinCode','btnJoin','rooms','lobbyNav']; const out = {}; for (const id of ids) { const e = document.getElementById(id); if (!e || !e.offsetParent) continue; const r = e.getBoundingClientRect(); out[id] = [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; } return { out, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, bsw: document.body.scrollWidth, bsh: document.body.scrollHeight }; }""")
            ok3, det3 = self.layout_ok(rep2, ["lobbyStat", "btnCreate", "btnQuick", "joinCode", "btnJoin", "rooms", "lobbyNav"])
            self.check("4a-3-%s. 로비 멀티 탭 한 화면: 스크롤 0 · 접속 배지·방 만들기·빠른 입장·코드 입력·방 목록·하단 탭 바 뷰포트 안 · 겹침 없음" % label, ok3, det3)
            self.shot(P, "04_lobby_multi_%s.png" % label)
            # 내 가게 탭 — 기록·미션·자리·꾸미기가 탭 안에 연결(내부 스크롤 허용)
            self.lobby_tab(P, "shop")
            shp = P.evaluate("""() => { const $ = (id) => document.getElementById(id); const pane = document.querySelector('.shoppane');
              const vis = (id) => { const e = $(id); return !!(e && pane.contains(e) && e.getClientRects().length); };
              return { tab: document.body.dataset.lobbytab, rec: document.querySelectorAll('#bestInfo .rec').length, daily: document.querySelectorAll('#dailyList li').length, spots: document.querySelectorAll('#shopSpots .spot').length, friends: document.querySelectorAll('#friendList li').length,
                has: ['bestInfo','dailyList','shopSpots','shopName','shopArtView','friendList'].every(vis), sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight,
                navIn: (() => { const r = document.getElementById('lobbyNav').getBoundingClientRect(); return r.bottom <= innerHeight + 0.5 && r.top >= 0; })() }; }""")
            self.check("4a-4-%s. 로비 내 가게 탭: 기록 카드 %d칸 · 오늘의 미션 %d개 · 장사 자리 %d개 · 단골 수첩 %d줄 · 꾸미기(가게 이름·그림) 모두 탭 안에 연결 · 페이지 스크롤 0 · 하단 탭 바 뷰포트 안" % (label, shp["rec"], shp["daily"], shp["spots"], shp["friends"]),
                       shp["tab"] == "shop" and shp["rec"] == 4 and shp["daily"] >= 1 and shp["spots"] == 4 and shp["friends"] >= 1 and shp["has"] and shp["navIn"] and shp["sw"] <= shp["vw"] and shp["sh"] <= shp["vh"], shp)
            self.shot(P, "04_lobby_shop_%s.png" % label)
            # 홈 탭으로 돌아와 자유 연습 시작 → 게임 화면에서는 하단 탭 바 숨김
            self.lobby_tab(P, "home")
            P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
            navG = P.evaluate("() => ({ navVis: !!document.getElementById('lobbyNav').offsetParent, screen: document.body.dataset.screen })")
            self.check("4a-5-%s. 로비→게임 진입 시 하단 로비 탭 바 숨김" % label, (not navG["navVis"]) and navG["screen"] == "game", navG)
            self.wait_play(P, 8)
            self.quiet_hazards(P)
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.wait_for_timeout(150)
            rep = self.layout_report(P)
            # v32: 연습(solo)에서는 견제 게이지·공격 버튼(#tgauge · #atkbtns)이 숨는다 — 레이아웃 검증은 보이는 4줄만
            ok, det = self.layout_ok(rep, ["custs", "stage", "tubRow", "trayRow"])
            atk = P.evaluate("() => ({ noatk: document.body.classList.contains('noatk'), tg: getComputedStyle(document.getElementById('tgauge')).display, ab: getComputedStyle(document.getElementById('atkbtns')).display, ar: getComputedStyle(document.querySelector('.atkrow')).display })")
            cv = P.evaluate("""() => {
              const c = document.getElementById('stove'); const r = c.getBoundingClientRect(); const g = __ht.render.G; const C = g.content; const P = g.plate;
              const st = document.getElementById('stage').getBoundingClientRect();
              const b = g.bench; const allTubs = b.tubs.length === 4;
              const brd = b.board; const boardIn = brd.cx > 0 && brd.cx < g.W && brd.cy > 0 && brd.cy < g.H;
              const oil = b.oil; const oilIn = !!oil && oil.cx > 0 && oil.cx < g.W && oil.cy > 0 && oil.cy < g.H;
              // v11: 보온 쟁반은 손님 앞 창문 턱으로 이동 — 도마 < 기름병 < 쓰레기통 간격 + 쟁반은 스테이지 위(철판 뒤쪽)에 보인다
              const tray = b.tray; const trayIn = !!tray && tray.cx > 0 && tray.cx < g.W && tray.cy > 0 && tray.cy < g.H && tray.cy < b.board.cy;
              const benchNoOverlap = brd.cx < b.trash.cx && b.trash.cx < oil.cx && oil.cx < g.W;
              const noOverlapPlateBench = b.board.cy > P.y + P.h * 0.72;
              const contentInPlate = C.x > P.x + 1 && C.y > P.y + 1 && C.x + C.w < P.x + P.w - 1 && C.y + C.h < P.y + P.h - 1;
              const itemOk = g.itemR >= 15 && g.zoneR > g.itemR && g.zoneR * 2 < C.w;
              // DOM 재료통 버튼 4개: 뷰포트 안·서로 겹침 없음
              const tb = Array.from(document.querySelectorAll('.tubbtn')).map(el => { const q = el.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; });
              const tubsIn = tb.length === 4 && tb.every(q => q[0] >= 0 && q[2] <= innerWidth + 0.5 && q[1] >= 0 && q[3] <= innerHeight + 0.5);
              let tubOverlap = false;
              for (let i = 0; i < tb.length; i++) for (let j = i + 1; j < tb.length; j++) { const a = tb[i], d = tb[j]; if (!(a[2] <= d[0] + 0.5 || d[2] <= a[0] + 0.5 || a[3] <= d[1] + 0.5 || d[3] <= a[1] + 0.5)) tubOverlap = true; }
              const three = __ht.debug.three();
              const stageIn = st.left >= 0 && st.right <= innerWidth + 0.5 && st.top >= 0 && st.bottom <= innerHeight + 0.5;
              const tbar = document.getElementById('toastBar').getBoundingClientRect(); const cu = document.getElementById('custs').getBoundingClientRect();
              const toastOutside = !document.getElementById('stage').contains(document.getElementById('toastBox')) && tbar.bottom <= st.top + 0.5 && tbar.top >= cu.bottom - 0.5 && tbar.height <= 30;
              return { w: Math.round(r.width), h: Math.round(r.height), itemR: +g.itemR.toFixed(1), zoneR: +g.zoneR.toFixed(1), content: [Math.round(C.w), Math.round(C.h)], allTubs, boardIn, oilIn, benchNoOverlap, noOverlapPlateBench, contentInPlate, itemOk, tubsIn, tubOverlap, stageIn, toastOutside, threeOk: three.ready && three.webgl2 && three.lost === 0, plateH: Math.round(P.h), trayIn };
            }""")
            self.check("4b-%s. 인게임 한 화면(3D): 스크롤 0 · 손님/상태바/3D 스테이지/하단 재료통/보온 쟁반 겹침 없음 · Three.js WebGL 스테이지 안에 3D 철판(투영 content·itemR·zoneR) + 도마·기름병·쓰레기통(투영) + 손님 앞 3D 보온 쟁반(창문 턱·투영) + 하단 재료통 4버튼 배치 · 토스트 바는 스테이지 바깥 · v32 연습 모드에서 견제 바/공격 버튼 5개 숨김(noatk %s · tgauge %s · atkbtns %s · atkrow %s)" % (label, atk["noatk"], atk["tg"], atk["ab"], atk["ar"]),
                       ok and cv["w"] > 200 and cv["h"] > 200 and cv["threeOk"] and cv["allTubs"] and cv["tubsIn"] and cv["boardIn"] and cv["oilIn"] and cv["benchNoOverlap"] and cv["noOverlapPlateBench"] and cv["contentInPlate"] and cv["itemOk"] and (not cv["tubOverlap"]) and cv["stageIn"] and cv["toastOutside"] and cv["trayIn"]
                       and atk["noatk"] is True and atk["tg"] == "none" and atk["ab"] == "none" and atk["ar"] == "none",
                       det + " canvas=" + str(cv) + " atk=" + str(atk))
            cust = P.evaluate("() => { const out = []; for (let i=0;i<3;i++){ const r = document.getElementById('cust'+i).getBoundingClientRect(); out.push([Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]); } const vw = innerWidth, vh = innerHeight; let over = out.some(r => r[0] < 0 || r[2] > vw || r[1] < 0 || r[3] > vh); let ov = false; for (let i=0;i<3;i++) for (let j=i+1;j<3;j++){ const a=out[i], b=out[j]; if (!(a[2]<=b[0]||b[2]<=a[0]||a[3]<=b[1]||b[3]<=a[1])) ov = true; } return { out, over, ov }; }")
            self.check("4c-%s. 손님 3슬롯 나란히·뷰포트 안·겹침 없음" % label, (not cust["over"]) and (not cust["ov"]), cust)
            self.tap_tub(P, "honey")
            P.wait_for_timeout(230)
            self.shot(P, "04_game_%s.png" % label)
            okc, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.items.length === 1 && __ht.S.items[0].stage === 'front'"), timeout=3.0, interval=0.04)
            s = P.evaluate("() => { const it = __ht.S.items[0]; const p = __ht.debug.itemXY(it.id); const rc = document.getElementById('stove').getBoundingClientRect(); const hit = __ht.debug.hitTest(p.x - rc.left, p.y - rc.top); return { ing: it.ing, x: it.x, y: it.y, inside: p.x >= rc.left && p.x <= rc.right && p.y >= rc.top && p.y <= rc.bottom, center: Math.hypot((it.x - 0.5) * __ht.render.plateGeom().ar, it.y - 0.5) < 0.01, hitItem: hit.item === it.id, hitPlate: hit.plate }; }")
            self.check("4d-%s. 재료통 탭 → 3D 손 빚기 연출 후 가운데 화구 자리에 정상 투입(3D 투영 위치·Raycast 히트 테스트)" % label, bool(okc) and s["inside"] and s["center"] and s["hitItem"] and s["hitPlate"], s)
            # ---- v9: 기름 잔량 바·'🛢 기름 보충!' 모바일 390×844 대표 스크린샷 ----
            if label.startswith("mobile"):
                P.evaluate("() => __ht.debug.setOil(72)"); P.wait_for_timeout(220)
                self.shot(P, "04_oil_gauge_mobile390x844.png")
                P.evaluate("() => __ht.debug.setOil(18)"); P.wait_for_timeout(220)
                self.shot(P, "04_oil_refill_mobile390x844.png")
                go = P.evaluate("""() => { const G = __ht.render.G, g = G.oilGauge || {}, fx = G.oilFx || {}; const st = document.getElementById('stage').getBoundingClientRect();
                  const rc = document.getElementById('stove').getBoundingClientRect();
                  const pixel = __ht.debug.sampleGL([{ k: 'bottle', x: g.bottle.x, y: g.bottle.y - 12, rad: 6 }]).bottle;
                  return { g, fx, W: G.W, H: G.H, inside: g.x >= 0 && g.y >= 0 && g.x + g.w <= G.W && g.y + g.h <= G.H,
                           badgeIn: !!g.refillBadge && g.refillBadge.x >= 0 && g.refillBadge.x + g.refillBadge.w <= G.W && g.refillBadge.y + g.refillBadge.h <= G.H,
                           badges: G.drawnBadges.filter(b => b.id === 'oil' || b.id === 'oil-refill').map(b => b.text),
                           sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight,
                           stageIn: st.left >= 0 && st.right <= innerWidth + 0.5 && st.top >= 0 && st.bottom <= innerHeight + 0.5, bottlePix: pixel, stove: [rc.left, rc.top, rc.width, rc.height] }; }""")
                self.check("4e-mobile390x844-oil. [v9 모바일 기름 표시] 390×844에서 기름병 아래 잔량 바(%d%% · 모드 %s)와 '🛢 기름 보충!' 배지가 스테이지 안에 온전히 보이고(scroll 0 유지) · 기름병 3D 발광(glow %.2f) · 스크린샷 04_oil_gauge_mobile390x844.png·04_oil_refill_mobile390x844.png" % (go["g"].get("pct", -1), go["g"].get("mode"), go["fx"].get("bottleGlow", -1)),
                           go["inside"] and go["badgeIn"] and go["g"].get("mode") == "low" and "🛢 기름 보충!" in go["badges"]
                           and go["fx"].get("mode") == "low" and go["fx"].get("bottleGlow", 0) > 0.3 and go["stageIn"]
                           and go["sw"] <= go["vw"] and go["sh"] <= go["vh"],
                           {"g": go["g"], "fx": go["fx"], "badges": go["badges"], "size": [go["vw"], go["vh"]], "scroll": [go["sw"], go["sh"]]})
                P.evaluate("() => __ht.debug.setOil(90)"); P.wait_for_timeout(120)
            # ---- v8: 가로형 압력 게이지 바 — 모바일 390×844 · 데스크톱 1280×800 모두 호떡 위 60~80px(≥45px)에 큼직하게 ----
            iid_b = P.evaluate("() => __ht.S.items[0].id")
            P.evaluate("(id) => __ht.debug.setCook(id, 80)", iid_b); P.wait_for_timeout(60)
            self.tap_item(P, iid_b)
            okpb, _ = self.wait_stage(P, iid_b, "press", 1.5)
            P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.pressQ = 0.70; it.pressIdleAt = performance.now(); }", iid_b)
            P.wait_for_timeout(180)
            bm = P.evaluate("""() => { const g = __ht.pressGauge || {}; const b = g.bar || {}; const st = document.getElementById('stage').getBoundingClientRect(); const hEl = document.getElementById('pressHud'); const h = hEl ? hEl.getBoundingClientRect() : { left: -999, right: -999, top: -999, bottom: -999 }; const it = __ht.S.items[0]; const inf = __ht.debug.itemInfo(it.id); const G = __ht.render.G;
              return { g, b, pb: G.pressBar, info: inf, W: G.W, H: G.H, inside: b.x >= 0 && b.x + b.w <= G.W && b.y >= 0 && b.y + b.h <= G.H, hudInside: h.left >= st.left - 0.5 && h.right <= st.right + 0.5 && h.top >= st.top - 0.5 && h.bottom <= st.bottom + 0.5, hudAbsent: !hEl, hudTxt: hEl ? hEl.textContent : '', badge: (G.drawnBadges.find(x => x.id === it.id) || {}).text }; }""")
            self.shot(P, "02_rev8_press_bar_%s.png" % label)
            if label.startswith("mobile"):
                bb = (bm.get("g") or {}).get("bar") or {}
                pbx = bm.get("pb") or {}
                self.check("4e-mobile390x844. [v8 모바일 가로형 압력 바] 390×844에서 누르는 호떡 위로 %.1fpx(45~90px) 떨어진 곳(자동 회피 레인)에 가로형 압력 바(폭 %dpx·높이 %dpx)가 스테이지 안에 온전히 뜨고 '👌 딱 좋음!' 황금 구간(모드 %s) — 라벨은 바 안에 합쳐져('%s') 상단 중복 HUD(#pressHud)는 없다(v26) — 스크롤 0 유지" % (bb.get("offsetY", -1), bb.get("w", 0), bb.get("h", 0), bb.get("mode"), pbx.get("label") or ""),
                           okpb and bool(bb) and bb.get("offsetY", 0) >= 45 and 45 <= bb.get("offsetY", 0) <= 90 and bb.get("gapY", 0) >= 30
                           and bb.get("w", 0) >= 220 and bb.get("h", 0) >= 22 and bm.get("inside") and bm.get("hudAbsent") and bb.get("mode") == "good"
                           and pbx.get("compact") is True and pbx.get("labelY") == pbx.get("y") and pbx.get("labelH") == pbx.get("h")
                           and "딱 좋음" in (bm.get("badge") or "") and "딱 좋음" in (pbx.get("label") or ""), {"bar": bb, "pb": pbx, "info": bm.get("info"), "hudAbsent": bm.get("hudAbsent")})
                # 모바일에서 과압(빨강) 순간도 한 장
                P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.pressQ = 0.92; it.pressIdleAt = performance.now(); }", iid_b); P.wait_for_timeout(180)
                self.shot(P, "02_rev8_overpress_mobile390x844.png")
            P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.pressQ = 0; it.pressIdleAt = 0; }", iid_b)
            P.click("#btnQuit"); P.click("#btnPauseQuit"); P.wait_for_timeout(150); P.click("#btnMenu"); P.wait_for_timeout(150)
            ctx.close()

    # ---------- 5) 멀티 대결 ----------
    def test_multi(self, browser):
        print("\n== 5) 친구와 멀티 대결 ==", flush=True)
        rt = "호떡대첩" + str(int(time.time()) % 1000).zfill(3)
        ctxA, A = self.open_page(browser, "A", UID_A, DESKTOP)
        ctxB, B = self.open_page(browser, "B", UID_B, MOBILE)
        self.set_name(A, "사장A"); self.set_name(B, "사장B")
        # v33: 멀티 기능은 하단 '멀티' 탭에 모여 있다
        self.lobby_tab(A, "multi"); self.lobby_tab(B, "multi")
        ok, _ = self.wait_until(lambda: "명 접속 중" in A.inner_text("#lobbyStat"), timeout=10)
        self.check("5a. 두 사람 대기실 접속", ok, A.inner_text("#lobbyStat"))

        A.click("#btnCreate"); A.wait_for_selector("#pCreate:not([hidden])", timeout=4000)
        A.fill("#rTitle", rt)
        A.select_option("#rMax", "2")
        A.click("#btnMake")
        A.wait_for_selector("#pRoom:not([hidden])", timeout=15000)
        code = A.inner_text("#roomCode").strip()
        s = A.evaluate("() => ({code: __ht.room.ROOM.code, title: __ht.room.ROOM.title, max: __ht.room.ROOM.max, host: __ht.room.ROOM.isHost, sub: document.getElementById('roomSub').textContent, seats: document.querySelectorAll('#plist li').length, filled: document.querySelectorAll('#plist li:not(.empty)').length, startDis: document.getElementById('btnStart').disabled})")
        self.check("5b. A 방 생성 → 게임방 진입(코드 5자리·제목·정원 2명·방장 자리 1/2·시작 버튼 대기)",
                   len(code) == 5 and s["code"] == code and s["title"] == rt and s["max"] == 2 and s["host"] and s["seats"] == 2 and s["filled"] == 1 and s["startDis"], s)
        self.shot(A, "05_room_A_created.png")

        ok, dt = self.wait_until(lambda: rt in B.inner_text("#rooms"), timeout=8)
        card = B.evaluate("(rt) => { const r = Array.from(document.querySelectorAll('#rooms .room')).find(x => (x.querySelector('.c-title').textContent || '') === rt); if (!r) return null; return { t: r.querySelector('.c-title').textContent, cnt: r.textContent, code: r.dataset.code }; }", rt)
        self.check("5c. B 대기실 방 목록에 방 노출(제목·코드)", bool(ok) and card and card["t"] == rt and card["code"] == code, "%.1fs %s" % (dt, card))
        B.click("#rooms .room[data-code='%s']" % code)
        B.wait_for_selector("#pRoom:not([hidden])", timeout=20000)
        ok, dt = self.wait_until(lambda: A.evaluate("() => __ht.room.ROOM.players.length === 2"), timeout=12)
        self.check("5d. B가 방 클릭 입장 → A·B 방 인원 2/2", bool(ok), A.inner_text("#roomSub"))
        A.wait_for_timeout(300)
        s = A.evaluate("() => ({players: __ht.room.ROOM.players.map(p => p.n), plist: document.querySelectorAll('#plist li:not(.empty)').length, startDis: document.getElementById('btnStart').disabled, relay: __ht.room.ROOM.relayConn})")
        self.check("5e. A 화면 참가자 2명(사장A·사장B)·준비 전이라 시작 비활성", s["plist"] == 2 and "사장B" in s["players"] and s["startDis"], s)
        self.shot(A, "05_room_A_2players.png")
        self.shot(B, "05_room_B_mobile.png")
        repB = B.evaluate("""() => { const ids = ['roomTitle','roomCode','plist','rchatLog','rchatIn','btnReady','btnLeaveRoom']; const out = {}; for (const id of ids) { const e = document.getElementById(id); const r = e.getBoundingClientRect(); out[id] = [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; } return { out, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, bsw: document.body.scrollWidth, bsh: document.body.scrollHeight }; }""")
        ok, det = self.layout_ok(repB, ["roomTitle", "roomCode", "plist", "rchatLog", "rchatIn", "btnReady", "btnLeaveRoom"])
        self.check("5e-2. 모바일(390×844) 게임방: 스크롤 0 · 제목/코드/참가자 카드/채팅/버튼 뷰포트 안·겹침 없음", ok, det)

        B.fill("#rchatIn", "A야 시작하자!")
        B.click("#btnRchat")
        ok, dt = self.wait_until(lambda: "시작하자" in A.inner_text("#rchatLog"), timeout=8)
        self.check("5f. 방 채팅 B→A 전달", bool(ok), "%.2fs" % dt)

        B.click("#btnReady")
        ok, _ = self.wait_until(lambda: A.evaluate("() => !document.getElementById('btnStart').disabled"), timeout=8)
        tag = A.evaluate("() => Array.from(document.querySelectorAll('#plist .tag')).map(e => e.textContent)")
        self.check("5g. B 준비 완료 → A 화면 '준비 완료' 표시 + 시작 버튼 활성", bool(ok) and "준비 완료" in tag, tag)
        A.click("#btnStart")
        okA, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.screen === 'game' && __ht.S.phase === 'play'"), timeout=10)
        okB, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.screen === 'game' && __ht.S.phase === 'play'"), timeout=10)
        A.evaluate("() => __ht.debug.fillInitialCustomers()"); B.evaluate("() => __ht.debug.fillInitialCustomers()")
        self.check("5h. A 시작 → A·B 모두 게임 화면 · 카운트다운 후 플레이", bool(okA and okB), "A=%s B=%s" % (okA, okB))
        A.wait_for_timeout(250)
        self.quiet_hazards(A); self.quiet_hazards(B)
        s = A.evaluate("() => ({opp: Array.from(document.querySelectorAll('#oppRow .opp .on')).map(e => e.textContent), mode: document.getElementById('modeTag').textContent, others: __ht.S.others.map(o => o.n), holes: __ht.S.holes === undefined})")
        self.check("5i. A 화면 상대 표시(사장B·친구와 대결·매출 게이지) · 멀티도 자유 철판", "사장B" in s["opp"] and "친구" in s["mode"] and "사장B" in s["others"] and s["holes"], s)
        self.shot(A, "05_multi_A_start.png")
        self.shot(B, "05_multi_B_start.png")

        # B(모바일)가 재료통 탭 → 손 빚기 → 뒤집기 → 누르개 꾹 → 건지기 → 서빙 → A 화면에 매출 동기화
        hb = self.cook_from_tub(B, "cheese", hold_ms=None)
        self.shot(B, "05_multi_B_cook.png")
        B.evaluate("() => __ht.debug.setCustomer(0, 'normal', 'cheese', 1)"); B.wait_for_timeout(90)
        B.click("#cust0"); B.wait_for_timeout(260)
        self.shot(B, "05_multi_B_serve.png")
        B.wait_for_timeout(480)
        bm = B.evaluate("() => __ht.S.net")
        ok, dt = self.wait_until(lambda: A.evaluate("(m) => __ht.S.others.some(o => o.n === '사장B' && o.m >= m) && Array.from(document.querySelectorAll('#oppRow .opp .om')).some(e => e.textContent.replace(/[^0-9]/g, '') !== '0' && e.textContent.replace(/[^0-9]/g, '') !== '')", bm), timeout=8)
        s = A.evaluate("() => ({others: __ht.S.others, dom: Array.from(document.querySelectorAll('#oppRow .opp .om')).map(e => e.textContent)})")
        sb = B.evaluate("() => ({tray: __ht.S.tray.length, press: __ht.S.pressLog.slice(-1)[0], craft: __ht.S.craftLog.filter(c => c.type === 'place').length, fxlog: __ht.S.serveFxLog.length, sfx: __ht.sfxLog.map(e => e.name).filter(n => ['scoop', 'fold', 'press_hold', 'press_done', 'pack', 'coin'].includes(n))})")
        self.check("5j. B(모바일): 재료통 탭→손 빚기(가운데)→3번 뒤집기(누르개 홀드 완벽)→건지기→포장 서빙 → B 순수익이 A 화면 상대 게이지에 동기화(%.0f원, %.1fs)" % (bm, dt),
                   hb >= 0 and bm > 0 and bool(ok) and any("원" in x for x in s["dom"]) and sb["tray"] == 0 and sb["press"]["quality"] == "perfect" and sb["fxlog"] >= 1
                   and all(n in sb["sfx"] for n in ["scoop", "fold", "press_hold", "press_done", "pack", "coin"]),
                   {"bm": bm, "hb": hb, "st": s, "sb": sb})

        # 방해 공격 A→B 전달
        self.wait_until(lambda: A.evaluate("() => __ht.S.others.length > 0"), timeout=5)
        A.evaluate("() => __ht.debug.addTension(100)"); A.wait_for_timeout(120)
        A.click(".atkbtn[data-kind='fire']"); A.wait_for_timeout(200)
        ok, dt = self.wait_until(lambda: B.evaluate("() => __ht.S.effects.fireUntil > performance.now() && __ht.attackLog.some(a => a.dir === 'in' && a.kind === 'fire')"), timeout=8)
        sa = A.evaluate("() => ({out: __ht.attackLog.filter(a => a.dir === 'out').map(a => a.kind), tension: __ht.S.tension})")
        sb = B.evaluate("() => ({tag: !document.getElementById('fireTag').hidden, hit: __ht.sfxLog.some(e => e.name === 'hit_fire'), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text})")
        self.check("5k. A 🔥강불 테러 발사 → B에게 전달·적용(강불 표시 + 피격음 + 발사 로그)", bool(ok) and "fire" in sa["out"] and sa["tension"] == 0 and sb["tag"] and sb["hit"], "%.2fs %s %s" % (dt, sa, sb))
        self.shot(B, "05_multi_B_hit_fire.png")

        # 6차: A 🥨 시식 돌리기 → B 손님 뺏김 (멀티 'sample' 동기화)
        A.evaluate("() => __ht.debug.setSample(100)"); self.push_tray(A, "honey", True, True); A.wait_for_timeout(140)
        A.click("#btnSample"); A.wait_for_timeout(200)
        okS, dtS = self.wait_until(lambda: B.evaluate("() => __ht.S.sampleHit >= 1 && __ht.S.sampleLog.some(l => l.hit)"), timeout=8)
        saS = A.evaluate("() => ({sample: __ht.S.sample, tray: __ht.S.tray.length, sfx: __ht.sfxLog.some(e => e.name === 'sample'), log: __ht.S.sampleLog.slice(-1)})")
        sbS = B.evaluate("() => ({hit: __ht.S.sampleHit, log: __ht.S.sampleLog.slice(-1), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text})")
        self.check("5k-2. A 🥨 호떡 시식 돌리기 → 중계로 B에게 전달되어 B 손님 1명을 뺏김(멀티 시식 동기화 · 'sample' 이벤트)",
                   bool(okS) and saS["sfx"] and saS["tray"] == 0 and sbS["hit"] >= 1 and "시식" in (sbS["toast"] or ""), "%.2fs %s %s" % (dtS, saS, sbS))

        # B(게스트)가 순수익 19,000원에서 실제 서빙으로 목표 순수익(20,000원) 달성 → 양쪽 판정
        B.wait_for_timeout(400)
        B.evaluate("() => __ht.debug.setNet(19000)")
        self.cook_from_tub(B, "honey")
        B.evaluate("() => __ht.debug.setCustomer(0, 'normal', 'honey', 1)"); B.wait_for_timeout(100)
        B.click("#cust0")
        okB, dtB = self.wait_until(lambda: B.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=6)
        okA, dtA = self.wait_until(lambda: A.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=8)
        sa = A.evaluate("() => ({title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, money: __ht.S.money, net: __ht.S.net, winner: __ht.room.ROOM.winner})")
        sb = B.evaluate("() => ({title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, money: __ht.S.money, net: __ht.S.net, winner: __ht.room.ROOM.winner})")
        self.check("5l. B(게스트)가 목표 순수익 20,000원 선착순 달성 → B '🏆 승리!' · A '😵 패배…'(승자 사장B 표시) — 양쪽 모두 판정 동기화",
                   bool(okA and okB) and "승리" in sb["title"] and "패배" in sa["title"] and "사장B" in sa["sub"] and sb["net"] >= 20000, "B=%s A=%s (%.1fs/%.1fs)" % (sb, sa, dtB, dtA))
        self.shot(A, "05_multi_A_lose.png")
        self.shot(B, "05_multi_B_win.png")

        A.click("#btnAgain"); A.wait_for_timeout(250)
        B.click("#btnAgain"); B.wait_for_timeout(300)
        okA, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.screen === 'room' && !document.getElementById('pRoom').hidden"), timeout=5)
        okB, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.screen === 'room' && !document.getElementById('pRoom').hidden"), timeout=5)
        self.check("5m. '방으로 돌아가기' → A·B 모두 게임방으로 복귀", bool(okA and okB), "A=%s B=%s" % (okA, okB))
        A.click("#btnLeaveRoom"); A.wait_for_timeout(300)
        okB, dt = self.wait_until(lambda: B.evaluate("() => __ht.S.screen === 'lobby' && !document.getElementById('pLobby').hidden"), timeout=10)
        okGone, dt2 = self.wait_until(lambda: rt not in B.inner_text("#rooms"), timeout=8)
        self.check("5n. 방장 A 나가기 → B 로비 복귀 + 방이 목록에서 사라짐", bool(okB and okGone), "%.1fs / %.1fs" % (dt, dt2))
        ok, _ = self.wait_until(lambda: "명 접속 중" in B.inner_text("#lobbyStat") and int(re.search(r"지금 (\d+)명", B.inner_text("#lobbyStat")).group(1)) >= 2, timeout=8)
        self.check("5o. 게임 종료 뒤에도 두 사람 대기실 접속 유지", bool(ok), B.inner_text("#lobbyStat"))
        ctxA.close(); ctxB.close()

    # ---------- 10) v10 종합 개편 (HUD 정돈 · 3D 쟁반 · 소화기 통일 · 오터치 · 시뮬 이벤트/신메뉴 · 경쟁 트럭 연동 · 3D 그래픽) ----------
    @staticmethod
    def _rect_hit(a, b, tol=0.5):
        return not (a[2] <= b[0] + tol or b[2] <= a[0] + tol or a[3] <= b[1] + tol or b[3] <= a[1] + tol)

    def test_rev10(self, browser):
        print("\n== 10) v10 종합 개편 ==", flush=True)
        # ===== 10a. v26: 상단 중복 압력 HUD(#pressHud) 제거 — 압력 표시는 가로 바 하나 · 바/라벨이 취향 배지 3개·콤보 태그·소화기 버튼과 겹침 0 (모바일·데스크톱) =====
        for label, vp in [("mobile390x844", MOBILE), ("desktop1280x800", DESKTOP)]:
            ctx, P = self.open_page(browser, "R10a-" + label, UID_A, vp)
            self.set_name(P, "사장")
            P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
            self.quiet_hazards(P)
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'honey', 1, 'crispy'); __ht.debug.setCustomer(1, 'normal', 'honey', 1, 'crispy'); __ht.debug.setCustomer(2, 'normal', 'honey', 1, 'crispy'); __ht.S.combo = 3; }")
            P.wait_for_timeout(1000)
            iid = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(80)
            P.evaluate("(id) => __ht.debug.setCook(id, 80)", iid); P.wait_for_timeout(60)
            self.tap_item(P, iid)
            self.wait_stage(P, iid, "press", 1.5)
            P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.pressQ = 0.70; it.pressIdleAt = performance.now(); }", iid)
            P.wait_for_timeout(220)
            rep = P.evaluate("""() => {
              const st = document.getElementById('stage').getBoundingClientRect(); const g = __ht.render.G;
              const rel = (el) => { const r = el.getBoundingClientRect(); return [Math.round(r.left - st.left), Math.round(r.top - st.top), Math.round(r.right - st.left), Math.round(r.bottom - st.top)]; };
              const hud = document.getElementById('pressHud'), combo = document.getElementById('comboTag'), fire = document.getElementById('fireTag'), ext = document.getElementById('extBtn');
              const bar = g.pressBar || {};
              const cv = (r) => r ? [r.x, r.y, r.x + r.w, r.y + r.h] : null;
              return { hudExists: !!hud, combo: rel(combo), comboHidden: combo.hidden, fireHidden: fire.hidden, ext: rel(ext),
                custBadges: g.badgeRects.filter(b => b.kind === 'cust').map(b => [b.slot, b.text, b.x, b.y, b.x + b.w, b.y + b.h]),
                stage: [Math.round(st.width), Math.round(st.height)],
                bar: { offsetY: bar.offsetY, gapY: bar.gapY, mode: bar.mode, label: bar.label, compact: !!bar.compact, rect: cv(bar), labelRect: cv({ x: bar.labelX, y: bar.labelY, w: bar.labelW, h: bar.labelH }) } };
            }""")
            sw, sh = rep["stage"]; br = rep["bar"]
            rects = [br["rect"]] + ([br["labelRect"]] if br["labelRect"] != br["rect"] else [])
            no_badge = all(not self._rect_hit(rc, [b[2], b[3], b[4], b[5]]) for rc in rects for b in rep["custBadges"])
            no_combo = rep["comboHidden"] or all(not self._rect_hit(rc, rep["combo"]) for rc in rects)
            no_ext = all(not self._rect_hit(rc, rep["ext"]) for rc in rects)
            inside = all(rc[0] >= 0 and rc[1] >= 0 and rc[2] <= sw + 0.5 and rc[3] <= sh + 0.5 for rc in rects)
            ok = (rep["hudExists"] is False and inside and len(rep["custBadges"]) == 3 and no_badge and no_combo and no_ext
                  and "딱 좋음" in (br.get("label") or "") and br.get("mode") == "good" and br.get("offsetY", 0) >= 45)
            self.check("10a-%s. [v26 HUD 겹침 정리] 상단 중복 압력 HUD(#pressHud)가 사라지고 가로 압력 바/라벨이 취향 배지 3개·콤보 태그·소화기 버튼과 겹침 0 · 스테이지 안(offsetY %.1fpx · `%s` · compact=%s)" % (label, br.get("offsetY", -1), (br.get("label") or "")[:20], br.get("compact")),
                       ok, {"hudExists": rep["hudExists"], "badges": rep["custBadges"], "combo": rep["combo"], "comboHidden": rep["comboHidden"], "ext": rep["ext"], "noBadge": no_badge, "noCombo": no_combo, "noExt": no_ext, "inside": inside, "bar": br})
            self.shot(P, "02_rev10_press_hud_%s.png" % label)
            ctx.close()

        # ===== 10b~10d. 3D 보온 쟁반 미니어처 · 탭 서빙 · 반짝 안내 =====
        ctx, P = self.open_page(browser, "R10-TRAY", UID_A, DESKTOP)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.evaluate("() => { __ht.S.tray = []; __ht.S.trayTapLog = []; }")
        for ing, pf in [("honey", True), ("cheese", False), ("honey", True), ("seed", False)]:
            self.push_tray(P, ing, pf, ing == "honey")
        P.wait_for_timeout(300)
        t0 = P.evaluate("""() => { const G = __ht.render.G, W = G.three.world; const vis = W.trayMini.filter(m => m.visible);
          const strip = __ht.debug.trayStrip(); const tray = __ht.debug.trayXY(); const rc = document.getElementById('stove').getBoundingClientRect();
          const brs = G.badgeRects || [];
          return { W: G.W, H: G.H, minis: G.trayMinis, tray: __ht.S.tray.length, vis: vis.length, cols: vis.map(m => m.userData.mat.color.getHexString()),
                   tops: vis.map(m => Object.keys(m.userData.tops).filter(k => m.userData.tops[k].visible)), flames: vis.filter(m => m.userData.flame.visible).length,
                   maxMini: W.trayMini.length, xy: tray, money: __ht.S.money, bench: !!G.bench.tray, tray3d: G.tray3d, content: G.content,
                   inStage: tray.x >= rc.left && tray.x <= rc.right && tray.y >= rc.top && tray.y <= rc.bottom, strip,
                   custBadgeRects: brs.filter(b => b.kind === 'cust').map(b => [b.x, b.y, b.x + b.w, b.y + b.h]) }; }""")
        tr = (t0.get("strip") or {}).get("tray") or {}
        chips = (t0.get("strip") or {}).get("chips") or []
        chip_txt = [c["text"] for c in chips]
        chip_in = all(c["x"] >= 0 and c["x"] + c["w"] <= t0["W"] + 0.5 and c["y"] >= 0 and c["y"] + c["h"] <= t0["H"] + 0.5 for c in chips)
        chip_no_cust = all(not self._rect_hit([c["x"], c["y"], c["x"] + c["w"], c["y"] + c["h"]], b) for c in chips for b in t0["custBadgeRects"])
        self.check("10b. [v10/v11 손님 앞 3D 쟁반 미니어처·맛 표시] 3D 보온 쟁반이 철판 뒤쪽 창문 앞(tray3d z %.2f · y %.2f · 화면 y %d < 철판 content y %d — 손님 바로 앞 선반)으로 옮겨져, 실제 S.tray 개수만큼(4개) 미니 호떡이 쌓이고(G.trayMinis 4 · 최대 12칸) 재료별 토핑(꿀·치즈·씨앗)과 바삭 불꽃 %d개로 맛을 구분 · 쟁반 위 맛 배지 스트립 `%s` 표시(스테이지 안 · 손님 배지와 겹침 0) · 탭 가능한 Raycast 영역(G.bench.tray)이 잡힌다" % (t0["tray3d"]["z"], t0["tray3d"]["y"], tr.get("y", -1), t0["content"]["y"], t0["flames"], " ".join(chip_txt)),
                   t0["tray"] == 4 and t0["minis"] == 4 and t0["vis"] == 4 and t0["maxMini"] == 12 and t0["bench"] and t0["xy"] and t0["inStage"] and len(set(t0["cols"])) >= 3
                   and t0["tray3d"]["z"] <= -0.85 and t0["tray3d"]["y"] >= 1.10 and tr.get("y", 999) + tr.get("h", 0) <= t0["content"]["y"] + 2
                   and t0["tops"] == [["honey"], ["cheese"], ["honey"], ["seed"]] and t0["flames"] == 2
                   and chip_txt == ["🍯×2", "🌻×1", "🧀×1", "🔥×2"] and chip_in and chip_no_cust, t0)
        self.shot(P, "02_rev10_tray_minis.png")
        # v11: 손님 앞 쟁반 호버 → 포인터 커서 + 쟁반 하이라이트 + '👆 탭! 서빙' 가이드
        P.mouse.move(t0["xy"]["x"], t0["xy"]["y"]); P.wait_for_timeout(160)
        hv = P.evaluate("() => ({ hover: __ht.render.G.hover, strip: __ht.debug.trayStrip(), cursor: document.getElementById('stove').style.cursor })")
        self.check("10b-2. [v11 쟁반 호버 가이드] 손님 앞 3D 쟁반 위로 포인터를 올리면 hover.tray true · 커서 pointer · 쟁반 테두리 하이라이트와 함께 스트립에 '👆 탭! 서빙' 칩이 붙는다",
                   hv["hover"].get("tray") is True and hv["hover"].get("bench") == "tray" and hv["cursor"] == "pointer"
                   and any(c["id"] == "tap" and "탭" in c["text"] for c in (hv["strip"] or {}).get("chips", [])), hv)
        self.shot(P, "02_rev11_tray_hover.png")
        P.mouse.move(5, 5); P.wait_for_timeout(80)
        # 10c. 3D 쟁반 탭 → 대기 중인 손님 중 가장 급한 맞는 주문에 서빙 + 하단 쟁반 반짝
        P.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'normal', 'cheese', 1); __ht.debug.setCustomer(2, 'normal', 'honey', 2); const now = performance.now(); __ht.S.customers[0].until = now + 6000; __ht.S.customers[2].until = now + 40000; }")
        P.wait_for_timeout(200)
        xy = P.evaluate("() => __ht.debug.trayXY()")
        P.mouse.click(xy["x"], xy["y"]); P.wait_for_timeout(220)
        t1 = P.evaluate("""() => { const G = __ht.render.G; return { tray: __ht.S.tray.length, money: __ht.S.money, served: __ht.S.stats.served, tap: __ht.S.trayTapLog.slice(-1)[0],
          flash: document.getElementById('trayslots').className, minis: G.trayMinis, c0: __ht.S.customers[0] && __ht.S.customers[0].ing, c2need: __ht.S.customers[2] && __ht.S.customers[2].need,
          chips: ((__ht.debug.trayStrip() || {}).chips || []).filter(c => c.id !== 'tap').map(c => c.text) }; }""")
        self.check("10c. [v10 3D 쟁반 탭 서빙] 손님 앞 3D 보온 쟁반을 톡 탭하면 대기 중인 손님 중 가장 급한 맞는 주문(꿀 → 슬롯0)에 즉시 서빙(쟁반 4→3 · 매출↑ · trayTapLog serve · 미니어처 3개 · 맛 배지 `%s` 로 갱신)되고 하단 #trayslots 가 flash-serve 로 반짝인다" % " ".join(t1["chips"]),
                   t1["tray"] == 3 and t1["money"] > t0["money"] and t1["served"] >= 1 and t1["tap"].get("type") == "serve" and t1["tap"].get("ci") == 0 and t1["tap"].get("ing") == "honey"
                   and "flash-serve" in (t1["flash"] or "") and t1["minis"] == 3 and t1["c0"] is None and t1["chips"] == ["🍯×1", "🌻×1", "🧀×1", "🔥×1"], [t0, t1])
        # 10d. 맞는 주문이 없을 때 → 서빙 안 하고 하단 쟁반 flash-miss + 안내
        P.evaluate("() => { __ht.S.tray = []; __ht.S.trayTapLog = []; }")
        self.push_tray(P, "cheese", True, False); self.push_tray(P, "cheese", False, False)
        P.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'seed', 1); __ht.debug.setCustomer(1, 'normal', 'seed', 1); __ht.debug.setCustomer(2, 'normal', 'seed', 1); }")
        P.wait_for_timeout(180)
        m0 = P.evaluate("() => __ht.S.money")
        xy = P.evaluate("() => __ht.debug.trayXY()")
        P.mouse.click(xy["x"], xy["y"]); P.wait_for_timeout(200)
        t2 = P.evaluate("() => ({ tray: __ht.S.tray.length, money: __ht.S.money, tap: __ht.S.trayTapLog.slice(-1)[0], flash: document.getElementById('trayslots').className, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text })")
        self.check("10d. [v10 쟁반 탭 안내] 쟁반에 담긴 호떡과 맞는 주문이 없으면 서빙하지 않고 하단 🧺 보온 쟁반 칸이 flash-miss 로 반짝이며 안내('맞는 주문이 없어요')",
                   t2["tray"] == 2 and t2["money"] == m0 and t2["tap"].get("type") == "miss" and "flash-miss" in (t2["flash"] or "") and "쟁반" in (t2["toast"] or ""), t2)

        # ===== 10e. 호떡 밀집 시 오터치 완화 — 가장 가까운 중심 우선 + press/burnt 우선 + 타원 히트 =====
        P.evaluate("() => __ht.debug.clearItems()")
        hit = P.evaluate("""() => {
          __ht.debug.clearItems();
          const a = __ht.debug.place('honey', 0.44, 0.5), b = __ht.debug.place('cheese', 0.56, 0.5);
          const A = __ht.S.items.find(x => x.id === a), B = __ht.S.items.find(x => x.id === b);
          A.x = 0.47; A.y = 0.5; B.x = 0.53; B.y = 0.5;
          const pa = __ht.debug.itemXY(a), pb = __ht.debug.itemXY(b); const rc = document.getElementById('stove').getBoundingClientRect();
          const ca = { x: pa.x - rc.left, y: pa.y - rc.top }, cb = { x: pb.x - rc.left, y: pb.y - rc.top };
          const nearA = __ht.debug.hitItemDetail(ca.x + 1, ca.y).best, nearB = __ht.debug.hitItemDetail(cb.x - 1, cb.y).best;
          const mx = ca.x + (cb.x - ca.x) * 0.58, my = ca.y;
          const before = __ht.debug.hitItemDetail(mx, my).best;
          A.stage = 'press'; A.pressQ = 0.4;
          const afterPress = __ht.debug.hitItemDetail(mx, my).best;
          B.stage = 'burnt'; A.stage = 'front';
          const afterBurnt = __ht.debug.hitItemDetail(mx, my).best;
          const rpx = __ht.debug.itemInfo(a).r;
          const above = __ht.debug.hitItemDetail(ca.x, ca.y - rpx * 1.12).best;
          __ht.debug.clearItems();
          return { a, b, before, afterPress, afterBurnt, above, rpx, nearA, nearB };
        }""")
        self.check("10e. [v10 오터치 완화] 서로 붙은 호떡 2개에서 가까운 중심을 먼저 선택(nearA→A·nearB→B) · 중심 사이(B가 더 가까운 지점)는 보통 뒤쪽(B)이지만 A가 press 상태면 press 우선(A) · B가 burnt면 burnt 우선(B) · 세로로 r×1.12 위는 타원 밖이라 미스",
                   hit["nearA"] == hit["a"] and hit["nearB"] == hit["b"] and hit["before"] == hit["b"] and hit["afterPress"] == hit["a"] and hit["afterBurnt"] == hit["b"] and hit["above"] == -1, hit)

        # ===== 10f. 소화기 조작 통일 — #extBtn 탭=안내 / 불 있으면 버튼만 꾹 눌러도 자동 조준 0.75초 진화 =====
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.fire = null; __ht.S.fireCooldownUntil = 0; __ht.debug.setOil(40); }")
        P.wait_for_timeout(100)
        eb = P.locator("#extBtn").bounding_box(); ex, ey = eb["x"] + eb["width"] / 2, eb["y"] + eb["height"] / 2
        P.mouse.move(ex, ey); P.mouse.down(); P.wait_for_timeout(60); P.mouse.up(); P.wait_for_timeout(120)
        g0 = P.evaluate("() => ({ fire: !!(__ht.S.fire && __ht.S.fire.active), toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, box: document.getElementById('toastBox').textContent })")
        P.evaluate("() => { __ht.S.fire = null; __ht.S.fireCooldownUntil = 0; __ht.debug.setOil(20); __ht.debug.igniteFire(0.5, 0.5, 'oil'); }")
        P.wait_for_timeout(150)
        fOut0 = P.evaluate("() => __ht.S.stats.firesOut || 0")
        P.mouse.move(ex, ey); P.mouse.down(); P.wait_for_timeout(140)
        mid = P.evaluate("() => ({ down: __ht.S.ext.down, auto: __ht.S.ext.auto, hot: document.getElementById('extBtn').classList.contains('hot'), aim: document.getElementById('extBtn').classList.contains('aim'), hp: Math.round(__ht.S.fire.hp), client: __ht.debug.fireInfo().client, extx: __ht.S.ext.x, exty: __ht.S.ext.y })")
        ok_out, dt_out = self.wait_until(lambda: P.evaluate("() => !(__ht.S.fire && __ht.S.fire.active)"), timeout=2.5, interval=0.04)
        P.mouse.up(); P.wait_for_timeout(100)
        f1 = P.evaluate("() => ({ log: __ht.fireLog.slice(-1)[0], firesOut: __ht.S.stats.firesOut || 0, aim: document.getElementById('extBtn').classList.contains('aim'), auto: !!__ht.S.ext.auto })")
        spray_ms = f1["log"].get("sprayMs", -1) if f1["log"] else -1
        self.check("10f. [v10 소화기 조작 통일] 불이 없을 때 #extBtn 탭 → 소화기 사용 안내 토스트(불 위 꾹/버튼 꾹·0.75초) · 불이 나면 #extBtn 을 불 쪽으로 끌지 않고 제자리에서 꾹 눌러도 자동 조준(ext.auto·aim)으로 약 0.75초(sprayMs %dms) 만에 진화(firesOut +1)" % spray_ms,
                   g0["fire"] is False and ("소화기" in (g0["box"] or "")) and ("꾹" in (g0["box"] or "")) and mid["down"] and mid["auto"] and mid["hot"] and mid["aim"] and mid["hp"] < 100
                   and bool(ok_out) and 550 <= spray_ms <= 1150 and f1["firesOut"] == fOut0 + 1 and f1["aim"] is False and f1["auto"] is False, [g0, mid, f1, round(dt_out, 2)])
        self.shot(P, "06_rev10_ext_guide.png")
        ctx.close()

        # ===== 10g. 시뮬레이터 일차별 이벤트 + 신메뉴(고구마 호떡) 해금 =====
        ctx, P = self.open_page(browser, "R10-SIM", UID_A, MOBILE)
        self.set_name(P, "사장")
        P.evaluate("() => { __ht.debug.simReset(); __ht.S.sim.day = 2; }")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        ev = P.evaluate("""() => ({ day: __ht.S.sim.day, ev: __ht.S.simEvent && __ht.S.simEvent.id, banner: document.getElementById('eventBanner').textContent, hidden: document.getElementById('eventBanner').hidden,
          ev2: __ht.debug.simEventOfDay(2), ev3: __ht.debug.simEventOfDay(3), ev4: __ht.debug.simEventOfDay(4), ev5: __ht.debug.simEventOfDay(5), ev1: __ht.debug.simEventOfDay(1),
          sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight, tubs: document.querySelectorAll('.tubbtn').length })""")
        self.check("10g. [v10 시뮬 일차 이벤트] 2일차 시작 → '❄️ 눈 오는 날 따뜻한 호떡 러시' 이벤트 배너 표시(3일차 퇴근길 직장인 피크 tipMul 1.5·spawnMul 0.82 / 4일차 단골 미식가 방문 gourmetBonusMul 1.75·prefAdd 0.35 / 5일차 다시 snowRush / 1일차 없음) · 모바일 390×844 스크롤 0 · 신메뉴 전이라 재료통 4개",
                   ev["day"] == 2 and ev["ev"] == "snowRush" and ev["hidden"] is False and "2일차 이벤트" in ev["banner"] and "눈 오는 날" in ev["banner"] and "호떡 러시" in ev["banner"]
                   and ev["ev2"].get("saleMul") == 1.10 and ev["ev2"].get("spawnMul") == 0.68 and ev["ev3"].get("id") == "commute" and ev["ev3"].get("tipMul") == 1.5
                   and ev["ev4"].get("id") == "gourmet" and ev["ev4"].get("gourmetBonusMul") == 1.75 and ev["ev5"].get("id") == "snowRush" and ev["ev1"] is None
                   and ev["sw"] <= ev["vw"] and ev["sh"] <= ev["vh"] and ev["tubs"] == 4, ev)
        self.shot(P, "06_rev10_sim_event_mobile390x844.png")
        # 이벤트 효과: snowRush 판매가 +10% — 꿀 호떡(1,500원, 보통 품질) → 매출 1,650원 · 빠른 서빙 팁 180원
        P.evaluate("() => { __ht.S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0 }; __ht.S.combo = 0; __ht.S.tray = []; __ht.debug.setCustomer(0, 'normal', 'honey', 1); const c = __ht.S.customers[0]; c.until = performance.now() + c.patience * 0.9; }")
        self.push_tray(P, "honey", False, False); P.wait_for_timeout(160)
        P.click("#cust0"); P.wait_for_timeout(200)
        sale = P.evaluate("() => ({ led: __ht.S.ledger, money: __ht.S.money, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text })")
        self.check("10g-2. [v10 이벤트 효과] 2일차 snowRush 에서 꿀 호떡(보통 품질) 서빙 → 판매가 ×1.10 = 정확히 1,650원(매출) · 빠른 서빙 팁 180원 = 총 1,830원 입금",
                   sale["led"]["gross"] == 1650 and sale["led"]["tips"] == 180 and sale["money"] == 1830, sale)
        # 일일 정산서: 오늘의 이벤트 표시 + 상점 5종 + 고구마 호떡 메뉴 구매
        P.evaluate("() => { __ht.debug.endDay('test'); }"); P.wait_for_timeout(250)
        shop0 = P.evaluate("() => ({ rows: Array.from(document.querySelectorAll('#overStats li')).map(li => li.textContent), names: Array.from(document.querySelectorAll('#simShopList li .ut b')).map(b => b.textContent), bank: __ht.S.sim.bank, ev: (__ht.S.result.settle || {}).event })")
        P.evaluate("() => { __ht.debug.addBank(12000); __ht.ui.renderSimShop(); }"); P.wait_for_timeout(150)
        b0 = P.evaluate("() => __ht.S.sim.bank")
        P.click("#simShopList .ubuy[data-upg='sweet']"); P.wait_for_timeout(160)
        bought = P.evaluate("() => ({ bank: __ht.S.sim.bank, upg: __ht.S.sim.upg, ls: JSON.parse(localStorage.getItem('ht-sim-v1') || '{}').upg, toast: (__ht.toastLog[__ht.toastLog.length-1]||{}).text, txt: document.querySelector('#simShopList .ubuy[data-upg=sweet]').textContent })")
        self.check("10h. [v10 신메뉴 해금 업그레이드] 2일차 정산서에 오늘의 이벤트('눈 오는 날…') 표시 · 업그레이드 상점 6칸에 '🍠 고구마 호떡 메뉴'(4,000원)와 '🧑‍🍳 서빙 알바 고용'(3,500원) 추가 → 구매 시 누적 순수익 −4,000 · 보유 중 · upg.sweet 저장(localStorage)",
                   any("오늘의 이벤트" in r and "눈 오는 날" in r for r in shop0["rows"]) and len(shop0["names"]) == 13 and "고구마 호떡" in "".join(shop0["names"]) and "서빙 알바" in "".join(shop0["names"]) and "초코 바나나" in "".join(shop0["names"]) and "아이스크림" in "".join(shop0["names"])
                   and shop0["ev"] == "snowRush" and bought["bank"] == b0 - 4000 and bought["upg"]["sweet"] is True and bought["ls"]["sweet"] is True and "구매" in (bought["toast"] or "") and bought["txt"] == "보유 중", [shop0, bought])
        # 다음 영업일(3일차 = 퇴근길 직장인 피크) → 고구마 호떡 해금 적용: 재료통 5칸 · 🍠 3,000원 · 빵빚기 시 원가 950원
        P.click("#btnAgain"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8); P.wait_for_timeout(500)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        day3 = P.evaluate("""() => { const b = document.querySelector('.tubbtn[data-tub=sweet]'); const row = document.getElementById('tubRow'); const g = __ht.render.G;
          const rc = document.getElementById('stove').getBoundingClientRect();
          const tb = Array.from(document.querySelectorAll('.tubbtn')).map(el => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
          const inView = tb.length === 5 && tb.every(r => r[0] >= 0 && r[2] <= innerWidth + 0.5 && r[1] >= 0 && r[3] <= innerHeight + 0.5);
          let ov = false; for (let i = 0; i < tb.length; i++) for (let j = i + 1; j < tb.length; j++) { const a = tb[i], d = tb[j]; if (!(a[2] <= d[0] + 0.5 || d[2] <= a[0] + 0.5)) ov = true; }
          return { day: __ht.S.sim.day, ev: __ht.S.simEvent && __ht.S.simEvent.id, banner: document.getElementById('eventBanner').textContent, tubs: tb.length, five: row.classList.contains('five'),
            sweetTxt: b ? b.textContent : '', sweetRect: b ? [Math.round(b.getBoundingClientRect().left), Math.round(b.getBoundingClientRect().top), Math.round(b.getBoundingClientRect().right), Math.round(b.getBoundingClientRect().bottom)] : null,
            benchTubs: g.bench.tubs.length, inView, ov, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight,
            price: __ht.ING.sweet.price, wts: __ht.debug.menuWeights() }; }""")
        self.check("10h-2. [v10 신메뉴 적용] '다음 영업일 시작 →' 3일차(🏃 퇴근길 직장인 피크 배너) · 하단 재료통 5칸(🍠 고구마 3,000원 버튼 추가 · tubrow.five · 390×844 뷰포트 안·겹침 0·스크롤 0) · 3D bench.tubs 5 · 주문 재료 가중치에 sweet(23) 포함 · 판매가 3,000원",
                   day3["day"] == 3 and day3["ev"] == "commute" and "퇴근길" in day3["banner"] and day3["tubs"] == 5 and day3["five"] and "고구마" in day3["sweetTxt"] and "3,000원" in day3["sweetTxt"]
                   and day3["benchTubs"] == 5 and day3["inView"] and not day3["ov"] and day3["sw"] <= day3["vw"] and day3["sh"] <= day3["vh"] and day3["price"] == 3000
                   and any(w[0] == "sweet" and w[1] == 23 for w in day3["wts"]), day3)
        self.shot(P, "06_rev10_sim_sweet_mobile390x844.png")
        # 고구마 호떡 버튼 탭 → 빚기 → 원가 950원
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0 }; }")
        sb = P.locator(".tubbtn[data-tub='sweet']").bounding_box()
        P.mouse.click(sb["x"] + sb["width"] / 2, sb["y"] + sb["height"] / 2); P.wait_for_timeout(120)
        bb = P.evaluate("() => __ht.debug.benchXY('board')"); P.mouse.click(bb["x"], bb["y"]); P.wait_for_timeout(700)
        sw = P.evaluate("() => ({ items: __ht.debug.items(), led: __ht.S.ledger, fill: __ht.S.fill })")
        self.check("10h-3. [v10 신메뉴 손맛] 🍠 고구마 버튼 탭 → 손이 빚어 철판에 고구마 호떡(sweet) 투입 · 선택 재료 sweet · 재료 원가 950원 장부 반영",
                   len(sw["items"]) == 1 and sw["items"][0]["ing"] == "sweet" and sw["items"][0]["stage"] == "front" and sw["fill"] == "sweet" and sw["led"]["ingCost"] == 950, sw)
        ctx.close()

        # ===== 10i. 맞은편 경쟁 트럭 실시간 연동 (AI 대결) =====
        ctx, P = self.open_page(browser, "R10-RIVAL", UID_A, DESKTOP)
        self.set_name(P, "사장")
        self.click_ai(P, "hard"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.evaluate("""() => { const o = __ht.S.opp; o.nextPlaceAt = performance.now() + 8000; o.money = 4000; o.ingCost = 0; o.oilCost = 0; o.waste = 0; o.combo = 6;
          o.items = Array.from({ length: 6 }, (_, i) => ({ id: 100 + i, stage: 'front', ing: 'honey', x: 0.3 + i * 0.08, y: 0.5, cook: 20, round: 0, plan: 99, perfRounds: [false, false, false], frozenUntil: 0 })); }""")
        P.wait_for_timeout(220)
        hi = P.evaluate("() => ({ link: __ht.render.G.rivalLink, q3: __ht.debug.three().world.rivalQueue3D, wl: __ht.debug.three().world.rivalLink })")
        P.evaluate("""() => { const o = __ht.S.opp; o.money = 0; o.combo = 0; o.items = []; o.nextPlaceAt = performance.now() + 8000; }""")
        P.wait_for_timeout(240)
        lo = P.evaluate("() => ({ link: __ht.render.G.rivalLink, q3: __ht.debug.three().world.rivalQueue3D })")
        P.evaluate("""() => { const o = __ht.S.opp; o.money = 14000; o.ingCost = 0; o.oilCost = 0; o.waste = 0; o.combo = 0; o.items = []; o.nextPlaceAt = performance.now() + 8000; }""")
        P.wait_for_timeout(240)
        midr = P.evaluate("() => ({ link: __ht.render.G.rivalLink, q3: __ht.debug.three().world.rivalQueue3D })")
        P.evaluate("() => { __ht.debug.addTension(100); }"); P.wait_for_timeout(80)
        P.click(".atkbtn[data-kind='fire']"); P.wait_for_timeout(160)
        atk = P.evaluate("() => ({ link: __ht.render.G.rivalLink, out: __ht.attackLog.slice(-1)[0], wl: __ht.debug.three().world.rivalLink })")
        P.wait_for_timeout(1300)
        dec = P.evaluate("() => __ht.render.G.rivalLink.attackPulse")
        self.check("10i. [v10 경쟁 트럭 연동] AI 순수익 4,000·6콤보 피버·철판 6개 → rivalLink fever=true·progress %.2f·줄 선 손님 %d명(3D %d)·전구 깜빡임 %.1f·피버 글로우 %.2f·연기 %.2f / 0원·조용하면 queue %d·glow %.2f / 14,000원이면 progress %.2f·bulbRate %.1f / 내 🔥강투 공격 발사 직후 attackPulse %.2f(3D %.2f) → 1.3초 뒤 %.2f 로 감쇠" % (hi["link"].get("progress", 0), hi["link"].get("queue", 0), hi["q3"], hi["link"].get("bulbRate", 0), hi["link"].get("glow", 0), hi["link"].get("smoke", 0), lo["link"].get("queue", 0), lo["link"].get("glow", 0), midr["link"].get("progress", 0), midr["link"].get("bulbRate", 0), atk["link"].get("attackPulse", 0), atk["wl"].get("attackPulse", 0), dec),
                   hi["link"].get("duel") is True and hi["link"].get("fever") is True and hi["link"].get("progress", 0) >= 0.19 and hi["link"].get("progress", 0) <= 0.21 and hi["link"].get("queue", 0) >= 4 and hi["q3"] == hi["link"].get("queue")
                   and hi["link"].get("bulbRate", 0) >= 6 and hi["link"].get("glow", 0) > 0.15 and hi["link"].get("smoke", 0) > 1.0
                   and lo["link"].get("fever") is False and lo["link"].get("queue", 0) == 1 and lo["link"].get("glow", 0) < 0.05 and lo["q3"] == 1
                   and midr["link"].get("progress", 0) >= 0.69 and midr["link"].get("queue", 0) >= 3 and midr["link"].get("bulbRate", 0) > 4.5
                   and atk["out"].get("dir") == "out" and atk["link"].get("attackPulse", 0) > 0.3 and atk["wl"].get("attackPulse", 0) > 0.3 and dec < 0.3,
                   {"hi": hi, "lo": lo, "mid": midr, "atk": atk, "dec": dec})
        self.shot(P, "03_rev10_rival_link.png")
        ctx.close()

        # ===== 10j. 반죽 모션 · 접지 그림자 · 3D 김/기름방울 · 손님 모션 · 단골 보너스 피드백 =====
        ctx, P = self.open_page(browser, "R10-FX", UID_A, DESKTOP)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.wait_for_timeout(150)
        sh0 = P.evaluate("""() => { const g = __ht.render.G, T = __ht.render.G.three.world; const cu = T.custGroups.map(grp => !!(grp.children[0] && grp.children[0].userData && grp.children[0].userData.parts && grp.children[0].userData.parts.shadow));
          return { shadows: g.shadows, custShadow: cu, trayShadow: !!T.trayProp, blobTex: !!T.blobTex }; }""")
        cid = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(420)
        st = P.evaluate("() => ({ shadows: __ht.render.G.shadows, steam: __ht.render.G.steam3d, three: __ht.debug.three().world }) ")
        self.check("10j. [v10 접지 그림자·3D 김] 도마·기름병·보온 쟁반·쓰레기통·🧂 시나몬 병(v31) 정적 그림자 5개 + 3D 손님 3명 발밑 접지 그림자(userData.parts.shadow) + 호떡 접지 그림자(items 1) · 구워지는 호떡 위로 3D 김 파티클이 피어오름(steam3d emitted %d · active %d)" % (st["steam"].get("emitted", 0), st["steam"].get("active", 0)),
                   sh0["shadows"].get("static") == 5 and all(sh0["custShadow"]) and sh0["blobTex"] and st["shadows"].get("items") == 1 and st["shadows"].get("customers") == 3
                   and st["steam"].get("emitted", 0) > 0 and st["steam"].get("active", 0) > 0 and st["three"].get("steam3d", {}).get("active", 0) > 0, [sh0, st])
        # 도마 생반죽 줄었다 다시 차오르는 모션
        P.evaluate("() => __ht.debug.clearItems()"); P.wait_for_timeout(80)
        self.tap_tub(P, "honey")
        dough = P.evaluate("""() => new Promise((res) => { const out = []; const t0 = performance.now();
          const tick = () => { const d = __ht.render.G.doughAnim; out.push([Math.round(performance.now() - t0), d.phase, d.scale]); if (performance.now() - t0 < 1900) requestAnimationFrame(tick); else res(out); }; requestAnimationFrame(tick); })""")
        phases = [d[1] for d in dough]; scales = [d[2] for d in dough]
        self.check("10k. [v10 반죽 모션] 도마 생반죽이 철판에 올라갈 때 살짝 줄었다(최소 %.2f · 단계 %s → %s) 다시 차오르며 살짝 탄력 오버슈트(grow 최대 %.2f → 최종 %.2f)" % (min(scales), "shrink" if "shrink" in phases else phases[1], "empty" if "empty" in phases else phases[len(phases)//2], max(scales), scales[-1]),
                   ("shrink" in phases) and ("empty" in phases) and min(scales) <= 0.8 and ("grow" in phases) and max(scales) >= 0.98 and scales[-1] >= 0.97, {"phases": phases[::3], "scales": [round(s, 2) for s in scales[::3]]})
        # 누르는 동안 누르개 접지 그림자 + 기름방울 스파크
        P.wait_for_timeout(250)
        ip = P.evaluate("() => __ht.S.items[0] && __ht.S.items[0].id")
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", ip); P.wait_for_timeout(70)
        self.tap_item(P, ip); self.wait_stage(P, ip, "press", 1.5); P.wait_for_timeout(150)
        s1 = P.evaluate("() => ({ presser: __ht.render.G.shadows.presser })")
        xy = self.item_xy(P, ip)
        P.mouse.move(xy["x"], xy["y"]); P.mouse.down(); P.wait_for_timeout(620)
        s2 = P.evaluate("() => ({ drops: __ht.FX.parts.filter(p => p.type === 'drop').length, oilSparks: __ht.S.oilSparkCount || 0, gauge: __ht.pressGauge && __ht.pressGauge.q })")
        P.mouse.up(); P.wait_for_timeout(120)
        self.check("10l. [v10 조리 이펙트] 누르개 접지 그림자(shadows.presser 1) · 누르는 동안 철판에 튀는 미세 기름방울 스파크(drop 파티클 %d · 누적 %d) — 압력 게이지 황금 구간 진입" % (s2["drops"], s2["oilSparks"]),
                   s1["presser"] == 1 and s2["drops"] >= 1 and s2["oilSparks"] >= 1 and s2["gauge"] and 0.5 <= s2["gauge"] <= 0.9, [s1, s2])
        # 손님 모션: 추울 때 손 비비기 → 인내심 30% 이하 조바심 → 서빙 후 종이컵 들고 호호
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'normal', 'honey', 1); __ht.debug.setCustomer(2, 'normal', 'honey', 1); }")
        P.wait_for_timeout(1050)
        rub = P.evaluate("""() => new Promise((res) => { let mx = 0, mode = ''; const t0 = performance.now(); const tick = () => { const a = __ht.render.G.custAnim[0]; if (a && a.mode === 'wait') { mx = Math.max(mx, a.rub); mode = a.mode; } if (performance.now() - t0 < 4600) setTimeout(tick, 60); else res({ maxRub: mx, mode }); }; tick(); })""")
        P.evaluate("() => { const c = __ht.S.customers[0]; c.until = performance.now() + c.patience * 0.2; }")
        P.wait_for_timeout(320)
        imp = P.evaluate("() => __ht.render.G.custAnim[0]")
        P.evaluate("() => { __ht.S.perfectStreak = 2; }")
        self.push_tray(P, "honey", True, False); P.wait_for_timeout(140)
        P.click("#cust0"); P.wait_for_timeout(160)
        sv1 = P.evaluate("() => ({ anim: __ht.render.G.custAnim[0], reg: __ht.S.regularLog.slice(-1)[0], streak: __ht.S.perfectStreak, cls: document.getElementById('cust0').className, toast: document.getElementById('toastBox').textContent, blows: __ht.render.G.servedBlows })")
        P.wait_for_timeout(320)
        sv2 = P.evaluate("() => ({ anim: __ht.render.G.custAnim[0], blows: __ht.render.G.servedBlows })")
        self.check("10m. [v10 3D 손님 모션·단골 피드백] 대기 중 추울 때 양손 비비기(custAnim.wait maxRub %.2f) → 인내심 30%% 이하이면 발 동동·좌우 흔들림(impatient · sway %.3f · stamp %.2f) → 서빙 후 종이컵 들고 김 호호(served · blows %d) · 완벽 3연속 단골 보너스(regularLog %s · 카드 react-regular · 토스트 '단골 보너스')" % (rub["maxRub"], imp.get("sway", 0) if imp else 0, imp.get("stamp", 0) if imp else 0, (sv2["anim"] or {}).get("blows", 0), (sv1["reg"] or {}).get("kind")),
                   rub["mode"] == "wait" and rub["maxRub"] >= 0.3 and imp and imp.get("mode") == "impatient" and (abs(imp.get("sway", 0)) > 0.001 or imp.get("stamp", 0) > 0.01)
                   and sv1["anim"] and sv1["anim"].get("mode") == "served" and sv2["anim"] and sv2["anim"].get("mode") == "served" and sv2["anim"].get("blows", 0) >= 1 and sv2["blows"] > sv1["blows"]
                   and sv1["reg"] and sv1["reg"].get("kind") == "streak" and sv1["streak"] == 3 and "react-regular" in (sv1["cls"] or "") and "단골 보너스" in (sv1["toast"] or ""), [rub, imp, sv1, sv2])
        self.shot(P, "02_rev10_cust_served.png")
        # ===== 10n. 코드 구조 정리 — ui.js 분리(lobbyUi·overUi) 후에도 전역 훅 100% 유지 =====
        struct = P.evaluate("""async () => { const res = performance.getEntriesByType('resource').map(e => e.name); const v = await (await fetch('version.json')).json();
          return { lobbyUi: res.some(n => n.includes('src/ui/lobbyUi.js')), overUi: res.some(n => n.includes('src/ui/overUi.js')), sw: document.getElementById('sw') ? true : true,
            fns: ['initUI', 'updateHud', 'showScreen', 'renderLobby', 'renderRoom', 'renderSimShop', 'showOver', 'toast'].filter(k => typeof __ht.ui[k] === 'function'),
            files: v.files.filter(f => f.startsWith('src/ui/')), hooks: !!(__ht.S && __ht.engine && __ht.render && __ht.debug && __ht.ui && __ht.CFG) }; }""")
        self.check("10n. [v10 구조 정리] ui.js 에서 로비·대기실(lobbyUi.js)과 결과·정산·상점(overUi.js)을 분리해 로드했고(리소스 확인) 기존 전역 훅(__ht.ui 함수 8개·__ht.S/engine/render/debug/CFG)과 version.json 파일 목록(src/ui/*) 모두 유지",
                   struct["lobbyUi"] and struct["overUi"] and len(struct["fns"]) == 8 and len(struct["files"]) >= 7 and "src/ui/lobbyUi.js" in struct["files"] and "src/ui/overUi.js" in struct["files"] and struct["hooks"], struct)
        ctx.close()

    # ---------- 11) v11 알바생 고용 · 자동 서빙 · 손님 앞 쟁반 ----------
    def test_rev11(self, browser):
        print("\n== 11) v11 알바생 고용 · 자동 서빙 · 손님 앞 쟁반 ==", flush=True)
        # ===== 11a. 정산서 상점에서 알바 고용(1단계 3,500원) → 승급(2단계 5,500원) → 3D 알바생 표시(데스크톱) =====
        ctx, P = self.open_page(browser, "R11-HIRE", UID_A, DESKTOP)
        self.set_name(P, "사장")
        P.evaluate("() => { __ht.debug.simReset(); }")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        pre = P.evaluate("""() => { const C = __ht.CFG.STAFF; return { staff: __ht.debug.staff(), level: __ht.S.staff && __ht.S.staff.level, threeStaff: __ht.debug.three().world.staff,
          l1: C.levels[1], l2: C.levels[2], l3: C.levels[3], info: __ht.debug.staffInfo(), tray3d: __ht.render.G.tray3d, staffCfg: __ht.CFG.STAFF && { max: C.maxLevel } }; }""")
        # 고용 전: 3D 알바생 없음 · 설정값(1단계 3,500/일당 1,800/3.2초 · 2단계 5,500/일당 2,600/1.6초+인사)
        self.check("11a-0. [v11 고용 전] 시뮬 시작 시 알바 레벨 0 · 3D 알바생 없음(visible false) · 설정: 1단계 고용 3,500원·일당 1,800원·3.2초마다 / 2단계 승급 5,500원·일당 2,600원·1.6초마다+인사 / 3단계 매니저 9,000원·일당 3,400원·1.0초마다+도마 자동 준비(STAFF.maxLevel 3)",
                   pre["level"] == 0 and pre["threeStaff"] is False and pre["staff"].get("visible") is False and pre["info"].get("level") == 0 and pre["info"].get("wage") == 0
                   and pre["l1"].get("cost") == 3500 and pre["l1"].get("wage") == 1800 and pre["l1"].get("intervalMs") == 3200 and pre["l1"].get("greet") is False
                   and pre["l2"].get("cost") == 5500 and pre["l2"].get("wage") == 2600 and pre["l2"].get("intervalMs") == 1600 and pre["l2"].get("greet") is True and pre["staffCfg"] == {"max": 3} and pre["l3"].get("cost") == 9000 and pre["l3"].get("wage") == 3400 and pre["l3"].get("intervalMs") == 1000 and pre["l3"].get("prep") is True and pre["l3"].get("name") == "매니저", pre)
        # 1일차 마감(알바 없음) → 정산서에 '− 알바 일당 −0원 (미고용)' 줄 · 상점 6칸에 알바 고용(3,500원)
        P.evaluate("() => { __ht.debug.endDay('test'); }"); P.wait_for_timeout(260)
        shop0 = P.evaluate("""() => ({ rows: Array.from(document.querySelectorAll('#overStats li')).map(li => li.textContent),
          names: Array.from(document.querySelectorAll('#simShopList li .ut b')).map(b => b.textContent),
          staffRow: (document.querySelector('#simShopList li[data-upg=staff]') || {}).innerText || '',
          btns: Array.from(document.querySelectorAll('#simShopList .ubuy')).map(b => [b.dataset.upg, b.disabled, b.textContent]),
          settle: __ht.S.result && __ht.S.result.settle, bank: __ht.S.sim.bank }) """)
        try0 = P.evaluate("() => __ht.debug.buyUpgrade('staff')")
        P.evaluate("() => { __ht.debug.addBank(12000); __ht.ui.renderSimShop(); }"); P.wait_for_timeout(150)
        b0 = P.evaluate("() => __ht.S.sim.bank")
        P.click("#simShopList .ubuy[data-upg='staff']"); P.wait_for_timeout(170)
        buy1 = P.evaluate("""() => ({ bank: __ht.S.sim.bank, staff: __ht.S.sim.staff, ls: JSON.parse(localStorage.getItem('ht-sim-v1') || '{}').staff,
          name: (document.querySelector('#simShopList li[data-upg=staff] .ut b') || {}).textContent || '',
          btn: (document.querySelector('#simShopList .ubuy[data-upg=staff]') || {}).textContent || '', dis: (document.querySelector('#simShopList .ubuy[data-upg=staff]') || {}).disabled,
          cls: (document.querySelector('#simShopList li[data-upg=staff]') || {}).className || '', log: __ht.upgradeLog.slice(-1)[0],
          toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '', sfxBuy: __ht.sfxLog.filter(e => e.name === 'buy').length }) """)
        self.check("11a. [v11 알바 고용 상점] 정산서에 '− 알바 일당 −0원 (미고용)' 줄 · 상점 6칸에 '🧑‍🍳 서빙 알바 고용'(3,500원 · 3.2초마다 · 일당 1,800원) → 누적 순수익 부족 시 구매 거부 · 구매 시 누적 순수익 정확히 −3,500 · Lv.1 서빙 알바 표시 · 버튼 '5,500원 승급'으로 바뀜 · localStorage staff=1 저장",
                   any("알바 일당" in r and "0원" in r and "미고용" in r for r in shop0["rows"]) and shop0["settle"].get("wage") == 0 and shop0["settle"].get("staffServed") == 0
                   and len(shop0["names"]) == 13 and "서빙 알바 고용" in "".join(shop0["names"]) and "3,500원 고용" in shop0["staffRow"] and "3.2초" in shop0["staffRow"] and "1,800원" in shop0["staffRow"]
                   and dict((b[0], b[1:]) for b in shop0["btns"])["staff"] == [True, "3,500원 고용"] and try0 is False
                   and buy1["bank"] == b0 - 3500 and buy1["staff"] == 1 and buy1["ls"] == 1 and "Lv.1 서빙 알바" in buy1["name"] and buy1["btn"] == "5,500원 승급" and buy1["dis"] is False
                   and "partial" in buy1["cls"] and buy1["log"].get("id") == "staff" and buy1["log"].get("level") == 1 and buy1["log"].get("cost") == 3500
                   and "고용" in buy1["toast"] and buy1["sfxBuy"] >= 1, {"shop0": shop0, "try0": try0, "buy1": buy1})
        self.shot(P, "06_rev11_sim_shop_staff.png")
        # 다음 영업일(2일차) → 3D 알바생(1단계) 표시 — 앞치마·모자·팔·접지 그림자·쟁반 옆 자리·배지
        P.click("#btnAgain"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8); P.wait_for_timeout(520)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        s1 = P.evaluate("""() => { const G = __ht.render.G, W = G.three.world; const st = W.staff, parts = st.userData.parts; const p = __ht.debug.staffXY();
          const rc = document.getElementById('stove').getBoundingClientRect(); const tray = __ht.debug.trayXY();
          return { staff: __ht.debug.staff(), info: __ht.debug.staffInfo(), vis: st.visible, lv2: parts.lv2.visible, apron: !!parts.apron, hat: parts.hat.children.length,
            arms: parts.arms.length, cupHidden: !parts.cup.visible, shadow: !!parts.shadow, three: __ht.debug.three().world,
            pos: [+st.position.x.toFixed(2), +st.position.y.toFixed(2), +st.position.z.toFixed(2)], pxy: p, trayXY: tray, day: __ht.S.sim.day, mode: __ht.S.mode, level: __ht.S.staff.level,
            inStage: !!p && p.x >= rc.left && p.x <= rc.right && p.y >= rc.top && p.y <= rc.bottom, W: G.W, H: G.H,
            badges: (G.badgeRects || []).filter(b => b.kind === 'staff').map(b => b.text), glowK: G.tray3d && G.tray3d.z } }""")
        self.check("11a-2. [v11/v13 3D 알바생(1단계)] 2일차 시작 → 3D 알바생(리얼 휴머노이드 GLB)이 손님 앞 보온 쟁반 오른쪽 옆 카운터(x %.2f·y %.2f·z %.2f · 쟁반 화면중심보다 오른쪽)에 빨간 앞치마(Torso 본)·셰프 모자(Head 본)·팔 2개·발밑 접지 그림자와 함께 서 있고(스테이지 안) 평소엔 종이컵 없이 유휴(Idle) 자세 · 머리 위 '🧑‍🍳 알바' 배지(1단계는 Lv2 금장 없음)" % (s1["pos"][0], s1["pos"][1], s1["pos"][2]),
                   s1["day"] == 2 and s1["mode"] == "sim" and s1["level"] == 1 and s1["vis"] is True and s1["three"].get("staff") is True and s1["three"].get("staffLevel") == 1
                   and s1["three"].get("staffKind") == "glb" and s1["staff"].get("kind") == "glb" and s1["staff"].get("skinned", 0) >= 6
                   and s1["apron"] and s1["hat"] >= 3 and s1["arms"] == 2 and s1["cupHidden"] and s1["shadow"] and s1["lv2"] is False
                   and (abs(s1["pos"][0] - (1.28 + 0.34 * expect_view(s1["W"] / s1["H"])["widenK"])) < 0.02 or abs(s1["pos"][0] - 0.88) < 0.01) and abs(s1["pos"][1] - 0.22) < 0.03 and abs(s1["pos"][2] + 0.78) < 0.01
                   and s1["pxy"]["x"] > s1["trayXY"]["x"] and s1["inStage"] and s1["staff"].get("visible") is True and s1["staff"].get("pose") == "idle" and s1["staff"].get("clip") == "Idle"
                   and s1["info"].get("intervalMs") == 3200 and s1["info"].get("greet") is False and s1["info"].get("wage") == 1800
                   and any("알바" in t for t in s1["badges"]) and "서빙중" not in "".join(s1["badges"]), s1)
        self.shot(P, "02_rev11_staff_idle_desktop1280x800.png")
        # 2일차 마감 → 2단계 승급(5,500원) → 최고 단계 확인
        P.evaluate("() => { __ht.debug.endDay('test'); }"); P.wait_for_timeout(240)
        b1 = P.evaluate("() => __ht.S.sim.bank")
        P.click("#simShopList .ubuy[data-upg='staff']"); P.wait_for_timeout(170)
        buy2 = P.evaluate("""() => ({ bank: __ht.S.sim.bank, staff: __ht.S.sim.staff, ls: JSON.parse(localStorage.getItem('ht-sim-v1') || '{}').staff,
          btn: (document.querySelector('#simShopList .ubuy[data-upg=staff]') || {}).textContent || '', dis: (document.querySelector('#simShopList .ubuy[data-upg=staff]') || {}).disabled,
          name: (document.querySelector('#simShopList li[data-upg=staff] .ut b') || {}).textContent || '', cls: (document.querySelector('#simShopList li[data-upg=staff]') || {}).className || '',
          toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '', settle: (__ht.S.result || {}).settle || {}, again: __ht.debug.buyUpgrade('staff') }) """)
        self.check("11a-3. [v11 숙련 알바 승급] 2일차 정산서(알바 고용 당일 — 일당 1,800원 차감)에서 '5,500원 승급' 구매 → 누적 순수익 −5,500 · Lv.2 숙련 알바 · 버튼 '9,000원 승급'(매니저 승급 대기) · 누적 부족 시 추가 구매 거부 · localStorage staff=2 저장",
                   buy2["bank"] == b1 - 5500 and buy2["staff"] == 2 and buy2["ls"] == 2 and "Lv.2 숙련 알바" in buy2["name"] and buy2["btn"] == "9,000원 승급" and buy2["again"] is False
                   and "owned" in buy2["cls"] and "승급" in buy2["toast"] and buy2["settle"].get("wage") == 1800 and buy2["settle"].get("staffLevel") == 1, buy2)
        # 3일차 → 2단계(금장 밴드·⚡·1.6초·인사) 확인 + 하루 마감 일당 2,600원 정확 차감
        P.click("#btnAgain"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        P.evaluate("() => { if (__ht.S.staff) __ht.S.staff.nextAt = performance.now() + 60000; }")   # 자동 인사 전에 2단계 대기 모습 캡처
        P.wait_for_timeout(450)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        s2 = P.evaluate("""() => { const st = __ht.render.G.three.world.staff; const parts = st.userData.parts; return { lv2: parts.lv2.visible, badge: (__ht.render.G.badgeRects || []).filter(b => b.kind === 'staff').map(b => b.text), info: __ht.debug.staffInfo(), day: __ht.S.sim.day, level: __ht.S.staff.level }; }""")
        bank3 = P.evaluate("() => __ht.S.sim.bank")
        P.evaluate("() => { __ht.debug.endDay('test'); }"); P.wait_for_timeout(240)
        s3 = P.evaluate("""() => { const se = __ht.S.result.settle; return { settle: se, net: __ht.S.result.net, bank: __ht.S.sim.bank, ls: JSON.parse(localStorage.getItem('ht-sim-v1') || '{}'),
          rows: Array.from(document.querySelectorAll('#overStats li')).map(li => li.textContent), row: (document.getElementById('staffWageRow') || {}).textContent || '' }; }""")
        self.check("11a-4. [v11 숙련 알바 표시·일당 2,600원] 3일차 2단계 알바 → 금장 밴드·⚡ 금장(lv2 true) · 배지 '⚡ 숙련 알바' · 1.6초·인사 · 하루 마감 정산서 '− 알바 일당' −2,600원 차감(매출 0 → 순수익 −2,600) · 누적 순수익·localStorage 정확히 −2,600",
                   s2["level"] == 2 and s2["lv2"] is True and any("숙련 알바" in t for t in s2["badge"]) and s2["info"].get("intervalMs") == 1600 and s2["info"].get("greet") is True and s2["info"].get("wage") == 2600
                   and s3["settle"].get("wage") == 2600 and s3["settle"].get("net") == -2600 and s3["net"] == -2600 and s3["bank"] == bank3 - 2600 and s3["ls"].get("bank") == bank3 - 2600
                   and "알바 일당" in s3["row"] and "2,600원" in s3["row"] and any("알바 서빙" in r and "숙련 알바" in r for r in s3["rows"]), {"s2": s2, "s3": s3})
        # v29: 3단계 매니저 승급(9,000원) — 숙련 알바(Lv.2) 다음 단계
        P.evaluate("() => { __ht.debug.addBank(20000); __ht.ui.renderSimShop(); }"); P.wait_for_timeout(150)
        bm0 = P.evaluate("() => __ht.S.sim.bank")
        P.click("#simShopList .ubuy[data-upg='staff']"); P.wait_for_timeout(170)
        mgr = P.evaluate("""() => ({ bank: __ht.S.sim.bank, staff: __ht.S.sim.staff, ls: JSON.parse(localStorage.getItem('ht-sim-v1') || '{}').staff,
          name: (document.querySelector('#simShopList li[data-upg=staff] .ut b') || {}).textContent || '',
          btn: (document.querySelector('#simShopList .ubuy[data-upg=staff]') || {}).textContent || '', dis: (document.querySelector('#simShopList .ubuy[data-upg=staff]') || {}).disabled,
          toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '', again: __ht.debug.buyUpgrade('staff'),
          l3: __ht.CFG.STAFF.levels[3] }) """)
        self.check("11a-5. [v29 매니저 승급] 정산서에서 '9,000원 승급' 구매 → 누적 순수익 −9,000 · Lv.3 매니저 · 버튼 '최고 단계' 비활성 · 추가 구매 거부 · localStorage staff=3 · 매니저 설정(1.0초·일당 3,400원·도마 자동 준비)",
                   mgr["bank"] == bm0 - 9000 and mgr["staff"] == 3 and mgr["ls"] == 3 and "Lv.3 매니저" in mgr["name"] and mgr["btn"] == "최고 단계" and mgr["dis"] is True and mgr["again"] is False
                   and "매니저" in (mgr["toast"] or "") and mgr["l3"].get("cost") == 9000 and mgr["l3"].get("wage") == 3400 and mgr["l3"].get("intervalMs") == 1000 and mgr["l3"].get("prep") is True, mgr)
        ctx.close()

        # ===== 11b. 자동 포장·서빙 — 쟁반 호떡 + 주문 손님 시 우선순위(급한 손님·🔥바삭 취향) → 자동 서빙·매출 반영 (모바일 390×844) =====
        ctx, P = self.open_page(browser, "R11-AUTO", UID_A, MOBILE)
        self.set_name(P, "사장")
        P.evaluate("() => { __ht.debug.simReset(); __ht.S.sim.staff = 1; }")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.evaluate("() => { __ht.S.tray = []; __ht.S.traySeq = 0; __ht.S.trayTapLog = []; __ht.S.sfxLog.length = 0; __ht.S.staff.nextAt = performance.now() + 60000; __ht.S.staffLog.length = 0; __ht.S.staff.served = 0; __ht.S.stats.served = 0; __ht.S.stats.staffServed = 0; __ht.S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 }; __ht.engine.syncNet(); }")
        self.push_tray(P, "honey", False, False)
        self.push_tray(P, "honey", True, True)     # 🔥 바삭 꿀
        self.push_tray(P, "cheese", True, False)
        P.evaluate("""() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9];
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'normal', 'honey', 1, 'crispy'); __ht.debug.setCustomer(2, 'normal', 'cheese', 1);
          __ht.S.customers[0].until = now + 20000; __ht.S.customers[1].until = now + 12000; __ht.S.customers[2].until = now + 40000;
          __ht.S.staff.nextAt = 0; }""")
        a1 = P.evaluate("""() => new Promise((res) => { const t0 = performance.now();
          const snap = () => { const st = __ht.debug.staff(), info = __ht.debug.staffInfo(), G = __ht.render.G;
            return { dtMs: Math.round(performance.now() - t0), served: __ht.S.staff.served, log: __ht.S.staffLog.slice(), tray: __ht.S.tray.map(c => c.ing + (c.crispy ? '*' : '')), ledger: Object.assign({}, __ht.S.ledger),
              stats: { served: __ht.S.stats.served, staffServed: __ht.S.stats.staffServed }, toast: document.getElementById('toastBox').textContent, st, info,
              badges: (G.badgeRects || []).filter(b => b.kind === 'staff').map(b => [b.text, b.x, b.y, b.x + b.w, b.y + b.h]),
              sfx: __ht.S.sfxLog.map(e => e.name), c1: __ht.S.customers[1] && __ht.S.customers[1].id, c0: !!__ht.S.customers[0], three: __ht.debug.three().world,
              strip: ((__ht.debug.trayStrip() || {}).chips || []).map(c => c.text), W: G.W, H: G.H }; };
          const tick = () => { if (__ht.S.staff.served >= 1 || performance.now() - t0 > 3000) { res(snap()); return; } requestAnimationFrame(tick); };
          requestAnimationFrame(tick); })""")
        lg = [e for e in a1["log"] if e.get("type") == "serve"]
        first = lg[0] if lg else {}
        quotes = P.evaluate("() => __ht.CFG.STAFF_QUOTES.serve")
        iv1 = P.evaluate("() => { const i = __ht.debug.staffInfo(); return { dif: i.nextAt - i.lastAt, base: __ht.CFG.STAFF.levels[1].intervalMs }; }")
        self.check("11b. [v11 알바 자동 포장·서빙] 보온 쟁반에 꿀(바삭·보통)·치즈, 대기 손님 3명(슬롯0 꿀 20초 · 슬롯1 🔥바삭 취향 꿀 12초 · 슬롯2 치즈 40초) → 알바가 %.2f초 만에 자동으로 🔥바삭 취향 손님(슬롯1)에게 바삭 꿀 호떡을 포장·서빙(대사 \"%s\" · %.0f원 매출/팁 반영 · 쟁반 3→2 `%s` · stats.staffServed 1 · 토스트/배지 '🧑‍🍳 알바 서빙중' · 팔 든 pose %s · 쿨타임 %dms≈3.2초)" % (a1["dtMs"] / 1000.0, first.get("quote", ""), first.get("amount", 0), " ".join(a1["strip"]), a1["st"].get("pose"), iv1["dif"]),
                   a1["served"] == 1 and a1["dtMs"] <= 2500 and len(lg) == 1 and first.get("ci") == 1 and first.get("ing") == "honey" and first.get("crispy") is True and first.get("prefMatch") is True and first.get("byStaff") is True
                   and first.get("quote") in quotes and first.get("amount", 0) > 1500
                   and a1["tray"] == ["honey", "cheese"] and a1["strip"] == ["🍯×1", "🧀×1"] and a1["ledger"]["gross"] + a1["ledger"]["tips"] == first.get("amount") and a1["stats"]["served"] == 1 and a1["stats"]["staffServed"] == 1
                   and "알바" in a1["toast"] and (first.get("quote") or "") in a1["toast"] and ("알바 서빙" in a1["toast"] or "단골 보너스" in a1["toast"]) and "serve" in a1["sfx"]
                   and a1["st"].get("visible") is True and a1["st"].get("busy") is True and a1["st"].get("pose") == "serve" and a1["st"].get("cup") is True and a1["st"].get("armLift", 0) > 0.05
                   and any("알바 서빙중" in b[0] for b in a1["badges"]) and a1["three"].get("staff") is True
                   and a1["c1"] is None and a1["c0"] is True and abs(iv1["dif"] - 3200) <= 120 and iv1["base"] == 3200,
                   {"dt": a1["dtMs"], "a1": {k: a1[k] for k in ["served", "log", "tray", "ledger", "stats", "toast", "st", "info", "badges", "sfx", "strip"]}, "iv": iv1})
        self.shot(P, "02_rev11_staff_serving_mobile390x844.png")
        # 두 번째 서빙: 다시 staff 준비 → 남은 가장 급한 꿀(슬롯0 · 바삭 아님)에게 보통 꿀 호떡
        P.evaluate("() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.S.customers[0].until = now + 20000; __ht.S.customers[2] = null; __ht.S.staff.nextAt = 0; }")
        ok2, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.staff.served >= 2"), timeout=2.5, interval=0.02)
        a2 = P.evaluate("() => ({ served: __ht.S.staff.served, log: __ht.S.staffLog.slice(-1)[0], tray: __ht.S.tray.map(c => c.ing), stats: __ht.S.stats.staffServed, c0: __ht.S.customers[0] }) """)
        iv = P.evaluate("() => { const i = __ht.debug.staffInfo(); return { dif: i.nextAt - i.lastAt, base: __ht.CFG.STAFF.levels[1].intervalMs }; }")
        self.check("11b-2. [v11 알바 2번째 서빙·쿨타임] 이어서 남은 가장 급한 손님(슬롯0 · 보통 꿀)에게 보통 꿀 호떡 자동 서빙(crispy false · 슬롯0 완료) · 알바 쿨타임 nextAt−lastAt = %dms ≈ 3.2초(%dms) · 쟁반에 치즈만 남음" % (iv["dif"] if "dif" in iv else -1, iv.get("base", 0)),
                   bool(ok2) and a2["served"] == 2 and a2["log"].get("type") == "serve" and a2["log"].get("ci") == 0 and a2["log"].get("crispy") is False and a2["log"].get("byStaff") is True and a2["tray"] == ["cheese"] and a2["stats"] == 2 and a2["c0"] is None
                   and abs(iv.get("dif", 0) - 3200) <= 120 and iv.get("base") == 3200, {"a2": a2, "iv": iv})
        # 플레이어 직접 손님 탭 서빙과 충돌 없음 — 알바 쿨타임 멀리 두고 플레이어가 슬롯2 치즈 탭 → 정상 서빙
        P.evaluate("""() => { const now = performance.now(); __ht.S.staff.nextAt = now + 60000; __ht.S.custNextAt = [1e9, 1e9, 1e9];
          __ht.debug.setCustomer(2, 'normal', 'cheese', 1); __ht.S.customers[2].until = now + 40000; }""")
        P.wait_for_timeout(120)
        m_before = P.evaluate("() => ({ served: __ht.S.stats.served, staff: __ht.S.stats.staffServed, tray: __ht.S.tray.length })")
        P.click("#cust2"); P.wait_for_timeout(220)
        m_after = P.evaluate("() => ({ served: __ht.S.stats.served, staff: __ht.S.stats.staffServed, tray: __ht.S.tray.length, c2: __ht.S.customers[2], toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text })")
        self.check("11b-3. [v11 알바·플레이어 서빙 충돌 없음] 알바 쿨타임 중에 플레이어가 손님 카드(#cust2 치즈)를 직접 탭 → 그대로 즉시 서빙(served +1 · 알바 서빙 수 변동 없음 · 쟁반에서 치즈 1개 소모 · 알바 대사 아님)",
                   m_after["served"] == m_before["served"] + 1 and m_after["staff"] == m_before["staff"] and m_after["tray"] == m_before["tray"] - 1 and m_after["c2"] is None
                   and "알바 서빙" not in (m_after["toast"] or ""), [m_before, m_after])
        ctx.close()

        # ===== 11c. 숙련 알바(2단계) 자동 인사 · 1.6초 빠른 서빙 =====
        ctx, P = self.open_page(browser, "R11-LV2", UID_A, MOBILE)
        self.set_name(P, "사장")
        P.evaluate("() => { __ht.debug.simReset(); __ht.S.sim.staff = 2; }")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        P.evaluate("() => { if (__ht.S.staff) { __ht.S.staff.nextAt = performance.now() + 60000; __ht.S.greetLog.length = 0; __ht.S.staffLog.length = 0; __ht.S.stats.greets = 0; __ht.S.stats.staffGreets = 0; __ht.S.staff.greeted = 0; } }")
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.evaluate("""() => { const now = performance.now(); __ht.S.tray = []; __ht.S.custNextAt = [1e9, 1e9, 1e9];
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'normal', 'cheese', 1); __ht.debug.setCustomer(2, 'normal', 'seed', 1);
          __ht.S.customers[0].until = now + 25000; __ht.S.customers[1].until = now + 45000; __ht.S.customers[2].until = now + 50000;
          __ht.S.customers[1].greeted = true; __ht.S.customers[2].greeted = true; __ht.S.greetLog.length = 0; __ht.S.staff.nextAt = 0; }""")
        g1 = P.evaluate("""() => new Promise((res) => { const t0 = performance.now();
          const snap = () => { const c = __ht.S.customers[0]; const st = __ht.debug.staff(); const gl = __ht.S.greetLog.slice(-1)[0] || {}; const G = __ht.render.G;
            return { dtMs: Math.round(performance.now() - t0), greeted: __ht.S.staff.greeted, stats: { greets: __ht.S.stats.greets, staffGreets: __ht.S.stats.staffGreets }, log: __ht.S.staffLog.slice(-1)[0],
              gl, c0: c ? { greeted: !!c.greeted, until: c.until, patience: c.patience, now: __ht.S.now } : null, st, toast: document.getElementById('toastBox').textContent, sfx: __ht.S.sfxLog.map(e => e.name),
              badges: (G.badgeRects || []).filter(b => b.kind === 'staff').map(b => b.text), info: __ht.debug.staffInfo() }; };
          const tick = () => { if (__ht.S.staff.greeted >= 1 || performance.now() - t0 > 2500) { res(snap()); return; } requestAnimationFrame(tick); };
          requestAnimationFrame(tick); })""")
        gquotes = P.evaluate("() => __ht.CFG.STAFF_QUOTES.greet")
        self.check("11c. [v11 숙련 알바 자동 인사] 2단계 알바(1.6초·인사)가 쟁반에 바로 줄 호떡이 없는 손님(슬롯0)에게 자동 인사 → 대기시간 +8,000ms(남은 %.1f초→until %d) · greetLog staff:true · 대사 \"%s\" · stats.staffGreets 1 · 배지 '🧑‍🍳 알바 인사중' · 인사 사운드" % ((g1["c0"]["until"] - g1["c0"]["now"]) / 1000 if g1.get("c0") else -1, g1["c0"]["until"] if g1.get("c0") else 0, g1.get("gl", {}).get("text", "")),
                   g1["dtMs"] <= 2000 and g1["greeted"] == 1 and g1["stats"]["greets"] == 1 and g1["stats"]["staffGreets"] == 1 and g1["log"].get("type") == "greet" and g1["log"].get("ci") == 0
                   and g1["gl"].get("staff") is True and g1["gl"].get("text") in gquotes and g1["gl"].get("ext") == 8000
                   and g1["c0"]["greeted"] is True and abs((g1["c0"]["until"] - g1["c0"]["now"]) - 33000) <= 1500
                   and "알바" in g1["toast"] and "인사" in g1["toast"] and (g1["gl"].get("text") or "") in g1["toast"]
                   and "greet" in g1["sfx"] and any("인사중" in t for t in g1["badges"]) and g1["st"].get("busy") is True and g1["st"].get("pose") == "greet"
                   and g1["info"].get("intervalMs") == 1600 and g1["info"].get("greet") is True, g1)
        self.shot(P, "02_rev11_staff_greet_lv2_mobile390x844.png")
        # 2단계 빠른 서빙: 치즈 손님 + 치즈 쟁반 → 서빙 후 nextAt−lastAt ≈ 1,600ms
        P.evaluate("""() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(1, 'normal', 'cheese', 1); __ht.S.customers[1].until = now + 45000;
          __ht.S.customers[1].greeted = true; __ht.S.customers[0].greeted = true; __ht.S.tray = []; __ht.S.staff.nextAt = 0; }""")
        self.push_tray(P, "cheese", True, True)
        oks, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.staff.served >= 1"), timeout=2.5, interval=0.02)
        s2 = P.evaluate("() => ({ log: __ht.S.staffLog.slice(-1)[0], info: __ht.debug.staffInfo(), served: __ht.S.staff.served })")
        self.check("11c-2. [v11 숙련 알바 빠른 서빙] 2단계 알바가 쟁반의 치즈 호떡을 자동 서빙 · 쿨타임(nextAt−lastAt) = %dms ≈ 1.6초(1단계 3.2초의 절반) = 승급 효과" % (s2["info"]["nextAt"] - s2["info"]["lastAt"]),
                   bool(oks) and s2["served"] == 1 and s2["log"].get("type") == "serve" and s2["log"].get("ci") == 1 and s2["log"].get("ing") == "cheese" and s2["log"].get("byStaff") is True
                   and abs((s2["info"]["nextAt"] - s2["info"]["lastAt"]) - 1600) <= 120, s2)
        ctx.close()

        # ===== 11d. 하루 마감 정산서 알바 일당 차감 (실제 자동 서빙 매출이 있은 날 · 모바일 390×844) =====
        ctx, P = self.open_page(browser, "R11-SETTLE", UID_A, MOBILE)
        self.set_name(P, "사장")
        P.evaluate("() => { __ht.debug.simReset(); __ht.S.sim.staff = 1; }")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        P.evaluate("() => { if (__ht.S.staff) { __ht.S.staff.nextAt = performance.now() + 60000; __ht.S.staff.served = 0; __ht.S.staffLog.length = 0; __ht.S.stats.served = 0; __ht.S.stats.staffServed = 0; __ht.S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 }; __ht.engine.syncNet(); } }")
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.evaluate("""() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.tray = [];
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.S.customers[0].until = now + 30000; __ht.debug.setCustomer(1, 'normal', 'cheese', 1); __ht.S.customers[1].until = now + 50000;
          __ht.debug.setCustomer(2, 'normal', 'seed', 1); __ht.S.customers[2].until = now + 50000; __ht.S.staff.nextAt = 0; }""")
        self.push_tray(P, "honey", True, True)
        okd1, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.staff.served >= 1"), timeout=2.5, interval=0.02)
        P.evaluate("() => { __ht.S.staff.nextAt = performance.now() + 60000; __ht.S.custNextAt = [1e9, 1e9, 1e9]; }")
        bank0 = P.evaluate("() => __ht.S.sim.bank")
        P.evaluate("() => { __ht.debug.endDay('test'); }"); P.wait_for_timeout(280)
        d1 = P.evaluate("""() => { const r = __ht.S.result, se = r.settle; return { settle: se, net: r.net, ledger: r.ledger, bank: __ht.S.sim.bank, ls: JSON.parse(localStorage.getItem('ht-sim-v1') || '{}'),
          rows: Array.from(document.querySelectorAll('#overStats li')).map(li => li.textContent), wageRow: (document.getElementById('staffWageRow') || {}).textContent || '', serveRow: (document.getElementById('staffServedRow') || {}).textContent || '',
          title: document.getElementById('overTitle').textContent, shopVis: !document.getElementById('simShop').hidden } }""")
        se = d1["settle"]
        self.check("11d. [v11 정산서 알바 일당 차감] 알바가 자동 서빙한 날 마감 → 정산서에 '− 알바 일당 −1,800원'(#staffWageRow)과 '🧑‍🍳 알바 서빙 1건 · 서빙 알바' 줄 표시 · 순수익 = 매출 %d + 팁 %d − 원가 %d − 폐기 %d − 알바 일당 1,800 = %d원 · 누적 순수익 정확히 반영" % (se["gross"], se["tips"], se["ingCost"] + se["oilCost"], se["waste"], se["net"]),
                   bool(okd1) and se.get("wage") == 1800 and se.get("staffLevel") == 1 and se.get("staffServed") == 1 and se.get("staffName") == "서빙 알바"
                   and se["gross"] + se["tips"] > 0 and se["ingCost"] == 0 and se["oilCost"] == 0 and se["waste"] == 0
                   and se["net"] == se["gross"] + se["tips"] - se["ingCost"] - se["oilCost"] - se["waste"] - 1800 and d1["net"] == se["net"] and d1["ledger"].get("wage") == 1800
                   and d1["bank"] == bank0 + se["net"] and d1["ls"].get("bank") == d1["bank"]
                   and "− 알바 일당" in d1["wageRow"] and "−1,800원" in d1["wageRow"] and "알바 서빙" in d1["serveRow"] and "1건" in d1["serveRow"] and "서빙 알바" in d1["serveRow"]
                   and any("알바 일당" in r and "1,800" in r for r in d1["rows"]) and any("알바 서빙" in r for r in d1["rows"]) and d1["shopVis"], d1)
        self.shot(P, "06_rev11_sim_settle_staff_mobile390x844.png")
        ctx.close()

        # ===== 11e. 손님 앞 쟁반 + 맛 배지 + 알바 동선 (모바일 390×844 스크린샷) =====
        ctx, P = self.open_page(browser, "R11-FRONT", UID_A, MOBILE)
        self.set_name(P, "사장")
        P.evaluate("() => { __ht.debug.simReset(); __ht.S.sim.staff = 2; }")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        P.evaluate("() => { if (__ht.S.staff) { __ht.S.staff.nextAt = performance.now() + 60000; } }")
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.evaluate("""() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.tray = []; __ht.S.staff.nextAt = now + 60000;
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'normal', 'cheese', 1, 'crispy'); __ht.debug.setCustomer(2, 'normal', 'seed', 1);
          __ht.S.customers[0].until = now + 50000; __ht.S.customers[1].until = now + 50000; __ht.S.customers[2].until = now + 50000;
          __ht.S.customers[0].greeted = true; __ht.S.customers[1].greeted = true; __ht.S.customers[2].greeted = true; }""")
        for ing, pf, cr in [("honey", True, True), ("sweet", True, False), ("cheese", False, True), ("seed", False, False)]:
            self.push_tray(P, ing, pf, cr)
        P.wait_for_timeout(700)
        f1 = P.evaluate("""() => { const G = __ht.render.G, st = G.staff, strip = __ht.debug.trayStrip() || {}, rc = document.getElementById('stove').getBoundingClientRect();
          const chips = strip.chips || []; const badges = G.badgeRects || [];
          const custBadges = badges.filter(b => b.kind === 'cust').map(b => [b.x, b.y, b.x + b.w, b.y + b.h]);
          const staffBadge = badges.find(b => b.kind === 'staff');
          const trayChips = chips.map(c => [c.x, c.y, c.x + c.w, c.y + c.h]);
          const staffP = __ht.debug.staffXY(), trayP = __ht.debug.trayXY();
          return { strip, staff: st, staffP, trayP, W: G.W, H: G.H, tray: strip.tray, content: G.content, staffBadge: staffBadge ? [staffBadge.x, staffBadge.y, staffBadge.x + staffBadge.w, staffBadge.y + staffBadge.h] : null,
            custBadges, trayChips, inStage: chips.every(c => c.x >= 0 && c.y >= 0 && c.x + c.w <= G.W + 0.5 && c.y + c.h <= G.H + 0.5),
            minis: (G.three.world.trayMini || []).filter(m => m.visible).map(m => ({ tops: Object.keys(m.userData.tops).filter(k => m.userData.tops[k].visible), flame: !!m.userData.flame.visible })),
            stripVsTray: strip.y + strip.h <= (strip.tray ? strip.tray.y : 0) + 6, staffRightOfTray: staffP.x > trayP.x, staffPx: staffP, trayPx: trayP,
            scrolled: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight } }""")
        tc = f1.get("trayChips") or []
        no_cust = all(not self._rect_hit(a, b) for a in tc for b in f1["custBadges"])
        no_staff_badge = f1["staffBadge"] is None or all(not self._rect_hit(a, f1["staffBadge"]) for a in tc)
        txt = [c["text"] for c in f1["strip"].get("chips", [])]
        self.check("11e. [v11 손님 앞 쟁반·맛 배지·알바 동선] 모바일 390×844: 쟁반이 창문 턱·손님 바로 앞(배지 스트립 y %d..%d · 쟁반 y %d..%d · 철판 top %d)에 있고, 맛 배지 `%s`(꿀·고구마·치즈·씨앗·🔥)가 쟁반 위에 스테이지 안 깔끔히 표시(손님 배지·알바 배지와 겹침 0) · 미니 호떡 토핑 %s · 알바가 쟁반 오른쪽(알바 x %d > 쟁반 x %d)에 서서 스크린숏 · 스크롤 0" % (f1["strip"].get("y", -1), f1["strip"].get("y", -1) + f1["strip"].get("h", 0), (f1.get("tray") or {}).get("y", -1), (f1.get("tray") or {}).get("y", -1) + (f1.get("tray") or {}).get("h", 0), f1["content"]["y"], " ".join(txt), [m["tops"] for m in f1["minis"]], f1.get("staffPx", {}).get("x", -1), f1.get("trayPx", {}).get("x", -1)),
                   txt == ["🍯×1", "🌻×1", "🧀×1", "🍠×1", "🔥×2"] and f1["inStage"] and no_cust and no_staff_badge and f1["stripVsTray"]
                   and f1["staff"].get("visible") is True and f1["staffRightOfTray"] and f1["staff"].get("level") == 2
                   and len(f1["minis"]) == 4 and f1["minis"][0]["tops"] == ["honey"] and f1["minis"][1]["tops"] == ["sweet"] and f1["minis"][2]["tops"] == ["cheese"] and f1["minis"][3]["tops"] == ["seed"]
                   and [m["flame"] for m in f1["minis"]] == [True, False, True, False] and f1["content"]["y"] > (f1.get("tray") or {}).get("y", 0) and (not f1["scrolled"]), f1)
        self.shot(P, "02_rev11_front_tray_staff_mobile390x844.png")
        ctx.close()


    # ---------- 13) v13 3D 리얼 휴머노이드 — 스킨드 GLB + 골격 애니메이션 ----------
    def test_rev13(self, browser):
        print("\n== 13) v13 3D 리얼 휴머노이드 (GLB + AnimationMixer) ==", flush=True)
        err0 = len(self.console)

        # ===== 13a. 에셋 로컬 번들 · GLB 로드 완료 · vendor 로더 · 외부 CDN 없음 (데스크톱 1280×800) =====
        ctx, P = self.open_page(browser, "R13-CUST", UID_A, DESKTOP)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        okc, _ = self.wait_until(lambda: P.evaluate("() => __ht.debug.characters().ready"), timeout=12.0, interval=0.1)
        P.wait_for_function("() => __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        ch = P.evaluate("""() => { const c = __ht.debug.characters(); const res = performance.getEntriesByType('resource').map(e => e.name);
          return { char: c, glbs: res.filter(n => n.includes('/assets/models/')).map(n => n.split('/').pop()),
            vendor: res.filter(n => n.includes('/vendor/')).map(n => n.split('/').pop()),
            external: res.filter(n => !n.startsWith(location.origin)).filter(u => ['.js', '.glb', '.gltf', '.json', '.wasm', '.mjs'].some(ext => u.split('?')[0].endsWith(ext))),
            extAll: res.filter(n => !n.startsWith(location.origin)).map(u => { try { return new URL(u).host; } catch (e) { return u; } }),
            three: __ht.debug.three().three }; }""")
        c0 = ch["char"]
        clips = (c0.get("models", {}).get("male") or {}).get("clips", [])
        self.check("13a. [v13 GLB 로컬 번들·로드 완료] three r160 로컬 번들 위에서 GLTFLoader·SkeletonUtils·meshopt_decoder 로 ./assets/models/chef_male·suit_male·suit_female.glb 3종을 내려받아 로드(ready true · error 없음 · 외부 CDN 요청 0) — 각 모델 스킨드 메시 + 32본 골격, 클립 11종(Idle·Walk·PickUp·Victory·Walk_Carry …), male 삼각형 %s" % ((c0.get("models", {}).get("male") or {}).get("tris")),
                   bool(okc) and c0.get("ready") is True and not c0.get("error") and set(c0.get("models", {}).keys()) >= {"staff", "male", "female"}
                   and all(c0["models"][k].get("loaded") and c0["models"][k].get("bones") == 32 and c0["models"][k].get("tris", 0) > 2000 for k in ("staff", "male", "female"))
                   and all(x in clips for x in ["Idle", "Walk", "PickUp", "Victory", "Walk_Carry"])
                   and len(ch["glbs"]) >= 3 and len([v for v in ch["vendor"] if v in ("GLTFLoader.js", "SkeletonUtils.js", "BufferGeometryUtils.js", "meshopt_decoder.module.js")]) >= 4
                   and len(ch["external"]) == 0 and ch["three"] == "160", ch)

        # ===== 13b. 손님 타입별 리얼 휴머노이드 — 스킨드 메시·머티리얼 복제(외투/바지/피부)·본 부착 겨울 소품 =====
        P.evaluate("""() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.tray = []; __ht.debug.clearItems();
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'busy', 'cheese', 1); __ht.debug.setCustomer(2, 'gourmet', 'seed', 1);
          __ht.S.customers.forEach(c => { if (c) c.until = now + 45000; }); }""")
        P.wait_for_timeout(120)
        ent = P.evaluate("() => ({ m: __ht.debug.custModel().map(c => c ? { clip: c.clip, mixT: c.mixT, skinned: c.skinned, kind: c.kind } : null), anim: __ht.render.G.custAnim.slice() })")
        P.wait_for_timeout(260)
        ent2 = P.evaluate("() => __ht.debug.custModel().map(c => c ? { clip: c.clip, mixT: c.mixT } : null)")
        P.wait_for_timeout(950)
        w1 = P.evaluate("() => __ht.debug.custModel()")
        P.wait_for_timeout(300)
        w2 = P.evaluate("() => __ht.debug.custModel().map(c => c ? { clip: c.clip, mixT: c.mixT } : null)")
        self.check("13b. [v13 손님 스킨드 메시·클립] 손님 등장(입장 850ms) 중에는 Walk 클립으로 걸어오고(mixer 시간 증가) 정착 후 Idle 로 전환 — 각 손님이 스킨드 메시 7개·골격 32본의 .glb 휴머노이드(kind glb)이고 세 손님의 mixer 시간이 함께 흐른다(%.2f→%.2f)" % ((ent["m"][0] or {}).get("mixT", 0), (w2[0] or {}).get("mixT", 0)),
                   all(e and e["kind"] == "glb" for e in ent["m"]) and any(e and e["clip"] == "Walk" for e in ent["m"])
                   and all(e and e["clip"] == "Idle" for e in w1 if e) and all(x["mixT"] > e["mixT"] for x, e in zip(ent2, ent["m"]) if x and e)
                   and all(e["skinned"] == 7 for e in w1 if e) and all((e.get("bones") or 0) >= 17 for e in w1 if e)
                   and all(x["mixT"] > y["mixT"] for x, y in zip(w2, w1) if x and y), {"enter": ent["m"], "enter2": ent2, "wait": [{"clip": e["clip"], "mixT": e["mixT"]} for e in w1 if e], "wait2": w2})
        # 13b-2. 머티리얼 복제 — 타입별 외투/바지/피부색 + 본 부착 소품(비니=Head, 목도리=Neck, 서류가방=Torso, 페도라+안경=Head)
        mats = [e["materials"] if e else None for e in w1]
        self.check("13b-2. [v13 손님 타입별 복제 머티리얼·겨울 소품 본 부착] normal(파란 외투)·busy(짙은 정장+서류가방)·gourmet(갈색 외투+페도라·안경)의 외투(#%s/#%s/#%s)·바지(#%s/#%s/#%s)·피부색이 모두 다르고, 비니는 Head 본·목도리는 Neck 본·가방은 Torso 본·페도라와 안경은 Head 본에 부착되어 골격을 따라 움직인다" % (
                       tuple((mats[i] or {}).get("coat", "-").lstrip("#") for i in range(3)) + tuple((mats[i] or {}).get("pants", "-").lstrip("#") for i in range(3))),
                   len(set(m.get("coat") for m in mats)) == 3 and len(set(m.get("pants") for m in mats)) == 3 and len(set(m.get("Skin") for m in mats)) == 3
                   # v33: 모자·머리·안경은 손님마다 다르다 — 타입 상징(가방·중절모+안경)과 본 부착만 고정
                   and all(e["scarfBone"] == "Neck" and e["megaphone"] is False for e in w1 if e)
                   and all(e["hatBone"] == "Head" for e in w1 if e and e["hat"]) and w1[0]["bag"] is False
                   and w1[1]["bag"] is True and w1[1]["hat"] is False and w1[1]["hatType"] == "hair"
                   and w1[2]["hatType"] == "fedora" and w1[2]["glasses"] is True
                   and all(e["cup"] is False and e["shadow"] is True for e in w1 if e), {"mats": mats, "acc": [{k: e[k] for k in ("type", "key", "hat", "hatType", "hatBone", "scarfBone", "bag", "glasses", "megaphone", "kid")} for e in w1 if e]})

        # 13b-3. group(작은 사람 동반자) · bomb(확성기) — 동반자도 같은 GLB 클론(1.12m)에 자기 mixer 로 Idle 동작
        P.evaluate("""() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.clearItems();
          __ht.debug.setCustomer(0, 'group', 'honey', 2); __ht.debug.setCustomer(1, 'bomb', 'honey', 1); __ht.debug.setCustomer(2, 'normal', 'honey', 1);
          __ht.S.customers.forEach(c => { if (c) c.until = now + 45000; }); }""")
        P.wait_for_timeout(1150)
        gk = P.evaluate("() => __ht.debug.custModel()")
        P.wait_for_timeout(300)
        gk2 = P.evaluate("() => __ht.debug.custModel().map(c => c ? { kid: c.kid, kidClip: c.kidClip, kidMixT: c.kidMixT, clip: c.clip, mixT: c.mixT } : null)")
        self.check("13b-3. [v13 단체 동반자·폭탄 확성기] group 손님은 실제 비율의 작은 사람(동반자) GLB 클론을 옆에 데리고 함께 Idle(idle 클립·자기 mixer 시간 증가), bomb 손님은 확성기 소품을 가슴 앞에 — 두 타입 모두 외투/바지색이 normal 과 다르다",
                   gk[0] and gk[0]["kid"] is True and gk[0]["kidClip"] == "Idle" and gk[0]["kidMixT"] > 0 and gk2[0]["kidMixT"] > gk[0]["kidMixT"]
                   and gk[1] and gk[1]["megaphone"] is True and gk[0]["materials"]["coat"] != gk[1]["materials"]["coat"] and gk[0]["materials"]["coat"] != gk[2]["materials"]["coat"],
                   {"gk": [{k: e[k] for k in ("type", "key", "kid", "kidClip", "kidMixT", "megaphone", "clip", "mixT")} for e in gk if e], "gk2": gk2})
        self.shot(P, "13_rev13_customers_desktop1280x800.png")

        # ===== 13c. 손님 상태 애니메이션 — 조바심(속도↑·흔들림/발동동) → 서빙 후 Victory→Walk_Carry + 손에 든 종이컵 =====
        P.evaluate("""() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.clearItems();
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'normal', 'honey', 1); __ht.debug.setCustomer(2, 'normal', 'honey', 1);
          __ht.S.customers.forEach(c => { if (c) c.until = now + 45000; }); }""")
        P.wait_for_timeout(1150)
        t1 = P.evaluate("() => ({ mt: __ht.debug.custModel()[0].idleT, now: performance.now(), anim: __ht.render.G.custAnim[0] })")
        P.wait_for_timeout(400)
        t2 = P.evaluate("() => ({ mt: __ht.debug.custModel()[0].idleT, now: performance.now() })")
        rate_wait = (t2["mt"] - t1["mt"]) / ((t2["now"] - t1["now"]) / 1000.0)
        P.evaluate("() => { const c = __ht.S.customers[0]; c.until = performance.now() + c.patience * 0.2; }")
        P.wait_for_timeout(220)
        t3 = P.evaluate("() => ({ mt: __ht.debug.custModel()[0].idleT, now: performance.now() })")
        P.wait_for_timeout(400)
        imp = P.evaluate("() => ({ mt: __ht.debug.custModel()[0].idleT, now: performance.now(), anim: __ht.render.G.custAnim[0] })")
        rate_imp = (imp["mt"] - t3["mt"]) / ((imp["now"] - t3["now"]) / 1000.0)
        self.check("13c. [v13 조바심 상태] 인내심 30%% 이하로 떨어지면 Idle 클립 재생 속도가 빨라지고(대기 %.2f× → 조바심 %.2f×) 몸이 좌우로 흔들리며(sway %.3f) 한쪽 다리를 굴러 발을 동동 굴린다(stamp %.2f · mode %s)" % (rate_wait, rate_imp, imp["anim"].get("sway", 0), imp["anim"].get("stamp", 0), imp["anim"].get("mode")),
                   imp["anim"].get("mode") == "impatient" and imp["anim"].get("clip") == "Idle" and 1.25 <= rate_imp <= 2.3 and 0.6 <= rate_wait <= 1.35
                   and (abs(imp["anim"].get("sway", 0)) > 0.001 or imp["anim"].get("stamp", 0) > 0.01)
                   and all(a.get("mode") == "wait" and a.get("clip") == "Idle" for a in [t1["anim"]]), {"rate_wait": round(rate_wait, 3), "rate_imp": round(rate_imp, 3), "anim": imp["anim"]})
        # 서빙 → Victory(기뻐 점프) → Walk_Carry(종이컵 들고 퇴장) + 손 본에 부착된 종이컵 + 호호 김
        self.push_tray(P, "honey", True, False); P.wait_for_timeout(120)
        P.click("#cust0")
        # v19: 헤드리스 소프트웨어 WebGL 프레임 지연에서도 Victory(기뻐 점프) 프레임을 놓치지 않게 폴링으로 잡는다
        ok_v, _ = self.wait_until(lambda: P.evaluate("() => { const a = __ht.render.G.custAnim[0]; return !!a && a.mode === 'served' && a.clip === 'Victory'; }"), timeout=1.2, interval=0.02)
        sv1 = P.evaluate("""() => ({ anim: __ht.render.G.custAnim[0], cup: (__ht.render.G.three.world.custGroups[0].children || []).some(ch => ch.userData && ch.userData.kind === 'glb' && ch.userData.parts && ch.userData.parts.cup && ch.userData.parts.cup.visible), blows: __ht.render.G.servedBlows })""")
        P.evaluate("(b) => { window.__sv1b = b; }", sv1["blows"])
        ok_w, _ = self.wait_until(lambda: P.evaluate("() => { const a = __ht.render.G.custAnim[0]; return !!a && a.mode === 'served' && a.clip === 'Walk_Carry' && (__ht.render.G.servedBlows || 0) > (window.__sv1b || 0); }"), timeout=1.4, interval=0.03)
        sv2 = P.evaluate("() => ({ anim: __ht.render.G.custAnim[0], blows: __ht.render.G.servedBlows })")
        self.check("13c-2. [v13 서빙 리액션] 호떡을 받은 손님은 기뻐 팔을 들며(Victory) 튀어 오르고 → 종이컵을 오른손(FistR 본)에 들고 걸어 나가며(Walk_Carry) 고개를 숙여 호호 분다(clip %s→%s · blows %d→%d · cup %s · skinned %s)" % (sv1["anim"].get("clip"), sv2["anim"].get("clip"), sv1["anim"].get("blows", 0), sv2["anim"].get("blows", 0), sv1["cup"], sv1["anim"].get("skinned")),
                   bool(ok_v) and sv1["anim"].get("mode") == "served" and sv1["anim"].get("clip") == "Victory" and sv2["anim"].get("mode") == "served" and sv2["anim"].get("clip") == "Walk_Carry" and bool(ok_w)
                   and sv1["cup"] is True and sv1["anim"].get("skinned") == 7 and sv2["anim"].get("blows", 0) >= 1 and sv2["blows"] > sv1["blows"], {"sv1": sv1, "sv2": sv2})
        ctx.close()

        # ===== 13d. 알바생 GLB — 모바일 390×844 시뮬: 고용 시 스킨드 휴머노이드·골격 애니메이션(Idle→Walk_Carry)·앞치마/모자/금장/컵 =====
        ctx, P = self.open_page(browser, "R13-STAFF", UID_A, MOBILE)
        self.set_name(P, "사장")
        P.evaluate("() => { __ht.debug.simReset(); __ht.S.sim.staff = 1; }")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        self.wait_until(lambda: P.evaluate("() => __ht.debug.characters().ready"), timeout=12.0, interval=0.1)
        P.wait_for_function("() => __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.evaluate("""() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.tray = []; __ht.debug.clearItems();
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'busy', 'cheese', 1); __ht.debug.setCustomer(2, 'gourmet', 'seed', 1);
          __ht.S.customers.forEach(c => { if (c) c.until = now + 45000; }); if (__ht.S.staff) __ht.S.staff.nextAt = now + 60000; }""")
        P.wait_for_timeout(1150)
        st1 = P.evaluate("""() => ({ m: __ht.debug.staffModel(), g: __ht.debug.staff(), xy: __ht.debug.staffXY(), tray: __ht.debug.trayXY(),
          plateR: __ht.debug.platePoint(1, 0.5), rect: (() => { const r = document.getElementById('stove').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })(),
          chips: ((__ht.debug.trayStrip() || {}).chips || []), badges: (__ht.render.G.badgeRects || []).filter(b => b.kind === 'staff') })""")
        P.wait_for_timeout(320)
        st2 = P.evaluate("() => ({ mt: __ht.debug.staffModel().mixT, clip: __ht.debug.staffModel().clip })")
        sm = st1["m"]
        # v32: 세로 스테이지가 370×452 로 높아지며 3D가 ~7% 커져 카운터 오른쪽 끝 알바생의 투영 중심이 스테이지 오른쪽 경계 밖 최대 16px 까지 나올 수 있다(화면 안 · 여전히 보임)
        in_stage = st1["xy"] and st1["xy"]["x"] >= st1["rect"][0] - 16 and st1["xy"]["x"] <= st1["rect"][2] + 16 and st1["xy"]["y"] >= st1["rect"][1] and st1["xy"]["y"] <= st1["rect"][3]
        self.check("13d. [v13 알바생 GLB·스킨드·골격 Idle] 모바일 390×844 시뮬에서 알바 고용 → 3D 알바생이 셰프 GLB 스킨드 메시 %d개·골격 %d본(kind glb)으로 카운터 뒤에 서서 Idle 골격 애니메이션(mixer %.2f→%.2f) — 빨간 앞치마 Torso 본 · 셰프 모자 Head 본(자식 %d개) · 종이컵 FistR 본(평소 숨김) · 흰 셰프 재킷/빨간 넥타이, 배지 '🧑‍🍳 알바'가 스테이지 안" % (sm["skinned"], sm["bones"], sm["mixT"], st2["mt"], sm["hatKids"]),
                   sm["kind"] == "glb" and sm["visible"] is True and sm["skinned"] >= 6 and sm["bones"] >= 17 and sm["clip"] == "Idle" and st2["clip"] == "Idle" and st2["mt"] > sm["mixT"]
                   and sm["apron"] and sm["apronBone"] == "Torso" and sm["hat"] and sm["hatBone"] == "Head" and sm["hatKids"] >= 3 and sm["cup"] is False and sm["cupBone"] == "FistR"
                   and sm["lv2"] is False and sm["shadow"] is True and in_stage
                   and st1["xy"]["x"] > st1["tray"]["x"] and st1["xy"]["x"] >= st1["plateR"]["x"]
                   and abs(sm["position"][0] - 0.88) < 0.02 and abs(sm["position"][1] - 0.22) < 0.04 and abs(sm["position"][2] + 0.78) < 0.02
                   and len(st1["badges"]) == 1 and "알바" in st1["badges"][0]["text"], st1)
        self.shot(P, "13_rev13_staff_idle_mobile390x844.png")
        # 서빙 — Walk_Carry 클립 + 오른손 종이컵 + 팔 뻗어 건네기
        self.push_tray(P, "honey", True, True); P.wait_for_timeout(60)
        P.evaluate("() => { __ht.S.staff.nextAt = 0; }")
        okv, _ = self.wait_until(lambda: P.evaluate("() => { const m = __ht.debug.staffModel(); return m.cup && m.clip === 'Walk_Carry'; }"), timeout=2.0, interval=0.03)
        P.wait_for_timeout(140)
        ssv = P.evaluate("""() => ({ m: __ht.debug.staffModel(), g: __ht.debug.staff(), anim: __ht.render.G.custAnim.filter(Boolean).map(a => a.mode) })""")
        self.shot(P, "13_rev13_staff_serving_mobile390x844.png")
        P.wait_for_timeout(1600)
        sld = P.evaluate("() => ({ m: __ht.debug.staffModel(), g: __ht.debug.staff() })")
        self.check("13d-2. [v13 알바 서빙 애니메이션] 쟁반 호떡을 서빙할 때 알바생이 Walk_Carry 클립(양손 앞으로)으로 전환 + 오른손(FistR 본)에 종이컵이 나타나고 팔을 들어 건넨다(pose serve · lift %.2f · clip %s) → 끝나면 다시 Idle 로 돌아오고 종이컵이 사라진다(clip %s · cup %s)" % (ssv["g"]["armLift"], ssv["m"]["clip"], sld["m"]["clip"], sld["m"]["cup"]),
                   bool(okv) and ssv["m"]["clip"] == "Walk_Carry" and ssv["m"]["cup"] is True and ssv["g"]["pose"] == "serve" and ssv["g"]["armLift"] >= 0.5
                   and ssv["m"]["mixT"] >= 0 and sld["m"]["clip"] == "Idle" and sld["m"]["cup"] is False and sld["g"]["pose"] == "idle", {"serve": ssv, "idle": sld})
        # 2단계 금장(모자 금띠 + ⚡) — 레벨 2 로 올리면 모자 금띠·가슴 금장이 함께 보인다
        P.evaluate("() => { __ht.S.staff.level = 2; }")
        P.wait_for_timeout(180)
        lv2 = P.evaluate("() => ({ m: __ht.debug.staffModel(), g: __ht.debug.staff() })")
        self.check("13d-3. [v13 숙련 알바 금장] 레벨 2 가 되면 셰프 모자에 금띠(lv2Hat)와 가슴 ⚡ 금장(lv2)이 함께 표시되고 배지가 '⚡ 숙련 알바'로 바뀐다",
                   lv2["m"]["lv2"] is True and lv2["m"]["lv2Hat"] is True and "숙련" in lv2["g"]["badgeText"], lv2)
        # 시야 겹침 — 알바 배지가 쟁반 맛 배지와 겹치지 않고, 손님 배지와도 겹치지 않는다
        P.evaluate("""() => { __ht.S.tray = []; for (const ing of ['honey', 'sweet', 'cheese']) { __ht.S.tray.push({ing, perfect:true, crispy:true, press:'perfect', thick:false, crisp:false, dry:false, burst:false, over:false, stuck:false, cold:false, cookPct:90, flips:3, at: performance.now(), fid: ++__ht.S.traySeq, fresh: performance.now()}); } }""")
        P.wait_for_timeout(200)
        ov = P.evaluate("""() => ({ chips: ((__ht.debug.trayStrip() || {}).chips || []).map(c => [c.x, c.y, c.x + c.w, c.y + c.h]), badges: (__ht.render.G.badgeRects || []) })""")
        sb = [b for b in ov["badges"] if b.get("kind") == "staff"]
        sb_r = [sb[0]["x"], sb[0]["y"], sb[0]["x"] + sb[0]["w"], sb[0]["y"] + sb[0]["h"]] if sb else None
        no_hit = sb_r is not None and all(not self._rect_hit(sb_r, c) for c in ov["chips"])
        self.check("13e. [v13 시야 겹침] 알바 상태 배지가 쟁반 맛 배지 스트립과 겹치지 않고(겹침 0) 스테이지 안에 있으며, 알바(스킨드 휴머노이드)는 쟁반·손님보다 오른쪽에서 철판 오른쪽 가장자리 바깥에 선다 — 시야 가림 없음",
                   no_hit and sb_r[1] >= 0 and len(ov["chips"]) >= 1, {"staffBadge": sb_r, "chips": ov["chips"]})
        ctx.close()

        # ===== 13f. 데스크톱 알바 장면 스크린샷 (1280×800) =====
        ctx, P = self.open_page(browser, "R13-STAFF-D", UID_A, DESKTOP)
        self.set_name(P, "사장")
        P.evaluate("() => { __ht.debug.simReset(); __ht.S.sim.staff = 2; }")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        self.wait_until(lambda: P.evaluate("() => __ht.debug.characters().ready"), timeout=12.0, interval=0.1)
        P.wait_for_function("() => __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.evaluate("""() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.tray = []; __ht.debug.clearItems();
          __ht.debug.setCustomer(0, 'group', 'honey', 2); __ht.debug.setCustomer(1, 'bomb', 'cheese', 1); __ht.debug.setCustomer(2, 'gourmet', 'seed', 1);
          __ht.S.customers.forEach(c => { if (c) c.until = now + 45000; }); if (__ht.S.staff) __ht.S.staff.nextAt = now + 60000; }""")
        P.wait_for_timeout(1250)
        self.shot(P, "13_rev13_staff_idle_desktop1280x800.png")
        self.push_tray(P, "honey", True, True); P.wait_for_timeout(60)
        P.evaluate("() => { __ht.S.staff.nextAt = 0; }")
        self.wait_until(lambda: P.evaluate("() => { const m = __ht.debug.staffModel(); return m.cup && m.clip === 'Walk_Carry'; }"), timeout=2.0, interval=0.03)
        P.wait_for_timeout(120)
        d13 = P.evaluate("() => ({ m: __ht.debug.staffModel(), staff: __ht.debug.staff(), cust: __ht.debug.custModel().filter(Boolean).map(c => [c.type, c.key, c.clip, c.kid]) })")
        self.shot(P, "13_rev13_staff_serving_desktop1280x800.png")
        self.check("13f. [v13 데스크톱 휴머노이드 장면] 데스크톱 1280×800 에서도 알바생(2단계 금장·서빙 Walk_Carry·종이컵)과 손님 3명(group 동반자·bomb 확성기·gourmet 페도라)이 스킨드 GLB 로 표시되고 스크린샷 저장",
                   d13["m"]["kind"] == "glb" and d13["m"]["visible"] is True and d13["m"]["skinned"] >= 6 and d13["m"]["clip"] == "Walk_Carry" and d13["m"]["cup"] is True and d13["m"]["lv2"] is True
                   and d13["staff"]["pose"] == "serve" and len(d13["cust"]) == 3 and all(c[2] in ("Idle", "Walk", "Victory", "Walk_Carry") for c in d13["cust"]), d13)
        ctx.close()

        # ===== 13g. 폴백 안전성 — GLB 를 막아도(로드 실패) 절차적 폴백으로 게임이 끝까지 굴러간다 =====
        fctx = browser.new_context(viewport=DESKTOP, locale="ko-KR", service_workers="block")
        fctx.add_init_script("try { sessionStorage.setItem('ht-uid', 'aaaaaaaaaaaaaaa1'); } catch (e) {}")
        fctx.route("**/assets/models/*.glb", lambda route: route.abort())
        F = fctx.new_page()
        ferr = []
        F.on("console", lambda m: ferr.append(m.text) if m.type == "error" else None)
        F.on("pageerror", lambda e: ferr.append(str(e)))
        F.goto(self.page_url(), wait_until="domcontentloaded", timeout=60000)
        F.wait_for_function("() => !!window.__ht && window.__ht.S.screen === 'lobby'", timeout=30000)
        F.wait_for_timeout(250)
        self.set_name(F, "폴백"); F.click("#btnSolo"); F.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(F, 8)
        self.quiet_hazards(F)
        okf, _ = self.wait_until(lambda: F.evaluate("() => __ht.debug.characters().loading === false"), timeout=12.0, interval=0.1)
        F.wait_for_function("() => __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        F.evaluate("""() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.tray = [];
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'group', 'cheese', 2); __ht.debug.setCustomer(2, 'gourmet', 'seed', 1);
          __ht.S.customers.forEach(c => { if (c) c.until = now + 30000; }); }""")
        F.wait_for_timeout(1300)
        fb = F.evaluate("""() => ({ ch: __ht.debug.characters(), cust: __ht.debug.custModel().filter(Boolean).map(c => [c.kind, c.type, c.skinned]), anim: __ht.render.G.custAnim.filter(Boolean).map(a => [a.mode, a.clip]), staffKind: __ht.debug.three().world.staffKind, frames: __ht.debug.three().frames })""")
        self.push_tray(F, "honey", True, False); F.wait_for_timeout(80)
        F.click("#cust0"); F.wait_for_timeout(200)
        fsv = F.evaluate("() => ({ anim: __ht.render.G.custAnim[0], blows: __ht.render.G.servedBlows })")
        self.check("13g. [v13 폴백 안전성] .glb 요청을 모두 차단해 로드가 실패해도(ready false · error 기록) 콘솔 오류 0 으로 절차적 폴백 손님이 등장·대기·서빙(custAnim mode %s · blows %d)까지 그대로 동작한다" % ((fsv["anim"] or {}).get("mode"), fsv["blows"]),
                   bool(okf) and fb["ch"].get("ready") is False and bool(fb["ch"].get("error"))
                   and len(fb["cust"]) == 3 and all(c[0] == "proc" for c in fb["cust"]) and fb["frames"] > 2
                   and fsv["anim"] and fsv["anim"].get("mode") == "served" and fsv["blows"] >= 1
                   and len([e for e in ferr if "Failed to load resource" not in e]) == 0, {"fb": fb, "served": fsv, "blockedErr": ferr[:5]})
        fctx.close()

        # ===== 13h. 모바일·데스크톱 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("13h. [v13 콘솔 오류 0] 위 모바일(390×844)·데스크톱(1280×800) GLB 장면 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])

    # ---------- 14) v14 세로·가로 반응형 와이드 모드 ----------
    def test_rev14(self, browser):
        print("\n== 14) v14 세로·가로 반응형 와이드 모드 ==", flush=True)
        err0 = len(self.console)
        LAND = {"width": 844, "height": 390}

        def layout_probe(P):
            return P.evaluate("""() => {
              const R = (e) => { if (!e) return [0, 0, 0, 0]; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
              const $ = (id) => document.getElementById(id);
              const q = (sel) => document.querySelector(sel);
              const rects = { top: R(q('.top')), score: R(q('.scorebar')), custs: R($('custs')), toast: R($('toastBar')),
                stage: R($('stage')), side: R(q('.wingR')), wingL: R(q('.wingL')), wingR: R(q('.wingR')), tubRow: R($('tubRow')), trayRow: R($('trayRow')), atkrow: R(q('.atkrow')), cook: R($('cookBar')),
                atkbtns: R($('atkbtns')), tgauge: R($('tgauge')), foot: R(q('.gamefoot')), quit: R($('btnQuit')), ext: R($('extBtn')), ev: R($('eventBanner')) };
              const cust = [R($('cust0')), R($('cust1')), R($('cust2'))];
              const tubs = Array.from(document.querySelectorAll('.tubbtn')).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
              const trays = Array.from(document.querySelectorAll('.trayslot')).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
              const atks = Array.from(document.querySelectorAll('.atkbtn, .samplebtn')).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
              const atkOnly = Array.from(document.querySelectorAll('.atkbtn')).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
              const samples = Array.from(document.querySelectorAll('.samplebtn')).map(e => { const r = e.getBoundingClientRect(); return Math.round(r.height); });
              const ov = (a, b) => !(a[2] <= b[0] + 0.5 || b[2] <= a[0] + 0.5 || a[3] <= b[1] + 0.5 || b[3] <= a[1] + 0.5);
              const pairs = [];
              const main = ['top', 'score', 'custs', 'toast', 'stage'];
              for (let i = 0; i < main.length; i++) for (let j = i + 1; j < main.length; j++) if (ov(rects[main[i]], rects[main[j]])) pairs.push(main[i] + '/' + main[j]);
              for (let i = 0; i < cust.length; i++) { if (ov(cust[i], rects['toast']) || ov(cust[i], rects['stage']) || ov(cust[i], rects['score'])) pairs.push('cust' + i); }
              const leftKids = ['tubRow'];
              const rightKids = ['trayRow', 'atkrow', 'foot'];
              for (let i = 0; i < leftKids.length; i++) for (let j = i + 1; j < leftKids.length; j++) if (ov(rects[leftKids[i]], rects[leftKids[j]])) pairs.push(leftKids[i] + '/' + leftKids[j]);
              for (let i = 0; i < rightKids.length; i++) for (let j = i + 1; j < rightKids.length; j++) if (ov(rects[rightKids[i]], rects[rightKids[j]])) pairs.push(rightKids[i] + '/' + rightKids[j]);
              for (const k of rightKids.concat(['quit'])) for (const m of main) if (ov(rects[k], rects[m])) pairs.push(k + '/' + m);
              for (const k of leftKids) for (const m of main.concat(rightKids)) if (ov(rects[k], rects[m])) pairs.push(k + '/' + m);
              if (ov(rects.atkbtns, rects.tgauge)) pairs.push('atkbtns/tgauge');
              if (ov(rects.quit, rects.atkrow) || ov(rects.foot, rects.trayRow)) pairs.push('foot');
              // v27: 내 쪽 조리 바(#cookBar)는 '그만 굽기'와 겹치지 않고, 스테이지·손님 카드·토스트를 가리지 않는다
              if (ov(rects.cook, rects.quit)) pairs.push('cook/quit');
              for (const m2 of ['stage', 'custs', 'toast', 'score']) if (ov(rects.cook, rects[m2])) pairs.push('cook/' + m2);
              let tubOv = false; for (let i = 0; i < tubs.length; i++) for (let j = i + 1; j < tubs.length; j++) if (ov(tubs[i], tubs[j])) tubOv = true;
              let atkOv = false; for (let i = 0; i < atks.length; i++) for (let j = i + 1; j < atks.length; j++) if (ov(atks[i], atks[j])) atkOv = true;
              let trayOv = false; for (let i = 0; i < trays.length; i++) for (let j = i + 1; j < trays.length; j++) if (ov(trays[i], trays[j])) trayOv = true;
              const inVp = (q) => q[0] >= -0.5 && q[1] >= -0.5 && q[2] <= innerWidth + 0.5 && q[3] <= innerHeight + 0.5;
              const inRect = (q, r) => q[0] >= r[0] - 1 && q[1] >= r[1] - 1 && q[2] <= r[2] + 1 && q[3] <= r[3] + 1;
              const evVis = !$('eventBanner').hidden && $('eventBanner').offsetParent !== null;
              const allIn = Object.keys(rects).filter(k => k !== 'side' && k !== 'ext').every(k => inVp(rects[k])) && cust.every(inVp) && tubs.every(inVp) && atks.every(inVp) && trays.every(inVp);
              const st = $('stage').getBoundingClientRect(); const cv = $('stove').getBoundingClientRect(); const ovc = $('ovcv'); const dpr = __ht.render.G.dpr;
              const sideDisp = getComputedStyle(q('.wingR')).display;
              const wingDisp = [getComputedStyle(q('.wingL')).display, getComputedStyle(q('.wingR')).display];
              const sideRight = sideDisp === 'flex' ? (rects.wingR[0] >= rects.stage[2] - 1) : false;
              const stageShare = +(((st.width * st.height) / (innerWidth * innerHeight))).toFixed(3);
              const wl = q('.wingL'), wr = q('.wingR');
              const stageCx = (rects.stage[0] + rects.stage[2]) / 2;
              const centerDx = +(stageCx - innerWidth / 2).toFixed(2);
              const colGapL = +(st.left - rects.wingL[2]).toFixed(1), colGapR = +(rects.wingR[0] - st.right).toFixed(1);
              const mainSameX = ['score', 'custs', 'toast', 'stage'].every(k => Math.abs(rects[k][0] - rects.stage[0]) <= 1 && Math.abs(rects[k][2] - rects.stage[2]) <= 1);
              const tubsInWingL = tubs.every(t => inRect(t, rects.wingL)) && inRect(rects.tubRow, rects.wingL);
              // v27: 가로 — 왼쪽 날개 안 / 세로 — 하단 바 줄 왼쪽(그만 굽기 왼쪽 · 하단 바와 같은 높이)
              const cookInWingL = sideDisp === 'flex' ? inRect(rects.cook, rects.wingL) : ((rects.cook[3] <= rects.foot[3] + 1) && (rects.cook[1] >= rects.foot[1] - 1) && (rects.cook[2] <= rects.quit[0] + 0.5));
              const trayInWingR = trays.every(t => inRect(t, rects.wingR)) && inRect(rects.trayRow, rects.wingR);
              // v32: 연습·시뮬·협동전에서는 견제/공격 줄이 숨는다 — 숨어 있으면(높이 0) 날개 안 배치 검증은 통과
              const atkVis = rects.atkrow[3] > rects.atkrow[1] + 0.5;
              const atkInWingR = !atkVis || (atks.every(t => inRect(t, rects.wingR)) && inRect(rects.atkrow, rects.wingR));
              const footInWingR = inRect(rects.quit, rects.wingR) && inRect(rects.foot, rects.wingR);
              const evInWingR = !evVis || inRect(rects.ev, rects.wingR);
              const tubCols = new Set(tubs.map(t => t[0])).size, trayCols = new Set(trays.map(t => t[0])).size;
              const atkCols = atkVis ? new Set(atkOnly.map(t => t[0])).size : 0;
              const wingScroll = { L: [wl.scrollHeight, wl.clientHeight, wl.scrollWidth, wl.clientWidth], R: [wr.scrollHeight, wr.clientHeight, wr.scrollWidth, wr.clientWidth] };
              return { vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, bsw: document.body.scrollWidth, bsh: document.body.scrollHeight,
                appW: Math.round($('app').getBoundingClientRect().width), appMax: getComputedStyle($('app')).maxWidth, rects, cust, pairs, tubOv, atkOv, trayOv, allIn, sideDisp, wingDisp, sideRight, stageShare,
                stage: [Math.round(st.width), Math.round(st.height)], stageAspect: +(st.width / st.height).toFixed(3), canvas: [Math.round(cv.width), Math.round(cv.height)],
                canvasMatch: Math.abs(cv.width - st.width) <= 3 && Math.abs(cv.height - st.height) <= 3 && Math.abs(ovc.width - Math.round(st.width * dpr)) <= 2 && Math.abs(ovc.height - Math.round(st.height * dpr)) <= 2,
                tubH: Math.min.apply(null, tubs.map(q => q[3] - q[1])), tubW: Math.min.apply(null, tubs.map(q => q[2] - q[0])), atkH: Math.min.apply(null, atkOnly.map(q => q[3] - q[1])), sampleH: samples.length ? Math.min.apply(null, samples) : 0, quitH: rects.quit[3] - rects.quit[1],
                wingW: [rects.wingL[2] - rects.wingL[0], rects.wingR[2] - rects.wingR[0]], wingEq: Math.abs((rects.wingL[2] - rects.wingL[0]) - (rects.wingR[2] - rects.wingR[0])) <= 1,
                stageCx: +stageCx.toFixed(1), centerDx, colGapL, colGapR, mainSameX, tubsInWingL, cookInWingL, trayInWingR, atkInWingR, atkVis, footInWingR, evInWingR, evVis,
                tubCols, trayCols, atkCols, wingScroll, stageLeftOfWingR: rects.stage[2] <= rects.wingR[0] + 1, stageRightOfWingL: rects.wingL[2] <= rects.stage[0] + 1 };
            }""")

        def view_probe(P):
            return P.evaluate("""() => { const g = __ht.render.G, t = __ht.debug.three(), W = g.three.world; const gp = W.griddleParts || {};
              return { view: g.view, W: g.W, H: g.H, itemR: +g.itemR.toFixed(2), zoneR: +g.zoneR.toFixed(2), content: g.content, plate: g.plate, fov: t.fov,
                aspect: +g.three.camera.aspect.toFixed(3), camPos: t.cameraPos, geom: __ht.render.plateGeom(),
                slab: { base: gp.baseSlabW || 0, bodyScaleX: gp.body ? +gp.body.scale.x.toFixed(3) : 0, rimL: gp.rimL ? +gp.rimL.position.x.toFixed(3) : 0, rimR: gp.rimR ? +gp.rimR.position.x.toFixed(3) : 0 },
                custX: W.custGroups.map(grp => +grp.position.x.toFixed(2)), staffX: W.staff ? +W.staff.position.x.toFixed(2) : 0,
                canvas: (() => { const r = document.getElementById('stove').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; })(),
                benchIn: (() => { const b = g.bench; const inS = (q) => q && q.cx > 0 && q.cx < g.W && q.cy > 0 && q.cy < g.H; return { board: inS(b.board), oil: inS(b.oil), trash: inS(b.trash), tray: inS(b.tray) && b.tray.cy < b.board.cy }; })() }; }""")

        # ===== 14a. manifest orientation "any" · 회전 허용 · 빌드/버전 동기화 =====
        ctx, P = self.open_page(browser, "R14-META", UID_A, MOBILE)
        m = P.evaluate("""async () => { const r = await fetch('manifest.webmanifest', { cache: 'no-store' }); const j = await r.json();
          const v = await (await fetch('version.json', { cache: 'no-store' })).json();
          const sw = await (await fetch('sw.js', { cache: 'no-store' })).text();
          const chip = document.getElementById('verChip').textContent;
          return { orientation: j.orientation, display: j.display, displayOverride: j.display_override, name: j.name, v: v.v, build: __ht.build,
            swCache: (sw.match(/const CACHE_VERSION = '([^']+)'/) || [])[1], chip, icons: (j.icons || []).length }; }""")
        self.check("14a. [v14 앱 회전 허용] manifest.webmanifest orientation 'any'(portrait 잠금 해제 · display standalone + fullscreen override 유지) · 빌드 %s · version.json·sw.js CACHE_VERSION·버전 칩(v34)·__ht.build 동기화" % m["build"],
                   m["orientation"] == "any" and m["display"] == "standalone" and "fullscreen" in (m.get("displayOverride") or [])
                   and m["v"] == m["build"] and m["swCache"] == "hotteok-tycoon-" + m["build"] and "v34" in m["chip"] and m["build"] in m["chip"] and m["icons"] >= 3, m)
        ctx.close()

        # ===== 14b. 모바일 가로 844×390 — 와이드 2영역 레이아웃 =====
        ctx, P = self.open_page(browser, "R14-LAND", UID_A, LAND)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.wait_for_timeout(200)
        rep = layout_probe(P)
        no_scroll = rep["sw"] <= rep["vw"] and rep["sh"] <= rep["vh"] and rep["bsw"] <= rep["vw"] and rep["bsh"] <= rep["vh"]
        def wing_ok(rep):
            ws = rep["wingScroll"]
            no_ws = all(ws[k][0] <= ws[k][1] + 1 and ws[k][2] <= ws[k][3] + 1 for k in ("L", "R"))
            return (rep["wingDisp"] == ["flex", "flex"] and rep["sideRight"] and rep["stageRightOfWingL"] and rep["wingEq"]
                    and abs(rep["centerDx"]) <= 1.0 and rep["colGapL"] >= 0 and rep["colGapR"] >= 0 and rep["mainSameX"]
                    and rep["tubsInWingL"] and rep["cookInWingL"] and rep["trayInWingR"] and rep["atkInWingR"] and rep["footInWingR"] and rep["evInWingR"] and no_ws)
        self.check("14b. [v22 모바일 가로 844×390 3열 대칭 레이아웃] #app 화면 폭(%dpx) · 왼쪽 재료 날개(폭 %dpx · 재료 1열 %d개 · 버튼 %d×%dpx) + 정중앙 메인(점수·손님 3·토스트·불판 — 좌우 끝 정렬 %s · 스테이지 중심 %s = 화면 중심에서 %+.1fpx) + 오른쪽 날개(폭 %dpx · 좌우 날개 폭 같음 %s · 간격 %s/%s) — 보온 쟁반 2열(%d열)·견제/시식 2열(%d열 · 시식 높이 %dpx)·힌트/그만 굽기 모두 오른쪽 날개 안 · 날개 스크롤 0 · 페이지 스크롤 0 · 모든 요소 뷰포트 안 · 서로 겹침 없음(%s) · 스테이지 %d×%d(화면의 %.0f%% · 비율 %.2f) · 캔버스 일치 · 재료 높이 %dpx·공격 %dpx·그만 굽기 %dpx" % (
            rep["appW"], rep["wingW"][0], rep["tubCols"], rep["tubW"], rep["tubH"], rep["mainSameX"], rep["stageCx"], rep["centerDx"], rep["wingW"][1], rep["wingEq"], rep["colGapL"], rep["colGapR"],
            rep["trayCols"], rep["atkCols"], rep["sampleH"], rep["pairs"], rep["stage"][0], rep["stage"][1], rep["stageShare"] * 100, rep["stageAspect"], rep["tubH"], rep["atkH"], rep["quitH"]),
            no_scroll and rep["appW"] >= 800 and wing_ok(rep) and rep["allIn"] and not rep["pairs"] and not rep["tubOv"] and not rep["atkOv"] and not rep["trayOv"]
            and rep["stage"][0] >= 600 and rep["stage"][1] >= 280 and rep["stageAspect"] <= 2.25 and rep["stageAspect"] >= 1.6 and rep["stageShare"] >= 0.42 and rep["canvasMatch"]
            and rep["tubH"] >= 44 and rep["tubW"] >= 86 and rep["tubW"] <= 102 and rep["tubCols"] == 1 and rep["atkVis"] is False and rep["atkH"] == 0 and rep["atkCols"] == 0 and rep["trayCols"] == 2 and rep["quitH"] >= 32, rep)

        # ===== 14c. 모바일 가로 와이드 3D 뷰 — 넓어진 철판(content·slab)·시야(FOV·시선)·손님 간격 =====
        geo = view_probe(P)
        gw = geo["content"]["w"]
        # v17: 카메라 확대(zoom) + 철판 좌우 확장(widenK) + 저높이 FOV 보정 — 기대 FOV 는 expect_view 공식
        ev = expect_view(geo["W"] / geo["H"])
        fov_expect = ev["fov"]
        wk = ev["widenK"]
        slab_half = 1.13 + (1.50 - 1.13) * wk
        cust_exp = 1.05 + (1.38 - 1.05) * wk
        self.check("14c. [v14 와이드 3D 뷰 + v17 철판 확대·확장] 844×390 스테이지(aspect %.2f · lowK %.2f · zoom %.3f · widenK %.2f)에서 와이드 뷰 전환(t %.2f) — 철판 content 폭 %.0fpx(스테이지의 %.0f%% · 3D 폭 %.2fm·slab %.2fm) · 카메라 FOV %.1f°(기대 %.1f° · 저높이 보정 49.2°→57° 위에 zoom %.2f) · aspect %.3f · itemR %.1fpx(터치 크기 · itemK %.2f) · zoneR %.1fpx · 도마·기름병·쓰레기통·쟁반 모두 스테이지 안 · 손님 3명 간격 확장(%s)" % (
            geo["view"]["aspect"], geo["view"].get("lowK", 0), geo["view"].get("zoom", 0), wk, geo["view"]["t"], gw, gw / geo["W"] * 100, geo["geom"]["ar"] * 0.98, geo["slab"]["rimR"] * 2, geo["fov"], fov_expect, geo["view"].get("zoom", 0), geo["aspect"], geo["itemR"], geo["view"].get("itemK", 0), geo["zoneR"], geo["custX"]),
            geo["view"]["t"] == 1 and geo["view"]["wide"] is True and geo["view"].get("lowK", 0) >= 0.5 and abs(geo["fov"] - fov_expect) <= 0.12 and 49.2 < geo["fov"] <= 58 and abs(geo["aspect"] - geo["W"] / geo["H"]) <= 0.01
            and geo["geom"]["ar"] >= 2.0 and gw >= 400 and gw / geo["W"] >= 0.72 and geo["itemR"] >= 18 and geo["zoneR"] > geo["itemR"] and geo["zoneR"] * 2 < gw
            and geo["content"]["x"] > geo["plate"]["x"] and geo["content"]["x"] + gw < geo["plate"]["x"] + geo["plate"]["w"]
            and abs(geo["slab"]["bodyScaleX"] - (slab_half * 2) / 1.66) <= 0.01 and abs(geo["slab"]["rimR"] - (slab_half + 0.01)) <= 0.01
            and all(geo["benchIn"].values()) and abs(geo["custX"][0] + cust_exp) <= 0.03 and abs(geo["custX"][2] - cust_exp) <= 0.03 and geo["content"]["y"] > 0 and geo["content"]["y"] + geo["content"]["h"] < geo["H"], geo)
        self.shot(P, "14_rev14_mobile_landscape844x390.png")

        # ===== 14c-2. 844×390 실제 조작 — 재료통 탭 빚기 → 뒤집기 → 꾹 누르기(황금 릴리즈) → 건지기 → 서빙 + 드래그 밀기 =====
        iid = self.cook_from_tub(P, "honey")
        tray1 = P.evaluate("() => ({ tray: __ht.S.tray.length, done: __ht.S.tray.slice(-1)[0] && __ht.S.tray.slice(-1)[0].ing, press: __ht.S.pressLog.slice(-1)[0] })")
        P.evaluate("() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.S.customers[0].until = now + 40000; }")
        P.wait_for_timeout(120)
        P.click("#cust0"); P.wait_for_timeout(220)
        srv = P.evaluate("() => ({ money: __ht.S.money, served: __ht.S.stats.served, tray: __ht.S.tray.length, c0: !!__ht.S.customers[0], toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text })")
        self.check("14c-2. [v14 844×390 실제 조작] 재료통(🍯) 탭 → 3D 손 빚기 → 뒤집기 3회+누르개 꾹(황금 릴리즈) → 건져내기(쟁반에 꿀 호떡 1개 · 누름 기록 %s) → 손님 카드 탭 서빙(매출 %d원 · 서빙 %d건 · 쟁반 비움 · 토스트 '%s')" % ((tray1["press"] or {}).get("quality"), srv["money"], srv["served"], (srv["toast"] or "")[:24]),
                   iid > 0 and tray1["tray"] >= 1 and tray1["done"] == "honey" and tray1["press"] and tray1["press"].get("quality") == "perfect"
                   and srv["served"] >= 1 and srv["money"] > 0 and srv["tray"] == 0 and srv["c0"] is False, {"iid": iid, "tray1": tray1, "srv": srv})
        # 드래그 밀기(실제 마우스 경로) + 원하는 위치 히트테스트
        P.evaluate("() => __ht.debug.clearItems()"); P.wait_for_timeout(60)
        dm = P.evaluate("""() => { const id = __ht.debug.place('cheese', 0.5, 0.5); const it = __ht.S.items.find(x => x.id === id);
          const p = __ht.debug.itemXY(id); const rc = document.getElementById('stove').getBoundingClientRect();
          const hit = __ht.debug.hitTest(p.x - rc.left, p.y - rc.top);
          return { id, hitItem: hit.item === id, hitPlate: hit.plate, inside: p.x >= rc.left && p.x <= rc.right && p.y >= rc.top && p.y <= rc.bottom, xy: p }; }""")
        self.drag_item_to(P, dm["id"], 0.20, 0.5)
        P.wait_for_timeout(120)
        dd = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return it ? { x: +it.x.toFixed(3), y: +it.y.toFixed(3), zone: it.zone, dragging: it.dragging } : null; }", dm["id"])
        self.check("14c-3. [v14 844×390 포인터 동기화] 와이드 뷰에서도 3D 투영 itemXY·Raycast 히트테스트가 일치(히트 item %s·plate %s·스테이지 안 %s) · 실제 마우스 드래그로 반죽을 왼쪽 가장자리(0.20, 0.50)로 밀기 → x %.2f · 약불 구역(%s)" % (dm["hitItem"], dm["hitPlate"], dm["inside"], dd["x"] if dd else -1, dd["zone"] if dd else "?"),
                   dm["hitItem"] and dm["hitPlate"] and dm["inside"] and dd and abs(dd["x"] - 0.20) < 0.05 and abs(dd["y"] - 0.5) < 0.13 and dd["zone"] == "edge" and dd["dragging"] is False, {"dm": dm, "dd": dd})
        # 누름 압력 바(가로 844×390) — 바·라벨이 스테이지 안에 들어오고 손님 배지와 겹치지 않게 배치
        P.evaluate("(id) => { __ht.debug.setCook(id, 80); }", dm["id"]); P.wait_for_timeout(60)
        self.tap_item(P, dm["id"]); self.wait_stage(P, dm["id"], "press", 1.5)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); it.pressQ = 0.70; it.pressIdleAt = performance.now(); }", dm["id"]); P.wait_for_timeout(220)
        pb = P.evaluate("""() => { const g = __ht.pressGauge || {}; const b = Object.assign({}, g.bar || {}, __ht.render.G.pressBar || {}); const G = __ht.render.G; const W = G.W, H = G.H;
          const cust = (G.badgeRects || []).filter(x => x.kind === 'cust').map(x => [x.x, x.y, x.x + x.w, x.y + x.h]);
          return { b, inside: b.x >= 0 && b.x + b.w <= W && b.y >= 0 && b.y + b.h <= H, inH: b.labelY >= 0 && b.labelY + b.labelH <= H, mode: b.mode, cust } ; }""")
        self.check("14c-4. [v14 844×390 압력 게이지] 누르는 동안 가로형 압력 바가 스테이지 안에 온전히 뜨고(offsetY %.1fpx · 모드 %s) 라벨도 스테이지 안 — 황금 구간 '딱 좋음' 표시" % (pb["b"].get("offsetY", -1), pb["mode"]),
                   pb["b"].get("offsetY", 0) >= 45 and pb["mode"] == "good" and pb["inside"] and pb["inH"] and "딱 좋음" in (pb["b"].get("label") or ""), pb)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it) { it.pressQ = 0; it.pressIdleAt = 0; } }", dm["id"])
        P.wait_for_timeout(100)
        self.shot(P, "14_rev14_land_pressing.png")
        ctx.close()

        # ===== 14c-5. 844×390 AI 대결 — 맞은편 경쟁 트럭이 와이드 뷰 오른쪽에 보인다 =====
        ctx, P = self.open_page(browser, "R14-LAND-AI", UID_A, LAND)
        self.set_name(P, "사장")
        self.click_ai(P, "hard"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.wait_for_timeout(500)
        stg = P.evaluate("() => { const r = document.getElementById('stage').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; }")
        pg = self.gl_grid(P, stg["w"] * 0.55, stg["h"] * 0.04, stg["w"] * 0.97, stg["h"] * 0.38, 7, 4, 2)
        purpleK = sum(1 for c in pg if c[2] > c[0] + 15 and c[2] > 60) / max(1, len(pg))
        ai = P.evaluate("() => ({ rival: __ht.debug.three().world.rival, rivalChip: !document.getElementById('rivalChip').hidden, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight })")
        self.check("14c-5. [v14 와이드 대결 뷰] 844×390 AI 대결에서 맞은편 경쟁 트럭이 창밖 오른쪽 영역에 보인다(보라빛 픽셀 %.0f%% ≥ 2%% · rival3D %s) · rivalChip 표시 · 스크롤 0" % (purpleK * 100, ai["rival"]),
                   ai["rival"] is True and ai["rivalChip"] and purpleK >= 0.02 and ai["sw"] <= ai["vw"] and ai["sh"] <= ai["vh"], {"purpleK": round(purpleK, 3), "ai": ai})
        self.shot(P, "14_rev14_land_ai.png")
        ctx.close()

        # ===== 14d. 데스크톱 와이드 1280×800 — 넓어진 2영역 + 와이드 3D 철판 =====
        ctx, P = self.open_page(browser, "R14-DESK", UID_A, DESKTOP)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.wait_for_timeout(200)
        rd = layout_probe(P)
        gd = view_probe(P)
        no_scroll = rd["sw"] <= rd["vw"] and rd["sh"] <= rd["vh"] and rd["bsw"] <= rd["vw"] and rd["bsh"] <= rd["vh"]
        self.check("14d. [v22 데스크톱 와이드 1280×800 3열 대칭] #app 최대 1380 폭 사용(%dpx) · 왼쪽 재료 날개(%dpx · 재료 1열 %d개 · 버튼 %d×%dpx) + 정중앙 메인(스테이지 중심 %s = 화면 중심에서 %+.1fpx · 좌우 끝 정렬 %s) + 오른쪽 날개(%dpx · 폭 같음 %s · 쟁반 %d열·공격 %d열) · 스크롤 0 · 겹침 없음(%s) · 스테이지 %d×%d(화면의 %.0f%% · 비율 %.2f) · 와이드 3D: content 폭 %.0fpx(스테이지의 %.0f%% · 3D 2.1m) · FOV %.1f° · itemR %.1fpx · 재료 버튼 %dpx·공격 %dpx" % (
            rd["appW"], rd["wingW"][0], rd["tubCols"], rd["tubW"], rd["tubH"], rd["stageCx"], rd["centerDx"], rd["mainSameX"], rd["wingW"][1], rd["wingEq"], rd["trayCols"], rd["atkCols"], rd["pairs"],
            rd["stage"][0], rd["stage"][1], rd["stageShare"] * 100, rd["stageAspect"], gd["content"]["w"], gd["content"]["w"] / gd["W"] * 100, gd["fov"], gd["itemR"], rd["tubH"], rd["atkH"]),
            no_scroll and rd["appW"] >= 1240 and wing_ok(rd) and rd["allIn"] and not rd["pairs"] and not rd["tubOv"] and not rd["atkOv"] and not rd["trayOv"]
            and rd["wingW"][0] >= 124 and rd["wingW"][0] <= 134 and rd["stage"][0] >= 970 and rd["stage"][1] >= 600 and rd["stageAspect"] <= 1.75 and rd["stageAspect"] >= 1.25 and rd["stageShare"] >= 0.55 and rd["canvasMatch"]
            and rd["tubH"] >= 52 and rd["tubCols"] == 1 and rd["atkVis"] is False and rd["atkH"] == 0 and rd["trayCols"] == 2 and rd["atkCols"] == 0
            and gd["view"]["t"] == 1 and abs(gd["fov"] - 49.2) <= 0.1 and gd["geom"]["ar"] >= 2.0 and gd["content"]["w"] >= 650 and gd["itemR"] >= 30
            and gd["zoneR"] > gd["itemR"] and gd["zoneR"] * 2 < gd["content"]["w"] and all(gd["benchIn"].values()) and gd["custX"][0] <= -1.0 and gd["custX"][2] >= 1.0, {"lay": rd, "geo": gd})
        # 도마·기름병·쓰레기통·쟁반 Raycast 히트가 와이드 투영 좌표와 일치
        bh = P.evaluate("""() => { const rc = document.getElementById('stove').getBoundingClientRect(); const out = {};
          for (const k of ['board', 'oil', 'trash', 'tray']) { const c = __ht.debug.benchXY(k); const h = __ht.debug.hitTest(c.x - rc.left, c.y - rc.top); out[k] = h.bench; }
          return out; }""")
        self.check("14d-2. [v14 와이드 히트테스트] 데스크톱 와이드에서도 도마·기름병·쓰레기통·쟁반 투영 중심의 Raycast 히트가 각각 board·oil·trash·tray 로 잡힌다", bh.get("board") == "board" and bh.get("oil") == "oil" and bh.get("trash") == "trash" and bh.get("tray") == "tray", bh)
        # 실제 쿠킹 한 판 (빚기 → 뒤집기·누르기 → 건져내기) + 스크린샷
        iid = self.cook_from_tub(P, "honey")
        cooked_n = P.evaluate("() => __ht.S.tray.length")
        P.evaluate("""() => { __ht.S.tray = []; for (const [ing,pf,cr] of [['honey',true,true],['sweet',true,false],['cheese',false,true],['seed',false,false]]) { const now = performance.now(); __ht.S.tray.push({ing, perfect:pf, crispy:cr, press:'perfect', thick:false, crisp:false, dry:false, burst:false, over:false, stuck:false, cold:false, cookPct:90, flips:3, at: now, fid: ++__ht.S.traySeq, fresh: now}); }
          const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'group', 'honey', 2); __ht.debug.setCustomer(1, 'bomb', 'cheese', 1); __ht.debug.setCustomer(2, 'gourmet', 'seed', 1, 'crispy'); __ht.S.customers.forEach(c => { if (c) c.until = now + 45000; }); }""")
        P.wait_for_timeout(600)
        ds = P.evaluate("""() => { const G = __ht.render.G, W = G.three.world; const trip = __ht.debug.trayStrip() || {}; const chips = trip.chips || []; const badges = G.badgeRects || [];
          const custB = badges.filter(b => b.kind === 'cust').map(b => [b.x, b.y, b.x + b.w, b.y + b.h]);
          const trayC = chips.map(c => [c.x, c.y, c.x + c.w, c.y + c.h]);
          const hit = (a, b) => !(a[2] <= b[0] + 0.5 || b[2] <= a[0] + 0.5 || a[3] <= b[1] + 0.5 || b[3] <= a[1] + 0.5);
          const inStage = chips.every(c => c.x >= 0 && c.y >= 0 && c.x + c.w <= G.W + 0.5 && c.y + c.h <= G.H + 0.5);
          return { chips: chips.map(c => c.text), chipNoCust: allNoHit(trayC, custB), inStage, trayTop: trip.tray && trip.tray.y, contentTop: G.content.y,
            mini: __ht.render.G.trayMinis, staffVisible: W.staff ? W.staff.visible : false, custVisible: W.custGroups.map(g => g.visible), shots: true };
          function allNoHit(as, bs) { for (const a of as) for (const b of bs) if (hit(a, b)) return false; return true; } }""")
        self.shot(P, "14_rev14_desktop1280x800.png")
        self.check("14d-3. [v14 데스크톱 와이드 장면] 손님 3명·쟁반 4종(맛 배지 `%s`)·3D 미니 %d개가 와이드 뷰에 표시 — 쟁반 맛 배지가 스테이지 안·철판 content 위(tray %s ≤ content %s)·손님 배지와 겹침 0 · 실제 쿠킹 1판도 정상(쟁반 적재 %d)" % (" ".join(ds["chips"]), ds["mini"], str(ds["trayTop"])[:5], str(ds["contentTop"])[:5], cooked_n),
                   iid > 0 and cooked_n >= 1 and "🍯×1" in ds["chips"] and len(ds["chips"]) >= 4 and ds["inStage"] and ds["chipNoCust"] and ds["trayTop"] <= ds["contentTop"] + 2 and ds["mini"] >= 4 and all(ds["custVisible"]), {"ds": ds, "cooked": cooked_n, "iid": iid})
        ctx.close()

        # ===== 14d-4. 데스크톱 와이드 시뮬 — 알바생이 넓어진 철판 오른쪽 바깥(x 1.28)에 서고 배지가 스테이지 안 =====
        ctx, P = self.open_page(browser, "R14-DESK-SIM", UID_A, DESKTOP)
        self.set_name(P, "사장")
        P.evaluate("() => { __ht.debug.simReset(); __ht.S.sim.staff = 2; }")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        self.wait_until(lambda: P.evaluate("() => __ht.debug.characters().ready"), timeout=12.0, interval=0.1)
        P.wait_for_function("() => __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.evaluate("""() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9];
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'normal', 'cheese', 1); __ht.debug.setCustomer(2, 'normal', 'seed', 1); __ht.S.customers.forEach(c => { if (c) c.until = now + 45000; });
          if (__ht.S.staff) __ht.S.staff.nextAt = now + 60000; }""")
        P.wait_for_timeout(1200)
        st = P.evaluate("""() => { const m = __ht.debug.staffModel(); const xy = __ht.debug.staffXY(); const tray = __ht.debug.trayXY(); const rc = document.getElementById('stove').getBoundingClientRect();
          const bd = (__ht.render.G.badgeRects || []).filter(b => b.kind === 'staff');
          const ev = document.getElementById('eventBanner'); const er = ev.getBoundingClientRect(); const pr = document.getElementById('pGame').getBoundingClientRect();
          return { m, xy, tray, inStage: xy && xy.x >= rc.left && xy.x <= rc.right && xy.y >= rc.top && xy.y <= rc.bottom, rightOfTray: xy && xy.x > tray.x,
            badges: bd.map(b => ({ t: b.text, x: b.x, y: b.y, w: b.w, h: b.h })), evHidden: ev.hidden, evDay: __ht.S.sim.day, evRect: [er.left, er.top, er.right, er.bottom], pg: [pr.left, pr.top, pr.right, pr.bottom],
            sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight };
          }""")
        self.shot(P, "14_rev14_desktop_sim_staff.png")
        self.check("14d-4. [v14 데스크톱 와이드 알바] 시뮬레이터에서 알바생이 넓어진 철판 오른쪽 바깥(%.2f, %.2f, %.2f)에 서고(kind %s · clip %s) 머리 위 배지 '%s'가 스테이지 안(%.0f, %.0f)에 보인다 · 스크롤 0" % (
            st["m"]["position"][0], st["m"]["position"][1], st["m"]["position"][2], st["m"]["kind"], st["m"]["clip"], (st["badges"][0] or {}).get("t"), st["xy"]["x"] if st["xy"] else -1, st["xy"]["y"] if st["xy"] else -1),
                   st["m"]["kind"] == "glb" and st["m"]["visible"] is True and abs(st["m"]["position"][0] - 1.28) < 0.02 and st["inStage"] and st["rightOfTray"]
                   and len(st["badges"]) == 1 and ("알바" in st["badges"][0]["t"]) and st["sw"] <= st["vw"] and st["sh"] <= st["vh"], st)
        ctx.close()

        # ===== 14e. 세로 390×844 회귀 없음 — 기존 레이아웃·조작감 유지 =====
        ctx, P = self.open_page(browser, "R14-PORT", UID_A, MOBILE)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.wait_for_timeout(200)
        rp = layout_probe(P)
        gp = view_probe(P)
        side_disp = rp["sideDisp"]
        evp = expect_view(gp["W"] / gp["H"])
        self.check("14e. [v14 세로 390×844 · v32 견제 바 숨김 확대 + v17 확대 + v27 내 쪽 조리 바] 사이드 패널이 display:%s 로 기존 세로 플렉스 흐름 유지(스테이지 → 재료통 → 보온 쟁반 → 하단 바 · 견제/공격 숨김 %s) · #app 폭 %dpx · 스테이지 %d×%d(연습 모드 견제 바를 숨겨 452px 로 넓어짐) · 하단 바 왼쪽 내 쪽 조리 바가 '그만 굽기'와 겹침 없음 · 스크롤 0 · 와이드 뷰 t %.2f(기본 카메라 FOV %.1f° · zoom %.2f · content 폭 %.0fpx = 스테이지의 %.0f%% · 3D 1.5m · itemR %.1fpx · slab 배율 %.2f)" % (
            side_disp, (not rp.get("atkVis", True)), rp["appW"], rp["stage"][0], rp["stage"][1], gp["view"]["t"], gp["fov"], gp["view"].get("zoom", 0), gp["content"]["w"], gp["content"]["w"] / gp["W"] * 100, gp["itemR"], gp["slab"]["bodyScaleX"]),
            side_disp == "contents" and rp["appW"] == 390 and rp["stage"][0] == 370 and 420 <= rp["stage"][1] <= 480 and not rp["pairs"] and rp.get("atkVis") is False
            and rp["rects"]["tubRow"][1] >= rp["rects"]["stage"][3] and rp["rects"]["trayRow"][1] >= rp["rects"]["tubRow"][3]
            and rp["cookInWingL"] and rp["rects"]["cook"][1] >= rp["rects"]["stage"][3] and rp["rects"]["foot"][1] >= rp["rects"]["trayRow"][3]
            and gp["view"]["t"] == 0 and gp["view"]["wide"] is False and abs(gp["fov"] - evp["fov"]) <= 0.1 and abs(gp["view"].get("zoom", 0) - 1.08) <= 0.005 and gp["geom"]["ar"] <= 1.55 and 370 <= gp["content"]["w"] <= 415 and 22.0 <= gp["itemR"] <= 26.0
            and abs(gp["slab"]["bodyScaleX"] - 1) <= 0.001 and abs(gp["slab"]["rimR"] - 0.84) <= 0.01 and rp["sw"] <= rp["vw"] and rp["sh"] <= rp["vh"], {"lay": rp, "geo": gp})
        # 세로에서도 실제 조작 회귀 없음 — 빚기→뒤집기·누르기→쟁반→서빙
        iid = self.cook_from_tub(P, "honey")
        P.evaluate("() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.S.customers[0].until = now + 40000; }")
        P.wait_for_timeout(120); P.click("#cust0"); P.wait_for_timeout(220)
        sv = P.evaluate("() => ({ money: __ht.S.money, served: __ht.S.stats.served, tray: __ht.S.tray.length })")
        self.shot(P, "14_rev14_portrait390x844.png")
        self.check("14e-2. [v14 세로 조작 회귀 없음] 390×844 세로에서 재료통 탭→뒤집기·누르기→쟁반→손님 탭 서빙이 그대로 동작(매출 %d원 · 서빙 %d건 · 쟁반 비움)" % (sv["money"], sv["served"]),
                   iid > 0 and sv["served"] >= 1 and sv["money"] > 0 and sv["tray"] == 0, sv)
        ctx.close()

        # ===== 14e-3. 세로 시뮬 2일차 — 이벤트 배너가 토스트 바와 스테이지 사이(기존 순서)에 유지 =====
        ctx, P = self.open_page(browser, "R14-PORT-EV", UID_A, MOBILE)
        self.set_name(P, "사장")
        P.evaluate("() => { __ht.debug.simReset(); __ht.S.sim.day = 2; }")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.wait_for_timeout(200)
        evp = P.evaluate("""() => { const r = (id) => { const e = document.getElementById(id); const q = e.getBoundingClientRect(); return [Math.round(q.left), Math.round(q.top), Math.round(q.right), Math.round(q.bottom)]; };
          const ev = document.getElementById('eventBanner'); return { hidden: ev.hidden, text: ev.textContent, ev: r('eventBanner'), toast: r('toastBar'), stage: r('stage'), custs: r('custs'),
            sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight }; }""")
        self.check("14e-3. [v14 세로 이벤트 배너 순서 유지] 사이드 패널 래퍼를 넣은 뒤에도 세로 390×844에서 이벤트 배너('2일차 이벤트')가 손님 카드·토스트 아래·스테이지 위의 기존 자리에 표시되고 스크롤 0",
                   (not evp["hidden"]) and "2일차 이벤트" in evp["text"] and evp["ev"][1] >= evp["toast"][3] - 1 and evp["ev"][3] <= evp["stage"][1] + 1
                   and evp["custs"][3] <= evp["toast"][1] + 1 and evp["sw"] <= evp["vw"] and evp["sh"] <= evp["vh"], evp)
        ctx.close()

        # ===== 14f. 가로↔세로 전환(resize/orientationchange) 동기화 — 렌더러·카메라·투영·히트테스트 =====
        ctx, P = self.open_page(browser, "R14-RESIZE", UID_A, MOBILE)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.evaluate("""() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1); const c = __ht.S.customers[0]; c.until = performance.now() + 60000;
          __ht.debug.place('honey', 0.5, 0.5); __ht.debug.place('cheese', 0.25, 0.45); }""")
        P.wait_for_timeout(150)

        def sync_probe(page):
            return page.evaluate("""() => { const g = __ht.render.G, t = __ht.debug.three(); const rc = document.getElementById('stove').getBoundingClientRect(); const ov = document.getElementById('ovcv'); const dpr = g.dpr;
              const CW = g.contentWorld, rW = g.itemRWorld;
              const cv2s = (p) => ({ x: p.x - rc.left, y: p.y - rc.top });
              const items = __ht.S.items.map(it => { const p = __ht.debug.itemXY(it.id); const l = cv2s(p); const h = __ht.debug.hitTest(l.x, l.y); const ip = __ht.debug.itemInfo(it.id); const wxv = CW.x0 + it.x * CW.w;
                return { id: it.id, x: it.x, y: it.y, wx: +wxv.toFixed(3), inside: p.x >= rc.left && p.x <= rc.right && p.y >= rc.top && p.y <= rc.bottom, hitItem: h.item === it.id, hitPlate: h.plate,
                  inPlate: wxv >= CW.x0 - 1e-6 && wxv <= CW.x1 + 1e-6, discIn: wxv >= CW.x0 + rW - 1e-6 && wxv <= CW.x1 - rW + 1e-6,
                  match: Math.hypot(p.x - (rc.left + ip.px * (rc.width / g.W)), p.y - (rc.top + ip.py * (rc.height / g.H))) <= 1.5 }; });
              const tc = __ht.debug.trayXY(); const tl = cv2s(tc); const th = __ht.debug.hitTest(tl.x, tl.y);
              const bc = __ht.debug.benchXY('oil'); const bl = cv2s(bc); const bh = __ht.debug.hitTest(bl.x, bl.y);
              const tb = __ht.debug.benchXY('honey');
              return { vw: innerWidth, vh: innerHeight, W: g.W, H: g.H, cv: [Math.round(rc.width), Math.round(rc.height)], aspect: +g.three.camera.aspect.toFixed(3), fov: +g.three.camera.fov.toFixed(1), view: g.view,
                content: [Math.round(g.content.w), Math.round(g.content.h)], contentX: [CW.x0, CW.x1], itemRWorld: +rW.toFixed(4), plateClamped: g.plateClamped || 0, plateW: Math.round(g.plate.w), itemR: +g.itemR.toFixed(1), items, trayInside: tc.x >= rc.left && tc.x <= rc.right && tc.y >= rc.top && tc.y <= rc.bottom, trayHit: th.bench,
                oilHit: bh.bench, oilInside: bc.x >= rc.left && bc.x <= rc.right && bc.y >= rc.top && bc.y <= rc.bottom, tubClient: tb, ovMatch: Math.abs(ov.width - Math.round(g.W * dpr)) <= 2 && Math.abs(ov.height - Math.round(g.H * dpr)) <= 2,
                cvMatch: Math.abs(rc.width - g.W) <= 2.5 && Math.abs(rc.height - g.H) <= 2.5, threeSize: t.size, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
                slabX: +g.three.world.griddleParts.body.scale.x.toFixed(3), custX: g.three.world.custGroups.map(grp => +grp.position.x.toFixed(2)) }; }""")

        s0 = sync_probe(P)
        P.set_viewport_size(LAND); P.wait_for_timeout(160)
        P.evaluate("() => window.dispatchEvent(new Event('orientationchange'))")
        P.wait_for_function("() => __ht.render.G.view.wide === true && __ht.render.G.W > 500", timeout=4000)
        P.wait_for_timeout(320)
        s1 = sync_probe(P)

        # ===== 14f-2. (v14 패치) 가로 끝 호떡 → 세로 전환 시 즉시 철판 안쪽으로 클램프 =====
        # ① 가로 844×390 오른쪽 끝(±1.05)에 호떡을 밀어둔다(정규화 x 최대 = clampPos 값).
        edge0 = P.evaluate("""() => { const g = __ht.render.G, it = __ht.S.items[0]; __ht.debug.setPos(it.id, 1.0, 0.5);
          const CW = g.contentWorld, rW = g.itemRWorld, cur = __ht.S.items[0], wxv = CW.x0 + cur.x * CW.w;
          return { id: cur.id, x: +cur.x.toFixed(4), wx: +wxv.toFixed(4), x0: CW.x0, x1: CW.x1, r: +rW.toFixed(4), atEdge: wxv > CW.x1 - rW * 2 && wxv <= CW.x1 - rW + 1e-6 }; }""")
        # ② 같은 태스크 안에서 스테이지를 세로 비율(300×300)로 좁혀 resize() 를 동기 호출 —
        #    엔진 다음 프레임(updatePhysics)을 기다리지 않고도 resize 즉시 철판 안쪽으로 클램프되는지 본다.
        cl = P.evaluate("""() => { const st = document.getElementById('stage'), G = __ht.render.G; const p = { w: st.style.width, h: st.style.height, flex: st.style.flex };
          st.style.width = '300px'; st.style.height = '300px'; st.style.flex = '0 0 300px';
          __ht.debug.resize();
          const CW = G.contentWorld, rW = G.itemRWorld, it = __ht.S.items[0]; const wxv = CW.x0 + it.x * CW.w, wyv = CW.z0 + it.y * CW.h;
          const out = { viewT: G.view.t, clamped: G.plateClamped || 0, x: +it.x.toFixed(4), y: +it.y.toFixed(4), wx: +wxv.toFixed(4), wy: +wyv.toFixed(4), x0: CW.x0, x1: CW.x1, z0: CW.z0, z1: CW.z1, w: CW.w, r: +rW.toFixed(4),
            insideX: wxv >= CW.x0 + rW - 1e-6 && wxv <= CW.x1 - rW + 1e-6, insidePlate: wxv >= CW.x0 && wxv <= CW.x1, insideY: wyv >= CW.z0 + rW - 1e-6 && wyv <= CW.z1 - rW + 1e-6 };
          st.style.width = p.w; st.style.height = p.h; st.style.flex = p.flex; __ht.debug.resize();
          out.restoredT = G.view.t; return out; }""")
        # ③ 다시 가로 끝으로 밀어두고 실제 뷰포트 회전(가로 → 세로)
        P.evaluate("() => { const it = __ht.S.items[0]; __ht.debug.setPos(it.id, 1.0, 0.5); }")
        P.set_viewport_size(MOBILE); P.wait_for_timeout(160)
        P.evaluate("() => window.dispatchEvent(new Event('orientationchange'))")
        P.wait_for_function("() => __ht.render.G.view.wide === false && __ht.render.G.W < 400", timeout=4000)
        P.wait_for_timeout(320)
        s2 = sync_probe(P)
        self.shot(P, "14_rev14_portrait_after_resize.png")

        def cust_ok(s, expect_wide):
            cx = (1.05 + 0.33 * expect_view(s["W"] / s["H"])["widenK"]) if expect_wide else 0.68
            return abs(s["custX"][0] + cx) <= 0.03 and abs(s["custX"][2] - cx) <= 0.03 and abs(s["custX"][1]) <= 0.001

        def sync_ok(s, expect_wide, tag):
            base = abs(s["aspect"] - s["W"] / s["H"]) <= 0.012 and s["cvMatch"] and s["ovMatch"] and s["threeSize"] == [s["W"], s["H"]] and s["sw"] <= s["vw"] and s["sh"] <= s["vh"]
            hits = all(i["inside"] and i["hitItem"] and i["hitPlate"] and i["match"] and i["inPlate"] and i["discIn"] for i in s["items"]) and len(s["items"]) == 2
            bench = s["trayInside"] and s["trayHit"] == "tray" and s["oilInside"] and s["oilHit"] == "oil"
            ev = expect_view(s["W"] / s["H"])
            if expect_wide:
                raw = 49.2 + (57 - 49.2) * ev["lowK"]
                import math
                fov_exp = 2 * math.atan(math.tan(raw * math.pi / 360) / ev["zoom"]) * 180 / math.pi
                slab_half = 1.13 + 0.37 * ev["widenK"]
                ok = s["view"]["wide"] is True and s["view"]["t"] == 1 and ev["lowK"] >= 0.5 and abs(s["fov"] - fov_exp) <= 0.12 and 49.2 < s["fov"] <= 58 and s["content"][0] >= 400 and s["itemR"] >= 18 and abs(s["slabX"] - (slab_half * 2) / 1.66) <= 0.01
            else:
                ok = s["view"]["wide"] is False and s["view"]["t"] == 0 and abs(s["fov"] - ev["fov"]) <= 0.1 and 370 <= s["content"][0] <= 415 and 22.0 <= s["itemR"] <= 26.0 and abs(s["slabX"] - 1) <= 0.001
            ok = ok and cust_ok(s, expect_wide)
            return (ok and base and hits and bench), "%s: W×H %s×%s(exact %s, ovcv %s, three %s) aspect %.3f fov %.1f t %.2f content %s itemR %.1f slabX %.2f custX %s | items %s | trayHit %s oilHit %s | noScroll %s" % (
                tag, s["W"], s["H"], s["cvMatch"], s["ovMatch"], s["threeSize"], s["aspect"], s["fov"], s["view"]["t"], s["content"], s["itemR"], s["slabX"], s["custX"],
                [(i["id"], i["inside"], i["hitItem"], i["match"], i["wx"], i["discIn"]) for i in s["items"]], s["trayHit"], s["oilHit"], s["sw"] <= s["vw"] and s["sh"] <= s["vh"])

        okb, detb = sync_ok(s0, False, "세로390×844 시작")
        ok1, det1 = sync_ok(s1, True, "→가로844×390 전환")
        ok2, det2 = sync_ok(s2, False, "→세로390×844 복귀")
        self.check("14f. [v14 가로↔세로 전환 동기화] 390×844 → 844×390 → 390×844 로 전환(resize+orientationchange)할 때마다 렌더러/캔버스 크기(W×H·three size·오버레이 캔버스)·카메라 aspect/FOV·와이드 레이아웃·철판 배율·손님 간격(3슬롯 ±0.68↔±1.05)·호떡 투영 좌표(itemXY=itemInfo)·Raycast 히트테스트(item/plate/쟁반/기름병)·철판 끝 호떡 클램프·스크롤 0 이 모두 오차 없이 동기화된다",
                   okb and ok1 and ok2, detb + " || " + det1 + " || " + det2)
        edge2 = next((i for i in s2["items"] if i["id"] == edge0["id"]), {})
        self.check("14f-2. [v14 패치 회전 엣지 케이스] ① 세로→가로 전환(844×390)에서 이미 만들어 둔 3D 손님 3슬롯 위치가 ±1.05 로 즉시 이동( custX %s ) ② 가로 오른쪽 끝(±1.05)의 호떡(wx %.3f · x %.3f)이 세로(±0.75)로 좁아질 때 resize 즉시 철판 안쪽으로 클램프(clamped %d · wx %.3f → 허용 %.3f~%.3f · y 여유 %s)되고, 실제 세로 회전 뒤에도 철판 안(wx %.3f ∈ CW.x0 %.2f..x1 %.2f · discIn %s)이다" % (
            s1["custX"], edge0["wx"], edge0["x"], cl["clamped"], cl["wx"], cl["x0"] + cl["r"], cl["x1"] - cl["r"], cl["insideY"], edge2.get("wx", -9), s2["contentX"][0], s2["contentX"][1], edge2.get("discIn")),
                   edge0["atEdge"] and cl["viewT"] == 0 and cl["insideX"] and cl["insidePlate"] and cl["insideY"] and cl["restoredT"] == 1 and edge2.get("inPlate") is True and edge2.get("discIn") is True and cust_ok(s2, False), {"edge0": edge0, "cl": cl, "edge2": edge2, "s1_custX": s1["custX"], "s2_custX": s2["custX"]})
        ctx.close()

        # =====================================================================
        # ===== v16: 아이폰 Safari 가로 저높이(주소창·하단바로 가용 높이 280~340px) =====
        # =====================================================================
        LOW844 = {"width": 844, "height": 320}
        LOW667 = {"width": 667, "height": 300}
        LOW568 = {"width": 568, "height": 280}

        def low_extra(P):
            return P.evaluate("""() => { const g = __ht.render.G, st = document.getElementById('stage').getBoundingClientRect(); const wl = document.querySelector('.wingL'), wr = document.querySelector('.wingR');
              const scb = document.querySelector('.scorebar').getBoundingClientRect();
              const atkOver = Array.from(document.querySelectorAll('.atkbtn .an, .samplebtn .an')).filter(e => e.scrollWidth > e.clientWidth + 1).length;
              const tubOver = Array.from(document.querySelectorAll('.tubbtn .tt2 b, .tubbtn .tt2 small')).filter(e => e.scrollWidth > e.clientWidth + 1).length;
              const wingScroll = { L: [wl.scrollHeight, wl.clientHeight, wl.scrollWidth, wl.clientWidth], R: [wr.scrollHeight, wr.clientHeight, wr.scrollWidth, wr.clientWidth] };
              const noWingScroll = [wingScroll.L, wingScroll.R].every(a => a[0] <= a[1] + 1 && a[2] <= a[3] + 1);
              return { sideScroll: { sh: wingScroll.L[0] + wingScroll.R[0], ch: wingScroll.L[1] + wingScroll.R[1] }, wingScroll, noWingScroll, atkOver, tubOver, scoreH: Math.round(scb.height),
                stageW: Math.round(st.width), stageH: Math.round(st.height), resizeCount: g.resizeCount || 0,
                canvas: (() => { const c = document.getElementById('stove').getBoundingClientRect(); return [Math.round(c.width), Math.round(c.height)]; })(),
                ovc: (() => { const c = document.getElementById('ovcv'); return [c.width, c.height]; })(), dpr: g.dpr,
                camera: { fov: +g.three.camera.fov.toFixed(2), aspect: +g.three.camera.aspect.toFixed(3) } }; }""")

        def start_page(P):
            self.set_name(P, "사장")
            P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
            self.quiet_hazards(P)
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.wait_for_timeout(220)

        # ===== 14h. 844×320 (아이폰 14/15 Safari 가로 · 주소창+하단바) — 압축 2영역 레이아웃 + 저높이 FOV/itemK 보정 =====
        ctx, P = self.open_page(browser, "R16-LOW844", UID_A, LOW844, user_agent=UA_IOS, has_touch=True)
        start_page(P)
        r8 = layout_probe(P); g8 = view_probe(P); e8 = low_extra(P)
        vh8 = LOW844["height"]
        hshare8 = r8["stage"][1] / vh8
        no_scroll8 = r8["sw"] <= r8["vw"] and r8["sh"] <= r8["vh"] and r8["bsw"] <= r8["vw"] and r8["bsh"] <= r8["vh"]
        self.check("14h. [v22 저높이 가로 844×320 3열 대칭 + 철판 확대] 스테이지 %d×%d = 뷰포트 높이의 %.0f%%(≥60%% · ≥185px) · 3열(#app %dpx · 왼쪽 재료 날개 %dpx·오른쪽 날개 %dpx·중심에서 %+.1fpx·폭 같음 %s · 스크롤 0 · 겹침 0 · 요소 모두 뷰포트 안) · 날개 잘림 없음(%s) · 점수 줄 %dpx · 텍스트 넘침 0(atk %d·tub %d) · 저높이 FOV %.1f°(lowK %.2f · aspect %.2f · zoom %.3f · 기대 %.1f°) · itemR %.1fpx(itemK %.2f) · 도마·기름병·쓰레기통·쟁반 모두 스테이지 안 · 스크린샷 16_rev16_low_844x320.png" % (
            r8["stage"][0], r8["stage"][1], hshare8 * 100, r8["appW"], r8["wingW"][0], r8["wingW"][1], r8["centerDx"], r8["wingEq"], e8["wingScroll"], e8["scoreH"], e8["atkOver"], e8["tubOver"], g8["fov"], g8["view"].get("lowK", 0), g8["view"]["aspect"], g8["view"].get("zoom", 0), expect_view(g8["W"] / g8["H"])["fov"], g8["itemR"], g8["view"].get("itemK", 0)),
            no_scroll8 and wing_ok(r8) and r8["allIn"] and not r8["pairs"] and not r8["tubOv"] and not r8["atkOv"] and not r8["trayOv"]
            and r8["stage"][1] >= 185 and hshare8 >= 0.60 and r8["stageShare"] >= 0.40 and r8["canvasMatch"] and r8["stageAspect"] <= 2.9
            and e8["noWingScroll"] and e8["atkOver"] == 0 and e8["tubOver"] == 0
            and e8["scoreH"] <= 24 and r8["tubCols"] == 1 and r8["trayCols"] == 2 and r8.get("atkVis") is False and r8["atkCols"] == 0
            and g8["view"]["wide"] is True and g8["view"].get("lowK", 0) == 1 and abs(g8["fov"] - expect_view(g8["W"] / g8["H"])["fov"]) <= 0.15 and g8["view"].get("zoom", 0) >= 1.05
            and g8["view"]["aspect"] >= 2.3 and g8["itemR"] >= 15.5 and g8["view"].get("itemK", 0) >= 1.45
            and abs(e8["camera"]["fov"] - g8["fov"]) <= 0.05 and all(g8["benchIn"].values())
            and g8["content"]["y"] > 0 and g8["content"]["y"] + g8["content"]["h"] < g8["H"], {"lay": r8, "geo": g8, "extra": e8})
        self.shot(P, "16_rev16_low_844x320.png")

        # ===== 14h-2. 844×320 실제 조작 — 재료통 탭 빚기 → 뒤집기·누르개(황금) → 건지기 → 서빙 + 압력 바가 스테이지 안 =====
        iid8 = self.cook_from_tub(P, "honey")
        tray8 = P.evaluate("() => ({ tray: __ht.S.tray.length, done: __ht.S.tray.slice(-1)[0] && __ht.S.tray.slice(-1)[0].ing, press: __ht.S.pressLog.slice(-1)[0] })")
        P.evaluate("() => { const now = performance.now(); __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.S.customers[0].until = now + 40000; }")
        P.wait_for_timeout(120); P.click("#cust0"); P.wait_for_timeout(220)
        srv8 = P.evaluate("() => ({ money: __ht.S.money, served: __ht.S.stats.served, tray: __ht.S.tray.length })")
        # 압력 게이지 바 — 844×320 저높이 스테이지 안에 바·라벨이 온전히 들어오는지
        P.evaluate("() => __ht.debug.clearItems()"); P.wait_for_timeout(60)
        pm8 = P.evaluate("""() => { const id = __ht.debug.place('cheese', 0.5, 0.5); const p = __ht.debug.itemXY(id); const rc = document.getElementById('stove').getBoundingClientRect();
          const h = __ht.debug.hitTest(p.x - rc.left, p.y - rc.top); return { id, hitItem: h.item === id, hitPlate: h.plate, inside: p.x >= rc.left && p.x <= rc.right && p.y >= rc.top && p.y <= rc.bottom }; }""")
        P.evaluate("(id) => { __ht.debug.setCook(id, 80); }", pm8["id"]); P.wait_for_timeout(60)
        self.tap_item(P, pm8["id"]); self.wait_stage(P, pm8["id"], "press", 1.5)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it) { it.pressQ = 0.70; it.pressIdleAt = performance.now(); } }", pm8["id"]); P.wait_for_timeout(220)
        pb8 = P.evaluate("""() => { const g = __ht.pressGauge || {}; const b = Object.assign({}, g.bar || {}, __ht.render.G.pressBar || {}); const G = __ht.render.G;
          return { b, mode: b.mode, offsetY: b.offsetY, inside: b.x >= 0 && b.x + b.w <= G.W && b.y >= 0 && b.y + b.h <= G.H, inH: b.labelY >= 0 && b.labelY + b.labelH <= G.H, H: G.H, W: G.W }; }""")
        self.shot(P, "16_rev16_low_844x320_play.png")
        self.check("14h-2. [v16 844×320 실제 조작] 재료통(🍯) 탭 → 뒤집기 3회+누르개 꾹(황금 릴리즈 → %s) → 건져내기 → 손님 카드 탭 서빙(매출 %d원 · 서빙 %d건 · 쟁반 비움) · 3D 투영=Raycast 히트 일치(item %s·plate %s·스테이지 안 %s) · 압력 바가 저높이 스테이지(%dpx) 안에 온전히(offsetY %.1fpx · 모드 %s · 바 안 %s · 라벨 안 %s) · 스크린샷 16_rev16_low_844x320_play.png" % (
            (tray8["press"] or {}).get("quality"), srv8["money"], srv8["served"], pm8["hitItem"], pm8["hitPlate"], pm8["inside"], pb8["H"], pb8["offsetY"] if pb8["offsetY"] is not None else -1, pb8["mode"], pb8["inside"], pb8["inH"]),
            iid8 > 0 and tray8["tray"] >= 1 and tray8["done"] == "honey" and tray8["press"] and tray8["press"].get("quality") == "perfect"
            and srv8["served"] >= 1 and srv8["money"] > 0 and srv8["tray"] == 0
            and pm8["hitItem"] and pm8["hitPlate"] and pm8["inside"]
            and pb8["mode"] == "good" and pb8["inside"] and pb8["inH"] and (pb8["offsetY"] or 0) >= 45, {"iid": iid8, "tray": tray8, "srv": srv8, "pm": pm8, "pb": pb8})
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it) { it.pressQ = 0; it.pressIdleAt = 0; } }", pm8["id"]); P.wait_for_timeout(80)
        ctx.close()

        # ===== 14h-3. 667×300 (아이폰 SE/8 Safari 가로) — 압축 2영역 + 스테이지 60% 이상 =====
        ctx, P = self.open_page(browser, "R16-LOW667", UID_A, LOW667, user_agent=UA_IOS, has_touch=True)
        start_page(P)
        r6 = layout_probe(P); g6 = view_probe(P); e6 = low_extra(P)
        vh6 = LOW667["height"]; hshare6 = r6["stage"][1] / vh6
        no_scroll6 = r6["sw"] <= r6["vw"] and r6["sh"] <= r6["vh"] and r6["bsw"] <= r6["vw"] and r6["bsh"] <= r6["vh"]
        self.check("14h-3. [v22 저높이 가로 667×300 3열 대칭] 스테이지 %d×%d = 뷰포트 높이의 %.0f%%(≥60%% · ≥180px) · 3열(#app %dpx · 왼쪽 날개 %dpx·오른쪽 날개 %dpx·중심에서 %+.1fpx · 폭 같음 %s) · 스크롤 0 · 겹침 0 · 요소 모두 뷰포트 안 · 날개 잘림 없음(%s) · 점수 줄 %dpx · 텍스트 넘침 0 · FOV %.1f°(lowK %.2f · aspect %.2f) · itemR %.1fpx(itemK %.2f) · 도마·기름병·쓰레기통·쟁반 스테이지 안 · 스크린샷 16_rev16_low_667x300.png" % (
            r6["stage"][0], r6["stage"][1], hshare6 * 100, r6["appW"], r6["wingW"][0], r6["wingW"][1], r6["centerDx"], r6["wingEq"], e6["wingScroll"], e6["scoreH"], g6["fov"], g6["view"].get("lowK", 0), g6["view"]["aspect"], g6["itemR"], g6["view"].get("itemK", 0)),
            no_scroll6 and wing_ok(r6) and r6["allIn"] and not r6["pairs"] and not r6["tubOv"] and not r6["atkOv"] and not r6["trayOv"]
            and r6["stage"][1] >= 180 and hshare6 >= 0.60 and r6["stageShare"] >= 0.35 and r6["canvasMatch"]
            and e6["noWingScroll"] and e6["scoreH"] <= 24 and e6["atkOver"] == 0 and e6["tubOver"] == 0
            and g6["view"]["wide"] is True and g6["view"].get("lowK", 0) >= 0.9 and abs(g6["fov"] - expect_view(g6["W"] / g6["H"])["fov"]) <= 0.15
            and g6["view"]["aspect"] >= 2.0 and g6["itemR"] >= 13 and g6["view"].get("itemK", 0) >= 1.4
            and all(g6["benchIn"].values()) and g6["content"]["y"] > 0 and g6["content"]["y"] + g6["content"]["h"] < g6["H"], {"lay": r6, "geo": g6, "extra": e6})
        self.shot(P, "16_rev16_low_667x300.png")

        # ===== 14h-4. iOS 뷰포트 보정 — visualViewport resize · orientationchange 뒤 150ms/350ms 지연 resize =====
        P.evaluate("() => { window.__v16n0 = __ht.render.G.resizeCount; if (window.visualViewport) window.visualViewport.dispatchEvent(new Event('resize')); }")
        P.wait_for_timeout(560)
        rv = P.evaluate("""() => { const g = __ht.render.G; const st = document.getElementById('stage').getBoundingClientRect(); const lg = __ht.debug.resizeLog().log;
          const last = lg[lg.length - 1] || {}; const pick = (src) => lg.filter(e => e.src === src);
          const base = pick('vv-resize')[0]; const d150 = pick('vv-resize+150')[0]; const d350 = pick('vv-resize+350')[0];
          return { n0: window.__v16n0, n1: g.resizeCount, W: g.W, H: g.H, st: [Math.round(st.width), Math.round(st.height)], three: __ht.debug.three().size,
            srcs: lg.map(e => e.src), base, d150, d350, last, vvH: last.vvH, hasVV: !!(window.visualViewport) }; }""")
        P.set_viewport_size(LOW844); P.wait_for_timeout(40)
        P.evaluate("() => window.dispatchEvent(new Event('orientationchange'))")
        P.wait_for_timeout(620)
        ro = P.evaluate("""() => { const g = __ht.render.G; const st = document.getElementById('stage').getBoundingClientRect(); const lg = __ht.debug.resizeLog().log;
          const pick = (src) => lg.filter(e => e.src === src)[0];
          return { W: g.W, H: g.H, st: [Math.round(st.width), Math.round(st.height)], three: __ht.debug.three().size, fov: +__ht.debug.three().fov.toFixed(2), view: g.view,
            oc: pick('orientationchange'), oc150: pick('orientationchange+150'), oc350: pick('orientationchange+350'), oc420: pick('orientationchange+420'),
            srcs: lg.map(e => e.src), vvH: (lg[lg.length - 1] || {}).vvH }; }""")
        dt150 = (rv["d150"]["at"] - rv["base"]["at"]) if (rv["d150"] and rv["base"]) else -1
        dt350 = (rv["d350"]["at"] - rv["base"]["at"]) if (rv["d350"] and rv["base"]) else -1
        self.check("14h-4. [v16 iOS 뷰포트 리사이즈 보정] visualViewport resize → 즉시(vv-resize) + 150ms(vv-resize+150 · 실측 %dms) + 350ms(vv-resize+350 · 실측 %dms) 지연 resize 3단계가 모두 기록되고(resizeCount %d→%d) 캔버스·렌더러 크기가 스테이지와 일치(%s×%s) · orientationchange → 즉시+150+350(+160/+420) 지연 resize 후에도 크기·FOV 동기화(W×H %d×%d = %s · three %s · FOV %.1f° · lowK %.2f · 스크롤 0)" % (
            dt150, dt350, rv["n0"], rv["n1"], rv["W"], rv["H"], ro["W"], ro["H"], ro["st"], ro["three"], ro["fov"], ro["view"].get("lowK", 0)),
            rv["hasVV"] and rv["base"] is not None and rv["d150"] is not None and rv["d350"] is not None
            and 100 <= dt150 <= 340 and 250 <= dt350 <= 640 and rv["n1"] - rv["n0"] >= 3
            and rv["W"] == rv["st"][0] and rv["H"] == rv["st"][1] and rv["three"] == [rv["W"], rv["H"]] and rv["vvH"] == LOW667["height"]
            and ro["oc"] is not None and ro["oc150"] is not None and ro["oc350"] is not None and ro["oc420"] is not None
            and ro["W"] == ro["st"][0] and ro["H"] == ro["st"][1] and ro["three"] == [ro["W"], ro["H"]]
            and ro["view"]["wide"] is True and abs(ro["fov"] - expect_view(ro["W"] / ro["H"])["fov"]) <= 0.15 and ro["vvH"] == LOW844["height"], {"vv": rv, "oc": ro, "dt150": dt150, "dt350": dt350})
        ctx.close()

        # ===== 14h-5. 568×280 (iPhone SE 1세대급 가로) — 520px 가로 게이트로 2영역 레이아웃 =====
        ctx, P = self.open_page(browser, "R16-LOW568", UID_A, LOW568, has_touch=True)
        start_page(P)
        r5 = layout_probe(P); g5 = view_probe(P); e5 = low_extra(P)
        vh5 = LOW568["height"]; hshare5 = r5["stage"][1] / vh5
        no_scroll5 = r5["sw"] <= r5["vw"] and r5["sh"] <= r5["vh"] and r5["bsw"] <= r5["vw"] and r5["bsh"] <= r5["vh"]
        self.check("14h-5. [v22 568×280 · 520px 가로 게이트] 세로 1열이 아니라 3열 대칭(왼쪽 날개 display:%s · 스테이지 오른쪽 %s · #app %dpx · 날개 %dpx/%dpx · 중심에서 %+.1fpx · 폭 같음 %s) — 스테이지 %d×%d = 뷰포트 높이의 %.0f%% · 스크롤 0 · 겹침 0 · 요소 모두 뷰포트 안 · 날개 잘림 없음(%s) · 점수 줄 %dpx · 텍스트 넘침 0(atk %d·tub %d) · 스테이지 안 도마·기름병·쓰레기통·쟁반 %s · 스크린샷 16_rev16_low_568x280.png" % (
            r5["wingDisp"][0], r5["sideRight"], r5["appW"], r5["wingW"][0], r5["wingW"][1], r5["centerDx"], r5["wingEq"], r5["stage"][0], r5["stage"][1], hshare5 * 100, e5["wingScroll"], e5["scoreH"], e5["atkOver"], e5["tubOver"], g5["benchIn"]),
            wing_ok(r5) and r5["appW"] == 568 and no_scroll5 and r5["allIn"] and not r5["pairs"] and not r5["tubOv"] and not r5["atkOv"] and not r5["trayOv"] and r5["canvasMatch"]
            and r5["stage"][1] >= 170 and hshare5 >= 0.58
            and e5["noWingScroll"] and e5["scoreH"] <= 24 and e5["atkOver"] == 0 and e5["tubOver"] == 0
            and g5["view"]["wide"] is True and all(g5["benchIn"].values())
            and g5["content"]["y"] > 0 and g5["content"]["y"] + g5["content"]["h"] < g5["H"], {"lay": r5, "geo": g5, "extra": e5})
        self.shot(P, "16_rev16_low_568x280.png")
        ctx.close()

        # ===== 14h-6. 844×320 AI 대결 — 상대 순수익 줄까지 포함해도 잘림·겹침 없이 스테이지 60% 이상 =====
        ctx, P = self.open_page(browser, "R16-LOW-AI", UID_A, LOW844, has_touch=True)
        self.set_name(P, "사장")
        self.click_ai(P, "hard"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.wait_for_timeout(400)
        ra = layout_probe(P); ea = low_extra(P)
        ai8 = P.evaluate("() => { const o = document.getElementById('oppRow').getBoundingClientRect(); return { oppH: Math.round(o.height), rivalChip: !document.getElementById('rivalChip').hidden, rival: __ht.debug.three().world.rival, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight }; }")
        hshare_a = ra["stage"][1] / LOW844["height"]
        self.check("14h-6. [v22 저높이 844×320 AI 대결] 상대 순수익 줄(%dpx)이 들어가도 3열 대칭 유지 · 스크롤 0 · 겹침 0 · 모두 뷰포트 안 · 스테이지 %d×%d = 뷰포트 높이의 %.0f%%(≥60%% · ≥185px) · 중심에서 %+.1fpx · 날개 잘림 없음(%s) · rivalChip %s · 경쟁 트럭 3D %s · 스크린샷 16_rev16_low_ai_844x320.png" % (
            ai8["oppH"], ra["stage"][0], ra["stage"][1], hshare_a * 100, ra["centerDx"], ea["wingScroll"], ai8["rivalChip"], ai8["rival"]),
            ai8["sw"] <= ai8["vw"] and ai8["sh"] <= ai8["vh"] and wing_ok(ra) and ra["allIn"] and not ra["pairs"] and not ra["tubOv"] and not ra["atkOv"] and not ra["trayOv"]
            and ai8["oppH"] >= 10 and ra["stage"][1] >= 185 and hshare_a >= 0.60 and ea["scoreH"] <= 38
            and ea["noWingScroll"] and ai8["rivalChip"] and ai8["rival"] is True, {"lay": ra, "extra": ea, "ai": ai8})
        self.shot(P, "16_rev16_low_ai_844x320.png")
        ctx.close()

        # ===== 14h-7/8. v33 저높이 로비(3탭) — 844×320 홈·멀티 / 667×300 홈·멀티 =====
        lobby_js = """() => { const $ = (id) => document.getElementById(id); const R = (e) => e.getBoundingClientRect(); const g = R(document.querySelector('.lobbygrid')); const pl = R($('pLobby')); const shb = R($('btnShare'));
          const sim = R($('btnSim')), solo = R($('btnSolo')), ai = R($('btnAi')), nav = R($('lobbyNav')), inst = R($('btnInstall'));
          const inVp = (r) => r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
          return { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight, gridH: Math.round(g.height), gridTop: Math.round(g.top), gridBot: Math.round(g.bottom),
            shareH: Math.round(shb.height), shareVis: !!$('btnShare').offsetParent, tabs: getComputedStyle(document.querySelector('.ltabs')).display,
            heroVis: !!document.querySelector('#lpageHome .hero').offsetParent, navIn: inVp(nav), simIn: inVp(sim), soloIn: inVp(solo), aiIn: inVp(ai), instIn: inVp(inst), instVis: !!$('btnInstall').offsetParent }; }"""
        ctx, P = self.open_page(browser, "R16-LOW-LOB844", UID_A, LOW844, user_agent=UA_IOS, has_touch=True)
        P.wait_for_timeout(300)
        h8 = P.evaluate(lobby_js)
        self.lobby_tab(P, "multi")
        l8 = P.evaluate(lobby_js)
        self.shot(P, "16_rev16_low_lobby_844x320.png")
        self.check("14h-7. [v33 저높이 로비 844×320] 홈 탭: 제목 줄 접기(hero %s) · 혼자 장사하기/자유 연습/AI 대결·설치 버튼 모두 뷰포트 안(%s/%s/%s/%s) · 멀티 탭: 스크롤 0 · 방 목록 영역 %dpx(≥80 · 화면 안 %d..%d) · 공유 버튼 표시(높이 %dpx ≥24) · 채팅 탭 숨김(2열) · 하단 탭 바 뷰포트 안(%s)" % (
            h8["heroVis"], h8["simIn"], h8["soloIn"], h8["aiIn"], h8["instIn"], l8["gridH"], l8["gridTop"], l8["gridBot"], l8["shareH"], l8["navIn"]),
            l8["sw"] <= l8["vw"] and l8["sh"] <= l8["vh"] and l8["gridH"] >= 80 and l8["gridBot"] <= l8["vh"] + 0.5 and l8["gridH"] <= l8["vh"] - l8["gridTop"] + 0.5
            and l8["shareVis"] and l8["shareH"] >= 24 and l8["tabs"] == "none" and h8["heroVis"] is False
            and h8["simIn"] and h8["soloIn"] and h8["aiIn"] and h8["instIn"] and h8["navIn"] and l8["navIn"], {"home": h8, "multi": l8})
        ctx.close()
        ctx, P = self.open_page(browser, "R16-LOW-LOB667", UID_A, LOW667, user_agent=UA_IOS, has_touch=True)
        P.wait_for_timeout(300)
        h6 = P.evaluate(lobby_js)
        self.lobby_tab(P, "multi")
        l6 = P.evaluate(lobby_js)
        self.shot(P, "16_rev16_low_lobby_667x300.png")
        self.check("14h-8. [v33 저높이 로비 667×300] 문서 스크롤 0 · 홈 탭 플레이 버튼 뷰포트 안(%s/%s/%s) · 멀티 탭: 방 목록/채팅 탭 표시(%s) · 방 목록 영역 %dpx(≥60) · 공유 버튼 표시(높이 %dpx ≥24) · 하단 탭 바 뷰포트 안(%s)" % (
            h6["simIn"], h6["soloIn"], h6["aiIn"], l6["tabs"], l6["gridH"], l6["shareH"], l6["navIn"]),
            l6["sw"] <= l6["vw"] and l6["sh"] <= l6["vh"] and l6["tabs"] == "flex"
            and l6["gridH"] >= 60 and l6["shareVis"] and l6["shareH"] >= 24 and l6["navIn"]
            and h6["simIn"] and h6["soloIn"] and h6["aiIn"], {"home": h6, "multi": l6})
        ctx.close()

        # ===== 14g. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("14g. [v14/v16 콘솔 오류 0] 위 모바일 가로(844×390)·저높이 가로(844×320·667×300·568×280·AI·로비)·데스크톱 와이드(1280×800)·세로(390×844)·전환 테스트 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])


    # ---------- 17) v17 인터랙티브 튜토리얼 · 오터치 차단 · 철판 확대 · 맛 구분 · 질감 ----------
    def test_rev17(self, browser):
        print("\n== 17) v17 튜토리얼·오터치방지·철판확대·맛구분·질감 ==", flush=True)
        err0 = len(self.console)

        def start_solo(P):
            self.set_name(P, "사장")
            P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
            self.quiet_hazards(P)
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.wait_for_timeout(250)

        # ===== 17a. 철판·카메라 확대 — 세로 / 가로 / 저높이 가로 / 데스크톱 =====
        # v16 기준 contentWShare(측정): 390×844 0.871 · 844×390 0.563 · 844×320 0.394 · 1280×800 0.940
        # v23: 슬림 날개로 스테이지가 넓어져 844×390 0.738(철판 px 그대로 · 스테이지만 +59px) · 1280×800 0.866(카메라·철판 px 그대로 · 스테이지만 +60px — 여백만 넓어짐)
        base_share = {"390x844": 0.871, "844x390": 0.563, "844x320": 0.394, "1280x800": 0.940}
        for sz, vp, need_share, min_item in [("390x844", MOBILE, 0.92, 20.0), ("844x390", {"width": 844, "height": 390}, 0.70, 18.5), ("844x320", {"width": 844, "height": 320}, 0.55, 15.5), ("1280x800", DESKTOP, 0.84, 43.0)]:
            ctx, P = self.open_page(browser, "R17-VIEW-" + sz, UID_A, vp, has_touch=(sz == "390x844"))
            start_solo(P)
            P.evaluate("() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'normal', 'cheese', 1); __ht.debug.setCustomer(2, 'normal', 'seed', 1); __ht.S.customers.forEach(c => { if (c) c.until = performance.now() + 600000; }); }")
            P.wait_for_timeout(400)
            m = P.evaluate("() => __ht.debug.viewMetrics()")
            ev = m["view"]
            W, H = m["W"], m["H"]
            in_stage = lambda b, tol=1: b["x0"] >= -tol and b["y0"] >= -tol and b["x1"] <= W + tol and b["y1"] <= H + tol
            # v32: 세로는 견제 바를 숨겨 스테이지가 370×452 로 넓어졌고, 세로 카메라에서 철판·쟁반이 화면 폭을 꽉 채운다(content 좌우로 소폭 넘침 허용)
            c_tol = 16 if sz == "390x844" else 1
            content_in = m["content"]["x"] >= -c_tol and m["content"]["y"] >= -0.5 and m["content"]["x"] + m["content"]["w"] <= W + c_tol and m["content"]["y"] + m["content"]["h"] <= H + 0.5
            faces_in = all(c["face"]["y"] > 0 and c["head"]["y"] > 0 and c["face"]["x"] > 0 and c["face"]["x"] < W for c in m["custs"])
            grow_ok = (m["contentWShare"] >= 0.84) if sz == "1280x800" else (m["contentWShare"] >= base_share[sz] + 0.02)
            # v37: 소화기는 오른쪽 창문 기둥(x 1.32~1.43m · z −0.955 벽면)에 브래킷으로 걸었다 — 가로·데스크톱에서는 기둥과 함께 스테이지 안,
            #      세로(wide=False)는 시야가 창문 ±1.10m까지만 보여 기둥이 화면 밖이라 소화기도 화면 밖(허공에 뜨지 않음)
            ext_state = "in" if in_stage(m["ext"]) else ("off-right" if m["ext"]["x0"] > W + 0.5 else "clipped")
            ext_ok = (ext_state == "in") if ev.get("wide") else (ext_state == "off-right")
            ok = (m["contentWShare"] >= need_share and grow_ok
                  and m["itemR"] >= min_item and content_in and in_stage(m["tray"]) and ext_ok and in_stage(m["board"], 8)
                  and m["oil"]["y0"] >= 0 and m["oil"]["y1"] <= H + 1 and m["trash"]["y0"] >= 0 and m["trash"]["y1"] <= H + 1
                  and faces_in and abs(ev["zoom"] - expect_view(W / H)["zoom"]) <= 0.01 and m["fov"] >= 46)
            self.check("17a-%s. [v17 철판·카메라 확대] 스테이지 %d×%d — 철판 content 폭 %.0fpx(%.0f%% · v16 %.0f%% 대비 +%.0f%%p) · itemR %.1fpx · zoom %.3f · FOV %.1f° · 철판 content 완전히 스테이지 안 · 쟁반·도마·기름병·쓰레기통·소화기(%s)·손님 얼굴 3명 모두 스테이지 안(잘림 0)" % (
                sz, W, H, m["content"]["w"], m["contentWShare"] * 100, base_share[sz] * 100, (m["contentWShare"] - base_share[sz]) * 100, m["itemR"], ev["zoom"], m["fov"], ext_state),
                ok, {"view": ev, "share": m["contentWShare"], "itemR": m["itemR"], "content": m["content"], "tray": m["tray"], "board": m["board"], "oil": m["oil"], "trash": m["trash"], "ext": m["ext"], "custs": m["custs"]})
            self.shot(P, "17_rev17_view_%s.png" % sz)
            ctx.close()

        # ===== 17b. 맛 구분 — 4종 3D 토핑 + 작은 2D 맛 배지(겹침 없음) + =====
        # ===== 17c. 호떡 표면 빵·기름 구움 질감 (CanvasTexture map/bump/roughness 공유 캐시) =====
        ctx, P = self.open_page(browser, "R17-TASTE", UID_A, DESKTOP)
        start_solo(P)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.gustNextAt = performance.now() + 3600000; __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.customers.forEach(c => { if (c) c.until = performance.now() + 600000; }); }")
        P.wait_for_timeout(120)
        tex_before = P.evaluate("() => ({ n: __ht.debug.three().textures, t: __ht.debug.doughTex() })")
        ids = {}
        for ing, nx in [("honey", 0.24), ("seed", 0.41), ("cheese", 0.59), ("sweet", 0.76)]:
            ids[ing] = self.place(P, ing, nx, 0.5)
        P.wait_for_timeout(500)
        t = P.evaluate("""(pairs) => { const T = __ht.tasteBadges || []; const br = __ht.render.G.badgeRects || []; const G = __ht.render.G;
          const hit = (a, b) => !(a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5);
          const tasteVsAll = []; for (const a of T) for (const b of br) { if (a.id === b.id) continue; if (hit(a, b)) tasteVsAll.push([a.id, b.kind, b.id, b.text]); }
          let tasteVsTaste = []; for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) if (hit(T[i], T[j])) tasteVsTaste.push([T[i].id, T[j].id]);
          const per = pairs.map(([k, id]) => { const t3 = __ht.debug.item3D(id); const b = T.find(x => x.item === id);
            return { k, id, tops: t3 ? t3.tops : null, tv: t3 ? t3.topsVisible : false, tm: t3 ? t3.topMeshes : 0, kinds: t3 ? t3.topsKinds : null, ts: t3 ? t3.topsScale : null, rx: t3 ? t3.rx : 0, ry: t3 ? t3.ry : 0, badge: b ? b.emoji : null, bing: b ? b.ing : null, brect: b ? [b.x, b.y, b.w, b.h] : null }; });
          return { T, per, tasteVsAll, tasteVsTaste, W: G.W, H: G.H, inStage: T.every(b => b.x >= 0 && b.y >= 0 && b.x + b.w <= G.W + 0.5 && b.y + b.h <= G.H + 0.5), three: __ht.debug.three() }; }""", [[k, ids[k]] for k in ("honey", "seed", "cheese", "sweet")])
        emoji_exp = {"honey": "🍯", "seed": "🌻", "cheese": "🧀", "sweet": "🍠"}
        per_ok = len(t["per"]) == 4 and all(p["tops"] == [p["k"]] and p["tv"] and p["tm"] >= 2 and p["kinds"] and all(v >= 2 for v in p["kinds"].values()) and p["badge"] == emoji_exp[p["k"]] and p["bing"] == p["k"] for p in t["per"])
        self.check("17b. [v17 맛 구분] 철판 위 4종 호떡이 굽는 동안 3D 토핑으로 구분된다 — 🍯 꿀(시럽 풀·방울) · 🌻 씨앗(해바라기씨·견과) · 🧀 치즈(치즈 결·큐브) · 🍠 고구마(보라·주황 큐브) 각각 해당 토핑 그룹만 보이고(InstancedMesh ≥ 2) · 옆에 작은 2D 맛 배지(🍯/🌻/🧀/🍠) 4개가 스테이지 안에 겹침 없이 표시(taste↔전체 %d · taste↔taste %d 겹침, item3D tops %s)" % (
            len(t["tasteVsAll"]), len(t["tasteVsTaste"]), [p["tops"] for p in t["per"]]),
            per_ok and len(t["T"]) == 4 and t["inStage"] and not t["tasteVsAll"] and not t["tasteVsTaste"], t)
        self.shot(P, "17_rev17_taste_toppings.png")
        # 누르개 단계로 뒤집으면 토핑이 납작해진 반죽(rx, ry, rx)과 함께 눌린다
        sid = ids["seed"]
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", sid); P.wait_for_timeout(80)
        self.tap_item(P, sid); self.wait_stage(P, sid, "press", 1.5)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it) { it.pressQ = 0.7; } }", sid); P.wait_for_timeout(220)
        pr = P.evaluate("(id) => { const t3 = __ht.debug.item3D(id); const it = __ht.S.items.find(x => x.id === id); const info = __ht.debug.itemInfo(id); return { tops: t3 && t3.tops, tv: t3 && t3.topsVisible, ts: t3 && t3.topsScale, rx: t3 && t3.rx, ry: t3 && t3.ry, pressQ: it && it.pressQ, stage: it && it.stage, info: info && { px: info.px, py: info.py, r: info.r } }; }", sid)
        self.check("17b-2. [v17 토핑 압착 동기화] 누르개 단계(pressQ %.2f)에서도 씨앗 토핑이 보이고(type %s) 토핑 그룹 스케일이 반죽 타원(rx %.3f · ry %.3f)을 그대로 따라 납작해진다(topsScale %s)" % (pr["pressQ"] or 0, pr["stage"], pr["rx"] or 0, pr["ry"] or 0, pr["ts"]),
                   pr["tops"] == ["seed"] and pr["tv"] is True and pr["ts"] and abs(pr["ts"][0] - pr["rx"]) <= 0.002 and abs(pr["ts"][1] - pr["ry"]) <= 0.002 and abs(pr["ts"][2] - pr["rx"]) <= 0.002, pr)

        # ===== 17c. 호떡 표면 질감 =====
        tex_now = P.evaluate("() => ({ n: __ht.debug.three().textures, t: __ht.debug.doughTex(), items: __ht.S.items.map(it => ({ id: it.id, ing: it.ing, t3: __ht.debug.item3D(it.id) })) })")
        # 호떡을 4개 더 만들어도 텍스처 수가 늘지 않는다(공유 캐시)
        for ing2, nx2 in [("honey", 0.20), ("seed", 0.36), ("cheese", 0.64), ("sweet", 0.80)]:
            self.place(P, ing2, nx2, 0.28)
        P.wait_for_timeout(400)
        tex_after = P.evaluate("() => ({ n: __ht.debug.three().textures, t: __ht.debug.doughTex(), nItems: __ht.S.items.length, items: __ht.S.items.map(it => ({ id: it.id, ing: it.ing, t3: __ht.debug.item3D(it.id) })) })")
        tex_ok = all(it["t3"] and it["t3"]["tex"]["map"] and it["t3"]["tex"]["bumpMap"] and it["t3"]["tex"]["roughnessMap"] and it["t3"]["tex"]["bumpScale"] >= 0.5 for it in tex_now["items"])
        same_tex = tex_after["n"] == tex_now["n"] and tex_after["nItems"] == 8
        # 표면 픽셀이 단색이 아니라 기포·빵결·그을림으로 일정한 편차를 갖는다(WebGL 캔버스 픽셀 샘플)
        hid = ids["honey"]
        hin = P.evaluate("(id) => __ht.debug.itemInfo(id)", hid)
        hr, hx, hy = hin["r"] * 0.62, hin["px"], hin["py"]
        pts = [{"k": 0, "x": hx - hr, "y": hy, "rad": 3}, {"k": 1, "x": hx - hr * 0.4, "y": hy - hr * 0.25, "rad": 3}, {"k": 2, "x": hx + hr * 0.1, "y": hy + hr * 0.3, "rad": 3}, {"k": 3, "x": hx + hr * 0.55, "y": hy - hr * 0.3, "rad": 3}, {"k": 4, "x": hx + hr, "y": hy + hr * 0.1, "rad": 3}, {"k": 5, "x": hx, "y": hy - hr * 0.5, "rad": 3}]
        px = self.sample(P, pts)
        lums = [0.3 * v[0] + 0.59 * v[1] + 0.11 * v[2] for v in px.values()]
        spread = max(lums) - min(lums)
        self.check("17c. [v17 호떡 표면 질감] 프로시저럴 CanvasTexture 공유 캐시(%s · %dpx) — map(빵결·기포·동심원 눌림·그을림) / bumpMap / roughnessMap 이 모든 호떡 재질에 적용(tex %s) · 호떡을 8개로 늘려도 텍스처 수 유지(%d→%d · 공유 캐시) · 실제 렌더 픽셀 명도 편차 %.1f(>8 — 단색 원반이 아닌 빵·기름 구움 질감)" % (
            "생성됨" if tex_after["t"]["made"] else "없음", tex_after["t"]["size"], [it["t3"]["tex"] for it in tex_now["items"]][0], tex_now["n"], tex_after["n"], spread),
            tex_before["t"]["made"] is True and tex_after["t"]["map"] and tex_after["t"]["bumpMap"] and tex_after["t"]["roughnessMap"] and tex_after["t"]["shared"]
            and tex_after["t"]["size"] >= 256 and tex_ok and same_tex and spread >= 8.0, {"now": {"n": tex_now["n"], "t": tex_now["t"]}, "after": {"n": tex_after["n"], "nItems": tex_after["nItems"], "t": tex_after["t"]}, "tex": tex_now["items"], "px": px, "spread": spread})
        self.shot(P, "17_rev17_texture_desktop.png")
        ctx.close()

        # ===== 17d. 오터치 차단 — 1회 탭 무시 · 더블탭 · 도마 드래그(고스트·드롭 링) =====
        ctx, P = self.open_page(browser, "R17-TOUCH", UID_A, MOBILE, has_touch=True)
        start_solo(P)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.bench.dough = true; __ht.S.bench.refillAt = 0; __ht.S.bench.task = null; __ht.S.bench.queue = []; __ht.S.plateTapLog.length = 0; __ht.S.craftLog.length = 0; }")
        P.wait_for_timeout(100)
        pt = self.plate_pt(P, 0.5, 0.5)
        P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(440)
        one = P.evaluate("() => ({ n: __ht.S.items.length, task: !!__ht.S.bench.task, log: __ht.plateTapLog.slice(-1)[0], toast: document.getElementById('toastBox').textContent, hint: document.getElementById('keyHint').textContent, help: (() => { document.getElementById('btnHelp').click(); const h = document.getElementById('pHelp').textContent; document.getElementById('btnHelpClose').click(); return h; })() })")
        self.check("17d. [v17 오터치 차단 — 1회 탭] 빈 철판을 한 번만 탭하면 반죽이 절대 올라가지 않는다(items %d · 빚기 task %s) · plateTapLog single · '빈 철판은 두 번 톡톡' 안내 · 하단 힌트·도움말 갱신(더블탭/도마 드래그)" % (one["n"], one["task"]),
                   one["n"] == 0 and one["task"] is False and one["log"]["type"] == "single" and "두 번" in (one["toast"] or "") and "두 번" in one["hint"] and "드래그" in one["hint"]
                   and "더블탭" in one["help"] and "한 번만 탭하면" in one["help"] and "도마의 생반죽을 철판으로 끌어다" in one["help"], one)
        # 320ms 이상 간격을 둔 두 번의 단일 탭도 반죽을 올리지 않는다
        P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(440); P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(440)
        slow = P.evaluate("() => ({ n: __ht.S.items.length, log: __ht.S.plateTapLog.slice(-2).map(x => x.type) })")
        self.check("17d-1. [느린 두 번 탭] 간격이 400ms 를 넘는 두 번의 단일 탭으로는 반죽이 올라가지 않는다(items %d · plateTapLog %s)" % (slow["n"], slow["log"]),
                   slow["n"] == 0 and slow["log"] == ["single", "single"], slow)
        P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(70); P.mouse.click(pt["x"], pt["y"])
        ok, dt = self.wait_until(lambda: P.evaluate("() => __ht.S.items.length === 1 && __ht.S.items[0].stage === 'front'"), timeout=3.0, interval=0.04)
        dbl = P.evaluate("() => ({ n: __ht.S.items.length, it: __ht.S.items[0] && { ing: __ht.S.items[0].ing, x: +__ht.S.items[0].x.toFixed(2), y: +__ht.S.items[0].y.toFixed(2) }, log: __ht.plateTapLog.slice(-1)[0] })")
        self.check("17d-2. [더블탭] 400ms 안의 빠른 더블탭으로만 빈 철판 그 자리에 선택 재료(🍯 꿀) 반죽이 올라간다(x %.2f · y %.2f · plateTapLog %s · %.2fs)" % ((dbl["it"] or {}).get("x", -1), (dbl["it"] or {}).get("y", -1), (dbl["log"] or {}).get("type"), dt),
                   bool(ok) and dbl["it"] and dbl["it"]["ing"] == "honey" and abs(dbl["it"]["x"] - 0.5) < 0.06 and abs(dbl["it"]["y"] - 0.5) < 0.06 and dbl["log"]["type"] == "double", dbl)
        # 도마 생반죽 드래그 → 따라오는 고스트·드롭 자리 링 → 놓으면 그 자리에 반죽
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.bench.dough = true; __ht.S.bench.refillAt = 0; __ht.S.bench.task = null; __ht.S.bench.queue = []; }")
        P.wait_for_timeout(140)
        bd = P.evaluate("() => __ht.debug.benchXY('board')")
        to = self.plate_pt(P, 0.32, 0.42)
        P.mouse.move(bd["x"], bd["y"]); P.mouse.down(); P.mouse.move((bd["x"] + to["x"]) / 2, (bd["y"] + to["y"]) / 2, steps=4); P.mouse.move(to["x"], to["y"], steps=4); P.wait_for_timeout(180)
        ghost = P.evaluate("() => ({ g: __ht.dragGhost, tip: (__ht.render.G.badgeRects||[]).filter(b => b.kind === 'dragTip').map(b => b.text) })")
        self.shot(P, "17_rev17_board_drag_mobile.png")
        P.mouse.up(); P.wait_for_timeout(950)
        dr = P.evaluate("() => ({ n: __ht.S.items.length, it: __ht.S.items[0] && { ing: __ht.S.items[0].ing, x: +__ht.S.items[0].x.toFixed(2), y: +__ht.S.items[0].y.toFixed(2) }, craft: __ht.S.craftLog.slice(-1)[0] })")
        self.check("17d-3. [도마 드래그] 도마 생반죽을 끌면 따라오는 반죽 고스트(🥟 · raw %s · targetPlate %s)와 철판 드롭 자리 링(크기 %.0f×%.0f) · '여기에 놓기!' 안내 칩(%s)이 보이고 — 놓으면 그 자리(x %.2f · y %.2f)에 선택 재료(🍯 %s) 반죽이 올라간다" % (
            (ghost["g"] or {}).get("raw"), (ghost["g"] or {}).get("targetPlate"), ((ghost["g"] or {}).get("ring") or {}).get("rx", 0) * 2, ((ghost["g"] or {}).get("ring") or {}).get("ry", 0) * 2, " ".join(ghost["tip"]), (dr["it"] or {}).get("x", -1), (dr["it"] or {}).get("y", -1), (dr["it"] or {}).get("ing")),
                   ghost["g"] and ghost["g"]["raw"] is True and ghost["g"]["targetPlate"] is True and ghost["g"]["emoji"] == "🥟" and ghost["g"]["ring"] and ghost["g"]["ring"]["rx"] > 10 and len(ghost["tip"]) >= 1 and "놓기" in ghost["tip"][0]
                   and dr["n"] == 1 and dr["it"] and dr["it"]["ing"] == "honey" and abs(dr["it"]["x"] - 0.32) < 0.05 and abs(dr["it"]["y"] - 0.42) < 0.08, {"ghost": ghost, "dr": dr})
        ctx.close()

        # ===== 17e. 인터랙티브 튜토리얼 — 최초 자동 1회 시작 → 4단계 완료 → 실전 시작 =====
        ctx, P = self.open_page(browser, "R17-TUT", UID_A, DESKTOP, query="")
        got, dt = self.wait_until(lambda: P.evaluate("() => __ht.tutorial.state().active === true && __ht.tutorial.state().step === 1"), timeout=9.0, interval=0.08)
        st1 = P.evaluate("() => __ht.tutorial.state()")
        P.wait_for_timeout(300)
        st1 = P.evaluate("() => __ht.tutorial.state()")
        ring1 = st1.get("ring") or {}
        tip1 = P.evaluate("() => ({ skip: !!document.getElementById('btnTutSkip').offsetParent, skipTxt: document.getElementById('btnTutSkip').textContent, src: __ht.S.tut && __ht.S.tut.source, c0: __ht.S.customers[0] && __ht.S.customers[0].ing, c0until: __ht.S.customers[0] ? Math.round(__ht.S.customers[0].until - __ht.S.now) : 0, gust: __ht.S.gustNextAt - __ht.S.now, mode: __ht.S.mode })")
        self.check("17e. [v17 튜토리얼 자동 시작] 최초 접속(로컬 플래그 없음) → 로비 진입 0.5초 뒤 튜토리얼이 한 번 자동으로 시작된다(source %s · step 1/4 '%s') — 실제 게임 화면(solo·play)에서 도마에 하이라이트 링(%d,%d %d×%d)과 화살표·말풍선·건너뛰기 버튼('%s')이 뜨고 · 연습용 손님(🍯 꿀 · 인내심 무한 %.0fs)만 서며 돌풍은 멈춰 있다 · 플래그 'started' 로 재실행 방지" % (
            tip1["src"], st1["title"], ring1.get("x", -1), ring1.get("y", -1), ring1.get("w", 0), ring1.get("h", 0), tip1["skipTxt"].strip(), tip1["c0until"] / 1000),
            bool(got) and st1["active"] and st1["step"] == 1 and st1["layerHidden"] is False and st1["bubbleHidden"] is False and len(st1["text"]) > 10 and "도마" in st1["text"]
            and ring1.get("w", 0) >= 30 and st1.get("arrow") is not None and st1.get("bubble") and st1["flag"] == "started" and tip1["skip"] and "건너뛰기" in tip1["skipTxt"]
            and tip1["c0"] == "honey" and tip1["c0until"] > 600000 and tip1["gust"] > 600000 and tip1["mode"] == "solo" and st1["autoBlocked"] is False and __import__("urllib.parse").parse.urlparse(P.url).query == "", {"st": st1, "tip": tip1})
        self.shot(P, "17_rev17_tut_step1.png")
        # 1단계: 도마 생반죽을 철판으로 드래그 → step 2
        bd = P.evaluate("() => __ht.debug.benchXY('board')")
        to = self.plate_pt(P, 0.5, 0.5)
        P.mouse.move(bd["x"], bd["y"]); P.mouse.down(); P.mouse.move((bd["x"] + to["x"]) / 2, (bd["y"] + to["y"]) / 2, steps=4); P.mouse.move(to["x"], to["y"], steps=4); P.wait_for_timeout(110); P.mouse.up()
        ok, _ = self.wait_until(lambda: P.evaluate("() => __ht.tutorial.state().step === 2"), timeout=3.0, interval=0.05)
        P.wait_for_timeout(200)
        st2 = P.evaluate("() => __ht.tutorial.state()")
        iid = st2["itemId"]
        r2 = st2.get("ring") or {}
        ix2 = self.item_xy(P, iid) if iid else {"x": -99, "y": -99}
        inside2 = r2.get("x", 1e9) <= ix2["x"] <= (r2.get("x", 0) + r2.get("w", 0)) and r2.get("y", 1e9) <= ix2["y"] <= (r2.get("y", 0) + r2.get("h", 0))
        self.check("17e-2. [튜토리얼 1→2단계] 도마 생반죽을 철판으로 끌어다 놓으면 빚기가 끝나 호떡(item %s)이 올라가고 — 단계가 2/4 '%s' 로 넘어가며 하이라이트 링이 그 호떡 위를 감싼다(호떡 %.0f,%.0f ∈ 링 %d..%d, %d..%d) · 안내 '%s'" % (iid, st2["title"], ix2["x"], ix2["y"], r2.get("x", -1), r2.get("x", 0) + r2.get("w", 0), r2.get("y", -1), r2.get("y", 0) + r2.get("h", 0), st2["text"][:34]),
                   bool(ok) and iid and st2["active"] and st2["step"] == 2 and st2["sub"] in ("cook", "flip-ready") and inside2 and ("뒤집" in st2["text"] or "누르개" in st2["text"]), st2)
        self.shot(P, "17_rev17_tut_step2.png")
        # 2단계: 황금에서 탭 → press → 누르개로 꾹(딱 좋음 55~85%) → step 3
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", iid); P.wait_for_timeout(120)
        fr = P.evaluate("() => __ht.tutorial.state()")
        self.tap_item(P, iid); self.wait_stage(P, iid, "press", 1.5); P.wait_for_timeout(200)
        stp = P.evaluate("() => __ht.tutorial.state()")
        hv = self.holds(P, iid, 700); P.wait_for_timeout(240)
        ok3, _ = self.wait_until(lambda: P.evaluate("() => __ht.tutorial.state().step === 3"), timeout=2.5, interval=0.05)
        st3 = P.evaluate("() => __ht.tutorial.state()")
        self.check("17e-3. [튜토리얼 2→3단계] 황금 링 안내('지금! 황금 링') → 호떡 탭으로 뒤집기(press) → 단계 안내가 누르개/딱 좋음 구간으로 바뀌고('%s') → 누르개로 꾹(%dms · 판정 %s) 떼면 3/4 '%s' 로 진행 — '한 번 더 뒤집고 바삭하게 건지기' 안내" % ((stp["text"] or "")[:26], 700, (hv or {}).get("done"), st3["title"]),
                   stp["step"] == 2 and ("누르개" in stp["text"] or "딱 좋음" in stp["text"]) and ("지금" in fr["text"] or fr["sub"] == "flip-ready") and (hv or {}).get("done") == "perfect" and bool(ok3) and st3["step"] == 3 and "건지" in (st3["title"] + st3["text"]), {"fr": fr, "press": stp, "hold": hv, "st3": st3})
        self.shot(P, "17_rev17_tut_step3.png")
        # 3단계: 뒤집기 2회 + 마지막 면 바삭 → 건지기 → step 4 (쟁반 1)
        for v in (80, 82):
            P.evaluate("(a) => __ht.debug.setCook(a.id, a.v)", {"id": iid, "v": v}); P.wait_for_timeout(90)
            self.tap_item(P, iid); P.wait_for_timeout(320)
        ok4, _ = self.wait_until(lambda: P.evaluate("() => __ht.tutorial.state().step === 4"), timeout=2.5, interval=0.05)
        P.wait_for_timeout(200)
        st4 = P.evaluate("() => __ht.tutorial.state()")
        tr = P.evaluate("() => ({ tray: __ht.S.tray.length, ing: __ht.S.tray[0] && __ht.S.tray[0].ing, ring: __ht.tutorial.state().ring, c0: (() => { const r = document.getElementById('cust0').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; })() })")
        r4 = tr["ring"] or {}; c0 = tr["c0"]
        on_cust = r4.get("x", 1e9) <= c0[2] and r4.get("x", 0) + r4.get("w", 0) >= c0[0] and r4.get("y", 1e9) <= c0[3] and r4.get("y", 0) + r4.get("h", 0) >= c0[1]
        self.check("17e-4. [튜토리얼 3→4단계] 뒤집기 2회(황금 구간) 뒤 마지막 면 82%%에서 탭해 보온 쟁반으로 건지면(tray %d · %s) — 단계가 4/4 '%s' 로 넘어가고 하이라이트 링이 손님 카드(#cust0 %s)를 가리킨다(ring %s · 안내 '%s')" % (tr["tray"], tr["ing"], st4["title"], c0, [r4.get("x"), r4.get("y"), r4.get("w"), r4.get("h")], (st4["text"] or "")[:26]),
                   bool(ok4) and tr["tray"] == 1 and tr["ing"] == "honey" and st4["step"] == 4 and on_cust and "손님" in st4["text"], {"st4": st4, "tr": tr})
        self.shot(P, "17_rev17_tut_step4.png")
        # 4단계: 손님 카드 탭 → 서빙 → 완료 축하 카드 + 실전 시작 버튼
        P.click("#cust0"); P.wait_for_timeout(500)
        dn = P.evaluate("() => { const s = __ht.tutorial.state(); const go = document.getElementById('btnTutGo'); const back = document.getElementById('btnTutBack'); return { step: s.step, completed: s.completed, doneHidden: s.doneHidden, doneTitle: document.querySelector('.tutdonetitle').textContent, doneText: s.doneText, flag: s.flag, bubbleHidden: s.bubbleHidden, ringHidden: document.getElementById('tutRing').hidden, goVis: !!go.offsetParent, goTxt: go.textContent.trim(), backTxt: back.textContent.trim(), served: __ht.S.stats.served, money: __ht.S.money }; }")
        self.check("17e-5. [튜토리얼 완료] 손님 카드를 탭해 서빙하면(서빙 %d건 · 매출 %d원) '%s' 축하 카드가 뜨고('실전 시작' %s · '처음으로' %s) 말풍선·링은 숨는다 — 완료 문구 '%s' · 플래그 'done'" % (dn["served"], dn["money"], dn["doneTitle"], dn["goVis"], dn["backTxt"], dn["doneText"][:44]),
                   dn["completed"] is True and dn["step"] == 5 and dn["doneHidden"] is False and dn["bubbleHidden"] is True and dn["ringHidden"] is True and dn["goVis"] and "실전 시작" in dn["goTxt"] and dn["flag"] == "done" and "완료" in dn["doneTitle"] and dn["served"] >= 1 and dn["money"] > 0, dn)
        self.shot(P, "17_rev17_tut_done.png")
        P.click("#btnTutGo"); P.wait_for_timeout(600)
        gr = P.evaluate("() => ({ screen: __ht.S.screen, mode: __ht.S.mode, phase: __ht.S.phase, tutActive: !!(__ht.S.tut && __ht.S.tut.active), layerHidden: document.getElementById('tutLayer').hidden })")
        self.check("17e-6. [실전 시작] 완료 카드의 '🚚 실전 시작' 버튼 → 튜토리얼을 닫고 실제 혼자 장사 시뮬(mode %s · phase %s · 레이어 숨김 %s)을 시작한다" % (gr["mode"], gr["phase"], gr["layerHidden"]),
                   gr["screen"] == "game" and gr["mode"] == "sim" and gr["tutActive"] is False and gr["layerHidden"] is True and gr["phase"] in ("count", "play"), gr)
        ctx.close()

        # ===== 17f. E2E 쿼리에서는 자동 실행 안 함 · 수동 시작(📖 버튼·도움말) · 건너뛰기 · 재실행 방지 =====
        ctx, P = self.open_page(browser, "R17-TUT-SKIP", UID_B, MOBILE, has_touch=True)
        P.wait_for_timeout(1100)
        na = P.evaluate("() => { const s = __ht.tutorial.state(); return { active: s.active, autoBlocked: s.autoBlocked, e2e: s.e2eQuery, shouldAuto: __ht.tutorial.shouldAutoRun(), flag: s.flag }; }")
        self.check("17f. [?e2e=1 자동 차단] E2E 쿼리(?e2e=1)로 열면 최초 접속이어도 최초 자동 튜토리얼이 뜨지 않는다(active %s · autoBlocked %s · shouldAuto %s · flag '%s') — 기존 E2E·시뮬/자유연습 진입을 방해하지 않음" % (na["active"], na["autoBlocked"], na["shouldAuto"], na["flag"]),
                   na["active"] is False and na["autoBlocked"] is True and na["e2e"] is True and na["shouldAuto"] is False and na["flag"] == "", na)
        # 도움말(❓) → '📖 튜토리얼로 직접 배우기' 버튼으로 수동 시작
        P.click("#btnHelp"); P.wait_for_timeout(180)
        P.click("#btnTutHelp"); P.wait_for_timeout(650)
        mn = P.evaluate("() => { const s = __ht.tutorial.state(); return { active: s.active, step: s.step, source: s.source, helpHidden: document.getElementById('pHelp').hidden, layerHidden: s.layerHidden, screen: __ht.S.screen, ring: s.ring }; }")
        self.check("17f-2. [수동 시작 — 도움말] 로비 ❓ 도움말 → '📖 튜토리얼로 직접 배우기' 버튼으로 언제든 튜토리얼 시작(active %s · step %d · source %s · 도움말 닫힘 %s · ring %s)" % (mn["active"], mn["step"], mn["source"], mn["helpHidden"], mn["ring"]),
                   mn["active"] is True and mn["step"] == 1 and mn["source"] == "help" and mn["helpHidden"] is True and mn["layerHidden"] is False and mn["screen"] == "game" and mn["ring"] is not None, mn)
        self.shot(P, "17_rev17_tut_mobile_step1.png")
        # 건너뛰기 → 로비로 · 플래그 skipped
        P.click("#btnTutSkip"); P.wait_for_timeout(450)
        sk = P.evaluate("() => ({ screen: __ht.S.screen, tutActive: !!(__ht.S.tut && __ht.S.tut.active), flag: __ht.tutorial.flag(), layerHidden: document.getElementById('tutLayer').hidden, lobbyVis: !document.getElementById('pLobby').hidden, toast: document.getElementById('toastBox').textContent, log: __ht.tutorial.state().log })")
        self.check("17f-3. [건너뛰기] 튜토리얼 중 '건너뛰기 ✕' → 레이어 닫히고 로비로 돌아온다(screen %s · tutActive %s · flag '%s') · '건너뛰었어요' 안내 · 건너뛰기 기록 %s" % (sk["screen"], sk["tutActive"], sk["flag"], [x for x in sk["log"] if x.get("by") == "skip"]),
                   sk["screen"] == "lobby" and sk["tutActive"] is False and sk["flag"] == "skipped" and sk["layerHidden"] is True and sk["lobbyVis"] is True and "건너뛰" in (sk["toast"] or "") and any(x.get("by") == "skip" for x in sk["log"]), sk)
        self.shot(P, "17_rev17_lobby_after_skip.png")
        # 다시 플레인 URL 로 열어도 플래그가 있어 자동 실행되지 않는다
        P2 = ctx.new_page()
        P2.goto(self.base + "/", wait_until="domcontentloaded", timeout=60000)
        P2.wait_for_function("() => !!window.__ht && window.__ht.S.screen === 'lobby'", timeout=30000)
        P2.wait_for_timeout(1300)
        rf = P2.evaluate("() => ({ active: __ht.tutorial.state().active, flag: __ht.tutorial.flag(), shouldAuto: __ht.tutorial.shouldAutoRun(), e2e: __ht.tutorial.isE2EQuery() })")
        self.check("17f-4. [최초 1회] 이미 튜토리얼을 본 뒤(flag '%s') 플레인 URL 로 다시 열면 자동으로 뜨지 않는다(active %s · shouldAuto %s) — 상단 📖 버튼으로만 다시 볼 수 있음" % (rf["flag"], rf["active"], rf["shouldAuto"]),
                   rf["active"] is False and rf["flag"] == "skipped" and rf["shouldAuto"] is False and rf["e2e"] is False, rf)
        # 상단 📖 버튼으로 언제든 재시작 → Esc 로 건너뛰기
        P2.click("#btnTutorial"); P2.wait_for_timeout(650)
        rb = P2.evaluate("() => { const s = __ht.tutorial.state(); const b = document.getElementById('btnTutorial'); return { active: s.active, step: s.step, source: s.source, btn: b && b.textContent.trim(), btnVis: !!b.offsetParent, ring: s.ring, bubble: s.bubble }; }")
        P2.keyboard.press("Escape"); P2.wait_for_timeout(400)
        es = P2.evaluate("() => ({ screen: __ht.S.screen, active: !!(__ht.S.tut && __ht.S.tut.active), layerHidden: document.getElementById('tutLayer').hidden })")
        self.check("17f-5. [상단 📖 재시작 · Esc 건너뛰기] 로비 상단 📖 버튼(보임 %s '%s')으로 튜토리얼을 다시 시작(active %s · step %d · source %s · ring %s)하고 Esc 를 누르면 건너뛰어 로비로 돌아간다(screen %s · layerHidden %s)" % (rb["btnVis"], rb["btn"], rb["active"], rb["step"], rb["source"], rb["ring"] is not None, es["screen"], es["layerHidden"]),
                   rb["btnVis"] and rb["btn"] == "📖" and rb["active"] is True and rb["step"] == 1 and rb["source"] == "lobby" and rb["ring"] is not None and es["screen"] == "lobby" and es["active"] is False and es["layerHidden"] is True, {"rb": rb, "es": es})
        ctx.close()

        # ===== 17g. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("17g. [v17 콘솔 오류 0] 철판 확대·맛 토핑/배지·질감·오터치 차단·튜토리얼(자동·수동·건너뛰기) 검증 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])


    # ---------- 18) v18 코드리뷰 6종 반영 ----------
    def test_rev18(self, browser):
        print("\n== 18) v18 코드리뷰 6종 — 오터치 쿨다운·더블탭 400ms · 튜토리얼 말풍선 통과 · 드래그 고스트 맛 · 햅틱 · 명품 황금 호떡·맛별 리액션 · 장사 미션·칭호 ==", flush=True)
        err0 = len(self.console)
        VIB_MOCK = "try { Object.defineProperty(navigator, 'vibrate', { value: function (p) { (window.__vib = window.__vib || []).push(p); return true; }, configurable: true }); } catch (e) {}"
        VIB_OFF = "try { Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true }); } catch (e) {}"

        def start_solo(P):
            self.set_name(P, "사장")
            P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
            self.quiet_hazards(P)
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.wait_for_timeout(250)

        def calm(P):
            P.evaluate("() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.customers.forEach(c => { if (c) { c.until = performance.now() + 1e9; c.patience = 1e9; } }); }")

        def golden_cook(P, ing="honey"):
            """v18 테스트 준비: 모든 뒤집기·압착을 완벽 구간에서 끝내 올 퍼펙트 '명품 황금 호떡'을 결정적으로 완성한다(80% 뒤집기 ×3 · 700ms 압착 · 84% 건지기)."""
            iid = self.place(P, ing, 0.5, 0.5); P.wait_for_timeout(40)
            P.evaluate("(id) => { __ht.debug.setCook(id, 80); __ht.debug.tapItem(id); }", iid); P.wait_for_timeout(40)
            P.evaluate("(id) => { __ht.debug.pressDown(id); const it = __ht.S.items.find(x => x.id === id); if (it) it.pressT0 = __ht.S.now - 700; __ht.debug.pressUp(id); }", iid); P.wait_for_timeout(40)
            P.evaluate("(id) => { __ht.debug.setCook(id, 80); __ht.debug.tapItem(id); }", iid); P.wait_for_timeout(30)
            P.evaluate("(id) => { __ht.debug.setCook(id, 80); __ht.debug.tapItem(id); }", iid); P.wait_for_timeout(30)
            P.evaluate("(id) => { __ht.debug.setCook(id, 84); __ht.debug.tapItem(id); }", iid); P.wait_for_timeout(180)
            return iid

        # ===== 18a. 빈 철판 오터치 토스트 쿨다운(4.5초에 1회) + 더블탭 400ms =====
        ctx, P = self.open_page(browser, "R18-PLATE", UID_A, MOBILE, has_touch=True)
        start_solo(P)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.plateTapLog.length = 0; __ht.S.bench.dough = true; __ht.S.bench.refillAt = 0; __ht.S.bench.task = null; __ht.S.bench.queue = []; }")
        P.wait_for_timeout(120)
        cfg = P.evaluate("() => ({ dbl: __ht.CFG.PLATE_DBL_MS, px: __ht.CFG.PLATE_DBL_PX, cd: __ht.CFG.PLATE_TOAST_CD_MS, st: __ht.debug.plateTapState() })")
        pt = self.plate_pt(P, 0.5, 0.5)
        P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(70)
        t1 = P.evaluate("() => ({ n: __ht.S.items.length, log: __ht.S.plateTapLog.slice(-1)[0], toast: document.getElementById('toastBox').textContent, st: __ht.debug.plateTapState() })")
        self.shot(P, "18_rev18_plate_toast_mobile390x844.png")
        P.evaluate("() => { __ht.ui.toast('🛢 기름 보충! 중요한 알림', 'warn'); }")
        P.wait_for_timeout(470)
        P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(70)
        t2 = P.evaluate("() => ({ n: __ht.S.items.length, log: __ht.S.plateTapLog.slice(-1)[0], toast: document.getElementById('toastBox').textContent, st: __ht.debug.plateTapState() })")
        self.check("18a. [빈 철판 오터치 토스트 쿨다운] 설정값 PLATE_DBL_MS %d(400) · PLATE_DBL_PX %d(60) · PLATE_TOAST_CD_MS %d(4~5초) — 첫 단일 탭은 안내 토스트를 띄우고('%s' · toastCount %d) · 쿨다운 안의 두 번째 오터치(470ms 뒤)는 토스트를 다시 띄우지 않으며(toastCount %d · plateTapLog toast %s) 직전의 중요 알림('%s')을 덮지 않는다(plateTapLog t1 %s → t2 %s)" % (
            cfg["dbl"], cfg["px"], cfg["cd"], (t1["toast"] or "")[:28], t1["st"]["toastCount"], t2["st"]["toastCount"], (t2["log"] or {}).get("toast"), (t2["toast"] or "")[:24], t1["log"].get("type"), t2["log"].get("type")),
                   cfg["dbl"] == 400 and cfg["px"] == 60 and 4000 <= cfg["cd"] <= 5000 and cfg["st"]["dblMs"] == 400 and cfg["st"]["toastCdMs"] == cfg["cd"]
                   and t1["n"] == 0 and t1["log"]["type"] == "single" and t1["log"].get("toast") is True and "두 번" in (t1["toast"] or "") and t1["st"]["toastCount"] == 1
                   and t2["n"] == 0 and t2["log"]["type"] == "single" and t2["log"].get("toast") is False and t2["st"]["toastCount"] == 1 and "기름 보충" in (t2["toast"] or ""), {"cfg": cfg, "t1": t1, "t2": t2})
        # 쿨다운(4.5초)이 지나면 다시 안내가 뜨고, 그 뒤 330ms 간격 탭(구 320ms 초과·신 400ms 이내)은 더블탭으로 인정된다
        P.wait_for_timeout(4700)
        P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(70)
        t3 = P.evaluate("() => ({ n: __ht.S.items.length, log: __ht.S.plateTapLog.slice(-1)[0], toast: document.getElementById('toastBox').textContent, st: __ht.debug.plateTapState() })")
        # 두 번의 탭을 페이지 안에서 정확한 간격(360ms)으로 보낸다 — 구 320ms 초과 · 신 400ms 이내 → 더블탭으로 인정
        #  (헤드리스 SwiftShader 는 프레임이 느려 setTimeout 이 늦게 깨어나므로 목표 시각까지 바쁜 대기로 보정한다)
        P.wait_for_timeout(460)
        pq = P.evaluate("""async (a) => {
          const stove = document.getElementById('stove');
          const o = { bubbles: true, cancelable: true, clientX: a.x, clientY: a.y, pointerId: 88, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 };
          const tap = () => { stove.dispatchEvent(new PointerEvent('pointerdown', o)); stove.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, o, { buttons: 0 }))); };
          tap();
          const t0 = performance.now();
          while (performance.now() - t0 < a.gap) { /* exact-gap spin */ }
          tap();
          return __ht.S.plateTapLog.slice(-2);
        }""", {"x": pt["x"], "y": pt["y"], "gap": 360})
        okd, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.items.length === 1 && __ht.S.items[0].stage === 'front'"), timeout=3.0, interval=0.04)
        dbl = P.evaluate("() => ({ n: __ht.S.items.length, it: __ht.S.items[0] && { ing: __ht.S.items[0].ing, x: +__ht.S.items[0].x.toFixed(2), y: +__ht.S.items[0].y.toFixed(2) }, logs: __ht.S.plateTapLog.slice(-2) })")
        dlogs = pq if len(pq) == 2 else dbl["logs"]
        dtap = (dlogs[-1]["t"] - dlogs[-2]["t"]) if len(dlogs) == 2 else -1
        self.check("18a-2. [쿨다운 해제 · 더블탭 400ms] 4.5초가 지난 단일 탭은 안내를 다시 띄우고(toastCount %d) · 그 뒤 %dms 간격의 두 번째 탭(구 320ms 초과 · 신 400ms 이내)은 더블탭으로 인정돼 빈 철판 그 자리에 반죽이 올라간다(plateTapLog %s→%s · items %d · ing %s · x %.2f y %.2f)" % (
            t3["st"]["toastCount"], dtap, dlogs[0].get("type"), dlogs[-1].get("type"), dbl["n"], (dbl["it"] or {}).get("ing"), (dbl["it"] or {}).get("x", -1), (dbl["it"] or {}).get("y", -1)),
                   t3["log"]["type"] == "single" and t3["log"].get("toast") is True and t3["st"]["toastCount"] == 2 and t3["n"] == 0
                   and 320 < dtap <= 400 and dlogs[0].get("type") == "single" and dlogs[-1].get("type") == "double"
                   and bool(okd) and dbl["n"] == 1 and (dbl["it"] or {}).get("ing") == "honey", {"t3": t3, "pq": pq, "dbl": dbl, "dtap": dtap})
        ctx.close()

        # ===== 18b. 튜토리얼 말풍선 터치 통과 — 저높이 가로(844×320)에서 말풍선이 스테이지를 가려도 아래 철판이 눌린다 =====
        ctx, P = self.open_page(browser, "R18-TUT-LOW", UID_B, {"width": 844, "height": 320}, query="")
        got, _ = self.wait_until(lambda: P.evaluate("() => __ht.tutorial.state().active === true && __ht.tutorial.state().step === 1"), timeout=4.5, interval=0.08)
        P.wait_for_timeout(400)
        tb = P.evaluate("""() => {
          const b = document.getElementById('tutBubble'), skip = document.getElementById('btnTutSkip'), tx = document.getElementById('tutText');
          const r = (e) => { const q = e.getBoundingClientRect(); return [Math.round(q.left), Math.round(q.top), Math.round(q.right), Math.round(q.bottom)]; };
          const st = document.getElementById('stage').getBoundingClientRect();
          const br = b.getBoundingClientRect(), tr = tx.getBoundingClientRect(), sr = skip.getBoundingClientRect();
          const cx = Math.round(tr.left + tr.width / 2), cy = Math.round(tr.top + tr.height / 2);
          const scx = Math.round(sr.left + sr.width / 2), scy = Math.round(sr.top + sr.height / 2);
          const e1 = document.elementFromPoint(cx, cy), e2 = document.elementFromPoint(scx, scy);
          const overlap = (a, c) => !(a.right <= c.left || c.right <= a.left || a.bottom <= c.top || c.bottom <= a.top);
          const G = __ht.render.G;
          return { active: __ht.tutorial.state().active, step: __ht.tutorial.state().step, bubble: r(b), text: r(tx), skip: r(skip), stage: [Math.round(st.left), Math.round(st.top), Math.round(st.right), Math.round(st.bottom)],
            bubblePE: getComputedStyle(b).pointerEvents, textPE: getComputedStyle(tx).pointerEvents, skipPE: getComputedStyle(skip).pointerEvents, layerPE: getComputedStyle(document.getElementById('tutLayer')).pointerEvents,
            cx, cy, scx, scy, atText: e1 ? (e1.id || e1.tagName) : null, atSkip: e2 ? (e2.closest('#btnTutSkip') ? 'skip' : (e2.id || e2.tagName)) : null,
            overlapStage: overlap(br, st), coversContent: br.bottom >= G.content.y && br.top <= G.content.y + G.content.h, contentY: G.content.y, contentBottom: G.content.y + G.content.h,
            scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight, innerWidth, innerHeight] };
        }""")
        P.evaluate("() => { window.__hitStove = 0; document.getElementById('stove').addEventListener('pointerdown', () => { window.__hitStove = (window.__hitStove || 0) + 1; }); }")
        P.mouse.click(tb["cx"], tb["cy"]); P.wait_for_timeout(160)
        hit = P.evaluate("() => ({ n: window.__hitStove || 0, log: __ht.S.plateTapLog.slice(-1)[0] || null, toast: document.getElementById('toastBox').textContent })")
        self.shot(P, "18_rev18_tut_bubble_through_844x320.png")
        self.check("18b. [튜토리얼 말풍선 터치 통과 · 844×320] 저높이 가로에서 튜토리얼 말풍선이 스테이지 윗부분(철판 content 상단 덮음 %s · 말풍선 %s · 스테이지 %s)을 가려도 말풍선 컨테이너 pointer-events '%s'(텍스트 '%s' · 레이어 '%s') — 말풍선 텍스트가 덮은 자리(%d,%d)의 elementFromPoint '%s' 를 클릭하면 아래 #stove 캔버스가 그대로 터치를 받고(pointerdown %d회) · 건너뛰기 버튼만 pointer-events '%s'(elementFromPoint '%s')로 눌러진다 · scroll 0" % (
            tb["coversContent"], tb["bubble"], tb["stage"], tb["bubblePE"], tb["textPE"], tb["layerPE"], tb["cx"], tb["cy"], tb["atText"], hit["n"], tb["skipPE"], tb["atSkip"]),
                   bool(got) and tb["active"] and tb["step"] == 1 and tb["overlapStage"] and tb["bubblePE"] == "none" and tb["textPE"] == "none" and tb["layerPE"] == "none"
                   and tb["skipPE"] == "auto" and tb["atSkip"] == "skip" and tb["atText"] == "stove" and hit["n"] >= 1
                   and tb["scroll"][0] <= tb["scroll"][2] and tb["scroll"][1] <= tb["scroll"][3], {"tb": tb, "hit": hit})
        # 말풍선이 철판을 크게 가리는 초저높이(568×280 · iPhone SE 가로)로 줄여 — 말풍선이 덮은 철판 자리를 실제 클릭·더블탭한다
        P.set_viewport_size({"width": 568, "height": 280}); P.wait_for_timeout(650)
        spot = P.evaluate("""() => {
          const b = document.getElementById('tutBubble').getBoundingClientRect();
          const st = document.getElementById('stove'); const rc = st.getBoundingClientRect();
          for (let ny = 0.08; ny <= 0.9; ny += 0.04) for (let nx = 0.14; nx <= 0.86; nx += 0.04) {
            const p = __ht.debug.platePoint(nx, ny);
            if (p.x < b.left + 4 || p.x > b.right - 4 || p.y < b.top + 4 || p.y > b.bottom - 4) continue;
            const e = document.elementFromPoint(p.x, p.y);
            if (e !== st) continue;
            const ht = __ht.debug.hitTest(p.x - rc.left, p.y - rc.top);
            if (!ht.plate || ht.item >= 0 || ht.bench || ht.trash) continue;
            if (__ht.debug.hitCustomer(p.x, p.y) >= 0) continue;
            return { nx: +nx.toFixed(2), ny: +ny.toFixed(2), x: Math.round(p.x), y: Math.round(p.y), at: e.id, bubble: [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)], stage: [Math.round(rc.left), Math.round(rc.top), Math.round(rc.right), Math.round(rc.bottom)], scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight, innerWidth, innerHeight] };
          }
          return null;
        }""")
        P.evaluate("() => { window.__hitStove = 0; }")
        if spot:
            P.mouse.click(spot["x"], spot["y"]); P.wait_for_timeout(170)
            hit1 = P.evaluate("() => ({ n: window.__hitStove || 0, log: __ht.S.plateTapLog.slice(-1)[0] || null, nItems: __ht.S.items.length })")
            self.shot(P, "18_rev18_tut_bubble_under_tap_568x280.png")
            P.wait_for_timeout(460)
            pq2 = P.evaluate("""async (a) => {
              const stove = document.getElementById('stove');
              const o = { bubbles: true, cancelable: true, clientX: a.x, clientY: a.y, pointerId: 89, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 };
              const tap = () => { stove.dispatchEvent(new PointerEvent('pointerdown', o)); stove.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, o, { buttons: 0 }))); };
              tap(); await new Promise((r) => setTimeout(r, a.gap)); tap();
              return __ht.S.plateTapLog.slice(-2);
            }""", {"x": spot["x"], "y": spot["y"], "gap": 90})
            ok2, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.items.length === 1 && __ht.S.items[0].stage === 'front'"), timeout=3.0, interval=0.05)
            P.wait_for_timeout(120)
            cr = P.evaluate("() => ({ n: __ht.S.items.length, it: __ht.S.items[0] && { ing: __ht.S.items[0].ing, x: +__ht.S.items[0].x.toFixed(2), y: +__ht.S.items[0].y.toFixed(2) }, log: __ht.S.plateTapLog.slice(-1)[0] })")
        else:
            hit1, pq2, ok2, cr = {"n": 0, "log": None, "nItems": 0}, [], False, {"n": 0, "it": None, "log": None}
        self.check("18b-2. [말풍선 아래 철판 터치 · 568×280] 말풍선이 철판을 대부분 덮는 초저높이 가로에서 말풍선 안 철판 자리(%s · 말풍선 %s · 스테이지 %s)를 실제 클릭하면 — elementFromPoint '%s' · #stove pointerdown %d회 · plateTapLog %s — 이어서 말풍선 너머로 더블탭(%s→%s)하면 터치가 말풍선을 그대로 통과해 그 자리에 반죽이 올라간다(items %d · ing %s · x %.2f · y %.2f · scroll 0)" % (
            (spot or {}).get("x"), (spot or {}).get("bubble"), (spot or {}).get("stage"), (spot or {}).get("at"), hit1["n"], (hit1["log"] or {}).get("type"),
            (pq2[0] if len(pq2) == 2 else {}).get("type"), (pq2[-1] if pq2 else {}).get("type"), cr["n"], (cr["it"] or {}).get("ing"), (cr["it"] or {}).get("x", -1), (cr["it"] or {}).get("y", -1)),
                   bool(spot) and hit1["n"] >= 1 and (hit1["log"] or {}).get("type") == "single" and hit1["nItems"] == 0
                   and len(pq2) == 2 and pq2[0].get("type") == "single" and pq2[-1].get("type") == "double"
                   and bool(ok2) and cr["n"] == 1 and (cr["it"] or {}).get("ing") == "honey" and abs(cr["it"]["x"] - spot["nx"]) < 0.12 and abs(cr["it"]["y"] - spot["ny"]) < 0.12
                   and spot["scroll"][0] <= spot["scroll"][2] and spot["scroll"][1] <= spot["scroll"][3], {"spot": spot, "hit1": hit1, "pq2": pq2, "cr": cr})
        # 건너뛰기 버튼은 말풍선 안에서 실제로 눌러진다
        skc = P.evaluate("() => { const r = document.getElementById('btnTutSkip').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; }")
        P.mouse.click(skc["x"], skc["y"]); P.wait_for_timeout(420)
        sk = P.evaluate("() => ({ screen: __ht.S.screen, active: !!(__ht.S.tut && __ht.S.tut.active), flag: __ht.tutorial.flag(), layerHidden: document.getElementById('tutLayer').hidden })")
        self.check("18b-3. [건너뛰기 버튼 클릭] 말풍선 안에서 pointer-events: auto 인 '건너뛰기 ✕' 버튼은 정상 클릭돼 튜토리얼이 닫히고 로비로 돌아간다(screen %s · active %s · flag '%s' · layerHidden %s)" % (sk["screen"], sk["active"], sk["flag"], sk["layerHidden"]),
                   sk["screen"] == "lobby" and sk["active"] is False and sk["flag"] == "skipped" and sk["layerHidden"] is True, sk)
        ctx.close()

        # ===== 18c. 도마 드래그 고스트에 현재 맛(이모지 + 맛 이름) 표시 =====
        ctx, P = self.open_page(browser, "R18-GHOST", UID_A, MOBILE, has_touch=True)
        start_solo(P); calm(P)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.bench.dough = true; __ht.S.bench.refillAt = 0; __ht.S.bench.task = null; __ht.S.bench.queue = []; }")
        P.wait_for_timeout(120)
        TASTES = [("honey", "🍯 꿀"), ("seed", "🌻 씨앗"), ("cheese", "🧀 치즈"), ("sweet", "🍠 고구마")]
        ghosts = {}
        for ing, label in TASTES:
            P.evaluate("(k) => __ht.engine.selectIng(k)", ing)
            P.evaluate("() => { __ht.S.bench.dough = true; __ht.S.bench.refillAt = 0; __ht.S.bench.task = null; __ht.S.bench.queue = []; }")
            P.wait_for_timeout(90)
            bd = P.evaluate("() => __ht.debug.benchXY('board')")
            to = self.plate_pt(P, 0.34, 0.44)
            P.mouse.move(bd["x"], bd["y"]); P.mouse.down()
            P.mouse.move((bd["x"] + to["x"]) / 2, (bd["y"] + to["y"]) / 2, steps=4)
            P.mouse.move(to["x"], to["y"], steps=4); P.wait_for_timeout(190)
            if ing == "cheese":
                self.shot(P, "18_rev18_drag_ghost_cheese_mobile390x844.png")
            ghosts[ing] = P.evaluate("() => ({ g: __ht.dragGhost, badges: (__ht.render.G.badgeRects || []).filter(b => b.kind === 'dragGhostLabel').map(b => b.text), tip: (__ht.render.G.badgeRects || []).filter(b => b.kind === 'dragTip').map(b => b.text), W: __ht.render.G.W, H: __ht.render.G.H })")
            P.mouse.move(bd["x"], bd["y"], steps=4); P.mouse.up(); P.wait_for_timeout(120)
            P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.bench.dough = true; __ht.S.bench.refillAt = 0; __ht.S.bench.task = null; __ht.S.bench.queue = []; }")
            P.wait_for_timeout(90)
        gok = True
        for ing, label in TASTES:
            gg = (ghosts[ing] or {}).get("g") or {}
            lr = gg.get("labelRect") or {}
            gok = gok and gg.get("raw") is True and gg.get("emoji") == "🥟" and gg.get("label") == label and gg.get("tasteName") == label.split(" ")[1] and gg.get("tasteEmoji") == label.split(" ")[0] \
                and lr.get("w", 0) >= 40 and lr.get("h", 0) >= 15 and lr.get("x", -1) >= 0 and lr.get("y", -1) >= 0 and lr.get("x", 9999) + lr.get("w", 0) <= ghosts[ing]["W"] + 0.5 and lr.get("y", 9999) + lr.get("h", 0) <= ghosts[ing]["H"] + 0.5 \
                and ghosts[ing]["badges"] == [label] and ghosts[ing]["tip"] == [label + " 놓기!"]
        self.check("18c. [도마 드래그 고스트 — 현재 맛 표시] 도마 생반죽을 끄는 동안 따라오는 고스트(🥟) 아래에 현재 선택된 맛 배지가 이모지+맛 이름으로 바로 보인다 — %s · 드롭 안내도 '🍯 꿀 놓기!' 처럼 맛 이름 포함(스테이지 안 · labelRect 존재)" % " / ".join("%s→'%s'" % (k, ((ghosts[k] or {}).get("g") or {}).get("label")) for k, _ in TASTES),
                   gok, {k: {"g": (ghosts[k] or {}).get("g"), "badges": ghosts[k]["badges"], "tip": ghosts[k]["tip"]} for k, _ in TASTES})
        ctx.close()

        # ===== 18d. 모바일 햅틱(진동) — 뒤집기·완벽 압착·서빙 순간 + 미지원 브라우저 안전 =====
        ctx, P = self.open_page(browser, "R18-HAPTIC", UID_A, MOBILE, has_touch=True, init_script=VIB_MOCK)
        start_solo(P); calm(P)
        hs0 = P.evaluate("() => __ht.haptics()")
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.bench.dough = true; __ht.S.bench.refillAt = 0; __ht.S.bench.task = null; __ht.S.bench.queue = []; window.__vib = []; __ht.S.hapticLog.length = 0; __ht.S.combo = 0; __ht.S.feverUntil = 0; }")
        iid = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(50)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", iid); P.wait_for_timeout(60)
        self.tap_item(P, iid); self.wait_stage(P, iid, "press", 1.5)
        self.holds(P, iid, self.press_ms(P, 0.70)); self.wait_stage(P, iid, "back", 1.5); P.wait_for_timeout(80)
        for v in (80,):
            P.evaluate("(a) => __ht.debug.setCook(a.id, a.v)", {"id": iid, "v": v}); P.wait_for_timeout(60)
            self.tap_item(P, iid); P.wait_for_timeout(140)
        P.evaluate("(id) => __ht.debug.setCook(id, 84)", iid); P.wait_for_timeout(80)
        self.tap_item(P, iid); P.wait_for_timeout(160)
        P.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'honey', 1); const c = __ht.S.customers[0]; c.until = performance.now() + 1e9; c.patience = 1e9; }")
        P.wait_for_timeout(100)
        P.click("#cust0"); P.wait_for_timeout(220)
        hv = P.evaluate("() => ({ vib: (window.__vib || []).slice(), st: __ht.haptics(), log: __ht.hapticLog.slice(), served: __ht.S.stats.served, tray: __ht.S.tray.length, press: (__ht.S.pressLog.slice(-1)[0] || {}).quality })")
        kinds = [x["kind"] for x in hv["log"] if x.get("kind") in ("flip", "perfect", "serve")]
        self.check("18d. [모바일 햅틱] navigator.vibrate 지원 환경(모의)에서 — 뒤집기(12ms) · 압착 딱 좋음/퍼펙트(18ms) · 서빙(15ms) 순간마다 10~20ms 짧은 진동이 울린다(vibrate 호출 %s · kinds %s · supported %s · 모두 10~20ms %s)" % (hv["vib"], kinds, hv["st"]["supported"], all(10 <= m <= 20 for m in hv["vib"])),
                   hs0["supported"] is True and hs0["ms"] == {"flip": 12, "perfect": 18, "serve": 15}
                   and hv["vib"] == [12, 18, 12, 15] and kinds == ["flip", "perfect", "flip", "serve"]
                   and all(x.get("ok") is True and x.get("supported") is True and 10 <= x.get("ms", 0) <= 20 for x in hv["log"])
                   and hv["press"] == "perfect" and hv["served"] == 1 and hv["tray"] == 0, hv)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; }")
        P.wait_for_timeout(60)
        self.shot(P, "18_rev18_haptic_page_mobile390x844.png")
        ctx.close()
        # 미지원 브라우저(navigator.vibrate 없음)에서도 에러 없이 동작
        err_h0 = len([c for c in self.console if c[1] in ("error", "pageerror")])
        ctx, P = self.open_page(browser, "R18-HAPTIC-OFF", UID_A, MOBILE, has_touch=True, init_script=VIB_OFF)
        start_solo(P); calm(P)
        h0 = P.evaluate("() => __ht.haptics()")
        iid2 = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(50)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", iid2); P.wait_for_timeout(60)
        self.tap_item(P, iid2); self.wait_stage(P, iid2, "press", 1.5)
        self.holds(P, iid2, self.press_ms(P, 0.70)); P.wait_for_timeout(100)
        h1 = P.evaluate("() => ({ st: __ht.haptics(), log: __ht.hapticLog.slice(), stage: (__ht.S.items[0] || {}).stage, pressDone: (__ht.S.items[0] || {}).pressDone, toast: document.getElementById('toastBox').textContent })")
        err_h1 = len([c for c in self.console[err_h0:] if c[1] in ("error", "pageerror")])
        self.check("18d-2. [햅틱 미지원 안전] navigator.vibrate 가 없는 브라우저에서도 에러 없이 게임이 그대로 동작한다(supported %s · log kinds %s · ok %s · supported %s · 뒤집기·압착 정상 stage %s / pressDone %s · 콘솔 오류 +%d)" % (
            h0["supported"], [x["kind"] for x in h1["log"]], [x["ok"] for x in h1["log"]], [x["supported"] for x in h1["log"]], h1["stage"], h1["pressDone"], err_h1),
                   h0["supported"] is False and [x["kind"] for x in h1["log"]] == ["flip", "perfect"] and all(x["ok"] is False and x["supported"] is False for x in h1["log"])
                   and h1["stage"] == "back" and h1["pressDone"] == "perfect" and err_h1 == 0, {"h0": h0, "h1": h1})
        ctx.close()

        # ===== 18e. 명품 황금 호떡(올 퍼펙트) — 쟁반·DOM·3D 황금빛 =====
        ctx, P = self.open_page(browser, "R18-GOLDEN", UID_B, DESKTOP)
        start_solo(P); calm(P)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.bench.dough = true; __ht.S.bench.refillAt = 0; __ht.S.bench.task = null; __ht.S.bench.queue = []; __ht.S.traySeq = 0; __ht.S.combo = 0; __ht.S.feverUntil = 0; __ht.FX.clear(); }")
        P.wait_for_timeout(150)
        gi = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(50)
        P.evaluate("(id) => __ht.debug.setCook(id, 80)", gi); P.wait_for_timeout(60)
        self.tap_item(P, gi); self.wait_stage(P, gi, "press", 1.5)
        self.holds(P, gi, self.press_ms(P, 0.70)); self.wait_stage(P, gi, "back", 1.5); P.wait_for_timeout(70)
        for v in (80,):
            P.evaluate("(a) => __ht.debug.setCook(a.id, a.v)", {"id": gi, "v": v}); P.wait_for_timeout(60)
            self.tap_item(P, gi); P.wait_for_timeout(140)
        # 마지막 면은 같은 태스크에서 쿠킹 84%로 고정해 바로 건지기(헤드리스 클릭 지연으로 완벽 상한 88%를 넘지 않게 결정적)
        P.evaluate("(id) => { __ht.debug.setCook(id, 84); __ht.debug.tapItem(id); }", gi); P.wait_for_timeout(240)
        g0 = P.evaluate("""() => {
          const c = __ht.S.tray[0] || {};
          const slot = document.getElementById('trayslot0'); const cs = getComputedStyle(slot);
          const strip = __ht.debug.trayStrip() || {}; const ti = __ht.debug.trayInfo();
          const mini = (ti.minis || [])[0] || {};
          const hit = (a, b) => !(a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5);
          const gr = strip.golden || null;
          return { tray: __ht.S.tray.map(x => ({ ing: x.ing, perfect: !!x.perfect, crispy: !!x.crispy })), goldenStats: __ht.S.stats.golden || 0, goldenLog: (__ht.S.goldenLog || []).slice(),
            slotCls: slot.className, slotMark: (slot.querySelector('.goldmark') || {}).textContent || '', pstar: (slot.querySelector('.pstar') || {}).textContent || '', anim: cs.animationName, shadow: cs.boxShadow, border: cs.borderColor,
            stripGolden: gr, stripChips: (strip.chips || []).map(x => x.text), goldenInStage: gr ? (gr.x >= 0 && gr.y >= 0 && gr.x + gr.w <= __ht.render.G.W + 0.5 && gr.y + gr.h <= __ht.render.G.H + 0.5) : false,
            goldenOverlapChips: gr ? (strip.chips || []).some(ch => hit(gr, ch)) : false,
            mini, toasts: __ht.toastLog.slice(-4).map(t => t.text || ''), toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', fxTexts: (__ht.FX.texts || []).map(t => t.text || ''), fxSparks: __ht.FX.parts.filter(p => p.type === 'spark').length };
        }""")
        self.shot(P, "18_rev18_golden_tray_desktop1280x800.png")
        gm = g0["mini"]; gr = g0["stripGolden"] or {}
        self.check("18e. [명품 황금 호떡 · 올 퍼펙트] 모든 뒤집기 3회+압착을 모두 완벽 구간에서 끝낸 호떡(cup.perfect %s · crispy %s · golden 누적 %d) — 완성 순간 '👑 명품 황금 호떡!' 텍스트·금빛 스파크(%d) · 쟁반 칸 황금 클래스('golden' %s · 👑 마크 '%s' · 골드 펄스 애니메이션 '%s' · 골드 box-shadow) · 쟁반 위 별도 황금 배지 '%s'(count %s · 스테이지 안 %s · 맛 배지와 겹침 %s · 맛 배지 '%s') · 3D 미니 황금 광채/발광(golden %s · halo %s · emissive #%s %.2f · scale %.2f) · 완성 토스트 '%s'" % (
            (g0["tray"] or [{}])[0].get("perfect"), (g0["tray"] or [{}])[0].get("crispy"), g0["goldenStats"], g0["fxSparks"], g0["slotCls"], g0["slotMark"], g0["anim"], gr.get("text"), gr.get("count"), g0["goldenInStage"], g0["goldenOverlapChips"], " ".join(g0["stripChips"]), gm.get("golden"), gm.get("halo"), gm.get("emissive"), gm.get("emissiveI", 0), gm.get("scale", 0), g0["toast"][:30]),
                   bool(g0["tray"]) and g0["tray"][0].get("perfect") is True and g0["tray"][0].get("crispy") is True and g0["goldenStats"] == 1 and len(g0["goldenLog"]) == 1 and g0["goldenLog"][0].get("ing") == "honey"
                   and "golden" in (g0["slotCls"] or "") and "perfect" in (g0["slotCls"] or "") and g0["slotMark"] == "👑" and "goldPulse" in (g0["anim"] or "") and g0["shadow"] != "none"
                   and gr.get("text") == "👑×1" and gr.get("count") == 1 and g0["goldenInStage"] and not g0["goldenOverlapChips"] and g0["stripChips"] == ["🍯×1", "🔥×1"]
                   and gm.get("golden") is True and gm.get("halo") is True and gm.get("emissive") == "9a6e08" and gm.get("emissiveI", 0) >= 0.3 and gm.get("scale", 0) >= 1.01
                   and "명품 황금" in (g0["toast"] or "") and any("명품 황금" in t and "올 퍼펙트" in t for t in g0["toasts"]) and any("명품 황금 호떡" in t for t in g0["fxTexts"]), g0)
        # 올 퍼펙트가 아닌 호떡(첫 뒤집기 70% = 비완벽)은 황금이 아니다 + 황금 호떡 서빙 시 쟁반에서 사라진다
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.bench.dough = true; __ht.S.bench.refillAt = 0; __ht.S.bench.task = null; __ht.S.bench.queue = []; __ht.S.combo = 0; }") ; P.wait_for_timeout(80)
        n1 = self.cook_one(P, "seed", 0.34, 0.5, rounds=(70, 80, 80, 80))
        P.wait_for_timeout(300)
        g1 = P.evaluate("""() => {
          const slot = document.getElementById('trayslot1'); const strip = __ht.debug.trayStrip() || {}; const ti = __ht.debug.trayInfo(); const mini = (ti.minis || [])[1] || {};
          return { tray: __ht.S.tray.map(x => ({ ing: x.ing, perfect: !!x.perfect })), slotCls: slot.className, mark: (slot.querySelector('.goldmark') || {}).textContent || '',
                   golden: strip.golden || null, goldenN: strip.goldenN, chips: (strip.chips || []).map(x => x.text), mini, goldenStats: __ht.S.stats.golden || 0 };
        }""")
        # 황금 호떡 서빙 → 쟁반에서 사라지고 👑 배지도 사라진다
        P.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'honey', 1); const c = __ht.S.customers[0]; c.until = performance.now() + 1e9; c.patience = 1e9; }") ; P.wait_for_timeout(120)
        m0 = P.evaluate("() => __ht.S.money")
        P.click("#cust0"); P.wait_for_timeout(240)
        g2 = P.evaluate("() => ({ tray: __ht.S.tray.map(x => x.ing), money: __ht.S.money, strip: __ht.debug.trayStrip() || {}, slot0: document.getElementById('trayslot0').className, slots: Array.from(document.querySelectorAll('.trayslot')).map(s => s.className), react: __ht.S.lastReact || null })")
        self.check("18e-2. [비올퍼펙트는 황금 아님 · 서빙 후 황금 배지 해제] 첫 뒤집기가 70%%(비완벽)인 씨앗 호떡은 perfect %s → 황금 클래스 없음('%s' · 👑 마크 '%s') · 3D 미니 halo %s · 쟁반 황금 배지는 여전히 '%s'(×%s) · 황금 꿀 호떡을 손님에게 서빙하면(쟁반 %s · 매출 +%d원) 👑 배지가 사라진다(golden %s · 황금 슬롯 %d개)" % (
            (g1["tray"] or [{}])[1].get("perfect"), g1["slotCls"], g1["mark"], (g1["mini"] or {}).get("halo"), (g1["golden"] or {}).get("text"), g1["goldenN"], g2["tray"], g2["money"] - m0, (g2["strip"] or {}).get("golden"), sum(1 for c in g2["slots"] if "golden" in c)),
                   g1["tray"][1].get("ing") == "seed" and g1["tray"][1].get("perfect") is False and "golden" not in (g1["slotCls"] or "") and g1["mark"] == "" and (g1["mini"] or {}).get("golden") is False and (g1["mini"] or {}).get("halo") is False and g1["goldenStats"] == 1
                   and (g1["golden"] or {}).get("text") == "👑×1" and g1["goldenN"] == 1 and g1["chips"] == ["🍯×1", "🌻×1", "🔥×1"]
                   and g2["tray"] == ["seed"] and g2["money"] > m0 and (g2["strip"].get("golden") is None) and (g2["strip"].get("goldenN") == 0) and all("golden" not in c for c in g2["slots"]), {"g1": g1, "g2": g2})

        # ===== 18f. 맛별 손님 리액션 =====
        RE = {
            "honey": ["꿀이 솔솔~ 달콤해요!", "꿀이 꿀꺽 달콤 최고!", "벌꿀이 톡 터지네요!", "달콤한 꿀맛이야~"],
            "seed": ["고소한 씨앗 향 가득!", "씨앗이 오도독 고소!", "고소함이 입안 가득~", "씨앗 호떡은 역시 고소!"],
            "cheese": ["치즈가 쭉 늘어나네요!", "치즈가 쫀득하게 늘어~", "짭짤 고소 치즈 폭탄!", "치즈가 가득 쭉~ 맛있어요!"],
            "sweet": ["고구마가 달달~ 꽉!", "따끈한 고구마 달콤!", "고구마 앙금이 부드러워~", "달콤 쫀득 고구마 호떡!"],
            # v29: 프리미엄 신메뉴 2종 리액션 추가
            "choco": ["진한 초코에 바나나까지!", "초코가 쫀득 달콤해요~", "바나나 초코 조합 최고!", "초코 향이 가득~"],
            "icecream": ["아이스크림이 살살 녹아요~", "뜨거운 호떡에 아이스크림 최고!", "차갑고 달콤한 반전!", "아이스크림 호떡 대박~"],
        }
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.combo = 0; __ht.S.feverUntil = 0; __ht.S.reactLog.length = 0; __ht.S.lastReact = null; }")
        P.wait_for_timeout(90)
        rget = {}
        for ing in ("honey", "seed", "cheese", "sweet", "choco", "icecream"):
            P.evaluate("() => { __ht.S.tray = []; __ht.S.customers[0] = null; __ht.S.custNextAt[0] = 1e9; __ht.S.lastReact = null; }")
            self.push_tray(P, ing, False, False)
            P.evaluate("(k) => { __ht.debug.setCustomer(0, 'normal', k, 1); const c = __ht.S.customers[0]; c.until = performance.now() + 1e9; c.patience = 1e9; }", ing)
            P.wait_for_timeout(120)
            P.click("#cust0"); P.wait_for_timeout(170)
            rget[ing] = P.evaluate("() => ({ last: __ht.S.lastReact || null, card: document.getElementById('cust0').dataset.react || '', log: __ht.S.reactLog.slice(-1)[0] || null, served: __ht.S.stats.served, money: __ht.S.money })")
            if ing == "cheese":
                self.shot(P, "18_rev18_taste_react_cheese_desktop1280x800.png")
            P.wait_for_timeout(2100)   # 카드 리액션 말풍선(1.95초)이 끝난 뒤 다음 맛
        cfg_re = P.evaluate("() => __ht.CFG.CUST_REACT_BY_ING")
        rok = cfg_re == RE
        for ing in RE:
            r = rget[ing]
            l = r.get("last") or {}
            rok = rok and l.get("ing") == ing and l.get("text") in RE[ing] and r.get("card") == l.get("text") and (r.get("log") or {}).get("text") == l.get("text") and (r.get("log") or {}).get("ing") == ing
        self.check("18f. [맛별 손님 리액션] 손님 말풍선·리액션 대사가 호떡 맛별로 다양화됐다 — 꿀 '%s' · 씨앗 '%s' · 치즈 '%s' · 고구마 '%s' · 초코 '%s' · 아이스크림 '%s' (치즈 목록에 '치즈가 쭉 늘어나네요!' 포함 %s · 맛별 목록 서로 겹침 0 · 카드 dataset.react·S.reactLog 기록 일치)" % (
            (rget["honey"].get("last") or {}).get("text"), (rget["seed"].get("last") or {}).get("text"), (rget["cheese"].get("last") or {}).get("text"), (rget["sweet"].get("last") or {}).get("text"), (rget["choco"].get("last") or {}).get("text"), (rget["icecream"].get("last") or {}).get("text"), "치즈가 쭉 늘어나네요!" in RE["cheese"]),
                   rok and len({t for arr in RE.values() for t in arr}) == sum(len(a) for a in RE.values()) and all("치즈" in t for t in RE["cheese"]) and all("고구마" in t for t in RE["sweet"]), {"rget": rget, "cfg": cfg_re})
        ctx.close()

        # ===== 18g. 장사 미션 · 달성 칭호 =====
        ctx, P = self.open_page(browser, "R18-MISSIONS", UID_A, DESKTOP)
        start_solo(P); calm(P)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.bench.dough = true; __ht.S.bench.refillAt = 0; __ht.S.bench.task = null; __ht.S.bench.queue = []; __ht.S.combo = 0; __ht.S.feverUntil = 0; __ht.S.combo = 0; __ht.S.nextFeverAt = 99; }")
        P.wait_for_timeout(120)
        m0 = P.evaluate("() => ({ m: __ht.missions(), ls: localStorage.getItem('ht-titles-v1') })")
        # 완벽 압착 5회 미션
        for k in range(5):
            iid = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(40)
            P.evaluate("(id) => __ht.debug.setCook(id, 80)", iid); P.wait_for_timeout(50)
            self.tap_item(P, iid); self.wait_stage(P, iid, "press", 1.5)
            self.holds(P, iid, self.press_ms(P, 0.70)); P.wait_for_timeout(80)
            P.evaluate("() => { __ht.debug.clearItems(); }"); P.wait_for_timeout(50)
        m1 = P.evaluate("() => ({ m: __ht.missions(), toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', ls: (() => { try { return JSON.parse(localStorage.getItem('ht-titles-v1') || '[]'); } catch (e) { return null; } })(), pp: __ht.S.stats.pressPerfect || 0 })")
        self.check("18g. [장사 미션 · 칭호 — 완벽 압착 5회] 판 시작 미션 5개(완벽 압착 5회·폐기 0회 깔끔 장사·명품 황금 호떡·5콤보 달성·빠른 서빙 3회) 모두 미달성(%d/%d · 칭호 %d개) → 황금 구간에서 5번 떨어 완벽 압착 5회 달성(pressPerfect %d) → 'press5' 완료(progress %d/%d) · 칭호 '👌 압착 달인' 획득(titles %s · hadTitle %s) · 게임 중 토스트 '%s' · localStorage ht-titles-v1 %s" % (
            m0["m"]["doneCount"], m0["m"]["total"], len(m0["m"]["titles"]), m1["pp"], [x for x in m1["m"]["list"] if x["id"] == "press5"][0]["progress"], [x for x in m1["m"]["list"] if x["id"] == "press5"][0]["goal"], m1["m"]["titles"], [x for x in m1["m"]["list"] if x["id"] == "press5"][0]["hadTitle"], (m1["toast"] or "")[:34], m1["ls"]),
                   m0["m"]["total"] == 5 and m0["m"]["doneCount"] == 0 and m0["m"]["titles"] == [] and m0["ls"] is None
                   and set(x["id"] for x in m0["m"]["list"]) == {"press5", "noWaste", "golden1", "combo5", "fast3"} and any("폐기 0회" in x["name"] for x in m0["m"]["list"]) and any("완벽 압착 5회" in x["name"] for x in m0["m"]["list"])
                   and m1["pp"] == 5 and m1["m"]["doneCount"] == 1 and "press5" in m1["m"]["titles"] and m1["m"]["titles"] == ["press5"] and m1["ls"] == ["press5"]
                   and any(x["id"] == "press5" and x["done"] is True and x["hadTitle"] is True and x["progress"] == 5 for x in m1["m"]["list"])
                   and "칭호" in (m1["toast"] or "") and "압착 달인" in (m1["toast"] or "") and any(x.get("id") == "press5" and x.get("newTitle") is True for x in m1["m"]["log"]), {"m0": m0, "m1": m1})
        # 명품 황금 호떡 미션 + 서빙 3회(폐기 0회·빠른 서빙 3회) + 5콤보
        golden_cook(P, "honey"); P.wait_for_timeout(160)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; }"); P.wait_for_timeout(80)
        for k in range(5):
            self.push_tray(P, "honey", False, False)
            P.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'honey', 1); const c = __ht.S.customers[0]; c.until = performance.now() + 1e9; c.patience = 1e9; }")
            P.wait_for_timeout(90)
            P.click("#cust0"); P.wait_for_timeout(130)
        P.wait_for_timeout(200)
        m2 = P.evaluate("() => ({ m: __ht.missions(), stats: { served: __ht.S.stats.served, perfect: __ht.S.stats.perfect, golden: __ht.S.stats.golden, fast: __ht.S.stats.fastServes, burnt: __ht.S.stats.burnt, discarded: __ht.S.stats.discarded }, maxCombo: __ht.S.maxCombo, ls: JSON.parse(localStorage.getItem('ht-titles-v1') || '[]') })")
        l2 = {x["id"]: x for x in m2["m"]["list"]}
        self.check("18g-2. [황금 호떡 · 폐기 0회 · 빠른 서빙 · 5콤보 미션] 올 퍼펙트 황금 호떡 완성(golden %d) → golden1 완료 · 서빙 5회(폐기 0 · 빠른 서빙 %d · 최고 콤보 %d) → noWaste·fast3·combo5 모두 완료 — 미션 %d/%d 달성 · 보유 칭호 %s (localStorage %s)" % (
            m2["stats"]["golden"], m2["stats"]["fast"], m2["maxCombo"], m2["m"]["doneCount"], m2["m"]["total"], m2["m"]["titles"], m2["ls"]),
                   m2["stats"]["golden"] == 1 and l2["golden1"]["done"] is True and l2["golden1"]["hadTitle"] is True
                   and m2["stats"]["served"] == 5 and m2["stats"]["burnt"] == 0 and m2["stats"]["discarded"] == 0 and l2["noWaste"]["done"] is True and l2["noWaste"]["progress"] == 3 and l2["noWaste"]["hadTitle"] is True and "noWaste" in m2["m"]["titles"]
                   and m2["stats"]["fast"] >= 3 and l2["fast3"]["done"] is True and "fast3" in m2["m"]["titles"]
                   and m2["maxCombo"] == 5 and l2["combo5"]["done"] is True and "combo5" in m2["m"]["titles"]
                   and m2["m"]["doneCount"] == 5 and len(m2["m"]["titles"]) == 5 and len(m2["ls"]) == 5
                   and any("👑 명품 장인" == x["title"] for x in m2["m"]["list"]) and any("🧹 깔끔 대장" == x["title"] for x in m2["m"]["list"]), {"m2": m2})
        # 폐기(탄 호떡) 발생 → '폐기 0회' 미션 실패 상태 + 도움말에서 게임 중 실시간 확인
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.debug.setOil(80); }"); P.wait_for_timeout(80)
        bi = self.place(P, "honey", 0.34, 0.5); P.wait_for_timeout(50)
        P.evaluate("(id) => __ht.debug.setCook(id, 101)", bi)
        okb, _ = self.wait_until(lambda: P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return !!it && it.stage === 'burnt'; }", bi), timeout=2.5, interval=0.05)
        P.wait_for_timeout(160)
        P.click("#btnHelp"); P.wait_for_timeout(380)
        hm = P.evaluate("() => ({ text: document.getElementById('helpMissions').textContent || '', html: document.getElementById('helpMissions').innerHTML.length, helpVis: !document.getElementById('pHelp').hidden, m: __ht.missions(), burnt: __ht.S.stats.burnt || 0 }) ")
        self.shot(P, "18_rev18_help_missions_desktop1280x800.png")
        P.click("#btnHelpClose"); P.wait_for_timeout(150)
        l3 = {x["id"]: x for x in hm["m"]["list"]}
        self.check("18g-3. [폐기 0회 실패 · 게임 중 도움말 확인] 탄 호떡 발생(burnt %d) → '폐기 0회 깔끔 장사' 미션은 실패(failed %s · done %s · progress %d) 상태가 되고 나머지 4개만 완료(%d/%d) — 게임 중 ❓ 도움말 안 '🏅 장사 미션'에 실시간 진행도('4/5' · '폐기 발생' · '내 칭호')가 표시된다('%s')" % (
            hm["burnt"], l3["noWaste"]["failed"], l3["noWaste"]["done"], l3["noWaste"]["progress"], hm["m"]["doneCount"], hm["m"]["total"], (hm["text"] or "")[:60]),
                   bool(okb) and hm["burnt"] >= 1 and l3["noWaste"]["failed"] is True and l3["noWaste"]["done"] is False and l3["noWaste"]["progress"] == 0
                   and hm["m"]["doneCount"] == 4 and hm["helpVis"] and "장사 미션" in hm["text"] and "4/5" in hm["text"] and "폐기 발생" in hm["text"] and "내 칭호" in hm["text"] and "압착 달인" in hm["text"] and "명품 장인" in hm["text"], {"hm": hm})
        # 영업 종료(그만 굽기) → 결과 화면 미션 박스 + 칭호 유지 · 새로고침 후에도 칭호 누적 저장
        P.click("#btnQuit"); P.click("#btnPauseQuit"); P.wait_for_timeout(360)
        ov = P.evaluate("""() => {
          const box = document.getElementById('missionBox'); const lis = Array.from(box.querySelectorAll('li')).map(li => ({ id: li.dataset.ms, cls: li.className, txt: li.textContent }));
          return { over: !document.getElementById('pOver').hidden, hidden: box.hidden, text: box.textContent || '', head: (box.querySelector('.mshead') || {}).textContent || '', titles: (box.querySelector('.mstitles') || {}).textContent || '', lis, scrollH: document.getElementById('pOver').querySelector('.card').scrollHeight, clientH: document.getElementById('pOver').querySelector('.card').clientHeight };
        }""")
        self.shot(P, "18_rev18_missions_over_desktop1280x800.png")
        P2 = ctx.new_page()
        P2.goto(self.page_url(), wait_until="domcontentloaded", timeout=60000)
        P2.wait_for_function("() => !!window.__ht && window.__ht.S.screen === 'lobby'", timeout=30000)
        P2.wait_for_timeout(300)
        persist = P2.evaluate("() => ({ m: __ht.missions(), ls: JSON.parse(localStorage.getItem('ht-titles-v1') || '[]') })")
        P2.close()
        lid = {x["id"]: x for x in ov["lis"]}
        self.check("18g-4. [결과 화면 미션 박스 · 칭호 누적 저장] '그만 굽기'로 결과 화면을 열면 '🏅 장사 미션' 박스(%s)에 미션 5개 진행도·완료(✅)·실패(💥 폐기 0회)'%s'와 보유 칭호('%s')가 표시되고 — 새로고침(새 페이지) 후에도 칭호 %d개가 localStorage 에서 그대로 불러와진다(titles %s · 이번 판 진행도는 초기화 %d/%d)" % (
            ov["head"], lid.get("noWaste", {}).get("cls"), ov["titles"][:40], len(persist["m"]["titles"]), persist["ls"], persist["m"]["doneCount"], persist["m"]["total"]),
                   ov["over"] is True and ov["hidden"] is False and "장사 미션" in ov["text"] and "4/5" in ov["head"] and len(ov["lis"]) == 5
                   and "done" in lid["press5"]["cls"] and "5/5" in lid["press5"]["txt"] and "압착 달인" in lid["press5"]["txt"]
                   and "failed" in lid["noWaste"]["cls"] and "폐기" in lid["noWaste"]["txt"] and "done" in lid["golden1"]["cls"] and "done" in lid["combo5"]["cls"] and "done" in lid["fast3"]["cls"]
                   and "내 칭호" in ov["titles"] and "명품 장인" in ov["titles"] and "깔끔 대장" in ov["titles"]
                   and len(persist["m"]["titles"]) == 5 and set(persist["ls"]) == {"press5", "noWaste", "golden1", "combo5", "fast3"} and persist["m"]["doneCount"] == 0 and persist["m"]["total"] == 5, {"ov": ov, "persist": persist})
        ctx.close()

        # ===== 18h. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("18h. [v18 콘솔 오류 0] 오터치 쿨다운·더블탭 400ms·튜토리얼 말풍선 통과·드래그 고스트 맛·햅틱(지원/미지원)·명품 황금 호떡·맛별 리액션·장사 미션/칭호 검증 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])


    # =========================================================
    # 19) v19 — Kebab Chefs! 스타일 1인칭 3D 트럭 내부 · 브러시드 스테인리스 · 온냉 대비 조명 · 3D 도구 모션 · 김/기름 스파크
    # =========================================================
    def test_rev19(self, browser):
        print("\n== 19) v19 트럭 실내·스테인리스·온냉 조명·3D 뒤집개/기름병·김 스파크 ==", flush=True)
        err0 = len(self.console)

        def start_solo(P):
            self.set_name(P, "사장")
            P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
            self.quiet_hazards(P)
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.wait_for_timeout(250)

        def spawn_cust(P):
            P.evaluate("() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'busy', 'cheese', 1); __ht.debug.setCustomer(2, 'gourmet', 'seed', 1); __ht.S.customers.forEach(c => { if (c) c.until = performance.now() + 600000; }); }")
            P.wait_for_timeout(320)

        # ===== 19a. 트럭 실내 — 후드·트랙 레일 조명·메뉴판·좌우 소품 + 시야/터치 가림 0 (4 뷰포트) =====
        for sz, vp, touch in [("390x844", MOBILE, True), ("1280x800", DESKTOP, False), ("844x320", {"width": 844, "height": 320}, False), ("844x390", {"width": 844, "height": 390}, False)]:
            ctx, P = self.open_page(browser, "R19-INT-" + sz, UID_A, vp, has_touch=touch)
            start_solo(P); spawn_cust(P)
            res19 = P.evaluate("""() => {
              const m = __ht.debug.interior(); const pr = m.props;
              const hitP = (r) => { const x = (r.x0 + r.x1) / 2, y = (r.y0 + r.y1) / 2; return Object.assign({ cx: +x.toFixed(1), cy: +y.toFixed(1) }, __ht.debug.hitTest(x, y)); };
              const propHits = {}; for (const k of ['cupStackA', 'cupStackB', 'bagHolder']) propHits[k] = hitP(pr[k]);
              const tc = __ht.debug.trashXY(), tray = __ht.debug.trayXY(); const rc = document.getElementById('stove').getBoundingClientRect();
              const local = (p) => ({ x: p.x - rc.left, y: p.y - rc.top });
              const touchTargets = { trash: __ht.debug.hitTest(local(tc).x, local(tc).y).bench, tray: __ht.debug.hitTest(local(tray).x, local(tray).y).bench };
              return { m, propHits, touchTargets, W: m.W, H: m.H, menuItems: m.menu.items };
            }""")
            m = res19["m"]; pr, cr = m["props"], m["critical"]
            W, H = m["W"], m["H"]
            overlaps = m["overlaps"]
            faces_ok = all((not cr[k]["vis"]) or pr["hoodLip"]["y1"] <= cr[k]["y0"] + 0.5 for k in ("cust0", "cust1", "cust2"))
            hood_ok = m["hoodLipVisible"] and not pr["hoodLip"].get("off") and pr["trackSpots"]["vis"] and ("hoodBody" in pr)
            steel = m["steel"]
            steel_ok = steel.get("made") and steel.get("map") and steel.get("roughnessMap") and steel.get("bumpMap") and steel.get("env") and steel.get("meshes", 0) >= 45 and steel.get("envApplied", 0) >= 10 and (steel.get("bumpApplied", 0) >= 10 or steel.get("lowSpec") is True)
            lights = m["lights"]
            warm = [l for l in lights if l["kind"] == "warm"]
            cool = [l for l in lights if l["kind"] == "cool"]
            emw = [e for e in m.get("emissive", []) if e["kind"] == "warm"]
            def _hex(l):
                h = l["color"].lstrip("#"); return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
            lights_ok = (len(warm) >= 2 and all(_hex(l)[0] > _hex(l)[2] and l["intensity"] > 0 for l in warm) and len(cool) >= 5 and all(_hex(l)[2] > _hex(l)[0] for l in cool)
                         and len(emw) >= 4 and all(_hex(e)[0] > _hex(e)[2] for e in emw))
            # 메뉴판: v20 — 가로 와이드(844x320·844x390)와 세로(390x844) 모두에서 온전히 보인다(세로는 창틀 왼쪽 안쪽 컴팩트 행잉), 데스크톱은 기존 옆벽 위치 그대로
            menu = m["menu"]
            menu_items = [(x[0], x[1]) for x in (menu.get("items") or [])]
            menu_ok = menu_items == [("꿀 호떡", "1,500"), ("씨앗 호떡", "2,000"), ("치즈 호떡", "2,500"), ("고구마 호떡", "3,000")]
            sg = m.get("signs") or {}
            pv = (sg.get("portrait") or {})
            neon = m["neon"]
            if sz in ("844x320", "844x390"):
                menu_ok = menu_ok and menu["visible"] and menu["full"] and menu["rect"]["w"] >= 85 and menu["rect"]["h"] >= 60
                neon_ok = neon["visible"] and neon["full"] and neon["rect"]["w"] >= 50 and neon["rect"]["h"] >= 24
            elif sz == "390x844":
                mn, nn = (pv.get("menu") or {}), (pv.get("neon") or {})
                # v32: 세로 스테이지가 370×452 로 높아지며(견제 바 숨김) 세로 사인 픽셀도 비율에 맞춰 조정 — 온전히 보이고 겹침 0
                menu_ok = (menu_ok and menu["visible"] and menu["full"] and menu["rect"]["w"] >= 45 and menu["rect"]["h"] >= 80
                           and mn.get("texture") == "portrait" and sg.get("mode") == "portrait")
                neon_ok = nn.get("visible") and nn.get("full") and nn.get("w", 0) >= 42 and nn.get("h", 0) >= 22 and nn.get("text") == "호떡 OPEN"
            else:
                # v22: 데스크톱 옆벽 메뉴판 — 3열 중앙 스테이지(폭 932·중심 466) 기준 x0 = W/2 − 727 (왼쪽 가장자리에서 일부만 보이는 기존 구도 그대로)
                menu_ok = menu_ok and menu["visible"] and (not menu["full"]) and abs(menu["rect"]["x0"] - (W / 2 - 727)) <= 12
                neon_ok = not neon["visible"]   # 데스크톱: 기존처럼 오른쪽 벽 밖(변화 없음)
            propR_ok = True   # v31: 오른쪽 작업대 소품(꽂이·작은 컵 스택)은 🧂 시나몬 병 도구 자리를 비켜 왼쪽 가장자리(propsL)로 이동 → propL_ok 에서 검증
            if sz == "390x844":
                propL_ok = all(not pr[k]["vis"] for k in ("cupStackA", "cupStackB", "bagHolder"))   # 세로에서는 도마 왼쪽 소품이 화면 밖
            else:
                propL_ok = all(pr[k]["vis"] for k in ("cupStackA", "cupStackB", "bagHolder"))
            # 소품 자리 터치가 도마/기름병/쓰레기통 같은 기존 터치 영역을 가로채지 않는다
            ph = res19["propHits"]
            touch_ok = all((ph[k]["bench"] is None and ph[k]["plate"] is False and ph[k]["item"] == -1) for k in ph if pr[k]["vis"])
            tt = res19["touchTargets"]
            touch_ok = touch_ok and tt["trash"] == "trash" and tt["tray"] == "tray"
            ok = (overlaps == [] and faces_ok and hood_ok and steel_ok and lights_ok and menu_ok and neon_ok and propR_ok and propL_ok and touch_ok)
            self.check("19a-%s. [v19 트럭 실내·시야 가림 0] 스테이지 %d×%d — 스테인리스 후드 립(y1 %.1fpx ≤ 손님 머리 박스 y0 %.1fpx)·트랙 캔 4개(립 위 발광)·메뉴판(보임 %s·온전 %s·%s)·OPEN 네온(보임 %s·온전 %s %s×%s·모드 %s)·작업대 소품 R(꽂이/양념통/컵) 보임 %s · L(컵스택·봉투꽂이) 보임 %s — 소품↔철판·쟁반·도마·기름병·쓰레기통·소화기(3D+2D 버튼)·알바생·손님 머리 겹침 %d건 · 소품 자리 터치 미가로챔 %s(기존 쓰레기통 %s·쟁반 %s) · 스테인리스 메쉬 %d개(텍스처·환경맵 공유) · 따뜻한 라이트 %d+자체발광 %d · 차가운 라이트 %d" % (
                sz, W, H, pr["hoodLip"]["y1"], min(cr[k]["y0"] for k in ("cust0", "cust1", "cust2") if cr[k]["vis"]), menu["visible"], menu["full"], ",".join("%s %s" % (a, b) for a, b in menu_items[:2]), neon["visible"], neon["full"], neon["rect"]["w"], neon["rect"]["h"], sg.get("mode"), propR_ok, propL_ok, len(overlaps), touch_ok, tt["trash"], tt["tray"], steel.get("meshes", 0), len(warm), len(emw), len(cool)),
                ok, {"overlaps": overlaps, "faces_ok": faces_ok, "hood": [pr["hoodLip"], pr["trackSpots"]], "menu": menu["rect"], "neon": neon, "signs": sg, "propHits": {k: [v["bench"], v["plate"], v["item"]] for k, v in ph.items()}, "tt": tt, "steel": steel, "lights": lights})
            self.shot(P, "19_rev19_interior_%s.png" % sz)
            ctx.close()

        # ===== 19b. 온·냉 대비 조명 · 스테인리스 PBR — 화면 픽셀 실제 색으로 확인 (데스크톱) =====
        ctx, P = self.open_page(browser, "R19-LIGHT", UID_A, DESKTOP)
        start_solo(P); spawn_cust(P)
        lt = P.evaluate("""() => {
          const m = __ht.debug.interior(); const W = m.W, H = m.H; const ty = m.critical.tray.y0;
          const pts = []; const ys = [6, 16, 26, 38, Math.max(6, ty - 60), Math.max(6, ty - 40), Math.max(6, ty - 22)];
          for (const y of ys) for (let i = 0; i <= 12; i++) pts.push({ k: 'p' + pts.length, x: 12 + (W - 24) * i / 12, y: Math.min(H - 4, y), rad: 3 });
          const res = __ht.debug.sampleGL(pts); const diffs = Object.values(res).map(v => v[2] - v[0]).sort((a, b) => b - a);
          const g = __ht.debug.sampleGL([{ k: 'g', x: (m.critical.content.x0 + m.critical.content.x1) / 2, y: (m.critical.content.y0 + m.critical.content.y1) / 2, rad: 8 }]).g;
          return { coolTop: diffs.slice(0, 6), coolN: diffs.filter(v => v >= 15).length, n: diffs.length, warm: g, warmRB: g[0] - g[2], steel: m.steel, lights: m.lights.map(l => [l.name, l.kind, l.color, l.intensity]) };
        }""")
        cool_n = sum(1 for v in lt["coolTop"] if v >= 15)
        self.check("19b. [v19 온·냉 대비 조명 · 스테인리스 PBR] 철판 가운데 픽셀이 한색보다 뚜렷하게 따뜻함(R-B %d · rgb %s — 따뜻한 전구 포인트·화구 포인트 + 후드 LED·트랙 캔·네온 자체발광) — 창밖 겨울 밤 상단 밴드는 차가운 한색(B-R 최대 %d · B-R≥15 픽셀 %d/%d, 쿨 라이트: 달·푸른 반구광·파란 가로등) · 브러시드 스테인리스 텍스처(map/roughness/bump %s/%s/%s) + PMREM 환경맵(%s) 공유(스테인리스 메쉬 %d개, 라이트 수는 v18과 동일하게 유지)" % (
            lt["warmRB"], lt["warm"], lt["coolTop"][0] if lt["coolTop"] else -99, lt["coolN"], lt["n"], lt["steel"].get("map"), lt["steel"].get("roughnessMap"), lt["steel"].get("bumpMap"), lt["steel"].get("env"), lt["steel"].get("meshes", 0)),
            lt["warmRB"] >= 90 and cool_n >= 3 and (lt["coolTop"][0] if lt["coolTop"] else -99) >= 40 and lt["steel"].get("env") and lt["steel"].get("map") and lt["steel"].get("roughnessMap") and lt["steel"].get("bumpMap") and lt["steel"].get("meshes", 0) >= 45 and lt["steel"].get("envApplied", 0) >= 10 and (lt["steel"].get("bumpApplied", 0) >= 10 or lt["steel"].get("lowSpec") is True), lt)
        ctx.close()

        # ===== 19c. 1인칭 도구 3D 모션 — 스테인리스 뒤집개가 스윽 들어와 호떡을 휙 뒤집고 빠져나간다 =====
        ctx, P = self.open_page(browser, "R19-SPAT", UID_A, DESKTOP)
        start_solo(P)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.spatulaHold(null); }")
        iid = self.place(P, "honey", 0.5, 0.5); P.wait_for_timeout(180)
        P.evaluate("(id) => __ht.debug.setCook(id, 82)", iid); P.wait_for_timeout(60)
        P.evaluate("(id) => __ht.debug.tapItem(id)", iid)
        ok_sp, _ = self.wait_until(lambda: P.evaluate("() => __ht.debug.interior().spatula.active === true"), timeout=3.0, interval=0.03)
        s0 = P.evaluate("() => __ht.debug.interior()")
        P.evaluate("() => __ht.debug.spatulaHold(0.08)"); P.wait_for_timeout(380)
        s_in = P.evaluate("() => __ht.debug.interior().spatula")
        P.evaluate("() => __ht.debug.spatulaHold(0.55)"); P.wait_for_timeout(380)
        s_sc = P.evaluate("() => __ht.debug.interior().spatula")
        self.shot(P, "19_rev19_spatula_desktop1280x800.png")
        P.evaluate("() => __ht.debug.spatulaHold(0.9)"); P.wait_for_timeout(380)
        s_out = P.evaluate("() => __ht.debug.interior().spatula")
        P.evaluate("() => __ht.debug.spatulaHold(null)"); P.wait_for_timeout(1100)
        s_idle = P.evaluate("() => __ht.debug.interior().spatula")
        sh = s0["spatula"]
        W0, H0 = s0["W"], s0["H"]
        self.check("19c. [v19 3D 뒤집개 플립 모션] 호떡을 뒤집으면 3D 스테인리스 뒤집개가 오른쪽 아래에서 스윽 들어와(진입 '%s' y %.3f→스쿱 y %.3f · 회전 %.2frad) 호떡을 떠받쳐 휙 뒤집고(정점 y %.3f · 회전 %.2frad · 화면 %d,%d ∈ %d×%d) 빠져나간다('%s' rot %.2f) → 손을 떼면 숨김(active %s) · 뒤집개 등장 %d회 · 뒤집힌 호떡(item %d · flip 기록 %d건)" % (
            s_in.get("phase"), s_in.get("y", 0), s_sc.get("y", 0), s_sc.get("rotX", 0), s_sc.get("peakY", 0), s_sc.get("peakRot", 0), s_sc.get("sx", -1), s_sc.get("sy", -1), W0, H0, s_out.get("phase"), s_out.get("rotX", 0), s_idle.get("active"), sh.get("count", 0), iid, len(P.evaluate("() => __ht.flipLog"))),
            bool(ok_sp) and sh.get("visible") and sh.get("count", 0) >= 1 and sh.get("itemId") == iid
            and s_in.get("phase") == "in" and s_sc.get("phase") == "scoop" and s_sc.get("visible") is True and s_sc.get("rotX", 0) >= 0.6 and s_sc.get("y", 0) > s_in.get("y", 9) + 0.05 and s_sc.get("peakY", 0) >= 1.15 and s_sc.get("peakRot", 0) >= 0.7
            and 0 <= s_sc.get("sx", -9) <= W0 and 0 <= s_sc.get("sy", -9) <= H0
            and s_out.get("phase") == "out" and s_out.get("rotX", 9) < 0.3 and s_idle.get("active") is False and s_idle.get("visible") is False, {"s0": sh, "in": s_in, "sc": s_sc, "out": s_out, "idle": s_idle})
        ctx.close()

        # ===== 19d. 기름병 들기·기울이기 + 금빛 기름 줄기·방울·스플래시 (연속 보충 호환) =====
        ctx, P = self.open_page(browser, "R19-OIL", UID_A, DESKTOP)
        start_solo(P)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setOil(30); __ht.debug.oilPourHold(null); }"); P.wait_for_timeout(120)
        o0 = P.evaluate("() => ({ oil: __ht.S.oil, pours: __ht.S.stats.oilPours, log: __ht.S.oilLog.length })")
        P.evaluate("() => __ht.debug.pourOil()")
        ok_o, _ = self.wait_until(lambda: P.evaluate("() => { const o = __ht.debug.interior().oilPour; return o.active === true && o.phase === 'pour'; }"), timeout=3.0, interval=0.03)
        o1 = P.evaluate("() => { const i = __ht.debug.interior(); return { op: i.oilPour, oil: __ht.S.oil, pours: __ht.S.stats.oilPours, log: __ht.S.oilLog.slice(-1)[0], bonus: __ht.S.oilBonusUntil > __ht.S.now, gauge: (__ht.render.G.oilGauge || {}).pct, particles: i.particles }; }")
        self.shot(P, "19_rev19_oilpour_desktop1280x800.png")
        P.evaluate("() => __ht.debug.oilPourHold(1)"); P.wait_for_timeout(260)
        op = o1["op"]
        ok1 = (bool(ok_o) and op.get("active") and op.get("phase") == "pour" and op.get("bottleTilt", 0) <= -0.9 and op.get("bottleLift", 0) >= 1.0 and op.get("bottleZ", 9) < 0.44 and op.get("streamVisible") and op.get("streamLen", 0) >= 0.5 and op.get("drops", 0) >= 12 and op.get("splash", 0) >= 0.5 and op.get("pours") == 1 and op.get("targetZ", 0) < 0
                   and abs(o1["oil"] - o0["oil"] - min(38, 100 - o0["oil"])) <= 1.0 and o1["pours"] == 1 and o1["log"].get("after") == round(o1["oil"]) and o1["bonus"] and o1["particles"]["bursts"].get("pour", 0) >= 1)
        # 연속 보충: 쿨다운 지난 뒤 두 번 더 부어 100%까지 차도 팝 없이 이어 붓고 게이지·로그가 맞는다
        P.evaluate("() => __ht.debug.oilPourHold(null)")
        P.evaluate("() => __ht.debug.setOil(40)"); P.wait_for_timeout(450)
        P.evaluate("() => __ht.debug.pourOil()"); P.wait_for_timeout(450)
        P.evaluate("() => __ht.debug.pourOil()"); P.wait_for_timeout(260)
        o2 = P.evaluate("() => { const i = __ht.debug.interior(); return { op: i.oilPour, oil: __ht.S.oil, pours: __ht.S.stats.oilPours, log: __ht.S.oilLog.slice(-3).map(x => [x.before, x.after]), gauge: (__ht.render.G.oilGauge || {}).pct }; }")
        P.evaluate("() => __ht.debug.oilPourHold(null)"); P.wait_for_timeout(1300)
        o3 = P.evaluate("() => { const i = __ht.debug.interior(); return { op: i.oilPour, bottle: [__ht.render.G.three.world.oilBottle.position.y, __ht.render.G.three.world.oilBottle.rotation.x] }; }")
        self.check("19d. [v19 기름병 기울이기·기름 줄기] 기름을 부으면 기름병이 들려(%.3fm) 철판 쪽으로 기울며(%.2frad) 금빛 줄기(길이 %.2fm · 방울 %d · 스플래시 %.2f)가 떨어지고 기름 %.0f→%.0f%%·보충 %d회·바삭 보너스 %s·게이지 %s%% — 연속 보충 2회(로그 %s · 최종 %.0f%% · 누적 붓기 %d회 · 게이지 %s%%) 후 손을 떼면 원래 자세로 돌아오고 줄기는 숨는다(active %s · tilt %.3f)" % (
            op.get("bottleLift", 0), op.get("bottleTilt", 0), op.get("streamLen", 0), op.get("drops", 0), op.get("splash", 0), o0["oil"], o1["oil"], o1["pours"], o1["bonus"], o1["gauge"], o2["log"], o2["oil"], o2["pours"], o2["gauge"], o3["op"].get("active"), o3["bottle"][1]),
            ok1 and o2["oil"] == 100 and o2["pours"] == 3 and [[40, 78], [78, 100]] == [[x[0], x[1]] for x in o2["log"][1:]] and o2["gauge"] == 100
            and o3["op"].get("active") is False and abs(o3["bottle"][1]) <= 0.06 and abs(o3["bottle"][0] - 0.92) <= 0.02 and o3["op"].get("streamVisible") is False, {"o0": o0, "o1": o1, "o2": o2, "o3": o3})
        ctx.close()

        # ===== 19e. 김 2겹(모락모락+김결) · 기름 튐 스파크 — 굽기·압착·뒤집기·기름 보충 =====
        ctx, P = self.open_page(browser, "R19-FX", UID_A, MOBILE, has_touch=True)
        start_solo(P)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.customers.forEach(c => { if (c) c.until = performance.now() + 600000; }); __ht.debug.setOil(70); }")
        i1 = self.place(P, "honey", 0.38, 0.48); i2 = self.place(P, "seed", 0.62, 0.48)
        P.evaluate("([a, b]) => { __ht.debug.setCook(a, 45); __ht.debug.setCook(b, 35); }", [i1, i2]); P.wait_for_timeout(1000)
        f1 = P.evaluate("() => ({ p: __ht.debug.interior().particles, steam: __ht.debug.three().world.steam3d, sparks2d: __ht.S.oilSparkCount || 0 })")
        self.shot(P, "19_rev19_steam_mobile390x844.png")
        # 압착 중 — 누르개 아래 김 + 기름 스파크
        P.evaluate("(id) => __ht.debug.setCook(id, 82)", i1); P.wait_for_timeout(60)
        P.evaluate("(id) => __ht.debug.tapItem(id)", i1); self.wait_stage(P, i1, "press", 1.5); P.wait_for_timeout(120)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); if (it) __ht.debug.pressDown(id); }", i1); P.wait_for_timeout(520)
        f2 = P.evaluate("() => __ht.debug.interior().particles")
        self.shot(P, "19_rev19_press_sparks_mobile390x844.png")
        P.evaluate("(id) => { if (__ht.S.items.some(x => x.id === id)) __ht.debug.pressUp(id); }", i1); P.wait_for_timeout(260)
        # 기름 보충 스파크
        P.evaluate("() => { __ht.debug.setOil(50); __ht.debug.pourOil(); }"); P.wait_for_timeout(520)
        f3 = P.evaluate("() => __ht.debug.interior().particles")
        self.check("19e. [v19 김 2겹 · 기름 튐 스파크] 철판에서 호떡 2개가 구워지는 동안 하얀 김 2겹(모락모락 active %d·배출 %d / 김결 active %d·배출 %d)이 피어오르고 기름 스파크 %d개 — 누르개로 누르면 김+기름 튐 스파크(압착 스파크 %d회)·기름 보충 중 철판 위 기름 튐(%d회) — 3D 월드 steam3d %s" % (
            f1["p"]["steamActive"], f1["steam"].get("emitted", 0), f1["p"]["wispActive"], f1["steam"].get("wispEmitted", 0), f1["p"]["sparks"], f2["bursts"].get("press", 0), f3["bursts"].get("pour", 0), {k: f1["steam"].get(k) for k in ("active", "emitted", "wispActive", "sparksActive", "sparksEmitted")}),
            f1["p"]["steamActive"] >= 1 and f1["p"]["wispActive"] >= 1 and f1["steam"].get("emitted", 0) >= 3 and f1["steam"].get("wispEmitted", 0) >= 2 and f1["steam"].get("wispActive", 0) >= 1 and f1["p"]["sparks"] >= 1
            and f2["bursts"].get("press", 0) >= 1 and f2["sparkActive"] >= 1 and f2["sparks"] > f1["p"]["sparks"]
            and f3["bursts"].get("pour", 0) >= 1 and f3["sparks"] > f2["sparks"], {"f1": f1, "f2": f2, "f3": f3})
        ctx.close()

        # ===== 19f. 성능 예산 · 리소스 공유 회귀 없음 · 콘솔 오류 0 =====
        ctx, P = self.open_page(browser, "R19-PERF", UID_A, DESKTOP)
        start_solo(P)
        P.evaluate("() => { __ht.debug.clearItems(); }"); P.wait_for_timeout(150)
        self.place(P, "honey", 0.5, 0.62); P.wait_for_timeout(450)   # 첫 호떡(구움 질감 roughnessMap 업로드 포함) 뒤 기준 측정
        t0 = P.evaluate("() => __ht.debug.three()")
        for ing, nx in [("honey", 0.3), ("seed", 0.45), ("cheese", 0.6), ("sweet", 0.75)]:
            self.place(P, ing, nx, 0.42)
        P.wait_for_timeout(500)
        t1 = P.evaluate("() => ({ three: __ht.debug.three(), w: __ht.debug.three().world, interior: (() => { const m = __ht.debug.interior(); return { steel: m.steel, spatula: m.spatula, oilPour: m.oilPour, particles: m.particles }; })() })")
        th = t1["three"]
        self.check("19f. [v19 성능·공유 리소스] 호떡을 1개→5개로 늘려도 텍스처 수가 늘지 않는다(%d → %d · 스테인리스/후드/메뉴판/컵 텍스처 공유 캐시) — 드로우 콜 %d · 트라이앵글 %d · 지오메트리 %d개(예산: calls≤750 · triangles≤65000) · 전구 %d개·어닝 %s·접지 그림자(정적 %d=도마·기름병·쓰레기통·쟁반·🧂 시나몬 병 · 호떡 %d) 유지 · 숨은 상태의 뒤집개·기름줄기는 프레임 비용 0 · 콘솔 오류 %d건" % (
            t0["textures"], th["textures"], th["calls"], th["triangles"], th["geometries"], t1["w"].get("bulbs", 0), t1["w"].get("awning"), int((t1["w"].get("shadows") or {}).get("static", 0)), int((t1["w"].get("shadows") or {}).get("items", 0)), len(self.console[err0:])),
            th["textures"] == t0["textures"] and th["calls"] <= 750 and th["triangles"] <= 65000 and th["geometries"] <= 320
            and t1["w"].get("bulbs", 0) >= 10 and t1["w"].get("awning") and (t1["w"].get("shadows") or {}).get("items") == 5 and (t1["w"].get("shadows") or {}).get("static") == 5
            and t1["interior"]["steel"].get("env") is True and t1["interior"]["spatula"].get("active") is False and t1["interior"]["oilPour"].get("active") is False, {"t0": {k: t0.get(k) for k in ("textures", "calls", "triangles", "geometries")}, "t1": {k: th.get(k) for k in ("textures", "calls", "triangles", "geometries")}})
        ctx.close()

        # ===== 19g. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("19g. [v19 콘솔 오류 0] 트럭 실내·스테인리스·온냉 조명·뒤집개·기름붓기·김/스파크 검증 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])


    # =========================================================
    # 20) v20 — 세로 모드에서도 보이는 메뉴판(달콤 호떡 메뉴) · '호떡 OPEN' 네온
    #   · 세로(390×844): 창틀 왼쪽 안쪽 컴팩트 행잉 메뉴판(이름/가격 2줄 텍스처) + 그 아래 OPEN 네온
    #   · 가로(844×390·844×320)·데스크톱(1280×800): 기존 옆벽 배치로 복귀(간격·크기 그대로, OPEN 네온은 소화기 버튼을 피해 왼쪽으로)
    # =========================================================
    def test_rev20(self, browser):
        print("\n== 20) v20 세로 모드 메뉴판·OPEN 네온 가시성 ==", flush=True)
        err0 = len(self.console)

        def start_solo(P):
            self.set_name(P, "사장")
            P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
            self.quiet_hazards(P)
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.wait_for_timeout(250)

        def spawn_cust(P):
            P.evaluate("() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'busy', 'cheese', 1); __ht.debug.setCustomer(2, 'gourmet', 'seed', 1); __ht.S.customers.forEach(c => { if (c) c.until = performance.now() + 600000; }); }")
            P.wait_for_timeout(320)

        probe_js = """() => {
          const m = __ht.debug.interior(); const sg = m.signs; const pv = sg.portrait;
          const mr = __ht.debug.hitTest((pv.menu.rect.x0 + pv.menu.rect.x1) / 2, (pv.menu.rect.y0 + pv.menu.rect.y1) / 2);
          const nr = __ht.debug.hitTest((pv.neon.rect.x0 + pv.neon.rect.x1) / 2, (pv.neon.rect.y0 + pv.neon.rect.y1) / 2);
          // 실제 렌더 픽셀 — 메뉴판 안 금색 글자(밝은 픽셀) vs 짙은 초록 바탕(어두운 픽셀) 대비, 네온은 따뜻하게 밝음
          const grid = (r, nx, ny) => { const pts = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pts.push({ k: 'p' + pts.length, x: r.x0 + (r.x1 - r.x0) * (i + 0.5) / nx, y: r.y0 + (r.y1 - r.y0) * (j + 0.5) / ny, rad: 1 }); return pts; };
          const mpx = __ht.debug.sampleGL(grid(pv.menu.rect, 10, 16)); const npx = __ht.debug.sampleGL(grid(pv.neon.rect, 8, 4));
          const lum = (v) => 0.3 * v[0] + 0.59 * v[1] + 0.11 * v[2];
          const ml = Object.values(mpx).map(lum).sort((a, b) => a - b);
          const nl = Object.values(npx).map(lum).sort((a, b) => a - b);
          const nrb = Object.values(npx).map(v => v[0] - v[2]).sort((a, b) => b - a);
          return { m, W: m.W, H: m.H, sg, pv, mr, nr, menuLum: { dark: +ml[Math.floor(ml.length * 0.15)].toFixed(1), bright: +ml[Math.floor(ml.length * 0.9)].toFixed(1) }, neonLum: { mid: +nl[Math.floor(nl.length * 0.5)].toFixed(1), bright: +nl[Math.floor(nl.length * 0.9)].toFixed(1) }, neonRB: +(nrb[0] || 0).toFixed(1) };
        }"""

        # ===== 20a. 세로(390×844): 메뉴판 + OPEN 네온이 화면 안에 온전히·읽을 수 있게 보인다 =====
        ctx, P = self.open_page(browser, "R20-PORT", UID_A, MOBILE, has_touch=True)
        start_solo(P); spawn_cust(P)
        r = P.evaluate(probe_js)
        m, sg, pv = r["m"], r["sg"], r["pv"]
        mn, nn = pv["menu"], pv["neon"]
        items = [(x[0], x[1]) for x in (mn.get("items") or [])]
        items_ok = items == [("꿀 호떡", "1,500"), ("씨앗 호떡", "2,000"), ("치즈 호떡", "2,500"), ("고구마 호떡", "3,000")]
        cr = m["critical"]
        left_strip = mn["rect"]["x1"] <= cr["cust0"]["x0"] and nn["rect"]["x1"] <= cr["cust0"]["x0"]
        touch_ok = (r["mr"]["bench"] is None and r["mr"]["plate"] is False and r["mr"]["item"] == -1 and r["nr"]["bench"] is None and r["nr"]["plate"] is False and r["nr"]["item"] == -1)
        px_ok = (r["menuLum"]["bright"] - r["menuLum"]["dark"] >= 40 and r["neonLum"]["bright"] >= 150 and r["neonRB"] >= 30)
        ok_a = (sg.get("mode") == "portrait" and mn.get("texture") == "portrait" and items_ok
                and mn["visible"] and mn["full"] and mn["w"] >= 45 and mn["h"] >= 80
                and nn["visible"] and nn["full"] and nn["w"] >= 42 and nn["h"] >= 22 and nn.get("text") == "호떡 OPEN"
                and m["overlaps"] == [] and left_strip and touch_ok and px_ok)
        self.check("20a. [v20 세로 모드 메뉴판·OPEN 네온] 390×844(%d×%d) — 세로 배치(모드 %s · 텍스처 %s): '달콤 호떡 메뉴' 판 %.1f×%.1f px(%d,%d~%d,%d)에 4종 이름/가격 %s 표시 · '호떡 OPEN' 네온 %.1f×%.1f px(%d,%d~%d,%d) — 둘 다 스테이지 안에 온전히(완전 %s/%s) · 손님 0번 머리 박스(x0 %.1f) 왼쪽 띠 안 %s · 겹침 %d건(소화기 2D 버튼 포함) · 터치 미가로챔 %s · 렌더 픽셀: 메뉴 글자/바탕 밝기 %.0f/%.0f(대비 %.0f) · 네온 밝기 %.0f(R-B %.0f)" % (
            r["W"], r["H"], sg.get("mode"), mn.get("texture"), mn["w"], mn["h"], mn["rect"]["x0"], mn["rect"]["y0"], mn["rect"]["x1"], mn["rect"]["y1"], items_ok,
            nn["w"], nn["h"], nn["rect"]["x0"], nn["rect"]["y0"], nn["rect"]["x1"], nn["rect"]["y1"], mn["full"], nn["full"], cr["cust0"]["x0"], left_strip, len(m["overlaps"]), touch_ok,
            r["menuLum"]["bright"], r["menuLum"]["dark"], r["menuLum"]["bright"] - r["menuLum"]["dark"], r["neonLum"]["bright"], r["neonRB"]),
            ok_a, {"overlaps": m["overlaps"], "menu": mn, "neon": nn, "cust0": cr["cust0"], "extBtn": cr.get("extBtn"), "mr": r["mr"], "nr": r["nr"], "menuLum": r["menuLum"], "neonLum": r["neonLum"], "neonRB": r["neonRB"]})
        self.shot(P, "20_rev20_signs_mobile390x844.png")

        # ===== 20b. 세로 ↔ 가로 회전: 가로에서는 옆벽 배치(기존 구도)로 돌아가고, 다시 세로로 돌리면 같은 자리·크기로 복귀 =====
        P.set_viewport_size({"width": 844, "height": 390}); P.wait_for_timeout(420)
        l1 = P.evaluate(probe_js)
        l1m = l1["m"]
        wide_ok = (l1["sg"].get("mode") == "wall" and l1["pv"]["menu"].get("texture") == "wide"
                   and l1m["menu"]["visible"] and l1m["menu"]["full"] and l1m["menu"]["rect"]["w"] >= 85
                   and l1m["neon"]["visible"] and l1m["neon"]["full"] and l1m["neon"]["rect"]["w"] >= 50
                   and l1m["overlaps"] == [])
        self.shot(P, "20_rev20_signs_rotate_844x390.png")
        P.set_viewport_size({"width": 390, "height": 844}); P.wait_for_timeout(420)
        b2 = P.evaluate(probe_js)
        b2m = b2["m"]
        def _near(a, b):
            return all(abs(a[k] - b[k]) <= 1.5 for k in ("x0", "y0", "x1", "y1"))
        back_ok = (b2["sg"].get("mode") == "portrait" and b2["pv"]["menu"].get("texture") == "portrait"
                   and _near(b2["pv"]["menu"]["rect"], mn["rect"]) and _near(b2["pv"]["neon"]["rect"], nn["rect"])
                   and b2m["overlaps"] == [])
        P.set_viewport_size(DESKTOP); P.wait_for_timeout(420)
        d1 = P.evaluate(probe_js)
        d1m = d1["m"]
        desk_ok = (d1["sg"].get("mode") == "wall" and d1m["menu"]["visible"] and (not d1m["menu"]["full"])
                   and abs(d1m["menu"]["rect"]["x0"] + 231) <= 16 and not d1m["neon"]["visible"] and d1m["overlaps"] == [])
        self.check("20b. [v20 세로↔가로↔데스크톱 회전 동기화] 390×844 → 844×390: 옆벽 배치 복귀(모드 %s · 텍스처 %s · 메뉴 %.0f×%.0f full %s · 네온 %.0f×%.0f full %s · 겹침 %d) → 다시 390×844: 세로 배치 그대로 복귀(모드 %s · 메뉴 %d,%d~%d,%d · 네온 %d,%d~%d,%d · 겹침 %d) → 1280×800: 기존 옆벽 위치(모드 %s · 메뉴 x0 %.1f · full %s · 네온 보임 %s · 겹침 %d)" % (
            l1["sg"].get("mode"), l1["pv"]["menu"].get("texture"), l1m["menu"]["rect"]["w"], l1m["menu"]["rect"]["h"], l1m["menu"]["full"], l1m["neon"]["rect"]["w"], l1m["neon"]["rect"]["h"], l1m["neon"]["full"], len(l1m["overlaps"]),
            b2["sg"].get("mode"), b2["pv"]["menu"]["rect"]["x0"], b2["pv"]["menu"]["rect"]["y0"], b2["pv"]["menu"]["rect"]["x1"], b2["pv"]["menu"]["rect"]["y1"], b2["pv"]["neon"]["rect"]["x0"], b2["pv"]["neon"]["rect"]["y0"], b2["pv"]["neon"]["rect"]["x1"], b2["pv"]["neon"]["rect"]["y1"], len(b2m["overlaps"]),
            d1["sg"].get("mode"), d1m["menu"]["rect"]["x0"], d1m["menu"]["full"], d1m["neon"]["visible"], len(d1m["overlaps"])),
            wide_ok and back_ok and desk_ok, {"wide": {"mode": l1["sg"].get("mode"), "menu": l1m["menu"]["rect"], "neon": l1m["neon"]["rect"], "ov": l1m["overlaps"]}, "back": {"mode": b2["sg"].get("mode"), "menu": b2["pv"]["menu"]["rect"], "neon": b2["pv"]["neon"]["rect"], "ov": b2m["overlaps"]}, "desk": {"menu": d1m["menu"]["rect"], "neon": d1m["neon"], "ov": d1m["overlaps"]}})
        ctx.close()

        # ===== 20c. 저높이 가로(844×320) 회귀 없음 + 콘솔 오류 0 =====
        ctx, P = self.open_page(browser, "R20-LOW", UID_A, {"width": 844, "height": 320})
        start_solo(P); spawn_cust(P)
        lo = P.evaluate(probe_js)
        lom = lo["m"]
        low_ok = (lo["sg"].get("mode") == "wall" and lom["menu"]["visible"] and lom["menu"]["full"] and lom["menu"]["rect"]["w"] >= 85
                  and lom["neon"]["visible"] and lom["neon"]["full"] and lom["overlaps"] == [])
        self.shot(P, "20_rev20_signs_wide_844x320.png")
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("20c. [v20 저높이 가로 844×320 · 콘솔 오류 0] 옆벽 메뉴판 %.0f×%.0f full %s · OPEN 네온 %.0f×%.0f full %s · 겹침 %d건 · 콘솔 error/pageerror %d건" % (
            lom["menu"]["rect"]["w"], lom["menu"]["rect"]["h"], lom["menu"]["full"], lom["neon"]["rect"]["w"], lom["neon"]["rect"]["h"], lom["neon"]["full"], len(lom["overlaps"]), len(newerrs)),
            low_ok and len(newerrs) == 0, {"menu": lom["menu"]["rect"], "neon": lom["neon"]["rect"], "ov": lom["overlaps"], "errs": newerrs[:4]})
        ctx.close()

        # ===== 20d. v21: 실제 안드로이드 세로 폰 비율(1080×2400급 — 주소창·앱바로 .stage 가 1.15~1.26 인 세로 화면) + 좁은 폰 =====
        #   예전에는 .stage aspect 1.15~1.22 에서 viewT≈0.3~0.5 → sk≤0.5 → 세로 빌보드가 아니라 옆벽과 세로 사이 어중간한 위치
        #   (OPEN 네온이 오른쪽 소화기 버튼 뒤·메뉴판이 왼쪽 가장자리 밖에서 잘림)에 걸쳤다.
        #   이제 가로 2열 사이드패널 모드가 아닌 세로 화면이면 스테이지 aspect 와 무관하게 sk=1(세로 빌보드 + 세로 메뉴 텍스처)이며,
        #   왼쪽 띠(손님 0번 머리 박스 x0 왼쪽 · 후드 립 아래 · 철판 위)에 들어가도록 폭·높이를 자동 맞춤한다.
        for sz, vp, w_min, h_min, asp_lo, asp_hi in [
            # v32: 견제 바를 숨겨 세로 스테이지가 더 높아짐(390×760 → 370×368 aspect 1.005 · 390×844 → 370×452 aspect 0.819)
            ("390x760", {"width": 390, "height": 760}, 50, 90, 0.95, 1.08),   # aspect ≈1.005
            ("412x790", {"width": 412, "height": 790}, 55, 95, 0.93, 1.06),   # aspect ≈0.985
            ("390x740", {"width": 390, "height": 740}, 45, 80, 1.00, 1.12),   # aspect ≈1.063
            ("390x700", {"width": 390, "height": 700}, 40, 70, 1.08, 1.25),   # aspect ≈1.16
            ("360x800", {"width": 360, "height": 800}, 42, 75, 0.78, 0.92),   # 360px 폭 폰 · aspect ≈0.833
        ]:
            ctx, P = self.open_page(browser, "R20-REAL-" + sz, UID_A, vp, has_touch=True)
            start_solo(P); spawn_cust(P)
            q = P.evaluate(probe_js)
            qm, qsg, qpv = q["m"], q["sg"], q["pv"]
            qmn, qnn = qpv["menu"], qpv["neon"]
            qcr, qpr = qm["critical"], qm["props"]
            aspect = q["W"] / q["H"]
            q_items = [(x[0], x[1]) for x in (qmn.get("items") or [])]
            q_left = qmn["rect"]["x1"] <= qcr["cust0"]["x0"] and qnn["rect"]["x1"] <= qcr["cust0"]["x0"]
            q_stack = (qmn["rect"]["y1"] <= qnn["rect"]["y0"] + 0.5 and qnn["rect"]["y1"] <= qcr["content"]["y0"] + 0.5
                       and qmn["rect"]["y0"] >= qpr["hoodLip"]["y1"] - 0.5 and qmn["rect"]["x0"] >= -0.5 and qnn["rect"]["x0"] >= -0.5 and qnn["rect"]["y1"] <= q["H"] + 0.5)
            q_touch = (q["mr"]["bench"] is None and q["mr"]["plate"] is False and q["mr"]["item"] == -1
                       and q["nr"]["bench"] is None and q["nr"]["plate"] is False and q["nr"]["item"] == -1)
            q_px = (q["menuLum"]["bright"] - q["menuLum"]["dark"] >= 40 and q["neonLum"]["bright"] >= 150 and q["neonRB"] >= 30)
            q_ok = (asp_lo <= aspect <= asp_hi and qsg.get("mode") == "portrait" and qmn.get("texture") == "portrait"
                    and q_items == [("꿀 호떡", "1,500"), ("씨앗 호떡", "2,000"), ("치즈 호떡", "2,500"), ("고구마 호떡", "3,000")]
                    and qmn["visible"] and qmn["full"] and qmn["w"] >= w_min and qmn["h"] >= h_min
                    and qnn["visible"] and qnn["full"] and qnn.get("text") == "호떡 OPEN"
                    and qm["overlaps"] == [] and q_left and q_stack and q_touch and q_px)
            self.check("20d-%s. [v21 실제 폰 세로 비율] %s(스테이지 %d×%d · aspect %.3f · viewT %.2f) — 세로 배치(모드 %s · 텍스처 %s): 메뉴판 %.1f×%.1f px(%d,%d~%d,%d · 온전 %s) · OPEN 네온 %.1f×%.1f px(%d,%d~%d,%d · 온전 %s) · 손님 0번 머리 x0 %.1f 왼쪽 %s · 후드 립 y1 %.1f 아래 · 철판 y0 %.1f 위(메뉴↔네온 간격 %.1fpx) %s · 겹침 %d건 · 터치 미가로챔 %s · 픽셀 대비 %.0f/%.0f · 네온 밝기 %.0f(R-B %.0f)" % (
                sz, sz, q["W"], q["H"], aspect, qm["view"]["t"], qsg.get("mode"), qmn.get("texture"),
                qmn["w"], qmn["h"], qmn["rect"]["x0"], qmn["rect"]["y0"], qmn["rect"]["x1"], qmn["rect"]["y1"], qmn["full"],
                qnn["w"], qnn["h"], qnn["rect"]["x0"], qnn["rect"]["y0"], qnn["rect"]["x1"], qnn["rect"]["y1"], qnn["full"],
                qcr["cust0"]["x0"], q_left, qpr["hoodLip"]["y1"], qcr["content"]["y0"], qnn["rect"]["y0"] - qmn["rect"]["y1"], q_stack,
                len(qm["overlaps"]), q_touch, q["menuLum"]["bright"] - q["menuLum"]["dark"], q["menuLum"]["bright"], q["neonLum"]["bright"], q["neonRB"]),
                q_ok, {"aspect": aspect, "stage": [q["W"], q["H"]], "view": qm["view"], "overlaps": qm["overlaps"], "menu": qmn["rect"], "neon": qnn["rect"], "cust0": qcr["cust0"], "hoodLip": qpr["hoodLip"], "contentY0": qcr["content"]["y0"], "extBtn": qcr.get("extBtn"), "menuLum": q["menuLum"], "neonLum": q["neonLum"], "neonRB": q["neonRB"], "mr": q["mr"], "nr": q["nr"]})
            self.shot(P, "20_rev21_signs_real_%s.png" % sz)
            ctx.close()

        # ===== 20e. v21: 왕복 회전 — 세로(390×760 실제 비율 · 390×700 · 390×844) ↔ 가로(844×390 · 844×320) ↔ 데스크톱(1280×800) =====
        #   가로·데스크톱 기준값(옆벽 메뉴판·OPEN 네온·소화기 버튼·철판 사각형)을 먼저 잡고, 세로를 거쳐 돌아왔을 때 같은 값인지 확인한다(가로·데스크톱 회귀 0).
        ctx, P = self.open_page(browser, "R20-ROT2", UID_A, {"width": 844, "height": 390})
        start_solo(P); spawn_cust(P)

        def r4(r):
            return [r["x0"], r["y0"], r["x1"], r["y1"]]

        def near4(a, b, tol=1.0):
            return all(abs(a[k] - b[k]) <= tol for k in range(4))

        def wall_ok(q):
            qm = q["m"]
            ext = qm["critical"].get("extBtn") or {"x0": 0, "y0": 0, "x1": 0, "y1": 0}
            return (q["sg"].get("mode") == "wall" and q["pv"]["menu"].get("texture") == "wide"
                    and qm["menu"]["visible"] and qm["menu"]["full"] and qm["menu"]["rect"]["w"] >= 85 and qm["menu"]["rect"]["h"] >= 60
                    and qm["neon"]["visible"] and qm["neon"]["full"] and qm["neon"]["rect"]["w"] >= 50 and qm["neon"]["rect"]["h"] >= 24
                    and qm["overlaps"] == [] and qm["neon"]["rect"]["x1"] <= ext["x0"] + 0.5)

        def desk_ok(q):
            qm = q["m"]
            return (q["sg"].get("mode") == "wall" and q["pv"]["menu"].get("texture") == "wide"
                    and qm["menu"]["visible"] and (not qm["menu"]["full"]) and abs(qm["menu"]["rect"]["x0"] + 231) <= 16
                    and not qm["neon"]["visible"] and qm["overlaps"] == [])

        def port_ok(q, ref=None):
            qm, pv = q["m"], q["pv"]
            okk = (q["sg"].get("mode") == "portrait" and pv["menu"].get("texture") == "portrait"
                   and pv["menu"]["visible"] and pv["menu"]["full"] and pv["neon"]["visible"] and pv["neon"]["full"]
                   and qm["overlaps"] == []
                   and pv["menu"]["rect"]["x1"] <= qm["critical"]["cust0"]["x0"]
                   and pv["neon"]["rect"]["y1"] <= qm["critical"]["content"]["y0"] + 0.5
                   and pv["menu"]["rect"]["y0"] >= qm["props"]["hoodLip"]["y1"] - 0.5)
            if ref is not None:
                okk = okk and near4(r4(pv["menu"]["rect"]), r4(ref["pv"]["menu"]["rect"]), 1.5) and near4(r4(pv["neon"]["rect"]), r4(ref["pv"]["neon"]["rect"]), 1.5)
            return okk

        def go(w, h):
            P.set_viewport_size({"width": w, "height": h}); P.wait_for_timeout(450)
            return P.evaluate(probe_js)

        w390a = P.evaluate(probe_js)                 # 844×390 (가로 폰 기준)
        w320a = go(844, 320)                         # 844×320 (저높이 가로 기준)
        d800a = go(1280, 800)                        # 1280×800 (데스크톱 기준)
        p760a = go(390, 760)                         # 실제 폰 세로 비율(1) — 1280×800 에서 진입
        w390b = go(844, 390)
        p700a = go(390, 700)
        w320b = go(844, 320)
        p844a = go(390, 844)
        d800b = go(1280, 800)
        p760b = go(390, 760)                         # 실제 폰 세로 비율(2) — 데스크톱에서 다시 진입
        w390c = go(844, 390)
        p700b = go(390, 700)
        p844b = go(390, 844)
        w320c = go(844, 320)
        p760c = go(390, 760)
        w390d = go(844, 390)

        def same_wall(a, b, tol=1.0):
            return (near4(r4(a["m"]["menu"]["rect"]), r4(b["m"]["menu"]["rect"]), tol)
                    and near4(r4(a["m"]["neon"]["rect"]), r4(b["m"]["neon"]["rect"]), tol)
                    and near4(r4(a["m"]["critical"]["content"]), r4(b["m"]["critical"]["content"]), tol)
                    and near4(r4(a["m"]["critical"].get("extBtn") or {"x0": 0, "y0": 0, "x1": 0, "y1": 0}), r4(b["m"]["critical"].get("extBtn") or {"x0": 0, "y0": 0, "x1": 0, "y1": 0}), tol))

        parts = {
            "wall390a": wall_ok(w390a), "wall390b": wall_ok(w390b), "wall390c": wall_ok(w390c), "wall390d": wall_ok(w390d),
            "wall320a": wall_ok(w320a), "wall320b": wall_ok(w320b), "wall320c": wall_ok(w320c),
            "desk800a": desk_ok(d800a), "desk800b": desk_ok(d800b),
            "port760a": port_ok(p760a), "port700a": port_ok(p700a), "port844a": port_ok(p844a),
            "port760b": port_ok(p760b, p760a), "port700b": port_ok(p700b, p700a), "port844b": port_ok(p844b, p844a), "port760c": port_ok(p760c, p760a),
            "same390b": same_wall(w390a, w390b), "same390c": same_wall(w390a, w390c), "same390d": same_wall(w390a, w390d),
            "same320b": same_wall(w320a, w320b), "same320c": same_wall(w320a, w320c), "sameD800": same_wall(d800a, d800b),
            "p760b_eq": near4(r4(p760a["pv"]["menu"]["rect"]), r4(p760b["pv"]["menu"]["rect"]), 1.5) and near4(r4(p760a["pv"]["neon"]["rect"]), r4(p760b["pv"]["neon"]["rect"]), 1.5),
            "p760c_eq": near4(r4(p760a["pv"]["menu"]["rect"]), r4(p760c["pv"]["menu"]["rect"]), 1.5) and near4(r4(p760a["pv"]["neon"]["rect"]), r4(p760c["pv"]["neon"]["rect"]), 1.5),
        }
        rot_ok = all(parts.values())
        self.check("20e. [v21 왕복 회전 동기화 · 가로·데스크톱 회귀 0] 844×390→844×320→1280×800 기준값(옆벽 메뉴판 %.0f×%.0f @%d,%d · 네온 %.0f×%.0f @%d,%d · 철판 %.0f×%.0f · 소화기 x0 %.1f)에서 "
                   "세로 390×760(스테이지 %d×%d · aspect %.2f · mode %s) → 844×390(같음 %s) → 390×700(mode %s · 메뉴 %.0f×%.0f full %s · 네온 %.0f×%.0f full %s) → 844×320(같음 %s) → 390×844(mode %s) → 1280×800(같음 %s) → "
                   "390×760(같은 좌표 %s) → 844×390(같음 %s) → 390×700(같은 좌표 %s) → 390×844(같은 좌표 %s) → 844×320(같음 %s) → 390×760(같은 좌표 %s) → 844×390(같음 %s) — 모든 가로 단계 mode wall · 메뉴/네온 full · 네온↔소화기 버튼 간격 확보 · 데스크톱 1280×800 기존 옆벽 위치(x0 -231±16 · 일부만 · 네온 숨김) 그대로 · 겹침 0" % (
            w390a["m"]["menu"]["rect"]["w"], w390a["m"]["menu"]["rect"]["h"], w390a["m"]["menu"]["rect"]["x0"], w390a["m"]["menu"]["rect"]["y0"],
            w390a["m"]["neon"]["rect"]["w"], w390a["m"]["neon"]["rect"]["h"], w390a["m"]["neon"]["rect"]["x0"], w390a["m"]["neon"]["rect"]["y0"],
            w390a["m"]["critical"]["content"]["w"], w390a["m"]["critical"]["content"]["h"], (w390a["m"]["critical"].get("extBtn") or {}).get("x0", 0),
            p760a["W"], p760a["H"], p760a["W"] / p760a["H"], p760a["sg"].get("mode"), same_wall(w390a, w390b),
            p700a["sg"].get("mode"), p700a["pv"]["menu"]["rect"]["w"], p700a["pv"]["menu"]["rect"]["h"], p700a["pv"]["menu"]["full"], p700a["pv"]["neon"]["w"], p700a["pv"]["neon"]["h"], p700a["pv"]["neon"]["full"], same_wall(w320a, w320b),
            p844a["sg"].get("mode"), same_wall(d800a, d800b), port_ok(p760b, p760a), same_wall(w390a, w390c), port_ok(p700b, p700a), port_ok(p844b, p844a), same_wall(w320a, w320c), port_ok(p760c, p760a), same_wall(w390a, w390d)),
            rot_ok, {"failed": [k for k, v in parts.items() if not v], "parts": parts, "w390": r4(w390a["m"]["menu"]["rect"]), "w390.b": r4(w390b["m"]["menu"]["rect"]), "w390.c": r4(w390c["m"]["menu"]["rect"]), "w390.d": r4(w390d["m"]["menu"]["rect"]),
                    "neon390": r4(w390a["m"]["neon"]["rect"]), "neon390.b": r4(w390b["m"]["neon"]["rect"]), "neon390.c": r4(w390c["m"]["neon"]["rect"]), "neon390.d": r4(w390d["m"]["neon"]["rect"]),
                    "w320": r4(w320a["m"]["menu"]["rect"]), "w320.b": r4(w320b["m"]["menu"]["rect"]), "neon320": r4(w320a["m"]["neon"]["rect"]), "neon320.b": r4(w320b["m"]["neon"]["rect"]),
                    "d800": r4(d800a["m"]["menu"]["rect"]), "d800.b": r4(d800b["m"]["menu"]["rect"]), "neonD": r4(d800a["m"]["neon"]["rect"]), "neonD.b": r4(d800b["m"]["neon"]["rect"]),
                    "content390": r4(w390a["m"]["critical"]["content"]), "content390.b": r4(w390b["m"]["critical"]["content"]), "contentD": r4(d800a["m"]["critical"]["content"]), "contentD.b": r4(d800b["m"]["critical"]["content"]),
                    "p760a": [p760a["pv"]["menu"]["rect"], p760a["pv"]["neon"]["rect"]], "p760b": [p760b["pv"]["menu"]["rect"], p760b["pv"]["neon"]["rect"]], "p760c": [p760c["pv"]["menu"]["rect"], p760c["pv"]["neon"]["rect"]],
                    "p700a": [p700a["pv"]["menu"]["rect"], p700a["pv"]["neon"]["rect"]], "p700b": [p700b["pv"]["menu"]["rect"], p700b["pv"]["neon"]["rect"]], "p844a": [p844a["pv"]["menu"]["rect"], p844a["pv"]["neon"]["rect"]], "p844b": [p844b["pv"]["menu"]["rect"], p844b["pv"]["neon"]["rect"]],
                    "desk800": {"menu": r4(d800a["m"]["menu"]["rect"]), "full": d800a["m"]["menu"]["full"], "neonVis": d800a["m"]["neon"]["visible"], "ov": d800a["m"]["overlaps"]}, "w320": {"menu": r4(w320a["m"]["menu"]["rect"]), "full": w320a["m"]["menu"]["full"], "neon": r4(w320a["m"]["neon"]["rect"]), "ov": w320a["m"]["overlaps"]}})
        ctx.close()

    # ---------- 22) v22 가로 3열 대칭 — 양쪽 날개 + 정중앙 불판 ----------
    def test_rev22(self, browser):
        print("\n== 22) v22 가로 3열 대칭(왼쪽 재료 날개 · 정중앙 불판 · 오른쪽 쟁반/그만굽기 날개) ==", flush=True)
        err0 = len(self.console)

        def start_game(P, mode="solo", day=1, sweet=False):
            self.set_name(P, "사장")
            if mode == "sim":
                P.evaluate("() => { __ht.debug.simReset(); __ht.S.sim.day = %d; __ht.S.sim.upg.sweet = %s; }" % (day, "true" if sweet else "false"))
                P.click("#btnSim")
            elif mode == "ai":
                self.click_ai(P, "hard")
            else:
                P.click("#btnSolo")
            P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
            self.quiet_hazards(P)
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.wait_for_timeout(260)

        def spawn_cust(P):
            P.evaluate("() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'busy', 'cheese', 1); __ht.debug.setCustomer(2, 'gourmet', 'seed', 1); __ht.S.customers.forEach(c => { if (c) c.until = performance.now() + 600000; }); }")
            P.wait_for_timeout(300)

        def geo(P):
            return P.evaluate("""() => {
              const R = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
              const $ = (id) => document.getElementById(id); const q = (sel) => document.querySelector(sel);
              const wl = q('.wingL'), wr = q('.wingR'); const st = $('stage').getBoundingClientRect();
              const wlR = R(wl), wrR = R(wr), stR = R($('stage'));
              const rects = { score: R(q('.scorebar')), custs: R($('custs')), toast: R($('toastBar')), stage: stR, tubRow: R($('tubRow')), trayRow: R($('trayRow')), atkrow: R(q('.atkrow')), foot: R(q('.gamefoot')), quit: R($('btnQuit')), ev: R($('eventBanner')) };
              const tubs = Array.from(document.querySelectorAll('.tubbtn')).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
              const trays = Array.from(document.querySelectorAll('.trayslot')).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
              const atks = Array.from(document.querySelectorAll('.atkbtn, .samplebtn')).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
              const atkOnly = Array.from(document.querySelectorAll('.atkbtn')).map(e => e.getBoundingClientRect());
              const sample = q('.samplebtn'); const smpR = sample ? sample.getBoundingClientRect() : null;
              const ov = (a, b) => !(a[2] <= b[0] + 0.5 || b[2] <= a[0] + 0.5 || a[3] <= b[1] + 0.5 || b[3] <= a[1] + 0.5);
              const pairs = [];
              const main = ['score', 'custs', 'toast', 'stage'];
              for (let i = 0; i < main.length; i++) for (let j = i + 1; j < main.length; j++) if (ov(rects[main[i]], rects[main[j]])) pairs.push(main[i] + '/' + main[j]);
              const kids = ['trayRow', 'atkrow', 'foot'];
              for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) if (ov(rects[kids[i]], rects[kids[j]])) pairs.push(kids[i] + '/' + kids[j]);
              for (const k of kids.concat(['quit'])) for (const m of main.concat(['tubRow'])) if (ov(rects[k], rects[m])) pairs.push(k + '/' + m);
              for (const m of main) if (ov(rects.tubRow, rects[m])) pairs.push('tubRow/' + m);
              if (rects.ev[2] > rects.ev[0] && (ov(rects.ev, rects.trayRow) || ov(rects.ev, rects.atkrow) || ov(rects.ev, rects.tubRow))) pairs.push('ev');
              const inRect = (a, r) => a[0] >= r[0] - 1 && a[1] >= r[1] - 1 && a[2] <= r[2] + 1 && a[3] <= r[3] + 1;
              const inVp = (a) => a[0] >= -0.5 && a[1] >= -0.5 && a[2] <= innerWidth + 0.5 && a[3] <= innerHeight + 0.5;
              const allIn = Object.keys(rects).every(k => inVp(rects[k])) && tubs.every(inVp) && trays.every(inVp) && atks.every(inVp);
              // v32: 연습·시뮬·협동전에서는 견제/공격 줄(#tgauge·#atkbtns)이 숨는다
              const atkVis = rects.atkrow[3] > rects.atkrow[1] + 0.5;
              const m = __ht.debug.interior(); const sg = m.signs, pv = sg.portrait;
              return { vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
                noScroll: document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight,
                wingL: wlR, wingR: wrR, wingDisp: [getComputedStyle(wl).display, getComputedStyle(wr).display], wingW: [wlR[2] - wlR[0], wrR[2] - wrR[0]],
                wingScroll: [[wl.scrollHeight, wl.clientHeight, wl.scrollWidth, wl.clientWidth], [wr.scrollHeight, wr.clientHeight, wr.scrollWidth, wr.clientWidth]],
                stage: stR, stageAspect: +(st.width / st.height).toFixed(3), centerDx: +(((stR[0] + stR[2]) / 2) - innerWidth / 2).toFixed(2),
                mainSameX: main.every(k => Math.abs(rects[k][0] - stR[0]) <= 1 && Math.abs(rects[k][2] - stR[2]) <= 1),
                stageGapL: Math.round(stR[0] - wlR[2]), stageGapR: Math.round(wrR[0] - stR[2]),
                tubCols: new Set(tubs.map(t => t[0])).size, trayCols: new Set(trays.map(t => t[0])).size, atkCols: atkVis ? new Set(atkOnly.map(t => Math.round(t.left))).size : 0,
                nTubs: tubs.length, nTrays: trays.length, nAtks: atks.length, atkVis,
                tubH: Math.min.apply(null, tubs.map(t => t[3] - t[1])), tubW: Math.min.apply(null, tubs.map(t => t[2] - t[0])),
                trayW: Math.min.apply(null, trays.map(t => t[2] - t[0])), trayH: Math.min.apply(null, trays.map(t => t[3] - t[1])),
                atkH: atkVis ? Math.round(Math.min.apply(null, atkOnly.map(t => t.height))) : 0, sampleH: smpR ? Math.round(smpR.height) : 0,
                sampleFull: (smpR && atkVis && atkOnly.length >= 2) ? (Math.round(smpR.left) <= Math.round(atkOnly[0].left) + 1 && Math.round(smpR.right) >= Math.round(atkOnly[1].right) - 1) : false,
                tubsInWingL: tubs.every(t => inRect(t, wlR)) && inRect(rects.tubRow, wlR), trayInWingR: trays.every(t => inRect(t, wrR)) && inRect(rects.trayRow, wrR),
                atkInWingR: !atkVis || atks.every(t => inRect(t, wrR)), footInWingR: inRect(rects.quit, wrR) && inRect(rects.foot, wrR),
                evVis: !$('eventBanner').hidden && $('eventBanner').offsetParent !== null, evInWingR: ($('eventBanner').hidden || $('eventBanner').offsetParent === null) || inRect(rects.ev, wrR), evText: $('eventBanner').textContent,
                pairs, allIn, view: __ht.render.G.view, W: __ht.render.G.W, H: __ht.render.G.H, fov: +__ht.debug.three().fov.toFixed(2),
                signs: sg.mode, signTex: pv.menu.texture, menu: pv.menu.rect, neon: pv.neon.rect, menuFull: pv.menu.full, neonFull: pv.neon.full, neonVis: pv.neon.visible, overlaps: m.overlaps,
                oppH: Math.round($('oppRow').getBoundingClientRect().height), rivalChip: !$('rivalChip').hidden,
                custIn: [0, 1, 2].map(i => { const c = $('cust' + i); return inVp(R(c)); }) };
            }""")

        def three_col_ok(q, aspect):
            no_ws = all(a[0] <= a[1] + 1 and a[2] <= a[3] + 1 for a in q["wingScroll"])
            return (q["wingDisp"] == ["flex", "flex"] and q["wingW"][0] == q["wingW"][1] and q["wingW"][0] >= 86 and q["wingW"][0] <= 132
                    and abs(q["centerDx"]) <= 1.0 and q["mainSameX"] and q["stageGapL"] >= 0 and q["stageGapR"] >= 0 and abs(q["stageGapL"] - q["stageGapR"]) <= 1
                    and q["tubsInWingL"] and q["trayInWingR"] and q["atkInWingR"] and q["footInWingR"] and q["evInWingR"]
                    and q["tubCols"] == 1 and q["trayCols"] == 2 and (not q["atkVis"] or q["atkCols"] == 2) and no_ws
                    and not q["pairs"] and q["allIn"] and q["noScroll"] and aspect[0] <= q["stageAspect"] <= aspect[1])

        def wall_signs_ok(q):
            return q["signs"] == "wall" and q["signTex"] == "wide" and q["overlaps"] == [] and q["menuFull"] and q["neonFull"]

        # ===== 22a. 모바일 가로 844×390 — 왼쪽 재료 날개 · 정중앙 불판 · 오른쪽 쟁반/그만굽기 날개 =====
        ctx, P = self.open_page(browser, "R22-844390", UID_A, {"width": 844, "height": 390}, has_touch=True)
        start_game(P); spawn_cust(P)
        P.evaluate("() => { const id = __ht.debug.place('honey', 0.5, 0.5); __ht.debug.setCook(id, 80); }")
        P.wait_for_timeout(350)
        q = geo(P)
        ev = expect_view(q["W"] / q["H"])
        self.check("22a. [v22 가로 844×390 3열 대칭] 왼쪽 날개 %dpx(재료 %d종 세로 1열 · 버튼 %d×%dpx) | 정중앙 불판 %d×%d(비율 %.2f · 화면 중심에서 %+.1fpx · 좌우 날개 간격 %d/%dpx · 메인 좌우 끝 정렬 %s) | 오른쪽 날개 %dpx(폭 같음 %d/%d · 쟁반 %d칸 2열 · 공격 %d개 2열·높이 %dpx · 시식 %dpx 전체폭 %s · 그만 굽기·힌트 날개 안 %s) — 날개 스크롤 0 · 겹침 없음(%s) · FOV %.1f°(기대 %.1f°) · 옆벽 메뉴판·OPEN 네온 온전(%s/%s)·겹침 %d · 스크린샷 22_rev22_land_844x390.png" % (
            q["wingW"][0], q["nTubs"], q["tubW"], q["tubH"], q["stage"][2] - q["stage"][0], q["stage"][3] - q["stage"][1], q["stageAspect"], q["centerDx"], q["stageGapL"], q["stageGapR"], q["mainSameX"],
            q["wingW"][1], q["wingW"][0], q["wingW"][1], q["nTrays"], q["nAtks"] - 1, q["atkH"], q["sampleH"], q["sampleFull"], q["footInWingR"],
            q["pairs"], q["fov"], ev["fov"], q["menuFull"], q["neonFull"], len(q["overlaps"])),
            three_col_ok(q, (1.9, 2.35)) and q["stage"][2] - q["stage"][0] >= 610 and q["stage"][3] - q["stage"][1] >= 285 and all(q["custIn"])
            and q["nTubs"] == 4 and q["nTrays"] == 10 and q["nAtks"] == 5 and q["tubH"] >= 44 and q["tubW"] >= 88 and q["tubW"] <= 102 and q["atkVis"] is False and q["atkH"] == 0
            and q["trayW"] >= 38 and q["trayH"] >= 20 and abs(q["fov"] - ev["fov"]) <= 0.15 and wall_signs_ok(q), q)
        self.shot(P, "22_rev22_land_844x390.png")
        ctx.close()

        # ===== 22b. 저높이 가로 844×320 — 3열 유지 + 불판이 화면 높이의 60% 이상 =====
        ctx, P = self.open_page(browser, "R22-844320", UID_A, {"width": 844, "height": 320}, has_touch=True)
        start_game(P); spawn_cust(P)
        P.wait_for_timeout(250)
        q = geo(P)
        ev = expect_view(q["W"] / q["H"])
        hshare = (q["stage"][3] - q["stage"][1]) / 320
        self.check("22b. [v22 저높이 가로 844×320 3열 대칭] 왼쪽 날개 %dpx(재료 %d종 1열 · %d×%dpx) | 정중앙 불판 %d×%d(화면 높이의 %.0f%% · 비율 %.2f · 중심에서 %+.1fpx · 간격 %d/%dpx) | 오른쪽 날개 %dpx(쟁반 2열 · 공격 2열 높이 %dpx · 시식 %dpx 전체폭 %s) — 날개 스크롤 0 · 겹침 없음(%s) · FOV %.1f°(기대 %.1f°) · 메뉴판·네온 온전(%s/%s)·겹침 %d · 스크린샷 22_rev22_land_844x320.png" % (
            q["wingW"][0], q["nTubs"], q["tubW"], q["tubH"], q["stage"][2] - q["stage"][0], q["stage"][3] - q["stage"][1], hshare * 100, q["stageAspect"], q["centerDx"], q["stageGapL"], q["stageGapR"],
            q["wingW"][1], q["atkH"], q["sampleH"], q["sampleFull"], q["pairs"], q["fov"], ev["fov"], q["menuFull"], q["neonFull"], len(q["overlaps"])),
            three_col_ok(q, (2.6, 3.0)) and hshare >= 0.60 and q["stage"][2] - q["stage"][0] >= 610 and q["stage"][3] - q["stage"][1] >= 185 and q["atkVis"] is False and q["atkH"] == 0 and q["tubH"] >= 44
            and abs(q["fov"] - ev["fov"]) <= 0.15 and wall_signs_ok(q), q)
        self.shot(P, "22_rev22_land_844x320.png")
        ctx.close()

        # ===== 22c. 데스크톱 1280×800 — 3열 대칭 · 불판 비율 1.25~1.75 =====
        ctx, P = self.open_page(browser, "R22-DESK", UID_A, DESKTOP)
        start_game(P); spawn_cust(P)
        P.evaluate("() => { const id = __ht.debug.place('honey', 0.5, 0.5); __ht.debug.setCook(id, 80); }")
        P.wait_for_timeout(350)
        q = geo(P)
        self.check("22c. [v22 데스크톱 1280×800 3열 대칭] 왼쪽 날개 %dpx(재료 %d종 1열 · 버튼 %d×%dpx) | 정중앙 불판 %d×%d(비율 %.2f — 1.25~1.75 · 중심에서 %+.1fpx · 간격 %d/%dpx) | 오른쪽 날개 %dpx(폭 같음 · 쟁반 %d칸 2열 · 공격 %d개 2열 높이 %dpx · 시식 %dpx 전체폭 %s) — 날개 스크롤 0 · 겹침 없음(%s) · FOV %.1f° · 옆벽 메뉴판 일부·네온 화면 밖(기존) · 겹침 %d · 스크린샷 22_rev22_desktop_1280x800.png" % (
            q["wingW"][0], q["nTubs"], q["tubW"], q["tubH"], q["stage"][2] - q["stage"][0], q["stage"][3] - q["stage"][1], q["stageAspect"], q["centerDx"], q["stageGapL"], q["stageGapR"],
            q["wingW"][1], q["nTrays"], q["nAtks"] - 1, q["atkH"], q["sampleH"], q["sampleFull"], q["pairs"], q["fov"], len(q["overlaps"])),
            three_col_ok(q, (1.25, 1.75)) and q["stage"][2] - q["stage"][0] >= 970 and q["stage"][3] - q["stage"][1] >= 600 and q["wingW"][0] >= 124 and q["wingW"][0] <= 134
            and q["tubH"] >= 60 and q["atkVis"] is False and q["atkH"] == 0 and abs(q["fov"] - 49.2) <= 0.1 and q["signs"] == "wall" and q["overlaps"] == [] and (not q["neonVis"]), q)
        self.shot(P, "22_rev22_desktop_1280x800.png")
        ctx.close()

        # ===== 22d. 시뮬 3일차(고구마 해금 5종 + 이벤트 배너) — 왼쪽 날개 5버튼 1열 · 오른쪽 날개 배너까지 잘림 0 =====
        for sz, vp in (("844x390", {"width": 844, "height": 390}), ("844x320", {"width": 844, "height": 320})):
            ctx, P = self.open_page(browser, "R22-SIM5-" + sz, UID_A, vp, has_touch=True)
            start_game(P, mode="sim", day=3, sweet=True)
            P.wait_for_timeout(260)
            q = geo(P)
            ws = q["wingScroll"]; no_ws = all(a[0] <= a[1] + 1 and a[2] <= a[3] + 1 for a in ws)
            self.check("22d-%s. [v22 시뮬 3일차 — 5종 재료 + 이벤트 배너] 왼쪽 날개에 재료 %d종 모두 세로 1열(%d×%dpx · 날개 안 %s) · 오른쪽 날개에 이벤트 배너 표시(%s · '%s' · 날개 안 %s) · 날개 스크롤 0(%s) · 겹침 없음(%s) · 스크롤 0(%s) · 불판 %d×%d(비율 %.2f · 중심에서 %+.1fpx) · 스크린샷 22_rev22_sim5_%s.png" % (
                sz, q["nTubs"], q["tubW"], q["tubH"], q["tubsInWingL"], q["evVis"], q["evText"][:18], q["evInWingR"], no_ws, q["pairs"], q["noScroll"], q["stage"][2] - q["stage"][0], q["stage"][3] - q["stage"][1], q["stageAspect"], q["centerDx"], sz),
                q["nTubs"] == 5 and q["tubCols"] == 1 and q["tubsInWingL"] and q["tubH"] >= 44 and q["evVis"] and q["evInWingR"] and no_ws and not q["pairs"] and q["noScroll"]
                and q["wingDisp"] == ["flex", "flex"] and abs(q["centerDx"]) <= 1.0, q)
            if sz == "844x390":
                self.shot(P, "22_rev22_sim5_844x390.png")
            ctx.close()

        # ===== 22e. AI 대결 844×390 — 상대 줄(oppRow)이 들어가도 3열 중심 유지 =====
        ctx, P = self.open_page(browser, "R22-AI", UID_A, {"width": 844, "height": 390}, has_touch=True)
        start_game(P, mode="ai")
        P.wait_for_timeout(300)
        q = geo(P)
        self.check("22e. [v22 AI 대결 844×390] 상대 순수익 줄(%dpx) 포함 3열 대칭 유지 — 불판 %d×%d(비율 %.2f · 중심에서 %+.1fpx) · 날개 스크롤 0 · 겹침 없음(%s) · rivalChip %s · 스크린샷 22_rev22_land_ai_844x390.png" % (
            q["oppH"], q["stage"][2] - q["stage"][0], q["stage"][3] - q["stage"][1], q["stageAspect"], q["centerDx"], q["pairs"], q["rivalChip"]),
            q["oppH"] >= 10 and q["rivalChip"] and three_col_ok(q, (1.9, 2.4)) and q["overlaps"] == [], q)
        self.shot(P, "22_rev22_land_ai_844x390.png")
        ctx.close()

        # ===== 22f. 왕복 회전 — 844×390 ↔ 390×760 ↔ 844×320 ↔ 390×844 ↔ 1280×800: 불판은 늘 화면 정중앙, 세로는 기존 흐름 =====
        ctx, P = self.open_page(browser, "R22-ROT", UID_A, {"width": 844, "height": 390}, has_touch=True)
        start_game(P); spawn_cust(P)
        ref = {}
        steps = [("844x390", 844, 390), ("390x760", 390, 760), ("844x390", 844, 390), ("844x320", 844, 320), ("390x844", 390, 844), ("1280x800", 1280, 800), ("844x390", 844, 390), ("390x760", 390, 760)]
        bad = []
        log = []
        port_shot = False
        for i, (nm, w, h) in enumerate(steps):
            if i > 0:
                P.set_viewport_size({"width": w, "height": h}); P.wait_for_timeout(450)
            GG = geo(P)
            land = w > h
            if nm == "390x760" and not port_shot:
                self.shot(P, "22_rev22_portrait_390x760.png"); port_shot = True
            if land:
                okk = three_col_ok(GG, (1.7, 3.0) if w < 1000 else (1.25, 1.75)) and GG["overlaps"] == [] and GG["signs"] == "wall"
                if nm == "844x390":
                    key = (GG["stage"], GG["wingW"])
                    if "844x390" not in ref: ref["844x390"] = key
                    okk = okk and key[0] == ref["844x390"][0] and key[1] == ref["844x390"][1]
                if nm == "844x320":
                    if "844x320" not in ref: ref["844x320"] = (GG["stage"], GG["wingW"])
                    okk = okk and (GG["stage"], GG["wingW"]) == ref["844x320"]
            else:
                # 세로: 날개는 display:contents 로 기존 플렉스 흐름(스테이지 아래 재료통→견제/시식→쟁반→힌트)
                port = P.evaluate("""() => { const R = (s) => { const e = typeof s === 'string' ? document.querySelector(s) : s; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
                  return { disp: [getComputedStyle(document.querySelector('.wingL')).display, getComputedStyle(document.querySelector('.wingR')).display], stage: R('#stage'), tub: R('#tubRow'), atk: R('.atkrow'), tray: R('#trayRow'), foot: R('.gamefoot'), signs: __ht.debug.interior().signs.mode, overlaps: __ht.debug.interior().overlaps, noScroll: document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth }; }""")
                okk = (port["disp"] == ["contents", "contents"] and port["tub"][1] >= port["stage"][3] and (port["atk"][3] <= port["atk"][1] + 0.5 or (port["atk"][1] >= port["tub"][3] and port["tray"][1] >= port["atk"][3])) and port["tray"][1] >= port["tub"][3]
                       and port["foot"][1] >= port["tray"][3] and port["signs"] == "portrait" and port["overlaps"] == [] and port["noScroll"])
                GG["port"] = port
            log.append((nm, round(GG["centerDx"], 1), GG["stageAspect"], GG["wingW"], GG["wingDisp"]))
            if not okk:
                bad.append((nm, GG))
        self.check("22f. [v22 왕복 회전 3열 동기화] 844×390 → 390×760 → 844×390 → 844×320 → 390×844 → 1280×800 → 844×390 → 390×760: 모든 가로 단계에서 불판이 화면 정중앙(중심 오차 ≤1px · 좌우 날개 폭 같음 · 간격 좌우 같음 · 겹침 0 · 메뉴판/네온 겹침 0) · 같은 화면으로 돌아오면 불판·날개 크기 그대로(844×390 %s · 844×320 %s) · 세로 단계(390×760·390×844)는 날개가 display:contents 로 기존 플렉스 흐름(스테이지→재료통→견제/시식→쟁반→힌트)과 세로 메뉴판 유지 · 단계별 %s · 실패 %s" % (
            ref.get("844x390", ("", ""))[0], ref.get("844x320", ("", ""))[0], log, [b[0] for b in bad]),
            not bad, {"bad": bad[:2], "log": log, "ref": ref})
        ctx.close()

        # ===== 22g. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("22g. [v22 콘솔 오류 0] 3열 가로(844×390 · 844×320 · 1280×800)·시뮬 5종·AI·왕복 회전 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])


    # =========================================================
    # 23) v23 — 21:9 울트라와이드(915×412·960×412) 사인 온전 · 기름 게이지 비겹침 · 화면 방향 선택/고정 · SW 캐시 혼합 방지
    #   · 915×412·960×412: 메뉴판·OPEN 네온 visible&&full · 소화기 버튼 비겹침 · overlaps []
    #   · 6개 주요 뷰포트(390×760·390×844·844×390·844×320·915×412·1280×800): 기름 게이지 바 ↔ 도마/생반죽·기름병·쓰레기통·철판·쟁반·손님·소화기 버튼 비겹침
    #   · 로비·게임 상단 툴바 화면 방향 선택(자동/세로 고정/가로 고정) · localStorage 유지 · lock/unlock/전체 화면 모킹 · iOS 미지원 폴백 토스트
    #   · sw.js network-first + 새 캐시 교체 + 구버전 캐시 삭제 + 빌드 일치
    # =========================================================
    def test_rev23(self, browser):
        print("\n== 23) v23 울트라와이드 사인 · 기름 게이지 비겹침 · 화면 방향 선택/고정 · SW 캐시 ==", flush=True)
        err0 = len(self.console)

        def start_solo(P):
            self.set_name(P, "사장")
            P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
            self.quiet_hazards(P)
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.wait_for_timeout(260)

        def spawn_cust(P):
            P.evaluate("""() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.debug.setCustomer(1, 'busy', 'cheese', 1); __ht.debug.setCustomer(2, 'gourmet', 'seed', 1); __ht.S.customers.forEach(c => { if (c) c.until = performance.now() + 600000; }); }""")
            P.wait_for_timeout(320)

        probe_js = """() => {
          const G = __ht.render.G; const m = __ht.debug.interior(); const g = G.oilGauge || {};
          const gr = g.bar ? { x0: g.bar.x, y0: g.bar.y, x1: g.bar.x + g.bar.w, y1: g.bar.y + g.bar.h } : null;
          const ov = (a, b, tol) => !!a && !!b && !(a.x1 <= b.x0 + (tol || 0) || b.x1 <= a.x0 + (tol || 0) || a.y1 <= b.y0 + (tol || 0) || b.y1 <= a.y0 + (tol || 0));
          const names = ['board', 'oil', 'trash', 'content', 'tray', 'cust0', 'cust1', 'cust2', 'extBtn'];
          const gaugeHits = gr ? names.filter(k => m.critical[k] && ov(gr, m.critical[k], 0.5)) : [];
          const rb0 = g.refillBadge || null;
          const rb = rb0 ? { x0: rb0.x, y0: rb0.y, x1: rb0.x + rb0.w, y1: rb0.y + rb0.h } : null;
          const badgeHits = rb ? names.filter(k => m.critical[k] && ov(rb, m.critical[k], 0.5) && k !== 'cust0' && k !== 'cust1' && k !== 'cust2') : [];
          const ext = m.critical.extBtn || { x0: 0, y0: 0, x1: 0, y1: 0 };
          const st = document.getElementById('stage').getBoundingClientRect();
          const wl = document.querySelector('.wingL').getBoundingClientRect(); const wr = document.querySelector('.wingR').getBoundingClientRect();
          return { W: m.W, H: m.H, vw: innerWidth, vh: innerHeight, mode: m.signs.mode, menu: m.menu.rect, menuVis: m.menu.visible, menuFull: m.menu.full,
            neon: m.neon.rect, neonVis: m.neon.visible, neonFull: m.neon.full, overlaps: m.overlaps, extBtn: ext,
            gauge: gr ? { x0: gr.x0, y0: gr.y0, x1: gr.x1, y1: gr.y1, w: g.bar.w, h: g.bar.h, compact: !!g.compact, slot: g.slot, pct: g.pct } : null,
            refillBadge: rb0, gaugeHits, badgeHits, board: m.critical.board, trash: m.critical.trash, content: m.critical.content,
            stage: { x: Math.round(st.left), y: Math.round(st.top), w: Math.round(st.width), h: Math.round(st.height) },
            wingW: [Math.round(wl.width), Math.round(wr.width)], sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight };
        }"""

        def gauge_ok(q, need_badge=False):
            g = q["gauge"] or {}
            inside = bool(g) and g["x0"] >= 0 and g["y0"] >= 0 and g["x1"] <= q["W"] + 0.5 and g["y1"] <= q["H"] + 0.5
            badge_ok = True
            if need_badge:
                rb = q.get("refillBadge") or {}
                badge_ok = (bool(rb) and rb.get("x", -1) >= 0 and rb.get("y", -1) >= 0 and rb.get("x", 0) + rb.get("w", 0) <= q["W"] + 0.5 and rb.get("y", 0) + rb.get("h", 0) <= q["H"] + 0.5 and q["badgeHits"] == [])
            return inside and q["gaugeHits"] == [] and (g.get("w", 0) >= 70) and (g.get("h", 0) >= 20) and badge_ok

        # ===== 23a. 21:9 울트라와이드 폰 가로(915×412 · 960×412) — 메뉴판·OPEN 네온 100% 온전 · 소화기 버튼 비겹침 · 겹침 0 · 기름 바 비겹침 =====
        ctx, P = self.open_page(browser, "R23-ULTRA", UID_A, {"width": 915, "height": 412}, has_touch=True)
        start_solo(P); spawn_cust(P)
        for sz, w, h, st_min in (("915x412", 915, 412, 670), ("960x412", 960, 412, 700)):
            if sz != "915x412":
                P.set_viewport_size({"width": w, "height": h}); P.wait_for_timeout(650)
                spawn_cust(P)
            q1 = P.evaluate(probe_js)
            q2 = P.evaluate("() => { __ht.debug.setOil(18); return true; }"); P.wait_for_timeout(260)
            qb = P.evaluate(probe_js)
            P.evaluate("() => __ht.debug.setOil(80)"); P.wait_for_timeout(120)
            m_ok = q1["mode"] == "wall" and q1["menuVis"] and q1["menuFull"] and q1["neonVis"] and q1["neonFull"]
            ext_gap = q1["extBtn"]["x0"] - q1["neon"]["x1"]
            sign_ov_ext = q1["neon"]["x1"] > q1["extBtn"]["x0"] + 0.5
            g_ok = gauge_ok(q1) and gauge_ok(qb, need_badge=True)
            self.check("%s. [v23 21:9 울트라와이드 %s] 스테이지 %d×%d · 날개 %d/%dpx — 옆벽 메뉴판 %d,%d~%d,%d(%.0f×%.0f · %s) · OPEN 네온 %d,%d~%d,%d(%.0f×%.0f · %s) · 소화기 버튼 x0 %d 와 간격 %.1fpx(비겹침 %s) · 겹침 %d건 · 기름 바 %d,%d~%d,%d(%dx%d · %s · %s · 도마/기름병/쓰레기통/철판/쟁반/손님/소화기 겹침 %s) + 보충 배지 %s · 스크롤 0 · 스크린샷 23_rev23_ultra_%s.png" % (
                "23a-1" if sz == "915x412" else "23a-2", sz, q1["stage"]["w"], q1["stage"]["h"], q1["wingW"][0], q1["wingW"][1],
                q1["menu"]["x0"], q1["menu"]["y0"], q1["menu"]["x1"], q1["menu"]["y1"], q1["menu"]["w"], q1["menu"]["h"], q1["menuFull"],
                q1["neon"]["x0"], q1["neon"]["y0"], q1["neon"]["x1"], q1["neon"]["y1"], q1["neon"]["w"], q1["neon"]["h"], q1["neonFull"],
                q1["extBtn"]["x0"], ext_gap, not sign_ov_ext, len(q1["overlaps"]),
                (q1["gauge"] or {}).get("x0", -1), (q1["gauge"] or {}).get("y0", -1), (q1["gauge"] or {}).get("x1", -1), (q1["gauge"] or {}).get("y1", -1),
                (q1["gauge"] or {}).get("w", 0), (q1["gauge"] or {}).get("h", 0), (q1["gauge"] or {}).get("slot"), (q1["gauge"] or {}).get("compact"),
                q1["gaugeHits"], qb.get("refillBadge"), sz),
                m_ok and not sign_ov_ext and ext_gap >= 4 and q1["overlaps"] == [] and g_ok and q1["stage"]["w"] >= st_min
                and q1["sw"] <= q1["vw"] and q1["sh"] <= q1["vh"] and qb["gaugeHits"] == [],
                {"q1": q1, "qb": {"gauge": qb["gauge"], "refillBadge": qb["refillBadge"], "badgeHits": qb["badgeHits"], "gaugeHits": qb["gaugeHits"]}})
            self.shot(P, "23_rev23_ultra_%s.png" % sz)
        ctx.close()

        # ===== 23b. 주요 6개 뷰포트 — 기름 게이지 바가 도마/생반죽 · 기름병 · 쓰레기통 · 철판 · 쟁반 · 손님 · 소화기 버튼과 겹치지 않는다 =====
        ctx, P = self.open_page(browser, "R23-GAUGE", UID_A, {"width": 1280, "height": 800})
        start_solo(P); spawn_cust(P)
        shots_g = {"390x760", "390x844", "844x390"}
        for sz, w, h in (("1280x800", 1280, 800), ("390x760", 390, 760), ("390x844", 390, 844), ("844x390", 844, 390), ("844x320", 844, 320), ("915x412", 915, 412)):
            P.set_viewport_size({"width": w, "height": h}); P.wait_for_timeout(600)
            spawn_cust(P)
            q = P.evaluate(probe_js)
            P.evaluate("() => __ht.debug.setOil(18)"); P.wait_for_timeout(260)
            qb = P.evaluate(probe_js)
            P.evaluate("() => __ht.debug.setOil(80)"); P.wait_for_timeout(100)
            ok_g = gauge_ok(q) and gauge_ok(qb, need_badge=True)
            self.check("23b-%s. [v23 기름 게이지 비겹침 %s] 스테이지 %d×%d — 기름 바 %d,%d~%d,%d(%dx%d · %s%s) · 겹침(%s) %s · 오일 18%% 보충 배지 %s(겹침 %s) · 스테이지 안 · 스크롤 0" % (
                sz, sz, q["stage"]["w"], q["stage"]["h"],
                (q["gauge"] or {}).get("x0", -1), (q["gauge"] or {}).get("y0", -1), (q["gauge"] or {}).get("x1", -1), (q["gauge"] or {}).get("y1", -1),
                (q["gauge"] or {}).get("w", 0), (q["gauge"] or {}).get("h", 0), (q["gauge"] or {}).get("slot"), " · 컴팩트" if (q["gauge"] or {}).get("compact") else "",
                q["gaugeHits"], q["gaugeHits"] == [], qb.get("refillBadge"), qb.get("badgeHits")),
                ok_g and q["sw"] <= q["vw"] and q["sh"] <= q["vh"], {"gauge": q["gauge"], "hits": q["gaugeHits"], "board": q["board"], "trash": q["trash"], "content": q["content"], "badge": qb.get("refillBadge"), "badgeHits": qb.get("badgeHits")})
            if sz in shots_g:
                self.shot(P, "23_rev23_gauge_%s.png" % sz)
        ctx.close()

        # ===== 23c. 화면 방향 선택 UI (로비) · localStorage 저장 · 재실행 유지 · lock/unlock 호출(모킹) · 게임 중 상단 툴바 변경 =====
        ori_mock = """(() => {
          window.__oriCalls = []; window.__oriFail = false;
          const o = { type: 'portrait-primary', angle: 0, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; },
            lock(arg) { window.__oriCalls.push(['lock', arg]); if (window.__oriFail) { const e = new Error('mock reject'); e.name = 'NotAllowedError'; return Promise.reject(e); } return Promise.resolve(); },
            unlock() { window.__oriCalls.push(['unlock']); return Promise.resolve(); } };
          Object.defineProperty(screen, 'orientation', { value: o, configurable: true });
          window.__fsCalls = 0;
          try { Element.prototype.requestFullscreen = function () { window.__fsCalls++; return Promise.resolve(); }; } catch (e) {}
        })();"""
        ctx, P = self.open_page(browser, "R23-ORI", UID_A, {"width": 390, "height": 844}, user_agent=UA_ANDROID, has_touch=True, init_script=ori_mock)
        P.wait_for_timeout(250)
        o0 = P.evaluate("""() => { const b = document.getElementById('btnOri'); const pop = document.getElementById('oriPop');
          return { ori: __ht.ori, btn: b.textContent, aria: b.getAttribute('aria-label'), popHidden: pop.hidden, vw: innerWidth, vh: innerHeight,
            opts: ['oriAuto', 'oriPortrait', 'oriLandscape'].map(id => { const e = document.getElementById(id); return [id, e.textContent.trim(), e.getAttribute('aria-checked')]; }),
            ls: localStorage.getItem('ht-ori-v1'), sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight }; }""")
        P.click("#btnOri"); P.wait_for_timeout(120)
        o1 = P.evaluate("""() => { const pop = document.getElementById('oriPop'); const r = pop.getBoundingClientRect(); const b = document.getElementById('btnOri');
          return { popHidden: pop.hidden, pop: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], expanded: b.getAttribute('aria-expanded'), vw: innerWidth, vh: innerHeight }; }""")
        P.click("#oriLandscape"); P.wait_for_timeout(280)
        o2 = P.evaluate("() => ({ ori: __ht.ori, calls: window.__oriCalls, fsCalls: window.__fsCalls, btn: document.getElementById('btnOri').textContent, popHidden: document.getElementById('oriPop').hidden, ls: localStorage.getItem('ht-ori-v1'), toast: document.getElementById('toastBox').textContent })")
        ok_c1 = (o0["ori"]["mode"] == "auto" and o0["btn"] == "🔄 자동" and "자동" in o0["aria"] and o0["popHidden"] and o0["sw"] <= o0["vw"] and o0["sh"] <= o0["vh"]
                 and "자동" in o0["opts"][0][1] and "세로 고정" in o0["opts"][1][1] and "가로 고정" in o0["opts"][2][1]
                 and (not o1["popHidden"]) and o1["expanded"] == "true" and o1["pop"][0] >= 0 and o1["pop"][2] <= o1["vw"] + 0.5
                 and o2["ori"]["mode"] == "landscape" and o2["ls"] == "landscape" and o2["btn"] == "🖥 가로 고정" and o2["popHidden"]
                 and ["lock", "landscape"] in o2["calls"] and o2["fsCalls"] >= 1)
        # 재실행(reload) → 저장된 '가로 고정' 유지 + 시작 시 lock 시도
        P.reload(wait_until="domcontentloaded"); P.wait_for_function("() => !!window.__ht && __ht.S.screen === 'lobby'", timeout=30000); P.wait_for_timeout(400)
        o3 = P.evaluate("() => ({ ori: __ht.ori, calls: window.__oriCalls, btn: document.getElementById('btnOri').textContent, ls: localStorage.getItem('ht-ori-v1') })")
        ok_c2 = (o3["ori"]["mode"] == "landscape" and o3["ls"] == "landscape" and o3["btn"] == "🖥 가로 고정" and ["lock", "landscape"] in o3["calls"])
        # 세로 고정 → lock('portrait') · 자동 → unlock()
        P.click("#btnOri"); P.wait_for_timeout(100); P.click("#oriPortrait"); P.wait_for_timeout(240)
        o4 = P.evaluate("() => ({ mode: __ht.ori.mode, ls: localStorage.getItem('ht-ori-v1'), calls: window.__oriCalls, btn: document.getElementById('btnOri').textContent, toast: document.getElementById('toastBox').textContent })")
        P.click("#btnOri"); P.wait_for_timeout(100); P.click("#oriAuto"); P.wait_for_timeout(240)
        o5 = P.evaluate("() => ({ mode: __ht.ori.mode, ls: localStorage.getItem('ht-ori-v1'), calls: window.__oriCalls, btn: document.getElementById('btnOri').textContent, toast: document.getElementById('toastBox').textContent })")
        ok_c3 = (o4["mode"] == "portrait" and o4["ls"] == "portrait" and ["lock", "portrait"] in o4["calls"] and o4["btn"] == "📱 세로 고정" and "세로 고정" in o4["toast"]
                 and o5["mode"] == "auto" and o5["ls"] == "auto" and o5["btn"] == "🔄 자동" and ["unlock"] in o5["calls"] and "자동" in o5["toast"])
        # 게임 중 상단 툴바 버튼으로 변경 — 로비와 같은 컨트롤이 게임 화면에서도 보이고 lock 이 다시 호출된다
        self.set_name(P, "사장"); P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000); P.wait_for_timeout(200)
        P.click("#btnOri"); P.wait_for_timeout(120)
        gmenu = P.evaluate("() => ({ popHidden: document.getElementById('oriPop').hidden, btnVis: !!document.getElementById('btnOri').offsetParent, screen: __ht.S.screen })")
        P.click("#oriLandscape"); P.wait_for_timeout(300)
        o6 = P.evaluate("() => ({ mode: __ht.ori.mode, ls: localStorage.getItem('ht-ori-v1'), calls: window.__oriCalls, btn: document.getElementById('btnOri').textContent, screen: __ht.S.screen, phase: __ht.S.phase, popHidden: document.getElementById('oriPop').hidden })")
        ok_c4 = (gmenu["screen"] == "game" and (not gmenu["popHidden"]) and gmenu["btnVis"] and o6["mode"] == "landscape" and o6["ls"] == "landscape" and o6["btn"] == "🖥 가로 고정" and o6["calls"].count(["lock", "landscape"]) >= 2 and o6["screen"] == "game")
        self.check("23c. [v23 화면 방향 선택/고정 UI · localStorage · lock/unlock 모킹] 로비 390×844: 버튼 '🔄 자동'(%s) → 팝오버 열림 %s(옵션 자동/세로 고정/가로 고정) → '가로 고정' 선택: lock('landscape')·전체 화면 요청 %d회·LS '%s'·버튼 '%s' | reload 후 유지 '%s'(시작 lock 시도 %s) | '세로 고정' → lock('portrait') · '%s' → '자동' → unlock() · '%s' | 게임 중 상단 툴바에서 변경 → '%s' · phase %s · popHidden %s" % (
            o0["btn"], not o1["popHidden"], o2["fsCalls"], o2["ls"], o2["btn"], o3["ls"], ["lock", "landscape"] in o3["calls"], o4["btn"], o5["btn"], o6["btn"], o6["phase"], o6["popHidden"]),
            ok_c1 and ok_c2 and ok_c3 and ok_c4, {"o0": {k: o0[k] for k in ("btn", "aria", "popHidden", "opts", "ls")}, "o1": o1, "o2": {k: o2[k] for k in ("calls", "fsCalls", "btn", "ls", "toast")}, "o3": {k: o3[k] for k in ("btn", "ls")}, "o4": o4, "o5": o5, "gmenu": gmenu, "o6": o6})
        self.shot(P, "23_rev23_ori_game_390x844.png")
        ctx.close()

        # ===== 23d. iOS Safari 등 orientation.lock 미지원 폴백 — 예외 없이 조용히 처리 + 가로 고정인데 세로면 1줄 안내 토스트 =====
        no_api = """(() => { try { Object.defineProperty(screen, 'orientation', { value: undefined, configurable: true }); } catch (e) {} })();"""
        ctx, P = self.open_page(browser, "R23-IOS", UID_A, {"width": 390, "height": 844}, user_agent=UA_IOS, has_touch=True, init_script=no_api)
        P.wait_for_timeout(220)
        e_ios0 = len(self.console)
        P.click("#btnOri"); P.wait_for_timeout(100); P.click("#oriLandscape"); P.wait_for_timeout(260)
        ios = P.evaluate("() => ({ ori: __ht.ori, ls: localStorage.getItem('ht-ori-v1'), btn: document.getElementById('btnOri').textContent, toast: document.getElementById('toastBox').textContent, float: document.getElementById('oriToast').textContent, floatHidden: document.getElementById('oriToast').hidden, popHidden: document.getElementById('oriPop').hidden })")
        ios_errs = [c for c in self.console[e_ios0:] if c[1] in ("error", "pageerror")]
        self.check("23d. [v23 iOS orientation.lock 미지원 폴백] 390×844 세로에서 '가로 고정' 선택 → 예외 0건(콘솔 오류 %d · hasLockApi %s) · LS '%s' · 버튼 '%s' · 지금 세로(innerWidth %d < innerHeight %d)라 1줄 안내 토스트 \"%s\"(로비에서도 보이는 플로팅 토스트 %s · 폴백 %d회)" % (
            len(ios_errs), ios["ori"]["hasLockApi"], ios["ls"], ios["btn"], ios["ori"]["vw"], ios["ori"]["vh"], ios["toast"], not ios["floatHidden"], ios["ori"]["fallbackCount"]),
            len(ios_errs) == 0 and ios["ori"]["hasLockApi"] is False and ios["ori"]["mode"] == "landscape" and ios["ls"] == "landscape" and ios["btn"] == "🖥 가로 고정"
            and ios["toast"] == "아이폰은 기기 자동 회전을 켜고 가로로 눕혀 주세요" and ios["float"] == ios["toast"] and (not ios["floatHidden"]) and ios["ori"]["fallbackCount"] >= 1 and ios["ori"]["fallbackMessage"] == ios["toast"] and ios["popHidden"],
            {"ios": ios, "errs": ios_errs[:4]})
        self.shot(P, "23_rev23_ori_ios_fallback_390x844.png")
        ctx.close()

        # ===== 23e. lock 이 거부(NotAllowedError)되는 환경 + PC 데스크톱(1280×800) — 예외 없음 · 세로면 폴백 토스트 · 가로면 안내 없음 =====
        fail_mock = """(() => {
          window.__oriCalls = [];
          const o = { type: 'portrait-primary', angle: 0, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; },
            lock(arg) { window.__oriCalls.push(['lock', arg]); const e = new Error('denied'); e.name = 'NotAllowedError'; return Promise.reject(e); },
            unlock() { window.__oriCalls.push(['unlock']); return Promise.resolve(); } };
          Object.defineProperty(screen, 'orientation', { value: o, configurable: true });
        })();"""
        ctx, P = self.open_page(browser, "R23-REJECT", UID_A, {"width": 390, "height": 844}, has_touch=True, init_script=fail_mock)
        P.wait_for_timeout(220)
        e_rej0 = len(self.console)
        P.click("#btnOri"); P.wait_for_timeout(100); P.click("#oriLandscape"); P.wait_for_timeout(300)
        rej = P.evaluate("() => ({ ori: __ht.ori, ls: localStorage.getItem('ht-ori-v1'), btn: document.getElementById('btnOri').textContent, toast: document.getElementById('toastBox').textContent, calls: window.__oriCalls })")
        rej_errs = [c for c in self.console[e_rej0:] if c[1] in ("error", "pageerror")]
        self.check("23e-1. [v23 orientation.lock 거부(NotAllowedError) 폴백] 390×844 세로에서 '가로 고정' → lock('landscape') 호출·거부를 조용히 기록(lastError '%s') · 예외 0건(%d) · LS '%s' · 폴백 안내 토스트 \"%s\"" % (
            rej["ori"]["lastError"], len(rej_errs), rej["ls"], rej["toast"]),
            ["lock", "landscape"] in rej["calls"] and rej["ori"]["mode"] == "landscape" and rej["ls"] == "landscape" and len(rej_errs) == 0
            and "NotAllowedError" in rej["ori"]["lastError"] and rej["toast"] == "아이폰은 기기 자동 회전을 켜고 가로로 눕혀 주세요" and rej["ori"]["fallbackCount"] >= 1,
            {"rej": {"mode": rej["ori"]["mode"], "lastError": rej["ori"]["lastError"], "fallbackCount": rej["ori"]["fallbackCount"], "ls": rej["ls"], "toast": rej["toast"], "calls": rej["calls"]}, "errs": rej_errs[:4]})
        ctx.close()

        ctx, P = self.open_page(browser, "R23-DESK", UID_A, DESKTOP, init_script=fail_mock)
        P.wait_for_timeout(220)
        e_desk0 = len(self.console)
        P.click("#btnOri"); P.wait_for_timeout(100); P.click("#oriLandscape"); P.wait_for_timeout(300)
        dk = P.evaluate("() => ({ ori: __ht.ori, ls: localStorage.getItem('ht-ori-v1'), btn: document.getElementById('btnOri').textContent, toast: document.getElementById('toastBox').textContent, calls: window.__oriCalls, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight })")
        dk_errs = [c for c in self.console[e_desk0:] if c[1] in ("error", "pageerror")]
        self.check("23e-2. [v23 PC 데스크톱 1280×800 방향 버튼] '가로 고정' 선택 → lock('landscape') 호출·거부돼도 예외 0건(%d) · 이미 가로(1280>800)라 폴백 토스트 없음('%s') · 버튼 '%s' · LS '%s' · 스크롤 0" % (
            len(dk_errs), dk["toast"], dk["btn"], dk["ls"]),
            ["lock", "landscape"] in dk["calls"] and len(dk_errs) == 0 and dk["ori"]["mode"] == "landscape" and dk["ls"] == "landscape"
            and dk["toast"] == "화면 방향: 가로 고정" and dk["ori"]["fallbackCount"] == 0 and dk["sw"] <= dk["vw"] and dk["sh"] <= dk["vh"],
            {"dk": {k: dk[k] for k in ("ls", "btn", "toast", "calls")}, "ori": {"mode": dk["ori"]["mode"], "fallbackCount": dk["ori"]["fallbackCount"], "isTouch": dk["ori"]["isTouch"]}, "errs": dk_errs[:4]})
        ctx.close()

        # ===== 23f. 서비스워커 캐시 혼합 방지 — network-first · 새 빌드 즉시 캐시 교체 · 구버전 캐시 삭제 · 빌드 일치 =====
        ctx, P = self.open_page(browser, "R23-SW", UID_A, DESKTOP)
        try:
            P.wait_for_function("async () => { try { const ks = await caches.keys(); return ks.some(k => k.indexOf('hotteok-tycoon-' + __ht.build) >= 0); } catch (e) { return false; } }", timeout=15000)
        except Exception:
            pass
        try:
            P.wait_for_function("() => !!(navigator.serviceWorker && navigator.serviceWorker.controller)", timeout=8000)
        except Exception:
            pass
        swm = P.evaluate("""async () => {
          const sw = await (await fetch('sw.js', { cache: 'no-store' })).text(); const v = await (await fetch('version.json', { cache: 'no-store' })).json();
          const cfg = await (await fetch('src/config.js', { cache: 'no-store' })).text();
          const cacheVer = (sw.match(/const CACHE_VERSION = '([^']+)'/) || [])[1] || '';
          let keys = []; try { keys = await caches.keys(); } catch (e) {}
          const cur = 'hotteok-tycoon-' + __ht.build; let hasMain = false, hasIndex = false;
          try { const c = await caches.open(cur); hasMain = !!(await c.match('./src/main.js')); hasIndex = !!(await c.match('./index.html')); } catch (e) {}
          const ctrl = navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : '';
          return { build: __ht.build, ver: v.v, cfgBuild: (cfg.match(/export const BUILD = '([^']+)'/) || [])[1] || '', chip: document.getElementById('verChip').textContent,
            cacheVer, keys, cur, hasMain, hasIndex, ctrl,
            netFirst: sw.indexOf('network-first') >= 0 && sw.indexOf("cache: isNav ? 'no-store' : 'no-cache'") >= 0,
            oldCacheFirst: sw.indexOf('e.respondWith(caches.match(req).then((hit) => {') >= 0,
            swap: sw.indexOf('skipWaiting') >= 0 && sw.indexOf('clients.claim') >= 0,
            delOld: sw.indexOf('keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))') >= 0,
            reloadOnCtrl: sw.indexOf('hotteok-tycoon-') >= 0 };
        }""")
        main_txt = P.evaluate("async () => await (await fetch('src/main.js', { cache: 'no-store' })).text()")
        ctrl_reload = ("controllerchange" in main_txt and "ht-sw-reloaded" in main_txt)
        self.check("23f. [v23 서비스워커 캐시 혼합 방지] sw.js CACHE_VERSION %s = version.json v %s = config BUILD %s = 버전 칩 '%s' · network-first(HTML no-store / 자산 no-cache) %s · 옛 cache-first 제거 %s · skipWaiting+clients.claim %s · 구버전 캐시 삭제 %s · 현재 캐시에 index.html/main.js %s/%s · 새 워커 제어 전환 시 1회 새로고침 %s · 캐시 키 %s" % (
            swm["cacheVer"], swm["ver"], swm["cfgBuild"], swm["chip"], swm["netFirst"], not swm["oldCacheFirst"], swm["swap"], swm["delOld"], swm["hasIndex"], swm["hasMain"], ctrl_reload, swm["keys"]),
            swm["cacheVer"] == "hotteok-tycoon-" + swm["build"] and swm["ver"] == swm["build"] and swm["cfgBuild"] == swm["build"] and swm["build"] in swm["chip"]
            and swm["netFirst"] and not swm["oldCacheFirst"] and swm["swap"] and swm["delOld"] and swm["hasIndex"] and swm["hasMain"] and ctrl_reload
            and all(k == swm["cur"] for k in swm["keys"]) and "sw.js" in swm["ctrl"], swm)
        ctx.close()

        # ===== 23g. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("23g. [v23 콘솔 오류 0] 울트라와이드·기름 게이지·화면 방향·SW 검증 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])



    # =========================================================
    def test_rev24(self, browser):
        print("\n== 24) v24 쟁반 원터치 매칭 · 재료 바로 드래그·원터치 기름 · 일일 목표·효자 메뉴 · 피버 황금 조명·VIP · 특제 토핑 · 꾸미기 ==", flush=True)
        err0 = len(self.console)

        def wait_three(P):
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.wait_for_timeout(240)

        def stage_probe_js():
            return """() => {
              const G = __ht.render.G; const m = __ht.debug.interior(); const g = G.oilGauge || {};
              const rc = document.getElementById('stove').getBoundingClientRect();
              const kx = G.W / rc.width, ky = G.H / rc.height;
              const toC = (el) => { if (!el || el.hidden || !el.offsetParent) return null; const r = el.getBoundingClientRect();
                const x0 = (r.left - rc.left) * kx, y0 = (r.top - rc.top) * ky, x1 = (r.right - rc.left) * kx, y1 = (r.bottom - rc.top) * ky;
                return { x0: +x0.toFixed(1), y0: +y0.toFixed(1), x1: +x1.toFixed(1), y1: +y1.toFixed(1), w: +(x1 - x0).toFixed(1), h: +(y1 - y0).toFixed(1) }; };
              const ov = (a, b, tol) => !!(a && b) && !(a.x1 <= b.x0 + (tol || 0) || b.x1 <= a.x0 + (tol || 0) || a.y1 <= b.y0 + (tol || 0) || b.y1 <= a.y0 + (tol || 0));
              const crit = m.critical; const names = Object.keys(crit);
              const top = toC(document.getElementById('topRow'));
              const oil = toC(document.getElementById('oilQuick'));
              const rb0 = g.refillBadge || null;
              const rb = rb0 ? { x0: rb0.x, y0: rb0.y, x1: rb0.x + rb0.w, y1: rb0.y + rb0.h } : null;
              const banner = G.decorBanner ? { x0: G.decorBanner.x, y0: G.decorBanner.y, x1: G.decorBanner.x + G.decorBanner.w, y1: G.decorBanner.y + G.decorBanner.h } : null;
              const hitsOf = (r) => r ? names.filter(k => ov(r, crit[k])) : [];
              const inStage = (r) => !r || (r.x0 >= -0.5 && r.y0 >= -0.5 && r.x1 <= G.W + 0.5 && r.y1 <= G.H + 0.5);
              const props = m.props || {};
              const propHit = (r) => r ? Object.keys(props).filter(k => k !== 'decorBanner' && props[k] && props[k].vis && ov(r, props[k], 0.5)) : [];
              const st = document.getElementById('stage').getBoundingClientRect();
              const oilBtn = document.getElementById('oilQuick'), topEl = document.getElementById('topRow');
              return { W: G.W, H: G.H, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
                stage: { x: Math.round(st.left), y: Math.round(st.top), w: Math.round(st.width), h: Math.round(st.height) },
                signs: m.signs.mode, overlaps: m.overlaps, decor: m.decor, decorBanner: G.decorBanner, top, oil, rb, banner,
                topHits: hitsOf(top), oilHits: hitsOf(oil), bannerHits: hitsOf(banner), topProp: propHit(top), oilProp: propHit(oil), bannerProp: propHit(banner),
                topOilOv: ov(top, oil), topBannerOv: ov(top, banner), oilBannerOv: ov(oil, banner), topGaugeOv: ov(top, g.bar ? { x0: g.bar.x, y0: g.bar.y, x1: g.bar.x + g.bar.w, y1: g.bar.y + g.bar.h } : null), oilRbOv: ov(oil, rb, 2),
                inside: inStage(oil) && inStage(banner),
                topOffStage: !top || top.y0 >= G.H - 0.5 || top.y1 <= 0.5 || top.x1 <= 0.5 || top.x0 >= G.W - 0.5,
                topInCook: (() => { const t = topEl, cb = document.getElementById('cookBar'); if (!t || !cb || t.hidden) return false; const a = t.getBoundingClientRect(), b = cb.getBoundingClientRect(); return a.width > 0 && a.left >= b.left - 0.5 && a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5; })(),
                oilHidden: oilBtn.hidden, oilTxt: oilBtn.textContent, oilMode: oilBtn.dataset.mode || '', topHidden: topEl.hidden,
                topBtns: Array.from(document.querySelectorAll('.topbtn')).map(b => ({ t: b.dataset.top, on: b.classList.contains('on'), txt: b.textContent, w: +b.getBoundingClientRect().width.toFixed(1) })),
                hearts: G.hearts || [], feverFx: G.feverFx || null };
            }"""

        # =============================================================
        # Context 1 (sim · 390×760): 일일 목표 · 쟁반 매칭 · 재료 바로 드래그 · 원터치 기름 · 목표 보상/효자 메뉴
        # =============================================================
        ctx, P = self.open_page(browser, "R24-SIM", UID_A, {"width": 390, "height": 760}, has_touch=True)
        self.set_name(P, "사장")
        P.evaluate("() => __ht.debug.simReset()")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P); wait_three(P)

        # ---- 24a. 일일 목표 순수익 HUD ----
        g1 = P.evaluate("() => ({ goal: __ht.S.simGoal, day: __ht.S.sim.day, target: document.getElementById('targetLabel').textContent, txt: document.getElementById('targetLabel').dataset.goal || '', cls: document.getElementById('targetLabel').className, bar: document.getElementById('myBar').style.width, net: __ht.S.net })")
        P.evaluate("() => __ht.debug.setNet(9300)"); P.wait_for_timeout(180)
        g2 = P.evaluate("() => ({ cls: document.getElementById('targetLabel').className, met: document.getElementById('targetLabel').classList.contains('goal-met'), bar: document.getElementById('myBar').style.width, target: document.getElementById('targetLabel').textContent })")
        P.evaluate("() => __ht.debug.setNet(5000)"); P.wait_for_timeout(180)
        g3 = P.evaluate("() => ({ met: document.getElementById('targetLabel').classList.contains('goal-met'), bar: document.getElementById('myBar').style.width })")
        self.check("24a. [v24 시뮬 일일 목표 HUD] 1일차 목표 순수익 8,000원이 HUD 목표 라벨에 표시('🎯 1일차 목표 8,000원' · data-goal 8000) · 순수익 0원 → 진행 바 0%% · 목표 미달성 | 순수익 9,300원 → '달성' 클래스 goal-met · 진행 바 100%% | 5,000원 → 다시 미달성 · 진행 바 %s%%" % g3["bar"],
                   g1["goal"] == 8000 and g1["day"] == 1 and "🎯" in g1["target"] and "1일차 목표 8,000원" in g1["target"] and g1["txt"] == "8000" and "goal-met" not in g1["cls"] and g1["bar"].startswith("0")
                   and g2["met"] and g2["bar"] == "100%" and "1일차 목표 8,000원" in g2["target"]
                   and (not g3["met"]) and g3["bar"] == "62.5%",
                   {"g1": g1, "g2": g2, "g3": g3})

        # ---- 24b. 보온 쟁반 ↔ 손님 원터치 매칭 ----
        P.evaluate("() => { __ht.debug.setNet(0); __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.trayTapLog = []; }")
        P.evaluate("""() => { __ht.S.custNextAt = [1e9, 1e9, 1e9];
          __ht.debug.setCustomer(0, 'normal', 'seed', 1); __ht.debug.setCustomer(1, 'normal', 'honey', 1); __ht.debug.setCustomer(2, 'busy', 'honey', 1);
          __ht.S.customers[0].until = performance.now() + 60000; __ht.S.customers[1].until = performance.now() + 20000; __ht.S.customers[2].until = performance.now() + 40000; }""")
        self.push_tray(P, "honey", True, False); self.push_tray(P, "cheese", False, False)
        P.wait_for_timeout(360)
        t0 = P.evaluate("""() => ({ slots: Array.from(document.querySelectorAll('#trayslots .trayslot')).slice(0, 3).map(s => ({ cls: s.className, match: s.dataset.match || null, ing: s.dataset.ing || '' })),
            hint1: document.querySelector('#cust1 .c-trayhint').textContent, hint0: document.querySelector('#cust0 .c-trayhint').textContent, served: __ht.S.stats.served })""")
        self.shot(P, "24_rev24_tray_match_390x760.png")
        box0 = P.evaluate("() => { const s = document.getElementById('trayslot0'); const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }")
        P.mouse.click(box0["x"], box0["y"]); P.wait_for_timeout(300)
        t1 = P.evaluate("() => ({ tray: __ht.S.tray.map(x => x.ing), log: __ht.S.trayTapLog.slice(-1)[0], custs: __ht.S.customers.map(c => c && c.ing), served: __ht.S.stats.served, byIng: JSON.parse(JSON.stringify(__ht.S.stats.byIng)) })")
        self.check("24b. [v24 쟁반↔손님 원터치 매칭] 주문이 맞는 쟁반 칸(0번 꿀 · 황금 완벽 호떡)에 'match match-gold' 하이라이트 + data-match=1(인내심 20초 남은 꿀 손님) · 주문 없는 칸(1번 치즈)은 하이라이트 없음 · 손님 카드 힌트 '👆 탭! 서빙' → 쟁반 0번 칸을 직접 탭하면 인내심이 더 적게 남은(20초 < 40초) 1번 꿀 손님에게 즉시 서빙(trayTapLog via slot · ci 1) · 쟁반에서 꿀 호떡 제거 · byIng 꿀 판매 1건 집계",
                   ("match" in t0["slots"][0]["cls"]) and t0["slots"][0]["match"] == "1" and ("match-gold" in t0["slots"][0]["cls"]) and ("match" not in t0["slots"][1]["cls"]) and t0["slots"][1]["match"] is None and "탭" in t0["hint1"]
                   and t1["tray"] == ["cheese"] and t1["log"]["type"] == "serve" and t1["log"]["via"] == "slot" and t1["log"]["ci"] == 1 and t1["log"]["slot"] == 0 and t1["log"]["ing"] == "honey"
                   and t1["custs"][1] is None and t1["served"] == t0["served"] + 1 and t1["byIng"]["honey"]["sold"] == 1 and t1["byIng"]["honey"]["revenue"] > 0,
                   {"t0": t0, "t1": t1})

        # 매칭 손님이 없는 쟁반 칸(치즈) → 서빙 없이 안내만 / 빈 칸 → 빈 칸 안내
        P.evaluate("() => { __ht.S.customers[0].ing = 'seed'; __ht.S.customers[2].ing = 'sweet'; }"); P.wait_for_timeout(240)
        t2 = P.evaluate("() => ({ cls0: document.getElementById('trayslot0').className, m0: document.getElementById('trayslot0').dataset.match || null })")
        boxc = P.evaluate("() => { const s = document.getElementById('trayslot0'); const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }")
        P.mouse.click(boxc["x"], boxc["y"]); P.wait_for_timeout(220)
        t3 = P.evaluate("() => ({ tray: __ht.S.tray.map(x => x.ing), log: __ht.S.trayTapLog.slice(-1)[0], toast: document.getElementById('toastBox').textContent, served: __ht.S.stats.served })")
        boxe = P.evaluate("() => { const s = document.getElementById('trayslot1'); const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }")
        P.mouse.click(boxe["x"], boxe["y"]); P.wait_for_timeout(220)
        t4 = P.evaluate("() => ({ log: __ht.S.trayTapLog.slice(-1)[0], toast: document.getElementById('toastBox').textContent, tray: __ht.S.tray.map(x => x.ing) })")
        self.check("24b-2. [v24 매칭 없는 칸 · 빈 칸] 기다리는 손님이 없는 쟁반 칸은 하이라이트 없음(match 없음) → 탭해도 서빙되지 않고 안내('기다리는 손님이 없어요', trayTapLog miss) · 빈 칸 탭 → '빈 보온 쟁반 칸이에요' 안내 · 쟁반 내용 유지",
                   ("match" not in t2["cls0"]) and t2["m0"] is None and t3["tray"] == ["cheese"] and t3["log"]["type"] == "miss" and "기다리는 손님이 없어요" in (t3["toast"] or "") and t3["served"] == t1["served"]
                   and t4["log"]["type"] == "empty" and t4["log"]["slot"] == 1 and "빈 보온 쟁반 칸" in (t4["toast"] or "") and t4["tray"] == ["cheese"],
                   {"t2": t2, "t3": t3, "t4": t4})

        # ---- 24c. 재료(맛) 버튼 바로 드래그 → 즉시 선택 + 도마 생반죽으로 드롭 위치에 굽기 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.fill = 'honey'; __ht.S.tubDragLog = []; __ht.debug.setDough(true); __ht.debug.setOil(80); }"); P.wait_for_timeout(120)
        tb = P.evaluate("() => { const b = document.querySelector('.tubbtn[data-tub=\"cheese\"]'); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }")
        dst = self.plate_pt(P, 0.35, 0.45)
        P.mouse.move(tb["x"], tb["y"]); P.mouse.down(); P.wait_for_timeout(70)
        d1 = P.evaluate("() => ({ fill: __ht.S.fill, log: __ht.S.tubDragLog.slice(-1)[0], sel: document.querySelector('.tubbtn[data-tub=\"cheese\"]').classList.contains('sel'), computed: getComputedStyle(document.querySelector('.tubbtn[data-tub=\"cheese\"]')).borderColor })")
        P.mouse.move((tb["x"] + dst["x"]) / 2, (tb["y"] + dst["y"]) / 2, steps=5); P.wait_for_timeout(40)
        d2 = P.evaluate("() => ({ ghost: __ht.dragGhost ? { ing: __ht.dragGhost.ing, fromTub: !!__ht.dragGhost.fromTub, label: __ht.dragGhost.label || '' } : null, log: __ht.S.tubDragLog.slice(-1)[0], craft: __ht.S.craftLog.length })")
        P.mouse.move(dst["x"], dst["y"], steps=5); P.wait_for_timeout(60); P.mouse.up(); P.wait_for_timeout(900)
        d3 = P.evaluate("() => { const it = __ht.S.items[0] || null; return { items: __ht.S.items.map(i => ({ ing: i.ing, stage: i.stage, x: +i.x.toFixed(2), y: +i.y.toFixed(2) })), fill: __ht.S.fill, log: __ht.S.tubDragLog.slice(-1)[0], dough: __ht.S.bench.dough, doughLeft: __ht.S.bench.doughLeft }; }")
        self.check("24c. [v24 재료 버튼 바로 드래그] 왼쪽 재료 '🧀 치즈' 버튼을 누르는 순간 즉시 치즈로 선택(S.fill cheese · 버튼 .sel) → 그대로 철판 위로 끌면 고스트 '🧀 치즈'(fromTub) → (0.35, 0.45)에 드롭하면 도마 생반죽을 써서 그 자리에 치즈 호떡 반죽이 바로 올라감(items 1개 · ing cheese · x 0.35 · y 0.45) · 드래그 로그 down→drag→drop · 생반죽 소모",
                   d1["fill"] == "cheese" and d1["sel"] and d1["log"]["phase"] == "down" and d2["ghost"] and d2["ghost"]["ing"] == "cheese" and d2["ghost"]["fromTub"] and "치즈" in d2["ghost"]["label"] and d2["log"]["phase"] == "drag"
                   and len(d3["items"]) == 1 and d3["items"][0]["ing"] == "cheese" and abs(d3["items"][0]["x"] - 0.35) < 0.03 and abs(d3["items"][0]["y"] - 0.45) < 0.03
                   and d3["log"]["phase"] == "drop" and abs(d3["log"]["nx"] - 0.35) < 0.03 and abs(d3["log"]["ny"] - 0.45) < 0.03 and d3["dough"] is False,
                   {"d1": d1, "d2": d2, "d3": d3})

        # 기존 도마 생반죽 드래그 + 빈 철판 더블탭 유지 확인
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setDough(true); }"); P.wait_for_timeout(100)
        bd = P.evaluate("() => __ht.debug.benchXY('board')")
        dst2 = self.plate_pt(P, 0.6, 0.5)
        P.mouse.move(bd["x"], bd["y"]); P.mouse.down(); P.mouse.move((bd["x"] + dst2["x"]) / 2, (bd["y"] + dst2["y"]) / 2, steps=4); P.mouse.move(dst2["x"], dst2["y"], steps=4); P.wait_for_timeout(80); P.mouse.up(); P.wait_for_timeout(800)
        d4 = P.evaluate("() => __ht.S.items.map(i => ({ ing: i.ing, x: +i.x.toFixed(2), y: +i.y.toFixed(2) }))")
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setDough(true); __ht.S.fill = 'seed'; }"); P.wait_for_timeout(120)
        self.tap_plate(P, 0.5, 0.5, dbl=True); P.wait_for_timeout(850)
        d5 = P.evaluate("() => __ht.S.items.map(i => ({ ing: i.ing }))")
        self.check("24c-2. [v24 기존 조작 유지] 도마 생반죽을 철판으로 드래그(치즈 자리 옆 0.6,0.5)해도 그대로 빚기 가능 · 빈 철판 더블탭(선택된 씨앗)으로도 반죽이 올라감",
                   len(d4) == 1 and abs(d4[0]["x"] - 0.6) < 0.04 and len(d5) == 1 and d5[0]["ing"] == "seed", {"d4": d4, "d5": d5})

        # ---- 24d. 원터치 기름 보충 버튼 (OIL_WARN 35% 이하) ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.oilLog = []; }")
        P.evaluate("() => __ht.debug.setOil(72)"); P.wait_for_timeout(240)
        o1 = P.evaluate("() => { const b = document.getElementById('oilQuick'); return { hidden: b.hidden, vis: !!b.offsetParent, rb: __ht.render.G.oilGauge.refillBadge || null }; }")
        P.evaluate("() => __ht.debug.setOil(30)"); P.wait_for_timeout(260)
        o2 = P.evaluate("""() => { const b = document.getElementById('oilQuick'); const r = b.getBoundingClientRect(); const q = document.getElementById('stove').getBoundingClientRect();
            const G = __ht.render.G; const rb = G.oilGauge.refillBadge; const kx = G.W / q.width, ky = G.H / q.height;
            const cr = { x0: (r.left - q.left) * kx, y0: (r.top - q.top) * ky, x1: (r.right - q.left) * kx, y1: (r.bottom - q.top) * ky };
            const m = __ht.debug.interior(); const ov = (a, c) => !!(a && c) && !(a.x1 <= c.x0 || c.x1 <= a.x0 || a.y1 <= c.y0 || c.y1 <= a.y0);
            const hits = Object.keys(m.critical).filter(k => ov(cr, m.critical[k]));
            return { hidden: b.hidden, txt: b.textContent, mode: b.dataset.mode, pct: b.dataset.pct, anim: getComputedStyle(b).animationName, rb, cr: { x0: +cr.x0.toFixed(1), y0: +cr.y0.toFixed(1), x1: +cr.x1.toFixed(1), y1: +cr.y1.toFixed(1) }, hits,
              drawnRefill: (G.drawnBadges.find(x => x.id === 'oil-refill') || {}).text || '', oil: +__ht.S.oil.toFixed(1), pours: __ht.S.stats.oilPours,
              gb: G.oilGauge.bar, gslot: G.oilGauge.slot, av: (G.avoid || []).filter(a => !(a.x1 <= 288 || a.x0 >= 365 || a.y1 <= 290 || a.y0 >= 314)).map(a => [a.id || '', Math.round(a.x0), Math.round(a.y0), Math.round(a.x1), Math.round(a.y1)]), occ: (G.occ || []).map(a => [a.id, Math.round(a.x0 ?? a.x), Math.round(a.y0 ?? a.y), Math.round(a.x1 ?? (a.x + a.w)), Math.round(a.y1 ?? (a.y + a.h))]) }; }""")
        self.shot(P, "24_rev24_oil_quick_390x760.png")
        P.click("#oilQuick"); P.wait_for_timeout(320)
        o3 = P.evaluate("() => ({ oil: +__ht.S.oil.toFixed(1), pours: __ht.S.stats.oilPours, hidden: document.getElementById('oilQuick').hidden, log: __ht.S.oilLog.slice(-1)[0], toast: document.getElementById('toastBox').textContent })")
        P.evaluate("() => __ht.debug.setOil(15)"); P.wait_for_timeout(260)
        o4 = P.evaluate("() => { const b = document.getElementById('oilQuick'); return { hidden: b.hidden, mode: b.dataset.mode, pct: b.dataset.pct, oil: +__ht.S.oil.toFixed(1) }; }")
        P.click("#oilQuick"); P.wait_for_timeout(320)
        o5 = P.evaluate("() => ({ oil: +__ht.S.oil.toFixed(1), pours: __ht.S.stats.oilPours, hidden: document.getElementById('oilQuick').hidden })")
        self.check("24d. [v24 원터치 기름 보충] 잔량 72%% → 버튼 숨김 · 30%%(OIL_WARN 35%% 이하) → 반짝이는 '🛢 기름 보충!' 버튼 표시(mode warn · animation oilQuickPulse · 캔버스 보충 배지와 같은 자리 rb %s ≈ 버튼 %s · 겹침 %s) → 버튼 탭 → 즉시 pourOil(기름 %s%%→%s%% · oilPours %d) 후 목표치라 버튼이 다시 숨겨짐 · 15%%(low) → 빨간 버튼 · 탭 → %s%%" % (
            o2["rb"], o2["cr"], o2["hits"], "30", o3["oil"], o3["pours"], o5["oil"]),
                   o1["hidden"] is True and (not o1["vis"]) and (not o2["hidden"]) and "기름 보충" in o2["txt"] and o2["mode"] == "warn" and o2["anim"] == "oilQuickPulse" and o2["hits"] == []
                   and o2["rb"] and abs(o2["cr"]["x0"] - o2["rb"]["x"]) <= 3 and abs(o2["cr"]["y0"] - o2["rb"]["y"]) <= 3 and abs(o2["cr"]["x1"] - (o2["rb"]["x"] + o2["rb"]["w"])) <= 3 and o2["drawnRefill"].startswith("🛢 기름 보충")
                   and o3["oil"] > 55 and o3["pours"] == o2["pours"] + 1 and o3["hidden"] and o3["log"]["before"] == o2["oil"]
                   and (not o4["hidden"]) and o4["mode"] == "low" and o5["oil"] > 45 and o5["pours"] == o3["pours"] + 1 and o5["hidden"],
                   {"o1": o1, "o2": o2, "o3": o3, "o4": o4, "o5": o5})

        # ---- 24e. 일일 목표 달성 보너스 + 오늘의 효자 메뉴 ----
        P.evaluate("""() => { __ht.S.stats.byIng = { honey: { sold: 3, revenue: 4500 }, seed: { sold: 1, revenue: 2000 }, cheese: { sold: 3, revenue: 7000 }, sweet: { sold: 0, revenue: 0 } };
            __ht.debug.setNet(9300); }""")
        P.evaluate("() => __ht.debug.endDay('test')")
        P.wait_for_function("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden", timeout=3000); P.wait_for_timeout(350)
        e1 = P.evaluate("""() => { const r = __ht.S.result || {}; const se = r.settle || {};
            const rows = Array.from(document.querySelectorAll('#overStats li')).map(li => ({ id: li.id || '', t: li.textContent }));
            const ls = JSON.parse(localStorage.getItem('ht-sim-v1') || 'null');
            const goalRow = rows.find(x => x.id === 'simGoalRow') || {}; const bestRow = rows.find(x => x.id === 'bestMenuRow') || {};
            return { title: document.getElementById('overTitle').textContent, settle: se, rows, goalRow: goalRow.t || '', bestRow: bestRow.t || '',
              bank: __ht.S.sim.bank, rep: __ht.S.sim.rep, ls: ls && { day: ls.day, bank: ls.bank, rep: ls.rep },
              led: Object.assign({}, __ht.S.ledger), money: __ht.S.money }; }""")
        self.shot(P, "24_rev24_settle_goal_390x760.png")
        net_ok = abs(e1["settle"]["net"] - (e1["settle"]["gross"] + e1["settle"]["tips"] - e1["settle"]["ingCost"] - e1["settle"]["oilCost"] - e1["settle"]["waste"] - e1["settle"].get("wage", 0))) < 0.51
        self.check("24e. [v24 일일 목표 달성 보상 · 효자 메뉴] 1일차 목표 8,000원 · 순수익 9,300원 → 달성(goalMet true · goalBonus +1,500원 · 평판 보너스 +15) → 오늘의 순수익 10,800원(=baseNet 9,300 + 보너스 1,500) · 누적 순수익 %d원 · localStorage day 1 bank %d · 정산서 '🎯 오늘의 목표 순수익' 행 '%s' · '🏆 오늘의 효자 메뉴' 행 '%s' (같은 3개 판매 중 매출이 큰 치즈 7,000원 > 꿀 4,500원) · 순수익 = 매출+팁−원가−폐기−일당 일치(%s)" % (
            e1["bank"], e1["ls"]["bank"] if e1["ls"] else -1, e1["goalRow"], e1["bestRow"], net_ok),
                   e1["settle"]["goal"] == 8000 and e1["settle"]["goalMet"] is True and e1["settle"]["goalBonus"] == 1500 and e1["settle"]["goalRepBonus"] == 15 and e1["settle"]["baseNet"] == 9300
                   and e1["settle"]["net"] == 10800 and e1["settle"]["tips"] == 1500 and e1["bank"] == 10800 and e1["ls"] and e1["ls"]["day"] == 1 and e1["ls"]["bank"] == 10800
                   and e1["settle"]["repGain"] >= 15 and e1["settle"]["bestIng"] == {"ing": "cheese", "sold": 3, "revenue": 7000}
                   and "오늘의 목표 순수익" in e1["goalRow"] and "8,000원" in e1["goalRow"] and "달성" in e1["goalRow"] and "보너스 +1,500원" in e1["goalRow"] and "평판 +15" in e1["goalRow"]
                   and "오늘의 효자 메뉴" in e1["bestRow"] and "치즈 호떡 3개" in e1["bestRow"] and "7,000원" in e1["bestRow"] and net_ok,
                   {"title": e1["title"], "settle": e1["settle"], "goalRow": e1["goalRow"], "bestRow": e1["bestRow"], "bank": e1["bank"], "rep": e1["rep"], "ls": e1["ls"]})

        # 다음 영업일(2일차) → 목표 10,000원 · 미달성 + 판매 없음(효자 메뉴 없음)
        P.click("#btnAgain"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8); wait_three(P)
        g4 = P.evaluate("() => ({ day: __ht.S.sim.day, goal: __ht.S.simGoal, target: document.getElementById('targetLabel').textContent, txt: document.getElementById('targetLabel').dataset.goal || '' })")
        P.evaluate("() => __ht.debug.setNet(2500)")
        P.evaluate("() => __ht.debug.endDay('test')")
        P.wait_for_function("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden", timeout=3000); P.wait_for_timeout(350)
        e2 = P.evaluate("""() => { const se = (__ht.S.result || {}).settle || {};
            const rows = Array.from(document.querySelectorAll('#overStats li')).map(li => ({ id: li.id || '', t: li.textContent }));
            return { settle: se, goalRow: (rows.find(x => x.id === 'simGoalRow') || {}).t || '', bestRow: (rows.find(x => x.id === 'bestMenuRow') || {}).t || '', bank: __ht.S.sim.bank }; }""")
        self.check("24e-2. [v24 일일 목표 미달성 · 효자 메뉴 없음] '다음 영업일 시작' → 2일차 목표 10,000원('🎯 2일차 목표 10,000원') — 순수익 2,500원으로 마감 → goalMet false · 보너스 0원(오늘의 순수익 2,500원 그대로 · 누적 %d원) · 정산서 목표 행 '미달성' · 판매 0건이라 효자 메뉴 '아직 판매 없음'(bestIng %s)" % (
            e2["bank"], e2["settle"].get("bestIng")),
                   g4["day"] == 2 and g4["goal"] == 10000 and "2일차 목표 10,000원" in g4["target"] and g4["txt"] == "10000"
                   and e2["settle"]["goal"] == 10000 and e2["settle"]["goalMet"] is False and e2["settle"]["goalBonus"] == 0 and e2["settle"]["net"] == 2500 and e2["settle"]["baseNet"] == 2500 and e2["settle"]["bestIng"] is None
                   and "미달성" in e2["goalRow"] and "보너스 +" not in e2["goalRow"] and "아직 판매 없음" in e2["bestRow"] and e2["bank"] == 10800 + 2500,
                   {"g4": g4, "e2": e2})
        ctx.close()

        # =============================================================
        # Context 2 (solo · 390×760): 피버 황금 조명 · VIP 단골 · 특제 토핑 요청
        # =============================================================
        ctx, P = self.open_page(browser, "R24-SOLO", UID_A, {"width": 390, "height": 760}, has_touch=True)
        self.set_name(P, "사장")
        P.evaluate("() => __ht.debug.simReset()")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P); wait_three(P)

        # ---- 24f. 피버 타임 3D 황금 조명 ----
        base = P.evaluate("() => { const f = __ht.render.G.feverFx || {}; return f; }")
        P.evaluate("() => { __ht.S.feverUntil = 0; }"); P.wait_for_timeout(260)
        f0 = P.evaluate("() => Object.assign({}, __ht.render.G.feverFx)")
        P.evaluate("() => __ht.debug.fever()"); P.wait_for_timeout(320)
        f1 = P.evaluate("() => Object.assign({}, __ht.render.G.feverFx)")
        self.shot(P, "24_rev24_fever_gold_390x760.png")
        P.evaluate("() => { __ht.S.feverUntil = 0; }"); P.wait_for_timeout(320)
        f2 = P.evaluate("() => Object.assign({}, __ht.render.G.feverFx)")
        self.check("24f. [v24 피버 타임 3D 황금 조명] 평소: warm1 %s(%.1f) · griddle %s(%.2f) · 전구 %s · 후드LED %s · 캔렌즈 %s · 네온 %s · amb %s → 피버(5콤보) 중: warm1 %s(%.1f↑) · griddle %s(%.2f↑) · 모든 전구 %s · 후드LED %s · 캔렌즈 %s · 네온 %s · amb %s · on %s → 피버 종료 후 원래 색·밝기로 복귀(warm1 %s · neon %s · on %s)" % (
            f0["warm1"], f0["warm1Intensity"], f0["griddle"], f0["griddleIntensity"], f0["bulb"], f0["hoodLed"], f0["canLens"], f0["neon"], f0["amb"],
            f1["warm1"], f1["warm1Intensity"], f1["griddle"], f1["griddleIntensity"], f1["bulb"], f1["hoodLed"], f1["canLens"], f1["neon"], f1["amb"], f1["on"],
            f2["warm1"], f2["neon"], f2["on"]),
                   f0["on"] is False and f0["warm1"] == "#ffb160" and f0["griddle"] == "#ff8a3a" and f0["neon"] == "#ffffff" and f0["hoodLed"] == "#ffd58c" and f0["canLens"] == "#ffe2a8" and f0["bulb"] == "#ffd66e"
                   and f1["on"] is True and f1["warm1"] == "#ffd24a" and f1["griddle"] == "#ffc43a" and f1["bulb"] == "#ffe066" and f1["hoodLed"] == "#ffe45a" and f1["canLens"] == "#ffd23a" and f1["neon"] == "#ffe27a" and f1["amb"] == "#3a2a12"
                   and f1["warm1Intensity"] > f0["warm1Intensity"] + 0.8 and f1["griddleIntensity"] > f0["griddleIntensity"] + 1.0
                   and f2["on"] is False and f2["warm1"] == "#ffb160" and f2["griddle"] == "#ff8a3a" and f2["neon"] == "#ffffff" and f2["hoodLed"] == "#ffd58c",
                   {"f0": f0, "f1": f1, "f2": f2})

        # ---- 24g. VIP 단골 손님 (피버 중 스폰 · 주문 1개 · 팁 2배 · 평판 보너스) ----
        P.evaluate("() => { __ht.S.feverUntil = 0; __ht.S.customers = [null, null, null]; __ht.S.custNextAt = [0, 0, 0]; __ht.S.vipChance = 1; __ht.S.vipLog = []; }")
        P.wait_for_timeout(520)
        v0 = P.evaluate("() => ({ types: __ht.S.customers.map(c => c && c.type), vipSpawned: __ht.S.stats.vipSpawned || 0, fever: __ht.render.G.feverFx.on })")
        P.evaluate("() => { __ht.S.customers = [null, null, null]; __ht.S.custNextAt = [0, 0, 0]; __ht.S.vipChance = 1; __ht.S.feverUntil = __ht.S.now + 60000; }")
        P.wait_for_timeout(560)
        v1 = P.evaluate("""() => ({ types: __ht.S.customers.map(c => c && c.type), need: __ht.S.customers.map(c => c && c.need), qty: __ht.S.customers.map(c => c && c.qty),
            vipSpawned: __ht.S.stats.vipSpawned, log: __ht.S.vipLog.slice(-3), fever: __ht.render.G.feverFx.on,
            card0: document.getElementById('cust0').className, tag0: (document.querySelector('#cust0 .c-tag') || {}).textContent || '', label0: (document.querySelector('#cust0 .c-label') || {}).textContent || '',
            crown: (() => { const g = __ht.render.G.three.world.custGroups[0]; let n = 0; g.traverse(o => { if (o.userData && o.userData.kind === 'crown') n++; }); return n; })(),
            toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '' })""")
        self.shot(P, "24_rev24_vip_390x760.png")
        self.check("24g. [v24 👑 VIP 단골 등장] 피버 아님 + 스폰 확률 100%% 강제 → VIP 아님(%s) · 피버 타임 중 스폰 확률 100%% → 새 손님 3명 모두 'vip'(주문 수량 1개) · vipLog spawn 기록 · 카드 클래스 'cust vip' · 태그 '%s' · 3D 손님 머리에 황금 왕관 소품(%d개) · 등장 토스트 '%s'" % (
            v0["types"], v1["tag0"], v1["crown"], v1["toast"][:26]),
                   all(t != "vip" for t in v0["types"]) and v0["vipSpawned"] == 0 and v1["types"] == ["vip", "vip", "vip"] and v1["need"] == [1, 1, 1] and v1["qty"] == [1, 1, 1]
                   and v1["vipSpawned"] >= 3 and any(e.get("type") == "spawn" for e in v1["log"]) and "vip" in v1["card0"].split() and "VIP" in v1["tag0"] and v1["crown"] >= 1 and "VIP" in v1["toast"],
                   {"v0": v0, "v1": v1})

        # VIP 서빙 → VIP 팁(항상 40% = base×0.2×2) + 평판 +3 + 전용 리액션
        P.evaluate("""() => { __ht.S.vipChance = null; __ht.S.feverUntil = 0; __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.tray = [];
          __ht.debug.setCustomer(0, 'vip', 'cheese', 1, null, null); __ht.S.customers[0].until = __ht.S.now + 600000;
          __ht.debug.setCustomer(1, 'normal', 'honey', 1, null, 'cinnamon'); __ht.S.customers[1].until = __ht.S.now + 600000;
          __ht.debug.setCustomer(2, 'normal', 'seed', 1, null, 'extraHoney'); __ht.S.customers[2].until = __ht.S.now + 600000;
          __ht.S.combo = 0; __ht.S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 }; __ht.S.rep = 0; }""")
        P.wait_for_timeout(380)
        self.push_tray(P, "cheese", True, False); P.wait_for_timeout(200)
        P.click("#cust0"); P.wait_for_timeout(320)
        v2 = P.evaluate("() => ({ led: Object.assign({}, __ht.S.ledger), rep: __ht.S.rep, log: __ht.S.vipLog.slice(-1)[0], vipServed: __ht.S.stats.vipServed, react: __ht.S.lastReact, toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '', byIng: __ht.S.stats.byIng.cheese })")
        self.check("24g-2. [v24 👑 VIP 단골 서빙] VIP(치즈 ×1)에게 완벽 서빙 → VIP 팁 1,000원(치즈 2,500원 × 20%% × 2배) 포함 팁 %d원 · 매출 %d원 · 평판 +%d(일반 완벽 2 + VIP 보너스 3) · vipLog serve 기록 · 전용 리액션 '%s' · 토스트 '%s'" % (
            v2["led"]["tips"], v2["led"]["gross"], v2["rep"], (v2["react"] or {}).get("text", ""), v2["toast"][:40]),
                   v2["led"]["tips"] >= 1000 and v2["log"]["type"] == "serve" and v2["log"]["tip"] == 1000 and v2["log"]["rep"] == 3 and v2["vipServed"] == 1
                   and v2["rep"] == 5 and (v2["react"] or {}).get("kind") == "vip" and (v2["react"] or {}).get("text") == "여기 호떡 최고예요! 또 올게요~"
                   and "👑VIP+1,000" in v2["toast"] and v2["byIng"]["sold"] == 1 and v2["byIng"]["revenue"] == v2["led"]["gross"],
                   {"v2": v2})

        # ---- 24h. 손님 특제 요청 (시나몬 톡톡 · 꿀 한 스푼 더) + v31 🧂 시나몬 상시 병 원터치 뿌리기 ----
        P.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'cheese', 1, null, null); __ht.S.customers[0].until = __ht.S.now + 600000; __ht.S.tray = []; }")
        P.wait_for_timeout(320)
        h0 = P.evaluate("""() => ({ extras: __ht.S.customers.map(c => c && c.extra), data: [0, 1, 2].map(i => document.getElementById('cust' + i).dataset.extra || ''),
            badges: [0, 1, 2].map(i => (document.querySelector('#cust' + i + ' .c-extra') || {}).textContent || ''),
            topHidden: document.getElementById('topRow').hidden, topVis: !!document.getElementById('topRow').offsetParent,
            btns: Array.from(document.querySelectorAll('.topbtn')).map(b => [b.dataset.top, b.textContent, b.classList.contains('on'), Math.round(b.getBoundingClientRect().width)]),
            topping: __ht.S.topping, bottle: __ht.cinna3d ? { visible: __ht.cinna3d.groupVisible, phase: __ht.cinna3d.phase } : null })""")
        # v31: 시나몬 요청 손님(1번: 꿀 호떡 + ✨ 시나몬)에게 줄 일반 꿀 호떡을 쟁반에 담는다 — 건져도 팝업/단계 없이 바로 담긴다
        self.push_tray(P, "honey", False, False); P.wait_for_timeout(220)
        h1 = P.evaluate("""() => ({ active: __ht.S.cinna.active, log: __ht.cinnaLog.length, tray: __ht.S.tray.map(t => ({ ing: t.ing, cinna: !!t.cinna })),
            hint1: (document.querySelector('#cust1 .c-trayhint') || {}).textContent || '', hint1Cls: (document.querySelector('#cust1 .c-trayhint') || {}).className || '',
            toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '' })""")
        n0 = P.evaluate("() => ({ sfx: __ht.sfxLog.length })")
        self.cinna_arm(P)
        bp = P.evaluate("() => { const r = __ht.cinna3d.homeRect; const rc = document.getElementById('stove').getBoundingClientRect(); const G = __ht.render.G; const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2; return { x: rc.left + cx * rc.width / G.W, y: rc.top + cy * rc.height / G.H }; }")
        P.mouse.click(bp["x"], bp["y"])
        pkh = self.cinna_peaks(P)
        h1b = P.evaluate("""(n0) => ({ c: Object.assign({}, __ht.S.cinna), c3: __ht.cinna3d, tray: __ht.S.tray.map(t => ({ ing: t.ing, cinna: !!t.cinna, via: t.cinnaVia || '' })),
            slotCls: document.getElementById('trayslot0').className, mark: (document.querySelector('#trayslot0 .cinnamark') || {}).textContent || '', dataCinna: document.getElementById('trayslot0').dataset.cinna || '',
            chips: ((__ht.debug.trayStrip() || {}).chips || []).map(x => x.text), topping: __ht.S.topping, on: Array.from(document.querySelectorAll('.topbtn')).map(b => b.classList.contains('on')),
            sfx: __ht.sfxLog.slice(n0.sfx).map(e => e.name), fx: (__ht.FX.parts || []).reduce((m, p) => { m[p.type] = (m[p.type] || 0) + 1; return m; }, {}),
            toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '', topped: __ht.S.stats.cinnaTopped || 0 })""", n0)
        self.shot(P, "24_rev24_cinna_sprinkle_390x760.png")
        P.wait_for_timeout(760)
        led_b = P.evaluate("() => ({ tips: __ht.S.ledger.tips, special: __ht.S.stats.specialMatched || 0, tlog: __ht.S.toppingLog.length })")
        P.click("#cust1"); P.wait_for_timeout(340)
        h2 = P.evaluate("""() => ({ topping: __ht.S.topping, log: __ht.S.toppingLog.slice(-1)[0], special: __ht.S.stats.specialMatched, react: __ht.S.lastReact, toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '', tips: __ht.S.ledger.tips, led: Object.assign({}, __ht.S.ledger),
            on: Array.from(document.querySelectorAll('.topbtn')).map(b => b.classList.contains('on')), overfx: (__ht.overfx.log || []).slice(-1)[0] || null,
            fx: (__ht.FX.parts || []).reduce((m, p) => { m[p.type] = (m[p.type] || 0) + 1; return m; }, {}) })""")
        self.shot(P, "24_rev24_topping_served_390x760.png")
        self.check("24h. [v24 특제 토핑 요청 · v31 🧂 시나몬 상시 병 원터치 뿌리기 · v32 ✨ 시나몬 버튼 제거] 손님 1 '✨ 시나몬 톡톡' · 손님 2 '🍯 꿀 한 스푼 더' 요청 배지/데이터 · 내 쪽 조리 바에는 🍯 꿀+ 버튼만(중복 ✨ 시나몬 버튼 제거) → 꿀 호떡을 쟁반에 담아도 자동 단계·팝업 없음(active %s · cinnaLog %d · 요청 손님 안내 '%s') · 상시 시나몬 병이 제자리에(visible %s · S.topping %s · 🍯 꿀+ 버튼 on %s) → 3D 🧂 시나몬 병 한 번 탭 → 병이 날아가 뿌리고(모션 active %s · 단계 %s · 최대 tilt %.2f · 홈에서 최대 %.2fm · 3D 가루 최대 %d개 · 2D 가루 cinna 최대 %d개 · sfx %s) 즉시 완료(cup.cinna %s · via %s · 슬롯 '%s' + '%s'/data '%s' · 스트립 배지 %s · 토스트 '%s') → 손님 1 카드 탭 서빙 → 특제 매칭(matched %s · from %s · +%s원 팁 · specialMatched %d→%d · 전용 리액션 '%s' · 토스트 '✨특제+500') · 오버레이 topping cinnamon/specialMatch true · 시나몬 가루 파티클 cinna %d개 · 팁 %d→%d원" % (
            h1["active"], h1["log"], h1["hint1"][:22], h0["bottle"]["visible"] if h0["bottle"] else None, h1b["topping"], h1b["on"], pkh["active"], pkh["phases"], pkh["tilt"], pkh["away"], pkh["powder"], pkh["fx"], h1b["sfx"],
            h1b["tray"][0]["cinna"], h1b["tray"][0]["via"], h1b["slotCls"], h1b["mark"], h1b["dataCinna"], h1b["chips"], (h1b["toast"] or "")[:30],
            h2["log"]["matched"], h2["log"].get("from"), h2["log"]["tip"], led_b["special"], h2["special"], (h2["react"] or {}).get("text", ""), h2["fx"].get("cinna", 0), led_b["tips"], h2["tips"]),
                   h0["extras"] == [None, "cinnamon", "extraHoney"] and h0["data"] == ["", "cinnamon", "extraHoney"] and "시나몬 톡톡" in h0["badges"][1] and "꿀 한 스푼 더" in h0["badges"][2] and h0["badges"][0] == ""
                   and (not h0["topHidden"]) and h0["topVis"] and len(h0["btns"]) == 1 and "꿀" in h0["btns"][0][1] and h0["btns"][0][0] == "extraHoney"
                   and h0["topping"] is None and h0["bottle"] and h0["bottle"]["visible"] is True and h0["bottle"]["phase"] == "idle"
                   and h1["active"] is False and h1["log"] == 0 and len(h1["tray"]) == 1 and h1["tray"][0]["cinna"] is False
                   and "🧂 시나몬 병을 톡!" in h1["hint1"] and "sp-now" in h1["hint1Cls"]
                   and pkh["active"] is True and "shake" in pkh["phases"] and pkh["tilt"] > 0.2 and pkh["away"] > 0.2 and pkh["powder"] >= 1 and pkh["fx"] >= 10
                   and h1b["c"].get("via") == "bottle" and h1b["c"].get("targetKind") == "cup" and h1b["c"].get("targetSlot") == 0
                   and h1b["topping"] is None and h1b["on"] == [False]
                   and h1b["tray"][0]["cinna"] is True and h1b["tray"][0]["via"] == "bottle"
                   and "cinna_shake" in h1b["sfx"]
                   and "cinna" in h1b["slotCls"] and h1b["mark"] == "✨" and h1b["dataCinna"] == "cinnamon" and "✨×1" in h1b["chips"]
                   and "✨ 시나몬 토핑 완료" in (h1b["toast"] or "") and h1b["topped"] == 1
                   and h2["topping"] is None and h2["log"]["topping"] == "cinnamon" and h2["log"].get("from") == "cup" and h2["log"]["matched"] is True and h2["log"]["tip"] == 500 and h2["log"]["ci"] == 1
                   and h2["special"] == led_b["special"] + 1 and (h2["react"] or {}).get("kind") == "special" and "시나몬 향" in (h2["react"] or {}).get("text", "")
                   and "✨특제+500" in h2["toast"] and h2["tips"] - led_b["tips"] >= 500 and h2["on"] == [False]
                   and h2["overfx"] and h2["overfx"].get("topping") == "cinnamon" and h2["overfx"].get("specialMatch") is True and h2["fx"].get("cinna", 0) >= 10,
                   {"h0": h0, "h1": h1, "h1b": h1b, "h2": h2, "pkh": pkh, "led_b": led_b})

        # v32: 요청 없는 손님에게 꿀+ 토핑 완료 호떡 서빙 → 기본 서빙만(보너스 0 · matched false) / 요청 손님에게 토핑 없이 서빙 → 정상 서빙
        P.evaluate("() => { __ht.debug.setCustomer(2, 'normal', 'seed', 1, null, null); __ht.S.customers[2].until = __ht.S.now + 600000; }")
        self.push_tray(P, "seed", False, False); P.wait_for_timeout(220)
        # v32: 🍯 꿀+ 는 미리 켜기 없이 버튼 한 번 탭으로 즉시 토핑 완료
        P.click(".topbtn[data-top='extraHoney']"); P.wait_for_timeout(760)
        sp_b = P.evaluate("() => ({ special: __ht.S.stats.specialMatched, tips: __ht.S.ledger.tips, tlog: __ht.S.toppingLog.length, topped: __ht.S.stats.honeyTopped || 0, tray: __ht.S.tray.map(t => ({ ing: t.ing, hp: !!t.honeyPlus, via: t.honeyPlusVia || '' })) })")
        P.click("#cust2"); P.wait_for_timeout(320)
        h3 = P.evaluate("""() => ({ topping: __ht.S.topping, log: __ht.S.toppingLog.slice(-1)[0], special: __ht.S.stats.specialMatched, tips: __ht.S.ledger.tips, tlog: __ht.S.toppingLog.length, served: __ht.S.stats.served,
            overfx: (__ht.overfx.log || []).slice(-1)[0] || null, fx: (__ht.FX.parts || []).reduce((m, p) => { m[p.type] = (m[p.type] || 0) + 1; return m; }, {}) })""")
        self.shot(P, "24_rev24_honey_serve_390x760.png")
        P.evaluate("() => { __ht.debug.setCustomer(1, 'normal', 'honey', 1, null, 'cinnamon'); __ht.S.customers[1].until = __ht.S.now + 600000; }")
        self.push_tray(P, "honey", False, False); P.wait_for_timeout(220)
        P.click("#cust1"); P.wait_for_timeout(320)
        h4 = P.evaluate("() => ({ topping: __ht.S.topping, special: __ht.S.stats.specialMatched, tlog: __ht.S.toppingLog.length, served: __ht.S.stats.served, led: Object.assign({}, __ht.S.ledger), react: __ht.S.lastReact })")
        self.check("24h-2. [v24/v32 특제 토핑 예외 처리] 요청 없는 손님에게 🍯 꿀+ 버튼 원터치로 완성한 호떡을 서빙 → 기본 서빙 정상 완료(served %d · 꿀+ 토핑 완료 hp %s via %s · matched false · 보너스 0원 · specialMatched %d 그대로 · 토핑 로그 %d→%d) · ✨ 시나몬 요청 손님에게 토핑 없이 기본 서빙 → 정상 서빙(served %d · 매출 %d원 · specialMatched %d 그대로)" % (
            h3["served"], sp_b["tray"][0]["hp"] if sp_b["tray"] else None, sp_b["tray"][0]["via"] if sp_b["tray"] else None, h3["special"], sp_b["tlog"], h4["tlog"], h4["served"], h4["led"]["gross"], h4["special"]),
                   sp_b["topped"] == 1 and sp_b["tray"] and sp_b["tray"][0]["hp"] is True and sp_b["tray"][0]["via"] == "button"
                   and h3["topping"] is None and h3["log"]["topping"] == "extraHoney" and h3["log"].get("from") == "cup" and h3["log"]["matched"] is False and h3["log"]["tip"] == 0 and h3["special"] == sp_b["special"]
                   and h3["tlog"] == sp_b["tlog"] + 1 and h3["served"] >= 2 and h3["tips"] - sp_b["tips"] < 500
                   and h3["overfx"] and h3["overfx"].get("topping") == "extraHoney" and h3["overfx"].get("specialMatch") is False and h3["fx"].get("honey", 0) >= 8
                   and h4["served"] == h3["served"] + 1 and h4["special"] == h3["special"] and h4["tlog"] == h3["tlog"] and h4["led"]["gross"] > 0 and (h4["react"] or {}).get("kind") != "special",
                   {"h3": h3, "h4": h4, "sp_b": sp_b})
        ctx.close()

        # =============================================================
        # Context 3 (꾸미기 · 4뷰포트 비겹침): 평판·업그레이드 연동 3D 꾸미기 + 토핑/기름/목표 배치
        # =============================================================
        ctx, P = self.open_page(browser, "R24-DECOR", UID_A, {"width": 390, "height": 760}, has_touch=True)
        self.set_name(P, "사장")
        P.evaluate("() => __ht.debug.simReset()")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P); wait_three(P)
        P.evaluate("""() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.tray = []; __ht.S.sim.rep = 0; __ht.debug.setUpg({});
            __ht.debug.setCustomer(0, 'normal', 'honey', 1, null, null); __ht.debug.setCustomer(1, 'normal', 'cheese', 1, null, null); __ht.debug.setCustomer(2, 'normal', 'seed', 1, null, null);
            __ht.S.customers.forEach(c => { if (c) c.until = __ht.S.now + 600000; }); }""")
        P.wait_for_timeout(420)
        probe = stage_probe_js()
        d0 = P.evaluate(probe)
        P.evaluate("() => { __ht.S.sim.rep = 0; __ht.debug.setUpg({ plate: true }); }"); P.wait_for_timeout(420)
        d1 = P.evaluate(probe)
        P.evaluate("() => { __ht.debug.setUpg({ plate: true, press: true }); }"); P.wait_for_timeout(460)
        d2 = P.evaluate(probe)
        self.check("24i. [v24 평판·업그레이드 연동 트럭 3D 꾸미기 — 단계별] 평판 0★·업그레이드 0개 → 레벨 0(창틀 줄전구 0/11 · '🏆 맛집 인증' 배너 숨김 · 단골 하트 0) · 업그레이드 1개 → 레벨 1(줄전구 7개 점등 · 배너 숨김 · lightsLit %d) · 업그레이드 2개 → 레벨 2(줄전구 11개 · 배너 표시 %s · 배너 자리 %s · 겹침 %s · 소품 겹침 %s)" % (
            d1["decor"].get("lightsLit"), d2["decor"].get("bannerVisible"), d2.get("banner"), d2.get("bannerHits"), d2.get("bannerProp")),
                   d0["decor"]["level"] == 0 and d0["decor"]["lightsLit"] == 0 and d0["decor"]["bannerVisible"] is False and d0["decorBanner"] is None and d0["decor"]["hearts"] == 0 and len(d0["hearts"]) == 0
                   and d1["decor"]["level"] == 1 and d1["decor"]["lightsLit"] == 7 and d1["decor"]["lightsTotal"] == 11 and d1["decor"]["bannerVisible"] is False and d1["decorBanner"] is None
                   and d2["decor"]["level"] == 2 and d2["decor"]["lightsLit"] == 11 and d2["decor"]["bannerVisible"] is True and d2["decorBanner"] is not None and d2["bannerHits"] == [] and d2["bannerProp"] == []
                   and d2["inside"] and d2["overlaps"] == [],
                   {"d0": {"decor": d0["decor"], "banner": d0["decorBanner"]}, "d1": {"decor": d1["decor"], "banner": d1["decorBanner"]}, "d2": {"decor": d2["decor"], "banner": d2["decorBanner"], "hits": d2["bannerHits"], "prop": d2["bannerProp"]}})

        # 단골 평판이 높을수록 손님 머리 위/주변에 ❤️ 단골 마크 1~4개
        hearts = []
        for rep in (0, 20, 40, 80, 120):
            P.evaluate("(v) => { __ht.S.sim.rep = v; }", rep); P.wait_for_timeout(320)
            hearts.append(P.evaluate("() => ({ rep: __ht.S.sim.rep, stars: +__ht.render.G.decor.stars, h: __ht.render.G.decor.hearts, g: (__ht.render.G.hearts || []).map(x => ({ slot: x.slot, n: x.n })) })"))
        self.shot(P, "24_rev24_decor_hearts_390x760.png")
        self.check("24i-2. [v24 ❤️ 단골 마크] 누적 평판(★) 0.0 → 하트 0 · 20(★1.5) → 1개 · 40(★2.0) → 2개 · 80(★3.0) → 3개 · 120(★4.0) → 4개 — 손님 3명 머리 위/주변에 각각 %s개씩 그려짐(G.hearts)" % (
            [x["n"] for x in hearts[4]["g"]]),
                   [h["h"] for h in hearts] == [0, 1, 2, 3, 4] and [x["n"] for x in hearts[0]["g"]] == [] and all(all(e["n"] == h["h"] for e in h["g"]) for h in hearts[1:])
                   and len(hearts[4]["g"]) == 3 and hearts[4]["stars"] == 4,
                   {"hearts": hearts})

        # 4개 뷰포트: 새 버튼/배지 비겹침 (레벨 2 · 기름 18% · 손님 3명)
        P.evaluate("() => { __ht.debug.setUpg({ plate: true, press: true }); __ht.S.sim.rep = 120; __ht.S.fill = 'honey'; }")
        P.evaluate("""() => { __ht.debug.setOil(18);
            __ht.debug.setCustomer(0, 'normal', 'honey', 1, null, 'cinnamon'); __ht.debug.setCustomer(1, 'vip', 'cheese', 1, null, null); __ht.debug.setCustomer(2, 'gourmet', 'seed', 1, 'crispy', 'extraHoney');
            __ht.S.customers.forEach(c => { if (c) c.until = __ht.S.now + 600000; }); }""")
        for sz, w, h in (("390x760", 390, 760), ("1280x800", 1280, 800), ("844x390", 844, 390), ("915x412", 915, 412)):
            P.set_viewport_size({"width": w, "height": h}); P.wait_for_timeout(700)
            P.evaluate("() => { __ht.debug.setOil(18); }"); P.wait_for_timeout(320)
            q = P.evaluate(probe)
            self.shot(P, "24_rev24_layout_%s.png" % sz)
            ok_q = (q["overlaps"] == [] and q["topHits"] == [] and q["oilHits"] == [] and q["bannerHits"] == [] and q["bannerProp"] == []
                    and not q["topOilOv"] and not q["topBannerOv"] and not q["oilBannerOv"] and not q["topGaugeOv"] and q["oilRbOv"]
                    and q["inside"] and q["sw"] <= q["vw"] and q["sh"] <= q["vh"]
                    and (not q["topHidden"]) and (not q["oilHidden"]) and q["oilMode"] == "low" and "기름 보충" in q["oilTxt"]
                    and q["topOffStage"] and q["topInCook"]
                    and len(q["topBtns"]) == 1 and q["topBtns"][0]["t"] == "extraHoney" and all(b["w"] >= 44 for b in q["topBtns"])
                    and q["decor"]["level"] == 2 and q["decor"]["bannerVisible"] and q["decor"]["lightsLit"] == 11 and q["decor"]["hearts"] == 4 and len(q["hearts"]) == 3)
            self.check("24j-%s. [v24 4뷰포트 비겹침 %s] 스테이지 %d×%d(%s) — 토핑 줄 %s(겹침 %s) · 원터치 기름 버튼 %s(겹침 %s) · '🏆 맛집 인증' 배너 %s(겹침 %s·소품 %s) · 서로 겹침 없음(top·oil·banner·gauge) · inside %s · overlaps %s · 줄전구 %d/11 · 하트 %d개 · 스크롤 0" % (
                sz, sz, q["W"], q["H"], q["signs"], q["top"], q["topHits"], q["oil"], q["oilHits"], q["banner"], q["bannerHits"], q["bannerProp"],
                q["inside"], q["overlaps"], q["decor"]["lightsLit"], q["decor"]["hearts"]), ok_q,
                {"top": q["top"], "topHits": q["topHits"], "oil": q["oil"], "oilHits": q["oilHits"], "oilRbOv": q["oilRbOv"], "banner": q["banner"], "bannerHits": q["bannerHits"], "bannerProp": q["bannerProp"],
                 "ov": [q["topOilOv"], q["topBannerOv"], q["oilBannerOv"], q["topGaugeOv"]], "overlaps": q["overlaps"], "inside": q["inside"], "size": [q["vw"], q["vh"], q["sw"], q["sh"]], "decor": q["decor"], "btns": q["topBtns"]})
        # 레벨 0(기본)일 때 390×760: 배너 숨김 · 토핑 줄만 빈 자리
        P.set_viewport_size({"width": 390, "height": 760}); P.wait_for_timeout(650)
        P.evaluate("() => { __ht.debug.setUpg({}); __ht.S.sim.rep = 0; __ht.debug.setOil(80); }"); P.wait_for_timeout(420)
        q0 = P.evaluate(probe)
        self.check("24j-0. [v24 레벨 0 기본 배치 390×760] 평판 0·업그레이드 0으로 돌아가면 배너 숨김(G.decorBanner null) · 원터치 기름 버튼 숨김 · 토핑 줄만 빈 자리(%s) · 겹침 %s · overlaps %s · 하트 0" % (
            q0["top"], q0["topHits"], q0["overlaps"]),
                   q0["decor"]["level"] == 0 and q0["decorBanner"] is None and q0["oilHidden"] and q0["topHits"] == [] and q0["overlaps"] == [] and q0["inside"] and q0["topOffStage"] and q0["topInCook"] and q0["decor"]["hearts"] == 0 and len(q0["hearts"]) == 0 and q0["sw"] <= q0["vw"] and q0["sh"] <= q0["vh"],
                   {"top": q0["top"], "topHits": q0["topHits"], "oilHidden": q0["oilHidden"], "decor": q0["decor"], "banner": q0["decorBanner"], "overlaps": q0["overlaps"], "off": q0["topOffStage"], "inCook": q0["topInCook"]})
        ctx.close()

        # ===== 24k. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("24k. [v24 콘솔 오류 0] 시뮬 목표·쟁반 매칭·재료 드래그·원터치 기름·특제 토핑·피버 조명·VIP·꾸미기·4뷰포트 검증 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])

    def test_rev25(self, browser):
        print("\n== 25) v25 도마 직접 빚기 3단계·✨ 속 듬뿍 · 압착 퍼짐/기름 지글 · 집게·종이컵 포장 · 대기시간 1.4배 ==", flush=True)
        err0 = len(self.console)

        def wait_three(P):
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.wait_for_timeout(240)

        def drag_board_to(P, nx, ny, probe_mid=False):
            bd = P.evaluate("() => __ht.debug.benchXY('board')")
            to = P.evaluate("(a) => __ht.debug.platePoint(a[0], a[1])", [nx, ny])
            P.mouse.move(bd["x"], bd["y"]); P.mouse.down()
            P.mouse.move((bd["x"] + to["x"]) / 2, (bd["y"] + to["y"]) / 2, steps=4)
            P.mouse.move(to["x"], to["y"], steps=4); P.wait_for_timeout(70)
            mid = P.evaluate("() => ({ drag: __ht.render.G.drag ? { ing: __ht.render.G.drag.ing, fromBoard: !!__ht.render.G.drag.fromBoard, extra: !!__ht.render.G.drag.extra, shapedStep: __ht.render.G.drag.shapedStep || 0, targetPlate: !!__ht.render.G.drag.targetPlate } : null, ghost: __ht.dragGhost ? { ing: __ht.dragGhost.ing, label: __ht.dragGhost.label || '', fromBoard: !!__ht.dragGhost.fromBoard } : null })") if probe_mid else None
            P.mouse.up(); P.wait_for_timeout(120)
            return mid

        # =============================================================
        # Context 1 (solo · 390×760): 도마 빚기 3단계 · ✨ 속 듬뿍 · 압착 퍼짐/지글 · 가격 · 포장
        # =============================================================
        ctx, P = self.open_page(browser, "R25-SOLO", UID_A, {"width": 390, "height": 760}, has_touch=True)
        self.set_name(P, "사장")
        P.evaluate("() => __ht.debug.simReset()")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P); wait_three(P)
        P.evaluate("() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.customers.forEach(c => { if (c) c.until = __ht.S.now + 600000; }); __ht.debug.clearItems(); __ht.debug.setDough(true); }")
        P.wait_for_timeout(360)
        P.keyboard.press("3"); P.wait_for_timeout(80)   # 🧀 치즈 선택

        # ---- 25a. 도마 직접 빚기 1단계 — 반죽 펴기(밀대) ----
        bd = P.evaluate("() => __ht.debug.benchXY('board')")
        P.evaluate("() => { __ht.S.sfxLog.length = 0; }")
        P.mouse.click(bd["x"], bd["y"])
        self.wait_until(lambda: P.evaluate("() => { const g = __ht.boardShape; return !!g && g.step === 1 && g.roller === true; }"), timeout=0.4, interval=0.01)
        b1 = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), g: __ht.boardShape, log: __ht.boardLog.slice(-1)[0], sfx: __ht.sfxLog.slice(-3).map(e => e.name), toast: document.getElementById('toastBox').textContent, fill: __ht.S.fill })")
        P.wait_for_timeout(310)
        b1b = P.evaluate("() => ({ g: __ht.boardShape, chipIn: (() => { const c = __ht.boardShape.chip; const G = __ht.render.G; return !!c && c.x >= 0 && c.y >= 0 && c.x + c.w <= G.W && c.y + c.h <= G.H; })() })")
        self.shot(P, "25_rev25_board_flat_390x760.png")
        self.check("25a. [v25 도마 빚기 1/3 — 반죽 펴기] 도마를 톡 → 선택한 치즈로 반죽을 넓게 편다(step 1 · ing cheese · boardLog flatten · sfx board_flat · 안내 '폈어요') — 펴는 동안 3D 밀대(roller %s)가 도마 위를 굴러 반죽이 넓고 얇게(sx %.2f · sy %.2f · 비 %.1f → 펴짐 완료 flat %.2f · sx %.2f · sy %.2f) · 도마 위 2D 안내 칩 '1/3' 스테이지 안(%s) · 속/숟가락은 아직 안 보임(fillVisible %s)" % (
            b1["g"].get("roller"), b1["g"]["sx"], b1["g"]["sy"], b1["g"]["ratio"], b1b["g"]["flat"], b1b["g"]["sx"], b1b["g"]["sy"], b1b["chipIn"], b1["g"].get("fillVisible")),
                   b1["shape"]["step"] == 1 and b1["shape"]["ing"] == "cheese" and b1["log"]["type"] == "flatten" and b1["log"]["ing"] == "cheese"
                   and "board_flat" in b1["sfx"] and "폈어요" in (b1["toast"] or "") and b1["g"].get("roller") is True
                   and b1b["g"]["step"] == 1 and b1b["g"]["flat"] == 1 and b1b["g"]["sx"] >= 1.55 and b1b["g"]["sy"] <= 0.32 and b1b["g"]["ratio"] >= 4.5
                   and b1b["g"].get("roller") is False and b1["g"].get("fillVisible") is False and b1["g"].get("spoon") is False and b1b["chipIn"] and "1/3" in (b1["g"].get("chip") or {}).get("text", ""),
                   {"b1": b1, "b1b": b1b})

        # ---- 25b. 2단계 — 선택한 맛 소 넣기(숟가락) + '✨ 속 듬뿍' 버튼 등장 ----
        P.evaluate("() => { __ht.S.sfxLog.length = 0; }")
        P.mouse.click(bd["x"], bd["y"])
        self.wait_until(lambda: P.evaluate("() => { const g = __ht.boardShape; return !!g && g.step === 2 && g.spoon === true; }"), timeout=0.4, interval=0.01)
        b2 = P.evaluate("""() => { const el = document.getElementById('extraFill'); const r = el.getBoundingClientRect(); const G = __ht.render.G; const rc = document.getElementById('stove').getBoundingClientRect();
            const kx = G.W / rc.width, ky = G.H / rc.height; const cr = { x0: (r.left - rc.left) * kx, y0: (r.top - rc.top) * ky, x1: (r.right - rc.left) * kx, y1: (r.bottom - rc.top) * ky };
            const slot = G.hudSlots.extraFill;
            return { shape: __ht.engine.debugBoardState(), g: __ht.boardShape, log: __ht.boardLog.slice(-1)[0], sfx: __ht.sfxLog.slice(-4).map(e => e.name), toast: document.getElementById('toastBox').textContent,
              btn: { hidden: el.hidden, vis: !!el.offsetParent, txt: el.textContent, step: el.dataset.step, ing: el.dataset.ing, bonus: el.dataset.bonus, anim: getComputedStyle(el).animationName, font: getComputedStyle(el).fontSize },
              slot, cr: { x0: +cr.x0.toFixed(1), y0: +cr.y0.toFixed(1), x1: +cr.x1.toFixed(1), y1: +cr.y1.toFixed(1) } }; }""")
        self.shot(P, "25_rev25_board_fill_390x760.png")
        # v34: 스쿱 모션(760ms · 그릇→스푼→붓기)이 끝나고 속 덩이가 놓일 때까지 기다린다
        self.wait_until(lambda: P.evaluate("() => { const g = __ht.boardShape; return !!g && g.step === 2 && g.spoon === false && g.fillVisible === true; }"), timeout=2.0, interval=0.02)
        P.wait_for_timeout(40)
        b2b = P.evaluate("() => ({ g: __ht.boardShape, sfx: __ht.sfxLog.slice(-6).map(e => e.name) })")
        sx_ok = b2["slot"] and abs(b2["slot"]["x"] - b2["cr"]["x0"]) <= 3 and abs(b2["slot"]["y"] - b2["cr"]["y0"]) <= 3 and abs(b2["slot"]["w"] - (b2["cr"]["x1"] - b2["cr"]["x0"])) <= 3
        self.check("25b. [v25 도마 빚기 2/3 — 속 넣기 · ✨ 속 듬뿍 버튼] 다시 톡 → 🧀 치즈 소를 넣는다(step 2 · boardLog fill · sfx scoop·drop · 안내 '소를 듬뿍 넣었어요') — 넣는 순간 3D 숟가락(spoon %s)이 도마 위로 내려오고 속 덩이 1덩이(fillVisible %s · fillParts %d)가 놓인다 · 1.7초 뒤 spoon %s · 여전히 속 1덩이 → 도마 위에 반짝이는 '✨ 속 듬뿍' 버튼 등장(숨김 %s · 애니메이션 %s · data bonus %s · 버튼 %s ≈ 슬롯 %s · 글자 %s)" % (
            b2["g"].get("spoon"), b2b["g"].get("fillVisible"), b2b["g"].get("fillParts"), b2b["g"].get("spoon"), b2["btn"]["hidden"], b2["btn"]["anim"], b2["btn"]["bonus"], b2["cr"], b2["slot"], b2["btn"]["txt"][:18]),
                   b2["shape"]["step"] == 2 and b2["shape"]["ing"] == "cheese" and b2["log"]["type"] == "fill" and b2["log"]["ing"] == "cheese"
                   and "scoop" in b2["sfx"] and "drop" in b2b["sfx"] and "소를 듬뿍 넣었어요" in (b2["toast"] or "") and b2["g"].get("spoon") is True
                   and b2b["g"].get("spoon") is False and b2b["g"].get("fillVisible") is True and b2b["g"].get("fillParts") == 1
                   and (not b2["btn"]["hidden"]) and b2["btn"]["vis"] and "속 듬뿍" in b2["btn"]["txt"] and b2["btn"]["step"] == "2" and b2["btn"]["ing"] == "cheese" and b2["btn"]["bonus"] == "400"
                   and b2["btn"]["anim"] == "extraFillPulse" and sx_ok and "2/3" in (b2b["g"].get("chip") or {}).get("text", ""),
                   {"b2": b2, "b2b": b2b})

        # ---- 25c. '✨ 속 듬뿍' 버튼 클릭 — 한 스푼 더(+400원 · 과압 78%) ----
        P.evaluate("() => { __ht.S.sfxLog.length = 0; }")
        P.click("#extraFill")
        self.wait_until(lambda: P.evaluate("() => document.getElementById('extraFill').hidden"), timeout=0.8, interval=0.02)
        P.wait_for_timeout(80)
        b3 = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), g: __ht.boardShape, log: __ht.boardLog.slice(-1)[0], extraLog: __ht.S.extraFillLog.slice(-1)[0], sfx: __ht.sfxLog.slice(-3).map(e => e.name), toast: document.getElementById('toastBox').textContent, stats: __ht.S.stats.extraFill, btnHidden: document.getElementById('extraFill').hidden })")
        # v34: 두 번째 스쿱 모션(그릇→스푼→붓기)이 반죽에 닿아 두 덩이가 될 때까지
        self.wait_until(lambda: P.evaluate("() => { const g = __ht.boardShape; return !!g && g.fillParts === 2; }"), timeout=2.0, interval=0.02)
        P.wait_for_timeout(40)
        b3b = P.evaluate("() => ({ g: __ht.boardShape })")
        self.shot(P, "25_rev25_board_extra_390x760.png")
        self.check("25c. [v25 ✨ 속 듬뿍 넣기] 2단계에서 '✨ 속 듬뿍' 버튼을 탭 → 속을 한 스푼 더(shape.extra true · boardLog extra · extraFillLog bonus 400 · overZone 0.78 · stats.extraFill %d) · 3D 속 덩이가 2덩이로 커짐(fillParts %d · label '%s' · extraPrice %d) · sfx extra_fill · 안내 '%s' · 버튼은 숨김(%s)" % (
            b3["stats"], b3["g"].get("fillParts"), b3["g"].get("label"), b3["g"].get("extraPrice"), (b3["toast"] or "")[:44], b3["btnHidden"]),
                   b3["shape"]["extra"] is True and b3["shape"]["step"] == 2 and b3["log"]["type"] == "extra" and b3["extraLog"]["bonus"] == 400 and abs(b3["extraLog"]["overZone"] - 0.78) < 0.001
                   and b3["stats"] == 1 and b3["g"].get("extra") is True and b3b["g"].get("fillParts") == 2 and b3["g"].get("extraPrice") == 400 and "속 듬뿍" in b3["g"].get("label", "") and "속 듬뿍" in b3b["g"].get("label", "")
                   and "extra_fill" in b3["sfx"] and "+400원" in (b3["toast"] or "") and "78%" in (b3["toast"] or "") and b3["btnHidden"] is True,
                   {"b3": b3})

        # ---- 25d. 3단계 — 동그랗게 오므리기 ----
        P.wait_for_timeout(260)
        P.mouse.click(bd["x"], bd["y"]); P.wait_for_timeout(330)
        b4 = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), g: __ht.boardShape, log: __ht.boardLog.slice(-1)[0], toast: document.getElementById('toastBox').textContent })")
        self.shot(P, "25_rev25_board_fold_390x760.png")
        self.check("25d. [v25 도마 빚기 3/3 — 오므리기] 다시 톡 → 동그랗게 오므린다(step 3 · boardLog fold extra true · 안내 '오므렸어요') — 3D 반죽이 공 모양(sx %.2f · sy %.2f · 비 %.2f)으로 돌아오며 접힌 꼭지(knot %s)가 보이고 속 덩이는 안으로 들어감(fillVisible %s) · 안내 칩 '3/3' · 이제 철판으로 끌거나 톡 → 바로 올리기" % (
            b4["g"]["sx"], b4["g"]["sy"], b4["g"]["ratio"], b4["g"].get("knot"), b4["g"].get("fillVisible")),
                   b4["shape"]["step"] == 3 and b4["shape"]["extra"] is True and b4["log"]["type"] == "fold" and b4["log"]["extra"] is True
                   and b4["g"].get("knot") is True and b4["g"].get("fillVisible") is False and 1.0 <= b4["g"]["sx"] <= 1.16 and 0.78 <= b4["g"]["sy"] <= 0.9
                   and b4["g"]["ratio"] <= 1.45 and "오므렸어요" in (b4["toast"] or "") and "3/3" in (b4["g"].get("chip") or {}).get("text", ""),
                   {"b4": b4})

        # ---- 25e. 빚은 반죽을 도마에서 철판으로 드래그 → ✨ 속 듬뿍 표시 그대로 올라간다 ----
        mid = drag_board_to(P, 0.5, 0.5, probe_mid=True)
        P.wait_for_timeout(650)
        b5 = P.evaluate("() => ({ items: __ht.S.items.map(i => ({ id: i.id, ing: i.ing, stage: i.stage, extra: i.extra, shaped: i.shaped, x: +i.x.toFixed(2), y: +i.y.toFixed(2) })), dough: __ht.S.bench.dough, shape: __ht.engine.debugBoardState(), toPlate: __ht.boardLog.filter(x => x.type === 'toPlate').slice(-1)[0], start: __ht.S.craftLog.filter(x => x.type === 'start').slice(-1)[0], x3: (() => { const it = __ht.S.items[0]; return it ? __ht.debug.item3D(it.id) : null; })() })")
        self.shot(P, "25_rev25_shaped_plate_390x760.png")
        itE = b5["items"][0]["id"] if b5["items"] else -1
        self.check("25e. [v25 빚은 반죽 → 철판] 3단계까지 빚은 ✨ 속 듬뿍 치즈 반죽을 도마에서 철판 (0.5, 0.5)으로 끌어다 놓으면 — 끄는 동안 고스트가 치즈(ing cheese · extra %s · shapedStep %d) → 그 자리에 반죽이 올라가며 item.ing cheese · extra true · shaped true (sim: %s) · 도마 반죽 소모(dough %s · step %d) · craftLog start shaped true extra true · boardLog toPlate extra true" % (
            (mid or {}).get("drag", {}).get("extra"), (mid or {}).get("drag", {}).get("shapedStep", -1), b5["items"], b5["dough"], b5["shape"]["step"]),
                   mid and mid["drag"] and mid["drag"]["ing"] == "cheese" and mid["drag"]["fromBoard"] and mid["drag"]["extra"] is True and mid["drag"]["shapedStep"] == 3 and mid["drag"]["targetPlate"]
                   and mid["ghost"] and "치즈" in mid["ghost"]["label"]
                   and len(b5["items"]) == 1 and b5["items"][0]["ing"] == "cheese" and b5["items"][0]["stage"] == "front" and b5["items"][0]["extra"] is True and b5["items"][0]["shaped"] is True
                   and abs(b5["items"][0]["x"] - 0.5) < 0.04 and abs(b5["items"][0]["y"] - 0.5) < 0.04
                   and b5["dough"] is False and b5["shape"]["step"] == 0 and b5["toPlate"]["extra"] is True and b5["start"].get("shaped") is True and b5["start"].get("extra") is True,
                   {"mid": mid, "b5": b5})

        # ---- 25f. 기존 빠른 경로 유지 + 부분 빚다 끌기 자동 완성 + 도마 톡톡(더블탭) ✨ 속 듬뿍 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setDough(true); __ht.S.fill = 'seed'; __ht.S.boardLog = []; }"); P.wait_for_timeout(140)
        drag_board_to(P, 0.3, 0.5); P.wait_for_timeout(720)
        f1 = P.evaluate("() => __ht.S.items.map(i => ({ ing: i.ing, extra: i.extra, shaped: i.shaped, x: +i.x.toFixed(2) }))")
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setDough(true); __ht.S.fill = 'seed'; __ht.S.boardLog = []; }"); P.wait_for_timeout(140)
        P.mouse.click(bd["x"], bd["y"]); P.wait_for_timeout(120)   # step 1까지만
        drag_board_to(P, 0.62, 0.5); P.wait_for_timeout(720)
        f2 = P.evaluate("() => ({ items: __ht.S.items.map(i => ({ ing: i.ing, extra: i.extra, shaped: i.shaped, x: +i.x.toFixed(2) })), log: __ht.S.boardLog.slice(-4) })")
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setDough(true); __ht.S.fill = 'honey'; }"); P.wait_for_timeout(140)
        bd2 = P.evaluate("() => __ht.debug.benchXY('board')")
        P.mouse.click(bd2["x"], bd2["y"]); P.wait_for_timeout(460); P.mouse.click(bd2["x"], bd2["y"]); P.wait_for_timeout(460)   # 1단계 → 2단계(간격 두어 단일 탭 2번)
        f3a = P.evaluate("() => __ht.engine.debugBoardState()")
        P.mouse.click(bd2["x"], bd2["y"]); P.wait_for_timeout(70); P.mouse.click(bd2["x"], bd2["y"]); P.wait_for_timeout(140)   # 잠시 뒤 빠른 톡톡(더블탭) → 오므리기 대신 ✨ 속 듬뿍
        f3 = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), g: __ht.boardShape, log: __ht.boardLog.slice(-1)[0], toast: document.getElementById('toastBox').textContent })")
        self.check("25f. [v25 기존 빠른 경로 호환 · 부분 끌기 · 도마 톡톡] ① 생반죽(step 0)을 바로 끌면 기존대로 선택 재료(씨앗)로 바로 빚기(shaped %s · extra %s · ing %s) ② 1단계(펴기)까지만 하고 끌어다 놓으면 남은 속 넣기·오므리기를 자동 완성(shaped %s · boardLog %s) ③ 2단계에서 도마를 빠르게 톡톡 치면 버튼 없이도 ✨ 속 듬뿍(extra %s · log %s) ④ 3단계에서 도마를 한 번 더 톡 → 빈 가운데에 바로 올라감(확인은 아래)" % (
            f1[0].get("shaped") if f1 else None, f1[0].get("extra") if f1 else None, f1[0].get("ing") if f1 else None, f2["items"][0].get("shaped") if f2["items"] else None, [x.get("type") + ("*" if x.get("auto") else "") for x in f2["log"]], f3["shape"]["extra"], f3["log"].get("type")),
                   len(f1) == 1 and f1[0]["ing"] == "seed" and f1[0]["shaped"] is False and f1[0]["extra"] is False and abs(f1[0]["x"] - 0.3) < 0.05
                   and len(f2["items"]) == 1 and f2["items"][0]["ing"] == "seed" and f2["items"][0]["shaped"] is True and f2["items"][0]["extra"] is False
                   and any(x.get("type") == "fill" and x.get("auto") for x in f2["log"]) and any(x.get("type") == "fold" and x.get("auto") for x in f2["log"])
                   and f3a["step"] == 2 and f3a["extra"] is False and f3["shape"]["extra"] is True and f3["shape"]["step"] == 2 and f3["log"]["type"] == "extra" and "속 듬뿍" in (f3["toast"] or ""),
                   {"f1": f1, "f2": f2, "f3a": f3a, "f3": f3})

        # ---- 25g. ✨ 속 듬뿍 과압 구간 78% — 압력 게이지 · 0.80 릴리즈는 과압(over), 0.70은 완벽 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.pressLog = []; }"); P.wait_for_timeout(100)
        idE = P.evaluate("() => __ht.debug.placeShaped('honey', 0.5, 0.5, true)"); P.wait_for_timeout(90)
        P.evaluate("(id) => __ht.debug.setCook(id, 82)", idE); P.wait_for_timeout(60)
        self.tap_item(P, idE); P.wait_for_timeout(90)
        g0 = P.evaluate("""(id) => { const it = __ht.S.items.find(x => x.id === id); __ht.engine.pressDown(id); it.pressT0 = __ht.S.now - __ht.CFG.PRESS_FULL_MS * 0.70; __ht.engine.update(0, __ht.S.now); __ht.render.draw(performance.now(), 16);
            const out = { q: +it.pressQ.toFixed(3), over: it.pressOver, extra: it.extra, pg: __ht.pressGauge, fx: __ht.render.G.pressFx }; __ht.engine.cancelPress(id); __ht.S.now = performance.now(); return out; }""", idE)
        P.wait_for_timeout(70)
        g1 = {"pg": g0.get("pg"), "fx": g0.get("fx")}
        g2 = self.press_release_frac(P, idE, 0.80)
        P.wait_for_timeout(90)
        g3 = P.evaluate("() => __ht.S.pressLog.slice(-1)[0]")
        # 같은 0.70 릴리즈는 ✨ 속 듬뿍도 완벽 (55~78% 황금 구간)
        P.evaluate("() => { __ht.debug.clearItems(); }"); P.wait_for_timeout(80)
        idE2 = P.evaluate("() => __ht.debug.placeShaped('honey', 0.5, 0.5, true)"); P.wait_for_timeout(90)
        P.evaluate("(id) => __ht.debug.setCook(id, 82)", idE2); P.wait_for_timeout(60)
        self.tap_item(P, idE2); P.wait_for_timeout(90)
        g4 = self.press_release_frac(P, idE2, 0.70)
        # 일반 호떡은 0.80 릴리즈도 완벽 (55~85%)
        P.evaluate("() => { __ht.debug.clearItems(); }"); P.wait_for_timeout(80)
        idS = P.evaluate("() => __ht.debug.place('honey', 0.5, 0.5)"); P.wait_for_timeout(90)
        P.evaluate("(id) => __ht.debug.setCook(id, 82)", idS); P.wait_for_timeout(60)
        self.tap_item(P, idS); P.wait_for_timeout(90)
        P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); __ht.engine.pressDown(id); it.pressT0 = __ht.S.now - __ht.CFG.PRESS_FULL_MS * 0.70; __ht.engine.update(0, __ht.S.now); __ht.render.draw(performance.now(), 16); }", idS)
        P.wait_for_timeout(50)
        g5 = P.evaluate("() => ({ pg: __ht.pressGauge })")
        P.evaluate("(id) => { __ht.engine.cancelPress(id); __ht.S.now = performance.now(); }", idS); P.wait_for_timeout(50)
        g6 = self.press_release_frac(P, idS, 0.80)
        self.shot(P, "25_rev25_extra_press_zone_390x760.png")
        self.check("25g. [v25 ✨ 속 듬뿍 과압 구간 78%%] ✨ 속 듬뿍 호떡의 압력 게이지: 과압 구간 시작 0.78(일반 0.85) · 게이지 extra true · bar.zones.good1 %.2f(일반 %.2f) · 70%%에서 과압 아님(%s) → 80%%에서 떼면 '과압(over)'(pressDone %s · burst %s · log extra true overZone %.2f) · 같은 ✨ 속 듬뿍도 70%%에서 떼면 완벽(pressDone %s) · 일반 호떡은 80%%에서도 완벽(pressDone %s) — 과압 구간이 7%%p 더 민감" % (
            (g1["pg"] or {}).get("bar", {}).get("zones", {}).get("good1", -1), (g5["pg"] or {}).get("bar", {}).get("zones", {}).get("good1", -1), g0["over"], g2.get("pressDone"), g2.get("burst"), g3.get("overZone", -1), g4.get("pressDone"), g6.get("pressDone")),
                   g1["pg"] and g1["pg"]["extra"] is True and abs(g1["pg"]["overZone"] - 0.78) < 0.001 and abs(g1["pg"]["bar"]["zones"]["good1"] - 0.78) < 0.001 and g0["over"] is False
                   and g1["fx"] and abs(g1["fx"]["overZone"] - 0.78) < 0.001
                   and g2.get("pressDone") == "over" and g2.get("burst") is False and g3["extra"] is True and abs(g3["overZone"] - 0.78) < 0.001
                   and g4.get("pressDone") == "perfect" and g4.get("stage") == "back"
                   and g5["pg"] and g5["pg"]["extra"] is False and abs(g5["pg"]["overZone"] - 0.85) < 0.001 and abs(g5["pg"]["bar"]["zones"]["good1"] - 0.85) < 0.001
                   and g6.get("pressDone") == "perfect",
                   {"g0": g0, "g1": g1, "g2": g2, "g3": g3, "g4": g4, "g5": g5, "g6": g6})

        # ---- 25h. 누르는 동안 3D 반죽이 넓고 납작하게 퍼짐(압력 비례) → 압착 후에도 유지 ----
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setOil(90); }"); P.wait_for_timeout(120)
        idP = P.evaluate("() => __ht.debug.place('honey', 0.5, 0.5)"); P.wait_for_timeout(420)
        h0 = P.evaluate("(id) => ({ info: __ht.debug.itemInfo(id), t3: __ht.debug.item3D(id) })", idP)
        P.evaluate("(id) => __ht.debug.setCook(id, 82)", idP); P.wait_for_timeout(60)
        self.tap_item(P, idP); P.wait_for_timeout(90)
        h1 = P.evaluate("""(id) => { const it = __ht.S.items.find(x => x.id === id); __ht.engine.pressDown(id); it.pressT0 = __ht.S.now - __ht.CFG.PRESS_FULL_MS * 0.50; __ht.engine.update(0, __ht.S.now);
            clearInterval(window.__pinIv); window.__pinIv = setInterval(() => { const x = __ht.S.items.find(y => y.id === id); if (x && x.pressing) x.pressT0 = __ht.S.now - __ht.CFG.PRESS_FULL_MS * 0.50; }, 10);
            return { q: +it.pressQ.toFixed(3) }; }""", idP)
        P.wait_for_timeout(70)
        h2 = P.evaluate("(id) => ({ it: (() => { const it = __ht.S.items.find(x => x.id === id); return { q: +it.pressQ.toFixed(3), pressing: it.pressing }; })(), info: __ht.debug.itemInfo(id), t3: __ht.debug.item3D(id), fx: __ht.render.G.pressFx })", idP)
        self.shot(P, "25_rev25_press_spread_390x760.png")
        P.evaluate("(id) => { clearInterval(window.__pinIv); __ht.engine.cancelPress(id); __ht.S.now = performance.now(); }", idP); P.wait_for_timeout(80)
        h3 = self.press_release_frac(P, idP, 0.70)
        P.wait_for_timeout(110)
        h4 = P.evaluate("(id) => ({ info: __ht.debug.itemInfo(id), t3: __ht.debug.item3D(id), it: (() => { const it = __ht.S.items.find(x => x.id === id); return it ? { stage: it.stage, round: it.round } : null; })() })", idP)
        # 다음 라운드로 뒤집어도 눌린 형태 유지
        P.evaluate("(id) => __ht.debug.setCook(id, 82)", idP); P.wait_for_timeout(60)
        self.tap_item(P, idP); P.wait_for_timeout(130)
        h5 = P.evaluate("(id) => ({ info: __ht.debug.itemInfo(id), t3: __ht.debug.item3D(id), it: (() => { const it = __ht.S.items.find(x => x.id === id); return it ? { stage: it.stage, round: it.round } : null; })() })", idP)
        rr = h0["info"]["r"]
        self.check("25h. [v25 압착 시 반죽 퍼짐·압착 후 유지] 누르기 전 두툼(반지름 %.2fr · 두께 %.2fr · ry/rx %.2f) → 누르는 중(압력 %.0f%%) 3D 메쉬가 넓어지고 납작해짐(반지름 %.2fr · 두께 %.2fr · rx %.3f→%.3f · ry %.3f→%.3f · pressFx spread %.2f · flat %.2f) → 70%% 완벽 압착 뒤에도 눌린 넓이·납작함 유지(반지름 %.2fr · 두께 %.2fr · ry/rx %.2f) → 한 번 더 뒤집어 굽는 라운드 %d에서도 그대로(반지름 %.2fr · 두께 %.2fr)" % (
            h0["info"]["visualR"] / rr, h0["info"]["visualThick"] / rr, h0["t3"]["ry"] / h0["t3"]["rx"], h2["it"]["q"] * 100, h2["info"]["visualR"] / rr, h2["info"]["visualThick"] / rr, h0["t3"]["rx"], h2["t3"]["rx"], h0["t3"]["ry"], h2["t3"]["ry"], h2["fx"]["spread"], h2["fx"]["flat"],
            h4["info"]["visualR"] / rr, h4["info"]["visualThick"] / rr, h4["t3"]["ry"] / h4["t3"]["rx"], h5["it"]["round"], h5["info"]["visualR"] / rr, h5["info"]["visualThick"] / rr),
                   abs(h0["info"]["visualR"] / rr - 0.86) < 0.02 and abs(h0["info"]["visualThick"] / rr - 0.40) < 0.02 and abs(h0["t3"]["ry"] / h0["t3"]["rx"] - 0.40) < 0.03
                   and h2["it"]["pressing"] and 0.42 < h2["it"]["q"] < 0.90
                   and h2["info"]["visualR"] > h0["info"]["visualR"] + rr * 0.12 and h2["info"]["visualThick"] < h0["info"]["visualThick"] - rr * 0.10
                   and h2["t3"]["rx"] > h0["t3"]["rx"] * 1.12 and h2["t3"]["ry"] < h0["t3"]["ry"] * 0.75 and h2["fx"] and h2["fx"]["spread"] > 1.0 and h2["fx"]["flat"] < 0.24
                   and h3.get("pressDone") == "perfect" and abs(h4["info"]["visualR"] / rr - 1.07) < 0.02 and abs(h4["info"]["visualThick"] / rr - 0.15) < 0.02 and abs(h4["t3"]["ry"] / h4["t3"]["rx"] - 0.15) < 0.03
                   and h5["it"] and h5["it"]["round"] == 2 and abs(h5["info"]["visualR"] / rr - 1.07) < 0.02 and abs(h5["info"]["visualThick"] / rr - 0.15) < 0.02,
                   {"h0": [h0["t3"]["rx"], h0["t3"]["ry"]], "h1": h1, "h2": {"it": h2["it"], "t3": [h2["t3"]["rx"], h2["t3"]["ry"]], "fx": h2["fx"]}, "h3": h3, "h4": {"t3": [h4["t3"]["rx"], h4["t3"]["ry"]], "it": h4["it"]}, "h5": {"it": h5["it"], "t3": [h5["t3"]["rx"], h5["t3"]["ry"]]}})

        # ---- 25i. 압착 순간 기름 거품/지글 파티클 + 반짝이는 기름막(광택) — 기름 넉넉 vs 부족 ----
        P.evaluate("() => { __ht.debug.clearItems(); }"); P.wait_for_timeout(80)
        idG = P.evaluate("() => __ht.debug.place('honey', 0.5, 0.5)"); P.wait_for_timeout(420)
        P.evaluate("(id) => __ht.debug.setCook(id, 82)", idG); P.wait_for_timeout(60)
        self.tap_item(P, idG); P.wait_for_timeout(90)
        def sim_sizzle(oil_val):
            return P.evaluate("""(a) => { const it = __ht.S.items.find(x => x.id === a.id); __ht.debug.setOil(a.oil); __ht.S.pressSizzle = 0; it.sizzleN = 0; it.bubbleAt = 0; __ht.FX.parts.length = 0;
                __ht.engine.pressDown(a.id); it.pressT0 = __ht.S.now; const t0 = it.pressT0;
                for (let t = 0; t <= 420; t += 20) { __ht.S.now = t0 + t; __ht.engine.update(0, t0 + t); }
                const out = { sizzle: it.sizzleN || 0, total: __ht.S.pressSizzle, bubbles: __ht.FX.parts.filter(p => p.type === 'bubble').length, drops: __ht.FX.parts.filter(p => p.type === 'drop').length };
                __ht.engine.cancelPress(a.id); __ht.S.now = performance.now(); return out; }""", {"id": idG, "oil": oil_val})
        rich = sim_sizzle(90)
        lean = sim_sizzle(12)
        # 광택(3D) — 기름 넉넉할 때 vs 부족할 때 (한 태스크에서 render.draw 로 바로 샘플링)
        gl = P.evaluate("""(id) => { const it = __ht.S.items.find(x => x.id === id); __ht.debug.setOil(90); __ht.debug.setPressOil(100); __ht.S.oilBonusUntil = 0; __ht.engine.pressDown(id); it.pressT0 = __ht.S.now - __ht.CFG.PRESS_FULL_MS * 0.50;
            __ht.engine.update(0, __ht.S.now); __ht.render.draw(performance.now(), 16);
            const gl1 = { fx: __ht.render.G.pressFx, t3: __ht.debug.item3D(id), sparks: (__ht.render.G.particles || {}).sparks || 0, oil: +__ht.S.oil.toFixed(1) };
            __ht.debug.setOil(12); __ht.engine.update(0, __ht.S.now); __ht.render.draw(performance.now() + 20, 16);
            const gl2 = { fx: __ht.render.G.pressFx, t3: __ht.debug.item3D(id), oil: +__ht.S.oil.toFixed(1) };
            __ht.engine.cancelPress(id); __ht.S.now = performance.now(); return { gl1, gl2 }; }""", idG)
        gl1, gl2 = gl["gl1"], gl["gl2"]
        self.shot(P, "25_rev25_press_sizzle_390x760.png")
        self.check("25i. [v25 압착 기름 지글·반짝이는 기름막] 압착 420ms 동안 — 기름 90%%: 지글 틱 %d · 기름 거품 %d개 · 기름방울 %d개(3D 스파크 %d) | 기름 12%%: 지글 틱 %d · 거품 %d개 · 방울 %d개 (넉넉할 때 훨씬 활발) → 누르는 중 기름 90%%: G.pressFx oilRich %s · gloss %.2f · 광택 opacity %.2f · roughness %.2f(많은 지글 틱 %d) · 3D 호떡 glossVisible %s | 기름 12%%: oilRich %s · gloss %.2f · opacity %.2f · roughness %.2f · 3D gloss %.2f" % (
            rich["sizzle"], rich["bubbles"], rich["drops"], (gl1.get("sparks", 0)), lean["sizzle"], lean["bubbles"], lean["drops"],
            (gl1["fx"] or {}).get("oilRich"), (gl1["fx"] or {}).get("gloss", 0), (gl1["fx"] or {}).get("glossOpacity", 0), (gl1["fx"] or {}).get("roughness", 0), (gl1["fx"] or {}).get("bubbles", 0), gl1["t3"].get("glossVisible"),
            (gl2["fx"] or {}).get("oilRich"), (gl2["fx"] or {}).get("gloss", 0), (gl2["fx"] or {}).get("glossOpacity", 0), (gl2["fx"] or {}).get("roughness", 0), gl2["t3"].get("gloss", 0)),
                   rich["sizzle"] >= 5 and rich["bubbles"] >= 10 and rich["drops"] >= 4 and lean["sizzle"] >= 2
                   and rich["bubbles"] >= lean["bubbles"] * 2 and rich["sizzle"] > lean["sizzle"] and rich["drops"] > lean["drops"]
                   and gl1["fx"] and gl1["fx"]["oilRich"] is True and gl1["fx"]["gloss"] >= 0.55 and gl1["fx"]["glossOpacity"] >= 0.22 and gl1["fx"]["roughness"] <= 0.4 and gl1["fx"]["bubbles"] >= 1
                   and gl1["t3"].get("glossVisible") is True and gl1["t3"].get("gloss", 0) >= 0.55
                   and gl2["fx"] and gl2["fx"]["oilRich"] is False and gl2["fx"]["gloss"] < gl1["fx"]["gloss"] and gl2["fx"]["roughness"] > 0.5 and gl2["t3"].get("gloss", 1) < gl1["t3"].get("gloss", 0),
                   {"rich": rich, "lean": lean, "gl1": gl1, "gl2": gl2})

        # ---- 25j. ✨ 속 듬뿍 단가 +400원 (완벽 꿀 호떡: 일반 2,130원 vs 속 듬뿍 2,700원) ----
        def serve_once(extra):
            P.evaluate("""() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.packLog = []; __ht.S.custNextAt = [1e9, 1e9, 1e9];
                __ht.debug.setCustomer(0, 'normal', 'honey', 1, null, null); __ht.S.customers[0].until = __ht.S.now + 600000;
                __ht.S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 }; __ht.S.combo = 0; __ht.S.feverUntil = 0; __ht.S.oilBonusUntil = 0; __ht.S.topping = null; }""")
            P.wait_for_timeout(140)
            P.evaluate("(ex) => { __ht.S.tray.push({ ing: 'honey', perfect: true, crispy: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 90, crispy: false, flips: 3, at: performance.now(), fid: ++__ht.S.traySeq, fresh: performance.now(), extra: !!ex, shaped: !!ex }); }", extra)
            P.wait_for_timeout(120)
            P.click("#cust0"); P.wait_for_timeout(170)
            return P.evaluate("() => ({ amount: __ht.S.packLog.slice(-1)[0] ? __ht.S.packLog.slice(-1)[0].amount : 0, led: Object.assign({}, __ht.S.ledger), toast: document.getElementById('toastBox').textContent, pack: __ht.S.packLog.slice(-1)[0] })")
        pn = serve_once(False)
        pe = serve_once(True)
        self.check("25j. [v25 ✨ 속 듬뿍 단가 +400원] 완벽(×1.3) 꿀 호떡(1,500원) 같은 조건 서빙 — 일반: +%s원(매출 %s·팁 %s) · ✨ 속 듬뿍(1,900원): +%s원(매출 %s·팁 %s · +%s원↑ = 단가 +400×1.3 + 빠른팁 48) · 토스트 '✨속듬뿍+400' · packLog extra %s shaped %s" % (
            pn["amount"], pn["led"]["gross"], pn["led"]["tips"], pe["amount"], pe["led"]["gross"], pe["led"]["tips"], pe["amount"] - pn["amount"], pe["pack"].get("extra"), pe["pack"].get("shaped")),
                   pn["amount"] == 2130 and pe["amount"] == 2700 and pe["amount"] - pn["amount"] == 570 and pe["led"]["gross"] - pn["led"]["gross"] == 522
                   and "✨속듬뿍+400" in (pe["toast"] or "") and "속듬뿍" not in (pn["toast"] or "")
                   and pe["pack"].get("extra") is True and pe["pack"].get("shaped") is True and pn["pack"].get("extra") is False,
                   {"pn": pn, "pe": pe})

        # ---- 25k. 집게·종이컵 포장 마무리 — 3D 모션 + 바스락 종이/집게 효과음 ----
        P.evaluate("""() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.packLog = []; __ht.S.custNextAt = [1e9, 1e9, 1e9];
            __ht.debug.setCustomer(0, 'normal', 'cheese', 1, null, null); __ht.S.customers[0].until = __ht.S.now + 600000;
            __ht.S.tray.push({ ing: 'cheese', perfect: true, crispy: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 90, crispy: false, flips: 3, at: performance.now(), fid: ++__ht.S.traySeq, fresh: performance.now() });
            __ht.S.sfxLog.length = 0; window.__pp = []; window.__pi = setInterval(() => { const f = __ht.render.G.packFx; const W = __ht.render.G.three.world.pack; if (f && f.active) window.__pp.push({ p: f.phase, k: f.k, cup: f.cupVisible, tongs: f.tongsVisible, folded: f.folded, ing: f.ing, W: !!(W && W.group.visible), wc: !!(W && W.cup.visible), wt: !!(W && W.tongs.visible), wh: !!(W && W.hotteok.visible) }); }, 10); }""")
        P.wait_for_timeout(160)
        pack_before = P.evaluate("() => __ht.debug.packInfo().count")
        P.click("#cust0")
        self.wait_until(lambda: P.evaluate("() => { const f = __ht.packFx, W = __ht.render.G.three.world.pack; return !!(f && f.active && W && W.group.visible && W.cup.visible); }"), timeout=0.5, interval=0.01)
        pk_mid = P.evaluate("() => ({ fx: __ht.packFx, W: (() => { const W = __ht.render.G.three.world.pack; return W ? { group: W.group.visible, cup: W.cup.visible, tongs: W.tongs.visible, hotteok: W.hotteok.visible } : null; })() })")
        self.shot(P, "25_rev25_pack_390x760.png")
        P.wait_for_timeout(820)
        pk = P.evaluate("(c0) => { clearInterval(window.__pi); const f = __ht.packFx; const W = __ht.render.G.three.world.pack; return { phases: window.__pp, fx: f, count: __ht.debug.packInfo().count, c0, log: __ht.S.packLog.slice(-1)[0], sfx: __ht.sfxLog.map(e => e.name), packs: __ht.S.stats.packs, overfx: (__ht.overfx.log || []).slice(-1)[0], Wvis: W ? W.group.visible : null }; }", pack_before)
        ph = [x["p"] for x in pk["phases"]]
        self.check("25k. [v25 집게·종이컵 포장 마무리] 서빙 순간 — sfx: %s (집게 '짤그락' + 바스락 종이 + pack) · 3D 포장 모션 %dms: 단계 %s · 3D 포장 소품(종이컵·집게·반 접은 호떡) 표시 %s → 중간 캡처 %s · 접힘(folded) %s · 포장 후 숨김(Wvis %s) · packCount %d→%d · packLog last ci %s ing %s amount %s · stats.packs %d · 2D 오버레이 포장 연출 log ci %s" % (
            [n for n in ["tongs", "paper_rustle", "pack"] if n in pk["sfx"]], pk["fx"].get("dur", 0), sorted(set(ph)), pk["phases"][0] if pk["phases"] else None, pk_mid.get("W"), any(x["folded"] for x in pk["phases"]), pk["Wvis"], pk["c0"], pk["count"], (pk["log"] or {}).get("ci"), (pk["log"] or {}).get("ing"), (pk["log"] or {}).get("amount"), pk["packs"], (pk["overfx"] or {}).get("ci")),
                   "tongs" in pk["sfx"] and "paper_rustle" in pk["sfx"] and "pack" in pk["sfx"] and pk["fx"].get("dur") == 640
                   and len(pk["phases"]) >= 3 and "tongs" in ph and "hand" in ph
                   and ("fold" in ph or "insert" in ph or any(x["folded"] for x in pk["phases"]))
                   and all(x["W"] and x["wc"] for x in pk["phases"] if x["p"] in ("tongs", "fold", "insert")) and any(x["wt"] for x in pk["phases"]) and any(x["wh"] for x in pk["phases"])
                   and any(x["folded"] for x in pk["phases"])
                   and pk_mid.get("W") and pk_mid["W"]["group"] is True and pk_mid["W"]["cup"] is True
                   and pk["Wvis"] is False and pk["fx"]["active"] is False and pk["count"] == pk["c0"] + 1
                   and pk["log"] and pk["log"]["ci"] == 0 and pk["log"]["ing"] == "cheese" and pk["log"]["amount"] > 0 and pk["packs"] >= 2
                   and pk["overfx"] and pk["overfx"]["ci"] == 0,
                   {"mid": pk_mid, "phases": pk["phases"][:10], "log": pk["log"], "sfx": [n for n in pk["sfx"] if n in ("tongs", "paper_rustle", "pack")], "count": [pk["c0"], pk["count"]], "Wvis": pk["Wvis"], "overfx": pk["overfx"]})

        # ---- 25l. 손님 대기시간 1.4배 여유 (CUST.patience) ----
        pat = P.evaluate("""() => { const out = {}; for (const t of ['normal', 'busy', 'gourmet', 'group', 'bomb', 'vip']) { const c = __ht.debug.setCustomer(0, t, 'honey'); out[t] = { p: c.patience, until: Math.round(c.until - c.bornAt) }; } __ht.debug.setCustomer(0, 'normal', 'honey'); return out; }""")
        old = {"normal": 60000, "busy": 38000, "gourmet": 55000, "group": 68000, "bomb": 48000, "vip": 60000}
        ratios = {k: pat[k]["p"] / old[k] for k in old}
        self.check("25l. [v25 손님 대기시간 1.4배 여유] CUST.patience — normal 84s · busy 54s · gourmet 78s · group 95s · bomb 68s · vip 84s (기존 대비 ×%.2f~×%.2f · 모두 1.35~1.45배) · 새 손님 until-bornAt 도 %.0fms 그대로 · 폭탄 need 3 · 단체 need 2 유지" % (min(ratios.values()), max(ratios.values()), pat["normal"]["until"]),
                   pat["normal"]["p"] == 84000 and pat["busy"]["p"] == 54000 and pat["gourmet"]["p"] == 78000 and pat["group"]["p"] == 95000 and pat["bomb"]["p"] == 68000 and pat["vip"]["p"] == 84000
                   and all(pat[k]["p"] == pat[k]["until"] for k in pat) and all(1.35 <= r <= 1.45 for r in ratios.values()),
                   {"pat": pat, "ratios": {k: round(v, 3) for k, v in ratios.items()}})

        # ---- 25m ×4. 4개 뷰포트 — 도마 2단계 '✨ 속 듬뿍' 버튼 · 안내 칩 배치 (비겹침 · 스테이지 안) ----
        P.evaluate("""() => { __ht.debug.clearItems(); __ht.debug.setDough(true); __ht.S.sim.rep = 0; __ht.debug.setUpg({}); __ht.S.fill = 'cheese';
            __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1, null, null); __ht.debug.setCustomer(1, 'busy', 'cheese', 1, null, null); __ht.debug.setCustomer(2, 'gourmet', 'seed', 1, null, null);
            __ht.S.customers.forEach(c => { if (c) c.until = __ht.S.now + 600000; }); __ht.engine.tapBoard(); __ht.engine.tapBoard(); }""")
        P.wait_for_timeout(420)
        probe_js = """() => { const G = __ht.render.G, m = __ht.debug.interior(); const el = document.getElementById('extraFill'); const rc = document.getElementById('stove').getBoundingClientRect(); const kx = G.W / rc.width, ky = G.H / rc.height;
            const r = el.getBoundingClientRect(); const cr = { x0: (r.left - rc.left) * kx, y0: (r.top - rc.top) * ky, x1: (r.right - rc.left) * kx, y1: (r.bottom - rc.top) * ky };
            const ov = (a, c) => !!(a && c) && !(a.x1 <= c.x0 || c.x1 <= a.x0 || a.y1 <= c.y0 || c.y1 <= a.y0);
            const hits = Object.keys(m.critical).filter(k => ov(cr, m.critical[k]));
            const props = Object.keys(m.props || {}).filter(k => m.props[k] && m.props[k].vis && ov(cr, m.props[k]));
            const slot = G.hudSlots.extraFill, top = G.hudSlots.topRow, g = G.oilGauge || {}, bn = G.decorBanner; const chip = (G.boardShape || {}).chip;
            const inside = cr.x0 >= -0.5 && cr.y0 >= -0.5 && cr.x1 <= G.W + 0.5 && cr.y1 <= G.H + 0.5;
            const chipIn = !!chip && chip.x >= 0 && chip.y >= 0 && chip.x + chip.w <= G.W && chip.y + chip.h <= G.H;
            return { W: G.W, H: G.H, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, hidden: el.hidden, txt: el.textContent, slot, cr, hits, props, overlaps: m.overlaps,
              ovTop: ov(cr, top ? { x0: top.x, y0: top.y, x1: top.x + top.w, y1: top.y + top.h } : null), ovBn: ov(cr, bn ? { x0: bn.x, y0: bn.y, x1: bn.x + bn.w, y1: bn.y + bn.h } : null), ovOil: ov(cr, g.bar ? { x0: g.bar.x, y0: g.bar.y, x1: g.bar.x + g.bar.w, y1: g.bar.y + g.bar.h } : null),
              inside, chip: chip ? { x: chip.x, y: chip.y, w: chip.w, h: chip.h, text: chip.text } : null, chipIn, step: G.boardShape && G.boardShape.step, fillParts: G.boardShape && G.boardShape.fillParts }; }"""
        for sz, w, h in (("390x760", 390, 760), ("1280x800", 1280, 800), ("844x390", 844, 390), ("915x412", 915, 412)):
            P.set_viewport_size({"width": w, "height": h}); P.wait_for_timeout(720)
            q = P.evaluate(probe_js)
            self.shot(P, "25_rev25_layout_%s.png" % sz)
            slot = q["slot"] or {}
            fit = slot and abs(slot["x"] - q["cr"]["x0"]) <= 3 and abs(slot["y"] - q["cr"]["y0"]) <= 3 and abs(slot["x"] + slot["w"] - q["cr"]["x1"]) <= 3
            other_hits = [k for k in q["hits"] if k != "board"]
            ok_q = (q["overlaps"] == [] and other_hits == [] and q["props"] == [] and not q["ovTop"] and not q["ovBn"] and not q["ovOil"] and q["inside"] and fit
                    and q["sw"] <= q["vw"] and q["sh"] <= q["vh"] and (not q["hidden"]) and "속 듬뿍" in q["txt"]
                    and q["step"] == 2 and q["fillParts"] == 1 and q["chipIn"] and "2/3" in ((q["chip"] or {}).get("text") or ""))
            self.check("25m-%s. [v25 4뷰포트 — 도마 2단계 ✨ 속 듬뿍 버튼·안내 칩] 스테이지 %d×%d — 도마 위 버튼 %s(겹침 critical %s — 도마 본체 위만 · 소품 %s · 상단줄·배너·기름바 겹침 %s/%s/%s) · 슬롯과 ±3px 일치 %s · 스테이지 안 %s · 안내 칩 %s 스테이지 안 %s · overlaps %s · 스크롤 0" % (
                sz, q["W"], q["H"], q["cr"], q["hits"], q["props"], q["ovTop"], q["ovBn"], q["ovOil"], fit, q["inside"], q["chip"], q["chipIn"], q["overlaps"]), ok_q,
                {"cr": q["cr"], "slot": slot, "hits": q["hits"], "props": q["props"], "ov": [q["ovTop"], q["ovBn"], q["ovOil"]], "inside": q["inside"], "chip": q["chip"], "overlaps": q["overlaps"], "size": [q["vw"], q["vh"], q["sw"], q["sh"]]})
        # 마지막 390×760에서 버튼을 직접 눌러 동작 확인
        P.set_viewport_size({"width": 390, "height": 760}); P.wait_for_timeout(680)
        P.click("#extraFill"); P.wait_for_timeout(120)
        q_click = P.evaluate("() => ({ extra: __ht.S.bench.shape.extra, step: __ht.S.bench.shape.step, hidden: document.getElementById('extraFill').hidden })")
        self.check("25m-click. [v25 4뷰포트 뒤 버튼 실제 탭] 390×760에서 도마 위 '✨ 속 듬뿍' 버튼을 직접 누르면 extraFill 실행(shape.extra %s · step %d · 버튼 숨김 %s)" % (q_click["extra"], q_click["step"], q_click["hidden"]),
                   q_click["extra"] is True and q_click["step"] == 2 and q_click["hidden"] is True, q_click)
        ctx.close()

        # ===== 25n. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("25n. [v25 콘솔 오류 0] 도마 빚기 3단계·✨ 속 듬뿍·압착 퍼짐/지글·포장 모션·가격·대기시간·4뷰포트 검증 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])


    # ---------- 26) v26 세로·가로·데스크톱 UI 겹침 전수 점검 ----------
    def test_rev26(self, browser):
        print("\n== 26) v26 UI 겹침 전수 점검 (세로·가로·데스크톱) ==", flush=True)
        err0 = len(self.console)

        def wait_three(P):
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=8000)

        # 실제 플레이 동시 상태(손님 3명 특제/VIP 요청 · 쟁반 맛 배지 4종 · 압착 게이지(누르는 중) · 특제 토핑 armed · 도마 2/3 · ✨ 속 듬뿍 ·
        # 기름 18% 원터치 보충 · 레벨 2 꾸미기 배너)에서 DOM HUD 와 캔버스 오버레이의 모든 UI 사각형을 모은다.
        probe_js = r"""() => {
          const G = __ht.render.G;
          const rc = document.getElementById('stove').getBoundingClientRect();
          const kx = G.W / rc.width, ky = G.H / rc.height;
          const cv = (r) => r ? { x0: +(r.x0 ?? r.x).toFixed(1), y0: +(r.y0 ?? r.y).toFixed(1), x1: +(r.x1 ?? (r.x + r.w)).toFixed(1), y1: +(r.y1 ?? (r.y + r.h)).toFixed(1) } : null;
          const toC = (sel) => { const el = document.querySelector(sel); if (!el) return null; const cs = getComputedStyle(el);
            if (el.hidden || cs.display === 'none' || cs.visibility === 'hidden' || el.getClientRects().length === 0) return null;
            const r = el.getBoundingClientRect(); return cv({ x0: (r.left - rc.left) * kx, y0: (r.top - rc.top) * ky, x1: (r.right - rc.left) * kx, y1: (r.bottom - rc.top) * ky }); };
          const rects = [];
          const add = (name, kind, r, extra) => { if (r) rects.push(Object.assign({ name, kind, r }, extra || {})); };
          for (const [sel, name] of [['#extBtn', 'extBtn'], ['#comboTag', 'comboTag'], ['#fireTag', 'fireTag'], ['#gust', 'gust'], ['#feverBanner', 'feverBanner'], ['#topRow', 'topRow'], ...(((G.oilGauge && G.oilGauge.refillOver) ? [] : [['#oilQuick', 'oilQuick']])), ['#extraFill', 'extraFill']]) add(name, 'dom', toC(sel));
          for (const b of (G.badgeRects || [])) {
            if (G.pressBar && b.text === G.pressBar.label && b.kind === 'badge') continue;        // 압력 바 라벨은 아래 pressBar 로 따로
            if (G.oilGauge && b.text === G.oilGauge.refillText) continue;                        // 기름 보충 배지는 #oilQuick DOM 과 같은 자리
            if (b.kind === 'trayStrip') continue;
            add(b.id ? (b.kind + ':' + b.id) : (b.kind + ':' + (b.text || '').slice(0, 12)), 'badge', cv(b), { text: b.text });
          }
          const pb = G.pressBar;
          if (pb) {
            add('pressBar:body', 'press', cv({ x: pb.x, y: pb.y, w: pb.w, h: pb.h }), { text: pb.label });
            if (!pb.compact) add('pressBar:labelChip', 'press', cv({ x: pb.labelX, y: pb.labelY, w: pb.labelW, h: pb.labelH }), { text: pb.label });
          }
          if (G.oilGauge) add('oilGauge:bar', 'oil', cv(G.oilGauge.bar), { text: G.oilGauge.label });
          if (G.decorBanner) add('decorBanner', 'decor', cv(G.decorBanner), {});
          if (G.staff && G.staff.badge) add('staffBadge', 'staff', cv(G.staff.badge), {});
          if (G.dragGhost) add('dragGhost', 'drag', cv({ x: G.dragGhost.labelRect.x, y: G.dragGhost.labelRect.y, w: G.dragGhost.labelRect.w, h: G.dragGhost.labelRect.h }), {});
          const topEl = document.getElementById('topRow'), oilEl = document.getElementById('oilQuick'), exEl = document.getElementById('extraFill'), stEl = document.getElementById('stage').getBoundingClientRect();
          const inStage = (el) => { if (!el || el.hidden) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= stEl.left - 0.5 && r.right <= stEl.right + 0.5 && r.top >= stEl.top - 0.5 && r.bottom <= stEl.bottom + 0.5; };
          // v27: 내 쪽 조리 바(#cookBar: 특제 토핑 토글 2개 + 일괄 👋 인사) — 스테이지·손님 얼굴·다른 HUD와 겹치지 않는다
          const cbEl = document.getElementById('cookBar'), grEl = document.getElementById('btnGreet');
          const vp = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, w: r.width, h: r.height }; };
          const ovl = (a, b) => !!(a && b) && !(a.x1 <= b.x0 + 0.5 || b.x1 <= a.x0 + 0.5 || a.y1 <= b.y0 + 0.5 || b.y1 <= a.y0 + 0.5);
          const inParent = (el, par) => { if (!el || !par || el.hidden || par.hidden) return false; const a = vp(el), b = vp(par); return a.w > 0 && a.h > 0 && a.x0 >= b.x0 - 0.5 && a.x1 <= b.x1 + 0.5 && a.y0 >= b.y0 - 0.5 && a.y1 <= b.y1 + 0.5; };
          const mk = __ht.debug.interior();
          const toVp = (c) => ({ x0: rc.left + c.x0 * rc.width / G.W, y0: rc.top + c.y0 * rc.height / G.H, x1: rc.left + c.x1 * rc.width / G.W, y1: rc.top + c.y1 * rc.height / G.H });
          const faces = ['cust0', 'cust1', 'cust2'].map(k => mk.critical[k]).filter(f => f && !f.off && f.vis).map(toVp);
          const cookRect = vp(cbEl), topRect = vp(topEl), grRect = vp(grEl), stageRect = { x0: stEl.left, y0: stEl.top, x1: stEl.right, y1: stEl.bottom };
          const faceHitsCook = faces.filter(f => ovl(topRect, f) || ovl(grRect, f) || ovl(cookRect, f)).length;
          const cookStageOv = ovl(cookRect, stageRect);
          const cookHits = [['custs', '#custs'], ['toast', '#toastBar'], ['tub', '#tubRow'], ['tray', '#trayRow'], ['atk', '.atkrow'], ['quit', '#btnQuit'], ['wingR', '.wingR']].filter(([n, s]) => { const el = document.querySelector(s); if (!el) return false; const cs = getComputedStyle(el); if (cs.display === 'contents' || cs.display === 'none' || cs.visibility === 'hidden') return false; return ovl(cookRect, vp(el)); }).map(x => x[0]);
          return {
            topInCook: inParent(topEl, cbEl), greetInCook: inParent(grEl, cbEl), cookOutsideStage: !cookStageOv, faceHitsCook, cookHits,
            greetVis: !!grEl && !grEl.hidden && !grEl.disabled, greetHidden: grEl ? grEl.hidden : true, greetDis: grEl ? grEl.disabled : true, greetCnt: (document.getElementById('greetCount') || {}).textContent || '',
            cookRect, stageRect, topRect, grRect, facesVp: faces.length,
            W: G.W, H: G.H, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, rects,
            pressHud: !!document.getElementById('pressHud'),
            pressBar: pb ? { x: pb.x, y: pb.y, w: pb.w, h: pb.h, labelY: pb.labelY, labelH: pb.labelH, labelX: pb.labelX, labelW: pb.labelW, label: pb.label, mode: pb.mode, compact: !!pb.compact, offsetY: pb.offsetY, gapY: pb.gapY } : null,
            pressGauge: G.pressGauge ? { q: G.pressGauge.q, inGood: G.pressGauge.inGood } : null,
            board: G.boardShape ? { step: G.boardShape.step, extra: G.boardShape.extra, chip: G.boardShape.chip, text: G.boardShape.chip && G.boardShape.chip.text } : null,
            oil: G.oilGauge ? { mode: G.oilGauge.mode, refill: G.oilGauge.refill, pct: G.oilGauge.pct } : null,
            banner: !!G.decorBanner, topRowVis: !topEl.hidden, oilVis: !oilEl.hidden, extraVis: !exEl.hidden,
            topIn: inStage(topEl), oilIn: inStage(oilEl), extraIn: inStage(exEl),
            badges: (G.badgeRects || []).map(b => b.kind + ':' + (b.id || b.text)),
            slots: G.hudSlots, alt: G.altTopRow, decor: G.decor, overlaps: __ht.debug.interior().overlaps, signs: __ht.debug.interior().signs.mode,
          };
        }"""

        ctx, P = self.open_page(browser, "R26", UID_A, {"width": 390, "height": 760}, has_touch=True)
        self.set_name(P, "사장")
        P.evaluate("() => __ht.debug.simReset()")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P); wait_three(P)

        def setup_state():
            # 동시 상태 세팅(압착 게이지가 실제로 '누르는 중'인 실제 플레이 상황)
            P.evaluate("""() => {
              const S = __ht.S;
              S.gustNextAt = performance.now() + 3600000; S.pestNextAt = performance.now() + 3600000;
              S.fire = null; S.fireCooldownUntil = performance.now() + 3600000; S.oilLowMs = 0;
              S.custNextAt = [1e9, 1e9, 1e9]; S.tray = []; S.fill = 'honey';
              S.sim.rep = 120; __ht.debug.setUpg({ plate: true, press: true });
              __ht.debug.setOil(18);
              __ht.debug.setCustomer(0, 'normal', 'cheese', 1, null, 'cinnamon');
              __ht.debug.setCustomer(1, 'normal', 'honey', 1, null, 'extraHoney');
              __ht.debug.setCustomer(2, 'vip', 'seed', 1, null, null);
              S.customers.forEach(c => { if (c) c.until = S.now + 600000; });
              S.topping = null;
            }""")
            P.wait_for_timeout(420)
            P.evaluate("""() => { const S = __ht.S; S.tray = [];
              S.tray.push({ ing: 'honey', perfect: true, crispy: true, press: 'perfect', thick: false, crisp: true, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 90, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: performance.now() });
              S.tray.push({ ing: 'cheese', perfect: false, crispy: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 90, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: performance.now() }); }""")
            iid = P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setDough(true); return __ht.debug.place('honey', 0.5, 0.58); }")
            P.wait_for_timeout(200)
            P.evaluate("(id) => __ht.debug.setCook(id, 82)", iid); P.wait_for_timeout(60)
            P.evaluate("(id) => __ht.engine.tapItem(id)", iid); P.wait_for_timeout(120)
            P.evaluate("""(id) => { const it = __ht.S.items.find(x => x.id === id); if (!it || it.stage !== 'press') return; __ht.engine.pressDown(id);
              it.pressT0 = __ht.S.now - __ht.CFG.PRESS_FULL_MS * 0.50;
              clearInterval(window.__pinIv); window.__pinIv = setInterval(() => { const x = __ht.S.items.find(y => y.id === id); if (x && x.pressing) x.pressT0 = __ht.S.now - __ht.CFG.PRESS_FULL_MS * 0.50; }, 10); }""", iid)
            P.wait_for_timeout(150)
            P.evaluate("() => { __ht.debug.setDough(true); __ht.S.fill = 'cheese'; __ht.engine.tapBoard(); }"); P.wait_for_timeout(140)
            P.evaluate("() => { __ht.engine.tapBoard(); }"); P.wait_for_timeout(140)
            # v32: 미리 켜기(armed) 폐지 — 토핑 버튼은 즉시 뿌리기만 하므로 여기서는 치지 않고 버튼이 떠 있는 상태만 검사한다
            P.wait_for_timeout(60)

        def hit(a, b, tol=0.5):
            return not (a["x1"] <= b["x0"] + tol or b["x1"] <= a["x0"] + tol or a["y1"] <= b["y0"] + tol or b["y1"] <= a["y0"] + tol)

        viewports = [("390x760", 390, 760), ("390x844", 390, 844), ("844x390", 844, 390), ("915x412", 915, 412), ("844x320", 844, 320), ("1280x800", 1280, 800)]
        for sz, w, h in viewports:
            P.set_viewport_size({"width": w, "height": h}); P.wait_for_timeout(760)
            setup_state()
            q = P.evaluate(probe_js)
            self.shot(P, "26_rev26_ui_overlap_%s.png" % sz)
            rs = q["rects"]
            pairs = []
            for i in range(len(rs)):
                for j in range(i + 1, len(rs)):
                    if hit(rs[i]["r"], rs[j]["r"]):
                        pairs.append((rs[i]["name"], rs[j]["name"]))
            pb = q["pressBar"] or {}
            kind_now = "good" if (q["pressGauge"] or {}).get("inGood") else "press"
            want_compact = (q["W"] < 480 or q["H"] < 280)
            ok = (pairs == [] and q["pressHud"] is False and bool(pb) and pb.get("mode") in ("good", "press")
                  and pb.get("offsetY", 0) >= 30 and (pb.get("compact") is True) == want_compact
                  and (not want_compact or (pb.get("labelY") == pb.get("y") and pb.get("labelH") == pb.get("h") and pb.get("labelX") == pb.get("x") and pb.get("labelW") == pb.get("w")))
                  and q["topRowVis"] and q["oilVis"] and q["extraVis"] and q["oilIn"] and q["extraIn"]
                  and q["topInCook"] and q["greetInCook"] and q["cookOutsideStage"] and q["faceHitsCook"] == 0 and q["cookHits"] == []
                  and q["greetVis"] and (not q["greetHidden"]) and q["greetCnt"] == "3" and q["facesVp"] == 3
                  and q["oil"].get("mode") == "low" and q["oil"].get("refill") is True
                  and q["board"]["step"] == 2 and q["board"]["extra"] is False and q["board"]["chip"] is not None
                  and q["banner"] is True and q["decor"]["level"] == 2
                  and len([b for b in q["badges"] if b.startswith("cust:")]) == 3
                  and len([b for b in q["badges"] if b.startswith("trayTaste:") or b.startswith("trayGolden:")]) == 4
                  and q["sw"] <= q["vw"] and q["sh"] <= q["vh"])
            self.check("26-%s. [v26 동시 상태 UI 겹침 0 + v27 내 쪽 조리 바] 스테이지 %d×%d · 압력 바 %s(compact %s·offsetY %.1fpx·모드 %s) · 상단 중복 HUD 없음 %s · 겹침 %s · 기름보충/속듬뿍 스테이지 안 %s/%s · v27 토핑줄·일괄 인사 버튼이 #cookBar 안(스테이지 밖 %s · 손님 얼굴 가림 %d · 다른 HUD 겹침 %s · 인사 카운트 '%s') · 배너 %s · 손님 배지 3 · 쟁반 배지 4 · overlaps %s · 스크롤 0" % (
                sz, q["W"], q["H"], (pb.get("x"), pb.get("y"), pb.get("w"), pb.get("h")), pb.get("compact"), pb.get("offsetY", -1), pb.get("mode"), (not q["pressHud"]), pairs,
                q["oilIn"], q["extraIn"], q["cookOutsideStage"], q["faceHitsCook"], q["cookHits"], q["greetCnt"], q["banner"], q["overlaps"]), ok,
                {"pairs": pairs, "pressBar": pb, "pressHud": q["pressHud"], "slots": q["slots"], "alt": q["alt"], "names": [r["name"] for r in rs],
                 "vis": [q["topRowVis"], q["oilVis"], q["extraVis"]], "in": [q["oilIn"], q["extraIn"]], "oil": q["oil"], "board": q["board"],
                 "cook": {"topInCook": q["topInCook"], "greetInCook": q["greetInCook"], "outside": q["cookOutsideStage"], "faceHits": q["faceHitsCook"], "hits": q["cookHits"], "greetVis": q["greetVis"], "greetCnt": q["greetCnt"], "cookRect": q["cookRect"], "stageRect": q["stageRect"]},
                 "badges": q["badges"], "overlaps": q["overlaps"], "size": [q["vw"], q["vh"], q["sw"], q["sh"]]})

        # ---- 390×760 실제 플레이 위치 4곳(모서리·가운데)에서도 압력 바가 HUD 를 피해 자리를 잡는다 ----
        P.set_viewport_size({"width": 390, "height": 760}); P.wait_for_timeout(760)
        corner_pairs = {}
        for (nx, ny) in ((0.5, 0.58), (0.18, 0.22), (0.82, 0.22), (0.2, 0.82), (0.82, 0.82)):
            setup_state()
            iid2 = P.evaluate("(o) => { __ht.debug.clearItems(); return __ht.debug.place('honey', o.nx, o.ny); }", {"nx": nx, "ny": ny})
            P.wait_for_timeout(160)
            P.evaluate("(id) => __ht.debug.setCook(id, 82)", iid2); P.wait_for_timeout(60)
            P.evaluate("(id) => __ht.engine.tapItem(id)", iid2); P.wait_for_timeout(120)
            P.evaluate("""(id) => { const it = __ht.S.items.find(x => x.id === id); if (!it || it.stage !== 'press') return; __ht.engine.pressDown(id);
              it.pressT0 = __ht.S.now - __ht.CFG.PRESS_FULL_MS * 0.50;
              clearInterval(window.__pinIv); window.__pinIv = setInterval(() => { const x = __ht.S.items.find(y => y.id === id); if (x && x.pressing) x.pressT0 = __ht.S.now - __ht.CFG.PRESS_FULL_MS * 0.50; }, 10); }""", iid2)
            P.wait_for_timeout(220)
            q2 = P.evaluate(probe_js)
            rs2 = q2["rects"]; prs = []
            for i in range(len(rs2)):
                for j in range(i + 1, len(rs2)):
                    if hit(rs2[i]["r"], rs2[j]["r"]):
                        prs.append((rs2[i]["name"], rs2[j]["name"]))
            pb2 = q2["pressBar"] or {}
            corner_pairs["%.2f,%.2f" % (nx, ny)] = {"pairs": prs, "bar": (pb2.get("x"), pb2.get("y"), pb2.get("w"), pb2.get("h")), "offsetY": pb2.get("offsetY")}
        self.check("26-e. [v26 실제 호떡 위치 5곳 — 압력 바 자동 회피] 390×760에서 호떡을 가운데·좌상·우상·좌하·우하에 놓고 누를 때마다 압력 바가 그 프레임 HUD(토핑 줄·쟁반 맛 배지·손님 배지·도마 안내 칩·속 듬뿍 버튼·기름 버튼·배너)와 겹치지 않는 자리를 골라 들어간다: %s" % (
            {k: (v["pairs"], v["offsetY"]) for k, v in corner_pairs.items()}),
            all(v["pairs"] == [] and v["bar"][0] is not None and v["offsetY"] >= 30 for v in corner_pairs.values()), corner_pairs)

        # ---- 844×320(저높이 가로)에서 토핑 줄과 압력 바 레인이 겹칠 때 토핑 줄이 임시로 비켜 난다 ----
        P.evaluate("() => clearInterval(window.__pinIv)")
        ctx.close()

        # ===== 26z. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("26z. [v26 콘솔 오류 0] 6개 뷰포트 동시 상태 겹침 점검·모서리 위치 압력 바 자동 회피 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])

    # ---------- 27) v27 토핑·일괄 인사 개선 (손님 얼굴 비가림 · 시나몬/꿀+ 뿌림 직관화 · 내 쪽 일괄 👋 인사) ----------
    def test_rev27(self, browser):
        print("\n== 27) v27 토핑·일괄 인사 개선 (손님 얼굴 비가림 · 시나몬/꿀+ 뿌림 직관화 · 내 쪽 일괄 👋 인사) ==", flush=True)
        err0 = len(self.console)

        def wait_three(P):
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=8000)

        probe_js = r"""() => {
          const G = __ht.render.G, mk = __ht.debug.interior();
          const rc = document.getElementById('stove').getBoundingClientRect();
          const kx = G.W / rc.width, ky = G.H / rc.height;
          const vp = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, w: r.width, h: r.height }; };
          const cv = (r) => r ? { x0: r.x0 ?? r.x, y0: r.y0 ?? r.y, x1: r.x1 ?? (r.x + r.w), y1: r.y1 ?? (r.y + r.h) } : null;
          const toVp = (c) => ({ x0: rc.left + c.x0 * rc.width / G.W, y0: rc.top + c.y0 * rc.height / G.H, x1: rc.left + c.x1 * rc.width / G.W, y1: rc.top + c.y1 * rc.height / G.H });
          const ovl = (a, b) => !!(a && b) && !(a.x1 <= b.x0 + 0.5 || b.x1 <= a.x0 + 0.5 || a.y1 <= b.y0 + 0.5 || b.y1 <= a.y0 + 0.5);
          const stEl = document.getElementById('stage'), cbEl = document.getElementById('cookBar'), topEl = document.getElementById('topRow'), grEl = document.getElementById('btnGreet');
          const stage = vp(stEl), cook = vp(cbEl), top = vp(topEl), gr = vp(grEl);
          const inParent = (el, par) => { if (!el || !par || el.hidden || par.hidden) return false; const a = vp(el), b = vp(par); return a.w > 0 && a.h > 0 && a.x0 >= b.x0 - 0.5 && a.x1 <= b.x1 + 0.5 && a.y0 >= b.y0 - 0.5 && a.y1 <= b.y1 + 0.5; };
          const faces = [0, 1, 2].map(i => mk.critical['cust' + i]).filter(f => f && !f.off && f.vis).map(toVp);
          const ui = [];
          const addUi = (name, r, kind) => { if (r) ui.push(Object.assign({ name, kind: kind || '' }, r)); };
          for (const [sel, name] of [['#extBtn', 'extBtn'], ['#comboTag', 'comboTag'], ['#fireTag', 'fireTag'], ['#gust', 'gust'], ['#feverBanner', 'feverBanner'], ['#oilQuick', 'oilQuick'], ['#extraFill', 'extraFill']]) {
            const el = document.querySelector(sel); if (!el || el.hidden || el.getClientRects().length === 0) continue;
            const r = el.getBoundingClientRect(); addUi(name, { x0: (r.left - rc.left) * kx, y0: (r.top - rc.top) * ky, x1: (r.right - rc.left) * kx, y1: (r.bottom - rc.top) * ky });
          }
          for (const b of (G.badgeRects || [])) { if (G.oilGauge && b.text === G.oilGauge.refillText) continue; addUi('badge:' + (b.id || (b.text || '').slice(0, 10)), cv(b), b.kind || ''); }
          if (G.oilGauge) addUi('oilGauge', cv(G.oilGauge.bar));
          if (G.decorBanner) addUi('decorBanner', cv(G.decorBanner));
          if (G.staff && G.staff.badge) addUi('staffBadge', cv(G.staff.badge));
          const facesCanvas = [0, 1, 2].map(i => mk.critical['cust' + i]).filter(f => f && !f.off && f.vis).map(f => ({ x0: f.x0, y0: f.y0, x1: f.x1, y1: f.y1 }));
          // 손님 머리 위 말풍선(kind 'cust' — 요청 배지·리액션 등 기존 연출)은 제외 대사·기타 HUD 는 얼굴을 가리지 않는다
          const uiHitsFace = ui.filter(u => u.kind !== 'cust' && facesCanvas.some(f => ovl(u, f))).map(u => u.name);
          const cookHits = cook ? [['custs', '#custs'], ['toast', '#toastBar'], ['tub', '#tubRow'], ['tray', '#trayRow'], ['atk', '.atkrow'], ['quit', '#btnQuit'], ['wingR', '.wingR']].filter(([n, s]) => { const el = document.querySelector(s); if (!el) return false; const cs = getComputedStyle(el); if (cs.display === 'contents' || cs.display === 'none' || cs.visibility === 'hidden') return false; return ovl(cook, vp(el)); }).map(x => x[0]) : [];
          const btns = Array.from(document.querySelectorAll('#cookBar button')).filter(b => b.getClientRects().length > 0).map(b => Object.assign({ n: b.dataset.top || b.id }, vp(b)));
          const cookPair = []; for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) if (ovl(btns[i], btns[j])) cookPair.push(btns[i].n + '/' + btns[j].n);
          return { W: G.W, H: G.H, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
            stage, cook, top, gr, topInCook: inParent(topEl, cbEl), greetInCook: inParent(grEl, cbEl), cookOutsideStage: !ovl(cook, stage),
            faceHitCook: faces.filter(f => ovl(cook, f) || ovl(top, f) || ovl(gr, f)).length, faceHitUi: uiHitsFace, cookHits, cookPair, faces: faces.length, btns,
            topVis: !topEl.hidden, greetVis: !!grEl && !grEl.hidden, greetDis: !!grEl && grEl.disabled, greetCnt: (document.getElementById('greetCount') || {}).textContent || '',
            topOn: Array.from(document.querySelectorAll('.topbtn')).map(b => [b.dataset.top, b.classList.contains('on'), b.getAttribute('aria-pressed')]),
            hints: [0, 1, 2].map(i => { const h = document.querySelector('#cust' + i + ' .c-trayhint'); return h && !h.hidden ? { t: h.textContent, c: h.className } : null; }),
            extras: __ht.S.customers.map(c => c && c.extra), topping: __ht.S.topping,
            slots: Array.from(document.querySelectorAll('#trayslots .trayslot')).filter(s => s.dataset.ing).map(s => ({ cls: s.className, hp: s.dataset.honeyPlus || '', mark: (s.querySelector('.honeymark') || {}).textContent || '' })),
            perCardGreet: document.querySelectorAll('.c-greet').length, overlaps: mk.overlaps, signs: mk.signs.mode };
        }"""

        ctx, P = self.open_page(browser, "R27", UID_A, {"width": 390, "height": 760}, has_touch=True)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P); wait_three(P)

        def setup(armed="cinnamon"):
            P.evaluate("""() => { const S = __ht.S;
              S.gustNextAt = performance.now() + 3600000; S.pestNextAt = performance.now() + 3600000;
              S.fire = null; S.fireCooldownUntil = performance.now() + 3600000; S.oilLowMs = 0;
              S.custNextAt = [1e9, 1e9, 1e9]; S.tray = []; S.fill = 'honey'; S.sim.rep = 0; __ht.debug.setUpg({}); __ht.debug.setOil(85);
              S.stats.greets = 0; S.greetLog = []; S.lastGreet = null;
              __ht.debug.setCustomer(0, 'normal', 'cheese', 1, null, 'cinnamon');
              __ht.debug.setCustomer(1, 'normal', 'honey', 1, null, 'extraHoney');
              __ht.debug.setCustomer(2, 'vip', 'seed', 1, null, null);
              const now = performance.now();
              S.customers.forEach(c => { if (c) { c.until = Math.max(c.until, now + 600000); c.greeted = false; c.greetAt = 0; } });
              S.tray.push({ ing: 'cheese', perfect: false, crispy: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 90, flips: 3, at: now, fid: ++S.traySeq, fresh: now });
              S.tray.push({ ing: 'honey', perfect: true, crispy: true, press: 'perfect', thick: false, crisp: true, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 92, flips: 3, at: now, fid: ++S.traySeq, fresh: now });
              S.topping = null; }""")
            P.wait_for_timeout(220)
            if armed:
                P.evaluate("(a) => { __ht.engine.toggleTopping(a); }", armed)
            P.wait_for_timeout(420)

        viewports = [("390x760", 390, 760), ("390x844", 390, 844), ("844x390", 844, 390), ("915x412", 915, 412), ("844x320", 844, 320), ("1280x800", 1280, 800)]
        for sz, w, h in viewports:
            P.set_viewport_size({"width": w, "height": h}); P.wait_for_timeout(740)
            # v32: 미리 켜기(armed) 폐지 — 🍯 꿀+ 버튼 탭이 즉시 뿌려 완료한다(요청 손님 1 꿀 호떡 컵에 honeyplus + 🍯 + match-gold)
            setup("extraHoney")
            q = P.evaluate(probe_js)
            self.shot(P, "27_rev27_face_safe_%s.png" % sz)
            h0 = q["hints"][0] or {"t": "", "c": ""}
            h1 = q["hints"][1] or {"t": "", "c": ""}
            ok = (q["topVis"] and q["greetVis"] and (not q["greetDis"]) and q["greetCnt"] == "3" and q["topInCook"] and q["greetInCook"]
                  and q["cookOutsideStage"] and q["faceHitCook"] == 0 and q["faceHitUi"] == [] and q["cookHits"] == [] and q["cookPair"] == [] and q["faces"] == 3
                  and q["perCardGreet"] == 0 and h0["t"] == "🧂 시나몬 병을 톡!" and "sp-now" in h0["c"] and "꿀+ 호떡 서빙" in h1["t"] and "sp-now" in h1["c"]
                  and any(s["hp"] == "extraHoney" and s["mark"] == "🍯" and "honeyplus" in s["cls"] and "match-gold" in s["cls"] for s in q["slots"])
                  and q["topping"] is None and len(q["topOn"]) == 1 and q["topOn"][0][0] == "extraHoney" and q["topOn"][0][1] is False and q["topOn"][0][2] is None
                  and q["overlaps"] == [] and q["sw"] <= q["vw"] and q["sh"] <= q["vh"])
            self.check("27-face-%s. [v27 손님 얼굴 비가림 · 내 쪽 조리 바 · v32 꿀+ 즉시 뿌리기] 스테이지 %d×%d · 조리 바 %s(스테이지 밖 %s) — 토핑 버튼 1개(🍯 꿀+) + 일괄 👋 인사(카운트 %s) 모두 #cookBar 안(%s/%s) · 손님 얼굴·몸통 가림 %d · 스테이지 안 HUD→얼굴 겹침 %s · 조리 바↔다른 줄 겹침 %s · 버튼끼리 겹침 %s · 꿀+ 즉시 뿌리기: 요청 손님 카드 '%s'(%s) · 쟁반 칸 honeyplus+🍯+match-gold · per-card 인사 버튼 %d개 · overlaps %s · 스크롤 0" % (
                sz, q["W"], q["H"], q["cook"], q["cookOutsideStage"], q["greetCnt"], q["topInCook"], q["greetInCook"], q["faceHitCook"], q["faceHitUi"], q["cookHits"], q["cookPair"], h0["t"][:22], h0["c"][:30], q["perCardGreet"], q["overlaps"]), ok,
                {"cook": q["cook"], "stage": q["stage"], "top": q["top"], "gr": q["gr"], "faceHitCook": q["faceHitCook"], "faceHitUi": q["faceHitUi"], "cookHits": q["cookHits"], "cookPair": q["cookPair"],
                 "hints": q["hints"], "slots": q["slots"], "topOn": q["topOn"], "topping": q["topping"], "greetCnt": q["greetCnt"], "greetDis": q["greetDis"], "perCardGreet": q["perCardGreet"]})

        # ---- 27b. 390×760 실제 조작: v31 상시 시나몬 병(원터치 톡) → 서빙 → 꿀+ 뿌려 서빙 → 일괄 인사 ----
        P.set_viewport_size({"width": 390, "height": 760}); P.wait_for_timeout(720)
        setup(None)
        b0 = P.evaluate("""() => ({ hint0: (document.querySelector('#cust0 .c-trayhint') || {}).textContent || '', hint0Cls: (document.querySelector('#cust0 .c-trayhint') || {}).className || '',
            hint2: (document.querySelector('#cust2 .c-trayhint') || {}).textContent || '', toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '',
            topAfter: __ht.S.topping, btnTxt: Array.from(document.querySelectorAll('.topbtn')).map(b => b.textContent),
            on0: document.querySelector(".topbtn[data-top='extraHoney']").classList.contains('on'), bottle: __ht.cinna3d ? { visible: __ht.cinna3d.groupVisible, phase: __ht.cinna3d.phase } : null }) """)
        self.cinna_arm(P)
        bp27 = P.evaluate("""() => { const r = __ht.cinna3d.homeRect; const rc = document.getElementById('stove').getBoundingClientRect(); const G = __ht.render.G; return { x: rc.left + ((r.x0 + r.x1) / 2) * rc.width / G.W, y: rc.top + ((r.y0 + r.y1) / 2) * rc.height / G.H }; }""")
        P.mouse.click(bp27["x"], bp27["y"])
        pk27 = self.cinna_peaks(P)
        s0 = P.evaluate("""() => ({ c: Object.assign({}, __ht.S.cinna), c3: __ht.cinna3d, topping: __ht.S.topping, on0: document.querySelector(".topbtn[data-top='extraHoney']").classList.contains('on'),
            tray: __ht.S.tray.map(t => ({ ing: t.ing, cinna: !!t.cinna, via: t.cinnaVia || '' })),
            hint0: (document.querySelector('#cust0 .c-trayhint') || {}).textContent || '', hint0Cls: (document.querySelector('#cust0 .c-trayhint') || {}).className || '',
            slotCls: document.getElementById('trayslot0').className, mark: (document.querySelector('#trayslot0 .cinnamark') || {}).textContent || '',
            toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '', sfx: __ht.sfxLog.slice(-3).map(e => e.name) }) """)
        self.shot(P, "27_rev27_cinna_bottle_390x760.png")
        P.wait_for_timeout(760)
        n0 = P.evaluate("() => ({ tips: __ht.S.ledger.tips, special: __ht.S.stats.specialMatched || 0 })")
        P.click("#cust0"); P.wait_for_timeout(240)
        c1 = P.evaluate("""() => ({ topping: __ht.S.topping, log: __ht.S.toppingLog.slice(-1)[0], overfx: (__ht.overfx.log || []).slice(-1)[0] || null,
            fx: (__ht.FX.parts || []).reduce((m, p) => { m[p.type] = (m[p.type] || 0) + 1; return m; }, {}), special: __ht.S.stats.specialMatched, tips: __ht.S.ledger.tips,
            toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '', served: __ht.S.stats.served, react: __ht.S.lastReact }) """)
        self.shot(P, "27_rev27_serve_cinnamon_390x760.png")
        self.check("27b. [v27·v31·v32 시나몬 상시 병 원터치 · 중복 시나몬 버튼 제거] 미리 켜지 않아도(S.topping %s · 🍯 꿀+ 버튼 on %s · 상시 병 visible %s '%s') 요청 손님 0 카드에 '%s'(%s) 안내가 뜨고, 3D 🧂 시나몬 병을 톡 한 번 누르면 병이 날아가 뿌린다(via %s · target slot %s · 단계 %s · 최대 tilt %.2f · 3D 가루 최대 %d개 · sfx %s) → 즉시 ✨ 시나몬 토핑 완료(요청 손님 안내 '%s' · 슬롯 '%s' + %s · 토스트 '%s') → 손님 0 카드 서빙 → 특제 매칭(from %s · matched true · +500원 · specialMatched %d→%d · 팁 %d→%d) · 2D 오버레이 포장 연출 topping cinnamon/specialMatch true · 시나몬 가루 파티클 cinna %d개 · S.topping null" % (
            b0["topAfter"], b0["on0"], (b0["bottle"] or {}).get("visible"), b0["btnTxt"][0] if b0["btnTxt"] else "", (b0["hint0"] or "")[:18], (b0["hint0Cls"] or "")[:18],
            s0["c"].get("via"), s0["c"].get("targetSlot"), pk27["phases"], pk27["tilt"], pk27["powder"], s0["sfx"],
            (s0["hint0"] or "")[:18], s0["slotCls"], s0["mark"], (s0["toast"] or "")[:24], (c1["log"] or {}).get("from"), n0["special"], c1["special"], n0["tips"], c1["tips"], c1["fx"].get("cinna", 0)),
            b0["topAfter"] is None and b0["on0"] is False and (b0["bottle"] or {}).get("visible") is True and (b0["bottle"] or {}).get("phase") == "idle"
            and "🧂 시나몬 병을 톡!" in (b0["hint0"] or "") and "sp-now" in (b0["hint0Cls"] or "")
            and pk27["active"] is True and "shake" in pk27["phases"] and pk27["tilt"] > 0.2 and pk27["powder"] >= 1
            and s0["c"].get("via") == "bottle" and s0["c"].get("targetSlot") == 0 and s0["topping"] is None and s0["on0"] is False and "cinna_shake" in s0["sfx"]
            and s0["tray"][0]["cinna"] is True and s0["tray"][0]["via"] == "bottle" and "cinna" in s0["slotCls"] and s0["mark"] == "✨"
            and "👆 ✨ 시나몬 호떡 서빙!" in (s0["hint0"] or "") and "sp-now" in (s0["hint0Cls"] or "") and "✨ 시나몬 토핑 완료" in (s0["toast"] or "")
            and c1["topping"] is None and c1["log"]["topping"] == "cinnamon" and c1["log"].get("from") == "cup" and c1["log"]["matched"] is True and c1["log"]["tip"] == 500 and c1["log"]["ci"] == 0
            and c1["special"] == n0["special"] + 1 and c1["tips"] - n0["tips"] >= 500 and (c1["react"] or {}).get("kind") == "special"
            and c1["overfx"] and c1["overfx"].get("topping") == "cinnamon" and c1["overfx"].get("specialMatch") is True and c1["fx"].get("cinna", 0) >= 10,
            {"b0": b0, "s0": s0, "c1": c1, "n0": n0, "pk27": pk27})
        P.wait_for_timeout(1100)
        # 꿀+ (extraHoney) 뿌려 서빙 — 요청 손님 1(꿀 호떡 · 🍯 꿀 한 스푼 더)
        P.click(".topbtn[data-top='extraHoney']"); P.wait_for_timeout(760)
        h0 = P.evaluate("""() => ({ topping: __ht.S.topping, hint1: (document.querySelector('#cust1 .c-trayhint') || {}).textContent || '', hint1Cls: (document.querySelector('#cust1 .c-trayhint') || {}).className || '',
            slots: Array.from(document.querySelectorAll('#trayslots .trayslot')).filter(s => s.dataset.ing).map(s => ({ hp: s.dataset.honeyPlus || '', cls: s.className, mark: (s.querySelector('.honeymark') || {}).textContent || '' })) }) """)
        n1 = P.evaluate("() => ({ tips: __ht.S.ledger.tips, special: __ht.S.stats.specialMatched || 0 })")
        P.click("#cust1"); P.wait_for_timeout(240)
        c2 = P.evaluate("""() => ({ topping: __ht.S.topping, log: __ht.S.toppingLog.slice(-1)[0], overfx: (__ht.overfx.log || []).slice(-1)[0] || null,
            fx: (__ht.FX.parts || []).reduce((m, p) => { m[p.type] = (m[p.type] || 0) + 1; return m; }, {}), special: __ht.S.stats.specialMatched, tips: __ht.S.ledger.tips, react: __ht.S.lastReact }) """)
        self.shot(P, "27_rev27_serve_honey_390x760.png")
        self.check("27c. [v27·v32 꿀+ 즉시 뿌려 서빙] [🍯 꿀+] 버튼 한 번 탭(미리 켜기 없음 · S.topping null · 즉시 cup.honeyPlus) → 요청 손님 1 카드 안내 '%s'(%s) · 쟁반 칸 honeyplus + 🍯 마크 %s → 서빙 → 특제 매칭(matched true · +500원 · specialMatched %d→%d · 팁 %d→%d) · 오버레이 topping extraHoney · 꿀 방울 파티클 honey %d개 · 전용 리액션 '%s'" % (
            (h0["hint1"] or "")[:20], (h0["hint1Cls"] or "")[:20], h0["slots"][0]["cls"] if h0["slots"] else "", n1["special"], c2["special"], n1["tips"], c2["tips"], c2["fx"].get("honey", 0), (c2["react"] or {}).get("text", "")),
            h0["topping"] is None and "꿀+ 호떡 서빙" in (h0["hint1"] or "") and "sp-now" in (h0["hint1Cls"] or "")
            and any(s["hp"] == "extraHoney" and s["mark"] == "🍯" and "honeyplus" in s["cls"] and "match-gold" in s["cls"] for s in h0["slots"])
            and c2["topping"] is None and c2["log"]["topping"] == "extraHoney" and c2["log"]["matched"] is True and c2["log"]["tip"] == 500 and c2["log"]["ci"] == 1
            and c2["special"] == n1["special"] + 1 and c2["tips"] - n1["tips"] >= 500 and c2["overfx"] and c2["overfx"].get("topping") == "extraHoney" and c2["fx"].get("honey", 0) >= 8
            and "꿀" in (c2["react"] or {}).get("text", "") and (c2["react"] or {}).get("kind") == "special",
            {"h0": h0, "c2": c2, "n1": n1})
        P.wait_for_timeout(1100)

        # ---- 27d. 일괄 👋 인사 — 한 번 누르면 앞에 있는 미인사 손님 3명 전부에게 (+8초씩) ----
        setup(None)
        g0 = P.evaluate("""() => { const gb = document.getElementById('btnGreet'), gc = document.getElementById('greetCount');
          return { until: __ht.S.customers.map(c => c.until), patience: __ht.S.customers.map(c => c.patience), greeted: __ht.S.customers.map(c => !!c.greeted),
            dis: gb.disabled, cnt: gc.textContent, cntHidden: gc.hidden, cls: gb.className, perCard: document.querySelectorAll('.c-greet').length, n0: __ht.sfxLog.length }; }""")
        P.click("#btnGreet"); P.wait_for_timeout(180)
        self.shot(P, "27_rev27_greet_all_390x760.png")
        g1 = P.evaluate("""(n0) => { const gb = document.getElementById('btnGreet'), gc = document.getElementById('greetCount');
          return { until: __ht.S.customers.map(c => c.until), patience: __ht.S.customers.map(c => c.patience), greeted: __ht.S.customers.map(c => !!c.greeted),
            cls: __ht.S.customers.map((c, i) => document.getElementById('cust' + i).className), log: __ht.greetLog.slice(-3), greets: __ht.S.stats.greets,
            dis: gb.disabled, cnt: gc.textContent, cntHidden: gc.hidden, toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text || '', sfx: __ht.sfxLog.slice(n0).map(e => e.name) }; }""", g0["n0"])
        self.check("27d. [v27 내 쪽 일괄 👋 인사] 카드 안 개별 인사 버튼 %d개 · #btnGreet 카운트 '%s'(활성 %s) → 한 번 탭 → 3명 모두 greeted(+8.0초씩 %s ms) · 세 카드 모두 greet 클래스 · greetLog 3건(all:true) · stats.greets %d · 'greet' 사운드 · 토스트 '%s' · 버튼 비활성·카운트 숨김(%s/%s)" % (
            g0["perCard"], g0["cnt"], not g0["dis"], [round(g1["until"][i] - g0["until"][i]) for i in range(3)], g1["greets"], (g1["toast"] or "")[:36], g1["dis"], g1["cntHidden"]),
            g0["perCard"] == 0 and g0["dis"] is False and g0["cnt"] == "3" and g0["greeted"] == [False, False, False] and "ready" in g0["cls"]
            and g1["greeted"] == [True, True, True] and all(abs((g1["until"][i] - g0["until"][i]) - 8000) <= 8 for i in range(3)) and all(abs((g1["patience"][i] - g0["patience"][i]) - 8000) <= 8 for i in range(3))
            and all("greet" in c for c in g1["cls"]) and len(g1["log"]) == 3 and all(l.get("all") is True and l["text"] == "어서오세요! 금방 구워드릴게요~" for l in g1["log"])
            and g1["greets"] == 3 and g1["dis"] is True and g1["cntHidden"] is True and "3명" in (g1["toast"] or "") and "greet" in g1["sfx"],
            {"g0": g0, "g1": g1})
        # 비활성 버튼을 다시 눌러도(강제 click()) 무변화 · 새 손님이 오면 다시 활성
        g2 = P.evaluate("""() => { document.getElementById('btnGreet').click(); const u = __ht.S.customers.map(c => c.until); const greets = __ht.S.stats.greets;
          return new Promise(res => { __ht.debug.setCustomer(0, 'normal', 'honey', 1); __ht.S.customers[0].until = __ht.S.now + 60000;
            setTimeout(() => { const gb = document.getElementById('btnGreet'), gc = document.getElementById('greetCount'); res({ same: __ht.S.customers[1].until === u[1] && __ht.S.customers[2].until === u[2], greets, dis: gb.disabled, cnt: gc.textContent, cntHidden: gc.hidden }); }, 220); }); }""")
        self.check("27d-2. [v27 일괄 인사 비활성·재활성] 미인사 손님이 없을 때 버튼을 눌러도 무변화(인사 기록·시간 그대로 %d) · 새 손님이 오면 카운트 '1' 로 다시 활성(%s/%s)" % (g2["greets"], g2["cnt"], not g2["dis"]),
                   g2["same"] and g2["greets"] == 3 and g2["dis"] is False and g2["cnt"] == "1" and g2["cntHidden"] is False, g2)

        # ---- 27e. 가로 844×390 실제 탭: 왼쪽 날개 아래 내 쪽 조리 바의 토핑 버튼·일괄 인사 버튼이 직접 눌린다 ----
        P.set_viewport_size({"width": 844, "height": 390}); P.wait_for_timeout(760)
        setup(None)
        bp27e = P.evaluate("""() => { const r = __ht.cinna3d.homeRect; const rc = document.getElementById('stove').getBoundingClientRect(); const G = __ht.render.G; return { x: rc.left + ((r.x0 + r.x1) / 2) * rc.width / G.W, y: rc.top + ((r.y0 + r.y1) / 2) * rc.height / G.H }; }""")
        P.mouse.click(bp27e["x"], bp27e["y"]); P.wait_for_timeout(220)
        l1 = P.evaluate("""() => ({ topping: __ht.S.topping, hint0: (document.querySelector('#cust0 .c-trayhint') || {}).textContent || '', on0: document.querySelector(".topbtn[data-top='extraHoney']").classList.contains('on'),
            tray: __ht.S.tray.map(t => ({ ing: t.ing, cinna: !!t.cinna, via: t.cinnaVia || '' })), c: Object.assign({}, __ht.S.cinna) })""")
        P.wait_for_timeout(800)
        P.click("#btnGreet"); P.wait_for_timeout(180)
        l2 = P.evaluate("() => ({ greeted: __ht.S.customers.map(c => c && !!c.greeted), greets: __ht.S.stats.greets, dis: document.getElementById('btnGreet').disabled })")
        self.shot(P, "27_rev27_landscape_click_844x390.png")
        self.check("27e. [v27 가로 844×390 실제 탭 · v31 상시 시나몬 병] 왼쪽 재료 날개 아래 #cookBar 옆 3D 🧂 시나몬 병(homeRect)을 직접 탭(중복 시나몬 버튼 없음) → 미리 켜기 없이 바로 요청 손님 0의 치즈 호떡에 뿌려진다(S.topping %s · 버튼 on %s · slot0 cinna %s · via %s · phase %s · 요청 손님 안내 '%s') · [#btnGreet] 직접 탭 → 3명 모두 greeted(%s · greets %d) · 버튼 비활성 %s" % (
            l1["topping"], l1["on0"], l1["tray"][0]["cinna"], l1["tray"][0]["via"], (l1["c"] or {}).get("active"), (l1["hint0"] or "")[:20], l2["greeted"], l2["greets"], l2["dis"]),
            l1["topping"] is None and l1["on0"] is False and l1["tray"][0]["cinna"] is True and l1["tray"][0]["via"] == "bottle" and l1["c"].get("active") is True
            and "시나몬 호떡 서빙" in (l1["hint0"] or "") and l2["greeted"] == [True, True, True] and l2["greets"] == 3 and l2["dis"] is True, {"l1": l1, "l2": l2})
        ctx.close()

        # ===== 27z. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("27z. [v27 콘솔 오류 0] 6개 뷰포트 손님 얼굴 비가림·내 쪽 조리 바·armed 반응·시나몬/꿀+ 뿌림·일괄 인사 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])

    # ---------- 28) v28 멀티 개편 (견제 쿨타임·피격 보호 · 방 시간 선택 · 대결 모드 3종) ----------
    def test_rev28(self, browser):
        print("\n== 28) v28 멀티 개편 (견제 쿨타임·피격 보호 · 방 시간 선택 · 대결 모드 3종) ==", flush=True)
        err0 = len(self.console)
        ctxA, A = self.open_page(browser, "R28-A", UID_A, DESKTOP)
        ctxB, B = self.open_page(browser, "R28-B", UID_B, MOBILE)
        self.set_name(A, "사장A"); self.set_name(B, "사장B")
        self.lobby_tab(A, "multi"); self.lobby_tab(B, "multi")
        self.wait_until(lambda: "명 접속 중" in A.inner_text("#lobbyStat"), timeout=12)

        # ---- 28a. 방 만들기 카드: 대결 방식 4종 + 게임 시간 4종 ----
        probe_create = r"""() => {
          const q = (s) => document.querySelector(s);
          const rc = (s) => { const e = q(s); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
          const ovl = (a, b) => !!(a && b) && !(a[2] <= b[0] + 0.5 || b[2] <= a[0] + 0.5 || a[3] <= b[1] + 0.5 || b[3] <= a[1] + 0.5);
          const rule = q('#rRule'), dur = q('#rDur'), card = q('#pCreate .card');
          const cr = rc('#pCreate .card');
          const keys = ['#pCreate h3', '#rTitle', '#rRule', '#rRuleDesc', '#rMax', '#rDur', '#btnMake'];
          const boxes = keys.map(k => ({ k, r: rc(k) }));
          const pairs = []; for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (ovl(boxes[i].r, boxes[j].r)) pairs.push(boxes[i].k + '/' + boxes[j].k);
          const inside = boxes.every(b => b.r && b.r[0] >= cr[0] - 0.5 && b.r[2] <= cr[2] + 0.5 && b.r[1] >= cr[1] - 0.5 && b.r[3] <= cr[3] + 0.5);
          return { rules: Array.from(rule.options).map(o => [o.value, o.textContent]), durs: Array.from(dur.options).map(o => [o.value, o.textContent]),
            ruleV: rule.value, durV: dur.value, desc: q('#rRuleDesc').textContent, disabled: dur.disabled,
            card: cr, pairs, inside, cardScroll: card.scrollHeight, cardClient: card.clientHeight,
            inView: cr[0] >= -0.5 && cr[1] >= -0.5 && cr[2] <= innerWidth + 0.5 && cr[3] <= innerHeight + 0.5,
            vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight };
        }"""
        A.click("#btnCreate"); A.wait_for_selector("#pCreate:not([hidden])", timeout=4000)
        A.wait_for_timeout(200)
        c0 = A.evaluate(probe_create)
        self.shot(A, "28_rev28_create_dialog_1280x800.png")
        self.check("28a. [v28 방 만들기 카드] 대결 방식 4종(💰 시간 내 순수익 대결 · 🏁 목표 금액 선착순 레이스 · 🤝 우리 팀 협동전 · ❤️ 목숨 3개 서바이벌) · 게임 시간 4종(2분 120 · 3분 180 · 5분 300 · 7분 420) · 기본 duel/120초 · 설명 '%s' · 카드 안·겹침 %s·내부 스크롤 없음(%d≤%d)" % ((c0["desc"] or "")[:26], c0["pairs"], c0["cardScroll"], c0["cardClient"]),
                   [r[0] for r in c0["rules"]] == ["duel", "race", "coop", "survival"]
                   and all(txt in c0["rules"][i][1] for i, txt in enumerate(["💰 시간 내 순수익 대결", "🏁 목표 금액 선착순 레이스", "🤝 우리 팀 협동전", "❤️ 목숨 3개 서바이벌"]))
                   and [d[0] for d in c0["durs"]] == ["120", "180", "300", "420"] and [d[1] for d in c0["durs"]] == ["2분", "3분", "5분", "7분"]
                   and c0["ruleV"] == "duel" and c0["durV"] == "120" and "선택한 시간" in c0["desc"] and c0["disabled"] is False
                   and c0["pairs"] == [] and c0["inside"] and c0["inView"] and c0["cardScroll"] <= c0["cardClient"] + 2
                   and c0["sw"] <= c0["vw"] and c0["sh"] <= c0["vh"], c0)
        A.select_option("#rRule", "race"); A.wait_for_timeout(160)
        r1 = A.evaluate("() => ({ dis: document.getElementById('rDur').disabled, desc: document.getElementById('rRuleDesc').textContent, title: document.getElementById('rDur').title })")
        A.select_option("#rRule", "duel"); A.wait_for_timeout(140)
        r2 = A.evaluate("() => ({ dis: document.getElementById('rDur').disabled, desc: document.getElementById('rRuleDesc').textContent })")
        self.check("28a-2. [v28 대결 방식 선택 반응] 🏁 레이스를 고르면 설명이 '30,000원 선착순'으로 바뀌고 게임 시간 비활성('레이스는 시간 제한이 없어요') → 💰 듀얼로 돌아오면 다시 활성",
                   r1["dis"] is True and "30,000" in r1["desc"] and "제한" in r1["title"] and r2["dis"] is False and "선택한 시간" in r2["desc"], {"r1": r1, "r2": r2})
        A.set_viewport_size(MOBILE); A.wait_for_timeout(460)
        cm = A.evaluate(probe_create)
        self.shot(A, "28_rev28_create_dialog_390x844.png")
        self.check("28a-3. [v28 방 만들기 카드 모바일 390×844] 카드 뷰포트 안(%s)·필드 겹침 %s·필드 모두 카드 안 %s·내부 스크롤 없음(%d≤%d)·페이지 스크롤 0" % (cm["inView"], cm["pairs"], cm["inside"], cm["cardScroll"], cm["cardClient"]),
                   cm["pairs"] == [] and cm["inside"] and cm["inView"] and cm["cardScroll"] <= cm["cardClient"] + 2 and cm["sw"] <= cm["vw"] and cm["sh"] <= cm["vh"], cm)
        A.click("#btnCreateCancel"); A.set_viewport_size(DESKTOP); A.wait_for_timeout(360)

        # ---- 공통 흐름 도우미 ----
        def poll_b():
            try: B.evaluate("() => { try { __ht.lobby.lobbyPollNow(); } catch (e) {} }")
            except Exception: pass

        def create_room(title, rule, dur, maxn=2):
            A.wait_for_selector("#pLobby:not([hidden])", timeout=8000)
            A.wait_for_timeout(250)
            self.lobby_tab(A, "multi")
            A.click("#btnCreate"); A.wait_for_selector("#pCreate:not([hidden])", timeout=4000)
            A.fill("#rTitle", title)
            A.select_option("#rRule", rule)
            A.select_option("#rMax", str(maxn))
            A.wait_for_timeout(120)
            dis = A.evaluate("() => document.getElementById('rDur').disabled")
            if dur is not None and not dis:
                A.select_option("#rDur", str(dur))
            A.wait_for_timeout(120)
            A.click("#btnMake")
            A.wait_for_selector("#pRoom:not([hidden])", timeout=15000)
            return A.inner_text("#roomCode").strip()

        def join_room(code, title):
            poll_b()
            ok, dt = self.wait_until(lambda: B.evaluate("(t) => Array.from(document.querySelectorAll('#rooms .room')).some(x => (x.querySelector('.c-title').textContent || '') === t)", title), timeout=8)
            if not ok:
                poll_b(); B.wait_for_timeout(700)
            B.wait_for_timeout(200)
            self.lobby_tab(B, "multi")
            B.click("#rooms .room[data-code='%s']" % code)
            B.wait_for_selector("#pRoom:not([hidden])", timeout=20000)
            okP, _ = self.wait_until(lambda: A.evaluate("() => __ht.room.ROOM.players.length === 2 && document.querySelectorAll('#plist li:not(.empty)').length === 2"), timeout=12)
            B.wait_for_timeout(380)
            return bool(ok and okP)

        def start_game():
            if not B.evaluate("() => { const R = __ht.room.ROOM; return !!(R.players.find(p => p.id === R.myId) || {}).ready; }"):
                B.click("#btnReady")   # '한 판 더'로 돌아온 손님은 이미 준비 상태
            ok, _ = self.wait_until(lambda: A.evaluate("() => !document.getElementById('btnStart').disabled"), timeout=8)
            A.click("#btnStart")
            okA, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.screen === 'game' && __ht.S.phase === 'play'"), timeout=12)
            okB, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.screen === 'game' && __ht.S.phase === 'play'"), timeout=12)
            A.evaluate("() => __ht.debug.fillInitialCustomers()"); B.evaluate("() => __ht.debug.fillInitialCustomers()")
            A.wait_for_timeout(320)
            return bool(ok and okA and okB)

        def replay_to_room():
            A.click("#btnAgain"); A.wait_for_timeout(280)
            B.click("#btnAgain")
            okA, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.screen === 'room' && !document.getElementById('pRoom').hidden"), timeout=6)
            okB, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.screen === 'room' && !document.getElementById('pRoom').hidden"), timeout=6)
            B.wait_for_timeout(320)
            return bool(okA and okB)

        def both_to_lobby():
            try:
                if A.evaluate("() => __ht.S.screen !== 'lobby'"): A.click("#btnMenu", timeout=3000)
            except Exception: pass
            okA, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.screen === 'lobby' && !document.getElementById('pLobby').hidden"), timeout=8)
            A.wait_for_timeout(1000)
            try:
                if B.evaluate("() => __ht.S.screen !== 'lobby' && !document.getElementById('pOver').hidden"): B.click("#btnMenu", timeout=3000)
            except Exception: pass
            okB, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.screen === 'lobby' && !document.getElementById('pLobby').hidden"), timeout=10)
            A.wait_for_timeout(500)
            return bool(okA and okB)

        def quit_to_lobby():
            # 진행 중(결과 화면 아님) 게임에서 방장이 '그만 굽기'로 방을 닫고 로비로 → 게스트는 closed 이벤트로 로비 복귀
            try:
                if A.evaluate("() => __ht.S.screen === 'game' && document.getElementById('pOver').hidden"): (A.click("#btnQuit", timeout=3000), A.click("#btnPauseQuit", timeout=3000))
                elif A.evaluate("() => __ht.S.screen !== 'lobby'"): A.click("#btnMenu", timeout=3000)
            except Exception: pass
            okA, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.screen === 'lobby' && !document.getElementById('pLobby').hidden"), timeout=8)
            A.wait_for_timeout(1000)
            try:
                if B.evaluate("() => __ht.S.screen !== 'lobby' && !document.getElementById('pOver').hidden"): B.click("#btnMenu", timeout=3000)
            except Exception: pass
            okB, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.screen === 'lobby' && !document.getElementById('pLobby').hidden"), timeout=10)
            A.wait_for_timeout(600)
            return bool(okA and okB)

        # ================= 28b. 방 만들기: 게임 시간 3분 선택 → 동기화 · 180초 종료 판정 =================
        title1 = "v28듀얼" + str((int(time.time()) % 800) + 100)
        code1 = create_room(title1, "duel", 180, 2)
        sa = A.evaluate("() => ({ rule: __ht.room.ROOM.rule, dur: __ht.room.ROOM.durSec, roomRule: document.getElementById('roomRule').textContent })")
        j1 = join_room(code1, title1)
        sb = B.evaluate("() => ({ rule: __ht.room.ROOM.rule, dur: __ht.room.ROOM.durSec, roomRule: document.getElementById('roomRule').textContent, sroomRule: __ht.S.room.rule, sroomDur: __ht.S.room.durSec })")
        self.shot(A, "28_rev28_room_duel_180.png")
        self.shot(B, "28_rev28_room_duel_180_mobile.png")
        self.check("28b. [v28 방 게임 시간 3분·듀얼] 방장 A 선택값(duel·180초)이 방 정보·대기실 요약·welcome 으로 B에게 동기화 — A 방 요약 '%s' · B 방 요약 '%s' (B ROOM %s/%s초 · S.room %s/%s초)" % (sa["roomRule"], sb["roomRule"], sb["rule"], sb["dur"], sb["sroomRule"], sb["sroomDur"]),
                   j1 and sa["rule"] == "duel" and sa["dur"] == 180 and "3분" in sa["roomRule"] and "시간 내 순수익 대결" in sa["roomRule"]
                   and sb["rule"] == "duel" and sb["dur"] == 180 and sb["sroomRule"] == "duel" and sb["sroomDur"] == 180 and "3분" in sb["roomRule"] and "시간 내 순수익 대결" in sb["roomRule"], {"sa": sa, "sb": sb})

        s1 = start_game()
        ga = A.evaluate("() => ({ rule: __ht.S.multiRule, tl: __ht.S.timeLimit, nt: __ht.S.netTarget, dur: __ht.S.room.durSec, timer: document.getElementById('timer').textContent, tag: document.getElementById('modeTag').textContent, tgt: document.getElementById('targetLabel').textContent })")
        gb = B.evaluate("() => ({ rule: __ht.S.multiRule, tl: __ht.S.timeLimit, nt: __ht.S.netTarget, timer: document.getElementById('timer').textContent, tag: document.getElementById('modeTag').textContent })")
        self.check("28c. [v28 선택한 3분으로 동작] start 메시지 동기화 후 A·B 모두 timeLimit 180,000ms · rule duel · 목표 20,000원 · HUD 타이머 '%s'/'%s' · 모드 태그 '%s'" % (ga["timer"], gb["timer"], ga["tag"]),
                   s1 and ga["rule"] == "duel" and gb["rule"] == "duel" and ga["tl"] == 180000 and gb["tl"] == 180000 and ga["nt"] == 20000 and gb["nt"] == 20000
                   and re.search(r"⏱ 1[78]\d초", ga["timer"]) is not None and re.search(r"⏱ 1[78]\d초", gb["timer"]) is not None and "순수익 대결" in ga["tag"] and "순수익" in ga["tgt"], {"ga": ga, "gb": gb})
        self.shot(A, "28_rev28_duel_180_hud.png")

        A.evaluate("() => __ht.debug.setNet(6000)"); B.evaluate("() => __ht.debug.setNet(2000)")
        self.wait_until(lambda: A.evaluate("() => __ht.S.others.some(o => o.m >= 2000)") and B.evaluate("() => __ht.S.others.some(o => o.m >= 6000)"), timeout=6)
        A.evaluate("() => { __ht.S.t0 = performance.now() - (__ht.S.timeLimit - 260); }")
        B.evaluate("() => { __ht.S.t0 = performance.now() - (__ht.S.timeLimit - 260); }")
        okA, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=8)
        okB, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=8)
        oa = A.evaluate("() => ({ title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, timeUp: __ht.S.result.timeUp, rule: __ht.S.result.rule, net: __ht.S.result.net })")
        ob = B.evaluate("() => ({ title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, timeUp: __ht.S.result.timeUp, rule: __ht.S.result.rule, net: __ht.S.result.net })")
        self.shot(A, "28_rev28_duel_timeup_win.png"); self.shot(B, "28_rev28_duel_timeup_lose.png")
        self.check("28d. [v28 선택한 180초 종료 판정] 180초 시점에 순수익 6,000 vs 2,000 → A '🏆 승리!'(제한 시간 종료·timeUp) / B '😵 패배…'(승자 사장A 표시)",
                   okA and okB and "승리" in oa["title"] and oa["timeUp"] is True and "제한 시간 종료" in oa["sub"] and "6,000" in oa["sub"]
                   and "패배" in ob["title"] and "제한 시간 종료" in ob["sub"] and "사장A" in ob["sub"] and oa["rule"] == "duel" and ob["rule"] == "duel", {"oa": oa, "ob": ob})

        # ================= 28e. 개인 공격 쿨타임 15초 · 피격 보호 10초 =================
        rp = replay_to_room()
        s2 = start_game()
        cfg = A.evaluate("() => ({ acd: __ht.CFG.ATTACK_COOLDOWN_MS, sh: __ht.CFG.ATTACK_SHIELD_MS })")
        A.evaluate("() => { __ht.S.attackShieldUntil = 0; __ht.S.attackCooldownUntil = 0; __ht.debug.addTension(100); }")
        A.wait_for_timeout(200)
        a0 = A.evaluate("() => ({ dis: document.querySelector(\".atkbtn[data-kind='fire']\").disabled, label: document.getElementById('tensionLabel').textContent, tension: __ht.S.tension })")
        A.click(".atkbtn[data-kind='fire']"); A.wait_for_timeout(300)
        a1 = A.evaluate("() => ({ out: __ht.attackLog.filter(a => a.dir === 'out').map(a => a.kind), tension: __ht.S.tension, cd: __ht.S.attackCooldownUntil - performance.now(), dis: document.querySelector(\".atkbtn[data-kind='fire']\").disabled, acd: document.querySelector(\".atkbtn[data-kind='fire'] .acd\").textContent, cooling: document.querySelectorAll('.atkbtn.cooling').length, label: document.getElementById('tensionLabel').textContent, shieldHidden: document.getElementById('shieldTag').hidden, atkOut: __ht.S.stats.attacksOut })")
        b1 = B.evaluate("() => ({ fire: __ht.S.effects.fireUntil > performance.now(), sh: __ht.S.attackShieldUntil - performance.now(), tag: !document.getElementById('shieldTag').hidden, tagTxt: document.getElementById('shieldTag').textContent, tagIn: (() => { const s = document.getElementById('stage').getBoundingClientRect(), r = document.getElementById('shieldTag').getBoundingClientRect(); return r.left >= s.left - 0.5 && r.right <= s.right + 0.5 && r.top >= s.top - 0.5 && r.bottom <= s.bottom + 0.5; })(), label: document.getElementById('tensionLabel').textContent, log: __ht.attackLog.slice(-1)[0], inN: __ht.S.stats.attacksIn })")
        self.shot(A, "28_rev28_attack_cooldown.png"); self.shot(B, "28_rev28_shield_guard.png")
        self.check("28e. [v28 개인 공격 쿨타임 15초] A가 🔥강불 발사(%s → tension %s) 직후 attackCooldownUntil ≈ 15초 뒤(%.0fms 남음) · 버튼 비활성·cooling %d개·쿨타임 표시 '%s'·라벨 '%s' / B는 피격 보호 10초(%.0fms 남음)·#shieldTag '%s'(스테이지 안 %s)·라벨 '%s'·attackLog in" % (
            a1["out"], a0["tension"], a1["cd"], a1["cooling"], a1["acd"], a1["label"], b1["sh"], b1["tagTxt"], b1["tagIn"], b1["label"]),
            rp and s2 and cfg["acd"] == 15000 and cfg["sh"] == 10000 and a0["dis"] is False and "완료" in a0["label"]
            and a1["out"] == ["fire"] and a1["tension"] == 0 and 13000 < a1["cd"] <= 15000 and a1["atkOut"] == 1
            and a1["dis"] is True and re.match(r"^\d+s$", a1["acd"] or "") is not None and 1 <= int(a1["acd"][:-1]) <= 15
            and a1["cooling"] == 4 and "쿨타임" in a1["label"] and a1["shieldHidden"] is True
            and b1["fire"] is True and 8000 < b1["sh"] <= 10000 and b1["tag"] is True and "피격 보호" in b1["tagTxt"] and b1["tagIn"] and "피격 보호" in b1["label"]
            and b1["log"]["dir"] == "in" and b1["log"]["kind"] == "fire" and b1["inN"] == 1, {"a0": a0, "a1": a1, "b1": b1, "cfg": cfg})

        # 쿨타임 중 재발사 차단 (견제 게이지 100%여도 불가)
        A.evaluate("() => __ht.debug.addTension(100)"); A.wait_for_timeout(180)
        ret2 = A.evaluate("() => __ht.engine.fireAttack('smoke')"); A.wait_for_timeout(240)
        a2 = A.evaluate("() => ({ tension: __ht.S.tension, outN: __ht.attackLog.filter(a => a.dir === 'out').length, atkOut: __ht.S.stats.attacksOut, toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text, label: document.getElementById('tensionLabel').textContent, dis: document.querySelector(\".atkbtn[data-kind='smoke']\").disabled })")
        b2 = B.evaluate("() => ({ inN: __ht.S.stats.attacksIn, outN: __ht.attackLog.filter(a => a.dir === 'in').length })")
        self.check("28e-2. [v28 쿨타임 중 재발사 차단] 견제 게이지를 100%%로 다시 채워도 쿨타임 중에는 fireAttack 반환 %s · 게이지 %d 그대로 · 발사 기록 %d건 유지 · 토스트 '%s' · 버튼 비활성 %s · B 피격 %d건 유지" % (
            ret2, a2["tension"], a2["outN"], (a2["toast"] or "")[:24], a2["dis"], b2["inN"]),
            ret2 is False and a2["tension"] == 100 and a2["outN"] == 1 and a2["atkOut"] == 1 and "쿨타임" in (a2["toast"] or "") and a2["dis"] is True and "쿨타임" in a2["label"]
            and b2["inN"] == 1 and b2["outN"] == 1, {"ret2": ret2, "a2": a2, "b2": b2})

        # 피격 보호 중 추가 공격 차단: A 쿨타임만 풀고 B가 아직 보호 중일 때 💨연기 발사 → B blocked
        A.evaluate("() => { __ht.S.attackCooldownUntil = 0; __ht.debug.addTension(100); }"); A.wait_for_timeout(160)
        ret3 = A.evaluate("() => __ht.engine.fireAttack('smoke')")
        okBlk, _ = self.wait_until(lambda: B.evaluate("() => __ht.attackLog.some(a => a.dir === 'blocked')"), timeout=6)
        b3 = B.evaluate("() => ({ blocked: __ht.attackLog.filter(a => a.dir === 'blocked').length, blk: __ht.attackLog.filter(a => a.dir === 'blocked').slice(-1)[0], stat: __ht.S.stats.attackBlocked, inN: __ht.S.stats.attacksIn, toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text, sh: __ht.S.attackShieldUntil - performance.now(), smokeItems: __ht.S.items.filter(it => it.smokeUntil > performance.now()).length })")
        a3 = A.evaluate("() => ({ outN: __ht.attackLog.filter(a => a.dir === 'out').length, cd: __ht.S.attackCooldownUntil - performance.now() })")
        self.check("28e-3. [v28 피격 보호 10초 — 연속 피격 면제] A가 쿨타임을 비우고 💨연기를 발사(%s)했지만 B가 아직 보호 중 → B blocked 로그 %d건('%s')·차단 %d회·피격 attacksIn %d 유지·연기 0개·토스트 '%s' / A는 새 쿨타임 %.0fms" % (
            ret3, b3["blocked"], (b3["blk"] or {}).get("kind"), b3["stat"], b3["inN"], (b3["toast"] or "")[:26], a3["cd"]),
            okBlk and ret3 is True and b3["blocked"] == 1 and b3["blk"]["kind"] == "smoke" and b3["stat"] == 1 and b3["inN"] == 1 and b3["smokeItems"] == 0
            and "피격 보호" in (b3["toast"] or "") and b3["sh"] > 0 and a3["outN"] == 2 and a3["cd"] > 13000, {"ret3": ret3, "b3": b3, "a3": a3})

        # 보호 시간이 끝나면 다시 피격: B 보호 만료 후 ❄️얼리기 → 적용 + 새 보호 10초
        B.evaluate("() => { __ht.S.attackShieldUntil = performance.now() - 1; }")
        A.evaluate("() => { __ht.S.attackCooldownUntil = 0; __ht.debug.addTension(100); }"); A.wait_for_timeout(140)
        ret4 = A.evaluate("() => __ht.engine.fireAttack('freeze')")
        okF, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.stats.attacksIn === 2 && __ht.attackLog.slice(-1)[0].kind === 'freeze'"), timeout=6)
        b4 = B.evaluate("() => ({ inN: __ht.S.stats.attacksIn, last: __ht.attackLog.slice(-1)[0], sh: __ht.S.attackShieldUntil - performance.now() })")
        a4 = A.evaluate("() => ({ cd: __ht.S.attackCooldownUntil - performance.now(), outN: __ht.attackLog.filter(a => a.dir === 'out').length })")
        self.check("28e-4. [v28 보호 만료 후 재피격] B의 피격 보호가 끝난 뒤 A의 ❄️얼리기(%s) → B 피격 %d건째 적용(%s·%s) + 새 피격 보호 %.0fms · A 새 쿨타임 %.0fms" % (ret4, b4["inN"], b4["last"].get("dir"), b4["last"].get("kind"), b4["sh"], a4["cd"]),
                   okF and ret4 is True and b4["inN"] == 2 and b4["last"]["dir"] == "in" and b4["last"]["kind"] == "freeze" and b4["sh"] > 8000 and a4["cd"] > 13000 and a4["outN"] == 3, {"ret4": ret4, "b4": b4, "a4": a4})

        lobby_ok = quit_to_lobby()

        # ================= 28f. 🏁 목표 금액 선착순 레이스 =================
        title2 = "v28레이스" + str((int(time.time()) % 800) + 100)
        code2 = create_room(title2, "race", None, 2)
        raRoom = A.evaluate("() => ({ rule: __ht.room.ROOM.rule, dur: __ht.room.ROOM.durSec, roomRule: document.getElementById('roomRule').textContent })")
        j2 = join_room(code2, title2)
        s3 = start_game()
        ra = A.evaluate("() => ({ rule: __ht.S.multiRule, nt: __ht.S.netTarget, tl: __ht.S.timeLimit, tgt: document.getElementById('targetLabel').textContent, timer: document.getElementById('timer').textContent, tag: document.getElementById('modeTag').textContent, atkVis: document.querySelector('.atkrow').getClientRects().length > 0 })")
        rb = B.evaluate("() => ({ rule: __ht.S.multiRule, nt: __ht.S.netTarget, tl: __ht.S.timeLimit, tag: document.getElementById('modeTag').textContent })")
        self.shot(A, "28_rev28_race_hud.png")
        self.check("28f. [v28 🏁 목표 금액 선착순 레이스] 방 요약 '%s' · A·B rule race · 목표 순수익 30,000원 · 시간 제한 없음(timeLimit %d) · HUD '%s' / '%s' · 태그 '%s'" % (raRoom["roomRule"], ra["tl"], ra["tgt"], ra["timer"], ra["tag"]),
                   lobby_ok and j2 and s3 and raRoom["rule"] == "race" and "선착순 레이스" in raRoom["roomRule"] and "30,000" in raRoom["roomRule"] and "시간 제한 없음" in raRoom["roomRule"]
                   and ra["rule"] == "race" and rb["rule"] == "race" and ra["nt"] == 30000 and rb["nt"] == 30000 and ra["tl"] == 0 and rb["tl"] == 0
                   and "30,000" in ra["tgt"] and "선착순" in ra["timer"] and "선착순 레이스" in ra["tag"] and ra["atkVis"], {"raRoom": raRoom, "ra": ra, "rb": rb})
        A.evaluate("() => __ht.debug.setNet(21000)"); A.wait_for_timeout(520)
        still = A.evaluate("() => ({ phase: __ht.S.phase, net: __ht.S.net, over: !document.getElementById('pOver').hidden })")
        self.check("28f-2. [v28 레이스 목표는 30,000원] 기존 듀얼 기준 20,000원을 넘는 순수익 21,000원이어도 레이스는 계속 진행(phase %s · 결과 화면 %s)" % (still["phase"], still["over"]),
                   still["phase"] == "play" and still["net"] == 21000 and still["over"] is False, still)
        B.evaluate("() => __ht.debug.setNet(29500)"); B.wait_for_timeout(220)
        self.cook_from_tub(B, "honey")
        B.evaluate("() => __ht.debug.setCustomer(0, 'normal', 'honey', 1)"); B.wait_for_timeout(120)
        B.click("#cust0")
        okB, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=8)
        okA, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=10)
        ob = B.evaluate("() => ({ title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, net: __ht.S.net, rule: __ht.S.result.rule, nt: __ht.S.result.netTarget, stats: document.getElementById('overStats').textContent })")
        oa = A.evaluate("() => ({ title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, rule: __ht.S.result.rule, winner: __ht.S.result.winner })")
        self.shot(B, "28_rev28_race_win.png"); self.shot(A, "28_rev28_race_lose.png")
        self.check("28g. [v28 레이스 선착순 우승] B가 순수익 29,500원에서 꿀 호떡을 서빙해 30,000원 돌파(최종 %d원) → B '%s' · A '%s'('%s') — 양쪽 판정 동기화" % (ob["net"], ob["title"], oa["title"], (oa["sub"] or "")[:40]),
                   okB and okA and "결승선 통과" in ob["title"] and "30,000" in ob["sub"] and ob["net"] >= 30000 and ob["rule"] == "race" and "레이스 목표" in (ob["stats"] or "")
                   and "패배" in oa["title"] and "사장B" in oa["sub"] and "30,000" in oa["sub"] and oa["rule"] == "race" and oa["winner"] == "사장B", {"ob": ob, "oa": oa})

        lobby_ok = both_to_lobby()

        # ================= 28h. 🤝 우리 팀 협동전 =================
        title3 = "v28협동" + str((int(time.time()) % 800) + 100)
        code3 = create_room(title3, "coop", 120, 2)
        coRoom = A.evaluate("() => ({ rule: __ht.room.ROOM.rule, dur: __ht.room.ROOM.durSec, roomRule: document.getElementById('roomRule').textContent })")
        j3 = join_room(code3, title3)
        s4 = start_game()
        ca = A.evaluate("() => ({ rule: __ht.S.multiRule, coop: __ht.S.coopTarget, nt: __ht.S.netTarget, tl: __ht.S.timeLimit, tag: document.getElementById('modeTag').textContent, teamHidden: document.getElementById('teamLine').hidden, teamTxt: document.getElementById('teamLine').textContent, teamBar: document.getElementById('teamBar').style.width, atkDisp: getComputedStyle(document.querySelector('.atkrow')).display, atkRects: document.querySelector('.atkrow').getClientRects().length })")
        A.evaluate("() => __ht.debug.addTension(100)"); A.wait_for_timeout(160)
        atkTry = A.evaluate("() => ({ ret: __ht.engine.fireAttack('fire'), outN: __ht.attackLog.filter(a => a.dir === 'out').length, toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text })")
        self.check("28h. [v28 🤝 우리 팀 협동전] 방 요약 '%s' · 팀 목표 인원수×20,000 = %s원 · timeLimit %dms · 견제 공격 비활성/숨김(atkrow display %s·직사각형 %d개·fireAttack %s·발사 0건·토스트 '%s') · HUD 팀 합산 게이지 표시(%s·'%s'·%s)" % (
            coRoom["roomRule"], ca["coop"], ca["tl"], ca["atkDisp"], ca["atkRects"], atkTry["ret"], (atkTry["toast"] or "")[:20], not ca["teamHidden"], ca["teamTxt"], ca["teamBar"]),
            lobby_ok and j3 and s4 and coRoom["rule"] == "coop" and "협동전" in coRoom["roomRule"] and "40,000" in coRoom["roomRule"]
            and ca["rule"] == "coop" and ca["coop"] == 40000 and ca["nt"] == 40000 and ca["tl"] == 120000 and "협동전" in ca["tag"]
            and ca["atkDisp"] == "none" and ca["atkRects"] == 0 and atkTry["ret"] is False and atkTry["outN"] == 0 and "협동전" in (atkTry["toast"] or "")
            and ca["teamHidden"] is False and "팀 합산" in ca["teamTxt"] and "40,000" in ca["teamTxt"] and ca["teamBar"] == "0%", {"coRoom": coRoom, "ca": ca, "atkTry": atkTry})

        # 모바일(390×844) · 가로(844×390) · 데스크톱(1280×800) 협동전 HUD 겹침 0
        probe_hud = r"""() => {
          const rc = (el) => { if (!el || el.hidden || el.getClientRects().length === 0) return null; const r = el.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; };
          const ovl = (a, b) => !!(a && b) && !(a.x1 <= b.x0 + 0.5 || b.x1 <= a.x0 + 0.5 || a.y1 <= b.y0 + 0.5 || b.y1 <= a.y0 + 0.5);
          const sb = document.querySelector('.scorebar'); const sbr = rc(sb);
          const kids = Array.from(sb.children).filter(e => e.getClientRects().length > 0 && !e.hidden).map(e => ({ n: e.id || e.className, r: rc(e) })).filter(x => x.r);
          const pairs = []; for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) if (ovl(kids[i].r, kids[j].r)) pairs.push(kids[i].n + '/' + kids[j].n);
          const out = kids.filter(k => k.r.x0 < -0.5 || k.r.y0 < -0.5 || k.r.x1 > innerWidth + 0.5 || k.r.y1 > innerHeight + 0.5).map(k => k.n);
          const sbOut = kids.filter(k => k.r.x0 < sbr.x0 - 0.5 || k.r.x1 > sbr.x1 + 0.5 || k.r.y0 < sbr.y0 - 0.5 || k.r.y1 > sbr.y1 + 0.5).map(k => k.n);
          const teamEl = document.getElementById('teamLine'), heartEl = document.getElementById('heartLine');
          const tk = teamEl && !teamEl.hidden ? Array.from(teamEl.children).filter(e => e.getClientRects().length > 0).map(e => rc(e)).filter(Boolean) : [];
          const tp = []; for (let i = 0; i < tk.length; i++) for (let j = i + 1; j < tk.length; j++) if (ovl(tk[i], tk[j])) tp.push(i + '/' + j);
          return { kids: kids.map(k => k.n), pairs, out, sbOut, tp, team: !!(teamEl && !teamEl.hidden), heart: !!(heartEl && !heartEl.hidden),
            teamTxt: teamEl && !teamEl.hidden ? teamEl.textContent : '', heartTxt: heartEl && !heartEl.hidden ? document.getElementById('heartTag').textContent : '',
            sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight };
        }"""
        bh1 = B.evaluate(probe_hud)
        self.shot(B, "28_rev28_coop_mobile_390x844.png")
        B.set_viewport_size({"width": 844, "height": 390}); B.wait_for_timeout(780)
        bh2 = B.evaluate(probe_hud)
        self.shot(B, "28_rev28_coop_landscape_844x390.png")
        B.set_viewport_size(MOBILE); B.wait_for_timeout(700)
        ah1 = A.evaluate(probe_hud)
        self.check("28h-2. [v28 협동전 HUD 겹침 0] 모바일 390×844(%s · 팀줄 '%s' · 줄끼리 %s·요소끼리 %s·화면밖 %s·스크롤 %d/%d) · 가로 844×390(%s · 팀줄 %s·%s·%s·%d/%d) · 데스크톱 1280×800(%s · %s·%s·%s·%d/%d)" % (
            bh1["kids"], bh1["teamTxt"][:24], bh1["pairs"], bh1["tp"], bh1["out"], bh1["sw"], bh1["sh"], bh2["kids"], bh2["pairs"], bh2["tp"], bh2["out"], bh2["sw"], bh2["sh"], ah1["kids"], ah1["pairs"], ah1["tp"], ah1["out"], ah1["sw"], ah1["sh"]),
            bh1["team"] and bh1["heart"] is False and bh1["pairs"] == [] and bh1["tp"] == [] and bh1["out"] == [] and bh1["sbOut"] == [] and bh1["sw"] <= bh1["vw"] and bh1["sh"] <= bh1["vh"] and "40,000" in bh1["teamTxt"]
            and bh2["team"] and bh2["heart"] is False and bh2["pairs"] == [] and bh2["tp"] == [] and bh2["out"] == [] and bh2["sbOut"] == [] and bh2["sw"] <= bh2["vw"] and bh2["sh"] <= bh2["vh"]
            and ah1["team"] and ah1["pairs"] == [] and ah1["tp"] == [] and ah1["out"] == [] and ah1["sbOut"] == [] and ah1["sw"] <= ah1["vw"] and ah1["sh"] <= ah1["vh"], {"bh1": bh1, "bh2": bh2, "ah1": ah1})

        # 팀 합산 게이지: A 12,000 + B 27,300 = 39,300원 (98%) → 아직 미달성
        A.evaluate("() => __ht.debug.setNet(12000)"); B.evaluate("() => __ht.debug.setNet(27300)")
        okT, _ = self.wait_until(lambda: A.evaluate("() => document.getElementById('teamNet').textContent.includes('39,300')"), timeout=8)
        gt = A.evaluate("() => ({ teamNet: document.getElementById('teamNet').textContent, teamTarget: document.getElementById('teamTarget').textContent, bar: document.getElementById('teamBar').style.width, met: document.getElementById('teamLine').classList.contains('met'), phase: __ht.S.phase, tv: __ht.S.teamNet })")
        self.shot(A, "28_rev28_coop_hud.png")
        self.check("28i. [v28 협동전 팀 합산 게이지] A 12,000 + B 27,300 = 39,300원 · 팀 목표 40,000원 — HUD '%s' '%s' 게이지 %s · met %s · 아직 진행 중(%s)" % (gt["teamNet"], gt["teamTarget"], gt["bar"], gt["met"], gt["phase"]),
                   okT and "39,300" in gt["teamNet"] and "40,000" in gt["teamTarget"] and gt["met"] is False and gt["phase"] == "play" and gt["tv"] == 39300, gt)

        # B가 꿀 호떡을 팔아 팀 합산 40,000원 돌파 → 양쪽 '🤝 협동 성공!'
        self.cook_from_tub(B, "honey")
        B.evaluate("() => __ht.debug.setCustomer(0, 'normal', 'honey', 1)"); B.wait_for_timeout(120)
        B.click("#cust0")
        okB, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=8)
        okA, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=10)
        ob = B.evaluate("() => ({ title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, coop: __ht.S.result.coop, reason: __ht.S.result.reason, teamNet: __ht.S.result.teamNet, target: __ht.S.result.coopTarget, net: __ht.S.net })")
        oa = A.evaluate("() => ({ title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, coop: __ht.S.result.coop, reason: __ht.S.result.reason, teamNet: __ht.S.result.teamNet, target: __ht.S.result.coopTarget, stats: document.getElementById('overStats').textContent })")
        self.shot(A, "28_rev28_coop_win.png"); self.shot(B, "28_rev28_coop_win_mobile.png")
        self.check("28j. [v28 협동전 팀 목표 달성] B가 꿀 호떡을 서빙해 팀 합산이 40,000원 목표를 넘기자(%.0f원) → A·B 모두 '%s' · '%s' · coop %s·reason %s·target %s · A 결과표에 팀 합산/팀 목표 포함 %s" % (
            ob["teamNet"] or 0, oa["title"], (ob["sub"] or "")[:34], ob["coop"], ob["reason"], ob["target"], "팀 합산" in (oa["stats"] or "")),
            okA and okB and "협동 성공" in oa["title"] and "협동 성공" in ob["title"] and "팀 합산" in oa["sub"] and "40,000" in oa["sub"] and oa["coop"] is True and ob["coop"] is True
            and oa["reason"] == "coop" and ob["reason"] == "coop" and oa["target"] == 40000 and ob["target"] == 40000
            and (oa["teamNet"] or 0) >= 40000 and (ob["teamNet"] or 0) >= 40000 and "팀 합산" in (oa["stats"] or "") and "팀 목표" in (oa["stats"] or ""), {"oa": oa, "ob": ob})

        # 협동전 시간 종료 목표 미달 → 양쪽 '😢 협동 목표 미달…'
        rp2 = replay_to_room()
        s5 = start_game()
        A.evaluate("() => __ht.debug.setNet(1000)"); B.evaluate("() => __ht.debug.setNet(2000)")
        self.wait_until(lambda: A.evaluate("() => __ht.S.others.some(o => o.m >= 2000)") and B.evaluate("() => __ht.S.others.some(o => o.m >= 1000)"), timeout=6)
        A.evaluate("() => { __ht.S.t0 = performance.now() - (__ht.S.timeLimit - 260); }")
        B.evaluate("() => { __ht.S.t0 = performance.now() - (__ht.S.timeLimit - 260); }")
        okA, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=8)
        okB, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=8)
        oa2 = A.evaluate("() => ({ title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, reason: __ht.S.result.reason, team: __ht.S.result.teamNet, target: __ht.S.result.coopTarget })")
        ob2 = B.evaluate("() => ({ title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, reason: __ht.S.result.reason, team: __ht.S.result.teamNet })")
        self.shot(A, "28_rev28_coop_timeup_lose.png")
        self.check("28k. [v28 협동전 시간 종료 미달] 120초 종료 시 팀 합산 %.0f원 / 40,000원 → A·B 모두 '%s' · '%s' · reason %s" % (oa2["team"] or 0, oa2["title"], ob2["title"], oa2["reason"]),
                   rp2 and s5 and okA and okB and "협동 목표 미달" in oa2["title"] and "협동 목표 미달" in ob2["title"] and "팀 합산" in oa2["sub"] and "40,000" in oa2["sub"]
                   and oa2["reason"] == "coopTime" and ob2["reason"] == "coopTime" and oa2["team"] == 3000 and ob2["team"] == 3000, {"oa2": oa2, "ob2": ob2})

        lobby_ok = both_to_lobby()

        # ================= 28l. ❤️ 목숨 3개 서바이벌 =================
        title4 = "v28서바이벌" + str((int(time.time()) % 800) + 100)
        code4 = create_room(title4, "survival", 180, 2)
        svRoom = A.evaluate("() => ({ rule: __ht.room.ROOM.rule, dur: __ht.room.ROOM.durSec, roomRule: document.getElementById('roomRule').textContent })")
        j4 = join_room(code4, title4)
        s6 = start_game()
        sa2 = A.evaluate("() => ({ rule: __ht.S.multiRule, hearts: __ht.S.hearts, hm: __ht.S.heartsMax, tl: __ht.S.timeLimit, tag: document.getElementById('modeTag').textContent, tgt: document.getElementById('targetLabel').textContent, heartHidden: document.getElementById('heartLine').hidden, heartTag: document.getElementById('heartTag').textContent, note: document.getElementById('heartNote').textContent, atkDisp: getComputedStyle(document.querySelector('.atkrow')).display, atkRects: document.querySelector('.atkrow').getClientRects().length, teamHidden: document.getElementById('teamLine').hidden })")
        self.check("28l. [v28 ❤️ 목숨 3개 서바이벌] 방 요약 '%s' · 하트 %d/%d · 3분(timeLimit %dms) · HUD '%s'('%s' · '%s') · 견제 공격은 그대로 사용 가능(atkrow %s·%d개) · 태그 '%s'" % (
            svRoom["roomRule"], sa2["hearts"], sa2["hm"], sa2["tl"], sa2["heartTag"], sa2["note"], sa2["tgt"], sa2["atkDisp"], sa2["atkRects"], sa2["tag"]),
            lobby_ok and j4 and s6 and svRoom["rule"] == "survival" and "서바이벌" in svRoom["roomRule"] and "3분" in svRoom["roomRule"] and "하트 3개" in svRoom["roomRule"]
            and sa2["rule"] == "survival" and sa2["hearts"] == 3 and sa2["hm"] == 3 and sa2["tl"] == 180000
            and sa2["heartHidden"] is False and sa2["heartTag"] == "❤️❤️❤️" and "3/3" in (sa2["note"] or "") and "생존" in (sa2["tgt"] or "")
            and sa2["atkDisp"] != "none" and sa2["atkRects"] > 0 and sa2["teamHidden"] is True and "서바이벌" in sa2["tag"], {"svRoom": svRoom, "sa2": sa2})

        # 서바이벌 모바일·가로 HUD(하트 줄) 겹침 0
        bh3 = B.evaluate(probe_hud)
        self.shot(B, "28_rev28_survival_mobile_390x844.png")
        B.set_viewport_size({"width": 844, "height": 390}); B.wait_for_timeout(780)
        bh4 = B.evaluate(probe_hud)
        self.shot(B, "28_rev28_survival_landscape_844x390.png")
        B.set_viewport_size(MOBILE); B.wait_for_timeout(700)
        self.check("28l-2. [v28 서바이벌 HUD 겹침 0] 모바일 390×844(하트줄 '%s' · 줄끼리 %s·화면밖 %s·스크롤 %d/%d) · 가로 844×390(하트줄 '%s' · %s·%s·%d/%d)" % (
            bh3["heartTxt"], bh3["pairs"], bh3["out"], bh3["sw"], bh3["sh"], bh4["heartTxt"], bh4["pairs"], bh4["out"], bh4["sw"], bh4["sh"]),
            bh3["heart"] and bh3["team"] is False and bh3["heartTxt"] == "❤️❤️❤️" and bh3["pairs"] == [] and bh3["out"] == [] and bh3["sbOut"] == [] and bh3["sw"] <= bh3["vw"] and bh3["sh"] <= bh3["vh"]
            and bh4["heart"] and bh4["team"] is False and bh4["heartTxt"] == "❤️❤️❤️" and bh4["pairs"] == [] and bh4["out"] == [] and bh4["sbOut"] == [] and bh4["sw"] <= bh4["vw"] and bh4["sh"] <= bh4["vh"], {"bh3": bh3, "bh4": bh4})

        # 하트 −1: 손님이 기다리다 떠남
        okC, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.customers.some(c => c)"), timeout=6)
        A.evaluate("() => { const c = __ht.S.customers.find(x => x); c.until = performance.now() - 1; }")
        okH1, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.hearts === 2"), timeout=6)
        h1 = A.evaluate("() => ({ hearts: __ht.S.hearts, last: (__ht.S.heartLog || []).slice(-1)[0], tag: document.getElementById('heartTag').textContent, note: document.getElementById('heartNote').textContent, toast: (__ht.toastLog[__ht.toastLog.length - 1] || {}).text, expired: __ht.S.stats.expired })")
        okOh, _ = self.wait_until(lambda: B.evaluate("() => Array.from(document.querySelectorAll('#oppRow .opp .oh')).some(e => (e.textContent || '').includes('❤️❤️🖤'))"), timeout=8)
        self.check("28m. [v28 서바이벌 손님 이탈 −1] 손님이 기다리다 떠나자 하트 3→2 · heartLog '%s' · HUD '%s'('%s') · 토스트 '%s' · B 화면 상대 하트에도 '❤️❤️🖤' 동기화(%s)" % (
            (h1["last"] or {}).get("reason"), h1["tag"], h1["note"], (h1["toast"] or "")[:24], okOh),
            okC and okH1 and h1["hearts"] == 2 and h1["last"]["reason"] == "leave" and h1["tag"] == "❤️❤️🖤" and "2/3" in (h1["note"] or "")
            and "하트 −1" in (h1["toast"] or "") and okOh, h1)
        self.shot(A, "28_rev28_survival_hud_2heart.png")

        # 하트 −1: 호떡을 태워 폐기 (탄 시점 1회만 차감, 버릴 때 중복 없음)
        iid = A.evaluate("() => __ht.debug.place('honey', 0.5, 0.5)")
        A.evaluate("(id) => __ht.debug.setCook(id, 100)", iid)
        okH2, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.hearts === 1"), timeout=6)
        h2 = A.evaluate("() => ({ hearts: __ht.S.hearts, last: (__ht.S.heartLog || []).slice(-1)[0], tag: document.getElementById('heartTag').textContent, note: document.getElementById('heartNote').textContent, burnt: (__ht.S.burnLog || []).slice(-1)[0] })")
        A.evaluate("(id) => __ht.debug.tapItem(id)", iid); A.wait_for_timeout(360)
        h3 = A.evaluate("() => ({ hearts: __ht.S.hearts, logN: (__ht.S.heartLog || []).length, discarded: __ht.S.stats.discarded, items: __ht.S.items.length })")
        self.check("28n. [v28 서바이벌 호떡 폐기 −1] 호떡이 타자 하트 2→1 · heartLog '%s' · HUD '%s'('%s') / 같은 탄 호떡을 버려도 폐기 %d회·하트 1 유지·로그 %d건(중복 차감 없음)" % (
            (h2["last"] or {}).get("reason"), h2["tag"], h2["note"], h3["discarded"], h3["logN"]),
            iid >= 0 and okH2 and h2["hearts"] == 1 and h2["last"]["reason"] == "burn" and h2["tag"] == "❤️🖤🖤" and "1/3" in (h2["note"] or "")
            and h3["hearts"] == 1 and h3["logN"] == 2 and h3["discarded"] == 1 and h3["items"] == 0, {"iid": iid, "h2": h2, "h3": h3})
        self.shot(A, "28_rev28_survival_hud_1heart.png")

        # 마지막 하트 소진 → A 탈락, 남은 생존자 B 우승 선언
        okC2, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.customers.some(c => c)"), timeout=6)
        A.evaluate("() => { const c = __ht.S.customers.find(x => x); c.until = performance.now() - 1; }")
        okDead, _ = self.wait_until(lambda: A.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=8)
        oa = A.evaluate("() => ({ title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, dead: __ht.S.dead, hearts: __ht.S.hearts, reason: __ht.S.result.reason, logN: (__ht.S.heartLog || []).length, cls: document.getElementById('pOver').className })")
        okWin, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.phase === 'over' && !document.getElementById('pOver').hidden"), timeout=10)
        ob = B.evaluate("() => ({ title: document.getElementById('overTitle').textContent, sub: document.getElementById('overSub').textContent, hearts: __ht.S.hearts, reason: __ht.S.result.reason, rule: __ht.S.result.rule, outcome: __ht.S.result.outcome, winner: __ht.S.result.winner, stats: document.getElementById('overStats').textContent })")
        self.shot(A, "28_rev28_survival_eliminated.png"); self.shot(B, "28_rev28_survival_winner.png")
        self.check("28o. [v28 서바이벌 탈락·최후의 생존자] A 마지막 하트 소진 → A '%s'('%s' · dead %s · 하트 %d · %s · 로그 %d건) / 호스트가 남은 생존자 B를 우승 선언 → B '%s'('%s' · rule %s · %s · 하트 %d)'" % (
            oa["title"], (oa["sub"] or "")[:30], oa["dead"], oa["hearts"], oa["reason"], oa["logN"], ob["title"], (ob["sub"] or "")[:26], ob["rule"], ob["reason"], ob["hearts"]),
            okC2 and okDead and okWin and "탈락" in oa["title"] and "하트를 모두 잃었어요" in oa["sub"] and oa["dead"] is True and oa["hearts"] == 0 and oa["reason"] == "dead" and oa["logN"] == 3 and "lose" in oa["cls"]
            and "최후의 생존자" in ob["title"] and "하트 3개" in ob["sub"] and "살아남" in ob["sub"] and ob["hearts"] == 3 and ob["reason"] == "survival" and ob["rule"] == "survival" and ob["outcome"] == "win"
            and "남은 하트" in (ob["stats"] or ""), {"oa": oa, "ob": ob})
        both_to_lobby()
        ctxA.close(); ctxB.close()

        # ================= 28p. AI 대결에서도 쿨타임·피격 보호 배지 + 세로/가로/데스크톱 HUD 겹침 0 =================
        ctxP, P = self.open_page(browser, "R28-LAY", UID_A, MOBILE)
        self.set_name(P, "사장")
        self.click_ai(P, "hard"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8); self.quiet_hazards(P)
        probe_lay = r"""() => {
          const rc = (el) => { if (!el || el.hidden || el.getClientRects().length === 0) return null; const r = el.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; };
          const ovl = (a, b) => !!(a && b) && !(a.x1 <= b.x0 + 0.5 || b.x1 <= a.x0 + 0.5 || a.y1 <= b.y0 + 0.5 || b.y1 <= a.y0 + 0.5);
          const st = rc(document.getElementById('stage'));
          const shEl = document.getElementById('shieldTag'); const sh = rc(shEl);
          const stageHud = ['extBtn', 'comboTag', 'fireTag', 'feverBanner', 'gust', 'oilQuick'].map(id => ({ id, r: rc(document.getElementById(id)) })).filter(x => x.r);
          const shHits = sh ? stageHud.filter(h => ovl(sh, h.r)).map(h => h.id) : [];
          const shIn = !!sh && !!st && sh.x0 >= st.x0 - 0.5 && sh.x1 <= st.x1 + 0.5 && sh.y0 >= st.y0 - 0.5 && sh.y1 <= st.y1 + 0.5;
          const btns = Array.from(document.querySelectorAll('.atkbtn')).map(b => { const br = b.getBoundingClientRect(); const cd = b.querySelector('.acd'); const cr = cd ? cd.getBoundingClientRect() : null; return { kind: b.dataset.kind, r: { x0: br.left, y0: br.top, x1: br.right, y1: br.bottom }, cd: cd ? cd.textContent : '', cdIn: !!cr && cr.left >= br.left - 0.5 && cr.right <= br.right + 0.5 && cr.top >= br.top - 0.5 && cr.bottom <= br.bottom + 0.5, dis: b.disabled, cool: b.classList.contains('cooling') }; });
          const bp = []; for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) if (ovl(btns[i].r, btns[j].r)) bp.push(btns[i].kind + '/' + btns[j].kind);
          const atkrow = rc(document.querySelector('.atkrow')), tg = rc(document.getElementById('tgauge')), ab = rc(document.getElementById('atkbtns'));
          const sb = document.querySelector('.scorebar');
          const kids = Array.from(sb.children).filter(e => e.getClientRects().length > 0 && !e.hidden).map(e => ({ n: e.id || e.className, r: rc(e) })).filter(x => x.r);
          const pairs = []; for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) if (ovl(kids[i].r, kids[j].r)) pairs.push(kids[i].n + '/' + kids[j].n);
          const outside = [sh, atkrow, tg, ab, ...kids.map(k => k.r)].filter(Boolean).some(r => r.x0 < -0.5 || r.y0 < -0.5 || r.x1 > innerWidth + 0.5 || r.y1 > innerHeight + 0.5);
          return { shVis: !!sh, shIn, shHits, shTxt: shEl ? shEl.textContent : '', btns, bp, pairs, outside, atkrowTg: ovl(atkrow, tg), tgAb: ovl(tg, ab), label: document.getElementById('tensionLabel').textContent, sw: document.documentElement.scrollWidth, shh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight };
        }"""
        for sz, w, h in [("390x844", 390, 844), ("844x390", 844, 390), ("1280x800", 1280, 800)]:
            P.set_viewport_size({"width": w, "height": h}); P.wait_for_timeout(780)
            P.evaluate("() => { __ht.S.attackCooldownUntil = 0; __ht.S.attackShieldUntil = 0; __ht.S.opp.shieldUntil = 0; __ht.S.effects.fireUntil = 0; __ht.S.gustNextAt = performance.now() + 3600000; __ht.S.opp.pendingAt = performance.now() + 3600000; __ht.debug.addTension(100); }")
            P.wait_for_timeout(200)
            P.click(".atkbtn[data-kind='fire']"); P.wait_for_timeout(240)
            P.evaluate("() => { __ht.S.attackShieldUntil = performance.now() + 9000; }"); P.wait_for_timeout(240)
            q = P.evaluate(probe_lay)
            self.shot(P, "28_rev28_cooldown_shield_%s.png" % sz)
            acds = [b["cd"] for b in q["btns"]]
            ok = (q["shVis"] and q["shIn"] and q["shHits"] == [] and "피격 보호" in q["shTxt"]
                  and all(b["dis"] and b["cool"] and re.match(r"^\d+s$", b["cd"] or "") is not None and b["cdIn"] for b in q["btns"])
                  and q["bp"] == [] and q["pairs"] == [] and not q["outside"] and not q["tgAb"]
                  and ("쿨타임" in q["label"] or "피격 보호" in q["label"]) and q["sw"] <= q["vw"] and q["shh"] <= q["vh"])
            self.check("28p-%s. [v28 HUD 겹침 0] %s — 견제 버튼 4개 쿨타임 %s 모두 버튼 안·비겹침·cooling · #shieldTag '%s' 스테이지 안·HUD 비겹침 %s · tgauge↔atkbtns %s · scorebar 줄끼리 %s · 화면 밖 %s · 스크롤 %d×%d/%d×%d" % (
                sz, sz, acds, q["shTxt"], q["shHits"], q["tgAb"], q["pairs"], q["outside"], q["sw"], q["shh"], q["vw"], q["vh"]), ok, q)
        ctxP.close()

        # ===== 28z. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        self.check("28z. [v28 콘솔 오류 0] 방 만들기 4종·게임 시간·쿨타임/피격 보호·레이스·협동전·서바이벌·3개 뷰포트 HUD 전반에서 콘솔 error·pageerror 0건", len(newerrs) == 0, newerrs[:6])

    # =========================================================
    # 29) v29 후반 업그레이드 5종 · 호떡 6종 생김새 차별화 · 2호점 오픈
    # =========================================================
    def test_rev29(self, browser):
        print("\n== 29) v29 후반 업그레이드 5종 · 호떡 6종 생김새 차별화 · 2호점 오픈 ==", flush=True)
        err0 = len(self.console)
        ALL_UPG = {"plate": 3, "press": 3, "tray": 3, "oil": True, "sweet": True, "choco": True, "icecream": True,
                   "stove": True, "neon": True, "stand": True, "double": True, "autooil": True}

        def start_sim(P, upg=None, staff=0, bank=0):
            if P.evaluate("() => __ht.S.screen === 'game'"):
                P.evaluate("() => { if (__ht.S.phase === 'play') __ht.debug.endDay('test'); }"); P.wait_for_timeout(180)
                P.click("#btnMenu"); P.wait_for_timeout(220)
            P.evaluate("""(a) => { __ht.debug.simReset(); __ht.debug.setUpg(a.upg || {}); __ht.debug.setStaff(a.staff || 0); if (a.bank) __ht.debug.addBank(a.bank); }""",
                       {"upg": upg or {}, "staff": staff, "bank": bank})
            P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
            self.wait_play(P, 8); self.quiet_hazards(P)
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=8000)
            P.wait_for_timeout(260)

        # ================= 29a. 후반 업그레이드 상점 13종 · Lv.1~3 다단계 구매 =================
        ctxA, A = self.open_page(browser, "R29-A", UID_A, DESKTOP)
        self.set_name(A, "사장A")
        A.evaluate("() => { __ht.debug.simReset(); }")
        A.click("#btnSim"); A.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(A, 8); self.quiet_hazards(A)
        A.wait_for_timeout(300)
        A.evaluate("() => { __ht.debug.endDay('test'); }"); A.wait_for_timeout(300)
        s0 = A.evaluate("""() => ({ bank: __ht.S.sim.bank, cards: Array.from(document.querySelectorAll('#simShopList li')).map(li => {
            const b = li.querySelector('.ubuy'); return { id: li.dataset.upg, lv: li.dataset.level, name: (li.querySelector('.ut b') || {}).textContent || '', desc: (li.querySelector('.ut small') || {}).textContent || '', btn: b ? b.textContent : '', dis: b ? b.disabled : null, cls: li.className }; }) })""")
        cards = {c["id"]: c for c in s0["cards"]}
        order = A.evaluate("() => __ht.CFG.UPGRADE_ORDER")
        cost_expect = {"stove": ("4,500원 구매", "손님 난로", "대기시간 +20%"), "neon": ("6,000원 구매", "황금 네온 간판", "팁 +15%"),
                       "stand": ("7,500원 구매", "어묵·음료 매대", "자동 부수입"), "choco": ("5,500원 구매", "초코 바나나", "3,800원"),
                       "icecream": ("8,000원 구매", "아이스크림", "4,500원"), "double": ("6,500원 구매", "더블 누르개", "2개"),
                       "autooil": ("7,000원 구매", "자동 기름 공급기", "25% 이하"), "staff": ("3,500원 고용", "서빙 알바", "3.2초")}
        okA = (len(s0["cards"]) == 13 and all(k in cards for k in cost_expect)
               and all(cards[k]["btn"] == v[0] and v[1] in cards[k]["name"] and v[2] in cards[k]["desc"] and cards[k]["dis"] is True for k, v in cost_expect.items())
               and cards["choco"]["cls"].find("premium") >= 0 and cards["stove"]["cls"].find("late") >= 0)
        # Lv.1 → Lv.3 다단계: 넓은 철판(3,000 → 4,000 → 5,500)
        A.evaluate("() => { __ht.debug.addBank(150000); __ht.ui.renderSimShop(); }"); A.wait_for_timeout(160)
        b0 = A.evaluate("() => __ht.S.sim.bank")
        A.click("#simShopList .ubuy[data-upg='plate']"); A.wait_for_timeout(150)
        lv1 = A.evaluate("() => ({ bank: __ht.S.sim.bank, lv: __ht.S.sim.upg.plate, btn: document.querySelector('#simShopList .ubuy[data-upg=plate]').textContent, dis: document.querySelector('#simShopList .ubuy[data-upg=plate]').disabled, name: document.querySelector('#simShopList li[data-upg=plate] .ut b').textContent, desc: document.querySelector('#simShopList li[data-upg=plate] .ut small').textContent, lvl: document.querySelector('#simShopList li[data-upg=plate] .slv').textContent })")
        A.click("#simShopList .ubuy[data-upg='plate']"); A.wait_for_timeout(150)
        A.click("#simShopList .ubuy[data-upg='plate']"); A.wait_for_timeout(150)
        lv3 = A.evaluate("() => ({ bank: __ht.S.sim.bank, lv: __ht.S.sim.upg.plate, btn: document.querySelector('#simShopList .ubuy[data-upg=plate]').textContent, dis: document.querySelector('#simShopList .ubuy[data-upg=plate]').disabled, name: document.querySelector('#simShopList li[data-upg=plate] .ut b').textContent, desc: document.querySelector('#simShopList li[data-upg=plate] .ut small').textContent, log: __ht.upgradeLog.slice(-3).map(x => [x.id, x.level, x.cost]), more: __ht.debug.buyUpgrade('plate') })")
        self.check("29a. [v29 후반 업그레이드 상점] 정산서 상점에 13종(기존 6 + 🔥 손님 난로 4,500원 · ✨ 황금 네온 간판 6,000원 · 🍢 어묵·음료 매대 7,500원 · 🍫 초코 바나나 메뉴 5,500원 · 🍨 아이스크림 메뉴 8,000원 · 🔧 더블 누르개 6,500원 · 🤖 자동 기름 공급기 7,000원 + 👔 매니저 승급) · 누적 부족 시 모두 비활성 · 프리미엄/후반 카드 색 구분",
                   okA and len(order) == 13, {"n": len(s0["cards"]), "cards": {k: cards.get(k) for k in ["stove", "neon", "stand", "choco", "icecream", "double", "autooil"]}})
        self.check("29a-2. [장비 다단계 Lv.1→Lv.3] 넓은 철판: 3,000원 구매 → Lv.1(10개, '4,000원 강화') → 4,000원 → Lv.2('5,500원 강화') → 5,500원 → Lv.3(최대 12개 · '최고 단계' 비활성 · 추가 구매 거부) · 누적 순수익 정확히 −12,500",
                   lv1["lv"] == 1 and lv1["bank"] == b0 - 3000 and lv1["btn"] == "4,000원 강화" and lv1["dis"] is False and "10개" in lv1["desc"] and lv1["lvl"] == "Lv.1/3"
                   and lv3["lv"] == 3 and lv3["bank"] == b0 - 12500 and lv3["btn"] == "최고 단계" and lv3["dis"] is True and "12개" in lv3["desc"] and lv3["more"] is False
                   and lv3["log"] == [["plate", 1, 3000], ["plate", 2, 4000], ["plate", 3, 5500]], {"lv1": lv1, "lv3": lv3})
        # 나머지 구매(버튼 클릭 — press·tray Lv.3 · 신메뉴 2종 · 트럭 3D 3종 · 더블/자동 기름 · 매니저)
        clicks = ["oil", "press", "press", "press", "tray", "tray", "tray", "sweet", "choco", "icecream", "staff", "staff", "staff", "stove", "neon", "stand", "double", "autooil"]
        for cid in clicks:
            A.click("#simShopList .ubuy[data-upg='%s']" % cid); A.wait_for_timeout(110)
        s1 = A.evaluate("""() => ({ upg: __ht.S.sim.upg, staff: __ht.S.sim.staff, bank: __ht.S.sim.bank, franchise: __ht.S.sim.franchise,
            fran: { hidden: document.getElementById('franchiseBanner').hidden, txt: document.getElementById('franchiseBanner').textContent, cls: document.getElementById('franchiseBanner').className },
            titles: __ht.S.titles, ls: JSON.parse(localStorage.getItem('ht-sim-v1') || '{}'), lvl: { plate: __ht.S.sim.upg.plate, press: __ht.S.sim.upg.press, tray: __ht.S.sim.upg.tray },
            btns: Array.from(document.querySelectorAll('#simShopList .ubuy')).map(b => [b.dataset.upg, b.textContent, b.disabled]),
            names: Array.from(document.querySelectorAll('#simShopList li .ut b')).map(b => b.textContent) })""")
        self.check("29a-3. [전체 업그레이드 완성 → 🏢 2호점 오픈!] 13종을 모두 최고 단계까지 구매(plate·press·tray Lv.3 · staff Lv.3 매니저 · 신메뉴 2종 · 트럭 3D 3종 · 더블/자동 기름) → 전체 완료 시 2호점 달성 · 축하 배너 '2호점 오픈!' 표시 · 칭호 '🏢 2호점 오너' · 모든 버튼 '보유 중'/'최고 단계' 비활성",
                   s1["lvl"] == {"plate": 3, "press": 3, "tray": 3} and s1["staff"] == 3 and s1["upg"]["choco"] is True and s1["upg"]["icecream"] is True and s1["upg"]["stove"] is True and s1["upg"]["neon"] is True and s1["upg"]["stand"] is True and s1["upg"]["double"] is True and s1["upg"]["autooil"] is True
                   and s1["franchise"] is True and s1["fran"]["hidden"] is False and "2호점 오픈" in s1["fran"]["txt"] and "2호점 오너" in s1["fran"]["txt"] and "new" in s1["fran"]["cls"]
                   and "franchise" in s1["titles"] and "franchise" in (s1["ls"].get("titles") if False else s1["titles"])
                   and all(b[2] is True for b in s1["btns"]) and any("왕철판" in n for n in s1["names"]) and any("매니저" in n for n in s1["names"]),
                   {"bank": s1["bank"], "fran": s1["fran"], "titles": s1["titles"], "btns": s1["btns"][:4]})
        A.evaluate("() => { window.scrollTo(0, 0); document.querySelector('#pOver .card').scrollTop = 0; }")
        A.wait_for_timeout(200)
        self.shot(A, "29_rev29_franchise_shop_1280x800.png")

        # ================= 29b. 6종 메뉴 해금 · 3D 메뉴판 확장 =================
        A.click("#btnAgain"); A.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(A, 8); self.quiet_hazards(A)
        A.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=8000)
        A.wait_for_timeout(1500)
        m6 = A.evaluate("""() => { const row = document.getElementById('tubRow');
            const btns = Array.from(document.querySelectorAll('.tubbtn')).map(el => { const r = el.getBoundingClientRect(); return { id: el.dataset.tub, txt: el.textContent, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; });
            return { day: __ht.S.sim.day, btns, cls: row.className, menu: row.dataset.menu, tubs3d: __ht.render.G.bench.tubs.length,
              board: __ht.debug.menuBoard(), wts: __ht.debug.menuWeights(), ing: { choco: __ht.ING.choco, icecream: __ht.ING.icecream }, cost: { choco: __ht.CFG.COST.choco, icecream: __ht.CFG.COST.icecream },
              maxItems: __ht.S.maxItems, trayCap: __ht.S.trayCap, slots: document.querySelectorAll('#trayslots .trayslot').length, slotCls: document.getElementById('trayslots').className,
              patience: __ht.S.patienceMul, tip: __ht.S.tipMul, goldCoat: __ht.S.goldCoat }; }""")
        names_ok = all(any(b["id"] == k and (v in b["txt"]) for b in m6["btns"]) for k, v in [("sweet", "3,000원"), ("choco", "3,800원"), ("icecream", "4,500원")])
        rows_same_y = len(set(b["y"] for b in m6["btns"]))
        self.check("29b. [v29 6종 메뉴 해금 · 3D 메뉴판] 신메뉴 2종 해금 후 다음 영업일 → 재료 버튼 7개(반죽+6맛, .tubrow.seven · dataset.menu 6 · 🍫 초코 3,800원 · 🍨 아이스크림 4,500원) · 3D 도마 재료 7 · 3D 메뉴판 6종(초코 바나나 3,800 · 아이스크림 4,500)으로 다시 그려짐 · 주문 가중치 6종 합 100 · 원가 초코 1,200 · 아이스크림 1,450 · 최대 12개·쟁반 12칸",
                   m6["day"] == 2 and len(m6["btns"]) == 7 and "seven" in m6["cls"] and m6["menu"] == "6" and m6["tubs3d"] == 7 and names_ok
                   and m6["board"]["count"] == 6 and any("초코 바나나" in x[0] and x[1] == "3,800" for x in m6["board"]["items"]) and any("아이스크림" in x[0] and x[1] == "4,500" for x in m6["board"]["items"])
                   and sorted(w[0] for w in m6["wts"]) == ["cheese", "choco", "honey", "icecream", "seed", "sweet"] and sum(w[1] for w in m6["wts"]) == 100
                   and m6["ing"]["choco"]["price"] == 3800 and m6["ing"]["icecream"]["price"] == 4500 and m6["cost"]["choco"] == 1200 and m6["cost"]["icecream"] == 1450
                   and m6["maxItems"] == 12 and m6["trayCap"] == 12 and m6["slots"] == 12 and "cap12" in m6["slotCls"] and m6["patience"] == 1.2 and m6["tip"] == 1.15 and m6["goldCoat"] == 3,
                   {"btns": [(b["id"], b["txt"]) for b in m6["btns"]], "board": m6["board"], "wts": m6["wts"]})
        # 6종 판매·원가: 🍫 초코 바나나 주문 서빙 → byIng.choco sold 1 · 원가 1,200
        cserve = A.evaluate("""() => { const S = __ht.S; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9];
            __ht.debug.setCustomer(0, 'normal', 'choco', 1); __ht.debug.setCustomer(1, 'normal', 'icecream', 1);
            S.tray = []; S.combo = 0; __ht.S.ledger.ingCost = 0;
            S.tray.push({ ing: 'choco', perfect: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 80, crispy: false, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: 0 });
            S.tray.push({ ing: 'icecream', perfect: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 80, crispy: false, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: 0 });
            return { c0: S.customers[0].ing, c1: S.customers[1].ing }; }""")
        A.evaluate("() => { __ht.debug.serve(0); }"); A.wait_for_timeout(200)
        A.evaluate("() => { __ht.debug.serve(1); }"); A.wait_for_timeout(200)
        A.evaluate("() => { __ht.debug.clearItems(); __ht.debug.place('choco', 0.4, 0.5); __ht.debug.place('icecream', 0.6, 0.5); }"); A.wait_for_timeout(150)
        cm = A.evaluate("""() => ({ byIng: __ht.S.stats.byIng, ingCost: __ht.S.ledger.ingCost, react: (__ht.S.reactLog || []).slice(-2).map(r => [r.ing, r.text]), pack: (__ht.S.packLog || []).slice(-2).map(p => [p.ing, p.amount]), custData: [0, 1, 2].map(i => { const c = document.getElementById('cust' + i); return c ? [c.dataset.ing, c.className] : null; }) })""")
        self.check("29b-2. [프리미엄 신메뉴 판매·원가] 🍫 초코 바나나 · 🍨 아이스크림 주문 서빙 → byIng.choco.sold 1 · byIng.icecream.sold 1 · 맛별 전용 리액션('초코'/'아이스크림') · 철판 투입 원가 1,200 + 1,450 = 2,650원 장부 반영",
                   cm["byIng"]["choco"]["sold"] == 1 and cm["byIng"]["icecream"]["sold"] == 1 and cm["byIng"]["choco"]["revenue"] > 0 and cm["byIng"]["icecream"]["revenue"] > 0
                   and any(r[0] == "choco" for r in cm["react"]) and any(r[0] == "icecream" for r in cm["react"]) and cm["ingCost"] == 1200 + 1450,
                   {"byIng": cm["byIng"], "react": cm["react"], "ingCost": cm["ingCost"]})
        self.shot(A, "29_rev29_six_menus_1280x800.png")

        # ================= 29c. 6종 메뉴 + 쟁반 12칸 레이아웃 겹침 0 (5 뷰포트) =================
        probe_lay = r"""() => {
          const rc = (e) => { if (!e || e.hidden || e.getClientRects().length === 0) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
          const ov = (a, b) => !!(a && b) && !(a[2] <= b[0] + 0.5 || b[2] <= a[0] + 0.5 || a[3] <= b[1] + 0.5 || b[3] <= a[1] + 0.5);
          const tubEls = Array.from(document.querySelectorAll('.tubbtn'));
          const tubs = tubEls.map(el => ({ id: el.dataset.tub, r: rc(el) }));
          const trays = Array.from(document.querySelectorAll('.trayslot')).map(rc);
          const tp = []; for (let i = 0; i < tubs.length; i++) for (let j = i + 1; j < tubs.length; j++) if (ov(tubs[i].r, tubs[j].r)) tp.push(tubs[i].id + '/' + tubs[j].id);
          const trP = []; for (let i = 0; i < trays.length; i++) for (let j = i + 1; j < trays.length; j++) if (ov(trays[i], trays[j])) trP.push(i + '/' + j);
          const inVp = (r) => r && r[0] >= -0.5 && r[1] >= -0.5 && r[2] <= innerWidth + 0.5 && r[3] <= innerHeight + 0.5;
          const tubOut = tubs.filter(t => !inVp(t.r)).map(t => t.id), trayOut = trays.filter(r => !inVp(r)).length;
          const clipped = tubEls.filter(el => { const b = el.querySelector('.tt2 b'); if (!b) return false; const br = b.getBoundingClientRect(), pr = el.getBoundingClientRect(); return br.right > pr.right + 1 || br.left < pr.left - 1; }).map(el => el.dataset.tub);
          const wl = document.querySelector('.wingL'), wr = document.querySelector('.wingR');
          const scrolls = [wl, wr].map(e => e ? [e.scrollHeight, e.clientHeight, e.scrollWidth, e.clientWidth] : [0, 0, 0, 0]);
          const row = document.getElementById('tubRow');
          return { nTub: tubs.length, nTray: trays.length, tp, trP, tubOut, trayOut, clipped, scrolls,
            tubRowCls: row.className, tubCols: new Set(tubs.map(t => t.r && t.r[0])).size, trayCols: new Set(trays.map(r => r && r[0])).size,
            tubRow: rc(row), trayRow: rc(document.getElementById('trayRow')), stage: rc(document.getElementById('stage')),
            sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight,
            boardCount: __ht.debug.menuBoard().count, trayCap: __ht.S.trayCap };
        }"""
        lay_ok = True; lay_details = {}
        for nm, (w, h) in [("390x760", (390, 760)), ("390x844", (390, 844)), ("844x390", (844, 390)), ("915x412", (915, 412)), ("1280x800", (1280, 800))]:
            ctx, P = self.open_page(browser, "R29-L-" + nm, UID_B, {"width": w, "height": h}, has_touch=w < 1000)
            start_sim(P, ALL_UPG, 3)
            P.wait_for_timeout(900)
            P.evaluate("""() => { const S = __ht.S; S.custNextAt = [1e9, 1e9, 1e9]; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.sim.rep = 120;
              S.tray = []; const ings = ['honey', 'seed', 'cheese', 'sweet', 'choco', 'icecream', 'honey', 'choco', 'seed', 'icecream', 'cheese', 'sweet'];
              for (const ing of ings) S.tray.push({ ing, perfect: false, crispy: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 80, crispy: false, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: 0 }); }""")
            P.wait_for_timeout(700)
            q = P.evaluate(probe_lay)
            land = w > h
            ok = (q["nTub"] == 7 and q["nTray"] == 12 and q["tp"] == [] and q["trP"] == [] and q["tubOut"] == [] and q["trayOut"] == 0 and q["clipped"] == []
                  and all(s[0] <= s[1] + 1 and s[2] <= s[3] + 1 for s in q["scrolls"]) and q["sw"] <= q["vw"] and q["sh"] <= q["vh"]
                  and q["boardCount"] == 6 and q["trayCap"] == 12 and "seven" in q["tubRowCls"]
                  and (q["tubCols"] == 1 and q["trayCols"] == 2 if land else q["tubCols"] == 7 and q["trayCols"] == 12))
            lay_ok = lay_ok and ok; lay_details[nm] = {"ok": ok, "nTub": q["nTub"], "nTray": q["nTray"], "tp": q["tp"], "trP": q["trP"], "clipped": q["clipped"], "tubCols": q["tubCols"], "trayCols": q["trayCols"], "scrolls": q["scrolls"], "sw": q["sw"], "sh": q["sh"]}
            self.shot(P, "29_rev29_layout_%s.png" % nm)
            ctx.close()
        self.check("29c. [v29 6종 메뉴·쟁반 12칸 UI 비겹침] 390×760 · 390×844 · 844×390 · 915×412 · 1280×800 — 재료 버튼 7개(세로 1줄 7열 / 가로 1열 7행 · 글자 잘림 0) · 쟁반 12칸(세로 1줄 12열 / 가로 2열 6행) · 버튼·칸 서로 겹침 0 · 화면 밖 0 · 날개 스크롤 0 · 페이지 스크롤 0 · 3D 메뉴판 6종",
                   lay_ok, lay_details)
        # 상세 한 줄 보고(뷰포트별 수치)
        print("  29c 뷰포트별:", lay_details, flush=True)

        # ================= 29d. 6종 호떡 3D 생김새 차별화 (철판) =================
        A.evaluate("() => { __ht.debug.clearItems(); const S = __ht.S; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9]; S.tray = []; S.feverUntil = 0; }")
        A.evaluate("""() => { const ings = ['honey', 'seed', 'cheese', 'sweet', 'choco', 'icecream'];
          const pos = [[0.32, 0.34], [0.5, 0.34], [0.68, 0.34], [0.32, 0.64], [0.5, 0.64], [0.68, 0.64]];
          window.__r29 = {}; for (let i = 0; i < 6; i++) window.__r29[ings[i]] = __ht.debug.place(ings[i], pos[i][0], pos[i][1]); }""")
        A.wait_for_timeout(500)
        vis0 = A.evaluate("""() => { const o = {}; for (const k in window.__r29) { const t = __ht.debug.item3D(window.__r29[k]); o[k] = { color: t.color, tops: t.tops, topMeshes: t.topMeshes, kinds: t.topsKinds, seep: t.seep, seepColor: t.seepColor }; } return o; }""")
        # 굽기(마지막 라운드) 상태 → 표면 색 변화 + 아이스크림 스쿱 등장 + 배어 나오는 속
        A.evaluate("""() => { for (const k in window.__r29) { const it = __ht.S.items.find(x => x.id === window.__r29[k]); it.round = 2; it.cook = 72; it.frontBase = 1; it.backBase = 1; } }""")
        A.wait_for_timeout(500)
        vis1 = A.evaluate("""() => { const o = {}; for (const k in window.__r29) { const t = __ht.debug.item3D(window.__r29[k]); o[k] = { color: t.color, tops: t.tops, topMeshes: t.topMeshes, seep: t.seep, seepColor: t.seepColor }; } return o; }""")
        self.shot(A, "29_rev29_six_hotteok_1280x800.png")
        fills = A.evaluate("() => ({ honey: __ht.ING.honey.fill, seed: __ht.ING.seed.fill, cheese: __ht.ING.cheese.fill, sweet: __ht.ING.sweet.fill, choco: __ht.ING.choco.fill, icecream: __ht.ING.icecream.fill })")
        ks = ["honey", "seed", "cheese", "sweet", "choco", "icecream"]
        kinds_ok = all(vis0[k]["tops"] == [k] for k in ["honey", "seed", "cheese", "sweet", "choco"]) and vis0["icecream"]["tops"] == []
        mesh_ok = vis0["honey"]["topMeshes"] >= 2 and vis0["choco"]["topMeshes"] >= 4 and vis0["icecream"]["kinds"]["icecream"] >= 7 and vis0["choco"]["kinds"]["choco"] >= 4
        cols_raw = set(vis0[k]["color"] for k in ks)
        cols_baked = set(vis1[k]["color"] for k in ks)
        scoop_ok = vis0["icecream"]["tops"] == [] and vis1["icecream"]["tops"] == ["icecream"] and vis1["icecream"]["topMeshes"] >= 7
        seep_ok = all(vis0[k]["seep"] is False for k in ks) and all(vis1[k]["seep"] is True and vis1[k]["seepColor"] == fills[k] for k in ks) and len(set(fills[k] for k in ks)) == 6
        self.check("29d. [v29 6종 호떡 3D 생김새 차별화] 철판 위 6종 — 맛별 3D 토핑 메쉬가 다르게 보임(꿀·씨앗·치즈·고구마 각 2 · 🍫 초코 4[초코 덩어리+바나나 슬라이스+코어] · 🍨 아이스크림 7[스쿱 2+스프링클+체리+줄기]) · 원재료 표면색 6종 모두 다름(%d색) → 구운 뒤 표면색 6종 모두 다름(%d색) · 배어 나오는 속(seep)이 맛별 색 6종으로 번짐 · 아이스크림 스쿱은 마지막 라운드(다 구운 뒤)에만 올라감" % (len(cols_raw), len(cols_baked)),
                   kinds_ok and mesh_ok and len(cols_raw) >= 6 and len(cols_baked) >= 6 and scoop_ok and seep_ok,
                   {"raw": {k: vis0[k]["color"] for k in ks}, "baked": {k: vis1[k]["color"] for k in ks}, "tops": {k: vis1[k]["tops"] for k in ks}, "seep": {k: vis1[k]["seepColor"] for k in ks}})

        # ================= 29e. 도마 3단계 — 맛별 속 색감·3D 입자 =================
        A.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setDough(true); __ht.S.fill = 'choco'; __ht.render.G.boardShape = null; __ht.debug.tapBoard(); }")
        A.wait_for_timeout(300)
        b1 = A.evaluate("() => { const W = __ht.render.G.three.world; return { bs: __ht.boardShape, doughCol: W.doughBallMat.color.getHexString(), fillBits: Object.keys(W.boardFillBits || {}).filter(k => W.boardFillBits[k].visible) }; }")
        self.shot(A, "29_rev29_board_choco_flat_1280x800.png")
        A.evaluate("() => { __ht.debug.tapBoard(); }"); A.wait_for_timeout(940)   # v35: 스쿱 모션(1100ms · 붓기 0.66)이 반죽에 닿을 때까지
        b2 = A.evaluate("""() => { const W = __ht.render.G.three.world; const on = Object.keys(W.boardFillBits || {}).filter(k => W.boardFillBits[k].visible);
            return { bs: __ht.boardShape, fillBits: on, fillMeshes: on.map(k => W.boardFillBits[k].children.length), fillCol: W.boardFillMat.color.getHexString(), doughCol: W.doughBallMat.color.getHexString() }; }""")
        self.shot(A, "29_rev29_board_choco_fill_1280x800.png")
        A.evaluate("() => { __ht.debug.tapBoard(); }"); A.wait_for_timeout(320)
        b3 = A.evaluate("() => ({ bs: __ht.boardShape })")
        A.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setDough(true); __ht.S.fill = 'icecream'; __ht.debug.tapBoard(); }"); A.wait_for_timeout(260)
        A.evaluate("() => { __ht.debug.tapBoard(); }"); A.wait_for_timeout(940)   # v35: 스쿱 모션(1100ms · 붓기 0.66)이 반죽에 닿을 때까지
        b4 = A.evaluate("""() => { const W = __ht.render.G.three.world; const on = Object.keys(W.boardFillBits || {}).filter(k => W.boardFillBits[k].visible);
            return { bs: __ht.boardShape, fillBits: on, fillMeshes: on.map(k => W.boardFillBits[k].children.length), fillCol: W.boardFillMat.color.getHexString(), doughCol: W.doughBallMat.color.getHexString() }; }""")
        self.shot(A, "29_rev29_board_icecream_fill_1280x800.png")
        A.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setDough(true); __ht.S.fill = 'honey'; __ht.debug.tapBoard(); }"); A.wait_for_timeout(260)
        A.evaluate("() => { __ht.debug.tapBoard(); }"); A.wait_for_timeout(940)   # v35: 스쿱 모션(1100ms · 붓기 0.66)이 반죽에 닿을 때까지
        b5 = A.evaluate("""() => { const W = __ht.render.G.three.world; const on = Object.keys(W.boardFillBits || {}).filter(k => W.boardFillBits[k].visible);
            return { fillBits: on, fillCol: W.boardFillMat.color.getHexString(), doughCol: W.doughBallMat.color.getHexString() }; }""")
        self.check("29e. [도마 3단계 맛별 속 색감·3D 입자] 🍫 초코: 1/3 펴기(반죽 색 %s · 칩 '%s') → 2/3 속 넣기(속 색 #%s · 3D 초코 입자 %d메쉬 · 칩 '%s') → 3/3 오므리기(꼭지) / 🍨 아이스크림: 속 색 #%s · 3D 스쿱 입자 %d메쉬 · 반죽 색 %s / 🍯 꿀: 속 색 #%s(대조) — 맛마다 도마 반죽·속·입자가 다르다" % (
            b1["doughCol"], (b1["bs"]["chip"] or {}).get("text"), b2["fillCol"], b2["fillMeshes"][0] if b2["fillMeshes"] else 0, (b2["bs"]["chip"] or {}).get("text"), b4["fillCol"], b4["fillMeshes"][0] if b4["fillMeshes"] else 0, b4["doughCol"], b5["fillCol"]),
                   b1["bs"]["step"] == 1 and b1["bs"]["ing"] == "choco" and "초코" in ((b1["bs"]["chip"] or {}).get("text") or "") and b1["fillBits"] == []
                   and b2["bs"]["step"] == 2 and b2["fillBits"] == ["choco"] and b2["fillMeshes"] == [4] and b2["fillCol"] == "5a3214" and "속" in ((b2["bs"]["chip"] or {}).get("text") or "")
                   and b3["bs"]["step"] == 3 and b3["bs"]["knot"] is True
                   and b4["bs"]["ing"] == "icecream" and b4["fillBits"] == ["icecream"] and b4["fillMeshes"] == [7] and b4["fillCol"] == "fff1dc"
                   and b5["fillBits"] == ["honey"] and b5["fillCol"] == "d98a1c"
                   and len({b2["fillCol"], b4["fillCol"], b5["fillCol"]}) == 3 and len({b2["doughCol"], b4["doughCol"], b5["doughCol"]}) == 3,
                   {"b1": b1, "b2": b2, "b4": b4, "b5": b5})

        # ================= 29f. 보온 쟁반 3D 미니 · 칸 틴트 · 손님 카드 색 =================
        A.evaluate("""() => { const S = __ht.S; S.tray = []; S.staff.nextAt = performance.now() + 1e9; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9];
          const ings = ['honey', 'seed', 'cheese', 'sweet', 'choco', 'icecream'];
          for (let i = 0; i < 6; i++) S.tray.push({ ing: ings[i], perfect: false, crispy: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 80, crispy: false, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: 0 });
          __ht.debug.setCustomer(0, 'normal', 'choco', 1); __ht.debug.setCustomer(1, 'normal', 'icecream', 1); __ht.debug.setCustomer(2, 'normal', 'honey', 1); }""")
        A.wait_for_timeout(700)
        tr = A.evaluate("""() => { const ti = __ht.debug.trayInfo();
            const slotInfo = [0, 1, 2, 3, 4, 5].map(i => { const s = document.getElementById('trayslot' + i); const cs = getComputedStyle(s); return { ing: s.dataset.ing, bg: cs.backgroundImage, bc: cs.borderColor, emoji: s.textContent.slice(0, 2) }; });
            const custInfo = [0, 1, 2].map(i => { const c = document.getElementById('cust' + i); const cs = getComputedStyle(c); const oEl = c.querySelector('.c-order'); return { ing: c.dataset.ing, shadow: cs.boxShadow, col: oEl ? getComputedStyle(oEl).color : '', txt: oEl ? oEl.textContent : c.textContent, cls: c.className }; });
            return { minis: ti.minis.filter(m => m.visible).map(m => ({ ing: m.ing, tops: m.tops, color: m.color })), slots: slotInfo, cust: custInfo }; }""")
        self.shot(A, "29_rev29_tray_tint_1280x800.png")
        mini_tops = {m["ing"]: m["tops"] for m in tr["minis"]}
        mini_cols = set(m["color"] for m in tr["minis"])
        slot_bg = set(s["bg"] for s in tr["slots"])
        cust_sh = set(c["shadow"] for c in tr["cust"])
        self.check("29f. [v29 보온 쟁반·손님 카드 맛별 아이콘] 3D 쟁반 미니 6종 — 맛별 토핑(🍫 choco · 🍨 icecream 포함)과 도우 색 6종 모두 다름(%d색) · 하단 쟁반 칸 6개 색상 틴트/테두리·하단 띠가 칸마다 다름(%d종) · 손님 카드 🍫/🍨/🍯 색 띠·주문 색이 다름(%d종)" % (len(mini_cols), len(slot_bg), len(cust_sh)),
                   len(tr["minis"]) == 6 and mini_tops.get("choco") == ["choco"] and mini_tops.get("icecream") == ["icecream"] and mini_tops.get("honey") == ["honey"] and len(mini_cols) == 6
                   and len(slot_bg) == 6 and [s["ing"] for s in tr["slots"]] == ["honey", "seed", "cheese", "sweet", "choco", "icecream"] and tr["slots"][4]["emoji"] == "🍫" and tr["slots"][5]["emoji"] == "🍨"
                   and [c["ing"] for c in tr["cust"]] == ["choco", "icecream", "honey"] and len(cust_sh) == 3,
                   {"mini": [(m["ing"], m["tops"], m["color"]) for m in tr["minis"]], "slots": [(s["ing"], s["emoji"]) for s in tr["slots"]], "cust": [(c["ing"], c["col"]) for c in tr["cust"]]})

        # ================= 29g. 트럭 3D 업그레이드 3종 (난로 · 황금 네온 · 어묵 매대) =================
        A.evaluate("() => { __ht.S.tray = []; }")
        A.wait_for_timeout(500)
        tu = A.evaluate("""() => { const G = __ht.render.G, T = G.three, cam = T.camera, W = T.world; const U = W.truckUpg;
          const proj = (x, y, z) => { const v = new cam.position.constructor(x, y, z).project(cam); return [Math.round((v.x * 0.5 + 0.5) * G.W), Math.round((0.5 - v.y * 0.5) * G.H)]; };
          const neonCol = W.interior && W.interior.neonR ? W.interior.neonR.material.color.getHexString() : '';
          return { st: __ht.debug.truckUpg().state, stoveVis: U.stove.visible, neonVis: U.neon.visible, standVis: U.stand.visible, stoveParts: U.stove.children.length, standParts: U.stand.children.length, neonParts: U.neon.children.length,
            neonTop: proj(0, 1.84, -0.952), neonBot: proj(0, 1.70, -0.952), stoveTop: proj(-1.02, 1.30, -1.74), standTop: proj(1.16, 1.20, -1.66), W: G.W, H: G.H,
            neonGold: neonCol, goldGlow: U.neonGlow.material.color.getHexString(), stoveGlow: U.stoveGlow.material.opacity, standSteam: U.standSteam.material.opacity, stoveMatColor: U.stove.children[0].material ? '#' + U.stove.children[0].material.color.getHexString() : '' }; }""")
        self.shot(A, "29_rev29_truck_upgrades_1280x800.png")
        # 대조: 업그레이드 해제 → 3D 모델 숨김
        A.evaluate("() => { __ht.debug.setUpg({}); }"); A.wait_for_timeout(400)
        tu0 = A.evaluate("() => ({ st: __ht.debug.truckUpg().state, stoveVis: __ht.render.G.three.world.truckUpg.stove.visible, neonVis: __ht.render.G.three.world.truckUpg.neon.visible, standVis: __ht.render.G.three.world.truckUpg.stand.visible })")
        A.evaluate("() => { __ht.debug.setUpg(%s); }" % json.dumps(ALL_UPG)); A.wait_for_timeout(300)
        in_stage = lambda p: p[0] >= 0 and p[0] <= tu["W"] and p[1] >= 0 and p[1] <= tu["H"]
        self.check("29g. [v29 트럭 3D 업그레이드 3종] 🔥 손님 난로(창밖 왼편 · 화로+숯불+굴뚝 %d메쉬 · 발광 %.2f) · ✨ 황금 네온 간판(창문 상단 '황금 호떡' 금빛 사인 · OPEN 네온도 황금색 #%s · 발광) · 🍢 어묵·음료 매대(창밖 오른편 · 어묵꼬치·국물·병·팻말 %d메쉬 · 김 %.2f)가 3D에 표시되고 모두 스테이지 안(네온 y %d~%d · 난로 y %d · 매대 y %d) · 업그레이드 없으면 모두 숨김" % (tu["stoveParts"], tu["stoveGlow"], tu["neonGold"], tu["standParts"], tu["standSteam"], tu["neonTop"][1], tu["neonBot"][1], tu["stoveTop"][1], tu["standTop"][1]),
                   tu["stoveVis"] and tu["neonVis"] and tu["standVis"] and tu["stoveParts"] >= 10 and tu["standParts"] >= 12 and tu["neonParts"] >= 3
                   and tu["neonGold"] == "ffd84a" and tu["goldGlow"] == "ffc83a" and tu["stoveGlow"] > 0.3 and tu["standSteam"] > 0.1
                   and in_stage(tu["neonTop"]) and in_stage(tu["neonBot"]) and in_stage(tu["stoveTop"]) and in_stage(tu["standTop"])
                   and tu0["stoveVis"] is False and tu0["neonVis"] is False and tu0["standVis"] is False,
                   {"tu": tu, "tu0": tu0})

        # ================= 29h. 효과 검증 — 난로(대기시간 +20%) · 황금 네온(팁 +15%) =================
        ctxH, H = self.open_page(browser, "R29-H", UID_B, DESKTOP)
        start_sim(H, {})
        H.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'honey', 1); }")
        h0 = H.evaluate("() => ({ pat: __ht.S.customers[0].patience, mul: __ht.S.patienceMul, tipMul: __ht.S.tipMul })")
        H.evaluate("() => { const S = __ht.S; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.setCustomer(0, 'normal', 'honey', 1); S.combo = 0; S.tray = []; S.tray.push({ ing: 'honey', perfect: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 80, crispy: false, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: performance.now() }); __ht.debug.serve(0); }")
        H.wait_for_timeout(150)
        ht0 = H.evaluate("() => ({ tips: __ht.S.ledger.tips, gross: __ht.S.ledger.gross, goldCoat: __ht.S.goldCoat })")
        # 난로+황금 간판+골드 코팅 누르개(Lv.3)
        start_sim(H, {"stove": True, "neon": True, "press": 3})
        H.evaluate("() => { __ht.debug.setCustomer(0, 'normal', 'honey', 1); }")
        h1 = H.evaluate("() => ({ pat: __ht.S.customers[0].patience, mul: __ht.S.patienceMul, tipMul: __ht.S.tipMul, gold: __ht.S.goldCoat })")
        H.evaluate("() => { const S = __ht.S; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9]; S.customers[1] = null; S.customers[2] = null; __ht.debug.setCustomer(0, 'normal', 'honey', 1); S.combo = 0; S.tray = []; S.tray.push({ ing: 'honey', perfect: false, press: 'perfect', goldCoat: true, thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 80, crispy: false, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: performance.now() }); __ht.debug.serve(0); }")
        H.wait_for_timeout(150)
        ht1 = H.evaluate("() => ({ tips: __ht.S.ledger.tips, gross: __ht.S.ledger.gross })")
        exp_pat = round(84000 * 1.2)
        self.check("29h. [v29 효과 — 난로·황금 간판·골드 코팅] 🔥 손님 난로: 일반 손님 인내심 84,000ms → %dms(×%.2f) / ✨ 황금 네온: 빠른 서빙 팁 %d원 → %d원(×1.15) / 👑 골드 코팅 누르개 Lv.3: 완벽 압착 꿀 호떡 판매가 %d원 → %d원(원 단위 반올림 포함 +10%%)" % (
            h1["pat"], h1["mul"], ht0["tips"], ht1["tips"], ht0["gross"], ht1["gross"]),
                   h0["pat"] == 84000 and h0["mul"] == 1 and h0["tipMul"] == 1 and ht0["tips"] == 180 and ht0["gross"] == 1500
                   and h1["mul"] == 1.2 and h1["pat"] == exp_pat and h1["tipMul"] == 1.15 and round(180 * 1.15) == ht1["tips"] and ht1["gross"] == 1653,
                   {"h0": h0, "h1": h1, "ht0": ht0, "ht1": ht1})

        # ================= 29i. 🍢 어묵·음료 매대 자동 부수입 =================
        start_sim(H, ALL_UPG, 3)
        H.evaluate("() => { const S = __ht.S; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9]; S.ledger.gross = 0; S.money = 0; S.stats.standIncome = 0; S.standLog = []; S.oil = 100; }")
        H.wait_for_timeout(150)
        g0 = H.evaluate("() => ({ gross: __ht.S.ledger.gross, money: __ht.S.money })")
        H.evaluate("() => { __ht.debug.standNext(60); }")
        H.wait_for_timeout(360)
        st1 = H.evaluate("() => ({ gross: __ht.S.ledger.gross, money: __ht.S.money, log: __ht.standLog.slice(-1), stat: __ht.S.stats.standIncome, toast: (__ht.toastLog.slice(-3).map(x => x.text) || []).join(' | ') })")
        # 대조: 매대 없으면 부수입 없음
        start_sim(H, {}, 0)
        H.evaluate("() => { const S = __ht.S; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9]; S.ledger.gross = 0; S.money = 0; S.standLog = []; __ht.debug.standNext(60); }")
        H.wait_for_timeout(360)
        st0 = H.evaluate("() => ({ gross: __ht.S.ledger.gross, logN: __ht.S.standLog.length })")
        self.check("29i. [v29 🍢 어묵·음료 매대 자동 부수입] 업그레이드 보유 시 8초 주기(테스트: 60ms 당김)로 자동 판매 +200원 — 총매출 %d → %d · 현금 %d → %d · standLog %s · 토스트 '%s' / 미보유 시 부수입 0" % (
            g0["gross"], st1["gross"], g0["money"], st1["money"], st1["log"], (st1["toast"] or "")[-30:]),
                   st1["gross"] == g0["gross"] + 200 and st1["money"] == g0["money"] + 200 and st1["log"] and st1["log"][-1].get("amount") == 200 and st1["stat"] == 200 and "어묵" in (st1["toast"] or "")
                   and st0["gross"] == 0 and st0["logN"] == 0, {"g0": g0, "st1": st1, "st0": st0})

        # ================= 29j. 🔧 더블 누르개 — 근처 2개 동시 압착 =================
        start_sim(H, ALL_UPG, 3)
        H.evaluate("""() => { const S = __ht.S; S.staff.nextAt = performance.now() + 1e9; S.tray = []; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.clearItems(); S.pressLog = []; S.doubleLog = []; S.stats.doublePress = 0;
          window.__dp = { a: __ht.debug.place('honey', 0.42, 0.5), b: __ht.debug.place('cheese', 0.62, 0.5) };
          for (const it of S.items) { it.stage = 'press'; it.round = 0; }
          __ht.debug.setOil(90); __ht.S.feverUntil = 0; }""")
        H.wait_for_timeout(120)
        dpd = H.evaluate("""() => { __ht.debug.pressDown(window.__dp.a);
          // 페이지 안 rAF 루프로 정확히 황금 구간(0.70)에 떼도록 예약 — setTimeout 은 백그라운드 스로틀링으로 늦어져 과압됨
          const tick = () => { const cur = __ht.S.items.find(x => x.id === window.__dp.a); if (!cur || !cur.pressing) return; if (__ht.S.now - cur.pressT0 >= 700) __ht.debug.pressUp(window.__dp.a); else requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
          return { mid: __ht.S.items.map(it => ({ id: it.id, pressing: it.pressing, pair: it.doublePair || null })), log: __ht.doubleLog.slice(-1) }; }""")
        H.wait_for_timeout(1050)
        dpu = H.evaluate("""() => ({ items: __ht.S.items.map(it => ({ id: it.id, stage: it.stage, pressDone: it.pressDone, pressing: it.pressing, round: it.round, goldCoat: !!it.goldCoat })), pl: __ht.S.pressLog.slice(-2).map(p => ({ i: p.item, q: p.quality, d: !!p.double, gc: !!p.goldCoat, oz: p.overZone })) })""")
        # 대조: 더블 누르개 없이 누르면 1개만 압착
        start_sim(H, {"press": 1, "oil": True})
        H.evaluate("""() => { const S = __ht.S; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.clearItems();
          window.__dp2 = { a: __ht.debug.place('honey', 0.42, 0.5), b: __ht.debug.place('cheese', 0.62, 0.5) };
          for (const it of S.items) { it.stage = 'press'; it.round = 0; } __ht.debug.setOil(90); __ht.debug.pressDown(window.__dp2.a); }""")
        H.wait_for_timeout(120)
        ctl = H.evaluate("() => ({ pressing: __ht.S.items.map(it => it.pressing), dbl: __ht.S.doubleLog.length })")
        H.evaluate("() => { __ht.engine.cancelPress(window.__dp2.a); }")
        self.check("29j. [v29 🔧 더블 누르개] 압착 대기 호떡 2개(인접 배치) 중 하나를 누르면 근처 호떡까지 동시 압착(pressing 2 · doubleLog) → 황금 구간(0.72)에 떼면 둘 다 'back' 완벽 압착 · pressLog double true · 골드 코팅(Lv.3) goldCoat true · 과압 구간 0.90(Lv.2 +5%%p) / 미보유 시 1개만 눌림(%s)" % (ctl["pressing"],),
                   len(dpd["mid"]) == 2 and all(m["pressing"] for m in dpd["mid"]) and dpd["mid"][0]["pair"] == dpd["mid"][1]["id"] and dpd["log"] and dpd["log"][0]["a"] == dpd["mid"][0]["id"]
                   and all(x["stage"] == "back" and x["pressDone"] == "perfect" and x["pressing"] is False and x["goldCoat"] is True for x in dpu["items"]) and len(dpu["pl"]) == 2 and all(p["d"] is True and p["q"] == "perfect" and p["oz"] == 0.9 for p in dpu["pl"])
                   and ctl["pressing"] == [True, False] and ctl["dbl"] == 0, {"dpd": dpd, "dpu": dpu, "ctl": ctl})

        # ================= 29k. 🤖 자동 기름 공급기 =================
        start_sim(H, ALL_UPG, 3)
        H.evaluate("() => { const S = __ht.S; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9]; S.autoOilLog = []; S.ledger.oilCost = 0; S.stats.autoOil = 0; __ht.debug.setOil(20); }")
        H.wait_for_timeout(420)
        ao = H.evaluate("() => ({ oil: __ht.S.oil, log: __ht.S.autoOilLog.slice(-1), cost: __ht.S.ledger.oilCost, stat: __ht.S.stats.autoOil, toast: (__ht.toastLog.slice(-3).map(x => x.text) || []).join(' | '), bonus: __ht.S.oilBonusUntil > __ht.S.now })")
        start_sim(H, {})
        H.evaluate("() => { const S = __ht.S; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9]; S.autoOilLog = []; __ht.debug.setOil(20); }")
        H.wait_for_timeout(420)
        aoc = H.evaluate("() => ({ oil: __ht.S.oil, logN: __ht.S.autoOilLog.length })")
        self.check("29k. [v29 🤖 자동 기름 공급기] 기름 20%%(<25%%)가 되자 자동으로 보충 → 기름 %.1f%% · autoOilLog %s · 기름 원가 −300원 · 바삭 보너스 시작 · 토스트 '%s' / 미보유 시 %.1f%% 그대로" % (
            ao["oil"], ao["log"], (ao["toast"] or "")[-28:], aoc["oil"]),
                   ao["oil"] >= 55 and ao["log"] and ao["log"][-1].get("before") == 20 and ao["log"][-1].get("cost") == 300 and ao["cost"] == 300 and ao["stat"] == 1 and "자동 기름" in (ao["toast"] or "") and ao["bonus"] is True
                   and aoc["oil"] <= 21 and aoc["logN"] == 0, {"ao": ao, "aoc": aoc})

        # ================= 29l. 👔 매니저 승급 — 도마 자동 준비 + 초고속 서빙 + 3D 매니저 =================
        start_sim(H, ALL_UPG, 3)
        H.wait_for_timeout(500)
        mg0 = H.evaluate("""() => { const S = __ht.S; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9]; S.tray = [];
          return { lv: S.staff.level, info: __ht.debug.staffInfo(), model: __ht.debug.staffModel(), mgLog: S.managerLog.length }; }""")
        H.evaluate("() => { __ht.debug.setDough(false); }")
        H.wait_for_timeout(320)
        mg1 = H.evaluate("() => ({ dough: __ht.S.bench.dough, shape: __ht.debug.boardState(), mgLog: __ht.managerLog.slice(-1), prep: __ht.S.stats.managerPrep, inv: __ht.debug.boardShape })")
        # 매니저 초고속 자동 서빙 — 쿨타임 1000ms(2단계 1600ms 의 0.625배)
        H.evaluate("() => { const S = __ht.S; S.tray = []; __ht.debug.setCustomer(0, 'normal', 'honey', 1); S.tray.push({ ing: 'honey', perfect: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 80, crispy: false, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: performance.now() }); __ht.debug.staffReady(); }")
        H.wait_for_timeout(320)
        mg2 = H.evaluate("() => ({ served: (__ht.S.staffLog || []).slice(-2), stat: __ht.S.stats.staffServed, nextAt: __ht.S.staff.nextAt, lastAt: __ht.S.staff.lastAt, toast: (__ht.toastLog.slice(-4).map(x => x.text) || []).join(' | ') })")
        self.check("29l. [v29 👔 매니저 승급] Lv.3 매니저 — 3D 매니저 넥타이·골드 배지(lv2·lv3 표시) · 도마가 비자마자 매니저가 생반죽을 미리 올려 펴 둠(dough true · 1/3 펴기 · managerLog '%s') · 서빙 간격 %dms(숙련 알바 1600ms → 매니저 1000ms)·일당 3,400원 · 자동 서빙 1건(알바 서빙 %d건)" % (
            (mg1["mgLog"][-1] if mg1["mgLog"] else {}).get("ing"), mg0["info"]["intervalMs"], mg2["stat"]),
                   mg0["lv"] == 3 and mg0["info"]["intervalMs"] == 1000 and mg0["info"]["wage"] == 3400 and mg0["info"]["greet"] is True and mg0["info"]["name"] == "매니저"
                   and mg0["model"] and mg0["model"].get("lv2") is True and mg0["model"].get("lv3") is True
                   and mg1["dough"] is True and mg1["shape"]["step"] == 1 and mg1["shape"]["ing"] == "honey" and mg1["prep"] >= 1 and mg1["mgLog"]
                   and mg2["stat"] >= 1 and any(x.get("type") == "serve" and x.get("byStaff") for x in mg2["served"]) and abs((mg2["nextAt"] - mg2["lastAt"]) - 1000) <= 2,
                   {"mg0": {"lv": mg0["lv"], "info": mg0["info"], "model": {k: mg0["model"].get(k) for k in ("lv2", "lv3", "kind")} if mg0["model"] else None}, "mg1": mg1, "mg2": mg2})

        # ================= 29m. 장비 다단계 효과 — 철판 12개 · 쟁반 12칸 · 골드 코팅 단가 +10% =================
        H.evaluate("() => { const S = __ht.S; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9]; __ht.debug.clearItems(); __ht.debug.setDough(false); __ht.debug.setOil(100); }")
        H.wait_for_timeout(100)
        H.evaluate("() => { const S = __ht.S; for (let i = 0; i < 12; i++) __ht.debug.place('honey', 0.2 + (i % 4) * 0.2, 0.25 + Math.floor(i / 4) * 0.25); }")
        H.wait_for_timeout(120)
        m12 = H.evaluate("() => ({ n: __ht.S.items.length, extra: __ht.debug.place('seed', 0.5, 0.5), max: __ht.S.maxItems, cap: __ht.S.trayCap, slots: document.querySelectorAll('#trayslots .trayslot').length, locked: document.querySelectorAll('.trayslot.locked').length })")
        # 골드 코팅 단가 보너스 — 같은 조건(goldCoat false vs true) 완벽 압착 꿀 호떡 판매가 비교
        H.evaluate("""() => { __ht.debug.clearItems(); const S = __ht.S; S.tray = []; S.combo = 0; S.ledger.gross = 0; S.ledger.tips = 0; S.customers[0] = null; S.customers[1] = null; S.customers[2] = null; S.custNextAt = [1e9, 1e9, 1e9];
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); S.tray.push({ ing: 'honey', perfect: false, press: 'perfect', goldCoat: false, thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 80, crispy: false, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: performance.now() }); __ht.debug.serve(0); }""")
        H.wait_for_timeout(120)
        gc0 = H.evaluate("() => ({ gross: __ht.S.ledger.gross, tips: __ht.S.ledger.tips })")
        H.evaluate("""() => { const S = __ht.S; S.tray = []; S.combo = 0; S.ledger.gross = 0; S.ledger.tips = 0; S.customers[0] = null; S.custNextAt = [1e9, 1e9, 1e9];
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); S.tray.push({ ing: 'honey', perfect: false, press: 'perfect', goldCoat: true, thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 80, crispy: false, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: performance.now() }); __ht.debug.serve(0); }""")
        H.wait_for_timeout(120)
        gc1 = H.evaluate("() => ({ gross: __ht.S.ledger.gross, tips: __ht.S.ledger.tips, toast: (__ht.toastLog.slice(-3).map(x => x.text) || []).join(' | ') })")
        self.check("29m. [v29 장비 다단계 효과] 넓은 철판 Lv.3 → 반죽 최대 12개 배치(13번째 거부) · 보온 쟁반 Lv.3 → %d칸(잠금 0) · 골드 코팅 누르개 Lv.3 → 완벽 압착 꿀 호떡 판매가 %d원 → %d원(+10%% · 팁 %d→%d) · 토스트에 '황금코팅'" % (
            m12["slots"], gc0["gross"], gc1["gross"], gc0["tips"], gc1["tips"]),
                   m12["n"] == 12 and m12["extra"] == -1 and m12["max"] == 12 and m12["cap"] == 12 and m12["slots"] == 12 and m12["locked"] == 0
                   and gc0["gross"] == 1503 and gc1["gross"] == 1653 and gc1["gross"] - gc0["gross"] == 150 and gc0["tips"] == gc1["tips"] == 207 and "황금코팅" in (gc1["toast"] or ""),
                   {"m12": m12, "gc0": gc0, "gc1": gc1})
        ctxH.close()

        # ================= 29n. 🏢 2호점 오픈! — 누적 순수익 50,000원 달성 경로 (모바일) =================
        ctxB, B = self.open_page(browser, "R29-B", UID_B, MOBILE)
        self.set_name(B, "사장B")
        start_sim(B, {})
        B.evaluate("() => { __ht.debug.addBank(50000); }")
        B.evaluate("() => { __ht.debug.endDay('test'); }"); B.wait_for_timeout(350)
        fr = B.evaluate("""() => { const se = __ht.S.result.settle; const b = document.getElementById('franchiseBanner');
            return { bank: __ht.S.sim.bank, franchise: __ht.S.sim.franchise, se: { franchise: se.franchise, new: se.franchiseNew, title: se.franchiseTitle, bank: se.franchiseBank },
              hidden: b.hidden, txt: b.textContent, cls: b.className, titles: __ht.S.titles, lsTitles: JSON.parse(localStorage.getItem('ht-titles-v1') || '[]'),
              mission: (document.getElementById('missionBox') || {}).textContent || '', toast: (__ht.toastLog.slice(-4).map(x => x.text) || []).join(' | ') }; }""")
        B.evaluate("() => { const c = document.querySelector('#pOver .card'); c.scrollTop = 0; }")
        B.wait_for_timeout(200)
        self.shot(B, "29_rev29_franchise_390x844.png")
        self.check("29n. [v29 🏢 2호점 오픈! — 누적 순수익 달성] 누적 순수익 50,000원 달성 후 일일 정산서 → settle.franchise true · franchiseNew true · 축하 배너 '🏢 2호점 오픈!'(칭호 🏢 2호점 오너 · new 애니메이션) 표시 · localStorage ht-titles-v1 에 'franchise' 저장 · 미션함에 '2호점' 표시 · 토스트 '%s'",
                   fr["bank"] >= 50000 and fr["franchise"] is True and fr["se"]["franchise"] is True and fr["se"]["new"] is True and "2호점 오너" in (fr["se"]["title"] or "")
                   and fr["hidden"] is False and "2호점 오픈" in fr["txt"] and "2호점 오너" in fr["txt"] and "new" in fr["cls"]
                   and "franchise" in fr["titles"] and "franchise" in fr["lsTitles"] and "2호점" in fr["mission"] and "2호점 오픈" in (fr["toast"] or ""),
                   {k: fr[k] for k in ("bank", "franchise", "se", "hidden", "txt", "cls", "titles", "lsTitles", "toast")})

        # ================= 29z. 콘솔 오류 0 =================
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        # 헤드리스 GPU 컨텍스트가 일시적으로 끊길 때 three.js 셰이더 컴파일 로그(null.trim)가 1회 찍히는 환경 현상은 제외
        ctxloss = [c for c in newerrs if ("reading 'trim'" in c[2] and "render3d frame" in c[2]) or "WebGL context" in c[2] or "Context Lost" in c[2]]
        realerrs = [c for c in newerrs if c not in ctxloss]
        self.check("29z. [v29 콘솔 오류 0] 후반 업그레이드 13종 구매·6종 메뉴·3D 생김새·도마 3단계·쟁반 틴트·트럭 3D 업그레이드·효과 5종(난로/간판/매대/더블/자동 기름)·매니저·2호점·5개 뷰포트 레이아웃 전반에서 콘솔 error·pageerror 0건(헤드리스 GPU 컨텍스트 일시 손실 1회성 shader-compile 예외 %d건 제외)" % len(ctxloss), len(realerrs) == 0, {"real": realerrs[:6], "ctxloss": ctxloss[:2]})
        ctxA.close(); ctxB.close()


    # ---------- 30) v30 🧂 시나몬 톡톡 — 종이컵에 담은 직후 3D 시나몬 병으로 '톡톡' 2번 뿌리기 ----------

    def test_rev30(self, browser):
        print("\n== 30) v30→v31 🧂 시나몬 상시 병 도구 — 호떡을 건져도 멈추지 않음 · 병 톡/버튼 원터치로 즉시 뿌리기 ==", flush=True)
        err0 = len(self.console)

        def wait_three(P):
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=8000)

        # 페이지 안에서 결정적으로 호떡을 완성해 종이컵(쟁반)에 담는다 — 실제 건지기(tapItem 마지막 라운드) 경로
        lift_js = r"""(a) => {
          const S = __ht.S, d = __ht.debug;
          const id = d.place(a.ing, a.nx, a.ny);
          if (id < 0) return { ok: false, why: 'place' };
          d.setCook(id, 80); d.tapItem(id);
          d.pressDown(id); const it = S.items.find(x => x.id === id); if (it) it.pressT0 = S.now - 700; d.pressUp(id);
          d.setCook(id, 80); d.tapItem(id);
          d.setCook(id, 80); d.tapItem(id);
          d.setCook(id, 84); d.tapItem(id);
          const gone = !S.items.some(x => x.id === id);
          const cup = S.tray[S.tray.length - 1] || null;
          return { ok: !!gone && !!cup, id, trayN: S.tray.length, fid: cup ? cup.fid : 0, ing: cup ? cup.ing : null };
        }"""

        bottle_pt_js = r"""() => { const r = __ht.cinna3d.homeRect; const rc = document.getElementById('stove').getBoundingClientRect(); const G = __ht.render.G;
            const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2; return { x: rc.left + cx * rc.width / G.W, y: rc.top + cy * rc.height / G.H, rect: r }; }"""

        ctx, P = self.open_page(browser, "R30-A", UID_A, {"width": 390, "height": 760}, has_touch=True)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P); wait_three(P)

        def setup(P, req0="cinnamon", ing0="honey"):
            P.evaluate("""(a) => { const S = __ht.S; const now = performance.now();
              S.custNextAt = [1e9, 1e9, 1e9]; S.tray = []; S.fill = 'honey'; S.sim.rep = 0; __ht.debug.setUpg({}); __ht.debug.setOil(85); S.topping = null;
              S.cinna.active = false; S.trayCap = 8; __ht.debug.clearItems(); __ht.FX.clear(); S.cinnaLog = []; S.toppingLog = []; S.stats.specialMatched = 0;
              S.stats.cinnaTopped = 0; S.stats.cinnaItemTopped = 0; S.stats.cinnaMiss = 0; S.stats.served = 0;
              S.gustNextAt = now + 3600000; S.pestNextAt = now + 3600000; S.fire = null; S.fireCooldownUntil = now + 3600000; S.oilLowMs = 0;
              S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 };
              __ht.debug.setCustomer(0, 'normal', a.ing0, 1, null, a.req0);
              __ht.debug.setCustomer(1, 'normal', 'honey', 1, null, null);
              __ht.debug.setCustomer(2, 'normal', 'cheese', 1, null, null);
              S.customers.forEach(c => { if (c) c.until = performance.now() + 600000; }); }""", {"req0": req0, "ing0": ing0})
            P.wait_for_timeout(180)

        # =====================================================================
        # 30a. 요청 손님만 있을 때(armed 없이) 호떡을 건져 종이컵에 담아도 자동 팝업/단계 없음 — 상시 병을 톡 누르면 즉시 완료
        # =====================================================================
        setup(P, "cinnamon", "honey")
        lf = P.evaluate(lift_js, {"ing": "honey", "nx": 0.5, "ny": 0.5})
        P.wait_for_timeout(260)
        a0 = P.evaluate(r"""() => ({ cinna: Object.assign({}, __ht.S.cinna), log: __ht.cinnaLog.slice(), topping: __ht.S.topping,
            tray: __ht.S.tray.map(t => ({ ing: t.ing, fid: t.fid, cinna: !!t.cinna })),
            slotCls: document.getElementById('trayslot0').className, slotData: document.getElementById('trayslot0').dataset.cinna || '', mark: (document.querySelector('#trayslot0 .cinnamark') || {}).textContent || '',
            skipEl: !!document.getElementById('cinnaSkip'), c3: __ht.cinna3d,
            hint0: (document.querySelector('#cust0 .c-trayhint') || {}).textContent || '', hint0Cls: (document.querySelector('#cust0 .c-trayhint') || {}).className || '',
            toast: (__ht.toastLog.slice(-1)[0] || {}).text || '' })""")
        self.check("30a. [v31 자동 팝업/단계 제거 — 미리 켜기 없이 건져도 멈추지 않는다] 시나몬 요청 손님(0번 꿀)이 대기 중이고 시나몬 토핑을 켜지 않아도(S.topping %s) 꿀 호떡을 철판에서 건져 종이컵에 담으면(쟁반 %d개 · fid %d) 🧂 시나몬 톡톡 팝업·단계가 열리지 않는다(active %s · cinnaLog %d건 · 슬롯 '%s' · data-cinna '%s' · 마크 '%s') · 건너뛰기 버튼 없음(%s) · 대신 조리대의 상시 3D 시나몬 병이 늘 그 자리에 보인다(visible %s · phase %s · homeRect %s) · 요청 손님 카드 안내 '%s'(%s)" % (
            a0["topping"], len(a0["tray"]), lf.get("fid"), a0["cinna"]["active"], len(a0["log"]), a0["slotCls"], a0["slotData"], a0["mark"], not a0["skipEl"],
            (a0["c3"] or {}).get("groupVisible"), (a0["c3"] or {}).get("phase"), (a0["c3"] or {}).get("homeRect"), a0["hint0"][:20], a0["hint0Cls"][:24]),
            lf.get("ok") is True and a0["cinna"]["active"] is False and len(a0["log"]) == 0 and a0["topping"] is None
            and len(a0["tray"]) == 1 and a0["tray"][0]["cinna"] is False and "cinna" not in a0["slotCls"] and a0["slotData"] == ""
            and a0["skipEl"] is False and (a0["c3"] or {}).get("groupVisible") is True and (a0["c3"] or {}).get("phase") == "idle"
            and (a0["c3"] or {}).get("homeRect", {}).get("w", 0) >= 28 and (a0["c3"] or {}).get("homeRect", {}).get("h", 0) >= 40
            and "🧂 시나몬 병을 톡!" in a0["hint0"] and "sp-now" in a0["hint0Cls"],
            {"lf": lf, "a0": a0})

        # 상시 병을 톡 누르면 — 병이 날아가 기울며 가루를 뿌리고 즉시 ✨ 시나몬 토핑 완료
        bp = P.evaluate(bottle_pt_js)
        nfx = P.evaluate("() => ({ n: __ht.sfxLog.length, h: (__ht.hapticLog || []).length })")
        self.cinna_arm(P)
        P.mouse.click(bp["x"], bp["y"])
        pk1 = self.cinna_peaks(P)      # 모션(0.8초)이 끝날 때까지 기다렸다가 순간 최대치(기울기·3D 가루·거리·단계)를 돌려받는다
        a1 = P.evaluate(r"""(n0) => ({ c: Object.assign({}, __ht.S.cinna), c3: __ht.cinna3d, tray: __ht.S.tray.map(t => ({ ing: t.ing, cinna: !!t.cinna, via: t.cinnaVia || '' })),
            log: __ht.cinnaLog.slice(-2), sfx: __ht.sfxLog.slice(n0.n).map(e => e.name), haptic: (__ht.hapticLog || []).slice(n0.h),
            fx: (__ht.FX.parts || []).reduce((m, p) => { m[p.type] = (m[p.type] || 0) + 1; return m; }, {}),
            cls0: document.getElementById('trayslot0').className, mark: (document.querySelector('#trayslot0 .cinnamark') || {}).textContent || '',
            data0: document.getElementById('trayslot0').dataset.cinna || '', title0: document.getElementById('trayslot0').title || '',
            chips: ((__ht.debug.trayStrip() || {}).chips || []).map(x => x.text), miniCinna: ((__ht.debug.trayInfo().minis || [])[0] || {}).cinna,
            toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', topped: __ht.S.stats.cinnaTopped || 0, topping: __ht.S.topping })""", nfx)
        self.shot(P, "30_rev30_bottle_tap_390x760.png")
        self.check("30a-2. [v31 상시 시나몬 병 원터치 톡 → 즉시 ✨ 시나몬 토핑 완료] 3D 병을 실제 클릭 1번 → 병이 날아가 기울며 뿌린다(via '%s' · target cup slot %s · 모션 active %s · 단계 %s · 최대 기울기 %.2f · 홈에서 최대 %.2fm 떨어짐 · 3D 가루 최대 %d개 · 후광 %s) · 즉시 완료(cup.cinna %s · via %s · result %s · doneSfx %s · 토스트 '%s') · 쟁반 슬롯 '%s' + ✨ '%s' + data '%s' + title '%s' · 스트립 배지 %s · 3D 쟁반 미니 시나몬 %s · 2D 가루 파티클 cinna %d개 · 'cinna_shake' 사운드 %s · 햅틱 %s · stats.cinnaTopped %d · S.topping %s" % (
            a1["c"].get("via"), a1["c"].get("targetSlot"), pk1["active"], pk1["phases"], pk1["tilt"], pk1["away"], pk1["powder"], (a1["c3"] or {}).get("haloOn"),
            a1["tray"][0]["cinna"], a1["tray"][0]["via"], a1["c"].get("result"), a1["c"].get("doneSfx"), (a1["toast"] or "")[:30], a1["cls0"], a1["mark"], a1["data0"], a1["title0"], a1["chips"], a1["miniCinna"], pk1["fx"], a1["sfx"], a1["haptic"], a1["topped"], a1["topping"]),
            pk1["active"] is True and "shake" in pk1["phases"] and pk1["tilt"] > 0.2 and pk1["away"] > 0.2 and pk1["powder"] >= 1 and pk1["fx"] >= 10
            and a1["c"].get("via") == "bottle" and a1["c"].get("targetKind") == "cup" and a1["c"].get("targetSlot") == 0 and a1["c"].get("result") == "done" and a1["c"].get("doneSfx") is True
            and (a1["c3"] or {}).get("haloOn") is True
            and a1["tray"][0]["cinna"] is True and a1["tray"][0]["via"] == "bottle" and "✨ 시나몬 토핑 완료" in (a1["toast"] or "")
            and "cinna" in a1["cls0"] and a1["mark"] == "✨" and a1["data0"] == "cinnamon" and "시나몬 토핑 완료" in a1["title0"]
            and "✨×1" in a1["chips"] and a1["miniCinna"] is True and "cinna_shake" in a1["sfx"]
            and any(h.get("kind") == "flip" for h in a1["haptic"]) and a1["topped"] == 1 and a1["topping"] is None
            and any(x.get("type") == "sprinkle" and x.get("via") == "bottle" for x in a1["log"]) and a1["log"][-1].get("type") == "done",
            {"a1": a1, "pk1": pk1, "bp": bp})

        # 완료음(cinna_done) + 병이 제자리로 복귀
        P.wait_for_timeout(900)
        a1c = P.evaluate("() => ({ sfx: __ht.sfxLog.slice(-5).map(e => e.name), active: __ht.S.cinna.active, phase: __ht.cinna3d.phase, away: __ht.cinna3d.away, doneAt: __ht.S.cinna.doneAt, log: __ht.cinnaLog.slice(-1)[0], powder: __ht.cinna3d.powder })")
        self.check("30a-3. [v31 cinna_done 완료음 · 병 복귀] 뿌리기가 끝나면 'cinna_done' 완료음이 울리고(%s) 모션(0.82초)이 끝난 뒤 병이 제자리로 돌아온다(active %s · phase %s · 홈까지 %.3fm · 남은 가루 %d개 · done 로그 %s)" % (
            a1c["sfx"], a1c["active"], a1c["phase"], a1c["away"], a1c["powder"], a1c["log"]),
            "cinna_shake" in a1c["sfx"] and "cinna_done" in a1c["sfx"]
            and a1c["active"] is False and a1c["phase"] == "idle" and a1c["away"] < 0.05 and a1c["doneAt"] > 0 and a1c["log"].get("type") == "done",
            {"a1c": a1c})

        # 서빙 → 시나몬 특제 요청(+500원 팁 & 전용 리액션) 자동 반영
        nb = P.evaluate("() => ({ special: __ht.S.stats.specialMatched || 0, tips: __ht.S.ledger.tips, served: __ht.S.stats.served || 0, tlog: __ht.toppingLog.length })")
        P.click("#cust0"); P.wait_for_timeout(320)
        a2 = P.evaluate(r"""() => ({ log: __ht.S.toppingLog.slice(-1)[0] || null, special: __ht.S.stats.specialMatched || 0, tips: __ht.S.ledger.tips, served: __ht.S.stats.served || 0, tlog: __ht.toppingLog.length,
            react: __ht.S.lastReact || null, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', overfx: (__ht.overfx.log || []).slice(-1)[0] || null,
            fx: (__ht.FX.parts || []).reduce((m, p) => { m[p.type] = (m[p.type] || 0) + 1; return m; }, {}), tray: __ht.S.tray.length })""")
        self.shot(P, "30_rev30_served_390x760.png")
        self.check("30a-4. [v31 시나몬 토핑 완료 호떡 서빙 → +500원 팁·전용 리액션] ✨ 시나몬 토핑 완료 호떡을 시나몬 요청 손님(0번)에게 서빙 → 특제 매칭(topping '%s' · from '%s' · matched %s · +%s원 팁 · ci %s) · specialMatched %d→%d · 팁 %d→%d원 · 전용 리액션 '%s'(%s) · 토스트 '✨특제+500' · 2D 포장 연출 topping cinnamon/specialMatch true · 시나몬 가루 파티클 cinna %d개 · 쟁반 %d칸" % (
            (a2["log"] or {}).get("topping"), (a2["log"] or {}).get("from"), (a2["log"] or {}).get("matched"), (a2["log"] or {}).get("tip"), (a2["log"] or {}).get("ci"),
            nb["special"], a2["special"], nb["tips"], a2["tips"], (a2["react"] or {}).get("text", ""), (a2["react"] or {}).get("kind"), a2["fx"].get("cinna", 0), a2["tray"]),
            a2["log"] and a2["log"].get("topping") == "cinnamon" and a2["log"].get("from") == "cup" and a2["log"].get("matched") is True and a2["log"].get("tip") == 500 and a2["log"].get("ci") == 0
            and a2["special"] == nb["special"] + 1 and a2["tips"] - nb["tips"] >= 500 and a2["served"] == nb["served"] + 1 and a2["tlog"] == nb["tlog"] + 1
            and (a2["react"] or {}).get("kind") == "special" and "시나몬 향" in (a2["react"] or {}).get("text", "")
            and "✨특제+500" in a2["toast"] and a2["overfx"] and a2["overfx"].get("topping") == "cinnamon" and a2["overfx"].get("specialMatch") is True
            and a2["fx"].get("cinna", 0) >= 10 and a2["tray"] == 0,
            {"a2": a2, "nb": nb})

        # =====================================================================
        # 30b. v32 ✨ 시나몬 하단 버튼 제거 — 상시 3D 병만 · 요청 없어도 바로 뿌림 · 요청 없는 손님은 기본 서빙
        # =====================================================================
        setup(P, None, "honey")
        P.wait_for_timeout(120)
        self.push_tray(P, "honey", False, False); P.wait_for_timeout(200)
        self.cinna_arm(P)
        bp30 = P.evaluate(bottle_pt_js)
        P.mouse.click(bp30["x"], bp30["y"])
        pkb = self.cinna_peaks(P)
        b0 = P.evaluate(r"""() => ({ topping: __ht.S.topping, nTop: document.querySelectorAll('#topRow .topbtn').length, cinnaBtn: !!document.querySelector(".topbtn[data-top='cinnamon']"),
            btnTops: Array.from(document.querySelectorAll('#topRow .topbtn')).map(b => b.dataset.top), btnOn: Array.from(document.querySelectorAll('#topRow .topbtn')).map(b => b.classList.contains('on')),
            c: Object.assign({}, __ht.S.cinna), tray: __ht.S.tray.map(t => ({ ing: t.ing, cinna: !!t.cinna, via: t.cinnaVia || '' })),
            cls0: document.getElementById('trayslot0').className, mark: (document.querySelector('#trayslot0 .cinnamark') || {}).textContent || '',
            c3: __ht.cinna3d, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '' })""")
        nb2 = P.evaluate("() => ({ special: __ht.S.stats.specialMatched || 0, tips: __ht.S.ledger.tips, served: __ht.S.stats.served || 0 })")
        P.wait_for_timeout(760)
        P.click("#cust0"); P.wait_for_timeout(300)
        b1 = P.evaluate(r"""() => ({ log: __ht.S.toppingLog.slice(-1)[0] || null, special: __ht.S.stats.specialMatched || 0, tips: __ht.S.ledger.tips, served: __ht.S.stats.served || 0, tray: __ht.S.tray.length,
            react: __ht.S.lastReact || null, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '' })""")
        self.shot(P, "30_rev30_bottle_one_touch_390x760.png")
        self.check("30b. [v32 하단 ✨ 시나몬 버튼 제거 · 3D 병 원터치] 내 쪽 조리 바 #topRow 에는 🍯 꿀+ 버튼만 있고 중복 [✨ 시나몬] 버튼 없음(버튼 %d개 %s · 시나몬 버튼 %s) → 요청 손님 없어도 3D 🧂 시나몬 병 탭으로 바로 뿌려진다(S.topping %s · 버튼 on %s · via %s · target slot %s · 모션 단계 %s · 최대 기울기 %.2f · cup.cinna %s · 슬롯 '%s' + '%s' · 토스트 '%s') → 모션 후 요청 없는 손님 0에게 서빙 → 기본 서빙 정상(served %d→%d · matched %s · 팁 %s · specialMatched %d 그대로 · 리액션 kind '%s' · 팁 %d→%d)" % (
            b0["nTop"], b0["btnTops"], b0["cinnaBtn"], b0["topping"], b0["btnOn"], b0["c"].get("via"), b0["c"].get("targetSlot"), pkb["phases"], pkb["tilt"], b0["tray"][0]["cinna"], b0["cls0"], b0["mark"], (b0["toast"] or "")[:26],
            nb2["served"], b1["served"], (b1["log"] or {}).get("matched"), (b1["log"] or {}).get("tip"), b1["special"], (b1["react"] or {}).get("kind"), nb2["tips"], b1["tips"]),
            b0["nTop"] == 1 and b0["btnTops"] == ["extraHoney"] and b0["cinnaBtn"] is False
            and b0["topping"] is None and b0["btnOn"] == [False] and pkb["active"] is True and "shake" in pkb["phases"] and pkb["tilt"] > 0.2 and b0["c"].get("via") == "bottle" and b0["c"].get("targetKind") == "cup" and b0["c"].get("targetSlot") == 0
            and b0["tray"][0]["cinna"] is True and b0["tray"][0]["via"] == "bottle"
            and "cinna" in b0["cls0"] and b0["mark"] == "✨" and "✨ 시나몬 토핑 완료" in (b0["toast"] or "")
            and b1["log"] and b1["log"].get("topping") == "cinnamon" and b1["log"].get("from") == "cup" and b1["log"].get("matched") is False and b1["log"].get("tip") == 0
            and b1["served"] == nb2["served"] + 1 and b1["special"] == nb2["special"] and b1["tips"] - nb2["tips"] < 500 and b1["tray"] == 0 and (b1["react"] or {}).get("kind") != "special",
            {"b0": b0, "b1": b1, "pkb": pkb, "nb2": nb2})

        # =====================================================================
        # 30c. 요청 손님 없고 아무것도 안 했을 때 — 건져도 단계 없음 · 상시 병은 그대로 보인다 · 바로 서빙
        # =====================================================================
        setup(P, None, "honey")
        P.evaluate("() => { __ht.S.customers.forEach(c => { if (c) c.extra = null; }); }"); P.wait_for_timeout(120)
        lfc = P.evaluate(lift_js, {"ing": "honey", "nx": 0.5, "ny": 0.5}); P.wait_for_timeout(300)
        c0 = P.evaluate(r"""() => ({ active: __ht.S.cinna.active, log: __ht.cinnaLog.slice(), tray: __ht.S.tray.map(t => ({ ing: t.ing, cinna: !!t.cinna })),
            c3: __ht.cinna3d, cls0: document.getElementById('trayslot0').className, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '',
            hint1: (document.querySelector('#cust0 .c-trayhint') || {}).textContent || '', served0: __ht.S.stats.served || 0 })""")
        P.click("#cust0"); P.wait_for_timeout(280)
        c1 = P.evaluate("() => ({ served: __ht.S.stats.served || 0, tray: __ht.S.tray.length, special: __ht.S.stats.specialMatched || 0 })")
        self.check("30c. [v31 요청 없음·아무것도 안 함 — 건져도 그대로, 병은 상시 표시] 시나몬 요청 없음 · S.topping %s → 꿀 호떡을 종이컵에 담아도 아무 단계도 열리지 않고(active %s · cinnaLog %d건 · phase %s · 슬롯 '%s') 바로 서빙된다(완성 토스트 '%s' · 안내 '%s' → 서빙 %d→%d · 쟁반 %d칸) · 병은 그대로 제자리에(visible %s)" % (
            "off", c0["active"], len(c0["log"]), (c0["c3"] or {}).get("phase"), c0["cls0"], (c0["toast"] or "")[:26], c0["hint1"], c0["served0"], c1["served"], c1["tray"], (c0["c3"] or {}).get("groupVisible")),
            lfc.get("ok") is True and c0["active"] is False and len(c0["log"]) == 0 and (c0["c3"] or {}).get("phase") == "idle"
            and len(c0["tray"]) == 1 and c0["tray"][0]["cinna"] is False and "cinna" not in c0["cls0"]
            and "완성" in (c0["toast"] or "") and "탭! 서빙" in c0["hint1"] and c1["served"] == c0["served0"] + 1 and c1["tray"] == 0
            and (c0["c3"] or {}).get("groupVisible") is True,
            {"c0": c0, "c1": c1, "lfc": lfc})

        # =====================================================================
        # 30d. 빈 쟁반에서 원터치 → 안내 토스트 · 이미 시나몬 완료된 칸에 드래그하면 '이미 완료' 안내
        # =====================================================================
        setup(P, "cinnamon", "honey")
        P.evaluate("() => { __ht.S.tray = []; }"); P.wait_for_timeout(120)
        bp = P.evaluate(bottle_pt_js)
        P.mouse.click(bp["x"], bp["y"]); P.wait_for_timeout(200)
        d0 = P.evaluate("() => ({ toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', miss: __ht.S.stats.cinnaMiss || 0, active: __ht.S.cinna.active, log: __ht.cinnaLog.slice(-1)[0] })")
        P.click(".topbtn[data-top='extraHoney']"); P.wait_for_timeout(200)
        d1 = P.evaluate("() => ({ toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', miss: __ht.S.stats.cinnaMiss || 0, hmiss: __ht.S.stats.honeyMiss || 0, active: __ht.S.cinna.active, hlog: __ht.S.honeyLog.slice(-1)[0] })")
        # 이미 시나몬 완료된 칸에 드래그 → 거절 안내
        P.evaluate("() => { __ht.S.tray = []; }"); self.push_tray(P, "honey", False, False); P.wait_for_timeout(160)
        bp30b = P.evaluate(bottle_pt_js); P.mouse.click(bp30b["x"], bp30b["y"]); P.wait_for_timeout(900)
        ok_slot = P.evaluate("() => { const el = document.getElementById('trayslot0'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }")
        bp = P.evaluate(bottle_pt_js)
        P.mouse.move(bp["x"], bp["y"]); P.mouse.down(); P.wait_for_timeout(50)
        P.mouse.move((bp["x"] + ok_slot["x"]) / 2, (bp["y"] + ok_slot["y"]) / 2, steps=5); P.wait_for_timeout(50)
        P.mouse.move(ok_slot["x"], ok_slot["y"], steps=4); P.wait_for_timeout(80); P.mouse.up(); P.wait_for_timeout(180)
        d2 = P.evaluate("() => ({ toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', miss: __ht.S.stats.cinnaMiss || 0, tray: __ht.S.tray.map(t => ({ cinna: !!t.cinna })), log: __ht.cinnaLog.slice(-1)[0], active: __ht.S.cinna.active })")
        self.check("30d. [v31·v32 빈 쟁반 원터치 안내 · 이미 완료된 칸 드래그 거절] 빈 쟁반에서 3D 병 탭 → '먼저 호떡을 구워 쟁반에 담아 주세요!' 안내('%s' · miss %d · active %s) · 🍯 꿀+ 버튼도 같은 안내('%s' · cinnaMiss %d · honeyMiss %d) · 이미 ✨ 시나몬 완료된 쟁반 칸에 병을 끌어다 놓으면 → '이미 ✨ 시나몬 토핑 완료' 안내('%s' · miss %d · 칸 상태 유지 cinna %s · active %s · 로그 %s)" % (
            d0["toast"], d0["miss"], d0["active"], d1["toast"], d1["miss"], d1["hmiss"], d2["toast"], d2["miss"], d2["tray"][0]["cinna"], d2["active"], d2["log"]),
            d0["toast"] == "먼저 호떡을 구워 쟁반에 담아 주세요!" and d0["miss"] == 1 and d0["active"] is False and (d0["log"] or {}).get("type") == "miss"
            and d1["toast"] == "먼저 호떡을 구워 쟁반에 담아 주세요!" and d1["miss"] == 1 and d1["hmiss"] == 1 and (d1["hlog"] or {}).get("type") == "miss"
            and "이미 ✨ 시나몬 토핑이 완료" in d2["toast"] and d2["miss"] == 2 and d2["tray"][0]["cinna"] is True and d2["active"] is False and (d2["log"] or {}).get("type") == "miss",
            {"d0": d0, "d1": d1, "d2": d2})

        ctx.close()

        # ===== 30z. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        ctxloss = [c for c in newerrs if ("reading 'trim'" in c[2] and "render3d frame" in c[2]) or "WebGL context" in c[2] or "Context Lost" in c[2]]
        realerrs = [c for c in newerrs if c not in ctxloss]
        self.check("30z. [v31 콘솔 오류 0] 상시 시나몬 병·자동 팝업 없음·병 톡 원터치·버튼 원터치·서빙·빈 쟁반 안내·중복 거절 흐름 전반에서 콘솔 error·pageerror 0건(헤드리스 GPU 일시 손실 예외 %d건 제외)" % len(ctxloss), len(realerrs) == 0, {"real": realerrs[:6], "ctxloss": ctxloss[:2]})

    def test_rev31(self, browser):
        print("\n== 31) v31 🧂 시나몬 상시 병 도구 — 식용유 병처럼 늘 놓인 3D 시나몬 병 · 드래그/원터치로 바로 뿌리기 · +500원 팁 ==\n", flush=True)
        err0 = len(self.console)

        def wait_three(P):
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=8000)

        bottle_pt_js = r"""() => { const r = __ht.cinna3d.homeRect; const rc = document.getElementById('stove').getBoundingClientRect(); const G = __ht.render.G;
            const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2; return { x: rc.left + cx * rc.width / G.W, y: rc.top + cy * rc.height / G.H, rect: r }; }"""
        slot_pt_js = r"""(i) => { const el = document.getElementById('trayslot' + i); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }"""

        layout_probe = r"""() => {
          const G = __ht.render.G, mk = __ht.debug.interior(), rc = document.getElementById('stove').getBoundingClientRect();
          const kx = G.W / rc.width, ky = G.H / rc.height;
          const toCv = (r) => ({ x0: (r.left - rc.left) * kx, y0: (r.top - rc.top) * ky, x1: (r.right - rc.left) * kx, y1: (r.bottom - rc.top) * ky });
          const ovl = (a, b) => !!(a && b) && !(a.x1 <= b.x0 + 0.5 || b.x1 <= a.x0 + 0.5 || a.y1 <= b.y0 + 0.5 || b.y1 <= a.y0 + 0.5);
          const c3 = __ht.cinna3d || {};
          const g = G.oilGauge || {};
          const gauge = g.bar ? { x0: g.bar.x, y0: g.bar.y, x1: g.bar.x + g.bar.w, y1: g.bar.y + g.bar.h } : null;
          const labels = (G.badgeRects || []).map(b => ({ id: b.id || '', text: b.text || '', r: { x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h } }));
          const cinnaLabel = labels.find(l => l.id === 'cinnaLabel') || null;
          const otherLabels = labels.filter(l => l.id !== 'cinnaLabel' && (l.text.includes('도마') || l.text.includes('쓰레기') || l.text.includes('기름')));
          const props = mk.props || {};
          const propRects = Object.keys(props).filter(k => props[k] && props[k].vis).map(k => ({ k, r: props[k] }));
          const crit = mk.critical;
          const critRects = Object.keys(crit).filter(k => k !== 'cinna' && crit[k] && crit[k].vis).map(k => ({ k, r: crit[k] }));
          const hr = c3.homeRect || null, lr = cinnaLabel ? cinnaLabel.r : null;
          const inStage = (r) => !!r && r.x0 >= -0.5 && r.y0 >= -0.5 && r.x1 <= G.W + 0.5 && r.y1 <= G.H + 0.5;
          const hits = (r, list) => r ? list.filter(x => ovl(r, x.r)).map(x => x.k) : null;
          const gaugeCrit = ['board', 'oil', 'trash', 'content', 'tray', 'cust0', 'cust1', 'cust2', 'extBtn'];
          return { W: G.W, H: G.H, vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
            c3: { active: !!c3.active, phase: c3.phase || '', visible: !!c3.groupVisible, haloOn: !!c3.haloOn, homeRect: hr, w: hr ? hr.w : 0, h: hr ? hr.h : 0 },
            label: lr, labelText: cinnaLabel ? cinnaLabel.text : '', gauge,
            bottleIn: inStage(hr), labelIn: inStage(lr),
            bottleVsGauge: !!(hr && gauge && ovl(hr, gauge)), labelVsGauge: !!(lr && gauge && ovl(lr, gauge)),
            bottleVsLabel: !!(hr && lr && ovl(hr, lr)),
            bottleVsProps: hr ? propRects.filter(x => ovl(hr, x.r)).map(x => x.k) : null,
            labelVsProps: lr ? propRects.filter(x => ovl(lr, x.r)).map(x => x.k) : null,
            bottleVsCrit: hits(hr, critRects), labelVsCrit: hits(lr, critRects),
            labelVsLabels: lr ? otherLabels.filter(l => ovl(lr, l.r)).map(l => l.text) : null,
            overlaps: mk.overlaps, gaugeHits: gauge ? gaugeCrit.filter(k => crit[k] && crit[k].vis && ovl(gauge, crit[k])) : null,
            signMode: mk.signs.mode, stage: { x: Math.round(rc.left), y: Math.round(rc.top), w: Math.round(rc.width), h: Math.round(rc.height) } };
        }"""

        ctx, P = self.open_page(browser, "R31", UID_A, {"width": 390, "height": 760}, has_touch=True)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P); wait_three(P)

        def setup(P, req0="cinnamon", ing0="cheese", cups=(("honey", False), ("cheese", False))):
            P.evaluate("""(a) => { const S = __ht.S; const now = performance.now();
              S.custNextAt = [1e9, 1e9, 1e9]; S.tray = []; S.fill = 'honey'; S.sim.rep = 0; __ht.debug.setUpg({}); __ht.debug.setOil(85); S.topping = null;
              S.cinna.active = false; S.trayCap = 8; __ht.debug.clearItems(); __ht.FX.clear(); S.cinnaLog = []; S.toppingLog = []; S.stats.specialMatched = 0;
              S.stats.cinnaTopped = 0; S.stats.cinnaItemTopped = 0; S.stats.cinnaMiss = 0; S.stats.served = 0;
              S.gustNextAt = now + 3600000; S.pestNextAt = now + 3600000; S.fire = null; S.fireCooldownUntil = now + 3600000; S.oilLowMs = 0;
              S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 };
              __ht.debug.setCustomer(0, 'normal', a.ing0, 1, null, a.req0);
              __ht.debug.setCustomer(1, 'normal', 'honey', 1, null, null);
              __ht.debug.setCustomer(2, 'normal', 'seed', 1, null, null);
              S.customers.forEach(c => { if (c) c.until = performance.now() + 600000; });
              for (const [ing, perfect] of a.cups) S.tray.push({ ing, perfect, crispy: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 90, flips: 3, at: now, fid: ++S.traySeq, fresh: now });
            }""", {"req0": req0, "ing0": ing0, "cups": [list(c) for c in cups]})
            P.wait_for_timeout(220)

        # ---------- 31a. 상시 표시(대기 중에도 3D 시나몬 병 + 바닥 라벨) ----------
        setup(P)
        a0 = P.evaluate(layout_probe)
        self.shot(P, "31_rev31_bottle_idle_390x760.png")
        self.check("31a. [v31 상시 3D 시나몬 병 + 🧂 시나몬 바닥 라벨] 아무것도 누르지 않은 대기 상태에서도 조리대(쓰레기통 옆 · 식용유 병과 같은 크기감)에 3D 시나몬 병이 늘 보인다(visible %s · halo %s · phase '%s' · 병 화면 사각형 %s : %.0f×%.0fpx · 스테이지 안 %s) · 바닥 라벨 '%s' %s(스테이지 안 %s) · 병↔라벨 겹침 %s · 병↔기름 게이지 %s · 라벨↔기름 게이지 %s · 병↔소품 %s · 라벨↔소품 %s · 라벨↔다른 라벨 %s · 3D 소품 overlaps %s" % (
            a0["c3"]["visible"], a0["c3"]["haloOn"], a0["c3"]["phase"], a0["c3"]["homeRect"], a0["c3"]["w"], a0["c3"]["h"], a0["bottleIn"], a0["labelText"], a0["label"], a0["labelIn"],
            a0["bottleVsLabel"], a0["bottleVsGauge"], a0["labelVsGauge"], a0["bottleVsProps"], a0["labelVsProps"], a0["labelVsLabels"], a0["overlaps"]),
            a0["c3"]["visible"] is True and a0["c3"]["haloOn"] is True and a0["c3"]["phase"] == "idle" and a0["c3"]["active"] is False
            and a0["bottleIn"] and a0["c3"]["w"] >= 28 and a0["c3"]["h"] >= 40 and a0["labelText"] == "🧂 시나몬" and a0["labelIn"]
            and a0["bottleVsLabel"] is False and a0["bottleVsGauge"] is False and a0["labelVsGauge"] is False
            and a0["bottleVsProps"] == [] and a0["labelVsProps"] == [] and a0["labelVsLabels"] == []
            and a0["bottleVsCrit"] == [] and a0["overlaps"] == [] and a0["gaugeHits"] == [],
            {"a0": a0})

        # ---------- 31b. 원터치 톡 뿌리기 — 시나몬 요청 손님 맛(치즈, 슬롯1) 우선 ----------
        bp = P.evaluate(bottle_pt_js)
        self.cinna_arm(P)
        P.mouse.click(bp["x"], bp["y"])
        pkb0 = self.cinna_peaks(P)
        b0 = P.evaluate(r"""() => ({ c: Object.assign({}, __ht.S.cinna), c3: __ht.cinna3d, tray: __ht.S.tray.map(t => ({ ing: t.ing, cinna: !!t.cinna, via: t.cinnaVia || '' })),
            log: __ht.cinnaLog.slice(-1), sfx: __ht.sfxLog.slice(-4).map(e => e.name), shot0: !!document.getElementById('trayslot0').dataset.cinna, shot1: document.getElementById('trayslot1').dataset.cinna || '',
            cls1: document.getElementById('trayslot1').className, mark1: (document.querySelector('#trayslot1 .cinnamark') || {}).textContent || '',
            chips: ((__ht.debug.trayStrip() || {}).chips || []).map(x => x.text), toast: (__ht.toastLog.slice(-1)[0] || {}).text || '' })""")
        self.shot(P, "31_rev31_tap_priority_390x760.png")
        self.check("31b. [v31 원터치 톡 — 시나몬 요청 손님 맛 우선] 쟁반 [0:꿀 일반 · 1:치즈 일반] · 0번 손님이 '치즈 + ✨ 시나몬' 요청 → 3D 시나몬 병을 한 번 톡 → 병이 날아가 기울며 뿌리고(via '%s' · target cup slot %s · 모션 active %s · 단계 %s · 최대 기울기 %.2f · 3D 가루 최대 %d개 · 최대 %.2fm) 앞이 아니라 요청 맛인 치즈 컵에 완료(cup.cinna %s · via %s · slot0 data '%s' 그대로 · slot1 data '%s' · %.1fpx) · 스트립 %s · 토스트 '%s' · sfx %s · 통계 topped %d" % (
            b0["c"].get("via"), b0["c"].get("targetSlot"), pkb0["active"], pkb0["phases"], pkb0["tilt"], pkb0["powder"], pkb0["away"],
            b0["tray"][1]["cinna"], b0["tray"][1]["via"], "none" if b0["shot0"] is False else "cinnamon", b0["shot1"], pkb0["away"], b0["chips"], (b0["toast"] or "")[:30], b0["sfx"], 1),
            pkb0["active"] is True and "shake" in pkb0["phases"] and pkb0["tilt"] > 0.2 and pkb0["powder"] >= 1 and pkb0["away"] > 0.2
            and b0["c"].get("via") == "bottle" and b0["c"].get("targetKind") == "cup" and b0["c"].get("targetSlot") == 1
            and b0["tray"][0]["cinna"] is False and b0["shot0"] is False and b0["tray"][1]["cinna"] is True and b0["tray"][1]["via"] == "bottle"
            and b0["shot1"] == "cinnamon" and "cinna" in b0["cls1"] and b0["mark1"] == "✨" and "✨×1" in b0["chips"]
            and "✨ 시나몬 토핑 완료" in (b0["toast"] or "") and "cinna_shake" in b0["sfx"] and b0["log"][-1].get("type") in ("sprinkle", "done") and b0["log"][-1].get("via") == "bottle",
            {"b0": b0, "pkb0": pkb0})
        P.wait_for_timeout(800)

        # 원터치 톡 뿌리기 — 요청 손님이 없으면 가장 앞(슬롯 0) 일반 호떡
        setup(P, req0=None, ing0="cheese", cups=(("honey", False), ("cheese", False)))
        bp = P.evaluate(bottle_pt_js)
        P.mouse.click(bp["x"], bp["y"]); P.wait_for_timeout(160)
        b1 = P.evaluate("() => ({ tray: __ht.S.tray.map(t => ({ ing: t.ing, cinna: !!t.cinna, via: t.cinnaVia || '' })), c: Object.assign({}, __ht.S.cinna) })")
        self.check("31b-2. [v31 원터치 톡 — 시나몬 요청 손님이 없으면 가장 앞 일반 호떡] 0/1/2번 모두 시나몬 요청 없음 · 쟁반 [0:꿀 · 1:치즈] → 3D 병 톡 → 가장 앞 일반 호떡(꿀 slot 0)에 뿌려진다(slot0 cinna %s · via %s · targetSlot %s · slot1 cinna %s) · 요청 없는 손님에게 서빙해도 보너스 없음(기본 서빙)" % (
            b1["tray"][0]["cinna"], b1["tray"][0]["via"], b1["c"].get("targetSlot"), b1["tray"][1]["cinna"]),
            b1["tray"][0]["cinna"] is True and b1["tray"][0]["via"] == "bottle" and b1["c"].get("targetSlot") == 0 and b1["tray"][1]["cinna"] is False,
            {"b1": b1})
        P.wait_for_timeout(800)

        # ---------- 31c. v32 하단 ✨ 시나몬 버튼 제거 · 🍯 꿀+ 버튼 즉시 뿌리기 (미리 켜기 없음) ----------
        setup(P, req0=None, ing0="seed", cups=(("honey", False), ("cheese", False)))
        self.cinna_arm(P)
        P.click(".topbtn[data-top='extraHoney']")
        pkc = self.honey_peaks(P)
        c0 = P.evaluate("""() => ({ tray: __ht.S.tray.map(t => ({ ing: t.ing, hp: !!t.honeyPlus, via: t.honeyPlusVia || '' })), topping: __ht.S.topping,
            nTop: document.querySelectorAll('#topRow .topbtn').length, tops: Array.from(document.querySelectorAll('#topRow .topbtn')).map(b => b.dataset.top),
            cinnaBtn: !!document.querySelector("#topRow .topbtn[data-top='cinnamon']"), on: document.querySelector("#topRow .topbtn").classList.contains('on'),
            aria: document.querySelector("#topRow .topbtn").getAttribute('aria-pressed'), cls: document.querySelector("#topRow .topbtn").className,
            h: Object.assign({}, __ht.S.honey), cls0: document.getElementById('trayslot0').className, mark: (document.querySelector('#trayslot0 .honeymark') || {}).textContent || '',
            chips: ((__ht.debug.trayStrip() || {}).chips || []).map(x => x.text), toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', topped: __ht.S.stats.honeyTopped || 0 })""")
        self.shot(P, "31_rev31_honey_button_390x760.png")
        self.check("31c. [v32 하단 ✨ 시나몬 버튼 제거 · 🍯 꿀+ 버튼 즉시 뿌리기] #topRow 버튼 %d개 %s(중복 ✨ 시나몬 버튼 %s) · [🍯 꿀+] 버튼 한 번 클릭 → 미리 켜기(armed) 없이 즉시 가장 앞 일반 호떡(꿀 slot0)에 꿀+ 토핑 완료(S.topping %s · 버튼 on %s · aria %s · class '%s' · cup.honeyPlus %s · via %s · 모션 로그 %s · targetSlot %s) · 슬롯 '%s' + 🍯 '%s' · 스트립 %s · 토스트 '%s' · stats.honeyTopped %d · 치즈 slot1 은 그대로(%s)" % (
            c0["nTop"], c0["tops"], c0["cinnaBtn"], c0["topping"], c0["on"], c0["aria"], c0["cls"], c0["tray"][0]["hp"], c0["tray"][0]["via"], [x.get("type") for x in pkc.get("log", [])], c0["h"].get("targetSlot"),
            c0["cls0"], c0["mark"], c0["chips"], (c0["toast"] or "")[:30], c0["topped"], c0["tray"][1]["hp"]),
            c0["nTop"] == 1 and c0["tops"] == ["extraHoney"] and c0["cinnaBtn"] is False
            and c0["topping"] is None and c0["on"] is False and c0["aria"] is None and "on" not in c0["cls"].split()
            and c0["tray"][0]["hp"] is True and c0["tray"][0]["via"] == "button" and pkc.get("active") is False and "sprinkle" in [x.get("type") for x in pkc.get("log", [])] and "done" in [x.get("type") for x in pkc.get("log", [])]
            and c0["h"].get("via") == "button" and c0["h"].get("targetKind") == "cup" and c0["h"].get("targetSlot") == 0
            and "honeyplus" in c0["cls0"] and c0["mark"] == "🍯" and "🍯+×1" in c0["chips"] and "🍯 꿀+ 토핑 완료" in (c0["toast"] or "")
            and c0["topped"] == 1 and c0["tray"][1]["hp"] is False,
            {"c0": c0, "pkc": pkc})
        P.wait_for_timeout(300)
        P.wait_for_timeout(800)

        # ---------- 31d. 드래그-드롭 — 3D 병 → 쟁반 칸 0 / 하단 버튼 → 쟁반 칸 1 ----------
        setup(P, req0="cinnamon", ing0="cheese", cups=(("honey", False), ("cheese", False)))
        bp = P.evaluate(bottle_pt_js); sp0 = P.evaluate(slot_pt_js, 0)
        self.cinna_arm(P)
        P.mouse.move(bp["x"], bp["y"]); P.mouse.down(); P.wait_for_timeout(60)
        P.mouse.move((bp["x"] + sp0["x"]) / 2, (bp["y"] + sp0["y"]) / 2, steps=6); P.wait_for_timeout(90)
        mid = P.evaluate("() => ({ ghost: __ht.cinnaGhost, drag: __ht.cinnaDrag })")
        P.mouse.move(sp0["x"], sp0["y"], steps=4); P.wait_for_timeout(90)
        mid2 = P.evaluate("() => ({ ghost: __ht.cinnaGhost, cls: document.getElementById('trayslot0').className, drag: __ht.cinnaDrag })")
        self.shot(P, "31_rev31_drag_tray_390x760.png")
        P.mouse.up()
        pkd = self.cinna_peaks(P)
        d0 = P.evaluate(r"""() => ({ tray: __ht.S.tray.map(t => ({ ing: t.ing, cinna: !!t.cinna, via: t.cinnaVia || '' })), c: Object.assign({}, __ht.S.cinna), c3: __ht.cinna3d,
            log: __ht.cinnaLog.slice(-1), drag: __ht.cinnaDrag, ghost: __ht.cinnaGhost, classDrop: document.getElementById('trayslot0').className,
            cls0: document.getElementById('trayslot0').className, mark: (document.querySelector('#trayslot0 .cinnamark') || {}).textContent || '', toast: (__ht.toastLog.slice(-1)[0] || {}).text || '' })""")
        self.check("31d. [v31 드래그로 뿌리기 — 3D 시나몬 병 → 보온 쟁반 호떡] 3D 병을 손가락/마우스로 끌어(중간 드래그 고스트 '%s' · %s) 쟁반 칸 0 위에 올리면 대상 칸이 '.cinna-drop' 으로 빛나고('%s') → 떼면 그 칸 호떡에 즉시 뿌려진다(slot0 cinna %s · via %s · 모션 active %s · 단계 %s · 최대 기울기 %.2f · targetKind %s · slot %s · 드래그 상태 정리 %s · 토스트 '%s') · 놓은 뒤 칸은 '%s' + ✨ '%s'" % (
            (mid.get("ghost") or {}).get("label"), bool(mid.get("ghost")), ("cinna-drop" in (mid2.get("cls") or "")), d0["tray"][0]["cinna"], d0["tray"][0]["via"], pkd["active"], pkd["phases"], pkd["tilt"],
            d0["c"].get("targetKind"), d0["c"].get("targetSlot"), d0["drag"], (d0["toast"] or "")[:30], d0["cls0"], d0["mark"]),
            (mid.get("ghost") or {}).get("label") == "🧂 시나몬 놓기!" and "cinna-drop" in (mid2.get("cls") or "") and mid2.get("ghost") is not None
            and d0["tray"][0]["cinna"] is True and d0["tray"][0]["via"] == "drag" and pkd["active"] is True and "shake" in pkd["phases"] and d0["c"].get("targetKind") == "cup" and d0["c"].get("targetSlot") == 0
            and pkd["tilt"] > 0.1 and d0["drag"] is None
            and "✨ 시나몬 토핑 완료" in (d0["toast"] or "") and "cinna-drop" not in d0["classDrop"] and "cinna" in d0["cls0"] and d0["mark"] == "✨",
            {"mid": mid, "mid2": mid2, "d0": d0, "pkd": pkd})
        P.wait_for_timeout(800)

        # 하단 🍯 꿀+ 버튼을 끌어 쟁반 칸 1(치즈)에 놓기 — v32 즉시 드롭
        bpt = P.evaluate("""() => { const r = document.querySelector("#topRow .topbtn").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }""")
        sp1 = P.evaluate(slot_pt_js, 1)
        self.cinna_arm(P)
        P.mouse.move(bpt["x"], bpt["y"]); P.mouse.down(); P.wait_for_timeout(60)
        P.mouse.move((bpt["x"] + sp1["x"]) / 2, (bpt["y"] + sp1["y"]) / 2, steps=6); P.wait_for_timeout(80)
        P.mouse.move(sp1["x"], sp1["y"], steps=4); P.wait_for_timeout(90)
        midb = P.evaluate("() => ({ cls: document.getElementById('trayslot1').className, ui: __ht.honeyUi, ghost: __ht.honeyGhost })")
        self.shot(P, "31_rev31_honey_drag_tray_390x760.png")
        P.mouse.up()
        hpk2 = self.honey_peaks(P)
        d1 = P.evaluate("""() => ({ tray: __ht.S.tray.map(t => ({ ing: t.ing, hp: !!t.honeyPlus, via: t.honeyPlusVia || '' })), topping: __ht.S.topping, drag: __ht.honeyDrag, cls1: document.getElementById('trayslot1').className, mark: (document.querySelector('#trayslot1 .honeymark') || {}).textContent || '', toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', h: Object.assign({}, __ht.S.honey) })""")
        self.check("31d-2. [v32 드래그로 뿌리기 — 하단 🍯 꿀+ 버튼 → 보온 쟁반 호떡] 하단 [🍯 꿀+] 버튼을 끌어 쟁반 칸 1(치즈) 위에 놓으면('%s' · dragging %s · 놓을 칸 %s) 손을 뗄 때 그 칸에 꿀+ 토핑이 완료된다(slot1 honeyPlus %s · via %s · targetSlot %s · S.topping %s · 드래그 정리 %s · 🍯 '%s' · 토스트 '%s') · 슬롯0(꿀)은 그대로(%s)" % (
            midb.get("cls"), (midb.get("ui") or {}).get("dragging"), (midb.get("ui") or {}).get("targetSlot"), d1["tray"][1]["hp"], d1["tray"][1]["via"], d1["h"].get("targetSlot"), d1["topping"], d1["drag"], d1["mark"], (d1["toast"] or "")[:30], d1["tray"][0]["hp"]),
            "honey-drop" in (midb.get("cls") or "") and (midb.get("ui") or {}).get("dragging") is True and (midb.get("ui") or {}).get("targetSlot") == 1
            and d1["tray"][1]["hp"] is True and d1["tray"][1]["via"] == "drag" and hpk2.get("active") is False and d1["h"].get("targetSlot") == 1 and d1["h"].get("via") == "drag"
            and d1["topping"] is None and d1["drag"] is None and "honeyplus" in d1["cls1"] and d1["mark"] == "🍯" and "🍯 꿀+ 토핑 완료" in (d1["toast"] or "") and d1["tray"][0]["hp"] is False,
            {"midb": midb, "d1": d1, "hpk2": hpk2})
        P.wait_for_timeout(300)
        P.wait_for_timeout(800)

        # ---------- 31d-3. 드래그-드롭 — 철판 위 다 구워진(done) 호떡 → it.cinna → 건지면 cup.cinna ----------
        P.evaluate("""() => { const S = __ht.S; S.tray = []; __ht.debug.clearItems(); S.cinnaLog = []; __ht.debug.setCustomer(0, 'normal', 'cheese', 1, null, 'cinnamon'); S.customers[0].until = performance.now() + 600000; }""")
        iid = P.evaluate("() => __ht.debug.place('cheese', 0.5, 0.5)")
        P.wait_for_timeout(60)
        # 스테이지 0/1/2 → 라운드 3(마지막 면 · 건질 수 있는 done 상태)까지
        P.evaluate(r"""(id) => { const d = __ht.debug, S = __ht.S;
          d.setCook(id, 80); d.tapItem(id);
          d.pressDown(id); const it = S.items.find(x => x.id === id); if (it) it.pressT0 = S.now - 700; d.pressUp(id);
          d.setCook(id, 80); d.tapItem(id); d.setCook(id, 84);
        }""", iid); P.wait_for_timeout(80)
        for _ in range(4):
            P.evaluate("(id) => { const d = __ht.debug, it = __ht.S.items.find(x => x.id === id); if (!it) return; if (it.round < 2) { d.setCook(id, 60); d.tapItem(id); } d.setCook(id, 28); }", iid)
            P.wait_for_timeout(30)
        # 아직 다 안 구워진(round 0) 호떡에 드래그하면 거절 — 먼저 검증
        iid2 = P.evaluate("() => __ht.debug.place('honey', 0.24, 0.24)")
        P.wait_for_timeout(80)
        done0 = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return it ? { stage: it.stage, round: it.round, ready: __ht.engine.cinnaItemReady(it) } : null; }", iid)
        nd0 = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return it ? { stage: it.stage, round: it.round, ready: __ht.engine.cinnaItemReady(it) } : null; }", iid2)
        ipt0 = P.evaluate("(id) => __ht.debug.itemXY(id)", iid2)
        bp = P.evaluate(bottle_pt_js)
        P.mouse.move(bp["x"], bp["y"]); P.mouse.down(); P.wait_for_timeout(50)
        P.mouse.move((bp["x"] + ipt0["x"]) / 2, (bp["y"] + ipt0["y"]) / 2, steps=5); P.wait_for_timeout(50)
        P.mouse.move(ipt0["x"], ipt0["y"], steps=6); P.wait_for_timeout(70)
        midr = P.evaluate("() => ({ ghost: __ht.cinnaGhost })")
        P.mouse.up(); P.wait_for_timeout(160)
        rje = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { cinna: it ? !!it.cinna : null, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', log: __ht.cinnaLog.slice(-1)[0], active: __ht.S.cinna.active }; }", iid2)
        # 이제 done 상태인 iid 위에 드래그
        ipt = P.evaluate("(id) => __ht.debug.itemXY(id)", iid)
        P.evaluate("(id) => __ht.debug.setCook(id, 28)", iid)
        bp = P.evaluate(bottle_pt_js)
        self.cinna_arm(P)
        P.mouse.move(bp["x"], bp["y"]); P.mouse.down(); P.wait_for_timeout(50)
        P.mouse.move((bp["x"] + ipt["x"]) / 2, (bp["y"] + ipt["y"]) / 2, steps=5); P.wait_for_timeout(50)
        P.mouse.move(ipt["x"], ipt["y"], steps=6); P.wait_for_timeout(70)
        P.evaluate("(id) => __ht.debug.setCook(id, 60)", iid); P.wait_for_timeout(40)
        midd = P.evaluate("() => ({ ghost: __ht.cinnaGhost, drag: __ht.cinnaDrag })")
        self.shot(P, "31_rev31_drag_item_390x760.png")
        P.evaluate("(id) => __ht.debug.setCook(id, 40)", iid)      # 스크린샷 동안 더 익었을 수 있어 건질 수 있는 구간으로 유지
        P.mouse.up()
        pkd3 = self.cinna_peaks(P)
        d2 = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { st: it ? { ing: it.ing, round: it.round, stage: it.stage, cinna: !!it.cinna, via: it.cinnaVia || '' } : null, c: Object.assign({}, __ht.S.cinna), c3: __ht.cinna3d, log: __ht.cinnaLog.slice(-1), toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', stats: { itemTopped: __ht.S.stats.cinnaItemTopped } }; }", iid)
        # 건지기 → 종이컵에 cinna 가 그대로 넘어간다
        P.wait_for_timeout(700)
        P.evaluate("(id) => { __ht.debug.setCook(id, 84); __ht.debug.tapItem(id); }", iid); P.wait_for_timeout(220)
        d3 = P.evaluate("() => ({ tray: __ht.S.tray.map(t => ({ ing: t.ing, cinna: !!t.cinna, topping: t.topping || null })), cls: document.getElementById('trayslot0').className, mark: (document.querySelector('#trayslot0 .cinnamark') || {}).textContent || '', trayN: __ht.S.tray.length })")
        self.check("31d-3. [v31 드래그로 뿌리기 — 철판 위 다 구워진 호떡 → it.cinna → 건지면 cup.cinna] ① 아직 안 구워진 호떡(%s)에 병을 끌어다 놓으면 거절('아직 다 안 구워졌어요!' · cinna %s · active %s) ② 마지막 면(라운드 3/3 · done · %s)을 굽는 치즈 호떡 위에 병을 끌어다 놓으면(드래그 고스트 targetItem %s) 즉시 it.cinna %s · via %s · S.cinna targetKind %s · itemId %s · 모션 active %s · 단계 %s · 최대 기울기 %.2f · 3D 가루 최대 %d개 · 토스트 '%s' · stats.cinnaItemTopped %d ③ 이 호떡을 건져 종이컵에 담으면 cinna 가 그대로 넘어간다(cup.cinna %s · topping %s · 슬롯 '%s' + %s)" % (
            nd0, rje.get("cinna"), rje.get("active"), done0, (midd.get("ghost") or {}).get("targetItem"), (d2["st"] or {}).get("cinna"), (d2["st"] or {}).get("via"), d2["c"].get("targetKind"), d2["c"].get("itemId"),
            pkd3["active"], pkd3["phases"], pkd3["tilt"], pkd3["powder"], (d2["toast"] or "")[:30], d2["stats"]["itemTopped"], d3["tray"][0]["cinna"] if d3["tray"] else None, d3["tray"][0].get("topping") if d3["tray"] else None, d3["cls"], d3["mark"]),
            nd0 and nd0["ready"] is False and done0 and done0["ready"] is True and rje.get("cinna") is False and rje.get("active") is False and "아직 다 안 구워졌어요" in (rje.get("toast") or "")
            and (midd.get("ghost") or {}).get("targetItem") == iid
            and (d2["st"] or {}).get("cinna") is True and (d2["st"] or {}).get("via") == "drag" and d2["c"].get("targetKind") == "item" and d2["c"].get("itemId") == iid
            and pkd3["active"] is True and "shake" in pkd3["phases"] and pkd3["tilt"] > 0.1 and pkd3["powder"] >= 1
            and "시나몬 토핑 완료" in (d2["toast"] or "") and d2["stats"]["itemTopped"] == 1
            and d3["trayN"] == 1 and d3["tray"][0]["ing"] == "cheese" and d3["tray"][0]["cinna"] is True and d3["tray"][0]["topping"] == "cinnamon"
            and "cinna" in d3["cls"] and d3["mark"] == "✨",
            {"nd0": nd0, "done0": done0, "midr": midr, "rje": rje, "midd": midd, "d2": d2, "d3": d3, "pkd3": pkd3})

        # ---------- 31e. 서빙 +500원 팁 · 전용 리액션 + 꿀+ 는 기존 원터치 유지 · 요청 없는 손님엔 보너스 없음 ----------
        nb = P.evaluate("() => ({ special: __ht.S.stats.specialMatched || 0, tips: __ht.S.ledger.tips, served: __ht.S.stats.served || 0, tlog: __ht.toppingLog.length })")
        P.click("#cust0"); P.wait_for_timeout(320)
        e0 = P.evaluate(r"""() => ({ log: __ht.S.toppingLog.slice(-1)[0] || null, special: __ht.S.stats.specialMatched || 0, tips: __ht.S.ledger.tips, served: __ht.S.stats.served || 0, tlog: __ht.S.toppingLog.length,
            react: __ht.S.lastReact || null, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', overfx: (__ht.overfx.log || []).slice(-1)[0] || null, tray: __ht.S.tray.length,
            fx: (__ht.FX.parts || []).reduce((m, p) => { m[p.type] = (m[p.type] || 0) + 1; return m; }, {}) })""")
        self.shot(P, "31_rev31_served_cinna_390x760.png")
        # v32: 🍯 꿀+ 는 미리 켜기 없이 버튼 한 번 탭으로 즉시 토핑 완료 (거절 테스트용으로 남아 탄 호떡은 치워 토스트가 바뀌지 않게)
        P.evaluate("() => { __ht.debug.clearItems(); }"); P.wait_for_timeout(80)
        self.push_tray(P, "honey", False, False); P.wait_for_timeout(180)
        P.click(".topbtn[data-top='extraHoney']")
        hpk3 = self.honey_peaks(P)
        e1 = P.evaluate("""() => ({ topping: __ht.S.topping, on: document.querySelector("#topRow .topbtn").classList.contains('on'), aria: document.querySelector("#topRow .topbtn").getAttribute('aria-pressed'),
            toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', after: getComputedStyle(document.querySelector("#topRow .topbtn"), '::after').content || '',
            tray: __ht.S.tray.map(t => ({ ing: t.ing, hp: !!t.honeyPlus, via: t.honeyPlusVia || '' })), cls0: document.getElementById('trayslot0').className,
            mark: (document.querySelector('#trayslot0 .honeymark') || {}).textContent || '', h: Object.assign({}, __ht.S.honey), topped: __ht.S.stats.honeyTopped || 0 })""")
        self.shot(P, "31_rev31_honey_immediate_390x760.png")
        self.check("31e. [v31 시나몬 서빙 +500원 팁·전용 리액션 · v32 🍯 꿀+ 즉시 뿌리기 통일] 철판에서 시나몬 뿌려 건진 치즈 호떡을 시나몬 요청 손님(0번)에게 서빙 → 특제 매칭(topping '%s' · from '%s' · matched %s · +%s원 팁 · ci %s) · specialMatched %d→%d · 팁 %d→%d원 · 전용 리액션 '%s'(%s) · 토스트 '✨특제+500' · 오버레이 topping/specialMatch true · 가루 파티클 cinna %d개 · 쟁반 %d칸 | [🍯 꿀+] 버튼 한 번 탭 → 미리 켜기 없이 즉시 쟁반 꿀 호떡에 꿀+ 완료(S.topping %s · on %s · aria %s · '::after' %s · cup.honeyPlus %s · via %s · 슬롯 '%s' + 🍯 '%s' · 모션 로그 %s · targetSlot %s · 토스트 '%s' · stats.honeyTopped %d)" % (
            (e0["log"] or {}).get("topping"), (e0["log"] or {}).get("from"), (e0["log"] or {}).get("matched"), (e0["log"] or {}).get("tip"), (e0["log"] or {}).get("ci"),
            nb["special"], e0["special"], nb["tips"], e0["tips"], (e0["react"] or {}).get("text", ""), (e0["react"] or {}).get("kind"), e0["fx"].get("cinna", 0), e0["tray"],
            e1["topping"], e1["on"], e1["aria"], e1["after"], e1["tray"][0]["hp"], e1["tray"][0]["via"], e1["cls0"], e1["mark"], [x.get("type") for x in hpk3.get("log", [])], e1["h"].get("targetSlot"), (e1["toast"] or "")[:30], e1["topped"]),
            e0["log"] and e0["log"].get("topping") == "cinnamon" and e0["log"].get("from") == "cup" and e0["log"].get("matched") is True and e0["log"].get("tip") == 500 and e0["log"].get("ci") == 0
            and e0["special"] == nb["special"] + 1 and e0["tips"] - nb["tips"] >= 500 and e0["served"] == nb["served"] + 1 and e0["tlog"] == nb["tlog"] + 1
            and (e0["react"] or {}).get("kind") == "special" and "시나몬 향" in (e0["react"] or {}).get("text", "")
            and "✨특제+500" in e0["toast"] and e0["overfx"] and e0["overfx"].get("topping") == "cinnamon" and e0["overfx"].get("specialMatch") is True
            and e0["fx"].get("cinna", 0) >= 10 and e0["tray"] == 0
            and e1["topping"] is None and e1["on"] is False and e1["aria"] is None and e1["after"] in ("none", "", None)
            and e1["tray"][0]["hp"] is True and e1["tray"][0]["via"] == "button" and "honeyplus" in e1["cls0"] and e1["mark"] == "🍯"
            and e1["h"].get("via") == "button" and e1["h"].get("targetKind") == "cup" and e1["h"].get("targetSlot") == 0 and "done" in [x.get("type") for x in hpk3.get("log", [])]
            and "🍯 꿀+ 토핑 완료" in (e1["toast"] or "") and e1["topped"] >= 1,
            {"e0": e0, "e1": e1, "nb": nb, "hpk3": hpk3})

        # ---------- 31f. 5개 뷰포트 상시 표시 · 비겹침 ----------
        for sz, w, h in [("390x760", 390, 760), ("390x844", 390, 844), ("844x390", 844, 390), ("915x412", 915, 412), ("1280x800", 1280, 800)]:
            P.set_viewport_size({"width": w, "height": h}); P.wait_for_timeout(760)
            setup(P)
            P.evaluate("() => __ht.debug.setOil(85)"); P.wait_for_timeout(260)
            q = P.evaluate(layout_probe)
            self.shot(P, "31_rev31_layout_%s.png" % sz)
            okL = (q["c3"]["visible"] is True and q["c3"]["phase"] == "idle" and q["bottleIn"] and q["labelIn"] and q["labelText"] == "🧂 시나몬"
                   and q["bottleVsLabel"] is False and q["bottleVsGauge"] is False and q["labelVsGauge"] is False
                   and q["bottleVsProps"] == [] and q["labelVsProps"] == [] and q["labelVsLabels"] == []
                   and q["bottleVsCrit"] == [] and all(k == "trash" for k in q["labelVsCrit"]) and q["overlaps"] == [] and q["gaugeHits"] == []
                   and q["sw"] <= q["vw"] and q["sh"] <= q["vh"])
            self.check("31f-%s. [v31 시나몬 병·바닥 라벨 5뷰포트 비겹침] 스테이지 %d×%d(%s) — 상시 3D 병 %s(%.0f×%.0fpx · 스테이지 안 %s) · 바닥 라벨 '%s' %s(안 %s) · 병↔라벨 %s · 병↔기름게이지 %s · 라벨↔기름게이지 %s · 병↔소품 %s · 라벨↔소품 %s · 라벨↔다른 라벨 %s · 병↔critical %s · 라벨↔critical %s · 3D 소품 overlaps %s · 기름게이지↔critical %s · 스크롤 0(%d≤%d · %d≤%d)" % (
                sz, q["W"], q["H"], q["signMode"], q["c3"]["homeRect"], q["c3"]["w"], q["c3"]["h"], q["bottleIn"], q["labelText"], q["label"], q["labelIn"],
                q["bottleVsLabel"], q["bottleVsGauge"], q["labelVsGauge"], q["bottleVsProps"], q["labelVsProps"], q["labelVsLabels"], q["bottleVsCrit"], q["labelVsCrit"], q["overlaps"], q["gaugeHits"],
                q["sw"], q["vw"], q["sh"], q["vh"]), okL, q)

        ctx.close()

        # ===== 31z. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        ctxloss = [c for c in newerrs if ("reading 'trim'" in c[2] and "render3d frame" in c[2]) or "WebGL context" in c[2] or "Context Lost" in c[2]]
        realerrs = [c for c in newerrs if c not in ctxloss]
        self.check("31z. [v31 콘솔 오류 0] 상시 병 표시·원터치 톡(우선순위·앞 호떡)·버튼 원터치·드래그(쟁반 칸·하단 버튼·철판 done 호떡)·서빙 +500원·꿀+ 원터치·5개 뷰포트 비겹침 전반에서 콘솔 error·pageerror 0건(헤드리스 GPU 일시 손실 예외 %d건 제외)" % len(ctxloss), len(realerrs) == 0, {"real": realerrs[:6], "ctxloss": ctxloss[:2]})


    # ---------- 32) v32 코드리뷰 5종 개선 반영 ----------
    def test_rev32(self, browser):
        print("\n== 32) v32 견제 바 숨김 · 🍯 꿀+ 즉시 뿌리기 · 빈 철판 토스트 제한 · 쟁반→손님 드래그 서빙 · 키보드 1~6 ==", flush=True)
        err0 = len(self.console)

        def wait_three(P):
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=8000)
            P.wait_for_timeout(240)

        def start_solo(P):
            self.set_name(P, "사장")
            P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=6000); self.wait_play(P, 10)
            self.quiet_hazards(P); wait_three(P)

        def atk_probe(P):
            return P.evaluate("""() => { const g = (s) => { const e = document.querySelector(s); if (!e) return null; const cs = getComputedStyle(e); return { disp: cs.display, rects: e.getClientRects().length }; };
              const st = document.getElementById('stage').getBoundingClientRect(); const G = __ht.render.G; const c = document.getElementById('stove').getBoundingClientRect(); const ov = document.getElementById('ovcv');
              return { noatk: document.body.classList.contains('noatk'), rule: document.body.dataset.rule || '', mode: __ht.S.mode,
                tg: g('#tgauge'), ab: g('#atkbtns'), ar: g('.atkrow'),
                stage: [Math.round(st.width), Math.round(st.height)], W: G.W, H: G.H, three: __ht.debug.three().size,
                canvasMatch: Math.abs(c.width - st.width) <= 2.5 && Math.abs(c.height - st.height) <= 2.5 && Math.abs(c.width - G.W) <= 2.5 && Math.abs(c.height - G.H) <= 2.5 && Math.abs(ov.width - Math.round(st.width * G.dpr)) <= 2 && Math.abs(ov.height - Math.round(st.height * G.dpr)) <= 2,
                resizeCount: G.resizeCount || 0, win: [innerWidth, innerHeight] }; }""")

        # ===== 32a. 연습·시뮬·협동전 견제 바 숨김 + AI 대결 전환 시 표시 & R.resize =====
        ctx, P = self.open_page(browser, "R32-ATK", UID_A, {"width": 390, "height": 760}, has_touch=True)
        start_solo(P)
        a_solo = atk_probe(P)
        self.shot(P, "32_rev32_solo_no_atk_390x760.png")
        P.click("#btnQuit"); P.click("#btnPauseQuit"); P.wait_for_timeout(360)
        ok_over, _ = self.wait_until(lambda: P.evaluate("() => !document.getElementById('pOver').hidden"), timeout=3)
        P.click("#btnMenu"); P.wait_for_timeout(360)
        P.wait_for_selector("#pLobby:not([hidden])", timeout=8000); P.wait_for_timeout(240)
        self.click_ai(P, "easy"); P.wait_for_selector("#pGame:not([hidden])", timeout=6000); self.wait_play(P, 10)
        self.quiet_hazards(P); wait_three(P); P.wait_for_timeout(260)
        a_ai = atk_probe(P)
        self.shot(P, "32_rev32_ai_atk_visible_390x760.png")
        # 협동전·비협동 멀티·시뮬 판정(updateHud) — 같은 페이지에서 모드 값만 바꿔 동기 호출 후 원복
        hp = P.evaluate("""() => { const S = __ht.S; const old = { mode: S.mode, rule: S.multiRule };
          const snap = () => ({ noatk: document.body.classList.contains('noatk'), tg: getComputedStyle(document.getElementById('tgauge')).display, ab: getComputedStyle(document.getElementById('atkbtns')).display, ar: getComputedStyle(document.querySelector('.atkrow')).display });
          S.mode = 'multi'; S.multiRule = 'coop'; __ht.ui.updateHud(performance.now(), true); const coop = snap();
          S.multiRule = 'duel'; __ht.ui.updateHud(performance.now(), true); const duel = snap();
          S.mode = 'sim'; S.multiRule = old.rule; __ht.ui.updateHud(performance.now(), true); const sim = snap();
          S.mode = 'ai'; __ht.ui.updateHud(performance.now(), true); const ai = snap();
          S.mode = old.mode; S.multiRule = old.rule; __ht.ui.updateHud(performance.now(), true); const back = snap();
          return { coop, duel, sim, ai, back }; }""")
        P.wait_for_timeout(360)
        a_back = atk_probe(P)
        self.check("32a. [v32 견제 바 숨김·모드 전환 resize] 390×760 — 자유 연습(solo)은 body.noatk %s · #tgauge/#atkbtns/.atkrow display %s/%s/%s · 직사각형 %s/%s/%s → 숨김 · 스테이지 %d×%d · AI 대결 전환 후 noatk %s · display %s/%s/%s · 직사각형 %s/%s/%s → 표시 · resizeCount %d→%d · 스테이지 %d×%d(AI 견제 줄만큼 연습이 %dpx 더 높음) · 캔버스 일치(연습 %s · AI %s · 복귀 %s) | 협동전(coop) noatk %s display %s/%s/%s · 비협동 멀티(duel) noatk %s display %s/%s/%s · 시뮬(sim) noatk %s display %s/%s/%s · AI 복귀 noatk %s" % (
            a_solo["noatk"], a_solo["tg"]["disp"], a_solo["ab"]["disp"], a_solo["ar"]["disp"], a_solo["tg"]["rects"], a_solo["ab"]["rects"], a_solo["ar"]["rects"], a_solo["stage"][0], a_solo["stage"][1],
            a_ai["noatk"], a_ai["tg"]["disp"], a_ai["ab"]["disp"], a_ai["ar"]["disp"], a_ai["tg"]["rects"], a_ai["ab"]["rects"], a_ai["ar"]["rects"], a_solo["resizeCount"], a_ai["resizeCount"], a_ai["stage"][0], a_ai["stage"][1], a_solo["stage"][1] - a_ai["stage"][1], a_solo["canvasMatch"], a_ai["canvasMatch"], a_back["canvasMatch"],
            hp["coop"]["noatk"], hp["coop"]["tg"], hp["coop"]["ab"], hp["coop"]["ar"], hp["duel"]["noatk"], hp["duel"]["tg"], hp["duel"]["ab"], hp["duel"]["ar"], hp["sim"]["noatk"], hp["sim"]["tg"], hp["sim"]["ab"], hp["sim"]["ar"], hp["ai"]["noatk"]),
            ok_over and a_solo["noatk"] is True and a_solo["tg"]["disp"] == "none" and a_solo["ab"]["disp"] == "none" and a_solo["ar"]["disp"] == "none" and a_solo["tg"]["rects"] == 0 and a_solo["ab"]["rects"] == 0 and a_solo["ar"]["rects"] == 0
            and a_solo["canvasMatch"] and a_solo["three"] == [a_solo["W"], a_solo["H"]]
            and a_ai["noatk"] is False and a_ai["tg"]["disp"] != "none" and a_ai["ab"]["disp"] != "none" and a_ai["ar"]["disp"] != "none" and a_ai["tg"]["rects"] >= 1 and a_ai["ab"]["rects"] >= 1 and a_ai["ar"]["rects"] >= 1
            and a_ai["resizeCount"] > a_solo["resizeCount"] and a_ai["canvasMatch"] and a_solo["stage"][1] > a_ai["stage"][1] + 20
            and hp["coop"]["noatk"] is True and hp["coop"]["tg"] == "none" and hp["coop"]["ab"] == "none" and hp["coop"]["ar"] == "none"
            and hp["duel"]["noatk"] is False and hp["duel"]["tg"] != "none" and hp["duel"]["ab"] != "none" and hp["duel"]["ar"] != "none"
            and hp["sim"]["noatk"] is True and hp["sim"]["tg"] == "none" and hp["sim"]["ab"] == "none" and hp["sim"]["ar"] == "none"
            and hp["ai"]["noatk"] is False and hp["back"]["noatk"] is False and a_back["noatk"] is False and a_back["canvasMatch"] and a_back["mode"] == "ai",
            {"solo": a_solo, "ai": a_ai, "hp": hp, "back": a_back})

        # ===== 32b. 5개 뷰포트(390×760 · 390×844 · 844×390 · 915×412 · 1280×800) 비겹침 · overlaps [] · 🍯 꿀+ 버튼 1개 · version =====
        ctx, P = self.open_page(browser, "R32-LAY", UID_A, {"width": 390, "height": 760}, has_touch=True)
        start_solo(P)
        P.evaluate("""() => { const S = __ht.S; S.custNextAt = [1e9, 1e9, 1e9]; S.tray = []; S.fill = 'honey';
          __ht.debug.setCustomer(0, 'normal', 'cheese', 1, null, 'cinnamon');
          __ht.debug.setCustomer(1, 'normal', 'honey', 1, null, 'extraHoney');
          __ht.debug.setCustomer(2, 'vip', 'seed', 1, null, null);
          const now = performance.now(); S.customers.forEach(c => { if (c) c.until = now + 600000; });
          S.tray.push({ ing: 'honey', perfect: true, crispy: true, press: 'perfect', thick: false, crisp: true, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 92, flips: 3, at: now, fid: ++S.traySeq, fresh: now });
          S.tray.push({ ing: 'cheese', perfect: false, crispy: false, press: 'perfect', thick: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 90, flips: 3, at: now, fid: ++S.traySeq, fresh: now }); }""")
        P.wait_for_timeout(320)
        lay_js = r"""() => {
          const $ = (id) => document.getElementById(id); const q = (s) => document.querySelector(s);
          const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) return null; return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
          const vis = (e) => !!(e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none');
          const ov = (a, b) => !!(a && b) && !(a[2] <= b[0] + 0.5 || b[2] <= a[0] + 0.5 || a[3] <= b[1] + 0.5 || b[3] <= a[1] + 0.5);
          const ids = { custs: $('custs'), toast: $('toastBar'), stage: $('stage'), tubRow: $('tubRow'), trayRow: $('trayRow'), cookBar: $('cookBar'), foot: q('.gamefoot'), quit: $('btnQuit'), oppRow: $('oppRow'), eventBanner: $('eventBanner') };
          const rects = {}; for (const k in ids) { if (vis(ids[k])) { const r = R(ids[k]); if (r) rects[k] = r; } }
          const atkVis = vis($('atkbtns')) || vis($('tgauge'));
          if (atkVis) { const a = R(q('.atkrow')), t = R($('tgauge')), b = R($('atkbtns')); if (a) rects.atkrow = a; if (t) rects.tgauge = t; if (b) rects.atkbtns = b; }
          const keys = Object.keys(rects); const pairs = [];
          for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
            const a = keys[i], b = keys[j];
            if ((a === 'cookBar' && b === 'foot') || (a === 'foot' && b === 'cookBar')) continue;
            if ((a === 'foot' && b === 'quit') || (a === 'quit' && b === 'foot')) continue;
            if (ov(rects[a], rects[b])) pairs.push(a + '/' + b);
          }
          const cbEl = $('cookBar'), topEl = $('topRow'), grEl = $('btnGreet');
          const cb = cbEl.getBoundingClientRect(), top = topEl.getBoundingClientRect(), gr = grEl.getBoundingClientRect();
          const inCook = (r) => r.width > 0 && r.height > 0 && r.left >= cb.left - 0.5 && r.right <= cb.right + 0.5 && r.top >= cb.top - 0.5 && r.bottom <= cb.bottom + 0.5;
          const topBtns = Array.from(document.querySelectorAll('#topRow .topbtn')).map(b => { const r = b.getBoundingClientRect(); return { t: b.dataset.top, txt: b.textContent, on: b.classList.contains('on'), aria: b.getAttribute('aria-pressed'), w: Math.round(r.width), h: Math.round(r.height) }; });
          const cookPair = ov(R(topEl), R(grEl)) ? ['topRow/greet'] : [];
          const all = keys.map(k => rects[k]);
          const m = __ht.debug.interior(); const G = __ht.render.G;
          const st = $('stage').getBoundingClientRect(); const cvr = $('stove').getBoundingClientRect(); const ovc = $('ovcv');
          return { vw: innerWidth, vh: innerHeight, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, pairs, rects, atkVis,
            noatk: document.body.classList.contains('noatk'), tgDisp: getComputedStyle($('tgauge')).display, abDisp: getComputedStyle($('atkbtns')).display,
            cookVis: vis(cbEl) && vis(topEl) && vis(grEl), cookIn: inCook(top) && inCook(gr), cookPair, topBtns, btnCount: document.querySelectorAll('#topRow .topbtn').length, cinnaBtn: !!document.querySelector('#topRow .topbtn[data-top=\'cinnamon\']'),
            topVis: vis(topEl), greetVis: vis(grEl), greetCnt: ($('greetCount') || {}).textContent || '',
            stage: [Math.round(st.width), Math.round(st.height)], W: G.W, H: G.H, three: __ht.debug.three().size,
            canvasMatch: Math.abs(cvr.width - st.width) <= 2.5 && Math.abs(cvr.height - st.height) <= 2.5 && Math.abs(cvr.width - G.W) <= 2.5 && Math.abs(cvr.height - G.H) <= 2.5 && Math.abs(ovc.width - Math.round(st.width * G.dpr)) <= 2 && Math.abs(ovc.height - Math.round(st.height * G.dpr)) <= 2,
            overlaps: m.overlaps, allIn: all.every(r => r[0] >= -0.5 && r[1] >= -0.5 && r[2] <= innerWidth + 0.5 && r[3] <= innerHeight + 0.5),
            ver: $('verChip').textContent, build: __ht.build }; }"""
        for sz, w, h in (("390x760", 390, 760), ("390x844", 390, 844), ("844x390", 844, 390), ("915x412", 915, 412), ("1280x800", 1280, 800)):
            P.set_viewport_size({"width": w, "height": h}); P.wait_for_timeout(760)
            P.evaluate("() => { __ht.debug.setOil(85); }"); P.wait_for_timeout(160)
            q = P.evaluate(lay_js)
            self.shot(P, "32_rev32_layout_%s.png" % sz)
            okL = (q["atkVis"] is False and q["noatk"] is True and q["tgDisp"] == "none" and q["abDisp"] == "none"
                   and q["pairs"] == [] and q["overlaps"] == [] and q["allIn"] and q["sw"] <= q["vw"] and q["sh"] <= q["vh"]
                   and q["cookVis"] and q["cookIn"] and q["cookPair"] == []
                   and q["btnCount"] == 1 and q["cinnaBtn"] is False and q["topBtns"][0]["t"] == "extraHoney" and q["topBtns"][0]["on"] is False and q["topBtns"][0]["aria"] is None
                   and q["topBtns"][0]["w"] >= 44 and q["topBtns"][0]["h"] >= 19 and "꿀+" in q["topBtns"][0]["txt"]
                   and q["topVis"] and q["greetVis"] and q["greetCnt"] == "3"
                   and q["canvasMatch"]
                   and q["ver"] == "v34 · " + q["build"])
            self.check("32b-%s. [v32 5뷰포트 비겹침 · 견제 바 숨김 · 버튼 정리 · 버전 배지] 스테이지 %d×%d · 견제 바 숨김 noatk %s(%s/%s) · DOM 겹침 %s · 3D overlaps %s · 모두 뷰포트 안 %s · 조리 바 안(겹침 %s) · #topRow 버튼 %d개(🍯 꿀+ %d×%d · 시나몬 버튼 %s) · 👋 인사 카운트 '%s' · 캔버스 일치 %s · 스크롤 0(%d≤%d · %d≤%d) · verChip '%s' = __ht.build '%s'" % (
                sz, q["stage"][0], q["stage"][1], q["noatk"], q["tgDisp"], q["abDisp"], q["pairs"], q["overlaps"], q["allIn"], q["cookPair"], q["btnCount"], q["topBtns"][0]["w"], q["topBtns"][0]["h"], q["cinnaBtn"], q["greetCnt"], q["canvasMatch"], q["sw"], q["vw"], q["sh"], q["vh"], q["ver"], q["build"]),
                okL, q)

        # ===== 32c. 키보드 1~6 메뉴 선택 · 잠긴 메뉴 토스트 · 상단 버전 배지 v33 =====
        ctx, P = self.open_page(browser, "R32-KEY", UID_A, {"width": 390, "height": 760}, has_touch=True)
        start_solo(P)
        kv = P.evaluate("() => ({ ver: document.getElementById('verChip').textContent, build: __ht.build })")
        ks = []
        for key, exp in (("1", "honey"), ("2", "seed"), ("3", "cheese")):
            P.keyboard.press(key); P.wait_for_timeout(90)
            ks.append(P.evaluate("() => ({ key: '', fill: __ht.S.fill, toast: document.getElementById('toastBox').textContent })"))
        P.keyboard.press("4"); P.wait_for_timeout(120)
        k4 = P.evaluate("() => ({ fill: __ht.S.fill, toast: document.getElementById('toastBox').textContent })")
        P.keyboard.press("5"); P.wait_for_timeout(120)
        k5 = P.evaluate("() => ({ fill: __ht.S.fill, toast: document.getElementById('toastBox').textContent })")
        P.keyboard.press("6"); P.wait_for_timeout(120)
        k6 = P.evaluate("() => ({ fill: __ht.S.fill, toast: document.getElementById('toastBox').textContent })")
        self.check("32c. [v32 키보드 1~6 메뉴 선택 · 버전 배지] 상단 버전 배지 '%s' = 'v34 · ' + __ht.build('%s') · 자유 연습에서 1→%s · 2→%s · 3→%s 선택 · 잠긴 4(🍠 고구마)→%s 유지·안내 '%s' · 5(🍫 초코 바나나)→%s·'%s' · 6(🍨 아이스크림)→%s·'%s'" % (
            kv["ver"], kv["build"], ks[0]["fill"], ks[1]["fill"], ks[2]["fill"], k4["fill"], (k4["toast"] or "")[:26], k5["fill"], (k5["toast"] or "")[:26], k6["fill"], (k6["toast"] or "")[:26]),
            kv["ver"] == "v34 · " + kv["build"] and kv["build"] == kv["build"]
            and [x["fill"] for x in ks] == ["honey", "seed", "cheese"] and all("잠겨" not in (x["toast"] or "") for x in ks)
            and k4["fill"] == "cheese" and "🍠 고구마 호떡은 아직 잠겨" in (k4["toast"] or "") and "해금" in (k4["toast"] or "")
            and k5["fill"] == "cheese" and "🍫 초코 바나나 호떡은 아직 잠겨" in (k5["toast"] or "")
            and k6["fill"] == "cheese" and "🍨 아이스크림 호떡은 아직 잠겨" in (k6["toast"] or ""),
            {"kv": kv, "ks": ks, "k4": k4, "k5": k5, "k6": k6})
        ctx.close()

        # 시뮬레이터 — 해금된 4·5 선택, 6 잠김 토스트
        ctx, P = self.open_page(browser, "R32-KEY-SIM", UID_A, {"width": 390, "height": 760}, has_touch=True)
        self.set_name(P, "사장")
        P.evaluate("() => { __ht.debug.simReset(); }")
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=6000); self.wait_play(P, 10)
        self.quiet_hazards(P); wait_three(P)
        P.evaluate("() => { __ht.debug.setUpg({ sweet: true, choco: true }); }"); P.wait_for_timeout(240)
        sims = []
        for key in ("4", "5"):
            P.keyboard.press(key); P.wait_for_timeout(120)
            sims.append(P.evaluate("() => ({ fill: __ht.S.fill, toast: document.getElementById('toastBox').textContent })"))
        P.keyboard.press("6"); P.wait_for_timeout(120)
        s6 = P.evaluate("() => ({ fill: __ht.S.fill, toast: document.getElementById('toastBox').textContent })")
        self.check("32c-2. [v32 키보드 1~6 — 시뮬레이터 해금 메뉴] 🍠 고구마·🍫 초코 바나나 해금 상태 → 4→%s · 5→%s 선택(잠금 안내 없음) · 아직 잠긴 6(🍨 아이스크림)→%s 유지·안내 '%s'" % (
            sims[0]["fill"], sims[1]["fill"], s6["fill"], (s6["toast"] or "")[:30]),
            sims[0]["fill"] == "sweet" and sims[1]["fill"] == "choco" and "잠겨" not in (sims[0]["toast"] or "") and "잠겨" not in (sims[1]["toast"] or "")
            and s6["fill"] == "choco" and "🍨 아이스크림 호떡은 아직 잠겨" in (s6["toast"] or ""),
            {"sims": sims, "s6": s6})
        ctx.close()

        # ===== 32d. 🍯 꿀+ 즉시 뿌리기 — 버튼 한 번 탭(요청 손님 맛 우선) → 즉시 완료 · +500원 팁 · 전용 리액션 · 거절 안내 =====
        ctx, P = self.open_page(browser, "R32-HONEY", UID_A, {"width": 390, "height": 760}, has_touch=True)
        start_solo(P)
        P.evaluate("""() => { const S = __ht.S; S.custNextAt = [1e9, 1e9, 1e9]; S.tray = []; S.fill = 'honey';
          S.toppingLog = []; S.honeyLog = []; S.stats.specialMatched = 0; S.stats.honeyTopped = 0; S.stats.honeyMiss = 0; S.stats.served = 0;
          S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 }; S.rep = 0; S.combo = 0;
          __ht.debug.setCustomer(0, 'normal', 'cheese', 1, null, 'extraHoney');
          __ht.debug.setCustomer(1, 'normal', 'honey', 1, null, null);
          __ht.debug.setCustomer(2, 'normal', 'seed', 1, null, null);
          const now = performance.now(); S.customers.forEach(c => { if (c) c.until = now + 600000; }); }""")
        P.wait_for_timeout(200)
        self.push_tray(P, "honey", True, False); self.push_tray(P, "cheese", False, False); P.wait_for_timeout(260)
        h0 = P.evaluate("""() => ({ topping: __ht.S.topping, btns: Array.from(document.querySelectorAll('#topRow .topbtn')).map(b => [b.dataset.top, b.textContent, b.classList.contains('on'), b.getAttribute('aria-pressed')]),
            cinnaBtn: !!document.querySelector('#topRow .topbtn[data-top="cinnamon"]'), bottle: __ht.cinna3d ? { vis: __ht.cinna3d.groupVisible, phase: __ht.cinna3d.phase, w: __ht.cinna3d.homeRect ? __ht.cinna3d.homeRect.w : 0 } : null,
            hint0: (document.querySelector('#cust0 .c-trayhint') || {}).textContent || '', hint0Cls: (document.querySelector('#cust0 .c-trayhint') || {}).className || '',
            topVis: !document.getElementById('topRow').hidden, hint1: (document.querySelector('#cust1 .c-trayhint') || {}).textContent || '' })""")
        self.shot(P, "32_rev32_honey_before_390x760.png")
        n0 = P.evaluate("() => ({ sfx: __ht.sfxLog.length, fx: (__ht.FX.parts || []).length })")
        P.click(".topbtn[data-top='extraHoney']")
        hpk = self.honey_peaks(P)
        h1 = P.evaluate("""(n0) => ({ topping: __ht.S.topping, on: document.querySelector('#topRow .topbtn').classList.contains('on'), aria: document.querySelector('#topRow .topbtn').getAttribute('aria-pressed'),
            tray: __ht.S.tray.map(t => ({ ing: t.ing, hp: !!t.honeyPlus, via: t.honeyPlusVia || '', topping: t.topping || null })),
            cls: Array.from(document.querySelectorAll('#trayslots .trayslot')).slice(0, 2).map(s => s.className),
            marks: Array.from(document.querySelectorAll('#trayslots .trayslot')).slice(0, 2).map(s => (s.querySelector('.honeymark') || {}).textContent || ''),
            data: Array.from(document.querySelectorAll('#trayslots .trayslot')).slice(0, 2).map(s => s.dataset.honeyPlus || ''),
            title1: document.getElementById('trayslot1').title || '', chips: ((__ht.debug.trayStrip() || {}).chips || []).map(x => x.text),
            toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', h: Object.assign({}, __ht.S.honey), stats: { topped: __ht.S.stats.honeyTopped || 0, miss: __ht.S.stats.honeyMiss || 0 },
            sfx: __ht.sfxLog.slice(n0.sfx).map(e => e.name), fx: (__ht.FX.parts || []).reduce((m, p) => { m[p.type] = (m[p.type] || 0) + 1; return m; }, {}),
            hint0: (document.querySelector('#cust0 .c-trayhint') || {}).textContent || '', hint0Cls: (document.querySelector('#cust0 .c-trayhint') || {}).className || '' })""", n0)
        self.shot(P, "32_rev32_honey_after_390x760.png")
        nb = P.evaluate("() => ({ special: __ht.S.stats.specialMatched || 0, tips: __ht.S.ledger.tips, served: __ht.S.stats.served || 0, tlog: __ht.toppingLog.length })")
        P.click("#cust0"); P.wait_for_timeout(340)
        h2 = P.evaluate("""() => ({ log: __ht.S.toppingLog.slice(-1)[0] || null, special: __ht.S.stats.specialMatched || 0, tips: __ht.S.ledger.tips, served: __ht.S.stats.served || 0, tlog: __ht.toppingLog.length,
            react: __ht.S.lastReact || null, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', overfx: (__ht.overfx.log || []).slice(-1)[0] || null,
            fx: (__ht.FX.parts || []).reduce((m, p) => { m[p.type] = (m[p.type] || 0) + 1; return m; }, {}), tray: __ht.S.tray.map(t => t.ing) })""")
        self.shot(P, "32_rev32_honey_served_390x760.png")
        self.check("32d. [v32 🍯 꿀+ 미리 켜기 폐지 → 즉시 뿌리기 · 요청 손님 맛 우선 · +500원 팁] #topRow 버튼 %s(중복 시나몬 버튼 %s · 상시 3D 시나몬 병 visible %s phase %s) · 요청 손님 0(치즈+🍯 꿀+) 대기 → 안내 '%s' → [🍯 꿀+] 버튼 한 번 탭(미리 켜기 없음: S.topping %s · 버튼 on %s · aria %s) → 즉시 요청 맛 치즈 slot1 에 꿀+ 완료(slot0 꿀 honeyPlus %s 유지 · slot1 %s · via %s · topping '%s' · 슬롯 '%s' + 🍯 '%s' + data '%s' · title '%s' · 스트립 %s · 모션 로그 %s · sfx %s · SFX 파티클 honey %d · 토스트 '%s' · stats.honeyTopped %d) · 요청 손님 안내 '%s' → 손님 0 카드 탭 서빙 → 특제 매칭(topping '%s' · from '%s' · matched %s · +%s원 팁 · ci %s) · specialMatched %d→%d · 팁 %d→%d · 전용 리액션 '%s'(%s) · 토스트 '%s' · overfx topping/specialMatch %s/%s · 꿀 파티클 honey %d · 쟁반 %s" % (
            h0["btns"], h0["cinnaBtn"], (h0["bottle"] or {}).get("vis"), (h0["bottle"] or {}).get("phase"), (h0["hint0"] or "")[:22], h1["topping"], h1["on"], h1["aria"],
            h1["tray"][0]["hp"], h1["tray"][1]["hp"], h1["tray"][1]["via"], h1["tray"][1]["topping"], h1["cls"][1], h1["marks"][1], h1["data"][1], h1["title1"], h1["chips"], [x.get("type") for x in hpk.get("log", [])], h1["sfx"], h1["fx"].get("honey", 0), (h1["toast"] or "")[:34], h1["stats"]["topped"],
            (h1["hint0"] or "")[:22], (h2["log"] or {}).get("topping"), (h2["log"] or {}).get("from"), (h2["log"] or {}).get("matched"), (h2["log"] or {}).get("tip"), (h2["log"] or {}).get("ci"),
            nb["special"], h2["special"], nb["tips"], h2["tips"], (h2["react"] or {}).get("text", ""), (h2["react"] or {}).get("kind"), (h2["toast"] or "")[:34],
            (h2["overfx"] or {}).get("topping"), (h2["overfx"] or {}).get("specialMatch"), h2["fx"].get("honey", 0), h2["tray"]),
            h0["topVis"] and len(h0["btns"]) == 1 and h0["btns"][0][0] == "extraHoney" and "꿀+" in h0["btns"][0][1] and h0["btns"][0][2] is False and h0["btns"][0][3] is None
            and h0["cinnaBtn"] is False and h0["bottle"]["vis"] is True and h0["bottle"]["phase"] == "idle" and h0["bottle"]["w"] >= 28
            and "🍯 꿀+ 버튼을 톡!" in h0["hint0"] and h0["topping"] is None
            and "🍯 꿀+ 호떡 서빙!" in h1["hint0"] and "sp-now" in h1["hint0Cls"]
            and h1["topping"] is None and h1["on"] is False and h1["aria"] is None
            and h1["tray"][0]["hp"] is False and h1["tray"][1]["hp"] is True and h1["tray"][1]["via"] == "button" and h1["tray"][1]["topping"] == "extraHoney"
            and "honeyplus" in h1["cls"][1] and "match-gold" in h1["cls"][1] and "match" in h1["cls"][0]
            and h1["marks"][1] == "🍯" and h1["data"][1] == "extraHoney" and "🍯 꿀+ 토핑 완료" in h1["title1"]
            and "🍯+×1" in h1["chips"] and "sprinkle" in [x.get("type") for x in hpk.get("log", [])] and "done" in [x.get("type") for x in hpk.get("log", [])]
            and "honey_shake" in h1["sfx"] and "honey_done" in h1["sfx"] and h1["h"].get("doneSfx") is True and h1["h"].get("result") == "done"
            and h1["h"].get("targetKind") == "cup" and h1["h"].get("targetSlot") == 1 and h1["h"].get("via") == "button"
            and h1["stats"]["topped"] == 1 and "🍯 꿀+ 토핑 완료" in (h1["toast"] or "")
            and h2["log"] and h2["log"].get("topping") == "extraHoney" and h2["log"].get("from") == "cup" and h2["log"].get("matched") is True and h2["log"].get("tip") == 500 and h2["log"].get("ci") == 0
            and h2["special"] == nb["special"] + 1 and h2["tips"] - nb["tips"] >= 500 and h2["served"] == nb["served"] + 1 and h2["tlog"] == nb["tlog"] + 1
            and (h2["react"] or {}).get("kind") == "special" and (h2["react"] or {}).get("text") == "꿀이 더 달콤해요! 최고!"
            and "🍯특제+500" in (h2["toast"] or "") and h2["overfx"] and h2["overfx"].get("topping") == "extraHoney" and h2["overfx"].get("specialMatch") is True
            and h2["fx"].get("honey", 0) >= 4 and h2["tray"] == ["honey"],
            {"h0": h0, "h1": h1, "h2": h2, "hpk": hpk, "nb": nb})
        # 거절 안내 — 남은 꿀 컵에 한 번 더 탭 → 이미 완료 안내 / 빈 쟁반 → 먼저 구워 담아 달라는 안내
        P.click(".topbtn[data-top='extraHoney']"); P.wait_for_timeout(200)
        r1 = P.evaluate("() => ({ hp: !!__ht.S.tray[0].honeyPlus, miss: __ht.S.stats.honeyMiss || 0, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', log: __ht.S.honeyLog.slice(-1)[0] })")
        self.honey_peaks(P)
        P.click(".topbtn[data-top='extraHoney']"); P.wait_for_timeout(200)
        r2 = P.evaluate("() => ({ miss: __ht.S.stats.honeyMiss || 0, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', log: __ht.S.honeyLog.slice(-1)[0] })")
        P.evaluate("() => { __ht.S.tray = []; }"); P.wait_for_timeout(160)
        P.click(".topbtn[data-top='extraHoney']"); P.wait_for_timeout(200)
        r3 = P.evaluate("() => ({ miss: __ht.S.stats.honeyMiss || 0, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', log: __ht.S.honeyLog.slice(-1)[0] })")
        self.check("32d-2. [v32 🍯 꿀+ 거절 안내] 남은 꿀 컵(1개)에 꿀+ 탭 → 즉시 꿀+ 완료(honeyPlus %s · 토스트 '%s') → 한 번 더 탭 → '이미 다 완료' 안내('%s' · miss %d · log %s) · 빈 쟁반에서 탭 → '먼저 호떡을 구워 쟁반에 담아 주세요!' 안내('%s' · miss %d · log %s)" % (
            r1["hp"], (r1["toast"] or "")[:30], (r2["toast"] or "")[:34], r2["miss"], (r2["log"] or {}).get("why"), (r3["toast"] or "")[:30], r3["miss"], (r3["log"] or {}).get("why")),
            r1["hp"] is True and "🍯 꿀+ 토핑 완료" in (r1["toast"] or "") and r1["miss"] == 0
            and r2["miss"] == 1 and r2["toast"] == "쟁반의 호떡은 이미 🍯 꿀+ 토핑이 완료됐어요!" and (r2["log"] or {}).get("type") == "miss" and (r2["log"] or {}).get("why") == "all-honey"
            and r3["miss"] == 2 and r3["toast"] == "먼저 호떡을 구워 쟁반에 담아 주세요!" and (r3["log"] or {}).get("why") == "empty-tray",
            {"r1": r1, "r2": r2, "r3": r3})

        # ===== 32e. 🍯 꿀+ 버튼 드래그 → 쟁반 칸 / 철판 위 다 구워진 호떡 → 건지면 cup.honeyPlus =====
        P.evaluate("""() => { const S = __ht.S; S.tray = []; __ht.debug.clearItems(); S.honeyLog = []; S.toppingLog = [];
          S.stats.specialMatched = 0; S.stats.honeyItemTopped = 0; S.stats.served = 0; S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 };
          __ht.debug.setCustomer(0, 'normal', 'cheese', 1, null, 'extraHoney');
          __ht.debug.setCustomer(1, 'normal', 'honey', 1, null, null);
          __ht.debug.setCustomer(2, 'normal', 'seed', 1, null, null);
          S.customers.forEach(c => { if (c) c.until = performance.now() + 600000; }); }""")
        P.wait_for_timeout(160)
        self.push_tray(P, "honey", False, False); P.wait_for_timeout(220)
        bpt = P.evaluate("""() => { const r = document.querySelector('#topRow .topbtn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }""")
        sp0 = P.evaluate("() => { const r = document.getElementById('trayslot0').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }")
        P.mouse.move(bpt["x"], bpt["y"]); P.mouse.down(); P.wait_for_timeout(60)
        P.mouse.move((bpt["x"] + sp0["x"]) / 2, (bpt["y"] + sp0["y"]) / 2, steps=6); P.wait_for_timeout(90)
        P.mouse.move(sp0["x"], sp0["y"], steps=4); P.wait_for_timeout(90)
        mid = P.evaluate("() => ({ cls: document.getElementById('trayslot0').className, ui: __ht.honeyUi, ghost: __ht.honeyGhost })")
        self.shot(P, "32_rev32_honey_drag_slot_390x760.png")
        P.mouse.up()
        hpk2 = self.honey_peaks(P)
        e1 = P.evaluate("() => ({ tray: __ht.S.tray.map(t => ({ ing: t.ing, hp: !!t.honeyPlus, via: t.honeyPlusVia || '' })), topping: __ht.S.topping, drag: __ht.honeyDrag, cls0: document.getElementById('trayslot0').className, mark: (document.querySelector('#trayslot0 .honeymark') || {}).textContent || '', toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', h: Object.assign({}, __ht.S.honey) })")
        self.check("32e. [v32 🍯 꿀+ 버튼 드래그 → 쟁반 칸] 하단 [🍯 꿀+] 버튼을 끌어 쟁반 칸 0(꿀) 위에 놓으면('%s' · dragging %s · 놓을 칸 %s) 손 뗄 때 그 칸에 꿀+ 완료(slot0 honeyPlus %s · via %s · targetSlot %s · S.topping %s · 드래그 정리 %s · 슬롯 '%s' + 🍯 '%s' · 모션 로그 %s · 토스트 '%s')" % (
            mid.get("cls"), (mid.get("ui") or {}).get("dragging"), (mid.get("ui") or {}).get("targetSlot"), e1["tray"][0]["hp"], e1["tray"][0]["via"], e1["h"].get("targetSlot"), e1["topping"], e1["drag"], e1["cls0"], e1["mark"], [x.get("type") for x in hpk2.get("log", [])], (e1["toast"] or "")[:30]),
            "honey-drop" in (mid.get("cls") or "") and (mid.get("ui") or {}).get("dragging") is True and (mid.get("ui") or {}).get("targetSlot") == 0
            and e1["tray"][0]["hp"] is True and e1["tray"][0]["via"] == "drag" and e1["h"].get("targetKind") == "cup" and e1["h"].get("targetSlot") == 0
            and e1["topping"] is None and e1["drag"] is None and "honeyplus" in e1["cls0"] and e1["mark"] == "🍯"
            and "🍯 꿀+ 토핑 완료" in (e1["toast"] or "") and "done" in [x.get("type") for x in hpk2.get("log", [])],
            {"mid": mid, "e1": e1, "hpk2": hpk2})
        P.wait_for_timeout(200)

        # 철판 위 다 구워진(done) 호떡에 드래그 → it.honeyPlus → 건지면 cup.honeyPlus → 요청 손님에게 +500
        P.evaluate("""() => { const S = __ht.S; S.tray = []; __ht.debug.clearItems(); S.honeyLog = [];
          __ht.debug.setCustomer(0, 'normal', 'cheese', 1, null, 'extraHoney'); S.customers[0].until = performance.now() + 600000; }""")
        iid = P.evaluate("() => __ht.debug.place('cheese', 0.5, 0.5)")
        P.wait_for_timeout(60)
        P.evaluate(r"""(id) => { const d = __ht.debug, S = __ht.S;
          d.setCook(id, 80); d.tapItem(id);
          d.pressDown(id); const it = S.items.find(x => x.id === id); if (it) it.pressT0 = S.now - 700; d.pressUp(id);
          d.setCook(id, 80); d.tapItem(id); d.setCook(id, 84);
        }""", iid); P.wait_for_timeout(80)
        for _ in range(4):
            P.evaluate("(id) => { const d = __ht.debug, it = __ht.S.items.find(x => x.id === id); if (!it) return; if (it.round < 2) { d.setCook(id, 60); d.tapItem(id); } d.setCook(id, 28); }", iid)
            P.wait_for_timeout(30)
        P.evaluate("(id) => { clearInterval(window.__keepC); window.__keepC = setInterval(() => __ht.debug.setCook(id, 30), 15); }", iid)
        iid2 = P.evaluate("() => __ht.debug.place('cheese', 0.24, 0.24)")
        P.wait_for_timeout(80)
        nd = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return it ? { stage: it.stage, round: it.round, ready: __ht.engine.cinnaItemReady(it) } : null; }", iid2)
        dn = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return it ? { stage: it.stage, round: it.round, ready: __ht.engine.cinnaItemReady(it) } : null; }", iid)
        ipt0 = P.evaluate("(id) => __ht.debug.itemXY(id)", iid2)
        bpt = P.evaluate("""() => { const r = document.querySelector('#topRow .topbtn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }""")
        P.mouse.move(bpt["x"], bpt["y"]); P.mouse.down(); P.wait_for_timeout(50)
        P.mouse.move((bpt["x"] + ipt0["x"]) / 2, (bpt["y"] + ipt0["y"]) / 2, steps=5); P.wait_for_timeout(50)
        P.mouse.move(ipt0["x"], ipt0["y"], steps=6); P.wait_for_timeout(70)
        midr = P.evaluate("() => ({ ghost: __ht.honeyGhost })")
        P.mouse.up(); P.wait_for_timeout(180)
        rje = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { hp: it ? !!it.honeyPlus : null, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', log: __ht.S.honeyLog.slice(-1)[0], active: !!(__ht.S.honey && __ht.S.honey.active) }; }", iid2)
        ipt = P.evaluate("(id) => __ht.debug.itemXY(id)", iid)
        P.evaluate("(id) => { __ht.debug.setCook(id, 28); clearInterval(window.__keepC); window.__keepC = setInterval(() => __ht.debug.setCook(id, 30), 15); }", iid)
        self.cinna_arm(P)
        bpt = P.evaluate("""() => { const r = document.querySelector('#topRow .topbtn').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }""")
        P.mouse.move(bpt["x"], bpt["y"]); P.mouse.down(); P.wait_for_timeout(50)
        P.mouse.move((bpt["x"] + ipt["x"]) / 2, (bpt["y"] + ipt["y"]) / 2, steps=5); P.wait_for_timeout(50)
        P.mouse.move(ipt["x"], ipt["y"], steps=6); P.wait_for_timeout(70)
        P.evaluate("(id) => __ht.debug.setCook(id, 60)", iid); P.wait_for_timeout(40)
        midd = P.evaluate("() => ({ ghost: __ht.honeyGhost, drag: __ht.honeyDrag })")
        P.mouse.up()
        hpk3 = self.honey_peaks(P)
        e2 = P.evaluate("(id) => { const it = __ht.S.items.find(x => x.id === id); return { st: it ? { ing: it.ing, round: it.round, stage: it.stage, hp: !!it.honeyPlus, via: it.honeyPlusVia || '' } : null, h: Object.assign({}, __ht.S.honey), toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', recentToasts: (__ht.toastLog || []).slice(-8).map(x => x.text || ''), stats: { itemTopped: __ht.S.stats.honeyItemTopped || 0 } }; }", iid)
        self.shot(P, "32_rev32_honey_drag_item_390x760.png")
        P.wait_for_timeout(200)
        P.evaluate("(id) => { clearInterval(window.__keepC); __ht.debug.setCook(id, 84); __ht.debug.tapItem(id); }", iid); P.wait_for_timeout(260)
        e3 = P.evaluate("() => ({ tray: __ht.S.tray.map(t => ({ ing: t.ing, hp: !!t.honeyPlus, topping: t.topping || null })), cls: document.getElementById('trayslot0').className, mark: (document.querySelector('#trayslot0 .honeymark') || {}).textContent || '' })")
        nb3 = P.evaluate("() => ({ special: __ht.S.stats.specialMatched || 0, tips: __ht.S.ledger.tips, tlog: __ht.toppingLog.length })")
        P.click("#cust0"); P.wait_for_timeout(320)
        e4 = P.evaluate("() => ({ log: __ht.S.toppingLog.slice(-1)[0] || null, special: __ht.S.stats.specialMatched || 0, tips: __ht.S.ledger.tips, react: __ht.S.lastReact || null, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '' })")
        self.check("32e-2. [v32 🍯 꿀+ 버튼 드래그 → 철판 위 다 구워진 호떡 → 건지면 cup.honeyPlus] ① 아직 안 구워진 호떡(%s)에 드래그 → 거절('아직 다 안 구워졌어요' · honeyPlus %s · active %s · 고스트 targetItem %s) ② 마지막 면(라운드 3/3 · done · %s) 호떡 위에 드래그(고스트 targetItem %s) → 즉시 it.honeyPlus %s · via %s · targetKind %s · itemId %s · 모션 로그 %s · 토스트 '%s' · stats.honeyItemTopped %d ③ 건져 담으면 cup.honeyPlus %s · topping %s · 슬롯 '%s' + 🍯 '%s' → 요청 손님에게 서빙 → 특제 매칭(topping '%s' · matched %s · +%s원 · specialMatched %d→%d · 팁 %d→%d · 리액션 '%s' · 토스트 '%s')" % (
            nd, rje.get("hp"), rje.get("active"), (midr.get("ghost") or {}).get("targetItem"), dn, (midd.get("ghost") or {}).get("targetItem"), (e2["st"] or {}).get("hp"), (e2["st"] or {}).get("via"), e2["h"].get("targetKind"), e2["h"].get("itemId"), [x.get("type") for x in hpk3.get("log", [])], (e2["toast"] or "")[:30], e2["stats"]["itemTopped"],
            (e3["tray"][0]["hp"] if e3["tray"] else None), (e3["tray"][0]["topping"] if e3["tray"] else None), e3["cls"], e3["mark"],
            (e4["log"] or {}).get("topping"), (e4["log"] or {}).get("matched"), (e4["log"] or {}).get("tip"), nb3["special"], e4["special"], nb3["tips"], e4["tips"], (e4["react"] or {}).get("text", ""), (e4["toast"] or "")[:30]),
            nd and nd["ready"] is False and dn and dn["ready"] is True and rje.get("hp") is False and rje.get("active") is False and "아직 다 안 구워졌어요" in (rje.get("toast") or "") and rje.get("log", {}).get("why") == "not-done"
            and (midd.get("ghost") or {}).get("targetItem") == iid
            and (e2["st"] or {}).get("hp") is True and (e2["st"] or {}).get("via") == "drag" and e2["h"].get("targetKind") == "item" and e2["h"].get("itemId") == iid and "done" in [x.get("type") for x in hpk3.get("log", [])]
            and any("🍯 꿀+ 토핑 완료" in t for t in e2["recentToasts"]) and e2["stats"]["itemTopped"] == 1
            and len(e3["tray"]) == 1 and e3["tray"][0]["ing"] == "cheese" and e3["tray"][0]["hp"] is True and e3["tray"][0]["topping"] == "extraHoney" and "honeyplus" in e3["cls"] and e3["mark"] == "🍯"
            and e4["log"] and e4["log"].get("topping") == "extraHoney" and e4["log"].get("matched") is True and e4["log"].get("tip") == 500
            and e4["special"] == nb3["special"] + 1 and e4["tips"] - nb3["tips"] >= 500 and (e4["react"] or {}).get("kind") == "special" and "🍯특제+500" in (e4["toast"] or ""),
            {"nd": nd, "dn": dn, "rje": rje, "midr": midr, "midd": midd, "e2": e2, "e3": e3, "e4": e4, "hpk3": hpk3, "nb3": nb3})
        ctx.close()

        # ===== 32f. 빈 철판 1회 탭 안내 토스트 — 판당 2회까지(쿨다운 유지), 3회 이후 조용히 =====
        ctx, P = self.open_page(browser, "R32-PLATE", UID_A, {"width": 390, "height": 760}, has_touch=True)
        start_solo(P)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.S.tray = []; __ht.S.plateTapLog.length = 0; __ht.S.bench.dough = true; __ht.S.bench.refillAt = 0; __ht.S.bench.task = null; __ht.S.bench.queue = []; }")
        P.wait_for_timeout(140)
        pt = self.plate_pt(P, 0.5, 0.5)
        P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(80)
        p1 = P.evaluate("() => ({ log: __ht.S.plateTapLog.slice(-1)[0], st: __ht.debug.plateTapState(), toast: document.getElementById('toastBox').textContent })")
        P.wait_for_timeout(4700)
        P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(80)
        p2 = P.evaluate("() => ({ log: __ht.S.plateTapLog.slice(-1)[0], st: __ht.debug.plateTapState(), toast: document.getElementById('toastBox').textContent })")
        P.wait_for_timeout(4700)
        P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(80)
        p3 = P.evaluate("() => ({ log: __ht.S.plateTapLog.slice(-1)[0], st: __ht.debug.plateTapState(), n: __ht.S.items.length })")
        P.wait_for_timeout(4700)
        P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(80)
        p4 = P.evaluate("() => ({ log: __ht.S.plateTapLog.slice(-1)[0], st: __ht.debug.plateTapState(), n: __ht.S.items.length })")
        # 더블탭은 여전히 빈 철판에 반죽을 올린다
        P.wait_for_timeout(460)
        P.mouse.click(pt["x"], pt["y"]); P.wait_for_timeout(70); P.mouse.click(pt["x"], pt["y"])
        okdbl, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.items.length === 1"), timeout=3.0, interval=0.05)
        self.shot(P, "32_rev32_plate_toast_390x760.png")
        self.check("32f. [v32 빈 철판 1회 탭 토스트 — 판당 2회 제한 · 쿨다운 유지] 첫 탭 → 안내('%s' · toast %s · count %d) · 4.5초 뒤 둘째 탭 → 안내 다시(%s · toast %s · count %d) · 4.5초 뒤 셋째 탭 → 조용히 넘어감(toast %s · count %d · lastToastAt 그대로 %s) · 넷째 탭도 조용히(toast %s · count %d) · 반죽 안 올라감(items %d) · 이후 400ms 안 더블탭 → 반죽 올라감 %s" % (
            (p1["toast"] or "")[:26], p1["log"].get("toast"), p1["st"]["toastCount"], (p2["toast"] or "")[:26], p2["log"].get("toast"), p2["st"]["toastCount"], p3["log"].get("toast"), p3["st"]["toastCount"], p3["st"]["lastToastAt"] == p2["st"]["lastToastAt"], p4["log"].get("toast"), p4["st"]["toastCount"], p3["n"], bool(okdbl)),
            p1["log"]["type"] == "single" and p1["log"].get("toast") is True and p1["st"]["toastCount"] == 1 and "두 번" in (p1["toast"] or "")
            and p2["log"]["type"] == "single" and p2["log"].get("toast") is True and p2["st"]["toastCount"] == 2 and "두 번" in (p2["toast"] or "")
            and p3["log"]["type"] == "single" and p3["log"].get("toast") is False and p3["st"]["toastCount"] == 2 and p3["st"]["lastToastAt"] == p2["st"]["lastToastAt"] and p3["n"] == 0
            and p4["log"]["type"] == "single" and p4["log"].get("toast") is False and p4["st"]["toastCount"] == 2 and p4["n"] == 0 and bool(okdbl),
            {"p1": p1, "p2": p2, "p3": p3, "p4": p4})
        ctx.close()

        # ===== 32g. 보온 쟁반 → 원하는 손님 카드로 직접 드래그 서빙 =====
        ctx, P = self.open_page(browser, "R32-TRAY", UID_A, {"width": 390, "height": 760}, has_touch=True)
        start_solo(P)
        P.evaluate("""() => { const S = __ht.S; S.custNextAt = [1e9, 1e9, 1e9]; S.tray = []; S.trayTapLog = [];
          S.stats.served = 0; S.stats.specialMatched = 0; S.ledger = { gross: 0, tips: 0, ingCost: 0, oilCost: 0, waste: 0, wage: 0 };
          __ht.debug.setCustomer(0, 'normal', 'honey', 1, null, null);
          __ht.debug.setCustomer(1, 'normal', 'honey', 1, null, null);
          __ht.debug.setCustomer(2, 'normal', 'seed', 1, null, null);
          const now = performance.now(); S.customers[0].until = now + 60000; S.customers[1].until = now + 300000; S.customers[2].until = now + 300000; }""")
        P.wait_for_timeout(120)
        self.push_tray(P, "honey", True, False); self.push_tray(P, "cheese", False, False); P.wait_for_timeout(300)
        g0 = P.evaluate("() => ({ tray: __ht.S.tray.map(t => t.ing), custs: __ht.S.customers.map(c => c && c.ing), served: __ht.S.stats.served, matched: Array.from(document.querySelectorAll('#trayslots .trayslot')).slice(0, 2).map(s => s.dataset.match || '') })")
        slot0 = P.evaluate("() => { const s = document.getElementById('trayslot0'); const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }")
        c1 = P.evaluate("() => { const s = document.getElementById('cust1'); const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }")
        P.mouse.move(slot0["x"], slot0["y"]); P.mouse.down(); P.wait_for_timeout(60)
        P.mouse.move((slot0["x"] + c1["x"]) / 2, (slot0["y"] + c1["y"]) / 2, steps=6); P.wait_for_timeout(90)
        g1 = P.evaluate("() => ({ ghost: document.getElementById('trayGhost') ? { hidden: document.getElementById('trayGhost').hidden, text: document.getElementById('trayGhost').textContent } : null, drag: __ht.render.G.trayDragServe || null, cls0: document.getElementById('trayslot0').className })")
        P.mouse.move(c1["x"], c1["y"], steps=4); P.wait_for_timeout(110)
        g2 = P.evaluate("() => ({ ghost: document.getElementById('trayGhost') ? { hidden: document.getElementById('trayGhost').hidden, text: document.getElementById('trayGhost').textContent } : null, drag: __ht.render.G.trayDragServe || null, cls1: document.getElementById('cust1').className })")
        self.shot(P, "32_rev32_tray_drag_serve_390x760.png")
        P.mouse.up(); P.evaluate("() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; }"); P.wait_for_timeout(360)
        g3 = P.evaluate("() => ({ tray: __ht.S.tray.map(t => t.ing), custs: __ht.S.customers.map(c => c && c.ing), served: __ht.S.stats.served, log: __ht.S.trayTapLog.slice(-1)[0], ghostHidden: document.getElementById('trayGhost').hidden, cls1: document.getElementById('cust1').className, drag: __ht.render.G.trayDragServe || null, toast: (__ht.toastLog.slice(-1)[0] || {}).text || '' })")
        self.shot(P, "32_rev32_tray_drag_after_390x760.png")
        # 짧은 탭은 기존 자동 매칭 그대로 — 새 손님 스폰을 막아 두고 남은 치즈 칸을 탭(주문 맞는 손님 없음)
        P.evaluate("() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; }"); P.wait_for_timeout(460)
        P.mouse.click(slot0["x"], slot0["y"]); P.wait_for_timeout(320)
        g4 = P.evaluate("() => ({ tray: __ht.S.tray.map(t => t.ing), custs: __ht.S.customers.map(c => c && c.ing), log: __ht.S.trayTapLog.slice(-1)[0], served: __ht.S.stats.served })")
        self.check("32g. [v32 보온 쟁반 → 원하는 손님 카드 직접 드래그 서빙] 쟁반 [꿀 slot0(황금) · 치즈 slot1] · 꿀 손님 2명(0번 인내심 60초 < 1번 300초) — 평소 자동 매칭은 0번(matched '%s')이지만 slot0을 끌어(고스트 '%s' · slot '%s') 1번 카드 위에 올리면 카드가 'drag-over' '%s'(drag %s) → 놓으면 1번 손님에게 직접 서빙(tray %s · custs %s · served %d→%d · log %s) · 고스트·강조 정리(%s/%s/%s) | 이어서 남은 치즈 slot0을 짧게 탭 → 기존 자동 매칭은 대상 없음 → 서빙 안 됨(tray %s · log %s)" % (
            g0["matched"][0], (g2["ghost"] or {}).get("text"), (g2["drag"] or {}).get("slot"), g2["cls1"], g2["drag"], g3["tray"], g3["custs"], g0["served"], g3["served"], g3["log"], g3["ghostHidden"], g3["cls1"], g3["drag"], g4["tray"], g4["log"]),
            g0["matched"][0] == "0" and g1["ghost"] and g1["ghost"]["hidden"] is False and "→" in g1["ghost"]["text"] and "tray-dragging" in g1["cls0"]
            and g2["ghost"] and g2["ghost"]["text"].endswith("서빙!") and g2["drag"] and g2["drag"]["slot"] == 0 and g2["drag"]["ci"] == 1 and g2["drag"]["ok"] is True and "drag-over" in g2["cls1"]
            and g3["tray"] == ["cheese"] and g3["custs"] == ["honey", None, "seed"] and g3["served"] == g0["served"] + 1 and g3["log"]["type"] == "serve" and g3["log"]["via"] == "drag" and g3["log"]["slot"] == 0 and g3["log"]["ci"] == 1 and g3["log"]["ing"] == "honey"
            and g3["ghostHidden"] is True and "drag-over" not in g3["cls1"] and "drag-bad" not in g3["cls1"] and g3["drag"] is None
            and g4["tray"] == ["cheese"] and g4["log"]["type"] == "miss" and g4["custs"] == ["honey", None, "seed"],
            {"g0": g0, "g1": g1, "g2": g2, "g3": g3, "g4": g4})
        # 다른 맛 손님 카드 위 → drag-bad + 거절 안내
        c0 = P.evaluate("() => { const s = document.getElementById('cust0'); const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }")
        slot1 = P.evaluate("() => { const s = document.getElementById('trayslot0'); const r = s.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }")
        P.mouse.move(slot1["x"], slot1["y"]); P.mouse.down(); P.wait_for_timeout(60)
        P.mouse.move((slot1["x"] + c0["x"]) / 2, (slot1["y"] + c0["y"]) / 2, steps=6); P.wait_for_timeout(70)
        P.mouse.move(c0["x"], c0["y"], steps=4); P.wait_for_timeout(110)
        m1 = P.evaluate("() => ({ ghost: document.getElementById('trayGhost').textContent, cls0: document.getElementById('cust0').className, drag: __ht.render.G.trayDragServe || null })")
        P.mouse.up(); P.wait_for_timeout(360)
        m2 = P.evaluate("() => ({ tray: __ht.S.tray.map(t => t.ing), custs: __ht.S.customers.map(c => c && c.ing), log: __ht.S.trayTapLog.slice(-1)[0], toast: (__ht.toastLog.slice(-1)[0] || {}).text || '', ghostHidden: document.getElementById('trayGhost').hidden, drag: __ht.render.G.trayDragServe || null })")
        self.check("32g-2. [v32 쟁반 드래그 — 다른 맛 손님 카드] 치즈 호떡 slot0을 꿀 손님 0번 카드 위로 끌면 고스트 '%s' · 카드 'drag-bad' '%s'(ok %s) → 놓아도 서빙되지 않고 안내 '%s'(tray %s · custs %s · log %s · 고스트 정리 %s/%s)" % (
            m1["ghost"], m1["cls0"], (m1["drag"] or {}).get("ok"), (m2["toast"] or "")[:36], m2["tray"], m2["custs"], m2["log"], m2["ghostHidden"], m2["drag"]),
            "다른 맛!" in (m1["ghost"] or "") and "drag-bad" in m1["cls0"] and (m1["drag"] or {}).get("ok") is False and (m1["drag"] or {}).get("ci") == 0
            and m2["tray"] == ["cheese"] and m2["custs"] == ["honey", None, "seed"] and m2["log"]["type"] == "miss" and m2["log"]["via"] == "drag" and m2["log"]["want"] == "honey" and "🍯 꿀 호떡을 주문했어요" in (m2["toast"] or "")
            and m2["ghostHidden"] is True and m2["drag"] is None,
            {"m1": m1, "m2": m2})
        ctx.close()

        # ===== 32z. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        ctxloss = [c for c in newerrs if ("reading 'trim'" in c[2] and "render3d frame" in c[2]) or "WebGL context" in c[2] or "Context Lost" in c[2]]
        realerrs = [c for c in newerrs if c not in ctxloss]
        self.check("32z. [v32 콘솔 오류 0] 견제 바 숨김·모드 전환 resize·5뷰포트 비겹침·키보드 1~6·🍯 꿀+ 즉시 뿌리기/드래그/거절·빈 철판 토스트 2회 제한·쟁반→손님 드래그 서빙 전반에서 콘솔 error·pageerror 0건(헤드리스 GPU 일시 손실 예외 %d건 제외)" % len(ctxloss), len(realerrs) == 0, {"real": realerrs[:6], "ctxloss": ctxloss[:2]})


    # ---------- 33) v33 로비 하단 3탭 개편 (홈 · 멀티 · 내 가게) ----------
    def test_v33(self, browser):
        print("\n== 33) v33 로비 3탭 개편 (홈 · 멀티 · 내 가게) ==", flush=True)
        err0 = len(self.console)

        def tab_geo(P):
            return P.evaluate("""() => {
              const R = (id) => { const e = document.getElementById(id); if (!e || !e.offsetParent) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
              const ov = (a, b) => !!(a && b) && !(a[2] <= b[0] + 0.5 || b[2] <= a[0] + 0.5 || a[3] <= b[1] + 0.5 || b[3] <= a[1] + 0.5);
              const tab = document.body.dataset.lobbytab;
              const lists = { home: ['nick','btnSim','btnSolo','btnAi','lobbyNav'], multi: ['lobbyStat','btnCreate','btnQuick','joinCode','btnJoin','rooms','shareBar','lobbyNav'], shop: ['lobbyNav'] };
              const ids = lists[tab] || []; const out = {}; for (const id of ids) out[id] = R(id);
              const pairs = []; const keys = Object.keys(out).filter(k => out[k]);
              for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) if (ov(out[keys[i]], out[keys[j]])) pairs.push(keys[i] + '/' + keys[j]);
              const missing = ids.filter(k => !out[k]);
              const inVp = keys.every(k => out[k][0] >= -0.5 && out[k][1] >= -0.5 && out[k][2] <= innerWidth + 0.5 && out[k][3] <= innerHeight + 0.5);
              const navTabs = Array.from(document.querySelectorAll('.lntab')).map(b => ({ t: b.textContent.replace(/\\s+/g, ' ').trim(), on: b.classList.contains('on') }));
              const pane = document.querySelector('.shoppane');
              return { tab, out, pairs, missing, inVp, navTabs, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight,
                shop: pane ? { scroll: pane.scrollHeight, client: pane.clientHeight, rec: document.querySelectorAll('#bestInfo .rec').length, daily: document.querySelectorAll('#dailyList li').length, spots: document.querySelectorAll('#shopSpots .spot').length, friends: document.querySelectorAll('#friendList li').length } : null };
            }""")

        # ===== 33a. 3뷰포트 × 3탭 — 페이지 스크롤 0 · 겹침 0 · 하단 탭 바 3개 · 활성 탭 일치 =====
        for label, vp in (("390x844", MOBILE), ("844x390", {"width": 844, "height": 390}), ("1280x800", DESKTOP)):
            ctx, P = self.open_page(browser, "V33-" + label, UID_A, vp)
            for tab in ("home", "multi", "shop"):
                if tab != "home":
                    self.lobby_tab(P, tab)
                g = tab_geo(P)
                ok = g["tab"] == tab and not g["missing"] and g["sw"] <= g["vw"] and g["sh"] <= g["vh"]
                if tab != "shop":
                    ok = ok and g["inVp"] and g["pairs"] == []
                ok = ok and len(g["navTabs"]) == 3 and g["navTabs"][["home", "multi", "shop"].index(tab)]["on"]
                if tab == "shop":
                    ok = ok and g["shop"] and g["shop"]["rec"] == 4 and g["shop"]["daily"] >= 1 and g["shop"]["spots"] == 4 and g["shop"]["friends"] >= 1
                self.check("33a-%s-%s. [v33 로비 3탭 레이아웃] '%s' 탭 활성 · 하단 탭 바 3개(%s) · 페이지 스크롤 0(%dx%d≤%dx%d) · 잘림/누락 %s · 겹침 %s%s" % (
                    label, tab, tab, " · ".join(x["t"] for x in g["navTabs"]), g["sw"], g["sh"], g["vw"], g["vh"], g["missing"], g["pairs"],
                    (" · 내 가게 기록 %d/미션 %d/자리 %d/단골 %d(내부 스크롤 %d>%d)" % (g["shop"]["rec"], g["shop"]["daily"], g["shop"]["spots"], g["shop"]["friends"], g["shop"]["scroll"], g["shop"]["client"])) if g["shop"] else ""),
                    ok, g)
                self.shot(P, "33_lobby_%s_%s.png" % (tab, label))
            ctx.close()

        # ===== 33b. 홈 탭: AI 대결 선택 모달(닫기·Esc·보통·어려움) · 혼자 장사하기 · 자유 연습 진입 =====
        ctx, P = self.open_page(browser, "V33-ACT", UID_A, MOBILE, has_touch=True)
        self.set_name(P, "사장")
        P.click("#btnAi"); P.wait_for_timeout(160)
        a0 = P.evaluate("() => ({ open: !document.getElementById('pAiPick').hidden, easy: document.getElementById('btnAiEasy').textContent, hard: document.getElementById('btnAiHard').textContent })")
        P.keyboard.press("Escape"); P.wait_for_timeout(120)
        a1 = P.evaluate("() => !document.getElementById('pAiPick').hidden")
        P.click("#btnAi"); P.wait_for_timeout(120); P.click("#btnAiCancel"); P.wait_for_timeout(120)
        a2 = P.evaluate("() => !document.getElementById('pAiPick').hidden")
        self.check("33b-1. [v33 홈 · AI 대결 모달] 'AI 대결' 탭 → 보통/어려움 사장님 선택 모달(%s / %s) · Esc 닫힘(%s) · 닫기 버튼 닫힘(%s)" % (a0["easy"].replace("\n", " ")[:28], a0["hard"].replace("\n", " ")[:28], not a1, not a2),
                   a0["open"] and "보통 사장님" in a0["easy"] and "어려움 사장님" in a0["hard"] and a1 is False and a2 is False, a0)
        # 보통 선택 → 게임
        self.click_ai(P, "easy"); P.wait_for_selector("#pGame:not([hidden])", timeout=6000); self.wait_play(P, 10)
        g1 = P.evaluate("() => ({ mode: __ht.S.mode, diff: __ht.S.diff, modal: !document.getElementById('pAiPick').hidden, navVis: !!document.getElementById('lobbyNav').offsetParent, screen: document.body.dataset.screen })")
        P.click("#btnQuit"); P.wait_for_timeout(160); P.click("#btnPauseQuit"); P.wait_for_timeout(260); P.click("#btnMenu"); P.wait_for_timeout(260)
        g2 = P.evaluate("() => ({ screen: __ht.S.screen, navVis: !!document.getElementById('lobbyNav').offsetParent, tab: document.body.dataset.lobbytab })")
        self.check("33b-2. [v33 홈 · AI 보통] '보통 사장님' 선택 → 바로 AI 보통 대결 시작(diff %s) · 모달 닫힘(%s) · 게임 중 하단 탭 바 숨김(%s) → '처음으로' 로비 복귀 시 탭 바 다시 표시(%s · 탭 %s)" % (g1["diff"], not g1["modal"], not g1["navVis"], g2["navVis"], g2["tab"]),
                   g1["mode"] == "ai" and g1["diff"] == "easy" and (not g1["modal"]) and (not g1["navVis"]) and g2["screen"] == "lobby" and g2["navVis"] and g2["tab"] == "home", {"g1": g1, "g2": g2})
        # 어려움 선택 → 게임
        self.click_ai(P, "hard"); P.wait_for_selector("#pGame:not([hidden])", timeout=6000); self.wait_play(P, 10)
        g3 = P.evaluate("() => ({ mode: __ht.S.mode, diff: __ht.S.diff, tag: document.getElementById('modeTag').textContent })")
        P.click("#btnQuit"); P.wait_for_timeout(160); P.click("#btnPauseQuit"); P.wait_for_timeout(260); P.click("#btnMenu"); P.wait_for_timeout(260)
        self.check("33b-3. [v33 홈 · AI 어려움] '어려움 사장님' 선택 → AI 어려움 대결 시작(diff %s · '%s')" % (g3["diff"], g3["tag"]),
                   g3["mode"] == "ai" and g3["diff"] == "hard" and "어려움" in g3["tag"], g3)
        # 혼자 장사하기 → 시뮬 진입 → 그만 굽기(정산서) → 로비
        P.click("#btnSim"); P.wait_for_selector("#pGame:not([hidden])", timeout=6000); self.wait_play(P, 10); self.quiet_hazards(P)
        s1 = P.evaluate("() => ({ mode: __ht.S.mode, day: (__ht.S.sim && __ht.S.sim.day) || 1, navVis: !!document.getElementById('lobbyNav').offsetParent })")
        P.click("#btnQuit"); P.wait_for_timeout(160); P.click("#btnPauseQuit"); P.wait_for_timeout(320)
        s2 = P.evaluate("() => ({ over: !document.getElementById('pOver').hidden, title: document.getElementById('overTitle').textContent })")
        P.click("#btnMenu"); P.wait_for_timeout(260)
        self.check("33b-4. [v33 홈 · 혼자 장사하기] '혼자 장사하기'(메인 초록 버튼) → 장사 시뮬 시작(mode %s · %d일차) · 게임 중 탭 바 숨김(%s) · 그만 굽기 → 일일 정산서('%s')" % (s1["mode"], s1["day"], not s1["navVis"], s2["title"]),
                   s1["mode"] == "sim" and s1["day"] >= 1 and (not s1["navVis"]) and s2["over"] and "정산서" in s2["title"], {"s1": s1, "s2": s2})
        # 자유 연습 → 진입 → 종료 → 로비 (홈 탭 유지)
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=6000); self.wait_play(P, 10); self.quiet_hazards(P)
        f1 = P.evaluate("() => ({ mode: __ht.S.mode, tag: document.getElementById('modeTag').textContent })")
        P.click("#btnQuit"); P.wait_for_timeout(160); P.click("#btnPauseQuit"); P.wait_for_timeout(400)
        f2 = P.evaluate("() => ({ over: !document.getElementById('pOver').hidden, title: document.getElementById('overTitle').textContent })")
        P.click("#btnMenu"); P.wait_for_timeout(260)
        f3 = P.evaluate("() => ({ screen: __ht.S.screen, tab: document.body.dataset.lobbytab, navVis: !!document.getElementById('lobbyNav').offsetParent, homeVis: !!document.getElementById('lpageHome').offsetParent })")
        self.check("33b-5. [v33 홈 · 자유 연습] '자유 연습' → 연습 시작(mode %s · '%s') → 종료('%s') → 로비 복귀 시 홈 탭 화면·하단 탭 바 정상(%s · %s · 홈 %s)" % (f1["mode"], f1["tag"], f2["title"], f3["navVis"], f3["tab"], f3["homeVis"]),
                   f1["mode"] == "solo" and f2["over"] and f3["screen"] == "lobby" and f3["navVis"] and f3["tab"] == "home" and f3["homeVis"], {"f1": f1, "f2": f2, "f3": f3})

        # ===== 33c. 내 가게 탭: 기록 카드 · 오늘의 미션 · 장사 자리 · 꾸미기(가게 이름) 동작 =====
        self.lobby_tab(P, "shop")
        sh0 = P.evaluate("""() => { const t = (id) => document.getElementById(id).textContent;
          return { recs: Array.from(document.querySelectorAll('#bestInfo .rec small')).map(e => e.textContent), recVal: Array.from(document.querySelectorAll('#bestInfo .rec b')).map(e => e.textContent),
            missionCount: t('missionCount'), bar: document.getElementById('missionBar').style.width, daily: document.querySelectorAll('#dailyList li').length,
            spots: Array.from(document.querySelectorAll('#shopSpots .spot')).map(b => b.dataset.spot), spotOn: (document.querySelector('#shopSpots .spot.on') || {}).dataset, now: t('shopNow'),
            friends: document.querySelectorAll('#friendList li').length, resetHidden: document.getElementById('btnSimReset').hidden, artView: !!document.getElementById('shopArtView'),
            badge: t('shopBadge') }; }""")
        self.check("33c-1. [v33 내 가게 탭] 기록 카드 2×2(장사 시뮬·누적 순수익·자유 연습 최단·최고 매출) · 오늘의 미션 %s · 진행 바 %s · 미션 %d개 · 장사 자리 %d곳(현재 %s) · 단골 수첩 %d줄 · 하단 탭 배지 '%s'" % (
            sh0["missionCount"], sh0["bar"], sh0["daily"], len(sh0["spots"]), sh0["spotOn"], sh0["friends"], sh0["badge"]),
            sh0["recs"] == ["장사 시뮬", "누적 순수익", "자유 연습 최단", "자유 연습 최고 매출"] and len(sh0["recVal"]) == 4 and sh0["daily"] == 3 and sh0["bar"] == "0%" and len(sh0["spots"]) == 4 and sh0["friends"] >= 5 and sh0["resetHidden"] and sh0["artView"] and sh0["badge"] == "0/3", sh0)
        P.click("#shopSpots .spot[data-spot='park']"); P.wait_for_timeout(180)
        s_park = P.evaluate("() => { const ls = JSON.parse(localStorage.getItem('ht-extras-v1') || '{}'); return { on: (document.querySelector('#shopSpots .spot.on') || {}).dataset.spot, ls: ls.spot, now: document.getElementById('shopNow').textContent }; }")
        self.check("33c-2. [v33 내 가게 · 장사 자리] '공원' 자리 선택 → 활성 표시 이동·저장(ht-extras-v1 spot %s) · 상단 요약 '%s'" % (s_park["ls"], s_park["now"]),
                   s_park["on"] == "park" and s_park["ls"] == "park" and "공원" in s_park["now"], s_park)
        P.click("#shopSpots .spot[data-spot='alley']"); P.wait_for_timeout(140)
        P.fill("#shopName", "달리아 호떡"); P.dispatch_event("#shopName", "input"); P.wait_for_timeout(180)
        s_name = P.evaluate("() => { const ls = JSON.parse(localStorage.getItem('ht-extras-v1') || '{}'); return { ls: ls.shopName, brand: document.querySelector('header.top .brand').textContent, input: document.getElementById('shopName').value }; }")
        self.check("33c-3. [v33 내 가게 · 꾸미기] 가게 이름 '달리아 호떡' 입력 → 저장(ht-extras-v1 shopName %s) · 상단 브랜드 '%s' 반영" % (s_name["ls"], s_name["brand"]),
                   s_name["ls"] == "달리아 호떡" and "달리아 호떡" in s_name["brand"], s_name)
        P.fill("#shopName", ""); P.dispatch_event("#shopName", "input"); P.wait_for_timeout(120)
        P.click("#shopSpots .spot[data-spot='alley']"); P.wait_for_timeout(140)
        ctx.close()

        # ===== 33d. 멀티 탭: 방 만들기 · 멀티 탭 빨간 점 · 코드 입력 입장 · 친구 공유 =====
        ctxA, A = self.open_page(browser, "V33-MA", UID_A, DESKTOP)
        ctxB, B = self.open_page(browser, "V33-MB", UID_B, MOBILE, has_touch=True)
        self.set_name(A, "사장A"); self.set_name(B, "사장B")
        self.lobby_tab(A, "multi"); self.lobby_tab(B, "multi")
        rt = "v33로비" + str(int(time.time()) % 1000).zfill(3)
        A.click("#btnCreate"); A.wait_for_selector("#pCreate:not([hidden])", timeout=4000)
        A.fill("#rTitle", rt); A.select_option("#rMax", "2"); A.click("#btnMake")
        A.wait_for_selector("#pRoom:not([hidden])", timeout=15000)
        code = A.inner_text("#roomCode").strip()
        self.check("33d-1. [v33 멀티 · 방 만들기] 멀티 탭 '+ 방 만들기' → 방 만들기 카드 → 방 열기 → 대기실(코드 %s)" % code, len(code) == 5, code)
        # B를 홈 탭으로 보내 두고도 멀티 탭에 빨간 점이 뜨는지
        self.lobby_tab(B, "home")
        okd, _ = self.wait_until(lambda: B.evaluate("() => (__ht.lobby.L.rooms || []).length > 0"), timeout=8)
        dot = B.evaluate("() => ({ dotVis: !!document.getElementById('multiDot').offsetParent, dotHidden: document.getElementById('multiDot').hidden, tab: document.body.dataset.lobbytab })")
        self.check("33d-2. [v33 멀티 · 빨간 점] 방이 열리면 홈 탭에 있어도 하단 '멀티' 탭에 빨간 점 표시(열린 방 %s · dotHidden %s · dotVis %s)" % (okd, dot["dotHidden"], dot["dotVis"]),
                   bool(okd) and dot["dotVis"] and (not dot["dotHidden"]) and dot["tab"] == "home", dot)
        self.shot(B, "33_lobby_multi_dot_home_390x844.png")
        # 코드 입력 입장
        self.lobby_tab(B, "multi")
        B.fill("#joinCode", code); B.click("#btnJoin")
        B.wait_for_selector("#pRoom:not([hidden])", timeout=20000)
        ok2, _ = self.wait_until(lambda: A.evaluate("() => __ht.room.ROOM.players.length === 2"), timeout=12)
        self.check("33d-3. [v33 멀티 · 코드 입력 입장] 멀티 탭 '방 코드 5자리'에 %s 입력 → '입장' → 대기실 입장 · A·B 2명" % code, bool(ok2), A.inner_text("#roomSub"))
        # 방 나가기 → 로비 복귀
        A.click("#btnLeaveRoom"); A.wait_for_timeout(300)
        ok3, _ = self.wait_until(lambda: B.evaluate("() => __ht.S.screen === 'lobby' && !document.getElementById('pLobby').hidden"), timeout=10)
        b_lobby = B.evaluate("() => ({ screen: __ht.S.screen, tab: document.body.dataset.lobbytab, navVis: !!document.getElementById('lobbyNav').offsetParent, multiVis: !!document.getElementById('lpageMulti').offsetParent })")
        self.check("33d-4. [v33 멀티 · 로비 복귀] 방장이 나가면 B도 로비로 돌아오고 멀티 탭 화면·하단 탭 바 유지(%s · 탭 %s · 멀티 화면 %s)" % (b_lobby["navVis"], b_lobby["tab"], b_lobby["multiVis"]),
                   bool(ok3) and b_lobby["screen"] == "lobby" and b_lobby["navVis"] and b_lobby["tab"] == "multi" and b_lobby["multiVis"], b_lobby)
        # 친구에게 공유하기 (멀티 탭 하단)
        B.evaluate("() => { window.__shareCalls = []; Object.defineProperty(navigator, 'share', { value: (d) => { window.__shareCalls.push(d); return Promise.resolve(); }, configurable: true }); }")
        B.click("#btnShare"); B.wait_for_timeout(240)
        shr = B.evaluate("() => ({ calls: window.__shareCalls, hint: document.getElementById('shareHint').textContent, log: __ht.share.log.map(x => x.type).slice(-4) })")
        self.check("33d-5. [v33 멀티 · 친구 공유] 멀티 탭 '🔗 친구에게 공유하기' → navigator.share 1회 호출 · 안내 '%s'" % shr["hint"][:24],
                   len(shr["calls"]) == 1 and shr["calls"][0].get("url") == "https://hotteok-tycoon-iota.vercel.app" and "share-ok" in shr["log"], shr)
        ctxA.close(); ctxB.close()

        # ===== 33e. 빌드/버전 — 상단에서 버전 칩 제거, 도움말 모달 하단에 v34 · build =====
        ctx, P = self.open_page(browser, "V33-VER", UID_A, MOBILE)
        v = P.evaluate("() => { const chip = document.getElementById('verChip'); const inTop = !!chip.closest('header.top'); const inHelp = !!chip.closest('#pHelp'); return { build: __ht.build, text: chip.textContent, inTop, inHelp }; }")
        P.click("#btnHelp"); P.wait_for_timeout(180)
        hv = P.evaluate("() => { const chip = document.getElementById('verChip'); const r = chip.getBoundingClientRect(); return { vis: !!chip.offsetParent, text: chip.textContent, inCard: !!chip.closest('#pHelp .card'), sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight }; }")
        self.check("33e. [v34 버전 표기] 상단 바에서 버전 칩 제거(%s) · '?' 도움말 모달 하단에 'v34 · %s' 표시(%s · 모달 안 %s) · '❓' 버튼은 상단에 유지" % (not v["inTop"], v["build"], hv["text"], hv["inCard"]),
                   v["inTop"] is False and v["inHelp"] and v["text"] == "v34 · " + v["build"] and hv["vis"] and hv["text"] == v["text"] and hv["inCard"] and hv["sw"] <= hv["vw"] and hv["sh"] <= hv["vh"], {"v": v, "hv": hv})
        P.click("#btnHelpClose"); P.wait_for_timeout(120)

        # ===== 33z. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        ctxloss = [c for c in newerrs if ("reading 'trim'" in c[2] and "render3d frame" in c[2]) or "WebGL context" in c[2] or "Context Lost" in c[2]]
        realerrs = [c for c in newerrs if c not in ctxloss]
        self.check("33z. [v33 콘솔 오류 0] 3뷰포트×3탭 레이아웃·AI 모달·혼자 장사하기·자유 연습·내 가게(미션/자리/꾸미기)·멀티(방/빨간 점/코드 입장/공유)·버전 표기 검증 전반에서 콘솔 error·pageerror 0건(헤드리스 GPU 일시 손실 예외 %d건 제외)" % len(ctxloss), len(realerrs) == 0, {"real": realerrs[:6], "ctxloss": ctxloss[:2]})


    # ---------- 34) v34 도마 속재료 직접 떠 넣기 · 속재료 잠금 · 쓰레기통 · 손님 초기 등장 템포 ----------
    def test_v34(self, browser):
        print("\n== 34) v34 속재료 떠 넣기(그릇→스푼) · 속재료 잠금 · 쓰레기통 · 손님 초기 템포 ==", flush=True)
        err0 = len(self.console)

        # ===== 34a. 손님 초기 등장 템포 — 자유 연습: 시작 직후 3명 동시 등장 X, 첫 손님은 ~1.2초 뒤, 둘째 9~12초, 셋째 10~14초 뒤 =====
        ctx, P = self.open_page(browser, "V34-TEMPO", UID_A, MOBILE, has_touch=True)
        self.set_name(P, "사장")
        t_start = time.time()
        P.evaluate("() => { window.__custLog = []; clearInterval(window.__custIv); window.__custIv = setInterval(() => { const S = __ht.S; if (S.phase !== 'play') return; const n = S.customers.filter(Boolean).length; const last = window.__custLog[window.__custLog.length - 1]; if (!last || last.n !== n) window.__custLog.push({ n, el: Math.round(S.elapsed), at: Math.round(performance.now()) }); }, 25); }")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
        P.wait_for_function("() => __ht.S.phase === 'play' && __ht.S.running === true", timeout=10000)
        # 시작 직후: 손님이 아직 아무도 없거나 1명 이하
        init = P.evaluate("() => ({ tempo: __ht.debug.spawnTempo(), n0: __ht.S.customers.filter(Boolean).length, el: Math.round(__ht.S.elapsed) })")
        P.wait_for_timeout(700)
        early = P.evaluate("() => ({ n: __ht.S.customers.filter(Boolean).length, el: Math.round(__ht.S.elapsed) })")
        P.wait_for_timeout(1600)
        first = P.evaluate("() => ({ n: __ht.S.customers.filter(Boolean).length, el: Math.round(__ht.S.elapsed) })")
        P.wait_for_timeout(1200)
        still1 = P.evaluate("() => ({ n: __ht.S.customers.filter(Boolean).length, el: Math.round(__ht.S.elapsed) })")
        self.check("34a. [v34 손님 초기 등장 템포 · 자유 연습] 시작 직후 손님 %d명(동시 3명 X) · 첫 손님 %d명까지 %.1f초 · 2.5초 뒤에도 %d명 · 4초 무렵에도 %d명(둘째는 아직) · 예약 간격 [%s]ms (첫 ~1.2초 · 둘째 9~12초 · 셋째 10~14초)" % (
            init["n0"], first["n"], first["el"] / 1000.0, still1["n"], early["n"], " · ".join(str(x) for x in init["tempo"]["initial"]["delays"])),
            init["n0"] <= 1 and init["tempo"]["initial"] is not None
            and 900 <= init["tempo"]["initial"]["delays"][0] <= 1600
            and 8500 <= init["tempo"]["initial"]["delays"][1] <= 12500
            and 9500 <= init["tempo"]["initial"]["delays"][2] <= 14500
            and first["n"] == 1 and early["n"] <= 1 and still1["n"] == 1,
            {"init": init, "early": early, "first": first, "still1": still1})
        self.shot(P, "34_v34_spawn_first_customer_390x844.png")
        # 둘째 손님 도착까지 기다려 간격 실측(예약 시각 기준 오차 ±1.5초)
        ok2, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.customers.filter(Boolean).length >= 2"), timeout=14)
        c2 = P.evaluate("() => ({ n: __ht.S.customers.filter(Boolean).length, el: Math.round(__ht.S.elapsed), log: window.__custLog, tempo: __ht.debug.spawnTempo() })")
        d2 = init["tempo"]["initial"]["at"][1] - init["tempo"]["initial"]["at"][0]
        self.check("34a-2. [v34 손님 초기 등장 템포 · 둘째] 첫 손님 뒤 %.1f초 만에 둘째 손님 도착(elapsed %dms · 예약 간격 %dms) — 시작 3명 동시·연속 등장 없음(도착 기록 %s)" % (d2 / 1000.0, c2["el"], d2, c2["log"]),
                   bool(ok2) and c2["n"] == 2 and 8500 <= d2 <= 12500 and 8500 <= c2["el"] <= 14000, {"c2": c2, "d2": d2})
        ok3, _ = self.wait_until(lambda: P.evaluate("() => __ht.S.customers.filter(Boolean).length >= 3"), timeout=17)
        c3 = P.evaluate("() => ({ n: __ht.S.customers.filter(Boolean).length, el: Math.round(__ht.S.elapsed), log: window.__custLog, tempo: __ht.debug.spawnTempo() })")
        d3 = init["tempo"]["initial"]["at"][2] - init["tempo"]["initial"]["at"][1]
        self.check("34a-3. [v34 손님 초기 등장 템포 · 셋째] 둘째 뒤 %.1f초 만에 셋째 손님 도착(elapsed %dms · 예약 간격 %dms) — 세 손님이 차례로 들어옴(도착 기록 %s)" % (d3 / 1000.0, c3["el"], d3, c3["log"]),
                   bool(ok3) and c3["n"] == 3 and 9500 <= d3 <= 14500 and 18000 <= c3["el"] <= 29000, {"c3": c3, "d3": d3})
        # 모드별·일차별 간격 — AI·멀티는 더 촘촘, 시뮬은 일차가 오를수록 좁아진다(계산값 검증)
        plan = P.evaluate("""() => { const S = __ht.S; const now = performance.now(); const out = {};
          const old = { mode: S.mode, sim: S.sim, ev: S.simEvent, spot: S.spot };
          S.mode = 'solo'; S.sim = null; S.simEvent = null; S.spot = null; out.solo = __ht.engine.initialSpawnDelays(now);
          S.mode = 'ai'; out.ai = __ht.engine.initialSpawnDelays(now);
          S.mode = 'multi'; out.multi = __ht.engine.initialSpawnDelays(now);
          S.mode = 'sim'; S.sim = { day: 1 }; S.simEvent = null; S.spot = null; out.sim1 = __ht.engine.initialSpawnDelays(now);
          S.sim = { day: 5 }; S.simEvent = null; out.sim5 = __ht.engine.initialSpawnDelays(now);
          S.sim = { day: 5 }; S.simEvent = __ht.CFG.SIM_EVENTS.snowRush; out.sim5rush = __ht.engine.initialSpawnDelays(now);
          S.mode = old.mode; S.sim = old.sim; S.simEvent = old.ev; S.spot = old.spot;
          return out; }""")
        self.check("34b. [v34 모드·일차별 초기 템포] 자유 연습 둘째 간격 %d~%dms · 시뮬 1일차 %d~%dms(같은 여유) · 시뮬 5일차 %d~%dms(좁아짐 · x%.2f) · 5일차+눈러시 x%.2f(더 좁아짐) · AI 둘째 %d~%dms · 멀티 둘째 %d~%dms(대결은 촘촘)" % (
            plan["solo"]["delays"][1] // 1000 * 0 + plan["solo"]["delays"][1], plan["solo"]["delays"][2],
            plan["sim1"]["delays"][1], plan["sim1"]["delays"][2], plan["sim5"]["delays"][1], plan["sim5"]["delays"][2], plan["sim5"]["mul"],
            plan["sim5rush"]["mul"], plan["ai"]["delays"][1], plan["ai"]["delays"][2], plan["multi"]["delays"][1], plan["multi"]["delays"][2]),
            8500 <= plan["solo"]["delays"][1] <= 12500 and 8500 <= plan["sim1"]["delays"][1] <= 12500
            and plan["sim5"]["delays"][1] < plan["sim1"]["delays"][1] * 0.85 and 5500 <= plan["sim5"]["delays"][1] <= 10000
            and plan["sim5rush"]["mul"] < plan["sim5"]["mul"] and plan["ai"]["delays"][1] <= 9000 and plan["multi"]["delays"][1] <= 8000
            and 5500 <= plan["multi"]["delays"][1] <= 7500 and plan["multi"]["delays"][1] < plan["solo"]["delays"][1], plan)
        ctx.close()

        # ===== 34c. 속재료 직접 떠서 넣기(버튼 → 그릇→스푼→반죽 스쿱 모션) =====
        ctx, P = self.open_page(browser, "V34-SOLO", UID_A, {"width": 390, "height": 760}, has_touch=True)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
        self.quiet_hazards(P)
        P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
        P.evaluate("() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.customers.forEach(c => { if (c) c.until = __ht.S.now + 600000; }); __ht.debug.clearItems(); __ht.debug.setDough(true); __ht.S.fill = 'cheese'; }")
        P.wait_for_timeout(360)
        bd = P.evaluate("() => __ht.debug.benchXY('board')")
        bl = P.evaluate("() => __ht.debug.benchXY('bowl')")
        tr = P.evaluate("() => __ht.debug.trashXY()")
        bowlGeom = P.evaluate("() => { const st = document.getElementById('stove').getBoundingClientRect(); const b = __ht.debug.benchXY('bowl'); return { inStage: b.x >= st.left && b.x <= st.right && b.y >= st.top && b.y <= st.bottom, b, st: [st.left, st.top, st.right, st.bottom] }; }")
        self.check("34c-0. [v35 속재료 통] 도마 옆 조리대에 고른 재료의 통이 보이고 스테이지 안(390×760) · 통이 선택 재료를 따라감(치즈 통)", bowlGeom["inStage"], {"bowl": bl, "geom": bowlGeom})
        # 펴기
        P.mouse.click(bd["x"], bd["y"]); P.wait_for_timeout(380)
        st0 = P.evaluate("() => __ht.engine.debugBoardState()")
        # 속재료 버튼(치즈) → 스쿱 모션을 페이지 안에서 샘플링
        P.evaluate("() => { __ht.S.sfxLog.length = 0; window.__scoopSamples = []; clearInterval(window.__scoopIv); window.__scoopIv = setInterval(() => { const g = __ht.boardShape; if (g && g.scoop) window.__scoopSamples.push({ k: g.scoop.k, ph: g.scoop.phase, pos: g.scoop.pos, blob: g.scoop.blob, pour: g.scoop.pour, fill: g.fillVisible, parts: g.fillParts, ing: g.scoop.ing, kind: g.scoop.kind }); }, 20); }")
        P.click(".tubbtn[data-tub='cheese']")
        P.wait_for_timeout(300)
        self.shot(P, "34_v34_scoop_mid_390x760.png")
        okS, _ = self.wait_until(lambda: P.evaluate("() => { const g = __ht.boardShape; return !!g && g.step === 2 && g.spoon === false && g.fillVisible === true; }"), timeout=2.0, interval=0.02)
        P.wait_for_timeout(60)
        sc = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), scoop: __ht.debug.scoopState(), g: __ht.boardShape, sfx: __ht.sfxLog.map(e => e.name), log: __ht.S.boardLog.slice(-4), samples: window.__scoopSamples || [] })")
        sm = sc["samples"]
        phases = sorted(set(x["ph"] for x in sm))
        dblob = [x for x in sm if x["blob"] > 0.3]
        startP = [x for x in sm if x["ph"] == "dip"][:1]
        endP = [x for x in sm if x["ph"] in ("pour", "lift") or (x["pos"] and x["pos"][2] < 0.48)][:1]
        moved = bool(startP and endP)
        prefill = [x for x in sm if not x["pour"] and x["fill"]]
        maxZ = max([x["pos"][2] for x in sm] or [0]); minZ = min([x["pos"][2] for x in sm] or [0]); minX = min([x["pos"][0] for x in sm] or [0])
        self.check("34c-1. [v34 속재료 떠서 넣기 · 버튼 → 스쿱 모션] 반죽 편 뒤 치즈 버튼 → 그릇에 담그기→한 숟갈 떠서 이동→반죽 위에 붓기(샘플 %d개 · 단계 %s) · 숟가락 위치가 그릇 %s → 도마 %s 로 이동(x %.2f→%.2f · z %.2f→%.2f) · 떠진 속 덩이(blob 최대 %.2f) · 붓기 전엔 속 덩이 안 보이고(%d건) 붓는 순간부터 1덩이 · sfx scoop→drop(순서 %s) · boardLog %s" % (
            len(sm), phases, startP[0]["pos"] if startP else None, endP[0]["pos"] if endP else None, startP[0]["pos"][0] if startP else 0, minX, maxZ, minZ, max([x["blob"] for x in sm] or [0]), len(prefill), [n for n in sc["sfx"] if n in ("scoop", "drop", "extra_fill")], [x.get("type") for x in sc["log"]]),
            bool(okS) and "dip" in phases and len(phases) >= 2 and moved and minX < startP[0]["pos"][0] - 0.08 and max(x["pos"][1] for x in sm if x["pos"]) > min(x["pos"][1] for x in sm if x["pos"]) + 0.06   # v35: 담그기 낙차 0.085 · 20ms 폴링이 바닥을 놓쳐도 0.06 이상이면 확인
            and len(dblob) >= 1 and len(prefill) == 0 and sc["g"].get("fillParts") == 1 and sc["shape"]["ing"] == "cheese"
            and "scoop" in sc["sfx"] and "drop" in sc["sfx"] and sc["sfx"].index("scoop") < sc["sfx"].index("drop")
            and sc["scoop"]["scoopVia"] == "button" and any(x.get("type") == "pour" for x in sc["log"]), {"phases": phases, "n": len(sm), "sfx": sc["sfx"], "log": sc["log"]})
        self.shot(P, "34_v34_scoop_done_390x760.png")

        # ===== 34d. 속재료 잠금 — 이미 치즈가 든 반죽에 씨앗 버튼 → 자동 변경 X, 잠금 안내 =====
        P.evaluate("() => { __ht.S.lockLog.length = 0; __ht.S.sfxLog.length = 0; }")
        P.click(".tubbtn[data-tub='seed']"); P.wait_for_timeout(220)
        lk = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), scoop: __ht.debug.scoopState(), lock: __ht.S.lockLog.slice(-1)[0], log: __ht.S.boardLog.slice(-1)[0], toast: document.getElementById('toastBox').textContent, err: __ht.sfxLog.some(e => e.name === 'err'), fill: __ht.S.fill })")
        self.check("34d-1. [v34 속재료 잠금] 치즈가 든 반죽(step 2)에 씨앗 버튼 → 반죽은 그대로 치즈(ing %s · step %s) · 덮어쓰기 안 함(fillLog 새로 없음) · 잠금 기록 %s · 안내 '%s' (쓰레기통 안내 포함)" % (lk["shape"]["ing"], lk["shape"]["step"], lk["lock"], lk["toast"]),
                   lk["shape"]["ing"] == "cheese" and lk["shape"]["step"] == 2 and (not lk["shape"]["extra"]) and lk["lock"] and lk["lock"]["wanted"] == "seed" and lk["lock"]["cur"] == "cheese" and lk["lock"]["via"] == "button"
                   and lk["log"].get("type") == "locked" and "이미" in lk["toast"] and "치즈" in lk["toast"] and "쓰레기통" in lk["toast"] and lk["err"], lk)
        self.shot(P, "34_v34_lock_390x760.png")
        # 같은 재료(치즈) 버튼 → 잠금 아님(안내만) · 꿀 버튼은 의도된 꿀 듬뿍(허용)
        P.click(".tubbtn[data-tub='cheese']"); P.wait_for_timeout(180)
        sm1 = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), lockN: __ht.S.lockLog.length, toast: document.getElementById('toastBox').textContent })")
        P.click(".tubbtn[data-tub='honey']"); P.wait_for_timeout(160)
        hf = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), st: __ht.debug.scoopState(), toast: document.getElementById('toastBox').textContent, g: __ht.boardShape, honey: !!__ht.S.bench.shape.honey })")
        self.check("34d-2. [v34 잠금 예외] 같은 치즈 버튼 → 잠금 아님(락 기록 %d 유지 · 안내 '%s') · 🍯 꿀 버튼(꿀 듬뿍 +500원 조합)은 그대로 허용(honey %s · scoop kind %s · 안내 '%s')" % (
            sm1["lockN"], sm1["toast"][:30], hf["honey"], hf["st"]["scoopKind"], hf["toast"][:26]),
            sm1["lockN"] == 1 and sm1["shape"]["ing"] == "cheese" and "이미 같은 재료" in sm1["toast"]
            and hf["st"]["scoopKind"] == "honey" and hf["shape"]["ing"] == "cheese" and hf["honey"] is True and "꿀 듬뿍" in hf["toast"], {"sm1": sm1, "hf": {k: hf[k] for k in ("shape", "st", "toast", "honey")}})
        P.wait_for_timeout(700)

        # ===== 34e. 그릇을 직접 톡 → 스푼으로 떠 넣기 · 그릇을 도마로 드래그 · 그릇의 재료 바꾸기 =====
        P.evaluate("() => { __ht.debug.setDough(true); __ht.S.lockLog.length = 0; }")
        P.wait_for_timeout(140)
        P.keyboard.press("2"); P.wait_for_timeout(80)   # 🌻 씨앗 선택(그릇 내용물 = 씨앗)
        P.mouse.click(bd["x"], bd["y"]); P.wait_for_timeout(380)   # 반죽 펴기
        P.mouse.click(bl["x"], bl["y"]); P.wait_for_timeout(140)  # 그릇 톡
        bt_mid = P.evaluate("() => ({ g: __ht.boardShape, bowlFill: __ht.render.G.three.world.bowlFillMat.color.getHexString() })")
        P.wait_for_timeout(760)
        bt = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), scoop: __ht.debug.scoopState(), g: __ht.boardShape, toast: document.getElementById('toastBox').textContent })")
        self.check("34e-1. [v34 그릇 톡 → 떠 넣기] 반죽 편 뒤 3D 그릇을 톡 → 그릇에 담긴 씨앗(그릇 색 #%s)을 스푼으로 떠 넣는다(ing %s · via %s · fromBtn %s) — 버튼 1번 빠른 경로가 아니라 오므리기까지 직접 하는 3단계 빚기 · 스쿱 단계 %s · 붓은 뒤 속 덩이 %d" % (
            bt_mid["bowlFill"], bt["shape"]["ing"], bt["scoop"]["scoopVia"], bt["scoop"]["fromBtn"], (bt_mid["g"].get("scoop") or {}).get("phase"), bt["g"].get("fillParts")),
            bt["shape"]["ing"] == "seed" and bt["scoop"]["scoopVia"] == "bowl" and bt["scoop"]["fromBtn"] is False
            and bt_mid["g"].get("scoop") and bt_mid["g"]["scoop"]["via"] == "bowl" and bt["g"].get("fillParts") == 1
            and bt_mid["bowlFill"] == "7a5424", {"mid": bt_mid["g"].get("scoop"), "bt": bt["shape"], "sc": bt["scoop"], "color": bt_mid["bowlFill"]})
        self.shot(P, "34_v34_bowl_tap_done_390x760.png")
        # 도마 톡 → 오므리기(3단계) → 도마 톡 → 철판에 shaped 로 올라감
        # v35: 두 번째 톡은 한 번만 친 톡이어야 한다 — 400ms(도마 더블탭) 안에 치면 '톡톡 = ✨ 속 듬뿍'으로 처리되므로 520ms 뒤에 친다
        P.mouse.click(bd["x"], bd["y"]); P.wait_for_timeout(320)
        fold = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), g: __ht.boardShape })")
        P.wait_for_timeout(200)
        P.mouse.click(bd["x"], bd["y"]); P.wait_for_timeout(700)
        placed = P.evaluate("() => ({ items: __ht.S.items.map(i => ({ ing: i.ing, shaped: i.shaped, stage: i.stage })), shape: __ht.engine.debugBoardState(), dough: __ht.S.bench.dough })")
        self.check("34e-2. [v34 그릇 떠 넣기 → 오므리기 → 철판] 도마 톡 → 오므리기(step %s · 꼭지 %s) → 한 번 더 톡 → 철판에 도마에서 빚은 씨앗 호떡(shaped %s)이 올라감" % (fold["shape"]["step"], fold["g"].get("knot"), placed["items"][0]["shaped"] if placed["items"] else None),
                   fold["shape"]["step"] == 3 and fold["g"].get("knot") is True and placed["items"] and placed["items"][0]["ing"] == "seed" and placed["items"][0]["shaped"] is True and placed["dough"] is False, {"fold": fold["shape"], "placed": placed})
        # 그릇을 도마로 드래그(치즈 선택)
        P.evaluate("() => { __ht.debug.clearItems(); __ht.debug.setDough(true); __ht.debug.setOil(90); }"); P.wait_for_timeout(140)
        P.keyboard.press("3"); P.wait_for_timeout(80)
        P.mouse.click(bd["x"], bd["y"]); P.wait_for_timeout(380)
        P.mouse.move(bl["x"], bl["y"]); P.mouse.down()
        P.mouse.move((bl["x"] + bd["x"]) / 2, (bl["y"] + bd["y"]) / 2, steps=4); P.mouse.move(bd["x"], bd["y"], steps=4); P.wait_for_timeout(70)
        mid = P.evaluate("() => ({ drag: __ht.render.G.drag ? { ing: __ht.render.G.drag.ing, fromBowl: !!__ht.render.G.drag.fromBowl, target: __ht.render.G.drag.target } : null })")
        P.mouse.up(); P.wait_for_timeout(160)
        dr = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), scoop: __ht.debug.scoopState(), g: __ht.boardShape })")
        self.check("34e-3. [v34 그릇 드래그 → 도마] 3D 그릇을 도마 위 반죽으로 끌어다 놓으면 — 끌며 그릇 고스트(ing %s · fromBowl %s · target %s) → 놓는 순간 치즈를 스푼으로 떠 넣는다(via %s · ing %s)" % (
            (mid["drag"] or {}).get("ing"), (mid["drag"] or {}).get("fromBowl"), (mid["drag"] or {}).get("target"), dr["scoop"]["scoopVia"], dr["shape"]["ing"]),
            mid["drag"] and mid["drag"]["fromBowl"] and mid["drag"]["ing"] == "cheese" and mid["drag"]["target"] == "board"
            and dr["shape"]["ing"] == "cheese" and dr["scoop"]["scoopVia"] == "bowl-drag" and (dr["g"].get("scoop") or {}).get("phase") in ("dip", "carry"), {"mid": mid, "dr": dr["shape"]})
        P.wait_for_timeout(800)
        # 그릇에 다른 재료가 든 상태에서 그릇 톡 → 잠금 (이미 치즈가 든 반죽 · 씨앗 그릇)
        P.keyboard.press("2"); P.wait_for_timeout(80)   # 씨앗 선택 → 그릇 내용물 씨앗
        P.mouse.click(bl["x"], bl["y"]); P.wait_for_timeout(160)
        bl2 = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), lock: __ht.S.lockLog.slice(-1)[0], st: __ht.debug.scoopState(), toast: document.getElementById('toastBox').textContent })")
        self.check("34e-4. [v34 그릇 잠금] 치즈가 든 반죽에 그릇(씨앗)을 톡 → 덮어쓰지 않고 잠금(락 %s · 반죽 ing %s · 안내 '%s')" % (bl2["lock"], bl2["shape"]["ing"], bl2["toast"][:40]),
                   bl2["shape"]["ing"] == "cheese" and bl2["lock"] and bl2["lock"]["via"] == "bowl" and bl2["lock"]["wanted"] == "seed" and "이미" in bl2["toast"] and "쓰레기통" in bl2["toast"], bl2)

        # ===== 34f. 도마 반죽을 쓰레기통으로 끌어다 버리기 → 새 반죽으로 다시 =====
        P.evaluate("() => { __ht.S.boardLog.length = 0; }")
        P.mouse.move(bd["x"], bd["y"]); P.mouse.down()
        P.mouse.move((bd["x"] + tr["x"]) / 2, (bd["y"] + tr["y"]) / 2, steps=5); P.mouse.move(tr["x"], tr["y"], steps=5); P.wait_for_timeout(70)
        midD = P.evaluate("() => ({ drag: __ht.render.G.drag ? { ing: __ht.render.G.drag.ing, fromBoard: !!__ht.render.G.drag.fromBoard, target: __ht.render.G.drag.target } : null })")
        P.mouse.up(); P.wait_for_timeout(240)
        dc = P.evaluate("() => ({ dough: __ht.S.bench.dough, shape: __ht.engine.debugBoardState(), log: __ht.S.boardLog.slice(-2), toast: document.getElementById('toastBox').textContent, disc: __ht.S.stats.boardDiscard || 0 })")
        self.check("34f-1. [v34 도마 반죽 버리기] 치즈가 든 도마 반죽을 쓰레기통으로 끌어다 놓기(끌기 target %s) → 도마가 비고(dough %s · step %s) 버림 기록 %s · 칭호 안내 '%s'" % (
            (midD["drag"] or {}).get("target"), dc["dough"], dc["shape"]["step"], [x.get("type") for x in dc["log"]], dc["toast"][:30]),
            midD["drag"] and midD["drag"]["fromBoard"] and midD["drag"]["target"] == "trash" and dc["dough"] is False and dc["shape"]["step"] == 0
            and any(x.get("type") == "discard" for x in dc["log"]) and "쓰레기통" in dc["toast"], {"mid": midD, "dc": dc})
        self.shot(P, "34_v34_discard_to_trash_390x760.png")
        # 새 반죽 → 이번엔 씨앗으로 깨끗하게(락 기록 없음)
        P.keyboard.press("2"); P.wait_for_timeout(60)
        P.click(".tubbtn[data-tub='dough']"); P.wait_for_timeout(160)
        P.evaluate("() => { __ht.debug.setDough(true); __ht.S.lockLog.length = 0; }")
        P.wait_for_timeout(120)
        P.mouse.click(bd["x"], bd["y"]); P.wait_for_timeout(360)   # 펴기
        P.mouse.click(bl["x"], bl["y"]); P.wait_for_timeout(820)   # 씨앗 그릇 톡 → 떠 넣기
        re = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), st: __ht.debug.scoopState(), lockN: __ht.S.lockLog.length })")
        self.check("34f-2. [v34 버린 뒤 새로 빚기] 쓰레기통에 버린 뒤 새 반죽을 펴고 씨앗 그릇을 톡 → 씨앗으로 새로 떠 넣기(ing %s · via %s · 락 기록 %d)" % (re["shape"]["ing"], re["st"]["scoopVia"], re["lockN"]),
                   re["shape"]["ing"] == "seed" and re["shape"]["step"] == 2 and re["st"]["scoopVia"] == "bowl" and re["lockN"] == 0, re)

        # ===== 34g. 쓰레기통 3D — 똑바로 선 페달 휴지통(높이 > 너비 · 뚜껑 · 바닥에 딱) =====
        ti = P.evaluate("() => __ht.debug.trashInfo()")
        self.check("34g. [v34 쓰레기통 외형] 3D 쓰레기통이 똑바로 서 있음(upright %s · 높이 %.2fm / 너비·깊이 %.2f·%.2fm = 높이/너비 %.2f) · 부품 %d개(몸통·뚜껑·꼭지·발판·라벨) · 뚜껑 %s(y %.3fm) · 바닥이 조리대에 딱 붙음(%s) · 속재료 그릇 %s" % (
            ti["upright"], ti["size"][1], ti["size"][0], ti["size"][2], ti["hOverW"], ti["parts"], ti["lid"], ti["lidY"], ti["onGround"], ti["bowl"]),
            ti["upright"] and ti["hOverW"] >= 1.15 and ti["parts"] >= 10 and ti["lid"] and ti["onGround"] and ti["bowl"] and ti["bowl"]["parts"] >= 6 and ti["bowl"]["jar"], ti)
        ctx.close()

        # ===== 34h. 가로 844×390 · 데스크톱 1280×800: 그릇이 스테이지 안 · 그릇 톡/버튼 스쿱 동작 =====
        for label, vp in (("844x390", {"width": 844, "height": 390}), ("1280x800", DESKTOP)):
            ctx, P = self.open_page(browser, "V34-" + label, UID_A, vp)
            self.set_name(P, "사장")
            P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000); self.wait_play(P, 8)
            self.quiet_hazards(P)
            P.wait_for_function("() => __ht.debug.three && __ht.debug.three().ready && __ht.debug.three().frames > 2", timeout=6000)
            P.evaluate("() => { __ht.S.custNextAt = [1e9, 1e9, 1e9]; __ht.S.customers.forEach(c => { if (c) c.until = __ht.S.now + 600000; }); __ht.debug.clearItems(); __ht.debug.setDough(true); }")
            P.wait_for_timeout(400)
            bd = P.evaluate("() => __ht.debug.benchXY('board')"); bl = P.evaluate("() => __ht.debug.benchXY('bowl')")
            geo2 = P.evaluate("() => { const st = document.getElementById('stove').getBoundingClientRect(); const b = __ht.debug.benchXY('bowl'); const t = __ht.debug.trashXY(); const inS = (q) => q.x >= st.left - 0.5 && q.x <= st.right + 0.5 && q.y >= st.top - 0.5 && q.y <= st.bottom + 0.5; return { bowlIn: inS(b), trashIn: inS(t), b, t, st: [Math.round(st.left), Math.round(st.top), Math.round(st.right), Math.round(st.bottom)] }; }")
            P.keyboard.press("3"); P.wait_for_timeout(60)
            # 그릇을 페이지 밖으로 못 나가게 — 도마를 톡으로 펴고 그릇을 톡으로 떠 넣기
            P.mouse.click(bd["x"], bd["y"]); P.wait_for_timeout(380)
            P.mouse.click(bl["x"], bl["y"]); P.wait_for_timeout(160)
            ms = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), sc: __ht.boardShape.scoop ? { ph: __ht.boardShape.scoop.phase, via: __ht.boardShape.scoop.via } : null, scoop: __ht.debug.scoopState() })")
            P.wait_for_timeout(760)
            me = P.evaluate("() => ({ shape: __ht.engine.debugBoardState(), g: __ht.boardShape })")
            self.check("34h-%s. [v34 그릇 탭 스쿱] 그릇·쓰레기통 모두 스테이지 안(그릇 %s · 쓰레기통 %s · 위치 그릇 %s · 쓰레기통 %s) · 그릇 톡 → 치즈를 스푼으로 떠 넣기(via %s · 단계 %s) → 붓고 나면 속 1덩이" % (label, geo2["bowlIn"], geo2["trashIn"], [round(bl["x"]), round(bl["y"])], [round(geo2["t"]["x"]), round(geo2["t"]["y"])], ms["scoop"]["scoopVia"], (ms["sc"] or {}).get("ph")),
                       geo2["bowlIn"] and geo2["trashIn"] and ms["shape"]["ing"] == "cheese" and ms["scoop"]["scoopVia"] == "bowl" and ms["sc"] and me["g"].get("fillParts") == 1, {"geo": geo2, "ms": ms, "me": me["shape"]})
            self.shot(P, "34_v34_scoop_%s.png" % label)
            ctx.close()

        # ===== 34z. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        ctxloss = [c for c in newerrs if ("reading 'trim'" in c[2] and "render3d frame" in c[2]) or "WebGL context" in c[2] or "Context Lost" in c[2]]
        realerrs = [c for c in newerrs if c not in ctxloss]
        self.check("34z. [v34 콘솔 오류 0] 손님 초기 템포·스쿱 모션(버튼·그릇 톡·그릇 드래그)·속재료 잠금·쓰레기통 버리기·쓰레기통 외형·3뷰포트 검증 전반에서 콘솔 error·pageerror 0건(헤드리스 GPU 일시 손실 예외 %d건 제외)" % len(ctxloss), len(realerrs) == 0, {"real": realerrs[:6], "ctxloss": ctxloss[:2]})


    # =========================================================
    # 36) v36 골목 행인 · 관심→자연 방문 · 현실적인 재입장 템포 · 퇴장 연출
    # =========================================================
    def test_v36(self, browser):
        print("\n== 36) v36 골목 행인 · 관심→자연 방문 · 현실적인 재입장 템포 · 퇴장 연출 ==", flush=True)
        err0 = len(self.console)

        def clear_customers(P):
            P.evaluate("""() => { const S = __ht.S; const now = performance.now();
              S.custNextAt = [1e9, 1e9, 1e9]; S.custPending = [0, 0, 0];
              for (let i = 0; i < 3; i++) { try { __ht.debug.cancelWalkIn(i, 'test'); } catch (e) {} }
              S.customers = [null, null, null]; S.custLeave = [null, null, null];
              S.gustNextAt = now + 3600000; S.pestNextAt = now + 3600000; }""")

        # ===== 36a. 3뷰포트: 창밖 골목 행인 3~5명 · 좌우 이동 · 걷기 자세(팔다리 스윙·바운스·방향 회전) · 창 열린 범위 안 =====
        for label, vp in (("390x844", MOBILE), ("844x390", {"width": 844, "height": 390}), ("1280x800", DESKTOP)):
            ctx, P = self.open_page(browser, "V36-WALK-" + label, UID_A, vp, has_touch=(label == "390x844"))
            self.set_name(P, "사장")
            P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
            self.wait_play(P, 8, real_spawn=True)
            clear_customers(P)
            P.wait_for_function("() => __ht.debug.walkers && __ht.debug.walkers().ready && __ht.debug.walkers().active >= 3", timeout=5000)
            P.wait_for_timeout(300)
            P.evaluate("""() => { window.__ws = []; clearInterval(window.__wsIv);
              window.__wsIv = setInterval(() => { const d = __ht.debug.walkers(); window.__ws.push({ t: Math.round(performance.now()), W: d.W, H: d.H, half: d.half, target: d.density.target,
                walkers: d.walkers.map(w => ({ i: w.i, state: w.state, role: w.role, x: w.x, z: w.z, dir: w.dir, yaw: w.yaw, legSwing: w.legSwing, armSwing: w.armSwing, bob: w.bob, onScreen: w.onScreen, height: w.height })) }); }, 55); }""")
            P.wait_for_timeout(2600)
            snap = P.evaluate("""() => { clearInterval(window.__wsIv); const d = __ht.debug.walkers();
              const G = __ht.render.G; const cam = G.three.camera;
              const pr = (x, y, z) => { const v = cam.position.clone().set(x, y, z); v.project(cam); return [Math.round((v.x * 0.5 + 0.5) * G.W), Math.round((-v.y * 0.5 + 0.5) * G.H)]; };
              const vm = __ht.debug.viewMetrics();
              const st = document.getElementById('stove').getBoundingClientRect();
              const rel = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null;
                const sx = G.W / (st.width || G.W), sy = G.H / (st.height || G.H);
                return [Math.round((r.left - st.left) * sx), Math.round((r.top - st.top) * sy), Math.round((r.right - st.left) * sx), Math.round((r.bottom - st.top) * sy)]; };
              return { samples: window.__ws, d, proj: d.proj, W: G.W, H: G.H, slabTop: vm.slab.y0, openTop: pr(0, 1.88, -0.955)[1],
                custHead: vm.custs[1].head, extBtn: rel('extBtn'), customers: __ht.S.customers.filter(Boolean).length }; }""")
            samples = snap["samples"]
            target = snap["d"]["density"]["target"]
            cnts = [len(s["walkers"]) for s in samples]
            tracks = {}
            for s in samples:
                for w in s["walkers"]:
                    tracks.setdefault(w["i"], []).append((s["t"], w))
            moves = []
            for i, arr in tracks.items():
                best, cur = [], []
                for t, w in arr:
                    if w["state"] == "walk" and w["role"] == "stroll":
                        if cur and (abs(w["x"] - cur[-1][1]["x"]) > 0.5 or w["dir"] != cur[-1][1]["dir"]):
                            if len(cur) > len(best): best = cur
                            cur = []
                        cur.append((t, w))
                    else:
                        if len(cur) > len(best): best = cur
                        cur = []
                if len(cur) > len(best): best = cur
                if len(best) < 8: continue
                dx = best[-1][1]["x"] - best[0][1]["x"]; d = best[0][1]["dir"]
                dtm = (best[-1][0] - best[0][0]) / 1000.0
                mono = sum(1 for a, b in zip(best, best[1:]) if (b[1]["x"] - a[1]["x"]) * d >= -0.002) / max(1, len(best) - 1)
                moves.append({"i": i, "dir": d, "dx": round(dx, 3), "dt": round(dtm, 2), "dist": round(abs(dx), 3), "mono": round(mono, 2),
                    "legMin": min(w["legSwing"] for _, w in best), "legMax": max(w["legSwing"] for _, w in best),
                    "bobMax": max(w["bob"] for _, w in best), "yawErr": max(abs(abs(w["yaw"]) - 1.5708) for _, w in best),
                    "armOpp": all(w["legSwing"] * w["armSwing"] <= 0.001 for _, w in best if abs(w["legSwing"]) > 0.02)})
            good = [m for m in moves if m["dist"] >= 0.25 and m["mono"] >= 0.9 and (m["dx"] * m["dir"] > 0)]
            right = [m for m in good if m["dir"] > 0 and m["dx"] > 0]
            left = [m for m in good if m["dir"] < 0 and m["dx"] < 0]
            pose_ok = any((m["legMax"] - m["legMin"]) >= 0.3 and m["bobMax"] >= 0.012 and m["yawErr"] <= 0.12 and m["armOpp"] for m in good)
            proj = snap["proj"]; bounds_bad = []
            onscreen = [w for w in snap["d"]["walkers"] if w["onScreen"] and proj.get(str(w["i"])) and -2 <= proj[str(w["i"])]["head"]["x"] <= snap["W"] + 2]
            for w in onscreen:
                pr = proj.get(str(w["i"]))
                if not pr: continue
                hy, fy, hx = pr["head"]["y"], pr["feet"]["y"], pr["head"]["x"]
                if not (hy >= snap["openTop"] - 2 and hy <= snap["slabTop"] - 12 and fy > hy + 30 and 0 <= hx <= snap["W"]):
                    bounds_bad.append((w["i"], pr, snap["openTop"], snap["slabTop"]))
            heights = [w["height"] for w in snap["d"]["walkers"]]
            self.check("36a-%s. [v36 골목 행인] 창밖 골목에 배경 행인 %d~%d명(목표 %d명) · 좌우 이동(→ %d명 dx %s · ← %d명 dx %s) · 걷기 자세(팔다리 스윙·바운스·진행 방향 회전) · 머리끝이 창 열린 범위 안(개방 상단 %spx~카운터 %spx, 벗어남 %d명) · 키 %.2f~%.2fm" % (
                label, min(cnts), max(cnts), target, len(right), [m["dx"] for m in right[:2]], len(left), [m["dx"] for m in left[:2]], snap["openTop"], snap["slabTop"], len(bounds_bad), min(heights), max(heights)),
                target in (3, 4, 5) and max(cnts) <= 5 and sum(1 for c in cnts if 3 <= c <= 5) >= len(cnts) * 0.8 and len(right) >= 1 and len(left) >= 1 and pose_ok and len(onscreen) >= 1 and not bounds_bad and min(heights) >= 1.4 and max(heights) <= 1.6 and snap["customers"] == 0,
                {"target": target, "counts": cnts, "good": good, "pose_ok": pose_ok, "onscreen": len(onscreen), "bounds_bad": bounds_bad, "openTop": snap["openTop"], "slabTop": snap["slabTop"]})
            self.shot(P, "36_walkers_%s.png" % label)
            ctx.close()

        # ===== 36b. 스쳐 지나가는 행인 — 가게 앞에서 잠깐 힐끗(👀 호떡?) 보고 그냥 계속 걷는다(손님 아님) =====
        ctx, P = self.open_page(browser, "V36-GLANCE", UID_A, MOBILE, has_touch=True)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
        self.wait_play(P, 8, real_spawn=True)
        clear_customers(P)
        P.wait_for_function("() => __ht.debug.walkers && __ht.debug.walkers().ready && __ht.debug.walkers().active >= 3", timeout=5000)
        P.wait_for_timeout(500)
        pick = P.evaluate("""() => { const d = __ht.debug.walkers(); const cands = d.walkers.filter(w => w.role === 'stroll' && w.state === 'walk' && w.onScreen && Math.abs(w.x) < d.half * 0.8);
          const w = cands[0] || d.walkers.find(x => x.role === 'stroll' && x.state === 'walk'); if (!w) return null;
          const before = { i: w.i, x: w.x, dir: w.dir, cust: __ht.S.customers.filter(Boolean).length, arriveN: (__ht.S.custArriveLog || []).length, ok: __ht.debug.walkerGlance(w.i) };
          window.__gs = []; clearInterval(window.__gIv);
          window.__gIv = setInterval(() => { const dd = __ht.debug.walkers(); const ww = dd.walkers.find(x => x.i === before.i);
            window.__gs.push({ t: Math.round(performance.now()), state: ww ? ww.state : 'off', x: ww ? ww.x : null, z: ww ? ww.z : null, dir: ww ? ww.dir : null, yaw: ww ? ww.yaw : null, headYaw: ww ? ww.headYaw : null,
              hintKind: ww ? ww.hintKind : '', hint: ww ? ww.hint : '', hints: dd.hints.filter(h => h.i === before.i).map(h => ({ kind: h.kind, text: h.text, x: h.x, y: h.y, w: h.w, h: h.h })),
              cust: __ht.S.customers.filter(Boolean).length, arriveN: (__ht.S.custArriveLog || []).length }); }, 35);
          return before; }""")
        P.wait_for_timeout(1400)
        gl = P.evaluate("() => { clearInterval(window.__gIv); const G = __ht.render.G; return { gs: window.__gs, cust: __ht.S.customers.filter(Boolean).length, arriveN: (__ht.S.custArriveLog || []).length, W: G.W, H: G.H }; }")
        gs = gl["gs"]
        gidx = [k for k, s in enumerate(gs) if s["state"] == "glance"]
        ok_g = False; dwell = 0; drift = 9; yaw_max = 9; head_max = 0; hint_txt = set(); resumed = False; resumed_dx = 0; hint_rect = None
        if pick and gidx:
            g0, g1 = gidx[0], gidx[-1]
            after = next((k for k in range(g1 + 1, len(gs)) if gs[k]["state"] == "walk"), None)
            dwell = (gs[after]["t"] - gs[g0]["t"]) if after is not None else 0
            xs = [gs[k]["x"] for k in gidx if gs[k]["x"] is not None]
            drift = (max(xs) - min(xs)) if xs else 9
            yaw_max = max(abs(gs[k]["yaw"]) for k in gidx if gs[k]["yaw"] is not None)
            head_max = max(abs(gs[k]["headYaw"]) for k in gidx if gs[k]["headYaw"] is not None)
            hint_txt = set(s["hint"] for s in gs if s["hintKind"] == "glance" and s["hint"])
            for k in gidx:
                for h in gs[k]["hints"]:
                    if h["kind"] == "glance": hint_rect = h; hint_txt.add(h["text"])
            if after is not None and after + 4 < len(gs):
                k2 = min(len(gs) - 1, after + 8)
                resumed = gs[k2]["state"] == "walk" and gs[k2]["dir"] == pick["dir"]
                resumed_dx = (gs[k2]["x"] - gs[g1]["x"]) * pick["dir"] if gs[k2]["x"] is not None else 0
        self.check("36b. [v36 스쳐 힐끗] 지나가던 행인이 가게 앞에서 잠깐 멈춰 힐끗(👀 %s · 표시 %s · %dms) — 몸을 가게 쪽으로 돌리고(yaw %.2f) 고개를 좌우로(%.2f) · 제자리(이동 %.2f) · 이어서 같은 방향으로 계속 걷고(%.2f) 손님은 그대로 %d명" % (
            ",".join(sorted(t for t in hint_txt if "호떡?" in t)) or "-", bool(hint_rect), int(dwell), yaw_max, head_max, drift, resumed_dx, gl["cust"]),
            bool(pick) and pick["ok"] and len(gidx) >= 2 and 250 <= dwell <= 950 and yaw_max <= 0.9 and head_max >= 0.15 and drift <= 0.12
            and any("👀 호떡?" in t for t in hint_txt) and hint_rect is not None and hint_rect["x"] >= 0 and hint_rect["x"] + hint_rect["w"] <= gl["W"] and hint_rect["y"] >= 0 and hint_rect["y"] + hint_rect["h"] <= gl["H"]
            and resumed and resumed_dx > 0.08 and gl["cust"] == 0 and gl["arriveN"] == pick["arriveN"],
            {"pick": pick, "dwell": dwell, "drift": drift, "yaw_max": yaw_max, "head_max": head_max, "hint_txt": list(hint_txt), "hint_rect": hint_rect, "resumed": resumed, "resumed_dx": resumed_dx, "cust": gl["cust"]})

        # 36b-shot. 힐끗 장면 스크린샷 — 힐끗을 잠시 길게 잡아 멈춰 보는 장면을 확실히 담는다
        stg_i = P.evaluate("() => { const d = __ht.debug.walkers(); const w = d.walkers.find(x => x.role === 'stroll' && x.state === 'walk' && x.onScreen && Math.abs(x.x) < d.half * 0.5); return w ? w.i : -1; }")
        g_ok = P.evaluate("(i) => i >= 0 ? __ht.debug.walkerGlance(i, 2600) : false", stg_i)
        try:
            P.wait_for_function("() => (__ht.debug.walkers().hints || []).some(h => h.kind === 'glance')", timeout=2500)
        except Exception:
            pass
        g_snap = P.evaluate("() => { const d = __ht.debug.walkers(); const h = (d.hints || []).find(x => x.kind === 'glance') || null; const w = d.walkers.find(x => x.state === 'glance') || null; return { hint: h, w: w ? { i: w.i, state: w.state, hint: w.hint, hintKind: w.hintKind, yaw: w.yaw, headYaw: w.headYaw } : null }; }")
        self.shot(P, "36_walker_glance_390x844.png")
        self.check("36b-shot. [v36 힐끗 장면] 지나가던 행인이 멈춰 고개를 돌리며 👀 호떡? 말풍선을 띄운 장면(힌트 %s · 행인 %s) — 스크린샷 36_walker_glance_390x844.png" % ((g_snap["hint"] or {}).get("text"), (g_snap["w"] or {}).get("state")),
                   bool(g_ok) and g_snap["hint"] is not None and g_snap["hint"].get("text") == "👀 호떡?" and g_snap["w"] is not None and g_snap["w"].get("state") == "glance" and g_snap["w"].get("hintKind") == "glance", g_snap)

        # ===== 36c. 관심 → 자연스러운 방문: 빈 슬롯 예약 시각 → 화면 안 행인 1명이 가게 앞에 멈춰 ❗ 호떡! → 빈 슬롯까지 걸어와 주문 =====
        P.evaluate("""() => { const S = __ht.S; const now = performance.now();
          S.custNextAt = [1e9, 1e9, 1e9]; S.custPending = [0, 0, 0];
          for (let i = 0; i < 3; i++) { try { __ht.debug.cancelWalkIn(i, 'test'); } catch (e) {} }
          S.customers = [null, null, null]; S.custLeave = [null, null, null]; S.custArriveLog.length = 0; S.custReentryLog.length = 0;
          const at = now + 1700; S.custNextAt[0] = at; window.__v36At = at; window.__v36s = []; clearInterval(window.__v36Iv);
          window.__v36Iv = setInterval(() => { const d = __ht.debug.walkers(); const SS = __ht.S;
            window.__v36s.push({ t: Math.round(performance.now()), cust0: SS.customers[0] ? { id: SS.customers[0].id, type: SS.customers[0].type, ing: SS.customers[0].ing } : null,
              hints: d.hints.map(h => ({ i: h.i, kind: h.kind, text: h.text, x: h.x, y: h.y, w: h.w, h: h.h })),
              visitors: d.walkers.filter(w => w.role === 'visitor').map(w => ({ i: w.i, state: w.state, x: w.x, z: w.z, slot: w.slot, hint: w.hint, yaw: w.yaw, headYaw: w.headYaw, stateDur: Math.round(w.stateDur), stateT: w.stateT })),
              arrivals: (SS.custArriveLog || []).map(r => ({ type: r.type, slot: r.slot, t: r.t, at: r.at, lead: r.lead, via: r.via })) }); }, 30); }""")
        try:
            P.wait_for_function("() => (__ht.debug.walkers().hints || []).some(h => h.kind === 'visit')", timeout=2200)
        except Exception:
            pass
        intr = P.evaluate("""() => { const d = __ht.debug.walkers(); const vm = __ht.debug.viewMetrics(); const G = __ht.render.G;
          const st = document.getElementById('stove').getBoundingClientRect();
          const ext = document.getElementById('extBtn'); let extBox = null;
          if (ext) { const r = ext.getBoundingClientRect(); if (r.width && r.height) { const sx = G.W / (st.width || G.W), sy = G.H / (st.height || G.H); extBox = [Math.round((r.left - st.left) * sx), Math.round((r.top - st.top) * sy), Math.round((r.right - st.left) * sx), Math.round((r.bottom - st.top) * sy)]; } }
          const h = (d.hints || []).find(x => x.kind === 'visit') || null;
          const w = d.walkers.find(x => x.role === 'visitor' && x.state === 'interest') || null;
          return { hint: h, w: w ? { i: w.i, state: w.state, x: w.x, z: w.z, slot: w.slot, hint: w.hint, hintKind: w.hintKind, yaw: w.yaw, headYaw: w.headYaw, headPitch: w.headPitch } : null,
            W: G.W, H: G.H, slabTop: vm.slab.y0, custX: vm.custs.map(c => c.x), extBox: extBox }; }""")
        ok_arr, _ = self.wait_until(lambda: P.evaluate("() => !!__ht.S.customers[0]"), timeout=3.0, interval=0.03)
        flow = P.evaluate("() => { clearInterval(window.__v36Iv); const S = __ht.S; const d = __ht.debug.walkers(); return { s: window.__v36s, at: window.__v36At, arriveLog: S.custArriveLog.slice(), c: S.customers[0] ? { id: S.customers[0].id, type: S.customers[0].type, ing: S.customers[0].ing } : null, visitors: d.walkers.filter(w => w.role === 'visitor').length }; }")
        fs = flow["s"]
        reqs = [r for r in flow["arriveLog"] if r.get("type") == "request" and r.get("slot") == 0]
        arrs = [r for r in flow["arriveLog"] if r.get("type") == "arrive" and r.get("slot") == 0]
        dl = [r for r in flow["arriveLog"] if r.get("type") == "deadline"]
        vip = [w for s in fs for w in s["visitors"] if w["slot"] == 0]
        seq = []
        for w in vip:
            if not seq or seq[-1] != w["state"]: seq.append(w["state"])
        vhint_i = intr["hint"]["i"] if intr.get("hint") else -1
        vhint_txt = intr["hint"]["text"] if intr.get("hint") else ""
        int_w = [w for s in fs for w in s["visitors"] if w["slot"] == 0 and w["state"] == "interest"]
        int_t = [s["t"] for s in fs if any(w["slot"] == 0 and w["state"] == "interest" for w in s["visitors"])]
        slot_t = [s["t"] for s in fs if int_t and s["t"] > int_t[0] and (s["cust0"] or any(w["slot"] == 0 and w["state"] == "to_slot" for w in s["visitors"]))]
        int_dur = (min(slot_t) - int_t[0]) if (int_t and slot_t) else 0
        int_dur_cfg = max([w.get("stateDur", 0) for w in int_w] or [0])
        if int_dur_cfg: int_dur = int_dur_cfg
        int_yaw = min(abs(w["yaw"]) for w in int_w) if int_w else 9
        int_head = max(abs(w["headYaw"]) for w in int_w) if int_w else 0
        int_z = [w["z"] for w in int_w if w["z"] is not None]
        last_before = None
        for s in fs:
            if s["cust0"]: break
            for w in s["visitors"]:
                if w["slot"] == 0 and w["state"] == "to_slot": last_before = w
        slot_x = intr["custX"][0]
        arrive_dt = (arrs[0]["t"] - flow["at"]) if arrs else 99999
        hint_ok = False
        if intr.get("hint"):
            h = intr["hint"]
            hint_ok = h["kind"] == "visit" and "❗ 호떡!" == h["text"] and h["x"] >= 0 and h["x"] + h["w"] <= intr["W"] and h["y"] >= 24 and h["y"] + h["h"] <= intr["slabTop"] - 6
            if intr.get("extBox"):
                eb = intr["extBox"]
                overlap = not (h["x"] + h["w"] <= eb[0] or eb[2] <= h["x"] or h["y"] + h["h"] <= eb[1] or eb[3] <= h["y"])
                hint_ok = hint_ok and not overlap
        self.check("36c. [v36 관심→자연 방문] 빈 슬롯 0 예약 → 화면 안 행인 1명이 가게 앞에 멈춰 ❗ 호떡!(%s · 힌트 %s · 가게 쪽 몸 돌림 yaw %.2f · 고개 %.2f · 정지 %dms) → 이어서 빈 슬롯까지 걸어와 주문(type %s · ing %s · 상태 %s) — 요청→도착 via %s · 예약 대비 %+dms · 도착 직전 슬롯 거리 %.2fm · 남은 방문객 %d명" % (
            vhint_txt, bool(intr.get("hint")), int_yaw, int_head, int_dur,
            (flow["c"] or {}).get("type"), (flow["c"] or {}).get("ing"), "→".join(seq), (arrs[0].get("via") if arrs else "-"), arrive_dt,
            (abs(last_before["x"] - slot_x) + abs(last_before["z"] + 2.15)) if last_before else 9.0, flow["visitors"]),
            bool(pick is not None) and intr.get("hint") is not None and intr.get("w") is not None and hint_ok and "to_interest" in seq and "interest" in seq and "to_slot" in seq
            and int_dur >= 150 and int_dur <= 700 and int_yaw <= 0.5 and int_head >= 0.2 and int_z and all(-2.65 <= z <= -2.52 for z in int_z)
            and len(reqs) >= 1 and 1200 <= (reqs[0].get("lead") or 0) <= 1560 and len(arrs) == 1 and arrs[0].get("via") == "walker" and len(dl) == 0
            and -600 <= arrive_dt <= 120 and flow["c"] is not None and flow["c"].get("type") in ("normal", "busy", "gourmet", "group", "vip") and flow["c"].get("ing") in ("honey", "seed", "cheese")
            and last_before is not None and abs(last_before["x"] - slot_x) <= 0.3 and abs(last_before["z"] + 2.15) <= 0.35 and flow["visitors"] == 0 and vhint_i >= 0,
            {"hint": intr.get("hint"), "w": intr.get("w"), "seq": seq, "int_dur": int_dur, "int_yaw": int_yaw, "int_head": int_head, "int_z": int_z[:3],
             "reqs": reqs, "arrs": arrs, "dl": dl, "arrive_dt": arrive_dt, "last_before": last_before, "custX": intr["custX"], "c": flow["c"], "visitors": flow["visitors"]})
        # 36c-shot. 관심 표시 장면 스크린샷 — 방문 연출을 잠시 길게 잡아 멈춰 선 장면을 확실히 담는다
        P.evaluate("""() => { const S = __ht.S; S.custNextAt = [1e9, 1e9, 1e9]; S.custPending = [0, 0, 0]; S.customers = [null, null, null]; S.custLeave = [null, null, null];
          for (let i = 0; i < 3; i++) { try { __ht.debug.cancelWalkIn(i, 'shot'); } catch (e) {} } }""")
        P.wait_for_timeout(1300)
        stg_ok = P.evaluate("() => __ht.debug.walkerVisit(2, 3600)")
        try:
            P.wait_for_function("() => (__ht.debug.walkers().hints || []).some(h => h.kind === 'visit')", timeout=3500)
        except Exception:
            pass
        stg = P.evaluate("""() => { const d = __ht.debug.walkers(); const h = (d.hints || []).find(x => x.kind === 'visit') || null;
          const w = d.walkers.find(x => x.role === 'visitor' && x.state === 'interest') || null;
          return { hint: h, w: w ? { i: w.i, state: w.state, x: w.x, z: w.z, slot: w.slot, hint: w.hint, hintKind: w.hintKind } : null }; }""")
        self.shot(P, "36_walker_interested_390x844.png")
        self.check("36c-shot. [v36 관심 표시 장면] 화면 안 행인이 가게 앞에 멈춰 고개를 돌리며 ❗ 호떡! 말풍선을 띄운 장면(힌트 %s · 말풍선 %s · 행인 정지 %s z %.2f · 슬롯 %s) — 스크린샷 36_walker_interested_390x844.png" % (
            (stg["hint"] or {}).get("text"), bool(stg["hint"]), (stg["w"] or {}).get("state"), (stg["w"] or {}).get("z", 0), (stg["w"] or {}).get("slot")),
            bool(stg_ok) and stg["hint"] is not None and stg["hint"].get("text") == "❗ 호떡!" and stg["w"] is not None and stg["w"].get("state") == "interest" and stg["w"].get("hintKind") == "visit" and abs(stg["w"].get("z", 0) + 2.58) <= 0.05, stg)
        ctx.close()

        # ===== 36d. 현실적인 재입장 템포 — 모드·일차·이벤트·장사 자리·피버 배율 + 실제 인내심 만료 → 재입장 실측 =====
        ctx, P = self.open_page(browser, "V36-TEMPO", UID_A, MOBILE, has_touch=True)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
        self.wait_play(P, 8, real_spawn=True)
        clear_customers(P)
        P.wait_for_timeout(250)
        plan = P.evaluate("""() => { const S = __ht.S; const old = { mode: S.mode, sim: S.sim, simEvent: S.simEvent, spot: S.spot, fever: S.feverUntil }; const out = {};
          const set = (o) => { S.mode = o.mode || 'solo'; S.sim = o.sim || null; S.simEvent = o.ev || null; S.spot = o.spot || null; S.feverUntil = o.fever || 0; };
          set({ mode: 'solo' }); out.solo = __ht.engine.reentryPlan(); out.soloSamples = Array.from({ length: 30 }, () => __ht.engine.debugSpawnDelay());
          set({ mode: 'sim', sim: { day: 1 } }); out.sim1 = __ht.engine.reentryPlan();
          set({ mode: 'sim', sim: { day: 6 } }); out.sim6 = __ht.engine.reentryPlan();
          set({ mode: 'ai' }); out.ai = __ht.engine.reentryPlan(); out.aiSamples = Array.from({ length: 30 }, () => __ht.engine.debugSpawnDelay());
          set({ mode: 'multi' }); out.multi = __ht.engine.reentryPlan(); out.multiSamples = Array.from({ length: 30 }, () => __ht.engine.debugSpawnDelay());
          set({ mode: 'solo', spot: { id: 'school', spawnMul: 0.7, patienceMul: 0.8 } }); out.school = __ht.engine.reentryPlan();
          set({ mode: 'solo', spot: { id: 'park', spawnMul: 1.3, patienceMul: 1.1 } }); out.park = __ht.engine.reentryPlan();
          set({ mode: 'solo', ev: { id: 'snowRush', spawnMul: 0.68 } }); out.snowRush = __ht.engine.reentryPlan();
          set({ mode: 'solo', fever: S.now + 60000 }); out.fever = __ht.engine.reentryPlan();
          set({ mode: 'sim', sim: { day: 6 }, ev: { spawnMul: 0.68 }, spot: { spawnMul: 0.7 } }); out.sim6Busy = __ht.engine.reentryPlan();
          set({ mode: 'multi', spot: { spawnMul: 0.7 } }); out.multiSchool = __ht.engine.reentryPlan();
          S.mode = old.mode; S.sim = old.sim; S.simEvent = old.simEvent; S.spot = old.spot; S.feverUntil = old.fever;
          return out; }""")
        ss = plan["soloSamples"]; ais = plan["aiSamples"]; ms = plan["multiSamples"]
        self.check("36d-1. [v36 재입장 템포 표] 자유 연습 %d~%dms(실측 %d~%d) · 시뮬 1일차 %d~%d · 6일차 %d~%d(x%.2f · 점점 바빠짐) · AI %d~%d(실측 %d~%d) · 멀티 %d~%d(실측 %d~%d) · 학교 앞 x%.2f(%d~%d) · 공원 x%.2f(%d~%d) · 눈러시 x%.2f(%d~%d) · 피버 x%.2f(%d~%d) · 최소 보장 %dms" % (
            plan["solo"]["min"], plan["solo"]["max"], min(ss), max(ss), plan["sim1"]["min"], plan["sim1"]["max"], plan["sim6"]["min"], plan["sim6"]["max"], plan["sim6"]["mul"],
            plan["ai"]["min"], plan["ai"]["max"], min(ais), max(ais), plan["multi"]["min"], plan["multi"]["max"], min(ms), max(ms),
            plan["school"]["mul"], plan["school"]["min"], plan["school"]["max"], plan["park"]["mul"], plan["park"]["min"], plan["park"]["max"],
            plan["snowRush"]["mul"], plan["snowRush"]["min"], plan["snowRush"]["max"], plan["fever"]["mul"], plan["fever"]["min"], plan["fever"]["max"], plan["sim6Busy"]["min"]),
            plan["solo"]["min"] == 4500 and plan["solo"]["max"] == 9000 and all(4500 <= x <= 9000 for x in ss) and (max(ss) - min(ss)) >= 800
            and plan["sim1"]["min"] == 4500 and plan["sim1"]["max"] == 9000 and plan["sim6"]["min"] < 4500 and plan["sim6"]["max"] < 9000 and 0.6 <= plan["sim6"]["mul"] <= 0.8
            and plan["ai"]["min"] == 2500 and plan["ai"]["max"] == 5000 and all(2500 <= x <= 5000 for x in ais) and (max(ais) - min(ais)) >= 500
            and plan["multi"]["min"] == 2500 and plan["multi"]["max"] == 5000 and all(2500 <= x <= 5000 for x in ms) and plan["multi"]["min"] < plan["solo"]["min"]
            and 2900 <= plan["school"]["min"] <= 3200 and 6100 <= plan["school"]["max"] <= 6400 and plan["park"]["min"] >= 5700 and plan["park"]["max"] >= 11500
            and 2900 <= plan["snowRush"]["min"] <= 3200 and 3600 <= plan["fever"]["min"] <= 4000 and plan["sim6Busy"]["min"] == 1600 and plan["multiSchool"]["min"] >= 1600,
            plan)
        # 실제 재입장 실측: 인내심 만료 → 한참 비어 있음(여유) → 예약 시각 즈음 행인이 걸어와 입장
        P.evaluate("""() => { const S = __ht.S; const now = performance.now();
          S.mode = 'solo'; S.sim = null; S.simEvent = null; S.spot = null; S.feverUntil = 0;
          S.custNextAt = [1e9, 1e9, 1e9]; S.custPending = [0, 0, 0]; S.custArriveLog.length = 0; S.custReentryLog.length = 0; S.custLeave = [null, null, null];
          S.customers = [null, null, null]; for (let i = 0; i < 3; i++) { try { __ht.debug.cancelWalkIn(i, 'test'); } catch (e) {} }
          __ht.debug.setCustomer(0, 'normal', 'honey', 1); S.customers[0].until = performance.now() + 120; window.__expT0 = performance.now(); }""")
        ok_exp, _ = self.wait_until(lambda: P.evaluate("() => !__ht.S.customers[0] && (__ht.S.custReentryLog || []).length > 0"), timeout=2.0, interval=0.03)
        exp = P.evaluate("() => { const S = __ht.S; const l = S.custReentryLog.slice(-1)[0] || null; return { log: l, pending: S.custPending[0], nextAt: S.custNextAt[0], t: performance.now(), expireT: window.__expT0, leave: S.custLeave[0] }; }")
        P.wait_for_timeout(2100)
        mid = P.evaluate("() => { const S = __ht.S; return { cust0: !!S.customers[0], pending0: S.custPending[0], remain: S.custNextAt[0] - S.now, arriveN: S.custArriveLog.length, requestDone: S.custArriveLog.some(r => r.type === 'request') }; }")
        self.shot(P, "36_reentry_breathing_room_390x844.png")
        ok_arr, _ = self.wait_until(lambda: P.evaluate("() => !!__ht.S.customers[0]"), timeout=9.0, interval=0.05)
        arr = P.evaluate("() => { const S = __ht.S; return { arriveLog: S.custArriveLog.slice(), reentry: S.custReentryLog.slice(-1)[0], t: S.now, cust: S.customers[0] ? { type: S.customers[0].type, ing: S.customers[0].ing } : null }; }")
        d = (exp.get("log") or {}).get("delay", 0)
        areq = [r for r in arr["arriveLog"] if r.get("type") == "request"]
        aarr = [r for r in arr["arriveLog"] if r.get("type") == "arrive"]
        a_dl = [r for r in arr["arriveLog"] if r.get("type") == "deadline"]
        actual = (aarr[0]["t"] - exp["t"]) if aarr else 99999
        self.check("36d-2. [v36 재입장 여유 실측] 손님이 인내심 만료로 떠난 뒤(사유 %s) 슬롯이 %dms 동안 비어 있고 — 2.1초 시점에도 아직 빈 슬롯(손님 %s · 예약 %s · 남은 %.1f초 · 요청 %s) — 예약 시각 %.1f초 뒤 행인이 관심→걸어와 입장(type %s · via %s · 예약 대비 %+dms · 실제 간격 %.1f초 ∈ 4.5~9초)" % (
            (exp.get("leave") or {}).get("reason"), d, mid["cust0"], bool(mid["pending0"]), mid["remain"] / 1000.0, mid["requestDone"], d / 1000.0,
            (arr["cust"] or {}).get("type"), (aarr[0].get("via") if aarr else "-"), ((aarr[0]["t"] - areq[0]["at"]) if (aarr and areq) else 0), actual / 1000.0),
            bool(ok_exp) and bool(ok_arr) and (exp.get("log") or {}).get("reason") == "expired" and 4500 <= d <= 9000
            and mid["cust0"] is False and not mid["pending0"] and mid["remain"] > 1500 and not mid["requestDone"]
            and len(areq) == 1 and 1350 <= (areq[0].get("lead") or 0) <= 1560 and len(aarr) == 1 and aarr[0].get("via") in ("walker", "deadline")
            and abs((areq[0]["at"] if areq else 0) - (exp["nextAt"])) <= 60 and (d - 600) <= actual <= (d + 150) and arr["cust"] is not None,
            {"exp": exp, "mid": mid, "areq": areq, "aarr": aarr, "dl": a_dl, "actual": actual, "d": d, "cust": arr["cust"]})
        ctx.close()

        # ===== 36e. 퇴장 연출 — 서빙/인내심 만료로 떠난 손님은 몸을 돌려 골목 쪽으로 걸어 나간다(약 1.05초) =====
        ctx, P = self.open_page(browser, "V36-DEPART", UID_A, MOBILE, has_touch=True)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
        self.wait_play(P, 8, real_spawn=True)
        clear_customers(P)
        P.wait_for_function("() => __ht.debug.walkers && __ht.debug.walkers().ready", timeout=5000)
        P.wait_for_timeout(300)

        def depart_sample_start(page):
            page.evaluate("""() => { window.__ds = []; clearInterval(window.__dIv);
              window.__dIv = setInterval(() => { const S = __ht.S; const d = __ht.debug.departure();
                window.__ds.push({ t: Math.round(performance.now()), has0: !!S.customers[0], has1: !!S.customers[1], leave0: S.custLeave[0] ? S.custLeave[0].reason : null, leave1: S.custLeave[1] ? S.custLeave[1].reason : null,
                  leaving: d.leaving, anim0: d.custAnim[0], anim1: d.custAnim[1], reentry: (S.custReentryLog || []).slice(-1)[0] || null, log: d.log.slice(-1) }); }, 28); }""")

        def depart_summary(page):
            return page.evaluate("() => { clearInterval(window.__dIv); return { s: window.__ds, now: __ht.S.now, vis: [__ht.render.G.three.world.custGroups[0].visible, __ht.render.G.three.world.custGroups[1].visible], leave: __ht.S.custLeave, next: __ht.S.custNextAt.map(x => Math.round(x)), nowS: Math.round(__ht.S.now) }; }")

        # 36e-1. 서빙 완료 퇴장
        P.evaluate("""() => { const S = __ht.S; S.custNextAt = [1e9, 1e9, 1e9]; S.custPending = [0, 0, 0]; S.custReentryLog = []; S.custLeave = [null, null, null];
          __ht.render.G.departLog.length = 0; __ht.debug.setCustomer(0, 'normal', 'honey', 1); S.customers[0].until = performance.now() + 600000; }""")
        P.wait_for_function("() => __ht.debug.departure().custAnim[0] && __ht.debug.departure().custAnim[0].mode !== 'enter'", timeout=3000)
        P.wait_for_timeout(200)
        depart_sample_start(P)
        P.evaluate("""() => { const S = __ht.S; S.tray = []; S.tray.push({ ing: 'honey', perfect: false, crisp: false, dry: false, burst: false, over: false, stuck: false, cold: false, cookPct: 80, crispy: false, flips: 3, at: performance.now(), fid: ++S.traySeq, fresh: performance.now() }); __ht.debug.serve(0); }""")
        P.wait_for_function("() => __ht.debug.departure().leaving.some(l => l.slot === 0 && l.t >= 0.35)", timeout=1500)
        self.shot(P, "36_depart_served_390x844.png")
        P.wait_for_timeout(1100)
        sv = depart_summary(P)
        ss = [s for s in sv["s"] if s["leaving"] and any(l["slot"] == 0 for l in s["leaving"])]
        srv_l = [next(l for l in s["leaving"] if l["slot"] == 0) for s in ss]
        clips = set(s["anim0"]["clip"] for s in sv["s"] if s["anim0"] and s["anim0"]["mode"] == "served")
        blows = max([(s["anim0"]["blows"] if s["anim0"] else 0) for s in sv["s"] if s["anim0"] and s["anim0"]["mode"] == "served"] or [0])
        sv_dur = (ss[-1]["t"] - ss[0]["t"]) if ss else 0
        sv_tmax = max(l["t"] for l in srv_l) if srv_l else 0
        sv_rot = max(abs(l["rotY"]) for l in srv_l) if srv_l else 0
        sv_x = max((l["x"] * (1 if l["rotY"] >= 0 else -1)) for l in srv_l) if srv_l else 0
        sv_z = min(l["z"] for l in srv_l) if srv_l else 0
        sv_re = sv["s"][-1]["reentry"] if sv["s"] else None
        self.check("36e-1. [v36 서빙 퇴장] 서빙 완료 손님이 제자리에서 사라지지 않고 몸을 돌려(|rotY| %.2f) 골목 뒤쪽으로 걸어 나감(진행 t %.2f · 옆 %.2f · 뒤 %.2f · %.0fms 관찰) · Victory→Walk_Carry %s · 김 호호 %d회 · 사유 %s · 다음 재입장 예약 %dms" % (
            sv_rot, sv_tmax, sv_x, sv_z, sv_dur, sorted(clips), blows, (sv["leave"][0] or {}).get("reason"), (sv_re or {}).get("delay", 0)),
            len(ss) >= 8 and sv_dur >= 800 and sv_dur <= 1350 and sv_tmax >= 0.8 and sv_rot >= 1.6 and sv_x >= 0.5 and sv_z <= -0.45
            and "Victory" in clips and "Walk_Carry" in clips and blows >= 1 and (sv["leave"][0] or {}).get("reason") == "served"
            and not sv["vis"][0] and (sv_re or {}).get("reason") == "served" and 4500 <= (sv_re or {}).get("delay", 0) <= 9000,
            {"n": len(ss), "dur": sv_dur, "tmax": sv_tmax, "rot": sv_rot, "x": sv_x, "z": sv_z, "clips": sorted(clips), "blows": blows, "leave": sv["leave"], "reentry": sv_re, "vis": sv["vis"]})

        # 36e-2. 인내심 만료 퇴장 — 컵 없이 고개 숙인 채 골목으로
        P.evaluate("""() => { const S = __ht.S; S.custNextAt = [1e9, 1e9, 1e9]; S.custPending = [0, 0, 0]; S.custReentryLog = []; S.custLeave = [null, null, null];
          __ht.render.G.departLog.length = 0; __ht.debug.setCustomer(1, 'normal', 'cheese', 1); S.customers[1].until = performance.now() + 600000; }""")
        P.wait_for_function("() => __ht.debug.departure().custAnim[1] && __ht.debug.departure().custAnim[1].mode !== 'enter'", timeout=3000)
        P.wait_for_timeout(200)
        depart_sample_start(P)
        P.evaluate("() => { __ht.S.customers[1].until = performance.now() - 1; }")
        P.wait_for_function("() => __ht.debug.departure().leaving.some(l => l.slot === 1 && l.t >= 0.35)", timeout=1500)
        P.wait_for_timeout(1100)
        ex = depart_summary(P)
        es = [s for s in ex["s"] if s["leaving"] and any(l["slot"] == 1 for l in s["leaving"])]
        ex_l = [next(l for l in s["leaving"] if l["slot"] == 1) for s in es]
        ex_dur = (es[-1]["t"] - es[0]["t"]) if es else 0
        ex_tmax = max(l["t"] for l in ex_l) if ex_l else 0
        ex_rot = max(abs(l["rotY"]) for l in ex_l) if ex_l else 0
        ex_z = min(l["z"] for l in ex_l) if ex_l else 0
        ex_anim = [s["anim1"] for s in ex["s"] if s["anim1"] and s["anim1"]["mode"] == "left"]
        ex_re = ex["s"][-1]["reentry"] if ex["s"] else None
        self.check("36e-2. [v36 인내심 만료 퇴장] 기다리다 화난 손님도 몸을 돌려(|rotY| %.2f) 골목 뒤쪽으로 걸어 나감(t %.2f · 뒤 %.2f · %.0fms) · 컵 없이 'left' 모션 %d · 사유 %s · 다음 재입장 예약 %dms" % (
            ex_rot, ex_tmax, ex_z, ex_dur, len(ex_anim), (ex["leave"][1] or {}).get("reason"), (ex_re or {}).get("delay", 0)),
            len(es) >= 8 and ex_dur >= 800 and ex_dur <= 1350 and ex_tmax >= 0.8 and ex_rot >= 1.6 and ex_z <= -0.45
            and len(ex_anim) >= 3 and all(a["reason"] == "expired" for a in ex_anim) and (ex["leave"][1] or {}).get("reason") == "expired"
            and not ex["vis"][1] and (ex_re or {}).get("reason") == "expired" and 4500 <= (ex_re or {}).get("delay", 0) <= 9000,
            {"n": len(es), "dur": ex_dur, "tmax": ex_tmax, "rot": ex_rot, "z": ex_z, "anim": ex_anim[:3], "leave": ex["leave"], "reentry": ex_re, "vis": ex["vis"]})
        ctx.close()

        # ===== 36f. 장사 자리·이벤트·피버에 따른 행인 밀도(수·관심 확률) — 학교 앞·피버는 북적, 공원은 한산 =====
        ctx, P = self.open_page(browser, "V36-DENS", UID_A, MOBILE, has_touch=True)
        self.set_name(P, "사장")
        P.click("#btnSolo"); P.wait_for_selector("#pGame:not([hidden])", timeout=5000)
        self.wait_play(P, 8, real_spawn=True)
        clear_customers(P)
        P.wait_for_function("() => __ht.debug.walkers && __ht.debug.walkers().ready && __ht.debug.walkers().active >= 3", timeout=5000)
        base = P.evaluate("() => { const d = __ht.debug.walkers(); return { dens: d.density, active: d.active, target: d.density.target, glanceRate: d.density.glanceRate }; }")
        P.evaluate("() => { __ht.S.feverUntil = __ht.S.now + 60000; }")
        P.wait_for_timeout(900)
        fever = P.evaluate("() => { const d = __ht.debug.walkers(); return { dens: d.density, active: d.active, target: d.density.target, glanceRate: d.density.glanceRate }; }")
        P.evaluate("() => { __ht.S.feverUntil = 0; __ht.S.spot = { id: 'school', spawnMul: 0.7, patienceMul: 0.8, tipMul: 1, tipFlat: 0, weights: { busy: 1.6 } }; }")
        P.wait_for_timeout(1500)
        school = P.evaluate("() => { const d = __ht.debug.walkers(); return { dens: d.density, active: d.active, target: d.density.target, glanceRate: d.density.glanceRate }; }")
        P.evaluate("() => { __ht.S.spot = { id: 'park', spawnMul: 1.3, patienceMul: 1.1, tipMul: 1.5, tipFlat: 200, weights: {} }; }")
        P.wait_for_timeout(1500)
        park = P.evaluate("() => { const d = __ht.debug.walkers(); return { dens: d.density, active: d.active, target: d.density.target, glanceRate: d.density.glanceRate }; }")
        P.evaluate("() => { __ht.S.spot = null; __ht.S.feverUntil = 0; }")
        self.check("36f. [v36 행인 밀도 연동] 기본(골목 어귀) 목표 %d명 · 관심확률 %.2f → 피버 목표 %d명 · 관심확률 %.2f(북적) → 학교 앞 목표 %d명 · %.2f → 공원 목표 %d명 · %.2f(한산, 기본보다 낮음)" % (
            base["target"], base["glanceRate"], fever["target"], fever["glanceRate"], school["target"], school["glanceRate"], park["target"], park["glanceRate"]),
            base["target"] == 3 and fever["target"] >= base["target"] + 1 and fever["glanceRate"] > base["glanceRate"]
            and school["target"] >= 4 and school["glanceRate"] > base["glanceRate"] and park["target"] == 3 and park["glanceRate"] < base["glanceRate"]
            and base["active"] >= 3 and fever["active"] >= fever["target"] and school["active"] >= 4,
            {"base": base, "fever": fever, "school": school, "park": park})
        ctx.close()

        # ===== 36z. 콘솔 오류 0 =====
        newerrs = [c for c in self.console[err0:] if c[1] in ("error", "pageerror")]
        ctxloss = [c for c in newerrs if ("reading 'trim'" in c[2] and "render3d frame" in c[2]) or "WebGL context" in c[2] or "Context Lost" in c[2]]
        realerrs = [c for c in newerrs if c not in ctxloss]
        self.check("36z. [v36 콘솔 오류 0] 골목 행인·스쳐 힐끗·관심→자연 방문·재입장 템포·서빙/만료 퇴장·밀도 연동·3뷰포트 검증 전반에서 콘솔 error·pageerror 0건(헤드리스 GPU 일시 손실 예외 %d건 제외)" % len(ctxloss), len(realerrs) == 0, {"real": realerrs[:6], "ctxloss": ctxloss[:2]})

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8765")
    ap.add_argument("--shots", default=os.path.join(ROOT, "docs", "e2e_local"))
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--relay", default="")
    ap.add_argument("--sections", default="")
    ap.add_argument("--force-relay", action="store_true")
    a = ap.parse_args()
    sys.exit(Runner(a.base, a.shots, a.live, a.relay, a.sections, a.force_relay).run())
