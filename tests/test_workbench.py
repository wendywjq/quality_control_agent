import csv
import io
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch

from engine import applicable, catalog, evaluate
from model import review
from server import parse_sheet

ROOT = Path(__file__).resolve().parents[1]


class Workbench(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.start()

    def start(self):
        env = dict(os.environ, QC_DATA_DIR=self.folder.name)
        env.pop("QC_OLLAMA_MODEL", None)
        self.process = subprocess.Popen(
            [sys.executable, "-u", str(ROOT / "server.py"), "--port", "0"],
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            env=env,
        )
        self.base = self.process.stdout.readline().strip()
        self.assertTrue(self.base.startswith("http://127.0.0.1:"))

    def stop(self):
        self.process.terminate()
        self.process.wait(5)
        self.process.stdout.close()

    def tearDown(self):
        self.stop()
        self.folder.cleanup()

    def api(self, path, body=None):
        request = Request(
            self.base + "/api/" + path,
            data=None if body is None else json.dumps(body).encode(),
            headers={"Content-Type": "application/json"},
        )
        with urlopen(request, timeout=10) as response:
            return json.load(response)

    def completed(self, task_id):
        for _ in range(100):
            state = self.api("state")
            task = next(t for t in state["tasks"] if t["id"] == task_id)
            if task["status"] == "已完成":
                return state, task
            time.sleep(0.08)
        self.fail("Task never finished")

    def test_trial_calls_snapshot_and_manual_label(self):
        data = self.api(
            "import",
            dict(
                rows=[dict(text="防骗提醒：切勿私下转账", ref="D201")],
                run=True,
                mode="明细审核",
            ),
        )
        state, task = self.completed(data["task"])
        row = task["rows"][0]
        self.assertEqual(row["result"]["verdict"], "通过")
        self.assertEqual(len(row["calls"]), 2)
        self.assertTrue(row["details"])
        call = self.api("call/" + row["calls"][-1])
        self.assertIn("私下转账", call["standards"][0]["words"])
        self.api("human", dict(id=row["cvid"], human="违规", note="人工复核"))
        state = self.api("state")
        self.assertEqual(state["contents"][row["cvid"]]["human"], "违规")
        self.assertEqual(
            next(t for t in state["tasks"] if t["id"] == task["id"])["rows"][0][
                "human"
            ],
            "",
        )
        self.assertEqual(
            sum(
                c["time"].startswith("2026-11-11")
                for c in state["calls"]
                if c["task"] != task["id"]
            ),
            108,
        )

    def test_import_rolls_back_and_resumes_after_restart(self):
        with self.assertRaises(HTTPError):
            self.api(
                "import",
                dict(
                    rows=[
                        dict(id="atomic-check", text="合法样本"),
                        dict(id="missing-content"),
                    ]
                ),
            )
        self.assertNotIn("atomic-check", self.api("state")["contents"])
        data = self.api(
            "import",
            dict(
                rows=[dict(text="加微信领取预约单 " + str(i)) for i in range(12)],
                run=True,
            ),
        )
        self.stop()
        self.start()
        state, task = self.completed(data["task"])
        self.assertEqual(len(task["rows"]), 12)
        calls = [c for c in state["calls"] if c["task"] == task["id"]]
        self.assertEqual(len(calls), 24)
        self.assertEqual(len({(c["cvid"], c["stage"]) for c in calls}), 24)

    def test_agent_token_lifecycle(self):
        token = self.api("issue-token", {})
        state = self.api("state")
        self.assertNotIn("agent_tokens", state)
        self.assertNotIn(token["value"], json.dumps(state))
        request = Request(
            self.base + "/agent/v1/import",
            data=json.dumps({"rows": [{"text": "Agent 样本"}], "run": True}).encode(),
            headers={
                "Content-Type": "application/json",
                "Authorization": "Bearer " + token["value"],
            },
        )
        with urlopen(request) as response:
            task_id = json.load(response)["task"]
        self.completed(task_id)
        detail = Request(
            self.base + "/agent/v1/task/" + task_id,
            headers={"Authorization": "Bearer " + token["value"]},
        )
        with urlopen(detail) as response:
            self.assertEqual(json.load(response)["source"], "个人 Agent")
        self.api("revoke-token", {"id": token["id"]})
        with self.assertRaises(HTTPError) as denied:
            urlopen(detail)
        self.assertEqual(denied.exception.code, 401)

    def test_isolated_experiment_and_lookup(self):
        data = self.api("import", dict(rows=[dict(text="领预约单")]))
        before = self.api("state")
        label = next(l for l in before["labels"] if l["name"] == "站外交易引导")
        experiment = self.api(
            "experiments",
            dict(
                mode="修改风险规则",
                label=label["id"],
                words="预约单",
                body="检查预约单",
                ids=data["ids"],
            ),
        )
        state = self.api("state")
        row = next(e for e in state["experiments"] if e["id"] == experiment["id"])[
            "rows"
        ][0]
        self.assertEqual(
            [row["before"]["verdict"], row["after"]["verdict"]], ["通过", "违规"]
        )
        self.assertEqual(before["labels"], state["labels"])
        self.assertEqual(before["calls"], state["calls"])
        self.assertEqual(
            self.api("search", dict(q="私下转账", ref="D201"))["matches"][0]["labelId"],
            label["id"],
        )


class Inputs(unittest.TestCase):
    def test_csv_multiline_and_scope(self):
        out = io.StringIO()
        w = csv.writer(out)
        w.writerow(["CV_ID", "ReferId", "正文", "人工结论"])
        w.writerow(["", "D201", "正文,\n第二行", "通过"])
        rows = parse_sheet(out.getvalue().encode("utf-8-sig"), "样例.csv")
        self.assertEqual(rows[0]["text"], "正文,\n第二行")
        rules = applicable(catalog(), "D101")
        self.assertFalse(any(c["group"] == "商品信息" for c in rules))
        result, _ = evaluate({"text": "", "media": [{"kind": "视频"}]}, rules)
        self.assertEqual(result["verdict"], "待复核")

    def test_ollama_contract(self):
        rules = applicable(catalog(), "D201")

        def fake_response(req, timeout):
            payload = json.loads(req.data)
            self.assertFalse(payload["stream"])
            self.assertEqual(req.full_url, "http://127.0.0.1:11434/api/chat")
            response = dict(
                message=dict(
                    content=json.dumps(
                        dict(
                            verdict="通过",
                            reason="常规内容",
                            confidence=0.98,
                            risk=0.02,
                            clauseIds=[],
                        )
                    )
                ),
                prompt_eval_count=42,
                eval_count=12,
                prompt_eval_cached_count=8,
            )
            return io.BytesIO(json.dumps(response).encode())

        with (
            patch.dict(os.environ, QC_OLLAMA_MODEL="test-model"),
            patch("model.urlopen", side_effect=fake_response),
        ):
            res, meta = review(dict(text="示例"), rules)
        self.assertEqual(res["verdict"], "通过")
        self.assertEqual((meta["input"], meta["cache"], meta["output"]), (42, 8, 12))

    def test_xlsx(self):
        try:
            from openpyxl import Workbook
        except ImportError:
            self.skipTest("Excel extras not installed")
        wb = Workbook()
        wb.active.append(["正文", "ReferId"])
        wb.active.append(["周末书展", "D201"])
        b = io.BytesIO()
        wb.save(b)
        wb.close()
        self.assertEqual(parse_sheet(b.getvalue(), "example.xlsx")[0]["ref"], "D201")


if __name__ == "__main__":
    unittest.main()
