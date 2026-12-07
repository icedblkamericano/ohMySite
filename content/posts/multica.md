> 2026-12-01 · 源码基线为 `7c761df`。GitHub Releases 核查时标记的最新正式版为 v0.13.0。本文结合公开源码与官方文档，运行场景为代码走读示例，未搭建实例实测。[源码快照](https://github.com/multica-ai/multica/tree/7c761dfaab6314006ca4b221f41dff6dee3781eb) · [版本记录](https://github.com/multica-ai/multica/releases/tag/v0.13.0)

给一个团队接入 Codex 和 Claude Code，真正棘手的是第二天还有人要接手。需求放在工单里，修改在某台机器的工作目录里，执行过程留在 CLI 会话里。Multica 用 **Issue 保存协作进度，用 Run 记录每次执行，用 Runtime 决定在哪台机器调用哪个编码工具**。开发者可以像给同事派活一样给 Agent 派活，再沿着同一张工单看评论、运行记录和交付结果。[项目仓库](https://github.com/multica-ai/multica) · [项目架构](https://multica.ai/docs/developers/architecture)

## 五个对象怎样分工

| 对象 | 负责什么 | 实例 |
| --- | --- | --- |
| Issue | 团队围绕这张工单定需求、派活、讨论和验收 | QA 在「修复 CSV 导出列顺序」工单里写明预期列名 |
| Agent | 像一个可重复派活的团队角色，带着自己的技能、工具设置和权限 | 把工单派给熟悉导出模块的后端开发 Agent |
| Run | 每接手一次就留下一条运行记录：做了什么，产出了什么；服务端称作 Task | QA 提出空表也要保留表头后，开启一轮修正 |
| Runtime | 告诉团队这活能在哪台机器、用哪套工具和配置来做 | 用构建机上的 Codex 改导出逻辑并跑回归 |
| Daemon | 在机器上报到、领活、准备工作目录，再启动编码工具并回传进度 | 构建机上的 `multica` 后台进程领单并启动 Codex |

一张 Issue 可以对应多次 Run，一台机器上的 Daemon 可以注册多个 Runtime。比如同一构建机可以提供 Codex 和 Claude Code 两个 Runtime。同一个 Agent 可以接着处理 QA 的反馈；新一轮执行会有自己的 Run，需求和验收仍在原工单上。[Agents](https://multica.ai/docs/agents) · [Daemon and runtimes](https://multica.ai/docs/daemon-runtimes)

<figure class="article-figure"><figcaption>从 Issue 到编码工具</figcaption><ol class="diagram"><li><strong>Issue</strong><span>团队派单</span></li><li><strong>Go 服务</strong><span>创建 Run，经 PostgreSQL 入队</span></li><li><strong>Daemon</strong><span>领取 Run，准备目录</span></li><li><strong>编码工具</strong><span>执行，Daemon 回传事件</span></li></ol></figure>

Go 服务包含 HTTP API、调度与集成。PostgreSQL 保存业务状态和队列。Redis 是可选组件，用于多实例的实时事件、缓存或临时协调。用户侧 WebSocket 和 Daemon WebSocket 各有职责。客户端重连后重新查询，Daemon 还会轮询补漏。Web 和 Electron Desktop 共享 `packages/core` 中的 API 与数据逻辑，以及 `packages/views` 中的业务页面。[项目架构](https://multica.ai/docs/developers/architecture)

## 从派单到回传，源码走一遍

1. **入队。** 把 Issue 指派给 Agent 时，`TaskService` 根据触发来源写入任务行并通知对应 Runtime。指派、评论提及、聊天、Autopilot 和 Issue Wakeup 都能触发 Run。Backlog 和显式选择暂不启动有各自的派单规则。[指派规则](https://multica.ai/docs/assigning-issues) · [task.go](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/service/task.go#L1236-L1518)
2. **领活。** Daemon 的 `runBatchPoller` 先拿本机空闲执行槽，再按可用槽位批量 claim。优先走 WebSocket RPC，并保留 HTTP 路径。服务端在事务内锁定 Agent、检查其容量，并在同一 Runtime 的容量锁下读取配置。SQL 以优先级降序、创建时间升序选任务，用 `FOR UPDATE SKIP LOCKED` 锁候选任务行，原子更新为 `dispatched`。SQL 还会检查 Runtime 的绑定与活性，并串行化同一 Issue 上同一 Agent 的活动 Run。不同 Agent 仍能在同一 Issue 上并行。[daemon.go](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/daemon/daemon.go#L5614-L5752) · [task.go](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/service/task.go#L3856-L4004) · [agent.sql](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/pkg/db/queries/agent.sql#L877-L942)
3. **交付 claim。** 服务端组装任务上下文，创建绑定本次任务和 Agent 的临时凭证，可记录已交付的评论 ID 和 Issue 快照。Daemon 随后准备目录和执行配置，并在启动前调用 `StartTask`。服务端用任务 ID、Runtime ID 和当前 `dispatched_at` 校验启动归属。同一 claim 的 Start 回放可以读取已启动状态。[任务响应](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/handler/daemon.go#L3071) · [签发与启动](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/service/task.go#L4221-L4298) · [StartTaskForClaim](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/service/task.go#L4755-L4799)
4. **执行和回传。** `runTask` 准备好工作目录、Skills 和执行配置后选取 `agent.Backend`。`Execute` 返回一个可读取事件的 Session，Daemon 消费事件、回传消息与用量，再报告最终结果。编码工具负责实际的模型调用和工具执行。工作台用统一的运行记录展示这些事件，业务验收继续在 Issue 上推进。[Backend 接口](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/pkg/agent/agent.go#L19) · [Daemon 执行入口](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/daemon/daemon.go#L8317) · [消息回传](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/handler/daemon.go#L6099) · [Runs](https://multica.ai/docs/tasks)

**一个容易漏掉的竞态。** 假设数据库已提交 `dispatched`，Daemon 却没收到 claim 响应。任务行有派发时间但无 `started_at`。超过恢复窗口且准备租约过期后，同一 Runtime 可重新领取该行，更新派发时间。晚到的旧请求无法通过新一轮派发的归属校验。这个机制处理的是**任务交付与启动**，外部操作的幂等性仍由相应操作保证，例如创建 PR 前用分支或已有 PR 做去重。[重领 SQL](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/pkg/db/queries/agent.sql#L1015-L1059) · [启动校验](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/service/task.go#L4755-L4799)

## 断线时，到底哪一层在等

| 观察到的情形 | 平台怎样处理 |
| --- | --- |
| 任务在 `queued`，Runtime 心跳正常 | 等待本机或服务端并发容量，不因排队时间长就过期 |
| 已经 `dispatched`，还没有 Start 确认 | 准备阶段有租约。符合条件时，同一 Runtime 可以重领该次派发 |
| 启动准备卡在本机目录 | 显示 `waiting_local_directory`，等目录和执行槽都可用再继续 |
| Run 执行时 Runtime 心跳中断 | 默认给 3 小时重连宽限，超出后可标记 `runtime_offline`。符合条件的 Run 可重试 |
| Runtime 有心跳，编码工具本身卡住 | 由 Daemon 根据运行活动及超时设置判断，Run 可能以超时或提供方特定原因结束 |
| Run 到达 `completed` | 这次执行正常结束。Issue 是否已交付或验收，继续看 Issue 的状态与证据 |

默认情况下，符合重试条件的常规 Run 最多执行两次，编码工具的网络中断最多三次。原 Run 在已绑定的 Runtime 等待，平台没有把它连同本地进程自动迁移到另一台机器的通用机制。可以通过手动重试尽可能复用之前的目录，只有会话仍可用且由同一 Runtime 接手等条件成立时才继续原会话。[Runs](https://multica.ai/docs/tasks) · [指派与 Runtime 绑定](https://multica.ai/docs/assigning-issues) · [Runtime 断线行为](https://multica.ai/docs/daemon-runtimes)

工作目录有一层独立约束。连接 GitHub 仓库时，Runtime 管理 checkout。连接本地目录时，`in_place` 模式会直接读写现有工作树，普通编码 Run 按真实路径串行。Git 本地目录可选 `worktree`，各 Run 有独立 checkout，可并行交付分支。同一机器用户下的文件访问权限仍取决于运行环境与编码工具，Git worktree 只隔离工作树。源码还让 Squad Leader 跳过用户本地目录绑定，避免协调任务在下游等它释放目录锁时占住目录。[Project resources](https://multica.ai/docs/project-resources) · [本地目录选择](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/daemon/local_directory.go#L105-L152) · [自托管执行边界](https://multica.ai/docs/self-host-quickstart)

<!-- RUN_DEMO -->

## Squad 用评论做交接，Workflow 用状态约束交接

把「修复 CSV 导出」派给一个 Squad。Leader 收到成员角色、名单和协作说明，发一条提及后端 Agent 的评论。服务端解析结构化提及，为后端 Agent 生成一个独立 Run。Leader 结束本次运行。后端 Agent 回报交付后，默认模式会再次唤醒 Leader，让它决定是否请 QA 校验。也可启用成员直接交接，由后端 Agent 提及 QA。循环转派达到平台限制、成员失败或没有下一位负责人时，工作会回到 Leader。[Squads](https://multica.ai/docs/squads) · [评论触发入口](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/handler/comment.go#L2670-L2723)

<figure class="article-figure"><figcaption>一次 Squad 交接</figcaption><ol class="diagram"><li><strong>Leader Run</strong><span>选择成员并评论提及</span></li><li><strong>Worker Run</strong><span>执行并回报结果</span></li><li><strong>下一步</strong><span>重新唤醒 Leader，或由成员直接交接</span></li></ol></figure>

**Workflow** 用于团队已知的固定交接顺序，例如实现、测试、人工审查。支持该保护的流程会给 Run 绑定启动时的步骤。若人或其他 Run 已改变 Issue 的步骤，旧 Run 请求推进状态时会收到 `409 workflow_step_moved`。**Issue Wakeup** 则把等待变成持久的事件规则，例如等关联 PR 的 CI 结束，或者等一组子任务关闭，再生成一次 Run。Leader 因此可以结束当前执行，待事件到来再带着工单上下文继续。[Workflows](https://multica.ai/docs/workflows) · [Issue Wakeups](https://multica.ai/docs/issue-wakeups) · [状态更新校验](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/handler/issue_workflow_entry.go#L148-L198)

## 接力时，哪些上下文能带走

| 上下文 | 存放位置与恢复方式 |
| --- | --- |
| 业务上下文 | Issue、评论、项目资料和 Run 记录由平台维护。新 Run 可以重新读取工单，并按需展开评论线程 |
| 执行上下文 | 平台在 claim 时组装触发来源、Agent 配置、关联资源等数据，Daemon 按触发类型构造提示 |
| 工具会话 | 由具体编码工具维护。平台携带旧会话 ID 等线索，Daemon 还要验证本机记录与目录是否可用 |
| 代码现场 | 文件、分支和 checkout 位于 Runtime。会话不可继续时，可以在原目录开启新会话，前提是原目录仍可复用 |

这解释了为什么跨 Agent 交接能继续讨论同一张工单，也解释了为什么换机器后可能拿不到之前的未提交改动。工单与评论给团队共享上下文，工作树和工具会话分别提供文件连续性与对话连续性。[claim 上下文](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/handler/daemon.go#L3770-L3908) · [提示构造](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/daemon/prompt.go#L338-L414) · [重试与目录](https://multica.ai/docs/tasks#manual-retry)

## 怎么体验，以及它的适用边界

- **托管版体验。** 先让 Codex 或 Claude Code 在执行机上正常运行。然后用 Multica Desktop 或 CLI 连接机器，创建 Agent 并绑定一个在线 Runtime，把一条小 Issue 指派给它。在 Issue 的 Execution log 看首次 Run，再通过评论触发第二次。用「实现后补一个边界测试」这样的任务可以直观看出 Run、会话和 Issue 的关系。[官方 Quickstart](https://multica.ai/docs/cloud-quickstart)
- **自托管。** 官方入口是 `make selfhost`，通过 Docker Compose 拉起服务。运行编码工具的电脑可与服务端分开，通过 `multica setup self-host` 接入。平台给 Run 签发任务范围凭证。执行权限仍由运行 Daemon 的用户、环境和工具决定。[Self-host Quickstart](https://multica.ai/docs/self-host-quickstart) · [认证与令牌](https://multica.ai/docs/auth-tokens)
- **部署与分发。** 当前主仓把产品描述为源码可见、可自托管。许可证由 Apache 2.0 文本与额外条件组成，企业版目录另受商业许可证约束。组织内部自用与面向组织外第三方托管、商业嵌入适用不同约定。[仓库许可证](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/LICENSE)

最适合它的场景是，多人共用不同供应商的编码工具，需要把派单、执行、复核和重试收进同一张工单。代价是团队还要维护执行机、工具登录和 checkout。希望任务能在临时沙箱之间自动迁移的团队，需要单独评估运行环境的供给和状态恢复。

放到 Oh My Work Panel 的设计里，我会优先借鉴 **Issue / Run / Runtime 三层状态**和**先拿本机槽位再 claim**。前者让用户能区分「这次执行结束」与「需求验收完成」，后者让控制面更准确地解释任务究竟在等机器容量、等目录，还是正在执行。多 Agent 交接也可以用持久事件和独立 Run 表达，Leader 的进程只占用它实际决策的时间。
