// UR safety mode tile with recovery actions. Same attributes as <ros-enum>.
// PROTECTIVE_STOP: hold to call /dashboard_client/unlock_protective_stop.

import { RosEnum } from "./ros-enum.js";
import { TileMenu } from "./tile-menu.js";
import { SafetyMode } from "../ur-enums.js";

class UrSafetyMode extends RosEnum {
  render() {
    super.render();
    this.menu = new TileMenu(this, () => this.menuContent());
  }

  onMessage(msg) {
    super.onMessage(msg);
    this.menu.refresh();
  }

  menuContent() {
    if (this.value === SafetyMode.PROTECTIVE_STOP) {
      return `<hold-button data-service="/dashboard_client/unlock_protective_stop" data-type="std_srvs/srv/Trigger"
        data-busy="Unlocking protective stop…">Hold to unlock protective stop</hold-button>`;
    }
    return null;
  }
}

customElements.define("ur-safety-mode", UrSafetyMode);
