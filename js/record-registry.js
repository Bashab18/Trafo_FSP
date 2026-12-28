/* Canonical browser-side mapping for records that have a server API. */
const RecordRegistry = Object.freeze({
  projects: 'project', transformers: 'transformer', workOrders: 'workOrders',
  commissioningRecords: 'commissioning', testRecords: 'test', dgaReadings: 'dga',
  oilQualityTests: 'oil_quality', permitToWorks: 'permit_to_work', lotoRecords: 'loto',
  incidents: 'incident', defects: 'defect', postCommissioningRecords: 'post_commissioning',
  protectionSettings: 'protectionSettings', chargingClearances: 'chargingClearances',
  postChargingChecks: 'postChargingChecks', vacuumLogs: 'vacuumLogs', preCommTests: 'preCommTests',
  commissioningChecklists: 'commissioningChecklists', postCommLogs: 'postCommLogs',
  dielectricTests: 'dielectricTests', hotWorkPermits: 'hotWorkPermits',
  riskAssessments: 'riskAssessments', documents: 'documents',
});

const RecordRegistryReverse = Object.freeze(
  Object.fromEntries(Object.entries(RecordRegistry).map(([local, remote]) => [remote, local]))
);
