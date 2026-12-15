# What Instagram's web app does that ours drops

Our feeds, grids, post player and story viewer replace Instagram's, so any button of theirs we didn't redraw is gone. This lists those gaps, as of December 2026.

Not gaps, because the page stays Instagram's: a profile's header (Follow / Following ▾ with Mute, Restrict, Close friends, Favourites; Message; the "…" with Block, Report, About this account), the highlights row, DMs, notifications, the page listing your saved collections, and a post's own page on reload. Out of scope here: Send (another session).

## What ours already has

| | List / grid | Player | Story viewer |
| --- | --- | --- | --- |
| Like, like count (hidden when the author hides it) | ✓ | ✓ | ✓ like, no count (as Instagram) |
| Save, collections | ✓ | ✓ | — |
| Comments: read, like, reply, post, replies | — | ✓ | reply to DMs, reactions |
| Link to the post, Ctrl/⌘-click new tab | ✓ | ✓ | shared post/reel links |
| Collab authors | ✓ | ✓ | — |
| Song (photo posts) | — | ✓ plays | title only |
| Follow / unfollow, favourite | hover card | hover card | hover card |
| Mentions, hashtags in captions | ✓ | ✓ | stickers: mentions, tags, places, links |
| Own story's viewers, likes, replies | — | — | ✓ |

## Gaps

Risk to the account:
- **none**: uses fields already in the response we load; no new request.
- **low**: one read, only when the user clicks, the same one Instagram's page sends; goes through the request limiter like the rest.
- **medium**: a write (mutation) Instagram's own button sends, like our like and save already do.
- **avoid**: integrity-sensitive writes (reporting) or account-shaping ones we'd better leave to Instagram's own page.

Effort: S under a few hours, M about a day, L more.

"Field?" means the field is in `/api/v1/media/<pk>/info/` but I haven't confirmed the home, Explore, search and profile queries select it; if one doesn't, that view shows the item without it, or fetches it with the info call we already use to complete partial items (background, budgeted).

| # | Gap | View | How Instagram does it | Effort | Risk |
| --- | --- | --- | --- | --- | --- |
| 1 | ✅ **Tagged people** | list, player (per carousel slide) | Person icon bottom-left of a photo; click shows name bubbles at the tagged spots, each a profile link. `usertags.in[]` with `position` per slide. Field? | M | none |
| 2 | **Location** missing | list, player | Under the author's name, links to `/explore/locations/<pk>/`. `location`. Field? | S | none |
| 3 | **Paid partnership** label missing | list, player | "Paid partnership with @brand" under the name. `is_paid_partnership`, `sponsor_tags`. Field? | S | none |
| 4 | **Alt text** missing (`alt=""`) | list, grid, player | `accessibility_caption` (or the author's own alt text) as the `<img alt>`. | S | none |
| 5 | **Reel audio** missing | player (reels, video posts) | "♪ Song · Artist" or "Original audio" under the name, linking to `/reels/audio/<id>/`. `clips_metadata.music_info` / `original_sound_info`. We show songs only for photo posts. | S | none |
| 6 | **Verified badge** missing | list, grid, player, comments, story head | Blue tick after the name. `user.is_verified` (already read for the hover card). | S | none |
| 7 | **Story ring on post avatars** missing | list, player | Gradient ring round an author's picture while they have a live story; clicking opens it. `user.latest_reel_media` vs seen. Field? Opening would reuse our viewer. | M | none (opening: as stories today) |
| 8 | **Likers list** missing ("N likes" is plain text) | list, player | Click "N likes" / "Liked by x and others": a list of likers, each with Follow. `/api/v1/media/<pk>/likers/`. Also the "Liked by x" line naming someone you follow. | M | low |
| 9 | **"…" menu** missing | list, player | Report · Unfollow · Add to / Remove from favourites · Go to post · Copy link · Embed · About this account. Proposed: Copy link, Unfollow, Favourite (reuse the card's), About this account and Report as links that open the post on Instagram, where its own menu does them. | M | none–medium (unfollow) |
| 10 | **Follow beside the name** on posts from accounts you don't follow | list, player (Algo, Explore, search) | "• Follow" after the author's name. Same follow mutation the hover card sends. | S | medium |
| 11 | **Not interested** missing | Algo, Explore | In "…" on suggested posts: hides it and tunes suggestions. A feedback mutation. We already hide seen posts locally; this would tell Instagram. | M | medium |
| 12 | ✅ **Comments**: pinned label, "liked by author" heart | player | "Pinned" above a pinned comment; a small author-avatar heart under comments the author liked. `is_pinned` / `is_liked_by_media_owner` in the comments response. Field? | S | none |
| 13 | **Comments**: delete your own, or any on your post; report | player | Hover "…" on a comment: Delete (own or on own post), Report (others). Delete is a mutation; report: avoid, leave to Instagram's page. | M | medium (delete) |
| 14 | ✅ **Comments**: GIF comments showed as empty text | player | Inline GIF (`giphy_media_info`). | S | none |
| 15 | **Comments**: emoji picker | player | Smiley button by the comment box. Local only. | S | none |
| 16 | **Grid tile hover**: comment count missing | grid | Hover shows ♥ likes and 💬 comments. We show likes and the caption. `comment_count` already loaded. | S | none |
| 17 | **Pinned posts** not marked, nor first | profile Posts, Reels | Pin icon in the tile's corner; pinned posts come first. `timeline_pinned_user_ids` / `clips_tab_pinned_user_ids`. Field? Check our order matches. | S | none |
| 18 | **Play counts** on Reels tiles missing | profile Reels, Reels grid | "▷ 12.3K" bottom-left of each reel tile. `play_count` / `ig_play_count`. Field? | S | none |
| 19 | **Exact date** on hover missing | list, player | Hovering "3d" shows the full date. `taken_at` already loaded. "Edited" marker on edited captions (`caption_is_edited`). | S | none |
| 20 | **See translation** missing | player (caption, comments) | Link under foreign-language text; one read per click. | M | low |
| 21 | **Your own posts**: edit, delete, archive, hide like count, turn off comments | player | In "…" on your posts. Proposed: none of these here; "…" offers "Manage on Instagram", opening the post's page. | S (link) / L (all) | avoid |
| 22 | **Story "…" menu** missing | story viewer | Report · Unfollow · About this account (and Mute, on the profile). Proposed: Unfollow and Mute stories via the mutations Instagram's own buttons send; Report and About as links to the profile on Instagram. | M | medium |
| 23 | **Close friends** badge missing | story viewer, stories row | Green ring in the row and a green "Close friends" badge in the viewer. `audience: "besties"` on the story item. Field? | S | none |
| 24 | **Your own story**: delete, add to highlight | story viewer | "…" → Delete; "Highlight" button. Mutations. Proposed: skip, or link to Instagram's viewer. | M | avoid |
| 25 | **Your own highlight**: edit, delete | story viewer (highlights) | "…" on your highlight. Proposed: skip; the profile's own highlights row edits them. | L | avoid |
| 26 | **Music in photo stories** silent | story viewer | Instagram plays the song's chosen part over a photo story. `story_music_stickers[].music_asset_info` has the audio URL, as posts do. Needs a check whether Instagram serves these as videos with the song baked in (then no gap). | S–M | none |
| 27 | **Poll / quiz / slider results on your own story** | story viewer, viewers list | Counts and who voted what in the viewers sheet. `story_*_voter_infos` endpoints. | M | low |

## Suggested order

1. Free and visible: 2, 3, 4, 5, 6, 16, 17, 18, 19, 23 (one PR for post header metadata; one for tiles; one for close friends).
2. Tagged people (1) and the comments' pinned / liked-by-author (12), GIFs (14).
3. "…" menus on posts (9) and stories (22), with Follow beside the name (10).
4. Likers list (8).
5. Ask first: Not interested (11), comment delete (13), translations (20), own posts/stories (21, 24, 25), poll results (27).

Probed on 3 December 2026: the home and profile queries carry `usertags` (per carousel item, `position` as fractions), `location`, `accessibility_caption`, `is_paid_partnership`, `latest_reel_media`, `is_verified`, `play_count`; the comments endpoint has `is_pinned` and `is_liked_by_media_owner`. Instagram's likes list is the saved query PolarisPostLikedByListDialogQuery (`media_id`), one page of likers.

✅ marks gaps filled. Each remaining "Field?" gets a probe first, run by hand in the logged-in browser, recording which fields each view's response carries, before a PR builds on it.
