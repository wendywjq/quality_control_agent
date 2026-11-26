import json
import unittest

import standards
from server import review_marks


class StandardsTest(unittest.TestCase):
    def test_snapshot_index(self):
        labels = standards.catalog()["labels"]
        self.assertEqual(len(labels), 553)
        self.assertEqual(sum(l["versionCount"] for l in labels), 5980)
        self.assertEqual(len({l["id"] for l in labels}), len(labels))
        repeated = [l for l in labels if l["code"] == "23297"]
        self.assertEqual(len(repeated), 2)
        self.assertNotEqual(repeated[0]["parentId"], repeated[1]["parentId"])

    def test_original_versions_remain_independently_readable(self):
        label = next(l for l in standards.catalog()["labels"] if l["code"] == "23550")
        recent = standards.detail(label["id"], 23)
        self.assertEqual(recent["current"]["versionNo"], 24)
        self.assertNotEqual(
            recent["current"]["rawText"], recent["historical"]["rawText"]
        )
        self.assertEqual(recent["diff"]["added"], [])
        first = standards.detail(label["id"], 1)
        self.assertEqual(first["selected"]["versionNo"], 1)
        self.assertTrue(first["historical"]["rawText"])
        with self.assertRaises(KeyError):
            standards.detail(label["id"], 999)

    def test_search_and_scope(self):
        self.assertIn(21, standards.search("高徳扫街榜"))
        self.assertIn(21, standards.scene("三方平台水印"))
        policy = standards.scopes()["refs"]["10861"]
        self.assertEqual(policy["coverage"]["matchedCodeCount"], 62)
        self.assertEqual(policy["coverage"]["unmatchedCodeCount"], 6)
        self.assertEqual(len(standards.scope_directory()["refs"]), 528)

    def test_review_import_validates_whole_batch(self):
        db = {"contents": {"CV1": {"human": "通过"}}}
        row = {"cv_id": "CV1", "复核判定": "违规", "复核二级标准": "友商平台"}
        with self.assertRaises(ValueError):
            review_marks(db, json.dumps([row, dict(row, cv_id="missing")]), True)
        self.assertEqual(db["contents"]["CV1"]["human"], "通过")
        review_marks(db, json.dumps([row]), True)
        self.assertEqual(db["contents"]["CV1"]["reviewSecondary"], "友商平台")
