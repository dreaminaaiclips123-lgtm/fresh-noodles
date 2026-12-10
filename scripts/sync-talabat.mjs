// Syncs lib/menu.ts prices with the live Talabat listing.
// Rule (owner, 2026-12-11): every dish gets the same discount, which is the
// highest discount on any Talabat dish + EXTRA_PERCENT, applied to Talabat's
// original price. Drinks and sauces are shown at full price; the cart
// discounts them (see cartUnitPrice in lib/menu.ts).
// Talabat's own prices go to lib/talabat-prices.json for the staff portal's
// Talabat orders (app/api/menu), since they now differ from the website's.
// Prints a JSON report; writes only on --write.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const TALABAT_URL = "https://www.talabat.com/egypt/restaurant/1000294/fresh-nodles?aid=9290";
const MENU_FILE = new URL("../lib/menu.ts", import.meta.url);
const TALABAT_PRICES_FILE = new URL("../lib/talabat-prices.json", import.meta.url);
// Owner asked (2026-10-14) to match Talabat exactly until further notice; set back to 5 when asked.
const EXTRA_PERCENT = 0;

// Talabat item name -> website item id.
const NAME_TO_ID = {
  "Beef Ramen with Korean Kimchi": "korean-beef-ramen-kimchi",
  "Chicken Ramen Soup": "chicken-ramen-soup",
  "Tom Yum Shrimp Soup": "tom-yum-shrimp-soup",
  "Chicken Laksa Soup": "chicken-laksa-soup",
  "Laksa Shrimp Soup": "laksa-shrimp-soup",
  "Chinese Vegetable Spring Roll": "chinese-vegetable-spring-roll",
  "Spicy Dynamite Chicken": "spicy-dynamite-chicken",
  "Beef Gyoza": "beef-gyoza",
  "Chicken Gyoza": "chicken-gyoza",
  "Shrimp Gyoza": "shrimp-gyoza",
  "Dynamite Shrimp": "shrimp-dynamite",
  "Teriyaki Fries": "teriyaki-fries",
  "Sweet and Sour Chicken": "sweet-and-sour-chicken",
  "Black Pepper Beef": "black-pepper-beef",
  "Sweet & Sour Chicken Bundle": "sweet-sour-chicken-bundle",
  "Beef with Black Pepper Bundle": "beef-black-pepper-bundle",
  "Shrimp with Teriyaki Sauce": "shrimp-teriyaki-sauce",
  "Teriyaki Chicken": "teriyaki-chicken",
  "Spicy Szechuan Chicken": "spicy-szechuan-chicken",
  "Spicy Szechuan Shrimp": "sichuan-spicy-shrimp",
  "Sichuan Spicy Shrimp": "sichuan-spicy-shrimp",
  "Sichuan Sauce Hot Shrimp": "sichuan-spicy-shrimp",
  "Noodles Combo Offer": "noodles-combo-offer",
  "Special Combo Offer": "special-combo-offer",
  "Bao Combo Offer": "bao-combo-offer",
  "Sweet and Sour Shrimp": "sweet-and-sour-shrimp",
  "Indian Chicken Curry": "indian-chicken-curry",
  "Water": "water",
  "Fi Cola": "v-cola",
  "7 Up": "7-up",
  "Spicy Korean Beef Bulgogi": "spicy-korean-bulgogi-beef",
  "Chicken Udon Noodles": "chicken-udon-noodles",
  "Chicken Ramen with Spicy Korean Buldak Sauce": "chicken-ramen-buldak",
  "Japanese Curry Sauce Chicken Ramen": "japanese-curry-chicken-ramen",
  "Fresh Vegetable Noodles": "fresh-vegetable-noodles",
  "Spicy Shrimp Noodles": "spicy-shrimp-noodles",
  "Beef Bulgogi Bao": "beef-bulgogi-bao",
  "Chicken Katsu Bao": "chicken-katsu-bao",
  "Dynamite Shrimp Bao": "dynamite-bao-shrimp",
  // Talabat renamed these (seen 2026-11-15).
  "Pao Combo Offer": "bao-combo-offer",
  "Beef Bulgogi Pao": "beef-bulgogi-bao",
  "Chicken Katsu Pao": "chicken-katsu-bao",
  "Dynamite Shrimp Pao": "dynamite-bao-shrimp",
  "Szechuan Sauce Hot Shrimp": "sichuan-spicy-shrimp",
  "V cola": "v-cola",
  "Fried Rice with Shrimp": "shrimp-fried-rice",
  "Steamed Rice": "steamed-rice",
  "Korean Chicken Salad": "korean-chicken-salad",
  "Korean Kimchi Salad": "korean-kimchi-salad",
  "Spicy Sauce": "spicy-sauce",
  "Soya Sauce": "soya-sauce",
  "Lauo Japanese Spicy Oil": "japanese-spicy-oil",
  "Teriyaki Sauce": "teriyaki-sauce",
  // Added 2026-12-07.
  "Chicken Korean wings": "chicken-korean-wings",
  "Chicken Dynamite wings": "chicken-dynamite-wings",
  "Beef sizzling": "beef-sizzling",
  "Mix seafood sizzling": "mix-seafood-sizzling",
  "Sizzling Chicken Plate": "sizzling-chicken-plate",
  "Red Bull": "red-bull",
};

// Talabat items the owner chose not to list on the website (2026-11-15). Skipped, not reported.
// Vegan mushroom dishes are a Christian-fasting-only menu (owner, 2026-12-07).
const IGNORED_TALABAT = new Set([
  "Thai Beef Salad",
  "Fast Appetizer",
  "Fast Break",
  "Vegan mushrooms with sweet and sour sauce",
  "Vegan mushrooms with spicy Szechuan sauce",
  "Vegan mushrooms with sizzling sauce",
]);

// Shown at full price on the menu; discounted only in the cart.
const FULL_PRICE_IDS = new Set([
  "water",
  "v-cola",
  "7-up",
  "red-bull",
  "spicy-sauce",
  "soya-sauce",
  "japanese-spicy-oil",
  "teriyaki-sauce",
]);

function fail(msg) {
  console.log(JSON.stringify({ ok: false, error: msg }, null, 2));
  process.exit(1);
}

// Talabat sits behind Cloudflare, which answers plain HTTP clients with 403
// (since late November 2026). A real Chrome, run headless, gets the page.
// Two details matter: Headless Chrome's default user agent says "HeadlessChrome"
// and is blocked, and a reused --user-data-dir profile keeps Cloudflare's block
// cookie. So: a normal user agent, a throwaway profile, and a few tries.
const CHROME =
  process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

function loadPage() {
  try {
    return execFileSync(
      CHROME,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        `--user-agent=${USER_AGENT}`,
        "--virtual-time-budget=15000",
        "--dump-dom",
        TALABAT_URL,
      ],
      { encoding: "utf8", timeout: 90_000, maxBuffer: 20 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] }
    );
  } catch (e) {
    return `chrome failed: ${e.message}`;
  }
}

let html = "";
let m = null;
for (let attempt = 1; attempt <= 3 && !m; attempt++) {
  if (attempt > 1) await new Promise((r) => setTimeout(r, 15_000 * (attempt - 1)));
  html = loadPage();
  m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
}
if (!m && /Attention Required|cloudflare/i.test(html)) fail("Talabat (Cloudflare) blocked headless Chrome 3 times");
if (!m) fail("no __NEXT_DATA__ on page (layout changed or blocked)");

const categories = JSON.parse(m[1])?.props?.pageProps?.initialMenuState?.menuData?.categories;
if (!Array.isArray(categories)) fail("menuData.categories missing");

const talabat = new Map();
for (const c of categories) {
  for (const it of c.items ?? []) {
    const price = Number(it.price);
    const old = Number(it.oldPrice);
    if (!it.name || !(price > 0)) continue;
    const original = old > price ? old : price;
    talabat.set(it.name.trim(), { original, price });
  }
}
if (talabat.size < 20) fail(`only ${talabat.size} items parsed; refusing to update`);

// The one discount for every dish: the highest discount on any mapped Talabat dish.
let maxTalabatPct = 0;
for (const [name, t] of talabat) {
  const id = NAME_TO_ID[name];
  if (!id || IGNORED_TALABAT.has(name) || FULL_PRICE_IDS.has(id)) continue;
  maxTalabatPct = Math.max(maxTalabatPct, Math.round((1 - t.price / t.original) * 100));
}

let src = readFileSync(MENU_FILE, "utf8");
const talabatPrices = {};
const changes = [];
const matchedIds = new Set();
const unmapped = [];

for (const [name, t] of talabat) {
  if (IGNORED_TALABAT.has(name)) continue;
  const id = NAME_TO_ID[name];
  if (!id) {
    unmapped.push({ name, original: t.original, price: t.price });
    continue;
  }
  matchedIds.add(id);
  talabatPrices[id] = t.price;
  const talabatPct = Math.round((1 - t.price / t.original) * 100);
  const sitePct = FULL_PRICE_IDS.has(id) ? 0 : maxTalabatPct + EXTRA_PERCENT;
  if (sitePct < 0 || sitePct > 90) fail(`bad discount ${sitePct}% for ${name}`);
  const sitePrice = Math.floor(t.original * (1 - sitePct / 100) + 0.5);

  const re = new RegExp(
    `(id: "${id}",[\\s\\S]*?originalPrice: )(\\d+(?:\\.\\d+)?)(,\\s*price: )(\\d+(?:\\.\\d+)?)(,)`
  );
  const hit = src.match(re);
  if (!hit) fail(`id ${id} not found in lib/menu.ts`);
  const [oldOrig, oldPrice] = [Number(hit[2]), Number(hit[4])];
  if (oldOrig !== t.original || oldPrice !== sitePrice) {
    changes.push({
      id,
      talabat: `${t.original} -> ${t.price} (${talabatPct}% off)`,
      website_before: `${oldOrig} -> ${oldPrice}`,
      website_after: `${t.original} -> ${sitePrice} (${sitePct}% off)`,
    });
    src = src.replace(re, `$1${t.original}$3${sitePrice}$5`);
  }
}

const siteIds = [...src.matchAll(/^\s+id: "([a-z0-9-]+)",\n\s+name:/gm)].map((x) => x[1]);
const missingOnTalabat = siteIds.filter((id) => !matchedIds.has(id));

const sortedTalabat = Object.fromEntries(Object.entries(talabatPrices).sort(([a], [b]) => a.localeCompare(b)));
const talabatJson = JSON.stringify(sortedTalabat, null, 2) + "\n";
let oldTalabatJson = "";
try {
  oldTalabatJson = readFileSync(TALABAT_PRICES_FILE, "utf8");
} catch {}
const talabatPricesChanged = talabatJson !== oldTalabatJson;

if (process.argv.includes("--write")) {
  if (changes.length) writeFileSync(MENU_FILE, src);
  if (talabatPricesChanged) writeFileSync(TALABAT_PRICES_FILE, talabatJson);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      talabatItems: talabat.size,
      websiteDiscountPercent: maxTalabatPct + EXTRA_PERCENT,
      changed: changes.length,
      talabatPricesChanged,
      changes,
      newOnTalabatNotOnSite: unmapped,
      onSiteButMissingFromTalabat: missingOnTalabat,
    },
    null,
    2
  )
);
