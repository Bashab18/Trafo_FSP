/**
 * db.js — LocalStorage data layer for Transformer FSP
 * Mimics the Prisma schema entities with full CRUD + audit trail
 */

const DB_KEY = 'tfsp_v2';

/* ── Helpers ──────────────────────────────────────────────────────────── */
function uid() {
  return crypto.randomUUID ? crypto.randomUUID() :
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
}

function now() { return new Date().toISOString(); }

/* ── Root store ──────────────────────────────────────────────────────── */
/*
 * v3 storage engine:
 *  - In-memory read cache: the store JSON blob is parsed once per session.
 *  - Debounced persistence: rapid successive mutations coalesce into a single
 *    write (150 ms), flushed synchronously on beforeunload / tab-hide.
 *
 * v4 storage engine:
 *  - IndexedDB failover: localStorage caps at ~5–10 MB. When a write fails
 *    with a quota error — or the serialized store crosses ~4.5 MB — the
 *    database is transparently migrated to IndexedDB ('tfsp_primary') and all
 *    future persistence goes there. A marker in localStorage
 *    ('tfsp_v2_backend' = 'idb') routes the next boot to IndexedDB.
 *  - DB.ready() resolves once the store is loaded from whichever backend is
 *    active; app bootstrap awaits it before the first render.
 */
const BACKEND_KEY     = 'tfsp_v2_backend';        // 'ls' (default) | 'idb'
const IDB_SWITCH_BYTES = 4.5 * 1024 * 1024;       // migrate before quota pain
const OWNER_KEY       = 'tfsp_v2_owner';          // account the active store belongs to (see Account stores)

function _lsGet(key)      { try { return localStorage.getItem(key) ?? null; } catch (e) { return null; } }
function _lsSet(key, val) { try { localStorage.setItem(key, val); return true; } catch (e) { return false; } }
function _lsRemove(key)   { try { localStorage.removeItem(key); } catch (e) {} }

let _storeCache = null;
let _saveTimer  = null;
let _dirty      = false;
let _backend    = (() => { try { return localStorage.getItem(BACKEND_KEY) === 'idb' ? 'idb' : 'ls'; } catch(e) { return 'ls'; } })();
let _idbLoaded  = _backend !== 'idb';   // ls backend needs no async load
let _idbWriteChain = Promise.resolve(); // serializes IDB writes
let _activeOwner   = 'pre-live';        // owner this tab loaded; another tab may have changed it since
let _persistFailed = false;             // the cache is newer than storage because a write failed

/* Minimal key-value IndexedDB wrapper for the primary store
   (separate DB from the 'tfsp_backups' snapshot engine). */
const _PrimaryIDB = (() => {
  const NAME = 'tfsp_primary', STORE = 'kv';
  let _db = null;
  function open() {
    return new Promise((resolve, reject) => {
      if (_db) return resolve(_db);
      const rq = indexedDB.open(NAME, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
      rq.onsuccess = () => {
        _db = rq.result;
        _db.onclose = () => { _db = null; };
        _db.onversionchange = () => { _db.close(); _db = null; };
        resolve(_db);
      };
      rq.onerror   = () => reject(rq.error);
    });
  }
  /* Run `work(objectStore, done)` in one transaction; resolves with the value
     passed to done() once the transaction has committed. A full disk aborts the
     transaction without an error event, so onabort must be handled too. */
  async function run(mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      let result;
      const tx = db.transaction(STORE, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
      tx.oncomplete = () => resolve(result);
      tx.onerror    = () => reject(tx.error);
      tx.onabort    = () => reject(tx.error || new Error('Transaction aborted'));
      try { work(tx.objectStore(STORE), value => { result = value; }); }
      catch (e) { try { tx.abort(); } catch (err) {} reject(e); }
    });
  }
  function get(key) {
    return run('readonly', (kv, done) => { kv.get(key).onsuccess = e => done(e.target.result); });
  }
  function set(key, val) { return run('readwrite', kv => { kv.put(val, key); }); }
  function remove(key)   { return run('readwrite', kv => { kv.delete(key); }); }
  /* Write the active store together with its owner. Resolves 'other' without
     writing when the store belongs to somebody else by now, and 'changed' when
     its content is no longer `expect`. */
  function putActive(json, owner, { force = false, expect } = {}) {
    return run('readwrite', (kv, done) => {
      const write = () => { kv.put(json, DB_KEY); kv.put(owner, OWNER_KEY); done('ok'); };
      kv.get(OWNER_KEY).onsuccess = e => {
        const held = e.target.result;
        if (!force && held && held !== owner) return done('other');
        if (expect === undefined) return write();
        kv.get(DB_KEY).onsuccess = e2 => ((e2.target.result ?? null) === expect ? write() : done('changed'));
      };
    });
  }
  return { get, set, remove, run, putActive };
})();

/* Set when stored data existed but could not be read. Boot continues against an
   empty store, which otherwise renders as a perfectly normal *empty* app — the
   user cannot tell "my records are gone" from "no records yet". */
let _loadFault = null;
function loadFault() { return _loadFault; }

function loadStore() {
  if (_storeCache) return _storeCache;
  let raw = null;
  try {
    raw = localStorage.getItem(DB_KEY);
    if (raw) {
      _storeCache = JSON.parse(raw);
      _activeOwner = _ownerKey(_ownerOf(_storeCache));
      if (_lsGet(OWNER_KEY) !== _activeOwner) _lsSet(OWNER_KEY, _activeOwner);
      return _storeCache;
    }
  } catch(e) {
    console.error('TFSP: stored data could not be parsed', e);
    _loadFault = 'CORRUPT';
    // A second copy often exceeds the localStorage quota; keep it in IndexedDB then.
    const spare = DB_KEY + '_corrupt_' + Date.now();
    if (raw && !_lsSet(spare, raw)) _PrimaryIDB.set(spare, raw).catch(() => {});
  }
  return null;
}

function _persistToIDBResult(json, force = false) {
  let ok = false;
  const owner = _activeOwner;
  _idbWriteChain = _idbWriteChain
    .then(() => _PrimaryIDB.putActive(json, owner, { force }))
    .then(result => (result === 'other' ? _divertWrite(owner, json) : true))
    .then(saved => { ok = saved; _persistFailed = !saved; })
    .catch(e => {
      _persistFailed = true;
      _dirty = true;               // try again with the next change or on leaving the page
      console.error('TFSP: IndexedDB persist failed', e);
      if (typeof toast === 'function') toast('Failed to save data — export a backup now.', 'danger', 8000);
    });
  return _idbWriteChain.then(() => ok);
}

function _persistToIDB(json) {
  return _persistToIDBResult(json).then(() => undefined);
}

function _switchToIDB(json) {
  _backend = 'idb';
  console.warn('TFSP: database migrated from localStorage to IndexedDB');
  const done = _persistToIDBResult(json, true).then(ok => {
    if (ok) {
      // Route the next boot to IndexedDB and free the localStorage copy only
      // after the IDB write has committed.
      try { localStorage.setItem(BACKEND_KEY, 'idb'); } catch(e) {}
      try { localStorage.removeItem(DB_KEY); } catch(e) {}
    } else {
      _backend = 'ls';
      try { localStorage.removeItem(BACKEND_KEY); } catch(e) {}
    }
  });
  if (typeof toast === 'function') toast('Database moved to IndexedDB for higher capacity.', 'default', 5000);
  return done;
}

function _flushStore() {
  if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
  if (!_dirty || !_storeCache) return;
  _dirty = false;
  const json = JSON.stringify(_storeCache);
  if (_backend === 'ls') {
    // Another tab may have handed the store to another account, or moved it.
    const held = _lsGet(OWNER_KEY);
    if (held && held !== _activeOwner) return _divertWrite(_activeOwner, json);
    if (_lsGet(BACKEND_KEY) === 'idb') _backend = 'idb';
  }
  if (_backend === 'idb') return _persistToIDB(json);
  if (json.length > IDB_SWITCH_BYTES) return _switchToIDB(json);
  try {
    localStorage.setItem(DB_KEY, json);
    _persistFailed = false;
  } catch(e) {
    // Quota exceeded — fail over to IndexedDB instead of losing the write.
    console.warn('TFSP: localStorage quota hit — switching to IndexedDB', e);
    return _switchToIDB(json);
  }
}

function saveStore(store) {
  _storeCache = store;
  _dirty = true;
  if (!_saveTimer) _saveTimer = setTimeout(_flushStore, 150);
}

window.addEventListener('beforeunload', _flushStore);
window.addEventListener('pagehide', _flushStore);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') _flushStore();
});

/* v4: boot-time load. On the localStorage backend this is synchronous and
   ready resolves immediately; on IndexedDB the blob is fetched async and the
   app bootstrap awaits DB.ready() before the first render. */
let _readyResolve;
const _readyPromise = new Promise(r => { _readyResolve = r; });
(function _initBackend() {
  if (_backend !== 'idb') { _readyResolve(); return; }
  _PrimaryIDB.get(DB_KEY).then(raw => {
    if (raw) {
      try {
        _storeCache = JSON.parse(raw);
        _activeOwner = _ownerKey(_ownerOf(_storeCache));
        _PrimaryIDB.run('readwrite', kv => {   // stores written before owners were recorded
          kv.get(OWNER_KEY).onsuccess = ev => { if (!ev.target.result) kv.put(_activeOwner, OWNER_KEY); };
        }).catch(() => {});
      }
      catch(e) {
        console.error('TFSP: corrupt IDB store', e);
        _loadFault = 'CORRUPT';
        _PrimaryIDB.set(DB_KEY + '_corrupt_' + Date.now(), raw).catch(() => {});
      }
    }
    _idbLoaded = true;
    _readyResolve();
  }).catch(e => {
    console.error('TFSP: IndexedDB load failed — falling back to localStorage backend', e);
    _loadFault = 'BACKEND_SWITCH';   // a *different* store — records may look missing
    _backend = 'ls';
    try { localStorage.setItem(BACKEND_KEY, 'ls'); } catch(err) {}
    _idbLoaded = true;
    _readyResolve();
  });
})();

const _NEW_TABLES = ['tankChecks','foundationChecks','chargingClearances','postChargingChecks','tandpItems','deviations','attendanceRecords','receiptInspections','vacuumLogs','preCommTests','commissioningChecklists','postCommLogs','tpReadinessChecks','erectionDeviceChecks','transportationLogs','complaints','bushingTests','pdTests','dielectricTests','alarmEvents','alarmConfigs','factoryDispatchData','errorLog'];

/* Field-level forward-migration: ensures existing records have null stubs for new fields.
   Each entry: { table, fields: { fieldName: defaultValue } } */
const _FIELD_MIGRATIONS = [
  { table: 'projects', fields: {
    contractType: null, description: null, clientContactPerson: null, voltageClass: null,
    region: null, siteAddress: null, mobilisationDate: null, completionDate: null,
    contractNumber: null, sapProjectId: null, budget: null, safetyOfficerId: null,
    scopeTransformerCount: null, warrantyMonths: null, dlpMonths: null, notes: null,
  }},
  { table: 'transformers', fields: {
    manufacturer: null, countryOfOrigin: null, designStandard: null, insulationClass: null,
    impedancePercent: null, noLoadLossesKw: null, loadLossesKw: null, temperatureRise: null,
    hvBIL: null, lvBIL: null, tapChangerType: 'NONE', tapMin: null, tapMax: null,
    tapNominal: null, tapStepCount: null, totalWeightKg: null, conservatorCapacity: null,
    dimensions: null, factoryTestDate: null, dispatchDate: null, arrivalDate: null,
    erectionDate: null, energizationDate: null, handoverDate: null, warrantyExpiryDate: null,
    notes: null,
    // R1 review (Section 01): application type, tertiary level, multi-ratings, transit/foundation dates
    applicationType: null, kvTertiary: null, tertiaryCurrentA: null,
    mvaRatingsMulti: null, impedancesMulti: null,
    transitDurationDays: null, foundationPlacementDate: null,
  }},
  { table: 'workOrders', fields: {
    priority: 'MEDIUM', plannedStartDate: null, dueDate: null, estimatedHours: null,
    riskLevel: 'LOW', workInstructions: null,
    // R1 review (Section 01): planned vs actual tracking
    standardDurationDays: null, varianceReason: null,
  }},
  { table: 'dgaReadings', fields: {
    oilTempC: null, ambientTempC: null, oilLevelPct: null, tankPressureKpa: null,
    loadPct: null, lab: null, labReportNo: null, sampledByName: null, notes: null,
  }},
  { table: 'incidents', fields: {
    immediateAction: null, rootCausePreliminary: null, correctiveActionsRequired: null,
    witnesses: null, firstAidAdministered: false, propertyDamage: false,
    propertyDamageValue: null, investigationTargetDate: null, lostTimeDays: null,
  }},
  { table: 'defects', fields: {
    category: null, defectSource: null, location: null, correctiveAction: null,
    dueDate: null, costEstimate: null,
  }},
  { table: 'oilLog', fields: {
    dielectricStrengthKv: null, flashPointC: null, viscosityCst40: null, colorAstm: null,
    pourPointC: null, dissolvedOxygenPpm: null, tdgPercent: null, furanPpb: null,
    oilCondition: null,
    // Oil receipt reception fields (Rev 2)
    receptionMethod: null, vehicleNumber: null, arrivalDatetime: null,
    drumsTankersCount: null, leakageCheck: null, preDrainBdvKv: null,
    preDrainMoisturePpm: null, ceaAcceptance: null,
    // Oil receipt quality fields — Acidity, IFT, Tan-delta (Rev 3, per IS 335 / IEC 60296)
    rcptAcidityMgKoh: null, rcptIfTension: null, rcptTanDelta: null,
  }},
  { table: 'erectionDeviceChecks', fields: {
    // New fields: check stage, MBox cabling checks (Rev 2)
    checkStage: 'ERECTION',
    mboxMake: null, mboxTBCount: null, mboxLoopIrMOhm: null, mboxLoopIrResult: null, mboxChecks: null,
  }},
  { table: 'vacuumLogs', fields: {
    // New fields: hold duration, OLTC equalization, dry air repressurization (Rev 2)
    holdDurationHrs: null,
    oltcModel: null, oltcOilVolumeL: null, oltcBdvPreKv: null, oltcBdvPostKv: null,
  }},
  { table: 'permitsToWork', fields: {
    workDescription: null, isolationPointsText: null, electricalIsolationConfirmed: false,
    mechanicalIsolationConfirmed: false, ppeRequired: null, riskLevel: 'LOW',
    safetyObserverRequired: false, safetyObserverName: null, rescuePlanBriefed: false,
  }},
  { table: 'testRecords', fields: {
    testInstrument: null, instrumentSerial: null, calibrationDate: null, ambientTempC: null,
    humidityPct: null, testVoltageKv: null, testFrequencyHz: null, witnessedBy: null,
    standardRef: null, retestRequired: false, testNotes: null,
    // v5 testing upgrade: auto-evaluation, IR correction/PI, calibration guard
    autoVerdict: null, verdictOverridden: false, oilTempC: null,
    correctedValue20C: null, ir10minValue: null, polarizationIndex: null,
    calibrationExpiredAtTest: false,
  }},
  { table: 'contacts', fields: {
    designation: null, department: null, mobile: null, alternatePhone: null,
    availability: null, certifications: null, address: null,
    emergencyContactName: null, emergencyContactPhone: null,
  }},
  { table: 'users', fields: {
    // CUSTOMER_REP scoping: transformer they are assigned to (Rev 2)
    assignedTransformerId: null,
  }},
];

let _migrationsDone = false;
function getStore() {
  let s = loadStore();
  if (!s) {
    // v4: on the IndexedDB backend, never seed before the async load finishes —
    // it would shadow the real database. Serve a transient store instead
    // (bootstrap awaits DB.ready() before rendering, so this is a safety net).
    if (_backend === 'idb' && !_idbLoaded) return buildInitialStore();
    s = buildInitialStore(); _migrateStore(s);
    _activeOwner = PRE_LIVE;
    if (_backend === 'ls') _lsSet(OWNER_KEY, _activeOwner);
    saveStore(s); _migrationsDone = true; return s;
  }
  if (_migrationsDone) return s;   // v3: migrations run once per session, not per call
  _migrationsDone = true;
  if (_migrateStore(s)) saveStore(s);
  return s;
}

function _migrateStore(s) {
  // Forward-migration: add any missing tables introduced in Rev 1 spec
  let migrated = false;
  _NEW_TABLES.forEach(t => { if (!s[t]) { s[t] = []; migrated = true; } });
  // v3: recycle bin table for soft-delete recovery
  if (!s.recycleBin) { s.recycleBin = []; migrated = true; }
  // Forward-migration: patch missing fields onto existing records
  _FIELD_MIGRATIONS.forEach(({ table, fields }) => {
    if (!s[table]) return;
    s[table].forEach(rec => {
      Object.entries(fields).forEach(([k, def]) => {
        if (!(k in rec)) { rec[k] = def; migrated = true; }
      });
    });
  });
  // ── v5.3 schema reconciliation ────────────────────────────────────────
  // Four modules were authored against a different field vocabulary than the
  // one seeded here. The views have been aligned to the schema names; these
  // steps supply the fields the views legitimately need but the schema never
  // had, and normalise enum values that predate the current vocabulary.
  if (_reconcileSchema(s)) migrated = true;

  return migrated;
}

/* ── Seed → view vocabulary aliases ─────────────────────────────────────────
   About 35 stores were seeded in a different vocabulary from the one their view
   writes and reads: defects seeded `reportedAt`/`reportedById` while the view
   uses `foundAt`/`foundById`; punch items seeded `severity`/`dueDate` while the
   view reads `priority`/`targetDate`; and so on. Records a user creates through
   the forms were always correct (the forms write the view's names) — only the
   seeded demo records, and devices that stored them, showed blanks, the text
   "undefined", or crashed.

   Each entry maps  viewField : seedField  (or a function of the record).
   Strictly additive: the original field is never removed, a value is only
   written when the view's field is absent, and a mapping is skipped when the
   source is also absent. So it is idempotent and safe to run on every load. */
const _SEED_ALIASES = (() => {
  const byId = (s, table, id) => (s[table] || []).find(r => r.id === id) || null;
  const level = n => n <= 4 ? 'LOW' : n <= 9 ? 'MEDIUM' : n <= 14 ? 'HIGH' : 'CRITICAL';   // = riskassessment.js riskLevel()
  // Same PREFIX-NNN shape the views' own generators produce. A year segment here
  // would make their parseInt(code.replace('PREFIX-','')) read the year as the sequence.
  const codeFor = (prefix, rec, i) => `${prefix}-${String(i + 1).padStart(3, '0')}`;
  return {
    alarmConfigs:    { alarmType: r => ({ OIL_TEMP: 'TEMP_HIGH', WINDING_TEMP: 'TEMP_HIGH', OIL_MOISTURE: 'MOISTURE_HIGH' })[r.parameter],
                       threshold: 'warningThreshold', isEnabled: 'isActive' },
    alarmEvents:     { raisedAt: 'triggeredAt',
                       severity: r => ['INFO', 'WARNING', 'CRITICAL'].includes(r.alarmType) ? r.alarmType : undefined },
    cableTests:      { testCode: (r, s, i) => codeFor('CBT', r, i), cableId: 'cableTag',
                       voltage_kV: 'testVoltageKV', result: 'resultStatus',
                       transformerId: (r, s) => (byId(s, 'workOrders', r.workOrderId) || {}).transformerId },
    costActuals:     { transactionDate: 'billDate' },
    costBudgets:     { budgetedAmount: 'budgetAmount' },
    defects:         { foundAt: 'reportedAt', foundById: 'reportedById' },
    dgaReadings:     { recordedAt: 'sampledAt' },
    dielectricTests: { testCode: (r, s, i) => codeFor('HVT', r, i), crestVoltage_kVp: 'crestVoltageKVp', shots: 'numberOfShots',
                       testVoltage_kVrms: 'appliedVoltageKVrms', duration_s: 'testDurationS',
                       ambientTemp_C: 'ambientTempC', oilTemp_C: 'oilTempC', frontTime_us: 'frontTimeUs', tailTime_us: 'tailTimeUs' },
    documents:       { docType: 'category', revision: 'version', issueDate: 'uploadedAt' },
    equipmentLog:    { timestamp: 'logDate', action: 'activityType', byId: 'operatedById',
                       projectId: (r, s) => (byId(s, 'siteEquipment', r.equipmentId) || {}).projectId },
    erectionLogs:    { logDate: 'activityDate', logCode: (r, s, i) => codeFor('ERL', r, i) },
    failureReports:  { reportedDate: 'failureDate', reportCode: 'reportNo', reportedById: 'detectedById' },
    handoverReports: { generatedDate: 'createdAt' },
    healthSnapshots: {
      computedScore: 'overallScore', snapshotDate: 'calculatedAt',
      riskLevel: r => ({ EXCELLENT: 'LOW', GOOD: 'LOW', FAIR: 'MEDIUM', POOR: 'HIGH', CRITICAL: 'CRITICAL' })[String(r.condition || '').toUpperCase()],
      // The view renders { component: { score, weight, details } }, where "weight"
      // is the maximum for that component (shown as "score / max").
      scoreBreakdown: r => {
        const c = { dissolvedGas: r.drScore, oil: r.oilScore, electrical: r.electricalScore,
                    thermal: r.thermalScore, mechanical: r.mechanicalScore };
        const out = {};
        Object.entries(c).forEach(([k, v]) => { if (v != null) out[k] = { score: v, weight: 100, details: 'Recorded sub-score' }; });
        return Object.keys(out).length ? out : undefined;
      },
    },
    hotWorkPermits:  { hwpCode: (r, s, i) => codeFor('HWP', r, i), workType: 'hotWorkType', issuedById: 'authorizedById',
                       fireWatcherId: 'fireWatchPersonId', requestedById: 'issuedToId' },
    dailyReports:    { reportCode: (r, s, i) => codeFor('DPR', r, i), progressPct: 'progress' },
    shiftHandovers:  { handoverCode: (r, s, i) => codeFor('SHO', r, i), handingOverById: 'outgoingEngineer',
                       takingOverById: 'incomingEngineer', outstandingWork: 'workPending' },
    photoLog:        { photoCode: (r, s, i) => codeFor('PHO', r, i), title: 'caption' },
    instruments:     { calibrationDueDate: 'calibrationDueAt', serialNumber: 'serialNo',
                       lastCalibratedAt: 'calibratedAt', calibrationCertRef: 'calibrationCert' },
    insulationAssessments: { assessedDate: 'assessmentDate', degreeOfPolymerization: 'dpValue',
                       furanContentPpb: 'furanPpb', estimatedRemainingLifeYears: 'estimatedRlifeYrs',
                       assessmentCode: (r, s, i) => codeFor('INS', r, i) },
    loadReadings:    { recordedAt: 'readingTime', loadPercent: 'loadPct' },
    loadingCalculations: { K: 'loadFactorPu', theta_a: 'ambientTempC', mvaRating: 'mva', hours: 'operatingHours',
                       deltaTheta_or: 'ratedTopOilRiseDegC', deltaTheta_hr: 'ratedWindingGradientDegC',
                       H: 'hotSpotFactor', R: 'ratioR', tauO: 'oilTimeconstantMin', calcDate: 'createdAt' },
    transformers:    { totalWeightKg: 'weightKg' },
    lotoRecords:     { notes: 'description' },
    meterReadings:   { activeEnergyKwh: 'kwhImport', reactiveEnergyKvar: 'kvarh', powerFactor: 'pf',
                       voltageR: 'voltageL1', voltageY: 'voltageL2', voltageB: 'voltageL3', currentR: 'currentL1',
                       meterNumber: 'meterTag',
                       readingType: r => (Number(r.kwhImport) === 0 && /pre-energ/i.test(r.notes || '')) ? 'PRE_COMMISSIONING' : 'PERIODIC' },
    milestones:      { completedAt: 'completedDate', actualDate: 'completedDate', plannedDate: 'dueDate' },
    noiseVibRecords: { valueDb: 'noiseLevelDB', recCode: (r, s, i) => codeFor('NVR', r, i) },
    oilQualityTests: { bdvAvgKv: 'bdvAvgKV', waterPpm: 'waterContentPpm', tanMgkohG: 'tan_mgKOHg',
                       tanDelta90: 'tanDelta90C', iftMnM: 'iftMNm', pcbMgkg: 'pcbMgKg' },
    oilTreatmentLogs:{ logCode: (r, s, i) => codeFor('OTL', r, i), finalBDV_kV: 'bdvAfterKV', finalMoisture_ppm: 'moistureAfterPpm',
                       initialBDV_kV: 'bdvBeforeKV', initMois: 'moistureBeforePpm' },
    oltcLog:         { tapPosition: 'toPosition', entryType: 'operationType', performedById: 'operatedById' },
    oltcSettings:    { nominalTapPosition: 'nominalPosition', maintenanceIntervalOps: 'maxOpsBeforeService' },
    pdTests:         { testCode: (r, s, i) => codeFor('PDT', r, i), result: 'resultStatus', pdiv_kV: 'pdivKV', testVoltageUm_kV: 'umKV',
                       pdAtUm_pC: 'pdAtUmSqrt3Pc', pdAt15Um_pC: 'pdAt15UmPc' },
    performanceTests:{ result: 'resultStatus', testCode: (r, s, i) => codeFor('PRT', r, i) },
    permitsToWork:   { ptwNumber: 'permitNumber' },
    protectionSettings: (() => {
      const g  = (sec, k) => r => (r[sec] || {})[k];
      const oc = (side, k) => r => ((r.overCurrent5051 || {})[side] || {})[k];
      return {
        regCode: 'regNo', approvedDate: 'approvedAt', datePrepared: 'createdAt',
        ctRatioHV: g('differential87T', 'ctRatioHV'), ctRatioLV: g('differential87T', 'ctRatioLV'),
        iNomA: g('differential87T', 'nominalCurrentA'), iDiffMinPct: g('differential87T', 'minPickupPct'),
        slope1Pct: g('differential87T', 'slope1Pct'), slope2Pct: g('differential87T', 'slope2Pct'),
        ibp1Pu: g('differential87T', 'bpI1Pu'), ibp2Pu: g('differential87T', 'bpI2Pu'),
        inrush2ndHarmPct: g('differential87T', 'inrush2ndHarPct'), inrush5thHarmPct: g('differential87T', 'inrush5thHarPct'),
        iDiffHsPu: g('differential87T', 'highSetPu'), tripTimeMs: g('differential87T', 'tripTimeMs'),
        refCtRatio: g('ref64', 'ctRatio'), refPickupPct: g('ref64', 'pickupPct'),
        refDelayMs: g('ref64', 'timeDelayMs'), refRstabOhm: g('ref64', 'stabResistOhm'),
        hvCtRatio: oc('hv', 'ctRatio'), hvOcPickupA: oc('hv', 'phasePickupA'), hvTms: oc('hv', 'tms'),
        hvCurveShape: oc('hv', 'curve'), hvInstPickupA: oc('hv', 'instantPickupA'), hvInstDelayMs: oc('hv', 'instantDelayMs'),
        lvCtRatio: oc('lv', 'ctRatio'), lvOcPickupA: oc('lv', 'phasePickupA'), lvTms: oc('lv', 'tms'),
        lvCurveShape: oc('lv', 'curve'), lvInstPickupA: oc('lv', 'instantPickupA'), lvInstDelayMs: oc('lv', 'instantDelayMs'),
        otiAlarmC: g('tempAlarms', 'otiAlarmC'), otiTripC: g('tempAlarms', 'otiTripC'),
        wtiAlarmC: g('tempAlarms', 'wtiAlarmC'), wtiTripC: g('tempAlarms', 'wtiTripC'),
        buchholzSurgeMps: g('tempAlarms', 'buchholzSurgeMps'), prdTripKpa: g('tempAlarms', 'prdTripKPa'),
        oilLevelAlarmPct: g('tempAlarms', 'oilLevelAlarmPct'),
        ov59PickupPct: g('voltageFrequency', 'ov59PickupPct'), ov59DelayS: g('voltageFrequency', 'ov59DelayS'),
        uv27PickupPct: g('voltageFrequency', 'uv27PickupPct'), uv27DelayS: g('voltageFrequency', 'uv27DelayS'),
        of81oPickupHz: g('voltageFrequency', 'of81PickupHz'), of81oDelayS: g('voltageFrequency', 'of81DelayS'),
        uf81uPickupHz: g('voltageFrequency', 'uf81PickupHz'), uf81uDelayS: g('voltageFrequency', 'uf81DelayS'),
      };
    })(),
    // A punch item's title is the short heading before the first separator of its
    // description; the seed stored only the description.
    punchItems:      { priority: 'severity', targetDate: 'dueDate',
                       title: r => r.description ? String(r.description).split(/ — |\. /)[0].slice(0, 80) : undefined },
    relayTests:      { overallResult: 'testStatus', testCode: (r, s, i) => codeFor('RLY', r, i) },
    riskAssessments: { raCode: 'raNumber', conductedAt: 'createdAt',
                       overallRiskLevel: r => (r.hazards && r.hazards.length)
                         ? level(Math.max(...r.hazards.map(h => Number(h.riskRating) || 0))) : undefined },
    spareParts:      { partNumber: 'partNo' },
    sparePartsTransactions: { transactionDate: r => r.issuedAt || r.receivedAt,
                       referenceType: r => r.workOrderId ? 'WORK_ORDER' : (r.poRef ? 'PURCHASE_ORDER' : undefined),
                       referenceId: r => r.workOrderId || r.poRef },
    testRecords:     { workOrderId: (r, s) => (byId(s, 'commissioningSteps', r.stepId) || {}).workOrderId },
    thermalRecords:  { hotspotTempC: 'maxHotspotC', deltaTempC: 'deltaT', inspectedById: 'performedById',
                       component: 'hotspotLocation', recCode: (r, s, i) => codeFor('THR', r, i) },
    toolboxTalks:    { talkDate: 'date', tbtCode: (r, s, i) => codeFor('TBT', r, i) },
    trainingCourses: { name: 'title', validityMonths: 'expiryMonths' },
    trainingRecords: { expiresAt: 'expiryDate', completedAt: 'trainingDate' },
    visitors:        { checkInAt: 'entryTime', checkOutAt: 'exitTime', visitCode: (r, s, i) => codeFor('VIS', r, i),
                       purposeOfVisit: 'purpose', vehicleNumber: 'vehicleNo', inductionDone: 'inductionCompleted',
                       hostUserId: 'escortedById', securityBadgeNumber: 'badgeNo' },
    warrantyClaims:  { claimCode: 'claimNo', raisedDate: 'claimDate', defectDescription: 'description', defectCategory: 'claimType',
                       dlpEndDate: 'warrantyExpiryDate', estimatedCostINR: 'claimedAmount' },
    weatherLogs:     { recordedAt: 'logDate', logCode: (r, s, i) => codeFor('WTH', r, i) },
    workCertificates:{ certCode: 'certNo', certType: 'type', issueDate: r => r.approvedAt || r.createdAt },
    // Seeded work orders predate the completedDate stamp that workorders.js
    // writes on completion; a finished order's last update is the best available.
    workOrders:      { completedDate: r => ['COMPLETED', 'APPROVED', 'CLOSED'].includes(r.status) ? r.updatedAt : undefined },
  };
})();

/* Signing-chain steps are nested inside each signature record, so the flat
   table above cannot express them. The view's step model is
   { role, label, icon, status, signedAt, signedById, method }; the seeded steps
   carried { role, userId, name, status, signedAt, otp }. */
const _CHAIN_ROLE_META = {
  MANUFACTURER_ENGINEER: { label: 'Manufacturer Engineer',    icon: '🔧' },
  QA_INSPECTOR:          { label: 'QA Inspector',             icon: '🔍' },
  CUSTOMER_REP:          { label: 'Customer Representative',  icon: '🏢' },
  THIRD_PARTY_INSPECTOR: { label: 'Third-Party Inspector',    icon: '⚖️' },
};
function _aliasSigningChains(s) {
  let changed = false;
  (s.signatures || []).forEach(sig => {
    (sig.signingChain || []).forEach(step => {
      const meta = _CHAIN_ROLE_META[step.role] || {};
      const put = (k, v) => { if (step[k] === undefined && v !== undefined) { step[k] = v; changed = true; } };
      put('label', meta.label || step.name);
      put('icon', meta.icon);
      put('signedById', step.userId !== undefined ? step.userId : undefined);
      put('method', step.status === 'SIGNED' ? (step.otp ? 'OTP' : 'SIGNATURE') : undefined);
    });
  });
  return changed;
}

/* Seeded toolbox talks store attendees as user-id strings and keyPoints /
   actionItems as arrays; the view reads attendees as { name, organisation,
   signature } objects and the two lists as newline-separated strings. */
function _normaliseToolboxTalks(s) {
  let changed = false;
  (s.toolboxTalks || []).forEach(t => {
    if (!t || typeof t !== 'object') return;
    if (Array.isArray(t.attendees) && t.attendees.some(a => typeof a === 'string')) {
      t.attendees = t.attendees.map(a => {
        if (typeof a !== 'string') return a;
        const u = (s.users || []).find(x => x.id === a);
        return { name: u ? u.fullName : 'Unknown', organisation: u ? (u.department || '') : '', signature: 'SIGNED' };
      });
      changed = true;
    }
    ['keyPoints', 'actionItems'].forEach(k => {
      if (Array.isArray(t[k])) { t[k] = t[k].join('\n'); changed = true; }
    });
  });
  return changed;
}

function _applySeedAliases(s) {
  let changed = _aliasSigningChains(s);
  if (_normaliseToolboxTalks(s)) changed = true;
  Object.entries(_SEED_ALIASES).forEach(([table, map]) => {
    (s[table] || []).forEach((rec, i) => {
      if (!rec || typeof rec !== 'object') return;
      Object.entries(map).forEach(([dst, src]) => {
        if (rec[dst] !== undefined) return;                       // never overwrite
        let v;
        try { v = typeof src === 'function' ? src(rec, s, i) : rec[src]; } catch (e) { v = undefined; }
        if (v === undefined) return;                              // nothing to copy from
        rec[dst] = v; changed = true;
      });
    });
  });
  return changed;
}

/* Returns true when anything changed. Every step is idempotent. */
function _reconcileSchema(s) {
  let changed = false;
  const put = (rec, key, val) => {
    if (!(key in rec) || rec[key] === undefined) { rec[key] = val; changed = true; }
  };

  // Materials: the view tracks stock levels and links issues to catalogue rows
  // by record id. Neither concept existed in the seed.
  (s.materialCatalog || []).forEach(m => {
    put(m, 'name',            m.description || m.materialCode || '');
    put(m, 'currentStockQty', 0);
    put(m, 'minStockQty',     0);
  });
  (s.materialIssues || []).forEach(iss => {
    if (!iss.catalogId) {
      const hit = (s.materialCatalog || []).find(m => m.materialCode === iss.materialCode);
      if (hit) { iss.catalogId = hit.id; changed = true; }
    }
    put(iss, 'returnedQty', 0);
  });

  // Procurement: the view shows a line category and an invoice reference.
  (s.procurementOrders || []).forEach(po => {
    put(po, 'category',   'GENERAL');
    put(po, 'invoiceRef', null);
  });

  // Equipment: calibration tracking, plus enum values that predate the
  // current status/category vocabulary.
  const EQ_STATUS   = { ACTIVE: 'AVAILABLE', INACTIVE: 'RETIRED', MAINTENANCE: 'UNDER_MAINTENANCE' };
  const EQ_CATEGORY = { LIFTING: 'LIFTING_GEAR', OIL: 'POWER_TOOL', TESTING: 'TEST_INSTRUMENT',
                        MEASURING: 'MEASURING_INSTRUMENT', SAFETY: 'SAFETY_GEAR' };
  (s.siteEquipment || []).forEach(eq => {
    put(eq, 'calibrationDue', eq.insuranceExpiry || null);
    if (EQ_STATUS[eq.status])     { eq.status   = EQ_STATUS[eq.status];     changed = true; }
    if (EQ_CATEGORY[eq.category]) { eq.category = EQ_CATEGORY[eq.category]; changed = true; }
  });

  // Documents carry an external file reference; handover reports are revised;
  // spare parts need a short name and a unit of issue. None were seeded.
  (s.documents || []).forEach(d => put(d, 'fileReference', null));
  (s.handoverReports || []).forEach(r => put(r, 'revision', 1));
  (s.spareParts || []).forEach(sp => {
    put(sp, 'name', sp.description || sp.partCode || '');
    put(sp, 'unit', 'nos');
  });

  // Oil log: the seed used a different vocabulary (logType / performedAt /
  // quantity / reason / performedById) from the four modules that read the
  // store and the create form that writes it (entryType / recordedAt /
  // volumeLitres / notes / operatorId). Records the user creates were always
  // correct; only the seeded demo entries were off, and opening a transformer's
  // oil log crashed on them. Idempotent: skips anything already migrated.
  const OIL_TYPE = { TOPPING_UP: 'TOP_UP', TOP_UP: 'TOP_UP' };
  (s.oilLog || []).forEach(o => {
    if (o.entryType === undefined && o.logType !== undefined) {
      o.entryType = OIL_TYPE[o.logType] || o.logType; changed = true;
    }
    if (o.recordedAt === undefined) { o.recordedAt = o.performedAt || o.createdAt || null; changed = true; }
    if (o.volumeLitres === undefined) {
      o.volumeLitres = (o.quantity != null && /^l/i.test(o.unit || '')) ? o.quantity : null; changed = true;
    }
    if (o.operatorId === undefined) { o.operatorId = o.performedById || null; changed = true; }
    if (o.notes === undefined)      { o.notes      = o.reason || null;        changed = true; }
  });

  if (_applySeedAliases(s)) changed = true;

  // Alarm events: the seed stored the severity in alarmType and used a CLOSED
  // status; the view expects a real alarm type, a severity and RESOLVED.
  const CFG_TYPE = { OIL_TEMP: 'TEMP_HIGH', WINDING_TEMP: 'TEMP_HIGH', OIL_MOISTURE: 'MOISTURE_HIGH' };
  (s.alarmEvents || []).forEach(e => {
    if (['INFO', 'WARNING', 'CRITICAL'].includes(e.alarmType)) {
      if (!e.severity) e.severity = e.alarmType;
      const cfg = (s.alarmConfigs || []).find(c => c.id === e.alarmConfigId);
      e.alarmType = (cfg && CFG_TYPE[cfg.parameter]) || 'SENSOR_FAULT';
      changed = true;
    }
    if (e.status === 'CLOSED') {
      e.status = 'RESOLVED';
      if (!e.resolvedAt) e.resolvedAt = e.acknowledgedAt || e.triggeredAt || null;
      changed = true;
    }
  });

  // Incidents: the view records a location, the injured person's name and a
  // closure timestamp; the seed carried none of them.
  (s.incidents || []).forEach(inc => {
    put(inc, 'location',          null);
    put(inc, 'injuredPersonName', null);
    put(inc, 'closedAt',          null);
  });

  return changed;
}

/* ── Mutation hook (for sync queue) ───────────────────────────────────── */
const _mutationHooks = [];
function onMutation(fn) { _mutationHooks.push(fn); }
function _fireMutation(op, table, id, data) {
  // Skip internal tables to avoid infinite loops
  const SKIP = new Set(['actionQueue','auditTrail','notifications','sensorReadings','errorLog']);
  if (SKIP.has(table)) return;
  _mutationHooks.forEach(fn => { try { fn(op, table, id, data); } catch(e) {} });
}

/* ── Undo journal (v3) ────────────────────────────────────────────────── */
/* In-memory ring buffer of the last 50 mutations in this session.
   DB.undoLast() reverses the most recent one (Ctrl+Z in the UI). */
const _undo = { stack: [], MAX: 50, suspended: false };
function _journal(entry) {
  if (_undo.suspended) return;
  const SKIP = new Set(['actionQueue','auditTrail','notifications','sensorReadings','recycleBin','errorLog']);
  if (SKIP.has(entry.table)) return;
  _undo.stack.push({ ...entry, at: now() });
  if (_undo.stack.length > _undo.MAX) _undo.stack.shift();
}

/* ── Recycle bin (v3) ─────────────────────────────────────────────────── */
const _BIN_SKIP = new Set(['actionQueue','auditTrail','notifications','sensorReadings','recycleBin','errorLog']);
const BIN_MAX_ENTRIES = 300;
const BIN_MAX_RECORD_BYTES = 500 * 1024; // very large records (embedded photos) skip the bin

function _binCapture(s, table, record) {
  if (_undo.suspended) return;
  if (_BIN_SKIP.has(table)) return;
  try { if (JSON.stringify(record).length > BIN_MAX_RECORD_BYTES) return; } catch(e) { return; }
  if (!s.recycleBin) s.recycleBin = [];
  s.recycleBin.push({ id: uid(), table, record, deletedAt: now() });
  while (s.recycleBin.length > BIN_MAX_ENTRIES) s.recycleBin.shift();
}

/* ── Sequential step lock (Admin Panel → Step Sequence) ───────────────────
   Optional workflow rule: a lifecycle step can only be recorded for a
   transformer once the previous step is complete for that transformer.
   OFF by default (feature flag `sequentialStepLock`).

   Enforced centrally in DB.insert so no module can bypass it. Only NEW
   records are checked — editing or viewing existing data is never blocked.
   An administrator can force-unlock one step of one transformer with a
   mandatory reason (stored in AdminSettings.stepUnlocks and audited). */
class StepLockedError extends Error {
  constructor(message, detail) {
    super(message);
    this.name = 'StepLockedError';
    this.stepLock = true;          // lets the global error handler stay quiet
    this.detail = detail || null;
  }
}

const StepSequence = (() => {
  const has = (table, tid, pred) =>
    DB.all(table).some(r => r.transformerId === tid && (!pred || pred(r)));

  /* Order = the sidebar's lifecycle order. `writes` = the tables whose NEW
     records are gated behind the previous step; `done` = when this step
     counts as complete for a transformer. */
  const STAGES = [
    { id: 'dispatch',   label: 'Factory Dispatch Data',          href: '/dispatchdata',
      rule: 'A dispatch data record exists',
      writes: [{ table: 'factoryDispatchData' }],
      done: tid => has('factoryDispatchData', tid) },
    { id: 'transport',  label: 'Transport Log',                  href: '/transportationlog',
      rule: 'A transport log entry exists',
      writes: [{ table: 'transportationLogs' }],
      done: tid => has('transportationLogs', tid) },
    { id: 'receipt',    label: 'Main Tank Receipt Inspection',   href: '/receiptinspection',
      rule: 'A receipt inspection exists',
      writes: [{ table: 'receiptInspections' }],
      done: tid => has('receiptInspections', tid) },
    { id: 'oilreceipt', label: 'Oil Receipt at Site',            href: '/oillog',
      rule: 'An Oil Log entry of type OIL_RECEIPT exists',
      writes: [{ table: 'oilLog', match: d => d.entryType === 'OIL_RECEIPT' }],
      done: tid => has('oilLog', tid, r => r.entryType === 'OIL_RECEIPT') },
    { id: 'foundation', label: 'Foundation Checks',              href: '/foundation-checks',
      rule: 'A foundation check exists',
      writes: [{ table: 'foundationChecks' }],
      done: tid => has('foundationChecks', tid) },
    { id: 'tandp',      label: 'T&P Checks for ETC Activities',  href: '/tpchecks',
      rule: 'A T&P readiness check exists',
      writes: [{ table: 'tpReadinessChecks' }],
      done: tid => has('tpReadinessChecks', tid) },
    { id: 'tank',       label: 'Main Tank Internal Checks',      href: '/tank-checks',
      rule: 'A tank check exists',
      writes: [{ table: 'tankChecks' }],
      done: tid => has('tankChecks', tid) },
    { id: 'preerect',   label: 'Pre-Erection Tests & Checks',    href: '/bushingtest',
      rule: 'A bushing test AND a device IR check both exist',
      writes: [{ table: 'bushingTests' }, { table: 'erectionDeviceChecks' }],
      done: tid => has('bushingTests', tid) && has('erectionDeviceChecks', tid) },
    { id: 'erection',   label: 'Erection Log',                   href: '/erectionlog',
      rule: 'An erection log entry exists',
      writes: [{ table: 'erectionLogs' }],
      done: tid => has('erectionLogs', tid) },
    { id: 'vacuum',     label: 'Vacuum Processing',              href: '/vacuumprocessing',
      rule: 'Dry Air Repressurization (the last vacuum step) is logged as PASS or COMPLETED',
      writes: [{ table: 'vacuumLogs' }],
      done: tid => has('vacuumLogs', tid, r => r.processType === 'DRY_AIR_REPRESSURIZE' && (r.status === 'PASS' || r.status === 'COMPLETED')) },
    { id: 'precomm',    label: 'Pre-Commissioning Tests',        href: '/precommtests',
      rule: 'A pre-commissioning test record exists',
      writes: [{ table: 'preCommTests' }],
      done: tid => has('preCommTests', tid) },
    { id: 'commcheck',  label: 'Commissioning Checklist',        href: '/commissioningchecklist',
      rule: 'A commissioning checklist exists',
      writes: [{ table: 'commissioningChecklists' }],
      done: tid => has('commissioningChecklists', tid) },
    { id: 'charging',   label: 'Charging Clearance',             href: '/charging-clearances',
      rule: 'A charging clearance has been ISSUED',
      writes: [{ table: 'chargingClearances' }],
      done: tid => has('chargingClearances', tid, r => r.status === 'ISSUED') },
    { id: 'postcharge', label: 'Post-Charging Checks & HV Tests', href: '/post-charging',
      rule: 'A post-charging check exists',
      writes: [{ table: 'postChargingChecks' }],
      done: tid => has('postChargingChecks', tid) },
    { id: 'postcomm',   label: 'Post-Commissioning Log',         href: '/postcommissioninglog',
      rule: 'A post-commissioning log entry exists',
      writes: [{ table: 'postCommLogs' }],
      done: tid => has('postCommLogs', tid) },
  ];

  function enabled() {
    try { return typeof AdminSettings !== 'undefined' && AdminSettings.feature('sequentialStepLock') === true; }
    catch (e) { return false; }
  }
  function overrides() {
    try { return (AdminSettings.get().stepUnlocks) || {}; } catch (e) { return {}; }
  }
  function stageIndexFor(table, data) {
    return STAGES.findIndex(s => s.writes.some(w => w.table === table && (!w.match || w.match(data || {}))));
  }
  /** Can a NEW record be recorded for step `idx` of transformer `tid`? */
  function isOpen(idx, tid) {
    if (idx <= 0) return true;
    if ((overrides()[tid] || {})[STAGES[idx].id]) return true;
    return STAGES[idx - 1].done(tid);
  }
  /** Per-step state for one transformer: DONE | OPEN | FORCED | LOCKED. */
  function status(tid) {
    const ov = overrides()[tid] || {};
    let prevDone = true;
    return STAGES.map((stage, index) => {
      const done = stage.done(tid);
      const forced = !!ov[stage.id];
      const open = index === 0 || prevDone || forced;
      const state = done ? 'DONE' : (!open ? 'LOCKED' : (forced && !prevDone ? 'FORCED' : 'OPEN'));
      prevDone = done;
      return { stage, index, done, open, forced, override: ov[stage.id] || null, state };
    });
  }
  /** Called by DB.insert. Throws StepLockedError when the lock is on and the previous step is incomplete. */
  function assertAllowed(table, data) {
    if (!data || !data.transformerId || !enabled()) return;
    const idx = stageIndexFor(table, data);
    if (idx <= 0 || isOpen(idx, data.transformerId)) return;
    let tag = data.transformerId;
    try { const t = DB.find('transformers', data.transformerId); if (t && t.tagNumber) tag = t.tagNumber; } catch (e) {}
    const msg = `Step locked — complete “${STAGES[idx - 1].label}” for ${tag} before recording “${STAGES[idx].label}”.`;
    if (typeof toast === 'function') { try { toast(msg, 'warning', 6000); } catch (e) {} }
    throw new StepLockedError(msg, { table, transformerId: data.transformerId, step: STAGES[idx].id, requires: STAGES[idx - 1].id });
  }
  function _stage(id) { return STAGES.find(s => s.id === id) || null; }

  /** Admin: open one step of one transformer without completing the previous one. Reason is mandatory. */
  function forceUnlock(tid, stageId, reason, actorId) {
    const stage = _stage(stageId);
    const why = String(reason || '').trim();
    if (!stage || STAGES.indexOf(stage) === 0) return { ok: false, error: 'Unknown or always-open step' };
    if (!why) return { ok: false, error: 'A reason is required' };
    const all = Object.assign({}, overrides());
    all[tid] = Object.assign({}, all[tid] || {}, { [stageId]: { reason: why, by: actorId || null, at: new Date().toISOString() } });
    AdminSettings.save({ stepUnlocks: all });
    DB.audit(actorId, 'StepSequence', tid, 'GATE_OVERRIDE', { step: stageId, locked: true }, { step: stageId, reason: why });
    return { ok: true };
  }
  /** Admin: remove a force-unlock so the step is gated by the previous step again. */
  function relock(tid, stageId, actorId) {
    const all = Object.assign({}, overrides());
    if (!all[tid] || !all[tid][stageId]) return { ok: false, error: 'Not force-unlocked' };
    const rest = Object.assign({}, all[tid]); delete rest[stageId];
    if (Object.keys(rest).length) all[tid] = rest; else delete all[tid];
    AdminSettings.save({ stepUnlocks: all });
    DB.audit(actorId, 'StepSequence', tid, 'GATE_RELOCK', { step: stageId, locked: false }, { step: stageId, locked: true });
    return { ok: true };
  }

  return { STAGES, enabled, isOpen, status, assertAllowed, forceUnlock, relock };
})();

/* ── Account stores ───────────────────────────────────────────────────────
   The device holds one ACTIVE store (localStorage or IndexedDB, as above) and
   any number of PARKED stores in IndexedDB, one per account that has used it.
   Signing in as somebody else parks the active store and brings back the
   account's own one, so nobody sees, uploads or erases another person's work.

   Order of every change of account, so that a reload at any point is safe:
     1. write the parked copy and read it back           (active store untouched)
     2. replace the active store in one atomic step, only if nobody changed it
     3. drop the parked copy that has just become active
   A crash after 1 or 2 leaves a duplicate parked copy, never a missing one. The
   active store always wins over a parked copy with the same owner. The owner is
   recorded inside the store itself (`_owner`), so it cannot drift from the data. */
const PARK_PREFIX    = 'tfsp_parked:';
const PRE_LIVE       = 'pre-live';
const SERVER_KEY     = 'tfsp_server_account';   // account the server cookie belongs to
const SIDE_OWNER_KEY = 'tfsp_side_owner';
const DEVICE_KEY     = 'tfsp_device_id';
const ADMIN_KEY      = 'tfsp_admin_settings';
/* Per-account state that other modules keep beside the store. */
const SIDE_KEYS      = ['tfsp_last_sync', 'tfsp_notif_seen', 'tfsp_recent_searches', 'tfsp_nav_recent', 'tfsp_nav_pinned'];
const DRAFT_PREFIX   = 'tfsp_draft_';
const VIEW_PREFIXES  = ['tfsp_filter_', 'tfsp_page_'];
const _DEVICE_ONLY   = new Set(['users', 'auditTrail', 'actionQueue', 'notifications', 'errorLog', 'recycleBin', 'sensorReadings']);

const PARK_FLAG      = 'tfsp_has_parked';       // tells "none parked" from "cannot look"

let _generation = 0;   // changes whenever a different store becomes active
let _switching  = 0;   // > 0 from before a sign-in request until its store is ready

/* The device id is part of the server's idempotency key: random, but stable. */
let _deviceIdMem = null;
function _deviceId() {
  const known = _lsGet(DEVICE_KEY) || _deviceIdMem;
  if (known) return known;
  _deviceIdMem = uid();
  _lsSet(DEVICE_KEY, _deviceIdMem);
  return _deviceIdMem;
}
_deviceId();

/** The live account a store belongs to, or null for data from before live sign-in. */
function _ownerOf(store) {
  if (store?._owner?.userId) return store._owner;
  const users = Array.isArray(store?.users) ? store.users : [];
  // Stores written before `_owner` existed: one live user, without a password.
  const live = users.find(u => u?.tenantId) || (users.length === 1 && users[0]?.id && users[0].passwordHash === undefined ? users[0] : null);
  return live ? { tenantId: live.tenantId || null, userId: live.id, email: live.email, role: live.role,
    extraRoles: live.extraRoles || [], assignedTransformerId: live.assignedTransformerId ?? null } : null;
}
function _ownerKey(owner) { return owner ? `acct:${owner.tenantId || '?'}:${owner.userId}` : PRE_LIVE; }

function _emptyStore() {
  const s = buildInitialStore();
  Object.keys(s).forEach(table => { s[table] = []; });
  _migrateStore(s);
  return s;
}

/* Demo rows have random ids but otherwise fixed content, so a row that matches a
   freshly built one apart from its ids is certainly demo data. A demo row that
   was edited no longer matches; it is recognised by its creation time, which is
   a whole minute (records people create carry milliseconds). */
let _demoRows = null;
function _fingerprint(value) {
  const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
  return JSON.stringify(sorted(value)).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '#');
}
function _rowOrigin(table, row) {
  if (row?.createdAt && !/:00\.000Z$/.test(row.createdAt)) return 'real';
  if (!_demoRows) {
    const demo = buildInitialStore();
    _migrateStore(demo);
    _demoRows = new Set(Object.entries(JSON.parse(JSON.stringify(demo)))
      .flatMap(([name, rows]) => rows.map(r => name + _fingerprint(r))));
  }
  return _demoRows.has(table + _fingerprint(row)) ? 'demo' : 'changed';
}
/** True only for the untouched demo dataset, which is not worth keeping. */
function _isPristineDemo(store) {
  return Object.entries(store).every(([table, rows]) => !Array.isArray(rows) || rows.every(r => _rowOrigin(table, r) === 'demo'));
}

function _describeStore(store) {
  const owner = _ownerOf(store);
  let records = 0, entered = 0, lastChange = null;
  Object.entries(store).forEach(([table, rows]) => {
    if (!Array.isArray(rows) || _DEVICE_ONLY.has(table)) return;
    records += rows.length;
    rows.forEach(r => {
      if (!owner && _rowOrigin(table, r) !== 'demo') entered++;
      if (r?.updatedAt && (!lastChange || r.updatedAt > lastChange)) lastChange = r.updatedAt;
    });
  });
  return { kind: owner ? 'account' : PRE_LIVE, tenantId: owner?.tenantId || null, userId: owner?.userId || null,
    label: owner ? owner.email || owner.userId : 'Data from before live sign-in',
    records, entered, lastChange, unsent: (store.actionQueue || []).filter(a => a.status !== 'DONE').length };
}

function _parkingError() {
  return Object.assign(new Error('Sign-in was stopped because the data already on this device could not be stored safely. ' +
    'Nothing was deleted. Free up storage space or leave private browsing, then try again.'), { code: 'PARK_FAILED' });
}

/* Write a store to its parked place and read it back. Data from before live
   sign-in has no account to tell copies apart, so an earlier copy is kept. */
async function _parkRaw(ownerKey, raw, extra = {}) {
  const store = JSON.parse(raw);
  const record = { ..._describeStore(store), ...extra, parkedAt: now(), json: raw };
  let key = PARK_PREFIX + ownerKey;
  await _PrimaryIDB.run('readwrite', kv => {
    kv.get(key).onsuccess = e => {
      const held = e.target.result;
      if (ownerKey === PRE_LIVE && held && held.json !== raw) key += '~' + Date.now();
      kv.put({ ...record, key }, key);
    };
  });
  if ((await _PrimaryIDB.get(key))?.json !== raw) throw new Error('Parked copy does not match');
  _lsSet(PARK_FLAG, '1');
  return key;
}

/* Another tab gave the active store to somebody else. This tab's writes belong
   with its own account, which now lives in the parked copy. */
function _divertWrite(ownerKey, raw) {
  if (ownerKey === PRE_LIVE && _isPristineDemo(JSON.parse(raw))) return Promise.resolve(true);
  return _parkRaw(ownerKey, raw).then(() => true, e => {
    console.error('TFSP: could not keep changes from the previous account', e);
    if (typeof toast === 'function') toast('Failed to save data — export a backup now.', 'danger', 8000);
    return false;
  });
}

window.addEventListener('storage', async e => {
  if (e.key !== OWNER_KEY || !e.newValue || !_storeCache || e.newValue === _activeOwner || _switching) return;
  _generation++;
  try { await _flushStore(); } catch (err) {}
  location.reload();
});

/* When IndexedDB fails to open, boot falls back to localStorage and leaves the
   real store behind. Once it opens again, keep that store as a parked copy. */
async function _rescueStrandedStore() {
  if (_backend !== 'ls') return;
  const raw = await _PrimaryIDB.get(DB_KEY).catch(() => null);
  if (!raw) return;
  let store = null;
  try { store = JSON.parse(raw); } catch (e) {}
  if (!store) await _PrimaryIDB.set(DB_KEY + '_corrupt_' + Date.now(), raw);
  else if (!_isPristineDemo(store)) {
    const key = _ownerKey(_ownerOf(store));
    const held = await _PrimaryIDB.get(PARK_PREFIX + key);
    const active = getStore(), owner = _ownerOf(active);
    if (owner && _ownerKey(owner) === key) {
      // This account kept working without it: bring its unsent changes back.
      const lost = _carryUnsent(store, owner);
      await _parkRaw(`${key}~recovered-${Date.now()}`, raw, { archived: true, carried: lost.actionQueue.length, unsent: 0 });
      Object.entries(lost).forEach(([table, rows]) => {
        const have = new Set((active[table] = active[table] || []).map(r => r.id));
        active[table].push(...rows.filter(r => !have.has(r.id)));
      });
      saveStore(active);
    } else {
      await _parkRaw(held && held.json !== raw ? `${key}~recovered-${Date.now()}` : key, raw);
    }
  }
  await _PrimaryIDB.run('readwrite', kv => { kv.delete(DB_KEY); kv.delete(OWNER_KEY); });
}

/* What storage holds now. The cache may be older: another tab may have been
   working in this store while this one sat on the sign-in screen. */
async function _readActive() {
  getStore();
  await _flushStore();
  await _idbWriteChain;
  if (_lsGet(BACKEND_KEY) === 'idb') _backend = 'idb';
  const disk = (_backend === 'idb' ? await _PrimaryIDB.get(DB_KEY) : _lsGet(DB_KEY)) ?? null;
  if (disk && !_persistFailed) {
    try { return { disk, raw: disk, store: JSON.parse(disk) }; } catch (e) {}
  }
  const raw = JSON.stringify(_storeCache);
  return { disk, raw, store: JSON.parse(raw) };
}

/* Replace the active store if it is still `disk`. `commit` runs together with
   the write. Returns false when another tab changed the store meanwhile. */
async function _swapActive(disk, json, ownerKey, commit) {
  if (_backend === 'ls') {
    if (_lsGet(DB_KEY) !== disk) return false;
    if (json.length <= IDB_SWITCH_BYTES) {
      const held = _lsGet(OWNER_KEY);
      if (_lsSet(OWNER_KEY, ownerKey) && _lsSet(DB_KEY, json)) { commit(); return true; }
      if (held) _lsSet(OWNER_KEY, held); else _lsRemove(OWNER_KEY);
    }
    await _PrimaryIDB.putActive(json, ownerKey, { force: true });
    if (_lsGet(DB_KEY) !== disk || !_lsSet(BACKEND_KEY, 'idb')) {
      await _PrimaryIDB.run('readwrite', kv => { kv.delete(DB_KEY); kv.delete(OWNER_KEY); });
      if (_lsGet(DB_KEY) !== disk) return false;
      throw new Error('Storage backend could not be switched');
    }
    _backend = 'idb';
    commit();
    _lsRemove(DB_KEY);
    _lsSet(OWNER_KEY, ownerKey);
    return true;
  }
  if (await _PrimaryIDB.putActive(json, ownerKey, { force: true, expect: disk }) !== 'ok') return false;
  commit();
  _lsSet(OWNER_KEY, ownerKey);
  return true;
}

/* ── Per-account state beside the store ── */
function _sessionKeys(prefixes) {
  try { return Object.keys(sessionStorage).filter(k => prefixes.some(p => k.startsWith(p))); } catch (e) { return []; }
}
function _captureSide(ownerKey) {
  const holder = _lsGet(SIDE_OWNER_KEY);
  if (holder && holder !== ownerKey) return null;
  const side = { local: {}, drafts: {} };
  SIDE_KEYS.forEach(k => { const v = _lsGet(k); if (v !== null) side.local[k] = v; });
  _sessionKeys([DRAFT_PREFIX]).forEach(k => { side.drafts[k] = sessionStorage.getItem(k); });
  return side;
}
function _applySide(ownerKey, side, adopt) {
  const holder = _lsGet(SIDE_OWNER_KEY);
  if (holder === ownerKey || (!holder && adopt)) { _lsSet(SIDE_OWNER_KEY, ownerKey); return; }
  SIDE_KEYS.forEach(_lsRemove);
  _sessionKeys([DRAFT_PREFIX, ...VIEW_PREFIXES]).forEach(k => sessionStorage.removeItem(k));
  Object.entries(side?.local || {}).forEach(([k, v]) => _lsSet(k, v));
  try { Object.entries(side?.drafts || {}).forEach(([k, v]) => sessionStorage.setItem(k, v)); } catch (e) {}
  _lsSet(SIDE_OWNER_KEY, ownerKey);
}
/* Admin settings apply to everyone on the device, but not across organizations. */
function _swapAdminSettings(from, to) {
  if (!from?.tenantId || from.tenantId === to.tenantId) return;
  const current = _lsGet(ADMIN_KEY);
  if (current !== null && !_lsSet(`${ADMIN_KEY}@${from.tenantId}`, current)) return;
  const own = _lsGet(`${ADMIN_KEY}@${to.tenantId}`);
  if (own === null) _lsRemove(ADMIN_KEY); else _lsSet(ADMIN_KEY, own);
}

/* ── Changing account ── */
function _liveOwner(user) {
  return { tenantId: user.tenant?.id || null, tenantName: user.tenant?.name || null, userId: user.id, email: user.email,
    role: user.role, extraRoles: user.extra_roles || [], assignedTransformerId: user.assigned_transformer_id ?? null };
}
const _rolesOf = owner => [owner.role, ...(owner.extraRoles || [])].filter(Boolean);
function _scopeNarrowed(before, after) {
  const roles = _rolesOf(after);
  return (before.assignedTransformerId ?? null) !== after.assignedTransformerId ||
    (!roles.includes('ADMIN') && _rolesOf(before).some(r => !roles.includes(r)));
}

/* New store after access was narrowed: unsent work travels, together with the
   rows it concerns where the account may still see them. The rest is re-pulled. */
function _carryUnsent(store, owner) {
  const next = _emptyStore();
  next.actionQueue = (store.actionQueue || []).filter(a => a.status !== 'DONE');
  const limited = _rolesOf(owner).every(r => r === 'CUSTOMER_REP');
  next.actionQueue.forEach(a => {
    const row = (store[a.type] || []).find(r => r.id === a.payload?.id);
    if (!row || !Array.isArray(next[a.type]) || next[a.type].some(r => r.id === row.id)) return;
    const own = ['INSERT', 'CREATE'].includes(String(a.operation).toUpperCase());
    const assigned = owner.assignedTransformerId &&
      (a.type === 'transformers' ? row.id : row.transformerId) === owner.assignedTransformerId;
    if (!limited || own || assigned) next[a.type].push(row);
  });
  return next;
}

/* Work cut off by a sign-out or a lost connection goes back in line. The
   operation id is unchanged, so the server ignores anything it already has.
   Rejections and conflicts are left for the person to look at. */
function _requeueInterrupted(store) {
  (store.actionQueue || []).forEach(a => {
    const cutOff = a.status === 'PROCESSING' || (a.status === 'FAILED' && !a.serverRejected &&
      /^(ACCOUNT_CHANGED|NETWORK|NO_SERVER_ACK|UNAUTHENTICATED|Failed to fetch|Load failed|NetworkError|Server sync unavailable|API 5\d\d|The signed-in account changed)/i.test(a.errorMessage || ''));
    if (cutOff) { a.status = 'PENDING'; a.errorMessage = null; }
  });
}

function _stampOwner(store, owner, user) {
  store._owner = owner;
  store.users = [{ id: user.id, email: user.email, fullName: user.display_name || user.email,
    tenantId: owner.tenantId, role: owner.role, extraRoles: owner.extraRoles,
    assignedTransformerId: owner.assignedTransformerId, isActive: true, createdAt: now(), updatedAt: now() }];
}

async function _loadParked(ownerKey) {
  const held = await _PrimaryIDB.get(PARK_PREFIX + ownerKey);
  if (!held) return null;
  let store = null;
  try { store = JSON.parse(held.json); } catch (e) {}
  if (store && _ownerKey(_ownerOf(store)) === ownerKey) return { store, side: held.side, key: held.key };
  // Unreadable: keep it out of the way of the next parked copy, and say so.
  await _PrimaryIDB.run('readwrite', kv => { kv.put(held, `tfsp_parked_corrupt:${ownerKey}:${Date.now()}`); kv.delete(PARK_PREFIX + ownerKey); });
  _loadFault = 'CORRUPT';
  return null;
}

async function _activateAccount(user) {
  const target = _liveOwner(user), targetKey = _ownerKey(target);
  try {
    await _rescueStrandedStore();
    for (let attempt = 0; attempt < 5; attempt++) {
      const { disk, raw, store } = await _readActive();
      const owner = _ownerOf(store), ownerKey = _ownerKey(owner);
      const same = !!owner && owner.userId === target.userId && (!owner.tenantId || owner.tenantId === target.tenantId);
      const narrowed = same && _scopeNarrowed(owner, target);
      let next = store, side = null, usedKey = null;
      if (narrowed) {
        next = _carryUnsent(store, target);
        await _parkRaw(`${ownerKey}~scope-${Date.now()}`, raw, { archived: true, carried: next.actionQueue.length, unsent: 0 });
      } else if (!same) {
        // Untouched demo data needs no copy, so a new device can always be used.
        if (owner || !_isPristineDemo(store)) await _parkRaw(ownerKey, raw, { side: _captureSide(ownerKey) });
        const own = await _loadParked(targetKey)
          .then(found => found || _loadParked(`acct:?:${target.userId}`))
          .catch(e => { if (owner || _lsGet(PARK_FLAG) || _loadFault) throw e; return null; });
        next = own?.store || _emptyStore();
        side = own?.side;
        usedKey = own?.key;
        const before = own && _ownerOf(next);
        if (before && _scopeNarrowed(before, target)) {
          const full = JSON.stringify(next);
          next = _carryUnsent(next, target);
          await _parkRaw(`${targetKey}~scope-${Date.now()}`, full, { archived: true, carried: next.actionQueue.length, unsent: 0 });
        }
      }
      _migrateStore(next);
      // More access than before: earlier pulls skipped rows that are now visible.
      const before = _ownerOf(next);
      if (before && _rolesOf(target).some(r => !_rolesOf(before).includes(r))) delete next._sync;
      _requeueInterrupted(next);
      _stampOwner(next, target, user);
      const swapped = await _swapActive(disk, JSON.stringify(next), targetKey, () => {
        if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
        // A late change by the previous account goes to its parked copy.
        if (_dirty && !same) _divertWrite(ownerKey, JSON.stringify(_storeCache));
        _dirty = false;
        _persistFailed = false;
        _storeCache = next;
        _migrationsDone = true;
        _activeOwner = targetKey;
        if (!same || narrowed) { _undo.stack.length = 0; _generation++; }
        if (!same) _swapAdminSettings(owner, target);
        _applySide(targetKey, side, same);
      });
      if (!swapped) continue;
      if (usedKey) await _PrimaryIDB.remove(usedKey).catch(() => {});
      return next.users[0];
    }
    throw new Error('The store kept changing in another tab');
  } catch (e) {
    console.error('TFSP: account change stopped', e);
    throw _parkingError();
  }
}

/* One change of account at a time, across tabs where the browser supports it. */
let _switchChain = Promise.resolve();
function _withSwitchLock(fn) {
  const locks = typeof navigator !== 'undefined' && navigator.locks;
  const run = _switchChain.then(() => locks ? locks.request('tfsp-account-switch', fn) : fn());
  _switchChain = run.catch(() => {});
  return run;
}

/* ── Parked stores: listing, copies, import ───────────────────────────────── */
function _withoutPasswords(v) {
  if (Array.isArray(v)) return v.map(_withoutPasswords);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !/^password(hash)?$/i.test(k)).map(([k, x]) => [k, _withoutPasswords(x)]));
}

const ParkedStores = {
  /** Every parked store except a leftover copy of the active one. Never returns contents. */
  async list() {
    const mine = _ownerOf(getStore());
    const held = await _PrimaryIDB.run('readonly', (kv, done) => {
      kv.getAll(IDBKeyRange.bound(PARK_PREFIX, PARK_PREFIX + '\uffff')).onsuccess = e => done(e.target.result);
    });
    return held.filter(p => p.kind === PRE_LIVE || p.key !== PARK_PREFIX + _activeOwner)
      .map(({ json, side, ...p }) => ({ ...p, bytes: json.length, mine: !!mine && p.userId === mine.userId,
        sameTenant: !!mine?.tenantId && p.tenantId === mine.tenantId }))
      .sort((a, b) => b.parkedAt.localeCompare(a.parkedAt));
  },

  /* Contents are for administrators of the same organization, or for data that
     has no organization yet. */
  async _open(key) {
    const me = _ownerOf(getStore());
    const held = await _PrimaryIDB.get(key);
    if (!held) throw new Error('This copy is no longer on the device');
    if (me?.role !== 'ADMIN' || (held.kind !== PRE_LIVE && held.tenantId !== me.tenantId)) throw new Error('This copy belongs to another organization');
    return { held, store: JSON.parse(held.json) };
  },

  /** A readable copy without password hashes. */
  async copy(key) { return _withoutPasswords((await ParkedStores._open(key)).store); },

  async remove(key) {
    if (!key.startsWith(PARK_PREFIX) || _ownerOf(getStore())?.role !== 'ADMIN') throw new Error('Not allowed');
    await _PrimaryIDB.remove(key);
  },

  /** What an import would bring in: rows per table, split by origin. */
  async preview(key) {
    const { held, store } = await ParkedStores._open(key);
    if (held.kind !== PRE_LIVE) throw new Error('Only data from before live sign-in can be imported');
    const synced = typeof RecordRegistry !== 'undefined' ? RecordRegistry : store;
    // Parents first, so the server knows a project before its transformers.
    const first = ['projects', 'transformers', 'workOrders', 'commissioningSteps', 'checklistItems'];
    const names = [...first, ...Object.keys(store).filter(t => !first.includes(t))]
      .filter(t => Array.isArray(store[t]) && !_DEVICE_ONLY.has(t) && t in synced);
    const active = getStore();
    const tables = names.map(table => {
      const out = { table, real: [], changed: [], demo: 0, present: 0 };
      const have = new Set((active[table] || []).map(r => r.id));
      store[table].forEach(row => {
        const origin = _rowOrigin(table, row);
        if (origin === 'demo') out.demo++;
        else if (have.has(row.id)) out.present++;
        else out[origin].push(row);
      });
      return out;
    }).filter(t => t.real.length || t.changed.length || t.demo || t.present);
    return { held, store, tables };
  },

  /**
   * Add records from before live sign-in to the signed-in account and queue each
   * one as a new operation. The parked copy stays until it is deleted.
   * A record whose project, transformer, work order or step is not coming along
   * (demo data, usually) is left behind: the server could not place it.
   */
  async importPreLive(key, { tables, includeChanged = false } = {}) {
    const generation = _generation;
    const { held, store, tables: found } = await ParkedStores.preview(key);
    if (generation !== _generation) throw new Error('The signed-in account changed');
    const active = getStore();
    let chosen = found.filter(t => !tables || tables.includes(t.table))
      .flatMap(t => [...t.real, ...(includeChanged ? t.changed : [])].map(row => ({ table: t.table, row })));
    const asked = chosen.length;
    const parents = { projectId: 'projects', transformerId: 'transformers', workOrderId: 'workOrders', stepId: 'commissioningSteps' };
    for (let before = -1; before !== chosen.length;) {
      before = chosen.length;
      const coming = new Set(chosen.map(c => c.row.id));
      chosen = chosen.filter(({ row }) => Object.entries(parents).every(([field, table]) =>
        !row[field] || coming.has(row[field]) || (active[table] || []).some(r => r.id === row[field]) ||
        !(store[table] || []).some(r => r.id === row[field])));
    }
    // The person's own earlier local account becomes their live one.
    const me = _ownerOf(active);
    const mine = new Set((store.users || []).filter(u => u.email && u.email.toLowerCase() === String(me.email).toLowerCase()).map(u => u.id));
    const adopt = v => typeof v === 'string' ? (mine.has(v) ? me.userId : v) : Array.isArray(v) ? v.map(adopt)
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, adopt(x)])) : v;
    let imported = 0;
    chosen.forEach(({ table, row }) => {
      const { serverVersion, ...record } = adopt(row);
      if (DB.restore(table, record)) imported++;
    });
    await _flushStore();
    if (!_persistFailed) {
      const { json, ...meta } = held;
      await _PrimaryIDB.run('readwrite', kv => { kv.put({ ...meta, importedAt: now(), importedBy: me.email, json }, key); }).catch(() => {});
    }
    return { imported, leftBehind: asked - chosen.length };
  },

  /** What to tell the person who just signed in, without naming anybody. */
  async notices() {
    const parked = await ParkedStores.list();
    const waiting = parked.filter(p => p.kind !== PRE_LIVE && p.unsent > 0);
    const out = [];
    if (waiting.some(p => !p.mine)) out.push('Unsent changes from another account are kept on this device and will upload when they sign in.');
    if (waiting.some(p => p.mine)) out.push('Some of your earlier unsent changes are kept on this device and were not uploaded. An administrator can find them in the Admin Panel under Data Management.');
    if (parked.some(p => p.kind === PRE_LIVE && p.entered > 0 && !p.importedAt)) {
      out.push('Records entered before live sign-in are kept on this device. An administrator can import them in the Admin Panel under Data Management.');
    }
    return out;
  },
};

/* ── Generic CRUD ─────────────────────────────────────────────────────── */
const DB = {
  /** 'CORRUPT' | 'BACKEND_SWITCH' | null — see loadStore(). */
  loadFault()         { return loadFault(); },
  all(table)          { return getStore()[table] || []; },
  find(table, id)     { return DB.all(table).find(r => r.id === id) || null; },
  filter(table, pred) { return DB.all(table).filter(pred); },

  insert(table, data) {
    StepSequence.assertAllowed(table, data);   // no-op unless Admin Panel → Step Sequence is ON
    const s = getStore();
    if (!s[table]) s[table] = [];
    const rec = { id: uid(), createdAt: now(), updatedAt: now(), ...data };
    s[table].push(rec);
    _journal({ op: 'INSERT', table, id: rec.id });
    saveStore(s);
    _fireMutation('INSERT', table, rec.id, rec);
    return rec;
  },

  update(table, id, patch) {
    const s = getStore();
    const idx = (s[table] || []).findIndex(r => r.id === id);
    if (idx === -1) return null;
    _journal({ op: 'UPDATE', table, id, before: JSON.parse(JSON.stringify(s[table][idx])) });
    s[table][idx] = { ...s[table][idx], ...patch, updatedAt: now() };
    saveStore(s);
    _fireMutation('UPDATE', table, id, patch);
    return s[table][idx];
  },

  delete(table, id) {
    const s = getStore();
    const victim = (s[table] || []).find(r => r.id === id);
    if (!victim) return false;
    _binCapture(s, table, victim);
    _journal({ op: 'DELETE', table, id, before: JSON.parse(JSON.stringify(victim)) });
    s[table] = s[table].filter(r => r.id !== id);
    saveStore(s);
    _fireMutation('DELETE', table, id, victim);
    return true;
  },

  /* ── Undo (v3) ──────────────────────────────────────────────────────── */
  undoCount() { return _undo.stack.length; },

  /** Reverse the most recent mutation. Returns a description, or null. */
  undoLast() {
    const e = _undo.stack.pop();
    if (!e) return null;
    _undo.suspended = true;
    try {
      const s = getStore();
      if (e.op === 'INSERT') {
        s[e.table] = (s[e.table] || []).filter(r => r.id !== e.id);
        saveStore(s);
        _fireMutation('DELETE', e.table, e.id, null);
        return `Removed new record from ${e.table}`;
      }
      if (e.op === 'UPDATE') {
        const idx = (s[e.table] || []).findIndex(r => r.id === e.id);
        // Fields the change added: the server only drops them when they are sent as empty.
        if (idx !== -1) Object.keys(s[e.table][idx]).forEach(k => { if (!(k in e.before) && k !== 'serverVersion') e.before[k] = undefined; });
        if (idx !== -1) { s[e.table][idx] = e.before; saveStore(s); _fireMutation('UPDATE', e.table, e.id, e.before); }
        return `Reverted change in ${e.table}`;
      }
      if (e.op === 'DELETE') {
        if (!s[e.table]) s[e.table] = [];
        if (!s[e.table].some(r => r.id === e.id)) s[e.table].push(e.before);
        // Drop the matching recycle-bin entry so it isn't restorable twice.
        s.recycleBin = (s.recycleBin || []).filter(b => !(b.table === e.table && b.record && b.record.id === e.id));
        saveStore(s);
        _fireMutation('INSERT', e.table, e.id, e.before);
        return `Restored deleted record to ${e.table}`;
      }
      return null;
    } finally { _undo.suspended = false; }
  },

  /* ── Recycle bin API (v3) ───────────────────────────────────────────── */
  binAll() { return [...(getStore().recycleBin || [])].reverse(); },

  binRestore(binId) {
    const s = getStore();
    const entry = (s.recycleBin || []).find(b => b.id === binId);
    if (!entry) return false;
    if (!s[entry.table]) s[entry.table] = [];
    if (!s[entry.table].some(r => r.id === entry.record.id)) s[entry.table].push(entry.record);
    s.recycleBin = s.recycleBin.filter(b => b.id !== binId);
    saveStore(s);
    _fireMutation('INSERT', entry.table, entry.record.id, entry.record);
    return true;
  },

  binPurge(binId = null) {
    const s = getStore();
    s.recycleBin = binId ? (s.recycleBin || []).filter(b => b.id !== binId) : [];
    saveStore(s);
  },

  /* ── Storage stats (v3) ─────────────────────────────────────────────── */
  stats() {
    const s = getStore();
    const tables = DB._tableNames().map(t => ({
      table: t,
      count: s[t].length,
      bytes: (() => { try { return JSON.stringify(s[t]).length; } catch(e) { return 0; } })(),
    })).sort((a, b) => b.bytes - a.bytes);
    return {
      tables,
      totalRecords: tables.reduce((n, t) => n + t.count, 0),
      totalBytes:   tables.reduce((n, t) => n + t.bytes, 0),
    };
  },

  /** Force the debounced write to disk immediately (used before exports).
      Returns a promise on the IndexedDB backend; undefined on localStorage. */
  flush() { return _flushStore(); },

  /** v4: resolves once the store is loaded from the active backend. */
  ready() { return _readyPromise; },

  /** v4: which persistence backend is active — 'ls' or 'idb'. */
  backend() { return _backend; },

  /**
   * Re-insert a previously deleted record preserving its original id and
   * timestamps. Used by Undo.offer() toasts; no-op if an id collision occurs.
   */
  restore(table, record) {
    if (!record || !record.id) return null;
    const s = getStore();
    if (!s[table]) s[table] = [];
    if (s[table].some(r => r.id === record.id)) return null;
    s[table].push(record);
    saveStore(s);
    _fireMutation('INSERT', table, record.id, record);
    return record;
  },

  /* Audit trail helper */
  audit(actorId, entityType, entityId, action, prev, next) {
    DB.insert('auditTrail', {
      entityType, entityId, action, actorId,
      previousState: prev || null,
      newState: next || null,
      ipAddress: '127.0.0.1',
      occurredAt: now(),
    });
  },

  /* ── Admin data management helpers ─────────────────────────────────── */
  /** Return the raw store object (for export). */
  _getRaw() { _flushStore(); return getStore(); },

  /** Overwrite the entire store (for import). Caller reloads the page.
      v4: async-safe — returns a promise that resolves once the new store has
      been committed to the active backend (await it before location.reload). */
  _setRaw(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data) ||
        !Array.isArray(data.users) || data.users.length === 0 || !Array.isArray(data.projects)) {
      throw new Error('Not a valid Transformer FSP database (missing users/projects tables)');
    }
    // On a live account only the records are replaced. The account stays, and a
    // queue exported by somebody else is not sent in this person's name.
    const current = loadStore(), owner = _ownerOf(current);
    if (owner) {
      const own = _ownerKey(owner) === _ownerKey(_ownerOf(data));
      data = { ...data, users: current.users, _owner: owner, actionQueue: own && data.actionQueue || [] };
      delete data._sync;
    }
    if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
    _activeOwner = _ownerKey(_ownerOf(data));
    if (_backend === 'ls') _lsSet(OWNER_KEY, _activeOwner);
    _undo.stack.length = 0;      // would undo changes to records that are gone
    _storeCache = data;
    _migrationsDone = false;     // re-run forward migrations on imported data
    _dirty = true;
    if (_backend === 'idb') {
      _dirty = false;
      return _persistToIDBResult(JSON.stringify(data), true).then(() => undefined);
    }
    return Promise.resolve(_flushStore());
  },

  /** v4: wipe the active store from every backend (factory reset).
      Resolves when both localStorage and IndexedDB copies are gone. Work that
      other accounts have parked on this device is not touched. */
  async _wipe() {
    const mine = PARK_PREFIX + _activeOwner;
    if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
    _dirty = false;
    await _idbWriteChain;        // a write still under way would bring it back
    _storeCache = null;
    _migrationsDone = false;
    _undo.stack.length = 0;
    _generation++;
    [DB_KEY, BACKEND_KEY, OWNER_KEY, SIDE_OWNER_KEY, ...SIDE_KEYS].forEach(_lsRemove);
    _backend = 'ls';
    try {
      await _PrimaryIDB.run('readwrite', kv => {
        kv.delete(DB_KEY);
        kv.delete(OWNER_KEY);
        if (mine !== PARK_PREFIX + PRE_LIVE) kv.delete(mine);   // leftover copy of the same store
      });
    } catch(e) {}
  },

  /**
   * Clear only transactional tables, keeping users, projects & transformers.
   * @param {string[]} tableNames — array of table names to wipe
   */
  _clearTables(tableNames) {
    const s = getStore();
    tableNames.forEach(t => { if (t in s) s[t] = []; });
    saveStore(s);
  },

  /**
   * Make the signed-in live account's own store the active one, parking whatever
   * store was active before. Resolves with the local user row; rejects, with
   * everything as it was, when the previous store could not be parked.
   */
  async _useLiveUser(user) {
    if (!user?.id) throw new Error('Sign-in returned no account.');
    await _readyPromise;
    _switching++;
    try { return await _withSwitchLock(() => _activateAccount(user)); }
    finally { _switching--; }
  },

  /** Hold all sync traffic while a sign-in is under way. Call the returned function to release it. */
  _holdSync() {
    let held = true;
    _switching++;
    return () => { if (held) { held = false; _switching--; } };
  },

  /** Remember which account the server cookie belongs to (null after sign-out). */
  _setServerAccount(user) {
    if (user) _lsSet(SERVER_KEY, _ownerKey(_liveOwner(user))); else _lsRemove(SERVER_KEY);
  },

  /**
   * Guard for anything that talks to the server and awaits. Take a token before
   * the first await and pass it to assertAccount() after each one; it throws an
   * error with code ACCOUNT_CHANGED once the active store or the server session
   * is no longer the same person's.
   */
  accountToken() { getStore(); return _generation; },
  accountReady(token = _generation) {
    const server = _lsGet(SERVER_KEY);
    return !_switching && token === _generation && (!server || server === _ownerKey(_ownerOf(getStore())));
  },
  assertAccount(token) {
    if (!DB.accountReady(token)) throw Object.assign(new Error('The signed-in account changed'), { code: 'ACCOUNT_CHANGED' });
  },

  /** Sync bookkeeping (for example a pull cursor) that must travel with the store. */
  syncState(key)          { return getStore()._sync?.[key] ?? null; },
  setSyncState(key, value) { const s = getStore(); s._sync = { ...s._sync, [key]: value }; saveStore(s); },

  /** Random id of this browser, part of the server's idempotency key. */
  deviceId() { return _deviceId(); },

  /** Apply an acknowledged server row without creating an outgoing mutation. */
  _applyServerRecord(table, record, version) {
    if (!record?.id || !Array.isArray(getStore()[table])) return false;
    const s = getStore();
    const idx = s[table].findIndex(row => row.id === record.id);
    // Server concurrency metadata must not overwrite a document's business
    // revision (also called `version` in the field specification).
    const next = { ...(idx < 0 ? {} : s[table][idx]), ...record, serverVersion: version };
    if (idx < 0) s[table].push(next); else s[table][idx] = next;
    saveStore(s);
    return true;
  },

  /** Apply a server tombstone without enqueueing a second delete operation. */
  _applyServerDelete(table, id, version) {
    if (!id || !Array.isArray(getStore()[table])) return false;
    const s = getStore();
    const idx = s[table].findIndex(row => row.id === id);
    if (idx < 0) return false;
    s[table].splice(idx, 1);
    saveStore(s);
    return true;
  },

  /** Return list of all table names in the store. */
  _tableNames() { return Object.entries(getStore()).filter(([, rows]) => Array.isArray(rows)).map(([t]) => t); },
};

/* ── Domain helpers ───────────────────────────────────────────────────── */
const Projects = {
  all()          { return DB.all('projects').sort((a,b) => b.createdAt.localeCompare(a.createdAt)); },
  find(id)       { return DB.find('projects', id); },
  create(data, actorId) {
    const p = DB.insert('projects', { ...data, status: data.status || 'DRAFT' });
    DB.audit(actorId, 'Project', p.id, 'CREATE', null, p);
    return p;
  },
  update(id, patch, actorId) {
    const prev = DB.find('projects', id);
    const p = DB.update('projects', id, patch);
    DB.audit(actorId, 'Project', id, 'UPDATE', prev, p);
    return p;
  },
  delete(id, actorId) {
    const prev = DB.find('projects', id);
    DB.audit(actorId, 'Project', id, 'DELETE', prev, null);
    return DB.delete('projects', id);
  },
};

const Transformers = {
  all()                { return DB.all('transformers'); },
  find(id)             { return DB.find('transformers', id); },
  byProject(projectId) { return DB.filter('transformers', t => t.projectId === projectId); },
  create(data, actorId) {
    const t = DB.insert('transformers', { ...data, status: data.status || 'IN_TRANSIT' });
    DB.audit(actorId, 'Transformer', t.id, 'CREATE', null, t);
    return t;
  },
  update(id, patch, actorId) {
    const prev = DB.find('transformers', id);
    const t = DB.update('transformers', id, patch);
    DB.audit(actorId, 'Transformer', id, 'UPDATE', prev, t);
    return t;
  },
  delete(id, actorId) {
    const prev = DB.find('transformers', id);
    DB.audit(actorId, 'Transformer', id, 'DELETE', prev, null);
    return DB.delete('transformers', id);
  },
};

const WorkOrders = {
  all()                    { return DB.all('workOrders'); },
  find(id)                 { return DB.find('workOrders', id); },
  byTransformer(tId)       { return DB.filter('workOrders', w => w.transformerId === tId); },
  create(data, actorId) {
    const wo = DB.insert('workOrders', { ...data, status: data.status || 'DRAFT' });
    DB.audit(actorId, 'WorkOrder', wo.id, 'CREATE', null, wo);
    return wo;
  },
  update(id, patch, actorId) {
    const prev = DB.find('workOrders', id);
    const wo = DB.update('workOrders', id, patch);
    DB.audit(actorId, 'WorkOrder', id, 'UPDATE', prev, wo);
    return wo;
  },
  delete(id, actorId) {
    const prev = DB.find('workOrders', id);
    DB.audit(actorId, 'WorkOrder', id, 'DELETE', prev, null);
    return DB.delete('workOrders', id);
  },
};

const CommissioningSteps = {
  all()              { return DB.all('commissioningSteps'); },
  find(id)           { return DB.find('commissioningSteps', id); },
  byWorkOrder(woId)  { return DB.filter('commissioningSteps', s => s.workOrderId === woId)
                              .sort((a,b) => a.sequence - b.sequence); },
  create(data, actorId) {
    const s = DB.insert('commissioningSteps', { ...data, status: data.status || 'PENDING' });
    DB.audit(actorId, 'CommissioningStep', s.id, 'CREATE', null, s);
    return s;
  },
  update(id, patch, actorId) {
    const prev = DB.find('commissioningSteps', id);
    const s = DB.update('commissioningSteps', id, patch);
    DB.audit(actorId, 'CommissioningStep', id, 'UPDATE', prev, s);
    return s;
  },
};

const TestRecords = {
  all()          { return DB.all('testRecords'); },
  find(id)       { return DB.find('testRecords', id); },
  byStep(stepId) { return DB.filter('testRecords', r => r.stepId === stepId)
                          .sort((a,b) => b.conductedAt.localeCompare(a.conductedAt)); },
  create(data, actorId) {
    const r = DB.insert('testRecords', data);
    DB.audit(actorId, 'TestRecord', r.id, 'CREATE', null, r);
    return r;
  },
};

const ChecklistItems = {
  byStep(stepId) { return DB.filter('checklistItems', c => c.stepId === stepId); },
  update(id, patch, actorId) {
    const prev = DB.find('checklistItems', id);
    const c = DB.update('checklistItems', id, patch);
    DB.audit(actorId, 'ChecklistItem', id, 'UPDATE', prev, c);
    return c;
  },
};

function _scrubUser(u) {
  return u && u.passwordHash !== undefined ? { ...u, passwordHash: '[redacted]' } : u;
}

const Users = {
  all()        { return DB.all('users'); },
  find(id)     { return DB.find('users', id); },
  byEmail(e)   { return DB.filter('users', u => u.email === e)[0] || null; },
  create(data, actorId) {
    const u = DB.insert('users', { ...data, isActive: true });
    if (actorId) DB.audit(actorId, 'User', u.id, 'CREATE', null, _scrubUser(u));
    return u;
  },
  update(id, patch, actorId) {
    const prev = DB.find('users', id);
    const u = DB.update('users', id, patch);
    if (actorId) DB.audit(actorId, 'User', id, 'UPDATE', _scrubUser(prev), _scrubUser(u));
    return u;
  },
  delete(id, actorId) {
    const prev = DB.find('users', id);
    if (actorId) DB.audit(actorId, 'User', id, 'DELETE', _scrubUser(prev), null);
    return DB.delete('users', id);
  },
};

const AuditTrail = {
  all()   { return DB.all('auditTrail').sort((a,b) => b.occurredAt.localeCompare(a.occurredAt)); },
  byEntity(type, id) {
    return DB.filter('auditTrail', r => r.entityType === type && r.entityId === id)
             .sort((a,b) => b.occurredAt.localeCompare(a.occurredAt));
  },
};

const DGAReadings = {
  all()              { return DB.all('dgaReadings'); },
  byTransformer(tId) { return DB.filter('dgaReadings', r => r.transformerId === tId)
                               .sort((a,b) => b.sampledAt.localeCompare(a.sampledAt)); },
  create(data, actorId) {
    const r = DB.insert('dgaReadings', data);
    DB.audit(actorId, 'DGAReading', r.id, 'CREATE', null, r);
    return r;
  },
};

const PermitsToWork = {
  all()          { return DB.all('permitsToWork'); },
  find(id)       { return DB.find('permitsToWork', id); },
  byWorkOrder(woId) { return DB.filter('permitsToWork', p => p.workOrderId === woId); },
  create(data, actorId) {
    const p = DB.insert('permitsToWork', { ...data, status: data.status || 'DRAFT' });
    DB.audit(actorId, 'PermitToWork', p.id, 'CREATE', null, p);
    return p;
  },
  update(id, patch, actorId) {
    const prev = DB.find('permitsToWork', id);
    const p = DB.update('permitsToWork', id, patch);
    DB.audit(actorId, 'PermitToWork', id, 'UPDATE', prev, p);
    return p;
  },
};

/* ── Activity Sequence Validation Engine ─────────────────────────────────
 *
 * Defines prerequisites between pre-commissioning test types and checks
 * whether a given test can be performed on a transformer.
 *
 * Each rule has:
 *   testType  — the test being attempted
 *   requires  — array of test types that must already be PASS/MARGINAL
 *   soft      — if true, emit a warning but do not block; if false, block
 *
 * Usage:
 *   const { blocked, missing, warnings } = SequenceValidator.check(txId, 'CONDENSER_BUSHING');
 * ─────────────────────────────────────────────────────────────────────── */
const SequenceValidator = {

  RULES: [
    /* Insulation baseline must precede advanced insulation tests */
    { testType: 'TAN_DELTA_WINDING',     requires: ['IR_PI_WINDING'],               soft: false },
    { testType: 'TAN_DELTA_BUSHING',     requires: ['IR_PI_WINDING'],               soft: false },

    /* Pre-erection bushing procedure chain */
    { testType: 'CONDENSER_BUSHING',     requires: ['BUSHING_PRE_ERECT'],           soft: false },
    { testType: 'BUSHING_CAP_TANDELTA',  requires: ['BUSHING_PRE_ERECT'],           soft: false },

    /* CT procedure chain */
    { testType: 'CT_TEST_FORMAT',        requires: ['PRE_ERECTION_CT_BUSHING'],     soft: true  },
    { testType: 'CT_PHASE_INJECTION',    requires: ['CT_TEST_FORMAT'],              soft: true  },
    { testType: 'CT_FULL_PROCEDURE',     requires: ['CT_TEST_FORMAT'],              soft: true  },

    /* Oil sampling should precede accessories inspection */
    { testType: 'PRE_ERECT_ACCESSORIES', requires: ['OIL_PREFILT_SAMPLING'],        soft: true  },

    /* SFRA baseline should exist before ratio/impedance tests */
    { testType: 'TURN_RATIO',            requires: ['IR_PI_WINDING'],              soft: true  },
    { testType: 'SHORT_CIRCUIT_IMP',     requires: ['WINDING_RESISTANCE'],         soft: true  },
  ],

  /* Human-readable labels for test types (used in warning messages) */
  _LABELS: {
    IR_PI_WINDING:          'IR & PI — Winding (5 kV)',
    TAN_DELTA_WINDING:      'Tan Delta — Winding',
    TAN_DELTA_BUSHING:      'Tan Delta — Bushing',
    WINDING_RESISTANCE:     'Winding Resistance',
    BUSHING_PRE_ERECT:      'Bushing Pre-Erection Test',
    PRE_ERECTION_CT_BUSHING:'Pre-Erection CT & Bushing',
    CT_TEST_FORMAT:         "CT's Test Format",
    OIL_PREFILT_SAMPLING:   'Oil Pre-Filtration Sampling',
  },

  /**
   * Check whether a test type can proceed for a given transformer.
   *
   * @param {string} transformerId
   * @param {string} testType
   * @returns {{ blocked: boolean, missing: string[], warnings: string[] }}
   *
   * `blocked`  — hard block (mandatory prerequisite missing)
   * `missing`  — labels of missing prerequisite tests
   * `warnings` — labels of soft-prerequisite tests not yet completed
   */
  check(transformerId, testType) {
    const rule = SequenceValidator.RULES.find(r => r.testType === testType);
    if (!rule || !rule.requires.length) return { blocked: false, missing: [], warnings: [] };

    const passedTypes = new Set(
      DB.filter('preCommTests', t =>
        t.transformerId === transformerId &&
        (t.overallResult === 'PASS' || t.overallResult === 'MARGINAL')
      ).map(t => t.testType)
    );

    const notDone = rule.requires.filter(req => !passedTypes.has(req));
    if (!notDone.length) return { blocked: false, missing: [], warnings: [] };

    const labels = notDone.map(t => SequenceValidator._LABELS[t] || t);
    if (rule.soft) {
      return { blocked: false, missing: [], warnings: labels };
    }
    return { blocked: true, missing: labels, warnings: [] };
  },

  /**
   * Returns a textual summary of all completed tests on a transformer,
   * grouped by whether they were PASS, MARGINAL, or FAIL.
   */
  summary(transformerId) {
    const tests = DB.filter('preCommTests', t => t.transformerId === transformerId);
    return {
      passed:   tests.filter(t => t.overallResult === 'PASS').map(t => t.testType),
      marginal: tests.filter(t => t.overallResult === 'MARGINAL').map(t => t.testType),
      failed:   tests.filter(t => t.overallResult === 'FAIL').map(t => t.testType),
    };
  },
};

/* ── Calibration Validator ───────────────────────────────────────────────
 *
 * Validates instrument calibration dates against today.
 * Returns status and days remaining.
 *
 * Usage:
 *   const { status, daysLeft } = CalibrationValidator.check('2026-03-15');
 * ─────────────────────────────────────────────────────────────────────── */
const CalibrationValidator = {
  WARN_DAYS: 30,          // alert window before expiry

  /**
   * @param {string} calDateStr  — ISO date string "YYYY-MM-DD"
   * @returns {{ status: 'VALID'|'DUE_SOON'|'EXPIRED'|'UNKNOWN', daysLeft: number|null }}
   */
  check(calDateStr) {
    if (!calDateStr) return { status: 'UNKNOWN', daysLeft: null };
    const due  = new Date(calDateStr);
    if (isNaN(due.getTime())) return { status: 'UNKNOWN', daysLeft: null };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    due.setHours(0, 0, 0, 0);
    const daysLeft = Math.ceil((due - today) / 86400000);
    if (daysLeft < 0) return { status: 'EXPIRED',  daysLeft };
    if (daysLeft <= CalibrationValidator.WARN_DAYS) return { status: 'DUE_SOON', daysLeft };
    return { status: 'VALID', daysLeft };
  },
};

/* ── Seed Data ─────────────────────────────────────────────────────────── */
function buildInitialStore() {
  const adminId     = uid();
  const hqId        = uid();
  const plantHeadId = uid();
  const engId       = uid();
  const qaId        = uid();
  const safetyId    = uid();
  const custId      = uid();

  const proj1Id  = uid();
  const proj2Id  = uid();
  const proj3Id  = uid();
  const proj4Id  = uid();

  const t1Id = uid();
  const t2Id = uid();
  const t3Id = uid();

  const wo1Id = uid();
  const wo2Id = uid();
  const wo3Id = uid();

  const step1Id = uid();
  const step2Id = uid();
  const step3Id = uid();
  const step4Id = uid();
  const step5Id = uid();
  const step6Id = uid();

  const ptw1Id    = uid();
  const ptw2Id    = uid();
  const loto1Id   = uid();
  const sig1Id    = uid();
  const contact1Id= uid();
  const contact2Id= uid();
  const contact3Id= uid();
  const alarm1Id  = uid();
  const alarm2Id  = uid();
  const alarm3Id  = uid();
  const spare1Id  = uid();
  const spare2Id  = uid();
  const spare3Id  = uid();
  const course1Id = uid();
  const course2Id = uid();
  const subBay1Id = uid();
  const subBay2Id = uid();
  const equip1Id  = uid();
  const equip2Id  = uid();
  const equip3Id  = uid();
  const proc1Id   = uid();
  const proc2Id   = uid();
  const defect1Id = uid();
  const defect2Id = uid();
  const milestone1Id = uid();
  const milestone2Id = uid();
  const milestone3Id = uid();
  const risk1Id   = uid();
  const wc1Id     = uid();
  const tbt1Id    = uid();

  // ── fixed date helpers (relative to seed baseline 2025-04-01)
  const d = (y,m,dy,h=8,mi=0) => new Date(y,m-1,dy,h,mi).toISOString();

  const s = {
    /* ── Users ─────────────────────────────────────────────── */
    users: [
      { id:adminId,     email:'admin@tfsp.com',    passwordHash:'admin123', fullName:'Aravind Sharma',  role:'ADMIN',                 employeeCode:'EMP001', phone:'+91-9876543210', isActive:true, competencyLevel:'L4', department:'Management',  createdAt:d(2024,1,1), updatedAt:d(2024,1,1) },
      { id:hqId,        email:'hq@tfsp.com',       passwordHash:'hq1234',   fullName:'Priya Nair',       role:'SERVICE_MANAGER',        employeeCode:'EMP002', phone:'+91-9876543211', isActive:true, competencyLevel:'L3', department:'Projects',    createdAt:d(2024,1,1), updatedAt:d(2024,1,1) },
      { id:plantHeadId, email:'plant@tfsp.com',    passwordHash:'plant123', fullName:'Ramesh Iyer',      role:'PLANT_HEAD',             employeeCode:'EMP007', phone:'+91-9876543220', isActive:true, competencyLevel:'L3', department:'Operations',  createdAt:d(2024,1,1), updatedAt:d(2024,1,1) },
      { id:engId,       email:'eng@tfsp.com',       passwordHash:'eng123',   fullName:'Rajesh Kumar',     role:'MANUFACTURER_ENGINEER', employeeCode:'EMP003', phone:'+91-9876543212', isActive:true, competencyLevel:'L2', department:'Engineering', createdAt:d(2024,1,1), updatedAt:d(2024,1,1) },
      { id:qaId,        email:'qa@tfsp.com',        passwordHash:'qa1234',   fullName:'Sneha Patel',      role:'QA_INSPECTOR',          employeeCode:'EMP004', phone:'+91-9876543213', isActive:true, competencyLevel:'L2', department:'Quality',     createdAt:d(2024,1,1), updatedAt:d(2024,1,1) },
      { id:safetyId,    email:'safety@tfsp.com',    passwordHash:'safe123',  fullName:'Mohan Das',        role:'SAFETY_OFFICER',        employeeCode:'EMP005', phone:'+91-9876543214', isActive:true, competencyLevel:'L2', department:'HSE',         createdAt:d(2024,1,1), updatedAt:d(2024,1,1) },
      { id:custId,      email:'customer@tfsp.com',  passwordHash:'cust123',  fullName:'Vijay Reddy',      role:'CUSTOMER_REP',          employeeCode:'EMP006', phone:'+91-9876543215', isActive:true, competencyLevel:'L1', department:'Client',      assignedTransformerId:t1Id, createdAt:d(2024,1,1), updatedAt:d(2024,1,1) },
    ],

    /* ── Projects ───────────────────────────────────────────── */
    projects: [
      { id:proj1Id, projectCode:'PRJ-2025-001', title:'PGCIL Substation Upgrade — Pune',      status:'ACTIVE',     clientName:'PGCIL',  substationName:'Pune 400kV GIS Substation', latitude:18.5204, longitude:73.8567, stateCode:'MH', contractedDate:d(2025,1,15), targetDate:d(2025,12,31), managerId:hqId, sapProjectId:'SAP-7821', budget:45000000, createdAt:d(2025,1,15), updatedAt:d(2025,3,10) },
      { id:proj2Id, projectCode:'PRJ-2025-002', title:'NTPC 220kV Auto-Transformer Install',  status:'ACTIVE',     clientName:'NTPC',   substationName:'Sipat 220kV Switchyard',    latitude:22.0880, longitude:82.1726, stateCode:'CT', contractedDate:d(2025,3,1),  targetDate:d(2025,9,30),  managerId:hqId, sapProjectId:'SAP-7835', budget:28000000, createdAt:d(2025,3,1),  updatedAt:d(2025,3,20) },
      { id:proj3Id, projectCode:'PRJ-2025-003', title:'BESCOM Grid Modernisation — Bangalore',status:'DRAFT',      clientName:'BESCOM', substationName:'Hoskote 110kV Substation',  latitude:13.0690, longitude:77.7990, stateCode:'KA', contractedDate:d(2025,6,1),  targetDate:d(2026,3,31),  managerId:hqId, budget:18000000, createdAt:d(2025,5,1),  updatedAt:d(2025,5,1)  },
      { id:proj4Id, projectCode:'PRJ-2024-009', title:'TPDDL EHV Transformer Replacement',    status:'COMPLETED',  clientName:'TPDDL',  substationName:'Rithala 66kV SS',           latitude:28.7041, longitude:77.1025, stateCode:'DL', contractedDate:d(2024,2,1),  targetDate:d(2024,11,30), managerId:hqId, budget:12000000, createdAt:d(2024,2,1),  updatedAt:d(2024,12,5) },
    ],

    /* ── Transformers ───────────────────────────────────────── */
    transformers: [
      { id:t1Id, projectId:proj1Id, serialNumber:'ABB-2025-TRF-001', tagNumber:'T1-PNQ-001', mvaRating:315, kvPrimary:400, kvSecondary:220, vectorGroup:'YNd11', coolingType:'OFAF', oilVolumeLitres:52000, manufacturerId:engId, status:'PRE_COMMISSIONING', qrCodePayload:'TRF:ABB-2025-TRF-001', make:'ABB', yearOfMfr:2024, weightKg:185000, createdAt:d(2025,2,1), updatedAt:d(2025,3,28) },
      { id:t2Id, projectId:proj1Id, serialNumber:'ABB-2025-TRF-002', tagNumber:'T2-PNQ-001', mvaRating:315, kvPrimary:400, kvSecondary:220, vectorGroup:'YNd11', coolingType:'OFAF', oilVolumeLitres:52000, manufacturerId:engId, status:'COMMISSIONING',    qrCodePayload:'TRF:ABB-2025-TRF-002', make:'ABB', yearOfMfr:2024, weightKg:185000, createdAt:d(2025,2,1), updatedAt:d(2025,4,10) },
      { id:t3Id, projectId:proj2Id, serialNumber:'TRF-2025-ATR-001',  tagNumber:'AT1-SIP-001', mvaRating:160, kvPrimary:220, kvSecondary:132, vectorGroup:'YNa0',  coolingType:'ONAN', oilVolumeLitres:28000, manufacturerId:engId, status:'RECEIVED',        qrCodePayload:'TRF:TRF-2025-ATR-001',  make:'',  yearOfMfr:2025, weightKg:92000,  createdAt:d(2025,3,5), updatedAt:d(2025,3,25) },
    ],

    /* ── Work Orders ────────────────────────────────────────── */
    workOrders: [
      { id:wo1Id, projectId:proj1Id, transformerId:t1Id, workOrderCode:'WO-2025-001-PC', type:'PRE_COMMISSIONING', status:'IN_PROGRESS',  assignedToId:engId, scheduledDate:d(2025,4,1),  sapOrderId:'SAPO-10021', priority:'HIGH',   createdAt:d(2025,3,20), updatedAt:d(2025,4,2)  },
      { id:wo2Id, projectId:proj1Id, transformerId:t2Id, workOrderCode:'WO-2025-002-CO', type:'COMMISSIONING',     status:'ASSIGNED',     assignedToId:engId, scheduledDate:d(2025,5,15), priority:'HIGH',   createdAt:d(2025,4,1),  updatedAt:d(2025,4,1)  },
      { id:wo3Id, projectId:proj2Id, transformerId:t3Id, workOrderCode:'WO-2025-003-ER', type:'ERECTION',          status:'DRAFT',        assignedToId:engId, scheduledDate:d(2025,6,1),  priority:'MEDIUM', createdAt:d(2025,3,25), updatedAt:d(2025,3,25) },
    ],

    /* ── Commissioning Steps ────────────────────────────────── */
    commissioningSteps: [
      { id:step1Id, workOrderId:wo1Id, stepCode:'PC-001', title:'Oil Sampling & BDV Test',        description:'Collect oil sample from main tank; perform Breakdown Voltage test. Min 60kV.',         sequence:1, isMandatory:true, status:'PASSED',      standardRef:'IEC 60156',    assignedToId:qaId,  startedAt:d(2025,4,2), completedAt:d(2025,4,2,14), notes:'BDV 74kV avg. Pass.', createdAt:d(2025,3,20), updatedAt:d(2025,4,2) },
      { id:step2Id, workOrderId:wo1Id, stepCode:'PC-002', title:'Insulation Resistance (IR) Test', description:'Measure IR of HV-LV, HV-E and LV-E at 5kV Megger for 60s.',                          sequence:2, isMandatory:true, status:'PASSED',      standardRef:'IEC 60076',    assignedToId:qaId,  startedAt:d(2025,4,3), completedAt:d(2025,4,3,12), notes:'All >100GΩ. Pass.', createdAt:d(2025,3,20), updatedAt:d(2025,4,3) },
      { id:step3Id, workOrderId:wo1Id, stepCode:'PC-003', title:'Tan Delta & Capacitance Test',   description:'Power factor (tan delta) test on HV and LV windings at rated voltage.',                 sequence:3, isMandatory:true, status:'IN_PROGRESS', standardRef:'IEC 60270',    assignedToId:engId, startedAt:d(2025,4,4), notes:'',                   createdAt:d(2025,3,20), updatedAt:d(2025,4,4) },
      { id:step4Id, workOrderId:wo1Id, stepCode:'PC-004', title:'Turns Ratio & Polarity (TTR)',   description:'Verify turns ratio on all tap positions; check polarity with TTR instrument.',          sequence:4, isMandatory:true, status:'PENDING',     standardRef:'IEC 60076',    assignedToId:engId, createdAt:d(2025,3,20), updatedAt:d(2025,3,20) },
      { id:step5Id, workOrderId:wo1Id, stepCode:'PC-005', title:'SFRA Baseline Measurement',      description:'Sweep Frequency Response Analysis to fingerprint transformer windings.',                 sequence:5, isMandatory:true, status:'PENDING',     standardRef:'IEC 60076-18', assignedToId:engId, createdAt:d(2025,3,20), updatedAt:d(2025,3,20) },
      { id:step6Id, workOrderId:wo1Id, stepCode:'PC-006', title:'Final Inspection & Sign-off',    description:'Visual check of fittings, Buchholz relay, breather, conservator. Sign certificate.',    sequence:6, isMandatory:true, status:'PENDING',     standardRef:'Internal',     assignedToId:qaId,  createdAt:d(2025,3,20), updatedAt:d(2025,3,20) },
      { id:uid(),   workOrderId:wo2Id, stepCode:'CO-001', title:'OLTC Operation Test',             description:'Test OLTC through full 33-position range under no-load. Verify stepping and timing.',   sequence:1, isMandatory:true, status:'PENDING',     standardRef:'IEC 60214',    assignedToId:engId, createdAt:d(2025,4,1), updatedAt:d(2025,4,1) },
      { id:uid(),   workOrderId:wo2Id, stepCode:'CO-002', title:'Protection Relay Coordination',   description:'Verify differential, REF, OTI, WTI, Buchholz relay settings.',                        sequence:2, isMandatory:true, status:'PENDING',     standardRef:'IEC 60255',    assignedToId:engId, createdAt:d(2025,4,1), updatedAt:d(2025,4,1) },
      { id:uid(),   workOrderId:wo3Id, stepCode:'ER-001', title:'Foundation Level Check',          description:'Verify civil foundation levels within ±3mm. Check anchor bolt positions.',              sequence:1, isMandatory:true, status:'PENDING',     standardRef:'IS 1893',      assignedToId:engId, createdAt:d(2025,3,25), updatedAt:d(2025,3,25) },
    ],

    /* ── Checklist Items ────────────────────────────────────── */
    checklistItems: [
      { id:uid(), stepId:step1Id, itemCode:'CHK-01', description:'Oil sampling valve accessible & clean',        response:'YES',  isBlocking:true,  respondedById:qaId, respondedAt:d(2025,4,2,9),  photoUrls:[], observation:'',            createdAt:d(2025,3,20), updatedAt:d(2025,4,2) },
      { id:uid(), stepId:step1Id, itemCode:'CHK-02', description:'Sample bottle clean and dry',                   response:'YES',  isBlocking:true,  respondedById:qaId, respondedAt:d(2025,4,2,9),  photoUrls:[], observation:'',            createdAt:d(2025,3,20), updatedAt:d(2025,4,2) },
      { id:uid(), stepId:step1Id, itemCode:'CHK-03', description:'Ambient temp 25°C ± 5°C',                      response:'YES',  isBlocking:false, respondedById:qaId, respondedAt:d(2025,4,2,9),  photoUrls:[], observation:'27°C ambient', createdAt:d(2025,3,20), updatedAt:d(2025,4,2) },
      { id:uid(), stepId:step3Id, itemCode:'CHK-04', description:'Instrument calibration certificate current',    response:null,   isBlocking:true,  photoUrls:[], createdAt:d(2025,3,20), updatedAt:d(2025,3,20) },
      { id:uid(), stepId:step3Id, itemCode:'CHK-05', description:'All LV terminals short-circuited',              response:null,   isBlocking:true,  photoUrls:[], createdAt:d(2025,3,20), updatedAt:d(2025,3,20) },
      { id:uid(), stepId:step2Id, itemCode:'CHK-06', description:'Test voltage 5kV applied for ≥60s',             response:'YES',  isBlocking:true,  respondedById:qaId, respondedAt:d(2025,4,3,10), photoUrls:[], observation:'',            createdAt:d(2025,3,20), updatedAt:d(2025,4,3) },
    ],

    /* ── Test Records ───────────────────────────────────────── */
    testRecords: [
      { id:uid(), stepId:step1Id, testType:'BDV',  conductedById:qaId,  conductedAt:d(2025,4,2,10), rawDataJson:{ readings:[74,72,76,73,75], unit:'kV', standard:'IEC 60156', instrument:'BAUR DTA 100C' }, resultStatus:'PASS', standardLimit:60,  measuredValue:74,  unit:'kV',  attachmentUrls:[], createdAt:d(2025,4,2) },
      { id:uid(), stepId:step2Id, testType:'IR',   conductedById:qaId,  conductedAt:d(2025,4,3,11), rawDataJson:{ HV_LV:'182GΩ', HV_E:'154GΩ', LV_E:'201GΩ', voltage:'5kV', duration:'60s', PI:1.8 },    resultStatus:'PASS', standardLimit:100, measuredValue:154, unit:'GΩ',  attachmentUrls:[], createdAt:d(2025,4,3) },
      { id:uid(), stepId:step1Id, testType:'WTR',  conductedById:qaId,  conductedAt:d(2025,4,2,12), rawDataJson:{ value:8.2, unit:'ppm', method:'Karl Fischer', instrument:'Mettler-Toledo V30' },        resultStatus:'PASS', standardLimit:15,  measuredValue:8.2, unit:'ppm', attachmentUrls:[], createdAt:d(2025,4,2) },
    ],

    /* ── DGA Readings ───────────────────────────────────────── */
    dgaReadings: [
      { id:uid(), transformerId:t1Id, h2:45, ch4:12, c2h6:8, c2h4:6,  c2h2:0.5, co:210, co2:1850, o2:18500, n2:62000, tdcg:281.5, sampledAt:d(2025,4,1),  sampleMethod:'ONLINE', lab:'ERDA Vadodara',    sampledById:engId, createdAt:d(2025,4,1),  updatedAt:d(2025,4,1)  },
      { id:uid(), transformerId:t1Id, h2:52, ch4:15, c2h6:9, c2h4:8,  c2h2:1.2, co:230, co2:1920, o2:18200, n2:61500, tdcg:315.2, sampledAt:d(2025,4,15), sampleMethod:'ONLINE', lab:'ERDA Vadodara',    sampledById:engId, createdAt:d(2025,4,15), updatedAt:d(2025,4,15) },
      { id:uid(), transformerId:t2Id, h2:8,  ch4:4,  c2h6:2, c2h4:1,  c2h2:0,   co:80,  co2:700,  o2:19000, n2:63000, tdcg:95,    sampledAt:d(2025,4,5),  sampleMethod:'MANUAL', lab:'CPRI Bangalore',   sampledById:qaId,  createdAt:d(2025,4,5),  updatedAt:d(2025,4,5)  },
      { id:uid(), transformerId:t3Id, h2:5,  ch4:3,  c2h6:1, c2h4:0.5,c2h2:0,   co:45,  co2:420,  o2:19500, n2:64000, tdcg:54.5,  sampledAt:d(2025,3,28), sampleMethod:'MANUAL', lab:'NABL Lab Chennai',  sampledById:qaId,  createdAt:d(2025,3,28), updatedAt:d(2025,3,28) },
    ],

    /* ── Permits to Work ────────────────────────────────────── */
    permitsToWork: [
      { id:ptw1Id, workOrderId:wo1Id, permitNumber:'PTW-2025-001', title:'HV Bushing Inspection — T1', hazardType:['ELECTRICAL','HV','HEIGHT'], precautions:['De-energize 400kV bay','Apply earths at 3 points','Barricade 5m radius','No lone working'], isolationPoints:{ Bay1:'Open & Locked', EB1:'Engaged', CT1:'Shorted' }, authorizedById:safetyId, issuedToId:engId, validFrom:d(2025,4,4,8), validTo:d(2025,4,4,17), status:'CLOSED',    riskLevel:'HIGH',   createdAt:d(2025,4,3), updatedAt:d(2025,4,4) },
      { id:ptw2Id, workOrderId:wo1Id, permitNumber:'PTW-2025-002', title:'Oil Sampling Under Load',    hazardType:['ELECTRICAL','CHEMICAL'],    precautions:['Wear PPE Class-0 gloves','Use insulated sampling kit','No smoking in 10m'], isolationPoints:{}, authorizedById:safetyId, issuedToId:engId, validFrom:d(2025,4,15,9), validTo:d(2025,4,15,13), status:'ACTIVE',  riskLevel:'MEDIUM', createdAt:d(2025,4,14), updatedAt:d(2025,4,15) },
    ],

    /* ── LOTO Records ───────────────────────────────────────── */
    lotoRecords: [
      { id:loto1Id, permitId:ptw1Id, workOrderId:wo1Id, equipmentTag:'CB-400kV-BAY1', lockoutType:'ELECTRICAL', description:'400kV incomer CB opened and locked', taggedById:safetyId, taggedAt:d(2025,4,4,7,30), removedById:safetyId, removedAt:d(2025,4,4,17,10), status:'REMOVED', lockSerialNo:'LK-2025-001', createdAt:d(2025,4,4), updatedAt:d(2025,4,4) },
      { id:uid(),   permitId:ptw1Id, workOrderId:wo1Id, equipmentTag:'DS-400kV-EB1',  lockoutType:'ELECTRICAL', description:'Earthing switch EB1 closed and locked',  taggedById:safetyId, taggedAt:d(2025,4,4,7,45), removedById:safetyId, removedAt:d(2025,4,4,17,5),  status:'REMOVED', lockSerialNo:'LK-2025-002', createdAt:d(2025,4,4), updatedAt:d(2025,4,4) },
      { id:uid(),   permitId:ptw2Id, workOrderId:wo1Id, equipmentTag:'SV-OIL-T1-BOT', lockoutType:'MECHANICAL', description:'Bottom oil valve locked open for sampling', taggedById:safetyId, taggedAt:d(2025,4,15,9,0), status:'ACTIVE', lockSerialNo:'LK-2025-003', createdAt:d(2025,4,15), updatedAt:d(2025,4,15) },
    ],

    /* ── Signatures ─────────────────────────────────────────── */
    signatures: [
      { id:sig1Id, workOrderId:wo1Id, documentTitle:'Pre-Commissioning Report — T1-PNQ-001', signingChain:[
          { role:'MANUFACTURER_ENGINEER', userId:engId,    name:'Rajesh Kumar',  status:'SIGNED',   signedAt:d(2025,4,5,16), otp:'562891' },
          { role:'QA_INSPECTOR',          userId:qaId,     name:'Sneha Patel',   status:'SIGNED',   signedAt:d(2025,4,6,10), otp:'334712' },
          { role:'CUSTOMER_REP',          userId:custId,   name:'Vijay Reddy',   status:'PENDING',  signedAt:null },
          { role:'THIRD_PARTY_INSPECTOR', userId:null,     name:'TPI — RITES',   status:'AWAITING', signedAt:null },
        ], currentStep:2, status:'IN_PROGRESS', createdAt:d(2025,4,5), updatedAt:d(2025,4,6) },
    ],

    /* ── Environmental Gates ────────────────────────────────── */
    envGates: [
      { id:uid(), stepId:step3Id, workOrderId:wo1Id, gateType:'AMBIENT_TEMP',    thresholdMin:15, thresholdMax:40, unit:'°C',    currentValue:27, isCleared:true,  clearedAt:d(2025,4,4,8), createdAt:d(2025,3,20), updatedAt:d(2025,4,4) },
      { id:uid(), stepId:step3Id, workOrderId:wo1Id, gateType:'HUMIDITY',        thresholdMin:0,  thresholdMax:65, unit:'%RH',   currentValue:58, isCleared:true,  clearedAt:d(2025,4,4,8), createdAt:d(2025,3,20), updatedAt:d(2025,4,4) },
      { id:uid(), stepId:step4Id, workOrderId:wo1Id, gateType:'WIND_SPEED',      thresholdMin:0,  thresholdMax:30, unit:'km/h',  currentValue:12, isCleared:true,  clearedAt:d(2025,4,5,7), createdAt:d(2025,3,20), updatedAt:d(2025,4,5) },
    ],

    /* ── Sensor Readings ────────────────────────────────────── */
    sensorReadings: [
      { id:uid(), transformerId:t1Id, sensorType:'OIL_TEMP',    value:52.4, unit:'°C',  quality:'GOOD', alertTriggered:false, recordedAt:d(2025,4,15,8,0),  createdAt:d(2025,4,15) },
      { id:uid(), transformerId:t1Id, sensorType:'OIL_TEMP',    value:55.1, unit:'°C',  quality:'GOOD', alertTriggered:false, recordedAt:d(2025,4,15,12,0), createdAt:d(2025,4,15) },
      { id:uid(), transformerId:t1Id, sensorType:'WINDING_TEMP',value:68.3, unit:'°C',  quality:'GOOD', alertTriggered:false, recordedAt:d(2025,4,15,8,0),  createdAt:d(2025,4,15) },
      { id:uid(), transformerId:t1Id, sensorType:'OIL_MOISTURE', value:8.2, unit:'ppm', quality:'GOOD', alertTriggered:false, recordedAt:d(2025,4,15,8,0),  createdAt:d(2025,4,15) },
      { id:uid(), transformerId:t2Id, sensorType:'OIL_TEMP',    value:48.6, unit:'°C',  quality:'GOOD', alertTriggered:false, recordedAt:d(2025,4,15,8,0),  createdAt:d(2025,4,15) },
      { id:uid(), transformerId:t2Id, sensorType:'WINDING_TEMP',value:61.2, unit:'°C',  quality:'GOOD', alertTriggered:false, recordedAt:d(2025,4,15,8,0),  createdAt:d(2025,4,15) },
      { id:uid(), transformerId:t1Id, sensorType:'OIL_LEVEL',   value:87,   unit:'%',   quality:'GOOD', alertTriggered:false, recordedAt:d(2025,4,15,8,0),  createdAt:d(2025,4,15) },
      { id:uid(), transformerId:t1Id, sensorType:'LOAD_CURRENT', value:412, unit:'A',   quality:'GOOD', alertTriggered:false, recordedAt:d(2025,4,15,12,0), createdAt:d(2025,4,15) },
    ],

    /* ── Defects ────────────────────────────────────────────── */
    defects: [
      { id:defect1Id, workOrderId:wo1Id, transformerId:t1Id, projectId:proj1Id, defectCode:'DEF-2025-001', title:'Buchholz relay float stuck', description:'Buchholz relay float found stuck in intermediate position during inspection. Does not trip at simulated gas injection.', severity:'HIGH',   status:'OPEN',     category:'PROTECTION', reportedById:engId, reportedAt:d(2025,4,3,15), assignedToId:engId, dueDate:d(2025,4,10), photoUrls:[], createdAt:d(2025,4,3), updatedAt:d(2025,4,3) },
      { id:defect2Id, workOrderId:wo1Id, transformerId:t1Id, projectId:proj1Id, defectCode:'DEF-2025-002', title:'Oil seepage at bottom valve flange', description:'Minor oil seepage observed at DN50 bottom drain valve flange. Estimated 2–3 drops/min. Requires gasket replacement.', severity:'MEDIUM', status:'RESOLVED', category:'SEALING',    reportedById:qaId,  reportedAt:d(2025,4,2,11), assignedToId:engId, dueDate:d(2025,4,7),  resolvedAt:d(2025,4,6), resolution:'Replaced PTFE gasket. No further seepage.', createdAt:d(2025,4,2), updatedAt:d(2025,4,6) },
      { id:uid(),     workOrderId:wo2Id, transformerId:t2Id, projectId:proj1Id, defectCode:'DEF-2025-003', title:'OLTC drive motor intermittent fault', description:'OLTC drive motor trips on thermal protection during rapid cycling. Motor winding temperature exceeds 130°C.', severity:'HIGH',   status:'OPEN',     category:'MECHANICAL', reportedById:engId, reportedAt:d(2025,4,12), assignedToId:engId, dueDate:d(2025,4,20), photoUrls:[], createdAt:d(2025,4,12), updatedAt:d(2025,4,12) },
    ],

    /* ── Oil Log ────────────────────────────────────────────── */
    oilLog: [
      { id:uid(), transformerId:t1Id, workOrderId:wo1Id, entryType:'TOP_UP',     volumeLitres:350,   oilGrade:'IEC 60296 Class II', notes:'Post-assembly oil settling loss', operatorId:engId, recordedAt:d(2025,3,30), bdvBeforeKV:null, bdvAfterKV:74, createdAt:d(2025,3,30), updatedAt:d(2025,3,30) },
      { id:uid(), transformerId:t2Id, workOrderId:wo2Id, entryType:'FILTRATION', volumeLitres:52000, oilGrade:'IEC 60296 Class II', notes:'Pre-commissioning oil purification run', operatorId:engId, recordedAt:d(2025,4,8), bdvBeforeKV:58, bdvAfterKV:76, createdAt:d(2025,4,8), updatedAt:d(2025,4,8) },
    ],

    /* ── Instruments / Calibration ──────────────────────────── */
    instruments: [
      { id:uid(), instrumentCode:'INST-001', name:'BAUR DTA 100C BDV Tester',          model:'DTA 100C',   make:'BAUR',         serialNo:'DTA-88321', calibratedAt:d(2025,1,10), calibrationDueAt:d(2026,1,10), calibrationCert:'NABL/2025/001', assignedToId:engId, projectId:proj1Id, status:'ACTIVE', createdAt:d(2025,1,10), updatedAt:d(2025,1,10) },
      { id:uid(), instrumentCode:'INST-002', name:'Megger MIT1025 Insulation Tester',  model:'MIT1025',    make:'Megger',       serialNo:'MG-44291',  calibratedAt:d(2025,2,5),  calibrationDueAt:d(2026,2,5),  calibrationCert:'NABL/2025/007', assignedToId:engId, projectId:proj1Id, status:'ACTIVE', createdAt:d(2025,2,5),  updatedAt:d(2025,2,5)  },
      { id:uid(), instrumentCode:'INST-003', name:'Doble M4000 Tan Delta Analyser',    model:'M4000',      make:'Doble',        serialNo:'DB-09812',  calibratedAt:d(2025,1,20), calibrationDueAt:d(2026,1,20), calibrationCert:'NABL/2025/012', assignedToId:engId, projectId:proj1Id, status:'ACTIVE', createdAt:d(2025,1,20), updatedAt:d(2025,1,20) },
      { id:uid(), instrumentCode:'INST-004', name:'Omicron CPC 100 Multi-Function',    model:'CPC 100',    make:'Omicron',      serialNo:'OM-19922',  calibratedAt:d(2025,3,1),  calibrationDueAt:d(2026,3,1),  calibrationCert:'NABL/2025/021', assignedToId:engId, projectId:proj1Id, status:'ACTIVE', createdAt:d(2025,3,1),  updatedAt:d(2025,3,1)  },
    ],

    /* ── Incidents ──────────────────────────────────────────── */
    incidents: [
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, incidentNo:'INC-2025-001', title:'Minor oil spill during sampling', type:'ENVIRONMENTAL', severity:'LOW',    description:'Approx 2L transformer oil spilled on concrete plinth during sampling. Contained with absorbent granules. No injury.', reportedById:safetyId, reportedAt:d(2025,4,2,11,30), injuredPersonnel:[], rootCause:'Improper valve closure technique', correctionAction:'Toolbox talk conducted. Closed-loop sampling kit mandated.',    status:'CLOSED',  createdAt:d(2025,4,2), updatedAt:d(2025,4,5) },
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, incidentNo:'INC-2025-002', title:'Near miss — scaffolding plank unsecured', type:'SAFETY', severity:'MEDIUM', description:'Worker observed standing on unsecured scaffolding plank at 4m height. Plank was not tied at both ends. No injury. Immediate stop-work issued.', reportedById:safetyId, reportedAt:d(2025,4,7,9,0), injuredPersonnel:[], rootCause:'Supervisor not present at erection of scaffolding', correctionAction:'Mandatory safety officer sign-off before working at height >2m', status:'CLOSED',  createdAt:d(2025,4,7), updatedAt:d(2025,4,9) },
    ],

    /* ── Contacts ───────────────────────────────────────────── */
    contacts: [
      { id:contact1Id, projectId:proj1Id, fullName:'Suresh Menon',     organisation:'PGCIL',                  designation:'EIC (Electrical)',      email:'s.menon@pgcil.in',        phone:'+91-9811223344', role:'CUSTOMER_EIC',    isOnSite:true,  arrivalDate:d(2025,3,25), createdAt:d(2025,1,20), updatedAt:d(2025,3,25) },
      { id:contact2Id, projectId:proj1Id, fullName:'Kavitha Rao',       organisation:'RITES Ltd',              designation:'TPI — Lead Inspector',  email:'k.rao@rites.com',          phone:'+91-9722334455', role:'TPI',             isOnSite:true,  arrivalDate:d(2025,4,1),  createdAt:d(2025,2,10), updatedAt:d(2025,4,1)  },
      { id:contact3Id, projectId:proj2Id, fullName:'Anil Srivastava',   organisation:'NTPC Limited',           designation:'GM (E&C)',              email:'a.srivastava@ntpc.co.in',  phone:'+91-9988776655', role:'CUSTOMER_EIC',    isOnSite:false, createdAt:d(2025,3,5),  updatedAt:d(2025,3,5)  },
      { id:uid(),      projectId:proj1Id, fullName:'Dr. P. Krishnaswamy',organisation:'ABB India Ltd',         designation:'Service Manager',       email:'p.krishnaswamy@in.abb.com',phone:'+91-9765432100', role:'MANUFACTURER_REP',isOnSite:false, createdAt:d(2025,1,15), updatedAt:d(2025,1,15) },
    ],

    /* ── Notifications ──────────────────────────────────────── */
    notifications: [
      { id:uid(), userId:engId,    type:'STEP_ASSIGNED',   title:'Step PC-003 assigned to you',        message:'Tan Delta & Capacitance Test on WO-2025-001-PC is now assigned to you.', entityType:'CommissioningStep', entityId:step3Id, isRead:false, createdAt:d(2025,4,4,8)  },
      { id:uid(), userId:qaId,     type:'SIGN_REQUESTED',  title:'Signature requested on PC Report',   message:'Please review and sign the Pre-Commissioning Report for T1-PNQ-001.',       entityType:'Signature',         entityId:sig1Id,  isRead:false, createdAt:d(2025,4,6,10) },
      { id:uid(), userId:safetyId, type:'PTW_EXPIRING',    title:'PTW-2025-002 expires in 2 hours',    message:'Permit PTW-2025-002 for T1 oil sampling expires at 13:00 today.',           entityType:'PermitToWork',      entityId:ptw2Id,  isRead:false, createdAt:d(2025,4,15,11)},
      { id:uid(), userId:hqId,     type:'DEFECT_HIGH',     title:'High severity defect raised',        message:'DEF-2025-001: Buchholz relay float stuck on T1-PNQ-001. Immediate attention required.', entityType:'Defect', entityId:defect1Id, isRead:true, createdAt:d(2025,4,3,15) },
      { id:uid(), userId:engId,    type:'DGA_ALERT',       title:'DGA TDCG increased 12% on T1',       message:'TDCG rose from 281.5 to 315.2 ppm. Monitor closely.',                      entityType:'Transformer',       entityId:t1Id,    isRead:false, createdAt:d(2025,4,15,8) },
    ],

    /* ── Risk Assessments ───────────────────────────────────── */
    riskAssessments: [
      { id:risk1Id, projectId:proj1Id, workOrderId:wo1Id, raNumber:'RA-2025-001', title:'HV Transformer Pre-Commissioning Activities', preparedById:safetyId, reviewedById:hqId, approvedById:hqId, status:'APPROVED', approvedAt:d(2025,3,28), validUntil:d(2025,12,31),
        hazards:[
          { id:'H1', description:'Contact with energised HV bushing', likelihood:2, severity:5, riskRating:10, controls:['Maintain 3m exclusion zone','Use PPE Class-4 gloves','Prove dead with voltage indicator'] },
          { id:'H2', description:'Oil fire/explosion',                 likelihood:1, severity:5, riskRating:5,  controls:['No ignition sources','Fire extinguisher on standby','No smoking within 15m'] },
          { id:'H3', description:'Fall from height on transformer tank',likelihood:2, severity:4, riskRating:8,  controls:['Fitted walkways and handrails only','Full body harness >2m','Buddy system'] },
        ], createdAt:d(2025,3,25), updatedAt:d(2025,3,28) },
    ],

    /* ── Material Catalog ───────────────────────────────────── */
    materialCatalog: [
      { id:uid(), materialCode:'MAT-OIL-001',   description:'Transformer Oil IEC 60296 Class II (new)',    category:'OIL',           unit:'litres', unitCost:95,    make:'Apar Industries',  createdAt:d(2025,1,1), updatedAt:d(2025,1,1) },
      { id:uid(), materialCode:'MAT-GASKET-001', description:'PTFE Spiral Wound Gasket DN50 PN16',          category:'SEALING',       unit:'nos',   unitCost:380,   make:'Flexitallic',      createdAt:d(2025,1,1), updatedAt:d(2025,1,1) },
      { id:uid(), materialCode:'MAT-SILICA-001', description:'Silica Gel Breather Granules (Blue)',         category:'MAINTENANCE',   unit:'kg',    unitCost:220,   make:'Clariant',         createdAt:d(2025,1,1), updatedAt:d(2025,1,1) },
      { id:uid(), materialCode:'MAT-FUSE-001',   description:'HRC Fuse 63A 11kV (HV side)',                 category:'PROTECTION',    unit:'nos',   unitCost:1200,  make:'L&T',              createdAt:d(2025,1,1), updatedAt:d(2025,1,1) },
    ],

    /* ── Material Issues ────────────────────────────────────── */
    materialIssues: [
      { id:uid(), workOrderId:wo1Id, projectId:proj1Id, materialCode:'MAT-OIL-001',   description:'Transformer Oil IEC 60296 Class II', quantityIssued:350, unit:'litres', issuedById:engId, issuedAt:d(2025,3,30), purposeNote:'Topping up after assembly oil settling', createdAt:d(2025,3,30), updatedAt:d(2025,3,30) },
      { id:uid(), workOrderId:wo1Id, projectId:proj1Id, materialCode:'MAT-GASKET-001', description:'PTFE Gasket DN50',                   quantityIssued:2,   unit:'nos',   issuedById:engId, issuedAt:d(2025,4,5),  purposeNote:'Replacement of leaking bottom valve gasket', createdAt:d(2025,4,5), updatedAt:d(2025,4,5) },
    ],

    /* ── Daily Reports ──────────────────────────────────────── */
    dailyReports: [
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, reportDate:d(2025,4,2), reportNo:'DR-2025-001-082', preparedById:engId, weatherCondition:'Sunny, 31°C', manpowerCount:8, activitiesCompleted:['Oil sampling completed','BDV test — 5 readings','Insulation resistance test HV-E','Water content test'], activitiesPlanned:['Tan delta test','SFRA baseline'], issuesRaised:'Minor oil seep at bottom valve corrected', progress:25, createdAt:d(2025,4,2,17), updatedAt:d(2025,4,2) },
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, reportDate:d(2025,4,3), reportNo:'DR-2025-001-083', preparedById:engId, weatherCondition:'Partly cloudy, 29°C', manpowerCount:8, activitiesCompleted:['Megger IR test completed','All 3 winding combinations tested','Results recorded'], activitiesPlanned:['Tan delta test','Turns ratio test'], issuesRaised:'None', progress:38, createdAt:d(2025,4,3,17), updatedAt:d(2025,4,3) },
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, reportDate:d(2025,4,4), reportNo:'DR-2025-001-084', preparedById:engId, weatherCondition:'Overcast, 27°C', manpowerCount:10, activitiesCompleted:['Tan delta test started','Doble M4000 set up','HV winding tan delta complete'], activitiesPlanned:['LV winding tan delta','Turns ratio full range'], issuesRaised:'Ambient humidity 68% — exceeded limit; test paused for 1 hour', progress:48, createdAt:d(2025,4,4,17), updatedAt:d(2025,4,4) },
    ],

    /* ── Punch List ─────────────────────────────────────────── */
    punchItems: [
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, transformerId:t1Id, punchCode:'PL-2025-001', description:'Buchholz relay cover not painted — bare metal exposed', category:'COSMETIC',  severity:'LOW',    status:'OPEN',     raisedById:qaId,  raisedAt:d(2025,4,3), dueDate:d(2025,4,20), responsibleParty:'ABB India', photoUrls:[], createdAt:d(2025,4,3), updatedAt:d(2025,4,3) },
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, transformerId:t1Id, punchCode:'PL-2025-002', description:'Rating plate nameplate — vector group diagram missing',   category:'DOCUMENTATION', severity:'MEDIUM', status:'CLOSED',   raisedById:qaId,  raisedAt:d(2025,4,3), dueDate:d(2025,4,12), resolvedAt:d(2025,4,10), responsibleParty:'ABB India', resolution:'New nameplate affixed.', createdAt:d(2025,4,3), updatedAt:d(2025,4,10) },
      { id:uid(), projectId:proj1Id, workOrderId:wo2Id, transformerId:t2Id, punchCode:'PL-2025-003', description:'OLTC motor heater not functional — terminal box cold',    category:'ELECTRICAL', severity:'HIGH',   status:'OPEN',     raisedById:engId, raisedAt:d(2025,4,12), dueDate:d(2025,4,18), responsibleParty:'ABB India', photoUrls:[], createdAt:d(2025,4,12), updatedAt:d(2025,4,12) },
    ],

    /* ── Documents ──────────────────────────────────────────── */
    documents: [
      { id:uid(), projectId:proj1Id, transformerId:t1Id, docCode:'DOC-2025-001', title:'Factory Acceptance Test (FAT) Report — T1-PNQ-001', category:'TEST_REPORT',   fileType:'PDF', fileSize:4200000, uploadedById:engId, uploadedAt:d(2025,2,15), version:'1.0', status:'APPROVED', approvedById:qaId, approvedAt:d(2025,2,20), tags:['FAT','Test Report','ABB'], createdAt:d(2025,2,15), updatedAt:d(2025,2,20) },
      { id:uid(), projectId:proj1Id, transformerId:t1Id, docCode:'DOC-2025-002', title:'Transformer Test Certificate IEC 60076',                category:'CERTIFICATE',  fileType:'PDF', fileSize:2800000, uploadedById:engId, uploadedAt:d(2025,2,15), version:'1.0', status:'APPROVED', approvedById:qaId, approvedAt:d(2025,2,18), tags:['Certificate','IEC 60076'], createdAt:d(2025,2,15), updatedAt:d(2025,2,18) },
      { id:uid(), projectId:proj1Id, docCode:'DOC-2025-003', title:'Pre-Commissioning Procedure Rev 3',                       category:'PROCEDURE',    fileType:'PDF', fileSize:1500000, uploadedById:hqId,  uploadedAt:d(2025,3,1),  version:'3.0', status:'APPROVED', approvedById:hqId,  approvedAt:d(2025,3,5),  tags:['Procedure','Commissioning'], createdAt:d(2025,3,1), updatedAt:d(2025,3,5) },
      { id:uid(), projectId:proj1Id, docCode:'DOC-2025-004', title:'Single Line Diagram — Pune 400kV GIS',                   category:'DRAWING',      fileType:'DWG', fileSize:8500000, uploadedById:hqId,  uploadedAt:d(2025,1,20), version:'2.1', status:'APPROVED', approvedById:hqId,  approvedAt:d(2025,1,22), tags:['SLD','Drawing','400kV'], createdAt:d(2025,1,20), updatedAt:d(2025,1,22) },
    ],

    /* ── Training ───────────────────────────────────────────── */
    trainingCourses: [
      { id:course1Id, courseCode:'TRG-001', title:'EHV Transformer Pre-Commissioning Safety',       category:'SAFETY',      durationHours:8,  mandatory:true,  expiryMonths:12, conductedById:safetyId, createdAt:d(2025,1,5), updatedAt:d(2025,1,5) },
      { id:course2Id, courseCode:'TRG-002', title:'IEC 60076 Transformer Testing Techniques',       category:'TECHNICAL',   durationHours:16, mandatory:true,  expiryMonths:24, conductedById:engId,    createdAt:d(2025,1,5), updatedAt:d(2025,1,5) },
      { id:uid(),     courseCode:'TRG-003', title:'Permit to Work System & LOTO Procedures',        category:'SAFETY',      durationHours:4,  mandatory:true,  expiryMonths:12, conductedById:safetyId, createdAt:d(2025,1,5), updatedAt:d(2025,1,5) },
      { id:uid(),     courseCode:'TRG-004', title:'DGA Analysis & Rogers Ratio Interpretation',     category:'TECHNICAL',   durationHours:8,  mandatory:false, expiryMonths:36, conductedById:engId,    createdAt:d(2025,1,5), updatedAt:d(2025,1,5) },
    ],

    trainingRecords: [
      { id:uid(), courseId:course1Id, userId:engId,    trainingDate:d(2025,2,5),  score:92, status:'PASSED', certificateNo:'CERT-TRG-001-ENG', expiryDate:d(2026,2,5),  trainedById:safetyId, createdAt:d(2025,2,5), updatedAt:d(2025,2,5) },
      { id:uid(), courseId:course1Id, userId:qaId,     trainingDate:d(2025,2,5),  score:88, status:'PASSED', certificateNo:'CERT-TRG-001-QA',  expiryDate:d(2026,2,5),  trainedById:safetyId, createdAt:d(2025,2,5), updatedAt:d(2025,2,5) },
      { id:uid(), courseId:course2Id, userId:engId,    trainingDate:d(2025,2,12), score:95, status:'PASSED', certificateNo:'CERT-TRG-002-ENG', expiryDate:d(2027,2,12), trainedById:engId,    createdAt:d(2025,2,12), updatedAt:d(2025,2,12) },
      { id:uid(), courseId:course2Id, userId:qaId,     trainingDate:d(2025,2,12), score:91, status:'PASSED', certificateNo:'CERT-TRG-002-QA',  expiryDate:d(2027,2,12), trainedById:engId,    createdAt:d(2025,2,12), updatedAt:d(2025,2,12) },
    ],

    /* ── Shift Handovers ────────────────────────────────────── */
    shiftHandovers: [
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, shiftDate:d(2025,4,4), shiftType:'DAY', outgoingEngineer:engId, incomingEngineer:engId, workCompleted:'Tan delta test HV winding completed. Doble M4000 set up and calibrated.', workPending:'LV winding tan delta remaining. TTR test planned tomorrow.', safetyObservations:'Safety perimeter tape re-checked at shift change.', openDefects:[defect1Id], handoverTime:d(2025,4,4,18), acknowledgedAt:d(2025,4,4,18,15), status:'ACKNOWLEDGED', createdAt:d(2025,4,4,18), updatedAt:d(2025,4,4,18,15) },
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, shiftDate:d(2025,4,5), shiftType:'DAY', outgoingEngineer:engId, incomingEngineer:engId, workCompleted:'LV winding tan delta complete. All readings within limits. TTR check all 33 tap positions started.', workPending:'TTR check 7 positions remaining. SFRA baseline measurement scheduled.', safetyObservations:'No incidents.', openDefects:[defect1Id], handoverTime:d(2025,4,5,18), acknowledgedAt:d(2025,4,5,18,10), status:'ACKNOWLEDGED', createdAt:d(2025,4,5,18), updatedAt:d(2025,4,5,18,10) },
    ],

    /* ── Cost Budgets & Actuals ──────────────────────────────── */
    costBudgets: [
      { id:uid(), projectId:proj1Id, category:'MANPOWER',    description:'Field engineering manpower (12 months)', budgetAmount:8400000,  currency:'INR', periodStart:d(2025,1,15), periodEnd:d(2025,12,31), createdAt:d(2025,1,15), updatedAt:d(2025,1,15) },
      { id:uid(), projectId:proj1Id, category:'EQUIPMENT',   description:'Test equipment hire & calibration',       budgetAmount:1200000,  currency:'INR', periodStart:d(2025,1,15), periodEnd:d(2025,12,31), createdAt:d(2025,1,15), updatedAt:d(2025,1,15) },
      { id:uid(), projectId:proj1Id, category:'CONSUMABLES', description:'Oils, gaskets, consumables',              budgetAmount:480000,   currency:'INR', periodStart:d(2025,1,15), periodEnd:d(2025,12,31), createdAt:d(2025,1,15), updatedAt:d(2025,1,15) },
      { id:uid(), projectId:proj2Id, category:'MANPOWER',    description:'Field engineering manpower (7 months)',   budgetAmount:4900000,  currency:'INR', periodStart:d(2025,3,1),  periodEnd:d(2025,9,30),  createdAt:d(2025,3,1),  updatedAt:d(2025,3,1)  },
    ],

    costActuals: [
      { id:uid(), projectId:proj1Id, category:'MANPOWER',    description:'April 2025 manpower cost',  amount:700000, currency:'INR', billDate:d(2025,4,30), poNumber:'PO-MAN-001', approvedById:hqId, createdAt:d(2025,4,30), updatedAt:d(2025,4,30) },
      { id:uid(), projectId:proj1Id, category:'EQUIPMENT',   description:'Doble M4000 hire — April',  amount:85000,  currency:'INR', billDate:d(2025,4,30), poNumber:'PO-EQP-001', approvedById:hqId, createdAt:d(2025,4,30), updatedAt:d(2025,4,30) },
      { id:uid(), projectId:proj1Id, category:'CONSUMABLES', description:'Oil topping up — 350L',     amount:33250,  currency:'INR', billDate:d(2025,3,30), poNumber:'PO-CON-001', approvedById:hqId, createdAt:d(2025,3,30), updatedAt:d(2025,3,30) },
    ],

    /* ── Milestones ─────────────────────────────────────────── */
    milestones: [
      { id:milestone1Id, projectId:proj1Id, milestoneCode:'MS-001', title:'Transformer Arrival at Site',          dueDate:d(2025,2,28), completedDate:d(2025,3,2),  status:'COMPLETED', linkedPaymentPct:15, responsibleId:hqId,  createdAt:d(2025,1,20), updatedAt:d(2025,3,2)  },
      { id:milestone2Id, projectId:proj1Id, milestoneCode:'MS-002', title:'Pre-Commissioning Tests Complete',     dueDate:d(2025,4,30), completedDate:null,          status:'IN_PROGRESS',linkedPaymentPct:20, responsibleId:engId, createdAt:d(2025,1,20), updatedAt:d(2025,4,1)  },
      { id:milestone3Id, projectId:proj1Id, milestoneCode:'MS-003', title:'Commissioning & Energisation',         dueDate:d(2025,7,31), completedDate:null,          status:'NOT_STARTED',linkedPaymentPct:30, responsibleId:engId, createdAt:d(2025,1,20), updatedAt:d(2025,1,20) },
      { id:uid(),        projectId:proj1Id, milestoneCode:'MS-004', title:'Provisional Acceptance Certificate',   dueDate:d(2025,9,30), completedDate:null,          status:'NOT_STARTED',linkedPaymentPct:25, responsibleId:hqId,  createdAt:d(2025,1,20), updatedAt:d(2025,1,20) },
      { id:uid(),        projectId:proj2Id, milestoneCode:'MS-P2-001', title:'Auto-Transformer Installation Complete',dueDate:d(2025,6,30), completedDate:null,          status:'NOT_STARTED',linkedPaymentPct:25, responsibleId:engId, createdAt:d(2025,3,5),  updatedAt:d(2025,3,5)  },
    ],

    /* ── Hot Work Permits ───────────────────────────────────── */
    hotWorkPermits: [
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, permitNo:'HWP-2025-001', title:'Welding of earth bus bracket', location:'T1 transformer plinth, north side', hotWorkType:'WELDING', fireWatchRequired:true, fireWatchPersonId:safetyId, authorizedById:safetyId, issuedToId:engId, validFrom:d(2025,3,28,9), validTo:d(2025,3,28,17), precautions:['Fire extinguisher 2m','Welding screen','Remove oil-soaked materials','Continuous fire watch for 1hr post work'], status:'CLOSED', createdAt:d(2025,3,27), updatedAt:d(2025,3,28,18) },
    ],

    /* ── Visitors ───────────────────────────────────────────── */
    visitors: [
      { id:uid(), projectId:proj1Id, visitorName:'Suresh Menon',     organisation:'PGCIL',         designation:'EIC',              purpose:'Witness pre-commissioning tests', vehicleNo:'MH12-AB-1234', inductionCompleted:true, inductionById:safetyId, entryTime:d(2025,4,3,9), exitTime:d(2025,4,3,17,30), escortedById:engId, badgeNo:'VIS-001', createdAt:d(2025,4,3), updatedAt:d(2025,4,3) },
      { id:uid(), projectId:proj1Id, visitorName:'Kavitha Rao',      organisation:'RITES Ltd',     designation:'TPI Inspector',    purpose:'TPI inspection — pre-commissioning', vehicleNo:'MH14-CD-5678', inductionCompleted:true, inductionById:safetyId, entryTime:d(2025,4,4,8,30), exitTime:d(2025,4,4,18), escortedById:qaId, badgeNo:'VIS-002', createdAt:d(2025,4,4), updatedAt:d(2025,4,4) },
      { id:uid(), projectId:proj1Id, visitorName:'Rajan Pillai',     organisation:'ABB HQ',        designation:'Product Specialist',purpose:'Technical review of Tan Delta results', vehicleNo:'MH01-EF-9012', inductionCompleted:true, inductionById:safetyId, entryTime:d(2025,4,5,10), exitTime:d(2025,4,5,16), escortedById:engId, badgeNo:'VIS-003', createdAt:d(2025,4,5), updatedAt:d(2025,4,5) },
    ],

    /* ── Toolbox Talks ──────────────────────────────────────── */
    toolboxTalks: [
      { id:tbt1Id, projectId:proj1Id, workOrderId:wo1Id, tbtNo:'TBT-2025-001', topic:'Oil Spill Prevention & Response', conductedById:safetyId, date:d(2025,4,2,7,30), duration:20, attendees:[engId, qaId], keyPoints:['Always close valves before disconnecting hoses','Absorbent granules at sampling station','Spill response — contain, report, record'], actionItems:['Sampling kit to include drip tray'], status:'COMPLETED', createdAt:d(2025,4,2,7,30), updatedAt:d(2025,4,2) },
      { id:uid(),  projectId:proj1Id, workOrderId:wo1Id, tbtNo:'TBT-2025-002', topic:'Working at Height — Scaffolding Safety', conductedById:safetyId, date:d(2025,4,7,7,30), duration:25, attendees:[engId, qaId], keyPoints:['All planks to be tied at both ends','Full body harness mandatory above 2m','Supervisor sign-off before work starts'], actionItems:['Safety officer to inspect scaffolding before each shift'], status:'COMPLETED', createdAt:d(2025,4,7,7,30), updatedAt:d(2025,4,7) },
      { id:uid(),  projectId:proj1Id, tbtNo:'TBT-2025-003', topic:'PTW System Awareness Refresher', conductedById:safetyId, date:d(2025,4,14,7,30), duration:15, attendees:[engId, qaId], keyPoints:['No work to start without valid PTW','PTW must be physically present at work location','Any scope change needs re-issue of PTW'], actionItems:[], status:'COMPLETED', createdAt:d(2025,4,14), updatedAt:d(2025,4,14) },
    ],

    /* ── Health Index ───────────────────────────────────────── */
    healthSnapshots: [
      { id:uid(), transformerId:t1Id, calculatedAt:d(2025,4,15), overallScore:72, drScore:88, oilScore:76, electricalScore:82, thermalScore:65, mechanicalScore:70, condition:'GOOD', scoringMethod:'IEC_62272', calculatedById:engId, notes:'TDCG slightly elevated — monitor monthly', createdAt:d(2025,4,15), updatedAt:d(2025,4,15) },
      { id:uid(), transformerId:t2Id, calculatedAt:d(2025,4,10), overallScore:91, drScore:95, oilScore:92, electricalScore:93, thermalScore:88, mechanicalScore:90, condition:'EXCELLENT', scoringMethod:'IEC_62272', calculatedById:engId, notes:'All parameters within healthy range', createdAt:d(2025,4,10), updatedAt:d(2025,4,10) },
    ],

    /* ── Energy Meter Readings ──────────────────────────────── */
    meterReadings: [
      { id:uid(), transformerId:t1Id, meterTag:'EM-T1-HV', readingDate:d(2025,4,1), kwhImport:0,      kwhExport:0,     kvarh:0,     pf:0,    voltageL1:399.8, voltageL2:400.2, voltageL3:400.1, currentL1:0,   notes:'Pre-energisation', recordedById:engId, createdAt:d(2025,4,1) },
      { id:uid(), transformerId:t2Id, meterTag:'EM-T2-HV', readingDate:d(2025,4,10), kwhImport:18420, kwhExport:0,     kvarh:2210,  pf:0.97, voltageL1:399.5, voltageL2:400.0, voltageL3:399.8, currentL1:412, notes:'Normal operation', recordedById:engId, createdAt:d(2025,4,10) },
      { id:uid(), transformerId:t2Id, meterTag:'EM-T2-HV', readingDate:d(2025,4,15), kwhImport:27850, kwhExport:0,     kvarh:3380,  pf:0.97, voltageL1:400.1, voltageL2:399.9, voltageL3:400.3, currentL1:418, notes:'Normal operation', recordedById:engId, createdAt:d(2025,4,15) },
    ],

    /* ── Thermal Records ────────────────────────────────────── */
    thermalRecords: [
      { id:uid(), transformerId:t1Id, workOrderId:wo1Id, inspectionDate:d(2025,4,6), performedById:qaId, cameraModel:'FLIR T860', ambientTempC:29, maxHotspotC:52, hotspotLocation:'HV bushing A-phase terminal', referencePointC:28, deltaT:24, finding:'NORMAL', recommendation:'No action required. Continue monitoring.', imageCount:12, createdAt:d(2025,4,6), updatedAt:d(2025,4,6) },
      { id:uid(), transformerId:t2Id, workOrderId:wo2Id, inspectionDate:d(2025,4,13), performedById:qaId, cameraModel:'FLIR T860', ambientTempC:31, maxHotspotC:48, hotspotLocation:'OLTC drive mechanism housing', referencePointC:30, deltaT:18, finding:'NORMAL', recommendation:'No action required.', imageCount:8, createdAt:d(2025,4,13), updatedAt:d(2025,4,13) },
    ],

    /* ── OLTC Log & Settings ────────────────────────────────── */
    oltcLog: [
      { id:uid(), transformerId:t1Id, logDate:d(2025,4,5,10,30), operationType:'MANUAL_TEST', fromPosition:1,  toPosition:17, operationCount:16, motorCurrentA:4.2, timingMs:850, operatedById:engId, notes:'Full range test — forward', createdAt:d(2025,4,5) },
      { id:uid(), transformerId:t1Id, logDate:d(2025,4,5,11,15), operationType:'MANUAL_TEST', fromPosition:17, toPosition:1,  operationCount:16, motorCurrentA:4.1, timingMs:860, operatedById:engId, notes:'Full range test — reverse', createdAt:d(2025,4,5) },
      { id:uid(), transformerId:t2Id, logDate:d(2025,4,12,14,0), operationType:'AUTO',        fromPosition:10, toPosition:11, operationCount:1,  motorCurrentA:4.3, timingMs:840, operatedById:null,  notes:'Auto voltage regulation', createdAt:d(2025,4,12) },
    ],

    oltcSettings: [
      { id:uid(), transformerId:t1Id, nominalPosition:10, bandwidthPct:1.5, timeDelayS:30, maxOpsBeforeService:50000, currentOpCount:32, nextServiceDue:d(2026,4,1), make:'MR',  model:'OILTAP M', serialNo:'MR-20921', createdAt:d(2025,2,1), updatedAt:d(2025,4,5) },
      { id:uid(), transformerId:t2Id, nominalPosition:10, bandwidthPct:1.5, timeDelayS:30, maxOpsBeforeService:50000, currentOpCount:8,  nextServiceDue:d(2026,4,1), make:'ABB', model:'UCG',       serialNo:'UC-88211', createdAt:d(2025,2,1), updatedAt:d(2025,4,12) },
    ],

    /* ── Work Certificates ──────────────────────────────────── */
    workCertificates: [
      { id:wc1Id, workOrderId:wo1Id, projectId:proj1Id, transformerId:t1Id, certNo:'WCC-2025-001', title:'Pre-Commissioning Test Certificate — T1-PNQ-001', type:'PRE_COMMISSIONING', preparedById:engId, reviewedById:qaId, approvedById:hqId, approvedAt:d(2025,4,10), signedByManufacturer:true, signedByQA:true, signedByCustomer:false, signedByTPI:false, status:'PARTIALLY_SIGNED', validUntil:d(2025,12,31), createdAt:d(2025,4,8), updatedAt:d(2025,4,10) },
    ],

    /* ── Photo Log ──────────────────────────────────────────── */
    photoLog: [
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, transformerId:t1Id, stepId:step1Id, caption:'BDV test setup — BAUR DTA 100C connected to HV bushing sample valve', photoUrl:'photo_bdv_001.jpg', takenById:engId, takenAt:d(2025,4,2,10,30), category:'TEST_SETUP',   gpsLat:18.5204, gpsLng:73.8567, createdAt:d(2025,4,2) },
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, transformerId:t1Id, stepId:step1Id, caption:'Oil sample bottle with label — serial T1-PNQ-001-S001',              photoUrl:'photo_oil_001.jpg', takenById:qaId,  takenAt:d(2025,4,2,9,45),  category:'SAMPLE',        gpsLat:18.5204, gpsLng:73.8567, createdAt:d(2025,4,2) },
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, transformerId:t1Id, caption:'Buchholz relay — float stuck in intermediate position (Defect DEF-2025-001)',        photoUrl:'photo_defect_001.jpg', takenById:engId, takenAt:d(2025,4,3,15,20), category:'DEFECT', gpsLat:18.5204, gpsLng:73.8567, createdAt:d(2025,4,3) },
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, transformerId:t1Id, stepId:step2Id, caption:'Megger MIT1025 IR test — HV-LV configuration',                       photoUrl:'photo_ir_001.jpg',  takenById:engId, takenAt:d(2025,4,3,11,0),  category:'TEST_SETUP',    gpsLat:18.5204, gpsLng:73.8567, createdAt:d(2025,4,3) },
    ],

    /* ── Relay Tests ────────────────────────────────────────── */
    relayTests: [
      { id:uid(), projectId:proj1Id, workOrderId:wo2Id, transformerId:t2Id, relayTag:'R1-DIFF-87T', relayType:'DIFFERENTIAL_87T', make:'Siemens', model:'7UT86', testDate:d(2025,4,12), testedById:engId, pickupCurrentA:0.21, tripTimeMs:18, testStatus:'PASS', standardRef:'IEC 60255-151', notes:'Pickup and trip time within spec.', createdAt:d(2025,4,12), updatedAt:d(2025,4,12) },
      { id:uid(), projectId:proj1Id, workOrderId:wo2Id, transformerId:t2Id, relayTag:'R2-REF-64',  relayType:'REF_64',          make:'Siemens', model:'7SJ82', testDate:d(2025,4,12), testedById:engId, pickupCurrentA:0.05, tripTimeMs:35, testStatus:'PASS', standardRef:'IEC 60255-151', notes:'Restricted earth fault — pass.', createdAt:d(2025,4,12), updatedAt:d(2025,4,12) },
    ],

    /* ── Noise / Vibration Records ──────────────────────────── */
    noiseVibRecords: [
      { id:uid(), transformerId:t1Id, workOrderId:wo1Id, measurementDate:d(2025,4,6), measuredById:engId, noiseLevelDB:62.4, vibrationMms:0.8, measurementPoint:'1m from transformer tank wall, A-phase side', loadMVA:0, frequency:50, ambientNoiseLevelDB:38, instrument:'Brüel & Kjær 2270', standardRef:'IEC 60076-10', status:'PASS', createdAt:d(2025,4,6), updatedAt:d(2025,4,6) },
      { id:uid(), transformerId:t2Id, workOrderId:wo2Id, measurementDate:d(2025,4,13), measuredById:engId, noiseLevelDB:59.8, vibrationMms:0.6, measurementPoint:'1m from transformer tank wall', loadMVA:180, frequency:50, ambientNoiseLevelDB:36, instrument:'Brüel & Kjær 2270', standardRef:'IEC 60076-10', status:'PASS', createdAt:d(2025,4,13), updatedAt:d(2025,4,13) },
    ],

    /* ── Site Equipment ─────────────────────────────────────── */
    siteEquipment: [
      { id:equip1Id, equipCode:'EQP-001', name:'50T Mobile Crane',           category:'LIFTING',   make:'Liebherr', model:'LTM 1050-3.1', serialNo:'LH-50T-992', plateCapacity:'50T', status:'ACTIVE', projectId:proj1Id, mobilisedAt:d(2025,3,20), demobilisedAt:null, operatorId:engId, insuranceExpiry:d(2026,1,1), createdAt:d(2025,3,20), updatedAt:d(2025,3,20) },
      { id:equip2Id, equipCode:'EQP-002', name:'Oil Filtration Machine',      category:'OIL',      make:'Hering', model:'VFD 300/16',   serialNo:'HG-OFM-441', plateCapacity:'3000 L/hr', status:'ACTIVE', projectId:proj1Id, mobilisedAt:d(2025,3,25), demobilisedAt:null, operatorId:engId, insuranceExpiry:d(2025,12,31), createdAt:d(2025,3,25), updatedAt:d(2025,3,25) },
      { id:equip3Id, equipCode:'EQP-003', name:'110kV Test Transformer Set',  category:'TESTING',  make:'Haefely', model:'HV-110',       serialNo:'HV-110-2201', plateCapacity:'110kV / 5kVA', status:'ACTIVE', projectId:proj1Id, mobilisedAt:d(2025,4,1), demobilisedAt:null, operatorId:engId, insuranceExpiry:d(2026,3,31), createdAt:d(2025,4,1), updatedAt:d(2025,4,1) },
    ],

    equipmentLog: [
      { id:uid(), equipmentId:equip1Id, logDate:d(2025,3,22), activityType:'LIFT', description:'First transformer T1 lifted from low-bed trailer to plinth', operatedById:engId, supervisedById:hqId, hoursUsed:4, notes:'Lift completed without incident. All rigging certified.', createdAt:d(2025,3,22) },
      { id:uid(), equipmentId:equip2Id, logDate:d(2025,4,8),  activityType:'FILTRATION', description:'Pre-commissioning oil filtration run — T2 tank 52000L', operatedById:engId, supervisedById:engId, hoursUsed:18, notes:'BDV improved from 58kV to 76kV after filtration.', createdAt:d(2025,4,8) },
    ],

    /* ── Procurement Orders ─────────────────────────────────── */
    procurementOrders: [
      { id:proc1Id, projectId:proj1Id, poNumber:'PO-2025-001', title:'Transformer Oil — 1000L top-up stock', supplierName:'Apar Industries Ltd', supplierContact:'orders@apar.com', totalAmount:95000, currency:'INR', orderDate:d(2025,3,10), requiredDate:d(2025,3,28), deliveredDate:d(2025,3,26), status:'DELIVERED', approvedById:hqId, items:[{ description:'IEC 60296 Class II oil', qty:1000, unit:'litres', unitPrice:95 }], createdAt:d(2025,3,10), updatedAt:d(2025,3,26) },
      { id:proc2Id, projectId:proj1Id, poNumber:'PO-2025-002', title:'Replacement Buchholz Relay — T1',     supplierName:'ABB India Ltd',        supplierContact:'spares@in.abb.com', totalAmount:185000, currency:'INR', orderDate:d(2025,4,5), requiredDate:d(2025,4,20), deliveredDate:null, status:'ORDERED', approvedById:hqId, items:[{ description:'Buchholz Relay 25/50 DN flange', qty:1, unit:'nos', unitPrice:185000 }], createdAt:d(2025,4,5), updatedAt:d(2025,4,5) },
    ],

    /* ── Alarm Configs & Events ──────────────────────────────── */
    alarmConfigs: [
      { id:alarm1Id, transformerId:t1Id, alarmName:'High Oil Temperature',   parameter:'OIL_TEMP',     warningThreshold:75, tripThreshold:90, unit:'°C',  isActive:true, notifyUserIds:[engId, hqId], createdAt:d(2025,2,1), updatedAt:d(2025,2,1) },
      { id:alarm2Id, transformerId:t1Id, alarmName:'High Winding Temperature',parameter:'WINDING_TEMP', warningThreshold:100,tripThreshold:120,unit:'°C',  isActive:true, notifyUserIds:[engId, hqId], createdAt:d(2025,2,1), updatedAt:d(2025,2,1) },
      { id:alarm3Id, transformerId:t1Id, alarmName:'High Oil Moisture',       parameter:'OIL_MOISTURE',warningThreshold:12, tripThreshold:20,  unit:'ppm', isActive:true, notifyUserIds:[engId, qaId], createdAt:d(2025,2,1), updatedAt:d(2025,2,1) },
      { id:uid(),    transformerId:t2Id, alarmName:'High Oil Temperature',    parameter:'OIL_TEMP',     warningThreshold:75, tripThreshold:90, unit:'°C',  isActive:true, notifyUserIds:[engId, hqId], createdAt:d(2025,2,1), updatedAt:d(2025,2,1) },
    ],

    alarmEvents: [
      { id:uid(), alarmConfigId:alarm1Id, transformerId:t1Id, alarmType:'WARNING', value:76.2, threshold:75, triggeredAt:d(2025,3,15,14,22), acknowledgedById:engId, acknowledgedAt:d(2025,3,15,14,35), notes:'Ambient temp 38°C — normalised after evening cooling', status:'ACKNOWLEDGED', createdAt:d(2025,3,15) },
      { id:uid(), alarmConfigId:alarm3Id, transformerId:t1Id, alarmType:'WARNING', value:13.5, threshold:12, triggeredAt:d(2025,4,2,8,0),   acknowledgedById:engId, acknowledgedAt:d(2025,4,2,8,20),  notes:'Oil sampling confirmed 8.2ppm after test — sensor calibration checked', status:'CLOSED', createdAt:d(2025,4,2) },
    ],

    /* ── Failure Reports ────────────────────────────────────── */
    failureReports: [
      { id:uid(), transformerId:t1Id, projectId:proj1Id, reportNo:'FR-2025-001', title:'Buchholz relay float failure — T1-PNQ-001', failureDate:d(2025,4,3), detectedById:engId, failureMode:'MECHANICAL_FAILURE', component:'Buchholz Relay', subComponent:'Float mechanism', severity:'HIGH', rcaMethod:'5-WHY', rcaSummary:'Float spindle corroded due to moisture ingress through relay vent. Root cause: relay vent not protected during open storage at manufacturer yard (6 months). Corrective action: all relays to be stored sealed and inspected before installation.', correctiveActions:['Replace Buchholz relay','Issue storage standard for relay spares','Inspect second relay T2'], status:'OPEN', createdAt:d(2025,4,3), updatedAt:d(2025,4,5) },
    ],

    /* ── Insulation Aging Assessments ───────────────────────── */
    insulationAssessments: [
      { id:uid(), transformerId:t1Id, assessmentDate:d(2025,4,3), assessedById:engId, dpValue:980, irValue:154, tan_delta:0.0082, furanPpb:28, insulationClass:'A', agingFactor:1.0, estimatedRlifeYrs:35, recommendation:'Good condition. Continue scheduled monitoring every 2 years.', createdAt:d(2025,4,3), updatedAt:d(2025,4,3) },
      { id:uid(), transformerId:t2Id, assessmentDate:d(2025,4,10), assessedById:engId, dpValue:995, irValue:182, tan_delta:0.0065, furanPpb:12, insulationClass:'A', agingFactor:1.0, estimatedRlifeYrs:38, recommendation:'Excellent condition. Standard monitoring.', createdAt:d(2025,4,10), updatedAt:d(2025,4,10) },
    ],

    /* ── Spare Parts ────────────────────────────────────────── */
    spareParts: [
      { id:spare1Id, partCode:'SP-001', description:'Buchholz Relay 25/50 DN flange, double float', category:'PROTECTION', make:'EMB', partNo:'BF80.2-DN',  unitCost:175000, stockQty:1, minStock:1, location:'Site Store — Shelf A1', projectId:proj1Id, createdAt:d(2025,3,1), updatedAt:d(2025,4,5) },
      { id:spare2Id, partCode:'SP-002', description:'PTFE Spiral Wound Gasket DN50 PN16',            category:'SEALING',    make:'Flexitallic', partNo:'SWG-DN50', unitCost:380, stockQty:10, minStock:5, location:'Site Store — Shelf B2', projectId:proj1Id, createdAt:d(2025,3,1), updatedAt:d(2025,3,1) },
      { id:spare3Id, partCode:'SP-003', description:'Silica Gel Breather 5kg — self-indicating',      category:'MAINTENANCE',make:'Clariant', partNo:'SGB-5KG', unitCost:850, stockQty:4,  minStock:2, location:'Site Store — Shelf B3', projectId:proj1Id, createdAt:d(2025,3,1), updatedAt:d(2025,3,1) },
    ],

    sparePartsTransactions: [
      { id:uid(), partId:spare2Id, transactionType:'ISSUE',    quantity:2, projectId:proj1Id, workOrderId:wo1Id, issuedById:engId, issuedAt:d(2025,4,5), notes:'Bottom valve gasket replacement — DEF-2025-002', createdAt:d(2025,4,5) },
      { id:uid(), partId:spare3Id, transactionType:'ISSUE',    quantity:1, projectId:proj1Id, workOrderId:wo1Id, issuedById:engId, issuedAt:d(2025,4,8), notes:'Breather gel replacement — annual maintenance', createdAt:d(2025,4,8) },
      { id:uid(), partId:spare1Id, transactionType:'RECEIPT',  quantity:1, projectId:proj1Id, supplierId:'ABB India', receivedById:engId, receivedAt:d(2025,4,20), poRef:'PO-2025-002', notes:'Replacement relay received — pending installation', createdAt:d(2025,4,20) },
    ],

    /* ── Load Profile ───────────────────────────────────────── */
    loadReadings: [
      { id:uid(), transformerId:t2Id, readingTime:d(2025,4,10,0,0),  loadMVA:185, loadPct:59, pf:0.97, frequencyHz:50.01, hvVoltKV:400.1, lvVoltKV:220.2, recordedById:engId, createdAt:d(2025,4,10) },
      { id:uid(), transformerId:t2Id, readingTime:d(2025,4,10,6,0),  loadMVA:220, loadPct:70, pf:0.96, frequencyHz:49.99, hvVoltKV:400.0, lvVoltKV:220.0, recordedById:engId, createdAt:d(2025,4,10) },
      { id:uid(), transformerId:t2Id, readingTime:d(2025,4,10,12,0), loadMVA:280, loadPct:89, pf:0.95, frequencyHz:50.00, hvVoltKV:399.8, lvVoltKV:219.8, recordedById:engId, createdAt:d(2025,4,10) },
      { id:uid(), transformerId:t2Id, readingTime:d(2025,4,10,18,0), loadMVA:295, loadPct:94, pf:0.96, frequencyHz:49.98, hvVoltKV:399.6, lvVoltKV:219.5, recordedById:engId, createdAt:d(2025,4,10) },
    ],

    /* ── Weather Log ────────────────────────────────────────── */
    weatherLogs: [
      { id:uid(), projectId:proj1Id, logDate:d(2025,4,2),  tempC:31, humidity:62, windSpeedKmh:8,  windDirection:'SW', rainfall:0,   conditions:'Sunny',         recordedById:engId, createdAt:d(2025,4,2)  },
      { id:uid(), projectId:proj1Id, logDate:d(2025,4,3),  tempC:29, humidity:65, windSpeedKmh:12, windDirection:'W',  rainfall:0,   conditions:'Partly cloudy', recordedById:engId, createdAt:d(2025,4,3)  },
      { id:uid(), projectId:proj1Id, logDate:d(2025,4,4),  tempC:27, humidity:70, windSpeedKmh:18, windDirection:'SW', rainfall:2.4, conditions:'Overcast',      recordedById:engId, createdAt:d(2025,4,4)  },
      { id:uid(), projectId:proj1Id, logDate:d(2025,4,5),  tempC:30, humidity:58, windSpeedKmh:10, windDirection:'W',  rainfall:0,   conditions:'Clear',         recordedById:engId, createdAt:d(2025,4,5)  },
      { id:uid(), projectId:proj1Id, logDate:d(2025,4,15), tempC:33, humidity:55, windSpeedKmh:6,  windDirection:'NW', rainfall:0,   conditions:'Sunny, hot',    recordedById:engId, createdAt:d(2025,4,15) },
    ],

    /* ── Warranty Claims ────────────────────────────────────── */
    warrantyClaims: [
      { id:uid(), transformerId:t1Id, projectId:proj1Id, claimNo:'WC-2025-001', title:'Buchholz relay float failure — manufacturing defect', description:'Buchholz relay float found corroded due to inadequate sealing at manufacture. Float spindle seized. Unit non-functional on arrival.', claimType:'MANUFACTURING_DEFECT', claimedAmount:185000, currency:'INR', claimDate:d(2025,4,5), supplierRef:'ABB India Ltd', warrantyExpiryDate:d(2027,2,28), status:'SUBMITTED', submittedById:hqId, createdAt:d(2025,4,5), updatedAt:d(2025,4,5) },
    ],

    /* ── Cable Tests ────────────────────────────────────────── */
    cableTests: [
      { id:uid(), projectId:proj1Id, workOrderId:wo1Id, cableTag:'CAB-HV-001', cableType:'XLPE 400kV', cableRoute:'T1 HV terminal to 400kV GIS Bay-1', conductorCrossSection:630, voltageRatingKV:400, testType:'HV_WITHSTAND', testVoltageKV:520, testDurationMin:60, leakageCurrentUa:12, resultStatus:'PASS', testedById:engId, testDate:d(2025,4,9), standardRef:'IEC 60840', createdAt:d(2025,4,9), updatedAt:d(2025,4,9) },
    ],

    /* ── Oil Treatment Logs ─────────────────────────────────── */
    oilTreatmentLogs: [
      { id:uid(), transformerId:t2Id, workOrderId:wo2Id, treatmentDate:d(2025,4,8), treatmentType:'HOT_OIL_CIRCULATION', machineId:equip2Id, durationHours:18, oilVolumeLitres:52000, oilTempC:65, vacuumMbar:0.5, flowRateLph:3000, bdvBeforeKV:58, bdvAfterKV:76, moistureBeforePpm:14, moistureAfterPpm:6, operatorId:engId, supervisorId:engId, status:'COMPLETED', createdAt:d(2025,4,8), updatedAt:d(2025,4,8) },
    ],

    /* ── Erection Log ───────────────────────────────────────── */
    erectionLogs: [
      { id:uid(), transformerId:t1Id, workOrderId:wo3Id, projectId:proj1Id, activityDate:d(2025,3,20), activity:'FOUNDATION_CIVIL_CHECK', description:'Foundation level survey — all 4 corners within ±1.5mm. Anchor bolts verified.', performedById:engId, supervisedById:hqId, status:'COMPLETED', attachmentUrls:[], createdAt:d(2025,3,20), updatedAt:d(2025,3,20) },
      { id:uid(), transformerId:t1Id, workOrderId:wo3Id, projectId:proj1Id, activityDate:d(2025,3,22), activity:'MAIN_TANK_PLACEMENT',    description:'315MVA main tank lifted off low-bed and placed on foundation. 50T crane used. Settling bolts tightened to 250Nm.', performedById:engId, supervisedById:hqId, status:'COMPLETED', attachmentUrls:[], createdAt:d(2025,3,22), updatedAt:d(2025,3,22) },
      { id:uid(), transformerId:t1Id, workOrderId:wo3Id, projectId:proj1Id, activityDate:d(2025,3,25), activity:'BUSHING_INSTALLATION',  description:'HV bushings 400kV A/B/C installed. Torque verified. All 4 tap changer connectors fitted.', performedById:engId, supervisedById:hqId, status:'COMPLETED', attachmentUrls:[], createdAt:d(2025,3,25), updatedAt:d(2025,3,25) },
      { id:uid(), transformerId:t1Id, workOrderId:wo3Id, projectId:proj1Id, activityDate:d(2025,3,28), activity:'OIL_FILLING',            description:'Oil filling commenced from storage tanker. 52000L IEC 60296 Class II oil charged under vacuum. Final vacuum <0.5 mbar.', performedById:engId, supervisedById:hqId, status:'COMPLETED', attachmentUrls:[], createdAt:d(2025,3,28), updatedAt:d(2025,3,28) },
    ],

    /* ── Handover Reports ───────────────────────────────────── */
    handoverReports: [
      { id:uid(), projectId:proj4Id, transformerId:null, reportNo:'HOR-2024-001', title:'Final Handover Report — TPDDL Rithala 66kV Replacement', preparedById:hqId, reviewedById:adminId, customerSignatoryName:'Mr Anand Kapoor, GM-Electrical, TPDDL', customerSignedAt:d(2024,12,5), pacDate:d(2024,12,5), dlpMonths:12, dlpEndDate:d(2025,12,5), outstandingPunchItems:0, status:'SIGNED', createdAt:d(2024,12,1), updatedAt:d(2024,12,5) },
    ],

    /* ── Performance Tests ──────────────────────────────────── */
    performanceTests: [
      { id:uid(), transformerId:t2Id, workOrderId:wo2Id, projectId:proj1Id, testDate:d(2025,4,14), testType:'LOAD_LOSS',      conductedById:engId, loadKW:690, noLoadKW:85, impedancePct:12.1, measuredTempC:75, referenceTemp:75, resultStatus:'PASS', standardRef:'IEC 60076-1', notes:'Load loss within 5% of guaranteed value.', createdAt:d(2025,4,14) },
      { id:uid(), transformerId:t2Id, workOrderId:wo2Id, projectId:proj1Id, testDate:d(2025,4,14), testType:'NO_LOAD_LOSS',   conductedById:engId, loadKW:null, noLoadKW:82, impedancePct:null, measuredTempC:25, referenceTemp:75, resultStatus:'PASS', standardRef:'IEC 60076-1', notes:'No-load loss within guaranteed value.', createdAt:d(2025,4,14) },
    ],

    /* ── Substation Bays ────────────────────────────────────── */
    substationBays: [
      { id:subBay1Id, projectId:proj1Id, bayId:'BAY-01', bayName:'400kV Bus-1 T1 Transformer Bay', bayType:'TRANSFORMER',  voltageKV:400, status:'COMMISSIONED', transformerId:t1Id, cbTag:'CB-400-BAY01', ds1Tag:'DS-400-BAY01-L', ds2Tag:'DS-400-BAY01-R', earthSwitchTag:'ES-400-BAY01', ctRatio:'400/1A', ptRatio:'400kV/√3 / 110V/√3', createdAt:d(2025,1,20), updatedAt:d(2025,4,10) },
      { id:subBay2Id, projectId:proj1Id, bayId:'BAY-02', bayName:'400kV Bus-1 T2 Transformer Bay', bayType:'TRANSFORMER',  voltageKV:400, status:'COMMISSIONING', transformerId:t2Id, cbTag:'CB-400-BAY02', ds1Tag:'DS-400-BAY02-L', ds2Tag:'DS-400-BAY02-R', earthSwitchTag:'ES-400-BAY02', ctRatio:'400/1A', ptRatio:'400kV/√3 / 110V/√3', createdAt:d(2025,1,20), updatedAt:d(2025,4,1) },
      { id:uid(),     projectId:proj1Id, bayId:'BAY-03', bayName:'220kV Bus T1 Secondary Bay',     bayType:'BUS_COUPLER',  voltageKV:220, status:'COMMISSIONED', transformerId:t1Id, cbTag:'BC-220-BAY03', createdAt:d(2025,1,20), updatedAt:d(2025,4,10) },
    ],

    /* ── Partial Discharge Tests (IEC 60270 / IEC 60076-3) ──── */
    pdTests: [
      { id:uid(), transformerId:t1Id, workOrderId:wo1Id, projectId:proj1Id, testNo:'PDT-2025-001',
        testDate:d(2025,4,7), standard:'IEC 60270', instrument:'Omicron MPD 600', testCircuit:'DIRECT',
        backgroundNoisePc:2.5,
        umKV:400, testVoltageUmSqrt3KV:231, pdAtUmSqrt3Pc:45,
        testVoltage15UmKV:346, pdAt15UmPc:180,
        pdivKV:220, pdevKV:195,
        oilTempC:45, conductedById:qaId,
        resultStatus:'PASS', // 45pC < 100pC limit
        notes:'PD levels well within IEC 60076-3 limits. PDIV healthy at 220kV.', createdAt:d(2025,4,7), updatedAt:d(2025,4,7) },
    ],

    /* ── Dielectric Tests (IEC 60076-3) ─────────────────────── */
    dielectricTests: [
      { id:uid(), transformerId:t1Id, workOrderId:wo1Id, projectId:proj1Id, testNo:'DT-2025-001',
        testDate:d(2025,4,8), testType:'ACWT', standard:'IEC 60076-3',
        instrument:'Haefely HV-110 Test Set', ambientTempC:28, oilTempC:46,
        appliedVoltageKVrms:570, testDurationS:60,
        result:'WITHSTAND', resultStatus:'PASS',
        notes:'Applied voltage test 570kVrms / 60s — full withstand. No disruptive discharge.',
        conductedById:qaId, createdAt:d(2025,4,8), updatedAt:d(2025,4,8) },
      { id:uid(), transformerId:t2Id, workOrderId:wo2Id, projectId:proj1Id, testNo:'DT-2025-002',
        testDate:d(2025,4,13), testType:'LI_FULL', standard:'IEC 60076-3',
        instrument:'Haefely PSURGE 2000', ambientTempC:30, oilTempC:48,
        crestVoltageKVp:1300, frontTimeUs:1.2, tailTimeUs:50, numberOfShots:3,
        result:'WITHSTAND', resultStatus:'PASS',
        notes:'Lightning impulse 1300kVp — 3 positive shots. All withstood.',
        conductedById:qaId, createdAt:d(2025,4,13), updatedAt:d(2025,4,13) },
    ],

    /* ── Bushing Tests (IEC 60137) ───────────────────────────── */
    bushingTests: [
      { id:uid(), transformerId:t1Id, workOrderId:wo1Id, projectId:proj1Id, testNo:'BT-2025-001',
        assessmentDate:d(2025,4,6), standard:'IEC 60137',
        instrument:'Doble M4000', testVoltageKV:10, ambientTempC:28, oilTempC:45,
        bushings:[
          { tag:'HV-A', type:'HV', voltageClassKV:400, bushingType:'OIP', factoryC1pF:582, measuredC1pF:585, factoryTanD1Pct:0.28, measuredTanD1Pct:0.31, factoryC2pF:null, measuredC2pF:null, deltaC1Pct:0.52, result:'PASS' },
          { tag:'HV-B', type:'HV', voltageClassKV:400, bushingType:'OIP', factoryC1pF:580, measuredC1pF:582, factoryTanD1Pct:0.27, measuredTanD1Pct:0.30, factoryC2pF:null, measuredC2pF:null, deltaC1Pct:0.34, result:'PASS' },
          { tag:'HV-C', type:'HV', voltageClassKV:400, bushingType:'OIP', factoryC1pF:579, measuredC1pF:581, factoryTanD1Pct:0.29, measuredTanD1Pct:0.32, factoryC2pF:null, measuredC2pF:null, deltaC1Pct:0.35, result:'PASS' },
          { tag:'LV-a', type:'LV', voltageClassKV:220, bushingType:'OIP', factoryC1pF:920, measuredC1pF:924, factoryTanD1Pct:0.22, measuredTanD1Pct:0.24, deltaC1Pct:0.43, result:'PASS' },
        ],
        overallResult:'PASS', notes:'All bushings within IEC 60137 alarm levels. Max tan δ 0.32% < 0.40% limit.',
        conductedById:qaId, createdAt:d(2025,4,6), updatedAt:d(2025,4,6) },
    ],

    /* ── Short Circuit Records (IEC 60076-5) ─────────────────── */
    shortCircuitRecords: [],

    /* ── Loading Guide Calculations (IEC 60076-7) ───────────── */
    loadingCalculations: [
      { id:uid(), transformerId:t2Id, calculatedById:engId,
        mva:315, coolingType:'OFAF', ratedTopOilRiseDegC:40, ratedWindingGradientDegC:23,
        hotSpotFactor:1.3, ratioR:6.0, oilTimeconstantMin:90,
        ambientTempC:35, loadFactorPu:0.89, operatingHours:24,
        emergencyEnabled:false,
        // Results
        topOilRiseDegC:37.8, topOilTempC:72.8, hotspotTempC:97.5,
        agingFactor:0.97, lolPuHrs:23.3,
        assessment:'NORMAL', standardRef:'IEC 60076-7',
        createdAt:d(2025,4,10), updatedAt:d(2025,4,10) },
    ],

    /* ── Oil Quality Tests (IEC 60296 / IEC 60422) ───────────── */
    oilQualityTests: [
      { id:uid(), transformerId:t1Id, workOrderId:wo1Id, projectId:proj1Id,
        reportNo:'OQ-2025-001', sampleDate:d(2025,4,2), labName:'ERDA Vadodara', sampleMethod:'BOTTOM', receivedDate:d(2025,4,4),
        appearance:'CLEAR', colorASTM:'L0.5', densityKgM3:862, viscosity40C:9.8,
        flashPointC:148, pourPointC:-42,
        bdvAvgKV:74, waterContentPpm:8.2, tanDelta90C:0.00048,
        tan_mgKOHg:0.008, iftMNm:38.2, inhibitorPct:0.22, pcbMgKg:0, furanUgL:28,
        overallResult:'SATISFACTORY',
        notes:'All parameters excellent. New oil quality. IEC 60296 Class II compliant.',
        conductedById:qaId, createdAt:d(2025,4,4), updatedAt:d(2025,4,4) },
      { id:uid(), transformerId:t2Id, workOrderId:wo2Id, projectId:proj1Id,
        reportNo:'OQ-2025-002', sampleDate:d(2025,4,8), labName:'CPRI Bangalore', sampleMethod:'BOTTOM', receivedDate:d(2025,4,10),
        appearance:'CLEAR', colorASTM:'L0.5', densityKgM3:858, viscosity40C:9.2,
        flashPointC:150, pourPointC:-44,
        bdvAvgKV:76, waterContentPpm:6.1, tanDelta90C:0.00038,
        tan_mgKOHg:0.006, iftMNm:40.1, inhibitorPct:0.23, pcbMgKg:0, furanUgL:12,
        overallResult:'SATISFACTORY',
        notes:'Post-filtration oil. All values excellent.',
        conductedById:qaId, createdAt:d(2025,4,10), updatedAt:d(2025,4,10) },
    ],

    /* ── Protection Settings Register (IEC 60255) ────────────── */
    protectionSettings: [
      { id:uid(), transformerId:t2Id, workOrderId:wo2Id, projectId:proj1Id,
        regNo:'PSR-2025-001', revisionNo:'Rev.01',
        relayMake:'Siemens', relayModel:'7UT86', relaySerialNo:'SIE-7UT-20218', firmwareVersion:'V4.83',
        preparedById:engId, reviewedById:qaId, approvedById:hqId,
        approvedAt:d(2025,4,14), status:'APPROVED', standardRef:'IEC 60255-151',
        differential87T:{
          ctRatioHV:'400/1A', ctRatioLV:'800/1A', nominalCurrentA:455,
          minPickupPct:25, slope1Pct:30, slope2Pct:60, bpI1Pu:1.5, bpI2Pu:4.0,
          inrush2ndHarPct:15, inrush5thHarPct:35, highSetPu:8.0, tripTimeMs:18
        },
        ref64:{
          ctRatio:'1200/1A', pickupPct:10, timeDelayMs:20, stabResistOhm:150
        },
        overCurrent5051:{
          hv:{ ctRatio:'400/1A', phasePickupA:550, tms:0.3, curve:'STANDARD_INVERSE', instantPickupA:5000, instantDelayMs:50 },
          lv:{ ctRatio:'800/1A', phasePickupA:1100, tms:0.2, curve:'STANDARD_INVERSE', instantPickupA:10000, instantDelayMs:50 }
        },
        tempAlarms:{
          otiAlarmC:85, otiTripC:95, wtiAlarmC:100, wtiTripC:115,
          buchholzSurgeMps:0.9, prdTripKPa:70, oilLevelAlarmPct:30
        },
        voltageFrequency:{
          ov59PickupPct:110, ov59DelayS:1.0,
          uv27PickupPct:85,  uv27DelayS:2.0,
          of81PickupHz:50.5, of81DelayS:0.5,
          uf81PickupHz:49.5, uf81DelayS:0.5
        },
        createdAt:d(2025,4,12), updatedAt:d(2025,4,14) },
    ],

    /* ── Efficiency Calculations (IEC 60076-1) ───────────────── */
    efficiencyCalcs: [
      { id:uid(), transformerId:t1Id, mva:315, noLoadW:57000, loadLossW:860000,
        powerFactor:0.9, impedancePct:12.0, source:'FACTORY_TEST',
        notes:'From FAT test certificate — ABB India, Feb 2025',
        calculatedById:engId, createdAt:d(2025,4,3), updatedAt:d(2025,4,3) },
      { id:uid(), transformerId:t2Id, mva:315, noLoadW:57000, loadLossW:860000,
        powerFactor:0.9, impedancePct:12.0, source:'FACTORY_TEST',
        notes:'From FAT test certificate — ABB India, Feb 2025',
        calculatedById:engId, createdAt:d(2025,4,8), updatedAt:d(2025,4,8) },
    ],

    /* ── Audit Trail ────────────────────────────────────────── */
    auditTrail: [],

    /* ── Offline Queue ──────────────────────────────────────── */
    actionQueue: [],

    /* ── Field Service Commissioning (Rev 1 spec) ───────────── */
    tankChecks: [],
    foundationChecks: [],
    chargingClearances: [],
    postChargingChecks: [],
    tandpItems: [],
    deviations: [],
    attendanceRecords: [],
  };

  // Seed audit trail
  [
    { entityType:'Project',           entityId:proj1Id,  action:'CREATE', actorId:adminId,  previousState:null,                    newState:{ projectCode:'PRJ-2025-001', title:'PGCIL Substation Upgrade' }, occurredAt:d(2025,1,15) },
    { entityType:'Project',           entityId:proj2Id,  action:'CREATE', actorId:adminId,  previousState:null,                    newState:{ projectCode:'PRJ-2025-002', title:'NTPC 220kV Auto-Transformer' }, occurredAt:d(2025,3,1) },
    { entityType:'Transformer',       entityId:t1Id,     action:'CREATE', actorId:engId,    previousState:null,                    newState:{ serialNumber:'ABB-2025-TRF-001' }, occurredAt:d(2025,2,1) },
    { entityType:'WorkOrder',         entityId:wo1Id,    action:'CREATE', actorId:hqId,     previousState:null,                    newState:{ workOrderCode:'WO-2025-001-PC', status:'DRAFT' }, occurredAt:d(2025,3,20) },
    { entityType:'WorkOrder',         entityId:wo1Id,    action:'UPDATE', actorId:hqId,     previousState:{ status:'DRAFT' },      newState:{ status:'IN_PROGRESS' }, occurredAt:d(2025,4,1) },
    { entityType:'CommissioningStep', entityId:step1Id,  action:'UPDATE', actorId:qaId,     previousState:{ status:'IN_PROGRESS'},  newState:{ status:'PASSED' }, occurredAt:d(2025,4,2,14) },
    { entityType:'CommissioningStep', entityId:step2Id,  action:'UPDATE', actorId:qaId,     previousState:{ status:'IN_PROGRESS'},  newState:{ status:'PASSED' }, occurredAt:d(2025,4,3,12) },
    { entityType:'PermitToWork',      entityId:ptw1Id,   action:'CREATE', actorId:safetyId, previousState:null,                    newState:{ permitNumber:'PTW-2025-001', status:'ACTIVE' }, occurredAt:d(2025,4,3) },
    { entityType:'PermitToWork',      entityId:ptw1Id,   action:'UPDATE', actorId:safetyId, previousState:{ status:'ACTIVE' },     newState:{ status:'CLOSED' }, occurredAt:d(2025,4,4,17,30) },
    { entityType:'Defect',            entityId:defect1Id,action:'CREATE', actorId:engId,    previousState:null,                    newState:{ defectCode:'DEF-2025-001', severity:'HIGH' }, occurredAt:d(2025,4,3,15) },
    { entityType:'Defect',            entityId:defect2Id,action:'UPDATE', actorId:engId,    previousState:{ status:'OPEN' },       newState:{ status:'RESOLVED' }, occurredAt:d(2025,4,6) },
    { entityType:'Milestone',         entityId:milestone1Id, action:'UPDATE', actorId:hqId, previousState:{ status:'IN_PROGRESS'},  newState:{ status:'COMPLETED', completedDate:d(2025,3,2) }, occurredAt:d(2025,3,2) },
  ].forEach(e => s.auditTrail.push({ id:uid(), ...e, ipAddress:'127.0.0.1', createdAt:e.occurredAt }));

  return s;
}

/* ── Status helpers ────────────────────────────────────────────────────── */
const STATUS_META = {
  // ProjectStatus
  DRAFT:           { label:'Draft',           cls:'badge-gray' },
  ACTIVE:          { label:'Active',           cls:'badge-blue' },
  ON_HOLD:         { label:'On Hold',          cls:'badge-yellow' },
  COMPLETED:       { label:'Completed',        cls:'badge-green' },
  ARCHIVED:        { label:'Archived',         cls:'badge-gray' },
  // TransformerStatus
  IN_TRANSIT:      { label:'In Transit',       cls:'badge-yellow' },
  RECEIVED:        { label:'Received',         cls:'badge-cyan' },
  ERECTION:        { label:'Installation',      cls:'badge-orange' },
  PRE_COMMISSIONING:{ label:'Pre-Commission',  cls:'badge-purple' },
  COMMISSIONING:   { label:'Commissioning',    cls:'badge-blue' },
  ENERGIZED:       { label:'Energized',        cls:'badge-green' },
  HANDED_OVER:     { label:'Handed Over',      cls:'badge-gray' },
  // WorkOrderStatus
  ASSIGNED:        { label:'Assigned',         cls:'badge-cyan' },
  IN_PROGRESS:     { label:'In Progress',      cls:'badge-blue' },
  PENDING_APPROVAL:{ label:'Pending Approval', cls:'badge-yellow' },
  APPROVED:        { label:'Approved',         cls:'badge-green' },
  REJECTED:        { label:'Rejected',         cls:'badge-red' },
  CLOSED:          { label:'Closed',           cls:'badge-gray' },
  // StepStatus
  PENDING:         { label:'Pending',          cls:'badge-gray' },
  PASSED:          { label:'Passed',           cls:'badge-green' },
  FAILED:          { label:'Failed',           cls:'badge-red' },
  WAIVED:          { label:'Waived',           cls:'badge-yellow' },
  BLOCKED_BY_ENV:  { label:'Env. Blocked',     cls:'badge-orange' },
  // TestResult
  PASS:            { label:'Pass',             cls:'badge-green' },
  FAIL:            { label:'Fail',             cls:'badge-red' },
  MARGINAL:        { label:'Marginal',         cls:'badge-yellow' },
  // PTWStatus
  ISSUED:          { label:'Issued',           cls:'badge-cyan' },
  SUSPENDED:       { label:'Suspended',        cls:'badge-yellow' },
  // WorkOrder types
  ERECTION_TYPE:   { label:'Installation',      cls:'badge-orange' },
  PRE_COMMISSIONING_TYPE: { label:'Pre-Comm',  cls:'badge-purple' },
  COMMISSIONING_TYPE:     { label:'Commissioning', cls:'badge-blue' },
  TESTING:         { label:'Testing',          cls:'badge-cyan' },
  MAINTENANCE:     { label:'Maintenance',      cls:'badge-yellow' },
  REPAIR:          { label:'Repair',           cls:'badge-red' },
  INSPECTION:      { label:'Inspection',       cls:'badge-teal' },
  // Project
  PLANNING:        { label:'Planning',         cls:'badge-purple' },
  SUSPENDED_PROJ:  { label:'Suspended',        cls:'badge-yellow' },
  // General
  OPEN:            { label:'Open',             cls:'badge-blue' },
  RESOLVED:        { label:'Resolved',         cls:'badge-green' },
  OVERDUE:         { label:'Overdue',          cls:'badge-red' },
  SCHEDULED:       { label:'Scheduled',        cls:'badge-cyan' },
  CANCELLED:       { label:'Cancelled',        cls:'badge-gray' },
  NOT_STARTED:     { label:'Not Started',      cls:'badge-gray' },
  HIGH:            { label:'High',             cls:'badge-red' },
  MEDIUM:          { label:'Medium',           cls:'badge-yellow' },
  LOW:             { label:'Low',              cls:'badge-green' },
  CRITICAL:        { label:'Critical',         cls:'badge-red' },
};

function badge(status) {
  const m = STATUS_META[status] || { label: status, cls: 'badge-gray' };
  return `<span class="badge ${m.cls}">${m.label}</span>`;
}

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });
}

function fmtDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
}

function roleLabel(role) {
  const map = {
    MANUFACTURER_ENGINEER: 'Mfr. Engineer',
    QA_INSPECTOR:          'QA Inspector',
    CUSTOMER_REP:          'Customer Rep',
    THIRD_PARTY_INSPECTOR: '3rd Party Inspector',
    SERVICE_MANAGER:       'Service Manager',
    PLANT_HEAD:            'Plant Head',
    HQ_MANAGER:            'Service Manager',   // legacy alias – kept for old records
    SAFETY_OFFICER:        'Safety Officer',
    ADMIN:                 'Admin',
    VIEWER:                'Viewer',
  };
  return map[role] || role;
}

/* ── Backup engine (v3) ───────────────────────────────────────────────── */
/*
 * Snapshots of the entire store are kept in IndexedDB ('tfsp_backups'),
 * which has far more headroom than localStorage. One automatic snapshot is
 * taken per calendar day on app start; manual snapshots can be created from
 * the Data & Backup view. The newest MAX_SNAPSHOTS are retained.
 */
const Backup = (() => {
  const IDB_NAME = 'tfsp_backups';
  const STORE    = 'snapshots';
  const MAX_SNAPSHOTS = 10;
  const AUTO_KEY = 'tfsp_last_auto_backup';

  function _open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror   = () => reject(req.error);
    });
  }

  function _tx(db, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      const out = fn(store);
      tx.oncomplete = () => resolve(out && out.result !== undefined ? out.result : undefined);
      tx.onerror    = () => reject(tx.error);
    });
  }

  /* Snapshots hold a whole store, so each account sees and prunes only its own.
     Older ones carry no owner; it is read from their content. */
  function _ownerOfSnapshot(rec) {
    if (rec.owner) return rec.owner;
    try { return _ownerKey(_ownerOf(JSON.parse(rec.data))); } catch (e) { return PRE_LIVE; }
  }
  const _own = rec => _ownerOfSnapshot(rec) === _ownerKey(_ownerOf(getStore()));
  const _visible = rec => _own(rec) || _ownerOfSnapshot(rec) === PRE_LIVE;

  async function snapshot(label = 'Manual snapshot', auto = false) {
    _flushStore();
    const data = JSON.stringify(getStore());
    const rec = {
      id: uid(), label, auto,
      owner: _ownerKey(_ownerOf(getStore())),
      at: now(),
      bytes: data.length,
      records: DB.stats().totalRecords,
      data,
    };
    const db = await _open();
    await _tx(db, 'readwrite', s => s.put(rec));
    await _prune(db);
    db.close();
    return { id: rec.id, label: rec.label, at: rec.at, bytes: rec.bytes, records: rec.records, auto };
  }

  async function _prune(db) {
    const all = await _tx(db, 'readonly', s => s.getAll());
    const list = (all || []).filter(_own).sort((a, b) => b.at.localeCompare(a.at));
    if (list.length <= MAX_SNAPSHOTS) return;
    for (const old of list.slice(MAX_SNAPSHOTS)) {
      await _tx(db, 'readwrite', s => s.delete(old.id));
    }
  }

  async function list() {
    const db = await _open();
    const all = await _tx(db, 'readonly', s => s.getAll());
    db.close();
    return (all || [])
      .filter(_visible)
      .sort((a, b) => b.at.localeCompare(a.at))
      .map(rec => ({ id: rec.id, label: _own(rec) ? rec.label : `${rec.label} (before live sign-in)`,
        at: rec.at, bytes: rec.bytes, records: rec.records, auto: rec.auto }));
  }

  async function get(id) {
    const db = await _open();
    const rec = await _tx(db, 'readonly', s => s.get(id));
    db.close();
    return rec && _visible(rec) ? rec : null;
  }

  /** Remove this account's snapshots; other accounts keep theirs. */
  async function removeOwn() {
    const db = await _open();
    for (const rec of (await _tx(db, 'readonly', s => s.getAll()) || []).filter(_own)) {
      await _tx(db, 'readwrite', s => s.delete(rec.id));
    }
    db.close();
  }

  async function remove(id) {
    const db = await _open();
    await _tx(db, 'readwrite', s => s.delete(id));
    db.close();
  }

  /** Replace the live store with a snapshot's contents, then reload. */
  async function restore(id) {
    const rec = await get(id);
    if (!rec) throw new Error('Snapshot not found');
    if (!_own(rec)) throw new Error('This snapshot is from before live sign-in. Download it, or import the earlier records in the Admin Panel under Data Management.');
    await DB._setRaw(JSON.parse(rec.data));   // v4: wait for backend commit before reload
    location.reload();
  }

  /** Once-per-day automatic snapshot, called on app start. */
  async function autoDaily() {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const done = `${today}|${_ownerKey(_ownerOf(getStore()))}`;
      if (localStorage.getItem(AUTO_KEY) === done) return;
      await snapshot(`Auto backup ${today}`, true);
      localStorage.setItem(AUTO_KEY, done);
    } catch (e) { console.warn('TFSP: auto-backup failed', e); }
  }

  return { snapshot, list, get, remove, removeOwn, restore, autoDaily, MAX_SNAPSHOTS };
})();

// Kick off the daily auto-backup shortly after load (idle, non-blocking).
setTimeout(() => { Backup.autoDaily(); }, 4000);
