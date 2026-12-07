## Multica 负责交付，谁来证明交付正确？

写了一个 Skill，不知道它是不是更有效？做了一个 Agent，单看最后一句「已完成」又判断不了它有没有做好？做法是把真实任务复刻成可重复、可独立验收的实验。

接着看 [Multica 的 CSV 工单](/anatomy/multica.html)：后端 Agent 修复导出列顺序，交给 QA。Multica 回答**谁领到工单、在哪台机器执行，断线后怎么恢复**；Harbor 可以帮 QA 回答**交付的代码是否通过同一套验收，以及换了 Skill 后结果有没有变好**。下面是两个框架的职责对照，不是 Multica 已集成 Harbor 的声明。源码固定在 [Harbor v0.28.0](https://github.com/harbor-framework/harbor/releases/tag/v0.28.0)。

要区分两种实验：**验收现有交付**时，把 Multica 产出的候选提交装入环境，运行独立检查，别让另一个 Agent 二次修复后再判原提交通过；**比较 Skill** 时则从同一个故障提交出发，让两组 Agent 分别修改代码，再用同一个 Verifier 判分。

## 4+1 视图：把同一张工单变成评测

<figure class="article-figure"><figcaption>一次评测的数据流：这里没有调用 Multica 的派单接口</figcaption><ol class="diagram"><li><strong>Task</strong><span>固定源码与输入，描述 CSV 修复目标</span></li><li><strong>Job → Trial</strong><span>按配置安排运行；每次 Trial 独立取证</span></li><li><strong>Verifier</strong><span>运行真实导出入口，解析 CSV，比对契约</span></li><li><strong>结果</strong><span>记录 reward、阶段异常、耗时和可用轨迹</span></li></ol></figure>

| 视图 | 具体看什么 | 对应实现或证据 |
| --- | --- | --- |
| 逻辑 | Task 是题目和判定规则，Agent 是被测对象，Environment 是执行边界，Verifier 是验收者；Trial 是一次运行，Job 管一组运行 | [任务配置模型](https://github.com/harbor-framework/harbor/blob/v0.28.0/src/harbor/models/task/config.py#L850) |
| 开发 | Job 解析任务和 Agent 配置，构建 Trial 配置；Verifier 管测试装载、执行及 reward 读取；异常和分数分别进结果模型 | [Job._init_trial_configs](https://github.com/harbor-framework/harbor/blob/v0.28.0/src/harbor/job.py#L448-L466) · [Verifier.verify](https://github.com/harbor-framework/harbor/blob/v0.28.0/src/harbor/verifier/verifier.py#L198) · [TrialResult](https://github.com/harbor-framework/harbor/blob/v0.28.0/src/harbor/models/trial/result.py#L129-L150) |
| 进程 | 单步 Trial 先跑 Agent、同步日志、收集产物，再跑 Verifier；独立验收环境下先停 Agent 环境，共用环境则在验收之后停 | [SingleStepTrial._run](https://github.com/harbor-framework/harbor/blob/v0.28.0/src/harbor/trial/single_step.py#L38-L56) |
| 物理 | 本地方案可由宿主机跑 Harbor 与 Docker，Trial 在隔离环境内跑。验收环境可按配置独立接收产物，避免把被测工作区里的测试当成可信裁判 | [验收环境配置](https://github.com/harbor-framework/harbor/blob/v0.28.0/src/harbor/models/task/config.py#L596-L632) · [单步验收分支](https://github.com/harbor-framework/harbor/blob/v0.28.0/src/harbor/trial/single_step.py#L89) |
| 场景（+1） | 从故障提交跑两组：默认 Agent vs. 加载 CSV 排查 Skill。两组交付都用同一个独立 Verifier 验收 | 比较有效通过率与无效率，并抽查轨迹，看 Skill 是否真的让 Agent 改到共享导出逻辑 |

这里最有用的源码边界不是「执行完就打分」，而是三步：`SingleStepTrial._run_verifier` 根据异常策略决定是否能评分；`Verifier.verify` 先清理旧 reward，再执行测试并收集本轮结果；`TrialResult.reward_valid` 要求存在 reward，且 Trial 和步骤记录的异常都允许这份分数有效。也就是说，**有异常不一概作废，写出了分数也不一概有效**。报告不要只读最后一个数字。

## CSV 工单的验收契约

以下列名和值是用于演示的固定夹具，不是 Multica 源码里的业务字段。

| 检查项 | 最小用例 | 为什么值得测 |
| --- | --- | --- |
| 列顺序和行值 | 表头精确等于 `id,customer,total`；数据中的金额仍在 `total` 列 | 只修表头、不改数据顺序，也会被抓住 |
| 转义 | 客户名用 `王, "小明"`，用标准 CSV 解析器比对解析值 | 直接拼字符串容易让一列变成两列 |
| 泛化 | 用第二份不同数据再跑一次实际导出入口 | 防止一个固定样例通过，就误认整个功能通过 |
| 约束 | 输入夹具不变；验收代码与期望值不由 Agent 提交 | 不能靠改测试、改输入或丢记录拿到满分 |

任务目录可以用下列结构。把故障提交与输入夹具装进镜像，把测试留给 Verifier；若要测已有交付，就把候选提交当作待验收输入。

```text
csv-export/
├── instruction.md         # 提供目标、示例、允许的操作与交付位置
├── task.toml              # 固定 Agent 和 Verifier 的阶段预算与环境配置
├── environment/
│   └── Dockerfile        # 固定依赖、源码提交和输入夹具
├── tests/
│   └── test.sh           # 调用实际导出入口，解析结果并写 reward
└── solution/             # 可选；用已知正确的修复给题目做自测
```

**判分写三条，不写成一个兜底的 `else 0`。**

| 本次看到的证据 | 怎么记 | 下一步 |
| --- | --- | --- |
| 验收跑完，表头、行值、转义和约束均满足 | 有效，`reward = 1` | 记通过，必要时抽查轨迹 |
| 验收跑完，确认表头错序或值落错列 | 有效，`reward = 0` | 查改动和 Agent 轨迹，加入回归 |
| 镜像没起来，或 Verifier 自身缺依赖、没产出可信结果 | 无效，不冒充 `reward = 0` | 查环境或验收日志，修复后按同配置重跑 |

对 Linux 任务，Verifier 的常见输出是 `/logs/verifier/reward.txt` 中的数值。只有检查确实完成时才写 0 或 1；留好异常日志，让 Harbor 的结果模型判断是否有效。预期失败与框架故障要由验收逻辑明确区分，不要把测试进程所有非零退出码都吞成 0。交付物用解析器验行为，别只看是否存在 `export.csv`。不要求 Agent 模仿参考解的操作顺序，除非那个顺序本身就是安全或业务约束。

## 从一个用例到长期维护

1. **先验证裁判。** 在同一镜像下跑已知正确版和旧故障版，确保分别得 1、0；再模拟验证器缺依赖，确认它不会污染通过率。通过这三步，再烧模型额度。
2. **做一次能归因的对照。** 固定故障提交、任务集、Agent 版本、模型、工具权限、环境和预算，只改 Skill 是否加载。覆盖「应该触发」和「请求相似但不该触发」，再加历史故障回归和不参与调参的留出题。v0.28.0 的重复采样参数是 [`--n-samples`](https://github.com/harbor-framework/harbor/blob/v0.28.0/src/harbor/cli/jobs.py#L471-L480)，不是旧稿里的 `--n-attempts`。区分独立采样与故障重试，不把重试一直算到成功。
3. **把分母写出来。** 例如 10 次中 7 过、1 次有明确反例、2 次没拿到有效成绩，就同时报「有效成绩中 7/8 通过，整体 2/10 无效」，而不是只发 87.5%。这是口径示例，不是实测数据。可同时记录耗时、token 和已知费用；计费缺失或估算要标出来，跨版本对照留意 [v0.28.0 的费用统计修复](https://github.com/harbor-framework/harbor/releases/tag/v0.28.0)。
4. **发布和排障分开做。** 每次归档任务版本、源码提交、镜像摘要、Job 配置、Trial 结果和验收日志；轨迹留多少取决于排障需求与数据合规。镜像构建失败先查环境；有有效的 0 分再看补丁和 Agent 轨迹；没有 reward 或 reward 无效先查 Verifier 与异常类型。升级 Harbor、镜像或 Agent 后先重跑小型 smoke 集，再开并发。离线分数不能代替 Multica 线上交付和人工复核。

[回到 Multica 4+1 架构](/anatomy/multica.html) · [重看同一张 CSV 工单的调度演示](/specials/multica/#execution) · [返回拆解系列](/topics.html#source-analysis)

本文为源码走读与可复用的评测设计，不报告 Harbor 或 Multica 的端到端跑分。
