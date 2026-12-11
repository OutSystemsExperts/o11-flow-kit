# Closing the lessons loop: design

Date: 2026-12-09. Status: approved on 2026-12-11.

## Why

The kit promises a loop: a project writes down what cost it a round, reads it back before planning, and offers the
generic part to the kit's maintainers. An audit of the loop (2026-12-08) found that the write side and the read side
work, and that the loop does not close:

- **An entry never leaves the list.** A corrected entry stays pending beside its correction, because "supersedes" is
  prose. A lesson the kit absorbed stays "not in any skill yet" for ever, because no command changes a status and
  the log is append-only.
- **Two statuses hide lessons.** An agent that writes "missing from the official skill" or "new in the skill" for a
  fresh lesson takes it out of `pending` and out of the share hint, although no skill carries it.
- **The scope criterion contradicts the kit.** The template says a lesson tied to "its environment" is a project
  lesson; the kit ships environment-conditional lessons as generic (G-015, G-023).
- **`share --file` skips the scope check**, and a lesson wrongly marked `project` is stuck: the refusal names no
  next step.
- **Nothing remembers the answer to "share it?"**: asked, declined, later, done.
- **Capture is prose only.** If the session ends or compacts before `add`, the lesson is lost. "Costs a round" is
  not defined. A project learns that rule 2 changed only if someone runs the setup skill again, and the setup skill
  detects one change only (whether rule 2 mentions `lessons.mjs`).

## Goals

1. An entry can leave `pending` (corrected, absorbed by a skill) without any line of the log being changed.
2. A scope or a status written wrongly can be corrected, by the same means.
3. The answer to "share it?" is recorded in the log, and the lessons still worth offering can be listed.
4. A fresh lesson cannot be hidden by a status that claims a skill carries it without saying where.
5. One scope criterion, the same sentence everywhere, that settles environment-conditional lessons.
6. `share` cannot prepare a text that nobody stated to be generic, by id or by file.
7. The agent is reminded to capture a lesson when a Service Studio MCP call fails and when it is about to finish,
   by a mechanism that does not depend on the agent remembering a rule, and that also works inside subagents, after
   a compaction and in a resumed session.
8. A project learns that the kit's rules changed without anyone having to remember to run the setup skill.

## Non-goals

- Publishing the two copies of the kit, and anything on the maintainers' side: the `lesson` label, an accept
  routine, a registry of retired G ids, version information in the issue body.
- Better privacy guards in `share` (hosts ending in .local, national id numbers, phone numbers, the false positives).
- Detecting a project lesson that duplicates a generic one. Checking that the section named by `covered (...)` exists.
- Hardening the lock of the script (a lock older than a minute is taken over without looking at its owner). It is
  as it was; `mark` writes through it exactly as `add` does.
- Two people appending to the same log on two machines: the appends conflict in git, as today. Section 11 gets one
  line on how to settle it (keep both blocks, in order, then run `check`).
- A path between projects, or to the official skill's repository. Promoting project lessons into the project's
  `AGENTS.md`. Reporting that a shipped G lesson is wrong.

## Anti-goals

The change fails, even if it works, if any of these happens:

- the script changes or deletes a line the user's log already holds (the one existing exception stays: cutting the
  example of the old template);
- anything is sent anywhere, or the hook writes a lesson, shares one, or stores what a tool was called with;
- the hook holds a session hostage: more than one blocked stop per reminder, or any failure of the hook that the
  user has to deal with;
- a file of the user's (`AGENTS.md`, `.claude/settings.json`) is changed without a yes, or loses anything it held;
- a log written by the new script cannot be read or appended to by the script of the previous kit version, or by
  hand without Node.js;
- a project whose `AGENTS.md` the user edited has those edits replaced without a yes.

## Constraints

- `lessons.mjs` stays one file, Node 18 or later, no dependency, no network. It runs on Windows, Linux and macOS (CI).
- The skill's folder is replaced by an update: nothing of the project is stored there.
- The kit has two published copies. Their only difference is the repository address, written by `tools/origin.mjs`.
  This change adds no new place that names the address.
- `tests/docs.test.mjs` reads every Markdown file of the repository, this one included: a command shown after the
  script's name must exist. That is why the commands below are written without the script's name.
- Everything the kit ships is in English.

## Approaches

How an entry's state changes after it was written. Three were considered, the user picked A.

- **A. Append only, with review records (picked).** The old entry never changes. A correction is a new entry with a
  `Supersedes` field; a change of state is a short record appended at the end. `pending` computes the state by
  reading the records. Keeps the written promise ("append-only"), reuses the write path that exists and is tested,
  and an older script ignores the new lines. Cost: by hand, the state of an entry is read at the end of the file.
- **B. Edit the line of the old entry.** Easiest to read by hand. Breaks the promise written in the template and in
  section 11, and every change of state rewrites the user's whole file, the riskiest write path of the script.
- **C. A state file beside the log.** The log stays intact, but there are two files to keep in git that can drift
  apart, and without Node.js the state is invisible.

**Where the reminder hook lives.** In the conversation the user picked a hook declared in the front matter of the
pitfalls skill, over a hook the setup skill writes into the project's settings and over no hook. Throwaway tests
run afterwards (Claude Code 2.1.340, a fake MCP server named `servicestudio`) changed the facts:

| | Front matter of the skill | `.claude/settings.json` of the project |
|---|---|---|
| Set-up | none | the setup skill adds it, on the user's yes |
| A failing MCP call in the main session | seen | seen |
| A failing MCP call inside a subagent | **not seen**, even when the subagent loads the skill | seen, with the subagent's id |
| After the session is resumed in a new process | **gone** until the skill is invoked again | still there |
| `PreCompact` | **never ran** | ran |
| After a compaction | still there | still there |

The pitfalls skill sends MCP work to subagents (its section 5), so the front matter would miss the common case.
**This document proposes the settings file**, and only that one: two mechanisms would remind twice. This is the one
decision here that reverses a choice the user made; it is the first item of "Calls made without asking".

## Design

### 1. The log gets two additions

**A `Supersedes` field on an entry.** Optional, the first field line of the entry, one or more L ids separated by
commas:

```
### L-014 · 2026-12-08 · merge-publish · Refresh before merge drops the edit chain
- **Supersedes:** L-003
- **Symptom:** ...
```

**A review record.** A heading of five parts, with an optional note line. It is appended at the end of the log like
an entry, and takes the next number of its own series (R-001, R-002, ...):

```
### R-001 · 2026-12-08 · L-007 · skill · covered (outsystems-mcp-pitfalls, section 3)
- **Note:** folded into the skill by the December update
### R-002 · 2026-12-08 · L-009 · share · declined
### R-003 · 2026-12-09 · L-004 · scope · generic
```

| Kind | Values | Meaning |
|---|---|---|
| `skill` | any Skill status that `add` accepts | The entry's Skill status from now on. |
| `scope` | `generic`, `project` | The entry's scope from now on. |
| `share` | `declined`, `later`, `prepared`, `submitted` | What became of the offer to share: the user said no; not now; the text and the link were handed to the user; the user said the issue was submitted. |

A record names one L entry of the same log, written before it. Records never name a G lesson or another record.
The value is the rest of the heading after the fourth separator, so a Skill value may hold ` · ` (logs in use have
such values). Records go at the end of the log, never inside an entry: the heading of a record ends the entry above
it, for this script and for the previous one. A record that `check` would reject (unknown kind, value or target)
changes nothing: every command ignores it.

### 2. The state of an entry

One pure function reads the parsed log and gives, for every L entry:

- **status**: the value of its last `skill` record, else its own Skill field;
- **scope**: the value of its last `scope` record, else its own Scope line when that line begins with the word
  `generic` or `project` (today `share` already reads a line that begins with "project" as project), else not
  stated;
- **superseded by**: the first later entry whose `Supersedes` names it, else nothing;
- **share**: the value of its last `share` record; without one, the share state of the entries it supersedes (a
  correction of a lesson the user declined to share is the same lesson); else nothing.

"Last" is the order in the file. Every command that used the Skill or Scope field of an entry (`pending`, `share`,
the hint of `add`) uses this state instead.

### 3. Commands

**`add`** accepts `supersedes`: an L id, several separated by commas, or a JSON list of ids. Checked under the lock,
against the log as it is then: every id must be an entry of the log, and must not be superseded already (the message
names the entry that superseded it, which is the one to supersede). An entry cannot supersede an entry of the same
batch. Nothing is written if a check fails, as today.

**`mark <L-id>`** (new) appends one record. Exactly one of `--skill <status>`, `--scope <generic|project>`,
`--share <declined|later|prepared|submitted>`; optional `--note <text>`, `--date <YYYY-MM-DD>` (today by default)
and `--dry-run`. It prints the R id. It refuses an id that is not in the log, and an entry that was superseded (the
message names the newer entry). It writes through the same path as `add`: the lock, the log read again under the
lock, the refusal when a code fence is left open, an append and nothing else. After `--scope generic` on an entry
that no skill covers fully, it prints a hint that is not the one of `add`: the entry is now listed by
`pending --shareable`, to be offered only if it was written in this conversation or the user asks (rule 2 keeps
"never offer an older entry unless the user asks").

**`pending`**

- lists a project entry when its *state* is pending (status partial, not in any skill yet, or unclassified) and it
  was not superseded;
- `--shareable` (new, project entries only) lists the entries still open for sharing, for when the user asks what
  could be shared: scope generic, status pending, not superseded, share empty, `later` or `prepared`. Each line
  shows the share state. `declined` and `submitted` close an entry;
- `--area` no longer fails silently: a name that is not one of the 16 areas nor a legacy name stops the command with
  exit code 2 (a wrong value of an option) and the "did you mean" of `add`; a legacy area on an entry
  (`reactive-ui`, `testing`, `data-model`, `access`) is matched by the area it maps to, and the legacy name is
  accepted in `--area` as well. A known area that matches nothing still exits 0;
- `--json` rows carry the state: `status` and `scope` are the state's values, plus `share` and `supersedes`;
- when the project's `AGENTS.md` holds the kit's rules with an older rules marker than the script expects, or none
  (see 6), it prints one note on stderr that names the setup skill. The file is looked for in the project root,
  which is the folder that holds `docs/outsystems/lessons-log.md`. No note when the log was given with `--log`,
  when there is no `AGENTS.md`, or when it does not hold the kit's rules.

**`show <id>`** prints the entry verbatim, then the records that name it, verbatim, in file order. For a superseded
entry it adds a note on stderr naming the newer entry. Stdout stays text of the log only.

**`check`** adds errors: a record whose target is missing or comes after it, whose kind or value is unknown, whose
R id repeats or does not increase; field lines of an entry (Symptom, Cause and the others) left under a record
heading, which means a record was written inside an entry; a `Supersedes` that names a missing entry, a later entry
or the entry itself.
It adds one warning: a Skill that starts with "missing from the official skill" or "new in the skill" and names no
section (see 4).

**`share`**

The rule: a text is prepared only when someone stated that *that text* is generic.

- `share <L-id>` prepares the entry's own text, so the entry's scope must be `generic` in its state. Scope
  `project`: refused, as today, also when the Scope line only begins with "project"; the message now gives the
  criterion in one sentence and the way to share a generalised version (the next item). It does not suggest
  changing the scope. Scope not stated: refused (today: prepared, with a note); the message gives both ways out,
  `mark --scope` after applying the criterion, or the file.
- `share <L-id> --file <lesson.json>` (new combination) prepares the file's text for that entry. The file must state
  `"scope": "generic"`. The entry's own scope is not asked: an entry written with the project's names in it can be
  `project` while its generalised version is not. This is the documented way to share a generalised version.
- `share --file <lesson.json>` alone still works, for a lesson that is not in the log, and the file must state
  `"scope": "generic"` too (today a file with no scope is accepted).
- By id, a superseded entry is refused and the newer one is named. An area that is not one of the 16 is refused; a
  legacy area is replaced by the area it maps to.
- **`share` writes the record.** Whenever an id was given and the text was printed, it appends
  `share · prepared` for that entry, through the same locked append as `mark`, unless that is already the entry's
  share state. If the record cannot be written, the text and the link stay printed, a note goes to stderr and the
  exit code is still 0. Then a hint on stderr: when the user answers, record `submitted`, `declined` or `later`
  with `mark`. `share` still sends nothing. Without an id it writes nothing.

### 4. The two statuses that hide lessons

"missing from the official skill" and "new in the skill" both say that the pitfalls skill carries the lesson, so
they must say where, as `covered` does: `missing from the official skill (outsystems-mcp-pitfalls, section 3)`.

- `add` and `mark --skill` refuse either status, and the alias "new in our skill", without a section in parentheses. The message says that a lesson no
  skill states yet is "not in any skill yet", and that the gap in the official skill can go in the text after the
  status.
- Entries already in a log keep being read as today (nothing to read), so the log of a project that used these
  statuses correctly does not fill `pending`. `check` warns about each one, and `mark --skill` corrects the ones
  that were wrong.
- Whether the section that is named exists is not checked, for these statuses as for `covered`: the refusal and its
  message are what make an agent stop and pick "not in any skill yet".

### 5. One scope criterion

The same wording in the template, in section 11 of the pitfalls skill, in the script's help and messages, and in the
hook's reminder; rule 2 carries the short form.

> **generic**: the lesson would hold in any OutSystems 11 project built through the Service Studio MCP, or in any
> such project under a condition you can state without naming anything of this project (a Service Studio or platform
> version, cloud or on-premises, a proxy, a quota). Write the condition in the lesson.
> **project**: it only makes sense here: this project's business rules, data, people, the names of its applications
> and modules, or a quirk of its own infrastructure that cannot be described without naming it.
> **The test**: could another team recognise when this bites, with nothing of this project named? Then it is generic.

Short form: "generic if another team could hit it with nothing of this project named (state the condition, such as
the Service Studio version); project otherwise."

A log that already exists keeps its old header: the script does not rewrite the user's file.

### 6. Rule 2 and the rules marker

**Rule 2** of `assets/AGENTS.md` is rewritten, and stays one paragraph. Its bold opening sentence, "**Read the
lessons the skill has not absorbed.**", does not change: it is how the setup skill finds the rule, as the opening
sentence of every rule is. What changes in it:

- `pending` is run with `--area` for the areas the task touches;
- a round is defined: a tool call, a publish or a plan step that failed or had to be redone, or a question to the
  user that the tools should have answered;
- a check at the end: before reporting a task as done, look back for anything that cost a round since the last
  entry, and add it then;
- the short form of the scope criterion;
- sharing is offered when no skill covers the lesson *fully* (the script's hint already works that way);
- the answer to the offer is recorded with `mark` (`share` records `prepared` by itself);
- a pending entry that a skill now states is marked `covered (section)` when it is read;
- a wrong entry is corrected by a new entry with `supersedes`, a wrong status or scope with `mark`;
- a subagent reports the lesson with its scope and its condition, besides symptom, cause, fix and cost.

**The marker.** `assets/AGENTS.md` gets one line under its heading: `<!-- o11-flow-kit rules: 2 -->`. The number
goes up whenever the text of a rule changes. Versions so far: 0 is the file whose rule 2 does not mention the
script, 1 is the file that mentions it and has no marker, 2 is this change.

**The setup skill** replaces its one-case test by the marker:

- the project's file holds the rules and its marker equals the asset's: leave it alone;
- the marker is lower or absent: for each rule that changed since the project's version (the skill carries the
  list: version 1 changed rule 2, version 2 changed rule 2), show the asset's text and replace that rule only on
  the user's yes. Then write the asset's marker, which says which version the user has reviewed. When the user
  kept a rule, the marker says so (`<!-- o11-flow-kit rules: 2, kept: rule 2 -->`), the report lists it, and the
  skill asks again only when a later version changes that rule;
- copying and appending the asset bring the marker with them.

**The note in `pending`** (see 3) is what makes this reach the project: the script holds the rules version it
expects, and a test keeps that number equal to the marker of the asset.

### 7. The reminder hook (Claude Code)

**Where.** Three entries under `hooks` in the project's `.claude/settings.json`, which the team shares through git.
Other hosts do not read that file, and have rule 2 alone.

| Event | Matcher | What the hook does |
|---|---|---|
| `PostToolUseFailure` | `mcp__servicestudio__.*` | Counts the failure. Adds the reminder to the context of the agent that made the call (the main session or a subagent), once per agent until the reminders are armed again. |
| `Stop` | (none) | In the main session: if calls failed since the log last changed, and it has not done so yet, blocks the stop once with the reminder and the number of failures. |
| `PreCompact` | (none) | Arms the reminders again: the text of the earlier ones is about to be summarised away. Prints nothing. |

**The setup skill installs it** as a fourth file of its part 1, for Claude Code only:

- no `.claude/settings.json`: it asks, and on a yes creates the file with the three entries;
- the file exists without them (no hook command in it names `lessons-hook.mjs`): it asks, and on a yes adds the
  three entries and changes nothing else in the file. A file that is not valid JSON is left alone and reported;
- the entries are there: leave it alone.

On a no it writes nothing and the report says the hook is not installed. The report also says how to turn it off.

**The script** is a second file of the pitfalls skill, `scripts/lessons-hook.mjs`, with no dependency and no import
of `lessons.mjs`. It reads the event from stdin and the mode from its argument. It never writes to the log and never
runs `add` or `share`.

**Finding the script.** The command in the settings is the same text in every project: `node -e "..."` with a few
lines that look for the script under `<project>/.claude/skills/outsystems-mcp-pitfalls/scripts/` (the project's
folder comes from the environment variable Claude Code sets for hooks) and then under the same path in the home
folder, and load the first one found. Double quotes outside, single quotes inside, no `$`, no backslash, no
backtick, a dynamic import or a `require`: the same text must run under bash, PowerShell and cmd. Not found (a
teammate without the kit, or the kit removed): one line on stderr, exit 0.

**State.** One small JSON file per session in the system's temporary folder
(`<tmp>/o11-flow-kit/<session id>.json`), created with mode 0600 and replaced whole (written beside, then renamed):

- `failures`: failed calls since the baseline;
- `baseline`: the log's path, size and modification time when the count started;
- `told`: the agents that got the failure reminder (the subagent's id, or "main");
- `stopTold`: whether the stop was blocked.

Nothing of a tool's input or of its error text is stored. Files older than seven days are deleted when the hook
runs. A session id that is not letters, digits, `-` or `_`: exit 0, nothing written. Two events at the same moment
may lose a count or remind twice; that is accepted.

**What each event does**, in this order:

1. Every event: if `failures` is above zero and the log's size or modification time differs from the baseline (an
   entry or a record was written, by the script or by hand), reset: `failures` 0, `told` empty, `stopTold` false.
   The hook finds the log the way the script does, from the event's working folder upwards; with no log, nothing
   ever differs.
2. Failure: if `failures` is zero, take the baseline. Add one. If this agent is not in `told`, print the reminder as
   additional context and add the agent.
3. Stop: if `stop_hook_active` is set, exit. If `failures` is above zero and `stopTold` is false, block with the
   reminder and set `stopTold`.
4. PreCompact: empty `told`, set `stopTold` to false.

So an agent that answers "nothing cost a round" is not asked again until the log changes or the context is
compacted, and an agent that writes the lesson is asked again only after new failures.

**The reminder** says: a Service Studio MCP call failed (at the stop: how many); if it cost a round, add the lesson
before reporting the task as done, with the exact command (the path of `lessons.mjs` beside the hook); the short
form of the scope criterion; a subagent reports the lesson to the session that started it and does not run `add`;
if nothing cost a round, say so in one line and go on. It does not mention sharing: `add` prints that hint when it
applies.

**It cannot get in the way.** Any error and any input it does not understand: exit 0, nothing printed.
`O11_LESSONS_HOOK=off` in the environment turns it off. Without Node.js the command fails and Claude Code goes on
(a failed hook does not block).

**Verified** on Claude Code 2.1.340 with a fake MCP server named `servicestudio` and the hooks in
`.claude/settings.json`: an MCP tool that answers with `isError` and one that answers with a protocol error both
raise `PostToolUseFailure`, with the tool name and the error text; the event is raised for a call made inside a
subagent, with the same session id and the subagent's id; the context added there reaches the model; a blocked
`Stop` makes the model go on once and the next `Stop` arrives with `stop_hook_active`; `PreCompact` runs on a manual
compaction; the hooks are active in a session resumed in a new process.

### 8. Texts

- **Section 11 of the pitfalls skill**: the two additions to the log, `mark`, the criterion, sharing a generalised
  version with the entry's id and `--file`, recording the answer, one line about the hook, one line about two
  people appending to the same log (keep both blocks in order, then run `check`). "Append-only" stays true and is
  said as such.
- **`lessons-log.template.md`**: the `Supersedes` line, the record format with its three kinds (also for writing by
  hand), the criterion, the two statuses with their section.
- **README**: the lessons loop (the commands, what leaves `pending`), sharing, updating (the marker and the note),
  a short paragraph on the hook (what it does, that it is Claude Code only, how to turn it off), and removing (the
  three entries stay in the settings file until the user deletes them, and do nothing without the kit).
- **The setup skill**: the fourth file of part 1, the marker in place of the one-case test, and both in the report.
- **The help text of `lessons.mjs`** (its first comment block) documents `mark`, the new options and the criterion.

### 9. Compatibility

- A log with records and `Supersedes`, read by the previous script: a record heading is not an entry (it only ends
  the entry above it) and the field is unknown, so both are ignored. Superseded and re-marked entries show as
  pending again; `add` and `check` work. Verified by reading the previous parser. The test for it runs a frozen copy
  of the previous script (commit b8f1db6) kept in `tests/fixtures/`, with its repository constant replaced by a
  placeholder so the fixture names no origin; CI checks out one commit only, so the script cannot come from git.
- A log without any of this, read by the new script: no change in what `pending` lists, except entries whose area
  is a legacy name, which `--area` now finds.
- Calls that worked before and are refused now, on purpose, each with a message that says what to type instead:
  1. `share --file` when the file does not state `"scope": "generic"`;
  2. `share <L-id>` when the entry states no scope;
  3. `add` with "missing from the official skill", "new in the skill" or "new in our skill" and no section;
  4. `pending --area` with a name that is neither an area nor a legacy name (it printed empty lists and exited 0).
- One command that only read now writes: `share <L-id>` appends its record. `share <L-id>` together with `--file`
  was a usage error and is now accepted.

### 10. Tests

All in the style of the existing suites (`node:test`, the script run as a process).

- `tests/lessons.test.mjs`: the state function through the commands (last record wins, superseded entries, chains);
  `mark` (each kind, each refusal, the lock with parallel runs mixing `add` and `mark`, the open fence, CRLF and
  BOM logs, `--dry-run`); `add` with `supersedes`; `pending --shareable` and the area checks; `show` with records;
  every new error and warning of `check`; `share` by id, by file and by both (each refusal, the record written
  once, the record failing while the text stays printed, a value with the separator in it, share state inherited
  through `Supersedes`); records that `check` rejects having no effect; the rules note of `pending`; the frozen
  previous script against a new log. The existing tests that pin the four refused calls of section 9 are rewritten.
- `tests/hook.test.mjs` (new, added to the list in `ci.yml`): the four steps of section 7 with a state folder given
  by an environment variable; the reminder once per agent; the stop blocked once and never with `stop_hook_active`;
  the log changing, including getting smaller (the first `add` on a log with the old template's example); the
  switch; broken input; a bad session id; nothing written outside the state folder.
- `tests/shipped.test.mjs`: the hook entries the setup skill shows are valid JSON; the command of each, run
  against a temporary project, finds the script in the project and in a fake home folder, and exits 0 when it is in
  neither, through the system's shell and, on Windows, through both cmd and PowerShell; the rules marker of the
  asset equals the version the script expects.
- `tests/docs.test.mjs` needs no change: it reads the commands from the help text.

## Premises that could not be verified here

1. **The real Service Studio MCP reports its failures as errors.** The hook fires on what the server marks as an
   error (verified with a fake server). If the real server reports some failures as ordinary results that carry an
   error message, the hook does not see those, and the check at the end of rule 2 is what remains. To verify once
   with Service Studio open, after the change: make a call fail and see the reminder arrive.
2. **How often routine failures happen.** The pitfalls skill treats some failures as normal (a busy Service Studio,
   a token that timed out, a blocked publish). Each one starts a count, and the next stop is blocked once. If that
   proves noisy in real sessions, the remedy is a narrower matcher (the tools that write: apply, merge, publish,
   refresh), a one-line change in the settings entry.
3. **Windows.** The hook command and the state folder are covered by CI on Windows, not by a real Claude Code
   session there.
4. **Older Claude Code.** Only 2.1.339 and 2.1.340 were tried. What a version without the `PostToolUseFailure`
   event does with the entry was not tried.

## Calls made without asking

To check while reading; each can be changed without touching the rest.

1. **The hook goes in the project's settings file, not in the skill's front matter**, against the choice made in
   the conversation, for the reasons in "Approaches". Going back to the front matter means: no set-up step, and no
   reminder for subagents, after a resume, or re-armed by a compaction.
2. **The stop is blocked once per reminder** (not just noted): a note at that point would reach the model only on
   the user's next message. A reviewer argued for no blocked stop at all in this delivery, because routine failures
   would block one stop in most sessions (premise 2). The alternative is the failure reminder alone.
3. Records carry an explicit kind (`skill`, `scope`, `share`), one more part than the sketch shown in the
   conversation, so a value is never guessed from its wording.
4. `share <L-id>` writes the `prepared` record itself; the user's answer is recorded with `mark`.
5. `pending --shareable` is added, so the share records have a reader.
6. The `--area` fixes are included: they are the same kind of defect as the two statuses (a lesson silently not
   listed).
7. A text is shared only when it was stated to be generic: by the entry's scope for the entry's text, by the file
   for the file's text. The refusal of a `project` entry does not suggest changing its scope.
8. The share state passes from an entry to the one that supersedes it.
9. The hook's script is a separate file, keeps its state in the system's temporary folder, and is turned off with
   `O11_LESSONS_HOOK=off`.
10. The hook is written to `.claude/settings.json` (shared by the team), not to the personal `settings.local.json`.
11. The setup skill writes the new marker when the user keeps an old rule, and records which rule was kept, so it
    does not ask again for the same version.
12. The rules-changed note is printed by `pending` only.
13. Entries that already use the two statuses without a section are still read as "nothing to read", with a warning
    in `check`; the section that is named is not checked to exist.
14. Records stay level-three headings, like entries. A reviewer proposed a deeper heading so that a record written
    by hand inside an entry would not cut it; the previous script would then print every record as part of the
    last entry of the log. `check` reports the misplaced record instead.

## Left to the builder

- The names of functions and constants, and how the append path of `add` is shared with `mark`.
- The exact wording of messages, hints, the reminder and rule 2, within what sections 5 to 7 fix.
- The exact text of the `node -e` command, within the limits of section 7.
- How the setup skill shows the three entries (a block in its text or an asset file).
- The order of the work and its split into tasks.
