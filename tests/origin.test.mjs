// The kit is published to two GitHub origins from one source, and each copy must name its own origin:
// the install commands, the clone URL and the issues link of the README, the install command of the
// setup skill, and the repository the lessons script shares to. tools/origin.mjs makes the copy for an
// origin; these tests make sure a copy names one origin only, and that the script reaches every place.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { references, rewrite } from '../tools/origin.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const TOOL = path.join(ROOT, 'tools', 'origin.mjs');
const HOOK = path.join(ROOT, 'tools', 'hooks', 'pre-push');
const SKIP = new Set(['.git', 'node_modules']);

const dirs = [];
after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 });
});

/** A copy of the working tree, without .git, to rewrite freely. */
function copyOfTheKit() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-'));
  dirs.push(dir);
  fs.cpSync(ROOT, dir, { recursive: true, filter: (src) => !SKIP.has(path.basename(src)) });
  return dir;
}

/** Every text file of a tree, as path -> content, LF line endings. */
function snapshot(root) {
  const out = new Map();
  const walk = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(d.name)) continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else out.set(path.relative(root, p), fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
    }
  };
  walk(root);
  return out;
}

const run = (args, cwd = ROOT) => spawnSync(process.execPath, [TOOL, ...args], { cwd, encoding: 'utf8' });

// Built, never written out: a literal repository slug in this file would count as a reference of this copy.
const slug = (owner) => `${owner}/o11-flow-kit`;

/**
 * What a copy says about its origin, read without tools/origin.mjs, so that a gap in the script cannot hide
 * behind the same gap in the check: every repository slug in any file, the repository the lessons script
 * shares to, and the owners the install commands name.
 */
function origin(root) {
  const everywhere = new Set();
  const walk = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(d.name)) continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else for (const m of fs.readFileSync(p, 'latin1').matchAll(/([A-Za-z0-9-]+)\/o11-flow-kit/g)) everywhere.add(m[1].toLowerCase());
    }
  };
  walk(root);
  const script = fs.readFileSync(path.join(root, 'skills', 'outsystems-mcp-pitfalls', 'scripts', 'lessons.mjs'), 'utf8');
  const shares = /const DEFAULT_REPO = '([^']+)'/.exec(script)?.[1];
  const installs = {};
  for (const file of ['README.md', path.join('skills', 'o11-flow-setup', 'SKILL.md')]) {
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    installs[file] = [...new Set([...text.matchAll(/npx skills add ([A-Za-z0-9-]+)\/o11-flow-kit/g)].map((m) => m[1].toLowerCase()))];
  }
  return { everywhere: [...everywhere], shares, installs };
}

/** Asserts that a copy names `owner`, and only `owner`, in every place a reader or a script needs it. */
function namesOnly(root, owner) {
  const o = origin(root);
  const want = owner.toLowerCase();
  assert.deepEqual(o.everywhere, [want], `slugs found: ${o.everywhere.join(', ')}`);
  assert.equal(o.shares?.toLowerCase(), slug(want), 'the lessons script shares to this origin');
  for (const [file, owners] of Object.entries(o.installs)) {
    assert.deepEqual(owners, [want], `${file} installs from ${want} only (found: ${owners.join(', ') || 'none'})`);
  }
}

const owners = (root) => [...new Set(references(root).map((r) => r.owner.toLowerCase()))];

describe('this copy names one origin', () => {
  test('every place names the same owner: the slugs, the share target and the install commands', () => {
    const [first] = origin(ROOT).everywhere;
    assert.ok(first, 'the copy names an origin');
    namesOnly(ROOT, first);
  });

  test('the command without arguments prints that owner', () => {
    const r = run([]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim().toLowerCase(), origin(ROOT).everywhere[0]);
  });
});

describe('tools/origin.mjs makes the copy for another origin', () => {
  test('it reaches every reference, and a second run changes nothing', () => {
    const dir = copyOfTheKit();
    const before = references(dir).length;
    const changed = rewrite(dir, 'someone-else');
    assert.ok(changed.length > 0);
    assert.deepEqual(owners(dir), ['someone-else']);
    assert.equal(references(dir).length, before, 'no reference is lost or added');
    assert.deepEqual(rewrite(dir, 'someone-else'), []);
  });

  test('it changes nothing but the owner: rewriting back gives the same files', () => {
    const dir = copyOfTheKit();
    const original = snapshot(dir);
    const { owner } = references(dir)[0];
    rewrite(dir, 'someone-else');
    rewrite(dir, owner);
    assert.deepEqual(snapshot(dir), original);
  });

  test('the copy for another origin still passes the origin checks', () => {
    const dir = copyOfTheKit();
    assert.equal(run(['someone-else', '--root', dir]).status, 0);
    const r = run(['--root', dir]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'someone-else');
    namesOnly(dir, 'someone-else');
  });

  test('a tree that names two origins fails the check', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-mixed-'));
    dirs.push(dir);
    fs.writeFileSync(path.join(dir, 'README.md'), `npx skills add ${slug('one')}\nnpx skills add ${slug('two')}\n`);
    const r = run(['--root', dir]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /one/);
    assert.match(r.stderr, /two/);
  });

  test('it refuses an owner that GitHub would not accept', () => {
    const dir = copyOfTheKit();
    for (const bad of ['two/parts', '-leading', 'with space', '']) {
      assert.equal(run([bad, '--root', dir]).status, 2, `"${bad}" must be refused`);
    }
    assert.deepEqual(snapshot(dir), snapshot(copyOfTheKit()), 'nothing was written');
  });

  test('it leaves alone the paths that only end in o11-flow-kit, and the author links', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-paths-'));
    dirs.push(dir);
    const text = [
      'cp -R o11-flow-kit/skills/outsystems-mcp-pitfalls <project>/.claude/skills/',
      'Created by [Alexandre Costa](https://github.com/alexandreafc).',
      `git clone https://github.com/${slug('one')}.git`,
      '',
    ].join('\n');
    fs.writeFileSync(path.join(dir, 'README.md'), text);
    rewrite(dir, 'two');
    assert.equal(
      fs.readFileSync(path.join(dir, 'README.md'), 'utf8'),
      text.replace(`github.com/${slug('one')}.git`, `github.com/${slug('two')}.git`),
    );
  });
});

// The hook runs under sh, which a Windows runner may not have on the PATH.
describe('tools/hooks/pre-push', { skip: process.platform === 'win32' }, () => {
  /** A repository whose README installs from `owner`, and the hook run as a push of HEAD to `url`. */
  function push(owner, url) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-hook-'));
    dirs.push(dir);
    const git = (...args) => spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    git('init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(dir, 'README.md'), `npx skills add ${slug(owner)}\n`);
    git('add', 'README.md');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'readme');
    const sha = git('rev-parse', 'HEAD').stdout.trim();
    const zero = '0'.repeat(40);
    return spawnSync('sh', [HOOK, 'origin', url], {
      cwd: dir,
      encoding: 'utf8',
      input: `refs/heads/main ${sha} refs/heads/main ${zero}\n`,
    });
  }

  test('it lets a copy go to its own origin', () => {
    assert.equal(push('OneOwner', `https://github.com/${slug('oneowner')}.git`).status, 0);
    assert.equal(push('one', `git@github.com:${slug('one')}.git`).status, 0);
  });

  test('it stops a copy that installs from another origin', () => {
    const r = push('one', `https://github.com/${slug('two')}.git`);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /one\/o11-flow-kit/);
  });
});
