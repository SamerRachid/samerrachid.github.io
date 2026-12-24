// ════════════════════════════════════════════════════════════════════
//  BALKOUN · static listing page generator (per-country languages)
//
//  Runs in GitHub Actions on a schedule. Reads every live listing from
//  Supabase and writes a real, crawlable HTML page for each one at
//    /listing/<id>-<arabic-slug>/index.html          (Arabic)
//    /en/listing/<id>-<latin-slug>/index.html        (English)
//    /de/listing/<id>-<latin-slug>/index.html        (German)
//    /fr/listing/<id>-<latin-slug>/index.html        (French)
//  each in the languages of its country's `countries.languages` column only
//  (Syria ar/en/de, Lebanon ar/fr/en; see lang.mjs), linking to its sister
//  languages with hreflang. A listing in any enabled
//  country (see the `countries` table) lives at these same addresses — item
//  pages carry no country prefix (2026-10-17); the page's menus and links point
//  at its country's own pages (/lb/…). generate-pages.mjs runs afterwards and
//  writes the sitemap that lists all of them.
//
//  Nothing here needs a server — it's a build step. GitHub Pages just
//  serves whatever files exist in the repo, and this script is what
//  keeps those files in sync with your database.
// ════════════════════════════════════════════════════════════════════
import fs from "fs";
import path from "path";
import vm from "vm";
import { renderOgCard, OG_WIDTH, OG_HEIGHT } from "./generate-og.mjs";
import { countryLangs, forceEnable, frIn, loadFrLabels, addFrLabels } from "./lang.mjs";
import { curInit, curOn, curUsd, curListing, curUnit, curSchema } from "./cur.mjs";

const SUPABASE_URL = "https://coajrqynjrptujmzjjdh.supabase.co";
const SUPABASE_KEY = "sb_publishable_RmwJTwdLt5P7eh4NtXhw3w_17WPpQ1t"; // public anon key — safe, RLS restricts it to live listings
// service-role key, GitHub Actions secret only (never hardcoded): the og-share.png upload is the one write this
// script does, and writing it with the public key would mean anyone holding that same public key could overwrite
// any listing's share image. The storage policy no longer grants anon/authenticated write on that path — only this
// key (which bypasses RLS) can.
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const SITE = "https://balkoun.com";
const ROOT = path.resolve(".");
let CUR_PRE = "", CUR_CN = { code: "SY", ar: "سوريا", en: "Syria", de: "Syrien", fr: "Syrie", frIn: "en Syrie" }, CUR_LANGS = ["ar", "en", "de"];   // the current listing's country: URL prefix, names, languages

async function sb(endpoint) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } });
  if (!res.ok) throw new Error(`Supabase request failed (${res.status}): ${endpoint}`);
  return res.json();
}
// the server answers at most 1000 rows per request: a bigger table (areas ~8,400, live listings once past 1000) is read page by page
// (with one request for "limit=5000" the English/German pages of 100 listings had lost their area name)
async function sbAll(endpoint) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const rows = await sb(`${endpoint}&offset=${from}&limit=1000`); out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

// the app's own label tables (property types, deed status, condition) so every language matches the site
function loadAppData() {
  const src = fs.readFileSync(path.join(ROOT, "app.html"), "utf8");
  const line = src.split("\n").find((l) => /^var D\s*=\s*\{/.test(l));
  const sandbox = {}; vm.runInNewContext(line.replace(/^var D\s*=/, "D=").replace(/;\s*$/, ""), sandbox);
  return addFrLabels(sandbox.D, FR_LABELS);   // French labels: a 4th entry per row, as the app adds them at runtime
}
const FR_LABELS = loadFrLabels(fs.readFileSync(path.join(ROOT, "app.html"), "utf8"));
const D = loadAppData();
const LI = { ar: 0, en: 1, de: 2, fr: 3 };
const LANGS = { ar: { dir: "rtl", prefix: "", og: "ar_SY" }, en: { dir: "ltr", prefix: "/en", og: "en_US" }, de: { dir: "ltr", prefix: "/de", og: "de_DE" }, fr: { dir: "ltr", prefix: "/fr", og: "fr_FR" } };

// TYPE_AR feeds the Arabic folder slug. Do NOT rename existing keys or values
// here — that would move every already-indexed URL.
const TYPE_AR = { apartment:"شقة", terrace:"تراس", arab:"بيت عربي", villa:"فيلا", duplex:"دوبلكس", floor:"طابق كامل", building:"بناء كامل", shop:"محل تجاري", office:"مكتب", resid:"أرض سكنية", agri:"أرض زراعية", comm:"أرض تجارية" };
const TYPE_ICON = { apartment:"🏢", arab:"🏛️", villa:"🏡", duplex:"🏘️", floor:"🏢", building:"🏬", chalet:"🏖️", farm:"🌾", shop:"🏪", office:"🏢", land:"🗺️", restaurant:"🍽️", warehouse:"🏭", factory:"🏭", resid:"🗺️", agri:"🌱", comm:"🗺️", hotelapt:"🛎️", terrace:"🌇", clinic:"🩺", hotel:"🏨", indust:"🏗️", tourist:"⛰️", house:"🏠", plot:"🗺️", hall:"🎉", showroom:"🖼️", station:"⛽", workshop:"🔧" };
const typeName = (k, lang) => (D.TYPES[k] ? D.TYPES[k][LI[lang]] : (TYPE_AR[k] || k));
// «النشاط» (2026-12-03): free text after the type in titles — «محل تجاري (صيدلية)»
const typeAct = (l, lang) => typeName(l.property_type, lang) + (l.activity ? ` (${String(l.activity).trim()})` : "");
// site_content.extras.property_types (admin tab «أنواع العقارات»): [{code, ar, en, de, fr, sec, order, on}] — labels win
// over the built-ins, a new code is added. Slug words (TYPE_AR) never change for existing keys; a new code gets its Arabic name.
function mergePropertyTypes(rows) {
  if (!Array.isArray(rows)) return;
  for (const r of rows) { const k = String(r.code || "").trim(); if (!k || r.on === false) continue; const b = D.TYPES[k] || [];
    D.TYPES[k] = [r.ar || b[0] || k, r.en || b[1] || r.ar || k, r.de || b[2] || r.en || r.ar || k, r.fr || (FR_LABELS.TYPES || {})[k] || r.en || b[1] || r.ar || k];
    if (!TYPE_AR[k]) TYPE_AR[k] = r.ar || k; }
}
const tabuName = (k, lang) => (D.TABU[k] ? D.TABU[k][LI[lang]] : (k === "none" ? { ar: "بدون طابو", en: "No deed", de: "Kein Grundbuch", fr: "Sans titre" }[lang] : k));
const condName = (k, lang) => (D.COND[k] ? D.COND[k][LI[lang]] : (D.LANDC && D.LANDC[k] ? D.LANDC[k][LI[lang]] : k));
const DIR = { s:["قبلي (جنوبي)","South","Süd","Sud"], n:["شمالي","North","Nord","Nord"], e:["شرقي","East","Ost","Est"], w:["غربي","West","West","Ouest"], se:["قبلي شرقي","South-east","Südost","Sud-est"], sw:["قبلي غربي","South-west","Südwest","Sud-ouest"], ne:["شمالي شرقي","North-east","Nordost","Nord-est"], nw:["شمالي غربي","North-west","Nordwest","Nord-ouest"] };
const PERIOD = { yearly:["سنوي","year","Jahr","an"], monthly:["شهري","month","Monat","mois"], weekly:["أسبوعي","week","Woche","semaine"], daily:["يومي","day","Tag","jour"] };
const S = {
  ar: { home:"الرئيسية", forSale:"للبيع", forRent:"للإيجار", inPlace:(p)=>`في ${p}`, allListings:"كل الإعلانات", details:"التفاصيل", desc:"الوصف", amen:"المرافق", location:"الموقع", onMap:"عرض على الخريطة (OpenStreetMap)", contact:"تواصل مع المالك", from:"الإعلان من", byOwner:"المالك مباشرة", wa:"واتساب", call:"اتصل", openApp:"افتح الإعلان الكامل في الموقع", negotiable:"قابل للتفاوض", ownerPill:"من المالك",
    area:"مساحة", rooms:"غرف", baths:"حمّامات", living:"صالونات", floor:"الطابق", ground:"أرضي", multi:(n)=>`متعدد (${n==2?"طابقين":n<=10?n+" طوابق":n+" طابقاً"})`, of:"من", year:"سنة البناء", power:"ساعات الكهرباء", hday:"ساعة/يوم", cond:"الحالة", dir:"الاتجاه", furnished:"مفروش", unfurnished:"غير مفروش", lease:"مدة العقد", months:"شهر", period:"فترة الإيجار", photoN:(n)=>`صورة ${n}`,
    about:"من نحن", contactUs:"اتصل بنا", brandLine:"بلكون — عقارات سوريا من المالك مباشرة", note:(r)=>`صفحات الإعلانات تُحدَّث تلقائياً من قاعدة بيانات بلكون. الرقم المرجعي ${r}.`, waText:(t,u)=>`مرحبا، مهتم بهذا العقار: ${t}\n${u}`, roomsShort:"غرف", sqm:"م²", sep:"، ", langs:"اللغات", descNote:"" },
  en: { home:"Home", forSale:"for sale", forRent:"for rent", inPlace:(p)=>`in ${p}`, allListings:"All listings", details:"Details", desc:"Description", amen:"Amenities", location:"Location", onMap:"Show on the map (OpenStreetMap)", contact:"Contact the owner", from:"Listed by", byOwner:"owner, no agent", wa:"WhatsApp", call:"Call", openApp:"Open the full listing in the app", negotiable:"negotiable", ownerPill:"Direct from owner",
    area:"Size", rooms:"Rooms", baths:"Bathrooms", living:"Living rooms", floor:"Floor", ground:"Ground", multi:(n)=>`Multi-level (${n} floors)`, of:"of", year:"Year built", power:"Electricity", hday:"h/day", cond:"Condition", dir:"Facing", furnished:"Furnished", unfurnished:"Unfurnished", lease:"Lease", months:"months", period:"Rental period", photoN:(n)=>`photo ${n}`,
    about:"About", contactUs:"Contact", brandLine:"Balkoun — real estate in Syria, direct from owners", note:(r)=>`Listing pages are generated automatically from the Balkoun database. Reference ${r}.`, waText:(t,u)=>`Hello, I am interested in this property: ${t}\n${u}`, roomsShort:"rooms", sqm:"m²", sep:", ", langs:"Languages", descNote:"Description in the owner's words (Arabic):" },
  de: { home:"Start", forSale:"zum Kauf", forRent:"zur Miete", inPlace:(p)=>`in ${p}`, allListings:"Alle Anzeigen", details:"Details", desc:"Beschreibung", amen:"Ausstattung", location:"Lage", onMap:"Auf der Karte zeigen (OpenStreetMap)", contact:"Eigentümer kontaktieren", from:"Anbieter", byOwner:"direkt vom Eigentümer", wa:"WhatsApp", call:"Anrufen", openApp:"Vollständige Anzeige in der App öffnen", negotiable:"verhandelbar", ownerPill:"Direkt vom Eigentümer",
    area:"Fläche", rooms:"Zimmer", baths:"Bäder", living:"Wohnzimmer", floor:"Etage", ground:"EG", multi:(n)=>`Mehrere Etagen (${n})`, of:"von", year:"Baujahr", power:"Strom", hday:"Std./Tag", cond:"Zustand", dir:"Ausrichtung", furnished:"Möbliert", unfurnished:"Unmöbliert", lease:"Mietdauer", months:"Monate", period:"Mietzeitraum", photoN:(n)=>`Foto ${n}`,
    about:"Über uns", contactUs:"Kontakt", brandLine:"Balkoun — Immobilien in Syrien, direkt vom Eigentümer", note:(r)=>`Anzeigenseiten werden automatisch aus der Balkoun-Datenbank erzeugt. Referenz ${r}.`, waText:(t,u)=>`Hallo, ich interessiere mich für diese Immobilie: ${t}\n${u}`, roomsShort:"Zimmer", sqm:"m²", sep:", ", langs:"Sprachen", descNote:"Beschreibung des Eigentümers (Arabisch):" },
  // French (formal "vous"); the brand line takes the country with its article ("au Liban") in renderPage
  fr: { home:"Accueil", forSale:"à vendre", forRent:"à louer", inPlace:(p)=>`à ${p}`, allListings:"Toutes les annonces", details:"Caractéristiques", desc:"Description", amen:"Équipements", location:"Emplacement", onMap:"Voir sur la carte (OpenStreetMap)", contact:"Contacter le propriétaire", from:"Annonce publiée par", byOwner:"directement par le propriétaire", wa:"WhatsApp", call:"Appeler", openApp:"Ouvrir l'annonce complète dans l'application", negotiable:"prix négociable", ownerPill:"Directement du propriétaire",
    area:"Surface", rooms:"Pièces", baths:"Salles de bain", living:"Salons", floor:"Étage", ground:"RDC", multi:(n)=>`Plusieurs niveaux (${n})`, of:"sur", year:"Année de construction", power:"Électricité", hday:"h/jour", cond:"État", dir:"Orientation", furnished:"Meublé", unfurnished:"Non meublé", lease:"Durée du bail", months:"mois", period:"Période de location", photoN:(n)=>`photo ${n}`,
    about:"À propos", contactUs:"Contact", brandLine:"Balkoun — l'immobilier en Syrie, directement auprès des propriétaires", note:(r)=>`Les pages d'annonces sont générées automatiquement à partir de la base de données Balkoun. Référence ${r}.`, waText:(t,u)=>`Bonjour, ce bien m'intéresse : ${t}\n${u}`, roomsShort:"pièces", sqm:"m²", sep:", ", langs:"Langues", descNote:"Description rédigée par le propriétaire (en arabe) :" },
};

const slugAr = (s) => String(s || "").replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-").slice(0, 60);
const slugLatin = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9\s-]/g, "").trim().replace(/\s+/g, "-").slice(0, 60);
const esc = (s) => String(s ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const money = (v) => v == null ? "" : "$" + Number(v).toLocaleString("en");
// the listing's own currency, as its seller chose it (owner, 2026-10-23)
const CUR_LBL = { SYP: { ar: "ل.س", en: "SYP" }, LBP: { ar: "ل.ل", en: "LBP" }, JOD: { ar: "د.أ", en: "JOD" }, TRY: { ar: "ل.ت", en: "TRY" }, EUR: { ar: "€", en: "€" } };
const moneyL = (l, lang) => (l && curOn(l) && l.price_usd != null) ? curListing(l, lang) : (l && l.price_local > 0 && l.price_cur) ? Number(l.price_local).toLocaleString("en") + " " + ((CUR_LBL[l.price_cur] || {})[lang === "ar" ? "ar" : "en"] || l.price_cur) : money(l && l.price_usd);
const PU = { ar: { m2: "للمتر", dunam: "للدونم", qasaba: "للقصبة" }, en: { m2: "per m²", dunam: "per dunam", qasaba: "per qasaba (23.75 m²)" }, de: { m2: "pro m²", dunam: "pro Dunam", qasaba: "pro Qasaba (23,75 m²)" }, fr: { m2: "par m²", dunam: "par dounam", qasaba: "par qasaba (23,75 m²)" } };
const PU_TOT = { ar: "الإجمالي ≈", en: "total ≈", de: "gesamt ≈", fr: "total ≈" };
const POR = { ar: "السعر عند التواصل", en: "Price on request", de: "Preis auf Anfrage", fr: "Prix sur demande" };
const has = (v) => v !== null && v !== undefined && v !== "";
const ltr = (s) => `<span class="ltr">${esc(s)}</span>`;
const nl2br = (s) => esc(s).replace(/\r\n|\r|\n/g, "<br>");
const pill = (text, cls) => `<span class="pill ${cls || ""}">${text}</span>`;
const fact = (label, value) => has(value) ? `<div class="fact"><span class="fl">${esc(label)}</span><span class="fv">${value}</span></div>` : "";
const jsonForScript = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c");

// branded share-image per listing — this is what a plain balkoun.com/listing/<id> link unfurls into on
// Facebook/WhatsApp/Telegram (og:image below), so it carries the logo and price like the admin "روّج" promo
// image, unlike the plain cover photo used as the page's own hero. Uploaded to Supabase Storage rather than
// committed as a GitHub Pages file: GitHub Pages' CDN (Fastly) silently truncates the body of any file fetched
// with a Range request while still claiming the full Content-Length — reproduces on any balkoun.com static
// asset, not just this one — and crawlers like Facebook's DO send Range requests, so the "page" they rendered
// was a cut-off, garbled JPEG. Supabase Storage (already hosting every listing photo) handles Range correctly.
// Skipped once the object exists — a listing's price/photo changing later won't regenerate it; delete the
// object in Storage (folder photos/listings/<id>/og-share.png) to force a refresh.
async function ogImageFor(l, photos) {
  const objPath = `listings/${l.id}/og-share.png`, publicPath = `${SUPABASE_URL}/storage/v1/object/public/photos/photos/${objPath}`;
  if (!process.env.OG_FORCE_REGEN) { try { const head = await fetch(publicPath, { method: "HEAD" }); if (head.ok) return publicPath; } catch (e) {} }
  const cover = photos[0] || l.cover_url || null;
  if (!cover) return null;
  try {
    const W = S.ar, typeLabel = typeAct(l, "ar"), dealLabel = l.deal === "rent" ? W.forRent : W.forSale;
    const areaName = placeNm(l, "ar"), gov = govName(l, "ar"), sizeTxt = has(l.area_m2) ? `${l.area_m2} م2` : "";
    const title = `${typeLabel} ${dealLabel}${sizeTxt ? " " + sizeTxt : ""} — ${[areaName, gov].filter(Boolean).join("، ")}`.replace(/\s+/g, " ").trim();
    const isRent = l.deal === "rent";
    const deed = !isRent && l.tabu ? tabuName(l.tabu, "ar") : "";
    const og = await renderOgCard({
      coverUrl: cover, title, place: [areaName, gov].filter(Boolean).join("، "),
      dealLabel, deed, roomsTxt: has(l.rooms) ? `${l.rooms} غرف` : "",
    });
    if (!SUPABASE_SERVICE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set — og-share.png upload needs the service-role key, the public key no longer has write access");
    const up = await fetch(`${SUPABASE_URL}/storage/v1/object/photos/photos/${objPath}`, {
      method: "POST", headers: { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`, "Content-Type": "image/png", "x-upsert": "true" }, body: og.buffer,
    });
    if (!up.ok) throw new Error(`upload ${up.status}: ${await up.text()}`);
    return publicPath;
  } catch (e) { console.warn(`OG image failed for listing ${l.id}:`, e.message); return null; }
}

let govById = new Map(), areaById = new Map();
const govName = (l, lang) => { const g = govById.get(l.governorate_id); if (lang === "ar" || !g) return l.governorate_ar; return lang === "en" ? (g.name_en || (D.GOVN[g.name_ar] || [])[0] || g.name_ar) : ((D.GOVN[g.name_ar] || [])[1] || g.name_en || g.name_ar); };
const titleSlug = (s) => String(s || "").split("-").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
// 2026-12-14: a listing without a neighbourhood shows the first piece of the place its owner wrote (Arabic pages only);
// facing is any of the four sides, a code of letters in n-s-e-w order («nse») — the eight old values keep their labels.
const lmPiece = l => { let p = String(l.landmark || "").split(/ - | · |،|,/).map(x => x.trim()).filter(Boolean)[0] || ""; if (p.length > 44) p = p.slice(0, 42).replace(/\s+\S*$/, "") + "…"; return p; };
const placeNm = (l, lang) => areaNm(l, lang) || (lang === "ar" ? lmPiece(l) : "");
const DIR4 = { s: ["قبلي", "South", "Süd", "Sud"], n: ["شمالي", "North", "Nord", "Nord"], e: ["شرقي", "East", "Ost", "Est"], w: ["غربي", "West", "West", "Ouest"] };
const dirLabel = (code, li) => DIR[code] ? DIR[code][li] : !/^n?s?e?w?$/.test(code || "") ? String(code || "") : code === "nsew" ? ["الاتجاهات الأربعة", "All four sides", "Alle vier Seiten", "Les quatre côtés"][li] : ["s", "e", "w", "n"].filter(c => code.includes(c)).map(c => DIR4[c][li]).join(li === 0 ? " " : " · ");
const areaNm = (l, lang) => { if (lang === "ar") return l.area_ar || ""; const a = areaById.get(l.area_id); return a ? (a.name_en || titleSlug(a.slug) || a.name_ar) : ""; };
// folder per language — generate-pages.mjs builds the same URLs, keep them in step
function slugFor(l, lang) {
  if (lang === "ar") return `${l.id}-${slugAr((TYPE_AR[l.property_type] || l.property_type) + " " + (l.area_ar || "") + " " + l.governorate_ar)}`;
  return `${l.id}-${slugLatin(typeName(l.property_type, "en") + " " + areaNm(l, "en") + " " + govName(l, "en"))}`;
}
const urlFor = (l, lang) => `${SITE}${LANGS[lang].prefix}/listing/${slugFor(l, lang)}/`;   // no country prefix: one address per listing
const appLink = (lang, p) => `${SITE}${CUR_PRE}/${p}${lang === "ar" ? "" : `?lang=${lang}`}`;
const MARK = `<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="19" y="19" width="62" height="62" fill="none" stroke="currentColor" stroke-width="7"/><path d="M50 5 95 50 50 95 5 50Z" fill="none" stroke="#C4881F" stroke-width="9"/><rect x="42.5" y="42.5" width="15" height="15" fill="currentColor"/></svg>`;

// a tiny 200 page at the id-only address the app links to (/listing/325, also the promo links): search engines get the title,
// description, image and the canonical slug page; a visitor is sent on to the listing's own page in their language (query kept so
// ?src= tags count). It used to go to the home page with a #/listing hash, which flashed the home hero first (owner, 2026-11-08).
// Without it GitHub Pages answered these addresses with 404.html and a 404 status, so every internal link looked broken to Google.
function stubPage(l, photos, ogPath) {
  const W = S.ar, typeLabel = typeAct(l, "ar"), dealLabel = l.deal === "rent" ? W.forRent : W.forSale;
  const sizeTxt = has(l.area_m2) ? `${l.area_m2} ${W.sqm}` : "", areaName = placeNm(l, "ar"), gov = govName(l, "ar");
  const title = `${typeLabel} ${dealLabel} ${sizeTxt} — ${areaName} ${gov} | بلكون`.replace(/\s+/g, " ");
  const desc = ([`${typeLabel} ${dealLabel} ${W.inPlace([areaName, gov].filter(Boolean).join(W.sep))}`, sizeTxt, has(l.rooms) ? `${l.rooms} ${W.roomsShort}` : "", l.tabu ? tabuName(l.tabu, "ar") : "", (curOn(l) && l.price_usd != null ? moneyL(l, "ar") : money(l.price_usd))].filter(Boolean).join(W.sep) + ".").slice(0, 155);
  const url = urlFor(l, "ar"), cover = photos[0] || l.cover_url || SITE + "/brand/og-image.png";
  const pages = Object.fromEntries(CUR_LANGS.map((lg) => [lg, urlFor(l, lg).slice(SITE.length)]));   // the slug page per language, as paths
  const shareImg = ogPath || cover, dims = ogPath ? `<meta property="og:image:width" content="${OG_WIDTH}"><meta property="og:image:height" content="${OG_HEIGHT}">` : "";
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta name="robots" content="noindex, follow"><link rel="canonical" href="${url}">
<meta property="og:type" content="product"><meta property="og:site_name" content="Balkoun"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${esc(shareImg)}">${dims}<meta name="twitter:card" content="summary_large_image">
<style>body{margin:0;background:#14213D;color:#fff;font:15px/1.7 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;text-align:center}a{color:#E3B563}</style></head>
<body><div><p>${esc(title)}</p><a href="${url}">فتح الإعلان</a></div>
<script>${stubGo(pages)}</script></body></html>`;
}
// ?lang= first, then the language the visitor chose before, else Arabic
function stubGo(pages) {
  return `var u=${JSON.stringify(pages)},m=location.search.match(/[?&]lang=([a-z]{2})/),k=m&&m[1];if(!k)try{k=localStorage.getItem("balkoun_lang")}catch(e){}location.replace((u[k]||u.ar)+location.search)`;
}
// ── what makes each listing page its own (2026-10-29): Search Console showed 1,188 pages "discovered, not indexed" and
// 174 "crawled, not indexed" — the pages were ~63 words, nearly alike, and linked to nothing but the home page.
// Each page now carries a plain-language summary, a section about its area built from the live data (how many
// listings, the asking price per m² or the rent for the same type there, and where this one sits against it),
// a breadcrumb up to its governorate and area pages, and links to similar listings — all computed, nothing invented.
const LAND = new Set(["resid", "agri", "comm", "land", "plot", "farm", "tourist", "indust"]);
let GROUPS = { area: new Map(), gov: new Map() };
const median = (a) => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const ppm = (l) => (has(l.price_usd) && Number(l.area_m2) > 0) ? Number(l.price_usd) / Number(l.area_m2) : null;
function indexListings(listings) {
  GROUPS = { area: new Map(), gov: new Map() };
  const put = (m, k, l) => (m.get(k) || m.set(k, []).get(k)).push(l);
  for (const l of listings) { const c = l.country_code || "SY"; if (l.area_id) put(GROUPS.area, `${c}|${l.deal}|${l.area_id}`, l); if (l.governorate_id) put(GROUPS.gov, `${c}|${l.deal}|${l.governorate_id}`, l); }
}
// same type, same deal: the area if it has 3+ priced comparables, else the governorate; rent compares only the same period
function marketFor(l) {
  const c = l.country_code || "SY", same = (o) => o.id !== l.id && o.property_type === l.property_type && (l.deal !== "rent" || (o.rental_period || "") === (l.rental_period || ""));
  const val = l.deal === "rent" ? (o) => (has(o.price_usd) ? Number(o.price_usd) : null) : ppm;
  for (const [scope, key] of [["area", `${c}|${l.deal}|${l.area_id}`], ["gov", `${c}|${l.deal}|${l.governorate_id}`]]) {
    const vals = (GROUPS[scope].get(key) || []).filter(same).map(val).filter((v) => v != null && v > 0);
    if (vals.length >= 3) return { scope, n: vals.length, med: median(vals), mine: val(l) };
  }
  return null;
}
function similarFor(l, max) {
  const c = l.country_code || "SY", seen = new Set([l.id]), out = [];
  const take = (arr) => { for (const o of arr) { if (out.length >= max) return; if (seen.has(o.id)) continue; seen.add(o.id); out.push(o); } };
  const area = GROUPS.area.get(`${c}|${l.deal}|${l.area_id}`) || [], gov = GROUPS.gov.get(`${c}|${l.deal}|${l.governorate_id}`) || [];
  take(area.filter((o) => o.property_type === l.property_type)); take(area);
  take(gov.filter((o) => o.property_type === l.property_type)); take(gov.filter((o) => LAND.has(o.property_type) === LAND.has(l.property_type)));
  return out;
}
const fmtUsd = (v) => "$" + Math.round(v).toLocaleString("en");
const fmtUsdX = (v, l, lang, mine) => curOn(l) ? (mine ? curListing(l, lang, v) : curUsd(v, lang)) : fmtUsd(v);   // panel model: the site's main currency
const X = {
  ar: { aboutArea: "عن المنطقة", similar: "إعلانات مشابهة", seeArea: (d, a) => `كل العقارات ${d} في ${a}`, seeGov: (d, g) => `كل العقارات ${d} في محافظة ${g}`,
    count: (d, a, n, g, gn) => `عدد العقارات المعروضة ${d} على بلكون في ${a} الآن: ${n}، وفي محافظة ${g} كلها: ${gn}.`,
    countGov: (d, g, gn) => `عدد العقارات المعروضة ${d} على بلكون في محافظة ${g} الآن: ${gn}.`,
    mixLead: "أكثر الأنواع المعروضة هناك:",
    ppmLine: (t, d, sc, v, n) => `متوسط السعر المطلوب للمتر في إعلانات «${t}» ${d} في ${sc}: ${v} للمتر المربع، حسب الإعلانات التي فيها سعر ومساحة (عددها ${n}).`,
    rentLine: (t, sc, v, per, n) => `متوسط الإيجار المطلوب لإعلانات «${t}» في ${sc}: ${v}${per ? " " + per : ""}، حسب الإعلانات المشابهة (عددها ${n}).`,
    mineAbove: (v, pct) => `سعر هذا العقار ${v}، أي أعلى من المتوسط بنحو ${pct}٪.`, mineBelow: (v, pct) => `سعر هذا العقار ${v}، أي أقل من المتوسط بنحو ${pct}٪.`, mineNear: (v) => `سعر هذا العقار ${v}، قريب من المتوسط.`,
    perM2: "للمتر", perP: { yearly: "في السنة", monthly: "في الشهر", weekly: "في الأسبوع", daily: "في اليوم" }, inGov: (g) => `محافظة ${g}`,
    sum: { size: (v) => `بمساحة ${v} م²`, rooms: (v) => `عدد الغرف ${v}`, baths: (v) => `عدد الحمّامات ${v}`, floor: (v) => `في الطابق ${v}`, ground: "في الطابق الأرضي", built: (v) => `بُني سنة ${v}`, deed: (v) => `نوع الملكية: ${v}`, price: (v) => `السعر المطلوب ${v}`, ppm: (v) => `أي نحو ${v} للمتر المربع`, owner: "معروض من المالك مباشرة بلا عمولة", neg: "والسعر قابل للتفاوض" },
    note: "الأرقام محسوبة تلقائياً من الإعلانات المعروضة على بلكون اليوم، وهي أسعار مطلوبة لا أسعار بيع نهائية." },
  en: { aboutArea: "About the area", similar: "Similar listings", seeArea: (d, a) => `All properties ${d} in ${a}`, seeGov: (d, g) => `All properties ${d} in ${g} governorate`,
    count: (d, a, n, g, gn) => `Properties ${d} on Balkoun in ${a} right now: ${n}; across ${g} governorate: ${gn}.`,
    countGov: (d, g, gn) => `Properties ${d} on Balkoun across ${g} governorate right now: ${gn}.`,
    mixLead: "Most listed types there:",
    ppmLine: (t, d, sc, v, n) => `Average asking price for ${t} ${d} in ${sc}: ${v} per m², from ${n} listings with a price and a size.`,
    rentLine: (t, sc, v, per, n) => `Average asking rent for ${t} in ${sc}: ${v}${per ? " " + per : ""}, from ${n} listings.`,
    mineAbove: (v, pct) => `This property asks ${v}, about ${pct}% above that average.`, mineBelow: (v, pct) => `This property asks ${v}, about ${pct}% below that average.`, mineNear: (v) => `This property asks ${v}, close to that average.`,
    perM2: "per m²", perP: { yearly: "per year", monthly: "per month", weekly: "per week", daily: "per day" }, inGov: (g) => `${g} governorate`,
    sum: { size: (v) => `${v} m²`, rooms: (v) => `${v} rooms`, baths: (v) => `${v} bathrooms`, floor: (v) => `on floor ${v}`, ground: "on the ground floor", built: (v) => `built in ${v}`, deed: (v) => `title: ${v}`, price: (v) => `asking ${v}`, ppm: (v) => `about ${v} per m²`, owner: "offered directly by the owner, no commission", neg: "price negotiable" },
    note: "Figures are computed automatically from the listings live on Balkoun today; they are asking prices, not final sale prices." },
  de: { aboutArea: "Über die Lage", similar: "Ähnliche Anzeigen", seeArea: (d, a) => `Alle Immobilien ${d} in ${a}`, seeGov: (d, g) => `Alle Immobilien ${d} im Gouvernement ${g}`,
    count: (d, a, n, g, gn) => `Immobilien ${d} auf Balkoun in ${a} derzeit: ${n}; im ganzen Gouvernement ${g}: ${gn}.`,
    countGov: (d, g, gn) => `Immobilien ${d} auf Balkoun im Gouvernement ${g} derzeit: ${gn}.`,
    mixLead: "Am häufigsten angeboten:",
    ppmLine: (t, d, sc, v, n) => `Durchschnittlicher Angebotspreis für ${t} ${d} in ${sc}: ${v} pro m², aus ${n} Anzeigen mit Preis und Fläche.`,
    rentLine: (t, sc, v, per, n) => `Durchschnittliche Angebotsmiete für ${t} in ${sc}: ${v}${per ? " " + per : ""}, aus ${n} Anzeigen.`,
    mineAbove: (v, pct) => `Diese Immobilie: ${v}, etwa ${pct} % über dem Durchschnitt.`, mineBelow: (v, pct) => `Diese Immobilie: ${v}, etwa ${pct} % unter dem Durchschnitt.`, mineNear: (v) => `Diese Immobilie: ${v}, nahe am Durchschnitt.`,
    perM2: "pro m²", perP: { yearly: "pro Jahr", monthly: "pro Monat", weekly: "pro Woche", daily: "pro Tag" }, inGov: (g) => `Gouvernement ${g}`,
    sum: { size: (v) => `${v} m²`, rooms: (v) => `${v} Zimmer`, baths: (v) => `${v} Bäder`, floor: (v) => `${v}. Etage`, ground: "Erdgeschoss", built: (v) => `Baujahr ${v}`, deed: (v) => `Eigentum: ${v}`, price: (v) => `Preis ${v}`, ppm: (v) => `etwa ${v} pro m²`, owner: "direkt vom Eigentümer, ohne Provision", neg: "Preis verhandelbar" },
    note: "Die Zahlen werden automatisch aus den heute auf Balkoun aktiven Anzeigen berechnet; es sind Angebotspreise, keine Verkaufspreise." },
  fr: { aboutArea: "À propos du quartier", similar: "Annonces similaires", seeArea: (d, a) => `Tous les biens ${d} à ${a}`, seeGov: (d, g) => `Tous les biens ${d} dans le gouvernorat de ${g}`,
    count: (d, a, n, g, gn) => `Biens ${d} sur Balkoun à ${a} actuellement : ${n} ; dans tout le gouvernorat de ${g} : ${gn}.`,
    countGov: (d, g, gn) => `Biens ${d} sur Balkoun dans le gouvernorat de ${g} actuellement : ${gn}.`,
    mixLead: "Types les plus proposés :",
    ppmLine: (t, d, sc, v, n) => `Prix moyen demandé pour ${t} ${d} à ${sc} : ${v} le m², sur ${n} annonces avec prix et surface.`,
    rentLine: (t, sc, v, per, n) => `Loyer moyen demandé pour ${t} à ${sc} : ${v}${per ? " " + per : ""}, sur ${n} annonces.`,
    mineAbove: (v, pct) => `Ce bien : ${v}, environ ${pct} % au-dessus de la moyenne.`, mineBelow: (v, pct) => `Ce bien : ${v}, environ ${pct} % en dessous de la moyenne.`, mineNear: (v) => `Ce bien : ${v}, proche de la moyenne.`,
    perM2: "le m²", perP: { yearly: "par an", monthly: "par mois", weekly: "par semaine", daily: "par jour" }, inGov: (g) => `gouvernorat de ${g}`,
    sum: { size: (v) => `${v} m²`, rooms: (v) => `${v} pièces`, baths: (v) => `${v} salles de bain`, floor: (v) => `au ${v}e étage`, ground: "au rez-de-chaussée", built: (v) => `construit en ${v}`, deed: (v) => `titre : ${v}`, price: (v) => `prix demandé ${v}`, ppm: (v) => `environ ${v} le m²`, owner: "proposé directement par le propriétaire, sans commission", neg: "prix négociable" },
    note: "Chiffres calculés automatiquement à partir des annonces en ligne sur Balkoun aujourd'hui ; ce sont des prix demandés, pas des prix de vente." },
};
const govSlug = (l) => { const g = govById.get(l.governorate_id); return g && g.slug && g.enabled !== false && !g.merged_into ? g.slug : null; };
const areaSlug = (l) => { const a = areaById.get(l.area_id); return a && a.slug && a.enabled !== false ? a.slug : null; };   // a merged-away area (disabled) has no page
const dealSlug = (l) => (l.deal === "rent" ? "for-rent" : "for-sale");
const govPageUrl = (l, lang) => govSlug(l) ? `${SITE}${CUR_PRE}${LANGS[lang].prefix}/${dealSlug(l)}/${govSlug(l)}/` : null;
const areaPageUrl = (l, lang) => govSlug(l) && areaSlug(l) ? `${SITE}${CUR_PRE}${LANGS[lang].prefix}/${dealSlug(l)}/${govSlug(l)}/${areaSlug(l)}/` : null;
function summaryLine(l, lang, typeLabel, dealLabel, place, tabuLabel) {
  const Z = X[lang].sum, W = S[lang], bits = [];
  if (has(l.area_m2)) bits.push(Z.size(ltr(l.area_m2)));
  if (has(l.rooms) && Number(l.rooms) > 0) bits.push(Z.rooms(ltr(l.rooms)));
  if (has(l.baths) && Number(l.baths) > 0) bits.push(Z.baths(ltr(l.baths)));
  if (has(l.floor)) bits.push(Number(l.floor) === 0 ? Z.ground : Z.floor(ltr(l.floor)));
  if (has(l.year_built)) bits.push(Z.built(ltr(l.year_built)));
  if (tabuLabel && l.deal !== "rent") bits.push(Z.deed(esc(tabuLabel)));
  // a sale priced per m² / per dunam (2026-11-08): «170$ للمتر (الإجمالي ≈ 102,000$)»
  if (has(l.price_usd) && l.deal !== "rent" && (l.price_unit === "m2" || l.price_unit === "dunam" || l.price_unit === "qasaba") && Number(l.price_unit_value) > 0) {
    const uv = curOn(l) ? curUnit(l, lang) : (l.price_local > 0 && l.price_cur) ? Number(l.price_unit_value).toLocaleString("en") + " " + ((CUR_LBL[l.price_cur] || {})[lang === "ar" ? "ar" : "en"] || l.price_cur) : money(l.price_unit_value);
    bits.push(Z.price(`${ltr(uv)} ${PU[lang] ? PU[lang][l.price_unit] : PU.en[l.price_unit]} (${PU_TOT[lang] || PU_TOT.en} ${ltr(moneyL(l, lang))})`));
  } else if (has(l.price_usd)) { bits.push(Z.price(ltr(moneyL(l, lang)))); const v = ppm(l); if (v && l.deal !== "rent") bits.push(Z.ppm(ltr(fmtUsdX(v, l, lang, 1)))); }
  if (l.by_owner) bits.push(Z.owner);
  if (l.price_negotiable) bits.push(Z.neg);
  const sep = lang === "ar" ? "، " : ", ", head = `${esc(typeLabel)} ${esc(dealLabel)}${place ? " " + esc(W.inPlace(place)) : ""}`;
  return `<p class="sum">${head}${bits.length ? sep + bits.join(sep) : ""}.</p>`;
}
function areaSection(l, lang, typeLabel, dealLabel, areaName, gov) {
  const Z = X[lang], c = l.country_code || "SY", sep = lang === "ar" ? "، " : ", ";
  const inArea = l.area_id ? (GROUPS.area.get(`${c}|${l.deal}|${l.area_id}`) || []) : [], inGov = GROUPS.gov.get(`${c}|${l.deal}|${l.governorate_id}`) || [];
  const ps = [];
  ps.push(areaName && inArea.length ? Z.count(esc(dealLabel), esc(areaName), ltr(inArea.length), esc(gov), ltr(inGov.length)) : Z.countGov(esc(dealLabel), esc(gov), ltr(inGov.length)));
  const pool = inArea.length >= 4 ? inArea : inGov, mix = new Map();
  for (const o of pool) mix.set(o.property_type, (mix.get(o.property_type) || 0) + 1);
  const top = [...mix.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (top.length > 1) ps.push(`${Z.mixLead} ${top.map(([k, n]) => `${esc(typeName(k, lang))} (${ltr(n)})`).join(sep)}.`);
  const m = marketFor(l);
  if (m) {
    const sc = m.scope === "area" && areaName ? esc(areaName) : esc(Z.inGov(gov));
    if (l.deal === "rent") ps.push(Z.rentLine(esc(typeLabel), sc, ltr(fmtUsdX(m.med, l, lang)), Z.perP[l.rental_period] || "", ltr(m.n)));
    else ps.push(Z.ppmLine(esc(typeLabel), esc(dealLabel), sc, ltr(fmtUsdX(m.med, l, lang)), ltr(m.n)));
    if (m.mine) {
      const pct = Math.round((m.mine / m.med - 1) * 100), mv = ltr(fmtUsdX(m.mine, l, lang, 1) + (l.deal === "rent" ? "" : " " + Z.perM2));
      ps.push(Math.abs(pct) < 5 ? Z.mineNear(mv) : pct > 0 ? Z.mineAbove(mv, ltr(pct)) : Z.mineBelow(mv, ltr(-pct)));
    }
  }
  const au = areaName ? areaPageUrl(l, lang) : null, gu = govPageUrl(l, lang);
  const links = [au ? `<a class="maplink" href="${au}">${esc(Z.seeArea(dealLabel, areaName))}</a>` : "", gu ? `<a class="maplink" href="${gu}">${esc(Z.seeGov(dealLabel, gov))}</a>` : ""].filter(Boolean).join(" ");
  return `<section class="card mkt"><h2>${Z.aboutArea}</h2>${ps.map((t) => `<p>${t}</p>`).join("")}${m ? `<p class="mnote">${Z.note}</p>` : ""}${links ? `<div class="mlinks">${links}</div>` : ""}</section>`;
}
function similarSection(l, lang) {
  const list = similarFor(l, 6); if (!list.length) return "";
  return `<section class="card"><h2>${X[lang].similar}</h2><ul class="sims">${list.map((o) => {
    const t = `${typeAct(o, lang)} ${o.deal === "rent" ? S[lang].forRent : S[lang].forSale}${has(o.area_m2) ? ` · ${o.area_m2} ${S[lang].sqm}` : ""}`, pl = [areaNm(o, lang), govName(o, lang)].filter(Boolean).join(S[lang].sep);
    return `<li><a href="${urlFor(o, lang)}"><b>${esc(t)}</b><span>${esc(pl)}</span><em>${o.price_usd == null ? esc(POR[lang] || POR.en) : ltr(moneyL(o, lang))}</em></a></li>`; }).join("")}</ul></section>`;
}
function crumbs(l, lang, dealLabel, areaName, gov) {
  const home = lang === "ar" ? SITE + CUR_PRE + "/" : `${SITE}${CUR_PRE}/?lang=${lang}`, gu = govPageUrl(l, lang), au = areaName ? areaPageUrl(l, lang) : null;
  const items = [[S[lang].home, home], gu ? [`${dealLabel} ${S[lang].inPlace(gov)}`, gu] : null, au ? [areaName, au] : null].filter(Boolean);
  return { html: `<nav class="crumb">${items.map(([n, u]) => `<a href="${u}">${esc(n)}</a>`).join("<i>›</i>")}</nav>`,
    ld: { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: items.map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: u })) } };
}
function renderPage(l, photos, lang, ogPath) {
  const W = S[lang], L = LANGS[lang];
  const typeLabel = typeAct(l, lang), typePlain = typeName(l.property_type, lang);   // the area price lines speak of the type alone
  const typeIcon = TYPE_ICON[l.property_type] || "🏠";
  const tabuLabel = l.tabu ? tabuName(l.tabu, lang) : "";
  const condLabel = l.condition ? condName(l.condition, lang) : "";
  const isRent = l.deal === "rent";
  const dealLabel = isRent ? W.forRent : W.forSale;
  const periodLabel = isRent && l.rental_period ? (PERIOD[l.rental_period] ? PERIOD[l.rental_period][LI[lang]] : l.rental_period) : "";
  const areaName = areaNm(l, lang), gov = govName(l, lang);
  const placeName = placeNm(l, lang), place = [placeName, gov].filter(Boolean).join(W.sep);
  // «شقة للبيع — خلف جامع الرحمن، حلب», not «في خلف…»
  const inPlaceTxt = (!areaName && placeName && /^(خلف|قرب|بالقرب|قريب|مقابل|جانب|بجانب|عند|على|علي|أمام|امام|بعد|قبل|بين|أول|اول|آخر|اخر|ضمن|فوق|تحت|نزلة|دخلة|طلعة|مفرق)(\s|$)/.test(placeName)) ? "— " + place : W.inPlace(place);

  const sizeTxt = has(l.area_m2) ? `${l.area_m2} ${W.sqm}` : "";
  // the ref (unique per listing) keeps the <title> unique even when two listings share the same type, size,
  // deal and area — a common collision with 1000+ listings in a market with a limited set of area/type/size
  // combinations (772 of 1,164 pages shared a title before this)
  const title = lang === "ar" ? `${typeLabel} ${dealLabel} ${sizeTxt} — ${placeName} ${gov} (${l.ref}) | بلكون`
    : `${typeLabel} ${dealLabel}${sizeTxt ? `, ${sizeTxt}` : ""} ${W.inPlace(place)} (${l.ref}), ${CUR_CN[lang] || CUR_CN.en} | Balkoun`;
  const leadBits = [`${typeLabel} ${dealLabel} ${inPlaceTxt}`, sizeTxt, has(l.rooms) ? `${l.rooms} ${W.roomsShort}` : "", tabuLabel, moneyL(l, lang)].filter(Boolean);
  const lead = leadBits.join(W.sep) + ".";
  const ownText = (l.description || "").replace(/\s+/g, " ").trim();
  const desc = (lead + (lang === "ar" && ownText ? " " + ownText : "")).slice(0, 155);

  const url = urlFor(l, lang);
  const alts = Object.fromEntries(CUR_LANGS.map((k) => [k, urlFor(l, k)]));   // only the languages built for the listing's country
  const appUrl = `${SITE}/listing/${l.id}${lang === "ar" ? "" : `?lang=${lang}`}`;

  const allPhotos = photos.length ? photos : (l.cover_url ? [l.cover_url] : []);
  const cover = allPhotos[0] || "";
  const thumbs = allPhotos.slice(1, 7);
  const shareImg = ogPath || cover || SITE + "/brand/og-image.png";
  const shareDims = ogPath ? `<meta property="og:image:width" content="${OG_WIDTH}"><meta property="og:image:height" content="${OG_HEIGHT}">` : "";

  const phoneDigits = (l.contact_phone || "").replace(/\D/g, "");
  const tel = phoneDigits ? `tel:+${phoneDigits}` : null;
  const wa = phoneDigits && l.accepts_whatsapp !== false ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(W.waText(title, url))}` : null;
  const contactName = l.contact_name || l.owner_name || "";
  const refCode = `BK-${l.id}`;
  const osm = has(l.lat) && has(l.lng) ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(l.lat)}&mlon=${encodeURIComponent(l.lng)}#map=16/${encodeURIComponent(l.lat)}/${encodeURIComponent(l.lng)}` : null;

  const hero = cover
    ? `<a class="hero" href="${esc(cover)}" target="_blank" rel="noopener"><img src="${esc(cover)}" alt="${esc(title)}" width="1080" height="608" fetchpriority="high"></a>`
    : `<div class="hero ph" role="img" aria-label="${esc(typeLabel)}"><img src="${SITE}/brand/logo-light.png" alt="Balkoun" width="240" height="69"></div>`;
  const thumbStrip = thumbs.length ? `<div class="thumbs">${thumbs.map((p, i) => `<a href="${esc(p)}" target="_blank" rel="noopener"><img src="${esc(p)}" alt="${esc(typeLabel)} — ${W.photoN(i + 2)}" loading="lazy"></a>`).join("")}</div>` : "";

  const pills = [tabuLabel ? pill(esc(tabuLabel), l.tabu === "green" ? "ok" : "grey") : "", l.by_owner ? pill(W.ownerPill, "gold") : "", pill(ltr(refCode), "muted")].filter(Boolean).join("");

  const floorText = has(l.floor) ? (Number(l.floor) === 0 ? W.ground : ltr(l.floor)) + (has(l.floors_total) ? ` ${W.of} ${ltr(l.floors_total)}` : "") : (Number(l.floors_total) >= 2 && l.section !== "land" ? W.multi(Number(l.floors_total)) : null);   // «متعدد» (2026-11-30)
  const furnishedText = typeof l.furnished === "boolean" ? (l.furnished ? W.furnished : W.unfurnished) : (has(l.furnished) ? esc(l.furnished) : null);
  const facts = [
    fact(W.area, has(l.area_m2) ? `${ltr(l.area_m2)} ${W.sqm}` : null),
    fact(W.rooms, has(l.rooms) ? ltr(l.rooms) : null),
    fact(W.baths, has(l.baths) ? ltr(l.baths) : null),
    fact(W.living, has(l.living_rooms) ? ltr(l.living_rooms) : null),
    fact(W.floor, floorText),
    fact(W.year, has(l.year_built) ? ltr(l.year_built) : null),
    fact(W.power, has(l.power_hours) ? `${ltr(l.power_hours)} ${W.hday}` : null),
    fact(W.cond, condLabel ? esc(condLabel) : null),
    fact(W.dir, has(l.direction) ? esc(dirLabel(l.direction, LI[lang])) : null),
    fact(W.furnished, furnishedText),
    fact(W.lease, isRent && has(l.lease_months) ? `${ltr(l.lease_months)} ${W.months}` : null),
    fact(W.period, periodLabel ? esc(periodLabel) : null),
  ].join("");
  const amenities = Array.isArray(l.amenities) ? l.amenities.filter(Boolean) : [];

  const jsonLd = {
    "@context": "https://schema.org", "@type": "RealEstateListing", "name": title, "description": l.description || desc, "url": url, "inLanguage": lang,
    "datePosted": l.created_at, "identifier": refCode, ...(allPhotos.length ? { "image": allPhotos } : {}),
    // schema.org's Offer.price must be a number when present; a price-on-request listing (price_usd null) used
    // to emit "price":null, which fails structured-data validation — omit the key entirely instead
    "offers": { "@type": "Offer", ...(has(l.price_usd) ? { "price": curOn(l) ? curSchema(l).price : l.price_usd } : {}), "priceCurrency": curOn(l) ? curSchema(l).priceCurrency : "USD", "availability": "https://schema.org/InStock", "url": url },
    "address": { "@type": "PostalAddress", "addressLocality": areaName || gov, "addressRegion": gov, "addressCountry": CUR_CN.code },
    ...(has(l.lat) && has(l.lng) ? { "geo": { "@type": "GeoCoordinates", "latitude": l.lat, "longitude": l.lng } } : {}),
    ...(has(l.area_m2) ? { "floorSize": { "@type": "QuantitativeValue", "value": l.area_m2, "unitCode": "MTK" } } : {}),
    // the rooms belong to the place itself (schema.org: Accommodation), not to the listing page
    ...(has(l.rooms) || has(l.area_m2) ? { "about": { "@type": "Accommodation", ...(has(l.rooms) ? { "numberOfRooms": l.rooms } : {}), ...(has(l.area_m2) ? { "floorSize": { "@type": "QuantitativeValue", "value": l.area_m2, "unitCode": "MTK" } } : {}) } } : {}),
    ...((l.videos || []).length ? { "video": (l.videos || []).map((v) => ({ "@type": "VideoObject", "name": title, "description": lead, "contentUrl": v.url, ...(v.thumb_url ? { "thumbnailUrl": v.thumb_url } : {}), "uploadDate": l.created_at })) } : {}),
  };
  const cr = crumbs(l, lang, dealLabel, areaName, gov);
  const langBar = `<nav class="langs" aria-label="${W.langs}">${CUR_LANGS.map((k) => `<a href="${alts[k]}" hreflang="${k}" class="${k === lang ? "on" : ""}">${k === "ar" ? "عربي" : k.toUpperCase()}</a>`).join("")}</nav>`;

  return `<!DOCTYPE html><html lang="${lang}" dir="${L.dir}"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="index, follow">
<meta name="theme-color" content="#14213D">
<link rel="canonical" href="${url}">
${CUR_LANGS.map((k) => `<link rel="alternate" hreflang="${k}" href="${alts[k]}">`).join("\n")}
<link rel="alternate" hreflang="x-default" href="${alts.ar}">
<meta property="og:type" content="product">
<meta property="og:site_name" content="Balkoun">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${esc(shareImg)}">${shareDims}
<meta property="og:locale" content="${lang === "ar" ? "ar_" + CUR_CN.code : L.og}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(shareImg)}">
<link rel="icon" type="image/svg+xml" href="${SITE}/brand/favicon.svg"><link rel="apple-touch-icon" href="${SITE}/brand/apple-touch-icon.png">
<script type="application/ld+json">${jsonForScript(jsonLd)}</script>
<script type="application/ld+json">${jsonForScript(cr.ld)}</script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Kufi+Arabic:wght@400;500;600;700;800&family=Lato:wght@400;700;900&display=swap" rel="stylesheet">
<style>
:root{--navy:#14213D;--navy-2:#0D1729;--navy-w:#EEF1F7;--gold:#C4881F;--gold-w:#FDF5E7;
--ink:#22252A;--grey:#6B7280;--light:#9CA3AF;--line:#E4E4E7;--page:#F6F6F7;--card:#FFF;
--ok:#2E7D5B;--ok-w:#EAF5EF;--f:'Noto Kufi Arabic','Lato',system-ui,sans-serif;
--sh:0 1px 2px rgba(20,33,61,.06);--sh2:0 2px 8px rgba(20,33,61,.10)}
html[lang=en],html[lang=de]{--f:'Lato','Noto Kufi Arabic',system-ui,sans-serif}${lang === "fr" ? "\nhtml[lang=fr]{--f:'Lato','Noto Kufi Arabic',system-ui,sans-serif}" : ""}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-text-size-adjust:100%}
body{background:var(--page);color:var(--ink);font-family:var(--f);font-size:15px;line-height:1.8;-webkit-font-smoothing:antialiased;overflow-x:hidden;padding-bottom:132px}
a{color:inherit;text-decoration:none}
img{display:block;max-width:100%}
:focus-visible{outline:2px solid var(--navy);outline-offset:2px}
.ltr{direction:ltr;display:inline-block;font-variant-numeric:tabular-nums;unicode-bidi:isolate}
.wrap{max-width:1080px;margin:0 auto;padding-inline:16px}
.top{background:var(--navy);color:#fff}
.top .wrap{display:flex;align-items:center;justify-content:space-between;height:56px;direction:ltr;gap:12px}
.logo{display:inline-flex;align-items:center;gap:6px;color:#CFC4AE;flex-direction:row-reverse;margin-left:auto}
.logo svg{width:34px;height:34px}.logo .w{display:flex;flex-direction:column;align-items:flex-end;line-height:1}.logo .w b{font:800 20px/1 'Noto Kufi Arabic',sans-serif}.logo .w small{font:700 8.5px 'Lato',sans-serif;letter-spacing:.34em;color:#9DB0CC;margin-top:3px}
.top nav{display:flex;gap:14px}.top nav a{font-size:14.5px;color:rgba(255,255,255,.86);font-weight:600}
.top nav a:hover{color:var(--gold)}
.langs{display:flex;gap:6px;font-size:12px}.langs a{padding:3px 8px;border-radius:999px;border:1px solid rgba(255,255,255,.22);color:rgba(255,255,255,.8);font-weight:600}.langs a.on{background:rgba(255,255,255,.14);color:#fff}
.main{padding-top:16px;display:grid;gap:16px;grid-template-columns:1fr}
.col{display:grid;gap:16px;align-content:start}
.hero{display:block;width:100%;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:var(--navy-2);box-shadow:var(--sh)}
.hero img{width:100%;height:100%;object-fit:cover}
.hero.ph{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:rgba(255,255,255,.85)}
.hero.ph img{width:40%;max-width:260px;height:auto;object-fit:contain}
.thumbs{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-top:8px}
.thumbs a{display:block;aspect-ratio:4/3;border-radius:8px;overflow:hidden;background:var(--navy-w)}
.thumbs img{width:100%;height:100%;object-fit:cover}
.lvid{display:block;width:100%;max-height:440px;margin-top:10px;border-radius:12px;background:#000}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:var(--sh);padding:18px}
.card h2{font-size:17px;font-weight:700;color:var(--navy);margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px}
.card h2::before{content:"";width:4px;height:18px;border-radius:4px;background:var(--gold)}
h1{font-size:22px;line-height:1.45;font-weight:800;color:var(--navy)}
.place{color:var(--grey);font-size:14.5px;margin-top:2px}
.pricerow{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px 12px;margin-top:10px}
.price{font-size:32px;font-weight:800;color:var(--gold);line-height:1.2;letter-spacing:-.5px}
.price small{font-size:15px;font-weight:600;color:var(--grey);letter-spacing:0}
.deal{font-size:15px;font-weight:700;color:var(--navy);background:var(--navy-w);padding:3px 12px;border-radius:4px}
.neg{font-size:13.5px;color:var(--grey)}
.pills{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.pill{display:inline-flex;align-items:center;font-size:13.5px;font-weight:600;padding:4px 12px;border-radius:4px;background:var(--navy-w);color:var(--navy);line-height:1.6}
.pill.ok{background:var(--ok-w);color:var(--ok)}.pill.grey{background:#F0F0F2;color:var(--grey)}.pill.gold{background:var(--gold-w);color:#8A6522}.pill.muted{background:transparent;color:var(--light);border:1px solid var(--line);font-weight:500}
.facts{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
.fact{background:var(--page);border:1px solid var(--line);border-radius:8px;padding:10px 12px;min-width:0}
.fact .fl{display:block;font-size:13px;color:var(--grey);line-height:1.5}
.fact .fv{display:block;font-size:16px;font-weight:700;color:var(--ink);line-height:1.5;overflow-wrap:anywhere}
.desc{font-size:15.5px;line-height:1.9;overflow-wrap:anywhere}.desc.ar{direction:rtl;text-align:right;font-family:'Noto Kufi Arabic',sans-serif}.descnote{font-size:12.5px;color:var(--light);margin-bottom:6px}
.amen{display:flex;flex-wrap:wrap;gap:8px}
.amen span{background:var(--navy-w);color:var(--navy);font-size:14px;font-weight:600;padding:5px 12px;border-radius:4px}
.loc p{margin-bottom:6px}.loc .lm{color:var(--grey);font-size:14.5px}
.maplink{display:inline-flex;align-items:center;gap:6px;margin-top:8px;font-size:14.5px;font-weight:700;color:var(--navy);background:var(--navy-w);padding:8px 14px;border-radius:8px}
.maplink:hover{background:#E2E7F1}
.contact .who{font-size:14.5px;color:var(--grey);margin-bottom:12px}.contact .who b{color:var(--ink);font-weight:700}
.btns{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;padding:13px 14px;border-radius:8px;font-weight:700;font-size:15.5px;color:#fff;background:var(--navy);text-align:center;line-height:1.4}
.btn.wa{background:var(--ok)}.btn:hover{filter:brightness(1.08)}.btns.one{grid-template-columns:1fr}
.open{display:block;text-align:center;margin-top:12px;font-size:14.5px;font-weight:600;color:var(--navy);text-decoration:underline;text-underline-offset:3px}
.open:hover{color:var(--gold)}
.crumb{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;font-size:13.5px;color:var(--grey);padding-top:14px}.crumb a{color:var(--navy);font-weight:600}.crumb a:hover{color:var(--gold)}.crumb i{font-style:normal;color:var(--light)}
.sum{margin-top:12px;font-size:15px;line-height:1.9;color:var(--ink)}
.mkt p{margin-bottom:8px;font-size:15px;line-height:1.9}.mkt .mnote{font-size:12.5px;color:var(--light)}.mlinks{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}.mlinks .maplink{margin-top:0}
.sims{list-style:none;display:grid;gap:8px}.sims a{display:grid;grid-template-columns:1fr auto;gap:2px 12px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--page)}.sims a:hover{border-color:var(--gold)}
.sims b{font-size:14.5px;color:var(--navy)}.sims span{grid-column:1;font-size:13px;color:var(--grey)}.sims em{grid-row:1/3;grid-column:2;align-self:center;font-style:normal;font-weight:800;color:var(--gold)}
footer{background:var(--navy-2);color:rgba(255,255,255,.8);margin-top:28px;padding:26px 0;font-size:14px}
footer .wrap{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;justify-content:space-between}
footer .brand{font-weight:700;color:var(--gold);font-size:16px}
footer nav{display:flex;gap:18px}footer nav a:hover{color:var(--gold)}
footer .note{width:100%;color:rgba(255,255,255,.5);font-size:13px}
@media(max-width:899px){
  .contact{position:fixed;bottom:0;left:0;right:0;z-index:10;border-radius:12px 12px 0 0;padding:12px 16px calc(12px + env(safe-area-inset-bottom));box-shadow:0 -4px 16px rgba(20,33,61,.12)}
  .contact h2,.contact .who{display:none}.btn{padding:12px 10px}.open{margin-top:8px;font-size:14px}.thumbs{grid-template-columns:repeat(3,1fr)}
}
@media(min-width:720px){.facts{grid-template-columns:repeat(4,1fr)}h1{font-size:26px}.price{font-size:36px}}
@media(min-width:900px){body{padding-bottom:0}.main{grid-template-columns:minmax(0,1fr) 340px;align-items:start;padding-top:22px;gap:22px}.side{position:sticky;top:22px}.thumbs{grid-template-columns:repeat(6,1fr)}}
</style></head><body>
<header class="top"><div class="wrap">
  <nav><a href="${lang === "ar" ? SITE + CUR_PRE + "/" : `${SITE}${CUR_PRE}/?lang=${lang}`}">${W.home}</a><a href="${appLink(lang, "search")}">${W.allListings}</a></nav>
  ${langBar}
  <a class="logo" href="${lang === "ar" ? SITE + CUR_PRE + "/" : `${SITE}${CUR_PRE}/?lang=${lang}`}" aria-label="Balkoun">${MARK}<span class="w"><b>بلكون</b><small>BALKOUN</small></span></a>
</div></header>

<div class="wrap">${cr.html}</div>
<main class="wrap main">
<div class="col">
  <section>${hero}${thumbStrip}${(l.videos || []).map((v) => `<video class="lvid" controls preload="none" playsinline${v.thumb_url ? ` poster="${esc(v.thumb_url)}"` : ""} src="${esc(v.url)}"></video>`).join("")}</section>
  <section class="card">
    <h1>${esc(typeLabel)} ${esc(dealLabel)}${sizeTxt ? ` — ${ltr(l.area_m2)} ${W.sqm}` : ""}${place ? ` ${esc(inPlaceTxt)}` : ""}</h1>
    ${place ? `<div class="place">${esc(place)}</div>` : ""}
    <div class="pricerow"><span class="price">${l.price_usd == null ? esc(POR[lang] || POR.en) : ltr(moneyL(l, lang))}${periodLabel ? `<small> / ${esc(periodLabel)}</small>` : ""}</span><span class="deal">${esc(dealLabel)}</span>${l.price_negotiable ? `<span class="neg">${W.negotiable}</span>` : ""}</div>
    <div class="pills">${pills}</div>
    ${summaryLine(l, lang, typeLabel, dealLabel, place, tabuLabel)}
  </section>
  ${facts ? `<section class="card"><h2>${W.details}</h2><div class="facts">${facts}</div></section>` : ""}
  ${l.description ? `<section class="card"><h2>${W.desc}</h2>${lang !== "ar" ? `<p class="descnote">${W.descNote}</p>` : ""}<div class="desc${lang !== "ar" ? " ar" : ""}" ${lang !== "ar" ? 'lang="ar"' : ""}>${nl2br(l.description)}</div></section>` : ""}
  ${amenities.length ? `<section class="card"><h2>${W.amen}</h2><div class="amen">${amenities.map((a) => `<span>${esc(a)}</span>`).join("")}</div></section>` : ""}
  <section class="card loc"><h2>${W.location}</h2><p><b>${esc(gov)}</b>${areaName ? ` — ${esc(areaName)}` : ""}</p>${l.landmark ? `<p class="lm">${esc(l.landmark)}</p>` : ""}${osm ? `<a class="maplink" href="${osm}" target="_blank" rel="noopener">📍 ${W.onMap}</a>` : ""}</section>
  ${areaSection(l, lang, typePlain, dealLabel, areaName, gov)}
  ${similarSection(l, lang)}
</div>
<aside class="col side">
  <section class="card contact"><h2>${W.contact}</h2>
    ${contactName ? `<p class="who">${W.from}${lang === "fr" ? " " : ""}: <b>${esc(contactName)}</b>${l.by_owner ? ` · ${W.byOwner}` : ""}</p>` : ""}
    <div class="btns${wa && tel ? "" : " one"}">${wa ? `<a class="btn wa" href="${esc(wa)}" target="_blank" rel="noopener">${W.wa}</a>` : ""}${tel ? `<a class="btn" href="${esc(tel)}">${W.call}</a>` : ""}</div>
    <a class="open" href="${appUrl}">${W.openApp}</a>
  </section>
</aside>
</main>
<footer><div class="wrap">
  <span class="brand">${lang === "fr" ? W.brandLine.replace("en Syrie", CUR_CN.frIn) : W.brandLine.replace(/سوريا|Syria|Syrien/, CUR_CN[lang] || CUR_CN.en)}</span>
  <nav><a href="${SITE}${CUR_PRE}${LANGS[lang].prefix}/about/">${W.about}</a><a href="${SITE}${CUR_PRE}${LANGS[lang].prefix}/contactus/">${W.contactUs}</a></nav>
  <span class="note">${W.note(ltr(refCode))}</span>
</div></footer>
</body></html>`;
}

async function main() {
  console.log("Fetching live listings from Supabase…");
  let listings, govs, areas;
  try {
    [listings, govs, areas] = await Promise.all([
      sbAll("v_listings?select=*&status=eq.live&order=created_at.desc,id.desc"),
      sb("governorates?select=*"),
      sbAll("areas?select=id,governorate_id,name_ar,name_en,slug,enabled&order=id.asc"),
    ]);
  } catch (e) { console.error("Fetch failed:", e.message); process.exit(1); }
  govById = new Map(govs.map((g) => [g.id, g])); areaById = new Map(areas.map((a) => [a.id, a]));
  console.log(`Found ${listings.length} live listing(s).`);
  indexListings(listings);
  // the admin's live property-type list (renames + types added from the admin) on top of the page's built-in table
  try { const ex = (await sb("site_content?select=extras,syp_rate&id=eq.1&limit=1"))[0]; curInit(ex); mergePropertyTypes((ex && ex.extras && ex.extras.property_types) || null); }
  catch (e) { console.warn("property types unreadable, built-ins only:", e.message); }
  let countries = [];
  try { countries = await sb("countries?select=code,name_ar,name_en,name_de,name_fr,enabled,is_default,languages&order=sort_order.asc"); if (!Array.isArray(countries) || !countries.length) throw new Error("empty list"); }
  catch (e) { console.warn("countries unreadable, Syria only:", e.message); countries = [{ code: "SY", name_ar: "سوريا", name_en: "Syria", name_de: "Syrien", name_fr: "Syrie", enabled: true, is_default: true, languages: ["ar", "en", "de"] }]; }
  if (!countries.some((c) => c.is_default)) countries.forEach((c) => { if (c.code === "SY") c.is_default = true; });
  forceEnable(countries);
  const CTRY = new Map(countries.filter((c) => c.enabled).map((c) => [c.code, { prefix: c.is_default ? "" : "/" + c.code.toLowerCase(), langs: countryLangs(c),
    cn: { code: c.code, ar: c.name_ar, en: c.name_en, de: c.name_de || c.name_en, fr: c.name_fr || c.name_en, frIn: frIn(c.code, c.name_fr || c.name_en) } }]));

  // one tree for all countries; the old per-country trees (/lb/listing/…) are cleared too
  // every language's tree is cleared and rebuilt (the French one only exists while an enabled country lists French)
  for (const lang of ["ar", "en", "de", "fr"]) { const dir = path.join(ROOT, LANGS[lang].prefix.replace(/^\//, ""), "listing"); fs.rmSync(dir, { recursive: true, force: true }); if (lang !== "fr" || [...CTRY.values()].some((c) => c.langs.includes("fr"))) fs.mkdirSync(dir, { recursive: true }); }
  for (const c of countries.filter((c) => !c.is_default)) for (const lang of ["ar", "en", "de", "fr"]) fs.rmSync(path.join(ROOT, c.code.toLowerCase(), LANGS[lang].prefix.replace(/^\//, ""), "listing"), { recursive: true, force: true });

  let n = 0;
  for (const l of listings) {
    const ctx = CTRY.get(l.country_code || "SY"); if (!ctx) continue;   // a listing in a country that is switched off gets no page
    CUR_PRE = ctx.prefix; CUR_CN = ctx.cn; CUR_LANGS = ctx.langs;
    let photoRows = [];
    try { photoRows = await sb(`listing_photos?select=url,thumb_url,kind&listing_id=eq.${l.id}&order=sort_order`); } catch (e) { console.warn(`Photos fetch failed for listing ${l.id}:`, e.message); }
    const photos = photoRows.filter((p) => p.kind !== "video").map((p) => p.url);
    l.videos = photoRows.filter((p) => p.kind === "video");
    const ogPath = await ogImageFor(l, photos);
    for (const lang of CUR_LANGS) {
      const dir = path.join(ROOT, LANGS[lang].prefix.replace(/^\//, ""), "listing", slugFor(l, lang));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "index.html"), renderPage(l, photos, lang, ogPath)); n++;
    }
    const sdir = path.join(ROOT, "listing", String(l.id)); fs.mkdirSync(sdir, { recursive: true }); fs.writeFileSync(path.join(sdir, "index.html"), stubPage(l, photos, ogPath));
  }
  console.log(`Wrote ${n} listing page(s), each in its country's languages. (sitemap.xml is written by generate-pages.mjs)`);
}
main();
