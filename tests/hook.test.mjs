// The reminder hook as a process: a temporary project, a temporary state folder, the event on stdin.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.resolve(here, '../skills/outsystems-mcp-pitfalls/scripts/lessons-hook.mjs');
const LESSONS = path.resolve(here, '../skills/outsystems-mcp-pitfalls/scripts/lessons.mjs');
const CRITERION = 'generic if another team could hit it with nothing of this project named (state the condition, such as the Service Studio version); project otherwise.';
const COMMAND = `node ${JSON.stringify(LESSONS)} add --file`;
const DAY = 24 * 60 * 60 * 1000;

const dirs = [];
after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 });
});

function temp(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

/** A temporary project. `log` null means there is no lessons log. */
function project({ log = '# Lessons log\n' } = {}) {
  const root = temp('hook-proj-');
  const state = temp('hook-state-');
  const logPath = path.join(root, 'docs', 'outsystems', 'lessons-log.md');
  if (log !== null) {
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.writeFileSync(logPath, log);
  }
  return { root, state, logPath };
}

/**
 * Spawns the hook. `mode` omitted means no argument. `input` is raw stdin; otherwise `event` is JSON.
 * The state folder is the project's unless `stateDir` is null (the variable is then unset).
 */
function hook(proj, { mode, event, input, env, stateDir } = {}) {
  const argv = [HOOK];
  if (mode !== undefined) argv.push(mode);
  const stdin = input !== undefined ? input : (event === undefined ? '' : JSON.stringify(event));
  const childEnv = { ...process.env, ...env };
  delete childEnv.O11_LESSONS_HOOK;
  if (env && Object.prototype.hasOwnProperty.call(env, 'O11_LESSONS_HOOK')) {
    childEnv.O11_LESSONS_HOOK = env.O11_LESSONS_HOOK;
  }
  const dir = stateDir === undefined ? proj.state : stateDir;
  if (dir) childEnv.O11_LESSONS_HOOK_STATE_DIR = dir;
  else delete childEnv.O11_LESSONS_HOOK_STATE_DIR;
  const r = spawnSync(process.execPath, argv, {
    cwd: proj.root,
    input: stdin,
    encoding: 'utf8',
    env: childEnv,
  });
  assert.equal(r.error, undefined, 'the process must start');
  return r;
}

const statePath = (proj, session = 'sess') => path.join(proj.state, `${session}.json`);
const readState = (proj, session = 'sess') => JSON.parse(fs.readFileSync(statePath(proj, session), 'utf8'));

function failureEvent(proj, over = {}) {
  return {
    session_id: 'sess',
    cwd: proj.root,
    tool_name: 'mcp__servicestudio__widget',
    error: 'the call failed',
    tool_input: { screen: 'Home' },
    ...over,
  };
}

function expectSilent(r) {
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr, '');
}

function expectReminder(r) {
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  const out = JSON.parse(r.stdout);
  assert.deepEqual(Object.keys(out), ['hookSpecificOutput']);
  assert.equal(out.hookSpecificOutput.hookEventName, 'PostToolUseFailure');
  const text = out.hookSpecificOutput.additionalContext;
  assert.equal(typeof text, 'string');
  assert.match(text, /lessons\.mjs/);
  assert.match(text, /add --file/);
  assert.match(text, /another team/);
  assert.match(text, /subagent/);
  assert.ok(text.includes(CRITERION), text);
  assert.ok(text.includes(COMMAND), text);
  assert.match(text, /Service Studio MCP call failed/);
  assert.match(text, /cost a round/);
  assert.match(text, /before reporting the task as done/);
  assert.match(text, /session that started it/);
  assert.match(text, /does not run add/);
  assert.match(text, /nothing cost a round/);
  assert.match(text, /one line/);
  assert.doesNotMatch(text, /share/i);
  return text;
}

function expectBlock(r, count) {
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  const out = JSON.parse(r.stdout);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, new RegExp(String(count)));
  // The absolute path of lessons.mjs may itself contain a digit, so the count has to be the parenthesised one.
  assert.ok(out.reason.includes(`(${count})`), out.reason);
  assert.match(out.reason, /Service Studio MCP call failed/);
  assert.ok(out.reason.includes(CRITERION), out.reason);
  assert.ok(out.reason.includes(COMMAND), out.reason);
  assert.doesNotMatch(out.reason, /share/i);
  return out;
}

describe('lessons-hook', () => {
  test('a failure reminds the main session once', () => {
    const p = project();
    fs.chmodSync(p.state, 0o755);
    const first = hook(p, { mode: 'failure', event: failureEvent(p) });
    expectReminder(first);
    const second = hook(p, { mode: 'failure', event: failureEvent(p) });
    expectSilent(second);
    const file = statePath(p);
    const state = readState(p);
    assert.equal(state.failures, 2);
    assert.deepEqual(state.told, ['main']);
    assert.equal(fs.readdirSync(p.state).length, 1);
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(file).mode & 0o777, 0o600);
      assert.equal(fs.statSync(p.state).mode & 0o777, 0o700);
    }
  });

  test('the state holds the four fields and nothing of the tool', () => {
    const p = project();
    const errorMarker = 'ERROR_MARKER_7f3a';
    const inputMarker = 'INPUT_MARKER_7f3a';
    const r = hook(p, {
      mode: 'failure',
      event: failureEvent(p, {
        error: errorMarker,
        tool_input: { query: inputMarker, nested: { note: inputMarker } },
      }),
    });
    expectReminder(r);
    assert.doesNotMatch(r.stdout, /ERROR_MARKER_7f3a/);
    assert.doesNotMatch(r.stdout, /INPUT_MARKER_7f3a/);
    const raw = fs.readFileSync(statePath(p), 'utf8');
    const state = JSON.parse(raw);
    assert.deepEqual(Object.keys(state), ['baseline', 'failures', 'stopTold', 'told']);
    assert.equal(raw.includes(errorMarker), false);
    assert.equal(raw.includes(inputMarker), false);
    const st = fs.statSync(p.logPath);
    assert.deepEqual(state.baseline, { path: p.logPath, size: st.size, mtimeMs: st.mtimeMs });
  });

  test('each subagent is reminded once', () => {
    const p = project();
    const alpha = hook(p, { mode: 'failure', event: failureEvent(p, { agent_id: 'alpha' }) });
    expectReminder(alpha);
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p, { agent_id: 'alpha' }) }));
    const beta = hook(p, { mode: 'failure', event: failureEvent(p, { agent_id: 'beta' }) });
    expectReminder(beta);
    const main = hook(p, { mode: 'failure', event: failureEvent(p) });
    expectReminder(main);
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p) }));
    const state = readState(p);
    assert.equal(state.failures, 5);
    assert.deepEqual(state.told, ['alpha', 'beta', 'main']);
  });

  test('the stop is blocked once, with the count', () => {
    const p = project();
    hook(p, { mode: 'failure', event: failureEvent(p) });
    hook(p, { mode: 'failure', event: failureEvent(p) });
    const armed = hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root, stop_hook_active: true } });
    expectSilent(armed);
    assert.equal(readState(p).stopTold, false);
    assert.equal(readState(p).failures, 2);
    const blocked = hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } });
    expectBlock(blocked, 2);
    assert.equal(readState(p).stopTold, true);
    expectSilent(hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } }));
    assert.equal(readState(p).stopTold, true);
    expectSilent(hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root, stop_hook_active: true } }));
    assert.equal(readState(p).stopTold, true);
    assert.equal(readState(p).failures, 2);
  });

  test('no failure, no block', () => {
    const p = project();
    expectSilent(hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } }));
    assert.equal(readState(p).failures, 0);
    assert.equal(readState(p).stopTold, false);
    expectSilent(hook(p, { mode: 'precompact', event: { session_id: 'sess', cwd: p.root } }));
  });

  test('failures only in subagents still block the main stop once', () => {
    const p = project();
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p, { agent_id: 'sub-1' }) }));
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p, { agent_id: 'sub-2' }) }));
    assert.deepEqual(readState(p).told, ['sub-1', 'sub-2']);
    const blocked = hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } });
    expectBlock(blocked, 2);
    expectSilent(hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } }));
    assert.equal(readState(p).stopTold, true);
    assert.equal(readState(p).failures, 2);
  });

  test('precompact arms the reminders again', () => {
    const p = project();
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p) }));
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p) }));
    expectBlock(hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } }), 2);
    expectSilent(hook(p, { mode: 'precompact', event: { session_id: 'sess', cwd: p.root } }));
    const armed = readState(p);
    assert.deepEqual(armed.told, []);
    assert.equal(armed.stopTold, false);
    assert.equal(armed.failures, 2);
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p) }));
    expectBlock(hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } }), 3);
  });

  test('a change of the log resets the count: appending', () => {
    const p = project();
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p) }));
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p) }));
    fs.appendFileSync(p.logPath, 'another line\n');
    expectSilent(hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } }));
    const state = readState(p);
    assert.equal(state.failures, 0);
    assert.deepEqual(state.told, []);
    assert.equal(state.stopTold, false);
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p) }));
    assert.equal(readState(p).failures, 1);
  });

  test('a change of the log resets the count: shorter text, old mtime', () => {
    const p = project();
    // utimes keeps a whole second and drops a fraction. Pin first, so the restored time can be the one on record.
    const wholeSecond = Math.floor(Date.now() / 1000) - 60;
    fs.utimesSync(p.logPath, wholeSecond, wholeSecond);
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p) }));
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p) }));
    const baseline = readState(p).baseline;
    fs.writeFileSync(p.logPath, 'x');
    fs.utimesSync(p.logPath, baseline.mtimeMs / 1000, baseline.mtimeMs / 1000);
    const after = fs.statSync(p.logPath);
    assert.ok(after.size < baseline.size);
    assert.equal(after.mtimeMs, baseline.mtimeMs);
    expectSilent(hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } }));
    const state = readState(p);
    assert.equal(state.failures, 0);
    assert.deepEqual(state.told, []);
    assert.equal(state.stopTold, false);
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p) }));
  });

  test('a change of the log resets the count: same size, newer mtime', () => {
    const p = project();
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p) }));
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p) }));
    const baseline = readState(p).baseline;
    const newer = baseline.mtimeMs + 10_000;
    fs.utimesSync(p.logPath, newer / 1000, newer / 1000);
    const after = fs.statSync(p.logPath);
    assert.equal(after.size, baseline.size);
    assert.notEqual(after.mtimeMs, baseline.mtimeMs);
    expectSilent(hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } }));
    const state = readState(p);
    assert.equal(state.failures, 0);
    assert.deepEqual(state.told, []);
    assert.equal(state.stopTold, false);
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p) }));
  });

  test('without a log the count still works', () => {
    const p = project({ log: null });
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p) }));
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p) }));
    assert.equal(readState(p).baseline, null);
    assert.equal(readState(p).failures, 2);
    expectBlock(hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } }), 2);
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p) }));
    assert.equal(readState(p).failures, 3);
  });

  test('a tool outside servicestudio is not counted', () => {
    const p = project();
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p, { tool_name: 'mcp__github__search' }) }));
    assert.equal(fs.existsSync(statePath(p)), false);
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p, { tool_name: undefined }) }));
    assert.equal(readState(p).failures, 1);
    const before = fs.readFileSync(statePath(p), 'utf8');
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p, { tool_name: 'Read' }) }));
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p, { tool_name: 'mcp__servicestudio' }) }));
    assert.equal(fs.readFileSync(statePath(p), 'utf8'), before);
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p, { tool_name: 'mcp__servicestudio__again' }) }));
    assert.equal(readState(p).failures, 2);
    assert.deepEqual(readState(p).told, ['main']);
    fs.appendFileSync(p.logPath, 'written since the baseline\n');
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p, { tool_name: 'mcp__other__again' }) }));
    const reset = readState(p);
    assert.equal(reset.failures, 0);
    assert.deepEqual(reset.told, []);
    assert.equal(reset.stopTold, false);
    expectSilent(hook(p, { mode: 'stop', event: { session_id: 'sess', cwd: p.root } }));
  });

  test('O11_LESSONS_HOOK=off turns it off', () => {
    const p = project();
    const r = hook(p, { mode: 'failure', event: failureEvent(p), env: { O11_LESSONS_HOOK: 'off' } });
    expectSilent(r);
    assert.equal(fs.existsSync(statePath(p)), false);
    assert.deepEqual(fs.readdirSync(p.state), []);
  });

  test('an event with a UTF-8 byte order mark, as PowerShell pipes it, still reminds', () => {
    const p = project();
    const json = JSON.stringify(failureEvent(p));
    const input = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(json)]);
    expectReminder(hook(p, { mode: 'failure', input }));
    assert.equal(readState(p).failures, 1);
  });

  test('an event in UTF-16 LE with a byte order mark, as Windows PowerShell writes, still reminds', () => {
    const p = project();
    const json = JSON.stringify(failureEvent(p));
    const input = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(json, 'utf16le')]);
    expectReminder(hook(p, { mode: 'failure', input }));
    assert.equal(readState(p).failures, 1);
  });

  test('broken input is ignored', () => {
    const p = project();
    const good = JSON.stringify(failureEvent(p));
    const cases = [
      { input: '' },
      { input: '   \n' },
      { input: 'not json' },
      { input: '[]' },
      { input: JSON.stringify([{ session_id: 'sess' }]) },
      { input: JSON.stringify({ cwd: p.root, tool_name: 'mcp__servicestudio__widget' }) },
      { mode: 'compact', input: good },
      { mode: undefined, input: good },
    ];
    for (const item of cases) {
      const mode = Object.prototype.hasOwnProperty.call(item, 'mode') ? item.mode : 'failure';
      expectSilent(hook(p, { mode, input: item.input }));
    }
    assert.deepEqual(fs.readdirSync(p.state), []);
    fs.writeFileSync(statePath(p), 'this is not json');
    expectSilent(hook(p, { mode: 'failure', event: failureEvent(p) }));
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p) }));
    const state = readState(p);
    assert.equal(state.failures, 1);
    assert.deepEqual(state.told, ['main']);
    assert.equal(state.stopTold, false);
  });

  test('a session id that is not letters, digits, - or _ writes nothing', () => {
    const p = project();
    const escaped = path.resolve(p.state, '..', 'x.json');
    const escapedBefore = fs.existsSync(escaped);
    for (const sessionId of ['../x', 'a b', 'a/b', 'a.b']) {
      expectSilent(hook(p, { mode: 'failure', event: failureEvent(p, { session_id: sessionId }) }));
    }
    assert.deepEqual(fs.readdirSync(p.state), []);
    assert.equal(fs.existsSync(escaped), escapedBefore);
  });

  test('state files older than seven days are deleted, younger ones kept', () => {
    const p = project();
    const old = path.join(p.state, 'old.json');
    const young = path.join(p.state, 'young.json');
    const almost = path.join(p.state, 'sixdays.json');
    fs.writeFileSync(old, '{"keep":false}\n');
    fs.writeFileSync(young, '{"keep":true}\n');
    fs.writeFileSync(almost, '{"keep":true}\n');
    const eight = new Date(Date.now() - 8 * DAY);
    const six = new Date(Date.now() - 6 * DAY);
    fs.utimesSync(old, eight, eight);
    fs.utimesSync(almost, six, six);
    expectReminder(hook(p, { mode: 'failure', event: failureEvent(p, { session_id: 'current' }) }));
    assert.equal(fs.existsSync(old), false);
    assert.equal(fs.readFileSync(young, 'utf8'), '{"keep":true}\n');
    assert.equal(fs.readFileSync(almost, 'utf8'), '{"keep":true}\n');
    assert.equal(fs.existsSync(statePath(p, 'current')), true);
  });

  test('nothing is written outside the state folder, and the log is never touched', () => {
    const p = project();
    const outside = {
      HOME: temp('hook-home-'),
      USERPROFILE: temp('hook-profile-'),
      TMPDIR: temp('hook-tmpdir-'),
      TEMP: temp('hook-temp-'),
      TMP: temp('hook-tmp-'),
    };
    const before = fs.readFileSync(p.logPath);
    const r = hook(p, { mode: 'failure', event: failureEvent(p), env: outside });
    expectReminder(r);
    for (const dir of Object.values(outside)) assert.deepEqual(fs.readdirSync(dir), []);
    assert.ok(fs.readFileSync(p.logPath).equals(before));
    assert.deepEqual(fs.readdirSync(path.dirname(p.logPath)), ['lessons-log.md']);
    assert.equal(fs.existsSync(`${p.logPath}.lock`), false);
    const names = fs.readdirSync(p.state);
    assert.deepEqual(names, ['sess.json']);
    assert.equal(names.some((name) => name.includes('lock')), false);
  });

  test('the script imports only the allowed modules and never imports lessons.mjs', () => {
    const src = fs.readFileSync(HOOK, 'utf8');
    const imported = [...src.matchAll(/^import\s[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]).sort();
    const allowed = ['node:fs', 'node:os', 'node:path', 'node:process', 'node:url'];
    for (const mod of imported) assert.ok(allowed.includes(mod), `${mod} is not an allowed import`);
    assert.doesNotMatch(src, /from\s+['"][^'"]*lessons\.mjs['"]/);
    assert.doesNotMatch(src, /\bimport\s*\(/);
    assert.doesNotMatch(src, /child_process|node:https?|node:net|node:dns|\bfetch\s*\(|\brequire\s*\(|await import\s*\(/);
  });
});
