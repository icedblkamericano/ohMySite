# 维护 ohMySite

Dot 和其他维护者更新站点时，从 ohMySite 的 Sites 源码仓库取得最新版本，再编辑和发布。同一份内容在这里维护。GitHub 上的 wpKnowledge 保存研究原稿。

- 每日简报继续使用 `content/briefings/YYYY-MM-DD.md` 和 `content/briefings/index.json`。构建后，首页、归档和「专题 / Agent 新闻」会读取同一条记录。
- 四个专题共用条目列表。源码拆解文章及其简介分别维护在 `content/anatomy/` 和同目录的 `catalog.json`。
- 面经在「关于 / Agent 面经」。腾讯一面、阿里 Qoder 一面及 HR 面、蚂蚁一面及二面和 HR 面、深信服一面等待作者补充。模拟面试单独标识。
- 在仓库根目录运行 `python build.py`（需要 Pandoc）。检查站内目录和原型链接，再用 Sites 发布。
