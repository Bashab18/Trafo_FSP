import assert from 'node:assert/strict';
import { FIELD_REQUIREMENTS, RULE_CATALOGUE, VALIDATION_CATALOGUE } from '../js/validation-catalogue.js';

assert.equal(VALIDATION_CATALOGUE.catalogue_version, 'phase1-2026-12-28');
assert.equal(FIELD_REQUIREMENTS.length, 1185);
assert.equal(RULE_CATALOGUE.length, 170);
assert.equal(new Set(FIELD_REQUIREMENTS.map((field) => field.requirement_id)).size, 1185);
const ruleIds = new Set(RULE_CATALOGUE.map((rule) => rule.rule_id));
assert.equal(ruleIds.size, 170);
for (const field of FIELD_REQUIREMENTS) assert.ok(ruleIds.has(field.rule_id), field.requirement_id);
for (const field of FIELD_REQUIREMENTS) {
  for (const key of ['group', 'workflow', 'section', 'record_type', 'field_name', 'field_type', 'required_optional', 'source_document_locator', 'implementation_owner', 'test_owner', 'status']) {
    assert.ok(field[key] !== undefined, `${field.requirement_id} missing ${key}`);
  }
}
console.log('validation catalogue contract: PASS');
