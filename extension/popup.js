const toggle = document.getElementById("toggle");
const label = document.getElementById("label");
const render = (on) => { toggle.checked = on; label.textContent = on ? "Theme on" : "Theme off"; };

chrome.storage.sync.get({ enabled: true }, ({ enabled }) => render(enabled));
toggle.addEventListener("change", () => {
  render(toggle.checked);
  chrome.storage.sync.set({ enabled: toggle.checked });
});

const modeBtns = [...document.querySelectorAll("[data-mode]")];
const autoNote = document.getElementById("autoNote");
let mode = "auto";
let liScheme = null;
const renderMode = () => {
  modeBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
  autoNote.textContent = mode !== "auto" ? ""
    : liScheme ? `Matching LinkedIn: ${liScheme === "light" ? "Light" : "Dark"}` : "Matches LinkedIn's Display setting";
};
chrome.storage.sync.get({ mode: "auto" }, (v) => { mode = v.mode; renderMode(); });
chrome.storage.local.get({ liScheme: null }, (v) => { liScheme = v.liScheme; renderMode(); });
modeBtns.forEach((b) => b.addEventListener("click", () => {
  mode = b.dataset.mode;
  renderMode();
  chrome.storage.sync.set({ mode });
}));
