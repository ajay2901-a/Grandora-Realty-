// Shared by the direct Node adapter and the server-authenticated Edge Function.
export function createQueries(db, bucketName) {
  const bucket = db.storage.from(bucketName);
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
