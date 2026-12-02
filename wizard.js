document.addEventListener("DOMContentLoaded", () => {
  const OPT = {
    type: [["physical product", "📦 منتج"], ["used", "♻️ منتج مستعمل"], ["restaurant / food", "🍔 مطعم وأكل"], ["service", "🛠 خدمة"], ["mobile app", "📱 تطبيق"], ["real estate", "🏠 عقار"], ["fashion / clothing", "👗 ملابس وموضة"], ["beauty / cosmetics", "💄 تجميل"]],
    lang: [["darija", "الدارجة الجزائرية"], ["mix", "دارجة + فرنسية"], ["fusha", "الفصحى"]],
    tone: [["energetic", "🔥 حماسي"], ["luxury", "💎 فاخر"], ["funny", "😄 فكاهي"], ["emotional", "❤️ عاطفي"], ["urgent limited offer", "⏳ عاجل"]],
    style: [["cinematic commercial", "🎬 سينمائي"], ["UGC handheld authentic", "📱 عفوي UGC"], ["minimal clean studio", "⚪ بسيط ونظيف"], ["vibrant colorful", "🌈 ألوان زاهية"]],
    people: [["with people", "👥 مع أشخاص"], ["no people, product only", "📦 المنتج فقط"]],
    mode: [["voice", "🎙 تعليق صوتي"], ["dialogue", "💬 حوار بين شخصين"]],
    ratio: [["9:16", "9:16 ستوري"], ["16:9", "16:9 عرضي"], ["1:1", "1:1 مربع"]],
    dur: [["10", "10 ثوانٍ"], ["20", "20 ثانية"], ["30", "30 ثانية"], ["40", "40 ثانية"]],
    ucond: [["excellent", "ممتازة"], ["good", "جيدة"], ["fair", "متوسطة"], ["has clear defects", "بها عيوب واضحة"]],
    uuse: [["أقل من سنة", "أقل من سنة"], ["من سنة إلى سنتين", "سنة إلى سنتين"], ["أكثر من سنتين", "أكثر من سنتين"]],
    disc: [["", "بدون"], ["10", "10%"], ["20", "20%"], ["30", "30%"]]
  };
  OPT.drel = [...$("#drel").options].map(o => [o.value, o.textContent]);
  OPT.aud = [["women", "👩 نساء"], ["men", "👨 رجال"], ["youth", "🧑 شباب"], ["teens", "🎒 مراهقون"], ["kids", "🧒 أطفال"], ["moms", "🤱 أمهات"], ["families", "👨‍👩‍👧 عائلات"], ["students", "🎓 طلبة"], ["pros", "💼 موظفون ومهنيون"], ["business", "🏪 أصحاب المشاريع"], ["all", "🌍 الجميع"]];
  const AUDTXT = { women: "النساء", men: "الرجال", youth: "الشباب", teens: "المراهقون", kids: "الأطفال", moms: "الأمهات", families: "العائلات", students: "الطلبة", pros: "الموظفون والمهنيون", business: "أصحاب المشاريع والمحلات", all: "عامة الجمهور" };
  const EXTRAS = ["توصيل لكل الولايات", "الدفع عند الاستلام", "توصيل مجاني", "كمية محدودة"];
  const PREF_IDS = ["lang", "tone", "style", "people", "mode", "ratio", "dur"];
  let pg = 0, pages = [], ai = null, aiSet = new Set(), probs = [], probSel = new Set(), extras = new Set(), disc = "", price = "", skipPhotos = false, analyzed = false, audSel = new Set(), audExtra = "";

  const val = id => $("#" + id).value;
  const setv = (id, v) => { $("#" + id).value = v; saveDraft(); toggleUsed(); };
  const lab = (f, v) => { const o = (OPT[f] || []).find(x => x[0] === v); return o ? o[1] : v; };
  const wzMsg = (t, err) => { const m = $("#wzMsg"); m.textContent = t || ""; m.style.color = err ? "var(--r)" : ""; };
  const buildPages = () => ["photos", ...(ai ? ["ai"] : []), "type", "product", "audience", "problems", "style", "look", ...(val("mode") === "dialogue" ? ["rel"] : []), ...(val("type") === "used" ? ["used"] : []), "format", "offer", "summary"];
  const grp = (field, title, opts, cls) => `<div class="grp">${title}${aiSet.has(field) ? '<span class="ai">✨ اقتراح Gemini</span>' : ""}</div><div class="opts ${cls || ""}">${opts.map(o => `<button class="opt${val(field) === o[0] ? " on" : ""}" data-set="${field}|${esc(o[0])}">${o[1]}</button>`).join("")}</div>`;
  const thumbs = () => imgs.length ? `<div class="wzth">${imgs.map((x, i) => `<figure><img src="${x.t}" alt=""><b>#${i + 1}</b><button data-wrm="${i}" aria-label="حذف">✕</button></figure>`).join("")}</div>` : "";

  const V = {
    photos: () => `<h3>صورة المنتج</h3><p class="sub">التقط صورة أو ارفع صوراً (حتى 6). يتعرف Gemini على المنتج ويملأ بقية الخطوات تلقائياً، وتعدّل ما تريد.</p>
      <div class="wzph"><button class="main" data-act="cam">📷 التقاط صورة</button><button data-act="up">🖼 رفع من الهاتف</button></div>${thumbs()}
      <p class="mut" style="margin-top:12px">يمكنك إضافة صور من زوايا مختلفة بالضغط على الزرين أكثر من مرة.</p>
      <p style="margin-top:14px"><a href="#" data-act="skip" class="mut">المتابعة بدون صورة</a></p>`,
    ai: () => `<h3>✨ تعرّف Gemini على منتجك</h3><p class="sub">ملأ الخطوات التالية باقتراحات يمكنك تغييرها.</p>
      <div class="sumr"><span>الاسم</span><span>${esc(val("name"))}</span></div><div class="sumr"><span>النوع</span><span>${lab("type", val("type"))}</span></div>${val("desc") ? `<p class="mut" style="margin:8px 2px">${esc(val("desc"))}</p>` : ""}
      <div class="row" style="margin-top:16px"><button class="main" data-act="accept">✨ قبول الاقتراحات وتوليد مباشرة</button></div>
      <p class="mut" style="margin-top:10px">أو اضغط «التالي» لمراجعة الخطوات وتعديلها.</p>`,
    type: () => `<h3>ما نوع الإعلان؟</h3>${grp("type", "", OPT.type)}`,
    product: () => `<h3>المنتج</h3><p class="sub">${aiSet.has("name") ? '<span class="ai">✨ اقتراح Gemini</span> ' : ""}عدّل الاسم والوصف إن أردت.</p>
      <label>اسم المنتج أو الخدمة<input data-in="name" value="${esc(val("name"))}"></label>
      <label>وصف قصير (اختياري)<textarea data-in="desc" rows="4">${esc(val("desc"))}</textarea></label>`,
    audience: () => `<h3>لمن الإعلان؟</h3><p class="sub">اختر الفئة المستهدفة، ويمكن اختيار أكثر من فئة.</p>${aiSet.has("aud") ? '<div class="grp" style="margin-top:0"><span class="ai">✨ اقتراح Gemini</span></div>' : ""}
      <div class="opts">${OPT.aud.map(o => `<button class="opt${audSel.has(o[0]) ? " on" : ""}" data-aud="${o[0]}">${o[1]}</button>`).join("")}</div>
      <label>فئة أخرى (اختياري)<input data-in="audExtra" value="${esc(audExtra)}" placeholder="مثال: أصحاب السيارات"></label>`,
    problems: () => `<h3>ما المشكلة التي يحلها المنتج؟</h3><p class="sub">اختر واحدة أو أكثر ليبدأ الإعلان بها (اختياري).${aiSet.has("problems") ? ' <span class="ai">✨ اقتراحات Gemini</span>' : ""}</p>
      <div class="opts one">${probs.map((p, i) => `<button class="opt${probSel.has(i) ? " on" : ""}" data-tog="${i}">${esc(p)}</button>`).join("")}</div>
      <div class="addrow"><input id="wzProbIn" placeholder="أضف مشكلة أخرى"><button data-act="addprob">+ إضافة</button></div>`,
    style: () => `<h3>أسلوب الإعلان</h3>${grp("lang", "اللغة", OPT.lang, "three")}${grp("tone", "النبرة", OPT.tone)}`,
    look: () => `<h3>الشكل</h3>${grp("mode", "طريقة العرض", OPT.mode)}${grp("style", "الأسلوب البصري", OPT.style)}${grp("people", "الأشخاص", OPT.people)}`,
    rel: () => `<h3>الحوار</h3>${grp("drel", "العلاقة بين الشخصين", OPT.drel)}<div class="grid"><label>اسم الأول (اختياري)<input data-in="dnameA" value="${esc(val("dnameA"))}"></label><label>اسم الثاني (اختياري)<input data-in="dnameB" value="${esc(val("dnameB"))}"></label></div>`,
    used: () => `<h3>المنتج المستعمل</h3><p class="sub">سيُظهر الإعلان المنتج كما هو دون إخفاء العيوب.</p>${grp("ucond", "الحالة العامة", OPT.ucond)}${grp("uuse", "مدة الاستعمال", OPT.uuse, "three")}
      <div class="grp">العيوب الظاهرة${aiSet.has("udef") ? '<span class="ai">✨ اقتراح Gemini</span>' : ""}</div><textarea data-in="udef" rows="4">${esc(val("udef"))}</textarea>
      <div class="row"><button data-act="defects">🔍 فحص العيوب من الصور</button></div>`,
    format: () => `<h3>المدة والصيغة</h3>${grp("dur", "المدة", OPT.dur)}${grp("ratio", "الصيغة", OPT.ratio, "three")}`,
    offer: () => `<h3>العرض والسعر</h3><p class="sub">كل شيء هنا اختياري.</p><div class="grp">التخفيض</div><div class="opts four">${OPT.disc.map(o => `<button class="opt${disc === o[0] ? " on" : ""}" data-disc="${o[0]}">${o[1]}</button>`).join("")}</div>
      <div class="grp">أبرز في الإعلان</div><div class="opts">${EXTRAS.map(x => `<button class="opt${extras.has(x) ? " on" : ""}" data-ext="${esc(x)}">${x}</button>`).join("")}</div>
      <label>سعر المنتج بالدينار<input type="number" inputmode="numeric" data-in="price" value="${esc(price)}"></label>`,
    summary: () => {
      const rows = [["الصور", imgs.length ? imgs.length + " صورة" : "بدون", "photos"], ["النوع", lab("type", val("type")), "type"], ["الاسم", val("name") || "—", "product"], ["الفئة المستهدفة", audText() || "—", "audience"], ["المشاكل", probSel.size ? probSel.size + " محددة" : "بدون", "problems"], ["اللغة", lab("lang", val("lang")), "style"], ["النبرة", lab("tone", val("tone")), "style"], ["العرض", lab("mode", val("mode")), "look"], ["الأسلوب", lab("style", val("style")), "look"], ["الأشخاص", lab("people", val("people")), "look"], ["المدة", val("dur") + " ثانية", "format"], ["الصيغة", val("ratio"), "format"], ["العرض الترويجي", offerText() || "بدون", "offer"]];
      return `<h3>الملخص</h3><p class="sub">اضغط أي سطر لتعديله، ثم ولّد الإعلان.</p>${rows.map(r => `<div class="sumr" data-jump="${r[2]}"><span>${r[0]}</span><span>${esc(r[1])}</span></div>`).join("")}`;
    }
  };
  const audText = () => { const l = [...audSel].filter(k => AUDTXT[k]).map(k => AUDTXT[k]); if (audExtra.trim()) l.push(audExtra.trim()); return l.join("، "); };
  const offerText = () => [price ? "السعر " + price + " دج" : "", disc ? "تخفيض " + disc + "%" : "", ...extras].filter(Boolean).join(" — ");

  function render() {
    const id = pages[pg]; $("#wzBody").innerHTML = V[id](); $("#wzBody").scrollTop = 0;
    $("#wzStep").textContent = (pg + 1) + " / " + pages.length; $("#wzBar").style.width = Math.round(pg / Math.max(1, pages.length - 1) * 100) + "%";
    $("#wzBack").style.visibility = pg ? "visible" : "hidden";
    $("#wzNext").textContent = id === "summary" ? "✨ توليد الإعلان" : "التالي"; $("#wzNext").disabled = false; $("#wzBack").disabled = false;
  }
  const refresh = () => { const id = pages[pg]; pages = buildPages(); pg = Math.max(0, pages.indexOf(id)); render(); };

  /* ---- Gemini auto-analysis ---- */
  const PROMPT = `You are analyzing photos for a short video ad aimed at Algerian customers. The photos are numbered #1, #2, ... in the order given.
Look ONLY at what is visible. Never invent brand names, specifications, prices or features you cannot see. Return ONLY JSON:
{"name":string (short product name in Arabic, max 6 words),
"type":one of ["physical product","used","restaurant / food","service","mobile app","real estate","fashion / clothing","beauty / cosmetics"] (use "used" only when the item clearly shows wear, scratches or signs of previous use),
"desc":string (one or two Arabic sentences describing only what is visible),
"audience_ids":[1 to 3 ids of the likely target audience, chosen from ["women","men","youth","teens","kids","moms","families","students","pros","business","all"]],
"problems":[3 to 5 strings in Arabic, each written as "problem → how this kind of product solves it", plausible for this product type, with no medical or miraculous claims],
"tone":one of ["energetic","luxury","funny","emotional","urgent limited offer"],
"style":one of ["cinematic commercial","UGC handheld authentic","minimal clean studio","vibrant colorful"],
"people":one of ["with people","no people, product only"],
"condition":one of ["excellent","good","fair","has clear defects"] (only when type is "used"),
"defects":[Arabic strings, each ending with the image number like (#1)] (only when type is "used", only defects clearly visible),
"dialogue_rel":one of ["a customer and a shop seller","two male friends","two female friends","a young man and a young woman who are friends","a husband and a wife","a mother and her adult daughter"]}`;
  const inSet = (f, v) => OPT[f].some(o => o[0] === v);
  function applyAI(d) {
    const put = (id, v, flag) => { setv(id, v); if (flag) aiSet.add(flag); };
    if (d.type && inSet("type", d.type)) put("type", d.type, "type");
    if (d.name) put("name", String(d.name).slice(0, 60), "name");
    if (d.desc) put("desc", String(d.desc).slice(0, 400), "desc");
    const ids = Array.isArray(d.audience_ids) ? d.audience_ids.filter(k => AUDTXT[k]).slice(0, 3) : [];
    if (ids.length) { audSel = new Set(ids); aiSet.add("aud"); } else if (d.audience) { audExtra = String(d.audience).slice(0, 80); aiSet.add("aud"); }
    setv("aud", audText());
    if (d.tone && inSet("tone", d.tone)) put("tone", d.tone, "tone");
    if (d.style && inSet("style", d.style)) put("style", d.style, "style");
    if (d.people && inSet("people", d.people)) put("people", d.people, "people");
    if (d.dialogue_rel && inSet("drel", d.dialogue_rel)) put("drel", d.dialogue_rel, "drel");
    probs = Array.isArray(d.problems) ? d.problems.slice(0, 6).map(String) : []; probSel = new Set(probs.slice(0, 2).map((_, i) => i)); if (probs.length) aiSet.add("problems");
    if (val("type") === "used") {
      if (d.condition && inSet("ucond", d.condition)) put("ucond", d.condition, "ucond");
      if (Array.isArray(d.defects) && d.defects.length) put("udef", d.defects.map(String).join("\n"), "udef");
    }
    ai = d;
  }
  async function analyze() {
    $("#wzBody").innerHTML = `<h3><span class="spin"></span>Gemini يحلل الصور…</h3><p class="sub">يتعرف على المنتج ويقترح الإعدادات، وقد يستغرق بضع ثوانٍ.</p>`;
    $("#wzNext").disabled = true; $("#wzBack").disabled = true;
    try {
      const parts = [];
      for (let i = 0; i < imgs.length; i++) { parts.push({ text: "Image #" + (i + 1) + ":" }); parts.push({ inlineData: { mimeType: "image/jpeg", data: await imgB64(imgs[i].f, 768, .8) } }); }
      parts.push({ text: PROMPT });
      const model = $("#mText").value || "gemini-2.5-flash";
      const j = await withKeys("kText", k => gem(`models/${model}:generateContent`, { contents: [{ parts }], generationConfig: { responseMimeType: "application/json", temperature: .4 } }, k));
      analyzed = true;
      applyAI(JSON.parse(j.candidates[0].content.parts.map(p => p.text || "").join("").replace(/```json|```/g, "").trim()));
      return true;
    } catch (e) { wzMsg("تعذر تحليل الصور: " + errText(e) + ". تابع باختيار الخيارات يدوياً.", true); return false; }
  }

  /* ---- navigation ---- */
  async function next() {
    const id = pages[pg]; wzMsg("");
    if (id === "photos") {
      if (!imgs.length && !skipPhotos) return wzMsg("أضف صورة، أو اضغط «المتابعة بدون صورة».", true);
      if (imgs.length && !ai && !analyzed) {
        if (!keys("kText").length) { wzMsg("لا يوجد مفتاح Gemini. أضفه من الإعدادات لتفعيل التعرف التلقائي، أو تابع يدوياً.", true); pg = pages.indexOf("type"); return render(); }
        const ok = await analyze(); if (ok) snap(); pages = buildPages(); pg = ok ? pages.indexOf("ai") : pages.indexOf("type"); return render();
      }
    }
    if (id === "summary") return generateNow();
    pg = Math.min(pages.length - 1, pg + 1); render();
  }
  async function snap() {
    if (!imgs.length && !val("name").trim()) return;
    try {
      if (!window.__draftId) window.__draftId = Date.now().toString(36);
      for (const x of imgs) if (!x.p) x.p = await imgB64(x.f, 800, .8);
      const old = await DB.get(window.__draftId).catch(() => null);
      await DB.put({ id: window.__draftId, draft: true, name: val("name").trim() || "مسودة بدون اسم", created: (old && old.created) || Date.now(), updated: Date.now(),
        form: Object.fromEntries(FIELDS.map(k => [k, val(k)])), thumbs: imgs.map(x => x.t.split(",")[1]), photos: imgs.map(x => x.p), images: [], shots: [],
        wz: { probs, sel: [...probSel], extras: [...extras], disc, price, aud: [...audSel], audExtra } });
      renderProjects();
    } catch (e) { }
  }
  async function generateNow() {
    if (!val("name").trim()) { pg = pages.indexOf("product"); render(); return wzMsg("اكتب اسم المنتج أولاً.", true); }
    setv("prob", [...probSel].map(i => probs[i]).join("\n"));
    if (audSel.size || audExtra.trim()) setv("aud", audText());
    setv("offer", offerText()); if (val("type") === "used") setv("uprice", price ? price + " دج" : "");
    S.set("wzPrefs", Object.fromEntries(PREF_IDS.map(k => [k, val(k)])));
    await snap(); closeWz(); $("#btnGen").click();
  }
  function closeWz() { $("#wz").classList.remove("on"); }
  window.openWizard = () => {
    ai = null; aiSet = new Set(); probs = []; probSel = new Set(); extras = new Set(); disc = ""; price = ""; skipPhotos = false; analyzed = false; audSel = new Set(); audExtra = ""; window.__draftId = null; wzMsg("");
    const p = S.get("wzPrefs", null); if (p) PREF_IDS.forEach(k => { if (p[k] !== undefined) $("#" + k).value = p[k]; });
    saveDraft(); toggleUsed(); pages = buildPages(); pg = 0; $("#wz").classList.add("on"); render();
  };

  window.resumeDraft = p => {
    newProject();
    FIELDS.forEach(k => { if (p.form && p.form[k] !== undefined) $("#" + k).value = p.form[k]; });
    imgs.length = 0;
    (p.photos || []).forEach((b, i) => { const bin = atob(b), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); imgs.push({ f: new File([u], "photo-" + (i + 1) + ".jpg", { type: "image/jpeg", lastModified: i }), t: "data:image/jpeg;base64," + ((p.thumbs || [])[i] || b), p: b }); });
    renderGallery(imgs.map(x => x.t), [], true);
    const z = p.wz || {}; probs = z.probs || []; probSel = new Set(z.sel || []); extras = new Set(z.extras || []); disc = z.disc || ""; price = z.price || ""; audSel = new Set(z.aud || []); audExtra = z.audExtra || "";
    ai = null; aiSet = new Set(); analyzed = true; skipPhotos = !imgs.length; window.__draftId = p.id;
    saveDraft(); toggleUsed(); pages = buildPages(); pg = pages.indexOf("summary"); wzMsg("تمت استعادة المسودة، راجع الملخص ثم ولّد الإعلان."); $("#wz").classList.add("on"); render();
  };

  /* ---- events ---- */
  $("#wzNext").onclick = next;
  $("#wzBack").onclick = () => { wzMsg(""); if (pg) { pg--; render(); } };
  $("#wzx").onclick = async () => { closeWz(); await snap(); window.__draftId = null; };
  document.addEventListener("visibilitychange", () => { if (document.hidden && $("#wz").classList.contains("on")) snap(); });
  $("#wzCam").onchange = $("#wzUp").onchange = async e => { const n = imgs.length; await addImages(e.target.files); e.target.value = ""; if (imgs.length === n) wzMsg("تعذرت إضافة الصورة.", true); ai = null; analyzed = false; pages = buildPages(); render(); };
  $("#wzBody").addEventListener("input", e => {
    const k = e.target.dataset.in; if (!k) return;
    if (k === "price") price = e.target.value; else if (k === "audExtra") { audExtra = e.target.value; aiSet.delete("aud"); setv("aud", audText()); } else { $("#" + k).value = e.target.value; saveDraft(); aiSet.delete(k); }
  });
  $("#wzBody").addEventListener("click", async e => {
    const t = e.target.closest("button, a, .sumr"); if (!t) return; const d = t.dataset;
    if (d.set) { const i = d.set.indexOf("|"), f = d.set.slice(0, i), v = d.set.slice(i + 1); aiSet.delete(f); setv(f, v); return refresh(); }
    if (d.tog != null) { const i = +d.tog; probSel.has(i) ? probSel.delete(i) : probSel.add(i); return render(); }
    if (d.disc != null) { disc = d.disc; return render(); }
    if (d.ext) { extras.has(d.ext) ? extras.delete(d.ext) : extras.add(d.ext); return render(); }
    if (d.wrm != null) { imgs.splice(+d.wrm, 1); renderGallery(imgs.map(x => x.t), [], true); ai = null; pages = buildPages(); return render(); }
    if (d.jump) { pg = Math.max(0, pages.indexOf(d.jump)); return render(); }
    if (d.aud) { if (d.aud === "all") audSel = audSel.has("all") ? new Set() : new Set(["all"]); else { audSel.delete("all"); audSel.has(d.aud) ? audSel.delete(d.aud) : audSel.add(d.aud); } aiSet.delete("aud"); setv("aud", audText()); return render(); }
    if (d.act === "cam") return $("#wzCam").click();
    if (d.act === "up") return $("#wzUp").click();
    if (d.act === "skip") { e.preventDefault(); skipPhotos = true; pg = pages.indexOf("type"); return render(); }
    if (d.act === "accept") return generateNow();
    if (d.act === "addprob") { const inp = $("#wzProbIn"), v = inp.value.trim(); if (v) { probs.push(v); probSel.add(probs.length - 1); } return render(); }
    if (d.act === "defects") { await detectDefects(); const el = $("#wzBody textarea[data-in=udef]"); if (el) el.value = val("udef"); return; }
  });
});
