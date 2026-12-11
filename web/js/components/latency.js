// Rolling mean of message latency for a card title. Latency needs the ROS
// clock offset from ros.syncClock(); until it is known the text is "latency n/a".

import { ros } from "../ros.js";

export class LatencyMeter {
  constructor(windowMs = 3000) {
    this.windowMs = windowMs;
    this.samples = []; // [arrivalMs, latencyMs]
  }

  add(stamp, receivedMs) {
    const latency = ros.latencyMs(stamp, receivedMs);
    if (latency === null) {
      this.samples = [];
      return;
    }
    this.samples.push([receivedMs, latency]);
    while (this.samples[0][0] < receivedMs - this.windowMs) this.samples.shift();
  }

  text() {
    if (!this.samples.length) return "latency n/a";
    const mean = this.samples.reduce((sum, [, l]) => sum + l, 0) / this.samples.length;
    return `${mean.toFixed(0)} ms latency`;
  }
}
