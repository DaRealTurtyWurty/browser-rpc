async function getAddons() {
  const response = await fetch(chrome.runtime.getURL("addons.json"));
  return response.json();
}

function buildDefaultEnabledAddons(addons) {
  return Object.fromEntries(addons.map((addon) => [addon.id, true]));
}

function buildDefaultClientIds(addons) {
  return Object.fromEntries(addons.map((addon) => [addon.id, addon.clientId]));
}

function renderAddonOptions(addons) {
  const container = document.getElementById("addons");

  for (const addon of addons) {
    const row = document.createElement("div");
    row.className = "addon-row";

    const label = document.createElement("label");

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = addon.id;

    label.append(checkbox, ` ${addon.label}`);

    const input = document.createElement("input");
    input.type = "text";
    input.id = `${addon.id}-client-id`;
    input.placeholder = `${addon.label} application ID`;

    row.append(label, input);
    container.append(row);
  }
}

async function loadSettings(addons) {
  const result = await chrome.storage.sync.get({
    enabledAddons: buildDefaultEnabledAddons(addons),
    clientIds: buildDefaultClientIds(addons),
  });

  for (const addon of addons) {
    const checkbox = document.getElementById(addon.id);
    const input = document.getElementById(`${addon.id}-client-id`);

    checkbox.checked = result.enabledAddons[addon.id] ?? true;
    input.value = result.clientIds[addon.id] ?? addon.clientId;
  }
}

async function saveSettings(addons) {
  const enabledAddons = {};
  const clientIds = {};

  for (const addon of addons) {
    enabledAddons[addon.id] = document.getElementById(addon.id).checked;
    clientIds[addon.id] = document.getElementById(`${addon.id}-client-id`).value.trim() || addon.clientId;
  }

  await chrome.storage.sync.set({
    enabledAddons,
    clientIds,
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const addons = await getAddons();

  renderAddonOptions(addons);
  await loadSettings(addons);

  for (const addon of addons) {
    document.getElementById(addon.id).addEventListener("change", () => saveSettings(addons));
    document.getElementById(`${addon.id}-client-id`).addEventListener("change", () => saveSettings(addons));
  }
});
