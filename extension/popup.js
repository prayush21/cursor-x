const toggle = document.getElementById("toggle");
const label = document.getElementById("label");
const render = (on) => { toggle.checked = on; label.textContent = on ? "Theme on" : "Theme off"; };

chrome.storage.sync.get({ enabled: true }, ({ enabled }) => render(enabled));
toggle.addEventListener("change", () => {
  render(toggle.checked);
  chrome.storage.sync.set({ enabled: toggle.checked });
});
