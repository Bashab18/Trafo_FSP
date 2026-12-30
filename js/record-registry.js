/* Canonical browser-side mapping for records that have a server API. */
const RecordRegistry = Object.freeze({
  projects: 'project', transformers: 'transformer', workOrders: 'workOrders',
  commissioningRecords: 'commissioning', testRecords: 'test', dgaReadings: 'dga',
  oilQualityTests: 'oil_quality', permitsToWork: 'permit_to_work', lotoRecords: 'loto',
  incidents: 'incident', defects: 'defect', postCommissioningRecords: 'post_commissioning',
  protectionSettings: 'protectionSettings', chargingClearances: 'chargingClearances',
  postChargingChecks: 'postChargingChecks', vacuumLogs: 'vacuumLogs', preCommTests: 'preCommTests',
  commissioningChecklists: 'commissioningChecklists', postCommLogs: 'postCommLogs',
  dielectricTests: 'dielectricTests', hotWorkPermits: 'hotWorkPermits',
  riskAssessments: 'riskAssessments', documents: 'documents',
  tankChecks: 'tankChecks', foundationChecks: 'foundationChecks', tandpItems: 'tandpItems',
  deviations: 'deviations', attendanceRecords: 'attendanceRecords',
  receiptInspections: 'receiptInspections', tpReadinessChecks: 'tpReadinessChecks',
  erectionDeviceChecks: 'erectionDeviceChecks', transportationLogs: 'transportationLogs',
  complaints: 'complaints', bushingTests: 'bushingTests', pdTests: 'pdTests',
  alarmEvents: 'alarmEvents', alarmConfigs: 'alarmConfigs',
  factoryDispatchData: 'factoryDispatchData', commissioningSteps: 'commissioningSteps',
  checklistItems: 'checklistItems', signatures: 'signatures', envGates: 'envGates',
  oilLog: 'oilLog', instruments: 'instruments', contacts: 'contacts',
  materialCatalog: 'materialCatalog', materialIssues: 'materialIssues',
  dailyReports: 'dailyReports', punchItems: 'punchItems', trainingCourses: 'trainingCourses',
  trainingRecords: 'trainingRecords', shiftHandovers: 'shiftHandovers',
  costBudgets: 'costBudgets', costActuals: 'costActuals', milestones: 'milestones',
  visitors: 'visitors', toolboxTalks: 'toolboxTalks', healthSnapshots: 'healthSnapshots',
  meterReadings: 'meterReadings', thermalRecords: 'thermalRecords', oltcLog: 'oltcLog',
  oltcSettings: 'oltcSettings', workCertificates: 'workCertificates', photoLog: 'photoLog',
  relayTests: 'relayTests', noiseVibRecords: 'noiseVibRecords', siteEquipment: 'siteEquipment',
  equipmentLog: 'equipmentLog', procurementOrders: 'procurementOrders',
  failureReports: 'failureReports', insulationAssessments: 'insulationAssessments',
  spareParts: 'spareParts', sparePartsTransactions: 'sparePartsTransactions',
  loadReadings: 'loadReadings', weatherLogs: 'weatherLogs', warrantyClaims: 'warrantyClaims',
  cableTests: 'cableTests', oilTreatmentLogs: 'oilTreatmentLogs', erectionLogs: 'erectionLogs',
  handoverReports: 'handoverReports', performanceTests: 'performanceTests',
  substationBays: 'substationBays', shortCircuitRecords: 'shortCircuitRecords',
  loadingCalculations: 'loadingCalculations', efficiencyCalcs: 'efficiencyCalcs',
});

const RecordRegistryReverse = Object.freeze(
  Object.fromEntries(Object.entries(RecordRegistry).map(([local, remote]) => [remote, local]))
);

/* Tables that intentionally stay on the device; never queued for the server. */
const RecordLocalOnly = Object.freeze(['users', 'auditTrail', 'actionQueue', 'notifications',
  'errorLog', 'recycleBin', 'sensorReadings']);

/* Server marker for "this record has no status"; never copied into a record. */
const RecordUnsetStatus = 'UNSET';
