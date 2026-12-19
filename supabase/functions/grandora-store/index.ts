import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
import { createQueries } from './queries.mjs';

// The matching 256+ bit random credential lives only in the web service environment.
// This public digest is a verifier, not the credential.
const tokenDigest = 'c6553121d43cab50dfdb79a2db019b946f7696059f0f9a86c5c4ee73449221b8';
const encoder = new TextEncoder();
async function authenticated(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer ([\w-]{48})$/)?.[1];
  if (!token) return false;
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(token));
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('') === tokenDigest;
}

const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
  JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default;
const client = createClient(Deno.env.get('SUPABASE_URL')!, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = createQueries(client, 'property-images');
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST' || !await authenticated(request)) {
    return reply({ error: 'Unauthorized' }, 401);
  }
  const [, action, name] = new URL(request.url).pathname.split('/').slice(1);
  try {
    if (action === 'saveImage') {
      const mimetype = request.headers.get('content-type');
      const expected = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };
      if (!name || !/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(name) ||
          !mimetype || expected[mimetype as keyof typeof expected] !== name.split('.')[1]) {
        return reply({ error: 'Invalid photo' }, 400);
      }
      const buffer = await request.arrayBuffer();
      if (buffer.byteLength > 10485760) return reply({ error: 'Photo too large' }, 413);
      return reply(await db.saveImage(name, { buffer, mimetype }));
    }
    const args = await request.json();
    if (!Array.isArray(args)) return reply({ error: 'Expected arguments' }, 400);
    switch (action) {
      case 'listProperties': return reply(await db.listProperties());
      case 'getProperty': return reply(await db.getProperty(args[0]));
      case 'createProperty': return reply(await db.createProperty(args[0]));
      case 'editProperty': return reply(await db.editProperty(args[0], args[1]));
      case 'deleteProperty': return reply(await db.deleteProperty(args[0]));
      case 'createEnquiry': return reply(await db.createEnquiry(args[0]));
      case 'listEnquiries': return reply(await db.listEnquiries());
      case 'editEnquiry': return reply(await db.editEnquiry(args[0], args[1]));
      default: return reply({ error: 'Unknown operation' }, 404);
    }
  } catch (error) {
    console.error('Grandora operation failed', action, error?.code || error?.name);
    return reply({ error: 'Database operation failed' }, 500);
  }
});
