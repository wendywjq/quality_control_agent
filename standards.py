"""Read the published standards snapshot independently of mutable review jobs."""

import difflib
import gzip
import json
import re
import zipfile
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent / "standards"


@lru_cache(1)
def catalog():
    return json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))


@lru_cache(1)
def labels_by_id():
    return {item["id"]: item for item in catalog()["labels"]}


@lru_cache(128)
def entry(label_id, name):
    label = labels_by_id()[label_id]
    with zipfile.ZipFile(ROOT / label["bundle"]) as archive:
        return json.loads(archive.read(f"{label_id}/{name}.json"))


def readable(record):
    if not record:
        return ""
    if record.get("rawText"):
        return record["rawText"]
    content = record.get("content") or {}
    return "\n\n".join(str(v) for v in content.values() if v)


@lru_cache(1)
def search_index():
    index = []
    for label in catalog()["labels"]:
        current = entry(label["id"], "current")
        text = "\n".join(
            [
                label["code"],
                label["name"],
                label["parentName"],
                current.get("routeSummary", "") or "",
                readable(current),
                "\n".join(
                    str(c.get("clauseId", "")) for c in current.get("ruleCards", [])
                ),
            ]
        )
        index.append((label["id"], text.casefold()))
    return index


def search(q):
    q = q.casefold().strip()
    return [i for i, text in search_index() if q in text]


def differences(old, current):
    # Source material IDs and sync timestamps can change without a textual revision.
    def comparable(text):
        text = re.sub(r"〔图片待解析:img-[a-f0-9]+〕", "〔标准图片〕", text)
        return re.sub(
            r"(?im)^([ \t]*updatedTime[：:]\s*)\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}",
            r"\1",
            text,
        )

    old, current = comparable(old), comparable(current)
    if old == current:
        return {"added": [], "removed": [], "coarse": False}
    # Cap worst-case quadratic work for lengthy CJK documents with repeated clauses.
    # Original strings remain available independently of this display calculation.
    tokens = lambda t: re.findall(r"[A-Za-z0-9_]+|[\u3400-\u9fff]+|[^\w\s]|\s+", t)
    before, after = tokens(old), tokens(current)
    coarse = len(before) * len(after) > 4_000_000
    if coarse:
        before, after = old.splitlines(keepends=True), current.splitlines(keepends=True)
    if len(before) * len(after) > 4_000_000:
        return {
            "added": [current] if current else [],
            "removed": [old] if old else [],
            "coarse": True,
        }
    added, removed = [], []
    for op, a, b, c, d in difflib.SequenceMatcher(
        None, before, after, autojunk=coarse
    ).get_opcodes():
        if op in ("replace", "insert"):
            chunk = "".join(after[c:d])
            if chunk.strip():
                added.append(chunk)
        if op in ("replace", "delete"):
            chunk = "".join(before[a:b])
            if chunk.strip():
                removed.append(chunk)
    return dict(added=added, removed=removed, coarse=coarse)


def detail(label_id, version=None):
    label = labels_by_id()[label_id]
    current = entry(label_id, "current")
    versions = entry(label_id, "versions")
    current_no = current.get("versionNo")
    if version is None:
        selected = next((v for v in versions if v["versionNo"] != current_no), None)
    else:
        selected = next((v for v in versions if v["versionNo"] == version), None)
        if selected is None:
            raise KeyError("version")
    old = entry(label_id, "texts")[selected["record"]] if selected else None
    return dict(
        label=label,
        current=current,
        versions=versions,
        selected=selected,
        historical=old,
        diff=differences(readable(old), readable(current)) if old else None,
    )


@lru_cache(1)
def scopes():
    return json.loads(gzip.decompress((ROOT / "scopes.json.gz").read_bytes()))


@lru_cache(1)
def scope_directory():
    data = scopes()
    return {
        "groups": data["groups"],
        "refs": {
            k: {
                field: r[field]
                for field in (
                    "referId",
                    "referName",
                    "accessGroupNames",
                    "contentForm",
                    "businessType",
                )
            }
            for k, r in data["refs"].items()
        },
    }


def query_terms(q):
    terms = set(re.findall(r"[a-z0-9_]+", q))
    for word in re.findall(r"[\u3400-\u9fff]+", q):
        terms.update(word[n : n + 2] for n in range(max(1, len(word) - 1)))
    return terms


def scene(q):
    """Rank local standard matches using literal terms and Chinese character pairs."""
    q = q.casefold().strip()[:500]
    if not q:
        return []
    terms = query_terms(q)
    hits = []
    for label_id, text in search_index():
        matched = [word for word in terms if word in text]
        exact = q in text
        if matched or exact:
            label = labels_by_id()[label_id]
            rank = (
                50 * exact
                + 4 * sum(word in label["name"] for word in matched)
                + 2 * sum(word in label["summary"] for word in matched)
                + len(matched)
            )
            hits.append((rank, label_id))
    return [i for score, i in sorted(hits, reverse=True)]


def knowledge(q, refer_id=""):
    """Retrieve the current original clauses within the selected Ref policy."""
    q = str(q).strip()
    ref = str(refer_id or "").strip()
    policy = scopes()["refs"].get(ref) if ref else None
    if ref and not policy:
        raise ValueError("标准快照中没有此 Ref ID")
    governed = {}
    if policy and not policy["usesGlobalActiveStandards"]:
        for row in policy["governedLabelCodes"]:
            governed.setdefault(row["labelCode"], []).append(row)
    results = []
    tokens = query_terms(q[:500].casefold())
    for label_id in scene(q):
        label = labels_by_id()[label_id]
        if not label["hasStandard"]:
            continue
        if (
            policy
            and not policy["usesGlobalActiveStandards"]
            and not any(
                (not r.get("secondaryLabel") or r["secondaryLabel"] == label["name"])
                and (
                    not r.get("primaryLabel")
                    or r["primaryLabel"] == label["parentName"]
                )
                for r in governed.get(label["code"], [])
            )
        ):
            continue
        clauses = []
        for card in entry(label_id, "current").get("ruleCards", []):
            groups = card.get("accessGroupNames") or []
            if (
                policy
                and groups
                and "通用" not in groups
                and not set(groups).intersection(policy["accessGroupNames"])
            ):
                continue
            body = card.get("makeTag") or card.get("rawText") or ""
            text = (
                card["clauseId"]
                + " "
                + body
                + " "
                + (card.get("keywordDefinitionsText") or "")
            ).casefold()
            score = sum(term in text for term in tokens)
            clauses.append((score, card["clauseId"], body))
        if not clauses:
            continue
        _, clause_id, body = max(clauses, key=lambda item: item[0])
        results.append(
            dict(
                labelId=label_id,
                name=label["name"],
                summary=label["summary"],
                clauseId=clause_id,
                body=body,
            )
        )
        if len(results) == 8:
            break
    return {"matches": results}
