const VERSION = "2.7.0";
const API = "https://generativelanguage.googleapis.com/v1beta/";
const $ = s => document.querySelector(s);
const S = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("bup_" + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem("bup_" + k, JSON.stringify(v)); }
};
const VOICES = "Zephyr:مشرق,Puck:مرح,Charon:إخباري,Kore:حازم,Fenrir:حماسي,Leda:شبابي,Orus:حازم,Aoede:خفيف,Callirrhoe:مريح,Autonoe:مشرق,Enceladus:هامس,Iapetus:واضح,Umbriel:مريح,Algieba:ناعم,Despina:ناعم,Erinome:واضح,Algenib:خشن,Rasalgethi:إخباري,Laomedeia:مرح,Achernar:هادئ,Alnilam:حازم,Schedar:متوازن,Gacrux:ناضج,Pulcherrima:مباشر,Achird:ودود,Zubenelgenubi:عفوي,Vindemiatrix:لطيف,Sadachbia:حيوي,Sadaltager:عليم,Sulafat:دافئ".split(",");
const LANGS = {
  darija: "Algerian Darija (الدارجة الجزائرية) exactly as spoken on the street in Algeria, written in Arabic script",
  mix: "Algerian Darija mixed with common French words, the way Algerians really speak, written in Arabic script (French words may stay in Latin letters)",
  fusha: "simple Modern Standard Arabic"
};
let shots = [], audioBlob = null, clips = [], ff = null, imgs = [], dlgMode = false, segPcm = [];

function msg(t, err) { const s = $("#status"); s.textContent = t; s.className = err ? "err" : ""; s.hidden = !t; }
const keys = n => (S.get(n, "") || "").split(/\s+/).filter(Boolean);
const rot = { kText: 0, kAudio: 0 }, cool = {};

async function gem(path, body, key, method = "POST") {
  let r;
  try {
    r = await fetch(API + path + (path.includes("?") ? "&" : "?") + "key=" + key, {
      method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined
    });
  } catch (err) { const ne = new Error("تعذر الاتصال بخادم Gemini، تحقق من الإنترنت."); ne.status = 0; throw ne; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error?.message || r.statusText); e.status = r.status; throw e; }
  return j;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const retryMs = e => { const m = /retry in ([\d.]+)s/i.exec(e.message || "") || /"retryDelay":\s*"(\d+)s"/.exec(e.message || ""); return m ? Math.ceil(parseFloat(m[1]) * 1000) + 500 : 60000; };
async function withKeys(pool, fn, tag = "") {
  const ks = keys(pool);
  if (!ks.length) { const e = new Error("أضف مفتاحاً واحداً على الأقل من الإعدادات."); e.fatal = true; throw e; }
  let last = null, tried = 0, wait = 0;
  for (let i = 0; i < ks.length; i++) {
    const idx = (rot[pool] + i) % ks.length, k = ks[idx], ck = k + "|" + tag, until = Math.max(cool[k] || 0, cool[ck] || 0);
    if (until > Date.now()) { wait = Math.max(wait, until - Date.now()); continue; }
    tried++;
    for (let attempt = 0; attempt < 2; attempt++) {
      try { const r = await fn(k); rot[pool] = idx; return r; }
      catch (e) {
        last = e; const t = e.message || "";
        if (e.status === 503 || e.status === 500 || /overloaded|unavailable/i.test(t)) { if (attempt === 0) { await sleep(1500); continue; } break; }
        if (e.status === 429) { e.quota = true; cool[ck] = Date.now() + (/limit:\s*0|PerDay|per day/i.test(t) ? 6 * 3600e3 : Math.min(retryMs(e), 90e3)); break; }
        if (e.status === 403 || (e.status === 400 && /API key|API_KEY/i.test(t))) { e.badKey = true; cool[k] = Date.now() + 10 * 60e3; break; }
        throw e;
      }
    }
  }
  if (last) throw last;
  const e = new Error("كل المفاتيح في انتظار قصير بسبب حد الطلبات (نحو " + Math.ceil(wait / 1000) + " ثانية)."); e.status = 429; e.quota = true; throw e;
}
const modelScore = n => (/flash/.test(n) ? 100 : 0) - (/lite/.test(n) ? 10 : 0) - (/preview|exp|thinking|latest/.test(n) ? 30 : 0) - (/pro/.test(n) ? 20 : 0) + (parseFloat((/gemini-(\d+(?:\.\d+)?)/.exec(n) || [0, 0])[1]) || 0);
const bestOf = list => [...list].sort((x, y) => modelScore(y) - modelScore(x))[0];
function textModels() {
  const list = (S.get("mods", { t: [] }).t || []), ranked = [...list].sort((x, y) => modelScore(y) - modelScore(x)).slice(0, 3);
  return [...new Set([$("#mText").value, ...ranked, "gemini-flash-latest", "gemini-2.5-flash", "gemini-2.0-flash"].filter(Boolean))];
}
function ttsModels() {
  const list = (S.get("mods", { s: [] }).s || []);
  return [...new Set([$("#mTTS").value, ...list.filter(n => /flash/.test(n)), ...list, "gemini-2.5-flash-preview-tts"].filter(Boolean))];
}
function failText(att) {
  const kind = x => x.status === 429 ? (/limit:\s*0/i.test(x.text) ? "غير متاح في الباقة المجانية" : /PerDay|per day/i.test(x.text) ? "انتهت حصة اليوم" : "تجاوز حد الطلبات") : x.status === 503 || x.status === 500 ? "الخدمة مزدحمة" : x.status === 404 ? "النموذج غير متوفر" : x.status === 403 || /API key|API_KEY/i.test(x.text) ? "المفتاح غير صالح" : x.status === 400 ? "طلب مرفوض" : "خطأ";
  const all = k => att.every(x => k(x));
  let tip = "";
  if (all(x => x.status === 503 || x.status === 500)) tip = "خدمة Gemini مزدحمة الآن، أعد المحاولة بعد لحظات.";
  else if (att.some(x => x.status === 429 && /PerDay|per day|limit:\s*0/i.test(x.text))) tip = "انتهت الحصة المجانية لبعض النماذج. جرّب لاحقاً أو أضف مفتاحاً من حساب Google آخر.";
  else if (att.some(x => x.status === 429)) tip = "تجاوزت حد الطلبات في الدقيقة. انتظر دقيقة أو أضف مفاتيح أخرى.";
  else if (att.some(x => x.status === 403 || /API key|API_KEY/i.test(x.text))) tip = "المفتاح غير صالح أو غير مسموح. تحقق منه في الإعدادات (زر اختبار المفاتيح).";
  return "تعذر الاتصال بـ Gemini" + (tip ? ": " + tip : ".") + "\n" + att.slice(0, 4).map(x => "• " + x.m + " — " + kind(x) + " (" + (x.status || "؟") + ")").join("\n") + (att[0] ? "\nالتفاصيل: " + String(att[0].text).slice(0, 110) : "");
}
async function callModels(pool, models, body) {
  const att = [];
  for (const m of models.slice(0, 5)) {
    try { return await withKeys(pool, k => gem(`models/${m}:generateContent`, body, k), m); }
    catch (e) {
      if (e.fatal || e.status === 0) throw e;
      att.push({ m, status: e.status, text: e.message || "" });
      if (e.badKey) break;
      const specific = [429, 503, 500, 404].includes(e.status) || (e.status === 400 && /JSON mode|response_mime_type|responseMimeType|not supported|modality/i.test(e.message || ""));
      if (!specific) throw e;
    }
  }
  const err = new Error(failText(att)); err.attempts = att; throw err;
}
const genText = body => callModels("kText", textModels(), body);
function textOf(j) {
  const c = j.candidates && j.candidates[0];
  if (!c || !c.content || !c.content.parts) throw new Error("لم يُرجع Gemini نصاً (" + ((j.promptFeedback && j.promptFeedback.blockReason) || (c && c.finishReason) || "رد فارغ") + ")، جرّب صوراً أو وصفاً مختلفاً.");
  return c.content.parts.map(p => p.text || "").join("");
}

/* ---------- Settings ---------- */
function fillSel(sel, list, cur) {
  sel.innerHTML = list.map(m => `<option>${m}</option>`).join("");
  if (cur && list.includes(cur)) sel.value = cur;
}
function initModels() {
  fillSel($("#mText"), S.get("mods", { t: ["gemini-2.5-flash"] }).t, S.get("mText"));
  fillSel($("#mTTS"), S.get("mods", { s: ["gemini-2.5-flash-preview-tts"] }).s || ["gemini-2.5-flash-preview-tts"], S.get("mTTS"));
}
async function loadModels() {
  msg("جاري جلب النماذج…");
  const pool = keys("kText").length ? "kText" : "kAudio";
  const j = await withKeys(pool, k => gem("models?pageSize=200", null, k, "GET"));
  const all = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent")).map(m => m.name.replace("models/", ""));
  const bad = /tts|image|embed|live|audio|aqa|robotics|computer|veo|imagen/;
  const t = all.filter(n => n.startsWith("gemini") && !bad.test(n));
  const s = all.filter(n => /tts/.test(n));
  S.set("mods", { t: t.length ? t : ["gemini-2.5-flash"], s: s.length ? s : ["gemini-2.5-flash-preview-tts"] });
  if (!t.includes(S.get("mText"))) S.set("mText", bestOf(t.length ? t : ["gemini-2.5-flash"]));
  if (!s.includes(S.get("mTTS"))) S.set("mTTS", bestOf(s.length ? s : ["gemini-2.5-flash-preview-tts"]));
  initModels(); msg("");
}
async function testKeys() {
  const out = $("#testOut"); out.innerHTML = "";
  for (const n of ["kText", "kAudio"]) {
    const ks = (($("#" + n).value) || "").split(/\s+/).filter(Boolean);
    for (const k of ks) {
      let ok = true, m = "";
      try { await gem("models?pageSize=1", null, k, "GET"); } catch (e) { ok = false; m = e.message.slice(0, 60); }
      out.innerHTML += `<div class="${ok ? "ok" : "bad"}">${n === "kText" ? "نص" : "صوت"} …${k.slice(-4)} ${ok ? "يعمل" : "✗ " + m}</div>`;
    }
  }
  if (!out.innerHTML) out.textContent = "لا توجد مفاتيح.";
}

/* ---------- Script generation ---------- */
async function imgB64(file, max = 1024, q = .85) {
  const b = await createImageBitmap(file).catch(() => createImageBitmap(file, { resizeWidth: max })), s = Math.min(1, max / Math.max(b.width, b.height));
  const c = document.createElement("canvas"); c.width = b.width * s; c.height = b.height * s;
  c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
  b.close && b.close();
  return c.toDataURL("image/jpeg", q).split(",")[1];
}
function buildPrompt(f, hasImg) {
  const n = f.dur / 10, used = f.type === "used", dlg = f.mode === "dialogue";
  return `You are a senior ad creative for the Algerian market. Create a ${f.dur}-second video ad.
Product: ${f.name}. Details: ${f.desc}. Category: ${used ? "USED / second-hand item" : f.type}. Audience: ${f.aud || "general Algerian public"}. Offer/CTA: ${f.offer || "invite viewers to order now"}.
Tone: ${f.tone}. Visual style: ${f.style}. ${f.people}.
${hasImg ? hasImg + " reference image(s) are attached, numbered #1 to #" + hasImg + " in the order given. Describe each one briefly in the images array (what it shows, e.g. front of the product, shop interior). Describe the exact look of the product/place inside style_bible so every shot keeps it identical. For each shot, refs lists the image numbers (1 to " + hasImg + ") the user should upload to Flow as reference for that shot: the 1 to 3 most relevant only, or an empty array if none fits." : "No reference images were attached, so refs must be an empty array and images an empty array."}
${used ? usedRules(f) : ""}${f.prob ? probRules(f) : ""}${dlg ? dialogRules(f) : ""}
Return ONLY JSON: {"title":string,"style_bible":string,"images":[string],"shots":[{"flow_prompt":string,"refs":[number],"shoot_yourself":boolean,"voiceover":string}],"caption":string}
Rules:
- Exactly ${n} shots of 10 seconds each. Structure: strong hook in the first 3 seconds, problem, product as the solution, benefits, then a clear call to action with the offer in the last shot.
- style_bible: one English paragraph (lighting, color palette, lens, product look) repeated inside every flow_prompt.
- flow_prompt: English, for Google Flow/Veo, aspect ratio ${f.ratio}. Describe action, camera movement, setting, lighting. ${dlg ? "No on-screen text and no music (speech is allowed only inside the dialogue block)." : "No on-screen text, no speech, no music."}
${dlg ? "- voiceover: always an empty string (the speech is written inside flow_prompt)." : `- voiceover: in ${LANGS[f.lang]}. Only 15 to 18 words per shot (each shot lasts 10 seconds and Darija is spoken fast, so the voiceover must fit in about 8.5 seconds), natural spoken ad copy, no stage directions.`}
- caption: a short social media caption in the same language with hashtags.`;
}
function readForm() {
  const g = id => $("#" + id).value.trim();
  return { name: g("name"), desc: g("desc"), aud: g("aud"), offer: g("offer"), type: g("type"), lang: g("lang"), tone: g("tone"), style: g("style"), people: g("people"), ratio: g("ratio"), dur: +g("dur"), ucond: g("ucond"), uuse: g("uuse"), udef: g("udef"), uwork: g("uwork"), ureason: g("ureason"), uprice: g("uprice"), udisc: g("udisc"), mode: g("mode"), drel: g("drel"), dnameA: g("dnameA"), dnameB: g("dnameB"), prob: g("prob") };
}
async function generate() {
  const f = readForm();
  if (!f.name) return msg("اكتب اسم المنتج أولاً.", true);
  $("#btnGen").disabled = true; msg("Gemini يكتب السيناريو…");
  try {
    const files = imgs.map(x => x.f), parts = [];
    for (let i = 0; i < files.length; i++) {
      parts.push({ text: "Image #" + (i + 1) + ":" });
      parts.push({ inlineData: { mimeType: "image/jpeg", data: await imgB64(files[i]) } });
    }
    parts.push({ text: buildPrompt(f, files.length) });
    const j = await genText({ contents: [{ parts }], generationConfig: { responseMimeType: "application/json", temperature: .9 } });
    const txt = textOf(j).replace(/```json|```/g, "").trim();
    const d = JSON.parse(txt);
    shots = d.shots; audioBlob = null; segPcm = []; dlgMode = f.mode === "dialogue"; resetAudioUI();
    const thumbsArr = [], photosArr = [];
    for (const x of files) { thumbsArr.push(await imgB64(x, 240, .7)); photosArr.push(await imgB64(x, 800, .8)); }
    cur = { id: window.__draftId || Date.now().toString(36), created: Date.now(), name: f.name, caption: d.caption || "", thumbs: thumbsArr, photos: photosArr, images: d.images || [], voice: $("#voice").value, form: Object.fromEntries(FIELDS.map(k => [k, $("#" + k).value])) };
    const saved = await saveCur(); S.set("curId", cur.id); window.__draftId = null; renderGallery(cur.thumbs.map(t => "data:image/jpeg;base64," + t), cur.images); renderShots(d); renderProjects(); msg(saved ? "" : "تم إنشاء السيناريو لكن تعذر حفظه في المشاريع: " + (window.__saveErr || ""), !saved);
  } catch (e) { msg("تعذر الإنشاء: " + e.message, true); }
  $("#btnGen").disabled = false;
}
function renderShots(d, quiet) {
  $("#shots").innerHTML = shots.map((s, i) => `<div class="shot"><b>لقطة ${i + 1}</b>
    <label>برومبت Flow${dlgMode ? " (يتضمن الحوار في آخره، عدّله هنا)" : ""}<textarea class="en" rows="${dlgMode ? 9 : 5}" data-i="${i}" data-k="flow_prompt">${s.flow_prompt}</textarea></label>${refsHtml(s)}${s.shoot_yourself ? `<div class="shoot">🎥 يُنصح بتصويرها بنفسك بهاتفك لأنها تُظهر العيوب أو التجربة الفعلية</div>` : ""}
    ${dlgMode ? "" : `<label>التعليق الصوتي<textarea rows="3" data-i="${i}" data-k="voiceover">${s.voiceover}</textarea></label>${segPcm[i] ? `<div class="row"><button data-regen="${i}">🔄 إعادة توليد صوت هذه الجملة</button><button data-play="${i}">▶ استمع</button><span class="rh mut"></span></div>` : ""}`}
    <button data-copy="${i}">نسخ البرومبت</button></div>`).join("");
  $("#cap").textContent = d.caption ? "الوصف المقترح: " + d.caption : "";
  ["secRes", "secAud", "secMerge"].forEach(id => $("#" + id).hidden = false);
  $("#secAud").hidden = dlgMode; $("#keepAudio").value = dlgMode ? "keep" : "replace";
  if (!quiet) $("#secRes").scrollIntoView({ behavior: "smooth" });
}

const COLORS = ["#d93a31", "#c77700", "#12805a", "#2563eb", "#7c3aed", "#be185d"];
function renderGallery(srcs, descs = [], rm = false) {
  $("#gallery").innerHTML = srcs.map((s, i) => `<figure><img src="${s}" alt=""><b style="background:${COLORS[i % 6]}">#${i + 1}</b><figcaption>${esc(descs[i] || "")}</figcaption>${rm ? `<button class="x" data-rm="${i}">✕</button>` : ""}</figure>`).join("");
}
const refsHtml = s => (s.refs && s.refs.length) ? `<div class="refs">ارفع كمرجع في Flow: ${s.refs.map(r => `<span class="tag" style="background:${COLORS[(r - 1) % 6]}">#${r}</span>`).join(" ")}</div>` : "";

async function addImages(fl) {
  const got = [...fl]; $("#img").value = "";
  if (!got.length) return;
  msg("جاري تحضير الصور…"); let added = 0; const bad = [];
  for (const f of got) {
    if (imgs.length >= 6) break;
    if (imgs.some(x => x.f.name === f.name && x.f.size === f.size && x.f.lastModified === f.lastModified)) continue;
    try { imgs.push({ f, t: "data:image/jpeg;base64," + await imgB64(f, 240, .7) }); added++; } catch (e) { bad.push(f.name); }
    renderGallery(imgs.map(x => x.t), [], true);
  }
  let t = "تمت إضافة " + added + " من " + got.length + " (المجموع " + imgs.length + "/6). لإضافة المزيد اضغط اختيار الملفات مرة أخرى.";
  if (bad.length) t += " تعذر قراءة: " + bad.join("، ");
  msg(t, bad.length > 0); setTimeout(() => msg(""), 6000);
}

const usedRules = f => `
THIS IS A USED, SECOND-HAND ITEM AND THE AD MUST BE COMPLETELY HONEST:
- Condition: ${f.ucond || "not specified"}. Time used: ${f.uuse || "not specified"}. Reason for selling: ${f.ureason || "not specified"}. Price: ${f.uprice || "not specified"}.
- Known defects (must be shown and mentioned, never hidden): ${f.udef || "none declared"}.
- What works / what does not: ${f.uwork || "not specified"}.
- Every flow_prompt must state that the item looks exactly like the reference image(s), keeps every scratch, stain, wear mark and dent, and must NOT be cleaned, polished, repaired, restyled, upgraded or made to look new. Use plain natural lighting with no glamour or beauty enhancement.
- One shot must be an honest close-up on the defects. Set "shoot_yourself" to true for shots that show defects or demonstrate the item working, because the seller should film them with their own phone (still write a flow_prompt as a fallback); false for the others.
- Voiceover: sincere and trustworthy, no exaggeration, never say "like new" unless the condition is excellent. Say the real defects out loud in a friendly honest way (in Darija for example "نقولك الحقيقة"), mention what works, the reason for selling and the price, and invite the buyer to inspect and test before buying.
- The caption ${f.udisc === "yes" ? "must end with a short note that the photos are real and the video was made with AI assistance" : "must stay honest about the condition"}.
`;
const probRules = f => `
PROBLEMS THE AUDIENCE FACES (one per line, optionally written as "problem → how the product solves it"):
${f.prob}
- The ad must raise these problems in the first seconds, then present the product as the solution. Never promise anything the product details do not support, and avoid medical, miraculous or exaggerated claims.
`;
const dialogRules = f => `
DIALOGUE MODE: the ad is a short conversation between two people (${f.drel}). Person A has the problem or asks the questions; person B answers and recommends the product. ${f.dnameA ? "Person A is called " + f.dnameA + ". " : ""}${f.dnameB ? "Person B is called " + f.dnameB + ". " : ""}If no names are given, use common Algerian first names.
The speech is generated by Veo inside Google Flow together with the video, so EACH flow_prompt must END with a dialogue block in exactly this format, with the spoken words in ${LANGS[f.lang]} written in Arabic script inside the quotes, 12 to 16 words in total per shot and at most 3 short turns:
Dialogue (spoken in ${f.lang === "fusha" ? "Modern Standard Arabic" : "Algerian Darija Arabic"}, speak exactly these words, natural voices, no subtitles, no music):
NAME_A (short voice description, e.g. young man, warm voice): "..."
NAME_B (short voice description): "..."
- Describe both people's looks (age, hair, clothing) identically inside style_bible and keep them identical in every shot. Show them in medium shots with their faces visible while they speak.
- Flow of the ad: in shot 1 person A states the problem within the first 3 seconds and B reacts; then B introduces the product as the solution with its real benefits, the price and the offer; the last shot ends with a clear call to action.
`;
const toggleUsed = () => { $("#usedBox").hidden = $("#type").value !== "used"; $("#dlgBox").hidden = $("#mode").value !== "dialogue"; };
async function detectDefects() {
  if (!imgs.length) return msg("أضف صور المنتج أولاً.", true);
  $("#btnDef").disabled = true; msg("Gemini يفحص الصور…");
  try {
    const parts = [];
    for (let i = 0; i < imgs.length; i++) { parts.push({ text: "Image #" + (i + 1) + ":" }); parts.push({ inlineData: { mimeType: "image/jpeg", data: await imgB64(imgs[i].f) } }); }
    parts.push({ text: "These are photos of a USED item being sold. In Arabic, list only the defects, wear, scratches, stains, dents or damage that are CLEARLY visible, one per line, each ending with the image number like (#1). Be accurate and neutral: never invent a defect and never hide one. If nothing is clearly visible write: لا توجد عيوب واضحة في الصور. Output plain lines only." });
    const j = await genText({ contents: [{ parts }] });
    const t = textOf(j).trim(), el = $("#udef");
    el.value = (el.value.trim() ? el.value.trim() + "\n" : "") + t;
    msg("راجع قائمة العيوب وعدّلها: قد يفوّت الذكاء الاصطناعي عيباً أو يخطئ.");
  } catch (e) { msg("تعذر الفحص: " + errText(e), true); }
  $("#btnDef").disabled = false;
}

/* ---------- Voice ---------- */
function wav(pcm, sr = 24000) {
  const b = new ArrayBuffer(44 + pcm.length), v = new DataView(b);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + pcm.length, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, pcm.length, true);
  new Uint8Array(b, 44).set(pcm);
  return new Blob([b], { type: "audio/wav" });
}
async function ttsPcm(text) {
  const f = readForm(), voice = $("#voice").value;
  const style = `Read this Algerian advertisement in a ${f.tone} tone with a natural Algerian accent, at a brisk, lively advertising pace, with short pauses between sentences: `;
  const j = await callModels("kAudio", ttsModels(), {
    contents: [{ parts: [{ text: style + text }] }],
    generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } }
  });
  const pi = j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts.find(p => p.inlineData);
  if (!pi) throw new Error("لم يُرجع Gemini صوتاً، أعد المحاولة.");
  return Uint8Array.from(atob(pi.inlineData.data), c => c.charCodeAt(0));
}
const tts = async text => wav(await ttsPcm(text));
async function ttsRetry(text) {
  for (let k = 0; ; k++) {
    try { return await ttsPcm(text); }
    catch (e) {
      const att = e.attempts || [], wait = Math.max(0, ...att.filter(x => x.status === 429).map(x => retryMs({ message: x.text })));
      if (k >= 2 || !att.length || !att.every(x => x.status === 429) || wait > 70000) throw e;
      for (let s = Math.ceil(wait / 1000); s > 0; s--) { msg("حد الطلبات: انتظار " + s + " ثانية ثم إعادة المحاولة…"); await sleep(1000); }
    }
  }
}
const SR = 24000, SLOT = 10;
function buildAudio(pcms, sync) {
  const parts = pcms.map((p, i) => { const even = p.length - (p.length % 2), len = sync ? Math.max(SLOT * SR * 2, even) : (i === pcms.length - 1 ? even : even + Math.round(.3 * SR) * 2), b = new Uint8Array(len); b.set(p.subarray(0, even)); return b; });
  const out = new Uint8Array(parts.reduce((s, b) => s + b.length, 0)); let o = 0; parts.forEach(b => { out.set(b, o); o += b.length; });
  return wav(out);
}
async function commitAudio() {
  const sync = $("#audSync").checked; audioBlob = buildAudio(segPcm, sync); showAudio();
  if (cur) { cur.voice = $("#voice").value; cur.segs = segPcm.map(p => wav(p)); cur.audioInfo = { sync, lens: segPcm.map(p => p.length / (SR * 2)) }; }
  await saveCur(); renderProjects(); renderShots({ caption: (cur && cur.caption) || "" }, true);
}
async function genAudio() {
  $("#btnAud").disabled = true; msg("جاري توليد الصوت…");
  try {
    if ($("#audMode").value === "shots") {
      const pcms = [];
      for (let i = 0; i < shots.length; i++) { msg("جاري توليد الجملة " + (i + 1) + " من " + shots.length + "…"); pcms.push(await ttsRetry(shots[i].voiceover || " ")); }
      segPcm = pcms; await commitAudio();
    } else {
      segPcm = []; audioBlob = await tts(shots.map(s => s.voiceover).join("\n")); showAudio();
      if (cur) { cur.voice = $("#voice").value; cur.segs = null; cur.audioInfo = null; } await saveCur(); renderProjects(); renderShots({ caption: (cur && cur.caption) || "" }, true);
    }
    msg("");
  } catch (e) { msg("تعذر توليد الصوت: " + errText(e), true); }
  $("#btnAud").disabled = false;
}
async function regenShot(i) {
  msg("جاري إعادة توليد صوت الجملة " + (i + 1) + "…");
  try { segPcm[i] = await ttsRetry(shots[i].voiceover || " "); await commitAudio(); msg("تم تحديث صوت الجملة " + (i + 1) + " وإعادة تركيب الصوت."); setTimeout(() => msg(""), 3000); }
  catch (e) { msg("تعذر التوليد: " + errText(e), true); }
}
async function preview() {
  msg("تجربة الصوت…");
  try { const a = new Audio(URL.createObjectURL(await tts("مرحبا بيكم! هذا هو الصوت لي راح يقدّم إعلانكم."))); a.play(); msg(""); }
  catch (e) { msg("تعذر التجربة: " + e.message, true); }
}

/* ---------- Merge ---------- */
const errText = e => (e && e.message) || (typeof e === "string" ? e : (() => { try { return JSON.stringify(e); } catch { return String(e); } })()) || "خطأ غير معروف";
const mediaDur = f => new Promise(ok => { const v = document.createElement("video"), u = URL.createObjectURL(f); v.preload = "metadata"; v.onloadedmetadata = () => { ok(v.duration || 0); URL.revokeObjectURL(u); }; v.onerror = () => ok(0); v.src = u; });
const loadScript = src => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("تعذر تحميل " + src)); document.head.appendChild(s); });
async function loadFF() {
  if (ff) return ff;
  const cdn = "https://cdn.jsdelivr.net/npm/";
  msg("تحميل أداة الدمج (مرة واحدة، حوالي 30 ميغابايت)…");
  await loadScript(cdn + "@ffmpeg/ffmpeg@0.12.10/dist/umd/ffmpeg.js");
  await loadScript(cdn + "@ffmpeg/util@0.12.1/dist/umd/index.js");
  const { toBlobURL } = FFmpegUtil, core = cdn + "@ffmpeg/core@0.12.6/dist/esm/";
  const f = new FFmpegWASM.FFmpeg();
  f.on("progress", ({ progress }) => msg("جاري " + (window.__ph || "الدمج") + "… " + Math.round(Math.min(1, Math.max(0, progress)) * 100) + "%"));
  await f.load({
    classWorkerURL: await toBlobURL(cdn + "@ffmpeg/ffmpeg@0.12.10/dist/umd/814.ffmpeg.js", "text/javascript"),
    coreURL: await toBlobURL(core + "ffmpeg-core.js", "text/javascript"),
    wasmURL: await toBlobURL(core + "ffmpeg-core.wasm", "application/wasm")
  });
  return (ff = f);
}
function renderClips() {
  $("#clipList").innerHTML = clips.map((c, i) => `<li>${esc(c.name)} <span class="mut">(${(c.size / 1048576).toFixed(1)} MB)</span> <button data-up="${i}">▲</button><button data-dn="${i}">▼</button><button data-rm="${i}">✕</button></li>`).join("");
}
const vidSize = b => new Promise(ok => { const v = document.createElement("video"), u = URL.createObjectURL(b); v.preload = "metadata"; v.onloadedmetadata = () => { ok({ w: v.videoWidth, h: v.videoHeight }); URL.revokeObjectURL(u); }; v.onerror = () => ok({ w: 0, h: 0 }); v.src = u; });
function setOut(id, blob, name) {
  const u = URL.createObjectURL(blob), d = $("#" + id + "-dl");
  $("#" + id).src = u; d.href = u; d.download = name;
  ["", "-dl", "-sh", "-lbl"].forEach(s => $("#" + id + s).hidden = false);
  $("#" + id + "-sh").onclick = () => shareBlob(blob, name);
  (window.__last = window.__last || {})[id] = { blob, name }; $("#btnPort").hidden = false; $("#portType").hidden = false; $("#portType").value = $("#type").selectedOptions[0].textContent;
  if (id === "out" && window.studioOnOut) window.studioOnOut(blob);
}
async function shareBlob(b, name) {
  const file = new File([b], name, { type: "video/mp4" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: name });
    else msg("المشاركة المباشرة غير مدعومة في متصفحك، استعمل زر التحميل.", true);
  } catch (e) { if (e.name !== "AbortError") msg("تعذرت المشاركة: " + errText(e), true); }
}
async function wmPng(W, H) {
  const text = S.get("wmText", "نموذج للمعاينة") || "نموذج للمعاينة", brand = S.get("wmBrand", ""), op = +S.get("wmOp", "0.75") || .75, two = S.get("wm2", "no") === "yes";
  try { await document.fonts.load("bold 30px Cairo"); } catch (e) { }
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d"), font = px => `bold ${px}px Cairo, Tahoma, "Segoe UI", sans-serif`;
  const band = ang => {
    const bh = Math.round(H * .085), len = Math.hypot(W, H) * 1.3;
    x.save(); x.translate(W / 2, H / 2); x.rotate(ang * Math.PI / 180);
    x.fillStyle = `rgba(0,0,0,${op})`; x.fillRect(-len / 2, -bh / 2, len, bh);
    x.beginPath(); x.rect(-len / 2, -bh / 2, len, bh); x.clip();
    x.fillStyle = "#fff"; x.font = font(bh * .52); x.textAlign = "center"; x.textBaseline = "middle"; x.direction = "rtl";
    const unit = text + "   ◆   "; let line = unit; while (x.measureText(line).width < len) line += unit;
    x.fillText(line, 0, 0); x.restore();
  };
  band(-25); if (two) band(25);
  if (brand) {
    const bh = Math.round(H * .05); x.fillStyle = "rgba(0,0,0,.7)"; x.fillRect(0, H - bh, W, bh);
    x.fillStyle = "#fff"; x.font = font(bh * .55); x.textAlign = "center"; x.textBaseline = "middle"; x.direction = "rtl"; x.fillText(brand, W / 2, H - bh / 2);
  }
  const b = await new Promise(ok => c.toBlob(ok, "image/png"));
  return new Uint8Array(await b.arrayBuffer());
}
async function makePreview(f, blob, inName = "out.mp4") {
  const { w, h } = await vidSize(blob);
  if (!w) throw new Error("تعذر قراءة أبعاد الفيديو");
  const s = Math.min(1, (w > h ? 640 : 480) / w), W = Math.round(w * s / 2) * 2, H = Math.round(h * s / 2) * 2;
  await f.writeFile("wm.png", await wmPng(W, H));
  const r = await f.exec(["-y", "-i", inName, "-i", "wm.png", "-filter_complex", "[0:v]scale=" + W + ":" + H + "[b];[b][1:v]overlay=0:0", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "prev.mp4"]);
  if (r !== 0) throw new Error("فشل ترميز المعاينة");
  const d = await f.readFile("prev.mp4");
  await f.deleteFile("prev.mp4").catch(() => { }); await f.deleteFile("wm.png").catch(() => { });
  return new Blob([d], { type: "video/mp4" });
}
function shotTimes(ai, r, off) {
  if (!ai || !Array.isArray(ai.lens)) return null; let t = 0;
  return ai.lens.map(L => { const st = t; t += ai.sync ? Math.max(SLOT, L) : L + 0.3; return { start: off + st / r, end: off + (st + L) / r }; });
}
const cardSlots = { intro: null, outro: null };
async function cardJpeg(blob, W, H) {
  const bm = await createImageBitmap(blob), c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, W, H);
  const cover = Math.abs((bm.width / bm.height) / (W / H) - 1) < .15, s = cover ? Math.max(W / bm.width, H / bm.height) : Math.min(W / bm.width, H / bm.height), dw = bm.width * s, dh = bm.height * s;
  x.drawImage(bm, (W - dw) / 2, (H - dh) / 2, dw, dh); if (bm.close) bm.close();
  const b = await new Promise(ok => c.toBlob(ok, "image/jpeg", .92)); return new Uint8Array(await b.arrayBuffer());
}
function buildMergeArgs(o) {
  const { n, W, H, fps, keep, useA, introOn, outroOn, CD, af, cap, fades } = o, ins = [], idx = {}, TF = 0.3;
  const fadeV = i => !fades ? "" : (i > 0 ? `,fade=t=in:st=0:d=${TF}` : "") + (i < n - 1 ? `,fade=t=out:st=${Math.max(0, fades[i] - TF).toFixed(2)}:d=${TF}` : "");
  const fadeA = i => !fades ? "" : (i > 0 ? `,afade=t=in:st=0:d=${TF}` : "") + (i < n - 1 ? `,afade=t=out:st=${Math.max(0, fades[i] - TF).toFixed(2)}:d=${TF}` : "");
  for (let i = 0; i < n; i++) ins.push("-i", `c${i}.mp4`);
  let ci = n;
  if (introOn) { ins.push("-loop", "1", "-framerate", String(fps), "-t", String(CD), "-i", "i.jpg"); idx.i = ci++; }
  if (outroOn) { ins.push("-loop", "1", "-framerate", String(fps), "-t", String(CD), "-i", "o.jpg"); idx.o = ci++; }
  if (!keep) ins.push("-i", "a.wav");
  const norm = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${fps},format=yuv420p`, fd = Math.min(0.4, CD / 3).toFixed(2), parts = [], order = [];
  if (introOn) { parts.push(`[${idx.i}:v]${norm},fade=t=out:st=${(CD - fd).toFixed(2)}:d=${fd}[vi]`); order.push("i"); }
  for (let i = 0; i < n; i++) { parts.push(`[${i}:v]${norm}${fadeV(i)}[v${i}]`); order.push(i); }
  if (outroOn) { parts.push(`[${idx.o}:v]${norm},fade=t=in:st=0:d=${fd}[vo]`); order.push("o"); }
  const vn = k => (k === "i" ? "[vi]" : k === "o" ? "[vo]" : `[v${k}]`), an = k => `[a${k}]`;
  if (useA) {
    for (let i = 0; i < n; i++) parts.push(`[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo${fadeA(i)}[a${i}]`);
    order.forEach(k => { if (k === "i" || k === "o") parts.push(`anullsrc=r=44100:cl=stereo,atrim=duration=${CD},asetpts=PTS-STARTPTS[a${k}]`); });
    parts.push(order.map(k => vn(k) + an(k)).join("") + `concat=n=${order.length}:v=1:a=1[v][a]`);
  } else parts.push(order.map(vn).join("") + `concat=n=${order.length}:v=1:a=0[v]`);
  const maps = useA ? ["-map", "[v]", "-map", "[a]"] : keep ? ["-map", "[v]"] : ["-map", "[v]", "-map", `${ci}:a:0`];
  const aud = useA ? ["-c:a", "aac", "-b:a", "192k"] : keep ? [] : ["-af", af, "-c:a", "aac", "-b:a", "192k", "-shortest"];
  return ["-y", ...ins, "-filter_complex", parts.join(";"), ...maps, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "24", "-pix_fmt", "yuv420p", ...aud, ...cap, "-movflags", "+faststart", "out.mp4"];
}
async function probeClip(f, name) {
  let log = ""; const h = ({ message }) => { log += message + "\n"; }; f.on("log", h);
  try { await f.exec(["-hide_banner", "-i", name]); } catch (e) { }
  f.off("log", h);
  const v = /Video: ([^\n]+)/.exec(log), au = /Audio: ([^\n]+)/.exec(log), st = /start: (-?[\d.]+)/.exec(log);
  const clean = s => s.replace(/,\s*\d+\s*kb\/s/g, "").replace(/\s*\(default\)/g, "").trim();
  return { v: v ? clean(v[1]) : "", a: au ? clean(au[1]) : "", start: st ? parseFloat(st[1]) : 0 };
}
const uniformClips = (ps, keep) => ps.every(p => p.v) && ps.every(p => p.v === ps[0].v && Math.abs(p.start) < 0.1) && (!keep || ps.every(p => p.a === ps[0].a));
async function merge() {
  const keep = $("#keepAudio").value === "keep";
  if (!keep && !audioBlob) return msg("ولّد الصوت أولاً.", true);
  if (!clips.length) return msg("ارفع مقاطع Flow أولاً.", true);
  $("#btnMerge").disabled = true; ["prev", "prev-dl", "prev-sh", "prev-lbl"].forEach(i => $("#" + i).hidden = true); window.__last = {}; $("#btnPort").hidden = true; $("#portType").hidden = true;
  try {
    const f = await loadFF(); msg("جاري الدمج…");
    for (const n of [...Array.from({ length: 16 }, (_, i) => `c${i}.mp4`), "out.mp4", "a.wav", "l.txt", "prev.mp4", "wm.png", "i.jpg", "o.jpg"]) await f.deleteFile(n).catch(() => { });
    if (!keep) await f.writeFile("a.wav", new Uint8Array(await audioBlob.arrayBuffer()));
    let list = "";
    for (let i = 0; i < clips.length; i++) {
      await f.writeFile(`c${i}.mp4`, new Uint8Array(await clips[i].arrayBuffer()));
      list += `file 'c${i}.mp4'\n`;
    }
    await f.writeFile("l.txt", list);
    const probes = []; for (let i = 0; i < clips.length; i++) probes.push(await probeClip(f, `c${i}.mp4`));
    const uniform = uniformClips(probes, keep);
    const cd = await Promise.all(clips.map(mediaDur)), vd = cd.reduce((s, x) => s + x, 0), ad = keep ? 0 : await mediaDur(audioBlob);
    let af = "apad", note = "", voiceEff = ad;
    if (!keep && vd > 1 && ad > vd + 0.3) {
      const r = Math.min(1.25, ad / vd);
      voiceEff = ad / r; af = "atempo=" + r.toFixed(3) + ",apad"; note = " (تسريع الصوت ×" + r.toFixed(2) + ")";
      if (ad / r > vd) note += " الصوت ما زال أطول وسيُقص، اختصر النص.";
    }
    const trans = $("#trans").value === "fade" && clips.length > 1, hasCards = !!(cardSlots.intro || cardSlots.outro), CD = +$("#cardDur").value || 3, introD = cardSlots.intro ? CD : 0, outroD = cardSlots.outro ? CD : 0;
    const cap = vd > 0.5 ? ["-t", (vd + introD + outroD + 0.1).toFixed(2)] : [];
    if (introD && !keep) af = af.replace("apad", "adelay=" + Math.round(introD * 1000) + ":all=1,apad");
    let code = 1;
    if (uniform && !hasCards && !trans) {
      if (keep) code = await f.exec(["-y", "-f", "concat", "-safe", "0", "-i", "l.txt", "-c", "copy", ...cap, "-movflags", "+faststart", "out.mp4"]);
      else code = await f.exec(["-y", "-f", "concat", "-safe", "0", "-i", "l.txt", "-i", "a.wav", "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-af", af, "-c:a", "aac", "-b:a", "192k", "-shortest", ...cap, "-movflags", "+faststart", "out.mp4"]);
    }
    if (code !== 0) {
      if (!uniform) { msg("المقاطع مختلفة الخصائص، يتم توحيدها قبل الدمج (أبطأ قليلاً)…"); note += " (وُحّدت خصائص المقاطع)"; }
      else if (hasCards || trans) msg("جاري دمج المقاطع مع التأثيرات…");
      const fs0 = await vidSize(clips[0]), sc = Math.min(1, 1280 / Math.max(fs0.w || 720, fs0.h || 1280));
      const W = Math.round((fs0.w || 720) * sc / 2) * 2, H = Math.round((fs0.h || 1280) * sc / 2) * 2;
      const fm = /(\d+(?:\.\d+)?) fps/.exec(probes[0].v), fps = Math.min(60, Math.max(24, fm ? Math.round(parseFloat(fm[1])) : 30));
      const useA = keep && probes.every(p => p.a);
      if (keep && !useA) note += " (بعض المقاطع بلا صوت فدُمج الفيديو بدون صوت)";
      if (cardSlots.intro) await f.writeFile("i.jpg", await cardJpeg(cardSlots.intro, W, H));
      if (cardSlots.outro) await f.writeFile("o.jpg", await cardJpeg(cardSlots.outro, W, H));
      code = await f.exec(buildMergeArgs({ n: clips.length, W, H, fps, keep, useA, introOn: !!introD, outroOn: !!outroD, CD, af, cap, fades: trans ? cd : null }));
      if (hasCards) note += " (مع البطاقات)"; if (trans) note += " (مع تلاشي ناعم)";
    }
    if (code !== 0) throw new Error("فشل الدمج، تأكد أن المقاطع بصيغة mp4.");
    const data = await f.readFile("out.mp4"), outBlob = new Blob([data], { type: "video/mp4" });
    const fn = (cur && cur.name ? cur.name : "ad").replace(/[^\w\u0600-\u06FF]+/g, "_");
    setOut("out", outBlob, fn + "_original.mp4");
    if (cur) { cur.out = outBlob; cur.prev = null; cur.edit = null; cur.ep = null; cur.fn = fn; cur.meta = { introD, outroD, voice: keep ? 0 : voiceEff, clipDurs: cd, shots: keep ? null : shotTimes(cur.audioInfo, ad && voiceEff ? ad / voiceEff : 1, introD) }; await saveCur(); renderProjects(); }
    for (let i = 0; i < clips.length; i++) await f.deleteFile(`c${i}.mp4`).catch(() => { });
    msg("تم الدمج." + note);
    if ($("#mkPrev").value === "yes") {
      try { window.__ph = "إنشاء المعاينة"; const pb = await makePreview(f, outBlob); setOut("prev", pb, fn + "_preview.mp4"); if (cur) { cur.prev = pb; await saveCur(); renderProjects(); } msg("تم إنشاء النسختين." + note); }
      catch (e) { msg("تم الدمج، لكن تعذر إنشاء المعاينة: " + errText(e), true); }
      window.__ph = "الدمج";
    }
    ["out.mp4", "a.wav", "l.txt", "i.jpg", "o.jpg"].forEach(n => f.deleteFile(n).catch(() => { }));
  } catch (e) { msg("خطأ في الدمج: " + errText(e), true); }
  $("#btnMerge").disabled = false;
}

/* ---------- Projects ---------- */
let cur = null, saveT;
const FIELDS = ["name", "desc", "aud", "offer", "type", "lang", "tone", "style", "people", "ratio", "dur", "ucond", "uuse", "udef", "uwork", "ureason", "uprice", "udisc", "mode", "drel", "dnameA", "dnameB", "prob"];
const LN = { darija: "دارجة", mix: "دارجة + فرنسية", fusha: "فصحى" };
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const DB = {
  open() { return this.p || (this.p = new Promise((ok, no) => { const r = indexedDB.open("bup", 3), to = setTimeout(() => { this.p = null; no(new Error("التخزين مشغول: أغلق نوافذ وتبويبات التطبيق الأخرى ثم أعد التحميل")); }, 5000); r.onupgradeneeded = () => { const d = r.result; ["p", "w", "t"].forEach(n => { if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: "id" }); }); }; r.onblocked = () => msg("أغلق نوافذ وتبويبات التطبيق الأخرى ليكتمل التحديث، ثم أعد التحميل.", true);
    r.onsuccess = () => { clearTimeout(to); r.result.onversionchange = () => { r.result.close(); this.p = null; }; ok(r.result); };
    r.onerror = () => { clearTimeout(to); this.p = null; no(r.error); }; })); },
  async tx(m, f, st = "p") { const d = await this.open(); return new Promise((ok, no) => { const t = d.transaction(st, m), q = f(t.objectStore(st)); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); }); },
  all() { return this.tx("readonly", s => s.getAll()); }, get(id) { return this.tx("readonly", s => s.get(id)); },
  put(p) { return this.tx("readwrite", s => s.put(p)); }, del(id) { return this.tx("readwrite", s => s.delete(id)); }
};
async function saveCur() {
  if (!cur) return true;
  cur.shots = shots; cur.audio = audioBlob; cur.updated = Date.now();
  try { await DB.put(cur); return true; } catch (e) { window.__saveErr = errText(e); msg("تعذر حفظ المشروع: " + window.__saveErr, true); return false; }
}
const DRAFT_IDS = [...FIELDS, "voice", "keepAudio", "mkPrev"];
const saveDraft = () => S.set("draft", Object.fromEntries(DRAFT_IDS.map(k => [k, $("#" + k).value])));
function restoreDraft() { const d = S.get("draft", null); if (!d) return; DRAFT_IDS.forEach(k => { const e = $("#" + k); if (e && d[k] !== undefined) e.value = d[k]; }); }
const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(saveCur, 700); };
function resetAudioUI() { $("#aud-el").hidden = true; $("#aud-dl").hidden = true; $("#aud-info").textContent = ""; }
function showAudio() {
  const url = URL.createObjectURL(audioBlob), a = $("#aud-el");
  a.src = url; a.hidden = false; $("#aud-dl").href = url; $("#aud-dl").hidden = false;
  a.onloadedmetadata = () => $("#aud-info").textContent = `مدة الصوت ${a.duration.toFixed(1)} ث، ومدة الفيديو المتوقعة ${shots.length * 10} ث.` + (a.duration > shots.length * 10 ? " الصوت أطول من الفيديو: سيُسرَّع قليلاً عند الدمج، والأفضل اختصار النص." : "");
}
const adsCache = {}; let adsUrls = [];
const isBlob = b => !!b && typeof b === "object" && typeof b.size === "number" && typeof b.type === "string";
async function renderProjects() {
  let list; try { list = ((await DB.all()) || []).sort((x, y) => (y.updated || y.created || 0) - (x.updated || x.created || 0)); } catch (e) { $("#adsList").innerHTML = `<p class="mut">تعذر قراءة الإعلانات: ${esc(errText(e))}</p>`; return; }
  list.forEach(p => adsCache[p.id] = p);
  $("#btnAds").textContent = "إعلاناتي" + (list.length ? " (" + list.length + ")" : "");
  if ($("#viewAds").hidden) return;
  adsUrls.forEach(u => URL.revokeObjectURL(u)); adsUrls = [];
  const vid = (p, k, label) => { const u = URL.createObjectURL(p[k]); adsUrls.push(u); return `<figure><figcaption>${label}</figcaption><video src="${u}#t=0.1" controls playsinline preload="metadata"></video><div class="row"><button data-sh="${p.id}|${k}">مشاركة</button><button data-dl="${p.id}|${k}">تحميل</button></div></figure>`; };
  const btns = p => `<div class="row"><button ${p.draft ? `data-resume="${esc(p.id)}">متابعة` : `data-open="${esc(p.id)}">فتح للتعديل أو الإكمال`}</button><button data-del="${esc(p.id)}">حذف</button></div>`;
  const card = p => {
    try {
      const f = p.form || {}, n = Array.isArray(p.shots) ? p.shots.length : 0, th = (p.thumbs && p.thumbs[0]) || p.thumb;
      const hasOut = isBlob(p.out), hasPrev = isBlob(p.prev), hasEd = isBlob(p.edit), hasEp = isBlob(p.ep), done = hasOut || hasPrev || hasEd || hasEp, when = new Date(p.updated || p.created || Date.now()).toLocaleDateString("fr-FR");
      return `<div class="card ad${cur && cur.id === p.id ? " on" : ""}"><div class="adh">${th ? `<img src="data:image/jpeg;base64,${th}" alt="">` : `<div class="ph">▶</div>`}<div><b>${esc(p.name || "إعلان بلا اسم")}</b><span class="mut">${n ? n * 10 + " ث · " : ""}${LN[f.lang] || ""} · ${when}${isBlob(p.audio) ? " · 🔊" : ""}</span>${p.draft ? `<span class="chip warn">مسودة غير مكتملة</span>` : `<span class="chip${done ? " ok" : ""}">${done ? "فيديو جاهز" : "بدون فيديو بعد"}</span>`}</div></div>
      ${done ? `<div class="vids">${hasOut ? vid(p, "out", "النسخة الأصلية") : ""}${hasPrev ? vid(p, "prev", "نسخة المعاينة") : ""}${hasEd ? vid(p, "edit", "النسخة المعدّلة") : ""}${hasEp ? vid(p, "ep", "معاينة المعدّلة") : ""}</div>` : ""}${btns(p)}</div>`;
    } catch (e) {
      return `<div class="card ad"><b>${esc((p && p.name) || "إعلان")}</b><span class="mut">تعذر عرض كامل تفاصيله</span>${btns(p || {})}</div>`;
    }
  };
  $("#adsList").innerHTML = list.length ? list.map(card).join("") : `<p class="mut">لا توجد إعلانات بعد. أول إعلان تنشئه سيُحفظ هنا تلقائياً.</p>`;
}
function resetOut() {
  ["out", "prev", "edit", "ep"].forEach(id => { const v = $("#" + id); v.removeAttribute("src"); try { v.load(); } catch (e) { } ["", "-dl", "-sh", "-lbl"].forEach(s => $("#" + id + s).hidden = true); });
  window.__last = {}; $("#btnPort").hidden = true; $("#portType").hidden = true; if (window.studioReset) window.studioReset();
}
function showMain() { $("#viewLp").hidden = true; $("#viewAds").hidden = true; $("#viewBiz").hidden = true; $("#viewMain").hidden = false; window.scrollTo(0, 0); }
function openLp() { $("#viewMain").hidden = true; $("#viewBiz").hidden = true; $("#viewAds").hidden = true; $("#viewLp").hidden = false; window.scrollTo(0, 0); if (window.BIZ && window.BIZ.renderPort) window.BIZ.renderPort(); if (window.renderLanding) window.renderLanding(); }
async function openAds() { $("#viewLp").hidden = true; $("#viewMain").hidden = true; $("#viewBiz").hidden = true; $("#viewAds").hidden = false; window.scrollTo(0, 0); await renderProjects(); }
async function openProject(id, quiet = false) {
  const p = await DB.get(id); if (!p) return;
  cur = p; shots = p.shots; audioBlob = p.audio || null; dlgMode = p.form.mode === "dialogue";
  segPcm = []; if (Array.isArray(p.segs)) for (const sb of p.segs) segPcm.push(new Uint8Array(await sb.arrayBuffer()).subarray(44));
  if (!quiet) { FIELDS.forEach(k => { if (p.form[k] !== undefined) $("#" + k).value = p.form[k]; }); if (p.voice) $("#voice").value = p.voice; toggleUsed(); saveDraft(); S.set("curId", id); }
  imgs = []; resetAudioUI(); renderGallery((p.thumbs || []).map(t => "data:image/jpeg;base64," + t), p.images); renderShots({ caption: p.caption }, quiet); if (audioBlob) showAudio();
  resetOut(); const fn0 = p.fn || "ad"; if (p.out) setOut("out", p.out, fn0 + "_original.mp4"); if (p.prev) setOut("prev", p.prev, fn0 + "_preview.mp4"); if (p.edit) setOut("edit", p.edit, fn0 + "_edited.mp4"); if (p.ep) setOut("ep", p.ep, fn0 + "_edited_preview.mp4");
  renderProjects();
}
function newProject() {
  cur = null; shots = []; audioBlob = null; segPcm = []; resetAudioUI();
  FIELDS.forEach(k => { const e = $("#" + k); if (e.tagName === "SELECT") { const i = [...e.options].findIndex(o => o.defaultSelected); e.selectedIndex = i >= 0 ? i : 0; } else e.value = ""; });
  S.set("curId", ""); S.set("draft", null); toggleUsed();
  $("#img").value = ""; imgs = []; renderGallery([]); ["secRes", "secAud", "secMerge"].forEach(id => $("#" + id).hidden = true);
  resetOut(); clips = []; $("#clips").value = ""; renderClips(); if (window.resetCards) window.resetCards(); msg("");
  renderProjects(); window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------- Events ---------- */
document.addEventListener("DOMContentLoaded", () => {
  $("#ver").innerHTML = '<span class="vl">الإصدار </span>' + VERSION;
  $("#voice").innerHTML = VOICES.map(v => { const [n, d] = v.split(":"); return `<option value="${n}">${n} (${d})</option>`; }).join("");
  $("#voice").value = S.get("voice", "Kore");
  $("#voice").onchange = () => S.set("voice", $("#voice").value);
  $("#kText").value = S.get("kText", ""); $("#kAudio").value = S.get("kAudio", "");
  $("#wmText").value = S.get("wmText", "نموذج للمعاينة"); $("#wmBrand").value = S.get("wmBrand", ""); $("#wmOp").value = S.get("wmOp", "0.75"); $("#wm2").value = S.get("wm2", "no");
  initModels(); renderProjects(); navigator.storage?.persist?.();
  $("#portType").innerHTML = [...$("#type").options].map(o => `<option>${o.textContent}</option>`).join("") + "<option>أخرى</option>";
  $("#btnNew").onclick = () => { newProject(); if (window.openWizard) window.openWizard(); };
  $("#btnForm").onclick = () => { const s = $("#secForm"); s.hidden = !s.hidden; if (!s.hidden) s.scrollIntoView({ behavior: "smooth" }); }; $("#type").onchange = toggleUsed; $("#mode").onchange = toggleUsed; $("#btnDef").onclick = detectDefects; restoreDraft(); toggleUsed();
  $("#viewMain").addEventListener("input", saveDraft); $("#viewMain").addEventListener("change", saveDraft);
  { const cid = S.get("curId", ""); if (cid) openProject(cid, true).catch(() => { }); }
  $("#img").onchange = e => addImages(e.target.files);
  $("#gallery").addEventListener("click", e => { const r = e.target.dataset.rm; if (r != null && imgs.length) { imgs.splice(+r, 1); renderGallery(imgs.map(x => x.t), [], true); } });
  $("#adsList").addEventListener("click", async e => {
    const d = e.target.dataset;
    if (d.resume) { const dp = await DB.get(d.resume); if (dp) { showMain(); window.resumeDraft(dp); } return; }
    if (d.open) { await openProject(d.open); showMain(); setTimeout(() => $("#secRes").scrollIntoView({ behavior: "smooth" }), 80); }
    if (d.del && confirm("حذف هذا الإعلان نهائياً؟")) { await DB.del(d.del); if (cur && cur.id === d.del) { cur = null; S.set("curId", ""); } renderProjects(); }
    const k = d.sh || d.dl;
    if (k) {
      const [id, w] = k.split("|"), p = adsCache[id]; if (!p || !p[w]) return;
      const name = (p.fn || "ad") + ({ out: "_original", prev: "_preview", edit: "_edited", ep: "_edited_preview" }[w] || "_video") + ".mp4";
      if (d.sh) shareBlob(p[w], name); else { const x = document.createElement("a"); x.href = URL.createObjectURL(p[w]); x.download = name; x.click(); }
    }
  });
  $("#btnHome").onclick = showMain; $("#btnLp").onclick = () => ($("#viewLp").hidden ? openLp() : showMain()); $("#btnLpBack").onclick = showMain; $("#btnToLp").onclick = openLp;
  $("#btnAds").onclick = openAds; $("#btnAdsBack").onclick = showMain;
  $("#btnSet").onclick = () => $("#dlg").showModal();
  $("#btnSave").onclick = () => {
    S.set("kText", $("#kText").value); S.set("kAudio", $("#kAudio").value);
    S.set("mText", $("#mText").value); S.set("mTTS", $("#mTTS").value);
    ["wmText", "wmBrand", "wmOp", "wm2"].forEach(k => S.set(k, $("#" + k).value)); $("#dlg").close();
  };
  $("#btnTest").onclick = testKeys;
  $("#btnModels").onclick = async () => { S.set("kText", $("#kText").value); S.set("kAudio", $("#kAudio").value); try { await loadModels(); } catch (e) { msg(e.message, true); } };
  $("#btnGen").onclick = generate; $("#btnPrev").onclick = preview; $("#btnAud").onclick = genAudio; $("#btnMerge").onclick = merge;
  $("#shots").addEventListener("input", e => { const t = e.target; if (t.dataset.i) { shots[t.dataset.i][t.dataset.k] = t.value; saveSoon(); if (t.dataset.k === "voiceover") { const rh = t.closest(".shot").querySelector(".rh"); if (rh) rh.textContent = "⚠ تغيّر النص، أعد توليد الصوت"; } } });
  $("#shots").addEventListener("click", e => {
    const dd = e.target.dataset;
    if (dd.regen != null) return regenShot(+dd.regen);
    if (dd.play != null) { const pa = new Audio(URL.createObjectURL(wav(segPcm[+dd.play]))); return pa.play(); }
    const i = e.target.dataset.copy; if (i != null) { navigator.clipboard.writeText(shots[i].flow_prompt); msg("تم النسخ."); setTimeout(() => msg(""), 1200); } });
  $("#btnCopyAll").onclick = () => { navigator.clipboard.writeText(shots.map((s, i) => `لقطة ${i + 1}${s.shoot_yourself ? " [صوّرها بنفسك]" : ""}${s.refs && s.refs.length ? " (صور مرجعية: " + s.refs.map(r => "#" + r).join(" ") + ")" : ""}:\n${s.flow_prompt}`).join("\n\n")); msg("تم نسخ الكل."); setTimeout(() => msg(""), 1200); };
  $("#clips").onchange = e => {
    const add = [...e.target.files].sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true })); e.target.value = "";
    add.forEach(fl => { if (!clips.some(c => c.name === fl.name && c.size === fl.size && c.lastModified === fl.lastModified)) clips.push(fl); });
    renderClips(); msg("تمت إضافة " + add.length + " مقطع (المجموع " + clips.length + "). اضغط اختيار الملفات مرة أخرى لإضافة مقطع آخر."); setTimeout(() => msg(""), 3500);
  };
  const setCard = (slot, blob) => {
    cardSlots[slot] = blob; const im = $("#" + slot + "Img"), x = $("#" + slot + "X");
    if (im.dataset.u) URL.revokeObjectURL(im.dataset.u);
    if (blob) { const u = URL.createObjectURL(blob); im.src = u; im.dataset.u = u; } else { im.removeAttribute("src"); im.dataset.u = ""; }
    im.hidden = !blob; x.hidden = !blob;
  };
  window.resetCards = () => { setCard("intro", null); setCard("outro", null); };
  ["intro", "outro"].forEach(slot => {
    $("#" + slot + "In").onchange = e => { const f1 = e.target.files[0]; e.target.value = ""; if (f1) setCard(slot, f1); };
    $("#" + slot + "X").onclick = () => setCard(slot, null);
    $("#" + slot + "Price").onclick = async () => {
      const c = $("#card");
      if (!c || c.width < 600) return msg("افتح صفحتي التجارية 💼 أولاً لتجهيز بطاقة الأسعار.", true);
      setCard(slot, await new Promise(ok => c.toBlob(ok, "image/png")));
    };
  });
  $("#clipList").addEventListener("click", e => {
    const d = e.target.dataset, sw = (a, b) => { if (b >= 0 && b < clips.length) [clips[a], clips[b]] = [clips[b], clips[a]]; };
    if (d.up != null) sw(+d.up, +d.up - 1); if (d.dn != null) sw(+d.dn, +d.dn + 1); if (d.rm != null) clips.splice(+d.rm, 1);
    renderClips();
  });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").then(r => r.update()).catch(() => { });
});
