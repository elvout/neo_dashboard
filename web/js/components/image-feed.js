// Base class for compressed image cards: frame-rate slider, fps / wire KB/s /
// latency stats, CBOR subscription. rosbridge drops skipped frames server-side
// (throttle_rate), so the slider directly sets bandwidth; position 0 unsubscribes.
// The chosen rate is remembered per topic. Subclasses implement `showFrame(msg)`
// and provide the viewer markup via `viewerHtml()`.

import { RosElement } from "./ros-element.js";
import { LatencyMeter } from "./latency.js";

export class ImageFeed extends RosElement {
  topics() {
    if (this.fps === 0) return [];
    return [
      {
        topic: this.getAttribute("topic"),
        type: "sensor_msgs/msg/CompressedImage",
        throttle_rate: Math.round(1000 / this.fps),
        compression: "cbor",
        handler: this.onMessage,
      },
    ];
  }

  render() {
    this.classList.add("card", "card-wide");
    this.rates = (this.getAttribute("rates") ?? "0,0.5,1,2,5,10,15,30").split(",").map(Number);
    this.storageKey = `camera_fps:${this.getAttribute("topic")}`;
    const saved = Number(localStorage.getItem(this.storageKey) ?? this.getAttribute("default-fps") ?? 2);
    const index = Math.max(0, this.rates.indexOf(saved));
    this.innerHTML = `<div class="card-title">${this.getAttribute("label") ?? ""}
        <span class="camera-stats num"></span></div>
      <div class="camera-frame">${this.viewerHtml()}<div class="camera-paused">Paused</div></div>
      <label class="camera-rate">Rate
        <input type="range" min="0" max="${this.rates.length - 1}" step="1" value="${index}">
        <span class="camera-fps num"></span></label>`;
    this.stats = this.querySelector(".camera-stats");
    this.fpsLabel = this.querySelector(".camera-fps");
    this.slider = this.querySelector("input[type=range]");
    this.frames = []; // [receive ms, wire bytes]
    this.latency = new LatencyMeter();
    this.slider.addEventListener("input", () => this.setRate(this.rates[this.slider.valueAsNumber]));
    this.applyRate(this.rates[index]);
  }

  viewerHtml() {
    return "";
  }

  applyRate(fps) {
    this.fps = fps;
    this.fpsLabel.textContent = fps === 0 ? "off" : `${fps} fps`;
    this.classList.toggle("camera-off", fps === 0);
    // Allow three frame periods before dimming as stale, never less than 3 s.
    this.setAttribute("stale-ms", fps === 0 ? 0 : Math.max(3000, 3000 / fps));
  }

  setRate(fps) {
    localStorage.setItem(this.storageKey, fps);
    this.applyRate(fps);
    this.frames = [];
    this.stats.textContent = "";
    this.sync(); // resubscribe with the new throttle_rate (or unsubscribe at 0)
  }

  onMessage(msg, wireBytes, receivedMs) {
    this.latency.add(msg.header.stamp, receivedMs);
    this.showFrame(msg);
    this.frames.push([receivedMs, wireBytes]);
    while (this.frames[0][0] < receivedMs - 3000) this.frames.shift();
    if (this.frames.length > 1) {
      const span = (receivedMs - this.frames[0][0]) / 1000;
      const bytes = this.frames.slice(1).reduce((sum, [, b]) => sum + b, 0);
      this.stats.textContent = `${((this.frames.length - 1) / span).toFixed(1)} fps · ${(bytes / span / 1024).toFixed(0)} KB/s · ${this.latency.text()}`;
    }
  }
}
