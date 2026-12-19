const propertyForm = $('#propertyForm'),
  customerList = $('#customerList');
let token = '',
  items = [],
  customers = [],
  images = [],
  filtered = [],
  previews = [],
  generation = 0;
const statuses = ['Pending', 'Contacted', 'Converted'];
const visits = ['Requested', 'Confirmed', 'Completed', 'Cancelled'];
async function admin(endpoint, options = {}) {
  const session = token;
  try {
    const result = await api('/api/admin/' + endpoint, {
      ...options,
      headers: { ...options.headers, Authorization: 'Bearer ' + session },
    });
    if (!session || session !== token) throw Error('Signed out.');
    return result;
  } catch (error) {
    if (error.status === 401 && session === token) signOut(error.message);
    throw error;
  }
}
function signOut(message = '') {
  token = '';
  generation++;
  customers = [];
  filtered = [];
  items = [];
  customerList.replaceChildren();
  $('#customerSummary').replaceChildren();
  $('#adminProperties').replaceChildren();
  $('#customerSearch').value = '';
  $$('.crm-filters select').forEach((el) => (el.value = ''));
  $('#customerStatusText').textContent = $('#listingStatus').textContent = '';
  closeForm();
  $('#dashboard').hidden = true;
  $('#loginPanel').hidden = false;
  $('#loginStatus').textContent = message;
  $('#loginForm input').focus();
}
$('#logout').onclick = () => signOut();
$('#loginForm').onsubmit = async (e) => {
  e.preventDefault();
  const btn = $('#loginForm button');
  btn.disabled = true;
  $('#loginStatus').textContent = 'Signing in…';
  try {
    const data = await api('/api/admin/login', json('POST', { password: e.target.elements.password.value }));
    token = data.token;
    e.target.reset();
    $('#loginPanel').hidden = true;
    $('#dashboard').hidden = false;
    showTab('listings');
  } catch (err) {
    $('#loginStatus').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
};
function showTab(tab) {
  $$('[data-tab]').forEach((b) => {
    const active = b.dataset.tab === tab;
    b.setAttribute('aria-pressed', String(active));
    $('#' + b.dataset.tab).hidden = !active;
  });
  if (tab === 'customers') loadCustomers();
  else loadProperties();
}
$$('[data-tab]').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));

async function loadProperties() {
  try {
    items = await api('/api/properties');
    $('#adminProperties').innerHTML =
      items
        .map(
          (p) => `<article class="admin-row">
      <div>${p.images?.[0] ? `<img alt="" src="${esc(p.images[0])}">` : ''}
      <div><strong>${esc(p.title)}</strong>${p.is_sample?' <span class="pill">Sample</span>':''}<p class="muted">${esc(p.location)} · ${esc(p.price)}</p></div></div>
      <div><a class="text-btn" target="_blank" rel="noopener" href="/?property=${p.id}">View</a>
      <button class="text-btn" data-edit="${p.id}">Edit</button><button class="text-btn danger" data-delete="${p.id}">Delete</button></div>
      </article>`,
        )
        .join('') || '<p>No properties yet. Add your first listing above.</p>';
  } catch (err) {
    $('#listingStatus').textContent = err.message;
  }
}
function previewImages() {
  previews.forEach((url) => URL.revokeObjectURL(url));
  previews = [];
  $('#imagePreview').innerHTML = images
    .map((image, i) => {
      let src = image;
      if (image instanceof File) {
        src = URL.createObjectURL(image);
        previews.push(src);
      }
      return `<div><img alt="Property photo ${i + 1}" src="${esc(src)}">
      <button type="button" class="text-btn" data-cover="${i}" ${i === 0 ? 'disabled' : ''}>${i === 0 ? 'Cover' : 'Set cover'}</button>
      <br><button type="button" class="text-btn danger" data-remove="${i}">Remove</button></div>`;
    })
    .join('');
}
function closeForm() {
  propertyForm.reset();
  propertyForm.elements.id.value = '';
  propertyForm.hidden = true;
  images = [];
  previewImages();
  $('#propertyStatus').textContent = '';
}
function openForm(p) {
  closeForm();
  $('#listingStatus').textContent = '';
  $('#propertyFormTitle').textContent = p ? 'Edit property' : 'Add property';
  if (p) {
    for (const [key, value] of Object.entries(p)) {
      const input = propertyForm.elements.namedItem(key);
      if (!input || input.type === 'file') continue;
      if (input.type === 'checkbox') input.checked = !!value;
      else input.value = value ?? '';
    }
    images = [...(p.images || [])];
    previewImages();
  }
  propertyForm.hidden = false;
  propertyForm.elements.title.focus();
  propertyForm.scrollIntoView({ block: 'start' });
}
$('#newProperty').onclick = () => openForm();
$('#cancelProperty').onclick = closeForm;
$('#adminProperties').onclick = async (e) => {
  const { edit, delete: remove } = e.target.dataset;
  if (edit) openForm(items.find((p) => String(p.id) === edit));
  if (remove && confirm('Delete this listing? Its enquiries will remain, without the property link.')) {
    try {
      await admin('properties/' + remove, { method: 'DELETE' });
      if (propertyForm.elements.id.value === remove) closeForm();
      $('#listingStatus').textContent = 'Property deleted.';
      loadProperties();
    } catch (err) {
      $('#listingStatus').textContent = err.message;
    }
  }
};
$('#images').onchange = (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (
    images.length + files.length > 8 ||
    files.some(
      (f) => f.size > 10 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(f.type),
    )
  ) {
    $('#propertyStatus').textContent = 'Choose up to eight photos in total, JPG, PNG or WebP, 10 MB each.';
    return;
  }
  $('#propertyStatus').textContent = '';
  images.push(...files);
  previewImages();
};
$('#imagePreview').onclick = (e) => {
  const { remove, cover } = e.target.dataset;
  if (remove !== undefined) images.splice(Number(remove), 1);
  else if (cover !== undefined) images.unshift(...images.splice(Number(cover), 1));
  previewImages();
};
async function upload() {
  const files = images.filter((x) => x instanceof File);
  if (!files.length) return;
  const data = new FormData();
  files.forEach((file) => data.append('images', file));
  const { urls } = await admin('upload', { method: 'POST', body: data });
  images = images.map((x) => (x instanceof File ? urls.shift() : x));
  previewImages();
}
propertyForm.onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(propertyForm)),
    id = data.id;
  delete data.id;
  data.featured = propertyForm.elements.featured.checked;
  data.is_sample = propertyForm.elements.is_sample.checked;
  $('#propertyStatus').textContent = 'Saving property…';
  $('#listings').inert = true;
  try {
    await upload();
    data.images = images;
    await admin('properties' + (id ? '/' + id : ''), json(id ? 'PUT' : 'POST', data));
    closeForm();
    $('#listingStatus').textContent = 'Property saved.';
    await loadProperties();
    $('#listings').scrollIntoView();
  } catch (err) {
    $('#propertyStatus').textContent = err.message;
  } finally {
    $('#listings').inert = false;
  }
};

const options = (list, value) =>
  list.map((s) => `<option ${s === value ? 'selected' : ''}>${esc(s)}</option>`).join('');
const followState = (c) =>
  !c.follow_up_at ? 'none' : Date.parse(c.follow_up_at) <= Date.now() ? 'due' : 'upcoming';
function customerCard(c) {
  const digits = c.phone.replace(/\D/g, '');
  const phone = digits.length === 10 && !c.phone.startsWith('+') ? '91' + digits : digits;
  return `<article class="customer-card" data-id="${c.id}">
    <div class="row"><h3>${esc(c.name)}</h3><span class="pill">${esc(c.status)}</span>
      ${c.visit_at ? `<span class="pill">Visit · ${esc(c.visit_status)}</span>` : ''}</div>
    <p class="muted">GR-${c.id} · ${dateLabel(c.created_at)} IST</p>
    <div class="customer-info"><strong>${esc(c.properties?.title || 'General enquiry')}</strong>
      <a href="tel:${digits}">${esc(c.phone)}</a><span>${esc(c.email)}</span><span>${esc(c.interest)}</span>
      <span>Budget · ${esc(c.budget || 'Unspecified')}</span><span>Location · ${esc(c.preferred_location || c.properties?.location || 'Unspecified')}</span></div>
    ${c.message ? `<p class="message">${esc(c.message)}</p>` : ''}
    ${c.visit_at ? `<strong>Visit · ${dateLabel(c.visit_at)} IST</strong>` : ''}
    <p class="follow" ${c.follow_up_at ? '' : 'hidden'}></p>
    <form class="customer-update" data-customer="${c.id}">
      <label>Enquiry status<select name="status">${options(statuses, c.status)}</select></label>
      <label>Next follow-up (IST)<input type="datetime-local" name="follow_up_at" value="${inChennai(c.follow_up_at)}"></label>
      ${
        c.visit_at
          ? `<label>Visit status<select name="visit_status">${options(visits, c.visit_status)}</select></label>
      <label>Visit time (IST)<input type="datetime-local" name="visit_at" required value="${inChennai(c.visit_at)}"></label>`
          : ''
      }
      <label class="full">Internal notes<textarea name="admin_notes" rows="2" maxlength="3000">${esc(c.admin_notes)}</textarea></label>
      <div class="row full"><button class="btn dark">Save changes</button>
      <a class="text-btn" href="https://wa.me/${phone}" target="_blank" rel="noopener noreferrer">WhatsApp ${icon('upRight')}</a>
      <span role="status"></span></div>
    </form>
  </article>`;
}
async function loadCustomers() {
  const request = ++generation;
  $('#customerStatusText').textContent = 'Loading enquiries…';
  $('#export').disabled = true;
  customerList.replaceChildren();
  customers = [];
  filtered = [];
  $('#customerSummary').replaceChildren();
  try {
    const rows = await admin('enquiries');
    if (request !== generation) return;
    customers = rows;
    customerList.innerHTML = rows.map(customerCard).join('');
    filterCustomers();
  } catch (err) {
    if (request === generation) $('#customerStatusText').textContent = err.message;
  }
}
function filterCustomers() {
  const q = $('#customerSearch').value.trim().toLowerCase(),
    status = $('#customerStatus').value;
  const visit = $('#visitFilter').value,
    follow = $('#followFilter').value;
  const totals = statuses.map((s) => [s, customers.filter((c) => c.status === s).length]);
  totals.push(
    ['Visits requested', customers.filter((c) => c.visit_status === 'Requested').length],
    ['Follow-ups due', customers.filter((c) => followState(c) === 'due').length],
  );
  $('#customerSummary').innerHTML = totals
    .map(([key, count]) => `<span class="pill">${key} · ${count}</span>`)
    .join('');
  filtered = customers.filter((c, index) => {
    const card = customerList.children[index];
    const fields = [
      'GR-' + c.id,
      c.name,
      c.phone,
      c.email,
      c.message,
      c.budget,
      c.preferred_location,
      c.properties?.title,
      c.properties?.location,
      c.interest,
      c.admin_notes,
    ];
    const show =
      (!q || fields.join(' ').toLowerCase().includes(q)) &&
      (!status || status === c.status) &&
      (!visit || (visit === 'any' ? !!c.visit_at : visit === c.visit_status)) &&
      (!follow || follow === followState(c));
    card.hidden = !show;
    if (c.follow_up_at) {
      const el = card.querySelector('.follow'),
        due = followState(c) === 'due';
      el.classList.toggle('due', due);
      el.textContent = (due ? 'Follow-up due · ' : 'Follow up · ') + dateLabel(c.follow_up_at) + ' IST';
    }
    return show;
  });
  $('#customerStatusText').textContent = customers.length
    ? `Showing ${filtered.length} of ${customers.length} ${customers.length === 1 ? 'enquiry' : 'enquiries'}`
    : 'No enquiries yet.';
  $('#export').disabled = !filtered.length;
}
$('#customerSearch').oninput = filterCustomers;
$$('.crm-filters select').forEach((el) => (el.onchange = filterCustomers));
$('#refresh').onclick = loadCustomers;
setInterval(() => {
  if (!$('#customers').hidden && customers.length) filterCustomers();
}, 60000);
customerList.onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target,
    id = form.dataset.customer;
  const patch = Object.fromEntries(new FormData(form));
  patch.follow_up_at = toUTC(patch.follow_up_at);
  if (patch.visit_at) patch.visit_at = toUTC(patch.visit_at);
  const request = generation;
  form.inert = true;
  try {
    const result = await admin('enquiries/' + id, json('PATCH', patch));
    if (request !== generation) return;
    const row = customers.find((c) => String(c.id) === id);
    Object.assign(row, result);
    form.closest('article').outerHTML = customerCard(row);
    filterCustomers();
    $('#customerStatusText').textContent = 'Saved GR-' + id + '. ' + $('#customerStatusText').textContent;
    $('[data-customer="' + id + '"] [role=status]').textContent = 'Saved.';
  } catch (err) {
    form.querySelector('[role=status]').textContent = err.message;
  } finally {
    form.inert = false;
  }
};
function csvCell(value) {
  // Quote every cell and neutralise spreadsheet formula prefixes, including after whitespace.
  const str = String(value ?? '');
  const prefix = /^\s*[=+\-@]|^[\t\r\n]/.test(str) ? "'" : '';
  return '"' + prefix + str.replaceAll('"', '""') + '"';
}
$('#export').onclick = () => {
  if (!filtered.length) return;
  const rows = [
    [
      'Reference',
      'Created IST',
      'Name',
      'Phone',
      'Email',
      'Interest',
      'Property',
      'Budget',
      'Location',
      'Message',
      'Status',
      'Visit status',
      'Visit IST',
      'Follow-up IST',
      'Internal notes',
    ],
  ];
  for (const c of filtered)
    rows.push([
      'GR-' + c.id,
      inChennai(c.created_at),
      c.name,
      c.phone,
      c.email,
      c.interest,
      c.properties?.title,
      c.budget,
      c.preferred_location,
      c.message,
      c.status,
      c.visit_status,
      inChennai(c.visit_at),
      inChennai(c.follow_up_at),
      c.admin_notes,
    ]);
  const text = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'grandora-enquiries-' + inChennai(new Date().toISOString()).slice(0, 10) + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
