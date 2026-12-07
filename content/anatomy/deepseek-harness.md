## 逻辑视图：日志与模型视图分开

DeepSeek Harness 将 Agent 驱动、工具调用、Session 与压缩建在可装配的模块上。**Session 日志**保存有序事件；**投影**决定本轮模型实际看到的消息。同一份历史可以支持不同的投影需求。压缩更改活跃上下文，不应与“这一事件再也不存在”混为一谈。[上游架构说明](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/architecture.md)

## 开发视图：沿 Cordis 作用域走

| 源码入口 | 读什么 |
| --- | --- |
| [core/agent-loop/src/agent.ts](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/core/agent-loop/src/agent.ts) | 默认 Agent 驱动怎样推进 Turn / Step |
| [core/agent-loop/src/tool-calls.ts](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/core/agent-loop/src/tool-calls.ts) | 工具调度、并发约束与结果排序 |
| [core/session](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/core/session) | Session 的事件、存储与历史 |
| [Compaction 文档](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/compaction.md) | 如何更改模型可见的上下文 |

先看调用点所在的作用域，再判断最终绑定的工具和实现。工具名称一致，也不能据此推断不同进程装配了相同策略或存储。

## 进程视图：并发完成顺序与会话顺序不是一回事

默认驱动组装模型请求，使用当前作用域解析工具。当独立工具可以并行执行，运行时仍需按模型调用顺序给结果归位，才能稳定重建后续输入。模型请求失败、工具执行失败与 Session 写入失败要分别观察；单看 CLI 的最终消息，不能定位是哪一步出错。

## 物理视图：部署取决于实际挂载

Agent Runtime、工具所在机器或服务、模型端点、Session 持久化后端，都是可单独受限的边界。组件说明不代表每种装配都启用了同一份持久化或权限策略。验收时记录实际插件、进程、数据目录与模型配置，重启后验证事件与投影是否按预期恢复。

## ＋1 场景：工具结果太大，需要压缩

先读原始 Session 的事件序列，再对比压缩前后下一次请求的投影。用同一个任务验证三个维度：原始依据是否可回查、投影是否保留验收约束、重启后重放是否一致。不要单独用 token 下降来判定压缩成功。

[返回三种 Harness 的交互对照](/specials/harness.html#dsh)

## Git 研究笔记：插件怎样装配到服务与浏览器

以下归纳自 [wpKnowledge 的 DSH 拆解原稿（固定提交）](https://github.com/linlisWorkTeam/wpKnowledge/tree/fe5dd6565c0c1bfaa296db52f27d5ff2c7019a2b/knowledge/1.dshAnalysis)，对应原稿记录的 0.1.0-rc.6 时期。它补的是插件生命周期和 Web 启动链，不将当时的实现当作最新版保证，也不把源码推导写成热更新实测。

| 关注点 | 原稿中定位的接口 | 维护含义 |
| --- | --- | --- |
| 装配与撤销 | Cordis 的 **inject / apply(ctx)** 声明依赖与启用入口；**ctx.effect() / ctx.on()** 将服务注册、监听等绑定到作用域生命周期 | 插件卸载、重载和作用域切换要检查是否有重复监听或悬挂副作用 |
| 环境差异 | 基础 **dsh-base**，再加 Web 或 headless 入口；profile、home、CLI 通过 **cordis.patch.yml** 叠加，按 ID 替换配置而非任意深合并 | 排障应先还原最终有效配置，不要只看某一份 YAML |
| 客户端启动 | **ClientModuleRegistry** 识别包的 **dsh.client** 与 **exports['./client']**；服务通过 **ctx.webServer.tapIndex** 提供 **window.__DSH_BOOT__**，浏览器按 id 与 revision 加载插件模块 | 服务端激活顺序和浏览器模块加载顺序不同；先验启动图完整性，再排查模块请求，不把缺文件当 SPA fallback |
| 事件与活跃上下文 | **SessionEventMap** 记录事实，压缩可通过 **surfaceOp: replace** 影响投影，工具链有可阻断的 policy hooks | 把持久历史与当前模型视图分开验收；一次 hook 短路不能改写过去已经记录的事实 |

**建议的回归顺序：** 用同一配置分别启动 headless 与 Web，先确认基础工具与策略一致，再确认 Web 插件注册表与发出的 revision 匹配。最后在日志可追溯的前提下做一次压缩和恢复验证。
