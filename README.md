# o11-flow-kit

A starter kit for building in **OutSystems 11** with an AI coding agent, through the Service Studio MCP server. It gives the agent a routine to follow (the flow), seven house rules, and a skill with the pitfalls that already cost real rounds.

```
npx skills add OutSystemsExperts/o11-flow-kit
```

> Created and maintained by [Alexandre Costa](https://github.com/alexandreafc), and shared as is. It is not an OutSystems product. The MCP server and the official skill belong to OutSystems: see [OutSystems/outsystems11-mcp](https://github.com/OutSystems/outsystems11-mcp).

The kit builds on two projects, which you install yourself in steps 3 and 4:

- [`servicestudio-mcp-oml`](https://github.com/OutSystems/outsystems11-mcp/tree/main/servicestudio-mcp-oml), the official OutSystems skill for the Service Studio MCP. The pitfalls skill of this kit is a delta on top of it.
- [Superpowers](https://github.com/obra/superpowers), the skills that give the flow its method: brainstorming, plans, test-first and review.

## The flow

One task at a time, nine steps, in order:

| # | Step | What happens |
|---|---|---|
| 1 | brainstorm | The agent asks before it builds: questions with options, not guesses. |
| 2 | spec | What and why, before any logic is written. You approve it. |
| 3 | adversarial | Someone who did not write the spec tries to break it; later, the plan too. |
| 4 | plan | Small tasks, each born with its test. You approve it. |
| 5 | signatures | The agent publishes every signature first: name, inputs and outputs, empty inside. You tick the dependencies once, one batch per consumer module. |
| 6 | test ✗ red | The tests are written against the empty signatures and must fail on values, not on a compile error. |
| 7 | logic | The agent writes the logic: a script generates the body, the agent sends it through the MCP and reads back what landed. Then it publishes: the producer module first, then a refresh and a publish of each consumer. |
| 8 | test ✓ green | The same suite, now passing. |
| 9 | review | Reviewer agents read the generated code; a human decides what is published. |

The MCP is at work in steps 5, 6 and 7: the signatures, the tests and the logic are all written through it. A test is an action too, in the Tests module; a small REST runner executes the suite.

Why step 5 exists: today the MCP cannot add a dependency from another module, so a person ticks it in Manage Dependencies. With every signature published first, that is one batch of ticks per consumer module instead of one stop per action. A new public element later needs a new batch.

Two human touches remain today, and the plan knows when each one comes: approving the MCP session token in Service Studio, before the agent's first call, and ticking the dependencies in step 5.

## Set up, in order

Seven steps. Steps 1 to 4 are once per machine, steps 5 and 6 are once per project, and step 7 is your first task. Each step says where you type it.

Before you start you need [Claude Code](https://code.claude.com/docs) installed and signed in. Service Studio runs on your machine, so Claude Code has to run on that same machine: the terminal, the Desktop app or an IDE, not the web version.

### 1. Service Studio

Install or update to **Service Studio 11.55.91 or later**. Open the module you want to work on, go to **Edit > MCP Server** and click **Start MCP Server**. The server does not start by itself: you start it in each session.

Start on a copy of a module, not on production. The MCP read tools are Generally Available; the write tools are a Beta feature.

### 2. Connect Claude Code to it

In a terminal:

```
claude mcp add --transport http servicestudio http://127.0.0.1:41820/mcp --scope user
```

If you changed the port, use the URL the Service Studio dialog shows.

### 3. The official skill: `servicestudio-mcp-oml`

In a terminal:

```
git clone https://github.com/OutSystems/outsystems11-mcp.git
cd outsystems11-mcp
bash scripts/install.sh
```

On Windows PowerShell the last line is:

```
powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

This is the path the OutSystems repository documents. It copies the [official skill](https://github.com/OutSystems/outsystems11-mcp/tree/main/servicestudio-mcp-oml), its `docs/` folder included, to your user skills folder. The pitfalls skill of this kit is a delta on top of it and searches that `docs/` folder.

### 4. Superpowers: brainstorming and the rest of the method

Inside Claude Code, not in a terminal:

```
/plugin install superpowers@claude-plugins-official
```

Restart Claude Code, then type `/plugin` to check that `superpowers` is listed. Other hosts install it differently: see the [Superpowers README](https://github.com/obra/superpowers).

### 5. This kit

In a terminal, in the root of your project:

```
npx skills add OutSystemsExperts/o11-flow-kit
```

It installs two skills into the project, under `.claude/skills/`: `outsystems-mcp-pitfalls` and `o11-flow-setup`. It also writes `skills-lock.json`, which records where they came from: commit it with the skills. The installer asks which skills and which agents to install for; run by an agent, it does not ask. To skip the questions and install for Claude Code only:

```
npx skills add OutSystemsExperts/o11-flow-kit -a claude-code -y
```

It needs a recent Node.js: see the [skills CLI](https://github.com/vercel-labs/skills). With no Node.js, see [Without Node](#without-node).

### 6. Set it up

Inside Claude Code, in the project:

```
/o11-flow-setup
```

You can also just say "set up the flow". The skill writes three files and does not overwrite one you already have (a rule that changed is replaced only if you agree; see [Updating and removing](#updating-and-removing)):

| File | What it is |
|---|---|
| `AGENTS.md` | The seven rules. If you already have one, the rules are added at the end. |
| `CLAUDE.md` | One line, `@AGENTS.md`, so Claude Code loads the same rules. If you already have one, the line is added at the top. |
| `docs/outsystems/lessons-log.md` | Your own lessons log, from the template: the entry format at the top, no entries yet. |

For Claude Code only, it can also add the reminder hook to `.claude/settings.json`. See [The reminder hook (Claude Code)](#the-reminder-hook-claude-code).

Then it checks steps 1 to 5 and tells you the command for whatever is still missing.

**Restart Claude Code after it**, so the new `AGENTS.md` loads: a session that was already running does not pick the files up.

### 7. Your first task

Check the connection first. With a module open in Service Studio, ask Claude Code:

> Summarize the module open in Service Studio.

Service Studio shows a dialog that asks whether the agent may connect: approve it. That is the first human touch, and now you know it is coming. If a summary comes back, you are ready. If the connection does not come up, check that the MCP server is started in Service Studio and run `/mcp reconnect servicestudio` in Claude Code. Then start with one small task, a single rule or a single screen:

```
/superpowers:brainstorming I need a rule for who can see a project
```

Walk the nine steps once. When the agent surprises you, write the lesson in your log the same day.

Tip: you can type the terminal commands of steps 2, 3 and 5 inside Claude Code by starting the line with `!`.

## The seven rules

The full text is in [`skills/o11-flow-setup/assets/AGENTS.md`](skills/o11-flow-setup/assets/AGENTS.md).

1. Load the skills first.
2. Read the lessons the skill has not absorbed.
3. Signatures first.
4. Manage Dependencies in one batch, once per task.
5. Test first, against the signatures.
6. Generate large Model API code with scripts kept in git.
7. Plan before you build, and let someone attack the plan.

## The lessons loop

Lessons live in three places:

| Place | What it is | Who writes it | What an update does to it |
|---|---|---|---|
| `outsystems-mcp-pitfalls`: `SKILL.md` and the other files of `references/` | The curated lessons, already absorbed into the skill. | The kit's maintainers. | Replaces it. |
| `outsystems-mcp-pitfalls`: `references/generic-lessons.md` | Lessons that hold in any OutSystems 11 project built through the Service Studio MCP and are not in `SKILL.md` yet. | The kit's maintainers, from the shared lessons they accept. | Replaces it, so never edit it in a project. |
| `docs/outsystems/lessons-log.md`, in your project | Your project's own log, append-only. | The agent, and you, whenever something costs a round. | Nothing: an update never touches it. |

The agent runs these commands, from the project root:

```
node .claude/skills/outsystems-mcp-pitfalls/scripts/lessons.mjs pending --area "ui,charts"
node .claude/skills/outsystems-mcp-pitfalls/scripts/lessons.mjs pending --shareable
node .claude/skills/outsystems-mcp-pitfalls/scripts/lessons.mjs show G-001 L-004
node .claude/skills/outsystems-mcp-pitfalls/scripts/lessons.mjs add --file entries.json
node .claude/skills/outsystems-mcp-pitfalls/scripts/lessons.mjs mark L-004 --share declined
node .claude/skills/outsystems-mcp-pitfalls/scripts/lessons.mjs share L-004
```

`pending` lists what to read before planning: every generic lesson, and the entries of your log whose state is still pending (partial, not in any skill yet, or unclassified) and that were not superseded. An entry leaves `pending` when a later entry corrects it with `supersedes`, or when its status needs no reading (`covered (section)`, `missing from the official skill (section)` or `new in the skill (section)`, which `mark` can record). `pending --shareable` lists the project entries still open for sharing, for when you ask what could be shared. `show` prints whole entries. `add` checks new entries, gives them the next ids and appends them to your log. `mark` appends one review record: a skill status, a scope, or the answer to "share it?" (`declined`, `later`, `prepared` or `submitted`). `share` prepares one lesson for the kit's maintainers and, when an id was given, records `prepared` by itself. `lessons.mjs help` lists every option. With another host, use the folder it reads skills from (see [Hosts](#hosts)).

### Sharing a lesson

When a new lesson is generic and no skill covers it fully, the agent asks you first whether to share it, one lesson at a time, right after it writes the lesson to your log. A shared lesson becomes a public issue in the kit's repository, posted under your GitHub account and readable by anyone. On a yes, it writes a generalised version, without names of applications, modules, customers or people. Sharing that version is `share <L-id> --file`: the file states `"scope": "generic"`, and the entry's own scope is not asked, so an entry written with this project's names can stay `project`. `share` prints the text and a link to a new issue in the kit's repository, prefilled with it. Read the text before you open the link: the link carries the text to GitHub. You submit the issue yourself: the agent does not open the link or submit it for you, and nothing is sent automatically. When the text was printed for an id, `share` records `prepared` by itself. When you answer, the agent records `submitted`, `declined` or `later` with `mark`. If the link shows a 404 page, open a new issue with the Lesson template and paste the text. Only the area, title, symptom, cause and resolution are shared, and the script refuses text that holds URLs, host names (three or more parts, or followed by a path), e-mail or IPv4 addresses, @-mentions, absolute or home paths, GUIDs, common token formats or long hexadecimal strings. It cannot see names, two-part domain names, relative paths, IPv6 addresses or short secrets such as passwords: the agent leaves those out itself. The maintainers fold the lessons they accept into `references/generic-lessons.md`, and every project gets them with the next update.

For the maintainers: an accepted lesson gets the next free `G` id, and an id is never renumbered or used again, because project logs may cite it. When a lesson is folded into `SKILL.md`, its entry leaves `generic-lessons.md` and its id is retired.

## The reminder hook (Claude Code)

For Claude Code only, the setup skill can add three entries under `hooks` in the project's `.claude/settings.json`, which the team shares through git. Other hosts do not read that file, and have rule 2 alone. After a Service Studio MCP call fails, the hook reminds the agent that made the call. At the stop, if calls failed since the log last changed, it blocks the stop once with the reminder and the number of failures. Before a compaction it arms the reminders again and prints nothing. It never writes the log and never runs `add` or `share`. Turn it off with `O11_LESSONS_HOOK=off`, or delete the three entries.

## What is in this repository

| Path | What it is |
|---|---|
| `skills/outsystems-mcp-pitfalls/` | The skill: `SKILL.md` and `references/`. What already went wrong, with the reason for each item. |
| `skills/outsystems-mcp-pitfalls/references/generic-lessons.md` | The generic lessons that are not in `SKILL.md` yet. |
| `skills/outsystems-mcp-pitfalls/scripts/` | Two files, `lessons.mjs` and `lessons-hook.mjs`: Node.js 18 or later, no dependencies. |
| `skills/o11-flow-setup/` | The setup skill. Its `assets/` folder holds four files: `AGENTS.md`, `CLAUDE.md`, `lessons-log.template.md` and `claude-settings-hooks.json`. |
| `tests/` | The tests of the lessons script and of the commands the Markdown files show. Not installed. |
| `.github/` | The issue template for a shared lesson and the CI workflow. Not installed. |
| `tools/` | For the maintainers: the copy of the kit for each of its two GitHub origins, and the check that runs before a push. Not installed. |

## A light adversarial gate

Before the agent writes any code, ask someone who did not write the spec or the plan to try to break it. Two ways, pick one:

1. A second model. Open a different model or assistant, paste the spec (later the plan), and ask:

   ```
   Act as an adversary. Here is a spec for a change to an OutSystems 11 module.
   Try to break it: what is missing, ambiguous or wrong? Which assumption is
   weakest? Is this the right approach at all, not only is it well written?
   List findings as critical, high, medium or low.
   ```

2. A fresh subagent. In Claude Code, ask: "Start a new subagent with no context from this chat. Give it only the spec file and the codebase, and tell it to attack the spec." Do the same with the plan.

Fix every critical, high and medium finding, then continue. Run the gate twice: once on the spec, once on the plan, before the tests and the code.

## Hosts

Verified in this case: Claude Code with `@AGENTS.md`. GitHub Copilot, Codex, Cursor, Kiro: per their docs, not tested here.

What the vendors' documentation says (read on 2026-11-01), so you know where the skills go:

| Host | Reads `AGENTS.md` | Reads skills from |
|---|---|---|
| Claude Code | Through the `@AGENTS.md` import in `CLAUDE.md` (recent versions also read `AGENTS.md` alone when there is no `CLAUDE.md`) | `.claude/skills` |
| GitHub Copilot | Yes | `.claude/skills` (also `.github/skills`, `.agents/skills`) |
| Cursor | Yes | `.claude/skills` (also `.agents/skills`, `.cursor/skills`) |
| Codex | Yes | `.agents/skills` |
| Kiro | Yes | `.kiro/skills`; custom agents load skills only through a `skill://` entry in `resources` |

The skills installer of step 5 knows these locations: pick your agent when it asks, or name it, for example `npx skills add OutSystemsExperts/o11-flow-kit -a codex`. The official skill of step 3 installs for Claude Code only; for another host, copy its folder by hand as the OutSystems repository explains.

## Without Node

Clone this repository next to your project and copy the two skill folders by hand. Run the commands in the folder that holds your project, with the project's folder name in place of `<project>`:

```
git clone https://github.com/OutSystemsExperts/o11-flow-kit.git
mkdir -p <project>/.claude/skills
cp -R o11-flow-kit/skills/outsystems-mcp-pitfalls o11-flow-kit/skills/o11-flow-setup <project>/.claude/skills/
```

On Windows PowerShell the last two lines are:

```
New-Item -ItemType Directory -Force <project>\.claude\skills
Copy-Item -Recurse o11-flow-kit\skills\outsystems-mcp-pitfalls, o11-flow-kit\skills\o11-flow-setup <project>\.claude\skills\
```

Then continue at step 6.

The lessons script needs Node.js 18 or later. Without it, the agent reads `references/generic-lessons.md` and your lessons log by hand, and writes new entries in the same format.

## Updating and removing

```
npx skills update
npx skills remove outsystems-mcp-pitfalls o11-flow-setup
```

An update replaces the skills, the lessons script and the generic lessons; it never touches your project's lessons log. `pending` prints one note when your `AGENTS.md` holds the kit's rules with an older rules marker than the script expects, or none, and the note names the setup skill. Run `/o11-flow-setup` again: it reads the marker (`<!-- o11-flow-kit rules: 2 -->`) and replaces a rule that changed only if you agree.

Removing the skills leaves `AGENTS.md`, `CLAUDE.md` and your lessons log in place. The three hook entries stay in `.claude/settings.json` until you delete them, and do nothing without the kit.

## The skill is a snapshot

`SKILL.md` is a snapshot taken on 2026-11-01 from one case's lessons log. The generic lessons in `references/generic-lessons.md` were added on 2026-11-11 from the same log, and lessons that users share arrive with later updates, once the maintainers accept them. Not every lesson is in the skill yet: keep your own log and read it before planning.

## Author and maintainer

Created by [Alexandre Costa](https://github.com/alexandreafc), who also maintains it. Questions, corrections and lessons are welcome as [issues](https://github.com/OutSystemsExperts/o11-flow-kit/issues).

## License

MIT, copyright (c) 2026 [Alexandre Costa](https://github.com/alexandreafc): see [LICENSE](LICENSE). The official [`servicestudio-mcp-oml`](https://github.com/OutSystems/outsystems11-mcp/tree/main/servicestudio-mcp-oml) skill and [Superpowers](https://github.com/obra/superpowers) are separate projects with their own licenses.
