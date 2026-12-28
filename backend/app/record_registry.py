"""The server record contract. Keep routing and capability decisions here."""

RECORD_TYPES = frozenset({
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
    "permitToWorks": "permit_to_work", "lotoRecords": "loto",
    "incidents": "incident", "defects": "defect",
    "postCommissioningRecords": "post_commissioning",
    "workOrders": "workOrders", "protectionSettings": "protectionSettings",
    "chargingClearances": "chargingClearances", "postChargingChecks": "postChargingChecks",
    "vacuumLogs": "vacuumLogs", "preCommTests": "preCommTests",
    "commissioningChecklists": "commissioningChecklists",
    "postCommLogs": "postCommLogs", "dielectricTests": "dielectricTests",
    "hotWorkPermits": "hotWorkPermits", "riskAssessments": "riskAssessments",
    "documents": "documents",
}

assert frozenset(LOCAL_RECORD_TYPES.values()) == RECORD_TYPES
