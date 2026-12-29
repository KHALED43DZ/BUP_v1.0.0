document.addEventListener("DOMContentLoaded", () => {
  const sec = $("#secStudio"), FONT = '"Cairo", Tahoma, "Segoe UI", sans-serif';
  let srcBlob = null, vinfo = null, vidEl = null, vidUrl = "";
  const bizData = () => S.get("biz", null) || {};
  const accent = () => ((bizData().f || {}).bColor) || "#22b573";
  const lum = h => { const c = parseInt(h.slice(1), 16); return (0.299 * (c >> 16) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255; };
  const fmt = n => String(Math.round(+n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
  const mk = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h)); return c; };
  const rr = (x, X, Y, W, H, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); };
  const wrap = (x, text, maxW) => { const lines = []; let l = ""; String(text).split(/\s+/).forEach(w => { const t = l ? l + " " + w : w; if (x.measureText(t).width > maxW && l) { lines.push(l); l = w; } else l = t; }); if (l) lines.push(l); return lines; };
  const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("تعذر قراءة صورة الشعار")); i.src = src; });
  const fonts = async () => { try { await document.fonts.load("bold 30px Cairo"); } catch (e) { } };
  const win = (kind, d) => kind === "last3" ? [Math.max(0, d - 3), d] : kind === "first3" ? [0, Math.min(3, d)] : [0, d];

  /* ---- subtitles text ---- */
  function chunk(raw) {
    const out = [];
    String(raw).replace(/([.!؟?…،,؛;:])\s+/g, "$1\n").split(/\n+/).map(s => s.trim()).filter(Boolean).forEach(s => {
      const w = s.split(/\s+/); let i = 0;
      while (i < w.length) { let n = Math.min(6, w.length - i); if (w.length - i - n === 1) n++; out.push(w.slice(i, i + n).join(" ")); i += n; }
    });
    return out;
  }
  const dlgLines = p => { const s = String(p || ""), i = s.search(/Dialogue\s*\(/i); return i < 0 ? [] : [...s.slice(i).matchAll(/:\s*"([^"]+)"/g)].map(m => m[1].trim()); };
  const autoGroups = () => shots.map(s => chunk(dlgMode ? dlgLines(s.flow_prompt).join("\n") : (s.voiceover || "")));
  const autoText = () => autoGroups().flat().join("\n");
  const span = d => { const m = (cur && cur.meta) || {}, i0 = m.introD || 0, o0 = m.outroD || 0; let t0 = i0, t1 = m.voice ? i0 + m.voice : d - o0; if (!(t1 > t0 + 1)) { t0 = 0; t1 = d; } return [t0, Math.min(t1, d)]; };

  /* ---- layers (canvases) ---- */
  function subLayer(text, W, o) {
    const px = Math.round(W * ({ s: .042, m: .052, l: .066 }[o.size] || .052)), x0 = mk(W, 10).getContext("2d"); x0.font = `bold ${px}px ${FONT}`;
    const lines = wrap(x0, text, W * .86), lh = Math.round(px * 1.45), pad = Math.round(px * .45), hh = lines.length * lh + pad * 2, c = mk(W, hh), x = c.getContext("2d");
    x.direction = "rtl"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = `bold ${px}px ${FONT}`;
    const bw = Math.min(W * .94, Math.max(...lines.map(l => x.measureText(l).width)) + pad * 3);
    if (o.box) { x.fillStyle = "rgba(0,0,0,.62)"; rr(x, (W - bw) / 2, 0, bw, hh, px * .4); x.fill(); }
    lines.forEach((l, i) => { const y = pad + lh * i + lh / 2; if (!o.box) { x.lineWidth = px * .16; x.lineJoin = "round"; x.strokeStyle = "rgba(0,0,0,.9)"; x.strokeText(l, W / 2, y); } x.fillStyle = o.color; x.fillText(l, W / 2, y); });
    return c;
  }
  function ctaLayer(text, W, H) {
    const bh = Math.round(H * .07), bw = Math.round(W * .9), c = mk(bw, bh), x = c.getContext("2d"), acc = accent();
    x.fillStyle = acc; rr(x, 0, 0, bw, bh, bh / 2); x.fill(); x.direction = "rtl"; x.textAlign = "center"; x.textBaseline = "middle";
    let px = Math.round(bh * .5); do { x.font = `bold ${px}px ${FONT}`; px -= 2; } while (x.measureText(text).width > bw * .9 && px > 12);
    x.fillStyle = lum(acc) > .6 ? "#10190f" : "#ffffff"; x.fillText(text, bw / 2, bh / 2 + 2); return c;
  }
  function priceLayer(price, old, W) {
    const bw = Math.round(W * .3), bh = Math.round(bw * .62), c = mk(bw, bh), x = c.getContext("2d"), acc = accent();
    x.fillStyle = acc; rr(x, 0, 0, bw, bh, bh * .25); x.fill(); x.direction = "rtl"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = lum(acc) > .6 ? "#10190f" : "#ffffff";
    if (old) { x.font = `bold ${Math.round(bh * .2)}px ${FONT}`; const t = fmt(old) + " دج", tw = x.measureText(t).width; x.fillText(t, bw / 2, bh * .27); x.fillRect(bw / 2 - tw / 2, bh * .27, tw, 3); }
    const t2 = fmt(price) + " دج"; let px = Math.round(bh * (old ? .38 : .44)); do { x.font = `bold ${px}px ${FONT}`; px -= 2; } while (x.measureText(t2).width > bw * .9 && px > 12);
    x.fillText(t2, bw / 2, old ? bh * .66 : bh * .5); return c;
  }
  async function logoLayer(src, W, frac) {
    const img = await loadImg(src), lw = Math.round(W * frac), lh = Math.round(lw * img.height / img.width), c = mk(lw, lh), x = c.getContext("2d"); x.globalAlpha = .92; x.drawImage(img, 0, 0, lw, lh); return c;
  }
  const place = (corner, w, h, W, H, padB) => { const m = Math.round(W * .04); return { x: corner.endsWith("l") ? m : W - w - m, y: corner.startsWith("t") ? Math.round(H * .06) : H - h - m - (padB || 0) }; };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function getTrim(info) {
    const s0 = +$("#stTrimS").value || 0, e0 = $("#stTrimE").value === "" ? info.dur : +$("#stTrimE").value, s = clamp(s0, 0, Math.max(0, info.dur - 1)), e = clamp(e0, s + 1, info.dur);
    return (s > 0.05 || e < info.dur - 0.05) ? { s, e, l: e - s } : null;
  }
  function colorVals() { return { br: +$("#stBr").value / 100, ct: +$("#stCt").value / 100, sa: +$("#stSa").value / 100, wm: +$("#stWm").value / 100 }; }
  function colorChain() {
    const c = colorVals(); if (Math.abs(c.br) < .005 && Math.abs(c.ct - 1) < .005 && Math.abs(c.sa - 1) < .005 && Math.abs(c.wm) < .02) return null;
    let f = `eq=brightness=${c.br.toFixed(3)}:contrast=${c.ct.toFixed(3)}:saturation=${c.sa.toFixed(3)}`;
    if (Math.abs(c.wm) >= .02) { const k = (c.wm * .2).toFixed(3), n = (-c.wm * .2).toFixed(3); f += `,colorbalance=rs=${k}:rm=${k}:bs=${n}:bm=${n}`; }
    return f;
  }
  const PRESETS = { normal: [0, 100, 100, 0], vivid: [0, 112, 135, 0], warm: [2, 104, 112, 40], cool: [0, 104, 100, -40], bw: [0, 108, 0, 0] };
  const audioSettings = () => ({ gain: $("#stMute").checked ? 0 : (+$("#stVol").value || 100) / 100, mute: $("#stMute").checked });

  async function collect(info) {
    await fonts(); const { w: W, h: H } = info, T = getTrim(info), d = T ? T.l : info.dur, off = T ? T.s : 0, L = [], ctaOn = $("#stCtaOn").checked && $("#stCtaText").value.trim();
    if ($("#stSubOn").checked) {
      const all = $("#stSubText").value.split("\n").map(x => x.trim()).filter(Boolean), lines = all.slice(0, 30);
      const o = { size: $("#stSubSize").value, color: $("#stSubColor").value, box: $("#stSubBox").value === "1" }, pos = $("#stSubPos").value, m = (cur && cur.meta) || {}, grp = autoGroups();
      const same = m.shots && m.shots.length === grp.length && all.join("\n") === grp.flat().join("\n");
      const add = (l, st, dl) => {
        const c = subLayer(l, W, o), y = pos === "top" ? Math.round(H * .1) : pos === "middle" ? Math.round((H - c.height) / 2) : Math.round(H - c.height - H * (ctaOn ? .14 : .1));
        const a0 = Math.max(0, st + .03 - off), b0 = Math.min(d, Math.max(st + .3, st + dl - .03) - off); if (b0 - a0 > .25) L.push({ kind: "sub", canvas: c, x: 0, y, start: a0, end: b0 });
      };
      if (same) grp.forEach((g, gi) => { const w = m.shots[gi], ws = g.map(l => Math.max(8, l.length)), tt = ws.reduce((p, q) => p + q, 0) || 1; let t = w.start; g.forEach((l, k) => { const dl = (w.end - w.start) * ws[k] / tt; add(l, t, dl); t += dl; }); });
      else { const [t0, t1] = span(info.dur), wts = lines.map(l => Math.max(8, l.length)), tot = wts.reduce((p, q) => p + q, 0) || 1; let t = t0; lines.forEach((l, k) => { const dl = (t1 - t0) * wts[k] / tot; add(l, t, dl); t += dl; }); }
    }
    if (ctaOn) { const c = ctaLayer($("#stCtaText").value.trim(), W, H), [a, b] = win($("#stCtaWin").value, d); L.push({ kind: "cta", canvas: c, x: Math.round((W - c.width) / 2), y: Math.round(H - c.height - H * .035), start: a, end: b }); }
    let logo = null;
    if ($("#stLogoOn").checked) {
      const src = $("#stLogoSrc").value === "profile" ? bizData().logo : ($("#stLogoFile").files[0] ? URL.createObjectURL($("#stLogoFile").files[0]) : "");
      if (src) { const c = await logoLayer(src, W, +$("#stLogoSize").value), cn = $("#stLogoCorner").value, p = place(cn, c.width, c.height, W, H, ctaOn ? Math.round(H * .1) : 0); logo = { corner: cn, h: c.height }; L.push({ kind: "logo", canvas: c, x: p.x, y: p.y, start: 0, end: d }); }
    }
    if ($("#stPriceOn").checked && +$("#stPrice").value > 0) {
      const c = priceLayer(+$("#stPrice").value, +$("#stOld").value || 0, W), cn = $("#stPriceCorner").value, p = place(cn, c.width, c.height, W, H, ctaOn ? Math.round(H * .1) : 0), [a, b] = win($("#stPriceWin").value, d);
      if (logo && logo.corner === cn) p.y += (cn.startsWith("t") ? 1 : -1) * (logo.h + Math.round(W * .03));
      L.push({ kind: "price", canvas: c, x: p.x, y: p.y, start: a, end: b });
    }
    return L;
  }

  /* ---- ffmpeg arguments ---- */
  function studioArgs(o) {
    const { layers, dur, music, trim, color } = o, gain = o.gain == null ? 1 : o.gain, hasAudio = o.hasAudio && !o.mute, ins = [], fc = [];
    if (trim) ins.push("-ss", trim.s.toFixed(2), "-t", trim.l.toFixed(2));
    ins.push("-i", "in.mp4"); layers.forEach((l, i) => ins.push("-i", `l${i}.png`));
    const mi = layers.length + 1; if (music) ins.push("-stream_loop", "-1", "-i", "m.bin");
    let last = "0:v"; if (color) { fc.push(`[0:v]${color}[vc]`); last = "vc"; }
    layers.forEach((l, i) => { const out = i === layers.length - 1 ? "vout" : `o${i}`; fc.push(`[${last}][${i + 1}:v]overlay=${Math.round(l.x)}:${Math.round(l.y)}:enable='between(t,${l.start.toFixed(2)},${l.end.toFixed(2)})'[${out}]`); last = out; });
    let aLabel = null; if (hasAudio) { if (Math.abs(gain - 1) > .01) { fc.push(`[0:a]volume=${gain.toFixed(2)}[am]`); aLabel = "[am]"; } else aLabel = "[0:a]"; }
    let aOut = null;
    if (music) {
      const base = `[${mi}:a]volume=${music.vol.toFixed(2)},afade=t=out:st=${Math.max(0, dur - 1.5).toFixed(2)}:d=1.5`;
      if (aLabel && music.duck && !music.simple) fc.push(`${aLabel}asplit=2[a0][sc]`, `${base}[mus]`, "[mus][sc]sidechaincompress=threshold=0.03:ratio=10:attack=15:release=350[md]", "[a0][md]amix=inputs=2:duration=first:normalize=0[aout]");
      else if (aLabel) fc.push(`${base}[mus]`, music.simple ? `${aLabel}[mus]amix=inputs=2:duration=first,volume=2[aout]` : `${aLabel}[mus]amix=inputs=2:duration=first:normalize=0[aout]`);
      else fc.push(`${base},atrim=duration=${dur.toFixed(2)}[aout]`);
      aOut = "[aout]";
    } else if (aLabel === "[am]") aOut = "[am]";
    const vLabel = layers.length ? "[vout]" : color ? "[vc]" : "0:v:0";
    const maps = ["-map", vLabel, ...(aOut ? ["-map", aOut] : hasAudio ? ["-map", "0:a:0"] : [])];
    const v = (layers.length || color || trim) ? ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "24", "-pix_fmt", "yuv420p"] : ["-c:v", "copy"];
    const a = aOut ? ["-c:a", "aac", "-b:a", "192k"] : hasAudio ? ["-c:a", "copy"] : [];
    return ["-y", ...ins, ...(fc.length ? ["-filter_complex", fc.join(";")] : []), ...maps, ...v, ...a, "-t", (dur + 0.05).toFixed(2), "-movflags", "+faststart", "edit.mp4"];
  }
  window.__studio = { studioArgs, collect, chunk, dlgLines, getTrim, colorChain };

  /* ---- preview frame ---- */
  async function frameAt(t) {
    if (!vidEl) { vidUrl = URL.createObjectURL(srcBlob); vidEl = document.createElement("video"); vidEl.muted = true; vidEl.playsInline = true; vidEl.preload = "auto"; vidEl.src = vidUrl; await new Promise(ok => { vidEl.onloadeddata = ok; vidEl.onerror = ok; setTimeout(ok, 4000); }); }
    await new Promise(ok => { vidEl.onseeked = ok; try { vidEl.currentTime = Math.min(t, Math.max(0, (vidEl.duration || t) - 0.05)); } catch (e) { ok(); } setTimeout(ok, 1500); });
    return vidEl;
  }
  let pvT; const previewSoon = () => { clearTimeout(pvT); pvT = setTimeout(drawPreview, 300); };
  function syncSlider() {
    if (!vinfo) return; const T = getTrim(vinfo), a = T ? T.s : 0, b = T ? T.e : vinfo.dur, sl = $("#stT");
    sl.min = a.toFixed(1); sl.max = b.toFixed(1); if (+sl.value < a || +sl.value > b) sl.value = Math.min(b, a + 1).toFixed(1);
  }
  async function renderFrame(scale) {
    const layers = await collect(vinfo), T = getTrim(vinfo), t = +$("#stT").value || 0, tl = t - (T ? T.s : 0), c = colorVals();
    const cv = mk(vinfo.w * scale, vinfo.h * scale), x = cv.getContext("2d"); x.fillStyle = "#000"; x.fillRect(0, 0, cv.width, cv.height);
    try { x.filter = `brightness(${(1 + c.br).toFixed(2)}) contrast(${c.ct.toFixed(2)}) saturate(${c.sa.toFixed(2)})`; x.drawImage(await frameAt(t), 0, 0, cv.width, cv.height); x.filter = "none"; } catch (e) { x.filter = "none"; }
    layers.filter(l => tl >= l.start && tl <= l.end).forEach(l => x.drawImage(l.canvas, l.x * scale, l.y * scale, l.canvas.width * scale, l.canvas.height * scale));
    return cv;
  }
  async function drawPreview() {
    if (!srcBlob || !vinfo) return;
    try { syncSlider(); const cv = await renderFrame(Math.min(1, 360 / vinfo.w)), dst = $("#stFrame"); dst.width = cv.width; dst.height = cv.height; dst.getContext("2d").drawImage(cv, 0, 0); }
    catch (e) { msg("تعذرت المعاينة: " + errText(e), true); }
  }
  async function saveCover() {
    if (!srcBlob || !vinfo) return;
    try {
      const cv = await renderFrame(1), b = await new Promise(ok => cv.toBlob(ok, "image/jpeg", .92)), a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = ((cur && cur.fn) || "ad") + "_cover.jpg"; a.click(); msg("تم حفظ صورة الغلاف."); setTimeout(() => msg(""), 2500);
    } catch (e) { msg("تعذر حفظ الصورة: " + errText(e), true); }
  }

  /* ---- show / reset ---- */
  window.studioReset = () => { sec.hidden = true; srcBlob = null; vinfo = null; if (vidUrl) URL.revokeObjectURL(vidUrl); vidEl = null; vidUrl = ""; $("#stSubText").value = ""; $("#stCtaText").value = ""; };
  window.studioOnOut = async blob => {
    if (vidUrl) URL.revokeObjectURL(vidUrl); vidEl = null; vidUrl = ""; srcBlob = blob; sec.hidden = false;
    const [sz, dur] = await Promise.all([vidSize(blob), mediaDur(blob)]); vinfo = { w: sz.w || 720, h: sz.h || 1280, dur: dur || 10 };
    if (!$("#stSubText").value) $("#stSubText").value = autoText();
    if (!$("#stCtaText").value) $("#stCtaText").value = $("#offer").value || "";
    await loadTpl(); { const dt = S.get("defTpl", ""); if (dt && tplCache[dt]) { applyTpl(tplCache[dt]); tplNote("طُبّق القالب الافتراضي «" + tplCache[dt].name + "»."); } }
    $("#stTrimS").value = ""; $("#stTrimE").value = ""; $("#stTrimE").placeholder = vinfo.dur.toFixed(1); syncSlider(); previewSoon();
  };
  $("#stSubAuto").onclick = () => { $("#stSubText").value = autoText(); previewSoon(); };
  sec.addEventListener("input", e => { if (e.target.id !== "stMusFile" && e.target.id !== "stMusVol") previewSoon(); });
  sec.addEventListener("change", e => { if (e.target.id !== "stMusFile") previewSoon(); });
  $("#stRefresh").onclick = drawPreview; $("#stCover").onclick = saveCover;
  $("#stPreset").onchange = e => { const p = PRESETS[e.target.value]; if (p) { ["stBr", "stCt", "stSa", "stWm"].forEach((id, i) => { $("#" + id).value = p[i]; }); previewSoon(); } };
  $("#stMute").addEventListener("change", () => { $("#stVol").disabled = $("#stMute").checked; });

  /* ---- templates ---- */
  const TPL_IDS = ["stSubOn", "stSubColor", "stSubSize", "stSubPos", "stSubBox", "stMusOn", "stMusVol", "stDuck", "stCtaOn", "stCtaWin", "stPriceOn", "stPriceCorner", "stPriceWin", "stLogoOn", "stLogoSrc", "stLogoCorner", "stLogoSize", "stPreset", "stBr", "stCt", "stSa", "stWm", "stVol", "stMute", "stPrev"];
  const TP = { all: () => DB.tx("readonly", x => x.getAll(), "t"), put: t => DB.tx("readwrite", x => x.put(t), "t"), del: id => DB.tx("readwrite", x => x.delete(id), "t") };
  let tplCache = {};
  const tplNote = (t, err) => { const n = $("#tplNote"); n.textContent = t || ""; n.style.color = err ? "var(--r)" : ""; };
  async function loadTpl() {
    let list = []; try { list = (await TP.all()) || []; } catch (e) { tplNote("تعذر قراءة القوالب: " + errText(e), true); }
    list.sort((p, q) => q.created - p.created); tplCache = Object.fromEntries(list.map(t => [t.id, t]));
    const def = S.get("defTpl", ""), keep = $("#tplSel").value;
    $("#tplSel").innerHTML = '<option value="">— اختر قالباً —</option>' + list.map(t => `<option value="${esc(t.id)}">${t.id === def ? "⭐ " : ""}${esc(t.name)}</option>`).join("");
    if (tplCache[keep]) $("#tplSel").value = keep;
  }
  const setFile = (inp, blob, name, type) => { try { const dt = new DataTransfer(); dt.items.add(new File([blob], name || "file", { type: type || blob.type })); inp.files = dt.files; } catch (e) { } };
  function applyTpl(t) {
    TPL_IDS.forEach(id => { const el = $("#" + id); if (!el || !(id in t.vals)) return; if (el.type === "checkbox") el.checked = !!t.vals[id]; else el.value = t.vals[id]; });
    if (t.ctaText != null) $("#stCtaText").value = t.ctaText;
    if (t.music) setFile($("#stMusFile"), t.music, t.musicName, t.musicType);
    if (t.logo) setFile($("#stLogoFile"), t.logo, t.logoName, t.logoType);
    $("#stVol").disabled = $("#stMute").checked; previewSoon();
  }
  async function saveTpl() {
    const name = (prompt("اسم القالب:", "") || "").trim(); if (!name) return;
    const withCta = confirm("هل تريد حفظ نص شريط الدعوة (مثل رقم الهاتف) داخل القالب؟\nموافق: يُحفظ ويُطبَّق مع القالب\nإلغاء: لا يُحفظ (يبقى نص كل إعلان)");
    const vals = {}; TPL_IDS.forEach(id => { const el = $("#" + id); vals[id] = el.type === "checkbox" ? el.checked : el.value; });
    const ex = Object.values(tplCache).find(t => t.name === name), mf = $("#stMusFile").files[0], lf = $("#stLogoFile").files[0];
    const t = { id: ex ? ex.id : Date.now().toString(36), name, created: ex ? ex.created : Date.now(), vals, ctaText: withCta ? $("#stCtaText").value : null, music: mf || null, musicName: mf ? mf.name : "", musicType: mf ? mf.type : "", logo: lf || null, logoName: lf ? lf.name : "", logoType: lf ? lf.type : "" };
    try { await TP.put(t); await loadTpl(); $("#tplSel").value = t.id; tplNote("تم حفظ القالب «" + name + "»" + (mf ? " مع ملف الموسيقى" : "") + "."); }
    catch (e) { tplNote("تعذر حفظ القالب: " + errText(e), true); }
  }
  const pickTpl = () => { const t = tplCache[$("#tplSel").value]; if (!t) tplNote("اختر قالباً أولاً.", true); return t; };
  $("#tplSave").onclick = saveTpl;
  $("#tplApply").onclick = () => { const t = pickTpl(); if (t) { applyTpl(t); tplNote("تم تطبيق القالب «" + t.name + "»."); } };
  $("#tplRun").onclick = () => { const t = pickTpl(); if (t) { applyTpl(t); tplNote("تم تطبيق القالب «" + t.name + "»، جاري التنفيذ…"); $("#stApply").click(); } };
  $("#tplStar").onclick = async () => { const t = pickTpl(); if (!t) return; if (S.get("defTpl", "") === t.id) { S.set("defTpl", ""); tplNote("أُلغي القالب الافتراضي."); } else { S.set("defTpl", t.id); tplNote("«" + t.name + "» هو القالب الافتراضي، يُطبَّق تلقائياً عند فتح الاستوديو."); } await loadTpl(); };
  $("#tplDel").onclick = async () => { const t = pickTpl(); if (!t || !confirm("حذف القالب «" + t.name + "»؟")) return; await TP.del(t.id); if (S.get("defTpl", "") === t.id) S.set("defTpl", ""); await loadTpl(); tplNote("تم حذف القالب."); };
  loadTpl();

  /* ---- apply ---- */
  async function apply() {
    if (!srcBlob || !vinfo) return msg("لا يوجد فيديو لتعديله بعد.", true);
    const wantMusic = $("#stMusOn").checked && $("#stMusFile").files[0], trim = getTrim(vinfo), color = colorChain(), au = audioSettings(), changedAudio = Math.abs(au.gain - 1) > .01;
    if ($("#stMusOn").checked && !wantMusic) return msg("اختر ملف الموسيقى أولاً.", true);
    $("#stApply").disabled = true; window.__ph = "تطبيق التعديلات"; msg("جاري تجهيز التعديلات…");
    try {
      const layers = await collect(vinfo);
      if (!layers.length && !wantMusic && !trim && !color && !changedAudio) throw new Error("فعّل أداة واحدة على الأقل (ترجمة أو موسيقى أو شريط أو ملصق أو شعار أو قص أو ألوان أو تغيير الصوت).");
      const f = await loadFF(); msg("جاري تطبيق التعديلات…");
      for (const n of ["in.mp4", "edit.mp4", "m.bin", ...Array.from({ length: 40 }, (_, i) => `l${i}.png`)]) await f.deleteFile(n).catch(() => { });
      await f.writeFile("in.mp4", new Uint8Array(await srcBlob.arrayBuffer()));
      for (let i = 0; i < layers.length; i++) { const b = await new Promise(ok => layers[i].canvas.toBlob(ok, "image/png")); await f.writeFile(`l${i}.png`, new Uint8Array(await b.arrayBuffer())); }
      if (wantMusic) await f.writeFile("m.bin", new Uint8Array(await $("#stMusFile").files[0].arrayBuffer()));
      const hasAudio = !!(await probeClip(f, "in.mp4")).a, vol = (+$("#stMusVol").value || 25) / 100;
      const outDur = trim ? trim.l : vinfo.dur, mk2 = (duck, simple) => ({ layers, dur: outDur, hasAudio, trim, color, gain: au.gain, mute: au.mute, music: wantMusic ? { vol, duck, simple: !!simple } : null });
      let code = await f.exec(studioArgs(mk2($("#stDuck").checked)));
      if (code !== 0 && wantMusic && $("#stDuck").checked) { msg("تعذر خفض الموسيقى أثناء الكلام، جاري المحاولة بدونه…"); code = await f.exec(studioArgs(mk2(false))); }
      if (code !== 0 && wantMusic) { msg("جاري المحاولة بطريقة دمج صوت أبسط…"); code = await f.exec(studioArgs(mk2(false, true))); }
      if (code !== 0) throw new Error("فشل تطبيق التعديلات.");
      const data = await f.readFile("edit.mp4"), edBlob = new Blob([data], { type: "video/mp4" }), fn = (cur && cur.fn) || "ad";
      setOut("edit", edBlob, fn + "_edited.mp4"); let epBlob = null;
      if (cur) { cur.edit = edBlob; cur.ep = null; await saveCur(); }
      msg("تم تطبيق التعديلات.");
      if ($("#stPrev").checked) {
        try { window.__ph = "إنشاء المعاينة"; epBlob = await makePreview(f, edBlob, "edit.mp4"); setOut("ep", epBlob, fn + "_edited_preview.mp4"); if (cur) { cur.ep = epBlob; await saveCur(); } msg("تم إنشاء النسخة المعدّلة ومعاينتها."); }
        catch (e) { msg("تم التعديل، لكن تعذر إنشاء المعاينة: " + errText(e), true); }
      }
      renderProjects(); ["in.mp4", "edit.mp4", "m.bin", ...layers.map((_, i) => `l${i}.png`)].forEach(n => f.deleteFile(n).catch(() => { }));
      $("#edit-lbl").scrollIntoView({ behavior: "smooth" });
    } catch (e) { msg("خطأ في التعديل: " + errText(e), true); }
    window.__ph = "الدمج"; $("#stApply").disabled = false;
  }
  $("#stApply").onclick = apply;
});
