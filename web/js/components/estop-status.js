// Composite e-stop tile. Combines the base relayboard e-stop flags with the
// UR safety mode to name the stop source:
//   software_stop                          -> Software (/set_EMstop)
//   emergency_button_stop + UR FAULT       -> Wireless (receiver wired to UR control box)
//   emergency_button_stop + SAFEGUARD_STOP -> Base (physical button on the base)
//   emergency_button_stop, UR unknown      -> UR Disconnected (UR fully shut down: no safety mode published)
// Base and Wireless both need the key on the base turned to return to Clear.
//
// Clicking the tile opens a menu with the action for the current state.
// Stopping is one tap; clearing requires a 1 s hold.

import { RosElement } from "./ros-element.js";
import { TileMenu } from "./tile-menu.js";
import { SafetyMode } from "../ur-enums.js";

const KEY_INSTRUCTION =
  "Turn the lower key next to the LCD screen <b>clockwise</b> for about one second.";
const RESTART_SAFETY = `<hold-button data-service="/dashboard_client/restart_safety" data-type="std_srvs/srv/Trigger"
  data-busy="Restarting UR safety…">Hold to restart UR safety</hold-button>`;

class EstopStatus extends RosElement {
  constructor() {
    super();
    this.estop = null;
    this.safetyMode = null;
    this.source = null;
  }

  topics() {
    return [
      {
        topic: "/emergency_stop_state",
        type: "neo_msgs2/msg/EmergencyStopState",
        handler(msg) {
          this.estop = msg;
          this.update();
        },
      },
      {
        topic: "/io_and_status_controller/safety_mode",
        type: "ur_dashboard_msgs/msg/SafetyMode",
        handler(msg) {
          this.safetyMode = msg.mode;
          this.update();
        },
      },
    ];
  }

  render() {
    this.classList.add("tile");
    this.innerHTML = `<div class="tile-label">E-stop</div>
      <div class="tile-value"><span class="text">—</span></div>
      <div class="tile-sub"></div>`;
    this.text = this.querySelector(".text");
    this.sub = this.querySelector(".tile-sub");
    this.menu = new TileMenu(this, () => this.menuContent());
  }

  currentSource() {
    const e = this.estop;
    const s = this.safetyMode;
    if (e.software_stop) return "Software";
    if (e.emergency_button_stop) {
      return s === SafetyMode.FAULT ? "Wireless" : s === SafetyMode.SAFEGUARD_STOP ? "Base" : "UR Disconnected";
    }
    return null;
  }

  update() {
    if (!this.estop) return;
    this.source = this.currentSource();
    this.text.textContent = this.source ? "Stopped" : "Clear";
    this.sub.textContent = this.source ?? "";
    this.dataset.severity = this.source ? "bad" : "ok";
    this.menu.refresh();
  }

  menuContent() {
    switch (this.source) {
      case null:
        return `<button class="danger" data-service="/set_EMstop" data-type="neo_srvs2/srv/RelayBoardSetEMStop"
          data-busy="Setting software stop…">Issue software stop</button>`;
      case "Software":
        return `<hold-button data-service="/unset_EMstop" data-type="neo_srvs2/srv/RelayBoardUnSetEMStop"
          data-busy="Clearing software stop…">Hold to clear software stop</hold-button>`;
      case "Base":
        return `<p>If one of the base E-stop buttons is engaged, release it. Then,</p><p>${KEY_INSTRUCTION}</p>`;
      case "Wireless":
        return `<p>The wireless E-stop is engaged.</p>
          <ol><li>Disengage the wireless E-stop.</li><li>${RESTART_SAFETY}</li><li>${KEY_INSTRUCTION}</li></ol>`;
      case "UR Disconnected":
        return `<p>An E-stop is engaged, but the UR safety mode is unknown.</p>
          <p>The UR is likely powered off. Turn the upper key <b>clockwise</b> for about one second.
          You should hear a short, muffled fan noise, and the UR will take about two minutes to boot.</p>`;
    }
    return null;
  }
}

customElements.define("estop-status", EstopStatus);
