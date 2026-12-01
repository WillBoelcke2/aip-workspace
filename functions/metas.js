// Robô das metas: lógica pura (sem Firebase). Toda segunda compara a base Metas com o report semanal e as notas da reunião
// e deixa sugestões para o dono do workspace aprovar. Nada é alterado nas metas sem aprovação.
// Regra das tranches: meta de tranche (T1, T2...) não validada no prazo não fica atrasada; ela se acumula na tranche seguinte.
const norm = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const rid = () => Math.random().toString(36).slice(2, 10);
const flat = s => norm(s).replace(/\s+/g, " ").trim();
const STOP = new Set(["para", "com", "dos", "das", "ate", "por", "que", "uma", "usd", "the"]);
const toks = t => new Set(norm(t).replace(/[^a-z ]+/g, " ").split(/\s+/).filter(w => w.length >= 3 && !STOP.has(w)));
const alike = (a, b) => { const x = toks(a), y = toks(b); if (!x.size || !y.size) return false; let n = 0; x.forEach(w => { if (y.has(w)) n++; }); return n / Math.min(x.size, y.size) >= 0.6; };

const SCHEMA = { type: "OBJECT", properties: { itens: { type: "ARRAY", items: { type: "OBJECT", properties: {
  id: { type: "STRING" }, status: { type: "STRING" }, atual: { type: "NUMBER", nullable: true }, nota: { type: "STRING" }, trecho: { type: "STRING" }, certeza: { type: "NUMBER" }
}, required: ["id", "nota", "trecho", "certeza"] } } }, required: ["itens"] };

function metasDb(pages) { return [...pages.values()].find(p => p.kind === "db" && p.tpl === "metas" && !p.trashed) || null; }
function shape(pages) {
  const d = metasDb(pages); if (!d) return null;
  const ps = (d.schema && d.schema.props) || [], by = (t, re) => ps.find(p => p.type === t && (!re || re.test(norm(p.name))));
  const st = by("status") || by("select", /status/), per = ps.find(p => p.type === "select" && (p.options || []).some(o => /^t\d+\b/i.test(o.name)));
  const due = by("date", /prazo/) || by("date"), cur = by("number", /atual/), goal = by("number", /alvo|meta/), ind = by("text", /indicador/), cat = by("select", /categoria/);
  const name = (p, v) => { const o = p && (p.options || []).find(x => x.id === v); return o ? o.name : ""; };
  const rows = [...pages.values()].filter(r => r.parent === d.id && !r.trashed).map(r => { const pp = r.props || {}; return {
    id: r.id, titulo: r.title || "", status: name(st, pp[st && st.id]), periodo: name(per, pp[per && per.id]), periodoId: per ? pp[per.id] || "" : "", prazo: due ? pp[due.id] || "" : "",
    atual: cur && typeof pp[cur.id] === "number" ? pp[cur.id] : null, alvo: goal && typeof pp[goal.id] === "number" ? pp[goal.id] : null, indicador: ind ? pp[ind.id] || "" : "", categoria: name(cat, pp[cat && cat.id]) }; });
  return { d, st, per, due, cur, rows };
}
const tr = s => { const m = /^t(\d+)\b/i.exec(String(s || "").trim()); return m ? +m[1] : 0; };
const closed = s => /conclu|acumul/.test(norm(s));
// fim do mês escrito no nome da tranche ("T5 · Dez/2026"), quando nenhuma meta dela tem prazo
const MES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
function endOf(name) { const m = /([a-z]{3})[a-z]*\s*\/\s*(\d{4})/.exec(norm(name)); if (!m || !MES[m[1]]) return ""; const d = new Date(Date.UTC(+m[2], MES[m[1]], 0)); return d.toISOString().slice(0, 10); }

function rollover(sh, today) {
  const out = []; if (!sh || !sh.per || !sh.due) return out;
  const opts = (sh.per.options || []).map(o => ({ id: o.id, name: o.name, n: tr(o.name) })).filter(o => o.n), sim = sh.rows.map(r => Object.assign({}, r, { n: tr(r.periodo) }));
  sim.filter(r => r.n && r.prazo && r.prazo < today && !closed(r.status)).sort((a, b) => b.n - a.n).forEach(r => {
    const next = opts.find(o => o.n === r.n + 1); if (!next) return;
    const twin = sim.find(x => x.id !== r.id && x.n > r.n && !closed(x.status) && (!r.categoria || !x.categoria || r.categoria === x.categoria) && alike(r.titulo, x.titulo));
    const antes = { status: r.status, periodo: r.periodo, prazo: r.prazo };
    if (twin) {
      out.push({ id: rid(), meta: r.id, titulo: r.titulo, tipo: "acumular", antes, depois: { status: "Acumulada" }, alvo: twin.id, alvoTitulo: twin.titulo, nota: "Não validada até o prazo. Pela regra das tranches, passa a contar dentro de “" + twin.titulo + "”" + (twin.periodo ? " (" + twin.periodo.split("·")[0].trim() + ")" : "") + ".", certeza: 1, estado: "sugerida" });
      r.status = "Acumulada";
    } else {
      const ds = sim.filter(x => x.n === next.n && x.prazo).map(x => x.prazo).sort(), prazo = ds.length ? ds[ds.length - 1] : endOf(next.name);
      if (!prazo || prazo < today) return;
      out.push({ id: rid(), meta: r.id, titulo: r.titulo, tipo: "mover", antes, depois: { periodo: next.id, periodoNome: next.name, prazo }, nota: "Venceu sem validação. Pela regra das tranches, cai para a " + next.name.split("·")[0].trim() + ".", certeza: 1, estado: "sugerida" });
      r.n = next.n; r.periodo = next.name; r.prazo = prazo;
    }
  });
  return out.reverse();
}

function prompt(sh, fontes, today) {
  const names = (sh.st.options || []).map(o => o.name).filter(n => !/acumul/i.test(n));
  const metas = sh.rows.filter(r => !/acumul/i.test(r.status)).map(r => ({ id: r.id, meta: r.titulo, status: r.status, atual: r.atual, alvo: r.alvo, indicador: r.indicador, periodo: r.periodo, prazo: r.prazo }));
  return "Você atualiza o quadro de metas de uma empresa a partir do report semanal e das notas da reunião de segunda. Hoje é " + today + ".\n" +
    "Para cada meta sobre a qual as FONTES trazem informação desta semana, devolva um item com: id da meta; status (um destes, exatamente: " + names.join(", ") + "; deixe vazio se não mudar); " +
    "atual (número novo do indicador, só se a fonte der o número explicitamente; senão null); nota (uma ou duas frases em português, factuais, com os números e datas da fonte); " +
    "trecho (citação literal curta da fonte que sustenta a mudança); certeza de 0 a 1.\n" +
    "Regras: não invente números. Não devolva item se a fonte não fala da meta. Não use o status Atrasada por causa de prazo vencido: prazo de tranche é tratado à parte. " +
    "Só mude o status quando a fonte disser claramente o novo estado (por exemplo, o quadro de OKRs do report).\n\nMETAS:\n" + JSON.stringify(metas) +
    "\n\nFONTES:\n" + fontes.map(f => "### " + f.titulo + "\n" + f.texto).join("\n\n");
}

function fromModel(sh, items, fontes, rolled) {
  const all = flat(fontes.map(f => f.texto).join(" ")), names = (sh.st.options || []).map(o => o.name), out = [];
  (items || []).forEach(x => {
    const r = sh.rows.find(y => y.id === x.id); if (!r || /acumul/i.test(r.status)) return;
    const conf = Math.max(0, Math.min(1, +x.certeza || 0)); if (conf < 0.5) return;
    let status = names.find(n => norm(n) === norm(x.status || "")) || "";
    if (/acumul/i.test(status) || (/atras/i.test(status) && rolled.has(r.id))) status = "";
    const depois = {}; if (status && status !== r.status) depois.status = status;
    if (typeof x.atual === "number" && isFinite(x.atual) && x.atual !== r.atual) depois.atual = x.atual;
    const nota = String(x.nota || "").trim().slice(0, 400), trecho = String(x.trecho || "").trim().slice(0, 300);
    if (!Object.keys(depois).length && !nota) return;
    const t = flat(trecho), found = t.length >= 12 && all.includes(t);
    if (depois.atual != null && !found) delete depois.atual; // número só entra com a citação conferida na fonte
    if (!Object.keys(depois).length && !found) return;
    out.push({ id: rid(), meta: r.id, titulo: r.titulo, tipo: "atualizar", antes: { status: r.status, atual: r.atual }, depois, nota, trecho, conferido: found, certeza: Math.round(conf * 100) / 100, estado: "sugerida" });
  });
  return out;
}

// junta com o que já estava lá: mantém o que espera decisão, não repete o que já foi sugerido ou recusado igual
function merge(prev, novos, meta) {
  const key = i => i.meta + "|" + i.tipo + "|" + JSON.stringify(i.depois || {}) + "|" + (i.tipo === "atualizar" && !Object.keys(i.depois || {}).length ? i.nota : "");
  const old = (prev && Array.isArray(prev.itens) ? prev.itens : []), seen = new Set(old.filter(i => i.estado === "sugerida" || i.estado === "rejeitada").map(key));
  const add = novos.filter(i => !seen.has(key(i)));
  const keep = old.filter(i => i.estado === "sugerida").concat(old.filter(i => i.estado !== "sugerida").slice(-30));
  return { rev: Object.assign({}, meta, { itens: keep.concat(add) }), novas: add.length };
}

module.exports = { SCHEMA, metasDb, shape, rollover, prompt, fromModel, merge, alike, endOf };
