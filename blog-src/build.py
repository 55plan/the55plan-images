#!/usr/bin/env python3
"""Static site builder for The 55 Plan blog.

Usage:  python build.py            (writes ./site-out/ -> copy into repo docs/)
Reads:  config.json, affiliates.json, articles/*.md, pages/*.md (optional)
"""
import json, re, shutil, html, datetime, sys
from pathlib import Path
import markdown
from PIL import Image

ROOT = Path(__file__).parent
OUT = ROOT / "site-out"
CFG = json.loads((ROOT / "config.json").read_text())
AFF = json.loads((ROOT / "affiliates.json").read_text())
BASE, PFX = CFG["base_url"].rstrip("/"), CFG["path_prefix"].rstrip("/")
IMG_SRC = ROOT.parent / "post-images"
TODAY = datetime.date.today().isoformat()
DISCLAIMER_SHORT = ("General information only. Not financial advice. "
                    "We are not licensed financial advisers and don't consider your personal situation.")
BANNED = ["marc", "aylene", "apple", "sydney", "cupertino"]  # identifying words: build fails if found


def esc(s): return html.escape(s, quote=True)
def url(path): return f"{PFX}{path}"
def absurl(path): return f"{BASE}{path}"


def parse_front(text):
    m = re.match(r"^---\n(.*?)\n---\n(.*)$", text, re.S)
    meta = {}
    for line in m.group(1).splitlines():
        k, v = line.split(":", 1)
        meta[k.strip()] = v.strip().strip('"')
    return meta, m.group(2)


def render_affiliates(body, state):
    def repl(m):
        key = m.group(1)
        a = AFF.get(key)
        if not a:
            sys.exit(f"Unknown affiliate key {key}")
        if not a.get("url"):
            return f"<!-- AFFILIATE PLACEHOLDER: {key} (no approved link yet; see affiliates.json) -->"
        state["has_affiliate"] = True
        return (f'<aside class="affiliate"><p class="ad-label">#ad</p>'
                f'<p><strong>{esc(a["name"])}.</strong> {esc(a["blurb"])} '
                f'We earn a commission if you sign up through this link. '
                f'<a href="{url("/affiliate-disclosure/")}">How that works</a>.</p>'
                f'<p><a class="btn" rel="sponsored noopener" href="{esc(a["url"])}">{esc(a["cta"])} (#ad)</a></p></aside>')
    return re.sub(r"\{\{affiliate:([a-z0-9_-]+)\}\}", repl, body)


def md(text):
    h = markdown.markdown(text, extensions=["tables", "toc", "sane_lists"], output_format="html5")
    h = re.sub(r'<a href="(https?://[^"]+)"', r'<a rel="noopener" href="\1"', h)
    h = h.replace("<table>", '<div class="tablewrap"><table>').replace("</table>", "</table></div>")
    return h


def layout(title, desc, path, content, *, og_image=None, jsonld=None, kind="website", noindex=False, nav_active=""):
    canonical = absurl(path)
    nav = [("/", "Home"), ("/articles/", "Articles"), ("/calculator/", "Calculator"), ("/about/", "About"),
           ("/disclaimer/", "Disclaimer"), ("/affiliate-disclosure/", "Affiliate disclosure")]
    navhtml = "".join(f'<a href="{url(p)}"{" aria-current=page" if p == nav_active else ""}>{n}</a>' for p, n in nav)
    img = absurl(f"/img/{og_image}") if og_image else absurl("/img/avatar-400.png")
    ld = f'<script type="application/ld+json">{json.dumps(jsonld)}</script>' if jsonld else ""
    robots = '<meta name="robots" content="noindex">' if noindex else ""
    full_title = title if title.startswith(CFG["site_name"]) else f'{title} | {CFG["site_name"]}'
    return f'''<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(full_title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{canonical}">
{robots}
<meta property="og:type" content="{kind}">
<meta property="og:site_name" content="{CFG["site_name"]}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{canonical}">
<meta property="og:image" content="{img}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@{CFG["x_handle"]}">
<link rel="icon" href="{url("/img/favicon.png")}" type="image/png">
<link rel="alternate" type="application/rss+xml" title="{CFG["site_name"]}" href="{url("/feed.xml")}">
<link rel="stylesheet" href="{url("/css/style.css")}">
{ld}
</head>
<body>
<div class="topstrip">General information only. Not financial advice.</div>
<header class="site-header"><div class="wrap">
<a class="brand" href="{url("/")}"><img src="{url("/img/avatar-96.png")}" width="40" height="40" alt=""><span>The 55 <b>Plan</b></span></a>
<nav>{navhtml}</nav>
</div></header>
<main class="wrap">
{content}
</main>
<footer class="site-footer"><div class="wrap">
<p class="foot-disclaimer"><strong>Not financial advice.</strong> {DISCLAIMER_SHORT} Figures and rules change; check the linked ATO, Moneysmart and Services Australia pages before acting, and consider speaking to a licensed financial adviser. <a href="{url("/disclaimer/")}">Full disclaimer</a> · <a href="{url("/affiliate-disclosure/")}">Affiliate disclosure</a></p>
<p>Follow along on X: <a href="{CFG["x_url"]}" rel="noopener">@{CFG["x_handle"]}</a> · <a href="{url("/feed.xml")}">RSS</a> · &copy; {TODAY[:4]} The 55 Plan</p>
</div></footer>
</body>
</html>
'''


def write(path, text):
    p = OUT / path.lstrip("/")
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")


def page_md(name):
    meta, body = parse_front((ROOT / "pages" / f"{name}.md").read_text())
    return meta, body.replace("](/", f"]({PFX}/")


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir()
    shutil.copy(ROOT / "style.css", OUT / "css.tmp")
    (OUT / "css").mkdir()
    css = (OUT / "css.tmp").read_text().replace("{{teal}}", CFG["teal"]).replace("{{orange}}", CFG["orange"])
    (OUT / "css" / "style.css").write_text(css)
    (OUT / "css.tmp").unlink()
    (OUT / "img").mkdir()
    av = Image.open(ROOT.parent / "the55plan-avatar-400x400.png").convert("RGBA")
    av.save(OUT / "img" / "avatar-400.png", optimize=True)
    av.resize((96, 96), Image.LANCZOS).save(OUT / "img" / "avatar-96.png", optimize=True)
    av.resize((64, 64), Image.LANCZOS).save(OUT / "img" / "favicon.png", optimize=True)
    (OUT / ".nojekyll").write_text("")

    # ---- articles
    arts = []
    for f in sorted((ROOT / "articles").glob("*.md")):
        meta, body = parse_front(f.read_text())
        for k in ("slug", "title", "description", "date", "image", "image_alt"):
            assert k in meta, f"{f.name}: missing {k}"
        if len(meta["description"]) > 160:
            print(f"WARNING {f.name}: description {len(meta['description'])} chars (>160)")
        state = {}
        body = render_affiliates(body.replace("](/", f"]({PFX}/"), state)
        words = len(re.sub(r"<[^>]+>", " ", md(body)).split())
        meta.update(body=body, words=words, has_aff=state.get("has_affiliate", False))
        shutil.copy(IMG_SRC / meta["image"], OUT / "img" / meta["image"])
        arts.append(meta)
    arts.sort(key=lambda a: a["date"], reverse=True)

    for a in arts:
        path = f'/articles/{a["slug"]}/'
        mins = max(1, round(a["words"] / 220))
        adbanner = (f'<p class="ad-banner"><strong>#ad</strong> This article contains an affiliate link. '
                    f'<a href="{url("/affiliate-disclosure/")}">Read our disclosure</a>.</p>') if a["has_aff"] else ""
        content = f'''<article class="article">
<p class="crumbs"><a href="{url("/")}">Home</a> / <a href="{url("/articles/")}">Articles</a></p>
<h1>{esc(a["title"])}</h1>
<p class="meta">By The 55 Plan · Published <time datetime="{a["date"]}">{fmt_date(a["date"])}</time>{" · Updated " + fmt_date(a["updated"]) if a.get("updated") and a["updated"] != a["date"] else ""} · {mins} min read</p>
<p class="notice"><strong>General information only. Not financial advice.</strong> We checked figures against the official sources linked below on {fmt_date(a.get("updated", a["date"]))}. They can change.</p>
{adbanner}
<img class="hero" src="{url("/img/" + a["image"])}" width="1600" height="900" alt="{esc(a["image_alt"])}">
{md(a["body"])}
<p class="notice end-notice"><strong>Not financial advice.</strong> This article is general information and doesn't take your objectives, finances or needs into account. <a href="{url("/disclaimer/")}">Read the full disclaimer</a>.</p>
</article>'''
        ld = {"@context": "https://schema.org", "@type": "Article", "headline": a["title"],
              "description": a["description"], "datePublished": a["date"],
              "dateModified": a.get("updated", a["date"]), "image": absurl("/img/" + a["image"]),
              "mainEntityOfPage": absurl(path), "inLanguage": "en-AU",
              "author": {"@type": "Organization", "name": CFG["site_name"]},
              "publisher": {"@type": "Organization", "name": CFG["site_name"]}}
        write(path + "index.html", layout(a["title"], a["description"], path, content,
                                          og_image=a["image"], jsonld=ld, kind="article", nav_active="/articles/"))

    # ---- listing helper
    def cards(items):
        return "".join(f'''<li class="card"><a href="{url("/articles/" + a["slug"] + "/")}"><img src="{url("/img/" + a["image"])}" width="1600" height="900" alt="" loading="lazy"></a>
<div><h3><a href="{url("/articles/" + a["slug"] + "/")}">{esc(a["title"])}</a></h3><p class="meta">{fmt_date(a["date"])}</p><p>{esc(a["description"])}</p></div></li>''' for a in items)

    home = f'''<section class="hero-block">
<h1>Retiring at 55 on A$15k a month. Real numbers, shown in full.</h1>
<p class="lead">We're two Aussies aged 50 with a paid-off home. Here we turn our best weekly X threads into longer guides on super, tax and the 55 to 60 bridge, with every figure checked against the ATO, Moneysmart or Services Australia.</p>
<p><a class="btn" href="{url("/calculator/")}">Try the free calculator</a> <a class="btn btn-ghost" href="{url("/articles/")}">Read the articles</a> <a class="btn btn-ghost" href="{CFG["x_url"]}" rel="noopener">Follow @{CFG["x_handle"]} on X</a></p>
</section>
<section class="notice"><strong>New: free retire-at-55 calculator.</strong> See how long your money could last through the bridge to 60, super and the Age Pension, with stress tests. <a href="{url("/calculator/")}">Open the calculator</a>. General information only.</section>
<section><h2>Latest articles</h2><ul class="cards">{cards(arts[:6])}</ul></section>
<section class="notice"><strong>General information only. Not financial advice.</strong> We are not licensed financial advisers. <a href="{url("/disclaimer/")}">Read the disclaimer</a>.</section>'''
    write("/index.html", layout(CFG["site_name"] + ": retiring at 55 on A$15k a month (Australia)",
          "Two anonymous Aussies aged 50 share real numbers on super, tax and the 55 to 60 bridge as they plan to retire at 55. General information only.",
          "/", home, nav_active="/",
          jsonld={"@context": "https://schema.org", "@type": "WebSite", "name": CFG["site_name"], "url": absurl("/"), "inLanguage": "en-AU"}))
    write("/articles/index.html", layout("Articles", "Long-form guides on Australian super, tax, preservation age and the Age Pension for people planning to retire early.",
          "/articles/", f'<h1>Articles</h1><ul class="cards">{cards(arts)}</ul>', nav_active="/articles/"))

    # ---- calculator (static page + plain JS, no build step for the JS)
    cdir = ROOT / "calculator"
    (OUT / "calculator").mkdir(exist_ok=True)
    shutil.copy(cdir / "calculator.js", OUT / "calculator" / "calculator.js")
    cstate = {}
    chtml = (cdir / "calculator.html").read_text()
    chtml = chtml.replace("{{PFX}}", PFX).replace("{{X_URL}}", CFG["x_url"]).replace("{{X_HANDLE}}", CFG["x_handle"])
    chtml = render_affiliates(chtml, cstate)
    if cstate.get("has_affiliate"):
        chtml = chtml.replace('<section class="calc-answer"', f'<p class="ad-banner"><strong>#ad</strong> This page contains an affiliate link. <a href="{url("/affiliate-disclosure/")}">Read our disclosure</a>.</p>\n<section class="calc-answer"', 1)
    cdesc = "Free retire-at-55 calculator for Australians: how long your money lasts, the bridge to 60, super drawdown and Age Pension estimate. General information only."
    cld = {"@context": "https://schema.org", "@type": "WebApplication", "name": "The 55 Plan retire-at-55 calculator",
           "url": absurl("/calculator/"), "applicationCategory": "FinanceApplication", "operatingSystem": "Any (web browser)",
           "inLanguage": "en-AU", "isAccessibleForFree": True, "offers": {"@type": "Offer", "price": "0", "priceCurrency": "AUD"},
           "publisher": {"@type": "Organization", "name": CFG["site_name"]}}
    write("/calculator/index.html", layout("Retire-at-55 calculator (free, Australia)", cdesc, "/calculator/", chtml,
          og_image=None, jsonld=cld, nav_active="/calculator/"))

    # ---- static pages
    aff_active = [a for a in AFF.values() if isinstance(a, dict) and a.get("url")]
    for name, path, nav in (("about", "/about/", "/about/"), ("disclaimer", "/disclaimer/", "/disclaimer/"),
                            ("affiliate-disclosure", "/affiliate-disclosure/", "/affiliate-disclosure/")):
        meta, body = page_md(name)
        if name == "affiliate-disclosure":
            live = ("Programmes with a live link on this site right now: " + ", ".join(a["name"] for a in aff_active) + "."
                    if aff_active else "There are no live affiliate links on this site right now. If that changes, every link will be labelled #ad.")
            body = body.replace("{{affiliate_status}}", live)
        write(path + "index.html", layout(meta["title"], meta["description"], path,
              f'<article class="article page"><h1>{esc(meta["title"])}</h1>{md(body)}</article>', nav_active=nav))

    write("/404.html", layout("Page not found", "That page doesn't exist.", "/404.html",
          f'<h1>Page not found</h1><p><a href="{url("/")}">Back to the home page</a>.</p>', noindex=True))

    # ---- sitemap, robots, feed
    urls = [("/", TODAY), ("/articles/", TODAY), ("/calculator/", TODAY), ("/about/", TODAY), ("/disclaimer/", TODAY), ("/affiliate-disclosure/", TODAY)]
    urls += [(f'/articles/{a["slug"]}/', a.get("updated", a["date"])) for a in arts]
    write("/sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
          "".join(f"  <url><loc>{absurl(p)}</loc><lastmod>{d}</lastmod></url>\n" for p, d in urls) + "</urlset>\n")
    write("/robots.txt", f"User-agent: *\nAllow: /\n\nSitemap: {absurl('/sitemap.xml')}\n")
    items = "".join(f'<item><title>{esc(a["title"])}</title><link>{absurl("/articles/" + a["slug"] + "/")}</link><guid>{absurl("/articles/" + a["slug"] + "/")}</guid><pubDate>{rfc822(a["date"])}</pubDate><description>{esc(a["description"])}</description></item>' for a in arts)
    write("/feed.xml", f'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>{CFG["site_name"]}</title><link>{absurl("/")}</link><description>{esc(CFG["tagline"])}</description><language>en-AU</language>{items}</channel></rss>')

    # ---- safety checks: identifying words, disclaimer on every page
    bad = 0
    for p in OUT.rglob("*.html"):
        t = p.read_text().lower()
        text_only = re.sub(r"<[^>]+>", " ", t)
        for w in BANNED:
            if re.search(rf"\b{w}\b", text_only):
                print(f"IDENTIFYING WORD '{w}' in {p}"); bad += 1
        if "not financial advice" not in t:
            print(f"MISSING DISCLAIMER in {p}"); bad += 1
    for p in OUT.rglob("*.js"):
        t = p.read_text().lower()
        for w in BANNED:
            if re.search(rf"\b{w}\b", t):
                print(f"IDENTIFYING WORD '{w}' in {p}"); bad += 1
    if bad:
        sys.exit("Build failed safety checks")
    print(f"Built {len(arts)} articles -> {OUT}")


def fmt_date(d):
    return datetime.date.fromisoformat(d).strftime("%-d %B %Y")


def rfc822(d):
    return datetime.date.fromisoformat(d).strftime("%a, %d %b %Y 00:00:00 +1100")


if __name__ == "__main__":
    main()
