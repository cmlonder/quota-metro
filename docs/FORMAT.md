# File format, version 1

The reader writes one UTF-8 JSON object. The page accepts a file only when `format` is `"quota-metro"` and
`version` is `1`. A change that would break an existing page raises `version`; new optional fields do not.
Readers of the file must ignore fields they do not know.

All times are UTC, ISO 8601, ending in `Z`. `null` always means "the records do not say". Nothing is guessed.

```json
{
  "format": "quota-metro",
  "version": 1,
  "generated": "2026-03-12T18:00:00Z",
  "from": "2026-03-04T18:00:00Z",
  "to": "2026-03-12T18:00:00Z",
  "options": {"days": 8, "projectNames": true, "summaries": false},
  "sources": [{"id": "claude-code", "name": "Claude Code"}, {"id": "codex", "name": "Codex"}],
  "projects": [{"id": "p1", "name": "paper-boats"}],
  "runs": [],
  "limits": [],
  "switches": [],
  "coverage": []
}
```

## `sources` and `projects`

`id` is unique in its list, `name` is what the page shows. With `--hide-projects` names are `Project 1`,
`Project 2`, and `options.projectNames` is `false`. Work whose folder is not in the records belongs to a project
with `"name": null`. Work in the home folder itself or in a temporary folder has the names `(home folder)` and
`(temporary folder)`. A session that moves from a project to one of those keeps its project.
Plain folders inside another project's folder belong to that project; repositories stay apart.

## `runs`

A run is a stretch of work by one model in one session and project. A gap of more than 15 minutes (Claude Code) or
60 minutes (Codex) starts a new run.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | `r1`, `r2`, in order of start |
| `project` | string | project `id` |
| `source` | string | source `id` |
| `thread` | string or null | `t1`, `t2`: runs of one session share it. It is a running number, not the session's own id. Files made before this field existed still open |
| `model` | string or null | as written in the record; null when it is missing or looks like a key or an address |
| `start` | time | |
| `end` | time or null | at most 31 days after `start` |
| `kind` | `"main"`, `"subagent"`, `"called"` | `called`: another agent started it, either by a shell command or inside that agent's own scratch folder |
| `caller` | string or null | run `id` of the agent that called it |
| `headless` | boolean | started without a person at the prompt, such as `codex exec` |
| `tokens` | integer or null | input, output and cache writes; cache reads are left out |
| `tools` | integer | number of tool calls |
| `commands` | object | shell commands counted by kind: `git`, `github`, `test`, `build`, `package`, `script`, `files`, `web`, `agent`, `other` |
| `outcome` | `"done"`, `"interrupted"`, `"limit"`, `"error"` or null | |
| `summary` | string or null | at most 120 characters; always null unless `--summaries` was given |

## `limits`

One entry each time a source refused to work because a usage limit was reached. Repeats of the same limit in the
same project with the same reset time are one entry, at the first time.

| Field | Type | Meaning |
| --- | --- | --- |
| `source` | string | source `id` |
| `project` | string | where it was hit |
| `at` | time | |
| `window` | `"5h"`, `"weekly"`, `"model"` or null | which limit |
| `resets` | time or null | |
| `run` | string or null | the run it stopped |

## `switches`

| Field | Type | Meaning |
| --- | --- | --- |
| `project` | string | project `id` |
| `at` | time | start of the new run |
| `from`, `to` | `{"source", "model"}` | at least one of the two differs |
| `reason` | `"limit"` or `"unknown"` | |
| `limit` | integer or null | index into `limits`; set only when `reason` is `"limit"` |
| `run` | string | the new run |

How a switch is found:

1. **Another source.** Among a project's `main` runs in order of start, the source changes, the new run starts no
   more than 12 hours after the old one ended (or hit its limit), and the old source is not used again in that
   project within 30 minutes. A headless run counts only when the reason is a limit.
2. **Another model.** In one session, the main model changes within 12 hours.

The reason is `"limit"` only when the records show the old source hitting a limit after the old run started and
before the new run, the limit had not reset yet, and the old source did no work in between. A limit on one model
explains a change of model, not a change of source. When the record has no reset time, the limit counts for one hour.
Everything else is `"unknown"`.

## `coverage`

One entry per source: `source`, `files` (read), `runs`, `projectKnown`, `modelKnown`, `endKnown` (run counts),
`badLines`, and `found` (`false` when the folder does not exist).
