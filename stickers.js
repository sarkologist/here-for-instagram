// A story's clickable stickers (@mentions, locations, hashtags, links), from
// what Instagram sends with it, for stories.js to place over the story.
Object.assign(Sinsta, (() => {
  'use strict';

  // Clickable stickers: what each points to and where it sits, as fractions
  // of the media (x, y are its centre; rotation is in turns), largest first
  // so smaller ones lying on top stay clickable.
  function stickersOf(it) {
    const out = [];
    const add = (stickers, target) => {
      for (const s of stickers || []) {
        const t = s && s.width && s.height && !placeholder(s) && target(s);
        if (t) out.push({ ...t, x: s.x, y: s.y, w: s.width, h: s.height, rot: s.rotation || 0 });
      }
    };
    const mention = (username) => username && { href: `/${username}/`, title: `@${username}` };
    add(it.story_bloks_stickers, (s) => {
      const data = s.bloks_sticker && s.bloks_sticker.sticker_data;
      return data && data.ig_mention && mention(data.ig_mention.username);
    });
    add(it.reel_mentions, (s) => s.user && mention(s.user.username));
    add(it.story_locations, (s) => s.location && s.location.pk
      && { href: `/explore/locations/${s.location.pk}/`, title: 'Open location' });
    add(it.story_hashtags, (s) => s.hashtag && s.hashtag.name
      && { href: `/explore/tags/${encodeURIComponent(s.hashtag.name)}/`, title: `#${s.hashtag.name}` });
    add(it.story_link_stickers, (s) => s.story_link && /^https:\/\//.test(s.story_link.url)
      && { href: s.story_link.url, title: linkTarget(s.story_link.url), external: true });
    return out.sort((a, b) => b.w * b.h - a.w * a.h);
  }

  // Shared posts, and the mention of their author, are placed at the middle
  // quarter whatever their real size: as a clickable area they would swallow
  // taps meant to advance, so they get links in the header instead.
  function placeholder(s) {
    return s.x === 0.5 && s.y === 0.5 && s.width === 0.5 && s.height === 0.5;
  }

  // Link stickers go through Instagram's redirect; show where they lead.
  function linkTarget(url) {
    try {
      const u = new URL(url);
      const real = u.hostname === 'l.instagram.com' ? u.searchParams.get('u') : url;
      return real ? new URL(real).hostname.replace(/^www\./, '') : url;
    } catch (_) {
      return url;
    }
  }

  return { stickersOf, stickerPlaceholder: placeholder };
})());
