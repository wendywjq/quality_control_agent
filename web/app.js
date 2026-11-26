import {
  state,
  actions,
  $,
  db,
  esc,
  btn,
  icon,
  tag,
  muted,
  modal,
  close,
  notice,
  refresh,
  api,
  box,
  empty,
  page,
  paths,
  go,
  groups,
  titles,
  field,
  opts,
} from "./ui.js";
import { home } from "./home.js";
import { calls } from "./calls.js";
import { labels, searchLabels } from "./standards.js";
import { mistakes } from "./mistakes.js";
import { contents } from "./content.js";
import { tasks, experiments, showTask } from "./tasks.js";
import { dashboard, mq, runtime } from "./monitor.js";
const screens = {
  home,
  calls,
  labels,
  contents,
  tasks,
  experiments,
  wrong: mistakes,
  dashboard,
  mq,
  runtime,
};
const names = {
  home: "首页",
  calls: "模型调用",
  tasks: "审核任务",
  contents: "内容库",
  dashboard: "审核监控",
};
function render() {
  if (!db()) return;
  if (sessionStorage.getItem("qc-locked") === "yes") {
    $("header").innerHTML =
      '<div class="brand"><span class="mark">质</span>智能质检</div>';
    $("float").innerHTML = "";
    $("app").innerHTML =
      `<section class="panel" style="max-width:420px;margin:12vh auto"><h1>本地工作台</h1><p class="sub muted">使用此设备上的体验身份继续。</p>${btn("进入工作台", "login", "", "primary")}</section>`;
    return;
  }
  const k = page(),
    g = Object.keys(groups).find((g) => groups[g].includes(k)) || "home";
  state.views["nav-" + g] = k;
  $("header").innerHTML =
    `<a class="brand" href="#/home" aria-label="智能质检，回到首页"><img class="mark" src="/assets/app-logo.png" alt="">智能质检</a><nav class="row tight" aria-label="主导航">${Object.keys(
      names,
    )
      .map(
        (n) =>
          `<a class="nav ${g === n ? "active" : ""}" href="#${paths[state.views["nav-" + n] || n]}">${icon(n)}${names[n]}</a>`,
      )
      .join(
        "",
      )}</nav><div class="tools">${btn(icon("mail"), "inbox", "", "", 'aria-label="消息中心"')}${btn(icon("feedback") + " 反馈", "feedback")}${btn('<span class="avatar">青</span><span>体验用户<br><small class="role">标准评测</small></span>　⌄', "profile", "", "profile")}${btn(icon("logout") + " 退出登录", "logout")}</div>`;
  $("app").innerHTML =
    (k === "home"
      ? ""
      : `<nav class="tabs" aria-label="页面导航">${groups[g].map((n) => `<a class="${n === k ? "active" : ""}" href="#${paths[n]}">${titles[n]}</a>`).join("")}</nav>`) +
    screens[k]();
  $("float").innerHTML = btn(
    '<img src="/assets/floating-monitor.png" alt="">' +
      `<b>${db().tasks.filter((t) => ["运行中", "排队中"].includes(t.status)).length}</b>`,
    "live",
    "",
    "floating",
    'aria-label="模型运行监控"',
  );
  document.title = (k === "calls" ? "模型调用" : titles[k]) + " · 智能质检";
  state.lastPage = k;
}
actions.refreshPage = async () => {
  await refresh();
  render();
};
actions.goto = go;
actions.close = close;
actions.render = render;
actions.reset = () => {
  delete state.filters[page()];
  delete state.orders[page()];
  state.pages[page()] = 1;
  render();
};
actions.order = (key) => {
  const k = page(),
    old = state.orders[k];
  state.orders[k] = [key, old?.[0] === key ? -old[1] : 1];
  state.pages[k] = 1;
  render();
};
actions.page = (num) => {
  state.pages[page()] = Number(num);
  render();
};
actions.refreshLive = async () => {
  await refresh();
  actions.live();
};
actions.feedback = () =>
  modal(
    "意见反馈",
    `<form data-submit="sendFeedback" class="stack">${field("反馈内容", '<textarea name="text" required maxlength="2000" placeholder="描述遇到的问题或建议"></textarea>')}<small>反馈保存在此工作台，可在消息中心查看。</small><button class="primary">提交反馈</button></form>`,
    "narrow",
  );
actions.sendFeedback = async (_, form) => {
  await api("feedback", { text: form.elements.text.value });
  await refresh();
  actions.inbox();
};
actions.inbox = () =>
  modal(
    "消息中心",
    box(
      "意见反馈",
      db()
        .feedback.map(
          (x) =>
            `<div class="listitem">${tag(x.status)}　${esc(x.text)}${muted(x.date)}</div>`,
        )
        .join("") || empty("暂无反馈记录"),
    ) +
      box(
        "权限申请",
        db()
          .permissions.map(
            (x) =>
              `<div class="listitem">${tag(x.status)}　${esc(x.text)}${muted(x.date)}</div>`,
          )
          .join("") || empty("暂无权限申请"),
      ),
    "narrow",
  );
actions.profile = () =>
  modal(
    "用户信息",
    `<h2>体验用户</h2><p class="sub">demo　${tag("标准评测", "green")}</p><div class="stack">${btn("Agent 接入", "agentAccess")}${btn("申请权限", "permission")}</div>`,
    "narrow",
  );
function agentAccess(value = "") {
  const keys = (db().tokens || [])
    .map(
      (t) =>
        '<div class="listitem between"><code>' +
        esc(t.id) +
        "</code>" +
        muted(t.date) +
        btn("停用", "revokeToken", t.id) +
        "</div>",
    )
    .join("");
  modal(
    "Agent 接入",
    box(
      "本地 API 令牌",
      keys +
        btn("生成令牌", "issueToken") +
        (value
          ? '<p class="note padtop">请保存本次生成的令牌，关闭后仅显示编号。</p><pre>' +
            esc(value) +
            "</pre>"
          : ""),
    ) +
      box(
        "调用方式",
        '<pre>Authorization: Bearer &lt;本地令牌&gt;\nPOST /agent/v1/import\n{"rows":[{"text":"周末读书会"}],"run":true}\n\nGET /agent/v1/task/{任务编号}</pre>',
      ),
    "narrow",
  );
}
actions.agentAccess = () => agentAccess();
actions.issueToken = async () => {
  const t = await api("issue-token", {});
  await refresh();
  agentAccess(t.value);
};
actions.revokeToken = async (id) => {
  await api("revoke-token", { id });
  await refresh();
  agentAccess();
};
actions.permission = () =>
  modal(
    "申请权限",
    `<form class="stack" data-submit="requestRole">${box("当前身份", tag("标准评测", "green") + "　导入内容、创建审核和规则测试")}${field("申请角色", `<select name="role">${opts(["巡检", "内容查阅"])}</select>`)}${field("申请理由", '<textarea required name="reason" maxlength="1000"></textarea>')}<small>申请保存在本地，状态可在消息中心查看。</small><button class="primary">提交申请</button></form>`,
    "narrow",
  );
actions.requestRole = async (_, form) => {
  await api("permissions", {
    text: form.role.value + " · " + form.reason.value,
  });
  await refresh();
  actions.inbox();
};
actions.logout = () => {
  sessionStorage.setItem("qc-locked", "yes");
  close();
  render();
};
actions.login = () => {
  sessionStorage.removeItem("qc-locked");
  render();
};
function error(e) {
  const msg = e?.message || String(e);
  if ($("modal").open && $("dialog-error")) $("dialog-error").textContent = msg;
  else notice(msg);
}
async function invoke(name, id, el, submitter) {
  try {
    await actions[name]?.(id, el, submitter);
  } catch (e) {
    error(e);
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-action]");
  if (b) {
    if (b.disabled) return;
    invoke(b.dataset.action, b.dataset.id, b);
  } else if (e.target === $("modal")) {
    const r = e.target.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      close();
  }
});
document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (!f.dataset.submit) return;
  e.preventDefault();
  if (f.dataset.busy) return;
  f.dataset.busy = "1";
  const s = e.submitter;
  if (s) s.disabled = true;
  try {
    await invoke(f.dataset.submit, f.dataset.id, f, s);
  } finally {
    delete f.dataset.busy;
    if (s) s.disabled = false;
  }
});
function changeFilter(el) {
  const name = el.dataset.filter,
    k = page();
  state.filters[k] ??= {};
  state.filters[k][name] = el.value;
  if (k === "labels" && name === "q") searchLabels(el.value);
  state.pages[k] = 1;
  const focused = document.activeElement === el;
  const pos = el.type === "search" ? el.selectionStart : null;
  render();
  if (focused) {
    const next = $("app").querySelector('[data-filter="' + name + '"]');
    next?.focus({ preventScroll: true });
    if (pos !== null) next?.setSelectionRange(pos, pos);
  }
}
document.addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.filter && el.type === "search") changeFilter(el);
  if (el.name === "text" && el.closest("#trial-form") && $("char-count"))
    $("char-count").textContent = el.value.length + " / 12,000";
});
document.addEventListener("change", async (e) => {
  try {
    const el = e.target;
    if (el.hasAttribute("data-pagesize")) {
      state.views["size-" + page()] = Number(el.value);
      state.pages[page()] = 1;
      render();
    } else if (el.dataset.filter && el.type !== "search") changeFilter(el);
    else if (el.hasAttribute("data-pick")) {
      el.checked
        ? state.selected.add(el.dataset.pick)
        : state.selected.delete(el.dataset.pick);
      render();
    } else if (el.hasAttribute("data-pick-all")) actions.pickAll(el.checked);
    else if (el.id === "sheet") await actions.sheet(el.files[0]);
    else if (el.id === "exp-file") await actions.expFile(el.files[0]);
    else if (el.id === "mediafile") await actions.files([...el.files]);
    else if (el.hasAttribute("data-exp-change"))
      actions.expChange(el.form, el.name);
  } catch (e) {
    error(e);
  }
});
document.addEventListener("keydown", (e) => {
  if (
    e.key === "Enter" &&
    !e.shiftKey &&
    !e.isComposing &&
    e.target.matches('form[data-submit="findScene"] textarea')
  ) {
    e.preventDefault();
    e.target.form.requestSubmit();
  }
});
window.addEventListener("hashchange", () => {
  render();
  window.scrollTo(0, 0);
});
let refreshing = false;
async function tick() {
  if (refreshing || !db() || document.hidden) return;
  const active = db().tasks.some((t) =>
      ["排队中", "运行中"].includes(t.status),
    ),
    d = $("modal"),
    heading = d.open ? d.querySelector("h2")?.textContent || "" : "";
  if (!active && heading !== "模型运行监控") return;
  refreshing = true;
  try {
    await refresh();
    if (["tasks", "mq", "dashboard", "runtime"].includes(page())) render();
    if (
      heading.startsWith("任务报告 · ") &&
      d.open &&
      d.querySelector("h2")?.textContent === heading
    )
      showTask(d.dataset.task, d.dataset.sub);
    if (
      heading === "模型运行监控" &&
      d.open &&
      d.querySelector("h2")?.textContent === heading
    )
      actions.live();
  } catch (e) {
    notice(e.message);
  } finally {
    refreshing = false;
  }
}
async function init() {
  try {
    const [, catalog] = await Promise.all([
      refresh(),
      api("standards/catalog"),
    ]);
    state.catalog = catalog;
    render();
    setInterval(tick, 2000);
  } catch (e) {
    $("app").innerHTML = box(
      "无法读取工作台",
      esc(e.message) + " " + btn("重新读取", "retry"),
    );
  }
}
actions.retry = init;
init();
