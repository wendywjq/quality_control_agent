import {
  db,
  actions,
  state,
  filters,
  search,
  select,
  contains,
  ordered,
  slices,
  sortHead,
  tag,
  btn,
  box,
  table,
  muted,
  esc,
  empty,
  modal,
  csvFile,
  api,
  refresh,
  $,
} from "./ui.js";
import { openTask } from "./content.js";

const fields = ["cv_id", "复核判定", "复核一级标准", "复核二级标准"];
let review;
function records() {
  const f = filters("wrong");
  return Object.values(db().contents)
    .filter((c) => c.human && c.result && c.human !== c.result.verdict)
    .map((c) => ({ ...c, kind: c.human === "违规" ? "漏判违规" : "误判违规" }))
    .filter(
      (c) =>
        (!f.kind || c.kind === f.kind) &&
        contains([c.id, c.text, c.note, c.result.reason].join(" "), f.q),
    );
}
export function mistakes() {
  const f = filters("wrong"),
    rows = records(),
    p = slices(ordered(rows, "wrong", "updated"), "wrong", 20);
  const disabled = rows.length ? "" : "disabled";
  return `<section class="panel"><div class="between"><div><h2>错题列表</h2>${muted("本页 " + p.items.length + " 条，筛选命中 " + rows.length + " 条。")}</div><div class="row">${btn("导入人工改标", "importMarks")}${btn("导出", "exportMistakes", "", "", disabled)}${btn("复盘当前筛选", "reviewMistakes", "", "", disabled)}${btn("再审当前筛选", "rerunMistakes", "", "", disabled)}</div></div>
 <div class="filters sub">${search("q", "搜索 CVID、内容或理由", f.q, "grow")}${select("kind", ["漏判违规", "误判违规"], f.kind, "全部错题")}${["情况", "状态", "次数"].map((t) => `<select aria-label="${t}筛选" disabled><option>全部${t}</option></select>`).join("")}</div>
 ${table(
   [sortHead("错题内容", "text"), "类型 / 情况说明", "判断记录"],
   p.items.map((c) => [
     btn(esc(c.id), "content", c.id, "link") + literal(c.text),
     tag(c.kind) + literal(c.note),
     muted("人工 " + c.human + " · 模型 " + c.result.verdict) +
       literal(c.result.reason),
   ]),
 )}
 ${p.pager}${review ? box("本页复盘结果", review) : ""}</section>`;
}
const literal = (s) => `<div class="standard-text">${esc(s)}</div>`;
actions.exportMistakes = () =>
  csvFile("错判记录", [
    ["CVID", "类型", "正文", "人工结论", "模型结论", "理由"],
    ...records().map((c) => [
      c.id,
      c.kind,
      c.text,
      c.human,
      c.result.verdict,
      c.result.reason,
    ]),
  ]);
actions.reviewMistakes = () => {
  const rows = records();
  review = table(
    ["类型", "条数"],
    ["漏判违规", "误判违规"].map((k) => [
      k,
      rows.filter((c) => c.kind === k).length,
    ]),
  );
  actions.render();
};
actions.rerunMistakes = async () => {
  const rows = records();
  if (!rows.length) return;
  const r = await api("tasks", {
    ids: rows.map((c) => c.id),
    name: "错题再审",
    source: "复盘再审",
    mode: "整体审核",
    fine: true,
    domain: "全部",
  });
  await openTask(r.id);
};
actions.importMarks = () =>
  modal(
    "导入人工改标",
    `<form data-submit="saveMarks" class="stack"><p>粘贴或上传 CSV/JSON 后预览并导入。系统按 CVID 将复核判定与已有判断记录比对。</p><div class="row"><label class="field">选择人工改标文件<input type="file" id="mark-file" accept=".csv,.json"></label>${btn("下载CSV模板", "markTemplate")}</div><textarea required name="raw" aria-label="人工改标 CSV 或 JSON" placeholder="cv_id、复核判定、复核一级标准、复核二级标准"></textarea><div id="markPreview"></div><div class="row">${btn("预览", "previewMarks")}<button class="primary" id="save-marks" disabled>导入 0 条</button></div></form>`,
    "narrow",
  );
actions.markTemplate = () => csvFile("人工改标模板", [fields]);
document.addEventListener("change", async (e) => {
  if (e.target.id !== "mark-file" || !e.target.files[0]) return;
  const file = e.target.files[0],
    form = e.target.form;
  if (file.size > 2e6) {
    $("dialog-error").textContent = "文件超过 2 MB";
    return;
  }
  try {
    form.raw.value = await file.text();
    form.raw.dispatchEvent(new Event("input", { bubbles: true }));
    await actions.previewMarks();
  } catch (err) {
    $("dialog-error").textContent = err.message;
  }
});
document.addEventListener("input", (e) => {
  if (
    e.target.name === "raw" &&
    e.target.form?.dataset.submit === "saveMarks"
  ) {
    $("save-marks").disabled = true;
    $("save-marks").textContent = "导入 0 条";
    $("markPreview").textContent = "";
  }
});
actions.previewMarks = async () => {
  const form = $("modal").querySelector("form"),
    raw = form.raw.value;
  const { rows } = await api("preview-marks", { raw });
  if (!form.isConnected || form.raw.value !== raw) return;
  $("markPreview").innerHTML =
    table(
      fields,
      rows.slice(0, 10).map((row) => fields.map((k) => esc(row[k]))),
    ) + muted("共 " + rows.length + " 条");
  $("save-marks").textContent = "导入 " + rows.length + " 条";
  $("save-marks").disabled = false;
};
actions.saveMarks = async (_, form) => {
  await api("import-marks", { raw: form.raw.value });
  await refresh();
  review = "";
  state.pages.wrong = 1;
  actions.close();
  actions.render();
};
