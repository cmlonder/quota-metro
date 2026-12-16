import contextlib
from datetime import datetime, timezone
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import quota_metro as metro


BASE = datetime(2026, 3, 10, tzinfo=timezone.utc).timestamp()
CWD = "/imaginary/paper-boats"
NOW = BASE + 3 * 86400
QUOTA = "You've hit your 5-hour limit · resets later"


def when(minutes):
    return metro.iso(BASE + minutes * 60)


def claude(minute, model="sail-model", *, cwd=CWD, session="boats", kind="assistant", **fields):
    message = {"model": model, "content": fields.pop("content", [])}
    message.update(fields.pop("message", {}))
    return {"type": kind, "timestamp": when(minute), "cwd": cwd, "sessionId": session,
            "message": message, **fields}


def limit(minute, text=QUOTA, **fields):
    return claude(minute, "<synthetic>", isApiErrorMessage=True, error="rate_limit",
                  content=[{"type": "text", "text": text}], **fields)


def tool(id_, command="", *, name="Bash", **fields):
    return {"type": "tool_use", "id": id_, "name": name,
            "input": {"command": command, **fields}}


def codex(minute, kind, **payload):
    return {"type": kind, "timestamp": when(minute), "payload": payload}


def event(minute, kind, **payload):
    return codex(minute, "event_msg", type=kind, **payload)


class ReaderTest(unittest.TestCase):
    def setUp(self):
        # On Windows the temporary folder lies under AppData, which the reader rightly calls temporary.
        temporary = tempfile.TemporaryDirectory(dir=Path.home() if os.name == "nt" else None)
        self.addCleanup(temporary.cleanup)
        self.home = Path(temporary.name).resolve() / "invention-user"
        self.home.mkdir()
        self.env = {"CLAUDE_CONFIG_DIR": str(self.home / "source-one"),
                    "CODEX_HOME": str(self.home / "source-two")}
        self.claude_root = Path(self.env["CLAUDE_CONFIG_DIR"]) / "projects" / "transcripts"
        self.codex_root = Path(self.env["CODEX_HOME"]) / "sessions" / "dated"

    def jsonl(self, path, *rows):
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("wb") as file:
            for row in rows:
                if isinstance(row, bytes):
                    file.write(row)
                else:
                    file.write(json.dumps(row).encode("utf-8"))
                file.write(b"\n")
        os.utime(path, (NOW, NOW))
        return path

    def cfile(self, name, *rows):
        return self.jsonl(self.claude_root / (name + ".jsonl"), *rows)

    def xfile(self, name, at, *rows, cwd=CWD, source="cli", model="oar-model"):
        return self.jsonl(self.codex_root / (name + ".jsonl"),
                          codex(at, "session_meta", id=name, cwd=cwd, source=source, timestamp=when(at)),
                          codex(at, "turn_context", cwd=cwd, model=model), *rows)

    def collect(self, **options):
        return metro.collect(self.home, NOW, env=self.env, **options)

    def project_names(self, data):
        return {row["id"]: row["name"] for row in data["projects"]}

    def test_claude_deduplication_gaps_and_sidechains(self):
        use = {"input_tokens": 9, "output_tokens": 4, "cache_creation_input_tokens": 3,
               "cache_read_input_tokens": 87}
        shell = tool("tool-one", "git status && gh issue list; python3 -m unittest; npm run build")
        self.cfile("boats",
                   claude(1, message={"id": "message-one", "usage": use}, requestId="stream-one",
                          content=[shell]),
                   claude(1.1, message={"id": "message-one", "usage": {"output_tokens": 8}},
                          requestId="stream-one", content=[shell, tool("tool-two", name="Read")]),
                   claude(2, "<synthetic>", message={"usage": use}),
                   claude(3, "side-model", isSidechain=True),
                   claude(16.1),
                   claude(32),
                   claude(33, "reef-model"),
                   claude(34))
        self.cfile("boats/subagents/nested/paper", claude(2, "paper-model", content=[shell]))
        data = self.collect()
        main = [run for run in data["runs"] if run["kind"] == "main"]
        self.assertEqual([row["start"] for row in main], [when(value) for value in (1, 32, 33, 34)])
        self.assertEqual(main[0]["end"], when(16.1))
        self.assertEqual(main[0]["tokens"], 20)
        self.assertEqual(main[0]["tools"], 2)
        self.assertEqual(main[0]["commands"], {"git": 1, "github": 1, "test": 1, "build": 1})
        self.assertEqual([run["model"] for run in data["runs"] if run["kind"] == "subagent"],
                         ["paper-model", "side-model"])
        self.assertEqual([run["tools"] for run in data["runs"] if run["kind"] == "subagent"], [0, 0])
        self.assertEqual([switch["to"]["model"] for switch in data["switches"]], ["reef-model", "sail-model"])

    def test_codex_cumulative_usage_and_idle_without_context(self):
        def total(minute, tokens, cached):
            return event(minute, "token_count", info={"total_token_usage": {
                "total_tokens": tokens, "cached_input_tokens": cached}})
        self.xfile("oars", 1, total(2, 120, 80), total(3, 160, 90),
                   codex(4, "response_item", type="function_call", name="shell",
                         arguments=json.dumps({"cmd": "npm install; curl https://example.test"})),
                   event(5, "task_complete", error=None), total(6, 160, 90),
                   total(66, 190, 100), total(127, 220, 110), event(128, "turn_aborted"))
        data = self.collect()
        rows = data["runs"]
        self.assertEqual([run["start"] for run in rows], [when(1), when(66), when(127)])
        self.assertEqual([run["tokens"] for run in rows], [70, 20, 20])
        self.assertEqual([run["outcome"] for run in rows], ["done", None, "interrupted"])
        self.assertEqual([run["end"] for run in rows], [when(5), None, when(128)])
        self.assertEqual(rows[0]["commands"], {"package": 1, "web": 1})
        self.xfile("tiny", 160, source={"subagent": {"name": "paper"}})
        self.assertEqual(self.collect()["runs"][-1]["kind"], "subagent")

    def test_codex_uses_pre_window_counters(self):
        def total(minute, tokens, cached):
            return event(minute, "token_count", info={"total_token_usage": {
                "total_tokens": tokens, "cached_input_tokens": cached}})
        self.xfile("old-oars", -20000, total(-19999, 90, 70), total(1, 120, 80))
        run, = self.collect()["runs"]
        self.assertEqual((run["start"], run["tokens"]), (when(1), 20))

    def test_codex_splits_on_model_and_project(self):
        other = "/imaginary/paper-lanterns"
        self.xfile("oars", 1, codex(2, "turn_context", cwd=CWD, model="rope-model"),
                   codex(3, "turn_context", cwd=other, model="rope-model"))
        data = self.collect()
        names = self.project_names(data)
        self.assertEqual([(row["model"], names[row["project"]]) for row in data["runs"]],
                         [("oar-model", "paper-boats"), ("rope-model", "paper-boats"),
                          ("rope-model", "paper-lanterns")])
        self.assertEqual([row["reason"] for row in data["switches"]], ["unknown"])

    def test_claude_limit_variants_dedupe_and_false_positives(self):
        reset = int(BASE + 24 * 60 * 60)
        quota = {"status": "rejected", "rateLimitType": "seven_day", "resetsAt": reset}
        self.cfile("boats", claude(1),
                   limit(2, "Unrecognized local wording", quotaLimits=quota),
                   limit(3, quotaLimits=quota),
                   limit(4, "You've hit your session limit · resets 3:50pm (Somewhere)"),
                   limit(5, "You've reached your invented model limit. Run /usage-credits."),
                   limit(6, f"Claude AI usage limit reached|{reset + 10}"),
                   limit(7, "Usage credits are required for this model.", quotaLimits=quota),
                   limit(8, "The server is overloaded"),
                   claude(9, kind="user", isApiErrorMessage=True, error="rate_limit",
                          content=[{"type": "text", "text": QUOTA}]),
                   claude(10, isApiErrorMessage=True, error="rate_limit",
                          content=[{"type": "tool_result", "content": QUOTA}]),
                   claude(11, content=[{"type": "text", "text": QUOTA}]),
                   limit(12, "You've hit your weekly limit · resets on a later date"),
                   limit(13, f"You've hit your 5-hour limit · resets {reset}"))
        data = self.collect()
        self.assertEqual([(entry["at"], entry["window"], entry["resets"]) for entry in data["limits"]],
                         [(when(2), "weekly", metro.iso(reset)), (when(4), "5h", None),
                          (when(5), "model", None), (when(6), None, metro.iso(reset + 10)),
                          (when(12), "weekly", None), (when(13), "5h", metro.iso(reset))])
        self.assertEqual(data["runs"][0]["outcome"], "limit")
        self.assertEqual(data["limits"][0]["run"], data["runs"][0]["id"])
        self.cfile("resumed", claude(20, session="resumed"), limit(21, session="resumed"),
                   claude(22, session="resumed"))
        self.assertIsNone(self.collect()["runs"][-1]["outcome"])

    def test_codex_limit_variants_and_latest_snapshot(self):
        self.xfile("oars", 1,
                   event(2, "token_count", rate_limits={"primary": {
                       "used_percent": 100, "window_minutes": 45, "resets_at": BASE + 30000}}),
                   event(3, "token_count", rate_limits={
                       "primary": {"used_percent": 99, "window_minutes": 300, "resets_at": BASE + 6000},
                       "secondary": {"used_percent": 100, "window_minutes": 10080, "resets_at": BASE + 9000}}),
                   event(4, "user_message", message="You’ve hit your usage limit"),
                   codex(5, "response_item", type="function_call_output",
                         output="You've hit your usage limit"),
                   event(6, "error", message="Please retry the overloaded server"),
                   event(7, "task_complete", error={"message": "You’ve hit your usage limit. Try again soon."}))
        self.xfile("other", 120, event(121, "error", codex_error_info={"usage_limit_exceeded": {}},
                                      message="No schedule given"), cwd="/imaginary/paper-gliders")
        data = self.collect()
        self.assertEqual([(entry["at"], entry["window"], entry["resets"]) for entry in data["limits"]],
                         [(when(7), "weekly", metro.iso(BASE + 9000)), (when(121), None, None)])
        self.assertEqual([row["outcome"] for row in data["runs"]], ["limit", "limit"])

    def test_cross_source_switch_rules(self):
        cases = [
            ("open limit", QUOTA, None, 35, None, "cli", "limit"),
            ("unknown after fallback", QUOTA, None, 63, None, "cli", "unknown"),
            ("already reset", QUOTA, 4, 5, None, "cli", "unknown"),
            ("work in between", QUOTA, 150, 10, 4, "cli", "unknown"),
            ("model-specific", "You've reached your sail model limit.", None, 10, None, "cli", "unknown"),
            ("without a limit", None, None, 5, None, "cli", "unknown"),
            ("headless with limit", QUOTA, 150, 10, None, "exec", "limit"),
            ("headless without limit", None, None, 10, None, "exec", None),
            ("too late", None, None, 722, None, "cli", None),
        ]
        for number, (label, text, reset, start, resumed, origin, expected) in enumerate(cases):
            with self.subTest(label=label):
                self.env = {"CLAUDE_CONFIG_DIR": str(self.home / f"claude-{number}"),
                            "CODEX_HOME": str(self.home / f"codex-{number}")}
                self.claude_root = Path(self.env["CLAUDE_CONFIG_DIR"]) / "projects" / "transcripts"
                self.codex_root = Path(self.env["CODEX_HOME"]) / "sessions" / "dated"
                cwd = f"/imaginary/paper-town-{number}"
                old = [claude(1, cwd=cwd, session=label)]
                if text:
                    fields = {"quotaLimits": {"status": "rejected", "resetsAt": BASE + reset * 60}} if reset else {}
                    old.append(limit(2, text, cwd=cwd, session=label, **fields))
                if resumed:
                    old.append(claude(resumed, cwd=cwd, session=label))
                self.cfile(f"boats-{number}", *old)
                self.xfile(f"oars-{number}", start, event(start + 0.1, "task_complete", error=None),
                           cwd=cwd, source=origin)
                data = self.collect()
                ids = {key for key, name in self.project_names(data).items() if name == Path(cwd).name}
                switches = [switch for switch in data["switches"] if switch["project"] in ids]
                if expected is None:
                    self.assertEqual(switches, [])
                else:
                    switch, = switches
                    self.assertEqual(switch["reason"], expected)
                    self.assertEqual(switch["at"], when(start))
                    if expected == "limit":
                        self.assertEqual(data["limits"][switch["limit"]]["at"], when(2))
                    else:
                        self.assertIsNone(switch["limit"])

    def test_cross_source_parallelism_and_return_within_thirty_minutes(self):
        self.cfile("boats", claude(1), claude(12))
        self.xfile("oars", 10, event(10.5, "task_complete", error=None))
        self.assertEqual(self.collect()["switches"], [])
        self.cfile("boats", claude(1), claude(40))
        self.assertFalse(any(row["to"]["source"] == "codex" for row in self.collect()["switches"]))
        self.cfile("boats", claude(1), claude(41))
        self.assertTrue(any(row["to"]["source"] == "codex" for row in self.collect()["switches"]))

    def test_switch_from_codex_uses_known_end_or_limit(self):
        self.xfile("oars", 1)
        self.cfile("boats", claude(10))
        self.assertEqual(self.collect()["switches"], [])
        self.xfile("oars", 1, event(2, "error", codex_error_info="usageLimitExceeded"))
        switch, = self.collect()["switches"]
        self.assertEqual((switch["from"]["source"], switch["reason"]), ("codex", "limit"))
        self.xfile("oars", 1, event(2, "task_complete", error=None))
        self.cfile("boats", claude(722))
        switch, = self.collect()["switches"]
        self.assertEqual(switch["reason"], "unknown")
        self.cfile("boats", claude(722.1))
        self.assertEqual(self.collect()["switches"], [])

    def test_model_switch_requires_same_session_and_nearby_work(self):
        self.cfile("boats", claude(1), limit(2, "You've reached your sail model limit."),
                   claude(3, "reef-model"), claude(740, "lake-model"))
        self.cfile("other", claude(741, "another-model", session="other"))
        data = self.collect()
        switch, = data["switches"]
        self.assertEqual((switch["from"]["model"], switch["to"]["model"], switch["reason"]),
                         ("sail-model", "reef-model", "limit"))

    def test_linking_prefers_matching_cwd_and_supports_both_directions(self):
        self.cfile("boats", claude(1, content=[tool("one", "codex exec 'build a boat'", description="Make a boat")]))
        self.xfile("same", 2, cwd=CWD, source="exec")
        self.xfile("closer", 1.2, cwd="/imaginary/paper-farm", source="exec")
        self.cfile("caller", claude(5, session="caller",
                                   content=[tool("one", "codex exec 'make a sail'", description="Make a sail")]))
        self.xfile("temporary", 5.5, cwd="/tmp/paper-scratch", source="exec")
        self.xfile("reverse", 10, codex(10.2, "response_item", type="custom_tool_call",
                                       name="functions__exec_command", input={"cmd": "claude -p 'inspect sail'"}))
        self.cfile("headless", claude(10.5, session="headless", entrypoint="sdk-python"))
        data = self.collect(summaries=True)
        by_start = {row["start"]: row for row in data["runs"]}
        self.assertEqual(by_start[when(1.2)]["kind"], "main")
        for child, parent in ((2, 1), (5.5, 5), (10.5, 10)):
            self.assertEqual(by_start[when(child)]["kind"], "called")
            self.assertEqual(by_start[when(child)]["caller"], by_start[when(parent)]["id"])
            self.assertTrue(by_start[when(child)]["headless"])
        self.assertEqual(by_start[when(5.5)]["project"], by_start[when(5)]["project"])
        self.assertEqual(by_start[when(5.5)]["summary"], "Make a sail")

    def test_link_window_and_ambiguous_cwd(self):
        self.cfile("boats", claude(1, content=[tool("one", "codex exec 'make a sail'")]),
                   claude(5, content=[tool("two", "codex exec 'shape a hull'")]),
                   claude(10, content=[tool("three", "codex exec 'paint the hull'")]))
        for name, at, cwd in (("edge-early", 1 - 2 / 60, CWD), ("edge-late", 6.5, CWD),
                              ("ambiguous-one", 10.5, "/imaginary/paper-hill"),
                              ("ambiguous-two", 11, "/imaginary/paper-park"),
                              ("too-late", 12, CWD)):
            self.xfile(name, at, cwd=cwd, source="exec")
        data = self.collect()
        self.assertEqual([run["start"] for run in data["runs"] if run["kind"] == "called"],
                         [when(1 - 2 / 60), when(6.5)])

    def test_shell_quoting_heredocs_and_nonwork_commands(self):
        command = """echo 'codex exec'; echo "first; claude -p bogus"
cat <<'END-A' <<-END_B
codex exec fake
END-A
\tclaude -p fake
\tEND_B
echo '<<IGNORE'
codex --help; codex login; codex exec --help; claude --version; claude -p --help
# codex exec ignored
cd /imaginary/paper-pier && env COLOR=blue codex -m sail exec 'real'; claude --print 'real'
"""
        resolver = metro.ProjectResolver(self.home)
        counts, calls, _ = metro.shell_details(command, resolver.folder(CWD), resolver, False)
        self.assertEqual(counts["agent"], 2)
        self.assertEqual([call.target for call in calls], ["codex", "claude-code"])
        self.assertEqual([call.cwd.name for call in calls], ["paper-pier", "paper-pier"])

    def test_project_names_and_worktrees(self):
        repo = self.home / "paper-boats"
        (repo / ".git").mkdir(parents=True)
        nested = repo / "paint"
        nested.mkdir()
        worktree = self.home / "paper-branch"
        worktree.mkdir()
        (worktree / ".git").write_text(f"gitdir: {repo / '.git/worktrees/paper-branch'}\n", encoding="utf-8")
        cwds = (str(nested), str(worktree), str(repo / ".claude/worktrees/waves/paint"),
                r"C:\Users\made-up\workspace\paper-gliders", r"D:\Users\invented",
                r"C:\Users\invented\AppData\Local\Temp\paper-box",
                "/imaginary/paper-fields/paper-boats", str(self.home),
                "/tmp/paper-scratch", "")
        for index, cwd in enumerate(cwds):
            self.xfile(f"oars-{index}", index + 1, cwd=cwd)
        data = self.collect()
        names = self.project_names(data)
        self.assertEqual([names[run["project"]] for run in data["runs"]],
                         ["~/paper-boats"] * 3 + ["paper-gliders", "(home folder)", "(temporary folder)",
                          "paper-fields/paper-boats", "(home folder)", "(temporary folder)", None])

    def test_project_inference_requires_three_tools_to_change(self):
        base = self.home / "paper-desk"
        base.mkdir()
        roots = [self.home / name for name in ("paper-boats", "paper-kites")]
        for root in roots:
            (root / ".git").mkdir(parents=True)
            (root / "drawing.txt").write_text("invented", encoding="utf-8")
        first, second = roots
        self.cfile("boats", claude(1, cwd=str(base), content=[
                tool("one", name="Read", file_path=str(first / "drawing.txt")),
                tool("two", f"cd '{first}' && ls"),
                tool("three", name="Read", notebook_path=str(first / "drawing.txt"))]),
            claude(2, cwd=str(base), content=[tool("four", f"cat '{second / 'drawing.txt'}'")]),
            claude(3, cwd=str(base), content=[tool("five", f"ls '{first}'")]),
            claude(4, cwd=str(base), content=[
                tool("six", name="Write", path=str(second / "new-folder" / "new-drawing.txt")),
                tool("seven", f"cat '{second / 'drawing.txt'}'"),
                tool("eight", f"cd '{second}'")]))
        data = self.collect()
        names = self.project_names(data)
        self.assertEqual([(names[run["project"]], run["tools"]) for run in data["runs"]],
                         [("paper-boats", 5), ("paper-kites", 3)])

    def test_summaries_off_by_default_and_hidden_output_bytes(self):
        project = self.home / "paper-boats"
        project.mkdir()
        prompt = f"Draft new hull in {project} for {self.home.name}\nPrivate second line"
        self.cfile("boats", claude(0, cwd=str(project), kind="user", content=prompt),
                   claude(1, cwd=str(project)),
                   {"type": "ai-title", "sessionId": "boats", "aiTitle": "Earlier title"},
                   {"type": "custom-title", "sessionId": "boats", "customTitle": prompt})
        self.xfile("oars", 5,
                   codex(5.1, "response_item", type="message", role="user", content=[
                       {"type": "input_text", "text": "<context>private injected content"},
                       {"type": "input_text", "text": "Later content in that same injected message"}]),
                   event(5.2, "user_message", message="# AGENTS.md\nprivate injected content"),
                   event(5.3, "user_message", message="Polish paper-boats\nSecond line"), cwd=str(project))
        default = self.collect()
        path = self.home / "sample.json"
        metro.write_output(path, default)
        self.assertTrue(all(row["summary"] is None for row in default["runs"]))
        for forbidden in (b"Draft new hull", b"Earlier title", b"Polish", b"Private second line"):
            self.assertNotIn(forbidden, path.read_bytes())
        data = self.collect(hide_projects=True, summaries=True)
        metro.write_output(path, data)
        output = path.read_bytes()
        for forbidden in ("paper-boats", str(project), self.home.name, "private injected content",
                          "Private second line", "Later content", "Earlier title"):
            self.assertNotIn(forbidden.encode("utf-8"), output)
        self.assertEqual([row["summary"] for row in data["runs"]],
                         ["Draft new hull in [project] for [removed]", "Polish [project]"])
        self.assertEqual(data["projects"], [{"id": "p1", "name": "Project 1"}])

    def test_hidden_projects_rank_by_activity_and_unknown_stays_null(self):
        self.xfile("one", 1, cwd="/imaginary/paper-boats")
        self.xfile("two", 2, cwd="/imaginary/paper-kites")
        self.xfile("three", 3, cwd="/imaginary/paper-kites")
        for index in range(4, 7):
            self.xfile(str(index), index, cwd="")
        data = self.collect(hide_projects=True)
        names = self.project_names(data)
        self.assertEqual([names[run["project"]] for run in data["runs"]],
                         ["Project 2", "Project 1", "Project 1", None, None, None])

    def test_cleanup(self):
        cleaner = metro.SummaryCleaner(metro.ProjectResolver(self.home), [], False, "ink-person")
        prefixes = ("sk-", "ghp_", "github_pat_", "AIza", "AKIA", "xoxb-", "glpat-", "hf_", "npm_")
        secrets = [prefix + "invented" for prefix in prefixes]
        secrets += ["eyJ" + "Paper" + "." + "Boat" + "." + "Sail",
                    "Bearer " + "invented", "api_key=" + "'invented with spaces'",
                    '"api_token": ' + '"invented"', "paper@example.test",
                    "https://example.test/search?shape=" + "invented",
                    "https://" + "invented@ex" + "ample.test/", "+44 (555) 123-4567",
                    "GB00 " + "PAPR 0000 0000 0000 00", "k7" * 13]
        for secret in secrets:
            with self.subTest(secret=secret):
                self.assertEqual(cleaner.clean(f"Do  {secret}  now"), "Do [removed] now")
        self.assertEqual(cleaner.clean(r"ink-person /Users/invented/boat /home/invented/pier C:\Users\invented\sail"),
                         r"[removed] ~/boat ~/pier ~\sail")
        self.assertEqual(cleaner.clean("x" * 112 + " " + "ghp_" + "invented" * 10),
                         ("x" * 112 + " [removed]")[:120])

    def test_damage_mtime_and_oversized_lines(self):
        old = self.cfile("old", claude(1))
        os.utime(old, (BASE - 9 * 86400, BASE - 9 * 86400))
        self.cfile("boats", b"not JSON", b'{"broken":}', b'{"broken":"\xff"}', b"[]",
                   b"x" * 10000, claude(2))
        self.jsonl(self.codex_root / "broken.jsonl", b'{"unclosed":',
                   codex(3, "turn_context", model="oar-model", cwd=CWD),
                   event(4, "task_complete", error=None))
        with patch.object(metro, "MAX_LINE", 1000):
            data = self.collect()
        self.assertEqual([(row["files"], row["badLines"], row["runs"]) for row in data["coverage"]],
                         [(1, 5, 1), (1, 2, 1)])
        self.assertEqual([row["start"] for row in data["runs"]], [when(2), when(3)])

    def test_tty_progress(self):
        self.cfile("boats", claude(1))
        stream = io.StringIO()
        with patch.object(stream, "isatty", return_value=True), contextlib.redirect_stderr(stream):
            self.collect()
        self.assertIn("Reading Claude Code records", stream.getvalue())

    def test_cli_missing_source_and_overwrite_refusal(self):
        output = self.home / "metro.json"
        args = ["--output", str(output)]
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch.object(Path, "home", return_value=self.home), patch.dict(os.environ, self.env), \
                patch.object(metro.time, "time", return_value=NOW), \
                contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            self.assertEqual(metro.main(args), 1)
            self.assertIn("folders found", stderr.getvalue())
            self.assertFalse(output.exists())
            self.cfile("boats", claude(1))
            untouched = b'{"other":true}\n'
            output.write_bytes(untouched)
            self.assertEqual(metro.main(args), 1)
            self.assertEqual(output.read_bytes(), untouched)
            self.assertIn("Refusing to overwrite", stderr.getvalue())
            output.write_text('{"format":"quota-metro","version":1}', encoding="utf-8")
            self.assertEqual(metro.main(args), 0)
            self.assertEqual(json.loads(output.read_text(encoding="utf-8"))["format"], "quota-metro")
            self.assertIn("Nothing was sent anywhere.", stdout.getvalue())
            self.assertIn(str(output), stdout.getvalue())

    def test_atomic_output_preserves_existing_file_on_replace_error(self):
        output = self.home / "metro.json"
        data = self.collect()
        metro.write_output(output, data)
        original = output.read_bytes()
        data["options"]["days"] = 1
        with patch.object(metro.os, "replace", side_effect=OSError("invented replacement failure")):
            with self.assertRaises(OSError):
                metro.write_output(output, data)
        self.assertEqual(output.read_bytes(), original)
        self.assertEqual(list(self.home.glob(".quota-metro-*.tmp")), [])

    def test_format_fields_references_and_order(self):
        self.cfile("boats", claude(1), limit(2))
        self.xfile("oars", 5, event(6, "task_complete", error=None))
        data = self.collect()
        fields = {
            "options": "days projectNames summaries",
            "sources": "id name", "projects": "id name",
            "runs": "id project thread source model start end kind caller headless tokens tools commands outcome summary",
            "limits": "source project at window resets run", "switches": "project at from to reason limit run",
            "coverage": "source files runs projectKnown modelKnown endKnown badLines found",
        }
        self.assertEqual(set(data), {"format", "version", "generated", "from", "to", *fields})
        self.assertEqual((data["format"], data["version"]), ("quota-metro", 1))
        for group, names in fields.items():
            rows = data[group] if isinstance(data[group], list) else [data[group]]
            self.assertTrue(rows, group)
            for row in rows:
                self.assertEqual(set(row), set(names.split()), group)
                for field in ("start", "end", "at", "resets"):
                    if row.get(field) is not None:
                        self.assertTrue(row[field].endswith("Z"))
        self.assertEqual([run["id"] for run in data["runs"]], ["r1", "r2"])
        self.assertEqual([run["start"] for run in data["runs"]], sorted(run["start"] for run in data["runs"]))
        self.assertEqual(data["limits"][0]["run"], "r1")
        self.assertEqual(data["switches"][0]["run"], "r2")
        self.assertEqual(data["switches"][0]["limit"], 0)
        for key in ("from", "to"):
            self.assertEqual(set(data["switches"][0][key]), {"source", "model"})
        for entry in data["coverage"]:
            self.assertEqual((entry["projectKnown"], entry["modelKnown"], entry["endKnown"]), (1, 1, 1))

    def test_a_session_that_visits_a_temporary_folder_keeps_its_project(self):
        self.cfile("boats", claude(1), claude(2, cwd="/tmp/fold-trial"), claude(3, cwd=str(self.home)), claude(4))
        data = self.collect()
        self.assertEqual([len(data["runs"]), list(self.project_names(data).values())], [1, ["paper-boats"]])

    def test_temporary_folders_and_settings_folders_are_one_project_each(self):
        for index, cwd in enumerate(("/tmp/one", "/tmp/two", str(self.home / ".claude/notes"), str(self.home))):
            self.cfile(f"s{index}", claude(index, cwd=cwd, session=f"s{index}"))
        self.assertEqual(sorted(self.project_names(self.collect()).values()), ["(home folder)", "(temporary folder)"])

    def test_plain_subfolders_join_their_project_but_not_a_shelf_of_repositories(self):
        shelf = self.home / "shelf"
        (shelf / "tidepool/.git").mkdir(parents=True)
        (shelf / "notes/drafts").mkdir(parents=True)
        for index, folder in enumerate((shelf, shelf / "tidepool", shelf / "notes", shelf / "notes/drafts")):
            self.cfile(f"s{index}", claude(index, cwd=str(folder), session=f"s{index}"))
        self.assertEqual(sorted(self.project_names(self.collect()).values()), ["notes", "shelf", "tidepool"])

    def test_an_address_in_a_folder_name_is_removed(self):
        self.cfile("boats", claude(1, cwd="/imaginary/Drive-robin@example.test/My Drive"),
                   claude(2, cwd="/imaginary/other/My Drive", session="other"))
        self.assertNotIn("robin", json.dumps(self.collect()))

    def test_runs_in_a_sessions_scratch_folder_were_sent_by_that_session(self):
        scratch = "/tmp/claude-501/shelf/boats/scratchpad"
        self.cfile("boats", claude(1, content=[tool("t", f"sh {scratch}/send-all.sh")]))
        self.cfile("other", claude(1, session="other", content=[tool("u", f"ls {scratch}; ls {scratch}/a")]))
        for index in range(3):
            self.xfile(f"oar{index}", 5 + index, event(6 + index, "task_complete"), cwd=scratch + "/job", source="exec")
        data = self.collect()
        owner = next(run["id"] for run in data["runs"] if run["commands"].get("script"))
        sent = [run for run in data["runs"] if run["source"] == "codex"]
        self.assertEqual([(run["kind"], run["caller"]) for run in sent], [("called", owner)] * 3)
        self.assertEqual({run["project"] for run in data["runs"]}, {sent[0]["project"]})

    def test_labels_that_look_like_keys_or_addresses_are_left_out(self):
        self.cfile("boats", claude(1, "vendor/robin@example.test/sk-fakeFixture123", cwd="C:/work/boats"),
                   claude(2, cwd="C:/Users/robin/sk-fakeProject123", session="b"),
                   claude(3, cwd="C:/work/other/sk-fakeProject123", session="c"))
        for hidden in (False, True):
            data = self.collect(hide_projects=hidden)
            self.assertNotRegex(json.dumps(data), "robin|fake")
            self.assertIsNone(data["runs"][0]["model"])

    def test_an_error_that_only_mentions_a_limit_is_not_a_limit(self):
        self.xfile("oars", 1, event(2, "error", codex_error_info={"other": "Invalid usage_limit setting"},
                                    message="Invalid configuration"))
        self.cfile("boats", claude(3))
        data = self.collect()
        self.assertEqual((data["limits"], data["runs"][0]["outcome"]), ([], "error"))
        self.assertNotIn("limit", [row["reason"] for row in data["switches"]])

    def test_a_weekly_limit_in_other_words_is_weekly(self):
        self.cfile("boats", claude(1), limit(2, "You've reached your weekly limit."))
        self.xfile("oars", 3)
        data = self.collect()
        self.assertEqual([row["window"] for row in data["limits"]], ["weekly"])
        self.assertEqual([row["reason"] for row in data["switches"]], ["limit"])

    def test_hidden_names_include_folders_that_joined_a_project(self):
        self.cfile("boats", claude(1, cwd="C:/work/paper-boats"))
        self.cfile("quiet", {"type": "custom-title", "customTitle": "Plan quiet-acquisition", "sessionId": "q"},
                   claude(2, cwd="C:/work/paper-boats/quiet-acquisition", session="q"))
        data = self.collect(hide_projects=True, summaries=True)
        self.assertEqual(len(data["projects"]), 1)
        self.assertIn("Plan [project]", [run["summary"] for run in data["runs"]])

    def test_a_mention_of_a_scratch_folder_hours_earlier_is_no_link(self):
        scratch = "/tmp/claude-501/shelf/actual-owner/scratchpad"
        self.cfile("reader", claude(1, session="reader", content=[tool("t", "ls " + scratch)]))
        self.xfile("oars", 181, event(182, "task_complete"), cwd=scratch, source="exec")
        run = self.collect()["runs"][-1]
        self.assertEqual((run["kind"], run["caller"]), ("main", None))

    def test_work_before_the_first_project_stays_in_the_home_folder(self):
        self.cfile("boats", claude(1, cwd=str(self.home)), claude(35))
        data = self.collect()
        names = self.project_names(data)
        self.assertEqual([names[run["project"]] for run in data["runs"]], ["(home folder)", "paper-boats"])

    def test_windows_relative_paths_keep_their_backslashes(self):
        cwd = metro.recorded_path("C:\\work")
        resolver = metro.ProjectResolver(self.home)
        for command in ("cd repo\\app && codex exec review", 'cd "repo\\app" && codex exec review'):
            _, calls, _ = metro.shell_details(command, cwd, resolver, False)
            self.assertEqual(str(calls[0].cwd), "C:\\work\\repo\\app")


class ModelNameTest(unittest.TestCase):
    def test_a_model_path_never_shows_its_folders(self):
        for value, expected in (
                ("claude-opus-5-5", "claude-opus-5-5"), ("vendor/model-a", "vendor/model-a"),
                ("/Users/robin/models/boat.gguf", "boat.gguf"), ("C:\\Users\\robin\\boat.gguf", "boat.gguf"),
                ("~/models/boat/", "boat"), ("", None), (None, None), ({"a": 1}, None)):
            self.assertEqual(metro.model_name(value), expected)

    def test_more_key_prefixes_are_removed_from_summaries(self):
        for prefix in ("sk_" + "live_", "gh" + "o_", "gs" + "k_", "AS" + "IA"):
            self.assertIsNotNone(metro.SECRETS.search("use " + prefix + "abc123"))

if __name__ == "__main__":
    unittest.main()
