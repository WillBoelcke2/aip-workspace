// Robô das atas: todo dia às 6h (Brasília) lê as anotações do Gemini das reuniões de cada pessoa do time
// e grava a reunião e as tarefas no workspace. Usa delegação em todo o domínio (sem chave e sem senha):
// a conta de serviço da função assina um pedido em nome de cada pessoa, só com a permissão de ler arquivos do Meet.
const { onSchedule } = require("firebase-functions/v2/scheduler");
const logger = require("firebase-functions/logger");
const admin = require("firebase-admin");
const { GoogleAuth } = require("google-auth-library");
const { workspace } = require("./core");
const seed = require("./seed");
const { report } = require("./status");
const { reviewer, SCHEMA: REV_SCHEMA } = require("./review");
const metas = require("./metas");
const redes = require("./redes");
const feedback = require("./feedback");
const zlib = require("zlib");

admin.initializeApp();
const DOMAIN = "aipathology.com.br";
const SCOPE = "https://www.googleapis.com/auth/drive.meet.readonly";
const READ = "https://www.googleapis.com/auth/drive.readonly";
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });

// Chamada às APIs do Google com novas tentativas quando o limite de uso momentâneo é atingido (429, 403 de "rate limit") ou o serviço oscila (5xx).
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function gfetch(url, opts) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, opts);
    if (r.ok || i >= 4) return r;
    let retry = r.status === 429 || r.status >= 500;
    if (!retry && r.status === 403) { const t = await r.clone().text().catch(() => ""); retry = /rate ?limit|quota/i.test(t); }
    if (!retry) return r;
    await sleep(1500 * Math.pow(2, i) + Math.random() * 800);
  }
}
async function userToken(sa, email, scope) {
  const now = Math.floor(Date.now() / 1000);
  const payload = JSON.stringify({ iss: sa, sub: email, scope: scope || SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 1800 });
  const client = await auth.getClient();
  const sig = await client.request({ url: "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" + encodeURIComponent(sa) + ":signJwt", method: "POST", data: { payload } });
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: sig.data.signedJwt }) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error_description || j.error || "token " + r.status);
  return j.access_token;
}

exports.atasBot = onSchedule({ schedule: "0 6 * * *", timeZone: "America/Sao_Paulo", region: "southamerica-east1", timeoutSeconds: 540, memory: "512MiB" }, async () => {
  const db = admin.firestore();
  const [ps, ms] = await Promise.all([db.collection("pages").get(), db.collection("members").get()]);
  const pages = new Map(ps.docs.map(d => [d.id, Object.assign({ id: d.id }, d.data())]));
  const members = ms.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(m => m.id.endsWith("@" + DOMAIN));
  const ws = workspace(pages, members), stat = { ts: Date.now(), atas: 0, tarefas: 0, pessoas: 0, achados: 0, pulos: {}, erros: {} }, tried = new Set(), found = new Set(), failed = new Map(), texts = new Map(), toks = new Map(), pulo = k => { stat.pulos[k] = (stat.pulos[k] || 0) + 1; };
  if (!ws.meetDb()) { stat.erro = "Base Reuniões não encontrada"; await report(db, "atas", stat); logger.warn("atasBot", stat); return; }
  const sa = (await auth.getCredentials()).client_email;
  const since = new Date(Date.now() - 3 * 864e5).toISOString();
  const q = "mimeType='application/vnd.google-apps.document' and trashed=false and modifiedTime>'" + since + "' and name contains 'Gemini'";
  for (const m of members) {
    try {
      const tk = await userToken(sa, m.id), H = { Authorization: "Bearer " + tk }; let rd;
      const lr = await gfetch("https://www.googleapis.com/drive/v3/files?pageSize=50&orderBy=modifiedTime&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=" + encodeURIComponent("files(id,name,modifiedTime,owners(emailAddress))") + "&q=" + encodeURIComponent(q), { headers: H });
      const lj = await lr.json(); if (!lr.ok) throw new Error((lj.error && lj.error.message) || "drive " + lr.status);
      stat.pessoas++;
      for (const f of lj.files || []) {
        if (!/gemini/i.test(f.name) || tried.has(f.id)) continue;
        found.add(f.id);
        if (ws.seen(f.id)) { tried.add(f.id); pulo("já importadas"); continue; }
        // a permissão estreita (arquivos do Meet) lista as anotações mas, por delegação, não deixa baixar o texto;
        // se a leitura do Drive estiver autorizada no Admin Console, usa essa para baixar só os documentos listados aqui
        if (rd === undefined) rd = await userToken(sa, m.id, READ).catch(() => null);
        if (rd) toks.set(m.id, rd);
        const er = await gfetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(f.id) + "/export?mimeType=text/markdown", { headers: rd ? { Authorization: "Bearer " + rd } : H });
        if (!er.ok) { failed.set(f.id, (f.name || "").slice(0, 60) + ": " + (await er.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 140)); continue; }
        tried.add(f.id); failed.delete(f.id);
        const owner = (f.owners && f.owners[0] && f.owners[0].emailAddress) || m.id;
        const md = await er.text(), { docs, why, tarefas, reuniao, meet } = ws.build(f, md, owner, "bot");
        if (meet) texts.set(meet, md);
        if (!docs.length) { pulo(why === "private" ? "reservadas (1:1 ou menos de 3 pessoas)" : why === "empty" ? "sem resumo nem próximas etapas" : why === "seen" ? "já importadas" : String(why)); continue; }
        const batch = db.batch(); docs.forEach(d => batch.set(db.collection("pages").doc(d.id), d)); await batch.commit();
        if (reuniao) stat.atas++; else pulo("segunda anotação da mesma reunião (juntada)"); stat.tarefas += tarefas || 0;
      }
    } catch (e) { stat.erros[m.id.split("@")[0]] = String(e.message || e).slice(0, 160); }
  }
  // ---- revisão: compara cada reunião nova com as tarefas abertas (concluir, adiar, repassar, juntar, agrupar, vagas) ----
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const rv = reviewer(pages, members), mdb = ws.meetDb(), auto = !(mdb && mdb.revAuto === false);
  stat.revisadas = 0; stat.aplicadas = 0; stat.sugestoes = 0;
  const write = async docs => { for (let i = 0; i < docs.length; i += 400) { const b = db.batch(); docs.slice(i, i + 400).forEach(d => { b.set(db.collection("pages").doc(d.id), d); pages.set(d.id, d); }); await b.commit(); } };
  for (const meet of rv.pending(4, today).slice(0, 10)) {
    try {
      let md = texts.get(meet.id);
      if (!md) { // reunião importada em outra execução: baixa o texto de novo, primeiro com a conta de quem é dono do documento
        const order = [meet.gowner].concat(members.map(m => m.id)).filter((e, i, a) => e && a.indexOf(e) === i && members.some(m => m.id === e)).slice(0, 8);
        for (const e of order) { let tk = toks.get(e); if (!tk) { tk = await userToken(sa, e, READ).catch(() => null); if (tk) toks.set(e, tk); } if (!tk) continue;
          const er = await gfetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(meet.gdoc || meet.gdocs[0]) + "/export?mimeType=text/markdown", { headers: { Authorization: "Bearer " + tk } });
          if (er.ok) { md = await er.text(); break; } }
      }
      if (!md) { stat.revErro = "não consegui reler a ata de " + String(meet.title || "").slice(0, 50); continue; }
      const cands = rv.candidates(meet); if (!cands.length) { await write([Object.assign({}, meet, { rev: { ts: Date.now(), itens: [], lidas: 0 } })]); continue; }
      const ai = await gemini(rv.prompt(meet, md, cands, today), REV_SCHEMA), { docs, rev } = rv.apply(meet, ai.items, md, cands, today, { auto, model: ai.model });
      await write(docs); stat.revisadas++; stat.modelo = ai.model;
      stat.aplicadas += rev.itens.filter(i => i.estado === "aplicada").length; stat.sugestoes += rev.itens.filter(i => i.estado === "sugerida").length;
    } catch (e) { stat.revErro = String(e.message || e).slice(0, 180); }
  }
  // ---- pauta de pendências da véspera e pergunta sobre tarefas paradas ----
  try { const ps = rv.pautas(today, [...pages.values()].filter(p => p.kind === "cal")); if (ps.length) await write(ps); stat.pautas = ps.length;
    const asks = rv.staleAsks(today); if (asks.length) await write(asks); stat.perguntas = asks.length; } catch (e) { stat.revErro = String(e.message || e).slice(0, 180); }
  const acc = rv.stats(); stat.certas = acc.certas; stat.erradas = acc.erradas; stat.pendentes = acc.pendentes;
  stat.achados = found.size;
  if (failed.size) { stat.pulos["não consegui ler o documento"] = failed.size; stat.leitura = [...failed.values()][0]; }
  await db.collection("settings").doc("atasBot").set(stat);
  await report(db, "atas", stat);
  logger.info("atasBot", stat);
});

// ---------- Radar Seed: lê os e-mails do dono do workspace e atualiza o CRM de fundos ----------
const GMAIL = "https://www.googleapis.com/auth/gmail.readonly";
const MODELS = (process.env.SEED_MODELS || "gemini-3.6-flash,gemini-3.5-flash,gemini-3-flash-preview,gemini-2.5-flash").split(",");
const b64 = s => Buffer.from(String(s || "").replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
function bodyText(p) {
  if (!p) return "";
  if (p.mimeType === "text/plain" && p.body && p.body.data) return b64(p.body.data);
  for (const c of p.parts || []) { const t = bodyText(c); if (t) return t; }
  if (p.mimeType === "text/html" && p.body && p.body.data) return b64(p.body.data).replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");
  return "";
}
const clean = t => String(t || "").split(/\r?\n/).filter(l => !/^\s*>/.test(l)).join("\n").replace(/\n?On .{0,120}wrote:[\s\S]*$/i, "").replace(/\n?Em .{0,120}escreveu:[\s\S]*$/i, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
async function gemini(text, schema) {
  const client = await auth.getClient(), project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT; let last = "";
  for (const m of MODELS) {
    try {
      const r = await client.request({ url: "https://aiplatform.googleapis.com/v1/projects/" + project + "/locations/global/publishers/google/models/" + m.trim() + ":generateContent", method: "POST",
        data: { contents: [{ role: "user", parts: [{ text }] }], generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: schema || seed.SCHEMA } } });
      const out = (((r.data.candidates || [])[0] || {}).content || {}).parts || [];
      return { model: m.trim(), items: JSON.parse(out.map(p => p.text || "").join("") || (schema ? "{}" : "[]")) };
    } catch (e) { last = String((e.response && e.response.data && e.response.data.error && e.response.data.error.message) || e.message || e).slice(0, 200); }
  }
  throw new Error("Gemini: " + last);
}

exports.seedRadar = onSchedule({ schedule: "20 6 * * *", timeZone: "America/Sao_Paulo", region: "southamerica-east1", timeoutSeconds: 540, memory: "512MiB" }, async () => {
  const db = admin.firestore(), stat = { ts: Date.now(), conversas: 0, atualizados: 0, novos: 0, modelo: "", erro: "" };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const stRef = db.collection("settings").doc("seedBot");
  try {
    const [ps, ow, prev, ms] = await Promise.all([db.collection("pages").get(), db.collection("settings").doc("owner").get(), stRef.get(), db.collection("members").get()]);
    const pages = new Map(ps.docs.map(d => [d.id, Object.assign({ id: d.id }, d.data())]));
    const owner = ow.exists && ow.data().email; if (!owner) throw new Error("dono do workspace não definido");
    if (!seed.fundDb(pages)) throw new Error("base de fundos não encontrada");
    const ownerName = ((ms.docs.find(d => d.id === owner) || { data: () => ({}) }).data().name) || "";
    const seen = new Set((prev.exists && prev.data().seen) || []);
    const sa = (await auth.getCredentials()).client_email, H = { Authorization: "Bearer " + await userToken(sa, owner, GMAIL) };
    // uma vez só, depois da correção do limite de 15 itens: relê os últimos 14 dias, inclusive conversas já vistas
    const back = !(prev.exists && prev.data().releitura1);
    const days = back ? 14 : new Date(today + "T12:00:00Z").getUTCDay() === 1 ? 3 : 2;
    const G = "https://gmail.googleapis.com/gmail/v1/users/me/";
    const lr = await gfetch(G + "threads?maxResults=" + (back ? 200 : 60) + "&q=" + encodeURIComponent("newer_than:" + days + "d -category:promotions -category:social -category:forums"), { headers: H });
    const lj = await lr.json(); if (!lr.ok) throw new Error((lj.error && lj.error.message) || "gmail " + lr.status);
    const threads = [], marks = [];
    for (const t of lj.threads || []) {
      const tr = await gfetch(G + "threads/" + t.id + "?format=full", { headers: H }); if (!tr.ok) continue;
      const tj = await tr.json(), msgs = tj.messages || [], lastM = msgs[msgs.length - 1]; if (!lastM) continue;
      const key = t.id + ":" + lastM.id; if (seen.has(key) && !back) continue; if (!seen.has(key)) marks.push(key);
      const hd = (m, n) => ((m.payload && m.payload.headers) || []).find(h => h.name.toLowerCase() === n) || { value: "" };
      const people = msgs.map(m => hd(m, "from").value + " " + hd(m, "to").value + " " + hd(m, "cc").value).join(" ").toLowerCase();
      const ext = (people.match(/[\w.+-]+@[\w.-]+/g) || []).filter(e => !e.endsWith("@" + DOMAIN) && !/no-?reply|notification|mailer-daemon|calendar-notification|@google\.com|@docs\.google\.com/.test(e));
      if (!ext.length) continue;
      const lastFrom = hd(lastM, "from").value.toLowerCase();
      const mine = m => hd(m, "from").value.toLowerCase().includes(owner.toLowerCase()), dayOf = m => new Date(+m.internalDate || Date.now()).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
      let k = msgs.length; const runDays = new Set(); while (k > 0 && mine(msgs[k - 1])) { runDays.add(dayOf(msgs[k - 1])); k--; }
      threads.push({ outRun: runDays.size, hadIn: k > 0, dir: lastFrom.includes(owner.toLowerCase()) ? "out" : "in", lastDate: new Date(+lastM.internalDate || Date.now()).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }), id: t.id, subject: hd(msgs[0], "subject").value.slice(0, 140), msgs: msgs.slice(-2).map(m => ({ date: new Date(+m.internalDate || Date.now()).toISOString().slice(0, 10), from: hd(m, "from").value.slice(0, 120), to: hd(m, "to").value.slice(0, 160), text: clean(bodyText(m.payload) || m.snippet).slice(0, 1400) })) });
      if (threads.length >= (back ? 140 : 40)) break;
    }
    stat.conversas = threads.length;
    let items = [];
    for (let i = 0; i < threads.length; i += 20) { const g = await gemini(seed.prompt(threads.slice(i, i + 20), seed.fundList(pages), today, ownerName)); stat.modelo = g.model; items = items.concat(Array.isArray(g.items) ? g.items : []); }
    const tmeta = new Map(threads.map(t => [t.id, t]));
    items.forEach(it => { const m = tmeta.get(String(it.thread || "").replace(/^thread\s+/, "")); if (m) { it.dir = m.dir; it.lastDate = m.lastDate; it.outRun = m.outRun; it.hadIn = m.hadIn; } });
    const res = seed.apply(pages, items, today, { backfill: back }); if (back) stat.releitura = days + " dias";
    stat.atualizados = res.rep.up.length; stat.novos = res.rep.novo.length;
    const docs = res.docs.concat([seed.reportPage(pages, res, today, threads.length + (threads.length === 1 ? " conversa externa lida." : " conversas externas lidas."))]);
    const batch = db.batch(); docs.forEach(d => batch.set(db.collection("pages").doc(d.id), d)); await batch.commit();
    await stRef.set(Object.assign({}, stat, { releitura1: true, seen: [...seen, ...marks].slice(-800) }));
  } catch (e) { stat.erro = String(e.message || e).slice(0, 300); await stRef.set(stat, { merge: true }); }
  await report(db, "seed", stat);
  logger.info("seedRadar", stat);
});

// ---------- Backup diário: copia todo o banco do workspace para o Storage e guarda 30 dias ----------
exports.backup = onSchedule({ schedule: "10 3 * * *", timeZone: "America/Sao_Paulo", region: "southamerica-east1", timeoutSeconds: 540, memory: "1GiB" }, async () => {
  const db = admin.firestore(), stat = { ts: Date.now(), docs: 0, kb: 0, guardados: 0, erro: "" };
  try {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const cfg = JSON.parse(process.env.FIREBASE_CONFIG || "{}"), project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
    const bucket = admin.storage().bucket(cfg.storageBucket || project + ".firebasestorage.app");
    const dump = { feito: new Date().toISOString() };
    for (const c of ["pages", "members", "settings"]) { const sn = await db.collection(c).get(); dump[c] = sn.docs.map(d => Object.assign({ id: d.id }, d.data())); stat.docs += sn.size; }
    const buf = zlib.gzipSync(Buffer.from(JSON.stringify(dump)));
    await bucket.file("backups/" + today + ".json.gz").save(buf, { contentType: "application/gzip", resumable: false });
    stat.kb = Math.round(buf.length / 1024);
    const [files] = await bucket.getFiles({ prefix: "backups/" });
    const names = files.map(f => f.name).filter(n => /^backups\/\d{4}-\d\d-\d\d\.json\.gz$/.test(n)).sort();
    for (const n of names.slice(0, Math.max(0, names.length - 30))) await bucket.file(n).delete();
    stat.guardados = Math.min(names.length, 30);
  } catch (e) { stat.erro = String(e.message || e).slice(0, 300); }
  await report(db, "backup", stat);
  logger.info("backup", stat);
});

// ---------- Agenda: copia a agenda de cada pessoa para o workspace, de hora em hora ----------
// Guarda só horário, título e link do evento. Cada pessoa lê a própria cópia; administradores conseguem ler todas.
const CAL = "https://www.googleapis.com/auth/calendar.readonly";
exports.calSync = onSchedule({ schedule: "10 6-21 * * *", timeZone: "America/Sao_Paulo", region: "southamerica-east1", timeoutSeconds: 540, memory: "512MiB" }, async () => {
  const db = admin.firestore(), stat = { ts: Date.now(), pessoas: 0, eventos: 0, erros: {} };
  const ms = await db.collection("members").get(), members = ms.docs.map(d => d.id).filter(e => e.endsWith("@" + DOMAIN));
  const sa = (await auth.getCredentials()).client_email;
  const from = new Date(Date.now() - 7 * 864e5).toISOString(), to = new Date(Date.now() + 45 * 864e5).toISOString();
  for (const email of members) {
    try {
      const tk = await userToken(sa, email, CAL);
      const r = await gfetch("https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=600&timeZone=America/Sao_Paulo&timeMin=" + encodeURIComponent(from) + "&timeMax=" + encodeURIComponent(to) + "&fields=" + encodeURIComponent("items(id,status,summary,htmlLink,hangoutLink,visibility,start,end,attendees(self,responseStatus))"), { headers: { Authorization: "Bearer " + tk } });
      const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || "calendar " + r.status);
      const events = (j.items || []).filter(e => e.status !== "cancelled" && e.start && !(e.attendees || []).some(a => a.self && a.responseStatus === "declined")).map(e => {
        const allDay = !!e.start.date, s0 = e.start.dateTime || "", e0 = (e.end && e.end.dateTime) || "", priv = e.visibility === "private" || e.visibility === "confidential";
        return { id: e.id, title: priv ? "Ocupado" : String(e.summary || "(sem título)").slice(0, 160), date: allDay ? e.start.date : s0.slice(0, 10), time: allDay ? "" : s0.slice(11, 16), end: allDay ? "" : e0.slice(11, 16), link: priv ? "" : e.htmlLink || "", meet: priv ? "" : e.hangoutLink || "" };
      });
      const id = "cal-" + email.toLowerCase().replace(/[^\w]/g, "_"), ref = db.collection("pages").doc(id), sig = JSON.stringify(events), cur = await ref.get();
      stat.pessoas++; stat.eventos += events.length;
      if (cur.exists && cur.data().sig === sig.length + ":" + sig.slice(0, 40) + sig.slice(-40) && JSON.stringify(cur.data().events) === sig) continue;
      await ref.set({ id, kind: "cal", title: "Agenda", parent: "__agenda", order: 0, props: {}, blocks: [], events, sig: sig.length + ":" + sig.slice(0, 40) + sig.slice(-40), lock: true, acl: [email], ts: Date.now(), sid: "bot", by: "bot" });
    } catch (e) { stat.erros[email.split("@")[0]] = String(e.message || e).slice(0, 160); }
  }
  await report(db, "agenda", stat);
  logger.info("calSync", stat);
});

// ---------- Robô das metas: toda segunda lê o report semanal e as notas da reunião e deixa sugestões para aprovar ----------
exports.metasBot = onSchedule({ schedule: "0 13 * * 1", timeZone: "America/Sao_Paulo", region: "southamerica-east1", timeoutSeconds: 540, memory: "512MiB" }, async () => {
  const db = admin.firestore(), stat = { ts: Date.now(), fontes: 0, sugestoes: 0, acumuladas: 0, pendentes: 0, modelo: "", erro: "" };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  try {
    const [ps, ow] = await Promise.all([db.collection("pages").get(), db.collection("settings").doc("owner").get()]);
    const pages = new Map(ps.docs.map(d => [d.id, Object.assign({ id: d.id }, d.data())]));
    const owner = ow.exists && ow.data().email; if (!owner) throw new Error("dono do workspace não definido");
    const sh = metas.shape(pages); if (!sh || !sh.st) throw new Error("base de Metas não encontrada");
    const sa = (await auth.getCredentials()).client_email, tk = await userToken(sa, owner, READ), H = { Authorization: "Bearer " + tk }, fontes = []; let fonte = null;
    const exp = async (id, h) => { const r = await gfetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id) + "/export?mimeType=text/plain", { headers: h }); return r.ok ? (await r.text()) : ""; };
    try { // apresentação mais recente do report semanal (últimos 9 dias)
      const q = "mimeType='application/vnd.google-apps.presentation' and trashed=false and name contains 'Report Semanal' and modifiedTime>'" + new Date(Date.now() - 9 * 864e5).toISOString() + "'";
      const lr = await gfetch("https://www.googleapis.com/drive/v3/files?pageSize=5&orderBy=modifiedTime%20desc&corpora=allDrives&supportsAllDrives=true&includeItemsFromAllDrives=true&fields=" + encodeURIComponent("files(id,name,modifiedTime,webViewLink)") + "&q=" + encodeURIComponent(q), { headers: H });
      const lj = await lr.json(); if (!lr.ok) throw new Error((lj.error && lj.error.message) || "drive " + lr.status);
      const f = (lj.files || [])[0];
      if (f) { const t = await exp(f.id, H); if (t.trim()) { fontes.push({ titulo: "Report semanal: " + f.name, texto: t.slice(0, 60000) }); fonte = { titulo: f.name, url: f.webViewLink || "" }; } }
    } catch (e) { stat.aviso = "report: " + String(e.message || e).slice(0, 160); }
    // notas do Gemini das reuniões de report da última semana, já importadas pelo robô das atas
    const md = [...pages.values()].find(p => p.kind === "db" && !p.trashed && /^reunioes$/.test(String(p.title || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")));
    if (md) {
      const dp = ((md.schema && md.schema.props) || []).find(p => p.type === "date"), lim = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10);
      const ms = [...pages.values()].filter(m => m.parent === md.id && !m.trashed && /report semanal/i.test(m.title || "") && dp && (m.props || {})[dp.id] >= lim && (m.gdoc || (m.gdocs || [])[0])).slice(0, 4);
      for (const m of ms) {
        try { const h = m.gowner && m.gowner !== owner ? { Authorization: "Bearer " + await userToken(sa, m.gowner, READ) } : H, t = await exp(m.gdoc || m.gdocs[0], h);
          if (t.trim()) fontes.push({ titulo: "Notas da reunião: " + m.title, texto: t.slice(0, 30000) }); } catch (_) {}
      }
    }
    stat.fontes = fontes.length;
    const roll = metas.rollover(sh, today), rolled = new Set(roll.map(i => i.meta)); let upd = [];
    if (fontes.length) { const g = await gemini(metas.prompt(sh, fontes, today), metas.SCHEMA); stat.modelo = g.model; upd = metas.fromModel(sh, (g.items && g.items.itens) || [], fontes, rolled); }
    const ref = db.collection("pages").doc(sh.d.id);
    await db.runTransaction(async tx => {
      const s = await tx.get(ref), cur = s.data() || {}, mg = metas.merge(cur.rev, roll.concat(upd), { ts: Date.now(), modelo: stat.modelo, fonte, dia: today });
      stat.sugestoes = mg.novas; stat.acumuladas = roll.length; stat.pendentes = mg.rev.itens.filter(i => i.estado === "sugerida").length;
      tx.update(ref, { rev: mg.rev, ts: Date.now(), sid: "bot" });
    });
  } catch (e) { stat.erro = String(e.message || e).slice(0, 300); }
  await report(db, "metas", stat); logger.info("metasBot", stat);
});

// ---------- Robô das redes: três vezes ao dia lê posts e métricas do Instagram das contas da empresa ----------
exports.redesBot = onSchedule({ schedule: "0 7,13,19 * * *", timeZone: "America/Sao_Paulo", region: "southamerica-east1", timeoutSeconds: 540, memory: "512MiB" }, async () => {
  const db = admin.firestore(), stat = { ts: Date.now(), contas: 0, posts: 0, erros: {}, erro: "" };
  try {
    const client = await auth.getClient(), project = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT, SEC = "https://secretmanager.googleapis.com/v1/projects/" + project + "/secrets/IG_TOKENS";
    let toks = {};
    try { const r = await client.request({ url: SEC + "/versions/latest:access" }); toks = JSON.parse(Buffer.from(r.data.payload.data, "base64").toString("utf8")); } catch (e) { toks = {}; }
    const ps = await db.collection("pages").where("tpl", "==", "conteudos").get(), cd = ps.docs.map(d => d).find(d => d.data().kind === "db" && !d.data().trashed);
    if (!cd) throw new Error("base Conteúdos não encontrada");
    const get = async url => { const r = await gfetch(url), j = await r.json().catch(() => ({})); if (!r.ok && !j.error) j.error = { message: "instagram " + r.status }; return j; };
    const list = []; let changed = false;
    for (const [name, v] of Object.entries(toks)) {
      const t = v && v.t; if (!t) continue;
      try {
        const a = await redes.account(get, t, 45, stat); list.push(...a.list); stat.contas++;
        if (!v.at || Date.now() - v.at > 7 * 864e5) { // o token vale 60 dias; renova toda semana
          const rj = await get(redes.G + "refresh_access_token?grant_type=ig_refresh_token&access_token=" + encodeURIComponent(t));
          if (rj.access_token) { toks[name] = { t: rj.access_token, at: Date.now() }; changed = true; } else stat.erros[name] = "não renovou o token: " + String((rj.error && rj.error.message) || "sem resposta").slice(0, 120);
        }
      } catch (e) { stat.erros[name] = String(e.message || e).slice(0, 160); }
    }
    if (changed) { try { await client.request({ url: SEC + ":addVersion", method: "POST", data: { payload: { data: Buffer.from(JSON.stringify(toks)).toString("base64") } } }); } catch (e) { stat.erros.token = "não gravou o token renovado: " + String(e.message || e).slice(0, 120); } }
    // planilha que o Windsor.ai atualiza sozinho no Drive do dono do workspace (nome contendo "WSP Instagram")
    try {
      const ow = await db.collection("settings").doc("owner").get(), owner = ow.exists && ow.data().email;
      if (owner) {
        const sa = (await auth.getCredentials()).client_email, H = { Authorization: "Bearer " + await userToken(sa, owner, READ) };
        const q = "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false and name contains 'WSP Instagram'";
        const lr = await gfetch("https://www.googleapis.com/drive/v3/files?pageSize=5&orderBy=modifiedTime%20desc&fields=" + encodeURIComponent("files(id,name,modifiedTime)") + "&q=" + encodeURIComponent(q), { headers: H });
        const lj = await lr.json(); if (!lr.ok) throw new Error((lj.error && lj.error.message) || "drive " + lr.status);
        const have = new Set(list.map(x => x.ext)); stat.planilhas = 0;
        for (const f of lj.files || []) {
          const er = await gfetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(f.id) + "/export?mimeType=text/csv", { headers: H }); if (!er.ok) continue;
          const rows = redes.fromSheet(await er.text()); stat.planilhas++; stat.planilhaEm = f.modifiedTime;
          rows.forEach(x => { if (!have.has(x.ext)) { have.add(x.ext); list.push(x); } });
        }
      }
    } catch (e) { stat.erros.planilha = String(e.message || e).slice(0, 160); }
    stat.posts = list.length;
    if (list.length) await cd.ref.update({ mktAuto: { ts: Date.now(), list }, ts: Date.now(), sid: "bot" });
    if (!stat.contas && !stat.planilhas && !Object.keys(stat.erros).length) throw new Error("nenhuma fonte configurada: falta a planilha do Windsor (nome com \"WSP Instagram\") ou um token (./tools/deploy-bot.sh token)");
  } catch (e) { stat.erro = String(e.message || e).slice(0, 300); }
  await report(db, "redes", stat); logger.info("redesBot", stat);
});

// ---------- Sugestões e erros: grava os itens em aberto em um Google Doc no Drive do dono do workspace ----------
// A conferência agendada do Claude lê esse documento pelo conector do Drive, sem depender do computador de ninguém.
// Usa o escopo drive.file: a função só enxerga e altera os arquivos que ela mesma criou. Nada mais do Drive é lido.
// A base é aberta a todo o time (lock false); se um dia ficar restrita, o robô para em vez de copiar o conteúdo para fora.
const DFILE = "https://www.googleapis.com/auth/drive.file";
exports.feedbackBot = onSchedule({ schedule: "5 9 * * 1-5", timeZone: "America/Sao_Paulo", region: "southamerica-east1", timeoutSeconds: 120, memory: "256MiB" }, async () => {
  const db = admin.firestore(), stat = { ts: Date.now(), total: 0, abertos: 0, novos: 0, arquivo: "", criado: false, erro: "" };
  try {
    const col = db.collection("pages"), obj = d => Object.assign({ id: d.id }, d.data()), ok = p => p && p.kind === "db" && !p.trashed;
    const d0 = await col.doc("feedback").get(); let base = d0.exists && ok(obj(d0)) ? obj(d0) : null;
    if (!base) base = (await col.where("tpl", "==", "feedback").get()).docs.map(obj).find(ok) || null;
    if (!base) throw new Error("base Sugestões e erros não encontrada");
    if (base.lock) throw new Error("a base Sugestões e erros está com acesso restrito; o robô só copia a base aberta ao time");
    const rows = (await col.where("parent", "==", base.id).get()).docs.map(obj);
    const out = feedback.digest(base, rows, Date.now());
    stat.total = out.total; stat.abertos = out.abertos; stat.novos = out.novos;
    const ow = await db.collection("settings").doc("owner").get(), owner = ow.exists && ow.data().email;
    if (!owner) throw new Error("dono do workspace não definido");
    const sa = (await auth.getCredentials()).client_email; let tk;
    try { tk = await userToken(sa, owner, DFILE); }
    catch (e) { throw new Error(/unauthorized|not authorized/i.test(String(e.message)) ? "falta autorizar o escopo drive.file no Admin Console (veja o passo 4 do ./tools/deploy-bot.sh)" : "token: " + e.message); }
    const f = await feedback.save(gfetch, { Authorization: "Bearer " + tk }, out.text);
    stat.arquivo = f.id; stat.criado = f.criado;
  } catch (e) { stat.erro = String(e.message || e).slice(0, 300); }
  await report(db, "feedback", stat); logger.info("feedbackBot", stat);
});
