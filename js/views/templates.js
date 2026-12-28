/**
 * templates.js — IEC 60076 / IS 2026 standard commissioning step templates
 * Apply pre-defined step libraries to any Work Order in one click.
 */

const ViewTemplates = (() => {

  /* ── Standard step templates per work order type ─────────────────── */
  const TEMPLATES = {
    ERECTION: {
      label: 'Installation',
      description: 'Civil and mechanical installation of the transformer at site.',
      steps: [
        { stepCode: 'ER-01', title: 'Site Readiness Check',            description: 'Verify foundation, access roads, crane availability and safety perimeter.',           standardRef: 'IEC 60076-1 §5.2' },
        { stepCode: 'ER-02', title: 'Transformer Receipt & Inspection', description: 'Inspect for transit damage; check nitrogen pressure, oil level and bushings.',         standardRef: 'IS 2026 Part-1'   },
        { stepCode: 'ER-03', title: 'Lifting & Positioning',            description: 'Lift using designated lugs; position on plinth within ±5 mm tolerance.',              standardRef: 'IEC 60076-1 §6'   },
        { stepCode: 'ER-04', title: 'Conservator & Radiator Assembly',  description: 'Assemble conservator, radiators, buchholz relay and explosion vent.',                 standardRef: 'IS 2026 Part-1'   },
        { stepCode: 'ER-05', title: 'Bushing Installation',             description: 'Install HV/LV/Neutral bushings with specified torque; check porcelain for cracks.',    standardRef: 'IEC 60137'        },
        { stepCode: 'ER-06', title: 'Earthing & Grounding',             description: 'Connect transformer tank, neutral and surge arrestors to station earth mat.',          standardRef: 'IS 3043'          },
      ],
    },
    PRE_COMMISSIONING: {
      label: 'Pre-Commissioning',
      description: 'Electrical tests before energisation to verify insulation and winding integrity.',
      steps: [
        { stepCode: 'PC-01', title: 'Oil Filtration & BDV Test',        description: 'Filter oil until BDV ≥ 60 kV (275 kV class). Sample three times at 2.5 mm gap.',      standardRef: 'IEC 60156'        },
        { stepCode: 'PC-02', title: 'Insulation Resistance Test',        description: 'IR at 5 kV for 1 min (HV-LV, HV-E, LV-E). PI ≥ 1.5 for each winding pair.',          standardRef: 'IEEE 43'          },
        { stepCode: 'PC-03', title: 'Winding Resistance (DC)',           description: 'Measure DCR all phases at ambient temp; compare with factory test certificate.',       standardRef: 'IEC 60076-1'      },
        { stepCode: 'PC-04', title: 'Transformer Turns Ratio (TTR)',     description: 'Measure TTR on all tap positions; deviation ≤ 0.5% from nameplate.',                  standardRef: 'IEC 60076-1'      },
        { stepCode: 'PC-05', title: 'Vector Group Verification',         description: 'Confirm vector group using phase-to-phase voltage method (e.g. Dyn11).',              standardRef: 'IEC 60076-1'      },
        { stepCode: 'PC-06', title: 'Buchholz & OLTC Relay Check',      description: 'Trip and alarm contacts functional; OLTC step-by-step operation verified.',           standardRef: 'IEC 60214'        },
        { stepCode: 'PC-07', title: 'Buchholz Gas Test',                 description: 'Extract and analyse any gas in buchholz relay; no combustible gas present.',          standardRef: 'IEC 60599'        },
        { stepCode: 'PC-08', title: 'Thermometer & Protection Check',    description: 'Calibrate WTI and OTI; set alarm/trip values per thermal model.',                     standardRef: 'IEC 60076-2'      },
      ],
    },
    COMMISSIONING: {
      label: 'Commissioning',
      description: 'Energisation sequence and load testing.',
      steps: [
        { stepCode: 'CM-01', title: 'Protection Relay Settings',         description: 'Configure differential, overcurrent, earth fault and thermal protection relays.',      standardRef: 'IEEE C37.91'      },
        { stepCode: 'CM-02', title: 'Control & SCADA Wiring Check',      description: 'Verify control cabinet wiring, SCADA I/O, RTCC panel and all interlocks.',            standardRef: 'IEC 61850'        },
        { stepCode: 'CM-03', title: 'No-Load Energisation (5 shots)',    description: 'Energise on HV side with LV open-circuited; no tripping on inrush × 5.',              standardRef: 'IEC 60076-1'      },
        { stepCode: 'CM-04', title: 'No-Load Voltage & Loss Test',       description: 'Measure no-load voltage on LV terminals; record no-load current and losses.',         standardRef: 'IEC 60076-1 §10'  },
        { stepCode: 'CM-05', title: 'Load Ramp-Up (25/50/75/100%)',     description: 'Step load to 25%, 50%, 75%, 100% rated; record voltages, currents and temperatures.',  standardRef: 'IEC 60076-7'      },
        { stepCode: 'CM-06', title: 'Thermal Stability Run',             description: 'Run at 100% load for 2 hours; verify WTI, OTI and cooling system operation.',         standardRef: 'IEC 60076-2'      },
        { stepCode: 'CM-07', title: 'DGA Sampling (Energised)',          description: 'Take DGA oil sample after 24 h energisation; interpret per IEC 60599.',               standardRef: 'IEC 60599'        },
        { stepCode: 'CM-08', title: 'End-to-End Protection Trip Test',   description: 'Inject currents to verify all protection relay trips at substation level.',            standardRef: 'IEEE C37.91'      },
      ],
    },
    ENERGIZATION: {
      label: 'Energisation',
      description: 'Final switching onto the live grid.',
      steps: [
        { stepCode: 'EN-01', title: 'Pre-Energisation Checklist',        description: 'All pre-comm tests passed; PTW cleared; safety barriers in place.',                  standardRef: 'IEC 60076-1'      },
        { stepCode: 'EN-02', title: 'Switching Sequence Execution',      description: 'Close CB in agreed sequence; HV breaker → LV breaker; log times.',                  standardRef: 'Utility SOP'      },
        { stepCode: 'EN-03', title: 'Live Metering Verification',        description: 'Confirm kWh, kVAR, voltage, frequency and power factor readings on SCADA.',          standardRef: 'IEC 61557'        },
        { stepCode: 'EN-04', title: 'First 72-Hour Monitoring',          description: 'Monitor OTI/WTI, buchholz gas level and OLTC operation for 72 hours.',              standardRef: 'IEC 60076-7'      },
      ],
    },
    HANDOVER: {
      label: 'Handover',
      description: 'Documentation, training and formal handover to customer.',
      steps: [
        { stepCode: 'HO-01', title: 'Test Certificate Compilation',      description: 'Compile all factory and site test certificates into the commissioning dossier.',      standardRef: 'IEC 60076-1 §11'  },
        { stepCode: 'HO-02', title: 'As-Built Drawing Issue',            description: 'Issue final as-built drawings with all site modifications marked.',                  standardRef: 'Internal SOP'     },
        { stepCode: 'HO-03', title: 'O&M Manual & Spare Parts Handover', description: 'Hand over O&M manual, OLTC maintenance schedule and critical spare parts list.',     standardRef: 'IS 2026'          },
        { stepCode: 'HO-04', title: 'Customer Acceptance Sign-Off',      description: 'Customer representative signs the commissioning completion certificate.',            standardRef: 'Contract'         },
      ],
    },
  };

  function normCode(c) { return String(c || '').toUpperCase().replace(/-0+(\d)/, '-$1'); }

  function isLocked(wo) { return ['APPROVED', 'CLOSED'].includes(wo.status); }

  /* ── Main render ──────────────────────────────────────────────────── */
  function render() {
    setBreadcrumb([{ label: 'Step Templates' }]);

    const wos = WorkOrders.all().filter(w => !isLocked(w));

    const cards = Object.entries(TEMPLATES).map(([key, tpl]) => `
      <div class="card" style="padding:1.25rem;">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:1rem;margin-bottom:.75rem;">
          <div>
            <div style="font-weight:700;font-size:1rem;color:var(--color-primary);">${tpl.label}</div>
            <div style="color:var(--color-text-muted);font-size:.8125rem;margin-top:.25rem;">${tpl.description}</div>
          </div>
          <span class="badge badge-outline" style="white-space:nowrap;flex-shrink:0;">${tpl.steps.length} steps</span>
        </div>
        <details style="margin-bottom:.75rem;">
          <summary style="cursor:pointer;font-size:.8125rem;color:var(--color-text-muted);user-select:none;list-style:none;">
            ▾ &nbsp;View all ${tpl.steps.length} steps
          </summary>
          <div style="margin-top:.625rem;border:1px solid var(--color-border);border-radius:6px;overflow:hidden;">
            ${tpl.steps.map((s, i) => `
              <div style="display:flex;gap:.75rem;padding:.5rem .75rem;font-size:.8125rem;${i % 2 ? 'background:var(--color-bg-alt);' : ''}border-bottom:1px solid var(--color-border-light);">
                <span class="font-mono" style="color:var(--color-primary);font-size:.75rem;width:3.5rem;flex-shrink:0;padding-top:.1rem;">${s.stepCode}</span>
                <div>
                  <div style="font-weight:600;margin-bottom:.125rem;">${s.title}</div>
                  <div style="color:var(--color-text-muted);font-size:.75rem;line-height:1.4;">${s.description}</div>
                  <div style="color:var(--color-text-muted);font-size:.7rem;margin-top:.125rem;opacity:.7;">Ref: ${s.standardRef}</div>
                </div>
              </div>`).join('')}
          </div>
        </details>
        <div style="display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;padding-top:.625rem;border-top:1px solid var(--color-border-light);">
          <span style="font-size:.8125rem;color:var(--color-text-muted);flex-shrink:0;">Apply to work order →</span>
          ${wos.length === 0
            ? `<span style="font-size:.8125rem;color:var(--color-text-muted);font-style:italic;">No open work orders</span>`
            : wos.map(w => `<button class="btn btn-sm btn-outline" data-csp-onclick="ViewTemplates.confirmApply('${key}','${w.id}')">${w.workOrderCode}</button>`).join('')}
        </div>
      </div>`).join('');

    renderMain(`
      <div class="page-header">
        <div>
          <h2 class="page-title">Step Templates</h2>
          <p class="page-sub">IEC 60076 / IS 2026 standard checklists — one-click apply to any open work order</p>
        </div>
      </div>
      <div class="alert alert-info" style="margin-bottom:1.5rem;font-size:.875rem;">
        ℹ️ &nbsp;Applying a template inserts standard steps. Existing steps are <strong>preserved</strong>.
        Duplicate step codes are automatically skipped.
      </div>
      <div style="display:flex;flex-direction:column;gap:1rem;">${cards}</div>`);
  }

  /* ── Confirm-apply modal ──────────────────────────────────────────── */
  function confirmApply(templateKey, woId) {
    const tpl = TEMPLATES[templateKey];
    const wo  = WorkOrders.find(woId);
    if (!tpl || !wo) return;
    if (isLocked(wo)) { toast('Templates cannot be applied to an approved or closed work order', 'warning'); return; }

    const existing  = CommissioningSteps.byWorkOrder(woId);
    const usedCodes = new Set(existing.map(s => normCode(s.stepCode)));
    const newCount = tpl.steps.filter(s => !usedCodes.has(normCode(s.stepCode))).length;
    const skipCount = tpl.steps.length - newCount;

    Modal.open(`Apply "${tpl.label}" Template`, `
      <p style="margin-bottom:1rem;color:var(--color-text-muted);font-size:.875rem;">
        Adding <strong>${newCount} step(s)</strong> to <strong>${wo.workOrderCode}</strong>.
        ${skipCount > 0 ? `<span style="color:var(--color-warning);">(${skipCount} duplicate(s) skipped)</span>` : ''}
      </p>
      <div style="background:var(--color-bg-alt);border-radius:6px;padding:.75rem;font-size:.8125rem;max-height:220px;overflow-y:auto;margin-bottom:1rem;">
        ${tpl.steps.map(s => {
          const skip = usedCodes.has(normCode(s.stepCode));
          return `<div style="padding:.25rem 0;display:flex;gap:.5rem;align-items:center;">
            <span class="font-mono" style="width:3.5rem;flex-shrink:0;color:var(--color-primary);font-size:.75rem;">${s.stepCode}</span>
            <span style="${skip ? 'text-decoration:line-through;color:var(--color-text-muted);' : ''}">${s.title}</span>
            ${skip ? '<span style="font-size:.7rem;color:var(--color-text-muted);">(exists)</span>' : ''}
          </div>`;
        }).join('')}
      </div>
      <div style="display:flex;gap:.5rem;justify-content:flex-end;">
        <button class="btn btn-outline" data-csp-onclick="Modal.close()">Cancel</button>
        <button class="btn btn-primary" data-csp-onclick="ViewTemplates.doApply('${templateKey}','${woId}')">
          ✅ Apply ${newCount} Step(s)
        </button>
      </div>`, 'sm');
  }

  /* ── Execute apply ────────────────────────────────────────────────── */
  function doApply(templateKey, woId) {
    const tpl = TEMPLATES[templateKey];
    const wo  = WorkOrders.find(woId);
    if (!tpl || !wo) return;
    if (isLocked(wo)) { toast('Templates cannot be applied to an approved or closed work order', 'warning'); return; }

    const existing  = CommissioningSteps.byWorkOrder(woId);
    const usedCodes = new Set(existing.map(s => normCode(s.stepCode)));
    const maxSeq   = existing.reduce((m, s) => Math.max(m, s.sequence || 0), 0);

    let added = 0;
    tpl.steps.forEach((s, i) => {
      if (usedCodes.has(normCode(s.stepCode))) return;
      CommissioningSteps.create({
        workOrderId: woId, stepCode: s.stepCode, title: s.title,
        description: s.description, sequence: maxSeq + i + 1,
        isMandatory: true, status: 'PENDING', standardRef: s.standardRef,
        notes: '', startedAt: null, completedAt: null,
      });
      added++;
    });

    const u = Auth.currentUser();
    DB.audit(u.id, 'WorkOrder', woId, 'APPLY_TEMPLATE', null, { template: templateKey, added });

    if (typeof Notifications !== 'undefined') {
      Notifications.add('INFO',
        `"${tpl.label}" template applied to ${wo.workOrderCode} — ${added} step(s) added.`,
        woId, 'WorkOrder', `/workorders/${woId}`);
      Notifications.updateBadge();
    }

    Modal.close();
    toast(`${added} step(s) added from "${tpl.label}" template ✓`, 'success');
    render();
  }

  /* ── Quick-apply picker (open from WO detail page) ───────────────── */
  function openQuickApply(woId) {
    const wo = WorkOrders.find(woId);
    if (!wo) return;
    if (isLocked(wo)) { toast('Templates cannot be applied to an approved or closed work order', 'warning'); return; }
    const rows = Object.entries(TEMPLATES).map(([key, tpl]) => `
      <tr>
        <td style="font-weight:600">${tpl.label}</td>
        <td style="color:var(--color-text-muted);font-size:.8125rem;">${tpl.description}</td>
        <td style="text-align:center;"><span class="badge badge-outline">${tpl.steps.length}</span></td>
        <td><button class="btn btn-sm btn-primary" data-csp-onclick="ViewTemplates.confirmApply('${key}','${woId}')">Apply →</button></td>
      </tr>`).join('');
    Modal.open('Apply Step Template', `
      <p style="color:var(--color-text-muted);font-size:.875rem;margin-bottom:1rem;">
        Choose a standard template to add steps to <strong>${wo.workOrderCode}</strong>:
      </p>
      <table class="data-table">
        <thead><tr><th>Template</th><th>Description</th><th>Steps</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`, 'lg');
  }

  return { render, confirmApply, doApply, openQuickApply };
})();
