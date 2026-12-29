/* ==========================================================================
   VoltLab — Virtual Circuit Simulator
   Engine: Modified Nodal Analysis (MNA) DC Solver with Kirchhoff & Ohm's Law
   Pure vanilla JavaScript, zero dependencies, GitHub Pages ready.
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------------
   * Constants & Component Definitions
   * ------------------------------------------------------------------------ */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const GRID_SIZE = 20;
  const PIN_HALF_SPAN = 60; // 120px pin-to-pin aligns pins on the 20px grid
// Electrical model constants
  const R_SWITCH_CLOSED = 1e-4;     // 0.1 mΩ closed contact resistance
  const R_AMMETER_SHUNT = 1e-4;     // 0.1 mΩ ideal-like ammeter shunt
  const R_VOLTMETER_INPUT = 1e7;    // 10 MΩ real-world DMM input impedance
  const R_BATTERY_FAULT_INT = 0.08; // Fallback internal resistance on short circuit
  const SHORT_THRESHOLD_OHM = 0.15; // Below this across a battery => short circuit
  const BULB_OVERLOAD_WATTS = 10;   // Thermal warning threshold for bulbs

  const COMPONENT_META = {
    battery:   { label: 'Battery',   prefix: 'B', defaultProps: { voltage: 9 } },
    resistor:  { label: 'Resistor',  prefix: 'R', defaultProps: { resistance: 100 } },
    bulb:      { label: 'Bulb',      prefix: 'L', defaultProps: { resistance: 50 } },
    switch:    { label: 'Switch',    prefix: 'S', defaultProps: { closed: true } },
    ammeter:   { label: 'Ammeter',   prefix: 'A', defaultProps: {} },
    voltmeter: { label: 'Voltmeter', prefix: 'V', defaultProps: {} }
  };
  // Standard 4-band resistor color table
  const COLOR_BANDS = [
    { digit: 0, name: 'Black',  hex: '#1f2937' },
    { digit: 1, name: 'Brown',  hex: '#7c2d12' },
    { digit: 2, name: 'Red',    hex: '#dc2626' },
    { digit: 3, name: 'Orange', hex: '#ea580c' },
    { digit: 4, name: 'Yellow', hex: '#eab308' },
    { digit: 5, name: 'Green',  hex: '#16a34a' },
    { digit: 6, name: 'Blue',   hex: '#2563eb' },
    { digit: 7, name: 'Violet', hex: '#7c3aed' },
    { digit: 8, name: 'Gray',   hex: '#6b7280' },
    { digit: 9, name: 'White',  hex: '#f1f5f9' }
  ];

  /* ------------------------------------------------------------------------
   * Pre-built Example Circuits
   * ------------------------------------------------------------------------ */
  function getPresetData(name) {
    switch (name) {
      case 'series':
        return {
          components: [
            { id: 'B1', type: 'battery',  x: 180, y: 290, rot: 90,  voltage: 12 },
            { id: 'S1', type: 'switch',   x: 340, y: 150, rot: 0,   closed: true },
            { id: 'R1', type: 'resistor', x: 540, y: 150, rot: 0,   resistance: 100 },
            { id: 'R2', type: 'resistor', x: 700, y: 290, rot: 90,  resistance: 200 },
            { id: 'R3', type: 'resistor', x: 540, y: 430, rot: 180, resistance: 300 },
            { id: 'A1', type: 'ammeter',  x: 340, y: 430, rot: 180 }
          ],
          wires: [
            { id: 'W1', from: 'B1:0', to: 'S1:0' },
            { id: 'W2', from: 'S1:1', to: 'R1:0' },
            { id: 'W3', from: 'R1:1', to: 'R2:0' },
            { id: 'W4', from: 'R2:1', to: 'R3:0' },
            { id: 'W5', from: 'R3:1', to: 'A1:0' },
            { id: 'W6', from: 'A1:1', to: 'B1:1' }
          ]
        };
        case 'parallel':
        return {
          components: [
            { id: 'B1', type: 'battery',  x: 160, y: 300, rot: 90, voltage: 12 },
            { id: 'A1', type: 'ammeter',  x: 320, y: 140, rot: 0 },
            { id: 'R1', type: 'resistor', x: 460, y: 300, rot: 90, resistance: 100 },
            { id: 'R2', type: 'resistor', x: 640, y: 300, rot: 90, resistance: 200 },
            { id: 'L1', type: 'bulb',     x: 800, y: 300, rot: 90, resistance: 60 }
          ],
          wires: [
            { id: 'W1', from: 'B1:0', to: 'A1:0' },
            { id: 'W2', from: 'A1:1', to: 'R1:0' },
            { id: 'W3', from: 'R1:0', to: 'R2:0' },
            { id: 'W4', from: 'R2:0', to: 'L1:0' },
            { id: 'W5', from: 'R1:1', to: 'B1:1' },
            { id: 'W6', from: 'R2:1', to: 'R1:1' },
            { id: 'W7', from: 'L1:1', to: 'R2:1' }
          ]
        };
        case 'divider':
        return {
          components: [
            { id: 'B1', type: 'battery',   x: 200, y: 300, rot: 90, voltage: 10 },
            { id: 'R1', type: 'resistor',  x: 420, y: 200, rot: 90, resistance: 1000 },
            { id: 'R2', type: 'resistor',  x: 420, y: 400, rot: 90, resistance: 1000 },
            { id: 'V1', type: 'voltmeter', x: 660, y: 400, rot: 90 }
          ],
          wires: [
            { id: 'W1', from: 'B1:0', to: 'R1:0' },
            { id: 'W2', from: 'R1:1', to: 'R2:0' },
            { id: 'W3', from: 'R2:1', to: 'B1:1' },
            { id: 'W4', from: 'R2:0', to: 'V1:0' },
            { id: 'W5', from: 'V1:1', to: 'R2:1' }
          ]
        };
        case 'switchedParallel':
        return {
          components: [
            { id: 'B1', type: 'battery', x: 160, y: 300, rot: 90, voltage: 9 },
            { id: 'S1', type: 'switch',  x: 340, y: 200, rot: 0,  closed: true },
            { id: 'L1', type: 'bulb',    x: 560, y: 200, rot: 0,  resistance: 45 },
            { id: 'S2', type: 'switch',  x: 340, y: 400, rot: 0,  closed: false },
            { id: 'L2', type: 'bulb',    x: 560, y: 400, rot: 0,  resistance: 90 },
            { id: 'A1', type: 'ammeter', x: 740, y: 300, rot: 90 }
          ],
          wires: [
            { id: 'W1', from: 'B1:0', to: 'S1:0' },
            { id: 'W2', from: 'S1:0', to: 'S2:0' },
            { id: 'W3', from: 'S1:1', to: 'L1:0' },
            { id: 'W4', from: 'S2:1', to: 'L2:0' },
            { id: 'W5', from: 'L1:1', to: 'A1:0' },
            { id: 'W6', from: 'L2:1', to: 'A1:0' },
            { id: 'W7', from: 'A1:1', to: 'B1:1' }
          ]
        };
        case 'shortDemo':
        return {
          components: [
            { id: 'B1', type: 'battery', x: 260, y: 300, rot: 90, voltage: 9 },
            { id: 'S1', type: 'switch',  x: 480, y: 180, rot: 0,  closed: true },
            { id: 'A1', type: 'ammeter', x: 640, y: 300, rot: 90 }
          ],
          wires: [
            { id: 'W1', from: 'B1:0', to: 'S1:0' },
            { id: 'W2', from: 'S1:1', to: 'A1:0' },
            { id: 'W3', from: 'A1:1', to: 'B1:1' }
          ]
        };

      case 'starter':
      default:
        return {
          components: [
            { id: 'B1', type: 'battery',   x: 180, y: 300, rot: 90,  voltage: 9 },
            { id: 'S1', type: 'switch',    x: 340, y: 140, rot: 0,   closed: true },
            { id: 'R1', type: 'resistor',  x: 560, y: 140, rot: 0,   resistance: 100 },
            { id: 'L1', type: 'bulb',      x: 720, y: 300, rot: 90,  resistance: 50 },
            { id: 'V1', type: 'voltmeter', x: 540, y: 300, rot: 90 },
            { id: 'A1', type: 'ammeter',   x: 440, y: 460, rot: 180 }
          ],
          wires: [
            { id: 'W1', from: 'B1:0', to: 'S1:0' },
            { id: 'W2', from: 'S1:1', to: 'R1:0' },
            { id: 'W3', from: 'R1:1', to: 'L1:0' },
            { id: 'W4', from: 'L1:1', to: 'A1:0' },
            { id: 'W5', from: 'A1:1', to: 'B1:1' },
            { id: 'W6', from: 'V1:0', to: 'L1:0' },
            { id: 'W7', from: 'V1:1', to: 'L1:1' }
          ]
        };
    }
  }
  /* ------------------------------------------------------------------------
   * Application State
   * ------------------------------------------------------------------------ */
  const state = {
    components: [],
    wires: [],
    selected: null,        // { kind: 'component'|'wire', id }
    mode: 'select',        // 'select' | 'wire'
    wireStartPin: null,    // 'B1:0'
    pointerWorld: { x: 0, y: 0 },
    snapToGrid: true,
    flowMode: 'conventional', // 'conventional' | 'electron'
    running: true,
    elapsed: 0,
    presetName: 'starter',
    view: { x: 0, y: 0, w: 960, h: 600 },
    zoom: 1,
    history: [],
    lastResult: null,
    draggingComp: null,
    panning: null,
    flowOffset: 0,
    animFrame: null,
    lastFrameTs: 0,
    idCounters: { B: 1, R: 1, L: 1, S: 1, A: 1, V: 1, W: 1 }
  };
  /* ------------------------------------------------------------------------
   * DOM References
   * ------------------------------------------------------------------------ */
  const dom = {
    svg: document.getElementById('circuitSvg'),
    stage: document.getElementById('canvasStage'),
    viewport: document.getElementById('viewportGroup'),
    layerWires: document.getElementById('layerWires'),
    layerFlow: document.getElementById('layerFlow'),
    layerPreview: document.getElementById('layerPreview'),
    layerComponents: document.getElementById('layerComponents'),
    layerTerminals: document.getElementById('layerTerminals'),
    emptyState: document.getElementById('emptyState'),
    toastContainer: document.getElementById('toastContainer'),

    btnStart: document.getElementById('btnStart'),
    btnStop: document.getElementById('btnStop'),
    btnReset: document.getElementById('btnReset'),
    btnClear: document.getElementById('btnClear'),
    btnLoadStarter: document.getElementById('btnLoadStarter'),
    presetSelect: document.getElementById('presetSelect'),

    btnWireTool: document.getElementById('btnWireTool'),
    modeSelect: document.getElementById('modeSelect'),
    modeWire: document.getElementById('modeWire'),
    btnRotate: document.getElementById('btnRotate'),
    btnDuplicate: document.getElementById('btnDuplicate'),
    btnDelete: document.getElementById('btnDelete'),
    btnUndo: document.getElementById('btnUndo'),
    btnFlowDir: document.getElementById('btnFlowDir'),
    flowDirLabel: document.getElementById('flowDirLabel'),
    btnSnapGrid: document.getElementById('btnSnapGrid'),
    btnZoomOut: document.getElementById('btnZoomOut'),
    btnZoomIn: document.getElementById('btnZoomIn'),
    btnFitView: document.getElementById('btnFitView'),
    zoomLabel: document.getElementById('zoomLabel'),
    headerStatusBadge: document.getElementById('headerStatusBadge'),
    headerStatusText: document.getElementById('headerStatusText'),
    simTimer: document.getElementById('simTimer'),
    modeHint: document.getElementById('modeHint'),
    circuitCounts: document.getElementById('circuitCounts'),

    circuitStatusCard: document.getElementById('circuitStatusCard'),
    circuitStatusTitle: document.getElementById('circuitStatusTitle'),
    circuitStatusDesc: document.getElementById('circuitStatusDesc'),

    metricVoltage: document.getElementById('metricVoltage'),
    metricCurrent: document.getElementById('metricCurrent'),
    metricResistance: document.getElementById('metricResistance'),
    metricPower: document.getElementById('metricPower'),

    inspectorTitle: document.getElementById('inspectorTitle'),
    inspectorBadge: document.getElementById('inspectorBadge'),
    inspectorBody: document.getElementById('inspectorBody'),

    lawCheckBadge: document.getElementById('lawCheckBadge'),
    equationsBox: document.getElementById('equationsBox'),

    warningsCard: document.getElementById('warningsCard'),
    warningCountBadge: document.getElementById('warningCountBadge'),
    warningsList: document.getElementById('warningsList'),

    readingsCount: document.getElementById('readingsCount'),
    readingsTableBody: document.getElementById('readingsTableBody'),
    mainLayout: document.querySelector('.main-layout'),
    mobileTabs: document.querySelectorAll('.mobile-tab'),
    libraryItems: document.querySelectorAll('.lib-item[draggable="true"]')
  };

  /* ------------------------------------------------------------------------
   * Formatting & Geometry Helpers
   * ------------------------------------------------------------------------ */
  function createSvgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function snap(val) {
    return state.snapToGrid ? Math.round(val / GRID_SIZE) * GRID_SIZE : Math.round(val);
  }

  function normalizeRot(deg) {
    return ((deg % 360) + 360) % 360;
  }

  function getPinLocal(pinIndex) {
    return pinIndex === 0
      ? { x: -PIN_HALF_SPAN, y: 0, nx: -1, ny: 0 }
      : { x: PIN_HALF_SPAN,  y: 0, nx:  1, ny: 0 };
  }
  function getPinWorld(comp, pinIndex) {
    const local = getPinLocal(pinIndex);
    const rad = (normalizeRot(comp.rot) * Math.PI) / 180;
    const cos = Math.round(Math.cos(rad));
    const sin = Math.round(Math.sin(rad));
    return {
      x: comp.x + local.x * cos - local.y * sin,
      y: comp.y + local.x * sin + local.y * cos,
      nx: local.nx * cos - local.ny * sin,
      ny: local.nx * sin + local.ny * cos
    };
  }

  function parsePinKey(key) {
    const [compId, idxStr] = key.split(':');
    return { compId, pinIndex: Number(idxStr) };
  }

  function getCompById(id) {
    return state.components.find(c => c.id === id) || null;
  }
  function getWireById(id) {
    return state.wires.find(w => w.id === id) || null;
  }

  function formatVoltage(v) {
    if (!Number.isFinite(v)) return '— V';
    const abs = Math.abs(v);
    if (abs < 1e-4) return '0.00 V';
    if (abs < 0.01) return `${(v * 1000).toFixed(2)} mV`;
    return `${v.toFixed(2)} V`;
  }

  function formatCurrent(a) {
    if (!Number.isFinite(a)) return '— A';
    const abs = Math.abs(a);
    if (abs < 1e-7) return '0.00 mA';
    if (abs < 1e-3) return `${(a * 1e6).toFixed(1)} µA`;
    if (abs < 1)    return `${(a * 1000).toFixed(1)} mA`;
    return `${a.toFixed(2)} A`;
  }

  function formatResistance(r) {
    if (!Number.isFinite(r)) return '∞ Ω';
    if (r >= 1e6) return `${(r / 1e6).toFixed(2)} MΩ`;
    if (r >= 1e3) return `${(r / 1e3).toFixed(2)} kΩ`;
    if (r < 1)    return `${r.toFixed(2)} Ω`;
    return `${r % 1 === 0 ? r.toFixed(0) : r.toFixed(1)} Ω`;
  }

  function formatPower(w) {
    if (!Number.isFinite(w)) return '— W';
    const abs = Math.abs(w);
    if (abs < 1e-6) return '0.00 W';
    if (abs < 1e-3) return `${(w * 1e6).toFixed(1)} µW`;
    if (abs < 0.1)  return `${(w * 1000).toFixed(1)} mW`;
    return `${w.toFixed(2)} W`;
    /** Compute 4 resistor color bands from an Ω value (supports ×0.1 gold multiplier for < 10 Ω). */
  function getResistorBands(resistance) {
    const r = Math.max(1, Math.min(99e6, Number(resistance) || 1));
    if (r < 10) {
      const scaled = Math.max(10, Math.min(99, Math.round(r * 10)));
      return [
        COLOR_BANDS[Math.floor(scaled / 10)] || COLOR_BANDS[1],
        COLOR_BANDS[scaled % 10] || COLOR_BANDS[0],
        { name: 'Gold (×0.1)', hex: '#d4af37' },
        { name: 'Gold (±5%)', hex: '#d4af37' }
      ];
    }
    const exp = Math.floor(Math.log10(r));
    const norm = r / Math.pow(10, Math.max(0, exp - 1));
    const twoDigits = Math.max(10, Math.min(99, Math.round(norm)));
    const d1 = Math.floor(twoDigits / 10);
    const d2 = twoDigits % 10;
    const multExp = Math.max(0, Math.min(6, exp - 1));
    return [
      COLOR_BANDS[d1] || COLOR_BANDS[1],
      COLOR_BANDS[d2] || COLOR_BANDS[0],
      COLOR_BANDS[multExp] || COLOR_BANDS[0],
      { name: 'Gold (±5%)', hex: '#d4af37' }
    ];
  }

  /** Convert client mouse/touch coordinates into SVG world coordinates. */
  function clientToWorld(clientX, clientY) {
    const pt = dom.svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = dom.svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const svgPt = pt.matrixTransform(ctm.inverse());
    return { x: svgPt.x, y: svgPt.y };
  }
    function showToast(message, kind = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = message;
    dom.toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 220ms ease';
      setTimeout(() => el.remove(), 240);
    }, 2600);
  }

  /* ------------------------------------------------------------------------
   * Undo History & ID Management
   * ------------------------------------------------------------------------ */
  function syncIdCounters() {
    const maxMap = { B: 0, R: 0, L: 0, S: 0, A: 0, V: 0, W: 0 };
    for (const c of state.components) {
      const m = /^([A-Z]+)(\d+)$/.exec(c.id);
      if (m && m[1] in maxMap) {
        maxMap[m[1]] = Math.max(maxMap[m[1]], Number(m[2]));
      }
    }
    for (const w of state.wires) {
      const m = /^W(\d+)$/.exec(w.id);
      if (m) maxMap.W = Math.max(maxMap.W, Number(m[1]));
    }
    for (const k of Object.keys(maxMap)) {
      state.idCounters[k] = maxMap[k] + 1;
    }
  }

  function nextId(prefix) {
    const id = `${prefix}${state.idCounters[prefix] || 1}`;
    state.idCounters[prefix] = (state.idCounters[prefix] || 1) + 1;
    return id;
  }
    function pushHistory() {
    const snapshot = JSON.stringify({
      components: state.components,
      wires: state.wires
    });
    const last = state.history[state.history.length - 1];
    if (last === snapshot) return;
    state.history.push(snapshot);
    if (state.history.length > 40) state.history.shift();
    updateToolbarButtons();
  }

  function undoLast() {
    if (state.history.length === 0) return;
    const prev = JSON.parse(state.history.pop());
    state.components = prev.components;
    state.wires = prev.wires;
    state.selected = null;
    state.wireStartPin = null;
    syncIdCounters();
    solveAndRender();
    showToast('Undid last change');
  }

  /* ------------------------------------------------------------------------
   * Union-Find Helper (for wire nets & short-circuit detection)
   * ------------------------------------------------------------------------ */
  class UnionFind {
    constructor() {
      this.parent = new Map();
    }
    ensure(x) {
      if (!this.parent.has(x)) this.parent.set(x, x);
    }
    find(x) {
      this.ensure(x);
      let r = x;
      while (this.parent.get(r) !== r) r = this.parent.get(r);
      let curr = x;
      while (curr !== r) {
        const next = this.parent.get(curr);
        this.parent.set(curr, r);
        curr = next;
      }
      return r;
    }
    union(a, b) {
      const ra = this.find(a);
      const rb = this.find(b);
      if (ra !== rb) this.parent.set(rb, ra);
    }
  }

  /* ------------------------------------------------------------------------
   * Linear Algebra: Gaussian Elimination with Partial Pivoting
   * ------------------------------------------------------------------------ */
  function solveLinearSystem(A, b) {
    const n = b.length;
    if (n === 0) return [];

    // Build augmented matrix copy
    const M = new Array(n);
    for (let i = 0; i < n; i++) {
      M[i] = new Float64Array(n + 1);
      for (let j = 0; j < n; j++) M[i][j] = A[i][j];
      M[i][n] = b[i];
    }

    for (let col = 0; col < n; col++) {
      let pivotRow = col;
      let maxVal = Math.abs(M[col][col]);
      for (let r = col + 1; r < n; r++) {
        const val = Math.abs(M[r][col]);
        if (val > maxVal) {
          maxVal = val;
          pivotRow = r;
        }
      }
      if (maxVal < 1e-13) {
        return null; // Singular or ill-conditioned
      }
      if (pivotRow !== col) {
        const tmp = M[col];
        M[col] = M[pivotRow];
        M[pivotRow] = tmp;
      }
      const pivot = M[col][col];
      for (let r = col + 1; r < n; r++) {
        const factor = M[r][col] / pivot;
        if (factor === 0) continue;
        M[r][col] = 0;
        for (let c = col + 1; c <= n; c++) {
          M[r][c] -= factor * M[col][c];
        }
      }
    }

    // Back substitution
    const x = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let sum = M[i][n];
      for (let j = i + 1; j < n; j++) {
        sum -= M[i][j] * x[j];
      }
      x[i] = sum / M[i][i];
      if (!Number.isFinite(x[i])) return null;
    }
    return Array.from(x);
  }

  /* ------------------------------------------------------------------------
   * Core DC Circuit Solver (Modified Nodal Analysis + Kirchhoff's Laws)
   * ------------------------------------------------------------------------ */
  function solveCircuit(components, wires) {
    const result = {
      status: 'empty',       // 'empty' | 'no-source' | 'incomplete' | 'complete' | 'fault'
      statusTitle: 'Empty Workspace',
      statusDesc: 'Add components from the library or load a preset to begin.',
      isComplete: false,
      isShortCircuit: false,
      sourceVoltage: 0,
      totalCurrent: 0,
      equivalentResistance: Infinity,
      totalPower: 0,
      kvlSourceSum: 0,
      kvlDropSum: 0,
      kclMaxError: 0,
      warnings: [],
      faultedCompIds: new Set(),
      shortedWireIds: new Set(),
      compReadings: {},      // id -> { v, i, r, p, v0, v1, active, overload, brightness }
      wireCurrents: {},      // wireId -> signed current from wire.from -> wire.to
      pinNet: {},            // pinKey -> netId
      nodeVoltages: {}       // netId -> voltage
    };

    for (const c of components) {
      result.compReadings[c.id] = {
        v: 0, i: 0, r: getEffectiveResistance(c), p: 0,
        v0: 0, v1: 0, active: false, overload: false, brightness: 0
      };
    }
    for (const w of wires) {
      result.wireCurrents[w.id] = 0;
    }

    if (components.length === 0) {
      return result;
    }

    const batteries = components.filter(c => c.type === 'battery');
    if (batteries.length === 0) {
      result.status = 'no-source';
      result.statusTitle = 'No Power Source';
      result.statusDesc = 'Add a Battery from the Component Library to power this circuit.';
      result.warnings.push({
        level: 'info',
        text: 'No battery found. Circuits require a voltage source to drive current.'
      });
      return result;
    }

    // 1. Build electrical nets by collapsing ideal wires with Union-Find
    const wireUf = new UnionFind();
    for (const c of components) {
      wireUf.ensure(`${c.id}:0`);
      wireUf.ensure(`${c.id}:1`);
    }
    for (const w of wires) {
      if (getCompById(parsePinKey(w.from).compId) && getCompById(parsePinKey(w.to).compId)) {
        wireUf.union(w.from, w.to);
      }
    }

    const netRoots = new Map();
    let netCount = 0;
    const getNet = (pinKey) => {
      const root = wireUf.find(pinKey);
      if (!netRoots.has(root)) {
        netRoots.set(root, netCount++);
      }
      const id = netRoots.get(root);
      result.pinNet[pinKey] = id;
      return id;
    };
    for (const c of components) {
      getNet(`${c.id}:0`);
      getNet(`${c.id}:1`);
    }

    // 2. Detect ideal short-circuits across batteries or conflicting parallel sources
    const shortUf = new UnionFind();
    for (let n = 0; n < netCount; n++) shortUf.ensure(n);
    for (const c of components) {
      const n0 = getNet(`${c.id}:0`);
      const n1 = getNet(`${c.id}:1`);
      if ((c.type === 'switch' && c.closed) || c.type === 'ammeter') {
        shortUf.union(n0, n1);
      }
    }

    let hasSourceShort = false;
    for (const b of batteries) {
      const n0 = getNet(`${b.id}:0`);
      const n1 = getNet(`${b.id}:1`);
      if (shortUf.find(n0) === shortUf.find(n1)) {
        hasSourceShort = true;
        result.isShortCircuit = true;
        result.faultedCompIds.add(b.id);
        result.warnings.push({
          level: 'critical',
          text: `Short circuit across ${b.id} (${formatVoltage(b.voltage)})! Its terminals are connected with near-zero resistance. Add a resistor or bulb in series.`
        });
      }
    }

    // Check two batteries connected directly in parallel with unequal voltages
    let hasBatteryConflict = false;
    for (let i = 0; i < batteries.length; i++) {
      for (let j = i + 1; j < batteries.length; j++) {
        const b1 = batteries[i];
        const b2 = batteries[j];
        const a0 = shortUf.find(getNet(`${b1.id}:0`));
        const a1 = shortUf.find(getNet(`${b1.id}:1`));
        const c0 = shortUf.find(getNet(`${b2.id}:0`));
        const c1 = shortUf.find(getNet(`${b2.id}:1`));
        const samePol = (a0 === c0 && a1 === c1);
        const revPol = (a0 === c1 && a1 === c0);
        if (samePol && Math.abs(b1.voltage - b2.voltage) > 0.01) {
          hasBatteryConflict = true;
          result.isShortCircuit = true;
          result.faultedCompIds.add(b1.id);
          result.faultedCompIds.add(b2.id);
          result.warnings.push({
            level: 'critical',
            text: `Voltage source conflict: ${b1.id} (${formatVoltage(b1.voltage)}) and ${b2.id} (${formatVoltage(b2.voltage)}) are shorted directly in parallel.`
          });
          } else if (revPol && Math.abs(b1.voltage + b2.voltage) > 0.01) {
          hasBatteryConflict = true;
          result.isShortCircuit = true;
          result.faultedCompIds.add(b1.id);
          result.faultedCompIds.add(b2.id);
          result.warnings.push({
            level: 'critical',
            text: `Opposing voltage conflict: ${b1.id} and ${b2.id} form an unresisted reverse-polarity loop.`
          });
        }
      }
    }

    // 3. Build conductive connectivity islands (excluding open switches and voltmeters)
    const islandUf = new UnionFind();
    for (let n = 0; n < netCount; n++) islandUf.ensure(n);
    for (const c of components) {
      const n0 = getNet(`${c.id}:0`);
      const n1 = getNet(`${c.id}:1`);
      if (c.type === 'switch' && !c.closed) continue;
      islandUf.union(n0, n1);
    }

    const islands = new Map();
    for (let n = 0; n < netCount; n++) {
      const r = islandUf.find(n);
      if (!islands.has(r)) islands.set(r, []);
      islands.get(r).push(n);
    }

    // Use fallback internal battery resistance when a short/conflict is present
    const useInternalR = hasSourceShort || hasBatteryConflict;

    // 4. Solve each electrical island using Modified Nodal Analysis (MNA)
    for (const [, islandNets] of islands) {
      const netSet = new Set(islandNets);
      const islandBatteries = batteries.filter(b => netSet.has(getNet(`${b.id}:0`)));
      if (islandBatteries.length === 0) {
        for (const n of islandNets) result.nodeVoltages[n] = 0;
        continue;
      }
      // Reference ground node (0 V) = negative terminal (pin 1) of first battery in island
      const refNet = getNet(`${islandBatteries[0].id}:1`);
      const unknownNets = islandNets.filter(n => n !== refNet);
      const netToIdx = new Map();
      unknownNets.forEach((n, idx) => netToIdx.set(n, idx));

      const numNodes = unknownNets.length;
      const vSources = useInternalR ? [] : islandBatteries;
      const dim = numNodes + vSources.length;
      if (dim === 0) {
        result.nodeVoltages[refNet] = 0;
        continue;
      }

      const G = Array.from({ length: dim }, () => new Float64Array(dim));
      const rhs = new Float64Array(dim);

      const addConductance = (n0, n1, g) => {
        const i0 = netToIdx.has(n0) ? netToIdx.get(n0) : -1;
        const i1 = netToIdx.has(n1) ? netToIdx.get(n1) : -1;
        if (i0 >= 0) G[i0][i0] += g;
        if (i1 >= 0) G[i1][i1] += g;
        if (i0 >= 0 && i1 >= 0) {
          G[i0][i1] -= g;
          G[i1][i0] -= g;
        }
      };

      const addCurrentInjection = (n0, n1, currentFrom1To0) => {
        const i0 = netToIdx.has(n0) ? netToIdx.get(n0) : -1;
        const i1 = netToIdx.has(n1) ? netToIdx.get(n1) : -1;
        if (i0 >= 0) rhs[i0] += currentFrom1To0;
        if (i1 >= 0) rhs[i1] -= currentFrom1To0;
      };

      const islandComps = components.filter(c => netSet.has(getNet(`${c.id}:0`)));
      for (const c of islandComps) {
        const n0 = getNet(`${c.id}:0`);
        const n1 = getNet(`${c.id}:1`);

        if (c.type === 'resistor' || c.type === 'bulb') {
          const r = Math.max(0.1, Number(c.resistance) || 100);
          addConductance(n0, n1, 1 / r);
        } else if (c.type === 'switch') {
          if (c.closed) addConductance(n0, n1, 1 / R_SWITCH_CLOSED);
        } else if (c.type === 'ammeter') {
          addConductance(n0, n1, 1 / R_AMMETER_SHUNT);
        } else if (c.type === 'voltmeter') {
          addConductance(n0, n1, 1 / R_VOLTMETER_INPUT);
        } else if (c.type === 'battery' && useInternalR) {
          // Norton equivalent of battery + R_BATTERY_FAULT_INT
          const gInt = 1 / R_BATTERY_FAULT_INT;
          addConductance(n0, n1, gInt);
          addCurrentInjection(n0, n1, c.voltage * gInt);
        }
      }
      // Stamp ideal voltage sources (auxiliary current variables)
      vSources.forEach((b, k) => {
        const row = numNodes + k;
        const nPos = getNet(`${b.id}:0`); // pin 0 = +
        const nNeg = getNet(`${b.id}:1`); // pin 1 = -
        const ip = netToIdx.has(nPos) ? netToIdx.get(nPos) : -1;
        const ineg = netToIdx.has(nNeg) ? netToIdx.get(nNeg) : -1;
        if (ip >= 0) {
          G[ip][row] += 1;
          G[row][ip] += 1;
        }
        if (ineg >= 0) {
          G[ineg][row] -= 1;
          G[row][ineg] -= 1;
        }
        rhs[row] = b.voltage;
      });

      let sol = solveLinearSystem(G, rhs);

      // Graceful fallback for unexpected singular loops (e.g., identical parallel ideal batteries)
      if (!sol && !useInternalR) {
        const gFallback = Array.from({ length: numNodes }, () => new Float64Array(numNodes));
        const rhsFallback = new Float64Array(numNodes);
        const addG = (n0, n1, g) => {
          const i0 = netToIdx.has(n0) ? netToIdx.get(n0) : -1;
          const i1 = netToIdx.has(n1) ? netToIdx.get(n1) : -1;
          if (i0 >= 0) gFallback[i0][i0] += g;
          if (i1 >= 0) gFallback[i1][i1] += g;
          if (i0 >= 0 && i1 >= 0) { gFallback[i0][i1] -= g; gFallback[i1][i0] -= g; }
        };
        for (const c of islandComps) {
          const n0 = getNet(`${c.id}:0`);
          const n1 = getNet(`${c.id}:1`);
          if (c.type === 'resistor' || c.type === 'bulb') addG(n0, n1, 1 / Math.max(0.1, c.resistance));
          else if (c.type === 'switch' && c.closed) addG(n0, n1, 1 / R_SWITCH_CLOSED);
          else if (c.type === 'ammeter') addG(n0, n1, 1 / R_AMMETER_SHUNT);
          else if (c.type === 'voltmeter') addG(n0, n1, 1 / R_VOLTMETER_INPUT);
          else if (c.type === 'battery') {
            const gInt = 1 / R_BATTERY_FAULT_INT;
            addG(n0, n1, gInt);
            const ip = netToIdx.has(n0) ? netToIdx.get(n0) : -1;
            const ineg = netToIdx.has(n1) ? netToIdx.get(n1) : -1;
            if (ip >= 0) rhsFallback[ip] += c.voltage * gInt;
            if (ineg >= 0) rhsFallback[ineg] -= c.voltage * gInt;
          }
        }
        const solF = solveLinearSystem(gFallback, rhsFallback);
        if (solF) {
          result.nodeVoltages[refNet] = 0;
          unknownNets.forEach((n, idx) => { result.nodeVoltages[n] = solF[idx]; });
          for (const c of islandComps) {
            const v0 = result.nodeVoltages[getNet(`${c.id}:0`)] ?? 0;
            const v1 = result.nodeVoltages[getNet(`${c.id}:1`)] ?? 0;
            const vDiff = v0 - v1;
            const rd = result.compReadings[c.id];
            rd.v0 = v0; rd.v1 = v1;
            if (c.type === 'battery') {
              rd.v = c.voltage;
              rd.i = (c.voltage - vDiff) / R_BATTERY_FAULT_INT; // current out of +
              rd.p = rd.v * rd.i;
            } else if (c.type === 'resistor' || c.type === 'bulb') {
              rd.v = vDiff; rd.i = vDiff / Math.max(0.1, c.resistance); rd.p = Math.abs(vDiff * rd.i);
            } else if (c.type === 'switch') {
              rd.v = c.closed ? 0 : vDiff; rd.i = c.closed ? vDiff / R_SWITCH_CLOSED : 0; rd.p = 0;
            } else if (c.type === 'ammeter') {
              rd.v = 0; rd.i = vDiff / R_AMMETER_SHUNT; rd.p = 0;
            } else if (c.type === 'voltmeter') {
              rd.v = vDiff; rd.i = vDiff / R_VOLTMETER_INPUT; rd.p = 0;
            }
          }
        }
        continue;
      }

      if (!sol) continue;

      result.nodeVoltages[refNet] = 0;
      unknownNets.forEach((n, idx) => {
        result.nodeVoltages[n] = sol[idx];
      });

      const vSourceCurrentMap = new Map();
      vSources.forEach((b, k) => {
        // Positive sign convention: current delivered OUT of battery '+' terminal
        vSourceCurrentMap.set(b.id, -sol[numNodes + k]);
      });

      for (const c of islandComps) {
        const v0 = result.nodeVoltages[getNet(`${c.id}:0`)] ?? 0;
        const v1 = result.nodeVoltages[getNet(`${c.id}:1`)] ?? 0;
        const vDiff = v0 - v1;
        const rd = result.compReadings[c.id];
        rd.v0 = v0;
        rd.v1 = v1;

        if (c.type === 'battery') {
          rd.v = c.voltage;
          rd.i = useInternalR
            ? (c.voltage - vDiff) / R_BATTERY_FAULT_INT
            : (vSourceCurrentMap.get(c.id) ?? 0);
          rd.p = rd.v * rd.i;
        } else if (c.type === 'resistor' || c.type === 'bulb') {
          const r = Math.max(0.1, Number(c.resistance) || 100);
          rd.v = vDiff;
          rd.i = vDiff / r;
          rd.p = Math.abs(vDiff * rd.i);
        } else if (c.type === 'switch') {
          rd.i = c.closed ? vDiff / R_SWITCH_CLOSED : 0;
          rd.v = c.closed ? (Math.abs(vDiff) < 0.01 ? 0 : vDiff) : vDiff;
          rd.p = 0;
        } else if (c.type === 'ammeter') {
          rd.i = vDiff / R_AMMETER_SHUNT;
          rd.v = Math.abs(vDiff) < 0.01 ? 0 : vDiff;
          rd.p = 0;
        } else if (c.type === 'voltmeter') {
          rd.v = vDiff;
          rd.i = vDiff / R_VOLTMETER_INPUT;
          rd.p = 0;
        }
      }
    }
    // Ensure open switches bridging two separate islands show exact ΔV across both solved nets
    for (const c of components) {
      if (c.type === 'switch' && !c.closed) {
        const v0 = result.nodeVoltages[getNet(`${c.id}:0`)] ?? 0;
        const v1 = result.nodeVoltages[getNet(`${c.id}:1`)] ?? 0;
        const rd = result.compReadings[c.id];
        rd.v0 = v0;
        rd.v1 = v1;
        rd.v = v0 - v1;
        rd.i = 0;
        rd.p = 0;
      }
    }

    // 5. Post-process brightness, overloads, and zero out tiny numerical noise
    for (const c of components) {
      const rd = result.compReadings[c.id];
      if (Math.abs(rd.v) < 1e-4) rd.v = 0;
      if (Math.abs(rd.i) < 1e-7) rd.i = 0;
      if (Math.abs(rd.p) < 1e-6) rd.p = 0;
      rd.active = Math.abs(rd.i) >= 1e-5; // >= 10 µA

      if (c.type === 'bulb') {
        const power = Math.abs(rd.p);
        if (power >= 0.015) {
          // Perceptually smooth brightness curve: 0.015 W -> dim, 0.6 W -> bright, 2+ W -> full
          rd.brightness = Math.min(1, Math.pow(power / 1.1, 0.45));
        } else {
          rd.brightness = 0;
        }
        if (power > BULB_OVERLOAD_WATTS) {
          rd.overload = true;
          result.faultedCompIds.add(c.id);
          result.warnings.push({
            level: 'critical',
            text: `Overload warning: ${c.id} is dissipating ${formatPower(power)} (exceeds safe ${BULB_OVERLOAD_WATTS} W rating). Increase resistance or lower voltage.`
          });
        }
      }
    }

    // 6. Compute exact wire branch currents via per-net KCL conductance solve
    computeWireCurrents(components, wires, result);

    // Highlight shorted wires belonging to a short-circuit net
    if (result.isShortCircuit) {
      for (const w of wires) {
        if (Math.abs(result.wireCurrents[w.id] || 0) > 10) {
          result.shortedWireIds.add(w.id);
        }
      }
    }

    // 7. Compute global summary metrics (KCL/KVL verification)
    let sourcePower = 0;
    let maxBatV = 0;
    let totalDeliveredCurrent = 0;
    let loadPowerSum = 0;
    const activeBatteries = batteries.filter(b => result.compReadings[b.id].i > 1e-5);

    for (const b of batteries) {
      const rd = result.compReadings[b.id];
      maxBatV = Math.max(maxBatV, Math.abs(b.voltage));
      if (rd.i > 0) {
        sourcePower += b.voltage * rd.i;
        totalDeliveredCurrent += rd.i;
      }
    }

    for (const c of components) {
      if (c.type === 'resistor' || c.type === 'bulb') {
        loadPowerSum += result.compReadings[c.id].p;
      }
    }

    // Check if there is a true closed conductive loop (excluding voltmeters)
    const loopUf = new UnionFind();
    for (let n = 0; n < netCount; n++) loopUf.ensure(n);
    const closedLoopEdges = [];
    for (const c of components) {
      if (c.type === 'battery' || c.type === 'voltmeter') continue;
      if (c.type === 'switch' && !c.closed) continue;
      closedLoopEdges.push([getNet(`${c.id}:0`), getNet(`${c.id}:1`)]);
    }
    for (const [a, b] of closedLoopEdges) loopUf.union(a, b);
    const anyCompleteLoop = batteries.some(b =>
      loopUf.find(getNet(`${b.id}:0`)) === loopUf.find(getNet(`${b.id}:1`))
    );
    // Source voltage headline
    if (activeBatteries.length > 0 && totalDeliveredCurrent > 1e-6) {
      result.sourceVoltage = sourcePower / totalDeliveredCurrent;
    } else {
      result.sourceVoltage = maxBatV;
    }
    result.totalCurrent = totalDeliveredCurrent;
    result.totalPower = sourcePower;
    result.equivalentResistance = totalDeliveredCurrent > 1e-5
      ? result.sourceVoltage / totalDeliveredCurrent
      : Infinity;
    result.kvlSourceSum = result.sourceVoltage;
    result.kvlDropSum = totalDeliveredCurrent > 1e-5 ? loadPowerSum / totalDeliveredCurrent : 0;

    // KCL max error across all nets
    let maxKcl = 0;
    for (let n = 0; n < netCount; n++) {
      let netSum = 0;
      for (const c of components) {
        const rd = result.compReadings[c.id];
        // Current leaving pin 0 into component (for battery, rd.i leaves pin 0 into net!)
        const iFrom0To1 = c.type === 'battery' ? -rd.i : rd.i;
        if (getNet(`${c.id}:0`) === n) netSum -= iFrom0To1;
        if (getNet(`${c.id}:1`) === n) netSum += iFrom0To1;
      }
      maxKcl = Math.max(maxKcl, Math.abs(netSum));
    }
    result.kclMaxError = maxKcl;

    // 8. Educational diagnostics for common wiring mistakes
    const openSwitches = components.filter(c => c.type === 'switch' && !c.closed);
    if (!anyCompleteLoop && !result.isShortCircuit) {
      if (openSwitches.length > 0) {
        result.warnings.push({
          level: 'warn',
          text: `Open switch detected (${openSwitches.map(s => s.id).join(', ')}). Click the switch on the canvas to close the circuit.`
        });
      }
      // Check voltmeter accidentally placed in series
      for (const vm of components.filter(c => c.type === 'voltmeter')) {
        const rd = result.compReadings[vm.id];
        if (Math.abs(rd.v) > 0.1) {
          result.warnings.push({
            level: 'info',
            text: `Voltmeter ${vm.id} is reading ${formatVoltage(Math.abs(rd.v))} with almost zero current. Voltmeters have ~10 MΩ resistance — connect them in parallel, not in series.`
          });
        }
      }
    }

    // Check ammeter wired directly across a battery
    for (const am of components.filter(c => c.type === 'ammeter')) {
      if (Math.abs(result.compReadings[am.id].i) > 10) {
        result.faultedCompIds.add(am.id);
        result.warnings.push({
          level: 'critical',
          text: `Ammeter ${am.id} is carrying dangerously high current (${formatCurrent(Math.abs(result.compReadings[am.id].i))})! Never wire an ammeter directly across a battery without a load.`
        });
      }
    }

    // Check floating/disconnected components
    const wirePinCount = new Map();
    for (const w of wires) {
      wirePinCount.set(w.from, (wirePinCount.get(w.from) || 0) + 1);
      wirePinCount.set(w.to, (wirePinCount.get(w.to) || 0) + 1);
    }
    const disconnected = components.filter(c =>
      !wirePinCount.get(`${c.id}:0`) || !wirePinCount.get(`${c.id}:1`)
    );
    if (disconnected.length > 0) {
      result.warnings.push({
        level: 'info',
        text: `Unconnected terminal(s) on: ${disconnected.map(c => c.id).join(', ')}. Wire both pins of each component.`
      });
    }
    // 9. Determine high-level circuit status
    if (result.isShortCircuit) {
      result.status = 'fault';
      result.statusTitle = 'Short Circuit Detected';
      result.statusDesc = `Near-zero resistance loop across the battery! Fault current reached ${formatCurrent(result.totalCurrent)}. Add a resistor or bulb immediately.`;
      result.isComplete = false;
    } else if (anyCompleteLoop && totalDeliveredCurrent > 1e-5) {
      result.status = 'complete';
      result.statusTitle = 'Complete Circuit';
      result.statusDesc = `Closed conductive loop active. Total current is ${formatCurrent(result.totalCurrent)} across an equivalent resistance of ${formatResistance(result.equivalentResistance)}.`;
      result.isComplete = true;
    } else {
      result.status = 'incomplete';
      result.statusTitle = 'Incomplete / Open Circuit';
      result.statusDesc = openSwitches.length > 0
        ? `Circuit is open at ${openSwitches.map(s => s.id).join(', ')}. Close the switch to allow current flow.`
        : 'No closed path connects a battery positive (+) terminal back to its negative (−) terminal.';
      result.isComplete = false;
    }

    // Sanity check for very low loop resistance warning
    if (!result.isShortCircuit && result.isComplete && result.equivalentResistance < SHORT_THRESHOLD_OHM) {
      result.status = 'fault';
      result.statusTitle = 'Short Circuit Detected';
      result.isShortCircuit = true;
    }

    return result;
  }

  /**
   * Distribute component terminal currents onto individual wire segments
   * by solving KCL inside each electrical net (exact even with redundant wire loops).
   */
  function computeWireCurrents(components, wires, result) {
    // Net injection at each pin: positive = current ENTERING the wire net from the component
    const pinInjection = new Map();
    for (const c of components) {
      const rd = result.compReadings[c.id];
      // For battery: rd.i leaves pin 0 (+) into the wire net, and returns into pin 1 (-)
      // For all other parts: rd.i enters pin 0 from the wire net, and leaves pin 1 into the wire net
      const iLeavePin0 = c.type === 'battery' ? rd.i : -rd.i;
      pinInjection.set(`${c.id}:0`, iLeavePin0);
      pinInjection.set(`${c.id}:1`, -iLeavePin0);
    }

    // Group wires by net
    const netWires = new Map();
    for (const w of wires) {
      const netId = result.pinNet[w.from];
      if (netId === undefined || result.pinNet[w.to] !== netId) continue;
      if (!netWires.has(netId)) netWires.set(netId, []);
      netWires.get(netId).push(w);
    }

    for (const [, nw] of netWires) {
      if (nw.length === 0) continue;
      const pinSet = new Set();
      for (const w of nw) {
        pinSet.add(w.from);
        pinSet.add(w.to);
      }
      const pins = Array.from(pinSet);
      if (pins.length < 2) continue;

      const refPin = pins[0];
      const unknownPins = pins.slice(1);
      const pinIdx = new Map();
      unknownPins.forEach((p, i) => pinIdx.set(p, i));

      const dim = unknownPins.length;
      const L = Array.from({ length: dim }, () => new Float64Array(dim));
      const b = new Float64Array(dim);

      // Laplacian with unit conductance per wire segment
      for (const w of nw) {
        const i0 = pinIdx.has(w.from) ? pinIdx.get(w.from) : -1;
        const i1 = pinIdx.has(w.to) ? pinIdx.get(w.to) : -1;
        if (i0 >= 0) L[i0][i0] += 1;
        if (i1 >= 0) L[i1][i1] += 1;
        if (i0 >= 0 && i1 >= 0) {
          L[i0][i1] -= 1;
          L[i1][i0] -= 1;
        }
      }

      for (const p of unknownPins) {
        b[pinIdx.get(p)] = pinInjection.get(p) || 0;
      }

      const phi = solveLinearSystem(L, b);
      if (!phi) continue;

      const getPhi = (p) => (p === refPin ? 0 : phi[pinIdx.get(p)] ?? 0);
      for (const w of nw) {
        const curr = getPhi(w.from) - getPhi(w.to);
        result.wireCurrents[w.id] = Math.abs(curr) < 1e-6 ? 0 : curr;
      }
    }
  }

  function getEffectiveResistance(comp) {
    switch (comp.type) {
      case 'resistor':
      case 'bulb':
        return Math.max(0.1, Number(comp.resistance) || 100);
      case 'switch':
        return comp.closed ? R_SWITCH_CLOSED : Infinity;
      case 'ammeter':
        return R_AMMETER_SHUNT;
      case 'voltmeter':
        return R_VOLTMETER_INPUT;
      case 'battery':
      default:
        return 0;
    }
  }

  /* ------------------------------------------------------------------------
   * Clean Orthogonal (Manhattan) Wire Path Routing
   * ------------------------------------------------------------------------ */
  function buildWirePoints(p0, p1) {
    const stub = 18;
    const s0 = { x: p0.x + (p0.nx || 0) * stub, y: p0.y + (p0.ny || 0) * stub };
    const s1 = { x: p1.x + (p1.nx || 0) * stub, y: p1.y + (p1.ny || 0) * stub };

    const pts = [p0, s0];
    const h0 = Math.abs(p0.nx || 0) > 0.5;
    const h1 = Math.abs(p1.nx || 0) > 0.5;

    if (h0 && h1) {
      const sameDir = (p0.nx * p1.nx) > 0;
      const facing = (p0.nx > 0 && s1.x >= s0.x) || (p0.nx < 0 && s1.x <= s0.x);
      if (!sameDir && facing) {
        const midX = (s0.x + s1.x) / 2;
        pts.push({ x: midX, y: s0.y }, { x: midX, y: s1.y });
      } else if (sameDir) {
        const extX = p0.nx > 0 ? Math.max(s0.x, s1.x) : Math.min(s0.x, s1.x);
        pts.push({ x: extX, y: s0.y }, { x: extX, y: s1.y });
      } else {
        const midY = (s0.y + s1.y) / 2;
        pts.push({ x: s0.x, y: midY }, { x: s1.x, y: midY });
      }
    } else if (!h0 && !h1) {
      const sameDir = (p0.ny * p1.ny) > 0;
      const facing = (p0.ny > 0 && s1.y >= s0.y) || (p0.ny < 0 && s1.y <= s0.y);
      if (!sameDir && facing) {
        const midY = (s0.y + s1.y) / 2;
        pts.push({ x: s0.x, y: midY }, { x: s1.x, y: midY });
      } else if (sameDir) {
        const extY = p0.ny > 0 ? Math.max(s0.y, s1.y) : Math.min(s0.y, s1.y);
        pts.push({ x: s0.x, y: extY }, { x: s1.x, y: extY });
      } else {
        const midX = (s0.x + s1.x) / 2;
        pts.push({ x: midX, y: s0.y }, { x: midX, y: s1.y });
      }
    } else {
      // Orthogonal pair: clean single corner
      const corner = h0 ? { x: s1.x, y: s0.y } : { x: s0.x, y: s1.y };
      pts.push(corner);
    }

    pts.push(s1, p1);
    return simplifyPolyline(pts);
  }

  function simplifyPolyline(pts) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const prev = out[out.length - 1];
      if (Math.hypot(pts[i].x - prev.x, pts[i].y - prev.y) > 0.5) {
        out.push(pts[i]);
      }
    }
    // Remove collinear middle vertices
    const clean = [out[0]];
    for (let i = 1; i < out.length - 1; i++) {
      const a = clean[clean.length - 1];
      const b = out[i];
      const c = out[i + 1];
      const sameX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5;
      const sameY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5;
      if (!sameX && !sameY) clean.push(b);
    }
    if (out.length > 1) clean.push(out[out.length - 1]);
    return clean;
  }

  function pointsToRoundedPath(pts, radius = 9) {
    if (pts.length < 2) return '';
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const next = pts[i + 1];
      const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
      const r = Math.min(radius, d1 / 2, d2 / 2);
      if (r < 1) {
        d += ` L ${curr.x} ${curr.y}`;
        continue;
      }
      const pA = {
        x: curr.x - ((curr.x - prev.x) / d1) * r,
        y: curr.y - ((curr.y - prev.y) / d1) * r
      };
      const pB = {
        x: curr.x + ((next.x - curr.x) / d2) * r,
        y: curr.y + ((next.y - curr.y) / d2) * r
      };
      d += ` L ${pA.x} ${pA.y} Q ${curr.x} ${curr.y} ${pB.x} ${pB.y}`;
    }
    const last = pts[pts.length - 1];
    d += ` L ${last.x} ${last.y}`;
    return d;
  }
    /* ------------------------------------------------------------------------
   * SVG Rendering
   * ------------------------------------------------------------------------ */
  function renderCircuit() {
    const res = state.lastResult;
    const isRunning = state.running;

    // Empty state overlay
    dom.emptyState.classList.toggle('hidden', state.components.length > 0);

    // 1. Render Wires
    dom.layerWires.innerHTML = '';
    const connectedPins = new Set();

    for (const w of state.wires) {
      const a = parsePinKey(w.from);
      const b = parsePinKey(w.to);
      const ca = getCompById(a.compId);
      const cb = getCompById(b.compId);
      if (!ca || !cb) continue;

      connectedPins.add(w.from);
      connectedPins.add(w.to);

      const p0 = getPinWorld(ca, a.pinIndex);
      const p1 = getPinWorld(cb, b.pinIndex);
      const pts = buildWirePoints(p0, p1);
      const d = pointsToRoundedPath(pts, 10);

      const curr = isRunning ? (res?.wireCurrents[w.id] || 0) : 0;
      const isEnergized = isRunning && Math.abs(curr) >= 1e-5;
      const isShorted = isRunning && res?.shortedWireIds.has(w.id);
      const isSelected = state.selected?.kind === 'wire' && state.selected.id === w.id;

      const grp = createSvgEl('g', {
        class: `wire-group${isEnergized ? ' energized' : ''}${isShorted ? ' shorted' : ''}${isSelected ? ' selected' : ''}`,
        'data-wire-id': w.id
      });
      const hit = createSvgEl('path', { d, class: 'wire-hit' });
      const path = createSvgEl('path', { d, class: 'wire-path', id: `wire-path-${w.id}` });
      grp.appendChild(hit);
      grp.appendChild(path);

      hit.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (state.mode === 'wire') return;
        selectItem('wire', w.id);
      });

      dom.layerWires.appendChild(grp);
    }

    // 2. Render Wire Preview (when drawing a wire)
    renderWirePreview();

    // 3. Render Components
    dom.layerComponents.innerHTML = '';
    dom.layerTerminals.innerHTML = '';

    for (const c of state.components) {
      const rd = res?.compReadings[c.id] || { v: 0, i: 0, r: 0, p: 0, brightness: 0, overload: false, active: false };
      const isSelected = state.selected?.kind === 'component' && state.selected.id === c.id;
      const isFaulted = isRunning && res?.faultedCompIds.has(c.id);

      const g = createSvgEl('g', {
        class: `comp-group${c.type === 'switch' ? ' switch-group' : ''}${isSelected ? ' selected' : ''}${isFaulted ? ' faulted' : ''}`,
        transform: `translate(${c.x} ${c.y})`,
        'data-comp-id': c.id
      });

      // Rotated symbol container
      const rotG = createSvgEl('g', { transform: `rotate(${normalizeRot(c.rot)})` });

      // Selection & Fault bounding rings
      rotG.appendChild(createSvgEl('rect', {
        x: -60, y: -32, width: 120, height: 64, class: 'comp-fault-ring'
      }));
      rotG.appendChild(createSvgEl('rect', {
        x: -58, y: -30, width: 116, height: 60, class: 'comp-select-ring'
      }));

      // Component hit area
      rotG.appendChild(createSvgEl('rect', {
        x: -46, y: -28, width: 92, height: 56, fill: 'transparent'
      }));
      // Draw type-specific vector schematic symbol
      drawComponentSymbol(rotG, c, rd, isRunning);
      g.appendChild(rotG);

      // Upright labels placed cleanly off the lead axis (never crossed by vertical wires!)
      const rot = normalizeRot(c.rot);
      const vertical = rot === 90 || rot === 270;
      const sideOffset = c.type === 'bulb' ? 32 : 34;
      const labelPos = vertical ? { x: sideOffset, y: -4 }  : { x: 0, y: -34 };
      const valuePos = vertical ? { x: sideOffset, y: 12 }  : { x: 0, y: 38 };
      const anchor = vertical ? 'start' : 'middle';

      const idTxt = createSvgEl('text', { x: labelPos.x, y: labelPos.y, class: 'comp-label-id' });
      idTxt.style.textAnchor = anchor;
      idTxt.textContent = c.id;
      g.appendChild(idTxt);

      const valTxt = createSvgEl('text', { x: valuePos.x, y: valuePos.y, class: 'comp-label-val' });
      valTxt.style.textAnchor = anchor;
      if (c.type === 'battery') {
        valTxt.textContent = `${Number(c.voltage).toFixed(1)} V`;
      } else if (c.type === 'resistor') {
        valTxt.textContent = formatResistance(c.resistance);
      } else if (c.type === 'bulb') {
        valTxt.textContent = isRunning && rd.p >= 0.01
          ? `${formatResistance(c.resistance)} · ${formatPower(rd.p)}`
          : formatResistance(c.resistance);
      } else if (c.type === 'switch') {
        valTxt.textContent = c.closed ? 'CLOSED' : 'OPEN';
        valTxt.setAttribute('fill', c.closed ? '#34d399' : '#fbbf24');
      } else if (c.type === 'ammeter') {
        valTxt.textContent = isRunning ? formatCurrent(Math.abs(rd.i)) : 'Ammeter';
        valTxt.setAttribute('fill', isRunning ? '#34d399' : '#94a3b8');
      } else if (c.type === 'voltmeter') {
        valTxt.textContent = isRunning ? formatVoltage(rd.v) : 'Voltmeter';
        valTxt.setAttribute('fill', isRunning ? '#38bdf8' : '#94a3b8');
      }
      g.appendChild(valTxt);

      // Attach pointer interactions to component body
      g.addEventListener('pointerdown', (e) => handleComponentPointerDown(e, c));

      dom.layerComponents.appendChild(g);

      // 4. Render Interactive Terminal Pins on top layer
      for (const pinIndex of [0, 1]) {
        const pinKey = `${c.id}:${pinIndex}`;
        const pw = getPinWorld(c, pinIndex);
        const isPos = c.type === 'battery' && pinIndex === 0;
        const isNeg = c.type === 'battery' && pinIndex === 1;
        const isStart = state.wireStartPin === pinKey;
        const isTarget = state.wireStartPin && state.wireStartPin !== pinKey;

        const tg = createSvgEl('g', {
          class: `terminal-group${isStart ? ' active-start' : ''}${isTarget ? ' valid-target' : ''}`,
          'data-pin': pinKey
        });

        const pinDot = createSvgEl('circle', {
          cx: pw.x, cy: pw.y, r: 5.5,
          class: `terminal-pin${isPos ? ' pos' : ''}${isNeg ? ' neg' : ''}${connectedPins.has(pinKey) ? ' connected' : ''}`
        });
        const pinHit = createSvgEl('circle', {
          cx: pw.x, cy: pw.y, r: 13, class: 'terminal-hit'
        });
        tg.appendChild(pinDot);
        tg.appendChild(pinHit);

        pinHit.addEventListener('pointerdown', (e) => handlePinPointerDown(e, pinKey));
        pinHit.addEventListener('pointerup', (e) => handlePinPointerUp(e, pinKey));

        dom.layerTerminals.appendChild(tg);
      }
    }

    // Update current flow dots immediately
    renderFlowDots();
  }

  function drawComponentSymbol(g, c, rd, isRunning) {
    // Common lead stubs to ±60
    const leadColor = '#94a3b8';

    if (c.type === 'battery') {
      g.appendChild(createSvgEl('line', { x1: -60, y1: 0, x2: -11, y2: 0, stroke: leadColor, 'stroke-width': 2.6 }));
      g.appendChild(createSvgEl('line', { x1: 11, y1: 0, x2: 60, y2: 0, stroke: leadColor, 'stroke-width': 2.6 }));
      // Cell housing background
      g.appendChild(createSvgEl('rect', {
        x: -22, y: -24, width: 44, height: 48, rx: 7,
        fill: '#0f172a', stroke: 'rgba(148,163,184,0.22)', 'stroke-width': 1.2
      }));
      // Positive long plate (pin 0 = left)
      g.appendChild(createSvgEl('line', {
        x1: -10, y1: -17, x2: -10, y2: 17,
        stroke: '#f43f5e', 'stroke-width': 4, 'stroke-linecap': 'round'
      }));
      // Negative short thick plate (pin 1 = right)
      g.appendChild(createSvgEl('line', {
        x1: 10, y1: -10, x2: 10, y2: 10,
        stroke: '#38bdf8', 'stroke-width': 4, 'stroke-linecap': 'round'
      }));
      // Polarity markers
      const plus = createSvgEl('text', {
        x: -32, y: -8, fill: '#f43f5e', 'font-size': 13, 'font-weight': 700,
        'text-anchor': 'middle', 'font-family': 'monospace'
      });
      plus.textContent = '+';
      const minus = createSvgEl('text', {
        x: 32, y: -8, fill: '#38bdf8', 'font-size': 13, 'font-weight': 700,
        'text-anchor': 'middle', 'font-family': 'monospace'
      });
      minus.textContent = '−';
      g.appendChild(plus);
      g.appendChild(minus);

    } else if (c.type === 'resistor') {
      g.appendChild(createSvgEl('line', { x1: -60, y1: 0, x2: -32, y2: 0, stroke: leadColor, 'stroke-width': 2.6 }));
      g.appendChild(createSvgEl('line', { x1: 32, y1: 0, x2: 60, y2: 0, stroke: leadColor, 'stroke-width': 2.6 }));
      // Ceramic resistor body
      g.appendChild(createSvgEl('rect', {
        x: -32, y: -13, width: 64, height: 26, rx: 6,
        fill: '#d6bc8e', stroke: '#8f7245', 'stroke-width': 1.8
      }));
      // Dynamic 4 color bands
      const bands = getResistorBands(c.resistance);
      const bandX = [-21, -10, 1, 16];
      bands.forEach((b, idx) => {
        g.appendChild(createSvgEl('rect', {
          x: bandX[idx], y: -12.5, width: idx === 3 ? 5 : 6, height: 25,
          fill: b.hex
        }));
      });
      // Subtle specular highlight
      g.appendChild(createSvgEl('rect', {
        x: -29, y: -10, width: 58, height: 4, rx: 2,
        fill: 'rgba(255,255,255,0.28)'
      }));

    } else if (c.type === 'bulb') {
      const b = isRunning ? rd.brightness : 0;
      g.appendChild(createSvgEl('line', { x1: -60, y1: 0, x2: -22, y2: 0, stroke: leadColor, 'stroke-width': 2.6 }));
      g.appendChild(createSvgEl('line', { x1: 22, y1: 0, x2: 60, y2: 0, stroke: leadColor, 'stroke-width': 2.6 }));

      // Radial light halo proportional to dissipated power
      if (b > 0.02) {
        const haloR = 32 + b * 48;
        g.appendChild(createSvgEl('circle', {
          cx: 0, cy: 0, r: haloR,
          fill: rd.overload ? 'url(#bulbOverloadGrad)' : 'url(#bulbGlowGrad)',
          opacity: (0.28 + b * 0.72).toFixed(2)
        }));
      }

      // Glass bulb envelope
      const fillCol = b > 0.02
        ? (rd.overload ? `rgba(251,113,133,${0.25 + b * 0.55})` : `rgba(253,224,71,${0.12 + b * 0.62})`)
        : 'rgba(15,23,42,0.82)';
      const strokeCol = b > 0.02 ? (rd.overload ? '#fb7185' : '#fde047') : '#94a3b8';

      g.appendChild(createSvgEl('circle', {
        cx: 0, cy: 0, r: 22, fill: fillCol, stroke: strokeCol, 'stroke-width': 2.2
      }));

      // Tungsten filament coil
      const fil = createSvgEl('path', {
        d: 'M -22 0 H -12 L -8 -9 L -3 9 L 2 -9 L 7 9 L 12 0 H 22',
        fill: 'none',
        stroke: b > 0.02 ? (rd.overload ? '#fff1f2' : '#fef9c3') : '#cbd5e1',
        'stroke-width': b > 0.02 ? 2.6 : 1.9,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      });
      if (b > 0.15) fil.setAttribute('filter', rd.overload ? 'url(#glowRed)' : 'url(#glowAmber)');
      g.appendChild(fil);

    } else if (c.type === 'switch') {
      g.appendChild(createSvgEl('line', { x1: -60, y1: 0, x2: -22, y2: 0, stroke: leadColor, 'stroke-width': 2.6 }));
      g.appendChild(createSvgEl('line', { x1: 22, y1: 0, x2: 60, y2: 0, stroke: leadColor, 'stroke-width': 2.6 }));

      // Subtle housing plate
      g.appendChild(createSvgEl('rect', {
        x: -28, y: -22, width: 56, height: 34, rx: 7,
        fill: 'rgba(15,23,42,0.72)', stroke: 'rgba(148,163,184,0.18)', 'stroke-width': 1
      }));
      // Lever arm (pivots cleanly between open & closed)
      const leverEnd = c.closed ? { x: 21, y: 0 } : { x: 16, y: -19 };
      g.appendChild(createSvgEl('line', {
        x1: -21, y1: 0, x2: leverEnd.x, y2: leverEnd.y,
        stroke: c.closed ? '#34d399' : '#fbbf24',
        'stroke-width': 3.5, 'stroke-linecap': 'round'
      }));

      // Contact studs
      g.appendChild(createSvgEl('circle', {
        cx: -21, cy: 0, r: 4.8, fill: '#0f172a',
        stroke: c.closed ? '#34d399' : '#38bdf8', 'stroke-width': 2
      }));
      g.appendChild(createSvgEl('circle', {
        cx: 21, cy: 0, r: 4.8, fill: '#0f172a',
        stroke: c.closed ? '#34d399' : '#38bdf8', 'stroke-width': 2
      }));

    } else if (c.type === 'ammeter' || c.type === 'voltmeter') {
      const isAmp = c.type === 'ammeter';
      const accent = isAmp ? '#10b981' : '#38bdf8';
      g.appendChild(createSvgEl('line', { x1: -60, y1: 0, x2: -24, y2: 0, stroke: leadColor, 'stroke-width': 2.6 }));
      g.appendChild(createSvgEl('line', { x1: 24, y1: 0, x2: 60, y2: 0, stroke: leadColor, 'stroke-width': 2.6 }));
      g.appendChild(createSvgEl('circle', {
        cx: 0, cy: 0, r: 24, fill: '#0f172a', stroke: accent, 'stroke-width': 2.4
      }));
      g.appendChild(createSvgEl('circle', {
        cx: 0, cy: 0, r: 19, fill: 'none', stroke: accent, 'stroke-opacity': 0.25, 'stroke-width': 1.2
      }));

      const letter = createSvgEl('text', {
        x: 0, y: 6, fill: accent, 'font-size': 18, 'font-weight': 700,
        'text-anchor': 'middle', 'font-family': 'Inter, sans-serif'
      });
      letter.textContent = isAmp ? 'A' : 'V';
      // Counter-rotate letter inside dial so it stays upright
      if (normalizeRot(c.rot) !== 0) {
        letter.setAttribute('transform', `rotate(${-normalizeRot(c.rot)})`);
      }
      g.appendChild(letter);
    }
  }

  function renderWirePreview() {
    dom.layerPreview.innerHTML = '';
    if (!state.wireStartPin) return;
    const { compId, pinIndex } = parsePinKey(state.wireStartPin);
    const comp = getCompById(compId);
    if (!comp) return;
    const p0 = getPinWorld(comp, pinIndex);
    const p1 = { x: state.pointerWorld.x, y: state.pointerWorld.y, nx: 0, ny: 0 };
    const pts = buildWirePoints(p0, p1);
    const d = pointsToRoundedPath(pts, 8);
    dom.layerPreview.appendChild(createSvgEl('path', { d, class: 'wire-preview' }));
  }

  /* ------------------------------------------------------------------------
   * Animated Current Flow Dots (smoothly follows actual current direction)
   * ------------------------------------------------------------------------ */
  function renderFlowDots() {
    dom.layerFlow.innerHTML = '';
    if (!state.running || !state.lastResult) return;

    const sign = state.flowMode === 'conventional' ? 1 : -1;
    const dotColor = state.flowMode === 'conventional' ? '#fbbf24' : '#38bdf8';

    for (const w of state.wires) {
      const curr = state.lastResult.wireCurrents[w.id] || 0;
      const absI = Math.abs(curr);
      if (absI < 1e-4) continue; // Skip negligible < 0.1 mA currents

      const pathEl = document.getElementById(`wire-path-${w.id}`);
      if (!pathEl) continue;
      let totalLen = 0;
      try {
        totalLen = pathEl.getTotalLength();
      } catch {
        continue;
      }
      if (totalLen < 24) continue;

      const spacing = 44;
      const count = Math.max(1, Math.floor(totalLen / spacing));
      const speedFactor = Math.min(2.6, Math.max(0.35, Math.log10(absI * 1000 + 1) * 0.85));
      const dir = curr * sign >= 0 ? 1 : -1;
      const isShort = state.lastResult.shortedWireIds.has(w.id);

      for (let i = 0; i < count; i++) {
        const raw = (i * spacing + state.flowOffset * speedFactor * dir) % totalLen;
        const dist = raw < 0 ? raw + totalLen : raw;
        const pt = pathEl.getPointAtLength(dist);
        dom.layerFlow.appendChild(createSvgEl('circle', {
          cx: pt.x.toFixed(1),
          cy: pt.y.toFixed(1),
          r: isShort ? 3.8 : 2.9,
          fill: isShort ? '#fb7185' : dotColor,
          class: 'flow-dot',
          opacity: isShort ? '0.95' : '0.88'
        }));
      }
    }
    }

  function startAnimationLoop() {
    if (state.animFrame) cancelAnimationFrame(state.animFrame);
    state.lastFrameTs = performance.now();

    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - state.lastFrameTs) / 1000));
      state.lastFrameTs = now;

      if (state.running) {
        state.elapsed += dt;
        state.flowOffset = (state.flowOffset + dt * 52) % 10000;
        dom.simTimer.textContent = `t = ${state.elapsed.toFixed(1)} s`;
        renderFlowDots();
      }

      state.animFrame = requestAnimationFrame(tick);
    };

    state.animFrame = requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------------------
   * UI Updates (Status, Metrics, Laws, Inspector, Table)
   * ------------------------------------------------------------------------ */
  function solveAndRender(skipInspectorRebuild = false) {
    state.lastResult = solveCircuit(state.components, state.wires);
    renderCircuit();
    updateResultsPanel();
    if (skipInspectorRebuild) {
      updateInspectorReadingsOnly();
    } else {
      updateInspector();
    }
    updateToolbarButtons();
    dom.circuitCounts.textContent = `${state.components.length} part${state.components.length === 1 ? '' : 's'} · ${state.wires.length} wire${state.wires.length === 1 ? '' : 's'}`;
  }

  /** Update live readouts inside the Inspector without destroying focused slider/input elements. */
  function updateInspectorReadingsOnly() {
    if (state.selected?.kind !== 'component') return;
    const c = getCompById(state.selected.id);
    if (!c) return;
    const rd = state.lastResult?.compReadings[c.id] || { v: 0, i: 0, p: 0, brightness: 0, overload: false };

    const vEl = document.getElementById('inspReadV');
    const iEl = document.getElementById('inspReadI');
    const pEl = document.getElementById('inspReadP');
    if (vEl) vEl.textContent = state.running ? formatVoltage(Math.abs(rd.v)) : '—';
    if (iEl) iEl.textContent = state.running ? formatCurrent(Math.abs(rd.i)) : '—';
    if (pEl) pEl.textContent = state.running ? formatPower(Math.abs(rd.p)) : '—';

    if (c.type === 'resistor') {
      const bandWrap = document.getElementById('inspBandSwatches');
      if (bandWrap) {
        bandWrap.innerHTML = getResistorBands(c.resistance)
          .map(b => `<span class="band-swatch" style="background:${b.hex}" title="${b.name}"></span>`)
          .join('');
      }
      dom.inspectorBody.querySelectorAll('.chip-btn').forEach(btn => {
        btn.classList.toggle('active', Number(c.resistance) === Number(btn.dataset.val));
      });
    } else if (c.type === 'bulb') {
      const pctEl = document.getElementById('inspBulbPct');
      if (pctEl) {
        const pct = Math.round((state.running ? rd.brightness : 0) * 100);
        pctEl.textContent = `${pct}%${rd.overload && state.running ? ' (OVERLOAD)' : ''}`;
        pctEl.style.color = pct > 0 ? (rd.overload && state.running ? '#fb7185' : '#fde047') : '#64748b';
      }
      dom.inspectorBody.querySelectorAll('.chip-btn').forEach(btn => {
        btn.classList.toggle('active', Number(c.resistance) === Number(btn.dataset.val));
      });
    } else if (c.type === 'battery') {
      dom.inspectorBody.querySelectorAll('.chip-btn').forEach(btn => {
        btn.classList.toggle('active', Number(c.voltage) === Number(btn.dataset.val));
      });
    }
  }

  function updateToolbarButtons() {
    const hasSel = Boolean(state.selected);
    const isComp = state.selected?.kind === 'component';
    dom.btnRotate.disabled = !isComp;
    dom.btnDuplicate.disabled = !isComp;
    dom.btnDelete.disabled = !hasSel;
    dom.btnUndo.disabled = state.history.length === 0;
    dom.btnStart.disabled = state.running;
    dom.btnStop.disabled = !state.running;

    const wireActive = state.mode === 'wire';
    dom.modeSelect.classList.toggle('active', !wireActive);
    dom.modeWire.classList.toggle('active', wireActive);
    dom.btnWireTool.classList.toggle('active', wireActive);
    dom.stage.classList.toggle('mode-wire', wireActive);
    dom.modeHint.textContent = wireActive
      ? (state.wireStartPin
          ? `Wiring from ${state.wireStartPin} — click another terminal pin (Esc to cancel).`
          : 'Wire mode: click any two terminal pins to connect them.')
      : 'Select mode: drag parts, click switches to toggle, or drag any pin to wire.';
  }

  function updateResultsPanel() {
    const res = state.lastResult;
    if (!res) return;

    // Header badge
    dom.headerStatusBadge.className = 'status-pill';
    if (!state.running) {
      dom.headerStatusBadge.classList.add('status-stopped');
      dom.headerStatusText.textContent = 'Stopped';
    } else if (res.isShortCircuit) {
      dom.headerStatusBadge.classList.add('status-fault');
      dom.headerStatusText.textContent = 'Short Circuit';
    } else if (res.isComplete) {
      dom.headerStatusBadge.classList.add('status-running');
      dom.headerStatusText.textContent = 'Complete · Running';
    } else {
      dom.headerStatusBadge.classList.add('status-incomplete');
      dom.headerStatusText.textContent = 'Incomplete';
    }

    // Status Card
    dom.circuitStatusCard.className = 'card status-card';
    if (!state.running) {
      dom.circuitStatusTitle.textContent = 'Simulation Stopped';
      dom.circuitStatusDesc.textContent = 'Press Start to run real-time Ohm\'s Law & Kirchhoff simulation.';
    } else if (res.isShortCircuit) {
      dom.circuitStatusCard.classList.add('fault');
      dom.circuitStatusTitle.textContent = res.statusTitle;
      dom.circuitStatusDesc.textContent = res.statusDesc;
    } else if (res.isComplete) {
      dom.circuitStatusCard.classList.add('complete');
      dom.circuitStatusTitle.textContent = res.statusTitle;
      dom.circuitStatusDesc.textContent = res.statusDesc;
    } else {
      dom.circuitStatusCard.classList.add('incomplete');
      dom.circuitStatusTitle.textContent = res.statusTitle;
      dom.circuitStatusDesc.textContent = res.statusDesc;
    }

    // Metrics Grid
    if (state.running) {
      dom.metricVoltage.textContent = formatVoltage(res.sourceVoltage);
      dom.metricCurrent.textContent = formatCurrent(res.totalCurrent);
      dom.metricResistance.textContent = res.isComplete || res.isShortCircuit
        ? formatResistance(res.equivalentResistance)
        : '∞ Ω';
      dom.metricPower.textContent = formatPower(res.totalPower);
    } else {
      dom.metricVoltage.textContent = formatVoltage(res.sourceVoltage);
      dom.metricCurrent.textContent = '0.00 mA';
      dom.metricResistance.textContent = '— Ω';
      dom.metricPower.textContent = '0.00 W';
    }
    // Ohm's & Kirchhoff's Law Verification Box
    if (!state.running) {
      dom.lawCheckBadge.className = 'mini-badge muted';
      dom.lawCheckBadge.textContent = 'Paused';
      dom.equationsBox.innerHTML = `
        <div class="eq-line">I = V / R_eq</div>
        <div class="eq-line muted">Press Start to verify live KVL &amp; KCL balance.</div>
      `;
    } else if (res.isComplete) {
      dom.lawCheckBadge.className = 'mini-badge ok';
      dom.lawCheckBadge.textContent = 'Verified';
      const eqLines = [
        `<div class="eq-line highlight">Ohm: I = ${formatVoltage(res.sourceVoltage)} / ${formatResistance(res.equivalentResistance)} = ${formatCurrent(res.totalCurrent)}</div>`,
        `<div class="eq-line">Power: P = V × I = ${formatPower(res.totalPower)}</div>`,
        `<div class="eq-line ok">KVL: ΣV_src (${formatVoltage(res.kvlSourceSum)}) ≈ ΣV_drop (${formatVoltage(res.kvlDropSum)})</div>`,
        `<div class="eq-line ok">KCL: max node error = ${(res.kclMaxError * 1e6).toFixed(2)} µA</div>`
      ];
      dom.equationsBox.innerHTML = eqLines.join('');
    } else if (res.isShortCircuit) {
      dom.lawCheckBadge.className = 'mini-badge danger';
      dom.lawCheckBadge.textContent = 'Fault';
      dom.equationsBox.innerHTML = `
        <div class="eq-line highlight">I_fault ≈ ${formatVoltage(res.sourceVoltage)} / ${formatResistance(res.equivalentResistance)} = ${formatCurrent(res.totalCurrent)}</div>
        <div class="eq-line">Add a load resistor or bulb to limit current safely.</div>
      `;
    } else {
      dom.lawCheckBadge.className = 'mini-badge warn';
      dom.lawCheckBadge.textContent = 'Open';
      dom.equationsBox.innerHTML = `
        <div class="eq-line">I = ${formatVoltage(res.sourceVoltage)} / ∞ Ω = 0.00 mA</div>
        <div class="eq-line muted">Complete a closed loop to establish current flow.</div>
      `;
    }

    // Warnings / Diagnostics List
    if (res.warnings.length > 0 && state.running) {
      dom.warningsCard.hidden = false;
      dom.warningCountBadge.textContent = String(res.warnings.length);
      dom.warningsList.innerHTML = res.warnings
        .map(w => `<li class="${w.level}">${escapeHtml(w.text)}</li>`)
        .join('');
    } else {
      dom.warningsCard.hidden = true;
      dom.warningsList.innerHTML = '';
    }

    // Component Readings Table
    dom.readingsCount.textContent = String(state.components.length);
    if (state.components.length === 0) {
      dom.readingsTableBody.innerHTML = '<tr><td colspan="5" class="muted-cell">No components placed.</td></tr>';
    } else {
      dom.readingsTableBody.innerHTML = state.components.map(c => {
        const rd = res.compReadings[c.id];
        const sel = state.selected?.kind === 'component' && state.selected.id === c.id;
        const flt = state.running && res.faultedCompIds.has(c.id);
        const vStr = state.running ? formatVoltage(Math.abs(rd.v)).replace(' ', '') : (c.type === 'battery' ? formatVoltage(c.voltage).replace(' ', '') : '—');
        const iStr = state.running ? formatCurrent(Math.abs(rd.i)).replace(' ', '') : '—';
        const rStr = c.type === 'battery' ? '—' : formatResistance(getEffectiveResistance(c)).replace(' ', '');
        const pStr = state.running && (c.type === 'resistor' || c.type === 'bulb' || c.type === 'battery')
          ? formatPower(Math.abs(rd.p)).replace(' ', '')
          : '—';
        return `
          <tr data-comp-id="${c.id}" class="${sel ? 'selected' : ''}${flt ? ' faulted' : ''}">
            <td><strong>${c.id}</strong></td>
            <td>${vStr}</td>
            <td>${iStr}</td>
            <td>${rStr}</td>
            <td>${pStr}</td>
          </tr>
        `;
      }).join('');

      dom.readingsTableBody.querySelectorAll('tr[data-comp-id]').forEach(row => {
        row.addEventListener('click', () => {
          selectItem('component', row.dataset.compId);
        });
      });
    }
  }
    function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function updateInspector() {
    if (!state.selected) {
      dom.inspectorTitle.textContent = 'Inspector';
      dom.inspectorBadge.className = 'mini-badge muted';
      dom.inspectorBadge.textContent = 'None';
      dom.inspectorBody.innerHTML = '<p class="muted-text">Click any component or wire on the workspace to edit its value, inspect readings, or rotate/delete it.</p>';
      return;
    }

    if (state.selected.kind === 'wire') {
      const w = getWireById(state.selected.id);
      if (!w) { state.selected = null; updateInspector(); return; }
      const curr = state.running ? (state.lastResult?.wireCurrents[w.id] || 0) : 0;
      const dirText = Math.abs(curr) < 1e-5
        ? 'No current'
        : (curr >= 0 ? `${w.from} → ${w.to}` : `${w.to} → ${w.from}`);
      dom.inspectorTitle.textContent = `Wire ${w.id}`;
      dom.inspectorBadge.className = 'mini-badge';
      dom.inspectorBadge.textContent = 'Conductor';
      dom.inspectorBody.innerHTML = `
        <div class="inspector-readings" style="grid-template-columns:1fr 1fr;">
          <div class="mini-reading"><span>Current</span><strong>${formatCurrent(Math.abs(curr))}</strong></div>
          <div class="mini-reading"><span>Flow Path</span><strong>${dirText}</strong></div>
        </div>
        <div class="control-row">
          <div class="control-label-row"><span>Endpoints</span><span class="mono">${w.from} ↔ ${w.to}</span></div>
        </div>
        <div class="inspector-actions">
          <button type="button" class="btn btn-danger-soft btn-sm" id="inspDeleteBtn" style="flex:1;">Delete Wire</button>
        </div>
      `;
      document.getElementById('inspDeleteBtn').addEventListener('click', deleteSelected);
      return;
    }

    const c = getCompById(state.selected.id);
    if (!c) { state.selected = null; updateInspector(); return; }
    const rd = state.lastResult?.compReadings[c.id] || { v: 0, i: 0, r: 0, p: 0, brightness: 0 };
    const meta = COMPONENT_META[c.type];

    dom.inspectorTitle.textContent = `${meta.label} ${c.id}`;
    dom.inspectorBadge.className = 'mini-badge';
    dom.inspectorBadge.textContent = `${normalizeRot(c.rot)}°`;

    let html = `
      <div class="inspector-readings">
        <div class="mini-reading"><span>Voltage</span><strong id="inspReadV">${state.running ? formatVoltage(Math.abs(rd.v)) : '—'}</strong></div>
        <div class="mini-reading"><span>Current</span><strong id="inspReadI">${state.running ? formatCurrent(Math.abs(rd.i)) : '—'}</strong></div>
        <div class="mini-reading"><span>Power</span><strong id="inspReadP">${state.running ? formatPower(Math.abs(rd.p)) : '—'}</strong></div>
      </div>
    `;

    if (c.type === 'battery') {
      const presets = [1.5, 3, 5, 9, 12, 24];
      html += `
        <div class="control-row">
          <div class="control-label-row">
            <label for="inspVoltageInput">Battery Voltage</label>
            <div class="number-input-wrap">
              <input id="inspVoltageInput" class="num-input" type="number" min="0.5" max="48" step="0.5" value="${c.voltage}">
              <span class="mono">V</span>
            </div>
          </div>
          <input id="inspVoltageRange" class="range-slider" type="range" min="0.5" max="48" step="0.5" value="${c.voltage}">
          <div class="chip-row">
            ${presets.map(v => `<button type="button" class="chip-btn${Number(c.voltage) === v ? ' active' : ''}" data-val="${v}">${v}V</button>`).join('')}
          </div>
        </div>
      `;
    } else if (c.type === 'resistor') {
      const presets = [10, 47, 100, 220, 470, 1000, 4700];
      const bands = getResistorBands(c.resistance);
      html += `
        <div class="control-row">
          <div class="control-label-row">
            <label for="inspResInput">Resistance</label>
            <div class="number-input-wrap">
              <input id="inspResInput" class="num-input" type="number" min="1" max="100000" step="1" value="${c.resistance}">
              <span class="mono">Ω</span>
            </div>
          </div>
          <input id="inspResRange" class="range-slider" type="range" min="1" max="5000" step="1" value="${Math.min(5000, c.resistance)}">
          <div class="chip-row">
            ${presets.map(r => `<button type="button" class="chip-btn${Number(c.resistance) === r ? ' active' : ''}" data-val="${r}">${r >= 1000 ? `${r / 1000}kΩ` : `${r}Ω`}</button>`).join('')}
          </div>
        </div>
        <div class="band-preview">
          <span>Color Bands</span>
          <div class="band-swatches" id="inspBandSwatches">
            ${bands.map(b => `<span class="band-swatch" style="background:${b.hex}" title="${b.name}"></span>`).join('')}
          </div>
        </div>
      `;
    } else if (c.type === 'bulb') {
      const presets = [15, 30, 50, 100, 200];
      const pct = Math.round((state.running ? rd.brightness : 0) * 100);
      html += `
        <div class="control-row">
          <div class="control-label-row">
            <label for="inspResInput">Filament Resistance</label>
            <div class="number-input-wrap">
              <input id="inspResInput" class="num-input" type="number" min="5" max="1000" step="1" value="${c.resistance}">
              <span class="mono">Ω</span>
            </div>
          </div>
          <input id="inspResRange" class="range-slider" type="range" min="5" max="500" step="1" value="${Math.min(500, c.resistance)}">
          <div class="chip-row">
            ${presets.map(r => `<button type="button" class="chip-btn${Number(c.resistance) === r ? ' active' : ''}" data-val="${r}">${r}Ω</button>`).join('')}
          </div>
        </div>
        <div class="band-preview">
          <span>Illumination</span>
          <strong id="inspBulbPct" class="mono" style="color:${pct > 0 ? '#fde047' : '#64748b'}">${pct}%${rd.overload && state.running ? ' (OVERLOAD)' : ''}</strong>
        </div>
      `;
      } else if (c.type === 'switch') {
      html += `
        <button id="inspSwitchToggle" type="button" class="switch-toggle-btn ${c.closed ? 'closed' : 'open'}">
          ${c.closed ? '● CLOSED — Click to Open' : '○ OPEN — Click to Close'}
        </button>
      `;
    } else if (c.type === 'ammeter') {
      html += `<p class="muted-text">Ideal series current meter (0.1 mΩ shunt). Live reading: <strong class="mono" style="color:#6ee7b7">${state.running ? formatCurrent(rd.i) : 'Stopped'}</strong></p>`;
    } else if (c.type === 'voltmeter') {
      html += `<p class="muted-text">Parallel voltage probe (10 MΩ impedance). Live ΔV: <strong class="mono" style="color:#7dd3fc">${state.running ? formatVoltage(rd.v) : 'Stopped'}</strong></p>`;
    }

    html += `
      <div class="inspector-actions">
        <button type="button" class="btn btn-secondary btn-sm" id="inspRotateBtn" style="flex:1;">Rotate 90°</button>
        <button type="button" class="btn btn-secondary btn-sm" id="inspCopyBtn" style="flex:1;">Copy</button>
        <button type="button" class="btn btn-danger-soft btn-sm" id="inspDeleteBtn">Delete</button>
      </div>
    `;

    dom.inspectorBody.innerHTML = html;

    // Bind Inspector Listeners
    document.getElementById('inspRotateBtn')?.addEventListener('click', rotateSelected);
    document.getElementById('inspCopyBtn')?.addEventListener('click', duplicateSelected);
    document.getElementById('inspDeleteBtn')?.addEventListener('click', deleteSelected);

    if (c.type === 'battery') {
      const num = document.getElementById('inspVoltageInput');
      const rng = document.getElementById('inspVoltageRange');
      const applyV = (val, source) => {
        const parsed = Number(val);
        if (!Number.isFinite(parsed) || parsed <= 0) return;
        const clamped = Math.max(0.5, Math.min(48, parsed));
        c.voltage = clamped;
        if (source !== 'num') num.value = clamped;
        if (source !== 'rng') rng.value = clamped;
        solveAndRender(true);
      };
      num.addEventListener('input', () => applyV(num.value, 'num'));
      num.addEventListener('change', () => { num.value = c.voltage; });
      rng.addEventListener('input', () => applyV(rng.value, 'rng'));
      dom.inspectorBody.querySelectorAll('.chip-btn').forEach(btn => {
        btn.addEventListener('click', () => { pushHistory(); applyV(btn.dataset.val, 'chip'); });
      });
    } else if (c.type === 'resistor' || c.type === 'bulb') {
      const num = document.getElementById('inspResInput');
      const rng = document.getElementById('inspResRange');
      const minR = c.type === 'bulb' ? 5 : 1;
      const maxR = c.type === 'bulb' ? 1000 : 100000;
      const applyR = (val, source) => {
        const parsed = Number(val);
        if (!Number.isFinite(parsed) || parsed <= 0) return;
        const clamped = Math.max(minR, Math.min(maxR, parsed));
        c.resistance = clamped;
        if (source !== 'num') num.value = clamped;
        if (source !== 'rng') rng.value = Math.min(Number(rng.max), clamped);
        solveAndRender(true);
      };
      num.addEventListener('input', () => applyR(num.value, 'num'));
      num.addEventListener('change', () => { num.value = c.resistance; });
      rng.addEventListener('input', () => applyR(rng.value, 'rng'));
      dom.inspectorBody.querySelectorAll('.chip-btn').forEach(btn => {
        btn.addEventListener('click', () => { pushHistory(); applyR(btn.dataset.val, 'chip'); });
      });
    } else if (c.type === 'switch') {
      document.getElementById('inspSwitchToggle')?.addEventListener('click', () => {
        toggleSwitch(c);
      });
    }
  }

  /* ------------------------------------------------------------------------
   * Editing Actions (Add, Move, Rotate, Wire, Toggle, Delete, Fit)
   * ------------------------------------------------------------------------ */
  function selectItem(kind, id) {
    state.selected = { kind, id };
    renderCircuit();
    updateInspector();
    updateToolbarButtons();
    updateResultsPanel();
  }

  function clearSelection() {
    state.selected = null;
    state.wireStartPin = null;
    renderCircuit();
    updateInspector();
    updateToolbarButtons();
    updateResultsPanel();
  }

  function setMode(mode) {
    state.mode = mode;
    if (mode !== 'wire') state.wireStartPin = null;
    renderWirePreview();
    updateToolbarButtons();
  }

  function addComponent(type, x, y) {
    const meta = COMPONENT_META[type];
    if (!meta) return null;
    pushHistory();
    const id = nextId(meta.prefix);
    const comp = {
      id,
      type,
      x: snap(x),
      y: snap(y),
      rot: 0,
      ...JSON.parse(JSON.stringify(meta.defaultProps))
    };
    state.components.push(comp);
    state.selected = { kind: 'component', id };
    setMode('select');
    solveAndRender();
    showToast(`Added ${meta.label} (${id})`, 'success');
    return comp;
  }
    function toggleSwitch(comp) {
    if (!comp || comp.type !== 'switch') return;
    pushHistory();
    comp.closed = !comp.closed;
    solveAndRender();
    showToast(`${comp.id} ${comp.closed ? 'closed' : 'opened'}`);
  }

  function rotateSelected() {
    if (state.selected?.kind !== 'component') return;
    const comp = getCompById(state.selected.id);
    if (!comp) return;
    pushHistory();
    comp.rot = normalizeRot(comp.rot + 90);
    solveAndRender();
  }

  function duplicateSelected() {
    if (state.selected?.kind !== 'component') return;
    const orig = getCompById(state.selected.id);
    if (!orig) return;
    const meta = COMPONENT_META[orig.type];
    pushHistory();
    const copy = {
      ...JSON.parse(JSON.stringify(orig)),
      id: nextId(meta.prefix),
      x: snap(orig.x + 40),
      y: snap(orig.y + 40)
    };
    state.components.push(copy);
    state.selected = { kind: 'component', id: copy.id };
    solveAndRender();
    showToast(`Duplicated as ${copy.id}`);
  }

  function deleteSelected() {
    if (!state.selected) return;
    pushHistory();
    if (state.selected.kind === 'component') {
      const id = state.selected.id;
      state.components = state.components.filter(c => c.id !== id);
      state.wires = state.wires.filter(w =>
        parsePinKey(w.from).compId !== id && parsePinKey(w.to).compId !== id
      );
      showToast(`Deleted component ${id}`);
    } else if (state.selected.kind === 'wire') {
      const id = state.selected.id;
      state.wires = state.wires.filter(w => w.id !== id);
      showToast(`Deleted wire ${id}`);
    }
    state.selected = null;
    solveAndRender();
  }

  function addWire(fromPin, toPin) {
    if (!fromPin || !toPin) return;
    if (fromPin === toPin) {
      showToast('Cannot connect a terminal to itself.', 'warn');
      return;
    }
    const duplicate = state.wires.some(w =>
      (w.from === fromPin && w.to === toPin) || (w.from === toPin && w.to === fromPin)
    );
    if (duplicate) {
      showToast('A wire already connects those two terminals.', 'warn');
      return;
    }
    pushHistory();
    const id = nextId('W');
    state.wires.push({ id, from: fromPin, to: toPin });
    state.wireStartPin = null;
    state.selected = { kind: 'wire', id };
    solveAndRender();
  }

  function loadPreset(name, announce = true) {
    const data = getPresetData(name);
    state.presetName = name;
    state.components = JSON.parse(JSON.stringify(data.components));
    state.wires = JSON.parse(JSON.stringify(data.wires));
    state.selected = null;
    state.wireStartPin = null;
    state.history = [];
    state.elapsed = 0;
    syncIdCounters();
    solveAndRender();
    fitToView();
    if (announce) {
      showToast(`Loaded "${dom.presetSelect.options[dom.presetSelect.selectedIndex]?.text.replace('Example: ', '') || name}"`, 'success');
    }
  }

  function resetCircuit() {
    state.elapsed = 0;
    state.flowOffset = 0;
    dom.simTimer.textContent = 't = 0.0 s';
    state.running = false;
    state.wireStartPin = null;

    if (state.presetName && state.presetName !== 'custom') {
      loadPreset(state.presetName, false);
      showToast('Circuit reset to default preset values.');
    } else if (state.components.length === 0) {
      loadPreset('starter', false);
      showToast('Restored starter circuit.');
    } else {
      solveAndRender();
      showToast('Simulation reset. Press Start to run again.');
    }
  }

  function clearWorkspace() {
    if (state.components.length === 0 && state.wires.length === 0) return;
    pushHistory();
    state.components = [];
    state.wires = [];
    state.selected = null;
    state.wireStartPin = null;
    state.presetName = 'custom';
    state.elapsed = 0;
    dom.simTimer.textContent = 't = 0.0 s';
    solveAndRender();
    showToast('Workspace cleared.');
  }

  function applyViewBox() {
    dom.svg.setAttribute('viewBox', `${state.view.x} ${state.view.y} ${state.view.w} ${state.view.h}`);
    dom.zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function zoomBy(factor) {
    const newZoom = Math.max(0.45, Math.min(2.6, state.zoom * factor));
    const cx = state.view.x + state.view.w / 2;
    const cy = state.view.y + state.view.h / 2;
    const baseW = 960;
    const baseH = 600;
    state.zoom = newZoom;
    state.view.w = baseW / newZoom;
    state.view.h = baseH / newZoom;
    state.view.x = cx - state.view.w / 2;
    state.view.y = cy - state.view.h / 2;
    applyViewBox();
  }

  function fitToView() {
    const baseW = 960;
    const baseH = 600;
    if (state.components.length === 0) {
      state.zoom = 1;
      state.view = { x: 0, y: 0, w: baseW, h: baseH };
      applyViewBox();
      return;
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const c of state.components) {
      const rot = normalizeRot(c.rot);
      const isVert = rot === 90 || rot === 270;
      minX = Math.min(minX, c.x - (isVert ? 60 : 95));
      maxX = Math.max(maxX, c.x + (isVert ? 130 : 95));
      minY = Math.min(minY, c.y - 80);
      maxY = Math.max(maxY, c.y + 80);
    }
    const contentW = Math.max(360, maxX - minX);
    const contentH = Math.max(280, maxY - minY);
    const pad = 32;
    const targetW = contentW + pad * 2;
    const targetH = contentH + pad * 2;

    const rect = dom.svg.getBoundingClientRect();
    const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : baseW / baseH;
    const scaleW = baseW / targetW;
    const scaleH = baseH / targetH;
    const fitScale = aspect < 1 ? (baseW / targetW) : Math.min(scaleW, scaleH);
    state.zoom = Math.max(0.45, Math.min(1.3, fitScale));
    state.view.w = baseW / state.zoom;
    state.view.h = baseH / state.zoom;
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    state.view.x = cx - state.view.w / 2;
    state.view.y = cy - state.view.h / 2;
    applyViewBox();
  }
    /* ------------------------------------------------------------------------
   * Pointer, Drag-and-Drop, and Keyboard Event Handlers
   * ------------------------------------------------------------------------ */
  function handleComponentPointerDown(e, comp) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();

    if (state.mode === 'wire') {
      // Allow clicking component in wire mode to select it
      selectItem('component', comp.id);
      return;
    }

    const world = clientToWorld(e.clientX, e.clientY);
    state.selected = { kind: 'component', id: comp.id };
    state.draggingComp = {
      id: comp.id,
      startMouseX: world.x,
      startMouseY: world.y,
      origX: comp.x,
      origY: comp.y,
      moved: false,
      historySaved: false
    };
    dom.svg.setPointerCapture?.(e.pointerId);
    renderCircuit();
    updateInspector();
    updateToolbarButtons();
    updateResultsPanel();
  }

  function handlePinPointerDown(e, pinKey) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    const world = clientToWorld(e.clientX, e.clientY);
    state.pointerWorld = world;

    if (!state.wireStartPin) {
      state.wireStartPin = pinKey;
      renderCircuit();
      updateToolbarButtons();
    } else if (state.wireStartPin === pinKey) {
      state.wireStartPin = null;
      renderCircuit();
      updateToolbarButtons();
    } else {
      addWire(state.wireStartPin, pinKey);
    }
  }

  function handlePinPointerUp(e, pinKey) {
    if (!state.wireStartPin || state.wireStartPin === pinKey) return;
    e.stopPropagation();
    addWire(state.wireStartPin, pinKey);
  }

  function handleSvgPointerDown(e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target === dom.svg || e.target.id === 'gridBg') {
      if (state.wireStartPin) {
        state.wireStartPin = null;
        renderCircuit();
        updateToolbarButtons();
        return;
      }
      clearSelection();
      // Start canvas pan
      state.panning = {
        startX: e.clientX,
        startY: e.clientY,
        origVX: state.view.x,
        origVY: state.view.y
      };
      dom.svg.setPointerCapture?.(e.pointerId);
    }
  }

  function handleSvgPointerMove(e) {
    const world = clientToWorld(e.clientX, e.clientY);
    state.pointerWorld = world;

    if (state.wireStartPin) {
      renderWirePreview();
      return;
    }

    if (state.draggingComp) {
      const d = state.draggingComp;
      const dx = world.x - d.startMouseX;
      const dy = world.y - d.startMouseY;
      if (!d.moved && Math.hypot(dx, dy) > 5) {
        d.moved = true;
        if (!d.historySaved) {
          pushHistory();
          d.historySaved = true;
        }
      }
      if (d.moved) {
        const comp = getCompById(d.id);
        if (comp) {
          comp.x = snap(d.origX + dx);
          comp.y = snap(d.origY + dy);
          renderCircuit();
        }
      }
      return;
    }

    if (state.panning) {
      const rect = dom.svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dxWorld = ((e.clientX - state.panning.startX) / rect.width) * state.view.w;
      const dyWorld = ((e.clientY - state.panning.startY) / rect.height) * state.view.h;
      state.view.x = state.panning.origVX - dxWorld;
      state.view.y = state.panning.origVY - dyWorld;
      applyViewBox();
    }
  }

  function handleSvgPointerUp() {
    if (state.draggingComp) {
      const d = state.draggingComp;
      const comp = getCompById(d.id);
      state.draggingComp = null;

      // Short click on a switch toggles Open / Closed immediately!
      if (!d.moved && comp && comp.type === 'switch') {
        toggleSwitch(comp);
      } else if (d.moved) {
        state.presetName = 'custom';
        solveAndRender();
      }
    }
    state.panning = null;
  }

  function handleWheel(e) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    zoomBy(factor);
  }

  function bindEvents() {
    // SVG Workspace pointer events
    dom.svg.addEventListener('pointerdown', handleSvgPointerDown);
    dom.svg.addEventListener('pointermove', handleSvgPointerMove);
    window.addEventListener('pointerup', handleSvgPointerUp);
    dom.svg.addEventListener('wheel', handleWheel, { passive: false });

    // Primary simulation control buttons
    dom.btnStart.addEventListener('click', () => {
      state.running = true;
      solveAndRender();
      showToast('Simulation started', 'success');
    });

    dom.btnStop.addEventListener('click', () => {
      state.running = false;
      solveAndRender();
      showToast('Simulation stopped');
    });

    dom.btnReset.addEventListener('click', resetCircuit);
    dom.btnClear.addEventListener('click', clearWorkspace);
    dom.btnLoadStarter.addEventListener('click', () => {
      dom.presetSelect.value = 'starter';
      loadPreset('starter');
    });

    dom.presetSelect.addEventListener('change', (e) => {
      state.running = true;
      loadPreset(e.target.value);
    });

    // Mode & editing toolbar
    dom.modeSelect.addEventListener('click', () => setMode('select'));
    dom.modeWire.addEventListener('click', () => setMode('wire'));
    dom.btnWireTool.addEventListener('click', () => {
      setMode(state.mode === 'wire' ? 'select' : 'wire');
      if (window.innerWidth <= 920) switchMobilePanel('workspace');
    });

    dom.btnRotate.addEventListener('click', rotateSelected);
    dom.btnDuplicate.addEventListener('click', duplicateSelected);
    dom.btnDelete.addEventListener('click', deleteSelected);
    dom.btnUndo.addEventListener('click', undoLast);

    dom.btnFlowDir.addEventListener('click', () => {
      state.flowMode = state.flowMode === 'conventional' ? 'electron' : 'conventional';
      dom.flowDirLabel.textContent = state.flowMode === 'conventional' ? '+→− Conv.' : '−→+ e⁻';
      renderFlowDots();
      showToast(state.flowMode === 'conventional'
        ? 'Showing Conventional Current (+ to −)'
        : 'Showing Electron Flow (− to +)');
    });

    dom.btnSnapGrid.addEventListener('click', () => {
      state.snapToGrid = !state.snapToGrid;
      dom.btnSnapGrid.classList.toggle('active', state.snapToGrid);
    });
    dom.btnZoomIn.addEventListener('click', () => zoomBy(1.18));
    dom.btnZoomOut.addEventListener('click', () => zoomBy(0.84));
    dom.btnFitView.addEventListener('click', fitToView);

    // Component Library: Click to add & Drag-and-Drop
    dom.libraryItems.forEach(item => {
      const type = item.dataset.type;

      item.addEventListener('click', () => {
        // Place near viewport center with gentle offset to avoid stacking
        const cx = state.view.x + state.view.w / 2;
        const cy = state.view.y + state.view.h / 2;
        const offset = ((state.components.length % 5) - 2) * 20;
        addComponent(type, cx + offset, cy + offset);
        if (window.innerWidth <= 920) switchMobilePanel('workspace');
      });

      item.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', type);
        e.dataTransfer.effectAllowed = 'copy';
      });
    });

    dom.stage.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      dom.stage.classList.add('drag-over');
    });

    dom.stage.addEventListener('dragleave', () => {
      dom.stage.classList.remove('drag-over');
    });

    dom.stage.addEventListener('drop', (e) => {
      e.preventDefault();
      dom.stage.classList.remove('drag-over');
      const type = e.dataTransfer.getData('text/plain');
      if (!COMPONENT_META[type]) return;
      const world = clientToWorld(e.clientX, e.clientY);
      addComponent(type, world.x, world.y);
      state.presetName = 'custom';
    });

    // Mobile panel tab switching
    dom.mobileTabs.forEach(tab => {
      tab.addEventListener('click', () => switchMobilePanel(tab.dataset.panel));
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        if (state.wireStartPin) {
          state.wireStartPin = null;
          renderCircuit();
          updateToolbarButtons();
        } else {
          clearSelection();
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selected) {
        e.preventDefault();
        deleteSelected();
      } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) {
        rotateSelected();
      } else if (e.key.toLowerCase() === 'w' && !e.ctrlKey && !e.metaKey) {
        setMode(state.mode === 'wire' ? 'select' : 'wire');
      } else if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey) {
        setMode('select');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoLast();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelected();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        state.running = true;
        solveAndRender();
      }
    });
  }

  function switchMobilePanel(panelName) {
    dom.mainLayout.dataset.activePanel = panelName;
    dom.mobileTabs.forEach(t => {
      t.classList.toggle('active', t.dataset.panel === panelName);
    });
    if (panelName === 'workspace') {
      fitToView();
    }
  }

  /* ------------------------------------------------------------------------
   * Initialize Application
   * ------------------------------------------------------------------------ */
  function init() {
    bindEvents();
    loadPreset('starter', false);
    startAnimationLoop();
  }

  init();
})();
