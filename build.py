"""Build ohMySite's standalone HTML pages from the local editorial content."""
import html
import json
from pathlib import Path
import re
import subprocess
import shutil

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
ORIGIN = "https://ohmysite.icedblkamericano.chatgpt.site"
SITE = {
    item["slug"]: item
    for item in json.loads((ROOT / "content/sites.json").read_text(encoding="utf-8"))
}

SITE_ROUTES = json.loads((ROOT / "content/site_routes.json").read_text(encoding="utf-8"))

POSTS = {
    "multica": {
        "title": "一张工单如何驱动多个 Agent",
        "series": "拆解 Multica",
        "group": "systems",
        "label": "Agent 系统",
        "date": "2026-12-01",
        "summary": "从一张 Issue 出发，看 Multica 怎么派单、重领、恢复，以及 Squad 如何把结果交给下一位 Agent。",
        "site": "multica-architecture-zh",
        "cta": "打开完整运行模拟",
    },
    "model-frontier": {
        "title": "固定落后几个月，模型差距会越来越大吗？",
        "series": "模型研究",
        "group": "models",
        "label": "模型研究",
        "date": "2026-11-10",
        "summary": "用绝对差和相对倍数拆开一个常见判断，再看 METR 任务时长与 ECI 快照能支持什么。",
        "site": "model-frontier-gap-study",
        "cta": "查看完整研究图表",
    },
    "fable": {
        "title": "怎样读一次模型发布？以 Claude Fable 5.2 为例",
        "series": "发布观察",
        "group": "models",
        "label": "模型研究",
        "date": "2026-11-10",
        "summary": "从发布定价和生成速度出发，算一次调用多少钱，再回到完整任务的耗时和成功成本。",
        "site": "fable-52-field-notes",
        "cta": "打开原发布观察",
    },
    "harness": {
        "title": "拆解三种 Coding Agent 的 Harness",
        "series": "运行机制",
        "group": "systems",
        "label": "Agent 系统",
        "date": "2026-11-09",
        "summary": "用一次修复任务，比较 Claude Code、Codex 和 DeepSeek Harness 如何组织模型、工具与会话。",
        "site": "agent-harness-anatomy-20261109",
        "cta": "打开三个工具的交互对照",
    },
}

POSTS.update({'agent-future': {'title': 'Agent 会成为软件的任务入口吗？',
                  'series': 'Agent 发展方向',
                  'group': 'systems',
                  'label': 'Agent 系统',
                  'date': '2026-12-07',
                  'summary': '从一次版本发布看 Agent OS 的机会，以及专业软件为什么仍会保留用户入口。',
                  'site': 'agent-harness-anatomy-20261109',
                  'cta': '阅读站内 Harness 拆解'},
 'agent-os-design': {'title': '一个研发任务怎样交给分层自治的 Agent OS',
                     'series': 'Agent 发展方向',
                     'group': 'systems',
                     'label': 'Agent 系统',
                     'date': '2026-12-07',
                     'summary': '用修复、测试和提交评审三个环节，划分全局治理与局部执行的职责。',
                     'site': 'agent-harness-anatomy-20261109',
                     'cta': '阅读站内 Harness 拆解'},
 'agent-runtime-handoff': {'title': '从 Codex 交接给 Claude Code，需要保留什么？',
                           'series': 'Agent 发展方向',
                           'group': 'systems',
                           'label': 'Agent 系统',
                           'date': '2026-12-07',
                           'summary': '从主流工具管理的执行对象出发，区分恢复会话、恢复工作流和跨工具接手。',
                           'site': 'agent-harness-anatomy-20261109',
                           'cta': '阅读站内 Harness 拆解'},
 'ohmyworkpanel-rsi-efficiency': {'title': 'Agent 运行完成率 90%，为什么实际交付率只有 85%？',
                                  'series': 'Agent 系统效能',
                                  'group': 'systems',
                                  'label': 'Agent 系统',
                                  'date': '2026-12-17',
                                  'summary': '基于 ohMyWorkPanel PR #25 的协作复核与验收记录，拆解有效产出、独立验收、最终交付，并试算串并行派工效率。',
                                  'site': 'ohmyworkpanel-design-1105',
                                  'cta': '查看 ohMyWorkPanel 项目设计'}})

NAV = [
    ("home", "文章", "index.html"),
    ("topics", "专题", "topics.html"),
    ("projects", "项目", "projects.html"),
    ("about", "关于", "about.html"),
]


def esc(text):
    return html.escape(text, quote=True)


def article_toc(prose, levels=(2,)):
    """Use the rendered Markdown headings and their Pandoc-generated IDs."""
    entries = []
    for level, attrs, label in re.findall(r'<h([2-3])\b([^>]*)>(.*?)</h\1>', prose, re.S):
        if int(level) not in levels:
            continue
        # Pandoc may wrap the opening tag before a long id attribute.
        anchor = re.search(r'\s+id="([^"]+)"', attrs)
        if anchor:
            label = " ".join(html.unescape(re.sub(r"<[^>]+>", "", label)).split())
            entries.append(f'<li><a href="#{esc(html.unescape(anchor[1]))}">{esc(label)}</a></li>')
    return "".join(entries)


def special_link(slug, label=None):
    item = SITE[slug]
    return f'<a href="{esc(SITE_ROUTES[slug])}">{esc(label or item["title"])}</a>'


def site_header(active):
    nav = "".join(
        f'<a href="/{file}"{" aria-current=" + chr(34) + "page" + chr(34) if key == active else ""}>{name}</a>'
        for key, name, file in NAV
    )
    return f'''<div class="oh-shell"><div class="oh-shell-inner">
  <a class="oh-logo" href="/index.html" aria-label="ohMySite 首页"><span aria-hidden="true">o.</span>ohMySite</a>
  <nav class="oh-links" aria-label="主导航">{nav}</nav>
  <a class="oh-github" href="/about.html#resources">资料</a>
</div></div>'''


def shared_design(page, skin, active, *, embedded=False):
    if "<head>" not in page or "</head>" not in page:
        return page
    apps = {"ohmyworkpanel", "domain-knowledge", "little-flywheel", "workbench-prototype", "workbench-review"}
    kind = "app" if skin in apps else "editorial"
    page = re.sub(r'<html(?=\s|>)', f'<html data-oh-page="{skin}" data-oh-kind="{kind}"', page, count=1)
    page = re.sub(r'<link rel="stylesheet" href="/specials/special-shell.css">\s*', "", page)
    page = re.sub(r'(<meta name="theme-color" content=")[^"]+(">)', r'\g<1>#f7f8f3\2', page)
    page = page.replace("</head>", '<link rel="stylesheet" href="/assets/ohmysite.css">\n</head>', 1)
    page = re.sub(r'<nav class="ohmysite-migration-nav"[^>]*>.*?</nav>', "", page, count=1, flags=re.S)
    if not embedded:
        page = re.sub(r'(<body\b[^>]*>)(\s*<a class="skip(?:-link)?"[^>]*>.*?</a>)?', lambda m: m[1] + (m[2] or "") + "\n" + site_header(active), page, count=1, flags=re.S)
    return page


def layout(title, description, active, body, path):
    base = "../" if "/" in path else "./"
    full_title = "ohMySite · 拆解 Agent 系统，记录工程实践" if path == "index.html" else f"{title} · ohMySite"
    return f'''<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f8f9f5">
  <meta name="description" content="{esc(description)}">
  <meta property="og:title" content="{esc(full_title)}">
  <meta property="og:description" content="{esc(description)}">
  <meta property="og:url" content="{ORIGIN}/{path if path != 'index.html' else ''}">
  <title>{esc(full_title)}</title>
  <link rel="stylesheet" href="{base}styles.css">
  <link rel="stylesheet" href="{base}assets/ohmysite.css">
  <script defer src="{base}blog.js"></script>
</head>
<body>
<a class="skip" href="#main">跳到正文</a>
{site_header(active)}
<main id="main">{body}</main>
<footer class="footer"><div class="wrap"><a href="{base}index.html" class="footer-logo">ohMySite<span>.</span></a><span>icedblkamericano · Agent 工程笔记</span><a href="{base}about.html">关于本站</a></div></footer>
</body>
</html>'''


def write_page(path, title, description, active, body):
    dest = DIST / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(layout(title, description, active, body, path) + "\n", encoding="utf-8")


def article_meta(post):
    return f'<span class="category">{esc(post["label"])}</span><time datetime="{post["date"]}">{post["date"].replace("-", ".")}</time>'


BRIEFINGS = {
    day: {**issue, "group": "briefings", "label": "AI 简报", "date": day}
    for day, issue in json.loads((ROOT / "content/briefings/index.json").read_text(encoding="utf-8")).items()
}


def article_row(post, href):
    return (
        f'<li class="post-row" data-group="{post["group"]}">'
        f'<div class="row-meta">{article_meta(post)}</div>'
        f'<div><h3><a href="{href}">{esc(post["title"])}</a></h3><p>{esc(post["summary"])}</p></div>'
        f'<a class="row-action" href="{href}" aria-label="阅读 {esc(post["title"])}">阅读</a></li>'
    )


def briefings():
    issues = sorted(BRIEFINGS.items(), reverse=True)
    rows = "".join(article_row(issue, f"./{day}.html") for day, issue in issues)
    body = f'''
<section class="wrap page-shell">
  <div class="page-head"><h1>AI 简报归档</h1><p>AI 新闻与 Agent 技术推荐，按北京时间从新到旧排列。</p></div>
  <ul class="post-list">{rows}</ul>
</section>'''
    write_page("briefings/index.html", "AI 简报归档", "按北京时间归档的 AI 新闻与 Agent 技术推荐。", "home", body)
    for day, issue in issues:
        prose = subprocess.run(
            ["pandoc", "-f", "gfm", "-t", "html5", str(ROOT / f"content/briefings/{day}.md")],
            check=True, text=True, capture_output=True,
        ).stdout
        toc = article_toc(prose)
        body = f'''
<div class="wrap article-shell">
  <div class="article-heading">
    <a class="breadcrumb" href="./index.html">AI 简报归档</a>
    <div class="row-meta">{article_meta(issue)}<span>北京时间</span><span>icedblkamericano</span></div>
    <h1>{esc(issue["title"])}</h1>
    <p>{esc(issue["summary"])}</p>
  </div>
  <div class="reader">
    <aside class="toc"><nav aria-label="文章目录"><h2>本文目录</h2><ol>{toc}</ol></nav></aside>
    <article class="prose">{prose}</article>
  </div>
</div>'''
        write_page(f"briefings/{day}.html", issue["title"], issue["summary"], "home", body)


DISCUSSION_PATH = "discussions/agent-directions.html"
DISCUSSION = {
    "title": "Agent 的发展方向",
    "summary": "从 Copilot 到 Agent OS，沿七个架构平面讨论长期记忆、可靠执行，以及 Codex 与 Claude Code 怎样交接同一个任务。",
    "date": "2026-12-07", "group": "systems", "label": "研究文章",
}


def reader_page(path, title, summary, active, back, back_label, meta, prose):
    toc = article_toc(prose)
    body = f'''<div class="wrap article-shell"><header class="article-heading">
      <a class="breadcrumb" href="{back}">{esc(back_label)}</a>
      <div class="row-meta">{meta}</div><h1>{esc(title)}</h1><p>{esc(summary)}</p></header>
      <div class="reader"><aside class="toc"><nav aria-label="文章目录"><h2>本文目录</h2><ol>{toc}</ol></nav></aside>
      <article class="prose">{prose}</article></div></div>'''
    write_page(path, title, summary, active, body)


def discussion_page():
    markdown = (ROOT / "content/discussions/agent-directions.md").read_text().split("\n", 1)[1]
    # Keep the article title in the shared header and nest its nine parts below it.
    markdown = re.sub(r'^(#{1,5}) ', r'#\1 ', markdown, flags=re.M)
    markdown = re.sub(r'^### (导读|延伸阅读与源码入口)', r'## \1', markdown, flags=re.M)
    prose = subprocess.check_output(["pandoc", "--wrap=none", "-f", "gfm", "-t", "html5"], input=markdown, text=True)
    for number, part in enumerate("一二四七八九", 1):
        prose = prose.replace(f'<h2 id="第{part}部分', f'<span id="turn-{number}"></span><h2 id="第{part}部分', 1)
    notes = "".join(f'<li><a href="/posts/{slug}.html">{esc(post["title"])}</a></li>' for slug, post in POSTS.items() if post["series"] == "Agent 发展方向")
    prose += f'<h2 id="notes">延伸阅读：三篇工程短文</h2><ul>{notes}</ul>'
    reader_page(DISCUSSION_PATH, DISCUSSION["title"], DISCUSSION["summary"], "topics",
                "/topics.html#systems", "专题 / Agent 系统", article_meta(DISCUSSION), prose)


COLUMNS = [
    ("news", "Agent News", "Agent 新闻", "按日期查阅 AI 新闻、技术推荐与一手来源。"),
    ("systems", "Agent Systems", "Agent 系统", "从一次工具调用，读到跨 Runtime 交接与多 Agent 调度。"),
    ("learn", "Learn Agents", "Agent 学习", "选择编码工具，跟着执行链理解 Harness，再读模型评测。"),
    ("practice", "Agent in Practice", "Agent 实践", "打开项目原型，试一次任务交接或知识版本核对。"),
]


def column_cards():
    return '<div class="column-grid">' + "".join(
        f'<a class="column-card" href="/topics.html#{slug}"><small lang="en">{english}</small><strong>{name}</strong><span>{summary}</span></a>'
        for slug, english, name, summary in COLUMNS
    ) + '</div>'


def entry_list(entries):
    rows = []
    for title, summary, label, href in entries:
        heading = f'<a href="{esc(href)}">{esc(title)}</a>' if href else esc(title)
        detail = f'<p>{esc(summary)}</p>' if summary else ''
        rows.append(f'<li><div><h3>{heading}</h3>{detail}</div><span class="entry-meta">{esc(label)}</span></li>')
    return '<ul class="entry-list">' + "".join(rows) + '</ul>'


def section_menu(items, label):
    links = "".join(f'<li><a href="#{slug}">{esc(name)}</a></li>' for slug, name in items)
    return f'<nav class="section-menu" aria-label="{label}"><ol>{links}</ol></nav>'


def home():
    hero = POSTS["multica"]
    entries = [(DISCUSSION, "/" + DISCUSSION_PATH)]
    entries.extend((post, f"./posts/{slug}.html") for slug, post in POSTS.items() if post["series"] != "Agent 发展方向")
    entries.extend((issue, f"./briefings/{day}.html") for day, issue in BRIEFINGS.items())
    rows = [article_row(post, href) for post, href in sorted(entries, key=lambda pair: pair[0]["date"], reverse=True)]
    body = f'''
<section class="wrap home-hero">
  <div class="masthead">
    <p class="byline"><span></span> icedblkamericano 的个人博客</p>
    <h1>ohMySite<span>.</span></h1>
    <h2>拆解 Agent 系统，<br>记录工程实践。</h2>
    <p class="hero-lead">我写编码 Agent 怎么运行、多个 Agent 怎么协作，以及这些设计在自己的项目里是怎么落地的。</p>
    <div class="actions"><a class="button solid" href="#posts">浏览文章</a><a class="button quiet" href="/specials/agent-atlas/index.html">Agent 工程地图</a><a class="button quiet" href="./projects.html">查看项目</a></div>
  </div>
  <article class="featured">
    <a class="cover" href="./posts/multica.html" tabindex="-1" aria-hidden="true"><img src="./assets/multica-cover.webp" alt="" width="1200" height="800" fetchpriority="high"></a>
    <div class="featured-copy"><div class="row-meta"><span class="category">精选 · 拆解 Multica</span><time datetime="{hero['date']}">{hero['date'].replace('-', '.')}</time></div>
      <h2><a href="./posts/multica.html">{esc(hero['title'])}</a></h2><p>{esc(hero['summary'])}</p>
      <a class="text-link" href="./posts/multica.html">阅读全文</a>
    </div>
  </article>
</section>
<nav class="wrap column-nav" aria-label="四个专题">{column_cards()}</nav>
<section class="archive" id="posts">
  <div class="wrap archive-inner">
    <div class="archive-head"><h2>最近文章</h2><div class="post-filters" role="group" aria-label="按主题筛选文章">
      <button type="button" data-filter="all" aria-pressed="true">全部</button>
      <button type="button" data-filter="systems" aria-pressed="false">Agent 系统</button>
      <button type="button" data-filter="models" aria-pressed="false">模型研究</button>
      <button type="button" data-filter="briefings" aria-pressed="false">AI 简报</button>
    </div></div><p class="visually-hidden" id="filter-status" role="status"></p>
    <ul class="post-list">{"".join(rows)}</ul>
    <p class="after-grid"><a class="text-link" href="./briefings/index.html">按日期浏览 AI 简报</a></p>
  </div>
</section>
<section class="wrap home-related"><div><h2>沿一个问题继续读</h2><p>从 Harness 到团队调度，或从一次模型发布走到长期能力曲线。</p></div><a class="button quiet" href="./topics.html">浏览专题</a></section>'''
    write_page("index.html", "ohMySite", "icedblkamericano 的个人博客。拆解 Agent 系统，记录工程实践。", "home", body)


def demo():
    scenarios = [
        ("正常交付", "queued → dispatched → running → completed", "Daemon 有空闲槽位后领取任务。工具完成执行并回传，团队在 Issue 中检查交付结果。"),
        ("Runtime 离线", "queued → 等待原 Runtime → dispatched", "此例中任务先入队，Runtime 随后离线。原 Runtime 在宽限期内恢复后可以继续领取。"),
        ("领取响应丢失", "dispatched → 准备租约过期 → 重新领取", "数据库已经写入派发，但没有 Start 确认。满足窗口和租约条件后，同一 Runtime 可重领任务，刷新派发时间。"),
    ]
    entries = "".join(
        f'<details{" open" if i == 0 else ""}><summary>{name}</summary><div class="run-case"><code>{status}</code><p>{desc}</p></div></details>'
        for i, (name, status, desc) in enumerate(scenarios)
    )
    return f'<section class="inline-demo" aria-label="三种运行场景"><h3>跟一遍运行状态</h3>{entries}</section>'


def post_page(slug, post):
    markdown = ROOT / f"content/posts/{slug}.md"
    body = subprocess.run(
        ["pandoc", "-f", "gfm", "-t", "html5", str(markdown)],
        check=True,
        text=True,
        capture_output=True,
    ).stdout
    body = body.replace("<!-- RUN_DEMO -->", demo())
    if slug == "multica":
        body = '<p class="inline-demo"><strong>深度版：</strong> <a href="/anatomy/multica.html">Multica：4+1 架构、调度与运维</a></p>' + body

    toc = article_toc(body)
    cover = (
        '<figure class="article-cover"><img src="../assets/multica-cover.webp" alt="连接到同一张白色卡片的电路板" width="1200" height="800"></figure>'
        if slug == "multica" else ""
    )
    related_posts = {
        "agent-runtime-handoff": "agent-future",
        "agent-os-design": "agent-runtime-handoff",
        "agent-future": "agent-os-design",
        "harness": "multica",
        "fable": "model-frontier",
        "model-frontier": "fable",
    }
    in_discussion = post["series"] == "Agent 发展方向"
    breadcrumb = f'<a class="breadcrumb" href="/{DISCUSSION_PATH}">{esc(DISCUSSION["title"])}</a>' if in_discussion else '<a class="breadcrumb" href="../index.html#posts">文章</a>'
    if slug in related_posts:
        target = related_posts[slug]
        next_url, next_title = f"./{target}.html", POSTS[target]["title"]
    else:
        next_url, next_title = "../projects.html#ohmyworkpanel", "ohMyWorkPanel"
    highlight = ""
    cta = special_link(post["site"], post["cta"])
    if slug == "harness":
        detail = "../specials/harness.html"
        highlight = f'''<section class="inline-demo harness-entry" aria-labelledby="harness-full">
  <h2 id="harness-full">完整拆解与交互演示</h2>
  <p>在站内切换三种工具的执行链，也可以直接查看架构对比和逐条阅读笔记。</p>
  <ul>
    <li><a href="{detail}#loop">试走一遍执行链路</a></li>
    <li><a href="{detail}#compare">查看架构对比</a></li>
    <li><a href="{detail}#sources">展开站内阅读笔记</a></li>
  </ul>
</section>'''
        cta = f'<a href="{detail}">打开完整专题</a>'
    body = f'''
<div class="wrap article-shell">
  <div class="article-heading">
    {breadcrumb}
    <div class="row-meta">{article_meta(post)}<span>icedblkamericano</span></div>
    <h1>{esc(post["title"])}</h1>
    <p>{esc(post["summary"])}</p>
  </div>
  {cover}
  <div class="reader">
    <aside class="toc"><nav aria-label="文章目录"><h2>本文目录</h2><ol>{toc}</ol></nav></aside>
    <article class="prose">
      {highlight + chr(10) + '      ' if highlight else ''}{body}
      <div class="post-end"><p>{cta}</p><p class="read-next"><span>相关阅读</span><a href="{next_url}">{esc(next_title)}</a></p></div>
    </article>
  </div>
</div>'''
    write_page(f"posts/{slug}.html", post["title"], post["summary"], "home", body)


def anatomy():
    catalog = json.loads((ROOT / "content/anatomy/catalog.json").read_text(encoding="utf-8"))
    payload = []
    for entry in catalog:
        key = entry["key"]
        page = f"anatomy/{key}.html"
        title = f'{entry.get("headline", entry["title"])} · 拆解系列'
        path = ROOT / f"content/anatomy/{key}.md"
        prose = subprocess.run(
            ["pandoc", "-f", "gfm", "-t", "html5", str(path)],
            check=True, text=True, capture_output=True,
        ).stdout
        toc = article_toc(prose, levels=(2, 3) if key == "multica" else (2,))
        body = f'''
<div class="wrap article-shell">
  <div class="article-heading">
    <a class="breadcrumb" href="/topics.html#source-analysis">专题 / 源码与工具 / 源码拆解</a>
    <div class="row-meta"><span class="category">拆解系列</span><span>{esc(entry["scope"])}</span></div>
    <h1>{esc(entry.get("headline", entry["title"]))}</h1>
    <p>{esc(entry["summary"])}</p>
  </div>
  <div class="reader">
    <aside class="toc"><nav aria-label="文章目录"><h2>本文目录</h2><ol>{toc}</ol></nav></aside>
    <article class="prose">{prose}</article>
  </div>
</div>'''
        write_page(page, title, entry["summary"], "topics", body)
        payload.append({**entry, "url": "/" + page})
    inv = DIST / "specials/agent-atlas/anatomy.js"
    inv.write_text("const anatomyInventory = " + json.dumps(payload, ensure_ascii=False, indent=2) + ";\n", encoding="utf-8")


def topics():
    def post_entry(slug):
        item = POSTS[slug]
        return item["title"], item["summary"], item["series"], f"/posts/{slug}.html"

    groups = {
        "news": [(issue["title"], issue["summary"], day, f"/briefings/{day}.html") for day, issue in sorted(BRIEFINGS.items(), reverse=True)],
        "systems": [(DISCUSSION["title"], DISCUSSION["summary"], "研究文章", "/" + DISCUSSION_PATH),
                    post_entry("multica"), post_entry("harness")],
        "learn": [("Agent 工程地图", "按问题切换阅读路线，搜索工具、项目和模型研究。", "交互地图", "/specials/agent-atlas/index.html"),
                  ("编码 Agent 工具导览", "对照六种工具的安装方法、使用场景和选型取舍。", "工具指南", "/specials/tool-fieldguide/index.html"),
                  ("走一遍 Harness 的执行循环", "切换三种编码工具，观察同一任务怎样调模型、用工具与保存会话。", "交互演示", "/specials/harness.html"),
                  post_entry("model-frontier"), post_entry("fable")],
        "practice": [("ohMyWorkPanel", "在项目群的任务队列里查看谁正在执行、下一步交给谁。", "项目原型", "/projects.html#ohmyworkpanel"),
                     ("小飞轮 · domain-knowledge", "打开知识条目，追踪来源版本和生成流水线。", "项目原型", "/projects.html#domain-knowledge")],
    }
    tools = json.loads((ROOT / "content/anatomy/catalog.json").read_text())
    catalog = entry_list([(t.get("headline", t["title"]), t["summary"], t["scope"], f'/anatomy/{t["key"]}.html') for t in tools])
    sections = []
    for slug, english, name, summary in COLUMNS:
        extra = ""
        if slug == "systems":
            extra = f'<section id="source-analysis" class="subcatalog"><h3>源码与工具 / 源码拆解</h3>{catalog}</section>'
        elif slug == "news":
            extra = '<a class="text-link" href="/briefings/index.html">按日期浏览全部简报</a>'
        sections.append(f'<section id="{slug}" class="directory-section"><header><span lang="en" class="section-kicker">{english}</span><h2>{name}</h2><p>{summary}</p></header>{entry_list(groups[slug])}{extra}</section>')
    menu = section_menu([(slug, name) for slug, _, name, _ in COLUMNS], "专题目录")
    body = f'''<section id="top" class="wrap page-shell"><header class="page-head"><h1>专题</h1><p>按新闻、系统、学习和实践查阅 Agent 工程笔记。</p></header>
    <div class="directory">{menu}<div>{"".join(sections)}</div></div></section>'''
    write_page("topics.html", "专题", "按四个栏目的目录查阅 Agent 工程文章、源码拆解与互动项目。", "topics", body)


def projects():
    demos = [
        ("ohmyworkpanel", "多 Agent 协作", "ohMyWorkPanel", "团队里的任务由谁接手，执行到哪一步，结果又交给谁？这个工作台把 Agent、任务和交付记录放进同一个项目群。", "选择一个项目群，再打开右侧的「队列」，查看群里的待办任务。", "ohmyworkpanel"),
        ("domain-knowledge", "代码与领域知识", "小飞轮 · domain-knowledge", "代码改了，依赖它的知识也要更新。小飞轮把从源码中整理的条目放进知识库，供人查阅、比较版本和确认变更。", "从目录打开一条知识，再切到「流水线」，看看知识生成经过哪些步骤。", "little-flywheel"),
    ]
    cards = []
    for anchor, category, title, intro, instruction, folder in demos:
        path = "/specials/" + folder + "/"
        cards.append(f'''<article class="studio-project" id="{anchor}"><span class="category">{category}</span>
          <h2>{title}</h2><p>{intro}</p><div class="demo-caption"><span>{instruction}</span><a href="{path}index.html">单独打开原型</a></div>
          <iframe src="{path}embed.html" title="{title} 交互原型" loading="lazy"></iframe></article>''')
        source = (ROOT / "content/specials" / folder / "index.html").read_text()
        (DIST / "specials" / folder / "embed.html").write_text(shared_design(source, folder, "projects", embedded=True))
    menu = section_menu([(anchor, title) for anchor, _, title, *_ in demos], "项目目录")
    body = '<section class="wrap page-shell"><div class="page-head"><h1>项目</h1><p>两个可以动手试的 Agent 工程项目。原型使用示例数据。</p></div><div class="directory">' + menu + '<div>' + "".join(cards) + '<p><a class="text-link" href="/about.html#resources">项目源码与外部资料</a></p></div></div></section>'
    write_page("projects.html", "项目", "在站内体验多 Agent 协作与领域知识工作台。", "projects", body)


def about():
    interviews = entry_list([
        ("腾讯一面", "", "待补充", None),
        ("阿里 Qoder 一面", "", "待补充", None),
        ("阿里 Qoder 二面", "当 Agent 可以直接读代码，知识平台还有什么价值？", "面经", "/interviews/qoder.html"),
        ("阿里 Qoder HR 面", "", "待补充", None),
        ("蚂蚁一面", "", "待补充", None),
        ("蚂蚁二面", "", "待补充", None),
        ("蚂蚁 HR 面", "", "待补充", None),
        ("深信服一面", "", "待补充", None),
        ("企业微信 AI 应用后台 · 模拟面试", "多 Agent 调度、任务交接与工作区恢复。", "模拟练习", "/interviews/wecom-practice.html"),
    ])
    menu = section_menu([("profile", "工程经历"), ("interviews", "Agent 面经"), ("resources", "外部资料")], "关于目录")
    body = f'''<section class="wrap page-shell"><div class="page-head"><h1>关于</h1><p>你好，我是 icedblkamericano，一名做 Agent 应用的工程师。</p></div>
    <div class="directory">{menu}<div class="about-prose"><section id="profile" class="profile-section"><h2>工程经历</h2><p>我从企业后端和版本交付做起。今天做研发，我会把一项需求拆成 Agent 能接手的步骤，为每一步约定输入、产物和验收方式。执行器可以并行工作，遇到需求冲突或连续失败时，人要能看到现场，决定下一步。</p>
    <p>我做过多 Agent 协作平台，也带队做过从代码生成领域知识的流水线。前者让我反复考虑工具权限和任务交接，后者让我养成一个习惯：看到一段生成的说明，先问它来自哪一版代码，代码改了又该由谁更新。</p>
    <p><a class="text-link" href="/projects.html">体验这两个项目</a></p></section>
    <section id="interviews" class="profile-section"><h2>Agent 面经</h2>{interviews}</section>
    <section id="resources" class="profile-section"><h2>外部资料</h2>
    <ul><li><a href="https://github.com/linlisWorkTeam">GitHub 主页</a></li><li><a href="https://github.com/linlisWorkTeam/ohMyWorkPanel">ohMyWorkPanel 源码</a></li><li><a href="https://github.com/linlisWorkTeam/domain-knowledge">domain-knowledge 源码</a></li></ul></section></div></div></section>'''
    write_page("about.html", "关于", "icedblkamericano 的工程经历、Agent 面经和项目源码。", "about", body)
    for slug, title, summary, label in [
        ("qoder", "阿里 Qoder 二面", "当 Agent 可以直接读代码，知识平台还有什么价值？", "面试记录"),
        ("wecom-practice", "企业微信 AI 应用后台 · 模拟面试", "从执行器离线后的任务归属，追问到工作区恢复与交付验证。", "模拟练习"),
    ]:
        article = subprocess.check_output(["pandoc", "--wrap=none", "-f", "gfm", "-t", "html5", str(ROOT / f"content/interviews/{slug}.md")], text=True)
        reader_page(f"interviews/{slug}.html", title, summary, "about", "/about.html#interviews",
                    "关于 / Agent 面经", f'<span class="category">{label}</span>', article)


if __name__ == "__main__":
    shutil.copytree(ROOT / "content/specials", DIST / "specials", dirs_exist_ok=True)
    shutil.copyfile(ROOT / "content/design/system.css", DIST / "assets/ohmysite.css")
    for source in (ROOT / "content/specials").rglob("*.html"):
        page = DIST / source.relative_to(ROOT / "content")
        parts = page.relative_to(DIST / "specials").parts
        skin = page.stem if len(parts) == 1 else parts[0]
        embedded = "prototype" in parts
        if embedded:
            skin = "workbench-prototype"
        active = "projects" if skin in {"portfolio", "ohmyworkpanel", "domain-knowledge", "little-flywheel", "workbench-review", "workbench-prototype"} else "topics"
        page.write_text(shared_design(page.read_text(encoding="utf-8"), skin, active, embedded=embedded), encoding="utf-8")
    home()
    discussion_page()
    briefings()
    for slug, post in POSTS.items():
        post_page(slug, post)
    anatomy()
    topics()
    projects()
    about()
