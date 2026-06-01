(() => {
  if (window.browserRpcYouTubeLoaded) {
    return;
  }

  window.browserRpcYouTubeLoaded = true;

  const PLAYBACK_SYNC_INTERVAL_MS = 15000;
  let cachedClipBoundsUrl = "";
  let cachedClipBounds = null;

  function buildHomeActivity() {
    return {
      site: "youtube",
      title: document.title,
      url: location.href,
      details: "Browsing YouTube",
      state: "Looking for something to watch",
      largeImageKey: "youtube",
      largeImageText: "YouTube",
    };
  }

  function buildMediaTimestamps(video, isLive = false) {
    if (!video || video.paused) {
      return {
        startTimestamp: 0,
        endTimestamp: 0,
      };
    }

    const currentTime = Number.isFinite(video.currentTime)
      ? video.currentTime
      : 0;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const playbackRate =
      Number.isFinite(video.playbackRate) && video.playbackRate > 0
        ? video.playbackRate
        : 1;

    if (duration <= 0 || currentTime < 0 || currentTime > duration) {
      return {
        startTimestamp: 0,
        endTimestamp: 0,
      };
    }

    const now = Date.now();
    if (isLive) {
      return {
        startTimestamp: Math.floor(now - (currentTime / playbackRate) * 1000),
        endTimestamp: 0,
      };
    }

    return {
      startTimestamp: Math.floor(now - (currentTime / playbackRate) * 1000),
      endTimestamp: Math.floor(
        now + ((duration - currentTime) / playbackRate) * 1000,
      ),
    };
  }

  function buildClipMediaState(video, clipBounds) {
    if (!clipBounds) {
      const timestamps = buildMediaTimestamps(video);
      return {
        currentTime: video ? Math.floor(video.currentTime) : 0,
        duration:
          video && Number.isFinite(video.duration)
            ? Math.floor(video.duration)
            : 0,
        startTimestamp: timestamps.startTimestamp,
        endTimestamp: timestamps.endTimestamp,
      };
    }

    const clipStart = clipBounds.startTime;
    const clipEnd = clipBounds.endTime;
    const clipDuration = Math.max(0, clipEnd - clipStart);
    const rawCurrentTime =
      video && Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const clippedCurrentTime = Math.min(
      Math.max(rawCurrentTime, clipStart),
      clipEnd,
    );
    const currentTime = Math.max(0, clippedCurrentTime - clipStart);

    if (!video || video.paused || clipDuration <= 0) {
      return {
        currentTime: Math.floor(currentTime),
        duration: Math.floor(clipDuration),
        startTimestamp: 0,
        endTimestamp: 0,
      };
    }

    const playbackRate =
      Number.isFinite(video.playbackRate) && video.playbackRate > 0
        ? video.playbackRate
        : 1;
    const now = Date.now();

    return {
      currentTime: Math.floor(currentTime),
      duration: Math.floor(clipDuration),
      startTimestamp: Math.floor(now - (currentTime / playbackRate) * 1000),
      endTimestamp: Math.floor(
        now + ((clipDuration - currentTime) / playbackRate) * 1000,
      ),
    };
  }

  function buildVideoActivity(videoId) {
    const url = location.href;
    const video = document.querySelector("video");
    const isLive = document.querySelector(".ytp-live") !== null;
    const timestamps = buildMediaTimestamps(video, isLive);
    const title = getWatchVideoTitle();

    const channel =
      document
        .querySelector("ytd-watch-metadata #owner ytd-channel-name a")
        ?.textContent?.trim() ??
      document
        .querySelector("#above-the-fold #owner ytd-channel-name a")
        ?.textContent?.trim() ??
      document
        .querySelector("yt-formatted-string#text.ytd-channel-name")
        ?.textContent?.trim() ??
      document
        .querySelector("link[itemprop='name']")
        ?.getAttribute("content")
        ?.trim() ??
      document
        .querySelector("meta[itemprop='author']")
        ?.getAttribute("content")
        ?.trim() ??
      "";
    const channelPath =
      document
        .querySelector("ytd-watch-metadata #owner ytd-channel-name a")
        ?.getAttribute("href") ??
      document
        .querySelector("#above-the-fold #owner ytd-channel-name a")
        ?.getAttribute("href") ??
      "";
    const channelUrl = channelPath
      ? new URL(channelPath, location.origin).href
      : "";

    const thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const isPaused = video ? video.paused : true;
    const state = isLive ? "Live" : channel || (isPaused ? "Paused" : title);

    return {
      site: "youtube",
      title,
      url,
      details: title,
      state,
      largeImageKey: thumbnail || "youtube",
      largeImageText: title,
      smallImageKey: isPaused ? "pause" : "youtube",
      smallImageText: isPaused ? "Paused" : "YouTube",
      buttons: [
        {
          label: "Watch Video",
          url,
        },
        channelUrl
          ? {
              label: "View Channel",
              url: channelUrl,
            }
          : null,
      ].filter(Boolean),
      media: {
        channel,
        thumbnail,
        currentTime: video ? Math.floor(video.currentTime) : 0,
        duration:
          video && Number.isFinite(video.duration)
            ? Math.floor(video.duration)
            : 0,
        startTimestamp: timestamps.startTimestamp,
        endTimestamp: timestamps.endTimestamp,
        paused: isPaused,
        isLive,
      },
    };
  }

  function buildChannelActivity() {
    const channelName = getChannelPageName();
    const thumbnail = getChannelThumbnail();

    return {
      site: "youtube",
      title: channelName,
      url: location.href,
      details: "Viewing a YouTube channel",
      state: channelName,
      largeImageKey: thumbnail || "youtube",
      largeImageText: channelName,
      smallImageKey: "youtube",
      smallImageText: "YouTube",
      buttons: [
        {
          label: "View Channel",
          url: location.href,
        },
      ],
    };
  }

  function buildFeedActivity() {
    const feedType = location.pathname.split("/")[2] || "feed";
    const feedName =
      document
        .querySelector("h1.ytd-simple-menu-header-renderer")
        ?.textContent?.trim() ||
      feedType.charAt(0).toUpperCase() + feedType.slice(1);

    return {
      site: "youtube",
      title: feedName,
      url: location.href,
      details: `Browsing ${feedName} feed`,
      largeImageKey: "youtube",
      largeImageText: "YouTube",
    };
  }

  function buildPlaylistActivity() {
    const playlistName =
      document
        .querySelector("h1#title.ytd-playlist-sidebar-primary-info-renderer")
        ?.textContent?.trim() ||
      document
        .querySelector("h1#title.ytd-playlist-header-renderer")
        ?.textContent?.trim() ||
      "Playlist";
    const isWatchLater = location.search.includes("list=WL");
    const isLikedVideos = location.search.includes("list=LL");

    const params = new URLSearchParams(location.search);
    const playlistId = params.get("list");
    const isMix =
      playlistId?.startsWith("RD") || params.get("start_radio") === "1";

    const details = isWatchLater
      ? "Viewing Watch Later"
      : isLikedVideos
        ? "Viewing Liked Videos"
        : isMix
          ? "Listening to a Mix"
          : `Viewing ${playlistName} playlist`;

    const isSpecialPlaylist = isWatchLater || isLikedVideos || isMix;

    const url = new URL(location.href);

    return {
      site: "youtube",
      title: isMix ? "YouTube Mix" : playlistName,
      url: location.href,
      details,
      largeImageKey: "youtube",
      largeImageText: isMix ? "YouTube Mix" : playlistName,
      buttons: !isSpecialPlaylist
        ? [
            {
              label: "View Playlist",
              url,
            },
          ]
        : [],
    };
  }

  function buildClipsActivity() {
    const video = document.querySelector("video");
    const clipBounds = getClipBounds();
    const clipMediaState = buildClipMediaState(video, clipBounds);
    const channel =
      document
        .querySelector("ytd-watch-metadata #owner ytd-channel-name a")
        ?.textContent?.trim() ??
      document
        .querySelector("#above-the-fold #owner ytd-channel-name a")
        ?.textContent?.trim() ??
      document
        .querySelector("yt-formatted-string#text.ytd-channel-name")
        ?.textContent?.trim() ??
      document
        .querySelector("link[itemprop='name']")
        ?.getAttribute("content")
        ?.trim() ??
      document
        .querySelector("meta[itemprop='author']")
        ?.getAttribute("content")
        ?.trim() ??
      "";
    const channelPath =
      document
        .querySelector("ytd-watch-metadata #owner ytd-channel-name a")
        ?.getAttribute("href") ??
      document
        .querySelector("#above-the-fold #owner ytd-channel-name a")
        ?.getAttribute("href") ??
      "";
    const channelUrl = channelPath
      ? new URL(channelPath, location.origin).href
      : "";

    const header = document.querySelector("ytd-clip-detail-header-renderer");

    const thumbnailElement =
      header?.shadowRoot?.querySelector("img#img") ??
      header?.querySelector("img#img") ??
      document.querySelector("ytd-clip-detail-header-renderer img#img");

    const clipTitle = getClipTitle(header);
    const thumbnail = getClipThumbnail(thumbnailElement);
    const isPaused = video ? video.paused : true;

    return {
      site: "youtube",
      title: clipTitle,
      url: location.href,
      details: `Watching a clip from ${channel}`,
      state: clipTitle,
      largeImageKey: thumbnail || "youtube",
      largeImageText: clipTitle,
      smallImageKey: isPaused ? "pause" : "youtube",
      smallImageText: isPaused ? "Paused" : "YouTube",
      buttons: [
        {
          label: "Watch Clip",
          url: location.href,
        },
        channelUrl
          ? {
              label: "View Channel",
              url: channelUrl,
            }
          : null,
      ].filter(Boolean),
      media: {
        channel,
        thumbnail,
        currentTime: clipMediaState.currentTime,
        duration: clipMediaState.duration,
        startTimestamp: clipMediaState.startTimestamp,
        endTimestamp: clipMediaState.endTimestamp,
        paused: isPaused,
        clipStartTime: clipBounds?.startTime ?? 0,
        clipEndTime: clipBounds?.endTime ?? 0,
      },
    };
  }

  function buildPlainPageActivity() {
    const pageName = getPlainPageName();

    const headerImage = document.querySelector(
      ".ytPageHeaderViewModelHeadline yt-content-preview-image-view-model img",
    );
    const image =
      normalizeUrl(headerImage?.src) ||
      normalizeUrl(headerImage?.currentSrc) ||
      normalizeUrl(headerImage?.getAttribute("src")) ||
      normalizeUrl(headerImage?.getAttribute("data-thumb")) ||
      normalizeUrl(headerImage?.getAttribute("data-src")) ||
      "youtube";

    return {
      site: "youtube",
      title: pageName,
      url: location.href,
      details: `Viewing ${pageName}`,
      state: pageName,
      largeImageKey: image,
      largeImageText: pageName,
      smallImageKey: "youtube",
      smallImageText: "YouTube",
    };
  }

  function buildReportHistoryActivity() {
    return {
      site: "youtube",
      title: "Report History",
      url: location.href,
      details: "Viewing Report History",
      state: "Report History",
      largeImageKey: "youtube",
      largeImageText: "YouTube",
      smallImageKey: "youtube",
      smallImageText: "YouTube",
    };
  }

  function buildChannelSubpageActivity(subpageName) {
    const channelName = getChannelPageName();

    return {
      site: "youtube",
      title: `${channelName} - ${subpageName}`,
      url: location.href,
      details: `Viewing ${subpageName} of ${channelName}`,
      state: subpageName,
      largeImageKey: "youtube",
      largeImageText: channelName,
      smallImageKey: "youtube",
      smallImageText: "YouTube",
    };
  }

  function buildShortsActivity() {
    const url = location.href;
    const video = document.querySelector("video");
    const isLive = document.querySelector(".ytp-live") !== null;
    const timestamps = buildMediaTimestamps(video, isLive);
    const title = getWatchVideoTitle();

    const channel =
      document
        .querySelector("ytd-watch-metadata #owner ytd-channel-name a")
        ?.textContent?.trim() ??
      document
        .querySelector("#above-the-fold #owner ytd-channel-name a")
        ?.textContent?.trim() ??
      document
        .querySelector("yt-formatted-string#text.ytd-channel-name")
        ?.textContent?.trim() ??
      document
        .querySelector("link[itemprop='name']")
        ?.getAttribute("content")
        ?.trim() ??
      document
        .querySelector("meta[itemprop='author']")
        ?.getAttribute("content")
        ?.trim() ??
      "";
    const channelPath =
      document
        .querySelector("ytd-watch-metadata #owner ytd-channel-name a")
        ?.getAttribute("href") ??
      document
        .querySelector("#above-the-fold #owner ytd-channel-name a")
        ?.getAttribute("href") ??
      "";
    const channelUrl = channelPath
      ? new URL(channelPath, location.origin).href
      : "";

    const thumbnail = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    const isPaused = video ? video.paused : true;
    const state = isLive ? "Live" : channel || (isPaused ? "Paused" : title);

    return {
      site: "youtube",
      title,
      url,
      details: title,
      state,
      largeImageKey: thumbnail || "youtube",
      largeImageText: title,
      smallImageKey: isPaused ? "pause" : "youtube",
      smallImageText: isPaused ? "Paused" : "YouTube",
      buttons: [
        {
          label: "Watch Video",
          url,
        },
        channelUrl
          ? {
              label: "View Channel",
              url: channelUrl,
            }
          : null,
      ].filter(Boolean),
      media: {
        channel,
        thumbnail,
        currentTime: video ? Math.floor(video.currentTime) : 0,
        duration:
          video && Number.isFinite(video.duration)
            ? Math.floor(video.duration)
            : 0,
        startTimestamp: timestamps.startTimestamp,
        endTimestamp: timestamps.endTimestamp,
        paused: isPaused,
        isLive,
      },
    };
  }

  function buildActivity() {
    if (isClipsPage()) {
      return buildClipsActivity();
    }

    const videoId = new URLSearchParams(location.search).get("v");

    if (videoId) {
      return buildVideoActivity(videoId);
    }

    if (isFeedPage()) {
      return buildFeedActivity();
    }

    if (isPlaylistPage()) {
      return buildPlaylistActivity();
    }

    if (isChannelPage()) {
      if (location.pathname.includes("/videos")) {
        return buildChannelSubpageActivity("Videos");
      }

      if (location.pathname.includes("/shorts")) {
        return buildChannelSubpageActivity("Shorts");
      }

      if (location.pathname.includes("/playlists")) {
        return buildChannelSubpageActivity("Playlists");
      }

      if (location.pathname.includes("/community")) {
        return buildChannelSubpageActivity("Community");
      }

      if (location.pathname.includes("/streams")) {
        return buildChannelSubpageActivity("Livestreams");
      }

      if (location.pathname.includes("/about")) {
        return buildChannelSubpageActivity("About");
      }

      if (location.pathname.includes("/posts")) {
        return buildChannelSubpageActivity("Posts");
      }

      if (location.pathname.includes("/store")) {
        return buildChannelSubpageActivity("Store");
      }

      return buildChannelActivity();
    }

    if (isPlainPage()) {
      return buildPlainPageActivity();
    }

    if (isReportHistoryPage()) {
      return buildReportHistoryActivity();
    }

    return buildHomeActivity();
  }

  function isReportHistoryPage() {
    return location.pathname.startsWith("/reporthistory");
  }

  function isPlainPage() {
    return (
      location.pathname.startsWith("/gaming") ||
      location.pathname.startsWith("/podcasts") ||
      location.pathname.startsWith("/playables")
    );
  }

  function isClipsPage() {
    return location.pathname.startsWith("/clip");
  }

  function isPlaylistPage() {
    return location.pathname.startsWith("/playlist");
  }

  function isFeedPage() {
    return location.pathname.startsWith("/feed/");
  }

  function isChannelPage() {
    return /^\/(@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)\b/.test(
      location.pathname,
    );
  }

  function firstNonEmpty(...values) {
    return (
      values
        .find((value) => typeof value === "string" && value.trim())
        ?.trim() ?? ""
    );
  }

  function getTextContent(element) {
    return element?.textContent?.replace(/\s+/g, " ").trim() ?? "";
  }

  function normalizeUrl(url) {
    if (!url) return "";
    if (url.startsWith("//")) return `https:${url}`;
    if (url.startsWith("/")) return new URL(url, location.origin).href;
    return url;
  }

  function normalizeClipBound(value, unitHint = "seconds") {
    if (value == null) return null;

    const numericValue =
      typeof value === "number" ? value : Number.parseFloat(String(value));
    if (!Number.isFinite(numericValue) || numericValue < 0) {
      return null;
    }

    return unitHint === "milliseconds" ? numericValue / 1000 : numericValue;
  }

  function buildClipBoundsCandidate(startValue, endValue, unitHint, score = 0) {
    const startTime = normalizeClipBound(startValue, unitHint);
    const endTime = normalizeClipBound(endValue, unitHint);

    if (
      startTime == null ||
      endTime == null ||
      endTime <= startTime ||
      endTime - startTime > 180
    ) {
      return null;
    }

    return { startTime, endTime, score };
  }

  function tryAddClipBoundsCandidate(candidates, source, score = 0) {
    if (!source || typeof source !== "object") return;

    const keyPairs = [
      ["startTimeMs", "endTimeMs", "milliseconds"],
      ["clipStartTimeMs", "clipEndTimeMs", "milliseconds"],
      ["startTimeMillis", "endTimeMillis", "milliseconds"],
      ["startTimeSeconds", "endTimeSeconds", "seconds"],
      ["clipStartTimeSeconds", "clipEndTimeSeconds", "seconds"],
      ["startTimeSec", "endTimeSec", "seconds"],
      ["startTime", "endTime", "seconds"],
    ];

    for (const [startKey, endKey, unitHint] of keyPairs) {
      const candidate = buildClipBoundsCandidate(
        source[startKey],
        source[endKey],
        unitHint,
        score,
      );

      if (candidate) {
        candidates.push(candidate);
      }
    }
  }

  function collectClipBoundsCandidates(
    source,
    candidates,
    path = "",
    seen = new WeakSet(),
  ) {
    if (!source || typeof source !== "object" || seen.has(source)) {
      return;
    }

    seen.add(source);

    const pathScore = path.toLowerCase().includes("clip") ? 10 : 0;
    tryAddClipBoundsCandidate(candidates, source, pathScore);

    for (const [key, value] of Object.entries(source)) {
      if (!value || typeof value !== "object") {
        continue;
      }

      collectClipBoundsCandidates(
        value,
        candidates,
        path ? `${path}.${key}` : key,
        seen,
      );
    }
  }

  function extractClipBoundsFromScripts() {
    const scriptTexts = Array.from(document.scripts)
      .map((script) => script.textContent)
      .filter(Boolean);
    const patterns = [
      /"startTimeMs":"(\d+)"[\s\S]{0,400}?"endTimeMs":"(\d+)"/,
      /"clipStartTimeMs":"(\d+)"[\s\S]{0,400}?"clipEndTimeMs":"(\d+)"/,
      /"startTimeSeconds":(\d+(?:\.\d+)?)[\s\S]{0,400}?"endTimeSeconds":(\d+(?:\.\d+)?)/,
    ];

    for (const text of scriptTexts) {
      for (const pattern of patterns) {
        const match = text.match(pattern);
        if (!match) {
          continue;
        }

        const unitHint = pattern.source.includes("Ms")
          ? "milliseconds"
          : "seconds";
        const candidate = buildClipBoundsCandidate(
          match[1],
          match[2],
          unitHint,
          5,
        );
        if (candidate) {
          return candidate;
        }
      }
    }

    return null;
  }

  function chooseBestClipBounds(candidates) {
    if (!candidates.length) return null;

    return candidates.sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }

      return left.endTime - left.startTime - (right.endTime - right.startTime);
    })[0];
  }

  function getClipBounds() {
    if (cachedClipBoundsUrl === location.href) {
      return cachedClipBounds;
    }

    const candidates = [];
    const dataSources = [
      window.ytInitialData,
      window.ytInitialPlayerResponse,
      window.ytplayer?.config,
      window.ytplayer?.config?.args,
      window.ytcfg?.data_,
    ];

    for (const source of dataSources) {
      collectClipBoundsCandidates(source, candidates);
    }

    const scriptCandidate = extractClipBoundsFromScripts();
    if (scriptCandidate) {
      candidates.push(scriptCandidate);
    }

    cachedClipBoundsUrl = location.href;
    cachedClipBounds = chooseBestClipBounds(candidates);
    return cachedClipBounds;
  }

  function getClipTitle(header) {
    const roots = [header?.shadowRoot, header, document].filter(Boolean);
    const selectors = [
      "ytd-clip-detail-header-renderer yt-formatted-string#title",
      "ytd-clip-detail-header-renderer h1 yt-formatted-string",
      "ytd-clip-detail-header-renderer h1",
      "ytd-clip-detail-header-renderer [role='heading']",
      "ytd-clip-detail-header-renderer #clip-title",
    ];

    for (const root of roots) {
      for (const selector of selectors) {
        const title = getTextContent(root.querySelector(selector));
        if (title) {
          return title;
        }
      }
    }

    return firstNonEmpty(
      document
        .querySelector("meta[property='og:title']")
        ?.getAttribute("content"),
      document.title.replace(" - YouTube", ""),
      "YouTube Clip",
    );
  }

  function getClipThumbnail(thumbnailElement) {
    return firstNonEmpty(
      normalizeUrl(thumbnailElement?.currentSrc),
      normalizeUrl(thumbnailElement?.src),
      normalizeUrl(thumbnailElement?.getAttribute("src")),
      normalizeUrl(thumbnailElement?.getAttribute("data-thumb")),
      normalizeUrl(thumbnailElement?.getAttribute("data-src")),
      normalizeUrl(
        document.querySelector("meta[property='og:image']")?.content,
      ),
      normalizeUrl(
        document.querySelector("meta[name='twitter:image']")?.content,
      ),
      normalizeUrl(document.querySelector("link[rel='image_src']")?.href),
    );
  }

  function getWatchVideoTitle() {
    return firstNonEmpty(
      getTextContent(document.querySelector("h1.title yt-formatted-string")),
      getTextContent(
        document.querySelector("ytd-watch-metadata h1 yt-formatted-string"),
      ),
      getTextContent(document.querySelector("ytd-watch-metadata h1")),
      getTextContent(
        document.querySelector("#above-the-fold h1 yt-formatted-string"),
      ),
      getTextContent(document.querySelector("#above-the-fold h1")),
      document
        .querySelector("meta[property='og:title']")
        ?.getAttribute("content"),
      document.title.replace(" - YouTube", ""),
    );
  }

  function getPlainPageName() {
    return getPlainPageFallbackName();
  }

  function getPlainPageFallbackName() {
    const pathName = location.pathname.toLowerCase();
    if (pathName.startsWith("/playables")) return "Playables";
    if (pathName.startsWith("/gaming")) return "Gaming";
    if (pathName.startsWith("/podcasts")) return "Podcasts";
    return "YouTube";
  }

  function getChannelPageName() {
    const pathName = decodeURIComponent(location.pathname.split("/")[1] ?? "");

    return firstNonEmpty(
      document.querySelector("yt-page-header-renderer #text")?.textContent,
      document.querySelector("yt-page-header-renderer h1")?.textContent,
      document.querySelector("ytd-channel-name #text")?.textContent,
      document
        .querySelector("meta[property='og:title']")
        ?.getAttribute("content"),
      document.title.replace(" - YouTube", ""),
      pathName.startsWith("@") ? pathName : "",
    );
  }

  function getChannelThumbnail() {
    const image = [
      "yt-page-header-renderer yt-decorated-avatar-view-model img",
      "yt-page-header-renderer img",
      "ytd-c4-tabbed-header-renderer #avatar img",
      "ytd-channel-header-renderer #avatar img",
      "ytd-channel-avatar-editor img#img",
      "ytd-channel-renderer img#img",
    ]
      .map((selector) => document.querySelector(selector))
      .find(Boolean);

    if (!image) return "";

    const thumbnail =
      image.currentSrc ||
      image.src ||
      image.getAttribute("src") ||
      image.getAttribute("data-thumb") ||
      image.getAttribute("data-src") ||
      "";

    return normalizeUrl(thumbnail);
  }

  function reportActivity() {
    chrome.runtime.sendMessage({
      type: "ACTIVITY_UPDATE",
      activity: buildActivity(),
    });
  }

  let syncIntervalId = null;

  function stopPlaybackSync() {
    if (syncIntervalId !== null) {
      clearInterval(syncIntervalId);
      syncIntervalId = null;
    }
  }

  function startPlaybackSync() {
    stopPlaybackSync();

    const video = document.querySelector("video");
    if (!video || video.paused) return;

    syncIntervalId = setInterval(() => {
      const currentVideo = document.querySelector("video");
      if (!currentVideo || currentVideo.paused) {
        stopPlaybackSync();
        return;
      }

      reportActivity();
    }, PLAYBACK_SYNC_INTERVAL_MS);
  }

  function attachVideoListeners() {
    const video = document.querySelector("video");
    if (!video || video.dataset.browserRpcBound === "true") return;

    video.dataset.browserRpcBound = "true";

    video.addEventListener("play", () => {
      reportActivity();
      startPlaybackSync();
    });

    video.addEventListener("playing", () => {
      reportActivity();
      startPlaybackSync();
    });

    video.addEventListener("pause", () => {
      stopPlaybackSync();
      reportActivity();
    });

    video.addEventListener("ended", () => {
      stopPlaybackSync();
      reportActivity();
    });

    const events = ["seeked", "loadedmetadata", "ratechange"];
    for (const eventName of events) {
      video.addEventListener(eventName, reportActivity);
    }

    if (!video.paused) {
      startPlaybackSync();
    }

    reportActivity();
  }

  document.addEventListener("yt-navigate-finish", () => {
    reportActivity();
    attachVideoListeners();
  });

  window.addEventListener("popstate", () => {
    reportActivity();
    attachVideoListeners();
  });

  const observer = new MutationObserver(() => {
    attachVideoListeners();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  attachVideoListeners();

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg?.type !== "GET_ACTIVITY") return;

    sendResponse(buildActivity());
  });
})();
