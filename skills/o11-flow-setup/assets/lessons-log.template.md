# Lessons log: what went wrong, how it was solved

Running record of every mistake, dead end and fix met while building with the Service Studio MCP.
Entries are append-only. A wrong entry is corrected by a new one whose first field line is Supersedes.
A wrong status or scope, and what became of an offer to share, are review records appended at the end.
Read the entries the skill has not absorbed before you plan (rule 2 of `AGENTS.md`).
Generic lessons shipped with the kit live in the `outsystems-mcp-pitfalls` skill (`references/generic-lessons.md`)
and are not copied here.

## Entry format

One heading, then one line per field. The heading is `### L-NNN · date · phase · area · title`, with the date
written YYYY-MM-DD and a space, a middle dot (·) and a space between the parts.
`phase` is optional: leave it out if you do not work in phases (`### L-NNN · date · area · title`).
Do not write ` · ` inside the phase or the title.
`area` is one of: session, edit-loop, merge-publish, dependencies, ui, charts, theme, model, logic, tests,
environment, quota, collaboration, security, planning, review.

- **Supersedes:** optional, and the first field line when you write it. One or more L ids, separated by commas,
  that this entry corrects. Leave the line out when the entry corrects nothing.
- **Symptom:** what was seen (the exact message when short)
- **Cause:** why it happened ("unknown" if it was never established)
- **Resolution:** what finally worked, or "unresolved"
- **Cost:** rounds, time or quota lost, if known
- **Skill:** one of the values below, at the start of the line (a short note may follow)
  - covered (section): a skill already states the whole lesson, in the section you name. Nothing to read.
  - partial: a skill states only part of it, such as the symptom without the cause, or one variant. Read the entry.
  - missing from the official skill (section): the official skill should have said it and does not (or says it wrongly), and the pitfalls skill carries the correction, in the section you name. Nothing to read. A lesson no skill states yet is "not in any skill yet"; the gap in the official skill can go in the text after the status.
  - new in the skill (section): your own finding, not a gap in the official skill, added to the pitfalls skill, in the section you name (also written "new in our skill"). Nothing to read.
  - not in any skill yet: no skill states it. Read the entry.
- **Scope:** generic | project
  - **generic**: the lesson would hold in any OutSystems 11 project built through the Service Studio MCP, or in any such project under a condition you can state without naming anything of this project (a Service Studio or platform version, cloud or on-premises, a proxy, a quota). Write the condition in the lesson.
  - **project**: it only makes sense here: this project's business rules, data, people, the names of its applications and modules, or a quirk of its own infrastructure that cannot be described without naming it.
  - **The test**: could another team recognise when this bites, with nothing of this project named? Then it is generic.
- **Evidence:** the commit, file or tool output that shows it
- **Slide:** yes | no (whether it earns a slide when you present the lessons)

An example, in the form an entry takes under Entries. Supersedes is omitted here because this entry corrects nothing:

```
### L-001 · 2026-11-11 · merge-publish · Refresh before merge dropped the edit chain
- **Symptom:** after `omlRefreshReferences`, the merge held none of the last three applies
- **Cause:** a refresh drops an unmerged chain
- **Resolution:** sent the three applies again, merged, then refreshed
- **Cost:** one round
- **Skill:** covered (outsystems-mcp-pitfalls, section 2)
- **Scope:** generic
- **Evidence:** the merge result and the read-back of the action
- **Slide:** no
```

## Review records

A review record changes the state of one L entry and does not change that entry. The log stays append-only.
Append the record at the end of the log, after the entries, never inside an entry: the heading of a record ends
the entry above it. The heading is `### R-NNN · date · L-id · kind · value`, with the date written YYYY-MM-DD.
An optional `- **Note:**` line may follow. `kind` is one of:

- `skill`: any Skill status above. The entry's Skill status from now on.
- `scope`: `generic` or `project`. The entry's scope from now on.
- `share`: `declined`, `later`, `prepared` or `submitted`. What became of the offer to share: the user said no;
  not now; the text and the link were handed to the user; the user said the issue was submitted.

With Node.js, from the project root, run `node <folder of the outsystems-mcp-pitfalls skill>/scripts/lessons.mjs mark <L-id> --skill <status>`
(or `--scope`, or `--share`). Exactly one of those three. `--note`, `--date` and `--dry-run` are optional.
The script prints the R id.

Without Node.js, append the record by hand at the end of this file, in the same format. Its id is the highest R
number plus one (R-001 for the first: the example below does not count), with at least three digits.

An example, in the form records take at the end of the log:

```
### R-001 · 2026-12-08 · L-007 · skill · covered (outsystems-mcp-pitfalls, section 3)
- **Note:** folded into the skill by the December update
### R-002 · 2026-12-08 · L-009 · share · declined
### R-003 · 2026-12-09 · L-004 · scope · generic
```

## Adding an entry

In the project root, run `node <folder of the outsystems-mcp-pitfalls skill>/scripts/lessons.mjs add --file entries.json`.
`entries.json` is a scratch file (delete it afterwards) that holds one object, or an array of them, keyed by the
field names in lower case. `area`, `title`, `symptom`, `cause`, `resolution`, `skill` and `scope` are required;
`date` (today by default), `phase`, `supersedes`, `cost`, `evidence` and `slide` (`yes` or `no`) are optional.
`supersedes` is one L id, ids separated by commas, or a JSON list of L ids, and is written as the first field line.
The script checks every entry and writes nothing if one is wrong; otherwise it gives each entry the next id, appends
it under Entries and prints the ids. Add `--dry-run` to see what it would write.

Without Node.js, append the entry by hand at the end of this file, after a blank line, in the format above: its id is
the highest L number under Entries plus one (L-001 for the first: the example above does not count), with at least
three digits.

## Entries
