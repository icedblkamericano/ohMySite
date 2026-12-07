一条「修复导出字段顺序」的请求，通常会让编码 Agent 读代码、修改实现、运行测试，再根据测试输出来决定下一步。让模型、文件系统、工具和会话共同完成这件事的运行层，通常叫作 Harness。下面沿着同一个任务看 Claude Code、Codex 和 DeepSeek Harness 怎么分工。

## 一次请求可能会采样多轮

Harness 先装配当前任务、系统约束、会话历史和可用工具，再向模型发出请求。模型可以直接回答，也可以提出一个读文件、改代码或运行测试的工具调用。Harness 解析调用、应用执行策略，再把工具结果放回上下文。失败的回归测试也是下一轮采样的输入。一次用户请求因此可以跨多次模型调用。[Codex Agent Loop](https://openai.com/index/unrolling-the-codex-agent-loop/)

<figure class="article-figure"><figcaption>一次任务中的反馈循环</figcaption><ol class="diagram"><li><strong>组装上下文</strong><span>任务、历史、工具</span></li><li><strong>请求模型</strong><span>决定回复或调用工具</span></li><li><strong>执行工具</strong><span>应用执行策略</span></li><li><strong>回写结果</strong><span>继续采样或收尾</span></li></ol></figure>

## 三种实现分别把扩展点放在哪里

| 工具 | 从哪里读懂它 | 要关注的边界 |
| --- | --- | --- |
| Claude Code | 官方文档给出的行为与 SDK 契约 | 权限规则、工具 Hooks、沙箱和子代理 |
| Codex | Rust 执行内核和 App Server 协议 | Thread、Turn、Item，以及工具路由和会话记录 |
| DeepSeek Harness | 公开的 Agent Loop、工具和 Session 子系统 | Cordis 插件装配、作用域以及事件投影 |

### Claude Code 把团队规则接到工具生命周期

官方把工作过程概括为收集上下文、采取行动和检查结果。工具参数形成后，`PreToolUse` 提供介入点。工具执行后，按成功和失败进入相应的 Hook。权限规则参与是否允许操作的判定，沙箱约束进程能访问的文件系统和网络。项目指令可通过 `CLAUDE.md` 提供，恢复会话和回退文件则由不同机制处理。[工作方式](https://code.claude.com/docs/en/how-claude-code-works) · [Hooks](https://code.claude.com/docs/en/hooks)

例如，在项目的 `.claude/settings.json` 里为 `hooks.PreToolUse` 配置 `matcher: "Bash"` 和一个 `type: "command"` 的检查脚本。Claude Code 会把含 `tool_name` 和 `tool_input.command` 的 JSON 从标准输入交给脚本。比如团队要求 CSV 回归用统一入口时，脚本可用退出码 2 拦下不符合规则的命令，并在标准错误里告诉 Agent 该用哪个入口。

### Codex 让多端围绕 Thread、Turn 和 Item 协作

用 App Server 接入时，客户端向已有 Thread 发起一个 Turn，并消费其间产出的 Item 与通知。Rust 内核的执行循环负责继续采样或结束本轮，工具路由负责找到实现，适用的执行路径再经审批与沙箱策略。UI 可以通过协议呈现增量事件，把同一执行内核接入不同客户端。[App Server](https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md) · [Turn 执行入口](https://github.com/openai/codex/blob/main/codex-rs/core/src/session/turn.rs)

例如接入桌面工作台时，客户端发送 JSON-RPC 请求 `turn/start`，在 `params.threadId` 指定已有会话，在 `params.input` 放入这次 CSV 修复要求。服务端用 `item/started`、`item/completed` 通知单项进度，其中 `params` 携带 `threadId`、`turnId` 和 `item`。界面可以单独更新测试命令那一行，直到收到 `turn/completed` 再更新整轮状态。

### DeepSeek Harness 用事件投影还原模型视图

公开实现把 Agent 驱动、工具和 Session 能力放在不同子系统中。驱动执行 Turn 和 Step，根据作用域解析工具，再把模型输出和工具结果追加到会话事件。模型下一步看到的历史来自对这些事件的投影。理解插件装配与作用域，才能知道本次运行实际用了哪套实现。[Agent Loop](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/core/agent-loop/src/agent.ts) · [核心子系统](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/core.md)

例如给同一套 CSV 回归任务在 Web 和无界面环境配置模型时，先看 profile 的 `package.json` 中 `dsh.profile.bundles`：运行时按列表顺序叠加各 bundle 的 `cordis.patch.yml`，然后应用 profile 和机器级配置。只给某个 profile 调整 provider，就改该 profile 的补丁；需要给本机所有 profile 提供同一 provider 时，才放进 `$DSH_HOME/cordis.patch.yml`。[配置叠加顺序](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md) · [Provider 配置](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/providers.md)

## 从单 Agent 走到团队调度

Harness 已经会跑一次代码修复。团队平台还要决定谁接单、在哪台机器执行、怎么等目录、失败后如何重领，以及结果交给谁。把这层问题放在 Issue 和 Run 上，才能解释为什么同一张工单会有多轮 Agent 执行，而业务验收继续由工单推进。可以接着读[一张工单如何驱动多个 Agent](./multica.html)。

本文整理自 2026 年 11 月的技术专题。Claude Code 按公开文档与契约解读，Codex 和 DeepSeek Harness 仓库链接指向原专题所用的分支，后续可能移动。
