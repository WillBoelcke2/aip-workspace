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

module.exports = { account, record, G };
