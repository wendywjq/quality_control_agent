import {
  db,
  state,
  actions,
  $,
  esc,
  btn,
  tag,
  badge,
  metrics,
  meta,
  muted,
  table,
  filters,
  search,
  select,
  opts,
  slices,
  ordered,
  sortHead,
  modal,
  box,
  selectBtn,
  contains,
  csvFile,
  empty,
  api,
  field,
  bars,
  refresh,
  go,
  readFile,
} from "./ui.js";
export function experiments() {
  const f = filters("experiments"),
    rows = db().experiments.filter(
      (t) =>
        contains(t.name + " " + t.id, f.q) && (!f.mode || t.mode === f.mode),
    );
  const p = slices(ordered(rows, "experiments", "date"), "experiments", 50);
  return (
    '<section class="panel"><div class="between"><h2>规则测试</h2>' +
    btn("新建规则测试", "experimentForm", "", "primary") +
    '</div><div class="filters spaced">' +
    search("q", "任务名称 / 编号", f.q, "grow") +
    select("mode", modes, f.mode, "全部测试模式") +
    btn("重置", "reset", "", "flat") +
    "</div>" +
    table(
      [
        "任务编号",
        "任务名称",
        "测试模式",
        "样本数",
        "状态",
        sortHead("创建时间", "date"),
        "操作",
      ],
      p.items.map((t) => [
        esc(t.id),
        btn(esc(t.name), "experiment", t.id, "link"),
        esc(t.mode),
        t.rows.length,
        badge(t.status),
        esc(t.date),
        selectBtn("查看报告 " + t.id, "experiment", t.id),
      ]),
    ) +
    p.pager +
    "</section>"
  );
}
export { reviewTasks as tasks } from "./task-list.js";
actions.quickTrial = () => {
  go("home");
  actions.trialFocus();
};
actions.taskEntry = () => {
  go("contents");
  actions.render();
  actions.newTask();
};
const pct = (n, d) => (d ? ((100 * n) / d).toFixed(1) + "%" : "—");
export function showTask(id, sub = "审核结果") {
  const t = db().tasks.find((x) => x.id === id);
  if (!t) return;
  const counts = (v) => t.rows.filter((r) => r.result.verdict === v).length;
  const marked = t.rows.filter((r) => r.human),
    consistent = marked.filter((r) => r.human === r.result.verdict);
  const calls = db().calls.filter((c) => c.task === id);
  const detailed = t.rows.filter((r) => r.steps.length > 1);
  const sums = metrics([
    ["内容数", t.ids.length, "已完成 " + t.rows.length],
    ["违规", counts("违规"), "待复核 " + counts("待复核")],
    [
      "人机一致率",
      pct(consistent.length, marked.length),
      "有人工结论 " + marked.length,
    ],
    [
      "调用费用",
      "¥" + calls.reduce((n, c) => n + c.fee, 0).toFixed(3),
      calls.length + " 次调用",
    ],
  ]);
  const nav = `<div class="tabs">${["审核结果", "审核过程", "任务内容", "性能分析"].map((v) => btn(v, "taskTab", id + "|" + v, v === sub ? "active" : "")).join("")}</div>`;
  const list = table(
    ["CVID", "Ref ID", "内容", "模型结论", "人工结论", "置信度", "操作"],
    t.rows.map((r) => [
      esc(r.cvid),
      esc(r.ref || "通用"),
      esc(r.text),
      badge(r.result.verdict),
      badge(r.human),
      r.result.confidence,
      selectBtn("查看内容详情", "taskContent", r.cvid + "|" + id),
    ]),
  );
  let body;
  if (sub === "审核过程")
    body =
      box(
        "审核阶段",
        bars([
          ["风险初筛", t.rows.length],
          ["详细审核 / 复核", detailed.length],
          ["初筛直接通过", t.rows.length - detailed.length],
        ]),
      ) +
      table(
        ["阶段", "调用数", "输入 Token", "输出 Token"],
        [...new Set(calls.map((c) => c.stage))].map((s) => {
          const a = calls.filter((c) => c.stage === s);
          return [
            esc(s),
            a.length,
            a.reduce((n, c) => n + c.input, 0),
            a.reduce((n, c) => n + c.output, 0),
          ];
        }),
      );
  else if (sub === "任务内容") body = list;
  else if (sub === "性能分析")
    body =
      meta([
        ["模型调用", String(calls.length)],
        [
          "用量（Token）",
          String(calls.reduce((s, c) => s + c.input + c.output, 0)),
        ],
        ["缓存 Token", String(calls.reduce((s, c) => s + c.cache, 0))],
        [
          "调用耗时",
          calls.reduce((s, c) => s + c.duration, 0).toFixed(2) + " 秒",
        ],
      ]) +
      box(
        "置信度覆盖",
        bars(
          [0.5, 0.8, 0.95, 0.98].map((n) => [
            "≥ " + n,
            t.rows.filter((r) => r.result.confidence >= n).length,
          ]),
        ),
      );
  else
    body = `<div class="two">${box("审核结论", bars(["通过", "违规", "待复核"].map((v) => [v, counts(v)])))}${box(
      "人机比对",
      marked.length
        ? bars([
            ["一致", consistent.length],
            ["不一致", marked.length - consistent.length],
          ])
        : empty("暂无人工结论"),
    )}</div><h3 class="sub">内容明细</h3>${list}`;
  modal(
    "任务报告 · " + t.name,
    `<div class="between sub"><div>${tag(t.id)} ${badge(t.status)}　${muted(t.date)}</div>${(t.status === "失败" ? btn("重试失败任务", "retryTask", id) : "") + btn("导出报告", "exportTask", id)}</div>${sums}${nav}${body}`,
    "wide",
  );
  $("modal").dataset.task = id;
  $("modal").dataset.sub = sub;
}
actions.task = (id) => showTask(id);
actions.taskTab = (k) => showTask(...k.split("|"));
actions.exportTask = (id) => {
  const t = db().tasks.find((t) => t.id === id);
  csvFile(t.name, [
    ["CVID", "Ref ID", "内容", "模型结论", "人工结论", "置信度", "依据"],
    ...t.rows.map((r) => [
      r.cvid,
      r.ref,
      r.text,
      r.result.verdict,
      r.human,
      r.result.confidence,
      r.result.reason,
    ]),
  ]);
};
const modes = ["修改风险规则", "增删风险规则", "单规则试跑"];
let experimentDraft = {};
actions.experimentForm = () => {
  experimentDraft = { mode: modes[0], choice: "自动抽样", sample: 20 };
  experimentForm();
};
function experimentForm() {
  const d = experimentDraft,
    labels = db().labels.filter((l) => l.clauses.length),
    l =
      labels.find((l) => l.id === d.label) ||
      (d.mode === modes[2] ? null : labels[0]);
  const orig = l?.clauses[0],
    del = d.mode === modes[1] && d.change === "删除";
  modal(
    "新建规则测试",
    `<form class="stack" data-submit="runExperiment" id="exp-form">${field("任务名称", `<input name="name" value="${esc(d.name)}" placeholder="输入测试名称">`)}
 <div class="two">${field("测试模式", `<select name="mode" data-exp-change>${opts(modes, d.mode)}</select>`)}${d.mode === modes[1] ? field("变更类型", `<select name="change" data-exp-change>${opts(["新增", "删除"], d.change)}</select>`) : ""}</div>
 ${field(
   "目标标签 / 条款",
   `<select name="label" data-exp-change>${opts(
     labels.map((l) => [l.name + " · " + l.clauses[0].id, l.id]),
     l?.id,
     d.mode === modes[2] ? "无目标标签" : "",
   )}</select>`,
 )}
 ${orig ? box("当前标准", esc(orig.body)) : ""}${del ? "" : field("测试规则全文", `<textarea name="body" required placeholder="输入此次测试使用的完整规则">${esc(d.body ?? orig?.body ?? "")}</textarea>`) + field("匹配关键词", `<input name="words" value="${esc(d.words ?? orig?.words.join(",") ?? "")}" placeholder="多个关键词以逗号分隔">`) + field("豁免条件", `<input name="exemptions" value="${esc(d.exemptions)}" placeholder="留空继承原条款">`)}
 <div class="two">${field("样本来源", `<select name="choice" data-exp-change>${opts(["自动抽样", "手动 CVID", "导入 CSV"], d.choice)}</select>`)}${field("样本上限", `<input type="number" min="1" max="500" required name="sample" value="${esc(d.sample || 20)}">`)}</div>
 ${d.choice === "导入 CSV" ? '<input type="file" accept=".csv" id="exp-file">' : ""}${d.choice !== "自动抽样" ? field("样本 CVID", `<textarea name="ids" required placeholder="每行一个 CVID">${esc(d.ids)}</textarea>`) : muted("优先抽取目标标签人工违规样本，然后补充内容库中的近期样本。")}
 <p class="note">测试在独立规则副本上运行。结果保存在规则测试报告中。</p><div class="modalfoot"><button class="primary">开始测试</button></div></form>`,
  );
}
actions.expChange = (form, key) => {
  experimentDraft = {
    ...experimentDraft,
    ...Object.fromEntries(new FormData(form)),
  };
  if (key === "label") {
    delete experimentDraft.body;
    delete experimentDraft.words;
    delete experimentDraft.exemptions;
  }
  experimentForm();
};
actions.expFile = async (f) => {
  if (!f) return;
  const r = await readFile(f, "sheet");
  $("exp-form").elements.ids.value = r.rows
    .map((x) => x.id)
    .filter(Boolean)
    .join("\n");
};
actions.runExperiment = async (_, form) => {
  const p = Object.fromEntries(new FormData(form));
  let ids;
  if (p.choice === "自动抽样") {
    const all = Object.values(db().contents).sort((a, b) =>
      b.date.localeCompare(a.date),
    );
    const target = all.filter(
      (c) =>
        c.human === "违规" &&
        c.result?.clauses.some((x) => x.labelId === p.label),
    );
    ids = [...new Set([...target, ...all].map((c) => c.id))];
  } else ids = p.ids.split(/[\s,，]+/).filter(Boolean);
  const r = await api("experiments", {
    ...p,
    ids: ids.slice(0, Number(p.sample)),
  });
  await refresh();
  go("experiments");
  actions.render();
  actions.experiment(r.id);
};
actions.experiment = (id) => {
  const e = db().experiments.find((x) => x.id === id);
  const changed = e.rows.filter((r) => r.before.verdict !== r.after.verdict);
  modal(
    "规则测试报告 · " + e.name,
    meta([
      ["模式", e.mode],
      ["任务编号", e.id],
      ["创建时间", e.date],
      ["状态", e.status],
    ]) +
      metrics([
        ["样本数", e.rows.length, ""],
        ["结论变化", changed.length, "与对照组比较"],
        [
          "试验组违规",
          e.rows.filter((r) => r.after.verdict === "违规").length,
          "",
        ],
        [
          "待复核",
          e.rows.filter((r) => r.after.verdict === "待复核").length,
          "",
        ],
      ]) +
      box(
        "本次规则快照",
        esc(e.draft.body) + " " + e.draft.words.map((w) => tag(w)).join(" "),
      ) +
      table(
        ["CVID", "内容", "对照组", "试验组", "判断依据"],
        e.rows.map((r) => [
          esc(r.cvid),
          esc(r.text),
          badge(r.before.verdict),
          badge(r.after.verdict),
          esc(r.after.reason),
        ]),
      ),
    "wide",
  );
};

actions.retryTask = async (id) => {
  await api("retry", { id });
  await refresh();
  showTask(id);
};
