"""Checks on the sample and the built page that need no browser."""
import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class PageTest(unittest.TestCase):
    def test_sample_follows_the_format_and_tells_the_limit_story(self):
        data = json.loads((ROOT / "page/sample.json").read_text(encoding="utf-8"))
        runs = {r["id"]: r for r in data["runs"]}
        projects = {p["id"] for p in data["projects"]}
        sources = {s["id"] for s in data["sources"]}
        self.assertEqual((data["format"], data["version"]), ("quota-metro", 1))
        self.assertEqual(len(runs), len(data["runs"]))
        for row in data["runs"]:
            self.assertIn(row["project"], projects)
            self.assertIn(row["source"], sources)
            self.assertLess(row["start"], row["end"])
            self.assertTrue(row["caller"] is None or row["caller"] in runs)
        latest = max(data["switches"], key=lambda s: (s["reason"] == "limit", s["at"]))
        limit = data["limits"][latest["limit"]]
        self.assertEqual(limit["source"], latest["from"]["source"])
        self.assertNotEqual(latest["from"]["source"], latest["to"]["source"])
        self.assertTrue(limit["at"] < latest["at"] < limit["resets"])

    def test_every_sample_job_has_a_turkish_name(self):
        data = json.loads((ROOT / "page/sample.json").read_text(encoding="utf-8"))
        names = json.loads((ROOT / "page/sample-tr.json").read_text(encoding="utf-8"))
        self.assertEqual({r["summary"] for r in data["runs"]}, set(names))

    def test_built_page_is_one_file_without_outside_addresses(self):
        subprocess.run([sys.executable, str(ROOT / "build.py")], check=True, stdout=subprocess.DEVNULL)
        page = (ROOT / "dist/index.html").read_text(encoding="utf-8")
        self.assertIn("default-src 'none'", page)
        link = 'href="https://github.com/cmlonder/quota-metro"'
        self.assertEqual(page.count(link), 1)
        page = page.replace(link, "")
        self.assertNotRegex(page, r"""(?:src|href)=["']?(?:https?:)?//""")
        self.assertFalse(re.search(r"\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(", page.split("const SAMPLE=")[0]))
        self.assertNotRegex((ROOT / "page/app.js").read_text(encoding="utf-8") + (ROOT / "page/scene.js").read_text(encoding="utf-8"), r"\b(?:fetch|XMLHttpRequest|WebSocket|sendBeacon)\b")
        self.assertEqual(page.count("</script"), 1)


if __name__ == "__main__":
    unittest.main()
