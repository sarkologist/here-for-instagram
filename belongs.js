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
  if (view === 'following' || view === 'favorites') return !!Sinsta.feedAuthor(view, it);
  if (view !== 'algo') return true;
  const followed = Sinsta.home && Sinsta.home.followed;
  const now = (u) => followed && followed.get(u.username) === true;
  return it.following === false && !now(it) && !(it.coauthors || []).some(now);
};

// The author who puts this post in Following or Favourites. One person at
// a time uses the same choice for the row and when leaving the player.
// Owner first if several qualify, so each post appears just once.
Sinsta.feedAuthor = (view, it) => {
  'use strict';

  const h = Sinsta.home || null; // content.js's: favourites, follows
  const now = (u) => h && h.followed ? h.followed.get(u) : undefined;
  const authors = [{ username: it.username, pic: it.pic, following: it.ownerFollowing }, ...(it.coauthors || [])];
  const favs = h ? h.favNames : new Set();
  if (view === 'following') {
    if (favs.has(it.username)) return null;
    const eligible = (u) => !favs.has(u.username);
    const follows = (u) => now(u.username) ?? u.following;
    const known = authors.find((u) => eligible(u) && follows(u));
    // Only fall back to an unknown author if the feed named no followed
    // author, even if that author has since been unfollowed.
    if (known || authors.some((u) => u.following)) return known;
    return authors.find((u) => eligible(u) && follows(u) == null);
  }
  // A favourite, unless taken out since. The owner of a post on its own is
  // taken to be one (Favourites has it); of a collab post, as the list
  // of favourites says, once known.
  const fav = (u, owner) => !(h && h.unfavved.has(u.username))
    && (favs.has(u.username) || (owner && (authors.length === 1 || !favs.size)));
  // Favourites implies a follow for the owner unless the card says otherwise.
  return authors.find((u, i) => (now(u.username) ?? (!i || u.following)) && fav(u, !i));
};
