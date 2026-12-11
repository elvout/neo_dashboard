// One horizontal meter per joint, keyed by joint name (never index), for a
// sensor_msgs/JointState field. Joints matching `prefix` are shown; other
// publishers on the same topic (e.g. the base wheels) are ignored.
// <joint-meters topic="/joint_states" prefix="ur10e" field="position"
//               min="-6.2832" max="6.2832" digits="3" unit="rad"
//               order="shoulder_pan,shoulder_lift,elbow,wrist_1,wrist_2,wrist_3"></joint-meters>
// `order` lists joint names (without prefix and `_joint`) in display order; the
// publisher's order is alphabetical, which is not kinematic.

import { RosElement } from "./ros-element.js";

class JointMeters extends RosElement {
  topics() {
    return [
      {
        topic: this.getAttribute("topic") ?? "/joint_states",
        type: "sensor_msgs/msg/JointState",
        throttle_rate: Number(this.getAttribute("throttle") ?? 100),
        handler: this.onMessage,
      },
    ];
  }

  render() {
    this.classList.add("card");
    this.innerHTML = `<div class="card-title">${this.getAttribute("label") ?? ""}
        <span class="unit">${this.getAttribute("unit") ?? ""}</span></div><div class="meters"></div>`;
    this.rows = new Map();
    this.order = (this.getAttribute("order") ?? "").split(",").filter(Boolean);
    this.min = Number(this.getAttribute("min") ?? -Math.PI * 2);
    this.max = Number(this.getAttribute("max") ?? Math.PI * 2);
    this.digits = Number(this.getAttribute("digits") ?? 3);
  }

  onMessage(msg) {
    const prefix = this.getAttribute("prefix") ?? "";
    const values = msg[this.getAttribute("field") ?? "position"];
    msg.name.forEach((name, i) => {
      if (!name.startsWith(prefix) || values[i] === undefined) return;
      let row = this.rows.get(name);
      if (!row) {
        row = this.addRow(name.slice(prefix.length).replace(/_joint$/, ""));
        this.rows.set(name, row);
      }
      const v = values[i];
      const frac = Math.min(1, Math.max(0, (v - this.min) / (this.max - this.min)));
      row.fill.style.width = `${frac * 100}%`;
      row.value.textContent = v.toFixed(this.digits);
    });
  }

  addRow(short) {
    const el = document.createElement("div");
    el.className = "meter";
    const rank = this.order.indexOf(short);
    el.style.order = rank === -1 ? this.order.length : rank;
    el.innerHTML = `<span class="meter-name">${short.replaceAll("_", " ")}</span>
      <span class="meter-track"><span class="meter-zero"></span><span class="meter-fill"></span></span>
      <span class="meter-value num"></span>`;
    el.querySelector(".meter-zero").style.left = `${((0 - this.min) / (this.max - this.min)) * 100}%`;
    this.querySelector(".meters").append(el);
    return { fill: el.querySelector(".meter-fill"), value: el.querySelector(".meter-value") };
  }
}

customElements.define("joint-meters", JointMeters);
