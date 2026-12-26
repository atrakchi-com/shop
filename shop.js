/* موقع المتجر — SalesPro Atrakchi. الدفع عند الاستلام فقط. كل نص قادم من الخادم يُعرض بـ textContent. */
(function () {
  "use strict";
  const C = window.SHOP_CONFIG;
  const sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const SLUG = (new URLSearchParams(location.search).get("s") || "").toLowerCase().trim();
  const app = document.getElementById("app");
  const COLS = "id,name,price,category,availability,image_path,icon,featured,unit,qty_step,old_price,descr,stock";
  const STATUS = { new: "تم استلام الطلب", preparing: "قيد التجهيز", out: "خرج للتوصيل", done: "تم التسليم", cancelled: "ملغي" };
  const ERR = {
    RATE_LIMIT: "محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة.", SHOP_NOT_FOUND: "المتجر غير موجود أو غير مفعّل.", SHOP_CLOSED: "المتجر مغلق حالياً.",
    BRANCH_CLOSED: "هذا الفرع مغلق حالياً. اختر فرعاً آخر.", AREA_CLOSED: "التوصيل لهذه المنطقة غير متاح حالياً.", BAD_PHONE: "رقم الهاتف غير صحيح.",
    BAD_ADDRESS: "اكتب عنواناً واضحاً (5 أحرف على الأقل).", BAD_NAME: "الاسم طويل جداً.", BAD_NOTE: "الملاحظة طويلة جداً.", BAD_ITEMS: "السلة فيها بند غير صالح. حدّث الصفحة.",
    BAD_QTY: "كمية غير صالحة في أحد البنود.", QTY_EXCEEDS: "إحدى الكميات أكبر من المتوفر حالياً. راجع السلة.", UNAVAILABLE: "أحد المنتجات لم يعد متوفراً في هذا الفرع. راجع السلة.", MIN_ORDER: "لم تبلغ الحد الأدنى للطلب.",
    CAPTCHA: "تعذّر التحقق الأمني. أعد المحاولة.", SERVER: "حدث خطأ في الخادم. أعد المحاولة بعد قليل.", NOT_FOUND: "لا يوجد طلب بهذه البيانات."
  };

  // ---------- أدوات ----------
  const ls = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* */ } },
    del(k) { try { localStorage.removeItem(k); } catch (_) { /* */ } }
  };
  const SV = (d) => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
  const PIN_SVG = SV('<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.800-7 11-7 11z"/><circle cx="12" cy="10" r="2.500"/>');
  const ALL_SVG = SV('<path d="M4 9l1.500-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6"/>');
  const PHONE_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z"/></svg>';
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") e.className = v; else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "html") e.innerHTML = v; else if (k === "value") e.value = v; else if (k === "checked") e.checked = !!v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) { if (kid === null || kid === undefined || kid === false) continue; e.append(kid.nodeType ? kid : document.createTextNode(String(kid))); }
    return e;
  }
  let shop = null, branches = [], areas = [], cats = [], prods = [], total = 0, loading = false;
  const key = (n) => "proshop-" + n + "-" + SLUG;
  // branchId = null يعني «كل الفروع» (الافتراضي). pickId = الفرع الذي سيوصل الطلب حين يتصفح الزبون كل الفروع
  let branchId = ls.get(key("br2"), null), pickId = null, areaId = ls.get(key("area"), null);
  let cart = ls.get(key("cart"), {});
  const cur = () => (shop && shop.currency) || "ج.م";
  const num = (n) => Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const money = (n) => num(n) + " " + cur();
  const qfmt = (n) => String(Math.round(Number(n) * 1000) / 1000);
  const imgUrl = (p) => p ? C.SUPABASE_URL + "/storage/v1/object/public/pro-shop-img/" + p.split("/").map(encodeURIComponent).join("/") : null;
  const saveCart = () => { ls.set(key("cart"), cart); drawCount(); };
  const cartCount = () => Object.keys(cart).length;
  const sub = () => Object.values(cart).reduce((a, l) => a + Math.round(l.pr * l.q * 100) / 100, 0);
  const branch = () => branches.find((b) => b.id === branchId) || null;
  const openBr = () => branches.filter((b) => b.is_open);
  const allMode = () => !branchId && openBr().length > 1;
  const inOrder = () => /^#\/(cart|checkout)/.test(location.hash);
  const bid = () => branchId || (inOrder() ? pickId : null);
  const oBranch = () => branches.find((b) => b.id === bid()) || null;
  const ALL = "كل الفروع";
  function route() {
    const raw = location.hash.replace(/^#/, "") || "/";
    const [path, qs] = raw.split("?");
    return { parts: path.split("/").filter(Boolean), q: new URLSearchParams(qs || "") };
  }
  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
  function toast(msg) { const t = h("div", { class: "notice ok", role: "status", style: "position:fixed;bottom:14px;inset-inline:14px;z-index:200;max-width:420px;margin:auto" }, msg); document.body.append(t); setTimeout(() => t.remove(), 2200); }

  // ---------- بطاقة المنتج ----------
  function visual(p, big) {
    const u = imgUrl(p.image_path);
    if (u) return h("img", { src: u, alt: p.name, loading: "lazy", width: big ? 400 : 200, height: big ? 400 : 200 });
    const glyph = p.icon || (p.category || p.name || "؟").trim().charAt(0);
    return h("span", { class: "ph", "aria-hidden": "true" }, glyph);
  }
  // الكمية المتوفرة المنشورة لفرع؛ Infinity = بلا حد
  const maxIn = (p, b) => { const v = p && p.stock && b ? p.stock[b] : null; return typeof v === "number" && v >= 0 ? v : Infinity; };
  const availIn = (p, b) => !!b && !!p && !!p.availability && p.availability[b] === true && maxIn(p, b) > 0;
  const where = (p) => openBr().filter((b) => availIn(p, b.id));
  // في «كل الفروع»: المادة متوفرة إن وُجدت في أي فرع مفتوح، والحد هو أكبر كمية في فرع واحد (الطلب يخرج من فرع واحد)
  const avail = (p) => bid() ? availIn(p, bid()) : where(p).length > 0;
  const maxOf = (p) => { if (bid()) return maxIn(p, bid()); const w = where(p); return w.length ? Math.max(...w.map((b) => maxIn(p, b.id))) : 0; };
  const stepOf = (p) => Number(p.qty_step) > 0 ? Number(p.qty_step) : 1;
  function addToCart(p, q) {
    const st = stepOf(p);
    const cur0 = cart[p.id] ? cart[p.id].q : 0;
    let nq = Math.round((cur0 + q) / st) * st;
    nq = Math.round(nq * 1000) / 1000;
    const mx = maxOf(p);
    if (nq > mx) { nq = Math.floor(mx / st + 1e-9) * st; nq = Math.round(nq * 1000) / 1000; if (q > 0) toast("المتوفر من هذه المادة " + qfmt(mx) + (p.unit ? " " + p.unit : "") + " فقط"); }
    if (nq <= 0) { delete cart[p.id]; } else if (nq > 9999) { nq = 9999; }
    if (nq > 0) cart[p.id] = { q: nq, n: p.name, pr: Number(p.price), u: p.unit || "", st, img: p.image_path || "", ic: p.icon || "", cat: p.category || "" };
    saveCart();
  }
  function stepper(p, onChange) {
    const st = stepOf(p), l = cart[p.id];
    const hit = (d) => { addToCart(p, d * st); onChange && onChange(); };
    return h("span", { class: "step" },
      h("button", { type: "button", "aria-label": "إنقاص", onclick: () => hit(-1) }, "−"),
      h("span", { "aria-live": "polite" }, qfmt(l.q) + (p.unit ? " " + p.unit : "")),
      h("button", { type: "button", "aria-label": "زيادة", disabled: l.q + st > maxOf(p) + 1e-9, onclick: () => hit(1) }, "+"));
  }
  function actionOf(p, rerender, compact, onAdd) {
    const box = h("div", { class: "act" });
    const draw = () => {
      box.textContent = "";
      if (!avail(p)) { box.append(compact ? h("button", { class: "add", disabled: true, type: "button", "aria-label": "غير متوفر" }, "+") : h("button", { class: "btn full", disabled: true }, "غير متوفر")); return; }
      if (cart[p.id]) box.append(stepper(p, () => { draw(); rerender && rerender(); }));
      else box.append(h("button", { class: compact ? "add" : "btn acc full", type: "button", "aria-label": "أضف إلى السلة", onclick: () => { addToCart(p, stepOf(p)); draw(); if (onAdd) onAdd(true); else toast("أُضيف إلى السلة"); } }, compact ? "+" : "أضف إلى السلة"));
    };
    draw(); return box;
  }
  function card(p) {
    const ok = avail(p), off = p.old_price && Number(p.old_price) > Number(p.price) ? Math.round((1 - p.price / p.old_price) * 100) : 0;
    return h("article", { class: "card" + (ok ? "" : " out") },
      !ok ? h("span", { class: "badge o" }, "غير متوفر") : off >= 1 ? h("span", { class: "badge" }, "خصم " + off + "%") : null,
      h("button", { class: "pimg", type: "button", "aria-label": p.name, onclick: () => detail(p) }, visual(p)),
      h("div", { class: "pbody" },
        p.category ? h("div", { class: "pcat" }, p.category) : null,
        h("button", { class: "pname", type: "button", onclick: () => detail(p) }, p.name),
        p.descr ? h("div", { class: "pdesc" }, p.descr) : null,
        ok ? h("div", { class: "pstock" }, maxOf(p) < Infinity ? ("المتوفر: " + num(maxOf(p)) + (p.unit ? " " + p.unit : "")) : "متوفر") : null,
        ok && allMode() ? h("div", { class: "pwhere" }, "في: " + where(p).map((b) => b.name).join("، ")) : null,
        h("div", { class: "foot-row" },
          h("div", { class: "price" }, h("b", {}, money(p.price) + (p.unit ? " / " + p.unit : "")), off ? h("s", {}, num(p.old_price)) : null),
          actionOf(p, null, true))));
  }
  function modal(title, body, onClose, lock) {
    const close = () => { ov.remove(); document.removeEventListener("keydown", esc); onClose && onClose(); };
    const esc = (e) => { if (e.key === "Escape" && !lock) close(); };
    const ov = h("div", { class: "ov", role: "dialog", "aria-modal": "true", onclick: (e) => { if (e.target === ov && !lock) close(); } },
      h("div", { class: "modal" }, h("div", { class: "modal-h" }, h("h2", {}, title), lock ? null : h("button", { class: "x", type: "button", "aria-label": "إغلاق", onclick: close }, "×")), h("div", { class: "modal-b" }, body)));
    document.addEventListener("keydown", esc); document.body.append(ov); return close;
  }
  function detail(p) {
    const off = p.old_price && Number(p.old_price) > Number(p.price);
    let close = null;
    const after = h("div", { class: "after" });
    const refresh = (added) => {
      after.textContent = "";
      if (!cart[p.id]) return;
      after.append(h("div", { class: "ok-add", role: "status" }, added ? "✓ أُضيف إلى السلة" : "✓ في سلتك"),
        h("div", { class: "two-btn" },
          h("button", { class: "btn ghost", type: "button", onclick: () => close && close() }, "إكمال التسوّق"),
          h("button", { class: "btn acc", type: "button", onclick: () => { close && close(); go("#/cart"); } }, "إلى السلة 🛒")));
      if (added) { try { after.scrollIntoView({ block: "nearest" }); } catch (_) { /* */ } }
    };
    close = modal(p.name, h("div", { class: "pd" },
      h("div", { class: "pimg" }, visual(p, true)),
      h("div", {},
        p.category ? h("div", { class: "pcat" }, p.category) : null,
        h("div", { class: "price", style: "margin:8px 0" }, h("b", { style: "font-size:24px" }, money(p.price)), p.unit ? h("span", { class: "u" }, "/ " + p.unit) : null, off ? h("s", {}, num(p.old_price)) : null),
        p.descr ? h("p", {}, p.descr) : null,
        h("p", { class: avail(p) ? "" : "err" }, avail(p) ? "متوفر في " + (oBranch() ? oBranch().name : where(p).map((b) => b.name).join("، ")) + (maxOf(p) < Infinity ? " — الكمية المتوفرة: " + qfmt(maxOf(p)) + (p.unit ? " " + p.unit : "") : "") : branchId ? "غير متوفر في الفرع المختار" : "غير متوفر حالياً"),
        actionOf(p, () => refresh(false), false, refresh), after)), () => render(true));
    refresh(false);
  }

  // ---------- تحميل البيانات ----------
  async function loadShop() {
    const { data, error } = await sb.from("pro_shops").select("id,slug,name,is_open,phone,min_order,currency,hero_path,hero_path_m,hero_pos,hero_h,hero_title,hero_sub,accent").eq("slug", SLUG).maybeSingle();
    if (error || !data) return false;
    shop = data; document.title = shop.name;
    if (/^#[0-9a-fA-F]{6}$/.test(shop.accent || "")) { const r = document.documentElement.style; r.setProperty("--accent", shop.accent); r.setProperty("--accent-soft", "color-mix(in srgb," + shop.accent + " 12%, #fff)"); const n = parseInt(shop.accent.slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)); r.setProperty("--accent-ink", lum > 170 ? "#1D2320" : "#fff");
      const rl = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }, L = 0.2126 * rl(n >> 16) + 0.7152 * rl((n >> 8) & 255) + 0.0722 * rl(n & 255), GL = 0.5736, cr = (Math.max(L, GL) + 0.05) / (Math.min(L, GL) + 0.05);
      document.documentElement.classList.toggle("lowgold", cr < 3);
      // نص بلون المتجر على خلفية بيضاء: نُغمّق اللون تلقائياً إن كان فاتحاً (تباين 4.5 على الأقل)
      let k = 1, tc = n; const wc = (x) => 1.05 / (x + 0.05);
      for (; k > 0.2 && wc(0.2126 * rl((tc >> 16) & 255) + 0.7152 * rl((tc >> 8) & 255) + 0.0722 * rl(tc & 255)) < 4.5; k -= 0.05) { const f = (v) => Math.round(v * (k - 0.05)); tc = (f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255); }
      if (k < 1) r.setProperty("--accent-text", "#" + tc.toString(16).padStart(6, "0")); }
    const b = await sb.from("pro_shop_branches").select("id,name,address,is_open,sort_order").eq("shop_id", shop.id).order("sort_order").order("name");
    branches = b.data || [];
    if (branchId && !branches.some((x) => x.id === branchId && x.is_open)) { branchId = null; ls.del(key("br2")); }
    const open = branches.filter((x) => x.is_open);
    if (!branchId && open.length === 1) setBranch(open[0].id, true);
    return true;
  }
  function setBranch(id, quiet) {
    branchId = id; pickId = null; if (id) ls.set(key("br2"), id); else ls.del(key("br2")); areaId = null; ls.del(key("area")); areas = []; cats = [];
    if (!quiet) { drawHeader(); render(); }
  }
  async function loadAreas() {
    if (!bid()) { areas = []; return; }
    const r = await sb.from("pro_shop_areas").select("id,name,delivery_fee,free_over,is_open,sort_order").eq("branch_id", bid()).order("sort_order").order("name");
    areas = (r.data || []).filter((a) => a.is_open);
    if (!areas.some((a) => a.id === areaId)) { areaId = areas.length === 1 ? areas[0].id : null; }
  }
  async function loadCats() {
    if (!allMode()) { const r = await sb.rpc("pro_shop_categories", { p_slug: SLUG, p_branch: branchId || (openBr()[0] || {}).id || null }); cats = (r.data || []).filter((c) => c.n > 0); return; }
    // كل الفروع: نجمع تصنيفات الفروع المفتوحة، بلا عدد (المادة الواحدة قد تكون في أكثر من فرع)
    const rs = await Promise.all(openBr().map((b) => sb.rpc("pro_shop_categories", { p_slug: SLUG, p_branch: b.id }))), seen = {};
    rs.forEach((r) => (r.data || []).forEach((c) => { if (c.n > 0) seen[c.category || ""] = 1; }));
    cats = Object.keys(seen).sort((a, b) => a.localeCompare(b, "ar")).map((c) => ({ category: c, n: 0 }));
  }
  function escLike(s) { return s.replace(/[\\%_]/g, (m) => "\\" + m); }
  let busy = 0;
  async function loadProducts(f, reset, my) {
    const base = reset ? [] : prods;
    let q = sb.from("pro_shop_products").select(COLS, { count: "exact" }).eq("shop_id", shop.id);
    if (branchId) q = q.eq("availability->>" + branchId, "true");
    else if (openBr().length) q = q.or(openBr().map((b) => "availability->>" + b.id + ".eq.true").join(","));
    if (f.c === "_") q = q.is("category", null); else if (f.c) q = q.eq("category", f.c);
    if (f.q) q = q.ilike("name", "%" + escLike(f.q) + "%");
    if (f.feat) q = q.eq("featured", true);
    const s = f.s;
    if (s === "pa") q = q.order("price", { ascending: true }); else if (s === "pd") q = q.order("price", { ascending: false });
    else if (s === "n") q = q.order("name", { ascending: true }); else q = q.order("featured", { ascending: false }).order("name", { ascending: true });
    const from = base.length;
    const r = await q.range(from, from + C.PAGE_SIZE - 1);
    if (my !== undefined && my !== busy) return false;
    if (r.error) throw r.error;
    prods = base.concat((r.data || []).filter((p) => maxOf(p) > 0)); total = r.count == null ? prods.length : r.count;
    return true;
  }

  // ---------- الهيكل ----------
  const view = h("main", { class: "wrap", id: "main" });
  const countEl = h("span", { class: "n" }, "0");
  const brEl = h("b", {}, ALL);
  const catsIn = h("div", { class: "cats-in" });
  const searchIn = h("input", { type: "text", id: "q", placeholder: "ابحث عن منتج…", "aria-label": "بحث", autocomplete: "off", maxlength: "80" });
  function drawCount() { countEl.textContent = String(cartCount()); }
  function drawHeader() {
    brEl.textContent = branch() ? branch().name : ALL;
    catsIn.textContent = "";
    const r = route(), cur0 = r.q.get("c") || "";
    const all = h("a", { href: "#/", class: !cur0 && !r.q.get("f") ? "on" : "" }, "الكل");
    catsIn.append(all);
    if (shop) catsIn.append(h("a", { href: "#/?f=feat", class: r.q.get("f") ? "on" : "" }, "المميزة"));
    cats.slice(0, 40).forEach((c) => catsIn.append(h("a", { href: "#/?c=" + encodeURIComponent(c.category || "_"), class: (c.category || "_") === cur0 ? "on" : "" }, c.category || "بدون تصنيف")));
  }
  // الشعار يرفعه البرنامج إلى مسار ثابت؛ إن لم يوجد يبقى الحرف الأول من الاسم
  function logo(cls) {
    const box = h("i", { class: cls, "aria-hidden": "true" }, ((shop && shop.name) || "م").trim().charAt(0));
    if (shop) { const im = new Image(); im.alt = ""; im.onload = () => { box.textContent = ""; box.classList.add("img"); box.append(im); }; im.src = imgUrl(shop.id + "/hero-logo"); }
    return box;
  }
  // اسم المحل على سطر واحد دائماً: يصغر النص حتى يتسع له المكان
  function fitName() {
    const e = document.querySelector(".brand span"); if (!e) return;
    let f = innerWidth <= 640 ? 17 : 18; e.style.fontSize = f + "px";
    while (e.scrollWidth > e.clientWidth && f > 10) { f -= 0.5; e.style.fontSize = f + "px"; }
    if (f < 17) e.style.fontSize = f - 0.3 + "px"; // هامش لتقريب العرض، فلا تظهر نقاط الحذف
  }
  addEventListener("resize", fitName);
  document.fonts && document.fonts.ready.then(fitName);
  function shell() {
    app.textContent = "";
    searchIn.value = route().q.get("q") || "";
    app.append(
      h("a", { href: "#main", class: "tbtn", style: "position:absolute;inset-inline-start:-999px" }, "تخطَّ إلى المحتوى"),
      h("div", { class: "ann" }, "اطلب الآن والدفع ", h("b", {}, "نقداً عند الاستلام"), shop && Number(shop.min_order) > 0 ? " — الحد الأدنى للطلب " + money(shop.min_order) : ""),
      h("header", { class: "top" }, h("div", { class: "top-in" },
        h("a", { class: "brand", href: "#/" }, logo(""), h("span", {}, shop ? shop.name : "المتجر")),
        h("form", { class: "search", role: "search", onsubmit: (e) => { e.preventDefault(); const v = searchIn.value.trim(); go("#/" + (v ? "?q=" + encodeURIComponent(v) : "")); } }, searchIn, h("button", { type: "submit", "aria-label": "بحث" }, "بحث")),
        h("div", { class: "tb" },
          h("button", { class: "tbtn", type: "button", onclick: () => pickBranch(false) }, "الفرع:", brEl),
          h("a", { class: "tbtn trackb", href: "#/track" }, "تتبّع طلبك"),
          shop && shop.phone ? h("a", { class: "tbtn callb", href: "tel:" + shop.phone.replace(/[^\d+]/g, ""), "aria-label": "اتصل بنا: " + shop.phone, title: "اتصل بنا: " + shop.phone, html: PHONE_SVG }) : null,
          h("a", { class: "tbtn cartb", href: "#/cart", "aria-label": "السلة" }, "السلة", countEl)))),
      h("nav", { class: "cats", "aria-label": "التصنيفات" }, catsIn),
      view,
      h("footer", { class: "foot" },
        h("div", { class: "links" }, h("a", { href: "#/privacy" }, "الخصوصية")),
        h("a", { class: "cp", href: "https://www.atrakchi.com/", target: "_blank", rel: "noopener" }, "© داود الاطرقجي للاستشارات الهندسية — ", h("b", {}, "Smart SalesPro Atrakchi"))));
    drawCount(); drawHeader();
  }
  const pin = (svg) => { const e = h("span", { class: "br-pin" }); e.innerHTML = svg; return e; };
  function pickBranch(force) {
    let close;
    const anyOpen = branches.some((b) => b.is_open);
    const list = branches.map((b) => h("button", { class: "br-item" + (b.is_open ? "" : " off") + (b.id === branchId ? " cur" : ""), type: "button", disabled: !b.is_open, onclick: () => { close && close(); setBranch(b.id); } },
      pin(PIN_SVG),
      h("span", { class: "br-tx" }, h("b", {}, b.name), b.address ? h("small", {}, b.address) : null),
      h("span", { class: "br-st" + (b.is_open ? " on" : "") }, b.is_open ? "مفتوح" : "مغلق"),
      h("span", { class: "br-go", "aria-hidden": "true" }, "‹")));
    if (openBr().length > 1) list.unshift(h("button", { class: "br-item" + (!branchId ? " cur" : ""), type: "button", onclick: () => { close && close(); setBranch(null); } },
      pin(ALL_SVG),
      h("span", { class: "br-tx" }, h("b", {}, ALL), h("small", {}, "كل المواد المتوفرة في أي فرع")),
      h("span", { class: "br-go", "aria-hidden": "true" }, "‹")));
    const head = h("div", { class: "br-head" },
      logo("br-logo"),
      h("div", {}, h("b", {}, "أهلاً بك في " + ((shop && shop.name) || "متجرنا")), h("small", {}, anyOpen ? "تصفّح كل الفروع، أو اختر الفرع الأقرب لك" : "كل الفروع مغلقة حالياً. عُد لاحقاً.")));
    close = modal("اختر الفرع", h("div", { class: "brpick" }, head, h("div", { class: "br-list" }, list), h("p", { class: "br-note" }, "توصيل إلى باب بيتك · الدفع نقداً عند الاستلام")), null, !!force);
  }

  // ---------- الصفحات ----------
  async function home(r, my) {
    const f = { c: r.q.get("c") || "", q: (r.q.get("q") || "").trim().slice(0, 80), s: r.q.get("s") || "", avail: r.q.get("o") !== "0", feat: r.q.get("f") === "feat" };
    const filtered = !!(f.c || f.q || f.feat);
    const mk = (extra) => { const p = new URLSearchParams(); const m = Object.assign({ c: f.c, q: f.q, s: f.s, o: f.avail ? "" : "0", f: f.feat ? "feat" : "" }, extra); for (const k in m) if (m[k]) p.set(k, m[k]); const s = p.toString(); return "#/" + (s ? "?" + s : ""); };
    view.textContent = "";
    if (shop && !shop.is_open) view.append(h("div", { class: "notice" }, "المتجر مغلق حالياً. يمكنك التصفح، ولا يمكن إرسال الطلبات الآن."));
    if (!filtered) {
      const b = branch();
      const himg = imgUrl(shop.hero_path), mimg = imgUrl(shop.hero_path_m), pimg = himg || mimg;
      const hh = /^[sml]$/.test(shop.hero_h || "") ? shop.hero_h : null;
      if (pimg) view.append(h("section", { class: "hero has-img", "data-h": hh },
        h("img", { class: "blur", src: pimg, alt: "", "aria-hidden": "true" }),
        h("picture", { class: "bgp" },
          mimg ? h("source", { media: "(max-width: 640px)", srcset: mimg }) : null,
          h("img", { class: "bg", src: pimg, alt: shop.name, fetchpriority: "high" }))));
      view.append(h("section", { class: "hbar" + (pimg ? "" : " solid") },
        h("div", { class: "ht" }, h("h1", {}, shop.hero_title || shop.name), h("p", {}, shop.hero_sub || "توصيل إلى باب بيتك، والدفع نقداً عند الاستلام.")),
        h("div", { class: "hb" },
          h("button", { class: "btn acc", type: "button", onclick: () => { const g = document.getElementById("grid"); g && g.scrollIntoView({ behavior: "smooth", block: "start" }); } }, "تسوّق الآن"),
          branches.length > 1 ? h("button", { class: "btn ghost", type: "button", onclick: () => pickBranch(false) }, "الفرع: ", h("b", {}, b ? b.name : ALL)) : null)));
    }
    view.append(h("div", { class: "layout" },
      h("section", {}, h("div", { class: "sec-h" }, h("h2", {}, f.q ? "نتائج البحث" : f.feat ? "المنتجات المميزة" : "جميع المنتجات")),
        h("nav", { class: "chips", "aria-label": "التصنيفات" },
          h("a", { href: mk({ c: "", f: "" }), class: !f.c && !f.feat ? "on" : "" }, "الكل"),
          cats.slice(0, 40).map((c) => h("a", { href: mk({ c: c.category || "_", f: "" }), class: (c.category || "_") === f.c ? "on" : "" }, (c.category || "بدون تصنيف") + (c.n ? " (" + c.n + ")" : "")))),
        h("div", { class: "tools" },
        h("label", {}, "الترتيب", h("select", { onchange: (e) => go(mk({ s: e.target.value })) },
          [["", "المميزة أولاً"], ["pa", "السعر: الأقل أولاً"], ["pd", "السعر: الأعلى أولاً"], ["n", "الاسم"]].map(([v, t]) => h("option", { value: v, selected: v === f.s }, t)))),
        f.q ? h("span", { class: "chip" }, "بحث: " + f.q) : null, h("span", { class: "cnt", id: "cnt" }, "")),
        h("div", { class: "grid", id: "grid" }), h("div", { class: "more", id: "more" }))));
    const grid = view.querySelector("#grid"), more = view.querySelector("#more"), cnt = view.querySelector("#cnt");
    const paint = () => {
      grid.textContent = ""; prods.forEach((p) => grid.append(card(p)));
      cnt.textContent = total + " منتج";
      more.textContent = "";
      if (!prods.length) grid.replaceWith(h("div", { class: "empty", id: "grid" }, f.q ? "لا نتائج لـ «" + f.q + "»." : branchId ? "لا توجد منتجات في هذا الفرع حالياً." : "لا توجد منتجات متوفرة حالياً."));
      if (prods.length < total) more.append(h("button", { class: "btn ghost", type: "button", onclick: async (e) => { e.target.disabled = true; try { if (await loadProducts(f, false, busy)) paint(); } catch (_) { e.target.disabled = false; toast("تعذّر التحميل"); } } }, "عرض المزيد"));
    };
    try { if (await loadProducts(f, true, my)) paint(); } catch (_) { grid.replaceWith(h("div", { class: "empty" }, "تعذّر تحميل المنتجات. تحقق من الاتصال وأعد المحاولة.")); }
  }

  async function syncCart() {
    const ids = Object.keys(cart); if (!ids.length) return {};
    const r = await sb.from("pro_shop_products").select(COLS).eq("shop_id", shop.id).in("id", ids);
    const map = {}; (r.data || []).forEach((p) => { map[p.id] = p; });
    ids.forEach((id) => { const p = map[id]; if (p) { cart[id].pr = Number(p.price); cart[id].n = p.name; cart[id].u = p.unit || ""; cart[id].st = stepOf(p); cart[id].img = p.image_path || ""; cart[id].ic = p.icon || ""; } });
    saveCart(); return map;
  }
  function lineThumb(l) { const u = imgUrl(l.img); return h("div", { class: "th" }, u ? h("img", { src: u, alt: "" }) : h("span", {}, l.ic || (l.cat || l.n || "؟").trim().charAt(0))); }
  let delivers = null; // معرّفات الفروع التي لها منطقة توصيل مفتوحة
  async function loadDelivers() {
    if (delivers) return;
    const r = await sb.from("pro_shop_areas").select("branch_id,is_open").eq("shop_id", shop.id);
    if (!r.error) delivers = new Set((r.data || []).filter((a) => a.is_open).map((a) => a.branch_id));
  }
  function branchChoice(map) {
    const ids = Object.keys(cart), has = (b) => ids.filter((i) => map[i] && availIn(map[i], b.id) && cart[i].q <= maxIn(map[i], b.id) + 1e-9).length;
    const L = openBr().map((b) => ({ b, n: has(b), d: !delivers || delivers.has(b.id) }));
    if (!pickId || !L.some((x) => x.b.id === pickId)) { const f = L.filter((x) => x.d && x.n === ids.length); pickId = f.length === 1 ? f[0].b.id : null; }
    return h("section", { class: "panel dlv" }, h("h2", {}, "من أي فرع يصلك الطلب؟"), h("div", { class: "br-list" }, L.map((x) => h("button", { class: "br-item" + (x.b.id === pickId ? " cur" : "") + (x.d ? "" : " off"), type: "button", disabled: !x.d, "aria-pressed": String(x.b.id === pickId), onclick: () => { pickId = x.b.id; areaId = null; render(); } },
      h("span", { class: "br-tx" }, h("b", {}, x.b.name), x.b.address ? h("small", {}, x.b.address) : null),
      h("span", { class: "br-st" + (x.d && x.n === ids.length ? " on" : "") }, !x.d ? "لا يوجد توصيل" : x.n === ids.length ? "كل المواد متوفرة" : x.n ? "متوفر " + x.n + " من " + ids.length : "غير متوفرة")))));
  }
  async function cartView(my) {
    view.textContent = ""; view.append(h("p", { class: "boot" }, "جارٍ تحديث السلة…"));
    let map = {}; try { map = await syncCart(); if (allMode()) await loadDelivers(); } catch (_) { /* نعرض ما في الذاكرة */ }
    if (my !== undefined && my !== busy) return;
    view.textContent = "";
    const ids = Object.keys(cart);
    if (!ids.length) { view.append(h("div", { class: "empty" }, h("p", {}, "سلتك فارغة."), h("a", { class: "btn acc", href: "#/" }, "ابدأ التسوّق"))); return; }
    const choice = allMode() ? branchChoice(map) : null;
    const bad = (id) => !map[id] || !avail(map[id]);
    const over = (id) => !!map[id] && cart[id] && cart[id].q > maxOf(map[id]) + 1e-9;
    const anyBad = ids.some((i) => bad(i) || over(i));
    const min = Number(shop.min_order) || 0, s = sub();
    const lines = h("div", {});
    const draw = () => {
      lines.textContent = "";
      Object.keys(cart).forEach((id) => {
        const l = cart[id], p = map[id];
        lines.append(h("div", { class: "line" + (bad(id) ? " bad" : "") }, lineThumb(l),
          h("div", {}, h("div", { class: "nm" }, l.n), h("div", { class: "sub" }, money(l.pr) + (l.u ? " / " + l.u : "")), bad(id) ? h("div", { class: "err" }, bid() ? "غير متوفر في هذا الفرع. احذفه أو اختر فرعاً آخر" : "غير متوفر حالياً. احذفه للمتابعة") : over(id) ? h("div", { class: "err" }, "المتوفر " + qfmt(maxOf(map[id])) + (l.u ? " " + l.u : "") + " فقط — أنقص الكمية للمتابعة") : null,
            h("button", { class: "rm", type: "button", onclick: () => { delete cart[id]; saveCart(); render(); } }, "حذف")),
          h("div", { class: "rt" }, p && !bad(id) ? stepper(p, () => render()) : null, h("div", { style: "font-weight:700;margin-top:6px" }, money(Math.round(l.pr * l.q * 100) / 100)))));
      });
    };
    draw();
    view.append(h("div", { class: "two" },
      h("div", {}, h("section", { class: "panel" }, h("h2", {}, "سلة التسوّق"), lines), choice),
      h("aside", { class: "panel" }, h("h2", {}, "ملخص الطلب"),
        h("div", { class: "sum" }, h("div", {}, h("span", {}, "المجموع"), h("b", {}, money(s))), h("div", {}, h("span", {}, "التوصيل"), h("span", {}, "يُحسب في الخطوة التالية"))),
        h("div", { class: "cod" }, "الدفع نقداً عند الاستلام"),
        min > s ? h("p", { class: "err" }, "الحد الأدنى للطلب " + money(min) + ". أضف " + money(min - s) + " لإتمام الطلب.") : null,
        !bid() ? h("p", { class: "err" }, "اختر الفرع الذي يصلك منه الطلب.") : null,
        shop.is_open ? null : h("p", { class: "err" }, "المتجر مغلق حالياً."),
        h("button", { class: "btn acc full", type: "button", disabled: anyBad || min > s || !bid() || !shop.is_open, onclick: () => go("#/checkout") }, "إكمال الطلب"),
        h("a", { class: "btn ghost full", style: "margin-top:8px", href: "#/" }, "إكمال التسوّق"))));
  }

  function feeOf(a, s) { return a ? (a.free_over !== null && a.free_over !== undefined && s >= Number(a.free_over) ? 0 : Number(a.delivery_fee)) : null; }
  let tsToken = "", tsWidget = null;
  async function checkoutView(my) {
    if (!cartCount()) { go("#/cart"); return; }
    if (!bid()) { go("#/cart"); return; }
    view.textContent = ""; view.append(h("p", { class: "boot" }, "جارٍ التحميل…"));
    await loadAreas();
    if (my !== undefined && my !== busy) return;
    const saved = ls.get(key("cust"), {});
    view.textContent = "";
    const s = sub(), min = Number(shop.min_order) || 0;
    const el = {
      area: h("select", { id: "area", required: true }, h("option", { value: "" }, "اختر المنطقة…"), areas.map((a) => h("option", { value: a.id, selected: a.id === areaId }, a.name + " — توصيل " + (feeOf(a, s) === 0 ? "مجاني" : money(a.delivery_fee))))),
      name: h("input", { type: "text", id: "nm", maxlength: "80", autocomplete: "name", value: saved.name || "" }),
      phone: h("input", { type: "tel", id: "ph", maxlength: "20", inputmode: "tel", autocomplete: "tel", required: true, placeholder: "01xxxxxxxxx", value: saved.phone || "" }),
      addr: h("textarea", { id: "ad", maxlength: "300", required: true, placeholder: "المدينة، الشارع، رقم المبنى، علامة مميزة…" }, saved.address || ""),
      note: h("textarea", { id: "nt", maxlength: "300", style: "min-height:50px" }),
      ok: h("input", { type: "checkbox", id: "ok" }),
      err: h("div", { class: "err", role: "alert" }), btn: h("button", { class: "btn acc full", type: "submit", form: "ckf" }, "تأكيد الطلب — الدفع عند الاستلام"),
      sum: h("div", { class: "sum" })
    };
    const drawSum = () => {
      const a = areas.find((x) => x.id === el.area.value), fee = feeOf(a, s);
      el.sum.textContent = "";
      el.sum.append(h("div", {}, h("span", {}, "المجموع"), h("b", {}, money(s))), h("div", {}, h("span", {}, "التوصيل"), h("span", {}, fee === null ? "اختر المنطقة" : fee === 0 ? "مجاني" : money(fee))),
        h("div", { class: "tot" }, h("span", {}, "الإجمالي عند الاستلام"), h("span", {}, fee === null ? money(s) + " + التوصيل" : money(s + fee))));
    };
    el.area.addEventListener("change", () => { areaId = el.area.value || null; if (areaId) ls.set(key("area"), areaId); drawSum(); });
    const fld = (lab, ctl, hint) => h("div", { class: "fld" }, h("label", { for: ctl.id }, lab), ctl, hint ? h("small", {}, hint) : null);
    const form = h("form", { id: "ckf", novalidate: true, onsubmit: submit },
      h("section", { class: "panel" }, h("h2", {}, "بيانات التوصيل"),
        h("p", { class: "pcat" }, "التوصيل من: " + (oBranch() ? oBranch().name : "")),
        fld("المنطقة", el.area), fld("الاسم (اختياري)", el.name), fld("رقم الهاتف", el.phone, "للتواصل معك عند وصول الطلب"), fld("العنوان بالتفصيل", el.addr), fld("ملاحظات (اختياري)", el.note),
        h("div", { class: "fld" }, h("label", { style: "font-weight:400;display:flex;gap:8px;align-items:flex-start" }, el.ok, h("span", {}, "أوافق على استخدام بياناتي لتوصيل هذا الطلب فقط، وأقرّ بقراءة ", h("a", { href: "#/privacy", target: "_blank" }, "سياسة الخصوصية"), "."))),
        h("div", { id: "ts", class: "ts-slot", style: "display:none" }), el.err));
    const aside = h("aside", { class: "panel" }, h("h2", {}, "ملخص الطلب"),
      Object.values(cart).map((l) => h("div", { class: "sum", style: "margin-bottom:4px;font-size:14px" }, h("div", {}, h("span", {}, qfmt(l.q) + (l.u ? " " + l.u : "") + " × " + l.n), h("span", {}, money(Math.round(l.pr * l.q * 100) / 100))))),
      h("hr", { style: "border:0;border-top:1px solid var(--line)" }), el.sum, h("div", { class: "cod" }, "الدفع نقداً عند الاستلام. لا يُطلب منك أي دفع الآن."), el.btn,
      h("a", { class: "btn ghost full", style: "margin-top:8px", href: "#/cart" }, "العودة للسلة"));
    view.append(h("div", { class: "two" }, form, aside)); drawSum();
    if (C.TURNSTILE_SITEKEY) loadTurnstile();
    async function submit(e) {
      e.preventDefault(); el.err.textContent = "";
      const phone = el.phone.value.replace(/[\s\-()]/g, "");
      if (!el.area.value) return fail("اختر منطقة التوصيل.");
      if (!/^\+?[0-9]{7,15}$/.test(phone)) return fail(ERR.BAD_PHONE);
      if (el.addr.value.trim().length < 5) return fail(ERR.BAD_ADDRESS);
      if (min > s) return fail("لم تبلغ الحد الأدنى للطلب (" + money(min) + ").");
      if (!el.ok.checked) return fail("يلزم الموافقة على استخدام البيانات لإتمام الطلب.");
      el.btn.disabled = true; el.btn.textContent = "جارٍ إرسال الطلب…";
      // التحقق الأمني يظهر الآن فقط (عند الإرسال) مع شرح واضح، ثم يختفي بعد نجاحه
      if (C.TURNSTILE_SITEKEY) {
        el.btn.textContent = "التحقق الأمني…";
        tsToken = await askTs(document.getElementById("ts"));
        if (!tsToken) { el.btn.disabled = false; el.btn.textContent = "تأكيد الطلب — الدفع عند الاستلام"; return fail("لم يكتمل التحقق الأمني، فلم يُرسَل الطلب. اضغط «تأكيد الطلب» ثم أكمل الصندوق الذي سيظهر."); }
        el.btn.textContent = "جارٍ إرسال الطلب…";
      }
      try {
        const res = await fetch(C.ORDER_URL, { method: "POST", headers: { "Content-Type": "application/json", apikey: C.SUPABASE_ANON_KEY },
          body: JSON.stringify({ action: "order", slug: SLUG, branch: bid(), area: el.area.value, name: el.name.value.trim(), phone, address: el.addr.value.trim(), note: el.note.value.trim(), ts: tsToken,
            items: Object.keys(cart).map((id) => ({ p: id, q: cart[id].q })) }) });
        const j = await res.json().catch(() => ({ ok: false, err: "SERVER" }));
        if (!j.ok) { resetTs(); return fail((j.err === "MIN_ORDER" && j.min ? "الحد الأدنى للطلب " + money(j.min) : ERR[j.err]) || ERR.SERVER); }
        ls.set(key("cust"), { name: el.name.value.trim(), phone, address: el.addr.value.trim() });
        ls.set(key("last"), { no: j.order_no, phone, total: j.total, fee: j.fee, at: Date.now() });
        cart = {}; pickId = null; saveCart(); go("#/done/" + j.order_no);
      } catch (_) { resetTs(); fail("تعذّر الاتصال. تحقق من الإنترنت وأعد المحاولة."); }
    }
    function fail(m) { el.err.textContent = m; el.btn.disabled = false; el.btn.textContent = "تأكيد الطلب — الدفع عند الاستلام"; el.err.scrollIntoView({ block: "center" }); }
  }
  // تحميل مكتبة Cloudflare مسبقاً فقط (بلا عرض صندوق)؛ الصندوق نفسه يظهر عند الإرسال
  function loadTurnstile() {
    tsToken = "";
    if (window.turnstile || document.getElementById("ts-lib")) return;
    const sc = document.createElement("script"); sc.id = "ts-lib"; sc.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; sc.async = true; document.head.append(sc);
  }
  function askTs(slot) {
    return new Promise((resolve) => {
      let done = false, to = 0;
      const fin = (t) => {
        if (done) return; done = true; clearTimeout(to);
        try { if (window.turnstile && tsWidget !== null) window.turnstile.remove(tsWidget); } catch (_) { /* */ }
        tsWidget = null; slot.textContent = ""; slot.style.display = "none"; resolve(t || "");
      };
      slot.textContent = ""; slot.style.display = "block";
      const note = h("div", { class: "ts-note", role: "status", style: "font-weight:700;margin:8px 0" }, "التحقق الأمني: أكمل الصندوق التالي ليُرسَل طلبك تلقائياً");
      const box = h("div", {}); slot.append(note, box);
      try { slot.scrollIntoView({ block: "center" }); } catch (_) { /* */ }
      to = setTimeout(() => fin(""), 90000);
      const mount = () => {
        try {
          tsWidget = window.turnstile.render(box, { sitekey: C.TURNSTILE_SITEKEY, callback: (t) => fin(t), "error-callback": () => fin(""), "timeout-callback": () => fin("") });
        } catch (_) { fin(""); }
      };
      let n = 0; (function wait() { if (done) return; if (window.turnstile) return mount(); if (++n > 80) return fin(""); setTimeout(wait, 150); })();
    });
  }
  function resetTs() { tsToken = ""; }

  function doneView(no) {
    const last = ls.get(key("last"), null);
    view.textContent = "";
    view.append(h("div", { class: "panel done" }, h("h1", {}, "تم استلام طلبك"), h("div", { class: "no" }, "#" + no),
      last && String(last.no) === String(no) ? h("p", {}, "الإجمالي عند الاستلام: ", h("b", {}, money(last.total))) : null,
      h("div", { class: "cod", style: "display:inline-block" }, "الدفع نقداً عند الاستلام"),
      h("p", {}, "سيتواصل معك المتجر على رقم هاتفك لتأكيد الطلب وموعد التوصيل. احتفظ برقم الطلب لتتبّعه."),
      h("p", {}, h("a", { class: "btn acc", href: "#/track?no=" + encodeURIComponent(no) }, "تتبّع الطلب"), " ", h("a", { class: "btn ghost", href: "#/" }, "إكمال التسوّق"))));
  }
  function trackView(r) {
    const last = ls.get(key("last"), {});
    view.textContent = "";
    const no = h("input", { type: "text", id: "tn", inputmode: "numeric", maxlength: "12", value: r.q.get("no") || (last.no || ""), required: true });
    const ph = h("input", { type: "tel", id: "tp", maxlength: "20", value: last.phone || "", required: true });
    const out = h("div", {}), err = h("div", { class: "err", role: "alert" });
    view.append(h("div", { class: "panel", style: "max-width:560px;margin:auto" }, h("h1", { style: "font-size:22px" }, "تتبّع طلبك"),
      h("form", { onsubmit: async (e) => {
        e.preventDefault(); err.textContent = ""; out.textContent = "";
        try {
          const res = await fetch(C.ORDER_URL, { method: "POST", headers: { "Content-Type": "application/json", apikey: C.SUPABASE_ANON_KEY }, body: JSON.stringify({ action: "track", slug: SLUG, no: Number(no.value), phone: ph.value.replace(/[\s\-()]/g, "") }) });
          const j = await res.json();
          if (!j.ok) { err.textContent = ERR[j.err] || ERR.SERVER; return; }
          const order = ["new", "preparing", "out", "done"], i = order.indexOf(j.status);
          out.append(j.status === "cancelled" ? h("div", { class: "notice" }, "هذا الطلب ملغي.") : h("div", { class: "trk" }, order.map((s2, k) => h("div", { class: k <= i ? "on" : "" }, STATUS[s2]))),
            h("p", {}, "الإجمالي: ", h("b", {}, money(j.total)), " — الدفع عند الاستلام"));
        } catch (_) { err.textContent = ERR.SERVER; }
      } }, h("div", { class: "fld" }, h("label", { for: "tn" }, "رقم الطلب"), no), h("div", { class: "fld" }, h("label", { for: "tp" }, "رقم الهاتف المستخدم في الطلب"), ph), err, h("button", { class: "btn acc", type: "submit" }, "عرض الحالة")), out));
  }
  function privacyView() {
    view.textContent = "";
    view.append(h("article", { class: "panel", style: "max-width:760px;margin:auto" }, h("h1", { style: "font-size:22px" }, "سياسة الخصوصية"),
      h("p", {}, "نجمع فقط ما يلزم لتوصيل طلبك: الاسم (اختياري)، رقم الهاتف، العنوان، الملاحظات، والمنتجات المطلوبة."),
      h("p", {}, "نستخدم هذه البيانات للتواصل معك وتوصيل الطلب فقط، ولا نبيعها ولا نشاركها مع جهة إعلانية."),
      h("p", {}, "تُحذف بيانات الطلبات تلقائياً بعد المدة التي يحددها المتجر. وتُحفظ السلة وبيانات التوصيل في متصفحك أنت لتسهيل طلبك القادم، ويمكنك حذفها بمسح بيانات الموقع من المتصفح."),
      h("p", {}, "الدفع عند الاستلام فقط؛ لا نطلب منك أي بيانات بطاقة أو حساب بنكي."),
      shop && shop.phone ? h("p", {}, "لطلب حذف بيانات طلب معيّن تواصل مع المتجر على: " + shop.phone) : null,
      h("a", { class: "btn ghost", href: "#/" }, "العودة للمتجر")));
  }

  // ---------- التشغيل ----------
  async function render(soft) {
    const my = ++busy;
    if (!shop) return;
    const r = route(), p0 = r.parts[0] || "";
    drawHeader(); drawCount();
    window.scrollTo(0, 0);
    const needs = ["privacy", "track", "done"].indexOf(p0) < 0;
    if (needs && !branches.length) { view.textContent = ""; view.append(h("div", { class: "empty" }, "المتجر قيد الإعداد. عُد لاحقاً.")); return; }
    if (needs && !openBr().length) { view.textContent = ""; view.append(h("div", { class: "empty" }, "كل الفروع مغلقة حالياً. عُد لاحقاً.")); return; }
    if (p0 === "cart") await cartView(my);
    else if (p0 === "checkout") await checkoutView(my);
    else if (p0 === "done") doneView(r.parts[1] || "");
    else if (p0 === "track") trackView(r);
    else if (p0 === "privacy") privacyView();
    else { if (!cats.length) { await loadCats(); drawHeader(); } if (my === busy) await home(r, my); }
  }
  function fatal(msg) {
    app.textContent = "";
    app.append(h("div", { class: "wrap" }, h("div", { class: "panel done" }, h("h1", {}, msg), h("p", {}, "تأكد من الرابط الذي أرسله لك المتجر."))),
      h("footer", { class: "foot" }, h("a", { class: "cp", href: "https://www.atrakchi.com/", target: "_blank", rel: "noopener" }, "© داود الاطرقجي للاستشارات الهندسية — ", h("b", {}, "Smart SalesPro Atrakchi"))));
  }
  async function init() {
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(SLUG)) return fatal("رابط المتجر غير مكتمل");
    let ok = false; try { ok = await loadShop(); } catch (_) { return fatal("تعذّر الاتصال بالمتجر"); }
    if (!ok) return fatal("المتجر غير موجود أو غير مفعّل");
    shell(); fitName();
    window.addEventListener("hashchange", () => render());
    await render();
  }
  init();
})();
