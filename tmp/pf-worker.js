// ============================================================
// Primeira fila — Rê Adegas
// Cloudflare Worker + banco D1 (binding: DB) + segredo ADMIN_KEY
// Mostra a página de inscrição, grava os inscritos e tem uma
// área de administração com resumo, lista por região e CSV.
// ============================================================

const REGIOES = [
  "Porto Alegre e região metropolitana",
  "Serra Gaúcha",
  "Interior do RS",
  "Santa Catarina",
  "Paraná",
  "São Paulo",
  "Rio de Janeiro",
  "Outro estado do Brasil",
  "Portugal",
  "Outro país",
];
const CANAIS = ["WhatsApp", "E-mail", "Instagram"];
const INTERESSES = ["Shows", "Lançamentos"];
const CONTATO = "contatoreadegas@gmail.com";
const INSTAGRAM = "https://www.instagram.com/readegas/";

const SCHEMA = `CREATE TABLE IF NOT EXISTS inscritos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  criado_em TEXT NOT NULL,
  nome TEXT NOT NULL,
  regiao TEXT NOT NULL,
  cidade TEXT,
  canais TEXT NOT NULL,
  whatsapp TEXT,
  email TEXT,
  instagram TEXT,
  interesses TEXT NOT NULL,
  consentimento INTEGER NOT NULL,
  origem TEXT DEFAULT 'site',
  ativo INTEGER DEFAULT 1
)`;

let schemaPronto = false;
async function garantirSchema(env) {
  if (schemaPronto) return;
  await env.DB.prepare(SCHEMA).run();
  schemaPronto = true;
}

// ---------- utilidades ----------
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const so_digitos = (s) => String(s || "").replace(/\D/g, "");
const limpa = (s, max = 200) => String(s || "").trim().slice(0, max);
const html = (body, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const agoraISO = () => new Date().toISOString();
function horaBR(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
}
function autorizado(url, env) {
  const chave = url.searchParams.get("chave") || "";
  return env.ADMIN_KEY && chave.length > 0 && chave === env.ADMIN_KEY;
}

// ---------- visual ----------
const CSS = `
:root{--vinho:#3B0D04;--ameixa:#552732;--salmao:#FEA18D;--ocre:#C48C3A;--rose:#C99280;--cru:#F1ECE3}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'Raleway',system-ui,sans-serif;background:var(--cru);color:var(--vinho);line-height:1.5;-webkit-font-smoothing:antialiased}
.wrap{max-width:520px;margin:0 auto;padding:56px 24px 48px}
.eyebrow{font-size:12px;letter-spacing:.32em;text-transform:uppercase;font-weight:600;color:var(--ameixa)}
h1{font-weight:300;font-size:46px;letter-spacing:-.01em;line-height:1.05;margin:14px 0 18px}
.linha{width:44px;height:2px;background:var(--salmao);margin-bottom:18px}
.lead{font-size:17px;font-weight:400;color:var(--ameixa);margin-bottom:36px}
form{display:flex;flex-direction:column;gap:26px}
label.t,legend{display:block;font-size:12px;letter-spacing:.18em;text-transform:uppercase;font-weight:600;margin-bottom:10px}
fieldset{border:0}
input[type=text],input[type=email],input[type=tel]{width:100%;font:inherit;font-size:17px;color:var(--vinho);background:transparent;border:0;border-bottom:1px solid var(--rose);padding:8px 0;border-radius:0;outline:none}
input[type=text]:focus,input[type=email]:focus,input[type=tel]:focus{border-bottom-color:var(--vinho)}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip input{position:absolute;opacity:0;pointer-events:none}
.chip span{display:inline-block;padding:9px 15px;border:1px solid var(--rose);border-radius:999px;font-size:14px;cursor:pointer;transition:.15s;user-select:none}
.chip input:checked+span{background:var(--ameixa);border-color:var(--ameixa);color:var(--cru)}
.chip input:focus-visible+span{outline:2px solid var(--salmao);outline-offset:2px}
.extra{display:none;margin-top:14px}
.extra.on{display:block}
.consent{display:flex;gap:12px;align-items:flex-start;font-size:14px;color:var(--ameixa)}
.consent input{margin-top:4px;accent-color:var(--ameixa);width:18px;height:18px;flex:none}
button{font:inherit;font-weight:600;font-size:15px;letter-spacing:.08em;text-transform:uppercase;background:var(--vinho);color:var(--cru);border:0;padding:17px 20px;border-radius:2px;cursor:pointer}
button:hover{background:var(--ameixa)}
.erro{background:#fff;border-left:3px solid var(--salmao);padding:12px 14px;font-size:14px}
.hp{position:absolute;left:-9999px}
footer{margin-top:44px;font-size:12.5px;color:var(--ameixa);opacity:.85}
footer a,.lead a{color:inherit}
.ok h1{font-size:40px}
`;
function pagina(titulo, corpo) {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="Para saber dos shows e lançamentos da Rê Adegas antes de todo mundo.">
<meta property="og:title" content="Primeira fila · Rê Adegas">
<meta property="og:description" content="Quando eu cantar perto de você, você fica sabendo primeiro.">
<meta name="theme-color" content="#F1ECE3">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Raleway:wght@300;400;600&display=swap" rel="stylesheet">
<style>${CSS}</style></head><body><main class="wrap">${corpo}</main></body></html>`;
}
const rodape = `<footer>Seus dados ficam só comigo e não são compartilhados com ninguém.<br>
Para sair da lista, <a href="/sair">clique aqui</a> ou escreva para ${CONTATO}.</footer>`;

function formulario(v = {}, erros = []) {
  const marc = (lista, val) => (Array.isArray(lista) ? lista.includes(val) : false);
  const chips = (nome, opcoes, tipo, sel) =>
    opcoes
      .map(
        (o) =>
          `<label class="chip"><input type="${tipo}" name="${nome}" value="${esc(o)}"${
            tipo === "radio" ? (sel === o ? " checked" : "") : marc(sel, o) ? " checked" : ""
          }${tipo === "radio" ? " required" : ""}><span>${esc(o)}</span></label>`
      )
      .join("");
  const canais = v.canais || [];
  return pagina(
    "Primeira fila · Rê Adegas",
    `<div class="eyebrow">Rê Adegas</div>
<h1>Primeira fila</h1><div class="linha"></div>
<p class="lead">Quando eu cantar perto de você, você fica sabendo primeiro.</p>
${erros.length ? `<div class="erro">${erros.map(esc).join("<br>")}</div>` : ""}
<form method="post" action="/" novalidate>
  <div><label class="t" for="nome">Seu nome</label>
  <input type="text" id="nome" name="nome" autocomplete="name" required value="${esc(v.nome)}"></div>

  <fieldset><legend>Onde você está?</legend>
  <div class="chips">${chips("regiao", REGIOES, "radio", v.regiao)}</div></fieldset>

  <div><label class="t" for="cidade">Cidade <span style="font-weight:400;text-transform:none;letter-spacing:0">(opcional)</span></label>
  <input type="text" id="cidade" name="cidade" autocomplete="address-level2" value="${esc(v.cidade)}"></div>

  <fieldset><legend>Como prefere receber?</legend>
  <div class="chips">${chips("canais", CANAIS, "checkbox", canais)}</div>
  <div class="extra${marc(canais, "WhatsApp") ? " on" : ""}" data-for="WhatsApp"><input type="tel" name="whatsapp" placeholder="WhatsApp com DDD" autocomplete="tel" value="${esc(v.whatsapp)}"></div>
  <div class="extra${marc(canais, "E-mail") ? " on" : ""}" data-for="E-mail"><input type="email" name="email" placeholder="Seu e-mail" autocomplete="email" value="${esc(v.email)}"></div>
  <div class="extra${marc(canais, "Instagram") ? " on" : ""}" data-for="Instagram"><input type="text" name="instagram" placeholder="Seu @ no Instagram" autocapitalize="off" value="${esc(v.instagram)}"></div>
  </fieldset>

  <fieldset><legend>Quero saber de</legend>
  <div class="chips">${chips("interesses", INTERESSES, "checkbox", v.interesses || ["Shows", "Lançamentos"])}</div></fieldset>

  <label class="consent"><input type="checkbox" name="consentimento" value="1"${v.consentimento ? " checked" : ""} required>
  <span>Autorizo a Rê Adegas a guardar estes dados para me avisar de shows e lançamentos. Posso sair da lista quando quiser.</span></label>

  <input class="hp" type="text" name="site" tabindex="-1" autocomplete="off" aria-hidden="true">
  <button type="submit">Quero estar na primeira fila</button>
</form>
${rodape}
<script>
document.querySelectorAll('input[name=canais]').forEach(function(c){
  c.addEventListener('change',function(){
    var box=document.querySelector('.extra[data-for="'+c.value+'"]');
    if(box){box.classList.toggle('on',c.checked); if(c.checked){var i=box.querySelector('input'); i&&i.focus();}}
  });
});
</script>`
  );
}

const obrigado = (nome) =>
  pagina(
    "Lugar guardado · Rê Adegas",
    `<div class="ok"><div class="eyebrow">Rê Adegas</div>
<h1>Seu lugar está guardado${nome ? ", " + esc(nome.split(" ")[0]) : ""}.</h1><div class="linha"></div>
<p class="lead">Quando tiver show perto de você, eu aviso primeiro.<br><br>
Enquanto isso, a gente se encontra no <a href="${INSTAGRAM}">@readegas</a>.</p></div>${rodape}`
  );

// ---------- inscrição ----------
async function inscrever(request, env) {
  const f = await request.formData();
  if (limpa(f.get("site"))) return html(obrigado("")); // robô
  const v = {
    nome: limpa(f.get("nome"), 120),
    regiao: limpa(f.get("regiao"), 60),
    cidade: limpa(f.get("cidade"), 80),
    canais: f.getAll("canais").map((x) => limpa(x, 20)).filter((x) => CANAIS.includes(x)),
    whatsapp: limpa(f.get("whatsapp"), 30),
    email: limpa(f.get("email"), 120).toLowerCase(),
    instagram: limpa(f.get("instagram"), 60).replace(/^@+/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, ""),
    interesses: f.getAll("interesses").map((x) => limpa(x, 20)).filter((x) => INTERESSES.includes(x)),
    consentimento: f.get("consentimento") === "1",
  };
  const erros = [];
  if (!v.nome) erros.push("Escreva seu nome.");
  if (!REGIOES.includes(v.regiao)) erros.push("Escolha onde você está.");
  if (!v.canais.length) erros.push("Escolha pelo menos um jeito de receber.");
  if (v.canais.includes("WhatsApp") && so_digitos(v.whatsapp).length < 10) erros.push("Confira o WhatsApp, com DDD.");
  if (v.canais.includes("E-mail") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) erros.push("Confira o e-mail.");
  if (v.canais.includes("Instagram") && !/^[A-Za-z0-9._]{1,30}$/.test(v.instagram)) erros.push("Confira o @ do Instagram.");
  if (!v.interesses.length) erros.push("Escolha shows, lançamentos ou os dois.");
  if (!v.consentimento) erros.push("Marque a autorização para eu poder te avisar.");
  if (erros.length) return html(formulario(v, erros), 400);

  if (!v.canais.includes("WhatsApp")) v.whatsapp = "";
  if (!v.canais.includes("E-mail")) v.email = "";
  if (!v.canais.includes("Instagram")) v.instagram = "";

  await garantirSchema(env);
  await env.DB.prepare(
    `INSERT INTO inscritos (criado_em,nome,regiao,cidade,canais,whatsapp,email,instagram,interesses,consentimento,origem,ativo)
     VALUES (?,?,?,?,?,?,?,?,?,1,'site',1)`
  )
    .bind(agoraISO(), v.nome, v.regiao, v.cidade, v.canais.join(", "), v.whatsapp, v.email, v.instagram, v.interesses.join(", "))
    .run();
  return html(obrigado(v.nome));
}

// ---------- sair da lista ----------
const paginaSair = (msg = "") =>
  pagina(
    "Sair da lista · Rê Adegas",
    `<div class="eyebrow">Rê Adegas</div><h1>Sair da lista</h1><div class="linha"></div>
${msg ? `<p class="lead">${msg}</p>` : `<p class="lead">Escreva o WhatsApp ou o e-mail que você usou na inscrição.</p>
<form method="post" action="/sair"><div><input type="text" name="contato" required placeholder="WhatsApp ou e-mail"></div>
<button type="submit">Sair da lista</button></form>`}
<footer>Dúvidas: ${CONTATO}</footer>`
  );
async function sair(request, env) {
  const f = await request.formData();
  const c = limpa(f.get("contato"), 120).toLowerCase();
  if (c) {
    await garantirSchema(env);
    const d = so_digitos(c);
    if (c.includes("@")) await env.DB.prepare("UPDATE inscritos SET ativo=0 WHERE lower(email)=?").bind(c).run();
    else if (d.length >= 8)
      await env.DB.prepare("UPDATE inscritos SET ativo=0 WHERE replace(replace(replace(replace(replace(whatsapp,' ',''),'-',''),'(',''),')',''),'+','') LIKE ?")
        .bind("%" + d.slice(-8))
        .run();
  }
  return html(paginaSair("Pronto. Se esse contato estava na lista, ele não recebe mais avisos."));
}

// ---------- administração ----------
async function todos(env, { soAtivos = true, regiao = "" } = {}) {
  await garantirSchema(env);
  let sql = "SELECT * FROM inscritos WHERE 1=1";
  const b = [];
  if (soAtivos) sql += " AND ativo=1";
  if (regiao) { sql += " AND regiao=?"; b.push(regiao); }
  sql += " ORDER BY criado_em DESC";
  const r = await env.DB.prepare(sql).bind(...b).all();
  return r.results || [];
}
function contar(lista) {
  const por = (campo, opcoes, multi) => {
    const o = Object.fromEntries(opcoes.map((x) => [x, 0]));
    for (const r of lista) {
      const vals = multi ? String(r[campo] || "").split(", ") : [r[campo]];
      for (const x of vals) if (x in o) o[x]++;
    }
    return o;
  };
  return { por_regiao: por("regiao", REGIOES), por_canal: por("canais", CANAIS, true), por_interesse: por("interesses", INTERESSES, true) };
}
async function resumo(url, env) {
  const horas = Math.max(1, Math.min(24 * 90, parseInt(url.searchParams.get("horas") || "24", 10) || 24));
  const desde = new Date(Date.now() - horas * 3600e3).toISOString();
  const lista = await todos(env);
  const novos = lista.filter((r) => r.criado_em >= desde);
  const cidades = {};
  for (const r of lista) if (r.cidade) { const k = r.cidade.trim(); cidades[k] = (cidades[k] || 0) + 1; }
  return json({
    gerado_em: agoraISO(),
    janela_horas: horas,
    total_ativos: lista.length,
    novos: novos.length,
    ultima_inscricao: lista[0]?.criado_em || null,
    total: contar(lista),
    novos_detalhe: contar(novos),
    cidades_mais_citadas: Object.entries(cidades).sort((a, b) => b[1] - a[1]).slice(0, 15),
    novos_nomes_regiao: novos.map((r) => ({ nome: r.nome, regiao: r.regiao, cidade: r.cidade, canais: r.canais })),
  });
}
async function csv(url, env) {
  const regiao = url.searchParams.get("regiao") || "";
  const lista = await todos(env, { regiao });
  const cols = ["criado_em", "nome", "regiao", "cidade", "canais", "whatsapp", "email", "instagram", "interesses", "origem"];
  const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const linhas = [cols.join(";"), ...lista.map((r) => cols.map((c) => q(c === "criado_em" ? horaBR(r[c]) : r[c])).join(";"))];
  const nome = "primeira-fila" + (regiao ? "-" + regiao.normalize("NFD").replace(/[^\w]+/g, "-").toLowerCase() : "") + ".csv";
  return new Response("﻿" + linhas.join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${nome}"`, "cache-control": "no-store" },
  });
}
async function painel(url, env) {
  const chave = encodeURIComponent(url.searchParams.get("chave"));
  const filtro = url.searchParams.get("regiao") || "";
  const lista = await todos(env);
  const c = contar(lista);
  const vis = filtro ? lista.filter((r) => r.regiao === filtro) : lista;
  const barras = (obj) =>
    Object.entries(obj)
      .map(([k, n]) => {
        const p = lista.length ? Math.round((n / lista.length) * 100) : 0;
        return `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between;font-size:14px"><span>${esc(k)}</span><span>${n}</span></div>
<div style="height:6px;background:#e3d9cd"><div style="height:6px;width:${p}%;background:var(--ameixa)"></div></div></div>`;
      })
      .join("");
  const linksRegiao = REGIOES.map(
    (r) => `<a href="/admin?chave=${chave}&regiao=${encodeURIComponent(r)}" style="margin-right:10px;${r === filtro ? "font-weight:600" : ""}">${esc(r)} (${c.por_regiao[r]})</a>`
  ).join(" ");
  const tabela = vis
    .map(
      (r) => `<tr><td>${esc(horaBR(r.criado_em))}</td><td>${esc(r.nome)}</td><td>${esc(r.regiao)}${r.cidade ? "<br><small>" + esc(r.cidade) + "</small>" : ""}</td>
<td>${r.whatsapp ? "WhatsApp: " + esc(r.whatsapp) + "<br>" : ""}${r.email ? "E-mail: " + esc(r.email) + "<br>" : ""}${r.instagram ? "@" + esc(r.instagram) : ""}</td><td>${esc(r.interesses)}</td></tr>`
    )
    .join("");
  return html(
    pagina(
      "Painel · Primeira fila",
      `<div class="eyebrow">Painel · só para você</div><h1 style="font-size:34px">${lista.length} na primeira fila</h1><div class="linha"></div>
<h3 style="margin:20px 0 6px">Por região</h3>${barras(c.por_regiao)}
<h3 style="margin:20px 0 6px">Por canal</h3>${barras(c.por_canal)}
<h3 style="margin:20px 0 6px">Interesse</h3>${barras(c.por_interesse)}
<h3 style="margin:28px 0 8px">Lista ${filtro ? "· " + esc(filtro) : ""}</h3>
<p style="font-size:13px;line-height:2"><a href="/admin?chave=${chave}">Todas</a> · ${linksRegiao}</p>
<p style="margin:10px 0"><a href="/admin/lista.csv?chave=${chave}${filtro ? "&regiao=" + encodeURIComponent(filtro) : ""}">Baixar planilha (CSV)${filtro ? " desta região" : ""}</a></p>
<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:13px;width:100%">
<tr style="text-align:left;border-bottom:1px solid var(--rose)"><th>Quando</th><th>Nome</th><th>Região</th><th>Contato</th><th>Quer saber de</th></tr>${tabela}</table></div>`
    ).replace("max-width:520px", "max-width:900px")
  );
}
async function importar(request, env) {
  const dados = await request.json();
  if (!Array.isArray(dados)) return json({ erro: "envie uma lista" }, 400);
  await garantirSchema(env);
  let n = 0;
  for (const d of dados) {
    if (!d.nome || !d.regiao) continue;
    await env.DB.prepare(
      `INSERT INTO inscritos (criado_em,nome,regiao,cidade,canais,whatsapp,email,instagram,interesses,consentimento,origem,ativo)
       VALUES (?,?,?,?,?,?,?,?,?,1,?,1)`
    )
      .bind(d.criado_em || agoraISO(), limpa(d.nome, 120), limpa(d.regiao, 60), limpa(d.cidade, 80), limpa(d.canais, 60),
        limpa(d.whatsapp, 30), limpa(d.email, 120).toLowerCase(), limpa(d.instagram, 60).replace(/^@+/, ""), limpa(d.interesses, 60) || "Shows, Lançamentos",
        limpa(d.origem, 30) || "google-forms")
      .run();
    n++;
  }
  return json({ importados: n });
}

// ---------- roteador ----------
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname.replace(/\/+$/, "") || "/";
    try {
      if (p === "/" && request.method === "GET") return html(formulario());
      if (p === "/" && request.method === "POST") return await inscrever(request, env);
      if (p === "/sair" && request.method === "GET") return html(paginaSair());
      if (p === "/sair" && request.method === "POST") return await sair(request, env);
      if (p.startsWith("/admin")) {
        if (!autorizado(url, env)) return new Response("Não autorizado", { status: 401 });
        if (p === "/admin") return await painel(url, env);
        if (p === "/admin/resumo.json") return await resumo(url, env);
        if (p === "/admin/lista.csv") return await csv(url, env);
        if (p === "/admin/importar" && request.method === "POST") return await importar(request, env);
      }
      if (p === "/robots.txt") return new Response("User-agent: *\nDisallow: /admin\n");
      return html(pagina("Não encontrado", `<h1>Ops.</h1><p class="lead"><a href="/">Voltar</a></p>`), 404);
    } catch (e) {
      return html(pagina("Erro", `<h1>Algo deu errado.</h1><p class="lead">Tente de novo em instantes.</p>`), 500);
    }
  },
};
