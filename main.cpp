/**
 * Robotics Explained - Complete Working Web App (C++)
 * Standalone HTTP server using standard sockets (works on Linux, macOS, and Windows).
 * Compile (Linux/macOS): g++ -std=c++17 -O2 robotics_webapp.cpp -o robotics_webapp
 * Compile (Windows):     g++ -std=c++17 -O2 robotics_webapp.cpp -o robotics_webapp.exe -lws2_32
 * Run:                   ./robotics_webapp
 * Open:                  http://127.0.0.1:8082
 */

#include <cmath>
#include <cstdio>
#include <cstring>
#include <iostream>
#include <sstream>
#include <string>

#ifdef _WIN32
  #include <winsock2.h>
  #include <ws2tcpip.h>
  #pragma comment(lib, "ws2_32.lib")
  using SocketType = SOCKET;
  #define CLOSE_SOCKET closesocket
#else
  #include <arpa/inet.h>
  #include <netinet/in.h>
  #include <sys/socket.h>
  #include <unistd.h>
  using SocketType = int;
  #define INVALID_SOCKET -1
  #define CLOSE_SOCKET close
#endif

constexpr double PI = 3.14159265358979323846;

const std::string HTML_PAGE = R"HTML(<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Robotics Explained - C++ Web App</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b1120; color: #e2e8f0; max-width: 960px; margin: 0 auto; padding: 24px; }
    h1 { color: #a78bfa; margin-bottom: 4px; }
    .subtitle { color: #94a3b8; margin-bottom: 24px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
    .card { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 16px; }
    .card h3 { color: #c4b5fd; margin-top: 0; }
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
  <div class="subtitle">Interactive Learning Hub &amp; 2-Link Robotic Arm Simulator (Powered by C++ Socket Server)</div>

  <div class="grid">
    <div class="card">
      <h3>1. Kinematics (Forward &amp; Inverse)</h3>
      <p>Maps joint-space angles into Cartesian end-effector coordinates and orientation.</p>
      <code>x = L1*cos(&theta;1) + L2*cos(&theta;1 + &theta;2)</code>
    </div>
    <div class="card">
      <h3>2. Sensors &amp; State Estimation</h3>
      <p>Fuses wheel encoders, IMUs, LiDAR, and stereo vision for localization and mapping (SLAM).</p>
      <code>x&#770; = x_pred + K * (z - H * x_pred)</code>
    </div>
    <div class="card">
      <h3>3. Real-Time Control Loops</h3>
      <p>High-frequency C++ control loops drive actuators smoothly with minimal latency.</p>
      <code>u(t) = Kp*e(t) + Ki*&int;e(t)dt + Kd*de/dt</code>
    </div>
    <div class="card">
      <h3>4. Motion &amp; Path Planning</h3>
      <p>Computes collision-free trajectories using A*, Dijkstra, RRT*, and spline optimization.</p>
      <code>f(n) = g(n) + h(n)</code>
    </div>
  </div>

  <div class="sim">
    <canvas id="armCanvas" width="340" height="340"></canvas>
    <div class="controls">
      <h3 style="margin-top:0;color:#a78bfa;">Live Forward Kinematics Simulator</h3>
      <p style="color:#94a3b8;font-size:14px;">Computed natively in C++ via <code>/api/fk</code>.</p>
      <label>Joint 1 Angle (&theta;1): <span id="t1Val">45</span>&deg;</label>
      <input type="range" id="t1" min="-180" max="180" value="45" oninput="updateSim()" />
      <label>Joint 2 Angle (&theta;2): <span id="t2Val">30</span>&deg;</label>
      <input type="range" id="t2" min="-180" max="180" value="30" oninput="updateSim()" />
      <div class="readout" id="readout">Loading...</div>
    </div>
  </div>

  <script>
    async function updateSim() {
      const t1 = document.getElementById('t1').value;
      const t2 = document.getElementById('t2').value;
      document.getElementById('t1Val').textContent = t1;
      document.getElementById('t2Val').textContent = t2;

      const res = await fetch(`/api/fk?l1=80&l2=65&t1=${t1}&t2=${t2}`);
      const data = await res.json();

      document.getElementById('readout').innerHTML =
        `Joint 1: (${data.x1}, ${data.y1})<br>` +
        `End-Effector: (${data.x2}, ${data.y2})<br>` +
        `Total Reach: ${data.reach} mm`;

      const canvas = document.getElementById('armCanvas');
      const ctx = canvas.getContext('2d');
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(0, cy); ctx.lineTo(canvas.width, cy);
      ctx.moveTo(cx, 0); ctx.lineTo(cx, canvas.height);
      ctx.stroke();

      const j1x = cx + data.x1, j1y = cy - data.y1;
      const eex = cx + data.x2, eey = cy - data.y2;

      ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(j1x, j1y); ctx.stroke();

      ctx.strokeStyle = '#34d399'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(j1x, j1y); ctx.lineTo(eex, eey); ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      [[cx, cy], [j1x, j1y]].forEach(([x, y]) => {
        ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      });
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath(); ctx.arc(eex, eey, 6, 0, Math.PI * 2); ctx.fill();
    }
    updateSim();
  </script>
</body>
</html>)HTML";

double getQueryParam(const std::string& path, const std::string& key, double defaultVal) {
    std::string token = key + "=";
    size_t pos = path.find(token);
    if (pos == std::string::npos) return defaultVal;
    try {
        return std::stod(path.substr(pos + token.size()));
    } catch (...) {
        return defaultVal;
    }
}

std::string buildHttpResponse(int statusCode, const std::string& statusText,
                              const std::string& contentType, const std::string& body) {
    std::ostringstream oss;
    oss << "HTTP/1.1 " << statusCode << " " << statusText << "\r\n"
        << "Content-Type: " << contentType << "\r\n"
        << "Content-Length: " << body.size() << "\r\n"
        << "Connection: close\r\n\r\n"
        << body;
    return oss.str();
}

int main() {
#ifdef _WIN32
    WSADATA wsaData;
    WSAStartup(MAKEWORD(2, 2), &wsaData);
#endif

    SocketType serverFd = socket(AF_INET, SOCK_STREAM, 0);
    if (serverFd == INVALID_SOCKET) {
        std::cerr << "Failed to create socket.\n";
        return 1;
    }

    int opt = 1;
    setsockopt(serverFd, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt), sizeof(opt));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = htons(8082);

    if (bind(serverFd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) < 0) {
        std::cerr << "Failed to bind port 8082.\n";
        CLOSE_SOCKET(serverFd);
        return 1;
    }

    listen(serverFd, 16);
    std::cout << "Robotics Explained C++ Web App running at http://127.0.0.1:8082\n";

    while (true) {
        SocketType clientFd = accept(serverFd, nullptr, nullptr);
        if (clientFd == INVALID_SOCKET) continue;

        char buffer[4096] = {0};
        int received = recv(clientFd, buffer, sizeof(buffer) - 1, 0);
        if (received > 0) {
            std::istringstream reqStream(buffer);
            std::string method, path;
            reqStream >> method >> path;

            std::string response;
            if (path == "/") {
                response = buildHttpResponse(200, "OK", "text/html; charset=utf-8", HTML_PAGE);
            } else if (path.rfind("/api/fk", 0) == 0) {
                double l1 = getQueryParam(path, "l1", 80.0);
                double l2 = getQueryParam(path, "l2", 65.0);
                double t1 = getQueryParam(path, "t1", 45.0) * PI / 180.0;
                double t2 = getQueryParam(path, "t2", 30.0) * PI / 180.0;

                double x1 = l1 * std::cos(t1);
                double y1 = l1 * std::sin(t1);
                double x2 = x1 + l2 * std::cos(t1 + t2);
                double y2 = y1 + l2 * std::sin(t1 + t2);
                double reach = std::hypot(x2, y2);

                char json[256];
                std::snprintf(json, sizeof(json),
                              "{\"x1\":%.2f,\"y1\":%.2f,\"x2\":%.2f,\"y2\":%.2f,\"reach\":%.2f}",
                              x1, y1, x2, y2, reach);
                response = buildHttpResponse(200, "OK", "application/json", json);
            } else {
                response = buildHttpResponse(404, "Not Found", "application/json", "{\"error\":\"Not Found\"}");
            }
            send(clientFd, response.c_str(), static_cast<int>(response.size()), 0);
        }
        CLOSE_SOCKET(clientFd);
    }

    CLOSE_SOCKET(serverFd);
#ifdef _WIN32
    WSACleanup();
#endif
    return 0;
}