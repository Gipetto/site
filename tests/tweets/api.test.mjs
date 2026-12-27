// HTTP acceptance tests against the built _site/tweets served by php -S in
// Docker (AC3–AC7). Expects BASE to already be serving; run.sh owns the
// container lifecycle. Run with: node tests/tweets/api.test.mjs
import { BASE, SITE_TWEETS, openSourceDb, expectedCounts } from "./helpers.mjs";

const failures = [];
async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    failures.push(name);
    console.log(`FAIL ${name}: ${err.message.split("\n")[0]}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function get(query) {
  const res = await fetch(`${BASE}/api.php?${query}`, { redirect: "manual" });
  const body = await res.text();
  return { status: res.status, body };
}
function jsonOf(res) {
  assert(res.status === 200, `expected HTTP 200, got ${res.status}`);
  try {
    return JSON.parse(res.body);
  } catch {
    throw new Error(`body is not JSON: ${res.body.slice(0, 120)}`);
  }
}

const db = openSourceDb();
const exp = expectedCounts(db);
assert(
  exp.total === 20104,
  `source DB drifted: tweets count is ${exp.total}, criteria expect 20104`,
);

// AC3 browse
let browse = null;
await check("AC3 GET ?page=1 → 200 JSON {tweets, meta}", async () => {
  browse = jsonOf(await get("page=1"));
  assert(Array.isArray(browse.tweets), "missing tweets array");
  assert(browse.meta && typeof browse.meta === "object", "missing meta object");
});
await check("AC3 meta.results == 20104 (deleted tweets excluded)", () => {
  assert(browse.meta.results === 20104, `meta.results is ${browse.meta.results}, want 20104`);
});
await check("AC3 tweets.length <= 100", () => {
  assert(browse.tweets.length <= 100, `page returned ${browse.tweets.length} rows`);
});
await check("AC3 every item has id, created_at, full_text", () => {
  for (const t of browse.tweets) {
    for (const k of ["id", "created_at", "full_text"]) {
      assert(t[k] !== undefined && t[k] !== null, `item ${t.id ?? "?"} missing ${k}`);
    }
  }
});
await check("AC3 items ordered created_at descending", () => {
  for (let i = 1; i < browse.tweets.length; i++) {
    assert(
      browse.tweets[i - 1].created_at >= browse.tweets[i].created_at,
      `ascending pair at index ${i}: ${browse.tweets[i - 1].created_at} < ${browse.tweets[i].created_at}`,
    );
  }
});

// AC4 year filter
await check("AC4 GET ?year=2015&page=1 → all created_at start 2015", async () => {
  const j = jsonOf(await get("year=2015&page=1"));
  assert(j.tweets.length > 0, "year=2015 returned no tweets");
  for (const t of j.tweets) {
    assert(String(t.created_at).startsWith("2015"), `created_at ${t.created_at} not in 2015`);
  }
});
await check("AC4 year=2015 meta.results equals source-DB 2015 count", async () => {
  const j = jsonOf(await get("year=2015&page=1"));
  assert(
    j.meta.results === exp.y2015,
    `meta.results is ${j.meta.results}, source DB says ${exp.y2015}`,
  );
});

// AC5 search
let search = null;
await check("AC5 GET q=flickr%20OR%20twitter → 200 JSON", async () => {
  search = jsonOf(await get("q=flickr%20OR%20twitter"));
  assert(Array.isArray(search.tweets), "missing tweets array");
});
await check("AC5 meta.results == 238", () => {
  assert(search.meta.results === 238, `meta.results is ${search.meta.results}, want 238`);
});
await check('AC5 at least one snippet contains "[" highlight markers', () => {
  const hit = search.tweets.some(
    (t) => typeof t.snippet === "string" && t.snippet.includes("["),
  );
  assert(hit, "no result has a snippet field containing [ markers");
});

// AC6 no results
await check("AC6 GET q=zzqxnotaword → 200, tweets [], results 0", async () => {
  const j = jsonOf(await get("q=zzqxnotaword"));
  assert(Array.isArray(j.tweets) && j.tweets.length === 0, `tweets is ${JSON.stringify(j.tweets).slice(0, 80)}`);
  assert(j.meta.results === 0, `meta.results is ${j.meta.results}, want 0`);
});

// AC7 bad input never 500
for (const [label, q] of [
  ["q=AND", "q=AND"],
  ['q="', "q=%22"],
  ["year=abc", "year=abc"],
  ["page=abc", "page=abc"],
  ["q=');DROP TABLE tweets;--", "q=%27%29%3BDROP%20TABLE%20tweets%3B--"],
]) {
  await check(`AC7 ${label} → 400 with JSON body (never 500)`, async () => {
    const res = await get(q);
    assert(res.status !== 500, `${label} returned 500`);
    assert(res.status === 400, `${label} returned ${res.status}, want 400`);
    let parsed;
    try {
      parsed = JSON.parse(res.body);
    } catch {
      throw new Error(`400 body is not JSON: ${res.body.slice(0, 120)}`);
    }
    assert(parsed.error !== undefined || parsed.message !== undefined, "error body has no error/message field");
  });
}
await check("AC7 pageSize=10000 → 200 with <= 100 rows", async () => {
  const res = await get("page=1&pageSize=10000");
  const j = jsonOf(res);
  assert(j.tweets.length <= 100, `pageSize=10000 returned ${j.tweets.length} rows`);
});

db.close();
if (failures.length) {
  console.log(`api: ${failures.length} failing`);
  process.exit(1);
}
