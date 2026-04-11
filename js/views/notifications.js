/**
 * notifications.js — In-app notification system
 * Generates notifications from: step status changes, PTW approvals,
 * gate clearances, DGA alarms, signature requests.
 */

const Notifications = (() => {
  const TYPES = {
    STEP_BLOCKED:   { icon: '🚧', color: 'var(--color-warning)',  label: 'Step Blocked'    },
    STEP_PASSED:    { icon: '✅', color: 'var(--color-success)',  label: 'Step Passed'     },
    STEP_FAILED:    { icon: '❌', color: 'var(--color-danger)',   label: 'Step Failed'     },
    PTW_ISSUED:     { icon: '🦺', color: 'var(--cyan-600)',       label: 'PTW Issued'      },
    GATE_CLEARED:   { icon: '🔓', color: 'var(--color-success)',  label: 'Gate Cleared'    },
    DGA_ALARM:      { icon: '⚠️', color: 'var(--color-danger)',   label: 'DGA Alarm'       },
    SIGNATURE_REQ:  { icon: '✍', color: 'var(--blue-600)',        label: 'Signature Needed'},
    WO_COMPLETED:   { icon: '🏁', color: 'var(--color-success)',  label: 'WO Completed'    },
    INFO:           { icon: 'ℹ️', color: 'var(--blue-600)',        label: 'Info'            },
  };

  function all()    { return (DB.all('notifications') || []).sort((a,b) => b.createdAt.localeCompare(a.createdAt)); }
  function unread() { return all().filter(n => !n.readAt); }

  function add(type, message, entityId, entityType, link) {
    return DB.insert('notifications', {
      type, message,
      entityId:   entityId   || null,
      entityType: entityType || null,
      link:       link       || null,
      readAt:     null,
    });
  }

  function markRead(id) { DB.update('notifications', id, { readAt: new Date().toISOString() }); }
  function markAllRead() { all().filter(n => !n.readAt).forEach(n => markRead(n.id)); }
  function deleteNotif(id) { DB.delete('notifications', id); }
  function clearAll() { all().forEach(n => DB.delete('notifications', n.id)); }

  /* ── Auto-generate notifications from current data state ─────────── */
  function seedFromState() {
    if (all().length > 0) return; // already seeded

    const steps = CommissioningSteps.all();
    steps.filter(s => s.status === 'FAILED').forEach(s => {
      const wo = WorkOrders.find(s.workOrderId);
      add('STEP_FAILED', `Step "${s.title}" failed in ${wo?.workOrderCode ?? ''}`, s.id, 'CommissioningStep', `/workorders/${s.workOrderId}/steps/${s.id}`);
    });
    steps.filter(s => s.status === 'BLOCKED_BY_ENV').forEach(s => {
      const wo = WorkOrders.find(s.workOrderId);
      add('STEP_BLOCKED', `Step "${s.title}" blocked by environment gate`, s.id, 'CommissioningStep', `/workorders/${s.workOrderId}/steps/${s.id}`);
    });

    const ptws = PermitsToWork.all();
    ptws.filter(p => p.status === 'ISSUED').forEach(p => {
      add('PTW_ISSUED', `PTW "${p.ptwNumber}" has been issued`, p.id, 'PermitToWork', `/ptw/${p.workOrderId}`);
    });

    const sigs = DB.all('signatures');
    sigs.filter(s => s.status === 'PENDING').forEach(s => {
      const wo = WorkOrders.find(s.workOrderId);
      add('SIGNATURE_REQ', `Signature required for ${wo?.workOrderCode ?? 'work order'}`, s.id, 'Signature', `/signatures/${s.workOrderId}`);
    });

    const dgas = DGAReadings.all();
    dgas.forEach(r => {
      if (r.tdcg > 1000) {
        const t = Transformers.find(r.transformerId);
        add('DGA_ALARM', `High TDCG (${r.tdcg} ppm) detected on ${t?.tagNumber ?? 'transformer'}`, r.id, 'DGAReading', `/dga/${r.transformerId}`);
      }
    });
  }

  /* ── Bell icon badge ──────────────────────────────────────────────── */
  function updateBadge() {
    const count = unread().length;
    const badge = document.getElementById('notif-badge');
    if (!badge) return;
    badge.textContent = count;
    badge.style.display = count > 0 ? 'flex' : 'none';
  }

  /* ── View: notification center page ──────────────────────────────── */
  function renderPage() {
    setBreadcrumb([{ label: 'Notifications' }]);
    markAllRead();
    updateBadge();
    drawPage();
  }

  function drawPage() {
    const notifs = all();

    const rows = notifs.length === 0
      ? `<div class="empty-state" style="padding:3rem"><p>No notifications</p></div>`
      : notifs.map(n => {
          const meta = TYPES[n.type] || TYPES.INFO;
          return `<div class="notif-item ${n.readAt ? '' : 'notif-unread'}" onclick="${n.link ? `Router.navigate('${n.link}')` : ''}">
            <div class="notif-icon" style="color:${meta.color}">${meta.icon}</div>
            <div class="notif-body">
              <div class="notif-label">${meta.label}</div>
              <div class="notif-message">${n.message}</div>
              <div class="notif-time">${fmtDateTime(n.createdAt)}</div>
            </div>
            <button class="notif-close" onclick="event.stopPropagation(); Notifications.deleteNotif('${n.id}'); ViewNotifications.refresh()">&times;</button>
          </div>`;
        }).join('');

    renderMain(`
      <div class="page-header">
        <div><h2 class="page-title">Notifications</h2></div>
        <div style="display:flex; gap:.5rem">
          <button class="btn btn-outline" onclick="Notifications.clearAll(); ViewNotifications.refresh()">Clear All</button>
          <button class="btn btn-primary" onclick="Notifications.add('INFO','Test notification','','',''); ViewNotifications.refresh()">+ Test</button>
        </div>
      </div>
      <div class="notif-list">${rows}</div>
    `);
  }

  return { all, unread, add, markRead, markAllRead, deleteNotif, clearAll, seedFromState, updateBadge, renderPage, drawPage };
})();

const ViewNotifications = {
  render() { Notifications.seedFromState(); Notifications.renderPage(); },
  refresh() { Notifications.drawPage(); },
};
