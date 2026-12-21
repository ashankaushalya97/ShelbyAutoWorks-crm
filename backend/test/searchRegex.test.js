require('module-alias/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { escapeRegex, searchRegex } = require('@/utils/searchRegex');

test('special characters are searched literally, not as a pattern', () => {
  for (const typed of ['a(', '+94', '*', 'K.', '[x', 'a|b', '\\']) {
    assert.doesNotThrow(() => searchRegex(typed), typed);
    assert.ok(searchRegex(typed).test(`xx ${typed} yy`), typed);
  }
  assert.equal(searchRegex('K.').test('Kx'), false);
});

test('case-insensitive and ignores surrounding spaces', () => {
  assert.ok(searchRegex('  kamal ').test('Kamal Perera'));
});

test('no search text matches everything', () => {
  assert.ok(searchRegex(undefined).test('anything'));
  assert.ok(searchRegex('').test('anything'));
});

test('escapeRegex escapes every regex metacharacter', () => {
  assert.equal(escapeRegex('a.b*c+(d)'), 'a\\.b\\*c\\+\\(d\\)');
});
