// Robô das redes: lê pela API do Instagram os posts e as métricas das contas da empresa e deixa a lista pronta na base Conteúdos.
// O workspace aplica a lista sozinho quando alguém do Marketing ou da administração abre o app (mesma regra da importação manual).
// Os tokens ficam no Secret Manager (segredo IG_TOKENS), nunca no código nem no banco.
const G = "https://graph.instagram.com/";
const BASE = ["reach", "views", "likes", "comments", "shares", "saved"];
const EXTRA = { REELS: ["ig_reels_avg_watch_time", "ig_reels_video_view_total_time"], FEED: ["follows"], STORY: ["replies"] };
const sp = ts => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(ts)).map(x => [x.type, x.value])); return p.year + "-" + p.month + "-" + p.day + " " + (p.hour === "24" ? "00" : p.hour) + ":" + p.minute; };
const fmt = m => m.media_product_type === "STORY" ? "Story" : m.media_product_type === "REELS" || m.media_type === "VIDEO" ? "Reel" : m.media_type === "CAROUSEL_ALBUM" ? "Carrossel" : "Foto";
const val = d => { if (!d) return null; if (d.total_value && typeof d.total_value.value === "number") return d.total_value.value; const v = (d.values || [])[0]; return v && typeof v.value === "number" ? v.value : null; };

// uma linha no formato que a importação do workspace já entende
function record(user, m, ins) {
  const o = { ext: String(m.id), url: m.permalink || "", title: String(m.caption || "").replace(/\s+/g, " ").trim().slice(0, 300), date: sp(m.timestamp), account: "@" + user, format: fmt(m), source: "Insights", auto: true };
  const put = (k, v) => { if (typeof v === "number" && isFinite(v)) o[k] = v; };
  put("likes", m.like_count); put("comments", m.comments_count);
  put("reach", ins.reach); put("views", ins.views); put("likes", ins.likes); put("comments", ins.comments); put("shares", ins.shares); put("saves", ins.saved); put("follows", ins.follows);
  if (typeof ins.ig_reels_avg_watch_time === "number") o.avg = Math.round(ins.ig_reels_avg_watch_time / 100) / 10;          // ms -> s
  if (typeof ins.ig_reels_video_view_total_time === "number") o.watch = Math.round(ins.ig_reels_video_view_total_time / 6000) / 10; // ms -> min
  return o;
}

async function account(get, token, days, stat) {
  const q = (path, params) => get(G + path + "?" + new URLSearchParams(Object.assign({ access_token: token }, params)));
  const me = await q("me", { fields: "user_id,username" }); if (!me.username) throw new Error((me.error && me.error.message) || "conta não identificada");
  const since = Date.now() - days * 864e5, fields = "id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count", media = [];
  let page = await q("me/media", { fields, limit: "50" });
  for (let i = 0; i < 4 && page && Array.isArray(page.data); i++) {
    const fresh = page.data.filter(m => Date.parse(m.timestamp) >= since); media.push(...fresh);
    if (fresh.length < page.data.length || !page.paging || !page.paging.next) break;
    page = await get(page.paging.next);
  }
  try { const st = await q("me/stories", { fields }); (st.data || []).forEach(m => media.push(Object.assign({ media_product_type: "STORY" }, m))); } catch (_) {}
  const ok = {}, out = []; // métricas aceitas por tipo de conteúdo: descobre na primeira falha e reaproveita
  for (const m of media) {
    const type = m.media_product_type || "FEED", ins = {};
    const read = async list => { const r = await q(m.id + "/insights", { metric: list.join(",") }); if (r.error) throw new Error(r.error.message); (r.data || []).forEach(d => { const v = val(d); if (v != null) ins[d.name] = v; }); };
    try {
      if (ok[type]) { if (ok[type].length) await read(ok[type]); }
      else {
        const want = BASE.concat(EXTRA[type] || []);
        try { await read(want); ok[type] = want; }
        catch (_) { const good = []; for (const k of want) { try { await read([k]); good.push(k); } catch (__) {} } ok[type] = good; }
      }
    } catch (e) { stat.semMetricas = (stat.semMetricas || 0) + 1; }
    out.push(record(me.username, m, ins));
  }
  return { user: me.username, list: out };
}

// ---- planilha exportada pelo Windsor.ai (uma linha por post, cabeçalhos com os ids dos campos do Windsor) ----
function csv(text) {
  const rows = []; let row = [], cur = "", q = false; const t = String(text || "").replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.some(x => x !== "")) rows.push(row); row = []; }
    else cur += c; }
  row.push(cur); if (row.some(x => x !== "")) rows.push(row);
  return rows;
}
const num = v => { if (v == null || v === "") return null; const n = Number(String(v).replace(/\s/g, "").replace(",", ".")); return isFinite(n) ? n : null; };
function fromSheet(text) {
  const rows = csv(text); if (rows.length < 2) return [];
  const key = h => String(h || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  const ALIAS = { media_id: ["media_id"], ts: ["timestamp", "media_created"], caption: ["media_caption"], url: ["media_permalink"], type: ["media_type"], product: ["media_product_type"], views: ["media_views"], reach: ["media_reach"],
    likes: ["media_like_count", "media_total_like_count"], comments: ["media_comments_count", "comments_count", "media_total_comments_count"], shares: ["media_shares"], saved: ["media_saved"], follows: ["media_follows"],
    avg: ["media_reel_avg_watch_time", "media_reel_average_watch_time"], total: ["media_reel_total_watch_time"], user: ["username", "instagram_user_name", "user_name", "account_name"] };
  const head = rows[0].map(key), col = {}; Object.entries(ALIAS).forEach(([k, names]) => { const i = head.findIndex(h => names.includes(h)); if (i >= 0) col[k] = i; });
  if (col.media_id == null || col.ts == null) return [];
  const seen = new Set(), out = [];
  rows.slice(1).forEach(r => { const g = k => col[k] == null ? "" : String(r[col[k]] ?? "").trim(), id = g("media_id"), tr = g("ts").replace(/\+0000$/, "Z").replace(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/, "$1T$2Z"), ts = Date.parse(tr); // sem fuso, o Windsor grava em UTC
    if (!id || !isFinite(ts) || seen.has(id)) return; seen.add(id);
    const ins = {}; [["views", "views"], ["reach", "reach"], ["likes", "likes"], ["comments", "comments"], ["shares", "shares"], ["saved", "saved"], ["follows", "follows"], ["avg", "ig_reels_avg_watch_time"], ["total", "ig_reels_video_view_total_time"]].forEach(([k, n]) => { const v = num(g(k)); if (v != null) ins[n] = v; });
    const type = g("type").toUpperCase(), product = g("product").toUpperCase();
    out.push(record(g("user").replace(/^@/, "") || "aipathology", { id, caption: g("caption"), permalink: g("url"), timestamp: new Date(ts).toISOString(), media_type: type === "REELS" ? "VIDEO" : type, media_product_type: type === "REELS" ? "REELS" : product }, ins)); });
  return out;
}

module.exports = { account, record, fromSheet, csv, G };
