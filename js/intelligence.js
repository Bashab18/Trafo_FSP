/* Deterministic engineering fool-proofing for the offline/online form layer. */
const FspIntelligence = (() => {
  const num = (o, ...keys) => { for (const k of keys) { if (o[k] !== '' && o[k] != null) { const n = Number(o[k]); return Number.isFinite(n) ? n : null; } } return null; };
  const text = (o, ...keys) => { for (const k of keys) if (o[k] != null && String(o[k]).trim()) return String(o[k]).trim().toLowerCase(); return ''; };
  const finding = (severity, field, message) => ({ severity, field, message });
  function validateTransformer(data) {
    const out = [], country = Object.hasOwn(data, 'operatingCountry') ? text(data, 'operatingCountry') : text(data, 'country', 'countryOfOrigin'), frequency = num(data, 'frequencyHz', 'frequency'), phase = text(data, 'phase', 'phases', 'phaseType');
    const hv = num(data, 'kvPrimary', 'hvVoltageKV'), lv = num(data, 'kvSecondary', 'lvVoltageKV'), mva = num(data, 'mvaRating', 'mva');
    const app = text(data, 'applicationType', 'application', 'duty');
    for (const [field, value] of [['frequencyHz', data.frequencyHz], ['mvaRating', data.mvaRating], ['kvPrimary', data.kvPrimary], ['kvSecondary', data.kvSecondary]]) {
      if (value !== '' && value != null && !Number.isFinite(Number(value))) out.push(finding('ERROR', field, 'Enter a numeric value using the displayed unit.'));
    }
    const japanRegion = text(data, 'japanGridRegion');
    const expected = country === 'japan' ? FspCountries.japanFrequency[japanRegion]?.hz : Object.entries(FspCountries.fixed).find(([name]) => name.toLowerCase() === country)?.[1];
    if (country === 'japan' && !japanRegion) out.push(finding('WARNING', 'japanGridRegion', 'Select a Japanese region or city to determine the grid frequency.'));
    if (country === 'japan' && japanRegion && !FspCountries.japanFrequency[japanRegion]) out.push(finding('ERROR', 'japanGridRegion', 'Select a valid Japanese region or city.'));
    if (frequency != null && (frequency < 50 || frequency > 60)) out.push(finding('ERROR', 'frequencyHz', 'Enter a numeric frequency between 50 and 60 Hz.'));
    if (expected && frequency != null && frequency !== expected) out.push(finding('ERROR', 'frequencyHz', `${country[0].toUpperCase()+country.slice(1)} uses ${expected} Hz; correct the frequency.`));
    if (country === 'india' && hv >= 765 && phase && !['single','single-phase','single phase'].includes(phase)) out.push(finding('ERROR', 'phase', '765 kV Indian equipment must be single-phase.'));
    if (country === 'india' && hv === 138) out.push(finding('WARNING', 'kvPrimary', '138 kV is unusual for India; verify the governing grid standard.'));
    if (country === 'india' && hv === 400 && ['single','single-phase','single phase'].includes(phase)) out.push(finding('WARNING', 'phase', '400 kV single-phase in India is exceptional; verify the utility/owner.'));
    if ((app.includes('solar') || app.includes('wind')) && app.includes('dual') && app.includes('secondary') && lv != null) {
      if (lv > 36) out.push(finding('ERROR', 'kvSecondary', 'Solar/wind dual-secondary voltage cannot exceed 36 kV peak.'));
      else if (lv > 33) out.push(finding('WARNING', 'kvSecondary', 'Above 33 kV operational value; verify the 36 kV peak basis.'));
    }
    if (mva >= 500 && hv <= 132) out.push(finding('ERROR', 'mvaRating', '500 MVA-class equipment at 132 kV or below is not an admissible combination.'));
    if (mva <= 40 && hv >= 400) out.push(finding('ERROR', 'mvaRating', '40 MVA-class equipment at 400 kV or above is not an admissible combination.'));
    if (hv >= 765 && lv > 21.7 && app.includes('generator')) out.push(finding('ERROR', 'kvSecondary', 'A 765 kV generator transformer LV side cannot exceed 21.7 kV.'));
    const inverterVoltage = num(data, 'inverterInputVoltageV', 'inverterVoltageV'), inverterProfile = text(data, 'inverterVoltageProfile', 'inverterProfile');
    if (app.includes('inverter') && inverterVoltage != null) {
      const max = inverterProfile.includes('600') ? 600 : inverterProfile.includes('800') ? 800 : null;
      if (max == null) out.push(finding('WARNING', 'inverterVoltageProfile', 'Select the permitted inverter-duty voltage profile; 600 V and 800 V are not interchangeable.'));
      else if (inverterVoltage > max) out.push(finding('ERROR', 'inverterInputVoltageV', `Inverter-side voltage cannot exceed the selected ${max} V profile limit.`));
    }
    const noLoad = num(data, 'noLoadLossesKw', 'noLoadLossKW'), load = num(data, 'loadLossesKw', 'loadLossKW');
    if (mva && noLoad != null && noLoad < Math.max(2.5, mva * .005)) out.push(finding('ERROR', 'noLoadLossesKw', 'No-load loss is implausibly low for this MVA rating; check the units.'));
    if (mva && load != null && load < Math.max(5, mva * .01)) out.push(finding('ERROR', 'loadLossesKw', 'Load loss is implausibly low for this MVA rating; check the units.'));
    const tan = num(data, 'tanDeltaPct', 'tan_delta_pct', 'measuredTanD1Pct');
    if ((data.newBushing || ['new','new bushing'].includes(text(data, 'bushingCondition', 'bushingStatus'))) && tan != null) {
      if (tan >= .7) out.push(finding('ERROR', 'tanDeltaPct', 'New-bushing tan delta at or above 0.7% is defective and cannot be released.'));
      else if (tan >= .65) out.push(finding('WARNING', 'tanDeltaPct', 'Near the 0.7% threshold; requires two confirmations and formal review.'));
      else if (tan < .4 || tan > .5) out.push(finding('WARNING', 'tanDeltaPct', 'New-bushing tan delta should normally be 0.4–0.5%; verify the test.'));
    }
    return out;
  }
  function validate(data) { const findings = validateTransformer(data); return { findings, errors: findings.filter(x => x.severity === 'ERROR'), warnings: findings.filter(x => x.severity === 'WARNING'), allowed: !findings.some(x => x.severity === 'ERROR') }; }
  return { validateTransformer, validate };
})();
