// Percorre o site em um navegador de verdade, no celular e no computador.
// Uso: node testes/navegador.cjs   (precisa do pacote playwright)
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert/strict");
const SITE = path.join(__dirname, "..", "site");
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
// Publicado em subpasta, como no GitHub Pages: caminhos absolutos quebrariam.
const servidor = http.createServer((q, r) => {
  const nome = decodeURIComponent(q.url.split("?")[0]).replace(/^\/acervo\//, "") || "index.html", arq = path.join(SITE, nome);
  if (!q.url.startsWith("/acervo/") || !arq.startsWith(SITE) || !fs.existsSync(arq)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": TIPOS[path.extname(arq)] || "text/plain" }); fs.createReadStream(arq).pipe(r);
});
const VISTAS = ["painel", "buscar", "favoritos", "projetos", "norma-lei-12305-2010", "norma-conama-resolucao-302-2002", "estados", "unidades", "especies", "trilha", "disciplinas", "linha", "glossario", "documentos", "tecnicas", "sobre"];
const SO = process.argv[2] && new RegExp(process.argv[2]); // opcional: só os passos cujo nome combina com esta expressão

(async () => {
  await new Promise(ok => servidor.listen(0, ok));
  const base = `http://localhost:${servidor.address().port}/acervo/`, b = await chromium.launch(), falhas = [];
  const passo = async (nome, f) => { if (SO && !SO.test(nome)) return; try { await f(); console.log("ok   ", nome); } catch (x) { falhas.push(nome); console.log("FALHA", nome, "\n     ", String(x.message).split("\n").slice(0, 6).join("\n      ")); } };

  // Fora dos testes da própria ajuda, ela conta como já vista neste acesso.
  const contexto = async op => { const c = await b.newContext(op); await c.addInitScript(() => { try { sessionStorage.setItem("ajuda", "vista"); } catch { /* página de fora */ } }); return c; };

  // As quatro combinações de aparelho e tema não dependem uma da outra: rodam juntas.
  await Promise.all([["celular", { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }], ["computador", { viewport: { width: 1280, height: 800 } }]].flatMap(([aparelho, op]) =>
    ["light", "dark"].map(async tema => {
      const c = await contexto({ ...op, colorScheme: tema, locale: "pt-BR", reducedMotion: "reduce" }), p = await c.newPage(), erros = [];
      p.on("pageerror", e => erros.push(String(e))); p.on("console", m => m.type() === "error" && erros.push(m.text()));
      for (const v of VISTAS) await passo(`${aparelho} ${tema}: ${v}`, async () => {
        await p.goto(base + "#" + v); await p.reload(); await p.waitForFunction(() => document.querySelector("main section:not([hidden]) h1") && !document.querySelector("#v-norma [role=status]"));
        await p.waitForLoadState("networkidle");
        if (v === "buscar") await p.click("#mais-filtros summary"); // recolhidos por padrão: abre para conferir os campos
        const r = await p.evaluate(() => {
          const ver = el => el.offsetParent && el.getClientRects().length;
          const rgb = s => { const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); x.fillStyle = s; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
          const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
          const fundo = el => { for (; el; el = el.parentElement) { const c = rgb(getComputedStyle(el).backgroundColor); if (c[3] === 255) return c; } return [255, 255, 255]; };
          // A área de toque pode ser maior que o botão visível, por um ::after posicionado sobre ele.
          const altura = el => { const d = getComputedStyle(el, "::after"); return Math.max(el.getBoundingClientRect().height, d.content !== "none" && d.position === "absolute" ? parseFloat(d.height) || 0 : 0); };
          const contraste = [], nomes = [], alvos = [], vistos = new Map();
          for (const el of document.querySelectorAll("body *")) {
            if (!ver(el) || el.closest("svg,.so-leitor,.pular")) continue;
            if ([...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) {
              const s = getComputedStyle(el), k = s.color + fundo(el);
              if (!vistos.has(k)) { const a = lum(rgb(s.color).slice(0, 3)), d = lum(fundo(el).slice(0, 3)); vistos.set(k, (Math.max(a, d) + .05) / (Math.min(a, d) + .05)); }
              if (vistos.get(k) < 4.5) contraste.push(el.tagName + " " + el.textContent.slice(0, 30) + " " + vistos.get(k).toFixed(2));
            }
            if (el.matches("a,button,input,select,summary") && !el.closest("[aria-hidden]")) {
              if (!(el.labels?.length || el.getAttribute("aria-label") || el.textContent.trim())) nomes.push(el.outerHTML.slice(0, 80));
              if (el.matches("button,select,input:not([type=checkbox]),summary") && altura(el) < 43.5) alvos.push(el.outerHTML.slice(0, 80));
            }
          }
          const ids = [...document.querySelectorAll("[id]")].map(e => e.id), niveis = [...document.querySelectorAll("main h1,main h2,main h3")].filter(ver).map(h => +h.tagName[1]);
          return { sobra: document.documentElement.scrollWidth - innerWidth, contraste: contraste.slice(0, 5), nomes, alvos: alvos.slice(0, 5), repetidos: ids.filter((x, i) => ids.indexOf(x) !== i),
            saltos: niveis.some((n, i) => i && n > niveis[i - 1] + 1), h1: niveis.filter(n => n === 1).length };
        });
        assert.deepEqual(r, { sobra: 0, contraste: [], nomes: [], alvos: [], repetidos: [], saltos: false, h1: 1 });
        assert.deepEqual(erros.splice(0), []);
      });
      await c.close();
    })));

  // Cada tamanho de tela abre a ajuda do zero, como em um primeiro acesso.
  await Promise.all([[1280, 800], [768, 1024], [390, 740], [320, 568]].map(([width, height]) => passo(`ajuda guiada em ${width}x${height}: 12 passos, foco visível e balão ao lado`, async () => {
    const c = await b.newContext({ viewport: { width, height }, locale: "pt-BR" }), p = await c.newPage(), texto = s => p.textContent(s);
    await p.goto(base); await p.waitForSelector("#ajuda[open]"); assert.match(await texto("#ajuda-texto"), /12 passos/); assert.ok(!await p.isVisible("#ajuda-conta")); await p.click("#ajuda-seguir");
    const titulos = [];
    for (let i = 1; i <= 12; i++) {
      assert.equal(await p.locator("#ajuda-conta [aria-hidden]").textContent(), `${i}/12`); titulos.push(await texto("#ajuda-titulo"));
      const r = await p.evaluate(() => { const c = s => document.querySelector(s).getBoundingClientRect(), f = c("#ajuda-foco"), m = c("#ajuda-balao"), h = c(".topo").bottom;
        return { dentro: f.top >= 0 && f.bottom <= innerHeight && f.width > 30 && f.height > 30, balao: m.left >= 0 && m.right <= innerWidth && m.top >= 0 && m.bottom <= innerHeight, separados: m.top >= f.bottom || m.bottom <= f.top, naBarra: f.top < h - 1 }; });
      assert.deepEqual(r, { dentro: true, balao: true, separados: true, naBarra: [3, 4, 12].includes(i) }, `passo ${i} em ${width}x${height}`);
      if (i < 12) await p.click("#ajuda-seguir");
    }
    assert.equal(new Set(titulos).size, 12); assert.ok(!await p.isVisible("#ajuda-sair")); await p.click("#ajuda-seguir"); assert.ok(!await p.isVisible("#ajuda")); assert.equal(await p.evaluate(() => scrollY), 0); await c.close();
  })));
  await passo("ajuda guiada: sair, recomeçar pelo ?, teclado e não mostrar ao entrar", async () => {
    const c = await b.newContext({ viewport: { width: 1280, height: 800 }, locale: "pt-BR" }), p = await c.newPage(), conta = () => p.locator("#ajuda-conta [aria-hidden]").textContent();
    // Quem chega por um link de outra página só recebe o convite ao abrir a inicial.
    await p.goto(base + "#sobre"); await p.waitForSelector("#v-sobre:not([hidden])"); assert.ok(!await p.isVisible("#ajuda")); await p.click(".marca"); await p.waitForSelector("#ajuda[open]");
    await p.click("#ajuda-sair"); await p.reload(); await p.waitForSelector(".segmentos a"); assert.ok(!await p.isVisible("#ajuda"));
    await p.goto(base + "#trilha"); await p.waitForSelector("#lista-trilha li"); await p.click("#ir-ajuda"); await p.waitForSelector("#ajuda[open]"); assert.equal(await conta(), "1/12"); assert.match(p.url(), /#painel$/);
    await p.keyboard.press("Enter"); await p.keyboard.press("ArrowRight"); assert.equal(await conta(), "3/12"); await p.keyboard.press("ArrowLeft"); await p.click("#ajuda-voltar"); assert.equal(await conta(), "1/12");
    await p.keyboard.press("Escape"); assert.ok(!await p.isVisible("#ajuda")); await p.click("#ir-ajuda"); assert.equal(await conta(), "1/12"); await p.click("#ajuda-sair");
    const novo = await c.newPage(); await novo.goto(base); await novo.waitForSelector("#ajuda[open]"); await novo.check("#ajuda-dispensar"); await novo.click("#ajuda-sair");
    const outro = await c.newPage(); await outro.goto(base); await outro.waitForSelector(".segmentos a"); assert.ok(!await outro.isVisible("#ajuda")); await outro.click("#ir-ajuda"); assert.ok(await outro.isVisible("#ajuda")); await c.close();
  });

  const c = await contexto({ viewport: { width: 1280, height: 800 }, locale: "pt-BR", permissions: ["clipboard-read", "clipboard-write"] }), p = await c.newPage();
  const conta = async () => +(await p.textContent("#contagem")).replace(/\D/g, "");
  await passo("painel leva à busca com o mesmo total", async () => {
    await p.goto(base); const l = p.locator("#g-orgao a").first(), n = +(await l.locator("b").textContent()).replace(/\D/g, "");
    await l.click(); await p.waitForSelector("#resultados li"); assert.equal(await conta(), n);
    assert.match(p.url(), /orgao=/); await p.reload(); await p.waitForSelector("#resultados li"); assert.equal(await conta(), n);
  });
  await passo("painel mostra os 5 maiores e recolhe o resto, com as sobras no fim", async () => {
    await p.goto(base); await p.waitForSelector("#g-temas a");
    for (const g of ["#g-tipo", "#g-orgao", "#g-temas"]) {
      assert.equal(await p.locator(`${g} > .linhas a`).count(), 5); assert.ok(!await p.isVisible(`${g} details a`)); assert.ok(!/Outros/.test(await p.textContent(`${g} > .linhas`)));
      const total = await p.locator(`${g} details a`).count(); assert.equal(await p.textContent(`${g} summary`), `Ver os outros ${total}`);
      await p.click(`${g} summary`); assert.ok(await p.isVisible(`${g} details a >> nth=0`));
    }
    const antes = p.locator("#g-decada a").first(), n = (await antes.getAttribute("aria-label")).match(/Antes de 1930: (\d+)/)[1]; await antes.click(); await p.waitForSelector("#resultados li"); assert.equal(await p.locator("#resultados li").count(), +n);
  });
  await passo("atos administrativos ficam ocultos e aparecem com o filtro", async () => {
    await p.goto(base + "#buscar"); await p.reload(); await p.goto(base + "?x=1#buscar"); await p.waitForSelector("#resultados li"); const antes = await conta();
    assert.ok(await p.isHidden("#f-admin")); await p.click("#mais-filtros summary"); await p.check("#f-admin"); await p.waitForFunction(a => +document.querySelector("#contagem").textContent.replace(/\D/g, "") > a, antes);
    const r = JSON.parse(fs.readFileSync(path.join(SITE, "dados/resumo.json"))); assert.equal(antes, r.publicas.total); assert.equal(await conta(), r.todas.total);
  });
  await passo("só teclado: pular, buscar, abrir, citar e fechar", async () => {
    await p.goto(base + "?y=1"); await p.waitForSelector("#g-tipo a"); await p.keyboard.press("Tab");
    assert.equal(await p.evaluate(() => document.activeElement.className), "pular"); await p.keyboard.press("Enter");
    assert.ok(await p.isVisible("#v-painel")); await p.focus("#q-rapida"); await p.keyboard.type("12305"); await p.keyboard.press("Enter");
    await p.waitForSelector("#resultados li"); await p.focus("#resultados a"); await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.activeElement.textContent.startsWith("Lei nº 12.305"));
    await p.focus("#v-norma [data-citar]"); await p.keyboard.press("Enter"); assert.ok(await p.isVisible("#citar"));
    await p.focus("#copiar-ref"); await p.keyboard.press("Enter"); await p.waitForFunction(() => document.querySelector("#copiado").textContent === "Copiado.");
    assert.match(await p.evaluate(() => navigator.clipboard.readText()), /^BRASIL\. Lei nº 12\.305/);
    await p.keyboard.press("Escape"); assert.ok(!(await p.isVisible("#citar"))); assert.ok(await p.evaluate(() => document.activeElement.hasAttribute("data-citar")));
    await p.goBack(); await p.waitForSelector("#v-buscar:not([hidden])"); assert.equal(await p.inputValue("#q"), "12305");
  });
  await passo("mostrar mais, ordenar e baixar planilha", async () => {
    await p.goto(base + "?tema=residuos#buscar"); await p.waitForSelector("#resultados li"); await p.click("#mais"); assert.equal(await p.locator("#resultados>li").count(), 40);
    await p.selectOption("#ordem", "antigas"); await p.waitForFunction(() => document.querySelectorAll("#resultados>li").length === 20);
    const [d] = await Promise.all([p.waitForEvent("download"), p.click("#csv")]); assert.equal(fs.readFileSync(await d.path(), "utf8").split("\r\n").length, await conta() + 1);
  });
  await passo("trilha lembra o que foi estudado", async () => { await p.goto(base + "#trilha"); await p.locator("[data-lida]").first().check(); await p.reload(); await p.waitForSelector("[data-lida]"); assert.match(await p.textContent("#progresso"), /marcou 1 de/); });
  await passo("trilha abre um módulo por vez, começando pelo primeiro", async () => {
    const abertos = () => p.$$eval(".modulo", ms => ms.flatMap((m, i) => m.open ? [i] : []));
    await p.goto(base + "#painel"); await p.goto(base + "#trilha"); await p.reload(); await p.waitForSelector(".modulo"); assert.deepEqual(await abertos(), [0]);
    await p.locator(".modulo summary").nth(1).click(); assert.deepEqual(await abertos(), [1]); assert.ok((await p.locator(".modulo summary").nth(1).boundingBox()).y >= 60);
    await p.locator(".modulo summary").nth(4).focus(); await p.keyboard.press("Enter"); assert.deepEqual(await abertos(), [4]);
    await p.locator(".modulo[open] h3 a").first().click(); await p.waitForSelector("#v-norma h1"); await p.goBack(); await p.waitForSelector(".modulo"); assert.deepEqual(await abertos(), [4]);
    await p.locator(".modulo summary").nth(4).click(); assert.deepEqual(await abertos(), []);
    await p.click(".marca"); await p.click('#navegacao a[href="#trilha"]'); await p.waitForFunction(() => document.querySelector(".modulo")?.open); assert.deepEqual(await abertos(), [0]);
  });
  await passo("documentos: mundo e Brasil, do mais antigo ao mais recente, com o decreto que promulga", async () => {
    await p.goto(base + "#documentos"); await p.waitForSelector("#lista-documentos li");
    assert.deepEqual(await p.$$eval("#lista-documentos h2", hs => hs.map(h => h.firstChild.textContent.trim())), ["No mundo", "No Brasil"]);
    for (const anos of await p.$$eval("#lista-documentos ol", ls => ls.map(l => [...l.querySelectorAll("li>b")].map(b => +b.textContent)))) assert.deepEqual(anos, [...anos].sort((a, b) => a - b));
    assert.match(await p.locator("#lista-documentos li", { hasText: "Declaração de Tbilisi" }).textContent(), /1977.*sem força de lei/s);
    const clima = p.locator("#lista-documentos details", { hasText: "Protocolo de Montreal" }).first(); await clima.locator("summary").click();
    await clima.locator("li", { hasText: "Acordo de Paris" }).first().locator('a[href="#norma-decreto-9073-2017"]').click(); await p.waitForSelector("#v-norma h1");
    await p.goBack(); await p.waitForSelector("#v-documentos:not([hidden])"); assert.ok(await clima.evaluate(d => d.open)); assert.ok(await p.evaluate(() => scrollY) > 300);
    const brasil = p.locator("#lista-documentos section").nth(1); for (const x of ["PPCaatinga", "PPPantanal", "PPMata Atlântica", "PPPampa"]) assert.match(await brasil.locator("li", { hasText: x }).first().locator("a").getAttribute("href"), /^https:\/\/dados\.mma\.gov\.br\/.*\.pdf$/);
    const zee = p.locator("#lista-documentos details", { hasText: "Zoneamento ecológico-econômico" }).first(); await zee.locator("summary").first().click(); await zee.locator(".zoneamentos summary").click(); assert.equal(await zee.locator(".zoneamentos li").count(), 44);
    await zee.locator('a[href="#norma-ac--lei-estadual-1904-2007"]').click(); await p.waitForFunction(() => /1\.904/.test(document.querySelector("#v-norma h1")?.textContent)); await p.goBack(); await p.waitForSelector("#v-documentos:not([hidden])"); assert.ok(await zee.locator(".zoneamentos").evaluate(d => d.open)); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  });
  await passo("reportar erro: na norma, no cartão e no aviso geral, com mensagem pronta", async () => {
    const corpo = async () => decodeURIComponent(await p.getAttribute("#enviar-reporte", "href"));
    await p.goto(base + "#norma-lei-6938-1981"); await p.waitForSelector("#v-norma h1"); assert.match((await p.textContent("#v-norma .quadro .convite")).trim(), /\.$/); await p.click("#v-norma .quadro [data-reportar]");
    assert.match(await p.textContent("#alvo-reporte"), /6\.938/); assert.deepEqual(await p.$$eval("#r-tipo option:not([disabled])", os => os.length), 5);
    await p.fill("#r-texto", "Foi revogada & alterada <b>?"); await p.fill("#r-link", "https://www.planalto.gov.br/x?a=1&b=2");
    assert.match(await corpo(), /^mailto:gilvan\.pereira@uft\.edu\.br\?subject=Erro no a-Cervo: Lei nº 6\.938[^]*Problema: Situação da norma[^]*Código no a-Cervo: lei-6938-1981[^]*Foi revogada & alterada <b>\?[^]*a=1&b=2$/);
    await p.click("#fechar-reporte"); assert.ok(!await p.isVisible("#reportar"));
    await p.goto(base + "?q=12305#buscar"); await p.waitForSelector("#resultados li"); await p.click("#resultados li:first-child [data-reportar]"); assert.equal(await p.inputValue("#r-texto"), ""); assert.match(await p.textContent("#alvo-reporte"), /12\.305/); await p.keyboard.press("Escape");
    assert.match(await p.textContent("footer"), /©2026!\s*Reportar erro\s*Idealizado.*Contato:.*Dados atualizados em: .*\d{4}\.\s*Esta plataforma/s); await p.click("footer [data-reportar]"); assert.ok(await p.isHidden("#alvo-reporte")); assert.equal(await p.inputValue("#r-tipo"), "Falta uma norma"); assert.ok(!(await corpo()).includes("Código no a-Cervo"));
    const c = await p.locator("#reportar").boundingBox(); assert.ok(c.x >= 0 && c.x + c.width <= p.viewportSize().width); await p.keyboard.press("Escape");
  });
  await passo("glossário filtra sem acento", async () => { await p.goto(base + "#glossario"); await p.waitForSelector("#termos dt"); await p.fill("#q-glossario", "bacia hidrografica"); assert.ok(await p.locator("#termos dt").count() < 12); assert.ok(await p.locator("#termos dt").count() > 0); });
  await passo("termo ausente pode ser adicionado, sugerido e removido", async () => {
    await p.goto(base + "#glossario"); await p.waitForSelector("#termos dt"); await p.fill("#q-glossario", "outorga"); assert.ok(await p.locator("#oferta-termo").isHidden());
    await p.fill("#q-glossario", "aquífero <b>"); await p.click("#abrir-termo"); assert.equal(await p.inputValue("#t-nome"), "aquífero <b>");
    await p.click("#form-termo [type=submit]"); assert.ok(await p.locator("#erro-nome").textContent()); assert.ok(await p.locator("#erro-definicao").textContent());
    await p.fill("#t-nome", "aquífero"); await p.fill("#t-definicao", "camada do subsolo que guarda água & pode abastecer poços"); await p.selectOption("#t-norma", "lei-9433-1997"); await p.click("#form-termo [type=submit]");
    assert.equal(await p.locator("#termos dt", { hasText: "Aquífero" }).count(), 1); assert.match(await p.locator("#termos .seu a").getAttribute("href"), /^mailto:gilvan\.pereira@uft\.edu\.br\?subject=.*Aqu%C3%ADfero.*po%C3%A7os\./);
    await p.reload(); await p.waitForSelector("#termos dt"); await p.fill("#q-glossario", "aquifero"); assert.equal(await p.locator("#termos .seu").count(), 1); assert.ok(await p.locator("#oferta-termo").isHidden());
    await p.click("[data-remover-termo]"); assert.equal(await p.locator("#termos .seu").count(), 0); assert.ok(await p.locator("#oferta-termo").isVisible());
  });
  await passo("balão do gráfico explica cada situação", async () => {
    await p.goto(base); await p.waitForSelector(".segmentos a"); await p.hover(".segmentos a:nth-child(2)"); assert.match(await p.textContent("#dica"), /Não consta revogação expressa[^]*Confirme antes de usar/);
    for (const i of [1, 5]) { await p.focus(`.legenda li:nth-child(${i}) a`); assert.ok(await p.isVisible("#dica")); const c = await p.locator("#dica").boundingBox(); assert.ok(c.x >= 0 && c.x + c.width <= p.viewportSize().width); }
  });
  await passo("busca avançada na primeira página leva aos resultados filtrados", async () => {
    await p.goto(base); await p.waitForFunction(() => document.querySelector("#a-tema").options.length > 5); assert.ok(!await p.isVisible("#a-esfera"));
    await p.click("#avancada summary"); await p.selectOption("#a-esfera", "estadual"); await p.selectOption("#a-tema", "agua"); await p.click("#avancada button");
    await p.waitForSelector("#resultados li"); assert.equal(await p.inputValue("#f-esfera"), "estadual"); assert.equal(await p.inputValue("#f-tema"), "agua");
    assert.match(p.url(), /esfera=estadual.*tema=agua.*#buscar$/); assert.ok(await p.isVisible("#q"));
    await p.goBack(); await p.click("#avancada summary"); await p.fill("#q-rapida", "12305"); await p.press("#q-rapida", "Enter"); await p.waitForSelector("#resultados li"); assert.equal(await p.inputValue("#f-esfera"), "");
  });
  await passo("projetos: filtros, links de participação e endereço próprio", async () => {
    await p.goto(base + "#projetos"); await p.waitForSelector("#lista-projetos li"); const n = async () => +(await p.textContent("#n-projetos")).replace(/\D/g, ""), todos = await n();
    await p.click("#mais-filtros-projetos summary"); await p.selectOption("#p-casa", "senado"); const senado = await n(); assert.ok(senado > 0 && senado < todos);
    assert.match(await p.locator("#lista-projetos a.realce").first().getAttribute("href"), /^https:\/\/www12\.senado\.leg\.br\/ecidadania\/visualizacaomateria\?id=\d+$/);
    await p.reload(); await p.waitForSelector("#lista-projetos li"); assert.equal(await n(), senado);
    await p.fill("#pq", "zzzzqq"); await p.waitForSelector("text=Nenhum projeto encontrado"); if (!await p.isVisible("#p-limpar")) await p.click("#mais-filtros-projetos summary"); await p.click("#p-limpar"); assert.equal(await n(), todos);
    await p.click("#mais-projetos"); assert.equal(await p.locator("#lista-projetos > li").count(), 40);
  });
  await passo("estrela diz Favoritar e, quando marcada, Favoritado", async () => {
    await p.goto(base + "?q=residuos#buscar"); await p.waitForSelector("#resultados li"); const s = p.locator("#resultados .estrela").first(), rotulos = async () => [await s.getAttribute("title"), (await s.getAttribute("aria-label")).split(":")[0]];
    assert.deepEqual(await rotulos(), ["Favoritar", "Favoritar"]); await s.click(); assert.deepEqual(await rotulos(), ["Favoritado", "Favoritado"]); await p.reload(); await p.waitForSelector("#resultados li"); assert.deepEqual(await rotulos(), ["Favoritado", "Favoritado"]);
    await p.locator("#resultados h2 a, #resultados h3 a").first().click(); const b = p.locator("#v-norma .estrela"); await b.waitFor(); assert.equal((await b.innerText()).trim(), "Favoritado"); await b.click(); assert.equal((await b.innerText()).trim(), "Favoritar");
  });
  await passo("favoritos: guardar, desfazer, voltar e levar por link", async () => {
    await p.goto(base + "?q=residuos#buscar"); await p.waitForSelector("#resultados li"); const estrelas = p.locator("#resultados .estrela");
    await estrelas.nth(0).click(); await estrelas.nth(1).click(); assert.equal(await estrelas.nth(0).getAttribute("aria-pressed"), "true"); assert.match(await p.getAttribute("#ir-favoritos", "aria-label"), /2/);
    await p.goto(base + "#favoritos"); await p.reload(); await p.waitForSelector("#lista-favoritos .estrela"); assert.equal(await p.locator("#lista-favoritos > li").count(), 2);
    await p.click("#copiar-lista"); await p.waitForSelector("text=Link copiado"); const link = await p.evaluate(() => navigator.clipboard.readText());
    await p.locator("#lista-favoritos h2 a").first().click(); await p.waitForSelector("#v-norma .estrela[aria-pressed=true]"); await p.click("#v-norma a.realce"); await p.waitForSelector("#lista-favoritos .estrela");
    await p.locator("#lista-favoritos .estrela").first().click(); assert.match(await p.getAttribute("#ir-favoritos", "aria-label"), /1/); assert.equal(await p.locator("#lista-favoritos > li").count(), 2);
    await p.locator("#lista-favoritos .estrela").first().click(); assert.match(await p.getAttribute("#ir-favoritos", "aria-label"), /2/);
    const outro = await contexto({ viewport: { width: 360, height: 740 } }), q = await outro.newPage(); await q.goto(link.replace("#", ",%3Cimg%20src=x%3E,inexistente#")); await q.waitForSelector("#receber:not([hidden])");
    assert.match(await q.textContent("#t-receber"), /traz 2 normas/); await q.click("#aceitar-lista"); await q.waitForFunction(() => document.querySelectorAll("#lista-favoritos .estrela").length === 2); assert.ok(!q.url().includes("?"));
    assert.ok(!await q.isVisible("#receber")); await outro.close(); await p.evaluate(() => localStorage.removeItem("favoritos"));
  });
  await passo("topo: ajuda e favoritos nesta ordem, a 25px da borda, balões à esquerda do mouse e sem encostar no menu", async () => {
    for (const largura of [320, 360, 760, 761, 768, 900, 959, 960, 1024, 1160, 1280, 1920]) {
      await p.setViewportSize({ width: largura, height: 800 }); await p.goto(base + "#trilha"); await p.waitForSelector("#lista-trilha li");
      const r = await p.evaluate(() => { const c = s => document.querySelector(s).getBoundingClientRect(), e = c("#ir-favoritos"), j = c("#ir-ajuda"), m = c("#menu").width ? c("#menu") : c("#navegacao");
        return { margem: document.documentElement.clientWidth - c("#ir-favoritos svg").right, ordem: j.right <= e.left && e.top === j.top, encosta: m.right > j.left && m.top < j.bottom, menuCaiu: (innerWidth < 761 || innerWidth > 959) && m.top > c(".marca").bottom - 10, topo: c(".marca").top >= 50 && c(".marca").top < 60, sobra: document.documentElement.scrollWidth - innerWidth }; });
      assert.deepEqual(r, { margem: 25, ordem: true, encosta: false, menuCaiu: false, topo: true, sobra: 0 }, "largura " + largura);
    }
    await p.setViewportSize({ width: 1280, height: 800 }); await p.evaluate(() => scrollTo(0, 600));
    assert.equal(await p.evaluate(() => Math.round(document.querySelector(".topo").getBoundingClientRect().bottom)), 60); await p.hover("#ir-favoritos"); assert.equal(await p.textContent("#dica"), "Favoritos"); assert.notEqual(await p.evaluate(() => getComputedStyle(document.querySelector("#dica")).backgroundColor), await p.evaluate(() => getComputedStyle(document.querySelector(".topo")).backgroundColor)); assert.ok(await p.isVisible("#dica"));
    assert.ok(await p.evaluate(() => { const d = document.querySelector("#dica").getBoundingClientRect(), i = document.querySelector("#ir-favoritos").getBoundingClientRect(); return Math.abs(d.right - ((i.left + i.right) / 2 - 14)) < 1 && d.top >= i.bottom - 4 && d.top < i.bottom + 10 && d.height < 45; }));
    const antes = await p.locator("#dica").boundingBox(), i = await p.locator("#ir-favoritos").boundingBox(); await p.mouse.move(i.x + i.width / 2 - 8, i.y + 4); const depois = await p.locator("#dica").boundingBox(); assert.equal(Math.round(antes.x - depois.x), 8); assert.ok(depois.y >= i.y + i.height - 4);
    await p.focus("#ir-ajuda"); const d = await p.locator("#dica").boundingBox(), j = await p.locator("#ir-ajuda").boundingBox(); assert.ok(Math.abs(d.x + d.width - j.x - j.width) < 1 && d.y >= j.y + j.height);
    await p.click("#ir-favoritos"); await p.waitForSelector("#v-favoritos:not([hidden])"); assert.equal(await p.getAttribute("#ir-favoritos", "aria-current"), "page");
  });
  await passo("unidades de conservação: atalho, busca, filtros, norma e volta", async () => {
    const c = await contexto({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" }), q = await c.newPage(), conta = async () => +(await q.textContent("#u-contagem")).replace(/\D/g, "");
    const tem = n => q.waitForFunction(n => document.querySelector("#u-contagem").textContent.replace(/\D/g, "") === String(n), n);
    await q.goto(base); await q.click('#g-natureza a[href="#unidades"]'); await q.waitForSelector("#u-lista li");
    const total = await conta(); assert.ok(total > 3400); assert.equal(await q.locator("#u-lista li").count(), 20); assert.equal(await q.locator("#u-filtros").getAttribute("open"), null);
    await q.click("#u-mais"); assert.equal(await q.locator("#u-lista li").count(), 40);
    await q.click('#v-unidades a[href="?u-uf=TO#unidades"]'); await q.waitForFunction(t => +document.querySelector("#u-contagem").textContent.replace(/\D/g, "") < t, total);
    const to = await conta(); assert.ok(to >= 30 && to < 100); assert.match(await q.textContent("#u-ativos"), /1 em uso/); assert.match(await q.textContent("#u-lista li"), /Tocantins/);
    await q.fill("#u-q", "jalapao parque"); await tem(1); assert.match(await q.textContent("#u-lista h2"), /Parque Estadual do Jalapão/);
    await q.click('#u-lista a[href="#norma-to-lei-1203-2001"]'); await q.waitForSelector("#v-norma h1"); assert.match(await q.textContent("#v-norma h1"), /1\.203/);
    await q.click("text=Ver a unidade"); await q.waitForSelector("#u-norma:not([hidden])"); await tem(1); assert.equal(await q.inputValue("#u-q"), "");
    await q.goBack(); await q.waitForSelector("#v-norma h1"); await q.goBack(); await q.waitForSelector("#u-lista li"); assert.equal(await q.inputValue("#u-q"), "jalapao parque"); await tem(1);
    await q.click("#u-filtros summary"); await q.click("#u-limpar"); await tem(total); assert.equal(new URL(q.url()).search, "");
    await q.selectOption("#u-categoria", "Reserva de Fauna"); await q.waitForFunction(t => +document.querySelector("#u-contagem").textContent.replace(/\D/g, "") < t, total);
    const [arq] = await Promise.all([q.waitForEvent("download"), q.click("#u-csv")]); assert.equal(arq.suggestedFilename(), "a-cervo-unidades.csv"); assert.equal(fs.readFileSync(await arq.path(), "utf8").split("\r\n").length, await conta() + 1);
    await q.goto(base + "?u-uf=AL#unidades"); await q.waitForSelector('#u-lista a[href^="https://cnuc-backend.mma.gov.br/api/v1/anexo/atolegal/"]'); assert.match(await q.textContent("#u-lista"), /cópia guardada no cadastro nacional/);
    await q.goto(base + "?u-q=davinopolis&u-uf=GO#unidades"); await q.waitForSelector('#u-lista a[href^="https://acessoainformacao.davinopolis.go.gov.br/"]'); assert.match(await q.textContent("#u-lista"), /portal oficial do município/);
    await q.goto(base + "?u-uf=XX&u-norma=nada#unidades"); await q.waitForFunction(() => /Nenhuma/.test(document.querySelector("#u-contagem").textContent)); assert.equal(await q.inputValue("#u-uf"), "");
    await q.click("#voltar-unidades a"); await q.waitForSelector("#v-painel:not([hidden])"); await c.close();
  });
  await passo("espécies ameaçadas: nome popular, filtros, portaria e volta", async () => {
    const c = await contexto({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" }), q = await c.newPage(), numero = () => q.textContent("#s-contagem").then(t => +t.replace(/\D/g, ""));
    await q.goto(base); await q.click('#g-natureza a[href="#especies"]'); await q.waitForSelector("#s-lista li"); const total = await numero(); assert.ok(total > 4500);
    await q.fill("#s-q", "onca pintada"); await q.waitForFunction(() => /^1 espécie /.test(document.querySelector("#s-contagem").textContent));
    assert.match(await q.textContent("#s-lista li"), /Panthera onca.*Onça-pintada.*Vulnerável/s);
    await q.click("#s-lista .acoes a"); await q.waitForSelector("#v-norma h1"); await q.click("text=Ver as espécies da lista"); await q.waitForSelector("#s-norma:not([hidden])");
    await q.waitForFunction(t => { const n = +document.querySelector("#s-contagem").textContent.replace(/\D/g, ""); return n > 1 && n < t; }, total); assert.equal(await q.locator("#s-filtros").getAttribute("open"), null);
    await q.click("#s-norma button"); await q.waitForFunction(t => +document.querySelector("#s-contagem").textContent.replace(/\D/g, "") === t, total); assert.ok(await q.isHidden("#s-norma"));
    await q.click("#s-filtros summary"); await q.selectOption("#s-risco", "CR (PE)"); await q.selectOption("#s-grupo", "Aves"); await q.waitForFunction(() => /2 em uso/.test(document.querySelector("#s-ativos").textContent));
    const n = await numero(); assert.ok(n > 0 && n < 200); assert.match(await q.textContent("#s-lista li"), /Possivelmente extinta.*Aves/s); await c.close();
  });
  await passo("coluna do conteúdo: mesma distância dos dois lados em todas as páginas", async () => {
    const c = await contexto({ reducedMotion: "reduce" }), q = await c.newPage();
    for (const v of ["painel", "buscar", "estados", "unidades", "especies", "favoritos", "projetos", "trilha", "disciplinas", "linha", "glossario", "documentos", "tecnicas", "sobre", "norma-lei-12305-2010"]) {
      await q.goto(base + "#" + v); await q.waitForFunction(v => [...document.querySelectorAll("main>[id^=v-]")].some(x => x.offsetHeight && x.id === "v-" + v.split("-")[0]), v);
      for (const width of [390, 820, 1280, 1920]) {
        await q.setViewportSize({ width, height: 900 });
        const [e, d] = await q.evaluate(() => { const s = [...document.querySelectorAll("main>[id^=v-]")].find(x => x.offsetHeight), f = s.querySelector(".faixa.painel") || s, r = [...f.children].filter(x => x.offsetHeight).map(x => x.getBoundingClientRect()); return [Math.min(...r.map(x => x.left)), document.documentElement.clientWidth - Math.max(...r.map(x => x.right))]; });
        assert.ok(Math.abs(e - d) <= 1, `${v} a ${width}px: ${e} à esquerda e ${d} à direita`);
        // Na Trilha e nas Disciplinas, os parágrafos vão até a borda da coluna.
        if (["trilha", "disciplinas"].includes(v)) assert.ok(await q.evaluate(v => { const s = document.getElementById("v-" + v), c = s.children[0].getBoundingClientRect(), p = [...s.querySelectorAll(":scope>p,.modulo[open] li>p")].filter(x => x.offsetHeight); return p.length > 0 && c.width <= 820 && p.every(x => Math.abs(x.getBoundingClientRect().right - c.right) <= 1); }, v), `${v} a ${width}px: parágrafos`);
      }
    }
    await c.close();
  });
  await passo("escala de marrons: a maior barra é a mais escura e a menor a mais clara", async () => {
    await p.goto(base); await p.waitForSelector("#g-decada i");
    for (const admin of [false, true]) {
      await p.setChecked("#admin-painel", admin);
      for (const id of ["g-tipo", "g-orgao", "g-temas", "g-decada"]) {
        const l = await p.evaluate(id => [...document.querySelectorAll(`#${id} li a`)].map(a => ({ q: +((a.querySelector("b") || a.firstChild).textContent.replace(/\D/g, "")), cor: getComputedStyle(a.querySelector("i")).backgroundColor, visto: !a.closest("details") })), id);
        const claro = x => +x.cor.match(/\d+/)[0], v = l.filter(x => x.visto).sort((a, b) => b.q - a.q); assert.ok(v.length >= 5);
        assert.equal(v[0].cor, "rgb(59, 45, 21)", id); assert.equal(v.at(-1).cor, "rgb(161, 147, 122)", id);
        for (const a of l) for (const b of l) if (a.q > b.q) assert.ok(claro(a) <= claro(b), `${id}: ${a.q} mais claro que ${b.q}`);
        for (let i = 1; i < v.length; i++) if (v[i - 1].q > v[i].q) assert.ok(claro(v[i - 1]) < claro(v[i]), `${id}: degrau ${v[i].q}`);
      }
    }
    await p.setChecked("#admin-painel", false);
  });
  await passo("gráfico de situação: monta com a rolagem, termina sozinho e respeita quem pede menos movimento", async () => {
    const quanto = q => q.evaluate(() => +getComputedStyle(document.querySelector("#g-situacao")).getPropertyValue("--p")), pronto = q => q.waitForFunction(() => +getComputedStyle(document.querySelector("#g-situacao")).getPropertyValue("--p") === 1, null, { timeout: 4000 });
    const c = await contexto({ viewport: { width: 1280, height: 720 } }), q = await c.newPage(); await q.goto(base + "#painel"); await q.waitForSelector(".segmentos a"); await q.waitForTimeout(800); assert.equal(await quanto(q), 0);
    // Só a metade de cima do gráfico à vista: fica montado em parte, e os últimos números ainda não surgiram.
    await q.evaluate(() => { const r = document.querySelector("#g-situacao").getBoundingClientRect(); scrollTo(0, scrollY + r.top + r.height * .6 - innerHeight); }); await q.waitForTimeout(1300);
    const p1 = await quanto(q); assert.ok(p1 > .1 && p1 < .6, "montado: " + p1); assert.equal(await q.evaluate(() => getComputedStyle(document.querySelector(".legenda li:last-child")).opacity), "0");
    await q.evaluate(() => scrollTo(0, 0)); await q.waitForTimeout(400); assert.ok(await quanto(q) >= p1);
    await q.evaluate(() => scrollBy(0, 290)); await pronto(q); assert.equal(await q.evaluate(() => getComputedStyle(document.querySelector(".legenda li:last-child")).opacity), "1");
    await q.check("#admin-painel"); assert.equal(await quanto(q), 1);
    // Os outros quatro: vazios antes de aparecer, prontos depois de vistos.
    const cheio = id => q.evaluate(id => { const i = [...document.querySelectorAll(`#${id} :is(.linhas,.colunas)>li>a i`)].filter(x => x.offsetParent), d = document.querySelector("#g-decada") === document.getElementById(id); return i.length > 4 && i.every(x => d ? x.offsetHeight >= Math.floor(parseFloat(x.style.getPropertyValue("--alto")) / 100 * 249) : getComputedStyle(x).clipPath === "inset(0px)" || /^inset\(0(px)? 0%/.test(getComputedStyle(x).clipPath)); }, id);
    for (const id of ["g-tipo", "g-orgao", "g-temas", "g-decada"]) {
      await q.evaluate(id => { const r = document.getElementById(id).getBoundingClientRect(); if (r.top < innerHeight) scrollTo(0, 0); }, id); assert.equal(await q.evaluate(id => document.getElementById(id).getBoundingClientRect().top > innerHeight, id), true, id + " fora da tela");
    }
    assert.ok(!await cheio("g-temas") && !await cheio("g-decada"));
    for (const id of ["g-tipo", "g-orgao", "g-temas", "g-decada"]) {
      await q.evaluate(id => document.getElementById(id).scrollIntoView({ block: "end", behavior: "instant" }), id);
      await q.waitForFunction(id => document.getElementById(id).style.getPropertyValue("--p") === "1", id, { timeout: 4000 }); assert.ok(await cheio(id), id + " completo");
    }
    await q.setViewportSize({ width: 1280, height: 1100 }); await q.reload(); await pronto(q); await c.close();
    const d = await contexto({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" }), s = await d.newPage(); await s.goto(base + "#painel"); await s.waitForSelector(".segmentos a"); assert.equal(await s.evaluate(() => getComputedStyle(document.querySelector(".legenda li:last-child")).opacity), "1"); await d.close();
  });
  await passo("menu: texto em uma linha no computador, botão só no celular, sem o item Painel", async () => {
    for (const largura of [360, 760, 761, 800, 959, 960, 1010, 1080, 1280, 1920]) {
      await p.setViewportSize({ width: largura, height: 800 }); await p.goto(base + "#sobre"); await p.waitForSelector("#v-sobre:not([hidden])");
      assert.equal(await p.isVisible("#menu"), largura <= 760, "botão em " + largura); assert.equal(await p.isVisible("#navegacao"), largura > 760, "texto em " + largura);
      if (largura <= 760) continue;
      const r = await p.evaluate(() => { const l = [...document.querySelectorAll("#navegacao a")].map(a => a.getBoundingClientRect()), estrela = document.querySelector("#ir-favoritos").getBoundingClientRect(), logo = document.querySelector(".beta").getBoundingClientRect();
        return { linhas: new Set(l.map(x => Math.round(x.top))).size, dentro: l.at(-1).right <= innerWidth && (l[0].top >= estrela.bottom - 1 || l.at(-1).right <= estrela.left), logo: l[0].left >= logo.right || l[0].top >= logo.bottom - 1, folga: Math.min(...l.slice(1).map((x, i) => x.left - l[i].right + 2 * parseFloat(getComputedStyle(document.querySelector("#navegacao a")).paddingLeft))) >= 12 }; });
      assert.deepEqual(r, { linhas: 1, dentro: true, logo: true, folga: true }, "largura " + largura);
    }
    for (const largura of [761, 820, 865, 1280]) {
      await p.setViewportSize({ width: largura, height: 800 }); await p.goto(base + "#painel"); await p.waitForSelector("#g-esfera a");
      assert.ok(await p.evaluate(() => { const f = document.querySelector(".fora"); return f.scrollWidth <= f.clientWidth && f.getBoundingClientRect().right <= document.querySelector("#g-esfera").getBoundingClientRect().right + 1; }), "aviso de outros estados em " + largura);
    }
    assert.deepEqual(await p.locator("#navegacao a").allTextContents(), ["Projetos de lei", "Linha do tempo", "Trilha", "Documentos", "Disciplinas", "Glossário", "Normas ABNT", "Sobre os dados"]); await p.click(".marca"); await p.waitForSelector("#v-painel:not([hidden])"); assert.equal(await p.getAttribute(".marca", "aria-current"), "page");
    await p.setViewportSize({ width: 1280, height: 800 });
  });
  await passo("estrela alinhada ao botão Menu, com ele aberto ou fechado", async () => {
    await p.setViewportSize({ width: 390, height: 740 }); await p.goto(base + "#sobre"); await p.waitForSelector("#v-sobre:not([hidden])");
    const desvio = () => p.evaluate(() => { const m = s => { const r = document.querySelector(s).getBoundingClientRect(); return (r.top + r.bottom) / 2; }; return Math.abs(m("#menu") - m("#ir-favoritos")); });
    assert.ok(await desvio() <= 1); await p.click("#menu"); assert.ok(await desvio() <= 1); await p.click("#menu"); await p.setViewportSize({ width: 1280, height: 800 });
  });
  await passo("o cervo é o logo e leva à página inicial", async () => {
    await p.goto(base + "#sobre"); await p.waitForSelector("#v-sobre:not([hidden])");
    await p.getByRole("link", { name: "a-Cervo, versão beta: página inicial" }).hover(); assert.ok(await p.isVisible("#dica")); assert.equal(await p.textContent("#dica"), "a-Cervo | Página inicial"); assert.notEqual(await p.evaluate(() => getComputedStyle(document.querySelector("#dica")).backgroundColor), await p.evaluate(() => getComputedStyle(document.querySelector(".topo")).backgroundColor));
    assert.ok(await p.evaluate(() => { const d = document.querySelector("#dica").getBoundingClientRect(), i = document.querySelector(".marca").getBoundingClientRect(); return d.top > (i.top + i.bottom) / 2 && d.right <= innerWidth; }));
    await p.click(".marca"); await p.waitForSelector(".emblema"); assert.match(p.url(), /#painel$/); assert.equal(await p.title(), "a-Cervo");
    for (const [largura, rolar] of [[320, 0], [375, 600], [1161, 0], [1300, 600]]) {
      await p.setViewportSize({ width: largura, height: 800 }); await p.evaluate(y => scrollTo(0, y), rolar);
      const [selo, logo, vizinho] = await p.evaluate(() => [".beta", ".marca svg", innerWidth > 1160 ? ".topo nav a" : ".menu"].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
      assert.ok(selo.x > logo.x + logo.w / 2 && selo.x < logo.x + logo.w, "selo à direita, sobre a borda do logo"); assert.ok(selo.y > logo.y + logo.h / 2 && selo.y + selo.h <= await p.evaluate(() => document.querySelector(".topo").getBoundingClientRect().bottom)); assert.ok(selo.x + selo.w + 20 < vizinho.x, "folga até o menu");
    }
    // O desenho da página e o do ícone da aba precisam ser o mesmo.
    const d = [...fs.readFileSync(path.join(SITE, "icone.svg"), "utf8").matchAll(/ d="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll("#cervo path")].map(x => x.getAttribute("d"))), d); assert.equal(d.length, 3);
  });
  for (const mostraPdf of [true, false]) await passo(`documento abre no modal ${mostraPdf ? "e a lista fica onde estava" : "e avisa quando o aparelho não mostra PDF"}`, async () => {
    // Os documentos são de mentira: o teste não depende dos sites oficiais.
    const m = await contexto({ viewport: mostraPdf ? { width: 1280, height: 800 } : { width: 360, height: 740 }, locale: "pt-BR" }), q = await m.newPage(); let pedidos = 0;
    await m.route(/^https?:\/\/(?!localhost)/, r => { pedidos++; r.fulfill({ contentType: "text/html", body: "<p>documento</p>" }); });
    await q.addInitScript(v => Object.defineProperty(Navigator.prototype, "pdfViewerEnabled", { get: () => v }), mostraPdf);
    await q.goto(base + "?p-casa=camara#projetos"); await q.waitForSelector("#lista-projetos li"); await q.click("#mais-projetos");
    const l = q.locator("#lista-projetos a[data-doc]").nth(24); await l.scrollIntoViewIfNeeded(); const y = await q.evaluate(() => scrollY), href = await l.getAttribute("href");
    await l.click(); await q.waitForSelector("#leitor[open]"); assert.equal(await q.getAttribute("#fora-leitor", "href"), href); assert.match(await q.textContent("#h-leitor"), /^P/);
    const sobra = await q.evaluate(() => { const r = document.querySelector("#leitor").getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight; }); assert.ok(!sobra);
    if (mostraPdf) { await q.frameLocator("#moldura iframe").getByText("documento").waitFor(); await q.waitForFunction(() => /outra aba/.test(document.querySelector("#aviso-leitor").textContent)); }
    else { assert.match(await q.textContent("#moldura"), /não mostra PDF/); assert.equal(pedidos, 0); }
    const [aba] = await Promise.all([m.waitForEvent("page"), q.click("#fora-leitor")]); await aba.close();
    await (mostraPdf ? q.keyboard.press("Escape") : q.click("#fechar-leitor")); assert.ok(!await q.isVisible("#leitor")); await q.waitForFunction(() => !document.querySelector("#moldura").children.length, null, { timeout: 5000 });
    assert.ok(Math.abs(await q.evaluate(() => scrollY) - y) < 5); assert.equal(await q.locator("#lista-projetos > li").count(), 40); assert.equal(new URL(q.url()).search, "?p-casa=camara");
    // O Senado proíbe: o link dele não tenta o modal.
    await q.goto(base + "?p-casa=senado#projetos"); await q.waitForSelector("#lista-projetos li"); assert.equal(await q.locator("#lista-projetos a[data-doc]").count(), 0);
    await q.goto(base + "#norma-lei-9605-1998"); await q.waitForSelector("#v-norma .estrela"); const mod = await q.locator("#v-norma .acoes a[data-doc]").count(), link = await q.locator("#v-norma .acoes a.botao").first().getAttribute("href"); assert.equal(mod, /planalto|in\.gov/.test(link) ? 1 : 0);
    await m.close();
  });
  await passo("50px embaixo do menu em todas as páginas, sem aumentar o topo fixo", async () => {
    for (const width of [1280, 390]) for (const v of ["painel", "projetos", "trilha", "disciplinas", "linha", "glossario", "documentos", "tecnicas", "sobre", "favoritos", "buscar"]) {
      await p.setViewportSize({ width, height: 800 }); await p.goto(base + "#" + v); await p.waitForSelector(`#v-${v}:not([hidden])`);
      const r = await p.evaluate(v => { scrollTo(0, 0); const b = s => document.querySelector(s).getBoundingClientRect(), fim = b(".topo").bottom, alvo = v === "painel" ? b("#v-painel h1").top : b("#v-" + v).top; const espaco = alvo - fim; scrollTo(0, 400); return { espaco, fixo: Math.round(b(".topo").bottom) }; }, v);
      assert.ok(v === "painel" ? r.espaco >= 49.5 : Math.abs(r.espaco - 50) < .6, `${v} em ${width}: ${r.espaco}`); assert.ok(r.fixo <= 111);
    }
    await p.setViewportSize({ width: 1280, height: 800 });
  });
  await passo("fundo branco e cores originais do gráfico, mesmo com o aparelho no tema escuro", async () => {
    await p.emulateMedia({ colorScheme: "dark" }); await p.goto(base); await p.waitForSelector(".segmentos a"); await p.evaluate(() => document.documentElement.dataset.theme = "dark");
    const r = await p.evaluate(() => ({ fundo: getComputedStyle(document.body).backgroundColor, cores: [...document.querySelectorAll(".segmentos a")].map(x => getComputedStyle(x).backgroundColor) }));
    assert.deepEqual(r, { fundo: "rgb(255, 255, 255)", cores: ["rgb(74, 122, 12)", "rgb(192, 138, 0)", "rgb(168, 50, 42)", "rgb(0, 128, 168)", "rgb(139, 140, 128)"] });
    await p.evaluate(() => delete document.documentElement.dataset.theme); await p.emulateMedia({ colorScheme: "light" });
  });
  await passo("documento externo abre em outra aba e a lista fica onde estava", async () => {
    await p.goto(base + "#projetos"); await p.waitForSelector("#lista-projetos li"); await p.click("#mais-projetos"); const l = p.locator("#lista-projetos > li").nth(25).locator('a[href^="http"]:not([data-doc])').last(); await l.scrollIntoViewIfNeeded();
    const y = await p.evaluate(() => scrollY); const [aba] = await Promise.all([p.context().waitForEvent("page"), l.click()]); await aba.close();
    assert.equal(await p.locator("#lista-projetos > li").count(), 40); assert.ok(Math.abs(await p.evaluate(() => scrollY) - y) < 5); assert.match(p.url(), /#projetos$/);
  });
  await passo("a norma e a busca levam aos projetos relacionados", async () => {
    // Palavras-chave: abrem a busca já feita, inclusive nas normas de outro estado.
    await p.goto(base + "#norma-decreto-6514-2008"); await p.waitForSelector("#v-norma .chaves a"); assert.equal(await p.locator("#v-norma .chaves a").count(), 4);
    await p.click("#v-norma .chaves a >> nth=1"); await p.waitForSelector("#resultados li"); assert.equal(await p.inputValue("#q"), "sanções administrativas");
    await p.goto(base + "?e-uf=go#estados"); await p.locator("#lista-estados li h2 a").first().click(); await p.waitForSelector("#v-norma .chaves a"); await p.click("#v-norma .chaves a >> nth=0"); await p.waitForSelector("#lista-estados li"); assert.match(p.url(), /e-uf=go&e-(q|tema)=/);
    await p.goto(base + "?e-uf=al#estados"); await p.waitForSelector("#lista-estados li"); assert.match(await p.textContent("#e-aviso"), /Alagoas: só leis/); await p.goto(base + "?e-uf=go#estados"); await p.waitForSelector("#lista-estados li"); assert.match(await p.textContent("#e-aviso"), /leis e decretos/);
    await p.click("#mais-filtros-estados summary"); await p.click("#e-limpar"); await p.waitForSelector("#e-escolha:not([hidden])"); assert.equal(await p.inputValue("#e-uf"), "");
    await p.goto(base + "?z=1#estados"); await p.fill("#e-q", "outorga"); await p.click("#filtros-estados [type=submit]"); await p.waitForSelector("#e-uf"); assert.ok(await p.isVisible("#e-uf")); assert.match(await p.textContent("#n-estados"), /Escolha um estado/);
    await p.goto(base + "#norma-lei-12305-2010"); await p.click("#projetos-da-norma .acoes a"); await p.waitForSelector("#lista-projetos li"); assert.match(await p.textContent("#p-muda"), /12\.305/);
    const alvos = await p.locator("#lista-projetos .muda").allTextContents(); assert.ok(alvos.length && alvos.every(t => t.includes("12.305")));
    await p.goBack(); await p.waitForSelector("#v-norma h1"); await p.goto(base + "?q=residuos#buscar"); await p.click("#tambem-projetos a"); await p.waitForSelector("#lista-projetos li"); assert.equal(await p.inputValue("#pq"), "residuos");
  });
  await passo("tipo que só existe entre os atos internos avisa e deixa mostrar", async () => {
    await p.goto(base + "?tipo=Norma+Operacional#buscar"); await p.waitForSelector("#ocultos a"); assert.match(await p.textContent("#ocultos"), /Há 9 atos internos/);
    await p.click("#ocultos a"); await p.waitForFunction(() => document.querySelector("#contagem").textContent.startsWith("9 ")); assert.ok(await p.isHidden("#ocultos")); assert.ok(await p.isChecked("#f-admin"));
    await p.goto(base + "?tipo=Orienta%C3%A7%C3%A3o#buscar"); await p.waitForSelector("#resultados li"); assert.match(await p.textContent("#resultados"), /Orientação/);
  });
  await passo("município do Tocantins: conta no painel, filtra a busca e guarda nos favoritos", async () => {
    await p.goto(base + "?y=2#painel"); await p.waitForSelector("#g-esfera a"); const cartao = await p.locator("#g-esfera a").nth(2).textContent(); assert.match(cartao, /Municípios.*Palmas e outros \d+ do Tocantins/s);
    await p.locator("#g-esfera a").nth(2).click(); await p.waitForSelector("#resultados li"); assert.equal(await p.locator("#g-esfera a b").nth(2).textContent(), (await p.textContent("#contagem")).split(" ")[0]);
    await p.goto(base + "?esfera=federal#buscar"); await p.waitForSelector("#resultados li"); await p.click("#mais-filtros summary"); await p.selectOption("#f-municipio", "gurupi"); await p.waitForSelector('#resultados a[href^="#norma-gurupi--"]');
    assert.ok(await p.isDisabled("#f-esfera")); assert.match(p.url(), /municipio=gurupi/); assert.doesNotMatch(p.url(), /esfera/); assert.match(await p.textContent("#lugar"), /Gurupi.*portal da câmara/s);
    const total = await p.textContent("#contagem"); await p.reload(); await p.waitForSelector("#resultados li"); assert.equal(await p.textContent("#contagem"), total);
    const link = p.locator("#resultados h2 a").first(), nome = await link.textContent(); await p.locator("#resultados .estrela").first().click(); await link.click(); await p.waitForSelector("#v-norma .estrela");
    assert.equal(await p.textContent("#v-norma h1"), nome); assert.match(await p.textContent("#v-norma .ficha"), /Municipal \(Gurupi\)/);
    await p.goto(base + "?x=1#favoritos"); await p.waitForSelector("#lista-favoritos h2"); assert.ok((await p.locator("#lista-favoritos h2").allTextContents()).includes(nome)); await p.evaluate(() => localStorage.removeItem("favoritos"));
    await p.goto(base + "?municipio=palmas#buscar"); await p.waitForSelector("#resultados li"); assert.match(await p.textContent("#lugar"), /à mão/); assert.equal(await p.locator('#resultados h2 a:not([href^="#norma-palmas-"])').count(), 0);
  });
  await passo("município sem lei ambiental leva ao sistema da câmara; nome inventado é ignorado", async () => {
    await p.goto(base + "?municipio=fatima#buscar"); await p.waitForSelector("#lugar a"); assert.match(await p.textContent("#lugar"), /nenhuma lei ambiental/); assert.equal(await p.locator("#resultados li").count(), 0);
    await p.goto(base + "?municipio=constructor&q=agua#buscar"); await p.waitForSelector("#resultados li"); assert.ok(await p.isHidden("#lugar"));
  });
  await passo("busca avançada da primeira página leva ao município", async () => {
    await p.goto(base + "?y=1#painel"); await p.click("#avancada summary"); await p.selectOption("#a-municipio", "lagoadaconfusao"); await p.click('#avancada button[type="submit"]'); await p.waitForSelector("#resultados li");
    assert.ok((await p.locator("#resultados h2 a").evaluateAll(x => x.map(a => a.getAttribute("href")))).every(h => h.startsWith("#norma-lagoadaconfusao--")));
  });
  await passo("Voltar: busca, norma e outros estados levam à página de onde a pessoa veio", async () => {
    const seta = "#voltar-buscar a", rotulo = async s => (await p.innerText(s)).split(":")[0].trim();
    await p.goto(base + "?z=1&q=outorga#buscar"); await p.waitForSelector("#resultados li"); assert.equal(await p.getAttribute(seta, "href"), "#painel"); assert.equal(await rotulo(seta), "← Voltar"); await p.click(seta); await p.waitForSelector("#v-painel:not([hidden])");
    await p.evaluate(() => { location.hash = "disciplinas"; }); await p.waitForSelector('#lista-disciplinas a[href^="?"]', { state: "attached" }); await p.locator("#lista-disciplinas details", { has: p.locator('a[href^="?"]') }).first().locator("summary").click(); await p.locator('#lista-disciplinas details[open] a[href^="?"]').first().click();
    await p.waitForSelector("#resultados li"); assert.equal(await p.getAttribute(seta, "href"), "#disciplinas");
    await p.locator("#resultados h2 a").first().click(); await p.waitForSelector("#v-norma h1"); await p.click("#v-norma a.realce"); await p.waitForSelector("#v-buscar:not([hidden])");
    await p.click(seta); await p.waitForSelector("#v-disciplinas:not([hidden])");
    await p.evaluate(() => { location.hash = "trilha"; }); await p.locator('.modulo[open] a[href^="#norma-"]').first().click(); await p.waitForSelector("#v-norma h1"); assert.equal(await rotulo("#v-norma a.realce"), "← Voltar"); await p.click("#v-norma a.realce"); await p.waitForSelector("#v-trilha:not([hidden])");
    // Da busca aos outros estados e de volta: a busca continua como estava e o Voltar dela não faz um círculo.
    await p.goto(base + "?z=2&q=outorga#buscar"); await p.waitForSelector("#resultados li"); const total = await p.textContent("#contagem"); await p.click('#v-buscar a[href="#estados"]'); await p.waitForSelector("#e-com li"); assert.equal(await rotulo("#voltar-estados a"), "← Voltar");
    await p.click("#mais-filtros-estados summary"); await p.selectOption("#e-uf", "ac"); await p.waitForSelector("#lista-estados li"); await p.click("#voltar-estados a"); await p.waitForSelector("#v-buscar:not([hidden])"); assert.equal(await p.textContent("#contagem"), total); assert.match(p.url(), /q=outorga/); assert.equal(await p.getAttribute(seta, "href"), "#painel");
  });
  await passo("outros estados: página à parte, fora da busca do acervo", async () => {
    await p.goto(base + "?y=3#painel"); await p.click('#v-painel a[href="#estados"]'); await p.waitForSelector("#e-com li"); assert.equal(await p.locator("#lista-estados li").count(), 0); assert.deepEqual(await p.evaluate(() => { const li = [...document.querySelectorAll("#e-com li")], [n, q] = [li[0].querySelector("a"), li[0].querySelector("span")].map(x => x.getBoundingClientRect()); return [new Set(li.map(x => Math.round(x.getBoundingClientRect().x))).size, q.top >= n.bottom - 2]; }), [2, true]); assert.equal(await p.locator("#e-com li").count() + await p.locator("#e-sem li").count(), 26);
    await p.click("#mais-filtros-estados summary"); await p.selectOption("#e-uf", "go"); await p.fill("#e-q", "politica florestal"); await p.waitForFunction(() => document.querySelector("#lista-estados")?.textContent.includes("18.104")); assert.match(p.url(), /e-uf=go/); assert.ok(await p.isHidden("#e-escolha"));
    const antes = await p.textContent("#n-estados"); await p.locator("#lista-estados h2 a").first().click(); await p.waitForSelector("#v-norma .ficha"); assert.match(await p.textContent("#v-norma .ficha"), /Estadual \(Goiás\)/);
    await p.click("#v-norma a.realce"); await p.waitForSelector("#v-estados:not([hidden])"); assert.equal(await p.textContent("#n-estados"), antes);
    await p.reload(); await p.waitForSelector("#lista-estados li"); assert.equal(await p.textContent("#n-estados"), antes);
    await p.goto(base + "?q=politica+florestal#buscar"); await p.waitForSelector("#resultados li"); assert.equal(await p.locator('#resultados a[href^="#norma-go--"]').count(), 0); assert.equal(await p.locator('#f-municipio option[value="go"]').count(), 0);
  });
  await passo("outros estados: portal oficial, sistema parado e nome inventado", async () => {
    await p.goto(base + "?e-uf=rs#estados"); await p.waitForSelector("#e-aviso a.botao"); assert.match(await p.getAttribute("#e-aviso a.botao", "href"), /al\.rs\.gov\.br/); assert.match(await p.textContent("#n-estados"), /Rio Grande do Sul/);
    await p.goto(base + "?e-uf=ac#estados"); await p.waitForSelector("#lista-estados li"); assert.match(await p.textContent("#e-aviso"), /mais nova nesse sistema é de 2008/);
    await p.goto(base + "?e-uf=constructor#estados"); await p.waitForSelector("#e-com li"); assert.ok(await p.isHidden("#e-aviso"));
  });
  await passo("medição de uso: só no endereço publicado, com totais, e com opção de recusar", async () => {
    // O endereço publicado é imitado com os arquivos daqui, e o que iria para o contador é só anotado.
    const montar = async (codigo, referer) => {
      const c = await contexto({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" }), q = await c.newPage(), conta = [];
      await c.route("https://gil-pereiras.github.io/a-cervo/**", r => { const nome = new URL(r.request().url()).pathname.slice(9) || "index.html", arq = path.join(SITE, nome); let corpo = fs.readFileSync(arq);
        if (nome === "js/medir.js") corpo = String(corpo).replace(/CODIGO = "[^"]*"/, `CODIGO = "${codigo}"`);
        return r.fulfill({ body: corpo, contentType: TIPOS[path.extname(arq)] }); });
      await c.route("https://*.goatcounter.com/**", r => { const u = new URL(r.request().url()); conta.push(Object.fromEntries(u.searchParams)); return r.fulfill({ status: 200, body: "" }); });
      return { c, q, conta, espera: async p => { for (let i = 0; i < 80 && !conta.some(x => x.p === p); i++) await q.waitForTimeout(50); assert.ok(conta.some(x => x.p === p), `faltou "${p}" em ${conta.map(x => x.p).join(" | ")}`); return conta.find(x => x.p === p); } };
    };
    const publicado = "https://gil-pereiras.github.io/a-cervo/", { c, q, conta, espera } = await montar("teste");
    await q.goto(publicado + "?utm_campaign=sala&q=segredo", { referer: "https://www.uft.edu.br/" });
    const inicio = await espera("/"); assert.equal(inicio.t, "Página inicial"); assert.equal(inicio.q, "?utm_campaign=sala"); assert.match(inicio.r, /uft\.edu\.br/); assert.equal(inicio.e, undefined);
    await q.fill("#q-rapida", "Resíduos Sólidos"); await q.press("#q-rapida", "Enter"); await q.waitForSelector("#resultados li"); await espera("/buscar");
    await q.locator("#resultados h2 a").first().click(); await q.waitForSelector("#v-norma h1"); assert.equal((await espera("busca: residuos solidos")).e, "true");
    assert.ok(conta.some(x => /^\/norma\/.+/.test(x.p) && x.t)); await q.click("#v-norma .estrela"); await q.waitForFunction(() => localStorage.getItem("favoritos")); await q.waitForTimeout(100); assert.ok(conta.some(x => /^favoritou: /.test(x.p)));
    await q.goto(publicado + "#glossario"); await q.waitForSelector("#termos div"); await q.fill("#q-glossario", "xyzabc"); await espera("busca em glossário sem resultado: xyzabc");
    await q.goto(publicado + "#buscar"); await q.waitForSelector("#resultados li"); const antes = conta.length; await q.fill("#q", "fulana@uft.edu.br"); await q.waitForTimeout(2900); assert.equal(conta.length, antes);
    await q.click("#mais-filtros summary"); await q.selectOption("#f-tema", { label: "Resíduos sólidos" }).catch(() => q.selectOption("#f-tema", { index: 1 })); await q.waitForTimeout(150); assert.ok(conta.some(x => /^filtro: tema = ./.test(x.p)));
    await q.click("#ver-medicao"); await q.waitForSelector("#medicao:not([hidden])"); await q.waitForFunction(() => document.activeElement.id === "h-medicao"); assert.deepEqual(await c.cookies(), []);
    await q.check("#nao-medir"); assert.match(await q.textContent("#aviso-medir"), /não são mais contadas/); const depois = conta.length;
    await q.click('#navegacao a[href="#linha"]'); await q.waitForSelector("#v-linha:not([hidden])"); await q.reload(); await q.waitForSelector("#v-linha:not([hidden])"); await q.waitForTimeout(200); assert.equal(conta.length, depois); await c.close();
    const vazio = await montar(""); await vazio.q.goto(publicado + "#sobre"); await vazio.q.waitForSelector("#fontes table"); assert.ok(await vazio.q.isHidden("#medicao") && await vazio.q.isHidden("#rodape-medicao")); assert.equal(vazio.conta.length, 0); await vazio.c.close();
    await p.goto(base + "#sobre"); await p.waitForSelector("#fontes table"); assert.ok(await p.isHidden("#medicao")); // fora do endereço publicado, nada aparece nem é contado
  });
  await passo("busca não aceita HTML do endereço", async () => { await p.goto(base + "?q=%3Cimg%20src%3Dx%20onerror%3Dwindow.furo%3D1%3E#buscar"); await p.waitForTimeout(800); assert.equal(await p.evaluate(() => window.furo), undefined); });
  await passo("endereço inexistente avisa", async () => { await p.goto(base + "#norma-nao-existe"); await p.waitForSelector("text=Norma não encontrada"); });
  await passo("sem conexão, avisa em vez de travar", async () => { await p.route("**/dados/normas.json", r => r.abort()); await p.goto(base + "?z=1#buscar"); await p.waitForSelector("text=Não foi possível carregar as normas"); });
  await b.close(); servidor.close();
  console.log(falhas.length ? `\n${falhas.length} falha(s)` : "\nTudo certo"); process.exit(falhas.length ? 1 : 0);
})();
