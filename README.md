# Neobotix MMO-700 Dashboard

Browser dashboard for monitoring and operating the MMO-700.

## Usage

1. Start the robot stack.
2. Start rosbridge (with rosapi) and serve the dashboard over HTTP:

       ros2 launch neo_dashboard dashboard.launch.yaml

3. Open `http://<host>:8080/`.
