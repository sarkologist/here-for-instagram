# AMO store listing

Paste-ready text for the addons.mozilla.org Developer Hub. Keep the name and summary in sync with `manifest.json`.

## Name

**Here for Instagram**

This matches `manifest.name`. AMO allows up to 50 characters, and the trademark sits in the "for Instagram" position its policies expect.

## Summary

At most 250 characters; this is 224.

> Instagram on your terms. Home splits into Following, Favourites and Algo, with each post in exactly one. Posts you've seen are hidden, Home, Explore, Reels and profiles become a grid with a player, and stories play in order.

## Description

**You came for the people you follow. Here's just that.**

Instagram's Home mixes the accounts you follow with suggestions, ads and reshuffled old posts, so you never know if you've seen everything. Here for Instagram splits it into three views that never overlap, each in a predictable order.

**Three views, no overlap**
- **Following:** the accounts you follow, newest first, with their stories on top.
- **Favourites:** only the accounts you starred, newest first, with their stories on top.
- **Algo:** Instagram's suggestions, kept apart, for when you want them.
- **Explore** sits beside Algo: older, popular posts where Algo has recent ones from smaller accounts, and it keeps going where Algo runs out.
- **One person at a time**, if you like (in the settings): Following and Favourites show one account's posts at a time, beside a column of the accounts, with how many of their loaded posts you haven't seen.
- Opening Instagram returns to the view you were last on. Ads are hidden everywhere.
- Don't want a tab? Untick it in the settings (the gear in the tab bar).

**Caught up means caught up**
- "Hide seen" (on by default) removes posts you saw on an earlier visit, in all three views, Explore, search results and other people's profiles.
- A tick marks each post as it counts as seen; click it to undo.
- When nothing new is left, it says "You're caught up" instead of scrolling on forever.

**A list or a grid, everywhere**
- Home, Explore, Reels, search results and profiles (Posts, Reels, Reposts and Tagged) show as a list of photos and videos, or a grid of 1 to 8 columns. On Home and Explore the list shows one whole post at a time, as big as fits the window. Hover a tile to see its caption and preview its video.
- Click a post to open the player, which goes through the view in order, with the caption, likes and comments beside it. Videos get a seekbar and playback speed, and photo posts play their song.
- Each post you open gets its own address, so Back and Forward work and links can be shared. Links to a post, story or highlight open in the extension's player or viewer.
- Carousels swipe and scroll natively; in the grid, moving the pointer across one flips through it.

**Stories where you want them**
- Following and Favourites get a stories row (with one person at a time, in its column), which Instagram doesn't show on those views. Following's row has the accounts Instagram picks for it (up to 120), so it can miss some. The Favourites row asks for your favourites' stories directly; one who hasn't posted in a while may be missing until a post or profile card of theirs comes by.
- Start on an unwatched account and the viewer stops after the last unwatched story, instead of rolling on into ones you've already seen.
- Nothing moves on by itself: a photo stays until you click on, and a video loops.
- The accounts before and after the current one fan out on either side. Swipe or scroll to turn through them; hover one to flip through its stories.
- Or give every story its own card (in the settings, or press C), and scroll story by story across accounts, with a rail above showing where you are.
- On your own story, a pill counts viewers, likes and replies; click it to see who.
- Replying, reacting, liking and sending all still work.

**Small things**
- The gear at the end of the tab bar holds the settings: list or grid and columns, which tabs show, one person at a time, a card per story, and Feedback.
- Rest the pointer on a name for its profile card: counts, nine of its posts, Follow (five seconds to Undo a public unfollow, confirmation otherwise) and a star that adds or removes Favourites.
- Save posts from the list or the player (or press S), straight into one of your collections or a new one; saved posts show a bookmark in the grid.
- Send a post or story to people in your DMs, with a message if you like.
- See who is tagged in a photo, each name at its spot and listed in the photo's corner.
- Saved gets its own place in the main menu, and Search is just a search box.
- Gentle on Instagram: feed pages load at a scrolling pace, and if Instagram pushes back, the extension stops asking for a while instead of retrying.

**Private**
Everything is stored in your browser. The extension talks only to Instagram, as Instagram's own website does, and sends nothing to its developer or anyone else. If you want to report a problem or suggest something, Feedback, in the settings, opens a form on tally.so in a new tab; it gets only what you enter there.

Here for Instagram works with Instagram's English interface. It is not affiliated with or endorsed by Instagram or Meta.

## Permissions

- **Storage:** Instagram's local storage holds your view settings and seen posts (for 60 days). The page can read these and they survive removing the extension. The extension's own storage remembers whose stories you've watched (until they expire), which accounts are your favourites, and the posts each view and the last few profiles had last time (used for up to two days, so reopening one shows them at once), in your browser only.

It collects no data (`data_collection_permissions.required = ["none"]`), so no privacy policy is needed. Confirm this in the "Data collection" step of the submission form.

## Listing metadata

- **Category:** Social & Communication.
- **Tags:** social media, content blocker. AMO only offers a fixed list, which has no Instagram tag.
- **Homepage:** https://github.com/sarkologist/here-for-instagram. **Support website:** its Issues page.
- **Firefox for Android:** leave it unticked. The extension has only been used on desktop.
- **License:** Mozilla Public License 2.0, matching `LICENSE`.

## Screenshots

`node screenshots/render.mjs` renders these into `docs/screenshots/` at 1280×800 (see `screenshots/README.md`). The posts and reels are NASA's public ones, which are generally public domain, picked to leave out identifiable people. The commenters and comments are made up, and no personal account appears.

Captions, in order:

1. `1-following.png`: Following shows the accounts you follow, newest first, with their stories on top. Here as a grid; a list is a setting away.
2. `2-stories.png`: Stories play in order, with the accounts before and after fanned out on either side. Hover one to peek at its stories.
3. `3-reels-grid.png`: Reels as a grid. Pick from 1 to 8 columns, and hover to preview.
4. `4-reels-player.png`: Play any view in order, with likes and comments beside the post.
5. `5-list.png`: On Home and Explore, the list shows one whole post at a time, as big as fits the window, with its buttons beside it.

## Before you upload

- Build from a clean commit with `node scripts/package.mjs`, which writes `web-ext-artifacts/here-for-instagram-<version>.zip`.
- AMO never accepts a version number twice, so bump `version` in `manifest.json` for every later upload.
- Paste [reviewer-notes.md](reviewer-notes.md) into "Notes to reviewer". The code isn't minified, so no source zip is needed.

## Release notes

### 2.5.0

- Saved posts and collections open in Here’s list or grid. Undo restores posts removed from Saved or from a collection.
- Like and save directly from a grid tile. Hover over Save to search collections, use the arrow keys to choose one, and press Enter to save. Collections containing the post appear first, and recent saves update the order for the next time the picker opens.
- Explore loads posts again using Instagram’s current web endpoint.
- Search focuses the search box when opened. The post player keeps loaded comments when moving between posts and returns to the right page when closed from a chat link.
- Grid carousels decode photos on hover to reduce memory use during long browsing sessions.

### 2.4.0

- One person at a time: a setting that shows Following and Favourites one account at a time instead of everyone together. A column lists the accounts with posts loaded, by their newest post, with how long ago it was and how many of those posts you haven't seen; click one, or use ← and →. Stories move into the column: an account with one has a ring round its picture, which plays it.
- Settings: a gear at the end of the tab bar. List / Grid, the number of columns and Feedback have moved there from the bar (G, - and + still work). It also picks which tabs show in the bar, one person at a time, and a card per story.
- Stories: a card per story, new in the settings (or C in the viewer): scrolling goes story by story, on across accounts, with a rail above the story showing where you are. Scrolling up and down with a smooth-scrolling mouse or trackball turns the cards too.
- Tagged people lists the names in the corner as well as at their spots, as Instagram's spots are sometimes off.
- Home: on one of the extension's tabs, Instagram's Home link scrolls back to the top; elsewhere it opens the tab you were last on.
- Grid: a hovered video freezes much less on slow connections.
- Fixes: a story no longer opens over a post opened while it was loading; closing a post, or going Back, just as Instagram changes page no longer leaves the wrong page or post showing (Firefox 147 and later); videos stop under the story viewer; the grid lines up with the sidebar after it narrows.

### 2.3.0

- List: on Home and Explore it shows one whole post at a time, as big as fits the window, and scrolling always comes to rest on one. The arrow keys, Space and Page Up / Page Down move one post. A post's buttons stand beside it, with its like and comment counts.
- Send: a paper plane in the list, the player and the story viewer sends a post or story to people and groups in your DMs, with a message if you like.
- Tagged people: a person button (or T in the player) puts each tagged name on the photo, at its spot.
- Comments: pinned comments say so, ones the author liked show their picture with a heart, and GIF comments show their GIF.
- Faster: reopening Instagram within two days shows the posts a view had last time at once (with Hide seen, those you haven't seen), while new ones load. In Following, Favourites and profiles, posts newer than those get a blue dot. Profiles and search results show sooner, and the player opens at once on the picture you clicked, then sharpens it.
- Grid: hovered videos start sooner, often at once.
- Videos have a play mark that shows on any picture, in the list too (not on Reels, where everything is a video), and carousel dots sit on a dark background, so they show on light photos.
- Carousels: a swipe over the name or caption turns the photos too.
- Hide seen: posts you've seen no longer come back when Instagram is open in several tabs, long runs of seen posts take fewer requests, and loading goes on for longer while the screen isn't full.
- Favourites stories: the row finds more of your favourites, and a new one's stories show up right away.
- Feedback: a speech bubble at the end of the tab bar opens a short form in a new tab, to report a problem or suggest something. The extension sends it nothing.

### 2.2.0

- Favourites: Instagram stopped listing your favourites, so the extension now learns them from the stars on posts and profile cards in your feeds. The Favourites stories row and the star on profile cards work again, and favourites stay out of Following. A favourite who hasn't posted lately shows up once a post or card of theirs comes by.
- Collab posts name every author ("alice and bob", or "alice and 3 others"), each with a link and a profile card. Following and Favourites keep one while any of its authors belongs there.
- Photos come in blurry, then sharp, over the one before, when scrubbing a grid carousel or a story card, stepping through the player, and in the story viewer, so the next one shows sooner.
- The tab's title says what it shows: the view, the search, the post's author and caption, or whose story it is. A profile keeps its name in the title.
- Pinch to zoom works over the player and story viewer, and once zoomed in, scrolling pans the page instead of turning posts or stories.
- Following or unfollowing from a profile card moves the account's posts between views at once.
- Stories watched in the viewer stay marked as watched in the row after it closes.

### 2.1.0

- Explore: a tab beside Algo, in the same list or grid with the player and Hide seen, without ads. Their tooltips say how they differ (Algo: recent posts from smaller accounts, and it runs out; Explore: older, popular posts, and it keeps going), and where Algo runs out it offers More in Explore.
- Search, in Instagram's menu, is just the search box, without the Explore grid under it. Search results, including hashtags, get the list or grid, player and Hide seen.
- Profiles: Reels, Reposts and Tagged get the list or grid too, reels in 9:16 tiles.
- Links to a post, a story or a highlight open in the extension's player or viewer, and a profile's highlights open in its story viewer.
- Saving: resting on the save button opens your collections, saved or not; the ones a post is in are ticked, and a click takes it out of one.
- Profile cards come up sooner, and stay up while a carousel flips under the pointer.
- No flash of empty: a picture stays until the next one has loaded, when scrubbing a carousel or a story card, stepping through the player, and opening a profile.
- The tab bar stays on one line, dropping labels as room runs out; views have one scrollbar, not two.
- Hide seen skips long runs of seen posts with fewer requests, and every request to Instagram now goes through one limiter.
- The wordmark's dot is raspberry.

### 2.0.1

- Gentler on Instagram: feed pages come at a scrolling pace (2.5 seconds apart; up to three on their own, then "Scroll for more"), requests nobody asked for are capped, and if Instagram pushes back, the extension pauses background requests for at least 30 minutes.
- Profile cards: rest the pointer on a name in the list, grid, player or comments for a card like Instagram's, with nine posts, Follow (Unfollow asks first) and the Favourites star.
- Save: a save button in the list and player (and S), with your collections beside it and a box for a new one. Saved posts show a bookmark in the grid.
- Grid: hovered videos start sooner.
- Feeds load with Instagram's newer feed query, and when the page hides its CSRF cookie from scripts.

### 2.0.0

- Home, Explore, Reels and profiles: drawn by the extension, as a list or a grid of 1 to 8 columns, without ads.
- Player: click a post to go through the view in order, with the caption, likes and comments beside it. Videos get a seekbar and playback speed, and photo posts play their song.
- Each post and story you open gets its own address and history step, so Back and Forward work, and links can be shared.
- Hide seen: now in Algo, Explore and profiles too. A tick shows when a post counts as seen, and clicking it undoes that. In the grid, a post counts once scrolled past or hovered for a second.
- Carousels: swipe and scroll natively, with momentum; dots along the bottom; in the grid, moving the pointer across one flips through it.
- Stories: your own story shows a pill counting viewers, likes and replies, and who in a panel beside it.
- Stories: the name, bars and reply box show only on hover; a click outside the story closes the viewer; a profile's picture opens its story in the extension's viewer.
- Stories: watched accounts are remembered separately for each Instagram account.
- Reels is a tab in the bar and leaves Instagram's menu.
- New icon, and its wordmark at the start of the tab bar.

### 1.1.0

- Stories: swipe sideways on a trackpad, or scroll a mouse wheel, to turn the carousel of accounts.
- Stories: the accounts beside the current one show their profile picture and a dot per story: pink for unwatched, grey for watched.
- Stories: hovering an account fans the deck open there; moving across it flips through that account's stories, and clicking lands on the one shown.
- Stories: nothing moves on by itself any more. A photo stays until you click on, and a video loops.
- Stories: stories, videos especially, show sooner, and the carousel turns more smoothly.
- Carousels in the feed: a trackpad is left to Instagram's own carousel, which scrolls sideways with momentum, while scrolling up and down moves the feed. A mouse wheel still steps through slides.

### 1.0.1

- Fixed: on Reels, Instagram's sidebar now widens over the grid on hover, instead of being covered by it, and the grid no longer resizes when it does.
- Fixed: Saved in the main menu showed no label, and a ring round its icon, in Instagram's new sidebar.

### 1.0.0

First public release.
