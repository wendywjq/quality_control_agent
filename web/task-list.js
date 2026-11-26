import {
  db,
  esc,
  btn,
  badge,
  muted,
  table,
  filters,
  search,
  select,
  slices,
  ordered,
  sortHead,
  selectBtn,
  contains,
} from "./ui.js";
import { rangeButton } from "./date-range.js";
export function reviewTasks() {
  const f = filters("tasks");
  const activity = new Map();
  for (const c of db().calls) {
    const sum = activity.get(c.task) || { fee: 0, errors: 0 };
    sum.fee += c.fee;
    sum.errors += Number(c.status === "失败");
    activity.set(c.task, sum);
  }
  const rows = db()
    .tasks.filter(
      (t) =>
        contains(t.id + " " + t.name + " demo", f.q) &&
        (!f.owner || f.owner === "demo") &&
        (!f.start || t.date.slice(0, 10) >= f.start) &&
        (!f.end || t.date.slice(0, 10) <= f.end) &&
        (!f.status || t.status === f.status) &&
        (!f.source || t.source === f.source),
    )
    .map((t) => {
      const total = t.ids.length,
        done = t.rows.length,
        stamp = (s) => new Date(s.replace(" ", "T")).getTime();
      return {
        ...t,
        ...(activity.get(t.id) || { fee: 0, errors: 0 }),
        owner: "体验用户",
        total,
        progress: Math.round((100 * done) / total),
        seconds: Math.max(
          0,
          Math.round((stamp(t.updated || t.date) - stamp(t.date)) / 1000),
        ),
        success: (100 * done) / total,
        violation: done
          ? (100 * t.rows.filter((r) => r.result.verdict === "违规").length) /
            done
          : null,
      };
    });
  const p = slices(ordered(rows, "tasks", "date"), "tasks", 50);
  const heads = [
    ["编号", "id"],
    ["创建人", "owner"],
    ["发起方式", "source"],
    ["内容", "total"],
    ["进度", "progress"],
    ["异常", "errors"],
    ["费用", "fee"],
    ["用时", "seconds"],
    ["状态", "status"],
    ["成功率", "success"],
    ["违规率", "violation"],
    ["创建时间", "date"],
  ];
  return `<section class="panel"><div class="between"><div class="filters">${search("q", "按 MIS ID 或编号筛选", f.q)}${select("status", ["排队中", "运行中", "已完成", "失败"], f.status, "全部状态")}${select("source", [...new Set(db().tasks.map((t) => t.source))], f.source, "发起方式")}${select("owner", [["体验用户", "demo"]], f.owner, "全部创建人")}${rangeButton("tasks", f, "创建日期")}${btn("刷新", "refreshPage")}${btn("重置", "reset", "", "flat")}</div><div class="row">${btn("快速审核", "quickTrial")}${btn("新建审核任务", "taskEntry", "", "primary")}</div></div><div class="padtop">${table(
    [...heads.map(([n, k]) => sortHead(n, k)), "操作"],
    p.items.map((t) => [
      btn(esc(t.id), "task", t.id, "link") + muted(t.name),
      esc(t.owner),
      esc(t.source),
      t.total,
      `<progress class="progress" value="${t.progress}" max="100"></progress>${t.progress}%`,
      t.errors,
      t.fee.toFixed(3),
      t.seconds + " 秒",
      badge(t.status),
      t.success.toFixed(1) + "%",
      t.violation === null ? "—" : t.violation.toFixed(1) + "%",
      esc(t.date),
      selectBtn("查看报告 " + t.id, "task", t.id),
    ]),
  )}</div>${p.pager}</section>`;
}
