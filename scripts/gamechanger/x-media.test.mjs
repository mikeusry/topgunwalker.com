import assert from 'node:assert/strict';
import { test } from 'node:test';

async function run(t, args, pages, env = { BLIPBIRD_API_KEY: 'new', TWITTERAPI_IO_KEY: 'old' }) {
  const calls = [];
  const output = [];
  t.mock.method(console, 'log', (s) => output.push(JSON.parse(s)));
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return pages.shift();
  });
  const { argv, env: originalEnv } = process;
  process.argv = ['node', 'x-media.mjs', ...args];
  process.env = env;
  try {
    await import(`./x-media.mjs?case=${encodeURIComponent(t.name)}`);
  } finally {
    process.argv = argv;
    process.env = originalEnv;
  }
  return { calls, output };
}

const post = { id: '1', extendedEntities: { media: [
  { type: 'photo', media_url_https: 'photo' },
  { type: 'video', media_url_https: 'preview' },
] } };

test('uses the opted-in key across pages and filters media as before', async (t) => {
  const { calls, output } = await run(t, ['demo'], [
    Response.json({ data: { tweets: [] }, has_next_page: true, next_cursor: 'a+b' }),
    Response.json({ data: { tweets: [post] } }),
  ]);
  assert.equal(calls.length, 2);
  for (const { url, options } of calls) {
    assert.equal(url.origin + url.pathname, 'https://api.blipbird.com/twitter/user/last_tweets');
    assert.equal(url.searchParams.get('includeReplies'), 'false');
    assert.equal(options.headers['X-API-Key'], 'new');
    assert.equal(options.redirect, 'error');
  }
  assert.equal(calls[1].url.searchParams.get('cursor'), 'a+b');
  assert.deepEqual(output[0].demo.map((m) => m.url), ['photo']);
});

test('video previews and the old key stay on the legacy path when opted out', async (t) => {
  const { calls, output } = await run(t, ['--video', 'demo'], [
    Response.json({ tweets: [post] }),
  ], { TWITTERAPI_IO_KEY: 'old' });
  assert.equal(calls[0].url.host, 'api.twitterapi.io');
  assert.equal(calls[0].options.headers['X-API-Key'], 'old');
  assert.deepEqual(output[0].demo.map((m) => m.url), ['preview']);
});

test('410 fails instead of printing an empty collection', async (t) => {
  await assert.rejects(run(t, ['demo'], [new Response(null, { status: 410 })],
    { TWITTERAPI_IO_KEY: 'old' }), /HTTP 410/);
  assert.equal(console.log.mock.callCount(), 0);
});

test('a stuck cursor does not consume the rest of the page budget', async (t) => {
  const page = () => Response.json({ tweets: [], has_next_page: true, next_cursor: 'same' });
  await assert.rejects(run(t, ['demo'], [page(), page()]), /cursor/);
  assert.equal(fetch.mock.callCount(), 2);
});
