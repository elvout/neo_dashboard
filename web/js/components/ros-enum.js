// Enum readout tile: maps an integer field to a human-readable label and severity.
// <ros-enum label="UR safety" topic="/io_and_status_controller/safety_mode"
//           field="mode" enum="SafetyMode"></ros-enum>

import { RosElement, getField } from "./ros-element.js";
import { enums } from "../ur-enums.js";

export class RosEnum extends RosElement {
  topics() {
    return [
      {
        topic: this.getAttribute("topic"),
        type: this.getAttribute("type"),
        handler: this.onMessage,
      },
    ];
  }

  render() {
    this.classList.add("tile");
    this.innerHTML = `<div class="tile-label">${this.getAttribute("label") ?? ""}</div>
      <div class="tile-value"><span class="text">—</span></div>
      <div class="tile-sub">${this.getAttribute("sub") ?? ""}</div>`;
    this.text = this.querySelector(".text");
  }

  onMessage(msg) {
    this.value = getField(msg, this.getAttribute("field"));
    const [label, severity] = enums[this.getAttribute("enum")][this.value] ?? [`Unknown (${this.value})`, "warn"];
    this.text.textContent = label;
    this.dataset.severity = severity;
  }
}

customElements.define("ros-enum", RosEnum);
