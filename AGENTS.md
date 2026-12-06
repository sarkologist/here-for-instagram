# Workflow

## Checkout

Firefox loads the extension straight from the main checkout (`~/Dropbox/projects/sinstagram`), so whatever is checked out there is what the user tests.

- Do feature work in a worktree under `~/worktrees/sinstagram/`, on a branch cut from `origin/master`.
- Keep the main checkout on `master`, pulled (`git pull --ff-only`) after every merge.
- To test a branch in Firefox, check it out in the main checkout on purpose (`git switch --detach <branch>` there, since the branch itself is checked out in its worktree), tell the user which branch is checked out, and run it again after new commits land on the branch, as a detached checkout doesn't follow them. Once the test is done, put it back with `git switch master`.
- If the main checkout is off `master` and you didn't put it there (detached for someone's test, or with edits you didn't make), leave it and tell the user.

A Stop hook in the user's own settings (`~/.claude/hooks/sinstagram-stale-checkout.sh`, since `.claude/` is git-excluded here) stops each Claude session in this repository once per stale state, when the main checkout is on an already-merged branch or behind `origin/master` as last fetched, and stays quiet while it has uncommitted changes. It doesn't cover other agents or a deliberate test of an unmerged branch, so the rules above stand in full.

## Shipping

- Committing, pushing, opening a PR and merging it are pre-authorized: atomic commits, a PR, an independent review with its fixes done, then merge once CI is green. A release (version bump in `manifest.json`, packaging for AMO, AMO upload, tag) needs the user's go-ahead.
- That permission covers turning on auto-merge (`gh pr merge --auto --merge`): `master`'s ruleset requires the `check` and `test` jobs, which are all the jobs CI runs on a PR, so auto-merge can't merge past a red run. If CI gains a job the ruleset doesn't require, stop using auto-merge until it does.
  - Turn it on only after the independent review and its fixes are done.
  - To push more after turning it on, turn it off first (`gh pr merge --disable-auto`), have the new commits reviewed, then turn it back on.
  - Once it has merged, clean up: pull `master` in the main checkout, remove the worktree, delete the branch locally and on GitHub (the repository doesn't delete merged branches).

# Design rules

- No flash of empty. When a picture is replaced by another (scrubbing, flipping, moving between posts or stories), the one showing stays until the next has loaded (or failed); never show an empty tile, background or placeholder in between. Load the next one off-screen or wait on `img.decode()` before swapping, and drop the swap if the pointer has moved on by then; or swap at once with the one showing kept behind the next until it is in, so a progressive JPEG (Instagram's photos are) comes in blurry, then sharp, over it (`putBehind` in `feed.js`, `stageTrack`, `fillPeek`; the story stage only once a photo is slow, `EARLY_MS`, as a full-size one drawn as it arrives holds up frames). Placeholders are only for a spot that has never shown a picture. Examples: grid carousel scrub (`feed.js`, the tile `pointermove`), story side cards (`fillPeek` in `stories.js`), the post player moving between posts (`stageTrack` in `player.js`), the story stage (the story before stays until the next's first frame). The same goes for whole pages: going to a view we draw, Instagram's page for it (or the one before) stays hidden until ours is in (`syncWait` in `feed.js`, for profiles, whose grid can only go in once Instagram's has rendered). Each has a test that holds a picture back and checks the old one stays.
