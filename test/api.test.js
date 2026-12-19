const test = require('node:test');
const assert = require('node:assert/strict');
const { testSite } = require('./fixture');
const { demoStore } = require('../lib/store');
const { start } = require('../server');

async function setup(t) {
  const site = await testSite();
  t.after(() => site.close());
  const call = async (method, route, body, token) => {
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    if (body && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const res = await fetch(site.url + '/api/' + route, { method, body, headers });
    return { status: res.status, body: await res.json() };
  };
  const login = async () => (await call('POST', 'admin/login', { password: site.password })).body.token;
  return { ...site, call, login };
}
const lead = { name: 'Example Buyer', phone: '+91 90000 00000', property_id: 1 };
const future = new Date(Date.now() + 86400000).toISOString();
test('live startup rejects placeholders and production demo mode', () => {
  assert.throws(() => start({}, false), /SUPABASE_URL/);
  assert.throws(() => start({ NODE_ENV: 'production' }, true), /local development/);
});
test('title, locality, type, numeric budget and invalid filters', async (t) => {
  const { call } = await setup(t);
  const matches = await call('GET', 'properties?type=Residential&q=chennai&maxPrice=15000000');
  assert.deepEqual(
    matches.body.map((p) => p.id),
    [2],
  );
  assert.equal((await call('GET', 'properties?minPrice=100&maxPrice=50')).status, 400);
  assert.equal((await call('GET', 'properties?minPrice=NaN')).status, 400);
  assert.equal((await call('GET', 'properties/99999')).status, 404);
  assert.equal((await call('GET', 'properties/0')).status, 400);
});
test('admin data and mutations require a valid session and login is rate limited', async (t) => {
  const { call } = await setup(t);
  assert.equal((await call('GET', 'admin/enquiries')).status, 401);
  assert.equal((await call('GET', 'admin/enquiries', undefined, 'invalid')).status, 401);
  assert.equal((await call('PATCH', 'admin/enquiries/1', { status: 'Converted' })).status, 401);
  assert.equal((await call('POST', 'admin/properties', {})).status, 401);
  assert.equal((await call('POST', 'admin/upload')).status, 401);
  for (let i = 0; i < 10; i++)
    assert.equal((await call('POST', 'admin/login', { password: 'wrong' })).status, 401);
  assert.equal((await call('POST', 'admin/login', { password: 'wrong' })).status, 429);
});
test('visit creation, admin updates, follow-up clearing and retained demo data', async (t) => {
  const { call, login, dir } = await setup(t);
  const { status, body } = await call('POST', 'enquiries', {
    ...lead,
    visit_at: future,
    admin_notes: 'ignored',
    visit_status: 'Confirmed',
    status: 'Converted',
  });
  assert.equal(status, 201);
  const token = await login();
  const [record] = (await call('GET', 'admin/enquiries', undefined, token)).body;
  assert.equal(record.id, body.id);
  assert.equal(record.properties.title, '4 BHK Luxury Villa');
  assert.equal(record.visit_status, 'Requested');
  assert.equal(record.status, 'Pending');
  assert.equal(record.admin_notes, '');
  const route = 'admin/enquiries/' + record.id;
  const patch = {
    visit_status: 'Confirmed',
    visit_at: future,
    follow_up_at: future,
    status: 'Contacted',
    admin_notes: 'Call back',
  };
  const updated = await call('PATCH', route, patch, token);
  assert.equal(updated.status, 200);
  for (const key of Object.keys(patch)) assert.equal(updated.body[key], patch[key]);
  assert.equal((await call('PATCH', route, { visit_status: 'Fake', visit_at: future }, token)).status, 400);
  assert.equal((await call('PATCH', route, { follow_up_at: '2027-02-30T10:30:00.000Z' }, token)).status, 400);
  await call('PATCH', route, { follow_up_at: null }, token);
  const row = demoStore(dir).listEnquiries()[0];
  assert.equal(row.follow_up_at, null);
  assert.equal(row.admin_notes, 'Call back');
  assert.equal(row.visit_status, 'Confirmed');
});
test('admin can reuse UTC timestamps returned by Supabase without losing the visit time', async (t) => {
  const { call, login } = await setup(t);
  const { body } = await call('POST', 'enquiries', { ...lead, visit_at: future });
  const result = await call('PATCH', 'admin/enquiries/' + body.id, {
    visit_status: 'Confirmed',
    visit_at: '2030-12-21T16:28:56.73+00:00',
    follow_up_at: '2030-12-22T06:00:00+00:00',
  }, await login());
  assert.equal(result.status, 200);
  assert.equal(result.body.visit_at, '2030-12-21T16:28:56.730Z');
  assert.equal(result.body.follow_up_at, '2030-12-22T06:00:00.000Z');
});
test('invalid visits rejected and general enquiries work independently', async (t) => {
  const { call } = await setup(t);
  for (const patch of [
    { visit_at: 'yesterday' },
    { visit_at: new Date(0).toISOString() },
    { visit_at: future, property_id: null },
    { phone: '+-------' },
    { email: 'bad' },
  ]) {
    assert.equal((await call('POST', 'enquiries', { ...lead, ...patch })).status, 400);
  }
  assert.equal((await call('POST', 'enquiries', { ...lead, property_id: 99999 })).status, 404);
  assert.equal((await call('POST', 'enquiries', { ...lead, property_id: null })).status, 201);
});
test('create, edit and remove listings without deleting their enquiries', async (t) => {
  const { call, login } = await setup(t);
  const token = await login();
  const listing = {
    title: 'Test',
    type: 'Residential',
    location: 'Chennai',
    price: '₹1 Cr',
    price_amount: 10000000,
  };
  const created = await call('POST', 'admin/properties', listing, token);
  assert.equal(created.status, 201);
  const id = created.body.id,
    route = 'admin/properties/' + id;
  for (const patch of [
    { title: ' ' },
    { area_sqft: -20 },
    { bedrooms: 1.5 },
    { images: ['javascript:bad'] },
  ]) {
    assert.equal((await call('PUT', route, { ...listing, ...patch }, token)).status, 400);
  }
  await call('PUT', route, { ...listing, title: 'Updated' }, token);
  assert.equal((await call('GET', 'properties/' + id)).body.title, 'Updated');
  await call('POST', 'enquiries', { ...lead, property_id: id });
  assert.equal((await call('DELETE', route, undefined, token)).status, 200);
  const [record] = (await call('GET', 'admin/enquiries', undefined, token)).body;
  assert.equal(record.property_id, null);
  assert.equal((await call('GET', 'properties/' + id)).status, 404);
});
test('upload rejects disguised plain text and serves a valid listing photo', async (t) => {
  const { call, login, url } = await setup(t);
  const token = await login();
  function upload(bytes) {
    const form = new FormData();
    form.append('images', new Blob([bytes], { type: 'image/webp' }), 'photo.webp');
    return call('POST', 'admin/upload', form, token);
  }
  assert.equal((await upload('plain text')).status, 400);
  const image = require('node:fs').readFileSync(require.resolve('../public/images/ecr.webp'));
  const uploaded = await upload(image);
  assert.equal(uploaded.status, 201);
  const res = await fetch(url + uploaded.body.urls[0]);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), image);
});
