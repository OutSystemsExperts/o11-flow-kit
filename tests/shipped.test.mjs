// The files the kit ships as data must work as they are: the lessons log template that
// o11-flow-setup copies into a project, the generic lessons that come with the pitfalls skill,
// and the hook entries the setup skill installs. The other test files use fixtures; these tests
// read the shipped files themselves.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const PITFALLS = path.join(ROOT, 'skills', 'outsystems-mcp-pitfalls');
const SCRIPT = path.join(PITFALLS, 'scripts', 'lessons.mjs');
const GENERIC = path.join(PITFALLS, 'references', 'generic-lessons.md');
const TEMPLATE = path.join(ROOT, 'skills', 'o11-flow-setup', 'assets', 'lessons-log.template.md');
const HOOKS = path.join(ROOT, 'skills', 'o11-flow-setup', 'assets', 'claude-settings-hooks.json');
const HOOK_SCRIPTS = path.join(PITFALLS, 'scripts');
const HOOK_EVENTS = [
  ['PostToolUseFailure', 'failure'],
  ['Stop', 'stop'],
  ['PreCompact', 'precompact'],
];
const NOT_FOUND = 'o11-flow-kit: lessons-hook.mjs not found; the lessons reminder is off.\n';

// A checkout on Windows may turn the files into CRLF files: the tests read them as LF.
const text = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const dirs = [];
after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 });
});

/** A temporary project whose log is a copy of the shipped template. */
function projectFromTemplate() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shipped-'));
  dirs.push(root);
  const logPath = path.join(root, 'docs', 'outsystems', 'lessons-log.md');
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  fs.copyFileSync(TEMPLATE, logPath);
  return { root, logPath };
}

/** Runs the CLI as installed: no --generic, so it reads the generic lessons shipped next to it. */
function run(cwd, args, input) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd, input, encoding: 'utf8' });
  assert.equal(r.error, undefined, 'the process must start');
  return r;
}

/** The areas and the Skill statuses, as `help` prints them. */
function fromHelp() {
  const help = run(ROOT, ['help']).stdout.replace(/\s+/g, ' ');
  const areas = /Areas: ([^.]+)\./.exec(help)[1].split(',').map((a) => a.trim());
  return { areas, help };
}

const isDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

/** The entries of the generic lessons file, read here without the CLI: every "### " heading after "## Entries". */
function genericEntries() {
  const lines = text(GENERIC).split('\n');
  const from = lines.findIndex((l) => /^## Entries\s*$/.test(l));
  assert.notEqual(from, -1, 'the file has a "## Entries" heading');
  const entries = [];
  for (let i = from + 1; i < lines.length; i += 1) {
    if (!lines[i].startsWith('### ')) continue;
    const parts = lines[i].slice(4).split(' · ');
    const fields = {};
    for (let k = i + 1; k < lines.length && !lines[k].startsWith('#'); k += 1) {
      const f = /^- \*\*([^*:]+):\*\*\s*(.*)$/.exec(lines[k]);
      if (f && !(f[1] in fields)) fields[f[1]] = f[2].trim();
    }
    entries.push({ line: i + 1, heading: lines[i], id: parts[0], date: parts[1], area: parts[2], title: parts.slice(3).join(' · '), fields });
  }
  return entries;
}

describe('the shipped lessons log template', () => {
  test('a new project log passes check --strict with no entry and no example to remove', () => {
    const p = projectFromTemplate();
    const r = run(p.root, ['check', '--strict']);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^0 entries, 0 errors, 0 warnings\n/);
    assert.doesNotMatch(r.stderr, /example entry/);
  });

  test('pending lists no project lesson for it', () => {
    const p = projectFromTemplate();
    const r = run(p.root, ['pending', '--project-only']);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, 'Project lessons to read (0)\n');
  });

  test('the first add gives L-001, keeps the template as it is and leaves a log that passes check --strict', () => {
    const p = projectFromTemplate();
    const before = fs.readFileSync(p.logPath);
    const lesson = {
      date: '2026-11-11', area: 'ui', title: 'First lesson', symptom: 'It broke', cause: 'A reason', resolution: 'A fix',
      skill: 'not in any skill yet', scope: 'project', cost: 'one round', evidence: 'a commit', slide: 'no',
    };
    const added = run(p.root, ['add'], JSON.stringify(lesson));
    assert.equal(added.status, 0, added.stderr);
    assert.equal(added.stdout, 'L-001\n');
    assert.doesNotMatch(added.stderr, /example entry/);

    const now = fs.readFileSync(p.logPath);
    assert.ok(now.subarray(0, before.length).equals(before), 'the bytes of the template are untouched');
    assert.match(now.subarray(before.length).toString('utf8'), /^\r?\n?### L-001 · 2026-11-11 · ui · First lesson\r?\n/);

    const checked = run(p.root, ['check', '--strict']);
    assert.equal(checked.status, 0, checked.stdout + checked.stderr);
    assert.match(checked.stdout, /^1 entries, 0 errors, 0 warnings\n/);
  });

  test('it names every area, field and Skill status of the CLI', () => {
    const template = text(TEMPLATE);
    const { areas, help } = fromHelp();
    assert.equal(areas.length, 16);
    const listed = /`area` is one of: ([^.]+)\./.exec(template.replace(/\s+/g, ' '))[1].split(',').map((a) => a.trim());
    assert.deepEqual(listed, areas);
    // The format part must explain each field, and the example in the fenced block must show each one.
    const [format, example] = template.split(/^```$/m);
    assert.ok(example, 'the template has a fenced example');
    for (const field of ['Symptom', 'Cause', 'Resolution', 'Cost', 'Skill', 'Scope', 'Evidence', 'Slide']) {
      assert.ok(format.includes(`- **${field}:**`), `the format part explains the field ${field}`);
      assert.ok(example.includes(`- **${field}:**`), `the example shows the field ${field}`);
    }
    // Help names each status in its "Skill statuses" sentence. It does not list them as "  - <status>:" bullets.
    const statuses = [
      'covered (section)', 'partial', 'missing from the official skill (section)',
      'new in the skill (section)', 'not in any skill yet',
    ];
    for (const status of statuses) {
      assert.ok(template.includes(`  - ${status}:`), `the template explains the status "${status}"`);
      assert.ok(help.includes(status), `help names the status "${status}"`);
    }
  });

  test('the scope criterion is the same in the template, section 11 and the help', () => {
    const sentences = [
      'generic: the lesson would hold in any OutSystems 11 project built through the Service Studio MCP, or in any such project under a condition you can state without naming anything of this project (a Service Studio or platform version, cloud or on-premises, a proxy, a quota). Write the condition in the lesson.',
      "project: it only makes sense here: this project's business rules, data, people, the names of its applications and modules, or a quirk of its own infrastructure that cannot be described without naming it.",
      'The test: could another team recognise when this bites, with nothing of this project named? Then it is generic.',
    ];
    const plain = (value) => value.replace(/[*_`]/g, '').replace(/\s+/g, ' ');
    const template = plain(text(TEMPLATE));
    const skill = text(path.join(PITFALLS, 'SKILL.md'));
    const section11 = plain((skill.split(/^## 11\. /m)[1] ?? '').split(/^## /m)[0]);
    const helpText = plain(run(ROOT, ['help']).stdout);
    for (const sentence of sentences) {
      assert.ok(template.includes(sentence), `template: ${sentence}`);
      assert.ok(section11.includes(sentence), `section 11: ${sentence}`);
      assert.ok(helpText.includes(sentence), `help: ${sentence}`);
    }
  });
});

describe('the rules marker of the asset', () => {
  test('the rules marker of the asset is the version the script expects', () => {
    const agents = path.join(ROOT, 'skills', 'o11-flow-setup', 'assets', 'AGENTS.md');
    const body = text(agents);
    const marker = /<!--\s*o11-flow-kit rules:\s*(\d+)/.exec(body);
    assert.ok(marker, 'the asset has a rules marker');
    const version = Number(marker[1]);

    const p = projectFromTemplate();
    const file = path.join(p.root, 'AGENTS.md');
    fs.writeFileSync(file, body);
    const current = run(p.root, ['pending', '--project-only']);
    assert.equal(current.status, 0, current.stderr);
    assert.doesNotMatch(current.stderr, /rules.*o11-flow-setup/);

    fs.writeFileSync(file, body.replace(/<!--\s*o11-flow-kit rules:\s*\d+/, (found) => found.replace(/\d+/, String(version - 1))));
    const older = run(p.root, ['pending', '--project-only']);
    assert.equal(older.status, 0, older.stderr);
    assert.match(older.stderr, /rules.*o11-flow-setup/);
  });
});

describe('the shipped generic lessons', () => {
  const entries = genericEntries();
  const { areas } = fromHelp();

  test('there are entries, and every heading under Entries is a G entry', () => {
    assert.ok(entries.length > 0);
    for (const e of entries) {
      assert.match(e.id, /^G-\d{3,}$/, `line ${e.line}: "${e.heading}"`);
      assert.ok(e.title, `line ${e.line}: ${e.id} has a title`);
    }
  });

  test('the ids are unique and increase (gaps are allowed: a folded lesson retires its id)', () => {
    const nums = entries.map((e) => Number(e.id.slice(2)));
    assert.equal(new Set(nums).size, nums.length, 'no id is used twice');
    assert.deepEqual(nums, [...nums].sort((a, b) => a - b));
  });

  test('every entry has a real date, one of the 16 areas, and a symptom, a cause and a resolution', () => {
    for (const e of entries) {
      assert.ok(isDate(e.date), `${e.id}: the date "${e.date}" is a real day written YYYY-MM-DD`);
      assert.ok(areas.includes(e.area), `${e.id}: the area "${e.area}" is one of the 16`);
      for (const field of ['Symptom', 'Cause', 'Resolution']) {
        assert.ok(e.fields[field], `${e.id}: ${field} is written`);
      }
    }
  });

  test('the header lists the same 16 areas and a real snapshot date', () => {
    const header = text(GENERIC).split('## Entries')[0].replace(/\s+/g, ' ');
    const listed = /`area` is one of: ([^.]+)\./.exec(header)[1].split(',').map((a) => a.trim());
    assert.deepEqual(listed, areas);
    const snapshot = /Snapshot: (\S+?)\.?(?:\s|$)/.exec(header);
    assert.ok(snapshot && isDate(snapshot[1]), 'the header has "Snapshot: YYYY-MM-DD"');
  });

  test('the CLI reads every entry of the file', () => {
    const r = run(os.tmpdir(), ['pending', '--generic-only', '--json']);
    assert.equal(r.status, 0, r.stderr);
    const rows = JSON.parse(r.stdout);
    assert.deepEqual(rows.map((row) => row.id), entries.map((e) => e.id));
    for (const row of rows) assert.equal(row.source, 'generic');
  });

  test('show prints a shipped entry word for word', () => {
    const first = entries[0];
    const r = run(os.tmpdir(), ['show', first.id]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.startsWith(`${first.heading}\n`));
    assert.ok(r.stdout.includes(`- **Symptom:** ${first.fields.Symptom}`));
  });

  test('every G id that a text of the kit cites is an entry of the file', () => {
    const known = new Set(entries.map((e) => e.id));
    const files = [
      path.join(ROOT, 'README.md'),
      path.join(PITFALLS, 'SKILL.md'),
      path.join(ROOT, 'skills', 'o11-flow-setup', 'SKILL.md'),
      ...fs.readdirSync(path.join(PITFALLS, 'references')).map((name) => path.join(PITFALLS, 'references', name)),
    ];
    for (const file of files) {
      // Examples in the texts use G-001 and the format line uses G-NNN; only real ids are checked.
      for (const [id] of text(file).matchAll(/\bG-\d{3,}\b/g)) {
        assert.ok(known.has(id), `${path.relative(ROOT, file)} cites ${id}, which is not in generic-lessons.md`);
      }
    }
  });
});

/** Copies the pitfalls scripts to where a project or a home folder keeps the installed skill. */
function installScripts(root) {
  fs.cpSync(HOOK_SCRIPTS, path.join(root, '.claude', 'skills', 'outsystems-mcp-pitfalls', 'scripts'), { recursive: true });
}

function tempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

/** Project, empty or script-bearing home, and a private state folder. `where` is `project`, `home` or `neither`. */
function hookPlaces(where) {
  const projectDir = tempDir('shipped-proj-');
  const homeDir = tempDir('shipped-home-');
  const stateDir = tempDir('shipped-hook-state-');
  if (where === 'project') installScripts(projectDir);
  if (where === 'home') installScripts(homeDir);
  return {
    projectDir,
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: projectDir,
      HOME: homeDir,
      USERPROFILE: homeDir,
      O11_LESSONS_HOOK_STATE_DIR: stateDir,
    },
  };
}

function hookEvent(mode, projectDir) {
  const event = { session_id: 'sess', cwd: projectDir };
  if (mode === 'failure') {
    event.tool_name = 'mcp__servicestudio__widget';
    event.error = 'the call failed';
  }
  return event;
}

function loadHookCommands() {
  const json = JSON.parse(text(HOOKS));
  const commands = {};
  for (const [event, mode] of HOOK_EVENTS) commands[mode] = json.hooks[event][0].hooks[0].command;
  return commands;
}

function runInShell(command, projectDir, env, mode) {
  const r = spawnSync(command, {
    shell: true,
    cwd: projectDir,
    input: JSON.stringify(hookEvent(mode, projectDir)),
    env,
    encoding: 'utf8',
  });
  assert.equal(r.error, undefined, 'the process must start');
  return r;
}

let powerShellFiles = 0;

/** PowerShell's own stdout is UTF-16 LE when the host is a pipe. The hook's bytes are UTF-8. */
function decodeHostText(buffer) {
  if (!buffer || buffer.length === 0) return '';
  let text;
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) text = buffer.toString('utf16le', 2);
  else if (buffer.length >= 4 && buffer.length % 2 === 0 && buffer[1] === 0 && buffer[3] === 0) text = buffer.toString('utf16le');
  else text = buffer.toString('utf8');
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function runInPowerShell(command, projectDir, env, mode) {
  powerShellFiles += 1;
  const file = path.join(projectDir, `hook-event-${powerShellFiles}.ps1`);
  const json = JSON.stringify(hookEvent(mode, projectDir)).replaceAll("'", "''");
  fs.writeFileSync(file, `'${json}' | ${command}\n`);
  const r = spawnSync('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file,
  ], { cwd: projectDir, env });
  assert.equal(r.error, undefined, 'the process must start');
  return { status: r.status, stdout: decodeHostText(r.stdout), stderr: decodeHostText(r.stderr) };
}

function jsonOut(r) {
  try {
    return JSON.parse(r.stdout);
  } catch (err) {
    const stdout = typeof r.stdout === 'string' ? r.stdout : String(r.stdout);
    throw new Error(`${err.message}; status ${r.status}; stdout ${JSON.stringify(stdout)}; stderr ${JSON.stringify(r.stderr)}`);
  }
}

function assertReminder(r) {
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  const out = jsonOut(r);
  assert.deepEqual(Object.keys(out), ['hookSpecificOutput']);
  assert.equal(out.hookSpecificOutput.hookEventName, 'PostToolUseFailure');
  assert.match(out.hookSpecificOutput.additionalContext, /A Service Studio MCP call failed\./);
  assert.match(out.hookSpecificOutput.additionalContext, /lessons\.mjs/);
}

function assertBlock(r) {
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  const out = jsonOut(r);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /A Service Studio MCP call failed \(1\)/);
}

function assertNothing(r) {
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr, '');
}

/** failure, then stop, then precompact, then failure: reminder, block, nothing, reminder. */
function assertFound(run, commands, projectDir, env) {
  const steps = ['failure', 'stop', 'precompact', 'failure'];
  const results = steps.map((mode) => run(commands[mode], projectDir, env, mode));
  assertReminder(results[0]);
  assertBlock(results[1]);
  assertNothing(results[2]);
  assertReminder(results[3]);
}

function assertNotFound(run, commands, projectDir, env) {
  for (const [mode, command] of Object.entries(commands)) {
    const r = run(command, projectDir, env, mode);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '');
    assert.equal(r.stderr.replace(/\r\n/g, '\n'), NOT_FOUND);
  }
}

describe('the hook entries the setup skill installs', () => {
  test('the asset is valid JSON with the three entries', () => {
    const raw = text(HOOKS);
    const json = JSON.parse(raw);
    assert.equal(raw, `${JSON.stringify(json, null, 2)}\n`);
    assert.deepEqual(Object.keys(json), ['hooks']);
    assert.deepEqual(Object.keys(json.hooks), ['PostToolUseFailure', 'Stop', 'PreCompact']);

    const failure = json.hooks.PostToolUseFailure;
    assert.equal(failure.length, 1);
    assert.deepEqual(Object.keys(failure[0]).sort(), ['hooks', 'matcher']);
    assert.equal(failure[0].matcher, 'mcp__servicestudio__.*');
    assert.equal(failure[0].hooks.length, 1);

    for (const event of ['Stop', 'PreCompact']) {
      const group = json.hooks[event];
      assert.equal(group.length, 1);
      assert.deepEqual(Object.keys(group[0]), ['hooks']);
      assert.equal(group[0].hooks.length, 1);
    }

    const same = [];
    for (const [event, mode] of HOOK_EVENTS) {
      const hook = json.hooks[event][0].hooks[0];
      assert.deepEqual(Object.keys(hook).sort(), ['command', 'type']);
      assert.equal(hook.type, 'command');
      const command = hook.command;
      assert.equal(command.startsWith('node -e "'), true, command);
      assert.equal(command.endsWith('"'), true, command);
      assert.equal(command.slice('node -e "'.length, -1).includes('"'), false, command);
      assert.equal(/[$\\`%!]/.test(command), false, command);
      assert.equal(command.includes('lessons-hook.mjs'), true, command);
      // Node 18 drops bytes that arrive on a Windows pipe before the read. Read them before the import.
      assert.equal(command.includes('f.readSync(0,'), true, command);
      assert.equal(command.includes(',raw)'), true, command);
      assert.equal(command.split(`'${mode}'`).length, 2, command);
      same.push(command.replace(`'${mode}'`, "'MODE'"));
    }
    assert.equal(same[0], same[1]);
    assert.equal(same[1], same[2]);
  });

  test("through the system's shell, the commands find the script in the project", () => {
    const { projectDir, env } = hookPlaces('project');
    assertFound(runInShell, loadHookCommands(), projectDir, env);
  });

  test("through the system's shell, the commands find the script in the home folder when the project has none", () => {
    const { projectDir, env } = hookPlaces('home');
    assertFound(runInShell, loadHookCommands(), projectDir, env);
  });

  test("through the system's shell, the commands exit 0 with one line on stderr when neither has it", () => {
    const { projectDir, env } = hookPlaces('neither');
    assertNotFound(runInShell, loadHookCommands(), projectDir, env);
  });

  // shell: true is cmd.exe on Windows. These three cases are the PowerShell host, and they are skipped elsewhere.
  test('through PowerShell, the commands find the script in the project', { skip: process.platform !== 'win32' }, () => {
    const { projectDir, env } = hookPlaces('project');
    assertFound(runInPowerShell, loadHookCommands(), projectDir, env);
  });

  test('through PowerShell, the commands find the script in the home folder when the project has none', { skip: process.platform !== 'win32' }, () => {
    const { projectDir, env } = hookPlaces('home');
    assertFound(runInPowerShell, loadHookCommands(), projectDir, env);
  });

  test('through PowerShell, the commands exit 0 with one line on stderr when neither has it', { skip: process.platform !== 'win32' }, () => {
    const { projectDir, env } = hookPlaces('neither');
    assertNotFound(runInPowerShell, loadHookCommands(), projectDir, env);
  });
});
