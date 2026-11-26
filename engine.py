"""Local, deterministic review engine and synthetic fixtures."""

import copy
import re
import uuid
from datetime import datetime, timedelta

DOMAINS = ["底线", "生态", "合规", "低质"]
LEVELS = ["一级", "二级", "三级"]
GROUPS = {
    "通用": [],
    "商户资料": ["D101", "D102"],
    "社区发布": ["D201", "D202"],
    "商品信息": ["D301", "D302"],
}
REFS = {
    "D101": "商户名称",
    "D102": "门店描述",
    "D201": "社区帖子",
    "D202": "用户评论",
    "D301": "商品标题",
    "D302": "商品说明",
}
# All labels, texts, identifiers and model records in this demo are invented.
CATALOG = [
    (
        "底线",
        "信息安全",
        "公开隐私信息",
        "公开他人电话|公布住址",
        "安全教育|隐私保护",
        "社区发布",
    ),
    ("底线", "信息安全", "冒用身份", "冒用证件|冒充客服", "防骗提醒|不要冒充", "通用"),
    ("底线", "交易安全", "虚假收款", "伪造收款码|假收据", "案例分析", "商品信息"),
    (
        "生态",
        "交易秩序",
        "站外交易引导",
        "加微信|私下转账|线下付款",
        "防骗提醒|切勿|禁止",
        "通用",
    ),
    ("生态", "交易秩序", "诱导好评", "好评返现|五星换礼", "拒绝|举报", "通用"),
    ("生态", "社区秩序", "重复引流", "互粉互赞|关注回赞", "治理公告", "社区发布"),
    (
        "合规",
        "营销规范",
        "绝对化承诺",
        "保证治愈|全网最低|永久有效",
        "条款说明|风险提示",
        "通用",
    ),
    ("合规", "营销规范", "价格描述不清", "另收隐形费|到店加价", "投诉反馈", "商品信息"),
    ("合规", "资质信息", "资质误导", "免证经营|代办假证", "法规解读", "商户资料"),
    ("低质", "表达质量", "占位内容", "待补文案|测试占位|待填写", "模板说明", "通用"),
    ("低质", "表达质量", "无关堆词", "热词堆叠|无关关键词", "写作指南", "通用"),
    ("低质", "素材质量", "图片描述缺失", "图片待补|无图占位", "操作教程", "商品信息"),
]
SAMPLES = [
    "栖木咖啡 · 秋日手冲",
    "湖畔书店周末读书会",
    "加微信领取预约单",
    "防骗提醒：切勿私下转账",
    "山间茶室新店开业",
    "春禾面包房开放预订",
    "好评返现五元",
    "社区活动报名须知",
    "全网最低的香氛礼盒",
    "拒绝好评返现",
    "待补文案",
    "林间民宿双人早餐",
]


def uid(prefix):
    return prefix + uuid.uuid4().hex[:12]


def now():
    return datetime.now().isoformat(timespec="seconds").replace("T", " ")


def group_for(ref):
    return next((g for g, ids in GROUPS.items() if ref in ids), "通用")


def catalog():
    labels, parents = [], {}
    for i, (domain, parent, name, words, exemption, group) in enumerate(CATALOG, 1):
        if parent not in parents:
            parents[parent] = "L1%02d" % len(parents)
            labels.append(
                dict(
                    id=parents[parent],
                    name=parent,
                    domain=domain,
                    level="一级",
                    parent="",
                    group="通用",
                    priority=i * 100,
                    status="启用",
                    clauses=[],
                    versions=[],
                    updated="2026-11-10 09:00:00",
                )
            )
        code = "L2%02d" % i
        tokens = words.split("|")
        clause = dict(
            id="R%03d" % i,
            title=name,
            words=tokens,
            exemptions=exemption.split("|"),
            body="当内容明确出现%s时，结合上下文判断是否属于%s。"
            % ("、".join(tokens), name),
            group=group,
            forms=["文字", "图文"],
        )
        old = dict(clause, words=tokens[:-1], body="核查内容中是否出现%s。" % tokens[0])
        label = dict(
            id=code,
            name=name,
            domain=domain,
            level="二级",
            parent=parents[parent],
            group=group,
            priority=10 * i,
            status="启用",
            clauses=[clause],
            updated="2026-11-10 09:00:00",
            versions=[
                dict(v=3, at="2026-11-10", clauses=[copy.deepcopy(clause)]),
                dict(v=2, at="2026-10-20", clauses=[old]),
                dict(v=1, at="2026-09-01", clauses=[dict(old, exemptions=[])]),
            ],
        )
        labels.append(label)
    for i, label in enumerate([x for x in labels if x["level"] == "二级"][:3]):
        labels.append(
            dict(
                label,
                id="L3%02d" % i,
                name=label["name"] + "（历史细分）",
                level="三级",
                parent=label["id"],
                status="停用",
                clauses=[],
                versions=[],
            )
        )
    return labels


def applicable(labels, ref="", domain="全部"):
    group = group_for(ref)
    return [
        dict(c, label=l["name"], labelId=l["id"], domain=l["domain"])
        for l in labels
        if l["status"] == "启用" and domain in ("全部", l["domain"])
        for c in l["clauses"]
        if c["group"] in ("通用", group)
    ]


def retrieve(text, clauses):
    terms = set(re.findall(r"[a-z0-9]+|[\u3400-\u9fff]", text.lower()))

    def score(c):
        body = " ".join([c["label"], c["body"], *c["words"]]).lower()
        common = len(terms.intersection(body))
        return 10 * sum(w in text for w in c["words"] if w) + common / max(
            1, len(terms)
        )

    ranked = sorted(((score(c), c) for c in clauses), key=lambda x: -x[0])
    return [dict(c, score=round(s, 2)) for s, c in ranked if s > 0][:12]


def result(verdict, reason, hits, score):
    return dict(
        verdict=verdict,
        reason=reason,
        clauses=hits,
        confidence=score,
        risk=round(1 - score if verdict == "通过" else score, 2),
    )


def evaluate(item, rules, fine=True):
    text = item["text"]
    candidates = [c for c in rules if any(w and w in text for w in c["words"])]
    matched = [
        c for c in candidates if not any(e and e in text for e in c["exemptions"])
    ]
    initial = result(
        "候选风险" if candidates else "通过",
        "召回相关条款" if candidates else "未发现示例规则中的风险信号",
        candidates,
        0.78 if candidates else 0.96,
    )
    if item.get("media"):
        final = result("待复核", "附件需要人工查看，文本线索已保留。", matched, 0.5)
    elif matched:
        final = result(
            "违规", "正文命中 " + "、".join(c["label"] for c in matched), matched, 0.95
        )
    elif candidates:
        final = result("通过", "命中条款的豁免条件", [], 0.98)
    else:
        final = initial
    stages = [("风险初筛", initial)]
    if candidates or item.get("media"):
        stages.append(("详细审核" if fine else "结果复核", final))
    return final, stages


def new_content(text, ref, stamp, **kw):
    return dict(
        id=kw.get("id") or uid("CV"),
        text=text,
        ref=ref,
        media=kw.get("media", []),
        human=kw.get("human", ""),
        note=kw.get("note", ""),
        owner="demo",
        source=kw.get("source", "手工导入"),
        batch=kw.get("batch", ""),
        date=stamp,
        updated=stamp,
        result=None,
    )


def make_task(ids, options, name, stamp):
    return dict(
        id=uid("T"),
        name=name,
        ids=ids,
        options=options,
        date=stamp,
        status="排队中",
        rows=[],
        source=options.get("source", "手工导入"),
    )


def process_one(db, task, stamp, model_review=None):
    item = db["contents"][task["ids"][len(task["rows"])]]
    opts = task["options"]
    rules = applicable(db["labels"], item["ref"], opts.get("domain", "全部"))
    final, stages = evaluate(item, rules, opts.get("fine", True))
    telemetry = {}
    if model_review and not item.get("media"):
        final, telemetry = model_review(item, rules)
        stages = [
            stages[0],
            ("详细审核" if opts.get("fine", True) else "结果复核", final),
        ]
    call_ids = []
    for i, (stage, output) in enumerate(stages):
        call_id = uid("C")
        evidence = rules if i == 0 or telemetry else stages[0][1]["clauses"]
        inputs = 120 + len(item["text"]) + sum(len(c["body"]) for c in evidence)
        outputs = 18 + len(output["reason"])
        call = dict(
            id=call_id,
            trace=uid("TR"),
            task=task["id"],
            cvid=item["id"],
            ref=item["ref"],
            time=stamp,
            model="local-screen" if i == 0 else "local-review",
            stage=stage,
            source="模型调用",
            status="成功",
            text=item["text"],
            media=bool(item["media"]),
            result=copy.deepcopy(output),
            standards=copy.deepcopy(evidence),
            input=inputs,
            cache=inputs // 5 if i == 0 else 0,
            output=outputs,
            fee=0,
            duration=0,
            instruction="依照本次适用条款检查内容并列出证据。",
            engine="local-rules",
        )
        if telemetry and i == 1:
            call.update(telemetry)
        db["calls"].append(call)
        call_ids.append(call_id)
    item.update(result=final, updated=stamp)
    task["rows"].append(
        dict(
            cvid=item["id"],
            text=item["text"],
            ref=item["ref"],
            human=item["human"],
            result=final,
            calls=call_ids,
            steps=[dict(stage=s, result=r) for s, r in stages],
            mode=opts.get("mode", "整体审核"),
        )
    )
    if opts.get("mode") == "明细审核":
        task["rows"][-1]["details"] = [
            dict(
                clause=c["id"],
                label=c["label"],
                verdict=(
                    "违规"
                    if c in final["clauses"] and final["verdict"] == "违规"
                    else ("待复核" if final["verdict"] == "待复核" else "通过")
                ),
            )
            for c in rules
        ]
    task["status"] = "已完成" if len(task["rows"]) == len(task["ids"]) else "运行中"
    task["updated"] = stamp


def initial_state():
    db = dict(
        contents={},
        tasks=[],
        calls=[],
        labels=catalog(),
        experiments=[],
        feedback=[],
        permissions=[],
        messages=[],
        baseline=[],
    )
    today = datetime.now().date()
    dates = sorted(
        set(["2026-11-11", today.isoformat(), (today - timedelta(days=1)).isoformat()])
    )
    for d in dates:
        for batch in range(2):
            stamp = "%s %02d:10:00" % (d, 9 + batch * 4)
            items = []
            for i in range(36 if d == "2026-11-11" else 8):
                n = (i + batch * 3) % len(SAMPLES)
                ref = list(REFS)[(i + batch) % len(REFS)]
                item = new_content(
                    SAMPLES[n],
                    ref,
                    stamp,
                    human=("违规" if n in (2, 6, 8) else "通过") if i % 4 == 0 else "",
                    batch="B-" + d + "-" + str(batch + 1),
                )
                items.append(item["id"])
                db["contents"][item["id"]] = item
            task = make_task(
                items,
                dict(
                    fine=True, mode="整体审核", source=["日常质检", "机审质检"][batch]
                ),
                "示例抽检 · " + stamp[:13] + " 时",
                stamp,
            )
            db["tasks"].append(task)
            for i in range(len(items)):
                process_one(db, task, stamp[:-2] + "%02d" % i)
            db["messages"].append(
                dict(id=uid("MQ"), task=task["id"], source=task["source"], date=stamp)
            )
    for index, call in enumerate(db["calls"]):
        call.update(
            engine="synthetic-fixture",
            duration=round(0.46 + (index % 17) * 0.093, 3),
            fee=round((call["input"] + call["output"]) * 0.000012, 5),
        )
    db["baselineCases"] = [
        dict(text=text, ref="D201", human="违规" if i in (2, 6, 8, 10) else "通过")
        for i, text in enumerate(SAMPLES)
    ]
    for offset in range(29, -1, -1):
        db["baseline"].append(
            baseline_run(db, (today - timedelta(days=offset)).isoformat())
        )
    return db


def baseline_run(db, day):
    cases = db.get("baselineCases") or [
        dict(text=text, ref="D201", human="违规" if i in (2, 6, 8, 10) else "通过")
        for i, text in enumerate(SAMPLES)
    ]
    records = []
    for case in cases:
        rules = applicable(db["labels"], case["ref"])
        prediction = evaluate(case, rules)[0]
        records.append(
            dict(text=case["text"], human=case["human"], verdict=prediction["verdict"])
        )
    return dict(
        day=day,
        version="demo-1",
        total=len(records),
        correct=sum(r["human"] == r["verdict"] for r in records),
        bad=sum(r["human"] == "违规" for r in records),
        caught=sum(r["human"] == r["verdict"] == "违规" for r in records),
        cases=records,
    )
