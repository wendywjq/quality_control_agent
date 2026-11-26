import {
  db,
  state,
  actions,
  $,
  esc,
  btn,
  tag,
  badge,
  muted,
  table,
  filters,
  search,
  select,
  opts,
  slices,
  sortHead,
  ordered,
  modal,
  box,
  selectBtn,
  contains,
  csvFile,
  segment,
  empty,
  api,
  readFile,
  mediaView,
  meta,
  refresh,
  go,
  field,
} from "./ui.js";
const all = () => Object.values(db().contents);
const kind = (c) =>
  c.media?.some((m) => m.kind === "视频")
    ? "视频"
    : c.media?.length
      ? c.text
        ? "图文"
        : "图片"
      : "文字";
function filtered(wrong = false) {
  const f = filters(wrong ? "wrong" : "contents");
  return all()
    .map((c) => ({
      ...c,
      type: kind(c),
      verdict: c.result?.verdict || "未审核",
      status: c.result ? "已完成" : "待审核",
    }))
    .filter(
      (c) =>
        (!wrong || (c.human && c.result && c.human !== c.verdict)) &&
        contains([c.id, c.text, c.ref, c.note].join(" "), f.q) &&
        contains(c.owner, f.owner) &&
        contains(c.batch, f.batch) &&
        (!f.start || c.date.slice(0, 10) >= f.start) &&
        (!f.end || c.date.slice(0, 10) <= f.end) &&
        (!f.type || c.type === f.type) &&
        (!f.status || c.status === f.status) &&
        (!f.human || c.human === f.human) &&
        (!f.verdict || c.verdict === f.verdict) &&
        (!f.source || c.source === f.source),
    );
}
export function contents(wrong = false) {
  const k = wrong ? "wrong" : "contents",
    f = filters(k),
    rows = filtered(wrong),
    p = slices(ordered(rows, k, "updated"), k, 25),
    v = state.views.contents || "列表";
  const checkbox = (c) =>
    `<input type="checkbox" data-pick="${esc(c.id)}" aria-label="选择 ${esc(c.id)}" ${state.selected.has(c.id) ? "checked" : ""}>`;
  const data = table(
    [
      wrong
        ? "复核"
        : `<input type="checkbox" data-pick-all aria-label="选择当前页" ${p.items.length && p.items.every((c) => state.selected.has(c.id)) ? "checked" : ""}>`,
      sortHead("CVID / Ref ID", "id"),
      "类型",
      "内容",
      "人工结论",
      "模型结论",
      "风险标签",
      "置信度",
      "状态",
      sortHead("导入 / 更新", "updated"),
      "操作",
    ],
    p.items.map((c) => [
      wrong ? tag("不一致", "gold") : checkbox(c),
      `<b class="mono">${esc(c.id)}</b>${muted(c.ref || "通用")}`,
      tag(c.type),
      esc(c.text.slice(0, 90) || "媒体附件"),
      badge(c.human),
      badge(c.verdict),
      c.result?.clauses.map((x) => esc(x.label)).join("、") || "—",
      c.result?.confidence ?? "—",
      badge(c.status),
      esc(c.date) + muted(c.updated),
      selectBtn("查看内容 " + c.id, "content", c.id),
    ]),
  );
  return `<div class="panel"><div class="between"><h2>${wrong ? "错判记录" : "内容列表"}</h2><div class="row">${wrong ? btn("导出", "exportWrong", "", "", rows.length ? "" : "disabled") : btn("导入内容", "import") + btn("新建任务", "newTask", "", "primary")}</div></div>${wrong ? `<p class="sub muted">按当前人工标注与最近一次模型结论比对，展示可核查的不一致记录。</p>` : ""}<div class="filters spaced">${search("q", "CVID / Ref ID / 正文", f.q, "grow")}${search("owner", "导入人 MIS", f.owner, "short")}${search("batch", "导入批次", f.batch, "short")}${select("type", ["文字", "图片", "图文", "视频"], f.type, "全部类型")}${select("status", ["已完成", "待审核"], f.status, "全部状态")}${select("human", ["通过", "违规", "待复核"], f.human, "人工结论")}${select("verdict", ["通过", "违规", "待复核", "未审核"], f.verdict, "模型结论")}${select("source", [...new Set(all().map((c) => c.source))], f.source, "全部来源")}
 <label>导入日期 <input type="date" data-filter="start" value="${esc(f.start)}"></label> 至 <input type="date" aria-label="结束日期" data-filter="end" value="${esc(f.end)}">${btn("重置", "reset", "", "flat")}</div><div class="between chips">${muted("匹配 " + rows.length + " 条" + (wrong ? "" : " · 已选择 " + state.selected.size + " 条"))}${wrong ? "" : segment("contentView", ["列表", "图片"], v)}</div>
 ${v === "图片" && !wrong ? `<div class="gallery">${p.items.map((c) => `<div class="tile"><div class="between">${checkbox(c)}${badge(c.verdict)}</div>${mediaView(c.media)}<p class="sub">${esc(c.text || "媒体附件")}</p>${btn(esc(c.id), "content", c.id, "link")}</div>`).join("") || empty()}</div>` : data}${p.pager}</div>`;
}
actions.contentView = (v) => {
  state.views.contents = v;
  actions.render();
};
actions.exportWrong = () =>
  csvFile("错判记录", [
    ["CVID", "Ref ID", "内容", "人工结论", "模型结论", "备注"],
    ...filtered(true).map((c) => [
      c.id,
      c.ref,
      c.text,
      c.human,
      c.verdict,
      c.note,
    ]),
  ]);
actions.pickAll = (checked) => {
  const p = slices(ordered(filtered(), "contents", "updated"), "contents", 25);
  for (const c of p.items)
    checked ? state.selected.add(c.id) : state.selected.delete(c.id);
  actions.render();
};
actions.newTask = () => {
  const ids = filtered().map((c) => c.id);
  modal(
    "新建审核任务",
    `<form data-submit="createTask" class="stack">${field("任务名称", '<input name="name" required value="批量审核">')}${field("任务范围", `<select name="scope">${opts([...(state.selected.size ? [["已选择 " + state.selected.size + " 条", "selected"]] : []), ["当前筛选 " + ids.length + " 条", "filtered"]], state.selected.size ? "selected" : "filtered")}</select>`)}${reviewOptions()}<div class="modalfoot"><button class="primary">创建任务</button></div></form>`,
    "narrow",
  );
};
export const reviewOptions = () =>
  `<div class="two">${field("风险范围", `<select name="domain">${opts(["全部", ...db().domains], "全部")}</select>`)}${field("审核方式", `<select name="mode">${opts(["整体审核", "明细审核"], "整体审核")}</select>`)}</div><label class="check"><input type="checkbox" name="fine" checked> 启用条款精判</label>`;
actions.createTask = async (_, form) => {
  const p = Object.fromEntries(new FormData(form));
  p.ids =
    p.scope === "selected" ? [...state.selected] : filtered().map((c) => c.id);
  p.fine = form.fine.checked;
  const t = await api("tasks", p);
  state.selected.clear();
  await openTask(t.id);
};
export async function openTask(id) {
  await refresh();
  actions.close();
  go("tasks");
  actions.render();
  actions.task(id);
}
function showContent(id, sub = "审核详情", taskId = "") {
  const c = db().contents[id];
  if (!c) return;
  const history = db()
    .tasks.filter((t) => t.rows.some((r) => r.cvid === id))
    .sort((a, b) => (b.updated || b.date).localeCompare(a.updated || a.date));
  const t = history.find((t) => t.id === taskId) || history[0],
    r = t?.rows.find((x) => x.cvid === id);
  const tabs = `<div class="tabs">${["审核详情", "模型调用", "人工标注"].map((v) => btn(v, "contentTab", [id, v, t?.id || ""].join("|"), v === sub ? "active" : "")).join("")}</div>`;
  const summary = meta([
    ["CVID", c.id],
    ["Ref ID", c.ref || "通用"],
    ["内容形态", kind(c)],
    ["来源", c.source],
    ["任务", t?.id || "—"],
  ]);
  const report = r
    ? `<div class="stack">${r.steps.map((s) => box(s.stage, badge(s.result.verdict) + "　" + esc(s.result.reason) + `<p class="sub">${s.result.clauses.map((c) => tag(c.id + " · " + c.label)).join(" ")}</p>`)).join("")}</div>`
    : empty("暂无审核记录");
  const calls = r
    ? r.calls
        .map((cid) => {
          const a = db().calls.find((x) => x.id === cid);
          return a
            ? box(
                a.stage,
                tag(a.model) + " " + btn(esc(cid), "call", cid, "link"),
              )
            : "";
        })
        .join("")
    : "";
  const mark = `<form class="stack" data-submit="human" data-id="${esc(id)}">${field("人工结论", `<select required name="human">${opts(["通过", "违规", "待复核"], c.human, "请选择结论")}</select>`)}${field("备注", `<textarea name="note">${esc(c.note)}</textarea>`)}<button class="primary">保存标注</button></form>`;
  modal(
    "内容详情",
    summary +
      box("审核内容", esc(c.text) + mediaView(c.media)) +
      tabs +
      (sub === "模型调用"
        ? calls || empty()
        : sub === "人工标注"
          ? mark
          : report +
            (r?.details
              ? table(
                  ["条款", "标签", "明细结论"],
                  r.details.map((d) => [
                    esc(d.clause),
                    esc(d.label),
                    badge(d.verdict),
                  ]),
                )
              : "")),
  );
}
actions.content = (id) => showContent(id);
actions.contentTab = (k) => showContent(...k.split("|"));
actions.taskContent = (k) => {
  const [id, t] = k.split("|");
  showContent(id, "审核详情", t);
};
actions.human = async (id, form) => {
  await api("human", { id, ...Object.fromEntries(new FormData(form)) });
  await refresh();
  actions.render();
  showContent(id);
};
let parsed = [];
actions.import = () => {
  parsed = [];
  modal(
    "批量导入内容",
    `<form class="stack" data-submit="doImport"><div class="between"><p>支持 CSV、XLS、XLSX，最多 500 条。</p>${btn("下载模板", "template")}</div>${field("选择文件", '<input type="file" id="sheet" accept=".csv,.xlsx,.xls">')}<p class="muted tiny">可提供 CV_ID，或正文、图片、视频。ReferId、人工结论和备注选填。</p><div id="importPreview"></div>${field("任务名称", '<input name="name" value="批量导入审核">')}${reviewOptions()}<div class="modalfoot"><button name="run" value="no">仅导入</button><button class="primary" name="run" value="yes">导入并审核</button></div></form>`,
    "narrow",
  );
};
actions.template = () =>
  csvFile("内容导入模板", [
    ["CV_ID", "ReferId", "正文", "图片", "视频", "人工结论", "人工备注"],
    ["", "D201", "周末读书会开放报名", "", "", "通过", "示例"],
  ]);
actions.sheet = async (file) => {
  parsed = [];
  if (!file) return;
  const r = await readFile(file, "sheet");
  parsed = r.rows;
  $("importPreview").innerHTML =
    tag("已解析 " + parsed.length + " 条", "green") +
    table(
      ["CVID", "Ref ID", "内容"],
      parsed
        .slice(0, 5)
        .map((c) => [
          esc(c.id || "自动生成"),
          esc(c.ref || "通用"),
          esc(c.text || "媒体附件"),
        ]),
    );
};
actions.doImport = async (_, form, submitter) => {
  if (!parsed.length) throw Error("请先选择并解析表格");
  const p = Object.fromEntries(new FormData(form));
  const r = await api("import", {
    ...p,
    fine: form.fine.checked,
    rows: parsed,
    run: submitter?.value === "yes",
  });
  if (r.task) return openTask(r.task);
  await refresh();
  actions.close();
  go("contents");
  actions.render();
};
