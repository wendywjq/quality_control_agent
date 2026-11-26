import {
  db,
  state,
  actions,
  $,
  esc,
  btn,
  icon,
  tag,
  badge,
  muted,
  table,
  opts,
  modal,
  box,
  empty,
  api,
  readFile,
  field,
  localDay,
  go,
} from "./ui.js";
import { reviewOptions, openTask } from "./content.js";
let attachments = [],
  lastResult = "",
  draft = {};
const tabs = (arr, v, act) =>
  `<div class="tabs">${arr.map((k) => btn(k, act, k, k === v ? "active" : "")).join("")}</div>`;
export function home() {
  const t = db().tasks,
    day = localDay(),
    today = t.filter((x) => x.date.startsWith(day)),
    pending = t.filter((x) => ["排队中", "运行中"].includes(x.status)),
    cost = db().calls.filter((c) => c.time.startsWith(day));
  const recent = state.views.recent || "待处理",
    mode = state.views.trial || "单条试审",
    knowledge = mode === "条款与知识检索";
  const list = (
    recent === "待处理"
      ? pending
      : [...t].sort((a, b) => b.date.localeCompare(a.date))
  ).slice(0, 4);
  const quick = [
    ["试用审核", "输入内容，试一次模型审核", "flask", "trialFocus"],
    ["批量审核", "导入多条内容并发起审核", "upload", "import"],
    ["规则测试", "验证规则改动", "tasks", "experimentForm"],
    ["标准查询", "查找审核标准和条款", "book", "goto", "labels"],
    ["申请权限", "补充业务入口", "user", "permission"],
  ];
  return `<section class="panel"><h1>体验用户，你好</h1><div class="grid home-stats sub"><div class="tile">${muted("今日内容")}<strong>已完成 ${today.reduce((n, t) => n + t.rows.length, 0)} 条　运行中 ${pending.reduce((n, t) => n + t.ids.length - t.rows.length, 0)} 条</strong>${muted("任务 已完成 " + today.filter((t) => t.status === "已完成").length + " / 运行中 " + pending.length)}</div><div class="tile">${muted("今日费用")}<strong>¥${cost.reduce((s, c) => s + c.fee, 0).toFixed(2)}</strong>${muted(cost.reduce((s, c) => s + c.input + c.output, 0).toLocaleString() + " tokens")}</div><div class="tile">${muted("标准条款")}<strong>一级 ${state.catalog.labels.filter((l) => l.level === "一级").length} · 二级 ${state.catalog.labels.filter((l) => l.level === "二级").length}</strong>${muted("标准目录")}　${tag(state.catalog.asOf, "green")}</div></div></section>
 <div class="grid home-mid"><section class="panel">${tabs(["待处理", "最近任务"], recent, "recentTab")}${list.map((t) => `<div class="between listitem">${btn(esc(t.name), "task", t.id, "link")}${badge(t.status)}</div>`).join("") || empty("暂无待处理事项")}</section><section class="panel"><h2 class="sub">常用功能</h2><div class="quickgrid">${quick.map(([title, desc, i, act, id]) => btn(icon(i) + `<span>${title}${muted(desc)}</span><span class="arrow">→</span>`, act, id || "", "quick")).join("")}</div></section></div>
 <hr class="line"><div class="row">${tabs(["单条试审", "条款与知识检索"], mode, "trialTab")}${muted(knowledge ? "验证条款检索与标准知识检索召回效果" : "输入内容，查看风险初筛与详细审核结果")}</div>
 <section class="panel"><form data-submit="trial" id="trial-form" class="stack"><div class="formgrid"><div class="stack" style="align-content:start">${field("CVID", `<div class="filters"><input name="cvid" class="grow" placeholder="输入 CVID，可用逗号分隔" value="${esc(draft.cvid)}">${btn(icon("search"), "lookupCvid", "", "iconbtn", 'aria-label="查找 CVID"')}</div>`)}${field("Ref ID", `<input name="ref" placeholder="输入 Ref ID" value="${esc(draft.ref)}">`)}</div><div>${field("内容", `<textarea maxlength="12000" name="text" placeholder="${knowledge ? "粘贴需要召回条款的完整内容" : "输入待审核的内容"}">${esc(draft.text)}</textarea>`)}<div class="between"><div class="row">${btn("添加图片", "filepick", "image", "flat")}${knowledge ? "" : btn("添加视频", "filepick", "video", "flat")}${btn("添加链接", "mediaLink", "", "flat")}</div><small id="char-count">${(draft.text || "").length} / 12,000</small></div><input class="hidden" id="mediafile" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple><div id="media-list">${attachmentList()}</div></div></div>
 ${knowledge ? muted("条款检索最多附加 5 张图片；本地检索依据正文和关键词。") : reviewOptions()}<div><button class="primary">${icon(knowledge ? "search" : "flask")}　${knowledge ? "开始查找" : "开始试审"}</button></div></form><div class="padtop" id="trial-result">${lastResult}</div></section>`;
}
const attachmentList = () =>
  attachments
    .map((m, i) =>
      btn(esc(m.kind + " " + (i + 1)) + " ×", "rmMedia", i, "flat"),
    )
    .join("");
function keepDraft() {
  const f = $("trial-form");
  if (f) draft = Object.fromEntries(new FormData(f));
}
actions.recentTab = (v) => {
  keepDraft();
  state.views.recent = v;
  actions.render();
};
actions.trialTab = (v) => {
  keepDraft();
  state.views.trial = v;
  lastResult = "";
  actions.render();
};
actions.trialFocus = () => {
  go("home");
  state.views.trial = "单条试审";
  actions.render();
  $("trial-form").elements.text.focus();
};
actions.lookupCvid = () => {
  const f = $("trial-form");
  const ids = f.cvid.value.split(/[\s,，]+/).filter(Boolean);
  const items = ids.map((id) => db().contents[id]);
  if (!ids.length || items.some((x) => !x))
    throw Error("请输入可在本地内容库查询到的 CVID");
  if (ids.length === 1) {
    const c = items[0];
    f.elements.text.value = c.text;
    f.ref.value = c.ref;
    attachments = [...c.media];
    $("media-list").innerHTML = attachmentList();
    $("char-count").textContent = c.text.length + " / 12,000";
  }
  $("trial-result").textContent = "已读取 " + items.length + " 条内容";
};
actions.filepick = (v) => {
  const input = $("mediafile");
  input.accept =
    v === "image"
      ? "image/png,image/jpeg,image/webp,image/gif"
      : "video/mp4,video/webm";
  input.multiple = v === "image";
  input.click();
};
actions.rmMedia = (i) => {
  attachments.splice(Number(i), 1);
  $("media-list").innerHTML = attachmentList();
};
function validateMedia(list) {
  if (list.filter((x) => x.kind === "视频").length > 1 || list.length > 12)
    throw Error("最多上传一个视频、共 12 个附件");
  if (
    state.views.trial === "条款与知识检索" &&
    (list.some((x) => x.kind === "视频") || list.length > 5)
  )
    throw Error("检索最多附加 5 张图片");
}
actions.files = async (files) => {
  const added = [];
  for (const f of files) {
    if (f.size > 14 * 1024 * 1024) throw Error("单个附件最大 14 MiB");
    added.push(await readFile(f, "file"));
  }
  validateMedia([...attachments, ...added]);
  attachments.push(...added);
  $("media-list").innerHTML = attachmentList();
};
actions.mediaLink = () =>
  modal(
    "添加媒体链接",
    `<form class="stack" data-submit="addLink">${field("类型", `<select name="kind">${opts(state.views.trial === "条款与知识检索" ? ["图片"] : ["图片", "视频"])}</select>`)}${field("媒体地址", '<input type="url" name="url" placeholder="https://" required>')}<button class="primary">添加</button></form>`,
    "narrow",
  );
actions.addLink = (_, f) => {
  const u = new URL(f.url.value);
  if (!["https:", "http:"].includes(u.protocol))
    throw Error("请输入 HTTP 或 HTTPS 链接");
  const m = { kind: f.kind.value, url: u.href };
  validateMedia([...attachments, m]);
  attachments.push(m);
  actions.close();
  $("media-list").innerHTML = attachmentList();
};
actions.trial = async (_, form) => {
  const p = Object.fromEntries(new FormData(form)),
    ids = p.cvid
      .trim()
      .split(/[\s,，]+/)
      .filter(Boolean);
  const loaded = ids.map((id) => db().contents[id]);
  if (loaded.some((x) => !x)) throw Error("CVID 在本地内容库中不存在");
  const text = p.text.trim() || loaded[0]?.text || "";
  if (state.views.trial === "条款与知识检索") {
    if (!text) throw Error("本地检索需要正文或带有正文的 CVID");
    const r = await api("standard-knowledge", { q: text, ref: p.ref });
    lastResult = `<div class="two">${box("条款检索 · 原文 / 证据", r.matches.map((c) => `<div class="listitem">${btn(esc(c.clauseId + " · " + c.name), "standard", c.labelId, "link")}<div class="standard-text">${esc(c.body)}</div></div>`).join("") || empty())}${box("标准知识检索", r.matches.map((c) => `<details class="listitem"><summary>${esc(c.name)}</summary><div class="standard-text">${esc(c.summary)}</div></details>`).join("") || empty())}</div>`;
    $("trial-result").innerHTML = lastResult;
    return;
  }
  if (!text && !attachments.length && !ids.length)
    throw Error("请输入审核内容、CVID 或附件");
  const options = {
    name: "单条试审",
    domain: p.domain,
    mode: p.mode,
    fine: form.fine.checked,
    source: "单条试审",
  };
  let task;
  if (
    ids.length &&
    (!p.text.trim() ||
      (ids.length === 1 &&
        text === loaded[0].text &&
        p.ref === loaded[0].ref &&
        JSON.stringify(attachments) === JSON.stringify(loaded[0].media)))
  )
    task = (await api("tasks", { ...options, ids })).id;
  else {
    if (ids.length > 1) throw Error("多个 CVID 请使用其原始内容批量试审");
    task = (
      await api("import", {
        ...options,
        run: true,
        rows: [{ text, ref: p.ref, media: attachments }],
      })
    ).task;
  }
  keepDraft();
  await openTask(task);
};
