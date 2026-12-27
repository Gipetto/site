// Shared helpers for the tweets-archive acceptance suite (AC1–AC7).
// Node >= 22 (node:sqlite reads the READ-ONLY source-of-truth DB).
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const SRC_DB =
  "/Users/shawn/Documents/twitter-2024-11-05-1b28c043d41004f3c89f45dda18c2d8eccd274b86808bca979481fc0b817eabe/twitter.sqlite";
export const IMAGE = "php:8.4-cli";
export const HOST_PORT = Number(process.env.TWEETS_TEST_PORT || 8080);
export const BASE = `http://127.0.0.1:${HOST_PORT}`;
export const SITE_TWEETS = path.join(REPO, "_site/tweets");
export const SRC_TWEETS = path.join(REPO, "src/tweets");

export function sha256(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

// Source-of-truth DB, strictly read-only. Never write to it.
export function openSourceDb() {
  return new DatabaseSync(SRC_DB, { readOnly: true });
}

// Expected values are derived from the source DB at run time, never from code
// under test. The suite fails loudly if the DB drifted from the counts the
// acceptance criteria were written against.
export function expectedCounts(db) {
  const total = db.prepare("select count(*) as n from tweets").get().n;
  const y2015 = db
    .prepare("select count(*) as n from tweets where created_at like '2015%'")
    .get().n;
  return { total, y2015 };
}

export function git(args) {
  return execFileSync("git", args, { cwd: REPO, encoding: "utf8" });
}
