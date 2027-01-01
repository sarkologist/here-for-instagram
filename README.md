# Here for Instagram

Firefox extension that keeps Instagram's streams on separate surfaces.

Home gets a tab bar with three views that never overlap (each post and story appears in exactly one of them), plus Explore and Reels. The accounts you chose come first, then Instagram's picks:

| Tab | Posts | Order | Stories |
| --- | --- | --- | --- |
| Following | accounts you follow, except favourites | newest first | the same accounts |
| Favourites | accounts you starred | newest first | starred accounts only |
| Algo | suggested accounts you don't follow | Instagram's ranking | none |
| Explore | Instagram's Explore grid, accounts you don't follow | Instagram's ranking | none |
| Reels | Instagram's Reels feed | Instagram's ranking | none |

Opening instagram.com reopens whichever of the first three you were last on.

Click the Instagram logo to scroll to the top. If you're already there, it opens Following, even if you've hidden that tab.

The gear at the end of the bar opens the settings:

- **Layout:** List or Grid, and the number of columns, for the view you're on (see [List and grid](#list-and-grid)).
- **Following and Favourites:** newest first, or one person at a time (see [One person at a time](#one-person-at-a-time)).
- **Tabs:** untick the ones you don't want in the bar; at least one stays. A tab left out still works at its address, but Home skips it when reopening a tab. Instagram.com reopens the last of the first three you were on if it's still in the bar, else Algo, or with Algo out too, the first tab left.
- **Playback:** with **Mute again for each post or story** on, unmuting a video or a photo's song lasts only while that post or story is on screen; the next one starts muted. **Reset speed to 1× for each post or story** works independently. Click the speed button to restore your last speed. Enable **Turn on sound when switching above 1×** to unmute when you go from 1× or slower to a faster speed. Returning to 1× leaves sound on.
- **A card per story:** in the story viewer (below), a card per story rather than per account; `C` flips it there too.
- **Feedback** (see [Feedback](#feedback)).

Tabs, one person at a time, card per story and mute again are kept for every Instagram tab: a change shows in all of them.

The extension draws these views itself, from the feeds Instagram's own pages load, as a list or a grid (see below). Algo is Instagram's home feed keeping only posts from accounts you don't follow (about half of it); Following and Favourites are Instagram's chronological feeds, with favourites taken out of Following and a stories row added. Ads are left out everywhere.

If a feed can't be loaded, that view shows Instagram's own page instead, filtered the same way (by its "Suggested for you" and "Sponsored" labels).

## Manage Favourites

Open **Manage** beside the active Favourites tab, or **Manage Favourites** in Settings. Search by username or sort the list. Quietest first puts accounts with no posts seen at the top, then those with the oldest posts. Dates come from the latest post by each favourite Here has encountered in your home feeds. Someone may have posted more recently. Hover over a username in either list to preview the profile and recent posts. Select it to open the profile in a new tab. Click a filled star to remove someone without unfollowing them. **Undo** adds them back.

If you can’t add someone, Manage Favourites opens with their name under **Pending**. Remove a favourite to make room, then choose **Add** next to the person you want. **Dismiss** takes them off the pending list. Here saves this list separately for each account in this browser. It never adds anyone automatically.

The count shows known favourites out of Instagram’s limit of 50. Following and Favourites start discovery automatically. Here checks your Following list in the background while the tab is visible, using the same two web requests as Instagram’s Following dialog. You can carry on browsing, pause or resume in Manage Favourites, or close the tab and continue on another visit. Each signed-in account keeps its own progress.

Here checks up to 12 accounts at a time with at least 15 seconds between requests, giving priority to browsing. Each group usually takes two requests, so checking 1,000 accounts can take about 42 minutes of active browsing or longer. Here stops at the end of Following or once it confirms all 50 stars. A new check starts after a week. If Instagram turns down a request, the list stays available and Here waits before continuing.

## Explore

Explore is a tab beside Algo. Both are Instagram's picks from accounts you don't follow, made by separate systems, and they suggest different posts:

| | Algo | Explore |
| --- | --- | --- |
| Posts | mostly from the last few days | often weeks old |
| Accounts | mostly smaller | often big, verified |
| Amount | runs out | keeps going |

The tabs' tooltips say so, and while Algo is looking, or where it runs out, it offers More in Explore. Explore gets the same list or grid, player and Hide seen, from the grid Instagram's own Explore page loads, without ads. If the grid can't be loaded, Explore is Instagram's own page.

Search, in Instagram's menu, is just search. Instagram's Search page puts its search box over the Explore grid; here the box stands alone, with the cursor in it, and the grid stays hidden. Typing shows Instagram's accounts, tags and places as usual. Each view does one thing: Explore browses, Search searches. Both live at instagram.com/explore/, so which one you get depends on how you came in, and stays that way for the tab's session.

Search results (the posts for a word or a hashtag, which hashtag links lead to as well) get the same list or grid, player and Hide seen, in place of Instagram's grid, under the query; the page scrolls as usual. All searches share one column count. If the results can't be loaded, they're Instagram's own.

## Profiles

A profile's Posts tab shows the same list or grid, with the player and Hide seen, in place of Instagram's grid: the profile's header, highlights and tabs stay above it, and the page scrolls. In the list the posts are the timeline's, one at a time with their buttons beside them, and the page snaps from the header and tabs to a post at a time. The grid takes the page's whole width beside the sidebar, not just Instagram's profile column. Looking at a profile doesn't start a new visit. Reels, Reposts and Tagged get it too, reels in 9:16 tiles by default. Their posts come without their videos, so a video tile doesn't play on hover; opening it in the player fetches the video and, for reels, the caption. A tab whose posts can't be loaded is Instagram's own. All profiles share one column count, and their Reels tabs another.

## Saved posts

Your saved posts (All posts) and each collection of them show the same list or grid, with the player, in place of Instagram's grid, under the collection's name. There is no Hide seen here: posts you've seen show like any other, without ticks, and looking at one doesn't count as seeing it. A post goes from the page as soon as you unsave it, or take it out of the collection you're looking at (and comes back if Instagram refuses, or when you press Undo in the note at the bottom). Done in the player, it goes from the grid behind, while the player stays on it, so you can save it again (and pick its collections, as unsaving takes it out of them all); done in the list of collections, that stays open, so you can pick another. Changes made with Instagram's own options button there show once the page reloads. All of them share one column count. The page listing your collections, and your saved audio, are Instagram's own, as is a collection whose posts can't be loaded. Where Instagram's page for All posts comes up empty or never finishes loading, the posts show all the same, after two seconds if it has no name to go under; a post that can't be read is left out.

## List and grid

The List / Grid switch in the settings (or `G`) applies to all four tabs, Explore, search results, profiles and saved posts.

- **List:** one post at a time, as big as fits the window, showing just the photo or video. Scrolling always comes to rest on a whole post; `↓` / `↑` (or `Space`, `Page Down` / `Page Up`) move one post. The first shares its screen with the tab bar and stories, unless the window is too short for both. Beside the post are its author's picture, which goes to their profile, and its buttons: like and comments, each with its count, send, save and a link to the post, which Ctrl/⌘-click or middle-click opens in a new tab. The name and the full caption appear over it while the pointer is on it. On search results and saved posts, which sit in Instagram's page, the posts are smaller, one under another, and scroll freely, and the buttons and likes appear over them too, with the name and caption. On a profile the page keeps its header, highlights and tabs above the same posts and buttons as the timeline. Videos play silently while on screen. Clicking a post opens it in the player (below); with the pointer on it, `L` likes, `S` saves and `C` opens its comments. On Reels, List is Instagram's own player.
- **Grid:** tiles in columns. Turn on **Settings → Layout → Uncropped mosaic in all grids** to see the full preview and hover video in every grid. Carousel tiles follow the first slide and fit later slides inside it. With the setting off, Reels and profile Reels use 9:16 tiles and other grids crop posts taller than 4:5 or wider than 1.91:1. Hovering a tile shows its caption, name and likes, and plays a video silently. The − / + buttons beside the switch, in the settings (or the `-` and `+` keys), set 1 to 8 columns, separately for each tab. Tiles never get taller than the window, so few columns leave margins on wide screens. Ctrl/⌘-click a tile to open it in a new tab.
- **Carousels:** in both, a post with several photos or videos has a dot per item along its bottom, always showing. They scroll sideways natively, as on Instagram's own pages: they follow a trackpad's two-finger swipe or a finger (or `Shift` + mouse wheel), carry on with its momentum, past several items if it's quick, and come to rest on one. That works anywhere on the photo, the name and caption over it included. In the grid, moving the pointer across one flips through its items, as with the story viewer's side cards; leaving puts back the one it rested on. The player opens on the one showing.
- **Player:** clicking a tile, or a post's comments, opens the player, which goes through the tab in order. The caption, in full, and the comments sit beside the post (`C` hides them). `↓` / `↑` (or scrolling, or the arrow buttons) move to the next and previous post; `←` / `→`, swiping sideways, or clicking (the left third goes back, elsewhere on) go through a carousel's photos, as in the story viewer; on anything else the arrow keys move between posts, and a click pauses a video. Hold `Command` on macOS or `Ctrl` on Windows and Linux and move across the open photo to scrub through the carousel. Release the key to stay on that slide. For videos, `Space` pauses, `M` toggles sound, the slider beside the sound button (or scrolling over it) sets the volume, the seekbar along the bottom seeks, and hovering over the speed button reveals a slider (0.5× to 2× in 0.1× steps). Click the button to switch between 1× and your last other speed (initially 1.5×). `<` / `>` step through speeds. The player remembers your choice. A photo post with a song plays the part of it its author chose, over and over, while its photos show, with the song's name beside the author's: `M` and the volume slider work as for videos, and `Space` (or a click, on a single photo) pauses it. `L` likes, `S` saves, `Esc` closes and lands the view on the post you stopped at.
- **Saving:** as on Instagram, saving a post puts it in your saved posts and opens your collections beside the button: pick one to put it in that too, or `+` for a new one (named in a box, `Enter` to make it). A note at the bottom says where it went, with a link there. Resting the pointer on the button opens your collections too, whether the post is saved or not. The collections a post is in are ticked, and come first as the list opens: clicking one takes it out of that collection (it stays saved), clicking another puts it in, and the list stays open to change several. Putting an unsaved post in a collection saves it as well. Clicking the button (or `S`) on a saved post removes it from your saved posts. The note about a post removed, from your saved posts or from a collection, has an Undo: it saves the post again and puts it back in the collections it was in. That note stays for ten seconds, or as long as the pointer is on it; remove several while it shows and Undo puts them back one at a time, the latest first. The post keeps its place in the grid until that loads again: to Instagram it's newly saved, so it's then at the top.
- **Sending:** the paper plane, in the list, the player and the story viewer, sends the post or story to people in your DMs, as Instagram's does: it lists the people and groups you message most, and the search box finds anyone else. Pick one or more (picks stay as you search) and Send, or `Enter` in the search box; each gets their own message. If a send fails, the box stays open on whom it failed for, to try again. `Esc` closes it. A story waits while it's open.
- **Likes and comments:** comments load as you scroll; replies load under their comment, and comments can be liked, replied to (Reply) and posted (`Enter`; `Shift+Enter` for a new line). As on Instagram, a pinned comment says Pinned, one the post's author liked shows their picture with a heart, and a GIF comment shows its GIF.
- **Tagged people:** a post whose photos tag people has a person button with its others (in the player, or `T`). It puts each tagged name on the photo, at its spot, linking to the profile; a carousel's tags are on the photo they belong to. Clicking again takes them away.

Each tab keeps its place while you visit the others, until the page reloads. Reopening the tab, each view (and the last few profiles visited) shows the posts it had last time at once, while it loads again; in time order, newer posts go on top unless you've already moved. They're kept in the extension's own storage, for each Instagram account, for up to two days. A profile's posts or search results whose posts are known show under Instagram's header as soon as it's in, not once Instagram's own grid has loaded.

Each post the player shows, and each story the viewer shows, gets its own address (Instagram's: `/p/<code>/`, `/stories/<name>/<id>/`) and its own step in the browser's history, as does your own story's list of viewers. Back and Forward go through them. Closing (`Esc`, or a click beside) is a step too, back on the address you opened them from, so Back after closing reopens the post or story you closed on. Back from a page you went to from the player or viewer (a profile, say) brings it back on the post or story you left. The address can be copied and shared; reloading it shows Instagram's own page for that post or story.

The tab's title says what's in it: the view (Following, Explore, Search), a search's query, the post in the player (its author and the caption's first line) or the story in the viewer. A profile keeps the title Instagram gives it (the name and @handle), though Instagram itself soon drops it for just "Instagram". A post's own page keeps Instagram's.

The player doesn't report views to Instagram, so watching here doesn't tune its feeds the way its own pages do.

## One person at a time

With **One person at a time** in the settings, Following and Favourites show one account's posts at a time instead of everyone's together. A column on the left lists the accounts with posts loaded, the one with the newest post first, each with how long ago they last posted and how many of their posts you haven't seen. Click one to see theirs (newest first, in the list or the grid); `←` and `→` go to the one before and after, and under their posts are "Next" and "All their posts" (their profile).

- Stories go into the column in place of the stories row: an account with a story has the usual ring round its picture, and clicking the picture plays that account's story alone; clicking the rest of the row shows their posts. Accounts with a story and no post loaded are listed last, under "Only stories"; clicking one plays the story.
- Moving on to another account in the grid counts its tiles wholly on screen as seen, even when there are too few posts to scroll past. In the list, posts count as seen as usual.
- The player still goes through everyone's posts, account after account; closing it shows the account of the post it was on.
- A few pages of the feed load on their own; more as you scroll the column near its end (accounts with only a story aside), or with "More people" at its foot, so an account's older posts and further accounts come in as you go. Picking accounts or scrolling their posts loads nothing.

## Hide seen

Your own profile shows every post without dimming or ticks, and viewing posts there doesn’t mark them as seen. Following, Favourites, Algo, Explore, search results and other people’s profiles share a "Hide seen" toggle (on by default). With it on, posts you saw before this visit are removed from the feed, so it shows only what you haven't seen. Turn it off for the strict, complete timeline, where posts seen before this visit are dimmed.

- In the list, a post counts as seen once half of it (or half the screen) has shown it for a second, in any of the three views. In the grid, where a screen holds many posts, a post counts as seen once at least 95% of it has been on screen for a second in the visible tab and you scroll it off the top, or once the pointer has rested on it for a second. Opening a post counts too.
- A post that counts as seen gets a tick in its corner, so you can see the rule at work; hovering the tick says when. Clicking it marks the post as not seen (it isn't counted again this visit), and clicking a post's empty tick, shown while the pointer is on it, marks it as seen.
- A visit starts when the page loads, when you switch view, and when you flip the toggle. Posts you see during a visit stay put until the next one.
- The toggle shows how many seen posts it has left out of what's loaded.
- Algo needs it as much as the others: the views the extension draws don't tell Instagram what you've seen, so its suggestions can come round again.
- When the visible posts run out, the extension keeps loading older posts to find unseen ones, showing how many it has skipped. After 120 seen posts in a row it pauses with "You're caught up" and offers "Look further back" (another 120) or "Show posts you've seen". At the real end of the feed it says so.
- Seen posts are remembered for 60 days in www.instagram.com's local storage. Tabs sharing that storage count each other's marks from their next visit and show posts marked as unseen again immediately. Removing the extension leaves the marks in place. Instagram can read the post codes and timestamps, and clearing Instagram's site data erases them. On upgrade, open Instagram before removing the extension so it can copy your existing marks. Firefox containers have separate histories, so open your usual container first to receive those marks.

## Stories on Following and Favourites

Clicking a story opens the extension's own viewer, which goes through the row in order (so Favourites stays within starred accounts) and preloads the next few stories. Nothing moves on by itself: a photo stays until you click on, and a video loops. Started on an unwatched account, it closes after the last unwatched one; started on a watched one, it plays to the end of the row. Viewing marks a story as seen, as on Instagram. The account's name, the progress bars, the buttons and the reply box show only while the pointer is over the story. The profile picture at the top of a profile opens that account's story in the same viewer, on its own. A profile's highlights open there too, from the highlight's first story, going on through the profile's other highlights in the row's order, each a card beside it; the name shown is the highlight's. Links to stories or a highlight (`/stories/<name>/`, `/stories/highlights/<id>/`) open in the viewer as well, over the account's profile. If Instagram doesn't answer for them, its own viewer opens instead.

On your own story, the reply box gives way to a pill counting who has seen it, liked it and replied. Clicking it (or `V`) opens the list of viewers in a panel beside the story, likers first, with each reply as a bubble under its name; All / Likes / Replies filter it. The story pauses meanwhile; `Esc` or a click on the story closes the list.

The accounts before and after the current one fan out on either side of it: the nearest ones large and flat, farther ones smaller, narrower and slightly turned, as many as the window has room for. Each shows the story you'd land on (the last one of an account behind, the first unwatched one of an account ahead) with the account's profile picture and a dot per story under it: white for that story, pink for unwatched ones, grey for watched ones. Clicking it goes there. Hovering a card fans the deck open there, like a hand of cards: the cards on top of it slide aside so more of it shows. Moving across the part that shows flips through that account's stories, and clicking lands on the one it shows. After the carousel turns, a card that stops under the pointer waits for the pointer to move before opening.

Unwatched stories come first, then fully watched ones with a grey ring, each group newest first. Watched ones stay until their stories expire. The row shows profile pictures only; hovering one shows the account's name.

- **Favourites** asks Instagram directly for the stories of every favourite the extension knows of, so none of those is missing, including stories you watched on your phone. It may not know all of them (see [Limits](#limits)).
- **Following** uses Instagram's stories tray, which is Instagram's own pick of at most 120 accounts, so it can miss some; favourites are left out. Accounts you fully watch in this browser are remembered (separately for each Instagram account you log in with) and kept at the end even after the tray drops them.

| Input | Action |
| --- | --- |
| Click right / `→` | next story |
| Click left third / `←` | previous story |
| `Shift` + `→` / `←` | next / previous account |
| Swipe sideways (trackpad), or scroll (mouse wheel) | turn the carousel of accounts |
| `C` | a card per story, or per account |
| Hold, or `Space` | pause a video |
| `M` | sound on/off |
| Speed button | Hover for a slider (0.5× to 2× in 0.1× steps), click to switch between 1× and your last other speed (initially 1.5×) |
| `<` / `>` | Step through video speeds |
| `L` | like |
| Click outside the story, or `Esc` | close |

A video story has a seekbar above the reply box, with its time; dragging or clicking it seeks. The speed stays as set until the page reloads.

Scrolling only moves between accounts; clicks move between an account's stories. The carousel turns as you swipe, with the trackpad's momentum, and comes to rest on an account; a mouse wheel turns it smoothly and settles on the nearest account when you stop. Scrolling up and down turns it too, for mice and trackballs that scroll smoothly.

With **a card per story** (in the settings, or `C`), every story has its own card, and scrolling goes through them one story at a time, on across accounts, with a little more space where the account changes. Hovering a card still fans the deck open, but doesn't flip through stories, as each has its own card. Each side card shows its account's picture; the dots, only on an account's card nearest the stage. In place of the progress bars, a rail above the stage has a bar per account and a stretch per story, sliding under a fixed tick as you go, white for what's behind and for how much of the current story has played, with each account's picture and name over its part. The accounts either side of the current one always keep theirs.

Stickers work as on Instagram: @mentions, hashtags and locations open their page, and links open in a new tab (the story pauses while the pointer is over one). Tapping the middle of a shared post, reel or story shows Instagram's bubble ("View reel", or the original poster's name), which opens it; the next tap elsewhere dismisses it. The same links sit under the account name ("View post" or "View reel", and "from @…"), beside the title of any song.

The bar along the bottom replies to the story in the author's DMs, as on Instagram: type and press `Enter`. While the reply box is open the story pauses and the quick reactions appear (😂 😮 😍 😢 👏 🔥 🎉 💯), each sent with one click. `Esc` leaves the box. The heart beside it likes the story, and the paper plane sends it to people in your DMs (see Sending, above), where Instagram lets you. Stories whose author turned off replies show only the heart and the paper plane.

Polls, quizzes, sliders and question stickers can't be answered: Instagram only accepts those answers from its phone app, and its own website shows them as unsupported too.

## Reels

Reels is a tab in the bar, and leaves Instagram's menu. In the grid, more reels load as you scroll; the player and its likes and comments work as above.

- **Links:** opening a link to one reel (`/reels/<code>/`) puts it first in the grid and plays it.
- **List** is Instagram's own player, with the tab bar floating above it.

## Other tweaks

- **Saved** is in the main menu, under Profile, instead of only under "More".
- **Profile cards:** hover over a name in feeds, grids, the player or comments to see the picture, name, counts and up to nine posts. Click **Following** on a public account and you have five seconds to **Undo** before Here sends the unfollow. Leaving the page or closing the Manage Favourites dialog that showed the notice cancels it. Here asks for confirmation for private accounts, accounts with unknown privacy and withdrawals of follow requests.
- **Favourite star:** the card that pops up when hovering an account you follow (Instagram's or the extension's) has a star beside "Following" to add it to or remove it from Favourites. The account moves between Following and Favourites at once, except that someone added shows up in the Favourites feed only after a reload. Tabs share changes. Changes made elsewhere appear as Here encounters the account or checks Following. Instagram allows 50 favourites; when full, the star is dimmed.
- **App-only notifications:** some notifications, such as "X added to their story" for accounts you get alerts for, light the Notifications dot but never appear in the web panel. When that's the case, Notifications gets a phone icon with their count (visible when the sidebar shows labels) and a tooltip saying so. Checking doesn't clear the dot.
  - While at least one Instagram tab is visible, Here checks once a minute per account and again shortly after you open Notifications. Tabs share the count and the likely matches. Hidden tabs make no notification checks. A notification arrives right after what it's about, so the tooltip names the stories and posts by followed accounts published in that gap, favourites first: "Probably" when the gap is under about 15 minutes, "Possibly" when it's wider (for example, Firefox was closed). Clicking the phone icon opens the first guess instead of the panel.
  - Stories come from Instagram's stories tray (at most 120 accounts) plus every favourite; posts from the Following feed.
- **Carousels:** with the cursor over a carousel's photos, scrolling steps through its slides (down = next, up = previous). Past the last slide, or before the first, the feed scrolls as usual. A trackpad is left to Instagram's own carousel, which scrolls sideways with momentum, while scrolling up and down moves the feed.

## Feedback

Feedback, at the foot of the settings (the gear at the end of the tab bar), opens a short form on [Tally](https://tally.so) in a new tab, with no account needed. The extension sends it nothing: the form has an optional field for the version, which hovering over the link shows.

## Install

Temporary (gone on restart): open `about:debugging#/runtime/this-firefox`, click "Load Temporary Add-on", pick `manifest.json`. After editing files, click "Reload" there.

Permanent: sign it as an unlisted add-on with `npx web-ext sign` (needs AMO API keys), or use Firefox Developer Edition with `xpinstall.signatures.required` set to `false`.

## Publishing

`node scripts/package.mjs` writes `web-ext-artifacts/<name>-<version>.zip` for upload to AMO. It refuses a dirty tree and zips from `HEAD`. It ships only the files `manifest.json` references, and fails if any of them contains an absolute developer path or your user name, git name or git email. Paste the notes in [docs/reviewer-notes.md](docs/reviewer-notes.md) into "Notes to reviewer".

## Tests

`tests/` checks what the extension shows, in headless Firefox, with its own scripts on a stand-in instagram.com answering for made-up logged-in accounts: the stories row on Following and Favourites (including after switching accounts), what a profile's picture opens, and what each tab shows, in the list, the grid and the player, with Hide seen on and off, and when a feed can't be loaded. An observer that keeps triggering DOM changes can starve the timers that would detect a hang. In these tests and the fuzzer, `tests/observer-guard.js` stops a burst after 256 rounds of MutationObserver callbacks without a message task getting through. It reports where the observers were created. Two checks need no browser: no shipped file grows past 1,500 lines, those already past it (listed in `tests/size-baseline.json`) only shrink, and the list only goes down (`size.test.mjs`); the shared helpers, `api.js` and `page.js`, use nothing of the scripts built on them (`layers.test.mjs`). CI runs them all.

```bash
cd tests && npm ci && npx playwright install firefox && npm test
```

`tests/fuzz.mjs`, not part of `npm test`, goes about the same stand-in at random: it presses, hovers, scrolls, types keys, goes Back and Forward and resizes the window, with answers that come slowly or fail, on a stand-in that behaves like Instagram's app (a sidebar that widens on hover and is drawn late, a router that changes the page a moment after the address). After every few moves it checks rules that must always hold, among them: the page is locked exactly while a post or story is open, the address matches what shows, Instagram's sidebar stays on top, no video plays under an open post or off screen, no tile or player goes empty, no script throws (`fuzz-page.js`). A failure prints its seed and the moves that led to it. It catches things done in the wrong order more than wrong details: replayed on 18 earlier bugs, it found 5.

```bash
cd tests && node fuzz.mjs                     # 10 runs of 40 moves; FUZZ_SEED, FUZZ_RUNS, FUZZ_STEPS
EXT_SRC=../old node fuzz.mjs                  # on another copy of the extension
```

## Performance evals

`perf/` measures the stories carousel and the feed in Firefox, against what people can perceive. It runs the extension's own scripts and `content.css` on a stand-in instagram.com, over a simulated 100 Mbps link with 40 ms round trips:
- **Stories:** synthetic accounts and stories, about 3 in 10 of them videos like Instagram's. It opens the viewer on a photo and on a video, watches a video, turns by key and click, steps through stories, hovers and scrubs cards, and swipes and scrolls.
- **Feed:** a stand-in for Instagram's home feed (`perf/feed-app.js`), built like the real one: posts of ~150 elements, only the ~9 near the screen in the page, pages of posts taking 2 s each from the server, and the next page asked for only on scroll. The page's local storage holds a 20,000-post seen history. It opens Following, opens it after three pages of posts already seen, scrolls Following and Algo by trackpad and mouse wheel, toggles "Hide seen", and switches view. This is Instagram's own page, which a view now only falls back to; the views the extension draws aren't measured yet.

Each scenario must keep:
- frames within 20 ms at the 99th percentile, and never more than two 60 Hz frames (33.4 ms);
- input painted within 50 ms (95th percentile), and never later than 100 ms;
- opening the viewer no more than 50 ms slower than the network allows, and the feed's first post no more than 50 ms slower than without the extension (or, after pages of seen posts, than the network allows, per page);
- videos dropping under 1% of their frames.

It also reports how long each move takes to show its story.

```
cd perf && npm install && npx playwright install firefox   # and ffmpeg with libx264, for the videos
node run.mjs                 # or: --suite feed, --suite stories
```

The Firefox window opens on a second display if there is one, and must stay uncovered and unresized while it runs (Firefox stops painting covered windows). Options (profiling, A/B testing CSS, comparing with an older version, the feed without the extension) are listed at the top of `perf/run.mjs`.

## Limits

- If a profile card or feed is missing, open **Settings → Diagnostic report** in the same tab before reloading. Click the text to select it and copy it to share. The latest 24 events include request failures, feed and card responses, and what happened after you rested on a name. A skipped lookup can mean the post lacked an account ID. No hover entry means Here did not record a sustained hover in this history. The report cannot rule out every API change. It makes no requests, contains no account names, IDs or response bodies, and clears on reload.
- In Settings, expand **Requests in the last 24 hours** for the current account’s total and a breakdown by purpose across tabs. Reopen it to refresh. Each reservation counts against the limit even if a request fails or the tab closes before it goes out. Older reservations without a category appear under **Before tracking** until they expire.
- All tabs in a Firefox profile share the extension’s API request limits for each Instagram account, even after a restart. Here allows 60 requests per minute (including up to 20 in the background), 600 per hour and 3,000 per day. Reaching either longer limit stops new requests until earlier ones age out. Instagram’s own traffic and media downloads are separate.
- When Instagram asks Here to slow down, background requests pause for 30 minutes. Repeated incidents within a day of the previous pause ending double the wait up to eight hours. HTTP 429 pauses foreground requests too. A longer wait specified by Instagram takes precedence. These precautions cannot guarantee that Instagram will never restrict an account.

- Posts are sorted by English UI labels ("Ad" and "Sponsored" for ads; "Suggested for you" or a Follow button for suggestions), and Instagram's stories row by its "Story by" labels.
- Home's views use the internal query Instagram's home page loads its feeds with, and Reels the one its Reels tab uses. If the home query changes, a view falls back to Instagram's own page; if the Reels one does, the grid says it couldn't load reels and List switches to Instagram's player. Algo also relies on the feed saying whether you follow each author; without that, it falls back too.
- Story replies, reactions and likes, likes and comments in the list and player, and sending posts and stories, use Instagram's comments endpoint and the saved queries its own like, comment, reply and share buttons send. If those change, a like flips back and a reply, comment or send says it couldn't be sent.
- The stories row and viewer rely on Instagram's internal endpoints (the stories tray, and two saved queries its own viewer uses). If the row's endpoints change, the row disappears; if the viewer's queries change, stories open in Instagram's viewer instead. The rest keeps working.
- Instagram’s website doesn’t provide a complete Favourites list in one response. Here starts with the latest 150 posts in Favourites and updates the list from home feeds, profile cards, stars you set and [automatic discovery](#manage-favourites). While discovery is incomplete, quiet favourites and their stories can still be missing.
- On Instagram's own page (when a feed can't be loaded), when several hidden posts load in a row (in Algo, a run of posts from accounts you follow), a note says so and the space below stays blank until more arrive as you scroll.

## License

[MPL-2.0](LICENSE)
