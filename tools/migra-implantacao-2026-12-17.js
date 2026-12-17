// Migração única da frente Operação (17/12/2026). Roda no console do Workspace, com conta de administrador.
// Leva a Operação para "um cliente por linha" em 03. Clients & Projects, com o plano de implantação em uma base só.
// Não apaga nada: páginas antigas são movidas para dentro da linha do cliente, e o que muda fica no histórico de versões.
// Cada passo pode ser repetido sem duplicar.
(() => {
  const OP = "fr-wh92aivl", H = "handoff", T = "implantacao", TPL = "prg0e94h";
  const LEG = { ahbb: "ih1dviwi", sabin: "bhdhpb9o", dronline: "milkprdd" };
  const txt = h => { const d = document.createElement("div"); d.innerHTML = String(h || ""); return d.textContent.replace(/\s+/g, " ").trim(); };
  const M = {};
  M.wait = async () => { for (let i = 0; i < 240 && dirty.size; i++) await new Promise(r => setTimeout(r, 500)); return dirty.size; };
  const selfView = id => ({ id: rid(), t: "dbv", ref: T, v: { type: "table", limit: 0, group: "t-fase", sortBy: "t-num", cols: ["t-st", "t-due", "t-who", "t-marco"], filters: [{ prop: "t-cli", value: id }] } });

  // 1. base de tarefas, campos e chaves em Clients & Projects, roteiro e modelo da página do cliente
  M.m1 = PLAY => {
    const h = page(H), op = page(OP), out = [], P = id => props(h).find(p => p.id === id);
    [["ass", "d0"], ["glp", "gl"], ["gl", "glr"], ["csm", "csm"], ["com", "vend"]].forEach(([id, k]) => { const p = P(id); if (p) p.key = k; });
    const ins = (after, pr) => { if (P(pr.id)) return; const i = props(h).findIndex(p => p.id === after); h.schema.props.splice(i < 0 ? props(h).length : i + 1, 0, pr); out.push("campo " + pr.name); };
    ins("fase", { id: "saude", name: "Saúde da conta", type: "select", options: [{ id: "saude-ok", name: "Dentro do combinado", color: "mint" }, { id: "saude-atencao", name: "Atenção", color: "yellow" }, { id: "saude-critico", name: "Crítico", color: "pink" }] });
    ins("conta", { id: "proj", name: "Projeto", type: "text" });
    ins("proj", { id: "prod", name: "Produto", type: "text" });
    ins("com", { id: "spon", name: "Sponsor no cliente", type: "text" });
    ins("gl", { id: "vig", name: "Início da vigência", type: "date" });
    ins("vig", { id: "venc", name: "Vencimento do contrato", type: "date", key: "venc" });
    if (!page(T)) {
      const O = (pre, names, colors) => names.map((n, i) => ({ id: pre + i, name: n, color: (colors || [])[i] || "gray" }));
      const people = JSON.parse(JSON.stringify(P("csm").options || [])), sib = kids(OP), i = sib.indexOf(h), nx = sib[i + 1];
      save({ id: T, kind: "db", title: "Implantação · tarefas", parent: OP, order: nx ? ((h.order || 0) + (nx.order || 0)) / 2 : (h.order || 0) + 1, color: "mint", blocks: [], lock: !!h.lock, acl: (h.acl || []).slice(),
        desc: "Todas as tarefas de implantação, de todos os clientes. Cada cliente recebe as tarefas do roteiro quando a assinatura do contrato é preenchida em 03. Clients & Projects.",
        schema: { props: [
          { id: "title", name: "Tarefa", type: "title" },
          { id: "t-num", key: "num", name: "#", type: "number" },
          { id: "t-cli", key: "cli", name: "Cliente", type: "relation", db: H },
          { id: "t-fase", key: "fase", name: "Fase", type: "select", options: O("fa", PLAY.fases, ["gray", "mist", "purple", "yellow", "orange", "mint", "pink", "mist"]) },
          { id: "t-st", name: "Status", type: "status", options: O("st", ["Não iniciado", "Em andamento", "Bloqueado", "Concluído"], ["gray", "yellow", "pink", "mint"]) },
          { id: "t-due", key: "due", name: "Prazo", type: "date" },
          { id: "t-who", key: "who", name: "Responsável", type: "person", options: people },
          { id: "t-resp", key: "resp", name: "Papel na AIP", type: "select", options: O("pa", PLAY.papeis) },
          { id: "t-rcli", key: "respcli", name: "Resp. no cliente", type: "text" },
          { id: "t-marco", key: "marco", name: "Marco", type: "checkbox" },
          { id: "t-regra", key: "regra", name: "Regra do prazo", type: "text" },
          { id: "t-real", key: "real", name: "Data real", type: "date" },
          { id: "t-obs", key: "obs", name: "Observação", type: "text" }] },
        views: [
          { id: "v-and", name: "Em andamento", type: "table", group: "t-who", sortBy: "t-due", cols: ["t-cli", "t-fase", "t-due", "t-marco", "t-rcli"], filters: [{ prop: "t-st", value: "st1" }] },
          { id: "v-fase", name: "Por fase", type: "board", group: "t-fase", card: ["t-cli", "t-due", "t-who"] },
          { id: "v-cal", name: "Prazos", type: "calendar", dateProp: "t-due" },
          { id: "v-all", name: "Todas", type: "table", group: "t-fase", sortBy: "t-due", cols: ["t-cli", "t-st", "t-due", "t-who", "t-marco", "t-regra"] }] });
      if (!(op.blocks || []).some(b => b.ref === T)) { const j = (op.blocks || []).findIndex(b => b.t === "page" && b.ref === H); op.blocks.splice(j < 0 ? op.blocks.length : j + 1, 0, { id: rid(), t: "page", ref: T }); save(op); }
      out.push("base Implantação · tarefas criada");
    }
    h.play = { db: T, gl: PLAY.gl, fases: PLAY.fases, items: PLAY.items,
      stage: { prop: "fase", map: { "fase-handoff-pendente": 0, "fase-kick-off": 1, "fase-integracao": 2, "fase-parametrizacao": 3, "fase-treinamento": 4, "fase-go-live": 5, "fase-operacao-assistida": 6, "fase-customer-success": 7, "fase-encerrado": 8 } } };
    const B = (t, s) => ({ id: rid(), t, h: s });
    h.templates = (h.templates || []).filter(t => t.id !== "tp-onepage");
    h.templates.push({ id: "tp-onepage", name: "One-Page do cliente", blocks: [
      B("h2", "Resumo em 30 segundos"), B("p", "<b>Em uma frase:</b> [o que a NEVO entrega para este cliente e por quê]"), B("p", "<b>O que precisa de atenção agora:</b> [1 a 3 pontos, ou \"Nada crítico\"]"),
      B("h2", "Plano de implantação"), Object.assign(selfView("$self"), { id: rid() }),
      B("h2", "Perguntas para fechar o handoff"), B("todo", "Terá integração via API?"), B("todo", "Qual será o fluxo operacional?"), B("todo", "Nome da organização e domínio de e-mail próprio"), B("todo", "Terá acesso à plataforma de laudos? Envio ao paciente ou a um e-mail único?"), B("todo", "Há diferenciação entre laudo urgente e não urgente?"), B("todo", "Quem será o administrador e quem serão os operadores da triagem?"),
      B("h2", "Modelo de negócio"), B("ul", "Setup: R$ [ ] · [parcelas, data de cobrança]"), B("ul", "Recorrência fixa: R$ [ ] / mês · [o que inclui]"), B("ul", "Unidade variável: R$ [ ] por [laudo / imagem / token / vida]"), B("ul", "Franquia contratada: [ ] unidades / mês · [excedente e saldo]"), B("ul", "Faturamento: [mensal / outro], dia [ ] · [quem emite, para qual CNPJ]"),
      B("h2", "Escopo do projeto"), B("p", "<b>Objetivo:</b> [resultado esperado pelo cliente, de preferência mensurável]"), B("p", "<b>Está no escopo:</b>"), B("ul", "[Item 1]"), B("p", "<b>Não está no escopo:</b>"), B("ul", "[Item 1]"),
      B("h2", "Operação"), B("ul", "Canal de suporte e SLA de atendimento: [WhatsApp / e-mail / ticket], resposta em [ ] h"), B("ul", "LGPD: DPA assinado [Sim / Não]. Consentimento do paciente coletado por [quem / como]"), B("ul", "Rituais com o cliente: [check-in mensal, relatório trimestral]"),
      B("h2", "Riscos"), B("ul", "[Risco] · probabilidade [ ] · impacto [ ] · mitigação [ ] · dono [ ]"),
      B("h2", "Histórico de mudanças"), B("ul", "[dd/mm/aaaa] · Criação da página · [quem]"), B("p", "")] });
    h.autoTpl = "tp-onepage";
    const vf = (h.views || []).find(v => v.id === "v-fase"); if (vf && Array.isArray(vf.card) && !vf.card.includes("saude")) vf.card.unshift("saude");
    const va = (h.views || []).find(v => v.id === "v-all"); if (va && Array.isArray(va.cols)) ["saude", "venc"].forEach(c => { if (!va.cols.includes(c)) va.cols.push(c); });
    save(h);
    let n = 0; rowsOf(h).forEach(r => { if ((r.blocks || []).some(b => b.t === "dbv" && b.ref === T)) return; r.blocks = [B("h2", "Plano de implantação"), selfView(r.id), ...(r.blocks || [])]; save(r); n++; });
    out.push("roteiro com " + PLAY.items.length + " tarefas", "modelo One-Page do cliente como padrão", "visão do plano em " + n + " clientes já existentes");
    renderAll(); return out;
  };

  // 2. páginas que foram duplicadas do template mostravam as tabelas do próprio template: cada uma ganha as suas
  const ownTables = pg => { let nb = 0, nr = 0;
    (pg.blocks || []).forEach(b => { if (b.t !== "dbv" || !b.ref) return; const d = page(b.ref); if (!d || d.parent !== TPL) return;
      const c = JSON.parse(JSON.stringify(d)); c.id = rid(); c.parent = pg.id; c.lock = !!pg.lock; c.acl = (pg.acl || []).slice(); c.order = (kids(pg.id).at(-1)?.order || 0) + 1; delete c.sid; save(c); nb++;
      kids(d.id).forEach(r => { const x = JSON.parse(JSON.stringify(r)); x.id = rid(); x.parent = c.id; x.lock = c.lock; x.acl = c.acl.slice(); x.blocks = (x.blocks || []).map(k => Object.assign(k, { id: rid() })); delete x.sid; save(x); nr++; });
      b.ref = c.id; b.own = true; });
    if (nb) save(pg); return nb + " tabelas e " + nr + " linhas próprias"; };
  M.m2a = () => "Sabin: " + ownTables(page(LEG.sabin));
  // o template volta ao texto original (primeira versão guardada de cada linha alterada); os dados do Sabin já estão nas tabelas dele
  M.m2b = async () => { let n = 0, skip = 0; const left = [];
    for (const d of kids(TPL).filter(x => x.kind === "db")) for (const r of kids(d.id)) {
      if (/anna\.rabha/.test(String(r.by || "")) && new Date(r.ts).toISOString().slice(0, 10) === "2026-12-02") continue;
      const q = await db.collection("pages/" + r.id + "/versions").get(); if (!q.docs.length) { skip++; continue; }
      const first = q.docs.map(x => x.data()).sort((a, b) => a.ts - b.ts)[0]; let pd = null; try { pd = JSON.parse(first.data); } catch (_) {}
      if (!pd) { skip++; continue; } r.title = pd.title || ""; r.props = pd.props || {}; save(r); n++; }
    kids(TPL).filter(x => x.kind === "db").forEach(d => kids(d.id).forEach(r => { if (/sabin/i.test(JSON.stringify([r.title, r.props]))) left.push(d.title); }));
    return "template: " + n + " linhas de volta ao original, " + skip + " sem versão guardada, " + left.length + " ainda citam Sabin"; };
  M.m2c = () => "Dr Online: " + ownTables(page(LEG.dronline));

  // 3. AHBB, Sabin e Dr Online viram linhas de Clients & Projects; a página antiga de cada um vai para dentro da linha
  M.m3 = () => {
    const h = page(H), op = page(OP), td = teamDb(), out = [], P = id => props(h).find(p => p.id === id);
    const lp = props(td).find(p => p.type === "person"), tm = kids(td.id).find(r => norm(r.title) === "operacao"), leadName = ((lp && tm && (lp.options || []).find(x => x.id === tm.props?.[lp.id])) || {}).name || "";
    const person = (pid, name) => { const tk = norm(name).replace(/[^a-z ]/g, " ").split(" ").filter(w => w.length > 1); if (!tk.length) return null;
      const hit = (P(pid).options || []).filter(o => { const on = norm(o.name).split(" "); return on[0] === tk[0] && (tk.length === 1 || on.at(-1) === tk.at(-1)); }); return hit.length === 1 ? hit[0].id : null; };
    const cell = (pg, base, row, raw) => { const d = kids(pg.id).find(x => x.kind === "db" && x.title === base); const r = d && kids(d.id).find(x => norm(txt(x.title)) === norm(row)); const p = d && props(d).find(x => x.type !== "title");
      if (!r || !p) return ""; const v = String(r.props?.[p.id] ?? ""); if (raw) return v; const t = txt(v); return !t || /\[[^\]]*\]/.test(t) ? "" : t; };
    const dt = s => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s); return m ? m[3] + "-" + m[2] + "-" + m[1] : ""; };
    const crm = page(P("conta").db);
    [["ahbb", "AHBB · Carreta oncodermatológica", "ahbb"], ["sabin", "Sabin · Diagnóstico e Saúde", "sabin"], ["dronline", "Dr Online", "dr online"]].forEach(([k, title, crmKey]) => {
      const old = page(LEG[k]), id = "ho-" + k; if (!old) return out.push(k + ": página antiga não encontrada");
      if (!page(id)) {
        const pp = { fase: "fase-customer-success" }, set = (f, v) => { if (v != null && v !== "" && !(Array.isArray(v) && !v.length)) pp[f] = v; };
        set("csm", person("csm", leadName));
        set("com", person("com", cell(old, "Identificação", "Owner comercial (NEVO)")));
        set("proj", cell(old, "Identificação", "Nome do projeto")); set("prod", cell(old, "Identificação", "Produto")); set("spon", cell(old, "Identificação", "Sponsor no cliente"));
        set("vig", dt(cell(old, "Contrato e vigência", "Início da vigência"))); set("venc", dt(cell(old, "Contrato e vigência", "Data de vencimento")));
        set("sla", cell(old, "Contrato e vigência", "SLA contratual"));
        const link = /https?:\/\/[^\s"'<>]+/.exec(cell(old, "Contrato e vigência", "Nº do contrato / link da pasta", true)); set("drive", link ? link[0].replace(/&amp;/g, "&") : "");
        const stat = txt(((old.blocks || []).find(b => /^Status:/.test(txt(b.h))) || {}).h), em = ["🟢", "🟡", "🔴"].filter(e => stat.includes(e)); if (em.length === 1) set("saude", { "🟢": "saude-ok", "🟡": "saude-atencao", "🔴": "saude-critico" }[em[0]]);
        const atn = txt(((old.blocks || []).find(b => /^O que precisa de atenção agora:/.test(txt(b.h))) || {}).h).replace(/^O que precisa de atenção agora:\s*/, ""); if (atn && !/\[/.test(atn)) set("atn", atn);
        const hits = crm ? kids(crm.id).filter(r => norm(r.title).includes(crmKey)) : []; if (hits.length === 1) set("conta", [hits[0].id]);
        save({ id, kind: "page", title, parent: H, order: (rowsOf(h).at(-1)?.order || 0) + 1, props: pp,
          blocks: [{ id: rid(), t: "h2", h: "Plano de implantação" }, selfView(id), { id: rid(), t: "h2", h: "One-Page do projeto" }, { id: rid(), t: "page", ref: old.id }, { id: rid(), t: "p", h: "" }] });
        out.push(title + ": linha criada (" + Object.keys(pp).join(", ") + ")");
      }
      if (old.parent !== id) { old.parent = id; old.order = 1; save(old); }
      const n0 = (op.blocks || []).length; op.blocks = (op.blocks || []).filter(b => !(b.t === "page" && b.ref === old.id)); if (op.blocks.length !== n0) save(op);
    });
    renderAll(); return out;
  };

  // 4. aviso no template antigo
  M.m4 = () => { const t = page(TPL); if ((t.blocks || [])[0]?.t === "callout") return "aviso já estava lá";
    t.blocks.unshift({ id: rid(), t: "callout", h: "<b>Template substituído em 17/12/2026.</b> Para um cliente novo, crie uma linha em 03. Clients &amp; Projects: a página já nasce pronta e o plano de implantação é criado pela data de assinatura. Não duplique esta página." }); save(t); return "aviso posto no template"; };

  // conferência
  M.check = () => { const h = page(H), t = page(T), al = id => { const p = page(id); return !!(p && alive(p)); };
    return ["clientes: " + rowsOf(h).map(r => r.title || "(sem nome)").join("; "), "tarefas na base: " + (t ? rowsOf(t).length : "sem base"), "roteiro: " + ((h.play || {}).items || []).length + " | modelo padrão: " + ((h.templates || []).find(x => x.id === h.autoTpl) || {}).name,
      "chaves: " + props(h).filter(p => p.key).map(p => p.name + ">" + p.key).join("; "),
      ...Object.entries(LEG).map(([k, id]) => k + ": página antiga viva " + al(id) + ", dentro de " + ((page(page(id).parent) || {}).title || "?") + ", tabelas do template ainda ligadas " + (page(id).blocks || []).filter(b => b.t === "dbv" && (page(b.ref) || {}).parent === TPL).length + ", tabelas próprias " + kids(id).filter(x => x.kind === "db").length),
      "template: bases " + kids(TPL).filter(x => x.kind === "db").length + ", cita Sabin " + kids(TPL).filter(x => x.kind === "db").some(d => kids(d.id).some(r => /sabin/i.test(JSON.stringify([r.title, r.props])))),
      "pendentes de gravar: " + dirty.size]; };
  window.__mig = M; return Object.keys(M).join(",");
})();
