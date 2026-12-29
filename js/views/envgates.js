/**
 * envgates.js — Environmental Gate configuration and monitoring
 * Gates block commissioning steps until sensor thresholds are satisfied.
 */

const ViewEnvGates = globalThis.ViewEnvGates = (() => {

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
      ? `<tr><td colspan="6" class="text-center text-muted csp-style-42aa6d9c6f">No environment gates configured. Open a commissioning step to add gates.</td></tr>`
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
              <div class="text-muted csp-style-0da13144de">${step?.stepCode ?? '—'}: ${step?.title ?? '—'}</div>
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
              ${!canOverride ? '<span class="text-muted csp-style-0da13144de">Override: Admin / Plant Head</span>'
                : !g.isCleared ? `
                <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewEnvGates.simulateClear('${g.id}')`}">Override Clear</button>
                ${Auth.canDelete(g) ? `<button class="btn btn-sm btn-outline text-danger csp-style-33b583b65a" data-csp-onclick="${sealDelegatedAction`ViewEnvGates.deleteGate('${g.id}')`}">✕</button>` : ''}
              ` : Auth.canDelete(g) ? `<button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`ViewEnvGates.deleteGate('${g.id}')`}">Remove</button>` : ''}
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

      <div class="stats-row csp-style-363cdaa22c">
        <div class="stat-card"><div class="stat-value">${gates.length}</div><div class="stat-label">Total Gates</div></div>
        <div class="stat-card"><div class="stat-value text-danger">${blockedSteps.length}</div><div class="stat-label">Blocked Steps</div></div>
        <div class="stat-card"><div class="stat-value text-success">${clearedToday}</div><div class="stat-label">Cleared</div></div>
      </div>

      <div class="card csp-style-811b697b85">
        <div class="csp-style-ad88134e3b">
          All Gates
          <button class="btn btn-sm btn-primary" data-csp-onclick="${sealDelegatedAction`ViewEnvGates.openAddModal()`}">+ Add Gate</button>
        </div>
        <table class="data-table">
          <thead><tr><th>Gate</th><th>Work Order</th><th>Threshold</th><th>Current Value</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>${gateRows}</tbody>
        </table>
      </div>

      ${blockedSteps.length > 0 ? `
        <div class="card csp-style-847a3c6302">
          <div class="csp-style-9c5b09354f">⚠ Blocked Steps (${blockedSteps.length})</div>
          <div class="csp-style-50a98a0d63">
            ${blockedSteps.map(s => {
              const wo = WorkOrders.find(s.workOrderId);
              return `<div class="csp-style-c91600c852">
                <div>
                  <span class="font-medium">${s.stepCode}: ${esc(s.title)}</span>
                  <span class="text-muted csp-style-3dff8bc730">${wo?.workOrderCode ?? ''}</span>
                </div>
                <button class="btn btn-sm btn-outline" data-csp-onclick="${sealDelegatedAction`Router.navigate('/workorders/${s.workOrderId}/steps/${s.id}')`}">View Step →</button>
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
      return `<option value="${s.id}">${wo?.workOrderCode ?? ''} — ${s.stepCode}: ${esc(s.title)}</option>`;
    }).join('');
    const typeOptions = GATE_TYPES.map(g => `<option value="${g.type}">${g.label} (${esc(g.unit)})</option>`).join('');

    Modal.open('Add Environment Gate', `
      <div class="form-group">
        <label for="gate-step" class="form-label">Commissioning Step</label>
        <select id="gate-step" class="form-control">${stepOptions}</select>
      </div>
      <div class="form-group">
        <label for="gate-type" class="form-label">Gate Type</label>
        <select id="gate-type" class="form-control" data-csp-onchange="${sealDelegatedAction`ViewEnvGates.updateDefaultThreshold()`}">${typeOptions}</select>
      </div>
      <div class="form-group">
        <label for="gate-threshold" class="form-label">Threshold Value</label>
        <div class="csp-style-1f3501b464">
          <input type="number" id="gate-threshold" class="form-control csp-style-97445a8d93" step="0.1" value="${GATE_TYPES[0].defaultThreshold}" />
          <span id="gate-unit" class="text-muted csp-style-86abdab991">${GATE_TYPES[0].unit}</span>
        </div>
      </div>
      <div class="form-group">
        <label for="gate-dir" class="form-label">Direction</label>
        <select id="gate-dir" class="form-control">
          <option value="lte">≤ (must be at or below threshold)</option>
          <option value="gte">≥ (must be at or above threshold)</option>
        </select>
      </div>
      <div class="csp-style-93cad0d4e3">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewEnvGates.createGate()`}">Add Gate</button>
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
      <p class="text-muted csp-style-248fd4434b">${gateLabel(gate.gateType)} — this clears the gate without a compliant sensor reading. The override is recorded in the audit trail.</p>
      <div class="form-group">
        <label for="gate-override-reason" class="form-label">Override reason *</label>
        <textarea id="gate-override-reason" class="form-control" rows="3"></textarea>
      </div>
      <div class="csp-style-93cad0d4e3">
        <button class="btn btn-outline" data-csp-onclick="${sealDelegatedAction`Modal.close()`}">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="${sealDelegatedAction`ViewEnvGates.confirmClear('${gateId}')`}">Override &amp; Clear</button>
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
        if (!gate || Auth.refuseDelete(gate)) return;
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
