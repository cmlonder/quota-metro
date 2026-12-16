"""Builds page/sample.json. Every name, time and job in it is invented."""
import json
from datetime import datetime, timedelta
from pathlib import Path

OPUS, SONNET, SOL, TERRA = "claude-opus-5-5", "claude-sonnet-5-5", "gpt-6.2-sol", "gpt-6.1-terra"
LAST = datetime(2026, 3, 12)  # a Thursday
PROJECTS = ["paper-boats", "tidepool", "lantern-cms", "moss-radio"]
runs, limits, switches = [], [], []


def z(day, clock):
    hours, minutes = map(int, clock.split(":"))
    return (LAST - timedelta(days=day) + timedelta(hours=hours, minutes=minutes)).isoformat() + "Z"


def run(key, project, day, start, end, model, summary, kind="main", caller=None, outcome=None, tokens=0, thread=None, **commands):
    source = "claude-code" if model.startswith("claude") else "codex"
    if source == "codex" and outcome is None:
        outcome = "done"
    runs.append({"key": key, "project": f"p{PROJECTS.index(project) + 1}", "source": source, "model": model, "thread": thread or key,
                 "start": z(day, start), "end": z(day, end), "kind": kind, "caller": caller,
                 "headless": kind == "called", "tokens": tokens * 1000,
                 "tools": sum(commands.values()) * 2, "commands": commands, "outcome": outcome, "summary": summary})


def limit(source, project, day, at, window, resets, key):
    limits.append({"source": source, "project": f"p{PROJECTS.index(project) + 1}", "at": z(day, at),
                   "window": window, "resets": resets, "run": key})
    return len(limits) - 1


def switch(old, new, reason="unknown", index=None):
    a, b = (next(r for r in runs if r["key"] == key) for key in (old, new))
    switches.append({"project": b["project"], "at": b["start"], "from": {k: a[k] for k in ("source", "model")},
                     "to": {k: b[k] for k in ("source", "model")}, "reason": reason, "limit": index, "run": new})


# Today: the limit story, with a few threads side by side.
CREASE, CATALOGUE = "Build the crease solver", "Draw the boat catalogue"
run("a1", "paper-boats", 0, "09:12", "10:47", OPUS, CREASE, tokens=412, thread="crease", files=31, git=6, test=4)
run("a2", "paper-boats", 0, "09:58", "10:21", SOL, "Write tests for the crease solver", "called", "a1", tokens=96, test=11, files=14)
run("a12", "paper-boats", 0, "09:40", "11:25", SONNET, CATALOGUE, tokens=214, thread="catalogue", files=26, build=4, git=3)
run("a13", "paper-boats", 0, "10:35", "11:05", SONNET, "Collect names for twelve boats", "subagent", "a12", tokens=38, thread="catalogue", web=9)
run("a3", "paper-boats", 0, "11:20", "13:34", OPUS, CREASE, outcome="limit", tokens=688, thread="crease", files=52, test=17, git=9, build=5)
run("a4", "paper-boats", 0, "12:05", "12:31", SONNET, "Look up how paper thickness changes a fold", "subagent", "a3", tokens=74, thread="crease", web=6, files=3)
run("a14", "paper-boats", 0, "11:50", "12:40", TERRA, "Make the canvas faster on old phones", tokens=122, files=19, test=6, git=2)
i = limit("claude-code", "paper-boats", 0, "13:34", "5h", z(0, "16:00"), "a3")
run("a5", "paper-boats", 0, "13:41", "15:52", SOL, "Finish the canvas wiring from the handover note", tokens=301, files=38, test=12, build=7, git=5)
switch("a3", "a5", "limit", i)
run("a6", "paper-boats", 0, "16:08", "17:25", OPUS, "Review the canvas change and merge it", tokens=233, git=12, test=6, files=18)
switch("a5", "a6")
run("a15", "paper-boats", 0, "16:20", "17:10", SONNET, CATALOGUE, tokens=131, thread="catalogue", files=14, git=4)
run("b1", "tidepool", 0, "10:05", "11:02", SONNET, "Fix the tide table on small screens", tokens=158, files=20, test=5, git=4)
run("b5", "tidepool", 0, "10:50", "12:15", TERRA, "Redraw the tide icons", tokens=87, files=12, script=3)
run("c1", "lantern-cms", 0, "14:20", "15:10", SOL, "Update the image upload form", tokens=119, files=16, build=4, git=3)
run("c5", "lantern-cms", 0, "09:30", "10:40", SONNET, "Write the release notes", tokens=92, files=9, git=8)
run("c6", "lantern-cms", 0, "14:35", "16:30", SOL, "Move old drafts to the new editor", tokens=240, files=33, script=6, test=4)
run("d7", "moss-radio", 0, "11:05", "12:50", SONNET, "Offline mode for saved stations", tokens=203, files=24, test=9, git=4)
run("d8", "moss-radio", 0, "11:40", "12:05", TERRA, "Review the offline cache", "called", "d7", tokens=52, files=10, git=2)
run("d9", "moss-radio", 0, "16:40", "17:35", SOL, "Sleep timer", tokens=98, files=13, test=3)
# Yesterday: waited for the reset.
run("a7", "paper-boats", 1, "13:02", "14:26", OPUS, CATALOGUE, outcome="limit", tokens=506, thread="catalogue", files=29, git=5)
limit("claude-code", "paper-boats", 1, "14:26", "5h", z(1, "17:00"), "a7")
run("a8", "paper-boats", 1, "17:04", "18:40", OPUS, CATALOGUE, tokens=377, thread="catalogue", files=33, build=6, git=7)
run("d1", "moss-radio", 1, "09:30", "11:15", SONNET, "Station search with typo tolerance", tokens=264, files=27, test=14, git=5)
run("d2", "moss-radio", 1, "10:10", "10:34", TERRA, "Review the search ranking change", "called", "d1", tokens=61, files=12, git=2)
run("d3", "moss-radio", 1, "10:41", "10:58", TERRA, "Check the ranking fix again", "called", "d1", tokens=44, files=9, test=3)
# Earlier days.
run("c2", "lantern-cms", 2, "09:15", "12:20", SOL, "Move pages to the new editor", outcome="limit", tokens=733, files=61, build=11, test=9, git=8)
i = limit("codex", "lantern-cms", 2, "12:20", "weekly", z(1, "08:00"), "c2")
run("c3", "lantern-cms", 2, "12:37", "14:55", SONNET, "Carry on with the editor move", tokens=398, files=47, test=10, git=6)
switch("c2", "c3", "limit", i)
run("b2", "tidepool", 2, "15:30", "16:45", SONNET, "Moon phase widget", tokens=187, files=22, git=4)
run("a9", "paper-boats", 3, "10:00", "12:10", OPUS, "Choose the drawing library", tokens=295, web=14, files=19)
run("a10", "paper-boats", 3, "10:40", "11:05", SONNET, "Compare three drawing libraries", "subagent", "a9", tokens=88, web=11)
run("d4", "moss-radio", 3, "13:20", "15:05", SOL, "Background playback", tokens=244, files=30, build=8, test=5)
run("b3", "tidepool", 4, "11:10", "12:00", SONNET, "Harbour list import", tokens=142, script=7, files=15)
run("c4", "lantern-cms", 5, "09:40", "11:30", SOL, "Fix broken redirects", tokens=205, files=26, test=8, git=5)
run("d5", "moss-radio", 5, "14:00", "15:20", OPUS, "Build the favourites list", tokens=231, thread="fav", files=18)
run("d6", "moss-radio", 5, "15:26", "16:30", SONNET, "Build the favourites list", tokens=176, thread="fav", files=24, test=7, git=4)
switch("d5", "d6")
run("a11", "paper-boats", 6, "10:20", "11:45", OPUS, "Set up the project", tokens=164, package=5, files=21, git=6)
run("b4", "tidepool", 6, "16:00", "17:10", SONNET, "Colour the depth map", tokens=151, files=17, build=3)

runs.sort(key=lambda r: r["start"])
ids = {r["key"]: f"r{n}" for n, r in enumerate(runs, 1)}
threads = {}
for r in runs:
    r["thread"] = threads.setdefault(r["thread"], f"t{len(threads) + 1}")
for r in runs:
    r["id"] = ids[r.pop("key")]
    r["caller"] = ids.get(r["caller"])
order = sorted(range(len(limits)), key=lambda n: limits[n]["at"])
for row in limits:
    row["run"] = ids[row["run"]]
for row in switches:
    row["run"] = ids[row["run"]]
    row["limit"] = None if row["limit"] is None else order.index(row["limit"])
data = {
    "format": "quota-metro", "version": 1, "generated": z(0, "18:00"), "from": z(7, "18:00"), "to": z(0, "18:00"),
    "options": {"days": 7, "projectNames": True, "summaries": True},
    "sources": [{"id": "claude-code", "name": "Claude Code"}, {"id": "codex", "name": "Codex"}],
    "projects": [{"id": f"p{n}", "name": name} for n, name in enumerate(PROJECTS, 1)],
    "runs": runs, "limits": [limits[n] for n in order], "switches": sorted(switches, key=lambda s: s["at"]),
    "coverage": [{"source": s, "found": True, "files": n, "runs": n, "projectKnown": n, "modelKnown": n,
                  "endKnown": n, "badLines": 0}
                 for s in ("claude-code", "codex") for n in [sum(r["source"] == s for r in runs)]],
}
Path(__file__).with_name("sample.json").write_text(json.dumps(data, indent=1) + "\n", encoding="utf-8")
