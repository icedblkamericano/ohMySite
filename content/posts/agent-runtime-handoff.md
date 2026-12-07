同一个对话窗口里，上一轮让 Codex 修改代码，下一轮让 Claude Code 补测试。用户想保留的东西很具体：已经说明的需求、刚才改过的文件、哪些测试跑过，以及哪些决策还在等确认。用这个例子看不同 Runtime，比笼统地比较谁支持「恢复」更清楚。

## 从各工具的执行对象看差异

| 研究对象 | 适合观察的机制 | 用同一任务追问 |
| --- | --- | --- |
| Claude Code、Codex | 会话驱动的工具循环。Codex App Server 用 Thread、Turn、Item 向客户端描述交互 | 恢复历史后，怎样确认磁盘上的改动？ |
| DeepSeek Harness、OpenHands | 前者从插件组合看执行循环，后者从 Conversation、Workspace 和工具观察看执行边界 | 更换执行环境后，历史和文件分别从哪里恢复？ |
| Multica | Daemon 和适配器协调已有的 Agent 工具 | 旧执行器超时后，谁能确认工作区可被重新领取？ |
| LangGraph | 状态图和检查点保存工作流进度 | 重跑节点时，已经发生的外部写入怎样核对？ |
| Cursor、Qoder | 可从本地或云端工作区、任务说明和交付体验比较产品 | 哪些恢复行为能通过产品验证，哪些内部机制仍待确认？ |
| 托管 Agent 服务 | 将模型与工具循环、持久会话和沙箱分开管理 | 沙箱重建后，哪些产物仍能读取？ |

这张表整理的是阅读角度。运行时可以同时具备多种机制；跨产品故障恢复能力仍须用同一任务验证。[站内 Harness 拆解](./harness.html) · [Multica 架构](../anatomy/multica.html) · [OpenHands SDK](https://github.com/OpenHands/software-agent-sdk) · [LangGraph 持久化](https://docs.langchain.com/oss/python/langgraph/persistence)

## 组件可以升级，第三方能接手到什么程度？

同一 Harness 换模型，只要接口支持，原系统还能负责整理上下文和调用工具。换成另一个 Harness，新执行者要理解旧系统的事件、工具返回值和工作区。把 Harness、Session、Sandbox 解耦，为分别升级组件创造条件。由此还推导不出 Codex 和 Claude Code 具备互读原生会话的兼容契约。[Codex App Server](https://developers.openai.com/codex/app-server/) · [Claude Code 工作方式](https://code.claude.com/docs/en/how-claude-code-works) · [Managed Agents](https://platform.claude.com/docs/en/managed-agents/overview)

## 一次可以验收的交接

一种设计是让平台保存主 Session，分别关联 Codex Thread 和 Claude Code 的原生会话。上一轮结束时，平台先确认旧执行者已交出工作区写权限，核对未完成调用，再记录任务目标、具体代码版本、未提交差异、测试命令及结果、剩余问题和授权范围。下一轮由 Claude Code 在自己的会话中加载这份交接记录，读取实际工作区并继续。

例如 Codex 已修复字段顺序，但只跑过单元测试。Claude Code 应能指出剩余的是导出集成测试，且能读到原补丁。若交接记录只写了「已修复并测试」，新执行者很容易把局部证据误读成验收完成。保留原始结果引用比写一段流畅的摘要更重要。

另一种方案由每个工具保留全部历史，平台只传摘要和文件，接入较轻，但容易丢掉失败尝试及其原因。完整统一事件存储便于查询，却会提高适配成本。这里提出的目标是业务上的连续性：用户不用重新交代，下一位执行者能说清当前事实、核验已有成果、继续未完工作。模型内部状态和执行中的进程另有迁移条件。
