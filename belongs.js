// Whether a post belongs in a view of feed.js's. Following leaves out favourites, who
// have their own view; Algo keeps only posts from accounts you don't follow
// (Instagram's suggestions). Ads go nowhere. An account followed or
// unfollowed from its profile card since the page loaded goes by that.
// A collab post is there for any of its authors: Following and Favourites
// keep it while one of them still qualifies, Algo drops it once you follow
// one. Following always leaves out a favourite's own posts.
Sinsta.belongs = (view, it) => {
  'use strict';

  if (it.ad) return false;
  const h = Sinsta.home || null; // content.js's: favourites, follows
  const now = (u) => h && h.followed ? h.followed.get(u) : undefined;
  const authors = [{ username: it.username, following: it.ownerFollowing }, ...(it.coauthors || [])];
  // A favourite, unless taken out since. The owner of a post on its own is
  // taken to be one (Favourites has it); of a collab post, as the list
  // of favourites says, once known.
  const favs = h ? h.favNames : new Set();
  const fav = (u, owner) => !(h && h.unfavved.has(u.username))
    && (favs.has(u.username) || (owner && (authors.length === 1 || !favs.size)));
  if (view === 'following') {
    if (favs.has(it.username)) return false;
    // If the feed names no followed author, the post may be here for
    // anyone whose follow status Instagram omitted.
    const unspecified = !authors.some((u) => u.following);
    const follows = (u) => now(u.username) ?? u.following ?? unspecified;
    return authors.some((u) => !favs.has(u.username) && follows(u));
  }
  // Favourites implies a follow for the owner unless the card says otherwise.
  if (view === 'favorites') return authors.some((u, i) => (now(u.username) ?? (!i || u.following)) && fav(u, !i));
  if (view === 'algo') return it.following === false && !authors.some((u) => now(u.username) === true);
  return true;
};
