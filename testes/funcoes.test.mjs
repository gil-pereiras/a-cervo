// node --test testes/funcoes.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { paraNorma, esferaDe, indexar, filtrar, citar, csv, escapar, normalizar, conferirTermo, paraProjeto, filtrarProjetos, enderecos, paraModal, palavrasChave, paraUnidade, filtrarUnidades, paraEspecie, filtrarEspecies, planilha } from "../site/js/comum.js";

import { termoContado, ligada, CODIGO } from "../site/js/medir.js";

const ler = n => JSON.parse(readFileSync(new URL(`../site/dados/${n}.json`, import.meta.url)));
const resumo = ler("resumo");
const normas = ler("normas").map(l => { const n = paraNorma(l); return indexar(n, resumo.apelidos[n.id], resumo.temas); });
const por = id => normas.find(n => n.id === id), primeiro = q => filtrar(normas, { q })[0]?.id;
const dia = new Date(2026, 11, 27);

test("medição: junta buscas iguais e não envia o que parece dado pessoal", () => {
  for (const [q, certo] of [["Resíduos  Sólidos ", "residuos solidos"], ["Lei 12.305/2010", "lei 12305/2010"], ["“APA”", "apa"], ["ab", ""], ["", ""], ["fulana@uft.edu.br", ""], ["CPF 123.456.789-09", ""], ["(63) 99999-0000", ""],
    ["https://exemplo.br/x", ""], ["www.exemplo.br", ""], ["<b>água</b>", "b agua /b"], ["a".repeat(90), "a".repeat(60)]]) assert.equal(termoContado(q), certo, q);
  assert.match(CODIGO, /^[a-z0-9-]*$/);
});

test("as buscas mais comuns trazem a norma certa em primeiro", () => {
  const casos = { "12305": "lei-12305-2010", "12.305": "lei-12305-2010", "lei 12.305/2010": "lei-12305-2010", "LEI Nº 12.305": "lei-12305-2010",
    "código florestal": "lei-12651-2012", "codigo florestal": "lei-12651-2012", "pnrs": "lei-12305-2010", "conama 357": "conama-resolucao-357-2005",
    "conama 237/97": "conama-resolucao-237-1997", "crimes ambientais": "lei-9605-1998", "lei das águas": "lei-9433-1997", "snuc": "lei-9985-2000",
    "rdc 222": "anvisa-resolucao-222-2018", "potabilidade": "ministerio-da-saude-portaria-888-2021", "plano diretor de palmas": "palmas-lei-complementar-400-2018" };
  const erros = Object.entries(casos).filter(([q, id]) => primeiro(q) !== id).map(([q, id]) => `${q}: esperado ${id}, veio ${primeiro(q)}`);
  assert.deepEqual(erros, []);
});
test("número não casa com pedaço de outro número", () => {
  for (const n of filtrar(normas, { q: "conama 357" })) assert.match(n._tudo, /(^|\D)357(\D|$)/);
});
test("filtros se combinam", () => {
  const r = filtrar(normas, { esfera: "federal", orgao: "CONAMA", tipo: "Resolução", situacao: "revogada", de: "2000", ate: "2010" });
  assert.ok(r.length > 5);
  for (const n of r) assert.ok(n.orgao === "CONAMA" && n.situacao === 2 && n.data >= "2000" && n.data < "2011");
});
test("totais do painel levam à mesma quantidade na busca", () => {
  for (const [campo, chave] of [["tipo", "tipo"], ["orgao", "orgao"], ["esfera", "esfera"], ["temas", "tema"]])
    for (const [k, v] of Object.entries(resumo.publicas[campo])) assert.equal(filtrar(normas, { [chave]: k }).length, v.reduce((a, b) => a + b), k);
});
test("citação ABNT", () => {
  const c = citar(por("lei-12305-2010"), resumo.autorias, dia);
  assert.equal(c.texto, "BRASIL. Lei nº 12.305, de 2 de agosto de 2010. Institui a Política Nacional de Resíduos Sólidos; altera a Lei nº 9.605, de 12 de fevereiro de 1998; e dá outras providências. Brasília, DF: Presidência da República, 2010. Disponível em: https://www.planalto.gov.br/ccivil_03/_ato2007-2010/2010/lei/l12305.htm. Acesso em: 27 dez. 2026.");
  assert.equal(c.chamada, "(Brasil, 2010)");
  assert.match(citar(por("conama-resolucao-357-2005"), resumo.autorias, dia).texto, /^BRASIL\. Conselho Nacional do Meio Ambiente\. Resolução CONAMA nº 357, de 17 de março de 2005\. /);
  assert.match(citar(por("to-lei-261-1991"), resumo.autorias, dia).texto, /^TOCANTINS\. Lei Estadual nº 261/);
  assert.match(citar(por("palmas-lei-1011-2001"), resumo.autorias, dia).texto, /^PALMAS \(TO\)\. /);
  for (const n of normas) assert.doesNotMatch(citar(n, resumo.autorias, dia).texto, /undefined|null|NaN|[^.]\.\.[^.]/, n.id);
});
test("planilha não executa fórmula e HTML é neutralizado", () => {
  assert.match(csv([{ ...por("lei-12305-2010"), ementa: '=A1"x' }], resumo.temas), /"'=A1""x"/);
  assert.equal(escapar('<a "b">'), "&lt;a &quot;b&quot;&gt;");
  assert.equal(normalizar("Nº 12.305 Água"), "n 12305 agua");
});

test("o padrão exigido de termos novos é o mesmo dos termos do glossário", () => {
  const { glossario } = ler("estudo"), fora = glossario.filter(t => !t[3]).map(([t, d]) => [t, conferirTermo(t, d, [])]).filter(([t, r]) => r.nome !== t || Object.keys(r.erros).length).map(([t, r]) => [t, r.erros]);
  assert.deepEqual(fora, []);
});
test("termo novo é ajustado ao padrão ou recusado com motivo", () => {
  const ha = ["APP (Área de Preservação Permanente)", "Outorga"], boa = "camada do subsolo que guarda água e pode abastecer poços";
  const r = conferirTermo("  aquífero. ", boa, ha);
  assert.deepEqual([r.nome, r.definicao, r.erros], ["Aquífero", "Camada do subsolo que guarda água e pode abastecer poços.", {}]);
  for (const repetido of ["app", "área de preservação permanente", "OUTORGA"]) assert.match(conferirTermo(repetido, boa, ha).erros.nome, /já está no glossário/);
  for (const ruim of ["", "curta", "Aquífero é uma camada do subsolo que guarda água doce", "É uma camada do subsolo que guarda água doce", boa + " www.site.com", boa.toUpperCase()]) assert.ok(conferirTermo("Aquífero", ruim, ha).erros.definicao, ruim);
  for (const ruim of ["", "a", "http://x.com", "t".repeat(61)]) assert.ok(conferirTermo(ruim, boa, ha).erros.nome, ruim);
  assert.deepEqual(conferirTermo("Aquífero", `${boa}. `.repeat(8), ha).erros, {}); // conceito de lei pode ser longo
});

test("palavras-chave: até quatro, sem repetição, e a busca por elas encontra a própria norma", () => {
  const n = normas.find(x => x.id === "decreto-6514-2008");
  assert.deepEqual(palavrasChave(n, resumo.temas).map(p => p.nome), ["Infrações", "Sanções administrativas", "Processo administrativo", "Fiscalização e infrações"]);
  assert.deepEqual(palavrasChave(n, resumo.temas, b => b.tema).map(p => p.nome), ["Fiscalização e infrações"]);
  for (const x of normas) {
    const lista = palavrasChave(x, resumo.temas);
    assert.ok(lista.length <= 4 && new Set(lista.map(p => p.nome)).size === lista.length, x.id);
    for (const p of lista) assert.equal(filtrar([x], p.busca).length, 1, `${x.id}: ${p.nome}`);
  }
});

test("projetos: busca por número, por assunto e pela lei que querem mudar", () => {
  const projetos = ler("projetos").map(l => paraProjeto(l, resumo.temas)), um = projetos.find(p => p.muda.length);
  assert.ok(filtrarProjetos(projetos, { q: um.titulo }).includes(um));
  assert.ok(filtrarProjetos(projetos, { q: "resíduos sólidos" }).length > 3);
  assert.ok(filtrarProjetos(projetos, { muda: um.muda[0] }).every(p => p.muda.includes(um.muda[0])));
  for (const p of projetos) if (["camara", "senado"].includes(p.casa)) assert.match(enderecos(p).opinar, /^https:\/\/(www\.camara|www12\.senado)\.leg\.br\/.*\d+$/);
});

test("só vão para o modal os endereços que permitem, sempre por endereço seguro", () => {
  assert.deepEqual(paraModal("http://pesquisa.in.gov.br/imprensa/a.jsp?data=03/06/2016&pagina=57"), { url: "https://pesquisa.in.gov.br/imprensa/a.jsp?data=03/06/2016&pagina=57", pdf: true });
  assert.equal(paraModal("https://www.planalto.gov.br/ccivil_03/leis/l9605.htm").pdf, false);
  for (const x of ["https://legis.senado.gov.br/sdleg-getter/x", "https://www.gov.br/ana", "https://www.camara.leg.br.exemplo.com/x", "javascript:alert(1)", "constructor", ""]) assert.equal(paraModal(x), null);
});

test("municípios e outros estados: filtro por município e citação com o estado ou a cidade certa", () => {
  const nova = (id, titulo, esfera, lugar) => Object.assign(indexar(paraNorma([id, titulo, "Dispõe sobre resíduos.", "Lei", "Assembleia", esfera, "1", "2020-01-02", 4, ["residuos"], "https://x.gov.br/1", [], "", "x", ""]), "", resumo.temas), { lugar });
  const go = nova("go--lei-estadual-1-2020", "Lei Estadual nº 1, de 2 de janeiro de 2020 (Goiás)", "estadual", { nome: "Goiás", uf: "", capital: "Goiânia" });
  const gurupi = nova("gurupi--lei-municipal-1-2020", "Lei Municipal nº 1, de 2 de janeiro de 2020 (Gurupi, TO)", "municipal", { nome: "Gurupi", uf: "TO", capital: "" });
  const df = nova("df--lei-distrital-1-2020", "Lei Distrital nº 1, de 2 de janeiro de 2020 (Distrito Federal)", "estadual", { nome: "Distrito Federal", uf: "", capital: "Brasília, DF" });
  const palmas = nova("palmas-lei-1-2020", "Lei Municipal nº 1, de 2 de janeiro de 2020", "municipal");
  assert.deepEqual(filtrar([go, gurupi, palmas], { municipio: "gurupi" }), [gurupi]);
  assert.deepEqual(filtrar([go, gurupi, palmas], { municipio: "palmas" }), [palmas]);
  assert.deepEqual([go, gurupi, df, palmas].map(esferaDe), ["Estadual (Goiás)", "Municipal (Gurupi)", "Distrital", "Municipal (Palmas)"]);
  const c = [go, gurupi, df].map(n => citar(n, {}, new Date(2026, 11, 28)));
  assert.match(c[0].texto, /^GOIÁS\. Lei Estadual nº 1, de 2 de janeiro de 2020\. Dispõe sobre resíduos\. Goiânia: Governo do Estado, 2020\./);
  assert.match(c[1].texto, /^GURUPI \(TO\)\. Lei Municipal nº 1.* Gurupi: Prefeitura Municipal, 2020\./);
  assert.match(c[2].texto, /^DISTRITO FEDERAL\. .* Brasília, DF: Governo do Distrito Federal, 2020\./);
  assert.deepEqual(c.map(x => x.chamada), ["(Goiás, 2020)", "(Gurupi, 2020)", "(Distrito Federal, 2020)"]);
});

test("unidades de conservação e espécies: busca sem acento nem hífen, filtros e ordem", () => {
  const cat = [["Parque", "Proteção Integral"], ["Área de Proteção Ambiental", "Uso Sustentável"]];
  const u = [["1", "Parque Estadual do Cantão", 0, ["TO"], 1, 1998, "Lei nº 996, de 14/07/1998", "to-lei-996-1998", "Caseara, Pium", 1, 1, "Naturatins", 90000, "Amazônia"],
    ["2", "Área de Proteção Ambiental Serra da Tabatinga", 1, ["MA", "TO"], 0, 1990, "Decreto nº 99.278, de 06/06/1990", "", "Ponte Alta (TO)", 0, 0, "ICMBio", 60000, "Cerrado", 38891],
    ["3", "Parque Nacional do Abismo", 0, ["GO"], 0, 1990, "Decreto s/nº, de 05/06/1990", "", "Goiás", 0, 0, "ICMBio", 99000, "Cerrado", "http://a.br/ato.pdf"]].map(l => paraUnidade(l, cat));
  const oficial = paraUnidade(["4", "Parque Municipal", 0, ["GO"], 2, 2021, "Decreto nº 63", "", "Davinópolis", 0, 0, "", 1, "Cerrado", "=https://a.go.gov.br/1"], cat);
  assert.deepEqual([oficial.link, oficial.origem], ["https://a.go.gov.br/1", "portal oficial do município"]);
  assert.deepEqual(u.map(x => x.origem), ["", "cópia guardada no cadastro nacional", "endereço informado no cadastro nacional"]);
  assert.deepEqual(u.map(x => x.link), ["", "https://cnuc-backend.mma.gov.br/api/v1/anexo/atolegal/38891", "http://a.br/ato.pdf"]);
  const ids = f => filtrarUnidades(u, f).map(x => x.codigo);
  assert.deepEqual(ids({}), ["1", "3", "2"]);
  assert.deepEqual(ids({ ordem: "nome" }), ["3", "1", "2"]); // Abismo, Cantão, Serra: a categoria não conta
  assert.deepEqual(ids({ ordem: "maiores" }), ["3", "1", "2"]);
  assert.deepEqual([ids({ q: "cantao" }), ids({ q: "tocantins" }), ids({ q: "996" }), ids({ q: "99278" }), ids({ q: "99" })], [["1"], ["1", "2"], ["1"], ["2"], []]);
  assert.deepEqual([ids({ uf: "TO", grupo: "Uso Sustentável" }), ids({ esfera: "Federal", categoria: "Parque" }), ids({ bioma: "Amazônia" }), ids({ norma: "to-lei-996-1998" })], [["2"], ["3"], ["1"], ["1"]]);
  const e = [["Panthera onca", "onça-pintada", 0, "Felidae", "Carnivora", 0, 0], ["Araucaria angustifolia", "araucária", 1, "Araucariaceae", "", 1, 1]].map(l => paraEspecie(l, { grupos: ["Mamíferos", "Plantas"], listas: [["Outros animais", "2026", "a"], ["Plantas", "2026", ""]] }));
  const nomes = f => filtrarEspecies(e, f).map(x => x.nome);
  assert.deepEqual([nomes({}), nomes({ q: "Onca pintada" }), nomes({ q: "onça-pintada" }), nomes({ risco: "EN" }), nomes({ norma: "a" })], [["Araucaria angustifolia", "Panthera onca"], ["Panthera onca"], ["Panthera onca"], ["Araucaria angustifolia"], ["Panthera onca"]]);
  assert.equal(planilha(["A"], [["=1"], ['b"c']]), '\ufeff"A"\r\n"\'=1"\r\n"b""c"');
});
