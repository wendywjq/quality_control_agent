export const state = {
  db: null,
  filters: {},
  pages: {},
  orders: {},
  views: {},
  selected: new Set(),
  lastPage: "",
};
export const actions = {};
export const $ = (id) => document.getElementById(id);
export const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export const paths = {
  home: "/home",
  calls: "/ai/call-trace",
  tasks: "/tasks/tasks",
  experiments: "/tasks/experiments",
  contents: "/library/contents",
  wrong: "/library/error-book",
  labels: "/library/labels",
  dashboard: "/review-monitor/dashboard",
  mq: "/review-monitor/mq",
  runtime: "/review-monitor/workbench",
};
export const groups = {
  home: ["home"],
  calls: ["calls"],
  tasks: ["tasks", "experiments"],
  contents: ["contents", "wrong", "labels"],
  dashboard: ["dashboard", "mq", "runtime"],
};
export const titles = {
  home: "首页",
  calls: "调用记录",
  tasks: "全部任务",
  experiments: "规则测试",
  contents: "全部内容",
  wrong: "错判记录",
  labels: "审核标准",
  dashboard: "数据总览",
  mq: "消息记录",
  runtime: "运行监控",
};
const aliases = {
  "/library/mistakes": "wrong",
  "/review-monitor/runtime": "runtime",
};
export const page = () =>
  aliases[location.hash.slice(1).split("?")[0]] ||
  Object.keys(paths).find(
    (k) => paths[k] === location.hash.slice(1).split("?")[0],
  ) ||
  "home";
export const go = (k) => {
  location.hash = paths[k];
};
export function localDay(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export const db = () => state.db;
export const filters = (k, defaults = {}) =>
  (state.filters[k] ??= { ...defaults });
export const btn = (label, act, id = "", cl = "", extra = "") =>
  `<button type="button" class="${cl}" data-action="${esc(act)}" data-id="${esc(id)}" ${extra}>${label}</button>`;
export const icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${{ home: "M3 10 12 3l9 7v11h-6v-7H9v7H3z", calls: "M9 5a3 3 0 0 0-5 3 4 4 0 0 0-1 7 4 4 0 0 0 6 4M11 3v18m3-16h4v4m-4 3h7m-7 4h4v4", tasks: "m3 6 2 2 3-4m3 2h10M3 14l2 2 3-4m3 2h10", contents: "M3 6c0-4 18-4 18 0s-18 4-18 0v12c0 4 18 4 18 0V6M3 12c0 4 18 4 18 0", dashboard: "M1 13h5l3-9 5 16 3-9 2 2h4", mail: "M3 5h18v14H3z M3 6l9 7 9-7", feedback: "M3 4h18v13H8l-5 4z M7 8h10M7 12h6", eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0", book: "M12 5c-3-2-7-2-10-1v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1v15", flask: "M8 3h8m-6 0v7l-6 10h16l-6-10V3M7 15h10", search: "M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0", logout: "M10 4H3v16h7m-2-8h14m-5-5 5 5-5 5", upload: "M12 16V3m-5 5 5-5 5 5M3 15v6h18v-6", user: "M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0M3 21c1-9 17-9 18 0", activity: "M3 12h4l3-7 4 14 3-7h4" }[name] || "M4 12h16"}"/></svg>`;
export const tag = (v, color = "") =>
  `<span class="tag ${color}">${esc(v)}</span>`;
export const tone = (v) =>
  ({
    通过: "green",
    成功: "green",
    已完成: "green",
    启用: "green",
    违规: "red",
    失败: "red",
    候选风险: "gold",
    待复核: "gold",
    运行中: "blue",
    排队中: "gold",
    底线: "red",
    生态: "green",
    合规: "blue",
    低质: "purple",
  })[v] || "";
export const badge = (v) => tag(v || "—", tone(v));
export const muted = (v) => `<small>${esc(v)}</small>`;
export const fmt = (n) => Number(n || 0).toLocaleString("en-US");
export const metrics = (items) =>
  `<div class="metrics">${items.map(([k, v, sub]) => `<div class="metric"><div class="muted">${esc(k)}</div><strong>${esc(v)}</strong>${muted(sub || "")}</div>`).join("")}</div>`;
export const meta = (items) =>
  `<div class="meta">${items.map(([k, v]) => `<div class="box">${muted(k)}<b>${esc(v || "—")}</b></div>`).join("")}</div>`;
export const empty = (v = "没有匹配记录") =>
  `<div class="empty">${esc(v)}</div>`;
export const table = (heads, rows) =>
  `<div class="scrolltable"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.length ? rows.map((r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("") : `<tr><td colspan="${heads.length}">${empty()}</td></tr>`}</tbody></table></div>`;
export const opts = (arr, v, first) =>
  [
    ...(first ? [[first, ""]] : []),
    ...arr.map((x) => (Array.isArray(x) ? x : [x, x])),
  ]
    .map(
      ([l, k]) =>
        `<option value="${esc(k)}" ${String(k) === String(v) ? "selected" : ""}>${esc(l)}</option>`,
    )
    .join("");
export const select = (k, arr, v, first) =>
  `<select aria-label="${esc(first || k)}" data-filter="${k}">${opts(arr, v, first)}</select>`;
export const search = (k, ph, v, cl = "") =>
  `<input type="search" class="${cl}" aria-label="${esc(ph)}" placeholder="${esc(ph)}" data-filter="${k}" value="${esc(v)}">`;
export const field = (label, control) =>
  `<label class="field">${esc(label)}${control}</label>`;
export const segment = (action, arr, v) =>
  `<div class="segment">${arr.map((x) => btn(esc(x), action, x, x === v ? "active" : "")).join("")}</div>`;
export function slices(rows, k, size = 25) {
  size = Number(state.views["size-" + k] || size);
  const max = Math.max(1, Math.ceil(rows.length / size));
  const num = Math.min(Math.max(state.pages[k] || 1, 1), max);
  state.pages[k] = num;
  return {
    items: rows.slice((num - 1) * size, num * size),
    pager: `<div class="pag">${muted("共 " + rows.length + " 条 · " + size + " 条/页")}${btn("首页", "page", 1, "", num <= 1 ? "disabled" : "")}<select data-pagesize aria-label="每页条数">${opts(
      [...new Set([10, 25, 30, 50, 100, size])]
        .sort((a, b) => a - b)
        .map((n) => [n + " 条/页", n]),
      size,
    )}</select>${btn("上一页", "page", num - 1, "", num <= 1 ? "disabled" : "")}<span>${num} / ${max}</span>${btn("下一页", "page", num + 1, "", num >= max ? "disabled" : "")}${btn("末页", "page", max, "", num >= max ? "disabled" : "")}</div>`,
  };
}
export const sortHead = (title, key) =>
  btn(esc(title) + " ↕", "order", key, "flat");
export function ordered(list, key, defaultKey) {
  const [by, dir] = state.orders[key] || [defaultKey, -1];
  return [...list].sort((a, b) =>
    typeof a[by] === "number" && typeof b[by] === "number"
      ? dir * (a[by] - b[by])
      : dir *
        String(a[by] ?? "").localeCompare(String(b[by] ?? ""), "zh-CN", {
          numeric: true,
        }),
  );
}
export function modal(title, body, width = "") {
  const d = $("modal");
  d.className = width;
  d.innerHTML = `<div class="modalhead"><h2>${esc(title)}</h2>${btn("✕", "close", "", "iconbtn", 'aria-label="关闭"')}</div><div class="modalbody">${body}<p id="dialog-error" role="alert" class="msg"></p></div>`;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
export function close() {
  if ($("modal").open) $("modal").close();
}
export function notice(v) {
  const n = $("notice");
  n.textContent = v;
  n.style.display = "block";
  clearTimeout(n.timer);
  n.timer = setTimeout(() => (n.style.display = "none"), 3200);
}
export async function api(name, data) {
  const r = await fetch(
    "/api/" + name,
    data === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        },
  );
  const j = await r.json();
  if (!r.ok) throw Error(j.error || "请求失败");
  return j;
}
export async function refresh() {
  state.db = await api("state");
}
export const contains = (v, q) =>
  !q ||
  String(v ?? "")
    .toLowerCase()
    .includes(String(q).trim().toLowerCase());
export function csvFile(name, rows) {
  const lines = rows
    .map((row) =>
      row
        .map((x) => {
          let v = String(x ?? "");
          if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
          return '"' + v.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  const u = URL.createObjectURL(
    new Blob(["\ufeff", lines], { type: "text/csv;charset=utf-8" }),
  );
  a.href = u;
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
export async function readFile(file, action) {
  const data = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
  return api(action, { name: file.name, type: file.type, data });
}
export const selectBtn = (v, act, id, iconName = "eye") =>
  btn(
    icon(iconName),
    act,
    id,
    "iconbtn",
    `aria-label="${esc(v)}" title="${esc(v)}"`,
  );
export const box = (title, body) =>
  `<section class="box"><h3>${esc(title)}</h3>${body}</section>`;
export const bars = (items) =>
  items
    .map(
      ([k, v]) =>
        `<div class="bar-row"><span>${esc(k)}</span><div class="track"><i style="width:${(100 * v) / Math.max(1, ...items.map((x) => x[1]))}%"></i></div><b>${fmt(v)}</b></div>`,
    )
    .join("");
export const safeMedia = (m) => {
  try {
    const u = new URL(m.url, location.origin);
    return ["https:", "http:"].includes(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
};
export function mediaView(list) {
  return (list || [])
    .map((m) => {
      const url = safeMedia(m);
      if (!url) return "";
      if (!m.url.startsWith("/media/"))
        return `<a href="${esc(url)}" target="_blank" rel="noreferrer">查看${esc(m.kind)}</a>`;
      return m.kind === "图片"
        ? `<a href="${esc(url)}" target="_blank" rel="noreferrer"><img class="thumb" src="${esc(url)}" alt="内容图片"></a>`
        : `<video class="thumb" controls src="${esc(url)}"></video>`;
    })
    .join(" ");
}
