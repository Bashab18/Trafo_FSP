"""The server record contract. Keep routing and capability decisions here."""

# Types whose server name equals the browser table name. They have no approval
# workflow status of their own unless record_validation says otherwise.
FIELD_RECORD_TYPES = frozenset({
    "tankChecks", "foundationChecks", "tandpItems", "deviations", "attendanceRecords",
    "receiptInspections", "tpReadinessChecks", "erectionDeviceChecks", "transportationLogs",
    "complaints", "bushingTests", "pdTests", "alarmEvents", "alarmConfigs",
    "factoryDispatchData", "commissioningSteps", "checklistItems", "signatures", "envGates",
    "oilLog", "instruments", "contacts", "materialCatalog", "materialIssues", "dailyReports",
    "punchItems", "trainingCourses", "trainingRecords", "shiftHandovers", "costBudgets",
    "costActuals", "milestones", "visitors", "toolboxTalks", "healthSnapshots",
    "meterReadings", "thermalRecords", "oltcLog", "oltcSettings", "workCertificates",
    "photoLog", "relayTests", "noiseVibRecords", "siteEquipment", "equipmentLog",
    "procurementOrders", "failureReports", "insulationAssessments", "spareParts",
    "sparePartsTransactions", "loadReadings", "weatherLogs", "warrantyClaims", "cableTests",
    "oilTreatmentLogs", "erectionLogs", "handoverReports", "performanceTests",
    "substationBays", "shortCircuitRecords", "loadingCalculations", "efficiencyCalcs",
})

RECORD_TYPES = FIELD_RECORD_TYPES | frozenset({
    "commissioning", "test", "dga", "oil_quality", "permit_to_work", "loto",
    "incident", "defect", "post_commissioning", "workOrders", "protectionSettings",
    "chargingClearances", "postChargingChecks", "vacuumLogs", "preCommTests",
    "commissioningChecklists", "postCommLogs", "dielectricTests", "hotWorkPermits",
    "riskAssessments", "documents",
})

RELEASE_REQUIRES_TRANSFORMER = frozenset({
    "commissioning", "test", "post_commissioning", "protectionSettings",
    "chargingClearances", "postChargingChecks", "vacuumLogs", "preCommTests",
    "commissioningChecklists", "postCommLogs", "dielectricTests",
})

# Browser table names are transport aliases. Business payloads use the
# canonical record type and never contain envelope identifiers or versions.
LOCAL_RECORD_TYPES = {
    "commissioningRecords": "commissioning", "testRecords": "test",
    "dgaReadings": "dga", "oilQualityTests": "oil_quality",
    "permitsToWork": "permit_to_work", "lotoRecords": "loto",
    "incidents": "incident", "defects": "defect",
    "postCommissioningRecords": "post_commissioning",
    "workOrders": "workOrders", "protectionSettings": "protectionSettings",
    "chargingClearances": "chargingClearances", "postChargingChecks": "postChargingChecks",
    "vacuumLogs": "vacuumLogs", "preCommTests": "preCommTests",
    "commissioningChecklists": "commissioningChecklists",
    "postCommLogs": "postCommLogs", "dielectricTests": "dielectricTests",
    "hotWorkPermits": "hotWorkPermits", "riskAssessments": "riskAssessments",
    "documents": "documents",
    **{name: name for name in FIELD_RECORD_TYPES},
}

# Browser tables that intentionally stay on the device: accounts and the audit
# trail are owned by the server; the rest is device or session state.
LOCAL_ONLY_TABLES = frozenset({
    "users", "auditTrail", "actionQueue", "notifications", "errorLog",
    "recycleBin", "sensorReadings",
})

# Stored when a field record has no status, so clients do not invent one.
UNSET_STATUS = "UNSET"


def default_status(record_type: str) -> str:
    return UNSET_STATUS if record_type in FIELD_RECORD_TYPES else "DRAFT"


assert frozenset(LOCAL_RECORD_TYPES.values()) == RECORD_TYPES
