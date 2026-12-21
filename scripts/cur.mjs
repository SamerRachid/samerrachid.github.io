// The currency display model for the static pages: the same rules as the app (app.html: curPanel, curConv, curFmt).
// classic (the default): nothing changes here. panel (Syria only): one main currency for every price on the page.
// site_content.syp_rate = OLD lira for 1 USD; SYN = new lira = old / 100.
const CODES = ["SYN", "SYP", "USD"];
let C = { on: false, main: "SYN", rate: 0 };
export function curInit(row) {
  let ex = (row && row.extras) || {};
  if (process.env.BK_CUR_TEST) { try { ex = Object.assign({}, ex, JSON.parse(process.env.BK_CUR_TEST)); } catch (e) {} }   // local dry runs only: try a model without saving it
  const rate = +((row && row.syp_rate) || 0) || 0, m = String(ex.cur_main || "").toUpperCase();
  C = { on: ex.cur_model === "panel" && rate > 0, main: CODES.includes(m) ? m : "SYN", rate };
  return C;
}
// l: a listing (or anything with country_code); without one, the page's own country code
export const curOn = (l) => C.on && (((l && typeof l === "object" ? l.country_code : l) || "SY") === "SY");
const rateOf = (c) => (c === "USD" ? 1 : c === "SYN" ? C.rate / 100 : C.rate);
export function curConv(v, from, to) {
  v = +v || 0; if (from === to) return v;
  if (from === "SYN" && to === "SYP") return v * 100;
  if (from === "SYP" && to === "SYN") return v / 100;
  const usd = from === "USD" ? v : v / rateOf(from);
  return to === "USD" ? usd : usd * rateOf(to);
}
export function curLabel(c, lang) {
  const ar = lang === "ar"; if (c === "USD") return "$";
  if (c === "SYN") return C.main === "SYP" ? (ar ? "ل.س جديدة" : "new SYP") : (ar ? "ل.س" : "SYP");
  return ar ? "ليرة قديمة" : "old SYP";
}
export function curFmt(v, c, lang) { const n = Math.round(+v || 0).toLocaleString("en"); return c === "USD" ? "$" + n : n + " " + curLabel(c, lang); }
// a dollar figure that belongs to no listing (an average, a median)
export const curUsd = (v, lang) => curFmt(curConv(v, "USD", C.main), C.main, lang);
const own = (l) => ((l.price_local > 0 && l.price_cur) ? l.price_cur : "USD");
// a listing's price, or (v given) a dollar figure that belongs to it, by the figure its seller typed
export function curListing(l, lang, v) {
  const from = own(l), base = from === "USD" ? +l.price_usd : +l.price_local, tot = curConv(base, from, C.main);
  return curFmt(v == null ? tot : (+l.price_usd > 0 ? v / +l.price_usd * tot : curConv(v, "USD", C.main)), C.main, lang);
}
export const curUnit = (l, lang) => curFmt(curConv(+l.price_unit_value, own(l), C.main), C.main, lang);
// schema.org: dollars when the dollar is the main currency, else the new lira (ISO code SYP)
export function curSchema(l) {
  if (C.main === "USD") return { price: Math.round(curConv(own(l) === "USD" ? +l.price_usd : +l.price_local, own(l), "USD")), priceCurrency: "USD" };
  return { price: Math.round(curConv(own(l) === "USD" ? +l.price_usd : +l.price_local, own(l), "SYN")), priceCurrency: "SYP" };
}
