import {
  db,
  state,
  actions,
  esc,
  btn,
  tag,
  metrics,
  muted,
  table,
  filters,
  select,
  segment,
  box,
  empty,
  localDay,
  refresh,
  modal,
} from "./ui.js";

const colors = ["#438474", "#d89d54", "#678bad", "#b6757e"];
const hour = 3600000;
const dayAt = (offset) => localDay(new Date(Date.now() + offset * 24 * hour));
const presets = {
  今天: [0, 0],
  昨天: [-1, -1],
  "近 7 天": [-6, 0],
  "近 30 天": [-29, 0],
};
const period = () => filters("dashboard", { start: dayAt(-6), end: dayAt(0) });
const serviceTitle = "服务监控";
const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0);
const num = (x) => Number(x.toFixed(3)).toLocaleString();
const humanRate = { 文字: 0.09, 图片: 0.15, 视频: 0.6 };
function splitDays(f, calls) {
  const start =
      f.start || calls.map((x) => x.time.slice(0, 10)).sort()[0] || dayAt(0),
    end = f.end || dayAt(0);
  if (start > end) return [];
  const day = new Date(start + "T12:00:00"),
    last = new Date(end + "T12:00:00");
  if (last - day > 365 * 24 * hour)
    return [...new Set(calls.map((c) => c.time.slice(0, 10)))].sort();
  const result = [];
  for (; day <= last && result.length < 366; day.setDate(day.getDate() + 1))
    result.push(localDay(day));
  return result;
}
function chart(title, days, series) {
  if (!days.length) return box(title, empty());
  const hidden = state.views.hiddenSeries || {},
    enabled = series.filter((s) => !hidden[title + "|" + s.name]);
  const max = Math.max(0.001, ...enabled.flatMap((s) => s.values)),
    W = 600,
    H = 145;
  const x = (i) => 40 + ((W - 65) * i) / Math.max(1, days.length - 1),
    y = (v) => H - 18 - ((H - 42) * v) / max;
  const grid = [0, 0.5, 1]
    .map(
      (r) =>
        `<line x1="40" y1="${y(max * r)}" x2="580" y2="${y(max * r)}" stroke="#e5e9e5"/><text x="4" y="${y(max * r) + 3}">${num(max * r)}</text>`,
    )
    .join("");
  const lines = series
    .map((s, j) =>
      hidden[title + "|" + s.name]
        ? ""
        : `<polyline fill="none" stroke="${colors[j]}" stroke-width="2.3" points="${s.values.map((v, i) => x(i) + "," + y(v)).join(" ")}"/>${s.values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3.4" fill="${colors[j]}"><title>${esc(days[i] + " · " + s.name + " " + num(v))}</title></circle>`).join("")}`,
    )
    .join("");
  return box(
    title,
    `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">${grid}${lines}</svg><div class="between">${muted(days[0])}${muted(days.at(-1))}</div><div class="row spaced">${series.map((s, j) => btn(`<b style="color:${colors[j]}">●</b> ${esc(s.name)}`, "legend", title + "|" + s.name, hidden[title + "|" + s.name] ? "legend off" : "legend")).join("")}</div>`,
  );
}
actions.legend = (id) => {
  state.views.hiddenSeries ??= {};
  state.views.hiddenSeries[id] = !state.views.hiddenSeries[id];
  actions.render();
};
actions.costMode = (v) => {
  state.views.costMode = v;
  actions.render();
};
actions.costPreset = (v) => {
  const [a, b] = presets[v];
  Object.assign(period(), { start: dayAt(a), end: dayAt(b) });
  actions.render();
};
actions.costUnit = (v) => {
  state.views.costUnit = v;
  actions.render();
};
actions.costRefresh = async () => {
  await refresh();
  actions.render();
};
export function costs() {
  const mode = state.views.costMode || "成本统计",
    f = period(),
    toggle = segment("costMode", ["成本统计", serviceTitle], mode);
  if (mode === serviceTitle) {
    const pending = db().tasks.filter((t) =>
      ["运行中", "排队中"].includes(t.status),
    );
    return (
      toggle +
      `<section class="panel padtop"><div class="between sub"><h2>服务监控</h2>${btn("刷新", "costRefresh")}</div>${metrics(
        [
          ["工作台 API", "在线", "本地服务"],
          ["任务队列", pending.length, "排队及运行中"],
          ["持久化任务", db().tasks.length, "SQLite"],
          [
            "失败任务",
            db().tasks.filter((t) => t.status === "失败").length,
            "",
          ],
        ],
      )}${btn("查看模型运行监控", "live")}</section>`
    );
  }
  const byTask = new Map(db().tasks.map((t) => [t.id, t])),
    calls = db().calls.filter(
      (c) =>
        (!f.source || byTask.get(c.task)?.source === f.source) &&
        (!f.start || c.time.slice(0, 10) >= f.start) &&
        (!f.end || c.time.slice(0, 10) <= f.end),
    );
  const days = splitDays(f, calls),
    unit = state.views.costUnit || "千条成本";
  function stats(rows) {
    const items = [
      ...new Map(
        rows.map((c) => [c.task + "|" + c.cvid, db().contents[c.cvid]]),
      ).values(),
    ].filter(Boolean);
    const failed = new Set(
      rows.filter((c) => c.status === "失败").map((c) => c.task + "|" + c.cvid),
    ).size;
    const cost = sum(rows, "fee"),
      count = items.length,
      types = { 文字: 0, 图片: 0, 视频: 0 };
    for (const c of items) {
      const type = c.media.some((m) => m.kind === "视频")
        ? "视频"
        : c.media.length
          ? "图片"
          : "文字";
      types[type]++;
    }
    const human = Object.entries(types).reduce(
      (s, [k, v]) => s + humanRate[k] * v,
      0,
    );
    return {
      count,
      failed,
      cost,
      per: count > failed ? (cost * 1000) / (count - failed) : 0,
      ratio: human ? (100 * cost) / human : 0,
      cache: sum(rows, "input")
        ? (100 * sum(rows, "cache")) / sum(rows, "input")
        : 0,
    };
  }
  const daily = days.map((d) => calls.filter((c) => c.time.startsWith(d))),
    points = daily.map(stats),
    total = stats(calls);
  const by = (name, k) => ({ name, values: points.map((p) => p[k]) });
  const byType = Object.keys(humanRate).map((type) => ({
    name: type,
    values: daily.map((group) => {
      const matching = group.filter((c) => {
        const m = db().contents[c.cvid]?.media || [];
        return (
          type ===
          (m.some((x) => x.kind === "视频")
            ? "视频"
            : m.length
              ? "图片"
              : "文字")
        );
      });
      return stats(matching)[unit === "千条成本" ? "per" : "cost"];
    }),
  }));
  const batchPercent = daily.map((rows) => {
    const tasks = [...new Set(rows.map((c) => c.task))]
      .map((id) => byTask.get(id))
      .filter(Boolean);
    return tasks.length
      ? (100 * tasks.filter((t) => t.ids.length > 1).length) / tasks.length
      : 0;
  });
  return (
    toggle +
    `<section class="panel padtop"><div class="between"><h2>成本统计</h2>${btn("刷新", "costRefresh")}</div><div class="filters spaced">${select("source", [...new Set(db().tasks.map((t) => t.source))], f.source, "全部来源")}${Object.keys(
      presets,
    )
      .map((v) => btn(v, "costPreset", v))
      .join(
        "",
      )}<label>日期 <input type="date" data-filter="start" value="${esc(f.start)}"></label>至<input type="date" aria-label="结束日期" data-filter="end" value="${esc(f.end)}"></div>${metrics(
      [
        ["总成本", "¥" + num(total.cost), "当前来源"],
        [
          "送审量 / 处理量",
          total.count + " / " + (total.count - total.failed),
          "按任务内内容去重",
        ],
        ["千条成本", "¥" + num(total.per), "成功处理量"],
        ["人机成本比", num(total.ratio) + "%", "本地示例人工费率"],
      ],
    )}</section><div class="two">${chart("每日处理量和失败量", days, [by("处理量", "count"), by("失败量", "failed")])}${chart("人机成本比", days, [by("成本比（%）", "ratio")])}<div>${segment("costUnit", ["千条成本", "总费用"], unit)}${chart("各内容类型成本", days, byType)}</div>${chart("每日总成本与千条成本", days, [by("总费用", "cost"), by("千条成本", "per")])}${chart(
      "阶段缓存率",
      days,
      ["风险初筛", "详细审核"].map((stage) => ({
        name: stage,
        values: daily.map(
          (g) => stats(g.filter((c) => c.stage === stage)).cache,
        ),
      })),
    )}${chart("任务合批率", days, [{ name: "多条任务占比（%）", values: batchPercent }])}</div>`
  );
}
