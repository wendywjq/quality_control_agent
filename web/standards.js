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
} from "./ui.js";
const levels = ["一级", "二级", "三级"];
const getLabel = (id) => db().labels.find((l) => l.id === id);
function matching() {
  const f = filters("labels");
  return db().labels.filter(
    (l) =>
      (!f.domain || l.domain === f.domain) &&
      (!f.group || l.group === f.group) &&
      (!f.level || l.level === f.level) &&
      (!f.status || l.status === f.status) &&
      contains(
        [
          l.name,
          l.id,
          ...l.clauses.map((c) =>
            [c.id, c.body, c.words, c.exemptions].join(" "),
          ),
        ].join(" "),
        f.q,
      ),
  );
}
function tree(rows) {
  const visible = new Set();
  for (const l of rows) {
    let n = l;
    while (n) {
      visible.add(n.id);
      n = getLabel(n.parent);
    }
  }
  const branch = (parent) =>
    db()
      .labels.filter((l) => l.parent === parent && visible.has(l.id))
      .map(
        (l) =>
          `<details open><summary>${esc(l.name)}　${tag(l.level)}　${badge(l.domain)}　${selectBtn("查看 " + l.name, "standard", l.id, "book")}</summary><div class="child">${branch(l.id) || muted(l.id + " · " + l.status)}</div></details>`,
      )
      .join("");
  return `<div class="tree pad">${branch("") || empty()}</div>`;
}
export function labels() {
  const f = filters("labels"),
    rows = matching(),
    view = state.views.labels || "列表",
    p = slices(ordered(rows, "labels", "id"), "labels", 30);
  return `<section class="panel flush"><div class="pad"><div class="filters">${search("q", "标签、编号或关键词", f.q, "grow")}${btn("场景搜索", "scene")}${select("domain", db().domains, f.domain, "全部风险域")}${select("group", Object.keys(db().groups), f.group, "全部接入组")}${select("status", ["启用", "停用"], f.status, "全部状态")}${select("level", levels, f.level, "全部层级")}${segment("labelView", ["列表", "树"], view)}${btn("重置", "reset", "", "flat")}${btn("↓ 导出", "exportLabels")}${btn("⌕ 适用范围", "scope")}</div>
 <p class="sub">标签总数 <b>${rows.length}</b>　${levels.map((v) => v + " " + rows.filter((l) => l.level === v).length).join("　")}</p>${muted("启用标签统计（" + (Object.values(f).some(Boolean) ? "当前筛选" : "全部标签") + "）")}
 <div class="domain-grid sub">${db()
   .domains.map((d) => {
     const group = rows.filter((l) => l.domain === d && l.status === "启用");
     return `<div class="tile"><div class="between"><b>${d}</b>${tag("启用 " + group.length, { 底线: "red", 生态: "green", 合规: "blue", 低质: "purple" }[d])}</div><div class="numbers">${levels.map((v) => `<div>${muted(v)}<b>${group.filter((l) => l.level === v).length}</b></div>`).join("")}</div></div>`;
   })
   .join("")}</div></div>
 ${
   view === "树"
     ? tree(rows)
     : table(
         [
           sortHead("标签编号", "id"),
           sortHead("标签名称", "name"),
           sortHead("层级", "level"),
           sortHead("风险域", "domain"),
           sortHead("优先级", "priority"),
           sortHead("状态", "status"),
           "召回规则",
           sortHead("更新时间", "updated"),
           "操作",
         ],
         p.items.map((l) => [
           esc(l.id),
           `<b>${esc(l.name)}</b>${muted(getLabel(l.parent)?.name || "—")}`,
           tag(l.level),
           badge(l.domain),
           l.priority,
           badge(l.status),
           l.clauses.length ? tag("关键词 " + l.clauses[0].words.length) : "—",
           esc(l.updated),
           selectBtn("查看标准 " + l.name, "standard", l.id, "book"),
         ]),
       ) + `<div class="pad">${p.pager}</div>`
 }</section>`;
}
actions.labelView = (v) => {
  state.views.labels = v;
  actions.render();
};
actions.exportLabels = () =>
  csvFile("审核标准", [
    ["编号", "名称", "父级", "层级", "风险域", "优先级", "状态", "更新时间"],
    ...matching().map((l) => [
      l.id,
      l.name,
      l.parent,
      l.level,
      l.domain,
      l.priority,
      l.status,
      l.updated,
    ]),
  ]);
const clauseText = (c) =>
  [
    c.body,
    "关键词　" + c.words.join("、"),
    "豁免　" + c.exemptions.join("、"),
    "接入组　" + c.group,
  ].join("\n");
function showStandard(id, version) {
  const l = getLabel(id);
  if (!l) throw Error("标签不存在");
  const current = l.versions[0],
    old = l.versions.find((x) => x.v === version) || l.versions[1];
  const lines = (v) =>
    (v?.clauses || []).flatMap((c) => clauseText(c).split("\n"));
  const added = lines(current).filter((x) => !lines(old).includes(x)),
    removed = lines(old).filter((x) => !lines(current).includes(x));
  const hits = (c) =>
    db().calls.filter((r) => r.result.clauses.some((x) => x.id === c.id))
      .length;
  modal(
    "审核标准 · " + l.name,
    `<div class="between"><div><h2>${esc(l.name)}</h2>${muted([l.id, getLabel(l.parent)?.name, l.level, "优先级 " + l.priority].filter(Boolean).join(" · "))}</div><div>${badge(l.domain)} ${badge(l.status)}</div></div><div class="details-cols padtop"><div class="stack">${box("标准摘要", esc(l.clauses.map((c) => c.body).join(" ") || "该层级用于组织下级标签。"))}${box("适用范围", tag(l.group) + "　" + muted("按条款匹配接入组与内容形态"))}
 ${box(
   "有命中的条款",
   l.clauses
     .filter((c) => hits(c) > 0)
     .map((c) => btn(esc(c.id + " · " + hits(c)), "locate", c.id))
     .join(" ") || muted("暂无命中"),
 )}
 <section class="box"><h3>标准正文　${tag(l.clauses.length + " 条")}</h3><form data-submit="findClause" class="filters"><input class="grow" name="q" aria-label="标准正文查找" placeholder="查找条款 ID 或标准正文" required><button>查找</button></form><div id="found" role="status"></div>${l.clauses.map((c) => `<article class="clause" data-clause="${esc(c.id)}"><b>${esc(c.id + " · " + c.title)}</b><p class="sub">${esc(c.body)}</p><details open><summary>实际审核适用条件</summary>${muted(c.forms.join("、") + " · " + c.group)}</details><details open><summary>召回关键词</summary>${c.words.map((x) => tag(x)).join(" ")}</details><details open><summary>豁免条件</summary>${esc(c.exemptions.join("、"))}</details></article>`).join("") || empty("此标签无独立条款")}</section></div>
 <aside class="stack" style="align-content:start">${box("历史版本", current ? `<h3>历史标准对比　v${current.v} / v${old?.v || "—"}</h3>${tag("新增 " + added.length + " 行", "green")} ${tag("删减 " + removed.length + " 行", "red")}<details open><summary>当前新增</summary>${added.map((x) => `<p class="diffadd">+ ${esc(x)}</p>`).join("") || "—"}</details><details open><summary>旧版删减</summary>${removed.map((x) => `<p class="diffdel">− ${esc(x)}</p>`).join("") || "—"}</details>${l.versions.map((v) => `<div class="listitem between"><div><b>v${v.v}</b>　${muted(v.at)}</div>${v === current ? tag("当前版本") : btn(v === old ? "当前对比" : "查看对比", "compare", id + "|" + v.v)}</div>`).join("")}` : empty("暂无历史版本"))}</aside></div>`,
    "wide",
  );
}
actions.standard = (id) => showStandard(id);
actions.compare = (key) => {
  const [id, v] = key.split("|");
  showStandard(id, Number(v));
};
function locate(text) {
  const blocks = [...$("modal").querySelectorAll("[data-clause]")];
  blocks.forEach((x) => x.classList.remove("highlight"));
  const el = blocks.find((el) => contains(el.textContent, text));
  $("found").textContent = el
    ? "已定位到条款 " + el.dataset.clause
    : "没有找到匹配条款";
  if (el) {
    el.classList.add("highlight");
    el.scrollIntoView({ block: "center" });
  }
}
actions.locate = locate;
actions.findClause = (_, form) => locate(form.q.value.trim());
actions.scope = () =>
  modal(
    "适用范围",
    `<p class="sub">按 Ref ID 查看当前接入组和管控条款。</p><form data-submit="findScope" class="filters"><input class="grow" name="q" list="refs" placeholder="输入 Ref ID 或业务名称"><datalist id="refs">${Object.entries(
      db().refs,
    )
      .map(([k, v]) => `<option value="${k}">${esc(v)}</option>`)
      .join(
        "",
      )}</datalist><button>查询</button></form><div id="scopeResults" class="padtop">${Object.entries(
      db().groups,
    )
      .map(
        ([g, ids]) =>
          `<div class="listitem"><b>${esc(g)}</b>　${ids.map((id) => btn(esc(id + " " + db().refs[id]), "refScope", id, "link")).join("") || muted("通用条款")}</div>`,
      )
      .join("")}</div>`,
  );
function scope(q) {
  const found = Object.entries(db().refs).filter(
    ([id, name]) => contains(id, q) || contains(name, q),
  );
  $("scopeResults").innerHTML =
    found
      .map(([id, name]) => {
        const g = Object.entries(db().groups).find(([, ids]) =>
          ids.includes(id),
        )[0];
        const rows = db().labels.filter(
          (l) => l.clauses.length && ["通用", g].includes(l.group),
        );
        return box(
          id + " · " + name,
          tag(g) +
            " " +
            tag(rows.length + " 个适用标签") +
            table(
              ["标签", "风险域", "条款"],
              rows.map((l) => [
                btn(esc(l.name), "standard", l.id, "link"),
                badge(l.domain),
                esc(l.clauses.map((c) => c.id).join("、")),
              ]),
            ),
        );
      })
      .join("") || empty("没有匹配的 Ref ID");
}
actions.refScope = scope;
actions.findScope = (_, form) => scope(form.q.value.trim());
actions.scene = () =>
  modal(
    "场景搜索",
    `<form class="stack" data-submit="findScene"><label class="field">场景描述<textarea required name="q" placeholder="例如：商家要求私下转账完成订单"></textarea></label><small>沿用目录筛选条件 · Enter 搜索，Shift + Enter 换行</small><button class="primary">搜索</button></form><div id="sceneResults" class="padtop"></div>`,
    "narrow",
  );
actions.findScene = async (_, form) => {
  const q = form.q.value.trim();
  if (!q) throw Error("请输入场景描述");
  const allowed = new Set(matching().map((l) => l.id));
  const r = await api("search", { q, allGroups: true });
  $("sceneResults").innerHTML =
    r.matches
      .filter((c) => allowed.has(c.labelId))
      .map((c) =>
        box(
          c.id + " · " + c.label,
          esc(c.body) + " " + btn("查看条款", "standard", c.labelId, "link"),
        ),
      )
      .join("") || empty();
};
