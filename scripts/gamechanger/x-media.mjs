// List photo or video-preview media from players' X timelines (own posts + RTs)
// using the latest timeline pages. Used to find EIS action photos and the team's posted
// tournament schedule graphics.
//
//   node --env-file=.env scripts/gamechanger/x-media.mjs [--video] <handle> ... > media.json
//
// Set BLIPBIRD_API_KEY to enable paid reads ($0.15 per 1,000 posts before media
// filtering, at most six pages per handle). Unset it to select the retired
// TwitterAPI.io endpoint with its original TWITTERAPI_IO_KEY.
// Append ?name=large to a pbs.twimg.com media URL for full size.

const blipbirdKey = process.env.BLIPBIRD_API_KEY?.trim();
const key = blipbirdKey || process.env.TWITTERAPI_IO_KEY?.trim();
if (!key) throw new Error('No X timeline key configured');
const host = blipbirdKey ? 'api.blipbird.com' : 'api.twitterapi.io';

const args = process.argv.slice(2);
const video = args.includes('--video');
const handles = args.filter((a) => a !== '--video');
const wanted = video ? new Set(['video', 'animated_gif']) : new Set(['photo']);

const out = {};
for (const h of handles) {
  out[h] = [];
  let cursor = '';
  const seen = new Set();
  for (let page = 0; page < 6; page++) {
    const url = new URL(`https://${host}/twitter/user/last_tweets`);
    url.searchParams.set('userName', h);
    url.searchParams.set('includeReplies', 'false');
    if (cursor) url.searchParams.set('cursor', cursor);
    const r = await fetch(url, { headers: { 'X-API-Key': key }, redirect: 'error' });
    if (!r.ok) throw new Error(`Timeline for ${h} failed (HTTP ${r.status})`);
    const j = await r.json();
    const tweets = j?.data?.tweets ?? j?.tweets;
    if (j?.status === 'error' || !Array.isArray(tweets)) throw new Error(`Invalid timeline for ${h}`);
    for (const t of tweets) {
      const media = t.extendedEntities?.media || t.extended_entities?.media || [];
      for (const m of media) {
        if (!wanted.has(m.type)) continue;
        out[h].push({
          id: t.id,
          date: t.createdAt,
          rt: !!t.retweeted_tweet,
          author: t.author?.userName,
          text: (t.text || '').slice(0, 140).replace(/\s+/g, ' '),
          url: m.media_url_https,
          w: m.original_info?.width,
          h: m.original_info?.height,
        });
      }
    }
    if (!(j.has_next_page ?? j.data?.has_next_page)) break;
    cursor = j.next_cursor || j.data?.next_cursor;
    if (!cursor || seen.has(cursor)) throw new Error(`Invalid timeline cursor for ${h}`);
    seen.add(cursor);
  }
  console.error(h, out[h].length);
}
console.log(JSON.stringify(out, null, 1));
