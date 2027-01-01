// Instagram's data, read and written as its own web app does, at a person's
// pace: the queries behind Home, Reels, Explore, search and profiles; likes,
// comments, follows and saves; account ids. The other scripts reach
// Instagram through these, on Sinsta.
const Sinsta = (() => {
  'use strict';

  const APP_ID = '936619743392459'; // Instagram's public web app id
  const DOC_BADGE = '26853171684350625'; // usePolarisNotificationsNavItemQuery
  // PolarisFeedRootPaginationCachedQuery_subscribe: the id Instagram's web
  // app sends now, then the one it sent before (since retired for some
  // sessions), tried in that order.
  const DOC_FEEDS = ['40856843000596438', '29639616438977013'];
  const DOC_CLIPS = '29386172244354956'; // PolarisClipsTabDesktopPaginationQuery
  const DOC_PROFILE_POSTS = '39818828461098125'; // PolarisProfilePostsTabContentQuery_connection
  const DOC_SEARCH = '28175842718758182'; // PolarisKeywordSearchExplorePageRelayPaginationQuery
  const DOC_PROFILE_REELS = '30033462306341888'; // PolarisProfileReelsTabContentQuery
  const DOC_PROFILE_REELS_MORE = '29174105612283268'; // PolarisProfileReelsTabContentQuery_connection
  const DOC_PROFILE_REPOSTS = '29526776690267830'; // PolarisProfileRepostsTabContentWWWQuery
  const DOC_PROFILE_REPOSTS_MORE = '29382351751449718'; // PolarisProfileRepostsTabContentWWWRefetchQuery
  const DOC_PROFILE_TAGGED = '29179217291735675'; // PolarisProfileTaggedTabContentQuery
  const DOC_PROFILE_TAGGED_MORE = '28828779876794122'; // PolarisProfileTaggedTabContentQuery_connection
  const TAB_FLAGS = {
    __relay_internal__pv__PolarisShortDramaEnabledrelayprovider: true,
    __relay_internal__pv__PolarisSEOIsCrawlerrelayprovider: false,
  };
  const DOC_LIKE = '27182485238052618'; // usePolarisLikeMediaXIGLikeMutation
  const DOC_UNLIKE = '27345296031770102'; // usePolarisLikeMediaXIGUnlikeMutation
  const DOC_COMMENT = '30184188691181526'; // usePolarisCommentSubmitMutation
  const DOC_COMMENT_LIKE = '25746541371686622'; // usePolarisCommentLikeMutation
  const DOC_COMMENT_UNLIKE = '26466515576331833'; // usePolarisCommentUnlikeMutation
  const DOC_STORY_LIKE = '26938887309082050'; // usePolarisStoriesV4LikeMutationLikeMutation
  const DOC_STORY_UNLIKE = '26510485515280697'; // usePolarisStoriesV4LikeMutationUnlikeMutation
  const DOC_STORY_REPLY = '29327482173525974'; // IGDirectStoryShareReplyMutation
  const DOC_STORY_SHARE = '29148462828171666'; // IGDirectStoryShareMutation
  const DOC_MEDIA_SHARE = '29164221929874709'; // IGDirectMediaShareMutation
  const DOC_TEXT_SEND = '28737274835943013'; // IGDirectTextSendMutation
  const DOC_SHARE_RECENT = '36651079954537487'; // PolarisShareSheetV3NullStateQuery
  const DOC_SHARE_SEARCH = '27644281435195796'; // PolarisShareSheetV3SearchResultsListQuery
  const DOC_USER_CARD = '28949219061332276'; // PolarisUserHoverCardContentV2Query
  const DOC_FOLLOW = '30480713304862233'; // usePolarisFollowUserFollowMutation
  const DOC_UNFOLLOW = '25174972798866458'; // usePolarisFollowUserUnfollowMutation
  const DOC_SAVE = '27365486596441074'; // usePolarisSaveMediaSaveMutation
  const DOC_UNSAVE = '27371251859134880'; // usePolarisSaveMediaUnsaveMutation
  const DOC_COLLECTIONS = '29115677831365401'; // PolarisSavedCollectionPickerQuery
  const DOC_COLLECTIONS_MORE = '28466833206340367'; // PolarisSavedCollectionPickerPaginationQuery
  const DOC_COLLECTION_ADD = '39663440886576281'; // usePolarisMediaSaveToCollectionAddMediaMutation
  const DOC_COLLECTION_REMOVE = '28735296319489844'; // usePolarisMediaSaveToCollectionRemoveMediaMutation
  const DOC_COLLECTION_NEW = '27305499509043563'; // PolarisAPICreateCollectionMutation
  // Feature flags the feed query declares; values as Instagram's web app sends them.
  const FEED_FLAGS = {
    __relay_internal__pv__PolarisShortDramaEnabledrelayprovider: true,
    __relay_internal__pv__PolarisMultiCaptionCarouselEnabledrelayprovider: true,
    __relay_internal__pv__PolarisThreadsStyleCommentsEnabledrelayprovider: false,
    __relay_internal__pv__PolarisReelsRecoDebugOverlayEnabledrelayprovider: false,
    __relay_internal__pv__PolarisAdDebugToolEnabledrelayprovider: false,
    __relay_internal__pv__PolarisSuggestedUserFeedUnitCardsEnabledrelayprovider: true,
    __relay_internal__pv__PolarisDSA16EntrypointEnabledrelayprovider: false,
    __relay_internal__pv__PolarisProductTagIndicatorEnabledrelayprovider: false,
  };
  const PROFILE_FLAGS = {
    __relay_internal__pv__PolarisMultiCaptionCarouselEnabledrelayprovider: true,
    __relay_internal__pv__PolarisShortDramaEnabledrelayprovider: true,
    __relay_internal__pv__PolarisSEOIsCrawlerrelayprovider: false,
    __relay_internal__pv__PolarisProductTagIndicatorEnabledrelayprovider: false,
    __relay_internal__pv__PolarisThreadsStyleCommentsEnabledrelayprovider: false,
    __relay_internal__pv__PolarisReelsRecoDebugOverlayEnabledrelayprovider: false,
  };
  const CLIPS_FLAGS = {
    __relay_internal__pv__PolarisReelsRecoDebugOverlayEnabledrelayprovider: false,
    __relay_internal__pv__PolarisThreadsStyleCommentsEnabledrelayprovider: false,
    __relay_internal__pv__PolarisShortDramaEnabledrelayprovider: true,
  };

  // ---- Requests and navigation -------------------------------------------

  // ---- Pacing ---------------------------------------------------------------

  // The hints here let callers skip work early. The scheduler always
  // checks the shared budgets again, including on a new tab or reload.
  const extension = typeof browser === 'object' && browser.runtime;
  const schedule = extension ? message => extension.sendMessage(message) : SinstaPacing.scheduler();
  const pauses = new Map();
  const heldBack = () => Date.now() < pauses.get(me());
  const backgroundStarts = new Map();
  if (extension) browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const account = me();
    const state = changes[SinstaPacing.key(account)]?.newValue;
    if (!state) return;
    backgroundStarts.set(account, state.background || []);
    if (state.pause) pauses.set(account, state.pause);
  });

  function allowBackground(cost = 1) {
    return !heldBack() && (backgroundStarts.get(me()) || []).filter(t => t > Date.now() - 60000).length + cost <= SinstaPacing.backgroundLimit;
  }

  async function pace(account, kind, retryAt, purpose) {
    try {
      const result = await schedule({ type: 'sinsta-pace', account, kind, retryAt, purpose });
      if (result.pause) pauses.set(account, result.pause);
      return result.allowed && account === me();
    } catch (_) {
      return false; // no connection to the scheduler: no request
    }
  }

  async function pushback(account, why, response) {
    const was = heldBack();
    const retry = response?.headers.get('Retry-After');
    const retryAt = retry && (/^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry));
    await pace(account, response?.status === 429 ? 'limit' : 'pause', retryAt);
    if (was || account !== me()) return;
    console.warn(`Here for Instagram: Instagram pushed back (${why}); background requests paused.`);
    window.dispatchEvent(new CustomEvent('sinsta-pushback'));
  }

  // Classify locally so URLs, account names and query variables never
  // enter the scheduler. The caller can distinguish why a query ran.
  function purposeOf(path, doc) {
    if (doc === DOC_BADGE) return 'badge';
    if (DOC_FEEDS.includes(doc)) return 'feed';
    if (doc === DOC_CLIPS) return 'reels';
    if (doc === DOC_SEARCH || path.startsWith('/api/v1/discover/')) return 'explore';
    if (path === '/api/v1/feed/reels_tray/') return 'tray';
    if (path.startsWith('/api/v1/feed/')) return 'saved';
    if (path.includes('/comments/') || path.includes('/child_comments/')) return 'comments';
    if (path.includes('/list_reel_media_viewer/')) return 'stories';
    if (path.startsWith('/api/v1/media/')) return 'media';
    if (!doc || [DOC_PROFILE_POSTS, DOC_PROFILE_REELS, DOC_PROFILE_REELS_MORE, DOC_PROFILE_REPOSTS,
      DOC_PROFILE_REPOSTS_MORE, DOC_PROFILE_TAGGED, DOC_PROFILE_TAGGED_MORE, DOC_USER_CARD].includes(doc)) return 'profile';
    if ([DOC_COMMENT, DOC_COMMENT_LIKE, DOC_COMMENT_UNLIKE].includes(doc)) return 'comments';
    if ([DOC_SAVE, DOC_UNSAVE, DOC_COLLECTIONS, DOC_COLLECTIONS_MORE, DOC_COLLECTION_ADD,
      DOC_COLLECTION_REMOVE, DOC_COLLECTION_NEW].includes(doc)) return 'saved';
    if ([DOC_SHARE_RECENT, DOC_SHARE_SEARCH, DOC_STORY_REPLY, DOC_STORY_SHARE, DOC_MEDIA_SHARE, DOC_TEXT_SEND].includes(doc)) return 'sharing';
    return 'actions';
  }

  // Tab-local, newest first. Only fixed labels and HTTP status numbers:
  // never store paths, response text, account details or exception messages.
  const events = [];
  function report(area, result) {
    events.unshift({ at: Date.now(), area, result });
    if (events.length > 24) events.pop();
  }

  function diagnosticReport() {
    const now = Date.now();
    const age = at => Math.max(0, Math.floor((now - at) / 1000));
    return events.map(e => `${age(e.at)}s ago · ${e.area} · ${e.result}`).join('\n') || 'No activity recorded in this tab.';
  }

  let lastFailure = ''; // why the last request failed, for the console
  // `opts.background`: see Pacing. `opts.text`: the page itself is wanted,
  // not JSON. `opts.onSend`: called if it does go out.
  async function request(path, init, opts = {}) {
    const account = me();
    const kind = opts.discovery ? 'discovery' : opts.background ? 'background' : 'foreground';
    const url = location.origin + path;
    const where = path.split('?')[0];
    const purpose = opts.discovery ? 'discovery' : opts.purpose || purposeOf(where, opts.doc);
    const area = opts.doc === DOC_USER_CARD ? 'Profile card' : SinstaPacing.purposes[purpose] || 'Other';
    const fail = reason => { report(area, reason); return null; };
    // Firefox: content.fetch sends the request exactly as the page would;
    // the page's own fetch only if that can't be used at all.
    const fetchers = [];
    if (typeof content === 'object' && content && content.fetch) fetchers.push(content.fetch.bind(content));
    fetchers.push(window.fetch.bind(window));
    for (const f of fetchers) {
      if (opts.current && (document.hidden || !opts.current())) return null;
      if (!await pace(account, kind, undefined, purpose)) return fail('Skipped by scheduler');
      if (opts.current && (document.hidden || !opts.current())) return null;
      if (opts.doc === DOC_USER_CARD) report(area, 'Request started');
      if (opts.onSend) opts.onSend();
      let res;
      let text;
      try {
        res = await f(url, opts.signal ? { ...init, signal: opts.signal } : init);
      } catch (e) {
        lastFailure = `${where}: ${e}`;
        continue; // this fetch couldn't be used: try the next
      }
      if (!res.ok) {
        lastFailure = `${where}: HTTP ${res.status}`;
        if ([401, 403, 429].includes(res.status)) await pushback(account, lastFailure, res);
        return fail(`HTTP ${res.status}`);
      }
      try {
        text = await res.text();
      } catch (e) {
        lastFailure = `${where}: ${e}`;
        return fail('Response interrupted'); // a response arrived: don't risk sending a mutation twice
      }
      if (opts.text) return text;
      let json;
      try {
        json = JSON.parse(text);
      } catch (_) {
        lastFailure = `${where}: not JSON: ${text.slice(0, 80)}`;
        if (/^\s*</.test(text)) await pushback(account, `${where} answered with a page instead of data`);
        return fail('Expected JSON');
      }
      const said = json && `${json.message || ''} ${json.status || ''}`;
      if (json && (json.require_login || json.checkpoint_url || /please wait|try again later|checkpoint/i.test(said))) {
        lastFailure = `${where}: ${said.trim() || 'login required'}`;
        await pushback(account, lastFailure);
        return fail('Instagram asked us to pause');
      }
      if (json?.errors?.length) report(area, 'GraphQL error');
      else if (json?.status === 'fail' || (opts.doc && json?.data === null)) report(area, 'API returned no result');
      else if (opts.doc === DOC_USER_CARD && !json) report(area, 'Empty response');
      return json;
    }
    return fail(opts.signal?.aborted ? 'Cancelled' : 'Network failure');
  }


  function api(path, opts) {
    return request(path, { headers: { 'x-ig-app-id': APP_ID }, credentials: 'include' }, opts);
  }

  // The two requests the web Following dialog makes. Only the second
  // knows feed stars. The list's is_favorite can be false for every row.
  function followingPage(cursor, opts) {
    const query = new URLSearchParams({ count: '12' });
    if (cursor) query.set('max_id', cursor);
    return api(`/api/v1/friendships/${me()}/following/?${query}`, opts);
  }

  function relationships(ids, opts) {
    const t = tokens();
    if (!t || !ids.length || ids.length > 12) return Promise.resolve(null);
    return request('/api/v1/friendships/show_many/', {
      method: 'POST', credentials: 'include',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'x-ig-app-id': APP_ID, 'x-csrftoken': csrfToken(), 'x-fb-lsd': t.lsd,
      },
      body: new URLSearchParams({ user_ids: ids.join(','), fb_dtsg: t.dtsg, lsd: t.lsd }).toString(),
    }, opts);
  }

  // Some reads work on /graphql/query with just the CSRF cookie. Mutations
  // sent there are accepted but silently dropped (the result is null): they
  // need /api/graphql plus the page's session tokens (`mutation` true), as
  // do more and more reads.
  // The CSRF token Instagram's requests carry: from the csrftoken cookie,
  // or, where scripts can't read that cookie, from the page's security
  // config, which is where Instagram's own app reads it. Without it
  // /graphql/query answers with a "Page not found" page.
  function csrfToken() {
    const cookie = (document.cookie.match(/(?:^|; )csrftoken=([^;]+)/) || [])[1];
    if (cookie) return cookie;
    for (const s of document.scripts) {
      const m = !s.src && s.textContent.match(/"InstagramSecurityConfig",\[\],\{"csrf_token":"([^"]+)"/);
      if (m) return m[1];
    }
    return '';
  }

  // A persisted GraphQL query: reads go to /graphql/query; mutations
  // (`mutation` true) to /api/graphql with the page's session tokens.
  function gql(docId, variables, mutation, opts) {
    const params = { doc_id: docId, variables: typeof variables === 'string' ? variables : JSON.stringify(variables) };
    const headers = {
      'content-type': 'application/x-www-form-urlencoded',
      'x-csrftoken': csrfToken(),
      'x-ig-app-id': APP_ID,
    };
    if (mutation) {
      const t = tokens();
      if (!t) {
        report(docId === DOC_USER_CARD ? 'Profile card' : 'API', 'Skipped, missing session tokens');
        return Promise.resolve(null);
      }
      Object.assign(params, { fb_dtsg: t.dtsg, lsd: t.lsd });
      headers['x-fb-lsd'] = t.lsd;
    }
    return request(mutation ? '/api/graphql' : '/graphql/query', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: new URLSearchParams(params).toString(),
    }, { ...opts, doc: docId });
  }



  // Session tokens Instagram embeds in the page's inline scripts.
  let cachedTokens = null;
  let tokenProbe = null; // which tokens the last look found, for the console
  function tokens() {
    if (cachedTokens) return cachedTokens;
    const find = (name) => {
      const re = new RegExp(`"${name}",\\[\\],\\{"token":"([^"]+)"`);
      for (const s of document.scripts) {
        const m = !s.src && s.textContent.match(re);
        if (m) return m[1];
      }
      return null;
    };
    const dtsg = find('DTSGInitialData');
    const lsd = find('LSD');
    let device = null;
    for (const s of document.scripts) {
      const m = !s.src && s.textContent.match(/"device_id":"([\w-]+)"/);
      if (m) {
        device = m[1];
        break;
      }
    }
    tokenProbe = { dtsg: !!dtsg, lsd: !!lsd, device: !!device, scripts: document.scripts.length };
    if (!dtsg || !lsd) return null;
    // Your account's id as Instagram's own mutations name their actor.
    let actor = null;
    for (const s of document.scripts) {
      const m = !s.src && s.textContent.match(/"RelayAPIConfigDefaults",\[\],\{[^}]*?"actorID":"(\d+)"/);
      if (m) {
        actor = m[1];
        break;
      }
    }
    const found = { dtsg, lsd, device, actor };
    if (device) cachedTokens = found; // else look for the device id again next time
    return found;
  }

  // Notifications that light the dot but that Instagram never sends to the
  // web (such as "X added a story" for accounts you get alerts for): the
  // badge total minus the categories the web panel lists. Reading the badge
  // doesn't mark anything as seen.
  async function appOnlyNotifications(opts) {
    const t = tokens();
    if (!t || !t.device) return null;
    const res = await gql(DOC_BADGE, { device_id: t.device }, true, { ...opts, background: true });
    const badge = res && res.data && res.data.xdt_notification_badge;
    const counts = badge && badge.badge_count;
    if (!counts) return null;
    const listed = Object.values(counts.activity_badge_counts || {}).reduce((sum, n) => sum + (n || 0), 0);
    return Math.max(0, (counts.total_count || 0) - listed);
  }

  // One page of one of Instagram's home feeds (`variant`: following,
  // favorites or home), as the query's connection, or null on failure.
  // `first`: how many posts. Instagram goes by it only for the first page
  // (no `after`), up to 150 at least; later pages come in its own sizes,
  // 4 to 12. Reports nothing as viewed.
  let feedDoc = 0; // index into DOC_FEEDS of the id that last worked
  async function feedConnection(variant, after, opts, first = 12) {
    const t = tokens();
    if (!t || !t.device) {
      report('Home feeds', 'Skipped, missing session data');
      console.warn('Here for Instagram: no session tokens in the page for the feed', JSON.stringify(tokenProbe));
      return null;
    }
    const variables = {
      after: after || null,
      before: null,
      data: {
        device_id: t.device,
        is_async_ads_double_request: '0',
        is_async_ads_in_headload_enabled: '0',
        is_async_ads_rti: '0',
        rti_delivery_backend: '0',
        // Instagram's own home feed sends none, and the query fails with one.
        ...(variant === 'home' ? {} : { pagination_source: variant }),
        feed_view_info: '[]',
      },
      first,
      last: null,
      variant,
      ...FEED_FLAGS,
    };
    const asker = me();
    let res = null;
    for (let n = 0; n < DOC_FEEDS.length && me() === asker && !(n && heldBack()); n++) {
      const i = (feedDoc + n) % DOC_FEEDS.length;
      res = await gql(DOC_FEEDS[i], variables, false, opts);
      const conn = res && res.data && res.data.xdt_api__v1__feed__timeline__connection;
      if (conn && !Array.isArray(conn.edges)) {
        report('Home feeds', 'Malformed timeline');
        return { edges: [] };
      }
      if (conn) {
        report('Home feeds', 'Timeline received');
        feedDoc = i;
        for (const e of conn.edges || []) {
          const m = e && e.node && (e.node.media || (e.node.explore_story && e.node.explore_story.media));
          if (!m) continue;
          for (const u of [m.user, ...(Array.isArray(m.coauthor_producers) ? m.coauthor_producers : [])]) noteFavourite(u, asker, m.taken_at);
        }
        return conn;
      }
    }
    report('Home feeds', 'No timeline');
    console.warn('Here for Instagram: the home feed query failed', variant,
      res ? JSON.stringify(res.errors || res).slice(0, 300) : lastFailure);
    return null;
  }


  // One page of a home feed's posts and reels, as { items, after } where
  // `after` is null at the end, or null on failure. `first`: see
  // feedConnection.
  async function feedPage(variant, after, first, opts) {
    const conn = await feedConnection(variant, after, opts, first);
    if (!conn) return null;
    const items = [];
    for (const e of conn.edges || []) {
      const node = e && e.node;
      if (!node) continue;
      // The home feed's suggestions come as explore stories; ads as `ad`
      // items, which carry no media of this kind.
      const story = node.explore_story;
      const m = node.media || (story && story.media);
      const it = mediaItem(m);
      if (!it) continue;
      if (node.ad || (story && story.ad) || m.ad_id) it.ad = true;
      it.suggested = !!story;
      items.push(it);
    }
    const info = conn.page_info || {};
    return { items, after: info.has_next_page ? info.end_cursor : null };
  }

  // Posts by followed accounts published since `since` (unix seconds), newest
  // first, from the chronological Following feed. Reports nothing as viewed.
  async function recentPosts(since, maxPages = 4, opts) {
    const out = [];
    let after = null;
    for (let page = 0; page < maxPages; page++) {
      const conn = await feedConnection('following', after, opts);
      if (!conn) return page ? out : null;
      let older = false;
      for (const e of conn.edges || []) {
        const m = e.node && e.node.media;
        if (!m || !m.user || !m.code || !m.taken_at) continue;
        noteId(m.user);
        if (m.taken_at < since) {
          older = true;
          continue;
        }
        out.push({
          username: m.user.username,
          takenAt: m.taken_at,
          href: `/${m.product_type === 'clips' ? 'reel' : 'p'}/${m.code}/`,
          kind: m.product_type === 'clips' ? 'reel' : 'post',
        });
      }
      const info = conn.page_info;
      if (older || !info || !info.has_next_page) break;
      after = info.end_cursor;
    }
    return out;
  }

  // An object's id as a string. Ids are too long for a JavaScript number, so
  // when a response has one as a number (losing its last digits) the exact
  // string forms win: `pk_id`, or the pk before the "_" of `id`.
  function idOf(o) {
    if (typeof o.pk === 'string') return o.pk;
    if (typeof o.pk_id === 'string') return o.pk_id;
    if (typeof o.id === 'string' && /^\d+(_|$)/.test(o.id)) return o.id.split('_')[0];
    return String(o.pk);
  }

  // One photo or video of a post: its sizes of picture (largest first), its
  // video if any (and its sizes of video, smallest first), its shape, and
  // the people tagged in it.
  function slideOf(o) {
    const thumbs = ((o.image_versions2 && o.image_versions2.candidates) || []).slice().sort((a, b) => b.width - a.width);
    const video = (o.video_versions || [])[0];
    const videos = (o.video_versions || []).filter((v) => v.url).map((v) => ({ url: v.url, width: v.width || 0 }))
      .sort((a, b) => a.width - b.width);
    const big = thumbs[0] || {};
    return {
      thumbs,
      video: video ? video.url : null,
      // Whether it's a video, even where the response leaves its files out.
      isVideo: !!video || o.media_type === 2,
      videos,
      w: o.original_width || big.width || 1,
      h: o.original_height || big.height || 1,
      tags: tagsOf(o),
    };
  }

  // The people tagged in a photo or video, as { username, x, y }, where x
  // and y place the tag as fractions of its width and height (Instagram's
  // `usertags`: on each of a carousel's items, else on the post).
  function tagsOf(o) {
    return ((o.usertags && o.usertags.in) || [])
      .filter((t) => t && t.user && t.user.username && Array.isArray(t.position))
      .map((t) => ({ username: t.user.username, x: Number(t.position[0]) || 0, y: Number(t.position[1]) || 0 }));
  }

  // The song a photo post plays: the part its author chose, as { url,
  // start, end } in seconds, with `title` ("Song · Artist"); null when it
  // has none, or is a video (whose sound has the song in it already).
  // undefined when Instagram's response leaves the song out (the home and
  // profile queries do), for songFor to look up.
  function songOf(m) {
    if (m.media_type === 2) return null;
    const meta = m.music_metadata;
    if (meta === undefined) return undefined;
    const info = meta && meta.music_info;
    const asset = info && info.music_asset_info;
    const url = asset && (asset.progressive_download_url || asset.fast_start_progressive_download_url);
    const use = (info && info.music_consumption_info) || {};
    if (!url || use.should_mute_audio) return null;
    const start = (use.audio_asset_start_time_in_ms || 0) / 1000;
    return {
      url,
      start,
      end: use.overlap_duration_in_ms ? start + use.overlap_duration_in_ms / 1000 : null,
      title: [asset.title, asset.display_artist].filter(Boolean).join(' · '),
    };
  }

  // A post's song (see songOf), asking Instagram for the post when its
  // feed left the song out; null if it has none or can't be loaded.
  const songLookups = new Map();
  // `opts`: as for request() (a song looked up ahead is background).
  function songFor(it, opts) {
    if (it.song !== undefined) return Promise.resolve(it.song);
    if (it.partial) return complete(it, opts).then(() => (it.song === undefined ? null : it.song));
    if (!songLookups.has(it.pk)) {
      songLookups.set(it.pk, api(`/api/v1/media/${it.pk}/info/`, opts).then((res) => {
        const m = res && res.items && res.items[0];
        // A failed lookup is tried again next time.
        if (m) it.song = songOf(m);
        songLookups.delete(it.pk);
        return m ? it.song : null;
      }));
    }
    return songLookups.get(it.pk);
  }

  // A post or reel as the grids, the list and the player use it, from
  // Instagram's media object. A carousel has a slide per photo or video;
  // `thumbs` and `video` are the first slide's.
  function mediaItem(m) {
    if (!m || !m.code || !m.user || !m.user.username) return null;
    const parts = m.carousel_media && m.carousel_media.length ? m.carousel_media : [m];
    const slides = parts.map(slideOf).filter((s) => s.thumbs.length || s.video);
    if (!slides.length) return null;
    const fs = m.user.friendship_status;
    noteId(m.user);
    const coauthors = coauthorsOf(m);
    const following = fs && typeof fs.following === 'boolean' ? fs.following : null;
    return {
      pk: idOf(m),
      code: m.code,
      kind: m.product_type === 'clips' ? 'reel' : 'post',
      username: m.user.username,
      pic: m.user.profile_pic_url,
      caption: (m.caption && m.caption.text) || '',
      likes: m.like_and_view_counts_disabled || m.like_count == null ? null : m.like_count,
      liked: !!m.has_liked,
      saved: !!m.has_viewer_saved,
      // The ids of the collections it's in (besides "All posts").
      inCollections: Array.isArray(m.saved_collection_ids) ? m.saved_collection_ids.map(String) : [],
      comments: m.comment_count || 0,
      commentsOff: !!(m.comments_disabled || m.commenting_disabled_for_viewer),
      token: m.organic_tracking_token || null,
      takenAt: m.taken_at,
      slides,
      thumbs: slides[0].thumbs,
      video: slides[0].video,
      song: slides.every((s) => s.video) ? null : songOf(m),
      // A collab post's other authors (see coauthorsOf).
      coauthors,
      ownerFollowing: following,
      // Whether you follow the author, or any of them, when the feed says
      // (null when not).
      following: following === true || coauthors.some((u) => u.following) ? true : following,
      ad: false,
      // The response left out a video's files or the caption (a profile's
      // Reels, Reposts and Tagged tabs do): complete() asks for the rest.
      partial: slides.some((sl) => sl.isVideo && !sl.video) || m.caption === undefined,
    };
  }

  // A collab post's authors besides its owner, as { username, pic,
  // following } (`following` as for the item). The owner, if listed among
  // them, is left out.
  function coauthorsOf(m) {
    const owner = m.user.username;
    return (Array.isArray(m.coauthor_producers) ? m.coauthor_producers : [])
      .filter((u) => u && u.username && u.username !== owner)
      .map((u) => {
        noteId(u);
        const fs = u.friendship_status;
        return { username: u.username, pic: u.profile_pic_url || '', following: fs && typeof fs.following === 'boolean' ? fs.following : null };
      });
  }

  // The rest of a partial item (see mediaItem), from the post itself, filled
  // into it. Resolves to whether it's complete.
  const completing = new Map(); // pk -> promise
  // `opts`: as for request() (a post completed ahead is background).
  function complete(it, opts) {
    if (!it.partial) return Promise.resolve(true);
    if (!completing.has(it.pk)) {
      completing.set(it.pk, api(`/api/v1/media/${it.pk}/info/`, opts).then((res) => {
        completing.delete(it.pk);
        const m = res && res.items && res.items[0];
        const full = m && mediaItem({ ...m, code: m.code || it.code, user: m.user || { username: it.username, profile_pic_url: it.pic } });
        if (!full) return false;
        for (const k of ['slides', 'thumbs', 'video', 'caption', 'liked', 'saved', 'likes', 'comments', 'commentsOff', 'token', 'song']) it[k] = full[k];
        if (full.coauthors.length) it.coauthors = full.coauthors;
        if (it.kind === 'reel') it.thumbs = it.slides[0].thumbs = covers(it.thumbs);
        it.partial = false; // (asked once, whatever came back)
        return true;
      }));
    }
    return completing.get(it.pk);
  }

  // A reel's covers: portrait ones, else the square crops.
  function covers(thumbs) {
    const portrait = thumbs.filter((c) => c.height > c.width);
    return portrait.length ? portrait : thumbs;
  }

  // A reel as the Reels grid and player use it.
  function clipItem(m) {
    const it = mediaItem(m);
    if (!it || !it.video) return null;
    it.thumbs = it.slides[0].thumbs = covers(it.thumbs);
    return it;
  }

  // Instagram's media object for a post or reel, by its shortcode, which is
  // its pk in URL-safe base 64.
  async function mediaByCode(code) {
    const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    let pk = 0n;
    for (const c of code.slice(0, 11)) {
      const d = ABC.indexOf(c);
      if (d < 0) return null;
      pk = pk * 64n + BigInt(d);
    }
    const res = await api(`/api/v1/media/${pk}/info/`);
    const m = res && res.items && res.items[0];
    if (!m) return null;
    // The exact pk, which a plain 11-letter code spells out in full.
    if (code.length <= 11 && m.code === code) m.pk = String(pk);
    return m;
  }

  // One reel by its shortcode.
  async function reelByCode(code) {
    return clipItem(await mediaByCode(code));
  }

  // A post or reel by its shortcode, as a page of its own (null on failure).
  async function postPage(code) {
    const it = mediaItem(await mediaByCode(code));
    return it ? { items: [it], after: null } : null;
  }

  // One page of Instagram's Reels feed (the one its Reels tab plays), as
  // { items, after } where `after` is null at the end, or null on failure.
  // Ads come from a separate query, so there are none here.
  async function reelsPage(after) {
    const res = await gql(DOC_CLIPS, {
      after: after || null,
      before: null,
      data: { container_module: 'clips_tab_desktop_page', seen_reels: '[]' },
      first: 12,
      last: null,
      ...CLIPS_FLAGS,
    }, true);
    const conn = res && res.data && res.data.xdt_api__v1__clips__home__connection_v2;
    if (!conn) return null;
    const items = (conn.edges || []).map((e) => clipItem(e.node && e.node.media)).filter(Boolean);
    const info = conn.page_info || {};
    return { items, after: info.has_next_page ? info.end_cursor : null };
  }

  // Each account's first page of posts as last fetched (by its profile's
  // grid or a profile card), so a card can show them without asking again.
  // A profile's own grid opened soon after takes the page as it is too.
  const firstPages = new Map(); // username -> { items, after, at }
  const heldFirstPage = (username) => (firstPages.get(username) || {}).items || null;
  const HELD_MS = 10 * 60 * 1000;
  const heldProfilePage = (username) => {
    const p = firstPages.get(username);
    return p && Date.now() - p.at < HELD_MS ? { items: p.items, after: p.after } : null;
  };

  // One page of an account's posts, as its profile's Posts tab shows them
  // (pinned ones first), as { items, after } where `after` is null at the
  // end, or null on failure.
  async function profilePage(username, after, opts) {
    const res = await gql(DOC_PROFILE_POSTS, {
      after: after || null,
      before: null,
      data: {
        count: 12,
        include_reel_media_seen_timestamp: true,
        include_relationship_info: true,
        latest_besties_reel_media: true,
        latest_reel_media: true,
      },
      first: 12,
      include_multi_captions: true,
      last: null,
      username,
      ...PROFILE_FLAGS,
    }, true, opts);
    const conn = res && res.data && res.data.xdt_api__v1__feed__user_timeline_graphql_connection;
    if (!conn) return null;
    const items = (conn.edges || []).map((e) => mediaItem(e && e.node)).filter(Boolean);
    const info = conn.page_info || {};
    const next = info.has_next_page ? info.end_cursor : null;
    if (!after) firstPages.set(username, { items, after: next, at: Date.now() });
    return { items, after: next };
  }

  // A page from Instagram's Explore grid loader. It returns sections of
  // media, and a cursor and session token for asking for the next page.
  async function explorePage(after) {
    const paging = after ? JSON.parse(after) : {};
    const q = new URLSearchParams({
      is_nonpersonalized_explore: 'false',
      is_prefetch: 'false',
      module: 'explore_popular',
      ...paging,
    });
    const res = await api(`/api/v1/discover/topical_explore/?${q}`);
    if (!res || !Array.isArray(res.sectional_items)) return null;
    const items = [];
    const walk = (o) => {
      if (!o || typeof o !== 'object') return;
      const media = o.media?.code ? o.media : o.code && o.user ? o : null;
      if (media) {
        const it = mediaItem(media);
        if (it) {
          if (media.ad_id || o.ad) it.ad = true;
          items.push(it);
        }
        return;
      }
      for (const v of Array.isArray(o) ? o : Object.values(o)) walk(v);
    };
    for (const section of res.sectional_items) {
      const layout = section?.layout_content;
      if (Array.isArray(layout?.fill_items)) {
        walk(layout.fill_items);
        walk(layout.one_by_two_item || layout.two_by_two_item || layout.primary_item);
      } else walk(layout);
    }
    if (res.sectional_items.length && !items.length) return null;
    return {
      items,
      after: res.more_available && res.max_id != null ? JSON.stringify({
        max_id: String(res.max_id),
        ...(res.session_paging_token ? { session_paging_token: res.session_paging_token } : {}),
      }) : null,
    };
  }

  // One page of a search's posts, as Instagram's search results page shows
  // them (/explore/search/keyword/?q=, where hashtag pages lead too), as
  // { items, after } where `after` is null at the end, or null on failure.
  // Each query keeps one search session for the page's life, as Instagram's
  // page does while you scroll its results.
  const searchSessions = new Map(); // query -> session id
  async function searchPage(query, after) {
    if (!searchSessions.has(query)) searchSessions.set(query, crypto.randomUUID());
    const session = searchSessions.get(query);
    const res = await gql(DOC_SEARCH, {
      after: after || null,
      first: 24,
      query,
      search_session_id: session,
      serp_session_id: session,
    }, true);
    const conn = res && res.data && res.data.xdt_fbsearch__top_serp_graphql;
    if (!conn) return null;
    const items = [];
    for (const e of conn.edges || []) {
      for (const m of (e && e.node && e.node.items) || []) {
        const it = mediaItem(m);
        if (!it) continue;
        if (m.ad_id) it.ad = true;
        items.push(it);
      }
    }
    const info = conn.page_info || {};
    return { items, after: info.has_next_page ? info.end_cursor : null };
  }

  // An account's user id, which its Reels, Reposts and Tagged tabs ask by:
  // as far as known, else from the first page of its posts (whose author it
  // is), else null.
  async function profileId(username) {
    if (!userIds.has(username)) await profilePage(username, null);
    return userIds.get(username) || null;
  }

  // One page of a profile's Reels, Reposts or Tagged tab (`tab`), as
  // { items, after } where `after` is null at the end, or null on failure.
  // Their posts come without their videos' files (and reels without
  // captions): complete() fetches those when a post is opened.
  async function profileTabPage(username, tab, after) {
    const id = await profileId(username);
    if (!id) return null;
    const media = [];
    let next = null;
    if (tab === 'reels') {
      const data = { include_feed_video: true, page_size: 12, target_user_id: id };
      const res = after
        ? await gql(DOC_PROFILE_REELS_MORE, { after, data, first: 6, id, ...TAB_FLAGS }, true)
        : await gql(DOC_PROFILE_REELS, { data, user_id: id, ...TAB_FLAGS }, true);
      const conn = res && res.data && res.data.fetch__XDTUserDict && res.data.fetch__XDTUserDict.clips_connection;
      if (!conn) return null;
      for (const e of conn.edges || []) media.push(e && e.node && e.node.media);
      next = conn.page_info && conn.page_info.has_next_page ? conn.page_info.end_cursor : null;
    } else if (tab === 'reposts') {
      const res = after
        ? await gql(DOC_PROFILE_REPOSTS_MORE, { max_id: after, id, ...TAB_FLAGS }, true)
        : await gql(DOC_PROFILE_REPOSTS, { user_id: id, ...TAB_FLAGS }, true);
      const t = res && res.data && res.data.fetch__XDTUserDict && res.data.fetch__XDTUserDict.user_reposts_timeline;
      if (!t) return null;
      for (const g of t.repost_grid_items || []) media.push(g && g.media);
      next = t.repost_more_available && t.repost_next_max_id ? t.repost_next_max_id : null;
    } else if (tab === 'tagged') {
      const res = after
        ? await gql(DOC_PROFILE_TAGGED_MORE, { after, before: null, count: 12, first: 12, last: null, user_id: id, ...TAB_FLAGS }, true)
        : await gql(DOC_PROFILE_TAGGED, { count: 12, user_id: id, ...TAB_FLAGS }, true);
      const conn = res && res.data && res.data.xdt_api__v1__usertags__user_id__feed_connection;
      if (!conn) return null;
      for (const e of conn.edges || []) media.push(e && e.node);
      next = conn.page_info && conn.page_info.has_next_page ? conn.page_info.end_cursor : null;
    } else return null;
    const items = [];
    for (const m of media) {
      const it = mediaItem(m);
      if (!it) continue;
      if (it.kind === 'reel') it.thumbs = it.slides[0].thumbs = covers(it.thumbs);
      items.push(it);
    }
    return { items, after: next };
  }

  // ---- Likes and comments -------------------------------------------------

  // The first field of a mutation's result, or null if it failed.
  const mutated = (res) => (res && res.data && Object.values(res.data)[0]) || null;

  // Like or unlike a post or reel. Resolves to whether it worked.
  async function likeMedia(pk, on, token, module = 'clips_viewer_clips_tab') {
    const input = { media_id: pk, tracking_token: token || undefined };
    if (on) input.container_module = module;
    return !!mutated(await gql(on ? DOC_LIKE : DOC_UNLIKE, { input }, true));
  }

  // ---- Following ----------------------------------------------------------

  // Follow an account, or unfollow it (which also withdraws a request to
  // follow a private one). Resolves to { following, requested } as Instagram
  // now has it, or null on failure.
  async function follow(userId, on) {
    const send = () => gql(on ? DOC_FOLLOW : DOC_UNFOLLOW, { target_user_id: String(userId) }, true);
    const got = await withFreshTokens(send, mutated);
    if (!got) return null;
    // The result says where things stand, somewhere inside.
    const statusIn = (o, depth = 0) => {
      if (!o || typeof o !== 'object' || depth > 4) return null;
      if (o.friendship_status && typeof o.friendship_status === 'object') return o.friendship_status;
      if ('outgoing_request' in o && 'following' in o) return o;
      for (const v of Object.values(o)) {
        const fs = statusIn(v, depth + 1);
        if (fs) return fs;
      }
      return null;
    };
    const fs = statusIn(got);
    return fs ? { following: !!fs.following, requested: !!fs.outgoing_request } : { following: on, requested: false };
  }

  // ---- Saved posts --------------------------------------------------------

  // A mutation that names its actor, as Instagram's save mutations do.
  async function acting(docId, input) {
    const send = () => {
      const t = tokens();
      return gql(docId, { input: { ...input, actor_id: (t && t.actor) || undefined } }, true);
    };
    return withFreshTokens(send, mutated);
  }

  // Save a post or reel (to "All posts"), or unsave it. Resolves to
  // whether it worked.
  async function savePost(pk, on) {
    return !!(on
      ? await acting(DOC_SAVE, { container_module: 'feed_timeline', media_id: pk })
      : await acting(DOC_UNSAVE, { media_id: pk }));
  }

  // A page of your collections, as Instagram's "Collections" picker lists
  // them, as { items: [{ id, name, cover }], after }, or null on failure.
  async function collections(after) {
    const res = await gql(after ? DOC_COLLECTIONS_MORE : DOC_COLLECTIONS, after ? { after, first: 20 } : { first: 20 }, true);
    const conn = res && res.data && res.data.viewer && res.data.viewer.media_collections;
    if (!conn) return null;
    const cover = (m) => {
      const cands = (m && m.image_versions2 && m.image_versions2.candidates) || [];
      return (cands.find((c) => /_s150x150_/.test(c.url)) || cands[cands.length - 1] || {}).url || '';
    };
    const items = (conn.edges || []).map((e) => e && e.node).filter((n) => n && (n.collection_id || n.id))
      .map((n) => ({ id: String(n.collection_id || n.id), name: n.collection_name || '', cover: cover(n.cover_media) }));
    const info = conn.page_info || {};
    return { items, after: info.has_next_page ? info.end_cursor : null };
  }

  // One page of your saved posts, or of a collection of them (by id), the
  // latest saved first, as { items, after } where `after` is null at the
  // end, or null on failure.
  async function savedPage(collectionId, after) {
    const path = collectionId ? `/api/v1/feed/collection/${collectionId}/posts/` : '/api/v1/feed/saved/posts/';
    const res = await api(after ? `${path}?max_id=${encodeURIComponent(after)}` : path);
    if (!res || !Array.isArray(res.items)) return null;
    // One that can't be read (they go back years) is left out, not the page.
    const read = (e) => {
      try {
        return mediaItem(e && e.media);
      } catch {
        return null;
      }
    };
    const items = res.items.map(read).filter(Boolean);
    for (const it of items) {
      // Being here says so, whether the post does or not.
      it.saved = true;
      if (collectionId && !it.inCollections.includes(collectionId)) it.inCollections.push(collectionId);
    }
    const next = res.more_available && res.next_max_id ? String(res.next_max_id) : null;
    return { items, after: next === after ? null : next }; // (the same again would go round for ever)
  }

  // Add a saved post to one of your collections. Resolves to whether it worked.
  async function addToCollection(collectionId, pk) {
    return !!(await acting(DOC_COLLECTION_ADD, { collection_id: collectionId, media_id: pk }));
  }

  // Take a post out of one of your collections; it stays saved. Resolves to
  // whether it worked.
  async function removeFromCollection(collectionId, pk) {
    return !!(await acting(DOC_COLLECTION_REMOVE, { collection_id: collectionId, media_id: pk }));
  }

  // Make a collection holding the post. Resolves to its id ('' when
  // Instagram doesn't say), or null on failure.
  async function newCollection(name, pk) {
    const got = await acting(DOC_COLLECTION_NEW, { added_media_ids: [pk], name });
    if (!got) return null;
    const id = got.collection_id || got.id || (got.collection && (got.collection.collection_id || got.collection.id));
    return id ? String(id) : '';
  }

  async function likeComment(pk, on) {
    return !!mutated(await gql(on ? DOC_COMMENT_LIKE : DOC_COMMENT_UNLIKE, { input: { comment_id: pk } }, true));
  }

  function toComment(c) {
    if (!c || !c.pk || !c.user) return null;
    noteId(c.user);
    return {
      pk: idOf(c),
      text: c.text || '',
      username: c.user.username,
      pic: c.user.profile_pic_url,
      at: c.created_at,
      likes: c.comment_like_count || 0,
      liked: !!c.has_liked_comment,
      replies: c.child_comment_count || 0,
      pinned: !!c.is_pinned,
      // The post's author liked it (Instagram's "by author" heart).
      byAuthor: !!c.is_liked_by_media_owner,
      gif: gifOf(c.giphy_media_info),
    };
  }

  // A GIF comment's picture, as { url, w, h }, or null. Only Instagram's copy: `images` are Giphy's own addresses.
  function gifOf(g) {
    const sizes = g && g.first_party_cdn_proxied_images;
    const pick = sizes && (sizes.fixed_height || sizes.fixed_width || sizes.original);
    const url = pick && (pick.webp || pick.url);
    return url && /^https:\/\//.test(url) ? { url, w: Number(pick.width) || 0, h: Number(pick.height) || 0 } : null;
  }

  // A page of a post's comments, as { comments, next } where `next` is the
  // cursor for the following page (null at the end), or null on failure.
  async function comments(pk, cursor) {
    let path = `/api/v1/media/${pk}/comments/?can_support_threading=true&permalink_enabled=false`;
    if (cursor) path += `&${cursor.key}=${encodeURIComponent(cursor.value)}`;
    const res = await api(path);
    if (!res || !res.comments) return null;
    const next = res.has_more_headload_comments && res.next_min_id ? { key: 'min_id', value: res.next_min_id }
      : res.has_more_comments && res.next_max_id ? { key: 'max_id', value: res.next_max_id }
      : null;
    return { comments: res.comments.map(toComment).filter(Boolean), next };
  }

  // Replies to a comment, oldest first, paged the same way.
  async function replies(pk, commentPk, cursor) {
    let path = `/api/v1/media/${pk}/comments/${commentPk}/child_comments/`;
    if (cursor) path += `?${cursor.key}=${encodeURIComponent(cursor.value)}`;
    const res = await api(path);
    if (!res || !res.child_comments) return null;
    const next = res.has_more_tail_child_comments && res.next_max_child_cursor ? { key: 'max_id', value: res.next_max_child_cursor }
      : res.has_more_head_child_comments && res.next_min_child_cursor ? { key: 'min_id', value: res.next_min_child_cursor }
      : null;
    return { comments: res.child_comments.map(toComment).filter(Boolean), next };
  }

  // Post a comment, or a reply to comment `replyTo`. Resolves to the new
  // comment, or null if it failed.
  async function addComment(pk, text, replyTo, token) {
    const data = { comment_text: text, media_id: pk, tracking_token: token || undefined };
    if (replyTo) data.replied_to_comment_id = '@REPLY@';
    // Instagram sends the id as a JSON number; ids are too long for a
    // JavaScript number, so write its digits into the JSON directly.
    let variables = JSON.stringify({ data, root_connections: [] });
    if (replyTo && /^\d+$/.test(replyTo)) variables = variables.replace('"@REPLY@"', replyTo);
    const root = mutated(await gql(DOC_COMMENT, variables, true));
    return root ? toComment(root.comment || root) : null;
  }

  // Like or unlike a story (the heart, which its author sees in the viewer list).
  async function likeStory(pk, on) {
    return !!mutated(await gql(on ? DOC_STORY_LIKE : DOC_STORY_UNLIKE, { input: { media_id: pk } }, true));
  }

  // Who has seen one of your own stories, a page at a time, as Instagram's
  // viewer list shows them: { count, viewers, next }, or null on failure.
  async function storyViewers(pk, after) {
    const data = await api(`/api/v1/media/${pk}/list_reel_media_viewer/${after ? `?max_id=${encodeURIComponent(after)}` : ''}`);
    if (!data || !Array.isArray(data.viewers)) return null;
    const viewers = data.viewers.filter((v) => v.user && v.user.username).map((v) => ({
      username: v.user.username,
      name: v.user.full_name || '',
      pic: v.user.profile_pic_url || '',
      liked: !!v.has_liked,
      reply: v.reply_text || '',
    }));
    return { count: data.total_viewer_count ?? data.user_count ?? viewers.length, viewers, next: data.next_max_id || null };
  }

  // The logged-in account's id.
  const me = () => (document.cookie.match(/(?:^|; )ds_user_id=(\d+)/) || [])[1] || '';
  // The account a reel is by: its id, unless it is a highlight, whose
  // owner comes with its stories.
  const highlightOwners = new Map(); // highlight reel id -> user id
  const ownerOf = (reel) => (reel.highlight ? highlightOwners.get(reel.id) || '' : reel.id);

  // An "offline threading id", which a message sent to the DMs carries: the
  // time in ms shifted left 22 bits, plus random bits.
  const otid = () => String((BigInt(Date.now()) << 22n) | BigInt(Math.floor(Math.random() * 4194304)));
  // Where a message goes: a person (`to.id`, their user id) or a group
  // (`to.thread`, `to.id` its thread id), as Instagram's share sheet sends it.
  const sendData = (to, id) => ({
    forwarded_from_thread_id: null,
    is_forwarded_from_own_message: null,
    offline_threading_id: id,
    recipient_users: to.thread ? null : JSON.stringify([String(to.id)]),
    thread_id: to.thread ? String(to.id) : null,
  });

  // Reply to a story in the author's DMs, with text or a reaction emoji,
  // as Instagram's own viewer does. Resolves to whether it was sent.
  async function replyToStory(pk, reelId, userId, text, emoji) {
    const id = otid();
    const variables = {
      data: {
        is_shh_mode: false,
        media_id: pk,
        reaction_emoji: emoji || null,
        reel_id: reelId,
        sampled: false,
        share_client_context: id,
        text: text ? { sensitive_string_value: text } : null,
      },
      send_data: sendData({ id: userId }, id),
    };
    return !!mutated(await gql(DOC_STORY_REPLY, variables, true));
  }

  // Send a story (`pk`, of reel `reelId`) or a post to someone's DMs, as the
  // paper plane in Instagram's viewer and feed does. `to`: a recipient as
  // shareRecipients lists them. Resolves to whether it was sent.
  async function sendStory(pk, reelId, to) {
    const id = otid();
    return !!mutated(await gql(DOC_STORY_SHARE, {
      data: {
        is_shh_mode: false,
        mutation_token: id,
        nullable_text: null,
        reel_id: reelId,
        sampled: false,
        share_client_context: id,
        story_media_id: pk,
        story_share_type: null,
      },
      send_data: { ...sendData(to, id), reply_to_message_id: null },
    }, true));
  }
  async function sendPost(pk, to) {
    const id = otid();
    return !!mutated(await gql(DOC_MEDIA_SHARE, { data: { media_id: pk }, send_data: sendData(to, id) }, true));
  }
  // A text message to `to`, as Instagram's share sheet sends what's typed in
  // its message box: on its own, after the post. Resolves to whether it was sent.
  async function sendText(to, text) {
    return !!mutated(await gql(DOC_TEXT_SEND, {
      commands: null,
      forwarded_from_thread_id: null,
      ig_thread_igid: to.thread ? String(to.id) : null,
      is_forwarded_from_own_message: null,
      mentioned_user_ids: null,
      mentions: null,
      offline_threading_id: otid(),
      recipient_igids: to.thread ? null : [String(to.id)],
      replied_to_item_id: null,
      reply_to_message_id: null,
      send_attribution: 'igd_web_share_sheet:comment',
      text: { sensitive_string_value: text },
    }, true));
  }

  // Whom you can send to, as Instagram's share sheet lists them: the people
  // and groups you message most (shareRecipients), or those matching a search
  // (searchRecipients). Each { id, thread, name, sub, pics }: a group
  // (`thread`) has its thread id and up to two members' pictures, a person
  // their user id, name, username (`sub`) and picture. Null on failure.
  function recipientOf(x) {
    if (x && x.thread_id) {
      const pics = (x.users || []).map((u) => u && u.profile_pic_url).filter(Boolean).slice(0, 2);
      return { id: String(x.thread_id), thread: true, name: x.thread_title || 'Group', sub: '', pics: pics.length ? pics : [x.thread_image_url || ''] };
    }
    if (x && x.pk && x.username) {
      return { id: String(x.pk), thread: false, name: x.full_name || x.username, sub: x.username, pics: [x.profile_pic_url || ''] };
    }
    return null;
  }
  // On a missing result (null or undefined), read the session tokens once more
  // and ask again, as they may have rotated. Not after pushback, which fresh
  // tokens don't help.
  async function withFreshTokens(send, of) {
    const account = me();
    const got = of(await send());
    if (got != null || heldBack() || me() !== account) return got;
    cachedTokens = null;
    return of(await send());
  }
  async function shareRecipients() {
    const got = await withFreshTokens(
      () => gql(DOC_SHARE_RECENT, { input: { count_per_page: 20, is_private_share: false, views: ['RESHARE_SHARE_SHEET'] } }, true),
      (res) => res && res.data && res.data.get_paginated_share_sheet_ranked_items);
    return got ? (got.ranked_items || []).map(recipientOf).filter(Boolean) : null;
  }
  async function searchRecipients(text) {
    const got = await withFreshTokens(
      () => gql(DOC_SHARE_SEARCH, { search_text: text }, true),
      (res) => res && res.data && res.data.xfb_combinedIGSearchQuery);
    return got ? [...(got.search_messenger_contact_v2 || []), ...(got.search_thread_metadata_v2 || [])].map(recipientOf).filter(Boolean) : null;
  }

  const cards = new Map(); // user id -> { at, job: Promise<card | null> }
  const CARD_POSTS = 9;
  const CARD_TTL_MS = 30 * 60 * 1000;
  // Fetched when a card is about to show, never on the way past a name, and
  // only for accounts whose id the posts, comments or manager gave: finding
  // an id means fetching the whole profile page.
  function cardData(user, id = userIds.get(user)) {
    if (!id) {
      report('Hover', 'Skipped, no account ID');
      return Promise.resolve(null);
    }
    const hit = cards.get(id);
    if (hit && Date.now() - hit.at < CARD_TTL_MS) {
      report('Hover', 'Reusing previous lookup');
      return hit.job;
    }
    // Instagram's card query has only the latest three posts; the profile's
    // own grid query has its first nine as the profile shows them (pinned
    // first). Private accounts you don't follow have only the card's. A grid
    // already loaded (the profile visited, or an earlier card) does without
    // asking again, while the card's latest posts are all in it.
    const held = heldFirstPage(user);
    if (!allowBackground(held ? 1 : 2)) {
      report('Hover', heldBack() ? 'Skipped, background paused' : 'Skipped, minute limit');
      return Promise.resolve(null);
    }
    const nineOf = (items) => (items && items.length
      ? items.slice(0, CARD_POSTS).map((it) => ({ code: it.code, thumb: smallThumb(it.thumbs) }))
      : null);
    let landed = null; // the grid's answer, once it has one: { items }
    const fetchGrid = () => profilePage(user, null, { background: true })
      .then((p) => p && p.items, () => null)
      .then((items) => (landed = { items }).items);
    const grid = held ? null : fetchGrid();
    const job = userCard(id)
      .then((c) => {
        if (!c) return null;
        c.id = id;
        // A saved name may now belong to someone else. Only the ID query
        // is authoritative for that account's photos.
        if (c.username !== user) return c;
        if (held && c.recent.every((p) => held.some((it) => it.code === p.code))) {
          c.recent = nineOf(held) || c.recent;
          return c;
        }
        if (landed) {
          c.recent = nineOf(landed.items) || c.recent;
          return c;
        }
        // The card shows now, with the card query's three; the grid's nine
        // take their place when they come.
        c.more = (grid || fetchGrid()).then((items) => {
          c.recent = nineOf(items) || c.recent;
          c.more = null;
        });
        return c;
      })
      .catch(() => {
        report('Hover', 'Could not read card data');
        return null;
      });
    cards.set(id, { at: Date.now(), job });
    job.then((got) => { if (!got) cards.delete(id); });
    return job;
  }

  // The smallest of a post's pictures (largest first) that is still sharp
  // in a third of the card.
  function smallThumb(thumbs) {
    const ok = (thumbs || []).filter((t) => t.width >= 240 && t.height >= 240);
    return ((ok.length ? ok[ok.length - 1] : (thumbs || [])[0]) || {}).url || '';
  }

  // ---- Account ids --------------------------------------------------------

  const userIds = new Map(); // username -> user id, as far as known
  let idListener;
  function onUserId(fn) { idListener = fn; }

  // Posts and comments say whose they are: noted, so a profile card for
  // their names needs no lookup.
  function noteId(user) {
    if (!user?.username || userIds.has(user.username)) return;
    const id = (typeof user.pk === 'string' && user.pk) || user.pk_id || user.pk || user.id;
    if (!id) return;
    userIds.set(user.username, String(id));
    idListener?.(user.username);
  }

  // Whether you made an account a favourite. Instagram's web app has no list
  // of them any more (/api/v1/friendships/feed_favorites/ is gone), but it
  // says so with every post in the home feeds (each author of a collab post)
  // and on a profile card. Only those are passed on, as other responses may
  // say false by default: to the listeners, as (id, username, on), for
  // favourites.js to keep a list from. Not if another account than `asker`,
  // who asked, has logged in since.
  const favListeners = [];
  const watchFavourites = (fn) => {
    favListeners.push(fn);
  };
  function noteFavourite(user, asker, takenAt) {
    const fs = user && user.friendship_status;
    if (asker !== me() || !fs || typeof fs.is_feed_favorite !== 'boolean' || !user.username || !(user.pk || user.pk_id || user.id)) return;
    const id = idOf(user);
    for (const fn of favListeners) fn(id, user.username, fs.is_feed_favorite, takenAt);
  }

  // What Instagram's hover card on a name shows: the account, its counts,
  // whether you follow each other, and its latest three posts, as
  // { username, fullName, pic, verified, private, posts, followers,
  // following, youFollow, followsYou, favourite, recent: [{ code, thumb }] },
  // or null on failure.
  async function userCard(userId) {
    // Only profile cards ask, which nobody waits for: background.
    const send = () => gql(DOC_USER_CARD, { userID: String(userId) }, true, { background: true });
    const of = (res) => {
      const result = res?.data?.xig_user_by_igid_v2;
      if (res && !result && !res.errors?.length) report('Profile card', 'Response missing card');
      return result;
    };
    const asker = me();
    const got = await withFreshTokens(send, of);
    const u = got && got.user_dict;
    if (!u || !u.username) {
      if (got) report('Profile card', 'Response missing user details');
      return null;
    }
    report('Profile card', 'User details received');
    noteFavourite(u, asker);
    const fs = u.friendship_status || {};
    // Square crops, a little larger than the card shows them.
    const thumb = (cands) => {
      const square = cands.filter((c) => /[?&]stp=c[\d.]+a_/.test(c.url));
      const pool = square.length ? square : cands;
      return (pool.find((c) => /_s320x320_/.test(c.url)) || pool.find((c) => /_s240x240_/.test(c.url)) || pool[0] || {}).url || '';
    };
    const edges = (got.polaris_ordered_timeline_connection && got.polaris_ordered_timeline_connection.edges) || [];
    return {
      username: u.username,
      fullName: u.full_name || '',
      pic: (u.hd_profile_pic_url_info && u.hd_profile_pic_url_info.url) || u.profile_pic_url || '',
      verified: !!u.is_verified,
      private: u.is_private,
      posts: u.media_count == null ? null : u.media_count,
      followers: u.follower_count == null ? null : u.follower_count,
      following: u.following_count == null ? null : u.following_count,
      youFollow: !!fs.following,
      followsYou: !!fs.followed_by,
      requested: !!fs.outgoing_request, // asked to follow a private account
      favourite: !!fs.is_feed_favorite,
      recent: edges.map((e) => e && e.node && e.node.media_dict).filter((m) => m && m.code)
        .slice(0, 3)
        .map((m) => ({ code: m.code, thumb: thumb((m.image_versions2 && m.image_versions2.candidates) || []) })),
    };
  }

  // Ids come with the posts in a feed (noteId). For anyone else, the only
  // lookup left on the web (web_profile_info is gone) is the profile page,
  // which is large, so it is fetched on click rather than on hover.
  async function lookUpId(user, opts) {
    if (userIds.has(user)) return userIds.get(user);
    const page = await request(`/${encodeURIComponent(user)}/`, { credentials: 'include' }, { ...opts, text: true });
    const id = ((page || '').match(/"profile_id":"(\d+)"/) || [])[1];
    if (id) noteId({ username: user, pk: id });
    return id || null;
  }

  return {
    api, gql, followingPage, relationships, withFreshTokens, allowBackground, heldBack, appOnlyNotifications, recentPosts, reelsPage, explorePage, profilePage, heldFirstPage, heldProfilePage, profileTabPage, complete, searchPage, reelByCode, postPage, feedPage, songFor,
    report, diagnosticReport, cardData, CARD_POSTS, userIds, onUserId, lookUpId, userCard, watchFavourites, me, highlightOwners, ownerOf, likeStory, storyViewers, replyToStory,
    sendStory, sendPost, sendText, shareRecipients, searchRecipients,
    likeMedia, likeComment, comments, replies, addComment, savePost, savedPage, collections, addToCollection, removeFromCollection, newCollection, follow,
  };
})();
