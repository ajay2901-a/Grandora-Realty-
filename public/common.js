const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="/icons.svg#${name}"></use></svg>`;
async function api(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    const error = Error(data?.error || 'Request failed. Please try again.');
    error.status = response.status;
    throw error;
  }
  return data;
}
function json(method, body) {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}
// datetime-local entries always refer to Chennai, including for overseas visitors.
function inChennai(value) {
  if (!value) return '';
  return new Date(Date.parse(value) + 330 * 60000).toISOString().slice(0, 16);
}
function toUTC(value) {
  return value ? new Date(value + ':00+05:30').toISOString() : null;
}
function dateLabel(value) {
  return new Date(value).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}
function demoNotice() {
  return api('/api/health')
    .then(({ demo }) => {
      if (demo) $$('[data-demo]').forEach((item) => (item.hidden = false));
    })
    .catch(() => {});
}
demoNotice();
