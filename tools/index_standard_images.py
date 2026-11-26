"""Index source image references from authorized ARK standard JSON exports."""

import argparse
import json
import os
import re
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]


def references(version):
    source = (version.get("standardRuleCards") or {}).get("source") or {}
    items = (source.get("imageMaterials") or {}).get("items") or []
    result = {}
    for item in items:
        key = item.get("imageId", "")
        if not re.fullmatch(r"img-[a-f0-9]+", key):
            continue
        for attr in ("data-origin", "data-src", "src", "data-small"):
            url = urlsplit((item.get("urls") or {}).get(attr) or "")
            if url.hostname == "mss-shon.vip.sankuai.com" and re.fullmatch(
                r"/prevention-default/[A-Za-z0-9._/-]+", url.path
            ):
                result[key] = "https://" + url.hostname + url.path
                break
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "files",
        type=Path,
        nargs="+",
        help="GET /api/labels/{id}/standard response JSON files",
    )
    args = parser.parse_args()
    directory = Path(os.environ.get("QC_DATA_DIR", ROOT / ".data"))
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / "standard-images.json"
    images = json.loads(target.read_bytes()) if target.exists() else {}
    for file in args.files:
        payload = json.loads(file.read_bytes())
        if "data" in payload:
            payload = payload["data"]
        standard = payload["standard"]
        version = standard["latestVersion"]
        label_id = (
            version.get("labelId")
            or standard.get("labelId")
            or payload.get("label", {}).get("id")
        )
        if not label_id:
            raise ValueError(f"Missing label record ID in {file}")
        images[str(int(label_id))] = references(version)
    with tempfile.NamedTemporaryFile(
        dir=directory, delete=False, mode="w", encoding="utf-8"
    ) as out:
        json.dump(images, out, ensure_ascii=False)
    Path(out.name).replace(target)


if __name__ == "__main__":
    main()
