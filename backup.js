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
    const files = [], meta = { v: 1, app: "BUP", date: Date.now(), projects: [], portfolio: [], biz: S.get("biz", null), wzPrefs: S.get("wzPrefs", null) };
    const put = async (name, blob) => { files.push({ name, data: new Uint8Array(await blob.arrayBuffer()) }); return name; };
    for (const p of (await DB.all()) || []) {
      const c = { ...p }; delete c.audio; delete c.out; delete c.prev;
      if (isBlob(p.audio)) c.audioFile = await put("files/p-" + p.id + "-audio.wav", p.audio);
      if (withVideos && isBlob(p.out)) c.outFile = await put("files/p-" + p.id + "-out.mp4", p.out);
      if (withVideos && isBlob(p.prev)) c.prevFile = await put("files/p-" + p.id + "-prev.mp4", p.prev);
      meta.projects.push(c);
    }
    for (const w of (await DB.tx("readonly", s => s.getAll(), "w")) || []) {
      if (!isBlob(w.blob)) continue; const c = { ...w }; delete c.blob; c.blobFile = await put("files/w-" + w.id + ".mp4", w.blob); meta.portfolio.push(c);
    }
    files.unshift({ name: "backup.json", data: enc.encode(JSON.stringify(meta)) });
    return window.__zipStore(files);
  }
  async function importBackup(file) {
    const files = unzip(await file.arrayBuffer()); if (!files["backup.json"]) throw new Error("الملف ليس نسخة احتياطية من BUP");
    const meta = JSON.parse(dec.decode(files["backup.json"])), blob = (n, t) => n && files[n] ? new Blob([files[n]], { type: t }) : null;
    let np = 0, nw = 0;
    for (const c of meta.projects || []) {
      const p = { ...c }; delete p.audioFile; delete p.outFile; delete p.prevFile;
      const a = blob(c.audioFile, "audio/wav"), o = blob(c.outFile, "video/mp4"), v = blob(c.prevFile, "video/mp4"); if (a) p.audio = a; if (o) p.out = o; if (v) p.prev = v;
      await DB.put(p); np++;
    }
    for (const c of meta.portfolio || []) { const w = { ...c }; delete w.blobFile; const b = blob(c.blobFile, "video/mp4"); if (!b) continue; w.blob = b; await DB.tx("readwrite", s => s.put(w), "w"); nw++; }
    let reload = false;
    if (meta.biz && confirm("هل تريد استعادة بيانات صفحتك التجارية (الملف التجاري والباقات)؟ ستحل محل الحالية.")) { S.set("biz", meta.biz); reload = true; }
    return { np, nw, reload };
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
      const r = await importBackup(f); msg("تم استيراد " + r.np + " إعلان و" + r.nw + " عمل من المعرض."); await renderProjects();
      if (r.reload) setTimeout(() => location.reload(), 800); else setTimeout(() => msg(""), 3500);
    } catch (err) { msg("تعذر الاستيراد: " + errText(err), true); }
  };
  $("#btnPersist").onclick = async () => { try { await navigator.storage.persist(); } catch (e) { } info(); };
  $("#btnAds").addEventListener("click", info);
  window.__unzip = unzip; window.__makeBackup = makeBackup; window.__importBackup = importBackup;
});
