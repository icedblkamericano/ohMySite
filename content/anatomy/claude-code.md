## 证据边界

这篇是**公开接口拆解**。Claude Code 的内部调度器、会话存储与提示组装源码不在本文可核实范围内。下面的 4+1 是对产品可观察行为与 SDK 契约的归纳，不是内部实现还原。

## 逻辑视图：收集上下文、行动、验证

主会话围绕任务反复读取上下文、调用工具和验证结果；子代理适合隔离需要单独探索的上下文。项目约束、权限和 Hooks 是不同职责：项目约束告诉 Agent 怎样工作，权限决定工具能否运行，Hooks 可以在受支持的生命周期位置加入确定性检查。[工作方式](https://code.claude.com/docs/en/how-claude-code-works) · [子代理](https://code.claude.com/docs/en/sub-agents)

## 开发视图：公开扩展面而非内部模块

| 接口 | 放什么 | 不要假定什么 |
| --- | --- | --- |
| [项目记忆](https://code.claude.com/docs/en/memory) | 团队约定、项目上下文 | 不是安全边界 |
| [Hooks](https://code.claude.com/docs/en/hooks) | 调用前检查、调用后记录 | 不推断私有消息总线的实现 |
| [权限配置](https://code.claude.com/docs/en/permissions) | 允许、询问和拒绝的策略 | 与文件系统/网络沙箱职责不同 |
| [Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview) | 嵌入上游能力并消费可观察工作消息 | 不把其接口等同于核心源码 |

## 进程视图：权限决定与执行结果分开

以 Edit 为例，模型提出修改参数，受支持的前置工具事件与权限机制参与判断，放行后执行，结果影响会话下一步。在 Bash 场景，还要看实际启用的沙箱配置。调试时分别记录触发了哪些 Hooks、权限决定，以及工具是否真的运行。[沙箱说明](https://code.claude.com/docs/en/sandboxing)

## 物理视图：工作树、执行权限与工具服务

同一个 Agent 指令在不同执行主机的文件访问、命令环境和外部工具连接可能不同。把工作区、执行权限和外部服务身份作为部署边界。文件检查点覆盖范围与对话恢复范围不同，不把任意外部操作都算进可回退状态。[检查点说明](https://code.claude.com/docs/en/checkpointing)

## ＋1 场景：修改文件前阻止越界

在一个示例仓库里为指定路径配置前置校验，再用同一任务尝试允许和拒绝的路径。预期证据是明确的工具决策、文件实际变化及下一步 Agent 行为。以真实可观察输出验收，而不是靠模型自报“遵守了路径规则”。

[返回三种 Harness 的交互对照](/specials/harness.html#claude)
