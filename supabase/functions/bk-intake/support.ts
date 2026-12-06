// ── «الدعم عبر واتساب» (owner's spec, 2026-12-04) ──────────────────────────────────────────────────────────────────
// Non-members who write to Balkoun's WhatsApp are handed to an employee. She works from her own WhatsApp: for each client
// she makes a group by hand (herself + «بلكون») and writes «#K1234» in it. From then on:
//   client → Balkoun number → the group      (text, photos, video, voice notes, files, locations)
//   employee writes in the group → Balkoun number → client   (the client only ever sees «بلكون»)
// Anyone else in the group is never relayed; their messages are logged as incidents for the owner.
// Members (their phone matches a member or an approved office) and admins keep the listing bot exactly as before.
// A stopped employee gets nothing more at once; her clients wait («held») until the owner moves them.
// The owner's own number can be an «employee» outside the rotation and takes any client from the panel.

type Deps = {
  sb: any;
  rpc: <T = any>(fn: string, args: Record<string, unknown>) => Promise<T>;
  log: (draft: number | null, chat: string | null, level: string, event: string, detail?: unknown) => Promise<void>;
  wahaUrl: string; wahaKey: string;
  errStr: (e: unknown) => string;
};

export const PROVINCES = ["دمشق", "ريف دمشق", "حلب", "حمص", "حماة", "اللاذقية", "طرطوس", "إدلب", "درعا", "السويداء", "القنيطرة", "دير الزور", "الرقة", "الحسكة", "خارج سوريا"];
const MAX_RELAY_BYTES = 45 * 1024 * 1024;   // a bigger file is announced in the group, not copied (Edge Function memory)
// the client's code: 3 digits (owner 2026-12-05: «#482», no letter; Arabic digits too). Old «K12345» codes still work.
const CODE_RE = /^#\s*(K\d{4,6}|[0-9٠-٩۰-۹]{3,4})\s*$/i;
const CLOSE_RE = /^#\s*(انهاء|إنهاء|انتهى|close|end)\s*$/i;
const PAIR_RE = /^(?:\/start|ربط|link|pair)\s+([A-Za-z0-9-]{4,40})$/i;   // the bot's own pairing words: never support

export const DEFAULT_TEXTS = {
  hello: "أهلاً وسهلاً بك في بلكون 🌿",
  back: "أهلاً بك من جديد في بلكون 🌿",
  ask: "أهلاً وسهلاً بك في بلكون 🌿\nلنوصلك بالموظف المسؤول عن منطقتك، من أي محافظة أنت؟ أرسل الرقم فقط:",
  thanks: "شكراً لك 👍",
  soon: "معك {name} من فريق بلكون، و{سيرد} عليك بعد قليل.",
  moved: "معك الآن {name} من فريق بلكون، و{سيرد} عليك بعد قليل.",
  queue: "أهلاً وسهلاً بك في بلكون 🌿\nوصلتنا رسالتك، وسيردّ عليك أحد أعضاء فريقنا بعد قليل.",
  wait: "وصلتنا رسالتك 🌿 وسيردّ عليك أحد أعضاء فريقنا بعد قليل.",
  bye: "انتهت المحادثة مع {name} 🌿\nيمكنك الآن نشر إعلاناتك من هنا مباشرة: أرسل تفاصيل عقارك وصوره.",
};
// the employee's own words: «اكتبي» to a woman, «اكتب» to a man (owner 2026-12-05: both, chosen per employee)
const fm = (ag: any, f: string, m: string) => (ag?.gender === "m" ? m : f);
// words that make the owner hear about it at once (owner 2026-12-05), matched on the normalised text (ة→ه, أ→ا)
// whole words only (so «منصب», «المديرية», «شكراً» never count); a leading و/ف/ب and ال/لل are allowed: «بالمدير», «للإدارة», «والنصب»
const COMPLAINT_RE = /(?:^| )[وفب]?(?:(?:ال|لل)?(?:شكوي|شكوه|شكواي|شكاوي|نصب|نصاب|نصابين|احتيال|محتال|محتالين)|اشتكي|اشتكيت|بشتكي|(?:ال|لل)(?:مدير|اداره)|ما ?حدا (?:عم )?(?:رد|يرد|برد|ردلي|رد علي))(?= |$)/;
const isComplaint = (t: string) => COMPLAINT_RE.test(" " + norm(t).replace(/[^ء-ي ]+/g, " ").replace(/ +/g, " ").trim() + " ");

// «true_123@lid_3EB0AB…» / «false_120…@g.us_A5AF…_236…@lid» / a bare «3EB0AB…» → «3EB0AB…»
const stanzaOf = (id: string) => { const x = String(id || "").split("_"); return (x.length >= 3 ? x[2] : x[x.length - 1]) || ""; };
const quotedOf = (p: any) => stanzaOf(String(p?.replyTo?.id || p?._data?.quotedStanzaID || p?._data?.quotedMsg?.id?.id
  || p?._data?.message?.extendedTextMessage?.contextInfo?.stanzaId || p?._data?.contextInfo?.stanzaId || ""));

export function makeSupport(d: Deps) {
  const base = () => d.wahaUrl.replace(/\/$/, "");
  async function waha(path: string, init: RequestInit = {}, ms = 25_000): Promise<any> {
    const r = await fetch(base() + path, { ...init, headers: { "X-Api-Key": d.wahaKey, "Content-Type": "application/json" }, signal: AbortSignal.timeout(ms) });
    if (!r.ok) throw new Error("waha " + r.status + " " + (await r.text().catch(() => "")).slice(0, 200));
    return r.json().catch(() => ({}));
  }
  const cid = (digits: string) => digits.replace(/\D/g, "") + "@c.us";
  async function sendText(chatId: string, text: string) {
    const j = await waha("/api/sendText", { method: "POST", body: JSON.stringify({ session: "default", chatId, text: text.slice(0, 4000) }) });
    return String(j?.id?._serialized || j?.id || "");
  }
  // media: fetched from the gateway with the key (its own links point at localhost), sent back as base64
  async function sendMedia(chatId: string, media: { url: string; mimetype?: string; filename?: string }, caption: string | null, voice: boolean) {
    let url = media.url; try { const u = new URL(url); url = base() + u.pathname + u.search; } catch { /* keep */ }
    const r = await fetch(url, { headers: { "X-Api-Key": d.wahaKey }, signal: AbortSignal.timeout(60_000) });
    if (!r.ok) throw new Error("media " + r.status);
    const len = +(r.headers.get("content-length") || 0); if (len > MAX_RELAY_BYTES) throw new Error("too_big");
    const bytes = new Uint8Array(await r.arrayBuffer()); if (bytes.length > MAX_RELAY_BYTES) throw new Error("too_big");
    const mime = String(media.mimetype || r.headers.get("content-type") || "application/octet-stream").split(";")[0].trim();
    const file = { mimetype: voice ? "audio/ogg; codecs=opus" : mime, filename: media.filename || "file", data: b64(bytes) };
    const path = voice ? "/api/sendVoice" : /^image\/(jpeg|png|webp)/.test(mime) ? "/api/sendImage" : /^video\//.test(mime) ? "/api/sendVideo" : "/api/sendFile";
    const body: any = { session: "default", chatId, file }; if (caption && !voice) body.caption = caption.slice(0, 1000);
    if (voice) body.convert = false;
    let j: any;
    try { j = await waha(path, { method: "POST", body: JSON.stringify(body) }, 90_000); }
    catch (e) {
      // the plain WEBJS image cannot send a video («use devlikeapro/waha:chrome»): it still arrives, as a file to tap
      if (path !== "/api/sendVideo" || !/chrome|422/i.test(d.errStr(e))) throw e;
      if (!/\.\w{2,4}$/.test(file.filename)) file.filename = "video." + (mime.split("/")[1] || "mp4").replace(/[^a-z0-9]/gi, "").slice(0, 4);
      j = await waha("/api/sendFile", { method: "POST", body: JSON.stringify(body) }, 90_000);
    }
    return String(j?.id?._serialized || j?.id || "");
  }
  // failed = the settings could not be read: support stays out of the way and phones are never shown (hide_phones unknown)
  async function cfg(): Promise<any> {
    let failed = false;
    const c = (await d.rpc<any>("bk_support_cfg", {}).catch(() => { failed = true; return null; })) || {};
    return { ...c, failed, texts: { ...DEFAULT_TEXTS, ...(c.texts || {}) }, provinces: Array.isArray(c.provinces) && c.provinces.length ? c.provinces : PROVINCES, mode: c.mode || "rr" };
  }
  async function phoneOf(jid: string, alt?: string): Promise<string | null> {
    if (/@c\.us$/.test(jid)) return jid.replace(/@c\.us$/, "");
    if (alt && /@(c\.us|s\.whatsapp\.net)$/.test(alt)) return alt.replace(/@.*$/, "");
    if (/@lid$/.test(jid)) { try { const j = await waha("/api/default/lids/" + encodeURIComponent(jid.replace(/@lid$/, ""))); if (j?.pn) return String(j.pn).replace(/@.*$/, ""); } catch { /* unknown */ } }
    return null;
  }
  function kindOf(p: any): { kind: string; voice: boolean } {
    const mime = String(p.media?.mimetype || "");
    if (p._data?.type === "location" || p.location) return { kind: "location", voice: false };
    if (!p.hasMedia) return { kind: "text", voice: false };
    if (/^image\//.test(mime)) return { kind: "image", voice: false };
    if (/^video\//.test(mime)) return { kind: "video", voice: false };
    if (/^audio\//.test(mime)) return { kind: "audio", voice: p._data?.type === "ptt" || /ogg/.test(mime) };
    return { kind: "file", voice: false };
  }
  const bodyOf = (p: any) => { const s = String(p.body ?? ""); return s.length > 200 && /^[A-Za-z0-9+/=\s]+$/.test(s.slice(0, 400)) ? "" : s; };
  const locText = (p: any) => { const la = Number(p.location?.latitude ?? p._data?.lat), ln = Number(p.location?.longitude ?? p._data?.lng);
    return isFinite(la) && isFinite(ln) ? `📍 https://maps.google.com/?q=${la},${ln}` : "📍"; };
  const icon: Record<string, string> = { image: "📷 صورة", video: "🎬 فيديو", audio: "🎤 رسالة صوتية", file: "📎 ملف", location: "📍 موقع" };
  const fmtPhone = (digits: string) => "‎+" + digits + "‎";

  // the new row's id; null when this WAHA event is already stored (a retried webhook). Only a src_id insert may throw.
  async function store(clientId: number, dir: string, kind: string, body: string | null, extra: Record<string, unknown> = {}): Promise<number | null> {
    const { data, error } = await d.sb.from("support_messages").insert({ client_id: clientId, dir, kind, body: body ? body.slice(0, 4000) : null, ...extra }).select("id").maybeSingle();
    if (error) { if (error.code === "23505") return null; if (extra.src_id) throw new Error("store " + error.message); return null; }
    return data?.id ?? null;
  }
  async function mapDm(mid: string, clientId: number, agentId: number | null) {
    const st = stanzaOf(mid); if (!st) return;
    try { await d.sb.from("support_dm").upsert({ stanza: st, client_id: clientId, agent_id: agentId }, { onConflict: "stanza", ignoreDuplicates: true }); } catch { /* a nicety */ }
  }
  async function event(kind: string, clientId: number | null, agentId: number | null, detail: Record<string, unknown> = {}) {
    await d.sb.from("support_events").insert({ client_id: clientId, agent_id: agentId, kind, detail });
  }
  async function agentById(id: number | null) { if (!id) return null; const { data } = await d.sb.from("support_agents").select("*").eq("id", id).maybeSingle(); return data; }
  async function clientBy(col: string, v: unknown) { const { data } = await d.sb.from("support_clients").select("*").eq(col, v).maybeSingle(); return data; }
  // at most once a day per client: the same incident (and its warning) is not repeated for every message
  async function seenToday(clientId: number, kind: string, match: Record<string, unknown> | null) {
    let q = d.sb.from("support_events").select("id").eq("client_id", clientId).eq("kind", kind).gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString());
    if (match) q = q.contains("detail", match);
    const { data } = await q.limit(1); return !!data?.length;
  }

  // the note the employee gets when a client becomes hers (from Balkoun's number, in her own chat with «بلكون»)
  function agentNotice(c: any, ag: any, cl: any, why: "new" | "transfer" | "take" | "reopen", history: boolean, oldCode: string | null = null) {
    const head = why === "new" ? "🆕 عميل جديد" : why === "take" ? "📥 استلمت هذا العميل" : why === "reopen" ? "🔄 عاد العميل وكتب من جديد"
      : "🔁 تم تحويل عميل إليك" + (history ? " (مع المحادثة السابقة)" : " (بدون المحادثة السابقة)");
    const who = (cl.name ? cl.name + " · " : "") + (c.hide_phones ? "" : fmtPhone(cl.phone));
    return `${head}\n#${cl.code} · ${who}${cl.province ? "\n📍 " + cl.province : ""}${oldCode ? "\n↩️ زبون سابق (رمزه القديم #" + oldCode + ")" : ""}\n\nللرد ${fm(ag, "اسحبي", "اسحب")} هذه الرسالة (أو أي رسالة منه) ${fm(ag, "وردّي", "وردّ")} عليها هنا،\nأو ${fm(ag, "أنشئي", "أنشئ")} مجموعة واتساب فيها رقم «بلكون» فقط ${fm(ag, "واكتبي", "واكتب")} فيها: #${cl.code}`;
  }
  async function noticeAgent(c: any, ag: any, cl: any, why: "new" | "transfer" | "take" | "reopen", history: boolean) {
    let oldCode: string | null = null;
    if (why === "new") { const { data } = await d.sb.from("support_events").select("detail").eq("client_id", cl.id).eq("kind", "new_conversation").order("created_at", { ascending: false }).limit(1); oldCode = data?.[0]?.detail?.old_code || null; }
    try { const mid = await sendText(cid(ag.phone), agentNotice(c, ag, cl, why, history, oldCode)); await mapDm(mid, cl.id, ag.id); } catch (e) { await event("relay_failed", cl.id, ag.id, { to: "agent", error: d.errStr(e) }); }
  }
  // the client reads who is with them: a first message gets the welcome, a returning client «من جديد», after the province
  // question «شكراً لك», after a transfer «معك الآن …». The verb follows the employee: «سيردّ» / «ستردّ».
  async function saySoon(c: any, cl: any, ag: any, why: "new" | "back" | "province" | "moved" = "new") {
    const T = c.texts, body = String(why === "moved" ? T.moved || DEFAULT_TEXTS.moved : T.soon).replace(/\{name\}/g, ag.shown_name || ag.name).replace(/\{سيرد\}/g, ag.gender === "m" ? "سيردّ" : "ستردّ");
    const t = why === "new" ? (T.hello || DEFAULT_TEXTS.hello) + "\n" + body : why === "back" ? (T.back || DEFAULT_TEXTS.back) + "\n" + body : why === "province" ? (T.thanks || DEFAULT_TEXTS.thanks) + " " + body : body;
    try { const mid = await sendText(cid(cl.phone), t); await store(cl.id, "sys", "text", t, { wa_id: mid, relayed: true, agent_id: ag.id }); }
    catch (e) { await event("relay_failed", cl.id, ag.id, { to: "client", error: d.errStr(e) }); }
  }

  // the old group (another employee's) is told once that nothing reaches the client from it any more — never a stopped
  // employee's: she receives nothing at all once stopped (owner's rule)
  async function tellOldGroup(r: any) {
    if (!r.old_group) return; const old = await agentById(r.old_agent); if (!old?.active) return;
    try { await sendText(r.old_group, `🔁 تم تحويل هذا العميل إلى موظف آخر. ما ${fm(old, "تكتبينه", "تكتبه")} هنا لم يعد يصل إليه.`); } catch { /* the old group may be gone */ }
  }
  // the owner's number takes a client (from a group «#code»)
  async function giveTo(c: any, cl: any, agentId: number, why: "transfer" | "take", history: boolean, byAdmin: string | null = null) {
    const r = await d.rpc<any>("bk_support_assign", { p_client: cl.id, p_agent: agentId, p_history: history, p_by: byAdmin, p_kind: why });
    await noticeAgent(c, r.agent, r.client, why, history);
    await tellOldGroup(r);
    return r.client;
  }
  // a waiting or returning client → an employee, exactly once even when two messages arrive together (locked in SQL).
  // null = nobody can take it now; fresh false = another message already did it.
  async function autoGive(c: any, cl: any, province: string | null, prefer: number | null, why: "new" | "back" | "province" = "new"): Promise<{ cl: any; fresh: boolean } | null> {
    const r = await d.rpc<any>("bk_support_autoassign", { p_client: cl.id, p_province: province, p_prefer: prefer });
    if (!r || r.none) return null;
    if (r.already) return { cl: r.client, fresh: false };
    const ag = r.agent, nc = r.client, reopen = prefer != null && ag.id === prefer;
    if (!(reopen && nc.group_id)) await noticeAgent(c, ag, nc, reopen ? "reopen" : "new", true);   // a linked group just gets the message itself
    if (!reopen) await saySoon(c, nc, ag, why);
    return { cl: nc, fresh: true };
  }

  // ── a client (not a member, not an admin, not an employee) wrote to Balkoun directly. true = handled here ──
  async function direct(p: any, chatPlus: string): Promise<boolean> {
    if (!d.wahaUrl || !d.wahaKey) return false;
    if (PAIR_RE.test(bodyOf(p).trim())) return false;                        // «ربط CODE» pairs an office with the bot
    const c = await cfg(); if (c.on !== true || c.failed) return false;
    const digits = chatPlus.replace(/\D/g, "");
    const who = await d.rpc<any>("bk_support_who", { p_phone: digits }).catch(() => null);
    if (!who) return false;
    if (who.agent && quotedOf(p) && await agentReply(c, who.agent, p, quotedOf(p))) return true;   // swiped a client's message
    if (who.admin) return false;                                             // the bot, exactly as today
    if (who.member) {
      // signed up while an employee was helping: the conversation stays with her until it is closed (owner 2026-12-05);
      // waiting with nobody yet: the bot takes them now (they can post themselves)
      const st = who.client?.status;
      if (st !== "open" && st !== "held") {
        if (st === "queue" || st === "province") { await d.sb.from("support_clients").update({ status: "closed", closed_at: new Date().toISOString() }).eq("id", who.client.id).in("status", ["queue", "province"]); await event("became_member", who.client.id, null, { was: st }); }
        return false;
      }
    }
    if (who.agent) {
      // a trace for the first live swipe tests: where WAHA put the quoted id (if anywhere)
      await event("agent_dm", null, who.agent.id, { q: quotedOf(p) || null, keys: Object.keys(p || {}).slice(0, 30), dkeys: Object.keys(p?._data || {}).slice(0, 30) });
      await agentDirect(c, who.agent, p); return true;
    }
    const { kind, voice } = kindOf(p); const text = kind === "location" ? locText(p) : bodyOf(p);
    if (kind === "text" && !text.trim()) return true;                       // an empty event: nothing to pass on, no client made
    const name = String(p.notifyName || p._data?.notifyName || "").slice(0, 60) || null;
    let cl = who.client;
    if (!cl) {
      const code = await d.rpc<string>("bk_support_new_code", {});
      const { data: made } = await d.sb.from("support_clients").upsert({ phone: digits, name, code, status: c.mode === "province" ? "province" : "queue" }, { onConflict: "phone", ignoreDuplicates: true }).select("id");
      cl = await clientBy("phone", digits); if (!cl) return false;
      if (made?.length) await event("new_client", cl.id, null, { mode: c.mode });
    } else if (name && !cl.name) { await d.sb.from("support_clients").update({ name }).eq("id", cl.id); cl.name = name; }
    const before = { ...cl };                                                // what the employee has already seen ends here
    const msgId = await store(cl.id, "in", kind, text || null, { src_id: p.id ? String(p.id) : null, wa_id: String(p.id || ""), media_mime: p.media?.mimetype || null });
    if (msgId === null && p.id) return true;                                // the same message again (a webhook retry): done already
    // from here the message is ours: an error is logged, never handed to the bot
    try { await route(c, cl, before, p, kind, voice, text, msgId); }
    catch (e) { await d.log(null, chatPlus, "error", "support_route_failed", { error: d.errStr(e) }).catch(() => {}); }
    return true;
  }

  async function route(c: any, cl: any, before: any, p: any, kind: string, voice: boolean, text: string, msgId: number | null) {
    await d.sb.from("support_clients").update({ last_in_at: new Date().toISOString() }).eq("id", cl.id);
    if (text && isComplaint(text)) { try { await complaintAlert(c, cl, text); } catch (e) { await d.log(null, null, "error", "support_alert_failed", { error: d.errStr(e) }).catch(() => {}); } }
    // writes again after the chat was closed: a NEW conversation (owner 2026-12-05) — new code, no group, routed like a new
    // client (may land on another employee), who sees only what came after the closing. A known province is not asked again.
    let returning = false;
    if (cl.status === "closed") {
      returning = true;
      const oldCode = cl.code, oldAgent = cl.agent_id;
      const code = await d.rpc<string>("bk_support_new_code", {});
      const { data: upd } = await d.sb.from("support_clients").update({ code, status: c.mode === "province" && !cl.province ? "province" : "queue", agent_id: null, group_id: null, asks: 0, history_from: cl.closed_at || new Date().toISOString() })
        .eq("id", cl.id).eq("status", "closed").select("id");
      if (upd?.length) await event("new_conversation", cl.id, null, { old_code: oldCode, old_agent: oldAgent });
      cl = await clientBy("id", cl.id);
    }
    if (cl.status === "province") {
      const n = parseInt(latin(text).trim(), 10), list: string[] = c.provinces;
      let byName = -1; list.forEach((x, i) => { if (norm(text).includes(norm(x)) && (byName < 0 || norm(x).length > norm(list[byName]).length)) byName = i; });   // «ريف دمشق» before «دمشق»
      const pick = n >= 1 && n <= list.length ? list[n - 1] : byName >= 0 ? list[byName] : null;
      if (!pick && cl.asks < 2) {
        const q = c.texts.ask + "\n" + list.map((x, i) => `${i + 1}. ${x}`).join("\n");
        try { await sendText(cid(cl.phone), q); } catch (e) { await event("relay_failed", cl.id, null, { to: "client", error: d.errStr(e) }); }
        await d.sb.from("support_clients").update({ asks: cl.asks + 1 }).eq("id", cl.id); await store(cl.id, "sys", "text", q, { relayed: true });
        return;
      }
      await d.sb.from("support_clients").update({ province: pick, status: "queue" }).eq("id", cl.id).eq("status", "province"); cl.province = pick; cl.status = "queue";
      const r = await autoGive(c, cl, pick, null, "province");
      if (r?.fresh) { await forwardBacklog(r.cl, before, msgId); return; }   // the province answer itself is not passed on
      if (r) return;
      await onceNote(c, cl, c.texts.queue);
      return;
    }
    if (cl.status === "queue") {
      if (c.mode === "rr" || (c.mode === "province" && cl.province)) {
        const back = returning || !!cl.history_from && new Date(cl.history_from).getTime() > new Date(cl.created_at).getTime() + 1000;   // a new conversation after a closed one
        const r = await autoGive(c, cl, cl.province || null, null, back ? "back" : "new");
        if (r?.fresh) await forwardBacklog(r.cl, before, msgId);           // earlier messages as a list, then this one as it is (photo stays a photo)
        if (r) cl = r.cl;
      }
      if (cl.status === "queue") { await onceNote(c, cl, c.texts.queue); return; }   // manual mode, or nobody works: waits for the owner
    }
    if (cl.status === "held") { await onceNote(c, cl, c.texts.wait); return; }
    if (cl.status !== "open") return;
    const ag = await agentById(cl.agent_id);
    if (!ag?.active) { await d.sb.from("support_clients").update({ status: "held" }).eq("id", cl.id); await onceNote(c, cl, c.texts.wait); return; }
    await relayIn(c, cl, ag, p, kind, voice, text);
  }

  // client → employee: into the linked group, or (before she made it) into her own chat with a header
  async function relayIn(c: any, cl: any, ag: any, p: any, kind: string, voice: boolean, text: string) {
    const to = cl.group_id || cid(ag.phone);
    const head = cl.group_id ? "" : `#${cl.code} · ${cl.name || ""}${c.hide_phones ? "" : " " + fmtPhone(cl.phone)}\n`;
    try {
      let mid = "";
      if (kind === "text" || kind === "location") mid = await sendText(to, head + text);
      else if (p.media?.url) mid = await sendMedia(to, p.media, (head + (text || "")).trim() || null, voice && !head);
      else mid = await sendText(to, head + icon[kind] + " (لم يصل الملف)");
      if (!cl.group_id) await mapDm(mid, cl.id, ag.id);
    } catch (e) {
      const big = d.errStr(e).includes("too_big");
      try { await sendText(to, head + icon[kind] + (big ? ` — الملف كبير جداً، ${fm(ag, "افتحيه", "افتحه")} من لوحة بلكون` : " — تعذّر نقله")); } catch { /* */ }
      await event("relay_failed", cl.id, ag.id, { dir: "in", kind, error: d.errStr(e) });
    }
  }

  // what the client wrote while waiting (province question, queue) — only what this employee has not seen: after the last
  // reply / closing / transfer-without-history. The message that triggered the assignment is left out (sent on its own).
  async function forwardBacklog(cl: any, before: any, exclude: number | null) {
    const ag = await agentById(cl.agent_id); if (!ag) return;
    const since = Math.max(...[before.history_from || before.created_at, before.closed_at, before.last_out_at].filter(Boolean).map((x: string) => new Date(x).getTime()));
    let q = d.sb.from("support_messages").select("*").eq("client_id", cl.id).eq("dir", "in").gt("created_at", new Date(since - 1).toISOString());
    if (exclude) q = q.neq("id", exclude);
    const { data } = await q.order("created_at", { ascending: false }).limit(20);
    const lines = (data || []).reverse().filter((m: any) => !(m.kind === "text" && /^\s*[\d٠-٩]{1,2}\s*$/.test(m.body || ""))).map((m: any) => m.kind === "text" ? m.body : icon[m.kind] || "•").filter(Boolean);   // not the province answer «3»
    if (lines.length) { try { const mid = await sendText(cl.group_id || cid(ag.phone), `#${cl.code} — رسائل العميل حتى الآن:\n` + lines.map((x: string) => "• " + x).join("\n")); if (!cl.group_id) await mapDm(mid, cl.id, ag.id); } catch { /* */ } }
  }

  // queue / held: the client hears «received» at most once every 12 hours
  async function onceNote(c: any, cl: any, t: string) {
    const { data } = await d.sb.from("support_messages").select("created_at").eq("client_id", cl.id).eq("dir", "sys").eq("body", t).order("created_at", { ascending: false }).limit(1);   // the same note, not «… سيكون معك»
    const last = data?.[0]?.created_at ? new Date(data[0].created_at).getTime() : 0;
    if (Date.now() - last < 12 * 3600_000) return;
    try { const mid = await sendText(cid(cl.phone), t); await store(cl.id, "sys", "text", t, { wa_id: mid, relayed: true }); } catch { /* */ }
  }

  // an employee swiped (replied to) a message Balkoun sent her about a client: that client gets the answer.
  // false = the quoted message is not about a client (then it is handled as before)
  async function agentReply(c: any, ag: any, p: any, stanza: string): Promise<boolean> {
    const { data: mp } = await d.sb.from("support_dm").select("client_id").eq("stanza", stanza).maybeSingle();
    if (!mp) return false;
    const dm = cid(ag.phone), cl = await clientBy("id", mp.client_id), text = bodyOf(p).trim();
    if (!ag.active) { await event("stopped_writes", cl?.id || null, ag.id, { via: "swipe" }); return true; }   // a stopped employee reaches nobody
    if (!cl || cl.agent_id !== ag.id) { try { await sendText(dm, "⚠️ هذا العميل لم يعد معك، فلم تصل رسالتك."); } catch { /* */ } return true; }
    if (cl.status === "closed") { try { await sendText(dm, `☑️ محادثة #${cl.code} منتهية، ورسالتك لم تصل للعميل. إن كتب من جديد تصلك كمحادثة جديدة برمز جديد.`); } catch { /* */ } return true; }
    if (cl.status === "held") { await event("stopped_writes", cl.id, ag.id, { via: "swipe" }); return true; }
    if (CODE_RE.test(text)) return true;                                    // a code is never sent to the client
    if (CLOSE_RE.test(text)) {
      await d.sb.from("support_clients").update({ status: "closed", closed_at: new Date().toISOString() }).eq("id", cl.id);
      await event("closed", cl.id, ag.id, { by: "agent", via: "swipe" });
      try { await sendText(dm, `☑️ أُنهيت المحادثة مع #${cl.code}. إن كتب العميل من جديد تصلك كمحادثة جديدة برمز جديد.`); } catch { /* */ }
      await byeIfMember(c, cl, ag);
      return true;
    }
    await relayOut(c, cl, ag, p, text, dm);
    return true;
  }

  // an employee wrote to Balkoun outside any group: a short reminder of how it works and her open clients
  async function agentDirect(c: any, ag: any, _p: any) {
    if (!ag.active) return;   // a stopped employee hears nothing
    const { data } = await d.sb.from("support_clients").select("code,name,group_id").eq("agent_id", ag.id).eq("status", "open").order("last_in_at", { ascending: false }).limit(15);
    const list = (data || []).map((x: any) => `#${x.code} ${x.name || ""}${x.group_id ? " ✅" : " ⏳ بلا مجموعة"}`).join("\n");
    try { await sendText(cid(ag.phone), `أهلاً ${ag.name} 🌿\nللرد على عميل ${fm(ag, "اسحبي", "اسحب")} رسالته هنا ${fm(ag, "وردّي", "وردّ")} عليها، أو ${fm(ag, "اكتبي", "اكتب")} في مجموعته (لربط مجموعة ${fm(ag, "اكتبي", "اكتب")} فيها رمزه مثل #482).\nلإنهاء محادثة ${fm(ag, "اسحبي", "اسحب")} رسالته ${fm(ag, "واكتبي", "واكتب")} #انهاء، أو ${fm(ag, "اكتبيها", "اكتبها")} في مجموعته.` + (list ? "\n\nعملاؤك المفتوحون:\n" + list : "")); } catch { /* */ }
  }

  // ── a message inside a group Balkoun is in ──
  async function group(p: any): Promise<void> {
    if (!d.wahaUrl || !d.wahaKey) return;
    const gid = String(p.from || "");
    const text = bodyOf(p).trim();
    const m = text.match(CODE_RE);
    let cl = await clientBy("group_id", gid);
    if (cl && cl.status === "closed" && m) cl = null;                       // an old group whose chat ended may be linked to a new code
    if (!cl && !m) return;                                                  // not a support group: nothing at all
    const c = await cfg(); if (c.on !== true || c.failed) return;
    const sender = await phoneOf(String(p.participant || p.author || ""), String(p._data?.key?.participantPn || p._data?.author || ""));
    const who = sender ? await d.rpc<any>("bk_support_who", { p_phone: sender }).catch(() => null) : null;
    const ag = who?.agent || null;

    if (!cl) {
      if (!ag) { await event("unknown_group", null, null, { group: gid, sender, text: text.slice(0, 40) }); return; }
      if (!ag.active) { await event("stopped_writes", null, ag.id, { group: gid, code: latin(m![1]).toUpperCase() }); return; }
      // a code belongs to one open conversation at a time (a closed one may carry the same digits in the history)
      const { data: tgt } = await d.sb.from("support_clients").select("*").eq("code", latin(m![1]).toUpperCase()).neq("status", "closed").limit(1);
      let target = tgt?.[0] || null;
      if (!target) { try { await sendText(gid, `⚠️ لا يوجد عميل بهذا الرمز. ${fm(ag, "تأكدي", "تأكد")} من الرمز في رسالة «عميل جديد».`); } catch { /* */ } return; }
      if (target.agent_id !== ag.id) {
        if (!ag.is_owner) { try { await sendText(gid, "⚠️ هذا العميل ليس من عملائك."); } catch { /* */ } await event("foreign_msg", target.id, ag.id, { group: gid, why: "not_hers" }); return; }
        target = await giveTo(c, target, ag.id, "take", true);               // the owner's number may take any client
      }
      await d.sb.from("support_clients").update({ group_id: null }).eq("group_id", gid).eq("status", "closed").neq("id", target.id);
      await d.sb.from("support_clients").update({ group_id: gid, status: "open" }).eq("id", target.id);
      await event("link_group", target.id, ag.id, { group: gid });
      try { await sendText(gid, `✅ تم ربط هذه المجموعة بالعميل #${target.code}${target.name ? " · " + target.name : ""}${c.hide_phones ? "" : " · " + fmtPhone(target.phone)}\n${fm(ag, "اكتبي", "اكتب")} هنا وسيصل للعميل من رقم بلكون. للإنهاء: #انهاء`); } catch { /* */ }
      // anyone else already in the group is logged (allowed, but the client never sees them)
      try {
        const parts: any[] = await waha(`/api/default/groups/${encodeURIComponent(gid)}/participants`);
        const others: string[] = [];
        for (const x of parts || []) { const ph = await phoneOf(String(x.id?._serialized || x.id || ""), String(x.pn || x.phoneNumber || "")); if (ph && ph !== ag.phone && !(x.isMe || x.me)) others.push(ph); }
        const balkoun = await waha("/api/sessions/default").then((s: any) => String(s?.me?.id || "").replace(/@.*$/, "")).catch(() => "");
        const extra = others.filter((x) => x !== balkoun);
        if (extra.length) await event("extra_member", target.id, ag.id, { group: gid, members: extra, at: "link" });
      } catch { /* the list is a nicety */ }
      // history the employee is allowed to read (a transfer with the old messages, or what came before the group)
      const { data } = await d.sb.from("support_messages").select("*").eq("client_id", target.id).neq("dir", "sys").gte("created_at", target.history_from || target.created_at).order("created_at", { ascending: false }).limit(60);
      if (data?.length) {
        const lines = data.reverse().map((x: any) => (x.dir === "in" ? "👤 " : "↩️ ") + (x.kind === "text" ? x.body : icon[x.kind] || "•"));
        try { await sendText(gid, "🗂 المحادثة حتى الآن:\n" + lines.join("\n")); } catch { /* */ }
      }
      return;
    }

    // a linked group
    if (!sender) {
      // WhatsApp hid who wrote (an unresolved «lid»): nothing is sent, and the group is told once a day
      if (!(await seenToday(cl.id, "unknown_sender", null))) {
        await event("unknown_sender", cl.id, cl.agent_id, { group: gid, raw: String(p.participant || p.author || "").slice(0, 60) });
        const own = await agentById(cl.agent_id);
        try { await sendText(gid, `⚠️ لم أتعرّف على مُرسل هذه الرسالة، فلم تصل للعميل. إن تكرر هذا ${fm(own, "أخبري", "أخبر")} الإدارة.`); } catch { /* */ }
      }
      return;
    }
    const isHers = !!ag && ag.id === cl.agent_id;
    if (!isHers) {
      // allowed in the group, never relayed: logged once a day per person per group
      if (!(await seenToday(cl.id, "extra_member", { member: sender }))) await event("extra_member", cl.id, cl.agent_id, { group: gid, member: sender, sample: text.slice(0, 80), kind: kindOf(p).kind });
      return;
    }
    if (!ag.active || cl.status === "held") { await event("stopped_writes", cl.id, ag.id, { group: gid }); return; }
    if (cl.status === "closed") {
      if (!(await seenToday(cl.id, "closed_writes", null))) {
        await event("closed_writes", cl.id, ag.id, { group: gid });
        try { await sendText(gid, `☑️ هذه المحادثة منتهية، ورسالتك لم تصل للعميل. إن كتب من جديد تصلك كمحادثة جديدة برمز جديد.`); } catch { /* */ }
      }
      return;
    }
    if (m) {                                                                // a code in a linked group is never sent to the client
      const same = latin(m[1]).toUpperCase() === cl.code;
      try { await sendText(gid, same ? `✅ هذه المجموعة مربوطة بالعميل #${cl.code}.` : `⚠️ هذه المجموعة مربوطة بالعميل #${cl.code}. لعميل آخر ${fm(ag, "أنشئي", "أنشئ")} مجموعة جديدة.`); } catch { /* */ }
      return;
    }
    if (CLOSE_RE.test(text)) {
      await d.sb.from("support_clients").update({ status: "closed", closed_at: new Date().toISOString() }).eq("id", cl.id);
      await event("closed", cl.id, ag.id, { by: "agent" });
      try { await sendText(gid, "☑️ أُنهيت المحادثة. إن كتب العميل من جديد تصلك كمحادثة جديدة برمز جديد."); } catch { /* */ }
      await byeIfMember(c, cl, ag);
      return;
    }
    await relayOut(c, cl, ag, p, text, gid);
  }

  // employee → client (from her group, or swiped in her own chat). errTo = where a failure is reported
  async function relayOut(c: any, cl: any, ag: any, p: any, text: string, errTo: string) {
    const { kind, voice } = kindOf(p); const body = kind === "location" ? locText(p) : text;
    if (kind === "text" && !body) return;
    // stored first (once per WAHA event), then sent: a retried webhook never reaches the client twice
    const rowId = await store(cl.id, "out", kind, body || null, { agent_id: ag.id, src_id: p.id ? String(p.id) : null, wa_id: String(p.id || ""), media_mime: p.media?.mimetype || null, relayed: false });
    if (rowId === null && p.id) return;
    let mid = "", ok = true;
    try {
      if (kind === "text" || kind === "location") mid = await sendText(cid(cl.phone), body);
      else if (p.media?.url) mid = await sendMedia(cid(cl.phone), p.media, body || null, voice);
      else ok = false;
    } catch (e) {
      ok = false; await event("relay_failed", cl.id, ag.id, { dir: "out", kind, error: d.errStr(e) });
      try { await sendText(errTo, "⚠️ لم تصل رسالتك الأخيرة للعميل" + (errTo.endsWith("@g.us") ? "" : ` #${cl.code}`) + (d.errStr(e).includes("too_big") ? " (الملف أكبر من 45 ميغا)." : `. ${fm(ag, "حاولي", "حاول")} مرة أخرى.`)); } catch { /* */ }
    }
    if (rowId) await d.sb.from("support_messages").update({ relayed: ok, ...(mid ? { wa_id: mid } : {}) }).eq("id", rowId);
    if (ok) await d.sb.from("support_clients").update({ last_out_at: new Date().toISOString() }).eq("id", cl.id);
  }

  // ── panel actions (permission checked by the SQL function each one calls) ──
  async function admin(a: string, b: any): Promise<any> {
    const c = await cfg(); if (c.failed) return { error: "cfg_failed" };
    if (a === "support_transfer" || a === "support_take") {
      const take = a === "support_take";
      let agentId = +b.agent_id;
      if (take) { const { data } = await d.sb.from("support_agents").select("id").eq("is_owner", true).eq("active", true).maybeSingle(); if (!data) return { error: "no_owner_number" }; agentId = data.id; }
      const r = await d.rpc<any>("bk_admin_support_transfer", { p_token: b.token, p_client: +b.client_id, p_agent: agentId, p_history: take ? true : !!b.history, p_take: take });
      const ag = r.agent, cl = r.client;
      await noticeAgent(c, ag, cl, take ? "take" : "transfer", take ? true : !!b.history);
      await tellOldGroup(r);
      if (!take) await saySoon(c, cl, ag, "moved");
      return { ok: true, client: cl };
    }
    if (a === "support_media") {
      await d.rpc("bk_admin_support_thread", { p_token: b.token, p_client: +b.client_id });   // permission
      const { data: m } = await d.sb.from("support_messages").select("wa_id,client_id,dir,relayed").eq("id", +b.msg_id).eq("client_id", +b.client_id).maybeSingle();
      if (!m?.wa_id) return { error: "no_media" };
      const cl = await clientBy("id", m.client_id); const chat = m.dir === "in" || m.relayed ? cid(cl.phone) : cl.group_id;   // a relayed reply's id is the copy in the client's chat
      if (!chat) return { error: "no_chat" };
      const one = await waha(`/api/default/chats/${encodeURIComponent(chat)}/messages/${encodeURIComponent(m.wa_id)}?downloadMedia=true`);
      const url = one?.media?.url, mime = String(one?.media?.mimetype || "");
      if (!url || !/^image\//.test(mime)) return { error: "no_image" };
      let u2 = url; try { const u = new URL(url); u2 = base() + u.pathname + u.search; } catch { /* */ }
      const r = await fetch(u2, { headers: { "X-Api-Key": d.wahaKey }, signal: AbortSignal.timeout(20_000) });
      const bytes = new Uint8Array(await r.arrayBuffer()); if (bytes.length > 6 * 1024 * 1024) return { error: "too_big" };
      return { ok: true, mime, b64: b64(bytes) };
    }
    if (a === "support_close") {
      const cl = await d.rpc<any>("bk_admin_support_close", { p_token: b.token, p_client: +b.client_id });   // permission + the close itself
      if (cl?.id) await byeIfMember(c, cl, await agentById(cl.agent_id));
      return { ok: true, client: cl };
    }
    if (a === "waha_info") {
      await d.rpc("bk_admin_support", { p_token: b.token });   // permission
      const out: any = {};
      try { out.version = await waha("/api/server/version"); } catch (e) { out.version_error = d.errStr(e); }
      try { const s = await waha("/api/sessions/default"); out.status = s?.status; out.engine = s?.engine?.engine || s?.config?.engine || null; out.me = s?.me?.pushName || null; } catch (e) { out.session_error = d.errStr(e); }
      return out;
    }
    return { error: "bad action" };
  }

  // a client who signed up while being helped: when the chat ends, the bot is theirs (owner 2026-12-05)
  async function byeIfMember(c: any, cl: any, ag: any) {
    const who = await d.rpc<any>("bk_support_who", { p_phone: cl.phone }).catch(() => null);
    if (!who?.member) return;
    const t = String(c.texts.bye || DEFAULT_TEXTS.bye).replace("{name}", ag ? (ag.shown_name || ag.name) : "بلكون");
    try { const mid = await sendText(cid(cl.phone), t); await store(cl.id, "sys", "text", t, { wa_id: mid, relayed: true }); } catch (e) { await event("relay_failed", cl.id, ag?.id || null, { to: "client", why: "bye", error: d.errStr(e) }); }
  }

  // ── the owner's phone: only for what matters (owner 2026-12-05) ──
  const alertTo = (c: any) => { const n = String(c.alert_phone || "").replace(/\D/g, "").replace(/^00/, ""); return /^\d{8,15}$/.test(n) && !/^0/.test(n) ? n : null; };
  const short = (t: string, n = 160) => { const x = String(t || "").replace(/\s+/g, " ").trim(); return x.length > n ? x.slice(0, n) + "…" : x; };
  async function whoLine(cl: any) {
    const ag = await agentById(cl.agent_id);
    const st = !ag ? "لم يستلمه أحد بعد" : ag.deleted_at ? ag.name + " (محذوف)" : ag.active ? ag.name : ag.name + " (متوقف)";
    return `#${cl.code}${cl.name ? " · " + cl.name : ""} · ${fmtPhone(cl.phone)}\nالموظف: ${st}`;
  }
  async function sendOwner(c: any, cl: any, kind: string, text: string, detail: Record<string, unknown>) {
    const to = alertTo(c); if (!to) return false;
    try { await sendText(cid(to), text); await event(kind, cl.id, cl.agent_id || null, detail); return true; }
    catch (e) { await event("relay_failed", cl.id, cl.agent_id || null, { to: "owner", kind, error: d.errStr(e) }); return false; }
  }
  // a complaint: at once, at most once an hour per client
  async function complaintAlert(c: any, cl: any, text: string) {
    if (c.complaint_on === false || !alertTo(c)) return;
    const { data } = await d.sb.from("support_events").select("created_at").eq("client_id", cl.id).eq("kind", "owner_alert_complaint").order("created_at", { ascending: false }).limit(1);
    if (data?.[0] && Date.now() - new Date(data[0].created_at).getTime() < 3600_000) return;
    await sendOwner(c, cl, "owner_alert_complaint", `⚠️ شكوى من زبون\n${await whoLine(cl)}\nالرسالة: «${short(text)}»\nلوحة الدعم: balkoun.com/admin`, { text: short(text, 300) });
  }
  // every 5 minutes (the cron): a client nobody answered for N minutes → one message; optionally one more an hour later
  async function tick(): Promise<any> {
    try { await d.sb.from("support_dm").delete().lt("created_at", new Date(Date.now() - 60 * 86400_000).toISOString()); } catch { /* */ }
    const c = await cfg(); if (c.on !== true || c.failed || c.alert_on !== true) return { off: true };
    if (!alertTo(c)) return { off: "no_phone" };
    const min = Math.min(240, Math.max(5, Math.round(+c.alert_min || 15))), now = Date.now();
    const { data: list } = await d.sb.from("support_clients").select("*").in("status", ["queue", "open", "held"]).not("last_in_at", "is", null).lt("last_in_at", new Date(now - 60_000).toISOString()).order("last_in_at", { ascending: true }).limit(300);
    let sent = 0;
    for (const cl of list || []) {
      if (cl.last_out_at && new Date(cl.last_out_at).getTime() >= new Date(cl.last_in_at).getTime()) continue;    // answered
      // waiting since the first message after the last answer (a client who keeps writing does not push it later)
      const { data: shut } = await d.sb.from("support_events").select("created_at").eq("client_id", cl.id).eq("kind", "closed").order("created_at", { ascending: false }).limit(1);
      const floor = [cl.last_out_at, shut?.[0]?.created_at].filter(Boolean).sort().pop() || "1970-01-01";
      const { data: first } = await d.sb.from("support_messages").select("created_at,body,kind").eq("client_id", cl.id).eq("dir", "in").gt("created_at", floor).order("created_at", { ascending: true }).limit(1);
      const since = first?.[0]?.created_at; if (!since) continue;
      const waited = (now - new Date(since).getTime()) / 60_000; if (waited < min) continue;
      // alerts already sent for this wait (since its first unanswered message)
      const { data: done } = await d.sb.from("support_events").select("created_at,detail").eq("client_id", cl.id).eq("kind", "owner_alert_wait").gte("created_at", since).order("created_at", { ascending: true }).limit(5);
      const mine = done || [];
      const { data: lastIn } = await d.sb.from("support_messages").select("body,kind").eq("client_id", cl.id).eq("dir", "in").order("created_at", { ascending: false }).limit(1);
      const lm = lastIn?.[0] ? (lastIn[0].kind === "text" ? short(lastIn[0].body || "") : icon[lastIn[0].kind] || "•") : "";
      const mins = Math.round(waited), hh = Math.floor(mins / 60), mm = mins % 60;
      const ago = hh ? arCount(hh, "ساعة", "ساعتين", "ساعات") + (mm ? " و" + arCount(mm, "دقيقة", "دقيقتين", "دقائق") : "") : arCount(mins, "دقيقة", "دقيقتين", "دقائق");
      if (mine.length === 0) {
        if (await sendOwner(c, cl, "owner_alert_wait", `⏰ زبون بلا رد منذ ${ago}\n${await whoLine(cl)}${lm ? "\nآخر رسالة: «" + lm + "»" : ""}\nلوحة الدعم: balkoun.com/admin`, { since, n: 1 })) sent++;
      } else if (mine.length === 1 && c.alert_again === true && now - new Date(mine[0].created_at).getTime() >= 3600_000 - 60_000) {
        if (await sendOwner(c, cl, "owner_alert_wait", `⏰ تذكير: الزبون ما زال بلا رد منذ ${ago}\n${await whoLine(cl)}${lm ? "\nآخر رسالة: «" + lm + "»" : ""}\nلوحة الدعم: balkoun.com/admin`, { since, n: 2 })) sent++;
      }
      if (sent >= 10) break;   // never a flood
    }
    return { sent };
  }

  return { direct, group, admin, tick };
}

// «ساعة» · «ساعتين» · «3 ساعات» · «11 ساعة»
const arCount = (n: number, one: string, two: string, few: string) => n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${one}`;
function b64(bytes: Uint8Array): string { let out = ""; for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(out); }
const latin = (s: string) => String(s || "").replace(/[٠-٩]/g, (x) => String(x.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (x) => String(x.charCodeAt(0) - 0x6f0));
const norm = (s: string) => String(s || "").replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();
