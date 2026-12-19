const test = require('node:test');
const assert = require('node:assert/strict');
const { supabaseStore } = require('../lib/store');
const { start } = require('../server');

const env = {
  SUPABASE_URL: 'https://example.supabase.co',
  GRANDORA_STORE_TOKEN: 'a'.repeat(48),
};

test('Edge store sends server credentials and uses only the selected operation', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return Response.json({ id: 8 });
  });
  const store = supabaseStore(env);
  const row = { status: 'Contacted' };
  assert.deepEqual(await store.editEnquiry(8, row), { id: 8 });
  assert.equal(calls[0].url.href, env.SUPABASE_URL + '/functions/v1/grandora-store/editEnquiry');
  const { options } = calls[0];
  assert.equal(options.redirect, 'error');
  assert.equal(options.headers.Authorization, 'Bearer ' + env.GRANDORA_STORE_TOKEN);
  assert.deepEqual(JSON.parse(options.body), [8, row]);
  const buffer = Buffer.from('example');
  await store.saveImage('sample.webp', { buffer, mimetype: 'image/webp' });
  assert.equal(calls[1].options.body, buffer);
  assert.equal(calls[1].options.headers['Content-Type'], 'image/webp');
});

test('store rejects unsafe endpoints, malformed tokens and data service errors', async (t) => {
  assert.throws(() => supabaseStore({ ...env, SUPABASE_URL: 'https://example.com' }), /HTTPS Supabase/);
  assert.throws(() => start({
    ...env,
    JWT_SECRET: 's'.repeat(32),
    ADMIN_PASSWORD: 'test-only-password',
    GRANDORA_STORE_TOKEN: 'invalid',
  }, false), /Invalid Grandora store token/);
  t.mock.method(globalThis, 'fetch', async () => new Response('internal error', { status: 401 }));
  await assert.rejects(supabaseStore(env).listEnquiries(), /Database operation failed \(401\)/);
});
