// Mirrors ur_dashboard_msgs/msg/SafetyMode and RobotMode.
// severity: "ok" | "warn" | "bad", used for badge colouring.

export const SafetyMode = {
  NORMAL: 1,
  REDUCED: 2,
  PROTECTIVE_STOP: 3,
  RECOVERY: 4,
  SAFEGUARD_STOP: 5,
  SYSTEM_EMERGENCY_STOP: 6,
  ROBOT_EMERGENCY_STOP: 7,
  VIOLATION: 8,
  FAULT: 9,
  VALIDATE_JOINT_ID: 10,
  UNDEFINED_SAFETY_MODE: 11,
  AUTOMATIC_MODE_SAFEGUARD_STOP: 12,
  SYSTEM_THREE_POSITION_ENABLING_STOP: 13,
};

export const RobotMode = {
  NO_CONTROLLER: -1,
  DISCONNECTED: 0,
  CONFIRM_SAFETY: 1,
  BOOTING: 2,
  POWER_OFF: 3,
  POWER_ON: 4,
  IDLE: 5,
  BACKDRIVE: 6,
  RUNNING: 7,
  UPDATING_FIRMWARE: 8,
};

export const enums = {
  SafetyMode: {
    1: ["Normal", "ok"],
    2: ["Reduced", "warn"],
    3: ["Protective stop", "bad"],
    4: ["Recovery", "warn"],
    5: ["Safeguard stop", "bad"],
    6: ["System emergency stop", "bad"],
    7: ["Robot emergency stop", "bad"],
    8: ["Violation", "bad"],
    9: ["Fault", "bad"],
    10: ["Validate joint ID", "warn"],
    11: ["Undefined", "warn"],
    12: ["Automatic mode safeguard stop", "bad"],
    13: ["Three-position enabling stop", "bad"],
  },
  RobotMode: {
    [-1]: ["No controller", "bad"],
    0: ["Disconnected", "bad"],
    1: ["Confirm safety", "warn"],
    2: ["Booting", "warn"],
    3: ["Power off", "warn"],
    4: ["Power on", "warn"],
    5: ["Idle", "warn"],
    6: ["Backdrive", "warn"],
    7: ["Running", "ok"],
    8: ["Updating firmware", "warn"],
  },
};
