"use strict";

const groups = {
  architecture: "源码与工具",
  projects: "作品集与项目",
  research: "模型与研究",
};
const profiles = {
  "agent-tool-fieldguide-77d00ab": ["fieldguide", "architecture", "工具选型", "从六款 Agent 工具的安装与首次使用入手，再对照架构、场景和选型取舍。", "Claude Code Codex Cursor DeepSeek Multica WorkBuddy"],
  "agent-harness-anatomy-20261109": ["harness", "architecture", "执行原理", "拆解 Claude Code、Codex 和 DeepSeek Harness 的执行链路与关键实现。", "单 Agent 工具调用 执行循环"],
  "multica-architecture-zh": ["multica", "architecture", "团队调度", "用工单演示任务领取、断线恢复与 Squad 交接，附固定提交的 Go 和 SQL 源码入口。", "Issue Run Runtime Daemon"],
  "lingli-agent-portfolio": ["portfolio", "projects", "作品集", "面向 Agent 工程岗位的个人入口，集中展示项目和面试演示。", "icedblkamericano"],
  "ohmyworkpanel-design-1105": ["panel", "projects", "协作设计", "交互式 UI/UX 示意，展示多 Agent 协作、目标管理和交付场景。", "Oh My Work Panel 多 Agent"],
  "domain-knowledge-flywheel": ["flywheel", "projects", "知识流水线", "领域知识从源码发现、生成和评测到反馈回流的闭环。", "domain knowledge 领域知识"],
  "little-flywheel-workbench": ["little-flywheel", "projects", "交互原型", "用本地数据演示知识目录、双栏阅读、检索和版本确认。", "domain-knowledge 小飞轮 UI 设计"],
  "domain-knowledge-workbench-review-1123": ["workbench-review", "projects", "仓库改造预览", "对照 domain-knowledge 官网与知识工作台，查看用于前端改造 PR 审阅的版本。", "domain-knowledge 小飞轮 工作台 PR"],
  "fable-52-field-notes": ["fable", "research", "模型发布观察", "用能力、速度、价格和代际基准阅读 Claude Fable 5.2 的发布。", "Anthropic Fable Claude"],
  "model-frontier-gap-study": ["frontier", "research", "前沿差距研究", "用数学推导、METR 软件任务时长和 Epoch 能力指数讨论模型差距。", "模型评测 benchmark METR Epoch"],
};

const routeData = {
  system: {
    title: "一个 Agent 怎样走到团队协作",
    description: "先按使用场景选工具，再看单 Agent 执行链路，最后对照工单调度和自己的多 Agent 工作台。",
    steps: [
      ["fieldguide", "选择工具", "先对照获取方式、使用成本和适用场景。"],
      ["harness", "理解单 Agent", "关注 CLI 怎样管理模型、工具、状态与执行循环。"],
      ["multica", "理解团队调度", "看平台怎样把一次执行放入任务队列，并处理断线恢复和交接。"],
      ["panel", "对照项目实践", "看协作、目标与交付怎样呈现在自己的工作台设计里。"],
    ],
  },
  workbench: {
    title: "一张知识工作台如何落到仓库",
    description: "同一项目沿着业务流程、交互设计和仓库改造三个层次展开。",
    steps: [
      ["flywheel", "读业务流程", "先看生成、评测与反馈回流，理解为什么需要这个工作台。"],
      ["little-flywheel", "走交互方案", "检查目录、阅读、版本确认与检索是否顺手。"],
      ["workbench-review", "看仓库改造", "对照准备给前端改造 PR 的审阅版本。"],
    ],
  },
  research: {
    title: "先看一次发布，再看长期趋势",
    description: "用一款具体模型理解选型维度，再检验跨代际的能力差距如何变化。",
    steps: [
      ["fable", "拆一次模型发布", "对照能力、速度、价格与代际基准。"],
      ["frontier", "看长期能力曲线", "把单次发布放回跨时期的指标和假设里。"],
    ],
  },
};

const directory = siteInventory.filter((item) => item.slug !== "multica-architecture-zh").map((item) => {
  const [key, group, type, summary, keywords] = profiles[item.slug];
  return { ...item, key, group, type, summary, keywords };
}).concat(anatomyInventory.map((item) => ({
  ...item, group: "architecture", type: item.scope, subGroup: "source-analysis",
})));
directory.push({
  key: "agent-directions", group: "research", type: "研究文章",
  title: "Agent's Future：Agent的发展方向", url: "/discussions/agent-directions.html", date: "2026-12-07",
  summary: "从七平面架构、持久化执行与跨 Runtime 交接理解 Agent OS。",
  keywords: "Personal Agent 多智能体 Agent OS Runtime Codex Claude Code"
});
const siteByKey = new Map(directory.map((site) => [site.key, site]));
const byId = (id) => document.getElementById(id);
const tabs = Array.from(document.querySelectorAll("[data-route]"));
const routePanel = byId("route-panel");
const catalog = byId("catalog-content");
const search = byId("search");
const accessButtons = Array.from(document.querySelectorAll("[data-access]"));
let access = "all";

function create(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function href(link, url, newTab = false) {
  link.href = url;
  if (newTab) {
    link.target = "_blank";
    link.rel = "noopener";
  }
  return link;
}

function showRoute(key) {
  const route = routeData[key];
  const tab = tabs.find((button) => button.dataset.route === key);
  for (const button of tabs) {
    button.setAttribute("aria-selected", String(button === tab));
    button.tabIndex = button === tab ? 0 : -1;
  }
  routePanel.setAttribute("aria-labelledby", tab.id);
  const head = create("div", "", "route-intro");
  head.append(create("h3", route.title), create("p", route.description));
  const steps = create("ol", "", "route-list");
  for (const [siteKey, label, detail] of route.steps) {
    const site = siteByKey.get(siteKey);
    const step = create("li");
    const role = create("span", label, "route-role");
    const link = href(create("a", site.title), "#hub-" + siteKey);
    step.append(role, link, create("p", detail));
    steps.append(step);
  }
  routePanel.replaceChildren(head, steps);
}

for (const tab of tabs) {
  tab.addEventListener("click", () => showRoute(tab.dataset.route));
  tab.addEventListener("keydown", (event) => {
    const position = tabs.indexOf(tab);
    let next;
    if (event.key === "ArrowRight") next = (position + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (position + tabs.length - 1) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    showRoute(tabs[next].dataset.route);
    tabs[next].focus();
  });
}

for (const link of document.querySelectorAll("[data-open-route]")) {
  link.addEventListener("click", () => showRoute(link.dataset.openRoute));
}

function renderCard(site, level = "h4") {
  const card = create("article", "", "site-card");
  card.id = "hub-" + site.key;
  card.tabIndex = -1;
  const meta = create("div", "", "card-meta");
  meta.append(create("span", site.type, "site-type"));

  const title = create(level);
  title.append(href(create("a", site.title), site.url));
  const description = create("p", site.summary);
  const bottom = create("div", "", "card-foot");
  const link = href(create("a", "站内打开", "site-link"), site.url);
  link.setAttribute("aria-label", "站内打开：" + site.title);
  if (site.date) {
    const time = create("time", site.date);
    time.dateTime = site.date;
    time.title = "专题版本日期";
    bottom.append(time);
  }
  bottom.append(link);
  card.append(meta, title, description, bottom);
  return card;
}

function renderCatalog() {
  const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = directory.filter((site) => {
    const haystack = [site.title, site.type, site.summary, site.keywords].join(" ").toLowerCase();
    return (access === "all" || site.group === access) && terms.every((term) => haystack.includes(term));
  });
  byId("result-count").textContent = "显示 " + visible.length + " / " + directory.length + " 个专题";
  catalog.replaceChildren();
  for (const [group, label] of Object.entries(groups)) {
    const sites = visible.filter((item) => item.group === group);
    if (!sites.length) continue;
    const section = create("section", "", "site-group");
    const heading = create("h3", label);
    heading.id = "group-" + group;
    section.setAttribute("aria-labelledby", heading.id);
    section.append(heading);
    if (group === "architecture") {
      const guides = sites.filter((item) => !item.subGroup);
      if (guides.length) {
        const row = create("div", "", "card-grid");
        row.append(...guides.map((item) => renderCard(item)));
        section.append(row);
      }
      const tools = sites.filter((item) => item.subGroup === "source-analysis");
      if (tools.length) {
        const series = create("section", "", "source-series");
        series.id = "source-analysis";
        series.tabIndex = -1;
        series.setAttribute("aria-labelledby", "source-analysis-heading");
        const title = create("h4", "源码拆解");
        title.id = "source-analysis-heading";
        const intro = create("p", "拆解系列：按工具查代码结构、运行链路和维护边界。每篇标明证据来自公开源码还是官方接口。");
        const row = create("div", "", "card-grid");
        row.append(...tools.map((item) => renderCard(item, "h5")));
        series.append(title, intro, row);
        section.append(series);
      }
    } else {
      const row = create("div", "", "card-grid");
      row.append(...sites.map((item) => renderCard(item)));
      section.append(row);
    }
    catalog.append(section);
  }
  if (!visible.length) catalog.append(create("p", "没有匹配的专题。试试标题或较短的关键词。", "empty"));
}

function setAccess(value) {
  access = value;
  for (const button of accessButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.access === value));
  }
  renderCatalog();
}

for (const button of accessButtons) {
  button.addEventListener("click", () => setAccess(button.dataset.access));
}
search.addEventListener("input", renderCatalog);

for (const link of document.querySelectorAll("[data-source-analysis]")) {
  link.addEventListener("click", () => {
    search.value = "";
    setAccess("architecture");
    byId("source-analysis")?.focus({ preventScroll: true });
  });
}

document.addEventListener("click", (event) => {
  const link = event.target.closest('a[href^="#hub-"]');
  if (!link) return;
  const id = link.hash.slice(1);
  if (!byId(id)) {
    search.value = "";
    setAccess("all");
  }
  const card = byId(id);
  if (card) card.focus({ preventScroll: true });
});

byId("total-count").textContent = directory.length;
byId("public-count").textContent = Object.keys(routeData).length;
byId("private-count").textContent = Object.keys(groups).length;
showRoute("system");
if (location.hash === "#source-analysis") setAccess("architecture");
else renderCatalog();
const directTarget = location.hash.slice(1);
if (directTarget === "source-analysis" || directTarget.startsWith("hub-")) {
  requestAnimationFrame(() => byId(directTarget)?.scrollIntoView());
}
