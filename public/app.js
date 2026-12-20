const cards = $('#cards'),
  modal = $('#modal'),
  panel = $('#panel'),
  enquiryForm = $('#enquiryForm');
let inventory = [],
  savedOnly = false,
  selected = null,
  limit = 6,
  filters = {},
  ready = false;
const types = ['Residential', 'Commercial', 'Land & Plots', 'Rental & Lease', 'Buy & Sell Consultancy'];
const services = ['home', 'building', 'land', 'key', 'compare'];
const byId = (id) => inventory.find((p) => String(p.id) === String(id));
const number = (value) => Number(value).toLocaleString('en-IN');
let toastTimer;
function notify(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3500);
}
function readList(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key));
    return new Set(Array.isArray(list) ? list.map(String) : []);
  } catch {
    return new Set();
  }
}
const saved = readList('grandora-saved'),
  comparison = readList('grandora-compare');
function storeLists() {
  try {
    localStorage.setItem('grandora-saved', JSON.stringify([...saved]));
    localStorage.setItem('grandora-compare', JSON.stringify([...comparison]));
  } catch {
    notify('Storage unavailable. Selections will last until you reload.');
  }
}
function photo(p, index = 0) {
  return p.images?.[index]
    ? `<img loading="lazy" alt="${esc(p.title)}" src="${esc(p.images[index])}">`
    : '<span class="placeholder"><img src="/mark.svg" alt="">Grandora Realty</span>';
}
function specs(p) {
  return `<div class="specs">${p.bedrooms ? `<span>${icon('bed')} ${p.bedrooms} bed</span>` : ''}
    ${p.bathrooms ? `<span>${icon('bath')} ${p.bathrooms} bath</span>` : ''}
    ${p.area_sqft ? `<span>${icon('area')} ${number(p.area_sqft)} sq ft</span>` : ''}</div>`;
}
function saveButton(p) {
  return `<button class="icon-btn save" data-save="${p.id}" aria-pressed="${saved.has(String(p.id))}" aria-label="Save ${esc(p.title)}">${icon('heart')}</button>`;
}
function compareButton(p) {
  const active = comparison.has(String(p.id));
  return `<button class="text-btn" data-pick="${p.id}" aria-pressed="${active}">${icon('compare')} ${active ? 'Added' : 'Compare'}</button>`;
}
function card(p) {
  return `<article class="card">
    <div class="media"><button class="cover" data-open="${p.id}" aria-label="View ${esc(p.title)}">${photo(p)}<span class="badge">${esc(p.type)}${p.is_sample?' · Sample':''}</span></button>${saveButton(p)}</div>
    <div class="card-body"><h3><button data-open="${p.id}">${esc(p.title)}</button></h3>
    <p class="location">${icon('pin')} ${esc(p.location)}</p>
    ${specs(p)}<div class="row price"><strong>${esc(p.price)}</strong><button class="text-btn" data-open="${p.id}">Details ${icon('arrow')}</button></div></div>
    <div class="row card-actions">${compareButton(p)}<button class="text-btn" data-visit="${p.id}">${icon('calendar')} Request visit</button></div>
  </article>`;
}
function updateSelections() {
  $('#savedCount').textContent = saved.size;
  $('#savedCount').hidden = !saved.size;
  $('#savedNav').setAttribute('aria-label', 'Saved properties, ' + saved.size);
  const picks = [...comparison].map(byId).filter(Boolean);
  $('#dock').hidden = !picks.length;
  $('#compareCount').textContent = picks.length + ' of 3 selected';
  $('#compare').disabled = picks.length < 2;
  $('#choices').innerHTML = picks
    .map(
      (p) =>
        `<button data-pick="${p.id}" title="Remove ${esc(p.title)}" aria-label="Remove ${esc(p.title)}">${photo(p)}${icon('close')}</button>`,
    )
    .join('');
  $$('[data-pick]:not(#choices button)').forEach((btn) => {
    const active = comparison.has(btn.dataset.pick);
    btn.setAttribute('aria-pressed', String(active));
    btn.innerHTML = icon('compare') + (active ? ' Added' : ' Compare');
  });
  $$('[data-save]').forEach((btn) => btn.setAttribute('aria-pressed', String(saved.has(btn.dataset.save))));
}
function toggle(list, id) {
  if (list.has(id)) list.delete(id);
  else if (list === comparison && list.size >= 3) {
    if (modal.open)
      $('#detailStatus').textContent =
        'Three properties selected. Remove one from the comparison bar to add another.';
    else notify('Compare up to three properties. Remove one to add another.');
    return;
  } else list.add(id);
  storeLists();
  if (list === saved && savedOnly) render();
  else updateSelections();
}
function render() {
  if (!ready) return;
  const { type, q, min, max } = filters;
  const subset = inventory.filter(
    (p) =>
      (!savedOnly || saved.has(String(p.id))) &&
      (!type || type === 'All' || p.type === type) &&
      (!q || [p.title, p.location, p.details].join(' ').toLowerCase().includes(q)) &&
      (min == null || (p.price_amount != null && p.price_amount >= min)) &&
      (max == null || (p.price_amount != null && p.price_amount <= max)),
  );
  const order = $('#sort').value;
  if (order === 'featured') subset.sort((a, b) => Number(!!b.featured) - Number(!!a.featured));
  if (['low', 'high'].includes(order))
    subset.sort((a, b) => {
      if (a.price_amount == null || b.price_amount == null)
        return Number(a.price_amount == null) - Number(b.price_amount == null);
      return (a.price_amount - b.price_amount) * (order === 'low' ? 1 : -1);
    });
  const filtered = (type && type !== 'All') || q || min != null || max != null;
  $('#collection').textContent =
    filtered || savedOnly
      ? `${subset.length} ${subset.length === 1 ? 'property' : 'properties'}`
      : 'Our collection';
  $('#listingTitle').textContent = savedOnly
    ? 'Saved properties'
    : filtered
      ? 'Search results'
      : order === 'featured' && subset.some((p) => p.featured)
        ? 'Featured properties'
        : 'All properties';
  $('#reset').hidden = !filtered && !savedOnly;
  $('#reset').textContent = savedOnly ? 'View all properties' : 'Clear filters';
  $('#loadMore').hidden = subset.length <= limit;
  cards.innerHTML =
    subset.slice(0, limit).map(card).join('') ||
    `<div class="empty"><h3>${savedOnly ? 'No saved properties yet' : filtered ? 'No matching properties' : 'No listings available yet'}</h3>
    <p>${savedOnly ? 'Use the heart on any listing to save it.' : 'Tell us what you’re looking for and we’ll help you find it.'}</p>
    ${savedOnly ? '<button class="btn dark" data-all>Explore properties</button>' : '<a class="btn dark" href="#contact" data-general>Talk to an advisor</a>'}</div>`;
  updateSelections();
}

function showBudget(open) {
  $('#pricePanel').hidden = !open;
  $('#budgetToggle').setAttribute('aria-expanded', String(open));
}
function updateBudget() {
  const min = $('#minPrice'),
    max = $('#maxPrice');
  const format = (n) =>
    '₹' + Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 2 }).format(n);
  max.setCustomValidity(
    min.value && max.value && +min.value > +max.value
      ? 'Enter a maximum at least as high as the minimum.'
      : '',
  );
  $('#budgetLabel').textContent =
    min.value && max.value
      ? format(min.value) + ' – ' + format(max.value)
      : min.value
        ? 'From ' + format(min.value)
        : max.value
          ? 'Up to ' + format(max.value)
          : 'Any budget';
}
$('#budgetToggle').onclick = () => showBudget($('#pricePanel').hidden);
$('#pricePanel').oninput = updateBudget;
$('#clearBudget').onclick = () => {
  $('#minPrice').value = $('#maxPrice').value = '';
  updateBudget();
};
$('#applyBudget').onclick = () => {
  if ($('#searchForm').reportValidity()) showBudget(false);
};
$('#searchForm').addEventListener('invalid', () => showBudget(true), true);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    showBudget(false);
    toggleMenu(false);
  }
});
function resetSearch(saved = false) {
  $('#searchForm').reset();
  updateBudget();
  showBudget(false);
  filters = {};
  savedOnly = saved;
  limit = 6;
  render();
}
$('#reset').onclick = () => resetSearch();
$('#savedNav').onclick = () => resetSearch(true);
$('#browse').onclick = () => resetSearch();
$('#loadMore').onclick = () => {
  limit += 6;
  render();
};
$('#sort').onchange = render;
$('#searchForm').onsubmit = (e) => {
  e.preventDefault();
  filters = {
    type: $('#type').value,
    q: $('#search').value.trim().toLowerCase(),
    min: $('#minPrice').value || null,
    max: $('#maxPrice').value || null,
  };
  showBudget(false);
  savedOnly = false;
  limit = 6;
  render();
  $('#properties').scrollIntoView();
};
$('#serviceLinks').innerHTML = types
  .map(
    (t, i) =>
      `<a href="${i === 4 ? '#contact' : '#properties'}" data-service="${i}">${icon(services[i])}<span>${esc(t)}</span>${icon('upRight')}</a>`,
  )
  .join('');
function toggleMenu(open) {
  $('#mainLinks').classList.toggle('open', open);
  $('#menu').setAttribute('aria-expanded', String(open));
  $('#menu').innerHTML = icon(open ? 'close' : 'menu');
}
$('#menu').onclick = () => toggleMenu(!$('#mainLinks').classList.contains('open'));

function setListingUrl(id) {
  const url = new URL(location.href);
  if (id) url.searchParams.set('property', id);
  else url.searchParams.delete('property');
  history.replaceState(null, '', url);
}
function showDetail(p) {
  if (!p) return;
  panel.className = 'detail';
  panel.innerHTML = `<div id="mainPhoto">${photo(p)}${saveButton(p)}</div>
    <div class="detail-content">
    ${p.images?.length > 1 ? `<div class="thumbs">${p.images.map((_, i) => `<button aria-label="Photo ${i + 1}" data-photo="${i}">${photo(p, i)}</button>`).join('')}</div>` : ''}
    <p class="kicker">${esc(p.type)}${p.is_sample?' · Sample listing':''}</p><h2 id="dialogTitle">${esc(p.title)}</h2>
    ${p.is_sample?'<p class="muted">Illustrative images and details. Ask an advisor about similar properties currently available.</p>':''}
    <div class="row"><p class="location">${icon('pin')} ${esc(p.location)}</p><strong class="price">${esc(p.price)}</strong></div>
    ${specs(p)}<p class="description">${esc(p.details)}</p><p class="description">${esc(p.description)}</p>
    <div class="detail-actions"><button class="btn dark" data-visit="${p.id}">${icon('calendar')} Request visit</button>
    <button class="btn outline" data-enquire="${p.id}">Enquire</button>${compareButton(p)}
    <button id="share" class="text-btn">${icon('share')} Copy link</button></div><p id="detailStatus" role="status"></p></div>`;
  $$('#panel [data-photo]').forEach(
    (b) => (b.onclick = () => ($('#mainPhoto img').src = p.images[b.dataset.photo])),
  );
  setListingUrl(p.id);
  $('#share').onclick = async () => {
    const link = new URL('/?property=' + p.id, location.origin).href;
    try {
      await navigator.clipboard.writeText(link);
      $('#detailStatus').textContent = 'Property link copied.';
    } catch {
      $('#detailStatus').innerHTML = `<label>Copy property link<input readonly value="${esc(link)}"></label>`;
      $('#detailStatus input').select();
    }
  };
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
}
function showCompare() {
  const picks = [...comparison].map(byId).filter(Boolean);
  if (picks.length < 2) {
    modal.close();
    return;
  }
  const labels = {
    price: 'Price',
    type: 'Property type',
    location: 'Location',
    area_sqft: 'Area (sq ft)',
    bedrooms: 'Bedrooms',
    bathrooms: 'Bathrooms',
    details: 'Details',
  };
  panel.className = 'comparison';
  panel.innerHTML = `<p class="kicker">Your shortlist</p><h2 id="dialogTitle">Compare properties</h2>
  <p class="swipe muted">Scroll sideways to see all ${picks.length} properties.</p>
  <div class="table-wrap" role="region" aria-label="Property comparison" tabindex="0"><table class="cols-${picks.length}"><thead><tr><th scope="col">Property</th>${picks.map((p) => `<th scope="col"><button data-open="${p.id}">${photo(p)}${esc(p.title)}</button></th>`).join('')}</tr></thead><tbody>
    ${Object.entries(labels)
      .map(
        ([key, label]) =>
          `<tr><th scope="row">${label}</th>${picks.map((p) => `<td>${esc(p[key] ?? '—')}</td>`).join('')}</tr>`,
      )
      .join('')}
    <tr><th scope="row">Next steps</th>${picks.map((p) => `<td><button class="btn dark" data-visit="${p.id}">Request visit</button><button class="text-btn" data-remove="${p.id}">Remove</button></td>`).join('')}</tr>
  </tbody></table></div>`;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  const wrapper = $('.table-wrap');
  $('.swipe').hidden = wrapper.scrollWidth <= wrapper.clientWidth;
}
$('#compare').onclick = showCompare;
$('#clearCompare').onclick = () => {
  comparison.clear();
  storeLists();
  updateSelections();
};
$('#closeModal').onclick = () => modal.close();
modal.onclose = () => {
  setListingUrl(null);
  panel.replaceChildren();
};
modal.onclick = (e) => {
  if (e.target === modal) modal.close();
};
function visitMode() {
  const visit = selected && $('#wantVisit').checked;
  $('#visitField').hidden = !visit;
  $('#visitTime').disabled = !visit;
  $('#visitTime').required = !!visit;
  $('#visitTime').min = inChennai(new Date(Date.now() + 60000).toISOString());
  $('#contactTitle').textContent = visit ? 'Request a site visit' : 'Talk to an advisor';
  $('#contactInfo').textContent = visit
    ? 'Choose a time for your visit in Vellore. An advisor will contact you to confirm availability.'
    : 'Tell us what you’re looking for. Our team will contact you to discuss your options.';
  $('#send').textContent = visit ? 'Request visit' : 'Send enquiry';
}
function chooseProperty(p = null, visit = false) {
  if (modal.open) modal.close();
  selected = p;
  $('#formStatus').textContent = '';
  $('#selected').hidden = !p;
  $('#selected').innerHTML = p
    ? `<div class="row"><strong>${esc(p.title)}</strong><button class="icon-btn" aria-label="Remove property" data-general>${icon('close')}</button></div>${esc(p.location)} · ${esc(p.price)}${p.is_sample?'<p>Sample listing. An advisor can suggest available alternatives.</p>':''}`
    : '';
  if (p) enquiryForm.elements.interest.value = p.type;
  $('#visitChoice').hidden = !p;
  $('#wantVisit').checked = visit;
  $('#visitTime').value = '';
  visitMode();
}
$('#wantVisit').onchange = visitMode;
enquiryForm.onsubmit = async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(enquiryForm));
  body.property_id = selected?.id ?? null;
  body.visit_at = selected && $('#wantVisit').checked ? toUTC($('#visitTime').value) : null;
  $('#send').disabled = true;
  $('#formStatus').textContent = 'Sending…';
  try {
    const result = await api('/api/enquiries', json('POST', body));
    enquiryForm.reset();
    chooseProperty();
    $('#formStatus').textContent =
      (body.visit_at ? 'Visit requested. An advisor will confirm the time.' : 'Thank you for your enquiry.') +
      ' Reference GR-' +
      result.id +
      '.';
  } catch (err) {
    $('#formStatus').textContent = err.message;
  } finally {
    $('#send').disabled = false;
  }
};
document.addEventListener('click', (e) => {
  if (!e.target.closest('.budget')) showBudget(false);
  if (!e.target.closest('#menu')) toggleMenu(false);
  const el = e.target.closest('button,a');
  if (!el) return;
  const d = el.dataset;
  if (d.save) toggle(saved, d.save);
  if (d.open) showDetail(byId(d.open));
  if (d.pick) toggle(comparison, d.pick);
  if (d.remove) {
    toggle(comparison, d.remove);
    showCompare();
  }
  if (d.visit || d.enquire) {
    chooseProperty(byId(d.visit || d.enquire), !!d.visit);
    $('#contact').scrollIntoView();
    enquiryForm.elements.name.focus({ preventScroll: true });
  }
  if ('general' in d) chooseProperty();
  if ('all' in d) resetSearch();
  if (d.service !== undefined) {
    const type = types[d.service];
    if (d.service === '4') {
      chooseProperty();
      enquiryForm.elements.interest.value = type;
    } else {
      resetSearch();
      $('#type').value = type;
      filters = { type };
      render();
    }
  }
});
async function init() {
  try {
    inventory = await api('/api/properties');
    for (const list of [saved, comparison]) for (const key of list) if (!byId(key)) list.delete(key);
    ready = true;
    render();
    const id = new URLSearchParams(location.search).get('property');
    if (id && byId(id)) showDetail(byId(id));
    else if (id) {
      setListingUrl(null);
      notify('This property is no longer available.');
    }
  } catch (err) {
    cards.innerHTML = `<div class="empty"><p>${esc(err.message)}</p><button class="btn dark" id="retry">Retry</button></div>`;
    $('#retry').onclick = init;
  }
}
$('#year').textContent = new Date().getFullYear();
init();
