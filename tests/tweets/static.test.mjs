// Static acceptance tests: AC1 (build output), AC2 (deploy byte-identity).
// Run with: node tests/tweets/static.test.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { REPO, SRC_DB, SITE_TWEETS, SRC_TWEETS, sha256 } from "./helpers.mjs";

const failures = [];
function check(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (err) {
    failures.push(name);
    console.log(`FAIL ${name}: ${err.message.split("\n")[0]}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// AC1: build succeeds, then index.html has chrome + search input + results container.
check("AC1 npm run build succeeds", () => {
  execFileSync("npm", ["run", "build"], {
    cwd: REPO,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 600_000,
  });
});
const indexHtml = path.join(SITE_TWEETS, "index.html");
check("AC1 _site/tweets/index.html exists", () => {
  assert(fs.existsSync(indexHtml), `missing ${indexHtml} (build did not emit the tweets page)`);
});
check("AC1 index.html contains canonical URL https://top-frog.com/tweets/", () => {
  const html = fs.readFileSync(indexHtml, "utf8");
  assert(
    /<link[^>]*rel=["']canonical["'][^>]*href=["']https:\/\/top-frog\.com\/tweets\/?["']/.test(html),
    "no canonical link to https://top-frog.com/tweets/",
  );
});
check('AC1 index.html has a search input with name="q"', () => {
  const html = fs.readFileSync(indexHtml, "utf8");
  assert(
    /<input\b[^>]*\bname=["']q["']/.test(html),
    'no <input name="q"> in index.html',
  );
});
check("AC1 index.html has a results container element", () => {
  const html = fs.readFileSync(indexHtml, "utf8");
  assert(
    /<[^>]*\bid=["'](results|tweet-results|results-container|search-results)["']/.test(html),
    "no element with id results|tweet-results|results-container|search-results",
  );
});
check("AC1 index.html has no inline <script> bodies (production CSP forbids them)", () => {
  const html = fs.readFileSync(indexHtml, "utf8");
  // Every <script ...> ... </script> pair must be src-based with empty content;
  // a self-closing <script .../> is vacuously fine.
  const inline = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter(
    ([, attrs, body]) => !/\bsrc\s*=/.test(attrs) || body.trim() !== "",
  );
  assert(inline.length === 0, `${inline.length} inline <script> body(ies); CSP script-src would block them`);
});

// AC2: passthrough byte-identity + DB matches source of truth.
for (const f of ["api.php", "tweets.db", ".htaccess"]) {
  check(`AC2 _site/tweets/${f} byte-identical to src/tweets/${f}`, () => {
    const built = path.join(SITE_TWEETS, f);
    const src = path.join(SRC_TWEETS, f);
    assert(fs.existsSync(src), `missing src file ${src}`);
    assert(fs.existsSync(built), `missing built file ${built}`);
    assert(
      sha256(built) === sha256(src),
      `${built} is not byte-identical to ${src}`,
    );
  });
}
check("AC2 src/tweets/tweets.db sha256-identical to source-of-truth twitter.sqlite", () => {
  const src = path.join(SRC_TWEETS, "tweets.db");
  assert(fs.existsSync(src), `missing ${src}`);
  assert(fs.existsSync(SRC_DB), `missing source DB ${SRC_DB}`);
  assert(
    sha256(src) === sha256(SRC_DB),
    "src/tweets/tweets.db is not a byte copy of the source-of-truth DB",
  );
});

if (failures.length) {
  console.log(`static: ${failures.length} failing`);
  process.exit(1);
}
