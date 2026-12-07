## 4+1 架构视图：同一张工单，五种读法

以下是对 Multica 的架构归纳，不是上游项目发布的 4+1 图。源码固定在 `7c761df`；产品里称 Run，后端沿用 `TaskService`、`task_id` 和 `agent_task_queue`。例子采用「修复 CSV 导出列顺序」；这里是源码走读，没有实际起服务测量。五个视图分别回答：**模型怎么分、仓库怎么改、系统怎么跑、服务怎么部署，以及这些设计能不能解释一次真实故障**。

### 逻辑视图｜Issue、Run 与 Runtime 各有自己的状态

| 边界 | 谁拥有状态 | 一天后排查问题，先看什么 |
| --- | --- | --- |
| 业务协作 | Go API 与 PostgreSQL 管 Issue、评论、负责人、工作流步骤 | 需求当前在哪一步？哪段评论或哪次事件触发执行？ |
| 执行尝试 | `TaskService` 管 Run 的入队、领取、开始、结束与失败；`agent_task_queue` 是调度账本 | Run 在等容量、等目录，还是工具真的在跑？不要从 Issue 状态倒推出 Run 状态 |
| 执行身份与机器 | Agent 配置身份和工具；Runtime 绑定一个工作区可用的机器与工具；一个 Daemon 可注册多份 Runtime | 这次领取的是哪个 Runtime？Agent 后来是否改绑？该 Runtime 心跳是否新鲜？ |
| 文件与工具会话 | Daemon 准备文件目录，具体工具负责运行与会话，服务端收回 Run 事件与结果 | 文件现场、工具会话与平台记录是否分别还在？不能从 PostgreSQL 恢复一棵未提交的本地工作树 |

运行可结束、工单仍待验收。把三套状态硬塞进一个 `status` 的代价是：断线时，既说不清究竟谁在等，也无法决定是否能在原目录安全接手。源码甚至为 Workflow 的某些状态修改保留了独立的并发栅栏：当支持该校验的工作流中，Run 绑定的旧步骤已不是工单的当前步骤，`workflowStepMoved` 触发冲突响应 `409 workflow_step_moved`。调用方应重新读工单再决定下一步，不应无条件重放。这是**业务状态的并发保护**，不是防止任务重领的那一把锁。[步骤校验与错误映射](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/handler/issue_workflow_entry.go#L148-L198) · [项目架构](https://multica.ai/docs/developers/architecture)

### 开发视图｜一次跨端改动应落在哪一层

| 仓库位置 | 关键边界 | 如果要改…… |
| --- | --- | --- |
| `apps/web`、`apps/desktop`、`apps/mobile` | 分别是 Next.js、Electron、独立的 Expo / React Native 客户端 | 桌面 IPC 和浏览器路由留在应用层；移动端不直接复用 Web 业务页面 |
| `packages/views`、`packages/core`、`packages/ui` | `views` 依赖 `core` 与 `ui`；后两者彼此独立。共享视图通过 `NavigationAdapter` 访问导航能力 | Issue 的 API、校验和缓存逻辑进 `core`，共用业务页面进 `views`，无业务语义的组件进 `ui` |
| `server/internal/handler`、`server/internal/service/task.go` | Handler 处理请求与授权，TaskService 处理跨入口的排队和状态写入 | 改评论触发先看 `comment.go`；改领取资格和重试先看 TaskService |
| `server/pkg/db/queries/agent.sql` | SQL 明确选择、锁住并更新可领取记录；Go 侧通过 sqlc 生成的查询接口调用 | 改候选优先级、并发排它或准备租约，要连同事务与 SQL 条件一起审查 |
| `server/internal/daemon`、`server/pkg/agent/agent.go` | Daemon 负责本机容量、目录、配置及结果回报；`Backend.Execute(ctx, prompt, opts)` 以 `Session` 统一返回消息流和最终结果 | 工作目录和执行选项在 Daemon 层准备；提供方协议与兼容性分支在适配实现处理 |

前端把服务端数据交给 TanStack Query，把筛选、草稿、布局等本地状态交给 Zustand；WebSocket 更新或使查询缓存失效，不要拿 Zustand 再存一份服务端对象。网络 JSON 经 Zod 边界解析。后端也没有把适配层当成「所有 CLI 一样」：`ExecOptions` 区分启动握手、首次无进度、语义空闲等超时，且并非每个提供方支持所有字段。复用的是调用契约，不是提供方的进程和会话语义。 [共享代码与状态分层](https://multica.ai/docs/developers/architecture) · [Backend 与 ExecOptions](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/pkg/agent/agent.go#L17-L107)

### 进程视图｜从评论入队到增量回传

<figure class="article-figure"><figcaption>执行路径，按状态写入点来读</figcaption><ol class="diagram"><li><strong>评论 / 指派</strong><span>服务端登记新的 Run</span></li><li><strong>Daemon 领活</strong><span>先拿机器槽位，再检查服务端并发</span></li><li><strong>准备与 Start</strong><span>当前 claim 获准后才进入 running</span></li><li><strong>工具事件</strong><span>批量落库，运行结果回到工单</span></li></ol></figure>

1. **受理。** 普通指派可进入 `EnqueueTaskForIssue`，单独提及 Agent 可进入 `EnqueueTaskForMention`，提及 Squad Leader 有自己的入口。源消息、事件或步骤决定为何生成这一次 Run，而不是持续占用一个 Leader 进程，等待下游再醒来。[评论路由](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/handler/comment.go#L2670-L2723) · [工单入队](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/service/task.go#L1236-L1430)
2. **领取。** Daemon 的 `runBatchPoller` 先预留本机槽位，再从这台机器的 Runtime 集合批量 claim；`claimTasksWSFirst` 优先用 WebSocket，有轮询兜底。服务端 `claimTask` 在事务内依次取 Agent 锁和 Runtime 容量锁，校验 Agent 是否改绑、单 Agent 上限与共享 Runtime 的总上限；`ClaimAgentTask` 再按优先级、创建时间和 ID 排序，跳过已被锁住的行，把候选更新为 `dispatched` 并设置准备租约。同一 Issue 上同一 Agent 的活动 Run 串行，不代表整张工单只允许一个 Agent 跑。[机器级轮询器](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/daemon/daemon.go#L5614-L5752) · [事务、容量与状态条件](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/service/task.go#L3856-L3981) · [SQL 选取候选](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/pkg/db/queries/agent.sql#L877-L942)
3. **准备与确认。** `runTask` 校验任务身份和工作区，根据仓库资源与执行选项准备工作目录；准备阶段单设超时。服务端 `StartTaskForClaim` 按 task ID、runtime ID、`dispatched_at` 锁住本轮 claim；同一轮已经处于 `running` 时属于可识别的 Start 重放，不再执行一次启动状态转换。这个机制让「准备了目录」和「已拿到启动授权」可以明确分开。[准备阶段入口](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/daemon/daemon.go#L8317-L8374) · [Start 的栅栏](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/service/task.go#L4755-L4799)
4. **回传。** 工具的 `Session` 把事件与终态分开。服务端 `ReportTaskMessages` 确认 Daemon 对运行所属工作区的访问，然后批量持久化消息：带幂等键的提供方事件按 task 生成稳定消息 ID；旧 Daemon 缺传事件时间时，有数据库时间回退；缺少截断标记保留为未知，而非写成未截断；已清除的 transcript 不会因为迟到的消息批次重新出现。Run 日志、实时通知和外部副作用各有自己的可靠性语义，不应把消息幂等误读成「PR 或提交只会发生一次」。[任务消息批次与兼容性](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/handler/daemon.go#L6075-L6185)

**还有一层机器侧约束。** `in_place` 使用解析符号链接后的真实路径作为锁键；`worktree` 使用独立 checkout，不拿该路径锁。普通编码 Run 的锁不约束编辑器、终端或外部脚本；聊天回合可在原路径执行但不拿这把锁，Squad Leader 协调任务则跳过用户仓库目录绑定。未知的执行模式会显式失败，不会静默降级为直接修改用户工作树。这是把「在哪跑」「要不要排队」「能访问什么」拆开的设计。[模式、真实路径与豁免](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/daemon/local_directory.go#L14-L152)

### 物理视图｜自托管的是控制面，执行仍在连接的机器

<figure class="article-figure"><figcaption>自托管部署的信任与数据边界</figcaption><ol class="diagram"><li><strong>用户终端</strong><span>Web、Desktop、移动端或 CLI</span></li><li><strong>服务机</strong><span>反向代理、Next.js、Go API、PostgreSQL</span></li><li><strong>执行机</strong><span>Daemon、独立工具登录、项目目录与会话</span></li></ol></figure>

- **单机是起点。** 官方 Compose 运行前端、API、PostgreSQL 及可选的文档协作服务。数据库与本地上传分别落在不同卷；启用 S3 时要按实际对象存储另作备份。API 和前端默认绑定回环地址；远程接入应经 TLS 反向代理，转发对应 HTTP 和 WebSocket。Redis 是可选能力，不能把 Redis 或 WebSocket 通知当成任务账本。[拓扑、端口与持久化](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/docker-compose.selfhost.yml#L1-L113) · [后端组件](https://multica.ai/docs/developers/architecture)
- **执行机可以独立。** Daemon 以自己的系统用户身份运行本地工具；工具凭证、工作树和会话未必存在于服务端。运行凭证提供的是 Multica API 范围，不是操作系统沙箱。多租户上线前，建议用独立用户、容器或 VM 划分文件与工具凭证访问，并明确任务输出可能回到控制面。Worktree 只隔离 checkout。 [自托管执行边界](https://multica.ai/docs/self-host-quickstart) · [Daemon 与 Runtime](https://multica.ai/docs/daemon-runtimes)

### ＋1 场景视图｜用丢失的 claim 响应验证恢复边界

下表是提交 `7c761df` 的行为，也是互动演示的基线。若在排查 v0.14.1，请对照表后的版本补记。

| 时刻 | 账本和现场 | 恢复动作 |
| --- | --- | --- |
| T0：数据库已提交领取，但响应丢失 | 原 task 是 `dispatched`；有派发时间和租约，`started_at` 为空 | 等恢复窗口和准备租约都过期，不能仅凭网络报错把它当成 `queued` |
| T1：原 Runtime 仍健康、仍匹配绑定及访问规则 | 恢复查询匹配一条符合条件的 **原 task** | `ReclaimStaleDispatchedTaskForRuntime` 刷新原行的派发时间和租约，不另建业务工单 |
| T2：第一次领取回包晚到，第二次领取也拿到任务 | 两份回包共有 task ID，但派发时间已经不同 | Start 按本轮三元组认领：旧 `dispatched_at` 不能抢回新一轮启动权 |
| T3：工具实际运行过，但 PR 回执不明 | 这已不是「未 Start 的派发」问题 | 建议先查分支、PR 与运行记录，判断副作用是否发生，再决定重试或人工接管 |

另一个反例是「Runtime 还有心跳，但工具无输出」。它不能靠 Runtime 离线判定解决。代码和文档区分准备超时、工具无进度、Runtime 心跳丢失与重连宽限。相反，如果有心跳且任务仍在排队，则优先检查容量而非延长运行超时。[重领资格](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/pkg/db/queries/agent.sql#L1015-L1059) · [Start 栅栏](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/service/task.go#L4755-L4799) · [Run 的状态与重试](https://multica.ai/docs/tasks)

<h4 id="v0141-claim-recovery">v0.14.1 版本补记：从等超时到下次认领时补发</h4>

还是那张 CSV 工单：数据库已提交认领，但回包没到 Daemon。**旧版要等超时才能重领；新版在下一次认领时就可能拿回同一个 task ID。** Daemon 在认领结果不确定时，随下一次请求上报完整的 `held_task_ids`，包括已接手和已有结束报告待发送的任务。若 WebSocket 认领失败，下一次请求也可能是随即发出的 HTTP 回退。服务端只对仍健康、且绑定到该 Daemon 的 Runtime 补发不在清单里、尚未 Start 的任务；补发刷新 `dispatched_at`，旧轮次不能据此启动。清单缺失、不完整或 Runtime 未绑定时，不走这条即时补发路径，仍可能按原方式超时重领。

新版还把两个时钟分开：`first_dispatched_at` 给新记录的首次派发设定 **10 分钟补发窗口**，而 `dispatched_at` 仍标记最新派发。当窗口已过、距最近一次派发超过 **5 分钟**且没有有效准备租约时，清理程序可把任务标记为送达超时；不是到第 10 分钟就立刻失败。排障时先核对服务端与 Daemon 版本，再区分这两个时间和 `started_at`。如果任务已经开始，仍要先确认 PR 等外部副作用，不能把它当成未送达任务。

[上游修复 #12061](https://github.com/multica-ai/multica/pull/12061) · [v0.14.1 发布](https://github.com/multica-ai/multica/releases/tag/v0.14.1) · [补发 SQL](https://github.com/multica-ai/multica/blob/v0.14.1/server/pkg/db/queries/agent.sql#L1138) · [清理计时回归测试](https://github.com/multica-ai/multica/blob/v0.14.1/server/internal/service/task_undelivered_claim_recovery_test.go#L147)。以上为版本源码和测试走读，未进行自托管实测。

## 项目怎么运行、升级与维护

### 仓库已有的运维设计

| 已在源码或官方文档中核对 | 为什么值得借鉴 |
| --- | --- |
| `make selfhost` 拉发布镜像，`make selfhost-build` 使用当前源码构建；首次生成必要的随机密钥，已有配置和卷可复用 | 明确区分验证源码与使用发布制品。升级时应记录 CLI、Daemon、服务镜像及数据库迁移版本。不把当前 Git `main` 和运行中的镜像当成同一版本 |
| Compose 等数据库健康后启动 API，官方建议用 `/readyz` 分别验证数据库和迁移；`selfhost-wait.sh` 从 Compose 读取实际宿主端口，而不是猜配置 | 容器在运行不等于服务可接流量；等待脚本的完成提示也不能替代 readiness 与端到端验收 |
| `make up/status/down` 把开发环境当作可管理对象；端口、数据库、CLI profile 在锁下分配并登记；`down` 停进程保留数据，`destroy` 才清理环境；过期临时环境有回收入口 | 多 worktree 或多 Agent 并行时，先证明「连的是我的实例」，否则错跑数据库、串 profile 或缓存泄漏往往比代码报错更隐蔽 |
| `runBatchPoller` 有更新屏障；派发子任务前先计入活动任务；Run 启动前可抢占低优先级仓库缓存维护 | 版本切换和后台维护都应让位于正在启动或执行的任务；是否可以重启 Daemon，不用仅靠队列长度猜 |

[自托管与开发环境入口](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/Makefile#L79-L195) · [端口与健康探测](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/scripts/selfhost-wait.sh#L26-L75) · [环境的生命周期与隔离约束](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/scripts/dev-env.sh#L1-L66) · [Daemon 更新与维护屏障](https://github.com/multica-ai/multica/blob/7c761dfaab6314006ca4b221f41dff6dee3781eb/server/internal/daemon/daemon.go#L5658-L5738) · [自托管就绪检查](https://multica.ai/docs/self-host-quickstart)

### 推荐的值班与发布方法（不是现成 SLA）

| 常见告警 | 第一反应 | 运维设计建议 |
| --- | --- | --- |
| `queued` 堆积，在线 Runtime 数没有下降 | 分别看 Daemon 空闲槽、Agent 上限和共享 Runtime 上限；必要时查绑错 Runtime、低优先级饥饿 | 按工作区、Runtime 和触发来源看排队时长分位数、容量拒绝比；用 task ID 串起服务端和 Daemon 日志 |
| 有 Run 长时间卡在 `dispatched` 或 `waiting_local_directory` | 对照 Start 时间、准备租约和 checkout 阶段；还要查相同真实路径是否正被编码 Run 占用 | 单独看准备阶段时长、目录等待与重领次数；不应一律手动重试 |
| `running` 时长异常、心跳间歇丢失 | 分辨 Daemon 失联、工具静默和外部依赖阻塞；用 `multica daemon status` / `multica daemon logs -f` 对照 Run 的最后一条消息 | 将 Runtime 健康与 CLI 进展作为两个信号；缩短值班定位路径，不靠单一超时告警 |
| 升级后有新版本但不能跑任务 | 从就绪探针走到实际 API，再连接一个测试 Daemon，走完一个小工单和一条回传链路 | 同时验证前端、API、数据库迁移及 Daemon 协议；先演练备份恢复，再考虑回退制品，不能假设数据库迁移可逆 |

**备份应分成两张清单。** 控制面备份 PostgreSQL 和附件存储，按组织密钥策略保管恢复需要的配置；执行面另管未提交的文件、工作树与工具会话，关键交付应以可重建的提交、PR 和证据为准。这些是从部署边界推导的维护建议，不等同于 Multica 承诺了跨机器进程迁移、自动备份或开箱即用的指标与 SLA。

## 对照现有材料

[完整场景模拟：正常交付、Runtime 离线与领取响应丢失](/specials/multica/) · [原始工单走读与 Squad 交接](/posts/multica.html) · [返回拆解系列](/topics.html#source-analysis)

**交付之后：** [用 Harbor 验收同一张 CSV 工单](/anatomy/harbor.html)，看怎么区分交付不合格和评测没跑成。
