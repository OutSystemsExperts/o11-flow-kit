# Closing the lessons loop: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** an entry of the project lessons log can leave `pending` (corrected, absorbed, re-scoped) without a line of
the log being changed; the answer to "share it?" is recorded; nothing is shared that nobody stated to be generic;
and a reminder hook asks the agent to write a lesson after a failed Service Studio MCP call.

**Architecture:** `lessons.mjs` learns to read review records (`### R-NNN`) and a `Supersedes` field, and one pure
function turns the parsed log into a state per entry that every command reads. One locked append path writes
entries (`add`), records (`mark`) and the `prepared` record of `share`. A separate script, `lessons-hook.mjs`, is
called by three hook entries that the setup skill writes into the project's `.claude/settings.json`. The texts
(rule 2, the template, section 11, the setup skill, the README) follow.

**Tech stack:** Node.js 18 or later, ES modules, `node:test`, no dependencies.

**Spec:** `docs/superpowers/specs/2026-12-09-lessons-loop-closure-design.md` (approved 2026-12-11). Read it before
any task: the plan fixes what the spec left open and does not repeat what it settles.

## Global constraints

- `lessons.mjs` stays one file, Node 18+, no dependency, no network; it imports only `node:fs`, `node:os`,
  `node:path`, `node:process`, `node:url` (the existing test "the script imports only the allowed modules" holds).
- `lessons-hook.mjs`: no dependency, no import of `lessons.mjs`, same allowed imports, never writes the log, never
  runs `add` or `share`, stores nothing of a tool's input or error text, always exits 0.
- Windows, Linux and macOS, Node 18, 22 and 24 (the CI matrix). Tests run the scripts as processes.
- The script never changes or deletes a line the log holds; the one exception stays the cut of the old template's
  example.
- Exit codes: 0 ok, 1 validation failure or refusal, 2 usage error or file not found.
- Nothing of the project is stored in a skill folder (an update replaces it).
- No new place names the repository address: `DEFAULT_REPO` in `lessons.mjs` stays the only one in the scripts; the
  frozen fixture uses the placeholder `owner/repository`.
- Everything the kit ships is in English.
- The scope criterion: the whole block of the spec (section 5, three sentences: generic, project, the test) in the
  help text, in the message of `add` for a bad scope, in the template and in section 11; the short form only in
  rule 2 and in the hook's reminder; one sentence in the refusals of `share` (spec section 3).
- `tests/docs.test.mjs` reads every Markdown file, this plan included: a command shown after the script's file name
  must be a command in the help text. Write new commands in texts only once the task that adds them has landed.
- The help text is the first comment block of `lessons.mjs`. `tests/docs.test.mjs` reads each command from a line
  that starts with exactly two spaces and the command's name, and that command's options from the same line only.
- Commits: plain messages in the style of the repository (subject line, optional body). No AI attribution, no
  `Co-Authored-By`, no mention of review tools. Never push: pushing needs the user's authorization, and the two
  origins never get the same push.

## Waves and models

Tasks that touch the same file never run together. Each task of a wave runs in its own worktree
(`isolation: "worktree"`); after the wave, its commits are merged into `lessons-loop-closure` (the files are
disjoint, so the merges are clean) and the whole suite runs once before the next wave.

| Wave | Tasks (in parallel) | Needs |
|---|---|---|
| 1 | Task 1 (read side of the log), Task 5 (hook script) | the spec |
| 2 | Task 2 (`mark`, `supersedes`, the append path), Task 6 (hook entries and the command that finds the script) | Task 1; Task 5 |
| 3 | Task 3 (the two statuses, `--area`, `--shareable`, the rules note) | Task 2 |
| 4 | Task 4 (`share`), Task 7 (rule 2, setup skill, README), Task 8 (template, section 11) | Task 3; Task 6 |

| Task | Model | Why |
|---|---|---|
| 1 to 6 | Sonnet 5.5 | Implementation with TDD over a large file and a test suite of 2000 lines; no security, migration or money in the task itself (the privacy guards of `share` are not changed). |
| 7, 8 | Sonnet 5.5 | Prose bound to exact wording from the spec, with the docs and shipped tests to keep green; needs judgment, not only edits. |
| Reviewer of each task | Sonnet 5.5 | Per the user's rule for task reviewers. |

## Review focus

Inputs the spec implies and no spec-listed test exercises, most likely first. Each has its test in the task named.

1. A record written by hand in another case, or with ids without leading zeros
   (`### R-4 · 2026-12-09 · l-7 · Share · Declined`): it takes effect like `R-004 … L-007 · share · declined`
   (Task 1).
2. Two later entries both name the same id in `Supersedes` (two branches merged): the entry is superseded by the
   first of them, in file order, and both later entries are read normally (Task 1).
3. `mark` on a log that still holds the old template's example: the example is cut exactly as `add` cuts it, and the
   record is `R-001` (Task 2).
4. Failures only inside subagents, then the main session's `Stop`: the stop is blocked once, because the count
   belongs to the session, not to the agent (Task 5).
5. A project `AGENTS.md` saved with CRLF and a byte order mark, whose marker is current: `pending` prints no rules
   note (Task 3).

## Decisions the spec left to the builder

Fixed here so that every task reads the same thing.

- **Reading a record.** Heading `/^### R-(\d+)(.*)$/` after `## Entries` and outside fences, the rest empty or
  starting with ` · `. Parts after the id: date, target, kind, then the value is every remaining part joined with
  ` · `. Fewer than four parts is a malformed record. Kind and the values of `scope` and `share` are compared in
  lower case; the target is read with `parseId` (any case, leading zeros optional) and must be an L id. A `skill`
  value is valid when `skillProblem(value)` (the rule of `add`) returns null, so Task 3's stricter rule applies to
  records as well.
- **A record takes effect** when its target, kind and value are valid (spec 1, the parenthesis). A repeated or
  non-increasing R id, a date that is not a real day and entry field lines under the heading are reported by
  `check` but do not cancel the record.
- **Supersedes.** The field value split on commas and trimmed. A token that is not an L id, names an entry that is
  not in the log, names the entry itself or an entry written after it, is a `check` error and has no effect.
  An entry is superseded by the first later entry, in file order, whose valid `Supersedes` names it.
- **Share state inherited from several superseded entries:** the first present in this order: `declined`,
  `submitted`, `prepared`, `later` (the user's closing answer is never re-opened by a merge of two lessons).
  Inheritance runs through chains (A superseded by B superseded by C: C inherits from B, which inherits from A).
- **Scope of the state:** last valid `scope` record; else `/^(generic|project)\b/i` on the Scope field, lower-cased;
  else null. `check` keeps its present warning for a Scope that is not exactly `generic` or `project`.
- **`mark` exit codes:** a wrong `--scope`, `--share` or `--date` value, no kind or two kinds, a G id or no id:
  2. A `--skill` value that `add` would refuse, an id not in the log, a superseded entry: 1.
- **`pending --area` with an unknown name:** exit 2 through `CliError(message, 2)` without the usage text; the
  message lists the 16 areas, like `add`'s message for an unknown area.
- **`pending --shareable` line:** `L-007 · ui · Title · share: <state>`, the state being `not asked` when there is no
  share state. Section title: `Project lessons open for sharing (N)`. No generic section.
- **`show`** prints the entry, then every record whose target is that entry, each verbatim, joined by one line
  ending (no blank line between an entry and its records); several ids stay separated by a blank line.
- **An append with nothing to append writes nothing.** When `makeBlocks` returns no block, `planAppend` reports it
  and `appendUnderLock` neither cuts the old template's example nor adds a line ending: the log's bytes stay as they
  were.
- **The hook** ignores a failure event whose `tool_name` does not start with `mcp__servicestudio__` (protects
  against a wider matcher written by hand); every other failure event counts, as the spec says. Its state folder is `O11_LESSONS_HOOK_STATE_DIR` when set (tests), else `<os.tmpdir()>/o11-flow-kit`.
- **The hook entries** live in a new asset, `skills/o11-flow-setup/assets/claude-settings-hooks.json`, which the
  setup skill reads and the shipped tests parse and run.

---

### Task 1: Records, `Supersedes` and the state of an entry (read side)

**Files:**
- Modify: `skills/outsystems-mcp-pitfalls/scripts/lessons.mjs` (parsing 272-376, `toRow` 656, `cmdPending` 671,
  `cmdShow` 711, `cmdCheck` 787)
- Test: `tests/lessons.test.mjs`

**Interfaces:**
- Produces, used by Tasks 2 to 4:
  - `parseEntries(text)` also returns `records: Record[]`. `Record = { kind: 'R', num, id, date, target, recordKind,
    value, fields, entryFieldLines: string[], malformed: boolean, start, end, raw }`; `target` is the text as written.
    Entries get `supersedes: string[]` (the tokens of their Supersedes field).
  - `skillProblem(skill: string): string | null`: the message `add` gives for a bad Skill value (unknown status;
    `covered` without a section), or null. `normalizeLesson` calls it.
  - `recordIssue(record, parsed): string | null`: why a record has no effect (target, kind or value), or null.
  - `entryStates(parsed): Map<number, State>` keyed by entry number, `State = { status, scope, supersededBy:
    string | null, share: string | null, supersedes: string[] }`; `supersedes` holds the valid targets as canonical
    ids (`L-003`), `supersededBy` the canonical id of the newer entry.
  - `canonicalId(num: number): string` → `L-${pad(num)}`.
  - `isPendingState(state): boolean` → `PENDING.has(state.status) && !state.supersededBy`.

- [ ] **Step 1: Write the failing tests.** Add a helper `record({ id, date = '2026-12-08', target, kind, value, note })`
  returning the record's lines, and a `describe('records and supersedes: reading', …)` with these tests:
  - `a skill record takes an entry out of pending, and the last record wins`: `L-001` not in any skill yet, then
    `R-001 · L-001 · skill · covered (outsystems-mcp-pitfalls, section 3)` → `pending --project-only --json` is `[]`;
    add `R-002 · L-001 · skill · partial` → `L-001` listed with `status: 'partial'`.
  - `a record that names an entry written after it has no effect`; `a record of unknown kind, unknown value or a
    missing target has no effect`; `a skill record whose value add would refuse has no effect` (value `covered`).
  - `a scope record sets the scope of the state` (`--json` row `scope: 'project'` after `scope · project` on a
    generic entry); `a Scope line that begins with the word generic or project is read as that scope`
    (`generic (any project)` → `'generic'`, `Project-specific` → `'project'`, `everywhere` → `null`).
  - `a superseded entry is not listed, its correction is`; `a chain lists only the last entry`;
    `Supersedes naming the entry itself, a later entry or a missing entry has no effect` (the old entry stays listed).
  - `two later entries naming the same id: the first supersedes it` (Review focus 2; both later entries listed).
  - `--json rows carry share and supersedes`: keys are `['area','date','fields','id','phase','scope','share','source',
    'status','supersedes','title']`; a G row has `share: null, supersedes: []`; `supersedes` of `L-002` is
    `['L-001']`.
  - `the share state is inherited through Supersedes, through a chain, and closed answers win`
    (`L-001` declined, `L-002` later, `L-003` supersedes both → `share: 'declined'`; `L-004` supersedes `L-003` →
    `'declined'`; a share record on `L-004` overrides).
  - `a record in another case or without leading zeros takes effect` (Review focus 1).
  - `a record whose R id repeats or goes down still takes effect` (`check` reports it; `pending` follows it).
  - `show prints the entry, then its records, verbatim and in file order`: expected stdout is the entry block, `\n`,
    the two record blocks joined by `\n`; a record of another entry is not printed. `show L-001 L-002` keeps one
    blank line between the first entry's last record and the second entry.
  - `show on a superseded entry notes the newer one on stderr only` (`/L-003.*superseded by L-014/`; stdout is log
    text only).
  - `a record heading ends the entry above it`: an entry, then a record, then field lines → the entry keeps only the
    fields above the record.
  - `check reports every new record and Supersedes error`: one log per case, each asserted with exit 1 and the
    message: target missing, target written after, unknown kind, unknown value, malformed heading, target not an L
    id, repeated R id, decreasing R id, entry field lines under a record (`/inside an entry/`), Supersedes missing /
    later / itself / not an id. The first line keeps the form `N entries, E errors, W warnings` (records are not
    counted as entries).
  - `a clean log with records and Supersedes passes check --strict`.
  - `a CRLF log with a byte order mark and records reads like its LF twin` (`pending --json` and `show` equal).

- [ ] **Step 2: Run them and see them fail.**
  Run: `node --test --test-name-pattern "records and supersedes" tests/lessons.test.mjs`
  Expected: FAIL (records are not parsed; `--json` keys differ).

- [ ] **Step 3: Implement** the interfaces above. `parseEntries` builds records beside entries from the same heading
  list; `makeEntry` sets `supersedes`. `cmdPending` filters with `isPendingState` and `toRow(entry, state)` adds
  `share` and `supersedes` and takes `status` and `scope` from the state (G rows unchanged plus `share: null,
  supersedes: []`). `cmdShow` follows "Decisions". `cmdCheck` adds the record and Supersedes errors, prefixed with the
  record's id (`R-001: error: …`), and a warning for a record date that is not a real day. `share` and `add` are not
  touched in this task. Update the existing `--json` shape test to the new key list.

- [ ] **Step 4: Run the whole suite.**
  Run: `node --test tests/lessons.test.mjs tests/docs.test.mjs tests/shipped.test.mjs tests/origin.test.mjs`
  Expected: PASS, no existing test changed except the `--json` key list.

- [ ] **Step 5: Commit.** `git add` the two files; message `Lessons log: read review records and Supersedes into one state per entry`.

---

### Task 2: `mark`, `add` with `supersedes`, one locked append path

**Files:**
- Modify: `skills/outsystems-mcp-pitfalls/scripts/lessons.mjs` (help block 1-62, `FIELD_NAMES` 96, `normalizeLesson`
  439, `formatBlock` 503, `planAppend` 547, `cmdAdd` 744, `COMMANDS` 137, `shareCommand` 738)
- Create: `tests/fixtures/lessons-previous.mjs`
- Test: `tests/lessons.test.mjs`

**Interfaces:**
- Consumes: Task 1's `parseEntries`, `entryStates`, `skillProblem`, `canonicalId`, `isPendingState`.
- Produces, used by Task 4:
  - `planAppend(logText: string, makeBlocks: (parsed) => { ids: string[], blocks: string[][] })` → the same plan
    object as today, plus `empty: true` when `makeBlocks` returned no block. It keeps the open-fence refusal
    (message ends "run the command again. Nothing was written."), the cut of the example and the line endings;
    `makeBlocks` validates against the log as parsed and numbers the blocks.
  - `appendUnderLock(logFile: string, makeBlocks)` → plan: `withLock`, read the file again, `planAppend`, then
    `commitPlan` unless the plan is empty.
  - `recordBlocks({ target: number, kind, value, note, date })` → a `makeBlocks` that refuses a missing or
    superseded target (CliError 1, naming the newer entry) and gives the next R id (highest R number in the log + 1,
    `pad` 3).
  - `scriptCommand(words: string, opts)` → `node <script> <words>[ --log <path>]`, with the script relative to the
    current folder and both paths quoted when they hold a space, exactly as `shareCommand` does today
    (`tests/lessons.test.mjs` "a log given with --log is passed on to the share command" stays unchanged).
    `shareCommand` becomes a use of it.

- [ ] **Step 1: Write the failing tests** (`describe('mark', …)`, `describe('add: supersedes', …)`,
  `describe('the previous script reads a new log', …)`):
  - `mark writes one record of each kind and prints its id`: for `--skill "covered (outsystems-mcp-pitfalls,
    section 3)"`, `--scope generic`, `--share declined`: stdout `R-001\n` … ; the log is the old bytes followed by
    `\n### R-001 · 2026-12-09 · L-001 · skill · covered (outsystems-mcp-pitfalls, section 3)\n` (with `--date
    2026-12-09`); with `--note "folded\n in"` a line `- **Note:** folded in` follows.
  - `R ids follow the highest R id, whatever the L ids`; `add after mark gives the next L id`.
  - `a skill value may hold the separator` (`partial · one variant` written and read back as the state's status).
  - each refusal, nothing written and no lock left: no kind or two kinds (2), `--scope other` (2), `--share maybe`
    (2), `--date 2026-02-30` (2), `--skill whatever` (1, lists the statuses), `--skill covered` (1), `L-404` (1),
    `G-001` (2), no id (2), a superseded entry (1, `/L-002/`), no log (2, `/o11-flow-setup/`), an open fence (1).
  - `--dry-run prints the record, writes nothing and works while another run holds the lock`.
  - `mark keeps CRLF, the byte order mark and a log without a final line ending`.
  - `mark on the old template cuts its example like add` (Review focus 3: stdout `R-001`, the example gone, stderr
    `/removed the example/`).
  - `after --scope generic on an entry no skill covers fully, a hint names pending --shareable`; no hint for
    `--scope project` or for an entry whose state is covered.
  - `six adds and six marks at once all land` (spawn twelve processes like the existing concurrency test, with
    `O11_LESSONS_LOCK_WAIT_MS: '60000'`): distinct L and R ids, `check` 0 errors, no lock.
  - `supersedes as a string, a list of ids in a string, or a JSON list`: the block's first field line is
    `- **Supersedes:** L-001, L-002`; `"l-1"` is written `L-001`.
  - `supersedes refusals write nothing`: a missing entry, an entry already superseded (`/superseded by L-002/`), an id
    the same batch creates, two entries of one batch superseding the same id, a value that is not an id; each exit 1;
    `--dry-run` refuses the same.
  - `two adds at once that supersede the same entry: one lands, the other is refused` (the check runs on the log read
    under the lock).
  - `the previous script reads a log written by this one`: build with `add` (one entry superseding another) and three
    `mark`s, then run `tests/fixtures/lessons-previous.mjs` with `--generic` on it: `check` exits 0 with
    `/^\d+ entries, 0 errors/`; `pending --project-only --json` lists both entries; `show L-002` prints the entry
    without any `### R-` line; its `add` appends the next L id; afterwards this script's `check` still has 0 errors
    and the records still apply.
  - In `describe('usage')`, add `mark` to the commands and `--skill`, `--scope`, `--share`, `--note`, `--date` to the
    options.
  - Rewrite nothing else: the hint tests that use the two statuses without a section change in Task 3.

- [ ] **Step 2: Run them and see them fail.**
  Run: `node --test --test-name-pattern "mark|supersedes|previous script|usage" tests/lessons.test.mjs`
  Expected: FAIL (`Unknown command "mark"`).

- [ ] **Step 3: Create the fixture.** Run `git show b8f1db6:skills/outsystems-mcp-pitfalls/scripts/lessons.mjs`,
  replace the string `'OutSystemsExperts/o11-flow-kit'` with `'owner/repository'`, save as
  `tests/fixtures/lessons-previous.mjs`. Check: `node tools/origin.mjs` still names one owner.

- [ ] **Step 4: Implement.** `supersedes` joins `FIELD_NAMES`; `normalizeLesson` (full) accepts a string or a list,
  parses each token with `parseId` (L only, else an error), dedupes, keeps canonical ids; `formatBlock` writes the
  Supersedes line first when the list is not empty. `add`'s `makeBlocks` checks each id against the parsed log
  (exists, not superseded, not created by this batch, not superseded twice in the batch). `mark` options:
  `{ skill: true, scope: true, share: true, note: true, date: true, 'dry-run': false }`; the record block is the
  heading plus an optional `- **Note:**` line; the scope hint follows the spec (section 3, `mark`). Help: one or more
  lines starting `  mark <L-id> …` that hold every option, a line for the `supersedes` input field, and the record
  format in one sentence.

- [ ] **Step 5: Run the whole suite.** Same command as Task 1 Step 4. Expected: PASS.

- [ ] **Step 6: Commit.** Message `Lessons log: mark records a change of state, add takes supersedes`.

---

### Task 3: The two statuses, `--area`, `--shareable` and the rules note

**Files:**
- Modify: `skills/outsystems-mcp-pitfalls/scripts/lessons.mjs` (help block, `STATUS_LIST` 88, `skillProblem`,
  `cmdPending`, `cmdCheck`)
- Modify: `skills/o11-flow-setup/assets/AGENTS.md` (one line under the heading)
- Test: `tests/lessons.test.mjs`, `tests/shipped.test.mjs`

**Interfaces:**
- Consumes: Task 1's state, Task 2's `mark`.
- Produces: `RULES_VERSION = 2`; `canonicalArea(area: string): string` (legacy name → its area, lower case);
  help lines that Task 8's shipped test reads: the statuses written `covered (section)`, `partial`,
  `missing from the official skill (section)`, `new in the skill (section)` (also `new in our skill`),
  `not in any skill yet`.

- [ ] **Step 1: Write the failing tests.**
  - `add and mark refuse the two statuses without a section`: for each of `missing from the official skill`,
    `new in the skill`, `new in our skill`, `new in the skill: our own finding`: `add` exits 1 with
    `/not in any skill yet/` and `/section/`, nothing written; `mark L-001 --skill <value>` the same. With
    `(outsystems-mcp-pitfalls, section 3)`, in any case, both accept.
  - `a hand-written record with a bare status has no effect, and check reports it`.
  - `entries already written with a bare status are still not listed, and check warns once for each`
    (exit 0 without `--strict`; the old log fixture's `new in our skill (SKILL.md section 2)` gets no warning).
  - Rewrite the existing tests that pin `add` accepting a bare status (search `missing from the official skill` and
    `new in the skill` in `tests/lessons.test.mjs`): "every status is accepted" in `add: validation`, and the two
    tests of `add: the hint to share` that add entries with those statuses (give them a section). The `pending`
    fixture entries `L-004`, `L-005` and the `--json status` test stay as they are (read side unchanged).
  - Add `--shareable` to the options of `describe('usage')`.
  - `--area with an unknown name exits 2 and lists the 16 areas` (stdout empty); `--area takes a legacy name and
    finds entries written with it or with its area` (`testing` → `L-` entries of area `tests` and `testing`);
    `--area reactive-ui also lists the generic lessons of area ui`; the existing "no match" test stays.
  - `pending --shareable`: a log with generic+none (listed, `share: not asked`), generic+none+`later` (listed),
    generic+none+`prepared` (listed), generic+none+`declined` and `submitted` (not), project (not), generic+covered
    (not), superseded (not), project made generic by a record (listed). Exact stdout:
    `Project lessons open for sharing (N)` then the lines. `--json` rows filtered the same, `share` set;
    `--shareable --generic-only` exits 2; `--area` filters it.
  - `pending notes a rules change`: a project root (the folder of `docs/`) with `AGENTS.md` = the asset with marker
    `1` → stderr `/rules.*o11-flow-setup/`, stdout unchanged; marker `2`, `2, kept: rule 2`, `3` → no note; kit rules
    without a marker → note; no `AGENTS.md`, an `AGENTS.md` without the kit's rules, or `--log` given → no note;
    CRLF with a byte order mark and marker `2` → no note (Review focus 5).
  - In `tests/shipped.test.mjs`: `the rules marker of the asset is the version the script expects`: a temporary
    project with the shipped template as its log and `assets/AGENTS.md` copied as its `AGENTS.md` → `pending` prints
    no rules note; the same with the marker's number lowered by one → it prints it.

- [ ] **Step 2: Run them and see them fail.**
  Run: `node --test --test-name-pattern "status|area|shareable|rules" tests/lessons.test.mjs tests/shipped.test.mjs`
  Expected: FAIL.

- [ ] **Step 3: Implement.** `skillProblem` requires the section in parentheses for the two statuses and the alias,
  with the message of the spec (section 4). `check` warns `Skill "missing from the official skill" names no section;
  if no skill states the lesson, it is "not in any skill yet"` (wording free). `pending`: validate `--area` names,
  match with `canonicalArea` on both sides; `--shareable` per "Decisions"; the rules note per the spec (section 3):
  project root = `path.dirname` three times from the log found by the search, file decoded with `decode`, kit rules
  recognised as the setup skill does (the heading, or both "**Load the skills first.**" and "**Signatures
  first.**"), marker `/<!--\s*o11-flow-kit rules:\s*(\d+)[^>]*-->/`. Add `<!-- o11-flow-kit rules: 2 -->` on the line
  after the heading of `assets/AGENTS.md`, followed by the blank line that is there. Help: the statuses line, the
  whole criterion block of the spec (section 5) under `scope`, `[--shareable]` on the `  pending` line and what it
  lists. The message of `add` for a scope that is neither `generic` nor `project` gives the same whole block.

- [ ] **Step 4: Run the whole suite.** Same command as Task 1 Step 4. Expected: PASS.

- [ ] **Step 5: Commit.** Message `Lessons log: the two statuses name their section, pending checks --area and lists what is open for sharing`.

---

### Task 4: `share` shares only what was stated generic, and records it

**Files:**
- Modify: `skills/outsystems-mcp-pitfalls/scripts/lessons.mjs` (help lines of `share`, `sharedLesson` 838,
  `cmdShare` 891)
- Test: `tests/lessons.test.mjs`

**Interfaces:**
- Consumes: `entryStates`, `canonicalArea`, `appendUnderLock`, `recordBlocks`, `scriptCommand`.
- Produces: nothing new for other tasks.

- [ ] **Step 1: Write the failing tests** (in `describe('share', …)`):
  - `by id: a generic entry is prepared and one record "share · prepared" is appended`: stdout as today; the log is
    the old bytes plus `### R-001 · <today> · L-007 · share · prepared`; stderr hint `/mark L-007 --share submitted/`;
    a second `share L-007` appends nothing.
  - `a project entry is refused with the criterion and the way to share a generalised version`: exit 1, stderr
    `/--file/` and `/"scope": "generic"/`, `doesNotMatch(/mark/)`; also for a Scope line that begins with "project"
    and for scope `project` set by a record.
  - `an entry with no stated scope is refused and names both ways out`: exit 1, stderr `/mark .*--scope/` and
    `/--file/`, stdout empty, nothing written.
  - `scope generic set by a record is enough`.
  - `a superseded entry is refused and the newer one named`.
  - `a legacy area is shared as its area, an unknown area is refused` (entry area `reactive-ui` → title
    `Lesson: ui · …`; area `frontend` → exit 1).
  - `id and --file: the file's text for that entry`: file with `"scope": "generic"` on a `project` entry → exit 0,
    the file's title in stdout, a `prepared` record for the entry; a file without that scope → exit 1, nothing
    written; a superseded id → exit 1.
  - `--file alone needs "scope": "generic"` (missing scope → 1, `project` → 1, `generic` → 0), and writes nothing.
  - `the record that cannot be written leaves the text printed`: a fresh lock file and
    `O11_LESSONS_LOCK_WAIT_MS: '200'` → exit 0, stdout has the text and the link, stderr `/could not record/i`, the log
    unchanged, and the other run's lock file still there with its bytes unchanged.
  - `a share state inherited as prepared appends nothing`.
  - `two shares of the same entry at once append one record` (two processes, `O11_LESSONS_LOCK_WAIT_MS: '60000'`;
    both exit 0; exactly one `share · prepared` line).
  - `an entry already prepared, on a log that still holds the old template's example: the log's bytes do not change`
    (the empty append does not cut the example).
  - Rewrite the tests this changes: "share sends nothing and writes nothing" (now: writes exactly one record, takes
    and releases the lock, sends nothing); "an entry without Scope is accepted"; "a Scope line that begins with
    generic but has more text is shared with the note" (now shared, no note); "an id and --file together are a usage
    error"; "an old entry whose area is outside the 16"; every `share --file` fixture of "from a file", "the guard",
    "the repository" and "the link length" gets `scope: 'generic'`.

- [ ] **Step 2: Run them and see them fail.**
  Run: `node --test --test-name-pattern "share" tests/lessons.test.mjs` — Expected: FAIL.

- [ ] **Step 3: Implement** per the spec (section 3, `share`), in this order. (1) Every check that can refuse runs
  before anything is printed: the id, the log, superseded, the scope rule, the file, the area, the guards; a refusal
  is exit 1 with nothing on stdout. The criterion in a refusal is one sentence, the short form of the spec (section
  5), as section 3 asks. (2) Print the text and the link. (3) With an id, `appendUnderLock(log.file, makeBlocks)`,
  where `makeBlocks` reads the state from the log as read under the lock and returns no block when the entry's share
  state is already `prepared`, else the `prepared` record from `recordBlocks`. (4) Only an error of step 3 (the lock
  not obtained, the write failing, the entry found superseded under the lock) becomes
  `note: could not record that L-007 was prepared (<reason>); record it with: <scriptCommand>` on stderr, exit 0. Help lines: `  share <L-id> [--file <lesson.json>] …` and
  `  share --file <lesson.json> …`, saying that the file must state `"scope": "generic"` and that sharing by id
  records `prepared`.

- [ ] **Step 4: Run the whole suite.** Same command as Task 1 Step 4. Expected: PASS.

- [ ] **Step 5: Commit.** Message `Lessons log: share prepares only a text stated generic, and records that it did`.

---

### Task 5: The reminder hook script

**Files:**
- Create: `skills/outsystems-mcp-pitfalls/scripts/lessons-hook.mjs`
- Create: `tests/hook.test.mjs`
- Modify: `.github/workflows/ci.yml` (the test file list of the `Tests` step)

**Interfaces:**
- Produces, used by Task 6: `export async function main(mode: 'failure' | 'stop' | 'precompact')`, which reads the
  event from `process.stdin`, never throws and never rejects. Run directly (`node lessons-hook.mjs <mode>`, detected
  by `process.argv[1]` resolving to this file) it calls `main(process.argv[2])`.
- Output: failure → `{"hookSpecificOutput":{"hookEventName":"PostToolUseFailure","additionalContext":"…"}}`;
  stop → `{"decision":"block","reason":"…"}`; otherwise nothing.
- Event fields used: `session_id`, `cwd`, `agent_id`, `tool_name`, `stop_hook_active`.

- [ ] **Step 1: Write the failing tests** in `tests/hook.test.mjs` (helpers: a temporary project with a log, a
  temporary state folder passed as `O11_LESSONS_HOOK_STATE_DIR`, `hook(mode, event, env)` spawning the script with
  the event as stdin):
  - `a failure reminds the main session once`: output JSON as above; `additionalContext` matches `/lessons\.mjs/`,
    `/add --file/`, `/another team/` and `/subagent/`; a second failure prints nothing; the state file is
    `<state>/<session>.json` with `failures: 2`, and mode `0o600` when not on Windows.
  - `the state holds the four fields and nothing of the tool`: the parsed file's keys are exactly `baseline`,
    `failures`, `stopTold`, `told`, and its text holds neither a marker planted in the event's `error` nor one planted
    in its `tool_input`.
  - `each subagent is reminded once`.
  - `the stop is blocked once, with the count`: after two failures, `stop` prints `decision: 'block'` and a reason
    matching `/2/`; a second `stop` prints nothing; `stop` with `stop_hook_active: true` prints nothing and leaves
    `stopTold` as it was.
  - `no failure, no block`.
  - `failures only in subagents still block the main stop once` (Review focus 4).
  - `precompact arms the reminders again` (after it, a failure reminds the main session again, and the next stop
    blocks again).
  - `a change of the log resets the count`, for each of three changes (appending to the log; replacing it with
    shorter text and the old mtime through `fs.utimesSync`; same size with a newer mtime): after two failures, the
    change, then a `stop` → nothing printed, the state has `failures: 0`, `told: []`, `stopTold: false`, and the next
    failure reminds the main session again.
  - `without a log the count still works`.
  - `a tool outside servicestudio is not counted`.
  - `O11_LESSONS_HOOK=off turns it off` (no output, no state file).
  - `broken input is ignored`: empty, not JSON, a JSON list, no `session_id`, an unknown mode, no mode, a state file
    that is not JSON → exit 0 and no output (the last one then works as a fresh state).
  - `a session id that is not letters, digits, - or _ writes nothing` (`../x`, `a b`).
  - `state files older than seven days are deleted, younger ones kept`.
  - `nothing is written outside the state folder, and the log is never touched`: `HOME`, `USERPROFILE`, `TMPDIR`,
    `TEMP`, `TMP` pointed at empty temporary folders stay empty; the log's bytes are unchanged; no lock file.
  - `the script imports only the allowed modules and never imports lessons.mjs`.

- [ ] **Step 2: Run them and see them fail.** Run: `node --test tests/hook.test.mjs` — Expected: FAIL (no script).

- [ ] **Step 3: Implement** the four steps of the spec (section 7, "What each event does") in that order, the state
  file written beside and renamed, created with mode `0o600` in a folder made with `0o700`. Log lookup: from the
  event's `cwd` (else `process.cwd()`) upwards, as `findLogPath` does; the fingerprint is `{ path, size, mtimeMs }`
  or null, and "differs" means not equal. The reminder: the contents listed in the spec (section 7, "The reminder"),
  with the absolute path of `lessons.mjs` next to this file quoted in the command, the short criterion of the spec
  (section 5), and at the stop the number of failed calls. Whole body in a `try` that ends in silence.

- [ ] **Step 4: Add `tests/hook.test.mjs` to the `Tests` step of `.github/workflows/ci.yml`.**

- [ ] **Step 5: Run.** `node --test tests/hook.test.mjs tests/lessons.test.mjs tests/docs.test.mjs tests/shipped.test.mjs tests/origin.test.mjs`
  — Expected: PASS.

- [ ] **Step 6: Commit.** Message `Lessons reminder hook: remind the agent to write a lesson after a failed Service Studio MCP call`.

---

### Task 6: The hook entries and the command that finds the script

**Files:**
- Create: `skills/o11-flow-setup/assets/claude-settings-hooks.json`
- Test: `tests/shipped.test.mjs`

**Interfaces:**
- Consumes: Task 5's `main(mode)`.
- Produces, used by Task 7: the asset, shaped
  `{ "hooks": { "PostToolUseFailure": [{ "matcher": "mcp__servicestudio__.*", "hooks": [{ "type": "command",
  "command": "…" }] }], "Stop": [{ "hooks": [ … ] }], "PreCompact": [{ "hooks": [ … ] }] } }`.

The command, the same for the three events except the mode word (`failure`, `stop`, `precompact`); verified with
`sh` and `bash` while writing this plan:

```
node -e "const p=require('path'),f=require('fs'),o=require('os'),u=require('url');const t=[process.env.CLAUDE_PROJECT_DIR||process.cwd(),o.homedir()].map(d=>p.join(d,'.claude','skills','outsystems-mcp-pitfalls','scripts','lessons-hook.mjs')).find(x=>f.existsSync(x));if(t)import(u.pathToFileURL(t).href).then(m=>m.main('failure'),()=>0);else console.error('o11-flow-kit: lessons-hook.mjs not found; the lessons reminder is off.')"
```

- [ ] **Step 1: Write the failing tests** (`describe('the hook entries the setup skill installs', …)`):
  - `the asset is valid JSON with the three entries`: exactly the three event keys, the matcher, one command hook in
    each; each command starts with `node -e "`, ends with `"`, names `lessons-hook.mjs` and its mode word, and holds
    no `$`, backslash, backtick, `%`, `!` and no other double quote.
  - `through the system's shell, the commands find the script in the project`: a temporary project with the whole
    `scripts` folder copied under `.claude/skills/outsystems-mcp-pitfalls/`; run each command with
    `spawnSync(command, { shell: true, cwd, input, env })`, with
    `env = { ...process.env, CLAUDE_PROJECT_DIR, HOME, USERPROFILE, O11_LESSONS_HOOK_STATE_DIR }` (the rest of the
    environment kept, so `node` is still found; `HOME` and `USERPROFILE` an empty fake home); the sequence failure →
    stop → precompact → failure prints the reminder, the block, nothing, the reminder.
  - `…in the home folder when the project has none` (scripts copied under the fake home instead).
  - `…and exit 0 with one line on stderr when neither has it` (stdout empty, stderr `/lessons-hook\.mjs not found/`).
  - On Windows only (`{ skip: process.platform !== 'win32' }`): the same three cases through PowerShell, with a `.ps1`
    file holding `'<event JSON>' | <command>` run by
    `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File <file>`, each `'` of the JSON written
    `''`. (`shell: true` already runs `cmd.exe` on Windows.)

- [ ] **Step 2: Run them and see them fail.** Run: `node --test tests/shipped.test.mjs` — Expected: FAIL (no asset).

- [ ] **Step 3: Create the asset** with the three commands above, two-space JSON.

- [ ] **Step 4: Run the whole suite** (with `tests/hook.test.mjs`). Expected: PASS. The Windows cases run in CI only.

- [ ] **Step 5: Commit.** Message `Setup assets: the three hook entries of the lessons reminder`.

---

### Task 7: Rule 2, the setup skill and the README

**Files:**
- Modify: `skills/o11-flow-setup/assets/AGENTS.md` (rule 2; the marker stays as Task 3 wrote it)
- Modify: `skills/o11-flow-setup/SKILL.md` (front matter description, part 1, part 3)
- Modify: `README.md` (the lessons loop, sharing, a paragraph on the hook, what is in this repository, updating and
  removing)
- Test: `tests/docs.test.mjs` (a new `describe` at the end; the file holds the checks of the kit's texts)

**Interfaces:**
- Consumes: the commands and options of Tasks 2 to 4 (in the help text) and Task 6's asset.

- [ ] **Step 0: Write the failing test** `rule 2 of the asset carries the points of the spec`: in
  `assets/AGENTS.md`, the paragraph that starts with "**Read the lessons the skill has not absorbed.**" is one
  paragraph, holds the short criterion of the spec (section 5) verbatim, and names `pending --area`, `add`,
  `supersedes`, `mark`, `share` and "before reporting a task as done". Run `node --test tests/docs.test.mjs` —
  Expected: FAIL.

- [ ] **Step 1: Rewrite rule 2** as one paragraph that keeps its bold opening "**Read the lessons the skill has not
  absorbed.**" and carries every point of the spec (section 6, "Rule 2"), with the short criterion of section 5
  verbatim. Commands in it are written as the script's commands (`pending --area`, `add`, `mark`, `share`).

- [ ] **Step 2: Rewrite the setup skill's part 1** for `AGENTS.md` with the marker (spec section 6, "The setup
  skill"): project version = the marker's number, else 1 if rule 2 mentions `lessons.mjs`, else 0; the list of
  changes (version 1: rule 2; version 2: rule 2); where the marker goes (the line after the kit's heading; without
  it, the line before the rule that starts "**Load the skills first.**"); `kept:`. Add the fourth file,
  `.claude/settings.json`, for Claude Code only, from `assets/claude-settings-hooks.json` (spec section 7, "The setup
  skill installs it"): insert the entries by a text edit that leaves every other byte as it was, read the file back,
  check it parses and that its other keys did not change. Part 3: report the marker, the rules replaced or kept, and
  whether the hook is installed and how to turn it off (`O11_LESSONS_HOOK=off`, or delete the three entries). Update
  the description in the front matter to name the fourth file. The merge into an existing `settings.json` is a
  procedure of the agent, not code: it has no executable test, and its check is the read-back this step describes.

- [ ] **Step 3: Update the README** per the spec (section 8, README): the command block gains a `mark` line and a
  `pending --shareable` line; what leaves `pending`; sharing a generalised version with `share <L-id> --file`;
  recording the answer; a short "The reminder hook (Claude Code)" paragraph; the table of this repository (`scripts/`
  holds two files, `assets/` four); updating (the marker and the note of `pending`); removing (the three entries stay
  until the user deletes them, and do nothing without the kit).

- [ ] **Step 4: Run.** `node --test tests/docs.test.mjs tests/shipped.test.mjs tests/origin.test.mjs` — Expected: PASS
  (`origin.test.mjs` passes only if no new place names the repository).

- [ ] **Step 5: Commit.** Message `Rule 2, the setup skill and the README: records, mark, the scope criterion and the reminder hook`.

---

### Task 8: The template and section 11

**Files:**
- Modify: `skills/o11-flow-setup/assets/lessons-log.template.md`
- Modify: `skills/outsystems-mcp-pitfalls/SKILL.md` (section 11, lines 237-264)
- Test: `tests/shipped.test.mjs` (the template test's status list)

**Interfaces:**
- Consumes: the help text of Task 3 (status strings) and the commands of Tasks 2 to 4.

- [ ] **Step 1: Change the template test first**: its status list becomes `covered (section)`, `partial`,
  `missing from the official skill (section)`, `new in the skill (section)`, `not in any skill yet`, each still
  checked as `  - <status>:` in the template and in `help`. Add `the scope criterion is the same in the template,
  section 11 and the help`: the three sentences of the spec (section 5), whitespace and Markdown emphasis removed,
  are found in each of the three texts. Run `node --test tests/shipped.test.mjs` — Expected: FAIL.

- [ ] **Step 2: Rewrite the template** per the spec (section 8): the `Supersedes` line (optional, first field
  line), the criterion of section 5 verbatim in place of the two scope bullets, the two statuses with their section,
  a part on review records (format, the three kinds and their values, written at the end, also by hand without
  Node.js) with its own fenced example placed after the entry example, and `supersedes` among the optional fields of
  "Adding an entry". The template must still pass `check --strict` with 0 entries and 0 warnings.

- [ ] **Step 3: Rewrite section 11** per the spec (section 8, "Section 11"): the two additions to the log, `mark`,
  the criterion, sharing a generalised version with the entry's id and `--file`, recording the answer, one line on the
  hook, one line on two people appending to the same log (keep both blocks in order, then run `check`). "Append-only"
  stays and is said as such.

- [ ] **Step 4: Run.** `node --test tests/shipped.test.mjs tests/docs.test.mjs tests/lessons.test.mjs` — Expected: PASS.

- [ ] **Step 5: Commit.** Message `Lessons log template and section 11: records, Supersedes, the scope criterion`.

---

## After the last wave

- [ ] Run the whole suite once:
  `node --test tests/lessons.test.mjs tests/docs.test.mjs tests/shipped.test.mjs tests/origin.test.mjs tests/hook.test.mjs`
  — Expected: PASS. Then `node tools/origin.mjs` — Expected: one owner.
- [ ] Run the review steps below, then `superpowers:finishing-a-development-branch`. Do not push: the user decides,
  and the two origins never get the same push.

## Review

- **Band: critical.** The change writes to the user's log under the lock (concurrency: `mark`, `add` and `share`
  share one append path) and changes what `share` lets out toward a public issue.
- **Task files:** `skills/outsystems-mcp-pitfalls/scripts/lessons.mjs`,
  `skills/outsystems-mcp-pitfalls/scripts/lessons-hook.mjs`, `skills/o11-flow-setup/assets/claude-settings-hooks.json`,
  `skills/o11-flow-setup/assets/AGENTS.md`, `skills/o11-flow-setup/assets/lessons-log.template.md`,
  `skills/o11-flow-setup/SKILL.md`, `skills/outsystems-mcp-pitfalls/SKILL.md`, `README.md`, `tests/lessons.test.mjs`,
  `tests/hook.test.mjs`, `tests/shipped.test.mjs`, `tests/docs.test.mjs`, `tests/fixtures/lessons-previous.mjs`,
  `.github/workflows/ci.yml`.
- **Base:** `git merge-base main HEAD` (today `b8f1db6`).
- **Steps of the band:** the spec gate ran on 2026-12-10; the plan gate ran on 2026-12-11 and its findings are applied
  in this text (the decision of `share` under the lock, the empty append, the whole criterion in help and messages,
  the hook state's fields, no `is_interrupt` filter, the tests it named). After the code: OCR round 1 and the
  adversarial review of the code, together, in the background → triage of both → one correction batch (Sonnet, one implementer for the whole list; a regression test that fails without each fix) →
  delta round on the files the batch touched → triage → correction → end. A finding is a hypothesis until it is
  confirmed in the code; a confirmed finding that cannot be fixed goes to the user as a follow-up. Per task, one
  Sonnet reviewer as `subagent-driven-development` prescribes; no separate final reviewer of the branch.
