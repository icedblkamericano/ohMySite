"use strict";

const byId = (id) => document.getElementById(id);
const models = {
  issue: {
    type: "Issue",
    title: "团队围绕同一张工单工作",
    description: "Issue 保存目标、负责人、讨论和业务状态。需求可以反复讨论、补充和重新指派，每次触发都可以在同一张工单上留下运行记录。",
    example: "修复 CSV 导出列顺序，等待 QA 验收",
  },
  run: {
    type: "Run",
    title: "每次执行都有独立记录",
    description: "Run 记录触发来源、排队、执行、消息和最终结果，后端主要叫 Task。一次 Run 正常结束后，团队仍可继续在 Issue 上补充需求或验收。",
    example: "Codex 根据 QA 评论补充空数据边界测试",
  },
  runtime: {
    type: "Runtime",
    title: "执行能力绑定到具体机器",
    description: "Runtime 表示工作区可用的一份执行能力，通常是一台机器上的一种编码工具或自定义配置。一台装有 Codex 和 Claude Code 的机器可以为工作区注册两个 Runtime。",
    example: "构建机上的 Codex，当前可领取任务",
  },
  agent: {
    type: "Agent",
    title: "一份可复用的团队角色",
    description: "Agent 保存身份、说明、Skills、模型、执行配置和访问权限。它绑定 Runtime，收到指派、评论或聊天后才产生 Run。",
    example: "后端开发 Agent，配置了仓库规范和测试 Skills",
  },
  daemon: {
    type: "Daemon",
    title: "执行机上的后台进程",
    description: "Daemon 注册 Runtime、发送心跳、领取任务、准备工作目录，并调用编码工具。它消费工具事件，把进度、消息、用量和结果回传给服务。",
    example: "构建机上的 multica 进程为两个 Runtime 领取工作",
  },
};

const shared = {
  queued: {
    actor: "控制面",
    state: "queued",
    label: "入队",
    title: "Issue 触发一个 Run",
    description: "指派给 Agent 后，TaskService 创建任务行，状态为 queued，并通知对应 Runtime。",
    event: "task.queued",
  },
  dispatched: {
    actor: "Daemon 与 Go 服务",
    state: "dispatched",
    label: "领取",
    title: "Daemon 先拿本机槽位，再领取",
    description: "服务端在事务里检查 Agent 和 Runtime 的容量，锁定并更新任务行，同时写入准备租约。Daemon 拿到本次 Run 的上下文和临时凭证。",
    event: "claim.accepted",
  },
  running: {
    actor: "Daemon 与编码工具",
    state: "running",
    label: "执行",
    title: "启动编码工具并消费事件",
    description: "Daemon 准备目录和执行配置，确认 Start 后通过 Provider 适配器启动编码工具。工具执行期间，Daemon 将消息、进度和用量回传。",
    event: "run.started",
  },
  completed: {
    actor: "工作台",
    state: "completed",
    label: "交付",
    title: "这次 Run 结束，Issue 等待验收",
    description: "Daemon 上报最终结果，执行记录写回平台。团队可以在 Issue 里查看产出、讨论或触发下一次执行。",
    event: "run.completed",
  },
};

const scenarios = {
  normal: [shared.queued, shared.dispatched, shared.running, shared.completed],
  offline: [
    shared.queued,
    {
      actor: "Runtime 活性",
      state: "queued",
      label: "离线等待",
      title: "Runtime 掉线，待领取的 Run 继续排队",
      description: "这张工单的 Run 已经入队，Runtime 随后掉线。Run 等待绑定的 Runtime 恢复。排队过期还要求 Runtime 失联时间和 Run 排队时间都超过宽限。",
      event: "runtime.offline",
    },
    {
      actor: "Daemon 与 Go 服务",
      state: "dispatched",
      label: "重新上线",
      title: "原 Runtime 恢复后领取",
      description: "本示例在重连宽限内恢复。活性检查通过后，原 Runtime 领取这次 Run。Run 仍使用其绑定机器上的目录与工具。",
      event: "runtime.reconnected",
    },
    shared.running,
    shared.completed,
  ],
  reclaim: [
    shared.queued,
    {
      actor: "Go 服务",
      state: "dispatched",
      label: "已派发",
      title: "派发已提交，响应在途中丢失",
      description: "数据库里已有派发时间与准备租约。Daemon 未收到 claim 响应，也就没有发出 Start 确认，此时任务行没有 started_at。",
      event: "claim.response_lost",
    },
    {
      actor: "同一个 Runtime",
      state: "dispatched",
      label: "重领",
      title: "恢复窗口过后，Runtime 重领同一个 Run",
      description: "超过恢复窗口且准备租约过期后，符合条件的 Runtime 可重领同一任务行。重领刷新 dispatched_at，晚到的旧请求无法通过启动归属校验。",
      event: "claim.reclaimed",
    },
    shared.running,
    shared.completed,
  ],
};

function setupTabs(group, panelId, render) {
  const list = document.querySelector('[data-tab-group="' + group + '"]');
  const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
  const panel = byId(panelId);
  if (list.dataset.orientation === "vertical") list.setAttribute("aria-orientation", "vertical");

  function activate(tab) {
    for (const other of tabs) {
      const active = other === tab;
      other.setAttribute("aria-selected", String(active));
      other.tabIndex = active ? 0 : -1;
    }
    panel.setAttribute("aria-labelledby", tab.id);
    render(tab.dataset.value);
  }

  list.addEventListener("click", (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) activate(tab);
  });
  list.addEventListener("keydown", (event) => {
    const index = tabs.indexOf(event.target);
    if (index < 0) return;
    let next;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        next = (index + 1) % tabs.length;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        next = (index - 1 + tabs.length) % tabs.length;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    tabs[next].focus();
    activate(tabs[next]);
  });
  activate(tabs.find((tab) => tab.getAttribute("aria-selected") === "true") ?? tabs[0]);
  return (value) => {
    const tab = tabs.find((item) => item.dataset.value === value);
    if (tab) activate(tab);
  };
}

const selectModel = setupTabs("model", "model-panel", (key) => {
  const model = models[key];
  byId("model-type").textContent = model.type;
  byId("model-title").textContent = model.title;
  byId("model-desc").textContent = model.description;
  byId("model-example").textContent = model.example;
});

for (const link of document.querySelectorAll("[data-model-link]")) {
  link.addEventListener("click", () => selectModel(link.dataset.modelLink));
}

const stepList = byId("step-list");
const backButton = byId("step-back");
const nextButton = byId("step-next");
const playButton = byId("step-play");
let steps = [];
let currentStep = 0;
let playbackTimer = null;

function showStep(index) {
  currentStep = index;
  const step = steps[index];
  byId("step-actor").textContent = step.actor;
  byId("step-state").textContent = step.state;
  byId("step-title").textContent = step.title;
  byId("step-desc").textContent = step.description;
  byId("step-event").textContent = step.event;
  Array.from(stepList.querySelectorAll("button")).forEach((button, number) => {
    if (number === index) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  });
  backButton.disabled = index === 0;
  nextButton.textContent = index === steps.length - 1 ? "从头开始" : "下一步";
}

function stopPlayback() {
  if (playbackTimer !== null) window.clearInterval(playbackTimer);
  playbackTimer = null;
  playButton.textContent = "自动播放";
  playButton.setAttribute("aria-pressed", "false");
}

function selectScenario(key) {
  stopPlayback();
  steps = scenarios[key];
  stepList.replaceChildren();
  steps.forEach((step, index) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    const number = document.createElement("span");
    const label = document.createElement("span");
    button.type = "button";
    number.className = "step-index";
    number.textContent = String(index + 1).padStart(2, "0");
    number.setAttribute("aria-hidden", "true");
    label.textContent = step.label;
    button.append(number, label);
    button.addEventListener("click", () => {
      stopPlayback();
      showStep(index);
    });
    item.append(button);
    stepList.append(item);
  });
  showStep(0);
}

backButton.addEventListener("click", () => {
  stopPlayback();
  if (currentStep > 0) showStep(currentStep - 1);
});
nextButton.addEventListener("click", () => {
  stopPlayback();
  showStep((currentStep + 1) % steps.length);
});
playButton.addEventListener("click", () => {
  if (playbackTimer !== null) {
    stopPlayback();
    return;
  }
  if (currentStep === steps.length - 1) showStep(0);
  playButton.textContent = "暂停播放";
  playButton.setAttribute("aria-pressed", "true");
  playbackTimer = window.setInterval(() => {
    showStep(currentStep + 1);
    if (currentStep === steps.length - 1) stopPlayback();
  }, 2400);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopPlayback();
});
setupTabs("scenario", "scenario-panel", selectScenario);

setupTabs("squad", "squad-panel", (mode) => {
  const direct = mode === "direct";
  const avatar = byId("squad-third-avatar");
  avatar.textContent = direct ? "Q" : "L";
  avatar.className = direct ? "avatar avatar-qa" : "avatar avatar-lead";
  byId("squad-third-name").textContent = direct ? "QA" : "Leader";
  byId("squad-third-action").textContent = direct ? "由 Backend 直接 @QA，接着验证导出结果。" : "被结果唤醒，评论 @QA 安排测试。";
  byId("squad-third-tag").textContent = direct ? "Worker Run" : "Leader Run";
  byId("squad-fourth").hidden = direct;
  byId("squad-summary").textContent = direct
    ? "成员可直接交给下一位成员。失败、转派达到限制或缺少下一位负责人时，工作回到 Leader。"
    : "成员回报后，默认由 Leader 决定下一步。";
});

const sourceControl = byId("source-control");
for (const link of document.querySelectorAll('a[href="#source-control"]')) {
  link.addEventListener("click", () => { sourceControl.open = true; });
}
