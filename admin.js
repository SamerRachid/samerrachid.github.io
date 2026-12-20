/* the page and this script are published together; a tab that kept an older page in memory would show raw label keys — reload it once */
if(typeof GX_T!=="undefined" && !GX_T.tmHowPair){ try{ if(!sessionStorage.getItem("bk_adm_reload")){ sessionStorage.setItem("bk_adm_reload","1"); location.reload() } }catch(e){} }
// a refresh keeps the open page and where it was scrolled to, for this browser tab (owner, 2026-10-17: «refresh takes me to
// the main page»). sessionStorage: survives a reload, not shared with other tabs. A page the admin may not open falls back
// to the first allowed one in adminLoad.
(function(){ try{ var st=sessionStorage.getItem("bk_adm_tab"); if(st && /^[a-z_]{2,30}$/.test(st)) ADM.tab=st }catch(e){} })();
function admRestoreScroll(){ if(ADM._yDone) return; ADM._yDone=true; var v="", p; try{ v=sessionStorage.getItem("bk_adm_y")||"" }catch(e){} p=v.split("|");
  if(p[0]!==ADM.tab || !(+p[1]>0)) return; var y=+p[1];
  // pages fill in as their data arrives, so try a few times — but never after the admin has started moving the page
  [250,900,2000].forEach(function(t){ setTimeout(function(){ if(ADM._userMoved || ADM.tab!==p[0]) return; if(document.documentElement.scrollHeight>=y+innerHeight*0.5 && Math.abs(window.scrollY-y)>40) window.scrollTo(0,y) },t) }) }
(function(){ if(window._admYWired) return; window._admYWired=true; var tm=null;
  ["wheel","touchstart","keydown","mousedown"].forEach(function(ev){ window.addEventListener(ev,function(){ ADM._userMoved=true },{passive:true,once:true}) });
  window.addEventListener("scroll",function(){ if(typeof VIEW==="undefined"||VIEW!=="admin"||!ADM.data) return; clearTimeout(tm); tm=setTimeout(function(){ try{ sessionStorage.setItem("bk_adm_y",ADM.tab+"|"+Math.round(window.scrollY)) }catch(e){} },250) },{passive:true}) })();
var ADM_FOLDS=(function(){ try{ return JSON.parse(localStorage.getItem("bk_adm_folds")||"{}")||{} }catch(e){ return {} } })();   // which sidebar groups the admin folded, per browser
/* Balkoun admin panel + homepage studio. Loaded on demand by ensureAdminJs() in index.html. Same global scope as the shell. */
async function storageCall(body){
  var ctx = (ADM&&ADM.token) ? {role:"admin",token:ADM.token} : {role:"member",token:(USER&&USER.token)||null};
  var r = await fetch(CONFIG.supabaseUrl+"/functions/v1/bk-storage",{method:"POST",
    headers:{"Content-Type":"application/json","apikey":CONFIG.supabaseKey,"Authorization":"Bearer "+CONFIG.supabaseKey},
    body:JSON.stringify(Object.assign({},body,ctx))});
  var j = null; try{ j = await r.json() }catch(e){ j = {} }
  // an admin whose panel session expired may still be a valid member — retry once as one
  if(r.status===401 && ctx.role==="admin" && USER && USER.token){
    r = await fetch(CONFIG.supabaseUrl+"/functions/v1/bk-storage",{method:"POST",
      headers:{"Content-Type":"application/json","apikey":CONFIG.supabaseKey,"Authorization":"Bearer "+CONFIG.supabaseKey},
      body:JSON.stringify(Object.assign({},body,{role:"member",token:USER.token}))});
    try{ j = await r.json() }catch(e){ j = {} }
  }
  if(!r.ok || (j&&j.error)) throw new Error((j&&j.error) || ("storage "+r.status));
  return j }
async function storageRemove(paths){
  try{ var j = await storageCall({action:"remove", paths:paths});
       return {data:(j.removed||[]).map(function(n){ return {name:n} }), error:null} }
  catch(e){ return {data:null, error:e} } }
async function storageRestore(paths){
  try{ var j = await storageCall({action:"restore", paths:paths});
       if(j && j.error) return {data:null, error:{message:j.error}};
       return {data:{restored:j.restored||[], failed:j.failed||[]}, error:null} }
  catch(e){ return {data:null, error:e} } }
var TAB_PERM={lperf:["stats","listings_view"],inquiries_adm:["notify","reports","feedback"],guides:"homepage",dashboard:"dashboard",stats:"stats",countries:"super",listings:["listings_view","listings_edit","listings_delete"],photos:["listings_view","listings_edit"],wanted_adm:"wanted",users:["users_view","users_edit","users_delete","verify","passwords"],agencies_adm:"agencies",reviews:"reviews",house:"login_as",outreach:"campaigns",engage:["engage","featured","ads"],placements:["engage","featured","ads"],promopage:["ads"],services_adm:"agencies",projects_adm:"projects",ads:"ads",featured:["featured","rewards"],banners:"homepage",mainpage:"homepage",design:"design",geo:"geo",types:"types",contact:"contact",reports:"reports",feedback:"feedback",tickets:"tickets",intake:"intake",intake_cfg:"bot_cfg",msgs:"notify",settings:"settings",storage:"storage",admins:"super",danger:"super",campaigns:"campaigns",social:["social","featured"],maps:"geo",audit:"audit"};
// the permission list (2026-10-17): groups for the admins page, and ready-made roles. Super admins hold every permission.
var ADM_PERMS=[["pg_content",["listings_view","listings_edit","listings_delete","wanted","intake","reports","reviews"]],
  ["pg_people",["users_view","users_edit","users_delete","passwords","verify","login_as","agencies"]],
  ["pg_inbox",["feedback","tickets","notify","campaigns"]],
  ["pg_marketing",["featured","social","ads","engage","projects"]],
  ["pg_money",["rewards"]],
  ["pg_site",["homepage","design","contact","geo","types"]],
  ["pg_system",["stats","settings","bot_cfg","storage","audit"]]];
var ADM_PERM_ALL=[].concat.apply([],ADM_PERMS.map(function(g){ return g[1] }));
var ADM_ROLES={content:["listings_view","listings_edit","wanted","intake","reports","reviews"],
  support:["listings_view","users_view","users_edit","passwords","verify","feedback","tickets","notify"],
  marketing:["listings_view","featured","social","ads","engage","projects","campaigns","homepage","stats"],
  analyst:["listings_view","users_view","stats"],
  manager:ADM_PERM_ALL.filter(function(p){ return p!=="audit" })};
function permLabel(p){ return GX_T["p_"+p]?GX("p_"+p):t("perm_"+p) }
// ── permissions v2 (2026-11-28, owner: "full control"): every page of the panel has its own level
// (لا / عرض / تعديل / حذف; a level includes the ones before it) and the sensitive actions are separate switches.
// Keys: "<page>.<level>" and "x.<switch>". The database checks the same keys on every call (admin_perm_map), so what
// is ticked here is exactly what the admin can do, and a change applies at once.
var AA_LV=[{ar:"لا",en:"None",de:"Keine"},{ar:"عرض",en:"View",de:"Ansehen"},{ar:"تعديل",en:"Edit",de:"Bearbeiten"},{ar:"حذف",en:"Delete",de:"Löschen"}];
var AA_LVK=["","view","edit","delete"];
var ADM_PAGES=[
  [{ar:"الإعلانات",en:"Listings",de:"Anzeigen"},[
    ["listings",3,{ar:"كل الإعلانات",en:"All listings",de:"Alle Anzeigen"},{ar:"تعديل = قبول، رفض، تعديل، إخفاء",en:"Edit = approve, reject, edit, hide",de:"Bearbeiten = freigeben, ablehnen, ändern"}],
    ["wanted",3,{ar:"الطلبات (مطلوب)",en:"Wanted requests",de:"Gesuche"},null],
    ["reports",3,{ar:"البلاغات",en:"Reports",de:"Meldungen"},{ar:"تعديل = الرد والإغلاق",en:"Edit = reply and close",de:"Bearbeiten = antworten"}],
    ["photos",3,{ar:"مكتبة الوسائط (الاستوديو)",en:"Media library",de:"Medienbibliothek"},{ar:"حذف = حذف صور وفيديو الإعلانات",en:"Delete = delete listing photos and videos",de:"Löschen = Fotos und Videos löschen"}]]],
  // 2026-12-15 (owner): the bot's three pages, each given to an admin on its own
  [{ar:"البوت",en:"Bot",de:"Bot"},[
    ["botchat",2,{ar:"محادثات واتساب",en:"WhatsApp chats",de:"WhatsApp-Chats"},{ar:"عرض = قراءة المحادثات. تعديل = الرد، وتولّي المحادثة وإرجاعها للبوت",en:"View = read the chats. Edit = reply, take a chat over and hand it back",de:"Ansehen = Chats lesen. Bearbeiten = antworten, übernehmen, zurückgeben"}],
    ["intake",3,{ar:"مسودّات البوت",en:"Bot drafts",de:"Bot-Entwürfe"},{ar:"الإعلانات الواصلة بالرسائل. تعديل = نشرها",en:"Listings sent by message. Edit = publish",de:"Per Nachricht gesendet. Bearbeiten = veröffentlichen"}],
    ["bot",2,{ar:"إعدادات البوت",en:"Bot settings",de:"Bot-Einstellungen"},{ar:"تعديل = تشغيل البوت وإيقافه وتغيير إعداداته ورسائله",en:"Edit = start/stop the bot, change its settings and messages",de:"Bearbeiten = Bot starten/stoppen, Einstellungen"}]]],
  [{ar:"الأشخاص",en:"People",de:"Personen"},[
    ["users",3,{ar:"الأعضاء",en:"Members",de:"Mitglieder"},{ar:"عرض = بيانات الأعضاء وأرقامهم",en:"View = member details and phones",de:"Ansehen = Daten und Nummern"}],
    ["agencies",2,{ar:"المكاتب العقارية",en:"Agencies",de:"Büros"},{ar:"تعديل = قبول وتوثيق",en:"Edit = approve and verify",de:"Bearbeiten = freigeben"}],
    ["services",2,{ar:"خدمات العقار",en:"Property services",de:"Dienstleister"},null],
    ["reviews",3,{ar:"التقييمات",en:"Reviews",de:"Bewertungen"},null]]],
  [{ar:"الرسائل",en:"Messages",de:"Nachrichten"},[
    ["inquiries",1,{ar:"طلبات المعاينة",en:"Visit requests",de:"Besichtigungen"},null],
    ["feedback",3,{ar:"الشكاوى والاقتراحات (تواصل معنا)",en:"Feedback and contact us",de:"Feedback und Kontakt"},{ar:"تعديل = الرد والحل",en:"Edit = reply and solve",de:"Bearbeiten = antworten"}],
    ["tickets",3,{ar:"البطاقات التقنية",en:"Tech tickets",de:"Tickets"},null],
    ["msgs",2,{ar:"الرسائل والإشعارات",en:"Messages and notifications",de:"Nachrichten"},{ar:"تعديل = إرسال رسالة لعضو واحد",en:"Edit = message one member",de:"Bearbeiten = einem Mitglied schreiben"}]]],
  [{ar:"التسويق",en:"Marketing",de:"Marketing"},[
    ["campaigns",3,{ar:"الحملات وجهات الاتصال",en:"Campaigns and contacts",de:"Kampagnen und Kontakte"},{ar:"الإرسال نفسه مفتاح حساس لحالو تحت",en:"Sending is a separate sensitive switch below",de:"Senden ist ein eigener Schalter"}],
    ["outreach",3,{ar:"المكاتب المستهدفة",en:"Agency outreach",de:"Büro-Akquise"},null],
    ["social",2,{ar:"ترويج اجتماعي",en:"Social promotion",de:"Social Media"},null],
    ["featured",2,{ar:"الترويج والإعلانات المميزة",en:"Promotion and featured",de:"Hervorhebungen"},null],
    ["ads",3,{ar:"الإعلانات المدفوعة وصفحة الترويج",en:"Paid ads and promo page",de:"Werbung und Promo-Seite"},null],
    ["engage",2,{ar:"الحجوزات والأماكن الإعلانية",en:"Bookings and ad places",de:"Buchungen und Werbeplätze"},null],
    ["projects",3,{ar:"المشاريع",en:"Projects",de:"Projekte"},null],
    ["rewards",2,{ar:"المكافآت والأرصدة",en:"Rewards and credits",de:"Prämien"},null]]],
  [{ar:"الدعم",en:"Support",de:"Support"},[
    ["support",2,{ar:"الدعم عبر واتساب (الموظفون والمحادثات)",en:"WhatsApp support (team and conversations)",de:"WhatsApp-Support"},{ar:"تعديل = إضافة وإيقاف موظفين، التوزيع والتحويل",en:"Edit = add/stop employees, distribution, transfers",de:"Bearbeiten = Team und Verteilung"}]]],
  [{ar:"التحليلات",en:"Analytics",de:"Analysen"},[
    ["stats",1,{ar:"التحليلات",en:"Analytics",de:"Analysen"},null],
    ["lperf",1,{ar:"أداء الإعلانات (المشاهدات والكبسات)",en:"Listing performance (views and clicks)",de:"Anzeigenleistung (Aufrufe, Klicks)"},null]]],
  [{ar:"الموقع",en:"Website",de:"Website"},[
    ["homepage",2,{ar:"الصفحة الرئيسية والبانرات والشروحات",en:"Home page, banners and guides",de:"Startseite, Banner, Anleitungen"},null],
    ["design",2,{ar:"البحث والبطاقات (التصميم)",en:"Search and cards (design)",de:"Suche und Karten"},null],
    ["contact",2,{ar:"بيانات التواصل",en:"Contact details",de:"Kontaktdaten"},null]]],
  [{ar:"الإعدادات",en:"Settings",de:"Einstellungen"},[
    ["settings",2,{ar:"الإعدادات العامة",en:"General settings",de:"Allgemein"},null],
    ["geo",3,{ar:"المناطق والخرائط",en:"Areas and maps",de:"Gebiete und Karten"},null],
    ["types",2,{ar:"أنواع العقارات",en:"Property types",de:"Immobilienarten"},null]]],
  [{ar:"النظام",en:"System",de:"System"},[
    ["audit",1,{ar:"سجل النشاط",en:"Activity log",de:"Aktivitätsprotokoll"},null],
    ["storage",3,{ar:"التخزين والنقل",en:"Storage",de:"Speicher"},null],
    ["house",1,{ar:"حسابات تجريبية",en:"Test accounts",de:"Testkonten"},{ar:"الدخول عليها بدها مفتاح «الدخول باسم عضو»",en:"Signing in needs the «sign in as a member» switch",de:"Anmelden braucht den Schalter"}]]]];
var AA_X=[
  ["x.login_as",{ar:"الدخول باسم عضو أو حساب تجريبي",en:"Sign in as a member or test account",de:"Als Mitglied anmelden"},{ar:"بيفوت على حساب أي عضو بدولو",en:"Opens any member account in their countries",de:"Öffnet jedes Mitgliedskonto"}],
  ["x.passwords",{ar:"تغيير كلمات مرور الأعضاء",en:"Change member passwords",de:"Passwörter ändern"},null],
  ["x.verify",{ar:"تذاكر التحقق",en:"Verification tickets",de:"Verifizierungen"},{ar:"تأكيد أرقام التسجيل واسترجاع الحسابات",en:"Confirm sign-up numbers and account recovery",de:"Nummern bestätigen"}],
  ["x.block",{ar:"حظر الأعضاء",en:"Block members",de:"Mitglieder sperren"},null],
  ["x.broadcast",{ar:"رسالة لكل الأعضاء وإرسال الحملات",en:"Message all members and send campaigns",de:"An alle senden"},{ar:"تنبيه جماعي أو حملة واتساب",en:"Mass notification or WhatsApp campaign",de:"Massennachricht"}],
  ["x.media_limits",{ar:"تغيير حدود الصور والفيديو",en:"Change photo and video limits",de:"Foto- und Video-Grenzen ändern"},{ar:"عدد الصور والفيديوهات لكل إعلان، وحجم الفيديو ومدته (الموقع والتطبيق والبوت)",en:"Photos and videos per listing, video size and length (site, app and bot)",de:"Fotos und Videos je Anzeige, Videogröße und -länge (Website, App, Bot)"}]];
var AA_PAGE_KEYS=[].concat.apply([],ADM_PAGES.map(function(s){ return s[1].map(function(r){ return r[0] }) }));
// templates: a starting point; every row can still be changed
ADM_ROLES={content:["listings.edit","intake.edit","wanted.edit","reports.edit","reviews.edit","photos.edit"],
  support:["listings.view","users.edit","feedback.edit","tickets.edit","msgs.edit","inquiries.view","botchat.edit"],
  marketing:["listings.view","featured.edit","social.edit","ads.edit","engage.edit","projects.edit","campaigns.edit","homepage.edit","stats.view"],
  analyst:["listings.view","stats.view","lperf.view"],
  manager:AA_PAGE_KEYS.filter(function(k){ return ["audit","storage","house"].indexOf(k)<0 }).map(function(k){ var r=null; ADM_PAGES.forEach(function(s){ s[1].forEach(function(x){ if(x[0]===k) r=x }) }); return k+"."+(r&&r[1]>=2?"edit":"view") })};
// old key -> new keys (any one), so every older can("…") check in the panel keeps working
var AA_LEGACY={listings_view:["listings.view"],listings_edit:["listings.edit"],listings_delete:["listings.delete"],wanted:["wanted.edit"],intake:["intake.edit"],
  reports:["reports.edit"],reviews:["reviews.edit"],users_view:["users.view"],users_edit:["users.edit"],users_delete:["users.delete"],passwords:["x.passwords"],
  verify:["x.verify"],login_as:["x.login_as"],agencies:["agencies.edit","services.edit"],feedback:["feedback.edit"],tickets:["tickets.edit"],notify:["msgs.edit"],
  campaigns:["campaigns.edit"],featured:["featured.edit"],social:["social.edit"],ads:["ads.edit"],engage:["engage.edit"],projects:["projects.edit"],
  rewards:["rewards.edit"],homepage:["homepage.edit"],design:["design.edit"],contact:["contact.edit"],geo:["geo.edit"],types:["types.edit"],stats:["stats.view"],
  settings:["settings.edit"],bot_cfg:["bot.edit"],storage:["storage.edit"],audit:["audit.view"]};
function aaExpand(list){ var out={}; (list||[]).forEach(function(k){ out[k]=1; var m=/^([a-z_]+)\.(view|edit|delete)$/.exec(k); if(m&&k.indexOf("x.")!==0){ out[m[1]+".view"]=1; if(m[2]==="delete") out[m[1]+".edit"]=1 } }); return Object.keys(out) }
window.can=function(p){ if(p==="dashboard"||ADM.isSuper) return true; var pm=ADM.perms||[];
  if(String(p).indexOf(".")>-1) return pm.indexOf(p)>-1;
  return (AA_LEGACY[p]||[p]).some(function(k){ return pm.indexOf(k)>-1 }) };
TAB_PERM={dashboard:"dashboard",listings:"listings.view",intake:"intake.view",bot_chats:["botchat.view","botchat.edit"],wanted_adm:"wanted.view",reports:"reports.view",photos:"photos.view",
  users:["users.view","x.verify"],agencies_adm:"agencies.view",services_adm:"services.view",reviews:"reviews.view",inquiries_adm:"inquiries.view",
  feedback:"feedback.view",tickets:"tickets.view",msgs:"msgs.view",campaigns:"campaigns.view",outreach:"outreach.view",social:"social.view",
  featured:["featured.view","rewards.view"],ads:"ads.view",promopage:"ads.view",banners:"homepage.view",engage:"engage.view",placements:"engage.view",
  projects_adm:"projects.view",stats:"stats.view",lperf:"lperf.view",guides:"homepage.view",mainpage:"homepage.view",design:"design.view",
  contact:"contact.view",settings:"settings.view",intake_cfg:"bot.view",geo:"geo.view",maps:"geo.view",types:"types.view",audit:"audit.view",
  storage:"storage.view",house:"house.view",countries:"super",admins:"super",danger:"super",
  sup_inbox:"support.view",sup_team:"support.view",sup_cfg:"support.view"};
function aaPageRow(k){ var r=null; ADM_PAGES.forEach(function(s){ s[1].forEach(function(x){ if(x[0]===k) r=x }) }); return r }
function aaLevelOf(sel,k){ return sel.indexOf(k+".delete")>-1?3:sel.indexOf(k+".edit")>-1?2:sel.indexOf(k+".view")>-1?1:0 }
// the grouped checkboxes + a «role» picker that fills them; cls = the checkbox class the save handler reads
function permPicker(sel,cls){ sel=sel||[];
  return '<div class="permpick"><div class="permroles"><span>'+GX("pRoleL")+'</span>'+Object.keys(ADM_ROLES).map(function(r){ return '<button type="button" class="ab" data-permrole="'+r+'" data-permcls="'+cls+'">'+GX("pRole_"+r)+'</button>' }).join("")+
    '<button type="button" class="ab" data-permrole="" data-permcls="'+cls+'">'+GX("pRoleNone")+'</button></div>'+
    ADM_PERMS.map(function(g){ return '<div class="tmgroup"><small>'+GX(g[0])+'</small><div class="chkgrid">'+g[1].map(function(p){ return '<label class="xcheck" title="'+esc(GX("ph_"+p))+'"><input type="checkbox" class="'+cls+'" value="'+p+'"'+(sel.indexOf(p)>-1?" checked":"")+'><span>'+permLabel(p)+'</span></label>' }).join("")+'</div></div>' }).join("")+
    '<div class="hintx" style="margin-top:6px">'+GX("pDbNote")+'</div></div>' }
// sidebar groups: one entry in the sidebar, sub-tabs rendered as a segmented bar on the page (the tab bodies stay keyed by the real tab)
// the panel's sections (redesign 2026-10-16, Shopify-style): a section opens its last-visited page; its pages show under it
// in the sidebar (desktop) or as a row of tabs (phone). Page keys are unchanged, so every link into a page still works.
// 2026-11-07 (owner): requests sit with listings, campaigns + outreach with marketing, settings split into «الإعدادات»
// (changed often) and «النظام» (admins, activity log, storage, backups, test accounts)
// 2026-12-03 phase 4 (owner): the six booking / promotion pages sit behind one page «الحجوزات والترويج» of three cards
// (bookings · featured, squares and banners · the promote page); each card opens its pages, the real page keys are unchanged
var BKH_CARDS=[["book",["placements","engage"]],["feat",["featured","ads","banners"]],["page",["promopage"]]];
var BKH_TABS=["placements","engage","featured","ads","banners","promopage"];
var ADM_GROUPS={g_listings:["listings","wanted_adm","reports","photos"],g_bot:["bot_chats","intake","intake_cfg"],g_people:["users","agencies_adm","services_adm","reviews"],
  g_msgs:["inquiries_adm","feedback","tickets","msgs"],g_support:["sup_inbox","sup_team","sup_cfg"],g_mkt:["campaigns","outreach","social","bookhub","projects_adm"],
  g_site:["mainpage","design","contact","guides"],g_settings:["settings","countries","types","geo","maps"],g_system:["admins","audit","storage","danger","house"],g_stats:["stats","lperf"]};
var ADM_GROUP_ALIAS={inbox:"g_msgs",promo:"g_mkt",system:"g_system"};   // the old section keys (bell links, saved state)
function admGroupOf(tab){ if(BKH_TABS.indexOf(tab)>-1) return "g_mkt"; for(var g in ADM_GROUPS){ if(ADM_GROUPS[g].indexOf(tab)>-1) return g } return null }
// one section open at a time (owner 2026-12-15): the section the admin opened by hand, valid on the page it was opened on;
// moving to another page resets it, so the open page's own section is the one shown open
function admNavOpen(){ try{ var v=JSON.parse(localStorage.getItem("bk_adm_navopen")||"null"); return v&&!Array.isArray(v)&&v.g&&v.tab===ADM.tab?[v.g]:[] }catch(e){ return [] } }
// the folding sidebar lines and the found-setting highlight (kept here so the site's CSS bundle is not rebuilt for the panel)
function admNavCss(){ if(document.getElementById("admNavCss")) return; var st=document.createElement("style"); st.id="admNavCss";
  st.textContent=".adm .asidebar a.agrp{cursor:pointer}.adm .asidebar a.agrp .agrp-chev{margin-inline-start:auto;display:inline-flex;align-items:center;opacity:.55;transform:rotate(90deg);transition:transform .2s}"+
    "[dir=ltr] .adm .asidebar a.agrp .agrp-chev{transform:rotate(-90deg)}.adm .asidebar a.agrp.unf .agrp-chev{transform:none}"+
    ".adm .asidebar a.agrp{display:flex;align-items:center;min-width:0}.adm .asidebar a.agrp>span:nth-of-type(2){flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"+
    ".adm .asidebar a.agrp>.aicon,.adm .asidebar a.agrp>.abadge2{flex:none}.adm .asidebar a.agrp>.agrp-chev{flex:none;margin-inline-start:4px}"+
    ".adm .asidebar a.agrp:focus-visible{outline:2px solid #C4881F;outline-offset:-2px}"+
    ".adm .aset-flash{outline:2px solid #C4881F;outline-offset:4px;border-radius:8px;background:rgba(196,136,31,.10);transition:background .4s}"+
    // 2026-12-15: only the open page is highlighted; its section line stays unfilled (bold, gold icon)
    "html body .adm nav.asidebar a.atop.agrp.on{background:transparent!important;color:#14213D!important;font-weight:800;box-shadow:none!important}html body .adm nav.asidebar a.atop.agrp.on:hover{background:rgba(20,33,61,.05)!important}"+
    "html body .adm nav.asidebar a.atop.agrp.on .aicon{color:#C4881F!important}html.adm-dark body .adm nav.asidebar a.atop.agrp.on{color:#fff!important}html.adm-dark body .adm nav.asidebar a.atop.agrp.on:hover{background:rgba(255,255,255,.05)!important}html.adm-dark body .adm nav.asidebar a.atop.agrp.on .aicon{color:#E0B35A!important}"+
    // the drafts' bulk bar: shown only once a draft is ticked, in the page's own colours (it turned the whole block gold)
    "html body .adm .ikbulk.on,html.adm-dark body .adm .ikbulk.on{background:var(--page)!important}@media (min-width:701px){html body .adm .ikbulk.on{position:sticky;top:var(--ikbulk-top,0px);z-index:6;box-shadow:0 6px 12px -10px rgba(0,0,0,.35)}}"+
    ".adm .ikbulk0{display:flex;align-items:center;gap:12px;padding:8px 20px;border-bottom:1px solid var(--line);font-size:13px}.adm .ikbulk0 .xcheck{margin:0}"+
    ".adm .ikfilters .ab .ikfn{display:inline-block;min-width:18px;margin-inline-start:6px;padding:0 6px;border-radius:999px;background:rgba(127,127,127,.16);font-size:11.5px;line-height:18px;text-align:center}"+
    // chats: solid bubbles (the bot's was a dashed empty-looking frame), green unread count, taller thread on desktop
    "html body .adm .ikc-msg.ikc-bot{border:0!important;background:rgba(59,130,246,.12)!important}html.adm-dark body .adm .ikc-msg.ikc-bot{background:rgba(140,170,235,.14)!important}"+
    "html body .adm .ikc-row .abadge2{background:#25D366!important;color:#fff!important;border-radius:999px;min-width:20px;height:20px;padding:0 6px;display:inline-flex;align-items:center;justify-content:center;font-size:11.5px;font-weight:700;line-height:1;flex:none}"+
    "@media (min-width:701px){.adm .ikc-msgs{max-height:calc(100vh - 330px)!important;min-height:300px}}"+
    // phone: an open chat takes the whole screen like WhatsApp (back arrow, messages, reply box at the bottom)
    "@media (max-width:700px){html body .adm .ikchat.has-sel .ikc-thread{position:fixed;inset:0;z-index:950;margin:0;background:#fff;display:flex;flex-direction:column;gap:8px;padding:calc(var(--safe-area-inset-top,0px) + 10px) 12px calc(var(--safe-area-inset-bottom,0px) + 10px)}"+
    "html.adm-dark body .adm .ikchat.has-sel .ikc-thread{background:rgb(24,30,42)}"+
    ".adm .ikchat.has-sel .ikc-msgs{max-height:none!important;flex:1 1 auto;min-height:0}"+
    ".adm .ikchat.has-sel .ikc-head{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;column-gap:10px;row-gap:0;align-items:center;flex:none}"+
    ".adm .ikchat.has-sel .ikc-head>.ikc-back{grid-row:1/3;grid-column:1}.adm .ikchat.has-sel .ikc-head>b{grid-column:2;grid-row:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"+
    ".adm .ikchat.has-sel .ikc-head>.hintx{grid-column:2;grid-row:2;font-size:12px}.adm .ikchat.has-sel .ikc-head>.st{grid-column:3;grid-row:1/3}"+
    ".adm .ikchat.has-sel .ikc-head>[data-ikchathold]{grid-column:4;grid-row:1/3;margin:0!important;white-space:nowrap}"+
    ".adm .ikchat.has-sel .ikc-reply{flex:none}.adm .ikchat.has-sel .ikc-reply textarea{resize:none;max-height:120px}.adm .ikchat.has-sel .ikc-rhint{flex:none;font-size:11.5px;margin:0}"+
    // phone: the page description shows its first line; a tap opens the rest
    ".adm .apage-h p{display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden;cursor:pointer}.adm .apage-h p.open{display:block;-webkit-line-clamp:unset}}"+
    ".adm .ikdup{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:4px;color:#B45309;font-weight:700;font-size:12.5px}html.adm-dark .adm .ikdup{color:#F5B454}.adm .ikdup .ab{height:26px;padding:0 10px;font-size:12px}";
  document.head.appendChild(st) }
// night mode (owner, 2026-10-16): "dark" / "light" / "" = follow the phone or computer
function admTheme(){ try{ return localStorage.getItem("bk_adm_theme")||"" }catch(e){ return "" } }
function admIsDark(){ var t0=admTheme(); if(t0) return t0==="dark"; try{ return !!(window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches) }catch(e){ return false } }
function admApplyTheme(){ try{ document.documentElement.classList.toggle("adm-dark", typeof VIEW!=="undefined" && VIEW==="admin" && !!ADM.token && admIsDark()) }catch(e){} }   // the sign-in screen is the public site's, so it stays light
// a section opens on a page that keeps the side menu visible: the Studio pages fill the screen and hid the section's other
// pages (owner, 2026-10-23: «الموقع» opened the Studio straight away, so «الشروحات» could not be found) — they open from the menu
function admResolveTab(k){ if(/^bkh_/.test(k)){ var bt=bkhCardTabs(k.slice(4)), bl=(ADM._bkhLast||{})[k.slice(4)]; return bl&&bt.indexOf(bl)>-1?bl:(bt[0]||"bookhub") }
  if(ADM_GROUP_ALIAS[k]) k=ADM_GROUP_ALIAS[k]; if(!ADM_GROUPS[k]) return k; var all=ADM_GROUPS[k].filter(canTab), studio=(typeof HS_TABS!=="undefined")?HS_TABS:{};
  var plain=all.filter(function(t){ return !studio[t] })[0];
  var last=(ADM._sub||{})[k]; if(last&&canTab(last)&&(!studio[last]||!plain)) return last; return plain||all[0]||k }
function canTab(k){ if(k==="bookhub") return BKH_TABS.some(canTab); if(/^bkh_/.test(String(k))) return bkhCardTabs(k.slice(4)).length>0;
  if(ADM_GROUP_ALIAS[k]) k=ADM_GROUP_ALIAS[k]; if(ADM_GROUPS[k]) return ADM_GROUPS[k].some(canTab); var p=TAB_PERM[k]; if(p===undefined) return can(k); if(p==="super") return !!ADM.isSuper; if(Array.isArray(p)) return p.some(can); return can(p) }
// ── panel search: tabs + the features inside them (buttons, cards, settings) with the words people use for them ──
function admNorm(s){ return String(s||"").toLowerCase().replace(/[\u064B-\u0652\u0670\u0640]/g,"").replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي").replace(/\s+/g," ").trim() }
var ADM_FEATURES=[
 {tab:"social", k:"روج ترويج promo promote share منشور فيسبوك نص جاهز صورة إعلان reel ريل جدولة مستحق مجموعة", l:{ar:"الترويج الاجتماعي (نص ومعاينة وصورة وريل وجدولة)",en:"Social promote (text, preview, image, reel and scheduling)",de:"Social-Media-Werbung (Text, Vorschau, Bild, Reel, Planung)"}, w:{ar:"التسويق ← الترويج الاجتماعي، أو من أي إعلان حيّ ← زر «روّج»",en:"Marketing → Social promote, or from any live listing → “Promote”",de:"Marketing → Social-Media-Werbung, oder bei einer Anzeige → „Bewerben“"}},
 {tab:"featured", k:"تمييز مميز featured feature star نجمة", l:{ar:"تمييز إعلان / الإعلانات المميزة",en:"Feature a listing / featured listings",de:"Inserat hervorheben"}, w:{ar:"التسويق ← الترويج ← المميزة",en:"Marketing → Promotions → Featured",de:"Marketing → Hervorgehoben"}},
 {tab:"outreach", k:"مكاتب مستهدفة outreach pipeline واتساب رسالة نموذجية متابعة", l:{ar:"دفتر المكاتب المستهدفة (متابعة المكاتب)",en:"Agency outreach tracker",de:"Büro-Akquise"}, w:{ar:"التسويق ← المكاتب المستهدفة",en:"Marketing → Agency outreach",de:"Marketing → Büro-Akquise"}},
 {tab:"dashboard", k:"الزوار الآن زوار visitors now online متصلين رابط تتبع src", l:{ar:"الزوار الآن وروابط التتبّع",en:"Visitors now and campaign links",de:"Besucher jetzt und Kampagnenlinks"}, w:{ar:"نظرة عامة ← الرئيسية (البطاقات)",en:"Overview → Dashboard cards",de:"Übersicht → Dashboard"}},
 {tab:"mainpage", k:"خلفية رسم دمشق sketch background جوال فيديو صورة الخلفية", l:{ar:"نوع الخلفية والرسم (كمبيوتر/جوال)",en:"Hero background and drawing (desktop/phone)",de:"Hintergrund und Zeichnung"}, w:{ar:"الصفحة الرئيسية ← الخلفية والرسم",en:"Home page → Background and drawing",de:"Startseite → Hintergrund"}},
 {tab:"mainpage", k:"تأخير العنوان headline delay افتتاح opening حركة motion مؤشر cursor", l:{ar:"الحركة: مشهد الافتتاح وتأخير العنوان",en:"Motion: opening scene and headline delay",de:"Bewegung: Eröffnung und Verzögerung"}, w:{ar:"الصفحة الرئيسية ← الحركة والمسافات",en:"Home page → Motion and spacing",de:"Startseite → Bewegung und Abstände"}},
 {tab:"mainpage", k:"وميض ذهبي glow shine شريط البحث الذكي ai bar سرعة", l:{ar:"الوميض الذهبي وسرعته (شريط البحث والشريط الذكي)",en:"Golden shine and its speed (search bar, AI bar)",de:"Goldglanz und Geschwindigkeit"}, w:{ar:"الصفحة الرئيسية ← شريط البحث",en:"Home page → Search bar",de:"Startseite → Suchleiste"}},
 {tab:"mainpage", k:"مربعات إعلانية squares موضع الصف رأسي ارتفاع حجم المربع", l:{ar:"المربعات الإعلانية: الحجم وموضع الصف",en:"Ad squares: size and row position",de:"Werbekacheln: Größe und Position"}, w:{ar:"الصفحة الرئيسية ← المربعات الإعلانية",en:"Home page → Ad squares",de:"Startseite → Werbekacheln"}},
 {tab:"mainpage", k:"الأكثر مشاهدة most viewed popular عن عقارات سوريا نص تعريفي about seo ترتيب الأقسام sections order", l:{ar:"أقسام الرئيسية: الأكثر مشاهدة، عن عقارات سوريا، الترتيب",en:"Home sections: most viewed, about, ordering",de:"Startseiten-Abschnitte"}, w:{ar:"الصفحة الرئيسية ← قائمة الأقسام (الأسهم للترتيب، العين للإخفاء)",en:"Home page → sections list (arrows reorder, eye hides)",de:"Startseite → Abschnitte"}},
 {tab:"mainpage", k:"شعار logo حجم الشعار هيدر header", l:{ar:"الشعار في الهيدر (الشكل والحجم)",en:"Header logo (variant and size)",de:"Logo im Header"}, w:{ar:"الصفحة الرئيسية ← الحركة والمسافات ← الشعار",en:"Home page → Motion and spacing → Logo",de:"Startseite → Logo"}},
 {tab:"settings", k:"صيانة maintenance إغلاق الموقع قانوني شروط خصوصية terms privacy", l:{ar:"وضع الصيانة والنصوص القانونية",en:"Maintenance mode and legal texts",de:"Wartungsmodus und Rechtstexte"}, w:{ar:"الإعدادات ← عام",en:"Settings → General",de:"Einstellungen → Allgemein"}},
 {tab:"settings", k:"تحقق verification واتساب تيليغرام بريد otp رمز قنوات", l:{ar:"قنوات التحقق (واتساب / تيليغرام / بريد) لكل دولة",en:"Verification channels (WhatsApp / Telegram / email) per country",de:"Verifizierungskanäle"}, w:{ar:"الإعدادات ← عام ← التحقق",en:"Settings → General → Verification",de:"Einstellungen → Allgemein"}},
 {tab:"house", k:"حسابات تجريبية test accounts اختبار", l:{ar:"الحسابات التجريبية (للاختبار الآمن)",en:"Test accounts (safe testing)",de:"Testkonten"}, w:{ar:"النظام ← حسابات تجريبية",en:"System → Test accounts",de:"System → Testkonten"}},
 {tab:"campaigns", k:"حملات رسائل تسويق جماعي contacts دفتر العناوين newsletter إشعار إعلان جديد", l:{ar:"الحملات ودفتر جهات الاتصال",en:"Campaigns and the contacts notebook",de:"Kampagnen und Kontakte"}, w:{ar:"التسويق ← الحملات",en:"Marketing → Campaigns",de:"Marketing → Kampagnen"}},
 {tab:"intake", k:"بوت واتساب intake استقبال إعلانات رسائل واردة مراجعة", l:{ar:"إعلانات البوت الواردة (واتساب/تيليغرام) ومراجعتها",en:"Bot intake (WhatsApp/Telegram) and review",de:"Bot-Eingang"}, w:{ar:"الإعلانات ← الوارد",en:"Listings → Intake",de:"Inserate → Eingang"}},
 {tab:"photos", k:"صور وسائط media storage مساحة حذف صور", l:{ar:"مكتبة الوسائط والمساحة",en:"Media library and storage",de:"Medien und Speicher"}, w:{ar:"الإعلانات ← مكتبة الوسائط",en:"Listings → Media",de:"Inserate → Medien"}},
 {tab:"geo", k:"مناطق محافظات geo areas governorates خريطة إحداثيات", l:{ar:"المحافظات والمناطق",en:"Governorates and areas",de:"Gouvernements und Gebiete"}, w:{ar:"الإعدادات ← المناطق",en:"Settings → Areas",de:"Einstellungen → Gebiete"}},
 {tab:"design", k:"تصميم بطاقات ألوان خط design cards fonts", l:{ar:"تصميم البطاقات والخطوط",en:"Card design and fonts",de:"Kartendesign"}, w:{ar:"الموقع ← التصميم",en:"Website → Design",de:"Website → Design"}},
 {tab:"contact", k:"تواصل social فيسبوك إنستغرام رقم الهاتف بريد الموقع", l:{ar:"صفحة التواصل والروابط الاجتماعية",en:"Contact page and social links",de:"Kontakt und Social Links"}, w:{ar:"الموقع ← التواصل",en:"Website → Contact",de:"Website → Kontakt"}},
 {tab:"banners", k:"بانر banners لافتات", l:{ar:"البانرات",en:"Banners",de:"Banner"}, w:{ar:"التسويق ← الترويج ← البانرات",en:"Marketing → Promotions → Banners",de:"Marketing → Banner"}},
 {tab:"ads", k:"مربعات إعلانية مدفوعة ad slots رعاية sponsor", l:{ar:"المربعات الإعلانية (الإدارة والمحتوى)",en:"Ad squares (content and sponsors)",de:"Werbekacheln (Inhalt)"}, w:{ar:"التسويق ← الترويج ← المربعات",en:"Marketing → Promotions → Ad squares",de:"Marketing → Kacheln"}},
 {tab:"admins", k:"مشرفين صلاحيات admins permissions", l:{ar:"المشرفون والصلاحيات",en:"Admins and permissions",de:"Admins und Rechte"}, w:{ar:"النظام ← المشرفون",en:"System → Admins",de:"System → Admins"}},
 {tab:"users", k:"أعضاء مستخدمين إخفاء الرقم hide phone توثيق عضو حظر", l:{ar:"الأعضاء: توثيق، إخفاء الرقم، حظر",en:"Members: verify, hide phone, block",de:"Mitglieder"}, w:{ar:"الأعضاء ← المستخدمون",en:"People → Users",de:"Mitglieder → Nutzer"}},
 {tab:"stats", k:"إحصائيات زوار statistics analytics مصادر", l:{ar:"زوّار وإحصائيات",en:"Visitors and statistics",de:"Besucher und Statistik"}, w:{ar:"نظرة عامة ← زوّار وإحصائيات",en:"Overview → Visitors",de:"Übersicht → Besucher"}}
];
function admNavIndex(NAV,SUB){
  var idx=[]; var li=L==="de"?"de":L==="en"?"en":"ar";
  NAV.forEach(function(g){ g.items.forEach(function(it){ if(!it[4]) return; var d=GX_T["desc_"+it[0]]?GX("desc_"+it[0]):""; idx.push({tab:it[0], kind:"page", label:it[1], where:g.g, text:admNorm(it[1]+" "+g.g+" "+d+" "+it[0])}) }) });
  Object.keys(SUB).forEach(function(k){ if(!canTab(k)) return; var gk=admGroupOf(k), gl=""; NAV.forEach(function(g){ g.items.forEach(function(it){ if(it[0]===gk) gl=g.g+" › "+it[1] }) }); var d=GX_T["desc_"+k]?GX("desc_"+k):""; idx.push({tab:k, kind:"page", label:SUB[k][0], where:gl, text:admNorm(SUB[k][0]+" "+gl+" "+d+" "+k)}) });
  ADM_FEATURES.forEach(function(f){ if(!canTab(f.tab)) return; idx.push({tab:f.tab, label:f.l[li]||f.l.en, where:f.w[li]||f.w.en, hint:f.w[li]||f.w.en, text:admNorm(f.k+" "+(f.l.ar||"")+" "+(f.l.en||"")+" "+(f.w.ar||"")+" "+(f.w.en||""))}) });
  return idx;
}
// the data part of the header search (bk_admin_search): one line per listing / member / office / request / bot draft,
// each opening where it is managed
function admDataHits(r){
  var out=[], tn=function(k){ return D.TYPES[k]?D.TYPES[k][li()]:(k||"") }, after=function(fn){ setTimeout(fn,60) };
  (r.listings||[]).forEach(function(l){ out.push({grp:GX("aSrchListings"), label:(l.ref||"#"+l.id)+" · "+tn(l.property_type)+" "+(l.deal==="rent"?GX("lfForRent"):GX("lfForSale"))+((l.area||l.gov)?" · "+(l.area||l.gov):""),
    where:[admStLabel(l.status), l.owner||"", l.price_usd?"$"+(+l.price_usd).toLocaleString("en"):""].filter(Boolean).join(" · "),
    go:function(){ ADM.lf=Object.assign({q:"",status:"",gov:"",type:"",who:"",src:"",sort:"new",view:""},{q:l.ref||String(l.id)}); ADM.lstatus=""; ADM.lopen=l.id; admGo("listings") } }) });
  (r.users||[]).forEach(function(u){ out.push({grp:GX("aSrchUsers"), label:(u.name||u.phone||"")+(u.member_no?" · "+u.member_no:""),
    where:[u.phone||"", GX("aSrchListingsN").replace("{n}",u.listings||0), u.requests?GX("uReqN").replace("{n}",u.requests):"", u.blocked?GX("uBlocked"):""].filter(Boolean).join(" · "),
    go:function(){ ADM.userOpen=u.id; admGo("users"); after(function(){ var el=$("#aqU"); if(el){ el.value=u.phone||u.name||""; if(el.oninput) el.oninput() } }) } }) });
  (r.agencies||[]).forEach(function(a){ out.push({grp:GX("aSrchAgencies"), label:a.name||"", where:[a.phone||"", a.status&&a.status!=="approved"?admStLabel(a.status):""].filter(Boolean).join(" · "),
    go:function(){ ADM.agQ=a.name||""; admGo("agencies_adm") } }) });
  (r.requests||[]).forEach(function(w){ out.push({grp:GX("aSrchRequests"), label:(w.ref||"#"+w.id)+(w.title?" · "+w.title:""), where:[(w.deal==="rent"?GX("wRent"):GX("wBuy")), w.gov_name?gN(w.gov_name):"", (GX("w_st_"+w.status)!=="w_st_"+w.status?GX("w_st_"+w.status):w.status)].filter(Boolean).join(" · "),
    go:function(){ admGo("wanted_adm"); var tries=0, find=function(){ var b=document.querySelector('[data-wadedit="'+w.id+'"]'); if(b){ var row=b.closest(".erow"); if(row){ row.scrollIntoView({block:"center"}); row.classList.add("aflash"); setTimeout(function(){ row.classList.remove("aflash") },2200) } } else if(++tries<30) setTimeout(find,100) }; after(find) } }) });
  (r.drafts||[]).forEach(function(d){ out.push({grp:GX("aSrchDrafts"), label:"#"+d.id+(d.sender_name?" · "+d.sender_name:""), where:[d.source, d.status, d.text||""].filter(Boolean).join(" · "),
    go:function(){ ADM.ikFilter=d.status==="published"?"published":d.status==="cancelled"?"cancelled":"all"; ADM.ikOpen=String(d.id); admGo("intake") } }) });
  return out;
}
// ── forgiving panel search (owner, 2026-11-07: "find settings even if the name is not written exactly") ──
// words in any order, «ال/و/ب/ل» prefixes, Arabic digits, one or two wrong letters, a word still being typed;
// with three or more words one may miss. Every label on the settings pages is in the index too, not only page names.
function admFzN(s){ return admNorm(String(s||"").replace(/[٠-٩]/g,function(c){ return c.charCodeAt(0)-1632 }).replace(/[۰-۹]/g,function(c){ return c.charCodeAt(0)-1776 })).replace(/[·›←→\/,()\-:«»"'.|؟?!*،]+/g," ").replace(/\s+/g," ").trim() }
function admFzStrip(w){ var s=w.replace(/^(وال|بال|فال|كال|لل|ال)/,""); return s.length>=2?s:w }
function admFzWords(s){ return admFzN(s).split(" ").filter(Boolean).map(admFzStrip) }
function admFzLev(a,b,lim){ if(Math.abs(a.length-b.length)>lim) return lim+1; var p=[],i,j; for(j=0;j<=b.length;j++) p[j]=j;
  for(i=1;i<=a.length;i++){ var c=[i], best=i; for(j=1;j<=b.length;j++){ c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1)); if(c[j]<best) best=c[j] } if(best>lim) return lim+1; p=c } return p[b.length] }
function admFzWord(w, words, text){
  if(words.indexOf(w)>-1) return 4;
  if(text.indexOf(w)>-1) return 3;                                                   // part of a word, or a word being typed
  if(w.length<4) return 0;
  var lim=w.length>=9?2:1, best=0;
  words.forEach(function(tw){ if(best>=2) return;
    if(tw.length>=3 && admFzLev(w,tw,lim)<=lim) best=2;                            // a wrong / missing / extra letter
    else if(tw.length>w.length && admFzLev(w,tw.slice(0,w.length),1)<=1) best=1.5 }); // a slip while typing the start of a word
  return best }
function admFzScore(h, qw, qn){
  if(!h._w){ h._w=admFzWords(h.text||""); h._t=" "+h._w.join(" ")+" " }
  var got=0, sum=0, loose=false; qw.forEach(function(w){ var s=admFzWord(w,h._w,h._t); if(s>0){ got++; sum+=s; if(s<3) loose=true } else loose=true });
  if(got<qw.length && !(qw.length>=3 && got>=qw.length-1)) return 0;
  h._loose=loose; return sum + (admFzN(h.label).indexOf(qn)>-1?3:0) + (h.kind==="page"?1:0) }
function admNavHits(q){ var qn=admFzN(q), qw=admFzWords(q); if(!qw.length) return [];
  var pool=(ADM._navIndex||[]).concat(admSetIndex());
  var hits=pool.map(function(h){ return {h:h, s:admFzScore(h,qw,qn)} }).filter(function(x){ return x.s>0 });
  // close guesses (a wrong letter, a missing word) only show when nothing matches as typed
  if(hits.some(function(x){ return !x.h._loose })) hits=hits.filter(function(x){ return !x.h._loose });
  return hits.sort(function(a,b){ return b.s-a.s }).slice(0,12).map(function(x){ return x.h }) }
// the settings labels: the plain settings pages are read once per session from the panel's own page builder (nothing is
// sent and nothing is saved while reading); the site-editor pages add their labels the first time they are opened
var ADM_SET_TABS=["settings","countries","maps","types","intake_cfg","storage","danger","promopage","featured"];
var ADM_SET_SEL="h3,h4,label,legend,summary,.xcheck>span,.hs-l,.hs-h";
function admSetLabels(root, tab, where, out, seen){
  [].forEach.call(root.querySelectorAll(ADM_SET_SEL),function(el){
    var tx=(el.textContent||"").replace(/\s+/g," ").replace(/[\s*:：]+$/,"").trim();
    if(tx.length<3 || tx.length>70 || /^[\d\s.,$%+\-]+$/.test(tx)) return;
    var b=el.closest(".blk"), h=b&&b.querySelector("h3"), sec=h&&h!==el?(h.textContent||"").replace(/\s+/g," ").trim().slice(0,40):"";
    var key=tab+"|"+admFzN(tx); if(seen[key]) return; seen[key]=1;
    out.push({tab:tab, kind:"set", label:tx, find:admFzN(tx), where:where+(sec?" › "+sec:""), text:tx+" "+sec+" "+where}) }) }
function admSetIndex(){
  if(!ADM.data) return [];
  if(!ADM._setIdx || ADM._setIdxL!==L){ ADM._setIdx=admSetCrawl(); ADM._setIdxL=L }
  var vis=ADM._setVisit||{}, extra=[]; Object.keys(vis).forEach(function(k){ if(canTab(k)) extra=extra.concat(vis[k]) });
  return ADM._setIdx.filter(function(e){ return !vis[e.tab] }).concat(extra) }
function admSetCrawl(){
  var out=[], seen={}, keep={}, k0, subKeep=JSON.stringify(ADM._sub||{}), never=function(){ return new Promise(function(){}) };
  var o={rpc:window.rpc, render:window.render, fetch:window.fetch, db:window.DB&&window.DB.rpc};
  for(k0 in ADM) keep[k0]=ADM[k0];
  try{
    window.rpc=never; window.render=function(){}; window.fetch=never; if(window.DB) window.DB.rpc=never;
    ADM_SET_TABS.forEach(function(k){ if(!canTab(k)) return; var html="";
      try{ ADM.tab=k; html=adminView() }catch(e){ return }
      var doc=new DOMParser().parseFromString(html,"text/html"), main=doc.querySelector(".acontent"); if(!main) return;
      var h1=main.querySelector(".apage-h h1"), cr=main.querySelector(".apage-crumb"), pg=((cr?cr.textContent.trim()+" › ":"")+(h1?h1.textContent.trim():k)).replace(/^ › /,"");
      [].forEach.call(main.querySelectorAll(".apage-h"),function(x){ x.remove() });
      admSetLabels(main, k, pg, out, seen) });
  }catch(e){}
  finally{
    for(k0 in ADM) if(!(k0 in keep)) delete ADM[k0];
    for(k0 in keep) ADM[k0]=keep[k0];
    try{ ADM._sub=JSON.parse(subKeep) }catch(e){}
    window.rpc=o.rpc; window.render=o.render; window.fetch=o.fetch; if(window.DB) window.DB.rpc=o.db;
    try{ sessionStorage.setItem("bk_adm_tab",ADM.tab) }catch(e){} }   // adminView() saved each page it drew as the one to reopen
  return out }
// the search box is focused: load (read only) what the general settings page needs, the same call that page makes, so its
// labels are searchable before it was ever opened; the index is read again when it arrives (other pages: once visited)
function admSetWarm(){ if(ADM._setWarm || !ADM.token) return; ADM._setWarm=true;
  if(canTab("settings") && !ADM._settingsLoaded){ ADM._settingsLoaded=true;
    var done=function(v){ ADM.settings=v; delete ADM._setIdx; if(ADM.tab==="settings") render() };
    rpc("bk_admin_get_settings",{p_token:ADM.token}).then(function(r){ done(r||{require_approval:true}) }).catch(function(e){ done({require_approval:true,_error:e.message||"error"}) }) } }
// after a page is drawn: its labels join the index (the site editor's pages are not read in advance)
function admSetVisit(){ var main=$(".acontent"); if(!main || !ADM.tab || (ADM_SET_TABS.indexOf(ADM.tab)<0 && !HS_TABS[ADM.tab])) return;
  var h1=main.querySelector(".apage-h h1"), out=[]; admSetLabels(main, ADM.tab, h1?h1.textContent.trim():ADM.tab, out, {});
  ADM._setVisit=ADM._setVisit||{}; ADM._setVisit[ADM.tab]=out }
// a picked setting: open its page, unfold its card, bring the label into view and light it up
function admSetFind(h, tries){ var main=$(".acontent"); tries=tries||0;
  var el=main && [].filter.call(main.querySelectorAll(ADM_SET_SEL),function(x){ return admFzN((x.textContent||"").replace(/[\s*:：]+$/,"")) === h.find })[0];
  if(!el){ if(tries<25) setTimeout(function(){ admSetFind(h, tries+1) },120); return }
  var b=el.closest(".blk.folded"); if(b){ b.classList.remove("folded");
    var blks=[].slice.call(main.querySelectorAll(".blk.afoldable")), i=blks.indexOf(b), key="bk_adm_fold_"+ADM.tab;   // admSectionize's numbering
    if(i>-1){ try{ var folds=JSON.parse(localStorage.getItem(key)||"{}")||{}; folds[i]=0; localStorage.setItem(key,JSON.stringify(folds)) }catch(e){} } }
  var tgt=el.closest(".fl,.xcheck,.blk>h3")||el; tgt.scrollIntoView({block:"center",behavior:"smooth"});
  tgt.classList.add("aset-flash"); setTimeout(function(){ tgt.classList.remove("aset-flash") },2600) }
// 2026-12-02: "1 month" … "12 months (1 year)" in the panel language (listing duration setting)
function expMonthsLabel(n){ n=+n||2;
  if(L==="ar") return (n===1?"شهر واحد":n===2?"شهران":n<=10?n+" أشهر":n+" شهراً")+(n===12?" (سنة)":"");
  if(L==="de") return n+(n===1?" Monat":" Monate")+(n===12?" (1 Jahr)":"");
  return n+(n===1?" month":" months")+(n===12?" (1 year)":"") }
function admGo(tab,force){ if(!tab) return; if(!canTab(tab)){ admToast(GX("noPermTab"),"bad"); return } tab=admResolveTab(tab); if(!force && tab!==ADM.tab && admDirty()){ admAsk(GX("hsDiscardConfirm"),{danger:true}).then(function(y){ if(y) admGo(tab,true) }); return } if(tab!==ADM.tab) ADM._show={}; ADM.tab=tab; window._admMobileDetail=false; render(); try{ window.scrollTo(0,0) }catch(e){} }
// "راسل": one direct message to one person on WhatsApp / Telegram / email, from the users list or the contacts list
// "المكتب": create or edit a member's agency page from the panel (name, contacts, coverage, specialties, logo)
async function admAgencyEdit(o){
  var old=$("#admDm"); if(old) old.remove();
  var ov=document.createElement("div"); ov.className="admdm-ov"; ov.id="admDm";
  ov.innerHTML='<div class="admdm admdm-wide"><div class="admdm-h"><b>'+GX("agEditT")+(o.name?' · '+esc(o.name):'')+'</b><button type="button" class="admdm-x" aria-label="×">×</button></div><div class="admdm-b"><div class="done2"><b>'+t("loading")+'</b></div></div></div>';
  document.body.appendChild(ov);
  // a form this long never closes on a stray click outside it; only the × does, and it asks first when something was typed
  var close=function(){ ov.remove() };
  var dirty=function(){ var n=$("#agName"); return !!(n && (n.value.trim() || $("#agDesc").value.trim() || $$("#admDm .ag-pills .on").length)) && !a.id };
  ov.querySelector(".admdm-x").onclick=async function(){ if(dirty() && !(await admAsk(GX("dlgDiscardQ")))) return; close() };
  var body=ov.querySelector(".admdm-b"), uid=o.user_id||"", a={}, logoUrl=null, tkM="m";   // tkM: this window's number-name state (TTL)
  var members=((ADM.data&&ADM.data.users)||[]).filter(function(u){ return u.role!=="admin" });
  var load=async function(){ if(!uid){ a={}; return } var r=await DB.rpc("bk_admin_agency_get",{p_token:ADM.token,p_user:uid}); a=(r&&r.data)||{}; if(r&&r.error) throw r.error; logoUrl=a.avatar_url||null; window.ADMXP=typeof xpToRows==="function"?xpToRows(a.extra_phones):[]; tkM="m"+uid+"-"+Date.now() };
  var draw=function(){
    var govs=Object.keys(D.GEO), selG=a.gov_names||[], selA=a.area_names||[], specs=a.specialties||[];
    var areaOpts=selG.reduce(function(acc,g){ return acc.concat((D.GEO[g]||[]).map(function(x){ return [g,x] })) },[]);
    var logo=logoUrl||(uid?(members.filter(function(u){ return u.id===uid })[0]||{}).avatar_url:null);
    body.innerHTML=(uid?'':'<div class="fl"><label>'+GX("agPickMember")+'</label><input id="agmUserQ" type="search" dir="auto" class="agq" placeholder="'+esc(GX("agPickSearch"))+'" autocomplete="off" data-allow-autofill>'+
      '<div id="agmUList" style="display:flex;flex-direction:column;gap:4px;margin-top:8px;max-height:52vh;overflow:auto"></div></div>')+
      (uid?'<div class="hintx" style="margin-bottom:8px">'+(a.id?GX("agEditExisting").replace("{s}",GX("st_"+(a.status||"pending"))):GX("agEditNew"))+'</div>'+
      '<div class="aclogo">'+avatar(logo,a.name||o.name||"?",64,"big")+'<div class="aclogo-t"><b>'+GX("accLogo")+'</b><div class="aclogo-b"><button type="button" class="ab" id="agmLogoPick">'+t("uploadPhoto")+'</button><input type="file" id="agmLogoFile" accept="image/*" hidden><span class="hintx" id="agmLogoMsg"></span></div></div></div>'+
      // 2026-12-16 the numbers side by side, each with its name (الإدارة / المبيعات / أخرى); name + email above
      '<div class="row"><div class="fl"><label class="req">'+GX("f_agName")+'</label><input id="agName" data-allow-autofill value="'+escOnce(a.name||"")+'"></div><div class="fl"><label>'+GX("f_agEmail")+'</label><input id="agEmail" class="ltr" data-allow-autofill value="'+escOnce(a.email||"")+'"></div></div>'+
      '<div class="row"><div class="fl"><label>'+GX("f_agPhone")+'</label><input id="agPhone" class="ltr" data-allow-autofill value="'+escOnce(a.phone||"")+'">'+(typeof ttlHtml==="function"?ttlHtml("agPhoneT",ttlGet("agPhoneT",unesc(a.phone_title||""),tkM)):'')+'</div><div class="fl"><label>'+GX("f_agWa")+'</label><input id="agWa" class="ltr" data-allow-autofill value="'+escOnce(a.whatsapp||"")+'">'+(typeof ttlHtml==="function"?ttlHtml("agWaT",ttlGet("agWaT",unesc(a.whatsapp_title||""),tkM)):'')+'</div></div>'+
      (typeof xpBoxHtml==="function"?'<div class="fl"><label>'+GX("xpAgL")+'</label>'+xpBoxHtml("m")+'</div>':'')+
      '<div class="row"><div class="fl"><label>'+GX("f_agWeb")+'</label><input id="agWeb" class="ltr" data-allow-autofill value="'+escOnce(a.website||"")+'" placeholder="https://"></div><div class="fl"><label>'+GX("f_agAddress")+'</label><input id="agAddress" data-allow-autofill value="'+escOnce(a.address||"")+'"></div></div>'+
      (typeof socFieldsHtml==="function"?socFieldsHtml(a):'')+   // 2026-12-15: Facebook / Instagram, same box as the agency's own form
      '<div class="fl"><label>'+GX("f_agDesc")+'</label><textarea id="agDesc" maxlength="2000" rows="6" data-allow-autofill>'+escOnce(a.description||"")+'</textarea></div>'+
      '<div class="fl"><label>'+GX("agContactPersonL")+'</label><input id="agContact" data-allow-autofill value="'+escOnce(a.contact_person||"")+'" placeholder="'+esc(GX("agContactPersonPH"))+'"></div>'+
      '<div class="fl"><label>'+GX("f_agSpecs")+'</label><div class="ag-pills sel" id="agSpecs">'+AG_SPECS.map(function(k){ return '<button type="button" class="'+(specs.indexOf(k)>-1?"on":"")+'" data-agspec="'+k+'">'+agSpecLabel(k)+'</button>' }).join("")+'</div></div>'+
      '<div class="fl"><label>'+GX("f_agGovs")+'</label><div class="ag-pills sel" id="agGovs">'+govs.map(function(g){ return '<button type="button" class="'+(selG.indexOf(g)>-1?"on":"")+'" data-aggov="'+esc(g)+'">'+gN(g)+'</button>' }).join("")+'</div></div>'+
      (areaOpts.length?'<div class="fl"><label>'+GX("f_agAreas")+' <small style="color:var(--grey)">(<span id="agmAreaN">'+selA.length+'</span>)</small></label><input id="agmAreaQ" dir="auto" class="agq" placeholder="'+esc(GX("agAreaSearch"))+'" data-allow-autofill autocomplete="off"><div class="ag-pills sel wrap" id="agAreas">'+areaOpts.map(function(p){ return '<button type="button" class="'+(selA.indexOf(p[1])>-1?"on":"")+'" data-agarea2="'+esc(p[1])+'" data-gov="'+esc(p[0])+'">'+aN(p[1])+'</button>' }).join("")+'</div></div>':'')+
      '<div class="row"><div class="fl"><label>'+t("status")+'</label><select id="agmStatus">'+["approved","pending","hidden"].map(function(s){ return '<option value="'+s+'"'+((a.status||"approved")===s?' selected':'')+'>'+GX("st_"+s)+'</option>' }).join("")+'</select></div></div>'+
      '<div class="xactions"><button type="button" class="ab ok" id="agmSave">'+t("saveChanges")+'</button><span class="xmsg" id="agmMsg"></span></div>':'');
    if(typeof socWire==="function") socWire();
    if(typeof wireAllCCPickers==="function") wireAllCCPickers();   // the flag of the extra numbers
    // 2026-12-16 owner: "put a search field to find a user by name or phone number"
    if($("#agmUserQ")){ var nd=function(x){ return String(x||"").replace(/[٠-٩]/g,function(d){ return "٠١٢٣٤٥٦٧٨٩".indexOf(d) }).replace(/[۰-۹]/g,function(d){ return "۰۱۲۳۴۵۶۷۸۹".indexOf(d) }) };
      var uLabel=function(u){ return ((u.name||"")+" "+(u.family_name||"")).trim() };
      var uList=function(){ var raw=$("#agmUserQ").value, q=agNorm(nd(raw)), qd=nd(raw).replace(/\D/g,"").replace(/^0+/,""), box=$("#agmUList");
        var hit=members.filter(function(u){ if(!q) return true; var dg=String(u.phone||"").replace(/\D/g,"");
          return agNorm(uLabel(u)+" "+(u.member_no||"")).indexOf(q)>-1 || (qd.length>=3&&dg.indexOf(qd)>-1) });
        box.innerHTML=hit.slice(0,40).map(function(u){ return '<button type="button" class="ab" data-agmu="'+esc(u.id)+'" style="display:flex;justify-content:space-between;gap:10px;width:100%;text-align:start;padding:10px 12px">'+
            '<span>'+esc(uLabel(u)||"—")+' <small style="color:var(--grey)">'+esc(u.member_no||"")+'</small></span><span class="ltr" style="color:var(--grey)">'+esc(u.phone||"")+'</span></button>' }).join("")+
          (hit.length?(hit.length>40?'<div class="hintx">'+GX("agPickMore").replace("{n}",hit.length-40)+'</div>':''):'<div class="hintx">'+GX("agPickNone")+'</div>');
        $$("#agmUList [data-agmu]").forEach(function(b){ b.onclick=async function(){ var u=members.filter(function(x){ return String(x.id)===this.dataset.agmu },this)[0]||{}; uid=u.id; o.name=uLabel(u);
          try{ await load(); draw() }catch(e){ admToast(e.message||"error","bad") } } }) };
      $("#agmUserQ").oninput=uList; uList(); try{ $("#agmUserQ").focus() }catch(e){} }
    var countAreas=function(){ var n=$("#agmAreaN"); if(n) n.textContent=$$("#admDm [data-agarea2].on").length };
    $$("#admDm [data-agspec],#admDm [data-agarea2]").forEach(function(b){ b.onclick=function(){ this.classList.toggle("on"); countAreas() } });
    // type to filter the area pills (selected ones always stay visible); Enter picks the single remaining match
    if($("#agmAreaQ")) $("#agmAreaQ").oninput=function(){ var q=agNorm(this.value); $$("#admDm [data-agarea2]").forEach(function(b){ b.style.display=(!q||b.classList.contains("on")||agNorm(b.textContent).indexOf(q)>-1||agNorm(b.dataset.agarea2).indexOf(q)>-1)?"":"none" }) };
    if($("#agmAreaQ")) $("#agmAreaQ").onkeydown=function(e){ if(e.key!=="Enter") return; e.preventDefault(); var vis=$$("#admDm [data-agarea2]").filter(function(b){ return b.style.display!=="none"&&!b.classList.contains("on") }); if(vis.length===1){ vis[0].classList.add("on"); countAreas(); this.value=""; this.oninput() } };
    $$("#admDm [data-aggov]").forEach(function(b){ b.onclick=function(){ this.classList.toggle("on"); collect(); draw() } });
    if($("#agmLogoPick")) $("#agmLogoPick").onclick=function(){ $("#agmLogoFile").click() };
    if($("#agmLogoFile")) $("#agmLogoFile").onchange=async function(){ var f=(this.files||[])[0], m=$("#agmLogoMsg"); this.value=""; if(!f||!/^image\//.test(f.type)) return; m.textContent=t("uploading");
      try{ var raw=await readFile(f), sq=await shrink(raw,320,0.82), path="avatars/"+uid+"-"+Date.now()+".jpg"; var up=await storageUpload(path,sq,{contentType:"image/jpeg",upsert:false}); if(up.error) throw up.error;
        logoUrl=DB.storage.from("photos").getPublicUrl(path).data.publicUrl; a._newLogo=logoUrl; collect(); draw(); m.textContent="" }catch(e){ m.textContent=e.message||"error" } };
    if($("#agmSave")) $("#agmSave").onclick=async function(){ var m=$("#agmMsg"); collect(); if(!a.name){ m.style.color="var(--danger)"; m.textContent=GX("f_agName"); return }
      // the two links: sent only when the box is on screen; "" removes a link; a wrong one stops the save with the field's own message
      var socOn=!!$("#agFb")&&typeof socUrl==="function", fbU=socOn?socUrl("fb",a.facebook_url):"", igU=socOn?socUrl("ig",a.instagram_url):"", ttOn=socOn&&!!$("#agTt"), ttU=ttOn?socUrl("tt",a.tiktok_url):"";
      var socBad=socOn&&String(a.facebook_url||"").trim()&&!fbU?"agFb":socOn&&String(a.instagram_url||"").trim()&&!igU?"agIg":ttOn&&String(a.tiktok_url||"").trim()&&!ttU?"agTt":"";
      if(socBad){ m.style.color="var(--danger)"; m.textContent=GX(socBad+"Bad"); try{ $("#"+socBad).focus() }catch(e){} return }
      var axr=(typeof xpCollect==="function"&&$("#mXpBox"))?xpCollect("m"):null;
      if(axr&&axr.err){ m.style.color="var(--danger)"; m.textContent=axr.err; try{ $("#"+axr.bad).focus() }catch(e){} return }
      var ttOk=typeof ttlGet==="function"&&!!$("[data-ttl=agPhoneT]"), ptS=ttOk?ttlGet("agPhoneT",unesc(a.phone_title||""),tkM):"", wtS=ttOk?ttlGet("agWaT",unesc(a.whatsapp_title||""),tkM):"";
      if(ttOk&&ttlMissing([ptS,wtS])){ m.style.color="var(--danger)"; m.textContent=GX("ttNeed"); try{ $(ttlMissing([ptS])?"#agPhoneT":"#agWaT").focus() }catch(e){} return }
      this.disabled=true; m.style.color=""; m.textContent=t("saving");
      try{ var patch={name:a.name,description:a.description,phone:a.phone,whatsapp:a.whatsapp,email:a.email,website:a.website,address:a.address,gov_names:a.gov_names,area_names:a.area_names,specialties:a.specialties,status:a.status,contact_person:a.contact_person||""}; if(a._newLogo) patch.avatar_url=a._newLogo;
        if(socOn){ patch.facebook_url=fbU; patch.instagram_url=igU } if(ttOn) patch.tiktok_url=ttU; if(axr) patch.extra_phones=axr.list; if(ttOk){ patch.phone_title=ttlOut(ptS); patch.whatsapp_title=ttlOut(wtS) }
        var r=await DB.rpc("bk_admin_agency_save",{p_token:ADM.token,p_user:uid,p_patch:patch}); var d=(r&&r.data)||{}; if(r&&r.error) throw r.error; if(d.error) throw new Error(d.error==="noname"?GX("f_agName"):d.error==="badfb"?GX("agFbBad"):d.error==="badig"?GX("agIgBad"):d.error==="badtt"?GX("agTtBad"):d.error);
        admToast(GX("agSavedAdmin")); close(); ADM._agLoaded=false; AGENCIES=null; ADM_AG=null; ADM._agOwn=false; adminLoad() }
      catch(e){ this.disabled=false; m.style.color="var(--danger)"; m.textContent=e.message||"error" } };
  };
  var collect=function(){ if(!$("#agName")) return; a=Object.assign({},a,{name:$("#agName").value.trim(),phone:$("#agPhone").value.trim(),whatsapp:$("#agWa").value.trim(),email:$("#agEmail").value.trim(),website:$("#agWeb").value.trim(),address:$("#agAddress").value.trim(),description:$("#agDesc").value.trim(),contact_person:($("#agContact")||{}).value||"",
    facebook_url:$("#agFb")?$("#agFb").value.trim():unesc(a.facebook_url||""),instagram_url:$("#agIg")?$("#agIg").value.trim():unesc(a.instagram_url||""),tiktok_url:$("#agTt")?$("#agTt").value.trim():unesc(a.tiktok_url||""),
    specialties:$$("#admDm #agSpecs .on").map(function(b){ return b.dataset.agspec }),gov_names:$$("#admDm #agGovs .on").map(function(b){ return b.dataset.aggov }),area_names:$$("#admDm #agAreas .on").map(function(b){ return b.dataset.agarea2 }),status:($("#agmStatus")||{}).value||a.status}) };
  try{ await load(); draw() }catch(e){ body.innerHTML='<div class="done2" style="border-color:var(--danger)"><b>'+esc(e.message||"error")+'</b></div>' }
}
// "إضافة عضو": the admin creates a member (optionally with an approved agency page) without the verification code;
// a temporary password is generated here, shown once, and sent to the member on WhatsApp unless the box is unticked
function admAddMember(opt){
  opt=opt||{};
  var old=$("#admDm"); if(old) old.remove();
  var ov=document.createElement("div"); ov.className="admdm-ov"; ov.id="admDm";
  var cs=(ADM.countries||[]).filter(function(c){ return c.enabled!==false || c.code===COUNTRY }); if(!cs.length) cs=[{code:COUNTRY||"SY"}];
  var cur=(ADM.scope&&ADM.scope!=="ALL")?ADM.scope:(COUNTRY||"SY");
  ov.innerHTML='<div class="admdm"><div class="admdm-h"><b>'+GX("amTitle")+'</b><button type="button" class="admdm-x" aria-label="×">×</button></div><div class="admdm-b">'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("amHint")+'</div>'+
    '<div class="row"><div class="fl"><label>'+t("firstName")+'</label><input id="amName" data-allow-autofill></div><div class="fl"><label>'+t("familyName")+'</label><input id="amFam" data-allow-autofill></div></div>'+
    // the office name sits right under the person's name: next to the phone it was typed into the email box (SYM1184, 2026-11-02)
    '<div class="row"><div class="fl"><label>'+GX("amAgency")+'</label><input id="amAgency" data-allow-autofill placeholder="'+esc(GX("amAgencyPH"))+'"></div></div>'+
    '<div class="row"><div class="fl"><label>'+GX("amPhone")+'</label><div class="pw">'+ccSelect("amCC",(cur&&typeof countryOf==="function"&&countryOf(cur)&&countryOf(cur).phone_code)?String(countryOf(cur).phone_code).replace(/\D/g,""):phoneCC())+'<input id="amPhone" class="ltr" inputmode="tel" data-allow-autofill></div></div><div class="fl"><label>'+GX("amEmail")+'</label><input id="amEmail" class="ltr" type="email" data-allow-autofill><div class="hintx" id="amEmailBad" hidden style="color:#D93025!important;font-weight:700;margin-top:6px">'+GX("amEmailBad")+' <button type="button" class="ab" id="amEmailMove">'+GX("amEmailMove")+'</button></div></div></div>'+
    '<div class="row"><div class="fl"><label>'+t("country")+'</label><select id="amCountry">'+cs.map(function(c){ return '<option value="'+escOnce(c.code)+'"'+(c.code===cur?' selected':'')+'>'+flagOf(c.code)+' '+esc(countryName(c)||c.code)+'</option>' }).join("")+'</select></div></div>'+
    '<label class="xcheck"><input type="checkbox" id="amSend" checked><span>'+GX("amSendPw")+'</span></label>'+
    '<label class="xcheck"><input type="checkbox" id="amBotOff"><span>'+GX("botOffL")+'</span></label><div class="hintx" style="margin:-4px 0 8px">'+GX("botOffHint")+'</div>'+
    '<div class="xactions"><button type="button" class="ab ok" id="amCreate">'+GX("amCreate")+'</button><span class="xmsg" id="amMsg"></span></div><div id="amDone"></div></div></div>';
  document.body.appendChild(ov);
  if(!document.getElementById("amDoneCss")){ var st=document.createElement("style"); st.id="amDoneCss";
    st.textContent='.am-sent{margin:10px 0 0;font-size:14px;font-weight:700;padding:8px 10px;border-radius:8px}.am-sent.ok{background:rgba(22,163,74,.10);color:#15803D}.am-sent.no{background:rgba(217,119,6,.12);color:#B45309}'+
      'html.adm-dark .am-sent.ok{color:#4ADE80}html.adm-dark .am-sent.no{color:#FBBF24}.am-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.am-acts .ab{min-height:44px;padding:0 18px}';
    document.head.appendChild(st) }
  if(typeof wireOneCCPicker==="function") wireOneCCPicker("amCC");
  // the country of the account and the dial code move together (the admin may still pick another code afterwards)
  if($("#amCountry")) $("#amCountry").onchange=function(){ var c=typeof countryOf==="function"?countryOf(this.value):null; var code=c&&c.phone_code?String(c.phone_code).replace(/\D/g,""):""; var h=$("#amCC"); if(code && h){ h.value=code; if(typeof updateCCPickerZone==="function") updateCCPickerZone("amCC") } };
  // an «email» without @ is almost always a name typed in the wrong box: say so, and offer to move it to the office name
  var emailBad=function(){ var v=$("#amEmail").value.trim(); return !!v && v.indexOf("@")<0 };
  var emailCheck=function(){ $("#amEmailBad").hidden=!emailBad() };
  $("#amEmail").addEventListener("input",function(){ if(!$("#amEmailBad").hidden) emailCheck() });
  $("#amEmail").addEventListener("blur",emailCheck);
  $("#amEmailMove").onclick=function(){ var e=$("#amEmail"), a=$("#amAgency"); if(!a.value.trim()) a.value=e.value.trim(); e.value=""; emailCheck(); a.focus() };
  var close=function(){ ov.remove() };
  ov.querySelector(".admdm-x").onclick=async function(){ var typed=["amName","amPhone","amAgency"].some(function(id){ return ($("#"+id)||{}).value }); if(typed && !$("#amDone").innerHTML && !(await admAsk(GX("dlgDiscardQ")))) return; close() };
  $("#amCreate").onclick=async function(){ var btn=this, m=$("#amMsg");
    var nat=$("#amPhone").value.replace(/\D/g,"").replace(/^0+/,""), dial=($("#amCC")||{}).value||phoneCC();
    var name=$("#amName").value.trim(), fam=$("#amFam").value.trim(), phone=dial+nat, email=$("#amEmail").value.trim(), cc=$("#amCountry").value, ag=$("#amAgency").value.trim(), send=$("#amSend").checked;
    if(!name){ m.textContent=GX("am_noname"); $("#amName").focus(); return } if(phone.length<8){ m.textContent=GX("am_badphone"); $("#amPhone").focus(); return }
    if(emailBad()){ emailCheck(); m.textContent=GX("amEmailBad"); $("#amEmail").focus(); return }
    var pw=(function(){ var A="abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789", s=""; var r=new Uint32Array(8); crypto.getRandomValues(r); for(var i=0;i<8;i++) s+=A[r[i]%A.length]; return s })();
    btn.disabled=true; m.style.color=""; m.textContent=t("saving");
    try{ var h=await sha(pw);
      var r=await DB.rpc("bk_admin_create_member",{p_token:ADM.token,p_phone:phone,p_name:name,p_family:fam||null,p_email:email||null,p_country:cc,p_hash:h,p_agency_name:ag||null,p_password_plain:send?pw:null,p_send:send});
      var d=(r&&r.data)||{}; if(r&&r.error) throw r.error; if(d.error) throw new Error(GX("am_"+d.error)||d.error);
      if(d.id && ($("#amBotOff")||{}).checked){ try{ await rpc("bk_admin_set_bot_off",{p_token:ADM.token,p_user:d.id,p_off:true}) }catch(e3){} }
      if(send){ try{ await intakeAdmin("tick") }catch(e2){} }
      if(d.id && typeof opt.onCreated==="function"){ try{ opt.onCreated(d.id) }catch(e4){} }
      m.textContent="";
      $("#amDone").innerHTML='<div class="done2" style="margin-top:12px;text-align:start"><b>'+GX("amDone")+'</b><p style="margin:8px 0 0;font-size:14px">'+GX("amMemberNo")+' <b class="ltr">'+esc(d.member_no||"")+'</b> · <span class="ltr">'+esc(d.phone||"")+'</span>'+(d.agency_id?' · '+GX("amAgencyMade"):'')+'</p>'+
        '<p style="margin:8px 0 0;font-size:14px">'+GX("amPw")+' <b class="ltr" style="user-select:all;font-size:16px;letter-spacing:1px">'+esc(pw)+'</b> <button type="button" class="ab" data-ecopy="'+esc(pw)+'">'+GX("engCopy")+'</button></p>'+
        '<p class="am-sent '+(send?'ok':'no')+'">'+(send?'✅ '+aaL({ar:"كلمة المرور أُرسلت له على واتساب.",en:"The password was sent to them on WhatsApp.",de:"Das Passwort wurde per WhatsApp gesendet."}):'⚠️ '+aaL({ar:"كلمة المرور لم تُرسل له. انسخها وأعطه إياها بنفسك.",en:"The password was NOT sent. Copy it and give it to them yourself.",de:"Das Passwort wurde NICHT gesendet. Kopieren und selbst weitergeben."}))+'</p>'+
        '<div class="hintx" style="margin-top:4px">'+aaL({ar:"تظهر كلمة المرور هنا مرة واحدة فقط.",en:"The password is shown here once only.",de:"Das Passwort wird nur einmal angezeigt."})+'</div>'+
        '<div class="am-acts">'+(d.id&&typeof can==="function"&&can("login_as")?'<button type="button" class="ab ok" id="amLoginAs">🔑 '+esc(ownT("loginas"))+'</button>':'')+
        '<button type="button" class="ab" id="amClose">'+aaL({ar:"إغلاق",en:"Close",de:"Schließen"})+'</button></div></div>';
      ov.querySelectorAll("[data-ecopy]").forEach(function(b){ b.onclick=function(){ try{ navigator.clipboard.writeText(b.dataset.ecopy) }catch(e){} b.textContent="✓" } });
      $("#amClose").onclick=close;
      if($("#amLoginAs")) $("#amLoginAs").onclick=function(){ admLoginAs(this, d.id, (name+" "+fam).trim()) };
      try{ $("#amDone").scrollIntoView({behavior:"smooth",block:"end"}) }catch(e5){ $("#amDone").scrollIntoView(false) }
      ["amName","amFam","amPhone","amEmail","amAgency"].forEach(function(id){ $("#"+id).value="" }); btn.disabled=false;
      ADM._uactLoaded=false; adminLoad();
    }catch(e){ btn.disabled=false; m.style.color="var(--danger)"; m.textContent=e.message||"error" } };
  if(opt.phone){ var dg=String(opt.phone).replace(/\D/g,""), cc0=String(($("#amCC")||{}).value||"").replace(/\D/g,""); if(cc0 && dg.indexOf(cc0)===0) dg=dg.slice(cc0.length); $("#amPhone").value=dg.replace(/^0+/,"") }
  $("#amName").focus();
}
async function admDirectMsg(o){
  var old=$("#admDm"); if(old) old.remove();
  var ov=document.createElement("div"); ov.className="admdm-ov"; ov.id="admDm";
  ov.innerHTML='<div class="admdm"><div class="admdm-h"><b>'+GX("dmTitle")+(o.name?' · '+esc(o.name):'')+'</b><button type="button" class="admdm-x" aria-label="×">×</button></div><div class="admdm-b"><div class="done2"><b>'+t("loading")+'</b></div></div></div>';
  document.body.appendChild(ov);
  var close=function(){ ov.remove() }; ov.querySelector(".admdm-x").onclick=close; ov.onclick=function(e){ if(e.target===ov) close() };
  var args={p_token:ADM.token, p_contact_id:o.contact_id||null, p_user_id:o.user_id||null};
  var r=await DB.rpc("bk_admin_contact_channels",args); var c=(r&&r.data)||{};
  var body=ov.querySelector(".admdm-b");
  if(r&&r.error||c.error){ body.innerHTML='<div class="done2" style="border-color:var(--danger)"><b>'+esc((r&&r.error&&r.error.message)||GX("dm_"+c.error)||c.error)+'</b></div>'; return }
  var ch=function(k,label,ok,why){ return '<label class="admdm-ch'+(ok?'':' off')+'"><input type="radio" name="dmch" value="'+k+'"'+(ok?'':' disabled')+'><span>'+label+'</span><small>'+esc(ok?why:GX("dm_no_"+k))+'</small></label>' };
  var hist=await DB.rpc("bk_admin_direct_messages",args); var H=(hist&&hist.data)||[]; if(!Array.isArray(H)) H=[];
  var st=function(s){ return s==="sent"?'<span class="st st-live">'+GX("dmSent")+'</span>':s==="failed"?'<span class="st st-removed">'+GX("dmFailed")+'</span>':'<span class="st st-pending">'+GX("dmQueued")+'</span>' };
  var histHtml=function(list){ return list.length?'<div class="admdm-hist">'+list.slice(0,8).map(function(m){ return '<div class="admdm-m">'+st(m.status)+'<span class="admdm-ch-tag">'+esc(m.channel)+'</span><small class="ltr">'+esc(String(m.at||"").slice(0,16).replace("T"," "))+'</small><p>'+esc(m.text||"")+'</p>'+(m.error?'<small style="color:var(--danger)">'+esc(m.error)+'</small>':'')+'</div>' }).join("")+'</div>':'<div class="hintx">'+GX("dmNone")+'</div>' };
  body.innerHTML='<div class="admdm-chs">'+ch("whatsapp",GX("dmWa"),!!c.phone,c.phone||"")+ch("telegram",GX("dmTg"),!!c.tg,c.tg?GX("dmTgLinked"):"")+ch("email",GX("dmEmail"),!!c.email,c.email||"")+'</div>'+
    '<div class="fl admdm-subj" hidden><label>'+GX("dmSubject")+'</label><input id="dmSubject" data-allow-autofill></div>'+
    '<div class="fl"><label>'+GX("dmText")+'</label><textarea id="dmText" rows="5" data-allow-autofill placeholder="'+esc(GX("dmTextPH"))+'"></textarea></div>'+
    '<div class="hintx">'+GX("dmConsentNote")+'</div>'+
    '<div class="xactions"><button type="button" class="ab ok" id="dmSend">'+GX("dmSendBtn")+'</button><span class="xmsg" id="dmMsg"></span></div>'+
    '<h4 class="admdm-hh">'+GX("dmHistory")+'</h4><div id="dmHist">'+histHtml(H)+'</div>';
  var first=body.querySelector('input[name=dmch]:not([disabled])'); if(first) first.checked=true;
  body.querySelectorAll('input[name=dmch]').forEach(function(i){ i.onchange=function(){ body.querySelector(".admdm-subj").hidden = i.value!=="email" } });
  if(first && first.value==="email") body.querySelector(".admdm-subj").hidden=false;
  $("#dmSend").onclick=async function(){ var btn=this, m=$("#dmMsg"), chosen=body.querySelector('input[name=dmch]:checked'), text=$("#dmText").value.trim();
    if(!chosen){ m.textContent=GX("dmPickChannel"); return } if(text.length<2){ m.textContent=GX("dmEmptyText"); $("#dmText").focus(); return }
    btn.disabled=true; m.style.color=""; m.textContent=GX("dmSending");
    try{ var s=await DB.rpc("bk_admin_message_contact",Object.assign({},args,{p_channel:chosen.value,p_text:text,p_subject:chosen.value==="email"?($("#dmSubject").value.trim()||null):null}));
      var d=(s&&s.data)||{}; if(s&&s.error) throw s.error; if(d.error) throw new Error(GX("dm_"+d.error)||d.error);
      try{ await intakeAdmin("tick") }catch(e2){}   // send now instead of waiting for the next minute
      $("#dmText").value=""; m.style.color="var(--ok)"; m.textContent=GX("dmSentOk");
      var h2=await DB.rpc("bk_admin_direct_messages",args); var L2=(h2&&h2.data)||[]; $("#dmHist").innerHTML=histHtml(Array.isArray(L2)?L2:[]);
    }catch(err){ m.style.color="var(--danger)"; m.textContent=err.message||String(err) } btn.disabled=false };
}
function admToast(msg,kind){ var el=$("#admToast"); if(!el){ el=document.createElement("div"); el.id="admToast"; el.setAttribute("role","status"); el.setAttribute("aria-live","polite"); document.body.appendChild(el) } el.textContent=kind==="bad"?admErrMsg(msg):msg; el.className="on "+(kind||"ok"); clearTimeout(el._t); el._t=setTimeout(function(){ el.className="" },kind==="bad"?5000:2800) }
// ── shared UI pieces (2026-12-03, panel overhaul phase 1): readable errors, one password component, an in-app confirm ──
function admErrMsg(m){ m=String((m&&m.message)||m||"");
  if(/forbidden: missing permission/i.test(m)) return aaL({ar:"ليس لديك صلاحية لهذه العملية. اطلبها من المشرف الرئيسي.",en:"You don't have permission for this. Ask the owner.",de:"Dafür fehlt Ihnen die Berechtigung."});
  if(/forbidden: other country/i.test(m)) return aaL({ar:"هذه العملية تخصّ دولة خارج صلاحياتك.",en:"This belongs to a country outside your access.",de:"Land außerhalb Ihrer Rechte."});
  if(/super admin only|^super$/i.test(m)) return aaL({ar:"هذه العملية للمشرف الرئيسي فقط.",en:"Only the owner can do this.",de:"Nur der Inhaber kann das."});
  if(/unauthorised/i.test(m)) return aaL({ar:"انتهت الجلسة. سجّل الدخول من جديد.",en:"Your session ended. Please sign in again.",de:"Sitzung abgelaufen. Bitte neu anmelden."});
  if(/password too short|^short$/i.test(m)) return t("shortPass");
  if(/^badpass$/i.test(m)) return t("wrongPass");
  if(/^same$/i.test(m)) return aaL({ar:"كلمة المرور الجديدة هي نفس القديمة.",en:"The new password is the same as the old one.",de:"Neues Passwort ist gleich dem alten."});
  if(/phone already registered/i.test(m)) return aaL({ar:"هذا الرقم مسجّل كعضو. اختر «عضو عنده حساب» وابحث عنه.",en:"This number is already a member. Choose «A member with an account» and search for it.",de:"Nummer ist bereits Mitglied."});
  if(/failed to fetch|networkerror|load failed/i.test(m)) return aaL({ar:"لا يوجد اتصال بالإنترنت. حاول مرة أخرى.",en:"No connection. Try again.",de:"Keine Verbindung. Erneut versuchen."});
  if(/^suspended$/i.test(m)) return aaL({ar:"هذا الحساب موقوف مؤقتاً.",en:"This account is suspended.",de:"Dieses Konto ist pausiert."});
  if(/^must_change$/i.test(m)) return aaL({ar:"عليه اختيار كلمة مرور جديدة أولاً.",en:"A new password has to be chosen first.",de:"Zuerst muss ein neues Passwort gewählt werden."});
  if(/^self$/i.test(m)) return aaL({ar:"لا يمكنك فعل هذا لحسابك أنت.",en:"You can't do this to your own account.",de:"Nicht für das eigene Konto."});
  if(/^notadmin$/i.test(m)) return aaL({ar:"هذا الشخص ليس مشرفاً (ربما أُزيل).",en:"This person is not an admin (removed?).",de:"Kein Admin (entfernt?)."});
  if(/^storage$/i.test(m)) return aaL({ar:"المتصفح يمنع الحفظ المحلي (وضع خاص؟).",en:"The browser blocks local storage (private mode?).",de:"Browser blockiert lokalen Speicher."});
  return m||aaL({ar:"حدث خطأ. حاول مرة أخرى.",en:"Something went wrong. Try again.",de:"Fehler. Bitte erneut versuchen."}) }
function admUiCss(){ if(document.getElementById("admUiCss")) return; var st=document.createElement("style"); st.id="admUiCss";
  st.textContent=[
  ".pwpair .pwrow{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0 14px}",
  ".pwpair .fl{margin-bottom:8px}.pwpair input.bad{border-color:var(--danger)!important}",
  ".pwmeta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:2px 0 4px;min-height:30px}",
  ".pwstr{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;color:var(--grey);margin-inline-end:auto}",
  ".pwstr i{display:inline-block;width:72px;height:6px;border-radius:6px;background:var(--line);overflow:hidden;position:relative}",
  ".pwstr i b{position:absolute;inset-block:0;inset-inline-start:0;border-radius:6px;transition:width .25s}",
  ".pwstr.w1 i b{width:33%;background:var(--danger)}.pwstr.w2 i b{width:66%;background:var(--gold)}.pwstr.w3 i b{width:100%;background:var(--ok)}",
  ".pwmatch{font-size:12.5px}.pwmatch.ok{color:var(--ok)}.pwmatch.no{color:var(--danger)}",
  ".admdlg-ov{position:fixed;inset:0;z-index:10050;background:rgba(9,14,26,.5);display:grid;place-items:center;padding:16px}",
  ".admdlg{background:var(--card,#fff);color:var(--ink);border-radius:16px;width:100%;max-width:460px;padding:20px 20px 16px;box-shadow:0 24px 60px -12px rgba(9,14,26,.45);max-height:calc(100dvh - 32px);overflow:auto}",
  ".admdlg h3{margin:0 0 8px;font-size:17px;line-height:1.5}.admdlg-b{font-size:14px;line-height:1.75;color:var(--ink)}",
  ".admdlg-b .hintx{margin-top:8px}.admdlg-ty{display:block;margin-top:12px;font-size:13px;color:var(--grey)}.admdlg-ty input{width:100%;margin-top:6px}",
  ".admdlg-a{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:18px}.admdlg-a .ab{min-height:40px;padding-inline:18px}",
  ".tmstat{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px}"
  ].join("\n"); document.head.appendChild(st) }
// new password + confirm, each with the eye; o.gen adds «generate» and «copy» (for passwords the owner hands to someone)
// Arabic counted nouns: 1 واحد, 2 dual, 3-10 plural, 11+ singular accusative
function arCount(n,f){ n=+n||0; return n===1?f[0]+" واحد":n===2?f[1]:n<=10?n+" "+f[2]:n+" "+f[3] }
function pwPair(id,o){ o=o||{}; admUiCss();
  return '<div class="pwpair" data-pwpair="'+id+'"><div class="pwrow">'+
    '<div class="fl"><label class="req" for="'+id+'1">'+(o.label||t("newPass"))+'</label>'+pwField(id+"1","new-password",t("min6"))+'</div>'+
    '<div class="fl"><label class="req" for="'+id+'2">'+t("password2")+'</label>'+pwField(id+"2","new-password")+'</div></div>'+
    '<div class="pwmeta"><span class="pwstr" id="'+id+'Str" aria-live="polite"></span><span class="pwmatch" id="'+id+'Match" aria-live="polite"></span>'+
    (o.gen?'<button type="button" class="ab" data-pwgen="'+id+'">'+aaL({ar:"توليد كلمة قوية",en:"Generate strong password",de:"Starkes Passwort erzeugen"})+'</button>'+
           '<button type="button" class="ab" data-pwcopy="'+id+'">'+aaL({ar:"نسخ",en:"Copy",de:"Kopieren"})+'</button>':'')+'</div></div>' }
function pwScore(p){ if(!p) return 0; var n=(p.length>=8)+(p.length>=12)+(/[a-z]/.test(p)&&/[A-Z]/.test(p))+(/\d/.test(p))+(/[^A-Za-z0-9]/.test(p)); return p.length<6?1:n>=4?3:n>=2?2:1 }
function pwUpdate(id){ var a=$("#"+id+"1"), b=$("#"+id+"2"), st=$("#"+id+"Str"), mt=$("#"+id+"Match"); if(!a) return;
  var sc=pwScore(a.value), lbl=[null,aaL({ar:"ضعيفة",en:"Weak",de:"Schwach"}),aaL({ar:"متوسطة",en:"Fair",de:"Mittel"}),aaL({ar:"قوية",en:"Strong",de:"Stark"})][sc];
  if(st){ st.className="pwstr"+(sc?" w"+sc:""); st.innerHTML=sc?'<i><b></b></i>'+lbl+(a.value.length<6?' · '+t("min6"):''):'' }
  a.classList.remove("bad"); if(b) b.classList.remove("bad");
  if(mt){ var on=b&&b.value; mt.className="pwmatch"+(on?(b.value===a.value?" ok":" no"):""); mt.textContent=on?(b.value===a.value?"✓ "+aaL({ar:"متطابقتان",en:"Match",de:"Stimmen überein"}):"✕ "+t("noMatch")):"" } }
// {pw} when both boxes agree and are long enough, else {err} with the bad box marked and focused
function pwPairRead(id){ var a=$("#"+id+"1"), b=$("#"+id+"2"), p1=(a&&a.value)||"", p2=(b&&b.value)||"";
  if(p1.length<6){ if(a){ a.classList.add("bad"); a.focus() } return {err:t("shortPass")} }
  if(p1!==p2){ if(b){ b.classList.add("bad"); b.focus() } return {err:t("noMatch")} }
  return {pw:p1} }
function pwGenerate(){ var A="ABCDEFGHJKLMNPQRSTUVWXYZ", a="abcdefghijkmnopqrstuvwxyz", d="23456789", y="!@#$%*?", all=A+a+d+y, r=new Uint32Array(14);
  crypto.getRandomValues(r); var pick=function(set,i){ return set.charAt(r[i]%set.length) };
  var out=[pick(A,0),pick(a,1),pick(d,2),pick(y,3)]; for(var i=4;i<12;i++) out.push(pick(all,i));
  for(var k=out.length-1;k>0;k--){ var j=r[12+(k%2)]%(k+1); var tmp=out[k]; out[k]=out[j]; out[j]=tmp; r[12+(k%2)]=Math.floor(r[12+(k%2)]/(k+1))+k*7919 }
  return out.join("") }
async function admCopy(txt,okMsg){ try{ await navigator.clipboard.writeText(txt) }catch(e){ var ta=document.createElement("textarea"); ta.value=txt; ta.style.position="fixed"; ta.style.opacity="0"; document.body.appendChild(ta); ta.select(); try{ document.execCommand("copy") }catch(e2){} ta.remove() }
  admToast(okMsg||aaL({ar:"تم النسخ",en:"Copied",de:"Kopiert"})) }
if(!window._pwPairWired){ window._pwPairWired=true;
  document.addEventListener("input",function(e){ var w=e.target.closest&&e.target.closest("[data-pwpair]"); if(w) pwUpdate(w.dataset.pwpair) });
  document.addEventListener("click",function(e){ var g=e.target.closest&&e.target.closest("[data-pwgen],[data-pwcopy]"); if(!g) return; e.preventDefault();
    var id=g.dataset.pwgen||g.dataset.pwcopy, a=$("#"+id+"1"), b=$("#"+id+"2"); if(!a) return;
    if(g.dataset.pwgen){ var p=pwGenerate(); [a,b].forEach(function(x){ if(!x) return; x.value=p; x.type="text"; var tg=document.querySelector('[data-pwtoggle="'+x.id+'"]'); if(tg){ tg.innerHTML=ICON_EYE_OFF; tg.setAttribute("aria-label",t("hidePassword")) } });
      pwUpdate(id); admCopy(p,aaL({ar:"وُلّدت كلمة مرور ونُسخت. احفظها لتعطيها لصاحبها.",en:"Password generated and copied. Keep it to hand over.",de:"Passwort erzeugt und kopiert."})) }
    else { if(!a.value){ a.focus(); return } admCopy(a.value,aaL({ar:"تم نسخ كلمة المرور",en:"Password copied",de:"Passwort kopiert"})) } }) }
// in-app confirm (native confirm() is answered «no» silently by the desktop/phone app and looks unprofessional)
// o: {title, html, ok, cancel, danger, typed, alone, field:{label,value,multiline,type,placeholder,readonly}}
//   →  Promise<boolean>, or with o.field Promise<string|null> (null = cancelled)
function admConfirm(o){ o=o||{}; admUiCss(); return new Promise(function(done){
  var prev=document.activeElement, ov=document.createElement("div"); ov.className="admdlg-ov";
  ov.innerHTML='<div class="admdlg" role="dialog" aria-modal="true" aria-labelledby="admDlgT"><h3 id="admDlgT">'+esc(o.title||"")+'</h3>'+(o.html?'<div class="admdlg-b">'+o.html+'</div>':'')+
    (o.field?'<label class="admdlg-ty">'+(o.field.label?esc(o.field.label):'')+(o.field.multiline?'<textarea id="admDlgFld" rows="3" dir="auto"'+(o.field.readonly?' readonly':'')+(o.field.placeholder?' placeholder="'+escOnce(o.field.placeholder)+'"':'')+'>'+escOnce(o.field.value||"")+'</textarea>':'<input id="admDlgFld" autocomplete="off" dir="auto" type="'+(o.field.type||"text")+'"'+(o.field.readonly?' readonly':'')+(o.field.placeholder?' placeholder="'+escOnce(o.field.placeholder)+'"':'')+' value="'+escOnce(o.field.value||"")+'">')+'</label>':'')+
    (o.typed?'<label class="admdlg-ty">'+aaL({ar:"للتأكيد اكتب",en:"To confirm, type",de:"Zur Bestätigung tippen"})+' <b class="ltr">'+esc(o.typed)+'</b><input id="admDlgIn" autocomplete="off" dir="auto"></label>':'')+
    '<div class="admdlg-a">'+(o.alone?'':'<button type="button" class="ab" id="admDlgNo">'+esc(o.cancel||t("cancel"))+'</button>')+'<button type="button" class="ab '+(o.danger?'bad':'ok')+'" id="admDlgOk"'+(o.typed?' disabled':'')+'>'+esc(o.ok||aaL({ar:"تأكيد",en:"Confirm",de:"Bestätigen"}))+'</button></div></div>';
  document.body.appendChild(ov);
  var ok=ov.querySelector("#admDlgOk"), no=ov.querySelector("#admDlgNo"), inp=ov.querySelector("#admDlgIn"), fld=ov.querySelector("#admDlgFld");
  var close=function(v){ document.removeEventListener("keydown",key,true); var val=fld?fld.value:null; ov.remove(); try{ prev&&prev.focus&&prev.focus() }catch(e){} done(o.field?(v?val:null):(o.alone?true:v)) };
  var key=function(e){ if(e.key==="Escape"){ e.preventDefault(); close(false) }
    else if(e.key==="Enter" && !ok.disabled && e.target.tagName!=="BUTTON" && e.target.tagName!=="TEXTAREA"){ e.preventDefault(); close(true) }
    else if(e.key==="Tab"){ var f=[].slice.call(ov.querySelectorAll("button:not([disabled]),input,textarea")); if(!f.length) return; var i=f.indexOf(document.activeElement);
      if(e.shiftKey&&i<=0){ e.preventDefault(); f[f.length-1].focus() } else if(!e.shiftKey&&i===f.length-1){ e.preventDefault(); f[0].focus() } } };
  document.addEventListener("keydown",key,true);
  ok.onclick=function(){ close(true) }; if(no) no.onclick=function(){ close(false) }; ov.onclick=function(e){ if(e.target===ov) close(false) };
  if(inp){ inp.oninput=function(){ ok.disabled=inp.value.trim()!==String(o.typed).trim() }; inp.focus() } else if(fld){ fld.focus(); if(o.field.readonly||o.field.value) fld.select() } else ((o.danger&&no)?no:ok).focus() }) }
// drop-in replacements for the native dialogs (2026-12-03 phase 3): the same text, shown inside the panel
function admDlgText(msg){ msg=unesc(String(msg==null?"":msg)); var long=msg.length>90||/\n/.test(msg); return { title: long?aaL({ar:"تأكيد",en:"Please confirm",de:"Bitte bestätigen"}):msg, html: long?esc(msg).replace(/\n/g,"<br>"):"" } }
function admAsk(msg,o){ o=o||{}; var d=admDlgText(msg);
  var danger=o.danger!=null?o.danger:/حذف|احذف|delete|lösch|رفض|reject|حظر|block|إنهاء|أنهِ|إيقاف|أوقف|stop|نهائي|تعطيل|disable|reset|إعادة ضبط|استعادة|restore|تجاهل|discard/i.test(unesc(String(msg||"")));
  return admConfirm({title:o.title||d.title, html:o.title?(d.html||esc(unesc(String(msg||"")))):d.html, danger:danger, ok:o.ok}) }
function admPrompt(label,value,o){ o=o||{};
  return admConfirm({title:o.title||unesc(String(label||"")), html:o.html||"", danger:!!o.danger, ok:o.ok, field:{label:o.title?unesc(String(label||"")):"", value:value==null?"":String(value), multiline:!!o.multiline, type:o.type, placeholder:o.placeholder, readonly:!!o.readonly}}) }
// errors become a red notice; a long or multi-line message gets a small window so nothing is cut off
function admAlert(msg,kind){ msg=String(msg==null?"":msg); if(msg.length>120||/\n/.test(msg)){ var d=admDlgText(msg); admConfirm({title:kind==="ok"?d.title:aaL({ar:"تنبيه",en:"Notice",de:"Hinweis"}), html:d.html||esc(unesc(msg)), alone:true, ok:aaL({ar:"حسناً",en:"OK",de:"OK"})}); return } admToast(unesc(msg),kind||"bad") }
function tkReload(){ ADM._ticketsLoaded=false; render() }
function tkScopeKey(){ return admScope() }
function adminBellHtml(){
  var td=ADM.todo||{}, n=adminTodoTotal();
  var rows=[["listings:pending",AICO.listings,GX("bellListings"),td.pending_listings],["agencies_adm",AICO.building,GX("bellAgencies"),td.pending_agencies],["wanted_adm",AICO.search,GX("bellWanted"),td.pending_wanted],["intake",AICO.contact||AICO.bell,GX("bellIntake"),td.intake_review],["users",AICO.users,GX("bellVerify"),td.verify_pending],["reports",AICO.shield,GX("bellReports"),td.open_reports],["feedback",AICO.chart,GX("bellFeedback"),td.open_feedback],["msgs",AICO.bell,GX("bellAlerts"),td.unread_alerts]].filter(function(r){ return +r[3]>0 && canTab(r[0].split(":")[0]) });
  var kindTab0={listing:"listings",agency:"agencies_adm",wanted:"wanted_adm",intake:"intake",verify:"users",report:"reports",feedback:"feedback"};
  var latest=(td.latest||[]).filter(function(x){ return canTab(kindTab0[x.kind]||"dashboard") }).slice(0,6);
  var kindTab={listing:"listings:pending",agency:"agencies_adm",wanted:"wanted_adm",intake:"intake",verify:"users",report:"reports",feedback:"feedback"};
  return '<div class="adbell-w"><button class="ab adbell'+(n?' has':'')+'" id="adBell" title="'+GX("bellT")+'" aria-label="'+GX("bellT")+'">'+AICO.bell+(n?'<b class="adbell-n ltr">'+(n>99?"99+":n)+'</b>':'')+'</button>'+
    '<div class="adbell-m'+(ADM.bellOpen?' on':'')+'" id="adBellMenu"><div class="adbell-h">'+GX("bellT")+(n?' <span class="ltr">('+n+')</span>':'')+'</div>'+
    (rows.length ? rows.map(function(r){ return '<a class="adbell-r" data-goto="'+r[0]+'"><span class="adbell-i">'+r[1]+'</span><span class="adbell-l">'+r[2]+'</span><b class="ltr">'+r[3]+'</b></a>' }).join("") : '<div class="adbell-empty">'+GX("bellNone")+'</div>')+
    (latest.length ? '<div class="adbell-sub">'+GX("bellLatest")+'</div>'+latest.map(function(x){ return '<a class="adbell-r small" data-goto="'+(kindTab[x.kind]||"dashboard")+'"><span class="adbell-l">'+esc(String(x.label||"")).slice(0,60)+'</span><small class="ltr">'+when(x.at)+'</small></a>' }).join("") : '')+
    '</div></div>' }
function wireAdminBell(){
  var b=$("#adBell"), m=$("#adBellMenu"); if(!b||!m) return;
  b.onclick=function(e){ e.stopPropagation(); ADM.bellOpen=!m.classList.contains("on"); m.classList.toggle("on",ADM.bellOpen); if(ADM.bellOpen) syncAdminTodo() };
  m.onclick=function(e){ e.stopPropagation() };
  $$("#adBellMenu [data-goto]").forEach(function(a){ a.onclick=function(){ var g=this.dataset.goto.split(":"); if(!canTab(g[0])) return; ADM.bellOpen=false; if(g[0]==="listings" && g[1]) ADM.lstatus=g[1]; if(g[0]==="agencies_adm") ADM._agLoaded=false; if(ADM.tab===g[0]) render(); else admGo(g[0]) } });
  if(!window._adBellDoc){ window._adBellDoc=true; document.addEventListener("click",function(){ var mm=$("#adBellMenu"); if(mm){ mm.classList.remove("on"); ADM.bellOpen=false } }) }
}
var REC=ADM.rec||(ADM.rec={mode:null});
function adminRecoveryHtml(){
  var m=REC.mode, phoneRow='<div class="fl"><label>'+t("mobile")+'</label><div class="pw">'+ccSelect("adCC",REC.cc||phoneCC())+'<input id="adPhone" inputmode="numeric" autocomplete="off" value="'+escOnce(REC.phone||"")+'"></div></div>';
  var back='<div class="aun"><a id="adRecBack">'+GX("admRecBack")+'</a></div>', err='<div class="auerr" id="adErr">'+(ADM.msg||"")+'</div>';
  if(m==="pick") return '<p class="vlead">'+GX("admRecP")+'</p>'+phoneRow+
    '<div class="vopts"><button type="button" class="vopt" id="adRecTg"><span class="vico tg">'+VICO.tg+'</span><span class="vtxt"><b>'+GX("admRecTg")+'</b><small>'+GX("admRecTgP")+'</small></span></button>'+
    '<button type="button" class="vopt" id="adRecCode"><span class="vico" style="background:var(--navy)">'+AICO.key+'</span><span class="vtxt"><b>'+GX("admRecCode")+'</b><small>'+GX("admRecCodeP")+'</small></span></button></div>'+err+back;
  if(m==="tg"){ var link="https://t.me/"+encodeURIComponent(REC.bot||"")+"?start=v"+String(REC.ticket||"").replace(/-/g,"");
    return '<a class="auw vtg" href="'+link+'" target="_blank" rel="noopener"><span class="vico">'+VICO.tg+'</span>'+GX("vOpenTg")+'</a>'+
    '<ol class="vsteps"><li>'+GX("vTg1")+'</li><li>'+GX("vTg2")+'</li><li>'+GX("vTg3")+'</li></ol><div class="vwait"><i class="vspin"></i><span>'+GX("vWaiting")+'</span></div>'+err+back }
  if(m==="newpass") return '<div class="vok">✓ '+GX("vVerifiedNow")+'</div>'+
    '<div class="fl"><label>'+t("newPass")+'</label>'+pwField("adNew1","new-password",t("min6"))+'</div><div class="fl"><label>'+t("password2")+'</label>'+pwField("adNew2","new-password")+'</div>'+
    '<button class="btn-n" id="adRecSave" style="width:100%">'+t("savePass")+'</button>'+err;
  if(m==="code") return '<p class="vlead">'+GX("admRecCodeL")+'</p>'+phoneRow+
    '<div class="fl"><label>'+GX("admRecCode")+'</label><input id="adRecCodeIn" class="ltr" autocomplete="off" placeholder="XXXX-XXXX" style="letter-spacing:2px;font-weight:700"></div>'+
    '<div class="fl"><label>'+t("newPass")+'</label>'+pwField("adNew1","new-password",t("min6"))+'</div><div class="fl"><label>'+t("password2")+'</label>'+pwField("adNew2","new-password")+'</div>'+
    '<button class="btn-n" id="adRecCodeGo" style="width:100%">'+t("savePass")+'</button>'+err+back;
  if(m==="done") return '<div class="vok">✓ '+GX("admRecDone")+'</div><button class="btn-n" id="adRecBack" style="width:100%">'+t("login")+'</button>';
  return '' }
function adminView(){
 if(ADM.token && ADM.mustChange) return admMustChangeHtml();
 if(!ADM.token) return ''+
  '<div class="wrap adlogin" style="max-width:440px;padding:56px 18px 80px"><div class="blk">'+
  '<h3><span class="n">⚑</span>'+(REC.mode?GX("admRecT"):t("adminLogin"))+'</h3><div class="in">'+
  (REC.mode ? adminRecoveryHtml() :
  '<div class="fl"><label>'+t("mobile")+'</label><div class="pw">'+ccSelect("adCC",phoneCC())+
   '<input id="adPhone" inputmode="numeric" autocomplete="off"></div></div>'+
  '<div class="fl"><label>'+t("password")+'</label>'+
   pwField("adPass","current-password")+'</div>'+
  '<button class="btn-n" id="adGo" style="width:100%">'+t("login")+'</button>'+
  '<div class="auerr" id="adErr">'+(ADM.msg||"")+'</div>'+
  '<div class="aun"><a id="adForgot">'+GX("admForgot")+'</a></div>'+
  '<div class="hintx">'+t("adminHint")+'</div>')+
  '</div></div></div>';

  if(!HS_TABS[ADM.tab]) ADM._lastTab=ADM.tab;   // «خروج» from the site editor returns here
  try{ sessionStorage.setItem("bk_adm_tab",ADM.tab) }catch(e){}
  var d=ADM.data||{stats:{},listings:[],users:[],reports:[],feedback:[],reviews:[]};
 var refFor=function(listingId){
   var match=(d.listings||[]).filter(function(l){return String(l.id)===String(listingId)})[0];
   return match&&match.ref ? match.ref : (listingId!=null ? String(listingId) : "—");
 };
 var s=d.stats||{};
 var PRIOS=["low","normal","high","urgent"];
 var ticketFor=function(kind,id){ return (ADM.tickets||[]).filter(function(x){ return x.source_kind===kind && String(x.source_id)===String(id) })[0] };
 var msgFooter=function(kind,id,thread,who,adminReply,solved,canReply){
   canReply = canReply!==false;   // a visitor without an account cannot receive a reply inside the site
   var tk=ticketFor(kind,id);
   var tkBtn = tk ? '<a class="ab" data-goto="tickets" data-tkopen="'+tk.id+'" style="text-decoration:none">'+GX("tkTransferred").replace("{c}",esc(tk.code))+'</a>'
                  : '<button class="ab" data-toticket="'+kind+':'+id+'">'+GX("tkTransfer")+'</button>';
   return (thread&&thread.length ? '<div class="msgthread" style="margin-top:8px">'+thread.map(function(m){
      return '<div class="msgbubble '+(m.sender==="admin"?"mine":"theirs")+'"><div class="msgwho">'+
        (m.sender==="admin"?t("you"):esc(who))+'</div>'+
        '<div class="msgbody">'+esc(m.body)+'</div><div class="msgts">'+when(m.created_at)+'</div></div>'}).join("")+'</div>'
     : (adminReply ? '<div class="fbreply"><b>'+t("yourReply")+':</b> '+esc(adminReply)+'</div>' : ''))+
   '<div class="fbreplybox" style="margin-top:8px">'+(canReply?'<textarea data-replybox="'+kind+':'+id+'" placeholder="'+t("replyPH")+'"></textarea>':'<div class="hintx">'+GX("msgVisitorNoReply")+'</div>')+
     '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;align-items:center">'+
     (canReply?'<button class="ab ok" data-replysend="'+kind+':'+id+'">'+t("sendReply")+'</button>':'')+
     '<button class="ab '+(solved?"":"ok")+'" data-tosolved="'+kind+':'+id+'" data-val="'+(solved?"0":"1")+'">'+
       (solved?t("reopenIt"):t("markSolved"))+'</button>'+tkBtn+
     '<span class="priopick" data-priowrap="'+kind+':'+id+'" style="margin-inline-start:auto;display:flex;gap:4px">'+
       PRIOS.map(function(p){return '<button type="button" class="priobtn prio-'+p+'" data-setprio="'+kind+':'+id+'" data-prioval="'+p+'">'+t("prio_"+p)+'</button>'}).join("")+
     '</span></div></div>' };
 var stat=function(k,v,c,goto){return '<button type="button" class="astat" '+(goto?'data-goto="'+goto+'"':'')+'><b class="ltr" '+(c?'style="color:'+c+'"':'')+'>'+
   (v===undefined?0:v).toLocaleString("en")+'</b><span>'+k+'</span></button>'};
 var tab=function(k,l,n2,icon){return '<a class="'+(ADM.tab===k||admGroupOf(ADM.tab)===k?"on":"")+'" data-atab="'+k+'">'+
   (icon?'<span class="aicon">'+icon+'</span>':'')+'<span>'+l+'</span>'+(n2?'<span class="abadge2">'+n2+'</span>':'')+'</a>'};

 var emailInbox=function(kind, items, filterKey, selKey, buildRow, buildDetail, emptyText, deleteRpc){
   var filter=ADM[filterKey]||"all";
   var shown=filter==="open"?items.filter(function(x){return !(x.resolved||x.handled)}):
             filter==="solved"?items.filter(function(x){return x.resolved||x.handled}):items;
   var selId=ADM[selKey];
   var selItem=selId?shown.filter(function(x){return String(x.id)===String(selId)})[0]:null;
   if(!selItem && shown.length) selItem=shown[0];
   return '<div class="inbox'+(window._admMobileDetail?' inbox-mobiledetail':'')+'">'+
    '<div class="inbox-list">'+
     '<div class="msgfilters">'+
      ["all","open","solved"].map(function(fk){return '<button class="mfbtn'+(filter===fk?" on":"")+'" data-emailfilter="'+kind+':'+fk+'">'+t("mf_"+fk)+'</button>'}).join("")+
     '</div>'+
     '<input id="aq'+kind+'" dir="auto" placeholder="'+t("searchPH")+'" class="asearch" style="margin:10px 0">'+
     '<div class="inbox-rows" id="inboxRows'+kind+'">'+
      (shown.length ? shown.map(function(x){ return buildRow(x, selItem&&String(selItem.id)===String(x.id)) }).join("")
       : '<div class="done2"><b>'+emptyText+'</b></div>')+
     '</div>'+
    '</div>'+
    '<div class="inbox-detail" id="inboxDetail'+kind+'">'+
     (selItem ? '<button class="ab inbox-back" data-emailback="'+kind+'">‹ '+t("backToList")+'</button>'+
       buildDetail(selItem)+
       '<button class="ab bad" style="margin-top:12px" data-emaildelete="'+kind+':'+selItem.id+'">'+t("deleteItem")+'</button>'
      : '<div class="done2"><b>'+t("selectAnItem")+'</b></div>')+
    '</div>'+
   '</div>'};

 var body="";

 if(ADM.tab==="dashboard"){ body = adminDashboardBody(s); }
 else if(ADM.tab==="listings"){ body = adminListingsBody(d); }

 else if(ADM.tab==="users"){
  body = adminUsersBody(d);
 }

 else if(ADM.tab==="reports"){
  body = emailInbox("report", d.reports||[], "msgFilterReport", "selReportId",
   function(r,isSel){
     return '<div class="inbox-row'+(isSel?' on':'')+(r.resolved?' solved':'')+'" data-emailrow="report:'+r.id+'" data-row-text="'+
      ((r.reporter_name||"")+" "+(r.listing_ref||"")+" "+(r.reason||"")+" "+(r.note||"")).toLowerCase()+'">'+
      '<div class="inbox-row-top"><b>'+(r.reporter_name||t("anonGuest"))+'</b>'+
       (r.priority&&r.priority!=="normal"?'<span class="priotag prio-'+r.priority+'">'+t("prio_"+r.priority)+'</span>':'')+
       '<span class="fbwhen">'+when(r.created_at)+'</span></div>'+
      '<div class="inbox-row-sub"><span class="ltr">'+(r.listing_ref||r.listing_id)+'</span> · '+(t("r"+capitalize(r.reason))||r.reason)+'</div>'+
      (r.resolved?'<span class="inbox-row-badge">'+t("mf_solved")+'</span>':'')+
     '</div>';
   },
   function(r){
     return '<div class="fbtop"><b>'+t("rListing")+' <span class="ltr">'+(r.listing_ref||r.listing_id)+'</span></b>'+
      '<span class="fbwhen">'+when(r.created_at)+'</span></div>'+
     '<div class="fbwho">'+t("rBy")+' '+
      (r.reporter_id
        ? '<a data-byuser="'+r.reporter_id+'" data-name="'+esc(r.reporter_name||"")+'" style="text-decoration:underline;cursor:pointer">'+esc(r.reporter_name||t("anonGuest"))+'</a>'
        : esc(r.reporter_name||t("anonGuest")))+
      (r.reporter_phone?' · <span class="ltr">'+esc(r.reporter_phone)+'</span>':'')+'</div>'+
     '<div class="fbreason">'+(t("r"+capitalize(r.reason))||esc(r.reason))+'</div>'+
     (r.note?'<div class="fbbody">'+esc(r.note)+'</div>':'')+
     msgFooter("report",r.id,r.thread,r.reporter_name||t("anonGuest"),r.admin_reply,r.resolved,!!r.reporter_id);
   }, t("noReports"), "bk_admin_delete_report");
 }

 else if(ADM.tab==="tickets"){
  var TK=(ADM.tickets||[]).map(function(x){ x.handled = x.status==="done"; return x });
  var tkStatus=function(st){ return GX("tkSt_"+st) };
  var tkSrc=function(x){ return '<span class="fbkind fbkind-'+(x.source_kind==="report"?"complaint":x.source_kind==="feedback"?"suggestion":"other")+'">'+GX("tkSrc_"+x.source_kind)+'</span>' };
  var addForm=!ADM.tkAddOpen ? '<div style="margin-bottom:14px"><button class="ab ok" id="tkAddOpen">+ '+GX("tkNew")+'</button></div>' : '<div class="blk" style="margin-bottom:14px"><h3>'+GX("tkNew")+'</h3><div class="in"><div class="row"><div class="fl"><label>'+GX("tkTitle")+'</label><input id="tkTitle" autocomplete="off"></div><div class="fl"><label>'+GX("tkContact")+'</label><input id="tkContact" autocomplete="off" class="ltr"></div></div>'+
    '<div class="fl"><label>'+GX("tkBody")+'</label><textarea id="tkBody" rows="3"></textarea></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><select id="tkPrio">'+PRIOS.map(function(p){ return '<option value="'+p+'"'+(p==="normal"?' selected':'')+'>'+t("prio_"+p)+'</option>' }).join("")+'</select><button class="ab ok" id="tkAdd">'+GX("tkAddBtn")+'</button><span class="xmsg" id="tkAddMsg"></span></div></div></div>';
  body = addForm + emailInbox("ticket", TK, "msgFilterTicket", "selTicketId",
   function(x,isSel){
     return '<div class="inbox-row'+(isSel?' on':'')+(x.status==="done"?' solved':'')+'" data-emailrow="ticket:'+x.id+'" data-row-text="'+((x.code||"")+" "+(x.title||"")+" "+(x.body||"")).toLowerCase()+'">'+
      '<div class="inbox-row-top"><b class="ltr">'+escOnce(x.code)+'</b><span class="fbkind prio-'+x.priority+'">'+t("prio_"+x.priority)+'</span><span class="fbwhen">'+when(x.created_at)+'</span></div>'+
      '<div class="inbox-row-sub">'+escOnce(x.title||"")+'</div>'+
      '<span class="inbox-row-badge'+(x.status==="done"?'':' tk-open')+'">'+tkStatus(x.status)+'</span></div>' },
   function(x){
     return '<div class="fbtop"><b class="ltr" style="font-size:18px;color:var(--navy)">'+escOnce(x.code)+'</b>'+tkSrc(x)+(ADM.scope==="ALL"&&x.country_code?'<span class="fbkind">'+escOnce(x.country_code)+'</span>':'')+'<span class="fbwhen">'+when(x.created_at)+(x.created_by_name?' · '+escOnce(x.created_by_name):'')+'</span></div>'+
      '<div class="fl" style="margin-top:10px"><label>'+GX("tkTitle")+'</label><input data-tktitle="'+x.id+'" value="'+escOnce(x.title||"")+'"></div>'+
      (x.body?'<div class="fbbody">'+escOnce(x.body)+'</div>':'')+
      (x.contact?'<div class="fbwho">'+GX("tkContact")+': <span class="ltr">'+escOnce(x.contact)+'</span></div>':'')+
      (x.link?'<div class="fbwho"><a href="'+escOnce(x.link)+'" data-tklink="'+escOnce(x.link)+'" style="text-decoration:underline;cursor:pointer">'+GX("tkOpenSource")+'</a></div>':'')+
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px;align-items:center"><b style="font-size:12.5px">'+GX("tkStatus")+':</b>'+["open","progress","done"].map(function(st){ return '<button type="button" class="ab'+(x.status===st?' ok':'')+'" data-tkstatus="'+x.id+':'+st+'">'+tkStatus(st)+'</button>' }).join("")+
      '<span class="priopick" style="margin-inline-start:auto;display:flex;gap:4px">'+PRIOS.map(function(p){ return '<button type="button" class="priobtn prio-'+p+(x.priority===p?' on':'')+'" data-tkprio="'+x.id+':'+p+'">'+t("prio_"+p)+'</button>' }).join("")+'</span></div>'+
      '<div class="fl" style="margin-top:12px"><label>'+GX("tkNotes")+'</label><textarea data-tknotes="'+x.id+'" rows="4" placeholder="'+escOnce(GX("tkNotesPH"))+'">'+escOnce(x.notes||"")+'</textarea></div>'+
      '<div style="display:flex;gap:8px;align-items:center"><button class="ab ok" data-tksave="'+x.id+'">'+GX("tkSave")+'</button><span class="xmsg" id="tkMsg'+x.id+'"></span>'+(x.done_at?'<span class="hintx">'+GX("tkDoneAt")+' '+when(x.done_at)+'</span>':'')+'</div>' },
   GX("noTickets"), "bk_admin_ticket_delete");
 }
 else if(ADM.tab==="inquiries_adm"){ body = adminInquiriesBody(); }
 else if(ADM.tab==="lperf"){ body = adminLperfBody(); }
 else if(ADM.tab==="feedback"){
  body = emailInbox("feedback", d.feedback||[], "msgFilterFeedback", "selFeedbackId",
   function(f,isSel){
     return '<div class="inbox-row'+(isSel?' on':'')+(f.handled?' solved':'')+'" data-emailrow="feedback:'+f.id+'" data-row-text="'+
      ((f.sender_name||"")+" "+f.kind+" "+f.body).toLowerCase()+'">'+
      '<div class="inbox-row-top">'+scopeFlag(f.country_code)+'<b>'+(f.sender_name||t("anonGuest"))+'</b>'+
       '<span class="fbkind fbkind-'+f.kind+'">'+t("k"+capitalize(f.kind))+'</span>'+
       '<span class="fbwhen">'+when(f.created_at)+'</span></div>'+
      '<div class="inbox-row-sub">'+(f.body||"").slice(0,70)+'</div>'+
      (f.handled?'<span class="inbox-row-badge">'+t("mf_solved")+'</span>':'')+
     '</div>';
   },
   function(f){
     return '<div class="fbtop"><span class="fbkind fbkind-'+f.kind+'">'+t("k"+capitalize(f.kind))+'</span>'+
      '<span class="fbwhen">'+when(f.created_at)+'</span></div>'+
     '<div class="fbwho">'+t("rBy")+' '+
      (f.sender_id
        ? '<a data-byuser="'+f.sender_id+'" data-name="'+esc(f.sender_name||"")+'" style="text-decoration:underline;cursor:pointer">'+esc(f.sender_name||t("anonGuest"))+'</a>'
        : esc(f.sender_name||t("anonGuest")))+
      (f.sender_contact?' · <span class="ltr">'+esc(f.sender_contact)+'</span>':'')+'</div>'+
     '<div class="fbbody">'+esc(f.body)+'</div>'+
     msgFooter("feedback",f.id,f.thread,f.sender_name||t("anonGuest"),f.admin_reply,f.handled,!!f.sender_id);
   }, t("noFeedback"), "bk_admin_delete_feedback");
 }

 else if(ADM.tab==="house"){ body=adminHouseBody(); }
 else if(ADM.tab==="outreach"){ body=adminOutreachBody(); }
 else if(ADM.tab==="reviews"){
  body=(d.reviews||[]).length
   ? '<div class="atable"><table><thead><tr>'+
     [t("targetCol"),t("byCol"),t("ratingCol"),GX("rvText"),''].map(function(h){return '<th>'+h+'</th>'}).join("")+
     '</tr></thead><tbody>'+
     d.reviews.map(function(r){
       return '<tr><td>'+(r.target_name||"—")+'</td><td>'+(r.author_name||"—")+'</td>'+
       '<td class="ltr" style="color:var(--gold)">'+stars(r.stars)+'</td>'+
       '<td style="max-width:320px;white-space:normal;color:var(--grey)">'+(r.body?esc(r.body):'<span style="opacity:.5">—</span>')+'</td>'+
       '<td>'+(can("reviews.delete")?'<button class="ab bad" data-delreview="'+r.id+'">'+t("del")+'</button>':'')+'</td></tr>'}).join("")+
     '</tbody></table></div>'
   : '<div class="done2"><b>'+t("noReviewsAdmin")+'</b></div>';
 }

 else if(ADM.tab==="stats"){ body = adminAnalyticsBody(); }

 else if(ADM.tab==="geo"){ body = geoAdminBody(); }
 else if(ADM.tab==="types"){ body = typesAdminBody(); }
 else if(ADM.tab==="guides"){ body = guidesAdminBody(); }
 else if(ADM.tab==="countries"){ body = adminCountriesBody(); }
 else if(ADM.tab==="banners"){ body = hsStudioHtml("banners"); }
 else if(ADM.tab==="contact"){ body = hsStudioHtml("contact"); }
 else if(ADM.tab==="design"){ body = hsStudioHtml("design"); }
 else if(ADM.tab==="audit"){ body=adminAuditBody() }
 else if(ADM.tab==="storage"){
  var mlOk=can("x.media_limits"), mlDis=mlOk?'':' disabled', mlNote='<div class="hintx" data-mlnote style="margin-top:4px">'+GX("mediaLimNo")+'</div>';   // 2026-12-19: the photo/video limits are the main admin's, or an admin given the switch
  body = adminStorageBody('<div class="blk" style="margin-top:16px"><h3>'+t("storageLimitH")+'</h3><div class="in">'+
    '<div class="hintx" style="margin-bottom:10px">'+t("storageLimitHint")+'</div>'+
    '<div class="fl"><label>'+t("storageLimitL")+'</label>'+
     '<input id="scStorageLimit" type="number" min="1" value="'+(SITE.storage_limit_mb!=null?SITE.storage_limit_mb:1024)+'"></div>'+
    '<button class="ab ok" id="scStorageLimitSave">'+t("save")+'</button>'+
    '<span style="font-size:12.5px;color:var(--ok);margin-inline-start:8px" id="scStorageLimitMsg"></span>'+
   '</div></div>'+
   '<div class="blk"><h3>'+GX("photoSetH")+'</h3><div class="in">'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("photoSetHint")+'</div>'+
    '<div class="hintx" style="margin:0 0 6px;font-weight:700;color:var(--ink)">'+GX("photoMaxNL")+'</div>'+
    '<div class="row"><div class="fl"><label>'+GX("limMembersL")+'</label><input id="scPhotoN" type="number" min="1" max="50" inputmode="numeric" value="'+(typeof photoMax==="function"?photoMax("member"):20)+'"'+mlDis+'></div>'+
    '<div class="fl"><label>'+GX("limAdminsL")+'</label><input id="scPhotoNA" type="number" min="1" max="50" inputmode="numeric" value="'+(typeof photoMax==="function"?photoMax("admin"):20)+'"'+mlDis+'></div></div>'+
    '<div class="hintx" style="margin:0 0 10px">'+GX("limAdminsHint")+'</div>'+
    (mlOk?'<button class="ab ok" id="scPhotoSave">'+t("save")+'</button>'+
    '<span style="font-size:12.5px;color:var(--ok);margin-inline-start:8px" id="scPhotoMsg"></span>':mlNote)+
   '</div></div>'+
   '<div class="blk"><h3>'+GX("videoSetH")+'</h3><div class="in">'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("videoSetHint")+'</div>'+
    '<label style="display:flex;gap:8px;align-items:center;font-size:14px;margin-bottom:10px"><input type="checkbox" id="scVideoOn"'+(videoCfg().on?' checked':'')+mlDis+'>'+GX("videoEnabledL")+'</label>'+
    '<div class="row"><div class="fl"><label>'+GX("videoMaxMbL")+'</label><input id="scVideoMb" type="number" min="5" max="100" value="'+videoCfg().mb+'"'+mlDis+'></div>'+
    '<div class="fl"><label>'+GX("videoMaxSL")+'</label><input id="scVideoS" type="number" min="10" max="600" value="'+videoCfg().s+'"'+mlDis+'></div></div>'+
    '<div class="hintx" style="margin:0 0 6px;font-weight:700;color:var(--ink)">'+GX("videoMaxNL")+'</div>'+
    '<div class="row"><div class="fl"><label>'+GX("limMembersL")+'</label><input id="scVideoN" type="number" min="1" max="5" inputmode="numeric" value="'+videoCfg("member").n+'"'+mlDis+'></div>'+
    '<div class="fl"><label>'+GX("limAdminsL")+'</label><input id="scVideoNA" type="number" min="1" max="5" inputmode="numeric" value="'+videoCfg("admin").n+'"'+mlDis+'></div></div>'+
    '<div class="hintx" style="margin:0 0 10px">'+GX("limAdminsHint")+'</div>'+
    (mlOk?'<button class="ab ok" id="scVideoSave">'+t("save")+'</button>'+
    '<span style="font-size:12.5px;color:var(--ok);margin-inline-start:8px" id="scVideoMsg"></span>':mlNote)+
   '</div></div>'+
   '<div class="blk"><h3>'+GX("priceReqH")+'</h3><div class="in">'+
    '<label style="display:flex;gap:8px;align-items:center;font-size:14px;margin-bottom:8px"><input type="checkbox" id="scPriceReq"'+(priceReq()?' checked':'')+'>'+GX("priceReqL")+'</label>'+
    '<label style="display:flex;gap:8px;align-items:center;font-size:14px;margin-bottom:8px"><input type="checkbox" id="scTabuReq"'+(tabuReq()?' checked':'')+'>'+GX("tabuReqL")+'</label>'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("priceReqHint")+'</div>'+
    '<button class="ab ok" id="scPriceReqSave">'+t("save")+'</button>'+
    '<span style="font-size:12.5px;color:var(--ok);margin-inline-start:8px" id="scPriceReqMsg"></span>'+
   '</div></div>'+
   '');
 }
 else if(ADM.tab==="settings"){
  var st2=ADM.settings;
  body = !st2 ? '<div class="done2"><b>'+t("loading")+'</b></div>' :
   (st2._error?'<div class="done2" style="margin-bottom:12px;border-color:var(--danger)"><b>'+GX("loadFailed")+'</b><div class="hintx">'+esc(st2._error)+'</div></div>':'')+
   '<div class="blk"><h3>'+t("approvalModeH")+'</h3><div class="in">'+
    '<label style="display:flex;align-items:center;gap:10px;cursor:pointer">'+
     '<input type="checkbox" id="aReqApproval"'+(st2.require_approval?" checked":"")+'>'+
     '<span>'+t("approvalModeL")+'</span></label>'+
    '<div class="hintx" style="margin-top:8px">'+t("approvalModeH2")+'</div>'+
    '<label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-top:14px">'+
     '<input type="checkbox" id="aAgencyAuto"'+(st2.agency_auto_approve!==false?" checked":"")+'>'+
     '<span>'+GX("agAutoApproveL")+'</span></label>'+
    '<div class="hintx" style="margin-top:8px">'+GX("agAutoApproveHint")+'</div>'+
    '<label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-top:14px">'+
     '<input type="checkbox" id="aPostAll"'+(GSX("verify_required_post",true)===false||GSX("verify_required_post",true)==="false"?" checked":"")+'>'+
     '<span>'+GX("postAllL")+'</span></label>'+
    '<div class="hintx" style="margin-top:8px">'+GX("postAllHint")+'</div>'+
    '<div style="font-size:12.5px;color:var(--ok);margin-top:8px" id="aSettingsMsg"></div>'+
   '</div></div>'+
   // 2026-12-02 owner: the listing duration, 1..12 months, for new listings only or for all (bk_admin_set_listing_expiry)
   '<div class="blk" style="margin-top:16px"><h3>'+GX("expH")+'</h3><div class="in" id="expCfg">'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("expHint")+' <b id="expNowTxt">'+GX("expNow").replace("{m}",expMonthsLabel(st2.listing_expiry_months||2))+'</b></div>'+
    '<div class="fl" style="max-width:260px"><label for="expMonths">'+GX("expL")+'</label><select id="expMonths">'+
     [1,2,3,4,5,6,7,8,9,10,11,12].map(function(n){ return '<option value="'+n+'"'+(n===(st2.listing_expiry_months||2)?' selected':'')+'>'+expMonthsLabel(n)+'</option>' }).join("")+'</select></div>'+
    '<label class="xcheck" style="margin:10px 0 2px"><input type="radio" name="expScope" id="expScopeNew" value="new" checked><span><b>'+GX("expScopeNew")+'</b></span></label>'+
    '<div class="hintx" style="margin:0 0 8px;padding-inline-start:26px">'+GX("expScopeNewH")+'</div>'+
    '<label class="xcheck" style="margin:6px 0 2px"><input type="radio" name="expScope" id="expScopeAll" value="all"><span><b>'+GX("expScopeAll")+'</b></span></label>'+
    '<div class="hintx" style="margin:0 0 10px;padding-inline-start:26px">'+GX("expScopeAllH")+'</div>'+
    '<div class="xactions"><button type="button" class="ab ok" id="expSave">'+t("save")+'</button><span class="xmsg" id="expMsg"></span></div>'+
   '</div></div>'+
   // maintenance switch: one for the whole site (global extras); admins and the panel are never covered
   '<div class="blk" style="margin-top:16px"><h3>'+GX("maintH")+'</h3><div class="in" id="maintCfg">'+
    '<label class="xcheck" style="margin:0 0 8px"><input type="checkbox" id="maintOn"'+(GSX("maintenance_on",false)===true||GSX("maintenance_on",false)==="true"?' checked':'')+'><span><b>'+GX("maintOn")+'</b></span></label>'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("maintHint")+' <a href="/?maintpreview=1" target="_blank" rel="noopener" style="font-weight:600">'+GX("maintPreview")+' ↗</a></div>'+
    '<div class="row"><div class="fl"><label>'+GX("maintMsgAr")+'</label><textarea id="maintMsgAr" rows="2" data-allow-autofill placeholder="'+esc(GX("maintPH"))+'">'+escOnce(GSX("maintenance_msg_ar",""))+'</textarea></div>'+
    '<div class="fl"><label>'+GX("maintMsgEn")+'</label><textarea id="maintMsgEn" rows="2" class="ltr" data-allow-autofill placeholder="'+esc(GX("maintPH"))+'">'+escOnce(GSX("maintenance_msg_en",""))+'</textarea></div></div>'+
    '<div class="xactions"><button type="button" class="ab'+(GSX("maintenance_on",false)===true||GSX("maintenance_on",false)==="true"?' bad':' ok')+'" id="maintSave">'+t("save")+'</button><span class="xmsg" id="maintMsg"></span></div>'+
   '</div></div>'+
   '<div class="blk" style="margin-top:16px"><h3>'+t("perMemberApproval")+'</h3><div class="in">'+
    '<div class="hintx">'+t("perMemberApprovalH")+'</div>'+
    (canTab("users")?'<button type="button" class="ab" data-goto="users" style="margin-top:8px">'+t("usersTab")+' ↗</button>':'')+
   '</div></div>'+
   (COUNTRY==="SY" ? '<div class="blk" style="margin-top:16px"><h3>'+t("sypRateH")+'</h3><div class="in">'+
    '<div class="hintx">'+t("sypRateHint")+'</div>'+
    '<div class="fl"><label>'+t("sypRateL")+'</label><input id="scSypRate" type="number" min="1" value="'+(SITE.syp_rate!=null?SITE.syp_rate:13500)+'"></div>'+
    '<div class="xactions"><button class="ab ok" id="scSypRateSave">'+t("save")+'</button><span class="xmsg" id="scSypRateMsg"></span></div>'+
   '</div></div>'
   : '<div class="blk" style="margin-top:16px"><h3>'+GX("cRates")+'</h3><div class="in"><div class="hintx">'+GX("ratesInCountries").replace("{c}",esc(countryName(countryOf(COUNTRY)||{})))+'</div>'+
    (ADM.isSuper?'<button type="button" class="ab" data-goto="countries" style="margin-top:8px">'+GX("countriesTab")+' ↗</button>':'')+'</div></div>')+
   // «سؤال العملة»: the first-visit sheet (curAsk in app.html) shows only while this is on; saved for the country on screen (owner 2026-11-11, off for now)
   '<div class="blk" style="margin-top:16px"><h3>'+GX("curAskAdmH")+'</h3><div class="in">'+
    '<div class="hintx">'+GX("curAskAdmHint")+'</div>'+
    '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px;font-size:14px"><span>'+GX("curAskAdmL")+'</span><label class="xswitch"><input type="checkbox" id="scCurAsk"'+(SXb("cur_ask_on",false)?' checked':'')+'><i></i></label><span class="xmsg" id="scCurAskMsg"></span></div>'+
   '</div></div>'+
   // «الرقم على بلاطات المحافظات»: areas (the default) or live listings — read by govCnt() and the home map's pins (owner 2026-11-11)
   '<div class="blk" style="margin-top:16px"><h3>'+GX("govCntH")+'</h3><div class="in">'+
    '<div class="hintx">'+GX("govCntHint")+'</div>'+
    '<div class="hs-seg" id="scGovCnt" style="margin-top:10px">'+[["areas",GX("govCntAreas")],["listings",GX("govCntListings")]].map(function(o){ return '<button type="button" data-govcnt="'+o[0]+'" class="'+(govCntMode()===o[0]?'on':'')+'">'+o[1]+'</button>' }).join("")+'</div>'+
   '</div></div>';
 }

 else if(ADM.tab==="msgs"){
  var alerts = ADM.alerts||[];
  body = '<div class="blk"><h3>'+t("recentAlertsH")+'</h3><div class="in">'+
   (alerts.length ? '<div class="onlinelist">'+alerts.map(function(n){
     var lbl = n.title==="new_feedback"?t("newFeedbackAlert"):n.title==="new_report"?t("newReportAlert"):n.title;
     return '<div class="onlinerow" style="align-items:center">'+
       '<a data-goto="'+(n.link||"").replace("/#/admin:","")+'" style="display:flex;align-items:center;gap:8px;flex:1;min-width:0">'+
       '<span class="onlinedot" style="background:'+(n.is_read?"var(--light)":"var(--danger)")+'"></span>'+
       '<span><b style="font-size:13px">'+lbl+'</b><br><span style="font-size:12px;color:var(--grey)">'+(n.body||"").slice(0,80)+'</span></span>'+
       '</a>'+
       '<span class="ltr" style="color:var(--light);font-size:11px;white-space:nowrap">'+when(n.created_at)+'</span>'+
       '<button class="ab bad" style="margin-inline-start:8px" data-delalert="'+n.id+'">'+t("deleteItem")+'</button>'+
      '</div>'}).join("")+'</div>'
    : '<div class="done2"><b>'+t("noAlerts")+'</b></div>')+
   '</div></div>'+
   '<div class="blk" style="margin-top:16px"><h3>'+t("sendNotifH")+'</h3><div class="in">'+
    '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-bottom:10px">'+
     '<input type="checkbox" id="notifAll"><span>'+t("sendToAll")+'</span></label>'+
    '<div class="fl" id="notifTargetWrap"><label>'+t("sendToOne")+'</label><select id="notifTarget">'+
     '<option value="">'+t("chooseMember")+'</option>'+
     (d.users||[]).map(function(u){return '<option value="'+u.id+'"'+(ADM.notifTargetUid===u.id?' selected':'')+'>'+esc(((u.name||"")+" "+(u.family_name||"")).trim())+' — '+esc(u.phone)+'</option>'}).join("")+
    '</select></div>'+
    '<div class="fl"><label>'+t("notifTitleL")+'</label><input id="notifTitle" autocomplete="off"></div>'+
    '<div class="fl"><label>'+t("notifBodyL")+'</label><textarea id="notifBody" maxlength="300"></textarea></div>'+
    '<div style="display:flex;gap:10px;align-items:center;margin-top:6px">'+
    '<button class="ab ok" id="notifSend">'+t("send")+'</button>'+
    '<span style="font-size:12.5px;color:var(--ok)" id="notifSendMsg"></span></div>'+
   '</div></div>';
 }

 else if(ADM.tab==="mainpage"){
  body = hsStudioHtml("home");
 }
 else if(ADM.tab==="photos"){
  // one media library covering every category the site stores files
  // for. "Listings" keeps the existing gallery (every listing photo,
  // click to open that listing) unchanged; the other three show
  // whatever's actually sitting in that category's own storage
  // folder — photos and videos together — with delete access, since
  // those aren't tied to a database row the way listing photos are.
  var mediaCat = ADM.mediaCategory||"listings";
  var catTabs = [["listings",t("listingsTab")],["ads",t("adsTab")],["banners",t("topBannerH")],["background",t("heroBgH")]];
  body = '<div class="pick" style="margin-bottom:14px">'+catTabs.map(function(c){
      return '<label><input type="radio" name="mediaCat" value="'+c[0]+'"'+(mediaCat===c[0]?" checked":"")+'><span>'+c[1]+'</span></label>'
    }).join("")+'</div>';
  ADM.mediaSearch = ADM.mediaSearch||{};
  var msKey = mediaCat, ms = ADM.mediaSearch[msKey] = ADM.mediaSearch[msKey]||{q:"",used:"",sort:"newest"};
  // one shared filter bar + grid renderer for all four categories, so
  // "search by number, used status, and upload date" behaves exactly
  // the same everywhere instead of four separately-built versions
  // that could each drift out of sync with each other over time
  ADM.mediaSelected = ADM.mediaSelected||{};
  var selSet = ADM.mediaSelected[msKey] = ADM.mediaSelected[msKey]||{};
  var renderMediaSection = function(items, opts){
    var q = (ms.q||"").trim().toLowerCase();
    var filtered = items.filter(function(it){
      if(q && admNormQ((it.label||"")+" "+(it.searchText||"")).indexOf(admNormQ(q))===-1) return false;   // admNormQ: ا/أ/إ/آ, ة/ه, ى/ي match (owner 2026-11-05)
      if(ms.used==="used" && !it.isUsed) return false;
      if(ms.used==="unused" && it.isUsed) return false;
      if(ms.type==="photo" && it.isVideo) return false;
      if(ms.type==="video" && !it.isVideo) return false;
      return true;
    });
    filtered.sort(function(a,b){
      var da=new Date(a.uploadedAt||0), db=new Date(b.uploadedAt||0);
      return ms.sort==="oldest" ? da-db : db-da;
    });
    var mKey="media_"+(ADM.mediaCategory||"listings"), mAll=filtered.length; filtered=filtered.slice(0,admShown(mKey,50));
    var dateFmt = function(d){ if(!d) return ""; var dt=new Date(d); return isNaN(dt) ? "" : dt.toISOString().slice(0,10) };
    // only a genuinely deletable (not-in-use) item is ever selectable
    // in the first place — an "in use" item never gets a checkbox at
    // all, so "select all" physically cannot catch one, filtered view
    // or not
    var selectable = filtered.filter(function(it){ return it.deletePath && !it.isUsed });
    var selectedCount = selectable.filter(function(it){ return selSet[it.deletePath] }).length;
    return '<div class="afilters" style="margin-bottom:10px">'+
      '<input id="msQ" dir="auto" value="'+(ms.q||"").replace(/"/g,"&quot;")+'" placeholder="'+opts.searchPh+'" class="asearch">'+
      '<select id="msUsed"><option value="">'+t("allFiles")+'</option>'+
       '<option value="used"'+(ms.used==="used"?" selected":"")+'>'+t("adStorageInUse")+'</option>'+
       '<option value="unused"'+(ms.used==="unused"?" selected":"")+'>'+t("notUsed")+'</option></select>'+
      '<select id="msType"><option value="">'+t("allTypes")+'</option>'+
       '<option value="photo"'+(ms.type==="photo"?" selected":"")+'>'+t("photosOnly")+'</option>'+
       '<option value="video"'+(ms.type==="video"?" selected":"")+'>'+t("videosOnly")+'</option></select>'+
      '<select id="msSort"><option value="newest"'+(ms.sort!=="oldest"?" selected":"")+'>'+t("newestFirst")+'</option>'+
       '<option value="oldest"'+(ms.sort==="oldest"?" selected":"")+'>'+t("oldestFirst")+'</option></select>'+
     '</div>'+
     (selectable.length ? '<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">'+
       '<label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer">'+
        '<input type="checkbox" id="msSelectAll"'+(selectedCount>0 && selectedCount===selectable.length?" checked":"")+
        '> '+t("selectAll")+' ('+selectable.length+')</label>'+
       (selectedCount ? '<button type="button" class="ab bad" id="msDeleteSelected">'+t("deleteSelectedN").replace("{n}",selectedCount)+'</button>' : '')+
      '</div>' : '')+
     (opts.loading ? '<div class="hintx">'+t("loading")+'</div>' :
      (!items.length ? '<div class="hintx">'+opts.emptyMsg+'</div>' :
       !filtered.length ? '<div class="hintx">'+t("noMatchingFiles")+'</div>' :
       '<div class="thumbs" style="grid-template-columns:repeat(auto-fill,minmax('+opts.thumbSize+'px,1fr))">'+
        filtered.map(function(it){
          var canSelect = it.deletePath && !it.isUsed;
          return '<div style="position:relative">'+
            (canSelect ? '<input type="checkbox" class="msItemCheck" data-selpath="'+it.deletePath+'"'+(selSet[it.deletePath]?" checked":"")+
              ' style="position:absolute;top:4px;inset-inline-start:4px;z-index:1;width:16px;height:16px">' : '')+
            '<a'+(it.viewerAttr||'')+' style="cursor:pointer;display:block;aspect-ratio:1/1;border-radius:8px;overflow:hidden;background:var(--page)">'+
             (it.isVideo ? '<video src="'+it.thumbUrl+'" muted style="width:100%;height:100%;object-fit:cover"></video>'
                         : '<img src="'+it.thumbUrl+'" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover">')+
            '</a>'+
            (it.label?'<span style="position:absolute;bottom:2px;inset-inline-start:4px;inset-inline-end:4px;font-size:10px;color:#fff;background:rgba(9,14,26,.65);border-radius:4px;padding:1px 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" class="ltr">'+esc(it.label)+(it.uploadedAt?' · '+dateFmt(it.uploadedAt):'')+'</span>':'')+
            (it.isUsed
             ? '<span class="aused" style="position:absolute;top:4px;inset-inline-start:4px;font-size:9px;font-weight:600;border-radius:4px;padding:1px 5px">'+t("adStorageInUse")+'</span>'
             : (it.deletePath&&can("photos.delete")?'<button type="button" class="ab bad" data-delfile="'+it.deletePath+'" style="position:absolute;top:4px;inset-inline-end:4px;padding:2px 7px;font-size:11px">'+t("del")+'</button>':''))+
          '</div>';
        }).join("")+
       '</div>'+admMoreBtn(mAll,admShown(mKey,50),mKey,50)));
  };
  if(mediaCat==="listings"){
    var photos = ADM.photosList||[];
    // listing_photos itself doesn't carry the listing's own reference
    // number, so it's looked up here from the dashboard's already-
    // loaded listings data rather than adding a second query. A photo
    // whose listing no longer shows up there (deleted/removed) is the
    // "not used" case — everything else is still attached to a real,
    // present listing
    var refById = {};
    (d.listings||[]).forEach(function(l){ refById[l.id] = l.ref||String(l.id) });
    var listingItems = photos.map(function(p,i){
      var ref = refById[p.listing_id]||p.ref||"";
      return {thumbUrl:p.thumb_url||p.url, isVideo:false, label:ref, uploadedAt:p.created_at,
        isUsed:!!ref, viewerAttr:' data-openphoto="'+i+'"'};
    });
    body += renderMediaSection(listingItems, {searchPh:t("searchByListingNo"), emptyMsg:t("noPhotosYet"), thumbSize:130, loading:ADM._photosLoading});
    if(ADM.viewingPhotoIdx!=null && photos[ADM.viewingPhotoIdx]){
      var vp = photos[ADM.viewingPhotoIdx];
      body += '<div class="lightbox" id="photoViewerOverlay">'+
        '<button type="button" class="lb-close" id="photoViewerClose" aria-label="'+t("cancel")+'">✕</button>'+
        '<img class="lb-img" src="'+vp.url+'" alt="">'+
        '<div style="position:absolute;bottom:60px;display:flex;gap:10px">'+
         '<a class="btn-n" href="'+vp.url+'" download target="_blank" rel="noopener">'+t("saveToDevice")+'</a>'+
         (can("photos.delete")?'<button type="button" class="ab bad" id="photoViewerDelete">'+t("del")+'</button>':'')+
        '</div></div>';
    }
  } else {
    // "in use" is only a meaningful concept for ads (a photo can
    // still be attached to a live ad slot) — banners/background just
    // hold whatever the current setting points at, computed the same
    // way, so a stray older upload doesn't get wrongly protected.
    // Ad squares also get a slot-number label when one is attached.
    var usedUrls = ((ADM.mediaUsed||{})[mediaCat]||[]).slice(), slotByUrl = {};
    if(mediaCat==="ads"){
      (ADM.adSlots||[]).forEach(function(a){
        if(a.image_url){ usedUrls.push(a.image_url); slotByUrl[a.image_url]=a.position||a.id }
        if(a.image_urls) a.image_urls.forEach(function(u){ usedUrls.push(u); slotByUrl[u]=a.position||a.id });
      });
    } else if(mediaCat==="banners"){
      bannersConfig().forEach(function(cfg,bi){ (cfg.items||[]).forEach(function(it){ if(it.url){ usedUrls.push(it.url); slotByUrl[it.url]=bi+1 } }) });
    } else if(mediaCat==="background"){
      if(SITE.hero_bg_video_url) usedUrls.push(SITE.hero_bg_video_url);
      if(SITE.hero_bg_photo_url) usedUrls.push(SITE.hero_bg_photo_url);
    }
    var files = (ADM.mediaFiles&&ADM.mediaFiles[mediaCat])||[];
    var otherItems = files.map(function(f){
      var used = usedUrls.indexOf(f.publicUrl)>-1;
      return {thumbUrl:f.publicUrl, isVideo:f.isVideo, uploadedAt:f.uploadedAt, isUsed:used,
        label: (mediaCat==="ads"||mediaCat==="banners") && slotByUrl[f.publicUrl]!=null ? "#"+slotByUrl[f.publicUrl] : "",
        searchText: String(f.path||"").split("/").pop(), deletePath: f.path};
    });
    body += renderMediaSection(otherItems, {searchPh: mediaCat==="ads" ? t("searchByAdNo") : t("searchFiles"),
      emptyMsg:t("adStorageEmpty"), thumbSize:110, loading:ADM._mediaLoading===mediaCat});
  }
 }

 else if(ADM.tab==="ads"){ body = hsStudioHtml("ads"); }

 else if(ADM.tab==="engage"){ body = adminEngageBody(); }
 else if(ADM.tab==="bookhub"){ body = bkhHubBody(); }
 else if(ADM.tab==="sup_inbox"){ body = supInboxBody(); }
 else if(ADM.tab==="sup_team"){ body = supTeamBody(); }
 else if(ADM.tab==="sup_cfg"){ body = supCfgBody(); }
 else if(ADM.tab==="placements"){ body = adminPlacementsBody(); }
 else if(ADM.tab==="promopage"){ body = adminPromoPageBody(); }
 else if(ADM.tab==="services_adm"){ body = adminServicesBody(); }
 else if(ADM.tab==="campaigns"){ body = adminCampaignsBody(); }
 else if(ADM.tab==="intake"){ body = adminIntakeBody("drafts"); }
 else if(ADM.tab==="intake_cfg"){ body = adminIntakeBody("cfg"); }
 else if(ADM.tab==="bot_chats"){ body = ikChatsBlock(); }
 else if(ADM.tab==="agencies_adm"){ body = adminAgenciesBody(); }
 else if(ADM.tab==="projects_adm"){ body = adminProjectsBody(); }
 else if(ADM.tab==="wanted_adm"){ body = adminWantedBody(); }
 else if(ADM.tab==="featured"){ body = adminPromoBody(); }
 else if(ADM.tab==="social"){ body = adminSocialBody(); }
 else if(ADM.tab==="maps"){ body = adminMapsBody(); }

 else if(ADM.tab==="danger"){
  body = '<div class="done2" style="margin-bottom:14px;text-align:start"><b>'+GX("dzScopeNote").replace("{c}", ADM.scope==="ALL"?GX("cAll"):esc(countryName(countryOf(COUNTRY)||{})))+'</b></div>'+
   '<div class="blk"><h3>'+t("backupH")+'</h3><div class="in">'+
   '<div class="hintx" style="margin-bottom:10px">'+t("backupHint")+'</div>'+
   '<button class="btn-n" id="dzBackupBtn">'+t("backupBtn")+'</button>'+
   '<span id="dzBackupMsg" style="font-size:12.5px;color:var(--ok);margin-inline-start:8px"></span>'+
  '</div></div>'+
  '<div class="blk dzblk" style="margin-top:16px"><h3 style="color:var(--danger)">'+t("restoreH")+'</h3><div class="in">'+
   '<div class="hintx" style="margin-bottom:14px">'+t("restoreHint")+'</div>'+
   (!ADM.restoreUnlocked ?
    '<button class="ab bad" id="dzRestoreUnlockBtn">'+t("restoreUnlockBtn")+'</button>'
    :
    '<div class="dzconfirm">'+
     '<div class="fl"><label>'+t("restoreFileL")+'</label><input type="file" id="dzRestoreFile" accept="application/json"></div>'+
     '<div class="hintx" id="dzRestorePreview" style="margin-bottom:8px">'+ADM.restoreFileInfo+'</div>'+
     '<div class="hintx" style="margin-bottom:8px;color:var(--danger)">'+t("dangerTypeHintRestore")+'</div>'+
     '<input id="dzRestoreConfirmText" placeholder="RESTORE FROM BACKUP" class="ltr" style="margin-bottom:10px">'+
     '<div style="display:flex;gap:10px">'+
      '<button class="ab bad" id="dzRestoreBtn" disabled>'+t("restoreBtn")+'</button>'+
      '<button class="ab" id="dzRestoreCancelBtn">'+t("cancel")+'</button>'+
     '</div>'+
     '<span id="dzRestoreMsg" style="font-size:12.5px;color:var(--danger);display:block;margin-top:8px"></span>'+
    '</div>')+
  '</div></div>'+
  '<div class="blk dzblk" style="margin-top:24px"><h3 style="color:var(--danger)">'+t("dangerH")+'</h3><div class="in">'+
   '<div class="hintx" style="margin-bottom:14px">'+t("dangerHint")+'</div>'+
   (!ADM.dangerUnlocked ?
    '<button class="ab bad" id="dzUnlockBtn">'+t("dangerUnlockBtn")+'</button>'
    :
    '<div class="dzconfirm" style="max-width:420px">'+
     '<button class="ab" id="dzCancelBtn" style="margin-bottom:16px">'+t("cancel")+'</button>'+

     '<div style="margin-bottom:20px"><b style="display:block;margin-bottom:6px;font-size:13.5px">'+t("dangerResetBtn")+'</b>'+
     '<div class="hintx" style="margin-bottom:8px;color:var(--danger)">'+t("dangerTypeHint")+'</div>'+
     '<input id="dzConfirmText" placeholder="DELETE ALL LISTINGS" class="ltr" style="margin-bottom:8px">'+
     '<button class="ab bad" id="dzResetBtn" disabled>'+t("dangerResetBtn")+'</button>'+
     '<span id="dzResetMsg" style="font-size:12.5px;color:var(--danger);display:block;margin-top:6px"></span></div>'+

     '<div style="margin-bottom:20px;padding-top:16px;border-top:1px solid var(--line)"><b style="display:block;margin-bottom:6px;font-size:13.5px">'+t("dangerAdsBtn")+'</b>'+
     '<div class="hintx" style="margin-bottom:8px;color:var(--danger)">'+t("dangerTypeHintAds")+'</div>'+
     '<input id="dzAdsConfirmText" placeholder="DELETE ALL AD SQUARES" class="ltr" style="margin-bottom:8px">'+
     '<button class="ab bad" id="dzAdsBtn" disabled>'+t("dangerAdsBtn")+'</button>'+
     '<span id="dzAdsMsg" style="font-size:12.5px;color:var(--danger);display:block;margin-top:6px"></span></div>'+

     '<div style="padding-top:16px;border-top:1px solid var(--line)"><b style="display:block;margin-bottom:6px;font-size:13.5px">'+t("dangerUsersBtn")+'</b>'+
     '<div class="hintx" style="margin-bottom:8px;color:var(--danger)">'+t("dangerTypeHintUsers")+'</div>'+
     '<input id="dzUsersConfirmText" placeholder="DELETE ALL USERS" class="ltr" style="margin-bottom:8px">'+
     '<button class="ab bad" id="dzUsersBtn" disabled>'+t("dangerUsersBtn")+'</button>'+
     '<span id="dzUsersMsg" style="font-size:12.5px;color:var(--danger);display:block;margin-top:6px"></span></div>'+
    '</div>')+
  '</div></div>';
 }

 else if(ADM.tab==="admins"){ body = admAdminsHtml(); }   // rebuilt 2026-11-28, see admAdminsHtml
 if(false){ body=(0,'<div class="atable"><table><thead><tr>'+
    [t("contactName"),t("mobile"),t("permissionsL"),GX("admCountriesL"),''].map(function(h){return '<th>'+h+'</th>'}).join("")+
    '</tr></thead><tbody>'+
    admins.map(function(a){
      var nm=((a.name||"")+" "+(a.family_name||"")).trim();
      var editing = ADM.editPermsFor===a.id;
      var rows='<tr><td>'+nm+(a.is_super_admin?' <span class="lvl lvl-vip">'+t("superAdmin")+'</span>':'')+'</td>'+
        '<td class="ltr">'+a.phone+'</td>'+
        '<td>'+(a.is_super_admin?t("allPermissions"):(a.permissions&&a.permissions.length?a.permissions.map(function(p){return t("perm_"+p)}).join(", "):"—"))+'</td>'+
        '<td>'+(a.admin_countries&&a.admin_countries.length?a.admin_countries.map(function(cc){ return flagOf(cc)+' '+esc(cc) }).join(" · "):GX("cAll"))+'</td>'+
        '<td style="white-space:nowrap">'+
         (a.is_super_admin?"":'<button class="ab" data-editperms="'+a.id+'">'+t("edit")+'</button>'+
          '<button class="ab bad" data-removeadmin="'+a.id+'">'+t("removeAdmin")+'</button>')+
        '</td></tr>';
      if(editing){
        rows += '<tr><td colspan="5" style="background:var(--page)"><div style="padding:14px 10px">'+
         '<b style="font-size:13.5px">'+t("permissionsL")+' — '+nm+'</b>'+
         '<div class="chkgrid" style="margin-top:8px">'+
          permKeys.map(function(p){return '<label><input type="checkbox" class="editPerm" value="'+p+'"'+
            ((a.permissions||[]).indexOf(p)>-1?" checked":"")+'> '+t("perm_"+p)+'</label>'}).join("")+
         '</div>'+
         '<b style="font-size:13.5px;display:block;margin-top:12px">'+GX("admCountriesL")+'</b><div class="hintx">'+GX("admCountriesHint")+'</div>'+
         '<div class="chkgrid" style="margin-top:6px">'+(ADM.countries||[]).map(function(c){return '<label><input type="checkbox" class="editCountry" value="'+escOnce(c.code)+'"'+((a.admin_countries||[]).indexOf(c.code)>-1?" checked":"")+'> '+flagOf(c.code)+' '+esc(countryName(c))+'</label>'}).join("")+'</div>'+
         '<div style="display:flex;gap:10px;align-items:center;margin-top:8px">'+
         '<button class="ab ok" data-saveperms="'+a.id+'">'+t("save")+'</button>'+
         '<button class="ab" id="aEditPermsCancel">'+t("cancel")+'</button></div>'+
        '</div></td></tr>';
      }
      return rows}).join("")+'</tbody></table></div>');
 }

 var sec=function(label,items,key,hasActive){ if(!items.some(Boolean)) return ''; var folded=!!ADM_FOLDS[key] && !hasActive;
   return '<div class="asidebar-group'+(folded?' folded':'')+'" data-gkey="'+key+'"><button type="button" class="asidebar-label" aria-expanded="'+(folded?'false':'true')+'">'+label+'<span class="asidebar-chev" aria-hidden="true">›</span></button>'+
   '<div class="asidebar-items">'+items.join("")+'</div></div>' };

 // ── navigation (redesign 2026-10-16, Shopify-style) ─────────────────────────────────────────────────────────────
 // eight sections + settings at the bottom; a section's pages show under it in the sidebar (desktop) and as a row of
 // tabs over the page (phone). Every page key is unchanged.
 var openTk=(ADM.tickets||[]).filter(function(x){ return x.status!=="done" }).length, td=ADM.todo||{};
 var dueOut=(ADM.out||[]).filter(function(o){ return o.next_at&&new Date(o.next_at)<=new Date()&&o.stage!=="active"&&o.stage!=="declined" }).length||null;
 var LBL={dashboard:t("dashboardTab"), listings:GX("navAllListings"), intake:aaL({ar:"المسودّات",en:"Drafts",de:"Entwürfe"}), bot_chats:aaL({ar:"محادثات واتساب",en:"WhatsApp chats",de:"WhatsApp-Chats"}), reports:t("reportsTab"), photos:GX("tMedia"),
   wanted_adm:GX("tWanted"), users:t("usersTab"), agencies_adm:GX("tAgencies"), reviews:t("reviewsTab"), house:GX("tHouse"),
   inquiries_adm:admInqT("tab"), lperf:admLpT("tab"), feedback:t("feedbackTab"), tickets:GX("ticketsTab"), msgs:t("msgsNotifTab"), campaigns:GX("tCampaigns"), outreach:GX("tOutreach"),
   featured:GX("tPromote"), ads:t("adsTab"), banners:GX("tBanners"), engage:GX("tEngage"), placements:GX("tPlacements"), promopage:GX("tPromoPage"), bookhub:aaL(BKH_NAME), services_adm:GX("tServicesAdm"), social:GX("tSocial"), projects_adm:GX("tProjects"),
   stats:GX("navAnalytics"), guides:GX("tGuides"), mainpage:t("mainPageTab"), design:GX("tDesign"), contact:GX("tContact"),
   sup_inbox:supT("inbox"), sup_team:supT("team"), sup_cfg:supT("cfg"), settings:GX("navGeneral"), intake_cfg:aaL({ar:"إعدادات البوت",en:"Bot settings",de:"Bot-Einstellungen"}), countries:GX("countriesTab"), geo:GX("geoTab"), maps:GX("tMaps"), types:GX("ptTab"), admins:t("adminsTab"), audit:GX("tAudit"), storage:GX("tStorage"), danger:t("dangerTab")};
 ADM._LBL=LBL;   // the admins page lists the pages a set of permissions opens
 // badges count only what waits for the admin (pending, unread, due) — never totals
 var BADGE={listings:td.pending_listings||s.pending||null, intake:td.intake_review||null, reports:s.openReports||null, wanted_adm:td.pending_wanted||null, users:td.verify_pending||null,
   feedback:s.openFeedback||null, tickets:openTk||null, msgs:ADM.alertsUnread||null, outreach:dueOut, social:(ADM._promoDue||[]).length||null};
 var TOP=[["dashboard",LBL.dashboard,AICO.dash],["g_listings",GX("navListings"),AICO.listings],["g_bot",aaL({ar:"البوت",en:"Bot",de:"Bot"}),AICO.contact||AICO.chat],["g_people",t("navPeople"),AICO.users],
   ["g_msgs",GX("navMsgs"),AICO.bell],["g_support",supT("sec"),AICO.chat],["g_mkt",{ar:"التسويق",en:"Marketing",de:"Marketing"}[L]||"Marketing",AICO.megaphone],["g_stats",LBL.stats,AICO.chart],["g_site",GX("navWebsite"),AICO.home2],["g_settings",GX("navSettings"),AICO.gear],["g_system",{ar:"النظام",en:"System",de:"System"}[L]||"System",AICO.shield]];
 var secBadge=function(k){ if(!ADM_GROUPS[k]) return BADGE[k]||null; var n=0; ADM_GROUPS[k].forEach(function(p){ if(p!=="social"&&canTab(p)&&BADGE[p]) n+=+BADGE[p]||0 }); return n||null };   // owner 2026-11-07: «403» on marketing was the social to-do list
 // the panel search's page index: every page, with its section as "where"
 var NAV=TOP.map(function(x){ return {g:x[1], items:(ADM_GROUPS[x[0]]||[x[0]]).concat(x[0]==="g_mkt"?BKH_TABS:[]).map(function(k){ return [k, LBL[k]||x[1], BADGE[k]||null, x[2], canTab(k)] })} });
 ADM._navIndex=admNavIndex(NAV,{});
 var curGroupKey=admGroupOf(ADM.tab); if(curGroupKey){ ADM._sub=ADM._sub||{}; ADM._sub[curGroupKey]=ADM.tab }
 var curLabel=(BKH_TABS.indexOf(ADM.tab)>-1?LBL.bookhub:LBL[ADM.tab])||t("adminPanel"), curGroup="";
 TOP.forEach(function(x){ if(x[0]===curGroupKey) curGroup=x[1] });
 var subBar = curGroupKey ? '<div class="asubtabs">'+ADM_GROUPS[curGroupKey].filter(canTab).map(function(k){ return '<button type="button" class="'+(bkhTabOn(k)?'on':'')+'" data-atab="'+k+'">'+LBL[k]+(BADGE[k]?'<span class="abadge2">'+BADGE[k]+'</span>':'')+'</button>' }).join("")+'</div>' : '';
 var sideHtml=TOP.filter(function(x){ return canTab(x[0]) }).map(function(x){ var grp=ADM_GROUPS[x[0]], open=x[0]===ADM.tab||x[0]===curGroupKey, b=secBadge(x[0]);
   var saved=admNavOpen(), unf=grp && (saved.length ? saved[0]===x[0] : open);
   return (x[0]==="g_settings"?'<div class="asidebar-sp"></div>':'')+
     (grp?'<a class="atop agrp'+(open?' on':'')+(unf?' unf':'')+'" data-agrp="'+x[0]+'" role="button" aria-expanded="'+(unf?'true':'false')+'" tabindex="0"><span class="aicon">'+x[2]+'</span><span>'+x[1]+'</span>'+(b?'<span class="abadge2"'+(unf?' hidden':'')+'>'+b+'</span>':'')+'<span class="agrp-chev" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></span></a>'
         :'<a class="atop'+(open?' on':'')+'" data-atab="'+x[0]+'"><span class="aicon">'+x[2]+'</span><span>'+x[1]+'</span>'+(b&&!open?'<span class="abadge2">'+b+'</span>':'')+'</a>')+
     (grp?'<div class="asub'+(unf?' open':'')+'">'+grp.filter(canTab).map(function(k){ return '<a class="'+(bkhTabOn(k)?'on':'')+'" data-atab="'+k+'"><span>'+LBL[k]+'</span>'+(BADGE[k]?'<span class="abadge2">'+BADGE[k]+'</span>':'')+'</a>' }).join("")+'</div>':'') }).join("");
 // phone: a bottom bar with the four daily places + «المزيد» (the rest, the language, night mode, the site, sign out)
 var botTab=function(k,label,icon){ var on=k===ADM.tab||(k===curGroupKey&&ADM.tab!=="wanted_adm"), b=secBadge(k); return '<a class="'+(on?'on':'')+'" data-atab="'+k+'">'+icon+'<span>'+label+'</span>'+(b?'<i>'+b+'</i>':'')+'</a>' };
 var moreOn=["g_bot","g_people","g_mkt","stats","g_site","g_settings","g_system"].indexOf(curGroupKey||ADM.tab)>-1;
 var themeNow=admTheme();
 var bottomBar='<nav class="abot" aria-label="'+esc(GX("navMenu"))+'">'+botTab("dashboard",LBL.dashboard,AICO.dash)+botTab("g_listings",GX("navListings"),AICO.listings)+botTab("wanted_adm",GX("navRequestsShort"),AICO.search)+botTab("g_msgs",GX("navMsgs"),AICO.bell)+
   '<button type="button" id="aMoreBtn" class="'+(moreOn?'on':'')+'">'+AICO.more+'<span>'+GX("navMore")+'</span></button></nav>';
 var moreSheet='<div class="amore" id="aMore" hidden><div class="amore-in"><div class="amore-h"><b>'+GX("navMore")+'</b><button type="button" class="ab" id="aMoreX" aria-label="×">×</button></div>'+
   '<div class="amore-list">'+TOP.filter(function(x){ return ["g_bot","g_people","g_mkt","stats","g_site","g_settings","g_system"].indexOf(x[0])>-1 && canTab(x[0]) }).map(function(x){ var b=secBadge(x[0]); return '<a data-atab="'+x[0]+'"><span class="aicon">'+x[2]+'</span><span>'+x[1]+'</span>'+(b?'<span class="abadge2">'+b+'</span>':'')+'<span class="amore-chev">‹</span></a>' }).join("")+'</div>'+
   '<div class="amore-h2">'+GX("themeL")+'</div><div class="aseg" id="aThemeSeg">'+[["light",GX("themeLight")],["dark",GX("themeDark")],["",GX("themeAuto")]].map(function(o){ return '<button type="button" data-theme="'+o[0]+'" class="'+(themeNow===o[0]?'on':'')+'">'+o[1]+'</button>' }).join("")+'</div>'+
   '<div class="amore-h2">'+GX("aLang")+'</div><div class="aseg">'+["ar","en","de"].map(function(k){ return '<button type="button" data-alang="'+k+'" class="'+(k===L?'on':'')+'">'+D.I18N[k].name+'</button>' }).join("")+'</div>'+
   '<div class="amore-acts"><button type="button" class="ab" data-moreclick="adViewSite">'+AICO.eye+'<span>'+t("viewSiteAsUser")+'</span></button><button type="button" class="ab" data-moreclick="adOut">'+AICO.out+'<span>'+t("logout")+'</span></button></div>'+
 '</div></div>';
 var initial=((ADM.meName||"?").trim().charAt(0)||"?");
 admApplyTheme();
 return '<div class="adm">'+
  '<header class="adm-top">'+
   '<button class="adm-burger" id="aSidebarToggle" aria-label="'+t("menu")+'">≡</button>'+
   '<div class="adm-brand"><span class="adm-logo">'+CONFIG.brand+'</span><span class="adm-sub">'+t("adminPanel")+'</span></div>'+
   ((GSX("maintenance_on",false)===true||GSX("maintenance_on",false)==="true")?'<button type="button" class="adm-maint" data-atab="settings" title="'+esc(GX("maintBadgeHint"))+'">🛠 '+GX("maintBadge")+'</button>':'')+
   '<button type="button" class="ab adm-qbtn" id="aSearchBtn" aria-label="'+esc(GX("aNavSearch"))+'">'+AICO.search+'</button>'+
   '<label class="adm-q">'+AICO.search+'<input id="aNavQ" dir="auto" placeholder="'+GX("aNavSearch")+'" autocomplete="off"><div class="anav-hits" id="aNavHits" hidden></div></label>'+
   '<div class="adm-actions">'+
    adminCountrySelHtml()+'<select class="adm-lang" id="aLang" aria-label="'+GX("aLang")+'">'+["ar","en","de"].map(function(k){ return '<option value="'+k+'"'+(k===L?' selected':'')+'>'+D.I18N[k].name+'</option>' }).join("")+'</select>'+
    adminBellHtml()+
    '<button type="button" class="ab adm-theme" id="aTheme" title="'+esc(GX("themeL"))+'" aria-label="'+esc(GX("themeL"))+'">'+(admIsDark()?AICO.sun:AICO.moon)+'</button>'+
    '<button class="ab" id="adViewSite" title="'+t("viewSiteAsUser")+'">'+AICO.eye+'<span>'+t("viewSiteAsUser")+'</span></button>'+
    '<button class="ab" id="adRefresh" title="'+t("refresh")+'">'+AICO.refresh+'</button>'+
    '<button class="adm-me" id="aMyAccount" title="'+t("myAdminAccount")+'"><span class="ava2">'+initial+'</span><span class="adm-me-n">'+(ADM.meName||"")+'</span>'+(ADM.isSuper?'<i class="adm-super">'+t("superAdmin")+'</i>':'')+'</button>'+
    '<button class="ab" id="adOut" title="'+t("logout")+'">'+AICO.out+'<span>'+t("logout")+'</span></button>'+
   '</div></header>'+
  (ADM.myAccountOpen ? adminMeCard() : '')+(ADM.pm ? admPmHtml() : '')+
  '<div class="ashell">'+
   '<nav class="asidebar" id="aSidebar">'+sideHtml+'</nav>'+
   '<main class="acontent">'+(ADM.loadErr?'<div class="aloaderr" role="alert">'+GX("admLoadErr")+'</div>':ADM.token&&!ADM.data?'<div class="aloading">'+t("loading")+'</div>':'')+'<div class="apage-h"><div>'+'<div class="apage-crumb">'+curGroup+(ADM.scope==="ALL"?(curGroup?' · ':'')+'🌍 '+GX("cAll")+'</div>':COUNTRY!=="SY"?(curGroup?' · ':'')+flagOf(COUNTRY)+' '+esc(countryName(countryOf(COUNTRY)))+'</div>':'</div>')+'<h1>'+curLabel+'</h1>'+
    (GX_T["desc_"+ADM.tab]?'<p>'+GX("desc_"+ADM.tab)+'</p>':'')+'</div>'+adminCountryBar()+'</div>'+subBar+(BKH_TABS.indexOf(ADM.tab)>-1&&!HS_TABS[ADM.tab]?bkhStrip():'')+(ADM.tab==="settings"&&typeof admLegalCard==="function"?admLegalCard():'')+body+'</main>'+
  '</div>'+bottomBar+moreSheet+'</div>'}
// the admin edits a request (owner, 2026-10-16): every field, the areas as a searchable list — "no area" means the
// whole governorate, which is what the matching does. Saving sends nothing (bk_admin_wanted_edit).
function admWantedEdit(w){
  var old=$("#admWEd"); if(old) old.remove();
  var ov=document.createElement("div"); ov.className="admdm-ov"; ov.id="admWEd";
  var types0=(w.property_types&&w.property_types.length)?w.property_types:(w.property_type?[w.property_type]:[]);
  var typeKeys=Object.keys(D.TYPES).concat(types0.filter(function(k){ return !D.TYPES[k] }));   // a type the list no longer has stays visible
  var picked=(w.area_names||[]).slice();
  var fl=function(label,inner){ return '<div class="fl"><label>'+label+'</label>'+inner+'</div>' };
  var num=function(id,v){ return '<input type="number" id="'+id+'" class="ltr" min="0" value="'+(v==null||v===0?"":esc(String(v)))+'">' };
  ov.innerHTML='<div class="admdm admdm-wide"><div class="admdm-h"><b>'+GX("wFormEditT")+(w.ref?' · <span class="ltr">'+esc(w.ref)+'</span>':'')+'</b><button type="button" class="admdm-x" aria-label="×">×</button></div><div class="admdm-b">'+
    '<div class="row">'+fl(GX("f_wDeal"),'<select id="awDeal"><option value="sale"'+(w.deal!=="rent"?" selected":"")+'>'+GX("wBuyOpt")+'</option><option value="rent"'+(w.deal==="rent"?" selected":"")+'>'+GX("wRentOpt")+'</option></select>')+
      fl(t("gov")+' *','<select id="awGov"><option value="">'+GX("wPickGov")+'</option>'+Object.keys(D.GEO).map(function(g){ return '<option value="'+escOnce(g)+'"'+(w.gov_name===g?" selected":"")+'>'+gN(g)+'</option>' }).join("")+'</select>')+'</div>'+
    // types and areas as chips (the same .ag-pills the member's request form uses): tap to pick, tap again to drop
    fl(t("ptype"),'<div class="ag-pills sel" id="awTypes">'+typeKeys.map(function(k){ return '<button type="button" class="'+(types0.indexOf(k)>-1?"on":"")+'" data-awtype="'+esc(k)+'">'+esc(wTypeName(k)||k)+'</button>' }).join("")+'</div>')+
    fl(GX("f_wAreas"),'<div class="hintx" style="margin:0 0 6px">'+GX("wAreasHint")+'</div><div class="ag-pills" id="awPicked" style="margin-bottom:8px"></div>'+
      '<input id="awAreaQ" dir="auto" placeholder="'+esc(GX("wAreaSearch"))+'" autocomplete="off"><div class="ag-pills sel wrap" id="awAreas" style="margin-top:8px"></div>')+
    '<div class="row3">'+fl(GX("f_wBudgetMin"),num("awBmin",w.budget_min))+fl(GX("f_wBudgetMax"),num("awBmax",w.budget_max))+fl(GX("f_wCur"),curSelHtml("awCur",w.currency||"USD"))+'</div>'+
    '<div class="row3">'+fl(GX("f_wRooms"),num("awRooms",w.rooms_min))+fl(GX("f_wArea"),num("awM2",w.area_min))+
      '<div class="fl" id="awTabuF"'+(w.deal==="rent"?' style="display:none"':'')+'><label>'+GX("f_wTabu")+'</label><select id="awTabu"><option value="">'+GX("wAnyTabu")+'</option>'+Object.keys(D.TABU).map(function(k){ return '<option value="'+k+'"'+(w.tabu===k?" selected":"")+'>'+D.TABU[k][li()]+'</option>' }).join("")+'</select></div></div>'+
    fl(GX("f_wTitle"),'<input id="awTitle" maxlength="120" value="'+escOnce(w.title||"")+'">')+
    fl(GX("f_wDesc"),'<textarea id="awDesc" rows="4" maxlength="1500">'+escOnce(w.description||"")+'</textarea>')+
    '<div class="xactions"><button type="button" class="ab ok" id="awSave">'+t("save")+'</button><span class="xmsg" id="awMsg"></span></div>'+
    '<div class="hintx">'+GX("wAdmEditHint")+'</div>'+
  '</div></div>';
  document.body.appendChild(ov);
  var close=function(){ ov.remove() }; ov.querySelector(".admdm-x").onclick=close;
  var drawPicked=function(){ var box=$("#awPicked"); if(!box) return;
    box.innerHTML=picked.length ? picked.map(function(a){ return '<button type="button" class="on" data-awun="'+esc(a)+'">'+esc(aN(a))+' ✕</button>' }).join("") : '<span class="hintx" style="margin:0">'+GX("wAllAreas")+'</span>';
    box.querySelectorAll("[data-awun]").forEach(function(b){ b.onclick=function(){ var a=this.dataset.awun; picked=picked.filter(function(x){ return x!==a }); drawPicked(); drawAreas() } }) };
  var drawAreas=function(){ var box=$("#awAreas"), g=($("#awGov")||{}).value, q=(typeof admNormQ==="function"?admNormQ(($("#awAreaQ")||{}).value):"");
    var list=(g&&D.GEO[g])?D.GEO[g]:[];
    box.innerHTML=list.filter(function(a){ return !q || admNormQ(a+" "+aN(a)).indexOf(q)>-1 }).map(function(a){ return '<button type="button" class="'+(picked.indexOf(a)>-1?"on":"")+'" data-awarea="'+esc(a)+'">'+esc(aN(a))+'</button>' }).join("")||'<span class="hintx">'+(g?t("noResultsFor"):GX("wPickGov"))+'</span>';
    box.querySelectorAll("[data-awarea]").forEach(function(c){ c.onclick=function(){ var a=this.dataset.awarea, on=picked.indexOf(a)<0;
      if(on) picked.push(a); else picked=picked.filter(function(x){ return x!==a }); this.classList.toggle("on",on); drawPicked() } }) };
  $$("#awTypes [data-awtype]").forEach(function(b){ b.onclick=function(){ this.classList.toggle("on") } });
  // areas that belong to another governorate are dropped when the governorate changes (they could never match)
  $("#awGov").onchange=function(){ var list=D.GEO[this.value]||[]; picked=picked.filter(function(a){ return list.indexOf(a)>-1 }); drawPicked(); drawAreas() };
  $("#awAreaQ").oninput=drawAreas;
  $("#awDeal").onchange=function(){ var f=$("#awTabuF"); if(f) f.style.display=this.value==="rent"?"none":"" };
  drawPicked(); drawAreas();
  $("#awSave").onclick=async function(){ var m=$("#awMsg"), b=this, v=function(id){ return (($("#"+id)||{}).value||"").trim() };
    if(!v("awGov")){ m.style.color="var(--danger)"; m.textContent=GX("wNeedGov"); return }
    b.disabled=true; m.style.color=""; m.textContent=t("saving");
    var data={deal:v("awDeal"), gov_name:v("awGov"), area_names:picked.slice(), property_types:$$("#awTypes [data-awtype].on").map(function(c){ return c.dataset.awtype }),
      budget_min:v("awBmin"), budget_max:v("awBmax"), currency:v("awCur")||"USD", rooms_min:v("awRooms"), area_min:v("awM2"), tabu:v("awDeal")==="rent"?"":v("awTabu"), title:v("awTitle"), description:v("awDesc")};
    try{ await rpc("bk_admin_wanted_edit",{p_token:ADM.token,p_id:+w.id,p_data:data}); close(); admToast(GX("ik_saved")); ADM._wLoaded=false; if(typeof WANTED!=="undefined"){ WANTED=null; WANTEDONE=null } render() }
    catch(e){ b.disabled=false; m.style.color="var(--danger)"; m.textContent=e.message==="gov required"?GX("wNeedGov"):(e.message||"error") } };
}
function adminWantedBody(){
  var list=ADM_W; if(!list) return '<div class="blk"><div class="in adashempty">'+t("loading")+'</div></div>';
  if(!list.length) return '<div class="blk"><div class="in adashempty">'+GX("wNone")+'</div></div>';
  var pend=list.filter(function(w){ return w.status==="pending" }).length;
  return '<div class="blk"><h3>'+GX("tWanted")+(pend?' <span class="n">'+pend+'</span>':'')+'</h3><div class="in eng-in"><div class="elist">'+list.map(function(w){
    return '<div class="erow wrow"><div class="pjtitle">'+avatar(w.user_avatar,w.user_name,40,"aglogo")+'<div><b>'+scopeFlag(w.country_code)+wTitle(w)+'</b><small>'+(w.ref?'<span class="ltr" style="font-weight:700">'+esc(w.ref)+'</span> · ':'')+esc(w.user_name||"")+' · <span class="ltr">'+esc(w.user_phone||"")+'</span></small></div></div>'+
      '<div class="ewho">'+(w.deal==="rent"?GX("wRent"):GX("wBuy"))+' · '+(w.gov_name?gN(w.gov_name):GX("wAnywhere"))+'<small>'+((w.area_names||[]).length?(w.area_names||[]).map(aN).join("، "):GX("wAllAreas"))+'</small></div>'+
      '<div class="eclient">'+wBudgetText(w)+'<small>'+[wTypesText(w),w.rooms_min?GX("wRoomsN").replace("{n}",w.rooms_min):"",w.area_min?GX("wAreaN").replace("{n}",w.area_min):""].filter(Boolean).join(" · ")+'</small></div>'+
      '<div class="eperiod"><span class="ltr">'+String(w.created_at||"").slice(0,10)+'</span><small>'+GX("wViews").replace("{n}",'<span class="ltr">'+(w.views||0)+'</span>')+'</small></div>'+
      '<div class="est">'+wStatusPill(w.status,w.expired)+(w.featured?' <span class="vbadge">★</span>':'')+'</div>'+
      '<div class="eacts">'+(w.status!=="open"?'<button type="button" class="ab ok" data-wadm="'+w.id+':open">'+(w.status==="pending"?GX("agApprove"):GX("wOpenBtn"))+'</button>':'')+(w.status==="open"?'<button type="button" class="ab" data-wadm="'+w.id+':hidden">'+GX("agHide")+'</button>':'')+
        (w.status==="pending"?'<button type="button" class="ab bad" data-wadm="'+w.id+':rejected">'+GX("agReject")+'</button>':'')+'<button type="button" class="ab" data-wfeat="'+w.id+':'+(w.featured?"0":"1")+'">'+(w.featured?GX("wUnfeature"):GX("wFeature"))+'</button>'+
        (w.status==="open"?'<a class="ab" href="/wanted/'+w.id+'" target="_blank" rel="noopener">'+GX("agView")+'</a>':'')+'<button type="button" class="ab" data-wadedit="'+w.id+'">'+t("edit")+'</button>'+
        (w.status==="open"?'<button type="button" class="ab" data-wasend="'+w.id+':seeker">'+GX("wSendSeeker")+'</button><button type="button" class="ab" data-wasend="'+w.id+':owners">'+GX("wSendOwners")+'</button>':'')+
        (can("wanted.delete")?'<button type="button" class="ab bad" data-wadel="'+w.id+'">'+t("del")+'</button>':'')+'</div></div>' }).join("")+'</div></div></div>' }
function adminProjectsBody(){
  var list=ADM_PJ, ed=ADM.pjEdit;
  var editor = ed ? adminProjectEditor(ed) : '';
  var rows = !list ? '<div class="adashempty">'+t("loading")+'</div>' : !list.length ? '<div class="adashempty">'+GX("pjEmpty")+'</div>' :
    '<div class="elist">'+list.map(function(p){ var ph=(p.photos&&p.photos[0])||null; return '<div class="erow pjrow"><div class="pjtitle">'+(ph?'<img class="aglogo" src="'+esc(ph)+'" alt="">':'<span class="aglogo">'+AICO.building+'</span>')+'<div><b>'+scopeFlag(p.country_code)+esc(p.name)+'</b><small class="usub">'+esc(p.developer_name||"")+'</small></div></div>'+
      '<div class="ewho">'+[p.area_name?aN(p.area_name):"",p.gov_name?gN(p.gov_name):""].filter(Boolean).join("، ")+'<small>'+pjSt(p.status)+(p.delivery?' · '+esc(p.delivery):'')+'</small></div>'+
      '<div class="eclient">'+(p.price_from?'<span class="ltr">'+pjFmt(p.price_from)+'</span>':'—')+'<small>'+(Array.isArray(p.units)?p.units.length:0)+' '+GX("pjUnits")+'</small></div>'+
      '<div class="eperiod"><span class="ltr">'+(p.leads||0)+'</span> '+GX("pjLeads")+(p.new_leads?' <b class="mdw-badge" style="display:inline-grid">'+p.new_leads+'</b>':'')+'</div>'+
      '<div class="est"><span class="st st-'+(p.published?"live":"pending")+'">'+(p.published?GX("pjPublished"):GX("pjDraft"))+'</span>'+(p.featured?' <span class="vbadge">★</span>':'')+'</div>'+
      '<div class="eacts"><button type="button" class="ab" data-pjedit="'+p.id+'">'+t("edit")+'</button>'+(p.published?'<a class="ab" href="/project/'+p.id+'" target="_blank" rel="noopener">'+GX("agView")+'</a>':'')+'<button type="button" class="ab bad" data-pjdel="'+p.id+'">'+t("del")+'</button></div></div>' }).join("")+'</div>';
  var leads = ADM_PJL===null ? '' : '<div class="blk" style="margin-top:16px"><h3>'+GX("pjLeads")+(ADM_PJL.filter(function(l){ return !l.handled }).length?' <span class="n">'+ADM_PJL.filter(function(l){ return !l.handled }).length+'</span>':'')+'</h3><div class="in eng-in">'+
    (ADM_PJL.length?'<div class="elist">'+ADM_PJL.map(function(l){ return '<div class="erow pjlrow'+(l.handled?' done':'')+'"><div class="ewho"><b>'+esc(l.project_name||"")+'</b><small>'+esc(l.unit||"")+(l.plan?' · '+esc(l.plan):'')+'</small></div><div class="eclient">'+esc(l.name||"—")+'<small class="ltr">'+esc(l.phone||"")+'</small></div><div class="ewho"><small>'+esc(l.note||"")+'</small></div><div class="eperiod"><span class="ltr">'+String(l.created_at||"").slice(0,16).replace("T"," ")+'</span></div><div class="est"><span class="st st-'+(l.handled?"expired":"live")+'">'+(l.handled?GX("pjHandled"):GX("pjUnhandled"))+'</span></div><div class="eacts">'+(l.phone?'<a class="ab" href="https://wa.me/'+esc(l.phone.replace(/\D/g,""))+'" target="_blank" rel="noopener">WhatsApp</a>':'')+'<button type="button" class="ab" data-pjlead="'+l.id+':'+(l.handled?"0":"1")+'">'+(l.handled?GX("pjUnhandled"):GX("pjHandled"))+'</button></div></div>' }).join("")+'</div>':'<div class="adashempty">'+GX("pjNoLeads")+'</div>')+'</div></div>';
  return '<div class="dash-top"><button type="button" class="ab ok" id="pjNewBtn">'+GX("pjNew")+'</button></div>'+editor+'<div class="blk" style="margin-top:16px"><h3>'+GX("tProjects")+(list?' <span class="n">'+list.length+'</span>':'')+'</h3><div class="in eng-in">'+rows+'</div></div>'+leads;
}
function adminProjectEditor(p){
  var govs=Object.keys(D.GEO), areas=p.gov_name&&D.GEO[p.gov_name]?D.GEO[p.gov_name]:[];
  var f=function(label,key,type,attrs){ return '<div class="fl"><label>'+label+'</label><input data-allow-autofill data-pj="'+key+'" type="'+(type||"text")+'" value="'+escOnce(String(p[key]==null?"":p[key]))+'"'+(attrs||"")+'></div>' };
  var units=Array.isArray(p.units)?p.units:[], plans=Array.isArray(p.plans)?p.plans:[];
  return '<div class="blk" id="pjEditor" style="margin-top:16px"><h3>'+GX("pjEditT")+(p.id?' <small class="ltr" style="color:var(--light)">#'+p.id+'</small>':'')+'</h3><div class="in">'+
    '<div class="row">'+f(GX("pjName")+" *","name")+f(GX("pjDevName"),"developer_name")+'</div>'+
    '<div class="row"><div class="fl"><label>'+GX("pjDevLink")+'</label><select data-pj="developer_user_id"><option value="">—</option>'+(ADM_AG||[]).filter(function(a){ return a.status==="approved" }).map(function(a){ return '<option value="'+a.user_id+'"'+(p.developer_user_id===a.user_id?' selected':'')+'>'+escOnce(a.name)+'</option>' }).join("")+'</select></div>'+
     '<div class="fl"><label>'+GX("engStatus")+'</label><select data-pj="status">'+PJ_STATUSES.map(function(k){ return '<option value="'+k+'"'+((p.status||"soon")===k?' selected':'')+'>'+pjSt(k)+'</option>' }).join("")+'</select></div></div>'+
    '<div class="row3x"><div class="fl"><label>'+t("gov")+'</label><select data-pj="gov_name"><option value="">—</option>'+govs.map(function(g){ return '<option value="'+escOnce(g)+'"'+(p.gov_name===g?' selected':'')+'>'+gN(g)+'</option>' }).join("")+'</select></div>'+
     '<div class="fl"><label>'+t("area")+'</label><select data-pj="area_name"><option value="">—</option>'+areas.map(function(a){ return '<option value="'+escOnce(a)+'"'+(p.area_name===a?' selected':'')+'>'+aN(a)+'</option>' }).join("")+'</select></div>'+f(GX("f_agAddress"),"address")+'</div>'+
    '<div class="row3x">'+f("Lat","lat","number",' step="any" class="ltr"')+f("Lng","lng","number",' step="any" class="ltr"')+f(GX("pjDelivery"),"delivery",'text',' placeholder="'+(L==="ar"?"مثال: الربع الأول 2027":"e.g. Q1 2027")+'"')+'</div>'+
    '<div class="fsub">'+GX("pjHeadPlan")+'</div>'+
    '<div class="row3x">'+f(GX("pjFrom")+" (USD)","price_from","number",' min="0" class="ltr"')+f(GX("pjDown")+" ٪","down_pct","number",' min="0" max="100" class="ltr"')+f(GX("pjMonths").replace("{n}","").trim(),"months","number",' min="0" class="ltr"')+f(GX("pjHandover")+" ٪","handover_pct","number",' min="0" max="100" class="ltr"')+'</div>'+
    '<div class="fl"><label>'+GX("pjAbout")+'</label><textarea data-pj="description" data-allow-autofill>'+escOnce(p.description||"")+'</textarea></div>'+
    '<div class="fsub">'+GX("pjPhotos")+'</div>'+
    '<div class="hs-thumbs">'+(p.photos||[]).map(function(u,i){ return '<span class="pjthumb"><img src="'+escOnce(u)+'" alt=""><button type="button" data-pjrm="'+i+'">×</button></span>' }).join("")+'</div>'+
    '<div class="fl"><div class="hs-up"><input type="file" accept="image/*" multiple id="pjPhotoUp"></div><div class="hintx" id="pjUpMsg"></div></div>'+
    '<div class="fsub">'+GX("pjUnits")+'</div>'+
    '<div class="pjtbl"><div class="pjtr h"><span>'+GX("pjUnitType")+'</span><span>'+GX("pjArea")+'</span><span>'+GX("pjRooms")+'</span><span>'+GX("pjPrice")+' USD</span><span>'+GX("pjCount")+'</span><span></span></div>'+
     units.map(function(u,i){ return '<div class="pjtr"><input data-allow-autofill data-pju="'+i+':type" value="'+escOnce(u.type||"")+'"><input data-allow-autofill data-pju="'+i+':area_m2" type="number" class="ltr" value="'+escOnce(String(u.area_m2||""))+'"><input data-allow-autofill data-pju="'+i+':rooms" type="number" class="ltr" value="'+escOnce(String(u.rooms||""))+'"><input data-allow-autofill data-pju="'+i+':price_usd" type="number" class="ltr" value="'+escOnce(String(u.price_usd||""))+'"><input data-allow-autofill data-pju="'+i+':count" type="number" class="ltr" value="'+escOnce(String(u.count||""))+'"><button type="button" class="ab" data-pjurm="'+i+'">×</button></div>' }).join("")+
     '<button type="button" class="ab" id="pjAddUnit">'+GX("pjAddUnit")+'</button></div>'+
    '<div class="fsub">'+GX("pjPlan")+'</div>'+
    '<div class="pjtbl plans"><div class="pjtr h"><span>'+GX("pjPlanName")+'</span><span>'+GX("pjDown")+' ٪</span><span>'+GX("pjMonths").replace("{n}","").trim()+'</span><span>'+GX("pjHandover")+' ٪</span><span></span></div>'+
     plans.map(function(u,i){ return '<div class="pjtr"><input data-allow-autofill data-pjp="'+i+':name" value="'+escOnce(u.name||"")+'"><input data-allow-autofill data-pjp="'+i+':down_pct" type="number" class="ltr" value="'+escOnce(String(u.down_pct||""))+'"><input data-allow-autofill data-pjp="'+i+':months" type="number" class="ltr" value="'+escOnce(String(u.months||""))+'"><input data-allow-autofill data-pjp="'+i+':handover_pct" type="number" class="ltr" value="'+escOnce(String(u.handover_pct||""))+'"><button type="button" class="ab" data-pjprm="'+i+'">×</button></div>' }).join("")+
     '<button type="button" class="ab" id="pjAddPlan">'+GX("pjAddPlan")+'</button></div>'+
    '<div class="row"><label class="xcheck"><input type="checkbox" data-pj="published" data-pjbool="1"'+(p.published?' checked':'')+'><span>'+GX("pjPublished")+'</span></label><label class="xcheck"><input type="checkbox" data-pj="featured" data-pjbool="1"'+(p.featured?' checked':'')+'><span>'+GX("pjFeatured")+'</span></label></div>'+
    '<div class="xactions"><button class="ab ok" id="pjSave">'+t("save")+'</button><button class="ab" id="pjCancel">'+t("cancel")+'</button><span class="xmsg" id="pjMsg"></span></div>'+
   '</div></div>' }
function adminAgenciesBody(){
  var list=ADM_AG; if(!list) return '<div class="blk"><div class="in adashempty">'+t("loading")+'</div></div>';
  var newBtn='<button type="button" class="ab ok" id="agmNew">+ '+GX("agNewBtn")+'</button>';
  if(!list.length) return '<div class="lbar"><span class="lcnt">'+GX("tAgencies")+'</span><span class="sp" style="flex:1"></span>'+newBtn+'</div><div class="blk"><div class="in adashempty">'+(ADM.agErr?'<span style="color:var(--danger)">'+esc(ADM.agErr)+'</span>':GX("agNone"))+'</div></div>';
  var pend=list.filter(function(a){ return a.status==="pending" }).length, sep=L==="ar"?"، ":", ";
  var q=admNormQ(ADM.agQ||""), LL=q?list.filter(function(a){ return admNormQ([a.name,a.user_name,a.user_phone,(a.gov_names||[]).map(gN).join(" ")].join(" ")).indexOf(q)>-1 }):list;
  var open=ADM.agOpen?list.filter(function(a){ return a.id===ADM.agOpen })[0]:null; if(!open) ADM.agOpen=null;
  var rows=LL.map(function(a){
    var cover=(a.gov_names||[]).map(gN).join(sep)||"—", spec=(a.specialties||[]).map(agSpecLabel).join(" · ");
    return '<tr class="lrow'+(open&&open.id===a.id?' open':'')+'" data-agrow="'+a.id+'">'+
      '<td><div class="lt">'+avatar(a.logo_url,a.name,36,"aglogo")+'<div class="ltt"><b>'+scopeFlag(a.country_code)+esc(a.name)+(a.verified?' <span class="vbadge">✓</span>':'')+'</b><small>'+esc(a.user_name||"")+(a.user_phone?' · <span class="ltr">'+esc(a.user_phone)+'</span>':'')+'</small></div></div></td>'+
      '<td class="agcov"><span>'+esc(cover)+'</span>'+(spec?'<small>'+spec+((a.area_names||[]).length?' · '+a.area_names.length+' '+GX("f_agAreas"):'')+'</small>':((a.area_names||[]).length?'<small>'+a.area_names.length+' '+GX("f_agAreas")+'</small>':''))+'</td>'+
      '<td class="ltr unum">'+(a.live||0)+'</td>'+
      '<td>'+agStatusPill(a.status)+'</td>'+
      '<td>'+(a.status!=="approved"?'<span class="hintx">—</span>':(a.intake_enabled?'<span class="st st-live">'+GX("agIntakeOnShort")+'</span>'+(a.intake_telegram?' <span class="st st-published" title="Telegram">TG</span>':''):'<span class="st st-hidden">'+GX("agIntakeOffShort")+'</span>'))+'</td>'+
      '<td class="lwhen"><span class="ltr">'+admWhen(a.created_at)+'</span></td></tr>' }).join("");
  var drawer='';
  if(open){ var a=open;
    drawer='<aside class="ldrawer" id="agDrawer"><div class="ld-hd">'+avatar(a.logo_url,a.name,30,"aglogo")+'<h2>'+esc(a.name)+(a.verified?' <span class="vbadge">✓</span>':'')+'</h2>'+agStatusPill(a.status)+'<button type="button" class="lx" id="agdClose" aria-label="'+GX("lfClose")+'">✕</button></div>'+
      '<div class="ld-acts">'+
        (a.status!=="approved"?'<button type="button" class="ab ok" data-agset="'+a.id+':approved">'+GX("agApprove")+'</button>':'')+
        (a.status==="pending"?'<button type="button" class="ab bad" data-agset="'+a.id+':rejected">'+GX("agReject")+'</button>':'')+
        (a.status==="approved"?'<button type="button" class="ab" data-agset="'+a.id+':hidden">'+GX("agHide")+'</button>':'')+
        '<button type="button" class="ab" data-agver="'+a.id+':'+(a.verified?"0":"1")+'">'+(a.verified?GX("agUnverify"):GX("agVerify"))+'</button>'+
        '<button type="button" class="ab" data-agedit="'+a.user_id+'" data-name="'+esc(a.name)+'">'+t("edit")+'</button>'+
        (a.status==="approved"?'<a class="ab" href="/agency/'+a.id+'" target="_blank" rel="noopener">↗ '+GX("agView")+'</a>':'')+'</div>'+
      '<div class="ld-sec">'+GX("lfData")+'</div><dl class="ld-kv">'+
        '<dt>'+GX("agColOwner")+'</dt><dd>'+esc(a.user_name||"—")+'</dd>'+
        '<dt>'+GX("lfPhone")+'</dt><dd class="ltr">'+esc(a.user_phone||"—")+'</dd>'+
        '<dt>'+GX("agColCoverage")+'</dt><dd>'+esc((a.gov_names||[]).map(gN).join(sep)||"—")+((a.area_names||[]).length?'<br><small>'+(a.area_names||[]).map(aN).join(sep)+'</small>':'')+'</dd>'+
        ((a.specialties||[]).length?'<dt>'+GX("agSpecL")+'</dt><dd>'+(a.specialties||[]).map(agSpecLabel).join(" · ")+'</dd>':'')+
        '<dt>'+t("liveAds")+'</dt><dd class="ltr">'+(a.live||0)+'</dd>'+
        '<dt>'+GX("agSinceDate")+'</dt><dd class="ltr">'+String(a.created_at||"").slice(0,10)+'</dd>'+
      '</dl>'+
      (a.status==="approved"?'<div class="ld-sec">'+GX("tIntake")+'</div><div class="ld-acts">'+
        '<button type="button" class="ab'+(a.intake_enabled?' ok':'')+'" data-agintake="'+a.id+':'+(a.intake_enabled?"0":"1")+'">'+(a.intake_enabled?GX("agIntakeOn"):GX("agIntakeOff"))+'</button>'+
        (a.intake_enabled?'<button type="button" class="ab'+(a.intake_trusted?' ok':'')+'" data-agtrust="'+a.id+':'+(a.intake_trusted?"0":"1")+'">'+(a.intake_trusted?GX("agTrustOn"):GX("agTrustOff"))+'</button>':'')+'</div>'+
        (a.intake_enabled?'<dl class="ld-kv"><dt>WhatsApp</dt><dd>'+GX("agAutoWa")+'</dd><dt>Telegram</dt><dd>'+(a.intake_telegram?GX("agPairedTg")+(a.intake_telegram_name?' · '+esc(a.intake_telegram_name):''):GX("agNotPaired"))+'</dd>'+
          (a.intake_code?'<dt>'+GX("agIntakeCode")+'</dt><dd><b class="ltr">'+esc(a.intake_code)+'</b> <button type="button" class="ab" data-agcode="'+a.id+'" title="'+esc(GX("agNewCodeHint"))+'" style="min-height:26px;height:26px;padding:0 8px;font-size:11.5px">'+GX("agNewCode")+'</button></dd>':'')+'</dl>':'<div class="hintx ld-pan">'+GX("agIntakeHint")+'</div>'):'')+
      '<div class="ld-sp"></div></aside>';
  }
  return '<div class="lbar"><span class="lcnt"><b class="ltr">'+LL.length+'</b> '+GX("tAgencies")+(pend?'<span class="lpend">· '+pend+' '+GX("st_pending")+'</span>':'')+'</span>'+
      '<label class="lq">'+AICO.search+'<input id="agQ" dir="auto" value="'+escOnce(ADM.agQ||"")+'" placeholder="'+t("searchPH")+'" autocomplete="off"></label>'+newBtn+'</div>'+
    '<div class="lpage'+(drawer?' has-drawer':'')+'"><div class="ltbl agtable"><table>'+
      '<colgroup><col><col style="width:26%"><col style="width:84px"><col style="width:120px"><col style="width:140px"><col style="width:96px"></colgroup>'+
      '<thead><tr><th>'+GX("agColAgency")+'</th><th>'+GX("agColCoverage")+'</th><th>'+t("liveAds")+'</th><th>'+t("status")+'</th><th>'+GX("tIntake")+'</th><th>'+GX("colDate")+'</th></tr></thead>'+
      '<tbody>'+(rows||'<tr><td colspan="6" class="lnone">'+GX("lfNone")+'</td></tr>')+'</tbody></table></div>'+drawer+'</div>' }
async function adminLoad(){
  ADM._lpgRev=(ADM._lpgRev||0)+1; ADM._inqLoaded=false;   // «كل الإعلانات» re-reads its page after any change (2026-11-24)
  ADM._reviewsLoaded=false; ADM._lcLoaded=false; ADM._cardLogosLoaded=false; ADM._storageReportLoaded=false; ADM._anLoaded=false; ADM._uactLoaded=false; ADM._delUsersLoaded=false; ADM.delUsers=null; ADM._ldelLoaded=false; ADM.ldel=null; ADM._ldupLoaded=false; ADM.ldup=null; ADM.ldupN=null; ADM._lstatsLoaded=false; ADM._statsLoaded=false; ADM._settingsLoaded=false; ADM._alertsLoaded=false; ADM._adSlotsLoaded=false; ADM._promosLoaded=false;
  ADM._storageUsageLoaded=false;
  ["_adminsLoaded","_agLoaded","_geoLoaded","_ikLoaded","_meLoaded","_mediaUsedLoaded","_photosLoaded","_pjLoaded","_ticketsLoaded","_vfLoaded","_wLoaded"].forEach(function(k){ ADM[k]=false }); ADM._mediaLoadedCats={};   // every page re-fetches on refresh, not only the shared data
  ADM.dangerUnlocked=false; delete ADM._setIdx; ADM._setWarm=false;
  ADM.restoreUnlocked=false; ADM.restoreFileInfo=""; ADM.restoreData=null;
  try{
    var gen=ADM._gen||0, fresh=await rpc("bk_admin_data",{p_token:ADM.token,p_country:admScope()});
    if(gen!==(ADM._gen||0)) return;   // the admin switched country meanwhile; that load renders its own answer
    ADM.data = fresh; ADM.msg=""; ADM.loadErr="";
    var me = ADM.data && ADM.data.me;
    if(me){
      ADM.meId=me.id; ADM.meName=((me.name||"")+" "+(me.family_name||"")).trim();
      ADM.perms=me.permissions||[]; ADM.isSuper=!!me.is_super_admin; ADM.myCountries=me.admin_countries||[];
      if(ADM.myCountries.length && ADM.myCountries.indexOf(COUNTRY)<0 && ADM.scope!=="ALL"){ var sc0=ADM.data.scope||ADM.myCountries[0]; admResetScope(); switchCountry(sc0,{keepView:true}) }   // the server answered for the first allowed country
      if(ADM.myCountries.length===1) ADM.scope=null;
    }
    if(!canTab(ADM.tab)){ ADM.tab = Object.keys(TAB_PERM).filter(canTab)[0] || "dashboard" }
    if(can("msgs.view")){
      rpc("bk_admin_notifications",{p_token:ADM.token}).then(function(r){
        if(r){ ADM.alerts=r.items||[]; ADM.alertsUnread=r.unread||0; ADM._alertsLoaded=true; render() }
      }).catch(function(){});
      startAdminAlertsPolling();
    }
    if(ADM.token){ syncAdminTodo();
      if(can("photos.edit")) setTimeout(admFixVideoPosters,8000);   // blurry video posters → the video's sharpest frame, in the background
    }
  }
  catch(e){ var em=e.message||"error";
    if(/must_change/.test(em) && aaImpHome() && ADM.token!==aaImpHome()){ aaImpReturn(); return }
    if(/must_change/.test(em)){ ADM.mustChange=true; ADM.mustTemp=null; ADM.loadErr=""; render(); return }
    // only a session the server refuses signs the admin out; a slow database or a dropped connection keeps the session and tries again
    if(/unauthori[sz]ed|not admin|forbidden/i.test(em)){ ADM.token=null; ADM.msg=em; ADM.loadErr=""; try{localStorage.removeItem("balkoun_adm")}catch(x){} }
    else { ADM.loadErr=em; clearTimeout(ADM._loadRetry); ADM._loadRetry=setTimeout(function(){ if(ADM.token&&ADM.loadErr) adminLoad() },5000) } }
  render();
  if(ADM.data) admRestoreScroll();
}
function GSX(k,d){ var g=(ADM.data&&ADM.data.gx)||{}; var v=g[k]; return (v===undefined||v===null||v==="") ? d : v }
// free-feature reward: settings (global), balances in the current country scope, recent activity, grant / revoke
function admRewardsCard(){
  if(!can("rewards")) return "";
  var R=ADM.rewards; if(!R) return '<div class="blk" style="margin-top:16px"><h3>'+GX("rwH")+'</h3><div class="in"><div class="hintx">'+t("loading")+'</div></div></div>';
  if(R.error) return '<div class="blk" style="margin-top:16px"><h3>'+GX("rwH")+'</h3><div class="in"><div class="hintx" style="color:var(--danger)">'+esc(R.error)+'</div></div></div>';
  var c=R.cfg||{}, on=function(k){ return c[k]!==false&&c[k]!=="false" };
  var chk=function(k,lbl){ return '<label class="xcheck"><input type="checkbox" data-rwc="'+k+'" data-rwt="bool"'+(on(k)?' checked':'')+'><span>'+lbl+'</span></label>' };
  var num=function(k,lbl,def,min,max){ return '<div class="fl"><label>'+lbl+'</label><input type="number" data-rwc="'+k+'" data-rwt="num" value="'+(c[k]!=null?c[k]:def)+'" min="'+min+'" max="'+max+'" data-allow-autofill></div>' };
  var when=function(s){ return s?new Date(s).toLocaleString():"" };
  var bal=R.balances||[], ev=R.events||[];
  return '<div class="blk" style="margin-top:16px"><h3>'+GX("rwH")+'</h3><div class="in" id="rwCfg">'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("rwHint")+'</div>'+
    '<div class="chkgrid">'+chk("reward_on",GX("rwOn"))+chk("reward_welcome_on",GX("rwWelcome"))+chk("reward_users_on",GX("rwUsers"))+'</div>'+
    '<div class="chkgrid" style="margin-top:6px">'+chk("reward_use_on",GX("rwUseOn"))+'</div>'+
    '<div class="chkgrid" style="margin-top:6px"><label class="xcheck"><input type="checkbox" data-rwc="reward_bar_hidden" data-rwt="bool"'+(c.reward_bar_hidden===true||c.reward_bar_hidden==="true"||GSX("reward_bar_hidden",false)===true||GSX("reward_bar_hidden",false)==="true"?' checked':'')+'><span>'+GX("rwBarHide")+'</span></label></div>'+
    '<div class="row" style="margin-top:8px">'+num("reward_every",GX("rwEvery"),10,1,100)+num("reward_hours",GX("rwHours"),24,1,720)+'</div>'+
    '<div class="row">'+num("reward_days",GX("rwDays"),60,0,3650)+'</div><div class="hintx">'+GX("rwDaysHint")+'</div>'+
    '<div class="xactions"><button type="button" class="ab ok" id="rwCfgSave">'+t("save")+'</button><span class="xmsg" id="rwCfgMsg"></span></div>'+
    '<h4 style="margin:18px 0 6px">'+GX("rwBalances")+'</h4>'+
    (bal.length?'<div class="atable"><table><thead><tr><th>'+t("contactName")+'</th><th>'+GX("rwPoints")+'</th><th>'+GX("rwCredits")+'</th><th>'+GX("rwWindow")+'</th><th>'+GX("rwActive")+'</th><th></th></tr></thead><tbody>'+
      bal.slice(0,admShown("rwbal")).map(function(b){ var we=b.window_end?new Date(b.window_end):null; return '<tr><td>'+scopeFlag(b.country)+esc(b.name||b.phone||"")+(b.agency?' <small style="color:var(--grey)">· '+esc(b.agency)+'</small>':'')+' <small class="ltr" style="color:var(--grey)">'+esc(b.member_no||"")+'</small></td>'+
        '<td class="ltr">'+b.points+'</td><td class="ltr"><b>'+b.credits+'</b></td><td class="ltr">'+(we?(we>new Date()?we.toLocaleDateString():'<span class="st st-expired">'+GX("rwWindowOver")+'</span>'):"∞")+'</td><td class="ltr">'+(b.active_until&&new Date(b.active_until)>new Date()?when(b.active_until):"—")+'</td>'+
        '<td style="white-space:nowrap"><button type="button" class="ab ok" data-rwgrant="'+b.user_id+'" data-name="'+esc(b.name||b.phone||"")+'">+ '+GX("rwGrant")+'</button> <button type="button" class="ab" data-rwrevoke="'+b.user_id+'" data-name="'+esc(b.name||b.phone||"")+'"'+(b.credits>0?'':' disabled')+'>− '+GX("rwRevoke")+'</button></td></tr>' }).join("")+
      '</tbody></table></div>'+admMoreBtn(bal.length,admShown("rwbal"),"rwbal"):'<div class="hintx">'+GX("rwNone")+'</div>')+
    (ev.length?'<h4 style="margin:18px 0 6px">'+GX("rwLog")+'</h4><div class="iklog">'+ev.slice(0,30).map(function(e){ return '<div class="iklog-r"><span class="ltr">'+when(e.created_at)+'</span><b>'+esc(e.name||"")+'</b><i>'+(e.listing_id?'#'+e.listing_id:'')+'</i><span>'+GX("rwK_"+e.kind)+(e.delta?' ('+(e.delta>0?'+':'')+e.delta+')':'')+(e.note?' · '+esc(e.note):'')+'</span></div>' }).join("")+'</div>':'')+
  '</div></div>' }
function wireRewardsCard(){
  var refresh=function(){ return rpcScoped("bk_admin_rewards",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.rewards=r||{}; render() }) };
  if($("#rwCfgSave")) $("#rwCfgSave").onclick=async function(){ var m=$("#rwCfgMsg"), patch={}; this.disabled=true;
    $$("#rwCfg [data-rwc]").forEach(function(i){ patch[i.dataset.rwc]= i.dataset.rwt==="bool" ? !!i.checked : (i.value===""?null:+i.value) });
    try{ await saveGlobalExtras(patch); admToast(t("savedOk")); await refresh() }catch(e){ this.disabled=false; if(m){ m.style.color="var(--danger)"; m.textContent=e.message||"error" } } };
  var adjust=function(uid,nm,sign){ return async function(){
    var q=(await admPrompt(GX(sign>0?"rwGrantQ":"rwRevokeQ").replace("{n}",nm),"1",{type:"number"})); if(q===null) return; var n=parseInt(q,10); if(!(n>0)) return;
    var note=(await admPrompt(GX("rwNoteQ"),"")); if(note===null) return;
    try{ await rpc("bk_admin_reward_adjust",{p_token:ADM.token,p_user:uid,p_delta:sign*n,p_note:note}); admToast(t("savedOk")); await refresh() }catch(e){ admToast(e.message||"error","bad") } } };
  $$("[data-rwgrant]").forEach(function(b){ b.onclick=adjust(b.dataset.rwgrant,b.dataset.name||"",1) });
  $$("[data-rwrevoke]").forEach(function(b){ b.onclick=adjust(b.dataset.rwrevoke,b.dataset.name||"",-1) });
}
function saveGlobalExtras(patch){ return rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:patch},p_country:"SY"}).then(function(){ if(ADM.data){ ADM.data.gx=Object.assign({},ADM.data.gx||{},patch) } }) }

/* ── «الترويج» (2026-10-11): one place for every placement an admin gives a listing. A listing is promoted in two
   independent spots — the top of the search results (listings.featured_*) and a square in the home-page strip (a
   linked ad_slots row, capped by extras.ad_max_squares) — ticked together or separately in one dialog, opened from
   this tab's picker / table or from the «⭐ ترويج» button in the listing drawer. The member's free reward (top of
   search for N hours) can be spent on his behalf from the same dialog, so it shows as used on his side. ── */
function pmState(from,until,active){ var now=new Date(); if(!until) return '<span class="st st-expired">'+GX("pmNone")+'</span>'; var f=from?new Date(from):null, u=new Date(until);
  if(active) return '<span class="st st-live">'+GX("pmActiveUntil").replace("{d}",u.toLocaleString())+'</span>';
  if(u<now) return '<span class="st st-expired">'+GX("pmExpired").replace("{d}",u.toLocaleDateString())+'</span>';
  return '<span class="st st-pending">'+GX("pmScheduled").replace("{a}",f?f.toLocaleDateString():"").replace("{b}",u.toLocaleDateString())+'</span>' }
function pmErr(e){ var m=String((e&&e.message)||e||"error"); var k=(m.match(/max_squares|nocredit|notlive|nothing|baddays|nouser|active/)||[])[0]; return k&&GX_T["pmErr_"+k]?GX("pmErr_"+k):m }
function adminPromoBody(){
  var P=ADM.promos, rows=(P&&P.rows)||[], sq=(P&&P.squares)||{used:0,max:+GSX("ad_max_squares",15)||15};
  return '<div class="blk"><h3>⭐ '+GX("pmH")+'</h3><div class="in">'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("pmHint").replace("{m}",sq.max)+'</div>'+
    '<div class="fl"><label>'+t("adPickListingL")+'</label><div class="chipsel"><div class="chipsel-box"><input class="chipsel-input" id="ftListingSearch" dir="auto" autocomplete="off" placeholder="'+GX("pmPick")+'"></div><div class="chipsel-drop" id="ftListingDrop"></div></div><input type="hidden" id="ftListing" value=""></div>'+
    '<div style="display:flex;gap:10px;align-items:end;flex-wrap:wrap"><div class="fl" style="margin:0"><label>'+GX("pmSquaresMax")+'</label><input type="number" id="pmMax" min="1" max="40" value="'+escOnce(String(GSX("ad_max_squares",15)))+'" style="width:90px" data-allow-autofill></div><button type="button" class="ab" id="pmMaxSave">'+t("save")+'</button>'+
      '<span style="font-size:13px;padding-bottom:8px">'+GX("pmSquares").replace("{u}",'<b class="ltr">'+(sq.used||0)+'</b>').replace("{m}",'<b class="ltr">'+sq.max+'</b>')+(sq.custom?' · '+GX("pmCustomN").replace("{n}",sq.custom):'')+'</span></div>'+
    (P&&P.error?'<div class="hintx" style="color:var(--danger)">'+esc(P.error)+'</div>':'')+
  '</div></div>'+
  '<div class="blk" style="margin-top:16px"><h3>'+GX("pmListH")+'</h3><div class="in">'+
   (!P?'<div class="hintx">'+t("loading")+'</div>':rows.length?'<div class="atable"><table><thead><tr><th>BK</th><th>'+t("postedBy")+'</th><th>'+GX("pmTop")+'</th><th>'+GX("pmHome")+'</th><th></th></tr></thead><tbody>'+
     rows.map(function(r){ return '<tr><td class="ltr">'+scopeFlag(r.country_code)+esc(String(r.ref||r.id))+(r.status!=="live"?' <span class="chip" style="color:var(--warn)">'+admStLabel(r.status)+'</span>':'')+'</td>'+
       '<td>'+esc(r.poster_name||"—")+(r.sponsor_name?'<br><small style="color:var(--grey)">'+esc(r.sponsor_name)+'</small>':'')+'</td>'+
       '<td>'+(r.has_top?pmState(r.top_from,r.top_until,r.top_active)+(r.top_source==="reward"?' <span class="chip gold">★ '+GX("rwSrcReward")+'</span>':''):'—')+'</td>'+
       '<td>'+(r.slot_id?pmState(r.home_from,r.home_until,r.home_active)+(r.home_source==="reward"?' <span class="chip gold">★ '+GX("rwSrcReward")+'</span>':''):'—')+'</td>'+
       '<td style="white-space:nowrap"><button type="button" class="ab" data-pmopen="'+r.id+'">⭐ '+t("edit")+'</button></td></tr>' }).join("")+'</tbody></table></div>'
    :'<div class="done2"><b>'+t("noFeatured")+'</b></div>')+
  '</div></div>'+admRewardsCard();
}
function admLoadPromos(){ return rpcScoped("bk_admin_list_promos",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.promos=r||{rows:[],squares:{}}; render() }).catch(function(e){ ADM.promos={rows:[],squares:{},error:e.message||"error"}; render() }) }
function admPmOpen(id){
  ADM.pm={id:+id,info:null,top:false,home:false,from:new Date().toISOString().slice(0,10),days:7,client:"",credit:false,busy:false,msg:"",codes:null}; render();
  admListingsEnsure([id]);   // its photo count / poster, when it is older than the loaded list
  rpc("bk_admin_promo_info",{p_token:ADM.token,p_listing:+id}).then(function(r){ var p=ADM.pm; if(!p||p.id!==+id) return; p.info=r||{};
    var i=p.info; p.top=!(i.top&&i.top.active); p.home=false; if(i.home&&i.home.sponsor_name) p.client=i.home.sponsor_name; render() })
  .catch(function(e){ if(ADM.pm&&ADM.pm.id===+id){ ADM.pm.msg=pmErr(e); render() } });
}
function admPmNoPhoto(p){ if(!p || SXb("ad_allow_nophoto",false)) return false; var l=admListingById(p.id); return !!(l && l.photos!=null && !(+l.photos>0)) }
function admPmHtml(){
  var p=ADM.pm; if(!p) return ""; var i=p.info, lst=admListingById(p.id)||{};
  var ref=(i&&i.ref)||lst.ref||p.id, who=(i&&i.poster_name)||lst.poster_name||"";
  var sq=(i&&i.squares)||{}, full=sq.max!=null && sq.used>=sq.max && !(i&&i.home&&i.home.active);
  var noPh=admPmNoPhoto(p); if(noPh) full=true;   /* a listing with no photo is not accepted in the squares (switch «قبول إعلان بلا صور», off by default) */
  var m=i&&i.member, canCredit=!!(m&&m.credits>0&&!m.active_listing_id&&!full);
  var line=function(lbl,o,kind){ var live=o&&(o.active||(o.until&&new Date(o.until)>new Date()));
    return '<div class="pm-st"><span>'+lbl+'</span>'+(o?pmState(o.from,o.until,o.active)+(o.source==="reward"?' <span class="chip gold">★ '+GX("rwSrcReward")+'</span>':'')+(o.code?' <b class="ltr" style="font-size:12px" data-ecopy="'+esc(o.code)+'">'+esc(o.code)+'</b>':'')+(live?' <button type="button" class="ab bad" data-pmend="'+kind+'"'+(p.busy?' disabled':'')+'>'+GX("pmEnd")+'</button>':''):'<span class="st st-expired">'+GX("pmNone")+'</span>')+'</div>' };
  var body;
  if(!i) body='<div class="hintx">'+esc(p.msg||t("loading"))+'</div>';
  else body='<div class="pm-sec">'+GX("pmNow")+'</div>'+line(GX("pmTop"),i.top,"top")+line(GX("pmHome"),i.home,"home")+
    '<div class="pm-sec">'+GX("pmApply")+'</div>'+
    '<div class="chkgrid"><label class="xcheck"><input type="checkbox" id="pmTop"'+(p.top?' checked':'')+'><span>'+GX("pmTop")+'</span></label>'+
    '<label class="xcheck"><input type="checkbox" id="pmHome"'+(p.home?' checked':'')+(full?' disabled':'')+'><span>'+GX("pmHome")+'</span></label></div>'+
    '<div class="hintx"'+(full?' style="color:var(--danger)"':'')+'>'+(noPh?GX("pmNoPhoto"):full?GX("pmSquaresFull").replace("{m}",sq.max):GX("pmSquares").replace("{u}",sq.used).replace("{m}",sq.max))+'</div>'+
    (m?'<label class="xcheck"'+(canCredit?'':' style="opacity:.65"')+'><input type="checkbox" id="pmCredit"'+(p.credit?' checked':'')+(canCredit?'':' disabled')+'><span>'+(canCredit?GX("pmUseCredit").replace("{n}",m.credits).replace("{h}",m.hours):(m.active_listing_id?GX("pmCreditActive"):GX("pmCreditNone")))+'</span></label><div class="hintx">'+GX("pmCreditNote")+'</div>':'')+
    ((p.credit&&!p.top)?'':'<div class="row"><div class="fl"><label>'+t("featureStartL")+'</label><input type="date" id="pmFrom" value="'+escOnce(p.from)+'"></div><div class="fl"><label>'+t("featureDaysL")+'</label><input type="number" id="pmDays" min="1" max="365" value="'+escOnce(String(p.days))+'" data-allow-autofill></div></div>')+
    '<div class="fl"><label>'+GX("pmClient")+'</label><input type="text" id="pmClient" value="'+escOnce(p.client||"")+'" data-allow-autofill></div>'+
    '<div class="xactions"><button type="button" class="ab ok" id="pmApply"'+(p.busy?' disabled':'')+'>⭐ '+GX("pmApply")+'</button><span class="xmsg" id="pmMsg" style="color:var(--danger)">'+esc(p.msg||"")+'</span></div>'+
    (p.codes&&(p.codes.top||p.codes.home)?'<div class="ecodebox">'+GX("engCodeIs")+' '+[p.codes.top,p.codes.home].filter(Boolean).map(function(c){ return '<b class="ltr" data-ecopy="'+esc(c)+'">'+esc(c)+'</b>' }).join(" · ")+'</div>':'');
  return '<div class="adm-acct-ov pm-ov" id="pmOv"><div class="pm"><div class="meov-h"><b>⭐ '+GX("pmH")+' · <span class="ltr">'+esc(String(ref))+'</span>'+(who?' <small style="color:var(--grey);font-weight:400">· '+esc(who)+'</small>':'')+'</b><button type="button" class="ab" id="pmClose">✕</button></div><div class="pm-body">'+body+'</div></div></div>';
}
function admPmRefresh(r){
  // after a change: the tab's table, the member balances, the drawer's star, the public squares and ad list
  var p=ADM.pm, i=r||(p&&p.info); if(i){ [].concat((ADM.data&&ADM.data.listings)||[],(ADM.lpg&&ADM.lpg.rows)||[],ADM.lcache?Object.keys(ADM.lcache).map(function(k){ return ADM.lcache[k] }):[]).forEach(function(l){ if(String(l.id)===String(i.id)) l.is_featured=!!(i.top&&i.top.active) }) }
  ADM._engDays=null;
  if(ADM.tab==="featured"){ if(can("featured")||can("social")) admLoadPromos(); if(can("rewards")) rpcScoped("bk_admin_rewards",{p_token:ADM.token,p_country:admScope()}).then(function(x){ ADM.rewards=x||{}; render() }).catch(function(){}) }
  try{ if(typeof syncFeaturedFromServer==="function") syncFeaturedFromServer() }catch(e){}
  try{ loadAdSlots() }catch(e){}
  if(ADM._adSlotsLoaded) rpc("bk_admin_list_ads",{p_token:ADM.token,p_country:COUNTRY}).then(function(x){ ADM.adSlots=x||[] }).catch(function(){});
}
function wireAdmPm(){
  $$("[data-pmopen]").forEach(function(b){ b.onclick=function(){ admPmOpen(this.dataset.pmopen) } });
  var p=ADM.pm; if(!p||!$("#pmOv")) return;
  var close=function(){ ADM.pm=null; render() };
  $("#pmClose").onclick=close; $("#pmOv").onclick=function(e){ if(e.target.id==="pmOv") close() };
  var g=function(id){ return $("#"+id) };
  if(g("pmTop")) g("pmTop").onchange=function(){ p.top=this.checked; render() };
  if(g("pmHome")) g("pmHome").onchange=function(){ p.home=this.checked; if(!p.home) p.credit=false; render() };
  // the member's credit IS a home square (reward hours, starts now): ticking it ticks "home" and drops the dates unless "top" needs them
  if(g("pmCredit")) g("pmCredit").onchange=function(){ p.credit=this.checked; if(p.credit) p.home=true; render() };
  if(g("pmFrom")) g("pmFrom").onchange=function(){ p.from=this.value };
  if(g("pmDays")) g("pmDays").onchange=function(){ p.days=parseInt(this.value,10)||0 };
  if(g("pmClient")) g("pmClient").oninput=function(){ p.client=this.value };
  var after=function(r){ p.info=r||p.info; p.codes={top:r&&r.code_top,home:r&&r.code_home}; p.busy=false; p.msg=""; p.top=false; p.home=false; p.credit=false; admPmRefresh(r); render() };
  if(g("pmApply")) g("pmApply").onclick=async function(){
    if(p.home && admPmNoPhoto(p)){ p.home=false; p.credit=false; p.msg=GX("pmNoPhoto"); render(); return }
    if(!p.top&&!p.home){ p.msg=GX("pmErr_nothing"); render(); return }
    if(!(p.credit&&!p.top) && !(p.days>0&&p.from)){ p.msg=t("featureInvalidDates"); render(); return }
    p.busy=true; p.msg=""; render();
    try{ var r=await rpc("bk_admin_promote",{p_token:ADM.token,p_listing:p.id,p_top:!!p.top,p_home:!!p.home&&!p.credit,p_from:p.from?new Date(p.from+"T00:00:00Z").toISOString():null,p_days:p.days||null,p_client:p.client||null,p_use_credit:!!p.credit});
      admToast(t("savedOk")); after(r) }
    catch(e){ p.busy=false; p.msg=pmErr(e); render() } };
  $$("[data-pmend]").forEach(function(b){ b.onclick=async function(){ if(!(await admAsk(GX("pmEndQ")))) return; var k=this.dataset.pmend; p.busy=true; render();
    try{ var r=await rpc("bk_admin_promote_end",{p_token:ADM.token,p_listing:p.id,p_top:k==="top",p_home:k==="home"}); admToast(t("savedOk")); after(r) }
    catch(e){ p.busy=false; p.msg=pmErr(e); render() } } });
}
function adminMeCard(){
  var me=ADM.me;
  if(!me) return '<div class="adm-acct"><div class="blk"><div class="in adashempty">'+t("loading")+'</div></div></div>';
  var link="https://t.me/"+encodeURIComponent(me.bot||"")+"?start="+encodeURIComponent(String(me.tg_code||"").replace(/^ADM-/i,"adm-"));
  var countries=(me.admin_countries||[]).length?me.admin_countries.map(function(cc){ return flagOf(cc)+' '+esc(countryName(countryOf(cc)||{code:cc})||cc) }).join(" · "):GX("tmAllCountries");
  var codes=ADM.recCodes;
  return '<div class="adm-acct-ov" id="meOv"><div class="adm-acct adm-acct2">'+'<div class="meov-h"><b>'+GX("admMeT")+'</b><button type="button" class="ab" id="myPwCancel">✕</button></div>'+
   '<div class="blk"><h3>'+GX("admMeT")+'</h3><div class="in">'+
    '<div class="tmid"><span class="ava2 big">'+esc((me.name||"?").charAt(0))+'</span><div><b>'+esc(((me.name||"")+" "+(me.family_name||"")).trim())+'</b>'+(me.is_super_admin?' <span class="lvl lvl-vip">'+t("superAdmin")+'</span>':'')+
     '<div class="usub"><span class="ltr">'+esc(me.member_no||"")+'</span> · <span class="ltr">'+esc(me.phone||"")+'</span></div><div class="usub">'+countries+'</div></div></div>'+
   '</div></div>'+
   '<div class="blk"><h3>'+GX("admMeTgT")+'</h3><div class="in">'+
    (me.tg_paired ? '<div class="tmrow"><span class="st st-live">✓ '+GX("tmPaired")+(me.tg_name?' · '+esc(me.tg_name):'')+'</span><button type="button" class="ab" id="meTgUnpair">'+GX("tmUnpair")+'</button></div>'
                  : '<div class="hintx" style="margin-bottom:10px">'+GX("admMeTgHint")+'</div><div class="tmrow"><a class="ab ok" href="'+link+'" target="_blank" rel="noopener"'+(me.bot?'':' style="pointer-events:none;opacity:.5"')+'>'+GX("admMeTgLink")+'</a><b class="ltr" style="user-select:all">'+esc(me.tg_code||"")+'</b><button type="button" class="ab" id="meTgNew" title="'+esc(GX("agNewCodeHint"))+'">'+GX("agNewCode")+'</button></div>')+
    '<label class="xcheck" style="margin-top:12px"><input type="checkbox" id="meNotify"'+(me.notify_tg!==false?' checked':'')+'><span>'+GX("admMeAlerts")+'</span></label>'+
   '</div></div>'+
   '<div class="blk"><h3>'+t("changeMyPass")+'</h3><div class="in">'+
    '<div class="fl" style="max-width:420px"><label class="req" for="myOldPass">'+t("currentPass")+'</label>'+pwField("myOldPass","current-password")+'</div>'+pwPair("myNew")+
    '<div class="hintx" style="margin:2px 0 8px">'+aaL({ar:"بعد الحفظ تُسجَّل خارجاً من لوحة الإدارة على كل الأجهزة الأخرى، ويبقى هذا الجهاز داخلاً.",en:"After saving, the panel signs you out on your other devices; this one stays signed in.",de:"Danach wird das Panel auf anderen Geräten abgemeldet."})+'</div>'+
    '<div class="xactions"><button class="ab ok" id="myPwSave">'+t("savePass")+'</button><span class="xmsg" id="myPwMsg" role="alert" style="color:var(--danger)">'+(ADM.myPwMsg||"")+'</span></div>'+
   '</div></div>'+
   '<div class="blk"><h3>'+aaL({ar:"الأجهزة",en:"Devices",de:"Geräte"})+'</h3><div class="in"><div class="tmrow"><span>'+(+me.sessions>1?aaL({ar:"أنت داخل الآن على {n}، منها هذا الجهاز.",en:"You are signed in on {n}, including this one.",de:"Angemeldet auf {n}, inkl. diesem."}).replace("{n}",aaDevices(+me.sessions)):aaL({ar:"أنت داخل على هذا الجهاز فقط.",en:"You are signed in on this device only.",de:"Nur auf diesem Gerät angemeldet."}))+'</span>'+(+me.sessions>1?'<button type="button" class="ab bad" id="meRevoke">'+aaL({ar:"خروج من الأجهزة الأخرى",en:"Sign out other devices",de:"Andere Geräte abmelden"})+'</button>':'')+'</div></div></div>'+
   '<div class="blk"><h3>'+GX("admMeRecT")+'</h3><div class="in">'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("admMeRecHint")+'</div>'+
    (codes ? '<div class="reccodes">'+codes.map(function(c){ return '<span class="ltr">'+esc(c)+'</span>' }).join("")+'</div><div class="hintx" style="color:var(--danger);margin:8px 0">'+GX("admMeRecWarn")+'</div><div class="xactions"><button type="button" class="ab" data-ecopy="'+esc(codes.join("\n"))+'">'+GX("engCopy")+'</button><button type="button" class="ab" id="meRecHide">'+GX("admMeRecHide")+'</button></div>'
           : '<div class="tmrow"><span>'+(me.recovery_left?GX("admMeRecLeft").replace("{n}",me.recovery_left):GX("admMeRecNone"))+'</span><button type="button" class="ab '+(me.recovery_left?'':'ok')+'" id="meRecGen">'+(me.recovery_left?GX("admMeRecRegen"):GX("admMeRecGen"))+'</button></div>')+
   '</div></div>'+
  '</div></div>' }
function wireAdmin(){
  if(ADM.token && ADM.mustChange){ admMustChangeWire(); return }
  if(!window._permRoleWired){ window._permRoleWired=true; document.addEventListener("click",function(e){ var b=e.target.closest&&e.target.closest("[data-permrole]"); if(!b) return; e.preventDefault();
    var set=ADM_ROLES[b.dataset.permrole]||[]; $$("input."+b.dataset.permcls).forEach(function(c){ c.checked=set.indexOf(c.value)>-1 }) }) }
  var doAdminLogin=async function(){
    var btn=$("#adGo"); if(!btn || btn.disabled) return;
    var nat=phoneNat($("#adCC").value, $("#adPhone").value), ph="+"+$("#adCC").value+nat;
    var pw=$("#adPass").value||"";
    var miss=function(id,m){ ADM.msg=m; var e=$("#adErr"); if(e) e.textContent=m; var f=$(id); if(f) f.focus() };
    if(String(nat).replace(/\D/g,"").length<6) return miss("#adPhone",t("badPhone")||aaL({ar:"اكتب رقم الهاتف كاملاً.",en:"Enter the full phone number.",de:"Telefonnummer eingeben."}));
    if(!pw) return miss("#adPass",aaL({ar:"اكتب كلمة المرور.",en:"Enter the password.",de:"Passwort eingeben."}));
    btn.disabled=true; btn.textContent=t("saving");
    try{
      var r=await rpc("bk_admin_login",{p_phone:ph,p_hash:await sha(pw)});
      ADM.token=r.token; try{localStorage.setItem("balkoun_adm",r.token)}catch(x){}
      ADM.mustChange=!!r.must_change; ADM.mustTemp=r.must_change?pw:null;
      if(r.must_change){ ADM.msg=""; render(); var f=$("#mcNew1"); if(f) f.focus(); return }   // a temporary password: choose your own first
      await adminLoad();
    }catch(e){ btn.disabled=false; btn.textContent=t("login");
      ADM.msg = e.message==="notadmin"||e.message==="badpass"?aaL({ar:"رقم الهاتف أو كلمة المرور غير صحيحة.",en:"Wrong phone number or password.",de:"Telefonnummer oder Passwort falsch."}):e.message==="locked"?lockedMsg(e):e.message==="suspended"?aaL({ar:"حسابك في لوحة الإدارة موقوف مؤقتاً. تواصل مع المشرف الرئيسي.",en:"Your panel access is suspended. Contact the owner.",de:"Ihr Zugang ist pausiert. Wenden Sie sich an den Inhaber."}):admErrMsg(e);
      render();
      // a wrong password: the phone stays (admKeep), the password box is emptied and focused, as on any sign-in page
      if(e.message==="notadmin"||e.message==="badpass"){ var pp=$("#adPass"); if(pp){ pp.value=""; pp.focus() } } }
  };
  if($("#adGo")) $("#adGo").onclick=doAdminLogin;
  /* ── recovery ── */
  var recPhone=function(){ var cc=($("#adCC")||{}).value||REC.cc||"963", p=phoneNat(cc, ($("#adPhone")||{}).value||REC.phone||""); REC.cc=cc; REC.phone=p; return "+"+cc+p };
  var recErr=function(m){ ADM.msg=m; var e=$("#adErr"); if(e) e.textContent=m };
  if($("#adForgot")) $("#adForgot").onclick=function(){ REC.mode="pick"; ADM.msg=""; render() };
  if($("#adRecBack")) $("#adRecBack").onclick=function(){ verifyPollStop(); AU.pollKeep=false; REC.mode=null; ADM.msg=""; render() };
  var recStart=async function(){ var ph=recPhone(); if(ph.length<9){ recErr(t("badPhone")||"phone"); return null }
    try{ var s=await rpc("bk_admin_verify_start",{p_phone:ph}); REC.ticket=s.ticket; REC.secret=s.secret; REC.bot=s.bot||SX("intake_bot",""); return s }
    catch(e){ var m=e.message||""; recErr(m==="notadmin"?GX("admRecNotAdmin"):m==="locked"?lockedMsg(e):m==="throttled"?GX("vThrottled"):m); return null } };
  var recPoll=function(){ AU.pollKeep=true; AU.ticket=REC.ticket; AU.secret=REC.secret;
    verifyPollStart(function(){ AU.pollKeep=false; REC.mode="newpass"; ADM.msg=""; render() }, function(){ AU.pollKeep=false; recErr(GX("vExpired")) }) };
  if($("#adRecTg")) $("#adRecTg").onclick=async function(){ this.disabled=true; var s=await recStart(); if(!s){ this.disabled=false; return } if(!s.telegram){ recErr(GX("admRecNoTg")); this.disabled=false; return } REC.mode="tg"; render(); recPoll() };
  if($("#adRecCode")) $("#adRecCode").onclick=function(){ recPhone(); REC.mode="code"; ADM.msg=""; render() };
  if($("#adRecSave")) $("#adRecSave").onclick=async function(){ var p1=$("#adNew1").value||"", p2=$("#adNew2").value||""; if(p1.length<6) return recErr(t("shortPass")); if(p1!==p2) return recErr(t("noMatch"));
    this.disabled=true; try{ await rpc("bk_admin_set_password_by_ticket",{p_ticket:REC.ticket,p_secret:REC.secret,p_hash:await sha(p1)}); REC.mode="done"; ADM.msg=""; render() }catch(e){ this.disabled=false; recErr(e.message==="notverified"||e.message==="expired"?GX("vExpired"):e.message) } };
  if($("#adRecCodeGo")) $("#adRecCodeGo").onclick=async function(){ var ph=recPhone(), code=($("#adRecCodeIn").value||"").trim(), p1=$("#adNew1").value||"", p2=$("#adNew2").value||"";
    if(ph.length<9) return recErr("phone"); if(code.replace(/[^A-Za-z0-9]/g,"").length<8) return recErr(GX("admRecBadCode")); if(p1.length<6) return recErr(t("shortPass")); if(p1!==p2) return recErr(t("noMatch"));
    this.disabled=true; try{ await rpc("bk_admin_recover",{p_phone:ph,p_code:code,p_hash:await sha(p1)}); REC.mode="done"; ADM.msg=""; render() }
    catch(e){ this.disabled=false; var m=e.message||""; recErr(m==="badcode"?GX("admRecBadCode"):m==="notadmin"?GX("admRecNotAdmin"):m==="locked"?lockedMsg(e):admErrMsg(m)) } };
  if($("#adPass")) $("#adPass").onkeydown=function(e){ if(e.key==="Enter"){ e.preventDefault(); doAdminLogin() } };
  if($("#adPhone") && !REC.mode) $("#adPhone").onkeydown=function(e){ if(e.key==="Enter"){ e.preventDefault(); var p=$("#adPass"); if(p&&!p.value) p.focus(); else doAdminLogin() } };
  if($("#adOut")) $("#adOut").onclick=async function(){
    if(aaImpHome()){ aaImpReturn(); return }   // inside another admin's panel: «sign out» = back to your own
    try{ await rpc("bk_admin_logout",{p_token:ADM.token}) }catch(e){}
    stopAdminAlertsPolling();
    ADM.token=null; ADM.data=null; ADM.editId=null; ADM.editRow=null;
    try{localStorage.removeItem("balkoun_adm")}catch(x){}
    VIEW="home"; render();
  };
  if($("#adViewSite")) $("#adViewSite").onclick=async function(){
    // logs the admin into their own account (every admin is also a
    // real row in the users table) rather than just showing an
    // anonymous, logged-out homepage — that only happened to look
    // like "viewing as a user" if the admin separately already had
    // their own regular session open, which usually isn't the case
    this.disabled = true;
    try{
      if(!USER){
        var u = await rpc("bk_admin_switch_to_user",{p_token:ADM.token});
        if(u && !u.error){ USER=u; saveSession(USER); loadSaved(); loadNotifications(); startNotifPolling(); }
      }
      VIEW="home"; scrollTo(0,0); render();
    }catch(e){ VIEW="home"; scrollTo(0,0); render(); }
  };
  if($("#adRefresh")) $("#adRefresh").onclick=function(){ var b=this; b.disabled=true; b.classList.add("spin"); adminLoad().then(function(){ admToast(t("refresh")+" ✓") }) };
  if($("#adBack")) $("#adBack").onclick=function(){ ADM.editId=null; ADM.editRow=null; render() };
  $$("[data-atab]").forEach(function(e){ e.onclick=async function(){
    var target=admResolveTab(e.dataset.atab);
    if(target!==ADM.tab && admDirty() && !(await admAsk(GX("hsDiscardConfirm")))) return;
    ADM.tab=target;
    window._admMobileDetail=false;
    var sb=$("#aSidebar"); if(sb) sb.classList.remove("on"); // auto-close on mobile after picking a section
    render();
    try{ window.scrollTo({top:0,behavior:"instant"}) }catch(e2){ try{ window.scrollTo(0,0) }catch(e3){} }
  } });
  $$("#aSidebar [data-agrp]").forEach(function(a){ var flip=function(){ var g=a.dataset.agrp, sub=a.nextElementSibling, on=!a.classList.contains("unf");
      var set=function(el,v){ el.classList.toggle("unf",v); el.setAttribute("aria-expanded",v?"true":"false"); var sb2=el.nextElementSibling; if(sb2&&sb2.classList.contains("asub")) sb2.classList.toggle("open",v); var bd=el.querySelector(".abadge2"); if(bd) bd.hidden=v };
      // opening a section folds the one open before it (owner 2026-12-15: the menu grew very long)
      if(on) $$("#aSidebar [data-agrp].unf").forEach(function(o){ if(o!==a) set(o,false) });
      set(a,on);
      try{ if(on) localStorage.setItem("bk_adm_navopen",JSON.stringify({g:g,tab:ADM.tab})); else localStorage.setItem("bk_adm_navopen",JSON.stringify({g:"-",tab:ADM.tab})) }catch(e){} };
    a.onclick=function(e){ e.preventDefault(); flip() };
    a.onkeydown=function(e){ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); flip() } } });
  if($("#aSidebarToggle")) $("#aSidebarToggle").onclick=function(e){
    e.stopPropagation(); var sb=$("#aSidebar"); if(sb) sb.classList.toggle("on");
  };
  if(!window._admDescTap){ window._admDescTap=true; document.addEventListener("click",function(e){ var d0=e.target.closest&&e.target.closest(".adm .apage-h p"); if(d0 && matchMedia("(max-width:700px)").matches) d0.classList.toggle("open") }) }
  if(!window._admSbClose){ window._admSbClose=true;   // tap outside or Escape closes the phone sidebar (once per page, not per render)
    document.addEventListener("click",function(e){ var sb=$("#aSidebar"); if(sb && sb.classList.contains("on") && !e.target.closest("#aSidebar,#aSidebarToggle")) sb.classList.remove("on") });
    document.addEventListener("keydown",function(e){ if(e.key==="Escape"){ var sb=$("#aSidebar"); if(sb) sb.classList.remove("on") } }) }
  // night mode: the header switch flips day/night; «المزيد» also offers "follow the device"
  var setTheme=function(v){ try{ if(v) localStorage.setItem("bk_adm_theme",v); else localStorage.removeItem("bk_adm_theme") }catch(e){} admApplyTheme(); render() };
  if($("#aTheme")) $("#aTheme").onclick=function(){ setTheme(admIsDark()?"light":"dark") };
  $$("#aThemeSeg [data-theme]").forEach(function(b){ b.onclick=function(){ setTheme(this.dataset.theme) } });
  if(!window._admThemeMq && window.matchMedia){ window._admThemeMq=true; try{ matchMedia("(prefers-color-scheme: dark)").addEventListener("change",function(){ if(!admTheme()&&VIEW==="admin"){ admApplyTheme(); render() } }) }catch(e){} }
  admWireMore();   // «عرض 25 أخرى» on every long list (one listener for the whole panel)
  if(!window._kgoWired){ window._kgoWired=true;
    document.addEventListener("click",function(e){ var c=e.target.closest&&e.target.closest("[data-kgo]"); if(c && c.closest(".adm")) admKpiGo(c.dataset.kgo) });
    document.addEventListener("keydown",function(e){ if(e.key!=="Enter"&&e.key!==" ") return; var c=e.target.closest&&e.target.closest("[data-kgo]"); if(c && c.closest(".adm")){ e.preventDefault(); admKpiGo(c.dataset.kgo) } }) }
  // phone: the section's page strip scrolls so the open page sits in full view, never cut at the edge
  $$(".asubtabs").forEach(function(st){ var on=st.querySelector(".on"); if(!on) return; var r=on.getBoundingClientRect(), sr=st.getBoundingClientRect(); if(r.left<sr.left+8||r.right>sr.right-8) st.scrollLeft+=(r.left+r.width/2)-(sr.left+sr.width/2) });
  // phone cards label each value with its column header; copy the header onto any cell that doesn't carry one
  $$(".adm .ltbl table,.adm .atable table").forEach(function(tb){ var hs=[].map.call(tb.querySelectorAll("thead th"),function(th){ return th.textContent.trim() }); if(!hs.length) return;
    [].forEach.call(tb.querySelectorAll("tbody tr"),function(tr){ [].forEach.call(tr.children,function(td,i){ if(hs[i]&&!td.hasAttribute("data-th")) td.setAttribute("data-th",hs[i]) }) }) });
  // phone: «المزيد» sheet, search on demand
  var more=$("#aMore");
  if($("#aMoreBtn")&&more) $("#aMoreBtn").onclick=function(e){ e.stopPropagation(); more.hidden=!more.hidden };
  if($("#aMoreX")&&more) $("#aMoreX").onclick=function(){ more.hidden=true };
  if(more) more.onclick=function(e){ if(e.target===more) more.hidden=true };
  $$("#aMore [data-alang]").forEach(function(b){ b.onclick=function(){ L=this.dataset.alang; try{ localStorage.setItem("balkoun_lang",L) }catch(err){} render() } });
  $$("#aMore [data-moreclick]").forEach(function(b){ b.onclick=function(){ var tgt=$("#"+this.dataset.moreclick); if(more) more.hidden=true; if(tgt) tgt.click() } });
  if($("#aSearchBtn")) $("#aSearchBtn").onclick=function(e){ e.stopPropagation(); var hd=this.closest(".adm-top"); if(!hd) return; hd.classList.toggle("qopen"); var qi=$("#aNavQ"); if(qi&&hd.classList.contains("qopen")) qi.focus() };
  var nq=$("#aNavQ"); if(nq){ var hitsBox=$("#aNavHits"), hitSel=0;
    // panel pages first, then what the data search found (bk_admin_search: read only), each kind under its own heading
    var allHits=function(q){ var nav=admNavHits(q), r=(ADM._sres&&ADM._sres.q===q)?ADM._sres.r:null, setG={ar:"الإعدادات",en:"Settings",de:"Einstellungen"}[L]||"Settings";
      var pages=nav.filter(function(h){ return h.kind!=="set" }).map(function(h){ h.grp=GX("aSrchPages"); return h }), sets=nav.filter(function(h){ return h.kind==="set" }).map(function(h){ h.grp=setG; return h });
      return pages.concat(sets, r?admDataHits(r):[]) };
    var drawHits=function(){ var q=nq.value.trim(), hits=allHits(q); hitSel=0; if(!hitsBox) return; if(!q){ hitsBox.hidden=true; hitsBox.innerHTML=""; return }
      var busy=q.length>=2&&!(ADM._sres&&ADM._sres.q===q), lastG=null, html="";
      hits.forEach(function(h,i){ if(h.grp!==lastG){ html+='<div class="anav-grp">'+esc(h.grp)+'</div>'; lastG=h.grp }
        html+='<button type="button" data-hit="'+i+'" class="'+(i===hitSel?'on':'')+'"><b>'+esc(h.label)+'</b><small>'+esc(h.where||"")+'</small></button>' });
      hitsBox.hidden=false; hitsBox.innerHTML = (html||(busy?'':'<div class="anav-none">'+GX("aNavNone")+'</div>'))+(busy?'<div class="anav-none">'+GX("aSrchBusy")+'</div>':'');
      $$("#aNavHits [data-hit]").forEach(function(b){ b.onmousedown=function(e){ e.preventDefault(); pick(+b.dataset.hit) } }) };
    var pick=function(i){ var hits=allHits(nq.value.trim()), h=hits[i]; if(!h) return; nq.value=""; if(hitsBox){ hitsBox.hidden=true }
      if(h.go){ h.go(); return } admGo(h.tab); if(h.kind==="set") setTimeout(function(){ admSetFind(h) },150); else if(h.hint) setTimeout(function(){ admToast(h.hint) },350) };
    var runSearch=function(){ var raw=nq.value.trim(); clearTimeout(ADM._sT); if(raw.length<2) return;
      ADM._sT=setTimeout(function(){ rpc("bk_admin_search",{p_token:ADM.token,p_q:raw,p_country:admScope()}).then(function(r){ ADM._sres={q:raw,r:r||{}}; if(nq.value.trim()===raw&&hitsBox&&!hitsBox.hidden) drawHits() }).catch(function(){ ADM._sres={q:raw,r:{}}; if(nq.value.trim()===raw) drawHits() }) },300) };
    // the results list shows pages and data together, so the sidebar stays as it is while typing (redesign 2026-10-16)
    nq.oninput=function(){ drawHits(); runSearch() };
    nq.onfocus=function(){ admSetWarm(); if(nq.value.trim()) drawHits() }; nq.onblur=function(){ setTimeout(function(){ if(hitsBox) hitsBox.hidden=true },150) };
    nq.onkeydown=function(e){ var n=$$("#aNavHits [data-hit]").length; if(e.key==="ArrowDown"&&n){ e.preventDefault(); hitSel=(hitSel+1)%n } else if(e.key==="ArrowUp"&&n){ e.preventDefault(); hitSel=(hitSel-1+n)%n } else if(e.key==="Enter"){ e.preventDefault(); if(n) pick(hitSel); else { var a=$("#aSidebar a[data-atab]:not([hidden])"); if(a) a.click() } return } else if(e.key==="Escape"){ nq.value=""; nq.oninput(); return } else return;
      $$("#aNavHits [data-hit]").forEach(function(b,i){ b.classList.toggle("on",i===hitSel) }) } }
  if($("#aLang")) $("#aLang").onchange=function(){ L=this.value; try{localStorage.setItem("balkoun_lang",L)}catch(err){} render() };
  if(!ADM.countries && !ADM._cLoading && DB && ADM.token){ ADM._cLoading=true; DB.rpc("bk_admin_countries",{p_token:ADM.token}).then(function(r){ ADM._cLoading=false; if(r&&r.data&&r.data.length>1){ ADM.countries=r.data; render() } else if(r&&r.data) ADM.countries=r.data }) }
  if($("#aCountry")) $("#aCountry").onchange=function(){ admPickCountry(this.value) }
  $$("[data-cgo]").forEach(function(b){ b.onclick=function(){ var a=b.dataset.cgo.split(":"); admPickCountry(a[0],a[1]==="undefined"?null:a[1]); scrollTo(0,0) } });   // the switch card + the countries page tiles, on every page;
  if($("#acbarSel")) $("#acbarSel").onchange=function(){ admPickCountry(this.value, ADM.tab); scrollTo(0,0) };
  admSectionize(); admTablesToCards(); admSetVisit(); admNavCss(); aaImpBar();

  var act=async function(fn,args){ if(ADM._actBusy){ admToast(aaL({ar:"لحظة، العملية السابقة لم تنتهِ بعد. أعد المحاولة بعد ثانية.",en:"One moment, the previous action is still running. Try again in a second.",de:"Moment, die vorige Aktion läuft noch."}),"bad"); return false } ADM._actBusy=true;
    try{ await rpc(fn,args); ADM.uListings=null; await adminLoad(); admToast(t("savedOk")); return true }
    catch(e){ admToast(e,"bad"); return false } finally{ ADM._actBusy=false } };

  $$("[data-alive]").forEach(function(e){ e.onclick=function(){
    act("bk_admin_set_status",{p_token:ADM.token,p_listing:+e.dataset.alive,p_status:"live"}) }});
  $$("[data-apend]").forEach(function(e){ e.onclick=function(){
    act("bk_admin_set_status",{p_token:ADM.token,p_listing:+e.dataset.apend,p_status:"hidden"}) }});
  $$("[data-areject]").forEach(function(e){ e.onclick=async function(){
    var reason=(await admPrompt(GX("rejectReasonQ"),"",{multiline:true,danger:true,ok:aaL({ar:"رفض",en:"Reject",de:"Ablehnen"})})); if(reason===null) return;   // cancel keeps the listing pending
    act("bk_admin_set_status",{p_token:ADM.token,p_listing:+e.dataset.areject,p_status:"rejected",p_reason:reason.trim()||null}) }});
  $$("[data-adel]").forEach(function(e){ e.onclick=async function(){
    var why=(await admPrompt(GX("ldelReasonQ"),"",{title:t("confirmDel"),multiline:true,danger:true,ok:aaL({ar:"حذف",en:"Delete",de:"Löschen"})})); if(why===null) return;   // cancel keeps the listing; an empty note is fine
    var id=e.dataset.adel;
    if(await act("bk_admin_delete_listing",{p_token:ADM.token,p_listing:+id,p_reason:why.trim()||null})) trashListingFiles(id).catch(function(){});   // files go only after the listing is really deleted
  }});
  $$("[data-ablock]").forEach(function(e){ e.onclick=async function(){
    if(e.dataset.on==="1" && !(await admAsk(GX("confirmBlock")))) return;
    act("bk_admin_block_user",{p_token:ADM.token,p_user:e.dataset.ablock,p_blocked:e.dataset.on==="1"}) }});
  // permanent delete (super admin): two confirmations, then the server purge, then the member's files go to the trash
  $$("[data-adeluser]").forEach(function(e){ e.onclick=async function(){
    var nm=e.dataset.name||"";
    if(!(await admConfirm({title:unesc(GX("confirmDelUser").replace("{n}",nm)),danger:true,typed:L==="ar"?"حذف":"DELETE",ok:aaL({ar:"حذف",en:"Delete",de:"Löschen"})}))) return;
    e.disabled=true;
    try{ var r=await rpc("bk_admin_delete_user",{p_token:ADM.token,p_user:e.dataset.adeluser});
      await trashMemberFiles(r);
      ADM.userOpen=null; await adminLoad(); admToast(GX("delUserDone").replace("{n}",nm)) }
    catch(err){ e.disabled=false; var m=err.message||"error"; admToast(m==="isadmin"?GX("delUserIsAdmin"):m==="self"?GX("delUserSelf"):m,"bad") } }});

  $$("[data-utype]").forEach(function(sel){ sel.onchange=function(){ act("bk_admin_set_account_type",{p_token:ADM.token,p_user:this.dataset.utype,p_type:this.value}) } });
  $$(".lvlpick").forEach(function(sel){ if(!sel.dataset.uid) return; sel.onchange=function(){
    act("bk_admin_set_level",{p_token:ADM.token,p_user:this.dataset.uid,p_level:this.value}) }});
  if($("#uSortPick")) $("#uSortPick").onchange=function(){ ADM.userSort=this.value; render() };
  if($("#uLevelPick")) $("#uLevelPick").onchange=function(){ ADM.userLevelFilter=this.value; render() };
  if($("#uBlockPick")) $("#uBlockPick").onchange=function(){ ADM.userBlockedFilter=this.value; render() };
  if($("#uAbDays")) $("#uAbDays").onchange=function(){ ADM.abDays=+this.value; render() };
  if($("#uAbMode")) $("#uAbMode").onchange=function(){ ADM.abMode=this.value; render() };

  $$("[data-uopen]").forEach(function(e){ e.onclick=function(){ ADM.userOpen = ADM.userOpen===e.dataset.uopen ? null : e.dataset.uopen; ADM.rateTarget=null; ADM.pwTarget=null; render() }});
  $$("tr[data-urow]").forEach(function(tr){ tr.onclick=function(e){ if(e.target.closest("input,button,a,select,label")) return; var id=this.dataset.urow; ADM.userOpen=(ADM.userOpen===id?null:id); ADM.rateTarget=null; ADM.pwTarget=null; ADM.uEdit=null; render() } });
  if($("#udClose")) $("#udClose").onclick=function(){ ADM.userOpen=null; ADM.rateTarget=null; ADM.pwTarget=null; ADM.uEdit=null; render() };
  $$("tr[data-agrow]").forEach(function(tr){ tr.onclick=function(e){ if(e.target.closest("input,button,a,select,label")) return; var id=+this.dataset.agrow; ADM.agOpen=(ADM.agOpen===id?null:id); render() } });
  if($("#agdClose")) $("#agdClose").onclick=function(){ ADM.agOpen=null; render() };
  $$("[data-umsg]").forEach(function(e){ e.onclick=function(){ ADM.notifTargetUid=e.dataset.umsg; admGo("msgs") }});
  $$("[data-uagency]").forEach(function(e){ e.onclick=function(){ admAgencyEdit({user_id:e.dataset.uagency,name:e.dataset.name||""}) } });
  $$("[data-agedit]").forEach(function(e){ e.onclick=function(){ admAgencyEdit({user_id:e.dataset.agedit,name:e.dataset.name||""}) } });
  if($("#agmNew")) $("#agmNew").onclick=function(){ admAgencyEdit({}) };
  if($("#agQ")) $("#agQ").oninput=function(){ var v=this.value; clearTimeout(ADM._agQT); ADM._agQT=setTimeout(function(){ ADM.agQ=v; render(); var el=$("#agQ"); if(el){ el.focus(); try{ el.setSelectionRange(el.value.length,el.value.length) }catch(e){} } },160) };
  // open the site in a new tab signed in as this member (their listings are then posted under their own account)
  $$("[data-uloginas]").forEach(function(e){ e.onclick=function(){ admLoginAs(e, e.dataset.uloginas, e.dataset.name||"") } });
  $$("[data-udm],[data-cdm]").forEach(function(e){ e.onclick=function(){ admDirectMsg({user_id:e.dataset.udm||null, contact_id:e.dataset.cdm||null, name:e.dataset.name||""}) }});
  $$("[data-arate]").forEach(function(e){ e.onclick=function(){
    ADM.rateTarget=e.dataset.arate; ADM.rateStars=0; ADM.rateMsg=""; ADM.pwTarget=null; render() }});
  $$("[data-apw]").forEach(function(e){ e.onclick=function(){
    ADM.pwTarget=e.dataset.apw; ADM.pwMsg=""; ADM.rateTarget=null; render() }});
  if($("#aRevCancel")) $("#aRevCancel").onclick=function(){ ADM.rateTarget=null; render() };
  if($("#aPwCancel")) $("#aPwCancel").onclick=function(){ ADM.pwTarget=null; render() };
  // edit a member's own details from the panel (name, phone, email, city, country, bio)
  $$("[data-uedit]").forEach(function(e){ e.onclick=async function(){
    if(ADM.uEdit===e.dataset.uedit){ ADM.uEdit=null; render(); return }
    ADM.uEdit=e.dataset.uedit; ADM.uEditData=null; ADM.uEditMsg=""; ADM.uEditLoading=true; ADM.pwTarget=null; ADM.rateTarget=null; render();
    try{ var r=await rpc("bk_admin_get_user",{p_token:ADM.token,p_user:ADM.uEdit}); ADM.uEditData=r||{} }
    catch(err){ ADM.uEditMsg=err.message||"error" }
    ADM.uEditLoading=false; render() }});
  if($("#ueCancel")) $("#ueCancel").onclick=function(){ ADM.uEdit=null; render() };
  if($("#ueSave")) $("#ueSave").onclick=async function(){
    var v=function(id){ var el=$("#"+id); return el?el.value:"" };
    var patch={name:v("ueName"),family_name:v("ueFamily"),phone:v("uePhone"),email:v("ueEmail"),city:v("ueCity"),country:v("ueCountry"),bio:v("ueBio")};
    if(!patch.name.trim()){ ADM.uEditMsg=t("firstName"); render(); return }
    this.disabled=true;
    try{ await rpc("bk_admin_edit_user",{p_token:ADM.token,p_user:ADM.uEdit,p_patch:patch}); ADM.uEdit=null; admToast(t("savedOk")); await adminLoad() }
    catch(err){ var m=err.message||"error"; ADM.uEditMsg = m==="phone_taken"?GX("uPhoneTaken") : m==="isadmin"?GX("delUserIsAdmin") : m; render() }
  };
  // the member's listings, filtered inside the panel's listings tab
  $$("[data-ulist]").forEach(function(e){ e.onclick=function(){ ADM.listUser={id:e.dataset.ulist,name:e.dataset.name||""}; admGo("listings") }});
  if($("#ulClear")) $("#ulClear").onclick=function(){ ADM.listUser=null; render() };
  ownWire();   // the advertiser card: «⋯» list, open-member links, copy number, link a bot listing to a member
  $$("[data-astar]").forEach(function(s){ s.onclick=function(){ ADM.rateStars=+this.dataset.astar; render() } });
  if($("#aRevSave")) $("#aRevSave").onclick=async function(){
    if(!ADM.rateStars){ ADM.rateMsg=t("pickStars"); render(); return }
    try{
      await rpc("bk_admin_review_set",{p_token:ADM.token,p_target:ADM.rateTarget,
        p_stars:ADM.rateStars,p_body:($("#aRevBody")||{}).value||""});
      ADM.rateTarget=null; await adminLoad();
    }catch(e){ ADM.rateMsg=e.message||"error"; render() }
  };
  if($("#aPwSave")) $("#aPwSave").onclick=async function(){ var btn=this; if(btn.disabled) return;
    var m=$("#aPwMsg"), np=pwPairRead("aNew"); if(np.err){ if(m) m.textContent=np.err; return }
    btn.disabled=true; var txt=btn.textContent; btn.textContent=t("saving");
    try{
      await rpc("bk_admin_reset_password",{p_token:ADM.token,p_user:ADM.pwTarget,p_new_pass:np.pw});
      ADM.pwMsg=""; ADM.pwTarget=null; render(); admToast(aaL({ar:"حُفظت كلمة المرور الجديدة. أعطها للعضو.",en:"New password saved. Give it to the member.",de:"Neues Passwort gespeichert."}));
    }catch(e){ btn.disabled=false; btn.textContent=txt; if(m) m.textContent=admErrMsg(e) }
  };

  // open the full listing editor
  $$("[data-apromo]").forEach(function(b){ b.onclick=function(){ ADM.social={id:this.dataset.apromo,src:"fb-damas",tab:"text",fmt:"45"}; admGo("social") } });
  wireAdmPm();
  $$("[data-adopen]").forEach(function(e){ e.onclick=async function(){
    // full parity with a member's own "Edit listing" page — location,
    // every detail field, all of it — rather than the old handful-
    // of-fields inline form. bk_admin_listing already returns every
    // raw column (select ll.*), and fromRow() is the exact same
    // normalizer the rest of the site uses to turn that raw row into
    // the shape editView() expects, so this is genuinely the same
    // form a member sees, just reached from the admin side
    var id=+e.dataset.adopen;
    EDIT={id:id, row:null, msg:"", photos:[], lat:null, lng:null, locTouched:false, isAdmin:true};
    VIEW="edit"; scrollTo(0,0); render();
    try{
      var r=await rpc("bk_admin_listing",{p_token:ADM.token,p_id:id});
      if(r&&r.error) throw new Error(r.error);
      var row=fromRow(r);
      // the raw row carries ids, not names: resolve the governorate / area names the edit form shows and saves
      if(!row.g&&r.governorate_id&&window.GEO_META){ var gname=Object.keys(GEO_META.govId||{}).filter(function(k){ return GEO_META.govId[k]===r.governorate_id })[0]; if(gname){ row.g=gname; var ak=Object.keys(GEO_META.areaId||{}).filter(function(k){ return GEO_META.areaId[k]===r.area_id })[0]; row.a=ak?ak.slice(gname.length+1):"" } }
      EDIT.row=row; EDIT.lat=row.lat||null; EDIT.lng=row.lng||null;
      try{ var ph=await rpc("bk_photos",{p_listing:id}); EDIT.photos=ph||[] }catch(e){}   // the same photo / video manager the member sees
      try{ var ags=ADM_AG||await rpcScoped("bk_admin_agencies",{p_token:ADM.token,p_country:admScope()}); EDIT.agencies=(ags||[]).filter(function(a){ return a.status==="approved" }) }catch(e){ EDIT.agencies=[] }   // to move the listing to another agency
      render();
    }catch(err){ admAlert(err.message||"error"); VIEW="admin"; render() }
  }});

      // reply to a report or piece of feedback
  $$("[data-replysend]").forEach(function(btn){ btn.onclick=async function(){
    var key=btn.dataset.replysend, kind=key.split(":")[0], id=+key.split(":")[1];
    var box=$('[data-replybox="'+key+'"]');
    var txt=box?box.value.trim():"";
    if(!txt){ if(box) box.focus(); return }
    btn.disabled=true; btn.textContent=t("saving");
    try{ await rpc("bk_admin_reply",{p_token:ADM.token,p_kind:kind,p_id:id,p_reply:txt}); await adminLoad() }
    catch(e){ admAlert(e.message||"error"); btn.disabled=false; btn.textContent=t("sendReply") } }});
    $$("[data-tosolved]").forEach(function(e){ e.onclick=async function(){
    var key=this.dataset.tosolved, kind=key.split(":")[0], id=+key.split(":")[1], val=this.dataset.val==="1";
    try{ await rpc("bk_admin_set_solved",{p_token:ADM.token,p_kind:kind,p_id:id,p_solved:val}); await adminLoad() }
    catch(e){ admAlert(e.message||"error") }
  }});
  $$("[data-setprio]").forEach(function(e){ e.onclick=async function(){
    var key=this.dataset.setprio, kind=key.split(":")[0], id=+key.split(":")[1], val=this.dataset.prioval;
    try{ await rpc("bk_admin_set_priority",{p_token:ADM.token,p_kind:kind,p_id:id,p_priority:val}); await adminLoad() }
    catch(e){ admAlert(e.message||"error") }
  }});

  // reviews moderation
  $$("[data-delreview]").forEach(function(e){ e.onclick=async function(){
    if((await admAsk(t("confirmDelReview")))) act("bk_admin_delete_review",{p_token:ADM.token,p_id:+e.dataset.delreview}) }});
  if(ADM.tab==="reviews" && !ADM._reviewsLoaded){
    ADM._reviewsLoaded=true;
    rpcScoped("bk_admin_reviews",{p_token:ADM.token,p_country:admScope()}).then(function(r){
      if(ADM.data){ ADM.data.reviews=r||[]; render() } }).catch(function(){});
  }
  if(ADM.tab==="dashboard") syncOwnerListings();
  if((ADM.tab==="stats"||ADM.tab==="dashboard") && !ADM._statsLoaded){
    ADM._statsLoaded=true;
    rpcScoped("bk_admin_stats",{p_token:ADM.token,p_country:admScope()}).then(function(r){
      ADM.stats=r||null; ADM.statsErr=""; render()
    }).catch(function(e){
      ADM.stats=null; ADM.statsErr=(e&&e.message)||"error"; render()
    });
  }
  if(!ADM.range) ADM.range=7;
  if((ADM.tab==="dashboard"||ADM.tab==="stats"||ADM.tab==="ads") && can("stats.view") && (!ADM._anLoaded || ADM._anRange!==ADM.range)){
    ADM._anLoaded=true; ADM._anRange=ADM.range;
    syncVisitorsNow();
    rpcScoped("bk_admin_analytics",{p_token:ADM.token,p_days:ADM.range,p_country:admScope()}).then(function(r){ ADM.an=(r&&typeof r==="object"&&!Array.isArray(r))?Object.assign({users_activity:{}},r):{users_activity:{}}; if(!ADM.an.users_activity) ADM.an.users_activity={}; render() }).catch(function(e){ ADM.anErr=e.message||String(e); render() });
  }
  if(ADM.tab==="users" && ADM.userBlockedFilter==="deleted" && !ADM._delUsersLoaded){
    ADM._delUsersLoaded=true; ADM.delUsersErr=null;
    rpcScoped("bk_admin_deleted_users",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.delUsers=r||[]; render() }).catch(function(e){ ADM.delUsers=[]; ADM.delUsersErr=e.message||String(e); render() });
  }
  if(ADM.tab==="users" && !ADM._uactLoaded && can("stats.view")){
    ADM._uactLoaded=true;
    rpcScoped("bk_admin_user_activity",{p_token:ADM.token,p_country:admScope()}).then(function(r){ var m={}; (r||[]).forEach(function(u){ m[u.id]=u }); ADM.uact=m; render() }).catch(function(){});
  }
  if(ADM.tab==="listings" && ADM.lf && ADM.lf.view==="deleted" && !ADM._ldelLoaded){
    ADM._ldelLoaded=true; ADM.ldelErr=null;
    rpcScoped("bk_admin_deleted_listings",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.ldel=r||[]; render() }).catch(function(e){ ADM.ldel=[]; ADM.ldelErr=e.message||String(e); render() });
  }
  if(ADM.tab==="listings" && ADM.lf && ADM.lf.view==="dupes" && !ADM._ldupLoaded){
    ADM._ldupLoaded=true; ADM.ldupErr=null;
    rpcScoped("bk_admin_duplicate_listings",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.ldup=r||[]; render() }).catch(function(e){ ADM.ldup=[]; ADM.ldupErr=e.message||String(e); render() });
  }
  if(ADM.tab==="listings" && !(ADM.lf&&ADM.lf.view)) admLpgFetch();   // the list itself: one page from the database
  if(ADM.tab==="listings" && can("lperf.view") && (!ADM._lstatsLoaded || ADM._lstatsRange!==ADM.range)){
    ADM._lstatsLoaded=true; ADM._lstatsRange=ADM.range;
    rpcScoped("bk_admin_listing_stats",{p_token:ADM.token,p_days:ADM.range,p_country:admScope()}).then(function(r){ var m={}; (r||[]).forEach(function(x){ m[x.id]=x }); ADM.lstats=m; render() }).catch(function(){});
  }
  $$("[data-arange]").forEach(function(b){ b.onclick=function(){ ADM.range=+this.dataset.arange; render() } });
  if($("#uActPick")) $("#uActPick").onchange=function(){ ADM.userActFilter=this.value; render() };
  if(ADM.tab==="audit" && !ADM._auditLoaded){ ADM._auditLoaded=true; ADM.audit=undefined;
    rpcScoped("bk_admin_audit",{p_token:ADM.token,p_country:admScope(),p_limit:1000}).then(function(r){ ADM.audit=Array.isArray(r)?r:[]; render() }).catch(function(e){ ADM.audit={error:e.message||"error"}; render() }) }
  if(ADM.tab==="storage" && !ADM._storageReportLoaded){
    ADM._storageReportLoaded=true;
    rpc("bk_admin_storage_report",{p_token:ADM.token}).then(function(r){ ADM.storageReport=r; render() }).catch(function(e){ ADM.storageReport={error:e.message||"error"}; render() });
  }
  if($("#stRefresh")) $("#stRefresh").onclick=function(){ ADM._storageReportLoaded=false; ADM._storageUsageLoaded=false; ADM.storageReport=null; ADM.storageUsage=null; render() };
  if($("#stEmptyTrash")) $("#stEmptyTrash").onclick=async function(){
    var n=this.dataset.n, btn=this, msg=$("#stTrashMsg");
    if(!(await admAsk(GX("stTrashConfirm").replace("{n}",n)))) return;
    btn.disabled=true; if(msg) msg.textContent=GX("stDeleting");
    var paths=((ADM.storageReport&&ADM.storageReport.trash_paths)||[]).slice();
    for(var i=0;i<paths.length;i+=100){ await storageRemove(paths.slice(i,i+100)); if(msg) msg.textContent=GX("stDeleting")+" "+Math.min(i+100,paths.length)+"/"+paths.length }
    ADM._storageReportLoaded=false; ADM._storageUsageLoaded=false; ADM.storageReport=null; ADM.storageUsage=null; render();
  };
  var stReload=function(){ ADM._storageReportLoaded=false; ADM._storageUsageLoaded=false; ADM.storageReport=null; ADM.storageUsage=null; render() };
  $$("[data-stdel]").forEach(function(b){ b.onclick=async function(){ var pth=this.dataset.stdel; if(!(await admAsk(GX("stDelOneConfirm")))) return; this.disabled=true; var r=await storageRemove([pth]); if(r&&r.error){ admAlert(r.error.message||r.error); this.disabled=false; return } stReload() } });
  $$("[data-strestore]").forEach(function(b){ b.onclick=async function(){ var pth=this.dataset.strestore; this.disabled=true; var r=await storageRestore([pth]); if(r&&r.error){ admAlert(r.error.message||r.error); this.disabled=false; return } if(r&&r.data&&r.data.failed&&r.data.failed.length){ admAlert(GX("stRestoreFailed")); this.disabled=false; return } stReload() } });
  if($("#stDelOrphans")) $("#stDelOrphans").onclick=async function(){
    var n=this.dataset.n, btn=this, msg=$("#stDelMsg");
    if(!(await admAsk(GX("stDelConfirm").replace("{n}",n)))) return;
    btn.disabled=true; if(msg) msg.textContent=GX("stDeleting");
    var folders=((ADM.storageReport&&ADM.storageReport.orphans)||[]).map(function(o){ return String(o.folder) });
    for(var i=0;i<folders.length;i++){ await clearStorageFolder(folders[i]); if(msg) msg.textContent=GX("stDeleting")+" "+(i+1)+"/"+folders.length }
    ADM._storageReportLoaded=false; ADM._storageUsageLoaded=false; ADM.storageReport=null; ADM.storageUsage=null; render();
  };
  // leftover og-share.png.stale* copies (2026-10-11): generated artifacts from the share-card regen-via-rename
  // trick, never a real photo or video — same bulk-delete pattern as trash/orphans, gated to super admins
  if($("#stDelStale")) $("#stDelStale").onclick=async function(){
    var n=this.dataset.n, btn=this, msg=$("#stStaleMsg");
    if(!(await admAsk(GX("stDelStaleConfirm").replace("{n}",n)))) return;
    btn.disabled=true; if(msg) msg.textContent=GX("stDeleting");
    var paths=((ADM.storageReport&&ADM.storageReport.stale_paths)||[]).slice();
    for(var i=0;i<paths.length;i+=100){ await storageRemove(paths.slice(i,i+100)); if(msg) msg.textContent=GX("stDeleting")+" "+Math.min(i+100,paths.length)+"/"+paths.length }
    ADM._storageReportLoaded=false; ADM._storageUsageLoaded=false; ADM.storageReport=null; ADM.storageUsage=null; render();
  };
  $$("[data-stopenl]").forEach(function(b){ b.onclick=function(){ ADM.lopen=+this.dataset.stopenl; admGo("listings") } });
  if((ADM.tab==="dashboard"||ADM.tab==="stats"||ADM.tab==="storage") && (can("storage.view")||can("stats.view")) && !ADM._storageUsageLoaded){
    ADM._storageUsageLoaded=true;
    rpc("bk_admin_storage_usage",{p_token:ADM.token}).then(function(r){
      ADM.storageUsage=r||null; render()
    }).catch(function(){});
  }
  if(ADM.tab==="msgs" && ADM.alertsUnread){
    ADM.alertsUnread=0; ADM.alerts.forEach(function(n){n.is_read=true});
    rpc("bk_admin_mark_notifications_read",{p_token:ADM.token}).catch(function(){});
  }
  // also needed for the Media Library's own "ads" category, not just
  // the dedicated Ad Squares tab — without this, navigating straight
  // to Photos > Ads never loads the slot data the "in use" check
  // depends on, so every file looks unused regardless of whether it
  // actually is (the exact bug reported: everything shown as unused)
  if((ADM.tab==="ads" || (ADM.tab==="photos" && ADM.mediaCategory==="ads")) && !ADM._adSlotsLoaded){
    ADM._adSlotsLoaded=true;
    rpc("bk_admin_list_ads",{p_token:ADM.token,p_country:COUNTRY}).then(function(r){
      ADM.adSlots=r||[]; render()
    }).catch(function(){});
  }
  if(ADM.tab==="photos" && !ADM._photosLoaded){
    ADM._photosLoaded=true;
    ADM._photosLoading=true;
    rpcScoped("bk_admin_photos",{p_token:ADM.token,p_country:admScope(),p_limit:2000}).then(function(r){
        ADM._photosLoading=false; ADM.photosList = r||[]; render();
      }).catch(function(){ ADM._photosLoading=false; ADM.photosList=[]; render() });
  }
  // the three non-listing media categories (ads/banners/background)
  // each get their own storage folder pair (photos/<cat> and
  // videos/<cat>) — fetched together and cached per category the
  // first time that tab is opened, so switching between them doesn't
  // re-fetch every time
  if(ADM.tab==="photos" && !ADM._mediaUsedLoaded){ ADM._mediaUsedLoaded=true; rpc("bk_admin_media_used",{p_token:ADM.token}).then(function(r){ ADM.mediaUsed=r||{}; render() }).catch(function(){}) }
  if(ADM.tab==="photos" && ADM.mediaCategory && ADM.mediaCategory!=="listings" && DB
     && !(ADM._mediaLoadedCats||{})[ADM.mediaCategory]){
    var cat = ADM.mediaCategory;
    // the OLD flat folder each category used before this reorganization
    // (banners' old folder was singular: "banner", not "banners") —
    // anything uploaded before this change is still sitting there, so
    // it has to be included too or it would look like it vanished
    var oldFolder = {ads:"ads", banners:"banner", background:"hero"}[cat];
    ADM._mediaLoadedCats = ADM._mediaLoadedCats||{};
    ADM._mediaLoadedCats[cat] = true;
    ADM._mediaLoading = cat;
    var isVideoName = function(name){ return /\.(mp4|webm|mov|m4v)$/i.test(name) };
    Promise.all([
      DB.storage.from("photos").list("photos/"+cat,{limit:200,sortBy:{column:"created_at",order:"desc"}}),
      DB.storage.from("photos").list("videos/"+cat,{limit:200,sortBy:{column:"created_at",order:"desc"}}),
      DB.storage.from("photos").list(oldFolder,{limit:200,sortBy:{column:"created_at",order:"desc"}})
    ]).then(function(results){
      if(ADM._mediaLoading===cat) ADM._mediaLoading=null;
      var combined = [];
      (results[0]&&results[0].data||[]).forEach(function(f){
        if(!f.name || f.name===".emptyFolderPlaceholder") return;
        var path = "photos/"+cat+"/"+f.name;
        combined.push({name:f.name, path:path, isVideo:false, publicUrl:DB.storage.from("photos").getPublicUrl(path).data.publicUrl,
          uploadedAt:f.created_at});
      });
      (results[1]&&results[1].data||[]).forEach(function(f){
        if(!f.name || f.name===".emptyFolderPlaceholder") return;
        var path = "videos/"+cat+"/"+f.name;
        combined.push({name:f.name, path:path, isVideo:true, publicUrl:DB.storage.from("photos").getPublicUrl(path).data.publicUrl,
          uploadedAt:f.created_at});
      });
      (results[2]&&results[2].data||[]).forEach(function(f){
        if(!f.name || f.name===".emptyFolderPlaceholder") return;
        var path = oldFolder+"/"+f.name;
        combined.push({name:f.name, path:path, isVideo:isVideoName(f.name), publicUrl:DB.storage.from("photos").getPublicUrl(path).data.publicUrl,
          uploadedAt:f.created_at});
      });
      combined.sort(function(a,b){ return new Date(b.uploadedAt||0) - new Date(a.uploadedAt||0) });
      ADM.mediaFiles = ADM.mediaFiles||{};
      ADM.mediaFiles[cat] = combined;
      render();
    }).catch(function(){ if(ADM._mediaLoading===cat) ADM._mediaLoading=null; render() });
  }
  // the agencies and engagements lists reload every time their tab is opened, so a request made a minute ago is there
  wireAdminBell();
  if(ADM.tab!=="agencies_adm"){ ADM._agLoaded=false } if(ADM.tab!=="engage"){ ADM._engDays=null }
  if(ADM.tab!=="wanted_adm"){ ADM._wLoaded=false }
  // users page: how many open/pending requests each member has, next to their listing count (read once per visit)
  if(ADM.tab==="users" && !ADM._wcLoading && ADM_WC===null){ ADM._wcLoading=true;
    rpcScoped("bk_admin_wanted",{p_token:ADM.token,p_country:admScope()}).then(function(r){ var m={}; (r||[]).forEach(function(w){ if(w.status==="open"||w.status==="pending") m[w.user_id]=(m[w.user_id]||0)+1 }); ADM_WC=m; ADM._wcLoading=false; render() }).catch(function(){ ADM_WC={}; ADM._wcLoading=false }) }
  if(ADM.tab!=="users") ADM_WC=null;
  if(ADM.tab==="wanted_adm"){
    if(!ADM._wLoaded){ ADM._wLoaded=true; rpcScoped("bk_admin_wanted",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM_W=r||[]; render() }).catch(function(e){ ADM_W=[]; render() }) }
    $$("[data-wadm]").forEach(function(b){ b.onclick=async function(){ var q=this.dataset.wadm.split(":"); if(q[1]==="rejected" && !(await admAsk(GX("confirmReject")))) return; try{ await rpc("bk_admin_wanted_set",{p_token:ADM.token,p_id:+q[0],p_status:q[1]}); ADM._wLoaded=false; WANTED=null; syncAdminTodo(); render() }catch(e){ admAlert(e.message||"error") } } });
    $$("[data-wfeat]").forEach(function(b){ b.onclick=async function(){ var q=this.dataset.wfeat.split(":"); try{ await rpc("bk_admin_wanted_set",{p_token:ADM.token,p_id:+q[0],p_featured:q[1]==="1"}); ADM._wLoaded=false; WANTED=null; render() }catch(e){ admAlert(e.message||"error") } } });
    // send by hand: the matches to the requester, or the request to the owners of the matching listings — a count first, then a confirm
    $$("[data-wasend]").forEach(function(b){ b.onclick=async function(){ var q=this.dataset.wasend.split(":"), id=+q[0], who=q[1], btn=this;
      btn.disabled=true;
      try{ var p=await rpc("bk_admin_wanted_send",{p_token:ADM.token,p_id:id,p_who:"preview"});
        if(!p||!p.matches){ admToast(GX("wSendNone"),"bad"); btn.disabled=false; return }
        var q2 = who==="seeker" ? (p.seeker_reachable ? GX("wSendSeekerQ").replace("{n}",p.matches) : GX("wSendNoContact"))
                                : GX("wSendOwnersQ").replace("{n}",p.matches).replace("{o}",p.owners).replace("{r}",p.owners_reachable);
        if((who==="seeker"&&!p.seeker_reachable) || !(await admAsk(q2))){ if(who==="seeker"&&!p.seeker_reachable) admAlert(q2); btn.disabled=false; return }
        var r=await rpc("bk_admin_wanted_send",{p_token:ADM.token,p_id:id,p_who:who});
        admToast(GX("wSendDone").replace("{n}",(r&&r.sent)||0)); btn.disabled=false }
      catch(e){ btn.disabled=false; admToast(e.message||"error","bad") } } });
    $$("[data-wadedit]").forEach(function(b){ b.onclick=function(){ var w=(ADM_W||[]).filter(function(x){ return String(x.id)===b.dataset.wadedit })[0]; if(w) admWantedEdit(w) } });
    $$("[data-wadel]").forEach(function(b){ b.onclick=async function(){ if(!(await admAsk(GX("wDelConfirm")))) return; try{ await rpc("bk_admin_wanted_delete",{p_token:ADM.token,p_id:+this.dataset.wadel}); ADM._wLoaded=false; WANTED=null; render() }catch(e){ admAlert(e.message||"error") } } });
  }
  if(ADM.tab!=="projects_adm"){ ADM._pjLoaded=false }
  if(ADM.tab==="projects_adm"){
    if(!ADM._pjLoaded){ ADM._pjLoaded=true; rpcScoped("bk_admin_projects",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM_PJ=r||[]; render() }).catch(function(){ ADM_PJ=[]; render() }); rpcScoped("bk_admin_project_leads",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM_PJL=r||[]; render() }).catch(function(){ ADM_PJL=[] }); if(!ADM_AG) rpcScoped("bk_admin_agencies",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM_AG=r||[] }).catch(function(){}) }
    if($("#pjNewBtn")) $("#pjNewBtn").onclick=function(){ ADM.pjEdit={status:"soon",photos:[],units:[],plans:[],published:false,country_code:COUNTRY}; render(); var ed=$("#pjEditor"); if(ed) ed.scrollIntoView({behavior:"smooth"}) };
    $$("[data-pjedit]").forEach(function(b){ b.onclick=function(){ var p=(ADM_PJ||[]).filter(function(x){ return String(x.id)===this.dataset.pjedit }.bind(this))[0]; if(p){ ADM.pjEdit=JSON.parse(JSON.stringify(p)); render(); var ed=$("#pjEditor"); if(ed) ed.scrollIntoView({behavior:"smooth"}) } } });
    $$("[data-pjdel]").forEach(function(b){ b.onclick=async function(){ if(!(await admAsk(GX("pjDelConfirm")))) return; try{ await rpc("bk_admin_project_delete",{p_token:ADM.token,p_id:+this.dataset.pjdel}); ADM._pjLoaded=false; PROJECTS=null; render() }catch(e){ admAlert(e.message||"error") } } });
    $$("[data-pjlead]").forEach(function(b){ b.onclick=async function(){ var q=this.dataset.pjlead.split(":"); try{ await rpc("bk_admin_project_lead_set",{p_token:ADM.token,p_id:+q[0],p_handled:q[1]==="1"}); ADM._pjLoaded=false; render() }catch(e){ admAlert(e.message||"error") } } });
    var ed=$("#pjEditor"); if(ed && ADM.pjEdit){ var P=ADM.pjEdit;
      ed.oninput=function(e){ var el=e.target; if(el.dataset.pj){ P[el.dataset.pj]=el.dataset.pjbool?el.checked:el.value } var u=el.dataset.pju, q=el.dataset.pjp; if(u){ var a=u.split(":"); P.units[+a[0]][a[1]]=el.type==="number"?(el.value===""?"":+el.value):el.value } if(q){ var c=q.split(":"); P.plans[+c[0]][c[1]]=el.type==="number"?(el.value===""?"":+el.value):el.value } };
      ed.onchange=function(e){ var el=e.target; if(el.dataset.pj){ P[el.dataset.pj]=el.dataset.pjbool?el.checked:el.value; if(el.dataset.pj==="gov_name"){ P.area_name=""; render() } }
        if(el.id==="pjPhotoUp" && el.files && el.files.length){ var files=Array.prototype.slice.call(el.files), msg=$("#pjUpMsg"); el.disabled=true;
          (async function(){ try{ for(var i=0;i<files.length;i++){ if(msg) msg.textContent=hsT("uploading")+" "+(i+1)+"/"+files.length; var url=await hsUpload(files[i],"projects"); P.photos=(P.photos||[]).concat([url]) } render() }catch(err){ if(msg) msg.textContent=err.message||"error"; el.disabled=false } })() } };
      ed.onclick=async function(e){ var rm=e.target.closest("[data-pjrm]"); if(rm){ P.photos.splice(+rm.dataset.pjrm,1); render(); return }
        var urm=e.target.closest("[data-pjurm]"); if(urm){ P.units.splice(+urm.dataset.pjurm,1); render(); return }
        var prm=e.target.closest("[data-pjprm]"); if(prm){ P.plans.splice(+prm.dataset.pjprm,1); render(); return }
        if(e.target.closest("#pjAddUnit")){ P.units.push({type:"",area_m2:"",rooms:"",price_usd:"",count:""}); render(); return }
        if(e.target.closest("#pjAddPlan")){ P.plans.push({name:"",down_pct:P.down_pct||"",months:P.months||"",handover_pct:P.handover_pct||""}); render(); return }
        if(e.target.closest("#pjCancel")){ ADM.pjEdit=null; render(); return }
        if(e.target.closest("#pjSave")){ var m=$("#pjMsg"); if(!P.name||!String(P.name).trim()){ if(m){ m.style.color="var(--danger)"; m.textContent=GX("pjName") } return }
          var data=Object.assign({},P); delete data.leads; delete data.new_leads; delete data.created_at; delete data.updated_at; delete data.id;
          var N=function(v){ return v===""||v==null?null:(isNaN(+v)?null:+v) }; ["price_from","down_pct","months","handover_pct","lat","lng"].forEach(function(k){ data[k]=N(data[k]) }); if(!data.developer_user_id) data.developer_user_id=null;
          data.units=(P.units||[]).filter(function(u){ return u.type||u.price_usd }).map(function(u){ return {type:u.type||"",area_m2:N(u.area_m2),rooms:N(u.rooms),price_usd:N(u.price_usd),count:N(u.count)} }); data.plans=(P.plans||[]).filter(function(x){ return x.name||x.months }).map(function(x){ return {name:x.name||"",down_pct:N(x.down_pct),months:N(x.months),handover_pct:N(x.handover_pct)} });
          try{ await rpc("bk_admin_project_save",{p_token:ADM.token,p_id:P.id||null,p_data:data}); ADM.pjEdit=null; ADM._pjLoaded=false; PROJECTS=null; render() }catch(err){ if(m){ m.style.color="var(--danger)"; m.textContent=err.message||"error" } } } } }
  }
  if(ADM.tab!=="intake"&&ADM.tab!=="intake_cfg"){ ADM._ikLoaded=false }
  if(ADM.tab==="intake"||ADM.tab==="intake_cfg"||ADM.tab==="bot_chats"){ wireAdminIntake() }
  if(ADM.tab!=="house"){ ADM._houseLoaded=false }
  if(ADM.tab==="house"){ wireAdminHouse() }
  if(ADM.tab!=="outreach"){ ADM._outLoaded=false }
  if(ADM.tab==="outreach"){ wireAdminOutreach() }
  if(ADM.tab==="agencies_adm"){
    if(!ADM._agLoaded){ ADM._agLoaded=true; ADM.agErr=null; rpcScoped("bk_admin_agencies",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM_AG=r||[]; render() }).catch(function(e){ ADM_AG=[]; ADM.agErr=e.message||"error"; render() }) }
    $$("[data-agset]").forEach(function(b){ b.onclick=async function(){ var p=this.dataset.agset.split(":"); if(p[1]==="rejected" && !(await admAsk(GX("confirmReject")))) return; try{ await rpc("bk_admin_agency_set",{p_token:ADM.token,p_id:+p[0],p_status:p[1]}); ADM._agLoaded=false; render() }catch(e){ admAlert(e.message||"error") } } });
    $$("[data-agver]").forEach(function(b){ b.onclick=async function(){ var p=this.dataset.agver.split(":"); try{ await rpc("bk_admin_agency_set",{p_token:ADM.token,p_id:+p[0],p_verified:p[1]==="1"}); ADM._agLoaded=false; render() }catch(e){ admAlert(e.message||"error") } } });
    $$("[data-agintake]").forEach(function(b){ b.onclick=async function(){ var p=this.dataset.agintake.split(":"); try{ await rpc("bk_admin_agency_set",{p_token:ADM.token,p_id:+p[0],p_intake:p[1]==="1"}); ADM._agLoaded=false; admToast(t("savedOk")); render() }catch(e){ admToast(e.message||"error","bad") } } });
    $$("[data-agcode]").forEach(function(b){ b.onclick=async function(){ if(!(await admAsk(GX("agNewCodeConfirm")))) return; try{ await rpc("bk_admin_agency_set",{p_token:ADM.token,p_id:+this.dataset.agcode,p_newcode:true}); ADM._agLoaded=false; admToast(t("savedOk")); render() }catch(e){ admToast(e.message||"error","bad") } } });
    $$("[data-agtrust]").forEach(function(b){ b.onclick=async function(){ var p=this.dataset.agtrust.split(":"); try{ await rpc("bk_admin_agency_set",{p_token:ADM.token,p_id:+p[0],p_trusted:p[1]==="1"}); ADM._agLoaded=false; admToast(t("savedOk")); render() }catch(e){ admToast(e.message||"error","bad") } } });
  }
  if(ADM.tab==="placements") wirePlacements();
  bkhWire();
  supWire();
  if(ADM.tab==="promopage") wirePromoPage();
  if(ADM.tab==="services_adm") wireServicesAdm();
  if(ADM.tab==="engage"){
    var edays=ADM.erange==null?30:ADM.erange;
    if(ADM._engDays!==edays){ ADM._engDays=edays; ADM.eng=null; rpcScoped("bk_admin_engagements",{p_token:ADM.token,p_days:edays===0?null:edays,p_country:admScope()}).then(function(r){ ADM.eng=r||[]; render() }).catch(function(e){ ADM.eng=[]; ADM.engErr=e.message; render() }) }
    $$("[data-erange]").forEach(function(b){ b.onclick=function(){ ADM.erange=+this.dataset.erange; render() } });
    var eq=$("#engQ"); if(eq){ eq.oninput=function(){ ADM.eq=this.value; clearTimeout(window._eqT); window._eqT=setTimeout(function(){ var pos=eq.selectionStart; render(); var n=$("#engQ"); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos) }catch(e){} } },260) } }
    $$("[data-eedit]").forEach(function(b){ b.onclick=function(){ ADM.eopen = String(ADM.eopen)===this.dataset.eedit ? null : this.dataset.eedit; render() } });
    $$("[data-eend]").forEach(function(b){ b.onclick=async function(){ if(!(await admAsk(GX("engEndConfirm")))) return; try{ await rpc("bk_admin_engagement_update",{p_token:ADM.token,p_id:+this.dataset.eend,p_status:"ended"}); ADM._engDays=null; render() }catch(e){ admAlert(e.message||"error") } } });
    $$("[data-esave]").forEach(function(b){ b.onclick=async function(){ var m=$("#eeMsg"); try{ var ends=($("#eeEnds")||{}).value;
        await rpc("bk_admin_engagement_update",{p_token:ADM.token,p_id:+this.dataset.esave,p_client:($("#eeClient")||{}).value||null,p_phone:($("#eePhone")||{}).value||null,p_notes:($("#eeNotes")||{}).value||null,p_ends:ends?new Date(ends+"T23:59:59").toISOString():null});
        ADM.eopen=null; ADM._engDays=null; render() }catch(e){ if(m) m.textContent=e.message||"error" } } });
    if($("#engAddBtn")) $("#engAddBtn").onclick=function(){ ADM.engAdd=!ADM.engAdd; render() };
    if($("#engAddCancel")) $("#engAddCancel").onclick=function(){ ADM.engAdd=false; render() };
    if($("#engAddSave")) $("#engAddSave").onclick=async function(){ var m=$("#eaMsg"), kind=$("#eaKind").value, ref=($("#eaRef").value||"").trim(), refId=null;
      if(/^\d+$/.test(ref)) refId=+ref; else if(ref){ try{ var lr=await admLq({ref:ref},1); if(lr.rows[0]) refId=+lr.rows[0].id }catch(e0){} }   // any listing, not only the newest 500
      var from=$("#eaFrom").value, to=$("#eaTo").value;
      try{ var r=await rpc("bk_admin_engage",{p_token:ADM.token,p_kind:kind,p_ref_id:refId,p_ref_text:ref||null,p_title:($("#eaTitle").value||ref||null),p_client:$("#eaClient").value||null,p_phone:$("#eaPhone").value||null,
          p_starts:from?new Date(from+"T00:00:00").toISOString():null,p_ends:to?new Date(to+"T23:59:59").toISOString():null,p_notes:$("#eaNotes").value||null,p_country:COUNTRY});
        ADM.engAdd=false; ADM._engDays=null; ADM._featCode=null; ADM.engLastCode=r&&r.code||null; render() }catch(e){ if(m) m.textContent=e.message||"error" } };
  }
  $$("[data-ecopy]").forEach(function(b){ b.onclick=async function(){ var c=this.dataset.ecopy, btn=this, old=btn.textContent; try{ navigator.clipboard.writeText(c).then(function(){ if(btn.tagName==="BUTTON"){ btn.textContent=GX("engCopied"); setTimeout(function(){ btn.textContent=old },1200) } }) }catch(e){ (await admPrompt(GX("engCode"),c,{readonly:true,ok:aaL({ar:"تم",en:"Done",de:"Fertig"})})) } } });
  if((ADM.tab==="dashboard"||ADM.tab==="social") && !ADM._promoDueLoaded && (can("social")||can("featured"))){
    ADM._promoDueLoaded=true;
    rpc("bk_admin_promo_due",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM._promoDue=r||[]; render() }).catch(function(){ ADM._promoDue=[] });
  }
  if(ADM.tab==="social" && !ADM._promoSettingsLoaded){
    ADM._promoSettingsLoaded=true;
    rpc("bk_admin_promo_settings_get",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM._promoSettings=r||{}; render() }).catch(function(){ ADM._promoSettings={} });
  }
  if(ADM.tab==="social") wireAdminSocial();
  if(ADM.tab==="maps" && !ADM._areasMapLoaded){
    ADM._areasMapLoaded=true;
    rpc("bk_admin_areas_map",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM._areasMap=r||[]; render() }).catch(function(){ ADM._areasMap=[] });
    rpc("bk_admin_map_fallback_get",{p_country:admScope()}).then(function(r){ ADM.mapsFallbackOn=(r!==false); render() }).catch(function(){});
  }
  if(ADM.tab==="maps") wireAdminMaps();
  $$("[data-socialduegoto]").forEach(function(e){ e.onclick=function(){ ADM.social={id:this.dataset.socialduegoto,src:"fb-damas",tab:"text",fmt:"45"}; admGo("social") } });
  if(ADM.tab==="featured" && !ADM._promosLoaded){
    ADM._promosLoaded=true;
    if(can("featured")||can("social")) admLoadPromos();
    if(can("rewards")) rpcScoped("bk_admin_rewards",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.rewards=r||{}; render() }).catch(function(e){ ADM.rewards={error:e.message||"error"}; render() });
  }
  wireRewardsCard(); wireAuditPage();
  if($("#pmMaxSave")) $("#pmMaxSave").onclick=async function(){ var n=parseInt(($("#pmMax")||{}).value,10); if(!(n>0)) return; this.disabled=true;
    try{ await saveGlobalExtras({ad_max_squares:n}); admToast(t("savedOk")); ADM._promosLoaded=false; render() }catch(e){ admToast(e.message||"error","bad"); this.disabled=false } };
  wireGeoAdmin(); wireTypesAdmin(); wireGuidesAdmin(); wireAdminCountries(); wireAdminCampaigns();
  if(ADM.tab==="settings" && !ADM._settingsLoaded){
    ADM._settingsLoaded=true;
    rpc("bk_admin_get_settings",{p_token:ADM.token}).then(function(r){
      ADM.settings=r||{require_approval:true}; render()
    }).catch(function(e){ ADM.settings={require_approval:true,_error:e.message||"error"}; render() });
  }
  if(ADM.tab==="admins" && !ADM._adminsLoaded){
    ADM._adminsLoaded=true;
    ADM._adminsErr=null;
    rpc("bk_admin_list_admins",{p_token:ADM.token}).then(function(r){
      ADM.admins=r||[]; ADM._adminsDone=true; render()
    }).catch(function(e){ ADM.admins=[]; ADM._adminsDone=true; ADM._adminsErr=e.message||"error"; render() });
  }

  if($("#aMyAccount")) $("#aMyAccount").onclick=function(){
    ADM.myAccountOpen=!ADM.myAccountOpen; ADM.myPwMsg=""; ADM.recCodes=null; render() };
  if(ADM.myAccountOpen && ADM.token && !ADM._meLoaded){ ADM._meLoaded=true; rpc("bk_admin_me",{p_token:ADM.token}).then(function(r){ ADM.me=r; render() }).catch(function(){ ADM._meLoaded=false }) }
  var meReload=async function(){ try{ ADM.me=await rpc("bk_admin_me",{p_token:ADM.token}); render() }catch(e){ admToast(e.message||"error","bad") } };
  if($("#meTgUnpair")) $("#meTgUnpair").onclick=async function(){ if(!(await admConfirm({title:GX("tmUnpairConfirm"),danger:true,ok:GX("tmUnpair")}))) return; try{ await rpc("bk_admin_tg_unpair",{p_token:ADM.token}); meReload() }catch(e){ admToast(e.message||"error","bad") } };
  if($("#meTgNew")) $("#meTgNew").onclick=async function(){ try{ ADM.me=await rpc("bk_admin_me_set",{p_token:ADM.token,p_new_code:true}); render() }catch(e){ admToast(e.message||"error","bad") } };
  if($("#meNotify")) $("#meNotify").onchange=async function(){ var box=this; try{ ADM.me=await rpc("bk_admin_me_set",{p_token:ADM.token,p_notify:box.checked}); box.defaultChecked=box.checked; admToast(t("savedOk")) }catch(e){ admToast(e.message||"error","bad") } };
  if($("#meRecGen")) $("#meRecGen").onclick=async function(){ if(ADM.me&&ADM.me.recovery_left&&!(await admConfirm({title:GX("admMeRecRegenConfirm"),danger:true,ok:GX("admMeRecRegen")}))) return; this.disabled=true; try{ var r=await rpc("bk_admin_recovery_new",{p_token:ADM.token}); ADM.recCodes=r.codes||[]; ADM._meLoaded=false; ADM.me=await rpc("bk_admin_me",{p_token:ADM.token}); render() }catch(e){ admToast(e.message||"error","bad"); this.disabled=false } };
  if($("#meRevoke")) $("#meRevoke").onclick=async function(){ var btn=this; if(btn.disabled) return;
    if(!(await admConfirm({title:aaL({ar:"الخروج من الأجهزة الأخرى؟",en:"Sign out your other devices?",de:"Andere Geräte abmelden?"}),html:esc(aaL({ar:"تنتهي جلساتك في اللوحة على كل جهاز آخر، ويبقى هذا الجهاز داخلاً.",en:"Your panel sessions on every other device end; this one stays signed in.",de:"Alle anderen Sitzungen enden."})),ok:aaL({ar:"خروج",en:"Sign out",de:"Abmelden"}),danger:true}))) return;
    btn.disabled=true; try{ var r=await rpc("bk_admin_revoke_sessions",{p_token:ADM.token,p_admin:null}); ADM.me=await rpc("bk_admin_me",{p_token:ADM.token}); render(); admToast(aaL({ar:"تم. خرجت من {n}.",en:"Done. Signed out of {n}.",de:"Fertig: {n} abgemeldet."}).replace("{n}",aaDevices(+(r&&r.signed_out)||0))) }catch(e){ btn.disabled=false; admToast(e,"bad") } };
  if($("#meRecHide")) $("#meRecHide").onclick=function(){ ADM.recCodes=null; render() };
  if($("#myPwCancel")) $("#myPwCancel").onclick=function(){ ADM.myAccountOpen=false; ADM.recCodes=null; render() };
  if($("#meOv")) $("#meOv").onclick=function(e){ if(e.target.id==="meOv"){ ADM.myAccountOpen=false; ADM.recCodes=null; render() } };
  if($("#myPwSave")) $("#myPwSave").onclick=async function(){ var btn=this; if(btn.disabled) return;
    var msg=function(m){ var x=$("#myPwMsg"); if(x) x.textContent=m||"" };
    var old=$("#myOldPass"), oldP=(old&&old.value)||""; msg("");
    if(!oldP){ if(old){ old.classList.add("bad"); old.focus() } return msg(aaL({ar:"اكتب كلمة المرور الحالية.",en:"Enter your current password.",de:"Aktuelles Passwort eingeben."})) }
    var np=pwPairRead("myNew"); if(np.err) return msg(np.err);
    if(np.pw===oldP) return msg(admErrMsg("same"));
    btn.disabled=true; var txt=btn.textContent; btn.textContent=t("saving");
    try{
      await rpc("bk_admin_change_own_password",{p_token:ADM.token,p_old:oldP,p_new:np.pw});
      ADM.myPwMsg=""; ADM.myAccountOpen=false; render(); admToast(aaL({ar:"تم تغيير كلمة المرور. استعملها في الدخول القادم.",en:"Password changed. Use it next time you sign in.",de:"Passwort geändert."}));
    }catch(e){ btn.disabled=false; btn.textContent=txt; if(e.message==="badpass"&&old){ old.classList.add("bad"); old.select() } msg(admErrMsg(e)) }
  };

  $$(".skipRev").forEach(function(cb){ cb.onchange=function(){ var id=this.dataset.uid, on=this.checked, box=this;
    ((ADM.data&&ADM.data.users)||[]).forEach(function(u){ if(u.id===id) u.skip_review=on }); $$('.skipRev[data-uid="'+id+'"]').forEach(function(x){ x.checked=on });
    rpc("bk_admin_set_skip_review",{p_token:ADM.token,p_user:id,p_skip:on}).then(function(){ box.defaultChecked=on; admToast(t("savedOk")) }).catch(function(e){ box.checked=!on; ((ADM.data&&ADM.data.users)||[]).forEach(function(u){ if(u.id===id) u.skip_review=!on }); admToast(e,"bad") }) }});
  $$(".botOff").forEach(function(cb){ cb.onchange=function(){ var id=this.dataset.uid, on=this.checked, box=this;
    ((ADM.data&&ADM.data.users)||[]).forEach(function(u){ if(u.id===id) u.bot_off=on }); $$('.botOff[data-uid="'+id+'"]').forEach(function(x){ x.checked=on });
    rpc("bk_admin_set_bot_off",{p_token:ADM.token,p_user:id,p_off:on}).then(function(){ admToast(on?GX("botOffOn"):GX("botOffOff")) }).catch(function(){ box.checked=!on }) }});
  $$(".cardLogo").forEach(function(cb){ cb.onchange=function(){
    var id=this.dataset.uid, on=this.checked, box=this;
    ADM.cardLogos=(ADM.cardLogos||[]).filter(function(x){return x!==id}); if(on) ADM.cardLogos.push(id);
    rpc("bk_admin_set_card_logo",{p_token:ADM.token,p_user:id,p_on:on}).catch(function(){ box.checked=!on }) }});
  if(ADM.tab==="users" && !ADM._vfLoaded && can("verify")){ ADM._vfLoaded=true;
    rpcScoped("bk_admin_verify_list",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.vf=Array.isArray(r)?r:[]; render() }).catch(function(){ ADM.vf=[]; render() }) }
  if($("#vfSetSave")) $("#vfSetSave").onclick=async function(){ var m=$("#vfSetMsg"), patch={}; this.disabled=true;
    $$("#vfSet [data-gk]").forEach(function(i){ var k=i.dataset.gk, ty=i.dataset.gt; patch[k] = ty==="bool" ? !!i.checked : ty==="num" ? (i.value===""?null:+i.value) : (String(i.value).trim()===""?null:String(i.value).trim()) });
    try{ await saveGlobalExtras(patch); admToast(t("savedOk")); if(m) m.textContent="" }catch(e){ if(m){ m.style.color="var(--danger)"; m.textContent=e.message||"error" } } this.disabled=false };
  $$("[data-vfok],[data-vfno]").forEach(function(b){ b.onclick=async function(){ var ok=!!this.dataset.vfok, id=this.dataset.vfok||this.dataset.vfno; if(!ok && !(await admAsk(GX("confirmReject")))) return; this.disabled=true;
    try{ await rpc("bk_admin_verify_set",{p_token:ADM.token,p_ticket:id,p_ok:ok}); admToast(t("savedOk")); ADM._vfLoaded=false; syncAdminTodo(); render() }catch(e){ admToast(e.message||"error","bad"); this.disabled=false } } });
  if(ADM.tab==="users" && !ADM._cardLogosLoaded){
    ADM._cardLogosLoaded=true;
    rpc("bk_admin_card_logos",{p_token:ADM.token}).then(function(r){ ADM.cardLogos=Array.isArray(r)?r:[]; render() }).catch(function(){});
  }

  if($("#aAgencyAuto")) $("#aAgencyAuto").onchange=async function(){
    var box=this;
    try{ await rpc("bk_admin_set_agency_auto",{p_token:ADM.token,p_on:box.checked}); var m=$("#aSettingsMsg"); if(m) m.textContent=t("savedOk"); if(ADM.settings) ADM.settings.agency_auto_approve=box.checked }
    catch(e){ box.checked=!box.checked; admToast(e.message||"error","bad") } };
  if($("#maintSave")) $("#maintSave").onclick=async function(){ var m=$("#maintMsg"), on=!!$("#maintOn").checked; this.disabled=true;
    if(on && !(await admAsk(GX("maintOn")+"؟"))) { this.disabled=false; return }
    try{ await saveGlobalExtras({maintenance_on:on, maintenance_msg_ar:String($("#maintMsgAr").value||"").trim()||null, maintenance_msg_en:String($("#maintMsgEn").value||"").trim()||null}); admToast(GX("saved")); render() }
    catch(e){ if(m){ m.style.color="var(--danger)"; m.textContent=e.message||"error" } this.disabled=false } };
  if($("#aPostAll")) $("#aPostAll").onchange=async function(){
    var box=this;
    try{ await saveGlobalExtras({verify_required_post:!box.checked}); var m=$("#aSettingsMsg"); if(m) m.textContent=t("savedOk") }
    catch(e){ box.checked=!box.checked; admToast(e.message||"error","bad") } };
  if($("#expSave")) $("#expSave").onclick=async function(){
    var btn=this, msg=$("#expMsg"), m=parseInt(($("#expMonths")||{}).value,10), scope=(($('input[name=expScope]:checked')||{}).value)||"new", lbl=expMonthsLabel(m);
    if(!(m>=1&&m<=12)) return;
    btn.disabled=true; if(msg){ msg.style.color=""; msg.textContent=t("saving") }
    try{
      var q;
      if(scope==="all"){ var d=await rpc("bk_admin_set_listing_expiry",{p_token:ADM.token,p_months:m,p_scope:"all",p_dry:true}); if(d&&d.error) throw new Error(d.error);
        q=GX("expConfirmAll").replace("{n}",d.affected).replace("{m}",lbl)+(d.past>0?"\n\n"+GX("expConfirmPast").replace("{p}",d.past):"")+"\n\n"+GX("expConfirmGo") }
      else q=GX("expConfirmNew").replace("{m}",lbl);
      if(!(await admAsk(q))){ btn.disabled=false; if(msg) msg.textContent=""; return }
      var r=await rpc("bk_admin_set_listing_expiry",{p_token:ADM.token,p_months:m,p_scope:scope,p_dry:false}); if(r&&r.error) throw new Error(r.error);
      if(ADM.settings) ADM.settings.listing_expiry_months=m; var nw=$("#expNowTxt"); if(nw) nw.textContent=GX("expNow").replace("{m}",lbl);
      if(msg){ msg.style.color="var(--ok)"; msg.textContent=scope==="all"?GX("expDoneAll").replace("{m}",lbl).replace("{n}",r.affected):GX("expDone").replace("{m}",lbl) }
      if(scope==="all"&&typeof admToast==="function") admToast(GX("expDoneAll").replace("{m}",lbl).replace("{n}",r.affected),"ok");
    }catch(e){ if(msg){ msg.style.color="var(--danger)"; msg.textContent=e.message||"error" } }
    btn.disabled=false };

  if($("#aReqApproval")) $("#aReqApproval").onchange=async function(){
    var box=this;
    try{
      await rpc("bk_admin_set_approval_mode",{p_token:ADM.token,p_require:box.checked});
      var m=$("#aSettingsMsg"); if(m) m.textContent=t("savedOk");
    }catch(e){ box.checked=!box.checked }
  };

  var saveSiteContent=async function(patch, msgId, btn){
    var msgEl=$("#"+msgId);
    if(btn){ btn.disabled=true; btn.textContent=t("saving") }
    try{
      await rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:patch,p_country:COUNTRY});
      Object.keys(patch).forEach(function(k){
        if(k==="extras"){ var ex=SITE.extras; if(typeof ex==="string"){ try{ ex=JSON.parse(ex) }catch(e){ ex={} } } ex=Object.assign({},ex||{},patch.extras); Object.keys(ex).forEach(function(kk){ if(ex[kk]===null) delete ex[kk] }); SITE.extras=ex; applySiteExtras() }
        else SITE[k]=patch[k] });
      try{ localStorage.setItem(siteCacheKey(), JSON.stringify(SITE)) }catch(e){}
      if(msgEl) msgEl.textContent=t("savedOk");
    }catch(e){ if(msgEl) msgEl.textContent=e.message||"error" }
    if(btn){ btn.disabled=false; btn.textContent=t("save") }
  };
  $$("[data-xsave]").forEach(function(b){ b.onclick=async function(){
    var f=this.closest("[data-xform]"); if(!f) return; var patch={};
    f.querySelectorAll("[data-xkey]").forEach(function(i){ var k=i.dataset.xkey, ty=i.dataset.xtype;
      patch[k] = ty==="bool" ? !!i.checked : ty==="num" ? (i.value===""?null:+i.value) : (String(i.value).trim()===""?null:String(i.value).trim()) });
    await saveSiteContent({extras:patch}, f.dataset.xform+"Msg", this);
  } });
                // ad squares page: one save per card; the preview follows every edit
        hsWire();
              var reloadAdSlots=async function(){
    try{ var r=await rpc("bk_admin_list_ads",{p_token:ADM.token,p_country:COUNTRY}); ADM.adSlots=r||[] }catch(e){}
    loadAdSlots(); // also refresh the public list, so the home page reflects the change immediately
  };
    if($("#dzBackupBtn")) $("#dzBackupBtn").onclick=async function(){
    var msgEl=$("#dzBackupMsg"); var btn=this;
    btn.disabled=true; btn.textContent=t("backingUp");
    try{
      var data = await rpc("bk_admin_backup",{p_token:ADM.token});
      var blob = new Blob([JSON.stringify(data,null,2)], {type:"application/json"});
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url; a.download = "balkoun-backup-"+new Date().toISOString().slice(0,10)+".json";
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      if(msgEl) msgEl.textContent=t("backupDone");
    }catch(e){ if(msgEl) msgEl.textContent=e.message||"error" }
    btn.disabled=false; btn.textContent=t("backupBtn");
  };
  if($("#dzRestoreUnlockBtn")) $("#dzRestoreUnlockBtn").onclick=async function(){
    if(!(await admAsk(t("restoreConfirm1")))) return;
    ADM.restoreUnlocked=true; render();
  };
  if($("#dzRestoreCancelBtn")) $("#dzRestoreCancelBtn").onclick=function(){
    ADM.restoreUnlocked=false; ADM.restoreFileInfo=""; ADM.restoreData=null; render();
  };
  if($("#dzRestoreFile")) $("#dzRestoreFile").onchange=function(){
    var file=this.files && this.files[0];
    var msgEl=$("#dzRestoreMsg");
    var previewEl=$("#dzRestorePreview");
    var confirmInput=$("#dzRestoreConfirmText");
    var restoreBtn=$("#dzRestoreBtn");
    // deliberately update these elements directly rather than calling
    // render() — a full re-render replaces the <input type="file">
    // itself via innerHTML, which resets its displayed filename back
    // to "no file chosen" even though the file was read successfully
    var refreshBtn=function(){
      if(restoreBtn) restoreBtn.disabled = !ADM.restoreData || (confirmInput||{}).value!=="RESTORE FROM BACKUP";
    };
    ADM.restoreData=null; ADM.restoreFileInfo="";
    if(previewEl) previewEl.textContent="";
    refreshBtn();
    if(!file) return;
    var reader=new FileReader();
    reader.onload=function(){
      try{
        var parsed=JSON.parse(reader.result);
        if(!parsed || !Array.isArray(parsed.listings)){
          if(msgEl) msgEl.textContent=t("restoreInvalidFile");
          refreshBtn(); return;
        }
        ADM.restoreData=parsed;
        ADM.restoreFileInfo=t("restorePreview")
          .replace("{n}", parsed.listings.length)
          .replace("{d}", parsed.exported_at ? new Date(parsed.exported_at).toLocaleDateString() : "—");
        if(previewEl) previewEl.textContent=ADM.restoreFileInfo;
        if(msgEl) msgEl.textContent="";
        refreshBtn();
      }catch(e){
        if(msgEl) msgEl.textContent=t("restoreInvalidFile");
        refreshBtn();
      }
    };
    reader.readAsText(file);
  };
  if($("#dzRestoreConfirmText")) $("#dzRestoreConfirmText").addEventListener("input",function(){
    var btn=$("#dzRestoreBtn"); if(btn) btn.disabled = this.value!=="RESTORE FROM BACKUP" || !ADM.restoreData;
  });
  if($("#dzRestoreBtn")) $("#dzRestoreBtn").onclick=async function(){
    if(($("#dzRestoreConfirmText")||{}).value!=="RESTORE FROM BACKUP" || !ADM.restoreData) return;
    if(!(await admAsk(t("restoreConfirm2")))) return;
    var msgEl=$("#dzRestoreMsg"); var btn=this;
    btn.disabled=true; btn.textContent=t("saving");
    try{
      var r = await rpc("bk_admin_restore_backup",{p_token:ADM.token, p_data:ADM.restoreData, p_confirm:"RESTORE FROM BACKUP"});
      ADM.restoreUnlocked=false; ADM.restoreFileInfo=""; ADM.restoreData=null;
      D.LIST=[]; // clear stale public-facing data the admin's own session already loaded
      await adminLoad(); render();
      admToast(t("restoreDone")+" ("+(r&&r.restored_listings!=null?r.restored_listings:"?")+")");
    }catch(e){ if(msgEl) msgEl.textContent=e.message||"error"; btn.disabled=false; btn.textContent=t("restoreBtn") }
  };
  if($("#dzUnlockBtn")) $("#dzUnlockBtn").onclick=async function(){
    if(!(await admAsk(t("dangerConfirm1")))) return;
    ADM.dangerUnlocked=true; render();
  };
  if($("#dzCancelBtn")) $("#dzCancelBtn").onclick=function(){
    ADM.dangerUnlocked=false; render();
  };
  if($("#dzConfirmText")) $("#dzConfirmText").addEventListener("input",function(){
    var btn=$("#dzResetBtn"); if(btn) btn.disabled = this.value!=="DELETE ALL LISTINGS";
  });
  if($("#dzResetBtn")) $("#dzResetBtn").onclick=async function(){
    if(($("#dzConfirmText")||{}).value!=="DELETE ALL LISTINGS") return;
    if(!(await admAsk(t("dangerConfirm2Listings")))) return;
    var msgEl=$("#dzResetMsg"); var btn=this;
    btn.disabled=true; btn.textContent=t("saving");
    try{
      // clean up every listing's photo folder in storage BEFORE the
      // database rows disappear — same gap as the single-listing
      // delete had, fixed here too
      var idsToClean=[]; for(var off=0;;off+=500){ var pg=await admLq({},500,off); pg.rows.forEach(function(l){ idsToClean.push(String(l.id)) }); if(pg.rows.length<500) break }   // every listing's files, not only the newest 500 (a failed read stops here, before anything is deleted)
      for(var i=0;i<idsToClean.length;i++){ await trashListingFiles(idsToClean[i]); }
      var r = await rpc("bk_admin_reset_listings",{p_token:ADM.token, p_confirm:"DELETE ALL LISTINGS", p_country:admScope()});
      ADM.dangerUnlocked=false;
      D.LIST=[]; // clear the public-facing listings the admin's own session already loaded
      await adminLoad(); render();
      admToast(t("dangerDone")+" ("+(r&&r.deleted!=null?r.deleted:"?")+")");
    }catch(e){ if(msgEl) msgEl.textContent=e.message||"error"; btn.disabled=false; btn.textContent=t("dangerResetBtn") }
  };
  if($("#dzAdsConfirmText")) $("#dzAdsConfirmText").addEventListener("input",function(){
    var btn=$("#dzAdsBtn"); if(btn) btn.disabled = this.value!=="DELETE ALL AD SQUARES";
  });
  if($("#dzAdsBtn")) $("#dzAdsBtn").onclick=async function(){
    if(($("#dzAdsConfirmText")||{}).value!=="DELETE ALL AD SQUARES") return;
    if(!(await admAsk(t("dangerConfirm2Ads")))) return;
    var msgEl=$("#dzAdsMsg"); var btn=this;
    btn.disabled=true; btn.textContent=t("saving");
    try{
      if(ADM.scope==="ALL"){ await clearStorageFolder("photos/ads"); await clearStorageFolder("videos/ads"); }   // the folders are shared by every country: only an all-countries reset may empty them
      var r = await rpc("bk_admin_reset_ads",{p_token:ADM.token, p_confirm:"DELETE ALL AD SQUARES", p_country:admScope()});
      ADM.dangerUnlocked=false; ADM.adSlots=[]; AD_SLOTS=[];
      await adminLoad(); render();
      admToast(t("dangerDone")+" ("+(r&&r.deleted!=null?r.deleted:"?")+")");
    }catch(e){ if(msgEl) msgEl.textContent=e.message||"error"; btn.disabled=false; btn.textContent=t("dangerAdsBtn") }
  };
  if($("#dzUsersConfirmText")) $("#dzUsersConfirmText").addEventListener("input",function(){
    var btn=$("#dzUsersBtn"); if(btn) btn.disabled = this.value!=="DELETE ALL USERS";
  });
  if($("#dzUsersBtn")) $("#dzUsersBtn").onclick=async function(){
    if(($("#dzUsersConfirmText")||{}).value!=="DELETE ALL USERS") return;
    if(!(await admAsk(t("dangerConfirm2Users")))) return;
    var msgEl=$("#dzUsersMsg"); var btn=this;
    btn.disabled=true; btn.textContent=t("saving");
    try{
      var r = await rpc("bk_admin_reset_users",{p_token:ADM.token, p_confirm:"DELETE ALL USERS", p_country:admScope()});
      ADM.dangerUnlocked=false;
      await adminLoad(); render();
      admToast(t("dangerDone")+" ("+(r&&r.deleted!=null?r.deleted:"?")+")");
    }catch(e){ if(msgEl) msgEl.textContent=e.message||"error"; btn.disabled=false; btn.textContent=t("dangerUsersBtn") }
  };

  // mode toggle (upload vs. link-to-a-listing) for every ad editor form
  // currently on screen, existing or new
  $$('input[name$="Mode"]').forEach(function(r){ r.onchange=function(){
    var pfx=this.name.replace(/Mode$/,"");
    var up=$("#"+pfx+"UploadWrap"), lk=$("#"+pfx+"LinkedWrap"), ve=$("#"+pfx+"VideoEmbedWrap");
    if(up) up.style.display = this.value==="upload" ? "" : "none";
    if(lk) lk.style.display = this.value==="linked" ? "" : "none";
    if(ve) ve.style.display = this.value==="video_embed" ? "" : "none";
  }});

  // file upload: read the file, shrink images (reusing the same helper
  // listing photos use), upload to Supabase Storage, and populate the
  // hidden fields the save handler reads from
                          (function wireFeaturedListingSearch(){
    var input=$("#ftListingSearch"), drop=$("#ftListingDrop"), hidden=$("#ftListing");
    if(!input||!drop||!hidden) return;
    // only listings that can appear on the site: live first, then pending (marked — a featured pending listing stays
    // invisible until it is approved); searchable by number, poster, area, governorate or type
    // the database answers (live first, then pending), so every listing can be found, not only the newest 500
    var typeOf=function(l){ return (D.TYPES[l.property_type]||[])[li()]||l.property_type||"" }, ftSeq=0, ftT=null;
    var renderMatches=function(q){ var my=++ftSeq; clearTimeout(ftT);
      ftT=setTimeout(function(){ admLq({statuses:["live","pending"],q:(q||"").trim(),sort:"livefirst"},30).then(function(r){ if(my===ftSeq) drawMatches(r.rows) }).catch(function(){ if(my===ftSeq) drawMatches([]) }) }, q?200:0) };
    var drawMatches=function(matches){
      drop.innerHTML = matches.length ? matches.map(function(l){
        return '<div class="chipsel-opt" data-ftpicklisting="1" data-lid="'+l.id+'" data-lref="'+((l.ref||l.id)+"").replace(/"/g,"&quot;")+'" data-lname="'+((l.poster_name||"").replace(/"/g,"&quot;"))+'">'+
          (l.ref||l.id)+' — '+esc(l.agency_name||l.poster_name||"")+' · '+esc(typeOf(l))+(l.area?' · '+esc(l.area):'')+' ('+admPrice(l.price_usd)+')'+
          (l.status!=="live"?' <span class="chip" style="color:var(--warn)">'+GX("featPendingTag")+'</span>':'')+'</div>'}).join("")
        : '<div class="chipsel-empty">'+t("noResultsFor")+'</div>';
      $$(".chipsel-drop.on").forEach(function(d){ if(d!==drop) d.classList.remove("on") });
      drop.classList.add("on");
      $$('[data-ftpicklisting="1"]').forEach(function(opt){ opt.onclick=function(){
        hidden.value=this.dataset.lid;
        input.value=this.dataset.lref+(this.dataset.lname?" — "+this.dataset.lname:"");
        drop.classList.remove("on");
        admPmOpen(this.dataset.lid);   // the promote tab: picking a listing opens its promote dialog at once
      }});
    };
    input.addEventListener("focus",function(){ renderMatches(this.value.indexOf("BK-")===0?"":this.value) });
    input.addEventListener("input",function(){ hidden.value=""; renderMatches(this.value); });
    input.addEventListener("click",function(e){ e.stopPropagation() });

  })();
  if(!window._adListingDropCloserAdded){
    window._adListingDropCloserAdded=true;
    document.addEventListener("click",function(){
      $$(".chipsel-drop.on").forEach(function(d){ d.classList.remove("on") });
    });
  }

      $$("[data-canceladedit]").forEach(function(e){ e.onclick=function(){
    if(this.dataset.canceladedit==="New") ADM.newAdOpen=false; else ADM.editAdId=null;
    render() }});
        if($("#scHeroGap")) $("#scHeroGap").oninput=function(){
    var lbl=$("#scHeroGapVal"); if(lbl) lbl.textContent=this.value+"px";
  };
  if($("#scHeroGapM")) $("#scHeroGapM").oninput=function(){ this.removeAttribute("data-empty"); var lbl=$("#scHeroGapMVal"); if(lbl) lbl.textContent=this.value+"px";
  };
                if($("#scVideoSave")) $("#scVideoSave").onclick=function(){
    var mb=Math.min(100, Math.max(5, parseInt(($("#scVideoMb")||{}).value,10)||100)), sec=Math.max(10, parseInt(($("#scVideoS")||{}).value,10)||90), n=Math.min(5, Math.max(1, parseInt(($("#scVideoN")||{}).value,10)||1)), na=Math.min(5, Math.max(n, parseInt(($("#scVideoNA")||{}).value,10)||n));   // the admins' number is never below the members'
    if($("#scVideoN")) $("#scVideoN").value=n; if($("#scVideoNA")) $("#scVideoNA").value=na;
    saveSiteContent({extras:{video_enabled:!!($("#scVideoOn")||{}).checked, video_max_mb:mb, video_max_s:sec, video_max:n, video_max_admin:na}},"scVideoMsg",this);
  };
  if($("#scPhotoSave")) $("#scPhotoSave").onclick=function(){
    var n=Math.min(50, Math.max(1, parseInt(($("#scPhotoN")||{}).value,10)||20));
    var na=Math.min(50, Math.max(n, parseInt(($("#scPhotoNA")||{}).value,10)||n));   // the admins' number is never below the members'
    if($("#scPhotoN")) $("#scPhotoN").value=n; if($("#scPhotoNA")) $("#scPhotoNA").value=na;
    saveSiteContent({extras:{photo_max:n, photo_max_admin:na}},"scPhotoMsg",this);
  };
  if($("#scPriceReqSave")) $("#scPriceReqSave").onclick=function(){
    saveSiteContent({extras:{intake_price_required:!!($("#scPriceReq")||{}).checked, intake_tabu_required:!!($("#scTabuReq")||{}).checked}},"scPriceReqMsg",this);
  };
  if($("#scStorageLimitSave")) $("#scStorageLimitSave").onclick=function(){
    var mb=parseInt(($("#scStorageLimit")||{}).value,10);
    if(isNaN(mb)||mb<1) mb=1024;
    saveSiteContent({storage_limit_mb:mb},"scStorageLimitMsg",this);
  };
  if($("#scSypRateSave")) $("#scSypRateSave").onclick=function(){
    var rate=parseInt(($("#scSypRate")||{}).value,10);
    if(isNaN(rate)||rate<1) rate=13500;
    saveSiteContent({syp_rate:rate},"scSypRateMsg",this);
  };
  $$("#scGovCnt [data-govcnt]").forEach(function(bt){ bt.onclick=async function(){ var v=this.dataset.govcnt, all=$$("#scGovCnt [data-govcnt]"); if(v===govCntMode()) return;
    all.forEach(function(x){ x.disabled=true });
    try{ await rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:{gov_tile_count:v}},p_country:COUNTRY});
      try{ var cur=SITE.extras; if(typeof cur==="string"){ try{ cur=JSON.parse(cur) }catch(e){ cur={} } } SITE.extras=Object.assign({},cur||{},{gov_tile_count:v}); localStorage.setItem(siteCacheKey(),JSON.stringify(SITE)) }catch(e){}
      all.forEach(function(x){ x.classList.toggle("on",x.dataset.govcnt===v) }); admToast(GX(v==="areas"?"govCntAreasT":"govCntListingsT")) }
    catch(e){ admToast(e.message||"error","bad") }
    all.forEach(function(x){ x.disabled=false }) } });
  if($("#scCurAsk")) $("#scCurAsk").onchange=async function(){ var el=this, on=el.checked; el.disabled=true;
    try{ await rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:{cur_ask_on:on}},p_country:COUNTRY});
      try{ var cur=SITE.extras; if(typeof cur==="string"){ try{ cur=JSON.parse(cur) }catch(e){ cur={} } } SITE.extras=Object.assign({},cur||{},{cur_ask_on:on}); localStorage.setItem(siteCacheKey(),JSON.stringify(SITE)) }catch(e){}
      admToast(on?GX("curAskOnT"):GX("curAskOffT")) }
    catch(e){ el.checked=!on; admToast(e.message||"error","bad") }
    el.disabled=false };

  if($("#notifAll")) $("#notifAll").onchange=function(){
    var w=$("#notifTargetWrap"); if(w) w.style.display=this.checked?"none":""
  };
  if($("#notifSend")) $("#notifSend").onclick=async function(){
    var all=($("#notifAll")||{}).checked;
    var target=($("#notifTarget")||{}).value;
    var title=($("#notifTitle")||{}).value||"";
    var bodyTxt=($("#notifBody")||{}).value||"";
    var msgEl=$("#notifSendMsg");
    if(!title.trim()){ if(msgEl) msgEl.textContent=t("nameRequired"); return }
    if(!all && !target){ if(msgEl) msgEl.textContent=t("chooseMember"); return }
    if(all && !(await admAsk(GX("confirmSendAll").replace("{c}", ADM.scope==="ALL"?GX("cAll"):countryName(countryOf(COUNTRY)||{}))))) return;
    this.disabled=true; this.textContent=t("saving");
    try{
      var r=await rpc("bk_admin_send_notification",{p_token:ADM.token,p_user:all?null:target,
        p_all:!!all, p_title:title, p_body:bodyTxt, p_country:admScope()});
      if(msgEl) msgEl.textContent=t("notifSentOk").replace("{n}", (r&&r.sent)||0);
      var ti=$("#notifTitle"); if(ti) ti.value=""; var bo=$("#notifBody"); if(bo) bo.value="";
    }catch(e){ if(msgEl) msgEl.textContent=e.message||"error" }
    this.disabled=false; this.textContent=t("send");
  };

  if(ADM.tab==="admins") admAdminsWire();

  // profile moderation
  $$("[data-clravatar]").forEach(function(e){ e.onclick=function(){
    act("bk_admin_clear_avatar",{p_token:ADM.token,p_user:e.dataset.clravatar}) }});
  $$("[data-clrbio]").forEach(function(e){ e.onclick=function(){
    act("bk_admin_clear_bio",{p_token:ADM.token,p_user:e.dataset.clrbio}) }});

  // instant client-side search — no reload, every tab
  var filterRows=function(bodyId, q, statusSel, tabuSel, dealSel){
    var body=$("#"+bodyId); if(!body) return;
    var qq=(q||"").toLowerCase();
    // a phone number matches however it is written: «+963 988 943 571», «0988943571», Arabic digits (owner, 2026-10-27)
    var qn=typeof latinDigits==="function"?latinDigits(qq):qq, qd=/^[\d\s+()\-.]+$/.test(qn)?qn.replace(/\D/g,"").replace(/^0+/,""):"";
    var visible=0;
    $$("tr",body).forEach(function(tr){
      var rt=tr.dataset.rowText||"";
      var okText = !qq || admNormQ(rt).indexOf(admNormQ(qq))>-1 || (qd.length>=4 && rt.split(/\s+/).some(function(w){ return w.replace(/\D/g,"").indexOf(qd)>-1 }));
      var okStatus = !statusSel || !tr.dataset.rowStatus || tr.dataset.rowStatus===statusSel;
      var okTabu = !tabuSel || !tr.dataset.rowTabu || tr.dataset.rowTabu===tabuSel;
      var okDeal = !dealSel || !tr.dataset.rowDeal || tr.dataset.rowDeal===dealSel;
      var show = okText&&okStatus&&okTabu&&okDeal;
      tr.style.display = show ? "" : "none";
      if(show) visible++;
    });
    var countEl=$("#aListCount");
    if(countEl) countEl.innerHTML = '<span class="ltr">'+visible+'</span> '+t("listingsTab");
  };
  if(ADM.tab==="inquiries_adm") wireAdminInquiries();
  if(ADM.tab==="lperf") wireAdminLperf();   // per-listing views and contact clicks   // visit requests / messages between members (read only)
  if(ADM.tab==="listings") wireAdminListings();   // the listings page wires its own search / filters / drawer / bulk bar
  if($("#aqU")){ var aqU=$("#aqU");
    aqU.oninput=function(){ var v=this.value, had=!!ADM.uQ; ADM.uQ=v.trim()?v:"";
      // the first letters typed open the whole list (only 25 rows are on screen), then the instant filter runs as before
      if(!had && ADM.uQ && $('[data-more="users"]')){ render(); var n=$("#aqU"); if(n){ n.focus(); try{ n.setSelectionRange(v.length,v.length) }catch(e){} } }
      filterRows("aUserBody", v, "") };
    if(ADM.uQ) filterRows("aUserBody", ADM.uQ, "") }
  if($("#amOpen")) $("#amOpen").onclick=function(){ admAddMember() };
  ["report","feedback","ticket"].forEach(function(k){ var q=$("#aq"+k); if(!q) return; q.oninput=function(){ var v=this.value.trim().toLowerCase();
    $$("#inboxRows"+k+" [data-emailrow]").forEach(function(r){ r.style.display = (!v || admNormQ((r.dataset.rowText||"")+" "+r.textContent).indexOf(admNormQ(v))>-1) ? "" : "none" }) } });

  $$("[data-goto]").forEach(function(e){ e.onclick=function(){
    var parts=e.dataset.goto.split(":");
    if(!canTab(parts[0])){ admToast(GX("noPermTab"),"bad"); return }
    ADM.tab=parts[0]; window._admMobileDetail=false; render();
    if(parts[1]){
      setTimeout(function(){
        var sel=$("#afStatus"); if(sel){ sel.value=parts[1];
          var ev=new Event("change"); sel.dispatchEvent(ev); }
      },0);
    }
    if(parts[2]){
      setTimeout(function(){
        var sel=$("#afTabu"); if(sel){ sel.value=parts[2];
          var ev=new Event("change"); sel.dispatchEvent(ev); }
      },0);
    }
  }});
  $$('input[name="mediaCat"]').forEach(function(e){ e.onchange=function(){
    ADM.mediaCategory = this.value; render();
  }});
  if($("#msQ")) $("#msQ").oninput=function(){
    ADM.mediaSearch = ADM.mediaSearch||{};
    var ms = ADM.mediaSearch[ADM.mediaCategory||"listings"] = ADM.mediaSearch[ADM.mediaCategory||"listings"]||{};
    ms.q = this.value; render();
    setTimeout(function(){ var el=$("#msQ"); if(el){ el.focus(); el.selectionStart=el.selectionEnd=el.value.length } },0);
  };
  if($("#msUsed")) $("#msUsed").onchange=function(){
    ADM.mediaSearch = ADM.mediaSearch||{};
    var ms = ADM.mediaSearch[ADM.mediaCategory||"listings"] = ADM.mediaSearch[ADM.mediaCategory||"listings"]||{};
    ms.used = this.value; render();
  };
  if($("#msSort")) $("#msSort").onchange=function(){
    ADM.mediaSearch = ADM.mediaSearch||{};
    var ms = ADM.mediaSearch[ADM.mediaCategory||"listings"] = ADM.mediaSearch[ADM.mediaCategory||"listings"]||{};
    ms.sort = this.value; render();
  };
  if($("#msType")) $("#msType").onchange=function(){
    ADM.mediaSearch = ADM.mediaSearch||{};
    var ms = ADM.mediaSearch[ADM.mediaCategory||"listings"] = ADM.mediaSearch[ADM.mediaCategory||"listings"]||{};
    ms.type = this.value; render();
  };
  $$(".msItemCheck").forEach(function(e){ e.onchange=function(){
    ADM.mediaSelected = ADM.mediaSelected||{};
    var cat = ADM.mediaCategory||"listings";
    var sel = ADM.mediaSelected[cat] = ADM.mediaSelected[cat]||{};
    if(this.checked) sel[this.dataset.selpath]=true; else delete sel[this.dataset.selpath];
    render();
  }});
  if($("#msSelectAll")) $("#msSelectAll").onchange=function(){
    // toggles only the checkboxes actually rendered right now — every
    // one of them already excludes "in use" items at render time, so
    // there is no path by which this can ever pick up a used file
    ADM.mediaSelected = ADM.mediaSelected||{};
    var cat = ADM.mediaCategory||"listings";
    var sel = ADM.mediaSelected[cat] = ADM.mediaSelected[cat]||{};
    var checked = this.checked;
    $$(".msItemCheck").forEach(function(box){
      if(checked) sel[box.dataset.selpath]=true; else delete sel[box.dataset.selpath];
    });
    render();
  };
  if($("#msDeleteSelected")) $("#msDeleteSelected").onclick=async function(){
    var cat = ADM.mediaCategory||"listings";
    var sel = (ADM.mediaSelected||{})[cat]||{};
    var paths = Object.keys(sel);
    if(!paths.length) return;
    if(!(await admAsk(t("confirmDelMultiple").replace("{n}",paths.length)))) return;
    this.disabled = true;
    var failed = [];
    for(var i=0;i<paths.length;i++){
      try{
        var r = await storageTrash([paths[i]]);
        // Supabase reports a storage RLS policy silently blocking a
        // delete as a normal-looking, error-free response with an
        // EMPTY data array — not an error. Checking only r.error, as
        // this used to, treats that as success. r.data must contain
        // the file that was actually removed.
        if((r && r.error) || !(r && r.data && r.data.length)) throw new Error();
      }catch(e){ failed.push(paths[i]); continue }
      ADM.mediaFiles[cat] = (ADM.mediaFiles[cat]||[]).filter(function(f){ return f.path!==paths[i] });
      delete sel[paths[i]];
    }
    if(failed.length) admAlert(t("someFilesFailedToDelete").replace("{n}",failed.length));
    render();
  };
  $$("[data-openphoto]").forEach(function(e){ e.onclick=function(){
    ADM.viewingPhotoIdx = +this.dataset.openphoto; render();
  }});
  if($("#photoViewerClose")) $("#photoViewerClose").onclick=function(){
    ADM.viewingPhotoIdx = null; render();
  };
  if($("#photoViewerOverlay")) $("#photoViewerOverlay").onclick=function(ev){
    if(ev.target===this){ ADM.viewingPhotoIdx = null; render() } // click the dark backdrop to close, same as clicking the visible X
  };
  if($("#photoViewerDelete")) $("#photoViewerDelete").onclick=async function(){
    if(!(await admAsk(t("confirmDelFile")))) return;
    var photos = ADM.photosList||[];
    var idx = ADM.viewingPhotoIdx;
    var p = photos[idx]; if(!p) return;
    this.disabled = true;
    try{
      // database row goes first — if this fails, nothing else runs,
      // so a failed delete never leaves a listing pointing at a photo
      // file that's already gone (a broken image is worse than a
      // leftover orphaned file, which is what the reverse order risks)
      await rpc("bk_admin_photo_del",{p_token:ADM.token, p_photo:p.id});
      var okFull = await replaceStorageFile(p.url);
      var okThumb = p.thumb_url ? await replaceStorageFile(p.thumb_url) : true;
      ADM.photosList = photos.filter(function(x,i){ return i!==idx });
      ADM.viewingPhotoIdx = null;
      render();
      // the database record is genuinely gone either way (that part
      // can't silently fail here), but if the underlying file(s)
      // didn't actually delete, this photo has no listing anymore and
      // nowhere left to browse to and clean it up — worth a heads-up
      // rather than a quietly wasted upload sitting in storage forever
      if(!okFull || !okThumb) admAlert(t("photoRowDeletedFileNot"));
    }catch(err){ admAlert(err.message||"error"); this.disabled=false }
  };
  $$("[data-delfile]").forEach(function(e){ e.onclick=async function(){
    if(!(await admAsk(t("confirmDelFile")))) return;
    var path = this.dataset.delfile;
    var cat = ADM.mediaCategory;
    this.disabled = true;
    // remove just this one thumbnail's own wrapper directly, instead
    // of calling the full render() — a full re-render rebuilds every
    // <img> in the gallery from scratch, forcing the browser to
    // re-decode all of them at once, which is what was showing up as
    // every other photo flashing/fading right after a single delete
    var card = this.parentElement;
    try{
      var r = await storageTrash([path]);
      // an RLS policy silently blocking the delete looks identical to
      // success here — no error, just an empty data array — so the
      // real check is that r.data actually contains the removed file
      if(r && r.error) throw new Error(r.error.message||"delete failed");
      if(!(r && r.data && r.data.length)) throw new Error(t("delBlockedByPolicy"));
      ADM.mediaFiles = ADM.mediaFiles||{};
      ADM.mediaFiles[cat] = (ADM.mediaFiles[cat]||[]).filter(function(f){ return f.path!==path });
      if(!ADM.mediaFiles[cat].length){ render(); return } // nothing left to disrupt — safe to switch to the "no files" message
      if(card && card.parentElement) card.parentElement.removeChild(card);
    }catch(err){ admAlert(err.message||"error"); this.disabled=false }
  }});
  $$("[data-delalert]").forEach(function(e){ e.onclick=async function(){
    if(!(await admAsk(t("confirmDeleteItem")))) return;
    act("bk_admin_delete_alert",{p_token:ADM.token,p_id:+this.dataset.delalert});
  }});
  $$("[data-emailfilter]").forEach(function(e){ e.onclick=function(){
    var parts=this.dataset.emailfilter.split(":");
    ADM["msgFilter"+({report:"Report",ticket:"Ticket"}[parts[0]]||"Feedback")]=parts[1];
    render();
  }});
  $$("[data-emailrow]").forEach(function(e){ e.onclick=function(){
    var parts=this.dataset.emailrow.split(":");
    ADM[parts[0]==="report"?"selReportId":parts[0]==="feedback"?"selFeedbackId":"selTicketId"]=parts[1];
    window._admMobileDetail=true;
    render();
  }});
  $$("[data-emailback]").forEach(function(e){ e.onclick=function(){
    window._admMobileDetail=false;
    render();
  }});
  $$("[data-emaildelete]").forEach(function(e){ e.onclick=async function(){
    if(!(await admAsk(t("confirmDeleteItem")))) return;
    var parts=this.dataset.emaildelete.split(":");
    var kind=parts[0], id=parts[1];
    if(kind==="report"){ ADM.selReportId=null; act("bk_admin_delete_report",{p_token:ADM.token,p_id:+id}); }
    else if(kind==="feedback"){ ADM.selFeedbackId=null; act("bk_admin_delete_feedback",{p_token:ADM.token,p_id:+id}); }
    else if(kind==="ticket"){ ADM.selTicketId=null; rpc("bk_admin_ticket_delete",{p_token:ADM.token,p_id:+id}).then(tkReload).catch(function(e){ admAlert(e.message||"error") }) }
  }});
  // tech tickets
  if((ADM.tab==="tickets"||ADM.tab==="feedback"||ADM.tab==="reports") && can("tickets.view") && (!ADM._ticketsLoaded || ADM._ticketsScope!==tkScopeKey())){ ADM._ticketsLoaded=true; ADM._ticketsScope=tkScopeKey(); rpcScoped("bk_admin_tickets",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.tickets=r||[]; render() }).catch(function(){}) }
  $$("[data-toticket]").forEach(function(b){ b.onclick=async function(){ var k=this.dataset.toticket.split(":"); this.disabled=true; try{ var tk=await rpc("bk_admin_ticket_from",{p_token:ADM.token,p_kind:k[0],p_id:+k[1],p_country:admScope()}); ADM._ticketsLoaded=false; await adminLoad(); admToast(GX("tkCreated").replace("{c}",tk&&tk.code||"")) }catch(e){ admAlert(e.message||"error"); this.disabled=false } } });
  $$("[data-tkopen]").forEach(function(a){ a.onclick=function(){ ADM.selTicketId=this.dataset.tkopen; admGo("tickets") } });
  $$("[data-tkstatus]").forEach(function(b){ b.onclick=function(){ var k=this.dataset.tkstatus.split(":"); rpc("bk_admin_ticket_set",{p_token:ADM.token,p_id:+k[0],p_status:k[1]}).then(tkReload).catch(function(e){ admAlert(e.message||"error") }) } });
  $$("[data-tkprio]").forEach(function(b){ b.onclick=function(){ var k=this.dataset.tkprio.split(":"); rpc("bk_admin_ticket_set",{p_token:ADM.token,p_id:+k[0],p_priority:k[1]}).then(tkReload).catch(function(e){ admAlert(e.message||"error") }) } });
  $$("[data-tksave]").forEach(function(b){ b.onclick=function(){ var id=+this.dataset.tksave, m=$("#tkMsg"+id), notes=($('[data-tknotes="'+id+'"]')||{}).value||"", title=($('[data-tktitle="'+id+'"]')||{}).value||""; if(m) m.textContent=t("saving"); rpc("bk_admin_ticket_set",{p_token:ADM.token,p_id:id,p_notes:notes,p_title:title}).then(function(){ if(m) m.textContent=t("savedOk"); tkReload() }).catch(function(e){ if(m) m.textContent=e.message||"error" }) } });
  $$("[data-tklink]").forEach(function(a){ a.onclick=function(e){ e.preventDefault(); var l=this.dataset.tklink; if(l.indexOf("#/admin:")>-1){ admGo(l.split("#/admin:")[1]) } else if(l.indexOf("#/listing/")>-1){ window.open(location.origin+"/listing/"+l.split("/listing/")[1],"_blank") } } });
  if($("#tkAddOpen")) $("#tkAddOpen").onclick=function(){ ADM.tkAddOpen=true; render(); var e=$("#tkTitle"); if(e) e.focus() };
  if($("#tkAdd")) $("#tkAdd").onclick=function(){ var m=$("#tkAddMsg"), ti=($("#tkTitle")||{}).value||""; if(ti.trim().length<2){ if(m) m.textContent=GX("tkTitleReq"); return } if(m) m.textContent=t("saving"); rpc("bk_admin_ticket_add",{p_token:ADM.token,p_title:ti,p_body:($("#tkBody")||{}).value||null,p_contact:($("#tkContact")||{}).value||null,p_priority:($("#tkPrio")||{}).value||"normal",p_country:COUNTRY}).then(function(tk){ ADM.selTicketId=tk&&tk.id; ADM.tkAddOpen=false; tkReload() }).catch(function(e){ if(m) m.textContent=e.message||"error" }) };
}
async function clearStorageFolder(folder){
  if(!DB || !DB.storage) return;
  try{
    var listed = await DB.storage.from("photos").list(folder);
    if(listed.error || !listed.data || !listed.data.length) return;
    var paths = listed.data.map(function(f){ return folder+"/"+f.name });
    await storageRemove(paths);
  }catch(e){}
}
function xNum(key,label,def,min,max,step){ return '<div class="fl"><label>'+label+'</label><input type="number" data-xkey="'+key+'" data-xtype="num" value="'+SX(key,"")+'" placeholder="'+def+'"'+(min!=null?' min="'+min+'"':'')+(max!=null?' max="'+max+'"':'')+(step?' step="'+step+'"':'')+'></div>' }
function xSelect(key,label,def,opts){ return '<div class="fl"><label>'+label+'</label><select data-xkey="'+key+'" data-xtype="str">'+opts.map(function(o){ return '<option value="'+o[0]+'"'+(SX(key,def)===o[0]?' selected':'')+'>'+o[1]+'</option>' }).join("")+'</select></div>' }
// the site editor's pages: panel tab → studio page (the editor opens full screen on any of them)
var HS_TABS={mainpage:"home",design:"design",contact:"contact",ads:"ads",banners:"banners"};
var HS_PAGES={home:{url:"/",sel:"hero_text"},ads:{url:"/",sel:"row"},banners:{url:"/",sel:"b:0"},design:{url:"/search?deal=sale",sel:"cards"},contact:{url:"/?view=contactus",sel:"social"}};
function hsPvUrl(){ var u=HS_PAGES[HS.page].url; return u+(u.indexOf("?")>-1?"&":"?")+"preview=1&country="+COUNTRY+"&lang="+hsLang() }
var HS_T={
 desk:{ar:"كمبيوتر",en:"Desktop",de:"Desktop"}, phone:{ar:"جوال",en:"Phone",de:"Handy"},
 saveAll:{ar:"نشر",en:"Publish",de:"Veröffentlichen"}, discard:{ar:"تجاهل المسودة",en:"Discard the draft",de:"Entwurf verwerfen"},
 dirty:{ar:"تغييرات غير منشورة",en:"Unpublished changes",de:"Unveröffentlichte Änderungen"}, clean:{ar:"كل شيء منشور",en:"Everything is live",de:"Alles veröffentlicht"},
 dSaving:{ar:"جارٍ حفظ المسودة…",en:"Saving the draft…",de:"Entwurf wird gespeichert…"}, dSaved:{ar:"غير منشورة · محفوظة كمسودة",en:"Unpublished · saved as a draft",de:"Unveröffentlicht · als Entwurf gespeichert"},
 dFail:{ar:"تعذّر حفظ المسودة — ستُعاد المحاولة",en:"Could not save the draft — retrying",de:"Entwurf nicht gespeichert — neuer Versuch"},
 dAds:{ar:"تعديلات المربعات تُحفظ عند «نشر» فقط",en:"Ad-square edits are kept only when you publish",de:"Kachel-Änderungen erst beim Veröffentlichen"},
 dRestored:{ar:"استعدنا مسودتك غير المنشورة · {t}",en:"Your unpublished draft is back · {t}",de:"Ihr Entwurf ist zurück · {t}"},
 published:{ar:"نُشر على الموقع ✓",en:"Published ✓",de:"Veröffentlicht ✓"},
 exitAds:{ar:"تعديلات المربعات الإعلانية غير المنشورة ستُفقد عند الخروج (باقي المسودة محفوظة). خروج؟",en:"Unpublished ad-square edits will be lost (the rest of the draft is kept). Leave?",de:"Unveröffentlichte Kachel-Änderungen gehen verloren (der Rest bleibt). Schließen?"},
 hist:{ar:"سجل النسخ",en:"Version history",de:"Versionsverlauf"}, histNow:{ar:"المسودة الحالية",en:"The current draft",de:"Aktueller Entwurf"}, histNowSub:{ar:"لم تُنشر بعد",en:"not published yet",de:"noch nicht veröffentlicht"},
 histLive:{ar:"على الموقع الآن",en:"Live now",de:"Jetzt live"}, histOrig:{ar:"الحالة قبل أول نشر من المحرر",en:"Before the first publish from the editor",de:"Vor der ersten Veröffentlichung"},
 histPub:{ar:"نشر",en:"Publish",de:"Veröffentlichung"}, histLoad:{ar:"استرجاع",en:"Restore",de:"Wiederherstellen"},
 histLoadQ:{ar:"تُحمَّل هذه النسخة كمسودة لتراجعها في المعاينة، ثم تنشرها بزر «نشر». تُستبدل تغييراتك غير المنشورة الحالية. متابعة؟",en:"This version is loaded as a draft to review in the preview, then publish. Your current unpublished changes are replaced. Continue?",de:"Diese Version wird als Entwurf geladen; aktuelle Änderungen werden ersetzt. Weiter?"},
 histLoaded:{ar:"حُمّلت النسخة كمسودة — راجعها ثم اضغط «نشر».",en:"Loaded as a draft — review it, then press Publish.",de:"Als Entwurf geladen — prüfen, dann veröffentlichen."},
 histSame:{ar:"هذه النسخة مطابقة لما على الموقع الآن.",en:"This version matches what is live now.",de:"Diese Version entspricht dem Live-Stand."},
 histEmpty:{ar:"لا توجد نسخ بعد. أول «نشر» يحفظ الحالة السابقة والنسخة الجديدة.",en:"No versions yet. The first publish keeps the previous state and the new one.",de:"Noch keine Versionen."},
 histHint:{ar:"كل «نشر» يحفظ نسخة. الاسترجاع يشمل إعدادات المحرر فقط (الصفحات والأقسام والنصوص)، ولا يغيّر سعر الصرف أو الإعدادات العامة أو المربعات الإعلانية.",en:"Every publish keeps a version. Restoring covers only the editor's settings (pages, sections, texts) — never the exchange rate, general settings or the ad squares.",de:"Jede Veröffentlichung wird gespeichert. Wiederherstellen betrifft nur die Editor-Einstellungen."},
 lblOrder:{ar:"ترتيب الأقسام",en:"section order",de:"Reihenfolge"}, lblMore:{ar:"و{n} أخرى",en:"and {n} more",de:"und {n} weitere"}, lblRestore:{ar:"استرجاع نسخة {t}",en:"Restored the version of {t}",de:"Version von {t} wiederhergestellt"},
 openSite:{ar:"فتح الموقع",en:"Open site",de:"Seite öffnen"}, reload:{ar:"تحديث المعاينة",en:"Reload preview",de:"Vorschau neu laden"},
 sections:{ar:"أقسام الصفحة",en:"Page sections",de:"Seitenabschnitte"},
 exit:{ar:"خروج",en:"Exit",de:"Schließen"}, f_h1Lines:{ar:"اضغط Enter داخل الحقل لتبدأ سطراً جديداً في العنوان.",en:"Press Enter in the box to start a new line in the headline.",de:"Enter im Feld beginnt eine neue Zeile in der Überschrift."}, restoreDef:{ar:"إعادة النص الأصلي",en:"Restore the built-in text",de:"Standardtext wiederherstellen"}, restoreDefShort:{ar:"الأصلي",en:"Default",de:"Standard"},
 emptyField:{ar:"فارغ — لن يظهر أي نص هنا على الموقع. ↺ يعيد النص الأصلي.",en:"Empty — no text shows here on the site. ↺ restores the built-in text.",de:"Leer — hier erscheint kein Text. ↺ stellt den Standard wieder her."}, both:{ar:"الاثنان",en:"Both",de:"Beide"}, editFor:{ar:"تعدّل قيم",en:"Editing values for",de:"Werte für"},
 m_show:{ar:"إظهار القسم",en:"Show section",de:"Abschnitt zeigen"}, m_hide:{ar:"إخفاء القسم",en:"Hide section",de:"Abschnitt ausblenden"}, m_up:{ar:"نقل للأعلى",en:"Move up",de:"Nach oben"}, m_down:{ar:"نقل للأسفل",en:"Move down",de:"Nach unten"},
 m_top:{ar:"نقل لأول الصفحة",en:"Move to the top",de:"Ganz nach oben"}, m_bottom:{ar:"نقل لآخر الصفحة",en:"Move to the bottom",de:"Ganz nach unten"}, m_reset:{ar:"إعادة العناوين الافتراضية (بهذه اللغة)",en:"Restore the default titles (this language)",de:"Standardtitel wiederherstellen (diese Sprache)"},
 m_resetQ:{ar:"تُمسح العناوين التي كتبتها لهذا القسم بهذه اللغة ويعود النص الافتراضي. متابعة؟",en:"The titles you wrote for this section in this language are cleared and the default text returns. Continue?",de:"Ihre Titel dieses Abschnitts in dieser Sprache werden gelöscht. Weiter?"},
 addSec:{ar:"إضافة قسم",en:"Add section",de:"Abschnitt hinzufügen"}, addAfter:{ar:"يُضاف تحت",en:"Added below",de:"Einfügen unter"}, addTop:{ar:"الترحيب (أول الصفحة)",en:"The hero (top of the page)",de:"Hero (ganz oben)"},
 addNone:{ar:"كل الأقسام ظاهرة الآن. لإخفاء قسم استخدم العين أو قائمة ⋯ بجانبه.",en:"Every section is already shown. Hide one with its eye or its ⋯ menu.",de:"Alle Abschnitte sind sichtbar. Ausblenden über das Auge oder ⋯."},
 addHint:{ar:"أقسام صفحتك الجاهزة المخفية الآن. اختر واحداً فيظهر في المكان المحدد أعلاه.",en:"Your page's ready-made sections that are hidden now. Pick one and it appears where chosen above.",de:"Die fertigen, derzeit ausgeblendeten Abschnitte. Einen wählen, er erscheint an der gewählten Stelle."},
 pvHintEdit:{ar:"اضغط أي جزء في المعاينة لتعديله؛ العناوين تُكتب عليها مباشرة.",en:"Click any part of the preview to edit it; titles can be typed over directly.",de:"Teil der Vorschau anklicken zum Bearbeiten; Titel direkt überschreiben."},
 d_ads:{ar:"صف المربعات الإعلانية تحت شريط البحث",en:"The ad squares row under the search bar",de:"Werbekacheln unter der Suche"}, d_feat:{ar:"الإعلانات المميزة النشطة",en:"Active featured listings",de:"Aktive hervorgehobene Inserate"},
 d_banners:{ar:"شريط البانرات الثلاثة",en:"The three-banner strip",de:"Die Bannerleiste"}, d_ticker:{ar:"متوسط الأسعار في المناطق",en:"Average prices by area",de:"Durchschnittspreise nach Gebiet"},
 d_projects:{ar:"مشاريع البناء الجديدة",en:"New building projects",de:"Neubauprojekte"}, d_wanted:{ar:"طلبات الباحثين عن عقار",en:"Requests from people searching",de:"Suchanfragen"},
 d_popular:{ar:"الإعلانات الأكثر مشاهدة هذا الأسبوع",en:"The week's most viewed listings",de:"Meistgesehene Inserate der Woche"}, d_about:{ar:"نص تعريفي بالسوق والموقع",en:"An introduction to the market and the site",de:"Einführungstext"},
 d_colls:{ar:"أربع بطاقات لمجموعات مختارة",en:"Four curated collection cards",de:"Vier Sammlungskarten"}, d_types:{ar:"تصفّح حسب نوع العقار",en:"Browse by property type",de:"Nach Objektart"},
 d_trust:{ar:"لماذا بلكون: ثلاث نقاط ثقة",en:"Why Balkoun: three trust points",de:"Warum Balkoun: drei Punkte"}, d_expl:{ar:"المحافظات مع الخريطة",en:"Governorates with the map",de:"Gouvernements mit Karte"},
 d_band:{ar:"دعوة المالكين لنشر إعلاناتهم",en:"A call to owners to list",de:"Aufruf an Eigentümer"}, d_guides:{ar:"دليل المشتري ومقالاته",en:"The buyer's guide",de:"Käuferratgeber"}, back:{ar:"رجوع",en:"Back",de:"Zurück"}, close:{ar:"إغلاق",en:"Close",de:"Schließen"}, more:{ar:"المزيد",en:"More",de:"Mehr"},
 sheetBtn:{ar:"الأقسام",en:"Sections",de:"Abschnitte"}, pagePick:{ar:"الصفحة التي تعدّلها",en:"Page you are editing",de:"Bearbeitete Seite"}, country:{ar:"الدولة",en:"Country",de:"Land"},
 drag:{ar:"اسحب لتغيير الترتيب (أو الأسهم ↑↓ في لوحة المفاتيح)",en:"Drag to reorder (or the ↑↓ keys)",de:"Zum Umsortieren ziehen (oder ↑↓-Tasten)"},
 exitDirty:{ar:"لديك تغييرات غير محفوظة. الخروج يتجاهلها. هل تريد الخروج؟",en:"You have unsaved changes. Leaving discards them. Leave?",de:"Ungespeicherte Änderungen gehen verloren. Trotzdem schließen?"},
 sectionsHint:{ar:"اضغط قسماً لتعديله · اسحب ⋮⋮ لتغيير الترتيب · العين تُظهر أو تُخفي. الترحيب ثابت في الأعلى.",en:"Click a section to edit it · drag ⋮⋮ to reorder · the eye shows or hides it. The hero stays first.",de:"Abschnitt anklicken zum Bearbeiten · ⋮⋮ ziehen zum Umsortieren · das Auge zeigt/versteckt. Der Hero bleibt oben."},
 hero:{ar:"القسم الأول (الترحيب)",en:"Hero",de:"Hero"}, hero_text:{ar:"العنوان الرئيسي",en:"Headline",de:"Überschrift"},
 hero_bg:{ar:"الخلفية والرسم",en:"Background and drawing",de:"Hintergrund und Zeichnung"}, hero_search:{ar:"شريط البحث",en:"Search bar",de:"Suchleiste"},
 hero_stats:{ar:"سطر الإحصائيات",en:"Stats line",de:"Statistikzeile"},
 ads:{ar:"المربعات الإعلانية",en:"Ad squares",de:"Werbekacheln"}, feat:{ar:"الإعلانات المميزة",en:"Featured listings",de:"Hervorgehobene Inserate"}, banners:{ar:"البانرات",en:"Banners",de:"Banner"},
 featHint:{ar:"يعرض الإعلانات المميزة النشطة (من الإدارة أو من مكافأة التمييز المجاني). يختفي القسم تلقائياً حين لا يوجد إعلان مميز.",en:"Shows the active featured listings (by the admin or via the free-feature reward). The section hides itself when nothing is featured.",de:"Zeigt die aktiven hervorgehobenen Inserate (vom Admin oder über die Gratis-Belohnung). Ohne hervorgehobene Inserate blendet sich der Abschnitt aus."},
 ticker:{ar:"نبض السوق",en:"Market pulse",de:"Marktpuls"}, colls:{ar:"مجموعات مختارة",en:"Collections",de:"Sammlungen"},
 popular:{ar:"الأكثر مشاهدة",en:"Most viewed",de:"Meistgesehen"}, f_popN:{ar:"عدد الإعلانات في القسم",en:"Listings shown",de:"Anzahl Inserate"}, popHint:{ar:"يرتّب الإعلانات الحيّة حسب عدد المشاهدات. يختفي القسم تلقائياً حين تكون المشاهدات قليلة.",en:"Live listings ordered by views. The section hides itself while views are still few.",de:"Aktive Inserate nach Aufrufen sortiert; blendet sich bei wenigen Aufrufen aus."},
 about:{ar:"عن عقارات سوريا (نص تعريفي)",en:"About real estate in Syria (text)",de:"Über Immobilien in Syrien (Text)"}, aboutHint:{ar:"فقرة تعريفية بالسوق والموقع تظهر للزائر ولمحركات البحث معاً، مع روابط المحافظات. اكتبها بلغة طبيعية واذكر المدن والخدمات؛ هذا ما يربط الصفحة بعبارات مثل «عقارات سوريا».",en:"An introduction to the market and the site, read by visitors and search engines alike, with governorate links. Write naturally and name the cities and services.",de:"Einführungstext zu Markt und Seite, für Besucher und Suchmaschinen, mit Links zu den Gouvernements."},
 types:{ar:"أنواع العقارات",en:"Property types",de:"Objektarten"},
 trust:{ar:"لماذا بلكون",en:"Why Balkoun",de:"Warum Balkoun"}, expl:{ar:"استكشف المناطق",en:"Explore areas",de:"Gebiete entdecken"},
 band:{ar:"شريط المالكين",en:"Owners band",de:"Eigentümer-Band"}, guides:{ar:"دليل المشتري",en:"Buyer's guide",de:"Käuferratgeber"},
 projects:{ar:"مشاريع جديدة",en:"New projects",de:"Neubau"}, f_pjN:{ar:"عدد المشاريع في القسم",en:"Projects shown in the section",de:"Projekte im Abschnitt"},
 wanted:{ar:"مطلوب",en:"Wanted",de:"Gesucht"}, f_wN:{ar:"عدد الطلبات في القسم",en:"Requests shown in the section",de:"Anfragen im Abschnitt"}, g_wanted:{ar:"إعدادات قسم مطلوب",en:"Wanted section settings",de:"Einstellungen Gesucht"}, f_wEnabled:{ar:"تفعيل قسم مطلوب في الموقع (الصفحة والقائمة)",en:"Enable the Wanted section (page and menu)",de:"Gesucht-Bereich aktivieren (Seite und Menü)"}, f_wApproval:{ar:"نشر الطلبات الجديدة",en:"New requests go live",de:"Neue Anfragen erscheinen"}, wa_auto:{ar:"فوراً بدون مراجعة",en:"immediately",de:"sofort"}, wa_manual:{ar:"بعد موافقة الإدارة",en:"after admin approval",de:"nach Freigabe"},
 page:{ar:"الحركة والمسافات",en:"Motion and spacing",de:"Bewegung und Abstände"},
 editing:{ar:"القيم الآن لـ",en:"Editing values for",de:"Werte für"}, same:{ar:"مثل الكمبيوتر",en:"Same as desktop",de:"Wie Desktop"},
 useDesk:{ar:"استخدم قيمة الكمبيوتر",en:"Use the desktop value",de:"Desktop-Wert verwenden"},
 show:{ar:"إظهار / إخفاء",en:"Show / hide",de:"Zeigen / verstecken"}, up:{ar:"أعلى",en:"Up",de:"Nach oben"}, down:{ar:"أسفل",en:"Down",de:"Nach unten"},
 showSec:{ar:"إظهار هذا القسم في الصفحة",en:"Show this section on the page",de:"Diesen Abschnitt anzeigen"},
 textsHint:{ar:"النصوص تُعدَّل بلغة المعاينة المختارة في الأعلى. امسح الحقل ليصبح فارغاً، و«↺ الأصلي» يعيد النص الأصلي.",en:"Texts are edited in the preview language chosen above. Leave a field empty for the default text.",de:"Texte werden in der oben gewählten Vorschausprache bearbeitet. Leer = Standardtext."},
 dualHint:{ar:"قيم الموضع والحجم تُحفظ مرتين: للكمبيوتر وللجوال. بدّل الجهاز في الأعلى لتعديل كل منهما؛ الجوال يرث قيمة الكمبيوتر إن تركته فارغاً.",en:"Position and size values are stored twice, for desktop and phone. Switch the device above to edit each; an empty phone value inherits the desktop one.",de:"Positions- und Größenwerte werden doppelt gespeichert (Desktop/Handy). Oben umschalten; leerer Handy-Wert erbt vom Desktop."},
 f_heroOn:{ar:"إظهار العنوان الرئيسي",en:"Show the headline",de:"Überschrift anzeigen"}, g_text:{ar:"النص",en:"Text",de:"Text"},
 f_h1:{ar:"العنوان",en:"Headline",de:"Überschrift"}, f_h1b:{ar:"الجزء المميّز (يتقلّب إلى اسم المنصة)",en:"Highlighted part (flips to the brand)",de:"Hervorgehobener Teil (wechselt zur Marke)"},
 g_flip:{ar:"التقلّب إلى اسم المنصة",en:"Flip to the brand",de:"Wechsel zur Marke"}, f_flipOn:{ar:"تقلّب آخر كلمة من العنوان إلى اسم المنصة",en:"Flip the headline's last word to the brand",de:"Letztes Wort zur Marke wechseln"}, f_flipPreOn:{ar:"إظهار الكلمة قبل اسم المنصة",en:"Show the word before the brand",de:"Wort vor der Marke zeigen"}, f_flipWordOn:{ar:"إظهار اسم المنصة",en:"Show the brand word",de:"Markenwort zeigen"},
 f_flipHint:{ar:"أطفئ مفتاح كلمة أو امسحها لإخفائها. إن أخفيت الكلمتين يتوقف التقلّب ويبقى العنوان كما كتبته.",en:"Turn a word's switch off or empty it to hide it. With both hidden the flip stops and the headline stays as written.",de:"Wort ausschalten oder leeren zum Ausblenden. Beide aus = kein Wechsel."}, f_flipWord:{ar:"اسم المنصة بعد التقلّب (عربي)",en:"Brand word after the flip (Arabic)",de:"Markenwort nach dem Wechsel (Arabisch)"}, f_flipAr:{ar:"الكلمة قبل «بلكون» بعد التقلّب (عربي)",en:"Word before “Balkoun” after the flip (Arabic)",de:"Wort vor „Balkoun“ nach dem Wechsel (Arabisch)"}, f_flipLatin:{ar:"النص اللاتيني بعد التقلّب",en:"Latin text after the flip",de:"Lateinischer Text nach dem Wechsel"},
 g_look:{ar:"الشكل والموضع",en:"Look and position",de:"Aussehen und Position"}, f_h1Color:{ar:"لون العنوان",en:"Headline color",de:"Farbe der Überschrift"}, f_h1bColor:{ar:"لون الجزء المميّز",en:"Highlight color",de:"Farbe der Hervorhebung"},
 f_size:{ar:"حجم الخط (px)",en:"Font size (px)",de:"Schriftgröße (px)"}, f_x:{ar:"إزاحة أفقية (px)",en:"Horizontal offset (px)",de:"Horizontaler Versatz (px)"}, f_y:{ar:"إزاحة رأسية (px)",en:"Vertical offset (px)",de:"Vertikaler Versatz (px)"},
 f_heroGap:{ar:"المسافة تحت القسم الأول",en:"Space below the hero",de:"Abstand unter dem Hero"},
 f_bgType:{ar:"نوع الخلفية",en:"Background type",de:"Hintergrundart"}, f_bgTypeM:{ar:"نوع الخلفية على الجوال",en:"Background type on phones",de:"Hintergrundart auf dem Handy"}, bg_sameDesk:{ar:"مثل الكمبيوتر",en:"Same as desktop",de:"Wie Desktop"}, f_bgTypeMHint:{ar:"اختر «بدون خلفية» هنا ليبقى الرسم على الكمبيوتر ولا يُحمَّل أصلاً على الجوال، فتفتح الصفحة أسرع عليه.",en:"Pick “None” here to keep the drawing on desktop while phones never build it, so the page opens faster there.",de:"„Keiner“ hier: Desktop behält die Zeichnung, Handys laden sie gar nicht erst."}, f_bgCredit:{ar:"سطر حقوق الصورة (يظهر صغيراً في الزاوية)",en:"Photo credit line (small, in the corner)",de:"Bildnachweis (klein, in der Ecke)"}, bg_none:{ar:"بدون خلفية (لون كحلي)",en:"None (navy color)",de:"Keiner (Marineblau)"}, bg_video:{ar:"فيديو",en:"Video",de:"Video"}, bg_photo:{ar:"صورة",en:"Photo",de:"Foto"}, bg_dawn:{ar:"رسم فجر دمشق المتحرك",en:"Animated Damascus dawn",de:"Animierte Damaskus-Dämmerung"}, bg_sketch:{ar:"رسم دمشق بخطوط ذهبية",en:"Damascus in gold lines",de:"Damaskus in Goldlinien"}, bg_sketch_LB:{ar:"رسم الروشة في بيروت بخطوط ذهبية",en:"Raouché, Beirut, in gold lines",de:"Raouché, Beirut, in Goldlinien"}, bg_scene3d_LB:{ar:"مشهد الروشة ثلاثي الأبعاد (حيّ)",en:"Raouché live 3D scene",de:"Raouché als 3D-Szene"},
 f_speed:{ar:"سرعة الفيديو",en:"Video speed",de:"Videogeschwindigkeit"}, f_upVideo:{ar:"فيديو الخلفية",en:"Background video",de:"Hintergrundvideo"}, f_upPhoto:{ar:"صورة الخلفية",en:"Background photo",de:"Hintergrundfoto"}, f_upPhotoM:{ar:"نسخة الهاتف (اختيارية)",en:"Phone version (optional)",de:"Handy-Version (optional)"}, f_upPhotoMHint:{ar:"صورة أصغر أو مقصوصة تُحمَّل على الهواتف بدل الصورة الكبيرة. إن تُركت فارغة تُستخدم الصورة الكبيرة.",en:"A smaller or cropped copy served to phones instead of the large photo. Leave empty to use the large photo everywhere.",de:"Eine kleinere oder beschnittene Kopie für Handys. Leer lassen, um überall das große Foto zu verwenden."},
 g_draw:{ar:"الرسم (الجامع الأموي والساحة)",en:"The drawing (mosque and square)",de:"Die Zeichnung (Moschee und Platz)"}, f_scale:{ar:"المقياس (%)",en:"Scale (%)",de:"Skalierung (%)"},
 f_heroMax:{ar:"أقصى ارتفاع للقسم الأول على الكمبيوتر (px)",en:"Maximum hero height on desktop (px)",de:"Maximale Hero-Höhe am Desktop (px)"},
 f_sbY:{ar:"الموضع الرأسي (px)",en:"Vertical position (px)",de:"Vertikale Position (px)"}, f_sbGlow:{ar:"وميض ذهبي متحرك حول شريط البحث",en:"Moving golden shine around the search bar",de:"Wandernder Goldglanz um die Suchleiste"}, f_glowSpeed:{ar:"سرعة الوميض (ثانية لكل دورة)",en:"Shine speed (seconds per pass)",de:"Glanzgeschwindigkeit (Sek. pro Durchlauf)"}, f_glowSpeedHint:{ar:"ثوانٍ لكل دورة — رقم أصغر = أسرع. فارغ = السرعة المناسبة لكل شكل.",en:"Seconds per cycle — smaller = faster. Empty = each style's own pace.",de:"Sekunden pro Durchlauf — kleiner = schneller. Leer = Standard je Stil."},
 f_glowStyle:{ar:"شكل الوميض",en:"Shine style",de:"Glanz-Stil"}, f_glowStrength:{ar:"قوة الوميض",en:"Shine strength",de:"Glanzstärke"},
 glS_sweep:{ar:"لمعة عابرة (الأصلي)",en:"Passing sweep (original)",de:"Durchlaufender Glanz (Original)"}, glS_spin:{ar:"ضوء يدور حول الشريط",en:"Light circling the bar",de:"Licht kreist um die Leiste"},
 glS_twin:{ar:"ضوءان يدوران حول الشريط",en:"Two lights circling",de:"Zwei kreisende Lichter"}, glS_rand:{ar:"ومضات عشوائية على الإطار",en:"Random flashes on the rim",de:"Zufällige Blitze am Rand"},
 glS_pulse:{ar:"نبض — الإطار يتوهّج ويخفت",en:"Pulse — the rim glows and fades",de:"Puls — Rand glüht und verblasst"}, glS_still:{ar:"إطار ذهبي ثابت (بلا حركة)",en:"Still golden rim (no motion)",de:"Fester Goldrand (ohne Bewegung)"},
 glS_same:{ar:"مثل شريط البحث",en:"Same as the search bar",de:"Wie die Suchleiste"}, f_aiGlowSpeed:{ar:"سرعة وميض الشريط الذكي (ثانية لكل دورة)",en:"AI bar shine speed (seconds per pass)",de:"Glanzgeschwindigkeit KI-Leiste (Sek.)"}, f_aiGlowSpeedHint:{ar:"فارغ = نفس سرعة شريط البحث.",en:"Empty = same speed as the search bar.",de:"Leer = wie die Suchleiste."}, f_aiGlow:{ar:"وميض ذهبي متحرك حول الشريط الذكي",en:"Moving golden shine around the AI bar",de:"Wandernder Goldglanz um die KI-Leiste"}, g_aiBar:{ar:"شريط البحث الذكي (AI)",en:"AI search bar",de:"KI-Suchleiste"}, f_aiOn:{ar:"إظهار شريط البحث الذكي تحت شريط البحث",en:"Show the AI search bar under the search bar",de:"KI-Suchleiste unter der Suchleiste anzeigen"}, f_aiY:{ar:"موضع الشريط الذكي عمودياً (px)",en:"AI bar vertical position (px)",de:"Vertikale Position der KI-Leiste (px)"}, f_aiGlass:{ar:"شريط ذكي شفاف (زجاجي)",en:"Glass (transparent) AI bar",de:"Transparente (Glas-)KI-Leiste"}, f_aiHint:{ar:"الشريط الذكي يتبع شريط البحث الرئيسي (العرض والارتفاع وإزاحته العمودية) ثم يُضاف إليه موضعه الخاص أعلاه: موجب = أسفل، سالب = أعلى.",en:"The AI bar follows the main bar (width, height and its vertical offset), then adds its own position above: positive = down, negative = up.",de:"Die KI-Leiste folgt der Hauptleiste (Breite, Höhe, vertikaler Versatz) und addiert dann ihre eigene Position: positiv = nach unten, negativ = nach oben."}, f_sbGlass:{ar:"شريط بحث شفاف (زجاجي) على الكمبيوتر",en:"Transparent (glass) search bar on desktop",de:"Transparente (Glas-)Suchleiste am Computer"}, f_sbGlassM:{ar:"شريط بحث شفاف (زجاجي) على الهاتف",en:"Transparent (glass) search bar on phones",de:"Transparente (Glas-)Suchleiste am Handy"}, f_sbGlassHint:{ar:"يظهر الشريط زجاجياً فوق صورة الخلفية مع إبقاء الحقول بإطار صلب واضح للقراءة.",en:"The bar turns to glass over the background photo while the fields keep a solid, readable frame.",de:"Die Leiste wird über dem Hintergrundfoto glasig, die Felder behalten einen festen, lesbaren Rahmen."}, f_sbW:{ar:"أقصى عرض (px)",en:"Maximum width (px)",de:"Maximale Breite (px)"}, f_sbH:{ar:"ارتفاع الحقول (px)",en:"Field height (px)",de:"Feldhöhe (px)"},
 f_statsOn:{ar:"إظهار سطر الإحصائيات",en:"Show the stats line",de:"Statistikzeile anzeigen"}, f_realCount:{ar:"استخدام العدد الحقيقي للإعلانات",en:"Use the real listing count",de:"Echte Anzeigenzahl verwenden"},
 f_areasNum:{ar:"رقم عدد المناطق",en:"Areas number",de:"Anzahl Gebiete"}, f_listNum:{ar:"رقم عدد الإعلانات",en:"Listings number",de:"Anzahl Anzeigen"}, f_stats1:{ar:"العبارة الأولى",en:"First phrase",de:"Erste Phrase"}, f_stats2:{ar:"العبارة الثانية",en:"Second phrase",de:"Zweite Phrase"},
 f_adsOn:{ar:"إظهار صف المربعات تحت شريط البحث",en:"Show the ad row under the search bar",de:"Werbereihe unter der Suchleiste zeigen"}, f_adsTitle:{ar:"عنوان الصف",en:"Row title",de:"Titel der Reihe"}, f_adsSponsored:{ar:"كلمة «إعلان مدفوع»",en:"“Sponsored” word",de:"Wort „Gesponsert“"},
 f_adsTitleOn:{ar:"إظهار عنوان الصف",en:"Show the row title",de:"Titel der Reihe zeigen"}, f_adsSponsoredOn:{ar:"إظهار كلمة «إعلان مدفوع» (تظهر فقط مع مربع مدفوع)",en:"Show the “Sponsored” word (only when a paid square is present)",de:"Wort „Gesponsert“ zeigen (nur bei bezahlter Kachel)"},
 f_adSize:{ar:"حجم المربع (px)",en:"Square size (px)",de:"Kachelgröße (px)"}, f_adGap:{ar:"موضع الصف رأسياً",en:"Row vertical position",de:"Vertikale Position der Reihe"}, f_adGlide:{ar:"ثوانٍ لكل مربع",en:"Seconds per square",de:"Sekunden pro Kachel"}, f_adGlideAlways:{ar:"تحريك دائم حتى لو اتّسعت المربّعات كلها",en:"Always glide, even when all squares fit",de:"Immer rotieren, auch wenn alle Kacheln passen"},
 go_ads:{ar:"كل إعدادات المربعات والإعلانات",en:"All ad square settings",de:"Alle Kachel-Einstellungen"}, go_banners:{ar:"إدارة البانرات",en:"Manage banners",de:"Banner verwalten"}, go_featured:{ar:"إدارة المميز والمكافأة",en:"Manage featured and the reward",de:"Hervorhebungen und Belohnung verwalten"},
 bannersHint:{ar:"البانرات الثلاثة ومحتواها تُدار في صفحة البانرات. هنا فقط تُظهر أو تُخفي شريط البانرات من الصفحة الرئيسية.",en:"The three banners and their content live on the Banners page. Here you only show or hide the banner strip on the homepage.",de:"Die drei Banner werden auf der Banner-Seite verwaltet. Hier nur Ein-/Ausblenden auf der Startseite."},
 f_eyebrow:{ar:"السطر الصغير فوق العنوان",en:"Small line above the title",de:"Kleine Zeile über dem Titel"}, f_h:{ar:"العنوان",en:"Title",de:"Titel"}, f_sub:{ar:"الوصف",en:"Description",de:"Beschreibung"},
 f_credit:{ar:"إظهار سطر مصدر الصور",en:"Show the photo credit line",de:"Fotonachweis anzeigen"}, card:{ar:"البطاقة",en:"Card",de:"Karte"}, f_cardOn:{ar:"إظهار البطاقة",en:"Show the card",de:"Karte anzeigen"},
 f_cardT:{ar:"عنوان البطاقة",en:"Card title",de:"Kartentitel"}, f_cardS:{ar:"السطر الثاني",en:"Second line",de:"Zweite Zeile"}, f_gov:{ar:"المحافظة التي تُفتح عند الضغط",en:"Governorate opened on click",de:"Gouvernement beim Klick"}, f_img:{ar:"الصورة",en:"Photo",de:"Foto"},
 f_p:{ar:"النص",en:"Text",de:"Text"}, point:{ar:"النقطة",en:"Point",de:"Punkt"}, f_map:{ar:"إظهار خريطة سوريا بجانب القائمة",en:"Show the Syria map beside the list",de:"Syrien-Karte neben der Liste zeigen"},
 f_b:{ar:"العبارة",en:"Phrase",de:"Phrase"}, f_btn:{ar:"نص الزر",en:"Button text",de:"Button-Text"}, bandHint:{ar:"يظهر هذا الشريط للزوار غير المسجّلين فقط.",en:"This band shows to visitors who are not logged in.",de:"Dieses Band sehen nur nicht angemeldete Besucher."},
 tickerHint:{ar:"يظهر فقط عندما تتوفر أسعار كافية (٤ مناطق على الأقل بثلاثة إعلانات فأكثر).",en:"Shows only when enough prices exist (at least 4 areas with 3+ listings).",de:"Erscheint nur bei genug Preisen (mind. 4 Gebiete mit 3+ Anzeigen)."},
 devOnlyHint:{ar:"تظهر هنا خيارات الجهاز المختار في الأعلى فقط؛ بدّل إلى الجوال لترى خياراته.",en:"Only the options for the device chosen above are shown; switch to Phone to see its options.",de:"Nur die Optionen des oben gewählten Geräts werden gezeigt; auf Handy umschalten für dessen Optionen."},
 f_openingApp:{ar:"مشهد الافتتاح في التطبيق المثبّت (الشعار يدور عند فتح التطبيق)",en:"Opening scene in the installed app (the logo turns when the app opens)",de:"Eröffnungsszene in der installierten App (das Logo dreht sich beim Öffnen)"},
 f_opening:{ar:"مشهد الافتتاح (كلمة بلكون تصعد ثم يهبط الرأس)",en:"Opening scene (the word rises, then the header drops in)",de:"Eröffnungsszene (Wort steigt, Kopfzeile fällt ein)"}, f_openingM:{ar:"مشهد الافتتاح على الجوال",en:"Opening scene on phones",de:"Eröffnungsszene am Handy"}, liveNow:{ar:"المنشور الآن على الموقع",en:"Live on the site now",de:"Jetzt auf der Seite"}, op_on:{ar:"مفعّل",en:"On",de:"An"}, op_off:{ar:"معطّل",en:"Off",de:"Aus"}, f_cursor:{ar:"نقطة المؤشر الذهبية (كمبيوتر)",en:"Gold cursor dot (desktop)",de:"Goldener Cursorpunkt (Desktop)"},
 f_phMode:{ar:"العنوان على الجوال",en:"Headline on the phone",de:"Überschrift am Handy"}, f_h1Delay:{ar:"تأخير ظهور العنوان (ثانية)",en:"Headline delay (seconds)",de:"Verzögerung der Überschrift (Sek.)"}, f_h1DelayHint:{ar:"يُحسب بعد ارتفاع كلمة الافتتاح. 0 = مع الشريط مباشرة.",en:"Counted after the opening word lifts. 0 = together with the bar.",de:"Nach dem Eröffnungswort gezählt. 0 = sofort."}, f_h1DelayM:{ar:"تأخير ظهور العنوان على الجوال (ثانية)",en:"Headline delay on the phone (seconds)",de:"Verzögerung am Handy (Sek.)"}, f_h1DelayMHint:{ar:"اتركه فارغاً ليتبع الخيار أعلاه (ينتظر انتهاء الرسم). اكتب رقماً ليظهر العنوان بعد هذا الوقت من فتح الصفحة مهما كان حال الرسم.",en:"Leave empty to follow the option above (waits for the drawing). Enter a number and the headline comes that many seconds after the page opens, drawing or not.",de:"Leer: folgt der Option oben. Zahl: Überschrift nach so vielen Sekunden."}, auto:{ar:"تلقائي",en:"auto",de:"auto"}, ph_after:{ar:"يدخل بعد انتهاء الرسم ويدفعه جانباً",en:"Enters after the drawing rests and pushes it aside",de:"Kommt nach der Zeichnung und schiebt sie beiseite"}, ph_now:{ar:"يظهر مباشرة فوق الرسم",en:"Shows immediately over the drawing",de:"Sofort über der Zeichnung"},
 f_secPad:{ar:"المسافة بين الأقسام (px)",en:"Space between sections (px)",de:"Abstand zwischen Abschnitten (px)"},
 g_logo:{ar:"الشعار",en:"Logo",de:"Logo"}, g_pwa:{ar:"التطبيق على الهاتف",en:"Phone app",de:"Handy-App"}, f_pwaBanner:{ar:"إظهار شريط «ثبّت التطبيق» على الهاتف",en:"Show the install-app bar on phones",de:"Leiste 'App installieren' auf Handys zeigen"}, f_pwaDays:{ar:"إعادة إظهاره بعد (أيام)",en:"Show again after (days)",de:"Erneut zeigen nach (Tagen)"}, f_logoVar:{ar:"شكل الشعار في الترويسة والقائمة",en:"Logo in the header and menu",de:"Logo in Kopfzeile und Menü"}, lv_full:{ar:"الرمز + بلكون + BALKOUN",en:"Mark + بلكون + BALKOUN",de:"Zeichen + بلكون + BALKOUN"}, lv_mw:{ar:"الرمز + بلكون",en:"Mark + بلكون",de:"Zeichen + بلكون"}, lv_word:{ar:"الاسم فقط",en:"Name only",de:"Nur der Name"}, f_logoH:{ar:"ارتفاع الرمز (px)",en:"Mark height (px)",de:"Höhe des Zeichens (px)"}, g_motion:{ar:"الحركة",en:"Motion",de:"Bewegung"}, g_spacing:{ar:"المسافات",en:"Spacing",de:"Abstände"},
 upload:{ar:"رفع ملف…",en:"Upload…",de:"Hochladen…"}, uploading:{ar:"جارٍ الرفع…",en:"Uploading…",de:"Lädt hoch…"}, clearImg:{ar:"الافتراضية",en:"Default",de:"Standard"},
 previewNote:{ar:"المعاينة هي الصفحة الحقيقية بإعداداتك غير المحفوظة. لا تُسجَّل زياراتها في الإحصائيات.",en:"The preview is the real page with your unsaved settings. Its visits are not counted in analytics.",de:"Die Vorschau ist die echte Seite mit ungespeicherten Einstellungen. Ihre Aufrufe zählen nicht."},
 row:{ar:"إعدادات الصف",en:"Row settings",de:"Reihe"}, look:{ar:"شكل المربع",en:"Square design",de:"Kachel-Design"}, perf:{ar:"الأداء",en:"Performance",de:"Leistung"},
 squares:{ar:"المربعات",en:"The squares",de:"Die Kacheln"}, adNew:{ar:"مربع جديد",en:"New square",de:"Neue Kachel"}, addSquare:{ar:"+ إضافة مربع",en:"+ Add a square",de:"+ Kachel hinzufügen"}, f_adMax:{ar:"الحد الأقصى للمربّعات",en:"Maximum squares",de:"Maximale Kacheln"},
 delSquare:{ar:"حذف هذا المربع",en:"Delete this square",de:"Diese Kachel löschen"}, unsaved:{ar:"غير محفوظ",en:"unsaved",de:"ungespeichert"},
 adMedia:{ar:"الوسائط",en:"Media",de:"Medien"}, adSchedule:{ar:"الجدولة",en:"Schedule",de:"Zeitplan"}, adTexts:{ar:"النصوص",en:"Texts",de:"Texte"}, adInfo:{ar:"الأساسيات",en:"Basics",de:"Grundlagen"},
 adClearMedia:{ar:"إزالة الوسائط",en:"Remove media",de:"Medien entfernen"}, adSaveHint:{ar:"يُحفظ المربع مع زر «حفظ التغييرات» في الأعلى. المعاينة تعرضه فوراً.",en:"The square is saved with the “Save changes” button at the top. The preview shows it right away.",de:"Die Kachel wird mit „Änderungen speichern“ oben gespeichert. Die Vorschau zeigt sie sofort."},
 adMoveHint:{ar:"الأسهم تغيّر ترتيب المربعات فوراً (بعد الحفظ للمربع الجديد).",en:"The arrows reorder the squares immediately (a new square must be saved first).",de:"Die Pfeile ändern die Reihenfolge sofort (neue Kachel zuerst speichern)."},
 strip:{ar:"شريط البانرات في الصفحة",en:"Banner strip on the page",de:"Bannerleiste auf der Seite"}, banner:{ar:"بانر",en:"Banner",de:"Banner"},
 bSlot:{ar:"مكان الشريط",en:"Where the strip sits",de:"Position der Leiste"}, bSlotFlow:{ar:"بين أقسام الصفحة (حسب الترتيب بالأسهم)",en:"Between the page sections (ordered with the arrows)",de:"Zwischen den Abschnitten (Reihenfolge per Pfeile)"}, bSlotTop:{ar:"أعلى الصفحة، فوق العنوان الرئيسي",en:"Top of the page, above the headline",de:"Ganz oben, über der Überschrift"},
 bItems:{ar:"الصور والفيديوهات (تتبدّل بالتناوب)",en:"Photos and videos (rotate in turn)",de:"Fotos und Videos (wechseln ab)"}, bItemLink:{ar:"رابط هذه الصورة",en:"Link for this item",de:"Link für dieses Element"},
 bSize:{ar:"الحجم",en:"Size",de:"Größe"}, bSizeM:{ar:"الحجم على الجوال",en:"Size on the phone",de:"Größe am Handy"}, bFull:{ar:"بعرض الشاشة",en:"Full width",de:"Volle Breite"}, bCustom:{ar:"مخصص",en:"Custom",de:"Eigene Größe"},
 bPos:{ar:"الموضع",en:"Position",de:"Position"}, bHPos:{ar:"الموضع الأفقي (%)",en:"Horizontal position (%)",de:"Horizontale Position (%)"}, bVOff:{ar:"الإزاحة الرأسية (px)",en:"Vertical offset (px)",de:"Vertikaler Versatz (px)"},
 bRot:{ar:"التناوب والحركة",en:"Rotation and motion",de:"Wechsel und Bewegung"}, bText:{ar:"نص فوق البانر",en:"Text over the banner",de:"Text über dem Banner"}, bLink:{ar:"الرابط الافتراضي عند الضغط",en:"Default link on click",de:"Standard-Link beim Klick"},
 stripHint:{ar:"يظهر شريط البانرات بين أقسام الصفحة الرئيسية؛ موضعه بينها يُضبط بالأسهم في استوديو الصفحة الرئيسية.",en:"The banner strip sits between the homepage sections; its place among them is set with the arrows in the homepage studio.",de:"Die Bannerleiste liegt zwischen den Startseiten-Abschnitten; ihre Position wird im Startseiten-Studio festgelegt."},
 goHome:{ar:"استوديو الصفحة الرئيسية",en:"Homepage studio",de:"Startseiten-Studio"}, bEmptyHint:{ar:"ارفع صورة أو فيديو ليظهر البانر في المعاينة.",en:"Upload a photo or video and the banner appears in the preview.",de:"Foto oder Video hochladen, dann erscheint das Banner in der Vorschau."},
 rsServer:{ar:"البحث من الخادم",en:"Server-side search",de:"Serverseitige Suche"},
 rsServerHint:{ar:"عند التشغيل لا يحمّل الزائر كل الإعلانات دفعة واحدة: البحث والخريطة والعدّادات تأتي من الخادم صفحة بصفحة، فيبقى الموقع سريعاً مهما زادت الإعلانات. عند الإيقاف يعود الموقع للطريقة القديمة فوراً.",en:"On: visitors no longer download every listing at once; search, map and counts come from the server page by page, so the site stays fast as it grows. Off: back to the old way at once.",de:"An: Besucher laden nicht mehr alle Anzeigen auf einmal; Suche, Karte und Zahlen kommen seitenweise vom Server. Aus: sofort zurück zur alten Methode."},
 rsMapDef:{ar:"إظهار الخريطة بجانب النتائج على الكمبيوتر (افتراضياً)",en:"Show the map beside the results on desktop (by default)",de:"Karte neben den Ergebnissen am Desktop (Standard)"},
 rsMarket:{ar:"إظهار متوسط سعر المتر تحت عنوان النتائج",en:"Show the average price per m² under the results title",de:"Ø Preis pro m² unter dem Ergebnistitel zeigen"},
 rsHint:{ar:"الزائر يستطيع إخفاء الخريطة أو إظهارها بنفسه؛ يُحفظ اختياره في جهازه.",en:"Visitors can hide or show the map themselves; the choice is remembered on their device.",de:"Besucher können die Karte selbst ein- oder ausblenden; die Wahl wird im Gerät gespeichert."},
 welcome:{ar:"رسالة الترحيب",en:"Welcome message",de:"Willkommensnachricht"},
 watermark:{ar:"العلامة المائية والحماية",en:"Watermark and protection",de:"Wasserzeichen und Schutz"}, wmHint:{ar:"يُطبع شعار بلكون داخل صور الإعلانات وصور الفيديو عند رفعها، فيبقى حتى لو حُفظت الصورة. الصور المرفوعة قبل التشغيل لا تتغيّر.",en:"The Balkoun mark is stamped into listing photos and video posters at upload, so it stays even if the image is saved. Photos uploaded before this was on are not changed.",de:"Das Balkoun-Zeichen wird beim Hochladen in Anzeigenfotos und Videoposter gestempelt und bleibt auch beim Speichern erhalten. Früher hochgeladene Fotos ändern sich nicht."},
 wmOn:{ar:"طباعة الشعار في الصور عند الرفع",en:"Stamp the mark into photos at upload",de:"Zeichen beim Hochladen in Fotos stempeln"}, wmPos:{ar:"موضع الشعار",en:"Mark position",de:"Position des Zeichens"}, wm_br:{ar:"أسفل اليمين",en:"Bottom right",de:"Unten rechts"}, wm_bl:{ar:"أسفل اليسار",en:"Bottom left",de:"Unten links"}, wm_tr:{ar:"أعلى اليمين",en:"Top right",de:"Oben rechts"}, wm_tl:{ar:"أعلى اليسار",en:"Top left",de:"Oben links"}, wm_c:{ar:"في المنتصف (BALKOUN.COM)",en:"Centre (BALKOUN.COM)",de:"Mitte (BALKOUN.COM)"},
 wmSize:{ar:"حجم الشعار (% من الصورة)",en:"Mark size (% of the photo)",de:"Größe (% des Fotos)"}, wmOp:{ar:"شفافية الشعار",en:"Mark opacity",de:"Deckkraft"}, wmVideoH:{ar:"الفيديو",en:"Video",de:"Video"}, wmVideo:{ar:"إظهار الشعار فوق مشغّل الفيديو",en:"Show the mark over the video player",de:"Zeichen über dem Videoplayer zeigen"},
 wmLockH:{ar:"حماية الوسائط",en:"Media protection",de:"Medienschutz"}, wmLock:{ar:"منع الحفظ بالزر الأيمن والسحب والضغط المطوّل",en:"Block right-click, drag and long-press saving",de:"Speichern per Rechtsklick, Ziehen und langem Drücken blockieren"}, wmLockHint:{ar:"يصعّب الحفظ ولا يمنعه تماماً: لقطة الشاشة تبقى ممكنة، لذلك الحماية الحقيقية هي الشعار المطبوع.",en:"Makes saving harder but cannot prevent it: a screenshot is always possible, so the stamped mark is the real protection.",de:"Erschwert das Speichern, verhindert es aber nicht: ein Screenshot bleibt möglich, der echte Schutz ist das gestempelte Zeichen."}, wlOn:{ar:"إرسال رسالة ترحيب لكل عضو جديد",en:"Send a welcome message to every new member",de:"Jedem neuen Mitglied eine Willkommensnachricht senden"}, wlHint:{ar:"تظهر في جرس الإشعارات بعد إنشاء الحساب مباشرة، بلغة الزائر نفسها. اتركي الحقول فارغة لاستخدام النص الافتراضي.",en:"Shows in the notification bell right after sign-up, in the visitor's own language. Leave the fields empty to use the default text.",de:"Erscheint direkt nach der Registrierung in der Glocke, in der Sprache des Besuchers. Leer lassen für den Standardtext."}, wlTitle:{ar:"العنوان",en:"Title",de:"Titel"}, wlBody:{ar:"النص",en:"Text",de:"Text"},
 cards:{ar:"بطاقات النتائج",en:"Result cards",de:"Ergebniskarten"}, badges:{ar:"الشارات",en:"Badges",de:"Abzeichen"}, results:{ar:"صفحة النتائج",en:"Results page",de:"Ergebnisseite"}, nav:{ar:"الرأس والقائمة",en:"Header and menu",de:"Kopfzeile und Menü"},
 cardW:{ar:"أصغر عرض للبطاقة (px)",en:"Minimum card width (px)",de:"Mindestbreite der Karte (px)"}, cardHint:{ar:"كلما صغُر الرقم زاد عدد البطاقات في الصف.",en:"The smaller the number, the more cards fit in a row.",de:"Je kleiner die Zahl, desto mehr Karten pro Reihe."},
 social:{ar:"حسابات التواصل",en:"Social accounts",de:"Soziale Konten"}, numbers:{ar:"أرقام التواصل",en:"Contact numbers",de:"Kontaktnummern"},
 contactHint:{ar:"تظهر في صفحة «تواصل معنا» (المعاينة) وفي أزرار الاتصال عبر الموقع. يظهر الحساب فقط عندما يُملأ الرابط والاسم معاً.",en:"Shown on the “Contact us” page (the preview) and in the contact buttons across the site. An account appears only when both its link and name are filled.",de:"Erscheint auf der Kontaktseite (Vorschau) und in den Kontakt-Buttons. Ein Konto erscheint nur mit Link und Name."}
};
var HS_SEL={popular:"#popularSec",about:"#aboutSec",hero_text:".hero h1",hero_bg:".hero-outer",hero_search:".sbar",hero_stats:".hnote",ads:".adsec",feat:"#featSec",banners:".topbanner-wrap",ticker:".mkt",projects:"#projectsSec",wanted:"#wantedSec",colls:"#collsSec",types:"#typesSec",trust:"#trustSec",expl:"#explSec",band:"#bandSec",guides:"#guidesSec",page:".hero-outer",
  row:".adsec",look:".adsec",perf:".adsec",strip:".topbanner-wrap",cards:".res",badges:".res",results:".rs-head",nav:"header",social:".changrid",numbers:".changrid"};
var HS_EYE={ads:"x:ads_row_enabled"};
// a section's texts that can be typed over in the preview: [selector inside the section, field] → x:<section>_<field>_<lang>
var HS_TEXTS=(function(){ var e3=[[".eyebrow","eyebrow"],["h2","h"],[".sub","sub"]], e2=[[".eyebrow","eyebrow"],["h2","h"]];
  return {feat:e3,popular:e3,colls:e3,expl:e3,guides:e3,wanted:e3,projects:e3,types:e2,about:e2,trust:e2.concat([["p.lead","p"]]),band:e2.concat([[".band-tx>p","p"]])} })();
var HS_ICO_BOTH='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="13" height="10" rx="1.3"/><path d="M5.5 19h6"/><rect x="17" y="8" width="5" height="11" rx="1.2"/></svg>';
var HS_ICO_DOTS='<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></g></svg>';
function hsSecIcons(){ return {ads:AICO.ads,feat:AICO.star,banners:AICO.banner,ticker:AICO.chart,projects:AICO.building,wanted:AICO.search,popular:AICO.eye,about:AICO.globe,colls:ICON_GRID,types:AICO.listings,trust:AICO.shield,expl:AICO.map,band:AICO.users,guides:AICO.star} }
function hsSecOn(k){ var m=hsMerged(), key=HS_EYE[k]||("x:home_"+k+"_on"), p=hsParts(key), v=p.col?m.site[p.name]:m.extras[p.name]; return v==null||v===""?true:(v!==false&&v!=="false") }
function hsFrames(){ return ["#hsFrame","#hsFrame2"].map(function(id){ return $(id) }).filter(function(f){ return f && f.contentWindow && f.getAttribute("src") }) }
function hsPostAll(msg){ hsFrames().forEach(function(f){ try{ f.contentWindow.postMessage(msg,location.origin) }catch(e){} }) }
// tell the preview which parts it shows (selector → section, with the section's name) and which one is picked
function hsSendMap(){ var keys=[]; $$("#hsOutline [data-hssel]").forEach(function(el){ if(keys.indexOf(el.dataset.hssel)<0) keys.push(el.dataset.hssel) });
  var map=keys.map(function(k){ var sel=HS_SEL[k]||(k.indexOf("ad:")===0?".adsec":k.indexOf("b:")===0?".topbanner-wrap":null), it=$('#hsOutline [data-hssel="'+k+'"] .hs-name'); var own=/^(ad|b):/.test(k)&&it; return sel?{s:sel,k:k,l:own?((it.childNodes[0]&&it.childNodes[0].textContent.trim())||it.textContent.trim()):hsT(k)}:null }).filter(Boolean);
  hsPostAll({type:"bk-preview-map",map:map,sel:HS.sel,texts:HS.page==="home"?HS_TEXTS:{}}) }
var HS_VARKEYS=/^(sk_|h1_|sbar_|hero_gap|ad_carousel_gap|ad_square_size|hero_title_size_m|sec_pad|hero_max_height|card_min_width)/;
var HS_ICO_UNDO='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
var HS_ICO_GRIP='<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></g></svg>', HS_ICO_BACK='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
var HS_ICO_EYEOFF='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 10.6a3 3 0 0 0 4.2 4.2M9.9 5.2A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.6 2 12 2 12s3.5 6 10 6c1.4 0 2.6-.3 3.7-.7"/></svg>';
function hsParts(key){ return {col:key.indexOf("c:")===0,name:key.slice(2)} }
function hsBase(key){ var p=hsParts(key); if(p.col){ var v=SITE[p.name]; return v==null?"":v } return SX(p.name,"") }
function hsSet(key,val){ var p=hsParts(key); (p.col?HS.draft.site:HS.draft.extras)[p.name]=val; hsDraftQueue(); hsDirtyUI() }
// draft sync (2026-10-17): «pending» → «saving» → «saved»; «fail» retries. Ad-square drafts stay local until «نشر».
function hsAdDirty(){ return Object.keys(HS.adDraft||{}).length>0 || !!HS.adNew }
function hsDraftEmpty(){ return !Object.keys(HS.draft.site).length && !Object.keys(HS.draft.extras).length }
function hsDraftQueue(){ if(!HS._draftCC) return; HS._draftState="pending"; clearTimeout(HS._draftT); HS._draftT=setTimeout(hsDraftFlush,1200) }
function hsDraftFlush(){ clearTimeout(HS._draftT); if(HS._draftState!=="pending" && HS._draftState!=="fail") return HS._draftP||Promise.resolve();
  var cc=HS._draftCC; if(!cc||!ADM.token) return Promise.resolve(); HS._draftState="saving"; hsDirtyUI();
  var p=rpc("bk_admin_draft_put",{p_token:ADM.token,p_country:cc,p_draft:{site:HS.draft.site,extras:HS.draft.extras}}).then(function(){ if(HS._draftState==="saving") HS._draftState=hsDraftEmpty()?"clean":"saved" })
    .catch(function(){ if(HS._draftState==="saving"){ HS._draftState="fail"; clearTimeout(HS._draftT); HS._draftT=setTimeout(hsDraftFlush,6000) } })
    .then(function(){ if(HS._draftP===p) HS._draftP=null; hsDirtyUI() });
  HS._draftP=p; return p }
// a short name for a publish, from the sections its keys belong to
function hsPublishLabel(patch){ var names=[], add=function(n){ if(n && names.indexOf(n)<0) names.push(n) }, keys=Object.keys(patch).filter(function(k){ return k!=="extras" }).concat(Object.keys(patch.extras||{}).map(function(k){ return "x:"+k }));
  keys.forEach(function(k){ var n=k.replace(/^x:/,"");
    if(n==="home_order") return add(hsT("lblOrder"));
    var m=n.match(/^home_([a-z]+)_on$/); if(m) return add(hsT(m[1]));
    if(/^(hero|h1_|brand_flip)/.test(n)) return add(hsT(/^hero_bg|^hero_max/.test(n)?"hero_bg":"hero_text"));
    if(/^(sbar_|ai_bar)/.test(n)) return add(hsT("hero_search")); if(/^stats/.test(n)) return add(hsT("hero_stats")); if(/^sk_/.test(n)) return add(hsT("hero_bg"));
    if(/^banner/.test(n)) return add(hsT("banners")); if(/^(ad_|ads_)/.test(n)) return add(hsT("ads"));
    if(/^(fb|ig|yt|tiktok)_/.test(n)) return add(hsT("social")); if(/^(wa_number|phone_number|email_address)$/.test(n)) return add(hsT("numbers"));
    var sec=n.match(/^([a-z]+)_/); if(sec && HS_T[sec[1]]) return add(hsT(sec[1])); add(hsT("page")) });
  var lbl=names.slice(0,3).join("، ")+(names.length>3?" "+hsT("lblMore").replace("{n}",names.length-3):""); return HS._restoreLbl?HS._restoreLbl+(lbl?" · "+lbl:""):lbl }
// the keys the editor itself writes (collected from its own fields), so restoring a version never touches settings
// that live elsewhere (exchange rate, general settings, legal pages…)
function hsEditorKeys(){ if(HS._edKeys) return HS._edKeys; var keys={}, save={page:HS.page,sel:HS.sel,device:HS.device,lang:HS.lang};
  ["home","design","contact","banners"].forEach(function(pg){ HS.page=pg; var sels=[]; String(hsOutlineHtml()).replace(/data-hssel="([^"]+)"/g,function(_,k){ if(sels.indexOf(k)<0) sels.push(k) });
    sels.forEach(function(sl){ HS.sel=sl; ["desk","phone"].forEach(function(dv){ HS.device=dv; ["ar","en","de"].forEach(function(lg){ HS.lang=lg; try{ String(hsInspectorHtml()).replace(/data-hsk="([^"]+)"/g,function(_,k){ keys[k]=1 }) }catch(e){} }) }) }) });
  HS.page=save.page; HS.sel=save.sel; HS.device=save.device; HS.lang=save.lang;
  ["x:home_order","c:banners_config","x:hero_bg_prev","x:hero_bg_prev_m","x:ads_row_enabled"].forEach(function(k){ keys[k]=1 });
  HOME_SECS.forEach(function(k){ keys["x:home_"+k+"_on"]=1 });
  ["ar","en","de"].forEach(function(lg){ Object.keys(HS_TEXTS).forEach(function(k){ HS_TEXTS[k].forEach(function(f){ keys["x:"+k+"_"+f[1]+"_"+lg]=1 }) }) });
  return HS._edKeys=keys }
// a stored version as a draft against what is live: only the editor's keys, only where they differ
function hsDraftFromSnapshot(snap){ var keys=hsEditorKeys(), site={}, extras={}, liveEx=SITE.extras; if(typeof liveEx==="string"){ try{ liveEx=JSON.parse(liveEx) }catch(e){ liveEx={} } } liveEx=liveEx||{};
  var snapEx=snap.extras||{}; if(typeof snapEx==="string"){ try{ snapEx=JSON.parse(snapEx) }catch(e){ snapEx={} } }
  var same=function(a,b){ return JSON.stringify(a==null?null:a)===JSON.stringify(b==null?null:b) };
  Object.keys(keys).forEach(function(k){ var p=hsParts(k);
    if(p.col){ if(!(p.name in snap)) return; var a=snap[p.name], b=SITE[p.name]; if(same(a,b)) return; if(a==null){ if(typeof b==="string") site[p.name]=""; return } site[p.name]=a }
    else { var x=snapEx[p.name], y=liveEx[p.name]; if(same(x,y)) return; extras[p.name]=(x==null?null:x) } });
  return {site:site,extras:extras} }
function hsDirty(){ return Object.keys(HS.draft.site).length+Object.keys(HS.draft.extras).length+Object.keys(HS.adDraft).length>0 || !!HS.adNew }
function hsAdBase(id){ return (ADM.adSlots||[]).filter(function(a){ return String(a.id)===String(id) })[0] }
function hsAdRow(id){ if(id==="new") return HS.adNew; var b=hsAdBase(id); return b ? Object.assign({},b,HS.adDraft[id]||{}) : null }
function hsAdSet(id,field,val){ if(id==="new"){ if(!HS.adNew) HS.adNew={id:"new",enabled:true}; HS.adNew[field]=val } else { (HS.adDraft[id]=HS.adDraft[id]||{})[field]=val } hsDirtyUI() }
function hsAdList(){ var rows=(ADM.adSlots||[]).map(function(a){ return Object.assign({},a,HS.adDraft[a.id]||{}) }); if(HS.adNew) rows.push(Object.assign({id:"new",position:rows.length+1},HS.adNew)); return rows }
function hsAdMode(a){ return a._mode||(a.linked_listing_id?"linked":a.video_embed_url?"video_embed":"upload") }
function hsAdName(a,i){ var lst=a.linked_listing_id?admListingById(a.linked_listing_id):null; if(a.linked_listing_id&&!lst) admListingsEnsure([a.linked_listing_id],function(){ try{ hsRenderOutline() }catch(e){} }); return a.label||a.sponsor_name||(lst&&lst.ref)||(a.linked_listing_id?"BK "+a.linked_listing_id:"")||(a.id==="new"?hsT("adNew"):"#"+(i+1)) }
function hsAdPayload(a){
  var mode=hsAdMode(a), p={p_token:ADM.token,p_country:COUNTRY,p_id:a.id==="new"?null:+a.id,p_position:null,p_enabled:a.enabled!==false,p_label:a.label||"",p_image_url:null,p_link_url:null,p_media_type:"image",p_linked_listing_id:null,p_image_urls:[],p_video_embed_url:null,
    p_sponsor_name:a.sponsor_name||null,p_overlay_top:a.overlay_top||null,p_overlay_bottom:a.overlay_bottom||null,p_starts_at:a.starts_at||null,p_expires_at:a.expires_at||null};
  if(mode==="linked"){ if(!a.linked_listing_id) throw new Error(t("adPickListingL")); p.p_linked_listing_id=+a.linked_listing_id }
  else if(mode==="video_embed"){ if(!a.video_embed_url || !videoEmbedInfo(a.video_embed_url)) throw new Error(t("adInvalidVideoUrl")); p.p_video_embed_url=a.video_embed_url; p.p_link_url=a.link_url||null }
  else { p.p_image_url=a.image_url||null; p.p_image_urls=a.image_urls||[]; p.p_link_url=a.link_url||null; p.p_media_type=a.media_type||"image" }
  return p }
function hsBDraft(){ if(!HS.bDraft){ var live=JSON.parse(JSON.stringify(bannersConfig())), src=HS.draft.site.banners_config, d=null; if(src){ try{ d=typeof src==="string"?JSON.parse(src):src }catch(e){ d=null } } HS.bDraft=Array.isArray(d)?d:JSON.parse(JSON.stringify(live)); HS.bBefore=live } return HS.bDraft }
function hsBSet(i,field,val){ var cfg=hsBDraft()[i]; if(val===null||val===undefined) delete cfg[field]; else cfg[field]=val; HS.draft.site.banners_config=JSON.stringify(HS.bDraft); hsDraftQueue(); hsDirtyUI() }
function hsMerged(){ var ex=SITE.extras; if(typeof ex==="string"){ try{ ex=JSON.parse(ex) }catch(e){ ex={} } } ex=Object.assign({},ex||{},HS.draft.extras); Object.keys(ex).forEach(function(k){ if(ex[k]===null||ex[k]===""||ex[k]===undefined) delete ex[k] }); var site={}; Object.keys(SITE).forEach(function(k){ if(k!=="extras") site[k]=SITE[k] }); Object.assign(site,HS.draft.site); return {site:site,extras:ex} }
function hsOrder(ex){ var o=ex.home_order; if(typeof o==="string"){ try{ o=JSON.parse(o) }catch(e){ o=null } } var r=Array.isArray(o)?o.filter(function(k){ return HOME_SECS.indexOf(k)>-1 }):[]; HOME_SECS.forEach(function(k,i){ if(r.indexOf(k)<0){ if(!i){ r.unshift(k); return } var p=r.indexOf(HOME_SECS[i-1]); r.splice(p<0?r.length:p+1,0,k) } }); return r }
function hsPush(rerender,delay){ clearTimeout(_hsPushT); _hsPushT=setTimeout(function(){ if(!hsFrames().length) return; var m=hsMerged(); var msg={type:"bk-preview",site:m.site,extras:m.extras,lang:hsLang(),rerender:!!rerender};
  if(HS.page==="ads" || Object.keys(HS.adDraft).length || HS.adNew) msg.adSlots=hsAdList();
  hsPostAll(msg) }, delay||0) }
function hsScrollTo(){ var sel=HS_SEL[HS.sel]||(HS.sel.indexOf("ad:")===0?".adsec":HS.sel.indexOf("b:")===0?".topbanner-wrap":null); hsSendMap(); if(!sel) return; hsPostAll({type:"bk-preview-scroll",sel:sel,top:hsMob()}) }
function fNum(label,key,min,max,step,ph,rer){ return '<div class="fl"><label>'+label+'</label>'+hsIn(key,"num",' min="'+min+'" max="'+max+'" step="'+(step||1)+'" placeholder="'+esc(String(ph==null?"":ph))+'"'+(rer?' data-hsr="1"':''),hsVal(key))+'</div>' }
// a field whose saved draft differs from what the site shows now says so under it (owner 2026-10-31: «مشهد الافتتاح على الجوال»
// read «مثل الكمبيوتر» — the draft of 30 Oct — while the site ran «معطّل»; publishing would have switched the phone intro on)
function hsDraftDiff(key){ var p=hsParts(key), d=p.col?HS.draft.site:HS.draft.extras; if(!Object.prototype.hasOwnProperty.call(d,p.name)) return null;
  var dv=d[p.name]==null?"":d[p.name], bv=hsBase(key); return String(dv)===String(bv) ? null : {draft:dv, live:bv} }
function hsLiveNote(txt){ return '<div class="hs-livenote" style="margin-top:6px;font-size:12.5px;line-height:1.5;color:#C4881F">'+hsT("liveNow")+': <b>'+txt+'</b></div>' }
function fSwitch(label,key,def,rer){ var v=hsVal(key); var on=v===""?def!==false:(v!==false&&v!=="false"); var df=hsDraftDiff(key), liveOn=df?(df.live===""?def!==false:(df.live!==false&&df.live!=="false")):null;
  return '<label class="hs-sw"><input type="checkbox" data-hsk="'+key+'" data-hst="bool"'+(on?' checked':'')+(rer?' data-hsr="1"':'')+'><span>'+label+'</span></label>'+(df&&liveOn!==on?hsLiveNote(hsT(liveOn?"op_on":"op_off")):"") }
function fSel(label,key,opts,def,rer){ var v=hsVal(key); if(v==="") v=def; var df=hsDraftDiff(key), lv=df?(df.live===""?def:df.live):null, lo=df?opts.filter(function(o){ return String(lv)===o[0] })[0]:null;
  return '<div class="fl"><label>'+label+'</label><select data-hsk="'+key+'" data-hst="str"'+(rer?' data-hsr="1"':'')+'>'+opts.map(function(o){ return '<option value="'+escOnce(o[0])+'"'+(String(v)===o[0]?' selected':'')+'>'+o[1]+'</option>' }).join("")+'</select>'+(df&&String(lv)!==String(v)?hsLiveNote(lo?lo[1]:esc(String(lv))):"")+'</div>' }
function fColor(label,key,def){ var v=hsVal(key)||def; return '<div class="fl"><label>'+label+'</label>'+hsIn(key,"color",' data-hsr="1"',v)+'</div>' }
function fUpload(label,key,folder,accept,fallback){ var v=hsVal(key), url=v||fallback||"", isV=/\.(mp4|webm|mov)(\?|$)/i.test(String(url)); var src=esc(safeUrl(unesc(String(url))));
  return '<div class="fl"><label>'+label+'</label><div class="hs-up">'+(src?(isV?'<video src="'+src+'" muted></video>':'<img src="'+src+'" alt="">'):'')+'<input type="file" accept="'+accept+'" data-hsup="'+key+'" data-hsfolder="'+folder+'">'+(v?'<button type="button" class="ab" data-hsclear="'+key+'" data-hsr="1">'+hsT("clearImg")+'</button>':'')+'</div><div class="hintx hs-upmsg"></div></div>' }
function fGrp(title){ return '<div class="fsub">'+title+'</div>' }
function aIn(field,type,val,attrs){ return '<input data-allow-autofill data-hsa="'+field+'" data-hst="'+type+'" type="'+(type==="num"?"number":type==="date"?"date":type==="color"?"color":"text")+'" value="'+escOnce(String(val==null?"":val))+'"'+(attrs||"")+'>' }
function aText(label,field,val,ph){ return '<div class="fl"><label>'+label+'</label>'+aIn(field,"str",val,' placeholder="'+esc(String(ph||""))+'"')+'</div>' }
function hsInspectorHtml(){
  var phone=HS.device==="phone", r = HS.page==="ads"?hsInspAds():HS.page==="banners"?hsInspBanners():HS.page==="design"?hsInspDesign():HS.page==="contact"?hsInspContact():hsInspHome();
  return '<h3><button type="button" class="hs-back" data-hsback title="'+hsT("back")+'" aria-label="'+hsT("back")+'">'+HS_ICO_BACK+'</button><span class="hs-ttl">'+r.title+'</span>'+(r.badge||'')+'<button type="button" class="hs-badge" data-hsdevtog title="'+hsT("editFor")+' '+hsT(phone?"phone":"desk")+' — '+hsT(phone?"desk":"phone")+'?">'+(phone?AICO.phone:AICO.desk)+' '+hsT(phone?"phone":"desk")+'</button></h3><div class="in">'+r.H.join("")+'</div>';
}
function hsInspAds(){
  var sd=HS.sel, H=[], title=hsT(sd);
  if(sd==="row"){
    H.push(fSwitch(hsT("f_adsOn"),"x:ads_row_enabled",true,true), fHint(hsT("textsHint")),
      fSwitch(hsT("f_adsTitleOn"),"x:ads_title_on",true,true), fText(hsT("f_adsTitle"),"x:ads_row_title",GX_T.adsH[hsLang()]),
      fSwitch(hsT("f_adsSponsoredOn"),"x:ads_sponsored_on",true,true), fText(hsT("f_adsSponsored"),"x:ads_sponsored",GX_T.sponsored[hsLang()]),
      fGrp(hsT("g_look")), fHint(hsT("dualHint")),
      fDual(hsT("f_adSize"),"c:ad_square_size","x:ad_square_size_m",90,260,5,true), fHint(GX("adSizeHint")),
      fSlider(hsT("f_adGap"),"c:ad_carousel_gap","x:ad_carousel_gap_m",-240,80,2,"px",0),
      '<div class="row">'+fNum(hsT("f_adGlide"),"x:ad_glide_seconds",1,15,0.5,3.5,true)+fNum(GX("xAdVideoMax"),"x:ad_video_max_mb",1,100,1,8)+'</div>',
      fSwitch(hsT("f_adGlideAlways"),"x:ad_glide_always",true,true),
      '<div class="row">'+fNum(hsT("f_adMax"),"x:ad_max_squares",1,40,1,15)+'</div>', fHint(GX("pmHint").replace("{m}",+hsVal("x:ad_max_squares")||15)));
  } else if(sd==="look"){
    H.push(fGrp(GX("adColorsSub")), '<div class="row">'+fColor(t("adTextColorL"),"c:ad_text_color","#ffffff")+fColor(t("adShadeColorL"),"c:ad_shade_color","#090e1a")+'</div>', fSlider(GX("adShadeOpL"),"x:ad_shade_opacity",null,0,100,5,"%",100,true), fHint(GX("adShadeOpHint")),
      fGrp(GX("adInfoSub")), fHint(hsT("dualHint")), fSwitch(GX("adShowPrice"),"x:ad_price_enabled",true,true), fSwitch(GX("adRotate"),"x:ad_rotate",false,true), fHint(GX("adRotateHint")), fSwitch(GX("adFeatRotate"),"x:ad_feat_rotate",true,true), fHint(GX("adFeatRotateHint")), fSwitch(GX("adNoPhoto"),"x:ad_allow_nophoto",false,true), fHint(GX("adNoPhotoHint")), fSwitch(t("adStyleIcons"),"c:ad_use_icons",true,true), fDual(t("adTextSizeL"),"c:ad_roominfo_size","x:ad_roominfo_size_m",7,20,1,true),
      fSwitch(t("showAdLocation"),"c:ad_location_enabled",true,true), fDual(t("adTextSizeL")+" — "+t("adLocationH"),"c:ad_location_size","x:ad_location_size_m",7,20,1,true),
      fGrp(GX("adTagSub")), fSwitch(t("showAdTag"),"c:ad_tag_enabled",true,true), fHint(hsT("textsHint")), fText(t("adTagTextL"),"c:ad_tag",t("adTag")), fDual(t("adTextSizeL")+" — "+GX("adTagSub"),"c:ad_tag_size","x:ad_tag_size_m",7,20,1,true));
  } else if(sd==="perf"){
    H.push('<div class="dash-top" style="margin-bottom:0">'+rangeTabs()+'</div>', fHint(GX("adsPerfHint")), ADM.an?adsPerfTable(ADM.an,true):'<div class="adashempty">'+t("loading")+'</div>');
  } else if(sd.indexOf("ad:")===0){
    var id=sd.slice(3), a=hsAdRow(id); if(!a){ HS.sel="row"; return hsInspAds() }
    var idx=hsAdList().findIndex(function(x){ return String(x.id)===String(id) }); title=hsAdName(a,idx); var mode=hsAdMode(a);
    var imgs=(a.image_urls&&a.image_urls.length)?a.image_urls:(a.image_url?[a.image_url]:[]);
    var lnk=a.linked_listing_id?admListingById(a.linked_listing_id):null;
    H.push(fHint(hsT("adSaveHint")), fGrp(hsT("adInfo")), aSwitch(t("enabled"),"enabled",a.enabled!==false),
      '<div class="row">'+aText(t("adLabelL"),"label",a.label,"")+aText(t("adSponsorNameL"),"sponsor_name",a.sponsor_name,t("adSponsorNamePH"))+'</div>',
      fGrp(hsT("adMedia")),
      '<div class="pick">'+[["upload",t("adModeUpload")],["linked",t("adModeLinked")],["video_embed",t("adModeVideoEmbed")]].map(function(m){ return '<label><input type="radio" name="hsAdMode" data-hsa="_mode" data-hst="str" value="'+m[0]+'"'+(mode===m[0]?' checked':'')+'><span>'+m[1]+'</span></label>' }).join("")+'</div>');
    if(mode==="upload"){
      H.push((imgs.length?'<div class="hs-thumbs">'+imgs.map(function(u){ return a.media_type==="video"&&u===a.image_url?'<video src="'+esc(u)+'" muted></video>':'<img src="'+esc(u)+'" alt="">' }).join("")+'</div>':''),
        '<div class="fl"><label>'+t("adModeUpload")+'</label><div class="hs-up"><input type="file" accept="image/*,video/mp4,video/webm" multiple data-hsaup="1">'+(imgs.length?'<button type="button" class="ab" data-hsaclear="1">'+hsT("adClearMedia")+'</button>':'')+'</div><div class="hintx hs-upmsg"></div></div>',
        fHint(GX("adVideoHint").replace("{max}",adVideoMaxMb())+" "+t("adMultiUploadHint")), aText(t("adLinkUrlL"),"link_url",a.link_url,"https://..."));
    } else if(mode==="linked"){
      H.push('<div class="fl"><label>'+t("adPickListingL")+'</label><input type="hidden" data-hsa="linked_listing_id" data-hst="str" id="hsLinkVal" value="'+escOnce(String(a.linked_listing_id||""))+'"><div style="display:flex;gap:6px"><div class="chipsel" style="flex:1"><input type="text" id="hsLinkQ" dir="auto" autocomplete="off" placeholder="'+esc(t("searchPH"))+'" value="'+escOnce(lnk?String(lnk.ref||lnk.id)+(lnk.poster_name?' — '+lnk.poster_name:''):(a.linked_listing_id?String(a.linked_listing_id):""))+'"><div class="chipsel-drop" id="hsLinkDrop"></div></div>'+(a.linked_listing_id?'<button type="button" class="ab" id="hsLinkClear" aria-label="clear">✕</button>':'')+'</div></div>', fHint(t("adLinkedHint")));
    } else {
      H.push(aText(t("adVideoUrlL"),"video_embed_url",a.video_embed_url,"https://www.youtube.com/watch?v=..."), fHint(t("adVideoEmbedHint")), aText(t("adVideoLinkL"),"link_url",a.link_url,"https://..."));
    }
    H.push(fGrp(hsT("adTexts")), '<div class="row">'+aText(t("adTopTextL"),"overlay_top",a.overlay_top,t("adOverlayPH"))+aText(t("adBottomTextL"),"overlay_bottom",a.overlay_bottom,t("adOverlayPH"))+'</div>', fHint(t("adOverlayHint")),
      fGrp(hsT("adSchedule")), '<div class="row">'+aDate(t("featureStartL"),"starts_at",a.starts_at,false)+aDate(t("adExpiresL"),"expires_at",a.expires_at,true)+'</div>', fHint(t("adScheduleHint")));
    if(id!=="new") H.push('<button type="button" class="ab bad" id="hsAdDel">'+hsT("delSquare")+'</button>');
    return {title:title,H:H,badge:(id==="new"||HS.adDraft[id])?'<i class="hs-unsaved">'+hsT("unsaved")+'</i>':''};
  }
  return {title:title,H:H};
}
function hsInspBanners(){
  var sd=HS.sel, H=[], title=hsT(sd);
  if(sd==="strip"){ H.push(fSwitch(hsT("showSec"),"x:home_banners_on",true,true), fSel(hsT("bSlot"),"x:banners_slot",[["flow",hsT("bSlotFlow")],["top",hsT("bSlotTop")]],"flow",true), fHint(hsT("stripHint")), fGo(hsT("goHome"),"mainpage")); return {title:title,H:H} }
  var i=+sd.slice(2), cfg=hsBDraft()[i]; title=hsT("banner")+" "+(i+1);
  var sizeOpts=Object.keys(BANNER_SIZES).map(function(k){ return [k,k+" — "+t("bannerSizeLabel_"+k)] }).concat([["custom",t("bannerSizeCustomL")]]);
  H.push(bSwitch(t("topBannerEnableL"),"enabled",!!cfg.enabled), fGrp(hsT("bItems")),
    (cfg.items.length ? '<div class="hs-items">'+cfg.items.map(function(it,k){ return '<div class="hs-item-row">'+(it.type==="video"?'<video src="'+esc(it.url)+'" muted></video>':'<img src="'+esc(it.url)+'" alt="">')+'<input type="text" data-allow-autofill data-hsbi="'+k+'" value="'+escOnce(it.link||"")+'" placeholder="'+esc(hsT("bItemLink"))+'"><button type="button" class="ab" data-hsbrm="'+k+'" title="'+t("del")+'">✕</button></div>' }).join("")+'</div>' : fHint(hsT("bEmptyHint"))),
    '<div class="fl"><label>'+t("adModeUpload")+'</label><div class="hs-up"><input type="file" accept="image/*,video/mp4,video/webm" multiple data-hsbup="1"></div><div class="hintx hs-upmsg"></div></div>', fHint(t("topBannerUploadHint")),
    fGrp(hsT("bSize")), fHint(hsT("dualHint")), bSel(hsT("bSize"),"size",cfg.size||"728x90",sizeOpts));
  if(cfg.size==="custom") H.push('<div class="row">'+bNum(t("bannerWidthL"),"customW",cfg.customW||728,120,1400,1)+bNum(t("bannerHeightL"),"customH",cfg.customH||90,30,600,1)+'</div>');
  H.push(bSel(hsT("bSizeM"),"sizeM",cfg.sizeM||"same",[["same",hsT("same")],["full",hsT("bFull")],["custom",hsT("bCustom")]]));
  if(cfg.sizeM==="custom") H.push('<div class="row">'+bNum(t("bannerWidthL"),"customWM",cfg.customWM||300,80,430,1)+bNum(t("bannerHeightL"),"customHM",cfg.customHM||100,30,600,1)+'</div>');
  H.push(fGrp(hsT("bPos")), bDual(hsT("bHPos"),cfg,"hPosition","hPositionM",0,100,5,"%",50,true), bDual(hsT("bVOff"),cfg,"vOffset","vOffsetM",-80,300,2,"px",0,false), bNum(t("bannerGapL"),"gap",cfg.gap!=null?cfg.gap:14,0,80,2),
    fGrp(hsT("bRot")), '<div class="row">'+bNum(t("bannerRotateSecL"),"rotationSeconds",cfg.rotationSeconds||5,2,60,1)+bSel(t("bannerTransitionL"),"transition",cfg.transition||"fade",["fade","slide-left","slide-right","slide-up","slide-down"].map(function(tr){ return [tr,t("bannerTransition_"+tr.replace(/-/g,"_"))] }))+'</div>',
    bText(hsT("bLink"),"link",cfg.link,"https://..."),
    fGrp(hsT("bText")), bSwitch(t("bannerTextEnableL"),"textEnabled",!!cfg.textEnabled));
  if(cfg.textEnabled) H.push(fHint(hsT("textsHint")), '<div class="fl"><label>'+t("bannerTextL")+' <i class="hs-lg">'+hsLang().toUpperCase()+'</i></label>'+bIn("text_"+hsLang(),"str",cfg["text_"+hsLang()]||"",'')+'</div>',
    '<div class="row">'+bNum(t("adTextSizeL"),"textSize",cfg.textSize||14,9,40,1)+'<div class="fl"><label>'+t("adTextColorL")+'</label>'+bIn("textColor","color",cfg.textColor||"#ffffff",'')+'</div></div>');
  return {title:title,H:H};
}
// key 2 (visitors) keeps its own setting but cannot be used while key 1 (posters) is off
function statsPublicSwitch(){ var o=hsVal("x:listing_stats_owner"); if(o===true||o==="true") return fSwitch(GX("dsStatsOn"),"x:listing_stats_public",true,true);
  return '<div style="opacity:.5;pointer-events:none">'+fSwitch(GX("dsStatsOn"),"x:listing_stats_public",true,true).replace('<input ','<input disabled ')+'</div>'+fHint(GX("dsStatsNeedOwner")) }
function hsInspDesign(){
  var sd=HS.sel, H=[], title=hsT(sd);
  if(sd==="cards"){ H.push(fHint(hsT("dualHint")), fDual(hsT("cardW"),"c:card_min_width","c:card_min_width_mobile",90,500,10), fHint(hsT("cardHint")),
      fGrp(GX("dsPriceH")), fSwitch(GX("dsPriceCutOn"),"x:price_cut_pct_on",true,true), fSwitch(GX("dsPriceCtxOn"),"x:price_context_on",true,true), fHint(GX("dsPriceHint")),
      fGrp(GX("dsStatsH")), fSwitch(GX("dsStatsOwner"),"x:listing_stats_owner",false,true), statsPublicSwitch(), fNum(GX("dsStatsMin"),"x:listing_stats_min",0,100000,1,"20",true), fHint(GX("dsStatsHint"))); }
  else if(sd==="badges"){ H.push(fGrp(t("featuredH")), fSwitch(t("showFeaturedBadge"),"c:featured_badge_enabled",true,true), fHint(hsT("textsHint")), fText(t("featuredBadgeTextL"),"c:featured_badge",t("featuredBadgeDefault")),
      fSlider(t("featuredBrightnessL"),"c:featured_brightness",null,0,100,5,"%",20,true), fHint(t("featuredBrightnessHint")), fGrp(t("newBadgeH")), fNum(t("newBadgeHoursL"),"c:new_badge_hours",0,720,1,24,true), fHint(t("newBadgeHint"))); }
  else if(sd==="watermark"){
    H.push(fHint(hsT("wmHint")), fSwitch(hsT("wmOn"),"x:wm_on",true,true), fSel(hsT("wmPos"),"x:wm_pos",[["c",hsT("wm_c")],["br",hsT("wm_br")],["bl",hsT("wm_bl")],["tr",hsT("wm_tr")],["tl",hsT("wm_tl")]],"c",true),
      fSlider(hsT("wmSize"),"x:wm_size",null,6,90,1,"%",86,true), fSlider(hsT("wmOp"),"x:wm_opacity",null,20,100,5,"%",40,true),
      fGrp(hsT("wmVideoH")), fSwitch(hsT("wmVideo"),"x:wm_video",true,true), fGrp(hsT("wmLockH")), fSwitch(hsT("wmLock"),"x:wm_lock",true,true), fHint(hsT("wmLockHint"))); }
  else if(sd==="welcome"){ var lg=hsLang(), WT=GX_T.notif_welcomeT||{}, WB=GX_T.notif_welcomeB||{};
    H.push(fSwitch(hsT("wlOn"),"x:welcome_on",true,true), fHint(hsT("wlHint")), fHint(hsT("textsHint")), fText(hsT("wlTitle"),"x:welcome_t",WT[lg]||WT.en||""), fArea(hsT("wlBody"),"x:welcome_b",WB[lg]||WB.en||"")); }
  else if(sd==="results"){ H.push('<div class="row">'+fNum(GX("xPageSize"),"x:search_page_size",6,96,1,24,true)+fNum(GX("xSimilar"),"x:similar_count",0,24,1,20)+'</div>', fSwitch(hsT("rsMapDef"),"x:results_map_default",false,true), fSwitch(hsT("rsMarket"),"x:results_market_line",true,true), fHint(hsT("rsHint")), fSwitch(hsT("rsServer"),"x:server_search",false,false), fHint(hsT("rsServerHint"))); }
  else if(sd==="nav"){
    var bv=function(key,def){ var v=hsVal(key); return v===""?def:(v!==false&&v!=="false") };
    var row=function(i){ var hid=i.hide&&i.hide(); return '<div class="navrow'+(hid?' navrow-off':'')+'"><span class="navname">'+(MI[i.ico]||'')+i.lab()+(hid?' <small class="hintx" style="display:inline">'+GX("navAutoHidden")+'</small>':'')+'</span>'+
      '<label class="xcheck navflag" title="'+GX("navInMenu")+'"><input type="checkbox" data-hsk="x:nav_'+i.k+'" data-hst="bool" data-hsr="1"'+(bv("x:nav_"+i.k,true)?' checked':'')+'><span>'+GX("navInMenu")+'</span></label>'+
      '<label class="xcheck navflag" title="'+GX("navInHeader")+'"><input type="checkbox" data-hsk="x:nav_'+i.k+'_h" data-hst="bool" data-hsr="1"'+(bv("x:nav_"+i.k+"_h",!!NAV_HEADER_DEF[i.k])?' checked':'')+'><span>'+GX("navInHeader")+'</span></label>'+
      '<span class="navord-w"><small>'+GX("navOrder")+'</small><input type="number" data-allow-autofill class="navord" data-hsk="x:nav_'+i.k+'_o" data-hst="num" data-hsr="1" value="'+escOnce(String(hsVal("x:nav_"+i.k+"_o")))+'" placeholder="'+i.o+'" min="0" max="999"></span></div>' };
    var g=function(gk,ttl){ return fGrp(ttl)+'<div class="navrows">'+NAVI.filter(function(i){ return i.g===gk }).map(row).join("")+'</div>' };
    H.push(fHint(GX("navHint")), fHint(GX("navHint2")), g("search",GX("mdSearch")), g("discover",GX("mdDiscover")), g("services",GX("mdServices")), fSwitch(GX("navSoonHeader"),"x:nav_soon_header",true,true), fSwitch(GX("navMapNew"),"x:nav_map_new",true,true), g("site",GX("mdSite")), fGrp(GX("navPhoneH")),
      fSwitch(GX("navLangHeader"),"x:nav_lang_header",true,true), fSwitch(GX("navBellPhone"),"x:nav_bell_phone",true,true), fSwitch(GX("navLoginPhone"),"x:nav_login_phone",false,true), fSwitch(GX("navAvatarPhone"),"x:nav_avatar_phone",false,true),
      fSwitch(GX("navLangDrawer"),"x:nav_lang_drawer",true,true), fSwitch(GX("navCurDrawer"),"x:nav_cur_drawer",true,true),
      fGrp(GX("navDeskH")), fSwitch(GX("navMenuDesk"),"x:nav_menu_desktop",true,true), fSwitch(GX("navLinksDesk"),"x:nav_links_desktop",true,true), fSwitch(GX("navMoreDesk"),"x:nav_more_desktop",false,true),
      fSwitch(GX("navCurHeader"),"x:nav_cur_header",false,true), fSwitch(GX("navLoginHeader"),"x:nav_login_header",false,true));
  }
  return {title:title,H:H};
}
function hsInspContact(){
  var sd=HS.sel, H=[], title=hsT(sd);
  var pair=function(name,uk,nk,ph){ return fGrp(name)+'<div class="row">'+fText(t("linkL"),"c:"+uk,ph,true)+fText(t("accountNameL"),"c:"+nk,"@balkoun",true)+'</div>' };
  if(sd==="social") H.push(fHint(hsT("contactHint")), pair("Facebook","fb_url","fb_name","https://facebook.com/..."), pair("Instagram","ig_url","ig_name","https://instagram.com/..."), pair("YouTube","yt_url","yt_name","https://youtube.com/..."), pair("TikTok","tiktok_url","tiktok_name","https://tiktok.com/@..."));
  else H.push(fHint(hsT("contactHint")), '<div class="row">'+fText(t("waNumberL"),"c:wa_number","+9639xxxxxxxx",true)+fText(t("phoneNumberL"),"c:phone_number","+9639xxxxxxxx",true)+'</div>', fText(t("emailAddressL"),"c:email_address","info@balkoun.com",true),
    fSel(GX("waFabL"),"x:wa_fab",[["promote",GX("waFabPromote")],["nohome",GX("waFabNoHome")],["all",GX("waFabAll")],["off",GX("waFabOff")]],"promote",true));
  return {title:title,H:H};
}
function hsInspHome(){
  var sd=HS.sel, H=[], title=hsT(sd), phone=HS.device==="phone";
  var govOpts=Object.keys(D.GEO).map(function(g){ return [g,gN(g)] });
  if(sd==="hero_text"){
    H.push(fSwitch(hsT("f_heroOn"),"c:hero_enabled",true,true), fGrp(hsT("g_text")), fHint(hsT("textsHint")),
      fArea(hsT("f_h1"),"c:hero",t("h1a")), fArea(hsT("f_h1b"),"c:hero_sub",t("h1b")), fHint(hsT("f_h1Lines")),
      fGrp(hsT("g_flip")), fSwitch(hsT("f_flipOn"),"x:brand_flip_on",true,true), fHint(hsT("f_flipHint")),
      fSwitch(hsT("f_flipPreOn"),"x:brand_flip_prefix_on",true,true), fText(hsT("f_flipAr"),"x:brand_flip_prefix_ar","منصة",true),
      fSwitch(hsT("f_flipWordOn"),"x:brand_flip_word_on",true,true), fText(hsT("f_flipWord"),"x:brand_flip_word_ar","بلكون",true), fText(hsT("f_flipLatin"),"x:brand_flip_latin","balkoun.com",true),
      fGrp(hsT("g_look")), fHint(hsT("dualHint")),
      '<div class="row">'+fColor(hsT("f_h1Color"),"c:hero_title_color","#ffffff")+fColor(hsT("f_h1bColor"),"c:hero_sub_color","#C4881F")+'</div>',
      fDual(hsT("f_size"),"c:hero_title_size","x:hero_title_size_m",16,64,1,true),
      '<div class="row">'+fDual(hsT("f_x"),"x:h1_x","x:h1_x_m",-600,600,1)+fDual(hsT("f_y"),"x:h1_y","x:h1_y_m",-300,300,1)+'</div>',
      fSlider(hsT("f_heroGap"),"c:hero_gap","x:hero_gap_m",-60,80,2,"px",0));
  } else if(sd==="hero_bg"){
    var btD=hsVal("c:hero_bg_type")||"sketch", btM=hsVal("x:hero_bg_type_m")||"", bt=(phone&&btM)?btM:btD;
    var bgOpts=(SKETCH_BUILDERS[COUNTRY]?[["sketch",hsT(COUNTRY==="SY"?"bg_sketch":"bg_sketch_"+COUNTRY)]]:[]).concat(SCENE3D_BUILDERS[COUNTRY]?[["scene3d",hsT("bg_scene3d_"+COUNTRY)]]:[]).concat([["dawn",hsT("bg_dawn")],["video",hsT("bg_video")],["photo",hsT("bg_photo")],["none",hsT("bg_none")]]);
    if(phone){ H.push(fSel(hsT("f_bgTypeM"),"x:hero_bg_type_m",[["",hsT("bg_sameDesk")]].concat(bgOpts),"",true), fHint(hsT("f_bgTypeMHint"))); }
    else H.push(fSel(hsT("f_bgType"),"c:hero_bg_type",bgOpts,SKETCH_BUILDERS[COUNTRY]?"sketch":"none",true));
    if(bt==="video") H.push(fUpload(hsT("f_upVideo"),"c:hero_bg_video_url","background","video/mp4,video/webm"), fSlider(hsT("f_speed"),"c:hero_bg_video_speed",null,10,300,5,"%",100,true));
    if(bt==="photo") H.push(fUpload(hsT("f_upPhoto"),"c:hero_bg_photo_url","background","image/*"), fUpload(hsT("f_upPhotoM"),"x:hero_bg_photo_m","background","image/*"), fHint(hsT("f_upPhotoMHint")), fText(hsT("f_bgCredit"),"x:hero_bg_credit","",true));
    if(bt==="sketch") H.push(fGrp(hsT("g_draw")), fHint(hsT("dualHint")),
      '<div class="row">'+fDual(hsT("f_x"),"x:sk_x","x:sk_x_m",-600,600,1)+fDual(hsT("f_y"),"x:sk_y","x:sk_y_m",-400,400,1)+'</div>',
      fSlider(hsT("f_scale"),"x:sk_scale","x:sk_scale_m",30,250,5,"%",100));
    if(!phone) H.push(fGrp(hsT("g_spacing")), fNum(hsT("f_heroMax"),"x:hero_max_height",420,900,10,640));
  } else if(sd==="hero_search"){
    H.push(fSwitch(hsT("f_sbGlow"),"x:sbar_glow",true,true), fSel(hsT("f_glowStyle"),"x:sbar_glow_style",[["",hsT("glS_sweep")],["spin",hsT("glS_spin")],["twin",hsT("glS_twin")],["rand",hsT("glS_rand")],["pulse",hsT("glS_pulse")],["still",hsT("glS_still")]],"",true), fSlider(hsT("f_glowStrength"),"x:sbar_glow_strength",null,10,200,5,"%",100,true), fNum(hsT("f_glowSpeed"),"x:sbar_glow_speed",1,20,0.2,hsT("auto"),true), fHint(hsT("f_glowSpeedHint")), fSwitch(hsT("f_sbGlass"),"x:sbar_glass",true,true), fSwitch(hsT("f_sbGlassM"),"x:sbar_glass_m",true,true), fHint(hsT("f_sbGlassHint")), fHint(hsT("dualHint")), fDual(hsT("f_sbY"),"x:sbar_y","x:sbar_y_m",-300,300,1), fDual(hsT("f_sbW"),"x:sbar_w","x:sbar_w_m",320,1600,10), fDual(hsT("f_sbH"),"x:sbar_h","x:sbar_h_m",32,72,1));
    H.push(fGrp(hsT("g_aiBar")), fSwitch(hsT("f_aiOn"),"x:ai_bar_on",true,true), fSwitch(hsT("f_aiGlow"),"x:ai_bar_glow",false,true), fSel(hsT("f_glowStyle"),"x:ai_bar_glow_style",[["",hsT("glS_same")]].concat([["",hsT("glS_sweep")],["spin",hsT("glS_spin")],["twin",hsT("glS_twin")],["rand",hsT("glS_rand")],["pulse",hsT("glS_pulse")],["still",hsT("glS_still")]].slice(1)).concat([["sweep",hsT("glS_sweep")]]),"",true), fSlider(hsT("f_glowStrength"),"x:ai_bar_glow_strength",null,10,200,5,"%",hsVal("x:sbar_glow_strength")||100,true), fNum(hsT("f_aiGlowSpeed"),"x:ai_bar_glow_speed",1,20,0.2,hsT("auto"),true), fHint(hsT("f_aiGlowSpeedHint")), fSwitch(hsT("f_aiGlass"),"x:ai_bar_glass",false,true), fHint(hsT("dualHint")), fDual(hsT("f_aiY"),"x:ai_bar_y","x:ai_bar_y_m",-200,300,1), fHint(hsT("f_aiHint")));
  } else if(sd==="hero_stats"){
    H.push(fSwitch(hsT("f_statsOn"),"c:stats_enabled",true,true), fSwitch(hsT("f_realCount"),"c:stats_use_real_count",false,true),
      '<div class="row">'+fText(hsT("f_areasNum"),"c:stats_areas_num","657",true)+fText(hsT("f_listNum"),"c:stats_listings_num","",true)+'</div>',
      fHint(hsT("textsHint")), fText(hsT("f_stats1"),"c:stats1",t("note")), fText(hsT("f_stats2"),"c:stats2",t("note2")));
  } else if(sd==="ads"){
    H.push(fSwitch(hsT("f_adsOn"),"x:ads_row_enabled",true,true), fHint(hsT("textsHint")),
      fSwitch(hsT("f_adsTitleOn"),"x:ads_title_on",true,true), fText(hsT("f_adsTitle"),"x:ads_row_title",GX_T.adsH[hsLang()]),
      fSwitch(hsT("f_adsSponsoredOn"),"x:ads_sponsored_on",true,true), fText(hsT("f_adsSponsored"),"x:ads_sponsored",GX_T.sponsored[hsLang()]),
      fGrp(hsT("g_look")), fHint(hsT("dualHint")),
      fDual(hsT("f_adSize"),"c:ad_square_size","x:ad_square_size_m",100,260,5), fSlider(hsT("f_adGap"),"c:ad_carousel_gap","x:ad_carousel_gap_m",-240,80,2,"px",0),
      fNum(hsT("f_adGlide"),"x:ad_glide_seconds",1,15,0.5,3.5,true), fGo(hsT("go_ads"),"ads"));
  } else if(sd==="banners"){
    H.push(fSwitch(hsT("showSec"),"x:home_banners_on",true,true), fSel(hsT("bSlot"),"x:banners_slot",[["flow",hsT("bSlotFlow")],["top",hsT("bSlotTop")]],"flow",true), fHint(hsT("bannersHint")), fGo(hsT("go_banners"),"banners"));
  } else if(sd==="ticker"){
    H.push(fSwitch(hsT("showSec"),"x:home_ticker_on",true,true), fHint(hsT("tickerHint")), fText(hsT("f_h"),"x:ticker_h",""), fText(hsT("f_sub"),"x:ticker_sub",""));
  } else if(sd==="feat"){
    H.push(fSwitch(hsT("showSec"),"x:home_feat_on",true,true), fHint(hsT("featHint")), fSecTexts("feat",HX("featE"),HX("featH"),HX("featS")), fGo(hsT("go_featured"),"featured"));
  } else if(sd==="popular"){
    H.push(fSwitch(hsT("showSec"),"x:home_popular_on",true,true), fHint(hsT("popHint")), fNum(hsT("f_popN"),"x:popular_n",3,12,3,9,true), fHint(hsT("textsHint")), fSecTexts("popular",HX("popE"),HX("popH"),HX("popS")));
  } else if(sd==="about"){
    H.push(fSwitch(hsT("showSec"),"x:home_about_on",true,true), fHint(hsT("aboutHint")), fHint(hsT("textsHint")), fText(hsT("f_eyebrow"),"x:about_eyebrow",HX("aboutE")), fText(hsT("f_h"),"x:about_h",HX(COUNTRY==="SY"?"aboutH":"aboutH_x")), fArea(hsT("f_p"),"x:about_p",HX(COUNTRY==="SY"?"aboutP":"aboutP_x")));
  } else if(sd==="colls"){
    H.push(fSwitch(hsT("showSec"),"x:home_colls_on",true,true), fHint(hsT("textsHint")), fSecTexts("colls",HX("collE"),HX("collH"),HX("collS")), fSwitch(hsT("f_credit"),"x:colls_credit_on",true,true));
    [["c1","c1s","دمشق","damascene"],["c2","c2s","دمشق","orchards"],["c3","c3s","اللاذقية","latakia"],["c4","c4s","ريف دمشق","bloudan"]].forEach(function(c,i){ var n=i+1;
      H.push('<div class="hs-card"><b>'+hsT("card")+' '+n+'</b>'+fSwitch(hsT("f_cardOn"),"x:coll"+n+"_on",true,true)+fText(hsT("f_cardT"),"x:coll"+n+"_t",HX(c[0]))+fText(hsT("f_cardS"),"x:coll"+n+"_s",HX(c[1]))+
        fSel(hsT("f_gov"),"x:coll"+n+"_gov",govOpts,c[2],true)+fUpload(hsT("f_img"),"x:coll"+n+"_img","home","image/*","/assets/home/"+c[3]+".jpg")+'</div>') });
  } else if(sd==="types"){
    H.push(fSwitch(hsT("showSec"),"x:home_types_on",true,true), fHint(hsT("textsHint")), fSecTexts("types",HX("pickE"),t("pickH")));
  } else if(sd==="trust"){
    H.push(fSwitch(hsT("showSec"),"x:home_trust_on",true,true), fHint(hsT("textsHint")), fText(hsT("f_eyebrow"),"x:trust_eyebrow",HX("trE")), fText(hsT("f_h"),"x:trust_h",HX("trH")), fArea(hsT("f_p"),"x:trust_p",HX("trP")));
    [1,2,3].forEach(function(n){ H.push('<div class="hs-card"><b>'+hsT("point")+' '+n+'</b>'+fText(hsT("f_h"),"x:trust_t"+n,HX("t"+n))+fArea(hsT("f_p"),"x:trust_t"+n+"p",HX("t"+n+"p"))+'</div>') });
  } else if(sd==="expl"){
    H.push(fSwitch(hsT("showSec"),"x:home_expl_on",true,true), fSwitch(hsT("f_map"),"x:expl_map_enabled",true,true), fHint(hsT("textsHint")), fSecTexts("expl",HX("govE"),t("govH"),t("govS")));
  } else if(sd==="band"){
    H.push(fSwitch(hsT("showSec"),"x:home_band_on",true,true), fHint(hsT("bandHint")), fHint(hsT("textsHint")), fText(hsT("f_eyebrow"),"x:band_eyebrow",HX("ownE")), fText(hsT("f_h"),"x:band_h",t("bandH")), fArea(hsT("f_p"),"x:band_p",t("bandP")),
      fText(hsT("f_b")+" 1","x:band_b1",t("b1")), fText(hsT("f_b")+" 2","x:band_b2",t("b2")), fText(hsT("f_b")+" 3","x:band_b3",t("b3")), fText(hsT("f_btn"),"x:band_btn",t("bandBtn")),
      fUpload(hsT("f_img"),"x:band_img","home","image/*","/assets/home/umayyad.jpg"));
  } else if(sd==="guides"){
    H.push(fSwitch(hsT("showSec"),"x:home_guides_on",true,true), fHint(hsT("textsHint")), fSecTexts("guides",HX("guideE"),t("guideH"),t("guideS")));
  } else if(sd==="wanted"){
    H.push(fSwitch(hsT("showSec"),"x:home_wanted_on",true,true), fNum(hsT("f_wN"),"x:home_wanted_n",1,12,1,6,true), fHint(hsT("textsHint")), fSecTexts("wanted",GX("wSecEyebrow"),GX("wSecH"),GX("wSecSub")),
      fGrp(hsT("g_wanted")), fSwitch(hsT("f_wEnabled"),"x:wanted_enabled",true,true), fSel(hsT("f_wApproval"),"x:wanted_approval",[["auto",hsT("wa_auto")],["manual",hsT("wa_manual")]],"auto",false));
  } else if(sd==="projects"){
    H.push(fSwitch(hsT("showSec"),"x:home_projects_on",true,true), fNum(hsT("f_pjN"),"x:home_projects_n",1,12,1,6,true), fHint(hsT("textsHint")), fSecTexts("projects",GX("pjSecEyebrow"),GX("pjSecH"),GX("pjSecSub")));
  } else if(sd==="page"){
    H.push(fGrp(hsT("g_pwa")), fSwitch(hsT("f_pwaBanner"),"x:pwa_banner",true,false), fNum(hsT("f_pwaDays"),"x:pwa_banner_days",1,90,1,7,false));
    H.push(fGrp(hsT("g_logo")), fSel(hsT("f_logoVar"),"x:logo_variant",[["full",hsT("lv_full")],["markword",hsT("lv_mw")],["word",hsT("lv_word")]],"full",true), fSlider(hsT("f_logoH"),"x:logo_h","x:logo_h_m",22,48,1,"px",phone?30:34));
    H.push(fGrp(hsT("g_motion")), fHint(hsT("devOnlyHint")));
    if(!phone) H.push(fSwitch(hsT("f_opening"),"x:opening_enabled",true));
    if(phone) H.push(fSel(hsT("f_openingM"),"x:opening_enabled_m",[["",hsT("bg_sameDesk")],["true",hsT("op_on")],["false",hsT("op_off")]],"",true));
    if(phone) H.push(fSwitch(hsT("f_openingApp"),"x:opening_app",true,false));
    if(!phone) H.push(fSwitch(hsT("f_cursor"),"x:cursor_dot_enabled",true,true), fNum(hsT("f_h1Delay"),"x:h1_delay",0,10,0.1,0.45), fHint(hsT("f_h1DelayHint")));
    if(phone) H.push(fSel(hsT("f_phMode"),"x:phone_headline_mode",[["after",hsT("ph_after")],["immediate",hsT("ph_now")]],"after",true), fNum(hsT("f_h1DelayM"),"x:h1_delay_m",0,15,0.1,hsT("auto")), fHint(hsT("f_h1DelayMHint")));
    H.push(fGrp(hsT("g_spacing")), fHint(hsT("dualHint")), fSlider(hsT("f_secPad"),"x:sec_pad","x:sec_pad_m",0,120,2,"px",phone?22:40));
  }
  return {title:title,H:H};
}
function hsOutlineHtml(){
  if(HS.page==="ads") return hsOutlineAds();
  if(HS.page==="banners") return hsOutlineBanners();
  if(HS.page==="design") return hsOutlineSimple([["cards",ICON_GRID],["badges",AICO.star],["results",AICO.search],["nav",AICO.home2],["welcome",AICO.contact],["watermark",AICO.star]]);
  if(HS.page==="contact") return hsOutlineSimple([["social",AICO.users],["numbers",AICO.contact]]);
  return hsOutlineHome();
}
function hsOutlineSimple(list){ return list.map(function(x){ return '<div class="hs-item'+(HS.sel===x[0]?' on':'')+'" data-hssel="'+x[0]+'"><span class="hs-ico">'+x[1]+'</span><span class="hs-name">'+hsT(x[0])+'</span></div>' }).join("") }
function hsOutlineAds(){
  var rows=hsAdList(), n=rows.length;
  var fixed=[["row",AICO.ads],["look",AICO.palette],["perf",AICO.chart]].map(function(x){ return '<div class="hs-item'+(HS.sel===x[0]?' on':'')+'" data-hssel="'+x[0]+'"><span class="hs-ico">'+x[1]+'</span><span class="hs-name">'+hsT(x[0])+'</span></div>' }).join("");
  var items=rows.map(function(a,i){ var on=a.enabled!==false, k="ad:"+a.id, th=a.image_url||(a.image_urls&&a.image_urls[0]); var isNew=a.id==="new";
    return '<div class="hs-item'+(HS.sel===k?' on':'')+(on?'':' off')+'" data-hssel="'+k+'"><span class="hs-ico hs-th">'+(th&&a.media_type!=="video"?'<img src="'+esc(th)+'" alt="">':AICO.image)+'</span><span class="hs-name">'+esc(String(hsAdName(a,i)))+(isNew||HS.adDraft[a.id]?' <i class="hs-dot"></i>':'')+'</span>'+
      (isNew?'':'<button type="button" class="hs-mv" data-hsamv="'+a.id+':up"'+(i===0?' disabled':'')+' title="'+hsT("up")+'">▲</button><button type="button" class="hs-mv" data-hsamv="'+a.id+':down"'+(i>=n-1||rows[i+1].id==="new"?' disabled':'')+' title="'+hsT("down")+'">▼</button>')+
      '<button type="button" class="hs-eye'+(on?'':' off')+'" data-hsaeye="'+a.id+'" title="'+hsT("show")+'">'+(on?AICO.eye:HS_ICO_EYEOFF)+'</button></div>' }).join("");
  // the cap (site_content.extras.ad_max_squares, default 15) counts squares that are on and not expired
  var maxSq=+hsVal("x:ad_max_squares")||15, usedSq=rows.filter(function(a){ return a.enabled!==false && (!a.expires_at||new Date(a.expires_at)>=new Date()) }).length;
  return fixed+'<div class="hs-out-h">'+hsT("squares")+' <span class="hs-count ltr">'+usedSq+' / '+maxSq+'</span></div>'+items+(HS.adNew?'':(usedSq>=maxSq?'<div class="hintx" style="padding:4px 14px;color:var(--danger)">'+GX("pmSquaresFull").replace("{m}",maxSq)+'</div>':'<button type="button" class="ab hs-outbtn" id="hsAdNew">'+hsT("addSquare")+'</button>'))+'<div class="hintx" style="padding:4px 14px 0">'+hsT("adMoveHint")+'</div>';
}
function hsOutlineBanners(){
  var d=hsBDraft();
  return '<div class="hs-item'+(HS.sel==="strip"?' on':'')+'" data-hssel="strip"><span class="hs-ico">'+AICO.banner+'</span><span class="hs-name">'+hsT("strip")+'</span></div>'+
    d.map(function(cfg,i){ var k="b:"+i, on=!!cfg.enabled; return '<div class="hs-item'+(HS.sel===k?' on':'')+(on?'':' off')+'" data-hssel="'+k+'"><span class="hs-ico hs-th">'+(cfg.items[0]?(cfg.items[0].type==="video"?AICO.image:'<img src="'+esc(cfg.items[0].url)+'" alt="">'):AICO.image)+'</span><span class="hs-name">'+hsT("banner")+' '+(i+1)+' <small class="hs-sub">'+cfg.items.length+' · '+(cfg.size==="custom"?(cfg.customW||728)+"×"+(cfg.customH||90):(cfg.size||"728x90"))+'</small></span>'+
      '<button type="button" class="hs-eye'+(on?'':' off')+'" data-hsbeye="'+i+'" title="'+hsT("show")+'">'+(on?AICO.eye:HS_ICO_EYEOFF)+'</button></div>' }).join("");
}
function hsOutlineHome(){
  var m=hsMerged(), ex=m.extras, site=m.site;
  var isOn=function(key){ var p=hsParts(key), v=p.col?site[p.name]:ex[p.name]; return v==null||v===""?true:(v!==false&&v!=="false") };
  var ICO=hsSecIcons();
  var item=function(k,o){ o=o||{}; var on=o.eye?isOn(o.eye):o.bgEye?(((HS.device==="phone"&&ex.hero_bg_type_m)?ex.hero_bg_type_m:(site.hero_bg_type||"sketch"))!=="none"):true; var selK=o.selAs||k; var isSel=HS.sel===selK || (k==="hero" && HS.sel.indexOf("hero_")===0);
    return '<div class="hs-item'+(isSel?' on':'')+(o.child?' child':'')+(on?'':' off')+(o.mv?' drag':'')+'" data-hssel="'+selK+'"'+(o.mv?' data-hsdk="'+k+'"':'')+'>'+
      (o.mv?'<button type="button" class="hs-grip" data-hsdrag="'+k+'" title="'+hsT("drag")+'" aria-label="'+hsT("drag")+'">'+HS_ICO_GRIP+'</button>':'')+
      (o.ico?'<span class="hs-ico">'+o.ico+'</span>':'')+'<span class="hs-name">'+hsT(k)+(o.sub?'<small class="hs-sub">'+o.sub+'</small>':'')+'</span>'+
      ((o.eye||o.bgEye)?'<button type="button" class="hs-eye'+(on?'':' off')+'" data-hseye="'+k+'" title="'+hsT("show")+'">'+(on?AICO.eye:HS_ICO_EYEOFF)+'</button>':'')+
      (o.mv?'<button type="button" class="hs-eye hs-dots" data-hsmenu="'+k+'" title="'+hsT("more")+'" aria-label="'+hsT("more")+'" aria-haspopup="menu">'+HS_ICO_DOTS+'</button>':'')+'</div>' };
  return item("hero",{ico:AICO.home2,selAs:"hero_text"})+item("hero_text",{child:true,eye:"c:hero_enabled"})+item("hero_bg",{child:true,bgEye:true})+item("hero_search",{child:true})+item("hero_stats",{child:true,eye:"c:stats_enabled"})+
    hsOrder(ex).map(function(k){ return item(k,{eye:HS_EYE[k]||("x:home_"+k+"_on"),mv:k!=="banners"||ex.banners_slot!=="top",ico:ICO[k],sub:k==="banners"&&ex.banners_slot==="top"?hsT("bSlotTop"):""}) }).join("")+
    '<button type="button" class="hs-addsec" id="hsAddSec">'+'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'+hsT("addSec")+'</button>'+item("page",{ico:AICO.gear});
}
function hsStudioHtml(page){
  HS.page=page||"home"; if(!HS.lang) HS.lang=L; HS.sel=HS.selBy[HS.page]||HS_PAGES[HS.page].sel;
  if(!HS.view) HS.view="list";
  if(HS._draftCC!==COUNTRY){ HS.draft={site:{},extras:{}}; HS.adDraft={}; HS.adNew=null; HS.bDraft=null; HS.bBefore=null; HS._draftCC=COUNTRY; HS._draftLoaded=false; HS._draftState=null; HS._restoreLbl=null }
  if(!HS._devPicked && window.matchMedia && matchMedia("(max-width:900px)").matches) HS.device="phone";   // a phone edits the phone page first
  var pages=Object.keys(HS_TABS).filter(canTab), tabOf=function(k){ return {mainpage:t("mainPageTab"),design:GX("tDesign"),contact:GX("tContact"),ads:t("adsTab"),banners:GX("tBanners")}[k] };
  var CS=(ADM.countries&&ADM.countries.length>1)?admCountries():[];
  return '<div class="hs hs-v-'+HS.view+'" id="hsRoot">'+
   // top bar: exit · page · country │ device · language │ state · reload · open · discard · save
   '<header class="hs-top">'+
    '<button type="button" class="hs-tb hs-exit" id="hsExit">'+HS_ICO_BACK+'<span>'+hsT("exit")+'</span></button>'+
    '<span class="hs-brand">'+(L==="ar"?"بلكون":"Balkoun")+'</span>'+
    '<label class="hs-tb hs-pagepick" title="'+hsT("pagePick")+'">'+AICO.palette+'<select id="hsPage" aria-label="'+hsT("pagePick")+'">'+pages.map(function(k){ return '<option value="'+k+'"'+(k===ADM.tab?' selected':'')+'>'+tabOf(k)+'</option>' }).join("")+'</select></label>'+
    '<div class="hs-tools">'+
     '<button type="button" class="hs-sheetbtn" id="hsSheetBtn">'+AICO.listings+'<span>'+hsT("sheetBtn")+'</span></button>'+
     '<div class="hs-seg" id="hsDev">'+[["desk",AICO.desk],["phone",AICO.phone],["both",HS_ICO_BOTH]].map(function(d){ var on=d[0]==="both"?HS.layout==="both":(HS.layout!=="both"&&HS.device===d[0]); return '<button type="button" data-dev="'+d[0]+'" class="'+(on?"on":"")+'" title="'+hsT(d[0])+'">'+d[1]+'<span>'+hsT(d[0])+'</span></button>' }).join("")+'</div>'+
     '<div class="hs-seg" id="hsLang">'+["ar","en","de"].map(function(l){ return '<button type="button" data-lang="'+l+'" class="'+(HS.lang===l?"on":"")+'">'+(LANG_SHORT[l]||l)+'</button>' }).join("")+'</div>'+
    '</div>'+
    '<span class="hs-grow"></span>'+
    '<span class="hs-state" id="hsState"><i></i><span></span></span>'+
    '<button type="button" class="hs-tb hs-morebtn" id="hsMoreBtn" aria-label="'+hsT("more")+'" aria-expanded="false">'+(AICO.more||"⋯")+'</button>'+
    '<div class="hs-more" id="hsMore">'+
     (CS.length?'<label class="hs-tb hs-country" title="'+hsT("country")+'">'+flagSvg(COUNTRY)+'<select id="hsCountry" aria-label="'+hsT("country")+'">'+CS.map(function(c){ return '<option value="'+c.code+'"'+(c.code===COUNTRY?' selected':'')+'>'+esc(countryName(c))+(c.enabled?'':' · '+GX("cOffShort"))+'</option>' }).join("")+'</select></label>':'')+
     '<button type="button" class="hs-tb" id="hsHist" title="'+hsT("hist")+'"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg><span>'+hsT("hist")+'</span></button>'+
     '<button type="button" class="hs-tb" id="hsReload" title="'+hsT("reload")+'">'+AICO.refresh+'<span>'+hsT("reload")+'</span></button>'+
     '<a class="hs-tb" href="/" target="_blank" rel="noopener" title="'+hsT("openSite")+'">'+AICO.eye+'<span>'+hsT("openSite")+'</span></a>'+
     '<button type="button" class="hs-tb" id="hsDiscard" title="'+hsT("discard")+'">'+HS_ICO_UNDO+'<span>'+hsT("discard")+'</span></button>'+
    '</div>'+
    '<button type="button" class="hs-tb hs-save" id="hsSave">'+hsSaveLbl()+'</button>'+
    '<span class="xmsg hs-msg" id="hsMsg" role="status"></span>'+
   '</header>'+
   '<div class="hs-body">'+
    '<aside class="hs-side" id="hsSide">'+
     '<div class="hs-grab" id="hsGrab"><i></i><button type="button" class="hs-x" id="hsSheetX" aria-label="'+hsT("close")+'">×</button></div>'+
     '<div class="hs-list"><div class="hs-side-h"><b>'+tabOf(ADM.tab)+'</b><small>'+hsT(HS.page==="home"?"sectionsHint":"sections")+'</small></div><div id="hsOutline">'+hsOutlineHtml()+'</div></div>'+
     '<div class="blk hs-insp" id="hsInsp">'+hsInspectorHtml()+'</div>'+
    '</aside>'+
    '<main class="hs-pv '+hsPvClass()+'" id="hsPv"><div class="hs-pvwrap" id="hsPvWrap"><iframe id="hsFrame" src="'+hsPvUrl()+'" title="preview"></iframe></div>'+
     '<div class="hs-pvwrap hs-pvwrap2" id="hsPvWrap2"><iframe id="hsFrame2"'+(HS.layout==="both"?' src="'+hsPvUrl()+'"':'')+' title="preview phone"></iframe></div>'+
     '<div class="hs-pvnote">'+hsT("previewNote")+' '+hsT("pvHintEdit")+'</div></main>'+
    '<section class="hs-gal" id="hsGal" hidden></section><section class="hs-gal hs-hist" id="hsHistP" hidden></section>'+
   '</div><div class="hs-menu" id="hsMenu" role="menu" hidden></div></div>';
}
// list ⇄ settings in the side column (on a phone the column is a sheet over the page)
function hsMob(){ return !!(window.matchMedia&&matchMedia("(max-width:900px)").matches) }
function hsView(v,noSheet){ HS.view=v; var r=$("#hsRoot"); if(!r) return; r.classList.toggle("hs-v-list",v==="list"); r.classList.toggle("hs-v-item",v==="item"); if(v==="item"&&!noSheet) r.classList.add("hs-sheet"); var sc=v==="item"?$("#hsInsp"):$("#hsOutline"); if(sc&&sc.parentElement) try{ (v==="item"?sc:$("#hsSide")).scrollTop=0 }catch(e){} }
function hsSaveLbl(){ return '<span class="hs-l">'+hsT("saveAll")+'</span><span class="hs-s">'+hsT("saveAll")+'</span>' }   // the phone shows the short word
function hsBoth(){ return HS.layout==="both" && !(window.matchMedia&&matchMedia("(max-width:900px)").matches) }
function hsPvClass(){ return hsBoth()?"both":HS.device }
function hsSheet(open){ var r=$("#hsRoot"); if(r) r.classList.toggle("hs-sheet",!!open) }
function hsFit(){ var pv=$("#hsPv"), w=$("#hsPvWrap"), f=$("#hsFrame"); if(!pv||!w||!f) return; var mob=window.matchMedia&&matchMedia("(max-width:900px)").matches, W=pv.clientWidth-(mob?0:40), H=pv.clientHeight-(mob?0:56);
  pv.className="hs-pv "+hsPvClass();
  if(hsBoth()){ var w2=$("#hsPvWrap2"), f2=$("#hsFrame2"), pw=Math.round(Math.min(390,W*0.3)), ps=pw/390, dw=W-pw-24, ds=Math.min(1,dw/1280);
    w.style.width=Math.round(1280*ds)+"px"; w.style.height=H+"px"; f.style.width="1280px"; f.style.height=Math.round(H/ds)+"px"; f.style.transform="scale("+ds+")";
    w2.style.width=pw+"px"; w2.style.height=H+"px"; f2.style.width="390px"; f2.style.height=Math.round(H/ps)+"px"; f2.style.transform="scale("+ps+")"; return }
  if(HS.device==="phone"){ var pw=mob?W:Math.min(390,W-20); w.style.width=pw+"px"; w.style.height=H+"px"; f.style.width=pw+"px"; f.style.height=H+"px"; f.style.transform="none" }
  else { var sc=Math.min(1,W/1280); w.style.width=Math.round(1280*sc)+"px"; w.style.height=H+"px"; f.style.width="1280px"; f.style.height=Math.round(H/sc)+"px"; f.style.transform="scale("+sc+")" } }
function hsDirtyUI(){ var st=$("#hsState"), sv=$("#hsSave"), d=hsDirty(), ds=HS._draftState, ads=hsAdDirty();
  var tx=!d?hsT("clean"):(ds==="pending"||ds==="saving")?hsT("dSaving"):ds==="fail"?hsT("dFail"):ads&&hsDraftEmpty()?hsT("dirty")+" · "+hsT("dAds"):hsT("dSaved");
  if(st){ st.classList.toggle("dirty",d); st.classList.toggle("fail",ds==="fail"); st.querySelector("span").textContent=tx; st.title=tx } if(sv) sv.disabled=!d;
  // leaving the page only needs a warning while something exists nowhere but in this tab
  window.onbeforeunload = (ads || ds==="pending" || ds==="saving" || ds==="fail") ? function(){ return true } : null }
function hsRenderInsp(){ var el=$("#hsInsp"); if(el) el.innerHTML=hsInspectorHtml() }
function hsRenderOutline(){ var el=$("#hsOutline"); if(el) el.innerHTML=hsOutlineHtml() }
async function hsUpload(file,folder){ if(!DB) throw new Error("no client"); var isVideo=/^video\//.test(file.type);
  if(isVideo && file.size>8*1048576) throw new Error(GX("videoTooBig").replace("{mb}",8)); if(!isVideo && file.size>12*1048576) throw new Error(GX("imageTooBig")); var path=(isVideo?"videos/":"photos/")+folder+"/"+Date.now()+"_"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_"); var body=file, ct=file.type;
  if(!isVideo && file.type!=="image/gif"){ var raw=await new Promise(function(res,rej){ var r=new FileReader(); r.onload=function(){res(r.result)}; r.onerror=function(){rej(new Error("read"))}; r.readAsDataURL(file) }); body=await shrink(raw,1600,0.85); ct="image/jpeg" }   // a GIF goes up as it is, so it keeps moving (2026-10-30)
  var up=await storageUpload(path,body,{contentType:ct,upsert:false}); if(up.error) throw up.error; return DB.storage.from("photos").getPublicUrl(path).data.publicUrl }
// ⋯ menu of one home section: show/hide, move one step / to an end, restore its default titles
function hsMovable(){ return [].map.call($$("#hsOutline [data-hsdk]"),function(r){ return r.dataset.hsdk }) }
function hsMenuOpen(btn,kbd){ var k=btn.dataset.hsmenu, m=$("#hsMenu"); if(!m) return; if(!m.hidden && m.dataset.k===k){ hsMenuClose(); return } hsGalClose();
  var keys=hsMovable(), i=keys.indexOf(k), on=hsSecOn(k), ic=function(p){ return '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+p+'"/></svg>' };
  var row=function(act,label,icon,dis,cls){ return '<button type="button" role="menuitem" data-hsm="'+act+'"'+(dis?' disabled':'')+(cls?' class="'+cls+'"':'')+'>'+icon+'<span>'+label+'</span></button>' };
  m.dataset.k=k; m.innerHTML=
    row("eye",hsT(on?"m_hide":"m_show"),on?HS_ICO_EYEOFF:AICO.eye)+'<hr>'+
    row("up",hsT("m_up"),ic("M12 19V5M6 11l6-6 6 6"),i<=0)+row("down",hsT("m_down"),ic("M12 5v14M6 13l6 6 6-6"),i<0||i>=keys.length-1)+
    row("top",hsT("m_top"),ic("M6 4h12M12 20V8M7 13l5-5 5 5"),i<=0)+row("bottom",hsT("m_bottom"),ic("M6 20h12M12 4v12M7 11l5 5 5-5"),i<0||i>=keys.length-1)+
    (HS_TEXTS[k]?'<hr>'+row("reset",hsT("m_reset"),ic("M4 4v6h6M20 12a8 8 0 0 1-14.9 4M4 10a8 8 0 0 1 14.9-4")):'');
  m.hidden=false; btn.classList.add("on"); btn.setAttribute("aria-expanded","true");
  var r=btn.getBoundingClientRect(), mw=m.offsetWidth, mh=m.offsetHeight, rtl=document.documentElement.dir!=="ltr";
  var left=rtl?r.right-mw:r.left; left=Math.max(8,Math.min(innerWidth-mw-8,left)); var top=r.bottom+4; if(top+mh>innerHeight-8) top=Math.max(8,r.top-mh-4);
  m.style.left=left+"px"; m.style.top=top+"px"; if(kbd){ var first=m.querySelector("button:not([disabled])"); if(first) try{ first.focus() }catch(x){} } }
function hsMenuClose(){ var m=$("#hsMenu"); if(!m||m.hidden) return; m.hidden=true; $$("[data-hsmenu].on").forEach(function(b){ b.classList.remove("on"); b.setAttribute("aria-expanded","false") }) }
async function hsMenuAct(k,act){ var keys=hsMovable(), i=keys.indexOf(k); hsMenuClose();
  if(act==="eye"){ var key=HS_EYE[k]||("x:home_"+k+"_on"); hsSet(key,!hsSecOn(k)); hsPush(true); hsRenderOutline(); hsRenderInsp(); return }
  if(act==="up" && i>0) return hsMoveSection(k,keys[i-1]);
  if(act==="down" && i>=0 && i<keys.length-1) return hsMoveSection(k,keys[i+2]||null);
  if(act==="top" && i>0) return hsMoveSection(k,keys[0]);
  if(act==="bottom" && i>=0 && i<keys.length-1) return hsMoveSection(k,null);
  if(act==="reset" && HS_TEXTS[k]){ if(!(await admAsk(hsT("m_resetQ")))) return; HS_TEXTS[k].forEach(function(f){ hsSet("x:"+k+"_"+f[1]+"_"+hsLang(),null) }); hsPush(true); hsRenderInsp() } }
// «إضافة قسم»: the page's ready-made sections that are hidden now; picking one shows it at the chosen place
function hsGalOpen(kbd){ var g=$("#hsGal"); if(!g) return; hsMenuClose(); hsHistClose();
  var keys=hsMovable(), shown=keys.filter(hsSecOn), hidden=keys.filter(function(k){ return !hsSecOn(k) }), ICO=hsSecIcons();
  var def=(shown.indexOf(HS.sel)>-1)?HS.sel:(shown[shown.length-1]||"");
  var nm=function(k){ var it=$('#hsOutline [data-hssel="'+k+'"] .hs-name'); return it?(it.childNodes[0]?it.childNodes[0].textContent:it.textContent).trim():hsT(k) };
  g.innerHTML='<div class="hs-gal-h"><b>'+hsT("addSec")+'</b><button type="button" class="hs-gal-x" data-hsgalx aria-label="'+hsT("close")+'">×</button></div>'+
    '<label class="hs-gal-after">'+hsT("addAfter")+' <select id="hsGalAfter"><option value="">'+hsT("addTop")+'</option>'+shown.map(function(k){ return '<option value="'+k+'"'+(k===def?' selected':'')+'>'+esc(nm(k))+'</option>' }).join("")+'</select></label>'+
    '<div class="hintx hs-gal-hint">'+hsT(hidden.length?"addHint":"addNone")+'</div>'+
    '<div class="hs-gal-g">'+hidden.map(function(k){ return '<button type="button" class="hs-tile" data-hsgal="'+k+'"><span class="hs-tile-ic">'+(ICO[k]||AICO.listings)+'</span><b>'+esc(nm(k))+'</b><small>'+hsT("d_"+k)+'</small></button>' }).join("")+'</div>';
  g.hidden=false; var r=$("#hsRoot"); if(r) r.classList.add("hs-galopen"); if(kbd){ var f=g.querySelector(".hs-tile,select"); if(f) try{ f.focus() }catch(x){} } }
function hsGalClose(){ var g=$("#hsGal"); if(g) g.hidden=true; var r=$("#hsRoot"); if(r) r.classList.remove("hs-galopen") }
function hsGalAdd(k){ var after=($("#hsGalAfter")||{}).value||"", keys=hsMovable().filter(function(x){ return x!==k }), before;
  if(!after) before=keys[0]||null; else { var i=keys.indexOf(after); before=i<0?null:(keys[i+1]||null) }
  hsSet(HS_EYE[k]||("x:home_"+k+"_on"),true); hsGalClose(); hsMoveSection(k,before);
  HS.sel=k; HS.selBy[HS.page]=k; hsRenderOutline(); hsRenderInsp(); hsView("item"); setTimeout(hsScrollTo,450) }
// version history: the current draft, then every publish (newest first); «استرجاع» loads one back as a draft
function hsHistClose(){ var p=$("#hsHistP"); if(p) p.hidden=true }
function hsHistOpen(){ var p=$("#hsHistP"); if(!p) return; hsGalClose(); hsMenuClose(); if(!p.hidden){ hsHistClose(); return }
  var head='<div class="hs-gal-h"><b>'+hsT("hist")+'</b><button type="button" class="hs-gal-x" data-hshx aria-label="'+hsT("close")+'">×</button></div><div class="hintx hs-gal-hint">'+hsT("histHint")+'</div>';
  p.innerHTML=head+'<div class="hs-vlist"><div class="hintx" style="padding:16px">'+t("loading")+'</div></div>'; p.hidden=false;
  rpc("bk_admin_versions",{p_token:ADM.token,p_country:COUNTRY}).then(function(list){ list=list||[]; if(p.hidden) return;
    var full=function(iso){ try{ return new Date(iso).toLocaleString(L==="ar"?"ar":L,{dateStyle:"medium",timeStyle:"short"}) }catch(e){ return iso } };
    var rows=(hsDirty()?'<div class="hs-ver now"><i></i><div><b>'+hsT("histNow")+'</b><small>'+hsT("histNowSub")+'</small></div></div>':'')+
      list.map(function(v,i){ var live=i===0&&v.kind==="publish", title=v.kind==="original"?hsT("histOrig"):(v.label||hsT("histPub"));
        return '<div class="hs-ver'+(live?' live':'')+'"><i></i><div><b>'+esc(title)+'</b><small title="'+esc(full(v.created_at))+'">'+esc(full(v.created_at))+(v.who?' · '+esc(v.who):'')+(live?' · '+hsT("histLive"):'')+'</small></div>'+
          (live?'':'<button type="button" class="ab" data-hsver="'+v.id+'">'+hsT("histLoad")+'</button>')+'</div>' }).join("");
    p.querySelector(".hs-vlist").innerHTML=rows||'<div class="hintx" style="padding:16px">'+hsT("histEmpty")+'</div>' }).catch(function(e){ var l=p.querySelector(".hs-vlist"); if(l) l.innerHTML='<div class="hintx" style="padding:16px;color:var(--danger)">'+esc(e.message||"error")+'</div>' }) }
async function hsHistLoad(id, btn){ if(hsDirty() && !(await admAsk(hsT("histLoadQ")))) return; if(btn) btn.disabled=true;
  rpc("bk_admin_version_get",{p_token:ADM.token,p_id:id}).then(function(v){ var d=hsDraftFromSnapshot((v&&v.snapshot)||{}), m=$("#hsMsg");
    if(!Object.keys(d.site).length && !Object.keys(d.extras).length){ if(m) m.textContent=hsT("histSame"); if(btn) btn.disabled=false; return }
    HS.draft=d; HS.adDraft={}; HS.adNew=null; HS.bDraft=null; HS.bBefore=null;
    var t0=""; try{ t0=new Date(v.created_at).toLocaleDateString(L==="ar"?"ar":L,{dateStyle:"medium"}) }catch(e){} HS._restoreLbl=hsT("lblRestore").replace("{t}",t0);
    hsDraftQueue(); hsRenderOutline(); hsRenderInsp(); hsPush(true); hsDirtyUI(); hsHistClose(); if(m) m.textContent=hsT("histLoaded") })
  .catch(function(e){ admAlert(e.message||"error"); if(btn) btn.disabled=false }) }
// put section k before section beforeKey (null = after the last movable one) in the home order, as a draft
function hsMoveSection(k, beforeKey){
  var ord=hsOrder(hsMerged().extras), i=ord.indexOf(k); if(i<0) return; ord.splice(i,1);
  if(beforeKey && beforeKey!==k){ var j=ord.indexOf(beforeKey); ord.splice(j<0?ord.length:j,0,k) }
  else { var movable=[].map.call($$("#hsOutline [data-hsdk]"),function(r){ return r.dataset.hsdk }).filter(function(x){ return x!==k }), last=movable[movable.length-1], p=last?ord.indexOf(last):-1; ord.splice(p<0?ord.length:p+1,0,k) }
  hsSet("x:home_order",ord); hsPush(true); hsRenderOutline() }
function hsDragStart(e, grip){
  var row=grip.closest("[data-hsdk]"), box=$("#hsOutline"), scroller=$("#hsSide"); if(!row||!box) return; e.preventDefault();
  var k=row.dataset.hsdk, y0=e.clientY, sc0=scroller?scroller.scrollTop:0, target=undefined, moved=false;
  var line=document.createElement("div"); line.className="hs-dropline";
  try{ grip.setPointerCapture(e.pointerId) }catch(x){}
  var rows=function(){ return [].slice.call(box.querySelectorAll("[data-hsdk]")).filter(function(r){ return r!==row }) };
  var move=function(ev){ var dy=ev.clientY-y0+(scroller?scroller.scrollTop-sc0:0); if(!moved && Math.abs(dy)<4) return; moved=true; row.classList.add("dragging"); row.style.transform="translateY("+dy+"px)";
    if(scroller){ var sr=scroller.getBoundingClientRect(); if(ev.clientY<sr.top+40) scroller.scrollTop-=8; else if(ev.clientY>sr.bottom-40) scroller.scrollTop+=8 }
    var list=rows(), before=null; for(var i=0;i<list.length;i++){ var r=list[i].getBoundingClientRect(); if(ev.clientY<r.top+r.height/2){ before=list[i]; break } }
    target=before?before.dataset.hsdk:null;
    if(before) before.parentNode.insertBefore(line,before); else { var last=list[list.length-1]; if(last) last.parentNode.insertBefore(line,last.nextSibling) } };
  var end=function(){ grip.removeEventListener("pointermove",move); grip.removeEventListener("pointerup",end); grip.removeEventListener("pointercancel",end);
    line.remove(); row.classList.remove("dragging"); row.style.transform="";
    if(moved && target!==undefined){ var keys=[].map.call(box.querySelectorAll("[data-hsdk]"),function(r){ return r.dataset.hsdk }), i=keys.indexOf(k), next=keys[i+1]||null; if(target!==next && target!==k) hsMoveSection(k,target) } };
  grip.addEventListener("pointermove",move); grip.addEventListener("pointerup",end); grip.addEventListener("pointercancel",end) }
function hsWire(){
  var root=$(".hs"); if(!root) return;
  var frame=$("#hsFrame");
  if(HS._onMsg) window.removeEventListener("message",HS._onMsg);
  HS._onMsg=function(e){ if(e.origin!==location.origin||!e.data) return; var d=e.data;
    if(d.type==="bk-preview-ready"){ hsPush(true); setTimeout(hsScrollTo,700); return }
    // a click on the page picks that part in the editor
    if(d.type==="bk-preview-pick"){ var k=String(d.key||""); if(!/^[\w:-]{1,40}$/.test(k) || !$('#hsOutline [data-hssel="'+k+'"]')) return; HS.sel=k; HS.selBy[HS.page]=k; hsRenderOutline(); hsRenderInsp();
      // a phone keeps the sheet down while a title is typed over in the page; any other part opens its settings and moves to the top
      if(hsMob() && d.text) hsView("item",true); else { hsView("item"); if(hsMob()) hsScrollTo(); else hsSendMap() } return }
    // a title typed over in the page: the same draft key its settings field writes
    if(d.type==="bk-preview-text"){ var fld=String(d.field||""); if(!/^x:[a-z]+_(eyebrow|h|sub|p)$/.test(fld)) return; var key=fld+"_"+hsLang(), v=String(d.value==null?"":d.value);
      hsSet(key, v.trim()===""?HS_EMPTY:v); var inp=$('#hsInsp [data-hsk="'+key+'"]'); if(inp) inp.value=v.trim()===""?"":v; return }
    if(d.type==="bk-preview-textdone"){ hsPush(true); return }
    if(d.type==="bk-preview-esc" && HS._onKey){ HS._onKey({key:"Escape"}); return } };
  window.addEventListener("message",HS._onMsg);
  frame.addEventListener("load",function(){ hsPush(true,800) });
  var frame2=$("#hsFrame2"); if(frame2) frame2.addEventListener("load",function(){ if(frame2.getAttribute("src")) hsPush(true,800) });
  hsFit(); if(HS._onResize) window.removeEventListener("resize",HS._onResize); HS._onResize=hsFit; window.addEventListener("resize",hsFit);
  var hsDropDrafts=function(){ HS.draft={site:{},extras:{}}; HS.adDraft={}; HS.adNew=null; HS.bDraft=null; HS.bBefore=null; HS.adPendingDel={}; HS.bPendingDel=[]; HS._restoreLbl=null; HS._draftState="pending"; hsDraftFlush() };
  // the country's draft from the server, once per opening: it comes back after a reload or on another device
  if(!HS._draftLoaded){ HS._draftLoaded=true; var ccL=COUNTRY;
    rpc("bk_admin_draft_get",{p_token:ADM.token,p_country:ccL}).then(function(r){ if(ccL!==COUNTRY || !r || !r.draft) return; var sd=r.draft.site||{}, xd=r.draft.extras||{};
      if(!Object.keys(sd).length && !Object.keys(xd).length) return; if(!hsDraftEmpty()) return;   // edits made meanwhile win
      HS.draft={site:sd,extras:xd}; HS.bDraft=null; HS._draftState="saved"; hsRenderOutline(); hsRenderInsp(); hsPush(true); hsDirtyUI();
      var m=$("#hsMsg"); if(m) m.textContent=hsT("dRestored").replace("{t}",(r.who?r.who+" · ":"")+when(r.updated_at)) }).catch(function(){}) }
  // «خروج»: back to the page the admin came from; unsaved edits are confirmed away first
  // «خروج» keeps the draft (it is on the server); only ad-square edits, which are not drafted, are confirmed away
  $("#hsExit").onclick=async function(){ if(hsAdDirty() && !(await admAsk(hsT("exitAds")))) return; HS.adDraft={}; HS.adNew=null; HS.adPendingDel={};
    try{ await hsDraftFlush() }catch(e){} HS.view="list"; window.onbeforeunload=null; var back=ADM._lastTab&&!HS_TABS[ADM._lastTab]&&canTab(ADM._lastTab)?ADM._lastTab:"dashboard"; ADM.tab=back; render(); try{ window.scrollTo(0,0) }catch(e){} };
  // the page picker moves between the editor's pages; drafts are shared by all of them, so nothing is lost
  $("#hsPage").onchange=function(){ var k=this.value; if(!HS_TABS[k]||!canTab(k)) return; HS.view="list"; ADM.tab=k; render() };
  if($("#hsCountry")) $("#hsCountry").onchange=async function(){ var c=this.value; if(hsAdDirty() && !(await admAsk(hsT("exitAds")))){ this.value=COUNTRY; return } HS.adDraft={}; HS.adNew=null; try{ await hsDraftFlush() }catch(e){} admPickCountry(c, ADM.tab) };
  // «⋯» holds the less-used actions (country, reload, open site, discard); on wide screens they sit in the bar
  // a notice clears itself after a few seconds
  var msgEl=$("#hsMsg"); if(msgEl && window.MutationObserver){ new MutationObserver(function(){ clearTimeout(HS._msgT); if(msgEl.textContent) HS._msgT=setTimeout(function(){ msgEl.textContent="" },7000) }).observe(msgEl,{childList:true,characterData:true,subtree:true}) }
  var more=$("#hsMore"), moreBtn=$("#hsMoreBtn");
  var setMore=function(open){ if(!more) return; more.classList.toggle("open",open); if(moreBtn) moreBtn.setAttribute("aria-expanded",open?"true":"false") };
  if(moreBtn) moreBtn.onclick=function(e){ e.stopPropagation(); setMore(!more.classList.contains("open")) };
  if(more) more.addEventListener("click",function(e){ if(e.target.closest("button,a")) setMore(false) });
  if(HS._onDocClick) document.removeEventListener("click",HS._onDocClick);
  HS._onDocClick=function(e){ if(more && more.classList.contains("open") && !e.target.closest("#hsMore,#hsMoreBtn")) setMore(false); var mn=$("#hsMenu"); if(mn && !mn.hidden && !e.target.closest("#hsMenu,[data-hsmenu]")) hsMenuClose() }; document.addEventListener("click",HS._onDocClick);
  // phone: the side column is a sheet over the page
  $("#hsSheetBtn").onclick=function(){ hsView("list"); hsSheet(true) };
  $("#hsHist").onclick=function(){ hsHistOpen() };
  $("#hsHistP").onclick=function(e){ if(e.target.closest("[data-hshx]")){ hsHistClose(); return } var b=e.target.closest("[data-hsver]"); if(b) hsHistLoad(+b.dataset.hsver, b) };
  $("#hsMenu").onkeydown=function(e){ if(e.key!=="ArrowDown"&&e.key!=="ArrowUp") return; e.preventDefault(); var b=[].slice.call(this.querySelectorAll("button:not([disabled])")), i=b.indexOf(document.activeElement); var n=b[(i+(e.key==="ArrowDown"?1:-1)+b.length)%b.length]; if(n) n.focus() };
  $("#hsMenu").onclick=function(e){ var a=e.target.closest("[data-hsm]"); if(!a||a.disabled) return; hsMenuAct(this.dataset.k, a.dataset.hsm) };
  $("#hsGal").onclick=function(e){ if(e.target.closest("[data-hsgalx]")){ hsGalClose(); return } var tl=e.target.closest("[data-hsgal]"); if(tl) hsGalAdd(tl.dataset.hsgal) };
  $("#hsSheetX").onclick=function(){ hsSheet(false) };
  // keyboard: Esc steps back (menu → settings → list → closed sheet)
  if(HS._onKey) document.removeEventListener("keydown",HS._onKey);
  HS._onKey=function(e){ if(e.key!=="Escape" || !$("#hsRoot")) return; if(more&&more.classList.contains("open")){ setMore(false); return } if(!$("#hsMenu").hidden){ hsMenuClose(); return } if(!$("#hsGal").hidden){ hsGalClose(); return } if(!$("#hsHistP").hidden){ hsHistClose(); return } if(HS.view==="item"){ hsView("list"); return } hsSheet(false) };
  document.addEventListener("keydown",HS._onKey);
  $("#hsDev").onclick=function(e){ var b=e.target.closest("button"); if(!b) return; var dv=b.dataset.dev;
    if(dv==="both"){ HS.layout="both"; var f2=$("#hsFrame2"); if(f2 && !f2.getAttribute("src")) f2.src=hsPvUrl() } else { HS.layout="one"; HS.device=dv; HS._devPicked=true }
    $$("#hsDev button").forEach(function(x){ x.classList.toggle("on",x===b) }); hsFit(); hsRenderInsp() };
  $("#hsLang").onclick=function(e){ var b=e.target.closest("button"); if(!b) return; HS.lang=b.dataset.lang; $$("#hsLang button").forEach(function(x){ x.classList.toggle("on",x===b) }); hsPush(true); hsRenderInsp() };
  $("#hsReload").onclick=function(){ frame.src=hsPvUrl()+"&r="+Date.now(); var f2=$("#hsFrame2"); if(f2 && f2.getAttribute("src")) f2.src=hsPvUrl()+"&r="+Date.now() };
  $("#hsDiscard").onclick=async function(){ if(!hsDirty() || !(await admAsk(GX("hsDiscardConfirm")))) return; hsDropDrafts(); if(HS.sel==="ad:new") HS.sel="row"; hsPush(true); hsRenderInsp(); hsRenderOutline(); hsDirtyUI() };
  $("#hsSave").onclick=async function(){ var btn=this, msg=$("#hsMsg"); var patch=Object.assign({},HS.draft.site); var ex={}; Object.keys(HS.draft.extras).forEach(function(k){ var v=HS.draft.extras[k]; ex[k]=(v===""||v===undefined)?null:v }); if(Object.keys(ex).length) patch.extras=ex;
    btn.disabled=true; btn.textContent=t("saving"); clearTimeout(HS._draftT); if(HS._draftP){ try{ await HS._draftP }catch(e){} }
    try{
      if(Object.keys(patch).length){ await rpc("bk_admin_publish",{p_token:ADM.token,p_country:COUNTRY,p_patch:patch,p_label:hsPublishLabel(patch)||null}); HS._draftState="clean"; HS._restoreLbl=null; HS._histCache=null;
        Object.keys(patch).forEach(function(k){ if(k==="extras"){ var cur=SITE.extras; if(typeof cur==="string"){ try{ cur=JSON.parse(cur) }catch(e){ cur={} } } cur=Object.assign({},cur||{},patch.extras); Object.keys(cur).forEach(function(kk){ if(cur[kk]===null) delete cur[kk] }); SITE.extras=cur } else SITE[k]=patch[k] });
        try{ localStorage.setItem(siteCacheKey(),JSON.stringify(SITE)) }catch(e){} }
      var adsChanged=false, codes=[], ids=Object.keys(HS.adDraft);
      for(var i=0;i<ids.length;i++){ var a=hsAdRow(ids[i]); if(!a) continue; var rr=await rpc("bk_admin_save_ad",hsAdPayload(a)); if(rr&&rr.code) codes.push(rr.code); adsChanged=true; (HS.adPendingDel[ids[i]]||[]).forEach(function(u){ replaceStorageFile(u) }) }
      if(HS.adNew){ var rn=await rpc("bk_admin_save_ad",hsAdPayload(Object.assign({id:"new"},HS.adNew))); if(rn&&rn.code) codes.push(rn.code); adsChanged=true }
      if(HS.bDraft && HS.bBefore){ for(var bi=0;bi<3;bi++){ var A=HS.bBefore[bi]||{items:[]}, B=HS.bDraft[bi]||{items:[]};
          var aU=A.enabled?(A.items||[]).map(function(x){return x.url}):[], bU=B.enabled?(B.items||[]).map(function(x){return x.url}):[];
          for(var k1=0;k1<bU.length;k1++){ if(aU.indexOf(bU[k1])===-1){ try{ var er=await rpc("bk_admin_engage",{p_token:ADM.token,p_country:COUNTRY,p_kind:"banner",p_ref_id:bi+1,p_ref_text:bU[k1],p_title:GX("engBannerN").replace("{n}",bi+1)}); if(er&&er.code) codes.push(er.code) }catch(e){} } }
          for(var k2=0;k2<aU.length;k2++){ if(bU.indexOf(aU[k2])===-1){ try{ await rpc("bk_admin_engage_end",{p_token:ADM.token,p_kind:"banner",p_ref_id:bi+1,p_ref_text:aU[k2],p_status:"ended"}) }catch(e){} } } } }
      if(adsChanged){ try{ ADM.adSlots=(await rpc("bk_admin_list_ads",{p_token:ADM.token,p_country:COUNTRY}))||[] }catch(e){} HS.adDraft={}; HS.adNew=null; HS.adPendingDel={}; if(HS.sel==="ad:new") HS.sel="row"; try{ await loadAdSlots() }catch(e){}
        hsPostAll({type:"bk-preview",reloadAds:true}) }
      HS.bPendingDel.forEach(function(u){ replaceStorageFile(u) }); HS.bPendingDel=[]; HS.bDraft=null; HS.bBefore=null; ADM._engDays=null;
      HS.draft={site:{},extras:{}}; applySectionGapVars(); applySiteExtras(); applyBannerSizeVar(); HS._draftState="clean"; if(msg) msg.textContent=hsT("published")+(codes.length?' · '+GX("engCodeIs")+' '+codes.join(", "):''); hsRenderOutline(); hsRenderInsp(); if(!adsChanged) hsPush(true);
    }catch(e){ if(msg) msg.textContent=pmErr(e) }
    btn.innerHTML=hsSaveLbl(); hsDirtyUI() };
  /* outline: select, eye, move */
  $("#hsOutline").onpointerdown=async function(e){
    if(e.button!==0 || e.target.closest("input,select,textarea")) return;
    var grip=e.target.closest("[data-hsdrag]"); if(grip){ hsDragStart(e,grip); return }
    var mb=e.target.closest("[data-hsmenu]"); if(mb){ e.preventDefault(); hsMenuOpen(mb); return }
    if(e.target.closest("#hsAddSec")){ e.preventDefault(); hsGalOpen(); return }
    var eye=e.target.closest("[data-hseye]"), mv=e.target.closest("[data-hsmv]"), it=e.target.closest("[data-hssel]");
    var aeye=e.target.closest("[data-hsaeye]"), amv=e.target.closest("[data-hsamv]"), beye=e.target.closest("[data-hsbeye]"), anew=e.target.closest("#hsAdNew");
    if(anew){ HS.adNew={id:"new",enabled:true,_mode:"upload"}; HS.sel="ad:new"; HS.selBy[HS.page]=HS.sel; hsDirtyUI(); hsRenderOutline(); hsRenderInsp(); hsView("item"); hsPush(true); return }
    if(aeye){ var id=aeye.dataset.hsaeye, a=hsAdRow(id); if(a){ hsAdSet(id,"enabled",a.enabled===false); hsPush(true); hsRenderOutline(); hsRenderInsp() } return }
    if(amv){ var p2=amv.dataset.hsamv.split(":"); amv.disabled=true; try{ await rpc("bk_admin_move_ad",{p_token:ADM.token,p_id:+p2[0],p_dir:p2[1]}); ADM.adSlots=(await rpc("bk_admin_list_ads",{p_token:ADM.token,p_country:COUNTRY}))||[]; try{ await loadAdSlots() }catch(e2){} }catch(err){} hsRenderOutline(); hsPush(true); return }
    if(beye){ var bi=+beye.dataset.hsbeye; hsBSet(bi,"enabled",!hsBDraft()[bi].enabled); hsPush(true); hsRenderOutline(); hsRenderInsp(); return }
    if(eye){ var k=eye.dataset.hseye; if(k==="hero_bg"){ if(HS.device==="phone"){ var curM=hsVal("x:hero_bg_type_m")||""; if((curM||hsVal("c:hero_bg_type")||"sketch")!=="none"){ hsSet("x:hero_bg_prev_m",curM); hsSet("x:hero_bg_type_m","none") } else hsSet("x:hero_bg_type_m",hsVal("x:hero_bg_prev_m")||"") }
        else { var cur=hsVal("c:hero_bg_type")||"sketch"; if(cur!=="none"){ hsSet("x:hero_bg_prev",cur); hsSet("c:hero_bg_type","none") } else hsSet("c:hero_bg_type",hsVal("x:hero_bg_prev")||"sketch") } }
      else { var key=k==="hero_text"?"c:hero_enabled":k==="hero_stats"?"c:stats_enabled":(HS_EYE[k]||("x:home_"+k+"_on")); var v=hsVal(key); var on=v===""?true:(v!==false&&v!=="false"); hsSet(key,!on) }
      hsPush(true); hsRenderOutline(); hsRenderInsp(); return }
    if(mv){ var p=mv.dataset.hsmv.split(":"), key2=p[0], dir=+p[1]; var ord=hsOrder(hsMerged().extras), i=ord.indexOf(key2), j=i+dir; if(i<0||j<0||j>=ord.length) return; ord.splice(i,1); ord.splice(j,0,key2); hsSet("x:home_order",ord); hsPush(true); hsRenderOutline(); return }
    if(it){ HS.sel=it.dataset.hssel; HS.selBy[HS.page]=HS.sel; hsRenderOutline(); hsRenderInsp(); hsView("item"); hsScrollTo() }
  };
  // a focused handle moves with the arrow keys (the same move the drag makes)
  $("#hsOutline").onkeydown=function(e){ if(e.key==="Enter"||e.key===" "){ var mk=e.target.closest("[data-hsmenu]"); if(mk){ e.preventDefault(); hsMenuOpen(mk,true); return } if(e.target.closest("#hsAddSec")){ e.preventDefault(); hsGalOpen(true); return } }
    var g=e.target.closest("[data-hsdrag]"); if(!g || (e.key!=="ArrowUp"&&e.key!=="ArrowDown")) return; e.preventDefault();
    var k=g.dataset.hsdrag, keys=[].map.call($$("#hsOutline [data-hsdk]"),function(r){ return r.dataset.hsdk }), i=keys.indexOf(k), j=i+(e.key==="ArrowUp"?-1:1); if(i<0||j<0||j>=keys.length) return;
    hsMoveSection(k, e.key==="ArrowUp"?keys[j]:(keys[j+1]||null)); var ng=$('#hsOutline [data-hsdrag="'+k+'"]'); if(ng) ng.focus() };
  /* inspector: every control writes the draft and updates the preview */
  var insp=$("#hsInsp"), tmr=null;
  var readEl=function(el,col){ var ty=el.dataset.hst; if(ty==="bool") return el.checked; if(ty==="num") return el.value===""?null:+el.value;
    if(ty==="date") return el.value ? new Date(el.value+(el.dataset.hsend==="1"?"T23:59:59":"T00:00:00")).toISOString() : null;
    var v=String(el.value); if(v.trim()==="") return el.dataset.hsdef!==undefined ? HS_EMPTY : (col?"":null); return v };
  var onEdit=function(el,now){ var rer=el.dataset.hsr==="1", k;
    if(el.dataset.hsk!==undefined){ k=el.dataset.hsk; hsSet(k,readEl(el,k.indexOf("c:")===0)) }
    else if(el.dataset.hsa!==undefined){ k="a:"+el.dataset.hsa; hsAdSet(HS.sel.slice(3),el.dataset.hsa,readEl(el,true)); rer=true }
    else if(el.dataset.hsb!==undefined){ k="b:"+el.dataset.hsb; var bv=readEl(el,true); if(bv==="") bv=null; hsBSet(+HS.sel.slice(2),el.dataset.hsb,bv); rer=true }
    else if(el.dataset.hsbi!==undefined){ var cfg=hsBDraft()[+HS.sel.slice(2)]; if(cfg.items[+el.dataset.hsbi]) cfg.items[+el.dataset.hsbi].link=el.value; hsBSet(+HS.sel.slice(2),"items",cfg.items); rer=true; k="bi" }
    else return;
    var lbl=insp.querySelector('[data-hsv="'+k+'"]'); if(lbl) lbl.textContent=el.value+(el.dataset.hsunit||"");
    clearTimeout(tmr); tmr=setTimeout(function(){ hsPush(rer) }, now?0:(rer?220:40)) };
  var SEL="[data-hsk],[data-hsa],[data-hsb],[data-hsbi]";
  insp.oninput=function(e){ var el=e.target.closest(SEL); if(el && el.type!=="checkbox" && el.type!=="radio" && el.tagName!=="SELECT") onEdit(el,false) };
  insp.onchange=function(e){ var el=e.target.closest(SEL);
    if(el){ onEdit(el,true); var d=el.dataset; if(d.hsk==="c:hero_bg_type"||d.hsa==="_mode"||d.hsa==="enabled"||d.hsa==="linked_listing_id"||d.hsb==="size"||d.hsb==="sizeM"||d.hsb==="textEnabled"||d.hsb==="enabled") hsRenderInsp(); hsRenderOutline() }
    var up=e.target.closest("[data-hsup]"); if(up && up.files && up.files[0]){ var key=up.dataset.hsup, msg=up.closest(".fl").querySelector(".hs-upmsg"); if(msg) msg.textContent=hsT("uploading"); up.disabled=true;
      hsUpload(up.files[0],up.dataset.hsfolder).then(function(url){ hsSet(key,url); hsPush(true); hsRenderInsp() }).catch(function(err){ if(msg) msg.textContent=err.message||"error"; up.disabled=false }); return }
    var aup=e.target.closest("[data-hsaup]"); if(aup && aup.files && aup.files.length){ var files=Array.prototype.slice.call(aup.files), amsg=aup.closest(".fl").querySelector(".hs-upmsg"), id=HS.sel.slice(3); aup.disabled=true;
      (async function(){ try{ if(files.length>1 && files.some(function(f){ return /^video\//.test(f.type) })) throw new Error(t("adNoMultiVideo"));
          var urls=[], anyVideo=false; for(var i=0;i<files.length;i++){ var f=files[i], isV=/^video\//.test(f.type); if(isV) anyVideo=true; if(isV && f.size>adVideoMaxMb()*1048576) throw new Error(GX("adVideoTooBig").replace("{mb}",(f.size/1048576).toFixed(0)).replace("{max}",adVideoMaxMb()));
            if(amsg) amsg.textContent=hsT("uploading")+" "+(i+1)+"/"+files.length; urls.push(await hsUpload(f,"ads")) }
          var a=hsAdRow(id)||{}; var old=[].concat(a.image_url?[a.image_url]:[],a.image_urls||[]); if(old.length && id!=="new") (HS.adPendingDel[id]=HS.adPendingDel[id]||[]).push.apply(HS.adPendingDel[id],old);
          var single=anyVideo&&urls.length===1; hsAdSet(id,"image_url",urls[0]||null); hsAdSet(id,"image_urls",single?[]:urls); hsAdSet(id,"media_type",single?"video":"image"); hsAdSet(id,"_mode","upload");
          hsPush(true); hsRenderInsp(); hsRenderOutline() }catch(err){ if(amsg) amsg.textContent=err.message||"error"; aup.disabled=false } })(); return }
    var bup=e.target.closest("[data-hsbup]"); if(bup && bup.files && bup.files.length){ var bfiles=Array.prototype.slice.call(bup.files), bmsg=bup.closest(".fl").querySelector(".hs-upmsg"), bi=+HS.sel.slice(2); bup.disabled=true;
      (async function(){ try{ for(var i=0;i<bfiles.length;i++){ var f=bfiles[i], isV=/^video\//.test(f.type), isGif=f.type==="image/gif"; if(bmsg) bmsg.textContent=hsT("uploading")+" "+(i+1)+"/"+bfiles.length;
            var path=(isV?"videos/banners/":"photos/banners/")+Date.now()+"_"+i+"_"+f.name.replace(/[^a-zA-Z0-9._-]/g,"_"), body=f, ct=f.type;
            if(!isV && !isGif){ var raw=await new Promise(function(res,rej){ var r=new FileReader(); r.onload=function(){res(r.result)}; r.onerror=function(){rej(new Error("read"))}; r.readAsDataURL(f) }); body=await shrink(raw,1600,0.85); ct="image/jpeg" }
            var upr=await storageUpload(path,body,{contentType:ct,upsert:false}); if(upr.error) throw upr.error;
            hsBDraft()[bi].items.push({type:isV?"video":"image",url:DB.storage.from("photos").getPublicUrl(path).data.publicUrl,link:""}) }
          hsBSet(bi,"items",hsBDraft()[bi].items); hsPush(true); hsRenderInsp(); hsRenderOutline() }catch(err){ if(bmsg) bmsg.textContent=err.message||"error"; bup.disabled=false } })(); return } };
  insp.onclick=async function(e){
    if(e.target.closest("[data-hsback]")){ hsView("list"); return }
    var dfb=e.target.closest("[data-hsdefault]"); if(dfb){ var dk=dfb.dataset.hsdefault; hsSet(dk, dk.indexOf("c:")===0?"":null); hsPush(true); hsRenderInsp(); return }
    if(e.target.closest("[data-hsdevtog]")){ HS.device=HS.device==="phone"?"desk":"phone"; HS._devPicked=true;
      if(!hsBoth()){ HS.layout="one"; $$("#hsDev button").forEach(function(x){ x.classList.toggle("on",x.dataset.dev===HS.device) }) } hsFit(); hsRenderInsp(); return }
    var c=e.target.closest("[data-hsclear]"); if(c){ hsSet(c.dataset.hsclear,null); hsPush(true); hsRenderInsp(); return }
    var bc=e.target.closest("[data-hsbclear]"); if(bc){ hsBSet(+HS.sel.slice(2),bc.dataset.hsbclear,null); hsPush(true); hsRenderInsp(); return }
    var brm=e.target.closest("[data-hsbrm]"); if(brm){ var bi=+HS.sel.slice(2), removed=hsBDraft()[bi].items.splice(+brm.dataset.hsbrm,1); if(removed[0]) HS.bPendingDel.push(removed[0].url); hsBSet(bi,"items",hsBDraft()[bi].items); hsPush(true); hsRenderInsp(); hsRenderOutline(); return }
    var ac=e.target.closest("[data-hsaclear]"); if(ac){ var id=HS.sel.slice(3), a=hsAdRow(id)||{}; var old=[].concat(a.image_url?[a.image_url]:[],a.image_urls||[]); if(old.length && id!=="new") (HS.adPendingDel[id]=HS.adPendingDel[id]||[]).push.apply(HS.adPendingDel[id],old); hsAdSet(id,"image_url",null); hsAdSet(id,"image_urls",[]); hsAdSet(id,"media_type","image"); hsPush(true); hsRenderInsp(); hsRenderOutline(); return }
    var del=e.target.closest("#hsAdDel"); if(del){ if(!(await admAsk(t("confirmDel")))) return; var did=HS.sel.slice(3); del.disabled=true; var adRow=hsAdRow(did)||{}, adMedia=[].concat(adRow.image_url?[adRow.image_url]:[],adRow.image_urls||[]).map(function(u){ return storagePathFromUrl(u) }).filter(Boolean); try{ await rpc("bk_admin_delete_ad",{p_token:ADM.token,p_id:+did}); if(adMedia.length){ try{ await storageTrash(adMedia) }catch(e3){} } delete HS.adDraft[did]; ADM.adSlots=(await rpc("bk_admin_list_ads",{p_token:ADM.token,p_country:COUNTRY}))||[]; try{ await loadAdSlots() }catch(e2){} HS.sel="row"; HS.selBy[HS.page]=HS.sel; hsRenderOutline(); hsRenderInsp(); hsPush(true); hsDirtyUI() }catch(err){ admAlert(err.message||"error"); del.disabled=false } return }
    var ar=e.target.closest("[data-arange]"); if(ar){ ADM.range=+ar.dataset.arange; ADM._anLoaded=false; render(); return }
    var g=e.target.closest("[data-hsgo]"); if(g){ if(hsDirty() && !(await admAsk(hsT("dirty")))) return; HS.draft={site:{},extras:{}}; HS.adDraft={}; HS.adNew=null; HS.bDraft=null; window.onbeforeunload=null; ADM.tab=g.dataset.hsgo; render() } };
  hsDirtyUI();
}
// each stats card opens its details: "tab" or "tab|the heading of the card to scroll to" (owner, 2026-10-17)
function kpiGoOf(k){ return {now:"stats|"+t("onlineUsersH"), views:"stats|"+GX("chVisits"), visitors:"stats|"+GX("chVisits"), lviews:"stats|"+GX("topListingsH"), users:"users", listings:"listings",
  contacts:"stats|"+GX("contactKindsH"), adclicks:"stats|"+GX("topAdsH"), adviews:"stats|"+GX("topAdsH"), saves:"stats|"+GX("topListingsH"), active:"stats|"+GX("usersActH")}[k]||"" }
function admKpiGo(v){ var p=String(v||"").split("|"), tab=p[0], title=p.slice(1).join("|"); if(!tab || !canTab(tab)) return;
  if(tab!==ADM.tab) admGo(tab); if(ADM.tab!==tab || !title) return;
  var tries=0; (function seek(){ var h=[].slice.call(document.querySelectorAll(".adm .acontent .blk > h3")).filter(function(x){ return x.textContent.trim().indexOf(title)===0 })[0];
    if(!h){ if(++tries<40) setTimeout(seek,150); return }   // the analytics load after the page opens
    var b=h.parentElement; b.classList.remove("folded"); var y=b.getBoundingClientRect().top+window.scrollY-130; try{ window.scrollTo({top:y,behavior:"smooth"}) }catch(e){ window.scrollTo(0,y) }
    b.classList.add("kgo-hit"); setTimeout(function(){ b.classList.remove("kgo-hit") },1800) })() }
function kpiCard(label,cur,prev,color,sparkKey,go){
  var c=+cur||0, p=+prev||0, pct = p ? Math.round((c-p)/p*100) : (c?100:0), up=c>=p;
  var spark = sparkKey && ADM.an && ADM.an.series ? svgSpark(ADM.an.series, sparkKey, color||"var(--navy)") : "";
  var g=go?kpiGoOf(go):""; return '<div class="kpi'+(g?' kgo':'')+'"'+(g?' data-kgo="'+esc(g)+'" role="link" tabindex="0" title="'+esc(label)+'"':'')+'><div class="kpi-l">'+label+(g?'<span class="kgo-ar" aria-hidden="true">‹</span>':'')+'</div><div class="kpi-v ltr" '+(color?'style="color:'+color+'"':'')+'>'+fmtN(c)+'</div>'+
    (prev!==undefined && prev!==null ? '<div class="kpi-d '+(up?"up":"down")+'"><span class="ltr">'+(up?"▲":"▼")+' '+Math.abs(pct)+'%</span> <small>'+GX("vsPrev")+'</small></div>' : '')+spark+'</div>' }
// owner-only card (2026-12-11, Samer: "only for me"): listings on the site by state. The server answers only a super admin.
function ownerListingsCard(){
  if(!ADM.isSuper) return "";
  var T=function(o){ return o[L]||o.en }, c=ADM._lc;
  var H=T({ar:"إعلانات الموقع",en:"Listings on the site",de:"Inserate auf der Seite"}), me=T({ar:"لك وحدك",en:"Only you",de:"Nur für Sie"});
  var body;
  if(ADM._lcErr) body='<div class="adashempty">'+esc(ADM._lcErr)+'</div>';
  else if(!c) body='<div class="adashempty">'+t("loading")+'</div>';
  else body='<div class="kpis olc-kpis">'+
      kpiCard(T({ar:"منشور الآن",en:"Live now",de:"Jetzt online"}),c.live,null,"var(--navy)",null,"listings")+
      kpiCard(T({ar:"للبيع",en:"For sale",de:"Zu verkaufen"}),c.sale,null,"var(--gold)")+
      kpiCard(T({ar:"للإيجار",en:"For rent",de:"Zu vermieten"}),c.rent,null,"#2563EB")+
      kpiCard(T({ar:"جديد آخر 7 أيام",en:"New, last 7 days",de:"Neu, letzte 7 Tage"}),c.new7,null,"var(--ok)")+
      kpiCard(T({ar:"مخفي",en:"Hidden",de:"Versteckt"}),c.hidden,null,"var(--grey)")+
      kpiCard(T({ar:"مبيوع",en:"Sold",de:"Verkauft"}),c.sold,null,"#7C3AED")+
      kpiCard(T({ar:"موقّف مؤقتاً",en:"Paused",de:"Pausiert"}),c.paused,null,"#D97706")+
      kpiCard(T({ar:"المجموع بقاعدة البيانات",en:"Total in the database",de:"Gesamt in der Datenbank"}),c.total,null,"var(--navy)")+
    '</div>';
  return '<div class="blk" id="olcBlk" style="margin-top:16px"><h3>'+esc(H)+' <span class="chip gold" style="font-size:11px;margin-inline-start:6px">🔒 '+esc(me)+'</span></h3><div class="in">'+body+'</div></div>' }
function syncOwnerListings(force){
  if(!ADM.isSuper || !ADM.token || (ADM._lcLoaded && !force)) return; ADM._lcLoaded=true;
  rpcScoped("bk_admin_listing_counts",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM._lc=r||null; ADM._lcErr=""; var b=document.getElementById("olcBlk"); if(b) b.outerHTML=ownerListingsCard(); else render() })
    .catch(function(e){ ADM._lc=null; ADM._lcErr=(e&&e.message)||"error"; var b=document.getElementById("olcBlk"); if(b) b.outerHTML=ownerListingsCard() });
}
function kpiGrid(an,full){
  var k=an.kpi||{};
  return '<div class="kpis">'+
    '<div id="kpiVisNow">'+kpiCard(GX("kVisitorsNow"),(ADM.vis||{}).total,null,"#D97706",null,"now")+'</div>'+
    kpiCard(GX("kViews"),k.views,k.views_prev,"var(--navy)","views","views")+
    kpiCard(GX("kVisitors"),k.visitors,k.visitors_prev,"#2563EB","visitors","visitors")+
    kpiCard(GX("kListingViews"),k.listing_views,k.listing_views_prev,"#7C3AED",null,"lviews")+
    kpiCard(GX("kNewUsers"),k.new_users,k.new_users_prev,"var(--ok)","new_users","users")+
    kpiCard(GX("kNewListings"),k.new_listings,k.new_listings_prev,"var(--gold)","new_listings","listings")+
    kpiCard(GX("kContacts"),k.contacts,k.contacts_prev,"#0EA5A0","contacts","contacts")+
    kpiCard(GX("kAdClicks"),k.ad_clicks,k.ad_clicks_prev,"#D9463A","ad_clicks","adclicks")+
    (full ? kpiCard(GX("kAdViews"),k.ad_views,null,"#8A6522",null,"adviews")+kpiCard(GX("kSaves"),k.saves,null,"#DB2777",null,"saves")+kpiCard(GX("kActiveUsers"),k.active_users,null,"var(--ok)",null,"active") : '')+
  '</div>' }
function adminEngageBody(){
  var all=ADM.eng, q=(ADM.eq||"").toLowerCase().trim();
  var R=[[7,GX("r7")],[30,GX("r30")],[90,GX("r90")],[365,GX("r365")],[0,GX("r0")]], cur=ADM.erange==null?30:ADM.erange;
  var head='<div class="dash-top"><div class="arange">'+R.map(function(r){ return '<button type="button" class="'+(cur===r[0]?"on":"")+'" data-erange="'+r[0]+'">'+r[1]+'</button>' }).join("")+'</div>'+
    '<input class="asearch" id="engQ" dir="auto" data-allow-autofill placeholder="'+esc(GX("engSearchPH"))+'" value="'+escOnce(ADM.eq||"")+'" style="max-width:340px">'+
    '<button type="button" class="ab" id="engAddBtn" style="margin-inline-start:auto">'+GX("engManual")+'</button></div>'+
    '<div class="hintx" style="margin-bottom:14px">'+GX("engHint")+'</div>'+
    (ADM.engLastCode?'<div class="ecodebox" style="margin-bottom:14px">'+GX("engCodeIs")+' <b class="ltr">'+esc(ADM.engLastCode)+'</b> <button type="button" class="ab" data-ecopy="'+esc(ADM.engLastCode)+'">'+GX("engCopy")+'</button></div>':'')+
    (ADM.engAdd ? engAddForm() : '');
  if(!all) return head+'<div class="blk"><div class="in adashempty">'+(ADM.engErr||t("loading"))+'</div></div>';
  var rows=all.filter(function(e){ if(!q) return true; var o=e.obj||{}; return admNormQ([e.code,e.client_name,e.title,e.ref_text,e.phone,e.notes,o.poster,o.sponsor,o.ref,o.label].join(" ")).indexOf(admNormQ(q))>-1 });
  var live=function(k){ return rows.filter(function(e){ return e.kind===k && (e.live||e.scheduled) }) }, hist=function(k){ return rows.filter(function(e){ return e.kind===k && !(e.live||e.scheduled) }) };
  var kpis='<div class="kpis" style="margin-bottom:16px">'+["featured","ad","banner"].map(function(k){ return '<div class="kpi"><div class="kpi-l">'+engKindLabel(k)+' · '+GX("engLive")+'</div><div class="kpi-v ltr">'+live(k).length+'</div><div class="kpi-d"><small>'+GX("engHistory")+': <span class="ltr">'+hist(k).length+'</span></small></div></div>' }).join("")+'</div>';
  var sec=function(k,ico){ var lv=live(k), hs=hist(k); return '<div class="blk" style="margin-top:16px"><h3>'+ico+' '+engKindLabel(k)+' <span class="n">'+lv.length+'</span></h3><div class="in eng-in">'+
    '<div class="esub">'+GX("engLive")+'</div>'+(lv.length?'<div class="elist">'+lv.map(engRow).join("")+'</div>':'<div class="adashempty">'+GX("engNoneLive")+'</div>')+
    '<div class="esub">'+GX("engHistory")+' · '+(cur===0?GX("r0"):R.filter(function(r){ return r[0]===cur })[0][1])+'</div>'+(hs.length?'<div class="elist">'+hs.slice(0,admShown("eng_"+k)).map(engRow).join("")+'</div>'+admMoreBtn(hs.length,admShown("eng_"+k),"eng_"+k):'<div class="adashempty">'+GX("engEmpty")+'</div>')+'</div></div>' };
  return head+kpis+sec("featured",AICO.star)+sec("ad",AICO.ads)+sec("banner",AICO.banner);
}
function adminDashboardBody(s){
  if(!can("stats.view")) return adminDashboardLite(s);   // the full dashboard is built on analytics, which needs stats.view
  var an=ADM.an;
  var head=admScopeNote()+'<div class="dash-top">'+rangeTabs()+'<span class="hintx">'+(an?'':(ADM.anErr?ADM.anErr:t("loading")))+'</span></div>';
  if(!an) return head+'<div class="blk"><div class="in adashempty">'+t("loading")+'</div></div>';
  var alerts='<div class="blk"><h3>'+t("recentAlertsH")+'</h3><div class="in">'+((ADM.alerts&&ADM.alerts.length) ? '<div class="onlinelist">'+ADM.alerts.slice(0,5).map(function(n){
       var lbl = n.title==="new_feedback"?t("newFeedbackAlert"):n.title==="new_report"?t("newReportAlert"):n.title;
       return '<a class="onlinerow" data-goto="'+(n.link||"").replace("/#/admin:","")+'"><span class="onlinedot" style="background:'+(n.is_read?"var(--light)":"var(--danger)")+'"></span><span style="font-size:13px">'+lbl+'</span><span class="ltr" style="margin-inline-start:auto;color:var(--light);font-size:11px">'+when(n.created_at)+'</span></a>' }).join("")+'</div>' : '<div class="adashempty">'+t("noAlerts")+'</div>')+'</div></div>';
  var due=ADM._promoDue||[];
  var dueBlock=due.length?'<div class="blk" style="margin-top:16px"><h3>📣 '+GX("socialDueH")+' <span class="n">'+due.length+'</span></h3><div class="in"><div class="onlinelist">'+
    due.slice(0,8).map(function(p){ return '<a class="onlinerow" data-socialduegoto="'+p.listing_id+'">'+(p.cover?'<img src="'+esc(p.cover)+'" style="width:28px;height:28px;object-fit:cover;border-radius:6px;margin-inline-end:6px">':'')+'<span style="font-size:13px">'+esc(p.ref||p.listing_id)+(p.gov?' · '+esc(p.gov):'')+'</span><span class="ltr" style="margin-inline-start:auto;color:var(--light);font-size:11px">'+when(p.due_at)+'</span></a>' }).join("")+'</div></div></div>':'';
  return head+kpiGrid(an,false)+ownerListingsCard()+scopeCountriesBlocks(an)+dueBlock+
    '<div class="blk" style="margin-top:16px"><h3>'+GX("chVisits")+'</h3><div class="in">'+svgLine(an.series,["views","visitors"],["#14213D","#2563EB"],[GX("kViews"),GX("kVisitors")])+'</div></div>'+
    '<div class="agrid2" style="margin-top:16px">'+
      '<div class="blk"><h3>'+GX("topListingsH")+'<button class="ab" data-atab="stats" style="margin-inline-start:auto">'+t("openFullAnalytics")+'</button></h3><div class="in" style="padding:0">'+topListingsTable(an,6)+'</div></div>'+
      '<div class="blk"><h3>'+GX("topAdsH")+'</h3><div class="in" style="padding:0">'+adsPerfTable(an,false)+'</div></div>'+
    '</div>'+
    '<div class="agrid3" style="margin-top:16px">'+
      '<div class="blk"><h3>'+GX("pagesH")+'</h3><div class="in">'+barList(an.pages,function(x){ return x.view },"n")+'</div></div>'+
      '<div class="blk"><h3>'+GX("countriesH")+'</h3><div class="in">'+barList(an.countries,function(x){ return x.country },"n","var(--gold)")+'</div></div>'+
      '<div class="blk"><h3>'+GX("usersActH")+'</h3><div class="in">'+barList([{k:GX("act24"),n:an.users_activity.last_24h},{k:GX("act7"),n:an.users_activity.last_7d},{k:GX("act30"),n:an.users_activity.last_30d},{k:GX("actOld"),n:an.users_activity.older}],function(x){ return x.k },"n","var(--ok)")+'</div></div>'+
    '</div>'+
    '<div class="agrid2" style="margin-top:16px">'+healthStrip(an)+alerts+'</div>'+
    '<div class="agrid2" style="margin-top:16px">'+(can("stats")?'<div id="visNowBlk">'+visitorsNowBlock()+'</div>':'')+
      '<div class="blk"><h3>'+GX("srcH")+'</h3><div class="in"><div class="hintx" style="margin-bottom:8px">'+GX("srcHint")+'</div>'+(function(){ var s=(an.referrers||[]).filter(function(r){ return /^src:/.test(r.referrer||"") }).map(function(r){ return {k:r.referrer.slice(4), n:r.n} }); return s.length?barList(s,function(x){ return x.k },"n","#D97706"):'<div class="adashempty">'+GX("srcNone")+'</div>' })()+'</div></div></div>'+
    ((can("storage.view")||can("stats.view"))?'<div class="blk" style="margin-top:16px"><h3>'+t("storageUsageH")+'</h3><div class="in">'+storageUsageCardBody()+'</div></div>':'');
}
function adminDashboardLite(s){
  var td=ADM.todo||{}, st=s||{}, W={ar:"ما ينتظرك",en:"Waiting for you",de:"Wartet auf Sie"}, N={ar:"لا شيء ينتظرك الآن ✓",en:"Nothing is waiting ✓",de:"Nichts wartet ✓"};
  var rows=[["listings",GX("navAllListings"),td.pending_listings||st.pending],["intake",GX("navBotDrafts"),td.intake_review],["wanted_adm",GX("tWanted"),td.pending_wanted],
    ["reports",t("reportsTab"),st.openReports],["users",t("usersTab"),td.verify_pending],["agencies_adm",GX("tAgencies"),td.pending_agencies],["feedback",t("feedbackTab"),st.openFeedback]]
    .filter(function(r){ return canTab(r[0]) && +r[2]>0 });
  var list=rows.length?'<div class="onlinelist">'+rows.map(function(r){ return '<a class="onlinerow" data-atab="'+r[0]+'"><span style="font-size:13.5px">'+esc(r[1])+'</span><b class="ltr" style="margin-inline-start:auto">'+fmtN(+r[2])+'</b></a>' }).join("")+'</div>'
    :'<div class="adashempty">'+(N[L]||N.en)+'</div>';
  var alerts=(ADM.alerts&&ADM.alerts.length)?'<div class="blk" style="margin-top:16px"><h3>'+t("recentAlertsH")+'</h3><div class="in"><div class="onlinelist">'+ADM.alerts.slice(0,8).map(function(n){
      var lbl=n.title==="new_feedback"?t("newFeedbackAlert"):n.title==="new_report"?t("newReportAlert"):n.title;
      return '<a class="onlinerow" data-goto="'+esc((n.link||"").replace("/#/admin:",""))+'"><span class="onlinedot" style="background:'+(n.is_read?"var(--light)":"var(--danger)")+'"></span><span style="font-size:13px">'+esc(lbl)+'</span><span class="ltr" style="margin-inline-start:auto;color:var(--light);font-size:11px">'+when(n.created_at)+'</span></a>' }).join("")+'</div></div></div>':'';
  return admScopeNote()+ownerListingsCard()+'<div class="blk"><h3>'+(W[L]||W.en)+'</h3><div class="in">'+list+'</div></div>'+alerts }
// "on the site now": members + guests whose tab pinged within 5 minutes (visitor_presence); polled with the alerts
function visitorsNowBlock(){
  var v=ADM.vis;
  var pill=function(l,n,c){ return '<span class="chip" style="font-size:12.5px;padding:4px 10px'+(c?';color:'+c:'')+'"><b class="ltr">'+fmtN(n||0)+'</b> '+l+'</span>' };
  var pageName=function(k){ return k==="home" ? t("home") : (GX_T["visPage_"+k] ? GX("visPage_"+k) : k) };
  var body = !v ? '<div class="adashempty">'+t("loading")+'</div>' :
    !v.total ? '<div class="adashempty">'+GX("visNone")+'</div>' :
    '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">'+pill(GX("visMembers"),v.members,"var(--ok)")+pill(GX("visGuests"),v.guests)+pill(GX("visMobile"),v.mobile)+pill(GX("visDesktop"),v.desktop)+pill(GX("vis30m"),v.last_30m,"var(--grey)")+'</div>'+
    '<div class="agrid2" style="gap:12px">'+
      '<div><div class="hintx" style="margin-bottom:6px">'+GX("visPages")+'</div>'+barList((v.pages||[]).map(function(x){ return {k:pageName(x.view), n:x.n} }),function(x){ return x.k },"n","#D97706")+'</div>'+
      '<div><div class="hintx" style="margin-bottom:6px">'+GX("visCountries")+'</div>'+barList((v.countries||[]).map(function(x){ var c=countryOf(x.country); return {k:(c?countryName(c):x.country), n:x.n} }),function(x){ return x.k },"n","var(--gold)")+'</div>'+
    '</div>'+
    ((v.members_list||[]).length ? '<div class="hintx" style="margin:12px 0 6px">'+GX("visMembersNow")+'</div><div class="onlinelist">'+v.members_list.map(function(u){ return '<a data-byuser="'+u.id+'" data-name="'+esc(u.name||"")+'" class="onlinerow"><span class="onlinedot"></span>'+esc(u.name||t("anonGuest"))+'<span class="ltr" style="margin-inline-start:auto;color:var(--light);font-size:11.5px">'+(u.device==="mobile"?GX("visMobile"):GX("visDesktop"))+' · '+when(u.last_seen)+'</span></a>' }).join("")+'</div>' : '');
  return '<div class="blk"><h3>'+GX("visNowH")+' <span class="ltr" style="color:var(--grey);font-weight:400">('+fmtN(v?v.total:0)+')</span></h3><div class="in"><div class="hintx" style="margin-bottom:10px">'+GX("visNowHint")+'</div>'+body+'</div></div>';
}
function syncVisitorsNow(){
  if(!ADM.token || !can("stats")) return;
  rpcScoped("bk_admin_visitors_now",{p_token:ADM.token,p_country:admScope()}).then(function(r){
    ADM.vis=r||null;
    var b=document.getElementById("visNowBlk"); if(b) b.innerHTML=visitorsNowBlock();
    var k=document.getElementById("kpiVisNow"); if(k) k.innerHTML=kpiCard(GX("kVisitorsNow"),(ADM.vis||{}).total,null,"#D97706",null,"now");
  }).catch(function(){});
}
function adminAnalyticsBody(){
  var an=ADM.an, st=ADM.stats;
  var head=admScopeNote()+'<div class="dash-top">'+rangeTabs()+'</div>';
  if(!an) return head+'<div class="blk"><div class="in adashempty">'+(ADM.anErr||t("loading"))+'</div></div>';
  var ls=an.listings_status||{};
  return head+kpiGrid(an,true)+scopeCountriesBlocks(an)+
    '<div class="blk" style="margin-top:16px"><h3>'+GX("chVisits")+'</h3><div class="in">'+svgLine(an.series,["views","visitors"],["#14213D","#2563EB"],[GX("kViews"),GX("kVisitors")])+'</div></div>'+
    '<div class="agrid2" style="margin-top:16px">'+
      '<div class="blk"><h3>'+GX("chGrowth")+'</h3><div class="in">'+svgLine(an.series,["new_users","new_listings"],["#2E7D5B","#C4881F"],[GX("kNewUsers"),GX("kNewListings")])+'</div></div>'+
      '<div class="blk"><h3>'+GX("chEngage")+'</h3><div class="in">'+svgLine(an.series,["contacts","ad_clicks"],["#0EA5A0","#D9463A"],[GX("kContacts"),GX("kAdClicks")])+'</div></div>'+
    '</div>'+
    '<div class="blk" style="margin-top:16px"><h3>'+GX("topListingsH")+'</h3><div class="in" style="padding:0">'+topListingsTable(an,15)+'</div></div>'+
    '<div class="blk" style="margin-top:16px"><h3>'+GX("topAdsH")+'</h3><div class="in"><div class="hintx" style="margin-bottom:10px">'+GX("adsPerfHint")+'</div>'+adsPerfTable(an,true)+'</div></div>'+
    '<div class="agrid3" style="margin-top:16px">'+
      '<div class="blk"><h3>'+GX("pagesH")+'</h3><div class="in">'+barList(an.pages,function(x){ return x.view },"n")+'</div></div>'+
      '<div class="blk"><h3>'+GX("countriesH")+'</h3><div class="in">'+barList(an.countries,function(x){ return x.country },"n","var(--gold)")+'</div></div>'+
      '<div class="blk"><h3>'+GX("devicesH")+'</h3><div class="in">'+barList(an.devices,function(x){ return GX_T["device_"+x.device]?GX("device_"+x.device):x.device },"n","#7C3AED")+'</div></div>'+
      '<div class="blk"><h3>'+GX("referrersH")+'</h3><div class="in">'+barList(an.referrers,function(x){ return x.referrer==="direct"?GX("direct"):x.referrer },"n","#2563EB")+'</div></div>'+
      '<div class="blk"><h3>'+GX("contactKindsH")+'</h3><div class="in">'+barList(an.contact_kinds,function(x){ return GX_T["ck_"+x.kind]?GX("ck_"+x.kind):x.kind },"n","#0EA5A0")+'</div></div>'+
      '<div class="blk"><h3>'+GX("listingsStatusH")+'</h3><div class="in">'+barList(Object.keys(ls).map(function(k){ return {k:(k==="hidden"?GX("st_hidden"):t("st_"+k)||k), n:ls[k]} }),function(x){ return x.k },"n","var(--navy)")+'</div></div>'+
    '</div>'+
    '<div class="agrid2" style="margin-top:16px">'+
      '<div class="blk"><h3>'+GX("usersActH")+'</h3><div class="in">'+barList([{k:GX("act24"),n:an.users_activity.last_24h},{k:GX("act7"),n:an.users_activity.last_7d},{k:GX("act30"),n:an.users_activity.last_30d},{k:GX("actOld"),n:an.users_activity.older}],function(x){ return x.k },"n","var(--ok)")+'</div></div>'+
      '<div class="blk"><h3>'+t("onlineUsersH")+' <span class="ltr" style="color:var(--grey);font-weight:400">('+((an.kpi||{}).online_now||0)+')</span></h3><div class="in">'+
        ((st&&st.online_list&&st.online_list.length) ? '<div class="onlinelist">'+st.online_list.map(function(u){ return '<a data-byuser="'+u.id+'" data-name="'+(u.name||"")+'" class="onlinerow"><span class="onlinedot"></span>'+(u.name||t("anonGuest"))+'<span class="ltr" style="margin-inline-start:auto;color:var(--light);font-size:11.5px">'+when(u.last_seen)+'</span></a>' }).join("")+'</div>' : '<div class="adashempty">'+t("noOneOnline")+'</div>')+'</div></div>'+
    '</div>'+healthStrip(an);
}
function adminVerifyHtml(){
  if(!can("verify")) return "";
  var list=ADM.vf, purpose=function(p){ return GX(p==="reset"?"vfReset":"vfSignup") };
  var rows=list===undefined ? '<div class="hintx">'+t("loading")+'</div>' : !list.length ? '<div class="adashempty">'+GX("vfNone")+'</div>' :
    '<div class="elist">'+list.map(function(v){ return '<div class="agcard2 vfrow"><div class="agc-id"><b class="ltr">'+esc(v.phone)+'</b><small>'+purpose(v.purpose)+(v.name?' · '+esc(v.name):'')+' · '+when(v.wa_sent_at||v.created_at)+'</small></div>'+
      '<div class="agc-meta"><span class="vfcode ltr">'+esc(v.code)+'</span></div>'+
      '<div class="agc-acts"><button type="button" class="ab ok" data-vfok="'+v.id+'">'+GX("vfConfirm")+'</button><button type="button" class="ab" data-vfno="'+v.id+'">'+GX("vfReject")+'</button></div></div>' }).join("")+'</div>';
  var pending='<div class="blk"><h3>'+GX("vfT")+(list&&list.length?' <span class="n">'+list.length+'</span>':'')+'</h3><div class="in"><div class="hintx" style="margin-bottom:10px">'+GX("vfHint")+'</div>'+rows+'</div></div>';
  var ready=GSX("verify_wa_ready",false)===true||GSX("verify_wa_ready",false)==="true";
  var emailReady=GSX("verify_email_ready",false)===true||GSX("verify_email_ready",false)==="true";
  var gchk=function(k,l,d){ return '<label class="xcheck"><input type="checkbox" data-gk="'+k+'" data-gt="bool"'+(GSX(k,d)!==false&&GSX(k,d)!=="false"?' checked':'')+'><span>'+l+'</span></label>' };
  var gtxt=function(k,l,d){ return '<div class="fl"><label>'+l+'</label><input data-gk="'+k+'" data-gt="str" value="'+escOnce(String(GSX(k,"")))+'" placeholder="'+esc(String(d||""))+'"></div>' };
  var gnum=function(k,l,d,mn,mx){ return '<div class="fl"><label>'+l+'</label><input type="number" data-gk="'+k+'" data-gt="num" value="'+escOnce(String(GSX(k,"")))+'" placeholder="'+d+'" min="'+mn+'" max="'+mx+'"></div>' };
  // these are the DEFAULTS every country starts from; a country's own card on the "الدول" page can override on/off per channel
  var settings='<div class="blk"><h3>'+GX("vfSetT")+'</h3><div class="in" id="vfSet"><div class="chkgrid">'+gchk("verify_telegram_on",GX("vfSetTg"),true)+gchk("verify_wa_code_on",GX("vfSetWaCode"),true)+gchk("verify_email_on",GX("vfSetEmail"),true)+gchk("verify_required_post",GX("vfSetReq"),true)+'</div>'+
    '<div class="hintx" style="margin:2px 0 8px;color:'+(ready?'var(--ok)':'var(--grey)')+'">'+(ready?'✓ ':'○ ')+GX(ready?"vfWaReady":"vfWaNotReady")+'</div>'+
    '<div class="hintx" style="margin:2px 0 8px;color:'+(emailReady?'var(--ok)':'var(--grey)')+'">'+(emailReady?'✓ ':'○ ')+GX(emailReady?"vfEmailReady":"vfEmailNotReady")+'</div>'+
    '<div class="row3">'+gtxt("verify_wa_template",GX("vfSetWaTpl"),"balkoun_code")+gtxt("verify_wa_lang",GX("vfSetWaLang"),"ar")+gnum("verify_ticket_hours",GX("vfSetHours"),48,1,168)+'</div>'+
    '<div class="hintx" style="margin:12px 0 6px"><b>'+GX("vfSignupT")+'</b></div><div class="chkgrid">'+gchk("signup_consent_on",GX("vfConsentOn"),true)+gchk("signup_consent_default",GX("vfConsentDef"),true)+gchk("account_tg_button",GX("vfTgBtn"),true)+'</div>'+
    '<div class="row3">'+gtxt("signup_consent_ar",GX("vfConsentTxt")+" (ar)",GX_T.auConsentL.ar)+gtxt("signup_consent_en",GX("vfConsentTxt")+" (en)",GX_T.auConsentL.en)+gtxt("signup_consent_de",GX("vfConsentTxt")+" (de)",GX_T.auConsentL.de)+'</div>'+
    '<div class="xactions"><button class="ab ok" id="vfSetSave">'+t("save")+'</button><span class="xmsg" id="vfSetMsg"></span></div></div></div>';
  return pending+settings }
// where new members came from (owner, 2026-10-23): one line of counts above the members list
function srcLabel(k){ var v=GX("msrc_"+k); return (v && v!=="msrc_"+k) ? v : k }
function memberSourcesHtml(users){
  var cut=Date.now()-30*86400000, by={}, n=0;
  users.forEach(function(u){ if(u.is_house || u.role==="admin" || !u.created_at || new Date(u.created_at).getTime()<cut) return; var k=u.signup_source||"unknown"; by[k]=(by[k]||0)+1; n++ });
  if(!n) return "";
  var keys=Object.keys(by).sort(function(a,b){ return a==="unknown"?1:b==="unknown"?-1:by[b]-by[a] });
  return '<div class="usrcbar"><b>'+GX("msrcH")+'</b>'+keys.map(function(k){ return '<span class="usrcchip'+(k==="unknown"?" dim":"")+'">'+esc(srcLabel(k))+' <b class="ltr">'+by[k]+'</b></span>' }).join("")+
    '<div class="hintx" style="margin-top:6px">'+GX("msrcHint")+'</div></div>' }
function adminUsersBody(d){
  var list=(d.users||[]).slice();
  list.sort(function(a,b){ return ADM.userSort==="older" ? new Date(a.created_at)-new Date(b.created_at) : new Date(b.created_at)-new Date(a.created_at) });
  if(ADM.userLevelFilter) list=list.filter(function(u){ return u.level===ADM.userLevelFilter });
  // the test accounts (حسابات تجريبية) are a category of their own: out of the normal list, shown only when picked
  if(ADM.userBlockedFilter==="test") list=list.filter(function(u){ return u.is_house }); else list=list.filter(function(u){ return !u.is_house });
  if(ADM.userBlockedFilter==="blocked") list=list.filter(function(u){ return u.blocked });
  if(ADM.userBlockedFilter==="active") list=list.filter(function(u){ return !u.blocked });
  var uact=ADM.uact||{}, lastSeen=function(u){ var a=uact[u.id]; return a&&a.last_seen_at?new Date(a.last_seen_at):null };
  if(ADM.userActFilter){ var lim=ADM.userActFilter==="old"?null:Date.now()-(+ADM.userActFilter)*86400000; list=list.filter(function(u){ var d=lastSeen(u); return lim===null ? (!d || d.getTime()<Date.now()-30*86400000) : (d && d.getTime()>=lim) }) }
  // abandoned accounts: joined before the chosen period, and within it no sign-in and/or no listing posted (last_listing_at comes with the activity feed)
  var abMode_on=ADM.userBlockedFilter==="abandoned", abDays=+ADM.abDays||90, abMode=ADM.abMode||"both";
  if(abMode_on){ var abCut=Date.now()-abDays*86400000;
    list=list.filter(function(u){ if(u.role==="admin") return false; if(u.created_at && new Date(u.created_at).getTime()>abCut) return false;
      var a=uact[u.id]||{}, seen=a.last_seen_at?new Date(a.last_seen_at).getTime():0, post=a.last_listing_at?new Date(a.last_listing_at).getTime():0;
      var noLogin=seen<abCut, noPost=post<abCut;
      return abMode==="login"?noLogin:abMode==="post"?noPost:(noLogin&&noPost) });
    list.sort(function(a,b){ var A=uact[a.id]||{}, B=uact[b.id]||{}; return (A.last_seen_at?new Date(A.last_seen_at).getTime():0)-(B.last_seen_at?new Date(B.last_seen_at).getTime():0) }) }
  var sw=function(cls,uid,on,title){ return '<label class="xswitch" title="'+esc(title||"")+'"><input type="checkbox" class="'+cls+'" data-uid="'+uid+'"'+(on?" checked":"")+'><i></i></label>' };
  // "deleted" is a view of its own: the deleted_users log (who was deleted, when, by whom) instead of the live members
  var delMode=ADM.userBlockedFilter==="deleted", delList=delMode?(ADM.delUsers||[]):[];
  var toolbar='<div class="rtop" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">'+
    '<input id="aqU" dir="auto" placeholder="'+t("searchPH")+'" class="asearch" style="flex:1;min-width:200px;width:auto" value="'+escOnce(ADM.uQ||"")+'">'+
    '<select id="uSortPick" class="lvlpick"><option value="newer"'+(ADM.userSort!=="older"?" selected":"")+'>'+t("sortNewerUsers")+'</option><option value="older"'+(ADM.userSort==="older"?" selected":"")+'>'+t("sortOlderUsers")+'</option></select>'+
    '<select id="uLevelPick" class="lvlpick"><option value="">'+t("allLevels")+'</option>'+LEVELS_ALL.map(function(lv){ return '<option value="'+lv+'"'+(ADM.userLevelFilter===lv?" selected":"")+'>'+t("lv_"+lv)+'</option>' }).join("")+'</select>'+
    '<select id="uBlockPick" class="lvlpick"><option value="">'+t("allUsers")+'</option><option value="active"'+(ADM.userBlockedFilter==="active"?" selected":"")+'>'+t("activeOnly")+'</option><option value="blocked"'+(ADM.userBlockedFilter==="blocked"?" selected":"")+'>'+t("blockedOnly")+'</option><option value="test"'+(ADM.userBlockedFilter==="test"?" selected":"")+'>'+GX("tHouse")+' ('+(d.users||[]).filter(function(u){ return u.is_house }).length+')</option><option value="deleted"'+(delMode?" selected":"")+'>'+GX("uDeleted")+(ADM.delUsers?' ('+ADM.delUsers.length+')':'')+'</option><option value="abandoned"'+(abMode_on?" selected":"")+'>'+GX("uAbandoned")+'</option></select>'+
    (abMode_on?'<select id="uAbMode" class="lvlpick">'+[["both",GX("abBoth")],["login",GX("abLogin")],["post",GX("abPost")]].map(function(o){ return '<option value="'+o[0]+'"'+(abMode===o[0]?" selected":"")+'>'+o[1]+'</option>' }).join("")+'</select>'+
      '<select id="uAbDays" class="lvlpick">'+[30,60,90,180,365].map(function(n){ return '<option value="'+n+'"'+(abDays===n?" selected":"")+'>'+GX("abDays").replace("{n}",n)+'</option>' }).join("")+'</select>':'')+
    '<select id="uActPick" class="lvlpick"><option value="">'+GX("colLastSeen")+'</option><option value="1"'+(ADM.userActFilter==="1"?" selected":"")+'>'+GX("act24")+'</option><option value="7"'+(ADM.userActFilter==="7"?" selected":"")+'>'+GX("act7")+'</option><option value="30"'+(ADM.userActFilter==="30"?" selected":"")+'>'+GX("act30")+'</option><option value="old"'+(ADM.userActFilter==="old"?" selected":"")+'>'+GX("actOld")+'</option></select>'+
    '<span class="n" style="font-size:13px;color:var(--grey)"><span class="ltr">'+(delMode?delList.length:list.length)+'</span> '+GX("uCount")+'</span>'+
    '<button type="button" class="ab ok" id="amOpen">+ '+GX("amBtn")+'</button></div>';
  toolbar=adminVerifyHtml()+toolbar+memberSourcesHtml(d.users||[]);
  if(delMode){
    var fmtD=function(s){ return s?new Date(s).toLocaleDateString(L==="ar"?"ar-u-nu-latn":L==="de"?"de-DE":L==="fr"?"fr-FR":"en-GB",{year:"numeric",month:"short",day:"numeric"}):"—" };
    var byText=function(x){ return x.deleted_by==="self" ? '<span class="st st-live">'+GX("uDelBySelf")+'</span>'
      : x.deleted_by==="admin" ? '<span class="st st-removed">'+GX("uDelByAdmin")+'</span>'+(x.admin_name?' <small>'+esc(x.admin_name)+'</small>':'')
      : '<span class="st">'+GX("uDelBySystem")+'</span>' };
    var drows=delList.map(function(x){
      var nm=((x.name||"")+" "+(x.family_name||"")).trim()||"—";
      return '<tr data-row-text="'+esc((nm+" "+(x.phone||"")+" "+(x.member_no||"")+" "+(x.admin_name||"")).toLowerCase())+'" class="lrow">'+
        '<td data-label="'+t("contactName")+'"><div class="ucell"><div>'+scopeFlag(x.country)+'<span class="uline"><b>'+esc(nm)+'</b>'+levelBadge(x.level)+'</span>'+
          '<div class="usub">'+(x.is_house?'<span class="uunv" style="background:var(--navy);color:#fff">'+GX("houseBadge")+'</span> · ':'')+(x.member_no?'<b class="ltr">'+esc(x.member_no)+'</b> · ':'')+'<span class="ltr">'+esc(x.phone||GX("uNoPhone"))+'</span>'+(x.email?' · <span class="ltr">'+esc(x.email)+'</span>':'')+'</div></div></div></td>'+
        '<td data-label="'+GX("uJoined")+'">'+fmtD(x.joined_at)+'</td>'+
        '<td data-label="'+ownT("his")+'" class="unum ucount"><b class="ltr">'+(x.listings_count||0)+'</b></td>'+
        '<td data-label="'+GX("uDeletedAt")+'">'+(x.deleted_at?when(x.deleted_at):"—")+'<div class="usub">'+fmtD(x.deleted_at)+'</div></td>'+
        '<td data-label="'+GX("uDeletedBy")+'">'+byText(x)+'</td></tr>' }).join("");
    var dbody = ADM.delUsers==null ? '<tr><td colspan="5" class="hintx">'+t("loading")+'</td></tr>'
      : ADM.delUsersErr ? '<tr><td colspan="5" class="hintx">'+esc(ADM.delUsersErr)+'</td></tr>'
      : !delList.length ? '<tr><td colspan="5" class="hintx">'+GX("uNoDeleted")+'</td></tr>' : drows;
    return toolbar+'<div class="hintx" style="margin:0 0 10px">'+GX("uDelLogHint")+'</div><div class="lpage"><div class="atable atable-stack utable"><table><thead><tr>'+
      [GX("uMemberCol"),GX("uJoined"),ownT("his"),GX("uDeletedAt"),GX("uDeletedBy")].map(function(h){ return '<th>'+h+'</th>' }).join("")+
      '</tr></thead><tbody id="aUserBody">'+dbody+'</tbody></table></div></div>';
  }
  var uShown=ADM.uQ?list.length:admShown("users");
  var rows=list.slice(0,uShown).map(function(u){
    var nm=((u.name||"")+" "+(u.family_name||"")).trim()||"—", isAdmin=u.role==="admin", open=ADM.userOpen===u.id;
    var joined=u.created_at?new Date(u.created_at).toLocaleDateString(L==="ar"?"ar-SY":L==="de"?"de-DE":L==="fr"?"fr-FR":"en-GB",{year:"numeric",month:"short",day:"numeric"}):"";
    var html='<tr data-row-text="'+esc((nm+" "+(u.phone||"")+" "+(u.member_no||"")).toLowerCase())+'" class="lrow'+(open?" open":"")+'"'+(isAdmin?'':' data-urow="'+u.id+'"')+'>'+
      '<td data-label="'+t("contactName")+'"><div class="ucell">'+avatar(u.avatar_url,u.name,36)+'<div>'+scopeFlag(u.country)+'<span class="uline"><a data-byuser="'+u.id+'" data-name="'+esc(nm)+'" class="uname">'+esc(nm)+'</a>'+levelBadge(u.level)+'</span>'+
        '<div class="usub">'+(u.is_house?'<span class="uunv" style="background:var(--navy);color:#fff" title="'+esc(GX("desc_house"))+'">'+GX("houseBadge")+'</span> · ':'')+(u.member_no?'<b class="ltr">'+esc(u.member_no)+'</b> · ':'')+'<span class="ltr">'+(u.phone||GX("uNoPhone"))+'</span>'+(u.signup_source?' · <span class="usrc" title="'+esc(u.signup_source_detail||"")+'">'+esc(srcLabel(u.signup_source))+'</span>':'')+(u.phone_verified===false?' · <span class="uunv" title="'+esc(GX("uUnverified"))+'">'+GX("uUnverified")+'</span>':'')+(joined?' <span class="ujoin">· '+GX("uJoined")+' '+joined+'</span>':'')+'</div></div></div></td>'+
      '<td data-label="'+GX("colLastSeen")+'">'+(function(){ var d=lastSeen(u), a=uact[u.id]||{}; var fresh=d && (Date.now()-d.getTime())<86400000; return '<span class="'+(fresh?"useen-fresh":"useen")+'">'+(d?when(d.toISOString()):GX("never"))+'</span>'+(a.views_30d?'<div class="usub" title="'+esc(GX("kViews"))+' · 30d"><span class="ltr">'+a.views_30d+'</span> '+GX("uViewsShort")+'</div>':'') })()+'</td>'+
      '<td data-label="'+ownT("his")+'" class="unum ucount"><b class="ltr">'+(u.listings||0)+'</b>'+(ADM_WC&&ADM_WC[u.id]?'<small style="display:block">'+GX("uReqN").replace("{n}",ADM_WC[u.id])+'</small>':'')+(abMode_on?'<small>'+GX("abLastPost")+' '+(uact[u.id]&&uact[u.id].last_listing_at?'<span class="ltr">'+admWhen(uact[u.id].last_listing_at)+'</span>':GX("abNever"))+'</small>':'')+(ADM.scope==="ALL"&&u.countries?' <span class="sflag">'+String(u.countries).split(",").map(function(cc){ return flagSvg(cc) }).join("")+'</span>':'')+(uact[u.id]&&uact[u.id].live_listings!=null&&uact[u.id].live_listings!==(u.listings||0)?'<small>'+t("st_live")+' <span class="ltr">'+uact[u.id].live_listings+'</span></small>':'')+'</td>'+
      '<td data-label="'+t("ratingCol")+'" class="unum ucount">'+(u.rating?'<b class="ltr">'+u.rating+'</b> <span class="ustar">★</span>':'<span class="udash">—</span>')+'</td>'+
      '<td data-label="'+t("levelCol")+'">'+(isAdmin?'<span class="lvl lvl-vip">Admin</span>':'<div class="usel"><select class="lvlpick" data-utype="'+u.id+'" title="'+esc(GX("accTypeL"))+'">'+[["member",GX("acctMember")],["broker",GX("acctBroker")],["agency",GX("acctAgency")]].map(function(o){ return '<option value="'+o[0]+'"'+((u.account_type||"member")===o[0]?' selected':'')+'>'+o[1]+'</option>' }).join("")+'</select>'+
        '<select class="lvlpick" data-uid="'+u.id+'" title="'+GX("uLevelHint")+'">'+LEVELS_ALL.map(function(lv){ return '<option value="'+lv+'"'+(u.level===lv?" selected":"")+'>'+t("lv_"+lv)+'</option>' }).join("")+'</select></div>')+'</td>'+
      '<td data-label="'+GX("uSettingsCol")+'">'+(isAdmin?'':'<div class="uswitches"><span title="'+esc(GX("uAutoHint"))+'">'+sw("skipRev",u.id,u.skip_review,GX("uAutoHint"))+'<small>'+t("autoApprove")+'</small></span><span title="'+esc(GX("cardLogoHint"))+'">'+sw("cardLogo",u.id,(ADM.cardLogos||[]).indexOf(u.id)>-1,GX("cardLogoHint"))+'<small>'+GX("cardLogoCol")+'</small></span><span title="'+esc(GX("botOffHint"))+'">'+sw("botOff",u.id,u.bot_off,GX("botOffHint"))+'<small>'+GX("botOffCol")+'</small></span></div>')+'</td>'+
      '<td data-label="'+t("role")+'"><span class="st '+(u.blocked?"st-removed":"st-live")+'">'+(u.blocked?GX("uBlocked"):GX("uActive"))+'</span></td></tr>';
    return html }).join("");
  // the member drawer (listings pattern): identity, actions, facts, moderation, danger, the member's listings, and the
  // rate / password / edit panels when one of them is open
  var openId=ADM.userOpen||ADM.rateTarget||ADM.pwTarget||ADM.uEdit||null, ou=openId?list.filter(function(u){ return u.id===openId })[0]:null;
  var drawer='';
  if(ou && ou.role!=="admin"){ (function(u){
      var nm=((u.name||"")+" "+(u.family_name||"")).trim()||"—", isAdmin=false, d2=lastSeen(u), a2=uact[u.id]||{};
      var joined=u.created_at?new Date(u.created_at).toLocaleDateString(L==="ar"?"ar-u-nu-latn":L==="de"?"de-DE":L==="fr"?"fr-FR":"en-GB",{year:"numeric",month:"short",day:"numeric"}):"";
      var html='<aside class="ldrawer" id="uDrawer"><div class="ld-hd">'+avatar(u.avatar_url,u.name,30)+'<h2>'+esc(nm)+'</h2>'+levelBadge(u.level)+'<span class="st '+(u.blocked?"st-removed":"st-live")+'">'+(u.blocked?GX("uBlocked"):GX("uActive"))+'</span><button type="button" class="lx" id="udClose" aria-label="'+GX("lfClose")+'">✕</button></div>'+
        '<div style="height:12px"></div>'+ownCard(u.id,{},"member")+
        '<div class="ld-sec">'+t("levelCol")+'</div><div class="ld-pan usel">'+
          '<select class="lvlpick" data-utype="'+u.id+'" title="'+esc(GX("accTypeL"))+'">'+[["member",GX("acctMember")],["broker",GX("acctBroker")],["agency",GX("acctAgency")]].map(function(o){ return '<option value="'+o[0]+'"'+((u.account_type||"member")===o[0]?' selected':'')+'>'+o[1]+'</option>' }).join("")+'</select>'+
          '<select class="lvlpick" data-uid="'+u.id+'" title="'+GX("uLevelHint")+'">'+LEVELS_ALL.map(function(lv){ return '<option value="'+lv+'"'+(u.level===lv?" selected":"")+'>'+t("lv_"+lv)+'</option>' }).join("")+'</select></div>'+
        '<div class="ld-sec">'+GX("botOffH")+'</div><div class="ld-pan"><label class="xcheck" style="display:flex;gap:8px;align-items:center">'+sw("botOff",u.id,u.bot_off,GX("botOffHint"))+'<span>'+GX("botOffL")+'</span></label><div class="hintx" style="margin-top:4px">'+GX("botOffHint")+'</div></div>'+
        '<div class="ld-sec">'+GX("lfData")+'</div><dl class="ld-kv">'+
          (u.member_no?'<dt>'+GX("memberNoL")+'</dt><dd class="ltr">'+esc(u.member_no)+'</dd>':'')+
          '<dt>'+GX("lfPhone")+'</dt><dd class="ltr">'+esc(u.phone||GX("uNoPhone"))+(u.phone_verified===false?' <span class="uunv">'+GX("uUnverified")+'</span>':'')+'</dd>'+
          (joined?'<dt>'+GX("uJoined")+'</dt><dd>'+joined+'</dd>':'')+
          '<dt>'+GX("colLastSeen")+'</dt><dd>'+(d2?when(d2.toISOString()):GX("never"))+(a2.views_30d?' · <span class="ltr">'+a2.views_30d+'</span> '+GX("uViewsShort"):'')+'</dd>'+
          '<dt>'+ownT("his")+'</dt><dd class="ltr">'+(u.listings||0)+(a2.live_listings!=null?' ('+a2.live_listings+' '+t("st_live")+')':'')+'</dd>'+
          '<dt>'+t("ratingCol")+'</dt><dd class="ltr">'+(u.rating?'★ '+u.rating:'—')+'</dd>'+
        '</dl>'+
        ((u.avatar_url||u.bio)&&can("users_edit")?'<div class="ld-sec">'+GX("uModeration")+'</div><div class="ld-acts">'+
          (u.avatar_url?'<button class="ab" data-clravatar="'+u.id+'">'+t("clearPhoto")+'</button>':'')+
          (u.bio?'<button class="ab" data-clrbio="'+u.id+'">'+t("clearBio")+'</button>':'')+'</div>':'')+
        // the danger row stays in sight at the bottom of the full member file (option B's red line), apart from everything else
        (can("users_edit")||ADM.isSuper?'<div class="ld-dz"><b>'+ownT("danger")+'</b><span style="display:flex;gap:8px;flex-wrap:wrap">'+
          (can("users_edit")?'<button class="ab '+(u.blocked?"ok":"bad")+'" data-ablock="'+u.id+'" data-on="'+(u.blocked?"0":"1")+'">'+(u.blocked?t("unblock"):t("block"))+'</button>':'')+
          (ADM.isSuper?'<button class="ab bad" data-adeluser="'+u.id+'" data-name="'+esc(nm)+'">'+GX("uDelete")+'</button>':'')+'</span></div>'+
          (ADM.isSuper?'<div class="hintx ld-pan">'+GX("uDeleteHint")+'</div>':''):'');
      if(ADM.rateTarget===u.id){
        html+='<div class="ld-sec">'+t("rateMember")+'</div><div class="ld-pan">'+
          '<div class="starpick" id="astarpick">'+[1,2,3,4,5].map(function(nS){ return '<span data-astar="'+nS+'" class="'+(nS<=ADM.rateStars?"on":"")+'">★</span>' }).join("")+'</div>'+
          '<textarea id="aRevBody" maxlength="300" placeholder="'+t("reviewPH")+'" style="margin-top:8px;width:100%"></textarea>'+
          '<div class="xactions"><button class="ab ok" id="aRevSave">'+t("submitReview")+'</button><button class="ab" id="aRevCancel">'+t("cancel")+'</button><span class="xmsg">'+(ADM.rateMsg||"")+'</span></div></div>';
      }
      if(ADM.pwTarget===u.id){
        html+='<div class="ld-sec">'+t("resetPass")+'</div><div class="ld-pan">'+
          pwPair("aNew",{gen:true})+
          '<div class="hintx" style="margin:2px 0 8px">'+t("adminPwHint")+' '+aaL({ar:"الحفظ يفكّ قفل الدخول إن وُجد، ويُخرج العضو من أجهزته الأخرى.",en:"Saving also lifts any sign-in lock and signs the member out of other devices.",de:"Speichern hebt Sperren auf und meldet andere Geräte ab."})+'</div>'+
          '<div class="xactions"><button class="ab ok" id="aPwSave">'+t("savePass")+'</button><button class="ab" id="aPwCancel">'+t("cancel")+'</button><span class="xmsg" id="aPwMsg" role="alert" style="color:var(--danger)">'+(ADM.pwMsg||"")+'</span></div></div>';
      }
      if(ADM.uEdit===u.id){
        var ue=ADM.uEditData||{}, fl=function(id,label,val,type){ return '<div class="fl"><label>'+label+'</label><input id="'+id+'" type="'+(type||"text")+'" value="'+escOnce(val||"")+'"'+(type==="tel"?' class="ltr" dir="ltr"':'')+'></div>' };
        html+='<div class="ld-sec">'+GX("uEditInfo")+'</div><div class="ld-pan">'+
          (ADM.uEditLoading ? '<div class="hintx">…</div>' :
          fl("ueName",t("firstName"),ue.name)+fl("ueFamily",t("familyName"),ue.family_name)+fl("uePhone",GX("uPhoneL"),ue.phone,"tel")+
          fl("ueEmail",GX("uEmailL"),ue.email,"email")+fl("ueCity",t("city"),ue.city)+
          '<div class="fl"><label>'+t("country")+'</label><select id="ueCountry">'+(ADM.countries||[]).map(function(c){ return '<option value="'+c.code+'"'+((ue.country||"")===c.code?" selected":"")+'>'+esc(countryName(c))+'</option>' }).join("")+((ADM.countries||[]).some(function(c){ return c.code===(ue.country||"") })?'':'<option value="'+escOnce(ue.country||"")+'" selected>'+esc(ue.country||"—")+'</option>')+'</select></div>'+
          '<div class="fl"><label>'+t("bio")+'</label><textarea id="ueBio" maxlength="1500" rows="4" style="width:100%">'+escOnce(ue.bio||"")+'</textarea></div>'+
          '<div class="hintx">'+GX("uEditHint")+'</div>'+
          '<div class="xactions"><button class="ab ok" id="ueSave">'+t("save")+'</button><button class="ab" id="ueCancel">'+t("cancel")+'</button><span class="xmsg">'+(ADM.uEditMsg||"")+'</span></div>')+
          '</div>';
      }
      html+='<div class="ld-sec">'+GX("uListingsH")+'</div><div class="ld-pan">'+(function(){
          ADM.uListings=ADM.uListings||{}; var uc=ADM.uListings[u.id];
          if(uc===undefined){ ADM.uListings[u.id]=null; admLq({user:u.id},30).then(function(r){ if(ADM.uListings) ADM.uListings[u.id]=r.rows; render() }).catch(function(){ if(ADM.uListings) ADM.uListings[u.id]=[]; render() }) }
          if(uc==null) return '<div class="hintx">'+t("loading")+'</div>';
          var ls=uc;
          if(!ls.length) return '<div class="hintx">'+GX("uNoListings")+'</div>';
          return '<div class="ulist">'+ls.slice(0,30).map(function(l){
            var typeName=D.TYPES[l.property_type]?D.TYPES[l.property_type][li()]:(l.property_type||"");
            var stLabel=l.status==="paused"?GX("st_paused_adm"):l.status==="hidden"?GX("st_hidden"):l.status==="rejected"?GX("st_rejected"):(t("st_"+l.status)||l.status);
            return '<div class="ulrow"><b class="ltr adlink" data-open="'+l.id+'">'+(l.ref||l.id)+'</b><span>'+typeName+(l.area?' · '+l.area:'')+' · <i class="ltr">'+admPrice(l.price_usd)+'</i></span><span class="st st-'+l.status+'">'+stLabel+'</span><button class="ab" data-adopen="'+l.id+'">'+t("edit")+'</button></div>' }).join("")+
            (ls.length>30?'<div class="hintx ltr">+'+(ls.length-30)+'</div>':'')+'</div>' })()+'</div><div class="ld-sp"></div></aside>';
      drawer=html; })(ou) }
  return toolbar+(abMode_on?'<div class="hintx" style="margin:0 0 10px">'+GX("abHint")+'</div>':'')+'<div class="lpage'+(drawer?' has-drawer':'')+'"><div class="atable atable-stack utable"><table><thead><tr>'+
    [GX("uMemberCol"),GX("colLastSeen"),ownT("his"),t("ratingCol"),t("levelCol"),GX("uSettingsCol"),t("role")].map(function(h){ return '<th>'+h+'</th>' }).join("")+
    '</tr></thead><tbody id="aUserBody">'+rows+'</tbody></table>'+admMoreBtn(list.length,uShown,"users")+'</div>'+drawer+'</div>';
}
function stFileRow(f, actions, kindLabel){
  var full=String(f.name), inTrash=full.indexOf("trash/")===0, p=inTrash?full.slice(6):full, parts=p.split("/"), base=parts.pop(), folder=parts.join("/");
  var pub=CONFIG.supabaseUrl+"/storage/v1/object/public/photos/"+encodeURI(full);
  return '<div class="strow"><div class="strow-main"><b class="ltr" title="'+esc(base)+'">'+esc(base)+'</b><small class="ltr">'+esc(folder||"—")+' · '+stSize(f.bytes)+(f.created?' · '+esc(f.created):'')+(kindLabel?' · '+kindLabel:'')+'</small></div>'+
    '<div class="strow-acts"><a class="ab" href="'+pub+'" target="_blank" rel="noopener" style="text-decoration:none">'+GX("stOpen")+'</a>'+actions+'</div></div>' }
// who did what, when (admin_audit): every change through the panel, and refused attempts
var AUDIT_ACT={bk_admin_edit_listing:"aa_edit_listing",bk_admin_set_status:"aa_set_status",bk_admin_delete_listing:"aa_delete_listing",bk_admin_photo_add:"aa_photo_add",bk_admin_photo_del:"aa_photo_del",
  bk_admin_feature_listing:"aa_feature",bk_admin_unfeature_listing:"aa_unfeature",bk_admin_promote:"aa_promote",bk_admin_promote_end:"aa_promote_end",bk_admin_block_user:"aa_block_user",bk_admin_edit_user:"aa_edit_user",
  bk_admin_delete_user:"aa_delete_user",bk_admin_reset_password:"aa_reset_password",bk_admin_login_as:"aa_login_as",bk_admin_set_level:"aa_set_level",bk_admin_reward_adjust:"aa_reward_adjust",bk_admin_save_ad:"aa_save_ad",
  bk_admin_delete_ad:"aa_delete_ad",bk_admin_publish:"aa_publish",bk_admin_set_content:"aa_set_content",bk_admin_create_admin:"aa_create_admin",bk_admin_promote_member:"aa_promote_member",bk_admin_login_as_admin:"aa_login_as_admin",bk_admin_set_permissions:"aa_set_permissions",bk_admin_remove_admin:"aa_remove_admin",
  bk_admin_country_set:"aa_country_set",bk_admin_wanted_set:"aa_wanted_set",bk_admin_wanted_delete:"aa_wanted_delete",bk_admin_send_notification:"aa_send_notification",bk_admin_campaign_send:"aa_campaign_send",
  bk_admin_area_save:"aa_area_save",bk_admin_area_delete:"aa_area_delete",bk_admin_backup:"aa_backup",bk_admin_restore_backup:"aa_restore_backup",bk_admin_verify_set:"aa_verify_set",bk_admin_agency_set:"aa_agency_set"};
if(typeof GX_T!=="undefined") GX_T.admCountriesHint={ar:"اختر دولة واحدة على الأقل. المشرف لا يرى ولا يدير إلا الدول المختارة.",en:"Choose at least one country. The admin only sees and manages the chosen countries.",de:"Mindestens ein Land wählen. Der Admin sieht und verwaltet nur die gewählten Länder.",fr:"Choisissez au moins un pays. L'admin ne voit et ne gère que les pays choisis."};
if(typeof GX_T!=="undefined"&&!GX_T.aa_login_as_admin) GX_T.aa_login_as_admin={ar:"دخل لوحة مشرف آخر",en:"Opened another admin's panel",de:"Panel eines anderen Admins geöffnet"};
if(typeof GX_T!=="undefined"&&!GX_T.aa_promote_member) GX_T.aa_promote_member={ar:"ترقية عضو إلى مشرف",en:"Made a member an admin",de:"Mitglied zum Admin gemacht"};
// results of «ترقية عضو موجود إلى مشرف» (also redrawn alone while typing, so the search box keeps its focus)
// ── «المشرفون» page, rebuilt 2026-11-28 (owner: "what a mess… make it nice and easy" + "more specific control on permissions") ──
// One «+ إضافة مشرف» button opens one form: 1 who (a member who already has an account, or a new person) · 2 countries
// (at least one) · 3 permissions (each with what it does, sensitive ones marked, the pages the admin will see) → one save.
// No window.confirm/prompt here: the desktop app's browser and the phone app answer them «no» silently, so risky
// actions (remove, unpair Telegram, new password) ask on the admin's card itself. No .blk cards, so no section bar.
function aaL(o){ return pickL(o) }
var AA_SENSITIVE=["listings_delete","users_delete","users_edit","passwords","verify","login_as","notify","campaigns","settings","bot_cfg","storage","audit"];
// doing implies seeing: ticking an «edit/delete» permission ticks its «view»; unticking «view» unticks what needs it
var AA_NEEDS={listings_edit:"listings_view",listings_delete:"listings_view",users_edit:"users_view",users_delete:"users_view",passwords:"users_view",login_as:"users_view",verify:"users_view"};
function aaCss(){ if(document.getElementById("aaCss")) return; var st=document.createElement("style"); st.id="aaCss";
  st.textContent=[
  ".aa-top{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px}",
  ".aa-top .aa-tt{flex:1 1 240px;min-width:0;color:var(--grey);font-size:13px;line-height:1.6}.aa-top .aa-tt b{color:var(--ink);font-size:14px}",
  ".aa-panel{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin-bottom:18px;box-shadow:0 6px 24px rgba(20,33,61,.07)}",
  ".aa-ph{display:flex;align-items:center;justify-content:space-between;gap:10px}.aa-ph b{font-size:16px;color:var(--ink)}",
  ".aa-step{display:flex;align-items:center;gap:8px;margin:20px 0 10px;font-weight:700;color:var(--ink);font-size:14px}",
  ".aa-num{width:24px;height:24px;border-radius:50%;background:var(--navy);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:12.5px;flex:none}",
  ".aa-step.done .aa-num{background:var(--ok)}",
  ".aa-seg{display:inline-flex;flex-wrap:wrap;border:1px solid var(--line);border-radius:10px;padding:3px;gap:3px;background:var(--page)}",
  ".aa-seg button{border:0;background:transparent;padding:8px 14px;border-radius:8px;font:600 13px var(--f);color:var(--grey);cursor:pointer}",
  ".aa-seg button.on{background:var(--card);color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.14)}",
  ".aa-search{margin-top:12px;max-width:540px}.aa-search input{width:100%;box-sizing:border-box}",
  ".aa-res{display:flex;flex-direction:column;gap:6px;margin-top:8px}",
  ".aa-mem{display:flex;align-items:center;gap:10px;text-align:start;width:100%;border:1px solid var(--line);background:var(--card);border-radius:10px;padding:9px 12px;cursor:pointer;font:inherit;color:var(--ink)}",
  ".aa-mem:hover,.aa-mem:focus-visible{border-color:var(--gold);outline:none}",
  ".aa-mi{flex:1;min-width:0}.aa-mi small{display:block;color:var(--grey);font-size:12px;margin-top:2px}",
  ".aa-picked{display:flex;align-items:center;gap:10px;max-width:540px;margin-top:12px;border:1.5px solid var(--ok);border-radius:10px;padding:10px 12px;color:var(--ink)}",
  ".aa-new{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-top:12px;max-width:760px}",
  ".aa-cs{display:flex;flex-wrap:wrap;gap:8px}",
  ".aa-cs label{position:relative;display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:999px;padding:7px 14px;cursor:pointer;font-size:13.5px;color:var(--ink);background:var(--card);user-select:none}",
  ".aa-cs input{position:absolute;opacity:0;pointer-events:none}.aa-cs label.on{border-color:var(--navy);background:var(--navy);color:#fff}",
  ".aa-cs label:focus-within{outline:2px solid var(--gold);outline-offset:2px}",
  ".aa-hint{color:var(--grey);font-size:12.5px;margin-top:6px;line-height:1.6}",
  ".aa-roles{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:12px}.aa-roles>span{color:var(--grey);font-size:12.5px;margin-inline-end:4px}",
  ".aa-pgs{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}",
  ".aa-pg{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--card)}",
  ".aa-pgh{display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--page);border-bottom:1px solid var(--line)}",
  ".aa-pgh label{display:flex;align-items:center;gap:8px;flex:1;cursor:pointer;font-weight:700;color:var(--ink);font-size:13.5px}",
  ".aa-pgn{font-size:12px;color:var(--grey);font-variant-numeric:tabular-nums}.aa-pgn.some{color:var(--navy);font-weight:700}",
  ".aa-p{display:flex;align-items:flex-start;gap:9px;padding:9px 12px;cursor:pointer;border-top:1px solid var(--line)}.aa-p:first-child{border-top:0}",
  ".aa-p:hover{background:var(--page)}.aa-p input{margin-top:3px;flex:none}.aa-p b{font-size:13px;color:var(--ink);font-weight:600}",
  ".aa-p small{display:block;color:var(--grey);font-size:12px;line-height:1.5;margin-top:1px}",
  ".aa-sens{display:inline-block;margin-inline-start:6px;padding:1px 7px;border-radius:999px;font-size:10.5px;font-style:normal;font-weight:700;color:#B42318;background:rgba(220,38,38,.10);vertical-align:1px}",
  ".aa-pages{margin-top:12px;padding:10px 12px;border-radius:10px;background:var(--page);font-size:12.5px;color:var(--grey);line-height:1.9}.aa-pages b{color:var(--ink)}",
  ".aa-pages .chip{margin:2px}",
  ".aa-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:20px;padding-top:16px;border-top:1px solid var(--line)}",
  ".aa-sum{flex:1 1 260px;font-size:13.5px;color:var(--ink);line-height:1.8}.aa-err{flex-basis:100%;color:var(--danger);font-size:13px;font-weight:600}",
  ".aa-ask{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px;padding:10px 12px;border-radius:10px;background:rgba(220,38,38,.07);border:1px solid rgba(220,38,38,.25);font-size:13px;color:var(--ink);flex-basis:100%}",
  ".aa-ask.pw{background:var(--page);border-color:var(--line)}.aa-ask>span{flex:1 1 220px}.aa-ask input{flex:1 1 180px;min-width:0}",
  ".tmcard.aa-flash{outline:2px solid var(--ok);outline-offset:2px;transition:outline-color .6s}",
  ".aa-imp{position:sticky;top:62px;z-index:25;display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:0 0 14px;padding:12px 14px;border-radius:12px;background:#C4881F;color:#fff;font-size:13.5px;line-height:1.6;box-shadow:0 6px 18px rgba(196,136,31,.35)}",
  ".aa-imp span{flex:1 1 260px}.aa-imp .btn-n{background:#fff;color:#14213D;border-color:#fff}",
  ".aa-mx{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--card)}",
  ".aa-mxs+.aa-mxs{border-top:1px solid var(--line)}.aa-mxh{padding:9px 14px;background:var(--page);font-weight:700;font-size:13.5px;color:var(--ink)}.aa-mxh small{font-weight:400;color:var(--grey);font-size:12px}",
  ".aa-mxr{display:flex;align-items:center;gap:12px;padding:9px 14px;border-top:1px solid var(--line);flex-wrap:wrap}.aa-mxn{flex:1 1 220px;min-width:0}.aa-mxn b{font-size:13.5px;font-weight:600;color:var(--ink)}.aa-mxn small{display:block;color:var(--grey);font-size:12px;margin-top:1px}",
  ".aa-seg2{display:inline-flex;border:1px solid var(--line);border-radius:9px;overflow:hidden;flex:none}",
  ".aa-seg2 label{position:relative;padding:6px 12px;font-size:12.5px;color:var(--grey);cursor:pointer;user-select:none;min-width:44px;text-align:center}.aa-seg2 label+label{border-inline-start:1px solid var(--line)}",
  ".aa-seg2 input{position:absolute;opacity:0;pointer-events:none}.aa-seg2 label.on{background:var(--navy);color:#fff;font-weight:700}.aa-seg2 label.on.z{background:var(--page);color:var(--ink)}.aa-seg2 label.on.d{background:var(--danger);color:#fff}",
  ".aa-seg2 label:focus-within{outline:2px solid var(--gold);outline-offset:-2px}",
  ".aa-x{display:flex;align-items:flex-start;gap:10px;padding:10px 14px;border-top:1px solid var(--line);cursor:pointer}.aa-x input{margin-top:3px}.aa-x b{font-size:13.5px;font-weight:600;color:var(--ink)}.aa-x small{display:block;color:var(--grey);font-size:12px}",
  ".aa-help{margin-top:18px;color:var(--grey);font-size:13px;line-height:1.8}.aa-help summary{cursor:pointer;font-weight:600;color:var(--ink)}"
  ].join(""); document.head.appendChild(st) }
function aaCname(cc){ return countryName(countryOf(cc)||{code:cc})||cc }
function aaWho(A){ return A.mode==="new" ? String(A.name||"").trim() : (A.sel ? ((A.sel.name||"")+" "+(A.sel.family_name||"")).trim() : "") }
function aaWhoOk(A){ return A.mode==="new" ? !!(aaWho(A) && String(A.phone||"").replace(/\D/g,"").length>=6 && String(A.pass||"").length>=6) : !!A.sel }
function aaAcct(k){ return k==="agency"?aaL({ar:"مكتب عقاري",en:"Agency",de:"Büro"}):k==="broker"?aaL({ar:"وسيط",en:"Broker",de:"Makler"}):"" }
function aaPermCount(n){ if(!n) return aaL({ar:"بدون صلاحيات",en:"no permissions",de:"keine Rechte"});
  if(L!=="ar") return n+" "+aaL({en:"permissions",de:"Rechte"});
  return n===1?"صلاحية وحدة":n===2?"صلاحيتين":n<=10?n+" صلاحيات":n+" صلاحية" }
// the pages an admin with these permissions sees in the menu (same rule as canTab, without the super-only pages)
function aaPagesFor(perms){ var lbl=ADM._LBL||{}, out=[]; perms=aaExpand(perms);
  Object.keys(TAB_PERM).forEach(function(k){ var p=TAB_PERM[k]; if(p==="super"||!lbl[k]) return; var ok=Array.isArray(p)?p.some(function(x){ return perms.indexOf(x)>-1 }):perms.indexOf(p)>-1; if(ok) out.push(lbl[k]) });
  return out }
function aaPagesHtml(perms){ var pg=aaPagesFor(perms);
  return '<b>'+aaL({ar:"الصفحات التي ستظهر له في القائمة:",en:"Pages they will see in the menu:",de:"Seiten im Menü:"})+'</b> '+
    (pg.length?pg.map(function(x){ return '<span class="chip">'+esc(x)+'</span>' }).join(""):aaL({ar:"لا صفحات بعد (الرئيسية فقط).",en:"none yet (home only).",de:"noch keine (nur Start)."})) }
// the permission table: one row per page with its levels, then the sensitive switches, then the pages line
function aaPermsHtml(sel,cls){ sel=aaExpand(sel||[]);
  return '<div class="aa-roles"><span>'+aaL({ar:"ابدأ من قالب جاهز:",en:"Start from a template:",de:"Vorlage:"})+'</span>'+
      Object.keys(ADM_ROLES).map(function(r){ return '<button type="button" class="ab" data-aarole="'+r+'" data-aacls="'+cls+'">'+GX("pRole_"+r)+'</button>' }).join("")+
      '<button type="button" class="ab" data-aarole="" data-aacls="'+cls+'">'+aaL({ar:"مسح الكل",en:"Clear all",de:"Alle abwählen"})+'</button></div>'+
    '<div class="aa-mx" data-aamx="'+cls+'">'+ADM_PAGES.map(function(s){
      return '<div class="aa-mxs"><div class="aa-mxh">'+esc(aaL(s[0]))+'</div>'+s[1].map(function(r){ var cur=aaLevelOf(sel,r[0]), b="";
        for(var l=0;l<=r[1];l++) b+='<label class="'+(cur===l?'on':'')+(l===0?' z':'')+(l===3?' d':'')+'"><input type="radio" name="'+cls+'_'+r[0]+'" value="'+l+'" data-aapg="'+r[0]+'"'+(cur===l?' checked':'')+'>'+esc(aaL(AA_LV[l]))+'</label>';
        return '<div class="aa-mxr"><div class="aa-mxn"><b>'+esc(aaL(r[2]))+'</b>'+(r[3]?'<small>'+esc(aaL(r[3]))+'</small>':'')+'</div><div class="aa-seg2" role="radiogroup" aria-label="'+esc(aaL(r[2]))+'">'+b+'</div></div>' }).join("")+'</div>' }).join("")+
    '<div class="aa-mxs"><div class="aa-mxh">'+aaL({ar:"أشيا حساسة",en:"Sensitive actions",de:"Heikle Aktionen"})+' <small>'+aaL({ar:"كل وحدة لحالها، مطفية إلا إذا شغّلتها",en:"each on its own, off unless you turn it on",de:"einzeln, standardmäßig aus"})+'</small></div>'+
      AA_X.map(function(x){ return '<label class="aa-x"><input type="checkbox" class="'+cls+'X" value="'+x[0]+'"'+(sel.indexOf(x[0])>-1?' checked':'')+'><span><b>'+esc(aaL(x[1]))+'</b><em class="aa-sens">'+aaL({ar:"حساسة",en:"sensitive",de:"heikel"})+'</em>'+(x[2]?'<small>'+esc(aaL(x[2]))+'</small>':'')+'</span></label>' }).join("")+'</div></div>'+
    '<div class="aa-pages" data-aapages="'+cls+'">'+aaPagesHtml(sel)+'</div>' }
function aaCollect(cls){ var out=[];
  $$('[data-aamx="'+cls+'"] input[type=radio]:checked').forEach(function(i){ var l=+i.value; if(l>0) out.push(i.dataset.aapg+"."+AA_LVK[l]) });
  $$("input."+cls+"X:checked").forEach(function(c){ out.push(c.value) });
  return out }
function aaApplyRole(cls,role){ var set=aaExpand(ADM_ROLES[role]||[]);
  $$('[data-aamx="'+cls+'"] input[type=radio]').forEach(function(i){ i.checked = +i.value===aaLevelOf(set,i.dataset.aapg) });
  $$("input."+cls+"X").forEach(function(c){ c.checked=false }) }
function aaPermSum(list){ list=aaExpand(list||[]); var pages=AA_PAGE_KEYS.filter(function(k){ return list.indexOf(k+".view")>-1 }).length, x=list.filter(function(k){ return k.indexOf("x.")===0 }).length;
  if(!pages&&!x) return aaL({ar:"بدون صلاحيات",en:"no permissions",de:"keine Rechte"});
  return (L==="ar"?pages+" صفحات":pages+" "+aaL({en:"pages",de:"Seiten"}))+(x?' · <span style="color:var(--danger)">'+x+' '+aaL({ar:"حساسة",en:"sensitive",de:"heikel"})+'</span>':'') }
function aaPermChips(a){ if(a.is_super_admin) return '<span class="chip gold">'+t("allPermissions")+'</span>'; var p=aaExpand(a.permissions||[]);
  var rows=AA_PAGE_KEYS.map(function(k){ var l=aaLevelOf(p,k); return l?'<span class="chip">'+esc(aaL(aaPageRow(k)[2]))+': '+esc(aaL(AA_LV[l]))+'</span>':'' }).filter(Boolean);
  var xs=AA_X.filter(function(x){ return p.indexOf(x[0])>-1 }).map(function(x){ return '<span class="chip" style="color:var(--danger)">'+esc(aaL(x[1]))+'</span>' });
  if(!rows.length&&!xs.length) return '<span class="chip muted">'+aaL({ar:"بدون صلاحيات",en:"No permissions",de:"Keine Rechte"})+'</span>';
  var all=xs.concat(rows); return all.slice(0,6).join("")+(all.length>6?'<span class="chip muted">+'+(all.length-6)+'</span>':'') }
function aaCountriesHtml(sel,cls){ return '<div class="aa-cs">'+(ADM.countries||[]).map(function(c){ var on=(sel||[]).indexOf(c.code)>-1;
  return '<label class="'+(on?'on':'')+'"><input type="checkbox" class="'+cls+'" value="'+escOnce(c.code)+'"'+(on?' checked':'')+'>'+flagOf(c.code)+' '+esc(countryName(c))+'</label>' }).join("")+'</div>' }
function aaResHtml(A){
  if(A.loading) return '<div class="aa-hint">'+aaL({ar:"عم دوّر…",en:"Searching…",de:"Suche…"})+'</div>';
  if(!A.res) return '<div class="aa-hint">'+aaL({ar:"بتطلع الأسماء وإنت عم تكتب، من تاني حرف. فيك تكتب جزء من الاسم، أو 4 أرقام من الهاتف، أو رقم العضوية.",en:"Names appear as you type (from the 2nd letter): part of a name, 4+ phone digits or the member number.",de:"Namen erscheinen beim Tippen (ab dem 2. Zeichen)."})+'</div>';
  if(!A.res.length) return '<div class="aa-hint">'+aaL({ar:"ما لقيت عضو بهالبحث. جرّب جزء تاني من الاسم أو آخر 4 أرقام من الهاتف. (المشرفين الحاليين ما بيطلعوا هون.)",en:"No member found. Try another part of the name or the last 4 phone digits. (Current admins are not listed.)",de:"Kein Mitglied gefunden."})+'</div>';
  return A.res.map(function(m){ var nm=((m.name||"")+" "+(m.family_name||"")).trim()||"—", ac=aaAcct(m.account_type);
    return '<button type="button" class="aa-mem" data-aapick="'+esc(m.id)+'"><span class="ava2">'+esc((m.name||"?").charAt(0))+'</span><span class="aa-mi"><b>'+esc(nm)+'</b><small><span class="ltr">'+esc([m.member_no,m.phone].filter(Boolean).join(" · "))+'</span>'+(ac?' · '+esc(ac):'')+'</small></span></button>' }).join("") }
// ════ Team page v2 (2026-12-03): list → admin page → add wizard, in the manner of Shopify «Users and permissions» ════
// the list answers «who can get in, and with what» at a glance; every action lives on the admin's own page
function aaCss2(){ if(document.getElementById("aaCss2")) return; var st=document.createElement("style"); st.id="aaCss2";
  st.textContent=[
  ".tm2-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}.tm2-head p{margin:4px 0 0;color:var(--grey);font-size:13px;line-height:1.6;max-width:62ch}",
  ".tm2-tools{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px}.tm2-tools input{flex:1 1 240px;min-width:0;max-width:420px}",
  ".tm2-chips{display:flex;gap:6px;flex-wrap:wrap}.tm2-chip{border:1px solid var(--line);background:var(--card);color:var(--ink);border-radius:999px;padding:6px 12px;font:600 12.5px var(--f);cursor:pointer;min-height:34px}",
  ".tm2-chip b{font-variant-numeric:tabular-nums;color:var(--grey);margin-inline-start:4px;font-weight:600}.tm2-chip.on{background:var(--navy);border-color:var(--navy);color:#fff}.tm2-chip.on b{color:rgba(255,255,255,.75)}",
  ".tm2-list{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}",
  ".tm2-cols,.tm2-row{display:grid;grid-template-columns:minmax(0,2.2fr) minmax(0,1.3fr) minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:center;padding:12px 16px}",
  ".tm2-cols{background:var(--page);font-size:12px;color:var(--grey);font-weight:600;border-bottom:1px solid var(--line)}",
  ".tm2-row{width:100%;border:0;border-top:1px solid var(--line);background:transparent;text-align:start;font:inherit;color:var(--ink);cursor:pointer}.tm2-row:first-of-type{border-top:0}",
  ".tm2-row:hover{background:var(--page)}.tm2-row:focus-visible{outline:2px solid var(--gold);outline-offset:-2px}",
  ".tm2-who{display:flex;align-items:center;gap:10px;min-width:0}.tm2-who>span:last-child{min-width:0}.tm2-who b{display:block;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
  ".tm2-who small,.tm2-row small{display:block;color:var(--grey);font-size:12px;margin-top:2px}.tm2-cell{font-size:13px;min-width:0;overflow:hidden;text-overflow:ellipsis}",
  ".tm2 .st-bad{background:rgba(220,38,38,.1);color:var(--danger)}",
  ".tm2-empty{padding:28px 16px;text-align:center;color:var(--grey);font-size:13.5px}",
  "@media(max-width:760px){.tm2-cols{display:none}.tm2-row{grid-template-columns:auto minmax(0,1fr);grid-template-areas:'who st' 'meta meta';gap:6px 10px}.tm2-row>.tm2-who{grid-area:who}.tm2-row>.tm2-stc{grid-area:st;justify-self:end}",
  ".tm2-row>.tm2-cell:not(.tm2-stc){display:none}.tm2-row>.tm2-meta{display:block;grid-area:meta;color:var(--grey);font-size:12px}}",
  ".tm2-meta{display:none}",
  ".tm2-back{display:inline-flex;align-items:center;gap:6px;border:0;background:transparent;color:var(--grey);font:600 13px var(--f);cursor:pointer;padding:6px 0;margin-bottom:6px}.tm2-back:hover{color:var(--ink)}",
  ".tm2 .ava2{width:38px;height:38px;border-radius:50%;background:var(--page);border:1px solid var(--line);color:var(--ink);display:inline-grid;place-items:center;font-weight:700;font-size:15px;flex:none;line-height:1}",
  ".tm2-hero{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:16px}.tm2-hero .ava2.big{width:56px;height:56px;font-size:22px;border-radius:50%}",
  ".tm2-hero h2{margin:0;font-size:20px;color:var(--ink);display:flex;align-items:center;gap:8px;flex-wrap:wrap}.tm2-hero small{display:block;color:var(--grey);font-size:12.5px;margin-top:3px}",
  ".tm2-hero .tm2-hacts{margin-inline-start:auto;display:flex;gap:8px;flex-wrap:wrap}",
  ".tm2-grid{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:16px;align-items:start}@media(max-width:980px){.tm2-grid{grid-template-columns:minmax(0,1fr)}}",
  ".tm2-card{background:var(--card);border:1px solid var(--line);border-radius:14px;margin-bottom:16px}.tm2-card>h3{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:0;padding:14px 16px;font-size:14.5px;color:var(--ink);border-bottom:1px solid var(--line)}",
  ".tm2-card>.in{padding:14px 16px}.tm2-card.danger{border-color:rgba(220,38,38,.35)}.tm2-card.danger>h3{color:var(--danger)}",
  ".tm2-kv{display:grid;grid-template-columns:minmax(110px,max-content) minmax(0,1fr);gap:8px 14px;font-size:13.5px;align-items:center}.tm2-kv>span:nth-child(odd){color:var(--grey);font-size:12.5px}",
  ".tm2-line{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--line)}.tm2-line:first-child{border-top:0;padding-top:0}.tm2-line>div{flex:1 1 220px;min-width:0}.tm2-line b{display:block;font-size:13.5px;color:var(--ink)}.tm2-line small{display:block;color:var(--grey);font-size:12.5px;margin-top:2px;line-height:1.55}",
  ".tm2-act{list-style:none;margin:0;padding:0}.tm2-act li{display:flex;gap:10px;align-items:baseline;padding:8px 0;border-top:1px solid var(--line);font-size:13px}.tm2-act li:first-child{border-top:0}.tm2-act time{color:var(--grey);font-size:12px;flex:none;min-width:86px}.tm2-act span{flex:1;min-width:0;overflow-wrap:anywhere}",
  ".tm2-pwbox{margin-top:10px;padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--page)}",
  ".tm2-steps{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 16px;padding:0;list-style:none;counter-reset:s}.tm2-steps li{display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:999px;background:var(--page);color:var(--grey);font-size:13px;font-weight:600}",
  ".tm2-steps li i{font-style:normal;width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:var(--line);color:var(--ink);font-size:12px}",
  ".tm2-steps li.on{background:var(--navy);color:#fff}.tm2-steps li.on i{background:#fff;color:var(--navy)}.tm2-steps li.done i{background:var(--ok);color:#fff}",
  ".tm2-foot{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end;padding:14px 16px;border-top:1px solid var(--line)}.tm2-foot .aa-err{flex:1 1 100%;order:-1}",
  ".tm2-rev{display:grid;grid-template-columns:minmax(110px,max-content) minmax(0,1fr);gap:12px 16px;font-size:13.5px}.tm2-rev>span:nth-child(odd){color:var(--grey);font-size:12.5px;padding-top:3px}",
  ".tm2-must{max-width:460px;margin:0 auto}"
  ].join(""); document.head.appendChild(st) }

function aaName(a){ return ((a.name||"")+" "+(a.family_name||"")).trim()||"—" }
function aaState(a){ if(a.is_super_admin) return "owner"; if(a.suspended_at) return "suspended"; if(+a.locked_secs>0) return "locked"; if(a.has_password===false) return "nopw";
  if(!a.last_login&&!a.last_seen_at) return "invited"; if(a.must_change) return "mustchange"; return "active" }
var AA_ST={owner:["st-hidden",{ar:"مشرف رئيسي",en:"Owner",de:"Inhaber"}],active:["st-live",{ar:"نشط",en:"Active",de:"Aktiv"}],
  invited:["st-pending",{ar:"لم يدخل بعد",en:"Not signed in yet",de:"Noch nicht angemeldet"}],mustchange:["st-pending",{ar:"عليه تغيير كلمة المرور",en:"Must change password",de:"Muss Passwort ändern"}],
  locked:["st-bad",{ar:"مقفول مؤقتاً",en:"Locked",de:"Gesperrt"}],nopw:["st-bad",{ar:"بلا كلمة مرور",en:"No password",de:"Kein Passwort"}],
  suspended:["st-removed",{ar:"موقوف",en:"Suspended",de:"Pausiert"}]};
function aaPill(a){ var s=AA_ST[aaState(a)]; return '<span class="st '+s[0]+'">'+esc(aaL(s[1]))+'</span>' }
function aaCsTxt(a){ return a.is_super_admin||!(a.admin_countries&&a.admin_countries.length) ? esc(GX("tmAllCountries")) : a.admin_countries.map(function(cc){ return flagOf(cc)+' '+esc(aaCname(cc)) }).join("، ") }
function aaRoleTxt(a){ return a.is_super_admin ? esc(t("allPermissions")) : aaPermSum(a.permissions) }
function aaLastTxt(a){ return (a.last_login||a.last_seen_at) ? when(a.last_login||a.last_seen_at) : '<span style="color:var(--grey)">'+aaL({ar:"أبداً",en:"Never",de:"Nie"})+'</span>' }
function aaDevices(n){ return L==="ar"?arCount(n,["جهاز","جهازين","أجهزة","جهازاً"]):n+" "+aaL({en:n===1?"device":"devices",de:n===1?"Gerät":"Geräten"}) }

// ── the list ──
function aaRowsHtml(admins){ var f=ADM.aaF||"all", q=String(ADM.aaQ||"").trim().toLowerCase();
  var rows=admins.filter(function(a){ return (f==="all"||aaState(a)===f) && (!q || [aaName(a),a.phone,a.member_no].join(" ").toLowerCase().indexOf(q)>-1) });
  if(!rows.length) return '<div class="tm2-empty">'+aaL({ar:"لا يوجد مشرف بهذا البحث.",en:"No admin matches.",de:"Kein Treffer."})+'</div>';
  return rows.map(function(a){ return '<button type="button" class="tm2-row" data-aaview="'+esc(a.id)+'">'+
    '<span class="tm2-who"><span class="ava2">'+esc((a.name||"?").charAt(0))+'</span><span><b>'+esc(aaName(a))+(a.id===ADM.meId?' <small style="display:inline;color:var(--grey)">('+aaL({ar:"أنت",en:"you",de:"Sie"})+')</small>':'')+'</b><small class="ltr">'+esc([a.phone,a.member_no].filter(Boolean).join(" · "))+'</small></span></span>'+
    '<span class="tm2-cell">'+aaRoleTxt(a)+'</span><span class="tm2-cell">'+aaCsTxt(a)+'</span><span class="tm2-cell tm2-stc">'+aaPill(a)+'</span><span class="tm2-cell">'+aaLastTxt(a)+'</span>'+
    '<span class="tm2-meta">'+aaRoleTxt(a)+' · '+aaCsTxt(a)+' · '+aaL({ar:"آخر دخول",en:"Last sign-in",de:"Letzte Anmeldung"})+': '+aaLastTxt(a)+'</span></button>' }).join("") }
function aaListHtml(admins){
  if(!admins.length) return '<div class="done2"><b>'+(ADM._adminsErr?esc(admErrMsg(ADM._adminsErr)):ADM._adminsDone?GX("noAdminsYet"):t("loading"))+'</b></div>';
  var f=ADM.aaF||"all", cnt={all:admins.length}; admins.forEach(function(a){ var s=aaState(a); cnt[s]=(cnt[s]||0)+1 });
  var chips=[["all",{ar:"الكل",en:"All",de:"Alle"}]].concat(["active","invited","mustchange","locked","nopw","suspended"].filter(function(k){ return cnt[k] }).map(function(k){ return [k,AA_ST[k][1]] }));
  return '<div class="tm2-tools"><input id="aaFind" type="search" autocomplete="off" class="noguard" aria-label="'+esc(aaL({ar:"بحث في المشرفين",en:"Search admins",de:"Admins suchen"}))+'" placeholder="'+esc(aaL({ar:"ابحث بالاسم أو الهاتف أو رقم العضوية",en:"Search by name, phone or member number",de:"Name, Telefon oder Mitgliedsnummer"}))+'" value="'+escOnce(ADM.aaQ||"")+'">'+
      '<div class="tm2-chips" role="group" aria-label="'+esc(aaL({ar:"تصفية حسب الحالة",en:"Filter by status",de:"Nach Status filtern"}))+'">'+chips.map(function(c){ return '<button type="button" class="tm2-chip'+(f===c[0]?' on':'')+'" data-aaf="'+c[0]+'" aria-pressed="'+(f===c[0])+'">'+esc(aaL(c[1]))+'<b>'+(cnt[c[0]]||0)+'</b></button>' }).join("")+'</div></div>'+
    '<div class="tm2-list"><div class="tm2-cols" aria-hidden="true"><span>'+aaL({ar:"المشرف",en:"Admin",de:"Admin"})+'</span><span>'+t("permissionsL")+'</span><span>'+GX("admCountriesL")+'</span><span>'+aaL({ar:"الحالة",en:"Status",de:"Status"})+'</span><span>'+aaL({ar:"آخر دخول",en:"Last sign-in",de:"Letzte Anmeldung"})+'</span></div>'+
    '<div id="aaRows">'+aaRowsHtml(admins)+'</div></div>' }

// ── one admin's page ──
function aaActHtml(id){ var A=(ADM.aaAct||{})[id];
  if(A===undefined) return '<div class="hintx">'+t("loading")+'</div>';
  if(A&&A.error) return '<div class="hintx">'+esc(admErrMsg(A.error))+'</div>';
  if(!A.length) return '<div class="hintx">'+aaL({ar:"لا نشاط مسجّل بعد.",en:"No activity yet.",de:"Noch keine Aktivität."})+'</div>';
  return '<ul class="tm2-act">'+A.slice(0,25).map(function(x){ return '<li><time datetime="'+escOnce(x.at)+'">'+when(x.at)+'</time><span>'+esc(auditActLabel(x.action))+(x.target?' <small class="ltr" style="color:var(--grey)">'+esc(String(x.target).slice(0,40))+'</small>':'')+'</span>'+(x.ok?'':'<span class="st st-bad" style="flex:none">'+aaL({ar:"مرفوض",en:"Refused",de:"Abgelehnt"})+'</span>')+'</li>' }).join("")+'</ul>' }
function aaDetailHtml(a){ var me=a.id===ADM.meId, sup=!!a.is_super_admin, st=aaState(a), nm=aaName(a), editing=ADM.editPermsFor===a.id, pwOpen=ADM.aaPw===a.id;
  var h='<button type="button" class="tm2-back" id="aaBack">'+(L==="ar"?"→":"←")+' '+aaL({ar:"المشرفون",en:"Admins",de:"Admins"})+'</button>'+
    '<div class="tm2-hero"><span class="ava2 big">'+esc((a.name||"?").charAt(0))+'</span><div><h2>'+esc(nm)+' '+aaPill(a)+'</h2><small class="ltr">'+esc([a.phone,a.member_no].filter(Boolean).join(" · "))+'</small>'+
      '<small>'+aaL({ar:"مشرف منذ",en:"Admin since",de:"Admin seit"})+' '+esc(String(a.created_at||"").slice(0,10))+'</small></div>'+
      '<div class="tm2-hacts">'+(sup||me||st==="suspended"||a.must_change?'':'<button type="button" class="ab ok" data-aaenter="'+a.id+'">'+aaL({ar:"ادخل لوحته",en:"Open their panel",de:"Sein Panel öffnen"})+'</button>')+'</div></div>';
  if(st==="suspended") h+='<div class="aa-ask" style="margin:0 0 16px"><span>'+aaL({ar:"هذا الحساب موقوف منذ {d}: لا يستطيع دخول اللوحة، وصلاحياته محفوظة كما هي.",en:"Suspended since {d}: cannot open the panel; permissions are kept.",de:"Pausiert seit {d}."}).replace("{d}",esc(String(a.suspended_at).slice(0,10)))+'</span><button type="button" class="ab ok" data-aasusp="0">'+aaL({ar:"إعادة التفعيل",en:"Restore access",de:"Wieder aktivieren"})+'</button></div>';
  h+='<div class="tm2-grid"><div>';
  // access
  h+='<section class="tm2-card"><h3>'+aaL({ar:"الوصول",en:"Access",de:"Zugriff"})+(sup||editing?'':'<button type="button" class="ab" data-editperms="'+a.id+'">'+aaL({ar:"تعديل",en:"Edit",de:"Bearbeiten"})+'</button>')+'</h3><div class="in">';
  var ed=(editing&&ADM.editDraft&&ADM.editDraft.id===a.id)?ADM.editDraft:null;
  if(editing) h+='<b>'+GX("admCountriesL")+'</b><div style="margin:8px 0 4px">'+aaCountriesHtml(ed?ed.cs:(a.admin_countries||[]),"editCountry")+'</div><div class="aa-hint">'+GX("admCountriesHint")+'</div>'+
      '<b style="display:block;margin:16px 0 8px">'+t("permissionsL")+'</b>'+aaPermsHtml(ed?ed.perms:(a.permissions||[]),"editPerm")+
      '<div class="xactions" style="margin-top:12px"><button type="button" class="ab ok" data-saveperms="'+a.id+'">'+t("save")+'</button><button type="button" class="ab" id="aEditPermsCancel">'+t("cancel")+'</button></div>';
  else h+='<div class="tm2-kv"><span>'+GX("admCountriesL")+'</span><span>'+aaCsTxt(a)+'</span><span>'+t("permissionsL")+'</span><span class="chips">'+aaPermChips(a)+'</span></div>'+(sup?'':'<div class="aa-pages" style="margin-top:12px">'+aaPagesHtml(a.permissions||[])+'</div>');
  h+='</div></section>';
  // activity
  h+='<section class="tm2-card"><h3>'+aaL({ar:"آخر النشاط",en:"Recent activity",de:"Letzte Aktivität"})+'<button type="button" class="ab" data-aagoaudit="'+a.id+'">'+aaL({ar:"السجل الكامل",en:"Full log",de:"Ganzes Protokoll"})+'</button></h3><div class="in">'+aaActHtml(a.id)+'</div></section>';
  h+='</div><div>';
  // security
  h+='<section class="tm2-card"><h3>'+aaL({ar:"الأمان والدخول",en:"Security and sign-in",de:"Sicherheit"})+'</h3><div class="in">';
  h+='<div class="tm2-line"><div><b>'+aaL({ar:"الدخول",en:"Sign-in",de:"Anmeldung"})+'</b><small>'+
      (+a.locked_secs>0?aaL({ar:"مقفول {m} بعد محاولات خاطئة.",en:"Locked for {m} after wrong attempts.",de:"{m} gesperrt."}).replace("{m}",L==="ar"?arCount(Math.max(1,Math.ceil(a.locked_secs/60)),["دقيقة","دقيقتين","دقائق","دقيقة"]):Math.max(1,Math.ceil(a.locked_secs/60))+" min"):
       a.last_login?aaL({ar:"آخر دخول",en:"Last sign-in",de:"Letzte Anmeldung"})+' '+when(a.last_login):aaL({ar:"لم يسجّل الدخول بعد.",en:"Has not signed in yet.",de:"Noch nie angemeldet."}))+'</small></div>'+
      (+a.locked_secs>0?'<button type="button" class="ab" data-aaunlock="'+a.id+'">'+aaL({ar:"فكّ القفل",en:"Unlock",de:"Entsperren"})+'</button>':'')+'</div>';
  if(!sup){
    h+='<div class="tm2-line"><div><b>'+t("password")+'</b><small>'+(a.has_password===false?aaL({ar:"لا توجد كلمة مرور: لا يستطيع الدخول.",en:"No password: cannot sign in.",de:"Kein Passwort."}):a.must_change?aaL({ar:"سيختار كلمة مرور جديدة عند دخوله القادم.",en:"Will choose a new password at the next sign-in.",de:"Wählt beim nächsten Login ein neues Passwort."}):aaL({ar:"اختارها بنفسه. لا يعرفها أحد غيره.",en:"Chosen by them; nobody else knows it.",de:"Selbst gewählt."}))+'</small></div>'+
      (pwOpen?'':'<button type="button" class="ab" data-aapw="'+a.id+'">'+aaL({ar:"كلمة مرور مؤقتة",en:"Temporary password",de:"Temporäres Passwort"})+'</button>')+
      (a.must_change&&!pwOpen?'<button type="button" class="ab" data-aamc="0">'+aaL({ar:"إلغاء الطلب",en:"Cancel request",de:"Abbrechen"})+'</button>':'')+'</div>';
    if(pwOpen) h+='<div class="tm2-pwbox">'+pwPair("aaTp",{gen:true})+
      '<label class="xcheck" style="margin-top:8px"><input type="checkbox" id="aaTpMust"'+(ADM.aaPwMust===false?'':' checked')+'><span>'+aaL({ar:"اطلب منه اختيار كلمة مرور خاصة به عند الدخول (يُنصح به)",en:"Ask them to choose their own password at sign-in (recommended)",de:"Beim Login eigenes Passwort wählen lassen (empfohlen)"})+'</span></label>'+
      '<div class="aa-hint">'+aaL({ar:"الحفظ يفكّ القفل إن وُجد ويُخرجه من كل أجهزته. أعطه الكلمة بنفسك.",en:"Saving lifts any lock and signs them out everywhere. Hand it over yourself.",de:"Speichern entsperrt und meldet überall ab."})+'</div>'+
      '<div class="xactions" style="margin-top:10px"><button type="button" class="ab ok" id="aaTpSave">'+t("savePass")+'</button><button type="button" class="ab" id="aaTpCancel">'+t("cancel")+'</button></div></div>';
  }
  h+='<div class="tm2-line"><div><b>'+aaL({ar:"الأجهزة",en:"Devices",de:"Geräte"})+'</b><small>'+(+a.sessions>0?aaL({ar:"داخل الآن على {n}.",en:"Signed in on {n}.",de:"Angemeldet auf {n}."}).replace("{n}",aaDevices(+a.sessions)):aaL({ar:"غير داخل على أي جهاز الآن.",en:"Not signed in anywhere.",de:"Nirgends angemeldet."}))+'</small></div>'+
      (+a.sessions>0&&!me&&!sup?'<button type="button" class="ab bad" data-aarevoke="'+a.id+'">'+aaL({ar:"خروج من كل الأجهزة",en:"Sign out everywhere",de:"Überall abmelden"})+'</button>':'')+'</div>';
  h+='<div class="tm2-line"><div><b>Telegram</b><small>'+(a.tg_paired?'✓ '+GX("tmPaired")+(a.tg_name?' · '+esc(a.tg_name):''):GX("tmNotPaired"))+'</small></div>'+
      '<span style="font-size:12.5px;color:var(--grey)">'+esc(GX("tmAlerts"))+'</span><label class="xswitch" title="'+esc(GX("tmAlerts"))+'"><input type="checkbox" data-tmnotify="'+a.id+'"'+(a.notify_tg!==false?' checked':'')+(sup&&!me?' disabled':'')+' aria-label="'+esc(GX("tmAlerts"))+'"><i></i></label>'+
      (a.tg_paired?'<button type="button" class="ab" data-aaunpair="'+a.id+'">'+GX("tmUnpair")+'</button>':'')+'</div>';
  h+='</div></section>';
  // danger zone
  if(!sup&&!me) h+='<section class="tm2-card danger"><h3>'+aaL({ar:"إجراءات حساسة",en:"Danger zone",de:"Gefahrenzone"})+'</h3><div class="in">'+
      '<div class="tm2-line"><div><b>'+(st==="suspended"?aaL({ar:"إعادة التفعيل",en:"Restore access",de:"Wieder aktivieren"}):aaL({ar:"إيقاف مؤقت",en:"Suspend",de:"Pausieren"}))+'</b><small>'+aaL({ar:"يمنعه من دخول اللوحة فوراً، مع حفظ صلاحياته ودوله لإعادته بضغطة.",en:"Blocks panel access at once; permissions and countries are kept for a one-click restore.",de:"Sperrt sofort; Rechte bleiben erhalten."})+'</small></div>'+
        '<button type="button" class="ab '+(st==="suspended"?'ok':'bad')+'" data-aasusp="'+(st==="suspended"?0:1)+'">'+(st==="suspended"?aaL({ar:"إعادة التفعيل",en:"Restore",de:"Aktivieren"}):aaL({ar:"إيقاف",en:"Suspend",de:"Pausieren"}))+'</button></div>'+
      '<div class="tm2-line"><div><b>'+t("removeAdmin")+'</b><small>'+aaL({ar:"يعود عضواً عادياً. حسابه وإعلاناته تبقى كما هي.",en:"Goes back to a normal member; account and listings stay.",de:"Wird wieder normales Mitglied."})+'</small></div>'+
        '<button type="button" class="ab bad" data-aaremove="'+a.id+'">'+t("removeAdmin")+'</button></div></div></section>';
  return h+'</div></div>' }

// ── add-admin wizard: who → countries → permissions → review ──
var AA_STEPS=[{ar:"الشخص",en:"Person",de:"Person"},{ar:"الدول",en:"Countries",de:"Länder"},{ar:"الصلاحيات",en:"Permissions",de:"Rechte"},{ar:"مراجعة",en:"Review",de:"Prüfen"}];
function aaStepOk(A,n){ return n===1?aaWhoOk(A)&&(A.mode!=="new"||A.pass===A.pass2):n===2?A.cs.length>0:n===3?true:false }
function aaWizHtml(A){ var s=A.step||1;
  var h='<button type="button" class="tm2-back" id="aaClose">'+(L==="ar"?"→":"←")+' '+aaL({ar:"المشرفون",en:"Admins",de:"Admins"})+'</button>'+
    '<div class="tm2-head"><div><h2 style="margin:0;font-size:20px;color:var(--ink)">'+aaL({ar:"إضافة مشرف",en:"Add an admin",de:"Admin hinzufügen"})+'</h2></div></div>'+
    '<ol class="tm2-steps">'+AA_STEPS.map(function(x,i){ var n=i+1; return '<li class="'+(n===s?'on':n<s?'done':'')+'"'+(n===s?' aria-current="step"':'')+'><i>'+(n<s?'✓':n)+'</i>'+esc(aaL(x))+'</li>' }).join("")+'</ol>'+
    '<div class="tm2-card aa-panel" id="aaPanel" style="padding:0"><div class="in">';
  if(s===1){
    h+='<div class="aa-seg"><button type="button" data-aamode="member" class="'+(A.mode!=="new"?'on':'')+'">'+aaL({ar:"عضو عنده حساب على بلكون",en:"A member with an account",de:"Mitglied mit Konto"})+'</button><button type="button" data-aamode="new" class="'+(A.mode==="new"?'on':'')+'">'+aaL({ar:"شخص جديد (حساب جديد)",en:"A new person (new account)",de:"Neue Person (neues Konto)"})+'</button></div>';
    if(A.mode!=="new"){
      if(A.sel) h+='<div class="aa-picked"><span class="ava2">'+esc((A.sel.name||"?").charAt(0))+'</span><span class="aa-mi"><b>'+esc(aaWho(A)||"—")+'</b><small><span class="ltr">'+esc([A.sel.member_no,A.sel.phone].filter(Boolean).join(" · "))+'</span>'+(aaAcct(A.sel.account_type)?' · '+esc(aaAcct(A.sel.account_type)):'')+'</small></span><button type="button" class="ab" id="aaUnpick">'+aaL({ar:"تغيير",en:"Change",de:"Ändern"})+'</button></div>';
      else h+='<div class="aa-search"><input id="aaQ" type="search" class="noguard" autocomplete="off" placeholder="'+esc(aaL({ar:"اكتب الاسم أو رقم الهاتف أو رقم العضوية…",en:"Type a name, phone or member number…",de:"Name, Telefon oder Mitgliedsnummer…"}))+'" value="'+escOnce(A.q||"")+'"><div class="aa-res" id="aaRes">'+aaResHtml(A)+'</div></div>';
    } else h+='<div class="aa-new"><div class="fl"><label class="req" for="aaName">'+GX("naNameL")+'</label><input id="aaName" autocomplete="off" value="'+escOnce(A.name||"")+'"></div>'+
      '<div class="fl"><label class="req" for="aaPhone">'+t("mobile")+'</label><div class="pw">'+ccSelect("aaCC",A.cc||phoneCC())+'<input id="aaPhone" inputmode="numeric" autocomplete="off" value="'+escOnce(A.phone||"")+'"></div></div>'+
      pwPair("aaPw",{gen:true,label:aaL({ar:"كلمة مرور مؤقتة",en:"Temporary password",de:"Temporäres Passwort"})})+'<div class="aa-hint">'+aaL({ar:"أعطها له بنفسك. عند أول دخول سيُطلب منه اختيار كلمة مرور خاصة به، فلا يعرفها أحد غيره.",en:"Hand it over yourself. At the first sign-in they must choose their own password, so nobody else knows it.",de:"Beim ersten Login wählt er ein eigenes Passwort."})+'</div></div>';
  } else if(s===2) h+='<div id="aaCs">'+aaCountriesHtml(A.cs,"aaCountry")+'</div><div class="aa-hint">'+aaL({ar:"لا يرى ولا يدير إلا الدول التي تختارها. دولة واحدة على الأقل.",en:"They only see and manage the chosen countries. At least one.",de:"Nur die gewählten Länder. Mindestens eines."})+'</div>';
  else if(s===3) h+='<div id="aaPerms">'+aaPermsHtml(A.perms,"aaPerm")+'</div>';
  else { var pa={permissions:A.perms};
    h+='<div class="tm2-rev"><span>'+aaL({ar:"الشخص",en:"Person",de:"Person"})+'</span><span><b>'+esc(aaWho(A))+'</b> <span class="ltr" style="color:var(--grey)">'+esc(A.mode==="new"?"+"+String(A.cc||phoneCC()).replace(/\D/g,"")+" "+String(A.phone||"").replace(/\D/g,""):[A.sel&&A.sel.phone,A.sel&&A.sel.member_no].filter(Boolean).join(" · "))+'</span><br><small style="color:var(--grey)">'+(A.mode==="new"?aaL({ar:"حساب جديد. يختار كلمة مروره عند أول دخول.",en:"New account; chooses their password at the first sign-in.",de:"Neues Konto."}):aaL({ar:"عضو موجود. يدخل بكلمة مرور حسابه.",en:"Existing member; signs in with their account password.",de:"Bestehendes Mitglied."}))+'</small>'+
        (A.mode!=="new"&&A.sel&&A.sel.has_password===false?'<br><small style="color:var(--danger)">'+aaL({ar:"ليس لديه كلمة مرور: بعد الإضافة ضع له كلمة مؤقتة من صفحته.",en:"No password yet: set a temporary one on their page after adding.",de:"Kein Passwort: danach temporäres setzen."})+'</small>':'')+'</span>'+
      '<span>'+GX("admCountriesL")+'</span><span>'+A.cs.map(function(c){ return flagOf(c)+' '+esc(aaCname(c)) }).join("، ")+'</span>'+
      '<span>'+t("permissionsL")+'</span><span class="chips">'+aaPermChips(pa)+'</span>'+
      '<span>'+aaL({ar:"القائمة",en:"Menu",de:"Menü"})+'</span><span>'+aaPagesHtml(A.perms)+'</span></div>';
  }
  h+='</div><div class="tm2-foot">'+(A.msg?'<div class="aa-err" id="aaErr" role="alert">'+esc(A.msg)+'</div>':'')+
    (s>1?'<button type="button" class="ab" id="aaPrev">'+aaL({ar:"السابق",en:"Back",de:"Zurück"})+'</button>':'<button type="button" class="ab" id="aaClose2">'+t("cancel")+'</button>')+
    (s<4?'<button type="button" class="btn-n" id="aaNext">'+aaL({ar:"التالي",en:"Next",de:"Weiter"})+'</button>':'<button type="button" class="btn-n" id="aaSave"'+(A.busy?' disabled':'')+'>'+(A.busy?'…':aaL({ar:"إضافة المشرف",en:"Add admin",de:"Admin hinzufügen"}))+'</button>')+'</div></div>';
  return h }

function admAdminsHtml(){ aaCss(); aaCss2(); admUiCss(); var admins=ADM.admins||[], A=ADM.aa;
  var body;
  if(A) body=aaWizHtml(A);
  else if(ADM.aaView){ var a=admins.filter(function(x){ return x.id===ADM.aaView })[0]; body=a?aaDetailHtml(a):(ADM._adminsDone?(ADM.aaView=null,null):'<div class="done2"><b>'+t("loading")+'</b></div>') }
  if(!body) body='<div class="tm2-head"><p>'+aaL({ar:"كل مشرف يرى ويدير فقط الدول والصفحات التي تختارها له. اضغط على أي مشرف لترى صفحته.",en:"Each admin sees and manages only the countries and pages you choose. Click an admin to open their page.",de:"Jeder Admin sieht nur die gewählten Länder und Seiten."})+'</p>'+
      '<button type="button" class="btn-n" id="aaOpen">+ '+aaL({ar:"إضافة مشرف",en:"Add admin",de:"Admin hinzufügen"})+'</button></div>'+aaListHtml(admins)+
    '<details class="aa-help"><summary>'+aaL({ar:"كيف يصل المشرف تنبيهات تيليغرام؟",en:"How do admins get Telegram alerts?",de:"Telegram-Benachrichtigungen?"})+'</summary><div>'+GX("tmHowPair")+'</div></details>';
  return '<div class="tm2">'+body+'</div>' }

// keeps ADM.aa in step with what is on screen (only the current step's fields exist), so a redraw or a step change loses nothing
function aaSync(){ var A=ADM.aa; if(!A) return; var g=function(id){ var e=$("#"+id); return e?e.value:undefined }, v;
  if((v=g("aaName"))!==undefined) A.name=v; if((v=g("aaCC"))!==undefined) A.cc=v; if((v=g("aaPhone"))!==undefined) A.phone=v; if((v=g("aaPw1"))!==undefined) A.pass=v; if((v=g("aaPw2"))!==undefined) A.pass2=v;
  if((v=g("aaQ"))!==undefined) A.q=v;
  if($("#aaCs")) A.cs=$$(".aaCountry:checked").map(function(c){ return c.value });
  if($("#aaPerms")) A.perms=aaCollect("aaPerm") }
function aaLive(){ if(ADM.aa) aaSync();
  var sp=$("[data-saveperms]"); if(sp) ADM.editDraft={id:sp.dataset.saveperms,perms:aaCollect("editPerm"),cs:$$(".editCountry:checked").map(function(c){ return c.value })};
  ["aaPerm","editPerm"].forEach(function(cls){ var box=$('[data-aapages="'+cls+'"]'); if(!box) return; box.innerHTML=aaPagesHtml(aaExpand(aaCollect(cls)));
    $$('[data-aamx="'+cls+'"] .aa-seg2 label').forEach(function(l){ var i=l.querySelector("input"); l.classList.toggle("on",!!(i&&i.checked)) }) });
  $$(".aa-cs label").forEach(function(l){ var i=l.querySelector("input"); if(i) l.classList.toggle("on",i.checked) }) }
function aaErrText(m){ m=String((m&&m.message)||m||"");
  if(/already an admin/i.test(m)) return aaL({ar:"هذا الشخص مشرف من قبل.",en:"This person is already an admin.",de:"Bereits Admin."});
  if(/phone already registered/i.test(m)) return aaL({ar:"هذا الرقم مسجّل لعضو من قبل. اختر «عضو عنده حساب» وابحث عنه.",en:"This phone already belongs to a member; choose «A member with an account» and search for them.",de:"Nummer gehört bereits einem Mitglied."});
  if(/member not found/i.test(m)) return aaL({ar:"لم أجد هذا العضو. ابحث عنه من جديد.",en:"Member not found; search again.",de:"Mitglied nicht gefunden."});
  if(/at least one country/i.test(m)) return aaL({ar:"اختر دولة واحدة على الأقل.",en:"Choose at least one country.",de:"Mindestens ein Land wählen."});
  return admErrMsg(m) }
function aaStepErr(A,n){
  if(n===1){ if(A.mode!=="new") return A.sel?"":aaL({ar:"اختر العضو من نتائج البحث أولاً.",en:"Pick the member from the search results first.",de:"Zuerst das Mitglied wählen."});
    if(!aaWho(A)) return t("nameRequired"); if(String(A.phone||"").replace(/\D/g,"").length<6) return aaL({ar:"اكتب رقم الهاتف كاملاً.",en:"Enter the full phone number.",de:"Telefonnummer eingeben."});
    if(String(A.pass||"").length<6) return t("shortPass"); if(A.pass!==A.pass2) return t("noMatch"); return "" }
  if(n===2) return A.cs.length?"":aaL({ar:"اختر دولة واحدة على الأقل.",en:"Choose at least one country.",de:"Mindestens ein Land wählen."});
  return "" }
async function aaSave(){ var A=ADM.aa; if(!A||A.busy) return; aaSync(); A.msg="";
  for(var n=1;n<=3;n++){ var e=aaStepErr(A,n); if(e){ A.step=n; A.msg=e; render(); return } }
  A.busy=true; render(); var who=aaWho(A), selId=A.sel&&A.sel.id;
  try{
    if(A.mode==="new") selId=((await rpc("bk_admin_create_admin",{p_token:ADM.token,p_phone:"+"+String(A.cc||phoneCC()).replace(/\D/g,"")+String(A.phone).replace(/\D/g,"").replace(/^0+/,""),p_name:who,p_family:"",p_pass:A.pass,p_permissions:A.perms,p_countries:A.cs}))||{}).id||null;
    else await rpc("bk_admin_promote_member",{p_token:ADM.token,p_user:selId,p_permissions:A.perms,p_countries:A.cs});
  }catch(e){ A.busy=false; A.msg=aaErrText(e); if(/phone already/i.test(e.message||"")) A.step=1; render(); return }
  ADM.aa=null; ADM.aaView=selId||null;
  try{ ADM.admins=(await rpc("bk_admin_list_admins",{p_token:ADM.token}))||[]; ADM._adminsDone=true }catch(e){ ADM._adminsLoaded=false }
  if(!ADM.aaView) ADM.aaView=((ADM.admins||[]).filter(function(a){ return aaName(a)===who })[0]||{}).id||null;
  render(); window.scrollTo(0,0); admToast(aaL({ar:"تمت الإضافة: «{n}» صار مشرفاً",en:"Done: «{n}» is now an admin",de:"Fertig: «{n}» ist jetzt Admin"}).replace("{n}",unesc(who))) }
async function aaReloadAdmins(){ try{ ADM.admins=(await rpc("bk_admin_list_admins",{p_token:ADM.token}))||[]; ADM._adminsDone=true }catch(e){ ADM._adminsLoaded=false } render() }
function aaLoadAct(id,force){ ADM.aaAct=ADM.aaAct||{}; if(!force && ADM.aaAct[id]!==undefined) return;
  ADM.aaAct[id]=undefined; rpc("bk_admin_audit",{p_token:ADM.token,p_admin:id,p_limit:25}).then(function(r){ ADM.aaAct[id]=Array.isArray(r)?r:[]; if(ADM.tab==="admins"&&ADM.aaView===id) render() }).catch(function(e){ ADM.aaAct[id]={error:e.message||"error"}; if(ADM.aaView===id) render() }) }
function aaOpenView(id){ ADM.aaView=id; ADM.editPermsFor=null; ADM.editDraft=null; ADM.aaPw=null; ADM.aa=null; aaLoadAct(id,true); render(); window.scrollTo(0,0) }
// one action on an admin, with the same busy / toast / reload handling everywhere
async function aaDo(btn,fn,args,okMsg){ if(btn&&btn.disabled) return false; if(btn) btn.disabled=true;
  try{ var r=await rpc(fn,args); if(r&&r.error) throw new Error(r.error); await aaReloadAdmins(); if(ADM.aaView) aaLoadAct(ADM.aaView,true); if(okMsg) admToast(okMsg); return r||true }
  catch(e){ if(btn) btn.disabled=false; admToast(aaErrText(e),"bad"); return false } }

function admAdminsWire(){ var A=ADM.aa, a=ADM.aaView&&(ADM.admins||[]).filter(function(x){ return x.id===ADM.aaView })[0], nm=a?unesc(aaName(a)):"";
  if(a && (ADM.aaAct||{})[a.id]===undefined && !(ADM._aaActAsked||{})[a.id]){ ADM._aaActAsked=ADM._aaActAsked||{}; ADM._aaActAsked[a.id]=1; aaLoadAct(a.id) }
  // list
  if($("#aaOpen")) $("#aaOpen").onclick=function(){ var sc=admScope(); ADM.aa={step:1,mode:"member",q:"",res:null,sel:null,cs:(sc&&sc!=="ALL")?[sc]:[],perms:[],name:"",phone:"",pass:"",pass2:"",cc:phoneCC()}; ADM.aaView=null; ADM.editPermsFor=null; render(); window.scrollTo(0,0); var q=$("#aaQ"); if(q) q.focus() };
  if($("#aaFind")) $("#aaFind").oninput=function(){ ADM.aaQ=this.value; var b=$("#aaRows"); if(b){ b.innerHTML=aaRowsHtml(ADM.admins||[]); wireRows() } };
  $$("[data-aaf]").forEach(function(b){ b.onclick=function(){ ADM.aaF=this.dataset.aaf; render() } });
  var wireRows=function(){ $$("[data-aaview]").forEach(function(b){ b.onclick=function(){ aaOpenView(this.dataset.aaview) } }) }; wireRows();
  // wizard
  if(A&&A.mode==="new"){ var p1=$("#aaPw1"), p2=$("#aaPw2"); if(p1&&A.pass&&!p1.value) p1.value=A.pass; if(p2&&A.pass2&&!p2.value) p2.value=A.pass2; if(p1&&A.pass) pwUpdate("aaPw") }
  var closeWiz=function(){ ADM.aa=null; render() };
  if($("#aaClose")) $("#aaClose").onclick=closeWiz; if($("#aaClose2")) $("#aaClose2").onclick=closeWiz;
  $$("[data-aamode]").forEach(function(b){ b.onclick=function(){ aaSync(); ADM.aa.mode=this.dataset.aamode; ADM.aa.msg=""; render(); var f=$(ADM.aa.mode==="new"?"#aaName":"#aaQ"); if(f) f.focus() } });
  if($("#aaUnpick")) $("#aaUnpick").onclick=function(){ aaSync(); ADM.aa.sel=null; render(); var q=$("#aaQ"); if(q){ q.focus(); q.setSelectionRange(q.value.length,q.value.length) } };
  var wirePicks=function(){ $$("[data-aapick]").forEach(function(b){ b.onclick=function(){ var id=this.dataset.aapick; aaSync(); ADM.aa.sel=(ADM.aa.res||[]).filter(function(m){ return m.id===id })[0]||null; ADM.aa.msg=""; render() } }) };
  wirePicks();
  if($("#aaQ")) $("#aaQ").oninput=function(){ var P=ADM.aa, q=this.value.trim(); P.q=this.value; clearTimeout(ADM._aaT);
    var box=$("#aaRes"); if(q.length<2){ P.res=null; P.loading=false; if(box) box.innerHTML=aaResHtml(P); return }
    ADM._aaT=setTimeout(async function(){ var seq=(ADM._aaSeq=(ADM._aaSeq||0)+1); P.loading=true; var bx=$("#aaRes"); if(bx&&!P.res) bx.innerHTML=aaResHtml(P);
      var r=null; try{ r=(await rpc("bk_admin_find_member_for_admin",{p_token:ADM.token,p_q:q}))||[] }catch(e){ r=[] }
      if(seq!==ADM._aaSeq) return; P.loading=false; P.res=r; var b2=$("#aaRes"); if(b2){ b2.innerHTML=aaResHtml(P); wirePicks() } },250) };
  if($("#aaQ")) $("#aaQ").onkeydown=function(e){ if(e.key==="Enter"){ e.preventDefault(); var first=$("[data-aapick]"); if(first && (ADM.aa.res||[]).length===1) first.click() } };
  if($("#aaNext")) $("#aaNext").onclick=function(){ aaSync(); var P=ADM.aa, e=aaStepErr(P,P.step||1); if(e){ P.msg=e; render(); var er=$("#aaErr"); if(er) er.scrollIntoView({block:"center"}); return } P.msg=""; P.step=(P.step||1)+1; render(); window.scrollTo(0,0) };
  if($("#aaPrev")) $("#aaPrev").onclick=function(){ aaSync(); ADM.aa.msg=""; ADM.aa.step=Math.max(1,(ADM.aa.step||1)-1); render(); window.scrollTo(0,0) };
  if($("#aaSave")) $("#aaSave").onclick=aaSave;
  var panel=$("#aaPanel"); if(panel) panel.oninput=function(e){ if(e.target.type!=="checkbox") aaLive() };
  $$("[data-aarole]").forEach(function(b){ b.onclick=function(){ aaApplyRole(this.dataset.aacls,this.dataset.aarole); aaLive() } });
  $$(".aa-mx input").forEach(function(i){ i.addEventListener("change",aaLive) });
  $$(".aa-cs input").forEach(function(i){ i.addEventListener("change",aaLive) });
  aaLive();
  // one admin's page
  if($("#aaBack")) $("#aaBack").onclick=function(){ ADM.aaView=null; ADM.editPermsFor=null; ADM.aaPw=null; render() };
  $$("[data-editperms]").forEach(function(e){ e.onclick=function(){ ADM.editPermsFor=this.dataset.editperms; ADM.editDraft=null; ADM.aaPw=null; render() } });
  if($("#aEditPermsCancel")) $("#aEditPermsCancel").onclick=function(){ ADM.editPermsFor=null; ADM.editDraft=null; render() };
  $$("[data-saveperms]").forEach(function(e){ e.onclick=async function(){ var id=this.dataset.saveperms, btn=this;
    var perms=aaCollect("editPerm"), cs=$$(".editCountry:checked").map(function(c){ return c.value });
    if(!cs.length){ admToast(aaL({ar:"اختر دولة واحدة على الأقل",en:"Choose at least one country",de:"Mindestens ein Land wählen"}),"bad"); return }
    ADM.editPermsFor=null; if(!(await aaDo(btn,"bk_admin_set_permissions",{p_token:ADM.token,p_admin:id,p_permissions:perms,p_countries:cs},t("savedOk")))){ ADM.editPermsFor=id; ADM.editDraft={id:id,perms:perms,cs:cs}; render() } else ADM.editDraft=null } });
  $$("[data-tmnotify]").forEach(function(cb){ cb.onchange=async function(){ var id=this.dataset.tmnotify, on=this.checked, box=this; try{ if(id===ADM.meId) await rpc("bk_admin_me_set",{p_token:ADM.token,p_notify:on}); else await rpc("bk_admin_set_permissions",{p_token:ADM.token,p_admin:id,p_permissions:null,p_countries:null,p_notify:on}); box.defaultChecked=on; admToast(t("savedOk")) }catch(e){ box.checked=!on; admToast(e,"bad") } } });
  $$("[data-aaunlock]").forEach(function(b){ b.onclick=function(){ aaDo(b,"bk_admin_unlock",{p_token:ADM.token,p_user:b.dataset.aaunlock},aaL({ar:"فُكّ القفل. يمكنه الدخول الآن.",en:"Unlocked. They can sign in now.",de:"Entsperrt."})) } });
  if($("#aaTpMust")) $("#aaTpMust").onchange=function(){ ADM.aaPwMust=this.checked };
  $$("[data-aapw]").forEach(function(b){ b.onclick=function(){ ADM.aaPw=this.dataset.aapw; ADM.aaPwMust=true; ADM.editPermsFor=null; render(); ["aaTp1","aaTp2"].forEach(function(k){ var x=$("#"+k); if(x){ x.value=""; x.type="password" } }); pwUpdate("aaTp"); var i=$("#aaTp1"); if(i) i.focus() } });
  if($("#aaTpCancel")) $("#aaTpCancel").onclick=function(){ ADM.aaPw=null; render() };
  if($("#aaTp2")) $("#aaTp2").onkeydown=function(e){ if(e.key==="Enter"){ e.preventDefault(); var y=$("#aaTpSave"); if(y) y.click() } };
  if($("#aaTpSave")) $("#aaTpSave").onclick=async function(){ var btn=this; if(btn.disabled||!a) return; var np=pwPairRead("aaTp"); if(np.err){ admToast(np.err,"bad"); return }
    var must=!!($("#aaTpMust")||{}).checked; btn.disabled=true;
    try{ await rpc("bk_admin_reset_password",{p_token:ADM.token,p_user:a.id,p_new_pass:np.pw}) }
    catch(e){ btn.disabled=false; admToast(aaErrText(e),"bad"); return }
    try{ await rpc("bk_admin_set_must_change",{p_token:ADM.token,p_admin:a.id,p_on:must}) }
    catch(e){ ADM.aaPw=null; await aaReloadAdmins(); admToast(aaL({ar:"حُفظت كلمة المرور، لكن لم يُحفظ طلب تغييرها عند الدخول. جرّب «كلمة مرور مؤقتة» مرة أخرى.",en:"The password was saved, but the «change at sign-in» request was not. Try again.",de:"Passwort gespeichert, aber die Änderungsanforderung nicht."}),"bad"); return }
    ADM.aaPw=null; await aaReloadAdmins(); aaLoadAct(a.id,true);
    admToast(must?aaL({ar:"حُفظت الكلمة المؤقتة. أعطها له؛ سيختار كلمته عند الدخول.",en:"Temporary password saved. Hand it over; they choose their own at sign-in.",de:"Temporäres Passwort gespeichert."}):aaL({ar:"حُفظت كلمة المرور وفُكّ القفل. أعطها لصاحبها.",en:"Password saved and lock lifted. Hand it over.",de:"Passwort gespeichert."})) };
  $$("[data-aamc]").forEach(function(b){ b.onclick=function(){ if(a) aaDo(b,"bk_admin_set_must_change",{p_token:ADM.token,p_admin:a.id,p_on:false},t("savedOk")) } });
  $$("[data-aarevoke]").forEach(function(b){ b.onclick=async function(){ if(!a) return;
    if(!(await admConfirm({title:aaL({ar:"إخراج «{n}» من كل الأجهزة؟",en:"Sign «{n}» out everywhere?",de:"«{n}» überall abmelden?"}).replace("{n}",nm),html:esc(aaL({ar:"تنتهي كل جلساته في اللوحة الآن، ويحتاج لتسجيل الدخول من جديد بكلمة مروره.",en:"All their panel sessions end now; they sign in again with their password.",de:"Alle Sitzungen enden sofort."})),ok:aaL({ar:"خروج من كل الأجهزة",en:"Sign out everywhere",de:"Überall abmelden"}),danger:true}))) return;
    var r=await aaDo(b,"bk_admin_revoke_sessions",{p_token:ADM.token,p_admin:a.id}); if(r) admToast(aaL({ar:"خرج من {n}.",en:"Signed out of {n}.",de:"Abgemeldet: {n}."}).replace("{n}",aaDevices(+(r.signed_out||0)))) } });
  $$("[data-aaunpair]").forEach(function(b){ b.onclick=async function(){ if(!a) return;
    if(!(await admConfirm({title:aaL({ar:"فكّ ربط تيليغرام عن «{n}»؟",en:"Unpair Telegram from «{n}»?",de:"Telegram trennen?"}).replace("{n}",nm),html:esc(aaL({ar:"تتوقف تنبيهاته حتى يربط من جديد.",en:"Alerts stop until they pair again.",de:"Benachrichtigungen stoppen."})),ok:GX("tmUnpair"),danger:true}))) return;
    ADM._meLoaded=false; aaDo(b,"bk_admin_tg_unpair",{p_token:ADM.token,p_admin:a.id},t("savedOk")) } });
  $$("[data-aasusp]").forEach(function(b){ b.onclick=async function(){ if(!a) return; var on=this.dataset.aasusp==="1";
    if(on && !(await admConfirm({title:aaL({ar:"إيقاف «{n}» مؤقتاً؟",en:"Suspend «{n}»?",de:"«{n}» pausieren?"}).replace("{n}",nm),html:esc(aaL({ar:"يخرج من اللوحة فوراً ولا يستطيع الدخول حتى تعيد تفعيله. صلاحياته ودوله تبقى محفوظة.",en:"They are signed out at once and cannot sign in until you restore them. Permissions and countries are kept.",de:"Sofort abgemeldet; Rechte bleiben."})),ok:aaL({ar:"إيقاف",en:"Suspend",de:"Pausieren"}),danger:true}))) return;
    aaDo(b,"bk_admin_set_suspended",{p_token:ADM.token,p_admin:a.id,p_on:on},on?aaL({ar:"أُوقف «{n}».",en:"«{n}» suspended.",de:"Pausiert."}).replace("{n}",nm):aaL({ar:"أُعيد تفعيل «{n}».",en:"«{n}» restored.",de:"Wieder aktiv."}).replace("{n}",nm)) } });
  $$("[data-aaremove]").forEach(function(b){ b.onclick=async function(){ if(!a) return;
    if(!(await admConfirm({title:aaL({ar:"إزالة صلاحية الإدارة عن «{n}»؟",en:"Remove admin rights from «{n}»?",de:"Admin-Rechte entfernen?"}).replace("{n}",nm),html:esc(aaL({ar:"يعود عضواً عادياً وتُحذف صلاحياته ودوله. حسابه وإعلاناته تبقى. لإيقافه مؤقتاً فقط استعمل «إيقاف».",en:"They become a normal member; permissions and countries are cleared. Account and listings stay. To pause only, use «Suspend».",de:"Wird normales Mitglied."})),ok:t("removeAdmin"),danger:true,typed:unesc(a.name||"")||nm}))) return;
    if(await aaDo(b,"bk_admin_remove_admin",{p_token:ADM.token,p_admin:a.id},aaL({ar:"أُزيلت الصلاحية. «{n}» عضو عادي الآن.",en:"Removed. «{n}» is a normal member now.",de:"Entfernt."}).replace("{n}",nm))){ ADM.aaView=null; render() } } });
  $$("[data-aagoaudit]").forEach(function(b){ b.onclick=function(){ ADM.auditF=Object.assign({},ADM.auditF,{admin:this.dataset.aagoaudit}); ADM._auditLoaded=false; admGo("audit") } });
  $$("[data-aaenter]").forEach(function(b){ b.onclick=async function(){ if(!a||b.disabled) return;
    if(!(await admConfirm({title:aaL({ar:"الدخول إلى لوحة «{n}»؟",en:"Open «{n}»'s panel?",de:"Panel von «{n}» öffnen?"}).replace("{n}",nm),html:esc(aaL({ar:"تدخل لوحته دون كلمة مرور لمدة ساعتين، وترى فقط ما يراه هو. كل ما تفعله يُسجّل باسمه. ترجع لحسابك من الشريط في الأعلى.",en:"You open their panel without a password for 2 hours and see only what they see. Anything you do is logged under their name. Return from the bar at the top.",de:"2 Stunden, protokolliert unter seinem Namen."})),ok:aaL({ar:"ادخل",en:"Open",de:"Öffnen"})}))) return;
    b.disabled=true;
    try{ var r=await rpc("bk_admin_login_as_admin",{p_token:ADM.token,p_admin:a.id}); if(!r||!r.token) throw new Error((r&&r.error)||"error");
      try{ localStorage.setItem("balkoun_adm_home",ADM.token); localStorage.setItem("balkoun_adm_as",aaName(r)); localStorage.setItem("balkoun_adm",r.token) }catch(x){ throw new Error("storage") }
      location.href="/admin" }catch(e){ b.disabled=false; admToast(aaErrText(e),"bad") } } });
}

// ── forced password change (a temporary password set by the super admin) ──
function admMustChangeHtml(){ admUiCss(); aaCss2();
  return '<div class="wrap adlogin tm2-must" style="padding:56px 18px 80px"><div class="blk"><h3><span class="n">⚑</span>'+aaL({ar:"اختر كلمة مرور جديدة",en:"Choose a new password",de:"Neues Passwort wählen"})+'</h3><div class="in">'+
    '<p class="hintx" style="margin:0 0 12px;line-height:1.7">'+aaL({ar:"دخلت بكلمة مرور مؤقتة. اختر الآن كلمة خاصة بك لا يعرفها أحد غيرك، ثم تفتح اللوحة.",en:"You signed in with a temporary password. Choose your own now; nobody else will know it. Then the panel opens.",de:"Sie haben ein temporäres Passwort benutzt."})+'</p>'+
    (ADM.mustTemp?'':'<div class="fl"><label class="req" for="mcOld">'+aaL({ar:"كلمة المرور المؤقتة",en:"Temporary password",de:"Temporäres Passwort"})+'</label>'+pwField("mcOld","current-password")+'</div>')+
    pwPair("mcNew")+'<button class="btn-n" id="mcSave" style="width:100%;margin-top:6px">'+aaL({ar:"حفظ وفتح اللوحة",en:"Save and open the panel",de:"Speichern und öffnen"})+'</button>'+
    '<div class="auerr" id="mcErr" role="alert"></div><div class="aun"><a id="mcOut">'+t("logout")+'</a></div></div></div></div>' }
function admMustChangeWire(){
  if($("#mcNew2")) $("#mcNew2").onkeydown=function(e){ if(e.key==="Enter"){ e.preventDefault(); $("#mcSave").click() } };
  if($("#mcOut")) $("#mcOut").onclick=function(){ var tk=ADM.token; if(aaImpHome() && tk!==aaImpHome()){ ADM.mustChange=false; ADM.mustTemp=null; aaImpReturn(); return } ADM.token=null; ADM.mustChange=false; ADM.mustTemp=null; try{ localStorage.removeItem("balkoun_adm") }catch(e){} rpc("bk_admin_logout",{p_token:tk}).catch(function(){}); render() };
  if($("#mcSave")) $("#mcSave").onclick=async function(){ var btn=this, err=$("#mcErr"); if(btn.disabled) return; if(err) err.textContent="";
    var old=ADM.mustTemp||(($("#mcOld")||{}).value||""); if(!old){ var o=$("#mcOld"); if(o){ o.classList.add("bad"); o.focus() } return }
    var np=pwPairRead("mcNew"); if(np.err){ if(err) err.textContent=np.err; return } if(np.pw===old){ if(err) err.textContent=admErrMsg("same"); return }
    btn.disabled=true; btn.textContent=t("saving");
    try{ await rpc("bk_admin_change_own_password",{p_token:ADM.token,p_old:old,p_new:np.pw}); ADM.mustChange=false; ADM.mustTemp=null; admToast(aaL({ar:"تم. هذه كلمة مرورك من الآن.",en:"Done. This is your password from now on.",de:"Fertig."})); await adminLoad() }
    catch(e){ btn.disabled=false; btn.textContent=aaL({ar:"حفظ وفتح اللوحة",en:"Save and open the panel",de:"Speichern und öffnen"}); if(e.message==="badpass"){ ADM.mustTemp=null; render(); var e2=$("#mcErr"); if(e2) e2.textContent=admErrMsg("badpass"); return } if(err) err.textContent=admErrMsg(e) } } }
// ── inside another admin's panel (2026-11-28): the super admin's own token waits in balkoun_adm_home ──
function aaImpHome(){ try{ return localStorage.getItem("balkoun_adm_home") }catch(e){ return null } }
function aaImpReturn(){ var home=aaImpHome(), cur=ADM.token, go=function(){ location.href="/admin" };
  try{ if(home) localStorage.setItem("balkoun_adm",home); localStorage.removeItem("balkoun_adm_home"); localStorage.removeItem("balkoun_adm_as") }catch(e){}
  if(cur && cur!==home){ setTimeout(go,1500); Promise.resolve().then(function(){ return rpc("bk_admin_logout",{p_token:cur}) }).catch(function(){}).then(go) } else go() }
function aaImpBar(){ var home=aaImpHome(), main=$(".acontent"); if(!home || !main || !ADM.token || ADM.token===home || main.querySelector(".aa-imp")) return; aaCss();
  var nm=""; try{ nm=localStorage.getItem("balkoun_adm_as")||"" }catch(e){}
  var bar=document.createElement("div"); bar.className="aa-imp"; bar.setAttribute("role","status");
  bar.innerHTML='<span>'+aaL({ar:"إنت هلق داخل لوحة <b>«{n}»</b>: بتشوف وبتعمل بس اللي هو بيقدر عليه، واللي بتعملو بيتسجّل باسمو.",en:"You are inside <b>«{n}»</b>'s panel: you see and do only what they can, and actions are logged under their name.",de:"Sie sind im Panel von <b>«{n}»</b>."}).replace("{n}",esc(nm))+'</span><button type="button" class="btn-n" id="aaImpBack">'+aaL({ar:"ارجع لحسابي",en:"Back to my account",de:"Zurück zu meinem Konto"})+'</button>';
  main.insertBefore(bar,main.firstChild); bar.querySelector("#aaImpBack").onclick=function(){ this.disabled=true; aaImpReturn() } }
// a session that ends while inside (2 hours) brings you back to your own panel instead of the sign-in page
(function(){ var orig=window.admSessionEnded; if(typeof orig!=="function" || orig._aa) return;
  var w=function(tok){ ADM.mustChange=false; ADM.mustTemp=null; var home=aaImpHome(); if(home && tok!==home){ aaImpReturn(); return } return orig.apply(this,arguments) }; w._aa=true; window.admSessionEnded=w })();
try{ if(!localStorage.getItem("balkoun_adm") && localStorage.getItem("balkoun_adm_home")){ localStorage.setItem("balkoun_adm",localStorage.getItem("balkoun_adm_home")); localStorage.removeItem("balkoun_adm_home"); localStorage.removeItem("balkoun_adm_as"); ADM.token=localStorage.getItem("balkoun_adm") } }catch(e){}
// confirm on the button itself: the first click turns it into «اكبس مرة تانية للتأكيد» for 5 seconds
// open the site signed in as this member (their listings are then posted under their own account). Tap twice to confirm.
// Used by the member list, the advertiser card's ⋯ menu and the «member added» card.
async function admLoginAs(e, uid, name){
  if(!uid || !aaTwice(e)) return;
  e.disabled=true;
  // (2026-12-04) phones block a tab opened after the server answers (no longer «a tap»), and the Android app has no tabs at all:
  // open the tab now, inside the tap, and fill it in after; when there is no tab (app / blocked) the site opens in this same page
  var app=/BalkounApp/.test(navigator.userAgent||""), w=null;
  if(!app){ try{ w=window.open("","_blank") }catch(x){ w=null } }
  try{ var r=await DB.rpc("bk_admin_login_as",{p_token:ADM.token,p_user:uid}); var d=(r&&r.data)||{}; if(r&&r.error) throw r.error; if(d.error) throw new Error(d.error==="isadmin"?GX("delUserIsAdmin"):d.error);
    // keep the admin's own site account aside so «إنهاء والعودة» can put it back (not when already browsing as someone)
    try{ if(localStorage.getItem("balkoun_as_admin")!=="1"){ var mine=localStorage.getItem("balkoun_user"); if(mine) localStorage.setItem("balkoun_user_before_as",mine); else localStorage.removeItem("balkoun_user_before_as") } }catch(x){}
    saveSession(d); try{ localStorage.setItem("balkoun_as_admin","1"); if(d.by_admin&&d.token) localStorage.setItem("balkoun_as_tok",d.token); else localStorage.removeItem("balkoun_as_tok") }catch(x){}   // by_admin: the server marked this session, so the admins' photo/video numbers apply in it
    if(w&&!w.closed){ w.location.href="/mine"; admToast(GX("uLoginAsOk").replace("{n}",name||"")) }
    else { location.assign("/mine"); return } }
  catch(err){ if(w&&!w.closed){ try{ w.close() }catch(x){} } admToast(err.message||"error","bad") }
  e.disabled=false;
  var m=e.closest&&e.closest(".own-menu"); if(m) m.hidden=true;
}
// «tap twice»: the first tap asks, the second does it. In a menu item only the words change (the icon stays)
function aaTwice(btn){ var lb=(btn.classList&&btn.classList.contains("own-mi")&&btn.lastElementChild)||btn;
  if(btn._aaSure){ clearTimeout(btn._aaT); btn._aaSure=false; if(btn._aaTxt!=null) lb.textContent=btn._aaTxt; return true }
  btn._aaSure=true; btn._aaTxt=lb.textContent; lb.textContent=aaL({ar:"اكبس مرة تانية للتأكيد",en:"Click again to confirm",de:"Zum Bestätigen erneut klicken"});
  btn._aaT=setTimeout(function(){ btn._aaSure=false; lb.textContent=btn._aaTxt },5000); return false }
function auditActLabel(a){ var k=AUDIT_ACT[a]; return k?GX(k):String(a||"").replace(/^bk_admin_/,"").replace(/_/g," ") }
function adminAuditBody(){
  var A=ADM.audit; if(A===undefined) return '<div class="blk"><div class="in adashempty">'+t("loading")+'</div></div>';
  if(A&&A.error) return '<div class="done2"><b>'+GX("loadFailed")+'</b><div class="hintx">'+esc(A.error)+'</div></div>';
  var who={}; A.forEach(function(x){ if(x.admin_id) who[x.admin_id]=x.admin_name||"—" });
  var f=ADM.auditF||{}, rows=A.filter(function(x){ return (!f.admin||x.admin_id===f.admin)&&(!f.res||(f.res==="ok"?x.ok:!x.ok)) });
  return '<div class="blk"><h3>'+GX("tAudit")+'</h3><div class="in"><div class="hintx" style="margin-bottom:10px">'+GX("auditHint")+'</div>'+
    '<div class="rtop" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><select id="auAdmin"><option value="">'+GX("auditAllAdmins")+'</option>'+Object.keys(who).map(function(id){ return '<option value="'+escOnce(id)+'"'+(f.admin===id?' selected':'')+'>'+esc(who[id])+'</option>' }).join("")+'</select>'+
    '<select id="auRes"><option value="">'+GX("auditAll")+'</option><option value="ok"'+(f.res==="ok"?' selected':'')+'>'+GX("auditDone")+'</option><option value="no"'+(f.res==="no"?' selected':'')+'>'+GX("auditDenied")+'</option></select></div>'+
    (rows.length?'<div class="atable"><table><thead><tr><th>'+GX("auditWhen")+'</th><th>'+GX("auditWho")+'</th><th>'+GX("auditWhat")+'</th><th>'+GX("auditTarget")+'</th><th>'+GX("cCountry")+'</th><th>'+GX("auditResult")+'</th></tr></thead><tbody>'+
      rows.slice(0,admShown("audit",100)).map(function(x){ return '<tr><td class="ltr" style="white-space:nowrap">'+esc(new Date(x.at).toLocaleString(L==="ar"?"ar-SY-u-nu-latn":L==="de"?"de-DE":L==="fr"?"fr-FR":"en-GB",{dateStyle:"short",timeStyle:"short"}))+'</td><td>'+esc(x.admin_name||"—")+'</td><td>'+esc(auditActLabel(x.action))+'</td><td class="ltr" style="max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="'+esc(x.target||"")+'">'+esc(x.target||"")+'</td><td>'+(x.country?flagOf(x.country)+' '+esc(x.country):'—')+'</td><td>'+(x.ok?'<span class="st st-live">'+GX("auditDone")+'</span>':'<span class="st st-removed" title="'+esc(x.reason||"")+'">'+GX("auditDenied")+'</span>')+'</td></tr>' }).join("")+
      '</tbody></table></div>'+admMoreBtn(rows.length,admShown("audit",100),"audit",100):'<div class="adashempty">'+GX("auditEmpty")+'</div>')+
    '</div></div>' }
function wireAuditPage(){ if(ADM.tab!=="audit") return; var a=$("#auAdmin"), r=$("#auRes");
  if(a) a.onchange=function(){ ADM.auditF=Object.assign({},ADM.auditF,{admin:this.value}); render() };
  if(r) r.onchange=function(){ ADM.auditF=Object.assign({},ADM.auditF,{res:this.value}); render() } }
function adminStorageBody(limitBlock){
  if(ADM.storageReport && ADM.storageReport.error) return '<div class="done2"><b>'+GX("loadFailed")+'</b><div class="hintx">'+esc(ADM.storageReport.error)+'</div><button class="ab" id="stRefresh" style="margin-top:8px">'+GX("retryBtn")+'</button></div>';
  var r=ADM.storageReport, plan=String(SX("plan_name","pro")), pl=ST_PLANS[plan]||ST_PLANS.pro, usageUrl="https://supabase.com/dashboard/project/coajrqynjrptujmzjjdh/settings/billing/usage";
  var planCard=xForm("xPlan",GX("stPlanH"),GX("stEgressNote"),
    xSelect("plan_name",GX("stPlan"),"pro",[["free",GX("stPlanFree")],["pro",GX("stPlanPro")]])+
    '<div class="row"><div class="fl"><label>'+GX("stStorageLimit")+'</label><div class="stfact ltr">'+stSize(pl.storage*1048576)+'</div></div>'+
    '<div class="fl"><label>'+GX("stEgress")+'</label><div class="stfact ltr">'+stSize(pl.egress*1048576)+' / '+(L==="ar"?"شهر":L==="en"?"month":"Monat")+'</div></div></div>'+
    '<div style="display:flex;gap:8px;flex-wrap:wrap"><a class="ab" href="'+usageUrl+'" target="_blank" rel="noopener" style="display:inline-block;text-decoration:none">'+GX("stOpenUsage")+'</a>'+
    '<a class="ab" href="https://supabase.com/dashboard/project/coajrqynjrptujmzjjdh/reports/storage" target="_blank" rel="noopener" style="display:inline-block;text-decoration:none">'+GX("stOpenEgress")+'</a></div>');
  var usage='<div class="blk" style="margin-top:16px"><h3>'+GX("stUsageH")+'<button class="ab" id="stRefresh" style="margin-inline-start:auto">'+AICO.refresh+' '+GX("stRefresh")+'</button></h3><div class="in">'+storageUsageCardBody()+'</div></div>';
  if(!r) return planCard+usage+limitBlock+'<div class="blk" style="margin-top:16px"><div class="in adashempty">'+t("loading")+'</div></div>';
  var total=+r.total_bytes||1;
  var kinds='<div class="blk" style="margin-top:16px"><h3>'+GX("stByKindH")+'</h3><div class="atable"><table><thead><tr><th>'+GX("stKind")+'</th><th>'+GX("stFiles")+'</th><th>'+GX("stSize")+'</th><th style="width:40%">'+GX("stShare")+'</th></tr></thead><tbody>'+
    (r.groups||[]).map(function(g){ var pct=Math.round(g.bytes/total*100); return '<tr><td>'+(GX_T["k_"+g.kind]?GX("k_"+g.kind):g.kind)+'</td><td class="ltr">'+g.files+'</td><td class="ltr"><b>'+stSize(g.bytes)+'</b></td>'+
      '<td><div class="stbar"><i style="width:'+pct+'%;background:'+((g.kind==="orphans"||g.kind==="stale_og")?"var(--danger)":g.kind==="ad_videos"?"var(--gold)":"var(--navy)")+'"></i></div><span class="ltr stpct">'+pct+'%</span></td></tr>' }).join("")+
    '</tbody></table></div></div>';
  var orphanFiles=(r.orphans||[]).reduce(function(a,o){ return a+(+o.files||0) },0), orphanBytes=(r.orphans||[]).reduce(function(a,o){ return a+(+o.bytes||0) },0);
  var orphans='<div class="blk" style="margin-top:16px"><h3><span class="hd2"><span>'+GX("stOrphansH")+'</span>'+(orphanFiles?'<small class="ltr" style="color:var(--danger)">'+orphanFiles+' '+' · '+stSize(orphanBytes)+'</small>':'')+'</span></h3><div class="in">'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("stOrphansHint")+'</div>'+
    (orphanFiles ? '<div class="stlist" style="margin-bottom:12px">'+
        (r.orphan_items||[]).map(function(f){ return stFileRow(f, (ADM.isSuper?'<button type="button" class="ab bad" data-stdel="'+esc(f.name)+'">'+t("del")+'</button>':'')) }).join("")+
        (orphanFiles>(r.orphan_items||[]).length?'<div class="hintx">+'+(orphanFiles-(r.orphan_items||[]).length)+'</div>':'')+'</div>'+
        (ADM.isSuper?'<div class="xactions"><button class="ab bad" id="stDelOrphans" data-n="'+orphanFiles+'">'+GX("stDelOrphans")+'</button><span class="xmsg" id="stDelMsg"></span></div>':'')
      : '<div class="adashempty" style="text-align:start;padding:6px 0;color:var(--ok)">✓ '+GX("stNoOrphans")+'</div>')+
    '</div></div>';
  var staleN=(r.stale_paths||[]).length, staleB=+r.stale_bytes||0, staleItems=r.stale_items||[];
  var staleTable = staleItems.length ? '<div class="stlist" style="margin-bottom:12px">'+
      staleItems.map(function(f){ return stFileRow(f, (ADM.isSuper?'<button type="button" class="ab bad" data-stdel="'+esc(f.name)+'">'+t("del")+'</button>':'')) }).join("")+
      (staleN>staleItems.length?'<div class="hintx">+'+(staleN-staleItems.length)+'</div>':'')+'</div>' : '';
  var stale='<div class="blk" style="margin-top:16px"><h3><span class="hd2"><span>'+GX("stStaleH")+'</span>'+(staleN?'<small class="ltr" style="color:var(--danger)">'+staleN+' '+' · '+stSize(staleB)+'</small>':'')+'</span></h3><div class="in">'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("stStaleHint")+'</div>'+staleTable+
    (staleN ? (ADM.isSuper?'<div class="xactions"><button class="ab bad" id="stDelStale" data-n="'+staleN+'">'+GX("stDelStale")+'</button><span class="xmsg" id="stStaleMsg"></span></div>':'')
            : '<div class="adashempty" style="text-align:start;padding:6px 0;color:var(--ok)">✓ '+GX("stNoStale")+'</div>')+
    '</div></div>';
  var byL=r.by_listing||[];
  var topListings = byL.length ? '<div class="blk" style="margin-top:16px"><h3>'+GX("stTopListingsH")+'</h3><div class="in">'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("stTopListingsHint")+'</div>'+
    '<div class="atable"><table><thead><tr><th>BK</th><th>'+t("photos")+'</th><th>'+GX("stVideosCol")+'</th><th>'+GX("stSize")+'</th><th></th></tr></thead><tbody>'+
    byL.map(function(x){ var cc=String(x.country_code||"SY").toLowerCase(), pub="https://balkoun.com"+(cc==="sy"?"":"/"+cc)+"/listing/"+x.id;
      return '<tr><td class="ltr">'+scopeFlag(x.country_code)+esc(String(x.ref||x.id))+(x.status!=="live"?' <span class="chip" style="color:var(--warn)">'+admStLabel(x.status)+'</span>':'')+'</td>'+
        '<td class="ltr">'+(x.n_photo||0)+' · '+stSize(x.photo_bytes||0)+'</td>'+
        '<td class="ltr">'+(x.n_video?x.n_video+' · '+stSize(x.video_bytes||0):'—')+'</td>'+
        '<td class="ltr"><b>'+stSize(x.total_bytes||0)+'</b></td>'+
        '<td style="white-space:nowrap"><button type="button" class="ab" data-stopenl="'+x.id+'">'+GX("stOpenListing")+'</button> <a class="ab" href="'+pub+'" target="_blank" rel="noopener" style="text-decoration:none">'+GX("stOpen")+'</a></td></tr>' }).join("")+
    '</tbody></table></div></div></div>' : '';
  var trashN=(r.trash_paths||[]).length, trashB=+r.trash_bytes||0;
  var trashItems=r.trash_items||[], pubT=CONFIG.supabaseUrl+"/storage/v1/object/public/photos/";
  var trashTable = trashItems.length ? '<div class="stlist" style="margin-bottom:12px">'+
      trashItems.map(function(f){ return stFileRow(f, (ADM.isSuper?'<button type="button" class="ab ok" data-strestore="'+esc(f.name)+'">'+GX("stRestore")+'</button><button type="button" class="ab bad" data-stdel="'+esc(f.name)+'">'+t("del")+'</button>':'')) }).join("")+
      (trashN>trashItems.length?'<div class="hintx">+'+(trashN-trashItems.length)+'</div>':'')+'</div>' : '';
  var trash='<div class="blk" style="margin-top:16px"><h3><span class="hd2"><span>'+GX("stTrashH")+'</span>'+(trashN?'<small class="ltr" style="color:var(--gold-dk,#8A6522)">'+trashN+' '+' · '+stSize(trashB)+'</small>':'')+'</span></h3><div class="in">'+
    '<div class="hintx" style="margin-bottom:10px">'+GX("stTrashHint")+'</div>'+trashTable+
    (trashN ? (ADM.isSuper?'<div class="xactions"><button class="ab bad" id="stEmptyTrash" data-n="'+trashN+'">'+GX("stEmptyTrash")+'</button><span class="xmsg" id="stTrashMsg"></span></div>':'')
            : '<div class="adashempty" style="text-align:start;padding:6px 0;color:var(--ok)">✓ '+GX("stTrashEmptyState")+'</div>')+
    '</div></div>';
  var pub=CONFIG.supabaseUrl+"/storage/v1/object/public/photos/";
  var top='<div class="blk" style="margin-top:16px"><h3>'+GX("stTopH")+'</h3><div class="atable"><table><thead><tr><th>'+GX("stFile")+'</th><th>'+GX("stKind")+'</th><th>'+GX("stSize")+'</th><th>'+GX("stDate")+'</th><th></th></tr></thead><tbody>'+
    (r.top||[]).map(function(f){ var base=String(f.name).split("/").pop(); return '<tr><td class="ltr" style="max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="'+esc(f.name)+'">'+esc(base)+'</td><td>'+(GX_T["k_"+f.kind]?GX("k_"+f.kind):f.kind)+'</td><td class="ltr"><b>'+stSize(f.bytes)+'</b></td><td class="ltr">'+(f.created||"")+'</td>'+
      '<td style="white-space:nowrap"><a class="ab" href="'+pub+encodeURI(f.name)+'" target="_blank" rel="noopener" style="text-decoration:none">'+GX("stOpen")+'</a>'+(ADM.isSuper?' <button type="button" class="ab bad" data-stdel="'+esc(f.name)+'">'+t("del")+'</button>':'')+'</td></tr>' }).join("")+'</tbody></table></div></div>';
  var tips='<div class="blk" style="margin-top:16px"><h3>'+GX("stTipsH")+'</h3><div class="in"><ul class="sttips"><li>'+GX("stTip1")+'</li><li>'+GX("stTip2")+'</li><li>'+GX("stTip3")+'</li></ul></div></div>';
  // each country's share of the one storage (owner, 2026-10-17): listing media by the listing's country, ad/banner/background files by the
  // country whose settings use them; avatars, trash, orphans and files several countries use are «shared»
  var bc={}; (r.by_country||[]).forEach(function(x){ bc[x.cc]=x });
  var ccs=countryList().filter(function(c){ return c.enabled }).map(function(c){ return c.code }); Object.keys(bc).forEach(function(k){ if(k!=="_shared"&&ccs.indexOf(k)<0) ccs.push(k) });
  var ccRow=function(name,x,col){ x=x||{bytes:0,files:0}; var pct=Math.round((+x.bytes||0)/total*100); return '<tr><td>'+name+'</td><td class="ltr">'+(+x.files||0)+'</td><td class="ltr"><b>'+stSize(+x.bytes||0)+'</b></td><td><div class="stbar"><i style="width:'+pct+'%;background:'+col+'"></i></div><span class="ltr stpct">'+pct+'%</span></td></tr>' };
  var byCountry='<div class="blk" style="margin-top:16px"><h3>'+GX("stByCountryH")+'</h3><div class="in" style="padding-bottom:0"><div class="hintx">'+GX("stByCountryHint")+'</div></div><div class="atable"><table><thead><tr><th>'+GX("cCountry")+'</th><th>'+GX("stFiles")+'</th><th>'+GX("stSize")+'</th><th style="width:40%">'+GX("stShare")+'</th></tr></thead><tbody>'+
    ccs.sort(function(a,b){ return ((bc[b]||{}).bytes||0)-((bc[a]||{}).bytes||0) }).map(function(cc){ var c=countryOf(cc); return ccRow((c?flagSvg(cc)+" "+esc(countryName(c)):esc(cc)),bc[cc],"var(--navy)") }).join("")+
    ccRow(GX("stShared"),bc._shared,"var(--gold)")+'</tbody></table></div></div>';
  return planCard+usage+limitBlock+byCountry+kinds+topListings+stale+trash+orphans+top+tips;
}
function geoAdminBody(){
  var G=ADM.geo; if(!G) return '<div class="done2"><b>'+t("loading")+'</b></div>';
  var govs=G.governorates||[], areas=G.areas||[];
  var CS=admCountries(); ADM.geoCountry=ADM.geoCountry||COUNTRY;
  if(ADM.geoGov && !govs.some(function(x){ return x.id===ADM.geoGov })) ADM.geoGov=null;
  if(!ADM.geoGov && govs.length) ADM.geoGov=govs[0].id;
  var countryBar=(CS.length>1?'<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><b style="font-size:13.5px">'+GX("cCountry")+':</b>'+CS.map(function(c){ return '<button type="button" class="ab'+(c.code===ADM.geoCountry?' ok':'')+'" data-geocountry="'+c.code+'">'+flagOf(c.code)+' '+esc(countryName(c))+(c.enabled?'':' · '+GX("cOff"))+'</button>' }).join("")+'</div>':'');
  var govAdd=(ADM.geoGovAddOpen?'<div style="display:grid;grid-template-columns:1fr 1fr 1fr auto auto;gap:8px;align-items:center;padding:10px;border:1px dashed var(--gold);border-radius:8px;margin-bottom:12px">'+
     '<input id="geoGovNewAr" placeholder="'+GX("nameAr")+'"><input id="geoGovNewEn" placeholder="'+GX("nameEn")+'"><input id="geoGovNewSlug" placeholder="'+GX("slug")+'" class="ltr"><button class="ab ok" id="geoGovAddSave">'+GX("add")+'</button><button class="ab" id="geoGovAddCancel">'+t("cancel")+'</button></div>'
     :'');
  var g=govs.filter(function(x){return x.id===ADM.geoGov})[0]||govs[0];
  var rows=areas.filter(function(a){return g&&a.governorate_id===g.id});
  // the area just added (or the one a duplicate pointed to) is shown first and lit
  if(ADM.geoHi){ var hi=rows.filter(function(a){ return a.id===ADM.geoHi })[0]; if(hi) rows=[hi].concat(rows.filter(function(a){ return a!==hi })) }
  var kindSel=function(v,id){ return '<select data-gk="'+id+'">'+["city","area","village"].map(function(k){return '<option value="'+k+'"'+(v===k?" selected":"")+'>'+GX(k)+'</option>'}).join("")+'</select>' };
  return '<div class="blk"><h3>'+GX("geoH")+'</h3><div class="in"><div class="hintx" style="margin-bottom:10px">'+GX("geoHint")+'</div>'+countryBar+
   '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px"><select id="geoGov" style="padding:8px 12px;border:1px solid var(--line-2);border-radius:8px;font-size:14px">'+
     govs.map(function(x){ var ns=ADM.geoSug&&ADM.geoSug.counts&&ADM.geoSug.counts[x.id]; return '<option value="'+x.id+'"'+(g&&x.id===g.id?" selected":"")+'>'+esc(x.name_ar)+' ('+x.areas+' · '+x.listings+' '+GX("listings")+(ns?' · '+GX("sugN").replace("{n}",ns):'')+')'+(x.enabled?"":" · ✕")+'</option>'}).join("")+'</select>'+
     '<button class="ab" id="geoGovAddOpen">+ '+GX("cGovAdd")+'</button>'+
     (g&&g.slug?'<a class="mini" style="color:var(--navy);border-color:var(--line-2)" href="/for-sale/'+esc(g.slug)+'/" target="_blank" rel="noopener">'+GX("pages")+' ↗</a>':'')+
     '<span id="geoMsg" style="font-size:12.5px;color:var(--ok)"></span></div>'+govAdd+
   (g?'<div class="geogov" style="display:grid;grid-template-columns:1fr 1fr 1fr auto auto;gap:8px;align-items:center;padding:10px;background:var(--page);border-radius:8px;margin-bottom:12px">'+
     '<input data-gg="name_ar" value="'+escOnce(g.name_ar)+'" placeholder="'+GX("nameAr")+'"><input data-gg="name_en" value="'+escOnce(g.name_en||"")+'" placeholder="'+GX("nameEn")+'"><input data-gg="slug" value="'+escOnce(g.slug||"")+'" placeholder="'+GX("slug")+'" class="ltr">'+
     '<label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-gg="enabled"'+(g.enabled?" checked":"")+'>'+GX("shown")+'</label><button class="ab ok" id="geoGovSave">'+GX("save")+'</button></div>':'')+
   geoSuggestCard(g,true)+
   '<div class="geotable" style="display:grid;grid-template-columns:1.4fr 1fr 1fr .8fr .5fr .5fr auto auto;gap:6px 8px;align-items:center;font-size:13.5px">'+
     '<b>'+GX("nameAr")+'</b><b>'+GX("nameEn")+'</b><b>'+GX("slug")+'</b><b>'+GX("kind")+'</b><b>'+GX("order")+'</b><b>'+GX("shown")+'</b><b>'+GX("listings")+'</b><b></b>'+
     rows.slice(0,admShown("geo_"+(g?g.id:0))).map(function(a){ var lit=a.id===ADM.geoHi?' style="outline:2px solid var(--gold);background:var(--gold-w)"':''; return '<input data-ga="name_ar:'+a.id+'" value="'+escOnce(a.name_ar)+'"'+lit+'><input data-ga="name_en:'+a.id+'" value="'+escOnce(a.name_en||"")+'"><input data-ga="slug:'+a.id+'" value="'+escOnce(a.slug||"")+'" class="ltr">'+kindSel(a.kind,a.id)+
       '<input data-ga="sort_order:'+a.id+'" value="'+(a.sort_order||100)+'" type="number" style="width:64px"><input type="checkbox" data-ga="enabled:'+a.id+'"'+(a.enabled?" checked":"")+'><span class="ltr">'+a.listings+'</span>'+
       '<span style="display:flex;gap:4px"><button class="ab ok" data-geosave="'+a.id+'">'+GX("save")+'</button>'+(a.listings>0?'':'<button class="ab" data-geodel="'+a.id+'" style="color:var(--danger)">'+GX("del")+'</button>')+'</span>' }).join("")+
     '<input id="geoNewName" placeholder="'+GX("nameAr")+'" style="border-color:var(--gold)"><input id="geoNewEn" placeholder="'+GX("nameEn")+'"><input id="geoNewSlug" placeholder="'+GX("slug")+'" class="ltr">'+kindSel("area","new")+'<input id="geoNewOrder" type="number" value="100" style="width:64px"><span></span><span></span><button class="ab ok" id="geoAdd">'+GX("add")+'</button>'+
   '</div>'+admMoreBtn(rows.length,admShown("geo_"+(g?g.id:0)),"geo_"+(g?g.id:0))+'</div></div>';
}
/* «أنواع العقارات» (2026-10-11): the live property-type list, edited like the areas table and saved as one JSON array in
   site_content.extras.property_types (global). The page's applyPropertyTypes() merges it into D.TYPES everywhere;
   bk_intake_taxonomy reads the same list for the bot; the static generators merge it at build time. */
var PT_SECS=[["homes","ptSecHomes"],["commercial","ptSecComm"],["land","ptSecLand"]];
function ptRows(){ if(!ADM.ptRows){ ADM.ptRows=JSON.parse(JSON.stringify((typeof TYPE_ROWS!=="undefined"&&TYPE_ROWS)||typesDefault())) } return ADM.ptRows }
function typesAdminBody(){
  var rows=ptRows(), counts={};
  if(ADM._ptCounts) ADM._ptCounts.forEach(function(it){ counts[it[0]]=it[1] });   // every listing, counted in the database
  else if(!ADM._ptCountsReq){ ADM._ptCountsReq=true; admLq({nofacets:false},1).then(function(r){ ADM._ptCounts=(r.facets&&r.facets.type)||[]; render() }).catch(function(){ ADM._ptCountsReq=false }) }
  var secSel=function(v,i){ return '<select data-pt="sec:'+i+'">'+PT_SECS.map(function(s){ return '<option value="'+s[0]+'"'+(v===s[0]?' selected':'')+'>'+GX(s[1])+'</option>' }).join("")+'</select>' };
  var grid='display:grid;grid-template-columns:.8fr 1.2fr 1.1fr 1.1fr 1.1fr .9fr .5fr .4fr .5fr auto;gap:6px 8px;align-items:center;font-size:13.5px';
  return '<div class="blk"><h3>'+GX("ptH")+'</h3><div class="in"><div class="hintx" style="margin-bottom:10px">'+GX("ptHint")+'</div>'+
    '<div class="geotable" style="'+grid+'"><b>'+GX("ptCode")+'</b><b>'+GX("nameAr")+'</b><b>'+GX("nameEn")+'</b><b>'+GX("nameDe")+'</b><b>'+GX("nameFr")+'</b><b>'+GX("ptSec")+'</b><b>'+GX("order")+'</b><b>'+GX("shown")+'</b><b>'+GX("listings")+'</b><b></b>'+
    rows.map(function(r,i){ var builtin=!!(typeof D_TYPES_BASE!=="undefined"&&D_TYPES_BASE[r.code]), n=counts[r.code]||0;
      return '<span class="ltr" style="color:var(--grey);font-size:12px">'+esc(r.code)+(builtin?'':' <i style="color:var(--gold)">★</i>')+'</span>'+
        '<input data-pt="ar:'+i+'" value="'+escOnce(r.ar||"")+'"><input data-pt="en:'+i+'" value="'+escOnce(r.en||"")+'"><input data-pt="de:'+i+'" value="'+escOnce(r.de||"")+'"><input data-pt="fr:'+i+'" value="'+escOnce(r.fr||"")+'">'+
        secSel(r.sec||"homes",i)+'<input data-pt="order:'+i+'" type="number" value="'+(+r.order||0)+'" style="width:64px"><input type="checkbox" data-pt="on:'+i+'"'+(r.on!==false?' checked':'')+'><span class="ltr">'+n+'</span>'+
        '<span>'+(builtin?'<small style="color:var(--grey)">'+GX("ptBuiltin")+'</small>':(n?'<small style="color:var(--grey)" title="'+GX("ptHasListings")+'">'+GX("ptHasListings")+'</small>':'<button class="ab" data-ptdel="'+i+'" style="color:var(--danger)">'+GX("del")+'</button>'))+'</span>' }).join("")+
    '<input id="ptNewCode" placeholder="'+GX("ptCode")+'" class="ltr" style="border-color:var(--gold)"><input id="ptNewAr" placeholder="'+GX("nameAr")+'"><input id="ptNewEn" placeholder="'+GX("nameEn")+'"><input id="ptNewDe" placeholder="'+GX("nameDe")+'"><input id="ptNewFr" placeholder="'+GX("nameFr")+'">'+secSel("homes","new")+'<input id="ptNewOrder" type="number" value="'+((rows.length+1)*10)+'" style="width:64px"><span></span><span></span><button class="ab ok" id="ptAdd">'+GX("add")+'</button>'+
    '</div><div class="xactions" style="margin-top:14px"><button type="button" class="ab ok" id="ptSave">'+GX("ptSave")+'</button><span class="xmsg" id="ptMsg"></span></div></div></div>';
}
/* «الشروحات» (owner, 2026-10-22): the teaching videos of this country — site_content.extras.guides, one array, saved
   with «حفظ الشروحات». A video goes to videos/guides/, its preview picture (a frame read on this computer, or an
   uploaded picture) to photos/guides/; a YouTube link needs no upload. */
function gdRows(){ if(!ADM.gd){ ADM.gd=JSON.parse(JSON.stringify(guidesRaw())); ADM.gdFooter=SXb("help_footer",true) } return ADM.gd }
function guidesAdminBody(){
  var rows=gdRows().slice().sort(function(x,y){ return (+x.o||0)-(+y.o||0) }), v=function(x,f,l){ var o=x[f]||{}; return escOnce(typeof o==="string"?(l==="ar"?o:""):(o[l]||"")) };
  var card=function(x){ var id=esc(x.id), src=x.src||(x.yt?"yt":"file"), pl=x.places||{page:true};
    return '<div class="blk gd-card" data-gdid="'+id+'"><h3>'+(x.on===false?'<span class="pill" style="background:#eee;color:var(--grey)">'+GX("gdOn")+' ✕</span> ':'')+esc((x.t&&x.t.ar)||GX("gdAdd"))+'</h3><div class="in">'+
      '<div class="gd-3"><div class="fl"><label class="req">'+GX("gdTitle")+' — '+GX("gdAr")+'</label><input data-gd="t.ar" value="'+v(x,"t","ar")+'"></div><div class="fl"><label>'+GX("gdTitle")+' — '+GX("gdEn")+'</label><input data-gd="t.en" value="'+v(x,"t","en")+'" class="ltr"></div><div class="fl"><label>'+GX("gdTitle")+' — '+GX("gdFr")+'</label><input data-gd="t.fr" value="'+v(x,"t","fr")+'" class="ltr"></div></div>'+
      '<div class="gd-3"><div class="fl"><label>'+GX("gdDesc")+' — '+GX("gdAr")+'</label><input data-gd="d.ar" value="'+v(x,"d","ar")+'"></div><div class="fl"><label>'+GX("gdDesc")+' — '+GX("gdEn")+'</label><input data-gd="d.en" value="'+v(x,"d","en")+'" class="ltr"></div><div class="fl"><label>'+GX("gdDesc")+' — '+GX("gdFr")+'</label><input data-gd="d.fr" value="'+v(x,"d","fr")+'" class="ltr"></div></div>'+
      '<div class="fl"><div class="pick"><label><input type="radio" name="gdsrc_'+id+'" data-gdsrc="file" value="file"'+(src==="file"?' checked':'')+'> '+GX("gdSrcFile")+'</label><label><input type="radio" name="gdsrc_'+id+'" data-gdsrc="yt" value="yt"'+(src==="yt"?' checked':'')+'> '+GX("gdSrcYt")+'</label></div></div>'+
      (src==="yt" ? '<div class="fl"><label>'+GX("gdSrcYt")+'</label><input data-gd="yt" class="ltr" placeholder="https://youtu.be/…" value="'+escOnce(x.yt||"")+'"></div>'
                  : '<div class="fl gd-file"><button type="button" class="ab" data-gdpick="'+id+'">▶ '+(x.url?GX("gdReplace"):GX("gdPick"))+'</button><input type="file" accept="video/*,.mp4,.mov,.m4v,.webm" hidden data-gdfile="'+id+'">'+
                    (x.url?'<span class="hintx ltr" style="display:inline;margin-inline-start:8px">'+esc(x.url.split("/").pop())+(x.dur?' · '+fmtDur(x.dur):'')+'</span>':'')+'<div class="hintx" data-gdmsg="'+id+'"></div></div>')+
      '<div class="fl"><label>'+GX("gdPoster")+'</label><div class="gd-pv">'+(guidePoster(x)?'<img src="'+esc(guidePoster(x))+'" alt="">':'<span class="hintx">—</span>')+'</div>'+
        '<button type="button" class="ab" data-gdposter="'+id+'" style="margin-top:6px">'+GX("gdPosterUp")+'</button><input type="file" accept="image/*" hidden data-gdposterfile="'+id+'"></div>'+
      '<div class="fl"><label>'+GX("gdWhere")+'</label><div class="chkgrid">'+[["page","gdWPage"],["post","gdWPost"],["auth","gdWAuth"]].map(function(p){ var on=p[0]==="page"?pl.page!==false:!!pl[p[0]]; return '<label class="xcheck"><input type="checkbox" data-gdplace="'+p[0]+'"'+(on?' checked':'')+'><span>'+GX(p[1])+'</span></label>' }).join("")+'</div></div>'+
      '<div class="gd-foot"><label class="gd-ord">'+GX("gdOrder")+' <input type="number" data-gd="o" value="'+(+x.o||0)+'"></label><label class="gd-on"><input type="checkbox" data-gdon'+(x.on!==false?' checked':'')+'><span>'+GX("gdOn")+'</span></label>'+
        '<span class="gd-sp"></span><button type="button" class="ab ok" data-gdsave2>'+GX("gdSave")+'</button><button type="button" class="ab" data-gddel="'+id+'" style="color:var(--danger)">'+GX("gdDel")+'</button></div>'+
    '</div></div>' };
  return '<div class="blk"><div class="in"><div class="hintx">'+GX("gdMenuHint")+'</div>'+
      '<label class="xcheck" style="margin-top:8px"><input type="checkbox" id="gdFooter"'+(ADM.gdFooter?' checked':'')+'><span>'+GX("gdFooter")+'</span></label>'+
      '<div class="xactions" style="margin-top:12px"><button type="button" class="ab" id="gdAdd">'+GX("gdAdd")+'</button><button type="button" class="ab ok" id="gdSave">'+GX("gdSave")+'</button><span class="xmsg" id="gdMsg">'+(ADM.gdDirty?GX("gdUnsaved"):'')+'</span></div></div></div>'+
    (rows.length ? rows.map(card).join("") : '<div class="adashempty">'+GX("gdNone")+'</div>');
}
function wireGuidesAdmin(){
  if(ADM.tab!=="guides") return;
  var rows=gdRows(), byId=function(id){ return rows.filter(function(x){ return x.id===id })[0] };
  var msg=function(s,bad){ var m=$("#gdMsg"); if(m){ m.textContent=s; m.style.color=bad?"var(--danger)":"var(--ok)" } };
  var dirty=function(){ ADM.gdDirty=true; msg(GX("gdUnsaved"),true) };
  $$("[data-gdid]").forEach(function(card){ var x=byId(card.dataset.gdid); if(!x) return;
    card.querySelectorAll("[data-gd]").forEach(function(el){ el.oninput=el.onchange=function(){ var k=el.dataset.gd.split("."); if(k.length===2){ x[k[0]]=(typeof x[k[0]]==="object"&&x[k[0]])||{}; x[k[0]][k[1]]=el.value } else x[k[0]]= k[0]==="o" ? (+el.value||0) : el.value; dirty() } });
    card.querySelectorAll("[data-gdsrc]").forEach(function(r){ r.onchange=function(){ x.src=r.value; dirty(); render() } });
    card.querySelectorAll("[data-gdplace]").forEach(function(c){ c.onchange=function(){ x.places=x.places||{page:true}; x.places[c.dataset.gdplace]=c.checked; dirty() } });
    var onc=card.querySelector("[data-gdon]"); if(onc) onc.onchange=function(){ x.on=onc.checked; dirty() };
    var del=card.querySelector("[data-gddel]"); if(del) del.onclick=async function(){ if(!(await admAsk(GX("confirmDel")))) return; rows.splice(rows.indexOf(x),1); dirty(); render() };
    // the video file: uploaded at once (with progress); its length and a frame for the preview are read on this computer
    var pick=card.querySelector("[data-gdpick]"), fin=card.querySelector("[data-gdfile]"), fm=card.querySelector("[data-gdmsg]");
    if(pick&&fin){ pick.onclick=function(){ fin.click() }; fin.onchange=async function(){ var f=fin.files&&fin.files[0]; if(!f) return;
      if(f.size>100*1048576){ fm.textContent=GX("gdTooBig"); fm.style.color="var(--danger)"; return }
      pick.disabled=true; fm.style.color=""; ADM.gdBusy=(ADM.gdBusy||0)+1;
      try{
        var probe=null; try{ probe=await videoProbe(f) }catch(e){}
        var stamp=Date.now()+"-"+Math.random().toString(36).slice(2,8), ext=/webm/.test(f.type)?"webm":/quicktime|\.mov$/i.test(f.type+" "+f.name)?"mov":"mp4";
        var pV="videos/guides/"+COUNTRY.toLowerCase()+"-"+stamp+"."+ext;
        await storageUploadXhr(pV, f, f.type||"video/mp4", function(p){ fm.textContent=GX("gdUploading").replace("{p}",p) });
        var vUrl=DB.storage.from("photos").getPublicUrl(pV).data.publicUrl, pUrl=null;
        if(probe&&probe.poster){ var pP="photos/guides/"+COUNTRY.toLowerCase()+"-"+stamp+"-poster.jpg"; var up=await storageUpload(pP, probe.poster, {contentType:"image/jpeg", upsert:false}); if(!up.error) pUrl=DB.storage.from("photos").getPublicUrl(pP).data.publicUrl }
        // the video and its preview are recorded together, once both are uploaded
        x.url=vUrl; x.dur=probe?Math.round(probe.duration||0):x.dur; x.src="file"; if(pUrl) x.poster=pUrl;
        ADM.gdBusy--; dirty(); render();
      }catch(e){ ADM.gdBusy--; pick.disabled=false; fm.textContent=(e&&e.message)||"error"; fm.style.color="var(--danger)" } } }
    // another preview picture
    var pb=card.querySelector("[data-gdposter]"), pf=card.querySelector("[data-gdposterfile]");
    if(pb&&pf){ pb.onclick=function(){ pf.click() }; pf.onchange=async function(){ var f=pf.files&&pf.files[0]; if(!f) return; pb.disabled=true;
      try{ var raw=await new Promise(function(res,rej){ var r=new FileReader(); r.onload=function(){ res(r.result) }; r.onerror=rej; r.readAsDataURL(f) });
        var blob=await shrink(raw,1280,0.85,false); var pP="photos/guides/"+COUNTRY.toLowerCase()+"-"+Date.now()+"-"+Math.random().toString(36).slice(2,6)+".jpg";
        var up=await storageUpload(pP, blob, {contentType:"image/jpeg", upsert:false}); if(up.error) throw new Error(up.error.message);
        x.poster=DB.storage.from("photos").getPublicUrl(pP).data.publicUrl; dirty(); render() }
      catch(e){ pb.disabled=false; admAlert((e&&e.message)||"error") } } }
  });
  if($("#gdFooter")) $("#gdFooter").onchange=function(){ ADM.gdFooter=this.checked; dirty() };
  if($("#gdAdd")) $("#gdAdd").onclick=function(){ rows.push({id:"g"+Date.now().toString(36), t:{ar:""}, d:{}, src:"file", places:{page:true,post:false,auth:false}, o:(rows.length+1)*10, on:true}); dirty(); render();
    var last=$$("[data-gdid]").pop(); if(last&&last.scrollIntoView) last.scrollIntoView({behavior:"smooth",block:"start"}) };
  // every guide carries its own «حفظ الشروحات» at its end: it saves the whole list, like the one at the top
  $$("[data-gdsave2]").forEach(function(b){ b.onclick=function(){ var top=$("#gdSave"); if(top) top.click() } });
  if($("#gdSave")) $("#gdSave").onclick=async function(){ var btn=this;
    if(ADM.gdBusy>0) return msg(GX("gdWait"),true);   // a video is still uploading
    for(var i=0;i<rows.length;i++){ var x=rows[i];
      if(!String((x.t&&x.t.ar)||"").trim()) return msg(GX("gdNeedTitle"),true);
      if((x.src||"file")==="yt"){ if(!ytId(x.yt)) return msg(GX("gdBadYt"),true) } else if(!x.url) return msg(GX("gdNeedVideo"),true) }
    var clean=rows.map(function(x){ var yt=(x.src==="yt"); return {id:x.id, t:x.t||{}, d:x.d||{}, src:yt?"yt":"file", url:yt?"":(x.url||""), yt:yt?String(x.yt||"").trim():"", poster:x.poster||"", dur:+x.dur||0, places:x.places||{page:true}, o:+x.o||0, on:x.on!==false} });
    btn.disabled=true;
    try{ await rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:{guides:clean, help_footer:!!ADM.gdFooter}},p_country:COUNTRY});
      try{ var cur=SITE.extras; if(typeof cur==="string"){ try{ cur=JSON.parse(cur) }catch(e){ cur={} } } SITE.extras=Object.assign({},cur||{},{guides:clean, help_footer:!!ADM.gdFooter}); localStorage.setItem(siteCacheKey(),JSON.stringify(SITE)) }catch(e){}
      ADM.gd=null; ADM.gdDirty=false; admToast(t("savedOk")); render() }
    catch(e){ btn.disabled=false; msg((e&&e.message)||"error",true) } };
}
function wireTypesAdmin(){
  if(ADM.tab!=="types") return;
  var rows=ptRows(), msg=function(s,bad){ var m=$("#ptMsg"); if(m){ m.textContent=s; m.style.color=bad?"var(--danger)":"var(--ok)" } };
  var read=function(){ $$("[data-pt]").forEach(function(el){ var p=el.dataset.pt.split(":"), k=p[0], i=+p[1]; if(!rows[i]) return; rows[i][k]= el.type==="checkbox" ? el.checked : (k==="order" ? (+el.value||0) : el.value) }) };
  // edits to existing rows stay local until «حفظ»; say so, so a refresh never silently drops them
  $$("[data-pt]").forEach(function(el){ el.onchange=function(){ read(); ADM.ptDirty=true; msg(GX("ptUnsaved"),true) } });
  if(ADM.ptDirty) msg(GX("ptUnsaved"),true);
  var codeOk=function(c){ return /^[a-z][a-z0-9_]{1,23}$/.test(c) && !rows.some(function(r){ return r.code===c }) };
  // one save path for add, delete and the save button: adding or deleting a type is written to the database at once
  // (2026-10-13: «إضافة» used to only add the row on screen, so a refresh before «حفظ» lost it)
  var saveTypes=async function(btn){
    var bad=rows.filter(function(r){ return r.on!==false && !String(r.ar||"").trim() }); if(bad.length){ msg(GX("ptArBad"),true); return false }
    var clean=rows.map(function(r){ return {code:r.code,ar:String(r.ar||"").trim(),en:String(r.en||"").trim(),de:String(r.de||"").trim(),fr:String(r.fr||"").trim(),sec:PT_SECS.some(function(s){ return s[0]===r.sec })?r.sec:"homes",order:+r.order||0,on:r.on!==false} })
      .sort(function(a,b){ return a.order-b.order });
    if(btn) btn.disabled=true;
    try{ await saveGlobalExtras({property_types:clean}); try{ var cur=SITE.extras; if(typeof cur==="string"){ try{ cur=JSON.parse(cur) }catch(e){ cur={} } } SITE.extras=Object.assign({},cur||{},{property_types:clean}); localStorage.setItem(siteCacheKey(),JSON.stringify(SITE)) }catch(e){}
      try{ applyPropertyTypes() }catch(e){} ADM.ptRows=null; ADM.ptDirty=false; admToast(t("savedOk")); render(); return true }
    catch(e){ if(btn) btn.disabled=false; msg(e.message||"error",true); return false } };
  if($("#ptAdd")) $("#ptAdd").onclick=async function(){ read(); var code=($("#ptNewCode").value||"").trim().toLowerCase(), ar=($("#ptNewAr").value||"").trim();
    if(!codeOk(code)) return msg(GX("ptCodeBad"),true); if(!ar) return msg(GX("ptArBad"),true);
    var row={code:code,ar:ar,en:$("#ptNewEn").value.trim(),de:$("#ptNewDe").value.trim(),fr:$("#ptNewFr").value.trim(),sec:$('[data-pt="sec:new"]').value,order:+$("#ptNewOrder").value||((rows.length+1)*10),on:true};
    rows.push(row); if(!(await saveTypes(this))) rows.splice(rows.indexOf(row),1) };
  $$("[data-ptdel]").forEach(function(b){ b.onclick=async function(){ read(); if(!(await admAsk(GX("confirmDel")))) return; var i=+this.dataset.ptdel, gone=rows.splice(i,1)[0]; if(!(await saveTypes(this))) rows.splice(i,0,gone) } });
  if($("#ptSave")) $("#ptSave").onclick=function(){ read(); saveTypes(this) };
}
// "مناطق مقترحة": places found by the OpenStreetMap import or named by senders in the bot, waiting for the admin's yes.
// Shown ABOVE the (long) areas table of the chosen governorate, so it is the first thing seen after picking one.
function geoSuggestCard(g,inline){
  var S=ADM.geoSug; if(!g) return '';
  var wrap=function(inner,n){ return inline ? '<div class="sugbox"><div class="sughd"><b>'+GX("sugH")+'</b><span class="n">'+n+'</span></div>'+inner+'</div>'
                                           : '<div class="blk" style="margin-top:16px"><h3>'+GX("sugH")+' <span class="n">'+n+'</span></h3><div class="in">'+inner+'</div></div>' };
  if(!S) return wrap('<div class="hintx">'+t("loading")+'</div>',0);
  var items=(S.items||[]).filter(function(x){ return x.governorate_id===g.id }), sel=ADM.geoSugSel||{};
  if(inline && !items.length) return '';
  var nSel=items.filter(function(x){ return sel[x.id] }).length;
  var src=function(s){ return GX(s==="osm"?"sugSrcOsm":s==="bot"?"sugSrcBot":"sugSrcAdmin") };
  return wrap(
    '<div class="hintx" style="margin-bottom:10px">'+GX("sugHint")+'</div>'+
    (items.length ? '<div class="ikbulk'+(nSel?' on':'')+'" style="border-radius:10px;border:1px solid var(--line);margin-bottom:8px"><div class="ikb-row"><label class="xcheck"><input type="checkbox" id="sugSelAll"'+(nSel&&nSel===items.length?' checked':'')+'><span>'+GX("ik_selAll")+'</span></label><span><b class="ikb-n ltr">'+nSel+'</b> '+GX("ik_selected")+'</span>'+
        '<button type="button" class="ab ok" id="sugApprove"'+(nSel?'':' disabled')+'>'+GX("sugApprove")+'</button><button type="button" class="ab" id="sugApproveAll">'+GX("sugApproveAll")+'</button><button type="button" class="ab bad" id="sugReject"'+(nSel?'':' disabled')+'>'+GX("sugReject")+'</button><span class="xmsg" id="sugMsg"></span></div></div>'+
      '<div class="sugtable">'+items.map(function(x){
        return '<label class="sugrow'+(sel[x.id]?' on':'')+(x.kind==="geo"?' geo':'')+'"><input type="checkbox" data-sug="'+x.id+'"'+(sel[x.id]?' checked':'')+'>'+
          '<b>'+esc(x.name_ar)+'</b><span class="ltr sugen">'+esc(x.name_en||"")+'</span>'+
          '<span class="sugk">'+(x.kind==="geo"?GX("sugGeo")+' '+esc(x.area_name||""):GX("sugNew"))+'</span>'+
          '<span class="sugs">'+src(x.source)+(x.place?' · '+esc(x.place):'')+(x.source==="bot"?' · '+GX("sugMentions")+' <b class="ltr">'+(x.mentions||1)+'</b>':'')+'</span>'+
          '<span class="suggeo" title="'+(x.lat?esc(x.lat+', '+x.lng):'')+'">'+(x.lat?'📍':'—')+'</span>'+
          (x.sample?'<small class="sugsmp" title="'+esc(x.sample)+'">'+esc(String(x.sample).slice(0,70))+'</small>':'')+'</label>' }).join("")+'</div>'
    : '<div class="adashempty">'+GX("sugNone")+'</div>'), items.length);
}
function admAllowed(code){ var m=ADM.myCountries||[]; return !m.length || m.indexOf(code)>-1 }
// a listing's price in the panel: a number, or "السعر عند التواصل" when none was given (never "$0")
function admPrice(v){ return (v==null||v===""||isNaN(+v)) ? GX("priceOnRequest") : "$"+Number(v).toLocaleString("en") }
function admCountries(){ return (ADM.countries||[]).filter(function(c){ return admAllowed(c.code) }) }
function admResetScope(){   // everything that was loaded for one country scope is loaded again for the new one
  ADM._gen=(ADM._gen||0)+1;
  ADM.data=null; ADM.ikOpen=null; ADM.pjEdit=null; ADM_PJL=null; ADM.viewingPhotoIdx=null; ADM.eopen=null; ADM.geoCountry=null; ADM._geoLoadedFor=null; ADM._mediaLoadedCats={}; ADM._mediaUsedLoaded=false; ADM.mediaUsed=null;
  ADM._houseLoaded=false; ADM.house=undefined; ADM._auditLoaded=false; ADM.audit=undefined;
  ADM.social=null; ADM._promoDue=null; ADM._promoDueLoaded=false; ADM._promoSettings=null; ADM._promoSettingsLoaded=false;
  ADM.mapsPick=null; ADM._areasMap=null; ADM._areasMapLoaded=false; ADM.mapsQ=""; ADM.mapsView="areas"; ADM.mapsPage=1; ADM._listingsMapStatus=null; ADM._listingsMapStatusLoading=false; ADM.mapsFallbackOn=null;
  ADM._ikLoaded=false; ADM.ik=null; ADM._ticketsLoaded=false; ADM.tickets=null; ADM._vfLoaded=false; ADM.vf=undefined; ADM._reviewsLoaded=false; ADM._uactLoaded=false; ADM.uact=null; ADM._delUsersLoaded=false; ADM.delUsers=null; ADM._ldelLoaded=false; ADM.ldel=null; ADM._ldupLoaded=false; ADM.ldup=null; ADM.ldupN=null; ADM._lstatsRange=null;
  ADM._photosLoaded=false; ADM.photosList=null;
  ADM._statsLoaded=false; ADM.stats=null; ADM._lcLoaded=false; ADM._lc=null; ADM._anLoaded=false; ADM.an=null; ADM.anErr=null; ADM._lstatsLoaded=false; ADM.lstats=null;
  ADM._promosLoaded=false; ADM.promos=null; ADM._wLoaded=false; ADM_W=null; ADM._pjLoaded=false; ADM_PJ=null; ADM._agLoaded=false; ADM_AG=null; ADM._engDays=null; ADM.eng=null; ADM.todo=null;
  ADM._geoLoaded=false; ADM.adSlots=null; ADM._adSlotsLoaded=false;
  ADM._cpgContactsLoaded=false; ADM.cpgContacts=null; ADM._cpgCampaignsLoaded=false; ADM.cpgCampaigns=null;
}
/* scoped reads: the answer is used only if no country switch happened while it was in flight */
function rpcScoped(name, args){ var g=ADM._gen||0; return rpc(name, args).then(function(r){ if(g!==(ADM._gen||0)) return new Promise(function(){}); return r }) }
function admPickCountry(code, tab){   // header select and the country buttons: a concrete country, or ALL
  if(tab && canTab(tab)) ADM.tab=tab;
  if(code==="ALL"){ if(ADM.scope==="ALL"){ render(); return } ADM.scope="ALL"; admResetScope(); adminLoad(); return }
  if(ADM.scope!=="ALL" && code===COUNTRY){ render(); return }   // same country again: nothing to reload
  ADM.scope=null; admResetScope();
  if(code!==COUNTRY){ var sel=$("#aCountry"); if(sel) sel.value=code; switchCountry(code,{keepView:true,fromAdmin:true}) }
  adminLoad();
}
function admScopeNote(){
  var all=ADM.scope==="ALL", m=ADM.myCountries||[], c=countryOf(COUNTRY)||{};
  return '<div class="ascope'+(all?' all':'')+'">'+(all?'<span class="ascope-globe">🌍</span>':flagSvg(COUNTRY))+'<span>'+GX("cScopeNote")+' <b>'+(all?GX("cAll"):esc(countryName(c)))+'</b></span>'+
    (m.length?'<span class="hintx" style="margin-inline-start:auto">'+GX("cMineOnly")+': '+m.map(function(x){ return flagOf(x) }).join(" ")+'</span>':'<span class="hintx" style="margin-inline-start:auto">'+GX("cScopeHintOne")+'</span>')+'</div>';
}
// long pages (5+ cards): a sticky jump bar of the card titles, and every card title folds its card (remembered per browser)
function admSectionize(){
  var main=$(".acontent"); if(!main || main.querySelector(".asecnav")) return;
  var blks=[].slice.call(main.querySelectorAll(".blk")).filter(function(b){ var h=b.firstElementChild; return h && h.tagName==="H3" && b.querySelector(":scope > .in") && !b.closest(".hs") });   // the site editor's settings column never folds
  var titleOf=function(h){ var t=""; h.childNodes.forEach(function(n){ if(n.nodeType===3) t+=n.textContent; else if(n.nodeType===1 && !/^(BUTTON|A|INPUT|SELECT|LABEL|SVG|svg|SMALL)$/.test(n.tagName) && !n.matches(".n,.st,.pill,.abadge2,.chip,.ltr")) t+=" "+n.textContent+" " }); return t.replace(/\s+/g," ").replace(/^[·\s]+|[·\s]+$/g,"").trim().slice(0,40) };   // pieces are spaced, status pills and codes left out
  var key="bk_adm_fold_"+ADM.tab, folds={}; try{ folds=JSON.parse(localStorage.getItem(key)||"{}")||{} }catch(e){}
  // secondary cards start folded (users: the two phone-verification cards sit above the member table); the admin's own toggle wins
  var defFold=function(i){ return ADM.tab==="users" && i<2 };
  blks.forEach(function(b,i){ var h=b.firstElementChild; b.classList.add("afoldable"); if(folds[i]===undefined ? defFold(i) : folds[i]) b.classList.add("folded");
    h.onclick=function(e){ if(e.target.closest("button,a,input,select,label,[data-atab]")) return; b.classList.toggle("folded"); folds[i]=b.classList.contains("folded")?1:0; try{ localStorage.setItem(key,JSON.stringify(folds)) }catch(x){} } });
  main.classList.toggle("acols", blks.length>=4);   // pages made of many cards flow in two columns on wide screens (density pass 2026-10-03)
  if(blks.length<2) return;   // every page with two or more cards gets the sticky section bar (owner: "no more scrolling to find a part")
  var nav=document.createElement("nav"); nav.className="asecnav"; nav.setAttribute("aria-label",GX("secNav"));
  nav.innerHTML=blks.map(function(b,i){ var tt=titleOf(b.firstElementChild); return tt?'<button type="button" data-sec="'+i+'">'+esc(tt)+'</button>':'' }).join("")+'<button type="button" class="asec-top" data-top="1" title="'+esc(GX("secTop"))+'">↑</button>';
  // the bar sits right above the first card, below the page header, the country bar and any sub-tabs
  blks[0].insertAdjacentElement("beforebegin",nav);
  nav.onclick=function(e){ if(e.target.closest("[data-top]")){ window.scrollTo({top:0,behavior:"smooth"}); return } var btn=e.target.closest("[data-sec]"); if(!btn) return; var b=blks[+btn.dataset.sec]; if(!b) return; b.classList.remove("folded");
    // remembered like a click on the card's own title — otherwise the next re-render (any click inside the card) folded it again
    folds[+btn.dataset.sec]=0; try{ localStorage.setItem(key,JSON.stringify(folds)) }catch(x){}
    var y=b.getBoundingClientRect().top+window.scrollY-118; window.scrollTo({top:y,behavior:"smooth"}) };
  // scroll-spy: the bar highlights the card currently on screen
  if("IntersectionObserver" in window){ var btns=nav.querySelectorAll("[data-sec]"), vis={};
    var io=new IntersectionObserver(function(es){ es.forEach(function(x){ vis[blks.indexOf(x.target)]=x.isIntersecting }); var first=blks.findIndex(function(b,i){ return vis[i] }); btns.forEach(function(bt){ bt.classList.toggle("on",+bt.dataset.sec===first) }) },{rootMargin:"-120px 0px -55% 0px",threshold:0});
    blks.forEach(function(b){ io.observe(b) }); ADM._secIO&&ADM._secIO.disconnect(); ADM._secIO=io }
}
// tables read as cards on phones: every cell learns its column title (CSS shows it as a label under 700px)
function admTablesToCards(){
  $$(".adm .atable table").forEach(function(tb){ if(tb.classList.contains("acards")) return; var ths=[].slice.call(tb.querySelectorAll("thead th")).map(function(th){ return th.textContent.replace(/\s+/g," ").trim() }); if(!ths.length) return;
    tb.classList.add("acards"); tb.querySelectorAll("tbody tr").forEach(function(tr){ [].slice.call(tr.children).forEach(function(td,i){ if(ths[i]) td.setAttribute("data-th",ths[i]) }) }) });
}
function scopeCountriesBlocks(an){
  if(ADM.scope!=="ALL") return "";
  var st=(ADM.data&&ADM.data.stats)||{}, byc=st.by_country||{}, nm=function(cc){ var c=countryOf(cc); return flagOf(cc)+" "+(c?countryName(c):cc) };
  var lst=Object.keys(byc).map(function(k){ return {cc:k,n:byc[k]} }).sort(function(a,b){ return b.n-a.n });
  return '<div class="agrid2" style="margin-top:16px">'+
    '<div class="blk"><h3>'+GX("cBySite")+'</h3><div class="in">'+barList(an.sites||[],function(x){ return nm(x.site) },"n","var(--gold)")+'</div></div>'+
    '<div class="blk"><h3>'+GX("cListingsBy")+'</h3><div class="in">'+barList(lst,function(x){ return nm(x.cc) },"n","var(--navy)")+'</div></div></div>';
}
function adminCountrySelHtml(){
  var CS=admCountries(); if(CS.length<2) return '';
  var all=ADM.scope==="ALL";
  return '<select class="adm-lang adm-country'+(all||COUNTRY!=="SY"?' nonsy':'')+'" id="aCountry" aria-label="'+esc(GX("cCountry"))+'">'+CS.map(function(c){ return '<option value="'+c.code+'"'+(!all&&c.code===COUNTRY?' selected':'')+'>'+esc(countryName(c))+(c.enabled?'':' · '+GX("cOff"))+'</option>' }).join("")+
    '<option value="ALL"'+(all?' selected':'')+'>🌍 '+esc(GX("cAll"))+'</option></select>';
}
function countrySetupPanel(c){
  var bgKey="bg_"+(c.bg||"none")+"_s", bgName=GX_T[bgKey]?GX(bgKey):(c.bg||"—"); if(c.code!=="SY"&&c.bg==="sketch") bgName=GX("bg_none_s");
  var tile=function(tab,label,value,icon){ return '<button type="button" class="csetup" data-cgo="'+c.code+':'+tab+'">'+icon+'<b>'+label+'</b><span>'+value+'</span></button>' };
  return '<div class="fl"><label>'+GX("cSetup").replace("{c}",esc(countryName(c)))+'</label><div class="hintx" style="margin-bottom:8px">'+GX("cSetupHint")+'</div><div class="csetup-grid">'+
    tile("mainpage", GX("cBg"), bgName+(c.bg_photo&&c.bg==="photo"?' ✓':''), AICO.home2)+
    tile("banners", GX("cBanners"), (c.banner_on?'':GX("cOffShort")+' · ')+(c.banners||0), AICO.banner)+
    tile("ads", GX("cAdsRow"), (c.ads||0), AICO.ads)+
    tile("featured", GX("cFeatured"), (c.featured||0), AICO.star)+
    tile("mainpage", t("mainPageTab"), '', AICO.palette)+
    tile("contact", GX("tContact"), '', AICO.contact)+
    tile("geo", GX("geoTab"), (c.govs||0)+' · '+(c.areas||0), AICO.map)+
    tile("listings", t("listingsTab"), (c.listings||0), AICO.listings)+
   '</div></div>' }
function adminCountryBar(){
  if(!PER_COUNTRY_TABS[ADM.tab]) return "";
  var CS=ADM.countries||[]; if(!CS.length){ if(!ADM._cbarLoading&&ADM._cbarTok!==ADM.token){ ADM._cbarLoading=true; ADM._cbarTok=ADM.token; DB.rpc("bk_admin_countries",{p_token:ADM.token}).then(function(r){ ADM._cbarLoading=false; if(r&&r.data){ ADM.countries=r.data; if(r.data.length) render() } }) } return "" }   // asked once per sign-in: an empty answer must not ask again on every redraw
  CS=admCountries(); var cur=countryOf(COUNTRY)||{}, all=ADM.scope==="ALL", editor=/^(mainpage|banners|ads|design|contact|geo)$/.test(ADM.tab);
  var now = all && !editor ? '<span class="ascope-globe">🌍</span><span>'+GX("cShowing")+': <b>'+GX("cAll")+'</b></span>'
          : flagSvg(COUNTRY)+'<span>'+GX(editor?"cEditing":"cShowing")+': <b>'+esc(countryName(cur))+'</b>'+(cur.enabled===false?' <i class="acbar-off">'+GX("cOffShort")+'</i>':'')+(all&&editor?' <i class="acbar-off">'+GX("cEditorAllNote")+'</i>':'')+'</span>';
  // one slim line: what is shown/edited + a small select to switch (the 22-flag chip block used to fill a phone screen on every page)
  var sel = CS.length>1 ? '<select class="acbar-sel" id="acbarSel" aria-label="'+esc(GX("cSwitchTo"))+'">'+(!editor?'<option value="ALL"'+(all?' selected':'')+'>🌍 '+esc(GX("cAll"))+'</option>':'')+
    CS.map(function(c){ return '<option value="'+c.code+'"'+(!all&&c.code===COUNTRY?' selected':'')+'>'+flagOf(c.code)+' '+esc(countryName(c))+(c.enabled?'':' · '+GX("cOffShort"))+'</option>' }).join("")+'</select>' : '';
  return '<div class="acbar slim'+(all?' all':'')+'"><div class="acbar-now">'+now+'</div>'+(sel?'<div class="acbar-list"><span>'+GX("cSwitchTo")+':</span>'+sel+'</div>':'')+'</div>';
}
function adminCountriesBody(){
  var CS=ADM.countries; if(!CS) return '<div class="done2"><b>'+t("loading")+'</b></div>';
  var LANGS=[["ar","العربية"],["en","English"],["de","Deutsch"],["fr","Français"],["tr","Türkçe"]];
  var chooser='<div class="blk" style="margin-bottom:14px"><h3>'+GX("cChooserH")+'</h3><div class="in"><div class="hintx" style="margin-bottom:8px">'+GX("cChooserHint")+'</div>'+
    '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><select id="cChooser"'+(ADM.isSuper?'':' disabled')+'>'+[["auto",GX("cChooserAuto")],["always",GX("cChooserAlways")],["off",GX("cChooserOff")]].map(function(o){ return '<option value="'+o[0]+'"'+(CHOOSER_MODE===o[0]?' selected':'')+'>'+o[1]+'</option>' }).join("")+'</select><span id="cChooserMsg" style="font-size:12.5px;color:var(--ok)"></span></div></div></div>';
  return (ADM.isSuper?'':'<div class="hintx" style="margin-bottom:12px">'+GX("cSuperOnly")+'</div>')+chooser+
   '<div id="cMsg" style="font-size:13px;min-height:18px;margin-bottom:6px;color:var(--ok)"></div>'+
   CS.map(function(c){
    var open=ADM.cOpen===c.code, ro=ADM.isSuper?'':' disabled';
    var counts=GX("cCounts").replace("{g}",c.govs).replace("{a}",c.areas).replace("{l}",c.listings).replace("{w}",c.wanted).replace("{ag}",c.agencies).replace("{ad}",c.ads);
    var rates=c.rates||{};
    return '<div class="blk" style="margin-bottom:14px"><h3 style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;cursor:pointer" data-copen="'+c.code+'">'+
      '<span style="font-size:22px">'+flagOf(c.code)+'</span><span>'+esc(c.name_ar)+' · '+esc(c.name_en)+'</span><span class="ltr" style="font-size:12px;color:var(--grey)">'+c.code+'</span>'+
      (c.is_default?'<span class="lvl lvl-vip">'+GX("cDefault")+'</span>':'')+
      '<span style="margin-inline-start:auto;font-size:12.5px;font-weight:600;color:'+(c.enabled?'var(--ok)':'var(--danger)')+'">● '+(c.enabled?GX("cOn"):GX("cOff"))+'</span>'+
      '<button type="button" class="ab'+(c.enabled?'':' ok')+'" data-ctoggle="'+c.code+'" data-on="'+(c.enabled?'0':'1')+'"'+ro+'>'+(c.enabled?GX("cTurnOff"):GX("cTurnOn")).replace("{c}",esc(countryName(c)))+'</button></h3>'+
     '<div class="in"><div style="font-size:12.5px;color:var(--grey);margin-bottom:10px" class="ltrnum">'+counts+'</div>'+
     (open?'<div class="row"><div class="fl"><label>'+GX("nameAr")+'</label><input data-cf="name_ar:'+c.code+'" value="'+escOnce(c.name_ar)+'"'+ro+'></div><div class="fl"><label>'+GX("nameEn")+'</label><input data-cf="name_en:'+c.code+'" value="'+escOnce(c.name_en)+'"'+ro+'></div><div class="fl"><label>Deutsch</label><input data-cf="name_de:'+c.code+'" value="'+escOnce(c.name_de||"")+'"'+ro+'></div><div class="fl"><label>Français</label><input data-cf="name_fr:'+c.code+'" value="'+escOnce(c.name_fr||"")+'"'+ro+'></div></div>'+
       '<div class="row"><div class="fl"><label>'+GX("cCurrencies")+'</label><input data-cf="currencies:'+c.code+'" value="'+escOnce((c.currencies||[]).join(", "))+'" class="ltr"'+ro+'></div><div class="fl"><label>'+GX("cPhone")+'</label><input data-cf="phone_code:'+c.code+'" value="'+escOnce(c.phone_code||"")+'" class="ltr"'+ro+'></div><div class="fl"><label>'+GX("cSort")+'</label><input data-cf="sort_order:'+c.code+'" type="number" value="'+(c.sort_order||100)+'"'+ro+'></div></div>'+
       '<div class="row"><div class="fl"><label>'+GX("cRates")+'</label><div style="display:flex;gap:8px;flex-wrap:wrap">'+(c.currencies||[]).filter(function(x){ return x!=="USD" }).map(function(x){ return '<label style="display:flex;gap:6px;align-items:center;font-size:13px"><b class="ltr">1 USD = </b><input data-crate="'+x+':'+c.code+'" type="number" step="any" value="'+(rates[x]||"")+'" style="width:120px" class="ltr"'+ro+'><b class="ltr">'+x+'</b></label>' }).join("")+'</div></div>'+
       '<div class="fl"><label>'+GX("cTz")+'</label><input data-cf="tz:'+c.code+'" value="'+escOnce((c.tz||[]).join(", "))+'" class="ltr"'+ro+'></div></div>'+
       '<div class="fl"><label>'+GX("cLangs")+'</label><div class="chkgrid">'+LANGS.map(function(l){ return '<label><input type="checkbox" data-clang="'+l[0]+':'+c.code+'"'+((c.languages||[]).indexOf(l[0])>-1?' checked':'')+ro+'> '+l[1]+'</label>' }).join("")+'</div></div>'+
       '<div class="fl"><label>'+GX("cNotes")+'</label><textarea data-cf="notes:'+c.code+'" rows="2"'+ro+'>'+escOnce(c.notes||"")+'</textarea></div>'+
       '<div class="fl"><label>'+GX("cDeeds")+'</label><div class="hintx" style="margin-bottom:6px">'+GX("cStrongHint")+'</div>'+
        '<div style="display:grid;grid-template-columns:.7fr 1fr 1fr 1fr .5fr auto auto auto;gap:6px 8px;align-items:center;font-size:13px">'+
        '<b>'+GX("cDeedCode")+'</b><b>'+GX("nameAr")+'</b><b>'+GX("nameEn")+'</b><b>Français</b><b>'+GX("cSort")+'</b><b>'+GX("cStrong")+'</b><b>'+GX("shown")+'</b><b></b>'+
        (c.deeds||[]).map(function(d){ return '<span class="ltr" style="color:var(--grey)">'+escOnce(d.code)+'</span><input data-cd="ar:'+c.code+':'+d.code+'" value="'+escOnce(d.ar)+'"'+ro+'><input data-cd="en:'+c.code+':'+d.code+'" value="'+escOnce(d.en)+'"'+ro+'><input data-cd="fr:'+c.code+':'+d.code+'" value="'+escOnce(d.fr||"")+'"'+ro+'><input data-cd="sort_order:'+c.code+':'+d.code+'" type="number" value="'+(d.sort_order||100)+'" style="width:60px"'+ro+'><input type="checkbox" data-cd="strong:'+c.code+':'+d.code+'"'+(d.strong?' checked':'')+ro+'><input type="checkbox" data-cd="enabled:'+c.code+':'+d.code+'"'+(d.enabled?' checked':'')+ro+'><button class="ab ok" data-cdsave="'+c.code+':'+d.code+'"'+ro+'>'+GX("save")+'</button>' }).join("")+
        '<input data-cdnew="code:'+c.code+'" placeholder="'+GX("cDeedCode")+'" class="ltr" style="border-color:var(--gold)"'+ro+'><input data-cdnew="ar:'+c.code+'" placeholder="'+GX("nameAr")+'"'+ro+'><input data-cdnew="en:'+c.code+'" placeholder="'+GX("nameEn")+'"'+ro+'><input data-cdnew="fr:'+c.code+'" placeholder="Français"'+ro+'><input data-cdnew="sort_order:'+c.code+'" type="number" value="100" style="width:60px"'+ro+'><input type="checkbox" data-cdnew="strong:'+c.code+'"'+ro+'><span></span><button class="ab ok" data-cdadd="'+c.code+'"'+ro+'>'+GX("cAddDeed")+'</button>'+
        '</div></div>'+
       '<div class="fl"><label>'+GX("cTypes")+'</label><div style="display:grid;grid-template-columns:auto 1fr 1fr 1fr;gap:6px 8px;align-items:center;font-size:13px"><b></b><b>'+GX("nameAr")+'</b><b>'+GX("nameEn")+'</b><b>Français</b>'+
        cTypeKeys(c).map(function(k){ var cur=(c.types||[]).filter(function(x){ return x.code===k })[0], on=!c.types||!!cur, b=D_TYPES_SY[k]||(cur?[cur.ar,cur.en,cur.de||cur.en,cur.fr||""]:[k,k,k,""]);
          return '<label style="display:flex;gap:6px;align-items:center;white-space:nowrap"><input type="checkbox" data-cty="on:'+c.code+':'+k+'"'+(on?' checked':'')+ro+'><span class="ltr" style="color:var(--grey);font-size:12px">'+k+'</span></label><input data-cty="ar:'+c.code+':'+k+'" value="'+escOnce(cur?cur.ar:b[0])+'"'+ro+'><input data-cty="en:'+c.code+':'+k+'" value="'+escOnce(cur?cur.en:b[1])+'"'+ro+'><input data-cty="fr:'+c.code+':'+k+'" value="'+escOnce(cur?(cur.fr||""):(b[3]||""))+'"'+ro+'>' }).join("")+'</div></div>'+
       countrySetupPanel(c)+
       // per-country channel overrides, read from bk_admin_countries' own "verify" subset (site_content.extras
       // for this country); an unset key falls back to "on", same default bk_verify_cfg itself falls back to
       '<div class="fl"><label>'+GX("vfCountryChT")+'</label><div class="hintx" style="margin-bottom:6px">'+GX("vfCountryChHint")+'</div><div class="chkgrid">'+
        ["verify_telegram_on","verify_wa_code_on","verify_email_on"].map(function(k){ var lbl=k==="verify_telegram_on"?GX("vfSetTg"):k==="verify_wa_code_on"?GX("vfSetWaCode"):GX("vfSetEmail");
          return '<label class="xcheck"><input type="checkbox" data-vf="'+k+':'+c.code+'"'+((c.verify||{})[k]!==false?' checked':'')+ro+'><span>'+lbl+'</span></label>' }).join("")+
        '</div></div>'+
       '<div style="display:flex;gap:10px;align-items:center;margin-top:10px;flex-wrap:wrap"><button class="ab ok" data-csave="'+c.code+'"'+ro+'>'+GX("save")+'</button>'+(c.is_default?'':'<button class="ab" data-cdefault="'+c.code+'"'+ro+'>'+GX("cMakeDefault")+'</button>')+'</div>'
     :'')+'</div></div>' }).join("");
}
// a country's type codes in its own order, then Syria's other codes (so codes only that country has — penthouse, studio… — are kept)
function cTypeKeys(c){ var own=(c&&c.types||[]).map(function(x){ return x.code }).filter(Boolean); return own.concat(Object.keys(D_TYPES_SY).filter(function(k){ return own.indexOf(k)<0 })) }
function wireAdminCountries(){
  if(ADM.tab!=="countries") return;
  if(!ADM.countries){ DB.rpc("bk_admin_countries",{p_token:ADM.token}).then(function(r){ if(r&&r.data){ ADM.countries=r.data; if(!ADM.cOpen) ADM.cOpen=r.data[0]&&r.data[0].code; render() } }); return }
  var msg=function(s,bad){ var m=$("#cMsg"); if(m){ m.textContent=s; m.style.color=bad?"var(--danger)":"var(--ok)" } };
  var reload=function(){ return DB.rpc("bk_admin_countries",{p_token:ADM.token}).then(function(r){ if(r&&r.data) ADM.countries=r.data; render() }) };
  var set=function(code,patch){ return DB.rpc("bk_admin_country_set",{p_token:ADM.token,p_code:code,p_patch:patch}).then(function(r){ if(r.error){ msg(r.error.message||"error",true); return reload() } msg(GX("saved")); return reload() }) };
  var byCode=function(code){ return (ADM.countries||[]).filter(function(c){ return c.code===code })[0] };
  if($("#cChooser")) $("#cChooser").onchange=function(){ var v=this.value; DB.rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:{country_chooser:v}},p_country:"SY"}).then(function(r){ var m=$("#cChooserMsg"); if(r.error){ if(m){ m.textContent=r.error.message; m.style.color="var(--danger)" } return } CHOOSER_MODE=v; try{ var cc=JSON.parse(localStorage.getItem("balkoun_countries")||"null"); if(cc){ cc.chooser=v; localStorage.setItem("balkoun_countries",JSON.stringify(cc)) } }catch(e){} if(m) m.textContent=GX("saved") }) };
  $$("[data-copen]").forEach(function(h){ h.onclick=function(e){ if(e.target.closest("label,input")) return; ADM.cOpen=ADM.cOpen===h.dataset.copen?null:h.dataset.copen; render() } });
  $$("[data-ctoggle]").forEach(function(b){ b.onclick=async function(e){ e.stopPropagation();
    var c=byCode(b.dataset.ctoggle), on=b.dataset.on==="1";
    if(!on && c && c.is_default) return msg(GX("cCantDisableDefault"),true);
    if(!on && !(await admAsk(GX("cDisableWarn")))) return;
    b.disabled=true;
    set(b.dataset.ctoggle,{enabled:on}).then(function(){ COUNTRIES=null; return refreshCountries() }).then(function(){ render() }) } });
  $$("[data-cdefault]").forEach(function(b){ b.onclick=async function(){ if(!(await admAsk(GX("cMakeDefaultConfirm")))) return; set(b.dataset.cdefault,{is_default:true,enabled:true}) } });
  $$("[data-csave]").forEach(function(b){ b.onclick=function(){
    var code=b.dataset.csave, p={}, list=function(v){ return String(v||"").split(/[,،\s]+/).map(function(x){ return x.trim() }).filter(Boolean) };
    $$('[data-cf$=":'+code+'"]').forEach(function(i){ var k=i.dataset.cf.split(":")[0]; p[k]= k==="currencies"?list(i.value).map(function(x){ return x.toUpperCase() }) : k==="tz"?list(i.value) : k==="sort_order"?parseInt(i.value,10)||100 : i.value });
    p.languages=$$('[data-clang$=":'+code+'"]').filter(function(i){ return i.checked }).map(function(i){ return i.dataset.clang.split(":")[0] });
    var rates={}; $$('[data-crate$=":'+code+'"]').forEach(function(i){ var v=parseFloat(i.value); if(v>0) rates[i.dataset.crate.split(":")[0]]=v }); p.rates=rates;
    if(code!=="SY"){ var cc=byCode(code)||{}; p.types=cTypeKeys(cc).filter(function(k){ var on=$('[data-cty="on:'+code+':'+k+'"]'); return on&&on.checked }).map(function(k){ var g=function(f){ var el=$('[data-cty="'+f+':'+code+':'+k+'"]'); return el?el.value.trim():"" }, old=(cc.types||[]).filter(function(x){ return x.code===k })[0]||{}, b=D_TYPES_SY[k]||[old.ar||k,old.en||k];
      var r={code:k, ar:g("ar")||b[0], en:g("en")||b[1], fr:g("fr")||""}; if(old.de) r.de=old.de; if(old.sec) r.sec=old.sec; return r }) }   // keeps each type's German name and section
    set(code,p);
    // verify-channel overrides live in site_content.extras (a different table than `countries` above), so
    // they go through bk_admin_set_content scoped to this one country, not bk_admin_country_set
    var vpatch={}; $$('[data-vf$=":'+code+'"]').forEach(function(i){ vpatch[i.dataset.vf.split(":")[0]]=i.checked });
    if(Object.keys(vpatch).length) rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:vpatch},p_country:code}).catch(function(){}) } });
  var deedPatch=function(code,dcode){ var p={}; $$('[data-cd$=":'+code+':'+dcode+'"]').forEach(function(i){ var k=i.dataset.cd.split(":")[0]; p[k]= i.type==="checkbox"?i.checked : k==="sort_order"?parseInt(i.value,10)||100 : i.value }); return p };
  $$("[data-cdsave]").forEach(function(b){ b.onclick=function(){ var a=b.dataset.cdsave.split(":");
    DB.rpc("bk_admin_deed_save",{p_token:ADM.token,p_country:a[0],p_code:a[1],p_patch:deedPatch(a[0],a[1])}).then(function(r){ if(r.error) return msg(r.error.message,true); msg(GX("saved")); reload() }) } });
  $$("[data-cdadd]").forEach(function(b){ b.onclick=function(){ var code=b.dataset.cdadd, p={};
    $$('[data-cdnew$=":'+code+'"]').forEach(function(i){ var k=i.dataset.cdnew.split(":")[0]; p[k]= i.type==="checkbox"?i.checked : k==="sort_order"?parseInt(i.value,10)||100 : i.value.trim() });
    var dc=String(p.code||"").toLowerCase().replace(/[^a-z0-9_]+/g,"_"); if(!dc||!p.ar) return; delete p.code;
    DB.rpc("bk_admin_deed_save",{p_token:ADM.token,p_country:code,p_code:dc,p_patch:p}).then(function(r){ if(r.error) return msg(r.error.message,true); msg(GX("saved")); reload() }) } });
}

/* ── Contacts notebook + marketing/notification campaigns (WhatsApp, Telegram, Email). ──
   Sub-pages inside one tab (ADM.cpgView): contacts | campaigns | automation. Country-scoped like every
   other PER_COUNTRY_TABS page (admScope()/rpcScoped()); geography picker only offers a structured
   governorate/area when the row's country matches the site's currently-loaded D.GEO (COUNTRY) — other
   countries fall back to the free-text city field, a deliberate v1 limit (see the plan file). */
var CPG_T={
  title:{ar:"جهات الاتصال والحملات",en:"Contacts & Campaigns"},
  tabContacts:{ar:"جهات الاتصال",en:"Contacts"}, tabCampaigns:{ar:"الحملات",en:"Campaigns"}, tabAuto:{ar:"التنبيه التلقائي",en:"Automation"},
  add:{ar:"+ إضافة جهة اتصال",en:"+ Add contact"}, importBtn:{ar:"استيراد CSV",en:"Import CSV"},
  name:{ar:"الاسم",en:"Name"}, phone:{ar:"الهاتف",en:"Phone"}, email:{ar:"الإيميل",en:"Email"}, city:{ar:"المدينة",en:"City"},
  source:{ar:"المصدر",en:"Source"}, src_member:{ar:"عضو مسجّل",en:"Member"}, src_manual:{ar:"يدوي",en:"Manual"}, src_import:{ar:"مستورد",en:"Imported"},
  tags:{ar:"الوسوم",en:"Tags"}, notes:{ar:"ملاحظات",en:"Notes"}, country:{ar:"الدولة",en:"Country"},
  gov:{ar:"المحافظة",en:"Governorate"}, area:{ar:"المنطقة",en:"Area"}, cityFreeText:{ar:"اسم المدينة (نص حر)",en:"City (free text)"}, wholeCountry:{ar:"— كل الدولة —",en:"— Whole country —"},
  consent:{ar:"الاشتراك",en:"Consent"}, pending:{ar:"لم يُحدَّد",en:"Pending"}, subscribed:{ar:"مشترك",en:"Subscribed"}, unsubscribed:{ar:"ملغى",en:"Unsubscribed"},
  wa:{ar:"واتساب",en:"WhatsApp"}, tg:{ar:"تيليغرام",en:"Telegram"}, chEmail:{ar:"إيميل",en:"Email"},
  tgLink:{ar:"رابط ربط تيليغرام",en:"Telegram link"}, tgLinked:{ar:"تيليغرام مربوط ✓",en:"Telegram linked ✓"}, tgCopy:{ar:"نسخ رابط تيليغرام",en:"Copy Telegram link"}, tgCopied:{ar:"تم النسخ ✓",en:"Copied ✓"},
  noContacts:{ar:"لا توجد جهات اتصال بعد.",en:"No contacts yet."}, searchPH:{ar:"ابحث بالاسم أو الهاتف أو الإيميل",en:"Search name, phone or email"},
  allConsent:{ar:"كل حالات الاشتراك",en:"All consent"}, allSource:{ar:"كل المصادر",en:"All sources"},
  save:{ar:"حفظ",en:"Save"}, cancel:{ar:"إلغاء",en:"Cancel"}, del:{ar:"حذف",en:"Delete"}, edit:{ar:"تعديل",en:"Edit"},
  delConfirm:{ar:"حذف جهة الاتصال هذه؟",en:"Delete this contact?"}, needPhoneOrEmail:{ar:"أدخل هاتفاً أو إيميلاً على الأقل",en:"Enter a phone or email"},
  importTitle:{ar:"استيراد جهات اتصال",en:"Import contacts"}, importHint:{ar:"الصق بيانات CSV بالأعمدة: phone,email,name,city_text (سطر أول اختياري بعناوين الأعمدة)",en:"Paste CSV with columns: phone,email,name,city_text (header row optional)"},
  importAssume:{ar:"لدي موافقة مسبقة على مراسلة هذه القائمة",en:"I already have consent to message this list"},
  importGo:{ar:"استيراد",en:"Import"}, importDone:{ar:"تم: {n} مُضافة، {s} متجاهَلة",en:"Done: {n} added, {s} skipped"},
  campNew:{ar:"+ حملة جديدة",en:"+ New campaign"}, campTitle:{ar:"عنوان الحملة",en:"Campaign title"}, campChannels:{ar:"القنوات",en:"Channels"},
  campSubject:{ar:"عنوان الإيميل",en:"Email subject"}, campBodyAr:{ar:"النص (عربي)",en:"Body (Arabic)"}, campBodyEn:{ar:"النص (إنكليزي)",en:"Body (English)"},
  campConsentReq:{ar:"إرسال للمشتركين فقط (موصى به)",en:"Send only to consented contacts (recommended)"},
  campAudience:{ar:"عدد المستلمين المتوقَّع",en:"Expected recipients"}, campTest:{ar:"إرسال تجريبي لي",en:"Send test to me"},
  campSend:{ar:"إرسال الآن",en:"Send now"}, campSendConfirm:{ar:"سيتم الإرسال فعلياً الآن لكل المستلمين المطابقين. متابعة؟",en:"This sends for real to every matching recipient now. Continue?"},
  campStatus:{ar:"الحالة",en:"Status"}, st_draft:{ar:"مسودة",en:"Draft"}, st_sending:{ar:"جارٍ الإرسال",en:"Sending"}, st_sent:{ar:"أُرسلت",en:"Sent"}, st_failed:{ar:"فشل جزئي",en:"Partial failure"}, st_scheduled:{ar:"مجدولة",en:"Scheduled"},
  campStats:{ar:"الإحصاءات",en:"Stats"}, noCampaigns:{ar:"لا توجد حملات بعد.",en:"No campaigns yet."}, notEditable:{ar:"لا يمكن تعديل حملة أُرسلت",en:"A sent campaign can't be edited"},
  autoTitle:{ar:"تنبيه تلقائي عند نشر إعلان جديد",en:"Automatic alert when a new listing goes live"},
  autoHint:{ar:"عند التفعيل، يصل تنبيه تلقائي لكل جهة اتصال مشتركة تغطي منطقة الإعلان الجديد (دولة كاملة، محافظة، أو مدينة محددة حسب ما اختاره كل جهة اتصال).",en:"When on, every subscribed contact whose own coverage includes the new listing's location gets an automatic alert (whole country, a governorate, or a specific city, per contact)."},
  autoOn:{ar:"تفعيل التنبيه التلقائي",en:"Enable automatic alert"},
  waSyriaHint:{ar:"تنبيه: واتساب في سوريا يشارك نفس الرقم المستخدم لإرسال رموز التحقق (WAHA). إرسال حملات كثيرة قد يعرّض ذلك الرقم للحظر ويعطّل رموز التحقق أيضاً.",en:"Note: WhatsApp in Syria shares the same number used for OTP codes (WAHA). Heavy campaign volume risks that number being banned, which would break OTP delivery too."},
  audLoading:{ar:"جارٍ الحساب…",en:"Calculating…"},
};
function cpgT(k){ var o=CPG_T[k]||{}; return o[L]||o.en||o.ar||k }
function cpgConsentChip(v){ var m={subscribed:["st-live","subscribed"],unsubscribed:["st-removed","unsubscribed"],pending:["st-pending","pending"]}[v]||["st-pending","pending"]; return '<span class="st '+m[0]+'">'+cpgT(m[1])+'</span>' }
function cpgGeoSelects(countryCode, govId, areaId, cityText, hideFreeText){
  var sameCountry = countryCode===COUNTRY && D.GEO;
  if(!sameCountry) return hideFreeText ? '' : '<div class="fl"><label>'+cpgT("cityFreeText")+'</label><input data-cpgf="city_text" value="'+escOnce(cityText||"")+'" data-allow-autofill></div>';
  var govName=null; Object.keys(GEO_META.govId||{}).forEach(function(n){ if(GEO_META.govId[n]===govId) govName=n });
  var govOpts='<option value="">'+cpgT("wholeCountry")+'</option>'+Object.keys(D.GEO).map(function(n){ return '<option value="'+GEO_META.govId[n]+'"'+(GEO_META.govId[n]===govId?' selected':'')+'>'+esc(n)+'</option>' }).join("");
  var areaOpts='<option value="">—</option>'+(govName?(D.GEO[govName]||[]).map(function(a){ var aid=GEO_META.areaId[govName+"/"+a]; return '<option value="'+aid+'"'+(aid===areaId?' selected':'')+'>'+esc(a)+'</option>' }).join(""):"");
  return '<div class="fl"><label>'+cpgT("gov")+'</label><select data-cpgf="governorate_id">'+govOpts+'</select></div>'+
         '<div class="fl"><label>'+cpgT("area")+'</label><select data-cpgf="area_id"'+(govName?'':' disabled')+'>'+areaOpts+'</select></div>';
}
function cpgContactRow(c, editing){
  var chips=[c.phone?'<span class="chip ltr">'+esc(c.phone)+'</span>':'', c.email?'<span class="chip">'+esc(c.email)+'</span>':''].filter(Boolean).join("");
  var place=[c.governorate_id?(function(){ var n=null; Object.keys(GEO_META.govId||{}).forEach(function(k){ if(GEO_META.govId[k]===c.governorate_id) n=k }); return n })():null, c.city_text].filter(Boolean).join(" · ");
  var card='<div class="agcard2"><div class="agc-id"><b>'+esc(c.name||"—")+'</b><small>'+chips+(place?' · '+esc(place):'')+' · '+cpgT("src_"+c.source)+'</small></div>'+
    '<div class="agc-meta agc-ch">'+[["wa",c.wa_consent],["tg",c.tg_consent],["chEmail",c.email_consent]].map(function(p){ return '<span class="agc-chp">'+cpgT(p[0])+' '+cpgConsentChip(p[1])+'</span>' }).join("")+'</div>'+
    '<div class="agc-acts"><button type="button" class="ab ok" data-cdm="'+c.id+'" data-name="'+esc(c.name||c.phone||"")+'">'+GX("dmBtn")+'</button><button type="button" class="ab" data-cpgedit="'+c.id+'">'+(editing?cpgT("cancel"):cpgT("edit"))+'</button><button type="button" class="ab bad" data-cpgdel="'+c.id+'">'+cpgT("del")+'</button></div></div>';
  if(!editing) return card;
  var tgLink=SX("intake_bot","")?("https://t.me/"+encodeURIComponent(SX("intake_bot",""))+"?start=n"+String(c.id).replace(/-/g,"")):"";
  return card+'<div class="tmedit"><div class="row3x"><div class="fl"><label>'+cpgT("name")+'</label><input data-cpgf="name" value="'+escOnce(c.name||"")+'" data-allow-autofill></div>'+
    '<div class="fl"><label>'+cpgT("phone")+'</label><input data-cpgf="phone" class="ltr" value="'+escOnce(c.phone||"")+'" data-allow-autofill></div>'+
    '<div class="fl"><label>'+cpgT("email")+'</label><input data-cpgf="email" class="ltr" value="'+escOnce(c.email||"")+'" data-allow-autofill></div></div>'+
    '<div class="row3x">'+cpgGeoSelects(c.country_code, c.governorate_id, c.area_id, c.city_text)+'</div>'+
    '<div class="fl"><label>'+cpgT("tags")+'</label><input data-cpgf="tags" value="'+escOnce((c.tags||[]).join(", "))+'" placeholder="vip, newspaper" data-allow-autofill></div>'+
    '<div class="row3x">'+["wa_consent","tg_consent","email_consent"].map(function(k,i){ var lbl=[cpgT("wa"),cpgT("tg"),cpgT("chEmail")][i];
      return '<div class="fl"><label>'+lbl+' · '+cpgT("consent")+'</label><select data-cpgf="'+k+'">'+["pending","subscribed","unsubscribed"].map(function(v){ return '<option value="'+v+'"'+(c[k]===v?' selected':'')+'>'+cpgT(v)+'</option>' }).join("")+'</select></div>' }).join("")+'</div>'+
    '<div class="fl"><label>'+cpgT("notes")+'</label><input data-cpgf="notes" value="'+escOnce(c.notes||"")+'" data-allow-autofill></div>'+
    (tgLink?'<div class="hintx" style="margin:6px 0"><b class="ltr" id="cpgTgLink" data-link="'+esc(tgLink)+'" style="user-select:all">'+esc(tgLink)+'</b> <button type="button" class="ab" id="cpgTgCopy">'+cpgT("tgCopy")+'</button></div>':'')+
    '<div class="xactions"><button class="ab ok" data-cpgsave="'+c.id+'">'+cpgT("save")+'</button><span class="xmsg" id="cpgMsg-'+c.id+'"></span></div></div>';
}
function cpgContactsBody(){
  var list=ADM.cpgContacts;
  if(list==null) return '<div class="done2"><b>'+t("loading")+'</b></div>';
  var f=ADM.cpgFilters||{};
  var toolbar='<div class="rtop" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">'+
    '<input id="cpgQ" dir="auto" placeholder="'+cpgT("searchPH")+'" class="asearch" value="'+escOnce(f.q||"")+'" style="flex:1;min-width:200px;width:auto">'+
    '<select id="cpgConsentPick" class="lvlpick"><option value="">'+cpgT("allConsent")+'</option>'+["subscribed","pending","unsubscribed"].map(function(v){ return '<option value="'+v+'"'+(f.consent===v?' selected':'')+'>'+cpgT(v)+'</option>' }).join("")+'</select>'+
    '<select id="cpgSourcePick" class="lvlpick"><option value="">'+cpgT("allSource")+'</option>'+["member","manual","import"].map(function(v){ return '<option value="'+v+'"'+(f.source===v?' selected':'')+'>'+cpgT("src_"+v)+'</option>' }).join("")+'</select>'+
    '<span class="n" style="font-size:13px;color:var(--grey)"><span class="ltr">'+list.length+'</span></span>'+
    '<button type="button" class="ab ok" id="cpgAddBtn">'+cpgT("add")+'</button><button type="button" class="ab" id="cpgImportBtn">'+cpgT("importBtn")+'</button></div>';
  var addForm = ADM.cpgEditContact==="new" ? cpgContactRow({id:"new",source:"manual",country_code:COUNTRY,wa_consent:"pending",tg_consent:"pending",email_consent:"pending",tags:[]}, true) : "";
  var importModal = ADM.cpgImportOpen ? '<div class="blk" style="margin:14px 0"><h3>'+cpgT("importTitle")+'</h3><div class="in">'+
    '<div class="hintx" style="margin-bottom:8px">'+cpgT("importHint")+'</div><textarea id="cpgImportText" rows="6" style="width:100%;font-family:monospace" placeholder="phone,email,name,city_text"></textarea>'+
    '<label class="xcheck" style="margin-top:8px"><input type="checkbox" id="cpgImportAssume"><span>'+cpgT("importAssume")+'</span></label>'+
    '<div class="xactions"><button class="ab ok" id="cpgImportGo">'+cpgT("importGo")+'</button><button class="ab" id="cpgImportCancel">'+cpgT("cancel")+'</button><span class="xmsg" id="cpgImportMsg"></span></div></div></div>' : "";
  var rows = !list.length ? '<div class="adashempty">'+cpgT("noContacts")+'</div>' : '<div class="elist">'+list.slice(0,admShown("cpgc")).map(function(c){ return cpgContactRow(c, ADM.cpgEditContact===c.id) }).join("")+'</div>'+admMoreBtn(list.length,admShown("cpgc"),"cpgc");
  return toolbar+addForm+importModal+rows;
}
function cpgCampaignRow(c, editing){
  var stMap={draft:"st-pending",scheduled:"st-pending",sending:"st-pending",sent:"st-live",failed:"st-expired"};
  var card='<div class="agcard2"><div class="agc-id"><b>'+esc(c.title)+'</b><small>'+(c.channels||[]).map(function(ch){ return cpgT(ch==="whatsapp"?"wa":ch==="telegram"?"tg":"chEmail") }).join("، ")+' · '+when(c.created_at)+'</small></div>'+
    '<div class="agc-meta"><span class="st '+(stMap[c.status]||"st-pending")+'">'+cpgT("st_"+c.status)+'</span>'+(c.sent_count||c.failed_count?' <small class="ltrnum">✓'+(c.sent_count||0)+' · ✗'+(c.failed_count||0)+'</small>':'')+'</div>'+
    '<div class="agc-acts">'+(c.status==="draft"||c.status==="scheduled"?'<button type="button" class="ab" data-cpgcedit="'+c.id+'">'+(editing?cpgT("cancel"):cpgT("edit"))+'</button><button type="button" class="ab bad" data-cpgcdel="'+c.id+'">'+cpgT("del")+'</button>':'<button type="button" class="ab" data-cpgcstats="'+c.id+'">'+cpgT("campStats")+'</button>')+'</div></div>'+
    (ADM.cpgStats&&ADM.cpgStats[c.id]?'<div class="hintx" style="margin:4px 0 8px">'+cpgKeysTxt(ADM.cpgStats[c.id])+'</div>':"");
  if(!editing) return card;
  var aud=ADM.cpgAudience&&ADM.cpgAudience[c.id];
  return card+'<div class="tmedit"><div class="fl"><label>'+cpgT("campTitle")+'</label><input data-cpgcf="title" value="'+escOnce(c.title||"")+'" data-allow-autofill></div>'+
    '<div class="fl"><label>'+cpgT("campChannels")+'</label><div class="chkgrid">'+[["whatsapp","wa"],["telegram","tg"],["email","chEmail"]].map(function(p){ return '<label class="xcheck"><input type="checkbox" data-cpgch="'+p[0]+'"'+((c.channels||[]).indexOf(p[0])>-1?' checked':'')+'><span>'+cpgT(p[1])+'</span></label>' }).join("")+'</div></div>'+
    '<div class="fl"><label>'+cpgT("campSubject")+'</label><input data-cpgcf="subject" value="'+escOnce(c.subject||"")+'" data-allow-autofill></div>'+
    '<div class="row"><div class="fl"><label>'+cpgT("campBodyAr")+'</label><textarea data-cpgcf="body_ar" rows="3">'+escOnce(c.body_ar||"")+'</textarea></div><div class="fl"><label>'+cpgT("campBodyEn")+'</label><textarea data-cpgcf="body_en" rows="3">'+escOnce(c.body_en||"")+'</textarea></div></div>'+
    '<div class="row3x">'+cpgGeoSelects(c.country_code||COUNTRY, c.governorate_id, c.area_id, null, true)+'</div>'+
    '<label class="xcheck"><input type="checkbox" id="cpgConsentReq"'+(c.consent_required!==false?' checked':'')+'><span>'+cpgT("campConsentReq")+'</span></label>'+
    (String(c.country_code||"SY")==="SY"&&(c.channels||[]).indexOf("whatsapp")>-1?'<div class="hintx" style="margin-top:6px;color:var(--danger)">'+cpgT("waSyriaHint")+'</div>':'')+
    '<div class="xactions"><button class="ab ok" data-cpgcsave="'+c.id+'">'+cpgT("save")+'</button>'+
    (c.id==="new"?'<span class="hintx">'+aaL({ar:"احفظ المسودة أولاً، ثم تظهر أزرار عدد المستلمين والتجربة والإرسال.",en:"Save the draft first; recipients, test and send appear after that.",de:"Erst speichern; danach erscheinen Empfänger, Test und Senden."})+'</span>':
    '<button type="button" class="ab" data-cpgcaudience="'+c.id+'">'+cpgT("campAudience")+(aud?": "+cpgKeysTxt(aud):"")+'</button>'+
    '<button type="button" class="ab" data-cpgctest="'+c.id+'">'+cpgT("campTest")+'</button>'+
    '<button type="button" class="ab bad" data-cpgcsend="'+c.id+'">'+cpgT("campSend")+'</button>')+
    '<span class="xmsg" id="cpgcMsg-'+c.id+'"></span></div></div>';
}
// readable channel / status names instead of raw keys
function cpgKeysTxt(o){ var lab={whatsapp:cpgT("wa"),telegram:cpgT("tg"),email:cpgT("chEmail"),total:aaL({ar:"المجموع",en:"Total",de:"Gesamt"}),sent:aaL({ar:"أُرسلت",en:"Sent",de:"Gesendet"}),failed:aaL({ar:"فشلت",en:"Failed",de:"Fehlgeschlagen"}),queued:aaL({ar:"بالانتظار",en:"Queued",de:"Wartend"}),pending:aaL({ar:"بالانتظار",en:"Pending",de:"Wartend"}),skipped:aaL({ar:"تُخطّيت",en:"Skipped",de:"Übersprungen"})};
  return Object.keys(o||{}).map(function(k){ return (lab[k]||k)+' <b class="ltr">'+esc(String(o[k]))+'</b>' }).join(" · ")||"0" }
function cpgCollect(root){ var p={};
  $$("[data-cpgcf]", root).forEach(function(i){ p[i.dataset.cpgcf]=i.value });
  p.channels=$$("[data-cpgch]", root).filter(function(i){ return i.checked }).map(function(i){ return i.dataset.cpgch });
  p.governorate_id=(function(){ var s=$('[data-cpgf="governorate_id"]',root); return s&&s.value?parseInt(s.value,10):null })();
  p.area_id=(function(){ var s=$('[data-cpgf="area_id"]',root); return s&&s.value?parseInt(s.value,10):null })();
  p.consent_required=!!($("#cpgConsentReq",root)||{}).checked; p.country_code=admScope()||COUNTRY; return p }
function cpgCheck(p){ if(!String(p.title||"").trim()) return aaL({ar:"اكتب عنواناً للحملة.",en:"Give the campaign a title.",de:"Titel eingeben."});
  if(!p.channels.length) return aaL({ar:"اختر قناة واحدة على الأقل.",en:"Choose at least one channel.",de:"Mindestens einen Kanal wählen."});
  if(!String(p.body_ar||"").trim() && !String(p.body_en||"").trim()) return aaL({ar:"اكتب نص الرسالة.",en:"Write the message.",de:"Nachricht eingeben."}); return "" }
async function cpgSaveNow(id,p){ p=Object.assign({},p); if(id!=="new") delete p.country_code; else if(!p.country_code||p.country_code==="ALL") p.country_code=COUNTRY||"SY";   // an existing campaign keeps its country
  var r=await DB.rpc("bk_admin_campaign_save",{p_token:ADM.token,p_id:id==="new"?null:id,p_patch:p}); if(r&&r.error) throw r.error; if(r&&r.data&&r.data.error) throw new Error(r.data.error); return (r&&r.data)||{} }
function cpgCampaignsBody(){
  var list=ADM.cpgCampaigns;
  if(list==null) return '<div class="done2"><b>'+t("loading")+'</b></div>';
  // one-to-one automatic messages (wanted matches, inquiry replies) are stored as campaigns too; they are not broadcasts
  var isDirect=function(c){ return /^direct:/i.test(c.title||"") }, nDirect=list.filter(isDirect).length;
  list=list.filter(function(c){ return ADM.cpgShowDirect ? isDirect(c) : !isDirect(c) });
  var dirBtn=nDirect?'<button type="button" class="ab" id="cpgDirTgl">'+(ADM.cpgShowDirect?aaL({ar:"عرض الحملات",en:"Show campaigns",de:"Kampagnen zeigen"}):aaL({ar:"الرسائل الفردية التلقائية",en:"Automatic one-to-one messages",de:"Automatische Einzelnachrichten"})+' <span class="ltr">('+nDirect+')</span>')+'</button>':'';
  var addForm = ADM.cpgEditCampaign==="new" ? cpgCampaignRow({id:"new",title:"",channels:[],country_code:COUNTRY,consent_required:true,status:"draft"}, true) : "";
  var rows = !list.length ? '<div class="adashempty">'+cpgT("noCampaigns")+'</div>' : '<div class="elist">'+list.map(function(c){ return cpgCampaignRow(c, ADM.cpgEditCampaign===c.id) }).join("")+'</div>';
  return '<div class="rtop" style="margin-bottom:10px;display:flex;gap:8px;flex-wrap:wrap">'+(ADM.cpgShowDirect?'':'<button type="button" class="ab ok" id="cpgAddCampBtn">'+cpgT("campNew")+'</button>')+dirBtn+'</div>'+(ADM.cpgShowDirect?'':addForm)+rows;
}
function cpgAutomationBody(){
  var cur=(ADM.countries||[]).filter(function(c){ return c.code===COUNTRY })[0]||{}; var cfg=cur.campaign_cfg||{};
  return '<div class="blk"><h3>'+cpgT("autoTitle")+'</h3><div class="in"><div class="hintx" style="margin-bottom:10px">'+cpgT("autoHint")+'</div>'+
    '<label class="xcheck"><input type="checkbox" id="cpgAutoOn"'+(cfg.auto_notify_new_listing_on==="true"||cfg.auto_notify_new_listing_on===true?' checked':'')+'><span>'+cpgT("autoOn")+'</span></label>'+
    '<div class="chkgrid" style="margin-top:8px">'+[["auto_notify_ch_telegram","tg"],["auto_notify_ch_whatsapp","wa"],["auto_notify_ch_email","chEmail"]].map(function(p){ var on=cfg[p[0]]!=="false"&&cfg[p[0]]!==false; return '<label class="xcheck"><input type="checkbox" data-cpgautoch="'+p[0]+'"'+(on?' checked':'')+'><span>'+cpgT(p[1])+'</span></label>' }).join("")+'</div>'+
    (COUNTRY==="SY"?'<div class="hintx" style="margin-top:10px;color:var(--danger)">'+cpgT("waSyriaHint")+'</div>':'')+
    '<div class="xactions"><button class="ab ok" id="cpgAutoSave">'+cpgT("save")+'</button><span class="xmsg" id="cpgAutoMsg"></span></div></div></div>';
}
function adminCampaignsBody(){
  var view=ADM.cpgView||"contacts";
  var segs=[["contacts","tabContacts"],["campaigns","tabCampaigns"],["automation","tabAuto"]].map(function(s){ return '<button type="button" class="ab'+(view===s[0]?' ok':'')+'" data-cpgview="'+s[0]+'">'+cpgT(s[1])+'</button>' }).join(" ");
  var body = view==="contacts" ? cpgContactsBody() : view==="campaigns" ? cpgCampaignsBody() : cpgAutomationBody();
  return '<div class="rtop" style="margin-bottom:14px">'+segs+'</div>'+body;
}
function cpgParseCsv(text){
  var lines=text.split(/\r?\n/).map(function(l){ return l.trim() }).filter(Boolean);
  if(!lines.length) return [];
  var head=lines[0].toLowerCase().split(",").map(function(h){ return h.trim() });
  var known=["phone","email","name","city_text","tags"];
  var startAt = known.indexOf(head[0])>-1 ? 1 : 0;
  var cols = startAt===1 ? head : known.slice(0, lines[0].split(",").length);
  return lines.slice(startAt).map(function(line){ var vals=line.split(","); var row={}; cols.forEach(function(c,i){ if(c==="tags") row.tags=(vals[i]||"").split(/[;|]/).map(function(x){return x.trim()}).filter(Boolean); else row[c]=(vals[i]||"").trim() }); return row });
}
function wireAdminCampaigns(){
  if(ADM.tab!=="campaigns") return;
  if(!ADM.countries){ DB.rpc("bk_admin_countries",{p_token:ADM.token}).then(function(r){ if(r&&r.data) ADM.countries=r.data; render() }); return }
  var view=ADM.cpgView||"contacts";
  if(view==="contacts" && ADM.cpgContacts==null){ var f=ADM.cpgFilters||{};
    rpcScoped("bk_admin_contacts",{p_token:ADM.token,p_country:admScope(),p_q:f.q||null,p_consent:f.consent||null,p_source:f.source||null}).then(function(r){ ADM.cpgContacts=r||[]; render() }); return }
  if(view==="campaigns" && ADM.cpgCampaigns==null){ rpcScoped("bk_admin_campaigns",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.cpgCampaigns=r||[]; render() }); return }
  $$("[data-cpgview]").forEach(function(b){ b.onclick=function(){ ADM.cpgView=b.dataset.cpgview; render() } });
  // contacts
  if($("#cpgQ")){ var cpgQEl=$("#cpgQ");
    if(ADM._cpgQFocused){ cpgQEl.focus(); cpgQEl.setSelectionRange(cpgQEl.value.length,cpgQEl.value.length) }
    cpgQEl.onfocus=function(){ ADM._cpgQFocused=true }; cpgQEl.onblur=function(){ ADM._cpgQFocused=false };
    cpgQEl.oninput=function(){ clearTimeout(ADM._cpgQT); var v=this.value; ADM._cpgQT=setTimeout(function(){ ADM.cpgFilters=Object.assign({},ADM.cpgFilters,{q:v}); ADM.cpgContacts=null; render() },400) } }
  if($("#cpgConsentPick")) $("#cpgConsentPick").onchange=function(){ ADM.cpgFilters=Object.assign({},ADM.cpgFilters,{consent:this.value}); ADM.cpgContacts=null; render() };
  if($("#cpgSourcePick")) $("#cpgSourcePick").onchange=function(){ ADM.cpgFilters=Object.assign({},ADM.cpgFilters,{source:this.value}); ADM.cpgContacts=null; render() };
  if($("#cpgAddBtn")) $("#cpgAddBtn").onclick=function(){ ADM.cpgEditContact="new"; render() };
  if($("#cpgImportBtn")) $("#cpgImportBtn").onclick=function(){ ADM.cpgImportOpen=!ADM.cpgImportOpen; render() };
  if($("#cpgImportCancel")) $("#cpgImportCancel").onclick=function(){ ADM.cpgImportOpen=false; render() };
  if($("#cpgImportGo")) $("#cpgImportGo").onclick=function(){
    var rows=cpgParseCsv($("#cpgImportText").value||""); if(!rows.length) return;
    DB.rpc("bk_admin_contacts_import",{p_token:ADM.token,p_country:admScope()||COUNTRY,p_rows:rows,p_assume_consent:!!$("#cpgImportAssume").checked}).then(function(raw){
      var r=(raw&&raw.data)||{}; var m=$("#cpgImportMsg"); if(raw&&raw.error){ m.textContent=raw.error.message||String(raw.error); m.style.color="var(--danger)"; return } if(r.error){ m.textContent=r.error; m.style.color="var(--danger)"; return }
      m.textContent=cpgT("importDone").replace("{n}",r.inserted).replace("{s}",r.skipped); m.style.color="var(--ok)"; ADM.cpgContacts=null; setTimeout(function(){ ADM.cpgImportOpen=false; render() },1200) }) };
  $$("[data-cpgedit]").forEach(function(b){ b.onclick=function(){ var id=b.dataset.cpgedit; ADM.cpgEditContact=ADM.cpgEditContact===id?null:id; render() } });
  $$("[data-cpgdel]").forEach(function(b){ b.onclick=async function(){ if(!(await admAsk(cpgT("delConfirm")))) return; DB.rpc("bk_admin_contact_delete",{p_token:ADM.token,p_id:b.dataset.cpgdel}).then(function(){ ADM.cpgContacts=null; ADM.cpgEditContact=null; render() }) } });
  $$("[data-cpgsave]").forEach(function(b){ b.onclick=function(){
    var id=b.dataset.cpgsave, root=b.closest(".tmedit"), p={};
    $$("[data-cpgf]", root).forEach(function(i){ var k=i.dataset.cpgf; p[k]= k==="tags" ? i.value.split(",").map(function(x){return x.trim()}).filter(Boolean) : (k==="governorate_id"||k==="area_id") ? (i.value?parseInt(i.value,10):null) : i.value });
    DB.rpc("bk_admin_contact_save",{p_token:ADM.token,p_id:id==="new"?null:id,p_patch:p}).then(function(raw){
      var r=(raw&&raw.data)||{}; var m=$("#cpgMsg-"+id); if((raw&&raw.error)||r.error){ if(m){ m.textContent=cpgT("needPhoneOrEmail"); m.style.color="var(--danger)" } return }
      ADM.cpgContacts=null; ADM.cpgEditContact=null; render() }) } });
  if($("#cpgTgCopy")) $("#cpgTgCopy").onclick=function(){ var el=$("#cpgTgLink"); if(!el) return; navigator.clipboard&&navigator.clipboard.writeText(el.dataset.link).then(function(){ this.textContent=cpgT("tgCopied") }.bind(this)) };
  // campaigns
  if($("#cpgAddCampBtn")) $("#cpgAddCampBtn").onclick=function(){ ADM.cpgEditCampaign="new"; render() };
  $$("[data-cpgcedit]").forEach(function(b){ b.onclick=function(){ var id=b.dataset.cpgcedit; ADM.cpgEditCampaign=ADM.cpgEditCampaign===id?null:id; render() } });
  if($("#cpgDirTgl")) $("#cpgDirTgl").onclick=function(){ ADM.cpgShowDirect=!ADM.cpgShowDirect; ADM.cpgEditCampaign=null; render() };
  $$("[data-cpgcdel]").forEach(function(b){ b.onclick=async function(){ var id=b.dataset.cpgcdel, c=(ADM.cpgCampaigns||[]).filter(function(x){ return x.id===id })[0]||{};
    if(!(await admConfirm({title:aaL({ar:"حذف الحملة «{t}»؟",en:"Delete the campaign «{t}»?",de:"Kampagne «{t}» löschen?"}).replace("{t}",c.title||""),danger:true,ok:cpgT("del")}))) return;
    b.disabled=true; DB.rpc("bk_admin_campaign_delete",{p_token:ADM.token,p_id:id}).then(function(r){ if(r&&r.error) throw r.error; if(r&&r.data&&r.data.error) throw new Error(r.data.error); ADM.cpgCampaigns=null; ADM.cpgEditCampaign=null; render(); admToast(aaL({ar:"حُذفت الحملة",en:"Campaign deleted",de:"Kampagne gelöscht"})) })
      .catch(function(e){ b.disabled=false; admToast(e,"bad") }) } });
  $$("[data-cpgcstats]").forEach(function(b){ b.onclick=function(){ b.disabled=true; DB.rpc("bk_admin_campaign_stats",{p_token:ADM.token,p_id:b.dataset.cpgcstats}).then(function(raw){ if(raw&&raw.error) throw raw.error; ADM.cpgStats=Object.assign({},ADM.cpgStats); ADM.cpgStats[b.dataset.cpgcstats]=(raw&&raw.data)||{}; render() }).catch(function(e){ b.disabled=false; admToast(e,"bad") }) } });
  $$("[data-cpgcsave]").forEach(function(b){ b.onclick=async function(){ if(b.disabled) return;
    var id=b.dataset.cpgcsave, root=b.closest(".tmedit"), m=$("#cpgcMsg-"+id), p=cpgCollect(root), bad=cpgCheck(p);
    if(bad){ if(m){ m.textContent=bad; m.style.color="var(--danger)" } return }
    b.disabled=true; var txt=b.textContent; b.textContent=t("saving");
    try{ var sv=await cpgSaveNow(id,p); ADM.cpgCampaigns=null; ADM.cpgEditCampaign=(id==="new"&&sv&&sv.id)?sv.id:null; render(); admToast(aaL({ar:"حُفظت المسودة",en:"Draft saved",de:"Entwurf gespeichert"})) }
    catch(e){ b.disabled=false; b.textContent=txt; if(m){ m.textContent=admErrMsg(e); m.style.color="var(--danger)" } } } });
  // recipients / test / send all save what is on screen first, so they never act on an older version; none of them redraws the form
  $$("[data-cpgcaudience]").forEach(function(b){ b.onclick=async function(){ if(b.disabled) return; var id=b.dataset.cpgcaudience, root=b.closest(".tmedit"), m=$("#cpgcMsg-"+id);
    b.disabled=true; b.textContent=cpgT("audLoading");
    try{ if(can("campaigns.edit")) await cpgSaveNow(id,cpgCollect(root)); var raw=await DB.rpc("bk_admin_campaign_audience_count",{p_token:ADM.token,p_id:id}); if(raw&&raw.error) throw raw.error; var aud=(raw&&raw.data)||{};
      ADM.cpgAudience=Object.assign({},ADM.cpgAudience); ADM.cpgAudience[id]=aud; b.innerHTML=cpgT("campAudience")+": "+cpgKeysTxt(aud) }
    catch(e){ b.textContent=cpgT("campAudience"); if(m){ m.textContent=admErrMsg(e); m.style.color="var(--danger)" } } b.disabled=false } });
  $$("[data-cpgctest]").forEach(function(b){ b.onclick=async function(){ if(b.disabled) return; var id=b.dataset.cpgctest, root=b.closest(".tmedit"), m=$("#cpgcMsg-"+id), p=cpgCollect(root), bad=cpgCheck(p);
    if(bad){ if(m){ m.textContent=bad; m.style.color="var(--danger)" } return }
    b.disabled=true;
    try{ await cpgSaveNow(id,p); var raw=await DB.rpc("bk_admin_campaign_send",{p_token:ADM.token,p_id:id,p_test:true}); var r=(raw&&raw.data)||{}; if(raw&&raw.error) throw raw.error; if(r.error) throw new Error(r.error);
      if(m){ m.textContent="✓ "+aaL({ar:"أُرسلت التجربة ({n})",en:"Test sent ({n})",de:"Test gesendet ({n})"}).replace("{n}",r.queued||0); m.style.color="var(--ok)" } intakeAdmin("tick").catch(function(){}) }
    catch(e){ if(m){ m.textContent=admErrMsg(e); m.style.color="var(--danger)" } } b.disabled=false } });
  $$("[data-cpgcsend]").forEach(function(b){ b.onclick=async function(){ if(b.disabled) return; var id=b.dataset.cpgcsend, root=b.closest(".tmedit"), m=$("#cpgcMsg-"+id), p=cpgCollect(root), bad=cpgCheck(p);
    if(bad){ if(m){ m.textContent=bad; m.style.color="var(--danger)" } return }
    var txt=b.textContent; b.disabled=true; b.textContent=t("saving");
    try{
      await cpgSaveNow(id,p);
      var raw=await DB.rpc("bk_admin_campaign_audience_count",{p_token:ADM.token,p_id:id}); if(raw&&raw.error) throw raw.error;
      var aud=(raw&&raw.data)||{}, total=Object.keys(aud).reduce(function(n,k){ return n+(+aud[k]||0) },0);
      b.disabled=false; b.textContent=txt;
      if(!total){ if(m){ m.textContent=aaL({ar:"لا يوجد مستلمون بهذه الشروط (القناة / المنطقة / الموافقة).",en:"No recipients match (channel / area / consent).",de:"Keine Empfänger."}); m.style.color="var(--danger)" } return }
      var body=String(p.body_ar||p.body_en||"");
      var yes=await admConfirm({title:aaL({ar:"إرسال «{t}» الآن؟",en:"Send «{t}» now?",de:"«{t}» jetzt senden?"}).replace("{t}",p.title), danger:true, ok:cpgT("campSend"), typed:String(total),
        html:'<div>'+aaL({ar:"المستلمون",en:"Recipients",de:"Empfänger"})+': '+cpgKeysTxt(aud)+' · '+aaL({ar:"المجموع",en:"Total",de:"Gesamt"})+' <b class="ltr">'+total+'</b></div>'+
          '<div style="margin-top:10px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--page);white-space:pre-wrap;max-height:220px;overflow:auto" dir="auto">'+esc(body)+'</div>'+
          (String(p.country_code||"SY")==="SY"&&p.channels.indexOf("whatsapp")>-1?'<div class="hintx" style="color:var(--danger)">'+cpgT("waSyriaHint")+'</div>':'')});
      if(!yes) return;
      b.disabled=true; b.textContent=cpgT("campSend")+"…";
      var sr=await DB.rpc("bk_admin_campaign_send",{p_token:ADM.token,p_id:id,p_test:false}); var r=(sr&&sr.data)||{}; if(sr&&sr.error) throw sr.error; if(r.error) throw new Error(r.error);
      ADM.cpgCampaigns=null; ADM.cpgEditCampaign=null; render(); intakeAdmin("tick").catch(function(){});
      var nq=r.queued||total; admToast(L==="ar"?"بدأ الإرسال إلى "+arCount(nq,["مستلم","مستلمَين","مستلمين","مستلماً"]):aaL({ar:"",en:"Sending to {n} recipients",de:"Senden an {n} Empfänger"}).replace("{n}",nq));
    }catch(e){ b.disabled=false; b.textContent=txt; if(m){ m.textContent=e&&e.message==="already_sent"?aaL({ar:"هذه الحملة أُرسلت من قبل.",en:"This campaign was already sent.",de:"Bereits gesendet."}):admErrMsg(e); m.style.color="var(--danger)" } } } });
  // automation
  if($("#cpgAutoSave")) $("#cpgAutoSave").onclick=function(){
    var patch={auto_notify_new_listing_on:!!$("#cpgAutoOn").checked};
    $$("[data-cpgautoch]").forEach(function(i){ patch[i.dataset.cpgautoch]=!!i.checked });
    DB.rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:patch},p_country:admScope()||COUNTRY}).then(function(r){
      var m=$("#cpgAutoMsg"); if(r.error){ m.textContent=r.error.message||r.error; m.style.color="var(--danger)"; return }
      m.textContent=t("saved"); m.style.color="var(--ok)"; ADM.countries=null; DB.rpc("bk_admin_countries",{p_token:ADM.token}).then(function(rr){ if(rr&&rr.data) ADM.countries=rr.data; render() }) }) };
}

/* ── Message intake page: connections, settings, drafts, log. Data: bk_admin_intake; actions through the bk-intake Edge Function. ── */
var IK_STATUS={collecting:"ik_collecting",reading:"ik_reading",ready:"ik_ready",needs_info:"ik_needs_info",review:"ik_review",held:"ik_held",published:"ik_published",cancelled:"ik_cancelled",failed:"ik_failed"};
var IK_PILL={collecting:"pending",reading:"pending",ready:"live",needs_info:"pending",review:"expired",held:"pending",published:"live",cancelled:"expired",failed:"expired"};
function ikPill(st){ return '<span class="st st-'+(IK_PILL[st]||"pending")+'">'+GX(IK_STATUS[st]||st)+'</span>' }
function ikSrc(x){ return x.source==="telegram"?"Telegram":x.source==="whatsapp"?"WhatsApp":GX("ik_web") }
async function intakeAdmin(action, extra){
  var r=await fetch(CONFIG.supabaseUrl+"/functions/v1/bk-intake/admin",{method:"POST",headers:{"Content-Type":"application/json","apikey":CONFIG.supabaseKey,"Authorization":"Bearer "+CONFIG.supabaseKey},
    body:JSON.stringify(Object.assign({token:ADM.token,action:action},extra||{}))});
  var j=null; try{ j=await r.json() }catch(e){ j={} }
  if(!r.ok||(j&&j.error)) throw new Error((j&&(j.detail&&j.detail.error||j.error))||("intake "+r.status));
  return j }
function ikFieldsForm(x){
  var f=x.fields||{}; var v=function(k){ return f[k]==null?"":escOnce(String(f[k])) };
  var inp=function(k,lbl,type,wide){ return '<div class="fl'+(wide?' wide':'')+'"><label>'+lbl+'</label><input data-ikf="'+k+'" type="'+(type||"text")+'" value="'+v(k)+'" data-allow-autofill></div>' };
  var sel=function(k,lbl,opts){ return '<div class="fl"><label>'+lbl+'</label><select data-ikf="'+k+'"><option value=""></option>'+opts.map(function(o){ return '<option value="'+o[0]+'"'+(String(f[k])===o[0]?' selected':'')+'>'+o[1]+'</option>' }).join("")+'</select></div>' };
  var chk=function(k,lbl){ return '<label class="xcheck" style="align-self:end"><input type="checkbox" data-ikf="'+k+'" data-ikbool="1"'+(f[k]===true||f[k]==="true"?' checked':'')+'><span>'+lbl+'</span></label>' };
  // «للمشاركة» is not a third deal: it is a sale carrying the partnership tag in its amenities (see SHARE_TAG in index.html);
  // the list shows it as its own choice, and collect() turns it back into deal=sale + the tag before saving
  var dealCur=((f.deal||"sale")==="sale" && Array.isArray(f.amenities) && f.amenities.indexOf(SHARE_TAG)>-1) ? "share" : String(f.deal||"");
  var dealSel='<div class="fl"><label>'+GX("ik_f_deal")+'</label><select data-ikf="deal"><option value=""></option>'+[["sale",t("forsale")],["rent",t("forrent")],["share",GX("shareBadge")]].map(function(o){ return '<option value="'+o[0]+'"'+(dealCur===o[0]?' selected':'')+'>'+o[1]+'</option>' }).join("")+'</select></div>';
  return '<div class="ikfields">'+
    dealSel+sel("property_type",GX("ik_f_type"),Object.keys(D.TYPES).map(function(k){ return [k,D.TYPES[k][li()]] }))+
    inp("governorate",GX("ik_f_gov"))+inp("area",GX("ik_f_area"))+inp("landmark",GX("ik_f_landmark"))+
    inp("price",GX("ik_f_price"),"number")+inp("currency",GX("ik_f_cur"))+inp("area_m2",GX("ik_f_m2"),"number")+
    inp("rooms",GX("ik_f_rooms"),"number")+inp("baths",GX("ik_f_baths"),"number")+inp("living_rooms",GX("ik_f_living"),"number")+inp("floor",GX("ik_f_floor"),"number")+inp("year_built",GX("ik_f_year"),"number")+
    sel("tabu",GX("ik_f_tabu"),Object.keys(D.TABU).map(function(k){ return [k,D.TABU[k][li()]] }).concat([["none",({ar:"بدون طابو",en:"No deed",de:"Kein Grundbuch"})[L]||"بدون طابو"]]))+
    sel("condition",GX("ik_f_cond"),Object.keys(D.COND||{}).map(function(k){ return [k,D.COND[k][li()]] }).concat(Object.keys(D.LANDC||{}).map(function(k){ return [k,D.LANDC[k][li()]] })))+sel("rental_period",GX("ik_f_period"),[["yearly",t("periodYearly")],["monthly",t("periodMonthly")],["weekly",t("periodWeekly")],["daily",t("periodDaily")]])+
    inp("contact_phone",GX("ik_f_phone"),"tel")+inp("extra_phones",GX("ik_f_xp"),"text")+chk("furnished",GX("ik_f_furn"))+chk("negotiable",GX("ik_f_negot"))+
    '<div class="fl wide"><label>'+GX("ik_f_desc")+'</label><textarea data-ikf="description">'+v("description")+'</textarea></div>'+
  '</div>' }
// the one line that tells what the draft is: the summary's informative lines (place, size, price…), never the
// filler ones ("not stated", photo count); a draft not read yet shows the start of the raw message instead
function ikLine(x){
  var lines=(x.summary||"").split("\n").map(function(l){ return l.replace(/^[•\-\s]+/,"").trim() })
    .filter(function(l){ return l && !/^📋/.test(l) && !/غير مذكور|not stated|nicht angegeben|^الصور:|^Photos:|^Fotos:|^المعلن:|^Listed for:|^المكتب المقترح|^Suggested agency|اكتملت المعلومات|All set|تمت القراءة|^نعم|^لا ←|^yes|^no →|قبل النشر|Before publishing|«لا»|"no"/.test(l) && !/^(عقار|Property|Immobilie)$/.test(l) });
  if(lines.length) return {text:lines.slice(0,3).join(" · "), raw:false};
  var raw=(x.raw_text||"").replace(/\s+/g," ").trim();
  return raw ? {text:raw.slice(0,110), raw:true} : {text:GX("ik_notRead"), raw:true} }
// a draft that repeats a published one from the same chat (owner 2026-12-15: #964 = #963): same text, or same type,
// deal, place, size and price — shown as «مكرر؟» with the published listing and a one-tap cancel
function ikDupOf(x){ if(!x.chat_id||["published","cancelled"].indexOf(x.status)>-1) return null;
  var nt=function(t0){ return String(t0||"").replace(/[\s\u200f\u200e]+/g," ").trim().slice(0,400) }, f=x.fields||{};
  var sig=function(g){ return [g.deal,g.property_type,g.governorate,g.area||g.landmark||"",+g.area_m2||0,+g.price||0,+g.rooms||0].join("|") };
  var mine=sig(f), tx=nt(x.raw_text);
  return ((ADM.ik||{}).drafts||[]).filter(function(y){ return y.id!==x.id && y.status==="published" && y.listing_id && y.chat_id===x.chat_id &&
    ((tx.length>20 && nt(y.raw_text)===tx) || (f.property_type && +f.area_m2>0 && sig(y.fields||{})===mine)) })[0]||null }
function ikRow(x){
  var open=String(ADM.ikOpen)===String(x.id), all=Array.isArray(x.photos)?x.photos:[], photos=all.filter(function(p){ return p&&p.kind!=="video" }), nVid=all.length-photos.length, d=ADM.ik||{};
  var who=x.agency_name||x.sender_name||x.chat_id||"", second=x.sender_name&&x.agency_name?x.sender_name:"";
  // the chat's own number (WhatsApp) sits next to the channel, so the admin sees who sent it without opening the member
  var src=ikSrc(x)+(x.source==="whatsapp"&&x.chat_id?' <span class="ltr" style="user-select:all">'+esc(x.chat_id)+'</span>':'')+(x.by_admin?' · '+GX("ik_byOwner"):'')+(second?' · '+esc(second):'')+(x.country_code&&x.country_code!=="SY"?' · '+flagOf(x.country_code):'');
  var line=ikLine(x);
  var selectable=["published","cancelled"].indexOf(x.status)<0, sel=!!(selectable&&ADM.ikSel&&ADM.ikSel[x.id]);
  var miss=(Array.isArray(x.missing)?x.missing:[]).map(function(m){ return GX("ik_m_"+m)!=="ik_m_"+m?GX("ik_m_"+m):m });
  var cover=photos.length ? '<img src="'+esc(photos[0].thumb_url||photos[0].url)+'" alt="" loading="lazy">'+(photos.length>1?'<i class="ltr">'+photos.length+'</i>':'') : GX("ik_noPhoto");
  return '<div class="ikr'+(open?' open':'')+(sel?' iksel':'')+'">'+
    (selectable?'<label class="ikchk"><input type="checkbox" data-ikchk="'+x.id+'"'+(sel?' checked':'')+'></label>':'<span class="ikchk"></span>')+
    '<div class="ikpic">'+cover+'</div>'+
    '<div class="ikmain"><div class="ikhead"><span class="iknum">#'+x.id+'</span><span>'+scopeFlag(x.country_code)+esc(who)+'</span><span class="iksrc">'+src+'</span></div>'+
      '<div class="iksum'+(line.raw?' raw':'')+'" title="'+esc(line.text)+'">'+esc(line.text)+'</div>'+
      '<div class="ikmeta">'+photos.length+' '+GX("ik_photos")+(nVid?' · 🎬 '+nVid:'')+' · '+(x.messages||0)+' '+GX("ik_msgs")+
        // a location pin the sender shared (or a map link): the listing is placed there at publish — one click to check it
        (x.fields&&x.fields.lat!=null&&x.fields.lng!=null&&isFinite(+x.fields.lat)&&isFinite(+x.fields.lng)?' · <a class="elink" href="https://www.google.com/maps?q='+(+x.fields.lat)+','+(+x.fields.lng)+'" target="_blank" rel="noopener">📍 '+GX("ik_hasPin")+'</a>':'')+(x.error&&!open?' · <span style="color:var(--danger)">'+esc(String(x.error)).slice(0,60)+'</span>':'')+'</div>'+
      ikOwnerLine(x,d,selectable)+
      (miss.length&&selectable?'<span class="ikmiss">'+GX("ik_missing")+': '+esc(miss.join("، "))+'</span>':'')+
      (function(){ var y=ikDupOf(x); if(!y) return ''; var T={ar:["مكرر؟ نفس الإعلان المنشور","ألغِ هذه المسودّة"],en:["Duplicate? Same as the published listing","Cancel this draft"],de:["Duplikat? Wie die veröffentlichte Anzeige","Entwurf verwerfen"]}[L]||["Duplicate?","Cancel"];
        return '<span class="ikdup">⚠ '+T[0]+' <a class="elink ltr" data-open="'+y.listing_id+'">'+esc(y.listing_ref||("#"+y.id))+'</a><button type="button" class="ab" data-ikcancel="'+x.id+'">'+T[1]+'</button></span>' })()+'</div>'+
    '<div class="ikst">'+ikPill(x.status)+(x.listing_ref?' <a class="elink" data-open="'+x.listing_id+'">'+esc(x.listing_ref)+'</a>':'')+'</div>'+
    '<div class="ikwhen"><b class="ltr">'+when(x.created_at)+'</b><span class="ltr">$'+(+x.cost_usd||0).toFixed(3)+'</span></div>'+
    '<div class="eacts"><button type="button" class="ab" data-ikopen="'+x.id+'">'+(open?GX("ik_close"):GX("ik_open"))+'</button></div>'+
    (open ? '<div class="eedit ikdetail" data-ikid="'+x.id+'"><div class="ikcols">'+
      '<div><b>'+GX("ik_rawH")+'</b><pre class="ikpre">'+esc(x.raw_text||"—")+'</pre>'+(x.error?'<div class="hintx" style="color:var(--danger)">'+esc(String(x.error))+'</div>':'')+(x.summary?'<pre class="ikpre">'+esc(x.summary)+'</pre>':'')+
        (photos.length?'<div class="ikphotos">'+photos.map(function(p){ return '<a href="'+esc(p.url)+'" target="_blank" rel="noopener"><img src="'+esc(p.thumb_url||p.url)+'" alt="" loading="lazy"></a>' }).join("")+'</div>':'')+'</div>'+
      '<div><b>'+GX("ik_fieldsH")+'</b>'+ikFieldsForm(x)+'</div></div>'+
      '<div class="xactions">'+
        ikOwnerCombo(d,x,String(x.id))+
        '<button type="button" class="ab ok" data-iksave="'+x.id+'">'+t("save")+'</button>'+
        (x.status!=="published" ? '<button type="button" class="ab" data-ikread="'+x.id+'">'+GX("ik_readAgain")+'</button><button type="button" class="ab ok" data-ikpub="'+x.id+':pending">'+GX("ik_pubPending")+'</button><button type="button" class="ab ok" data-ikpub="'+x.id+':live">'+GX("ik_pubLive")+'</button>'+(x.status!=="cancelled"?'<button type="button" class="ab" data-ikcancel="'+x.id+'">'+t("cancel")+'</button>':'') : '')+
        (can("intake.delete")?'<button type="button" class="ab bad" data-ikdel="'+x.id+'">'+t("del")+'</button>':'')+'<span class="xmsg" id="ikMsg'+x.id+'"></span>'+
      '</div></div>' : '')+
  '</div>' }
/* ── Browsing accounts (owner, 2026-10-03): ten in-house members with no phone and the number hidden; the admin signs in as
   any of them to browse or post. Data: bk_admin_house_accounts; sign-in reuses the users page's bk_admin_login_as. ── */
function adminHouseBody(){
  var rows=ADM.house;
  if(rows===undefined) return '<div class="blk"><div class="in adashempty">'+(ADM.houseErr?'<span style="color:var(--danger)">'+esc(ADM.houseErr)+'</span>':t("loading"))+'</div></div>';
  var head='<div class="blk"><h3>'+GX("tHouse")+' <span class="n">'+(rows||[]).length+'</span></h3><div class="in">'+
    '<div class="hintx" style="margin-bottom:12px">'+GX("houseHint")+'</div>'+
    ((rows||[]).length ? '<div class="atable"><table><thead><tr>'+[GX("houseName"),GX("houseNo"),t("city"),GX("houseListings"),GX("houseSeen"),GX("houseState"),''].map(function(h){ return '<th>'+h+'</th>' }).join("")+'</tr></thead><tbody>'+
      rows.map(function(u){ var nm=((u.name||"")+" "+(u.family_name||"")).trim();
        return '<tr><td><div style="display:flex;align-items:center;gap:8px">'+avatar(u.avatar_url,nm,28)+'<b>'+esc(nm)+'</b></div></td>'+
          '<td class="ltr">'+esc(u.member_no||"")+'</td><td>'+esc(u.city||"")+'</td>'+
          '<td class="ltr">'+(+u.listings||0)+(+u.listings_total>+u.listings?' <small style="color:var(--light)">/ '+u.listings_total+'</small>':'')+'</td>'+
          '<td class="ltr">'+(u.last_seen_at?when(u.last_seen_at):'—')+'</td>'+
          '<td>'+(u.blocked?'<span class="st st-expired">'+GX("uBlocked")+'</span>':'<span class="st st-live">'+GX("houseHidden")+'</span>')+'</td>'+
          '<td><div class="eacts"><button class="ab ok" data-uloginas="'+u.id+'" data-name="'+esc(nm)+'" title="'+esc(GX("houseLoginHint"))+'">'+GX("houseLogin")+'</button>'+
            '<a class="ab" data-byuser="'+u.id+'" data-name="'+esc(nm)+'" href="/by/'+u.id+'" target="_blank" rel="noopener">'+GX("agView")+'</a></div></td></tr>' }).join("")+
      '</tbody></table></div>' : '<div class="adashempty">'+GX("houseNone")+'</div>')+
  '</div></div>';
  return head }
function wireAdminHouse(){
  if(!ADM._houseLoaded){ ADM._houseLoaded=true; ADM.houseErr=null; ADM.house=undefined;
    rpc("bk_admin_house_accounts",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.house=r||[]; render() }).catch(function(e){ ADM.house=[]; ADM.houseErr=e.message||"error"; render() }) }
}
// long lists show 25 at a time (redesign 2026-10-16): «عرض 25 أخرى» under the list, with how many are left
// long lists show a page at a time (owner, 2026-10-17: the listings page was 30 screens long)
function admShown(key, step){ ADM._show=ADM._show||{}; return ADM._show[key]||step||25 }
function admMoreBtn(total, shown, key, step){ step=step||25; if(total<=shown) return ''; var left=total-shown; return '<div class="amorebtn"><button type="button" class="ab" data-more="'+key+'" data-step="'+step+'">'+GX("showMoreN").replace("{n}",Math.min(step,left)).replace("{t}",left)+'</button></div>' }
function admWireMore(){ if(window._moreWired) return; window._moreWired=true;
  document.addEventListener("click",function(e){ var b=e.target.closest&&e.target.closest("[data-more]"); if(!b||!b.closest(".adm")) return; var k=b.dataset.more, st=+b.dataset.step||25, y=window.scrollY;
    ADM._show=ADM._show||{}; ADM._show[k]=admShown(k,st)+st; render(); try{ window.scrollTo(0,y) }catch(x){} }) }
function adminIntakeBody(mode){
  var d=ADM.ik; if(!d) return '<div class="blk"><div class="in adashempty">'+(ADM.ikErr?'<span style="color:var(--danger)">'+esc(ADM.ikErr)+'</span>':t("loading"))+'</div></div>';
  var cfg=d.cfg||{}, c=d.counts||{}, st=ADM.ikStatus, f=ADM.ikFilter||"all", fnUrl=CONFIG.supabaseUrl+"/functions/v1/bk-intake";
  var list=(d.drafts||[]).filter(function(x){ return f==="all" ? ["published","cancelled"].indexOf(x.status)<0 : f==="attention" ? (x.status==="review"||x.status==="failed") : f==="open" ? ["collecting","reading","ready","needs_info","held"].indexOf(x.status)>-1 : x.status===f });
  var stats='<div class="astat ikstats">'+[[GX("ik_st_open"),(+c.collecting||0)+(+c.ready||0)+(+c.held||0)],[GX("ik_st_attention"),(+c.review||0)+(+c.failed||0)],[GX("ik_st_published"),+c.published||0],[GX("ik_st_today"),+c.today||0],[GX("ik_st_cost"),"$"+(+c.cost_month||0).toFixed(2)]].map(function(s){ return '<div class="astat"><b class="ltr">'+s[1]+'</b><span>'+s[0]+'</span></div>' }).join("")+'</div>';
  var row=function(name,state,acts){ return '<div class="ikc"><b>'+name+'</b><div>'+state+'</div><div class="eacts">'+(acts||'')+'</div></div>' };
  var ok=function(s){ return '<span class="ikok">✓ '+s+'</span>' }, warn=function(s){ return '<span class="ikwarn">! '+s+'</span>' }, off=function(s){ return '<span class="ikoff">○ '+s+'</span>' };
  var chats=cfg.intake_admin_chats||{}; var nChats=(chats.telegram||[]).length+(chats.whatsapp||[]).length;
  var conn='<div class="blk"><h3>'+GX("ik_connH")+'</h3><div class="in">'+
    (!st ? '<div class="hintx">'+t("loading")+'</div>' : st.error ? '<div class="hintx" style="color:var(--danger)">'+esc(st.error)+'</div>' :
     '<div class="ikconn">'+
      row("Telegram", st.telegram.configured ? (st.telegram.ok ? ok(GX("ik_tgOk").replace("{b}","@"+esc((st.telegram.me&&st.telegram.me.username)||cfg.intake_bot||"")))+(st.telegram.webhook&&st.telegram.webhook.last_error_message?'<small style="color:var(--danger)">'+esc(st.telegram.webhook.last_error_message)+'</small>':'') : warn(GX("ik_tgNoHook"))) : off(GX("ik_tgOff")), st.telegram.configured ? '<button type="button" class="ab ok" id="ikSetupTg">'+GX("ik_tgSetup")+'</button>' : '')+
      row("WhatsApp", (st.whatsapp.configured ? (st.whatsapp.ok ? ok(GX("ik_waOk").replace("{n}",esc((st.whatsapp.phone&&st.whatsapp.phone.display_phone_number)||""))) : warn(GX("ik_waErr"))) : off(GX("ik_waOff")))+'<small>'+GX("ik_waHook")+' <b class="ltr" style="user-select:all">'+fnUrl+'/whatsapp</b></small>', '<button type="button" class="ab" data-ecopy="'+fnUrl+'/whatsapp">'+GX("engCopy")+'</button>')+
      (st.waha&&st.waha.configured ? row(GX("ikt_waha"), st.waha.ok ? ok(GX("ikt_wahaOk")) : warn(GX("ikt_wahaBad").replace("{s}",esc(st.waha.status||st.waha.error||"?"))), '') : '')+
      row("Claude", st.anthropic.configured ? ok(GX("ik_clOk")) : off(GX("ik_clOff")), '')+
     '</div><div class="hintx" style="margin-top:10px">'+GX("ik_secretsHint")+'</div>')+
    '<div class="ikown"><b>'+GX("ik_ownerH")+'</b><div class="hintx">'+GX("ik_ownerHint")+'</div>'+
      (cfg.intake_bot&&cfg.intake_admin_code ? '<div class="ecodebox"><a class="ab" href="https://t.me/'+esc(cfg.intake_bot)+'?start=adm-'+esc(cfg.intake_admin_code)+'" target="_blank" rel="noopener">'+GX("ik_ownerOpen")+'</a><b>'+esc(cfg.intake_admin_code)+'</b><button type="button" class="ab" data-ecopy="'+esc(cfg.intake_admin_code)+'">'+GX("engCopy")+'</button></div>' : '<button type="button" class="ab" id="ikAdminCode" style="margin-top:8px"'+(cfg.intake_bot?'':' disabled title="Telegram"')+'>'+GX("ik_ownerMake")+'</button>')+
      (nChats?'<div class="hintx" style="margin-top:6px">'+GX("ik_ownerLinked").replace("{n}",nChats)+'</div>':'')+'</div>'+
    '<div class="iktest"><b>'+GX("ik_testH")+'</b><textarea id="ikTestText" data-allow-autofill placeholder="'+esc(GX("ik_testPH"))+'">'+escOnce(ADM.ikTestText||"")+'</textarea><div class="xactions"><button type="button" class="ab" id="ikTestBtn">'+GX("ik_testBtn")+'</button><span class="xmsg" id="ikTestMsg"></span></div>'+(ADM.ikTest?'<pre class="ikpre">'+esc(ADM.ikTest)+'</pre>':'')+'</div>'+
  '</div></div>';
  var mlOk=can("x.media_limits"), ML_KEYS={intake_max_photos:1,intake_max_videos:1,intake_video_max_mb:1,intake_video_max_s:1};
  var num=function(k,lbl,def,min,max,step){ var lock=ML_KEYS[k]&&!mlOk; return '<div class="fl"><label>'+lbl+'</label><input type="number" '+(lock?'disabled data-mllock="'+k+'"':'data-ikc="'+k+'" data-ikt="num"')+' value="'+(cfg[k]!=null?cfg[k]:"")+'" placeholder="'+def+'"'+(min!=null?' min="'+min+'"':'')+(max!=null?' max="'+max+'"':'')+(step?' step="'+step+'"':'')+' data-allow-autofill></div>' };
  var sel=function(k,lbl,opts){ return '<div class="fl"><label>'+lbl+'</label><select data-ikc="'+k+'" data-ikt="str">'+opts.map(function(o){ return '<option value="'+o[0]+'"'+(String(cfg[k]||"")===o[0]?' selected':'')+'>'+o[1]+'</option>' }).join("")+'</select></div>' };
  var txt=function(k,lbl){ return '<div class="fl"><label>'+lbl+'</label><input data-ikc="'+k+'" data-ikt="str" class="ltr" value="'+escOnce(cfg[k]||"")+'" data-allow-autofill></div>' };
  var chk=function(k,lbl){ return '<label class="xcheck"><input type="checkbox" data-ikc="'+k+'" data-ikt="bool"'+(cfg[k]!==false&&cfg[k]!=="false"?' checked':'')+'><span>'+lbl+'</span></label>' };
  var ta=function(k,lbl){ return '<div class="fl"><label>'+lbl+'</label><textarea data-ikc="'+k+'" data-ikt="str" rows="6" data-allow-autofill placeholder="'+esc(GX("ik_welcomePH"))+'">'+escOnce(cfg[k]||"")+'</textarea></div>' };
  // the bot page in tabs (owner, 2026-11-09): each tab is one form with its own «حفظ»; saving merges into extras
  var save='<div class="xactions"><button type="button" class="ab ok" id="ikCfgSave">'+t("save")+'</button><span class="xmsg" id="ikCfgMsg"></span></div>';
  var tabBlk=function(title,hint,inner){ return '<div class="blk"><h3>'+title+'</h3><div class="in" id="ikCfg">'+(hint?'<div class="hintx" style="margin-bottom:10px">'+hint+'</div>':'')+inner+save+'</div></div>' };
  var holds=ADM.ikHolds||[];
  var holdRows = !ADM.ikHoldsLoaded ? '<div class="hintx">'+t("loading")+'</div>' : !holds.length ? '<div class="hintx">'+GX("ikt_holdNone")+'</div>' :
    '<div class="ikholds">'+holds.map(function(h){ return '<div class="ikhold"><b>'+esc(h.name||h.chat_id)+'</b> <span class="ltr hintx">'+esc(h.chat_id)+'</span>'+
      '<span class="hintx">'+GX("ikt_holdSince").replace("{t}",'<span class="ltr">'+when(h.since)+'</span>').replace("{u}",'<span class="ltr">'+when(h.until)+'</span>')+(h.messages?' · '+h.messages+' '+GX("ik_msgs"):'')+'</span>'+
      '<button type="button" class="ab" data-ikrelease="'+esc(h.chat_id)+'">'+GX("ikt_release")+'</button></div>' }).join("")+'</div>';
  var tRun=tabBlk(GX("ikt_run"),"",
    '<div class="chkgrid">'+chk("intake_enabled",GX("ik_on"))+chk("intake_telegram_on","Telegram")+chk("intake_whatsapp_on","WhatsApp")+'</div>'+
    '<h4 style="margin:18px 0 6px">'+GX("ikt_takeH")+'</h4><div class="hintx ikcmds">'+GX("ikt_takeHint")+'</div>'+
    '<div class="row3">'+num("intake_admin_hold_hours",GX("ikt_holdHours"),24,1,168)+'</div>'+
    '<h4 style="margin:18px 0 6px">'+GX("ikt_holdsH")+' <span class="n">'+holds.length+'</span></h4>'+holdRows);
  var mode0=cfg.intake_read_mode||"free";
  var tRead=tabBlk(GX("ikt_read"),"",
    '<div class="row">'+sel("intake_read_mode",GX("ik_readMode"),[["free",GX("ik_readFree")],["mix",GX("ik_readMix")],["ai",GX("ik_readAi")]])+'</div><div class="hintx">'+GX("ik_readHint")+'</div>'+
    '<div class="row3" id="ikAiRow"'+(mode0==="free"?' style="display:none"':'')+'>'+sel("intake_model",GX("ik_model"),[["claude-haiku-4-5-20251001","Claude Haiku 4.5"],["claude-sonnet-5","Claude Sonnet 5"],["claude-opus-5","Claude Opus 5"]])+num("intake_price_in",GX("ik_priceIn"),1,0,100,0.01)+num("intake_price_out",GX("ik_priceOut"),5,0,500,0.01)+'</div>'+
    '<div class="chkgrid" style="margin-top:12px">'+chk("intake_keep_text",GX("ik_keepText"))+'</div><div class="hintx">'+GX("ik_keepTextHint")+'</div>'+
    '<h4 style="margin:18px 0 6px">'+GX("ik_qfH")+'</h4>'+
    '<div class="row"><div class="fl"><div class="chkgrid">'+chk("intake_qf_on",GX("ik_qfOn"))+'</div></div>'+sel("intake_qf_mode",GX("ik_qfMode"),[["free",GX("ik_qfFree")],["ai",GX("ik_qfAi")]])+'</div>'+
    '<div class="hintx">'+GX("ik_qfHint")+'</div>');
  var tLimits=tabBlk(GX("ikt_limits"),mlOk?"":GX("mediaLimNo"),
    '<div class="row3">'+num("intake_wait_s",GX("ik_wait"),90,20,900)+num("intake_max_photos",GX("ik_maxPhotos"),12,1,30)+num("intake_daily_limit",GX("ik_daily"),30,1,500)+'</div>'+
    '<div class="row3">'+num("intake_max_videos",GX("ik_maxVideos"),1,0,5)+num("intake_video_max_mb",GX("ik_videoMb"),50,5,100)+num("intake_video_max_s",GX("ik_videoSec"),180,10,600)+'</div><div class="hintx">'+GX("ik_videoHint")+'</div>');
  var wcard=function(title,parts){ return '<div class="ikwcard"><b>'+title+'</b>'+parts+'</div>' };
  var tWelcome=tabBlk(GX("ikt_welcome"),GX("ik_welcomeHint"),
    '<div class="row3">'+sel("intake_reply_lang",GX("ik_lang"),[["ar","العربية"],["en","English"]])+txt("intake_wa_display",GX("ik_waDisplay"))+txt("intake_contact_phone",GX("ik_contactPhone"))+'</div>'+
    '<div class="row">'+txt("intake_contact_email",GX("ik_contactEmail"))+'</div>'+
    '<div class="chkgrid" style="margin-top:8px">'+chk("intake_welcome_on",GX("ik_welcomeOn"))+'</div>'+
    wcard("WhatsApp",'<div class="row">'+ta("intake_welcome_whatsapp_ar","العربية")+ta("intake_welcome_whatsapp_en","English")+'</div>')+
    wcard("Telegram",'<div class="row">'+ta("intake_welcome_telegram_ar","العربية")+ta("intake_welcome_telegram_en","English")+'</div>')+
    wcard(GX("ikt_email"),'<div class="row">'+txt("intake_welcome_email_subject_ar",GX("ik_welcomeSubj")+" · العربية")+txt("intake_welcome_email_subject_en",GX("ik_welcomeSubj")+" · English")+'</div>'+
      '<div class="row">'+ta("intake_welcome_email_ar","العربية")+ta("intake_welcome_email_en","English")+'</div>'));
  var nchk=function(k,lbl){ return '<label class="xcheck"><input type="checkbox" data-ikc="'+k+'" data-ikt="bool"'+(GSX(k,true)!==false?' checked':'')+'><span>'+lbl+'</span></label>' };
  var nnum=function(k,lbl,ph){ return '<div class="fl"><label>'+lbl+'</label><input type="number" min="0" max="23" data-ikc="'+k+'" data-ikt="num" value="'+(GSX(k,"")===""?"":GSX(k,""))+'" placeholder="'+ph+'" data-allow-autofill></div>' };
  var tzs=[["America/Toronto","كندا (تورونتو)"],["Asia/Damascus","سوريا (دمشق)"],["Asia/Beirut","لبنان"],["Asia/Amman","الأردن"],["Asia/Dubai","الإمارات"],["Europe/Berlin","ألمانيا"]];
  var notify='<div class="blk"><h3>'+GX("ik_ntfH")+'</h3><div class="in" id="ikNtf">'+
    '<div class="hintx" style="margin-bottom:10px">'+(nChats?GX("ik_ntfHint").replace("{n}",nChats):GX("ik_ntfNoChat"))+'</div>'+
    '<div class="chkgrid">'+nchk("notify_tg_on",GX("ik_ntfOn"))+'</div>'+
    '<div class="acs-sub" style="margin-top:8px">'+GX("ik_ntfEvents")+'</div><div class="chkgrid">'+[["listing",GX("bellListings")],["agency",GX("bellAgencies")],["wanted",GX("bellWanted")],["verify",GX("bellVerify")],["intake",GX("bellIntake")],["report",GX("bellReports")],["feedback",GX("bellFeedback")],["expiry",GX("bellExpiry")]].map(function(e){ return nchk("notify_ev_"+e[0],e[1]) }).join("")+'</div>'+
    '<div class="row3" style="margin-top:8px">'+nnum("notify_quiet_from",GX("ik_ntfQuietFrom"),"22")+nnum("notify_quiet_to",GX("ik_ntfQuietTo"),"8")+'<div class="fl"><label>'+GX("ik_ntfTz")+'</label><select data-ikc="notify_tz" data-ikt="str">'+tzs.map(function(z){ return '<option value="'+z[0]+'"'+(GSX("notify_tz","America/Toronto")===z[0]?' selected':'')+'>'+z[1]+'</option>' }).join("")+'</select></div></div>'+
    '<div class="hintx">'+GX("ik_ntfQuietHint")+'</div>'+
    '<div class="xactions"><button type="button" class="ab ok" id="ikNtfSave">'+t("save")+'</button><button type="button" class="ab" id="ikNtfTest">'+GX("ik_ntfTest")+'</button><span class="xmsg" id="ikNtfMsg"></span></div>'+
  '</div></div>';
  var filters=[["all",GX("ik_fAll")],["attention",GX("ik_fAttention")],["open",GX("ik_fOpen")],["published",GX("ik_published")],["cancelled",GX("ik_cancelled")]];
  // the number on each chip (owner 2026-12-15); published comes from the server total, cancelled has none (the list is the latest 200)
  var dAll=d.drafts||[], fN={all:dAll.filter(function(x){ return ["published","cancelled"].indexOf(x.status)<0 }).length, attention:dAll.filter(function(x){ return x.status==="review"||x.status==="failed" }).length,
    open:dAll.filter(function(x){ return ["collecting","reading","ready","needs_info","held"].indexOf(x.status)>-1 }).length, published:+c.published||0};
  // bulk bar: tick several drafts, give them all a governorate / an agency, publish or cancel them in one go
  // only ticks on drafts that are visible AND still actionable count (a tick left over from another filter is dropped)
  var visIds={}; list.slice(0,admShown("ikmore")).forEach(function(x){ if(["published","cancelled"].indexOf(x.status)<0) visIds[x.id]=true });   // only drafts on screen can be ticked
  ADM.ikSel=ADM.ikSel||{}; Object.keys(ADM.ikSel).forEach(function(k){ if(!visIds[k]) delete ADM.ikSel[k] });
  var selIds=Object.keys(ADM.ikSel).filter(function(k){ return ADM.ikSel[k] }), nSel=selIds.length, nVis=Object.keys(visIds).length;
  var bulk=!nVis ? '' : !nSel ? '<div class="ikbulk0"><label class="xcheck"><input type="checkbox" id="ikSelAll"><span>'+GX("ik_selAll")+'</span></label></div>' : '<div class="ikbulk on">'+
    '<div class="ikb-row"><label class="xcheck"><input type="checkbox" id="ikSelAll"'+(nVis&&nSel===nVis?' checked':'')+'><span>'+GX("ik_selAll")+'</span></label><span><b class="ikb-n ltr">'+nSel+'</b> '+GX("ik_selected")+'</span>'+
      '</div>'+
    '<div class="ikb-row"><span class="ikb-lbl">'+GX("ik_bulkSetL")+'</span>'+
      '<select id="ikBulkGov"><option value="">'+GX("ik_bulkGov")+'</option>'+Object.keys(D.GEO).map(function(g){ return '<option value="'+escOnce(g)+'">'+gN(g)+'</option>' }).join("")+'</select>'+
      ikOwnerCombo(d,null,"bulk")+
      '<button type="button" class="ab ok" id="ikBulkApply" disabled>'+GX("ik_bulkApply")+'</button></div>'+
    '<div class="hintx" style="margin:0">'+GX("ik_bulkHint")+'</div>'+
    '<div class="ikb-row"><button type="button" class="ab ok" id="ikBulkPubL"'+(nSel?'':' disabled')+'>'+GX("ik_pubLive")+'</button><button type="button" class="ab" id="ikBulkPubP"'+(nSel?'':' disabled')+'>'+GX("ik_pubPending")+'</button><button type="button" class="ab bad" id="ikBulkCancel"'+(nSel?'':' disabled')+'>'+t("cancel")+'</button><span class="xmsg" id="ikBulkMsg"></span></div></div>';
  var drafts='<div class="blk"><h3>'+GX("ik_draftsH")+' <span class="n">'+list.length+'</span></h3><div class="in eng-in">'+
    '<div class="ikfilters">'+filters.map(function(x){ return '<button type="button" class="ab'+(x[0]===f?' on':'')+'" data-ikf-filter="'+x[0]+'">'+x[1]+(fN[x[0]]!=null?'<span class="ikfn ltr">'+fN[x[0]]+'</span>':'')+'</button>' }).join("")+'<button type="button" class="ab" id="ikReload" style="margin-inline-start:auto">'+AICO.refresh+'</button></div>'+
    (list.length ? bulk+'<div class="elist">'+list.slice(0,admShown("ikmore")).map(ikRow).join("")+'</div>'+admMoreBtn(list.length,admShown("ikmore"),'ikmore') : '<div class="adashempty">'+GX("ik_none")+'</div>')+'</div></div>';
  var logErr=!!ADM.ikLogErr, logList=(d.log||[]).filter(function(l){ return !logErr || l.level==="error" || l.level==="warn" }).slice(0,60);
  var logs='<div class="blk"><h3>'+GX("ik_logH")+'<label class="xcheck" style="margin-inline-start:auto;font-weight:400"><input type="checkbox" id="ikLogErr"'+(logErr?' checked':'')+'><span>'+GX("ikt_logErr")+'</span></label></h3><div class="in eng-in"><div class="iklog">'+
    (logList.length?logList.map(function(l){ var dt=l.detail||{}, say=ikLogSay(l);
      return '<div class="iklog-r lvl-'+esc(l.level||"info")+'"><span class="ltr">'+when(l.created_at)+' '+String(new Date(l.created_at).toTimeString()).slice(0,5)+'</span><b'+(say?' title="'+esc(l.event)+'"':'')+'>'+esc(say||l.event)+'</b><i>'+(l.draft_id?'#'+l.draft_id:'')+'</i><span><span class="ltr">'+esc(l.chat_id||"")+'</span>'+(say?'':' '+esc(JSON.stringify(dt)).slice(0,160))+'</span></div>' }).join(""):'<div class="adashempty">'+GX("ikt_logNone")+'</div>')+'</div></div></div>';
  // redesign (2026-10-16): the daily work (numbers + drafts) is under Listings; the bot's setup (connection, admin
  // alerts, settings, log) is its own page under Settings
  if(mode==="cfg"){
    var on=cfg.intake_enabled!==false&&cfg.intake_enabled!=="false", ws=cfg.intake_waha_state||{};
    var pill=function(cls,txt0){ return '<span class="st st-'+cls+'">'+txt0+'</span>' };
    var bar='<div class="blk iktop"><div class="in">'+
      pill(on?"live":"hidden",on?GX("ikt_botOn"):GX("ikt_botOff"))+
      (ws.status?pill(ws.ok?"live":"expired","WhatsApp: "+(ws.ok?GX("ikt_conn"):esc(ws.status))):'')+
      (st&&st.telegram&&st.telegram.configured?pill(st.telegram.ok?"live":"expired","Telegram: "+(st.telegram.ok?GX("ikt_conn"):GX("ikt_notConn"))):'')+
      (holds.length?pill("pending",GX("ikt_holdsN").replace("{n}",holds.length)):'')+
      '<span class="hintx">'+GX("ikt_today").replace("{n}",+c.today||0)+' · '+GX("ik_readMode")+': '+GX(mode0==="mix"?"ik_readMix":mode0==="ai"?"ik_readAi":"ik_readFree").split(/[—:(]/)[0].trim()+'</span>'+
      '<button type="button" class="ab'+(on?' bad':' ok')+'" id="ikPower" style="margin-inline-start:auto">'+(on?GX("ikt_stop"):GX("ikt_start"))+'</button>'+
    '</div></div>';
    var TABS=[["run",GX("ikt_run")],["read",GX("ikt_read")],["limits",GX("ikt_limits")],["welcome",GX("ikt_welcome")],["notify",GX("ikt_notify")],["conn",GX("ikt_connT")],["log",GX("ik_logH")]];
    var cur=ADM.ikTab; if(!TABS.some(function(x){ return x[0]===cur })) cur="run";
    var tabsHtml='<div class="iktabs">'+TABS.map(function(x){ return '<button type="button" class="'+(x[0]===cur?'on':'')+'" data-iktab="'+x[0]+'">'+x[1]+'</button>' }).join("")+'</div>';
    var body0={run:tRun,read:tRead,limits:tLimits,welcome:tWelcome,notify:notify,conn:conn,log:logs}[cur];
    return bar+tabsHtml+body0;
  }
  return stats+drafts }
// ── «المحادثات» (owner, 2026-11-09): Balkoun's WhatsApp chats, read live through the bot (bk-intake admin actions chats /
// chat / chat_media / chat_send / chat_hold); nothing is stored. Sending a reply hands the chat to the admin first. ──
function ikHm(ts){ if(!ts) return ""; var d=new Date(ts*1000), now=new Date(); var hm=("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2);
  return d.toDateString()===now.toDateString() ? hm : d.toLocaleDateString(L==="ar"?"ar-SY":L,{day:"numeric",month:"short"})+" "+hm }
function ikChatListHtml(){ var C=ADM.ikChats;
  if(!C) return '<div class="hintx">'+t("loading")+'</div>';
  if(C.error) return '<div class="hintx" style="color:var(--danger)">'+esc(C.error)+'</div>';
  var q=ikFold(ADM.ikChatQ||""), list=(C.chats||[]).filter(function(c){ return !q || ikFold((c.name||"")+" "+(c.phone||"")).indexOf(q)>-1 });
  if(!list.length) return '<div class="hintx">'+GX("ikt_chatNone")+'</div>';
  return list.map(function(c){ return '<button type="button" class="ikc-row'+(c.id===ADM.ikChatSel?' on':'')+'" data-ikchat="'+esc(c.id)+'">'+
    '<span class="ikc-top"><b><bdi>'+esc(c.name||c.phone||"؟")+'</bdi></b><span class="ltr hintx">'+ikHm(c.at)+'</span></span>'+
    '<span class="ikc-mid"><span class="ikc-last">'+(c.fromMe?'↩ ':'')+(c.media&&!c.last?'📷 ':'')+esc(c.last||"")+'</span>'+(c.unread?'<span class="abadge2">'+c.unread+'</span>':'')+'</span>'+
    '<span class="ikc-who st st-'+(c.held?'pending':'live')+'">'+GX(c.held?"ikt_withAdmin":"ikt_withBot")+'</span></button>' }).join("") }
function ikThreadHtml(){ var T=ADM.ikThread, id=ADM.ikChatSel;
  if(!id) return '<div class="adashempty">'+GX("ikt_pick")+'</div>';
  var c=((ADM.ikChats||{}).chats||[]).filter(function(x){ return x.id===id })[0]||{};
  if(!T||T.id!==id) return '<div class="hintx">'+t("loading")+'</div>';
  if(T.error) return '<div class="hintx" style="color:var(--danger)">'+esc(T.error)+'</div>';
  var head='<div class="ikc-head"><button type="button" class="ab ikc-back" data-ikchatback aria-label="'+esc(t("back")||"back")+'">'+(L==="ar"?"→":"←")+'</button><b><bdi>'+esc(c.name||T.phone||"")+'</bdi></b><span class="ltr hintx">'+esc(T.phone||"")+'</span>'+
    '<span class="st st-'+(T.held?'pending':'live')+'">'+GX(T.held?"ikt_withAdmin":"ikt_withBot")+'</span>'+
    (T.phone&&can("botchat.edit")?'<button type="button" class="ab'+(T.held?'':' ok')+'" data-ikchathold="'+(T.held?0:1)+'" style="margin-inline-start:auto">'+GX(T.held?"ikt_release":"ikt_take")+'</button>':'')+'</div>';
  var canReply=can("botchat.edit");
  var msgs=(T.messages||[]).map(function(m){ var who=m.by==="them"?"":m.by==="bot"?GX("ikt_byBot"):GX("ikt_byYou"), body="";
    if(m.loc) body='<a class="elink" target="_blank" rel="noopener" href="https://www.google.com/maps?q='+(+m.loc.lat)+','+(+m.loc.lng)+'">📍 '+GX("ikt_loc")+'</a>';
    else if(m.media && (ADM.ikImgs||{})[m.id]) body='<img class="ikc-img" src="'+ADM.ikImgs[m.id]+'" alt="">';
    else if(m.media) body='<button type="button" class="ab" data-ikimg="'+esc(m.id)+'">'+(m.type==="image"?'📷 '+GX("ikt_showImg"):'📎 '+GX("ikt_media").replace("{t}",esc(m.type)))+'</button>';
    var txt0=m.body?'<div class="ikc-txt">'+esc(m.body).replace(/\n/g,"<br>")+'</div>':'';
    return '<div class="ikc-msg ikc-'+m.by+'">'+(who?'<small>'+who+'</small>':'')+body+txt0+'<small class="ltr">'+ikHm(m.at)+'</small></div>' }).join("");
  return head+'<div class="ikc-msgs" id="ikMsgs">'+(msgs||'<div class="hintx">'+GX("ikt_chatEmpty")+'</div>')+'</div>'+
    (canReply ? '<div class="ikc-reply"><textarea id="ikReply" rows="2" placeholder="'+esc(GX("ikt_replyPH"))+'" data-allow-autofill>'+escOnce(ADM.ikReplyText||"")+'</textarea><button type="button" class="ab ok" id="ikReplySend">'+GX("ikt_send")+'</button></div>'+
    '<div class="hintx ikc-rhint">'+GX(T.phone?"ikt_replyHint":"ikt_replyNoNum")+'</div>' : '<div class="hintx ikc-rhint">'+aaL({ar:"تقدر تقرأ المحادثات فقط. الرد بدّه صلاحية «تعديل» على محادثات واتساب.",en:"You can read the chats only. Replying needs the «Edit» level on WhatsApp chats.",de:"Nur lesen. Antworten braucht «Bearbeiten» für WhatsApp-Chats."})+'</div>') }
// «محادثات واتساب» is its own page since 2026-12-15 (permission botchat.*); it needs none of the drafts data
function ikChatsBlock(){ return '<div class="blk"><div class="in ikchat'+(ADM.ikChatSel?' has-sel':'')+'"><div class="ikc-list"><input id="ikChatQ" placeholder="'+esc(GX("ikt_chatQ"))+'" value="'+escOnce(ADM.ikChatQ||"")+'" data-allow-autofill><div id="ikChatList">'+ikChatListHtml()+'</div></div><div class="ikc-thread" id="ikThread">'+ikThreadHtml()+'</div></div></div>' }
// the WhatsApp server answers in a few seconds: only the newest answer is painted (an older poll never overwrites a newer state)
async function ikChatsLoad(){ var seq=ADM._ikLSeq=(ADM._ikLSeq||0)+1; var out; try{ var r=await intakeAdmin("chats",{limit:40}); out={chats:r.chats||[]} }catch(e){ out={error:e.message||"error"} } if(seq!==ADM._ikLSeq) return; if(out.error&&ADM.ikChats&&ADM.ikChats.chats) return; ADM.ikChats=out; ikChatsPaint(false) }
async function ikThreadLoad(){ var id=ADM.ikChatSel; if(!id) return; var seq=ADM._ikTSeq=(ADM._ikTSeq||0)+1; var out; try{ var r=await intakeAdmin("chat",{chat_id:id,limit:40}); out=Object.assign({id:id},r) }catch(e){ out={id:id,error:e.message||"error"} } if(seq!==ADM._ikTSeq||ADM.ikChatSel!==id) return; ADM.ikThread=out; ikChatsPaint(true) }
// repaint the two panes only: the page around them (and a reply being typed) stays as it is
function ikChatsPaint(thread){ var l=$("#ikChatList"); if(!l) return; l.innerHTML=ikChatListHtml();
  if(thread){ var th=$("#ikThread"), keep=($("#ikReply")||{}).value, had=document.activeElement&&document.activeElement.id==="ikReply"; if(th){ var box=$("#ikMsgs"), atEnd=!box||box.scrollTop+box.clientHeight>=box.scrollHeight-40; th.innerHTML=ikThreadHtml(); var r0=$("#ikReply"); if(r0&&keep!=null) r0.value=keep; if(had&&r0) r0.focus(); var nb=$("#ikMsgs"); if(nb&&atEnd) nb.scrollTop=nb.scrollHeight } }
  var ch=document.querySelector(".ikchat"); if(ch) ch.classList.toggle("has-sel",!!ADM.ikChatSel);
  ikChatsWire() }
function ikChatsWire(){
  $$("[data-ikchat]").forEach(function(b){ b.onclick=function(){ ADM.ikChatSel=this.dataset.ikchat; ADM.ikThread=null; ADM.ikReplyText=""; ikChatsPaint(true); ikThreadLoad() } });
  var back=$("[data-ikchatback]"); if(back) back.onclick=function(){ ADM.ikChatSel=null; ADM.ikThread=null; ikChatsPaint(true) };
  var q=$("#ikChatQ"); if(q) q.oninput=function(){ ADM.ikChatQ=this.value; var l=$("#ikChatList"); if(l){ l.innerHTML=ikChatListHtml(); ikChatsWire() } };
  var rp=$("#ikReply"); if(rp) rp.oninput=function(){ ADM.ikReplyText=this.value };
  $$("[data-ikimg]").forEach(function(b){ b.onclick=async function(){ var mid=this.dataset.ikimg; this.disabled=true; this.textContent=t("loading");
    try{ var r=await intakeAdmin("chat_media",{chat_id:ADM.ikChatSel,msg_id:mid}); ADM.ikImgs=ADM.ikImgs||{}; ADM.ikImgs[mid]="data:"+r.mime+";base64,"+r.b64; ikChatsPaint(true) }
    catch(e){ this.textContent=e.message||"error" } } });
  var hb=$("[data-ikchathold]"); if(hb) hb.onclick=async function(){ var on=this.dataset.ikchathold==="1"; this.disabled=true;
    try{ await intakeAdmin("chat_hold",{chat_id:ADM.ikChatSel,on:on}); admToast(GX(on?"ikt_taken":"ikt_released")); ADM.ikHoldsLoaded=false;
      ADM._ikTSeq=(ADM._ikTSeq||0)+1; ADM._ikLSeq=(ADM._ikLSeq||0)+1;   // a poll already on its way carries the old state
      if(ADM.ikThread) ADM.ikThread.held=on; var sel=ADM.ikChatSel; ((ADM.ikChats||{}).chats||[]).forEach(function(c){ if(c.id===sel) c.held=on }); ikChatsPaint(true) }
    catch(e){ admToast(e.message||"error","bad"); this.disabled=false } };
  var sb0=$("#ikReplySend"); if(sb0) sb0.onclick=async function(){ var txt=(($("#ikReply")||{}).value||"").trim(); if(!txt) return; this.disabled=true;
    try{ await intakeAdmin("chat_send",{chat_id:ADM.ikChatSel,text:txt}); ADM.ikReplyText=""; var r0=$("#ikReply"); if(r0) r0.value=""; admToast(GX("ikt_sent")); setTimeout(function(){ ikThreadLoad(); ikChatsLoad() },1500) }
    catch(e){ admToast(e.message||"error","bad") } this.disabled=false };
}
Object.assign(GX_T,{
  // 2026-12-16 extra listing numbers
  ik_f_xp:{ar:"أرقام إضافية (تُقرأ من الرسالة إن تُركت فارغة)",en:"Extra numbers (read from the message if empty)",de:"Weitere Nummern (sonst aus der Nachricht)"},
  agPickSearch:{ar:"ابحث بالاسم أو رقم الهاتف أو رقم العضوية",en:"Search by name, phone or member number",de:"Nach Name, Telefon oder Mitgliedsnummer suchen"},
  agPickNone:{ar:"لا يوجد عضو بهذا البحث",en:"No member matches",de:"Kein Mitglied gefunden"},
  agPickMore:{ar:"و{n} آخرون — اكتب أكثر لتضييق البحث",en:"and {n} more — type more to narrow it",de:"und {n} weitere — weiter tippen zum Eingrenzen"},
  lfXp:{ar:"أرقام إضافية",en:"Extra numbers",de:"Weitere Nummern"},
  desc_bot_chats:{ar:"محادثات رقم بلكون على واتساب. اقرأ وردّ، أو تولَّ المحادثة ليسكت البوت مع هذا الرقم.",en:"Balkoun's WhatsApp chats. Read and reply, or take a chat over so the bot stays quiet with that number.",de:"Balkouns WhatsApp-Chats. Lesen und antworten oder übernehmen, damit der Bot schweigt."},
  desc_intake:{ar:"إعلانات وصلت برسالة (واتساب، تيليغرام، أو نص ملصوق في الموقع) وقرأها البوت. راجعها وانشرها من هنا.",en:"Listings that arrived by message (WhatsApp, Telegram or text pasted on the site), read by the bot. Review and publish them here.",de:"Per Nachricht eingegangene Anzeigen, vom Bot gelesen. Hier prüfen und veröffentlichen."},
  desc_intake_cfg:{ar:"تشغيل البوت وإيقافه، طريقة القراءة، الحدود، رسائل الترحيب، إشعاراتك، الاتصال، والسجل.",en:"Start and stop the bot, how it reads, limits, welcome messages, your alerts, connection and log.",de:"Bot starten/stoppen, Lesemodus, Grenzen, Willkommensnachrichten, Hinweise, Verbindung, Protokoll."},
  ikt_chats:{ar:"المحادثات",en:"Chats",de:"Chats"}, ikt_chatQ:{ar:"ابحث بالاسم أو الرقم…",en:"Search by name or number…",de:"Nach Name oder Nummer suchen…"},
  ikt_chatNone:{ar:"لا توجد محادثات.",en:"No chats.",de:"Keine Chats."}, ikt_pick:{ar:"اختر محادثة من القائمة",en:"Pick a chat from the list",de:"Chat aus der Liste wählen"},
  ikt_withBot:{ar:"البوت",en:"Bot",de:"Bot"}, ikt_withAdmin:{ar:"المشرف",en:"Admin",de:"Admin"},
  ikt_take:{ar:"تولَّ المحادثة",en:"Take over",de:"Übernehmen"}, ikt_taken:{ar:"المحادثة معك الآن، والبوت ساكت مع هذا الرقم",en:"The chat is yours now; the bot is quiet for this number",de:"Der Chat gehört Ihnen; der Bot schweigt"},
  ikt_byBot:{ar:"البوت",en:"Bot",de:"Bot"}, ikt_byYou:{ar:"أنت",en:"You",de:"Sie"}, ikt_loc:{ar:"موقع على الخريطة",en:"Location on the map",de:"Standort"},
  ikt_showImg:{ar:"عرض الصورة",en:"Show the photo",de:"Foto zeigen"}, ikt_media:{ar:"ملف ({t})",en:"File ({t})",de:"Datei ({t})"},
  ikt_chatEmpty:{ar:"لا رسائل.",en:"No messages.",de:"Keine Nachrichten."}, ikt_replyPH:{ar:"اكتب ردّك…",en:"Write your reply…",de:"Antwort schreiben…"}, ikt_send:{ar:"إرسال",en:"Send",de:"Senden"},
  ikt_sent:{ar:"أُرسلت الرسالة",en:"Message sent",de:"Nachricht gesendet"},
  ikt_replyHint:{ar:"عند الإرسال تصبح المحادثة معك ويسكت البوت مع هذا الرقم، حتى تضغط «أرجِع البوت» أو تكتب admin off.",en:"Sending makes the chat yours and quiets the bot for this number until you press «Hand back to the bot» or type admin off.",de:"Beim Senden übernehmen Sie den Chat; der Bot schweigt, bis Sie ihn zurückgeben oder admin off schreiben."},
  ikt_replyNoNum:{ar:"لم يُعرف رقم هذه المحادثة، فلن يسكت البوت تلقائياً عند الرد منها.",en:"This chat's number is unknown, so the bot is not quieted when you reply here.",de:"Nummer unbekannt: der Bot wird beim Antworten nicht stummgeschaltet."}
});
// the bot's log in plain words (owner, 2026-11-09); an event without a sentence shows its code and details
var IK_LOG_SAY={read_free:"ikl_readFree",read_mix_ai:"ikl_readMix",read:"ikl_read",published:"ikl_published",publish_failed:"ikl_pubFailed",guide_sent:"ikl_guide",
  admin_on:"ikl_adminOn",admin_off:"ikl_adminOff",admin_post:"ikl_adminPost",admin_cmd:"ikl_adminCmd",held_collect:"ikl_held",held_reply_blocked:"ikl_heldBlocked",
  quiet:"ikl_quiet",triage:"ikl_triage",draft_open:"ikl_draftOpen",new_by_sender:"ikl_newSender",photo_attached:"ikl_photo",admin_edit:"ikl_adminEdit",admin_delete:"ikl_adminDelete",
  reminded:"ikl_reminded",expired:"ikl_expired",expired_to_review:"ikl_toReview",unknown_reply:"ikl_unknown",cover_set:"ikl_cover",waha_down:"ikl_wahaDown",waha_up:"ikl_wahaUp",
  reply_failed:"ikl_replyFailed",read_failed:"ikl_readFailed",photo_failed:"ikl_photoFailed",admin_post_none:"ikl_postNone",confirm_by_words:"ikl_confirmWords",area_from_text:"ikl_areaText"};
function ikLogSay(l){ var k=IK_LOG_SAY[l.event]; if(!k) return ""; var dt=l.detail||{};
  var x=GX(k); if(l.event==="admin_cmd") x=x.replace("{c}",dt.cmd||""); if(l.event==="admin_post"||l.event==="published") x=x.replace("{r}",dt.ref||""); if(l.event==="quiet") x=x.replace("{r}",GX(dt.reason==="member"?"ikl_qMember":"ikl_qDirect"));
  return x.replace("{r}","").replace("{c}","") }
Object.assign(GX_T,{
  photoSetH:{ar:"صور الإعلانات",en:"Listing photos",de:"Anzeigen-Fotos"},
  photoSetHint:{ar:"أقصى عدد صور في الإعلان الواحد من الموقع والتطبيق (صفحة النشر وصفحة التعديل). البوت له حدّه الخاص في: البوت ← الحدود.",en:"The most photos an advertiser can add to one listing from the site and the app (post page and edit page). The bot has its own limit under Bot → Limits.",de:"So viele Fotos kann ein Inserent pro Anzeige über Website und App hinzufügen (Seite „Inserieren“ und „Bearbeiten“). Der Bot hat eine eigene Grenze unter Bot → Grenzen."},
  photoMaxNL:{ar:"عدد الصور لكل إعلان",en:"Photos per listing",de:"Fotos je Anzeige"},
  limMembersL:{ar:"للأعضاء",en:"For members",de:"Für Mitglieder"}, limAdminsL:{ar:"للمشرفين",en:"For admins",de:"Für Admins"},
  limAdminsHint:{ar:"رقم المشرفين يُطبَّق حين ينشر المشرف عبر «ادخل بحسابه»، أو بحسابه هو، أو يعدّل إعلاناً من اللوحة. لا يقلّ عن رقم الأعضاء.",en:"The admins' number applies when an admin posts through «Sign in as», with their own account, or edits a listing from the panel. It is never below the members' number.",de:"Die Admin-Zahl gilt, wenn ein Admin über „Als Nutzer anmelden“, mit dem eigenen Konto oder aus dem Panel heraus arbeitet. Sie liegt nie unter der Mitglieder-Zahl."},
  mediaLimNo:{ar:"حدود الصور والفيديو يغيّرها المشرف الرئيسي فقط، أو مشرف أُعطي صلاحية «تغيير حدود الصور والفيديو».",en:"Only the main admin changes the photo and video limits, or an admin given the «Change photo and video limits» permission.",de:"Die Foto- und Video-Grenzen ändert nur der Hauptadmin oder ein Admin mit der Berechtigung „Foto- und Video-Grenzen ändern“."},
  ikt_run:{ar:"التشغيل والتدخّل",en:"On/off and takeover",de:"Betrieb und Übernahme"}, ikt_read:{ar:"قراءة الإعلانات",en:"Reading listings",de:"Inserate lesen"},
  ikt_limits:{ar:"الحدود",en:"Limits",de:"Grenzen"}, ikt_welcome:{ar:"رسائل الترحيب",en:"Welcome messages",de:"Willkommensnachrichten"},
  ikt_notify:{ar:"إشعاراتي",en:"My alerts",de:"Meine Hinweise"}, ikt_connT:{ar:"الاتصال والاختبار",en:"Connection and test",de:"Verbindung und Test"},
  ikt_email:{ar:"البريد الإلكتروني",en:"Email",de:"E-Mail"},
  ikt_botOn:{ar:"البوت يعمل",en:"Bot is on",de:"Bot läuft"}, ikt_botOff:{ar:"البوت متوقف",en:"Bot is off",de:"Bot ist aus"},
  ikt_conn:{ar:"متصل",en:"connected",de:"verbunden"}, ikt_notConn:{ar:"غير متصل",en:"not connected",de:"nicht verbunden"},
  ikt_holdsN:{ar:"{n} محادثة مع المشرف",en:"{n} chat(s) with the admin",de:"{n} Chat(s) beim Admin"}, ikt_today:{ar:"اليوم: {n} إعلان",en:"Today: {n} listings",de:"Heute: {n} Inserate"},
  ikt_stop:{ar:"إيقاف البوت",en:"Stop the bot",de:"Bot stoppen"}, ikt_start:{ar:"تشغيل البوت",en:"Start the bot",de:"Bot starten"},
  ikt_stopAsk:{ar:"إيقاف البوت يعني أنه لن يرد على أحد في واتساب وتيليغرام حتى تشغّله من جديد. متابعة؟",en:"Stopping the bot means it answers no one on WhatsApp and Telegram until you start it again. Continue?",de:"Der Bot antwortet dann niemandem mehr auf WhatsApp und Telegram, bis Sie ihn wieder starten. Weiter?"},
  ikt_takeH:{ar:"التدخّل في محادثة",en:"Taking over a chat",de:"Einen Chat übernehmen"},
  ikt_takeHint:{ar:"من واتساب بلكون (الهاتف أو الكمبيوتر) اكتب داخل محادثة الشخص:<br><b class=\"ltr\">admin on</b> — يسكت البوت مع هذا الرقم فقط ويجمع ما يرسله في مسوّدة.<br><b class=\"ltr\">admin post</b> — ينشر المسوّدة مباشرة ويرسل للشخص رابط إعلانه.<br><b class=\"ltr\">admin off</b> — يرجع البوت للعمل مع هذا الرقم.<br>المحادثات الأخرى لا تتأثر.",
    en:"On Balkoun's WhatsApp (phone or computer), type inside the person's chat:<br><b class=\"ltr\">admin on</b> — the bot goes quiet for this number only and collects what they send into a draft.<br><b class=\"ltr\">admin post</b> — publishes the draft live and sends them the link.<br><b class=\"ltr\">admin off</b> — hands the chat back to the bot.<br>Other chats are not affected.",
    de:"Im WhatsApp von Balkoun (Handy oder Computer) im Chat der Person schreiben:<br><b class=\"ltr\">admin on</b> — der Bot schweigt nur für diese Nummer und sammelt alles in einem Entwurf.<br><b class=\"ltr\">admin post</b> — veröffentlicht den Entwurf und schickt den Link.<br><b class=\"ltr\">admin off</b> — gibt den Chat an den Bot zurück.<br>Andere Chats sind nicht betroffen."},
  ikt_holdHours:{ar:"يرجع البوت وحده بعد (ساعات) إذا نسيت admin off",en:"The bot returns by itself after (hours) if you forget admin off",de:"Der Bot kehrt nach (Stunden) selbst zurück, falls admin off vergessen wird"},
  ikt_holdsH:{ar:"محادثات معك الآن",en:"Chats with you now",de:"Chats gerade bei Ihnen"}, ikt_holdNone:{ar:"لا توجد محادثة مع المشرف الآن.",en:"No chat is with the admin now.",de:"Gerade kein Chat beim Admin."},
  ikt_holdSince:{ar:"منذ {t} · حتى {u}",en:"since {t} · until {u}",de:"seit {t} · bis {u}"}, ikt_release:{ar:"أرجِع البوت",en:"Hand back to the bot",de:"An den Bot zurückgeben"},
  ikt_released:{ar:"رجع البوت لهذه المحادثة",en:"The bot has this chat again",de:"Der Bot hat den Chat wieder"},
  ikt_waha:{ar:"واتساب بلكون (الخادم)",en:"Balkoun WhatsApp (server)",de:"Balkoun-WhatsApp (Server)"}, ikt_wahaOk:{ar:"متصل ويستقبل الرسائل",en:"Connected and receiving",de:"Verbunden und empfangsbereit"},
  ikt_wahaBad:{ar:"غير متصل ({s}). افتح لوحة الخادم وأعد ربط الرقم.",en:"Not connected ({s}). Open the server dashboard and relink the number.",de:"Nicht verbunden ({s}). Server öffnen und Nummer neu verbinden."},
  ikt_logErr:{ar:"الأخطاء والتنبيهات فقط",en:"Errors and warnings only",de:"Nur Fehler und Warnungen"}, ikt_logNone:{ar:"لا شيء هنا.",en:"Nothing here.",de:"Nichts hier."},
  ikl_readFree:{ar:"قرأ إعلاناً مجاناً",en:"Read a listing (free)",de:"Inserat gelesen (kostenlos)"}, ikl_readMix:{ar:"قرأ إعلاناً بالذكاء الاصطناعي (مختلط)",en:"Read a listing with AI (mixed)",de:"Mit KI gelesen (gemischt)"},
  ikl_read:{ar:"انتهت القراءة",en:"Reading done",de:"Lesen fertig"}, ikl_published:{ar:"نُشر إعلان {r}",en:"Published {r}",de:"Veröffentlicht {r}"},
  ikl_pubFailed:{ar:"لم يُنشر الإعلان",en:"Not published",de:"Nicht veröffentlicht"}, ikl_guide:{ar:"أرسل رسالة الترحيب",en:"Sent the welcome",de:"Willkommen gesendet"},
  ikl_adminOn:{ar:"المشرف تولّى المحادثة",en:"The admin took over the chat",de:"Admin hat übernommen"}, ikl_adminOff:{ar:"رجع البوت للمحادثة",en:"The bot has the chat again",de:"Bot wieder zuständig"},
  ikl_adminPost:{ar:"نُشر بأمر admin post {r}",en:"Published by admin post {r}",de:"Per admin post veröffentlicht {r}"}, ikl_adminCmd:{ar:"أمر المشرف: admin {c}",en:"Admin command: admin {c}",de:"Admin-Befehl: admin {c}"},
  ikl_held:{ar:"حفظ رسالة بصمت (المحادثة مع المشرف)",en:"Kept a message quietly (chat with the admin)",de:"Nachricht still gespeichert (beim Admin)"},
  ikl_heldBlocked:{ar:"منع رداً لأن المحادثة مع المشرف",en:"Held back a reply (chat with the admin)",de:"Antwort zurückgehalten (beim Admin)"},
  ikl_quiet:{ar:"لم يرد: {r}",en:"Did not answer: {r}",de:"Nicht geantwortet: {r}"}, ikl_qMember:{ar:"العضو مضبوط على «البوت لا يرد»",en:"member set to «bot silent»",de:"Mitglied auf «Bot stumm»"},
  ikl_qDirect:{ar:"راسلته الإدارة مباشرة مؤخراً",en:"the team wrote to them directly",de:"Team schrieb direkt"},
  ikl_triage:{ar:"صنّف رسالة",en:"Sorted a message",de:"Nachricht eingeordnet"}, ikl_draftOpen:{ar:"فتح مسوّدة جديدة",en:"Opened a new draft",de:"Neuer Entwurf"},
  ikl_newSender:{ar:"شخص جديد راسل البوت",en:"A new person wrote to the bot",de:"Neue Person schrieb"}, ikl_photo:{ar:"أُضيفت صورة",en:"Photo added",de:"Foto hinzugefügt"},
  ikl_adminEdit:{ar:"عُدّلت من اللوحة",en:"Edited in the panel",de:"Im Panel bearbeitet"}, ikl_adminDelete:{ar:"حُذفت من اللوحة",en:"Deleted in the panel",de:"Im Panel gelöscht"},
  ikl_reminded:{ar:"أرسل تذكيراً بالموافقة",en:"Sent a reminder",de:"Erinnerung gesendet"}, ikl_expired:{ar:"انتهت مسوّدة لم تكتمل",en:"An unfinished draft expired",de:"Entwurf abgelaufen"},
  ikl_toReview:{ar:"أُحيلت إليك (لم يؤكد المرسل خلال 3 أيام)",en:"Sent to you (no confirmation in 3 days)",de:"An Sie (3 Tage ohne Bestätigung)"},
  ikl_unknown:{ar:"رد على رقم غير مسجل",en:"Answered an unregistered number",de:"Unbekannte Nummer beantwortet"}, ikl_cover:{ar:"غيّر صورة الغلاف",en:"Changed the cover photo",de:"Titelbild geändert"},
  ikl_wahaDown:{ar:"انقطع اتصال واتساب بلكون",en:"Balkoun WhatsApp went down",de:"Balkoun-WhatsApp getrennt"}, ikl_wahaUp:{ar:"عاد اتصال واتساب بلكون",en:"Balkoun WhatsApp is back",de:"Balkoun-WhatsApp wieder da"},
  ikl_replyFailed:{ar:"لم يصل رد البوت",en:"A bot reply failed",de:"Antwort fehlgeschlagen"}, ikl_readFailed:{ar:"فشلت القراءة",en:"Reading failed",de:"Lesen fehlgeschlagen"},
  ikl_photoFailed:{ar:"لم تُحفظ صورة",en:"A photo was not saved",de:"Foto nicht gespeichert"}, ikl_postNone:{ar:"admin post: لا يوجد ما يُنشر",en:"admin post: nothing to publish",de:"admin post: nichts zu veröffentlichen"},
  ikl_confirmWords:{ar:"فهم الموافقة من كلام المرسل",en:"Understood a yes in the sender's words",de:"Zustimmung erkannt"}, ikl_areaText:{ar:"عرف المنطقة من النص",en:"Found the area in the text",de:"Gebiet aus Text erkannt"}
});
function wireAdminIntake(){
  if(ADM.tab==="intake_cfg" && !ADM._ikHoldsBusy && !ADM.ikHoldsLoaded){ ADM._ikHoldsBusy=true;
    rpc("bk_admin_intake_holds",{p_token:ADM.token}).then(function(r){ ADM.ikHolds=r||[]; ADM.ikHoldsLoaded=true; ADM._ikHoldsBusy=false; render() }).catch(function(){ ADM.ikHolds=[]; ADM.ikHoldsLoaded=true; ADM._ikHoldsBusy=false; render() }) }
  $$("[data-iktab]").forEach(function(b){ b.onclick=function(){ ADM.ikTab=this.dataset.iktab; render() } });
  if($("#ikChatList")){ if(!ADM.ikChats) ikChatsLoad(); if(ADM.ikChatSel && (!ADM.ikThread||ADM.ikThread.id!==ADM.ikChatSel)) ikThreadLoad(); ikChatsWire();
    if(!ADM._ikChatTimer) ADM._ikChatTimer=setInterval(function(){ if(!$("#ikChatList")){ clearInterval(ADM._ikChatTimer); ADM._ikChatTimer=null; return }
      // light on the WhatsApp server (1 GB, it also carries the bot): the open chat every 20 s, the list every minute
      if(document.visibilityState!=="visible") return; ADM._ikTick=(ADM._ikTick||0)+1; if(ADM._ikTick%3===0) ikChatsLoad(); if(ADM.ikChatSel) ikThreadLoad() },20000) }
  if($("#ikLogErr")) $("#ikLogErr").onchange=function(){ ADM.ikLogErr=this.checked; render() };
  var rm=$('#ikCfg [data-ikc="intake_read_mode"]'); if(rm) rm.onchange=function(){ var r0=$("#ikAiRow"); if(r0) r0.style.display=this.value==="free"?"none":"" };
  if($("#ikPower")) $("#ikPower").onclick=async function(){ var on=((ADM.ik||{}).cfg||{}).intake_enabled; on=on!==false&&on!=="false";
    if(on && !(await admAsk(GX("ikt_stopAsk")))) return; this.disabled=true;
    try{ await rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:{intake_enabled:!on}},p_country:"SY"}); admToast(on?GX("ikt_botOff"):GX("ikt_botOn")); ADM._ikLoaded=false; render() }
    catch(e){ admToast(e.message||"error","bad"); this.disabled=false } };
  $$("[data-ikrelease]").forEach(function(b){ b.onclick=async function(){ this.disabled=true;
    try{ await rpc("bk_admin_intake_hold",{p_token:ADM.token,p_chat_id:this.dataset.ikrelease,p_on:false}); admToast(GX("ikt_released")); ADM.ikHoldsLoaded=false; ADM._ikLoaded=false; render() }
    catch(e){ admToast(e.message||"error","bad"); this.disabled=false } } });
  if(!ADM._ikLoaded && ADM.tab!=="bot_chats"){ ADM._ikLoaded=true; ADM.ikErr=null;
    rpcScoped("bk_admin_intake",{p_token:ADM.token,p_country:admScope()}).then(async function(r){ r=r||{};
      // the badge counts every waiting draft; the list holds the latest 200 — fetch the older waiting ones so the two agree
      try{ var cn=r.counts||{}, ds=r.drafts||[], have={}; ds.forEach(function(x){ have[x.id]=1 });
        for(var st0 of ["review","failed"]){ if((+cn[st0]||0) > ds.filter(function(x){ return x.status===st0 }).length){
          var r2=await rpcScoped("bk_admin_intake",{p_token:ADM.token,p_country:admScope(),p_status:st0,p_limit:500});
          ((r2||{}).drafts||[]).forEach(function(x){ if(!have[x.id]){ have[x.id]=1; ds.push(x) } }) } }
        r.drafts=ds }catch(e2){}
      ADM.ik=r; render() }).catch(function(e){ ADM.ik=null; ADM.ikErr=e.message||"error"; render() });
    if(!ADM.ikStatus) intakeAdmin("status").then(function(r){ ADM.ikStatus=r; render() }).catch(function(e){ ADM.ikStatus={error:e.message||"error"}; render() }) }
  var reload=function(){ ADM._ikLoaded=false; render() };
  var busy=function(btn,on){ if(btn){ btn.disabled=on; btn.classList.toggle("busy",on) } };
  if($("#ikReload")) $("#ikReload").onclick=function(){ ADM.ikStatus=null; reload() };
  $$("[data-ikf-filter]").forEach(function(b){ b.onclick=function(){ ADM.ikFilter=this.dataset.ikfFilter; ADM.ikSel={}; if(ADM._show) delete ADM._show.ikmore; render() } });
  admWireMore();
  $$("[data-ikopen]").forEach(function(b){ b.onclick=function(){ ADM.ikOpen = String(ADM.ikOpen)===this.dataset.ikopen ? null : this.dataset.ikopen; render() } });
  if($("#ikSetupTg")) $("#ikSetupTg").onclick=async function(){ busy(this,true); try{ var r=await intakeAdmin("setup_telegram"); admToast("@"+(r.bot||"")+" ✓"); ADM.ikStatus=null; reload() }catch(e){ admToast(e.message||"error","bad"); busy(this,false) } };
  if($("#ikAdminCode")) $("#ikAdminCode").onclick=async function(){ busy(this,true); try{ await intakeAdmin("admin_code"); reload() }catch(e){ admToast(e.message||"error","bad"); busy(this,false) } };
  var tt=$("#ikTestText"); if(tt) tt.oninput=function(){ ADM.ikTestText=this.value };
  if($("#ikTestBtn")) $("#ikTestBtn").onclick=async function(){ var m=$("#ikTestMsg"), text=(ADM.ikTestText||"").trim(); if(text.length<10) return; busy(this,true); if(m) m.textContent=GX("qfBusy");
    try{ var r=await intakeAdmin("test_claude",{text:text,country:COUNTRY}); ADM.ikTest=(r.summary||"")+"\n\n"+JSON.stringify(r.fields,null,1)+(r.missing&&r.missing.length?"\nmissing: "+r.missing.join(", "):"")+"\ntokens in/out: "+(r.usage&&r.usage.in)+"/"+(r.usage&&r.usage.out); render() }
    catch(e){ if(m){ m.style.color="var(--danger)"; m.textContent=e.message||"error" } busy(this,false) } };
  if($("#ikNtfSave")) $("#ikNtfSave").onclick=async function(){ var m=$("#ikNtfMsg"), patch={}; busy(this,true);
    $$("#ikNtf [data-ikc]").forEach(function(i){ var k=i.dataset.ikc, ty=i.dataset.ikt; patch[k] = ty==="bool" ? !!i.checked : ty==="num" ? (i.value===""?null:+i.value) : (String(i.value).trim()===""?null:String(i.value).trim()) });
    try{ await saveGlobalExtras(patch); admToast(GX("ik_saved")); busy(this,false) }catch(e){ if(m){ m.style.color="var(--danger)"; m.textContent=e.message||"error" } busy(this,false) } };
  if($("#ikNtfTest")) $("#ikNtfTest").onclick=async function(){ var m=$("#ikNtfMsg"); busy(this,true); try{ var r=await intakeAdmin("notify_test"); if(m){ m.style.color=r.sent?"var(--ok)":"var(--danger)"; m.textContent=r.sent?GX("ik_ntfTestOk"):GX("ik_ntfNoChat") } }catch(e){ if(m){ m.style.color="var(--danger)"; m.textContent=e.message||"error" } } busy(this,false) };
  if($("#ikCfgSave")) $("#ikCfgSave").onclick=async function(){ var m=$("#ikCfgMsg"), patch={}; busy(this,true);
    $$("#ikCfg [data-ikc]").forEach(function(i){ var k=i.dataset.ikc, ty=i.dataset.ikt; patch[k] = ty==="bool" ? !!i.checked : ty==="num" ? (i.value===""?null:+i.value) : (String(i.value).trim()===""?null:String(i.value).trim()) });
    try{ await rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:patch},p_country:"SY"}); admToast(GX("ik_saved")); reload() }catch(e){ if(m){ m.style.color="var(--danger)"; m.textContent=e.message||"error" } busy(this,false) } };
  wireIkOwnerCombos();
  var collect=function(id){ var box=$('.ikdetail[data-ikid="'+id+'"]'); if(!box) return null; var fields={};
    box.querySelectorAll("[data-ikf]").forEach(function(i){ var k=i.dataset.ikf; if(i.dataset.ikbool) fields[k]=!!i.checked; else { var v=String(i.value).trim(); fields[k]= v===""?null:(i.type==="number"?+v:v) } });
    var x=((ADM.ik||{}).drafts||[]).filter(function(y){ return String(y.id)===String(id) })[0]||{}; var f0=x.fields||{};
    if(fields.governorate!==(f0.governorate==null?null:String(f0.governorate))){ fields.governorate_id=null; fields.area_id=null } else if(fields.area!==(f0.area==null?null:String(f0.area))) fields.area_id=null;
    // «للمشاركة» → a sale + the partnership tag; sale or rent → the tag comes off. Other amenities are kept as they are.
    var am0=Array.isArray(f0.amenities)?f0.amenities.slice():[], hasTag=am0.indexOf(SHARE_TAG)>-1;
    if(fields.deal==="share"){ fields.deal="sale"; if(!hasTag) fields.amenities=am0.concat([SHARE_TAG]) }
    else if(hasTag){ fields.amenities=am0.filter(function(a){ return a!==SHARE_TAG }) }
    var ag=box.querySelector("[data-ikag]"); return {fields:fields, owner: ag ? ag.value : undefined} };
  var saveDraft=async function(id){ var c=collect(id); if(!c) return; var patch={fields:c.fields}; if(c.owner!==undefined) Object.assign(patch, ikOwnerPatch(c.owner)); await rpc("bk_admin_intake_set",{p_token:ADM.token,p_id:+id,p_patch:patch}) };
  $$("[data-iksave]").forEach(function(b){ b.onclick=async function(){ var id=this.dataset.iksave, m=$("#ikMsg"+id); busy(this,true); try{ await saveDraft(id); admToast(GX("ik_saved")); reload() }catch(e){ if(m){ m.style.color="var(--danger)"; m.textContent=e.message||"error" } busy(this,false) } } });
  $$("[data-ikread]").forEach(function(b){ b.onclick=async function(){ var id=this.dataset.ikread, m=$("#ikMsg"+id); busy(this,true); if(m){ m.style.color="var(--grey)"; m.textContent=GX("qfBusy") } try{ await saveDraft(id); await intakeAdmin("read",{draft_id:+id,quiet:true}); reload() }catch(e){ if(m){ m.style.color="var(--danger)"; m.textContent=e.message||"error" } busy(this,false) } } });
  $$("[data-ikpub]").forEach(function(b){ b.onclick=async function(){ var p=this.dataset.ikpub.split(":"), m=$("#ikMsg"+p[0]);
    // no owner picked (a name typed but not clicked in the list clears itself): say so instead of a failed publish (2026-11-09)
    var c0=collect(p[0]); if(c0 && c0.owner===""){ if(m){ m.style.color="var(--danger)"; m.textContent=GX("ik_ownerPick") } var q=$('[data-ikownq="'+p[0]+'"]'); if(q) q.focus(); return }
    busy(this,true); if(m){ m.style.color="var(--grey)"; m.textContent=GX("qfBusy") }
    try{ await saveDraft(p[0]); var r=await intakeAdmin("publish",{draft_id:+p[0],status:p[1]}); admToast(GX("ik_pubDone").replace("{r}",r.ref||"")); syncAdminTodo(); reload() }catch(e){ if(m){ m.style.color="var(--danger)"; m.textContent=e.message||"error" } busy(this,false) } } });
  // bulk actions over the ticked drafts
  ADM.ikSel=ADM.ikSel||{};
  // the bar sticks just under the panel's own top bar while the list scrolls
  try{ var tb0=document.querySelector(".adm-top"); if(tb0) document.documentElement.style.setProperty("--ikbulk-top",Math.round(tb0.getBoundingClientRect().height)+"px") }catch(e){}
  $$("[data-ikchk]").forEach(function(c){ c.onchange=function(){ ADM.ikSel[this.dataset.ikchk]=this.checked; render() } });
  if($("#ikSelAll")) $("#ikSelAll").onchange=function(){ var on=this.checked; $$("[data-ikchk]").forEach(function(c){ ADM.ikSel[c.dataset.ikchk]=on }); render() };
  var selected=function(){ return Object.keys(ADM.ikSel).filter(function(k){ return ADM.ikSel[k] }) };
  var runBulk=async function(label, fn, keepSel){ var ids=selected(), m=$("#ikBulkMsg"), ok=0, bad=[]; if(!ids.length) return;
    for(var i=0;i<ids.length;i++){ if(m){ m.style.color="var(--grey)"; m.textContent=label+" "+(i+1)+"/"+ids.length } try{ await fn(ids[i]); ok++ }catch(e){ bad.push("#"+ids[i]+": "+(e.message||"error")) } }
    if(!keepSel) ADM.ikSel={}; admToast(GX("ik_bulkDone").replace("{n}",ok)+(bad.length?" · "+bad.length+" ✗":""), bad.length?"bad":undefined); if(bad.length) admAlert(bad.join("\n")); syncAdminTodo(); reload() };
  // the bulk bar: governorate and/or owner are only picked here; «طبّق على المحدد» writes both to every ticked draft.
  // The ticks stay, so the next step (publish) can follow at once.
  var bulkPicks=function(){ return {gov:($("#ikBulkGov")||{}).value||"", ag:($("#ikBulkAg")||{}).value||""} };
  var bulkSync=function(){ var b=$("#ikBulkApply"), p=bulkPicks(); if(b) b.disabled=!(selected().length && (p.gov||p.ag)) };
  if($("#ikBulkGov")) $("#ikBulkGov").addEventListener("change", bulkSync);
  if($("#ikBulkAg")) $("#ikBulkAg").addEventListener("change", bulkSync);
  var bulkInput=$('[data-ikownq="bulk"]'); if(bulkInput) bulkInput.addEventListener("input", function(){ setTimeout(bulkSync,0) });
  if($("#ikBulkApply")) $("#ikBulkApply").onclick=function(){ var p=bulkPicks(); if(!p.gov && !p.ag) return; if(!selected().length){ admToast(GX("ik_selectFirst"),"bad"); return }
    runBulk(GX("ik_apply"), function(id){ var patch={}; if(p.ag) Object.assign(patch, ikOwnerPatch(p.ag)); if(p.gov) patch.fields={governorate:p.gov,governorate_id:null,area_id:null}; return rpc("bk_admin_intake_set",{p_token:ADM.token,p_id:+id,p_patch:patch}) }, true) };
  var ikErr=function(code){ code=String(code||"error"); var k=code.replace(/^.*?:\s*/,""); return GX("ik_e_"+k)!=="ik_e_"+k?GX("ik_e_"+k):code };
  // an agency / governorate picked in the bar but not yet applied is applied on the way to publishing (no separate "apply" click needed)
  var bulkPub=function(status){ return async function(){ if(!(await admAsk(GX("ik_bulkPubQ").replace("{n}",selected().length)))) return;
    var ag=($("#ikBulkAg")||{}).value||"", gov=($("#ikBulkGov")||{}).value||"";
    runBulk(GX("ik_publishing"), async function(id){ var r;
      if(ag||gov){ var patch={}; if(ag) Object.assign(patch, ikOwnerPatch(ag)); if(gov) patch.fields={governorate:gov,governorate_id:null,area_id:null}; await rpc("bk_admin_intake_set",{p_token:ADM.token,p_id:+id,p_patch:patch}) }
      try{ r=await intakeAdmin("publish",{draft_id:+id,status:status}) }catch(e){ throw new Error(ikErr(e.message)) } if(r&&r.error) throw new Error(ikErr(r.error)) }) } };
  if($("#ikBulkPubP")) $("#ikBulkPubP").onclick=bulkPub("pending");
  if($("#ikBulkPubL")) $("#ikBulkPubL").onclick=bulkPub("live");
  if($("#ikBulkCancel")) $("#ikBulkCancel").onclick=async function(){ if(!(await admAsk(GX("ik_bulkCancelQ").replace("{n}",selected().length)))) return; runBulk(t("cancel"), function(id){ return rpc("bk_admin_intake_set",{p_token:ADM.token,p_id:+id,p_patch:{status:"cancelled"}}) }) };
  $$("[data-ikcancel]").forEach(function(b){ b.onclick=async function(){ var id=this.dataset.ikcancel; busy(this,true); try{ await rpc("bk_admin_intake_set",{p_token:ADM.token,p_id:+id,p_patch:{status:"cancelled"}}); reload() }catch(e){ admToast(e.message||"error","bad"); busy(this,false) } } });
  $$("[data-ikdel]").forEach(function(b){ b.onclick=async function(){ var id=this.dataset.ikdel; if(!(await admAsk(GX("ik_delConfirm")))) return; busy(this,true); try{ await rpc("bk_admin_intake_delete",{p_token:ADM.token,p_id:+id}); ADM.ikOpen=null; syncAdminTodo(); reload() }catch(e){ admToast(e.message||"error","bad"); busy(this,false) } } });
}

// ───────────── listings page (2026-10-02 redesign): one toolbar, pill filters, fixed-column table, side drawer, bulk bar ─────────────
// patterns: Shopify/Polaris index table + bulk actions, Stripe side drawer, Linear row rhythm, Material semantic status colours
function admWhen(iso){
  if(!iso) return ""; var d=new Date(iso), n=new Date(); if(isNaN(d)) return "";
  var hm=d.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"});
  if(d.toDateString()===n.toDateString()) return GX("whToday")+" "+hm;
  var y=new Date(n); y.setDate(n.getDate()-1); if(d.toDateString()===y.toDateString()) return GX("whYesterday")+" "+hm;
  return d.toLocaleDateString(L==="ar"?"ar-u-nu-latn":"en-GB",{day:"numeric",month:"short"}) + (d.getFullYear()!==n.getFullYear()?" "+d.getFullYear():"");
}
function admNormQ(s){ return String(s||"").toLowerCase().replace(/[أإآ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي").replace(/[ً-ْـ]/g,"").replace(/\s+/g," ").trim() }
function admStLabel(s){ return s==="paused"?GX("st_paused_adm"):s==="hidden"?GX("st_hidden"):s==="rejected"?GX("st_rejected"):(t("st_"+s)||s) }
function admTypeName(l){ return D.TYPES[l.property_type]?D.TYPES[l.property_type][li()]:(l.property_type||"") }
function admDealLabel(l){ return l.deal==="rent"?GX("lfForRent"):(Array.isArray(l.amenities)&&l.amenities.indexOf(SHARE_TAG)>-1)?GX("shareBadge"):GX("lfForSale") }
function admListTitle(l){ return admTypeName(l)+' '+admDealLabel(l)+(l.area?' · '+esc(l.area):(l.gov?' · '+esc(l.gov):''))+(l.area_m2?' · <span class="ltr">'+(+l.area_m2).toLocaleString("en")+'</span> '+t("sqm"):'') }
/* «أداء الإعلانات» (owner 2026-11-24): per listing, for a chosen period, the page views and each kind of contact click —
   «إظهار الرقم», call, WhatsApp, visit request — and saves; every listing, ranked by any column, a page at a time from the
   database (bk_admin_listing_perf). A row opens the listing in «كل الإعلانات» with its drawer. Read only. */
function admLpT(k){ var T={
  tab:{ar:"أداء الإعلانات",en:"Listing performance",de:"Anzeigen-Leistung"},
  hint:{ar:"لكل إعلان: كم مرة انفتح، وكم واحد كبس «إظهار الرقم» أو اتصل أو فتح الواتساب أو طلب معاينة، وكم واحد حفظه، بالفترة اللي بتختارها. اكبس على عنوان أي عمود لترتّب حسبه.",en:"Per listing: views, «show number», calls, WhatsApp, visit requests and saves for the chosen period. Click a column title to sort by it.",de:"Pro Anzeige: Aufrufe, Nummer zeigen, Anrufe, WhatsApp, Besichtigungen und Merken im gewählten Zeitraum. Spaltentitel klicken zum Sortieren."},
  views:{ar:"مشاهدات",en:"Views",de:"Aufrufe"}, reveal:{ar:"إظهار الرقم",en:"Show number",de:"Nummer"}, calls:{ar:"اتصال",en:"Calls",de:"Anrufe"},
  whatsapp:{ar:"واتساب",en:"WhatsApp",de:"WhatsApp"}, visit:{ar:"طلب معاينة",en:"Visit req.",de:"Besichtigung"}, saves:{ar:"حفظ",en:"Saves",de:"Gemerkt"},
  contacts:{ar:"كل التواصل",en:"All contacts",de:"Kontakte"}, all:{ar:"من الأول",en:"All time",de:"Gesamt"}, listing:{ar:"الإعلان",en:"Listing",de:"Anzeige"},
  none:{ar:"ما في إعلانات بهالبحث.",en:"No listings match.",de:"Keine Treffer."}, err:{ar:"ما قدرت جيب الأرقام",en:"Could not load the numbers",de:"Konnte nicht laden"},
  of:{ar:"إعلان",en:"listings",de:"Anzeigen"}};
  var x=T[k]; return x?(x[L]||x.ar):k }
function admLpKey(){ return JSON.stringify([ADM.lpDays==null?30:ADM.lpDays,(ADM.lpQ||"").trim(),ADM.lpSort||"views",admShown("lperf",50),admScope(),ADM._lpgRev||0]) }
function adminLperfBody(){
  var days=ADM.lpDays==null?30:ADM.lpDays, sort=ADM.lpSort||"views", P=ADM.lp||null, rows=(P&&P.rows)||[], tot=(P&&P.totals)||{};
  var tabs='<div class="arange">'+[1,7,30,90,365,0].map(function(d){ return '<button type="button" class="'+(days===d?"on":"")+'" data-lpdays="'+d+'"><span class="rl">'+(d?GX("r"+d):admLpT("all"))+'</span><span class="rs">'+(d?GX("rs"+d):admLpT("all"))+'</span></button>' }).join("")+'</div>';
  var cols=["views","reveal","calls","whatsapp","visit","saves"], n=function(v){ return '<span class="ltr">'+(+v||0).toLocaleString("en")+'</span>' };
  var tiles='<div class="lp-tiles">'+cols.map(function(k){ return '<button type="button" class="lp-tile'+(sort===k?' on':'')+'" data-lpsort="'+k+'"><b>'+n(tot[k])+'</b><span>'+admLpT(k)+'</span></button>' }).join("")+'</div>';
  var th=function(k){ return '<th><button type="button" class="lp-th'+(sort===k?' on':'')+'" data-lpsort="'+k+'">'+admLpT(k)+(sort===k?' ▼':'')+'</button></th>' };
  var body=!P?'<tr><td colspan="7" class="lnone">'+t("loading")+'</td></tr>':P.error?'<tr><td colspan="7" class="lnone">'+admLpT("err")+' — '+esc(P.error)+'</td></tr>':!rows.length?'<tr><td colspan="7" class="lnone">'+admLpT("none")+'</td></tr>':
    rows.map(function(l){ return '<tr class="lrow" data-lpopen="'+l.id+'" data-lpref="'+esc(l.ref||"")+'">'+
      '<td><div class="lt">'+(l.cover?'<img src="'+esc(l.cover)+'" alt="" loading="lazy">':'<span class="lph">'+GX("lfNoPhotos")+'</span>')+'<div class="ltt"><b>'+scopeFlag(l.country_code)+admListTitle(l)+'</b><small><span class="ltr">'+esc(l.ref||l.id)+'</span> · '+admStLabel(l.status)+' · '+esc(l.agency_name||l.poster_name||"")+'</small></div></div></td>'+
      cols.map(function(k){ return '<td class="lp-n'+(sort===k?' on':'')+'">'+n(l[k])+'</td>' }).join("")+'</tr>' }).join("");
  return '<div class="hintx" style="margin-bottom:10px">'+admLpT("hint")+'</div>'+
    '<div class="dash-top lp-range">'+tabs+'</div>'+tiles+
    '<div class="lbar" style="margin-top:12px"><span class="lcnt"><b class="ltr">'+(P&&P.total!=null?P.total:"…")+'</b> '+admLpT("of")+'</span><label class="lq">'+AICO.search+'<input id="lpQ" dir="auto" value="'+escOnce(ADM.lpQ||"")+'" placeholder="'+t("searchPH")+'" autocomplete="off"></label></div>'+
    '<div class="atable lp-table"><table><thead><tr><th>'+admLpT("listing")+'</th>'+cols.map(th).join("")+'</tr></thead><tbody>'+body+'</tbody></table></div>'+
    (P&&!P.error?admMoreBtn(+P.total||0,admShown("lperf",50),"lperf",50):'') }
function admLpCss(){ if(document.getElementById("admLpCss")) return; var st=document.createElement("style"); st.id="admLpCss";
  st.textContent=".lp-tiles{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-top:12px}@media (max-width:760px){.lp-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}}"+
    ".lp-tile{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:10px 12px;border:1px solid #E4E4E7;border-radius:10px;background:#fff;cursor:pointer;font:inherit;text-align:start}"+
    ".lp-tile b{font-size:20px;font-weight:700;color:#14213D}.lp-tile>span{font-size:12px;color:#5B6371}.lp-tile.on{border-color:#14213D;box-shadow:inset 0 0 0 1px #14213D}"+
    ".lp-table table{width:100%;border-collapse:collapse}.lp-table th,.lp-table td{padding:8px 10px;border-bottom:1px solid #E4E4E7;text-align:start;vertical-align:middle}"+
    ".lp-table td.lp-n{font-variant-numeric:tabular-nums;font-size:14px;white-space:nowrap}.lp-table td.lp-n.on{font-weight:700;color:#14213D}.lp-table tr.lrow{cursor:pointer}.lp-table tr.lrow:hover td{background:#F8FAFC}"+
    ".lp-th{background:none;border:0;padding:0;font:inherit;font-size:12px;font-weight:600;color:#5B6371;cursor:pointer;white-space:nowrap}.lp-th.on{color:#14213D}"+
    ".lp-table .lt img,.lp-table .lt .lph{width:44px;height:34px}"+
    ".adm .lp-tile b{font-size:20px;line-height:1.2}.adm .lp-range .arange{display:flex;flex-wrap:nowrap;overflow-x:auto;max-width:100%;scrollbar-width:none}.adm .lp-range .arange::-webkit-scrollbar{display:none}.adm .lp-range .arange button{flex:none;white-space:nowrap}"+
    "html.adm-dark .lp-tile{background:#1C2433;border-color:#2C3648}html.adm-dark .lp-tile b,html.adm-dark .lp-th.on,html.adm-dark .lp-table td.lp-n.on{color:#E6E9EF}html.adm-dark .lp-tile.on{border-color:#C4881F;box-shadow:inset 0 0 0 1px #C4881F}"+
    "html.adm-dark .lp-tile>span,html.adm-dark .lp-th{color:#9AA4B5}html.adm-dark .lp-table th,html.adm-dark .lp-table td{border-color:#2C3648}html.adm-dark .lp-table tr.lrow:hover td{background:#1C2433}";
  document.head.appendChild(st) }
function wireAdminLperf(){
  admLpCss();
  var k=admLpKey();
  if((!ADM.lp||ADM.lp.key!==k) && ADM._lpReq!==k){ ADM._lpReq=k;
    rpcScoped("bk_admin_listing_perf",{p_token:ADM.token,p_country:admScope(),p_days:ADM.lpDays==null?30:ADM.lpDays,p_q:(ADM.lpQ||"").trim()||null,p_sort:ADM.lpSort||"views",p_offset:0,p_limit:admShown("lperf",50)})
      .then(function(r){ if(ADM._lpReq!==k) return; ADM._lpReq=null; ADM.lp=Object.assign({key:k},r||{}); var hadF=document.activeElement&&document.activeElement.id==="lpQ"; render(); if(hadF) admRefocus("lpQ") })
      .catch(function(e){ if(ADM._lpReq!==k) return; ADM._lpReq=null; ADM.lp={key:k,error:e.message||String(e)}; render() }) }
  $$("[data-lpdays]").forEach(function(b){ b.onclick=function(){ ADM.lpDays=+this.dataset.lpdays; render() } });
  $$("[data-lpsort]").forEach(function(b){ b.onclick=function(){ ADM.lpSort=this.dataset.lpsort; render() } });
  var q=$("#lpQ"); if(q) q.oninput=function(){ var v=this.value; clearTimeout(ADM._lpqT); ADM._lpqT=setTimeout(function(){ ADM.lpQ=v; render(); admRefocus("lpQ") },250) };
  $$("[data-lpopen]").forEach(function(tr){ tr.onclick=function(){ var id=+this.dataset.lpopen, ref=this.dataset.lpref||String(id);
    ADM.lf={q:ref,status:"",gov:"",type:"",who:"",src:"",sort:"new",view:""}; ADM.listUser=null; ADM.lopen=id; admGo("listings"); scrollTo(0,0) } });
}
/* «طلبات المعاينة» (owner 2026-11-24, step 3): every «طلب معاينة» / «رسالة» a visitor sent from a listing page, the replies the
   two sides wrote in «رسائلي», and how each one reached the other side (Telegram / WhatsApp: sent, skipped because it
   arrived on Telegram, or failed). Read only — the conversations belong to the members, so no reply / delete here. */
function admInqT(k){ var T={
  tab:{ar:"طلبات المعاينة",en:"Visit requests",de:"Besichtigungen"},
  hint:{ar:"كل طلب معاينة أو رسالة بعتها زائر من صفحة إعلان، والردود اللي كتبوها الطرفين بـ«رسائلي»، وكيف وصلت كل رسالة. للعرض فقط.",en:"Every visit request or message a visitor sent from a listing page, the replies both sides wrote in «My messages», and how each one was delivered. View only.",de:"Jede Anfrage von einer Anzeigenseite, die Antworten beider Seiten und wie jede Nachricht zugestellt wurde. Nur Ansicht."},
  all:{ar:"الكل",en:"All",de:"Alle"}, fresh:{ar:"بلا رد",en:"No reply",de:"Ohne Antwort"}, replied:{ar:"تمّ الرد",en:"Replied",de:"Beantwortet"},
  visit:{ar:"طلب معاينة",en:"Visit request",de:"Besichtigung"}, message:{ar:"رسالة",en:"Message",de:"Nachricht"},
  from:{ar:"من",en:"From",de:"Von"}, to:{ar:"إلى",en:"To",de:"An"}, buyer:{ar:"المشتري",en:"Buyer",de:"Interessent"}, owner:{ar:"صاحب الإعلان",en:"Owner",de:"Inserent"},
  guest:{ar:"زائر بدون حساب",en:"Guest (no account)",de:"Gast"}, none:{ar:"ما في طلبات معاينة لهلق.",en:"No visit requests yet.",de:"Noch keine Anfragen."},
  pick:{ar:"اختار طلب من القائمة.",en:"Pick a request from the list.",de:"Anfrage auswählen."}, listing:{ar:"الإعلان",en:"Listing",de:"Anzeige"},
  replies:{ar:"ردود",en:"replies",de:"Antworten"}, tg:{ar:"تلغرام",en:"Telegram",de:"Telegram"}, wa:{ar:"واتساب",en:"WhatsApp",de:"WhatsApp"},
  ok:{ar:"وصلت",en:"sent",de:"gesendet"}, skip:{ar:"ما انبعتت (وصلت على تلغرام)",en:"skipped (arrived on Telegram)",de:"übersprungen (per Telegram)"},
  fail:{ar:"فشلت",en:"failed",de:"fehlgeschlagen"}, wait:{ar:"بالدور",en:"queued",de:"wartet"}, nosend:{ar:"ما انبعتت لا واتساب ولا تلغرام (الجرس بالموقع بس)",en:"No WhatsApp / Telegram (site bell only)",de:"Nur Glocke auf der Website"},
  shown:{ar:"آخر {n} من {t}",en:"Latest {n} of {t}",de:"Neueste {n} von {t}"}, err:{ar:"ما قدرت جيب الطلبات",en:"Could not load the requests",de:"Konnte nicht laden"}};
  var x=T[k]; return x?(x[L]||x.ar):k }
function admInqSent(list){ list=list||[]; if(!list.length) return '<div class="inq-sent"><span class="inq-chip">'+admInqT("nosend")+'</span></div>';
  return '<div class="inq-sent">'+list.map(function(c){ var ch=c.channel==="telegram"?admInqT("tg"):c.channel==="whatsapp"?admInqT("wa"):esc(c.channel||"");
    var st=c.status==="sent"?["ok","✓ "+admInqT("ok")]:c.status==="skipped_telegram"?["skip",admInqT("skip")]:c.status==="failed"?["bad","✕ "+admInqT("fail")]:["wait",admInqT("wait")];
    return '<span class="inq-chip inq-'+st[0]+'" title="'+esc(c.error||"")+'">'+ch+': '+st[1]+'</span>' }).join("")+'</div>' }
function adminInquiriesBody(){
  var D0=ADM.inq; if(!D0) return '<div class="done2"><b>'+t("loading")+'</b></div>'; if(D0.error) return '<div class="done2"><b>'+admInqT("err")+'</b><div class="hintx">'+esc(D0.error)+'</div></div>';
  var rows=D0.rows||[], f=ADM.inqF||"all";
  var shown=rows.filter(function(r){ var n=(r.thread||[]).length; return f==="fresh"?!n:f==="replied"?n>0:true });
  var sel=shown.filter(function(r){ return String(r.id)===String(ADM.inqSel) })[0]||shown[0]||null;
  var who=function(nm,no){ return esc(nm||admInqT("guest"))+(no?' <small class="ltr">('+esc(no)+')</small>':'') };
  var kindL=function(r){ return r.kind==="message"?admInqT("message"):admInqT("visit") };
  var lastText=function(r){ var th=r.thread||[]; return th.length?th[th.length-1].body:r.message };
  var rowHtml=function(r,on){ var n=(r.thread||[]).length;
    return '<div class="inbox-row'+(on?' on':'')+(n?' solved':'')+'" data-inqrow="'+r.id+'" data-row-text="'+esc([r.listing_ref,r.from_name,r.from_phone,r.to_name,r.to_agency,r.to_phone,r.message].join(" "))+'">'+
      '<div class="inbox-row-top">'+scopeFlag(r.country_code)+'<b>'+esc(r.from_name||admInqT("guest"))+' ← '+esc(r.to_agency||r.to_name||"")+'</b><span class="fbwhen">'+admWhen(r.last_at||r.created_at)+'</span></div>'+
      '<div class="inbox-row-sub"><span class="ltr">'+esc(r.listing_ref||"")+'</span> · '+kindL(r)+' · '+esc(String(lastText(r)||"").slice(0,60))+'</div>'+
      (n?'<span class="inbox-row-badge">'+admInqT("replied")+' · <span class="ltr">'+n+'</span> '+admInqT("replies")+'</span>':'')+'</div>' };
  var bubble=function(side,name,body,at,sent){ return '<div class="inq-msg inq-'+side+'"><div class="inq-meta"><b>'+name+'</b> · <span class="ltr">'+admWhen(at)+'</span></div><div class="inq-body">'+esc(body||"")+'</div>'+admInqSent(sent)+'</div>' };
  var detail=function(r){ var cc=String(r.country_code||"SY").toLowerCase(), href=(cc==="sy"?"":"/"+cc)+"/listing/"+r.listing_id;
    var place=[D.TYPES[r.property_type]?D.TYPES[r.property_type][li()]:"",r.area||r.gov].filter(Boolean).join(" · ");
    var buyer=admInqT("buyer")+': '+esc(r.from_name||admInqT("guest")), owner=admInqT("owner")+': '+esc(r.to_agency||r.to_name||"");
    return '<div class="fbtop"><span class="fbkind">'+kindL(r)+'</span><span class="fbwhen">'+admWhen(r.created_at)+'</span></div>'+
      (r.listing_id?'<div class="fbwho">'+admInqT("listing")+': <a href="'+href+'" target="_blank" rel="noopener" class="ltr" style="text-decoration:underline">'+esc(r.listing_ref||r.listing_id)+'</a>'+(place?' · '+esc(place):'')+(r.listing_status&&r.listing_status!=="live"?' · '+admStLabel(r.listing_status):'')+'</div>':'')+
      '<div class="fbwho">'+admInqT("from")+': '+who(r.from_name,r.from_member_no)+(r.from_phone?' · <span class="ltr">'+esc(r.from_phone)+'</span>':'')+'</div>'+
      '<div class="fbwho">'+admInqT("to")+': '+who(r.to_agency||r.to_name,r.to_member_no)+(r.to_agency&&r.to_name&&r.to_name!==r.to_agency?' <small>('+esc(r.to_name)+')</small>':'')+(r.to_phone?' · <span class="ltr">'+esc(r.to_phone)+'</span>':'')+'</div>'+
      '<div class="inq-thread">'+bubble("buyer",buyer,r.message,r.created_at,r.sent)+
        (r.thread||[]).map(function(m){ return m.sender==="owner"?bubble("owner",owner,m.body,m.created_at,m.sent):bubble("buyer",buyer,m.body,m.created_at,m.sent) }).join("")+'</div>' };
  var cnt=function(k){ return rows.filter(function(r){ var n=(r.thread||[]).length; return k==="fresh"?!n:k==="replied"?n>0:true }).length };
  return '<div class="hintx" style="margin-bottom:10px">'+admInqT("hint")+'</div>'+
   '<div class="inbox'+(window._admMobileDetail?' inbox-mobiledetail':'')+'">'+
    '<div class="inbox-list"><div class="msgfilters">'+["all","fresh","replied"].map(function(k){ return '<button class="mfbtn'+(f===k?" on":"")+'" data-inqf="'+k+'">'+admInqT(k)+' <span class="ltr">('+cnt(k)+')</span></button>' }).join("")+'</div>'+
     '<input id="aqinq" dir="auto" placeholder="'+t("searchPH")+'" class="asearch" style="margin:10px 0">'+
     (D0.total>rows.length?'<div class="hintx">'+admInqT("shown").replace("{n}",rows.length).replace("{t}",D0.total)+'</div>':'')+
     '<div class="inbox-rows" id="inboxRowsinq">'+(shown.length?shown.map(function(r){ return rowHtml(r, sel&&sel.id===r.id) }).join(""):'<div class="done2"><b>'+admInqT("none")+'</b></div>')+'</div></div>'+
    '<div class="inbox-detail">'+(sel?'<button class="ab inbox-back" data-inqback="1">‹ '+t("backToList")+'</button>'+detail(sel):'<div class="done2"><b>'+admInqT("pick")+'</b></div>')+'</div>'+
   '</div>' }
function admInqCss(){ if(document.getElementById("admInqCss")) return; var st=document.createElement("style"); st.id="admInqCss";
  st.textContent=".inq-thread{display:flex;flex-direction:column;gap:10px;margin-top:14px}"+
    ".inq-msg{max-width:86%;border-radius:12px;padding:10px 12px;border:1px solid #E4E4E7;background:#F7F8FA}"+
    ".inq-msg.inq-buyer{align-self:flex-start}.inq-msg.inq-owner{align-self:flex-end;background:#EEF1F7;border-color:#D9DFEA}"+
    ".inq-meta{font-size:12px;color:#5B6371;margin-bottom:4px}.inq-meta b{color:#22252A;font-weight:600}"+
    ".inq-body{font-size:14px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere;color:#22252A}"+
    ".inq-sent{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}"+
    ".inq-chip{font-size:11px;font-weight:600;border-radius:999px;padding:2px 8px;background:#EEF0F3;color:#5B6371}"+
    ".inq-chip.inq-ok{background:#EAF5EF;color:#2E7D5B}.inq-chip.inq-bad{background:#FAECEA;color:#B3271E}.inq-chip.inq-wait{background:#FDF3E1;color:#8A6522}"+
    "html.adm-dark .inq-msg{background:#1C2433;border-color:#2C3648}html.adm-dark .inq-msg.inq-owner{background:#22304A;border-color:#33425E}"+
    "html.adm-dark .inq-meta{color:#9AA4B5}html.adm-dark .inq-meta b,html.adm-dark .inq-body{color:#E6E9EF}"+
    "html.adm-dark .inq-chip{background:#2A3344;color:#AEB7C6}html.adm-dark .inq-chip.inq-ok{background:#16352A;color:#7FD1A8}html.adm-dark .inq-chip.inq-bad{background:#3A1E1C;color:#F0998F}html.adm-dark .inq-chip.inq-wait{background:#3A2F17;color:#E9C27A}";
  document.head.appendChild(st) }
function wireAdminInquiries(){
  admInqCss();
  if(!ADM._inqLoaded){ ADM._inqLoaded=true; rpcScoped("bk_admin_inquiries",{p_token:ADM.token,p_country:admScope(),p_limit:300}).then(function(r){ ADM.inq=r||{rows:[],total:0}; render() }).catch(function(e){ ADM.inq={error:e.message||String(e)}; render() }) }
  $$("[data-inqrow]").forEach(function(e){ e.onclick=function(){ ADM.inqSel=this.dataset.inqrow; window._admMobileDetail=true; render() } });
  $$("[data-inqf]").forEach(function(b){ b.onclick=function(){ ADM.inqF=this.dataset.inqf; ADM.inqSel=null; render() } });
  $$("[data-inqback]").forEach(function(b){ b.onclick=function(){ window._admMobileDetail=false; render() } });
  var q=$("#aqinq"); if(q) q.oninput=function(){ var v=this.value.trim(); $$("#inboxRowsinq [data-inqrow]").forEach(function(r){ r.style.display=(!v||admNormQ((r.dataset.rowText||"")+" "+r.textContent).indexOf(admNormQ(v))>-1)?"":"none" }) };
}
/* «كل الإعلانات» reads page by page from the database (owner 2026-11-24: the page said 500 while the site had 863 —
   bk_admin_data only sends its newest 500). Filters, search, sort and counts run in bk_admin_listings_page over every
   listing; «عرض المزيد» asks for a longer page. The deleted / duplicates views still use the loaded data. */
function admLpgKey(){ var f=ADM.lf||{}; return JSON.stringify([admScope(),f.q||"",f.status||"",f.gov||"",f.type||"",f.who||"",f.src||"",f.sort||"new",(ADM.listUser&&ADM.listUser.id)||"",admShown("lst"),(f.sort==="views"||f.sort==="contacts")?(ADM.range||7):0,ADM._lpgRev||0]) }
function admLpgFetch(){
  var k=admLpgKey(); if((ADM.lpg&&ADM.lpg.key===k) || ADM._lpgReq===k) return; ADM._lpgReq=k; var f=ADM.lf||{};
  rpcScoped("bk_admin_listings_page",{p_token:ADM.token,p_country:admScope(),p_f:{q:f.q||"",status:f.status||"",gov:f.gov||"",type:f.type||"",who:f.who||"",src:f.src||"",sort:f.sort||"new",user:(ADM.listUser&&ADM.listUser.id)||""},p_offset:0,p_limit:admShown("lst"),p_days:ADM.range||7})
    .then(function(r){ if(ADM._lpgReq!==k) return; ADM._lpgReq=null; ADM.lpg=Object.assign({key:k},r||{}); render() })
    .catch(function(e){ if(ADM._lpgReq!==k) return; ADM._lpgReq=null; ADM.lpg={key:k,err:e.message||String(e),rows:(ADM.lpg&&ADM.lpg.rows)||[],total:0,scope_total:0,facets:{}}; render() }) }
function admListingById(id){ if(id==null||id==="") return null; id=String(id); var a=((ADM.lpg&&ADM.lpg.rows)||[]).filter(function(l){ return String(l.id)===id })[0]; return a||(ADM.lcache&&ADM.lcache[id])||((ADM.data&&ADM.data.listings)||[]).filter(function(l){ return String(l.id)===id })[0]||null }
/* step 2 (2026-11-24): the panel's pickers (featured, home-page ad link, social, placements, engagements), the type counts
   and «delete all» ask the database (bk_admin_listings_page) instead of bk_admin_data's newest-500 list. Every row that
   comes back is kept in ADM.lcache so admListingById finds it. */
function admLq(f, limit, offset){ return rpc("bk_admin_listings_page",{p_token:ADM.token,p_country:admScope(),p_f:Object.assign({nofacets:true},f||{}),p_offset:offset||0,p_limit:limit||30,p_days:ADM.range||7})
  .then(function(r){ r=r||{}; ADM.lcache=ADM.lcache||{}; (r.rows||[]).forEach(function(l){ ADM.lcache[String(l.id)]=l }); r.rows=r.rows||[]; return r }) }
function admListingsEnsure(ids, cb){ ADM._lcReq=ADM._lcReq||{}; var miss=(ids||[]).filter(function(id){ return id!=null&&id!==""&&!admListingById(id)&&!ADM._lcReq[String(id)] }).map(String);
  if(!miss.length) return; miss.forEach(function(id){ ADM._lcReq[id]=1 });
  admLq({ids:miss}, miss.length).then(function(){ (cb||render)() }).catch(function(){}) }
function admRefocus(id){ var el=document.getElementById(id); if(!el) return; try{ el.removeAttribute("readonly"); el.focus(); el.setSelectionRange(el.value.length,el.value.length) }catch(e){} }
// the home-page ad's «linked listing»: a search box over every listing (was a <select> of the newest 500); the picked id goes
// into the hidden data-hsa field and a bubbling change event saves it through the inspector's own handler
function hsLinkSearch(q){ if(!document.getElementById("hsLinkDrop")) return; var my=(window._hsLinkSeq=(window._hsLinkSeq||0)+1);
  admLq({q:(q||"").trim(),sort:"livefirst"},30).then(function(r){ if(my!==window._hsLinkSeq) return; var d=document.getElementById("hsLinkDrop"); if(!d) return;
    d.innerHTML=r.rows.length?r.rows.map(function(l){ return '<div class="chipsel-opt" data-hslinkpick="'+l.id+'">'+esc(String(l.ref||l.id))+' — '+esc(String(l.agency_name||l.poster_name||""))+' ('+admPrice(l.price_usd)+')'+(l.status!=="live"?' · '+admStLabel(l.status):'')+'</div>' }).join(""):'<div class="chipsel-empty">'+t("noResultsFor")+'</div>';
    d.classList.add("on") }).catch(function(){}) }
function hsLinkSet(id){ var h=document.getElementById("hsLinkVal"); if(!h) return; h.value=id==null?"":String(id); h.dispatchEvent(new Event("change",{bubbles:true})) }
if(!window._hsLinkWired){ window._hsLinkWired=true;
  document.addEventListener("input",function(e){ if(e.target&&e.target.id==="hsLinkQ"){ var v=e.target.value; clearTimeout(window._hsLinkT); window._hsLinkT=setTimeout(function(){ hsLinkSearch(v) },220) } });
  document.addEventListener("focusin",function(e){ if(e.target&&e.target.id==="hsLinkQ") hsLinkSearch("") });
  document.addEventListener("click",function(e){ var t0=e.target; if(!t0||!t0.closest) return; var o=t0.closest("[data-hslinkpick]");
    if(o){ e.stopPropagation(); e.preventDefault(); hsLinkSet(o.dataset.hslinkpick); return }
    if(t0.closest("#hsLinkClear")){ e.preventDefault(); hsLinkSet(""); return }
    if(!t0.closest("#hsLinkQ")){ var d=document.getElementById("hsLinkDrop"); if(d) d.classList.remove("on") } }, true); }
function admListingsFiltered(d){
  var all=(d.listings||[]); var f=ADM.lf=ADM.lf||{q:"",status:"",gov:"",type:"",who:"",src:"",sort:"new",view:""};
  if(ADM.lstatus){ f.status=ADM.lstatus; ADM.lstatus=null }                       // a bell / dashboard jump pre-filters by status
  if(!f.view){ var P=ADM.lpg, rws=(P&&P.rows)||[]; return {all:rws, LL:rws, f:f, S:ADM.lstats||{}, P:P||null} }   // the database page (see admLpgFetch)
  if(ADM.listUser&&ADM.listUser.id) all=all.filter(function(l){ return l.poster_id===ADM.listUser.id });
  var q=admNormQ(f.q);
  var LL=all.filter(function(l){
    if(f.status && l.status!==f.status) return false;
    if(f.gov && (l.gov||"")!==f.gov) return false;
    if(f.type && l.property_type!==f.type) return false;
    if(f.who && (l.agency_name||l.poster_name||"")!==f.who) return false;
    if(f.src==="bot" && !l.via) return false; if(f.src==="site" && l.via) return false;
    if(q){ var hay=admNormQ([l.ref,l.id,l.gov,l.area,l.poster_name,l.agency_name,l.poster_phone,l.contact_phone,admTypeName(l),l.price_usd,admStLabel(l.status)].join(" ")); if(hay.indexOf(q)<0) return false }
    return true });
  var S=ADM.lstats||{};
  LL.sort(function(a,b){ var A=S[a.id]||{},B=S[b.id]||{}; if(f.sort==="views") return (+B.views||0)-(+A.views||0); if(f.sort==="contacts") return (+B.contacts||0)-(+A.contacts||0); if(f.sort==="price") return (+b.price_usd||0)-(+a.price_usd||0); return new Date(b.created_at)-new Date(a.created_at) });
  return {all:all, LL:LL, f:f, S:S};
}
function adminListingsBody(d){
  var R=admListingsFiltered(d), all=R.all, LL=R.LL, f=R.f, S=R.S, srv=!f.view, P=R.P||{}, PF=P.facets||{};
  var uniq=function(fn){ var m={}; all.forEach(function(x){ var k=fn(x); if(k) m[k]=(m[k]||0)+1 }); return Object.keys(m).sort(function(a,b){ return m[b]-m[a] }).map(function(k){ return [k,k,m[k]] }) };
  var fct=function(key){ return (PF[key]||[]).map(function(it){ return [it[0],it[0],it[1]] }) };   // [[value, count]] from the server → pill items
  var allN=srv?(+P.scope_total||0):all.length, totN=srv?(+P.total||0):LL.length;
  var pill=function(key,label,items,cur,id){ return '<label class="lfc'+(cur?' on':'')+'"><span>'+label+':</span><select data-lf="'+key+'"'+(id?' id="'+id+'"':'')+'><option value="">'+GX("lfAll")+'</option>'+items.map(function(it){ return '<option value="'+escOnce(it[0])+'"'+(cur===it[0]?' selected':'')+'>'+esc(it[1])+(it[2]!=null?' ('+it[2]+')':'')+'</option>' }).join("")+'</select></label>' };
  var stItems=["pending","live","hidden","rejected","sold","rented","expired","removed"].map(function(k){ var n=srv?(+((PF.status||{})[k])||0):all.filter(function(l){ return l.status===k }).length; return n?[k,admStLabel(k),n]:null }).filter(Boolean);
  var tyItems=(srv?fct("type"):uniq(function(l){ return l.property_type })).map(function(it){ return [it[0], D.TYPES[it[0]]?D.TYPES[it[0]][li()]:it[0], it[2]] });
  var sortItems=[["new",GX("sortNewest")],["views",GX("sortViews")],["contacts",GX("sortContacts")],["price",GX("lfSortPrice")]];
  var pend=srv?(+P.pending||0):all.filter(function(l){ return l.status==="pending" }).length;
  var anyF=f.q||f.status||f.gov||f.type||f.who||f.src||f.view;
  ADM.lsel=ADM.lsel||{}; var vis={}; LL.forEach(function(l){ vis[l.id]=1 }); Object.keys(ADM.lsel).forEach(function(k){ if(!vis[k]) delete ADM.lsel[k] });
  var selIds=Object.keys(ADM.lsel).filter(function(k){ return ADM.lsel[k] }), nSel=selIds.length; ADM._lvis=LL.slice(0,admShown("lst")).map(function(l){ return l.id });
  var open=ADM.lopen?(LL.filter(function(l){ return l.id===ADM.lopen })[0]||all.filter(function(l){ return l.id===ADM.lopen })[0]||admListingById(ADM.lopen)):null; if(!open && !(srv && (!R.P || R.P.key!==admLpgKey()))) ADM.lopen=null;   // keep it while the page is still loading (opened from «أداء الإعلانات»)
  var rowHtml=function(l){ var sel=!!ADM.lsel[l.id];
    return '<tr class="lrow'+(sel?' sel':'')+(ADM.lopen===l.id?' open':'')+'" data-lrow="'+l.id+'">'+
      '<td class="lchk"><input type="checkbox" data-lsel="'+l.id+'"'+(sel?' checked':'')+' aria-label="select"></td>'+
      '<td><div class="lt">'+(l.cover?'<img src="'+esc(l.cover)+'" alt="" loading="lazy">':'<span class="lph">'+GX("lfNoPhotos")+'</span>')+'<div class="ltt"><b>'+scopeFlag(l.country_code)+admListTitle(l)+(l.is_featured?' <i class="lstar" title="'+t("featuredBadgeDefault")+'">★</i>':'')+'</b>'+
        '<small><span class="ltr">'+esc(l.ref||l.id)+'</span>'+(l.area&&l.gov?' · '+esc(l.gov):'')+(l.photos?' · 📷 <span class="ltr">'+l.photos+'</span>':'')+(l.via?' · <em class="lbot">'+GX("lfBot")+'</em> '+(l.via==="telegram"?"Telegram":l.via==="whatsapp"?"WhatsApp":esc(l.via)):'')+'</small></div></div></td>'+
      '<td><span class="st st-'+l.status+'">'+admStLabel(l.status)+'</span></td>'+
      '<td class="lprice">'+(l.price_usd!=null&&l.price_usd!==""&&!isNaN(+l.price_usd)?'<span class="ltr">'+admPrice(l.price_usd)+'</span>':'<small>'+GX("lfPOR")+'</small>')+'</td>'+
      '<td class="lwho">'+esc(l.agency_name||l.poster_name||"—")+(l.agency_name&&l.poster_name&&l.agency_name!==l.poster_name?'<small>'+esc(l.poster_name)+'</small>':(l.poster_phone?'<small class="ltr">'+esc(l.poster_phone)+'</small>':''))+'</td>'+
      '<td class="lwhen"><span class="ltr">'+admWhen(l.created_at)+'</span></td></tr>' };
  var rows=LL.slice(0,admShown("lst")).map(rowHtml).join(""), moreHtml=admMoreBtn(totN,admShown("lst"),"lst");
  var thead='<tr><th><input type="checkbox" id="lselAll"'+(ADM._lvis.length&&nSel===ADM._lvis.length?' checked':'')+' aria-label="select all"></th><th>'+GX("colListing")+'</th><th>'+t("status")+'</th><th>'+GX("price")+'</th><th>'+GX("lfWho")+'</th><th>'+GX("colDate")+'</th></tr>';
  var tbody=rows||'<tr><td colspan="6" class="lnone">'+(srv&&!R.P?t("loading"):srv&&P.err?esc(P.err):GX("lfNone"))+'</td></tr>', viewHint='', showBulk=true, cntN=totN;
  var q=admNormQ(f.q);
  if(f.view==="deleted"){
    // the deleted-listings log: who deleted each listing (owner / admin / with the account) and the reason given
    showBulk=false;
    var dl=(ADM.ldel||[]).filter(function(x){ if(!q) return true; var hay=admNormQ([x.ref,x.listing_id,x.gov,x.area,x.poster_name,x.poster_phone,x.admin_name,x.reason,x.note,x.price_usd].join(" ")); return hay.indexOf(q)>-1 });
    cntN=dl.length;
    var byL=function(x){ return x.deleted_by==="owner"?'<span class="st st-live">'+GX("ldelOwner")+'</span>':x.deleted_by==="admin"?'<span class="st st-removed">'+GX("ldelAdmin")+'</span>'+(x.admin_name?' <small>'+esc(x.admin_name)+'</small>':''):x.deleted_by==="account"?'<span class="st st-hidden">'+GX("ldelAccount")+'</span>':'<span class="st">'+GX("ldelSystem")+'</span>' };
    var rsn=function(x){ var r=x.reason?(GX_T["delR_"+x.reason]?GX("delR_"+x.reason):esc(x.reason)):""; var s=(r?'<b>'+r+'</b>':'')+(x.note?'<div class="usub">'+esc(x.note)+'</div>':''); return s||'<span class="udash">—</span>' };
    thead='<tr><th></th><th>'+GX("colListing")+'</th><th>'+GX("ldelBy")+'</th><th>'+GX("price")+'</th><th>'+GX("lfWho")+'</th><th>'+GX("ldelCol")+'</th></tr>';
    tbody= ADM.ldel==null ? '<tr><td colspan="6" class="lnone">'+t("loading")+'</td></tr>' : ADM.ldelErr ? '<tr><td colspan="6" class="lnone">'+esc(ADM.ldelErr)+'</td></tr>' : !dl.length ? '<tr><td colspan="6" class="lnone">'+GX("ldelNone")+'</td></tr>'
      : dl.slice(0,admShown("ldel")).map(function(x){ var tn=D.TYPES[x.property_type]?D.TYPES[x.property_type][li()]:(x.property_type||"");
        return '<tr class="lrow"><td class="lchk"></td><td><div class="lt"><div class="ltt"><b>'+scopeFlag(x.country_code)+esc(tn)+' '+(x.deal==="rent"?GX("lfForRent"):GX("lfForSale"))+(x.area?' · '+esc(x.area):(x.gov?' · '+esc(x.gov):''))+(x.area_m2?' · <span class="ltr">'+(+x.area_m2).toLocaleString("en")+'</span> '+t("sqm"):'')+'</b>'+
          '<small><span class="ltr">'+esc(x.ref||x.listing_id)+'</span> · '+admStLabel(x.status||"")+(x.views?' · 👁 <span class="ltr">'+x.views+'</span>':'')+(x.posted_at?' · '+GX("colDate")+' <span class="ltr">'+admWhen(x.posted_at)+'</span>':'')+'</small></div></div></td>'+
          '<td>'+byL(x)+'<div class="usub">'+rsn(x)+'</div></td>'+
          '<td class="lprice">'+(x.price_usd!=null?'<span class="ltr">'+admPrice(x.price_usd)+'</span>':'<small>'+GX("lfPOR")+'</small>')+'</td>'+
          '<td class="lwho">'+esc(x.poster_name||"—")+(x.poster_phone?'<small class="ltr">'+esc(x.poster_phone)+'</small>':'')+'</td>'+
          '<td class="lwhen"><span class="ltr">'+admWhen(x.deleted_at)+'</span></td></tr>' }).join("");
    viewHint='<div class="hintx" style="margin:0 0 10px">'+GX("ldelHint")+'</div>'; moreHtml=admMoreBtn(dl.length,admShown("ldel"),"ldel");
  } else if(f.view==="dupes"){
    // likely duplicates: the server returns (listing, shared key) pairs; cluster them (union-find) and show each group with the normal rows,
    // so the drawer, selection and bulk delete all work on them
    var byId={}; all.forEach(function(l){ byId[String(l.id)]=l });
    var parent={}, kinds={}, keyFirst={};
    var find=function(a){ while(parent[a]!==a){ parent[a]=parent[parent[a]]; a=parent[a] } return a }, uni=function(a,b){ a=find(a); b=find(b); if(a!==b) parent[a]=b };
    (ADM.ldup||[]).forEach(function(p){ var id=String(p.listing_id); if(!(id in parent)) parent[id]=id; if(keyFirst[p.key]) uni(id,keyFirst[p.key]); else keyFirst[p.key]=id; (kinds[id]=kinds[id]||{})[p.kind]=1 });
    Object.keys(parent).forEach(function(id){ if(!byId[id]){ var x0=admListingById(id); if(x0) byId[id]=x0 } });
    var missD=Object.keys(parent).filter(function(id){ return !byId[id] }); if(missD.length) admListingsEnsure(missD);   // older than the newest 500
    var groups={}; Object.keys(parent).forEach(function(id){ var r=find(id); (groups[r]=groups[r]||[]).push(id) });
    var clusters=Object.keys(groups).map(function(r){ return groups[r].filter(function(id){ return byId[id] }) }).filter(function(c){ return c.length>1 });
    if(q) clusters=clusters.filter(function(c){ return c.some(function(id){ var l=byId[id]; return admNormQ([l.ref,l.id,l.gov,l.area,l.poster_name,l.agency_name,l.poster_phone,l.contact_phone,admTypeName(l),l.price_usd].join(" ")).indexOf(q)>-1 }) });
    clusters.forEach(function(c){ c.sort(function(a,b){ return new Date(byId[a].created_at)-new Date(byId[b].created_at) }) });
    clusters.sort(function(a,b){ return b.length-a.length });
    ADM.ldupN=ADM.ldup?clusters.length:null; cntN=clusters.length;
    ADM._lvis=[]; vis={}; clusters.forEach(function(c){ c.forEach(function(id){ ADM._lvis.push(+id); vis[id]=1 }) });
    Object.keys(ADM.lsel).forEach(function(k){ if(!vis[k]) delete ADM.lsel[k] }); selIds=Object.keys(ADM.lsel).filter(function(k){ return ADM.lsel[k] }); nSel=selIds.length;
    thead='<tr><th><input type="checkbox" id="lselAll"'+(ADM._lvis.length&&nSel===ADM._lvis.length?' checked':'')+' aria-label="select all"></th><th>'+GX("colListing")+'</th><th>'+t("status")+'</th><th>'+GX("price")+'</th><th>'+GX("lfWho")+'</th><th>'+GX("colDate")+'</th></tr>';
    tbody= ADM.ldup==null ? '<tr><td colspan="6" class="lnone">'+t("loading")+'</td></tr>' : ADM.ldupErr ? '<tr><td colspan="6" class="lnone">'+esc(ADM.ldupErr)+'</td></tr>' : !clusters.length ? '<tr><td colspan="6" class="lnone">'+GX("dupNone")+'</td></tr>'
      : clusters.slice(0,admShown("ldup")).map(function(c,i){ var kd={}; c.forEach(function(id){ Object.keys(kinds[id]||{}).forEach(function(k){ kd[k]=1 }) }); var lab=Object.keys(kd).map(function(k){ return k==="text"?GX("dupKindText"):GX("dupKindPoster") }).join(" · ");
          return '<tr class="ldgrp"><td colspan="6" style="background:rgba(120,130,150,.12);font-size:13px;padding:8px 12px"><b>'+GX("dupGroup")+' <span class="ltr">'+(i+1)+'</span></b> · <span class="ltr">'+c.length+'</span> · <small>'+lab+'</small></td></tr>'+c.map(function(id){ return rowHtml(byId[id]) }).join("") }).join("");
    viewHint='<div class="hintx" style="margin:0 0 10px">'+GX("dupHint")+'</div>'; moreHtml=admMoreBtn(clusters.length,admShown("ldup"),"ldup");
  }
  return (ADM.listUser?'<div class="ulchip"><span>'+GX("uListChip").replace("{n}",esc(ADM.listUser.name||""))+' · <b class="ltr">'+allN+'</b></span><button type="button" class="ab" id="ulClear">✕ '+GX("uListAll")+'</button></div>':'')+
   '<div class="lbar"><span class="lcnt"><b class="ltr">'+cntN+'</b>'+(!f.view&&totN!==allN?' / <span class="ltr">'+allN+'</span>':'')+' '+(f.view==="deleted"?GX("lfDeletedV"):f.view==="dupes"?GX("dupGroup"):t("listingsTab"))+(pend&&!f.view?'<span class="lpend">· '+GX("lfPendingN").replace("{n}",pend)+'</span>':'')+'</span>'+
     '<label class="lq">'+AICO.search+'<input id="aqL" dir="auto" value="'+escOnce(ADM._lqPend?ADM._lqV:(f.q||""))+'" placeholder="'+t("searchPH")+'" autocomplete="off"></label>'+rangeTabs()+
     '<span title="'+esc(GX("countsOnHint"))+'" style="display:inline-flex;align-items:center;gap:8px;font-size:13px;white-space:nowrap">'+GX("countsOnL")+'<label class="xswitch"><input type="checkbox" id="lCountsOn"'+(SXb("listing_counts_on",true)?" checked":"")+'><i></i></label></span></div>'+
   '<div class="lfilters">'+pill("view",GX("lfView"),[["deleted",GX("lfDeletedV"),ADM.ldel?ADM.ldel.length:null],["dupes",GX("lfDupesV"),ADM.ldupN!=null?ADM.ldupN:null]],f.view)+
     (f.view?'':pill("status",GX("lfStatus"),stItems,f.status,"afStatus")+pill("gov",GX("lfGov"),srv?fct("gov"):uniq(function(l){ return l.gov }),f.gov)+pill("type",GX("lfType"),tyItems,f.type)+pill("who",GX("lfWho"),srv?fct("who"):uniq(function(l){ return l.agency_name||l.poster_name }),f.who)+
     pill("src",GX("lfSrc"),[["bot",GX("lfBot"),srv?(+PF.bot||0):all.filter(function(l){ return l.via }).length],["site",GX("lfSite"),srv?(+PF.site||0):all.filter(function(l){ return !l.via }).length]],f.src)+pill("sort",GX("lfSort"),sortItems,f.sort!=="new"?f.sort:""))+
     (anyF?'<button type="button" class="lfclear" id="lfClear">'+GX("lfClear")+'</button>':'')+'</div>'+viewHint+
   '<div class="lpage'+(open?' has-drawer':'')+'"><div class="ltbl">'+
     (showBulk&&nSel?'<div class="lbulk"><span><b class="ltr">'+nSel+'</b> '+GX("lfSelected")+'</span><button type="button" class="lx" id="lselNone">✕ '+GX("lfUnsel")+'</button><span class="sp"></span>'+
       '<button type="button" class="ab" data-lbulk="live">'+GX("lfBulkLive")+'</button><button type="button" class="ab" data-lbulk="hidden">'+GX("lfBulkHide")+'</button><button type="button" class="ab bad" data-lbulk="del">'+GX("lfBulkDel")+'</button></div>':'')+
     '<table>'+
     '<colgroup><col style="width:36px"><col><col style="width:132px"><col style="width:112px"><col style="width:150px"><col style="width:104px"></colgroup>'+
     '<thead>'+thead+'</thead>'+
     '<tbody id="aListBody">'+tbody+'</tbody></table>'+moreHtml+
   '</div>'+(open?admListingDrawer(open,S[open.id]||{}):'')+'</div>';
}
// ── the advertiser card (2026-12-03, owner's pick «أ»): who posted the listing, the two daily buttons (راسل · إعلاناته)
// and everything else under «⋯». The same card sits at the top of the member drawer. Buttons the admin has no right to are
// left out (the server checks again). A bot listing with no member gets the yellow card: link it to a member or make one.
var OWN_T={sec:{ar:"المعلن",en:"Advertiser",de:"Inserent"},dm:{ar:"راسل",en:"Message",de:"Nachricht"},list:{ar:"إعلاناته",en:"Listings",de:"Anzeigen"},
  more:{ar:"المزيد",en:"More",de:"Mehr"},open:{ar:"افتح ملف العضو",en:"Open member file",de:"Mitgliedsakte öffnen"},edit:{ar:"تعديل بياناته",en:"Edit details",de:"Daten bearbeiten"},
  agency:{ar:"بيانات المكتب",en:"Office details",de:"Büro-Daten"},agMk:{ar:"إنشاء مكتب له…",en:"Create an office for them…",de:"Büro für ihn anlegen…"},notify:{ar:"إرسال إشعار داخل الموقع",en:"Send a site notification",de:"Benachrichtigung senden"},
  pub:{ar:"صفحته العامة",en:"Public page",de:"Öffentliche Seite"},rate:{ar:"قيّمه",en:"Rate",de:"Bewerten"},special:{ar:"صلاحيات خاصة",en:"Special rights",de:"Sonderrechte"},
  loginas:{ar:"ادخل بحسابه",en:"Sign in as this member",de:"Als Mitglied anmelden"},pw:{ar:"تغيير كلمة المرور",en:"Change password",de:"Passwort ändern"},
  block:{ar:"حظر العضو",en:"Block member",de:"Mitglied sperren"},unblock:{ar:"فكّ الحظر",en:"Unblock",de:"Entsperren"},del:{ar:"حذف نهائي…",en:"Delete for good…",de:"Endgültig löschen…"},
  danger:{ar:"منطقة الخطر",en:"Danger zone",de:"Gefahrenzone"},
  nouser:{ar:"بلا حساب عضو",en:"No member account",de:"Kein Mitgliedskonto"},sender:{ar:"رقم المرسل",en:"Sender number",de:"Absendernummer"},
  link:{ar:"اربطه بعضو…",en:"Link to a member…",de:"Mit Mitglied verknüpfen…"},mk:{ar:"أنشئ عضواً بهذا الرقم",en:"Create a member with this number",de:"Mitglied mit dieser Nummer anlegen"},
  linkPH:{ar:"ابحث بالاسم أو الرقم أو رقم العضوية",en:"Search by name, phone or member no.",de:"Name, Telefon oder Mitgliedsnr."},
  linkQ:{ar:"ربط الإعلان {r} بالعضو «{n}»؟ سيظهر الإعلان باسمه في الموقع وفي «إعلاناتي» عنده.",en:"Link listing {r} to «{n}»? It will show under their name on the site and in their own listings.",de:"Anzeige {r} mit «{n}» verknüpfen?"},
  linked:{ar:"تم ربط الإعلان بالعضو",en:"Listing linked to the member",de:"Anzeige verknüpft"},noHit:{ar:"لا يوجد عضو بهذا البحث",en:"No member matches",de:"Kein Treffer"},
  copied:{ar:"نُسخ الرقم",en:"Number copied",de:"Nummer kopiert"},copy:{ar:"انسخ الرقم",en:"Copy number",de:"Nummer kopieren"},
  ads:{ar:"إعلان",en:"listings",de:"Anzeigen"},live:{ar:"منشور",en:"live",de:"live"},seen:{ar:"آخر دخول",en:"Last seen",de:"Zuletzt"},
  bot:{ar:"بوت",en:"Bot",de:"Bot"},verified:{ar:"موثّق",en:"verified",de:"verifiziert"},blocked:{ar:"محظور",en:"Blocked",de:"Gesperrt"},
  his:{ar:"إعلاناته",en:"Their listings",de:"Seine Anzeigen"}};
function ownT(k){ return aaL(OWN_T[k]) }
// who owns an office page: the agencies list is loaded once in the background the first time a card needs it
function ownHasAg(u){
  if(u.account_type==="agency") return true;
  if(!ADM_AG && can("agencies") && !ADM._agOwn){ ADM._agOwn=true; rpcScoped("bk_admin_agencies",{p_token:ADM.token,p_country:admScope()}).then(function(r){ if(!ADM_AG){ ADM_AG=r||[]; render() } }).catch(function(){ ADM._agOwn=false }) }
  return (ADM_AG||[]).some(function(a){ return a.user_id===u.id });
}
function ownUser(id){ return id?((ADM.data&&ADM.data.users)||[]).filter(function(u){ return u.id===id })[0]||null:null }
function ownMi(attrs,icon,label,cls){ return '<button type="button" role="menuitem" class="own-mi'+(cls?' '+cls:'')+'" '+attrs+'><span class="own-ic" aria-hidden="true">'+icon+'</span><span>'+label+'</span></button>' }
// the «⋯» list. ctx "listing": everything (the member drawer is one tap away); ctx "member": the drawer already shows the file
// and its own danger row, so those two parts are left out here
function ownMenu(u,nm,ctx){
  var id=u.id, n=' data-name="'+esc(nm)+'"', inL=ctx==="listing", a=[], s=[], d=[];
  if(inL && canTab("users")) a.push(ownMi('data-uown="'+id+'" data-uact="open"','👤',ownT("open")));
  if(can("users_edit")) a.push(ownMi((inL?'data-uown="'+id+'" data-uact="edit"':'data-uedit="'+id+'"'),'✏️',ownT("edit")));
  // «بيانات المكتب» only for a member who has an office page (by account type, or a page in the agencies list: 5 pages belong to plain members);
  // anyone else gets «إنشاء مكتب له…» at the end of the group, so it never reads as if he already were an office
  var hasAg=ownHasAg(u);
  if(can("agencies") && hasAg) a.push(ownMi('data-uagency="'+id+'"'+n,'🏢',ownT("agency")));
  if(can("notify")) a.push(ownMi('data-umsg="'+id+'"','🔔',ownT("notify")));
  a.push(ownMi('data-byuser="'+id+'"'+n,'↗',ownT("pub")));
  if(can("users_edit")) a.push(ownMi((inL?'data-uown="'+id+'" data-uact="rate"':'data-arate="'+id+'"'),'★',ownT("rate")));
  if(can("agencies") && !hasAg) a.push(ownMi('data-uagency="'+id+'"'+n,'🏢',ownT("agMk")));
  if(can("login_as")) s.push(ownMi('data-uloginas="'+id+'"'+n+' title="'+esc(GX("uLoginAsHint"))+'"','🔑',ownT("loginas")));
  if(can("passwords")) s.push(ownMi((inL?'data-uown="'+id+'" data-uact="pw"':'data-apw="'+id+'"'),'🔒',ownT("pw")));
  if(inL){
    if(can("users_edit")) d.push(ownMi('data-ablock="'+id+'" data-on="'+(u.blocked?"0":"1")+'"',u.blocked?'✓':'⛔',u.blocked?ownT("unblock"):ownT("block"),u.blocked?'':'bad'));
    if(ADM.isSuper) d.push(ownMi('data-adeluser="'+id+'"'+n,'🗑',ownT("del"),'bad'));
  }
  return '<div class="own-menu" role="menu" hidden>'+a.join("")+(s.length?'<div class="own-mh">'+ownT("special")+'</div>'+s.join(""):'')+(d.length?'<div class="own-msep"></div>'+d.join(""):'')+'</div>';
}
function ownCopyChip(phone){ return phone?'<button type="button" class="own-chip own-copy" data-owncopy="'+esc(phone)+'" title="'+esc(ownT("copy"))+'"><span class="ltr">'+esc(phone)+'</span><span aria-hidden="true">⧉</span></button>':'' }
// u = the member row (ADM.data.users) when the panel has it; o = what the listing itself knows (name, phone, office)
function ownCard(uid,o,ctx){
  o=o||{}; var u=ownUser(uid)||(uid?{id:uid,name:o.name||"",listings:null}:null);
  if(!u) return ownCardNone(o)+ownCss();
  var nm=((u.name||"")+" "+(u.family_name||"")).trim()||o.name||"—", a=(ADM.uact||{})[u.id]||{}, d=a.last_seen_at?new Date(a.last_seen_at):null;
  var acct=u.account_type==="agency"?GX("acctAgency"):u.account_type==="broker"?GX("acctBroker"):"";
  var title=o.agency&&ctx==="listing"?o.agency:nm, sub=[];
  if(o.agency&&ctx==="listing"&&o.agency!==nm) sub.push(esc(nm));
  if(u.member_no) sub.push('<span class="ltr">'+esc(u.member_no)+'</span>');
  var phone=u.phone||o.phone||"", n=u.listings, chips=[ownCopyChip(phone)];
  if(n!=null) chips.push('<span class="own-chip"><b class="ltr">'+n+'</b> '+ownT("ads")+(a.live_listings!=null?' · <span class="ltr">'+a.live_listings+'</span> '+ownT("live"):'')+'</span>');
  if(ctx==="listing" && (d||a.last_seen_at===null)) chips.push('<span class="own-chip">'+ownT("seen")+': '+(d?when(d.toISOString()):GX("never"))+'</span>');
  var nameEl=(ctx==="listing"&&canTab("users"))?'<button type="button" class="own-nm" data-uown="'+u.id+'" data-uact="open">'+esc(title)+'</button>':'<b class="own-nm">'+esc(title)+'</b>';
  var main=[];
  if(can("users_view")||can("campaigns")) main.push('<button type="button" class="ab ok own-b" data-udm="'+u.id+'" data-name="'+esc(nm)+'">💬 '+ownT("dm")+'</button>');
  if(can("listings_view")) main.push('<button type="button" class="ab own-b" data-ulist="'+u.id+'" data-name="'+esc(nm)+'">'+ownT("list")+(n!=null?' ('+n+')':'')+'</button>');
  return ownCss()+'<div class="own'+(u.blocked?' own-blk':'')+'">'+
    (ctx==="listing"?'<div class="own-top">'+avatar(u.avatar_url,nm,40)+'<div class="own-id"><div class="own-l1">'+nameEl+(acct?'<span class="own-tag">'+esc(acct)+'</span>':'')+(u.blocked?'<span class="own-tag own-tbad">'+ownT("blocked")+'</span>':'')+'</div>'+(sub.length?'<div class="own-sub">'+sub.join(" · ")+'</div>':'')+'</div></div>':'')+
    '<div class="own-facts">'+chips.join("")+'</div>'+
    '<div class="own-row">'+main.join("")+'<button type="button" class="ab own-more" data-ownmore aria-haspopup="true" aria-expanded="false" title="'+esc(ownT("more"))+'" aria-label="'+esc(ownT("more"))+'">⋯</button></div>'+
    ownMenu(u,nm,ctx)+'</div>';
}
// the listing came in through the bot and belongs to no member: say so plainly, and offer the two ways out
function ownCardNone(o){
  var phone=o.phone||"";
  return '<div class="own own-none"><div class="own-top"><span class="own-q" aria-hidden="true">؟</span><div class="own-id"><div class="own-l1"><b class="own-nm">'+(o.name?esc(o.name):ownT("nouser"))+'</b><span class="own-tag">'+(o.via?ownT("bot")+' · '+(o.via==="telegram"?"Telegram":o.via==="whatsapp"?"WhatsApp":esc(o.via)):ownT("nouser"))+'</span></div>'+
    (o.name?'<div class="own-sub">'+ownT("nouser")+'</div>':'')+'</div></div>'+
    (phone?'<div class="own-facts"><span class="own-chip">'+ownT("sender")+'</span>'+ownCopyChip(phone)+'</div>':'')+
    (o.lid&&can("listings_edit")?'<div class="own-row">'+'<button type="button" class="ab ok own-b" data-ownlink="'+o.lid+'">'+ownT("link")+'</button>'+(can("users_edit")?'<button type="button" class="ab own-b" data-ownmk="'+o.lid+'" data-phone="'+esc(phone)+'">'+ownT("mk")+'</button>':'')+'</div>'+
      '<div class="own-pick" data-ownpick="'+o.lid+'" hidden><input type="search" class="own-pq" data-ownq="'+o.lid+'" autocomplete="off" placeholder="'+esc(ownT("linkPH"))+'"><div class="own-hits" data-ownhits="'+o.lid+'"></div></div>':'')+
  '</div>';
}
// open the member drawer (users page) from a listing, optionally straight on «edit» / «rate» / «password»
async function ownOpenMember(id,what){
  var u=ownUser(id);
  ADM.userLevelFilter=""; ADM.userActFilter=""; ADM.uQ=""; ADM.userBlockedFilter=(u&&u.is_house)?"test":"";
  ADM.userOpen=id; ADM.rateTarget=null; ADM.pwTarget=null; ADM.uEdit=null;
  if(what==="rate"){ ADM.rateTarget=id; ADM.rateStars=0; ADM.rateMsg="" }
  if(what==="pw"){ ADM.pwTarget=id; ADM.pwMsg="" }
  if(what==="edit"){ ADM.uEdit=id; ADM.uEditData=null; ADM.uEditMsg=""; ADM.uEditLoading=true }
  await admGo("users");
  if(what==="edit"){ try{ ADM.uEditData=(await rpc("bk_admin_get_user",{p_token:ADM.token,p_user:id}))||{} }catch(err){ ADM.uEditMsg=err.message||"error" } ADM.uEditLoading=false; render() }
  setTimeout(function(){ var dr=document.getElementById("uDrawer"); if(dr&&dr.scrollIntoView&&what&&what!=="open"){ var p=dr.querySelector("#astarpick,#aNew,#ueName"); if(p) p.scrollIntoView({block:"center"}) } },60);
}
async function ownLink(lid,uid){
  var l=admListingById(lid)||{}, u=ownUser(uid)||{}, nm=((u.name||"")+" "+(u.family_name||"")).trim()||u.member_no||"—";
  if(!(await admAsk(ownT("linkQ").replace("{r}",l.ref||lid).replace("{n}",nm)))) return;
  try{ await rpc("bk_admin_edit_listing",{p_token:ADM.token,p_id:+lid,p_patch:{user_id:uid}});
    if(ADM.lcache) delete ADM.lcache[String(lid)]; ADM._lpgRev=(ADM._lpgRev||0)+1; ADM.uListings=null; admToast(ownT("linked")); await adminLoad() }
  catch(e){ admToast(e,"bad") }
}
function ownWire(){
  $$("[data-ownmore]").forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var m=b.closest(".own").querySelector(".own-menu"); if(!m) return; var open=m.hidden;
    $$(".own-menu").forEach(function(x){ x.hidden=true }); $$("[data-ownmore]").forEach(function(x){ x.setAttribute("aria-expanded","false") });
    m.hidden=!open; b.setAttribute("aria-expanded",open?"true":"false"); if(open){ var f=m.querySelector(".own-mi"); if(f) f.focus() } } });
  // «ادخل بحسابه» asks «اكبس مرة تانية» on the first tap, so the list must stay open for that second tap (2026-12-04: it closed, nothing happened)
  $$(".own-menu .own-mi").forEach(function(x){ x.addEventListener("click",function(){ setTimeout(function(){ if(x._aaSure || x.disabled) return; var m=x.closest(".own-menu"); if(m) m.hidden=true },0) }) });
  $$("[data-uown]").forEach(function(b){ b.onclick=function(){ ownOpenMember(b.dataset.uown,b.dataset.uact||"open") } });
  $$("[data-owncopy]").forEach(function(b){ b.onclick=function(){ admCopy(b.dataset.owncopy,ownT("copied")) } });
  $$("[data-ownlink]").forEach(function(b){ b.onclick=function(){ var p=document.querySelector('[data-ownpick="'+b.dataset.ownlink+'"]'); if(!p) return; p.hidden=!p.hidden; if(!p.hidden){ var q=p.querySelector("input"); if(q){ q.focus(); q.dispatchEvent(new Event("input")) } } } });
  $$("[data-ownq]").forEach(function(q){ q.oninput=function(){
    var lid=q.dataset.ownq, box=document.querySelector('[data-ownhits="'+lid+'"]'); if(!box) return;
    var v=(q.value||"").trim().toLowerCase(), digits=v.replace(/\D/g,"");
    var hits=((ADM.data&&ADM.data.users)||[]).filter(function(u){ if(u.role==="admin") return false; if(!v) return false;
      var hay=((u.name||"")+" "+(u.family_name||"")+" "+(u.member_no||"")).toLowerCase(); return hay.indexOf(v)>-1 || (digits.length>=3 && String(u.phone||"").replace(/\D/g,"").indexOf(digits)>-1) }).slice(0,8);
    box.innerHTML=!v?'':!hits.length?'<div class="hintx">'+ownT("noHit")+'</div>':hits.map(function(u){ var nm=((u.name||"")+" "+(u.family_name||"")).trim()||"—";
      return '<button type="button" class="own-hit" data-ownpickto="'+u.id+'" data-lid="'+lid+'"><b>'+esc(nm)+'</b><span class="ltr">'+esc(u.member_no||"")+'</span><span class="ltr">'+esc(u.phone||"")+'</span></button>' }).join("");
    box.querySelectorAll("[data-ownpickto]").forEach(function(h){ h.onclick=function(){ ownLink(h.dataset.lid,h.dataset.ownpickto) } }) } });
  $$("[data-ownmk]").forEach(function(b){ b.onclick=function(){ var lid=b.dataset.ownmk;
    admAddMember({phone:b.dataset.phone||"",onCreated:function(id){ if(id) ownLink(lid,id) }}) } });
  if(!window._ownDocWired){ window._ownDocWired=true;   // tap outside or Escape closes an open «⋯» list
    document.addEventListener("click",function(e){ if(e.target && e.target.isConnected===false) return; if(e.target.closest&&e.target.closest(".own-menu,[data-ownmore]")) return; $$(".own-menu").forEach(function(x){ if(!x.hidden){ x.hidden=true; var b=x.closest(".own").querySelector("[data-ownmore]"); if(b) b.setAttribute("aria-expanded","false") } }) });
    document.addEventListener("keydown",function(e){ if(e.key!=="Escape") return; $$(".own-menu").forEach(function(x){ if(!x.hidden){ x.hidden=true; var b=x.closest(".own").querySelector("[data-ownmore]"); if(b){ b.setAttribute("aria-expanded","false"); b.focus() } } }) }) }
}
function ownCss(){ return '<style>'+
  // phone: the member/listing drawer is a sheet glued to the bottom; in the app it ran under the Android buttons (2026-12-04)
  '@media(max-width:1100px){.ldrawer{padding-bottom:calc(12px + max(env(safe-area-inset-bottom,0px),var(--safe-area-inset-bottom,0px)))}}'+
  '.own{margin:0 16px 4px;border:1px solid var(--p-line,#e3e3e3);border-radius:10px;padding:12px;background:var(--p-surface,#fff)}'+
  '.own-top{display:flex;gap:10px;align-items:center;margin-bottom:10px}.own-top .avatar,.own-top img{flex:none}.own-id{min-width:0;flex:1}'+
  '.own-l1{display:flex;flex-wrap:wrap;align-items:center;gap:6px}'+
  '.own-nm{font:700 14.5px/1.35 inherit;font-family:inherit;color:var(--navy,#14213D);background:none;border:0;padding:0;margin:0;text-align:start;overflow-wrap:anywhere}'+
  'button.own-nm{cursor:pointer;text-decoration:underline;text-underline-offset:3px;text-decoration-color:rgba(20,33,61,.35)}button.own-nm:hover{text-decoration-color:currentColor}'+
  '.own-tag{white-space:nowrap;font-size:11px;font-weight:700;border-radius:6px;padding:1px 7px;background:#FDF1D8;color:#8A5A00}.own-tag.own-tbad{background:#FDE7E5;color:#B42318}'+
  '.own-sub{font-size:12.5px;color:var(--p-ink2,#616161);margin-top:2px}'+
  '.own-facts{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}'+
  '.own-chip{display:inline-flex;align-items:center;gap:6px;font:12px/1.4 inherit;font-family:inherit;background:var(--p-sel,#f1f1f1);color:var(--p-ink,#303030);border:0;border-radius:6px;padding:3px 8px;margin:0}'+
  'button.own-chip{cursor:pointer}button.own-chip:hover{background:#e6e6e6}'+
  '.own-row{display:flex;gap:8px;align-items:stretch}.adm .own .own-row .ab{margin:0;min-height:34px}.own-row .own-b{flex:1;justify-content:center;white-space:nowrap}'+
  '.adm .own .own-row .own-more{flex:none;width:42px;padding:0 0 6px;justify-content:center;font-size:22px;font-weight:700;line-height:1;letter-spacing:1px}.adm .own .own-row .own-more[aria-expanded=true]{background:var(--p-sel,#f1f1f1)}'+
  '.own-menu{margin-top:8px;border:1px solid var(--p-line,#e3e3e3);border-radius:10px;padding:6px;background:var(--p-surface,#fff);box-shadow:0 8px 24px rgba(20,33,61,.10)}'+
  '.own-mi{display:flex;width:100%;align-items:center;gap:10px;padding:9px 10px;border:0;background:none;border-radius:6px;font:13.5px/1.3 inherit;font-family:inherit;color:var(--p-ink,#303030);text-align:start;cursor:pointer;margin:0}'+
  '.own-mi:hover,.own-mi:focus-visible{background:var(--p-hover,#f7f7f7);outline:none}.own-mi.bad{color:#B42318}.own-ic{width:18px;text-align:center;flex:none}'+
  '.own-mh{font-size:11px;color:var(--p-ink3,#8a8a8a);padding:8px 10px 2px}.own-msep{border-top:1px solid var(--p-line2,#ebebeb);margin:6px 0}'+
  '.own-none{background:#FFF8E6;border-color:#F0DCA8}.own-q{width:40px;height:40px;border-radius:50%;background:#8A5A00;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;flex:none}'+
  '.own-pick{margin-top:10px}.own-pq{width:100%;box-sizing:border-box}.own-hits{display:grid;gap:4px;margin-top:6px}'+
  '.own-hit{display:flex;gap:10px;align-items:center;flex-wrap:wrap;text-align:start;padding:8px 10px;border:1px solid var(--p-line,#e3e3e3);border-radius:8px;background:var(--p-surface,#fff);font:13px inherit;font-family:inherit;cursor:pointer;margin:0;color:var(--p-ink,#303030)}.own-hit:hover{background:var(--p-hover,#f7f7f7)}.own-hit span{color:var(--p-ink2,#616161);font-size:12px}'+
  '.own-blk{border-color:#F3C5C0}'+
  '.ld-dz{margin:14px 16px 0;border-top:1px dashed #E4B4B0;padding-top:10px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.ld-dz>b{font-size:12px;color:#B42318}.ld-dz .ab{margin:0}'+
  'html.adm-dark .own,html.adm-dark .own-menu,html.adm-dark .own-hit{background:hsla(222,27%,16%,1);border-color:hsla(222,20%,25%,1)}html.adm-dark .own-nm{color:#E6E9EF}'+
  'html.adm-dark .own-chip{background:#2A3344;color:#D5DBE5}html.adm-dark button.own-chip:hover,html.adm-dark .own-mi:hover,html.adm-dark .own-mi:focus-visible,html.adm-dark .own-hit:hover,html.adm-dark .own-more[aria-expanded=true]{background:#2F3A4E}'+
  'html.adm-dark .own-mi{color:#E6E9EF}html.adm-dark .own-mi.bad,html.adm-dark .ld-dz>b{color:#F0998F}html.adm-dark .own-sub,html.adm-dark .own-hit span{color:#9AA4B5}'+
  'html.adm-dark .own-tag{background:#3A2F17;color:#E9C27A}html.adm-dark .own-tag.own-tbad{background:#3A1E1C;color:#F0998F}'+
  'html.adm-dark .own-none{background:#2E2715;border-color:#5A4A22}html.adm-dark .ld-dz{border-color:#5A2C28}'+
'</style>' }
function admListingDrawer(l,ls){
  var cc=String(l.country_code||"SY").toLowerCase(), pub=(cc==="sy"?"":"/"+cc)+"/listing/"+l.id;
  var deed=D.TABU[l.tabu]?D.TABU[l.tabu][li()]:(l.tabu||"—"), cond=(D.COND&&D.COND[l.condition])?D.COND[l.condition][li()]:((D.LANDC&&D.LANDC[l.condition])?D.LANDC[l.condition][li()]:"");
  var acts='<button class="ab" data-adopen="'+l.id+'">✏️ '+t("edit")+'</button>'+
    (l.status==="live"?'<button class="ab" data-pmopen="'+l.id+'">⭐ '+aaL({ar:"تمييز",en:"Feature",de:"Hervorheben"})+'</button>':'')+
    (l.status==="live"?'<button class="ab" data-apromo="'+l.id+'">📣 '+aaL({ar:"ترويج",en:"Promote",de:"Bewerben"})+'</button>':'')+
    (l.status==="pending"?'<button class="ab ok" data-alive="'+l.id+'">'+t("approve")+'</button><button class="ab bad" data-areject="'+l.id+'">'+GX("rejectBtn")+'</button>':'')+
    (l.status==="rejected"?'<button class="ab ok" data-alive="'+l.id+'">'+t("approve")+'</button>':'')+
    (l.status==="hidden"?'<button class="ab ok" data-alive="'+l.id+'">'+GX("unhide")+'</button>':'')+
    (l.status==="live"?'<button class="ab" data-apend="'+l.id+'">'+t("hide")+'</button>':'')+
    '<a class="ab" href="'+pub+'" target="_blank" rel="noopener">↗ '+GX("lfPublic")+'</a>'+
    (can("listings.delete")?'<button class="ab bad" data-adel="'+l.id+'">'+t("del")+'</button>':'');
  return '<aside class="ldrawer" id="lDrawer">'+
    '<div class="ld-hd"><span class="st st-'+l.status+'">'+admStLabel(l.status)+'</span><h2 class="ltr">'+esc(l.ref||l.id)+'</h2>'+(l.is_featured?'<span class="lstar" title="'+t("featuredBadgeDefault")+'">★</span>':'')+'<button type="button" class="lx" id="ldClose" aria-label="'+GX("lfClose")+'">✕</button></div>'+
    (l.cover?'<img class="ld-cover" src="'+esc(l.cover)+'" alt="">':'<div class="ld-cover ph">'+GX("lfNoPhotos")+'</div>')+
    '<div class="ld-acts">'+acts+'</div>'+
    '<div class="ld-sec">'+ownT("sec")+'</div>'+ownCard(l.poster_id,{name:l.poster_name,phone:l.poster_phone||l.contact_phone,agency:l.agency_name,via:l.via,lid:l.id},"listing")+
    '<div class="ld-sec">'+GX("lfData")+'</div><dl class="ld-kv">'+
      '<dt>'+GX("lfType")+'</dt><dd>'+admTypeName(l)+' · '+admDealLabel(l)+'</dd>'+
      '<dt>'+GX("price")+'</dt><dd class="ltr">'+admPrice(l.price_usd)+'</dd>'+
      '<dt>'+GX("lfSize")+'</dt><dd>'+(l.area_m2?'<span class="ltr">'+(+l.area_m2).toLocaleString("en")+'</span> '+t("sqm"):'—')+'</dd>'+
      (l.deal!=="rent"?'<dt>'+t("deed")+'</dt><dd>'+esc(deed)+'</dd>':'')+
      (cond?'<dt>'+GX("ik_f_cond")+'</dt><dd>'+esc(cond)+'</dd>':'')+
      '<dt>'+GX("lfPlace")+'</dt><dd>'+esc([l.gov,l.area].filter(Boolean).join(" – ")||"—")+'</dd>'+
      (function(){ var ou=ownUser(l.poster_id), op=(ou&&ou.phone)||l.poster_phone||""; return l.contact_phone&&String(l.contact_phone).replace(/\D/g,"")!==String(op).replace(/\D/g,"")?'<dt>'+GX("lfPhone")+'</dt><dd class="ltr">'+esc(l.contact_phone)+'</dd>':'' })()+
      (Array.isArray(l.extra_phones)&&l.extra_phones.length?'<dt>'+GX("lfXp")+'</dt><dd class="ltr">'+l.extra_phones.map(function(o){ return esc(String(o&&o.p||''))+' · '+[o&&o.call!==false?GX("xpCall"):"",o&&o.wa?"WhatsApp":""].filter(Boolean).join(" + ") }).join('<br>')+'</dd>':'')+
      '<dt>'+t("photos")+'</dt><dd class="ltr">'+(l.photos||0)+'</dd>'+
      '<dt>'+GX("lfCreated")+'</dt><dd><span class="ltr">'+admWhen(l.created_at)+'</span></dd>'+
    '</dl>'+
    '<div class="ld-sec">'+GX("lfPerf")+' · '+GX("r"+(ADM.range||7))+'</div><div class="ld-perf"><div><b class="ltr">'+(ls.views!=null?ls.views:"…")+'</b><span>'+GX("colViews")+'</span></div><div><b class="ltr">'+(ls.reveal!=null?ls.reveal:"…")+'</b><span>'+admLpT("reveal")+'</span></div><div><b class="ltr">'+(ls.calls!=null?ls.calls:"…")+'</b><span>'+admLpT("calls")+'</span></div><div><b class="ltr">'+(ls.whatsapp!=null?ls.whatsapp:"…")+'</b><span>'+admLpT("whatsapp")+'</span></div><div><b class="ltr">'+(ls.visit!=null?ls.visit:"…")+'</b><span>'+admLpT("visit")+'</span></div><div><b class="ltr">'+(ls.saves!=null?ls.saves:"…")+'</b><span>'+GX("colSaves")+'</span></div></div>'+
    '<div class="ld-sec">'+GX("lfSource")+'</div><dl class="ld-kv"><dt>'+GX("lfChannel")+'</dt><dd>'+(l.via?GX("lfViaBot")+' · '+(l.via==="telegram"?"Telegram":l.via==="whatsapp"?"WhatsApp":esc(l.via)):GX("lfViaSite"))+'</dd></dl>'+
    '<div class="ld-sp"></div>'+
  '</aside>';
}
function wireAdminListings(){
  // owner 2026-12-18 («one letter, then the cursor leaves the box, and it is slow»): each letter redrew the whole panel twice — once at
  // once, and once more when the database answered, and that second redraw dropped the cursor. Now the search waits for a short pause
  // in the typing and the page is drawn once, with the results; every redraw also keeps the cursor (admFocusKeep in render()).
  var q=$("#aqL"); if(q){ q.oninput=function(){ var v=this.value; ADM._lqV=v; ADM._lqPend=true; clearTimeout(ADM._lqT); ADM._lqT=setTimeout(function(){ ADM._lqPend=false; ADM.lf.q=v;
    if(!ADM.lf.view){ if(ADM.lpg&&ADM.lpg.key===admLpgKey()) ADM._lpgReq=null; else admLpgFetch(); return }   // the database page: its answer draws the list (the deleted / duplicates views filter what is loaded)
    render(); var el=$("#aqL"); if(el){ el.focus(); try{ el.setSelectionRange(el.value.length,el.value.length) }catch(e){} } },ADM.lf.view?160:300) } }
  $$("[data-lf]").forEach(function(s){ s.onchange=function(){ ADM.lf[this.dataset.lf]=this.value; if(this.dataset.lf==="sort"){ ADM.lf.sort=this.value||"new"; ADM.listSort=ADM.lf.sort } render() } });
  if($("#lfClear")) $("#lfClear").onclick=function(){ ADM.lf={q:"",status:"",gov:"",type:"",who:"",src:"",sort:"new",view:""}; render() };
  // «إظهار عدد الإعلانات في الموقع»: saved for the country being edited, applied by countsOn() on every public page
  if($("#lCountsOn")) $("#lCountsOn").onchange=async function(){ var el=this, on=el.checked; el.disabled=true;
    try{ await rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:{listing_counts_on:on}},p_country:(admScope()==="ALL"?COUNTRY:admScope())});
      try{ var cur=SITE.extras; if(typeof cur==="string"){ try{ cur=JSON.parse(cur) }catch(e){ cur={} } } SITE.extras=Object.assign({},cur||{},{listing_counts_on:on}); localStorage.setItem(siteCacheKey(),JSON.stringify(SITE)) }catch(e){}
      admToast(on?GX("countsShown"):GX("countsHidden")) }
    catch(e){ el.checked=!on; admToast(e.message||"error","bad") }
    el.disabled=false };
  $$("[data-lsel]").forEach(function(c){ c.onchange=function(){ ADM.lsel[this.dataset.lsel]=this.checked; render() }; c.onclick=function(e){ e.stopPropagation() } });
  if($("#lselAll")) $("#lselAll").onchange=function(){ var on=this.checked; ADM.lsel={}; if(on) (ADM._lvis||[]).forEach(function(id){ ADM.lsel[id]=true }); render() };
  if($("#lselNone")) $("#lselNone").onclick=function(){ ADM.lsel={}; render() };
  $$("tr[data-lrow]").forEach(function(tr){ tr.onclick=function(e){ if(e.target.closest("input,button,a,select")) return; var id=+this.dataset.lrow; ADM.lopen=(ADM.lopen===id?null:id); render(); if(ADM.lopen && window.innerWidth<=1100){ var dr=$("#lDrawer"); if(dr) dr.scrollTop=0 } } });
  if($("#ldClose")) $("#ldClose").onclick=function(){ ADM.lopen=null; render() };
  $$("[data-lbulk]").forEach(function(b){ b.onclick=async function(){
    var what=this.dataset.lbulk, ids=Object.keys(ADM.lsel).filter(function(k){ return ADM.lsel[k] }); if(!ids.length) return;
    var label=what==="live"?GX("lfBulkLive"):what==="hidden"?GX("lfBulkHide"):GX("lfBulkDel");
    var why=null;
    if(what==="del"){ why=(await admPrompt(GX("ldelReasonQ"),"",{title:GX("lfBulkQ").replace("{a}",label).replace("{n}",ids.length),multiline:true,danger:true,ok:aaL({ar:"حذف",en:"Delete",de:"Löschen"})})); if(why===null) return; why=why.trim()||null }
    else if(!(await admAsk(GX("lfBulkQ").replace("{a}",label).replace("{n}",ids.length)))) return;
    this.disabled=true; var done=0, fail=0;
    for(var i=0;i<ids.length;i++){ var id=+ids[i]; try{
        if(what==="del"){ await rpc("bk_admin_delete_listing",{p_token:ADM.token,p_listing:id,p_reason:why}); await trashListingFiles(id) }
        else await rpc("bk_admin_set_status",{p_token:ADM.token,p_listing:id,p_status:what});
        done++ }catch(e){ fail++ } }
    ADM.lsel={}; if(what==="del") ADM.lopen=null;
    await adminLoad(); admToast(GX("lfBulkDone").replace("{n}",done)+(fail?" · ✕ "+fail:""), fail?"bad":"ok");
  } });
}

/* ── «منشور» / promo generator (2026-10-05): from any listing, one click gives the admin a ready group post
   (text + tracking link), a branded image (4:5 or 1:1) and a short silent reel (MP4, Chrome/Edge). Everything is
   built in the browser from the listing's own data; nothing is sent anywhere. ── */
var PROMO_SRC=[["fb-damas","فيسبوك · عقارات دمشق"],["fb-aleppo","فيسبوك · عقارات حلب"],["fb-homs","فيسبوك · عقارات حمص"],["fb-diaspora","فيسبوك · سوريين بالخارج"],["wa","واتساب"],["tg","تيليغرام"],["ig","إنستغرام"],["tt","تيك توك"],["yt","يوتيوب شورتس"]];
function promoRow(l){ var x=(typeof D!=="undefined"&&D.LIST||[]).find(function(r){ return String(r.id)===String(l.id) }); return x||null }
function promoLink(l){ var cc=String(l.country_code||"SY").toLowerCase(); var src=(ADM.social&&ADM.social.src)||"fb-damas"; return "https://balkoun.com"+(cc==="sy"?"":"/"+cc)+"/listing/"+l.id+"?src="+src }
function promoTitle(l,x){ var ty=admTypeName(l); var m2=l.area_m2?(+l.area_m2).toLocaleString("en")+" م²":""; var place=[l.area,l.gov].filter(Boolean); return [ty,m2].filter(Boolean).join(" ")+(place.length?" في "+place[0]:"") }
function promoText(l,opt){
  opt=opt||{}; var x=promoRow(l)||{}; var deed=D.TABU[l.tabu]?D.TABU[l.tabu][0]:""; var cond=(D.COND&&D.COND[l.condition])?D.COND[l.condition][0]:((D.LANDC&&D.LANDC[l.condition])?D.LANDC[l.condition][0]:"");
  var lines=[];
  lines.push((l.deal==="rent"?"🏠 للإيجار: ":"🏠 للبيع: ")+promoTitle(l,x)+(l.area&&l.gov?"، "+l.gov:""));
  if(!opt.hidePrice&&l.price_usd!=null&&l.price_usd!=="") lines.push("💵 "+Number(l.price_usd).toLocaleString("en")+" دولار"+(x.negot?" (قابل للتفاوض)":"")+(l.deal==="rent"?(x.rentalPeriod==="daily"?" يومياً":x.rentalPeriod==="weekly"?" أسبوعياً":x.rentalPeriod==="yearly"?" سنوياً":" شهرياً"):""));
  var facts=[]; if(x.r) facts.push(x.r+" غرف"); if(x.b) facts.push(x.b+" حمام"); if(x.fl!==""&&x.fl!=null&&x.fl!==undefined&&String(x.fl)!=="") facts.push("طابق "+x.fl); if(x.furn) facts.push("مفروش");
  if(facts.length) lines.push("🛏 "+facts.join(" · "));
  var legal=[]; if(l.deal!=="rent"&&deed) legal.push("طابو: "+deed); if(cond) legal.push(cond); if(legal.length) lines.push("📜 "+legal.join(" · "));
  var ds=String((x.ds?dsOf(x):"")||l.description||"").replace(/\s+/g," ").trim(); if(ds){ if(ds.length>170) ds=ds.slice(0,170).replace(/\s\S*$/,"")+"…"; lines.push(""); lines.push(ds) }
  lines.push(""); lines.push("📍 التفاصيل والصور والتواصل مع صاحب الإعلان على بلكون:"); lines.push(promoLink(l));
  lines.push(""); lines.push("ببلاش · بلا عمولة · من المالك مباشرة");
  var tags=["#بلكون","#عقارات_سوريا"]; if(l.gov) tags.push("#عقارات_"+String(l.gov).replace(/\s+/g,"_")); if(l.area) tags.push("#"+String(l.area).replace(/\s+/g,"_")); lines.push(tags.join(" "));
  return lines.join("\n");
}
/* «روّج» box: ONE choice of where to post (drives the link, the text, the image and the reel alike), the tracked
   link ready to copy, then the three outputs as tabs. The image tab renders itself as soon as it opens (and again
   whenever the source / format / hide-price changes) — nothing to click; the reel keeps a button since it takes a
   few seconds and needs Chrome/Edge. */
/* ── «الترويج الاجتماعي»: a full page (Marketing → Social) for one listing — pick it, edit the caption, pick or
   upload a photo, see a live preview, then copy / open per destination. Replaces the old inline «روّج» popup
   (admPromoHtml/wireAdmPromo) — same promoText/promoRow/promoPhotos/promoImage/promoReel helpers, new layout.
   ADM.social: {id, q, src, hidePrice, tab, fmt, photoIdx, customPhoto, img, reel, busy} */
/* ── «الخرائط»: per-area breakdown of how live listings get their map pin — set by the poster
   (listings.lat/lng), inherited from the area's own centroid (areas.lat/lng, the fallback shipped
   earlier), or not connected at all (area has no centroid either). One pin set here fixes every
   listing in that area at once. */
var MAPS_PAGE_SIZE = 25;
function adminMapsBody(){
  var areas = ADM._areasMap;
  if(!areas) return '<div class="done2"><b>'+t("loading")+'</b></div>';
  var totalLive=0, pinned=0, viaArea=0, none=0;
  areas.forEach(function(a){
    totalLive += a.live; pinned += a.pinned;
    var rest = a.live - a.pinned;
    if(a.lat!=null && a.lng!=null) viaArea += rest; else none += rest;
  });
  var stat=function(label,val,color,key){ return '<button type="button" class="mapstat" data-mapscard="'+key+'"><b class="ltr" style="color:'+color+'">'+val+'</b><span>'+label+'</span></button>' };
  var toggleOn = ADM.mapsFallbackOn!==false;
  var view = ADM.mapsView || "areas";
  var searchPH = view==="areas" ? GX("mapsSearchPH") : GX("mapsSearchPH2");
  return '<div class="ld-sec">🗺 '+GX("tMaps")+'</div>'+
    '<div class="mapstats">'+stat(GX("mapsUserConn"),pinned,"var(--ok)","user")+stat(GX("mapsBalkounConn"),viaArea,"#2563EB","balkoun")+stat(GX("mapsNoneConn"),none,"var(--danger)","none")+'</div>'+
    '<div class="prow" style="margin:0 16px 4px"><label class="lfc'+(toggleOn?' on':'')+'" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px"><input type="checkbox" id="mapsFallbackToggle"'+(toggleOn?' checked':'')+'> <span>'+GX("mapsFallbackToggleL")+'</span></label></div>'+
    '<div class="hintx" style="margin:0 16px 14px">'+GX("mapsFallbackHint")+'</div>'+
    (view!=="areas" ? '<button type="button" class="ab" id="mapsBackToAreas" style="margin:0 16px 10px">‹ '+GX("mapsBackToAreas")+'</button>' : '')+
    '<label class="lq" style="margin:0 16px 12px;max-width:320px">'+AICO.search+'<input id="mapsQ" dir="auto" value="'+escOnce(ADM.mapsQ||"")+'" placeholder="'+esc(searchPH)+'" autocomplete="off"></label>'+
    '<div id="mapsTableRegion">'+mapsTableRegionHtml()+'</div>'+
    (ADM.mapsPick ? adminMapPickerHtml() : '');
}
function mapsTableRegionHtml(){
  var view = ADM.mapsView || "areas";
  if(view==="areas") return mapsAreasTableHtml();
  return mapsListingsTableHtml(view);
}
function mapsAreasTableHtml(){
  var areas = ADM._areasMap||[];
  var q=(ADM.mapsQ||"").trim().toLowerCase();
  var list = q ? areas.filter(function(a){ return admNormQ(a.area+" "+a.gov).indexOf(admNormQ(q))>-1 }) : areas;
  var page=ADM.mapsPage||1, totalPages=Math.max(1,Math.ceil(list.length/MAPS_PAGE_SIZE));
  if(page>totalPages) page=totalPages;
  var pageItems=list.slice((page-1)*MAPS_PAGE_SIZE, page*MAPS_PAGE_SIZE);
  var rows = pageItems.map(function(a){
    var rest=a.live-a.pinned, connected = a.lat!=null && a.lng!=null;
    return '<tr><td>'+esc(a.area)+'<br><small style="color:var(--grey)">'+esc(a.gov)+'</small></td>'+
      '<td class="ltr">'+a.live+'</td><td class="ltr">'+a.pinned+'</td>'+
      '<td class="ltr">'+(connected?rest:0)+'</td><td class="ltr">'+(connected?0:rest)+'</td>'+
      '<td>'+(connected?'<span style="color:var(--ok)">✓ '+GX("mapsConnected")+'</span>':'<span style="color:var(--danger)">✕ '+GX("mapsNotConnected")+'</span>')+'</td>'+
      '<td><button type="button" class="ab" data-mapspick="'+a.id+'">'+(connected?GX("mapsEdit"):GX("mapsSet"))+'</button></td></tr>';
  }).join("");
  return '<div class="ltbl"><table><thead><tr><th>'+t("area")+'</th><th>'+t("liveAds")+'</th><th>'+GX("mapsUserConn")+'</th><th>'+GX("mapsBalkounConn")+'</th><th>'+GX("mapsNoneConn")+'</th><th>'+t("status")+'</th><th></th></tr></thead><tbody>'+
    (rows||'<tr><td colspan="7" class="lnone">'+GX("lfNone")+'</td></tr>')+'</tbody></table></div>'+
    mapsPagerHtml(page,totalPages);
}
function mapsListingsTableHtml(statusKey){
  var listings = ADM._listingsMapStatus;
  if(!listings) return '<div class="done2" style="margin-top:12px"><b>'+t("loading")+'</b></div>';
  var q=(ADM.mapsQ||"").trim().toLowerCase();
  var base = listings.filter(function(l){ return l.mstatus===statusKey });
  var list = q ? base.filter(function(l){ return admNormQ((l.ref||"")+" "+(l.area||"")+" "+(l.gov||"")).indexOf(admNormQ(q))>-1 }) : base;
  var page=ADM.mapsPage||1, totalPages=Math.max(1,Math.ceil(list.length/MAPS_PAGE_SIZE));
  if(page>totalPages) page=totalPages;
  var pageItems=list.slice((page-1)*MAPS_PAGE_SIZE, page*MAPS_PAGE_SIZE);
  var rows = pageItems.map(function(l){
    return '<tr><td class="ltr">'+esc(l.ref||l.id)+'</td><td>'+esc(D.TYPES[l.property_type]?D.TYPES[l.property_type][li()]:(l.property_type||""))+'</td>'+
      '<td>'+esc(l.area)+'<br><small style="color:var(--grey)">'+esc(l.gov)+'</small></td>'+
      '<td class="ltr">'+(l.price_usd!=null?"$"+Number(l.price_usd).toLocaleString("en"):"—")+'</td>'+
      '<td><a class="ab" href="/listing/'+l.id+'" target="_blank" rel="noopener">↗ '+GX("lfPublic")+'</a></td></tr>';
  }).join("");
  return '<div class="ltbl"><table><thead><tr><th class="ltr">'+GX("mapsColRef")+'</th><th>'+t("ptype")+'</th><th>'+t("area")+'</th><th>'+GX("price")+'</th><th></th></tr></thead><tbody>'+
    (rows||'<tr><td colspan="5" class="lnone">'+GX("lfNone")+'</td></tr>')+'</tbody></table></div>'+
    mapsPagerHtml(page,totalPages);
}
function mapsPagerHtml(page,totalPages){
  if(totalPages<=1) return '';
  return '<div class="ld-acts" style="justify-content:center;gap:10px;margin:14px 16px">'+
    '<button type="button" class="ab" id="mapsPagePrev"'+(page<=1?' disabled':'')+'>‹</button>'+
    '<span class="ltr">'+page+' / '+totalPages+'</span>'+
    '<button type="button" class="ab" id="mapsPageNext"'+(page>=totalPages?' disabled':'')+'>›</button></div>';
}
function mapsRerenderTable(){
  var region=$("#mapsTableRegion"); if(!region) return;
  region.innerHTML = mapsTableRegionHtml();
  wireMapsTableRegion();
}
function wireMapsTableRegion(){
  $$("[data-mapspick]").forEach(function(b){ b.onclick=function(){ ADM.mapsPick={areaId:+this.dataset.mapspick}; render() } });
  var prev=$("#mapsPagePrev"); if(prev) prev.onclick=function(){ ADM.mapsPage=Math.max(1,(ADM.mapsPage||1)-1); mapsRerenderTable() };
  var next=$("#mapsPageNext"); if(next) next.onclick=function(){ ADM.mapsPage=(ADM.mapsPage||1)+1; mapsRerenderTable() };
}
function mapsLoadListingsStatus(){
  if(ADM._listingsMapStatus || ADM._listingsMapStatusLoading) return;
  ADM._listingsMapStatusLoading=true;
  rpc("bk_admin_listings_map_status",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM._listingsMapStatus=r||[]; ADM._listingsMapStatusLoading=false; render() }).catch(function(){ ADM._listingsMapStatus=[]; ADM._listingsMapStatusLoading=false; render() });
}
function adminMapPickerHtml(){
  var a=(ADM._areasMap||[]).filter(function(x){ return x.id===ADM.mapsPick.areaId })[0];
  if(!a) return '';
  return '<div class="adm-acct-ov pm-ov" id="mapsPickOv"><div class="pm"><div class="meov-h"><b>🗺 '+esc(a.area)+' · '+esc(a.gov)+'</b><button type="button" class="ab" id="mapsPickClose">✕</button></div>'+
    '<div class="pm-body"><div class="hintx">'+GX("mapsPickHint")+'</div>'+
    '<div id="mapsPickBox" style="height:320px;border-radius:12px;overflow:hidden"></div>'+
    '<div class="ld-acts"><button type="button" class="ab ok" id="mapsPickSave">'+t("save")+'</button></div>'+
    '</div></div></div>';
}
function wireAdminMaps(){
  var qEl=$("#mapsQ"); if(qEl) qEl.oninput=function(){ ADM.mapsQ=this.value; ADM.mapsPage=1; mapsRerenderTable() };
  $$("[data-mapscard]").forEach(function(b){ b.onclick=function(){ ADM.mapsView=this.dataset.mapscard; ADM.mapsQ=""; ADM.mapsPage=1; if(!ADM._listingsMapStatus) mapsLoadListingsStatus(); render() } });
  var back=$("#mapsBackToAreas"); if(back) back.onclick=function(){ ADM.mapsView="areas"; ADM.mapsQ=""; ADM.mapsPage=1; render() };
  var tog=$("#mapsFallbackToggle"); if(tog) tog.onchange=function(){
    var on=this.checked, prevOn=ADM.mapsFallbackOn; ADM.mapsFallbackOn=on; tog.disabled=true;
    rpc("bk_admin_map_fallback_set",{p_token:ADM.token,p_on:on,p_country:admScope()}).then(function(){ admToast(on?GX("mapsFallbackOnToast"):GX("mapsFallbackOffToast")); render() }).catch(function(e){ admToast(e.message||"error","bad"); ADM.mapsFallbackOn=prevOn; render() });
  };
  wireMapsTableRegion();
  if(!ADM.mapsPick){ if(ADM._mapsPickMap){ try{ ADM._mapsPickMap.remove() }catch(e){} ADM._mapsPickMap=null } return }
  var close=$("#mapsPickClose"); if(close) close.onclick=function(){ ADM.mapsPick=null; render() };
  var box=$("#mapsPickBox"); if(!box) return;
  if(typeof window.LeafletLib==="undefined"){ ensureLeaflet().then(function(){ render() }); return }
  if(ADM._mapsPickMap){ try{ ADM._mapsPickMap.remove() }catch(e){} ADM._mapsPickMap=null }
  var a=(ADM._areasMap||[]).filter(function(x){ return x.id===ADM.mapsPick.areaId })[0]; if(!a) return;
  var LMap=window.LeafletLib;
  var center=(a.lat!=null&&a.lng!=null)?[a.lat,a.lng]:(a.gov_lat!=null?[a.gov_lat,a.gov_lng]:countryCenter().slice(0,2));
  var map=LMap.map(box).setView(center,(a.lat!=null)?14:10);
  LMap.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© OpenStreetMap"}).addTo(map);
  var marker=LMap.marker(center,{draggable:true}).addTo(map);
  ADM._mapsPickMap=map;
  setTimeout(function(){ map.invalidateSize() },150);
  var save=$("#mapsPickSave"); if(save) save.onclick=function(){
    var ll=marker.getLatLng(); save.disabled=true;
    rpc("bk_admin_area_set_coords",{p_token:ADM.token,p_area_id:a.id,p_lat:ll.lat,p_lng:ll.lng}).then(function(){
      a.lat=ll.lat; a.lng=ll.lng; ADM.mapsPick=null; admToast(GX("mapsSaved")); render()
    }).catch(function(e){ admToast(e.message||"error","bad"); save.disabled=false });
  };
}
function adminSocialPicked(){ var id=ADM.social&&ADM.social.id; if(!id) return null; var l=admListingById(id); if(!l) admListingsEnsure([id]); return l }
function socialPhotoUrl(l){ var s=ADM.social||{}; if(s.customPhoto) return s.customPhoto; var ph=promoPhotos(l); return ph[s.photoIdx||0]||ph[0]||l.cover||"" }
function socialDueFor(id){ return (ADM._promoDue||[]).filter(function(p){ return String(p.listing_id)===String(id) })[0]||null }
function adminSocialBody(){
  var s=ADM.social=ADM.social||{src:"fb-damas",tab:"text",fmt:"45"};
  var l=adminSocialPicked();
  var seg=function(items,attr,cur){ return '<div class="pseg">'+items.map(function(it){ return '<button type="button" class="'+(cur===it[0]?'on':'')+'" data-'+attr+'="'+it[0]+'">'+it[1]+'</button>' }).join("")+'</div>' };
  if(!l){
    var set=ADM._promoSettings||{};
    var settingsPanel = ADM._promoSettingsLoaded ? '<div class="ld-sec">'+GX("socialSettingsH")+'</div><div class="promo" style="margin-bottom:18px">'+
      '<div class="fl" style="max-width:280px"><label>'+GX("socialDueHoursL")+'</label><input type="number" min="1" id="socialDueHours" value="'+escOnce(String(set.due_hours!=null?set.due_hours:24))+'"></div>'+
      PROMO_SRC.filter(function(o){ return o[0].indexOf("fb-")===0 }).map(function(o){ return '<div class="fl"><label>'+o[1]+'</label><input type="text" dir="ltr" data-socialgroupurl="'+o[0]+'" value="'+escOnce((set.group_urls||{})[o[0]]||"")+'" placeholder="https://facebook.com/groups/..."></div>' }).join("")+
      '<div class="ld-acts"><button type="button" class="ab ok" id="socialSettingsSave">'+t("save")+'</button></div></div>' : '';
    // live listings from the database, a page at a time (every listing, not only the newest 500)
    var sKey=JSON.stringify([(s.q||"").trim(),admShown("social",24),admScope()]);
    if((!ADM._soc||ADM._soc.key!==sKey) && ADM._socReq!==sKey){ ADM._socReq=sKey;
      admLq({statuses:["live"],q:(s.q||"").trim()},admShown("social",24)).then(function(r){ if(ADM._socReq!==sKey) return; ADM._socReq=null; ADM._soc={key:sKey,rows:r.rows,total:+r.total||0}; var hadF=document.activeElement&&document.activeElement.id==="socialQ"; render(); if(hadF) admRefocus("socialQ") })
        .catch(function(){ if(ADM._socReq===sKey){ ADM._socReq=null; ADM._soc={key:sKey,rows:[],total:0}; render() } }) }
    var rows=(ADM._soc&&ADM._soc.rows)||[], allRows={length:(ADM._soc&&ADM._soc.total)||rows.length};
    return '<div class="ld-sec">📣 '+GX("tSocial")+'</div><div class="hintx" style="margin-bottom:10px">'+GX("socialPickHint")+'</div>'+
      settingsPanel+
      '<input id="socialQ" dir="auto" class="asearch" placeholder="'+esc(t("searchPH"))+'" value="'+escOnce(s.q||"")+'" style="max-width:420px;margin-bottom:12px">'+
      '<div class="sociallist">'+(rows.length?rows.map(function(x){ return '<button type="button" class="socialrow" data-socialpick="'+x.id+'">'+(x.cover?'<img src="'+esc(x.cover)+'">':'<span class="socialrow-ph"></span>')+'<span class="socialrow-mid"><b class="ltr">'+esc(x.ref||x.id)+'</b><small>'+esc(admTypeName(x))+(x.area?' · '+esc(x.area):'')+'</small></span><span class="ltr">'+(x.price_usd!=null?"$"+Number(x.price_usd).toLocaleString("en"):"—")+'</span></button>' }).join(""):'<div class="done2"><b>'+GX("lfNone")+'</b></div>')+'</div>'+admMoreBtn(allRows.length,admShown("social",24),"social",24);
  }
  var text=promoText(l,{hidePrice:s.hidePrice}), photoUrl=socialPhotoUrl(l), photos=promoPhotos(l), due=socialDueFor(l.id);
  var settings=ADM._promoSettings||{}, groupUrl=(settings.group_urls||{})[s.src]||"";
  var destBtn;
  if(s.src==="wa") destBtn='<a class="ab ok" target="_blank" rel="noopener" href="https://wa.me/?text='+encodeURIComponent(text)+'">💬 '+GX("socialOpenWa")+'</a>';
  else if(s.src==="tg") destBtn='<a class="ab ok" target="_blank" rel="noopener" href="https://t.me/share/url?url='+encodeURIComponent(promoLink(l))+'&text='+encodeURIComponent(text)+'">✈️ '+GX("socialOpenTg")+'</a>';
  else destBtn='<button type="button" class="ab ok" id="socialCopyOpen">📋 '+(groupUrl?GX("socialCopyOpen"):GX("promoCopy"))+'</button>'+(groupUrl?'':'<div class="hintx">'+GX("socialNoGroupUrl")+'</div>');
  var tabBody;
  if(s.tab==="image") tabBody=seg([["45",GX("promoFmt45")],["11",GX("promoFmt11")],["916",aaL({ar:"9:16 (ستوري/ريلز)",en:"9:16 (Story/Reels)",de:"9:16 (Story/Reels)"})]],"promofmt",s.fmt)+(s.img?'<img src="'+s.img+'" class="pout"'+(s.fmt==="916"?' style="width:auto;max-width:100%;max-height:78vh;margin:0 auto"':'')+'><div class="ld-acts"><a class="ab ok" download="balkoun-'+esc(l.ref||l.id)+'.png" href="'+s.img+'">⬇ '+GX("promoDownload")+'</a></div>':'<div class="hintx" id="promoBusy">'+esc(s.busy||GX("promoWorking"))+'</div>');
  else if(s.tab==="reel") tabBody=(s.reel?'<video src="'+s.reel+'" controls playsinline class="pout"></video><div class="ld-acts"><a class="ab ok" download="balkoun-'+esc(l.ref||l.id)+'-reel.mp4" href="'+s.reel+'">⬇ '+GX("promoDownloadReel")+'</a></div>':'<div class="ld-acts"><button class="ab ok" id="promoReel">🎬 '+GX("promoReel")+'</button></div>')+(s.busy?'<div class="hintx" id="promoBusy">'+esc(s.busy)+'</div>':'');
  else tabBody='<textarea id="promoText" readonly>'+esc(text)+'</textarea>';
  return '<div class="social-page">'+
   '<button type="button" class="ab" id="socialBack">‹ '+GX("socialBack")+'</button>'+
   '<div class="social-grid">'+
    '<div class="social-main promo">'+
     '<div class="ld-sec">'+esc(l.ref||l.id)+' · '+admTypeName(l)+(l.price_usd!=null?' · $'+Number(l.price_usd).toLocaleString("en"):'')+'</div>'+
     '<div class="prow"><label class="lfc on"><span>'+GX("promoSrc")+':</span><select id="socialSrc">'+PROMO_SRC.map(function(o){ return '<option value="'+o[0]+'"'+(s.src===o[0]?' selected':'')+'>'+o[1]+'</option>' }).join("")+'</select></label>'+
       '<label class="lfc'+(s.hidePrice?' on':'')+'"><input type="checkbox" id="socialNoPrice"'+(s.hidePrice?' checked':'')+'> <span>'+GX("promoHidePrice")+'</span></label></div>'+
     '<div class="prow"><input type="text" id="socialLinkOut" class="plink" readonly dir="ltr" value="'+escOnce(promoLink(l))+'"><button class="ab ok" id="socialLinkCopy">📋 '+GX("promoLinkCopy")+'</button></div>'+
     '<div class="ld-sec">'+GX("socialPhotoH")+'</div>'+
     '<div class="socialphotos">'+photos.map(function(u,i){ return '<button type="button" class="'+((!s.customPhoto&&(s.photoIdx||0)===i)?'on':'')+'" data-socialphoto="'+i+'"><img src="'+esc(u)+'"></button>' }).join("")+
       '<label class="socialupload'+(s.customPhoto?' on':'')+'">'+(s.customPhoto?'<img src="'+s.customPhoto+'">':'<span>+ '+GX("socialUpload")+'</span>')+'<input type="file" id="socialUploadIn" accept="image/*" hidden></label>'+
     '</div>'+
     seg([["text",GX("promoTabText")],["image",GX("promoTabImage")],["reel",GX("promoTabReel")]],"promotab",s.tab)+
     '<div class="ptab">'+tabBody+'</div>'+
     '<div class="ld-acts">'+destBtn+(s.tab==="text"?'<button type="button" class="ab" id="promoCopy">📋 '+GX("promoCopy")+'</button>':'')+'</div>'+
     '<div class="ld-sec">'+GX("socialScheduleH")+'</div>'+
     '<div class="hintx">'+(due?GX("socialDueAt").replace("{d}",when(due.due_at)):GX("socialNoneDue"))+'</div>'+
     '<div class="ld-acts"><button type="button" class="ab ok" id="socialMarkDone">✓ '+GX("socialMarkDone")+'</button></div>'+
    '</div>'+
    '<div class="social-preview">'+
     '<div class="ld-sec">'+GX("socialPreviewH")+'</div>'+
     '<div class="socialcard">'+
      '<div class="socialcard-head"><span class="socialcard-logo">◈</span><b>Balkoun بلكون</b><small>'+GX("socialJustNow")+'</small></div>'+
      (photoUrl?'<img src="'+esc(photoUrl)+'" class="socialcard-img">':'')+
      '<div class="socialcard-cap">'+esc(text).replace(/\n/g,"<br>")+'</div>'+
     '</div>'+
    '</div>'+
   '</div>'+
  '</div>';
}
function wireAdminSocial(){
  var s=ADM.social; if(!s) return;
  // typing kept only the first letter (the redraw took the focus away): wait for a pause, redraw, give the box its focus back
  var q=$("#socialQ"); if(q) q.oninput=function(){ var v=this.value; clearTimeout(ADM._sqT); ADM._sqT=setTimeout(function(){ s.q=v; render(); admRefocus("socialQ") },220) };
  $$("[data-socialpick]").forEach(function(b){ b.onclick=function(){ ADM.social={id:this.dataset.socialpick,src:"fb-damas",tab:"text",fmt:"45"}; render() } });
  var back=$("#socialBack"); if(back) back.onclick=function(){ ADM.social={q:s.q,src:"fb-damas",tab:"text",fmt:"45"}; render() };
  var dh=$("#socialDueHours"), gs=$$("[data-socialgroupurl]"), ss=$("#socialSettingsSave");
  if(ss) ss.onclick=function(){
    var payload={due_hours: dh?(parseInt(dh.value,10)||24):24, group_urls:{}};
    gs.forEach(function(inp){ var v=inp.value.trim(); if(v) payload.group_urls[inp.dataset.socialgroupurl]=v });
    ss.disabled=true;
    rpc("bk_admin_promo_settings_set",{p_token:ADM.token,p_settings:payload,p_country:admScope()}).then(function(){ ADM._promoSettings=payload; admToast(GX("socialSettingsSaved")); render() }).catch(function(e){ admToast(e.message||"error","bad"); ss.disabled=false });
  };
  if(!adminSocialPicked()) return;
  var fallbackCopy=function(v){ var ta=document.createElement("textarea"); ta.value=v; ta.style.position="fixed"; ta.style.opacity="0"; document.body.appendChild(ta); ta.select(); try{ document.execCommand("copy") }catch(e){} document.body.removeChild(ta) };
  var copy=function(btn,textVal,label){ var done=function(){ btn.textContent="✓ "+GX("promoCopied"); setTimeout(function(){ btn.textContent="📋 "+label },1600) }; try{ navigator.clipboard.writeText(textVal).then(done,function(){ fallbackCopy(textVal); done() }) }catch(e){ fallbackCopy(textVal); done() } };
  var lc=$("#socialLinkCopy"); if(lc) lc.onclick=function(){ copy(this,$("#socialLinkOut").value,GX("promoLinkCopy")) };
  var cp=$("#promoCopy"); if(cp) cp.onclick=function(){ var l=adminSocialPicked(); copy(this,promoText(l,{hidePrice:s.hidePrice}),GX("promoCopy")) };
  var co=$("#socialCopyOpen"); if(co) co.onclick=function(){ var l=adminSocialPicked(), settings=ADM._promoSettings||{}, url=(settings.group_urls||{})[s.src], lbl=url?GX("socialCopyOpen"):GX("promoCopy"); copy(co,promoText(l,{hidePrice:s.hidePrice}),lbl); if(url) window.open(url,"_blank") };
  var sel=$("#socialSrc"); if(sel) sel.onchange=function(){ s.src=this.value; s.img=null; s.reel=null; s.busy=""; render() };
  var np=$("#socialNoPrice"); if(np) np.onchange=function(){ s.hidePrice=this.checked; s.img=null; s.reel=null; render() };
  $$("[data-promotab]").forEach(function(b){ b.onclick=function(){ s.tab=this.dataset.promotab; s.busy=""; render() } });
  $$("[data-promofmt]").forEach(function(b){ b.onclick=function(){ s.fmt=this.dataset.promofmt; s.img=null; render() } });
  $$("[data-socialphoto]").forEach(function(b){ b.onclick=function(){ s.photoIdx=+this.dataset.socialphoto; s.customPhoto=null; s.img=null; s.reel=null; render() } });
  var up=$("#socialUploadIn"); if(up) up.onchange=function(){ var f=this.files&&this.files[0]; if(!f) return; var fr=new FileReader(); fr.onload=function(){ s.customPhoto=String(fr.result); s.img=null; s.reel=null; render() }; fr.readAsDataURL(f) };
  var md=$("#socialMarkDone"); if(md) md.onclick=function(){ var l=adminSocialPicked(); md.disabled=true; rpc("bk_admin_promo_mark_done",{p_token:ADM.token,p_listing_id:l.id}).then(function(){ ADM._promoDue=(ADM._promoDue||[]).filter(function(p){ return String(p.listing_id)!==String(l.id) }); admToast(GX("socialDoneToast")); render() }).catch(function(e){ admToast(e.message||"error","bad"); md.disabled=false }) };
  var rb=$("#promoReel"); if(rb) rb.onclick=async function(){ var l=adminSocialPicked(); if(!l) return; if(typeof VideoEncoder==="undefined"){ s.busy=GX("promoReelNoSupport"); render(); return } s.busy=GX("promoWorking"); s.reel=null; render();
    try{ s.reel=await promoReel(l,{hidePrice:!!s.hidePrice,photoUrl:s.customPhoto||promoPhotos(l)[s.photoIdx||0]},function(pct){ var el=$("#promoBusy"); if(el) el.textContent=GX("promoWorking")+" "+pct+"%" }) }catch(e){ s.busy=String(e&&e.message||e); render(); return } s.busy=""; render() };
  if((s.tab||"text")==="image"&&!s.img&&!s.busy){ var l=adminSocialPicked(); if(l){ var fmt=s.fmt||"45", photoKey=s.customPhoto||s.photoIdx||0, key=[s.src,fmt,!!s.hidePrice,photoKey].join("|"); s.busy=GX("promoWorking");
    promoImage(l,fmt,{hidePrice:!!s.hidePrice,photoUrl:s.customPhoto||promoPhotos(l)[s.photoIdx||0]}).then(function(u){ if(ADM.social!==s||[s.src,s.fmt||"45",!!s.hidePrice,s.customPhoto||s.photoIdx||0].join("|")!==key) return; s.img=u; s.busy=""; render() },function(e){ if(ADM.social!==s) return; s.busy=String(e&&e.message||e); render() }) } }
}
/* intake drafts: the "owner" picker lists approved agencies AND plain members (a member who owns an approved agency
   appears once, under the agencies). Values are "a:<agency id>" / "u:<user uuid>"; ikOwnerPatch() turns one into the
   bk_admin_intake_set patch (agency_id → the agency's user; user_id → that member, plus their own agency if any).
   2026-10-11: a type-to-search box instead of a <select> — with thousands of members a list cannot be scrolled; the
   admin types part of a name, office or phone and picks from the matches. The chosen value sits in a hidden
   [data-ikag] input so collect() / the bulk bar read it exactly as before. */
// search folding: أ إ آ → ا, ة → ه, ى → ي, no tashkeel / tatweel, one space, Latin lower-case — so «احمد» finds «أحمد»
function ikFold(s){ return String(s||"").toLowerCase().replace(/[ً-ْـ]/g,"").replace(/[أإآٱ]/g,"ا").replace(/ة/g,"ه").replace(/ى/g,"ي").replace(/\s+/g," ").trim() }
function ikOwnerList(d){
  var ags=d.agencies||[], agUsers={}; ags.forEach(function(g){ if(g.user_id) agUsers[g.user_id]=1 });
  var rest=(d.members||[]).filter(function(u){ return !agUsers[u.id] });
  var urow=function(grp){ return function(u){ var nm=[u.name,u.family_name].filter(Boolean).join(" "); return {v:"u:"+u.id, label:(nm||u.phone||u.id)+(nm&&u.phone?" · "+u.phone:""), grp:grp, q:ikFold(nm+" "+(u.phone||"")+" "+(u.member_no||""))} } };
  // three groups, matching the site's account types: offices (approved agencies, plus agency-type accounts that
  // have no approved agency row yet), brokers, and everyone else
  return ags.map(function(g){ return {v:"a:"+g.id, label:g.name+(g.country_code&&g.country_code!=="SY"?" "+flagOf(g.country_code):""), grp:GX("ik_grpAgencies"), q:ikFold(g.name+" "+(g.phone||"")+" "+(g.whatsapp||""))} })
    .concat(rest.filter(function(u){ return u.account_type==="agency" }).map(urow(GX("ik_grpAgencies"))))
    .concat(rest.filter(function(u){ return u.account_type==="broker" }).map(urow(GX("ik_grpBrokers"))))
    .concat(rest.filter(function(u){ return u.account_type!=="agency"&&u.account_type!=="broker" }).map(urow(GX("ik_grpMembers"))));
}
// who the listing is (or was) published under — the sender is not always the owner, so it gets its own line
function ikOwnerLine(x,d,open){
  var v = x.agency_id ? "a:"+x.agency_id : (x.user_id ? "u:"+x.user_id : "");
  var hit = v ? ikOwnerList(d).filter(function(r){ return r.v===v })[0] : null;
  var label = hit ? hit.label : (x.agency_id && x.agency_name ? x.agency_name : "");
  if(!v) return open ? '<span class="ikown-l none">'+GX("ik_ownerUnset")+'</span>' : '';
  return '<span class="ikown-l">'+GX(open?"ik_ownerIs":"ik_ownerWas")+' <b>'+esc(label||GX("ik_ownerMember"))+'</b></span>';
}
function ikOwnerCombo(d,x,key){
  var cur = x ? (x.agency_id ? "a:"+x.agency_id : (x.user_id ? "u:"+x.user_id : "")) : "";
  var hit=cur?ikOwnerList(d).filter(function(r){ return r.v===cur })[0]:null;
  return '<div class="chipsel ikpick" data-ikown="'+key+'"><div class="chipsel-box"><input class="chipsel-input" data-ikownq="'+key+'" autocomplete="off" placeholder="'+esc(GX("ik_ownerPH"))+'" value="'+escOnce(hit?hit.label:"")+'">'+
    (cur?'<button type="button" class="ikpick-x" data-ikownclear="'+key+'" title="'+esc(GX("ik_ownerNone"))+'">✕</button>':'')+'</div><div class="chipsel-drop" data-ikowndrop="'+key+'"></div>'+
    '<input type="hidden" data-ikag="'+key+'"'+(key==="bulk"?' id="ikBulkAg"':'')+' value="'+escOnce(cur)+'"></div>';
}
function wireIkOwnerCombos(){
  var d=ADM.ik||{}, all=null;
  $$("[data-ikownq]").forEach(function(input){
    var key=input.dataset.ikownq, box=input.closest(".ikpick"), drop=box.querySelector("[data-ikowndrop]"), hidden=box.querySelector("[data-ikag]");
    var show=function(q){ all=all||ikOwnerList(d); var qq=ikFold(q);
      var m=(qq?all.filter(function(r){ return r.q.indexOf(qq)>-1 }):all).slice(0,40), lastGrp=null, h="";
      m.forEach(function(r){ if(r.grp!==lastGrp){ h+='<div class="chipsel-grp">'+esc(r.grp)+'</div>'; lastGrp=r.grp } h+='<div class="chipsel-opt" data-ikownv="'+esc(r.v)+'">'+esc(r.label)+'</div>' });
      drop.innerHTML=h||'<div class="chipsel-empty">'+t("noResultsFor")+'</div>';
      $$(".chipsel-drop.on").forEach(function(o){ if(o!==drop) o.classList.remove("on") }); drop.classList.add("on");
      drop.querySelectorAll("[data-ikownv]").forEach(function(o){ o.onmousedown=function(e){ e.preventDefault(); hidden.value=this.dataset.ikownv; input.value=this.textContent; drop.classList.remove("on"); hidden.dispatchEvent(new Event("change",{bubbles:true})) } }) };
    input.addEventListener("focus",function(){ show(hidden.value?"":this.value) });
    // the admin page closes every open list on any document click — a click inside the box must not count
    input.addEventListener("click",function(e){ e.stopPropagation(); if(!drop.classList.contains("on")) show(hidden.value?"":this.value) });
    input.addEventListener("input",function(){ hidden.value=""; show(this.value) });
    input.addEventListener("keydown",function(e){ if(e.key==="Escape") drop.classList.remove("on"); if(e.key==="Enter"){ e.preventDefault(); var f=drop.querySelector("[data-ikownv]"); if(f&&drop.classList.contains("on")) f.onmousedown(e) } });
    input.addEventListener("blur",function(){ setTimeout(function(){ drop.classList.remove("on"); if(!hidden.value) input.value="" },150) });
    var x=box.querySelector("[data-ikownclear]"); if(x) x.onclick=function(){ hidden.value=""; input.value=""; this.remove() };
  });
}
function ikOwnerPatch(v){ v=String(v||""); if(v.indexOf("a:")===0) return {agency_id:v.slice(2)}; if(v.indexOf("u:")===0) return {user_id:v.slice(2)}; return {user_id:null} }
function promoPhotos(l){ var x=promoRow(l); var ph=(x&&x.photos||[]).slice(); if(!ph.length&&l.cover) ph=[l.cover]; return ph.slice(0,6) }
// The canvas needs a CORS copy of the photo. The page already showed it in a normal <img>, and that cached copy has no
// CORS header (storage omits it when the request carries no Origin and sends no Vary: Origin), so the browser refuses
// it and the card used to come out black. A miss is retried at a distinct address (?cors=1) that is only ever asked
// for with CORS, so its cached copy is always usable. data:/blob: (an uploaded photo) are loaded as they are.
function promoLoadImg(src){
  var once=function(u){ return new Promise(function(res,rej){ var im=new Image(); im.crossOrigin="anonymous"; im.onload=function(){ res(im) }; im.onerror=function(){ rej(new Error("photo")) }; im.src=u }) };
  if(!src || /^(data|blob):/.test(src)) return once(src);
  return once(src).catch(function(){ return once(src+(src.indexOf("?")>-1?"&":"?")+"cors=1") }).catch(function(){ return once(src+(src.indexOf("?")>-1?"&":"?")+"cors="+Date.now()) });
}
function promoCoverDraw(ctx,im,x,y,w,h,zoom,dx,dy){ var s=Math.max(w/im.width,h/im.height)*(zoom||1); var sw=im.width*s, sh=im.height*s; ctx.save(); ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip(); ctx.drawImage(im, x+(w-sw)/2+(dx||0), y+(h-sh)/2+(dy||0), sw, sh); ctx.restore() }
function promoRound(ctx,x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath() }
/* the site's brandMark() on a canvas (same 100-unit geometry): sand square, gold diamond rotated by `ang`, sand centre */
function promoMark(ctx,cx,cy,s,ang){ var u=s/100; ctx.save(); ctx.translate(cx,cy); ctx.scale(u,u); ctx.lineWidth=7; ctx.strokeStyle="#CFC4AE"; ctx.strokeRect(-31,-31,62,62);
  ctx.save(); ctx.rotate(ang||0); ctx.lineWidth=9; ctx.strokeStyle="#C4881F"; ctx.beginPath(); ctx.moveTo(0,-45); ctx.lineTo(45,0); ctx.lineTo(0,45); ctx.lineTo(-45,0); ctx.closePath(); ctx.stroke(); ctx.restore();
  ctx.fillStyle="#CFC4AE"; ctx.fillRect(-7.5,-7.5,15,15); ctx.restore() }
function promoWrap(ctx,text,maxW){ var words=String(text).split(/\s+/), lines=[], cur=""; words.forEach(function(w){ var tst=cur?cur+" "+w:w; if(ctx.measureText(tst).width>maxW&&cur){ lines.push(cur); cur=w } else cur=tst }); if(cur) lines.push(cur); return lines.slice(0,2) }
async function promoAssets(){ if(promoAssets._c) return promoAssets._c; try{ await document.fonts.load("800 60px 'Noto Kufi Arabic'"); await document.fonts.load("700 40px 'Noto Kufi Arabic'") }catch(e){} var logo=null; try{ logo=await promoLoadImg("/brand/logo-light.png") }catch(e){} promoAssets._c={logo:logo}; return promoAssets._c }
/* the branded card shared by the image and the reel: full-bleed photo, a translucent scrim fading in over its lower part,
   title / price / facts sitting on the footer line — the same geometry the og share-card got on 2026-10-10 (the owner
   asked for the solid navy block to go, the text to sit lower, and the "📍 city" line to go since the title already
   names the place). Returns the text block's top and the logo's bottom so the reel can place its photo counter. */
function promoPaint(ctx,W,H,l,x,photo,opt){
  opt=opt||{}; var navy="#14213D", gold="#E6B655", sand="#CFC4AE";
  // safe margins (9:16 story image): the app's own bars cover the top and bottom, so the logo, badge and text stay inside
  var sT=opt.safeT||0, sB=opt.safeB||0;
  ctx.fillStyle=navy; ctx.fillRect(0,0,W,H);
  if(photo) promoCoverDraw(ctx,photo,0,0,W,H,opt.zoom||1,opt.dx||0,opt.dy||0); else { ctx.fillStyle="#0D1729"; ctx.fillRect(0,0,W,H) }
  // reel crossfade: the next photo blended over the current one, under the scrim and text
  if(opt.photo2&&opt.fade>0){ ctx.globalAlpha=Math.min(1,opt.fade); promoCoverDraw(ctx,opt.photo2,0,0,W,H,1.04,0,0); ctx.globalAlpha=1 }
  // top scrim so the logo stays legible over light/busy photos too
  var gt=ctx.createLinearGradient(0,0,0,220+sT); gt.addColorStop(0,"rgba(20,33,61,.6)"); gt.addColorStop(1,"rgba(20,33,61,0)"); ctx.fillStyle=gt; ctx.fillRect(0,0,W,220+sT);
  // measure the text block first so it can sit on the footer; the bottom scrim starts just above it
  ctx.direction="rtl"; ctx.textAlign="right"; ctx.textBaseline="middle";
  var pad=Math.round(W*0.055), maxW=W-2*pad, lhgt=Math.round(W*0.075), ch=Math.round(W*0.052);
  var titleFont="800 "+Math.round(W*0.056)+"px 'Noto Kufi Arabic'"; ctx.font=titleFont; var title=promoTitle(l,x); var tl=promoWrap(ctx,title,maxW);
  var fy=H-sB-Math.round(W*0.06), ruleY=fy-Math.round(W*0.045), chipsY=ruleY-Math.round(W*0.03)-ch;
  var priceH=opt.hidePrice?Math.round(W*0.025):Math.round(W*0.105);
  var top=chipsY-priceH-tl.length*lhgt-Math.round(W*0.012);
  var g0=top-Math.round(W*0.16), g=ctx.createLinearGradient(0,g0,0,H); g.addColorStop(0,"rgba(20,33,61,0)"); g.addColorStop((top-g0)/(H-g0),"rgba(20,33,61,.62)"); g.addColorStop(1,"rgba(20,33,61,.92)"); ctx.fillStyle=g; ctx.fillRect(0,g0,W,H-g0);
  // deal badge top-right
  var badge=l.deal==="rent"?"للإيجار":"للبيع"; ctx.font="800 "+Math.round(W*0.034)+"px 'Noto Kufi Arabic'"; var bw=ctx.measureText(badge).width+Math.round(W*0.05);
  promoRound(ctx,W-40-bw,40+sT,bw,Math.round(W*0.062),Math.round(W*0.031)); ctx.fillStyle=gold; ctx.fill(); ctx.fillStyle=navy; ctx.fillText(badge,W-40-Math.round(W*0.025),40+sT+Math.round(W*0.031));
  // logo top-left
  var lh=0; if(opt.logo){ var lw=Math.round(W*0.26); lh=Math.round(lw*opt.logo.height/opt.logo.width); ctx.globalAlpha=.95; ctx.drawImage(opt.logo,36,34+sT,lw,lh); ctx.globalAlpha=1 }
  // text block
  var y=top; ctx.fillStyle="#fff"; ctx.font=titleFont;
  tl.forEach(function(ln,i){ ctx.fillText(ln,W-pad,y+lhgt/2+i*lhgt) }); y+=tl.length*lhgt+Math.round(W*0.012);
  // price
  if(!opt.hidePrice){
    var price=(l.price_usd!=null&&l.price_usd!=="")?"$"+Number(l.price_usd).toLocaleString("en"):"السعر عند التواصل"; ctx.fillStyle=gold; ctx.font="800 "+Math.round(W*0.082)+"px 'Noto Kufi Arabic'"; ctx.direction="ltr"; ctx.textAlign="right"; ctx.fillText(price,W-pad,y+Math.round(W*0.045)); ctx.direction="rtl";
    if(l.deal==="rent"){ ctx.fillStyle=sand; ctx.font="500 "+Math.round(W*0.028)+"px 'Noto Kufi Arabic'"; ctx.textAlign="left"; ctx.fillText(x.rentalPeriod==="daily"?"يومياً":x.rentalPeriod==="yearly"?"سنوياً":"شهرياً",pad,y+Math.round(W*0.045)); ctx.textAlign="right" }
    y+=Math.round(W*0.105);
  } else {
    y+=Math.round(W*0.025);
  }
  // fact chips
  var chips=[]; if(l.area_m2) chips.push((+l.area_m2).toLocaleString("en")+" م²"); if(x.r) chips.push(x.r+" غرف"); if(x.b) chips.push(x.b+" حمام"); var deed=l.deal!=="rent"&&D.TABU[l.tabu]?D.TABU[l.tabu][0]:""; if(deed) chips.push(deed); var cond=(D.COND&&D.COND[l.condition])?D.COND[l.condition][0]:""; if(cond&&chips.length<4) chips.push(cond);
  ctx.font="700 "+Math.round(W*0.027)+"px 'Noto Kufi Arabic'"; var cx=W-pad, ch=Math.round(W*0.052);
  chips.forEach(function(c){ var w=ctx.measureText(c).width+Math.round(W*0.04); if(cx-w<pad) return; promoRound(ctx,cx-w,y,w,ch,ch/2); ctx.fillStyle=(c===deed&&/أخضر/.test(deed))?"#1f8f5f":"rgba(255,255,255,.12)"; ctx.fill(); ctx.fillStyle="#fff"; ctx.fillText(c,cx-Math.round(W*0.02),y+ch/2); cx-=w+Math.round(W*0.012) });
  // footer
  var fy=H-sB-Math.round(W*0.06); ctx.fillStyle="rgba(255,255,255,.14)"; ctx.fillRect(pad,fy-Math.round(W*0.045),W-2*pad,2);
  ctx.fillStyle=gold; ctx.font="800 "+Math.round(W*0.03)+"px 'Noto Kufi Arabic'"; ctx.fillText("ببلاش · بلا عمولة",W-pad,fy);
  ctx.fillStyle="#fff"; ctx.font="700 "+Math.round(W*0.03)+"px Lato, 'Noto Kufi Arabic'"; ctx.direction="ltr"; ctx.textAlign="left"; ctx.fillText("balkoun.com",pad,fy); ctx.direction="rtl"; ctx.textAlign="right";
  return {top:top, logoBottom:34+sT+lh};
}
async function promoImage(l,fmt,opt){
  opt=opt||{}; var x=promoRow(l)||{}; var W=1080, H=fmt==="11"?1080:fmt==="916"?1920:1350; var photos=promoPhotos(l); var src0=opt.photoUrl||photos[0]; var photo=null; if(src0){ try{ photo=await promoLoadImg(src0) }catch(e){} }
  if(src0 && !photo) throw new Error(GX("promoPhotoFail"));   // say so, rather than hand back a black card with the text on it
  var A=await promoAssets(); var c=document.createElement("canvas"); c.width=W; c.height=H; var ctx=c.getContext("2d");
  promoPaint(ctx,W,H,l,x,photo,{logo:A.logo,hidePrice:opt.hidePrice,safeT:fmt==="916"?200:0,safeB:fmt==="916"?300:0});
  return c.toDataURL("image/png");
}
/* 12-second silent reel: each photo with a slow push-in, the card's text panel at the bottom, end card with the logo */
async function promoReel(l,opt,onPct){
  opt=opt||{}; var x=promoRow(l)||{}; var W=1080, H=1920, FPS=24; var photos=promoPhotos(l); var imgs=[];
  if(opt.photoUrl){ photos=[opt.photoUrl].concat(photos.filter(function(u){ return u!==opt.photoUrl })) }
  // one retry per photo: a single dropped connection to storage used to turn into "no photos" for the whole reel
  for(var i=0;i<photos.length;i++){ try{ imgs.push(await promoLoadImg(photos[i])) }catch(e){ try{ imgs.push(await promoLoadImg(photos[i]+(photos[i].indexOf("?")>-1?"&":"?")+"r=1")) }catch(e2){} } }
  if(!imgs.length) throw new Error(GX("lfNoPhotos"));
  var A=await promoAssets();
  var M=await import("/vendor/mp4-muxer-5.1.3/mp4-muxer.esm.js");
  var muxer=new M.Muxer({ target:new M.ArrayBufferTarget(), video:{ codec:"avc", width:W, height:H }, fastStart:"in-memory" });
  var enc=new VideoEncoder({ output:function(chunk,meta){ muxer.addVideoChunk(chunk,meta) }, error:function(e){ throw e } });
  enc.configure({ codec:"avc1.4d0032", width:W, height:H, bitrate:7_000_000, framerate:FPS });
  var per=Math.max(2.2, Math.min(3.2, 10/imgs.length)); var total=Math.round((imgs.length*per+2.4)*FPS);
  var c=document.createElement("canvas"); c.width=W; c.height=H; var ctx=c.getContext("2d");
  for(var f=0; f<total; f++){
    var t=f/FPS; var idx=Math.min(imgs.length-1, Math.floor(t/per)); var u=(t-idx*per)/per;
    if(t<imgs.length*per){
      var zoom=1.04+0.10*u; var dx=(idx%2?1:-1)*40*u;
      // crossfade with the next photo at the end of each slot — promoPaint blends it under the scrim and text
      var next=(u>0.86&&idx<imgs.length-1)?imgs[idx+1]:null;
      var r=promoPaint(ctx,W,H,l,x,imgs[idx],{logo:A.logo,zoom:zoom,dx:dx,dy:-20*u,hidePrice:opt.hidePrice,photo2:next,fade:next?(u-0.86)/0.14:0});
      // photo counter under the logo — only when there is something to count
      if(imgs.length>1){ var cy=r.logoBottom+26; ctx.fillStyle="rgba(0,0,0,.45)"; promoRound(ctx,40,cy,120,56,28); ctx.fill(); ctx.fillStyle="#fff"; ctx.font="700 26px Lato"; ctx.direction="ltr"; ctx.textAlign="center"; ctx.fillText((idx+1)+" / "+imgs.length,100,cy+28); ctx.direction="rtl"; ctx.textAlign="right" }
    } else {
      var te=t-imgs.length*per, k=Math.min(1,te/0.5); ctx.fillStyle="#14213D"; ctx.fillRect(0,0,W,H);
      // end card: the brand mark with only its gold diamond turning once (the header's hdrDiaSpin, ease-in-out over
      // 1.3 s, square and centre still), the wordmark under it, then the tagline and domain
      var sp=Math.min(1,te/1.3), ease=sp<.5?4*sp*sp*sp:1-Math.pow(-2*sp+2,3)/2;
      ctx.globalAlpha=k; promoMark(ctx,W/2,H/2-190,260,2*Math.PI*ease);
      ctx.fillStyle="#CFC4AE"; ctx.font="800 112px 'Noto Kufi Arabic'"; ctx.textAlign="center"; ctx.direction="rtl"; ctx.fillText("بلكون",W/2,H/2+30);
      ctx.font="700 34px Lato"; ctx.direction="ltr"; try{ ctx.letterSpacing="12px" }catch(e){} ctx.fillText("BALKOUN",W/2+6,H/2+100); try{ ctx.letterSpacing="0px" }catch(e){}
      ctx.fillStyle="#E6B655"; ctx.font="800 50px 'Noto Kufi Arabic'"; ctx.direction="rtl"; ctx.fillText("ببلاش · بلا عمولة",W/2,H/2+200); ctx.fillStyle="#fff"; ctx.font="700 46px Lato"; ctx.direction="ltr"; ctx.fillText("balkoun.com",W/2,H/2+280); ctx.direction="rtl"; ctx.textAlign="right"; ctx.globalAlpha=1;
    }
    var frame=new VideoFrame(c,{timestamp:Math.round(f*1e6/FPS), duration:Math.round(1e6/FPS)});
    enc.encode(frame,{keyFrame:f%48===0}); frame.close();
    if(f%6===0){ if(onPct) onPct(Math.round(f/total*100)); await new Promise(function(r){ setTimeout(r,0) }) }
  }
  await enc.flush(); enc.close(); muxer.finalize();
  var blob=new Blob([muxer.target.buffer],{type:"video/mp4"}); return URL.createObjectURL(blob);
}

/* ── «المكاتب المستهدفة» outreach tracker (2026-10-05): the owner's pipeline of offices being courted. Stages new →
   messaged → replied → agreed → account → first_listing → active (or declined). A row links to the member once the
   office signs up (phone match suggested, one click). WhatsApp button opens the chat with the pitch pre-filled. ── */
var OUT_STAGES=["new","messaged","replied","agreed","account","first_listing","active","declined"];
function outStageLabel(s){ return GX("outSt_"+s) }
function outDigits(p){ var d=String(p||"").replace(/\D/g,""); if(d.length===10&&d[0]==="0") d="963"+d.slice(1); if(d.length===9&&d[0]==="9") d="963"+d; return d }
function outWaLink(o){ var d=outDigits(o.phone); if(!d) return ""; var msg=GX("outTemplate").replace(/\{name\}/g,(o.name||"").trim()).replace(/\{source\}/g,(o.source||"").trim()); return "https://wa.me/"+d+"?text="+encodeURIComponent(msg) }
function adminOutreachBody(){
  var rows=ADM.out; if(rows===undefined) return '<div class="blk"><div class="in adashempty">'+(ADM.outErr?'<span style="color:var(--danger)">'+esc(ADM.outErr)+'</span>':t("loading"))+'</div></div>';
  rows=rows||[]; var f=ADM.outFilter||"open", q=(ADM.outQ||"").trim().toLowerCase();
  var counts={}; OUT_STAGES.forEach(function(s){ counts[s]=rows.filter(function(o){ return o.stage===s }).length });
  var due=rows.filter(function(o){ return o.next_at && new Date(o.next_at)<=new Date() && o.stage!=="active" && o.stage!=="declined" }).length;
  var list=rows.filter(function(o){
    if(f==="open" && (o.stage==="active"||o.stage==="declined")) return false;
    if(f==="due" && !(o.next_at && new Date(o.next_at)<=new Date())) return false;
    if(OUT_STAGES.indexOf(f)>-1 && o.stage!==f) return false;
    if(q){ var hay=admNormQ([o.name,o.phone,o.city,o.area,o.source,o.notes].join(" ")); if(hay.indexOf(admNormQ(q))===-1) return false }
    return true });
  var pipe='<div class="astat ikstats">'+OUT_STAGES.map(function(s){ return '<button type="button" class="astat ikstat'+(f===s?' on':'')+'" data-outf="'+s+'" style="cursor:pointer;border:0"><b class="ltr">'+counts[s]+'</b><span>'+outStageLabel(s)+'</span></button>' }).join("")+'</div>';
  var tools='<div class="rtop" style="margin:10px 0"><input id="outQ" dir="auto" class="aq" placeholder="'+esc(GX("outSearchPH"))+'" value="'+escOnce(ADM.outQ||"")+'" data-allow-autofill style="max-width:260px">'+
    '<button type="button" class="ab'+(f==="open"?' ok':'')+'" data-outf="open">'+GX("outOpen")+'</button>'+
    '<button type="button" class="ab'+(f==="due"?' ok':'')+'" data-outf="due">⏰ '+GX("outDue")+(due?' <b class="ltr">'+due+'</b>':'')+'</button>'+
    '<button type="button" class="ab'+(f==="all"?' ok':'')+'" data-outf="all">'+GX("lfAll")+'</button>'+
    '<button type="button" class="ab ok" id="outAdd" style="margin-inline-start:auto">+ '+GX("outAdd")+'</button></div>';
  var addForm=ADM.outAdd?'<div class="blk" style="margin-bottom:12px"><h3>'+GX("outAdd")+'</h3><div class="in"><div class="row3x">'+
      '<div class="fl"><label>'+GX("outName")+'</label><input id="oaName" data-allow-autofill placeholder="'+esc(GX("outNamePH"))+'"></div>'+
      '<div class="fl"><label>'+GX("lfPhone")+'</label><input id="oaPhone" class="ltr" data-allow-autofill inputmode="tel" placeholder="09xx xxx xxx"></div>'+
      '<div class="fl"><label>'+t("city")+'</label><input id="oaCity" data-allow-autofill value="دمشق"></div></div>'+
    '<div class="row3x"><div class="fl"><label>'+GX("outArea")+'</label><input id="oaArea" data-allow-autofill placeholder="'+esc(GX("outAreaPH"))+'"></div>'+
      '<div class="fl"><label>'+GX("outSource")+'</label><input id="oaSource" data-allow-autofill placeholder="'+esc(GX("outSourcePH"))+'"></div>'+
      '<div class="fl"><label>'+GX("outNotes")+'</label><input id="oaNotes" data-allow-autofill></div></div>'+
    '<div class="ld-acts"><button class="ab ok" id="oaSave">'+t("save")+'</button><button class="ab" id="oaCancel">'+t("cancel")+'</button><span id="oaMsg" class="hintx"></span></div></div></div>':'';
  var fmtD=function(iso){ return iso?when(iso):"—" };
  var trs=list.map(function(o){
    var linked=o.user_id?'<a data-byuser="'+o.user_id+'" data-name="'+esc((o.user_name||"")+" "+(o.user_family||""))+'" class="uname">'+esc(((o.user_name||"")+" "+(o.user_family||"")).trim()||o.member_no||GX("agView"))+'</a>'+(o.listings!=null?' · <span class="ltr">'+o.listings+'</span> '+GX("houseListings"):''):
      (o.match_user?'<button type="button" class="ab" data-outlink="'+o.id+':'+o.match_user+'" title="'+esc(GX("outLinkHint"))+'">🔗 '+esc(o.match_name||GX("outLink"))+'</button>':'<span class="hintx">—</span>');
    var overdue=o.next_at && new Date(o.next_at)<=new Date() && o.stage!=="active" && o.stage!=="declined";
    return '<tr'+(overdue?' class="aoverdue"':'')+'>'+
      '<td><b>'+esc(o.name)+'</b>'+(o.area||o.city?'<br><small>'+esc([o.area,o.city].filter(Boolean).join(" · "))+'</small>':'')+(o.source?'<br><small style="color:var(--light)">'+esc(o.source)+'</small>':'')+'</td>'+
      '<td class="ltr">'+(o.phone?esc(o.phone):'—')+'</td>'+
      '<td><select class="lvlpick" data-outstage="'+o.id+'">'+OUT_STAGES.map(function(s){ return '<option value="'+s+'"'+(o.stage===s?' selected':'')+'>'+outStageLabel(s)+'</option>' }).join("")+'</select></td>'+
      '<td>'+linked+'</td>'+
      '<td class="ltr"><small>'+fmtD(o.last_contact_at)+'</small></td>'+
      '<td><input type="date" class="ltr" data-outnext="'+o.id+'" value="'+(o.next_at?new Date(o.next_at).toISOString().slice(0,10):'')+'" style="width:140px"'+(overdue?' title="'+esc(GX("outDue"))+'"':'')+'></td>'+
      '<td><input data-outnotes="'+o.id+'" value="'+escOnce(o.notes||"")+'" placeholder="…" style="width:170px" data-allow-autofill></td>'+
      '<td><div class="eacts">'+(o.phone?'<a class="ab ok" href="'+outWaLink(o)+'" target="_blank" rel="noopener" data-outwa="'+o.id+'">💬 '+GX("outWa")+'</a>':'')+
        '<button type="button" class="ab" data-outtouch="'+o.id+'" title="'+esc(GX("outTouchHint"))+'">✓ '+GX("outTouch")+'</button>'+
        '<button type="button" class="ab bad" data-outdel="'+o.id+'">'+t("del")+'</button></div></td></tr>' }).join("");
  var table=list.length?'<div class="atable"><table><colgroup><col style="width:22%"><col style="width:120px"><col style="width:140px"><col style="width:170px"><col style="width:96px"><col style="width:150px"><col style="width:190px"><col></colgroup><thead><tr>'+[GX("outName"),GX("lfPhone"),GX("outStage"),GX("outAccount"),GX("outLast"),GX("outNext"),GX("outNotes"),""].map(function(h){ return '<th>'+h+'</th>' }).join("")+'</tr></thead><tbody>'+trs+'</tbody></table></div>':'<div class="adashempty">'+GX("outNone")+'</div>';
  return '<div class="blk"><h3>'+GX("tOutreach")+' <span class="n">'+rows.length+'</span></h3><div class="in"><div class="hintx" style="margin-bottom:10px">'+GX("outHint")+'</div>'+pipe+tools+'</div></div>'+addForm+'<div class="blk"><div class="in" style="padding:0">'+table+'</div></div>'+
    '<div class="blk" style="margin-top:12px"><h3>'+GX("outTemplateH")+'</h3><div class="in"><div class="hintx" style="margin-bottom:6px">'+GX("outTemplateHint")+'</div><pre style="white-space:pre-wrap;font-family:inherit;font-size:13px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px;direction:rtl">'+esc(GX("outTemplate"))+'</pre></div></div>';
}
function wireAdminOutreach(){
  if(!ADM._outLoaded){ ADM._outLoaded=true; ADM.outErr=null; ADM.out=undefined;
    rpcScoped("bk_admin_outreach_list",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.out=r||[]; render() }).catch(function(e){ ADM.out=[]; ADM.outErr=e.message||"error"; render() }) }
  var reload=function(){ return rpcScoped("bk_admin_outreach_list",{p_token:ADM.token,p_country:admScope()}).then(function(r){ ADM.out=r||[]; render() }) };
  var save=function(id,data){ return rpc("bk_admin_outreach_save",{p_token:ADM.token,p_id:id,p_data:data}) };
  $$("[data-outf]").forEach(function(b){ b.onclick=function(){ ADM.outFilter=this.dataset.outf; render() } });
  var q=$("#outQ"); if(q){ q.oninput=function(){ ADM.outQ=this.value; clearTimeout(q._t); q._t=setTimeout(function(){ var pos=q.selectionStart; render(); var nq=$("#outQ"); if(nq){ nq.focus(); try{ nq.setSelectionRange(pos,pos) }catch(e){} } },350) } }
  var add=$("#outAdd"); if(add) add.onclick=function(){ ADM.outAdd=!ADM.outAdd; render(); var n=$("#oaName"); if(n) n.focus() };
  var cancel=$("#oaCancel"); if(cancel) cancel.onclick=function(){ ADM.outAdd=false; render() };
  var sv=$("#oaSave"); if(sv) sv.onclick=async function(){ var m=$("#oaMsg"); var data={name:$("#oaName").value,phone:$("#oaPhone").value,city:$("#oaCity").value,area:$("#oaArea").value,source:$("#oaSource").value,notes:$("#oaNotes").value,stage:"new",country_code:(admScope()&&admScope()!=="ALL")?admScope():COUNTRY};
    if(data.name.trim().length<2){ if(m) m.textContent=GX("outNeedName"); return } this.disabled=true;
    try{ var r=await save(null,data); if(r&&r.error){ if(m) m.textContent=r.error; this.disabled=false; return } ADM.outAdd=false; await reload() }catch(e){ if(m) m.textContent=e.message||"error"; this.disabled=false } };
  $$("[data-outstage]").forEach(function(s){ s.onchange=async function(){ var id=+this.dataset.outstage; var st=this.value; var patch={stage:st}; if(st==="messaged") patch.last_contact_at=new Date().toISOString(); try{ await save(id,patch); await reload() }catch(e){ admAlert(e.message||"error") } } });
  $$("[data-outnext]").forEach(function(i){ i.onchange=async function(){ var id=+this.dataset.outnext; try{ await save(id,{next_at:this.value?new Date(this.value+"T09:00:00").toISOString():""}); await reload() }catch(e){ admAlert(e.message||"error") } } });
  $$("[data-outnotes]").forEach(function(i){ i.onchange=async function(){ var id=+this.dataset.outnotes; try{ await save(id,{notes:this.value}) }catch(e){ admAlert(e.message||"error") } } });
  $$("[data-outwa]").forEach(function(a){ a.addEventListener("click",function(){ var id=+this.dataset.outwa; var o=(ADM.out||[]).find(function(r){ return r.id===id }); var patch={last_contact_at:new Date().toISOString()}; if(o&&o.stage==="new") patch.stage="messaged"; save(id,patch).then(reload).catch(function(){}) }) });
  $$("[data-outtouch]").forEach(function(b){ b.onclick=async function(){ var id=+this.dataset.outtouch; try{ await save(id,{last_contact_at:new Date().toISOString()}); await reload() }catch(e){ admAlert(e.message||"error") } } });
  $$("[data-outlink]").forEach(function(b){ b.onclick=async function(){ var p=this.dataset.outlink.split(":"); try{ await save(+p[0],{user_id:p[1],stage:"account"}); await reload() }catch(e){ admAlert(e.message||"error") } } });
  $$("[data-outdel]").forEach(function(b){ b.onclick=async function(){ if(!(await admAsk(GX("outDelConfirm")))) return; try{ await rpc("bk_admin_outreach_delete",{p_token:ADM.token,p_id:+this.dataset.outdel}); await reload() }catch(e){ admAlert(e.message||"error") } } });
}

/* ═══ «الأماكن الإعلانية» (owner, 2026-10-30) ═══
   One calendar for everything Balkoun sells: featuring at the top of a governorate's results, the home squares, the home
   banner and the banner between search results. Each day shows the places taken against the cap (green = free, amber =
   one or two left, red = full); «عميل يسأل» finds the nearest stays that fit; a day's panel lists what runs that day with
   edit / extend / report / stop. Data: bk_admin_placements (bookings = engagements rows), caps from site_content.extras. */
Object.assign(GX_T,{
  waFabL:{ar:"زر واتساب العائم (الدائرة الخضراء أسفل الشاشة)",en:"Floating WhatsApp button",de:"Schwebender WhatsApp-Knopf"},
  waFabPromote:{ar:"في صفحة «روّج إعلانك» فقط",en:"Only on the promote page",de:"Nur auf der Werbeseite"}, waFabNoHome:{ar:"في كل الصفحات ما عدا الرئيسية",en:"Every page except the home page",de:"Überall außer Startseite"}, waFabAll:{ar:"في كل الصفحات",en:"Every page",de:"Überall"}, waFabOff:{ar:"مخفي",en:"Hidden",de:"Ausgeblendet"},
  botOffCol:{ar:"البوت لا يرد",en:"Bot silent",de:"Bot stumm"}, botOffH:{ar:"بوت واتساب",en:"WhatsApp bot",de:"WhatsApp-Bot"},
  botOffL:{ar:"البوت لا يرد على هذا العضو",en:"The bot does not answer this member",de:"Der Bot antwortet diesem Mitglied nicht"},
  botOffHint:{ar:"لمن لا ينشر إعلاناته بالرسائل: رسائله إلى واتساب بلكون لا يقرأها البوت ولا يرد عليها، وتردّ أنت عليه بنفسك.",en:"For members who don't post listings by message: the bot neither reads nor answers their WhatsApp messages; you reply yourself.",de:"Für Mitglieder, die nicht per Nachricht inserieren: der Bot liest und beantwortet ihre Nachrichten nicht."},
  botOffOn:{ar:"البوت لن يرد على هذا العضو",en:"The bot will not answer this member",de:"Bot antwortet nicht mehr"}, botOffOff:{ar:"البوت يرد على هذا العضو",en:"The bot answers this member",de:"Bot antwortet wieder"},
  tPlacements:{ar:"الأماكن الإعلانية",en:"Ad placements",de:"Werbeplätze"},
  plc_featured:{ar:"تمييز",en:"Featured",de:"Hervorgehoben"}, plc_square:{ar:"مربعات",en:"Squares",de:"Quadrate"},
  plc_banner:{ar:"بانر الرئيسية",en:"Home banner",de:"Startseiten-Banner"}, plc_results:{ar:"إعلان بين النتائج",en:"Ad between results",de:"Anzeige in Ergebnissen"}, plc_side:{ar:"بانر جانبي",en:"Side banner",de:"Seitenbanner"},
  plc_featuredL:{ar:"تمييز في أول النتائج",en:"Featured at the top of results",de:"Oben in den Ergebnissen"}, plc_squareL:{ar:"مربع في الرئيسية",en:"Home-page square",de:"Quadrat auf der Startseite"},
  plc_bannerL:{ar:"بانر الرئيسية",en:"Home-page banner",de:"Startseiten-Banner"}, plc_resultsL:{ar:"إعلان بحجم البطاقة بين النتائج",en:"Card-sized ad between results",de:"Anzeige in Kartengröße zwischen Ergebnissen"}, plc_sideL:{ar:"بانر جانبي تحت الخريطة (كمبيوتر)",en:"Side banner under the map (computer)",de:"Seitenbanner unter der Karte (Computer)"},
  plcS_featured:{ar:"تمييز",en:"Feat.",de:"Hervor."}, plcS_square:{ar:"مربعات",en:"Squares",de:"Quadr."}, plcS_banner:{ar:"بانر",en:"Banner",de:"Banner"}, plcS_side:{ar:"جانبي",en:"Side",de:"Seite"}, plcS_results:{ar:"نتائج",en:"Results",de:"Ergebn."},
  plcAll:{ar:"الكل",en:"All",de:"Alle"}, plcToday:{ar:"اليوم",en:"Today",de:"Heute"},
  plcFree:{ar:"يوجد مكان",en:"Free",de:"Frei"}, plcFew:{ar:"مكان أو مكانان",en:"1–2 left",de:"1–2 frei"}, plcFull:{ar:"ممتلئ",en:"Full",de:"Voll"},
  plcLeft:{ar:"متاح {n}",en:"{n} free",de:"{n} frei"},
  plcAsk:{ar:"عميل يسأل: متى يتوفر مكان؟",en:"A client asks: when is there a place?",de:"Ein Kunde fragt: wann ist ein Platz frei?"},
  plcW1:{ar:"أسبوع",en:"1 week",de:"1 Woche"}, plcW2:{ar:"أسبوعان",en:"2 weeks",de:"2 Wochen"}, plcM1:{ar:"شهر",en:"1 month",de:"1 Monat"},
  plcFind:{ar:"اعرض أقرب المواعيد",en:"Show the nearest dates",de:"Nächste Termine zeigen"},
  plcNearest:{ar:"أقرب المواعيد المتاحة:",en:"Nearest free dates:",de:"Nächste freie Termine:"},
  plcFromTo:{ar:"من {a} إلى {b}",en:"{a} – {b}",de:"{a} – {b}"}, plcMinFree:{ar:"يبقى {n} على الأقل كل يوم",en:"at least {n} free every day",de:"mindestens {n} täglich frei"},
  plcNone:{ar:"لا يوجد مكان لهذه المدة خلال الأشهر الأربعة القادمة. أضف العميل إلى قائمة الانتظار.",en:"No place for this length in the next four months. Put the client on the waiting list.",de:"In den nächsten vier Monaten kein Platz. Kunden auf die Warteliste setzen."},
  plcDayRuns:{ar:"ما يعمل في هذا اليوم",en:"Running on this day",de:"An diesem Tag aktiv"}, plcNothing:{ar:"لا شيء في هذا اليوم.",en:"Nothing on this day.",de:"An diesem Tag nichts."},
  plcFromD:{ar:"من",en:"from",de:"ab"}, plcToD:{ar:"إلى",en:"to",de:"bis"}, plcOpenEnd:{ar:"بلا نهاية",en:"no end",de:"ohne Ende"},
  plcPaid:{ar:"مدفوع",en:"Paid",de:"Bezahlt"}, plcUnpaid:{ar:"غير مدفوع",en:"Unpaid",de:"Unbezahlt"}, plcReward:{ar:"مكافأة",en:"Reward",de:"Belohnung"},
  plcEdit:{ar:"تعديل",en:"Edit",de:"Bearbeiten"}, plcExtend:{ar:"تمديد",en:"Extend",de:"Verlängern"}, plcReport:{ar:"تقرير",en:"Report",de:"Bericht"}, plcStop:{ar:"إيقاف",en:"Stop",de:"Stoppen"},
  plcStopConfirm:{ar:"إيقاف هذا الحجز الآن؟ يتوقف التمييز أو الإعلان فوراً.",en:"Stop this booking now? The featuring or ad ends at once.",de:"Buchung jetzt beenden? Hervorhebung bzw. Anzeige endet sofort."},
  plcClient:{ar:"العميل",en:"Client",de:"Kunde"}, plcPhone:{ar:"الهاتف",en:"Phone",de:"Telefon"}, plcPrice:{ar:"السعر $",en:"Price $",de:"Preis $"}, plcNotes:{ar:"ملاحظات",en:"Notes",de:"Notizen"},
  plcStart:{ar:"البداية",en:"Start",de:"Beginn"}, plcEnd:{ar:"النهاية",en:"End",de:"Ende"}, plcSave:{ar:"حفظ",en:"Save",de:"Speichern"}, plcCancel:{ar:"إلغاء",en:"Cancel",de:"Abbrechen"},
  plcPlus:{ar:"+{n} يوماً",en:"+{n} days",de:"+{n} Tage"},
  plcFullOn:{ar:"لا مكان في {d}. اختر تاريخاً آخر.",en:"No place on {d}. Pick other dates.",de:"Am {d} kein Platz. Andere Daten wählen."},
  plcLinkCopied:{ar:"نُسخ رابط التقرير",en:"Report link copied",de:"Berichtslink kopiert"},
  plcNew:{ar:"+ حجز جديد",en:"+ New booking",de:"+ Neue Buchung"}, plcNewOn:{ar:"+ حجز يبدأ {d}",en:"+ Booking from {d}",de:"+ Buchung ab {d}"},
  plcWhat:{ar:"الخدمة",en:"Service",de:"Leistung"}, plcGov:{ar:"المحافظة",en:"Governorate",de:"Gouvernement"}, plcLen:{ar:"المدة",en:"Length",de:"Dauer"},
  plcListing:{ar:"رقم الإعلان (مثل SY10644)",en:"Listing ref (e.g. SY10644)",de:"Anzeigen-Nr. (z. B. SY10644)"},
  plcNoListing:{ar:"لم أجد إعلاناً منشوراً بهذا الرقم.",en:"No live listing with this ref.",de:"Keine aktive Anzeige mit dieser Nummer."},
  plcBook:{ar:"احجز",en:"Book",de:"Buchen"}, plcBooked:{ar:"تم الحجز ✓",en:"Booked ✓",de:"Gebucht ✓"},
  plcSquareHow:{ar:"المربعات تُضاف من صفحة «المربعات الإعلانية» بالصورة والرابط، ثم تظهر هنا تلقائياً بتواريخها.",en:"Squares are added in «Ad squares» with their image and link, then show here with their dates.",de:"Quadrate werden unter «Werbequadrate» angelegt und erscheinen dann hier."},
  plcBannerNo:{ar:"أي بانر",en:"Which banner",de:"Welches Banner"}, plcBannerN:{ar:"البانر {n}",en:"Banner {n}",de:"Banner {n}"},
  plcGovAll:{ar:"كل المحافظات",en:"All governorates",de:"Alle Gouvernements"}, plcDeal:{ar:"البيع أو الإيجار",en:"Sale or rent",de:"Kauf oder Miete"},
  plcDealBoth:{ar:"الاثنان",en:"Both",de:"Beides"}, plcDealSale:{ar:"بيع",en:"Sale",de:"Kauf"}, plcDealRent:{ar:"إيجار",en:"Rent",de:"Miete"},
  plcMedia:{ar:"الصورة أو الفيديو",en:"Image or video",de:"Bild oder Video"}, plcLink:{ar:"عند الضغط يفتح: رابط أو رقم واتساب",en:"Opens when tapped: a link or a WhatsApp number",de:"Beim Antippen: Link oder WhatsApp-Nummer"},
  plcNoLink:{ar:"بدون رابط أو رقم لا يفتح البانر شيئاً عند الضغط.",en:"Without a link or number the banner opens nothing when tapped.",de:"Ohne Link oder Nummer öffnet das Banner nichts."},
  plcShape:{ar:"هكذا يراه الزائر (بنسبة {r}). الأجزاء خارج الإطار تُقص.",en:"This is how visitors see it ({r}). Anything outside the frame is cropped.",de:"So sehen es Besucher ({r}). Außerhalb wird abgeschnitten."},
  plcChange:{ar:"تغيير الصورة",en:"Change image",de:"Bild ändern"},
  plcSponsor:{ar:"اسم المعلن (يظهر على البانر)",en:"Advertiser name (shown on the banner)",de:"Werbetreibender (auf dem Banner)"},
  plcUploading:{ar:"جارٍ الرفع…",en:"Uploading…",de:"Wird hochgeladen…"}, plcNoMedia:{ar:"أضف صورة أو فيديو أولاً.",en:"Add an image or video first.",de:"Zuerst Bild oder Video hinzufügen."},
  plcBannerHint:{ar:"يحلّ محل محتوى هذا البانر في الصفحة الرئيسية طوال مدة الحجز، ثم يعود البانر كما كان. اجعل الصورة عرضية بنسبة البانر: {w}×{h} (أو ضعفها لصورة أوضح).",en:"Replaces this banner's content on the home page for the booking, then the banner returns as it was. Make the image the banner's shape: {w}×{h} (or double for sharpness).",de:"Ersetzt den Inhalt dieses Banners für die Buchungsdauer. Bildformat wie das Banner: {w}×{h}."},
  plcResultsHint:{ar:"يظهر كبطاقة بين الإعلانات العقارية، بعد كل 8 بطاقات، فقط حين تكون النتائج 8 أو أكثر. «كل المحافظات» يحتاج مكاناً فارغاً في كل محافظة. الصورة 1200×900 (نسبة 4:3، مثل صور الإعلانات)، ونفس البطاقة على الهاتف والكمبيوتر.",en:"Shows as a card among the listings, after every 8 cards, only when there are 8 or more. «All governorates» needs a free place in every governorate. Image 1200×900 (4:3, like listing photos); the same card on phone and computer.",de:"Erscheint als Karte nach je 8 Anzeigen, nur bei 8+ Ergebnissen. Bild 1200×900 (4:3)."},
  plcSideHint:{ar:"يظهر تحت الخريطة بجانب النتائج على الكمبيوتر (لا يظهر على الهاتف). الصورة 1200×628، نفس مقاس صورة إعلان فيسبوك العادي.",en:"Shows under the map beside the results on a computer (not on phones). Image 1200×628, the usual Facebook link-ad size.",de:"Unter der Karte neben den Ergebnissen am Computer (nicht am Handy). Bild 1200×628."},
  plcLayout:{ar:"شكل الإعلان",en:"Ad layout",de:"Layout"}, plcLayCard:{ar:"بطاقة: صورة 4:3 + الاسم والنص والزر",en:"Card: 4:3 photo + name, text and button",de:"Karte: Foto 4:3 + Text"},
  plcLayFull:{ar:"صورة كاملة: الصورة أو الفيديو أو GIF يملأ البطاقة كلها (1080×1350)",en:"Full photo: the photo, video or GIF fills the whole card (1080×1350)",de:"Vollbild: Foto/Video/GIF füllt die Karte (1080×1350)"},
  plcAdText:{ar:"نص قصير تحت الاسم (اختياري)",en:"Short text under the name (optional)",de:"Kurzer Text unter dem Namen (optional)"},
  plcAdSql:{ar:"حجز البانرات يحتاج تحديث قاعدة البيانات (ملف 2026-10-30_ad_placements_phase2.sql).",en:"Booking banners needs the database update (2026-10-30_ad_placements_phase2.sql).",de:"Banner-Buchung braucht das Datenbank-Update."},
  plcGoSquares:{ar:"افتح المربعات الإعلانية",en:"Open ad squares",de:"Werbequadrate öffnen"},
  plcWaitH:{ar:"قائمة الانتظار",en:"Waiting list",de:"Warteliste"}, plcWaitNone:{ar:"لا أحد ينتظر.",en:"Nobody waiting.",de:"Niemand wartet."},
  plcWaitAdd:{ar:"+ أضف إلى الانتظار",en:"+ Add to waiting list",de:"+ Auf Warteliste"}, plcWaitDays:{ar:"يريد {n} يوماً",en:"wants {n} days",de:"möchte {n} Tage"},
  plcCapsH:{ar:"عدد الأماكن",en:"Places",de:"Plätze"}, plcCapsHint:{ar:"التمييز والإعلان بين النتائج والبانر الجانبي: في كل محافظة. المربعات وبانر الرئيسية: للموقع كله.",en:"Featuring and results banner: per governorate. Squares and home banner: whole site.",de:"Hervorhebung und Ergebnis-Banner: je Gouvernement. Quadrate und Startseiten-Banner: gesamt."},
  plcNeedSql:{ar:"هذا القسم يحتاج تحديث قاعدة البيانات (ملف 2026-10-30_ad_placements.sql) قبل أن يعمل.",en:"This section needs the database update (2026-10-30_ad_placements.sql) first.",de:"Dieser Bereich braucht zuerst das Datenbank-Update."},
  plcDow:{ar:"السبت,الأحد,الاثنين,الثلاثاء,الأربعاء,الخميس,الجمعة",en:"Sat,Sun,Mon,Tue,Wed,Thu,Fri",de:"Sa,So,Mo,Di,Mi,Do,Fr"},
  plcMonths:{ar:"كانون الثاني,شباط,آذار,نيسان,أيار,حزيران,تموز,آب,أيلول,تشرين الأول,تشرين الثاني,كانون الأول",en:"January,February,March,April,May,June,July,August,September,October,November,December",de:"Januar,Februar,März,April,Mai,Juni,Juli,August,September,Oktober,November,Dezember"},
  plcViews:{ar:"مشاهدة",en:"views",de:"Aufrufe"}, plcClicks:{ar:"ضغطة",en:"clicks",de:"Klicks"}, plcContacts:{ar:"تواصل",en:"contacts",de:"Kontakte"}
});
var PLC_KINDS=["featured","square","banner","results","side"], PLC_PER_GOV={featured:true,results:true,side:true};
function plcTargeted(p){ return p==="results"||p==="side" }   // booked per governorate (or all of them) and sale / rent
// what the banner opens: a web link as typed (https:// added when missing), or a phone number turned into a WhatsApp chat
function plcLinkNorm(v){ v=String(v||"").trim(); if(!v) return null;
  if(/^[+\d][\d\s()\-]{6,}$/.test(v)){ var d=v.replace(/\D/g,"").replace(/^00/,""); if(/^0/.test(d)) d=({SY:"963",LB:"961"}[COUNTRY]||"963")+d.slice(1); return "https://wa.me/"+d }
  if(!/^https?:\/\//i.test(v) && /\./.test(v)) return "https://"+v; return v }
// the banner's shape on the site: results banners are 16:5 everywhere; a home banner takes its Studio size
function plcRatio(p,bn,lay){ if(p==="results") return lay==="full"?[4,5]:[4,3]; if(p==="side") return [1200,628]; try{ var d=bannerDims(bannersConfig()[(bn||1)-1],false); return [d.w,d.h] }catch(e){ return [16,5] } }
function plcPreview(url,mt,p,bn,lay){ var r=plcRatio(p,bn,lay), fit=plcTargeted(p)?"cover":"contain";
  return '<div style="border:1px solid var(--pc-line);border-radius:8px;overflow:hidden;aspect-ratio:'+r[0]+'/'+r[1]+';background:#fff">'+(mt==="video"?'<video src="'+esc(url)+'" muted autoplay loop playsinline style="display:block;width:100%;height:100%;object-fit:'+fit+'"></video>':'<img src="'+esc(url)+'" alt="" style="display:block;width:100%;height:100%;object-fit:'+fit+'">')+'</div>'+
    '<div class="hintx" style="font-size:11.5px">'+GX("plcShape").replace("{r}",p==="results"?(lay==="full"?"4:5":"4:3"):r[0]+"×"+r[1])+'</div>' }
function plcState(){ if(!ADM.plc){ var n=new Date(); ADM.plc={y:n.getFullYear(),m:n.getMonth(),view:"all",gov:null,sel:plcKey(n),data:null,err:null,find:null,edit:null,form:null} } return ADM.plc }
function plcKey(d){ return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0") }
function plcDate(k){ var p=String(k).slice(0,10).split("-"); return new Date(+p[0],+p[1]-1,+p[2]) }
function plcAdd(k,n){ var d=plcDate(k); d.setDate(d.getDate()+n); return plcKey(d) }
function plcHuman(k){ var d=plcDate(k), M=GX("plcMonths").split(","); return d.getDate()+" "+M[d.getMonth()] }
// a booking's stay as day keys; an open end runs far ahead
function plcSpan(b){ var s=b.starts_at?plcKey(new Date(b.starts_at)):null, u=b.until&&!/infinity/i.test(String(b.until))?plcKey(new Date(b.until)):"9999-12-31"; return [s,u] }
function plcUsed(p,gov,day,except){ var D=plcState().data; if(!D) return 0;
  return (D.bookings||[]).filter(function(b){ if(b.status==="waiting"||b.placement!==p||(except&&b.id===except)) return false;
    if(PLC_PER_GOV[p] && gov!=null && !(b.gov_id===gov || (plcTargeted(p) && b.gov_id==null))) return false;
    var sp=plcSpan(b); return sp[0] && sp[0]<=day && sp[1]>=day }).length }
function plcCap(p){ var D=plcState().data; return (D&&D.caps&&+D.caps[p])||({featured:10,square:15,banner:3,results:3,side:3})[p] }
function plcCls(n,cap){ return n>=cap?"full":(cap-n)<=2?"warn":"ok" }
function plcGovFor(p){ var S=plcState(); return PLC_PER_GOV[p]?S.gov:null }
function plcLoad(){ var S=plcState(), from=plcKey(new Date(S.y,S.m,1)), to=plcAdd(from,125);
  S.data=null; S.err=null;
  rpcScoped("bk_admin_placements",{p_token:ADM.token,p_country:COUNTRY,p_from:from,p_to:to}).then(function(r){ S.data=r||{bookings:[]}; if(S.gov==null && r&&r.govs&&r.govs[0]) S.gov=r.govs[0].id; render() })
    .catch(function(e){ S.err=/bk_admin_placements|function|schema cache/i.test(String(e&&e.message))?GX("plcNeedSql"):(e.message||"error"); render() }) }
// the nearest stays (from today) where every day has a free place
function plcFind(p,gov,days){ var out=[], today=plcKey(new Date()), cap=plcCap(p);
  for(var i=0;i<120 && out.length<3;i++){ var st=plcAdd(today,i), ok=true, min=cap;
    for(var j=0;j<days;j++){ var u=plcUsed(p,gov,plcAdd(st,j)); if(u>=cap){ ok=false; break } min=Math.min(min,cap-u) }
    if(ok){ out.push({s:st,e:plcAdd(st,days-1),min:min}); i+=Math.min(days,7)-1 } }
  return out }
function plcCss(){ return '<style id="plcCss">'+
  '.plc{--pc-card:#fff;--pc-card2:#F6F7F9;--pc-line:#E4E4E7;--pc-mut:#6B7280;--pc-ok:#2E7D5B;--pc-okw:#E7F5EE;--pc-warn:#9A6A12;--pc-warnw:#FBF1DC;--pc-full:#B3271E;--pc-fullw:#FBE9E7;--pc-gold:#CA9051}'+
  'html.adm-dark .plc{--pc-card:hsla(222,27%,13%,1);--pc-card2:hsla(222,27%,16%,1);--pc-line:hsla(222,20%,25%,1);--pc-mut:#8C97AB;--pc-ok:#7FD9A8;--pc-okw:rgba(46,163,107,.16);--pc-warn:#F0C67A;--pc-warnw:rgba(217,161,59,.16);--pc-full:#F09A9A;--pc-fullw:rgba(212,91,91,.16)}'+
  '.plc .ltr{direction:ltr;unicode-bidi:isolate;display:inline-block;font-variant-numeric:tabular-nums}'+
  '.plc-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.plc-mnav{display:flex;align-items:center;gap:6px;margin-inline-start:auto}.plc-mnav b{min-width:150px;text-align:center;font-size:17px}'+
  '.plc-tabs{display:flex;gap:6px;flex-wrap:wrap}.plc-tabs button{border:1px solid var(--pc-line);background:transparent;color:inherit;border-radius:999px;padding:6px 13px;font:700 13.5px inherit;cursor:pointer}.plc-tabs button.on{background:var(--pc-gold);border-color:var(--pc-gold);color:#11213F}'+
  '.plc-legend{display:flex;gap:12px;color:var(--pc-mut);font-size:12.5px;margin-inline-start:auto}.plc-legend i{display:inline-block;width:11px;height:11px;border-radius:3px;margin-inline-end:5px;vertical-align:-1px}'+
  '.plc-find{margin-top:14px;border:1px solid rgba(202,144,81,.5);background:rgba(202,144,81,.07);border-radius:12px;padding:12px 14px}.plc-find .q{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.plc-find .q b{font-size:15px;margin-inline-end:4px}'+
  '.plc-find select,.plc select,.plc input[type=text],.plc input[type=date],.plc input[type=number]{height:36px;border:1px solid var(--pc-line);background:var(--pc-card);color:inherit;border-radius:8px;padding:0 9px;font:inherit}'+
  '.plc-res{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}.plc-res .lbl{color:var(--pc-mut);font-size:13px}'+
  '.plc-opt{border:1px solid var(--pc-ok);background:var(--pc-okw);color:inherit;border-radius:10px;padding:7px 11px;font:700 13.5px inherit;cursor:pointer;text-align:start}.plc-opt small{display:block;font-weight:400;color:var(--pc-ok);font-size:11.5px}.plc-opt.on{outline:2px solid var(--pc-ok)}'+
  '.plc-wrap{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:16px;margin-top:14px;align-items:start}'+
  '.plc-cal{background:var(--pc-card);border:1px solid var(--pc-line);border-radius:12px;overflow:hidden}.plc-dow,.plc-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}'+
  '.plc-dow div{padding:7px;text-align:center;color:var(--pc-mut);font-size:12.5px;font-weight:700;background:var(--pc-card2);border-bottom:1px solid var(--pc-line)}'+
  '.plc-day{min-height:104px;border-inline-start:1px solid var(--pc-line);border-bottom:1px solid var(--pc-line);padding:6px 7px;cursor:pointer;position:relative}.plc-day:nth-child(7n+1){border-inline-start:0}'+
  '.plc-day.out{cursor:default;background:var(--pc-card2);opacity:.45}.plc-day.past{opacity:.6}.plc-day.sel{outline:2px solid var(--pc-gold);outline-offset:-2px}'+
  '.plc-day .n{font-weight:800;font-size:14px}.plc-day.today .n{background:var(--pc-gold);color:#11213F;border-radius:999px;padding:0 7px}'+
  '.plc-day.fit{background:var(--pc-okw)}.plc-day.fit::after{content:"";position:absolute;inset:0;border:2px solid var(--pc-ok);pointer-events:none}'+
  '.plc-rows{display:grid;gap:3px;margin-top:5px}.plc-r{display:flex;justify-content:space-between;gap:4px;font-size:11.5px;border-radius:4px;padding:1px 5px;font-weight:700}'+
  '.plc-r.ok,.plc-big.ok .c{background:var(--pc-okw);color:var(--pc-ok)}.plc-r.warn,.plc-big.warn .c{background:var(--pc-warnw);color:var(--pc-warn)}.plc-r.full,.plc-big.full .c{background:var(--pc-fullw);color:var(--pc-full)}'+
  '.plc-big .c{display:inline-block;margin-top:5px;border-radius:6px;padding:1px 7px;font-weight:800;font-size:17px}.plc-big small{display:block;color:var(--pc-mut);font-size:11.5px;margin-top:2px}'+
  '.plc-sq{display:grid;grid-template-columns:repeat(5,12px);gap:3px;margin-top:5px}.plc-sq i{width:12px;height:12px;border-radius:3px;border:1px solid var(--pc-ok);background:var(--pc-okw)}.plc-sq i.u{background:var(--pc-gold);border-color:var(--pc-gold)}'+
  '.plc-side{background:var(--pc-card);border:1px solid var(--pc-line);border-radius:12px;padding:14px;position:sticky;top:12px}.plc-side h4{font-size:17px;margin:0}.plc-side .sub{color:var(--pc-mut);font-size:12.5px}'+
  '.plc-caps{display:grid;gap:6px;margin-top:10px}.plc-caps div{display:flex;justify-content:space-between;align-items:center;background:var(--pc-card2);border:1px solid var(--pc-line);border-radius:8px;padding:6px 9px;font-size:13.5px}'+
  '.plc-pill{font-size:11.5px;font-weight:700;border-radius:999px;padding:1px 8px}.plc-pill.ok{background:var(--pc-okw);color:var(--pc-ok)}.plc-pill.warn{background:var(--pc-warnw);color:var(--pc-warn)}.plc-pill.full{background:var(--pc-fullw);color:var(--pc-full)}'+
  '.plc-list{display:grid;gap:7px;margin-top:10px;max-height:460px;overflow:auto}.plc-list:has(.plc-form){max-height:none}.plc-it{border:1px solid var(--pc-line);border-radius:8px;padding:8px 9px;background:var(--pc-card2)}'+
  '.plc-it .h{display:flex;justify-content:space-between;gap:6px;align-items:flex-start}.plc-it b{font-size:13.5px}.plc-it .m{color:var(--pc-mut);font-size:12px;margin-top:2px}'+
  '.plc-tag{font-size:10.5px;font-weight:700;border-radius:4px;padding:1px 6px;background:rgba(127,127,127,.15);white-space:nowrap}.plc-tag.paid{background:var(--pc-okw);color:var(--pc-ok)}.plc-tag.unpaid{background:var(--pc-warnw);color:var(--pc-warn)}.plc-tag.rew{background:rgba(120,140,255,.16);color:#7C8CFF}'+
  '.plc-it .acts{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}.plc-it .acts button{border:1px solid var(--pc-line);background:transparent;color:inherit;border-radius:6px;font:700 12px inherit;padding:3px 8px;cursor:pointer}'+
  '.plc-form{display:grid;gap:7px;margin-top:8px}.plc-form .row2{display:grid;grid-template-columns:1fr 1fr;gap:7px}.plc-form label{font-size:12px;color:var(--pc-mut);display:grid;gap:3px}.plc-form .msg{font-size:12.5px;color:var(--pc-full)}'+
  '.plc-wait{margin-top:12px;border-top:1px solid var(--pc-line);padding-top:10px}.plc-wait p{color:var(--pc-mut);font-size:12.5px}'+
  '.plc input,.plc select{max-width:100%;min-width:0;box-sizing:border-box}.plc-form input[type=text],.plc-form input[type=date],.plc-form input[type=number],.plc-form select,.plc-capsbox input{width:100%}'+
  '.plc-capsbox{margin-top:12px;border-top:1px solid var(--pc-line);padding-top:10px}.plc-capsbox .grid4{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-top:6px}'+
  '@media (max-width:900px){.plc-wrap{grid-template-columns:1fr}.plc-side{position:static}.plc-day{min-height:74px;padding:4px}.plc-r b{display:none}.plc-r{justify-content:center}.plc-sq{display:none}.plc-legend{margin-inline-start:0}.plc-mnav{margin-inline-start:0}.plc-dow div{font-size:10px;padding:6px 1px;overflow:hidden;white-space:nowrap}}'+
  '</style>' }
function plcBookingRow(b){ var S=plcState(), o=b.obj||{}, sp=plcSpan(b);
  var price=b.price_usd!=null?' · <span class="ltr">$'+(+b.price_usd)+'</span>':'', money=b.paid?'<span class="plc-tag paid">'+GX("plcPaid")+price+'</span>':'<span class="plc-tag unpaid">'+GX("plcUnpaid")+price+'</span>';
  var stats=b.placement==="featured"?(o.views!=null?'<span class="ltr">'+o.views+'</span> '+GX("plcViews")+' · <span class="ltr">'+(o.contacts||0)+'</span> '+GX("plcContacts"):''):(o.views!=null?'<span class="ltr">'+o.views+'</span> '+GX("plcViews")+' · <span class="ltr">'+(o.clicks||0)+'</span> '+GX("plcClicks"):'');
  var name=esc(b.client_name||b.title||o.sponsor||o.label||o.ref||b.ref_text||("#"+b.id));
  var H='<div class="plc-it"><div class="h"><b>'+name+(b.ref_text&&b.ref_text!==b.client_name?' <span class="ltr" style="font-weight:400;color:var(--pc-mut)">'+esc(b.ref_text)+'</span>':'')+'</b><span class="plc-tag">'+GX("plc_"+b.placement)+(b.gov_name&&PLC_PER_GOV[b.placement]?' · '+esc(b.gov_name):'')+'</span></div>'+
    '<div class="m">'+GX("plcFromD")+' '+(sp[0]?plcHuman(sp[0]):"—")+' '+GX("plcToD")+' '+(sp[1]==="9999-12-31"?GX("plcOpenEnd"):plcHuman(sp[1]))+' '+money+'</div>'+(stats?'<div class="m">'+stats+'</div>':'');
  if(S.edit===b.id){ var st=sp[0]||plcKey(new Date()), en=sp[1]==="9999-12-31"?"":sp[1];
    H+='<div class="plc-form"><div class="row2"><label>'+GX("plcClient")+'<input type="text" id="plcEClient" value="'+escOnce(S.editVals&&S.editVals.client!=null?S.editVals.client:(b.client_name||""))+'"></label><label>'+GX("plcPhone")+'<input type="text" id="plcEPhone" dir="ltr" value="'+escOnce(S.editVals&&S.editVals.phone!=null?S.editVals.phone:(b.phone||""))+'"></label></div>'+
      '<div class="row2"><label>'+GX("plcStart")+'<input type="date" id="plcEStart" value="'+escOnce(S.editVals&&S.editVals.start!=null?S.editVals.start:st)+'"></label><label>'+GX("plcEnd")+'<input type="date" id="plcEEnd" value="'+escOnce(S.editVals&&S.editVals.end!=null?S.editVals.end:en)+'"></label></div>'+
      '<div class="row2"><label>'+GX("plcPrice")+'<input type="number" min="0" step="1" id="plcEPrice" value="'+escOnce(S.editVals&&S.editVals.price!=null?S.editVals.price:(b.price_usd!=null?+b.price_usd:""))+'"></label><label style="align-self:end"><span><input type="checkbox" id="plcEPaid"'+((S.editVals&&S.editVals.paid!=null?S.editVals.paid:b.paid)?" checked":"")+'> '+GX("plcPaid")+'</span></label></div>'+
      (b.placement==="banner"||plcTargeted(b.placement)?(function(){ var eu=S.editMedia||{url:o.image,mt:/\/videos\//.test(String(o.image||""))?"video":"image"};
        var lay=S.editLay!=null?S.editLay:(o.layout||"card");
        return (b.placement==="results"?'<label>'+GX("plcLayout")+'<select id="plcELay"><option value="card"'+(lay==="card"?" selected":"")+'>'+GX("plcLayCard")+'</option><option value="full"'+(lay==="full"?" selected":"")+'>'+GX("plcLayFull")+'</option></select></label>':'')+
          (eu.url?plcPreview(eu.url,eu.mt,b.placement,o.banner_no,lay):'')+'<label>'+GX("plcChange")+'<input type="file" id="plcEFile" accept="image/*,video/mp4,video/webm"></label>'+
          '<label>'+GX("plcLink")+'<input type="text" id="plcELink" dir="ltr" placeholder="https://…  /  +963…" value="'+escOnce(S.editLink!=null?S.editLink:(o.link||""))+'"></label>'+((S.editLink!=null?S.editLink:o.link)?'':'<div class="hintx" style="font-size:11.5px;color:var(--pc-warn)">'+GX("plcNoLink")+'</div>') })():'')+
      '<label>'+GX("plcNotes")+'<input type="text" id="plcENotes" value="'+escOnce(S.editVals&&S.editVals.notes!=null?S.editVals.notes:(b.notes||""))+'"></label>'+
      '<div class="acts" style="display:flex;gap:6px"><button type="button" class="btn-n" data-plcsave="'+b.id+'">'+GX("plcSave")+'</button><button type="button" class="ab" data-plccancel="1">'+GX("plcCancel")+'</button></div><div class="msg" id="plcEMsg"></div></div>';
  } else if(S.ext===b.id){
    H+='<div class="acts">'+[7,14,30].map(function(n){ return '<button type="button" data-plcext="'+b.id+':'+n+'">'+GX("plcPlus").replace("{n}",n)+'</button>' }).join("")+'<button type="button" data-plccancel="1">'+GX("plcCancel")+'</button></div><div class="msg" id="plcXMsg" style="color:var(--pc-full);font-size:12.5px"></div>';
  } else if(b.status!=="waiting"){
    H+='<div class="acts"><button type="button" data-plcedit="'+b.id+'">'+GX("plcEdit")+'</button><button type="button" data-plcextopen="'+b.id+'">'+GX("plcExtend")+'</button><button type="button" data-plcrep="'+b.id+'">'+GX("plcReport")+'</button><button type="button" data-plcstop="'+b.id+'">'+GX("plcStop")+'</button></div>';
  }
  return H+'</div>' }
function plcNewForm(){ var S=plcState(), f=S.form||{}, D=S.data||{}, p=f.p||"featured";
  var H='<div class="plc-form" style="margin-top:10px;border-top:1px solid var(--pc-line);padding-top:10px"><label>'+GX("plcWhat")+'<select id="plcFP">'+PLC_KINDS.map(function(k){ return '<option value="'+k+'"'+(k===p?" selected":"")+'>'+GX("plc_"+k+"L")+'</option>' }).join("")+'</select></label>';
  if(p==="featured"){
    H+='<label>'+GX("plcListing")+'<input type="text" id="plcFRef" dir="ltr" value="'+escOnce(f.ref||"")+'"></label>'+
      '<div class="row2"><label>'+GX("plcStart")+'<input type="date" id="plcFStart" value="'+(f.start||S.sel)+'"></label><label>'+GX("plcLen")+'<select id="plcFDays"><option value="7">'+GX("plcW1")+'</option><option value="14">'+GX("plcW2")+'</option><option value="30">'+GX("plcM1")+'</option></select></label></div>'+
      '<div class="row2"><label>'+GX("plcClient")+'<input type="text" id="plcFClient" value="'+escOnce(f.client||"")+'"></label><label>'+GX("plcPrice")+'<input type="number" min="0" id="plcFPrice" value="'+escOnce(f.price||"")+'"></label></div>'+
      '<label><span><input type="checkbox" id="plcFPaid"> '+GX("plcPaid")+'</span></label>'+
      '<div style="display:flex;gap:6px"><button type="button" class="btn-n" id="plcFBook">'+GX("plcBook")+'</button><button type="button" class="ab" data-plcformclose="1">'+GX("plcCancel")+'</button></div>';
  } else if(p==="square"){
    H+='<div class="hintx">'+GX("plcSquareHow")+'</div><div style="display:flex;gap:6px"><button type="button" class="btn-n" data-atab="ads">'+GX("plcGoSquares")+'</button><button type="button" class="ab" data-plcformclose="1">'+GX("plcCancel")+'</button></div>';
  } else {
    var opt=function(v,lbl,cur){ return '<option value="'+v+'"'+(String(v)===String(cur)?" selected":"")+'>'+lbl+'</option>' };
    var bd=null; try{ if(p==="banner"&&typeof bannersConfig==="function") bd=bannerDims(bannersConfig()[(f.bn||1)-1],false) }catch(e){}
    H+='<div class="hintx" style="font-size:12px">'+(p==="banner"?GX("plcBannerHint").replace("{w}",bd?bd.w:728).replace("{h}",bd?bd.h:90):GX(p==="side"?"plcSideHint":"plcResultsHint"))+'</div>'+
      (p==="banner"?'<label>'+GX("plcBannerNo")+'<select id="plcFBn">'+[1,2,3].map(function(n){ return opt(n,GX("plcBannerN").replace("{n}",n),f.bn||1) }).join("")+'</select></label>'
        :'<div class="row2"><label>'+GX("plcGov")+'<select id="plcFGov">'+opt("",GX("plcGovAll"),f.gov==null?"":f.gov)+(D.govs||[]).map(function(g){ return opt(g.id,esc(g.name),f.gov==null?"":f.gov) }).join("")+'</select></label>'+
          '<label>'+GX("plcDeal")+'<select id="plcFDeal">'+opt("",GX("plcDealBoth"),f.deal||"")+opt("sale",GX("plcDealSale"),f.deal||"")+opt("rent",GX("plcDealRent"),f.deal||"")+'</select></label></div>')+
      '<label>'+GX("plcMedia")+'<input type="file" id="plcFFile" accept="image/*,video/mp4,video/webm"></label>'+
      (p==="results"?'<label>'+GX("plcLayout")+'<select id="plcFLay">'+opt("card",GX("plcLayCard"),f.lay||"card")+opt("full",GX("plcLayFull"),f.lay||"card")+'</select></label>':'')+
      (f.url?plcPreview(f.url,f.mt,p,f.bn||1,f.lay):'')+
      '<label>'+GX("plcSponsor")+'<input type="text" id="plcFSponsor" value="'+escOnce(f.sponsor||"")+'"></label>'+
      (p==="results"?'<label>'+GX("plcAdText")+'<input type="text" id="plcFLabel" maxlength="120" value="'+escOnce(f.label||"")+'"></label>':'')+
      '<label>'+GX("plcLink")+'<input type="text" id="plcFLink" dir="ltr" placeholder="https://…  /  +963…" value="'+escOnce(f.link||"")+'"></label>'+(f.link?'':'<div class="hintx" style="font-size:11.5px;color:var(--pc-warn)">'+GX("plcNoLink")+'</div>')+
      '<div class="row2"><label>'+GX("plcStart")+'<input type="date" id="plcFStart" value="'+(f.start||S.sel)+'"></label><label>'+GX("plcLen")+'<select id="plcFDays">'+opt(7,GX("plcW1"),f.days||7)+opt(14,GX("plcW2"),f.days||7)+opt(30,GX("plcM1"),f.days||7)+'</select></label></div>'+
      '<div class="row2"><label>'+GX("plcClient")+'<input type="text" id="plcFClient" value="'+escOnce(f.client||"")+'"></label><label>'+GX("plcPhone")+'<input type="text" id="plcFPhone" dir="ltr" value="'+escOnce(f.phone||"")+'"></label></div>'+
      '<div class="row2"><label>'+GX("plcPrice")+'<input type="number" min="0" id="plcFPrice" value="'+escOnce(f.price||"")+'"></label><label style="align-self:end"><span><input type="checkbox" id="plcFPaid"'+(f.paid?" checked":"")+'> '+GX("plcPaid")+'</span></label></div>'+
      '<div style="display:flex;gap:6px"><button type="button" class="btn-n" id="plcFAdBook">'+GX("plcBook")+'</button><button type="button" class="ab" data-plcformclose="1">'+GX("plcCancel")+'</button></div>';
  }
  return H+'<div class="msg" id="plcFMsg"></div></div>' }
function adminPlacementsBody(){ var S=plcState(), D=S.data;
  if(!D && !S.err && !S._loading){ S._loading=true; setTimeout(function(){ S._loading=false; plcLoad() },0) }
  var M=GX("plcMonths").split(","), dows=GX("plcDow").split(",");
  var govSel=D&&D.govs&&D.govs.length?'<select id="plcGov" aria-label="'+esc(GX("plcGov"))+'">'+D.govs.map(function(g){ return '<option value="'+g.id+'"'+(g.id===S.gov?" selected":"")+'>'+esc(g.name)+'</option>' }).join("")+'</select>':'';
  var H=plcCss()+'<div class="plc"><div class="plc-top"><button type="button" class="btn-n" id="plcNew">'+GX("plcNew")+'</button>'+
    '<div class="plc-mnav"><button type="button" class="ab" id="plcPrev" aria-label="‹">›</button><b>'+M[S.m]+' <span class="ltr">'+S.y+'</span></b><button type="button" class="ab" id="plcNext" aria-label="›">‹</button><button type="button" class="ab" id="plcToday">'+GX("plcToday")+'</button></div></div>'+
    '<div class="plc-top" style="margin-top:10px"><div class="plc-tabs">'+[["all",GX("plcAll")]].concat(PLC_KINDS.map(function(k){ return [k,GX("plc_"+k)] })).map(function(t){ return '<button type="button" data-plcview="'+t[0]+'" class="'+(S.view===t[0]?"on":"")+'">'+t[1]+'</button>' }).join("")+'</div>'+govSel+
    '<div class="plc-legend"><span><i style="background:var(--pc-ok)"></i>'+GX("plcFree")+'</span><span><i style="background:var(--pc-warn)"></i>'+GX("plcFew")+'</span><span><i style="background:var(--pc-full)"></i>'+GX("plcFull")+'</span></div></div>';
  if(S.err) return H+'<div class="blk" style="margin-top:14px"><div class="in adashempty">'+esc(S.err)+'</div></div></div>';
  if(!D) return H+'<div class="blk" style="margin-top:14px"><div class="in adashempty">'+t("loading")+'</div></div></div>';
  // the finder
  var F=S.find||{p:"featured",days:7}, fitDays={};
  H+='<div class="plc-find"><div class="q"><b>'+GX("plcAsk")+'</b><select id="plcAP">'+PLC_KINDS.map(function(k){ return '<option value="'+k+'"'+(k===F.p?" selected":"")+'>'+GX("plc_"+k+"L")+'</option>' }).join("")+'</select>'+
    (PLC_PER_GOV[F.p]&&govSel?govSel.replace('id="plcGov"','id="plcAGov"'):'')+
    '<select id="plcAD"><option value="7"'+(F.days===7?" selected":"")+'>'+GX("plcW1")+'</option><option value="14"'+(F.days===14?" selected":"")+'>'+GX("plcW2")+'</option><option value="30"'+(F.days===30?" selected":"")+'>'+GX("plcM1")+'</option></select>'+
    '<button type="button" class="btn-n" id="plcAGo">'+GX("plcFind")+'</button></div>';
  if(F.res){ if(!F.res.length) H+='<div class="plc-res"><span style="color:var(--pc-full);font-size:13.5px">'+GX("plcNone")+'</span></div>';
    else { H+='<div class="plc-res"><span class="lbl">'+GX("plcNearest")+'</span>'+F.res.map(function(r,i){ return '<button type="button" class="plc-opt'+(i===(F.pick||0)?" on":"")+'" data-plcpick="'+i+'">'+GX("plcFromTo").replace("{a}",plcHuman(r.s)).replace("{b}",plcHuman(r.e))+'<small>'+GX("plcMinFree").replace("{n}",r.min)+'</small></button>' }).join("")+'</div>';
      var pk=F.res[F.pick||0]; for(var q=0;q<F.days;q++) fitDays[plcAdd(pk.s,q)]=1 } }
  H+='</div>';
  // the month
  var first=new Date(S.y,S.m,1), lead=(first.getDay()+1)%7, nd=new Date(S.y,S.m+1,0).getDate(), today=plcKey(new Date()), G="";
  for(var i=0;i<lead;i++) G+='<div class="plc-day out"></div>';
  for(var d=1; d<=nd; d++){ var k=plcKey(new Date(S.y,S.m,d)), cls="plc-day"+(k===S.sel?" sel":"")+(k<today?" past":"")+(k===today?" today":"")+(F.res&&S.view===F.p&&fitDays[k]?" fit":"");
    var inner='<span class="n ltr">'+d+'</span>';
    if(S.view==="all"){ inner+='<div class="plc-rows">'+PLC_KINDS.map(function(p){ var n=plcUsed(p,plcGovFor(p),k), c=plcCap(p); return '<div class="plc-r '+plcCls(n,c)+'"><b>'+GX("plcS_"+p)+'</b><span class="ltr">'+n+'/'+c+'</span></div>' }).join("")+'</div>' }
    else { var n=plcUsed(S.view,plcGovFor(S.view),k), c=plcCap(S.view), sq=""; for(var j=0;j<Math.min(c,20);j++) sq+='<i class="'+(j<n?"u":"")+'"></i>';
      inner+='<div class="plc-big '+plcCls(n,c)+'"><span class="c ltr">'+n+'/'+c+'</span><small>'+(c-n>0?GX("plcLeft").replace("{n}",c-n):GX("plcFull"))+'</small><div class="plc-sq">'+sq+'</div></div>' }
    G+='<div class="'+cls+'" data-plcday="'+k+'">'+inner+'</div>' }
  var tail=(7-((lead+nd)%7))%7; for(var z=0;z<tail;z++) G+='<div class="plc-day out"></div>';
  H+='<div class="plc-wrap"><div class="plc-cal"><div class="plc-dow">'+dows.map(function(x){ return '<div>'+x+'</div>' }).join("")+'</div><div class="plc-grid">'+G+'</div></div>';
  // the chosen day
  var day=S.sel, kinds=S.view==="all"?PLC_KINDS:[S.view];
  var runs=(D.bookings||[]).filter(function(b){ if(b.status==="waiting"||kinds.indexOf(b.placement)<0) return false; var sp=plcSpan(b); if(!(sp[0]&&sp[0]<=day&&sp[1]>=day)) return false;
    var gv=plcGovFor(b.placement); return !(PLC_PER_GOV[b.placement]&&gv!=null&&!(b.gov_id===gv||(plcTargeted(b.placement)&&b.gov_id==null))) });
  var gname=((D.govs||[]).filter(function(g){ return g.id===S.gov })[0]||{}).name||"";
  H+='<aside class="plc-side"><h4>'+plcHuman(day)+' <span class="ltr" style="font-weight:400;color:var(--pc-mut)">'+day.slice(0,4)+'</span></h4><div class="sub">'+GX("plcDayRuns")+(gname?' · '+esc(gname):'')+'</div>'+
    '<div class="plc-caps">'+kinds.map(function(p){ var n=plcUsed(p,plcGovFor(p),day), c=plcCap(p), cl=plcCls(n,c); return '<div><span>'+GX("plc_"+p)+'</span><span class="plc-pill '+cl+'"><span class="ltr">'+n+'/'+c+'</span> · '+(c-n>0?GX("plcLeft").replace("{n}",c-n):GX("plcFull"))+'</span></div>' }).join("")+'</div>'+
    '<div class="plc-list">'+(runs.length?runs.map(plcBookingRow).join(""):'<div class="sub">'+GX("plcNothing")+'</div>')+'</div>'+
    (S.form?plcNewForm():'<button type="button" class="btn-n" id="plcNewDay" style="width:100%;margin-top:10px">'+GX("plcNewOn").replace("{d}",plcHuman(day))+'</button>');
  var waits=(D.bookings||[]).filter(function(b){ return b.status==="waiting" });
  H+='<div class="plc-wait"><b>'+GX("plcWaitH")+'</b>'+(waits.length?waits.map(function(b){ return '<p>'+esc(b.client_name||b.title||"")+' · '+GX("plc_"+b.placement)+(b.gov_name?' · '+esc(b.gov_name):'')+(b.wait_days?' · '+GX("plcWaitDays").replace("{n}",b.wait_days):'')+(b.phone?' · <span class="ltr">'+esc(b.phone)+'</span>':'')+' <button type="button" class="ab" data-plcstop="'+b.id+'" style="padding:1px 7px">✕</button></p>' }).join(""):'<p>'+GX("plcWaitNone")+'</p>')+
    (S.waitForm?'<div class="plc-form"><div class="row2"><label>'+GX("plcClient")+'<input type="text" id="plcWClient"></label><label>'+GX("plcPhone")+'<input type="text" id="plcWPhone" dir="ltr"></label></div>'+
      '<div class="row2"><label>'+GX("plcWhat")+'<select id="plcWP">'+PLC_KINDS.map(function(k){ return '<option value="'+k+'">'+GX("plc_"+k+"L")+'</option>' }).join("")+'</select></label><label>'+GX("plcLen")+'<select id="plcWD"><option value="7">'+GX("plcW1")+'</option><option value="14">'+GX("plcW2")+'</option><option value="30">'+GX("plcM1")+'</option></select></label></div>'+
      '<div style="display:flex;gap:6px"><button type="button" class="btn-n" id="plcWSave">'+GX("plcSave")+'</button><button type="button" class="ab" id="plcWClose">'+GX("plcCancel")+'</button></div><div class="msg" id="plcWMsg"></div></div>':'<button type="button" class="ab" id="plcWOpen" style="margin-top:4px">'+GX("plcWaitAdd")+'</button>')+'</div>';
  // the caps, editable
  H+='<div class="plc-capsbox"><b>'+GX("plcCapsH")+'</b><div class="hintx" style="font-size:12px">'+GX("plcCapsHint")+'</div><div class="grid4">'+PLC_KINDS.map(function(p){ return '<label style="font-size:12px;display:grid;gap:3px">'+GX("plc_"+p)+'<input type="number" min="1" max="99" data-plccap="'+p+'" value="'+plcCap(p)+'"></label>' }).join("")+'</div>'+
    '<button type="button" class="ab" id="plcCapsSave" style="margin-top:7px">'+GX("plcSave")+'</button></div>';
  return H+'</aside></div></div>' }
function wirePlacements(){ var S=plcState();
  var re=function(){ S.data=null; plcLoad() };
  if($("#plcPrev")) $("#plcPrev").onclick=function(){ S.m--; if(S.m<0){ S.m=11; S.y-- } S.find=null; re() };
  if($("#plcNext")) $("#plcNext").onclick=function(){ S.m++; if(S.m>11){ S.m=0; S.y++ } S.find=null; re() };
  if($("#plcToday")) $("#plcToday").onclick=function(){ var n=new Date(); S.y=n.getFullYear(); S.m=n.getMonth(); S.sel=plcKey(n); S.find=null; re() };
  $$("[data-plcview]").forEach(function(b){ b.onclick=function(){ S.view=this.dataset.plcview; render() } });
  $$("[data-plcday]").forEach(function(b){ b.onclick=function(){ S.sel=this.dataset.plcday; S.edit=null; S.ext=null; render() } });
  if($("#plcGov")) $("#plcGov").onchange=function(){ S.gov=+this.value; if(S.find) S.find.res=null; render() };
  if($("#plcAGov")) $("#plcAGov").onchange=function(){ S.gov=+this.value; if(S.find) S.find.res=null; render() };
  if($("#plcAP")) $("#plcAP").onchange=function(){ S.find=Object.assign({},S.find||{days:7},{p:this.value,res:null}); render() };
  if($("#plcAD")) $("#plcAD").onchange=function(){ S.find=Object.assign({},S.find||{p:"featured"},{days:+this.value,res:null}); render() };
  if($("#plcAGo")) $("#plcAGo").onclick=function(){ var F=Object.assign({p:"featured",days:7},S.find||{}); F.res=plcFind(F.p,plcGovFor(F.p),F.days); F.pick=0; S.find=F; S.view=F.p;
    if(F.res[0]){ S.sel=F.res[0].s; var d=plcDate(F.res[0].s); S.y=d.getFullYear(); S.m=d.getMonth() } render() };
  $$("[data-plcpick]").forEach(function(b){ b.onclick=function(){ var F=S.find; F.pick=+this.dataset.plcpick; S.sel=F.res[F.pick].s; var d=plcDate(S.sel); S.y=d.getFullYear(); S.m=d.getMonth(); render() } });
  $$("[data-plcedit]").forEach(function(b){ b.onclick=function(){ S.edit=+this.dataset.plcedit; S.ext=null; S.editMedia=null; S.editLink=null; S.editLay=null; S.editVals=null; render() } });
  $$("[data-plcextopen]").forEach(function(b){ b.onclick=function(){ S.ext=+this.dataset.plcextopen; S.edit=null; render() } });
  $$("[data-plccancel]").forEach(function(b){ b.onclick=function(){ S.edit=null; S.ext=null; S.editMedia=null; S.editLink=null; S.editVals=null; render() } });
  var bk=function(id){ return ((S.data&&S.data.bookings)||[]).filter(function(x){ return x.id===id })[0] };
  var keepEdit=function(){ if(!$("#plcEClient")) return; var v=function(id){ var e=$(id); return e?e.value:undefined };
    S.editVals={client:v("#plcEClient"),phone:v("#plcEPhone"),start:v("#plcEStart"),end:v("#plcEEnd"),price:v("#plcEPrice"),paid:!!($("#plcEPaid")||{}).checked,notes:v("#plcENotes")} };
  var fullMsg=function(r){ return r&&r.error==="full"?GX("plcFullOn").replace("{d}",plcHuman(r.day)):(r&&r.error)||"" };
  if($("#plcELay")) $("#plcELay").onchange=function(){ keepEdit(); S.editLay=this.value; S.editLink=($("#plcELink")||{}).value; render() };
  if($("#plcEFile")) $("#plcEFile").onchange=async function(){ var file=this.files&&this.files[0], m=$("#plcEMsg"); if(!file) return; var b=bk(S.edit);
    keepEdit(); S.editLink=($("#plcELink")||{}).value; if(m){ m.style.color="var(--pc-mut)"; m.textContent=GX("plcUploading") }
    try{ var url=await hsUpload(file,b&&b.placement==="banner"?"banners":"ads"); S.editMedia={url:url,mt:/^video\//.test(file.type)?"video":"image"}; render() }catch(e){ if(m){ m.style.color=""; m.textContent=e.message||"error" } } };
  $$("[data-plcsave]").forEach(function(btn){ btn.onclick=async function(){ var id=+this.dataset.plcsave, b=bk(id), m=$("#plcEMsg"); btn.disabled=true;
    try{ var price=($("#plcEPrice")||{}).value;
      if(b.placement==="banner"||plcTargeted(b.placement)){ var o=b.obj||{}, em=S.editMedia||{url:o.image,mt:/\/videos\//.test(String(o.image||""))?"video":"image"};
        var st2=($("#plcEStart")||{}).value, en2=($("#plcEEnd")||{}).value;
        var r2=await rpc("bk_admin_placement_ad_save",{p_token:ADM.token,p_country:COUNTRY,p_id:b.ref_id,p_placement:b.placement,p_banner_no:b.placement==="banner"?(o.banner_no||1):null,p_gov:plcTargeted(b.placement)?b.gov_id:null,p_deal:plcTargeted(b.placement)?(b.deal||null):null,
          p_label:o.label||null,p_sponsor:o.sponsor||null,p_url:em.url,p_media_type:em.mt,p_link:plcLinkNorm(($("#plcELink")||{}).value),p_starts:new Date(st2+"T00:00:00").toISOString(),p_ends:new Date((en2||plcSpan(b)[1])+"T23:59:59").toISOString(),
          p_client:($("#plcEClient")||{}).value||null,p_phone:($("#plcEPhone")||{}).value||null,p_price:price===""?null:+price,p_paid:!!($("#plcEPaid")||{}).checked});
        if(r2&&r2.error){ if(m) m.textContent=fullMsg(r2); btn.disabled=false; return }
        await rpc("bk_admin_booking_save",{p_token:ADM.token,p_id:id,p_client:null,p_phone:null,p_notes:($("#plcENotes")||{}).value||null,p_price:null,p_paid:null});
        if(b.placement==="results"){ var nl=($("#plcELay")||{}).value||"card"; if(nl!==(o.layout||"card")) await rpc("bk_admin_ad_layout",{p_token:ADM.token,p_id:b.ref_id,p_layout:nl==="full"?"full":null}) }
        S.edit=null; S.editMedia=null; S.editLink=null; S.editLay=null; S.editVals=null; admToast(t("savedOk")); re(); return }
      await rpc("bk_admin_booking_save",{p_token:ADM.token,p_id:id,p_client:($("#plcEClient")||{}).value||null,p_phone:($("#plcEPhone")||{}).value||null,p_notes:($("#plcENotes")||{}).value||null,p_price:price===""?null:+price,p_paid:!!($("#plcEPaid")||{}).checked});
      var st=($("#plcEStart")||{}).value, en=($("#plcEEnd")||{}).value, sp=plcSpan(b);
      if(st!==sp[0] || (en||"9999-12-31")!==sp[1]){ var r=await rpc("bk_admin_booking_dates",{p_token:ADM.token,p_id:id,p_starts:new Date(st+"T00:00:00").toISOString(),p_ends:en?new Date(en+"T23:59:59").toISOString():null});
        if(r&&r.error){ if(m) m.textContent=fullMsg(r); btn.disabled=false; return } }
      S.edit=null; admToast(t("savedOk")); re() }catch(e){ if(m) m.textContent=e.message||"error"; btn.disabled=false } } });
  $$("[data-plcext]").forEach(function(btn){ btn.onclick=async function(){ var p=this.dataset.plcext.split(":"), id=+p[0], n=+p[1], b=bk(id), sp=plcSpan(b), base=sp[1]==="9999-12-31"?plcKey(new Date()):sp[1];
    try{ var r=await rpc("bk_admin_booking_dates",{p_token:ADM.token,p_id:id,p_starts:null,p_ends:new Date(plcAdd(base,n)+"T23:59:59").toISOString()});
      if(r&&r.error){ var m=$("#plcXMsg"); if(m) m.textContent=fullMsg(r); return } S.ext=null; admToast(t("savedOk")); re() }catch(e){ admAlert(e.message||"error") } } });
  $$("[data-plcstop]").forEach(function(btn){ btn.onclick=async function(){ if(!(await admAsk(GX("plcStopConfirm")))) return;
    try{ await rpc("bk_admin_booking_stop",{p_token:ADM.token,p_id:+this.dataset.plcstop}); re() }catch(e){ admAlert(e.message||"error") } } });
  $$("[data-plcrep]").forEach(function(btn){ btn.onclick=async function(){
    try{ var r=await rpc("bk_admin_booking_report",{p_token:ADM.token,p_id:+this.dataset.plcrep}); if(!r||!r.token) return;
      var url=location.origin+"/ad-report/"+r.token; try{ await navigator.clipboard.writeText(url); admToast(GX("plcLinkCopied")) }catch(e){ (await admPrompt(GX("plcReport"),url,{readonly:true,ok:aaL({ar:"تم",en:"Done",de:"Fertig"})})) } }catch(e){ admAlert(e.message||"error") } } });
  var openForm=function(){ S.form={p:(S.view!=="all"?S.view:"featured"),start:S.sel}; render() };
  if($("#plcNew")) $("#plcNew").onclick=openForm; if($("#plcNewDay")) $("#plcNewDay").onclick=openForm;
  $$("[data-plcformclose]").forEach(function(b){ b.onclick=function(){ S.form=null; render() } });
  if($("#plcFBn")) $("#plcFBn").onchange=function(){ keepForm(); render() };
  if($("#plcFLay")) $("#plcFLay").onchange=function(){ keepForm(); render() };
  if($("#plcFP")) $("#plcFP").onchange=function(){ keepForm(); S.form=Object.assign({},S.form,{p:this.value}); render() };
  if($("#plcFBook")) $("#plcFBook").onclick=async function(){ var m=$("#plcFMsg"), ref=(($("#plcFRef")||{}).value||"").trim(), btn=this;
    var L=null; if(ref){ try{ var plr=await admLq({ref:ref,statuses:["live"]},1); L=plr.rows[0]||null }catch(e0){} }   // any live listing, not only the newest 500
    if(!L){ if(m) m.textContent=GX("plcNoListing"); return }
    var st=($("#plcFStart")||{}).value||S.sel, days=+(($("#plcFDays")||{}).value||7), gov=L.governorate_id||L.gov_id||null;
    var full=null; for(var i=0;i<days;i++){ if(plcUsed("featured",gov,plcAdd(st,i))>=plcCap("featured")){ full=plcAdd(st,i); break } }
    if(full){ if(m) m.textContent=GX("plcFullOn").replace("{d}",plcHuman(full)); return }
    btn.disabled=true;
    try{ var r=await rpc("bk_admin_promote",{p_token:ADM.token,p_listing:+L.id,p_top:true,p_home:false,p_from:new Date(st+"T00:00:00").toISOString(),p_days:days,p_client:($("#plcFClient")||{}).value||null,p_use_credit:false});
      if(r&&r.error){ if(m) m.textContent=r.error; btn.disabled=false; return }
      var price=($("#plcFPrice")||{}).value, paid=!!($("#plcFPaid")||{}).checked;
      if(price!==""||paid){ var D2=await rpc("bk_admin_placements",{p_token:ADM.token,p_country:COUNTRY,p_from:st,p_to:st});
        var nb=((D2&&D2.bookings)||[]).filter(function(x){ return x.kind==="featured"&&x.ref_id===+L.id&&x.status!=="waiting" }).sort(function(a,b){ return b.id-a.id })[0];
        if(nb) await rpc("bk_admin_booking_save",{p_token:ADM.token,p_id:nb.id,p_client:null,p_phone:null,p_notes:null,p_price:price===""?null:+price,p_paid:paid}) }
      S.form=null; admToast(GX("plcBooked")); re() }catch(e){ if(m) m.textContent=e.message||"error"; btn.disabled=false } };
  // banner / results booking: what is typed is kept in S.form so a re-render (after an upload) loses nothing
  var keepForm=function(){ if(!S.form) return; var v=function(id){ var e=$(id); return e?e.value:undefined };
    Object.assign(S.form,{bn:v("#plcFBn")!=null?+v("#plcFBn"):S.form.bn, gov:v("#plcFGov")!=null?(v("#plcFGov")===""?null:+v("#plcFGov")):S.form.gov, deal:v("#plcFDeal")!=null?v("#plcFDeal"):S.form.deal,
      lay:v("#plcFLay")!=null?v("#plcFLay"):S.form.lay, sponsor:v("#plcFSponsor"), label:v("#plcFLabel")!=null?v("#plcFLabel"):S.form.label, link:v("#plcFLink"), start:v("#plcFStart")||S.form.start, days:+(v("#plcFDays")||7), client:v("#plcFClient"), phone:v("#plcFPhone"), price:v("#plcFPrice"), paid:!!($("#plcFPaid")||{}).checked}) };
  if($("#plcFFile")) $("#plcFFile").onchange=async function(){ var file=this.files&&this.files[0], m=$("#plcFMsg"); if(!file) return; keepForm();
    if(m){ m.style.color="var(--pc-mut)"; m.textContent=GX("plcUploading") }
    try{ var url=await hsUpload(file,S.form.p==="banner"?"banners":"ads"); S.form.url=url; S.form.mt=/^video\//.test(file.type)?"video":"image"; render() }catch(e){ if(m){ m.style.color=""; m.textContent=e.message||"error" } } };
  if($("#plcFAdBook")) $("#plcFAdBook").onclick=async function(){ var m=$("#plcFMsg"), btn=this; keepForm(); var f=S.form;
    if(!f.url){ if(m) m.textContent=GX("plcNoMedia"); return }
    var st=f.start||S.sel, en=plcAdd(st,(f.days||7)-1), gov=plcTargeted(f.p)?f.gov:null;
    var full=null; for(var i=0;i<(f.days||7);i++){ var dk=plcAdd(st,i);
      var over=plcTargeted(f.p)&&gov==null?(S.data.govs||[]).some(function(g){ return plcUsed(f.p,g.id,dk)>=plcCap(f.p) }):plcUsed(f.p,gov,dk)>=plcCap(f.p);
      if(over){ full=dk; break } }
    if(full){ if(m) m.textContent=GX("plcFullOn").replace("{d}",plcHuman(full)); return }
    btn.disabled=true;
    try{ var r=await rpc("bk_admin_placement_ad_save",{p_token:ADM.token,p_country:COUNTRY,p_id:null,p_placement:f.p,p_banner_no:f.p==="banner"?(f.bn||1):null,p_gov:gov,p_deal:plcTargeted(f.p)&&f.deal?f.deal:null,
        p_label:f.p==="results"&&f.label?f.label:null,p_sponsor:f.sponsor||null,p_url:f.url,p_media_type:f.mt||"image",p_link:plcLinkNorm(f.link),p_starts:new Date(st+"T00:00:00").toISOString(),p_ends:new Date(en+"T23:59:59").toISOString(),
        p_client:f.client||null,p_phone:f.phone||null,p_price:f.price===""||f.price==null?null:+f.price,p_paid:!!f.paid});
      if(r&&r.error){ if(m) m.textContent=r.error==="full"?GX("plcFullOn").replace("{d}",plcHuman(r.day)):r.error; btn.disabled=false; return }
      if(f.p==="results"&&r&&r.id&&f.lay==="full") await rpc("bk_admin_ad_layout",{p_token:ADM.token,p_id:r.id,p_layout:"full"});
      S.form=null; admToast(GX("plcBooked")); re() }
    catch(e){ if(m) m.textContent=/bk_admin_placement_ad_save|schema cache|function/i.test(String(e&&e.message))?GX("plcAdSql"):(e.message||"error"); btn.disabled=false } };
  if($("#plcWOpen")) $("#plcWOpen").onclick=function(){ S.waitForm=true; render() };
  if($("#plcWClose")) $("#plcWClose").onclick=function(){ S.waitForm=false; render() };
  if($("#plcWSave")) $("#plcWSave").onclick=async function(){ var p=($("#plcWP")||{}).value;
    try{ await rpc("bk_admin_wait_add",{p_token:ADM.token,p_country:COUNTRY,p_placement:p,p_gov:PLC_PER_GOV[p]?S.gov:null,p_days:+(($("#plcWD")||{}).value||7),p_client:($("#plcWClient")||{}).value||null,p_phone:($("#plcWPhone")||{}).value||null,p_notes:null,p_listing:null});
      S.waitForm=false; re() }catch(e){ var m=$("#plcWMsg"); if(m) m.textContent=e.message||"error" } };
  if($("#plcCapsSave")) $("#plcCapsSave").onclick=async function(){ var ex={};
    $$("[data-plccap]").forEach(function(i){ var v=Math.max(1,Math.min(99,+i.value||1)); ex[{featured:"ads_cap_featured",square:"ad_max_squares",banner:"ads_cap_banner",results:"ads_cap_results",side:"ads_cap_side"}[i.dataset.plccap]]=v });
    try{ await rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:ex},p_country:COUNTRY}); admToast(t("savedOk")); re() }catch(e){ admAlert(e.message||"error") } };
}

/* ── «صفحة الترويج» (2026-10-30): edits the /promote page without code. It reads promoCfg() (the saved extras.promo over the
   page's own defaults) and saves the whole object back to extras.promo; «رجوع للأصل» clears it. ── */
Object.assign(GX_T,{
  tPromoPage:{ar:"صفحة الترويج",en:"Promote page",de:"Werbeseite"},
  prOpen:{ar:"افتح الصفحة",en:"Open the page",de:"Seite öffnen"}, prSaved:{ar:"حُفظت صفحة الترويج",en:"Promote page saved",de:"Gespeichert"},
  prReset:{ar:"رجوع للأصل",en:"Back to the original",de:"Zurücksetzen"}, prResetQ:{ar:"إرجاع كل ما في الصفحة إلى النص والأسعار والصور الأصلية؟",en:"Put the whole page back to its original text, prices and photos?",de:"Alles zurücksetzen?"},
  prPrices:{ar:"الأسعار ($)",en:"Prices ($)",de:"Preise ($)"}, prFeatW1:{ar:"تمييز أسبوع",en:"Featured 1 week",de:"1 Woche"}, prFeatW2:{ar:"تمييز أسبوعان",en:"Featured 2 weeks",de:"2 Wochen"}, prFeatM1:{ar:"تمييز شهر",en:"Featured 1 month",de:"1 Monat"},
  prAdFee:{ar:"رسوم الإعلان الممول",en:"Sponsored ad fee",de:"Gebühr"}, prAdDay:{ar:"أقل ميزانية يومية",en:"Lowest daily budget",de:"Mindestbudget/Tag"}, prAdDays:{ar:"أيام المثال",en:"Days in the example",de:"Tage im Beispiel"},
  prFull:{ar:"الباقة الكاملة",en:"Full package",de:"Komplettpaket"},
  prAg:{ar:"باقات المكاتب (شهرياً)",en:"Agency plans (monthly)",de:"Büro-Pakete (monatlich)"}, prAgName:{ar:"الاسم",en:"Name",de:"Name"}, prAgDesc:{ar:"ماذا تشمل",en:"What it includes",de:"Inhalt"},
  prStats:{ar:"أرقام بلكون في أعلى الصفحة",en:"Balkoun's numbers at the top",de:"Zahlen oben"}, prShow:{ar:"يظهر",en:"Shown",de:"Sichtbar"}, prStatV:{ar:"الرقم",en:"Number",de:"Zahl"}, prStatL:{ar:"تحته",en:"Under it",de:"Darunter"},
  prStatsHint:{ar:"أطفئ «يظهر» لإخفاء أي رقم. اكتب auto في الرقم ليظهر عدد الإعلانات المنشورة الآن تلقائياً.",en:"Untick «Shown» to hide a number. Type auto to show the live listings count.",de:"«Sichtbar» abwählen zum Ausblenden; auto = aktuelle Anzeigenzahl."}, prNote:{ar:"السطر تحت الأرقام",en:"Line under the numbers",de:"Zeile darunter"},
  prReels:{ar:"ريلات فيسبوك",en:"Facebook reels",de:"Facebook-Reels"}, prReelUrl:{ar:"رابط الريل",en:"Reel link",de:"Link"}, prReelViews:{ar:"المشاهدات",en:"Views",de:"Aufrufe"}, prReelTitle:{ar:"العنوان",en:"Title",de:"Titel"},
  prReact:{ar:"تفاعل",en:"Reactions",de:"Reaktionen"}, prComm:{ar:"تعليق",en:"Comments",de:"Kommentare"}, prShare:{ar:"مشاركة",en:"Shares",de:"Geteilt"},
  prReelHint:{ar:"الريل الأول هو الذي يظهر في شاشة الهاتف، والثلاثة في شريط الأرقام تحته.",en:"The first reel is the one in the phone frame; all three are in the numbers strip.",de:"Das erste Reel erscheint im Handy-Rahmen."},
  prContact:{ar:"التواصل والدفع",en:"Contact and payment",de:"Kontakt und Zahlung"}, prWa:{ar:"رقم واتساب لأزرار الصفحة (فارغ = رقم الموقع)",en:"WhatsApp number for the buttons (empty = the site's)",de:"WhatsApp-Nummer (leer = die der Seite)"},
  prPay:{ar:"طرق الدفع (تظهر في «كيف يعمل» و«كيف أدفع؟»)",en:"How to pay (shown in the steps and the FAQ)",de:"Zahlungswege"},
  prPhotos:{ar:"الصور",en:"Photos",de:"Fotos"}, prChange:{ar:"تغيير",en:"Change",de:"Ändern"},
  prP_hero1:{ar:"الصورة الكبيرة في الأعلى",en:"Top, large",de:"Oben groß"}, prP_hero2:{ar:"الأعلى، الصغيرة الأولى",en:"Top, small 1",de:"Oben klein 1"}, prP_hero3:{ar:"الأعلى، الصغيرة الثانية",en:"Top, small 2",de:"Oben klein 2"},
  prP_card:{ar:"بطاقة «مميز»",en:"«Featured» card",de:"Karte"}, prP_reel:{ar:"غلاف الريل",en:"Reel cover",de:"Reel-Cover"}, prP_square:{ar:"المربع الإعلاني",en:"Ad square",de:"Quadrat"},
  prP_opt1:{ar:"باقة التمييز",en:"Featured plan",de:"Paket 1"}, prP_opt2:{ar:"باقة الإعلان الممول",en:"Sponsored plan",de:"Paket 2"}, prP_opt3:{ar:"الباقة الكاملة",en:"Full package",de:"Paket 3"},
  prP_band1:{ar:"المكاتب، الأعلى",en:"Agencies, top",de:"Büros oben"}, prP_band2:{ar:"المكاتب، الأسفل",en:"Agencies, bottom",de:"Büros unten"}, prP_close:{ar:"صورة الخاتمة",en:"Closing photo",de:"Schlussbild"}
});
function prState(){ if(!ADM.pr) ADM.pr={cfg:JSON.parse(JSON.stringify(promoCfg())),busy:false}; return ADM.pr }
/* ── «الحجوزات والترويج» (panel phase 4, 2026-12-03, owner's design): one page, three cards; each card shows its numbers
   and opens its pages (a row of small cards + the card's own tabs stay on top of them). Numbers come from
   bk_admin_placements for today..+8 days (the same data as the calendar), loaded again when the page is opened. */
var BKH_NAME={ar:"الحجوزات والترويج",en:"Bookings and promotion",de:"Buchungen und Werbung"};
Object.assign(GX_T,{desc_bookhub:{ar:"كل ما يدفعه المعلنون في مكان واحد. اضغط على قسم لترى تفاصيله وتعدّلها.",en:"Everything advertisers pay for, in one place. Click a section to see and change it.",de:"Alles, wofür Werbende zahlen, an einem Ort. Bereich anklicken zum Ansehen und Ändern."}});
var BKH_SUB={placements:{ar:"التقويم",en:"Calendar",de:"Kalender"},engage:{ar:"السجل والأكواد",en:"Log and codes",de:"Verlauf und Codes"},
  featured:{ar:"الإعلانات المميزة والمكافآت",en:"Featured and rewards",de:"Hervorgehoben und Prämien"},ads:{ar:"المربعات",en:"Ad squares",de:"Kacheln"},
  banners:{ar:"البانرات",en:"Banners",de:"Banner"},promopage:{ar:"صفحة الترويج",en:"Promote page",de:"Werbeseite"}};
var BKH_CAL='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>';
function bkhCardOf(tab){ for(var i=0;i<BKH_CARDS.length;i++){ if(BKH_CARDS[i][1].indexOf(tab)>-1) return BKH_CARDS[i][0] } return null }
function bkhCardTabs(c){ for(var i=0;i<BKH_CARDS.length;i++){ if(BKH_CARDS[i][0]===c) return BKH_CARDS[i][1].filter(canTab) } return [] }
function bkhTabOn(k){ return k===ADM.tab || (k==="bookhub" && BKH_TABS.indexOf(ADM.tab)>-1) }
function bkhUntil(b){ return b.until&&!/infinity/i.test(String(b.until))?new Date(b.until).getTime():Infinity }
function bkhLoad(){ var cc=COUNTRY;
  if(!(can("engage")||can("featured")||can("ads"))){ ADM._bkh={cc:cc,none:true,at:Date.now()}; return }
  var today=plcKey(new Date()); ADM._bkh={cc:cc,busy:true,at:Date.now()};
  rpcScoped("bk_admin_placements",{p_token:ADM.token,p_country:cc,p_from:today,p_to:plcAdd(today,8)})
    .then(function(r){ ADM._bkh={cc:cc,data:r||{bookings:[]},at:Date.now()}; render() })
    .catch(function(e){ ADM._bkh={cc:cc,err:(e&&e.message)||"error",at:Date.now()}; render() }) }
function bkhStats(){ var B=ADM._bkh, D=B&&B.data; if(!D) return null; var now=Date.now(), wk=now+7*864e5, all=D.bookings||[];
  var act=all.filter(function(b){ return b.status==="active" }),
      live=act.filter(function(b){ var s=b.starts_at?new Date(b.starts_at).getTime():0; return s<=now && bkhUntil(b)>=now }),
      by=function(p){ return live.filter(function(b){ return b.placement===p }).length }, caps=D.caps||{};
  return {live:live.length, ends:live.filter(function(b){ return bkhUntil(b)<=wk }).length,
    soon:act.filter(function(b){ return b.starts_at && new Date(b.starts_at).getTime()>now }).length,
    waiting:all.filter(function(b){ return b.status==="waiting" }).length,
    featured:by("featured"), square:by("square"), banner:by("banner")+by("results")+by("side"), sqCap:+caps.square||15,
    ending:live.filter(function(b){ return bkhUntil(b)<=wk }).sort(function(a,b){ return bkhUntil(a)-bkhUntil(b) })} }
function bkhInfo(c,S){ var B=ADM._bkh||{}, wait=B.err?"!":B.none?"—":"…";
  if(c==="book") return {icon:BKH_CAL, title:aaL({ar:"الحجوزات",en:"Bookings",de:"Buchungen"}),
    desc:aaL({ar:"التقويم، حجز جديد، الإيقاف والتمديد، وسجل الحجوزات وأكوادها",en:"Calendar, new booking, stop and extend, and the booking log with codes",de:"Kalender, neue Buchung, Stoppen, Verlängern und Verlauf mit Codes"}),
    num:S?S.live:wait, numL:aaL({ar:"جارية الآن",en:"live now",de:"laufen jetzt"}),
    lines:S?[[aaL({ar:"تنتهي خلال 7 أيام",en:"End within 7 days",de:"Enden in 7 Tagen"}),S.ends,S.ends?"warn":""],[aaL({ar:"تبدأ لاحقاً",en:"Start later",de:"Beginnen später"}),S.soon,""]]
      .concat(S.waiting?[[aaL({ar:"بانتظار مكان",en:"Waiting for a place",de:"Warten auf Platz"}),S.waiting,"warn"]]:[]):[]};
  if(c==="feat") return {icon:AICO.star, title:aaL({ar:"المميز والمربعات والبانرات",en:"Featured, squares and banners",de:"Hervorgehoben, Kacheln, Banner"}),
    desc:aaL({ar:"تمييز الإعلانات، محتوى المربعات والبانرات في الصفحة الرئيسية، والمكافآت",en:"Featuring listings, the home page squares and banners, and rewards",de:"Inserate hervorheben, Kacheln und Banner der Startseite, Prämien"}),
    num:S?S.square+"/"+S.sqCap:wait, numL:aaL({ar:"مربعات مشغولة",en:"squares taken",de:"Kacheln belegt"}),
    lines:S?[[aaL({ar:"إعلانات مميزة الآن",en:"Featured now",de:"Jetzt hervorgehoben"}),S.featured,""],[aaL({ar:"بانرات جارية",en:"Live banners",de:"Laufende Banner"}),S.banner,""]]:[]};
  var P=null; try{ P=typeof promoCfg==="function"?promoCfg():null }catch(e){}
  return {icon:AICO.megaphone, title:aaL({ar:"صفحة الترويج",en:"Promote page",de:"Werbeseite"}),
    desc:aaL({ar:"الأسعار والباقات والصور التي يراها المعلن على balkoun.com/promote",en:"The prices, packages and photos advertisers see on balkoun.com/promote",de:"Preise, Pakete und Fotos auf balkoun.com/promote"}),
    num:P&&P.feat?"$"+P.feat.w1:"—", numL:aaL({ar:"تمييز أسبوع",en:"one week featured",de:"eine Woche hervorgehoben"}),
    lines:P?[[aaL({ar:"مربع إعلاني",en:"Ad square",de:"Werbekachel"}),"$"+((P.ad||{}).fee||"—"),""],[aaL({ar:"باقات المكاتب",en:"Agency packages",de:"Büro-Pakete"}),(P.ag||[]).length,""]]:[]} }
function bkhCard(c,S,big){ var I=bkhInfo(c,S), on=!big&&bkhCardOf(ADM.tab)===c;
  return '<button type="button" class="bkh-card'+(big?' big':'')+(on?' on':'')+'" data-atab="bkh_'+c+'"'+(on?' aria-current="page"':'')+'>'+
    '<span class="bkh-ic">'+I.icon+'</span><span class="bkh-t">'+I.title+'</span>'+(big?'<span class="bkh-d">'+I.desc+'</span>':'')+
    '<span class="bkh-n"><b class="ltr">'+esc(String(I.num))+'</b><small>'+I.numL+'</small></span>'+
    (big&&I.lines.length?'<span class="bkh-l">'+I.lines.map(function(x){ return '<span class="'+x[2]+'"><span>'+x[0]+'</span><b class="ltr">'+esc(String(x[1]))+'</b></span>' }).join("")+'</span>':'')+
    (big?'<span class="bkh-go">'+aaL({ar:"فتح",en:"Open",de:"Öffnen"})+' <span aria-hidden="true">›</span></span>':'')+'</button>' }
function bkhDaysLeft(d){ if(d===0) return aaL({ar:"اليوم",en:"today",de:"heute"}); if(d===1) return aaL({ar:"غداً",en:"tomorrow",de:"morgen"});
  if(L==="ar") return d===2?"بعد يومين":'بعد <span class="ltr">'+d+'</span> '+(d<=10?"أيام":"يوماً");
  return aaL({en:"in {n} days",de:"in {n} Tagen"}).replace("{n}",'<span class="ltr">'+d+'</span>') }
function bkhCards(){ return BKH_CARDS.filter(function(c){ return bkhCardTabs(c[0]).length }) }
function bkhHubBody(){ var S=bkhStats(), cards=bkhCards(), B=ADM._bkh||{};
  var H=bkhCss()+'<div class="bkh-grid">'+cards.map(function(c){ return bkhCard(c[0],S,true) }).join("")+'</div>';
  if(B.err) H+='<div class="hintx" style="color:var(--danger);margin-top:10px">'+esc(B.err)+'</div>';
  if(bkhCardTabs("book").indexOf("placements")>-1){
    var rows=S?S.ending.slice(0,8):null;
    H+='<div class="blk bkh-end"><h3>'+aaL({ar:"تنتهي خلال الأيام السبعة القادمة",en:"Ending in the next 7 days",de:"Enden in den nächsten 7 Tagen"})+(S?' <span class="n">'+S.ends+'</span>':'')+'</h3><div class="in">'+
      (!S?'<div class="adashempty">'+(B.none?'—':t("loading"))+'</div>':!rows.length?'<div class="adashempty">'+aaL({ar:"لا يوجد حجز ينتهي هذا الأسبوع.",en:"No booking ends this week.",de:"Diese Woche endet keine Buchung."})+'</div>':
       rows.map(function(b){ var o=b.obj||{}, u=bkhUntil(b), d=Math.max(0,Math.ceil((u-Date.now())/864e5)), name=o.ref||o.label||b.title||b.ref_text||("#"+b.id);
         return '<button type="button" class="bkh-row" data-bkhday="'+plcKey(new Date(u))+'"><span class="bkh-rn"><b class="ltr">'+esc(String(name))+'</b>'+(b.client_name?'<small>'+esc(b.client_name)+'</small>':'')+'</span>'+
           '<span class="bkh-rp">'+GX("plc_"+b.placement)+(b.gov_name?' · '+esc(b.gov_name):'')+'</span>'+
           '<span class="bkh-rd'+(d<=2?' warn':'')+'">'+plcHuman(plcKey(new Date(u)))+' · '+bkhDaysLeft(d)+'</span></button>' }).join("")+
       (S.ends>rows.length?'<button type="button" class="ab" data-atab="placements" style="margin-top:8px">'+aaL({ar:"كل الحجوزات في التقويم",en:"All bookings in the calendar",de:"Alle Buchungen im Kalender"})+'</button>':''))+
    '</div></div>' }
  return H }
function bkhStrip(){ var S=bkhStats(), cur=bkhCardOf(ADM.tab), tabs=bkhCardTabs(cur), cards=bkhCards();
  ADM._bkhLast=ADM._bkhLast||{}; if(cur) ADM._bkhLast[cur]=ADM.tab;
  return bkhCss()+'<nav class="bkh-strip" style="grid-template-columns:repeat('+cards.length+',minmax(0,1fr))" aria-label="'+esc(aaL(BKH_NAME))+'">'+cards.map(function(c){ return bkhCard(c[0],S,false) }).join("")+'</nav>'+
    (tabs.length>1?'<div class="bkh-sub" role="tablist">'+tabs.map(function(k){ return '<button type="button" role="tab" aria-selected="'+(k===ADM.tab)+'" class="'+(k===ADM.tab?'on':'')+'" data-atab="'+k+'"'+(HS_TABS[k]?' title="'+esc(aaL({ar:"يفتح المحرّر على كامل الشاشة",en:"Opens the full-screen editor",de:"Öffnet den Vollbild-Editor"}))+'"':'')+'>'+aaL(BKH_SUB[k])+(HS_TABS[k]?' <span aria-hidden="true" style="opacity:.6">↗</span>':'')+'</button>' }).join("")+'</div>':'') }
function bkhWire(){ var on=ADM.tab==="bookhub"||BKH_TABS.indexOf(ADM.tab)>-1; if(!on){ ADM._bkhTab=null; return }
  var B=ADM._bkh, changed=ADM._bkhTab!==ADM.tab; ADM._bkhTab=ADM.tab;
  if(!B || B.cc!==COUNTRY || (changed && !B.busy && (ADM.tab==="bookhub" || Date.now()-(B.at||0)>60000))) bkhLoad();
  $$("[data-bkhday]").forEach(function(b){ b.onclick=function(){ var S=plcState(), k=this.dataset.bkhday, d=plcDate(k);
    S.y=d.getFullYear(); S.m=d.getMonth(); S.sel=k; S.view="all"; S.data=null; S.err=null; admGo("placements") } }) }
function bkhCss(){ return '<style id="bkhCss">.bkh-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px}'+
  '.bkh-card{all:unset;box-sizing:border-box;cursor:pointer;display:grid;gap:6px;align-content:start;min-width:0;background:var(--card);color:inherit;font:inherit;text-align:start;border:1px solid var(--line);border-radius:12px;padding:12px 14px;transition:border-color .15s,box-shadow .15s}'+
  '.bkh-card:hover{border-color:#C4881F}.bkh-card:focus-visible{outline:2px solid #C4881F;outline-offset:2px}'+
  '.bkh-card.on{border-color:#C4881F;box-shadow:inset 0 0 0 1px #C4881F;background:color-mix(in srgb,#C4881F 8%,var(--card))}'+
  '.bkh-card.big{padding:18px;gap:10px}.bkh-ic{width:36px;height:36px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;background:color-mix(in srgb,#C4881F 15%,transparent);color:#C4881F}'+
  '.bkh-ic svg{width:19px;height:19px}.bkh-t{font-weight:700;font-size:15.5px;line-height:1.4}.bkh-d{font-size:12.5px;color:var(--grey);line-height:1.7}'+
  '.bkh-n{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}.bkh-n b{font-size:30px;font-weight:800;line-height:1.15}.bkh-n small{font-size:12.5px;color:var(--grey)}'+
  '.bkh-l{display:grid;gap:5px;border-top:1px solid var(--line);padding-top:10px}.bkh-l>span{display:flex;justify-content:space-between;gap:8px;font-size:13px}.bkh-l .warn b{color:var(--warn)}'+
  '.bkh-go{font-size:13px;font-weight:700;color:#C4881F}'+
  '.bkh-strip{display:grid;gap:10px;margin:0 0 12px}.bkh-strip .bkh-card{grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px;padding:10px 12px}'+
  '.bkh-strip .bkh-ic{width:30px;height:30px;border-radius:8px}.bkh-strip .bkh-ic svg{width:16px;height:16px}.bkh-strip .bkh-t{font-size:13.5px}'+
  '.bkh-strip .bkh-n b{font-size:17px}.bkh-strip .bkh-n small{display:none}'+
  '.bkh-sub{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 14px}.bkh-sub button{all:unset;box-sizing:border-box;cursor:pointer;padding:7px 14px;border-radius:999px;border:1px solid var(--line);background:var(--card);font-size:13px;font-weight:600}'+
  '.bkh-sub button.on{background:#14213D;border-color:#14213D;color:#fff}.bkh-sub button:focus-visible{outline:2px solid #C4881F;outline-offset:2px}'+
  '.bkh-end{margin-top:16px}.bkh-end .in{display:grid;gap:6px}.bkh-row{all:unset;box-sizing:border-box;cursor:pointer;display:grid;width:100%;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 10px;border:1px solid var(--line);border-radius:10px;font-size:13px}'+
  '.adm .blk .in>.bkh-row{align-self:stretch;width:100%}.bkh-row:hover{border-color:#C4881F}.bkh-row:focus-visible{outline:2px solid #C4881F;outline-offset:2px}.bkh-rn{display:grid;min-width:0;justify-items:start}.bkh-rn b,.bkh-rn small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bkh-rn small,.bkh-rp{color:var(--grey);font-size:12px}'+
  '.bkh-rd{white-space:nowrap;font-weight:600}.bkh-rd.warn{color:var(--warn)}'+
  '@media (max-width:760px){.bkh-strip .bkh-card{grid-template-columns:minmax(0,1fr);gap:2px;padding:9px 10px}.bkh-strip .bkh-ic{display:none}.bkh-strip .bkh-t{font-size:12px;line-height:1.35}'+
  '.bkh-row{grid-template-columns:minmax(0,1fr) auto}.bkh-rp{grid-column:1/-1;grid-row:2}}'+
  'html.adm-dark .bkh-sub button.on{background:#C4881F;border-color:#C4881F;color:#14213D}</style>' }
function adminPromoPageBody(){ var S=prState(), c=S.cfg, v=function(x){ return esc(x==null?"":String(x)) };
  var num=function(path,label){ var p=path.split("."); return '<label>'+GX(label)+'<input type="number" min="0" step="1" data-pr="'+path+'" value="'+v(c[p[0]][p[1]])+'"></label>' };
  var txt=function(path,label,ltr){ var p=path.split("."), val=p.length>1?c[p[0]][p[1]]:c[p[0]]; return '<label>'+GX(label)+'<input type="text" data-pr="'+path+'"'+(ltr?' dir="ltr"':'')+' value="'+v(val)+'"></label>' };
  var css='<style id="prCss">.prw{display:grid;gap:16px;max-width:980px}.prw .blk .in{display:grid;gap:12px}.prw .g3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.prw .g4{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}'+
    '.prw label{display:grid;gap:4px;font-size:12.5px;color:var(--grey)}.prw input{height:38px;border:1px solid var(--line);border-radius:8px;padding:0 10px;font:inherit;background:var(--card);color:inherit;width:100%;box-sizing:border-box;min-width:0}'+
    '.prw .prrow{display:grid;grid-template-columns:1fr 2fr 110px;gap:10px;align-items:end}.prw .prstat{grid-template-columns:90px 1fr 2fr}.prw .prshow{align-self:center}.prw .prshow input{width:auto;height:auto}.prw .prreel{display:grid;grid-template-columns:2fr 90px 2fr;gap:10px;padding-bottom:10px;border-bottom:1px dashed var(--line)}.prw .prreel .n3{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,1fr);gap:10px}'+
    '.prw .ph{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.prw .ph figure{margin:0;display:grid;gap:6px}.prw .ph i{display:block;aspect-ratio:4/3;border-radius:8px;background:#0d1a33 center/cover;border:1px solid var(--line)}.prw .ph figcaption{font-size:12px;color:var(--grey)}'+
    '.prw .ph label.ab{display:inline-flex;justify-content:center;cursor:pointer}.prw .ph input[type=file]{display:none}.prw .bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}'+
    '@media (max-width:760px){.prw .g3,.prw .g4,.prw .row,.prw .reel,.prw .prreel .n3{grid-template-columns:1fr 1fr}.prw .ph{grid-template-columns:1fr 1fr}}</style>';
  var phs=["hero1","hero2","hero3","card","reel","square","opt1","opt2","opt3","band1","band2","close"].map(function(k){ return '<figure><i style="background-image:url(\''+esc(safeUrl(String(c.photos[k]||"")))+'\')"></i><figcaption>'+GX("prP_"+k)+'</figcaption><label class="ab">'+GX("prChange")+'<input type="file" accept="image/*" data-prphoto="'+k+'"></label></figure>' }).join("");
  return css+'<div class="prw"><div class="bar"><button type="button" class="btn-n" id="prSave">'+t("save")+'</button><a class="ab" href="/promote" target="_blank" rel="noopener">'+GX("prOpen")+'</a><button type="button" class="ab" id="prReset">'+GX("prReset")+'</button><span class="hintx" id="prMsg"></span></div>'+
    '<div class="blk"><h3>'+GX("prPrices")+'</h3><div class="in"><div class="g3">'+num("feat.w1","prFeatW1")+num("feat.w2","prFeatW2")+num("feat.m1","prFeatM1")+'</div><div class="g4">'+num("ad.fee","prAdFee")+num("ad.day","prAdDay")+num("ad.days","prAdDays")+num("full.price","prFull")+'</div></div></div>'+
    '<div class="blk"><h3>'+GX("prAg")+'</h3><div class="in">'+c.ag.map(function(a,i){ return '<div class="prrow"><label>'+GX("prAgName")+'<input type="text" data-prag="'+i+'.name" value="'+v(a.name)+'"></label><label>'+GX("prAgDesc")+'<input type="text" data-prag="'+i+'.desc" value="'+v(a.desc)+'"></label><label>$<input type="number" min="0" data-prag="'+i+'.price" value="'+v(a.price)+'"></label></div>' }).join("")+'</div></div>'+
    '<div class="blk"><h3>'+GX("prStats")+'</h3><div class="in"><div class="hintx">'+GX("prStatsHint")+'</div>'+(c.stats.items||[]).map(function(x,i){ return '<div class="prrow prstat"><label class="prshow"><span><input type="checkbox" data-prstat="'+i+'.on"'+(x.on!==false?' checked':'')+'> '+GX("prShow")+'</span></label><label>'+GX("prStatV")+'<input type="text" dir="ltr" data-prstat="'+i+'.v" value="'+v(x.v)+'"></label><label>'+GX("prStatL")+'<input type="text" data-prstat="'+i+'.l" value="'+v(x.l)+'"></label></div>' }).join("")+txt("stats.note","prNote")+'</div></div>'+
    '<div class="blk"><h3>'+GX("prReels")+'</h3><div class="in"><div class="hintx">'+GX("prReelHint")+'</div>'+c.reels.slice(0,3).map(function(r,i){ var f=function(k,l,ltr){ return '<label>'+GX(l)+'<input type="text" data-prreel="'+i+'.'+k+'"'+(ltr?' dir="ltr"':'')+' value="'+v(r[k])+'"></label>' };
      return '<div class="prreel">'+f("url","prReelUrl",1)+f("views","prReelViews",1)+f("title","prReelTitle")+'<div class="n3">'+f("react","prReact",1)+f("comm","prComm",1)+f("share","prShare",1)+'</div></div>' }).join("")+'</div></div>'+
    '<div class="blk"><h3>'+GX("prContact")+'</h3><div class="in">'+txt("wa","prWa",1)+txt("pay","prPay")+'</div></div>'+
    '<div class="blk"><h3>'+GX("prPhotos")+'</h3><div class="in"><div class="ph">'+phs+'</div></div></div>'+
  '</div>' }
function wirePromoPage(){ var S=prState(), c=S.cfg;
  // what is typed goes straight into the working copy, so an upload (which redraws) loses nothing
  $$("[data-pr]").forEach(function(i){ i.oninput=function(){ var p=this.dataset.pr.split("."), val=this.type==="number"?(this.value===""?"":+this.value):this.value; if(p.length>1) c[p[0]][p[1]]=val; else c[p[0]]=val } });
  $$("[data-prag]").forEach(function(i){ i.oninput=function(){ var p=this.dataset.prag.split("."); c.ag[+p[0]][p[1]]=p[1]==="price"?(this.value===""?"":+this.value):this.value } });
  $$("[data-prstat]").forEach(function(i){ i.oninput=i.onchange=function(){ var p=this.dataset.prstat.split("."); c.stats.items[+p[0]][p[1]]=p[1]==="on"?this.checked:this.value } });
  $$("[data-prreel]").forEach(function(i){ i.oninput=function(){ var p=this.dataset.prreel.split("."); c.reels[+p[0]][p[1]]=this.value } });
  $$("[data-prphoto]").forEach(function(i){ i.onchange=async function(){ var f=this.files&&this.files[0], k=this.dataset.prphoto, m=$("#prMsg"); if(!f) return;
    if(m) m.textContent=GX("plcUploading")||"…"; try{ c.photos[k]=await hsUpload(f,"promo"); render() }catch(e){ if(m) m.textContent=e.message||"error" } } });
  if($("#prSave")) $("#prSave").onclick=async function(){ var btn=this, m=$("#prMsg"); btn.disabled=true;
    try{ var patch={extras:{promo:c}}; await rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:patch,p_country:COUNTRY});
      var ex=SITE.extras; if(typeof ex==="string"){ try{ ex=JSON.parse(ex) }catch(e){ ex={} } } SITE.extras=Object.assign({},ex||{},{promo:c});
      admToast(GX("prSaved")); if(m) m.textContent="" }catch(e){ if(m) m.textContent=e.message||"error" } btn.disabled=false };
  if($("#prReset")) $("#prReset").onclick=async function(){ if(!(await admAsk(GX("prResetQ")))) return;
    try{ await rpc("bk_admin_set_content",{p_token:ADM.token,p_patch:{extras:{promo:null}},p_country:COUNTRY});
      var ex=SITE.extras; if(typeof ex==="string"){ try{ ex=JSON.parse(ex) }catch(e){ ex={} } } ex=Object.assign({},ex||{}); delete ex.promo; SITE.extras=ex;
      ADM.pr=null; admToast(GX("prSaved")); render() }catch(e){ admAlert(e.message||"error") } };
}

/* ── «خدمات العقار» (2026-10-30): the providers (pending first: approve / hide / verify / feature / edit / add one) and the
   categories (on/off, name, order, a new one). Data: bk_admin_services; saves: bk_admin_service_save, bk_admin_service_cat_save. ── */
Object.assign(GX_T,{
  tServicesAdm:{ar:"خدمات العقار",en:"Home services",de:"Hausdienste"},
  saNew:{ar:"+ أضف مزوّد خدمة",en:"+ Add a provider",de:"+ Anbieter"}, saCats:{ar:"التصنيفات",en:"Categories",de:"Kategorien"}, saProviders:{ar:"المزوّدون",en:"Providers",de:"Anbieter"},
  saAll:{ar:"الكل",en:"All",de:"Alle"}, saApprove:{ar:"وافق",en:"Approve",de:"Freigeben"}, saHide:{ar:"إخفاء",en:"Hide",de:"Ausblenden"}, saReject:{ar:"رفض",en:"Reject",de:"Ablehnen"},
  saVerified:{ar:"موثّق",en:"Verified",de:"Verifiziert"}, saFeature:{ar:"تمييز (أيام)",en:"Feature (days)",de:"Hervorheben (Tage)"}, saEdit:{ar:"تعديل",en:"Edit",de:"Bearbeiten"},
  saMember:{ar:"حساب",en:"Account",de:"Konto"}, saNoMember:{ar:"أضيف من اللوحة",en:"Added from the panel",de:"Aus dem Panel"}, saEmpty:{ar:"لا يوجد مزوّدون بعد.",en:"No providers yet.",de:"Noch keine Anbieter."},
  saPhotos:{ar:"صور الأعمال",en:"Work photos",de:"Fotos"}, saLogo:{ar:"الشعار أو الصورة",en:"Logo or photo",de:"Logo"}, saAddPhoto:{ar:"+ صورة",en:"+ Photo",de:"+ Foto"},
  saCatNew:{ar:"+ تصنيف جديد",en:"+ New category",de:"+ Kategorie"}, saCatSlug:{ar:"رمز بالإنكليزية (مثل glass)",en:"Code (e.g. glass)",de:"Code"}, saCatOn:{ar:"ظاهر",en:"Shown",de:"Sichtbar"}, saOrder:{ar:"الترتيب",en:"Order",de:"Reihenfolge"},
  saFeatUntil:{ar:"مميز حتى",en:"Featured until",de:"Hervorgehoben bis"}, saReviews:{ar:"التقييمات",en:"Reviews",de:"Bewertungen"}, saRevShow:{ar:"إظهار",en:"Show",de:"Zeigen"}
});
function saState(){ if(!ADM.sa) ADM.sa={data:null,f:"pending",edit:null,form:null,catNew:false}; return ADM.sa }
function saLoad(){ var S=saState(); rpc("bk_admin_services",{p_token:ADM.token,p_country:COUNTRY}).then(function(r){ S.data=r||{cats:[],providers:[]}; render() }).catch(function(e){ S.data={cats:[],providers:[],err:e.message||String(e)}; render() }) }
function saCatName(slug){ var c=((saState().data||{}).cats||[]).filter(function(x){ return x.slug===slug })[0]; return c?c.name_ar:slug }
function saForm(p){ var S=saState(), f=S.form, D=S.data||{}, v=function(x){ return esc(x==null?"":String(x)) };
  var pick=function(key,list,lab){ return '<div class="fl"><label>'+lab+'</label><div class="svc-pick">'+list.map(function(o){ return '<button type="button" class="'+(f[key].indexOf(o[0])>-1?"on":"")+'" data-sapick="'+key+'" data-v="'+esc(o[0])+'">'+esc(o[1])+'</button>' }).join("")+'</div></div>' };
  var ph=(f.photos||[]).map(function(u,i){ return '<span class="sa-ph"><img src="'+esc(safeUrl(String(u)))+'" alt=""><button type="button" data-saphdel="'+i+'" aria-label="×">×</button></span>' }).join("");
  return '<div class="sa-form"><div class="row2"><label>'+GX("svcFName")+'<input type="text" data-saf="name" value="'+v(f.name)+'"></label><label>'+GX("svcFPerson")+'<input type="text" data-saf="contact_person" value="'+v(f.contact_person)+'"></label></div>'+
    '<div class="row2"><label>'+GX("svcFWa")+'<input type="text" dir="ltr" data-saf="whatsapp" value="'+v(f.whatsapp)+'"></label><label>'+GX("svcFPhone")+'<input type="text" dir="ltr" data-saf="phone" value="'+v(f.phone)+'"></label></div>'+
    pick("cats",(D.cats||[]).map(function(c){ return [c.slug,c.name_ar] }),GX("svcFCats"))+
    pick("gov_names",Object.keys(D_GEO()).map(function(g){ return [g,typeof gN==="function"?gN(g):g] }),GX("svcFGovs"))+
    '<label>'+GX("svcFAreas")+'<input type="text" data-saf="area_names" value="'+v(f.area_names)+'"></label>'+
    '<label>'+GX("svcFDesc")+'<textarea rows="4" data-saf="description">'+v(f.description)+'</textarea></label>'+
    '<div class="row2"><label>'+GX("saLogo")+'<span class="sa-logo">'+(f.logo_url?'<img src="'+esc(safeUrl(String(f.logo_url)))+'" alt="">':'')+'<input type="file" accept="image/*" data-salogo="1"></span></label>'+
      '<label>'+GX("saPhotos")+'<span class="sa-phs">'+ph+'<label class="ab sa-add">'+GX("saAddPhoto")+'<input type="file" accept="image/*" multiple data-saphoto="1" hidden></label></span></label></div>'+
    '<div class="xactions"><button type="button" class="btn-n" id="saSave">'+t("save")+'</button><button type="button" class="ab" id="saCancel">'+t("cancel")+'</button><span class="xmsg" id="saMsg"></span></div></div>' }
function D_GEO(){ return (typeof D!=="undefined"&&D.GEO)||{} }
function adminServicesBody(){ var S=saState(), D=S.data;
  if(!D){ if(!S._loading){ S._loading=true; setTimeout(function(){ S._loading=false; saLoad() },0) } return '<div class="blk"><div class="in adashempty">'+t("loading")+'</div></div>' }
  if(D.err) return '<div class="blk"><div class="in adashempty">'+esc(/bk_admin_services|function/.test(D.err)?GX("plcNeedSql").replace("2026-10-30_ad_placements.sql","2026-10-30_services.sql"):D.err)+'</div></div>';
  var P=D.providers||[], n={pending:0,approved:0,hidden:0,rejected:0}; P.forEach(function(x){ n[x.row.status]=(n[x.row.status]||0)+1 });
  var rows=P.filter(function(x){ return S.f==="all"||x.row.status===S.f });
  var css='<style id="saCss">.sa-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}.sa-tabs button{border:1px solid var(--line);background:transparent;color:inherit;border-radius:999px;padding:6px 13px;font:700 13.5px inherit;cursor:pointer}.sa-tabs button.on{background:var(--gold);border-color:var(--gold);color:#11213F}'+
    '.sa-it{border:1px solid var(--line);border-radius:10px;padding:12px;margin-bottom:10px}.sa-it .h{display:flex;gap:10px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}.sa-it .m{color:var(--grey);font-size:12.5px;margin-top:3px}'+
    '.sa-it .acts{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px}.sa-it .acts input[type=number]{width:70px;height:32px}.sa-tags{display:flex;gap:4px;flex-wrap:wrap;margin-top:6px}.sa-tags i{font-style:normal;font-size:11.5px;border-radius:999px;padding:1px 8px;background:rgba(127,127,127,.15)}'+
    '.sa-form{display:grid;gap:9px;margin-top:10px;border-top:1px dashed var(--line);padding-top:10px}.sa-form .row2{display:grid;grid-template-columns:1fr 1fr;gap:9px}.sa-form label{display:grid;gap:4px;font-size:12.5px;color:var(--grey)}'+
    '.sa-form input[type=text],.sa-form textarea{width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit;background:var(--card);color:inherit}'+
    '.sa-phs{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.sa-ph{position:relative}.sa-ph img,.sa-logo img{width:70px;height:52px;object-fit:cover;border-radius:6px;display:block}.sa-ph button{position:absolute;top:-6px;inset-inline-end:-6px;width:20px;height:20px;border-radius:50%;border:0;background:#B3271E;color:#fff;cursor:pointer;line-height:1}'+
    '.sa-revs{margin-top:8px}.sa-revs summary{cursor:pointer;font-size:13px;color:var(--grey)}.sa-rev{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px;padding:6px 0;border-bottom:1px dashed var(--line)}.sa-rev.off{opacity:.5}'+
    '.sa-logo{display:flex;gap:8px;align-items:center}.sa-cats{display:grid;gap:6px}.sa-cat{display:grid;grid-template-columns:70px 1fr 1fr 80px;gap:8px;align-items:center}.sa-cat input{height:34px;border:1px solid var(--line);border-radius:8px;padding:0 8px;background:var(--card);color:inherit;min-width:0}'+
    '.svc-pick{display:flex;flex-wrap:wrap;gap:6px}.svc-pick button{border:1px solid var(--line);background:transparent;color:inherit;border-radius:999px;padding:5px 11px;font:inherit;font-size:13px;cursor:pointer}.svc-pick button.on{background:var(--gold);border-color:var(--gold);color:#11213F;font-weight:700}'+
    '@media (max-width:760px){.sa-form .row2{grid-template-columns:1fr}.sa-cat{grid-template-columns:60px 1fr 70px}.sa-cat .en{display:none}}</style>';
  var item=function(x){ var p=x.row, m=x.member, fu=p.featured_until&&new Date(p.featured_until)>new Date();
    var H='<div class="sa-it"><div class="h"><div><b>'+esc(p.name)+'</b> '+agStatusPill(p.status)+(p.verified?' <span class="vbadge">✓</span>':'')+(fu?' <span class="plc-tag paid">'+GX("saFeatUntil")+' '+new Date(p.featured_until).toLocaleDateString()+'</span>':'')+
      '<div class="m">'+(p.contact_person?esc(p.contact_person)+' · ':'')+'<span class="ltr">'+esc(p.whatsapp||p.phone||"")+'</span> · '+(m?GX("saMember")+': '+esc(m.name||"")+' <span class="ltr">'+esc(m.member_no||"")+'</span>':GX("saNoMember"))+'</div>'+
      '<div class="sa-tags">'+(p.cats||[]).map(function(k){ return '<i>'+esc(saCatName(k))+'</i>' }).join("")+(p.gov_names||[]).map(function(g){ return '<i>'+esc(typeof gN==="function"?gN(g):g)+'</i>' }).join("")+'</div></div>'+
      '<a class="ab" href="/services/'+p.id+'" target="_blank" rel="noopener">↗</a></div>'+
      (p.description?'<div class="m" style="margin-top:6px">'+esc(p.description).slice(0,220)+'</div>':'')+
      '<div class="acts">'+(p.status!=="approved"?'<button type="button" class="btn-n" data-saset="'+p.id+'" data-st="approved">'+GX("saApprove")+'</button>':'<button type="button" class="ab" data-saset="'+p.id+'" data-st="hidden">'+GX("saHide")+'</button>')+
        (p.status==="pending"?'<button type="button" class="ab" data-saset="'+p.id+'" data-st="rejected">'+GX("saReject")+'</button>':'')+
        '<label style="display:inline-flex;gap:5px;align-items:center"><input type="checkbox" data-saver="'+p.id+'"'+(p.verified?' checked':'')+'> '+GX("saVerified")+'</label>'+
        '<span style="display:inline-flex;gap:5px;align-items:center">'+GX("saFeature")+' <input type="number" min="0" max="365" data-safd="'+p.id+'" placeholder="0"></span>'+
        '<button type="button" class="ab" data-saedit="'+p.id+'">'+GX("saEdit")+'</button></div>';
    var rv=x.reviews||[];
    if(rv.length) H+='<details class="sa-revs"><summary>'+GX("saReviews")+' <span class="ltr">('+rv.length+')</span></summary>'+rv.map(function(r){ return '<div class="sa-rev'+(r.hidden?' off':'')+'"><span class="ltr" style="color:var(--gold)">'+"★".repeat(r.stars)+'</span> <b>'+esc(r.name||"")+'</b> '+(r.body?'<span>'+esc(r.body)+'</span> ':'')+
      '<button type="button" class="ab" data-sarevhide="'+r.id+'" data-h="'+(r.hidden?0:1)+'">'+(r.hidden?GX("saRevShow"):GX("saHide"))+'</button></div>' }).join("")+'</details>';
    if(S.edit===p.id) H+=saForm(p);
    return H+'</div>' };
  var cats=(D.cats||[]).map(function(c){ return '<div class="sa-cat"><label style="display:inline-flex;gap:5px;align-items:center;font-size:12.5px"><input type="checkbox" data-sacat="'+esc(c.slug)+'" data-k="enabled"'+(c.enabled?' checked':'')+'> '+GX("saCatOn")+'</label>'+
    '<input type="text" data-sacat="'+esc(c.slug)+'" data-k="name_ar" value="'+escOnce(c.name_ar)+'"><input class="en" type="text" dir="ltr" data-sacat="'+esc(c.slug)+'" data-k="name_en" value="'+escOnce(c.name_en||"")+'"><input type="number" data-sacat="'+esc(c.slug)+'" data-k="sort" value="'+escOnce(c.sort)+'" title="'+esc(GX("saOrder"))+'"></div>' }).join("");
  return css+'<div class="blk"><h3>'+GX("saProviders")+'</h3><div class="in">'+
    '<div class="sa-tabs">'+[["pending",GX("st_pending")],["approved",GX("st_approved")],["hidden",GX("st_hidden")],["rejected",GX("st_rejected")],["all",GX("saAll")]].map(function(o){ return '<button type="button" data-saf2="'+o[0]+'" class="'+(S.f===o[0]?"on":"")+'">'+o[1]+(o[0]!=="all"?' <span class="ltr">'+(n[o[0]]||0)+'</span>':'')+'</button>' }).join("")+
      '<button type="button" class="btn-n" id="saNew" style="margin-inline-start:auto">'+GX("saNew")+'</button></div>'+
    (S.edit==="new"?'<div class="sa-it">'+saForm(null)+'</div>':'')+
    (rows.length?rows.map(item).join(""):'<div class="hintx">'+GX("saEmpty")+'</div>')+'</div></div>'+
    '<div class="blk"><h3>'+GX("saCats")+'</h3><div class="in"><div class="sa-cats">'+cats+'</div>'+
      (S.catNew?'<div class="sa-cat" style="margin-top:8px"><input type="text" dir="ltr" id="saCatSlug" placeholder="'+esc(GX("saCatSlug"))+'"><input type="text" id="saCatName" placeholder="'+esc(GX("svcFName"))+'"><input class="en" type="text" dir="ltr" id="saCatEn" placeholder="English"><button type="button" class="btn-n" id="saCatAdd">'+t("save")+'</button></div>':'<button type="button" class="ab" id="saCatNewBtn" style="margin-top:8px">'+GX("saCatNew")+'</button>')+
    '</div></div>' }
function wireServicesAdm(){ var S=saState(), D=S.data; if(!D) return;
  var save=async function(id,data){ var r=await rpc("bk_admin_service_save",{p_token:ADM.token,p_country:COUNTRY,p_id:id,p_data:data}); if(r&&r.error) throw new Error(r.error); return r };
  $$("[data-saf2]").forEach(function(b){ b.onclick=function(){ S.f=this.dataset.saf2; render() } });
  $$("[data-saset]").forEach(function(b){ b.onclick=async function(){ try{ await save(+this.dataset.saset,{status:this.dataset.st}); admToast(t("savedOk")); saLoad() }catch(e){ admAlert(e.message) } } });
  $$("[data-saver]").forEach(function(c){ c.onchange=async function(){ try{ await save(+this.dataset.saver,{verified:this.checked}); saLoad() }catch(e){ admAlert(e.message) } } });
  $$("[data-safd]").forEach(function(i){ i.onchange=async function(){ var d=+this.value||0; try{ await save(+this.dataset.safd,{featured_days:d}); admToast(t("savedOk")); saLoad() }catch(e){ admAlert(e.message) } } });
  // rows arrive escaped (escDeep): the form holds the plain text, or «&» and quotes are saved back as «&amp;» / «&quot;»
  var openForm=function(p){ S.form={name:p?unesc(p.name):"",contact_person:p?unesc(p.contact_person):"",phone:p?unesc(p.phone):"",whatsapp:p?unesc(p.whatsapp):"",description:p?unesc(p.description):"",cats:p?(p.cats||[]).map(unesc):[],gov_names:p?(p.gov_names||[]).map(unesc):[],
    area_names:p?(p.area_names||[]).map(unesc).join("، "):"",logo_url:p?unesc(p.logo_url):"",photos:p&&Array.isArray(p.photos)?p.photos.map(unesc):[]} };
  $$("[data-saedit]").forEach(function(b){ b.onclick=function(){ var id=+this.dataset.saedit; if(S.edit===id){ S.edit=null; render(); return } var x=(D.providers||[]).filter(function(y){ return y.row.id===id })[0]; S.edit=id; openForm(x&&x.row); render() } });
  if($("#saNew")) $("#saNew").onclick=function(){ S.edit="new"; openForm(null); render() };
  $$("[data-sarevhide]").forEach(function(b){ b.onclick=async function(){ try{ await rpc("bk_admin_service_review_hide",{p_token:ADM.token,p_id:+this.dataset.sarevhide,p_hidden:this.dataset.h==="1"}); admToast(t("savedOk")); saLoad() }catch(e){ admAlert(e.message) } } });
  if(S.form){
    $$("[data-saf]").forEach(function(i){ i.oninput=function(){ S.form[this.dataset.saf]=this.value } });
    $$("[data-sapick]").forEach(function(b){ b.onclick=function(){ var a=S.form[this.dataset.sapick], v=this.dataset.v, i=a.indexOf(v); if(i>-1) a.splice(i,1); else a.push(v); this.classList.toggle("on",i<0) } });
    $$("[data-saphdel]").forEach(function(b){ b.onclick=function(){ S.form.photos.splice(+this.dataset.saphdel,1); render() } });
    var up=async function(files,cb){ var m=$("#saMsg"); if(m) m.textContent=GX("plcUploading"); try{ for(var i=0;i<files.length;i++){ cb(await hsUpload(files[i],"services")) } render() }catch(e){ if(m) m.textContent=e.message||"error" } };
    if($("[data-salogo]")) $("[data-salogo]").onchange=function(){ up([].slice.call(this.files||[]).slice(0,1),function(u){ S.form.logo_url=u }) };
    if($("[data-saphoto]")) $("[data-saphoto]").onchange=function(){ up([].slice.call(this.files||[]).slice(0,12),function(u){ if(S.form.photos.length<12) S.form.photos.push(u) }) };
    if($("#saCancel")) $("#saCancel").onclick=function(){ S.edit=null; S.form=null; render() };
    if($("#saSave")) $("#saSave").onclick=async function(){ var f=S.form, m=$("#saMsg"), btn=this;
      if(!String(f.name||"").trim()){ m.textContent=GX("svcErr_noname"); return } if(!f.cats.length){ m.textContent=GX("svcErr_nocat"); return }
      btn.disabled=true; var data={name:f.name,contact_person:f.contact_person,phone:f.phone,whatsapp:f.whatsapp,description:f.description,cats:f.cats,gov_names:f.gov_names,
        area_names:String(f.area_names||"").split(/[،,]/).map(function(x){ return x.trim() }).filter(Boolean).slice(0,30),logo_url:f.logo_url||"",photos:f.photos||[]};
      try{ await save(S.edit==="new"?null:S.edit,data); S.edit=null; S.form=null; admToast(t("savedOk")); saLoad() }catch(e){ m.textContent=e.message||"error"; btn.disabled=false } };
  }
  $$("[data-sacat]").forEach(function(i){ i.onchange=async function(){ var k=this.dataset.k, val=k==="enabled"?this.checked:k==="sort"?(+this.value||0):this.value, d={}; d[k]=val;
    try{ await rpc("bk_admin_service_cat_save",{p_token:ADM.token,p_slug:this.dataset.sacat,p_data:d}); admToast(t("savedOk")) }catch(e){ admAlert(e.message) } } });
  if($("#saCatNewBtn")) $("#saCatNewBtn").onclick=function(){ S.catNew=true; render() };
  if($("#saCatAdd")) $("#saCatAdd").onclick=async function(){ var slug=($("#saCatSlug").value||"").trim().toLowerCase(), nm=($("#saCatName").value||"").trim();
    try{ var r=await rpc("bk_admin_service_cat_save",{p_token:ADM.token,p_slug:slug,p_data:{name_ar:nm,name_en:($("#saCatEn").value||"").trim()}}); if(r&&r.error){ admAlert(r.error); return } S.catNew=false; saLoad() }catch(e){ admAlert(e.message) } };
}

/* blurry video posters (owner 2026-10-31): a video that came by WhatsApp carries the tiny preview WhatsApp sends (~500 bytes, a few
   dozen pixels wide) as its poster. While the panel is open, this browser swaps such posters — and missing ones — for the sharpest
   frame of the video itself (videoSharpFrame), up to 40 per visit (~2 s each), at most every 10 minutes, one at a time in the background.
   Only posters made from the video are replaced and their old file trashed; a listing photo the owner chose as poster stays. */
async function admFixVideoPosters(){
  if(window._vpFixRunning || !ADM.token || typeof videoSharpFrame!=="function") return;
  try{ var last=+localStorage.getItem("bk_vpfix_at")||0; if(Date.now()-last<10*60000) return; localStorage.setItem("bk_vpfix_at",String(Date.now())) }catch(e){}
  window._vpFixRunning=true; var fixed=0, tried=0;
  try{
    var rows=await rpc("bk_admin_video_list",{p_token:ADM.token}); if(!Array.isArray(rows)) return;
    // a poster needs redoing when it is missing, tiny in both directions (WhatsApp's preview: 40x72, 180x320), or an almost empty
    // file (a black frame). The width alone is not the test: a phone video is 360 wide, so its own sharp frame is too, and those
    // were redone on every visit, using up the 25 and never reaching the older tiny ones (owner, 2026-10-31: SY10491 still blurred)
    var small=function(u){ if(!u) return Promise.resolve(true);
      return fetch(u,{cache:"no-store"}).then(function(r){ return r.ok ? r.blob() : null }).then(function(bl){ if(!bl) return true; if(bl.size<8000) return true;
        return createImageBitmap(bl).then(function(im){ var t=im.width<400 && im.height<400; try{ im.close() }catch(e){} return t }) }).catch(function(){ return false }) };
    for(var i=0;i<rows.length && tried<40;i++){
      var r=rows[i]; if(!r||!r.url) continue;
      if(r.thumb_url && !/-poster\.jpg(\?|$)/.test(r.thumb_url)) continue;   // a listing photo chosen as poster: the owner's choice
      if(r.thumb_url && /-vf-poster\.jpg(\?|$)/.test(r.thumb_url)) continue;   // already the video's sharpest frame (made here)
      if(!(await small(r.thumb_url))) continue;
      tried++;
      var v=document.createElement("video"); v.crossOrigin="anonymous"; v.muted=true; v.preload="auto"; v.playsInline=true; v.src=r.url;
      var ok=await new Promise(function(res){ var to=setTimeout(function(){ res(false) },30000); v.onloadedmetadata=function(){ clearTimeout(to); res(true) }; v.onerror=function(){ clearTimeout(to); res(false) } });
      if(!ok){ v.removeAttribute("src"); continue }
      var f=await videoSharpFrame(v,1280); v.removeAttribute("src"); try{ v.load() }catch(e){}
      if(!f||!f.blob||f.blob.size<3000) continue;
      var path="photos/listings/"+r.listing_id+"/"+Date.now()+"-"+Math.random().toString(36).slice(2,8)+"-vf-poster.jpg";   // -vf-: made from the video here, never redone
      var up=await storageUpload(path,f.blob,{contentType:"image/jpeg",upsert:false}); if(up&&up.error) continue;
      var url=DB.storage.from("photos").getPublicUrl(path).data.publicUrl;
      var s=await rpc("bk_admin_photo_set_poster",{p_token:ADM.token,p_photo:r.id,p_url:url}); if(s&&s.error) continue;
      if(r.thumb_url && /-poster\.jpg(\?|$)/.test(r.thumb_url)){ try{ var op=storagePathFromUrl(r.thumb_url); if(op) storageTrash([op]) }catch(e){} }
      fixed++;
    }
  }catch(e){ if(/function .*bk_admin_video_list|does not exist/i.test(String(e&&e.message||e))) try{ localStorage.removeItem("bk_vpfix_at") }catch(x){} }
  finally{ window._vpFixRunning=false; if(fixed) try{ console.info("video posters sharpened: "+fixed) }catch(e){} }
}

// ── «الدعم عبر واتساب» (owner, 2026-12-04) ─────────────────────────────────────────────────────────────────────────
// Non-members who write to Balkoun's WhatsApp go to an employee, who answers from her own WhatsApp through one group per
// client (made by hand: her + «بلكون», linked by «#482»). The owner only watches here: nothing is sent to his mobile.
// Pages: المحادثات (read-only threads + transfer / take / close) · الموظفون (add, edit, stop) · الإعدادات (distribution,
// hidden numbers, texts, incidents, the number's health, plan B: sign-up codes waiting).
var SUP_T={
  sec:["الدعم","Support","Support"], inbox:["المحادثات","Conversations","Gespräche"], team:["الموظفون","Team","Team"], cfg:["الإعدادات","Settings","Einstellungen"],
  on:["يعمل","On","An"], off:["متوقف","Off","Aus"], sysOff:["نظام الدعم متوقف: كل الأرقام غير المسجّلة تذهب للبوت كما اليوم.","Support is off: unregistered numbers go to the bot as today.","Support ist aus."],
  m_rr:["بالتناوب","Round robin","Reihum"], m_manual:["يدوي (أنا أختار)","Manual (I choose)","Manuell"], m_province:["حسب المحافظة","By province","Nach Provinz"],
  f_all:["الكل","All","Alle"], f_queue:["بانتظار التوزيع","Waiting","Wartend"], f_open:["مفتوحة","Open","Offen"], f_held:["موقوفة","Held","Gehalten"], f_closed:["منتهية","Closed","Beendet"],
  st_province:["يختار المحافظة","Choosing province","Wählt Provinz"], st_queue:["بانتظار التوزيع","Waiting","Wartend"], st_open:["مفتوحة","Open","Offen"], st_held:["موقوفة","Held","Gehalten"], st_closed:["منتهية","Closed","Beendet"],
  allAgents:["كل الموظفين","All employees","Alle"], q:["ابحث بالاسم أو الرقم أو الرمز…","Search name, number or code…","Suchen…"],
  none:["لا توجد محادثات بعد.","No conversations yet.","Noch keine Gespräche."], pick:["اختر محادثة من القائمة","Pick a conversation","Gespräch wählen"],
  readOnly:["للقراءة فقط — الرد يكون من واتساب الموظف داخل مجموعة العميل.","Read only — replies are written in the employee's WhatsApp group.","Nur lesen."],
  noGroup:["لم تُنشأ المجموعة بعد","No group yet","Noch keine Gruppe"], linked:["مجموعة مربوطة","Group linked","Gruppe verbunden"],
  unanswered:["بلا رد","unanswered","unbeantwortet"], client:["العميل","Client","Kunde"], sys:["النظام","System","System"],
  transfer:["تحويل إلى…","Transfer to…","Übertragen an…"], withHist:["مع الرسائل القديمة","With the old messages","Mit Verlauf"], doTransfer:["حوّل","Transfer","Übertragen"],
  take:["استلمها أنا","I'll take it","Ich übernehme"], close:["إنهاء المحادثة","Close","Beenden"], closed:["أُنهيت المحادثة","Closed","Beendet"],
  takeAsk:["تصل رسائل هذا العميل إلى رقمك الشخصي على واتساب، وترد عليه بالسحب أو بمجموعة تنشئها أنت. متابعة؟","This client's messages will reach your own WhatsApp. Continue?","Weiter?"],
  noOwner:["أضف رقمك في «الموظفون» كمالك أولاً.","Add your number as the owner in «Team» first.","Zuerst die eigene Nummer als Inhaber eintragen."],
  transferred:["تم التحويل وأُبلغ الموظف","Transferred; the employee was told","Übertragen"], showImg:["عرض الصورة","Show photo","Foto zeigen"],
  k_image:["📷 صورة","📷 Photo","📷 Foto"], k_video:["🎬 فيديو","🎬 Video","🎬 Video"], k_audio:["🎤 رسالة صوتية","🎤 Voice note","🎤 Sprachnachricht"], k_file:["📎 ملف","📎 File","📎 Datei"], k_location:["📍 موقع","📍 Location","📍 Standort"],
  ev_assign:["وُزّع على {a}","Assigned to {a}","An {a}"], ev_transfer:["حُوّل إلى {a}","Transferred to {a}","An {a} übertragen"], ev_take:["استلمه {a}","Taken by {a}","Übernommen von {a}"],
  ev_link_group:["{a} ربطت المجموعة","{a} linked the group","{a} hat die Gruppe verbunden"], ev_closed:["أُنهيت","Closed","Beendet"], ev_new_client:["عميل جديد","New client","Neuer Kunde"],
  ev_extra_member:["شخص إضافي في المجموعة","Extra person in the group","Weitere Person"], ev_stopped_writes:["كتب موظف متوقف (لم تصل)","A stopped employee wrote (not delivered)","Gestoppt"],
  ev_relay_failed:["تعذّر النقل","Delivery failed","Fehlgeschlagen"], ev_foreign_msg:["محاولة ربط عميل ليس لها","Tried to link another's client","Fremder Kunde"], ev_unknown_group:["رمز من رقم غير موظف","Code from a non-employee","Unbekannt"], ev_unknown_sender:["رسالة في مجموعة من مُرسل لم يُعرف (لم تصل للعميل)","Group message from an unknown sender (not delivered)","Unbekannter Absender"],
  // team
  add:["+ إضافة موظف","+ Add employee","+ Mitarbeiter"], name:["الاسم","Name","Name"], shown:["الاسم الذي يراه العميل (اختياري)","Name the client sees (optional)","Angezeigter Name"],
  shownH:["يظهر في «… سيكون معك قريباً». اتركه فارغاً لاستعمال الاسم.","Shown in «… will be with you shortly».","—"],
  phone:["رقم واتساب الموظف (مع رمز الدولة)","Employee's WhatsApp (with country code)","WhatsApp-Nummer"], provs:["المحافظات المسؤول عنها","Provinces","Provinzen"],
  provsH:["تُستعمل في التوزيع «حسب المحافظة». بلا محافظات = يأخذ من التناوب فقط.","Used by «by province».","—"],
  owner:["هذا رقمي أنا (المالك) — خارج التوزيع، أستلم عند الحاجة","This is my own number (owner) — outside the rotation","Meine Nummer (Inhaber)"],
  gender:["موظف أو موظفة؟","Man or woman?","Mann oder Frau?"], g_m:["موظف","Man","Mann"], g_f:["موظفة","Woman","Frau"],
  genderH:["رسائل الواتساب للموظف تُكتب على حسبه: «اكتب» أو «اكتبي».","WhatsApp notes to them follow it.","—"],
  genderNeed:["اختر «موظف» أو «موظفة».","Choose man or woman.","Bitte wählen."],
  alertsL:["تنبيهات لرقمي","Alerts to my phone","Hinweise an mich"],
  alertsH:["رسائل على واتسابك فقط للمهم: زبون بلا رد، أو شكوى. لا شيء غير ذلك.","WhatsApp to you only for what matters: an unanswered client or a complaint.","Nur Wichtiges."],
  alertPh:["رقمي للتنبيهات (مع رمز الدولة)","My number for alerts (with country code)","Meine Nummer"],
  alertOnL:["نبّهني إذا زبون ما ردّ عليه أحد","Tell me when no one answers a client","Hinweis bei unbeantwortetem Kunden"],
  alertOnH:["رسالة واحدة لكل زبون، إذا مرّ الوقت المحدد ولم يردّ عليه أي موظف (أو لم يستلمه أحد).","One message per client once the time passes with no answer.","—"],
  alertMinL:["بعد كم دقيقة؟","After how many minutes?","Nach wie vielen Minuten?"],
  alertAgainL:["ذكّرني مرة ثانية بعد ساعة إذا بقي بلا رد","Remind me once more an hour later","Nach einer Stunde erneut"],
  complaintL:["نبّهني فوراً إذا كتب زبون شكوى","Tell me at once about a complaint","Sofort bei Beschwerde"],
  complaintH:["الكلمات: شكوى، نصب، احتيال، ما حدا رد، المدير، الإدارة. مرة في الساعة لكل زبون على الأكثر.","Words: complaint, scam, fraud, nobody answered, manager. At most once an hour per client.","—"],
  alertSave:["حفظ الرقم","Save number","Speichern"], alertNoPh:["اكتب رقمك أولاً حتى تصلك التنبيهات.","Add your number first.","Erst Nummer."],
  del:["حذف","Delete","Löschen"], delAsk:["حذف {n} من الموظفين نهائياً؟ محادثاته القديمة تبقى محفوظة باسمه، ولا يصله شيء بعد اليوم.","Delete {n} for good? Their old chats stay saved under their name; nothing reaches them any more.","{n} löschen? Alte Chats bleiben."],
  delHas:["عند {n} {c} عملاء. انقلهم لموظف آخر قبل الحذف حتى لا يضيع أحد.\nنوقفه الآن ويظهر لك فوق خيار «حوّلهم كلهم إلى…»؟","{n} has {c} clients. Move them to another employee before deleting.\nStop them now and show «Move them all to…»?","{n} hat {c} Kunden. Erst übertragen."],
  delHasStopped:["عند {n} {c} عملاء. انقلهم أولاً من الشريط الأصفر فوق «حوّلهم كلهم إلى…»، ثم احذفه.","{n} has {c} clients. Move them first with «Move them all to…» above, then delete.","{n} hat {c} Kunden. Erst übertragen."],
  deletedT:["حُذف {n}","{n} deleted","{n} gelöscht"], delNoT:["لا يمكن الحذف الآن","Can't delete yet","Noch nicht löschbar"], okGot:["حسناً","OK","OK"], goneTag:["محذوف","deleted","gelöscht"],
  phoneTaken:["هذا الرقم مستعمل لموظف آخر.","This number is already used by another employee.","Nummer schon vergeben."],
  save:["حفظ","Save","Speichern"], cancel:["إلغاء","Cancel","Abbrechen"], edit:["تعديل","Edit","Bearbeiten"], saved:["حُفظ","Saved","Gespeichert"],
  receiving:["يستقبل","Receiving","Empfängt"], released:["عاد إليه {c} من عملائه","{c} of their clients are back with them","{c} Kunden zurück"], stopped:["متوقف","Stopped","Gestoppt"], ownerTag:["المالك","Owner","Inhaber"],
  openN:["مفتوحة","open","offen"], heldN:["موقوفة","held","gehalten"], monthN:["هذا الشهر","this month","diesen Monat"],
  stopAsk:["إيقاف {n}؟ من هذه اللحظة لا يصله أي شيء من العملاء، وعملاؤه ينتظرون حتى تحوّلهم.","Stop {n}? Nothing reaches them from now; their clients wait for you.","Stoppen?"],
  heldBanner:["عند {n} {c} عملاء موقوفون بانتظار قرارك","{n} has {c} held clients waiting for you","{n}: {c} wartend"], moveAll:["حوّلهم كلهم إلى…","Move them all to…","Alle übertragen an…"],
  moved:["حُوّل {c} عملاء","{c} clients moved","{c} übertragen"], noTeam:["لا يوجد موظفون بعد. أضف أول موظف.","No employees yet.","Noch kein Team."],
  badPhone:["رقم غير صحيح — اكتبه مع رمز الدولة، مثل 963933123456","Wrong number — with country code","Falsche Nummer"],
  // settings
  sysL:["تشغيل نظام الدعم","Support system on","Support an"], sysH:["عند التشغيل: الأرقام غير المسجّلة تذهب للموظفين. الأعضاء والمكاتب يبقون مع البوت كما اليوم. رموز التحقق لا تتأثر.","When on, unregistered numbers go to the team. Members stay with the bot. Codes are not affected.","—"],
  modeL:["طريقة توزيع العملاء","How clients are shared","Verteilung"], modeH_rr:["كل عميل جديد يذهب للموظف التالي بالدور.","Each new client goes to the next employee.","—"],
  modeH_manual:["العميل ينتظر في «بانتظار التوزيع» حتى تختار له موظفاً.","Clients wait until you pick an employee.","—"], modeH_province:["يُسأل العميل عن محافظته ويذهب لموظفها، وإن لم يوجد فبالتناوب.","The client is asked their province; fallback is round robin.","—"],
  hideL:["إخفاء أرقام العملاء عن الموظفين","Hide clients' numbers from employees","Nummern verbergen"], hideH:["الموظف يرى الاسم والرمز فقط (#482).","Employees see name and code only.","—"],
  textsL:["رسائل النظام للعميل","System messages to the client","Texte"], t_ask:["سؤال المحافظة (تُضاف القائمة المرقّمة تحته تلقائياً)","Province question (the numbered list is added below)","Provinzfrage"],
  t_soon:["عند التوزيع ({name} = اسم الموظف، {سيرد} = «سيردّ» أو «ستردّ» حسب الموظف). قبلها: «أهلاً وسهلاً بك في بلكون 🌿»، أو «شكراً لك 👍» بعد اختيار المحافظة","When assigned ({name} = employee, {سيرد} = he/she will reply)","Zugewiesen"], t_queue:["بانتظار التوزيع","While waiting","Wartend"], t_wait:["موظفه متوقف","Their employee is stopped","Gestoppt"],
  preview:["معاينة ما يصل للعميل","Preview","Vorschau"], incL:["سجل الحوادث","Incidents","Vorfälle"], incNone:["لا حوادث.","None.","Keine."],
  incH:["أشخاص أُضيفوا للمجموعات، كتابة موظف متوقف، رسائل لم تُنقل. العميل لا يرى أي رسالة منهم.","Extra people in groups, stopped employees writing, failed deliveries.","—"],
  numL:["حالة رقم بلكون على واتساب","Balkoun's WhatsApp number","Nummernstatus"], numOk:["متصل ويعمل","Connected","Verbunden"], numDown:["منقطع","Down","Getrennt"],
  numSince:["منذ","since","seit"], numTg:["عند الانقطاع يصلك تنبيه على تيليغرام فوراً (مع البريد).","If it drops you get a Telegram alert at once (and an email).","Telegram-Hinweis bei Ausfall."],
  verBtn:["فحص نسخة الخادم","Check the server version","Version prüfen"], ver:["النسخة","Version","Version"], engine:["المحرّك","Engine","Engine"],
  verMedia:["إرسال الصور والفيديو والصوت متاح مجاناً من نسخة 2026.6.1.","Sending photos, video and voice is free from 2026.6.1.","—"],
  planL:["الخطة البديلة: رموز التحقق المعلّقة","Plan B: sign-up codes waiting","Plan B: wartende Codes"],
  planH:["إن انقطع الرقم: ابحث عن رقم المشترك هنا واضغط «أرسل من واتسابي» — يفتح واتسابك الشخصي برسالة جاهزة فيها الرمز.","If the number is down, send the code from your own WhatsApp with one tap.","—"],
  planNone:["لا رموز معلّقة الآن.","No codes waiting.","Keine."], sendMine:["أرسل من واتسابي","Send from my WhatsApp","Von meinem WhatsApp"],
  codeMsg:["رمز التحقق في بلكون: {c}","Your Balkoun code: {c}","Balkoun-Code: {c}"], p_signup:["تسجيل","Sign-up","Registrierung"], p_reset:["استرجاع","Recovery","Wiederherstellung"],
  howL:["كيف يعمل عند الموظف","How it works for the employee","So funktioniert es"],
  how1:["يصلها من «بلكون»: «🆕 عميل جديد #482 · الاسم».","She gets «🆕 New client #482» from Balkoun.","—"],
  how2:["ترد بإحدى طريقتين: تسحب رسالة العميل في محادثتها مع «بلكون» وترد عليها، أو تنشئ هي مجموعة واتساب فيها رقم «بلكون» فقط وتكتب فيها: #482 (البوت لا ينشئ مجموعات أبداً).","She answers either by swiping (replying to) the client's message in her own chat with Balkoun, or in a group she makes herself with only «Balkoun», writing #482 in it. The bot never creates groups.","—"],
  how3:["كل ما يرسله العميل (نص، صور، فيديو، صوت) يصلها، وكل ما ترد به يصل للعميل من رقم بلكون، ورقمها لا يظهر له.","Everything flows both ways through the Balkoun number; her own number stays hidden.","—"],
  how4:["للإنهاء تكتب #انهاء (بالسحب أو في المجموعة). إن كتب العميل بعدها يصل كمحادثة جديدة برمز جديد.","To close she writes #انهاء (swiped or in the group). If the client writes later it arrives as a new conversation with a new code.","—"],
  errBig:["الملف أكبر من 45 ميغا فلم يُنسخ؛ أُبلغت الموظفة.","File over 45 MB, not copied; the employee was told.","Datei über 45 MB."], errNet:["تعذّر الوصول لخادم واتساب لحظتها.","The WhatsApp server could not be reached.","Server nicht erreichbar."],
  outRot:["خارج التوزيع","Outside the rotation","Außerhalb"], reload:["تحديث","Refresh","Aktualisieren"], notReady:["نظام الدعم غير مفعّل في قاعدة البيانات بعد.","The support system is not installed in the database yet.","Noch nicht installiert."]
};
function supT(k){ var v=SUP_T[k]; return v?(L==="en"?v[1]:L==="de"?v[2]:v[0]):k }
var SUP_PROV=["دمشق","ريف دمشق","حلب","حمص","حماة","اللاذقية","طرطوس","إدلب","درعا","السويداء","القنيطرة","دير الزور","الرقة","الحسكة","خارج سوريا"];
var SUP_DEF={ask:"أهلاً وسهلاً بك في بلكون 🌿\nلنوصلك بالموظف المسؤول عن منطقتك، من أي محافظة أنت؟ أرسل الرقم فقط:",soon:"معك {name} من فريق بلكون، و{سيرد} عليك بعد قليل.",queue:"أهلاً وسهلاً بك في بلكون 🌿\nوصلتنا رسالتك، وسيردّ عليك أحد أعضاء فريقنا بعد قليل.",wait:"وصلتنا رسالتك 🌿 وسيردّ عليك أحد أعضاء فريقنا بعد قليل."};
if(typeof AICO!=="undefined" && !AICO.chat) AICO.chat='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.8-.9L3 20l1.1-4.6A8.4 8.4 0 0 1 12 3a8.4 8.4 0 0 1 9 8.5z"/><path d="M8 10h8M8 14h5"/></svg>';
function supCfg(){ var c=(ADM.sup&&ADM.sup.cfg)||{}; return {on:c.on===true, mode:c.mode||"rr", hide:c.hide_phones===true,
    alertOn:c.alert_on===true, alertMin:Math.min(240,Math.max(5,Math.round(+c.alert_min||15))), alertAgain:c.alert_again===true, complaintOn:c.complaint_on!==false,
    alertPhone:String(c.alert_phone||"").replace(/\D/g,"") || String(SX("intake_contact_phone","")||"").replace(/\D/g,""), alertPhoneSaved:!!c.alert_phone, provinces:(c.provinces&&c.provinces.length)?c.provinces:SUP_PROV, texts:Object.assign({},SUP_DEF,c.texts||{})} }
function supDelNo(nm,c){ return admConfirm({title:supT("delNoT"), html:escOnce(supT("delHasStopped").replace("{n}",nm).replace("{c}",c)), alone:true, ok:supT("okGot")}) }   // a window that stays until «حسناً», not a toast
function supAgent(id){ var a=((ADM.sup&&ADM.sup.agents)||[]).filter(function(a){ return a.id===id })[0]; if(a) return a;
  var g=((ADM.sup&&ADM.sup.gone)||[]).filter(function(a){ return a.id===id })[0];   // deleted (2026-12-05): kept for the name in old chats
  return g?{id:g.id,name:g.name+" ("+supT("goneTag")+")",active:false,deleted:true,provinces:[]}:null }
function supAgName(a){ return a?unesc(a.name):"—" }
function supCss(){ if(document.getElementById("supCss")) return; var st=document.createElement("style"); st.id="supCss";
  st.textContent=".sup-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}.sup-bar .sp{flex:1}"+
  ".sup-chips{display:flex;flex-wrap:wrap;gap:6px}.sup-chips button{border:1px solid var(--line);background:var(--card);border-radius:999px;padding:5px 12px;font:inherit;font-size:13px;cursor:pointer;color:var(--ink)}"+
  ".sup-chips button.on{background:var(--navy);border-color:var(--navy);color:#fff}.sup-chips .n{opacity:.7;margin-inline-start:4px;font-size:12px}"+
  ".sup-code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;background:rgba(196,136,31,.12);color:#8a5d10;border-radius:6px;padding:1px 6px;direction:ltr;unicode-bidi:isolate}"+
  ".sup-act{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 12px;border-top:1px solid var(--line);background:var(--page)}.sup-act select{max-width:180px}"+
  ".sup-ro{font-size:12.5px;color:var(--muted);padding:8px 12px;background:rgba(20,33,61,.04);border-bottom:1px solid var(--line)}"+
  ".sup-ev{align-self:center;font-size:12px;color:var(--muted);background:var(--page);border:1px dashed var(--line);border-radius:999px;padding:3px 10px;margin:4px auto}"+
  ".ikc-msg.ikc-sys{align-self:center;background:transparent;border:1px solid var(--line);color:var(--muted);font-size:13px}"+
  ".sup-team{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}.sup-ag{border:1px solid var(--line);border-radius:12px;background:var(--card);padding:14px;display:flex;flex-direction:column;gap:8px}"+
  ".sup-ag.off{opacity:.72}.sup-ag-h{display:flex;align-items:center;gap:8px}.sup-ag-h b{font-size:15.5px}.sup-ag-h .xswitch{margin-inline-start:auto}"+
  ".sup-pv{display:flex;flex-wrap:wrap;gap:4px}.sup-pv span{font-size:12px;border-radius:999px;background:rgba(20,33,61,.07);padding:2px 8px}"+
  ".sup-nums{display:flex;gap:14px;font-size:13px;color:var(--muted)}.sup-nums b{color:var(--ink);font-size:15px;margin-inline-end:3px}"+
  ".sup-ag-b{display:flex;gap:8px;flex-wrap:wrap}"+
  ".sup-held{display:flex;flex-wrap:wrap;gap:8px;align-items:center;border:1px solid #e9c46a;background:#fff8e6;color:#6b4b00;border-radius:10px;padding:10px 12px;margin-bottom:12px}"+
  ".sup-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:900px){.sup-grid{grid-template-columns:1fr}}"+
  ".sup-prev{white-space:pre-wrap;background:#e7f7ec;border-radius:10px;padding:10px 12px;font-size:13.5px;line-height:1.6;border:1px solid #cfe9d6;color:#123}"+
  ".sup-inc{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-bottom:1px solid var(--line);font-size:13.5px}.sup-inc:last-child{border-bottom:0}.sup-inc .w{color:var(--muted);font-size:12px;white-space:nowrap;margin-inline-start:auto}"+
  ".sup-code-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:9px 0;border-bottom:1px solid var(--line)}.sup-code-row:last-child{border-bottom:0}.sup-otp{font:600 18px ui-monospace,Menlo,Consolas,monospace;letter-spacing:3px;direction:ltr}"+
  ".sup-how{margin:0;padding-inline-start:20px;display:grid;gap:6px;font-size:13.5px;line-height:1.6}"+
  ".sup-seg{display:inline-flex;flex-wrap:wrap;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--card)}.sup-seg button{border:0;background:transparent;font:inherit;font-size:13.5px;padding:8px 14px;cursor:pointer;color:var(--ink)}"+
  ".sup-seg button+button{border-inline-start:1px solid var(--line)}.sup-seg button.on{background:#14213D;color:#fff;font-weight:600}.sup-seg button:disabled{cursor:default;opacity:.7}"+
  "html.adm-dark .sup-seg button.on,html.adm-dark .sup-chips button.on{background:#C4881F;border-color:#C4881F;color:#14213D}"+
  "html.adm-dark .sup-held{background:#3a2f12;color:#f3d48a;border-color:#6b5520}html.adm-dark .sup-prev{background:#173126;color:#d7f2e0;border-color:#24503a}html.adm-dark .sup-code{color:#f0c46c}";
  document.head.appendChild(st) }
function supLoad(force){ if(ADM._supBusy) return; if((ADM.sup||ADM._supErr)&&!force&&Date.now()-(ADM._supAt||0)<20000) return; ADM._supBusy=true;
  rpc("bk_admin_support",{p_token:ADM.token}).then(function(r){ ADM.sup=r||{}; ADM._supAt=Date.now(); ADM._supErr=null; ADM._supBusy=false; render() })
    .catch(function(e){ ADM._supErr=String(e&&e.message||e); ADM._supBusy=false; ADM._supAt=Date.now(); render() }) }
function supErr(e){ e=unesc(String(e||"")); return /too_big/.test(e)?supT("errBig"):/waha 4|waha 5|network/.test(e)?supT("errNet"):'<span class="ltr">'+escOnce(e.slice(0,80))+'</span>' }
function supWhen(ts){ if(!ts) return ""; var d=new Date(ts), now=new Date(); var hm=("0"+d.getHours()).slice(-2)+":"+("0"+d.getMinutes()).slice(-2);
  return d.toDateString()===now.toDateString()?hm:d.toLocaleDateString(L==="ar"?"ar-SY":L,{day:"numeric",month:"short"})+" "+hm }
function supPhone(p){ return '<span class="ltr" dir="ltr">+'+escOnce(String(p||""))+'</span>' }
function supNotReady(){ return '<div class="blk"><div class="in"><div class="adashempty">'+supT("notReady")+'<br><small class="hintx ltr">'+escOnce(ADM._supErr||"")+'</small></div></div></div>' }
function supStatusBar(){ var c=supCfg(), ws=SX("intake_waha_state",null)||{};
  return '<div class="sup-bar"><span class="st st-'+(c.on?'live':'removed')+'">'+supT("sec")+': '+supT(c.on?"on":"off")+'</span>'+
    '<span class="st st-published">'+supT("m_"+c.mode)+'</span>'+(c.hide?'<span class="st st-pending">'+supT("hideL")+'</span>':'')+
    '<span class="st st-'+(ws.ok===false?'removed':'live')+'">📱 '+supT(ws.ok===false?"numDown":"numOk")+'</span><span class="sp"></span>'+
    '<button type="button" class="ab" data-supreload>↻ '+supT("reload")+'</button></div>'+(c.on?'':'<div class="hintx" style="margin:-4px 0 12px">'+supT("sysOff")+'</div>') }

// ── المحادثات ──
function supInboxBody(){ supCss(); supLoad(false);
  if(!ADM.sup&&ADM._supErr) return supNotReady(); if(!ADM.sup) return '<div class="hintx">'+t("loading")+'</div>';
  var S=ADM.sup, F=ADM.supF||"all", AG=ADM.supAg||"", Q=String(ADM.supQ||"").toLowerCase(), C=S.clients||[];
  var cnt=function(f){ return C.filter(function(c){ return f==="all"?c.status!=="closed":f==="queue"?(c.status==="queue"||c.status==="province"):c.status===f }).length };
  var chips='<div class="sup-chips">'+["all","queue","open","held","closed"].map(function(f){ return '<button type="button" class="'+(F===f?'on':'')+'" data-supf="'+f+'">'+supT("f_"+f)+'<span class="n">'+cnt(f)+'</span></button>' }).join("")+'</div>';
  var agSel='<select id="supAgSel"><option value="">'+supT("allAgents")+'</option>'+(S.agents||[]).map(function(a){ return '<option value="'+a.id+'"'+(String(a.id)===String(AG)?' selected':'')+'>'+escOnce(a.name)+(a.is_owner?' ('+supT("ownerTag")+')':'')+'</option>' }).join("")+'</select>';
  var list=C.filter(function(c){ if(F==="all"&&c.status==="closed") return false; if(F==="queue"&&c.status!=="queue"&&c.status!=="province") return false; if(F!=="all"&&F!=="queue"&&c.status!==F) return false;
    if(AG&&String(c.agent_id)!==String(AG)) return false; if(Q&&((c.name||"")+" "+c.phone+" "+c.code).toLowerCase().indexOf(Q)<0) return false; return true });
  var rows=list.length?list.map(function(c){ var a=supAgent(c.agent_id);
    return '<button type="button" class="ikc-row'+(c.id===ADM.supSel?' on':'')+'" data-supc="'+c.id+'"><span class="ikc-top"><b><bdi>'+escOnce(c.name||("+"+c.phone))+'</bdi> <span class="sup-code">#'+escOnce(c.code)+'</span></b><span class="ltr hintx">'+supWhen(c.last_at||c.created_at)+'</span></span>'+
      '<span class="ikc-mid"><span class="ikc-last">'+(c.last_dir==="out"?'↩ ':'')+(c.last_kind&&c.last_kind!=="text"?supT("k_"+c.last_kind)+' ':'')+escOnce(c.last_body||"")+'</span>'+(c.unanswered&&c.status==="open"?'<span class="abadge2" title="'+supT("unanswered")+'">'+c.unanswered+'</span>':'')+'</span>'+
      '<span class="ikc-who"><span class="st st-'+({open:"live",held:"pending",queue:"pending",province:"pending",closed:"expired"}[c.status]||"pending")+'">'+supT("st_"+c.status)+'</span> '+(a?'<span class="hintx">'+escOnce(a.name)+'</span>':'')+(c.province?' <span class="hintx">· '+escOnce(c.province)+'</span>':'')+'</span></button>' }).join("")
    :'<div class="hintx" style="padding:14px">'+supT("none")+'</div>';
  return supStatusBar()+'<div class="sup-bar">'+chips+'<span class="sp"></span>'+agSel+'</div>'+
    '<div class="blk"><div class="in ikchat'+(ADM.supSel?' has-sel':'')+'"><div class="ikc-list"><input id="supQ" placeholder="'+escOnce(supT("q"))+'" value="'+escOnce(ADM.supQ||"")+'" data-allow-autofill><div>'+rows+'</div></div>'+
    '<div class="ikc-thread" id="supThread">'+supThreadHtml()+'</div></div></div>' }
function supThreadHtml(){ var id=ADM.supSel; if(!id) return '<div class="adashempty">'+supT("pick")+'</div>';
  var c=((ADM.sup&&ADM.sup.clients)||[]).filter(function(x){ return x.id===id })[0]; if(!c) return '<div class="adashempty">'+supT("pick")+'</div>';
  var T=(ADM.supTh||{})[id], a=supAgent(c.agent_id), cfg=supCfg();
  var head='<div class="ikc-head"><button type="button" class="ab ikc-back" data-supback aria-label="back">'+(L==="ar"?"→":"←")+'</button><b><bdi>'+escOnce(c.name||"")+'</bdi></b> <span class="sup-code">#'+escOnce(c.code)+'</span>'+supPhone(c.phone)+
    '<span class="st st-'+({open:"live",closed:"expired"}[c.status]||"pending")+'">'+supT("st_"+c.status)+'</span>'+(c.province?'<span class="hintx">📍 '+escOnce(c.province)+'</span>':'')+
    '<span class="hintx" style="margin-inline-start:auto">'+(a?'👤 '+escOnce(a.name)+' · ':'')+(c.linked?'✅ '+supT("linked"):'⏳ '+supT("noGroup"))+'</span></div><div class="sup-ro">'+supT("readOnly")+'</div>';
  var body;
  if(!T) body='<div class="hintx" style="padding:14px">'+t("loading")+'</div>';
  else if(T.error) body='<div class="hintx" style="padding:14px;color:var(--danger)">'+escOnce(T.error)+'</div>';
  else { var items=(T.messages||[]).map(function(m){ return {at:m.created_at,m:m} }).concat((T.events||[]).filter(function(e){ return ["assign","transfer","take","link_group","closed","extra_member","stopped_writes","relay_failed"].indexOf(e.kind)>-1 }).map(function(e){ return {at:e.created_at,e:e} }))
      .sort(function(x,y){ return x.at<y.at?-1:1 });
    body='<div class="ikc-msgs" id="supMsgs">'+(items.map(function(it){
      if(it.e){ var e=it.e; return '<div class="sup-ev">'+supT("ev_"+e.kind).replace("{a}",escOnce(e.agent_name||""))+' · <span class="ltr">'+supWhen(e.created_at)+'</span></div>' }
      var m=it.m, cls=m.dir==="in"?"them":m.dir==="out"?"owner":"sys", who=m.dir==="in"?"":m.dir==="out"?escOnce(m.agent_name||""):supT("sys");
      var media=m.kind==="text"?"":m.kind==="image"?((ADM.supImg||{})[m.id]?'<img class="ikc-img" src="'+ADM.supImg[m.id]+'" alt="">':'<button type="button" class="ab" data-supimg="'+m.id+'">'+supT("k_image")+' · '+supT("showImg")+'</button>'):'<div>'+supT("k_"+m.kind)+'</div>';
      var txt=m.body&&!(m.kind==="location"&&/^📍/.test(m.body))?'<div class="ikc-txt">'+escOnce(m.body).replace(/\n/g,"<br>")+'</div>':(m.kind==="location"&&m.body?'<a class="elink" target="_blank" rel="noopener" href="'+escOnce(m.body.replace(/^📍\s*/,""))+'">'+supT("k_location")+'</a>':'');
      return '<div class="ikc-msg ikc-'+cls+'">'+(who?'<small>'+who+'</small>':'')+media+txt+'<small class="ltr">'+supWhen(m.created_at)+(m.dir!=="in"&&m.relayed===false?' ⚠️':'')+'</small></div>' }).join("")||'<div class="hintx">—</div>')+'</div>' }
  var canEdit=can("support.edit"), others=((ADM.sup&&ADM.sup.agents)||[]).filter(function(x){ return x.active&&x.id!==c.agent_id&&!x.is_owner });
  var act=canEdit?'<div class="sup-act"><select id="supTo"><option value="">'+supT("transfer")+'</option>'+others.map(function(x){ return '<option value="'+x.id+'">'+escOnce(x.name)+'</option>' }).join("")+'</select>'+
    '<label class="xcheck"><input type="checkbox" id="supHist" checked><span>'+supT("withHist")+'</span></label><button type="button" class="ab ok" data-suptransfer="'+c.id+'">'+supT("doTransfer")+'</button>'+
    '<span style="flex:1"></span><button type="button" class="ab" data-suptake="'+c.id+'">📥 '+supT("take")+'</button>'+(c.status!=="closed"?'<button type="button" class="ab bad" data-supclose="'+c.id+'">'+supT("close")+'</button>':'')+'</div>':'';
  return head+body+act }

// ── الموظفون ──
function supTeamBody(){ supCss(); supLoad(false);
  if(!ADM.sup&&ADM._supErr) return supNotReady(); if(!ADM.sup) return '<div class="hintx">'+t("loading")+'</div>';
  var A=ADM.sup.agents||[], C=ADM.sup.clients||[], canEdit=can("support.edit"), E=ADM.supEdit;
  var banners=A.filter(function(a){ return !a.active && +a.held_n>0 }).map(function(a){ var act=A.filter(function(x){ return x.active&&x.id!==a.id });
    return '<div class="sup-held">⏸ '+supT("heldBanner").replace("{n}",'<b>'+escOnce(a.name)+'</b>').replace("{c}",'<b>'+a.held_n+'</b>')+'<span style="flex:1"></span>'+
      (canEdit?'<select data-supmovefrom="'+a.id+'"><option value="">'+supT("moveAll")+'</option>'+act.map(function(x){ return '<option value="'+x.id+'">'+escOnce(x.name)+(x.is_owner?' ('+supT("ownerTag")+')':'')+'</option>' }).join("")+'</select>'+
      '<label class="xcheck"><input type="checkbox" id="supMoveHist'+a.id+'" checked><span>'+supT("withHist")+'</span></label>':'')+'</div>' }).join("");
  var form=function(a){ a=a||{}; var pv=(a.provinces||[]).map(unesc);
    return '<div class="blk" style="margin-bottom:14px"><h3>'+(a.id?supT("edit")+' — '+escOnce(a.name):supT("add").replace("+ ",""))+'</h3><div class="in">'+
      '<div class="row"><div class="fl"><label>'+supT("name")+'</label><input id="supNm" value="'+escOnce(a.name||"")+'" maxlength="60" autocomplete="off"></div>'+
      '<div class="fl"><label>'+supT("phone")+'</label><input id="supPh" class="ltr" dir="ltr" inputmode="tel" value="'+escOnce(a.phone?"+"+a.phone:"")+'" placeholder="+963 9XX XXX XXX" autocomplete="off"></div></div>'+
      '<div class="fl"><label>'+supT("shown")+'</label><input id="supSh" value="'+escOnce(a.shown_name||"")+'" maxlength="40" autocomplete="off"><div class="hintx">'+supT("shownH")+'</div></div>'+
      '<div class="fl"><label>'+supT("provs")+'</label><div class="chkgrid">'+supCfg().provinces.map(function(p){ return '<label class="xcheck"><input type="checkbox" class="supPv" value="'+escOnce(p)+'"'+(pv.indexOf(p)>-1?' checked':'')+'><span>'+escOnce(p)+'</span></label>' }).join("")+'</div><div class="hintx">'+supT("provsH")+'</div></div>'+
      '<div class="fl"><label>'+supT("gender")+'</label><div class="sup-seg" id="supGd" style="margin:4px 0 4px">'+["m","f"].map(function(g){ return '<button type="button" data-supgd="'+g+'" class="'+((a.gender||(a.id?"f":""))===g?'on':'')+'" aria-pressed="'+((a.gender||(a.id?"f":""))===g)+'">'+supT("g_"+g)+'</button>' }).join("")+'</div><div class="hintx">'+supT("genderH")+'</div></div>'+
      '<label class="xcheck" style="margin:6px 0 12px"><input type="checkbox" id="supOw"'+(a.is_owner?' checked':'')+'><span>'+supT("owner")+'</span></label>'+
      '<div style="display:flex;gap:8px;align-items:center"><button type="button" class="ab ok" data-supsave="'+(a.id||"")+'">'+supT("save")+'</button><button type="button" class="ab" data-supcancel>'+supT("cancel")+'</button><span class="xmsg" id="supMsg"></span></div></div></div>' };
  var top=canEdit?(E?form(E==="new"?null:supAgent(E)):'<div style="margin-bottom:14px"><button type="button" class="ab ok" data-supadd>'+supT("add")+'</button></div>'):'';
  var cards=A.length?'<div class="sup-team">'+A.map(function(a){
    return '<div class="sup-ag'+(a.active?'':' off')+'"><div class="sup-ag-h"><b><bdi>'+escOnce(a.name)+'</bdi></b><span class="hintx">'+supT("g_"+(a.gender==="m"?"m":"f"))+'</span>'+(a.is_owner?'<span class="st st-published">'+supT("ownerTag")+'</span>':'')+
      '<span class="st st-'+(a.active?'live':'removed')+'">'+supT(a.active?"receiving":"stopped")+'</span>'+
      (canEdit?'<label class="xswitch" title="'+escOnce(supT(a.active?"receiving":"stopped"))+'"><input type="checkbox" data-supon="'+a.id+'"'+(a.active?' checked':'')+'><i></i></label>':'')+'</div>'+
      '<div>'+supPhone(a.phone)+(a.shown_name?' <span class="hintx">· «'+escOnce(a.shown_name)+'»</span>':'')+'</div>'+
      '<div class="sup-pv">'+((a.provinces||[]).length?(a.provinces||[]).map(function(p){ return '<span>'+escOnce(p)+'</span>' }).join(""):'<span class="hintx">'+supT(a.is_owner?"outRot":"m_rr")+'</span>')+'</div>'+
      '<div class="sup-nums"><span><b>'+(+a.open_n||0)+'</b>'+supT("openN")+'</span><span><b>'+(+a.held_n||0)+'</b>'+supT("heldN")+'</span><span><b>'+(+a.month_n||0)+'</b>'+supT("monthN")+'</span></div>'+
      (canEdit?'<div class="sup-ag-b"><button type="button" class="ab" data-supedit="'+a.id+'">'+supT("edit")+'</button><button type="button" class="ab bad" data-supdel="'+a.id+'">'+supT("del")+'</button></div>':'')+'</div>' }).join("")+'</div>'
    :'<div class="blk"><div class="in"><div class="adashempty">'+supT("noTeam")+'</div></div></div>';
  return supStatusBar()+banners+top+cards }

// ── الإعدادات ──
function supCfgBody(){ supCss(); supLoad(false);
  if(!ADM.sup&&ADM._supErr) return supNotReady(); if(!ADM.sup) return '<div class="hintx">'+t("loading")+'</div>';
  var c=supCfg(), canEdit=can("support.edit"), dis=canEdit?'':' disabled', ws=SX("intake_waha_state",null)||{}, V=ADM.supVer;
  var sw=function(id,on,lbl,hint){ return '<div style="display:flex;gap:12px;align-items:flex-start;margin-bottom:14px"><label class="xswitch"><input type="checkbox" id="'+id+'"'+(on?' checked':'')+dis+'><i></i></label><div><b>'+lbl+'</b><div class="hintx">'+hint+'</div></div></div>' };
  var main='<div class="blk"><h3>'+supT("sec")+'</h3><div class="in">'+sw("supOn",c.on,supT("sysL"),supT("sysH"))+
    '<b>'+supT("modeL")+'</b><div class="sup-seg" id="supMode" style="margin:8px 0 6px">'+["rr","manual","province"].map(function(m){ return '<button type="button" data-supmode="'+m+'" class="'+(c.mode===m?'on':'')+'"'+dis+'>'+supT("m_"+m)+'</button>' }).join("")+'</div>'+
    '<div class="hintx" style="margin-bottom:14px">'+supT("modeH_"+c.mode)+'</div>'+sw("supHide",c.hide,supT("hideL"),supT("hideH"))+'<span class="xmsg" id="supCfgMsg"></span></div></div>';
  var alerts='<div class="blk"><h3>🔔 '+supT("alertsL")+'</h3><div class="in"><div class="hintx" style="margin-bottom:12px">'+supT("alertsH")+'</div>'+
    '<div class="fl"><label>'+supT("alertPh")+'</label><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="supAlPh" class="ltr" dir="ltr" inputmode="tel" style="flex:1;min-width:0" value="'+escOnce(c.alertPhone?"+"+c.alertPhone:"")+'" placeholder="+1 514 000 0000" autocomplete="off"'+dis+'>'+
    (canEdit?'<button type="button" class="ab ok" data-supalph>'+supT("alertSave")+'</button>':'')+'</div>'+(!c.alertPhoneSaved&&c.alertPhone?'<div class="hintx">'+supT("alertNoPh")+'</div>':'')+'</div>'+
    sw("supAlOn",c.alertOn,supT("alertOnL"),supT("alertOnH"))+
    '<div class="fl" style="margin:-4px 0 14px;padding-inline-start:48px"><label for="supAlMin">'+supT("alertMinL")+'</label><input id="supAlMin" type="number" min="5" max="240" step="5" inputmode="numeric" style="max-width:120px" value="'+c.alertMin+'"'+dis+(c.alertOn?'':' disabled')+'></div>'+
    '<div style="padding-inline-start:48px">'+sw("supAlAgain",c.alertAgain,supT("alertAgainL"),"").replace('id="supAlAgain"','id="supAlAgain"'+(c.alertOn?'':' disabled'))+'</div>'+
    sw("supCompl",c.complaintOn,supT("complaintL"),supT("complaintH"))+'</div></div>';
  var ta=function(k,rows){ return '<div class="fl"><label>'+supT("t_"+k)+'</label><textarea id="supT_'+k+'" rows="'+rows+'"'+dis+'>'+escOnce(c.texts[k]||"")+'</textarea></div>' };
  var soonX=c.texts.soon.replace(/\{name\}/g,"سارة").replace(/\{سيرد\}/g,"ستردّ");
  var prev=c.mode==="province"?c.texts.ask+"\n"+c.provinces.map(function(p,i){ return (i+1)+". "+p }).join("\n")+"\n\nشكراً لك 👍 "+soonX:"أهلاً وسهلاً بك في بلكون 🌿\n"+soonX;
  var texts='<div class="blk"><h3>'+supT("textsL")+'</h3><div class="in">'+ta("ask",3)+ta("soon",1)+ta("queue",2)+ta("wait",2)+
    (canEdit?'<div style="display:flex;gap:8px;align-items:center;margin-bottom:12px"><button type="button" class="ab ok" data-suptexts>'+supT("save")+'</button><span class="xmsg" id="supTxMsg"></span></div>':'')+
    '<b style="font-size:13px">'+supT("preview")+'</b><div class="sup-prev" style="margin-top:6px">'+escOnce(prev)+'</div></div></div>';
  var how='<div class="blk"><h3>'+supT("howL")+'</h3><div class="in"><ol class="sup-how"><li>'+supT("how1")+'</li><li>'+supT("how2")+'</li><li>'+supT("how3")+'</li><li>'+supT("how4")+'</li></ol></div></div>';
  var num='<div class="blk"><h3>'+supT("numL")+'</h3><div class="in"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="st st-'+(ws.ok===false?'removed':'live')+'">'+supT(ws.ok===false?"numDown":"numOk")+'</span>'+
    (ws.since?'<span class="hintx">'+supT("numSince")+' '+supWhen(ws.since)+'</span>':'')+'<span style="flex:1"></span><button type="button" class="ab" data-supver>'+supT("verBtn")+'</button></div>'+
    (V?'<div class="hintx" style="margin-top:8px">'+(V.error?escOnce(V.error):supT("ver")+': <b class="ltr">'+escOnce((V.version&&V.version.version)||"?")+'</b> · '+supT("engine")+': <b class="ltr">'+escOnce((V.version&&V.version.engine)||V.engine||"?")+'</b>')+'</div>':'')+
    '<div class="hintx" style="margin-top:8px">🔔 '+supT("numTg")+'<br>🎞 '+supT("verMedia")+'</div></div></div>';
  var I=ADM.sup.incidents||[];
  var inc='<div class="blk"><h3>'+supT("incL")+' <span class="hintx">('+I.length+')</span></h3><div class="in"><div class="hintx" style="margin-bottom:8px">'+supT("incH")+'</div>'+(I.length?I.slice(0,30).map(function(e){ var d=e.detail||{};
      return '<div class="sup-inc"><span>⚠️</span><div><b>'+supT("ev_"+e.kind)+'</b>'+(e.code?' <span class="sup-code">#'+escOnce(e.code)+'</span>':'')+(e.agent_name?' · '+escOnce(e.agent_name):'')+
        (d.member?'<div class="hintx">'+supPhone(d.member)+(d.sample?' — «'+escOnce(d.sample)+'»':'')+'</div>':'')+(d.members?'<div class="hintx">'+(d.members||[]).map(supPhone).join(" ، ")+'</div>':'')+(d.error?'<div class="hintx">'+supErr(d.error)+'</div>':'')+'</div><span class="w ltr">'+supWhen(e.created_at)+'</span></div>' }).join(""):'<div class="hintx">'+supT("incNone")+'</div>')+'</div></div>';
  var P=ADM.supCodes, canCodes=can("x.verify");
  var plan=!canCodes?'':'<div class="blk"><h3>'+supT("planL")+'</h3><div class="in"><div class="hintx" style="margin-bottom:8px">'+supT("planH")+'</div>'+
    (P==null?'<div class="hintx">'+t("loading")+'</div>':P.error?'<div class="hintx">'+escOnce(P.error)+'</div>':P.length?P.map(function(x){ var ph=String(x.phone||"").replace(/\D/g,"");
      return '<div class="sup-code-row">'+supPhone(ph)+'<span class="st st-pending">'+supT("p_"+(x.purpose==="reset"?"reset":"signup"))+'</span><span class="sup-otp">'+escOnce(x.code||"")+'</span><span class="hintx">'+supWhen(x.created_at)+'</span><span style="flex:1"></span>'+
        '<a class="ab ok" target="_blank" rel="noopener" href="https://wa.me/'+ph+'?text='+encodeURIComponent(supT("codeMsg").replace("{c}",unesc(x.code||"")))+'">'+supT("sendMine")+'</a></div>' }).join(""):'<div class="hintx">'+supT("planNone")+'</div>')+'</div></div>';
  if(canCodes&&ADM.supCodes===undefined){ ADM.supCodes=null; rpc("bk_admin_pending_codes",{p_token:ADM.token}).then(function(r){ ADM.supCodes=r||[]; render() }).catch(function(e){ ADM.supCodes={error:String(e&&e.message||e)}; render() }) }
  return supStatusBar()+'<div class="sup-grid"><div style="display:grid;gap:14px;align-content:start">'+main+alerts+num+plan+'</div><div style="display:grid;gap:14px;align-content:start">'+texts+how+inc+'</div></div>' }

async function supThreadLoad(id){ try{ var r=await rpc("bk_admin_support_thread",{p_token:ADM.token,p_client:id}); ADM.supTh=ADM.supTh||{}; ADM.supTh[id]=r||{} }catch(e){ ADM.supTh=ADM.supTh||{}; ADM.supTh[id]={error:String(e&&e.message||e)} } if(ADM.supSel===id) render() }
async function supSetCfg(patch,msgId){ try{ var r=await rpc("bk_admin_support_settings",{p_token:ADM.token,p_patch:patch}); ADM.sup.cfg=r||ADM.sup.cfg; admToast(supT("saved")); render() }catch(e){ admToast(e.message||"error","bad") } }
function supWire(){ if(!/^sup_/.test(String(ADM.tab||""))) return;
  $$("[data-supreload]").forEach(function(b){ b.onclick=function(){ ADM.supTh={}; ADM.supCodes=undefined; supLoad(true) } });
  $$("[data-supf]").forEach(function(b){ b.onclick=function(){ ADM.supF=this.dataset.supf; render() } });
  var ag=$("#supAgSel"); if(ag) ag.onchange=function(){ ADM.supAg=this.value; render() };
  var q=$("#supQ"); if(q) q.oninput=function(){ ADM.supQ=this.value; clearTimeout(ADM._supQt); ADM._supQt=setTimeout(function(){ render(); var q2=$("#supQ"); if(q2){ q2.focus(); var n=q2.value.length; try{ q2.setSelectionRange(n,n) }catch(e){} } },250) };
  $$("[data-supc]").forEach(function(b){ b.onclick=function(){ var id=+this.dataset.supc; ADM.supSel=id; render(); supThreadLoad(id) } });
  var bk=$("[data-supback]"); if(bk) bk.onclick=function(){ ADM.supSel=null; render() };
  var mb=$("#supMsgs"); if(mb) mb.scrollTop=mb.scrollHeight;
  $$("[data-supimg]").forEach(function(b){ b.onclick=async function(){ var mid=+this.dataset.supimg; this.disabled=true; this.textContent=t("loading");
    try{ var r=await intakeAdmin("support_media",{client_id:ADM.supSel,msg_id:mid}); ADM.supImg=ADM.supImg||{}; if(!/^image\/(jpeg|png|webp|gif)$/.test(String(r.mime||""))) throw new Error("no_image"); ADM.supImg[mid]="data:"+r.mime+";base64,"+String(r.b64||"").replace(/[^A-Za-z0-9+\/=]/g,""); render() }catch(e){ this.textContent=e.message||"error" } } });
  $$("[data-suptransfer]").forEach(function(b){ b.onclick=async function(){ var to=+(($("#supTo")||{}).value||0); if(!to){ var s=$("#supTo"); if(s) s.focus(); return } var id=+this.dataset.suptransfer; this.disabled=true;
    try{ await intakeAdmin("support_transfer",{client_id:id,agent_id:to,history:!!(($("#supHist")||{}).checked)}); admToast(supT("transferred")); ADM.supTh={}; supLoad(true) }catch(e){ admToast(e.message||"error","bad"); this.disabled=false } } });
  $$("[data-suptake]").forEach(function(b){ b.onclick=async function(){ var id=+this.dataset.suptake; if(!(ADM.sup.agents||[]).some(function(a){ return a.is_owner&&a.active })){ admAlert(supT("noOwner")); return }
    if(!(await admAsk(supT("takeAsk"),{danger:false}))) return; this.disabled=true;
    try{ await intakeAdmin("support_take",{client_id:id}); admToast(supT("transferred")); ADM.supTh={}; supLoad(true) }catch(e){ admToast(e.message||"error","bad"); this.disabled=false } } });
  $$("[data-supclose]").forEach(function(b){ b.onclick=async function(){ var id=+this.dataset.supclose; if(!(await admAsk(supT("close")+"؟"))) return;
    try{ await intakeAdmin("support_close",{client_id:id}); admToast(supT("closed")); ADM.supTh={}; supLoad(true) }catch(e){ admToast(e.message||"error","bad") } } });
  // team
  var ad=$("[data-supadd]"); if(ad) ad.onclick=function(){ ADM.supEdit="new"; render(); var n=$("#supNm"); if(n) n.focus() };
  $$("[data-supedit]").forEach(function(b){ b.onclick=function(){ ADM.supEdit=+this.dataset.supedit; render(); scrollTo(0,0) } });
  $$("[data-supgd]").forEach(function(b){ b.onclick=function(){ $$("[data-supgd]").forEach(function(x){ var on=x===b; x.classList.toggle("on",on); x.setAttribute("aria-pressed",on) }) } });
  var cc=$("[data-supcancel]"); if(cc) cc.onclick=function(){ ADM.supEdit=null; render() };
  $$("[data-supsave]").forEach(function(b){ b.onclick=async function(){ var nm=(($("#supNm")||{}).value||"").trim(), ph=(($("#supPh")||{}).value||"").replace(/[^\d]/g,"").replace(/^00/,""), msg=$("#supMsg");
    if(!nm){ var n=$("#supNm"); if(n) n.focus(); return } if(!/^\d{8,15}$/.test(ph)||/^0/.test(ph)){ if(msg) msg.textContent=supT("badPhone"); var p=$("#supPh"); if(p) p.focus(); return }
    var gd=(($("#supGd .on")||{}).dataset||{}).supgd; if(gd!=="m"&&gd!=="f"){ if(msg) msg.textContent=supT("genderNeed"); var gb=$("[data-supgd]"); if(gb) gb.focus(); return }
    var pv=$$(".supPv").filter(function(x){ return x.checked }).map(function(x){ return x.value });
    this.disabled=true; try{ await rpc("bk_admin_support_agent_save",{p_token:ADM.token,p_agent:{id:this.dataset.supsave||null,name:nm,shown_name:(($("#supSh")||{}).value||"").trim(),phone:ph,provinces:pv,is_owner:!!(($("#supOw")||{}).checked),gender:gd}});
      ADM.supEdit=null; admToast(supT("saved")); supLoad(true) }catch(e){ this.disabled=false; if(msg) msg.textContent=/phone_taken/.test(e.message||"")?supT("phoneTaken"):/bad_phone|phone/.test(e.message||"")?supT("badPhone"):(e.message||"error") } } });
  $$("[data-supon]").forEach(function(x){ x.onchange=async function(){ var id=+this.dataset.supon, on=this.checked, a=supAgent(id);
    if(!on && !(await admAsk(supT("stopAsk").replace("{n}",a?unesc(a.name):"")))){ this.checked=true; return }
    try{ var rr=await rpc("bk_admin_support_agent_active",{p_token:ADM.token,p_id:id,p_on:on}); admToast(supT(on?"receiving":"stopped")+(on&&rr&&+rr.released?" · "+supT("released").replace("{c}",+rr.released):"")); supLoad(true) }catch(e){ this.checked=!on; admToast(e.message||"error","bad") } } });
  $$("[data-supdel]").forEach(function(b){ b.onclick=async function(){ var id=+this.dataset.supdel, a=supAgent(id); if(!a) return; var nm=unesc(a.name), has=(+a.open_n||0)+(+a.held_n||0);
    if(has>0){   // nobody may be left without an employee: move them first
      if(a.active){ if(await admAsk(supT("delHas").replace("{n}",nm).replace("{c}",has),{danger:false})){ try{ await rpc("bk_admin_support_agent_active",{p_token:ADM.token,p_id:id,p_on:false}); admToast(supT("stopped")); supLoad(true) }catch(e){ admToast(e.message||"error","bad") } } }
      else supDelNo(nm,has);
      return }
    if(!(await admAsk(supT("delAsk").replace("{n}",nm),{danger:true,ok:supT("del")}))) return;
    this.disabled=true;
    try{ await rpc("bk_admin_support_agent_delete",{p_token:ADM.token,p_id:id}); if(ADM.supEdit===id) ADM.supEdit=null; admToast(supT("deletedT").replace("{n}",nm)); supLoad(true) }
    catch(e){ this.disabled=false; var m=/has_clients:(\d+)/.exec(e.message||""); if(m) supDelNo(nm,m[1]); else admToast(e.message||"error","bad") } } });
  $$("[data-supmovefrom]").forEach(function(s){ s.onchange=async function(){ var from=+this.dataset.supmovefrom, to=+this.value; if(!to) return; var hist=!!(($("#supMoveHist"+from)||{}).checked);
    var list=(ADM.sup.clients||[]).filter(function(c){ return c.agent_id===from&&c.status==="held" }); this.disabled=true; var n=0;
    for(var i=0;i<list.length;i++){ try{ await intakeAdmin("support_transfer",{client_id:list[i].id,agent_id:to,history:hist}); n++ }catch(e){ admToast(e.message||"error","bad") } }
    admToast(supT("moved").replace("{c}",n)); supLoad(true) } });
  // settings
  var on=$("#supOn"); if(on) on.onchange=function(){ supSetCfg({on:this.checked}) };
  var hd=$("#supHide"); if(hd) hd.onchange=function(){ supSetCfg({hide_phones:this.checked}) };
  var alSave=function(){ var v=(($("#supAlPh")||{}).value||"").replace(/[^\d]/g,"").replace(/^00/,""); if(!/^\d{8,15}$/.test(v)||/^0/.test(v)){ admToast(supT("badPhone"),"bad"); var i=$("#supAlPh"); if(i) i.focus(); return null } return v };
  var aph=$("[data-supalph]"); if(aph) aph.onclick=function(){ var v=alSave(); if(v) supSetCfg({alert_phone:v}) };
  var alo=$("#supAlOn"); if(alo) alo.onchange=function(){ var patch={alert_on:this.checked}; if(this.checked&&!supCfg().alertPhoneSaved){ var v=alSave(); if(!v){ this.checked=false; return } patch.alert_phone=v } supSetCfg(patch) };
  var alm=$("#supAlMin"); if(alm) alm.onchange=function(){ var n=Math.min(240,Math.max(5,Math.round(+this.value||15))); this.value=n; supSetCfg({alert_min:n}) };
  var ala=$("#supAlAgain"); if(ala) ala.onchange=function(){ supSetCfg({alert_again:this.checked}) };
  var cpl=$("#supCompl"); if(cpl) cpl.onchange=function(){ var patch={complaint_on:this.checked}; if(this.checked&&!supCfg().alertPhoneSaved){ var v=alSave(); if(!v){ this.checked=false; return } patch.alert_phone=v } supSetCfg(patch) };
  $$("[data-supmode]").forEach(function(b){ b.onclick=function(){ supSetCfg({mode:this.dataset.supmode}) } });
  var tx=$("[data-suptexts]"); if(tx) tx.onclick=function(){ var o={}; ["ask","soon","queue","wait"].forEach(function(k){ var v=(($("#supT_"+k)||{}).value||"").trim(); if(v) o[k]=v.slice(0,600) });
    if(o.soon&&o.soon.indexOf("{name}")<0) o.soon="{name} "+o.soon; supSetCfg({texts:o}) };
  var vb=$("[data-supver]"); if(vb) vb.onclick=async function(){ this.disabled=true; try{ ADM.supVer=await intakeAdmin("waha_info",{}) }catch(e){ ADM.supVer={error:e.message||"error"} } render() };
}
