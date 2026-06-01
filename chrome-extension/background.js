const HOST_NAME = "dev.turtywurty.browser_rpc";

let port = null;
let addonCache = null;
let lastSentKey = "";

async function getAddons() {
  if (addonCache) return addonCache;

  const response = await fetch(chrome.runtime.getURL("addons.json"));
  addonCache = await response.json();
  return addonCache;
}

function hostMatches(url, addon) {
  return addon.hosts?.some(
    (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
  );
}

async function getAddonForUrl(url) {
  const addons = await getAddons();
  return addons.find((addon) => hostMatches(url, addon)) ?? null;
}

function buildDefaultEnabledAddons(addons) {
  return Object.fromEntries(addons.map((addon) => [addon.id, true]));
}

function buildDefaultClientIds(addons) {
  return Object.fromEntries(addons.map((addon) => [addon.id, addon.clientId]));
}

async function getSettings() {
  const addons = await getAddons();

  return chrome.storage.sync.get({
    enabledAddons: buildDefaultEnabledAddons(addons),
    clientIds: buildDefaultClientIds(addons),
  });
}

function applyTemplate(value, tab) {
  if (typeof value === "string") {
    return value
      .replaceAll("{title}", tab.title ?? "")
      .replaceAll("{url}", tab.url ?? "");
  }

  if (Array.isArray(value)) {
    return value.map((item) => applyTemplate(item, tab));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        applyTemplate(item, tab),
      ]),
    );
  }

  return value;
}

function buildFallbackActivity(addon, tab) {
  return {
    site: addon.id,
    title: tab.title,
    url: tab.url,
    ...applyTemplate(addon.fallbackActivity ?? {}, tab),
  };
}

function attachClientId(activity, addon, settings) {
  if (!activity) return activity;

  const clientId = settings.clientIds?.[addon.id] || addon.clientId;
  if (!clientId) return activity;

  return {
    ...activity,
    site: activity.site || addon.id,
    clientId: activity.clientId || clientId,
  };
}

function getPort() {
  if (port) return port;

  port = chrome.runtime.connectNative(HOST_NAME);

  port.onMessage.addListener((msg) => {
    console.log("Native response:", msg);
  });

  port.onDisconnect.addListener(() => {
    console.error(
      "Native disconnected",
      chrome.runtime.lastError ? chrome.runtime.lastError.message : "no error",
    );
    port = null;
  });

  return port;
}

async function isFocusedActiveTab(tab) {
  if (!tab?.id || !tab.active || !tab.windowId) return false;

  const window = await chrome.windows.get(tab.windowId);
  return window.focused;
}

async function requestContentActivity(tab, addon) {
  try {
    return await chrome.tabs.sendMessage(tab.id, {
      type: "GET_ACTIVITY",
    });
  } catch (err) {
    if (!addon.contentScript) throw err;
    console.warn(
      `Initial ${addon.id} activity request failed, reinjecting content script:`,
      err,
    );
  }

  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    files: [addon.contentScript],
  });

  return chrome.tabs.sendMessage(tab.id, {
    type: "GET_ACTIVITY",
  });
}

async function getActivityFromTab(tab) {
  if (!tab?.url) return null;

  const url = new URL(tab.url);
  const addon = await getAddonForUrl(url);
  if (!addon) return null;

  const settings = await getSettings();
  if (!settings.enabledAddons[addon.id]) return null;

  if (!addon.contentScript) {
    return attachClientId(buildFallbackActivity(addon, tab), addon, settings);
  }

  try {
    const activity = await requestContentActivity(tab, addon);
    const merged = {
      ...buildFallbackActivity(addon, tab),
      ...activity,
    };

    if (activity) {
      if (activity.smallImageKey === undefined) {
        delete merged.smallImageKey;
      }
      if (activity.smallImageText === undefined) {
        delete merged.smallImageText;
      }
      if (activity.media === undefined) {
        delete merged.media;
      }
      if (activity.buttons === undefined) {
        delete merged.buttons;
      }
    }

    return attachClientId(merged, addon, settings);
  } catch (err) {
    console.warn(`Could not get ${addon.id} activity:`, err);
    return attachClientId(buildFallbackActivity(addon, tab), addon, settings);
  }
}

function postNativeMessage(message) {
  const key = JSON.stringify(message);
  if (key === lastSentKey) return;

  lastSentKey = key;
  getPort().postMessage(message);
}

async function sendActivity(tab) {
  if (!(await isFocusedActiveTab(tab))) return;

  const activity = await getActivityFromTab(tab);
  if (!activity) {
    return;
  }

  postNativeMessage(activity);
  console.log("Sent activity:", activity);
}

async function sendRawActivity(activity, tab) {
  if (!activity || !tab?.url) return;
  if (!(await isFocusedActiveTab(tab))) return;

  const url = new URL(tab.url);
  const addon = await getAddonForUrl(url);
  if (!addon) return;

  const settings = await getSettings();
  if (!settings.enabledAddons[addon.id]) return;

  const activityWithClientId = attachClientId(activity, addon, settings);

  postNativeMessage(activityWithClientId);
  console.log("Sent live activity:", activityWithClientId);
}

async function refreshActiveTabActivity() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;

  await sendActivity(tab);
}

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const tab = await chrome.tabs.get(activeInfo.tabId);
  await sendActivity(tab);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete") {
    sendActivity(tab);
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;

  chrome.tabs.query({ active: true, windowId }, ([tab]) => {
    if (tab) sendActivity(tab);
  });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync") return;
  if (!changes.enabledAddons && !changes.clientIds) return;

  refreshActiveTabActivity();
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== "ACTIVITY_UPDATE") return;
  if (!sender.tab?.active) return;

  sendRawActivity(message.activity, sender.tab);
});
