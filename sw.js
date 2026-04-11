/**
 * sw.js — Service Worker for TransformerFSP PWA
 * Strategy: Cache-first for static assets, stale-while-revalidate for app shell.
 */

const CACHE_NAME = 'tfsp-v19';
const SHELL_FILES = [
  '/',
  '/index.html',
  '/styles.css',
  'https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js',
  '/js/db.js',
  '/js/auth.js',
  '/js/router.js',
  '/js/app.js',
  '/js/views/dashboard.js',
  '/js/views/projects.js',
  '/js/views/transformers.js',
  '/js/views/workorders.js',
  '/js/views/commissioning.js',
  '/js/views/testrecords.js',
  '/js/views/users.js',
  '/js/views/audit.js',
  '/js/views/dga.js',
  '/js/views/ptw.js',
  '/js/views/signatures.js',
  '/js/views/sensors.js',
  '/js/views/sync.js',
  '/js/views/settings.js',
  '/js/views/notifications.js',
  '/js/views/search.js',
  '/js/views/envgates.js',
  '/js/views/loto.js',
  '/js/views/reports.js',
  '/js/views/templates.js',
  '/js/views/defects.js',
  '/js/views/oillog.js',
  '/js/views/calibration.js',
  '/js/views/incidents.js',
  '/js/views/contacts.js',
  '/js/views/schedule.js',
  '/js/views/riskassessment.js',
  '/js/views/materials.js',
  '/js/views/dailyreport.js',
  '/js/views/punchlist.js',
  '/js/views/documents.js',
  '/js/views/training.js',
  '/js/views/shifthandover.js',
  '/js/views/costtracker.js',
  '/js/views/milestones.js',
  '/js/views/hotwork.js',
  '/js/views/visitors.js',
  '/js/views/toolboxtalk.js',
  '/js/views/healthindex.js',
  '/js/views/energymeter.js',
  '/js/views/thermal.js',
  '/js/views/tapchanger.js',
  '/js/views/workcertificate.js',
  '/js/views/photolog.js',
  '/js/views/relaytest.js',
  '/js/views/noisevib.js',
  '/js/views/equipment.js',
  '/js/views/procurement.js',
  '/js/views/qrmanager.js',
  '/js/views/alarmmanager.js',
  '/js/views/failureanalysis.js',
  '/js/views/insulationaging.js',
  '/js/views/spareparts.js',
  '/js/views/loadprofile.js',
  '/js/views/weatherlog.js',
  '/js/views/warranty.js',
  '/js/views/cabletests.js',
  '/js/views/oiltreatment.js',
  '/js/views/erectionlog.js',
  '/js/views/transportationlog.js',
  '/js/views/receiptinspection.js',
  '/js/views/vacuumprocessing.js',
  '/js/views/tpchecks.js',
  '/js/views/erectiondevicechecks.js',
  '/js/views/precommtests.js',
  '/js/views/commissioningchecklist.js',
  '/js/views/postcommissioninglog.js',
  '/js/views/handoverreport.js',
  '/js/views/performancereport.js',
  '/js/views/substation.js',
  // Standards-based testing modules (IEC / IEEE / IS)
  '/js/views/pdtest.js',
  '/js/views/dielectrictest.js',
  '/js/views/bushingtest.js',
  '/js/views/shortcircuit.js',
  '/js/views/loadingguide.js',
  '/js/views/oilquality.js',
  '/js/views/protectionsettings.js',
  '/js/views/efficiencycalc.js',
  // Field Service Commissioning modules (Rev 1 spec)
  '/js/views/tankcheck.js',
  '/js/views/foundationcheck.js',
  '/js/views/chargingclearance.js',
  '/js/views/postcharging.js',
  '/js/views/tandinventory.js',
  '/js/views/deviation.js',
  '/js/views/attendance.js',
  '/manifest.webmanifest',
];

/* ── Install: pre-cache app shell ─────────────────────────────────── */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting())
  );
});

/* ── Activate: clean old caches ───────────────────────────────────── */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

/* ── Fetch: cache-first for shell, network-first for data ─────────── */
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Handle same-origin GETs and whitelisted CDN origins
  const isCDN = url.hostname === 'cdn.jsdelivr.net';
  if (event.request.method !== 'GET') return;
  if (url.origin !== self.location.origin && !isCDN) return;

  event.respondWith(
    caches.match(event.request).then(cached => {
      if (cached) return cached;
      return fetch(event.request).then(response => {
        // Cache successful responses for shell files
        if (response.ok && SHELL_FILES.some(f => url.pathname === f || url.pathname.endsWith(f))) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => {
        // Offline fallback: serve index.html for navigation requests
        if (event.request.mode === 'navigate') {
          return caches.match('/index.html');
        }
      });
    })
  );
});
