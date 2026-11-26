import { actions, $, btn, esc, filters, localDay, page, state } from "./ui.js";

const picker = document.createElement("div");
picker.className = "range-popover";
picker.setAttribute("popover", "auto");
picker.setAttribute("role", "dialog");
picker.setAttribute("aria-label", "日期范围");
document.body.append(picker);
let month, first, owner;
const names = {
  calls: "模型调用",
  tasks: "任务创建",
  contents: "导入",
  dashboard: "成本统计",
  mq: "消息记录",
};
export function rangeButton(k, f, empty = "全部日期") {
  const label =
    f.start || f.end ? (f.start || "不限") + " 至 " + (f.end || "不限") : empty;
  return btn(
    "▦　" + esc(label),
    "openRange",
    k,
    "range-button",
    'aria-label="' + names[k] + "日期范围筛选：" + esc(label) + '"',
  );
}
function paint() {
  const f = filters(owner),
    today = localDay(),
    start = first || f.start,
    end = first ? "" : f.end;
  const y = month.getFullYear(),
    m = month.getMonth(),
    offset = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = Array.from(
    { length: new Date(y, m + 1, 0).getDate() },
    (_, i) => {
      const day = localDay(new Date(y, m, i + 1)),
        selected = day === start || day === end;
      return btn(
        String(i + 1),
        "pickDay",
        day,
        selected
          ? "selected"
          : start && end && day > start && day < end
            ? "within"
            : "",
        `aria-label="选择 ${day} 作为${names[owner]}日期" aria-pressed="${selected}" ${day > today ? "disabled" : ""}`,
      );
    },
  );
  picker.innerHTML = `<div class="range-key"><span>● 开始日期</span><span>● 结束日期</span><span>▬ 所选日期范围内</span></div>
 <div class="between">${btn("‹", "rangeMonth", "-1", "iconbtn", 'aria-label="上个月"')}<b>${y} 年 ${m + 1} 月</b>${btn("›", "rangeMonth", "1", "iconbtn", `aria-label="下个月" ${localDay(month).slice(0, 7) >= today.slice(0, 7) ? "disabled" : ""}`)}</div>
 <div class="range-grid">${[..."一二三四五六日"].map((d) => "<small>" + d + "</small>").join("")}${"<span></span>".repeat(offset)}${days.join("")}</div><div class="between">${btn("今天", "rangeToday")}${btn("清空日期", "rangeClear", "", "flat")}</div>`;
}
actions.openRange = (k, el) => {
  owner = k;
  first = "";
  const f = filters(k);
  month = new Date((f.start || localDay()).slice(0, 7) + "-01T12:00:00");
  paint();
  picker.showPopover();
  const r = el.getBoundingClientRect(),
    w = picker.offsetWidth,
    h = picker.offsetHeight;
  picker.style.left =
    Math.max(5, Math.min(r.right - w, innerWidth - w - 6)) + "px";
  picker.style.top =
    Math.max(
      5,
      r.bottom + h + 5 <= innerHeight ? r.bottom + 5 : r.top - h - 5,
    ) + "px";
};
actions.rangeMonth = (n) => {
  month.setMonth(month.getMonth() + Number(n));
  paint();
};
function apply(start, end) {
  Object.assign(filters(owner), { start, end });
  state.pages[owner] = 1;
  picker.hidePopover();
  if (page() === owner) actions.render();
}
actions.pickDay = (day) => {
  if (!first) {
    first = day;
    paint();
    return;
  }
  const [start, end] = [first, day].sort();
  apply(start, end);
};
actions.rangeToday = () => apply(localDay(), localDay());
actions.rangeClear = () => apply("", "");
