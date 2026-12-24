"""Deterministic engineering guardrails for nameplate and project data.

This module deliberately does not guess. Missing fields are left alone; supplied
fields are checked against the conservative rules currently documented for FSP.
Errors are hard stops. Warnings require an explicit, audited administrator
override instead of silently accepting questionable data.
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import Any

RULE_SET_VERSION = "2026.12.23-provisional-1"


@dataclass(frozen=True)
class Finding:
    code: str
    severity: str  # ERROR or WARNING
    field: str
    message: str
    standard: str

    def as_dict(self) -> dict[str, str]:
        value = asdict(self)
        value.update({"rule_id": self.code, "rule_set_version": RULE_SET_VERSION, "evidence_status": "PROVISIONAL", "revision": "requirements-derived; engineering approval required"})
        return value


COUNTRY_FREQUENCY = {
    **{name: 50 for name in """afghanistan|albania|algeria|andorra|angola|argentina|armenia|australia|austria|azerbaijan|bahrain|bangladesh|belarus|belgium|bosnia and herzegovina|botswana|brunei|bulgaria|cambodia|cameroon|china|croatia|cyprus|czech republic|denmark|egypt|estonia|ethiopia|finland|france|georgia|germany|ghana|greece|hong kong|hungary|iceland|india|indonesia|iran|iraq|ireland|israel|italy|jordan|kazakhstan|kenya|kuwait|kyrgyzstan|laos|latvia|lebanon|libya|lithuania|luxembourg|malaysia|maldives|malta|mongolia|morocco|myanmar|nepal|netherlands|new zealand|nigeria|north macedonia|norway|oman|pakistan|paraguay|poland|portugal|qatar|romania|russia|serbia|singapore|slovakia|slovenia|south africa|spain|sri lanka|sweden|switzerland|tanzania|thailand|tunisia|turkey|ukraine|united arab emirates|united kingdom|uruguay|uzbekistan|vietnam|zambia|zimbabwe""".split("|")},
    **{name: 60 for name in """brazil|canada|chile|colombia|costa rica|cuba|dominican republic|ecuador|el salvador|guatemala|honduras|jamaica|mexico|nicaragua|panama|peru|philippines|south korea|taiwan|united states|venezuela""".split("|")},
}
JAPAN_LOCATION_FREQUENCY = {
    **{name: 50 for name in "hokkaido|tohoku|kanto|tokyo|yokohama|eastern-chubu|east".split("|")},
    **{name: 60 for name in "western-chubu|kansai|osaka|kyoto|chugoku|shikoku|kyushu|west".split("|")},
}


def _num(data: dict[str, Any], *keys: str) -> float | None:
    for key in keys:
        value = data.get(key)
        if value is None or value == "":
            continue
        try:
            number = float(value)
        except (TypeError, ValueError):
            return None
        return number
    return None


def _text(data: dict[str, Any], *keys: str) -> str:
    for key in keys:
        value = data.get(key)
        if value is not None and str(value).strip():
            return str(value).strip().lower()
    return ""


def validate_project(data: dict[str, Any]) -> list[Finding]:
    findings: list[Finding] = []
    country = _text(data, "operatingCountry") if "operatingCountry" in data else _text(data, "country", "countryOfOrigin", "country_of_operation")
    frequency = _num(data, "frequencyHz", "frequency_hz", "frequency")
    japan_region = _text(data, "japanGridRegion")
    expected = JAPAN_LOCATION_FREQUENCY.get(japan_region) if country == "japan" else COUNTRY_FREQUENCY.get(country)
    if country == "japan" and not japan_region:
        findings.append(Finding("JAPAN_REGION_REQUIRED", "WARNING", "japanGridRegion", "Select a Japanese region or city to determine the grid frequency.", "Japan regional grid profile"))
    if country == "japan" and japan_region and japan_region not in JAPAN_LOCATION_FREQUENCY:
        findings.append(Finding("INVALID_JAPAN_REGION", "ERROR", "japanGridRegion", "Select a valid Japanese region or city.", "Japan regional grid profile"))
    if expected is not None and frequency is not None and frequency != expected:
        findings.append(Finding("COUNTRY_FREQUENCY_MISMATCH", "ERROR", "frequencyHz",
            f"{country.title()} is configured for {expected} Hz; {frequency:g} Hz is not permitted.",
            "Regional grid profile"))
    if frequency is not None and not 50 <= frequency <= 60:
        findings.append(Finding("FREQUENCY_OUT_OF_RANGE", "ERROR", "frequencyHz",
            "Frequency must be a numeric value between 50 and 60 Hz.", "Grid input guardrail"))
    return findings


def validate_transformer(data: dict[str, Any]) -> list[Finding]:
    findings = validate_project(data)
    numeric_fields = {
        "frequencyHz": ("frequencyHz", "frequency_hz", "frequency"),
        "mvaRating": ("mvaRating", "mva", "ratingMVA"),
        "kvPrimary": ("kvPrimary", "hvVoltageKV", "hv_kv"),
        "kvSecondary": ("kvSecondary", "lvVoltageKV", "lv_kv"),
        "noLoadLossesKw": ("noLoadLossesKw", "noLoadLossKW", "no_load_loss_kw"),
        "loadLossesKw": ("loadLossesKw", "loadLossKW", "load_loss_kw"),
    }
    for field, keys in numeric_fields.items():
        if any(data.get(key) not in (None, "") for key in keys) and _num(data, *keys) is None:
            findings.append(Finding("INVALID_NUMERIC", "ERROR", field, "Enter a numeric value using the field's displayed unit.", "Strict typed input"))
    country = _text(data, "operatingCountry") if "operatingCountry" in data else _text(data, "country", "countryOfOrigin", "country_of_operation")
    frequency = _num(data, "frequencyHz", "frequency_hz", "frequency")
    phase = _text(data, "phase", "phases", "phaseType")
    hv = _num(data, "kvPrimary", "hvVoltageKV", "hv_kv")
    lv = _num(data, "kvSecondary", "lvVoltageKV", "lv_kv")
    mva = _num(data, "mvaRating", "mva", "ratingMVA")
    app = _text(data, "applicationType", "application", "duty")
    equipment = _text(data, "equipmentType", "type")
    if (country or frequency is not None) and not _text(data, "governingProfile", "profile"):
        findings.append(Finding("GOVERNING_PROFILE_REQUIRED", "WARNING", "governingProfile", "Select the governing country/grid profile before relying on regional rules.", "Profile selection requirement"))

    if country == "india" and frequency == 60:
        # Keep the explicit engineering message even if the country map changes.
        findings.append(Finding("INDIA_REQUIRES_50HZ", "ERROR", "frequencyHz",
            "Indian grid equipment must be entered at 50 Hz.", "CEA / IS grid profile"))
    if country == "india" and hv is not None and hv >= 765 and phase and phase not in {"single", "single-phase", "single phase"}:
        findings.append(Finding("765KV_SINGLE_PHASE", "ERROR", "phase",
            "765 kV Indian transformers/reactors must be single-phase.", "CEA grid configuration"))
    if country == "india" and hv == 138:
        findings.append(Finding("INDIA_138KV_PROFILE", "WARNING", "kvPrimary",
            "138 kV is not a normal Indian grid voltage profile; verify the governing standard.", "Regional grid profile"))
    if country == "india" and hv == 400 and phase in {"single", "single-phase", "single phase"}:
        findings.append(Finding("400KV_SINGLE_PHASE_PROFILE", "WARNING", "phase",
            "400 kV single-phase at 50 Hz is an exceptional Indian profile; verify the utility/owner.", "CEA grid configuration"))

    if equipment == "reactor" or "reactor" in app:
        if hv is not None and 400 < hv <= 420:
            findings.append(Finding("REACTOR_400KV_PEAK", "WARNING", "kvPrimary", "Reactor voltage is above the 400 kV nominal value; verify the 420 kV peak basis.", "Statutory peak limit"))
        if hv is not None and 420 < hv < 765:
            findings.append(Finding("REACTOR_400KV_PEAK", "ERROR", "kvPrimary", "A 400 kV reactor cannot exceed 420 kV peak voltage.", "Statutory peak limit"))
        if hv is not None and hv >= 765 and hv > 800:
            findings.append(Finding("REACTOR_765KV_PEAK", "ERROR", "kvPrimary", "765 kV equipment cannot exceed the 780–800 kV peak range.", "Statutory peak limit"))

    dual = "dual" in app and "secondary" in app
    solar_wind = any(word in app for word in ("solar", "wind"))
    if dual and solar_wind and lv is not None:
        if lv > 36:
            findings.append(Finding("DUAL_SECONDARY_MAX", "ERROR", "kvSecondary", "Solar/wind dual-secondary voltage cannot exceed 36 kV peak.", "Solar/wind transformer profile"))
        elif lv > 33:
            findings.append(Finding("DUAL_SECONDARY_OPERATIONAL", "WARNING", "kvSecondary", "Solar/wind dual-secondary voltage is above the 33 kV operational value; verify the 36 kV peak basis.", "Solar/wind transformer profile"))

    if mva is not None and hv is not None and mva >= 500 and hv <= 132:
        findings.append(Finding("MVA_HV_IMPOSSIBLE", "ERROR", "mvaRating", "A 500 MVA-class transformer at 132 kV or below is not an admissible combination.", "HV/MVA relationship"))
    if mva is not None and hv is not None and mva <= 40 and hv >= 400:
        findings.append(Finding("HV_MVA_IMPOSSIBLE", "ERROR", "mvaRating", "A 40 MVA-class transformer at 400 kV or above is not an admissible combination.", "HV/MVA relationship"))
    if hv is not None and hv >= 765 and lv is not None and lv > 21.7 and "generator" in app:
        findings.append(Finding("GENERATOR_LV_LIMIT", "ERROR", "kvSecondary", "A 765 kV generator transformer LV side cannot exceed 21.7 kV.", "HV/LV relationship"))

    no_load = _num(data, "noLoadLossesKw", "noLoadLossKW", "no_load_loss_kw")
    load = _num(data, "loadLossesKw", "loadLossKW", "load_loss_kw")
    if mva is not None and no_load is not None and no_load < max(2.5, mva * 0.005):
        findings.append(Finding("NO_LOAD_LOSS_TOO_LOW", "WARNING", "noLoadLossesKw", "No-load loss is implausibly low for this MVA rating; check the nameplate, guaranteed value, test temperature and units.", "CEA loss plausibility; class-specific table required"))
    if mva is not None and load is not None and load < max(5, mva * 0.01):
        findings.append(Finding("LOAD_LOSS_TOO_LOW", "WARNING", "loadLossesKw", "Load loss is implausibly low for this MVA rating; check the nameplate, guaranteed value, test temperature and units.", "CEA loss plausibility; class-specific table required"))

    inverter_voltage = _num(data, "inverterInputVoltageV", "inverterVoltageV", "inverterSideVoltageV")
    if "inverter" in app and inverter_voltage is not None:
        inverter_profile = _text(data, "inverterVoltageProfile", "inverterProfile")
        max_voltage = 600 if "600" in inverter_profile else 800 if "800" in inverter_profile else None
        if max_voltage is None:
            findings.append(Finding("INVERTER_PROFILE_REQUIRED", "WARNING", "inverterVoltageProfile", "Select the permitted inverter-duty voltage profile; 600 V and 800 V are not interchangeable.", "Inverter-duty profile requirement"))
        elif inverter_voltage > max_voltage:
            findings.append(Finding("INVERTER_VOLTAGE_LIMIT", "ERROR", "inverterInputVoltageV", f"Inverter-side voltage cannot exceed the selected {max_voltage:g} V profile limit.", "Inverter-duty profile limit"))

    tan = _num(data, "tanDeltaPct", "tan_delta_pct", "measuredTanD1Pct")
    new_bushing = _text(data, "bushingCondition", "bushingStatus", "condition") in {"new", "new bushing"} or bool(data.get("newBushing"))
    if new_bushing and tan is not None:
        if tan >= 0.7:
            findings.append(Finding("BUSHING_TAN_DELTA_DEFECT", "ERROR", "tanDeltaPct", "A new bushing at or above 0.7% tan delta is defective and cannot be released.", "IEC / IS / CEA / PGCIL threshold"))
        elif tan >= 0.65:
            findings.append(Finding("BUSHING_TAN_DELTA_EXCEPTION", "WARNING", "tanDeltaPct", "A new bushing near the 0.7% defect threshold requires two confirmations and formal review.", "IEC / IS / CEA / PGCIL threshold"))
        elif tan < 0.4 or tan > 0.5:
            findings.append(Finding("BUSHING_TAN_DELTA_NEW_RANGE", "WARNING", "tanDeltaPct", "New-bushing tan delta is outside the expected 0.4–0.5% range; verify the test and units.", "IEC / IS / CEA / PGCIL expected range"))
    return findings


def decision(findings: list[Finding], confirmations: int = 0, override_reason: str | None = None, is_admin: bool = False) -> dict[str, Any]:
    errors = [f for f in findings if f.severity == "ERROR"]
    warnings = [f for f in findings if f.severity == "WARNING"]
    overridden = bool(warnings) and not errors and is_admin and confirmations >= 2 and bool((override_reason or "").strip())
    outcome = "BLOCKED" if errors else ("ACCEPTED" if not warnings or overridden else "REVIEW_REQUIRED")
    return {"rule_set_version": RULE_SET_VERSION, "findings": [f.as_dict() for f in findings], "errors": len(errors), "warnings": len(warnings), "outcome": outcome, "allowed": outcome != "BLOCKED" and outcome != "REVIEW_REQUIRED", "overridden": overridden}
