// A stand-in for instagram.com, in Playwright's Firefox, running the
// extension's content scripts. Every request is answered here, from made-up
// accounts; which account is logged in comes from the ds_user_id cookie, as
// on Instagram. Tests change `accounts` as they go.
//
// EXT_SRC=dir runs the scripts from dir instead (e.g. an older version).

import { before, after, afterEach } from 'node:test';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { connect, createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { firefox } from 'playwright';

const VIDEO = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/story.webm');
const SONG = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/song.webm');
const ROOT = resolve(process.env.EXT_SRC || join(dirname(fileURLToPath(import.meta.url)), '..'));
export const ORIGIN = 'https://www.instagram.com';
export const NOW = Math.floor(Date.now() / 1000);

// An account's stories: `watched` ones are seen up to their latest story.
export const reel = (id, username, { watched = false, ago = 3600 } = {}) => {
  const takenAt = NOW - ago;
  return {
    id, seen: watched ? takenAt : 0, latest_reel_media: takenAt,
    user: { pk: id, id, username, profile_pic_url: `${ORIGIN}/test/pic/${id}.jpg` },
    items: [{
      pk: `${id}001`, id: `${id}001`, taken_at: takenAt, media_type: 1, original_width: 1080, original_height: 1920,
      image_versions2: { candidates: [{ width: 1080, height: 1920, url: `${ORIGIN}/test/pic/${id}001.jpg` }] },
    }],
  };
};

// One of an account's highlights: `n` old stories, the id "highlight:<id>".
export const highlight = (id, username, title, n = 2) => {
  const user = Object.values(accounts).flatMap((a) => a.tray).find((r) => r.user.username === username)?.user
    || { pk: `u-${username}`, id: `u-${username}`, username, profile_pic_url: `${ORIGIN}/test/pic/${username}.jpg` };
  return {
    id: `highlight:${id}`, title, seen: null, latest_reel_media: null, user,
    cover_media: { cropped_image_version: { url: `${ORIGIN}/test/pic/cover-${id}.jpg` } },
    items: Array.from({ length: n }, (_, i) => ({
      pk: `${id}0${i + 1}`, id: `${id}0${i + 1}`, taken_at: NOW - 86400 * 30 + i * 60, media_type: 1, original_width: 1080, original_height: 1920,
      can_reply: true,
      image_versions2: { candidates: [{ width: 1080, height: 1920, url: `${ORIGIN}/test/pic/${id}0${i + 1}.jpg` }] },
    })),
  };
};

// An account whose one story is a 4-second video.
export const videoReel = (id, username) => {
  const r = reel(id, username, { ago: 300 });
  Object.assign(r.items[0], { media_type: 2, video_versions: [{ width: 90, height: 160, url: `${ORIGIN}/test/vid/story-${id}.mp4` }] });
  return r;
};

// A post as Instagram's feed query returns it. `following`: whether you
// follow its author (null: the feed doesn't say). `song`: the title of the
// song it plays, which, as on Instagram, the feed query leaves out and the
// post's own page (`posts`, by pk) has: 1s to 3s of a 4-second file.
// `coauthors`: a collab post's other authors, { username, following }, listed
// with the owner listed first among them (which the extension leaves out).
// `tags`: per photo, the people tagged in it, as [{ username, x, y }].
// `comments`: its comments, as Instagram's comments endpoint sends them.
let pks = 1000;
export const songs = {};
// The ids of the accounts in the stories trays (see reset), which their posts
// carry too.
const TRAY_IDS = { alice: '1', carol: '2', fav_of_a: '3', dave: '4', fav_of_b: '5', late_fav: '6' };
export const media = (code, username, { following = true, ago = 3600, slides = 1, video = false, caption = '', song = null, saved = false, inCollections = null, coauthors = [], tags = [], comments = null, size = [1080, 1350] } = {}) => {
  const pk = String(pks++);
  const user = (name, follows) => ({
    pk: TRAY_IDS[name] || `u-${name}`, username: name, profile_pic_url: `${ORIGIN}/test/pic/${name}.jpg`,
    ...(follows == null ? {} : { friendship_status: { following: follows } }),
  });
  if (song) {
    songs[pk] = {
      music_info: {
        music_asset_info: { title: song, display_artist: 'Band', progressive_download_url: `${ORIGIN}/test/aud/${code}.m4a` },
        music_consumption_info: { audio_asset_start_time_in_ms: 1000, overlap_duration_in_ms: 2000, should_mute_audio: false },
      },
    };
  }
  if (comments) commentsOf[pk] = comments;
  const usertags = (n) => (tags[n] && tags[n].length
    ? { usertags: { in: tags[n].map((t) => ({ position: [t.x, t.y], user: { pk: `u-${t.username}`, username: t.username } })) } }
    : {});
  const pic = (n) => ({
    original_width: size[0], original_height: size[1], ...usertags(n),
    image_versions2: { candidates: [{ width: size[0], height: size[1], url: `${ORIGIN}/test/pic/${code}-${n}.jpg` }] },
    ...(video ? { video_versions: [{ url: `${ORIGIN}/test/vid/${code}.mp4` }] } : {}),
  });
  return allMedia[pk] = {
    pk, id: `${pk}_1`, code, taken_at: NOW - ago, product_type: video ? 'clips' : slides > 1 ? 'carousel_container' : 'feed',
    user: user(username, following),
    ...(coauthors.length ? { coauthor_producers: [user(username, following), ...coauthors.map((u) => user(u.username, u.following))] } : {}),
    like_count: 12, comment_count: 3, caption: caption ? { text: caption } : null, has_viewer_saved: saved,
    ...(inCollections ? { saved_collection_ids: inCollections } : {}),
    ...pic(0),
    ...(slides > 1 ? { carousel_media: Array.from({ length: slides }, (_, i) => pic(i)) } : {}),
  };
};
const allMedia = {}; // by pk, for the post's own page
export const commentsOf = {}; // by pk
// A post as the home feeds send it: each author says whether you made them a
// favourite.
const withFavs = (acc, m) => {
  const fav = (u) => u && { ...u, friendship_status: { ...(u.friendship_status || {}), is_feed_favorite: acc.favourites.includes(u.pk) } };
  return { ...m, user: fav(m.user), ...(m.coauthor_producers ? { coauthor_producers: m.coauthor_producers.map(fav) } : {}) };
};
// The pk a code spells (as Instagram's codes are their pks in base 64).
const codePk = (code) => {
  const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let pk = 0n;
  for (const c of code.slice(0, 11)) pk = pk * 64n + BigInt(ABC.indexOf(c));
  return String(pk);
};
// A post as a profile's Reels, Reposts and Tagged tabs send it: its videos
// without their files, and (`caption` false, as on Reels) no caption.
export const lite = (m, { caption = true } = {}) => {
  const strip = (o) => {
    const { video_versions, ...rest } = o;
    return video_versions ? { ...rest, media_type: 2 } : rest;
  };
  const out = strip(m);
  if (out.carousel_media) out.carousel_media = out.carousel_media.map(strip);
  if (!caption) delete out.caption;
  return out;
};
export const ad = (m) => ({ ad: true, media: m });
// A suggested post, as the home feed sends it.
export const suggested = (m) => ({ explore_story: { media: m } });

// What Instagram tells each logged-in account: its stories tray (less the
// accounts in `cut`, by id, which have stories all the same), its
// favourites (by user id: Instagram says so with each of their posts in the
// home feeds, and on their profile card, but lists them nowhere), its home
// feeds (`feeds[variant]`: edges, newest first; null makes the query fail;
// Favourites, unset, has a post by each favourite in the tray), Explore's grid (`explore`: media, or
// { ad: media }; null fails) and search results (`search[query]`: media;
// missing fails), and saved posts (`saved['']`: media; `saved[id]`: a
// collection's; missing fails; `savedBare`: every page has no posts, but says
// there are more; `saveFails`: saving, unsaving and changing collections do,
// or those of them listed;
// `savedNative`: what Instagram's page for All posts shows
// instead of its grid, see NO_GRID). `searchCalls`: the variables of each search query.
export const accounts = {};
// As freshContext's storage: each account's favourites list, already started
// (see favourites.js).
export const FAVS = {
  'sinsta-favourites-by-account': { 111: { 3: 'fav_of_a' }, 222: { 5: 'fav_of_b' } },
  'sinsta-favourites-started': { 111: { posts: 150 }, 222: { posts: 150 } },
};
export const songLookups = []; // pks of the posts asked for their song
// Saving: { doc, input } of each save, unsave, add-to-collection and
// new-collection mutation, in order.
export const saveCalls = [];
export const searchCalls = [];
export const tabCalls = []; // { kind, more, vars } of each profile tab query
const PROFILE_TAB_DOCS = {
  '30033462306341888': ['reels', false], '29174105612283268': ['reels', true],
  '29526776690267830': ['reposts', false], '29382351751449718': ['reposts', true],
  '29179217291735675': ['tagged', false], '28828779876794122': ['tagged', true],
};
export const queryLog = [];
export const requestLog = []; // every request to Instagram's API: { path, at }
// Following: { kind: 'follow' | 'unfollow', id } of each mutation, and
// whom each account follows now, by user id, where that changed.
export const followCalls = [];
const FOLLOW_DOCS = { '30480713304862233': 'follow', '25174972798866458': 'unfollow' };
const SAVE_DOCS = {
  '27365486596441074': 'save', '27371251859134880': 'unsave', '39663440886576281': 'add', '28735296319489844': 'remove', '27305499509043563': 'new',
};
// Who has seen each of your own stories (by pk): { username, liked, reply }.
export const storyViewers = {};
// Sending to DMs: { kind: 'story' | 'post', data, send } of each share
// mutation, and { kind: 'text', vars } of each text message. Whom an account
// can send to is its `shareTo` (shareUser, shareGroup), those with `recent`
// listed before any search, and the first `shareListFails` asks for that
// list or a search fail; a share to an id in `sendFails` fails, as does a
// text to one in `textFails`, and each answer waits `sendDelay` ms.
export const sendCalls = [];
const SEND_DOCS = { '29148462828171666': 'story', '29164221929874709': 'post' };
const SHARE_LIST_DOCS = { '36651079954537487': 'recent', '27644281435195796': 'search' };
export const shareUser = (pk, username, { recent = true } = {}) => ({
  __typename: 'ShareSheetUser', recent, pk, share_sheet_item_id: pk, username, full_name: username.toUpperCase(),
  profile_pic_url: `${ORIGIN}/test/pic/${pk}.jpg`, is_verified: false, friendship_status: { reachability_status: 0 },
});
export const shareGroup = (id, title, members) => ({
  __typename: 'ShareSheetThread', recent: true, thread_id: id, share_sheet_item_id: id, thread_title: title,
  users: members.map((m) => ({ profile_pic_url: `${ORIGIN}/test/pic/${m}.jpg` })), thread_image_url: null,
});
function reset() {
  songLookups.length = 0;
  saveCalls.length = 0;
  searchCalls.length = 0;
  tabCalls.length = 0;
  queryLog.length = 0;
  requestLog.length = 0;
  followCalls.length = 0;
  sendCalls.length = 0;
  for (const k of Object.keys(storyViewers)) delete storyViewers[k];
  for (const k of Object.keys(accounts)) delete accounts[k];
  accounts['111'] = {
    tray: [reel('1', 'alice', { watched: true }), reel('2', 'carol', { ago: 600 }), reel('3', 'fav_of_a', { ago: 900 })],
    favourites: ['3'],
    feeds: { following: null, favorites: undefined, home: null },
    explore: null,
    collections: [{ id: 'c1', name: 'trips' }, { id: 'c2', name: 'recipes' }],
  };
  accounts['222'] = {
    tray: [reel('4', 'dave'), reel('5', 'fav_of_b', { ago: 1200 })],
    favourites: ['5'],
    feeds: { following: null, favorites: undefined, home: null },
  };
}

// The content scripts and styles, in the order the manifest has Firefox load them.
const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
const CONTENT = manifest.content_scripts[0];
const guard = new URL('observer-guard.js', import.meta.url);
const SCRIPTS = CONTENT.js.map((f) => `<script src="/test/ext/${f}"></script>`).join('');
const STYLES = CONTENT.css.map((f) => `<link rel="stylesheet" href="/test/ext/${f}">`).join('\n');

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>Instagram</title>
<script>window.__tokens = ['"DTSGInitialData",[],{"token":"t-dtsg"}', '"LSD",[],{"token":"t-lsd"}', '"device_id":"t-device"', '"RelayAPIConfigDefaults",[],{"accessToken":"","actorID":"17841400000000001"', '"InstagramSecurityConfig",[],{"csrf_token":"t-csrf"'];</script>
${STYLES}
${SCRIPTS}
</head><body><nav><div>${['Home', 'Reels', 'Search', 'Messages', 'Notifications', 'Create']
  .map((n) => `<div><span><a href="${{ Home: '/', Reels: '/reels/', Search: '/explore/' }[n] || `/${n.toLowerCase()}/`}"><svg aria-label="${n}"></svg>${n}</a></span></div>`).join('')}
<div><a href="/me/"><div><img src="/test/pic/me.jpg"></div><div class="label" style="display: none; opacity: 0;"><span>Profile</span></div></a></div></div></nav>
<main><div><div class="col"><article><a href="/p/Dtest0001/">post</a></article></div></div></main></body></html>`;

// A post's own page, as Instagram renders it.
const POST = PAGE.replace(/<main>.*<\/main>/, '<main><div class="ig-post"><article><img alt=""></article></div></main>');

// Instagram's own story viewer.
const STORY = PAGE.replace(/<main>.*<\/main>/, '<section class="ig-stories"><div>a story</div></section>');

// A profile, as Instagram renders it: the header, where the picture is a
// button, not a link; the tabs (Posts on /<name>/, Reels, Tagged); and the
// Posts grid; between the header and the tabs, the account's highlights
// (`highlights[username]`). Clicks that reach the page are counted, as
// Instagram's own handler.
const PROFILE = (id, username, tab = '', highlights = []) => PAGE.replace('<title>Instagram</title>', `<title>${username} (@${username}) • Instagram photos and videos</title>`).replace(/<main>.*<\/main>/, `<script>window.__igClicks = 0; // "profile_id":"${id}"
document.addEventListener('click', (e) => { if (e.target.closest('[role=button]')) window.__igClicks++; });</script>
<main><div class="profile"><header><section><div role="button" tabindex="0"><span role="link" tabindex="-1">
<img alt="${username}'s profile picture" src="/test/pic/${id}.jpg"></span></div></section></header>
<ul class="highlights">${highlights.map((h) => `<li><div><a aria-label="View ${h.title} highlight" href="/stories/${h.id.replace(':', 's/')}/" role="link">
<div role="button"><img alt="${username}'s highlight story picture" src="/test/pic/cover-${h.id.slice(10)}.jpg"></div><span>${h.title}</span></a></div></li>`).join('')}</ul>
<div class="tabs">${['', 'reels/', 'reposts/', 'tagged/'].map((t) => `<a role="link" aria-selected="${t === tab}" href="/${username}/${t}">${t || 'posts'}</a>`).join('')}</div>
<div class="grid"><div><a href="/p/Pnative${tab ? '-' + tab.slice(0, -1) : ''}/"><img alt=""></a></div></div></div></main>`);
// Explore, as Instagram renders it: a search box above its grid. Focusing
// the box turns the page into search results, with a Back button beside
// the box, which turns it back.
const EXPLORE = PAGE.replace(/<main>.*<\/main>/, `<style>nav { position: fixed; top: 0; left: 0; width: 72px; overflow: hidden; }
main { margin-left: 72px; }</style>
<main><div>
<div class="search"><div><span class="back"></span><input type="text" placeholder="Search" aria-label="Search input"></div></div>
<div class="results" style="height: 3000px"><a href="/p/Dnative1/"><img alt=""></a></div></div>
<script>
const row = document.querySelector('.search > div');
const results = document.querySelector('.results');
row.querySelector('input').addEventListener('focus', () => {
  row.querySelector('.back').innerHTML = '<div role="button"><svg aria-label="Back"></svg></div>';
  results.innerHTML = '<div class="recent">Recent</div>';
});
row.querySelector('.back').addEventListener('click', () => {
  row.querySelector('.back').replaceChildren();
  row.querySelector('input').value = '';
  results.innerHTML = '<a href="/p/Dnative1/"><img alt=""></a>';
});
</script></main>`);

// Search results (/explore/search/keyword/?q=), as Instagram renders them:
// in a narrow column, the query as a heading (for "cats", a heading that
// isn't the query), then, in a box that clips, its grid and a loader.
const SEARCH = (q) => PAGE.replace(/<main>.*<\/main>/, `<main><div class="serp" style="max-width: 600px; margin: 0 auto; padding: 0 20px">
<div class="head"><span>${q === 'cats' ? 'Top results' : q.replace(/[<&]/g, '')}</span></div>
<div class="results" style="overflow-x: hidden"><div class="grid"><div><a href="/p/Snative/"><img alt=""></a></div>
<div><a href="/p/Snative2/"><img alt=""></a></div></div><div class="loader"></div></div>
</div></main>`);

// Your saved posts (/me/saved/all-posts/) or a collection of them
// (/me/saved/<name>/<id>/), as Instagram renders them: in a narrow column, a
// link back to your collections, a row with the name, then the grid, or,
// with nothing saved, a note saying so. /me/saved/ lists the collections,
// its link to itself being the profile's selected tab.
const SAVED = (name, empty) => PAGE.replace(/<main>.*<\/main>/, `<main><div class="saved" style="max-width: 600px; margin: 0 auto; padding: 0 20px">
<div><a href="/me/saved/"><div><svg aria-label="Back"></svg><div><span>Saved</span></div></div></a></div>
<div class="head"><div><span>${name}</span></div><div></div></div>
${empty ? '<div class="none"><h1>Start saving</h1></div>' : '<div class="grid"><div><a href="/p/Vnative/"><img alt=""></a></div></div>'}
</div></main>`);
// That page when Instagram can't show its grid: its note, as if nothing were
// saved; still loading, for good, with its link back or without; that link
// alone; or nothing at all.
const NO_GRID = {
  empty: () => SAVED('All posts', true),
  loading: () => PAGE.replace(/<main>.*<\/main>/, '<main><div><div><svg aria-label="Loading..."></svg></div></div></main>'),
  blank: () => PAGE.replace(/<main>.*<\/main>/, '<main></main>'),
  linkLoading: () => SAVED('', false).replace(/<div class="head">[\s\S]*(?=<\/div><\/main>)/, '<div><svg aria-label="Loading..."><title>Loading...</title></svg></div>'),
  link: () => SAVED('', false).replace(/<div class="head">[\s\S]*(?=<\/div><\/main>)/, ''),
};
const COLLECTIONS = (list) => PAGE.replace(/<main>.*<\/main>/, `<main><div class="profile"><header><section>me</section></header>
<div class="tabs"><a role="link" aria-selected="false" href="/me/">posts</a><a role="link" aria-selected="true" href="/me/saved/">saved</a><a role="link" aria-selected="false" href="/me/tagged/">tagged</a></div>
<div class="collections"><a href="/me/saved/all-posts/">All posts</a>${list.map((c) => `<a href="/me/saved/${c.name}/${c.id}/">${c.name}</a>`).join('')}</div></div></main>`);

// Profiles there are pages for: alice and carol have stories, nostory doesn't.
// What their Posts tabs hold is up to each account (`posts`).
const PROFILES = { alice: '1', carol: '2', nostory: '9' };

let browser;
let context;
export let page;

// An exception in the extension's scripts fails a test, even when what the
// test looks at still came out right: the one it was thrown in or, if it came
// from async work a test left running, the next one to end (or, after a
// file's last test, the file). Not seen when the extension is installed:
// Playwright tells of the page's own exceptions only.
const pageErrors = [];
const checkPageErrors = (where) => {
  const errors = pageErrors.splice(0);
  if (errors.length) throw new Error(`page error, ${where}: ${errors[0].stack || errors[0]}`);
};
afterEach(() => checkPageErrors('in this test or left over from the one before'));

// Media plays at volume 0: the stories, reels and songs the tests play
// would otherwise be heard. Pages still see unmuted media at full volume.
const SILENT = { 'media.volume_scale': '0.0' };

before(async () => {
  browser = await firefox.launch({ firefoxUserPrefs: SILENT });
});
// Requests still being answered when a page goes are dropped, not errors:
// their route callbacks would fail after the test ended. The page's and the
// context's go at once: as the page's go, Playwright lets its requests in
// flight through itself, also those that have gone on to the context's
// callback, whose `fulfill` then fails with "Route is already handled!".
// Offline first, so that those let through fail instead of reaching Instagram.
const quiet = async () => {
  if (!context) return;
  await context.setOffline(true);
  await Promise.all([page, context].map((x) => x && x.unrouteAll({ behavior: 'ignoreErrors' })));
};
after(async () => {
  await quiet();
  if (context && installed) await context.close(); // (it has a browser of its own)
  if (browser) await browser.close();
  if (addonPath) rmSync(addonPath, { recursive: true });
  checkPageErrors("after this file's last test");
});

// A page init script cannot wrap an installed extension's observers.
// Prepend the same guard to the test copy only.
let addonPath;
function guardedAddon() {
  if (!addonPath) {
    addonPath = mkdtempSync(join(tmpdir(), 'sinsta-guard-'));
    const copy = structuredClone(manifest);
    for (const file of [...Object.values(copy.icons), ...copy.background.scripts, ...CONTENT.js, ...CONTENT.css]) {
      copyFileSync(join(ROOT, file), join(addonPath, file));
    }
    copy.content_scripts[0].js.unshift('observer-guard.js');
    copyFileSync(guard, join(addonPath, 'observer-guard.js'));
    writeFileSync(join(addonPath, 'manifest.json'), JSON.stringify(copy));
  }
  return addonPath;
}

// Installs the extension as about:debugging's "Load Temporary Add-on" does,
// over Firefox's remote debugging protocol: JSON packets, each after its
// length and a colon.
let installedPort = 0;
async function withAddons(port, fn) {
  let socket;
  for (let tries = 40; !socket; tries--) {
    socket = await new Promise((done, failed) => {
      const s = connect(port, '127.0.0.1', () => done(s)).on('error', (e) => (tries ? setTimeout(done, 250) : failed(e)));
    });
  }
  let buffer = Buffer.alloc(0);
  const ask = (packet, answers) => new Promise((done, failed) => {
    const fail = () => failed(new Error(`Firefox didn't answer ${packet.type}`));
    socket.once('close', fail).setTimeout(20000, fail);
    const read = (data) => {
      buffer = Buffer.concat([buffer, data]);
      for (let at; (at = buffer.indexOf(':')) > 0 && buffer.length > at + Number(buffer.subarray(0, at));) {
        const end = at + 1 + Number(buffer.subarray(0, at));
        const answer = JSON.parse(buffer.subarray(at + 1, end));
        buffer = buffer.subarray(end);
        if (answers(answer)) {
          socket.off('data', read).off('close', fail).setTimeout(0);
          done(answer);
        }
      }
    };
    socket.on('data', read);
    const text = JSON.stringify(packet);
    socket.write(`${Buffer.byteLength(text)}:${text}`);
  });
  try {
    const { addonsActor } = await ask({ to: 'root', type: 'getRoot' }, (a) => a.addonsActor);
    return await fn(ask, addonsActor);
  } finally {
    socket.end();
  }
}
async function installAddon(port) {
  const got = await withAddons(port, (ask, addonsActor) =>
    ask({ to: addonsActor, type: 'installTemporaryAddon', addonPath: guardedAddon() }, (a) => a.from === addonsActor));
  if (got.error || !got.addon) throw new Error(`the extension didn't install: ${JSON.stringify(got)}`);
}
// Unloading the temporary extension clears its own storage, as Firefox does
// for any uninstall; loading it again gives it the same ID and storage area.
export async function unloadExtension() {
  if (!installed || !installedPort) throw new Error('no installed extension to unload');
  const got = await withAddons(installedPort, (ask, addonsActor) =>
    ask({ to: addonsActor, type: 'uninstallAddon', addonId: manifest.browser_specific_settings.gecko.id }, (a) => a.from === addonsActor));
  if (got.error) throw new Error(`the extension didn't unload: ${JSON.stringify(got)}`);
}
export function loadExtension() {
  if (!installed || !installedPort) throw new Error('no installed browser profile to load the extension into');
  return installAddon(installedPort);
}

const freePort = () => new Promise((done) => {
  const s = createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address();
    s.close(() => done(port));
  });
});

// A new browser profile. `storage`: localStorage to start with (the
// extension's own storage falls back to it outside an extension).
// `asInstalled`: with the extension installed, rather than its scripts and
// styles put in the page: they run apart from the page's own, with the
// extension's storage for what it keeps there (the settings still live in
// the page's localStorage, so `storage` reaches them).
let installed = false;
export async function freshContext(storage = {}, { asInstalled = false } = {}) {
  if (context) {
    await quiet();
    await context.close();
  }
  reset();
  installed = asInstalled;
  const viewport = { width: 1280, height: 900 };
  if (installed) {
    const port = await freePort();
    installedPort = port;
    context = await firefox.launchPersistentContext('', {
      viewport, args: ['-start-debugger-server', String(port)],
      proxy: { server: 'http://127.0.0.1:1' }, // nothing there: offline doesn't stop an installed extension's requests, and none may reach Instagram
      firefoxUserPrefs: { ...SILENT, 'devtools.debugger.remote-enabled': true, 'devtools.debugger.prompt-connection': false, 'devtools.chrome.enabled': true, 'network.proxy.failover_direct': false },
    });
    await installAddon(port);
  } else {
    installedPort = 0;
    context = await browser.newContext({ viewport });
  }
  await context.addInitScript({ content: readFileSync(guard, 'utf8') });
  await context.addInitScript((s) => {
    window.addEventListener('test-observer-loop', (e) => { throw new Error(e.detail); });
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
  }, storage);
  page = await newTab();
  await context.route(`${ORIGIN}/**`, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const me = ((await req.allHeaders()).cookie || '').match(/(?:^|; )ds_user_id=(\d+)/)?.[1];
    const acc = accounts[me];
    const json = (body) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/' || /^\/reels\//.test(path)) return route.fulfill({ contentType: 'text/html', body: PAGE });
    if (/^\/(?:[\w.]+\/)?(?:p|reel)\/[\w-]+\/$/.test(path)) return route.fulfill({ contentType: 'text/html', body: POST });
    if (/^\/stories\//.test(path)) return route.fulfill({ contentType: 'text/html', body: STORY });
    if (path === '/explore/') return route.fulfill({ contentType: 'text/html', body: EXPLORE });
    if (path === '/explore/search/keyword/') return route.fulfill({ contentType: 'text/html', body: SEARCH(new URL(req.url()).searchParams.get('q') || '') });
    const profile = path.match(/^\/([\w.]+)\/((?:reels|reposts|tagged)\/)?$/);
    if (profile && PROFILES[profile[1]]) return route.fulfill({ contentType: 'text/html', body: PROFILE(PROFILES[profile[1]], profile[1], profile[2] || '', (acc && acc.highlights && acc.highlights[profile[1]]) || []) });
    if (path === '/me/saved/') return route.fulfill({ contentType: 'text/html', body: COLLECTIONS((acc && acc.collections) || []) });
    if (path === '/me/saved/audio/') return route.fulfill({ contentType: 'text/html', body: SAVED('Audio', false) });
    const savedAt = path.match(/^\/me\/saved\/(?:all-posts|([\w-]+)\/(\d+))\/$/);
    const called = savedAt && acc && (acc.collections || []).find((c) => c.id === savedAt[2]);
    if (savedAt && !savedAt[2] && acc && acc.savedNative) return route.fulfill({ contentType: 'text/html', body: NO_GRID[acc.savedNative]() });
    if (savedAt) return route.fulfill({ contentType: 'text/html', body: SAVED((called && called.name) || savedAt[1] || 'All posts', !((acc && acc.saved && acc.saved[savedAt[2] || '']) || [{}]).length) });
    const ext = path.match(/^\/test\/ext\/([\w.]+)$/);
    if (ext && installed) return route.fulfill({ body: '' });
    if (ext) return route.fulfill({ contentType: ext[1].endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(join(ROOT, ext[1])) });
    // Every video is the same 4 seconds (VP9: Playwright's Firefox has no H.264).
    if (path.startsWith('/test/vid/')) return route.fulfill({ contentType: 'video/webm', body: readFileSync(VIDEO) });
    // Every song the same 4 seconds of a tone.
    if (path.startsWith('/test/aud/')) return route.fulfill({ contentType: 'audio/webm', body: readFileSync(SONG) });
    if (/^\/(api|graphql)\//.test(path)) requestLog.push({ path, at: Date.now() });
    if (!acc) return route.fulfill({ status: 401, body: '' });
    const info = path.match(/^\/api\/v1\/media\/(\d+)\/info\/$/);
    if (info) {
      songLookups.push(info[1]);
      // By pk, or by the pk its code spells (as a link to it asks).
      const m = allMedia[info[1]] || Object.values(allMedia).find((x) => codePk(x.code) === info[1]);
      if (!m) return json({ items: [] });
      return json({ items: [{ media_type: 1, ...m, pk: info[1], music_metadata: songs[m.pk] || null }] });
    }
    const thread = path.match(/^\/api\/v1\/media\/(\d+)\/comments\/$/);
    if (thread) return json({ comments: commentsOf[thread[1]] || [], has_more_comments: false, status: 'ok' });
    if (path === '/api/v1/feed/reels_tray/') {
      // `trayGate` (a promise, when set) lets its answer through.
      if (acc.trayGate) await acc.trayGate;
      return json({ tray: acc.tray.filter((r) => !(acc.cut || []).includes(r.id)) });
    }
    const seenBy = path.match(/^\/api\/v1\/media\/(\d+)\/list_reel_media_viewer\/$/);
    if (seenBy) {
      // Pages of 20, max_id being the index to start at.
      const all = storyViewers[seenBy[1]] || [];
      const start = Number(new URL(req.url()).searchParams.get('max_id') || 0);
      const more = start + 20 < all.length;
      return json({
        total_viewer_count: all.length,
        next_max_id: more ? String(start + 20) : null,
        viewers: all.slice(start, start + 20).map((v) => ({
          user: { pk: `u-${v.username}`, username: v.username, full_name: v.username.toUpperCase(), profile_pic_url: `${ORIGIN}/test/pic/${v.username}.jpg` },
          has_liked: !!v.liked, reply_text: v.reply || '',
        })),
      });
    }
    const savedOf = path.match(/^\/api\/v1\/feed\/(?:saved|collection\/(\d+))\/posts\/$/);
    if (savedOf) {
      // Pages of 12, max_id being the index to start at, once `savedGate`
      // (a promise, when set) lets them through.
      if (acc.savedGate) await acc.savedGate;
      const all = acc.saved && acc.saved[savedOf[1] || ''];
      if (!all) return route.fulfill({ status: 500, body: '' });
      const start = Number(new URL(req.url()).searchParams.get('max_id') || 0);
      if (acc.savedBare) return json({ items: [], more_available: true, next_max_id: String(start + 12), status: 'ok' });
      const more = start + 12 < all.length;
      return json({ items: all.slice(start, start + 12).map((m) => ({ media: m })), more_available: more, ...(more ? { next_max_id: String(start + 12) } : {}), status: 'ok' });
    }
    if (path === '/api/v1/discover/topical_explore/') {
      if (!acc.explore) return route.fulfill({ status: 404, body: '' });
      // Pages of 6. The next request must pass back the cursor and token.
      const q = new URL(req.url()).searchParams;
      const n = Number(q.get('max_id') || 0);
      if (q.get('module') !== 'explore_popular' || q.get('is_nonpersonalized_explore') !== 'false'
        || q.get('is_prefetch') !== 'false' || (n && q.get('session_paging_token') !== `explore-page-${n}`)) {
        return route.fulfill({ status: 400, body: '' });
      }
      const posts = acc.explore.slice(n * 6, n * 6 + 6);
      const more = (n + 1) * 6 < acc.explore.length;
      const sections = [posts.slice(0, 3), posts.slice(3)].filter((p) => p.length).map((p, i) => {
        const items = p.map((m) => (m.ad ? { ...m.ad, ad_id: '1' } : m));
        return i === 0
          ? { layout_type: 'media_grid', layout_content: { medias: items.map((media) => ({ media })) } }
          : { layout_type: 'one_by_two_left', layout_content: { one_by_two_item: { clips: { items: [{ media: items.at(-1) }] } }, fill_items: items.slice(0, -1) } };
      });
      return json({ sectional_items: sections, more_available: more, max_id: more ? String(n + 1) : null, session_paging_token: `explore-page-${n + 1}` });
    }
    // Every query asked, as { path, doc, vars } (`blocked`: the session's
    // queries all get Instagram's "Page not found" page).
    if (path === '/api/graphql' || path === '/graphql/query') {
      const form = new URLSearchParams(req.postData() || '');
      let vars = null;
      try { vars = JSON.parse(form.get('variables')); } catch (_) {}
      queryLog.push({ path, doc: form.get('doc_id'), vars, at: Date.now() });
      if (acc && acc.blocked) return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><html><title>Page Not Found • Instagram</title></html>' });
    }
    // Without the CSRF token (`requireCsrf`), Instagram answers queries with
    // its "Page not found" page. The page holds the token in its security
    // config; the cookie scripts can read may be missing.
    if (path === '/graphql/query' && acc.requireCsrf && (await req.allHeaders())['x-csrftoken'] !== 't-csrf') {
      return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><html><title>Page Not Found • Instagram</title></html>' });
    }
    if (path === '/api/graphql' || path === '/graphql/query') {
      const form = new URLSearchParams(req.postData() || '');
      const vars = JSON.parse(form.get('variables') || '{}');
      const fkind = FOLLOW_DOCS[form.get('doc_id')];
      if (fkind) {
        followCalls.push({ kind: fkind, id: vars.target_user_id });
        acc.follows = { ...acc.follows, [vars.target_user_id]: fkind === 'follow' };
        return json({ data: { [`xdt_${fkind}`]: { friendship_status: { following: fkind === 'follow', outgoing_request: false } } } });
      }
      const listing = SHARE_LIST_DOCS[form.get('doc_id')];
      if (listing) {
        if (acc.shareListFails > 0) {
          acc.shareListFails--;
          return json({ data: null, errors: [{ message: 'failed' }] });
        }
        const all = acc.shareTo || [];
        if (listing === 'recent') return json({ data: { get_paginated_share_sheet_ranked_items: { ranked_items: all.filter((r) => r.recent) } } });
        const q = String(vars.search_text).toLowerCase();
        const users = all.filter((r) => r.username && r.username.includes(q));
        return json({ data: { xfb_combinedIGSearchQuery: { search_messenger_contact_v2: users, search_thread_metadata_v2: [] } } });
      }
      if (form.get('doc_id') === '28737274835943013') {
        sendCalls.push({ kind: 'text', vars });
        if (acc.sendDelay) await new Promise((r) => setTimeout(r, acc.sendDelay));
        const to = vars.ig_thread_igid || vars.recipient_igids[0];
        const field = 'xig_direct_text_send_with_slide_messaging_response';
        if ((acc.textFails || []).includes(to)) return json({ data: { [field]: null }, errors: [{ message: 'failed' }] });
        return json({ data: { [field]: { message_id: `m-${sendCalls.length}`, timestamp_ms: '1' } } });
      }
      const sendKind = SEND_DOCS[form.get('doc_id')];
      if (sendKind) {
        sendCalls.push({ kind: sendKind, data: vars.data, send: vars.send_data });
        if (acc.sendDelay) await new Promise((r) => setTimeout(r, acc.sendDelay));
        const to = vars.send_data.thread_id || JSON.parse(vars.send_data.recipient_users)[0];
        const field = sendKind === 'story' ? 'direct_story_share_with_slide_message_response' : 'direct_media_share_with_slide_message_response';
        if ((acc.sendFails || []).includes(to)) return json({ data: { [field]: null }, errors: [{ message: 'failed' }] });
        return json({ data: { [field]: { message_id: `m-${sendCalls.length}`, timestamp_ms: '1' } } });
      }
      const kind = SAVE_DOCS[form.get('doc_id')];
      if (kind) {
        saveCalls.push({ kind, input: vars.input });
        if (acc.saveGate) await acc.saveGate; // (a promise: the answer waits for it)
        if (acc.saveFails === true || (acc.saveFails || []).includes(kind)) return json({ data: { [`xdt_${kind}`]: null }, errors: [{ message: 'failed' }] });
        return json({ data: { [`xdt_${kind}`]: kind === 'new' ? { collection_id: 'c-new' } : { status: 'ok' } } });
      }
      if (vars.first === 20 && acc.collections) {
        // Your collections, 20 a page (`collectionCalls`: where each began).
        const from = Number(vars.after) || 0;
        (acc.collectionCalls ||= []).push(from);
        if (acc.collectionsGate) await acc.collectionsGate;
        const more = acc.collections.length > from + 20;
        if (from && acc.collectionsFail) return json({ data: null, errors: [{ message: 'failed' }] });
        return json({
          data: {
            viewer: {
              media_collections: {
                edges: acc.collections.slice(from, from + 20).map((c) => ({ node: { collection_id: c.id, collection_name: c.name, cover_media: null } })),
                page_info: { has_next_page: more, end_cursor: more ? String(from + 20) : null },
              },
            },
          },
        });
      }
      if (vars.data?.container_module === 'clips_tab_desktop_page' && acc.reels) {
        const edges = acc.reels.map((media) => ({ node: { media } }));
        return json({ data: { xdt_api__v1__clips__home__connection_v2: { edges, page_info: {} } } });
      }
      if (vars.reel_ids_arr) {
        // `reelsGate` (a promise, when set) lets its answer through.
        if (acc.reelsGate) await acc.reelsGate;
        const all = [...acc.tray, ...Object.values(acc.highlights || {}).flat()];
        const reels = vars.reel_ids_arr.map((id) => all.find((r) => r.id === id)).filter(Boolean);
        return json({ data: { xdt_api__v1__feed__reels_media: { reels_media: reels } } });
      }
      if (vars.userID) {
        // A name's hover card: its posts are those in the account's feeds,
        // collab posts among them.
        const all = Object.values(acc.feeds).flat().filter(Boolean)
          .map((e) => e.media || (e.explore_story && e.explore_story.media) || e);
        const authorOf = (m) => [m.user, ...(m.coauthor_producers || [])].find((u) => u && u.pk === vars.userID);
        const theirs = all.filter(authorOf);
        const user = theirs[0] && authorOf(theirs[0]);
        if (!user) return json({ data: null });
        const following = acc.follows && vars.userID in acc.follows ? acc.follows[vars.userID]
          : !theirs.map(authorOf).some((u) => u.friendship_status && u.friendship_status.following === false);
        return json({
          data: {
            xig_user_by_igid_v2: {
              user_dict: {
                pk: user.pk, username: user.username, full_name: user.username.toUpperCase(), profile_pic_url: user.profile_pic_url,
                is_verified: false, is_private: user.is_private, media_count: ((acc.posts && acc.posts[user.username]) || theirs).length, follower_count: 65600, following_count: 418,
                friendship_status: { following, followed_by: false, is_feed_favorite: acc.favourites.includes(user.pk) },
              },
              polaris_ordered_timeline_connection: {
                edges: theirs.slice(0, 3).map((m) => ({ node: { media_dict: { code: m.code, image_versions2: m.image_versions2 } } })),
              },
            },
          },
        });
      }
      const tabKind = PROFILE_TAB_DOCS[form.get('doc_id')];
      if (tabKind) {
        // A profile's Reels, Reposts or Tagged tab (`tabs[username][kind]`),
        // in pages of 12, the cursor being the index to start at.
        const [kind, more] = tabKind;
        tabCalls.push({ kind, more, vars });
        const id = String(vars.user_id || vars.id);
        const name = id.startsWith('u-') ? id.slice(2) : Object.keys(PROFILES).find((n) => PROFILES[n] === id);
        const all = acc.tabs && acc.tabs[name] && acc.tabs[name][kind];
        if (!all) return json({ data: null });
        const start = Number(vars.after || vars.max_id || 0);
        const page = all.slice(start, start + 12);
        const next = start + 12 < all.length ? String(start + 12) : null;
        const pageInfo = { has_next_page: !!next, end_cursor: next };
        if (kind === 'reels') return json({ data: { fetch__XDTUserDict: { id, clips_connection: { edges: page.map((m) => ({ node: { media: m } })), page_info: pageInfo } } } });
        if (kind === 'reposts') {
          return json({ data: { fetch__XDTUserDict: { id, user_reposts_timeline: { repost_grid_items: page.map((m) => ({ media: m })), repost_more_available: !!next, repost_next_max_id: next } } } });
        }
        return json({ data: { xdt_api__v1__usertags__user_id__feed_connection: { edges: page.map((m) => ({ node: m })), page_info: pageInfo } } });
      }
      if (vars.query && vars.serp_session_id) {
        // Search results, in pages of 6 in units of 3, the cursor being the
        // index to start at.
        searchCalls.push({ path, at: Date.now(), ...vars });
        const all = acc.search && acc.search[vars.query];
        if (!all) return json({ data: null });
        const start = Number(vars.after || 0);
        const page = all.slice(start, start + 6);
        const more = start + 6 < all.length;
        return json({
          data: {
            xdt_fbsearch__top_serp_graphql: {
              edges: [page.slice(0, 3), page.slice(3)].filter((u) => u.length)
                .map((u) => ({ node: { __typename: 'XDTTopSerpMediaGridUnit', rank_token: 'r', items: u } })),
              page_info: { has_next_page: more, end_cursor: more ? String(start + 6) : null },
            },
          },
        });
      }
      if (vars.username && vars.data) {
        // A profile's posts (`posts[username]`), in pages of 12, once
        // `postsGate` (a promise, when set) lets them through.
        if (acc.postsGate) await acc.postsGate;
        const posts = acc.posts && acc.posts[vars.username];
        if (!posts) return json({ data: null });
        const start = Number(vars.after || 0);
        const more = start + 12 < posts.length;
        return json({
          data: {
            xdt_api__v1__feed__user_timeline_graphql_connection: {
              edges: posts.slice(start, start + 12).map((m) => ({ node: m })),
              page_info: { has_next_page: more, end_cursor: more ? String(start + 12) : null },
            },
          },
        });
      }
      if (vars.variant && vars.data) {
        // `favsGate` (a promise, when set) lets Favourites' pages through.
        if (vars.variant === 'favorites' && acc.favsGate) await acc.favsGate;
        // The feed query ids this session accepts (`feedDocs`; all if unset).
        if (acc.feedDocs && !acc.feedDocs.includes(form.get('doc_id'))) {
          return json({ errors: [{ message: 'execution error', severity: 'CRITICAL' }] });
        }
        let edges = acc.feeds[vars.variant];
        if (edges === undefined && vars.variant === 'favorites') {
          edges = acc.favFeed || (acc.favFeed = acc.tray.filter((r) => acc.favourites.includes(r.id))
            .map((r) => media(`Cfav-${r.id}`, r.user.username, { ago: NOW - r.latest_reel_media })));
        }
        // As on Instagram: the home feed fails with a pagination source, the
        // others need theirs.
        const source = vars.data.pagination_source;
        if (!edges || (vars.variant === 'home' ? source : source !== vars.variant)) return json({ data: null });
        // The cursor is the index to start at. As on Instagram, the first
        // page is as long as asked; later ones come in pages of 12 whatever
        // is asked.
        const start = Number(vars.after || 0);
        const size = vars.after ? 12 : vars.first;
        const page = edges.slice(start, start + size);
        const more = start + size < edges.length;
        return json({
          data: {
            xdt_api__v1__feed__timeline__connection: {
              edges: page.map((e) => ({
                node: e.media ? { ...e, media: withFavs(acc, e.media) }
                  : e.explore_story ? { ...e, explore_story: { ...e.explore_story, media: withFavs(acc, e.explore_story.media) } }
                    : { media: withFavs(acc, e) },
              })),
              page_info: { has_next_page: more, end_cursor: more ? String(start + size) : null },
            },
          },
        });
      }
      return json({ data: null });
    }
    return route.fulfill({ status: 404, body: '' });
  });
}

// Another tab in the same profile, answered by the same stand-in.
export async function newTab() {
  const tab = await context.newPage();
  tab.on('pageerror', (e) => {
    console.error('page error:', e);
    pageErrors.push(e);
  });
  return tab;
}

// The seen marks stored, as code -> unix seconds, once a tab has had time to
// write what it marked.
export const storedSeen = (tab = page) => tab.evaluate(() => new Promise((r) => setTimeout(() => r(Object.fromEntries(
  Object.keys(localStorage).filter((k) => k.startsWith('sinsta-seen:')).map((k) => [k.slice(12), JSON.parse(localStorage.getItem(k))]))), 300)));

export async function logIn(id) {
  await context.addCookies([{ name: 'ds_user_id', value: id, domain: 'www.instagram.com', path: '/', secure: true }]);
}

// Polls `read` until it returns the same non-empty value for a while, and
// returns that (or the last value after `ms`).
export async function settled(read, ms = 6000) {
  let last = null;
  let stableSince = Date.now();
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const now = await read();
    if (JSON.stringify(now) !== JSON.stringify(last)) {
      last = now;
      stableSince = Date.now();
    } else if ((Array.isArray(now) ? now.length : now) && Date.now() - stableSince > 400) break;
    await page.waitForTimeout(50);
  }
  return last;
}

// A post shared in a chat, opened from Instagram's chat box over the page, as
// its PolarisPostModal does it: a dialog over the page, at the post's address
// without its router hearing, which closes as it hears a popstate, and then
// goes back itself if the page isn't at /direct/t, whatever page it opened on.
export const openFromChat = (path) => page.evaluate((p) => {
  const dialog = document.body.appendChild(document.createElement('div'));
  dialog.className = 'ig-chat-post';
  dialog.setAttribute('role', 'dialog');
  addEventListener('popstate', () => {
    dialog.remove();
    if (location.pathname !== '/direct/t') window.history.back();
  }, { once: true });
  history.pushState({ key: 'ig_core_modal_location:' }, '', p);
}, path);
