// Rolling time-series plot on a <canvas>, no dependencies. Two modes:
//   fields="wrench.force.x,wrench.force.y,wrench.force.z" labels="x,y,z"
//   joints="ur10e" field="velocity"   (one series per JointState joint with that prefix)
// Attributes: topic, type, label, unit, window (seconds, default 15), throttle (ms, default 50),
// min/max (fixed y range; otherwise autoscaled, symmetric about zero when data crosses it).
// Time axis is receive time, so mixed publishers on one topic are fine.
// Stamped messages also show mean stamp-to-arrival latency in the title.

import { RosElement, getField } from "./ros-element.js";
import { LatencyMeter } from "./latency.js";

class TimePlot extends RosElement {
  topics() {
    return [
      {
        topic: this.getAttribute("topic"),
        type: this.getAttribute("type"),
        throttle_rate: Number(this.getAttribute("throttle") ?? 50),
        handler: this.onMessage,
      },
    ];
  }

  render() {
    this.classList.add("card");
    this.innerHTML = `<div class="card-title">${this.getAttribute("label") ?? ""}
        <span class="unit">${this.getAttribute("unit") ?? ""}</span>
        <span class="latency num"></span></div>
      <div class="legend"></div><canvas></canvas>`;
    this.latencyEl = this.querySelector(".latency");
    this.latency = new LatencyMeter();
    this.canvas = this.querySelector("canvas");
    this.ctx = this.canvas.getContext("2d");
    this.legend = this.querySelector(".legend");
    this.series = new Map(); // key -> {label, colorVar, points: [[t, v], ...], legendValue}
    this.windowMs = Number(this.getAttribute("window") ?? 15) * 1000;
    this.dirty = false;
    new ResizeObserver(() => this.resize()).observe(this.canvas);
    this.resize();
    const frame = () => {
      if (this.isConnected) {
        if (this.dirty && !this.hasAttribute("paused")) this.draw();
        requestAnimationFrame(frame);
      }
    };
    requestAnimationFrame(frame);
  }

  resize() {
    const dpr = devicePixelRatio || 1;
    const { width, height } = this.canvas.getBoundingClientRect();
    this.canvas.width = width * dpr;
    this.canvas.height = height * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.dirty = true;
  }

  push(key, label, t, v) {
    let s = this.series.get(key);
    if (!s) {
      const colorVar = `--plot-${this.series.size % 6 + 1}`;
      const item = document.createElement("span");
      item.className = "legend-item";
      item.innerHTML = `<i style="background:var(${colorVar})"></i><span class="legend-label">${label}</span> <b class="num"></b>`;
      item.querySelector(".legend-label").title = label;
      this.legend.append(item);
      s = { label, colorVar, points: [], legendValue: item.querySelector("b") };
      this.series.set(key, s);
    }
    s.points.push([t, v]);
    const cutoff = t - this.windowMs;
    while (s.points.length && s.points[0][0] < cutoff) s.points.shift();
    s.legendValue.textContent = v.toFixed(2);
  }

  onMessage(msg, _wireBytes, receivedMs) {
    const t = receivedMs;
    if (msg.header) {
      this.latency.add(msg.header.stamp, receivedMs);
      this.latencyEl.textContent = this.latency.text();
    }
    const joints = this.getAttribute("joints");
    if (joints !== null) {
      const values = msg[this.getAttribute("field") ?? "velocity"];
      msg.name.forEach((name, i) => {
        if (name.startsWith(joints) && values[i] !== undefined) {
          this.push(name, name.slice(joints.length).replace(/_joint$/, "").replaceAll("_", " "), t, values[i]);
        }
      });
    } else {
      const fields = this.getAttribute("fields").split(",");
      const labels = (this.getAttribute("labels") ?? "").split(",");
      fields.forEach((f, i) => this.push(f, labels[i] ?? f.split(".").pop(), t, getField(msg, f)));
    }
    this.dirty = true;
  }

  draw() {
    this.dirty = false;
    const ctx = this.ctx;
    const w = this.canvas.width / (devicePixelRatio || 1);
    const h = this.canvas.height / (devicePixelRatio || 1);
    const padL = 44, padR = 8, padT = 6, padB = 18;
    const plotW = w - padL - padR, plotH = h - padT - padB;
    ctx.clearRect(0, 0, w, h);
    const now = performance.now();

    let min = this.getAttribute("min"), max = this.getAttribute("max");
    if (min === null || max === null) {
      let lo = Infinity, hi = -Infinity;
      for (const s of this.series.values()) for (const [, v] of s.points) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (lo === Infinity) { lo = -1; hi = 1; }
      if (lo < 0 && hi > 0) { hi = Math.max(hi, -lo); lo = -hi; }
      const pad = (hi - lo) * 0.1 || 0.5;
      min = min !== null ? Number(min) : lo - pad;
      max = max !== null ? Number(max) : hi + pad;
    } else { min = Number(min); max = Number(max); }

    const x = (t) => padL + plotW * (1 - (now - t) / this.windowMs);
    const y = (v) => padT + plotH * (1 - (v - min) / (max - min));
    const style = getComputedStyle(this);
    const grid = style.getPropertyValue("--border").trim();
    const dim = style.getPropertyValue("--fg-dim").trim();

    ctx.font = "11px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = grid; ctx.fillStyle = dim; ctx.lineWidth = 1;
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const v = min + ((max - min) * i) / ticks;
      const yy = y(v);
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(w - padR, yy); ctx.stroke();
      ctx.textAlign = "right"; ctx.fillText(formatTick(v, max - min), padL - 6, yy);
    }
    if (min < 0 && max > 0) {
      ctx.strokeStyle = dim; ctx.beginPath(); ctx.moveTo(padL, y(0)); ctx.lineTo(w - padR, y(0)); ctx.stroke();
    }
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (let s = 0; s <= this.windowMs / 1000; s += 5) {
      const xx = x(now - s * 1000);
      ctx.fillText(s === 0 ? "now" : `-${s}s`, xx, h - padB + 4);
    }

    ctx.save();
    ctx.beginPath(); ctx.rect(padL, padT, plotW, plotH); ctx.clip();
    ctx.lineWidth = 1.5; ctx.lineJoin = "round";
    for (const s of this.series.values()) {
      if (s.points.length < 2) continue;
      ctx.strokeStyle = style.getPropertyValue(s.colorVar).trim();
      ctx.beginPath();
      s.points.forEach(([t, v], i) => (i ? ctx.lineTo(x(t), y(v)) : ctx.moveTo(x(t), y(v))));
      ctx.stroke();
    }
    ctx.restore();
  }
}

function formatTick(v, range) {
  const digits = range >= 100 ? 0 : range >= 10 ? 1 : 2;
  return v.toFixed(digits);
}

customElements.define("time-plot", TimePlot);
