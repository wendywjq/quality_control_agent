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
  fmt,
  table,
  filters,
  search,
  select,
  slices,
  sortHead,
  ordered,
  localDay,
  modal,
  box,
  api,
  selectBtn,
  contains,
} from "./ui.js";
const stages = [
  "预备阶段",
  "风险初筛",
  "详细审核",
  "结果复核",
  "巡检处理",
  "知识处理",
  "Agent 会话",
];
export function calls() {
  const f = filters("calls", {
    start: localDay(),
    end: localDay(),
    source: "模型调用",
  });
  const rows = db()
    .calls.map((c) => ({
      ...c,
      total: c.input + c.output,
      verdict: c.result.verdict,
    }))
    .filter(
      (c) =>
        (!f.start || c.time.slice(0, 10) >= f.start) &&
        (!f.end || c.time.slice(0, 10) <= f.end) &&
        contains(c.id, f.id) &&
        contains(c.task, f.task) &&
        contains(c.cvid, f.cvid) &&
        contains([c.text, c.result.reason, c.task].join(" "), f.q) &&
        (!f.status || c.status === f.status) &&
        (!f.source || c.source === f.source) &&
        (!f.stage || c.stage === f.stage) &&
        (!f.model || c.model === f.model) &&
        (!f.cache || (f.cache === "有缓存") === c.cache > 0) &&
        (!f.failure || c.error === f.failure),
    );
  const total = (k) => rows.reduce((s, r) => s + r[k], 0),
    fails = rows.filter((c) => c.status === "失败").length;
  const reuse = (arr) =>
    (
      (100 * arr.reduce((s, c) => s + c.cache, 0)) /
      Math.max(
        1,
        arr.reduce((s, c) => s + c.input, 0),
      )
    ).toFixed(1) + "%";
  const p = slices(ordered(rows, "calls", "time"), "calls", 50);
  return (
    metrics([
      ["调用次数", fmt(rows.length), "匹配当前筛选"],
      [
        "失败比例",
        ((100 * fails) / Math.max(1, rows.length)).toFixed(1) + "%",
        "失败 " + fails,
      ],
      [
        "用量（Token）",
        fmt(total("total")),
        "缓存 " + fmt(total("cache")) + " tokens",
      ],
      ["费用", "¥" + total("fee").toFixed(2), "匹配当前筛选"],
      [
        "复用比例",
        reuse(rows),
        "风险初筛 " +
          reuse(rows.filter((c) => c.stage === "风险初筛")) +
          "　详细审核 " +
          reuse(rows.filter((c) => c.stage === "详细审核")),
      ],
    ]) +
    `<section class="panel"><div class="filters">${search("cvid", "CVID", f.cvid, "short")}${search("id", "调用编号", f.id, "short")}${search("q", "搜索作业 / 输入输出 / 失败原因", f.q, "grow")}${select("source", ["模型调用", "内容失败"], f.source, "全部事件")}${search("task", "任务 ID", f.task, "short")}${btn(esc(f.start || "不限") + " 至 " + esc(f.end || "不限"), "dates")}</div>
 <div class="filters sub">${select("stage", stages, f.stage, "全部阶段")}${select("cache", ["有缓存", "无缓存"], f.cache, "是否缓存")}${select("status", ["成功", "失败"], f.status, "全部状态")}${select("failure", ["调用超时", "处理异常"], f.failure, "失败原因")}${select("model", [...new Set(db().calls.map((c) => c.model))], f.model, "全部模型")}</div>
 <div class="between chips"><div class="row tight">${Object.entries(f)
   .filter(([k, v]) => v && !["start", "end"].includes(k))
   .map(([k, v]) => tag(v))
   .join(
     "",
   )}${tag("时间范围 " + (f.start || "不限") + " 至 " + (f.end || "不限"))}${btn("重置", "reset", "", "flat")}</div>${muted("匹配全集 " + rows.length + " 条")}</div>${table(
   [
     sortHead("时间", "time"),
     sortHead("编号来源", "id"),
     sortHead("模型 / 阶段", "model"),
     "内容预览",
     sortHead("用量（Token）", "total"),
     sortHead("费用耗时", "fee"),
     sortHead("状态", "status"),
     sortHead("结果", "verdict"),
     "操作",
   ],
   p.items.map((c) => [
     `<span class="mono nowrap">${esc(c.time.slice(0, 10))}<br>${esc(c.time.slice(11))}</span>`,
     `<b class="mono">${esc(c.id)}</b>${muted(c.task)}`,
     `<span class="mono">${esc(c.model)}</span>${muted(c.stage)}`,
     `<div style="min-width:220px"><div class="io"><i>入</i>${esc(c.text.slice(0, 90) || "媒体附件")}</div><div class="io"><i>出</i>${badge(c.verdict)}　${esc(c.result.reason)}</div></div>`,
     `<div class="amount"><b>${fmt(c.total)}</b>${muted([c.input, c.cache, c.output].map(fmt).join(" / "))}</div>`,
     `<div class="amount"><b>${c.fee.toFixed(3)}</b>${muted(c.duration.toFixed(2) + " 秒")}</div>`,
     badge(c.status),
     badge(c.verdict),
     selectBtn("查看调用 " + c.id + " 详情", "call", c.id),
   ]),
 )}${p.pager}</section>`
  );
}
actions.dates = () => {
  const f = filters("calls");
  modal(
    "模型调用日期范围",
    `<form data-submit="dateRange" class="stack"><div class="two"><label class="field">开始日期<input type="date" name="start" value="${esc(f.start)}"></label><label class="field">结束日期<input type="date" name="end" value="${esc(f.end)}"></label></div><div class="between">${btn("查看 2026-11-11 示例", "sampleDate")}<button class="primary">应用</button></div></form>`,
    "narrow",
  );
};
actions.sampleDate = () => {
  for (const el of $("modal").querySelectorAll("input[type=date]"))
    el.value = "2026-11-11";
};
actions.dateRange = (_, form) => {
  const f = Object.fromEntries(new FormData(form));
  if (f.start && f.end && f.start > f.end)
    throw Error("结束日期须晚于或等于开始日期");
  Object.assign(filters("calls"), f);
  state.pages.calls = 1;
  actions.close();
  actions.render();
};
actions.call = async (id) => {
  const c = await api("call/" + encodeURIComponent(id)),
    r = c.result;
  const xml = `<review><verdict>${esc(r.verdict)}</verdict><confidence>${r.confidence}</confidence><reason>${esc(r.reason)}</reason></review>`;
  modal(
    "模型调用详情",
    meta([
      ["调用时间", c.time],
      ["模型 / Trace ID", c.model + " · " + c.trace],
      ["CVID", c.cvid],
      ["Token", fmt(c.input + c.output)],
      ["费用", "¥" + c.fee.toFixed(3)],
      ["状态 / 耗时", c.status + " · " + c.duration + " 秒"],
      ["阶段", c.stage],
    ]) +
      `<div class="two"><div class="stack">${box("模型指令", esc(c.instruction))}${box("审核标准", c.standards.map((s) => `<details class="listitem"><summary>${esc(s.id + " · " + s.label)}</summary>${esc(s.body)}<p>豁免词：${esc(s.exemptions.join("、"))}</p></details>`).join("") || "无候选条款")}${box("输入内容", tag("Ref ID " + (c.ref || "通用")) + `<p class="sub">${esc(c.text || "媒体附件")}</p>`)}</div><div class="stack" style="align-content:start">${box("结构化输出", badge(r.verdict) + `<p class="sub">置信度　<b>${r.confidence}</b>　风险分　<b>${r.risk}</b></p><p>${esc(r.reason)}</p>` + r.clauses.map((x) => tag(x.id + " · " + x.label)).join(" "))}<details class="box"><summary>原始 ${c.raw ? "JSON" : "XML"}</summary><pre>${esc(c.raw || xml)}</pre></details></div></div><details class="box padtop"><summary>完整记录 · 展开</summary><pre>${esc(JSON.stringify(c, null, 2))}</pre></details>`,
    "wide",
  );
};
