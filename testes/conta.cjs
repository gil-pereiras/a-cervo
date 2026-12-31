// Percorre a conta opcional (entrar, biblioteca, meus dados) em um navegador de verdade, com um serviço de contas imitado aqui.
// Uso: node testes/conta.cjs   (precisa do pacote playwright). Nada é enviado ao Supabase nem ao Google.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), assert = require("assert/strict"), { createHash } = require("crypto");
const SITE = path.join(__dirname, "..", "site"), FOTOS = process.env.FOTOS; // FOTOS=pasta guarda as imagens das telas
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const BASE = "https://gil-pereiras.github.io/a-cervo/", CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const LEI = "lei-12305-2010", LEI2 = "lei-9433-1997", LEI3 = "lei-9605-1998";

/** O serviço de contas, com as mesmas regras do banco que interessam às telas. */
function servico() {
  const s = { perfil: null, itens: [], n: 0, fichas: new Set(), renovar: "", desafio: "", parado: false, admin: false, envios: [], negar: false, pedidos: [], usuario: true };
  const sessao = () => { const f = "ficha" + ++s.n; s.fichas.clear(); s.fichas.add(f); s.renovar = "renova" + s.n; return { access_token: f, refresh_token: s.renovar, expires_in: 3600, provider_token: "segredo-do-google", user: { id: "u1", email: "marina@exemplo.br", user_metadata: { full_name: "Marina <b>Duarte</b>", avatar_url: "https://exemplo.br/foto" } } }; };
  s.responder = async r => {
    const q = r.request(), u = new URL(q.url()), m = q.method(), corpo = q.postData() ? JSON.parse(q.postData()) : null, dar = (status, x) => r.fulfill({ status, headers: CORS, contentType: "application/json", body: x === undefined ? "" : JSON.stringify(x) });
    if (m === "OPTIONS") return dar(200);
    s.pedidos.push(`${m} ${u.pathname}${u.search}`);
    if (s.parado) return r.abort();
    if (u.pathname === "/auth/v1/authorize") {
      s.desafio = u.searchParams.get("code_challenge"); assert.equal(u.searchParams.get("provider"), "google"); assert.equal(u.searchParams.get("redirect_to"), BASE);
      // Por uma página que segue adiante, e não por um 302: o Playwright não intercepta o destino de um redirecionamento.
      return r.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(BASE + (s.negar ? "?error=access_denied&error_description=x#error=access_denied" : "?code=abc-123"))})</script>` });
    }
    assert.match(q.headers().apikey, /^sb_publishable_/);
    if (u.pathname === "/auth/v1/token") {
      if (u.searchParams.get("grant_type") === "pkce") return corpo.auth_code === "abc-123" && createHash("sha256").update(corpo.code_verifier).digest("base64url") === s.desafio ? dar(200, sessao()) : dar(400, { msg: "code verifier" });
      return corpo.refresh_token === s.renovar && s.usuario ? dar(200, sessao()) : dar(400, { error_code: "refresh_token_not_found" });
    }
    const ficha = (q.headers().authorization || "").slice(7);
    if (u.pathname === "/auth/v1/logout") { s.fichas.clear(); s.renovar = ""; return dar(204); }
    if (!s.fichas.has(ficha)) return dar(401, { message: "JWT expired" });
    if (u.pathname === "/rest/v1/rpc/excluir_minha_conta") { Object.assign(s, { perfil: null, itens: [], envios: [], usuario: false }); s.fichas.clear(); return dar(204); }
    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      const f = u.pathname.slice(13), abertas = s.envios.filter(x => ["recebido", "analise"].includes(x.situacao));
      if (f === "pendencias_admin") return dar(200, s.admin ? abertas.length : null);
      if (!s.admin) return dar(403, { code: "42501", message: "só para quem administra" });
      if (f === "resumo_admin") return dar(200, { contas: 9, ativas: 7, itens: 40, envios: s.envios.length, pendentes: abertas.length, usos: { estudante: 5, docente: 2, outro: 1, "": 1 }, estados: { TO: 3, GO: 1, PA: 1, MA: 1, SP: 1, BA: 1, "": 1 } });
      if (f === "listar_contribuicoes") return dar(200, (corpo.qual === "abertas" ? abertas : s.envios.filter(x => !corpo.qual || x.situacao === corpo.qual)).map(({ meu, ...x }) => ({ nome: "Marina Duarte", cidade: "Palmas", uf: "TO", ...x })));
      if (corpo.nova === "recusado" && !corpo.mensagem) return dar(400, { message: "check" });
      Object.assign(s.envios.find(x => x.id === corpo.qual), { situacao: corpo.nova, resposta: corpo.mensagem }); return dar(204);
    }
    if (u.pathname === "/rest/v1/contribuicoes") {
      const meus = s.envios.filter(x => x.meu !== false), x = meus.find(y => y.id === +(u.searchParams.get("id") || "").slice(3) && y.situacao === "recebido");
      if (m === "GET") return dar(200, [...meus].sort((a, b) => b.id - a.id));
      if (m === "POST") { if (meus.filter(y => ["recebido", "analise"].includes(y.situacao)).length >= 20) return dar(400, { message: "limite de 20 envios sem resposta" }); assert.ok(corpo.texto.length >= 10 && corpo.titulo); const novo = { id: ++s.n, situacao: "recebido", resposta: "", criado_em: "2026-12-30T12:00:00Z", respondido_em: null, ...corpo }; s.envios.push(novo); return dar(201, [novo]); }
      if (m === "PATCH") { if (x) Object.assign(x, corpo); return dar(200, x ? [x] : []); }
      s.envios = s.envios.filter(y => y !== x); return dar(200, x ? [{ id: x.id }] : []);
    }
    if (u.pathname === "/rest/v1/perfis") {
      if (m === "GET") return dar(200, s.perfil ? [s.perfil] : []);
      if (m === "POST") { if (s.perfil) return dar(409, { message: "duplicate" }); s.perfil = { visto_em: "2020-01-01", criado_em: "2026-12-30T10:00:00Z", ...corpo }; return dar(201); }
      Object.assign(s.perfil, corpo); return dar(204);
    }
    const id = +(u.searchParams.get("id") || "").slice(3), novo = c => ({ id: ++s.n, norma: null, tipo: null, titulo: null, link: null, nota: "", criado_em: new Date(Date.now() + s.n).toISOString(), ...c });
    if (m === "GET") return dar(200, [...s.itens].sort((a, b) => b.id - a.id));
    if (m === "POST") {
      const l = [corpo].flat(); if (s.itens.length + l.length > 500) return dar(400, { code: "P0001", message: "limite de 500 itens" });
      if (!s.perfil) return dar(409, { message: "foreign key" });
      const postas = l.filter(c => !c.norma || !s.itens.some(x => x.norma === c.norma)).map(novo); s.itens.push(...postas); return dar(201, postas);
    }
    const x = s.itens.find(y => y.id === id);
    if (m === "PATCH") { if (x) Object.assign(x, corpo); return dar(200, x ? [x] : []); }
    s.itens = s.itens.filter(y => y.id !== id); return dar(204);
  };
  return s;
}

(async () => {
  const b = await chromium.launch(), falhas = [];
  const passo = async (nome, f) => { try { await f(); console.log("ok   ", nome); } catch (x) { falhas.push(nome); console.log("FALHA", nome, "\n     ", String(x.stack).split("\n").slice(0, 9).join("\n      ")); } };
  /** Um navegador novo, com a plataforma no endereço publicado e tudo o mais bloqueado. */
  const abrir = async (op = {}, { aberta = false, s = servico() } = {}) => {
    const c = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: "pt-BR", timezoneId: "America/Araguaina", reducedMotion: "reduce", ...op }), conta = [], erros = [];
    await c.addInitScript(() => { try { sessionStorage.setItem("ajuda", "vista"); } catch { /* outra origem */ } });
    await c.route("**/*", r => r.abort());
    await c.route("https://gil-pereiras.github.io/a-cervo/**", r => { const nome = new URL(r.request().url()).pathname.slice(9) || "index.html", arq = path.join(SITE, nome); if (!fs.existsSync(arq)) return r.fulfill({ status: 404 }); let corpo = fs.readFileSync(arq);
      if (nome === "js/conta.js") corpo = String(corpo).replace(/ABERTA = (true|false)/, "ABERTA = " + aberta);
      return r.fulfill({ body: corpo, contentType: TIPOS[path.extname(arq)] }); });
    await c.route("https://*.goatcounter.com/**", r => { conta.push(Object.fromEntries(new URL(r.request().url()).searchParams)); return r.fulfill({ status: 200, body: "" }); });
    await c.route("https://*.supabase.co/**", s.responder);
    const p = await c.newPage(); p.on("pageerror", x => erros.push(String(x))); p.setDefaultTimeout(8000);
    return { c, p, s, conta, erros, foto: async nome => { if (FOTOS) await p.screenshot({ path: path.join(FOTOS, nome + ".png"), fullPage: true }); } };
  };
  const vista = (p, v) => p.waitForSelector(`#v-${v}:not([hidden])`), recado = (p, t) => p.waitForFunction(t => document.querySelector("#recado").textContent.includes(t), t);
  const entrar = async (p, depois) => { await p.goto(BASE + "?conta=teste#entrar"); await vista(p, "entrar"); await p.click(".google"); await vista(p, depois); };
  const comConta = async (op, extra) => { const x = await abrir(op, extra); x.s.perfil = { nome: "Marina Duarte", uso: "estudante", uf: "TO", cidade: "Palmas", aviso: "2026-12-31", criado_em: "2026-12-01T10:00:00Z", visto_em: "2020-01-01" }; return x; };
  const favoritar = (p, l) => p.evaluate(l => localStorage.setItem("favoritos", JSON.stringify(l)), l);

  await Promise.all([
  passo("sem o endereço de teste, nada muda e nenhum pedido sai", async () => {
    const { c, p, s, erros } = await abrir(); await p.goto(BASE); await p.waitForSelector("#g-esfera a");
    assert.ok(await p.isHidden("#ir-conta")); assert.ok(await p.isHidden("#rodape-privacidade")); assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector(".topo .faixa")).paddingRight), "110px");
    for (const v of ["entrar", "biblioteca", "dados", "privacidade"]) { await p.evaluate(v => { location.hash = v; }, v); await p.waitForTimeout(80); await vista(p, "painel"); assert.ok(await p.isHidden("#v-" + v)); }
    await p.evaluate(() => { location.hash = "favoritos"; }); await vista(p, "favoritos"); assert.ok(await p.isHidden("#convite-conta")); assert.deepEqual(s.pedidos, []); assert.deepEqual(erros, []); await c.close();
  }),
  passo("primeiro acesso: entra, confere os dados, aceita o aviso e traz os favoritos", async () => {
    const { c, p, s, conta, erros, foto } = await abrir(); await p.goto(BASE + "?conta=teste"); await p.waitForSelector("#g-esfera a"); await favoritar(p, [LEI, LEI2]);
    assert.ok(await p.isVisible("#ir-conta")); await p.click("#ir-conta"); await vista(p, "entrar"); await foto("entrar"); assert.deepEqual(s.pedidos, []);
    await p.click(".google"); await vista(p, "boas-vindas"); assert.equal(await p.textContent("#t-boas-vindas"), "Falta pouco, Marina"); assert.equal(p.url(), BASE + "#boas-vindas");
    assert.equal(await p.inputValue("#c-nome"), "Marina <b>Duarte</b>"); assert.equal(await p.inputValue("#c-email"), "marina@exemplo.br"); assert.ok(!await p.evaluate(() => JSON.stringify(localStorage).includes("segredo-do-google")));
    await p.fill("#c-nome", ""); await p.click("#criar-conta [type=submit]"); assert.match(await p.textContent("#c-erro-nome"), /Escreva/); assert.match(await p.textContent("#c-erro-aceite"), /Marque/); assert.equal(s.perfil, null);
    assert.equal(await p.getAttribute("#ir-conta", "aria-current"), "page"); await p.fill("#c-nome", "Marina Duarte"); assert.equal(await p.textContent("#c-erro-nome"), ""); await p.click('#criar-conta [data-conta="privacidade"]'); await p.waitForSelector("#janela[open]"); assert.match(await p.textContent("#janela"), /Quem cuida dos dados/); await p.click('#janela [data-conta="fechar"]'); assert.equal(await p.inputValue("#c-nome"), "Marina Duarte");
    await p.selectOption("#c-uso", "estudante"); await p.selectOption("#c-uf", "TO"); await p.fill("#c-cidade", " Palmas "); await p.check("#c-aceite"); await foto("boas-vindas"); await p.click("#criar-conta [type=submit]");
    await vista(p, "biblioteca"); await recado(p, "favoritos deste aparelho já estão aqui"); assert.deepEqual({ ...s.perfil, visto_em: 0, criado_em: 0 }, { nome: "Marina Duarte", uso: "estudante", uf: "TO", cidade: "Palmas", aviso: "2026-12-31", visto_em: 0, criado_em: 0 });
    await p.waitForFunction(() => /Resíduos|12\.305/.test(document.querySelector("#b-lista").textContent)); assert.deepEqual(await p.locator("#b-lista h2 a").evaluateAll(l => l.map(a => a.getAttribute("href"))), ["#norma-" + LEI, "#norma-" + LEI2]); assert.ok(await p.isHidden("#b-trazer"));
    assert.equal(await p.textContent("#ir-conta"), "MD"); assert.equal(await p.getAttribute("#ir-favoritos", "href"), "#biblioteca"); assert.match(s.perfil.visto_em, /^20(?!20)/);
    // Nem o nome da pessoa nem o código da entrada vão para o contador ou para o título da aba.
    assert.equal(await p.title(), "Minha biblioteca | a-Cervo"); assert.ok(conta.some(x => x.p === "/biblioteca")); assert.ok(!/Marina|abc-123|exemplo\.br/.test(JSON.stringify(conta))); assert.deepEqual(erros, []); await c.close();
  }),
  passo("biblioteca: documento, anotação, busca, filtro, retirar e desfazer", async () => {
    const { c, p, s, conta, erros, foto } = await comConta(); s.itens.push({ id: 1, norma: LEI, tipo: null, titulo: null, link: null, nota: "Capítulo 2 do TCC", criado_em: "2026-12-10T12:00:00Z" }, { id: 2, norma: "norma-que-sumiu", tipo: null, titulo: null, link: null, nota: "", criado_em: "2026-12-10T12:00:00Z" }); s.n = 10;
    await entrar(p, "biblioteca"); await recado(p, "Você entrou"); await p.waitForFunction(() => document.querySelector("#b-lista").textContent.includes("não está no acervo atual"));
    await p.click('.ferramentas [data-conta="documento"]'); await p.fill("#d-link", "javascript:alert(1)"); await p.click("#janela [type=submit]"); assert.match(await p.textContent("#d-erro-titulo"), /Escreva/); assert.match(await p.textContent("#d-erro-link"), /https/);
    await p.fill("#d-titulo", "<img src=x onerror=window.furo=1> Artigo da aula"); await p.fill("#d-link", "https://exemplo.br/artigo"); await p.fill("#d-nota", "Ler a página 3\n<script>window.furo=1</script>"); await p.dblclick("#janela [type=submit]");
    await recado(p, "Documento adicionado"); assert.equal(await p.locator("#b-lista > li").count(), 3); assert.equal(s.itens.length, 3); assert.equal(await p.evaluate(() => window.furo), undefined); assert.equal(await p.evaluate(() => document.activeElement.closest("li")?.querySelector("h2").textContent.includes("Artigo da aula")), true); await foto("biblioteca");
    const n = conta.length; await Promise.all([c.waitForEvent("page").then(x => x.close()), p.click('#b-lista a[href="https://exemplo.br/artigo"]')]); await p.waitForTimeout(150); assert.equal(conta.length, n, "link particular não é contado");
    await p.fill("#b-q", "tcc"); assert.equal(await p.locator("#b-lista > li").count(), 1); assert.match(await p.textContent("#b-conta"), /1 item de 3/); await p.fill("#b-q", ""); await p.selectOption("#b-tipo", "meus"); assert.equal(await p.locator("#b-lista > li").count(), 1); await p.selectOption("#b-tipo", "");
    const li = p.locator("#b-lista > li", { has: p.locator(`a[href="#norma-${LEI}"]`) }); await li.locator('[data-conta="documento"]').click(); assert.equal(await p.inputValue("#d-nota"), "Capítulo 2 do TCC"); assert.equal(await p.locator("#d-titulo").count(), 0); await p.fill("#d-nota", "Art. 9º"); await p.click("#janela [type=submit]"); await recado(p, "Mudanças salvas"); assert.equal(s.itens[0].nota, "Art. 9º");
    await li.locator('[data-conta="remover"]').click(); await recado(p, "Norma retirada"); assert.equal(await p.locator("#b-lista > li").count(), 2); await p.click("#recado button"); await recado(p, "De volta"); assert.equal(s.itens.find(x => x.norma === LEI).nota, "Art. 9º");
    // Voltar da norma leva à biblioteca, e a estrela dela acompanha a conta.
    await p.click(`#b-lista a[href="#norma-${LEI}"]`); await p.waitForSelector("#v-norma .estrela[aria-pressed=true]"); assert.equal(await p.getAttribute("#ir-favoritos", "aria-current"), "true"); await p.click("#v-norma .estrela"); await recado(p, "Norma e anotação retiradas"); assert.equal(await p.getAttribute("#v-norma .estrela", "aria-pressed"), "false");
    await p.click("#recado button"); await p.waitForSelector("#v-norma .estrela[aria-pressed=true]"); assert.equal(await p.evaluate(() => localStorage.getItem("favoritos")), null); assert.match(await p.textContent("#v-norma a.realce"), /Minha biblioteca/); await p.click("#v-norma a.realce"); await vista(p, "biblioteca"); assert.deepEqual(erros, []); await c.close();
  }),
  passo("favoritos do aparelho e lista recebida por link vão para a conta", async () => {
    const { c, p, s, erros } = await comConta(); await entrar(p, "biblioteca"); await p.waitForFunction(() => /vazia/.test(document.querySelector("#b-conta").textContent)); assert.ok(await p.isHidden("#b-trazer"));
    await favoritar(p, [LEI, LEI2]); await p.reload(); await p.waitForSelector("#b-trazer:not([hidden])"); assert.match(await p.textContent("#b-t-trazer"), /2 normas/); await p.click('[data-conta="trazer"]'); await recado(p, "Normas guardadas"); assert.deepEqual(s.itens.map(x => x.norma), [LEI2, LEI]); assert.ok(await p.isHidden("#b-trazer"));
    await p.locator('#b-lista [data-conta="remover"]').first().click(); await recado(p, "retirada"); assert.ok(await p.isHidden("#b-trazer")); // já trazida: não pergunta de novo
    await p.goto(BASE + `?favoritos=${LEI2},${LEI3}#favoritos`); await vista(p, "favoritos"); await p.waitForSelector("#receber:not([hidden])"); assert.match(await p.textContent("#t-receber"), /1 norma/); assert.ok(await p.isHidden("#intro-favoritos")); await p.click("#aceitar-lista"); await vista(p, "biblioteca"); await recado(p, "guardadas"); assert.ok(s.itens.some(x => x.norma === LEI3));
    await p.click("#ir-favoritos"); await vista(p, "biblioteca"); assert.deepEqual(erros, []); await c.close();
  }),
  passo("meus dados: corrigir, baixar, sair e excluir a conta", async () => {
    const { c, p, s, erros, foto } = await comConta(); s.itens.push({ id: 1, norma: LEI, tipo: null, titulo: null, link: null, nota: "", criado_em: "2026-12-10T12:00:00Z" }); await entrar(p, "biblioteca"); await p.click('#v-biblioteca .abas a[href="#dados"]'); await vista(p, "dados"); await foto("dados");
    assert.equal(await p.inputValue("#c-uf"), "TO"); await p.fill("#c-nome", "Marina D. Silva"); await p.selectOption("#c-uf", ""); await p.click("#meus-dados [type=submit]"); await recado(p, "Mudanças salvas"); await foto("salvo"); for (const y of [0, 99999]) { await p.evaluate(y => scrollTo(0, y), y); await p.waitForFunction(() => { const r = document.querySelector("#recado").getBoundingClientRect(); return r.top >= 0 && r.bottom <= Math.min(innerHeight, document.querySelector("footer").getBoundingClientRect().top); }); } assert.match(await p.evaluate(() => getComputedStyle(document.querySelector("#recado")).backgroundColor), /0\.5\)/); assert.equal(s.perfil.nome, "Marina D. Silva"); assert.equal(s.perfil.uf, null); assert.equal(await p.textContent("#t-dados"), "Marina D. Silva"); assert.equal(await p.textContent("#ir-conta"), "MS");
    const [arq] = await Promise.all([p.waitForEvent("download"), p.click('[data-conta="baixar"]')]), copia = JSON.parse(fs.readFileSync(await arq.path(), "utf8")); assert.equal(copia.perfil.email, "marina@exemplo.br"); assert.equal(copia.biblioteca[0].norma, LEI); assert.ok(!JSON.stringify(copia).includes("ficha"));
    await p.click('#v-dados [data-conta="sair"]'); await vista(p, "entrar"); await recado(p, "Você saiu"); assert.equal(await p.evaluate(() => localStorage.getItem("a-cervo-conta")), null); assert.ok(s.pedidos.some(x => x.includes("/logout"))); await p.evaluate(() => { location.hash = "dados"; }); await vista(p, "entrar"); assert.equal(await p.locator("#meus-dados").isHidden(), true);
    await p.click(".google"); await vista(p, "biblioteca"); await p.click("#ir-conta"); await vista(p, "dados"); await p.click('[data-conta="excluir"]'); assert.match(await p.textContent("#janela"), /1 item/); await p.click('#janela [data-conta="fechar"]'); assert.ok(s.perfil); await p.click('[data-conta="excluir"]'); await p.click('[data-conta="excluir-mesmo"]'); await vista(p, "entrar"); await recado(p, "excluída"); assert.equal(s.perfil, null); assert.equal(await p.getAttribute("#ir-conta", "aria-label"), "Entrar"); assert.deepEqual(erros, []); await c.close();
  }),
  passo("contribuições: reportar erro, sugerir termo, corrigir, retirar e ler a resposta", async () => {
    const { c, p, s, conta, erros, foto } = await comConta(); s.perfil.aviso = "2026-12"; await entrar(p, "biblioteca"); assert.ok(await p.isVisible("#v-biblioteca .novo-aviso")); await p.click('#v-biblioteca [data-conta="aceitar-aviso"]'); await recado(p, "Obrigado"); assert.equal(s.perfil.aviso, "2026-12-31");
    assert.deepEqual(await p.locator("#v-biblioteca .abas a").allTextContents(), ["Meus dados", "Biblioteca", "Contribuições"]); await p.click('#v-biblioteca .abas a[href="#contribuicoes"]'); await vista(p, "contribuicoes"); await p.waitForSelector("#k-vazio:not([hidden])"); assert.equal(await p.getAttribute("#ir-conta", "aria-current"), "true"); assert.ok(await p.isHidden("#v-contribuicoes .novo-aviso"));
    // Pela página da norma: vai para a conta, e não para o e-mail.
    await p.evaluate(l => { location.hash = "norma-" + l; }, LEI2); await p.click("#v-norma .quadro [data-reportar]"); assert.ok(await p.isHidden("#enviar-reporte") && await p.isHidden("#nota-email") && await p.isVisible("#nota-registro")); await p.click("#registrar-reporte"); assert.match(await p.textContent("#r-erro-texto"), /Explique/); assert.equal(s.envios.length, 0);
    await p.fill("#r-texto", "O link <b>abriu</b> outra página."); assert.equal(await p.textContent("#r-erro-texto"), ""); await p.fill("#r-link", "javascript:1"); await p.click("#registrar-reporte"); assert.match(await p.textContent("#r-erro-link"), /https/); await p.fill("#r-link", ""); await p.selectOption("#r-tipo", { label: "Link não abre ou leva a outro texto" }); await p.dblclick("#registrar-reporte"); await recado(p, "Enviado"); assert.ok(!await p.isVisible("#reportar"));
    assert.equal(s.envios.length, 1); assert.deepEqual([s.envios[0].classe, s.envios[0].norma, s.envios[0].tipo], ["erro", LEI2, "Link não abre ou leva a outro texto"]); assert.match(s.envios[0].titulo, /9\.433/);
    // Pelo glossário: o termo que estava só no aparelho vai para a conta, uma vez.
    await p.click('#navegacao a[href="#glossario"]'); await p.waitForSelector("#termos dt"); await p.fill("#q-glossario", "aquífero"); await p.click("#abrir-termo"); await p.fill("#t-definicao", "Camada do subsolo que guarda água e pode abastecer poços."); await p.selectOption("#t-norma", LEI2); await p.click("#form-termo [type=submit]"); await p.click("[data-sugerir]"); await recado(p, "Enviado"); await p.waitForSelector('#termos a[href="#contribuicoes"]'); assert.equal(s.envios[1].titulo, "Aquífero"); assert.equal(s.envios[1].norma, LEI2);
    await p.reload(); await p.waitForSelector('#termos a[href="#contribuicoes"]'); await p.click('#termos a[href="#contribuicoes"]'); await vista(p, "contribuicoes"); await p.waitForFunction(() => document.querySelectorAll("#k-lista > li").length === 2); assert.ok((await p.textContent("#k-lista")).includes("O link <b>abriu</b> outra página."));
    await p.click('[data-conta="termo"]'); await p.click("#janela [type=submit]"); assert.ok(await p.textContent("#d-erro-titulo") && await p.textContent("#d-erro-texto")); await p.fill("#d-titulo", "aquifero"); await p.fill("#d-texto", "camada do subsolo que guarda água e abastece poços"); await p.click("#janela [type=submit]"); assert.match(await p.textContent("#d-erro-titulo"), /já enviou/); await p.fill("#d-titulo", "outorga"); await p.click("#janela [type=submit]"); assert.match(await p.textContent("#d-erro-titulo"), /já está no glossário/);
    await p.fill("#d-titulo", "jusante"); await p.click("#janela [type=submit]"); await recado(p, "Enviado"); assert.equal(s.envios[2].titulo, "Jusante"); assert.match(s.envios[2].texto, /^Camada.*\.$/);
    await p.locator('#k-lista [data-conta="editar-envio"]').first().click(); await p.fill("#d-texto", "Lado para onde a água do rio corre, abaixo de um ponto."); await p.click("#janela [type=submit]"); await recado(p, "Mudanças salvas"); assert.match(s.envios[2].texto, /^Lado/);
    await p.locator('#k-lista [data-conta="retirar-envio"]').first().click(); await recado(p, "Envio retirado"); assert.equal(s.envios.length, 2); await p.click("#recado button"); await recado(p, "Enviado de novo"); assert.equal(s.envios.length, 3);
    // Começou a análise enquanto a pessoa olhava a tela: não muda mais, e a resposta aparece.
    s.envios[2].situacao = "analise"; await p.locator('#k-lista [data-conta="retirar-envio"]').first().click(); await recado(p, "já começou a ser analisado"); assert.equal(s.envios.length, 3); Object.assign(s.envios[0], { situacao: "recusado", resposta: "Conferi: o <i>link</i> está certo." }); await p.reload(); await p.waitForSelector(".resposta"); assert.match(await p.textContent(".resposta"), /<i>link<\/i> está certo/); await foto("contribuicoes");
    s.envios.push(...Array.from({ length: 18 }, (_, i) => ({ id: 900 + i, classe: "erro", tipo: null, norma: null, titulo: "x", texto: "y".repeat(12), link: null, situacao: "recebido", resposta: "", criado_em: "2026-12-30T12:00:00Z" }))); await p.click("#v-contribuicoes [data-reportar]"); await p.fill("#r-texto", "Mais um envio além do limite"); await p.click("#registrar-reporte"); await p.waitForFunction(() => /20 envios/.test(document.querySelector("#aviso-reporte").textContent)); await p.keyboard.press("Escape");
    await p.evaluate(() => { location.hash = "administracao"; }); await vista(p, "biblioteca"); assert.ok(!/abriu|subsolo|Marina/.test(JSON.stringify(conta))); assert.ok(conta.some(x => x.p === "sugeriu termo"));
    await p.click("#ir-conta"); await vista(p, "dados"); const [arq] = await Promise.all([p.waitForEvent("download"), p.click('[data-conta="baixar"]')]); assert.equal(JSON.parse(fs.readFileSync(await arq.path(), "utf8")).contribuicoes.length, 21);
    await p.click('#v-dados [data-conta="sair"]'); await vista(p, "entrar"); await p.click("footer [data-reportar]"); assert.ok(await p.isVisible("#enviar-reporte") && await p.isHidden("#registrar")); assert.deepEqual(erros, []); await c.close();
  }),
  passo("administração: totais, fila, resposta obrigatória para recusar, desfazer e reabrir", async () => {
    const { c, p, s, conta, erros, foto } = await comConta(); s.admin = true; s.envios.push({ id: 1, meu: false, classe: "termo", tipo: null, norma: null, titulo: "Corredor ecológico", texto: "Faixa de vegetação que liga áreas naturais.", link: "https://exemplo.br/f", situacao: "recebido", resposta: "", criado_em: "2026-12-10T12:00:00Z", nome: "Rafael <u>Nogueira</u>", cidade: "Gurupi" }, { id: 2, meu: false, classe: "erro", tipo: "Situação da norma (vigente, revogada…)", norma: LEI, titulo: "Lei nº 12.305", texto: "Acho que esta lei foi revogada.", link: null, situacao: "recebido", resposta: "", criado_em: "2026-12-11T12:00:00Z", nome: null, cidade: null, uf: null });
    await entrar(p, "biblioteca"); assert.match(await p.textContent('#v-biblioteca .abas a[href="#administracao"]'), /2 para responder/); await p.click('#v-biblioteca .abas a[href="#administracao"]'); await vista(p, "administracao"); await p.waitForSelector("#m-lista textarea"); await foto("administracao"); assert.match((await p.locator("#v-administracao .abas a").allTextContents()).join("|"), /^Meus dados\|Biblioteca\|Contribuições\|Administração/); assert.equal(await p.inputValue("#m-situacao"), "");
    const texto = await p.textContent("#v-administracao"); assert.match(texto, /Rafael <u>Nogueira<\/u>, de Gurupi, Tocantins/); assert.match(texto, /Conta excluída/); assert.match(texto, /Outros ou não informado/); assert.ok(!conta.some(x => /administracao/.test(x.p)));
    await p.locator('[data-para="recusado"]').first().click(); assert.match(await p.textContent("#m-e-1"), /Explique o motivo/); assert.equal(s.envios[0].situacao, "recebido");
    await p.fill("#m-r-1", "Vou conferir a fonte"); await p.locator('[data-para="analise"][data-id="1"]').click(); await recado(p, "Em análise"); assert.deepEqual([s.envios[0].situacao, s.envios[0].resposta], ["analise", ""]); assert.equal(await p.inputValue("#m-r-1"), "Vou conferir a fonte");
    await p.fill("#m-r-1", "Termo claro. Obrigado!"); await p.locator('[data-para="aceito"][data-id="1"]').click(); await recado(p, "entra no glossário"); assert.deepEqual([s.envios[0].situacao, s.envios[0].resposta], ["aceito", "Termo claro. Obrigado!"]); assert.equal(await p.locator("#m-lista textarea").count(), 1); assert.equal(await p.locator("#m-lista > li").count(), 2); assert.match(await p.textContent('#v-administracao .abas b'), /1/);
    await p.click("#recado button"); await recado(p, "desfeita"); assert.equal(s.envios[0].situacao, "analise"); assert.equal(await p.inputValue("#m-r-1"), "Termo claro. Obrigado!"); await p.locator('[data-para="aceito"][data-id="1"]').click(); await recado(p, "entra no glossário");
    await p.selectOption("#m-situacao", "aceito"); await p.waitForSelector("#m-lista .resposta"); await p.click('[data-para="analise"][data-id="1"]'); await recado(p, "Em análise"); assert.equal(s.envios[0].resposta, ""); assert.match(await p.textContent("#m-lista"), /Nenhuma contribuição/);
    await p.click('#v-administracao .abas a[href="#dados"]'); await vista(p, "dados"); assert.ok(await p.isHidden("#zona-excluir")); await p.click('#v-dados [data-conta="sair"]'); await vista(p, "entrar"); assert.equal(await p.locator("#administracao").count(), 0); assert.deepEqual(erros, []); await c.close();
  }),
  passo("desistir não deixa nada guardado: no Google e no primeiro acesso", async () => {
    const { c, p, s, erros } = await abrir(); s.negar = true; await p.goto(BASE + "?conta=teste#entrar"); await p.click(".google"); await recado(p, "Você não entrou"); await vista(p, "entrar"); assert.equal(p.url(), BASE + "#entrar");
    s.negar = false; await p.click(".google"); await vista(p, "boas-vindas"); await p.click(".marca"); await p.waitForSelector("#g-esfera a"); await p.click("#ir-conta"); await vista(p, "boas-vindas"); await p.click('[data-conta="desistir"]'); await vista(p, "entrar"); await recado(p, "Nada foi guardado"); assert.equal(s.usuario, false); assert.equal(await p.evaluate(() => localStorage.getItem("a-cervo-conta")), null);
    // Um código que não nasceu nesta aba não abre conta nenhuma.
    const n = s.pedidos.length; await p.goto(BASE + "?code=de-outra-pessoa#entrar"); await vista(p, "entrar"); assert.equal(s.pedidos.length, n); assert.deepEqual(erros, []); await c.close();
  }),
  passo("sessão: renova quando vence, encerra quando não dá e acompanha a outra aba", async () => {
    const { c, p, s, erros } = await comConta(); await entrar(p, "biblioteca"); s.fichas.clear(); // a ficha deixou de valer no serviço
    await p.click('.ferramentas [data-conta="documento"]'); await p.fill("#d-titulo", "Depois de renovar"); await p.click("#janela [type=submit]"); await recado(p, "Documento adicionado"); assert.equal(s.itens.length, 1);
    await p.evaluate(() => { const x = JSON.parse(localStorage.getItem("a-cervo-conta")); x.ate = 1; localStorage.setItem("a-cervo-conta", JSON.stringify(x)); }); const antes = s.renovar; await p.reload(); await vista(p, "biblioteca"); await p.waitForSelector("#b-lista li"); assert.notEqual(s.renovar, antes);
    const q = await c.newPage(); await q.goto(BASE + "#biblioteca"); await vista(q, "biblioteca"); await q.click('#v-biblioteca [data-conta="sair"]'); await vista(q, "entrar"); await vista(p, "entrar"); assert.ok(!await p.evaluate(() => document.querySelector("#ir-conta").textContent.trim()));
    await q.click(".google"); await vista(q, "biblioteca"); await vista(p, "biblioteca"); await q.close();
    s.fichas.clear(); s.renovar = "outra"; await p.click('.ferramentas [data-conta="documento"]'); await p.fill("#d-titulo", "Texto que não pode sumir"); await p.click("#janela [type=submit]"); await p.waitForFunction(() => /venceu/.test(document.querySelector("#janela .falha")?.textContent)); assert.equal(await p.inputValue("#d-titulo"), "Texto que não pode sumir"); await p.click('#janela [data-conta="fechar"]'); await vista(p, "entrar"); assert.deepEqual(erros, []); await c.close();
  }),
  passo("serviço parado: a consulta continua, e a conta avisa e volta", async () => {
    const { c, p, s, erros } = await comConta(); await entrar(p, "biblioteca"); s.parado = true; await p.goto(BASE + "?x=1#biblioteca"); await p.waitForSelector("#sem-servico:not([hidden])"); assert.ok(await p.isHidden("#entrada")); await p.click('[data-conta="repetir"]'); await recado(p, "não respondeu");
    await p.goto(BASE + "?q=outorga#buscar"); await p.waitForSelector("#resultados li"); await p.locator("#resultados .estrela").first().click(); await recado(p, "não respondeu"); assert.equal(await p.locator("#resultados .estrela").first().getAttribute("aria-pressed"), "false"); assert.equal(await p.evaluate(() => localStorage.getItem("favoritos")), null);
    s.parado = false; await p.evaluate(() => { location.hash = "biblioteca"; }); await p.waitForSelector("#sem-servico:not([hidden])"); await p.click('[data-conta="repetir"]'); await vista(p, "biblioteca");
    s.itens = Array.from({ length: 500 }, (_, i) => ({ id: i + 1, norma: null, tipo: "outro", titulo: "Item " + i, link: null, nota: "", criado_em: "2026-12-10T12:00:00Z" })); await p.reload(); await p.waitForSelector("#b-lista li"); await p.click('.ferramentas [data-conta="documento"]'); await p.fill("#d-titulo", "O 501º"); await p.click("#janela [type=submit]"); await p.waitForFunction(() => /500 itens/.test(document.querySelector("#janela .falha").textContent)); assert.deepEqual(erros, []); await c.close();
  }),
  passo("depois de aberta a todos, o ícone aparece sem o endereço de teste", async () => {
    const { c, p, s, erros } = await abrir({}, { aberta: true }); await p.goto(BASE); await p.waitForSelector("#g-esfera a"); assert.ok(await p.isVisible("#ir-conta")); assert.match(await p.textContent("#rodape-medicao"), /Saiba mais \| Aviso de privacidade$/); assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector("#ver-medicao")).backgroundColor), "rgba(0, 0, 0, 0)"); await p.click('#rodape-privacidade a'); await vista(p, "privacidade"); assert.equal(await p.title(), "Aviso de privacidade | a-Cervo"); for (const v of ["glossario", "documentos", "favoritos", "entrar"]) { await p.evaluate(v => { location.hash = v; }, v); await vista(p, v); } assert.deepEqual(s.pedidos, []);
    await p.click("#ir-favoritos"); await vista(p, "favoritos"); assert.ok(await p.isVisible("#convite-conta")); await p.click("#convite-conta a"); await vista(p, "entrar"); await p.goto(BASE + "#entrar"); await vista(p, "entrar"); await p.click(".google"); await vista(p, "boas-vindas"); await p.fill("#c-nome", "Marina Duarte"); await p.check("#c-aceite"); await p.click("#criar-conta [type=submit]"); await vista(p, "biblioteca"); assert.deepEqual(erros, []); await c.close();
  }),
  // Aparência: nada sai da tela, contraste, área de toque, nomes e menu em uma linha, em cinco larguras.
  ...[320, 360, 820, 960, 1280].map(largura => passo(`telas em ${largura}px: cabem, com contraste, nomes e área de toque`, async () => {
    const { c, p, s, erros, foto } = await comConta({ viewport: { width: largura, height: 800 } }); s.admin = true; s.envios.push({ id: 1, classe: "erro", tipo: "Link não abre ou leva a outro texto", norma: LEI, titulo: "Lei nº 12.305", texto: "comprido".repeat(30), link: "https://exemplo.br", situacao: "recebido", resposta: "", criado_em: "2026-12-10T12:00:00Z" }, ...["analise", "aceito", "recusado"].map((x, i) => ({ id: 2 + i, classe: "termo", tipo: null, norma: null, titulo: "Termo", texto: "Texto da definição", link: null, situacao: x, resposta: i ? "Resposta" : "", criado_em: "2026-12-10T12:00:00Z" })));
    s.itens.push({ id: 1, norma: LEI, tipo: null, titulo: null, link: null, nota: "Nota".repeat(60), criado_em: "2026-12-10T12:00:00Z" }, { id: 2, norma: null, tipo: "artigo", titulo: "Título" + "comprido".repeat(18), link: "https://exemplo.br/a", nota: "", criado_em: "2026-12-10T12:00:00Z" });
    const conferir = async nome => {
      const r = await p.evaluate(() => {
        const ver = el => el.offsetParent && el.getClientRects().length, cor = s => { const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); x.fillStyle = s; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
        const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, fundo = el => { for (; el; el = el.parentElement) { const c = cor(getComputedStyle(el).backgroundColor); if (c[3] === 255) return c; } return [255, 255, 255]; };
        const contraste = [], alvos = [], nomes = [], caixa = el => el.getBoundingClientRect(), ids = [...document.querySelectorAll("[id]")].map(x => x.id), menu = [...document.querySelectorAll("#navegacao a")].filter(ver).map(caixa), pessoa = caixa(document.querySelector("#ir-conta")), estrela = caixa(document.querySelector("#ir-favoritos")), ajuda = caixa(document.querySelector("#ir-ajuda"));
        for (const el of document.querySelectorAll("main section:not([hidden]) *, #janela *, .topo *")) { if (!ver(el) || el.closest("svg,.so-leitor")) continue;
          if ([...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) { const a = lum(cor(getComputedStyle(el).color).slice(0, 3)), d = lum(fundo(el).slice(0, 3)), k = (Math.max(a, d) + .05) / (Math.min(a, d) + .05); if (k < 4.5) contraste.push(el.textContent.slice(0, 30) + k.toFixed(2)); }
          if (el.matches("button,select,input:not([type=checkbox])") && caixa(el).height < 43.5) alvos.push(el.outerHTML.slice(0, 90));
          if (el.matches("a,button,input,select,textarea") && !(el.labels?.length || el.getAttribute("aria-label") || el.textContent.trim())) nomes.push(el.outerHTML.slice(0, 90)); }
        return { sobra: document.documentElement.scrollWidth - innerWidth, contraste, alvos, nomes, repetidos: ids.filter((x, i) => ids.indexOf(x) !== i), icone: [estrela.left - ajuda.right, pessoa.left - estrela.right, document.documentElement.clientWidth - pessoa.right].map(Math.round).join(), menu: !menu.length || new Set(menu.map(x => Math.round(x.top))).size === 1 && (menu.at(-1).right <= ajuda.left || menu[0].top >= ajuda.bottom - 1) && menu.at(-1).right <= innerWidth };
      });
      assert.deepEqual(r, { sobra: 0, contraste: [], alvos: [], nomes: [], repetidos: [], icone: "0,0,15", menu: true }, nome); if (largura === 360) await foto("celular-" + nome);
    };
    await p.goto(BASE + "?conta=teste#entrar"); await vista(p, "entrar"); await conferir("entrar"); const perfil = s.perfil; s.perfil = null; await p.click(".google"); await vista(p, "boas-vindas"); await conferir("boas-vindas"); s.perfil = perfil; await p.reload();
    await vista(p, "biblioteca"); await p.waitForSelector("#b-lista .sit"); await conferir("biblioteca"); await p.click('.ferramentas [data-conta="documento"]'); await conferir("janela"); await p.keyboard.press("Escape"); await p.waitForFunction(() => document.activeElement.dataset.conta === "documento");
    for (const v of ["dados", "contribuicoes", "administracao", "privacidade"]) { await p.evaluate(v => { location.hash = v; }, v); await vista(p, v); if (v === "contribuicoes") { await p.waitForSelector("#k-lista .estado"); await p.click('[data-conta="termo"]'); await conferir("janela-termo"); await p.keyboard.press("Escape"); await p.click("#v-contribuicoes [data-reportar]"); assert.ok(await p.evaluate(() => document.querySelector("#reportar").getBoundingClientRect().right <= innerWidth)); await p.keyboard.press("Escape"); } if (v === "administracao") { await p.waitForSelector("#m-lista textarea"); await conferir("administracao-aberta"); await p.selectOption("#m-situacao", "recusado"); await p.waitForSelector("#m-lista .resposta"); } await conferir(v); } assert.deepEqual(erros, []); await c.close();
  })),
  ]);
  await b.close();
  console.log(falhas.length ? `\n${falhas.length} falha(s)` : "\nTudo certo"); process.exit(falhas.length ? 1 : 0);
})();
