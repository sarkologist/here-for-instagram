# Notes for AMO reviewers

Paste the section below into "Notes to reviewer" when uploading a version.

---

**Source.** The XPI is the source: plain JavaScript and CSS, not compiled, bundled or minified, with no build step and no third-party libraries. No source-code submission is needed.

**What it does.** It changes Instagram's web UI on www.instagram.com only. It splits Home into three non-overlapping views (suggested accounts, accounts you follow, and favourites), draws Home, Explore, Reels, search results and profiles' posts as a list or grid with its own post player, can hide posts you've already seen, and has its own story viewer.

**Network.** The content scripts make same-origin requests to www.instagram.com: Instagram's own web API and GraphQL queries, the same ones its web app sends, using the session the user is already signed in with. Images and videos load from the CDN URLs those responses return, as on Instagram itself. Requests are paced: feed pages at a scrolling pace, background requests (profile cards, prefetching) capped per minute, and the background ones stop for at least 30 minutes if Instagram answers with an error page or a rate limit. Favourites discovery reads the signed-in account’s Following pages and the same batches of relationship flags that the web Following dialog requests. It checks only visible tabs, spaces discovery calls at least 15 seconds apart and can be paused in Manage Favourites. The extension sends nothing to the developer or to any third party. The Feedback link in the settings (the gear at the end of the tab bar) is a plain link that opens a form on tally.so in a new tab when clicked; its address carries no data, and the user fills in and submits the form there. There is no remote code, `eval` or dynamically built HTML.

**Data.** `browser.storage.local` holds the accounts whose stories they have watched (name and picture address, until those stories expire), the user’s favourites and latest observed post dates, pending favourites (IDs and usernames per account until added or dismissed), per-account discovery progress (cursor, counts, confirmed star IDs, pause and retry times, and the pending batch of IDs and usernames), and the last first page of posts of each view and of up to six recently visited profiles (up to 24 posts each, used for up to two days, per Instagram account) so reopening the tab draws it at once, with, for Following and Favourites, a count of how far down their run of seen posts reached, so their next first page asks for enough posts in one request. Seen post codes and timestamps (kept 60 days, migrated from extension storage on upgrade) and the view and playback settings (list or grid, column counts, uncropped mosaic, which tabs show, story cards, the people layout, sound, volume, speed and comments) are kept in www.instagram.com's local storage, so they survive the extension being reloaded or removed; like Instagram's own site data they are readable by the page and cleared when the user clears Instagram's storage. None of it leaves the browser, so `data_collection_permissions.required` is `["none"]`.

**Permissions.** Only `storage`, for migrating seen posts, watched stories, favourites, cached pages and pacing. A background script coordinates request budgets and serializes Favourites updates across tabs. It stores per-account request times, counts and pauses locally across restarts. It makes no network requests. There are no host permissions. The content scripts match `*://www.instagram.com/*` only.

**Testing.** This needs a signed-in Instagram account, ideally one that follows a few accounts. To try it:
1. Home shows the tab bar (Following / Favourites / Algo / Explore / Reels).
2. Hide seen is on by default.
3. Switch between List and Grid in the settings (the gear at the end of the tab bar), and click a post to open the player. Explore (a tab beside Algo), Reels, search results and a profile's tabs work the same way.
4. Click a story in Following to open the extension's viewer.
5. In the settings, choose One person at a time and open Following.
