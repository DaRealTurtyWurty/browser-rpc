let addons = [];

async function getAddons() {
  const response = await fetch(chrome.runtime.getURL("addons.json"));
  return response.json();
}

function hostMatches(url, addon) {
  return addon.hosts?.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
}

function getAddonForUrl(url) {
  return addons.find((addon) => hostMatches(url, addon)) ?? null;
}

function buildDefaultEnabledAddons() {
  return Object.fromEntries(addons.map((addon) => [addon.id, true]));
}

function formatSeconds(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return "Unavailable";
  }

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

async function getSettings() {
  return chrome.storage.sync.get({
    enabledAddons: buildDefaultEnabledAddons(),
  });
}

function renderAddonToggles() {
  const container = document.getElementById("addons");

  for (const addon of addons) {
    const label = document.createElement("label");

    const span = document.createElement("span");
    span.textContent = addon.label;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = addon.id;

    label.append(span, checkbox);
    container.append(label);
  }
}

async function loadSettings() {
  const result = await getSettings();

  for (const addon of addons) {
    const checkbox = document.getElementById(addon.id);
    checkbox.checked = result.enabledAddons[addon.id] ?? true;
  }
}

async function saveSettings() {
  const enabledAddons = {};

  for (const addon of addons) {
    enabledAddons[addon.id] = document.getElementById(addon.id).checked;
  }

  await chrome.storage.sync.set({
    enabledAddons,
  });

  await renderCurrentTab();
}

function setText(id, value) {
  document.getElementById(id).textContent = value;
}

async function getCurrentActivity(tab, settings) {
  if (!tab?.url) {
    return null;
  }

  const url = new URL(tab.url);
  const addon = getAddonForUrl(url);
  if (!addon) return null;

  if (!settings.enabledAddons[addon.id]) {
    return {
      site: addon.id,
      title: "Disabled",
      state: `${addon.label} addon is turned off`,
      media: null,
    };
  }

  if (!addon.contentScript) {
    return {
      site: addon.id,
      title: tab.title,
      state: addon.label,
      media: null,
    };
  }

  try {
    return await chrome.tabs.sendMessage(tab.id, { type: "GET_ACTIVITY" });
  } catch (error) {
    return {
      site: addon.id,
      title: tab.title,
      state: "Could not read page state",
      media: null,
    };
  }
}

async function renderCurrentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const settings = await getSettings();
  const activity = await getCurrentActivity(tab, settings);

  if (!tab || !activity) {
    setText("currentSite", "Unavailable");
    setText("currentTitle", "Unavailable");
    setText("currentState", "Unavailable");
    setText("currentTime", "Unavailable");
    return;
  }

  setText("currentSite", activity.site || "Unknown");
  setText("currentTitle", activity.title || tab.title || "Unknown");
  setText("currentState", activity.state || activity.details || "Unknown");

  if (activity.media?.duration > 0) {
    const current = formatSeconds(activity.media.currentTime);
    const duration = formatSeconds(activity.media.duration);
    setText("currentTime", `${current} / ${duration}`);
    return;
  }

  setText("currentTime", "No media timing available");
}

document.addEventListener("DOMContentLoaded", async () => {
  addons = await getAddons();

  renderAddonToggles();
  await loadSettings();
  await renderCurrentTab();

  for (const addon of addons) {
    document.getElementById(addon.id).addEventListener("change", saveSettings);
  }
});
