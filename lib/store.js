const fs = require('node:fs');
const path = require('node:path');

function demoStore(dir) {
  const uploads = path.join(dir, 'uploads');
  const file = path.join(dir, 'demo.json');
  fs.mkdirSync(uploads, { recursive: true });
  const seed = require('../data/properties.json');
  const data = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : {
        properties: structuredClone(seed),
        enquiries: [],
        nextProperty: Math.max(0, ...seed.map((p) => p.id)) + 1,
        nextEnquiry: 1,
      };
  function persist() {
    fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
    fs.renameSync(file + '.tmp', file);
  }
  function update(list, id, patch) {
    const row = list.find((item) => item.id === id);
    if (!row) return null;
    Object.assign(row, patch);
    persist();
    return row;
  }
  return {
    uploads,
    listProperties: () => data.properties,
    getProperty: (id) => data.properties.find((p) => p.id === id),
    createProperty(row) {
      const property = { ...row, id: data.nextProperty++, created_at: new Date().toISOString() };
      data.properties.unshift(property);
      persist();
      return property;
    },
    editProperty: (id, patch) => update(data.properties, id, patch),
    deleteProperty(id) {
      const index = data.properties.findIndex((p) => p.id === id);
      if (index === -1) return null;
      data.properties.splice(index, 1);
      for (const enquiry of data.enquiries) if (enquiry.property_id === id) enquiry.property_id = null;
      persist();
      return { ok: true };
    },
    createEnquiry(row) {
      const id = data.nextEnquiry++;
      data.enquiries.unshift({
        ...row,
        id,
        created_at: new Date().toISOString(),
        status: 'Pending',
        admin_notes: '',
        follow_up_at: null,
      });
      persist();
      return { id };
    },
    listEnquiries: () =>
      data.enquiries.map((e) => {
        const p = data.properties.find((p) => p.id === e.property_id);
        return { ...e, properties: p ? { title: p.title, price: p.price, location: p.location } : null };
      }),
    editEnquiry: (id, patch) => update(data.enquiries, id, patch),
    saveImage(name, file) {
      fs.writeFileSync(path.join(uploads, name), file.buffer);
      return '/uploads/' + name;
    },
  };
}

function supabaseStore(env) {
  if (env.GRANDORA_STORE_TOKEN) return edgeStore(env);
  const { createClient } = require('@supabase/supabase-js');
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { createQueries } = require('../supabase/functions/grandora-store/queries.mjs');
  return createQueries(db, env.SUPABASE_BUCKET || 'property-images');
}

// Only the server sends this token. Never forward browser-supplied headers.
function edgeStore(env) {
  const base = new URL('/functions/v1/grandora-store/', env.SUPABASE_URL);
  if (base.protocol !== 'https:' || !base.hostname.endsWith('.supabase.co')) {
    throw Error('The Grandora Edge Function needs an HTTPS Supabase project URL.');
  }
  async function invoke(action, body, type = 'application/json') {
    const response = await fetch(new URL(action, base), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
      headers: {
        'Content-Type': type,
        Authorization: 'Bearer ' + env.GRANDORA_STORE_TOKEN,
      },
      body,
    });
    if (!response.ok) throw Error('Database operation failed (' + response.status + ')');
    return response.json();
  }
  const call = (action) => (...args) => invoke(action, JSON.stringify(args));
  return {
    listProperties: call('listProperties'),
    getProperty: call('getProperty'),
    createProperty: call('createProperty'),
    editProperty: call('editProperty'),
    deleteProperty: call('deleteProperty'),
    createEnquiry: call('createEnquiry'),
    listEnquiries: call('listEnquiries'),
    editEnquiry: call('editEnquiry'),
    saveImage: (name, file) => invoke('saveImage/' + name, file.buffer, file.mimetype),
  };
}
module.exports = { demoStore, supabaseStore };
