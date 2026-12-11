// Action menu attached to a tile. The host supplies `content()` returning an
// HTML string, or null when no action is available (tile is then not clickable).
//
// Buttons trigger on "hold" for <hold-button>, otherwise on "click":
//   data-service (+ data-type, data-busy)  -> single service call with empty request
//   data-action="name"                     -> host-supplied async action `actions.name(progress)`,
//                                             where progress(html) updates the menu
// `afterCall` runs after any successful action (e.g. to re-poll a service-backed state).
//
// The menu is stored as `menu`, not `popover`: `popover` is a native
// HTMLElement property and assigning to it coerces the element to a string.

import { ros } from "../ros.js";
import "./hold-button.js";

export class TileMenu {
  constructor(host, content, { afterCall, actions = {} } = {}) {
    this.host = host;
    this.content = content;
    this.afterCall = afterCall;
    this.actions = actions;
    this.busy = null; // HTML shown while an action is in flight
    this.running = false;
    this.error = null; // HTML shown above the content after a failure
    this.renderedKey = null;
    this.el = document.createElement("div");
    this.el.className = "menu";
    this.el.hidden = true;
    host.append(this.el);
    host.addEventListener("click", (event) => {
      if (this.el.contains(event.target) || !host.classList.contains("clickable")) return;
      this.el.hidden = !this.el.hidden;
      if (!this.el.hidden) this.render(true);
    });
    document.addEventListener("click", (event) => {
      if (!host.contains(event.target)) this.el.hidden = true;
    });
  }

  // Call after host state changes. Clears a pending indicator once the state moves on.
  refresh() {
    const html = this.content();
    this.lastHtml = html;
    if (this.running) return; // keep the progress view up whatever the tile state does mid-action
    this.host.classList.toggle("clickable", html !== null);
    if (html === null) this.el.hidden = true;
    if (html !== this.renderedHtml) this.busy = null;
    if (!this.el.hidden) this.render();
  }

  // Re-rendering replaces the buttons mid-press, so skip when nothing changed.
  render(force = false) {
    const key = `${this.lastHtml}|${this.busy}|${this.error}`;
    if (!force && key === this.renderedKey) return;
    this.renderedKey = key;
    this.renderedHtml = this.lastHtml;
    if (this.busy) {
      this.el.innerHTML = this.busy;
      return;
    }
    this.el.innerHTML = (this.error ?? "") + (this.lastHtml ?? "");
    for (const button of this.el.querySelectorAll("[data-service], [data-action]")) {
      const event = button.tagName === "HOLD-BUTTON" ? "hold" : "click";
      button.addEventListener(event, () => {
        const { service, type, busy = "Working…", action } = button.dataset;
        if (action) this.run(this.actions[action]);
        else this.run(() => ros.callService(service, {}, { type }).then(checkSuccess(service)), busy);
      });
    }
  }

  async run(action, busy = "Working…") {
    const setBusy = (html) => {
      this.busy = html;
      this.render();
    };
    setBusy(`<p class="pending">${busy}</p>`);
    this.error = null;
    this.running = true;
    try {
      await action(setBusy);
      this.running = false;
      this.afterCall?.();
      this.host.classList.toggle("clickable", this.lastHtml !== null);
      // Leave the final progress visible; refresh() clears it when the state changes.
      const shown = this.busy;
      setTimeout(() => {
        if (this.busy === shown) setBusy(null);
      }, 5000);
    } catch (err) {
      this.running = false;
      // Actions that rendered progress keep it as the error display; plain calls show the message.
      this.error = this.busy.includes("failed") ? this.busy : `<p class="error">${err.message}</p>`;
      this.busy = null;
      this.refresh(); // content() may depend on the error state

    }
  }
}

export function checkSuccess(service) {
  return (res) => {
    if (res.success === false) throw new Error(res.message || res.answer || `${service} returned success=false`);
    return res;
  };
}
