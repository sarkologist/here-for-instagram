// Paste into the browser console on a profile with highlights to see
// whether the stories query the viewer uses answers for a highlight.
// Read-only: it asks for the first highlight's stories once and prints
// only what came back.
(async () => {
  const a = document.querySelector('a[href^="/stories/highlights/"]');
  if (!a) return console.log('no highlights on this page');
  const id = `highlight:${a.getAttribute('href').match(/highlights\/(\d+)/)[1]}`;
  const script = (re) => { for (const s of document.scripts) { const m = !s.src && s.textContent.match(re); if (m) return m[1]; } return null; };
  const token = (name) => script(new RegExp(`"${name}",\\[\\],\\{"token":"([^"]+)"`));
  const dtsg = token('DTSGInitialData');
  const lsd = token('LSD');
  const csrf = (document.cookie.match(/(?:^|; )csrftoken=([^;]+)/) || [])[1] || script(/"InstagramSecurityConfig",\[\],\{"csrf_token":"([^"]+)"/) || '';
  const variables = JSON.stringify({ media_id: null, reel_ids_arr: [id], __relay_internal__pv__PolarisCommunityNoteStoriesLabelEnabledrelayprovider: true });
  const res = await fetch('/api/graphql', {
    method: 'POST', credentials: 'include',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-csrftoken': csrf, 'x-ig-app-id': '936619743392459', 'x-fb-lsd': lsd },
    body: new URLSearchParams({ doc_id: '28739385832429456', variables, fb_dtsg: dtsg, lsd }).toString(),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) {}
  const reel = json && json.data && json.data.xdt_api__v1__feed__reels_media && json.data.xdt_api__v1__feed__reels_media.reels_media[0];
  console.log(id, '→', reel
    ? { id: reel.id, title: reel.title, owner: reel.user && reel.user.username, stories: reel.items.length, cover: !!(reel.cover_media && reel.cover_media.cropped_image_version) }
    : json ? JSON.stringify(json).slice(0, 200) : `HTTP ${res.status}, ${text.slice(0, 40)}`);
})();
