// UR robot mode tile. Same attributes as <ros-enum>. While the robot mode is
// RUNNING, polls /dashboard_client/program_state every 2 s (and on every robot
// mode change) and shows Program Playing / Paused / Stopped in the sub line.
// Running with the program not playing is shown as a warning.
//
// The menu offers a hold-to-start sequence (the web version of scripts/UR_START.py)
// from Power off, Idle, or Running-not-playing, gated on the UR safety mode being
// Normal, hold-to-restart-program (stop, then play) while the program is playing,
// and hold-to-power-off from Idle or Running. Steps wait on the robot_mode topic
// or poll program_state between transitions.

import { ros } from "../ros.js";
import { RosEnum } from "./ros-enum.js";
import { TileMenu, checkSuccess } from "./tile-menu.js";
import { runSequence } from "./sequence-runner.js";
import { RobotMode, SafetyMode, enums } from "../ur-enums.js";

const TARGET_PROGRAM = new URLSearchParams(location.search).get("program") ?? "neobotix.urp";
const MODE_TIMEOUT_MS = 30000;
const PLAY_ATTEMPTS = 3;
const PLAY_VERIFY_MS = 45000; // dashboard_client blocks ~30 s inside a failing play
const STOP_TIMEOUT_MS = 10000;
const PROGRAM_STATE = { type: "ur_dashboard_msgs/srv/GetProgramState", timeoutMs: 3000 };
const WAITING_MODES = [RobotMode.CONFIRM_SAFETY, RobotMode.BOOTING, RobotMode.POWER_ON, RobotMode.BACKDRIVE, RobotMode.UPDATING_FIRMWARE];

function dashboard(name, type = "std_srvs/srv/Trigger", args = {}) {
  const service = `/dashboard_client/${name}`;
  return ros.callService(service, args, { type }).then(checkSuccess(service));
}

// power_on and brake_release block on the dashboard server longer than
// rosbridge's default_call_service_timeout (5 s), so rosbridge reports failure
// while the command is in fact executing. Ignore the call result and let the
// robot_mode topic decide; a real failure surfaces as the mode wait timing out.
function dashboardThenWait(tile, name, mode) {
  return dashboard(name).catch(() => {}).then(() => tile.waitForMode(mode));
}

class UrRobotMode extends RosEnum {
  constructor() {
    super();
    this.program = null; // {state} or null when unknown
    this.dashboardBusy = false; // program_state timed out: dashboard_client is blocked in another call
    this.safetyMode = null;
    this.polling = false;
    this.waiters = [];
  }

  topics() {
    return [
      ...super.topics(),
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

  polls() {
    return [{ ms: 2000, handler: this.pollProgramState }];
  }

  render() {
    super.render();
    this.sub = this.querySelector(".tile-sub");
    this.menu = new TileMenu(this, () => this.menuContent(), {
      afterCall: () => this.pollProgramState(),
      actions: {
        start: (progress) => runSequence(this.startSteps(), progress),
        restart: (progress) => runSequence(this.restartSteps(), progress),
        power_off: (progress) =>
          runSequence([{ label: `Power off, then wait for robot mode "Power off"`, run: () => dashboardThenWait(this, "power_off", RobotMode.POWER_OFF) }], progress),
      },
    });
  }

  onMessage(msg) {
    const previous = this.value;
    super.onMessage(msg);
    if (this.value !== previous) this.pollProgramState();
    this.waiters = this.waiters.filter((w) => !w(this.value));
    this.update();
  }

  waitForMode(mode) {
    return new Promise((resolve, reject) => {
      if (this.value === mode) return resolve();
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for robot mode "${enums.RobotMode[mode][0]}"`)), MODE_TIMEOUT_MS);
      this.waiters.push((value) => {
        if (value !== mode) return false;
        clearTimeout(timer);
        resolve();
        return true;
      });
    });
  }

  async pollProgramState() {
    if (this.value !== RobotMode.RUNNING || this.polling) return;
    this.polling = true;
    try {
      const res = await ros.callService("/dashboard_client/program_state", {}, PROGRAM_STATE);
      this.program = res.success ? { state: res.state.state } : null;
      this.dashboardBusy = false;
    } catch (err) {
      this.program = null;
      this.dashboardBusy = err.message.includes("timed out");
    } finally {
      this.polling = false;
    }
    this.update();
  }

  update() {
    if (this.value !== RobotMode.RUNNING) {
      this.sub.textContent = "";
    } else if (!this.program) {
      this.sub.textContent = this.dashboardBusy ? "Dashboard server busy" : "Program state unknown";
      this.dataset.severity = "warn";
    } else {
      const state = this.program.state;
      this.sub.textContent = `Program ${state[0]}${state.slice(1).toLowerCase()}`;
      this.dataset.severity = state === "PLAYING" ? "ok" : "warn";
    }
    this.menu.refresh();
  }

  // Steps from the current robot mode to a playing program.
  startSteps() {
    const steps = [];
    if (this.value === RobotMode.POWER_OFF) {
      steps.push({ label: `Power on, then wait for robot mode "Idle"`, run: () => dashboardThenWait(this, "power_on", RobotMode.IDLE) });
    }
    steps.push({ label: `Ensure ${TARGET_PROGRAM} is loaded`, run: () => this.ensureProgram() });
    if (this.value !== RobotMode.RUNNING) {
      steps.push({ label: `Release brakes, then wait for robot mode "Running"`, run: () => dashboardThenWait(this, "brake_release", RobotMode.RUNNING) });
    }
    steps.push({ label: "Play program", run: (report) => this.playProgram(steps.at(-1), report) });
    return steps;
  }

  // Restarting the program is needed after dashboard_client restarts before the
  // arm accepts motion commands again.
  restartSteps() {
    const steps = [
      { label: `Stop program, then wait for program state "Stopped"`, run: () => this.stopProgram() },
      { label: "Play program", run: (report) => this.playProgram(steps[1], report) },
    ];
    return steps;
  }

  async stopProgram() {
    await dashboard("stop");
    const deadline = performance.now() + STOP_TIMEOUT_MS;
    while (performance.now() < deadline) {
      if ((await this.readProgramState(deadline - performance.now())) === "STOPPED") return;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error(`Timed out waiting for program state "Stopped"`);
  }

  // Polls program_state until dashboard_client answers; it queues calls behind a
  // blocking one. Returns null on timeout.
  async readProgramState(timeoutMs) {
    const deadline = performance.now() + timeoutMs;
    while (performance.now() < deadline) {
      try {
        return (await ros.callService("/dashboard_client/program_state", {}, PROGRAM_STATE)).state.state;
      } catch {
        // dashboard_client still blocked; keep waiting
      }
    }
    return null;
  }

  // After a cold boot PolyScope ignores the first play: dashboard_client blocks
  // ~30 s waiting for PLAYING, then reports STOPPED. While it is blocked every
  // dashboard service (including program_state) queues behind it, so verify by
  // polling until an answer arrives, and retry play if the program is not playing.
  async playProgram(step, report) {
    for (let attempt = 1; attempt <= PLAY_ATTEMPTS; attempt++) {
      step.label = attempt === 1 ? "Play program" : `Play program (attempt ${attempt} of ${PLAY_ATTEMPTS})`;
      report();
      await dashboard("play").catch(() => {});
      const state = await this.readProgramState(PLAY_VERIFY_MS);
      if (state === "PLAYING") return;
      if (state === null) throw new Error("Dashboard server did not respond");
    }
    throw new Error(`Program still not playing after ${PLAY_ATTEMPTS} attempts`);
  }

  async ensureProgram() {
    let loaded = (await dashboard("program_state", "ur_dashboard_msgs/srv/GetProgramState")).program_name.trim();
    if (!loaded) loaded = (await dashboard("get_loaded_program", "ur_dashboard_msgs/srv/GetLoadedProgram")).program_name.trim();
    if (loaded.split("/").pop() === TARGET_PROGRAM) return;
    await dashboard("load_program", "ur_dashboard_msgs/srv/Load", { filename: TARGET_PROGRAM });
  }

  menuContent() {
    const startable =
      this.value === RobotMode.POWER_OFF ||
      this.value === RobotMode.IDLE ||
      (this.value === RobotMode.RUNNING && this.program && this.program.state !== "PLAYING");
    const parts = [];
    if (startable) {
      if (this.safetyMode !== null && this.safetyMode !== SafetyMode.NORMAL) {
        parts.push(`<p>Clear the UR safety mode first.</p>`);
      } else {
        // After a failure the menu already shows the failed step list; skip the preview.
        const list = this.menu.error ? "" : `<ol class="steps">${this.startSteps().map(({ label }) => `<li>${label}</li>`).join("")}</ol>`;
        parts.push(`${list}<hold-button data-action="start">Hold to start arm</hold-button>`);
      }
    }
    if (this.value === RobotMode.RUNNING && this.program?.state === "PLAYING") {
      parts.push(`<hold-button data-action="restart">Hold to restart program</hold-button>`);
    }
    if (this.value === RobotMode.IDLE || this.value === RobotMode.RUNNING) {
      parts.push(`<hold-button class="danger" data-action="power_off">Hold to power off arm</hold-button>`);
    }
    if (parts.length) return parts.join(`<hr class="menu-sep">`);
    if (WAITING_MODES.includes(this.value)) return `<p class="pending">Please wait…</p>`;
    return null;
  }
}

customElements.define("ur-robot-mode", UrRobotMode);
