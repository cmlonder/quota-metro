# Quota Metro

See your Claude Code and Codex history as a metro line: which project ran on which model, where a
usage limit stopped the line, and which tool took over.

![The project screen with invented sample data: Claude Code reaches its limit at 13:34 and Codex takes over](docs/project.png)

Most session viewers show one session in depth. This one answers a different question: **what happened to my work
when the limit ran out?**

## Use it

You need Python 3.9 or newer. There is nothing to install. The tests run on Linux, Windows and macOS.

```bash
python3 quota_metro.py
```

This writes `quota-metro.json` to the current folder. Open `dist/index.html` in a browser, press **See your own** and
drop the file on the page. (`python3 build.py` makes `dist/index.html`.)

| Option | What it does |
| --- | --- |
| `--days 8` | how many days to read |
| `--hide-projects` | writes `Project 1`, `Project 2` instead of names |
| `--summaries` | adds short job names; off by default |
| `--output FILE` | where to write |

Five screens, each for one question. **Project**: what happened here on this day? **Map**: who is at work in every
project? **Day**: who ran where? **Week**: where did the time go? **Jobs**: what did one agent hand to another?
English and Turkish.

On the project and map screens every thread (one session, with the subagents and jobs it started) is a track with its
own train. Play the day back, drag the clock, zoom in, press a train to open that thread's own line from its first
station to its last.

![The map: every project is a platform and every thread is a track](docs/map.png)

## Privacy

- The reader runs on your computer and opens no network connection. It only reads your records and writes one file.
- The page reads that file inside your browser. `dist/index.html` carries a content security policy that forbids every
  network request.
- The file holds: project folder names, model names, times, a running number for each session, token counts, counts of shell commands by kind, and limits.
- The file does not hold: prompts, answers, code, file contents, commands, full paths, session ids or account names.
- With `--summaries` it also holds short job names taken from session titles, first prompts and tool descriptions.
  Keys, tokens, e-mail addresses and home paths are removed by pattern. Patterns can miss things, so look through the
  file before you share it.

## What is read

| Source | Folder |
| --- | --- |
| Claude Code | `~/.claude/projects`, or `projects` in `CLAUDE_CONFIG_DIR` |
| Codex | `~/.codex/sessions`, or `sessions` in `CODEX_HOME` |

Only records on this computer are seen; cloud sessions are not. Claude Code deletes old records after a while, so a
long `--days` may find less than you expect.

When the records do not say something, the page says "unknown". A change of tool is blamed on a limit only when the
records show that limit. The exact rules are in [docs/FORMAT.md](docs/FORMAT.md).

![The week screen](docs/week.png)

## Development

```bash
python3 -m unittest discover -s tests   # the reader, the sample and the built page
python3 page/make_sample.py             # rebuild the invented sample
python3 build.py                        # rebuild dist/
node tests/browser.mjs                  # optional, needs playwright-core and Chrome
```

To add a source, write one `Source` class in `quota_metro.py` and add it to `SOURCES`. The page needs no change.
All test records are invented. Do not add real ones.

## Credits and license

MIT, see [LICENSE](LICENSE). The page uses the Libre Franklin typeface under the SIL Open Font License
([page/fonts/OFL.txt](page/fonts/OFL.txt)).

An independent project. It is not affiliated with, or endorsed by, Anthropic or OpenAI. Claude Code and Codex are
names of their products.
