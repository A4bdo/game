#!/usr/bin/env python3
"""يبني نسخة الملف الواحد (me400-preview.html) من ملفات الموقع.

  python3 tools/build.py                 # نسخة المراجعة الخاصة (بصور الألعاب مدمجة)
  python3 tools/build.py --public        # نسخة من غير صور المراجعة (الرسومات الاحتياطية)
  python3 tools/build.py --out FILE      # مكان الملف الناتج
"""
import base64, mimetypes, pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent.parent
args = sys.argv[1:]
public = "--public" in args
out_path = None
if "--out" in args:
    out_path = pathlib.Path(args[args.index("--out") + 1])

html = (root / "index.html").read_text(encoding="utf-8")
css = (root / "assets/app.css").read_text(encoding="utf-8")
js = (root / "assets/app.js").read_text(encoding="utf-8")
games = (root / "assets/games.js").read_text(encoding="utf-8")


def data_uri(path: pathlib.Path) -> str:
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    return "data:%s;base64,%s" % (mime, base64.b64encode(path.read_bytes()).decode())


# genre art used by the CSS fallback
def inline_svg(m):
    data = (root / "assets/art" / m.group(1)).read_bytes()
    return 'url("data:image/svg+xml;base64,%s")' % base64.b64encode(data).decode()


css = re.sub(r'url\("(?:assets/)?art/([^"]+)"\)', inline_svg, css)

# cover art (private review assets) -> data URIs
def inline_cover(m):
    rel = m.group(1)
    f = root / rel
    if not f.exists():
        return m.group(0)
    return data_uri(f)


if public:
    # drop the private review covers and every review marker
    games = re.sub(r',\s*img:\s*"assets/covers-review/[^"]+"', "", games)
    games = re.sub(r',\s*note:\s*"[^"]*"', "", games)
    html = re.sub(r'\n<div class="reviewbar".*?</div>\n', "\n", html, flags=re.S)
    html = re.sub(r'\n\s*<div class="wrap reviewfoot">.*?</div>', "", html, flags=re.S)
else:
    games = re.sub(r'"(assets/covers-review/[^"]+)"', lambda m: '"%s"' % inline_cover(m), games)

html = html.replace('<link rel="stylesheet" href="assets/app.css">', "<style>\n%s\n</style>" % css)

# site photos referenced by the theme (backdrop + supplied device stage)
def inline_photo(m):
    f = root / m.group(0)
    return data_uri(f) if f.exists() else m.group(0)

for _pat in (r'url\("backdrop\.webp"\)', r'url\("hero-stage\.webp"\)', "assets/hero-stage\\.webp"):
    css = re.sub(_pat, inline_photo, css)
    html = re.sub(_pat, inline_photo, html)

html = html.replace('<script src="assets/games.js"></script>', "<script>\n%s\n</script>" % games)
html = html.replace('<script src="assets/app.js"></script>', "<script>\n%s\n</script>" % js)

out = out_path or (root.parent / ("me400-preview-public.html" if public else "me400-preview.html"))
out.write_text(html, encoding="utf-8")
print("wrote", out, len(html.encode()), "bytes", "(public)" if public else "(review)")
