const test = require('node:test');
const assert = require('node:assert/strict');
const { buildAllowedOrigins } = require('../utils/allowedOrigins');

test('allows both apex and www when FRONTEND_URL is the apex domain', () => {
  const origins = buildAllowedOrigins({ FRONTEND_URL: 'https://example.com' });
  assert.ok(origins.includes('https://example.com'));
  assert.ok(origins.includes('https://www.example.com'));
});

test('allows both apex and www when FRONTEND_URL is the www domain', () => {
  const origins = buildAllowedOrigins({ FRONTEND_URL: 'https://www.example.com/' });
  assert.ok(origins.includes('https://www.example.com'));
  assert.ok(origins.includes('https://example.com'));
});

test('reads a comma-separated ALLOWED_ORIGINS list and ignores blanks', () => {
  const origins = buildAllowedOrigins({ ALLOWED_ORIGINS: 'https://a.com, https://b.com ,' });
  assert.ok(origins.includes('https://a.com'));
  assert.ok(origins.includes('https://b.com'));
});

test('always keeps the local dev origin and never returns undefined', () => {
  const origins = buildAllowedOrigins({});
  assert.deepEqual(origins, ['http://localhost:3000']);
});

test('does not allow unrelated origins', () => {
  const origins = buildAllowedOrigins({ FRONTEND_URL: 'https://example.com' });
  assert.ok(!origins.includes('https://evil.com'));
});
