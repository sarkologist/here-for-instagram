# Workflow

## Checkout

Firefox loads the extension from the project's test slot, `~/test-slots/sinstagram`, a copy of one commit that nothing done in a checkout reaches (`~/.claude/hooks/test-slot.sh`, from agent-config).

- Do feature work in a worktree under `~/worktrees/sinstagram/`, on a branch cut from `origin/master`.
- Keep the main checkout (`~/Dropbox/projects/sinstagram`) on `master`, pulled (`git pull --ff-only`) after every merge. If it is off `master` or has edits, and you didn't do that, leave it and tell the user.
- To have the user test a branch, run `bash ~/.claude/hooks/test-slot.sh put` in its worktree, and again when they are to test new commits. Tell them to click Reload in `about:debugging#/runtime/this-firefox`, then reload their Instagram tab, and which label they should see in the page's bottom left corner. It refuses while the user is testing another session's branch: ask them.
- Once they are done, run `bash ~/.claude/hooks/test-slot.sh release`; if they approved the change, only after it has merged.

A Stop hook (`test-slot.sh hook`, in the user's own settings) puts `master` in the slot as it moves on, unless a test is there, and tells the session whose test is there when its branch has moved on or merged. `master` shows no label. It runs only in Claude sessions and sees `master` as last fetched; other agents follow the rules above unprompted.

## Shipping

- Committing, pushing, opening a PR and merging it are pre-authorized: atomic commits, a PR, an independent review with its fixes done, then merge once CI is green. A release (version bump in `manifest.json`, packaging for AMO, AMO upload, tag) needs the user's go-ahead.
- That permission covers turning on auto-merge (`gh pr merge --auto --merge`): `master`'s ruleset requires the `check` and `test` jobs, which are all the jobs CI runs on a PR, so auto-merge can't merge past a red run. If CI gains a job the ruleset doesn't require, stop using auto-merge until it does.
  - Turn it on only after the independent review and its fixes are done.
  - To push more after turning it on, turn it off first (`gh pr merge --disable-auto`), have the new commits reviewed, then turn it back on.
  - Once it has merged, clean up: if its test is in the slot and the user is done, release it (before removing the worktree, which is how a session without an id is recognized); pull `master` in the main checkout, remove the worktree, delete the branch locally and on GitHub (the repository doesn't delete merged branches).

# Design rules

- No flash of empty. When a picture is replaced by another (scrubbing, flipping, moving between posts or stories), the one showing stays until the next has loaded (or failed); never show an empty tile, background or placeholder in between. Load the next one off-screen or wait on `img.decode()` before swapping, and drop the swap if the pointer has moved on by then; or swap at once with the one showing kept behind the next until it is in, so a progressive JPEG (Instagram's photos are) comes in blurry, then sharp, over it (`putBehind` in `feed.js`, `stageTrack`, `cardPicture`; the story stage only once a photo is slow, `EARLY_MS`, as a full-size one drawn as it arrives holds up frames). Placeholders are only for a spot that has never shown a picture. Examples: grid carousel scrub (`feed.js`, the tile `pointermove`), story side cards (`cardPicture` in `deck.js`), the post player moving between posts (`stageTrack` in `player.js`), one person at a time moving to another person (`keep` in `people.js`), the story stage (the story before stays until the next's first frame). The same goes for whole pages: going to a view we draw, Instagram's page for it (or the one before) stays hidden until ours is in (`syncWait` in `feed.js`, for profiles, whose grid can only go in once Instagram's has rendered). Each has a test that holds a picture back and checks the old one stays.

## Vocabulary

- **carousel dots**: the dots, on a dark pill, along the bottom of a post with several photos or videos (`.sf-dots`, in the player `.sr-dots`). Not: the pill, the pills
- **build label**: the tag in the bottom left corner of the Instagram page that names the branch under test, or, in red, says the extension is only partly loaded. Not: pill, test tag
- **slot line**: the line above the message box in the Claude app that says which session holds the test slot. Not: pill, slot indicator
