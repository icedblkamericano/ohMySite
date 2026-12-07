## 逻辑视图：一次 Turn 是服务端业务边界

Codex 把客户端、App Server 协议与 Agent 内核分开。客户端用 **Thread** 定位可跨轮继续的工作，用 **Turn** 表示一次用户请求的处理，用 **Item** 表示用户消息、工具执行或 Agent 输出等可观察单元。协议适合让终端或其他客户端呈现会话；具体下一步是否调用模型、是否执行工具，由内核负责。不要把 App Server 的通知当作模型 prompt 的逐字副本。[App Server 工程说明](https://openai.com/index/unlocking-the-codex-harness/)

## 开发视图：从 Rust 会话循环到工具策略

| 源码入口 | 职责 | 设计取舍 |
| --- | --- | --- |
| [core/src/session/turn.rs](https://github.com/openai/codex/blob/main/codex-rs/core/src/session/turn.rs) | 跟踪 Turn 的模型调用、工具输出与下一步 | 客户端不需要实现 Agent Loop |
| [core/src/tools/router.rs](https://github.com/openai/codex/blob/main/codex-rs/core/src/tools/router.rs) | 将结构化工具请求映射到工具处理器 | 模型选用工具，代码决定请求如何分发 |
| [core/src/tools/orchestrator.rs](https://github.com/openai/codex/blob/main/codex-rs/core/src/tools/orchestrator.rs) | 组织受管工具的审批与沙箱执行路径 | 同一工具的权限与运行策略不散落在 UI |
| [app-server](https://github.com/openai/codex/tree/main/codex-rs/app-server) | 会话、轮次、通知与客户端请求的协议边界 | UI 可独立演进，交互仍受协议约束 |

链接指向上游公开分支，随版本变化。读具体代码时以本次 checkout 的提交为准。

## 进程视图：模型输出不是工具结果

客户端启动一轮 → 内核组装历史和工具 → 模型返回工具请求 → Router 分发 → 工具执行层处理权限和运行策略 → 结果作为新观察供下一次模型调用。模型知道的是被返回的结果。对一个失败的测试，Harness 应保留退出状态和可回查的错误输出；不能把“Shell 正常退出”直接解释为业务验收。

## 物理视图：客户端、运行主机与模型服务是三个边界

App Server 可以为客户端提供稳定协议；运行工作区、工具子进程和沙箱属于执行环境；模型推理属于另一个服务边界。具体部署可以同机，逻辑分层仍成立。运维排障先判断是协议事件没有送到 UI、执行命令在本机被拦截，还是模型请求失败，不把这三类问题混成一个超时。

## ＋1 场景：修空配置崩溃

客户端发起 Turn。内核先取代码上下文，再调用编辑工具；测试的非零退出作为工具结果回到循环；模型读到失败才决定继续修复或停下。验收建议同时记录 thread ID、turn ID、工具调用与退出状态，可定位失败在哪一层。输出已产生外部副作用时，重试前应核对现场；这条是集成建议，不是对 Codex 提供 exactly-once 的声明。

[返回三种 Harness 的交互对照](/specials/harness.html#codex)
