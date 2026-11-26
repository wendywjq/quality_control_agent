import {
  db,
  state,
  actions,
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
  slices,
  ordered,
  sortHead,
  modal,
  box,
  selectBtn,
  contains,
  empty,
  bars,
  localDay,
  icon,
} from "./ui.js";
const sources = [
  "机审质检",
  "日常质检",
  "评测",
  "举报申诉",
  "个人 Agent",
  "盲检",
  "审核申诉",
  "质检申诉",
  "申诉研判",
  "单条试审",
  "手工导入",
];
const sum = (arr, key) => arr.reduce((s, c) => s + c[key], 0);
import { rangeButton } from "./date-range.js";
function inRange(t, f) {
  return (
    (!f.start || t.slice(0, 10) >= f.start) &&
    (!f.end || t.slice(0, 10) <= f.end)
  );
}
export { costs as dashboard } from "./costs.js";
export function mq() {
  const f = filters("mq", { start: localDay(), end: localDay() }),
    rows = db()
      .messages.map((m) => ({
        ...m,
        t: db().tasks.find((t) => t.id === m.task),
      }))
      .filter(
        (m) =>
          m.t &&
          inRange(m.date, f) &&
          contains(m.id + " " + m.task, f.q) &&
          (!f.source || m.source === f.source) &&
          (!f.status || m.t.status === f.status),
      );
  const p = slices(ordered(rows, "mq", "date"), "mq");
  return (
    metrics([
      ["消息总数", rows.reduce((s, r) => s + r.t.ids.length, 0), "当前筛选"],
      ["批次数", rows.length, ""],
      [
        "进行中",
        rows.filter((r) => ["运行中", "排队中"].includes(r.t.status)).length,
        "批次",
      ],
      ["结果就绪", rows.reduce((s, r) => s + r.t.rows.length, 0), "条"],
      ["失败", rows.filter((r) => r.t.status === "失败").length, "批次"],
    ]) +
    `<div class="panel"><div class="filters sub">${search("q", "批次 / 任务编号", f.q, "grow")}${select("source", sources, f.source, "全部来源")}${select("status", ["运行中", "排队中", "已完成", "失败"], f.status, "全部状态")}${rangeButton("mq", f)}${btn("刷新状态", "refreshPage")}${btn("重置", "reset", "", "flat")}</div>${table(
      [
        "消息批次",
        "来源",
        "审核任务",
        "内容数",
        "结果就绪",
        "状态",
        sortHead("接收时间", "date"),
        "操作",
      ],
      p.items.map((m) => [
        esc(m.id),
        esc(m.source),
        esc(m.task),
        m.t.ids.length,
        m.t.rows.length,
        badge(m.t.status),
        esc(m.date),
        selectBtn("消息详情", "message", m.id),
      ]),
    )}${p.pager}</div>`
  );
}
actions.message = (id) => {
  const m = db().messages.find((r) => r.id === id),
    t = db().tasks.find((t) => t.id === m.task);
  modal(
    "消息批次详情",
    meta([
      ["批次", m.id],
      ["来源", m.source],
      ["接收时间", m.date],
      ["状态", t.status],
    ]) +
      box(
        "处理流程",
        [
          "消息接收",
          "进入审核",
          t.rows.length ? "审核已产出" : "等待审核",
          t.rows.length ? "结果可获取" : "等待结果",
        ]
          .map((x) => tag(x))
          .join("　→　"),
      ) +
      table(
        ["CVID", "内容", "结论"],
        t.ids.map((id) => [
          esc(id),
          esc(db().contents[id].text),
          badge(
            t.rows.find((r) => r.cvid === id)?.result.verdict || "等待结果",
          ),
        ]),
      ) +
      btn("查看任务报告", "task", t.id, "primary"),
  );
};
function runtime() {
  const f = filters("runtime", { hours: "24" }),
    records = db().baseline,
    latest = records.at(-1);
  const cutoff = Date.now() - Number(f.hours || 24) * 3600000,
    calls = db().calls.filter(
      (c) => new Date(c.time.replace(" ", "T")).getTime() >= cutoff,
    );
  const groups = new Map();
  for (const c of calls) {
    const key = c.model + "|" + c.time.slice(0, 16);
    groups.set(key, (groups.get(key) || 0) + 1);
  }
  const peak = [...new Set(calls.map((c) => c.model))].map((model) => {
    const list = [...groups.entries()]
      .filter(([k]) => k.startsWith(model + "|"))
      .sort((a, b) => b[1] - a[1]);
    return [
      esc(model),
      list[0][1],
      esc(list[0][0].split("|")[1]),
      btn("查看明细", "rpm", list[0][0], "link"),
    ];
  });
  return `<section class="panel"><h2>每日评测</h2><p class="sub muted">30 天示例趋势 · 人工结论与模型结论比对</p>${metrics(
    [
      ["最新日期", latest.day, ""],
      ["标注样本", latest.total, "条"],
      ["结论一致率", ratio(latest.correct, latest.total), ""],
      ["违规召回率", ratio(latest.caught, latest.bad), ""],
    ],
  )}<h3>每日稳定性趋势</h3><div class="chart">${records.map((r) => `<button title="${r.day} · ${ratio(r.correct, r.total)}" aria-label="基线 ${r.day}" data-action="baseline" data-id="${r.day}" style="height:${(100 * r.correct) / Math.max(r.total, 1)}%"></button>`).join("")}</div><div class="between">${muted(records[0].day)}${muted(latest.day)}</div><h3 class="sub">最近基线记录</h3>${table(
    ["日期", "标注样本", "结论一致率", "违规召回率", "操作"],
    records
      .slice(-7)
      .reverse()
      .map((r) => [
        esc(r.day),
        r.total,
        ratio(r.correct, r.total),
        ratio(r.caught, r.bad),
        btn("查看详情", "baseline", r.day, "link"),
      ]),
  )}</section>
 <section class="panel"><div class="between sub"><h2>模型 RPM 峰值</h2>${select(
   "hours",
   [
     ["近 6 小时", "6"],
     ["近 24 小时", "24"],
   ],
   f.hours,
 )}</div>${table(["模型", "分钟峰值", "发生时间", "操作"], peak)}</section>`;
}
function ratio(n, d) {
  return d ? ((n * 100) / d).toFixed(1) + "%" : "—";
}
export { runtime };
actions.baseline = (id) => {
  const r = db().baseline.find((x) => x.day === id);
  modal(
    "基线详情 · " + id,
    meta([
      ["总样本", String(r.total)],
      ["一致", String(r.correct)],
      ["人工违规", String(r.bad)],
      ["正确召回", String(r.caught)],
    ]) +
      table(
        ["样本", "人工结论", "模型结论"],
        (r.cases || []).map((c) => [
          esc(c.text),
          badge(c.human),
          badge(c.verdict),
        ]),
      ),
  );
};
actions.rpm = (key) => {
  const [model, time] = key.split("|");
  const rows = db().calls.filter(
    (c) => c.model === model && c.time.startsWith(time),
  );
  modal(
    "每分钟调用明细",
    table(
      ["时间", "调用编号", "阶段", "状态"],
      rows.map((c) => [
        esc(c.time),
        btn(esc(c.id), "call", c.id, "link"),
        esc(c.stage),
        badge(c.status),
      ]),
    ),
  );
};
actions.live = () => {
  const tasks = db().tasks.filter((t) =>
      ["运行中", "排队中"].includes(t.status),
    ),
    since = Date.now() - 60000,
    rows = db().calls.filter(
      (c) => new Date(c.time.replace(" ", "T")).getTime() >= since,
    );
  modal(
    "模型运行监控",
    metrics([
      ["活动任务", tasks.length, ""],
      ["近一分钟调用", rows.length, ""],
      ["失败", rows.filter((c) => c.status === "失败").length, ""],
    ]) +
      table(
        ["任务", "进度", "状态"],
        tasks.map((t) => [
          btn(esc(t.name), "task", t.id, "link"),
          t.rows.length + " / " + t.ids.length,
          badge(t.status),
        ]),
      ) +
      box(
        "模型 RPM",
        bars(
          [...new Set(rows.map((c) => c.model))].map((m) => [
            m,
            rows.filter((c) => c.model === m).length,
          ]),
        ) || empty("最近一分钟无调用"),
      ) +
      btn("刷新", "refreshLive"),
    "narrow",
  );
};
