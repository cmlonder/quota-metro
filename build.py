#!/usr/bin/env python3
"""Puts the page, the sample and the reader into one file: dist/index.html.

dist/index.html carries a content security policy that forbids every network request. dist/artifact/index.html is
the same page without it, because claude.ai sets its own policy and adds its own script.
"""
import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CSP = ("<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; "
       "script-src 'unsafe-inline'; font-src data:; form-action 'none'; base-uri 'none'\">")


def text(name):
    return (ROOT / name).read_text(encoding="utf-8")


def js(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace(
        "\u2028", "\\u2028").replace("\u2029", "\\u2029")


def font(part, unicode_range):
    data = base64.b64encode((ROOT / f"page/fonts/{part}.woff2").read_bytes()).decode()
    return ("@font-face{font-family:'Libre Franklin';font-weight:400 700;font-display:swap;"
            f"src:url(data:font/woff2;base64,{data}) format('woff2');unicode-range:{unicode_range}}}")


page = text("page/index.html")
for mark, value in {
    "/*FONT*/": font("latin-ext", "U+0100-02BA,U+1E00-1E9F,U+20A0-20C0") + font(
        "latin", "U+0000-00FF,U+0131,U+0152-0153,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212"),
    "/*STYLE*/": text("page/style.css"),
    "/*DATA*/": f"const SAMPLE={js(json.loads(text('page/sample.json')))},SAMPLE_TR={js(json.loads(text('page/sample-tr.json')))},READER={js(text('quota_metro.py'))};",
    "/*SCENE*/": text("page/scene.js"),
    "/*SCRIPT*/": text("page/app.js"),
}.items():
    page = page.replace(mark, value)
for target, csp in (("dist/index.html", CSP), ("dist/artifact/index.html", "")):
    path = ROOT / target
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(page.replace("<!--CSP-->", csp), encoding="utf-8")
    print(target, path.stat().st_size // 1024, "KB")
