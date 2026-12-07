"use strict";

const filters = Array.from(document.querySelectorAll("[data-filter]"));
const articles = Array.from(document.querySelectorAll(".post-row"));
const status = document.getElementById("filter-status");

for (const filter of filters) {
  filter.addEventListener("click", () => {
    const group = filter.dataset.filter;
    for (const button of filters) {
      button.setAttribute("aria-pressed", String(button === filter));
    }
    let visible = 0;
    for (const article of articles) {
      article.hidden = group !== "all" && article.dataset.group !== group;
      if (!article.hidden) visible += 1;
    }
    status.textContent = "显示 " + visible + " 篇文章";
  });
}

for (const table of document.querySelectorAll(".prose table")) {
  const scroll = document.createElement("div");
  scroll.className = "table-scroll";
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "region");
  scroll.setAttribute("aria-label", "表格，可横向滚动");
  table.replaceWith(scroll);
  scroll.append(table);
}

// Legacy engineering-map bookmarks now open the dedicated interactive map.
if (location.pathname === "/topics.html") {
  function followMapBookmark() {
    const id = location.hash.slice(1);
    if (/^(hub-|group-|route-)/.test(id) || ["routes", "catalog", "connections", "source-analysis-heading"].includes(id)) {
      location.replace("/specials/agent-atlas/index.html" + location.search + location.hash);
    }
  }
  followMapBookmark();
  window.addEventListener("hashchange", followMapBookmark);
}
