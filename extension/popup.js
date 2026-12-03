const toggle = document.getElementById("toggle");
const label = document.getElementById("label");
const render = (on) => { toggle.checked = on; label.textContent = on ? "Theme on" : "Theme off"; };

chrome.storage.sync.get({ enabled: true }, ({ enabled }) => render(enabled));
toggle.addEventListener("change", () => {
  render(toggle.checked);
  chrome.storage.sync.set({ enabled: toggle.checked });
});

const modeBtns = [...document.querySelectorAll("[data-mode]")];
const renderMode = (m) => modeBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
chrome.storage.sync.get({ mode: "dark" }, ({ mode }) => renderMode(mode));
modeBtns.forEach((b) => b.addEventListener("click", () => {
  renderMode(b.dataset.mode);
  chrome.storage.sync.set({ mode: b.dataset.mode });
}));
