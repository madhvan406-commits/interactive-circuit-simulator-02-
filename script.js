/**
 * CircuitLab Pro — Real-Time Modified Nodal Analysis (MNA) Circuit Engine
 * Supports DC Sources, Square Wave Generators, Resistors, Capacitors (Backward Euler),
 * Nonlinear Piece-wise LEDs, Switches, Ground nodes, Live Electron Flow & Oscilloscope.
 */

const GRID = 24;
const DT = 0.0005; // 0.5ms physics timestep

// State
let components = [];
let wires = [];
let selectedId = null;
let selectedType = null; // 'comp' | 'wire'
let activeTool = null;
let wireStart = null; // { compId, termIdx, x, y }
let draggingComp = null;
let dragOffset = { x: 0, y: 0 };
let isRunning = true;
let simTime = 0;
let scopeHistory = new Array(140).fill(0);
let electronPhase = 0;

// DOM Refs
const svg = document.getElementById('circuit-svg');
const layerWires = document.getElementById('layer-wires');
const layerElectrons = document.getElementById('layer-electrons');
const layerComps = document.getElementById('layer-components');
const layerPreview = document.getElementById('layer-preview');
const scopeCanvas = document.getElementById('scope-canvas');
const scopeCtx = scopeCanvas.getContext('2d');

// Component Specifications
const COMP_SPECS = {
  vsource:   { name: 'DC Battery',   unit: 'V',  default: 9,    min: 1,   max: 24,   step: 0.5, terminals: [[-48, 0], [48, 0]] },
  pulse:     { name: 'Square Wave',  unit: 'Hz', default: 25,   min: 5,   max: 100,  step: 5,   terminals: [[-48, 0], [48, 0]] },
  resistor:  { name: 'Resistor',     unit: 'Ω',  default: 330,  min: 10,  max: 10000,step: 10,  terminals: [[-48, 0], [48, 0]] },
  capacitor: { name: 'Capacitor',    unit: 'µF', default: 100,  min: 10,  max: 1000, step: 10,  terminals: [[-48, 0], [48, 0]] },
  led:       { name: 'Red LED',      unit: 'Vf', default: 2.0,  min: 1.8, max: 3.3,  step: 0.1, terminals: [[-48, 0], [48, 0]] },
  switch:    { name: 'SPST Switch',  unit: '',   default: 1,    min: 0,   max: 1,    step: 1,   terminals: [[-48, 0], [48, 0]] },
  ground:    { name: 'Ground (0V)',  unit: 'V',  default: 0,    min: 0,   max: 0,    step: 0,   terminals: [[0, -24]] }
};

function snap(val) {
  return Math.round(val / GRID) * GRID;
}

function uid() {
  return 'id_' + Math.random().toString(36).slice(2, 9);
}

// Compute World Coordinates of a Component's Terminals
function getTerminalWorldPos(comp, termIdx) {
  const spec = COMP_SPECS[comp.type];
  const [lx, ly] = spec.terminals[termIdx];
  const rad = (comp.rotation * Math.PI) / 180;
  const rx = Math.round(lx * Math.cos(rad) - ly * Math.sin(rad));
  const ry = Math.round(lx * Math.sin(rad) + ly * Math.cos(rad));
  return { x: comp.x + rx, y: comp.y + ry };
}

// ==========================================
// MODIFIED NODAL ANALYSIS (MNA) SOLVER
// ==========================================
function solveCircuit() {
  // 1. Group connected terminals into electrical nodes using Union-Find
  const parent = {};
  const find = (k) => (parent[k] === undefined ? k : (parent[k] = find(parent[k])));
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  // Register every terminal key "compId:termIdx"
  components.forEach(c => {
    COMP_SPECS[c.type].terminals.forEach((_, idx) => {
      const key = `${c.id}:${idx}`;
      parent[key] = key;
    });
  });

  // Connect terminals linked by wires
  wires.forEach(w => {
    const k1 = `${w.from.compId}:${w.from.termIdx}`;
    const k2 = `${w.to.compId}:${w.to.termIdx}`;
    if (parent[k1] !== undefined && parent[k2] !== undefined) {
      union(k1, k2);
    }
  });

  // Also merge terminals overlapping at exact same grid coordinates
  const coordMap = {};
  components.forEach(c => {
    COMP_SPECS[c.type].terminals.forEach((_, idx) => {
      const pos = getTerminalWorldPos(c, idx);
      const ck = `${pos.x},${pos.y}`;
      const tk = `${c.id}:${idx}`;
      if (coordMap[ck]) union(coordMap[ck], tk);
      else coordMap[ck] = tk;
    });
  });

  // Identify Ground root(s)
  const groundRoots = new Set();
  components.filter(c => c.type === 'ground').forEach(g => {
    groundRoots.add(find(`${g.id}:0`));
  });

  // Assign integer node IDs (0 = Ground, 1..N = unknown nodes)
  const rootToNode = {};
  let nodeCount = 0;
  Object.keys(parent).forEach(k => {
    const r = find(k);
    if (groundRoots.has(r)) {
      rootToNode[r] = 0;
    } else if (rootToNode[r] === undefined) {
      nodeCount++;
      rootToNode[r] = nodeCount;
    }
  });

  // Voltage sources add extra branch current variables to MNA matrix
  const vSources = components.filter(c => c.type === 'vsource' || c.type === 'pulse');
  const size = nodeCount + vSources.length;

  if (size === 0) return;

  // Build Matrix A (size x size) and RHS Vector Z (size)
  const A = Array.from({ length: size }, () => new Float64Array(size));
  const Z = new Float64Array(size);

  const stampConductance = (n1, n2, g) => {
    if (n1 > 0) A[n1 - 1][n1 - 1] += g;
    if (n2 > 0) A[n2 - 1][n2 - 1] += g;
    if (n1 > 0 && n2 > 0) {
      A[n1 - 1][n2 - 1] -= g;
      A[n2 - 1][n1 - 1] -= g;
    }
  };

  const stampCurrent = (n1, n2, i) => {
    if (n1 > 0) Z[n1 - 1] -= i;
    if (n2 > 0) Z[n2 - 1] += i;
  };

  // Add tiny Gmin to every node to prevent singular matrices on floating islands
  for (let i = 0; i < nodeCount; i++) {
    A[i][i] += 1e-9;
  }

  // Stamp passive & nonlinear components
  components.forEach(c => {
    if (c.type === 'ground') return;
    const n1 = rootToNode[find(`${c.id}:0`)] ?? 0;
    const n2 = rootToNode[find(`${c.id}:1`)] ?? 0;

    if (c.type === 'resistor') {
      const g = 1 / Math.max(0.1, c.value);
      stampConductance(n1, n2, g);
    } else if (c.type === 'switch') {
      const g = c.value > 0.5 ? 1000 : 1e-9; // 1mΩ closed, 1GΩ open
      stampConductance(n1, n2, g);
    } else if (c.type === 'capacitor') {
      // Backward Euler companion model: G_eq = C / dt, I_eq = G_eq * V_prev
      const C = c.value * 1e-6;
      const geq = C / DT;
      const vPrev = c.prevV || 0;
      stampConductance(n1, n2, geq);
      stampCurrent(n1, n2, -geq * vPrev);
    } else if (c.type === 'led') {
      // Piece-wise linear diode model (forward drop Vf, dynamic resistance 15Ω)
      const vf = c.value;
      const vDrop = c.lastV || 0;
      if (vDrop > vf * 0.85) {
        const rd = 15;
        const g = 1 / rd;
        stampConductance(n1, n2, g);
        stampCurrent(n1, n2, -g * vf);
      } else {
        stampConductance(n1, n2, 1e-7); // Reverse/off leakage
      }
    }
  });

  // Stamp independent voltage sources
  vSources.forEach((vs, idx) => {
    const nNeg = rootToNode[find(`${vs.id}:0`)] ?? 0;
    const nPos = rootToNode[find(`${vs.id}:1`)] ?? 0;
    const row = nodeCount + idx;

    let volts = vs.value;
    if (vs.type === 'pulse') {
      const period = 1 / vs.value;
      volts = (simTime % period) < (period * 0.5) ? 5.0 : 0.0;
    }

    if (nPos > 0) {
      A[nPos - 1][row] += 1;
      A[row][nPos - 1] += 1;
    }
    if (nNeg > 0) {
      A[nNeg - 1][row] -= 1;
      A[row][nNeg - 1] -= 1;
    }
    Z[row] = volts;
  });

  // Gaussian Elimination with Partial Pivoting
  const X = gaussianSolve(A, Z);
  if (!X) return;

  // Extract Node Voltages
  const nodeV = new Float64Array(nodeCount + 1);
  for (let i = 1; i <= nodeCount; i++) {
    nodeV[i] = X[i - 1];
  }

  // Update Component Electrical Metrics
  let overcurrentWarning = false;

  components.forEach(c => {
    if (c.type === 'ground') {
      c.v = 0; c.i = 0; c.p = 0;
      return;
    }
    const n1 = rootToNode[find(`${c.id}:0`)] ?? 0;
    const n2 = rootToNode[find(`${c.id}:1`)] ?? 0;
    const v1 = nodeV[n1];
    const v2 = nodeV[n2];
    const dv = v1 - v2;

    c.v = dv;
    c.lastV = dv;

    if (c.type === 'resistor') {
      c.i = dv / c.value;
    } else if (c.type === 'switch') {
      c.i = c.value > 0.5 ? dv * 1000 : 0;
    } else if (c.type === 'capacitor') {
      const C = c.value * 1e-6;
      c.i = (C / DT) * (dv - (c.prevV || 0));
      c.prevV = dv;
    } else if (c.type === 'led') {
      c.i = dv > c.value * 0.85 ? (dv - c.value) / 15 : 0;
      if (c.i > 0.04) overcurrentWarning = true; // >40mA burns LED
    } else if (c.type === 'vsource' || c.type === 'pulse') {
      const vsIdx = vSources.indexOf(c);
      c.i = -X[nodeCount + vsIdx];
      c.v = v2 - v1;
    }

    c.p = Math.abs(c.v * c.i);
  });

  // Propagate current onto wires for animation
  wires.forEach(w => {
    const cFrom = components.find(c => c.id === w.from.compId);
    w.current = cFrom ? (cFrom.i || 0) : 0;
  });

  // Update Health Status
  const healthBox = document.getElementById('health-box');
  if (groundRoots.size === 0 && components.length > 0) {
    healthBox.className = 'health-box warn';
    healthBox.textContent = '⚠️ Missing Ground (GND) reference node. Add a Ground symbol.';
  } else if (overcurrentWarning) {
    healthBox.className = 'health-box warn';
    healthBox.textContent = '🔥 Overcurrent Warning: LED current exceeds 40mA! Increase series resistance.';
  } else {
    healthBox.className = 'health-box';
    healthBox.textContent = '✅ All components operating within safe thermal limits.';
  }
}

function gaussianSolve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    for (let k = i + 1; k < n; k++) {
      if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
    }
    [A[i], A[maxRow]] = [A[maxRow], A[i]];
    [b[i], b[maxRow]] = [b[maxRow], b[i]];

    if (Math.abs(A[i][i]) < 1e-12) continue;

    for (let k = i + 1; k < n; k++) {
      const factor = A[k][i] / A[i][i];
      for (let j = i; j < n; j++) A[k][j] -= factor * A[i][j];
      b[k] -= factor * b[i];
    }
  }

  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let sum = 0;
    for (let j = i + 1; j < n; j++) sum += A[i][j] * x[j];
    x[i] = Math.abs(A[i][i]) < 1e-12 ? 0 : (b[i] - sum) / A[i][i];
  }
  return x;
}

// ==========================================
// SVG RENDERING ENGINE
// ==========================================
function renderCircuit() {
  layerWires.innerHTML = '';
  layerComps.innerHTML = '';

  // Draw Wires
  wires.forEach(w => {
    const c1 = components.find(c => c.id === w.from.compId);
    const c2 = components.find(c => c.id === w.to.compId);
    if (!c1 || !c2) return;

    const p1 = getTerminalWorldPos(c1, w.from.termIdx);
    const p2 = getTerminalWorldPos(c2, w.to.termIdx);
    const midX = p2.x;
    const midY = p1.y;

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    path.setAttribute('points', `${p1.x},${p1.y} ${midX},${midY} ${p2.x},${p2.y}`);
    path.setAttribute('class', `wire-line ${selectedId === w.id ? 'selected' : ''}`);
    path.addEventListener('click', (e) => {
      e.stopPropagation();
      selectItem(w.id, 'wire');
    });
    layerWires.appendChild(path);
  });

  // Draw Components
  components.forEach(c => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('transform', `translate(${c.x}, ${c.y}) rotate(${c.rotation})`);
    g.setAttribute('class', `comp-group ${selectedId === c.id ? 'comp-selected' : ''}`);

    // Selection Halo
    const halo = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    halo.setAttribute('x', -44);
    halo.setAttribute('y', -26);
    halo.setAttribute('width', 88);
    halo.setAttribute('height', 52);
    halo.setAttribute('rx', 8);
    halo.setAttribute('fill', 'transparent');
    halo.setAttribute('class', 'comp-halo');
    g.appendChild(halo);

    // Component Symbol Graphics
    g.innerHTML += getComponentSVG(c);

    // Terminals
    COMP_SPECS[c.type].terminals.forEach(([tx, ty], idx) => {
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', tx);
      circle.setAttribute('cy', ty);
      circle.setAttribute('r', 4.5);
      circle.setAttribute('class', 'terminal');
      circle.addEventListener('click', (e) => {
        e.stopPropagation();
        handleTerminalClick(c.id, idx);
      });
      g.appendChild(circle);
    });

    // Drag & Select Events
    g.addEventListener('mousedown', (e) => {
      if (e.target.classList.contains('terminal')) return;
      e.stopPropagation();
      selectItem(c.id, 'comp');
      draggingComp = c;
      const pt = getMouseSVG(e);
      dragOffset = { x: pt.x - c.x, y: pt.y - c.y };
    });

    g.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      if (c.type === 'switch') {
        c.value = c.value > 0.5 ? 0 : 1;
        renderCircuit();
      }
    });

    layerComps.appendChild(g);
  });
}

function getComponentSVG(c) {
  const spec = COMP_SPECS[c.type];
  const label = `<text y="-32" class="comp-label">${c.name}</text>`;
  const valStr = c.type === 'switch' ? (c.value > 0.5 ? 'CLOSED' : 'OPEN') :
                 c.type === 'ground' ? '0V' : `${c.value}${spec.unit}`;
  const valText = `<text y="40" class="comp-val">${valStr}</text>`;

  switch (c.type) {
    case 'resistor':
      return `${label}${valText}
        <line x1="-48" y1="0" x2="-28" y2="0" stroke="#94a3b8" stroke-width="3"/>
        <polyline points="-28,0 -22,-10 -14,10 -6,-10 2,10 10,-10 18,10 24,0" fill="none" stroke="#f59e0b" stroke-width="3" stroke-linejoin="round"/>
        <line x1="24" y1="0" x2="48" y2="0" stroke="#94a3b8" stroke-width="3"/>`;

    case 'vsource':
      return `${label}${valText}
        <line x1="-48" y1="0" x2="-10" y2="0" stroke="#94a3b8" stroke-width="3"/>
        <line x1="-10" y1="-10" x2="-10" y2="10" stroke="#f43f5e" stroke-width="4"/>
        <line x1="10" y1="-18" x2="10" y2="18" stroke="#10b981" stroke-width="4"/>
        <line x1="10" y1="0" x2="48" y2="0" stroke="#94a3b8" stroke-width="3"/>
        <text x="20" y="-12" fill="#10b981" font-size="12" font-weight="bold">+</text>`;

    case 'pulse':
      return `${label}${valText}
        <line x1="-48" y1="0" x2="-18" y2="0" stroke="#94a3b8" stroke-width="3"/>
        <circle cx="0" cy="0" r="18" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>
        <polyline points="-10,5 -10,-5 0,-5 0,5 10,5 10,-5" fill="none" stroke="#38bdf8" stroke-width="2"/>
        <line x1="18" y1="0" x2="48" y2="0" stroke="#94a3b8" stroke-width="3"/>`;

    case 'capacitor':
      return `${label}${valText}
        <line x1="-48" y1="0" x2="-6" y2="0" stroke="#94a3b8" stroke-width="3"/>
        <line x1="-6" y1="-16" x2="-6" y2="16" stroke="#38bdf8" stroke-width="3.5"/>
        <line x1="6" y1="-16" x2="6" y2="16" stroke="#38bdf8" stroke-width="3.5"/>
        <line x1="6" y1="0" x2="48" y2="0" stroke="#94a3b8" stroke-width="3"/>`;

    case 'led': {
      const ma = Math.max(0, (c.i || 0) * 1000);
      const brightness = Math.min(1, ma / 20);
      const glowAttr = brightness > 0.05 ? 'filter="url(#glow)"' : '';
      const fill = brightness > 0.05 ? `rgba(244, 63, 94, ${0.3 + brightness * 0.7})` : '#1e293b';
      return `${label}${valText}
        <line x1="-48" y1="0" x2="-12" y2="0" stroke="#94a3b8" stroke-width="3"/>
        <polygon points="-12,-14 -12,14 12,0" fill="${fill}" stroke="#f43f5e" stroke-width="2.5" ${glowAttr}/>
        <line x1="12" y1="-14" x2="12" y2="14" stroke="#f43f5e" stroke-width="3"/>
        <line x1="12" y1="0" x2="48" y2="0" stroke="#94a3b8" stroke-width="3"/>`;
    }

    case 'switch': {
      const closed = c.value > 0.5;
      return `${label}${valText}
        <line x1="-48" y1="0" x2="-16" y2="0" stroke="#94a3b8" stroke-width="3"/>
        <circle cx="-16" cy="0" r="3.5" fill="#38bdf8"/>
        <line x1="-16" y1="0" x2="16" y2="${closed ? 0 : -16}" stroke="#10b981" stroke-width="3" stroke-linecap="round"/>
        <circle cx="16" cy="0" r="3.5" fill="#38bdf8"/>
        <line x1="16" y1="0" x2="48" y2="0" stroke="#94a3b8" stroke-width="3"/>`;
    }

    case 'ground':
      return `
        <line x1="0" y1="-24" x2="0" y2="0" stroke="#94a3b8" stroke-width="3"/>
        <line x1="-16" y1="0" x2="16" y2="0" stroke="#10b981" stroke-width="3"/>
        <line x1="-10" y1="6" x2="10" y2="6" stroke="#10b981" stroke-width="2.5"/>
        <line x1="-4" y1="12" x2="4" y2="12" stroke="#10b981" stroke-width="2"/>`;
  }
}

// Animated Electron Flow Particles along Wires
function renderElectrons() {
  layerElectrons.innerHTML = '';
  wires.forEach(w => {
    const curr = w.current || 0;
    if (Math.abs(curr) < 1e-5) return;

    const c1 = components.find(c => c.id === w.from.compId);
    const c2 = components.find(c => c.id === w.to.compId);
    if (!c1 || !c2) return;

    const p1 = getTerminalWorldPos(c1, w.from.termIdx);
    const p2 = getTerminalWorldPos(c2, w.to.termIdx);
    const pts = [p1, { x: p2.x, y: p1.y }, p2];

    const speed = Math.min(4, Math.max(0.4, Math.abs(curr) * 80));
    const dir = curr >= 0 ? 1 : -1;
    const offset = ((electronPhase * speed * dir) % 24 + 24) % 24;

    for (let seg = 0; seg < pts.length - 1; seg++) {
      const a = pts[seg], b = pts[seg + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;

      for (let d = offset; d < len; d += 24) {
        const t = d / len;
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('cx', a.x + dx * t);
        dot.setAttribute('cy', a.y + dy * t);
        dot.setAttribute('r', 2.8);
        dot.setAttribute('fill', '#38bdf8');
        layerElectrons.appendChild(dot);
      }
    }
  });
}

// ==========================================
// INTERACTION & WIRING HANDLERS
// ==========================================
function getMouseSVG(e) {
  const rect = svg.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function handleTerminalClick(compId, termIdx) {
  const comp = components.find(c => c.id === compId);
  const pos = getTerminalWorldPos(comp, termIdx);

  if (!wireStart) {
    wireStart = { compId, termIdx, x: pos.x, y: pos.y };
    document.getElementById('status-msg').textContent = 'Wiring... Click destination terminal (Esc to cancel)';
  } else {
    if (wireStart.compId !== compId || wireStart.termIdx !== termIdx) {
      wires.push({
        id: uid(),
        from: { compId: wireStart.compId, termIdx: wireStart.termIdx },
        to: { compId, termIdx },
        current: 0
      });
    }
    wireStart = null;
    layerPreview.innerHTML = '';
    document.getElementById('status-msg').textContent = 'Wire connected';
    renderCircuit();
  }
}

svg.addEventListener('mousemove', (e) => {
  const pt = getMouseSVG(e);

  if (draggingComp) {
    draggingComp.x = snap(pt.x - dragOffset.x);
    draggingComp.y = snap(pt.y - dragOffset.y);
    renderCircuit();
  } else if (wireStart) {
    const sx = snap(pt.x), sy = snap(pt.y);
    layerPreview.innerHTML = `<polyline points="${wireStart.x},${wireStart.y} ${sx},${wireStart.y} ${sx},${sy}" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="5 5"/>`;
  }
});

window.addEventListener('mouseup', () => {
  draggingComp = null;
});

svg.addEventListener('click', (e) => {
  if (activeTool && activeTool !== 'wire') {
    const pt = getMouseSVG(e);
    addComponent(activeTool, snap(pt.x), snap(pt.y));
    setActiveTool(null);
  } else {
    selectItem(null, null);
  }
});

function addComponent(type, x, y, value = null, rotation = 0) {
  const spec = COMP_SPECS[type];
  const count = components.filter(c => c.type === type).length + 1;
  const prefix = { vsource: 'V', pulse: 'CLK', resistor: 'R', capacitor: 'C', led: 'D', switch: 'SW', ground: 'GND' }[type];
  const comp = {
    id: uid(),
    type,
    name: `${prefix}${count}`,
    x, y,
    rotation,
    value: value !== null ? value : spec.default,
    v: 0, i: 0, p: 0, prevV: 0, lastV: 0
  };
  components.push(comp);
  selectItem(comp.id, 'comp');
  renderCircuit();
  return comp;
}

// ==========================================
// INSPECTOR & OSCILLOSCOPE UI
// ====================================