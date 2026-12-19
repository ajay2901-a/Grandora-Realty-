const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const { once } = require('node:events');
const { createApp } = require('../server');
const { demoStore } = require('../lib/store');

async function testSite() {
  const root = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(root, 'grandora-test-'));
  const password = 'local-test-password';
  const store = demoStore(dir);
  const server = createApp({ store, password, secret: 'only-used-by-the-temporary-test-server' }).listen(
    0,
    '127.0.0.1',
  );
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  return {
    url,
    dir,
    store,
    password,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      if (path.dirname(fs.realpathSync(dir)) === root && path.basename(dir).startsWith('grandora-test-'))
        fs.rmSync(dir, { recursive: true });
    },
  };
}
module.exports = { testSite };
