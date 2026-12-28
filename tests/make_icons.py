#!/usr/bin/env python3
"""호떡 타이쿤 PWA 아이콘 생성기 (PIL + numpy)

사용자가 고른 새 앱 아이콘 원본 `docs/icon-source-a.png`
(= downloads/hotteok_icon_a.png · 실사풍 철판 호떡 & 눌러 누르개 클로즈업 · 1024×1024)
에서 아래 5종을 재생성한다.

  icon-192.png           192×192  둥근 모서리(22%) 앱 아이콘 · 바깥 투명
  icon-512.png           512×512  둥근 모서리(22%) 앱 아이콘 · 바깥 투명
  icon-maskable-512.png  512×512  풀 블리드 불투명 · 호떡·누르개가 안드로이드 안전 원(80%,
                                  반지름 204.8px) 안에 들어오도록 원본을 82% 크기(420px)로
                                  가운데 배치하고, 바깥은 어두운 철판 톤의 원형 비네트
                                  그라데이션으로 부드럽게 녹여 채움
  apple-touch-icon.png   180×180  불투명 풀 블리드 정사각형(RGB)
  favicon.ico            16·32·48·64 px 멀티 사이즈

  python3 tests/make_icons.py [--source docs/icon-source-a.png]
"""
import argparse
import os

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_SOURCE = os.path.join(ROOT, "docs", "icon-source-a.png")

ROUND_RADIUS = 0.22        # icon-192/512 둥근 모서리 반지름 비율 (기존 아이콘과 동일)
MASKABLE_SCALE = 0.82      # 원본 배율 — 누르개 손잡이 꼭대기 반지름 460px → 188.6px < 안전 원 204.8px
MASKABLE_FADE = (0.375, 0.409)  # 512 기준 r=192px(원본이 꽉 찬 상태) → r=209.4px(사진 가장자리 210px 전에 0)
MASKABLE_BG = ((58, 39, 23), (30, 20, 12), (12, 9, 5))  # 어두운 무쇠 철판 톤: 중심 → 중간 → 바깥
ICO_SIZES = [16, 32, 48, 64]


def load_source(path):
    im = Image.open(path).convert("RGB")
    if im.size != (1024, 1024):
        im = im.resize((1024, 1024), Image.LANCZOS)
    return im


def rounded_mask(size, radius_ratio=ROUND_RADIUS):
    """4배 슈퍼샘플링한 둥근 사각형 마스크(부드러운 모서리)."""
    S = size * 4
    m = Image.new("L", (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * radius_ratio), fill=255)
    return m.resize((size, size), Image.LANCZOS)


def make_rounded(src, size):
    img = src.resize((size, size), Image.LANCZOS).convert("RGBA")
    img.putalpha(rounded_mask(size))
    return img


def make_maskable(src, size):
    """풀 블리드 불투명 maskable 아이콘.

    ① 원본을 content(=size×0.82)로 줄여 가운데 배치 — 호떡·누르개가 안전 원(80%) 안에
       들어온다(512 기준 최대 반지름 188.6px < 204.8px).
    ② 배경은 어두운 무쇠 철판 톤의 원형 비네트 그라데이션(중심 밝은 갈색 → 가장자리
       거의 검정)으로 채운다.
    ③ 사진은 중심 반지름 0.375×size 까지 선명하게, 0.409×size(사진 사각형 가장자리
       전)까지 0으로 부드럽게 페더링해 사각 경계·이음매 없이 배경으로 녹인다.
    """
    content = int(round(size * MASKABLE_SCALE))
    margin = (size - content) // 2
    scaled = src.resize((content, content), Image.LANCZOS)
    arr = np.asarray(scaled).astype(np.float32)

    yy, xx = np.mgrid[0:size, 0:size]
    radial = np.sqrt((xx - (size - 1) / 2.0) ** 2 + (yy - (size - 1) / 2.0) ** 2)

    c0, c1, c2 = (np.array(c, np.float32) for c in MASKABLE_BG)
    t = np.clip(radial / (size * 0.5), 0.0, 1.0)[..., None]
    a = np.clip(t / 0.6, 0.0, 1.0)
    b = np.clip((t - 0.6) / 0.4, 0.0, 1.0)
    bg = (c0 * (1 - a) + c1 * a) * (1 - b) + c2 * b

    r0, r1 = MASKABLE_FADE[0] * size, MASKABLE_FADE[1] * size
    m = (1.0 - np.clip((radial - r0) / (r1 - r0), 0.0, 1.0))[..., None]

    canvas = bg.copy()
    sub = canvas[margin:margin + content, margin:margin + content]
    mm = m[margin:margin + content, margin:margin + content]
    canvas[margin:margin + content, margin:margin + content] = arr * mm + sub * (1.0 - mm)
    return Image.fromarray(np.clip(canvas + 0.5, 0, 255).astype(np.uint8), "RGB")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", default=DEFAULT_SOURCE)
    a = ap.parse_args()
    src = load_source(a.source)

    make_rounded(src, 192).save(os.path.join(ROOT, "icon-192.png"), optimize=True)
    make_rounded(src, 512).save(os.path.join(ROOT, "icon-512.png"), optimize=True)
    make_maskable(src, 512).save(os.path.join(ROOT, "icon-maskable-512.png"), optimize=True)

    # apple-touch-icon: iOS 가 자체적으로 둥근 마스크를 씌우므로 투명 없는 불투명 정사각형
    src.resize((180, 180), Image.LANCZOS).convert("RGB").save(
        os.path.join(ROOT, "apple-touch-icon.png"), optimize=True
    )

    # favicon.ico: 멀티 사이즈(둥근 모서리 RGBA)
    ico = make_rounded(src, 64)
    ico.save(os.path.join(ROOT, "favicon.ico"), sizes=[(s, s) for s in ICO_SIZES])
    print("icons written from", os.path.relpath(a.source, ROOT))


if __name__ == "__main__":
    main()
