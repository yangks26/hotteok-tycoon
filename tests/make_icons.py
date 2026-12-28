#!/usr/bin/env python3
"""호떡 타이쿤 PWA 아이콘 생성기 (PIL + numpy)

사용자가 고른 새 앱 아이콘 원본 `docs/icon-source-c.png`(누르개·뒤집개 + 꿀호떡 엠블럼 · 1024×1024)
에서 아래 5종을 재생성한다.

  icon-192.png           192×192  둥근 모서리(22%) 앱 아이콘 · 바깥 투명
  icon-512.png           512×512  둥근 모서리(22%) 앱 아이콘 · 바깥 투명
  icon-maskable-512.png  512×512  풀 블리드 불투명 · 엠블럼이 안드로이드 안전 원(80%) 안에
                                  들어가도록 원본을 약 70% 크기로 줄여 약 15% 여백을 두고
                                  바깥은 원본 가장자리 딥 네이비 배경을 이어서 채움
  apple-touch-icon.png   180×180  불투명 풀 블리드 정사각형(RGB)
  favicon.ico            16·32·48·64 px 멀티 사이즈

  python3 tests/make_icons.py [--source docs/icon-source-c.png]
"""
import argparse
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_SOURCE = os.path.join(ROOT, "docs", "icon-source-c.png")

ROUND_RADIUS = 0.22        # icon-192/512 둥근 모서리 반지름 비율 (기존 아이콘과 동일)
MASKABLE_SCALE = 0.695     # maskable 원본 배율 — 1024 원본 엠블럼 최대 반경 582px → 356px판에서 202px < 안전 원 204.8px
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

    ① 원본을 content(=size×0.695)로 줄여 가운데 배치(사방 여백 약 15%).
    ② 바깥은 원본 가장자리 색을 그대로 이어 붙여(edge replicate) 만든 배경을 살짝 블러해
       이음매 없이 딥 네이비로 채운다. 안쪽 정사각형 경계는 짧게 페더링해 자연스럽게 잇는다.
    """
    content = int(round(size * MASKABLE_SCALE))
    margin = (size - content) // 2
    scaled = src.resize((content, content), Image.LANCZOS)
    arr = np.asarray(scaled).astype(np.float32)

    padded = np.pad(arr, ((margin, margin), (margin, margin), (0, 0)), mode="edge")
    bg_img = Image.fromarray(np.clip(padded, 0, 255).astype(np.uint8), "RGB").filter(
        ImageFilter.GaussianBlur(radius=max(1.0, size * 0.045))
    )
    bg = np.asarray(bg_img).astype(np.float32)

    yy, xx = np.mgrid[0:size, 0:size]
    dx = np.maximum(np.maximum(margin - xx, xx - (margin + content - 1)), 0)
    dy = np.maximum(np.maximum(margin - yy, yy - (margin + content - 1)), 0)
    dist = np.sqrt(dx * dx + dy * dy)
    ramp = max(1.0, size * 0.055)
    a = np.clip(dist / ramp, 0.0, 1.0)[..., None]
    out = padded * (1.0 - a) + bg * a
    return Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8), "RGB")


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
