"""Start the single-user review workbench with python3 server.py."""

import argparse
import base64
import csv
import hashlib
import io
import json
import mimetypes
import os
import secrets
import sqlite3
import threading
import time
import zipfile
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import standards

from engine import (
    DOMAINS,
    GROUPS,
    REFS,
    applicable,
    baseline_run,
    evaluate,
    initial_state,
    make_task,
    new_content,
    now,
    process_one,
    retrieve,
    uid,
)

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
DATA = Path(os.environ.get("QC_DATA_DIR", ROOT / ".data"))
lock = threading.RLock()
wake = threading.Event()


def connection():
    DATA.mkdir(parents=True, exist_ok=True)
    return sqlite3.connect(DATA / "workspace.db", timeout=20)


def transaction(fn, write=True):
    with lock, closing(connection()) as con, con:
        if write:
            con.execute("begin immediate")
        raw = con.execute("select body from workspace where id=1").fetchone()[0]
        db = json.loads(raw)
        value = fn(db)
        if write:
            con.execute(
                "update workspace set body=? where id=1",
                (json.dumps(db, ensure_ascii=False),),
            )
        return value


def init():
    with closing(connection()) as con, con:
        con.execute(
            "create table if not exists workspace (id integer primary key, body text not null)"
        )
        if not con.execute("select 1 from workspace").fetchone():
            db = initial_state()
            label = next(l for l in db["labels"] if l["name"] == "站外交易引导")
            experiment(
                db,
                dict(
                    name="示例 · 引导交易规则比对",
                    mode="修改风险规则",
                    label=label["id"],
                    words="加微信,私下转账,线下付款,预约单",
                    body="结合预约单语境识别引导交易。",
                    ids=list(db["contents"])[:12],
                ),
            )
            con.execute(
                "insert into workspace values (1,?)",
                (json.dumps(db, ensure_ascii=False),),
            )


def worker():
    last_day = ""
    while True:
        stamp = now()
        day = stamp[:10]
        if stamp[11:16] >= "05:00" and day != last_day:

            def ensure_baseline(db):
                if not db["baseline"] or db["baseline"][-1]["day"] != day:
                    db["baseline"] = (db["baseline"] + [baseline_run(db, day)])[-30:]

            transaction(ensure_baseline)
            last_day = day
        pending = transaction(
            lambda d: next(
                (t["id"] for t in d["tasks"] if t["status"] in ("排队中", "运行中")),
                None,
            ),
            False,
        )
        if not pending:
            wake.wait(2)
            wake.clear()
            continue

        def snapshot(db):
            task = next(t for t in db["tasks"] if t["id"] == pending)
            item = db["contents"][task["ids"][len(task["rows"])]]
            return (
                dict(labels=db["labels"], contents={item["id"]: item}, calls=[]),
                task,
            )

        working, task = transaction(snapshot, False)
        index = len(task["rows"])
        item = next(iter(working["contents"].values()))
        stamp = now()
        try:
            from model import review

            process_one(
                working,
                task,
                stamp,
                review if os.environ.get("QC_OLLAMA_MODEL") else None,
            )

            def save(db):
                current = next(t for t in db["tasks"] if t["id"] == pending)
                if len(current["rows"]) != index:
                    return
                current.update(rows=task["rows"], updated=stamp, status=task["status"])
                db["calls"].extend(working["calls"])
                db["contents"][item["id"]].update(result=item["result"], updated=stamp)

            transaction(save)
        except Exception as exc:
            reason = "调用超时" if isinstance(exc, TimeoutError) else "处理异常"

            def fail(db):
                current = next(t for t in db["tasks"] if t["id"] == pending)
                current.update(status="失败", updated=stamp, error=reason)
                db["calls"].append(
                    dict(
                        id=uid("C"),
                        trace=uid("TR"),
                        task=pending,
                        cvid=item["id"],
                        ref=item["ref"],
                        time=stamp,
                        model=os.environ.get("QC_OLLAMA_MODEL", "local-review"),
                        stage="详细审核",
                        source="内容失败",
                        status="失败",
                        text=item["text"],
                        media=bool(item["media"]),
                        standards=applicable(
                            db["labels"],
                            item["ref"],
                            current["options"].get("domain", "全部"),
                        ),
                        result=dict(
                            verdict="待复核",
                            reason=reason,
                            clauses=[],
                            confidence=0,
                            risk=0,
                        ),
                        instruction="按适用标准判断内容。",
                        input=0,
                        output=0,
                        cache=0,
                        duration=0,
                        fee=0,
                        engine=(
                            "ollama"
                            if os.environ.get("QC_OLLAMA_MODEL")
                            else "local-rules"
                        ),
                        error=reason,
                    )
                )

            transaction(fail)
        time.sleep(0.08)


def require(value, msg):
    if not value:
        raise ValueError(msg)


def add_task(db, ids, p):
    ids = list(dict.fromkeys(ids))
    require(ids and all(i in db["contents"] for i in ids), "请选择有效内容")
    require(len(ids) <= 500, "每批最多 500 条")
    options = {k: p[k] for k in ("fine", "mode", "domain", "source") if k in p}
    task = make_task(ids, options, str(p.get("name") or "批量审核")[:100], now())
    db["tasks"].insert(0, task)
    db["messages"].insert(
        0, dict(id=uid("MQ"), task=task["id"], source=task["source"], date=task["date"])
    )
    wake.set()
    return {"id": task["id"]}


def import_rows(db, p):
    rows = p.get("rows", [])
    require(isinstance(rows, list) and 0 < len(rows) <= 500, "请导入 1 至 500 条内容")
    batch = uid("B")
    ids = []
    for row in rows:
        cvid = str(row.get("id", "")).strip()
        text = str(row.get("text", "")).strip()
        media = row.get("media", [])
        existing = db["contents"].get(cvid)
        if existing and not text and not media:
            if row.get("human"):
                require(row["human"] in ("违规", "通过", "待复核"), "人工结论无效")
                existing.update(
                    human=row["human"], note=str(row.get("note", "")), updated=now()
                )
            ids.append(cvid)
            continue
        require(text or media, "仅提供 CVID 时，必须能在本地内容库查到该内容")
        require(
            len(text) <= 12000 and isinstance(media, list) and len(media) <= 12,
            "正文或附件超过限制",
        )
        require(not existing, "CVID 已存在，请仅提交编号复用原内容")
        for m in media:
            require(
                isinstance(m, dict)
                and m.get("kind") in ("图片", "视频")
                and isinstance(m.get("url"), str),
                "附件格式不正确",
            )
            u = urlparse(m["url"])
            local = (
                m["url"].startswith("/media/")
                and (DATA / "media" / Path(u.path).name).is_file()
            )
            require(
                local or (u.scheme in ("http", "https") and u.hostname), "附件地址无效"
            )
        human = str(row.get("human", ""))
        require(human in ("", "通过", "违规", "待复核"), "人工结论无效")
        item = new_content(
            text,
            str(row.get("ref", "")).strip(),
            now(),
            id=cvid,
            human=human,
            note=str(row.get("note", "")),
            media=media,
            batch=batch,
            source=p.get("source", "手工导入"),
        )
        item["reportReason"] = str(row.get("reportReason", ""))
        db["contents"][item["id"]] = item
        ids.append(item["id"])
    return dict(
        ids=ids, batch=batch, task=add_task(db, ids, p)["id"] if p.get("run") else None
    )


def experiment(db, p):
    mode = p.get("mode", "修改风险规则")
    require(mode in ("修改风险规则", "增删风险规则", "单规则试跑"), "测试模式无效")
    label = next((l for l in db["labels"] if l["id"] == p.get("label")), None)
    original = next(iter(label["clauses"]), None) if label else None
    require(
        original or mode == "单规则试跑" or p.get("change") == "新增", "请选择标准条款"
    )
    body = str(p.get("body", "")).strip()
    remove = mode == "增删风险规则" and p.get("change") == "删除"
    require(body or remove, "请输入完整测试规则")
    words = [
        w.strip()
        for w in str(p.get("words", "")).replace("，", ",").split(",")
        if w.strip()
    ]
    words = words or (original["words"] if original else [])
    require(words or remove, "请填写用于本地匹配的关键词")
    exc = [
        w.strip()
        for w in str(p.get("exemptions", "")).replace("，", ",").split(",")
        if w.strip()
    ]
    draft = dict(
        id="EXP-R",
        label=label["name"] if label else "临时规则",
        labelId=label["id"] if label else "",
        domain=label["domain"] if label else "生态",
        body=body,
        title="实验规则",
        group="通用",
        forms=["文字", "图文"],
        words=words,
        exemptions=exc or (original["exemptions"] if original else []),
    )
    ids = list(dict.fromkeys(p.get("ids") or []))
    require(
        0 < len(ids) <= 500 and all(i in db["contents"] for i in ids),
        "请选择 1 至 500 条有效样本",
    )
    rows = []
    for cvid in ids:
        item = db["contents"][cvid]
        rules = applicable(db["labels"], item["ref"])
        old = [c for c in rules if c["labelId"] == p.get("label")]
        baseline = old if mode == "单规则试跑" else rules
        proposed = [] if mode == "单规则试跑" else list(rules)
        if mode == "修改风险规则" or remove:
            proposed = [c for c in proposed if c["labelId"] != p.get("label")]
        if not remove and (old or not original or mode != "修改风险规则"):
            proposed.append(draft)
        rows.append(
            dict(
                cvid=cvid,
                text=item["text"],
                before=evaluate(item, baseline)[0],
                after=evaluate(item, proposed)[0],
            )
        )
    obj = dict(
        id=uid("E"),
        name=str(p.get("name") or mode),
        mode=mode,
        date=now(),
        status="已完成",
        rows=rows,
        draft=draft,
        change=p.get("change", ""),
    )
    db["experiments"].insert(0, obj)
    return {"id": obj["id"]}


def review_marks(db, raw, apply=False):
    require(
        isinstance(raw, str) and 0 < len(raw) <= 2_000_000, "请提供有效的 CSV 或 JSON"
    )
    raw = raw.lstrip("\ufeff").strip()
    if raw.startswith(("[", "{")):
        rows = json.loads(raw)
        if isinstance(rows, dict):
            rows = rows.get("rows", [rows])
    else:
        rows = list(csv.DictReader(io.StringIO(raw)))
    require(isinstance(rows, list) and 0 < len(rows) <= 500, "每次可导入 1 至 500 条")
    normalized = []
    seen = set()
    for row in rows:
        require(isinstance(row, dict), "复核记录格式无效")
        keys = ("cv_id", "复核判定", "复核一级标准", "复核二级标准")
        item = {key: str(row.get(key) or "").strip() for key in keys}
        cvid = item["cv_id"]
        require(
            cvid in db["contents"] and cvid not in seen, "CVID 重复或本地内容库无此记录"
        )
        require(item["复核判定"] in ("通过", "违规"), "复核判定应为通过或违规")
        seen.add(cvid)
        normalized.append(item)
    if apply:
        for item in normalized:
            c = db["contents"][item["cv_id"]]
            c.update(
                human=item["复核判定"],
                reviewPrimary=item["复核一级标准"],
                reviewSecondary=item["复核二级标准"],
                updated=now(),
            )
    return {"rows": normalized}


def dispatch(db, action, p):
    if action in ("preview-marks", "import-marks"):
        return review_marks(db, p.get("raw"), action == "import-marks")
    if action == "issue-token":
        value = secrets.token_urlsafe(32)
        record = dict(
            id=uid("K"), date=now(), digest=hashlib.sha256(value.encode()).hexdigest()
        )
        db.setdefault("agent_tokens", []).append(record)
        return {"id": record["id"], "value": value}
    if action == "revoke-token":
        db["agent_tokens"] = [
            r for r in db.get("agent_tokens", []) if r["id"] != p.get("id")
        ]
        return {"ok": True}
    if action == "import":
        return import_rows(db, p)
    if action == "tasks":
        return add_task(db, p.get("ids", []), p)
    if action == "experiments":
        return experiment(db, p)
    if action == "retry":
        task = next((t for t in db["tasks"] if t["id"] == p.get("id")), None)
        require(task and task["status"] == "失败", "只能重试失败任务")
        task.update(status="排队中", error="")
        wake.set()
        return {"id": task["id"]}
    if action == "search":
        rules = applicable(db["labels"], p.get("ref", ""), p.get("domain", "全部"))
        if p.get("allGroups"):
            rules = [
                dict(c, label=l["name"], labelId=l["id"], domain=l["domain"])
                for l in db["labels"]
                for c in l["clauses"]
            ]
        matches = retrieve(str(p.get("q", "")), rules)
        return dict(matches=matches)
    if action == "human":
        c = db["contents"].get(p.get("id"))
        require(
            c and p.get("human") in ("通过", "违规", "待复核"), "标注内容或结论无效"
        )
        c.update(human=p["human"], note=str(p.get("note", "")), updated=now())
        return {"id": c["id"]}
    if action == "feedback" or action == "permissions":
        value = str(p.get("text", "")).strip()
        require(0 < len(value) <= 2000, "请填写 1 至 2000 字")
        db[action].insert(0, dict(id=uid("F"), text=value, date=now(), status="待处理"))
        return {"ok": True}
    raise ValueError("未知操作")


def parse_sheet(data, filename):
    if filename.lower().endswith(".xlsx"):
        import openpyxl

        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            require(
                sum(i.file_size for i in archive.infolist()) < 30 * 1024 * 1024,
                "表格解压后过大",
            )
        book = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        try:
            from itertools import islice

            rows = list(islice(book.active.values, 502))
        finally:
            book.close()
    elif filename.lower().endswith(".xls"):
        import xlrd

        sheet = xlrd.open_workbook(file_contents=data).sheet_by_index(0)
        rows = [sheet.row_values(i) for i in range(min(sheet.nrows, 502))]
    else:
        from itertools import islice

        rows = list(islice(csv.reader(io.StringIO(data.decode("utf-8-sig"))), 502))
    require(1 < len(rows) <= 501, "文件必须包含表头和 1 至 500 行")
    keys = {
        "cvid": "id",
        "cv_id": "id",
        "refid": "ref",
        "referid": "ref",
        "ref_id": "ref",
        "内容": "text",
        "正文": "text",
        "text": "text",
        "人工结论": "human",
        "人工备注": "note",
        "举报理由": "reportReason",
        "human": "human",
        "note": "note",
        "image": "图片",
        "图片": "图片",
        "video": "视频",
        "视频": "视频",
    }
    headers = [keys.get(str(k).strip().lower()) for k in rows[0]]
    require(
        any(k in headers for k in ("id", "text", "图片", "视频")),
        "缺少 CVID、正文或媒体列",
    )
    output = []
    for row in rows[1:]:
        fields = {
            k: str(v).strip()
            for k, v in zip(headers, row)
            if k and v is not None and str(v).strip()
        }
        if not fields:
            continue
        media = [
            dict(kind=k, url=url.strip())
            for k in ("图片", "视频")
            for url in fields.pop(k, "").splitlines()
            if url.strip()
        ]
        output.append(dict(fields, media=media))
    return output


class Handler(BaseHTTPRequestHandler):
    def send_body(self, status, data, kind):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def reply(self, value, status=200):
        self.send_body(
            status,
            json.dumps(value, ensure_ascii=False).encode(),
            "application/json; charset=utf-8",
        )

    def agent_allowed(self):
        header = self.headers.get("Authorization", "")
        if not header.startswith("Bearer "):
            return False
        digest = hashlib.sha256(header[7:].encode()).hexdigest()
        return transaction(
            lambda db: any(
                secrets.compare_digest(t["digest"], digest)
                for t in db.get("agent_tokens", [])
            ),
            False,
        )

    def do_GET(self):
        if not self.local_host():
            return self.send_error(403)
        path = urlparse(self.path).path
        if path.startswith("/api/standards/"):
            query = parse_qs(urlparse(self.path).query)
            try:
                if path == "/api/standards/catalog":
                    return self.reply(standards.catalog())
                if path == "/api/standards/search":
                    return self.reply(standards.search(query.get("q", [""])[0]))
                if path == "/api/standards/scene":
                    return self.reply(standards.scene(query.get("q", [""])[0]))
                if path == "/api/standards/scopes":
                    return self.reply(standards.scope_directory())
                if path.startswith("/api/standards/scopes/"):
                    return self.reply(
                        standards.scopes()["refs"][path.rsplit("/", 1)[-1]]
                    )
                if path.startswith("/api/standards/detail/"):
                    label_id = int(path.rsplit("/", 1)[-1])
                    version = int(query["version"][0]) if "version" in query else None
                    detail = standards.detail(label_id, version)
                    images = DATA / "standard-images.json"
                    if images.exists():
                        detail["images"] = json.loads(images.read_bytes()).get(
                            str(label_id), {}
                        )
                    return self.reply(detail)
            except (KeyError, ValueError):
                return self.reply({"error": "未找到该标签或历史版本"}, 404)
            except (OSError, zipfile.BadZipFile):
                return self.reply({"error": "无法读取标准快照"}, 503)
            return self.send_error(404)
        if path.startswith("/agent/v1/"):
            if not self.agent_allowed():
                return self.reply({"error": "需要有效的本地 Agent 令牌"}, 401)
            if path.startswith("/agent/v1/task/"):
                tid = path.rsplit("/", 1)[-1]
                task = transaction(
                    lambda db: next((t for t in db["tasks"] if t["id"] == tid), None),
                    False,
                )
                return self.reply(task or {"error": "任务不存在"}, 200 if task else 404)
            return self.send_error(404)
        if path == "/api/state":

            def summary(db):
                return dict(
                    {k: v for k, v in db.items() if k != "agent_tokens"},
                    tokens=[
                        {"id": t["id"], "date": t["date"]}
                        for t in db.get("agent_tokens", [])
                    ],
                    calls=[
                        {
                            k: v
                            for k, v in c.items()
                            if k not in ("standards", "instruction")
                        }
                        for c in db["calls"]
                    ],
                    groups=GROUPS,
                    refs=REFS,
                    domains=DOMAINS,
                )

            return self.reply(transaction(summary, False))
        if path.startswith("/api/call/"):
            record = transaction(
                lambda db: next(
                    (c for c in db["calls"] if c["id"] == path.split("/")[-1]), None
                ),
                False,
            )
            return self.reply(record or {"error": "找不到调用"}, 200 if record else 404)
        base = DATA / "media" if path.startswith("/media/") else WEB
        name = (
            path[7:] if path.startswith("/media/") else path.lstrip("/") or "index.html"
        )
        file = (base / name).resolve()
        if base.resolve() not in file.parents or not file.is_file():
            return self.send_error(404)
        self.send_body(
            200,
            file.read_bytes(),
            mimetypes.guess_type(file.name)[0] or "application/octet-stream",
        )

    def local_host(self):
        return self.headers.get("Host", "").split(":")[0].lower() in (
            "127.0.0.1",
            "localhost",
        )

    def do_POST(self):
        try:
            require(self.local_host(), "请求主机无效")
            origin = self.headers.get("Origin")
            require(
                not origin or urlparse(origin).netloc == self.headers.get("Host"),
                "请求来源无效",
            )
            require(
                self.headers.get_content_type() == "application/json", "需要 JSON 请求"
            )
            size = int(self.headers.get("Content-Length", 0))
            require(0 < size < 22 * 1024 * 1024, "上传内容过大")
            p = json.loads(self.rfile.read(size))
            require(isinstance(p, dict), "需要 JSON 对象")
            if self.path == "/agent/v1/import":
                if not self.agent_allowed():
                    return self.reply({"error": "需要有效的本地 Agent 令牌"}, 401)
                return self.reply(
                    transaction(
                        lambda db: import_rows(db, dict(p, source="个人 Agent"))
                    )
                )
            require(self.path.startswith("/api/"), "请求无效")
            action = self.path[5:]
            if action == "standard-knowledge":
                return self.reply(standards.knowledge(p.get("q", ""), p.get("ref", "")))
            if action in ("file", "sheet"):
                data = base64.b64decode(p["data"], validate=True)
                if action == "sheet":
                    return self.reply({"rows": parse_sheet(data, p["name"])})
                allowed = {
                    "image/png": ".png",
                    "image/jpeg": ".jpg",
                    "image/webp": ".webp",
                    "image/gif": ".gif",
                    "video/mp4": ".mp4",
                    "video/webm": ".webm",
                }
                ext = allowed.get(p.get("type"))
                require(
                    ext and 0 < len(data) <= 14 * 1024 * 1024,
                    "附件格式无效或大小超过 14 MiB",
                )
                key = hashlib.sha256(data).hexdigest() + ext
                folder = DATA / "media"
                folder.mkdir(exist_ok=True)
                with lock:
                    if not (folder / key).exists():
                        (folder / key).write_bytes(data)
                return self.reply(
                    dict(
                        url="/media/" + key,
                        kind="视频" if ext in (".mp4", ".webm") else "图片",
                    )
                )
            self.reply(
                transaction(
                    lambda db: dispatch(db, action, p),
                    action not in ("search", "preview-marks"),
                )
            )
        except ImportError:
            self.reply(
                {
                    "error": "Excel 依赖尚未安装，请运行 pip install -r requirements.txt 或使用 CSV。"
                },
                400,
            )
        except (
            ValueError,
            KeyError,
            TypeError,
            OSError,
            zipfile.BadZipFile,
            IndexError,
        ) as e:
            self.reply({"error": str(e)}, 400)
        except Exception:
            self.reply({"error": "无法解析请求或文件格式，请检查输入。"}, 400)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    init()
    threading.Thread(target=worker, daemon=True).start()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print("http://127.0.0.1:%d" % server.server_port, flush=True)
    server.serve_forever()
