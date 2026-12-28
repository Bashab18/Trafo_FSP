/**
 * envgates.js — Environmental Gate configuration and monitoring
 * Gates block commissioning steps until sensor thresholds are satisfied.
 */

const ViewEnvGates = (() => {

  const GATE_TYPES = [
    { type: 'DEW_POINT',    label: 'Dew Point',        unit: '°C',  direction: 'lte', defaultThreshold: -5   },
    { type: 'MOISTURE_PPM', label: 'Moisture (PPM)',   unit: 'ppm', direction: 'lte', defaultThreshold: 15   },
    { type: 'HUMIDITY',     label: 'Relative Humidity',unit: '%',   direction: 'lte', defaultThreshold: 60   },
    { type: 'TEMPERATURE',  label: 'Oil Temperature',  unit: '°C',  direction: 'lte', defaultThreshold: 90   },
    { type: 'OIL_BDV',      label: 'Oil BDV',          unit: 'kV',  direction: 'gte', defaultThreshold: 40   },
    { type: 'MOISTURE_CORE',label: 'Core Moisture',    unit: '%',   direction: 'lte', defaultThreshold: 1.5  },
  ];

  function gateLabel(type) { return GATE_TYPES.find(g => g.type === type)?.label ?? type; }
  function gateUnit(type)  { return GATE_TYPES.find(g => g.type === type)?.unit ?? ''; }
  function gateDir(type, gate) { return gate?.direction || GATE_TYPES.find(g => g.type === type)?.direction || 'lte'; }
  /* The schema stores a min/max pair; a gate is one-sided, so pick the bound
     that matches its direction. Older records carry a single thresholdValue. */
  function gateThreshold(gate) {
    if (gate.thresholdValue != null) return gate.thresholdValue;   // legacy records
    return gateDir(gate.gateType, gate) === 'lte' ? gate.thresholdMax : gate.thresholdMin;
  }

  function isClearing(gate, value) {
    return gateDir(gate.gateType, gate) === 'lte' ? value <= gateThreshold(gate) : value >= gateThreshold(gate);
  }

  /* ── Domain helpers ───────────────────────────────────────────────── */
  function allGates()                { return DB.all('envGates'); }
  function gatesForStep(stepId)      { return DB.filter('envGates', g => g.stepId === stepId); }
  const SENSOR_EQUIV = { TEMPERATURE: 'OIL_TEMP', MOISTURE_PPM: 'OIL_MOISTURE' };
  function latestReading(tid, type)  {
    return DB.filter('sensorReadings', r => r.transformerId === tid && (r.sensorType === type || r.sensorType === SENSOR_EQUIV[type]))
      .sort((a,b) => String(b.recordedAt || '').localeCompare(String(a.recordedAt || '')))[0] || null;
  }

  /* ── Render main list ─────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Environmental Gates' }]);

    const gates = allGates();
    const steps = CommissioningSteps.all();

    // Group by step
    const byStep = {};
    gates.forEach(g => {
      if (!byStep[g.stepId]) byStep[g.stepId] = [];
      byStep[g.stepId].push(g);
    });

    const blockedSteps = steps.filter(s => s.status === 'BLOCKED_BY_ENV');
    const clearedToday = gates.filter(g => g.isCleared).length;
    const canOverride  = Auth.canDo('gateOverride');

    const gateRows = gates.length === 0
      ? `<tr><td colspan="6" class="text-center text-muted" style="padding:2rem">No environment gates configured. Open a commissioning step to add gates.</td></tr>`
      : gates.map(g => {
          const step = CommissioningSteps.find(g.stepId);
          const wo   = step ? WorkOrders.find(step.workOrderId) : null;
          const t    = wo ? Transformers.find(wo.transformerId) : null;
          const reading = t ? latestReading(t.id, g.gateType) : null;
          const val  = reading ? Number(reading.value) : (g.currentValue != null ? Number(g.currentValue) : null);
          const ok   = val !== null ? isClearing(g, val) : false;
          const dir  = gateDir(g.gateType, g) === 'lte' ? '≤' : '≥';

          return `<tr>
            <td>
              <div class="font-medium">${gateLabel(g.gateType)}</div>
              <div class="text-muted" style="font-size:.75rem">${step?.stepCode ?? '—'}: ${step?.title ?? '—'}</div>
            </td>
            <td>${wo?.workOrderCode ?? '—'}</td>
            <td class="font-mono">${dir} ${gateThreshold(g)} ${gateUnit(g.gateType)}</td>
            <td class="font-mono ${ok?'text-success':'text-danger'}">
              ${val !== null ? `${val.toFixed(1)} ${gateUnit(g.gateType)}` : '—'}
            </td>
            <td>${g.isCleared
              ? `<span class="badge badge-green">Cleared</span>`
              : `<span class="badge badge-orange">Blocking</span>`}
            </td>
            <td>
              ${!canOverride ? '<span class="text-muted" style="font-size:.75rem">Override: Admin / Plant Head</span>'
                : !g.isCleared ? `
                <button class="btn btn-sm btn-outline" data-csp-onclick="ViewEnvGates.simulateClear('${g.id}')">Override Clear</button>
                <button class="btn btn-sm btn-outline text-danger" data-csp-onclick="ViewEnvGates.deleteGate('${g.id}')" style="margin-left:.25rem">✕</button>
              ` : `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewEnvGates.deleteGate('${g.id}')">Remove</button>`}
            </td>
          </tr>`;
        }).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Environmental Gates</h2>
          <p class="page-sub">Sensor thresholds that block commissioning steps until conditions are met</p>
        </div>
      </div>

      <div class="stats-row" style="margin-bottom:1rem">
        <div class="stat-card"><div class="stat-value">${gates.length}</div><div class="stat-label">Total Gates</div></div>
        <div class="stat-card"><div class="stat-value text-danger">${blockedSteps.length}</div><div class="stat-label">Blocked Steps</div></div>
        <div class="stat-card"><div class="stat-value text-success">${clearedToday}</div><div class="stat-label">Cleared</div></div>
      </div>

      <div class="card" style="padding:0; overflow-x:auto">
        <div style="padding:.875rem 1.25rem; border-bottom:1px solid var(--gray-200); font-weight:600; font-size:.9375rem; display:flex; justify-content:space-between; align-items:center">
          All Gates
          <button class="btn btn-sm btn-primary" data-csp-onclick="ViewEnvGates.openAddModal()">+ Add Gate</button>
        </div>
        <table class="data-table">
          <thead><tr><th>Gate</th><th>Work Order</th><th>Threshold</th><th>Current Value</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${gateRows}</tbody>
        </table>
      </div>

      ${blockedSteps.length > 0 ? `
        <div class="card" style="border-color:var(--color-warning); margin-top:1rem">
          <div style="font-weight:600; margin-bottom:.75rem">⚠ Blocked Steps (${blockedSteps.length})</div>
          <div style="display:flex; flex-direction:column; gap:.5rem">
            ${blockedSteps.map(s => {
              const wo = WorkOrders.find(s.workOrderId);
              return `<div style="display:flex; justify-content:space-between; align-items:center; padding:.5rem; background:var(--gray-50); border-radius:6px">
                <div>
                  <span class="font-medium">${s.stepCode}: ${s.title}</span>
                  <span class="text-muted" style="font-size:.8125rem; margin-left:.5rem">${wo?.workOrderCode ?? ''}</span>
                </div>
                <button class="btn btn-sm btn-outline" data-csp-onclick="Router.navigate('/workorders/${s.workOrderId}/steps/${s.id}')">View Step →</button>
              </div>`;
            }).join('')}
          </div>
        </div>` : ''}
    `);
  }

  /* ── Add gate modal ───────────────────────────────────────────────── */
  function openAddModal() {
    const steps = CommissioningSteps.all().filter(s => !['PASSED','FAILED','WAIVED'].includes(s.status));
    if (!steps.length) {
      toast('Add a commissioning step to a work order before configuring a gate', 'warning');
      Router.navigate('/workorders');
      return;
    }
    const stepOptions = steps.map(s => {
      const wo = WorkOrders.find(s.workOrderId);
      return `<option value="${s.id}">${wo?.workOrderCode ?? ''} — ${s.stepCode}: ${s.title}</option>`;
    }).join('');
    const typeOptions = GATE_TYPES.map(g => `<option value="${g.type}">${g.label} (${g.unit})</option>`).join('');

    Modal.open('Add Environment Gate', `
      <div class="form-group">
        <label for="gate-step" class="form-label">Commissioning Step</label>
        <select id="gate-step" class="form-control">${stepOptions}</select>
      </div>
      <div class="form-group">
        <label for="gate-type" class="form-label">Gate Type</label>
        <select id="gate-type" class="form-control" data-csp-onchange="ViewEnvGates.updateDefaultThreshold()">${typeOptions}</select>
      </div>
      <div class="form-group">
        <label for="gate-threshold" class="form-label">Threshold Value</label>
        <div style="display:flex; gap:.5rem; align-items:center">
          <input type="number" id="gate-threshold" class="form-control" step="0.1" value="${GATE_TYPES[0].defaultThreshold}" style="flex:1" />
          <span id="gate-unit" class="text-muted" style="white-space:nowrap">${GATE_TYPES[0].unit}</span>
        </div>
      </div>
      <div class="form-group">
        <label for="gate-dir" class="form-label">Direction</label>
        <select id="gate-dir" class="form-control">
          <option value="lte">≤ (must be at or below threshold)</option>
          <option value="gte">≥ (must be at or above threshold)</option>
        </select>
      </div>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewEnvGates.createGate()">Add Gate</button>
      </div>
    `, 'sm');
  }

  function updateDefaultThreshold() {
    const type = document.getElementById('gate-type')?.value;
    const def  = GATE_TYPES.find(g => g.type === type);
    if (def) {
      const inp = document.getElementById('gate-threshold');
      const unit = document.getElementById('gate-unit');
      const dir  = document.getElementById('gate-dir');
      if (inp)  inp.value = def.defaultThreshold;
      if (unit) unit.textContent = def.unit;
      if (dir)  dir.value = def.direction;
    }
  }

  function createGate() {
    const stepId   = document.getElementById('gate-step')?.value;
    const gateType = document.getElementById('gate-type')?.value;
    const threshold = parseFloat(document.getElementById('gate-threshold')?.value);
    const unit      = document.getElementById('gate-unit')?.textContent;

    if (!stepId || !gateType || isNaN(threshold)) { toast('Fill all fields', 'error'); return; }

    const step = CommissioningSteps.find(stepId);
    if (!step) return;

    const direction = document.getElementById('gate-dir')?.value === 'gte' ? 'gte' : 'lte';
    DB.insert('envGates', { stepId, gateType, thresholdValue: threshold, direction, unit, isCleared: false });

    // Block the step
    if (!['BLOCKED_BY_ENV','PASSED','FAILED','WAIVED'].includes(step.status)) {
      DB.update('commissioningSteps', stepId, { status: 'BLOCKED_BY_ENV', statusBeforeBlock: step.status });
      DB.audit(Auth.currentUser().id, 'CommissioningStep', stepId, 'UPDATE', { status: step.status }, { status: 'BLOCKED_BY_ENV' });
    }

    toast('Gate added — step is now blocked', 'warning');
    Modal.close();
    render();
  }

  /* ── Simulate clearing a gate ─────────────────────────────────────── */
  function simulateClear(gateId) {
    if (!Auth.canDo('gateOverride')) { toast('Only Admin/Plant Head can override environmental gates', 'error'); return; }
    const gate  = DB.find('envGates', gateId);
    if (!gate) return;
    Modal.open('Override Environmental Gate', `
      <p class="text-muted" style="margin-bottom:.75rem">${gateLabel(gate.gateType)} — this clears the gate without a compliant sensor reading. The override is recorded in the audit trail.</p>
      <div class="form-group">
        <label for="gate-override-reason" class="form-label">Override reason *</label>
        <textarea id="gate-override-reason" class="form-control" rows="3"></textarea>
      </div>
      <div style="display:flex; gap:.5rem; justify-content:flex-end; margin-top:1rem">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewEnvGates.confirmClear('${gateId}')">Override &amp; Clear</button>
      </div>
    `, 'sm');
  }

  function confirmClear(gateId) {
    if (!Auth.canDo('gateOverride')) { toast('Only Admin/Plant Head can override environmental gates', 'error'); return; }
    const overrideReason = (document.getElementById('gate-override-reason')?.value || '').trim();
    if (!overrideReason) { toast('Enter a reason for the override', 'error'); return; }
    const gate  = DB.find('envGates', gateId);
    if (!gate) return;
    const step  = CommissioningSteps.find(gate.stepId);
    if (!step) return;
    const u = Auth.currentUser();

    const patch = { isCleared: true, clearedBy: u.id, clearedAt: new Date().toISOString(), overrideReason };
    DB.update('envGates', gateId, patch);
    DB.audit(u.id, 'EnvGate', gateId, 'UPDATE', { isCleared: !!gate.isCleared }, patch);
    Modal.close();

    // Check if ALL gates for this step are cleared
    const remaining = gatesForStep(step.id).filter(g => g.id !== gateId && !g.isCleared);
    if (remaining.length === 0 && step.status === 'BLOCKED_BY_ENV') {
      const restored = step.statusBeforeBlock || 'PENDING';
      DB.update('commissioningSteps', step.id, { status: restored, statusBeforeBlock: null });
      DB.audit(Auth.currentUser().id, 'CommissioningStep', step.id, 'UPDATE', { status: 'BLOCKED_BY_ENV' }, { status: restored });
      toast('All gates cleared — step unblocked ✓', 'success');
    } else {
      toast('Gate cleared (override)', 'success');
    }

    render();
  }

  function deleteGate(gateId) {
    if (!Auth.canDo('gateOverride')) { toast('Only Admin/Plant Head can override environmental gates', 'error'); return; }
    Modal.confirmDanger('Remove this gate?',
      'The environmental gate and its threshold configuration are deleted.',
      () => {
        const gate = DB.find('envGates', gateId);
        if (!gate) return;
        const step = CommissioningSteps.find(gate.stepId);
        DB.delete('envGates', gateId);
        DB.audit(Auth.currentUser().id, 'EnvGate', gateId, 'DELETE', gate, null);
        if (step && step.status === 'BLOCKED_BY_ENV' && gatesForStep(step.id).filter(g => !g.isCleared).length === 0) {
          const restored = step.statusBeforeBlock || 'PENDING';
          DB.update('commissioningSteps', step.id, { status: restored, statusBeforeBlock: null });
          DB.audit(Auth.currentUser().id, 'CommissioningStep', step.id, 'UPDATE', { status: 'BLOCKED_BY_ENV' }, { status: restored });
        }
        toast('Gate removed', 'info');
        render();
      });
  }

  return { render, openAddModal, updateDefaultThreshold, createGate, simulateClear, confirmClear, deleteGate };
})();
