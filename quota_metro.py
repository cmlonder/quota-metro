"""Build a Quota Metro file from local Claude Code and Codex session records."""

import argparse
from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
import getpass
from itertools import chain
import json
import math
import ntpath
import os
from pathlib import Path, PurePosixPath, PureWindowsPath
import posixpath
import re
import shlex
import stat
import sys
import tempfile
import time
from typing import NamedTuple, Optional


VERSION = 1
MAX_LINE = 32 * 1024 * 1024
HOUR = 3600
UTC = timezone.utc
FRACTION = re.compile(r"[.,](\d+)(?=\+|-)")


def mapping(value):
    return value if isinstance(value, dict) else {}


def array(value):
    return value if isinstance(value, list) else []


def string(value):
    return value if isinstance(value, str) else ""


def count(value):
    return value if type(value) is int and value >= 0 else None


def timestamp(value):
    try:
        if type(value) in (int, float):
            seconds = float(value)
        elif isinstance(value, str):
            normalized = value[:-1] + "+00:00" if value.endswith("Z") else value
            normalized = FRACTION.sub(lambda match: "." + match[1][:6].ljust(6, "0"), normalized)
            parsed = datetime.fromisoformat(normalized)
            if parsed.tzinfo is None:
                return None
            seconds = parsed.timestamp()
        else:
            return None
        return seconds if math.isfinite(seconds) and -62135596800 <= seconds < 253402300799 else None
    except (ValueError, OverflowError, OSError):
        return None


def iso(value):
    if value is None:
        return None
    return datetime.fromtimestamp(value, UTC).isoformat().replace("+00:00", "Z")


def model_name(value):
    """A local model can be recorded as a file path. Keep only its last part."""
    value = string(value).strip()
    if "\\" in value or value.startswith(("/", "~", "file:")):
        value = re.split(r"[/\\]", value.rstrip("/\\"))[-1]
    # A label that looks like a key or an address is not a model name.
    return None if LABEL_SECRETS.search(value) else value[:120] or None


def epoch(value):
    if isinstance(value, str) and value.isascii() and value.isdigit() and len(value) <= 12:
        value = int(value)
    return timestamp(value)


WINDOWS_PATH = re.compile(r"^(?:[A-Za-z]:[/\\]|[/\\]{2}[^/\\]+[/\\][^/\\]+)")


def recorded_path(value):
    if not value or "\x00" in value:
        return None
    if WINDOWS_PATH.match(value):
        return PureWindowsPath(ntpath.normpath(value))
    if value.startswith("/"):
        return PurePosixPath(posixpath.normpath(value))
    return None


class ProjectResolver:
    def __init__(self, home):
        self.home = recorded_path(str(home.resolve()))
        self.local_temp = recorded_path(tempfile.gettempdir())
        self.temporary_project = PurePosixPath("/tmp")
        self.roots = {}
        self.folders = {}

    def folder(self, value):
        if value in self.folders:
            return self.folders[value]
        original = value
        if value == "~" or value.startswith(("~/", "~\\")):
            value = str(self.home) + value[1:]
        folder = recorded_path(value)
        if folder:
            parts = tuple(part.casefold() for part in folder.parts)
            for index in range(1, len(parts) - 2):
                if parts[index:index + 2] == (".claude", "worktrees"):
                    folder = type(folder)(*folder.parts[:index])
                    break
            if type(folder) is type(self.home):
                try:
                    folder = recorded_path(str(Path(str(folder)).resolve()))
                except (OSError, RuntimeError, ValueError):
                    pass
        if folder is not None:
            self.folders[original] = folder
        return folder

    def git_root(self, folder, allow_missing=False):
        if folder is None or type(folder) is not type(self.home):
            return None
        key = folder, allow_missing
        if key not in self.roots:
            self.roots[key] = self.find_git_root(folder, allow_missing)
        return self.roots[key]

    def find_git_root(self, folder, allow_missing):
        path = Path(str(folder))
        try:
            if not path.is_dir():
                if not allow_missing and not path.is_file():
                    return None
                path = path.parent
            for candidate in (path, *path.parents):
                marker = candidate / ".git"
                if marker.is_dir():
                    return recorded_path(str(candidate))
                if marker.is_file():
                    try:
                        with marker.open(encoding="utf-8") as file:
                            line = file.readline(8192).strip()
                        if line.startswith("gitdir:"):
                            target = (candidate / line[7:].strip()).resolve()
                            for parent in target.parents:
                                if parent.name == "worktrees" and parent.parent.name == ".git":
                                    return recorded_path(str(parent.parent.parent))
                    except (OSError, RuntimeError, UnicodeError, ValueError):
                        pass
                    return recorded_path(str(candidate))
        except (OSError, ValueError):
            pass
        return None

    def home_folder(self, folder):
        if folder is None:
            return False
        parts = folder.parts
        return (folder == self.home
                or isinstance(folder, PureWindowsPath) and len(parts) == 3 and parts[1].casefold() == "users"
                or isinstance(folder, PurePosixPath) and
                (len(parts) == 3 and parts[1] in ("Users", "home") or parts == ("/", "root")))

    def settings_folder(self, folder):
        """Agents keep notes and settings in hidden folders at home. Those are not projects."""
        if folder is None or type(folder) is not type(self.home) or not folder.is_relative_to(self.home):
            return False
        parts = folder.relative_to(self.home).parts
        if not parts or parts[:2] in (("Library", "CloudStorage"), ("Library", "Mobile Documents")):
            return False
        return (parts[0] in (".claude", ".codex", "Library", "AppData") or
                                parts[0].startswith(".") and self.git_root(folder) is None)

    def temporary(self, folder):
        if folder is None:
            return False
        parts = tuple(part.casefold() for part in folder.parts)
        if isinstance(folder, PureWindowsPath):
            return (parts[1:2] in (("temp",), ("tmp",)) or parts[1:3] == ("windows", "temp") or
                    any(parts[i:i + 3] == ("appdata", "local", "temp") for i in range(len(parts))))
        if (parts[1:2] == ("tmp",) or parts[1:3] == ("var", "tmp")
                or parts[1:3] == ("private", "tmp") or parts[1:4] == ("private", "var", "tmp")
                or parts[1:3] == ("var", "folders") or parts[1:4] == ("private", "var", "folders")):
            return not folder.is_relative_to(self.home) if type(folder) is type(self.home) else True
        return (type(folder) is type(self.local_temp) and folder.is_relative_to(self.local_temp)
                and (type(folder) is not type(self.home) or not folder.is_relative_to(self.home)))

    def project(self, folder):
        if folder is None:
            return None
        if self.temporary(folder):
            return self.temporary_project
        if self.home_folder(folder) or self.settings_folder(folder):
            return self.home
        return self.git_root(folder) or folder

    def holds_repositories(self, folder):
        """A folder such as ~/Projects is a shelf for projects, not a project."""
        try:
            return any((child / ".git").exists() for child in Path(str(folder)).iterdir())
        except (OSError, ValueError):
            return False

    def merge_subfolders(self, projects):
        """Plain folders inside another project's folder belong to that project. Repositories stay apart."""
        known = {folder for folder in projects if not self.special(folder)}
        shelves = {}
        merged = {}
        for folder in known:
            if self.git_root(folder) is not None:
                continue
            for parent in folder.parents:
                if parent not in known:
                    continue
                if parent not in shelves:
                    shelves[parent] = type(parent) is type(self.home) and self.holds_repositories(parent)
                if not shelves[parent]:
                    merged[folder] = parent
        return merged

    def special(self, folder):
        return folder is None or self.home_folder(folder) or self.temporary(folder)

    def user_folder(self, folder):
        """Any folder that is named after a person, such as /mnt/c/Users/someone."""
        return (self.home_folder(folder) or folder.parent.name.casefold() in ("users", "home")
                or folder.name.casefold() in {self.home.name.casefold(), get_username().casefold()})

    def names(self, projects, hidden):
        known = [folder for folder in projects if not self.special(folder)]
        duplicates = Counter(folder.name.casefold() for folder in known)
        names = {}
        number = 0
        for folder in projects:
            if hidden:
                if folder is not None:
                    number += 1
                name = None if folder is None else f"Project {number}"
            elif folder is None:
                name = None
            elif self.home_folder(folder):
                name = "(home folder)"
            elif self.temporary(folder):
                name = "(temporary folder)"
            elif self.user_folder(folder):
                name = "~"
            elif duplicates[folder.name.casefold()] > 1 and folder.parent.name:
                parent = "~" if self.user_folder(folder.parent) else folder.parent.name
                name = f"{parent}/{folder.name}"
            else:
                name = folder.name or None
            names[folder] = LABEL_SECRETS.sub("[removed]", name) if name else name
        return names


# Keep quoting and comments opaque while finding separators and heredoc markers.
SHELL_SYNTAX = re.compile(r"""'[^']*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|\\[\s\S]|
    (?<![^\s;&|()])\#[^\n]*|\$\(\(|\$\(|\(\(|\(|\)\)|\)|
    <<<|<<-?|&&|\|\||[;&|\n]""", re.X)
HEREDOC_WORD = re.compile(r"""[ \t]*(?P<word>(?:'[^']*'|"(?:\\.|[^"\\])*"|\\.|[^\s;&|()<>])+ )""", re.X)
SEPARATORS = {"&&", "||", ";", "&", "|", "\n", "(", ")", "))"}


def shell_parts(command):
    start = position = 0
    heredocs = []
    substitution = 0
    while match := SHELL_SYNTAX.search(command, position):
        position = match.end()
        token = match[0]
        if token in ("$(", "$((", "((") or substitution and token == "(":
            substitution += 1
            continue
        if substitution:
            if token in (")", "))"):
                substitution -= 1
            continue
        if token in ("<<", "<<-"):
            marker = HEREDOC_WORD.match(command, position)
            if marker:
                word = shlex.split(marker["word"])
                if word:
                    heredocs.append((word[0], token == "<<-"))
                position = marker.end()
        elif token in SEPARATORS:
            yield command[start:match.start()]
            if token == "\n":
                for delimiter, strip_tabs in heredocs:
                    ending = re.compile(r"^" + (r"\t*" if strip_tabs else "") +
                                        re.escape(delimiter) + r"\r?$", re.M)
                    end = ending.search(command, position)
                    position = min(len(command), end.end() + 1) if end else len(command)
                heredocs.clear()
            start = position
    yield command[start:]


def shell_words(part, windows=False):
    # PowerShell keeps backslashes; a POSIX shell would drop them.
    if windows and re.search(r"[\w.:]\\[\w.]", part):
        part = part.replace("\\", "\\\\")
    try:
        return shlex.split(part.replace("\\\n", ""), comments=True)
    except ValueError:
        return []


ASSIGNMENT = re.compile(r"^[A-Za-z_]\w*=")
NON_WORK_OPTIONS = {"--help", "-h", "--version", "-V", "-v"}
NON_WORK_VERBS = {"help", "login", "logout", "auth", "completion", "mcp", "resume"}
CODEX_VALUE_OPTIONS = {"-m", "--model", "-c", "--config", "-p", "--profile", "-s", "--sandbox",
                       "-a", "--ask-for-approval", "-C", "--cd", "--add-dir", "--enable", "--disable"}
CLAUDE_VALUE_OPTIONS = {"--model", "--setting-sources", "--settings", "--add-dir", "--agent",
                        "--permission-mode", "--output-format", "--input-format", "--resume",
                        "--session-id", "--allowedTools", "--disallowedTools"}


def launch_option(args, value_options, matches, *, allow_positionals):
    options = iter(args)
    for arg in options:
        if arg in NON_WORK_OPTIONS or arg == "--" or arg in NON_WORK_VERBS:
            return False
        if matches(arg):
            for remaining in options:
                if remaining == "--":
                    break
                if remaining in NON_WORK_OPTIONS:
                    return False
            return True
        if arg in value_options:
            next(options, None)
        elif not allow_positionals and not arg.startswith("-"):
            return False
    return False


def command_kind(executable, args, target):
    verb = args[0] if args else ""
    if target:
        return "agent"
    if executable == "git":
        return "git"
    if executable == "gh":
        return "github"
    if (executable in {"pytest", "unittest", "jest", "vitest", "tox", "ctest"}
            or verb == "test" and executable in {"npm", "pnpm", "yarn", "uv", "cargo", "go", "make"}
            or args[:2] in (["-m", "unittest"], ["-m", "pytest"], ["run", "test"])
            or executable == "node" and verb == "--test"):
        return "test"
    if (executable in {"cmake", "ninja", "make", "xcodebuild", "tsc"}
            or verb == "build" and executable in {"npm", "pnpm", "yarn", "cargo", "go", "docker"}
            or args[:2] == ["run", "build"]):
        return "build"
    if (executable in {"pip", "pip3", "pipx", "npm", "pnpm", "yarn", "brew", "uv", "npx"}
            or executable.startswith("python") and args[:2] == ["-m", "pip"]):
        return "package"
    if re.fullmatch(r"python(?:[23](?:\.\d+)?)?|node|nodejs|ruby|perl|bash|sh|zsh|pwsh", executable):
        return "script"
    if executable in {"ls", "cat", "sed", "grep", "rg", "find", "head", "tail", "wc", "cp", "mv",
                      "rm", "mkdir", "touch", "awk", "pwd", "cd", "stat", "sort"}:
        return "files"
    if executable in {"curl", "wget", "http", "httpie"}:
        return "web"
    return "other"


# Claude Code gives each session a scratch folder, such as /tmp/claude-501/<project>/<session>/scratchpad.
SCRATCH = re.compile(r"""[^\s"'=:]*[/\\]claude-[^/\\\s"']+[/\\][^\s"']*?[/\\]scratchpad(?![\w-])""")


def scratch_key(text):
    match = SCRATCH.search(text)
    return re.sub(r"^/private(?=/tmp/|/var/)", "", match[0].replace("\\", "/")) if match else None


class ShellCall(NamedTuple):
    target: str
    cwd: object


def shell_details(command, cwd, resolver, infer):
    counts = Counter()
    calls = []
    paths = []
    for part in shell_parts(command):
        words = shell_words(part, isinstance(cwd, PureWindowsPath))
        first = 0
        while first < len(words) and (ASSIGNMENT.match(words[first]) or
                                      words[first] in ("env", "command", "time", "nohup")):
            first += 1
        if first == len(words):
            continue
        executable = ntpath.basename(words[first]).lower()
        if executable.endswith(".exe"):
            executable = executable[:-4]
        args = words[first + 1:]
        target = next((source.id for source in SOURCES if source.launches(executable, args)), None)
        counts[command_kind(executable, args, target)] += 1
        if target:
            calls.append(ShellCall(target, cwd))
        if infer or executable == "cd":
            # POSIX shell words preserve quoted spaces. Also recognize native Windows paths.
            candidates = [arg.partition("=")[2] if arg.startswith("-") and "=" in arg else arg for arg in args]
            candidates.extend(match[0] for match in re.finditer(r"""[A-Za-z]:\\[^\s"';&|<>]+""", part))
            folders = [folder for value in candidates if (folder := resolver.folder(value))]
            if infer:
                paths.extend(folders)
            if executable == "cd":
                if folders:
                    cwd = folders[0]
                elif cwd is not None and args and not args[0].startswith("-"):
                    cwd = resolver.folder(str(cwd / args[0])) or cwd
    return counts, calls, paths


@dataclass
class Tool:
    commands: Counter = field(default_factory=Counter)
    calls: list = field(default_factory=list)
    project: object = None
    description: str = ""


def make_tool(params, command, cwd, ctx, infer=False):
    command_cwd = ctx.projects.folder(string(params.get("workdir"))) or cwd
    commands, calls, paths = shell_details(command, command_cwd, ctx.projects, infer) if command else (
        Counter(), [], [])
    project = None
    if infer:
        inputs = (ctx.projects.folder(string(params.get(key))) for key in ("file_path", "path", "notebook_path"))
        project = next((root for path in chain(inputs, paths)
                        if (root := ctx.projects.git_root(path, allow_missing=True))), None)
    description = string(params.get("description")) if ctx.summaries and calls else ""
    if description and command in description:
        description = description.replace(command, "[removed]")
    return Tool(commands, calls, project, description)


@dataclass
class Observation:
    at: float
    cwd: object = None
    model: Optional[str] = None
    work: bool = False
    tokens: Optional[int] = None
    tool: Optional[Tool] = None
    outcome: Optional[str] = None
    limit: Optional[tuple] = None
    project: object = None


@dataclass
class Session:
    key: str
    gap: int
    events: list
    summary: str = ""
    subagent: bool = False
    headless: bool = False
    observed_end: bool = False
    infer_project: bool = False
    scratch: Counter = field(default_factory=Counter)


class Coverage:
    def __init__(self):
        self.files = 0
        self.bytes_read = 0
        self.bad = 0
        self.found = False
        self.interactive = sys.stderr.isatty()
        self.last_progress = -math.inf

    def progress(self, source):
        now = time.monotonic()
        if self.interactive and now >= self.last_progress + 1:
            read_mb = self.bytes_read // (1024 * 1024)
            print(f"Reading {source} records ({self.files} files, {read_mb:,} MiB)…",
                  file=sys.stderr, flush=True)
            self.last_progress = now


def records(path, coverage, source):
    try:
        with path.open("rb") as file:
            coverage.files += 1
            coverage.progress(source)
            next_progress = coverage.bytes_read + 8 * 1024 * 1024
            while line := file.readline(MAX_LINE + 1):
                coverage.bytes_read += len(line)
                if coverage.interactive and coverage.bytes_read >= next_progress:
                    coverage.progress(source)
                    next_progress = coverage.bytes_read + 8 * 1024 * 1024
                if len(line) > MAX_LINE:
                    coverage.bad += 1
                    while line and not line.endswith(b"\n"):
                        line = file.readline(MAX_LINE + 1)
                        coverage.bytes_read += len(line)
                    continue
                if not line.strip():
                    continue
                try:
                    value = json.loads(line.decode("utf-8"))
                    if isinstance(value, dict):
                        yield value
                    else:
                        coverage.bad += 1
                except (ValueError, RecursionError):
                    coverage.bad += 1
    except OSError:
        coverage.bad += 1


class Context:
    def __init__(self, home, first, last, summaries, env):
        self.projects = ProjectResolver(home)
        self.home = home
        self.first = first
        self.last = last
        self.summaries = summaries
        self.env = env
        self.coverage = {source.id: Coverage() for source in SOURCES}

    def includes(self, at):
        return at is not None and self.first <= at <= self.last


class Source:
    id = ""
    name = ""

    def read(self, ctx):
        raise NotImplementedError

    def launches(self, executable, args):
        return False

    def files(self, root, patterns, ctx):
        coverage = ctx.coverage[self.id]
        try:
            coverage.found = root.is_dir()
            if not coverage.found:
                return
            for pattern in patterns:
                for path in sorted(root.glob(pattern)):
                    try:
                        info = path.stat()
                        if stat.S_ISREG(info.st_mode) and info.st_mtime >= ctx.first:
                            yield path
                    except OSError:
                        coverage.bad += 1
        except OSError:
            coverage.bad += 1

    def records(self, path, ctx):
        return records(path, ctx.coverage[self.id], self.name)


def config_path(ctx, variable, default):
    value = ctx.env.get(variable)
    if not value:
        return ctx.home / default
    if value == "~" or value.startswith(("~/", "~\\")):
        return ctx.home / value[2:]
    return Path(value)


def first_line(value):
    return re.split(r"[\r\n\v\f\x1c-\x1e\x85\u2028\u2029]", string(value).strip(), maxsplit=1)[0]


def user_text(content, block_type):
    if isinstance(content, str):
        return first_line(content)
    return next((line for block in array(content) if mapping(block).get("type") == block_type
                 and (line := first_line(block.get("text")))), "")


CLAUDE_LIMIT_TEXT = re.compile(
    r"^you['’]ve (?:hit|reached) your (session|5-hour|weekly) limit\b", re.I)
CLAUDE_MODEL_LIMIT = re.compile(r"^you['’]ve reached your [^\r\n]+? limit(?:[.!\s]|$)", re.I)
CLAUDE_OLD_LIMIT = re.compile(r"^Claude AI usage limit reached(?:\|(\d{9,12})\b)?", re.I)
CLAUDE_RESET_EPOCH = re.compile(r"\bresets(?: at)?[ :]+(\d{9,12})\b", re.I)
CLAUDE_NON_QUOTA = re.compile(r"^(?:usage credits are required\b|(?:the )?server (?:is )?overload)", re.I)
CLAUDE_WINDOWS = {"five_hour": "5h", "seven_day": "weekly", "session": "5h", "5-hour": "5h",
                  "weekly": "weekly", "model": "model"}


def claude_limit(row, message):
    if row.get("isApiErrorMessage") is not True or row.get("error") != "rate_limit":
        return None
    quota = mapping(row.get("quotaLimits"))
    text = user_text(message.get("content"), "text")
    # Older API error blocks sometimes omit a content block type.
    if not text and isinstance(message.get("content"), list) and message["content"]:
        first = mapping(message["content"][0])
        if first.get("type") is None:
            text = first_line(first.get("text"))
    if CLAUDE_NON_QUOTA.match(text):
        return None
    match = CLAUDE_LIMIT_TEXT.match(text)
    old = CLAUDE_OLD_LIMIT.match(text)
    model = CLAUDE_MODEL_LIMIT.match(text)
    if quota.get("status") != "rejected" and not (match or old or model):
        return None
    window = CLAUDE_WINDOWS.get(string(quota.get("rateLimitType")))
    if window is None:
        window = CLAUDE_WINDOWS.get(match[1].lower()) if match else "model" if model else None
    reset = epoch(quota.get("resetsAt"))
    if reset is None:
        epoch_match = old or CLAUDE_RESET_EPOCH.search(text)
        if epoch_match:
            reset = epoch(epoch_match[1])
    return window, reset


CLAUDE_TITLES = {"ai-title": "aiTitle", "custom-title": "customTitle", "summary": "summary"}
CLAUDE_TOKENS = ("input_tokens", "output_tokens", "cache_creation_input_tokens")


class ClaudeCode(Source):
    id = "claude-code"
    name = "Claude Code"

    def launches(self, executable, args):
        return executable == "claude" and launch_option(
            args, CLAUDE_VALUE_OPTIONS, lambda arg: arg in ("-p", "--print") or arg.startswith("--print="),
            allow_positionals=True)

    def read(self, ctx):
        root = config_path(ctx, "CLAUDE_CONFIG_DIR", ".claude") / "projects"
        sessions = {}
        seen = defaultdict(lambda: ({}, set()))
        source_files = self.files(root, ("*/*.jsonl", "*/*/subagents/**/*.jsonl"), ctx)
        for path in source_files:
            side_file = "subagents" in path.relative_to(root).parts[2:-1]
            self.read_file(path, side_file, sessions, seen, ctx)
        for session in sessions.values():
            if session.events:
                yield session

    def read_file(self, path, side_file, sessions, seen, ctx):
        titles = {}
        prompts = {}
        observed = {}
        folders = {}
        session_id = path.stem
        headless = False
        for row in self.records(path, ctx):
            kind = string(row.get("type"))
            session_id = string(row.get("sessionId")) or session_id
            # A file under subagents is its own lane even if it uses the parent's sessionId.
            side = side_file or row.get("isSidechain") is True
            lane = (session_id, path if side else None)
            if lane not in sessions:
                sessions[lane] = Session(session_id, 15 * 60, [], subagent=side,
                                         observed_end=True, infer_project=True)
            session = sessions[lane]
            observed[lane] = session
            headless = headless or string(row.get("entrypoint")).startswith("sdk")
            cwd = ctx.projects.folder(string(row.get("cwd"))) or folders.get(lane)
            if cwd is not None:
                folders[lane] = cwd
            message = mapping(row.get("message"))
            if ctx.summaries:
                if kind in CLAUDE_TITLES and (title := first_line(row.get(CLAUDE_TITLES[kind]))):
                    titles[lane] = title
                if kind == "user" and lane not in prompts:
                    content = message.get("content")
                    if not any(mapping(block).get("type") == "tool_result" for block in array(content)):
                        if prompt := user_text(content, "text"):
                            prompts[lane] = prompt
            at = timestamp(row.get("timestamp"))
            if kind != "assistant" or not ctx.includes(at):
                continue
            limit = claude_limit(row, message)
            if limit is not None:
                session.events.append(Observation(at, cwd, outcome="limit", limit=limit))
                continue
            model = model_name(message.get("model"))
            if model == "<synthetic>" or row.get("isApiErrorMessage") is True:
                continue
            usage_seen, tools_seen = seen[session_id]
            usage = mapping(message.get("usage"))
            values = [count(usage.get(key)) for key in CLAUDE_TOKENS]
            tokens = sum(n for n in values if n is not None) if any(n is not None for n in values) else None
            message_id = string(message.get("id"))
            key = (message_id, string(row.get("requestId")))
            event = Observation(at, cwd, model, work=True, tokens=tokens)
            previous = usage_seen.get(key) if message_id else None
            if previous:
                initial, previous_usage = previous
                for index, value in enumerate(values):
                    if value is not None:
                        previous_usage[index] = value
                initial.tokens = (sum(n for n in previous_usage if n is not None)
                                  if any(n is not None for n in previous_usage) else None)
                event.tokens = None
            else:
                if message_id:
                    usage_seen[key] = event, values
            infer = ctx.projects.git_root(cwd) is None
            tools = []
            for block in array(message.get("content")):
                block = mapping(block)
                if block.get("type") != "tool_use":
                    continue
                tool_id = string(block.get("id"))
                if tool_id and tool_id in tools_seen:
                    continue
                if tool_id:
                    tools_seen.add(tool_id)
                params = mapping(block.get("input"))
                command = string(params.get("command")) if block.get("name") == "Bash" else ""
                for text in (command, string(params.get("file_path"))):
                    if key := scratch_key(text):
                        session.scratch[key] += 1
                tools.append(make_tool(params, command, cwd, ctx, infer))
            if tools:
                event.tool = tools[0]
            session.events.append(event)
            session.events.extend(Observation(at, cwd, model, work=True, tool=tool) for tool in tools[1:])
        for lane, session in observed.items():
            session.headless = session.headless or headless
            if not session.subagent:
                session.summary = titles.get(lane) or session.summary or prompts.get(lane, "")


CODEX_LIMIT_TEXT = re.compile(r"^you['’]ve hit your usage limit\b", re.I)
CODEX_LIMIT_INFO = re.compile(r"usage[_ -]?limit[_ -]?(?:exceeded|reached)", re.I)
CODEX_WINDOWS = {300: "5h", 10080: "weekly"}
CODEX_SHELL = {"exec_command", "shell", "bash", "shell_command", "terminal", "run_shell_command"}


def codex_error(payload):
    error = payload.get("error")
    return {**payload, **mapping(error)}


def codex_limit(error, rates):
    info = error.get("codex_error_info")
    # The error kind is a word, or the only key of an object that holds its details.
    kinds = list(info) if isinstance(info, dict) else [info]
    if not (any(CODEX_LIMIT_INFO.fullmatch(string(kind)) for kind in kinds)
            or CODEX_LIMIT_TEXT.match(string(error.get("message")).lstrip())):
        return None
    buckets = []
    for key in ("primary", "secondary"):
        bucket = mapping(rates.get(key))
        used = bucket.get("used_percent")
        if type(used) in (int, float) and 99 <= used < math.inf:
            resets = epoch(bucket.get("resets_at"))
            buckets.append((resets if resets is not None else -math.inf,
                            CODEX_WINDOWS.get(count(bucket.get("window_minutes"))), resets))
    if not buckets:
        return None, None
    _, window, resets = max(buckets, key=lambda entry: entry[0])
    return window, resets


def codex_tool(payload, cwd, ctx):
    raw = payload.get("input")
    if raw is None:
        raw = payload.get("arguments")
    parsed = raw
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
        except (ValueError, RecursionError):
            pass
    name = string(payload.get("name")).rsplit("__", 1)[-1].lower()
    command = ""
    if name in CODEX_SHELL:
        if isinstance(parsed, dict):
            command = string(parsed.get("cmd")) or string(parsed.get("command"))
            if not command and isinstance(parsed.get("command"), list):
                args = parsed["command"]
                if args and all(isinstance(arg, str) for arg in args):
                    if len(args) == 3 and ntpath.basename(args[0]) in {"sh", "bash", "zsh"} and args[1] in {"-c", "-lc"}:
                        command = args[2]
                    else:
                        command = " ".join(shlex.quote(arg) for arg in args)
        else:
            command = string(parsed)
    return make_tool(mapping(parsed), command, cwd, ctx)


class Codex(Source):
    id = "codex"
    name = "Codex"

    def launches(self, executable, args):
        return executable == "codex" and launch_option(
            args, CODEX_VALUE_OPTIONS, lambda arg: arg == "exec", allow_positionals=False)

    def read(self, ctx):
        root = config_path(ctx, "CODEX_HOME", ".codex") / "sessions"
        for path in self.files(root, ("**/*.jsonl",), ctx):
            session = self.read_file(path, ctx)
            if session.events:
                yield session

    def read_file(self, path, ctx):
        session = Session(str(path), HOUR, [])
        cwd = model = session_start = None
        rates = {}
        previous_total = previous_cached = 0
        seen_work = False
        lines = self.records(path, ctx)
        row = next(lines, None)
        if row is not None and row.get("type") == "session_meta":
            payload = mapping(row.get("payload"))
            origin = payload.get("source")
            session.subagent = isinstance(origin, dict)
            session.headless = origin == "exec"
            session_start = timestamp(payload.get("timestamp"))
            if session_start is None:
                session_start = timestamp(row.get("timestamp"))
            cwd = ctx.projects.folder(string(payload.get("cwd")))
        elif row is not None:
            # A missing header does not prevent recovery of work from later records.
            ctx.coverage[self.id].bad += 1
            lines = chain((row,), lines)

        for row in lines:
            kind = row.get("type")
            payload = mapping(row.get("payload"))
            event_type = payload.get("type")
            at = timestamp(row.get("timestamp"))
            if kind == "turn_context":
                model = model_name(payload.get("model")) or model
                cwd = ctx.projects.folder(string(payload.get("cwd"))) or cwd
            if kind == "event_msg" and event_type == "token_count":
                if isinstance(payload.get("rate_limits"), dict):
                    rates = payload["rate_limits"]
                usage = mapping(mapping(payload.get("info")).get("total_token_usage"))
                total = count(usage.get("total_tokens"))
                cached = count(usage.get("cached_input_tokens"))
                tokens = None
                if total is not None:
                    reset = total < previous_total
                    total_delta = total if reset else total - previous_total
                    cached_delta = 0
                    if cached is not None:
                        cached_delta = cached if reset else max(0, cached - previous_cached)
                        previous_cached = cached
                    elif reset:
                        previous_cached = 0
                    tokens = max(0, total_delta - cached_delta)
                    previous_total = total
            else:
                tokens = None
            if ctx.summaries and not session.summary:
                text = ""
                if kind == "event_msg" and event_type == "user_message":
                    text = first_line(payload.get("message"))
                elif kind == "response_item" and event_type == "message" and payload.get("role") == "user":
                    text = user_text(payload.get("content"), "input_text")
                if text and not text.startswith(("<", "# AGENTS.md")):
                    session.summary = text

            outcome = limit = None
            tool_call = kind == "response_item" and event_type in ("function_call", "custom_tool_call")
            work = (kind == "turn_context" or tool_call or bool(tokens) or
                    kind == "event_msg" and event_type == "agent_message" or
                    kind == "response_item" and event_type == "message" and payload.get("role") == "assistant")
            if kind == "event_msg" and event_type in ("task_complete", "turn_aborted", "error"):
                error = codex_error(payload)
                if event_type != "turn_aborted":
                    limit = codex_limit(error, rates)
                if limit is not None:
                    outcome = "limit"
                elif event_type == "turn_aborted":
                    outcome = "interrupted"
                elif event_type == "error" or payload.get("error") is not None:
                    outcome = "error"
                else:
                    outcome = "done"
                work = work or outcome == "done"
            if ctx.includes(at) and (work or outcome or tokens is not None):
                if (work and not seen_work and ctx.includes(session_start)
                        and 0 <= at - session_start <= session.gap):
                    session.events.append(Observation(session_start, cwd, model, work=True))
                tool = codex_tool(payload, cwd, ctx) if tool_call else None
                session.events.append(Observation(at, cwd, model, work, tokens, tool, outcome, limit))
            if work and at is not None:
                seen_work = True
        return session

SOURCES = [ClaudeCode(), Codex()]


@dataclass(eq=False)
class Run:
    source: str
    session: str
    project: object
    model: Optional[str]
    start: float
    cwd: object
    kind: str
    headless: bool
    summary: str
    last_work: float
    end: Optional[float] = None
    outcome: Optional[str] = None
    tokens: Optional[int] = None
    tools: int = 0
    commands: Counter = field(default_factory=Counter)
    caller: Optional["Run"] = None
    id: str = ""


@dataclass
class Limit:
    source: str
    project: object
    at: float
    window: Optional[str]
    resets: Optional[float]
    run: Optional[Run]
    index: Optional[int] = None


class Call(NamedTuple):
    at: float
    target: str
    cwd: object
    owner: Run
    description: str


def keep_project(events, resolver):
    """A session that moves to a temporary or home folder is still working on its project."""
    current = None
    for event in events:
        if resolver.special(event.project):
            event.project = event.project if current is None else current
        else:
            current = event.project


def assign_projects(events, session, resolver):
    if not session.infer_project:
        for event in events:
            event.project = resolver.project(event.cwd)
        keep_project(events, resolver)
        return
    previous = resolver.project(events[0].cwd)
    inferred = None
    groups = []
    group = []
    group_key = None
    cwd = events[0].cwd
    for event in events:
        fixed = resolver.git_root(event.cwd)
        if event.cwd != cwd or fixed:
            inferred = None
        cwd = event.cwd
        if not fixed and event.tool and event.tool.project is not None:
            inferred = event.tool.project
        key = fixed or inferred or resolver.project(cwd), inferred is not None, cwd
        if group and key != group_key:
            groups.append((group_key, group))
            group = []
        group_key = key
        group.append(event)
    groups.append((group_key, group))
    for (candidate, inferred, cwd), group in groups:
        support = sum(event.tool is not None and event.tool.project == candidate for event in group)
        if not inferred or support >= 3 or previous == candidate:
            previous = candidate
        for event in group:
            event.project = previous
    keep_project(events, resolver)


def session_runs(source, session, resolver, work_times):
    events = sorted(session.events, key=lambda event: event.at)
    assign_projects(events, session, resolver)
    current = None
    runs, limits, calls = [], [], []
    for event in events:
        if event.work:
            if (current is None or event.at - current.last_work > session.gap
                    or current.project != event.project
                    or event.model is not None and current.model not in (None, event.model)):
                current = Run(source, session.key, event.project, event.model, event.at, event.cwd,
                              "subagent" if session.subagent else "main", session.headless,
                              session.summary, event.at)
                runs.append(current)
            current.model = event.model or current.model
            current.last_work = event.at
            current.outcome = None
            current.end = event.at if session.observed_end else None
            if event.tool:
                current.tools += 1
                current.commands.update(event.tool.commands)
                calls.extend(Call(event.at, call.target, call.cwd, current, event.tool.description)
                             for call in event.tool.calls)
            # Store work on its run so inherited projects apply to switch evidence as well.
            times = work_times[current]
            if not times or times[-1] != event.at:
                times.append(event.at)
        owner = current if current is not None and current.project == event.project else None
        if event.tokens is not None and owner is not None:
            owner.tokens = (owner.tokens or 0) + event.tokens
        if event.outcome and owner is not None:
            owner.outcome = event.outcome
            owner.end = event.at
        if event.limit is not None:
            window, resets = event.limit
            limits.append(Limit(source, event.project, event.at, window, resets, owner))
    return runs, limits, calls


def link_scratch(runs, sessions):
    """A headless run inside a session's scratch folder was started by that session."""
    owners = {}
    for source, session in sessions:
        for key, mentions in session.scratch.items():
            # The session's own id in the path is stronger than any number of mentions.
            rank = session.key in key.split("/"), mentions
            best = owners.get(key)
            if best is None or rank > best[0]:
                owners[key] = rank, (source, session.key)
            elif rank == best[0] and best[1] != (source, session.key):
                owners[key] = rank, None
    by_session = defaultdict(list)
    for run in runs:
        if run.kind != "subagent":
            by_session[run.source, run.session].append(run)
    for run in runs:
        key = scratch_key(str(run.cwd)) if run.headless and run.caller is None and run.cwd else None
        rank, owner = owners.get(key, (None, None))
        if owner is None or owner == (run.source, run.session):
            continue
        caller = next((other for other in reversed(by_session[owner]) if other.start <= run.start), None)
        # Without the session's id in the path, the session must also have been at work just then.
        if caller is not None and not rank[0] and caller.last_work < run.start - 5 * 60:
            continue
        ancestor = caller
        while ancestor is not None and ancestor is not run:
            ancestor = ancestor.caller
        if caller is not None and ancestor is None:
            run.kind = "called"
            run.caller = caller


def link_calls(runs, calls, resolver, sessions=()):
    by_source = defaultdict(list)
    for run in runs:
        if run.headless:
            by_source[run.source].append(run)
    starts = {source: [run.start for run in candidates] for source, candidates in by_source.items()}
    for call in sorted(calls, key=lambda call: call.at):
        times = starts.get(call.target, [])
        left = bisect_left(times, call.at - 2)
        right = bisect_right(times, call.at + 90)
        candidates = [run for run in by_source[call.target][left:right] if run.caller is None]
        matches = [run for run in candidates if call.cwd is not None and run.cwd == call.cwd]
        if matches:
            run = min(matches, key=lambda run: (abs(run.start - call.at), run.start))
        elif len(candidates) == 1:
            run = candidates[0]
        else:
            continue
        ancestor = call.owner
        while ancestor is not None and ancestor is not run:
            ancestor = ancestor.caller
        if ancestor is not None:
            continue
        run.kind = "called"
        run.caller = call.owner
        run.summary = run.summary or call.description
    link_scratch(runs, sessions)
    for run in runs:
        if run.caller is not None and resolver.special(run.project):
            ancestor = run.caller
            while ancestor.caller is not None and resolver.special(ancestor.project):
                ancestor = ancestor.caller
            run.project = ancestor.project


def limit_rows(limits):
    rows = []
    indices = {}
    for limit in sorted(limits, key=lambda entry: entry.at):
        if limit.run is not None:
            limit.project = limit.run.project
        key = (limit.source, limit.project, limit.window, limit.resets,
               limit.at if limit.resets is None else None)
        if key not in indices:
            indices[key] = len(rows)
            rows.append(limit)
        limit.index = indices[key]
    return rows


def switch_rows(runs, limits, work_times, project_ids):
    by_project = defaultdict(list)
    by_session = defaultdict(list)
    work = defaultdict(list)
    for run in runs:
        work[run.source].extend(work_times[run])
        if run.kind == "main":
            by_project[run.project].append(run)
            by_session[run.source, run.session].append(run)
    for times in work.values():
        times.sort()
    hits = defaultdict(list)
    hit_times = defaultdict(list)
    for limit in sorted(limits, key=lambda entry: entry.at):
        key = limit.project, limit.source
        hits[key].append(limit)
        hit_times[key].append(limit.at)

    def evidence(old, new, model_change):
        key = old.project, old.source
        times = hit_times[key]
        right = bisect_left(times, new.start)
        left = bisect_left(times, old.start, 0, right)
        for offset in range(right - 1, left - 1, -1):
            hit = hits[key][offset]
            if hit.window == "model" and not model_change:
                continue
            if model_change and hit.run is not None and hit.run.model != old.model:
                continue
            resets = hit.resets if hit.resets is not None else hit.at + HOUR
            if resets <= new.start:
                continue
            activity = work[old.source]
            index = bisect_right(activity, hit.at)
            if index < len(activity) and activity[index] < new.start:
                continue
            return hit
        return None

    def row(old, new, hit):
        return {"project": project_ids[new.project], "at": iso(new.start),
                "from": {"source": old.source, "model": old.model},
                "to": {"source": new.source, "model": new.model},
                "reason": "limit" if hit else "unknown", "limit": hit.index if hit else None, "run": new.id}

    switches = []
    for project, main in by_project.items():
        if project is None:
            continue
        activity = defaultdict(list)
        for run in main:
            activity[run.source].extend(work_times[run])
        for times in activity.values():
            times.sort()
        previous = previous_interactive = None
        for new in main:
            choices = [previous]
            if previous_interactive is not previous and not new.headless:
                choices.append(previous_interactive)
            for old in choices:
                if old is None or old.source == new.source:
                    continue
                times = activity[old.source]
                after = bisect_left(times, new.start)
                if after < len(times) and times[after] <= new.start + 30 * 60:
                    continue
                hit = evidence(old, new, False)
                stop = hit.at if hit else old.end
                if stop is None or not 0 <= new.start - stop <= 12 * HOUR:
                    continue
                if (old.headless or new.headless) and hit is None:
                    continue
                switches.append((new.start, row(old, new, hit)))
                break
            previous = new
            if not new.headless:
                previous_interactive = new
    for session in by_session.values():
        for old, new in zip(session, session[1:]):
            stop = old.end if old.end is not None else old.last_work
            if old.model and new.model and old.model != new.model and 0 <= new.start - stop <= 12 * HOUR:
                hit = evidence(old, new, True)
                switches.append((new.start, row(old, new, hit)))
    return [entry for _, entry in sorted(switches, key=lambda item: item[0])]


SECRET_PATTERNS = (
    r"""(?i:["']?\b(?:authorization|(?:api|access|secret|private)[_-]?key|(?:api|access|refresh|auth)?[_-]?token|"""
    r"""password|passwd|secret|client[_-]?secret|key)["']?\s*[:=]\s*(?:"[^"\r\n]*"|'[^'\r\n]*'|"""
    r"""bearer\s+[^\s,;]+|[^\s,;]+))""",
    r"(?i:\bbearer[ \t]+[A-Za-z0-9._~+/=-]+)",
    r"(?<![\w-])(?:sk[-_]|[rp]k_(?:live|test)_|gh[a-z]_|github_pat_|AIza|AKIA|ASIA|xox[a-z]?-|glpat-|hf_|npm_|gsk_|nvapi-|pypi-)[A-Za-z0-9_-]+",
    r"(?<![\w-])eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+",
    r"(?i:\b[a-z][a-z0-9+.-]*://[^\s<>\"']*(?:\?[^\s<>\"']*|@[^\s<>\"']+))",
    r"(?i:\bwww\.[^\s<>\"']*\?[^\s<>\"']*)",
    r"(?i:(?<![\w.!#$%&'*+/=?^_`{|}~-])[\w.!#$%&'*+/=?^_`{|}~-]+@[\w-]+(?:\.[\w-]+)+)",
    r"(?<!\w)[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}(?![A-Z0-9])",
    r"(?<!\w)(?:(?:\+\d{1,3}|\d)[ .-]?)?(?:\(\d{2,4}\)|\d{2,4})[ .-]?\d{2,4}[ .-]\d{3,4}(?!\w)",
    r"(?<!\w)\+?\d{9,15}(?!\w)",
    r"(?<![\w-])(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{24,}(?![\w-])",
)
SECRETS = re.compile("|".join(SECRET_PATTERNS))
# For short labels: keys, tokens and addresses, but not the number patterns, which also match model versions.
LABEL_SECRETS = re.compile("|".join(SECRET_PATTERNS[1:7]))
HOME_PATH = re.compile(r"(?i)(?<!\w)(?:/(?:Users|home)/[^/\s<>\"']+|[A-Z]:[/\\]Users[/\\][^/\\\s<>\"']+)")
ABSOLUTE_PATH = re.compile(r"""(?<![\w:/])(?:[A-Za-z]:[/\\]|[/\\]{2}(?=[\w.])|/|~[/\\])[^\s<>"']+""")


def literal_pattern(values):
    values = sorted(set(values), key=lambda value: (-len(value), value))
    if not values:
        return None
    return re.compile(r"(?<!\w)(?:" + "|".join(re.escape(value) for value in values) + r")(?!\w)", re.I)


class SummaryCleaner:
    def __init__(self, resolver, projects, hidden, username):
        self.home = literal_pattern([str(resolver.home)]) if resolver.home else None
        names = {username, resolver.home.name if resolver.home else ""}
        self.user = literal_pattern(name for name in names if len(name) >= 3)
        self.hidden = hidden
        self.paths = self.project_names = None
        if hidden:
            paths = set()
            aliases = set()
            project_counts = Counter(folder.name.casefold() for folder in projects
                                     if folder is not None and not resolver.special(folder))
            for folder in projects:
                if folder is None or resolver.special(folder):
                    continue
                paths.update((str(folder), folder.as_posix()))
                if folder.name:
                    aliases.add(folder.name)
                if project_counts[folder.name.casefold()] > 1 and not resolver.home_folder(folder.parent):
                    if folder.parent.name:
                        aliases.add(folder.parent.name)
            self.paths = literal_pattern(paths)
            self.project_names = literal_pattern(aliases)

    def clean(self, text):
        if not text:
            return None
        text = SECRETS.sub("[removed]", text)
        if self.paths:
            text = self.paths.sub("[project]", text)
        if self.home:
            text = self.home.sub("~", text)
        text = HOME_PATH.sub("~", text)
        if self.hidden:
            text = ABSOLUTE_PATH.sub("[project]", text)
            if self.project_names:
                text = self.project_names.sub("[project]", text)
        if self.user:
            text = self.user.sub("[removed]", text)
        return " ".join(text.split())[:120] or None


def get_username():
    try:
        return getpass.getuser()
    except (OSError, KeyError, ImportError):
        return ""


def collect(home, now, days=8, hide_projects=False, summaries=False, env=None):
    first = now - days * 86400
    ctx = Context(home, first, now, summaries, os.environ if env is None else env)
    runs, limits, calls = [], [], []
    work_times = defaultdict(list)
    sessions = []
    for source in SOURCES:
        for session in source.read(ctx):
            if session.scratch:
                sessions.append((source.id, session))
            new_runs, new_limits, new_calls = session_runs(source.id, session, ctx.projects, work_times)
            runs.extend(new_runs)
            limits.extend(new_limits)
            calls.extend(new_calls)
    runs.sort(key=lambda run: run.start)
    link_calls(runs, calls, ctx.projects, sessions)
    folders = {entry.project for entry in chain(runs, limits)}
    merged = ctx.projects.merge_subfolders(folders)
    for entry in chain(runs, limits):
        entry.project = merged.get(entry.project, entry.project)
    published_limits = limit_rows(limits)
    activity = Counter(run.project for run in runs)
    for limit in published_limits:
        activity.setdefault(limit.project, 0)
    project_order = sorted(activity, key=lambda folder: (-activity[folder], str(folder)))
    project_ids = {folder: f"p{index}" for index, folder in enumerate(project_order, 1)}
    names = ctx.projects.names(project_order, hide_projects)
    cleaner = SummaryCleaner(ctx.projects, folders, hide_projects, get_username()) if summaries else None
    threads = {}
    for index, run in enumerate(runs, 1):
        run.id = f"r{index}"
        threads.setdefault((run.source, run.session), f"t{len(threads) + 1}")
    coverage = []
    for source in SOURCES:
        checked = ctx.coverage[source.id]
        selected = [run for run in runs if run.source == source.id]
        coverage.append({"source": source.id, "files": checked.files, "runs": len(selected),
                         "projectKnown": sum(run.project is not None for run in selected),
                         "modelKnown": sum(run.model is not None for run in selected),
                         "endKnown": sum(run.end is not None for run in selected),
                         "badLines": checked.bad, "found": checked.found})
    return {
        "format": "quota-metro", "version": VERSION, "generated": iso(now),
        "from": iso(first), "to": iso(now),
        "options": {"days": days, "projectNames": not hide_projects, "summaries": summaries},
        "sources": [{"id": source.id, "name": source.name} for source in SOURCES],
        "projects": [{"id": project_ids[folder], "name": names[folder]} for folder in project_order],
        "runs": [
            {"id": run.id, "project": project_ids[run.project], "source": run.source, "model": run.model,
             "thread": threads[run.source, run.session],
             "start": iso(run.start), "end": iso(run.end), "kind": run.kind,
             "caller": run.caller.id if run.caller else None, "headless": run.headless, "tokens": run.tokens,
             "tools": run.tools, "commands": dict(run.commands), "outcome": run.outcome,
             "summary": cleaner.clean(run.summary) if cleaner else None}
            for run in runs
        ],
        "limits": [
            {"source": limit.source, "project": project_ids[limit.project], "at": iso(limit.at),
             "window": limit.window, "resets": iso(limit.resets), "run": limit.run.id if limit.run else None}
            for limit in published_limits
        ],
        "switches": switch_rows(runs, limits, work_times, project_ids),
        "coverage": coverage,
    }


def output_identity(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None
    if stat.S_ISREG(info.st_mode):
        try:
            with path.open(encoding="utf-8") as file:
                existing = mapping(json.load(file))
            if existing.get("format") == "quota-metro" and type(existing.get("version")) is int:
                return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns
        except (ValueError, RecursionError):
            pass
    raise ValueError(f"Refusing to overwrite {path}. The existing file is not a Quota Metro file.")


def write_output(path, data):
    identity = output_identity(path)
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".quota-metro-", suffix=".tmp",
                                     mode="w", encoding="utf-8", newline="\n", delete=False) as file:
        temporary = Path(file.name)
    try:
        with temporary.open("w", encoding="utf-8", newline="\n") as file:
            # Escaping lone Unicode surrogates keeps output valid UTF-8 even after a damaged record.
            json.dump(data, file, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
            file.write("\n")
            file.flush()
            os.fsync(file.fileno())
        size = temporary.stat().st_size
        if identity is None:
            if os.name == "nt":
                os.rename(temporary, path)
            else:
                os.link(temporary, path)
        else:
            if output_identity(path) != identity:
                raise ValueError(f"The output file changed while writing {path}.")
            os.replace(temporary, path)
        return size
    finally:
        temporary.unlink(missing_ok=True)


def positive_days(text):
    value = int(text)
    if value < 1:
        raise argparse.ArgumentTypeError("days must be positive")
    return value


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--days", type=positive_days, default=8)
    parser.add_argument("--hide-projects", action="store_true")
    parser.add_argument("--summaries", action="store_true")
    parser.add_argument("--output", type=Path, default=Path("quota-metro.json"))
    parser.add_argument("--version", action="version", version=f"quota-metro {VERSION}")
    args = parser.parse_args(argv)
    now = time.time()
    if args.days * 86400 > int(now) + 62135596800:
        parser.error("--days extends before year 1")
    data = collect(Path.home(), now, args.days, args.hide_projects, args.summaries)
    if not any(entry["found"] for entry in data["coverage"]):
        print("No Claude Code projects or Codex sessions folders found.", file=sys.stderr)
        return 1
    try:
        size = write_output(args.output, data)
    except (OSError, ValueError) as error:
        print(error, file=sys.stderr)
        return 1
    names = {source["id"]: source["name"] for source in data["sources"]}
    for entry in data["coverage"]:
        print(f'{names[entry["source"]]}: {entry["runs"]} runs, {entry["badLines"]} unreadable lines or files')
    print(f'{len(data["switches"])} switches, {len(data["limits"])} limits')
    projects = "project names" if not args.hide_projects else "hidden project names"
    summaries = "cleaned summaries" if args.summaries else "no summaries"
    print(f"Includes activity counts, times, models, {projects}, and {summaries}.")
    print("Excludes full prompts, raw commands, tool output, and session IDs.")
    print(f"Wrote {args.output} ({size:,} bytes).")
    print("Nothing was sent anywhere.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
