#!/usr/bin/env node
// One-off generator for Paanch's word lists. Not run at build or runtime --
// its output (src/lib/words/*.ts) is checked into the repo. Re-run manually
// only if the word lists ever need to be regenerated/expanded. See
// CREDITS.md for the exact sources and licenses this pulls from.
//
// Sources:
//  - Guess dictionary: `word-list` npm package (MIT, Sindresorhus/SCOWL).
//  - Frequency ranking: hermitdave/FrequencyWords en_50k.txt (2018), fetched
//    from GitHub at generation time -- code MIT, content CC BY-SA 4.0.
//  - Profanity/slurs: `badwords-list` + `leo-profanity` npm packages (MIT).
//  - Proper-noun (first name) exclusion: hadley/data-baby-names (wraps the
//    US SSA's public-domain historical baby-name data), fetched transiently
//    at generation time only -- never redistributed, used purely to filter
//    name-like words out of our own derived list.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { array as badwordsArray } from "badwords-list";
import leoProfanity from "leo-profanity";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const FREQ_URL = "https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt";
const NAMES_URL = "https://raw.githubusercontent.com/hadley/data-baby-names/master/baby-names.csv";

const SLANG_DENYLIST = new Set([
  "gonna", "wanna", "kinda", "sorta", "gotta", "dunno", "innit", "yknow", "yall", "gimme", "lemme", "outta", "gotcha",
]);
// A small manual pass over borderline entries that slipped past the automated
// profanity/slur filters -- crude or otherwise not a good fit for a casual
// friend-group word game.
const EXTRA_DENYLIST = new Set([
  "pubic", "pimps", "gypsy", "lynch", "mammy", "slave", "jihad", "wench", "spook", "harem",
  "fatso", "bimbo", "sissy", "queer", "hicks", "booty",
  // Proper nouns (surnames/brands/places) that slipped past the first-names
  // and dictionary filters -- not a good fit for a guessable secret word.
  "bundy", "chevy", "cisco", "congo", "costa", "dover", "foyle", "griff", "hades", "hogan",
  "liang", "pasha", "riggs", "sahib", "shiva", "sykes", "tesla", "turks", "vegas", "wales",
  "weber", "yates", "bates",
]);

const SECRET_COUNT = 1500;
const DAILY_COUNT = 450;

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Fetch failed for ${url}: ${res.status}`);
  return res.text();
}

/** Deterministic seeded shuffle (mulberry32) so the daily rotation order is fixed and reproducible. */
function seededShuffle(arr, seed) {
  const out = arr.slice();
  let a = seed;
  function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function main() {
  const dictText = fs.readFileSync(path.join(root, "node_modules/word-list/words.txt"), "utf8");
  const dict = new Set(
    dictText
      .split("\n")
      .map((w) => w.trim())
      .filter(Boolean),
  );
  const guessWords = [...dict].filter((w) => /^[a-z]{5}$/.test(w)).sort();

  const bad = [...new Set([...badwordsArray.map((w) => w.toLowerCase()), ...leoProfanity.list()])].filter(
    (w) => w.length >= 3,
  );
  const isBad = (w) => bad.some((b) => w.includes(b));

  console.log("Fetching frequency list...");
  const freqText = await fetchText(FREQ_URL);
  const freqWords = freqText
    .split("\n")
    .map((l) => l.trim().split(" ")[0])
    .filter(Boolean)
    .map((w) => w.toLowerCase());

  console.log("Fetching historical first-names list (for proper-noun exclusion only, not redistributed)...");
  const namesCsv = await fetchText(NAMES_URL);
  const names = new Set();
  for (const line of namesCsv.split("\n").slice(1)) {
    const m = line.match(/^\d+,"([^"]+)"/);
    if (m) names.add(m[1].toLowerCase());
  }

  const isFive = (w) => /^[a-z]{5}$/.test(w);
  const seen = new Set();
  const candidates = [];
  for (const w of freqWords) {
    if (!isFive(w)) continue;
    if (seen.has(w)) continue;
    seen.add(w);
    if (!dict.has(w)) continue;
    if (isBad(w)) continue;
    if (SLANG_DENYLIST.has(w)) continue;
    if (EXTRA_DENYLIST.has(w)) continue;
    if (names.has(w)) continue;
    candidates.push(w);
  }

  const needed = SECRET_COUNT + DAILY_COUNT;
  if (candidates.length < needed) {
    throw new Error(`Only found ${candidates.length} candidates, need at least ${needed}`);
  }

  const secretWords = candidates.slice(0, SECRET_COUNT).sort();
  const dailyPoolOrdered = candidates.slice(SECRET_COUNT, SECRET_COUNT + DAILY_COUNT);
  const dailyWords = seededShuffle(dailyPoolOrdered, 0x5ca11de5);

  const secretSet = new Set(secretWords);
  const overlap = dailyWords.filter((w) => secretSet.has(w));
  if (overlap.length > 0) throw new Error(`Overlap between secret and daily pools: ${overlap.join(", ")}`);

  const outDir = path.join(root, "src/lib/words");
  fs.mkdirSync(outDir, { recursive: true });

  function writeListFile(filename, exportName, words, comment) {
    const content = `// Generated by scripts/generate-paanch-words.mjs -- see CREDITS.md for sources/licenses.\n${comment}\nexport const ${exportName}: string[] = ${JSON.stringify(words, null, 2)};\n`;
    fs.writeFileSync(path.join(outDir, filename), content);
  }

  writeListFile(
    "paanchGuesses.ts",
    "PAANCH_GUESS_WORDS",
    guessWords,
    `// All 5-letter entries in the \`word-list\` dictionary (MIT) -- every accepted guess, not secret-eligible on its own.`,
  );
  writeListFile(
    "paanchSecrets.ts",
    "PAANCH_SECRET_WORDS",
    secretWords,
    `// Top ${SECRET_COUNT} common 5-letter words by frequency (hermitdave/FrequencyWords, CC BY-SA 4.0), filtered for\n// profanity/slurs and proper nouns. Never used for the daily word -- see paanchDaily.ts.`,
  );
  writeListFile(
    "paanchDaily.ts",
    "PAANCH_DAILY_WORDS",
    dailyWords,
    `// Next ${DAILY_COUNT} common 5-letter words after the secret pool (same source/filtering), in a fixed,\n// deterministically shuffled rotation order -- never used as a match/practice secret.`,
  );

  console.log(`Wrote ${guessWords.length} guess words, ${secretWords.length} secret words, ${dailyWords.length} daily words.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
