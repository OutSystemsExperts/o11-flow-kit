// lessons.mjs: the lessons loop of an OutSystems 11 project built through the Service Studio MCP.
// One file, Node 18 or later, no dependencies, no network access.
//
// Usage: node lessons.mjs <command> [options]
//
// Commands:
//   pending [--area <area>[,<area>...]] [--full] [--json] [--project-only] [--generic-only] [--shareable]
//       What to read before planning: every generic lesson, and every project entry whose
//       Skill status is partial, not in any skill yet, or unclassified. One line per lesson;
//       --full prints whole entries, --json prints an array.
//       --shareable lists the project lessons open for sharing (scope generic, still to read,
//       not superseded, share empty or later or prepared), not the generic lessons. Each line
//       shows the share state, "not asked" when none is recorded.
//   show <id>...
//       Print whole lessons, verbatim. Ids: L-NNN (project log) and G-NNN (generic lessons).
//   add [--file <entries.json>] [--dry-run]
//       Append one entry, or a list of entries, to the project log. The JSON comes from
//       --file or from stdin, and must be UTF-8. Nothing is written unless every entry is valid.
//       The ids are assigned for you and printed. The entries already in the log are never
//       changed. --dry-run prints what would be appended and writes nothing.
//   check [--strict]
//       Validate the project log. Exit 1 on an error, or on a warning too with --strict.
//   share <L-id> [--file <lesson.json>] [--repo <owner/name>] [--json]
//   share --file <lesson.json> [--repo <owner/name>] [--json]
//       Prepare a generic lesson for the kit maintainers. It sends nothing: it prints the text
//       and a link that opens a prefilled GitHub issue, which the user reads and submits.
//       Sharing by id records prepared. The file must state "scope": "generic".
//       Only area, title, symptom, cause and resolution are shared, and the text must not
//       hold a URL or host name, an e-mail address, an @mention, an IPv4 address, an absolute
//       or home path, a GUID, a token or a long hexadecimal string: write a generalised version
//       and pass it with --file. The script cannot see names, two-part domain names, relative
//       paths or IPv6 addresses: read the text before you submit it.
//   mark <L-id> --skill <status> [--note <text>] [--date <YYYY-MM-DD>] [--dry-run]
//   mark <L-id> --scope <generic|project> [--note <text>] [--date <YYYY-MM-DD>] [--dry-run]
//   mark <L-id> --share <declined|later|prepared|submitted> [--note <text>] [--date <YYYY-MM-DD>] [--dry-run]
//       Append one review record for that entry and print its R id. Exactly one of --skill,
//       --scope and --share. A record is a heading "### R-NNN · date · L-id · kind · value"
//       with an optional "- **Note:**" line. --dry-run prints the record and writes nothing.
//   help
//       Print this text.
//
// Options for every command:
//   --log <path>      The project log. Default: docs/outsystems/lessons-log.md, searched from
//                     the current folder upwards.
//   --generic <path>  The generic lessons. Default: ../references/generic-lessons.md,
//                     next to this script.
//   --help            Print this text.
//
// The input of add is a JSON object, or a list of them. Field names are read in any case and
// every value is flattened to one line:
//   area        required, one of the 16 areas below
//   title       required
//   symptom     required
//   cause       required ("unknown" if it was never established)
//   resolution  required ("unresolved" if nothing worked yet)
//   skill       required, starts with one of the statuses below
//   scope       required: generic or project.
//               generic: the lesson would hold in any OutSystems 11 project built through the Service Studio MCP, or in any such project under a condition you can state without naming anything of this project (a Service Studio or platform version, cloud or on-premises, a proxy, a quota). Write the condition in the lesson.
//               project: it only makes sense here: this project's business rules, data, people, the names of its applications and modules, or a quirk of its own infrastructure that cannot be described without naming it.
//               The test: could another team recognise when this bites, with nothing of this project named? Then it is generic.
//   date        YYYY-MM-DD, default today
//   phase       optional, written between the date and the area
//   cost        default "not recorded"
//   evidence    default "none recorded"
//   slide       yes or no, default no
//   supersedes  optional: one L id, ids separated by commas, or a JSON list of L ids.
//               Written as the first field line. Each id must already be in the log and
//               must not be superseded, and an entry cannot supersede one from the same batch.
//
// Areas: session, edit-loop, merge-publish, dependencies, ui, charts, theme, model, logic,
// tests, environment, quota, collaboration, security, planning, review.
//
// Skill statuses: covered (section), partial, missing from the official skill (section),
// new in the skill (section) (also new in our skill), not in any skill yet.
// covered (section), missing from the official skill (section) and new in the skill (section)
// (also written "new in our skill") name the section and need no reading; partial and not in any
// skill yet are pending; anything else is unclassified and counts as pending. Free text may follow a status.
//
// Exit codes: 0 ok, 1 validation failure or refusal, 2 usage error or file not found.

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------- constants

const SEP = ' · ';
const AREAS = [
  'session', 'edit-loop', 'merge-publish', 'dependencies', 'ui', 'charts', 'theme', 'model',
  'logic', 'tests', 'environment', 'quota', 'collaboration', 'security', 'planning', 'review',
];
const NEAR_MISSES = { testing: 'tests', 'reactive-ui': 'ui', 'data-model': 'model', access: 'security' };

/** A legacy area name maps to its area; any other name is returned in lower case. */
function canonicalArea(area) {
  const name = String(area ?? '').trim().toLowerCase();
  return Object.hasOwn(NEAR_MISSES, name) ? NEAR_MISSES[name] : name;
}

// The first prefix that starts the Skill value (case-insensitive) gives the status.
const STATUS_PREFIXES = [
  ['covered', 'covered'],
  ['partial', 'partial'],
  ['missing', 'missing from the official skill'],
  ['new', 'new in the skill'],
  ['new', 'new in our skill'],
  ['none', 'not in any skill yet'],
];
const PENDING = new Set(['partial', 'none', 'unclassified']);
const STATUS_LIST = 'covered (section), partial, missing from the official skill (section), '
  + 'new in the skill (section) (or new in our skill), not in any skill yet';
const SCOPE_SHORT = 'generic if another team could hit it with nothing of this project named (state the condition, such as the Service Studio version); project otherwise.';
const SCOPE_CRITERION = 'generic: the lesson would hold in any OutSystems 11 project built through the Service Studio MCP, '
  + 'or in any such project under a condition you can state without naming anything of this project (a Service Studio or platform version, cloud or on-premises, a proxy, a quota). Write the condition in the lesson. '
  + 'project: it only makes sense here: this project\'s business rules, data, people, the names of its applications and modules, or a quirk of its own infrastructure that cannot be described without naming it. '
  + 'The test: could another team recognise when this bites, with nothing of this project named? Then it is generic.';
const RULES_VERSION = 2;
const RULES_MARKER = /<!--\s*o11-flow-kit rules:\s*(\d+)[^>]*-->/;

// The example of the old template has YYYY-MM-DD as its date and nothing written in these fields. An entry
// with the same date but something written is a real entry whose date was never filled in: it is kept.
const PLACEHOLDER_DATE = 'YYYY-MM-DD';
const EXAMPLE_FIELDS = ['symptom', 'cause', 'resolution', 'skill'];
const PLACEHOLDER_NOTE = /^Delete this example when you add your first entry\.?\s*$/i;
const FIELD_NAMES = ['date', 'phase', 'area', 'title', 'symptom', 'cause', 'resolution', 'skill', 'scope', 'cost', 'evidence', 'slide', 'supersedes'];
const SHARED_FIELDS = ['area', 'title', 'symptom', 'cause', 'resolution'];
// A line of one of these under a record heading means the record was written inside an entry.
const ENTRY_LINE_FIELDS = new Set([...FIELD_NAMES, 'supersedes']);
const SHARE_VALUES = ['declined', 'submitted', 'prepared', 'later'];

const DEFAULT_REPO = 'OutSystemsExperts/o11-flow-kit';
const MAX_LINK_LENGTH = 7000;
const LOCK_WAIT_MS = 10_000;
const LOCK_STALE_MS = 60_000;
const CLOSING_LINE = "Shared from a project lessons log, with the user's consent.";

// Things the text of a shared lesson must not hold. Each match is reported with its field.
// A refusal costs one rewrite of the lesson, a miss publishes a detail of the project: when in doubt, refuse.
const LABEL = '[a-z0-9](?:[a-z0-9-]*[a-z0-9])?';
const HOST_ENDINGS = 'com|net|org|edu|gov|mil|int|info|biz|io|app|dev|cloud|eu|uk|de|fr|es|pt|nl|ch|se|dk|fi|pl|ru|br|ar|mx|ca|au|nz|jp|cn|za';
const POSIX_ROOTS = 'Volumes|private|var|opt|mnt|srv|etc|tmp|root|usr|media|Applications|Library|Network';
const CSS_AT_RULES = 'media|import|font-face|keyframes|supports|charset|layer|page|namespace|container|property|apply|tailwind';
const PATH_SHAPES = [
  /\/(?:Users|home)\/\S*/, // home folders on macOS and Linux, in any case
  /\\(?:Users|home)\\\S*/, // \Users\name, with no drive
  new RegExp(`(?<![\\w.~$%-])/(?:${POSIX_ROOTS})/\\S+`), // absolute paths under the usual roots
  /(?<!\w)~[\\/]\S*/, // ~/ and ~\
  /(?<![A-Za-z0-9])[A-Za-z]:[\\/]\S*/, // a Windows drive
  /(?<![\\\w])\\\\[^\s\\]+\\\S*/, // \\server\share
  /%[A-Za-z_][A-Za-z0-9_]*%[\\/]\S*/, // %USERPROFILE%\...
  /\$\{?(?:HOME|USERPROFILE|APPDATA|LOCALAPPDATA|HOMEPATH|TMPDIR|PWD)\}?[\\/]\S*/, // $HOME/...
];
const GUARDS = [
  ['a URL', /[a-z][a-z0-9+.-]*:\/\/\S*/gi],
  // a host name written without a scheme: three or more parts, or one name and a path
  ['a host name', new RegExp(`(?<![\\w.@-])(?:${LABEL}\\.){2,}(?:${HOST_ENDINGS})(?![\\w-])(?::\\d+)?(?:/\\S*)?`, 'gi')],
  ['a host name', new RegExp(`(?<![\\w.@-])${LABEL}\\.(?:${HOST_ENDINGS})(?![\\w-])(?::\\d+)?/\\S*`, 'gi')],
  ['an e-mail address', /[\p{L}\p{N}_.%+-]+@(?:[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+|localhost\b)/gu],
  ['an @mention', new RegExp(`(?<![\\w.@-])@(?!(?:${CSS_AT_RULES})\\b)[a-z0-9][a-z0-9-]*`, 'gi')],
  ['an IPv4 address', /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d?\d)\b/g],
  ['a local path', new RegExp(PATH_SHAPES.map((shape) => shape.source).join('|'), 'gi')],
  ['a GUID', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi],
  ['a long hexadecimal string', /[0-9a-fA-F]{20,}/g],
  ['a token', /\b(?:gh[pousr]_|github_pat_|sk-|xox[abprs]-|AKIA|AIza)[A-Za-z0-9_-]{8,}|\b(?=[A-Za-z0-9_]*\d)(?=[A-Za-z0-9_]*[A-Za-z])[A-Za-z0-9_]{32,}\b/g],
];

// What each command accepts: option name -> takes a value.
const COMMON_OPTIONS = { log: true, generic: true, help: false };
const COMMANDS = {
  pending: { options: { area: true, full: false, json: false, 'project-only': false, 'generic-only': false, shareable: false }, run: cmdPending },
  show: { options: {}, run: cmdShow },
  add: { options: { file: true, 'dry-run': false }, run: cmdAdd },
  mark: { options: { skill: true, scope: true, share: true, note: true, date: true, 'dry-run': false }, run: cmdMark },
  check: { options: { strict: false }, run: cmdCheck },
  share: { options: { file: true, repo: true, json: false }, run: cmdShare },
  help: { options: {}, run: () => { out(usage()); return 0; } },
};

// ---------------------------------------------------------------- output and errors

const out = (text) => process.stdout.write(text);
const err = (text) => process.stderr.write(text.endsWith('\n') ? text : `${text}\n`);

class CliError extends Error {
  constructor(message, code = 1, { showUsage = false } = {}) {
    super(message);
    this.code = code;
    this.showUsage = showUsage;
  }
}
const usageError = (message) => new CliError(message, 2, { showUsage: true });

/** The first comment block of this file. */
function usage() {
  const lines = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split(/\r?\n/);
  const block = [];
  for (const line of lines) {
    if (!line.startsWith('//')) break;
    block.push(line.replace(/^\/\/ ?/, ''));
  }
  return `${block.join('\n')}\n`;
}

// ---------------------------------------------------------------- reading files

function readBuffer(file) {
  try {
    return fs.readFileSync(file);
  } catch (e) {
    // A file that is not there is the user's mistake (2); one that is there and cannot be read is a refusal (1).
    throw new CliError(`Cannot read ${file}: ${e.code === 'ENOENT' ? 'no such file' : e.message}.`, e.code === 'ENOENT' ? 2 : 1);
  }
}

/** Text of a Markdown or JSON file without its byte order mark; reads UTF-8 and UTF-16 LE (Windows PowerShell). */
function decode(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.toString('utf16le', 2);
  const text = buffer.toString('utf8');
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Text typed by the agent (JSON for add and share): it must be UTF-8 or UTF-16. Bytes from an 8-bit code page
 * (what some Windows tools write) decode to U+FFFD, and a log must never receive those.
 */
function decodeInput(buffer, source) {
  const text = decode(buffer);
  if (text.includes('\uFFFD')) {
    throw new CliError(`${source} is not UTF-8 text. Save it as UTF-8 (the file tool of the agent does) and run the command again.`);
  }
  return text;
}

function findLogPath(opts) {
  if (opts.log) return path.resolve(opts.log);
  for (let dir = process.cwd(); ;) {
    const candidate = path.join(dir, 'docs', 'outsystems', 'lessons-log.md');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function noLogMessage(opts) {
  const where = opts.log ? `at ${path.resolve(opts.log)}` : 'at docs/outsystems/lessons-log.md (searched from the current folder upwards)';
  return `There is no lessons log ${where}. Run the o11-flow-setup skill to create it, or copy its `
    + 'assets/lessons-log.template.md to docs/outsystems/lessons-log.md at the project root. '
    + 'To use a log somewhere else, pass --log <path>.';
}

/** The project log, or null when there is none. */
function openLog(opts) {
  const file = findLogPath(opts);
  if (!file || !fs.existsSync(file)) return null;
  return { file, text: readBuffer(file).toString('utf8') };
}

function requireLog(opts) {
  const log = openLog(opts);
  if (!log) throw new CliError(noLogMessage(opts), 2);
  return log;
}

/** The entries of the project log. Says on stderr when a code fence that is never closed hides some of them. */
function readEntries(log) {
  const parsed = parseEntries(log.text);
  if (parsed.openFence !== null) {
    err(`note: the code fence that opens at line ${parsed.openFence} of ${log.file} is never closed, so the entries after it are not read. `
      + 'Close it with a line of three backticks.');
  }
  return parsed;
}

/** The generic lessons shipped with the kit; a missing file counts as empty. */
function loadGeneric(opts) {
  const file = opts.generic
    ? path.resolve(opts.generic)
    : fileURLToPath(new URL('../references/generic-lessons.md', import.meta.url));
  if (!fs.existsSync(file)) {
    err(`note: there is no generic lessons file at ${file}; no generic lesson is listed.`);
    return [];
  }
  return parseEntries(decode(readBuffer(file))).entries.filter((e) => e.kind === 'G');
}

// ---------------------------------------------------------------- parsing

/** The lines of a text and the offset where each one starts. A line ends at LF or CRLF. */
function splitLines(text) {
  const lines = [];
  const starts = [];
  const eol = /\r?\n/g;
  let from = 0;
  for (let m = eol.exec(text); m; m = eol.exec(text)) {
    starts.push(from);
    lines.push(text.slice(from, m.index));
    from = m.index + m[0].length;
  }
  starts.push(from);
  lines.push(text.slice(from));
  return { lines, starts };
}

/**
 * Splits a log into entries and review records. An entry starts at a "### L-n" or "### G-n" heading
 * outside a fenced block, after the "## Entries" heading when there is one, and runs to the next
 * "## " or "### " heading. A record is a "### R-n" heading in that same region; the heading ends the
 * entry above it. `openFence` is the line (from 1) of a code fence that is never closed, or null:
 * everything after it is inside the fence, so no entry or record there can be read.
 */
function parseEntries(text) {
  const { lines, starts } = splitLines(text.replace(/^\uFEFF/, ''));
  const fenced = [];
  const headings = [];
  let fence = null;
  let entriesAt = -1;
  lines.forEach((line, i) => {
    // A backtick fence has no backtick in its info string: "```x```" opens an inline code span instead.
    const m = /^ {0,3}(?:(`{3,})([^`]*)|(~{3,})(.*))$/.exec(line);
    const mark = m && (m[1] ?? m[3]);
    const info = m && (m[1] ? m[2] : m[4]);
    if (fence) {
      fenced[i] = true;
      if (mark && mark[0] === fence.char && mark.length >= fence.size && info.trim() === '') fence = null;
    } else if (mark) {
      fence = { char: mark[0], size: mark.length, line: i + 1 };
      fenced[i] = true;
    } else if (/^#{2,3}\s/.test(line)) {
      if (/^##\s+Entries\s*$/i.test(line)) entriesAt = i;
      headings.push(i);
    }
  });

  const all = [];
  const records = [];
  headings.forEach((start, k) => {
    if (start < entriesAt) return;
    const line = lines[start].trimEnd();
    const entryMatch = /^### ([LG])-(\d+)(.*)$/.exec(line);
    const recordMatch = /^### R-(\d+)(.*)$/.exec(line);
    const entryRest = entryMatch ? entryMatch[3] : null;
    const recordRest = recordMatch ? recordMatch[2] : null;
    const entryOk = entryMatch && (entryRest === '' || entryRest.startsWith(SEP));
    const recordOk = recordMatch && (recordRest === '' || recordRest.startsWith(SEP));
    if (!entryOk && !recordOk) return;
    let end = headings[k + 1] ?? lines.length;
    while (end > start + 1 && lines[end - 1].trim() === '') end -= 1;
    if (entryOk) all.push(makeEntry(lines, fenced, start, end, entryMatch));
    else records.push(makeRecord(lines, fenced, start, end, recordMatch));
  });
  return {
    lines,
    starts,
    entries: all.filter((e) => !e.placeholder),
    placeholders: all.filter((e) => e.placeholder),
    records,
    openFence: fence ? fence.line : null,
  };
}

function makeEntry(lines, fenced, start, end, [, kind, digits, rest]) {
  const segments = rest === '' ? [] : rest.slice(SEP.length).split(SEP);
  let date;
  let phase = null;
  let area;
  let title;
  if (kind === 'L' && segments.length >= 4) {
    [date, phase, area] = segments;
    title = segments.slice(3).join(SEP);
  } else {
    [date, area] = segments;
    title = segments.slice(2).join(SEP);
  }
  const fields = {};
  for (let i = start + 1; i < end; i += 1) {
    const f = fenced[i] ? null : /^- \*\*([^*:]+):\*\*\s*(.*)$/.exec(lines[i]);
    const name = f?.[1].trim().toLowerCase();
    if (f && !(name in fields)) fields[name] = f[2].trim();
  }
  return {
    kind,
    num: Number(digits),
    id: `${kind}-${digits}`,
    date: date ?? '',
    phase,
    area: area ?? '',
    title: title ?? '',
    fields,
    supersedes: (fields.supersedes ?? '').split(',').map((token) => token.trim()).filter(Boolean),
    start,
    end,
    placeholder: kind === 'L' && date === PLACEHOLDER_DATE && EXAMPLE_FIELDS.every((name) => !fields[name]),
    raw: lines.slice(start, end).join('\n'),
  };
}

function makeRecord(lines, fenced, start, end, [, digits, rest]) {
  const segments = rest === '' ? [] : rest.slice(SEP.length).split(SEP);
  const [date = '', target = '', recordKind = '', ...valueParts] = segments;
  const fields = {};
  const entryFieldLines = [];
  for (let i = start + 1; i < end; i += 1) {
    const f = fenced[i] ? null : /^- \*\*([^*:]+):\*\*\s*(.*)$/.exec(lines[i]);
    if (!f) continue;
    const name = f[1].trim().toLowerCase();
    if (!(name in fields)) fields[name] = f[2].trim();
    if (ENTRY_LINE_FIELDS.has(name)) entryFieldLines.push(lines[i]);
  }
  return {
    kind: 'R',
    num: Number(digits),
    id: `R-${digits}`,
    date,
    target,
    recordKind,
    value: valueParts.join(SEP),
    fields,
    entryFieldLines,
    malformed: segments.length < 4,
    start,
    end,
    raw: lines.slice(start, end).join('\n'),
  };
}

function statusOf(skill = '') {
  const lower = skill.trim().toLowerCase();
  const hit = STATUS_PREFIXES.find(([, prefix]) => lower.startsWith(prefix));
  return hit ? hit[0] : 'unclassified';
}

const HAS_SECTION = /\([^)]*\S[^)]*\)/;

/** The status phrase when it is one of the two that need a section and names none, else null. */
function bareSectionPhrase(skill) {
  const text = (skill ?? '').trim();
  if (!text || HAS_SECTION.test(text)) return null;
  const hit = STATUS_PREFIXES.find(([, prefix]) => text.toLowerCase().startsWith(prefix));
  if (!hit || (hit[0] !== 'missing' && hit[0] !== 'new')) return null;
  return hit[1];
}

/** The message `add` gives for a bad Skill value, or null when `add` would accept it. An empty value is the required-field error, not this one. */
function skillProblem(skill) {
  const text = (skill ?? '').trim();
  if (!text) return null;
  const status = statusOf(text);
  if (status === 'unclassified') return `skill must start with one of: ${STATUS_LIST}.`;
  if (status === 'covered' && !/^covered\s*\([^)]*\S[^)]*\)/i.test(text)) {
    return 'skill "covered" must name the section in parentheses, for example "covered (SKILL.md section 3)".';
  }
  const phrase = bareSectionPhrase(text);
  if (phrase) {
    return `skill must name the section in parentheses, for example "${phrase} (outsystems-mcp-pitfalls, section 3)". `
      + 'A lesson no skill states yet is "not in any skill yet", and the gap in the official skill can go in the text after the status.';
  }
  return null;
}

const scopeOf = (entry) => {
  const scope = (entry.fields.scope ?? '').toLowerCase();
  return scope === 'generic' || scope === 'project' ? scope : null;
};

// The state's scope: the first word, when it is generic or project. check still wants the whole line to be exactly one of the two.
const statedScope = (entry) => {
  const match = /^(generic|project)\b/i.exec(entry.fields.scope ?? '');
  return match ? match[1].toLowerCase() : null;
};

const isDate = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

function parseId(text) {
  const m = /^([LG])-?(\d+)$/i.exec(text.trim());
  return m && { kind: m[1].toUpperCase(), num: Number(m[2]) };
}

const byNumber = (a, b) => a.num - b.num;

// ---------------------------------------------------------------- command line

function parseArgs(argv, options) {
  const opts = {};
  const args = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') {
      args.push(...argv.slice(i + 1));
      break;
    }
    if (!arg.startsWith('--')) {
      args.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    if (!Object.hasOwn(options, name)) throw usageError(`Unknown option --${name}.`);
    if (!options[name]) {
      if (eq !== -1) throw usageError(`Option --${name} takes no value.`);
      opts[name] = true;
    } else {
      const value = eq === -1 ? argv[++i] : arg.slice(eq + 1);
      if (value === undefined || value === '') throw usageError(`Option --${name} needs a value.`);
      opts[name] = value;
    }
  }
  return { opts, args };
}

async function readStdin() {
  if (process.stdin.isTTY) return Buffer.alloc(0);
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function parseJson(text, source) {
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new CliError(`${source} is not valid JSON (${e.message}). Fix it and run the command again.`);
  }
}

// ---------------------------------------------------------------- lessons: validation and format

const flatten = (value) => value.replace(/\s+/g, ' ').trim();
// A middle dot standing alone (the value is already flat) reads as the separator, also at either end of the value.
const noSeparator = (value) => value.split(' ').map((word) => (word === '·' ? '-' : word)).join(' ');
const pad = (n, width = 3) => String(n).padStart(width, '0');
const canonicalId = (num) => `L-${pad(num)}`;

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
}

/**
 * Checks one lesson as typed by the agent. `full` asks for every field of a log entry; without it only the
 * five fields that are shared are checked and the other fields are ignored (a scope of "project" is still reported).
 */
function normalizeLesson(raw, label, full) {
  const errors = [];
  const fail = (message) => errors.push(`${label}: ${message}`);
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    fail('must be a JSON object.');
    return { errors };
  }
  const given = {};
  for (const [key, value] of Object.entries(raw)) {
    const name = key.toLowerCase();
    if (full && !FIELD_NAMES.includes(name)) fail(`unknown field "${key}"; the fields are ${FIELD_NAMES.join(', ')}.`);
    given[name] = value;
  }
  const text = (name, { required = false, fallback = '' } = {}) => {
    const value = given[name];
    if (value === undefined || value === null) {
      if (required) fail(`${name} is required.`);
      return fallback;
    }
    if (typeof value !== 'string') {
      fail(`${name} must be text.`);
      return fallback;
    }
    const flat = flatten(value);
    if (flat === '' && required) fail(`${name} must not be empty.`);
    return flat || fallback;
  };

  const lesson = {
    area: text('area', { required: true }).toLowerCase(),
    title: noSeparator(text('title', { required: true })),
    symptom: text('symptom', { required: true }),
    cause: text('cause', { required: true }),
    resolution: text('resolution', { required: true }),
    scope: text('scope', { required: full }).toLowerCase(),
  };
  if (lesson.area && !AREAS.includes(lesson.area)) {
    const meant = NEAR_MISSES[lesson.area];
    fail(`area "${lesson.area}" is not one of the 16 areas (${AREAS.join(', ')}).${meant ? ` Did you mean "${meant}"?` : ''}`);
  }
  if (full && lesson.scope && lesson.scope !== 'generic' && lesson.scope !== 'project') {
    fail(`scope must be generic or project. ${SCOPE_CRITERION}`);
  }
  if (!full) return { errors, lesson };

  lesson.skill = text('skill', { required: true });
  const problem = skillProblem(lesson.skill);
  if (problem) fail(problem);
  lesson.date = text('date', { fallback: today() });
  if (!isDate(lesson.date)) fail('date must be a real day written YYYY-MM-DD.');
  lesson.phase = noSeparator(text('phase'));
  lesson.cost = text('cost', { fallback: 'not recorded' });
  lesson.evidence = text('evidence', { fallback: 'none recorded' });
  lesson.slide = typeof given.slide === 'boolean'
    ? (given.slide ? 'yes' : 'no')
    : String(given.slide ?? '').trim().toLowerCase() || 'no';
  if (lesson.slide !== 'yes' && lesson.slide !== 'no') fail('slide must be yes or no.');
  lesson.supersedes = supersedeIds(given.supersedes, fail);
  return { errors, lesson };
}

/** Canonical L ids from a string, a comma-separated string or a JSON list. Duplicates are dropped. */
function supersedeIds(value, fail) {
  if (value === undefined || value === null || value === '') return [];
  const tokens = Array.isArray(value) ? value : (typeof value === 'string' ? flatten(value).split(',') : null);
  if (!tokens) {
    fail('supersedes must be an L id, several separated by commas, or a list of ids.');
    return [];
  }
  const ids = [];
  const seen = new Set();
  for (const token of tokens) {
    if (typeof token !== 'string') {
      fail('supersedes must be an L id, several separated by commas, or a list of ids.');
      continue;
    }
    const text = flatten(token);
    if (!text) continue;
    const id = parseId(text);
    if (!id || id.kind !== 'L') {
      fail(`supersedes "${text}" is not an L id.`);
      continue;
    }
    const canon = canonicalId(id.num);
    if (seen.has(canon)) continue;
    seen.add(canon);
    ids.push(canon);
  }
  return ids;
}

function formatBlock(id, l) {
  const lines = [
    `### ${[id, l.date, ...(l.phase ? [l.phase] : []), l.area, l.title].join(SEP)}`,
  ];
  if (l.supersedes?.length) lines.push(`- **Supersedes:** ${l.supersedes.join(', ')}`);
  lines.push(
    `- **Symptom:** ${l.symptom}`,
    `- **Cause:** ${l.cause}`,
    `- **Resolution:** ${l.resolution}`,
    `- **Cost:** ${l.cost}`,
    `- **Skill:** ${l.skill}`,
    `- **Scope:** ${l.scope}`,
    `- **Evidence:** ${l.evidence}`,
    `- **Slide:** ${l.slide}`,
  );
  return lines;
}

const FIELD_LINE = /^- \*\*[^*:]+:\*\*/;

/** The lines of the old template's example to cut: its note, its heading and its field lines, and the blank lines left over. */
function exampleLines({ lines }, example) {
  let from = example.start;
  let i = from - 1;
  while (i >= 0 && lines[i].trim() === '') i -= 1;
  if (i >= 0 && PLACEHOLDER_NOTE.test(lines[i])) from = i;
  // The heading and the field lines under it. Whatever else follows, such as text the user wrote, stays.
  let to = example.start + 1;
  for (let k = to; k < example.end; k += 1) {
    if (FIELD_LINE.test(lines[k])) to = k + 1;
    else if (lines[k].trim() !== '') break;
  }
  while (to < lines.length && lines[to].trim() === '' && (from === 0 || lines[from - 1].trim() === '')) to += 1;
  return [from, to];
}

/** The line ending the log uses at its end: the one that closes its last line of text, else the last one it has. */
function lineEndingOf(body, lastText) {
  const nl = lastText === -1 ? -1 : body.indexOf('\n', lastText);
  const at = nl !== -1 ? nl : body.lastIndexOf('\n');
  return at > 0 && body[at - 1] === '\r' ? '\r\n' : '\n';
}

/**
 * What to do to the log text to append the blocks `makeBlocks` builds from the log as parsed.
 * Nothing that is already there is changed, except for the cutting of the example of the old template
 * (`removedExample`, which asks for the whole file to be rewritten): `addition` goes after the text as it
 * is, with the blank line and the line ending that are missing. When `makeBlocks` returns no block the
 * plan is `empty` and the log's bytes stay as they were: the example is not cut and no line ending is added.
 */
function planAppend(logText, makeBlocks) {
  const bom = logText.startsWith('\uFEFF') ? '\uFEFF' : '';
  let body = logText.slice(bom.length);
  const parsed = parseEntries(body);
  if (parsed.openFence !== null) {
    throw new CliError(`The log has a code fence that opens at line ${parsed.openFence} and is never closed, so the entries after it are `
      + 'not read by this script, and a new entry would be hidden as well. Close the fence with a line of three backticks, '
      + 'and run the command again. Nothing was written.');
  }

  const { ids = [], blocks = [] } = makeBlocks(parsed);
  if (blocks.length === 0) {
    return { ids, blocks, addition: '', text: logText, removedExample: false, empty: true };
  }

  // Cut from the end, so the offsets of the cuts that come first stay valid.
  const cuts = parsed.placeholders.map((example) => exampleLines(parsed, example)).sort((a, b) => b[0] - a[0]);
  for (const [from, to] of cuts) {
    body = body.slice(0, parsed.starts[from]) + body.slice(to < parsed.lines.length ? parsed.starts[to] : body.length);
  }

  let lastText = body.length - 1;
  while (lastText >= 0 && /\s/.test(body[lastText])) lastText -= 1;
  const eol = lineEndingOf(body, lastText);
  let lead = '';
  if (lastText === -1) {
    lead = body === '' || body.endsWith('\n') ? '' : eol;
  } else {
    const closes = body.indexOf('\n', lastText);
    const rest = closes === -1 ? null : body.slice(closes + 1);
    if (rest === null) lead = eol + eol;
    else if (rest === '') lead = eol;
    else lead = rest.endsWith('\n') ? '' : eol;
  }

  const addition = lead + blocks.map((block, i) => (i ? eol : '') + block.join(eol) + eol).join('');
  return { ids, blocks, addition, text: bom + body + addition, removedExample: cuts.length > 0, empty: false };
}

/** Puts the plan on disk. The log is appended to, or, to cut the example, replaced whole by a file written beside it. */
function commitPlan(file, original, plan) {
  if (!plan.removedExample) {
    try {
      fs.appendFileSync(file, plan.addition);
    } catch (e) {
      try {
        fs.truncateSync(file, original.length); // take back what was written before the failure
      } catch { /* the original error is the one to report */ }
      throw new CliError(`Could not write to ${file} (${e.code ?? e.message}). The log was left as it was; nothing was added.`);
    }
    return;
  }
  if (!Buffer.from(original.toString('utf8'), 'utf8').equals(original)) {
    throw new CliError(`The log is not valid UTF-8, so rewriting it to drop the example of the template would damage it. Save ${file} as UTF-8, `
      + 'or delete the example by hand, and run the command again. Nothing was written.');
  }
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temporary, plan.text, { flag: 'wx' });
    try {
      fs.chmodSync(temporary, fs.statSync(file).mode & 0o7777);
    } catch { /* keeping the permissions is a courtesy */ }
    fs.renameSync(temporary, file);
  } catch (e) {
    fs.rmSync(temporary, { force: true });
    throw new CliError(`Could not write ${file} (${e.code ?? e.message}). The log was left as it was; nothing was added.`);
  }
}

/** Holds the lock, reads the log again, and writes the plan unless there is nothing to append. */
function appendUnderLock(logFile, makeBlocks) {
  return withLock(logFile, () => {
    const original = fs.readFileSync(logFile);
    const plan = planAppend(original.toString('utf8'), makeBlocks);
    if (!plan.empty) commitPlan(logFile, original, plan);
    return plan;
  });
}

// ---------------------------------------------------------------- lock

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Runs `work` while holding "<log>.lock", created exclusively. A lock older than a minute is a crashed run's. */
function withLock(logFile, work) {
  const lock = `${logFile}.lock`;
  const wanted = process.env.O11_LESSONS_LOCK_WAIT_MS;
  const waitMs = wanted && Number.isFinite(Number(wanted)) ? Number(wanted) : LOCK_WAIT_MS;
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      fs.writeFileSync(lock, `${process.pid}\n`, { flag: 'wx' });
      break;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    let age;
    try {
      age = Date.now() - fs.statSync(lock).mtimeMs;
    } catch {
      continue; // the holder finished between our two calls
    }
    if (age > LOCK_STALE_MS) {
      fs.rmSync(lock, { force: true });
    } else if (Date.now() >= deadline) {
      throw new CliError(`Another run holds the lock ${lock}. Wait for it to finish and try again; if no other run is active, delete that file.`);
    } else {
      sleep(50);
    }
  }
  try {
    return work();
  } finally {
    fs.rmSync(lock, { force: true });
  }
}

// ---------------------------------------------------------------- records and the state of an entry

function namesEntry(record, num) {
  const id = parseId(record.target ?? '');
  return Boolean(id && id.kind === 'L' && id.num === num);
}

/** Why a record changes nothing, or null when its target, kind and value are valid. A bad R id or date is not a reason. */
function recordIssue(record, parsed) {
  if (record.malformed) return 'the heading is malformed; it needs a date, a target, a kind and a value.';
  const id = parseId(record.target ?? '');
  if (!id || id.kind !== 'L') return `the target "${record.target}" is not an L id.`;
  const found = parsed.entries.filter((e) => e.kind === 'L' && e.num === id.num);
  if (found.length === 0) return `the target ${canonicalId(id.num)} is missing from the log.`;
  if (!found.some((e) => e.start < record.start)) return `the target ${canonicalId(id.num)} is written after this record.`;
  const kind = record.recordKind.trim().toLowerCase();
  if (kind !== 'skill' && kind !== 'scope' && kind !== 'share') return `the kind "${record.recordKind}" is unknown.`;
  const value = record.value.trim();
  if (kind === 'scope' && value.toLowerCase() !== 'generic' && value.toLowerCase() !== 'project') {
    return `the value "${record.value}" is unknown for scope.`;
  }
  if (kind === 'share' && !SHARE_VALUES.includes(value.toLowerCase())) return `the value "${record.value}" is unknown for share.`;
  if (kind === 'skill' && skillProblem(value)) return `the value "${record.value}" is unknown for skill.`;
  return null;
}

/** Why one Supersedes token changes nothing, or null when it names an earlier L entry. */
function supersedeProblem(token, entry, entries) {
  const id = parseId(token);
  if (!id || id.kind !== 'L') return `Supersedes "${token}" is not an L id.`;
  if (id.num === entry.num) return `Supersedes names ${canonicalId(id.num)}, which is this entry.`;
  const found = entries.filter((e) => e.kind === 'L' && e.num === id.num);
  if (found.length === 0) return `Supersedes names ${canonicalId(id.num)}, which is missing from the log.`;
  if (!found.some((e) => e.start < entry.start)) return `Supersedes names ${canonicalId(id.num)}, which is written after this entry.`;
  return null;
}

const isPendingState = (state) => PENDING.has(state.status) && !state.supersededBy;

/**
 * One state per L entry number. Share with no record of its own is inherited; a closed answer
 * (declined, then submitted, then prepared, then later) wins, including through a chain.
 */
function entryStates(parsed) {
  const entries = parsed.entries.filter((e) => e.kind === 'L');
  const states = new Map();
  for (const entry of entries) {
    if (states.has(entry.num)) continue;
    const mine = parsed.records.filter((r) => recordIssue(r, parsed) === null && namesEntry(r, entry.num));
    const last = (kind) => {
      const found = mine.filter((r) => r.recordKind.trim().toLowerCase() === kind);
      return found.length ? found[found.length - 1] : null;
    };
    const skill = last('skill');
    const scope = last('scope');
    const share = last('share');
    const supersedes = [];
    const seenTarget = new Set();
    for (const token of entry.supersedes) {
      if (supersedeProblem(token, entry, entries)) continue;
      const canon = canonicalId(parseId(token).num);
      if (seenTarget.has(canon)) continue;
      seenTarget.add(canon);
      supersedes.push(canon);
    }
    states.set(entry.num, {
      status: skill ? statusOf(skill.value) : statusOf(entry.fields.skill),
      scope: scope ? scope.value.trim().toLowerCase() : statedScope(entry),
      supersededBy: null,
      share: share ? share.value.trim().toLowerCase() : null,
      supersedes,
    });
  }

  for (const entry of entries) {
    for (const token of entry.supersedes) {
      if (supersedeProblem(token, entry, entries)) continue;
      const target = states.get(parseId(token).num);
      if (target && target.supersededBy === null) target.supersededBy = canonicalId(entry.num);
    }
  }

  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.num)) continue;
    seen.add(entry.num);
    const state = states.get(entry.num);
    if (state.share) continue;
    const inherited = [];
    for (const canon of state.supersedes) {
      const other = states.get(parseId(canon).num);
      if (other?.share) inherited.push(other.share);
    }
    state.share = SHARE_VALUES.find((name) => inherited.includes(name)) ?? null;
  }
  return states;
}

// ---------------------------------------------------------------- commands

function toRow(entry, state) {
  const generic = entry.kind === 'G';
  return {
    id: entry.id,
    source: generic ? 'generic' : 'project',
    date: entry.date,
    phase: entry.phase,
    area: entry.area,
    title: entry.title,
    status: generic ? null : state.status,
    scope: generic ? 'generic' : state.scope,
    share: generic ? null : state.share,
    supersedes: generic ? [] : state.supersedes,
    fields: entry.fields,
  };
}

/** The names given to `--area`. An unknown name is exit 2, with no usage text. */
function areaNames(value) {
  const names = value.split(',').map((a) => a.trim().toLowerCase()).filter(Boolean);
  if (names.length === 0) throw usageError('--area needs at least one area.');
  for (const name of names) {
    if (AREAS.includes(name) || Object.hasOwn(NEAR_MISSES, name)) continue;
    throw new CliError(`area "${name}" is not one of the 16 areas (${AREAS.join(', ')}).`, 2);
  }
  return names;
}

function holdsKitRules(text) {
  if (text.includes('Rules for building in OutSystems 11 through the Service Studio MCP')) return true;
  const opens = (phrase) => text.split(/\r?\n/).some((line) => line.replace(/^\s*\d+\.\s+/, '').startsWith(phrase));
  return opens('**Load the skills first.**') && opens('**Signatures first.**');
}

/** One note when the log was found by the search and AGENTS.md holds older kit rules, or none. */
function noteRules(opts) {
  if (opts.log) return;
  const logFile = findLogPath(opts);
  if (!logFile) return;
  const projectRoot = path.dirname(path.dirname(path.dirname(logFile)));
  const agents = path.join(projectRoot, 'AGENTS.md');
  if (!fs.existsSync(agents)) return;
  const rules = decode(readBuffer(agents));
  if (!holdsKitRules(rules)) return;
  const marker = RULES_MARKER.exec(rules);
  if (marker && Number(marker[1]) >= RULES_VERSION) return;
  err('note: AGENTS.md holds the kit\'s rules with an older rules marker than this script expects, or none. Run the o11-flow-setup skill to review them.');
}

const isShareable = (state) => Boolean(state)
  && state.scope === 'generic'
  && isPendingState(state)
  && (state.share === null || state.share === 'later' || state.share === 'prepared');

function cmdPending({ opts, args }) {
  if (args.length) throw usageError(`pending takes no argument, got "${args[0]}".`);
  if (opts['project-only'] && opts['generic-only']) throw usageError('--project-only and --generic-only exclude each other.');
  if (opts.shareable && opts['generic-only']) throw usageError('--shareable and --generic-only exclude each other.');
  const areas = opts.area === undefined ? null : areaNames(opts.area);
  const wanted = (entry) => !areas || areas.some((name) => canonicalArea(entry.area) === canonicalArea(name));
  noteRules(opts);

  const sections = [];
  let states = new Map();
  if (opts.shareable) {
    const log = openLog(opts);
    let entries = [];
    if (log) {
      const parsed = readEntries(log);
      states = entryStates(parsed);
      entries = parsed.entries
        .filter((entry) => entry.kind === 'L' && isShareable(states.get(entry.num)) && wanted(entry))
        .sort(byNumber);
    } else {
      err(`note: ${noLogMessage(opts)}`);
    }
    sections.push({ title: 'Project lessons open for sharing', entries, shareable: true });
  } else {
    if (!opts['project-only']) {
      sections.push({ title: 'Generic lessons', entries: loadGeneric(opts).filter(wanted).sort(byNumber) });
    }
    if (!opts['generic-only']) {
      const log = openLog(opts);
      if (log) {
        const parsed = readEntries(log);
        states = entryStates(parsed);
        const entries = parsed.entries
          .filter((entry) => entry.kind === 'L' && isPendingState(states.get(entry.num)) && wanted(entry))
          .sort(byNumber);
        sections.push({ title: 'Project lessons to read', entries });
      } else {
        err(`note: ${noLogMessage(opts)} Only the generic lessons are listed.`);
      }
    }
  }

  if (opts.json) {
    const rows = sections.flatMap((section) => section.entries.map((entry) => toRow(entry, entry.kind === 'L' ? states.get(entry.num) : null)));
    out(`${JSON.stringify(rows, null, 2)}\n`);
    return 0;
  }
  const lines = [];
  for (const { title, entries, shareable } of sections) {
    lines.push(`${title} (${entries.length})`);
    for (const entry of entries) {
      if (opts.full && !shareable) lines.push('', entry.raw);
      else if (shareable) {
        const share = states.get(entry.num).share ?? 'not asked';
        lines.push(`${entry.id}${SEP}${entry.area}${SEP}${entry.title}${SEP}share: ${share}`);
      } else lines.push(`${entry.id}${SEP}${entry.area}${SEP}${entry.title}`);
    }
  }
  out(`${lines.join('\n')}\n`);
  if (!opts.full) err('Run "lessons.mjs show <id>" to print a whole lesson.');
  return 0;
}

function cmdShow({ opts, args }) {
  if (args.length === 0) throw usageError('show needs at least one id, for example L-007 or G-001.');
  const wanted = args.map((arg) => ({ arg, id: parseId(arg) }));
  const generic = wanted.some((w) => w.id?.kind === 'G') ? loadGeneric(opts) : [];
  const log = openLog(opts);
  const parsed = log ? readEntries(log) : null;
  const project = parsed ? parsed.entries.filter((e) => e.kind === 'L') : [];
  const states = parsed ? entryStates(parsed) : new Map();
  if (!log && !wanted.some((w) => w.id?.kind === 'L')) err(`note: ${noLogMessage(opts)} Only generic lessons can be shown.`);

  const printed = [];
  let code = 0;
  for (const { arg, id } of wanted) {
    const entry = id && (id.kind === 'G' ? generic : project).find((e) => e.num === id.num);
    if (entry) {
      const records = id.kind === 'L' ? parsed.records.filter((r) => namesEntry(r, entry.num)) : [];
      printed.push([entry.raw, ...records.map((r) => r.raw)].join('\n'));
      const newer = id.kind === 'L' ? states.get(entry.num)?.supersededBy : null;
      if (newer) err(`${entry.id} is superseded by ${newer}.`);
    } else if (id?.kind === 'L' && !log) {
      err(noLogMessage(opts));
      code = 2;
    } else {
      err(`No lesson with the id "${arg}". Run "lessons.mjs pending" to list the lessons.`);
      code ||= 1;
    }
  }
  if (printed.length) out(`${printed.join('\n\n')}\n`);
  return code;
}

/** `node <script> <words>`, with `--log` when the run was given one. Paths with a space are quoted. */
function scriptCommand(words, opts) {
  const quote = (text) => (/\s/.test(text) ? `"${text}"` : text);
  const script = path.relative(process.cwd(), fileURLToPath(import.meta.url));
  return `node ${quote(script)} ${words}${opts.log ? ` --log ${quote(opts.log)}` : ''}`;
}

/** The command that prepares a lesson to share, as it can be typed from the folder where the script runs now. */
function shareCommand(id, opts) {
  return scriptCommand(`share ${id}`, opts);
}

/** The blocks `add` appends: the next L ids, after checking Supersedes against the log just read. */
function lessonBlocks(lessons) {
  return (parsed) => {
    const entries = parsed.entries.filter((e) => e.kind === 'L');
    const states = entryStates(parsed);
    const first = Math.max(0, ...entries.map((e) => e.num)) + 1;
    const created = new Set(lessons.map((_, i) => first + i));
    const claimed = new Set();
    const problems = [];
    lessons.forEach((lesson, index) => {
      for (const id of lesson.supersedes ?? []) {
        const num = parseId(id).num;
        if (created.has(num)) {
          problems.push(`entry ${index + 1}: supersedes ${id}, which this batch creates.`);
          continue;
        }
        if (!entries.some((e) => e.num === num)) {
          problems.push(`entry ${index + 1}: supersedes ${id}, which is missing from the log.`);
          continue;
        }
        const newer = states.get(num)?.supersededBy;
        if (newer) {
          problems.push(`entry ${index + 1}: ${id} is superseded by ${newer}.`);
          continue;
        }
        if (claimed.has(id)) {
          problems.push(`entry ${index + 1}: ${id} is superseded twice in this batch.`);
          continue;
        }
        claimed.add(id);
      }
    });
    if (problems.length) throw new CliError(`${problems.join('\n')}\nNothing was written.`);
    const ids = lessons.map((_, i) => canonicalId(first + i));
    return { ids, blocks: lessons.map((lesson, i) => formatBlock(ids[i], lesson)) };
  };
}

/** One review record. Refuses a target that is missing or already superseded, and takes the next R id. */
function recordBlocks({ target, kind, value, note, date }) {
  return (parsed) => {
    const id = canonicalId(target);
    if (!parsed.entries.some((e) => e.kind === 'L' && e.num === target)) throw new CliError(`No lesson with the id "${id}".`);
    const newer = entryStates(parsed).get(target)?.supersededBy;
    if (newer) throw new CliError(`${id} is superseded by ${newer}.`);
    const next = `R-${pad(Math.max(0, ...parsed.records.map((r) => r.num)) + 1)}`;
    const lines = [`### ${[next, date, id, kind, value].join(SEP)}`];
    if (note) lines.push(`- **Note:** ${note}`);
    return { ids: [next], blocks: [lines] };
  };
}

async function cmdAdd({ opts, args }) {
  if (args.length) throw usageError(`add takes no argument, got "${args[0]}". The entries come from --file or from stdin.`);
  const log = requireLog(opts);
  const buffer = opts.file ? readBuffer(opts.file) : await readStdin();
  const input = decodeInput(buffer, opts.file || 'The input');
  if (input.trim() === '') throw usageError('There is nothing to add. Pass --file <entries.json>, or pipe the JSON on stdin.');

  const parsed = parseJson(input, opts.file || 'The input');
  const list = Array.isArray(parsed) ? parsed : [parsed];
  const checked = list.map((raw, i) => normalizeLesson(raw, `entry ${i + 1}`, true));
  const problems = checked.flatMap((c) => c.errors);
  if (list.length === 0) problems.push('The list is empty: there is nothing to add.');
  if (problems.length) {
    throw new CliError(`${problems.join('\n')}\nNothing was written. Fix the entries and run add again.`);
  }
  const lessons = checked.map((c) => c.lesson);
  const makeBlocks = lessonBlocks(lessons);

  if (opts['dry-run']) {
    const plan = planAppend(log.text, makeBlocks);
    out(`${plan.blocks.map((b) => b.join('\n')).join('\n\n')}\n`);
    if (plan.removedExample) err('note: the example entry of the template would be removed.');
    err('Dry run: nothing was written.');
    return 0;
  }

  // The log is read again under the lock: another run may have added entries since it was first read.
  const plan = appendUnderLock(log.file, makeBlocks);
  out(`${plan.ids.join(' ')}\n`);
  if (plan.removedExample) err('note: removed the example entry of the template.');
  lessons.forEach((lesson, i) => {
    if (lesson.scope === 'generic' && PENDING.has(statusOf(lesson.skill))) {
      err(`hint: ${plan.ids[i]} is generic and no skill covers it fully. Ask the user whether to share it with the kit maintainers; `
        + `only if they agree, run: ${shareCommand(plan.ids[i], opts)}`);
    }
  });
  return 0;
}

function cmdMark({ opts, args }) {
  if (args.length !== 1) throw usageError('mark needs one L-id, for example L-007.');
  const id = parseId(args[0]);
  if (!id || id.kind !== 'L') throw usageError(`"${args[0]}" is not a project lesson id; mark takes an L-id such as L-007.`);
  const kinds = ['skill', 'scope', 'share'].filter((name) => opts[name] !== undefined);
  if (kinds.length !== 1) throw usageError('mark needs exactly one of --skill, --scope or --share.');
  const kind = kinds[0];
  let value;
  if (kind === 'skill') {
    value = flatten(opts.skill);
    if (!value) throw new CliError('skill must not be empty.');
    const problem = skillProblem(value);
    if (problem) throw new CliError(problem);
  } else if (kind === 'scope') {
    value = opts.scope.trim().toLowerCase();
    if (value !== 'generic' && value !== 'project') throw new CliError('--scope must be generic or project.', 2);
  } else {
    value = opts.share.trim().toLowerCase();
    if (!SHARE_VALUES.includes(value)) throw new CliError(`--share must be one of: ${SHARE_VALUES.join(', ')}.`, 2);
  }
  const date = opts.date === undefined ? today() : opts.date.trim();
  if (!isDate(date)) throw new CliError('--date must be a real day written YYYY-MM-DD.', 2);
  const note = opts.note === undefined ? '' : flatten(opts.note);

  const log = requireLog(opts);
  const makeBlocks = recordBlocks({ target: id.num, kind, value, note, date });
  if (opts['dry-run']) {
    const plan = planAppend(log.text, makeBlocks);
    out(`${plan.blocks.map((b) => b.join('\n')).join('\n\n')}\n`);
    if (plan.removedExample) err('note: the example entry of the template would be removed.');
    err('Dry run: nothing was written.');
    return 0;
  }

  const plan = appendUnderLock(log.file, makeBlocks);
  out(`${plan.ids.join(' ')}\n`);
  if (plan.removedExample) err('note: removed the example entry of the template.');
  if (kind === 'scope' && value === 'generic') {
    const state = entryStates(parseEntries(fs.readFileSync(log.file, 'utf8'))).get(id.num);
    if (state && isPendingState(state)) {
      err(`hint: ${canonicalId(id.num)} is now generic and no skill covers it fully. It is listed by pending --shareable, `
        + 'to be offered only if it was written in this conversation or the user asks.');
    }
  }
  return 0;
}

function cmdCheck({ opts, args }) {
  if (args.length) throw usageError(`check takes no argument, got "${args[0]}".`);
  const { text } = requireLog(opts);
  const parsed = parseEntries(text);
  const { entries: all, placeholders, openFence, records } = parsed;
  const entries = all.filter((e) => e.kind === 'L');

  const problems = [];
  let errors = 0;
  let warnings = 0;
  const report = (entry, severity, what) => {
    if (severity === 'error') errors += 1;
    else warnings += 1;
    problems.push(`${entry.id}: ${severity}: ${what}`);
  };

  if (openFence !== null) {
    errors += 1;
    problems.push(`line ${openFence}: error: a code fence opens here and is never closed, so every entry after it is hidden from this script. Close it with a line of three backticks.`);
  }

  const firstLine = new Map();
  entries.forEach((entry, i) => {
    const f = entry.fields;
    if (firstLine.has(entry.num)) report(entry, 'error', `duplicate id, already used at line ${firstLine.get(entry.num)}.`);
    else firstLine.set(entry.num, entry.start + 1);
    if (i > 0 && entry.num < entries[i - 1].num) report(entry, 'error', `ids must increase, but ${entry.id} follows ${entries[i - 1].id}.`);
    for (const name of ['symptom', 'cause', 'resolution', 'skill']) {
      if (!f[name]) report(entry, 'error', `${name[0].toUpperCase()}${name.slice(1)} is missing.`);
    }

    const area = entry.area.toLowerCase();
    if (!AREAS.includes(area)) {
      const meant = NEAR_MISSES[area];
      report(entry, 'warning', `area "${entry.area}" is not one of the 16 areas${meant ? `; use "${meant}"` : ''}.`);
    }
    if (f.skill && statusOf(f.skill) === 'unclassified') {
      report(entry, 'warning', 'Skill does not start with a known status, so it counts as pending.');
    }
    const bare = bareSectionPhrase(f.skill);
    if (bare) report(entry, 'warning', `Skill "${bare}" names no section; if no skill states the lesson, it is "not in any skill yet".`);
    if (!f.scope) report(entry, 'warning', 'Scope is missing (generic or project).');
    else if (!scopeOf(entry)) report(entry, 'warning', `Scope "${f.scope}" is not generic or project.`);
    for (const name of ['cost', 'evidence', 'slide']) {
      if (!f[name]) report(entry, 'warning', `${name[0].toUpperCase()}${name.slice(1)} is missing.`);
    }
    if (!isDate(entry.date)) report(entry, 'warning', `the date in the heading, "${entry.date}", is not a real day written YYYY-MM-DD.`);
    for (const token of entry.supersedes) {
      const problem = supersedeProblem(token, entry, entries);
      if (problem) report(entry, 'error', problem);
    }
  });

  const seenR = new Map();
  records.forEach((record, i) => {
    if (seenR.has(record.num)) report(record, 'error', `duplicate id, already used at line ${seenR.get(record.num)}.`);
    else seenR.set(record.num, record.start + 1);
    if (i > 0 && record.num < records[i - 1].num) report(record, 'error', `ids must increase, but ${record.id} follows ${records[i - 1].id}.`);
    const issue = recordIssue(record, parsed);
    if (issue) report(record, 'error', issue);
    if (record.entryFieldLines.length) {
      report(record, 'error', 'field lines of an entry were left under this record, so it was written inside an entry.');
    }
    // A missing date on a well-formed record, or any date that is not a real day, is a warning. It does not cancel the record.
    if ((!record.malformed || record.date) && !isDate(record.date)) {
      report(record, 'warning', `the date in the heading, "${record.date}", is not a real day written YYYY-MM-DD.`);
    }
  });

  out(`${[`${entries.length} entries, ${errors} errors, ${warnings} warnings`, ...problems].join('\n')}\n`);
  if (placeholders.length) err('note: the log still holds the example entry of the template. add removes it with the first real entry.');
  return errors > 0 || (opts.strict && warnings > 0) ? 1 : 0;
}

/** The file's one lesson, which must state "scope": "generic". Field errors are reported first. */
function lessonFromFile(opts) {
  const parsed = parseJson(decodeInput(readBuffer(opts.file), opts.file), opts.file);
  const list = Array.isArray(parsed) ? parsed : [parsed];
  if (list.length !== 1) throw new CliError(`${opts.file} must hold exactly one lesson.`);
  const { errors, lesson } = normalizeLesson(list[0], 'lesson', false);
  if (errors.length) throw new CliError(`${errors.join('\n')}\nNothing was prepared. Fix ${opts.file} and run share again.`);
  if (lesson.scope !== 'generic') {
    const stated = lesson.scope === 'project'
      ? 'This lesson has the scope "project": only a text stated generic is shared.'
      : 'The file does not state "scope": "generic".';
    throw new CliError(`${stated} The file must state "scope": "generic". ${SCOPE_SHORT}`);
  }
  return lesson;
}

function projectShareRefusal(id) {
  return `${id} has the scope "project": only a text stated generic is shared. ${SCOPE_SHORT} `
    + 'To share a generalised version, pass it with --file and state "scope": "generic".';
}

function unstatedShareRefusal(id) {
  return `${id} has no stated scope. ${SCOPE_SHORT} `
    + `State it with mark ${id} --scope after applying the criterion, or pass a generalised version with --file and state "scope": "generic".`;
}

/**
 * The lesson to prepare, after every check that can refuse. `entry` is null when no id was given,
 * so nothing is recorded. `rawArea` is an area that is not one of the 16, kept for the guard to see.
 */
function sharedLesson(opts, args) {
  if (opts.file && args.length === 0) return { lesson: lessonFromFile(opts), entry: null, log: null, rawArea: null };
  if (args.length !== 1) throw usageError('share needs one L-id, or --file <lesson.json>.');
  const id = parseId(args[0]);
  if (!id || id.kind !== 'L') throw usageError(`"${args[0]}" is not a project lesson id; share takes an L-id such as L-007.`);
  const log = requireLog(opts);
  const parsed = parseEntries(log.text);
  if (parsed.openFence !== null) {
    throw new CliError(`The log has a code fence that opens at line ${parsed.openFence} and is never closed, so the entries after it are `
      + 'not read by this script, and a new entry would be hidden as well. Close the fence with a line of three backticks, '
      + 'and run the command again. Nothing was written.');
  }
  const entry = parsed.entries.find((e) => e.kind === 'L' && e.num === id.num);
  if (!entry) throw new CliError(`No lesson with the id "${args[0]}" in ${log.file}.`);
  const state = entryStates(parsed).get(entry.num);
  const canon = canonicalId(entry.num);
  if (state?.supersededBy) throw new CliError(`${canon} is superseded by ${state.supersededBy}.`);
  if (opts.file) return { lesson: lessonFromFile(opts), entry, log, rawArea: null };

  if (state?.scope === 'project') throw new CliError(projectShareRefusal(canon));
  if (state?.scope !== 'generic') throw new CliError(unstatedShareRefusal(canon));
  const area = canonicalArea(entry.area);
  const known = AREAS.includes(area);
  const lesson = {
    area: known ? area : entry.area,
    title: entry.title,
    symptom: entry.fields.symptom ?? '',
    cause: entry.fields.cause ?? '',
    resolution: entry.fields.resolution ?? '',
  };
  const missing = SHARED_FIELDS.filter((name) => !lesson[name]);
  if (missing.length) {
    throw new CliError(`${canon} has no ${missing.join(', ')}. Complete the entry with add, or write the lesson in a file and pass it with --file.`);
  }
  return { lesson, entry, log, rawArea: known ? null : entry.area };
}

/**
 * A failure of the locked append that still leaves the prepared text printed, or null for any other error.
 * `offer` is false when the entry was superseded under the lock, because mark would refuse that id too.
 */
function shareRecordProblem(error) {
  // A filesystem error carries a string code and a syscall. A CliError's code is a number; a TypeError has neither.
  if (typeof error?.code === 'string' && typeof error.syscall === 'string' && error.syscall) {
    const where = error.path ? ` ${error.path}` : '';
    const detail = error.message ? ` (${error.message})` : '';
    return { reason: `Cannot ${error.syscall}${where}: ${error.code}${detail}.`, offer: true };
  }
  if (!(error instanceof CliError)) return null;
  const message = error.message.replace(/\s+/g, ' ').trim();
  if (/holds the lock/i.test(message) || /Could not write/.test(message) || /The log is not valid UTF-8/.test(message)) {
    return { reason: message, offer: true };
  }
  if (/is superseded by/.test(message)) return { reason: message, offer: false };
  return null;
}

/** What a text holds that must not be shared, in the order of the text. A match inside another one is not reported twice. */
function guardHits(text) {
  const found = [];
  for (const [what, pattern] of GUARDS) {
    for (const m of text.matchAll(pattern)) found.push({ what, start: m.index, end: m.index + m[0].length, text: m[0] });
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept = [];
  for (const hit of found) {
    if (!kept.some((k) => k.start <= hit.start && hit.end <= k.end)) kept.push(hit);
  }
  return kept;
}

function cmdShare({ opts, args }) {
  const repo = opts.repo || process.env.O11_FLOW_KIT_REPO || DEFAULT_REPO;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw usageError(`The repository "${repo}" must be written owner/name.`);
  const prepared = sharedLesson(opts, args);
  const { lesson } = prepared;

  const hits = SHARED_FIELDS.flatMap((field) => guardHits(lesson[field]).map(({ what, text }) => (
    `  ${field}: ${what} ("${text.length > 40 ? `${text.slice(0, 40)}...` : text}")`
  )));
  if (hits.length) {
    throw new CliError('This lesson holds details of the project and was not prepared:\n'
      + `${hits.join('\n')}\n`
      + 'Write a generalised version without them, save it as JSON with area, title, symptom, cause and resolution, '
      + 'and run: lessons.mjs share --file <lesson.json>');
  }
  if (prepared.rawArea) throw new CliError(`area "${prepared.rawArea}" is not one of the 16 areas (${AREAS.join(', ')}).`);

  const title = `Lesson: ${lesson.area}${SEP}${lesson.title}`;
  const body = [
    '## Area', '', lesson.area,
    '', '## Symptom', '', lesson.symptom,
    '', '## Cause', '', lesson.cause,
    '', '## Resolution', '', lesson.resolution,
    '', CLOSING_LINE,
  ].join('\n');
  const base = `https://github.com/${repo}/issues/new?title=${encodeURIComponent(title)}`;
  // No labels parameter: GitHub answers 404 to a visitor who may not label issues. The title prefix tells the maintainers what it is.
  let url = `${base}&body=${encodeURIComponent(body)}`;
  if (url.length > MAX_LINK_LENGTH) {
    url = base;
    err('The link is too long to carry the text. Open it, then paste the text printed above into the body of the issue.');
  }

  out(opts.json ? `${JSON.stringify({ repo, title, body, url }, null, 2)}\n` : `${title}\n\n${body}\n\n${url}\n`);
  if (!prepared.entry) return 0;

  const id = canonicalId(prepared.entry.num);
  try {
    appendUnderLock(prepared.log.file, (parsed) => {
      if (entryStates(parsed).get(prepared.entry.num)?.share === 'prepared') return { blocks: [] };
      return recordBlocks({
        target: prepared.entry.num, kind: 'share', value: 'prepared', note: '', date: today(),
      })(parsed);
    });
  } catch (e) {
    const problem = shareRecordProblem(e);
    if (!problem) throw e;
    const recovery = problem.offer ? `; record it with: ${scriptCommand(`mark ${id} --share prepared`, opts)}` : '';
    err(`note: could not record that ${id} was prepared (${problem.reason})${recovery}`);
    if (!problem.offer) return 0;
  }
  err(`hint: when the user answers, record submitted, declined or later with: ${scriptCommand(`mark ${id} --share submitted`, opts)}`);
  return 0;
}

// ---------------------------------------------------------------- main

async function main(argv) {
  const [name, ...rest] = argv;
  if (name === undefined) throw usageError('No command given.');
  if (['--help', '-h'].includes(name)) return COMMANDS.help.run();
  if (!Object.hasOwn(COMMANDS, name)) throw usageError(`Unknown command "${name}".`);
  const command = COMMANDS[name];
  const { opts, args } = parseArgs(rest, { ...command.options, ...COMMON_OPTIONS });
  return opts.help ? COMMANDS.help.run() : command.run({ opts, args });
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (e) {
  if (e instanceof CliError) {
    err(e.message);
    if (e.showUsage) err(`\n${usage()}`);
    process.exitCode = e.code;
  } else if (typeof e?.code === 'string' && /^E[A-Z]+$/.test(e.code) && e.syscall) {
    // A file the script could not read, create or write: say which one, without a stack trace.
    err(`Cannot ${e.syscall}${e.path ? ` ${e.path}` : ''}: ${e.code}${e.message ? ` (${e.message})` : ''}.`);
    process.exitCode = 1;
  } else {
    throw e;
  }
}
