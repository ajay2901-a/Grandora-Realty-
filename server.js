const express = require('express');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const multer = require('multer');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const path = require('node:path');
const { demoStore, supabaseStore } = require('./lib/store');
const { InputError, id, property, filterProperties, enquiry, updateEnquiry } = require('./lib/validation');

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
const limit = (max, skipSuccessfulRequests = false) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: max,
    skipSuccessfulRequests,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many attempts. Try again in 15 minutes.' },
  });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 8, fields: 0 },
});
function imageType(file) {
  const b = file.buffer;
  if (file.mimetype === 'image/jpeg' && b.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'jpg';
  if (file.mimetype === 'image/png' && b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
  if (
    file.mimetype === 'image/webp' &&
    b.toString('ascii', 0, 4) === 'RIFF' &&
    b.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'webp';
  throw new InputError('Choose a JPG, PNG or WebP image.');
}
function createApp({ store, password, secret, proxyHops = 0 }) {
  const app = express();
  const demo = Boolean(store.uploads);
  if (proxyHops) app.set('trust proxy', proxyHops);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'img-src': ["'self'", 'https:', 'blob:', 'data:'],
          'upgrade-insecure-requests': demo ? null : [],
        },
      },
      strictTransportSecurity: !demo,
    }),
  );
  if (demo) {
    app.use((req, res, next) => {
      if (!['localhost', '127.0.0.1'].includes(req.hostname)) return res.sendStatus(403);
      next();
    });
    app.use('/uploads', express.static(store.uploads));
  }
  app.use(express.json({ limit: '64kb' }));
  for (const name of ['dm-sans', 'newsreader']) {
    app.use(
      '/fonts/' + name,
      express.static(path.join(__dirname, 'node_modules', '@fontsource-variable', name, 'files'), {
        maxAge: '30d',
      }),
    );
  }
  app.use(express.static(path.join(__dirname, 'public')));
  app.get('/admin', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
  app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'Grandora Realty API', demo }));
  app.get(
    '/api/properties',
    asyncRoute(async (req, res) => {
      res.json(filterProperties(await store.listProperties(), req.query));
    }),
  );
  function respond(res, row) {
    if (!row) return res.status(404).json({ error: 'Record not found.' });
    res.json(row);
  }
  app.get(
    '/api/properties/:id',
    asyncRoute(async (req, res) => respond(res, await store.getProperty(id(req.params.id)))),
  );
  app.post(
    '/api/enquiries',
    limit(30),
    asyncRoute(async (req, res) => {
      const row = enquiry(req.body || {});
      if (row.property_id && !(await store.getProperty(row.property_id))) {
        return res.status(404).json({ error: 'This property is no longer available.' });
      }
      const result = await store.createEnquiry(row);
      res.status(201).json({ ok: true, id: result.id });
    }),
  );
  app.use('/api/admin', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.post('/api/admin/login', limit(10, true), (req, res) => {
    const supplied = Buffer.from(typeof req.body?.password === 'string' ? req.body.password : '');
    const expected = Buffer.from(password);
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
      return res.status(401).json({ error: 'Incorrect admin password.' });
    }
    res.json({ token: jwt.sign({ role: 'admin' }, secret, { expiresIn: '8h' }) });
  });
  app.use('/api/admin', (req, res, next) => {
    try {
      const token = req.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
      if (jwt.verify(token, secret, { algorithms: ['HS256'] }).role === 'admin') return next();
    } catch {}
    res.status(401).json({ error: 'Admin session expired. Please sign in again.' });
  });
  app.get(
    '/api/admin/enquiries',
    asyncRoute(async (_req, res) => res.json(await store.listEnquiries())),
  );
  app.patch(
    '/api/admin/enquiries/:id',
    asyncRoute(async (req, res) => {
      respond(res, await store.editEnquiry(id(req.params.id), updateEnquiry(req.body || {})));
    }),
  );
  app.post(
    '/api/admin/properties',
    asyncRoute(async (req, res) => {
      res.status(201).json(await store.createProperty(property(req.body || {}, demo)));
    }),
  );
  app.put(
    '/api/admin/properties/:id',
    asyncRoute(async (req, res) => {
      const row = { ...property(req.body || {}, demo), updated_at: new Date().toISOString() };
      respond(res, await store.editProperty(id(req.params.id), row));
    }),
  );
  app.delete(
    '/api/admin/properties/:id',
    asyncRoute(async (req, res) => {
      const row = await store.deleteProperty(id(req.params.id));
      respond(res, row && { ok: true });
    }),
  );
  app.post(
    '/api/admin/upload',
    upload.array('images', 8),
    asyncRoute(async (req, res) => {
      if (!req.files?.length) throw new InputError('Choose images first.');
      const extensions = req.files.map(imageType);
      const urls = [];
      for (const [i, file] of req.files.entries()) {
        urls.push(await store.saveImage(crypto.randomUUID() + '.' + extensions[i], file));
      }
      res.status(201).json({ urls });
    }),
  );
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown endpoint.' }));
  app.use((err, _req, res, _next) => {
    if (err instanceof InputError) return res.status(400).json({ error: err.message });
    if (err instanceof multer.MulterError)
      return res.status(400).json({ error: 'Upload up to eight images, 10 MB each.' });
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')
      return res.status(400).json({ error: 'Invalid request body.' });
    console.error('Request failed', err.code || err.name);
    res.status(500).json({ error: 'Unable to complete your request. Please try again.' });
  });
  return app;
}

function start(env, demo) {
  const port = Number(env.PORT || 3000);
  if (demo) {
    if (env.NODE_ENV === 'production') throw Error('Demo mode is for local development only.');
    const store = demoStore(path.join(__dirname, '.local'));
    return createApp({ store, password: 'grandora-demo', secret: crypto.randomBytes(32) }).listen(
      port,
      '127.0.0.1',
      () => console.log('Grandora demo at http://127.0.0.1:' + port + ' (sample data only)'),
    );
  }
  const dbCredential = env.GRANDORA_STORE_TOKEN ? 'GRANDORA_STORE_TOKEN' : 'SUPABASE_SERVICE_ROLE_KEY';
  const missing = ['SUPABASE_URL', dbCredential, 'ADMIN_PASSWORD', 'JWT_SECRET'].filter(
    (key) => !env[key] || /^(https:\/\/)?(YOUR_|CHANGE_TO_)/i.test(env[key]),
  );
  if (missing.length)
    throw Error('Configure ' + missing.join(', ') + ', or run npm run demo for a local preview.');
  if (env.GRANDORA_STORE_TOKEN && !/^[\w-]{48}$/.test(env.GRANDORA_STORE_TOKEN))
    throw Error('Invalid Grandora store token.');
  if (env.JWT_SECRET.length < 32 || env.ADMIN_PASSWORD.length < 12 || env.ADMIN_PASSWORD === env.JWT_SECRET)
    throw Error('Choose a unique admin password (12+ characters) and separate JWT secret (32+ characters).');
  return createApp({
    store: supabaseStore(env),
    password: env.ADMIN_PASSWORD,
    secret: env.JWT_SECRET,
    proxyHops: Number(env.TRUST_PROXY_HOPS) || 0,
  }).listen(port, () => console.log('Grandora Realty listening on ' + port));
}
if (require.main === module) {
  require('dotenv').config();
  start(process.env, process.argv.includes('--demo'));
}
module.exports = { createApp, start };
