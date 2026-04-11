/**
 * views/ptw.js — Permit to Work management
 */

const ViewPTW = (() => {

  const PTW_STATUSES = ['DRAFT','ISSUED','ACTIVE','SUSPENDED','CLOSED'];
  const HAZARD_TYPES = ['ELECTRICAL','HV','LV','MECHANICAL','CHEMICAL','HEIGHT','CONFINED_SPACE','HOT_WORK'];

  /* ── All PTWs ──────────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Permits to Work' }]);
    const canIssue = Auth.canDo('issuePTW');

    const allPTWs = PermitsToWork.all().sort((a,b) => b.createdAt.localeCompare(a.createdAt));

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Permits to Work</div>
          <div class="page-sub">Safety authorization for high-risk field activities</div>
        </div>
        <div class="page-actions">
          ${canIssue ? `<button class="btn btn-primary" onclick="ViewPTW.openCreate(null)">${iconPlus()} Issue PTW</button>` : ''}
        </div>
      </div>
      <div class="filter-bar">
        <select id="ptw-status" onchange="ViewPTW.applyFilter()">
          <option value="">All Statuses</option>
          ${PTW_STATUSES.map(s => `<option>${s}</option>`).join('')}
        </select>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>Permit No.</th><th>Work Order</th><th>Hazards</th><th>Issued To</th>
            <th>Valid From</th><th>Valid To</th><th>Status</th><th>Actions</th>
          </tr></thead>
          <tbody id="ptw-tbody"></tbody>
        </table>
      </div>
    `);
    applyFilter();
  }

  /* ── Per Work Order ────────────────────────────────────────────────── */
  function renderForWorkOrder(workOrderId) {
    const wo = WorkOrders.find(workOrderId);
    if (!wo) { toast('Work order not found', 'danger'); Router.navigate('/ptw'); return; }
    const ptws = PermitsToWork.byWorkOrder(workOrderId);
    const canIssue = Auth.canDo('issuePTW');

    setBreadcrumb([
      { label:'Work Orders', href:'/workorders' },
      { label: wo.workOrderCode, href:`/workorders/${workOrderId}` },
      { label:'PTW' },
    ]);

    renderMain(`
      <div class="page-header">
        <div>
          <div class="page-title">Permits — ${wo.workOrderCode}</div>
          <div class="page-sub">Safety permits for this work order</div>
        </div>
        <div class="page-actions">
          ${canIssue ? `<button class="btn btn-primary" onclick="ViewPTW.openCreate('${workOrderId}')">${iconPlus()} Issue PTW</button>` : ''}
          <button class="btn btn-secondary" onclick="Router.navigate('/workorders/${workOrderId}')">← Back to WO</button>
        </div>
      </div>
      ${ptws.length === 0
        ? `<div class="empty-state"><p>No permits issued for this work order</p>
           ${canIssue ? `<button class="btn btn-primary mt-3" onclick="ViewPTW.openCreate('${workOrderId}')">${iconPlus()} Issue First PTW</button>`:''}</div>`
        : `<div class="table-wrap"><table>
            <thead><tr>
              <th>Permit No.</th><th>Hazards</th><th>Issued To</th>
              <th>Valid From</th><th>Valid To</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>${renderPTWRows(ptws)}</tbody>
          </table></div>`}
    `);
  }

  function applyFilter() {
    const st = document.getElementById('ptw-status')?.value || '';
    let list = PermitsToWork.all().sort((a,b) => b.createdAt.localeCompare(a.createdAt));
    if (st) list = list.filter(p => p.status === st);
    const tbody = document.getElementById('ptw-tbody');
    if (tbody) tbody.innerHTML = renderPTWRows(list);
  }

  function renderPTWRows(list) {
    if (list.length === 0) return `<tr><td colspan="8"><div class="empty-state"><p>No permits found</p></div></td></tr>`;
    return list.map(p => {
      const wo    = WorkOrders.find(p.workOrderId);
      const issuedTo = Users.find(p.issuedToId);
      const hazards  = (p.hazardType || []).join(', ');
      const isExpired= new Date(p.validTo) < new Date();
      return `<tr>
        <td class="font-medium">${p.permitNumber}</td>
        <td class="text-sm">${wo ? wo.workOrderCode : '—'}</td>
        <td class="text-sm">${hazards||'—'}</td>
        <td class="text-sm">${issuedTo ? issuedTo.fullName : '—'}</td>
        <td class="text-sm">${fmtDateTime(p.validFrom)}</td>
        <td class="text-sm ${isExpired?'text-red-600':''}">${fmtDateTime(p.validTo)}</td>
        <td>${badge(p.status)}${isExpired&&p.status==='ACTIVE'?' <span class="badge badge-red">Expired</span>':''}</td>
        <td>
          <div class="table-action-cell">
            ${Auth.canDo('issuePTW') && p.status !== 'CLOSED' ? `
              ${p.status === 'DRAFT' ? `<button class="btn btn-success btn-sm" onclick="ViewPTW.updateStatus('${p.id}','ISSUED','${p.workOrderId}')">Issue</button>` : ''}
              ${p.status === 'ISSUED' ? `<button class="btn btn-success btn-sm" onclick="ViewPTW.updateStatus('${p.id}','ACTIVE','${p.workOrderId}')">Activate</button>` : ''}
              ${p.status === 'ACTIVE' ? `<button class="btn btn-secondary btn-sm" onclick="ViewPTW.updateStatus('${p.id}','SUSPENDED','${p.workOrderId}')">Suspend</button>` : ''}
              ${p.status !== 'CLOSED' ? `<button class="btn btn-danger btn-sm" onclick="ViewPTW.updateStatus('${p.id}','CLOSED','${p.workOrderId}')">Close</button>` : ''}
            ` : ''}
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  /* ── Create PTW ────────────────────────────────────────────────────── */
  function openCreate(presetWorkOrderId) {
    const workOrders = WorkOrders.all().filter(w => ['ASSIGNED','IN_PROGRESS'].includes(w.status));
    const engineers  = Users.all().filter(u => ['MANUFACTURER_ENGINEER','QA_INSPECTOR','THIRD_PARTY_INSPECTOR'].includes(u.role));
    const count = PermitsToWork.all().length + 1;
    const permitNum = `PTW-${new Date().getFullYear()}-${String(count).padStart(3,'0')}`;

    Modal.open('Issue Permit to Work', `
      <form id="ptw-form">
        <div class="form-row">
          <div class="form-group">
            <label>Permit Number</label>
            <input name="permitNumber" value="${permitNum}" readonly>
          </div>
          <div class="form-group">
            <label>Work Order *</label>
            <select name="workOrderId" required>
              <option value="">Select work order</option>
              ${workOrders.map(w => `<option value="${w.id}" ${presetWorkOrderId===w.id?'selected':''}>${w.workOrderCode} (${w.type.replace(/_/g,' ')})</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Hazard Types (select all applicable)</label>
          <div style="display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.35rem">
            ${HAZARD_TYPES.map(h => `
              <label style="display:flex;align-items:center;gap:.3rem;cursor:pointer;font-size:.82rem;font-weight:normal">
                <input type="checkbox" name="hazard_${h}" value="${h}"> ${h}
              </label>`).join('')}
          </div>
        </div>
        <div class="form-group">
          <label>Work Description *</label>
          <textarea name="workDescription" rows="3" placeholder="Detailed description of work to be performed, equipment involved…" required></textarea>
        </div>
        <div class="form-group">
          <label>Precautions</label>
          <textarea name="precautions" placeholder="List safety precautions, one per line…"></textarea>
        </div>
        <div class="form-group">
          <label>Isolation Points</label>
          <textarea name="isolationPointsText" rows="2" placeholder="List all isolation points, one per line (e.g. CB-11kV-Bus1, DS-132kV-Line2)…"></textarea>
        </div>
        <div class="form-row" style="margin-bottom:.5rem">
          <label style="display:flex;align-items:center;gap:.4rem;cursor:pointer;font-size:.85rem;font-weight:normal;padding:.4rem 0">
            <input type="checkbox" name="electricalIsolationConfirmed" style="width:auto"> Electrical Isolation Confirmed
          </label>
          <label style="display:flex;align-items:center;gap:.4rem;cursor:pointer;font-size:.85rem;font-weight:normal;padding:.4rem 0">
            <input type="checkbox" name="mechanicalIsolationConfirmed" style="width:auto"> Mechanical Isolation Confirmed
          </label>
        </div>
        <div class="form-group">
          <label>PPE Required (select all)</label>
          <div style="display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.35rem">
            ${['HARD_HAT','SAFETY_GLASSES','GLOVES','HV_GLOVES','FACE_SHIELD','SAFETY_BOOTS','ARC_FLASH_SUIT','HARNESS'].map(p => `
              <label style="display:flex;align-items:center;gap:.3rem;cursor:pointer;font-size:.82rem;font-weight:normal">
                <input type="checkbox" name="ppe_${p}" value="${p}"> ${p.replace(/_/g,' ')}
              </label>`).join('')}
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Risk Level</label>
            <select name="riskLevel">
              <option value="LOW">Low</option><option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option><option value="EXTREME">Extreme</option>
            </select>
          </div>
          <div class="form-group">
            <label style="display:flex;align-items:center;gap:.4rem">
              <input type="checkbox" name="safetyObserverRequired" style="width:auto"> Safety Observer Required
            </label>
            <input name="safetyObserverName" placeholder="Observer name (if required)" style="margin-top:.35rem">
          </div>
        </div>
        <div style="display:flex;gap:1.5rem;margin-bottom:.75rem">
          <label style="display:flex;align-items:center;gap:.4rem;cursor:pointer;font-size:.85rem;font-weight:normal">
            <input type="checkbox" name="rescuePlanBriefed" style="width:auto"> Rescue Plan Briefed
          </label>
        </div>
        <div class="form-group">
          <label>Issued To *</label>
          <select name="issuedToId" required>
            <option value="">Select engineer</option>
            ${engineers.map(e => `<option value="${e.id}">${e.fullName} (${roleLabel(e.role)})</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>Valid From *</label>
            <input name="validFrom" type="datetime-local" required value="${new Date().toISOString().slice(0,16)}">
          </div>
          <div class="form-group">
            <label>Valid To *</label>
            <input name="validTo" type="datetime-local" required value="${new Date(Date.now()+8*3600000).toISOString().slice(0,16)}">
          </div>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" onclick="Modal.close()">Cancel</button>
          <button type="submit" class="btn btn-primary">${iconShield()} Issue Permit</button>
        </div>
      </form>
    `, 'lg');
    document.getElementById('ptw-form').addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const hazards = HAZARD_TYPES.filter(h => fd.get(`hazard_${h}`));
      const precs   = (fd.get('precautions')||'').split('\n').filter(Boolean);
      PermitsToWork.create({
        workOrderId:   fd.get('workOrderId'),
        permitNumber:  fd.get('permitNumber'),
        hazardType:    hazards,
        precautions:   precs,
        isolationPoints: {},
        authorizedById: Auth.currentUser().id,
        issuedToId:    fd.get('issuedToId'),
        validFrom:     fd.get('validFrom') ? new Date(fd.get('validFrom')).toISOString() : now(),
        validTo:       fd.get('validTo')   ? new Date(fd.get('validTo')).toISOString()   : now(),
        status:        'DRAFT',
        workDescription:              fd.get('workDescription') || null,
        isolationPointsText:          fd.get('isolationPointsText') || null,
        electricalIsolationConfirmed: !!fd.get('electricalIsolationConfirmed'),
        mechanicalIsolationConfirmed: !!fd.get('mechanicalIsolationConfirmed'),
        ppeRequired:                  ['HARD_HAT','SAFETY_GLASSES','GLOVES','HV_GLOVES','FACE_SHIELD','SAFETY_BOOTS','ARC_FLASH_SUIT','HARNESS'].filter(p => fd.get(`ppe_${p}`)),
        riskLevel:                    fd.get('riskLevel') || 'LOW',
        safetyObserverRequired:       !!fd.get('safetyObserverRequired'),
        safetyObserverName:           fd.get('safetyObserverName') || null,
        rescuePlanBriefed:            !!fd.get('rescuePlanBriefed'),
      }, Auth.currentUser().id);
      Modal.close();
      toast('Permit to Work created', 'success');
      if (presetWorkOrderId) renderForWorkOrder(presetWorkOrderId);
      else render();
    });
  }

  function updateStatus(id, newStatus, workOrderId) {
    PermitsToWork.update(id, { status: newStatus }, Auth.currentUser().id);
    toast(`PTW → ${newStatus}`, 'success');
    if (workOrderId && location.hash.includes(workOrderId)) renderForWorkOrder(workOrderId);
    else render();
  }

  return { render, renderForWorkOrder, openCreate, updateStatus, applyFilter };
})();
