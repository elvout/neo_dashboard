import { ros } from "./ros.js";
import "./components/ros-value.js";
import "./components/ros-enum.js";
import "./components/ur-safety-mode.js";
import "./components/ur-robot-mode.js";
import "./components/joint-meters.js";
import "./components/time-plot.js";
import "./components/camera-feed.js";
import "./components/depth-feed.js";
import "./components/estop-status.js";

const themeToggle = document.getElementById("theme-toggle");
themeToggle.checked = document.documentElement.dataset.theme === "light";
themeToggle.addEventListener("change", () => {
  const light = themeToggle.checked;
  document.documentElement.dataset.theme = light ? "light" : "dark";
  localStorage.setItem("dashboard_theme", document.documentElement.dataset.theme);
  for (const plot of document.querySelectorAll("time-plot")) plot.dirty = true;
});

// Host: URL ?host= wins, then last used host, else the host serving the page (dashboard.launch.yaml serves it next to rosbridge).
const params = new URLSearchParams(location.search);
const hostForm = document.getElementById("host-form");
const hostInput = document.getElementById("host");
const hostDisplay = document.getElementById("host-display");
const connectionIndicator = document.getElementById("connection-indicator");
const connectionStatus = document.getElementById("connection-status");
function setConnectionState(state) {
  const labels = { unconfigured: "Set connection", connecting: "Connecting…", disconnected: "Disconnected", connected: "Connected" };
  connectionIndicator.textContent = labels[state];
  connectionIndicator.dataset.state = state;
  connectionIndicator.hidden = state === "connected";
  connectionStatus.textContent = state === "unconfigured" ? "No address configured" : labels[state];
  connectionStatus.dataset.state = state;
  hostForm.classList.toggle("disconnected", state !== "connected");
}
ros.on((event) => {
  if (event === "open") setConnectionState("connected");
  else if (event === "close") setConnectionState("disconnected");
  else if (event === "connecting") setConnectionState("connecting");
});
let currentHost = params.get("host") ?? localStorage.getItem("rosbridge_host") ?? location.hostname;
hostInput.value = currentHost;
hostDisplay.textContent = currentHost || "Set rosbridge host";
const port = Number(params.get("port") ?? 9090);

function connect() {
  const host = hostInput.value.trim();
  if (!host) return;
  currentHost = host;
  hostInput.value = host;
  hostDisplay.textContent = host;
  hostForm.classList.remove("editing");
  localStorage.setItem("rosbridge_host", host);
  ros.connect(host, port);
}

hostDisplay.addEventListener("click", () => {
  hostForm.classList.add("editing");
  hostInput.focus();
  hostInput.select();
});
function cancelHostEdit() {
  hostInput.value = currentHost;
  hostForm.classList.remove("editing");
  hostDisplay.focus();
}
document.getElementById("host-cancel").addEventListener("click", cancelHostEdit);
hostForm.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    cancelHostEdit();
  }
});
hostForm.addEventListener("submit", (event) => {
  event.preventDefault();
  connect();
  if (!hostForm.classList.contains("editing")) hostDisplay.focus();
});
connect();
connectionIndicator.addEventListener("click", () => {
  document.querySelector('#tabs button[data-tab="settings"]').click();
  if (!currentHost) hostDisplay.click();
  document.getElementById("connection-card").scrollIntoView({ block: "center" });
  if (currentHost) hostDisplay.focus({ preventScroll: true });
});

// Tabs: pause ros elements in hidden panels so they unsubscribe.
const panels = [...document.querySelectorAll(".panel")];
function pausePanel(panel, paused) {
  for (const el of panel.querySelectorAll("*")) {
    if (typeof el.topics !== "function") continue;
    if (paused) el.setAttribute("paused", "");
    else el.removeAttribute("paused");
  }
}
document.getElementById("tabs").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-tab]");
  if (!button) return;
  for (const b of button.parentElement.children) b.classList.toggle("active", b === button);
  for (const panel of panels) {
    const active = panel.dataset.panel === button.dataset.tab;
    panel.classList.toggle("active", active);
    pausePanel(panel, !active);
  }
});
for (const panel of panels) pausePanel(panel, !panel.classList.contains("active"));
