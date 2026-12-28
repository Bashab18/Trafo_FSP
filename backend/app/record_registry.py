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
