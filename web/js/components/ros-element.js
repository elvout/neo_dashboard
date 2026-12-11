// Base class for elements bound to rosbridge topics.
// Subclasses declare `topics()` -> [{topic, type, throttle_rate, compression, handler}],
// optionally `polls()` -> [{ms, handler}] for periodic service calls, and `render()`. Subscribes while connected to the DOM and not `paused`;
// tab switching sets `paused` so hidden panels cost no bandwidth.
// Sets the `stale` attribute when no message arrives within `stale-ms`.
// Use stale-ms="0" for topics that only publish on change (latched).

import { ros } from "../ros.js";

export class RosElement extends HTMLElement {
  static observedAttributes = ["paused"];

  constructor() {
    super();
    this.unsubs = [];
    this.pollTimers = [];
    this.lastMsgMs = -Infinity;
    this.staleTimer = null;
  }

  connectedCallback() {
    this.render();
    this.sync();
  }

  disconnectedCallback() {
    this.stop();
  }

  attributeChangedCallback() {
    if (this.isConnected) this.sync();
  }

  sync() {
    this.stop();
    if (this.hasAttribute("paused")) return;
    const staleMs = Number(this.getAttribute("stale-ms") ?? 3000);
    if (staleMs > 0) this.setAttribute("stale", "");
    for (const { topic, type, throttle_rate, compression, handler } of this.topics()) {
      const unsub = ros.subscribe(
        topic,
        (msg, wireBytes, receivedMs) => {
          this.lastMsgMs = receivedMs;
          this.removeAttribute("stale");
          handler.call(this, msg, wireBytes, receivedMs);
        },
        { type, throttle_rate: throttle_rate ?? 200, compression }, // cap every stream unless a component asks otherwise
      );
      this.unsubs.push(unsub);
    }
    for (const { ms, handler } of this.polls()) {
      handler.call(this);
      this.pollTimers.push(setInterval(() => handler.call(this), ms));
    }
    if (staleMs > 0) {
      this.staleTimer = setInterval(() => {
        if (performance.now() - this.lastMsgMs > staleMs) this.setAttribute("stale", "");
      }, staleMs / 2);
    }
  }

  stop() {
    for (const unsub of this.unsubs) unsub();
    this.unsubs = [];
    for (const timer of this.pollTimers) clearInterval(timer);
    this.pollTimers = [];
    clearInterval(this.staleTimer);
  }

  topics() {
    return [];
  }

  polls() {
    return [];
  }

  render() {}
}

// Resolve a dotted field path such as "wrench.force.x".
export function getField(msg, path) {
  return path.split(".").reduce((obj, key) => obj[key], msg);
}
