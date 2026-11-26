#!/usr/bin/env node
// One source, two GitHub origins: each published copy of the kit must name its own origin. This script
// rewrites every reference to the kit repository ("<owner>" followed by "/o11-flow-kit") of a tree to one
// owner, or checks that a tree names one owner only. How the two copies are published: tools/README.md.
//
//   node tools/origin.mjs [--root <dir>]           print the owner the tree names; exit 1 if it names more than one
//   node tools/origin.mjs <owner> [--root <dir>]   rewrite every reference to that owner
//
// The default root is the folder above tools/. Exit codes: 0 ok, 1 the tree names no owner or several,
// 2 usage error. Node.js 18 or later, no dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SKIP_DIRS = new Set(['.git', 'node_modules']);
const TEXT_FILE = /\.(md|mjs|cjs|js|json|ya?ml|txt)$|^(LICENSE|pre-push)$/;
// A GitHub owner: letters and digits, with single hyphens between them, at most 39 characters.
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
// A whole owner right before "/o11-flow-kit": a path such as "o11-flow-kit/skills", or a name glued to an
// underscore, does not count.
const REFERENCE = /(?<![A-Za-z0-9_-])([A-Za-z0-9][A-Za-z0-9-]{0,38})\/o11-flow-kit(?![A-Za-z0-9_-])/g;

class UsageError extends Error {}

function textFiles(root) {
  const files = [];
  const visit = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_DIRS.has(d.name)) continue;
      const p = path.join(dir, d.name);
      if (d.isDirectory()) visit(p);
      else if (d.isFile() && TEXT_FILE.test(d.name)) files.push(p);
    }
  };
  visit(root);
  return files.sort();
}

/** Every reference to the kit repository in a tree, as { file, owner }, in file order. */
export function references(root) {
  const out = [];
  for (const file of textFiles(root)) {
    for (const m of fs.readFileSync(file, 'utf8').matchAll(REFERENCE)) {
      out.push({ file: path.relative(root, file), owner: m[1] });
    }
  }
  return out;
}

/** Rewrites every reference to `owner`. Returns the files it changed; nothing else in them changes. */
export function rewrite(root, owner) {
  if (typeof owner !== 'string' || !OWNER.test(owner)) {
    throw new UsageError(`"${owner}" is not a GitHub owner: letters, digits and single hyphens, at most 39.`);
  }
  const changed = [];
  for (const file of textFiles(root)) {
    const text = fs.readFileSync(file, 'utf8');
    const next = text.replace(REFERENCE, (all, current) => (current === owner ? all : `${owner}/o11-flow-kit`));
    if (next !== text) {
      fs.writeFileSync(file, next);
      changed.push(path.relative(root, file));
    }
  }
  return changed;
}

/** The owners a tree names, case-insensitively, each with the files that name it. */
function ownersOf(root) {
  const byOwner = new Map();
  for (const { file, owner } of references(root)) {
    const key = owner.toLowerCase();
    const entry = byOwner.get(key) ?? { owner, files: new Set() };
    entry.files.add(file);
    byOwner.set(key, entry);
  }
  return [...byOwner.values()];
}

function parse(argv) {
  const opts = { root: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), owner: undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--root') {
      if (i + 1 >= argv.length) throw new UsageError('--root needs a folder.');
      opts.root = path.resolve(argv[++i]);
    } else if (arg.startsWith('-') && arg !== '') throw new UsageError(`Unknown option ${arg}.`);
    else if (opts.owner !== undefined) throw new UsageError('Give one owner at most.');
    else opts.owner = arg;
  }
  return opts;
}

function check(root) {
  const owners = ownersOf(root);
  if (owners.length === 1) {
    console.log(owners[0].owner);
    return 0;
  }
  if (owners.length === 0) console.error(`No reference to the kit repository under ${root}.`);
  else {
    console.error('The tree names more than one origin:');
    for (const { owner, files } of owners) console.error(`  ${owner}: ${[...files].join(', ')}`);
  }
  return 1;
}

function main(argv) {
  let opts;
  try {
    opts = parse(argv);
    if (opts.help) {
      console.log('Usage: node tools/origin.mjs [<owner>] [--root <dir>]  (see the top of this file)');
      return 0;
    }
    if (!fs.existsSync(opts.root)) throw new UsageError(`No folder ${opts.root}.`);
    if (opts.owner === undefined) return check(opts.root);
    const changed = rewrite(opts.root, opts.owner);
    for (const f of changed) console.log(`rewrote ${f}`);
    if (changed.length === 0) console.log(`Every reference already names ${opts.owner}.`);
    return check(opts.root) === 0 ? 0 : 1;
  } catch (e) {
    if (e instanceof UsageError) {
      console.error(e.message);
      return 2;
    }
    throw e;
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main(process.argv.slice(2));
}
