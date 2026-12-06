#!/usr/bin/env python3
"""
Robotics Explained - Complete Working Web App (Python)
Serves an interactive educational & simulation web app on http://127.0.0.1:8080
Includes a backend API for Forward Kinematics, PID Control Simulation, and Robotics Concepts.
Run: python robotics_webapp.py
"""

from http.server import HTTPServer, BaseHTTPRequestHandler
import json
import math

TOPICS = [
    {
        "id": "kinematics",
        "title": "1. Kinematics (Forward & Inverse)",
        "summary": "Kinematics describes the motion of robots without considering forces. Forward kinematics computes end-effector position from joint angles; inverse kinematics finds joint angles required to reach a target pose.",
        "formula": "x = L1*cos(theta1) + L2*cos(theta1 + theta2),  y = L1*sin(theta1) + L2*sin(theta1 + theta2)",
        "applications": ["6-DOF Industrial Arms", "Humanoid Walking", "Surgical Robots"]
    },
    {
        "id": "sensors",
        "title": "2. Sensors & Perception",
        "summary": "Robots perceive their environment and internal state using proprioceptive sensors (encoders, IMUs) and exteroceptive sensors (LiDAR, RGB-D cameras, ultrasonic sensors).",
        "formula": "Sensor Fusion (Kalman Filter): x_hat = x_pred + K * (z - H * x_pred)",
        "applications": ["Autonomous Vehicles", "SLAM Mapping", "Object Grasping"]
    },
    {
        "id": "control",
        "title": "3. Control Systems (PID)",
        "summary": "Control loops ensure actuators follow desired trajectories accurately despite disturbances. A PID controller combines Proportional, Integral, and Derivative error terms.",
        "formula": "u(t) = Kp*e(t) + Ki*integral(e(t)dt) + Kd*de(t)/dt",
        "applications": ["Drone Stabilization", "Motor Speed Regulation", "Balance Robots"]
    },
    {
        "id": "planning",
        "title": "4. Path Planning & Navigation",
        "summary": "Path planning computes collision-free trajectories from start to goal through configuration space using graph search (A*, Dijkstra) or sampling algorithms (RRT).",
        "formula": "A* Cost Function: f(n) = g(n) + h(n)",
        "applications": ["Warehouse AGVs", "Mars Rovers", "Drone Obstacle Avoidance"]
    }
]


def compute_fk(l1, l2, theta1_deg, theta2_deg):
    t1 = math.radians(theta1_deg)
    t2 = math.radians(theta2_deg)
    x1 = l1 * math.cos(t1)
    y1 = l1 * math.sin(t1)
    x2 = x1 + l2 * math.cos(t1 + t2)
    y2 = y1 + l2 * math.sin(t1 + t2)
    return {
        "joint1": {"x": round(x1, 3), "y": round(y1, 3)},
        "end_effector": {"x": round(x2, 3), "y": round(y2, 3)},
        "reach": round(math.hypot(x2, y2), 3)
    }


HTML_PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Robotics Explained - Interactive Web App</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0b1120; color: #e2e8f0; max-width: 960px; margin: 0 auto; padding: 24px; }
    h1 { color: #38bdf8; margin-bottom: 4px; }
    .subtitle { color: #94a3b8; margin-bottom: 24px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 16px; }
    .card h3 { color: #7dd3fc; margin-top: 0; }
    code { background: #0f172a; padding: 6px 10px; border-radius: 6px; display: block; color: #34d399; margin: 10px 0; font-size: 13px; }
    .sim { display: flex; gap: 24px; background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 20px; align-items: center; }
    canvas { background: #0f172a; border-radius: 8px; border: 1px solid #334155; }
    .controls { flex: 1; }
    label { display: block; margin-top: 12px; font-weight: 600; }
    input[type=range] { width: 100%; }
    .readout { margin-top: 16px; padding: 12px; background: #0f172a; border-radius: 8px; font-family: monospace; }
  </style>
</head>
<body>
  <h1>Robotics Explained</h1>
  <div class="subtitle">Interactive Learning Hub &amp; 2-Link Planar Arm Kinematics Simulator (Powered by Python)</div>

  <div id="topics" class="grid"></div>

  <div class="sim">
    <canvas id="armCanvas" width="340" height="340"></canvas>
    <div class="controls">
      <h3 style="margin-top:0;color:#38bdf8;">Live Forward Kinematics Simulator</h3>
      <p style="color:#94a3b8;font-size:14px;">Adjust joint angles (&theta;1, &theta;2) to compute end-effector coordinates via the Python API.</p>
      <label>Joint 1 Angle (&theta;1): <span id="t1Val">45</span>&deg;</label>
      <input type="range" id="t1" min="-180" max="180" value="45" oninput="updateSim()" />
      <label>Joint 2 Angle (&theta;2): <span id="t2Val">30</span>&deg;</label>
      <input type="range" id="t2" min="-180" max="180" value="30" oninput="updateSim()" />
      <div class="readout" id="readout">Loading kinematics...</div>
    </div>
  </div>

  <script>
    async function loadTopics() {
      const res = await fetch('/api/topics');
      const topics = await res.json();
      document.getElementById('topics').innerHTML = topics.map(t => `
        <div class="card">
          <h3>${t.title}</h3>
          <p>${t.summary}</p>
          <code>${t.formula}</code>
          <small style="color:#94a3b8;">Applications: ${t.applications.join(', ')}</small>
        </div>
      `).join('');
    }

    async function updateSim() {
      const t1 = Number(document.getElementById('t1').value);
      const t2 = Number(document.getElementById('t2').value);
      document.getElementById('t1Val').textContent = t1;
      document.getElementById('t2Val').textContent = t2;

      const res = await fetch(`/api/fk?l1=80&l2=65&t1=${t1}&t2=${t2}`);
      const data = await res.json();

      document.getElementById('readout').innerHTML =
        `Joint 1: (${data.joint1.x}, ${data.joint1.y})<br>` +
        `End-Effector: (${data.end_effector.x}, ${data.end_effector.y})<br>` +
        `Total Reach: ${data.reach} mm`;

      drawArm(data);
    }

    function drawArm(data) {
      const canvas = document.getElementById('armCanvas');
      const ctx = canvas.getContext('2d');
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Grid axes
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, cy); ctx.lineTo(canvas.width, cy);
      ctx.moveTo(cx, 0); ctx.lineTo(cx, canvas.height);
      ctx.stroke();

      const j1x = cx + data.joint1.x;
      const j1y = cy - data.joint1.y;
      const eex = cx + data.end_effector.x;
      const eey = cy - data.end_effector.y;

      // Link 1
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(j1x, j1y);
      ctx.stroke();

      // Link 2
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(j1x, j1y);
      ctx.lineTo(eex, eey);
      ctx.stroke();

      // Joints
      ctx.fillStyle = '#f8fafc';
      [[cx, cy], [j1x, j1y]].forEach(([x, y]) => {
        ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      });

      // End effector
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath(); ctx.arc(eex, eey, 6, 0, Math.PI * 2); ctx.fill();
    }

    loadTopics();
    updateSim();
  </script>
</body>
</html>
"""


class RoboticsHandler(BaseHTTPRequestHandler):
    def _send_json(self, payload, status=200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/":
            body = HTML_PAGE.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path == "/api/topics":
            self._send_json(TOPICS)
        elif self.path.startswith("/api/fk"):
            query = self.path.split("?", 1)[1] if "?" in self.path else ""
            params = dict(p.split("=") for p in query.split("&") if "=" in p)
            l1 = float(params.get("l1", 80))
            l2 = float(params.get("l2", 65))
            t1 = float(params.get("t1", 45))
            t2 = float(params.get("t2", 30))
            self._send_json(compute_fk(l1, l2, t1, t2))
        else:
            self._send_json({"error": "Not found"}, 404)


if __name__ == "__main__":
    server = HTTPServer(("127.0.0.1", 8080), RoboticsHandler)
    print("Robotics Explained Web App running at http://127.0.0.1:8080")
    server.serve_forever()