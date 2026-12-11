// lessons-hook.mjs: remind the agent to write a lesson after a failed Service Studio MCP call.
// One file, Node 18 or later, no dependencies. It reads the event from stdin and the mode from
// its argument. It never writes the lessons log and never runs add or share. Anything it does
// not understand, and any error, ends in silence and exit 0.
//
// Usage: node lessons-hook.mjs <failure|stop|precompact>
//
// O11_LESSONS_HOOK=off turns it off. O11_LESSONS_HOOK_STATE_DIR names the state folder
// (default: <system temp>/o11-flow-kit).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const LESSONS = fileURLToPath(new URL('./lessons.mjs', import.meta.url));
const CRITERION = 'generic if another team could hit it with nothing of this project named (state the condition, such as the Service Studio version); project otherwise.';
const WEEK = 7 * 24 * 60 * 60 * 1000;
const SESSION_ID = /^[A-Za-z0-9_-]+$/;
const MODES = new Set(['failure', 'stop', 'precompact']);
const SERVICE_STUDIO = 'mcp__servicestudio__';

const self = fileURLToPath(import.meta.url);

function stateDirectory() {
  const fromEnv = process.env.O11_LESSONS_HOOK_STATE_DIR;
  if (fromEnv) return fromEnv;
  return path.join(os.tmpdir(), 'o11-flow-kit');
}

/** The project log, walking up from `start` the way lessons.mjs findLogPath does. Null when there is none. */
function findLogPath(start) {
  for (let dir = path.resolve(start); ;) {
    const candidate = path.join(dir, 'docs', 'outsystems', 'lessons-log.md');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/** `{ path, size, mtimeMs }`, or null when there is no log. A missing log is not a difference. */
function fingerprint(logPath) {
  if (!logPath) return null;
  try {
    const st = fs.statSync(logPath);
    return { path: logPath, size: st.size, mtimeMs: st.mtimeMs };
  } catch {
    return null;
  }
}

function logChanged(baseline, current) {
  if (current === null) return false;
  if (!baseline || typeof baseline !== 'object') return true;
  return baseline.path !== current.path || baseline.size !== current.size || baseline.mtimeMs !== current.mtimeMs;
}

function reminder(atStop, failures) {
  const head = atStop
    ? `A Service Studio MCP call failed (${failures}).`
    : 'A Service Studio MCP call failed.';
  const command = `node ${JSON.stringify(LESSONS)} add --file`;
  return [
    head,
    `If it cost a round, add the lesson before reporting the task as done: ${command}.`,
    CRITERION,
    'A subagent reports the lesson to the session that started it and does not run add.',
    'If nothing cost a round, say so in one line and go on.',
  ].join(' ');
}

function agentId(event) {
  if (typeof event.agent_id === 'string' && event.agent_id) return event.agent_id;
  return 'main';
}

function ignoredFailure(event) {
  return typeof event.tool_name === 'string' && !event.tool_name.startsWith(SERVICE_STUDIO);
}

function freshState() {
  return { baseline: null, failures: 0, stopTold: false, told: [] };
}

function normalize(parsed) {
  const told = Array.isArray(parsed.told) ? parsed.told.filter((id) => typeof id === 'string') : [];
  const failures = typeof parsed.failures === 'number' && Number.isFinite(parsed.failures) ? parsed.failures : 0;
  return {
    baseline: parsed.baseline && typeof parsed.baseline === 'object' && !Array.isArray(parsed.baseline) ? parsed.baseline : null,
    failures,
    stopTold: parsed.stopTold === true,
    told,
  };
}

/** Files in the state folder older than seven days. The folder may not exist yet. */
function sweep(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  const cutoff = Date.now() - WEEK;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const file = path.join(dir, entry.name);
    try {
      if (fs.statSync(file).mtimeMs < cutoff) fs.rmSync(file, { force: true });
    } catch {
      // One stale file must not stop the reminder.
    }
  }
}

function writeState(file, state) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // Windows does not apply Unix modes. The file mode below is best-effort there too.
  }
  const body = JSON.stringify({
    baseline: state.baseline,
    failures: state.failures,
    stopTold: state.stopTold,
    told: state.told,
  });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'w', 0o600);
    try {
      fs.writeFileSync(fd, body);
    } finally {
      fs.closeSync(fd);
    }
    try {
      fs.chmodSync(tmp, 0o600);
    } catch {
      // See the folder chmod above.
    }
    try {
      fs.renameSync(tmp, file);
    } catch (err) {
      // Windows refuses to rename onto a file that already exists.
      if (process.platform !== 'win32' || !fs.existsSync(file)) throw err;
      fs.rmSync(file, { force: true });
      fs.renameSync(tmp, file);
    }
    try {
      fs.chmodSync(file, 0o600);
    } catch {
      // See the folder chmod above.
    }
  } catch (err) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* the state write already failed */ }
    throw err;
  }
}

function emit(value) {
  fs.writeSync(1, `${JSON.stringify(value)}\n`);
}

/**
 * Text of the event. Windows PowerShell, on a UTF-8 code page, writes a byte order mark in front of
 * a pipe, and it may write the event as UTF-16 LE. Either one is still the event.
 */
function decodeStdin(buffer) {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.toString('utf16le', 2);
  const text = buffer.toString('utf8');
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Every byte of stdin. A pipe reports current position only when `position` is null. */
function readStdin() {
  const chunks = [];
  const buf = Buffer.alloc(65536);
  for (;;) {
    let n;
    try {
      n = fs.readSync(0, buf, 0, buf.length, null);
    } catch (err) {
      if (err && (err.code === 'EOF' || err.code === 'EPIPE' || err.code === 'EBADF')) break;
      throw err;
    }
    if (!n) break;
    chunks.push(Buffer.from(buf.subarray(0, n)));
  }
  return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
}

function eventBytes(given) {
  if (Buffer.isBuffer(given)) return given;
  if (typeof given === 'string') return Buffer.from(given);
  return readStdin();
}

function readEvent(given) {
  const raw = decodeStdin(eventBytes(given));
  if (raw.trim() === '') return null;
  const event = JSON.parse(raw);
  if (!event || typeof event !== 'object' || Array.isArray(event)) return null;
  if (typeof event.session_id !== 'string' || !SESSION_ID.test(event.session_id)) return null;
  return event;
}

function loadState(file) {
  if (!fs.existsSync(file)) return freshState();
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not a state object');
    return normalize(parsed);
  } catch {
    // This event stays silent. The next good event finds no file and starts over.
    try { fs.rmSync(file, { force: true }); } catch { /* still start fresh next time if this works */ }
    return null;
  }
}

function run(mode, given) {
  if (process.env.O11_LESSONS_HOOK === 'off') return;
  if (!MODES.has(mode)) return;
  const event = readEvent(given);
  if (!event) return;

  const dir = stateDirectory();
  sweep(dir);
  const file = path.join(dir, `${event.session_id}.json`);
  // No file yet: keep a fresh state in memory so an ignored failure does not create one.
  const state = fs.existsSync(file) ? loadState(file) : freshState();
  if (!state) return;

  const start = typeof event.cwd === 'string' && event.cwd.trim() ? event.cwd : process.cwd();
  const current = fingerprint(findLogPath(start));
  // Reset first, for every event: a lesson written since the baseline disarms the count.
  let reset = false;
  if (state.failures > 0 && logChanged(state.baseline, current)) {
    state.failures = 0;
    state.told = [];
    state.stopTold = false;
    reset = true;
  }
  // A wider matcher, written by hand, must not count tools outside Service Studio.
  if (mode === 'failure' && ignoredFailure(event)) {
    if (reset) writeState(file, state);
    return;
  }

  let output = null;
  if (mode === 'failure') {
    if (state.failures === 0) state.baseline = current;
    state.failures += 1;
    const agent = agentId(event);
    if (!state.told.includes(agent)) {
      state.told.push(agent);
      output = {
        hookSpecificOutput: {
          hookEventName: 'PostToolUseFailure',
          additionalContext: reminder(false, state.failures),
        },
      };
    }
  } else if (mode === 'stop') {
    // stop_hook_active is the follow-up stop after a block: say nothing, and do not arm it again.
    if (!event.stop_hook_active && state.failures > 0 && state.stopTold === false) {
      state.stopTold = true;
      output = { decision: 'block', reason: reminder(true, state.failures) };
    }
  } else if (mode === 'precompact') {
    state.told = [];
    state.stopTold = false;
  }

  writeState(file, state);
  if (output) emit(output);
}

/**
 * Reads one event from stdin, or from `given` when the caller already read it.
 * The settings command reads stdin before the import and passes the bytes: on Node 18 a Windows
 * pipe does not keep bytes that arrive before that read. Never throws and never rejects.
 */
export async function main(mode, given) {
  try {
    run(mode, given);
  } catch {
    // Silence. The hook must not get in the way.
  }
}

function invokedDirectly() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return fs.realpathSync(entry) === fs.realpathSync(self);
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  main(process.argv[2]).then(() => process.exit(0), () => process.exit(0));
}
