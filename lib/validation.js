class InputError extends Error {}
const clean = (value, max = 2000) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
function id(value) {
  if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value)))
    throw new InputError('Invalid reference.');
  return Number(value);
}
function amount(value, integer = false) {
  if (value == null || value === '') return null;
  if (
    !['string', 'number'].includes(typeof value) ||
    !/^\d+(\.\d+)?$/.test(String(value)) ||
    Number(value) > Number.MAX_SAFE_INTEGER ||
    (integer && !Number.isInteger(Number(value)))
  ) {
    throw new InputError('Enter valid non-negative numbers.');
  }
  return Number(value);
}
function property(body, demo) {
  const title = clean(body.title, 160),
    location = clean(body.location, 160),
    price = clean(body.price, 80),
    type = clean(body.type, 80);
  if (!title || !location || !price || !type)
    throw new InputError('Title, type, location and price are required.');
  const images = body.images ?? [];
  if (
    !Array.isArray(images) ||
    images.length > 8 ||
    images.some(
      (url) =>
        typeof url !== 'string' ||
        url.length > 2048 ||
        !(/^https:\/\/[^\s]+$/i.test(url) || (demo && /^\/(images|uploads)\/[\w.-]+$/.test(url))),
    )
  )
    throw new InputError('Use up to eight valid property images.');
  return {
    title,
    location,
    price,
    type,
    images,
    price_amount: amount(body.price_amount),
    area_sqft: amount(body.area_sqft),
    bedrooms: amount(body.bedrooms, true),
    bathrooms: amount(body.bathrooms, true),
    featured: body.featured === true,
    is_sample: body.is_sample === true,
    details: clean(body.details, 500),
    description: clean(body.description, 5000),
  };
}
function filterProperties(rows, query) {
  const type = clean(query.type, 80),
    q = clean(query.q, 100).toLowerCase();
  const min = amount(query.minPrice),
    max = amount(query.maxPrice);
  if (min != null && max != null && max < min)
    throw new InputError('Maximum budget must be at least the minimum.');
  return rows.filter(
    (p) =>
      (!type || type === 'All' || p.type === type) &&
      (!q || [p.title, p.location, p.details].join(' ').toLowerCase().includes(q)) &&
      (min === null || (p.price_amount != null && p.price_amount >= min)) &&
      (max === null || (p.price_amount != null && p.price_amount <= max)),
  );
}
function timestamp(value, requireFuture = false) {
  // PostgREST emits UTC as +00:00 and omits trailing fractional zeroes.
  const match = typeof value === 'string' &&
    /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(?:Z|\+00:00)$/.exec(value);
  if (!match) throw new InputError('Choose a valid date and time.');
  const canonical = match[1] + '.' + (match[2] || '').padEnd(3, '0').slice(0, 3) + 'Z';
  const time = Date.parse(canonical);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== canonical)
    throw new InputError('Choose a valid date and time.');
  if (requireFuture && time <= Date.now())
    throw new InputError('Choose a future date and time for the visit.');
  return canonical;
}
function enquiry(body) {
  const name = clean(body.name, 80),
    phone = clean(body.phone, 24),
    email = clean(body.email, 120);
  if (!name || !/^\+?[\d ()-]{7,22}$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, '')))
    throw new InputError('Enter your name and a valid phone number.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new InputError('Enter a valid email address.');
  const property_id = body.property_id == null ? null : id(body.property_id);
  const visit_at = body.visit_at == null ? null : timestamp(body.visit_at, true);
  if (visit_at && !property_id) throw new InputError('Select a property to request a visit.');
  return {
    name,
    phone,
    email,
    interest: clean(body.interest, 80),
    message: clean(body.message),
    property_id,
    budget: clean(body.budget, 100),
    preferred_location: clean(body.preferred_location, 120),
    visit_at,
    visit_status: visit_at ? 'Requested' : null,
  };
}
function updateEnquiry(body) {
  const patch = {};
  if ('status' in body) {
    if (!['Pending', 'Contacted', 'Converted'].includes(body.status)) throw new InputError('Invalid status.');
    patch.status = body.status;
  }
  if ('admin_notes' in body) patch.admin_notes = clean(body.admin_notes, 3000);
  if ('follow_up_at' in body)
    patch.follow_up_at = body.follow_up_at === null ? null : timestamp(body.follow_up_at);
  if ('visit_status' in body || 'visit_at' in body) {
    if (!['Requested', 'Confirmed', 'Completed', 'Cancelled'].includes(body.visit_status))
      throw new InputError('Invalid visit status.');
    patch.visit_at = timestamp(body.visit_at);
    patch.visit_status = body.visit_status;
  }
  if (!Object.keys(patch).length) throw new InputError('No changes supplied.');
  return patch;
}
module.exports = { InputError, id, property, filterProperties, enquiry, updateEnquiry };
