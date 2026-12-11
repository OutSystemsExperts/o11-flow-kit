# Maintainer tools

Not installed: `npx skills add` copies the folders of `skills/` only.

## One source, two origins

The kit is published to two public GitHub repositories, and each copy must name its own origin wherever a reader or a
script needs the address:

- the README: the install commands, the `git clone` URL and the issues link;
- the setup skill: the install command of prerequisite 5;
- the lessons script: `DEFAULT_REPO`, where `share` opens the new issue;
- and the tests that check those.

| Owner | Git remote | Local branch | Pushed to |
|---|---|---|---|
| `OutSystemsExperts` | `ps` | `main` | `main` |
| `alexandreafc` | `origin` | `publish/alexandreafc` | `main` |

Work on `main`, the OutSystemsExperts copy. The alexandreafc copy is `main` plus one commit made by `origin.mjs`. Never
push one commit to both origins.

## Publishing

1. The OutSystemsExperts copy:

   ```
   git push ps main
   ```

2. The alexandreafc copy:

   ```
   git switch publish/alexandreafc
   git merge -X theirs --no-edit main
   node tools/origin.mjs alexandreafc
   git commit -am "Origin: alexandreafc"
   git push origin
   git switch main
   ```

   `-X theirs` settles a conflict on a line with an address in favour of `main`, and `origin.mjs` then writes the
   address back. Skip the commit when the script changed nothing. Run the tests on the branch before the push.

## Once per clone

```
git config core.hooksPath tools/hooks
git config remote.origin.push refs/heads/publish/alexandreafc:refs/heads/main
```

- **The first line** turns on `hooks/pre-push`. It stops a push whose README installs from another owner than the
  remote's.
- **The second line** makes `git push origin` push the alexandreafc copy.
- **The `ps` remote** keeps only its own push URL. If it also pushed to the alexandreafc repository, every push would
  give both origins the same copy.

## The checks

- `node tools/origin.mjs` prints the owner the copy names. It fails if the copy names more than one.
- `tests/origin.test.mjs` checks the same thing in CI, on each copy. It also checks that the script reaches every
  reference.
