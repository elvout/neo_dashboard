// Numeric readout tile.
// <ros-value label="Battery" topic="/battery_state" field="percentage"
//            scale="100" digits="0" round="floor" unit="%"
//            sub-field="voltage" sub-digits="1" sub-unit="V"
//            warn-below="30" bad-below="15"></ros-value>

import { RosElement, getField } from "./ros-element.js";

class RosValue extends RosElement {
  topics() {
    return [
      {
        topic: this.getAttribute("topic"),
        type: this.getAttribute("type"),
        throttle_rate: Number(this.getAttribute("throttle") ?? 500),
        handler: this.onMessage,
      },
    ];
  }

  render() {
    this.classList.add("tile");
    this.innerHTML = `<div class="tile-label">${this.getAttribute("label") ?? ""}</div>
      <div class="tile-value"><span class="num">—</span><span class="unit">${this.getAttribute("unit") ?? ""}</span></div>
      <div class="tile-sub">${this.getAttribute("sub") ?? ""}</div>`;
    this.num = this.querySelector(".num");
    this.sub = this.querySelector(".tile-sub");
  }

  onMessage(msg) {
    const raw = getField(msg, this.getAttribute("field")) * Number(this.getAttribute("scale") ?? 1);
    const digits = Number(this.getAttribute("digits") ?? 1);
    const value = this.getAttribute("round") === "floor" ? Math.floor(raw) : raw;
    this.num.textContent = value.toFixed(digits);
    const subField = this.getAttribute("sub-field");
    if (subField !== null) {
      const subValue = getField(msg, subField) * Number(this.getAttribute("sub-scale") ?? 1);
      const subDigits = Number(this.getAttribute("sub-digits") ?? 1);
      this.sub.textContent = `${subValue.toFixed(subDigits)} ${this.getAttribute("sub-unit") ?? ""}`.trim();
    }
    const bad = this.getAttribute("bad-below");
    const warn = this.getAttribute("warn-below");
    this.dataset.severity =
      bad !== null && raw < Number(bad) ? "bad" : warn !== null && raw < Number(warn) ? "warn" : "ok";
  }
}

customElements.define("ros-value", RosValue);
