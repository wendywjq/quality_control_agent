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
  page,
  notice,
} from "./ui.js";

const levels = ["一级", "二级", "三级"];
const domains = ["底线", "生态", "合规", "低质"];
const catalog = () => state.catalog.labels;
const getLabel = (id) => catalog().find((l) => l.id === Number(id));
const labelLink = (l) => btn(esc(l.name), "standard", l.id, "link");
const literal = (s) => `<div class="standard-text">${esc(s || "—")}</div>`;
const fold = (title, body, open = false) =>
  `<details class="standard-fold" ${open ? "open" : ""}><summary>${esc(title)}</summary>${body}</details>`;
const time = (value) => (value || "").replace("T", " ").slice(0, 19);
let resultQuery = "",
  resultIds = new Set(),
  searchTimer;
export function searchLabels(q) {
  clearTimeout(searchTimer);
  const query = q.trim();
  if (!query || query === resultQuery) return;
  searchTimer = setTimeout(async () => {
    try {
      const ids = await api("standards/search?q=" + encodeURIComponent(query));
      if (page() !== "labels" || (filters("labels").q || "").trim() !== query)
        return;
      resultQuery = query;
      resultIds = new Set(ids);
      const el = document.activeElement,
        focused = el?.dataset.filter === "q",
        pos = focused ? el.selectionStart : null;
      actions.render();
      if (focused) {
        const next = $("app").querySelector('[data-filter="q"]');
        next?.focus({ preventScroll: true });
        next?.setSelectionRange(pos, pos);
      }
    } catch (e) {
      notice(e.message);
    }
  }, 150);
}
function matching() {
  const f = filters("labels"),
    q = (f.q || "").trim();
  return catalog().filter(
    (l) =>
      (!f.domain || l.domain === f.domain) &&
      (!f.group || l.groups.includes(f.group)) &&
      (!f.status || l.status === f.status) &&
      (!f.level || l.level === f.level) &&
      (!q ||
        (q === resultQuery
          ? resultIds.has(l.id)
          : contains([l.code, l.name, l.parentName, l.summary].join(" "), q))),
  );
}
function tree(rows) {
  const visible = new Set();
  for (const l of rows) {
    let n = l;
    while (n && !visible.has(n.id)) {
      visible.add(n.id);
      n = getLabel(n.parentId);
    }
  }
  function branch(parent) {
    return catalog()
      .filter((l) => l.parentId === parent && visible.has(l.id))
      .map((l) => {
        const children = branch(l.id),
          title =
            labelLink(l) +
            "　" +
            muted(l.code) +
            "　" +
            tag(l.level + "标签") +
            " " +
            badge(l.domain);
        return children
          ? `<details open><summary>${title}</summary><div class="child">${children}</div></details>`
          : `<div class="listitem">${title}</div>`;
      })
      .join("");
  }
  return '<div class="tree pad">' + (branch(null) || empty()) + "</div>";
}
const columns = [
  ["标签编号", "code"],
  ["标签名称", "name"],
  ["层级", "level"],
  ["风险域", "domain"],
  ["优先级", "priority"],
  ["状态", "status"],
];
function listRows(rows) {
  const p = slices(rows, "labels", 50);
  return (
    table(
      [
        ...columns.map(([title, key]) => sortHead(title, key)),
        sortHead("召回规则", "recall"),
        sortHead("更新时间", "updated"),
        "操作",
      ],
      p.items.map((l) => [
        esc(l.code),
        `<b>${labelLink(l)}</b>${muted(l.parentName ? "上级：" + l.parentName : "一级分类")}`,
        tag(l.level + "标签", "level-" + levels.indexOf(l.level)),
        badge(l.domain),
        esc(l.priority ?? "—"),
        tag(l.status, l.status === "启用中" ? "green" : ""),
        esc(l.recall),
        esc(l.updated),
        selectBtn("查看标准 " + l.name, "standard", l.id, "book"),
      ]),
    ) +
    '<div class="pad">' +
    p.pager +
    "</div>"
  );
}
export function labels() {
  const f = filters("labels"),
    rows = matching(),
    view = state.views.labels || "列表";
  return `<section class="panel flush standards-page"><div class="pad"><div class="filters">${search("q", "标签、编号或关键词", f.q, "grow")}${btn("场景搜索", "scene")}${select("domain", domains, f.domain, "全部风险域")}${select("group", state.catalog.groups, f.group, "全部接入组")}${select("status", ["启用中", "已停用"], f.status, "全部状态")}${select(
    "level",
    levels.map((x) => [x + "标签", x]),
    f.level,
    "全部层级",
  )}${segment("labelView", ["列表", "树"], view)}${btn("重置", "reset", "", "flat", Object.values(f).some(Boolean) || state.orders.labels ? "" : "disabled")}${btn("↓ 导出", "exportLabels")}${btn("适用范围", "scope")}</div>
 <p class="sub">${Object.values(f).some(Boolean) ? "共 " + catalog().length + " 个，筛选 " + rows.length + " 个" : levels.map((v) => v + "标签 " + rows.filter((l) => l.level === v).length + " 个").join("、")}。</p>${muted("启用标签统计（" + (Object.values(f).some(Boolean) ? "当前筛选" : "全部标签") + "）")}
 <div class="domain-grid sub">${domains
   .map((d) => {
     const enabled = rows.filter(
       (l) => l.domain === d && l.status === "启用中",
     );
     return `<div class="tile"><div class="between"><b>${esc(d)}</b>${tag("启用 " + enabled.length, { 底线: "red", 合规: "blue", 生态: "green", 低质: "purple" }[d])}</div><div class="numbers">${levels
       .map((v) => [v, enabled.filter((l) => l.level === v).length])
       .filter(([, n]) => n)
       .map(([v, n]) => `<div>${muted(v)}<b>${n}</b></div>`)
       .join("")}</div></div>`;
   })
   .join(
     "",
   )}</div></div>${view === "树" ? tree(rows) : listRows(state.orders.labels ? ordered(rows, "labels") : rows)}</section>`;
}
actions.labelView = (v) => {
  state.views.labels = v;
  actions.render();
};
actions.exportLabels = async () => {
  const q = (filters("labels").q || "").trim();
  if (q && q !== resultQuery) {
    const ids = await api("standards/search?q=" + encodeURIComponent(q));
    if (q !== (filters("labels").q || "").trim()) return;
    resultQuery = q;
    resultIds = new Set(ids);
  }
  const rows = matching();
  csvFile("label-management-current-view", [
    [
      "标签 ID",
      "标签名称",
      "层级",
      "风险域",
      "优先级",
      "状态",
      "召回规则",
      "更新时间",
    ],
    ...(state.orders.labels
      ? ordered(rows, "labels")
      : rows.sort((a, b) => a.exportOrder - b.exportOrder)
    ).map((l) => [
      l.code,
      l.name,
      l.level + "标签",
      l.domain,
      l.priority ?? "",
      l.status,
      l.recall,
      l.updated,
    ]),
  ]);
};
function lineage(l) {
  const path = [];
  while (l) {
    path.unshift(l);
    l = getLabel(l.parentId);
  }
  return (
    path
      .filter((n) => n.id !== path.at(-1).id)
      .map((n) => tag(n.level + " " + n.name))
      .join(" ") +
    " " +
    path.map((n) => tag(n.level + "编码 " + n.code)).join(" ") +
    " " +
    tag("优先级：" + (path.at(-1).priority ?? "—"))
  );
}
let currentImages = {};
function summaryText(value) {
  return value
    .split(/\n(?=路由信号[：:])/)
    .map((part) => {
      const m = part.match(/^(定义|路由信号)[：:]([\s\S]*)$/);
      return m
        ? `<div class="summary-part">${muted(m[1])}${literal(m[2])}</div>`
        : literal(part);
    })
    .join("");
}
function renderClauseText(value) {
  return value
    .split(/(〔图片待解析:img-[a-f0-9]+〕)/)
    .map((part) => {
      const imageId = part.match(/^〔图片待解析:(img-[a-f0-9]+)〕$/)?.[1];
      if (imageId && currentImages[imageId])
        return btn("查看标准图片", "standardImage", imageId);
      if (imageId) return muted("标准图片 · " + imageId);
      return `<div class="standard-text">${esc(part)
        .replace(/^#{2,5}\s+(.+)$/gm, "<b>$1</b>")
        .replace(/【PMS折叠：([^】]+)】/g, "<b>$1</b>")
        .replace(/【PMS折叠结束】/g, "")}</div>`;
    })
    .join("");
}
actions.standardImage = (id) => {
  const url = currentImages[id];
  if (
    !url ||
    !/^https:\/\/mss-shon\.vip\.sankuai\.com\/prevention-default\/[a-z0-9./_-]+$/i.test(
      url,
    )
  )
    return;
  const d = document.createElement("dialog");
  d.className = "standard-image";
  const img = new Image();
  img.referrerPolicy = "no-referrer";
  img.alt = "PMS 标准原图示例";
  img.addEventListener("error", () => {
    const msg = document.createElement("p");
    msg.textContent = "此图片需要访问原站素材服务。";
    img.replaceWith(msg);
  });
  img.src = url;
  const back = document.createElement("button");
  back.textContent = "关闭图片";
  back.onclick = () => d.close();
  d.append(back, img);
  document.body.append(d);
  d.showModal();
  d.addEventListener("close", () => d.remove(), { once: true });
};

function clauseCard(c) {
  const conditions = (c.applicability?.conditions || [])
    .map(
      (a) =>
        `<div class="listitem">${tag(a.section || "条款")}　${esc(a.sourceText)}　${muted((a.values || []).join("、"))}</div>`,
    )
    .join("");
  return `<article class="clause" data-clause="${esc(c.clauseId)}"><div class="between"><h3>${esc(c.headingText || "风险条款")}</h3>${tag("条款 ID " + c.clauseId)}</div><div class="row">${[
    ...(c.contentTypes || []).map((t) => (t === "general" ? "通用" : t)),
    ...(c.accessGroupNames || []).map((g) => "适用：" + g),
    c.category,
  ]
    .filter(Boolean)
    .map((s) => tag(s))
    .join(" ")}</div>
 ${conditions ? fold("实际审核适用条件", conditions, true) : ""}
 ${c.makeTag ? fold("打标标准", renderClauseText(c.makeTag), true) : ""}${c.keywordDefinitionsText ? fold("关键词", renderClauseText(c.keywordDefinitionsText), true) : ""}${c.exemptionText ? fold("豁免标准", renderClauseText(c.exemptionText), true) : ""}
 ${fold("条款原文", literal(c.rawText))}</article>`;
}
function history(data) {
  const { label: l, current, versions, selected, historical, diff } = data;
  if (!versions.length) return box("历史版本", empty("暂无历史版本"));
  const comparison =
    selected && diff
      ? `<div class="version-card"><h3>当前 v${current.versionNo} 与 v${selected.versionNo} 对比</h3>${
          !diff.added.length && !diff.removed.length
            ? muted("文字与适用范围无增删。")
            : `
 ${tag("新增 " + diff.added.join("").length + " 字", "green")} ${tag("删减 " + diff.removed.join("").length + " 字", "red")}
 ${fold("当前新增", diff.added.map((t) => `<div class="diffadd">${literal(t)}</div>`).join("") || muted("无新增"))}
 ${fold("旧版删减", diff.removed.map((t) => `<div class="diffdel">${literal(t)}</div>`).join("") || muted("无删减"))}
 `
        }
 ${fold("查看版本原文 · v" + selected.versionNo, literal(historical.rawText))}</div>`
      : "";
  return `<h3>历史对比</h3>${comparison}${versions.map((v) => `<div class="version-card ${v.versionNo === selected?.versionNo ? "chosen" : ""}"><div class="between"><b>v${v.versionNo}</b>${muted(time(v.createdAt))}${btn(v.versionNo === current.versionNo ? "当前版本" : v.versionNo === selected?.versionNo ? "当前对比" : "查看对比", "compare", l.id + "|" + v.versionNo, "", v.versionNo === current.versionNo ? "disabled" : "")}</div>${fold("版本摘要", literal(v.summary))}</div>`).join("")}`;
}
let detailRequest = 0;
async function standard(id, version) {
  const l = getLabel(id),
    seq = ++detailRequest;
  if (!l) {
    const demo = db().labels.find((d) => d.id === id);
    if (!demo) throw Error("找不到标签");
    modal(
      "本地审核条款 · " + demo.name,
      demo.clauses
        .map((c) => box(c.id, literal(c.body) + muted(c.exemptions.join("、"))))
        .join("") || empty(),
    );
    return;
  }
  const children = catalog().filter((n) => n.parentId === l.id);
  const head = `<div class="standard-path">${lineage(l)}</div>`;
  const childrenBox = children.length
    ? box(
        "下级标签",
        muted(
          "已维护标准 " +
            children.filter((n) => n.hasStandard).length +
            " / " +
            children.length,
        ) +
          table(
            [l.level === "一级" ? "二级标签" : "三级标签", "摘要", "更新时间"],
            children.map((n) => [
              labelLink(n),
              `<div class="child-summary">${esc(n.summary || "—")}</div>`,
              esc(n.updated),
            ]),
          ),
      )
    : "";
  const title = l.name;
  modal(
    title,
    head + (childrenBox || muted("正在读取标准正文…")),
    "wide standard-modal",
  );
  const placeholder = $("modal").querySelector(".modalbody");
  const data = await api(
    "standards/detail/" + id + (version == null ? "" : "?version=" + version),
  );
  if (seq !== detailRequest || !$("modal").open || !placeholder.isConnected)
    return;
  const c = data.current,
    cards = c.ruleCards || [];
  currentImages = data.images || {};
  const hits = cards
    .map((card) => [
      card.clauseId,
      db().calls.filter((call) =>
        call.result?.clauses?.some((hit) => hit.id === card.clauseId),
      ).length,
    ])
    .filter(([, n]) => n);
  const left =
    (l.parentId
      ? btn("← 返回上级标签标准", "standard", l.parentId, "flat")
      : "") +
    box(
      "当前摘要",
      summaryText(c.routeSummary || c.summary || "暂无标准摘要"),
    ) +
    box(
      "有命中的条款",
      hits.map(([id, n]) => btn(esc(id + " · " + n), "locate", id)).join(" ") ||
        muted("当前工作台暂无条款命中记录"),
    ) +
    `<section class="standard-rules"><form data-submit="findClause" class="filters sub"><input class="grow" name="q" aria-label="标准正文查找" placeholder="查找条款 ID 或标准正文" required><button>定位</button></form><div id="found" role="status"></div><div class="row"><h3>PMS 标准规则</h3>${tag("条款 " + cards.length + " 条")}</div>${cards.map(clauseCard).join("")}${c.rawText ? fold("完整标准原文", literal(c.rawText), !cards.length) : empty("暂无标准正文")}</section>`;
  modal(
    title,
    head +
      childrenBox +
      (l.versionCount || !children.length
        ? `<div class="details-cols standard-detail padtop"><div class="stack">${left}</div><aside class="stack">${history(data)}</aside></div>`
        : ""),
    "wide standard-modal",
  );
}
actions.standard = (id) => standard(id);
actions.compare = (key) => {
  const [id, v] = key.split("|");
  return standard(id, Number(v));
};
function locate(q) {
  const blocks = [...$("modal").querySelectorAll("[data-clause]")];
  blocks.forEach((el) => el.classList.remove("highlight"));
  const el =
    blocks.find((el) => el.dataset.clause === q) ||
    blocks.find((el) => contains(el.textContent, q));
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
let directory;
actions.scope = async () => {
  modal("适用范围", muted("正在读取接入组…"), "wide");
  const waiting = $("modal").querySelector(".modalbody");
  directory ??= await api("standards/scopes");
  if (!waiting.isConnected || !$("modal").open) return;
  modal(
    "适用范围",
    `<div class="between"><h3>接入组与 Ref ID</h3>${tag(directory.groups.length + " 个接入组")} ${tag(Object.keys(directory.refs).length + " 个 Ref ID")}</div><form data-submit="findScope" class="filters sub"><input class="grow" name="q" required placeholder="输入 Ref ID、业务名称或接入组"><button>查询</button></form><div id="scopeResults" class="sub">${directory.groups.map((g) => fold(g.name + " · " + g.ids.length + " 个 Ref ID", g.ids.map((id) => refLink(id)).join(" "))).join("")}</div>`,
    "wide",
  );
};
const refLink = (id) =>
  btn(esc(id + " · " + directory.refs[id].referName), "refScope", id, "link");
actions.findScope = (_, form) => {
  const q = form.q.value.trim(),
    found = Object.entries(directory.refs).filter(([id, r]) =>
      contains([id, r.referName, ...r.accessGroupNames].join(" "), q),
    );
  if (found.length === 1 || directory.refs[q])
    return actions.refScope(directory.refs[q] ? q : found[0][0]);
  $("scopeResults").innerHTML =
    found.map(([id]) => refLink(id)).join(" ") || empty("没有匹配的 Ref ID");
};
actions.refScope = async (id) => {
  const el = $("scopeResults");
  el.innerHTML = muted("正在读取 " + id);
  el.dataset.ref = id;
  const r = await api("standards/scopes/" + encodeURIComponent(id));
  if (!el.isConnected || el.dataset.ref !== id) return;
  const c = r.coverage;
  const row = (g) => {
    const l = catalog().find(
      (l) =>
        l.code === g.labelCode &&
        l.name === g.secondaryLabel &&
        (!g.primaryLabel || l.parentName === g.primaryLabel),
    );
    return [
      esc(g.labelCode),
      esc(g.primaryLabel || "—"),
      l ? labelLink(l) : esc(g.secondaryLabel || "—"),
    ];
  };
  el.innerHTML = box(
    id + " · " + r.referName,
    r.accessGroupNames.map((g) => tag(g)).join(" ") +
      tag(r.contentForm) +
      tag(r.businessType) +
      `<p>外部标签 ${c.externalCodeCount}　已匹配 ${c.matchedCodeCount}　未匹配 ${c.unmatchedCodeCount}　歧义 ${c.ambiguousCodeCount}　已排除 ${c.excludedCodeCount}</p>` +
      (r.usesGlobalActiveStandards ? muted("使用全局启用标准") : "") +
      table(
        ["标签编号", "一级标签", "二级标签"],
        r.governedLabelCodes.map(row),
      ) +
      [
        ["未匹配", r.unmatchedCodes],
        ["歧义", r.ambiguousCodes],
        ["已排除", r.excludedCodes],
      ]
        .filter(([, a]) => a?.length)
        .map(([t, a]) =>
          fold(t, table(["标签编号", "一级标签", "二级标签"], a.map(row))),
        )
        .join(""),
  );
};
actions.scene = () =>
  modal(
    "场景搜索",
    `<form class="stack" data-submit="findScene"><label class="field">场景描述<textarea required name="q" placeholder="输入需要判断的业务场景"></textarea></label>${muted("沿用目录筛选条件 · Enter 搜索，Shift + Enter 换行")}<button class="primary">搜索</button></form><div id="sceneResults" class="padtop"></div>`,
    "narrow",
  );
actions.findScene = async (_, form) => {
  const el = $("sceneResults"),
    allowed = new Set(matching().map((l) => l.id)),
    ids = await api(
      "standards/scene?q=" + encodeURIComponent(form.q.value.trim()),
    );
  if (el.isConnected)
    el.innerHTML =
      ids
        .filter((id) => allowed.has(id))
        .slice(0, 25)
        .map(getLabel)
        .map((l) =>
          box(l.code + " · " + l.name, literal(l.summary) + labelLink(l)),
        )
        .join("") || empty();
};

document.addEventListener("click", (event) => {
  const row = event.target.closest(".standards-page tbody tr");
  if (
    row &&
    !event.target.closest("button, a") &&
    !window.getSelection()?.toString()
  ) {
    row.querySelector('button[data-action="standard"]')?.click();
  }
});
