document.addEventListener("DOMContentLoaded", () => {
  const enc = new TextEncoder(), dec = new TextDecoder();
  function unzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf); let e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("الملف ليس نسخة احتياطية صالحة");
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = {};
    for (let i = 0; i < n; i++) {
      const method = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl)), lnl = dv.getUint16(lo + 26, true), lel = dv.getUint16(lo + 28, true), start = lo + 30 + lnl + lel;
      if (method !== 0) throw new Error("صيغة الملف غير مدعومة");
      out[name] = u8.slice(start, start + csz); p += 46 + nl + el + cl;
    }
    return out;
  }
  async function makeBackup(withVideos) {
    const files = [], meta = { v: 1, app: "BUP", date: Date.now(), projects: [], portfolio: [], templates: [], biz: S.get("biz", null), wzPrefs: S.get("wzPrefs", null) };
    const put = async (name, blob) => { files.push({ name, data: new Uint8Array(await blob.arrayBuffer()) }); return name; };
    for (const p of (await DB.all()) || []) {
      const c = { ...p }; delete c.audio; delete c.out; delete c.prev; delete c.edit; delete c.ep;
      if (isBlob(p.audio)) c.audioFile = await put("files/p-" + p.id + "-audio.wav", p.audio);
      if (withVideos && isBlob(p.out)) c.outFile = await put("files/p-" + p.id + "-out.mp4", p.out);
      if (withVideos && isBlob(p.prev)) c.prevFile = await put("files/p-" + p.id + "-prev.mp4", p.prev);
      if (withVideos && isBlob(p.edit)) c.editFile = await put("files/p-" + p.id + "-edit.mp4", p.edit);
      if (withVideos && isBlob(p.ep)) c.epFile = await put("files/p-" + p.id + "-ep.mp4", p.ep);
      meta.projects.push(c);
    }
    for (const w of (await DB.tx("readonly", s => s.getAll(), "w")) || []) {
      if (!isBlob(w.blob)) continue; const c = { ...w }; delete c.blob; c.blobFile = await put("files/w-" + w.id + ".mp4", w.blob); meta.portfolio.push(c);
    }
    for (const t of (await DB.tx("readonly", x => x.getAll(), "t")) || []) {
      const c = { ...t }; delete c.music; delete c.logo;
      if (isBlob(t.music)) c.musicFile = await put("files/t-" + t.id + "-music.bin", t.music);
      if (isBlob(t.logo)) c.logoFile = await put("files/t-" + t.id + "-logo.bin", t.logo);
      meta.templates.push(c);
    }
    files.unshift({ name: "backup.json", data: enc.encode(JSON.stringify(meta)) });
    return window.__zipStore(files);
  }
  async function importBackup(file) {
    const files = unzip(await file.arrayBuffer()); if (!files["backup.json"]) throw new Error("الملف ليس نسخة احتياطية من BUP");
    const meta = JSON.parse(dec.decode(files["backup.json"])), blob = (n, t) => n && files[n] ? new Blob([files[n]], { type: t }) : null;
    let np = 0, nw = 0;
    for (const c of meta.projects || []) {
      const p = { ...c }; delete p.audioFile; delete p.outFile; delete p.prevFile; delete p.editFile; delete p.epFile;
      const a = blob(c.audioFile, "audio/wav"), o = blob(c.outFile, "video/mp4"), v = blob(c.prevFile, "video/mp4"); if (a) p.audio = a; if (o) p.out = o; if (v) p.prev = v;
      const ed = blob(c.editFile, "video/mp4"), ep = blob(c.epFile, "video/mp4"); if (ed) p.edit = ed; if (ep) p.ep = ep;
      await DB.put(p); np++;
    }
    for (const c of meta.portfolio || []) { const w = { ...c }; delete w.blobFile; const b = blob(c.blobFile, "video/mp4"); if (!b) continue; w.blob = b; await DB.tx("readwrite", s => s.put(w), "w"); nw++; }
    let nt = 0;
    for (const c of meta.templates || []) {
      const t = { ...c }; delete t.musicFile; delete t.logoFile;
      const mb = blob(c.musicFile, c.musicType || "audio/mpeg"), lb = blob(c.logoFile, c.logoType || "image/png"); t.music = mb || null; t.logo = lb || null;
      await DB.tx("readwrite", x => x.put(t), "t"); nt++;
    }
    let reload = false;
    if (meta.biz && confirm("هل تريد استعادة بيانات صفحتك التجارية (الملف التجاري والباقات)؟ ستحل محل الحالية.")) { S.set("biz", meta.biz); reload = true; }
    return { np, nw, nt, reload };
  }
  async function info() {
    let t = "";
    try {
      const st = navigator.storage, per = st && st.persisted ? await st.persisted() : null, est = st && st.estimate ? await st.estimate() : null;
      t = per === true ? "التخزين محمي من الحذف التلقائي ✓" : per === false ? "⚠ التخزين غير محمي: قد يحذفه المتصفح أو تطبيقات تنظيف الهاتف، فأنشئ نسخة احتياطية دورياً." : "";
      if (est && est.usage) t += " • المستخدم: " + (est.usage / 1048576).toFixed(1) + " MB";
      $("#btnPersist").hidden = per !== false || !(st && st.persist);
    } catch (e) { }
    const lb = S.get("lastBackup", 0); t += " • آخر نسخة احتياطية: " + (lb ? new Date(lb).toLocaleDateString("fr-FR") : "لم تُنشأ بعد");
    $("#stNote").textContent = t.trim();
  }
  $("#btnBackup").onclick = async () => {
    const withV = confirm("هل تريد تضمين فيديوهات الإعلانات المدمجة في النسخة؟\nموافق: نسخة كاملة (حجم أكبر)\nإلغاء: بدونها (أخف)");
    msg("جاري إنشاء النسخة الاحتياطية…");
    try {
      const blob = await makeBackup(withV), a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "BUP_backup_" + new Date().toISOString().slice(0, 10) + ".zip"; a.click();
      S.set("lastBackup", Date.now()); msg("تم إنشاء النسخة (" + (blob.size / 1048576).toFixed(1) + " MB). احفظها خارج الهاتف أيضاً."); setTimeout(() => msg(""), 4000); info();
    } catch (e) { msg("تعذر إنشاء النسخة: " + errText(e), true); }
  };
  $("#btnRestore").onclick = () => $("#restoreIn").click();
  $("#restoreIn").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    msg("جاري الاستيراد…");
    try {
      const r = await importBackup(f); msg("تم استيراد " + r.np + " إعلان و" + r.nw + " عمل من المعرض و" + r.nt + " قالب تعديل."); await renderProjects();
      if (r.reload) setTimeout(() => location.reload(), 800); else setTimeout(() => msg(""), 3500);
    } catch (err) { msg("تعذر الاستيراد: " + errText(err), true); }
  };
  $("#btnPersist").onclick = async () => { try { await navigator.storage.persist(); } catch (e) { } info(); };
  $("#btnAds").addEventListener("click", info);
  /* ---- import API keys from a txt file ---- */
  function decodeText(buf) {
    const u = new Uint8Array(buf);
    if (u[0] === 0xFF && u[1] === 0xFE) return new TextDecoder("utf-16le").decode(u.subarray(2));
    if (u[0] === 0xFE && u[1] === 0xFF) return new TextDecoder("utf-16be").decode(u.subarray(2));
    return new TextDecoder("utf-8").decode(u).replace(/^\uFEFF/, "");
  }
  function parseKeys(text) {
    const found = [], skipped = [];
    text.split(/[\r\n;,]+/).forEach(raw => {
      let t = raw.trim(); if (!t || /^(#|\/\/)/.test(t)) return;
      if (t.includes("=")) t = t.slice(t.lastIndexOf("=") + 1);
      t = t.trim().replace(/^["'`]+|["'`]+$/g, "");
      if (/^[A-Za-z0-9_\-.]{20,200}$/.test(t)) found.push(t); else skipped.push(raw.trim().slice(0, 24));
    });
    return { found, skipped };
  }
  document.querySelectorAll("input[data-keyfile]").forEach(inp => inp.addEventListener("change", async e => {
    const id = inp.dataset.keyfile, f = e.target.files[0]; e.target.value = ""; if (!f) return;
    const out = $("#testOut");
    try {
      const { found, skipped } = parseKeys(decodeText(await f.arrayBuffer()));
      if (!found.length) { out.innerHTML = `<div class="bad">لم أجد أي مفتاح صالح في الملف. اكتب كل مفتاح في سطر مستقل.</div>`; return; }
      const box = $("#" + id), have = box.value.split(/\s+/).filter(Boolean), merged = [...new Set([...have, ...found])], added = merged.length - have.length;
      box.value = merged.join("\n"); S.set(id, box.value);
      const odd = found.filter(k => !k.startsWith("AIza")).length;
      out.innerHTML = `<div class="ok">تمت إضافة ${added} مفتاح${found.length - added ? " (تجاهل " + (found.length - added) + " مكرر)" : ""} وحُفظت تلقائياً.</div>` + (skipped.length ? `<div class="bad">تعذّر قراءة ${skipped.length} سطر.</div>` : "") + (odd ? `<div class="mut">${odd} مفتاح بصيغة غير معتادة (المفاتيح تبدأ عادة بـ AIza).</div>` : "") + `<div class="mut">جاري اختبار المفاتيح…</div>`;
      const head = out.innerHTML; await testKeys(); out.innerHTML = head.replace(/<div class="mut">جاري اختبار المفاتيح…<\/div>/, "") + out.innerHTML;
    } catch (err) { out.innerHTML = `<div class="bad">تعذر قراءة الملف: ${esc(errText(err))}</div>`; }
  }));
  window.__unzip = unzip; window.__makeBackup = makeBackup; window.__importBackup = importBackup;
});
