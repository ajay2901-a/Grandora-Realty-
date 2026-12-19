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
  const { createClient } = require('@supabase/supabase-js');
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const bucket = db.storage.from(env.SUPABASE_BUCKET || 'property-images');
  async function run(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
  }
  async function list(table, fields = '*') {
    const rows = [];
    const size = 500;
    let page;
    do {
      page = await run(
        db
          .from(table)
          .select(fields)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(rows.length, rows.length + size - 1),
      );
      rows.push(...page);
    } while (page.length === size);
    return rows;
  }
  return {
    listProperties: () => list('properties'),
    getProperty: (id) => run(db.from('properties').select('*').eq('id', id).maybeSingle()),
    createProperty: (row) => run(db.from('properties').insert(row).select().single()),
    editProperty: (id, patch) => run(db.from('properties').update(patch).eq('id', id).select().maybeSingle()),
    deleteProperty: (id) => run(db.from('properties').delete().eq('id', id).select('id').maybeSingle()),
    createEnquiry: (row) => run(db.from('enquiries').insert(row).select('id').single()),
    listEnquiries: () => list('enquiries', '*,properties(title,location,price)'),
    editEnquiry: (id, patch) => run(db.from('enquiries').update(patch).eq('id', id).select().maybeSingle()),
    async saveImage(name, file) {
      await run(bucket.upload(name, file.buffer, { contentType: file.mimetype }));
      return bucket.getPublicUrl(name).data.publicUrl;
    },
  };
}
module.exports = { demoStore, supabaseStore };
