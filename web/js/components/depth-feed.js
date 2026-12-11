// Depth camera card for compressed_depth_image_transport (`compressedDepth`):
// a 12-byte header (format, depthQuantA, depthQuantB) followed by a 16-bit PNG.
// For 16UC1 sources the PNG is lossless millimetres; for 32FC1 sources the
// header's A/B invert the inverse-depth quantisation. Rendered as a hue ramp
// (near = red, far = blue) between adjustable min/max metres, with a scale bar.
// Zero (no measurement) is black.
// <depth-feed label="Depth" topic="/camera/camera/depth/image_rect_raw/compressedDepth"
//             min="0.2" max="4" default-fps="2"></depth-feed>

import { ImageFeed } from "./image-feed.js";
import { decodePng16 } from "../png16.js";

const HUE_STEPS = 256;
const LUT = new Uint32Array(HUE_STEPS); // ABGR for little-endian Uint32 writes into ImageData
for (let i = 0; i < HUE_STEPS; i++) {
  const [r, g, b] = hsl((i / (HUE_STEPS - 1)) * 240, 1, 0.5); // 0° red (near) -> 240° blue (far)
  LUT[i] = (255 << 24) | (b << 16) | (g << 8) | r;
}

function hsl(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return [f(0), f(8), f(4)];
}

class DepthFeed extends ImageFeed {
  viewerHtml() {
    return `<canvas class="depth-canvas"></canvas>`;
  }

  render() {
    super.render();
    this.canvas = this.querySelector(".depth-canvas");
    this.ctx = this.canvas.getContext("2d");
    this.rangeKey = `depth_range:${this.getAttribute("topic")}`;
    const saved = JSON.parse(localStorage.getItem(this.rangeKey) ?? "null");
    this.min = saved?.min ?? Number(this.getAttribute("min") ?? 0.2);
    this.max = saved?.max ?? Number(this.getAttribute("max") ?? 4);
    const scale = document.createElement("div");
    scale.className = "depth-scale";
    scale.innerHTML = `<label>Near <input class="depth-min num" type="number" step="0.1" min="0" value="${this.min}"> m</label>
      <span class="depth-ramp"></span>
      <label>Far <input class="depth-max num" type="number" step="0.1" min="0" value="${this.max}"> m</label>`;
    this.querySelector(".camera-frame").after(scale);
    scale.querySelector(".depth-ramp").style.background =
      `linear-gradient(to right, ${Array.from({ length: 7 }, (_, i) => `hsl(${(i / 6) * 240} 100% 50%)`).join(",")})`;
    for (const input of scale.querySelectorAll("input")) {
      input.addEventListener("change", () => {
        this.min = scale.querySelector(".depth-min").valueAsNumber;
        this.max = scale.querySelector(".depth-max").valueAsNumber;
        localStorage.setItem(this.rangeKey, JSON.stringify({ min: this.min, max: this.max }));
        if (this.lastFrame) this.paint(this.lastFrame);
      });
    }
    this.decoding = false;
  }

  async showFrame(msg) {
    if (this.decoding) return; // drop frames while a decode is in flight
    this.decoding = true;
    try {
      const header = new DataView(msg.data.buffer, msg.data.byteOffset, 12);
      const quantA = header.getFloat32(4, true);
      const quantB = header.getFloat32(8, true);
      const png = await decodePng16(msg.data.subarray(12));
      // 16UC1: value is millimetres. 32FC1: value is quantised inverse depth.
      const toMetres = msg.format.startsWith("32FC1") ? (v) => quantA / (v - quantB) : (v) => v / 1000;
      this.lastFrame = { ...png, toMetres };
      this.paint(this.lastFrame);
    } finally {
      this.decoding = false;
    }
  }

  paint({ width, height, data, toMetres }) {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    const image = this.ctx.createImageData(width, height);
    const px = new Uint32Array(image.data.buffer);
    const span = this.max - this.min;
    for (let i = 0; i < data.length; i++) {
      const v = data[i];
      if (v === 0) continue; // no measurement: leave black (alpha 0 -> shows card bg)
      const t = (toMetres(v) - this.min) / span;
      px[i] = LUT[Math.max(0, Math.min(HUE_STEPS - 1, Math.round(t * (HUE_STEPS - 1))))];
    }
    this.ctx.putImageData(image, 0, 0);
  }
}

customElements.define("depth-feed", DepthFeed);
