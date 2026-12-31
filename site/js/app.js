import { SITUACOES, ESFERAS, localDe, esferaDe, paraNorma, escapar as e, numero, ano, normalizar, porExtenso, termosDe, indexar, filtrar, citar, csv, conferirTermo, DEFINICAO, CASAS, FASES, paraProjeto, enderecos, filtrarProjetos, paraModal, palavrasChave, planilha, ESTADOS, ESFERAS_UC, RISCOS, paraUnidade, filtrarUnidades, paraEspecie, filtrarEspecies } from "./comum.js";

import { comecar, convidar, ligarAjuda } from "./ajuda.js";
import { conta, ligada as contaLigada, dentro, normasGuardadas, carregarEnvios } from "./conta.js";
import { VISTAS_CONTA, ligar as ligarConta, destino as destinoConta, pintar as pintarConta, pintarIcone, trocarRecado, alternar, receber, contribuir, motivoDe, linkValido, termoEnviado } from "./telas-conta.js";
import { ligada, recusou, recusar, contarPagina, contarAcao, contarBusca, contarPendente } from "./medir.js";

const $ = id => document.getElementById(id);
const VISTAS = ["painel", "buscar", "favoritos", "projetos", "norma", "estados", "unidades", "especies", "trilha", "disciplinas", "linha", "glossario", "documentos", "tecnicas", "sobre", ...VISTAS_CONTA];
const COM_CONTA = contaLigada();
const CAMPOS = ["q", "esfera", "municipio", "situacao", "tipo", "orgao", "tema", "de", "ate"];
const estado = { filtros: { ordem: "relevancia" }, admin: false, mostrar: 20, achados: [], modulo: 0 };
let resumo, estudo, publicas, internas, normas = new Map();

// ------------------------------------------------------------ dados
const buscarJson = async nome => {
  const r = await fetch(`dados/${nome}.json`);
  if (!r.ok) throw new Error(`${nome}: ${r.status}`);
  return r.json();
};
const preparar = linhas => linhas.map(l => {
  const n = paraNorma(l), local = localDe(n.id);
  if (local) n.lugar = resumo.municipios[local] || resumo.estados[local];
  indexar(n, resumo.apelidos[n.id], resumo.temas);
  normas.set(n.id, n);
  return n;
});
let pedidoPublicas, pedidoInternas, pedidoEstudo;
const carregarPublicas = () => pedidoPublicas ??= buscarJson("normas").then(l => (publicas = preparar(l))).catch(x => { pedidoPublicas = null; throw x; });
const carregarInternas = () => pedidoInternas ??= buscarJson("normas-admin").then(l => (internas = preparar(l))).catch(x => { pedidoInternas = null; throw x; });
const carregarEstudo = () => pedidoEstudo ??= buscarJson("estudo").then(d => {
  estudo = d;
  estudo.normas = new Map(Object.entries(d.normas).map(([id, l]) => [id, indexar(paraNorma(l), resumo.apelidos[id], resumo.temas)]));
}).catch(x => { pedidoEstudo = null; throw x; });
let pedidoProjetos, projetos;
const carregarProjetos = () => pedidoProjetos ??= buscarJson("projetos").then(l => (projetos = l.map(x => paraProjeto(x, resumo.temas)))).catch(x => { pedidoProjetos = null; throw x; });
// Cada um dos outros estados tem o seu arquivo, baixado só quando alguém pede.
const pedidosEstados = {}, normasEstados = {};
const temNormas = uf => resumo.estados[uf]?.total != null;
const carregarEstado = uf => pedidosEstados[uf] ??= buscarJson(`locais/${uf}`).then(l => (normasEstados[uf] = preparar(l))).catch(x => { delete pedidosEstados[uf]; throw x; });
/** Baixa os estados que faltam para mostrar estas normas; um código desconhecido é ignorado. */
const carregarDeFora = ids => Promise.all([...new Set(ids.map(localDe))].filter(temNormas).map(carregarEstado));
const deOutroEstado = id => !!resumo.estados[localDe(id)];
const norma = id => normas.get(id) || estudo?.normas.get(id);

// ------------------------------------------------------------ favoritos
// Lista de identificadores, da mais recente para a mais antiga, guardada só no navegador de cada pessoa. Quem entrou na conta usa a biblioteca dela.
const favoritos = {
  // Sem armazenamento (navegação privada), a lista vale até fechar a página.
  memoria: [],
  ler() { return dentro() ? normasGuardadas() : this.aparelho(); },
  aparelho() { try { const l = JSON.parse(localStorage.getItem("favoritos") || "null"); return Array.isArray(l) ? l.filter(i => typeof i === "string") : this.memoria; } catch { return this.memoria; } },
  gravar(l) { this.memoria = l; try { localStorage.setItem("favoritos", JSON.stringify(l)); return true; } catch { return false; } },
};
function pintarEstrelas() {
  const l = favoritos.ler();
  // No topo, a estrela fica cheia quando há alguma norma guardada.
  $("ir-favoritos").classList.toggle("cheia", l.length > 0);
  $("ir-favoritos").setAttribute("aria-label", "Meus Favoritos" + (l.length ? `: ${l.length} ${l.length === 1 ? "norma" : "normas"}` : ""));
  for (const b of document.querySelectorAll("[data-favorito]")) {
    const marcada = l.includes(b.dataset.favorito);
    b.setAttribute("aria-pressed", marcada);
    if (b.title) { b.title = rotuloEstrela(marcada); b.setAttribute("aria-label", `${b.title}: ${b.dataset.nome}`); }
  }
}
async function alternarFavorito(id) {
  if (COM_CONTA && !["fora", "sem-perfil"].includes(conta.situacao)) { if (await alternar(id)) contarAcao("favoritou", norma(id)?.titulo); return; }
  const l = favoritos.ler(), tinha = l.includes(id), guardou = favoritos.gravar(tinha ? l.filter(i => i !== id) : [id, ...l]);
  pintarEstrelas();
  if (!tinha) contarAcao("favoritou", norma(id)?.titulo);
  if ($("v-favoritos").hidden) return;
  // A norma retirada continua na tela até a pessoa sair da página: dá para voltar atrás na mesma estrela.
  $("aviso-favoritos").textContent = !guardou ? AVISO_SEM_MEMORIA : tinha ? "Norma retirada. Para voltar atrás, toque de novo na estrela." : "Norma guardada de novo.";
  $("levar").hidden = !favoritos.ler().length || self !== top;
}
const AVISO_SEM_MEMORIA = "Este navegador não deixa guardar a lista. Ela vale só até você fechar a página.";
/** Normas que vieram num link de lista e ainda não estão guardadas aqui. */
const recebidas = () => [...new Set((new URLSearchParams(location.search).get("favoritos") || "").split(","))].filter(i => normas.has(i) && !favoritos.ler().includes(i));
/** Baixa o que faltar para mostrar estas normas. */
async function carregarNormas(ids) {
  await carregarPublicas();
  await carregarDeFora(ids);
  if (ids.some(i => !normas.has(i) && !deOutroEstado(i))) await carregarInternas();
}
async function pintarFavoritos() {
  $("intro-favoritos").hidden = dentro(); $("convite-conta").hidden = !COM_CONTA || conta.situacao !== "fora";
  const pedidos = new URLSearchParams(location.search).get("favoritos")?.split(",") || [];
  let ids = favoritos.ler();
  if (ids.length || pedidos.length) {
    $("aviso-favoritos").textContent = "Carregando as normas…";
    try { await carregarNormas([...ids, ...pedidos]); } catch { $("aviso-favoritos").textContent = "Não foi possível carregar as normas. Verifique a conexão e recarregue a página."; return; }
  }
  ids = favoritos.ler();
  const lista = ids.filter(i => normas.has(i)), fora = ids.length - lista.length, novas = recebidas().length;
  $("receber").hidden = !novas;
  $("t-receber").textContent = novas === 1 ? "Este link traz 1 norma que você ainda não tem na lista." : `Este link traz ${numero(novas)} normas que você ainda não tem na lista.`;
  $("aviso-favoritos").textContent = (lista.length ? `${numero(lista.length)} ${lista.length === 1 ? "norma guardada" : "normas guardadas"}.` : "Você ainda não guardou nenhuma norma.")
    + (fora ? ` ${fora === 1 ? "Outra norma não foi encontrada" : `Outras ${numero(fora)} não foram encontradas`} no acervo atual.` : "");
  $("lista-favoritos").innerHTML = lista.map(i => item(normas.get(i), [])).join("") || (novas ? "" : '<li><p>Comece pela <a href="#buscar">busca de normas</a> ou pela <a href="#trilha">trilha de estudo</a>.</p></li>');
  // Dentro de outra página, o endereço não é o do site e o link copiado não serviria.
  $("levar").hidden = !ids.length || self !== top || dentro();
}
function sairDoLink() { try { history.replaceState(null, "", location.pathname + "#favoritos"); } catch { /* sem histórico */ } }

// ------------------------------------------------------------ peças
// Cada situação tem uma forma própria, para não depender só da cor.
const FORMAS = [
  '<circle cx="8" cy="8" r="8"/><path d="m4.500 8.300 2.400 2.400 4.700-5" fill="none" stroke="#fff" stroke-width="2"/>',
  '<path d="M8 .5 16 15H0Z"/><path d="M8 5.500v4.500M8 11.800v1.600" stroke="#fff" stroke-width="1.900"/>',
  '<rect width="16" height="16" rx="3"/><path d="m4.500 4.500 7 7m0-7-7 7" stroke="#fff" stroke-width="2"/>',
  '<path d="M8 0l8 8-8 8-8-8Z"/><path d="M4.800 8h6.400" stroke="#fff" stroke-width="2"/>',
  '<circle cx="8" cy="8" r="7" fill="none" stroke-width="2" stroke-dasharray="3 2.500"/>',
];
const icone = s => `<svg class="i" viewBox="0 0 16 16" aria-hidden="true" style="fill:var(--s${s})${s === 4 ? ";stroke:var(--s4)" : ""}">${FORMAS[s]}</svg>`;
const selo = s => `<span class="sit">${icone(s)}${SITUACOES[s].nome}</span>`;
const botaoCitar = n => `<button type="button" class="texto" data-citar="${e(n.id)}">Citar em ABNT<span class="so-leitor">: ${e(n.titulo)}</span></button>`;
const BANDEIRA = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 21V4m0 0h12.500l-2.500 4.500 2.500 4.500H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
const botaoReportar = n => `<button type="button" class="texto reportar" data-reportar="${e(n.id)}" aria-haspopup="dialog">${BANDEIRA}Reportar erro<span class="so-leitor">: ${e(n.titulo)}</span></button>`;
// A estrela cheia ou vazia vem do CSS, pelo aria-pressed.
const rotuloEstrela = marcada => marcada ? "Favoritado" : "Favoritar";
const estrela = (n, comTexto) => `<button type="button" class="${comTexto ? "leve " : ""}estrela" data-favorito="${e(n.id)}" aria-pressed="${favoritos.ler().includes(n.id)}" ${comTexto ? "" : `data-nome="${e(n.titulo)}" title="${rotuloEstrela(favoritos.ler().includes(n.id))}" aria-label="${rotuloEstrela(favoritos.ler().includes(n.id))}: ${e(n.titulo)}"`}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="m12 2.800 2.800 5.900 6.400.8-4.700 4.500 1.200 6.400L12 17.300l-5.700 3.100 1.200-6.400L2.800 9.500l6.400-.8Z"/></svg>${comTexto ? '<span class="nao">Favoritar</span><span class="sim">Favoritado</span>' : ""}</button>`;
// Dentro de outra página (como na prévia), documentos de outros endereços são bloqueados: lá o link segue como link comum.
const doc = (url, titulo) => self === top && paraModal(url) ? ` data-doc="${e(titulo)}" aria-haspopup="dialog"` : "";
const linkTexto = n => n.link ? `<a href="${e(n.link)}"${doc(n.link, n.titulo)}>Abrir texto<span class="so-leitor"> de ${e(n.titulo)}</span></a>` : "";
const linkNorma = (id, reserva) => { const n = norma(id); return `<a href="#norma-${e(id)}">${e(n ? n.titulo : reserva)}</a>`; };

function destacar(texto, termos) {
  if (!termos.length) return e(texto);
  // Procura no texto sem acentos, mas marca o trecho original.
  const base = [...texto].map(c => c.normalize("NFD")[0].toLowerCase()).join("");
  if (base.length !== texto.length) return e(texto);
  const re = new RegExp(termos.filter(t => t.length > 2).map(t => t.replace(/^\d+$/, d => d.replace(/\B(?=(\d{3})+$)/g, "\\.?"))).join("|") || "$^", "g");
  let saida = "", fim = 0;
  for (const m of base.matchAll(re)) { saida += e(texto.slice(fim, m.index)) + `<mark>${e(texto.slice(m.index, m.index + m[0].length))}</mark>`; fim = m.index + m[0].length; }
  return saida + e(texto.slice(fim));
}
const cortar = (t, max = 280) => t.length > max ? t.slice(0, t.lastIndexOf(" ", max)) + "…" : t;
const dataHora = iso => new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Araguaina" });

function item(n, termos) {
  return `<li><div class="cabeca"><h2><a href="#norma-${e(n.id)}">${destacar(n.titulo, termos)}</a></h2>${estrela(n)}</div>
    ${n.apelido ? `<p class="apelido">${e(n.apelido)}</p>` : ""}
    <p>${n.ementa ? destacar(cortar(n.ementa), termos) : "<em>Ementa não informada pela fonte.</em>"}</p>
    <p class="meta">${selo(n.situacao)}<span>${e(n.orgao)}</span><span>${e(esferaDe(n))}</span></p>
    <p class="acoes">${linkTexto(n)}${botaoCitar(n)}${botaoReportar(n)}</p></li>`;
}

// ------------------------------------------------------------ painel
const soma = v => v.reduce((a, b) => a + b, 0);
const detalheSituacao = v => v.map((q, i) => q ? `${SITUACOES[i].nome}: ${numero(q)}` : "").filter(Boolean).join("\n");
const destino = f => "?" + new URLSearchParams({ ...f, ...(estado.admin ? { admin: 1 } : {}) }) + "#buscar";

/** Escala de marrons: do --cafe (a maior barra) ao --areia (a menor), um degrau para cada valor à vista. O que fica abaixo da menor barra à vista usa o tom mais claro. */
const ESCALA = [[59, 45, 21], [161, 147, 122]];
const tom = (q, vistos) => { const t = Math.min(1, vistos.filter(v => v > q).length / Math.max(1, vistos.length - 1)); return `--cor:rgb(${ESCALA[0].map((c, i) => Math.round(c + (ESCALA[1][i] - c) * t))})`; };
function barras(alvo, dados, campo, rotulo = x => x, limite = 5) {
  // "Outros temas" e "Outros atos" juntam sobras: vão para o fim, mesmo quando são numerosos.
  const resto = ([k]) => /^outros/i.test(rotulo(k)), pares = Object.entries(dados).sort((a, b) => resto(a) - resto(b)), maior = Math.max(...pares.map(([, v]) => soma(v)));
  const vistos = pares.slice(0, limite).map(([, v]) => soma(v));
  const linha = ([k, v], i) => `<li style="${inicio(i, limite)}"><a href="${e(destino({ [campo]: k }))}" data-dica="${e(rotulo(k) + "\n" + detalheSituacao(v))}"><span>${e(rotulo(k))}</span><span><i style="width:${soma(v) / maior * 100}%;${tom(soma(v), vistos)}"></i></span><b>${numero(soma(v))}</b></a></li>`;
  alvo.innerHTML = `<ul class="linhas">${pares.slice(0, limite).map(linha).join("")}</ul>` +
    (pares.length > limite ? `<details><summary>Ver os outros ${pares.length - limite}</summary><ul class="linhas">${pares.slice(limite).map(linha).join("")}</ul></details>` : "");
}

/** Os gráficos do painel se montam com a rolagem: em cada um, --p vai de 0 a 1 enquanto ele sobe na tela, e não volta. O desenho de cada parte está no CSS. */
const GRAFICOS = ["g-situacao", "g-tipo", "g-orgao", "g-temas", "g-decada"].map(id => ({ id, p: 1, alvo: 1 }));
/** Quando a parte i de n começa a surgir. */
const inicio = (i, n) => `--ini:${(Math.min(i / n, 1) * .7).toFixed(3)}`;
function montarGraficos() {
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  for (const g of GRAFICOS) { g.p = g.alvo = 0; $(g.id).style.setProperty("--p", 0); }
  acompanharGraficos();
}
function acompanharGraficos() {
  for (const g of GRAFICOS) {
    if (g.alvo === 1) continue;
    const r = $(g.id).getBoundingClientRect(); if (!r.height) continue;
    avancar(g, (innerHeight - r.top) / (r.height + innerHeight * .25));
    // Parou com o gráfico inteiro à vista, ou ele já cabia na tela: termina sozinho, para não ficar pela metade.
    clearTimeout(g.espera);
    if (r.bottom <= innerHeight + 2) g.espera = setTimeout(() => avancar(g, 1), 500);
  }
}
function avancar(g, alvo) {
  g.alvo = Math.max(g.alvo, Math.min(1, alvo));
  if (g.quadro || g.p >= g.alvo) return;
  let antes = performance.now();
  const passo = agora => {
    g.p += (g.alvo - g.p) * (1 - Math.exp(-Math.max(0, agora - antes) / 140)); antes = agora;
    if (g.alvo - g.p < .003) g.p = g.alvo;
    $(g.id).style.setProperty("--p", g.p);
    g.quadro = g.p < g.alvo ? requestAnimationFrame(passo) : 0;
  };
  g.quadro = requestAnimationFrame(passo);
}
function pintarPainel() {
  const r = estado.admin ? resumo.todas : resumo.publicas, pct = q => (q / r.total * 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 }) + "%";
  $("admin-painel").checked = estado.admin;
  $("n-admin").textContent = `(${numero(resumo.todas.total - resumo.publicas.total)} atos)`;
  $("h-sit").textContent = `${numero(r.total)} normas no acervo, por situação`;
  // O balão repete a explicação da página Sobre; na legenda, ele também abre pelo teclado.
  const dicaSituacao = (q, i) => `data-dica="${SITUACOES[i].nome}\n${numero(q)} normas, ${pct(q)}\n\n${e(SITUACOES[i].explica)}"`;
  $("g-situacao").innerHTML = `<div class="segmentos" aria-hidden="true">${r.situacao.map((q, i) => q ? `<a tabindex="-1" href="${destino({ situacao: SITUACOES[i].chave })}" style="flex:${q};background:var(--s${i})" ${dicaSituacao(q, i)}></a>` : "").join("")}</div>
    <ul class="legenda">${r.situacao.map((q, i) => `<li style="--ini:${Math.min(.85, soma(r.situacao.slice(0, i)) / r.total).toFixed(3)}"><a href="${destino({ situacao: SITUACOES[i].chave })}" ${dicaSituacao(q, i)}><b>${icone(i)}${numero(q)}</b><span>${SITUACOES[i].nome}</span></a></li>`).join("")}</ul>`;
  $("g-esfera").innerHTML = Object.keys(ESFERAS).map(k => `<a href="${destino({ esfera: k })}"><b>${numero(soma(r.esfera[k] || [0]))}</b><span>${{ federal: "Federal", estadual: "Tocantins", municipal: "Municípios" }[k]}</span><small>${{ federal: "União", estadual: "Leis e atos estaduais", municipal: `Palmas e outros ${Object.values(resumo.municipios).filter(m => m.total).length - 1} do Tocantins` }[k]}</small></a>`).join("");
  const c = resumo.projetos.casas;
  const nat = resumo.natureza;
  if (nat.referencia) $("u-referencia").textContent = `, lista de ${porExtenso(nat.referencia + "-01").slice(6)}`;
  $("g-natureza").innerHTML = `<a href="#unidades"><b>${numero(nat.unidades)}</b><span>Unidades de conservação</span><small>${numero(nat.tocantins)} no Tocantins, com o ato que criou cada uma</small></a><a href="#especies"><b>${numero(nat.especies)}</b><span>Espécies ameaçadas</span><small>Animais, plantas e fungos das listas oficiais</small></a>`;
  $("t-proj").textContent = `${numero(resumo.projetos.total)} projetos sobre meio ambiente estão em debate: ${Object.keys(CASAS).filter(k => c[k]).map(k => `${numero(c[k])} ${k === "senado" ? "no" : "na"} ${CASAS[k]}`).join("; ")}. Ainda não são leis, e você pode opinar.`;
  barras($("g-tipo"), r.tipo, "tipo");
  barras($("g-orgao"), r.orgao, "orgao");
  barras($("g-temas"), r.temas, "tema", t => resumo.temas[t]);
  const decadas = {};
  for (const [a, q] of Object.entries(r.ano)) decadas[Math.floor(a / 10) * 10] = (decadas[Math.floor(a / 10) * 10] || 0) + q;
  const antigas = Object.entries(decadas).reduce((q, [d, n]) => q + (d < 1930 ? n : 0), 0);
  const lista = []; for (let d = 1930; d <= Math.max(...Object.keys(decadas)); d += 10) lista.push([d, decadas[d] || 0]);
  const maior = Math.max(...lista.map(x => x[1])), vistos = [...(antigas ? [antigas] : []), ...lista.map(x => x[1])];
  $("g-decada").innerHTML = `<ul class="colunas">${antigas ? `<li style="${inicio(0, 1)}"><a href="${destino({ ate: 1929 })}" aria-label="Antes de 1930: ${numero(antigas)} normas" data-dica="Antes de 1930\n${numero(antigas)} normas">${numero(antigas)}<i style="--alto:${antigas / maior * 84}%;${tom(antigas, vistos)}"></i><span>Antes</span></a></li>` : ""}${lista.map(([d, q], i) => `<li style="${inicio(i + 1, lista.length + 1)}"><a href="${destino({ de: d, ate: d + 9 })}" aria-label="De ${d} a ${d + 9}: ${numero(q)} normas" data-dica="${d} a ${d + 9}\n${numero(q)} normas">${numero(q)}<i style="--alto:${q / maior * 84}%;${tom(q, vistos)}"></i><span><u>${String(d).slice(0, 2)}</u>${String(d).slice(2)}</span></a></li>`).join("")}</ul>`;
  const tabela = (titulo, dados, rotulo) => `<div class="rolagem" tabindex="0" role="region" aria-label="${titulo}"><table><caption>${titulo}</caption><thead><tr><th scope="col">Nome</th>${SITUACOES.map(s => `<th scope="col" class="n">${s.nome}</th>`).join("")}<th scope="col" class="n">Total</th></tr></thead><tbody>${Object.entries(dados).map(([k, v]) => `<tr><th scope="row">${e(rotulo(k))}</th>${v.map(q => `<td class="n">${numero(q)}</td>`).join("")}<td class="n"><b>${numero(soma(v))}</b></td></tr>`).join("")}</tbody></table></div>`;
  $("g-tabela").innerHTML = tabela("Por esfera", r.esfera, k => ESFERAS[k]) + tabela("Por tipo", r.tipo, k => k) + tabela("Por órgão", r.orgao, k => k) + tabela("Por tema", r.temas, k => resumo.temas[k]);
}

// ------------------------------------------------------------ busca
function lerEndereco() {
  const p = new URLSearchParams(location.search);
  for (const c of CAMPOS) estado.filtros[c] = p.get(c) || "";
  estado.filtros.ordem = p.get("ordem") || "relevancia";
  if (!resumo.municipios[estado.filtros.municipio]) estado.filtros.municipio = "";
  estado.admin = p.get("admin") === "1";
}
function gravarEndereco() {
  const p = new URLSearchParams();
  for (const c of CAMPOS) if (estado.filtros[c]) p.set(c, estado.filtros[c]);
  if (estado.filtros.ordem !== "relevancia") p.set("ordem", estado.filtros.ordem);
  if (estado.admin) p.set("admin", 1);
  try { history.replaceState(null, "", (p.size ? "?" + p : location.pathname) + location.hash); } catch { /* sem histórico: segue sem link próprio */ }
}
function opcoes(id, itens, vazio) {
  $(id).innerHTML = `<option value="">${vazio}</option>` + itens.map(([v, t]) => `<option value="${e(v)}">${e(t)}</option>`).join("");
}
function preencherFiltros() {
  const chaves = d => Object.keys(d).sort((a, b) => a.localeCompare(b, "pt-BR")).map(k => [k, k]);
  // "f-" são os filtros da busca; "a-", os da busca avançada na primeira página.
  for (const f of ["f-", "a-"]) {
    opcoes(f + "esfera", Object.entries(ESFERAS), "Todas");
    opcoes(f + "situacao", SITUACOES.map(s => [s.chave, s.nome]), "Todas");
    opcoes(f + "tipo", chaves(resumo.todas.tipo), "Todos");
    opcoes(f + "orgao", chaves(resumo.todas.orgao), "Todos");
    // Palmas vem primeiro; municípios sem lei ambiental encontrada e os que não aceitam consulta ficam em grupos à parte, com o link oficial.
    const lista = Object.entries(resumo.municipios).sort((a, b) => (b[0] === "palmas") - (a[0] === "palmas") || a[1].nome.localeCompare(b[1].nome, "pt-BR"));
    const grupo = (nome, l) => l.length ? `<optgroup label="${nome}">${l.map(([v, m]) => `<option value="${v}">${e(m.nome)}</option>`).join("")}</optgroup>` : "";
    $(f + "municipio").innerHTML = '<option value="">Todos</option>' + grupo("Com normas no acervo", lista.filter(([, m]) => m.total)) + grupo("Nenhuma lei ambiental encontrada", lista.filter(([, m]) => m.total === 0)) + grupo("Só no portal oficial", lista.filter(([, m]) => m.total == null));
    opcoes(f + "tema", Object.entries(resumo.temas).sort((a, b) => a[1].localeCompare(b[1], "pt-BR")), "Todos");
  }
}
function mostrarFiltros() {
  $("q").value = estado.filtros.q || "";
  for (const c of CAMPOS.slice(1)) $("f-" + c).value = estado.filtros[c] || "";
  $("ordem").value = estado.filtros.ordem;
  $("f-admin").checked = estado.admin;
  travarFiltros("f-");
}
// O município já define a esfera e o órgão: os dois campos ficam desligados para não esvaziar a busca.
function travarFiltros(f) {
  const tem = !!$(f + "municipio").value;
  for (const c of ["esfera", "orgao"]) { $(f + c).disabled = tem; if (tem) $(f + c).value = ""; }
}
async function pesquisar() {
  gravarEndereco();
  const ativos = CAMPOS.slice(1).filter(c => estado.filtros[c]).length + estado.admin;
  $("n-filtros").textContent = ativos ? `(${ativos} em uso)` : "";
  if (!publicas || (estado.admin && !internas)) $("contagem").textContent = "Carregando as normas…";
  const pedido = pesquisar.vez = (pesquisar.vez || 0) + 1;
  try { await Promise.all([carregarPublicas(), estado.admin && carregarInternas()]); }
  catch { $("contagem").textContent = "Não foi possível carregar as normas. Verifique a conexão e tente de novo."; return; }
  if (pedido !== pesquisar.vez) return;
  estado.achados = filtrar(estado.admin ? [...publicas, ...internas] : publicas, estado.filtros);
  estado.mostrar = 20;
  listar();
  contarBusca("", estado.filtros.q, estado.achados.length);
}
const baixarCsv = (lista, nome) => baixarPlanilha(csv(lista, resumo.temas), nome);
function baixarPlanilha(texto, nome) {
  contarAcao("planilha", nome);
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([texto], { type: "text/csv" })); a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function listar() {
  const total = estado.achados.length, termos = termosDe(estado.filtros.q || "");
  $("contagem").textContent = total ? `${numero(total)} ${total === 1 ? "norma encontrada" : "normas encontradas"}` : "Nenhuma norma encontrada. Tente menos palavras ou retire algum filtro.";
  $("resultados").innerHTML = estado.achados.slice(0, estado.mostrar).map(n => item(n, termos)).join("");
  $("mais").hidden = total <= estado.mostrar;
  $("csv").hidden = !total;
  avisarMunicipio();
  avisarOcultos();
  sugerirProjetos();
}
/** Diz de onde vieram as normas do município escolhido e o que pode faltar. */
function avisarMunicipio() {
  const { municipio } = estado.filtros, m = resumo.municipios[municipio], alvo = $("lugar");
  alvo.hidden = !m;
  if (!m) return;
  const casa = /\.gov\.br/.test(m.link) ? "prefeitura" : "câmara";
  alvo.innerHTML = municipio === "palmas" ? "<p><b>Palmas:</b> as normas foram incluídas à mão e não são a lista completa, porque os sistemas do município não aceitam consulta automática.</p>"
    : m.total && !m.lido ? `<p><b>${e(m.nome)}:</b> as normas foram incluídas à mão e não são a lista completa, porque o portal do município ainda não foi lido.</p><p class="acoes"><a href="${e(m.link)}">Abrir o portal da ${casa}<span class="so-leitor"> de ${e(m.nome)}</span></a></p>`
    : m.total == null ? `<p><b>${e(m.nome)}:</b> ainda não reunimos as leis deste município. O portal oficial recusa a consulta automática, está fora do ar, não traz as leis em lista ou ainda não foi lido.</p><p class="acoes"><a class="botao" href="${e(m.link)}">Abrir o portal da ${casa}<span class="so-leitor"> de ${e(m.nome)}</span></a></p>`
    : `<p><b>${e(m.nome)}:</b> ${m.total ? "normas lidas" : "nenhuma lei ambiental encontrada"} no portal da ${casa}${m.lido ? ` em ${dataHora(m.lido)}` : ""}. Pode faltar norma que não foi cadastrada nele.</p><p class="acoes"><a href="${e(m.link)}">Pesquisar no portal da ${casa}<span class="so-leitor"> de ${e(m.nome)}</span></a></p>`;
}
// Um tipo pode existir só entre os atos internos, que ficam ocultos: sem o aviso, a busca pareceria vazia.
function avisarOcultos() {
  const { tipo } = estado.filtros, conta = r => soma(r.tipo[tipo] || [0]), n = tipo && !estado.admin && !estado.filtros.municipio ? conta(resumo.todas) - conta(resumo.publicas) : 0;
  $("ocultos").hidden = !n;
  if (n) $("ocultos").innerHTML = `${n === 1 ? "Há 1 ato interno deste tipo que está oculto" : `Há ${numero(n)} atos internos deste tipo que estão ocultos`} (rotinas do órgão, nomeações). <a href="${e("?" + new URLSearchParams(Object.entries({ ...estado.filtros, admin: 1 }).filter(([, v]) => v)) + "#buscar")}">Mostrar também</a>`;
}
// Quem busca uma norma também descobre os projetos sobre o mesmo assunto.
async function sugerirProjetos() {
  const { q, tema } = estado.filtros, vez = pesquisar.vez, alvo = $("tambem-projetos");
  alvo.hidden = true;
  if (!q && !tema || estado.filtros.municipio) return;
  try { await carregarProjetos(); } catch { return; }
  if (vez !== pesquisar.vez) return;
  const n = filtrarProjetos(projetos, { q, tema }).length;
  if (!n) return;
  alvo.innerHTML = `${n === 1 ? "Há também 1 projeto de lei em discussão" : `Há também ${numero(n)} projetos de lei em discussão`} sobre isso. <a href="${e(destinoProjetos({ q, tema }))}">Ver ${n === 1 ? "o projeto" : "os projetos"}</a>`;
  alvo.hidden = false;
}

// ------------------------------------------------------------ outros estados
// Busca à parte: nada daqui entra na contagem nem na busca do acervo.
const CAMPOS_ESTADO = ["uf", "q", "tema", "situacao", "de", "ate", "ordem"];
const filtroEstado = { mostrar: 20, achados: [] };
const destinoEstados = f => "?" + new URLSearchParams(Object.entries(f).filter(([, v]) => v).map(([k, v]) => ["e-" + k, v])) + "#estados";
async function pintarEstados() {
  const lista = Object.entries(resumo.estados).sort((a, b) => a[1].nome.localeCompare(b[1].nome, "pt-BR")), com = lista.filter(([, l]) => l.total), sem = lista.filter(([, l]) => !l.total);
  if (!$("e-uf").options.length) {
    const grupo = (nome, l) => `<optgroup label="${nome}">${l.map(([v, x]) => `<option value="${v}">${e(x.nome)}</option>`).join("")}</optgroup>`;
    $("e-uf").innerHTML = '<option value="">Escolha um estado</option>' + grupo("Com busca nesta página", com) + grupo("Só no portal oficial", sem);
    opcoes("e-tema", Object.entries(resumo.temas).sort((a, b) => a[1].localeCompare(b[1], "pt-BR")), "Todos");
    opcoes("e-situacao", SITUACOES.map(s => [s.chave, s.nome]), "Todas");
    $("e-com").innerHTML = com.map(([k, l]) => `<li><a href="?e-uf=${k}#estados">${e(l.nome)}</a> <span>${numero(l.total)} normas</span></li>`).join("");
    $("e-sem").innerHTML = sem.map(([, l]) => `<li><a href="${e(l.link)}">${e(l.nome)}</a></li>`).join("");
  }
  const p = new URLSearchParams(location.search);
  for (const c of CAMPOS_ESTADO) filtroEstado[c] = p.get("e-" + c) || "";
  if (!resumo.estados[filtroEstado.uf]) filtroEstado.uf = "";
  for (const c of CAMPOS_ESTADO) $("e-" + c).value = filtroEstado[c] || (c === "ordem" ? "relevancia" : "");
  await buscarEstado();
}
async function buscarEstado() {
  const { uf, q } = filtroEstado, l = resumo.estados[uf], pronto = !!l && temNormas(uf), vez = buscarEstado.vez = (buscarEstado.vez || 0) + 1;
  const ativos = ["uf", "tema", "situacao", "de", "ate"].filter(c => filtroEstado[c]).length;
  $("n-filtros-estados").textContent = ativos ? `(${ativos} em uso)` : "";
  $("e-escolha").hidden = !!l; $("e-barra").hidden = !pronto; $("e-aviso").hidden = !l;
  filtroEstado.achados = []; filtroEstado.mostrar = 20;
  $("n-estados").textContent = l ? pronto ? "Carregando as normas…" : `${l.nome}: consulte o portal oficial.` : q || ativos ? "Escolha um estado nos filtros para ver as normas." : "";
  if (l) $("e-aviso").innerHTML = pronto
    ? `<p><b>${e(l.nome)}:</b> ${l.decretos ? "leis e decretos lidos" : "só leis, lidas"} no sistema oficial em ${dataHora(l.lido)}. Pode faltar norma que o estado não cadastrou.${l.ate && l.ate < new Date(l.lido).getFullYear() - 2 ? ` <b>Atenção:</b> a norma ambiental mais nova nesse sistema é de ${l.ate}. Procure as posteriores no portal oficial.` : ""}</p><p class="acoes"><a href="${e(l.link)}">Pesquisar no portal oficial<span class="so-leitor"> de ${e(l.nome)}</span></a></p>`
    : `<p><b>${e(l.nome)}:</b> ainda não reunimos as normas deste estado. O portal não oferece consulta automática ou a recusou.</p><p class="acoes"><a class="botao" href="${e(l.link)}">Abrir o portal oficial<span class="so-leitor"> de ${e(l.nome)}</span></a></p>`;
  if (pronto) {
    try { await carregarEstado(uf); } catch { if (vez === buscarEstado.vez) $("n-estados").textContent = "Não foi possível carregar as normas. Verifique a conexão e tente de novo."; return; }
    if (vez !== buscarEstado.vez) return;
    filtroEstado.achados = filtrar(normasEstados[uf], { ...filtroEstado, q });
    contarBusca("outros estados", q, filtroEstado.achados.length);
  }
  listarEstado();
}
function listarEstado() {
  const { uf, q, achados, mostrar } = filtroEstado, total = achados.length;
  if (temNormas(uf)) $("n-estados").textContent = total ? `${numero(total)} ${total === 1 ? "norma encontrada" : "normas encontradas"}` : "Nenhuma norma encontrada. Tente menos palavras ou retire algum filtro.";
  $("lista-estados").innerHTML = achados.slice(0, mostrar).map(n => item(n, termosDe(q))).join("");
  $("mais-estados").hidden = total <= mostrar; $("csv-estados").hidden = !total;
}
function mudarEstados() {
  for (const c of CAMPOS_ESTADO) filtroEstado[c] = $("e-" + c).value.trim();
  try { history.replaceState(null, "", destinoEstados({ ...Object.fromEntries(CAMPOS_ESTADO.map(c => [c, filtroEstado[c]])), ordem: filtroEstado.ordem === "relevancia" ? "" : filtroEstado.ordem })); } catch { /* sem histórico: segue sem link próprio */ }
  buscarEstado();
}

// ------------------------------------------------------------ projetos de lei
const CAMPOS_PROJETO = ["q", "casa", "fase", "tema", "muda", "ordem"];
const filtroProjetos = { mostrar: 20 };
const destinoProjetos = f => "?" + new URLSearchParams(Object.entries(f).filter(([, v]) => v).map(([k, v]) => ["p-" + k, v])) + "#projetos";
function itemProjeto(p, termos) {
  const u = enderecos(p), oculto = `<span class="so-leitor">: ${e(p.titulo)}</span>`;
  return `<li><h3>${destacar(p.titulo, termos)}</h3><p>${destacar(p.ementa, termos)}</p>
    ${p.muda.length ? `<p class="muda">Quer mudar: ${p.muda.map(i => { const n = norma(i); return `<a href="#norma-${e(i)}">${e(n ? n.titulo.replace(/,? de .*/, "") : i)}</a>${resumo.apelidos[i] ? ` (${e(resumo.apelidos[i])})` : ""}`; }).join("; ")}</p>` : ""}
    <p class="meta"><span class="sit">${FASES[p.fase]}</span><span>${CASAS[p.casa]}</span>${p.situacao ? `<span>Situação oficial: ${e(p.situacao === p.situacao.toUpperCase() ? p.situacao.charAt(0) + p.situacao.slice(1).toLowerCase() : p.situacao)}</span>` : ""}<span>Último andamento: ${p.movimento.split("-").reverse().join("/")}</span></p>
    <p class="acoes">${u.opinar ? `<a class="realce" href="${e(u.opinar)}">${u.canal}${oculto}</a>` : ""}<a href="${e(u.pagina)}">Acompanhar na página oficial${oculto}</a>${p.texto && p.texto !== u.pagina ? `<a href="${e(p.texto)}"${doc(p.texto, p.titulo)}>Ler o projeto${oculto}</a>` : ""}</p></li>`;
}
function lerEnderecoProjetos() {
  const p = new URLSearchParams(location.search);
  for (const c of CAMPOS_PROJETO) filtroProjetos[c] = p.get("p-" + c) || "";
}
async function pintarProjetos() {
  $("n-projetos").textContent = "Carregando os projetos…";
  // As normas entram para mostrar o nome da lei que cada projeto quer mudar.
  try { await Promise.all([carregarProjetos(), carregarPublicas()]); } catch { $("n-projetos").textContent = "Não foi possível carregar os projetos. Verifique a conexão e tente de novo."; return; }
  if (!$("p-casa").options.length) {
    opcoes("p-casa", Object.entries(CASAS).filter(([k]) => resumo.projetos.casas[k]), "Todas as Casas");
    opcoes("p-fase", FASES.map((n, i) => [i, n]).filter(([i]) => projetos.some(p => p.fase === i)), "Todas");
    opcoes("p-tema", Object.entries(resumo.temas).filter(([k]) => projetos.some(p => p.temas.includes(k))).sort((a, b) => a[1].localeCompare(b[1], "pt-BR")), "Todos");
  }
  lerEnderecoProjetos();
  $("pq").value = filtroProjetos.q; $("p-ordem").value = filtroProjetos.ordem || "movimento";
  for (const c of ["casa", "fase", "tema"]) $("p-" + c).value = filtroProjetos[c];
  filtroProjetos.mostrar = 20; listarProjetos();
}
function listarProjetos() {
  const achados = filtrarProjetos(projetos, filtroProjetos), termos = termosDe(filtroProjetos.q), alvo = filtroProjetos.muda && norma(filtroProjetos.muda);
  $("n-projetos").textContent = achados.length ? `${numero(achados.length)} ${achados.length === 1 ? "projeto encontrado" : "projetos encontrados"}` : "Nenhum projeto encontrado. Tente menos palavras ou retire algum filtro.";
  const ativos = ["casa", "fase", "tema", "muda"].filter(c => filtroProjetos[c]).length;
  $("n-filtros-projetos").textContent = ativos ? `(${ativos} em uso)` : "";
  $("p-muda").hidden = !alvo;
  $("p-muda").innerHTML = alvo ? `Só projetos que querem mudar a ${linkNorma(alvo.id)}.` : "";
  $("lista-projetos").innerHTML = achados.slice(0, filtroProjetos.mostrar).map(p => itemProjeto(p, termos)).join("");
  $("mais-projetos").hidden = achados.length <= filtroProjetos.mostrar;
  contarBusca("projetos de lei", filtroProjetos.q, achados.length);
}
function mudarProjetos() {
  filtroProjetos.q = $("pq").value.trim(); filtroProjetos.ordem = $("p-ordem").value === "novos" ? "novos" : "";
  for (const c of ["casa", "fase", "tema"]) filtroProjetos[c] = $("p-" + c).value;
  filtroProjetos.mostrar = 20;
  try { history.replaceState(null, "", destinoProjetos(Object.fromEntries(CAMPOS_PROJETO.map(c => [c, filtroProjetos[c]])))); } catch { /* sem histórico: segue sem link próprio */ }
  if (projetos) listarProjetos();
}
async function projetosDaNorma(id) {
  try { await carregarProjetos(); } catch { return; }
  const n = filtrarProjetos(projetos, { muda: id }), alvo = $("projetos-da-norma");
  if (!alvo || location.hash !== "#norma-" + id || !n.length) return;
  alvo.innerHTML = `<h2>Projetos que querem mudar esta norma</h2><p>${n.length === 1 ? "Há 1 projeto de lei em discussão" : `Há ${numero(n.length)} projetos de lei em discussão`}. ${n.length > 3 ? "Os de andamento mais recente:" : ""}</p>
    <ul class="relacoes">${n.slice(0, 3).map(p => `<li><b>${e(p.titulo)}</b>, ${CASAS[p.casa]}: ${e(cortar(p.ementa, 180))}</li>`).join("")}</ul><p class="acoes"><a class="botao leve" href="${e(destinoProjetos({ muda: id }))}">Ver ${n.length === 1 ? "o projeto" : "os projetos"} e participar</a></p>`;
  alvo.hidden = false;
}

// ------------------------------------------------------------ unidades de conservação e espécies ameaçadas
// Duas listas com o mesmo funcionamento. Os campos da tela têm o prefixo da lista ("u-" ou "s-"), e o endereço da página usa os mesmos nomes.
function criarLista({ vista, prefixo, campos, padrao, um, muitos, vazio, carregar, filtrar, opcoesDe, item, coluna }) {
  const l = { f: {}, achados: [], mostrar: 20, dados: null }, el = c => $(prefixo + c), todos = ["q", ...campos, "ordem"].filter(c => el(c));
  const abrir = f => "?" + new URLSearchParams(Object.entries(f).filter(([, v]) => v).map(([k, v]) => [prefixo + k, v])) + "#" + vista;
  const listar = () => {
    const total = l.achados.length;
    el("contagem").textContent = total ? `${numero(total)} ${total === 1 ? um : muitos}` : vazio;
    const ativos = campos.filter(c => l.f[c]).length;
    el("ativos").textContent = ativos ? `(${ativos} em uso)` : "";
    el("lista").innerHTML = l.achados.slice(0, l.mostrar).map(x => item(x, termosDe(l.f.q))).join("");
    el("mais").hidden = total <= l.mostrar; el("csv").hidden = !total;
  };
  const buscar = () => {
    l.mostrar = 20; l.achados = filtrar(l.dados, l.f);
    const n = l.f.norma && norma(l.f.norma);
    el("norma").hidden = !n; el("norma").innerHTML = n ? `Só o que está ligado a: ${linkNorma(n.id)}. <button type="button" class="texto">Ver todas</button>` : "";
    listar();
    contarBusca(vista === "unidades" ? "unidades de conservação" : "espécies ameaçadas", l.f.q, l.achados.length);
  };
  const mudou = () => {
    for (const c of todos) l.f[c] = el(c).value.trim();
    if (l.f.ordem === padrao) l.f.ordem = "";
    try { history.replaceState(null, "", abrir(l.f)); } catch { /* sem histórico: segue sem link próprio */ }
    l.endereco = location.search;
    if (l.dados) buscar();
  };
  const limpar = () => { for (const c of ["q", ...campos]) if (el(c)) el(c).value = ""; l.f.norma = ""; mudou(); el("q").focus(); };
  return {
    abrir, /* a lista na tela é a do endereço atual? */ get pronta() { return l.achados.length > 0 && l.endereco === location.search; }, get estado() { return l; },
    async pintar() {
      el("contagem").textContent = "Carregando…";
      const p = new URLSearchParams(location.search); l.endereco = location.search;
      // A norma só é necessária para dizer o nome dela quando a lista vem filtrada por uma.
      try { await Promise.all([l.dados ? 0 : carregar().then(d => { l.dados = d; }), p.get(prefixo + "norma") ? Promise.all([carregarPublicas(), carregarDeFora([p.get(prefixo + "norma")])]) : 0]); }
      catch { el("contagem").textContent = "Não foi possível carregar a lista. Verifique a conexão e tente de novo."; return; }
      for (const [c, [itens, rotulo]] of Object.entries(opcoesDe(l.dados))) if (!el(c).options.length) opcoes(prefixo + c, itens, rotulo);
      for (const c of [...campos, "q", "ordem"]) l.f[c] = p.get(prefixo + c) || "";
      for (const c of todos) { el(c).value = l.f[c] || (c === "ordem" ? padrao : ""); if (el(c).value !== l.f[c]) l.f[c] = ""; } // um valor inventado no endereço é ignorado
      buscar();
    },
    ligar() {
      let espera;
      el("q").oninput = () => { clearTimeout(espera); espera = setTimeout(mudou, 250); };
      el("form").onsubmit = ev => { ev.preventDefault(); clearTimeout(espera); mudou(); };
      for (const c of todos) if (c !== "q") el(c).onchange = mudou;
      el("limpar").onclick = () => { clearTimeout(espera); limpar(); };
      el("norma").onclick = ev => { if (ev.target.closest("button")) limpar(); };
      el("mais").onclick = () => { const de = l.mostrar; l.mostrar += 20; listar(); const h = el("lista").children[de]?.querySelector("h2"); if (h) { h.tabIndex = -1; h.focus(); } };
      el("csv").onclick = () => baixarPlanilha(planilha(coluna.map(x => x[0]), l.achados.map(x => coluna.map(c => c[1](x)))), `a-cervo-${vista}.csv`);
    },
  };
}
const emOrdem = l => [...new Set(l)].sort((a, b) => a.localeCompare(b, "pt-BR")).map(x => [x, x]), simNao = x => x ? "sim" : "não";
const nomesUf = u => u.ufs.map(x => ESTADOS[x] || x).join(", ");
const area = u => u.area ? `${numero(u.area)} ha` : "não informada";
const unidades = criarLista({
  vista: "unidades", prefixo: "u-", campos: ["uf", "categoria", "grupo", "bioma", "esfera", "norma"], padrao: "recentes", um: "unidade encontrada", muitos: "unidades encontradas",
  vazio: "Nenhuma unidade encontrada. Tente menos palavras ou retire algum filtro.",
  carregar: () => buscarJson("unidades").then(d => d.itens.map(x => paraUnidade(x, d.categorias))), filtrar: filtrarUnidades,
  opcoesDe: l => ({ uf: [Object.entries(ESTADOS).sort((a, b) => a[1].localeCompare(b[1], "pt-BR")), "Todos"], categoria: [emOrdem(l.map(u => u.tipo)), "Todas"], grupo: [emOrdem(l.map(u => u.grupo)), "Todos"],
    bioma: [emOrdem(l.map(u => u.bioma)), "Todos"], esfera: [ESFERAS_UC.map(x => [x, x]), "Todas"] }),
  item: (u, termos) => `<li><h2>${destacar(u.nome, termos)}</h2>
    <p class="meta"><span><b>${e(u.tipo)}</b></span><span>${e(u.grupo)}</span><span>${e(nomesUf(u))}</span><span>${ESFERAS_UC[u.esfera]}</span><span>${e(u.bioma)}</span><span>Área: ${area(u)}</span></p>
    <p>${u.municipios.includes(",") ? "Municípios" : "Município"}: ${destacar(cortar(u.municipios, 220), termos)}</p>
    <p>Ato de criação: ${u.norma ? `<a href="#norma-${e(u.norma)}">${e(u.ato)}</a>` : u.link ? `<a href="${e(u.link)}">${destacar(u.ato, termos)}</a> <span class="nota">(${u.origem})</span>` : `${destacar(u.ato, termos)} <span class="nota">(texto não encontrado)</span>`}</p>
    <p class="meta"><span>Plano de manejo: ${simNao(u.plano)}</span><span>Conselho gestor: ${simNao(u.conselho)}</span><span>Gestão: ${e(u.orgao)}</span></p></li>`,
  coluna: [["Unidade", u => u.nome], ["Categoria", u => u.tipo], ["Grupo", u => u.grupo], ["Estado", u => u.ufs.join(", ")], ["Municípios", u => u.municipios], ["Esfera", u => ESFERAS_UC[u.esfera]], ["Bioma", u => u.bioma],
    ["Área (ha)", u => u.area || ""], ["Ano de criação", u => u.ano || ""], ["Ato de criação", u => u.ato], ["Link do ato", u => u.norma ? location.href.split(/[?#]/)[0] + "#norma-" + u.norma : u.link], ["Plano de manejo", u => simNao(u.plano)], ["Conselho gestor", u => simNao(u.conselho)], ["Órgão gestor", u => u.orgao], ["Código no CNUC", u => u.codigo]],
});
const especies = criarLista({
  vista: "especies", prefixo: "s-", campos: ["grupo", "risco", "norma"], um: "espécie encontrada", muitos: "espécies encontradas",
  vazio: "Nenhuma espécie encontrada. Se você usou o nome popular, tente o científico: é o único que as listas oficiais trazem.",
  carregar: () => buscarJson("especies").then(d => d.itens.map(x => paraEspecie(x, d))), filtrar: filtrarEspecies,
  opcoesDe: l => ({ grupo: [emOrdem(l.map(x => x.grupo)), "Todos"], risco: [RISCOS, "Todas"] }),
  item: (x, termos) => `<li><h2><i lang="la">${destacar(x.nome, termos)}</i></h2>${x.popular ? `<p class="apelido">${destacar(x.popular[0].toUpperCase() + x.popular.slice(1), termos)}</p>` : ""}
    <p class="meta"><span><b>${RISCOS[x.risco][1]}</b> (${RISCOS[x.risco][0]})</span><span>${e(x.grupo)}</span><span>Família: ${destacar(x.familia, termos)}</span>${x.ordemBio ? `<span>Ordem: ${destacar(x.ordemBio, termos)}</span>` : ""}</p>
    ${x.norma ? `<p class="acoes"><a href="#norma-${e(x.norma)}">Ver a portaria da lista<span class="so-leitor">: ${e(x.nome)}</span></a></p>` : ""}</li>`,
  coluna: [["Espécie", x => x.nome], ["Nome popular", x => x.popular], ["Grupo", x => x.grupo], ["Ordem", x => x.ordemBio], ["Família", x => x.familia], ["Categoria de risco", x => `${RISCOS[x.risco][1]} (${RISCOS[x.risco][0]})`], ["Ano da lista", x => x.anoLista]],
});
const LISTAS = { unidades, especies };

// ------------------------------------------------------------ página da norma
const RELACOES = { "revoga": "Esta norma revoga", "revoga em parte": "Esta norma revoga em parte", "altera": "Esta norma altera", "regulamenta": "Esta norma regulamenta",
  "revogada por": "Revogada por", "revogada em parte por": "Revogada em parte por", "alterada por": "Alterada por", "regulamentada por": "Regulamentada por" };
const ORDEM_RELACOES = ["revogada por", "revogada em parte por", "alterada por", "regulamentada por", "revoga", "revoga em parte", "altera", "regulamenta"];

/** Palavras-chave da norma: cada uma abre a busca. Fica de fora a que só encontraria a própria norma. */
function chaves(n) {
  const fora = deOutroEstado(n.id), uf = localDe(n.id), universo = fora ? normasEstados[uf] : estado.admin && internas ? [...publicas, ...internas] : publicas;
  const lista = palavrasChave(n, resumo.temas, b => filtrar(universo, b).some(x => x.id !== n.id));
  return lista.length ? `<ul class="chaves" aria-label="Palavras-chave">${lista.map(p => `<li><a href="${e(fora ? destinoEstados({ uf, ...p.busca }) : destino(p.busca))}">${e(p.nome)}</a></li>`).join("")}</ul>` : "";
}

async function abrirNorma(id) {
  const alvo = $("v-norma");
  alvo.innerHTML = '<p role="status">Carregando a norma…</p>';
  try {
    await Promise.all([carregarPublicas(), carregarEstudo()]);
    // Atos administrativos só são baixados se forem necessários.
    await carregarDeFora([id]);
    if (!deOutroEstado(id) && !normas.has(id) || normas.get(id)?.relacoes.some(r => r[1] && !normas.has(r[1]))) await carregarInternas();
  } catch { alvo.innerHTML = '<h1 tabindex="-1">Não foi possível carregar</h1><p>Verifique a conexão e recarregue a página.</p>'; return; }
  if (location.hash !== "#norma-" + id) return;
  const n = norma(id);
  if (!n) { alvo.innerHTML = '<h1 tabindex="-1">Norma não encontrada</h1><p>O endereço pode ter mudado. <a href="#buscar">Volte para a busca</a>.</p>'; return; }
  contarPagina("/norma/" + id, n.titulo);
  const s = SITUACOES[n.situacao], licao = estudo.trilha.flatMap(m => m.normas).find(x => x.id === id);
  const grupos = ORDEM_RELACOES.map(r => [r, n.relacoes.filter(x => x[0] === r)]).filter(g => g[1].length);
  alvo.innerHTML = `<p>${voltar(origem.norma || (deOutroEstado(id) ? "estados" : "buscar"))}</p>
    <h1 tabindex="-1">${e(n.titulo)}</h1>${n.apelido ? `<p class="apelido">${e(n.apelido)}</p>` : ""}${chaves(n)}
    <div class="quadro">${selo(n.situacao)}<p>${s.explica}</p>${n.detalhe ? `<p class="nota">${n.marcas.includes("i") ? "" : "Observação: "}${e(n.detalhe)}</p>` : ""}
      <p class="convite">${[1, 4].includes(n.situacao) ? "Sabe se esta norma foi revogada ou continua valendo? Conte para nós." : "Encontrou algo errado nesta página?"} <span class="com-ponto">${botaoReportar(n)}.</span></p></div>
    <p class="ementa">${n.ementa ? e(n.ementa) : "<em>Ementa não informada pela fonte.</em>"}</p>
    ${n.marcas.includes("d") ? '<p class="nota">Descrição escrita para o <span class="nome">a-Cervo</span>. Não é a ementa oficial.</p>' : ""}
    <p class="acoes">${n.link ? `<a class="botao" href="${e(n.link)}"${doc(n.link, n.titulo)}>Abrir texto</a>` : ""}${estrela(n, true)}<button type="button" class="leve" data-citar="${e(n.id)}">Citar em ABNT</button><button type="button" class="leve" id="copiar-link">Copiar link desta página</button></p>
    <p class="nota">${n.link ? "O link é o informado pela fonte e pode ter mudado de endereço. Se não abrir:" : "A fonte não informa link para o texto."} <a href="https://www.google.com/search?q=${encodeURIComponent(`"${n.titulo}"`)}">procure esta norma na web</a> e prefira páginas .gov.br ou .leg.br.</p>
    ${licao ? `<div class="quadro"><h2>Para começar a estudar</h2><p>${e(licao.resumo)}</p><p><b>O que observar:</b> ${e(licao.observe)}</p><p class="nota">Resumo introdutório, sem revisão. Leia o texto da norma.</p></div>` : ""}
    <h2>Relações com outras normas</h2>
    ${grupos.length ? grupos.map(([r, lista]) => `<div><h3>${RELACOES[r]}</h3><ul class="relacoes">${lista.map(x => { const o = x[1] && norma(x[1]); return `<li>${o ? linkNorma(x[1]) + `<span class="sit">${icone(o.situacao)}${SITUACOES[o.situacao].nome}</span>` : e(x[2] || x[1])}</li>`; }).join("")}</ul></div>`).join("") : "<p>Nenhuma relação registrada neste acervo. Isso não garante que não existam alterações.</p>"}
    ${n.marcas.includes("u") ? `<div class="quadro"><h2>Unidade de conservação</h2><p>Esta norma criou uma ou mais unidades do cadastro nacional.</p><p class="acoes"><a class="botao leve" href="${e(unidades.abrir({ norma: id }))}">Ver a unidade</a></p></div>` : ""}
    ${n.marcas.includes("e") ? `<div class="quadro"><h2>Lista de espécies ameaçadas</h2><p>Esta portaria traz uma das listas nacionais em vigor.</p><p class="acoes"><a class="botao leve" href="${e(especies.abrir({ norma: id }))}">Ver as espécies da lista</a></p></div>` : ""}
    <div id="projetos-da-norma" class="quadro" hidden></div>
    <h2>Ficha</h2><dl class="ficha"><dt>Tipo</dt><dd>${e(n.tipo)}</dd><dt>Órgão</dt><dd>${e(n.orgao)}</dd><dt>Esfera</dt><dd>${e(esferaDe(n))}</dd><dt>Data</dt><dd>${n.data ? porExtenso(n.data) : "Não informada"}</dd><dt>Temas</dt><dd>${n.temas.map(t => `<a href="${e(deOutroEstado(id) ? destinoEstados({ uf: localDe(id), tema: t }) : destino({ tema: t }))}">${e(resumo.temas[t])}</a>`).join(", ")}</dd><dt>Fonte dos dados</dt><dd>${e(n.fonte)}</dd></dl>`;
  document.title = `${n.titulo} | a-Cervo`;
  projetosDaNorma(id);
  $("copiar-link").onclick = async ev => { ev.target.textContent = await copiar(location.href) ? "Link copiado" : "Copie pela barra de endereço"; };
  alvo.querySelector("h1").focus();
}

// ------------------------------------------------------------ estudo
const lidas = { ler() { try { return new Set(JSON.parse(localStorage.getItem("trilha") || "[]")); } catch { return new Set(); } },
  gravar(s) { try { localStorage.setItem("trilha", JSON.stringify([...s])); } catch { /* navegação privada */ } } };
function pintarProgresso() {
  const todas = estudo.trilha.flatMap(m => m.normas.map(n => n.id)), feitas = lidas.ler(), q = todas.filter(i => feitas.has(i)).length;
  $("progresso").innerHTML = `Você marcou ${q} de ${todas.length} normas como estudadas.<progress max="${todas.length}" value="${q}" aria-label="Progresso na trilha"></progress>`;
}
function pintarTrilha() {
  const feitas = lidas.ler();
  $("lista-trilha").innerHTML = estudo.trilha.map((m, i) => `<details class="modulo" ${i === estado.modulo ? "open" : ""}><summary><h2>${e(m.modulo)}</h2></summary><ol class="lista">${m.normas.map(x => { const n = norma(x.id); return `<li><h3><a href="#norma-${e(n.id)}">${e(n.titulo)}</a></h3>${n.apelido ? `<p class="apelido">${e(n.apelido)}</p>` : ""}
    <p>${e(x.resumo)}</p><p><b>O que observar:</b> ${e(x.observe)}</p><p class="meta">${selo(n.situacao)}</p>
    <div class="acoes">${linkTexto(n)}${botaoCitar(n)}<label class="chave estudei"><input type="checkbox" data-lida="${e(n.id)}" ${feitas.has(n.id) ? "checked" : ""}><span>Já estudei<span class="so-leitor"> ${e(n.titulo)}</span></span></label></div></li>`; }).join("")}</ol></details>`).join("");
  const modulos = [...document.querySelectorAll(".modulo")];
  // Clicar no título abre o módulo e fecha o que estava aberto.
  modulos.forEach((m, i) => m.querySelector("summary").onclick = ev => {
    ev.preventDefault();
    const abrir = !m.open;
    for (const outro of modulos) outro.open = outro === m && abrir;
    estado.modulo = abrir ? i : -1;
    // Quando um módulo acima se fecha, a página encolhe e o título clicado sairia da tela.
    if (abrir && m.getBoundingClientRect().top < 70) m.scrollIntoView();
  });
  pintarProgresso();
}
function pintarDisciplinas() {
  $("fonte-ppc").textContent = `Relação entre as disciplinas e as normas mais usadas em cada uma. Os nomes vêm do ${estudo.disciplinas.fonte} A escolha das normas é uma sugestão do a-Cervo.`;
  const grupos = Map.groupBy ? Map.groupBy(estudo.disciplinas.itens, d => d.periodo) : estudo.disciplinas.itens.reduce((m, d) => m.set(d.periodo, [...(m.get(d.periodo) || []), d]), new Map());
  $("lista-disciplinas").innerHTML = [...grupos].map(([p, ds]) => `<div><h2>${p === "Optativa" ? "Optativas" : p + " período"}</h2>${ds.map(d => `<details><summary>${e(d.nome)}</summary><div><ul>${d.normas.map(i => { const n = norma(i); return `<li>${linkNorma(i)}${n.apelido ? `, ${e(n.apelido)}` : ""}</li>`; }).join("")}</ul><p>Ver tudo sobre: ${d.temas.map(t => `<a href="${e(destino({ tema: t }))}">${e(resumo.temas[t])}</a>`).join(", ")}</p></div></details>`).join("")}</div>`).join("") + `<p class="nota">${e(estudo.disciplinas.sem_norma)}</p>`;
}
function pintarLinha() {
  $("marcos").innerHTML = estudo.linha.marcos.map(m => `<li><b>${m.ano}</b><p>${e(m.texto)}</p>${m.id ? linkNorma(m.id) : ""}</li>`).join("");
  $("cadeias").innerHTML = estudo.linha.cadeias.map(c => `<div><h3>${e(c.tema)}</h3><ol>${c.normas.map((i, k) => `<li>${k ? `<span class="troca">${norma(i).relacoes.some(r => r[0] === "revoga em parte" && r[1] === c.normas[k - 1]) ? "trocada em parte por" : "trocada por"}</span>` : ""}${linkNorma(i)}<span class="meta">${selo(norma(i).situacao)}</span></li>`).join("")}</ol></div>`).join("");
}
// Termos adicionados por quem usa o site: ficam só no aparelho da pessoa, até serem aceitos no glossário de todos.
const CONTATO = "gilvan.pereira@uft.edu.br";
let meusTermos;
const lerMeus = () => {
  if (!meusTermos) {
    try { meusTermos = JSON.parse(localStorage.getItem("termos") || "[]").filter(t => Array.isArray(t) && typeof t[0] === "string" && typeof t[1] === "string"); } catch { meusTermos = []; }
  }
  // Some da lista pessoal o termo que já entrou no glossário de todos.
  const oficiais = new Set(estudo.glossario.map(t => normalizar(t[0])));
  return meusTermos.filter(t => !oficiais.has(normalizar(t[0])));
};
const gravarMeus = l => { meusTermos = l; try { localStorage.setItem("termos", JSON.stringify(l)); return true; } catch { return false; } };
const sugestao = ([t, d, ids]) => `mailto:${CONTATO}?subject=${encodeURIComponent("Sugestão para o glossário: " + t)}&body=${encodeURIComponent(`Termo: ${t}\nDefinição: ${d}\nNorma relacionada: ${ids?.[0] ? norma(ids[0])?.titulo ?? "" : "não informada"}\n`)}`;
function pintarGlossario() {
  const bruto = $("q-glossario").value.trim(), q = normalizar(bruto), meus = lerMeus();
  const todos = [...estudo.glossario.map(t => [t]), ...meus.map(t => [t, true])].sort((a, b) => a[0][0].localeCompare(b[0][0], "pt-BR"));
  const lista = todos.filter(([t]) => normalizar(t[0] + " " + t[1]).includes(q));
  $("n-glossario").textContent = lista.length ? `${lista.length} ${lista.length === 1 ? "termo" : "termos"}` : "Nenhum termo encontrado.";
  $("termos").innerHTML = lista.map(([[t, d, ids], meu]) => { const n = (ids || []).filter(norma); return `<div><dt tabindex="-1">${e(t)}</dt><dd>${e(d)}${n.length ? ` <span class="nota">Veja: ${n.map(i => linkNorma(i)).join("; ")}.</span>` : ""}${meu ? `<div class="seu"><span class="nota">Adicionado por você, só neste aparelho.</span>${!dentro() ? `<a href="${e(sugestao([t, d, n]))}">Sugerir para todos por e-mail<span class="so-leitor">: ${e(t)}</span></a>` : termoEnviado(t) ? '<a href="#contribuicoes">Enviado: ver a resposta</a>' : `<button type="button" class="texto" data-sugerir="${e(t)}">Sugerir para todos<span class="so-leitor">: ${e(t)}</span></button>`}<button type="button" class="texto" data-remover-termo="${e(t)}">Remover<span class="so-leitor"> ${e(t)}</span></button></div>` : ""}</dd></div>`; }).join("");
  contarBusca("glossário", bruto, lista.length);
  const falta = q.length > 1 && !todos.some(([t]) => normalizar(t[0]).includes(q));
  $("oferta-termo").hidden = !falta || !$("form-termo").hidden;
  $("oferta-termo").firstElementChild.textContent = `“${bruto}” ainda não é um termo do glossário.`;
}
/** Para quem entrou, troca o envio por e-mail pelo da conta e marca o que já foi sugerido. Não segura a página: o glossário aparece antes. */
const glossarioDaConta = () => { if (dentro() && estudo && !$("v-glossario").hidden) carregarEnvios().catch(() => {}).then(pintarGlossario); };
function contarDefinicao() {
  const n = $("t-definicao").value.trim().length;
  $("conta-definicao").textContent = `${n} ${n === 1 ? "letra" : "letras"}. Mínimo: ${DEFINICAO.min}, sem limite máximo.`;
}
function mostrarErrosTermo(erros) {
  for (const c of ["nome", "definicao"]) { $("erro-" + c).textContent = erros[c] || ""; $("t-" + c).setAttribute("aria-invalid", String(!!erros[c])); }
}
function abrirFormTermo() {
  if (!$("t-norma").options.length) $("t-norma").innerHTML = '<option value="">Nenhuma</option>' + estudo.trilha.map(m => `<optgroup label="${e(m.modulo)}">${m.normas.map(x => { const n = norma(x.id); return `<option value="${e(n.id)}">${e(n.apelido ? `${n.apelido}: ${n.titulo}` : n.titulo)}</option>`; }).join("")}</optgroup>`).join("");
  $("form-termo").reset(); $("t-nome").value = $("q-glossario").value.trim();
  mostrarErrosTermo({}); contarDefinicao();
  $("form-termo").hidden = false; $("oferta-termo").hidden = true; $("t-definicao").focus();
}
function salvarTermo(ev) {
  ev.preventDefault();
  const meus = lerMeus(), r = conferirTermo($("t-nome").value, $("t-definicao").value, [...estudo.glossario, ...meus].map(t => t[0]));
  mostrarErrosTermo(r.erros);
  if (r.erros.nome || r.erros.definicao) { $(r.erros.nome ? "t-nome" : "t-definicao").focus(); return; }
  const guardou = gravarMeus([...meus, [r.nome, r.definicao, $("t-norma").value ? [$("t-norma").value] : []]]);
  $("form-termo").hidden = true; $("q-glossario").value = r.nome; pintarGlossario();
  $("n-glossario").textContent = guardou ? `“${r.nome}” foi adicionado ao seu glossário.` : `“${r.nome}” foi adicionado, mas este navegador não deixa salvar: ele some quando a página for fechada.`;
  [...document.querySelectorAll("#termos dt")].find(x => x.textContent === r.nome)?.focus();
}
// Que força tem cada documento: a dúvida mais comum de quem começa a estudar tratados e declarações.
const VALOR = { lei: "Vale como lei no Brasil", pendente: "Não vale como lei no Brasil", compromisso: "Compromisso entre países, sem força de lei", sociedade: "Iniciativa da sociedade, sem força de lei" };
function listaDeZoneamentos() {
  const l = estudo.zoneamentos, lugares = [...new Set(l.map(z => z.lugar))];
  const ato = ([t, id]) => id ? `<a href="#norma-${e(id)}">${e(t)}</a>` : e(t);
  return `<details class="zoneamentos"><summary>Ver os ${l.length} zoneamentos</summary>${lugares.map(x => `<h5>${e(x)}</h5><ul>${l.filter(z => z.lugar === x).map(z => `<li>${e(z.nome)}<span class="meta"><span>Concluído em ${z.ano}</span><span>Escala ${e(z.escala)}</span><span>${z.atos.length ? z.atos.map(ato).join(" e ") + (z.nota ? `, ${e(z.nota)}` : "") : "Sem norma própria"}</span></span></li>`).join("")}</ul>`).join("")}</details>`;
}
function pintarDocumentos() {
  const lista = $("lista-documentos");
  if (lista.children.length) return; // ao voltar de uma norma, os grupos ficam como o aluno deixou
  const documento = d => { const n = d.norma && norma(d.norma); return `<li><b>${d.data.slice(0, 4)}</b><div><h4>${e(d.titulo)}</h4><p class="meta"><span>${e(d.tipo)}</span>${VALOR[d.valor] ? `<span>${VALOR[d.valor]}</span>` : ""}</p><p>${e(d.texto)}</p>
    <p class="acoes">${n ? `<span>${d.valor === "lei" ? "Promulgado pelo" : "Norma relacionada:"} ${linkNorma(d.norma)}</span>` : ""}${d.url ? `<a href="${e(d.url)}"${doc(d.url, d.titulo)}>Abrir documento<span class="so-leitor">: ${e(d.titulo)}</span>${d.lingua ? ` (em ${e(d.lingua)})` : ""}</a>` : ""}</p>${d.lista ? listaDeZoneamentos() : ""}</div></li>`; };
  lista.innerHTML = [["mundo", "No mundo"], ["brasil", "No Brasil"]].map(([ambito, nome]) => { const grupos = estudo.documentos.filter(g => g.ambito === ambito);
    return `<section><h2>${nome} <span>${grupos.reduce((s, g) => s + g.itens.length, 0)} documentos</span></h2>${grupos.map(g => `<details><summary><h3>${e(g.grupo)}</h3><span>${g.itens.length}<span class="so-leitor"> documentos</span></span></summary><ol>${g.itens.map(documento).join("")}</ol></details>`).join("")}</section>`; }).join("");
  lista.querySelector("details").open = true;
  lista.onclick = ev => { if (ev.target.closest('a[href^="#norma-"]')) estado.documento = ev.target.closest("li"); };
}
function pintarTecnicas() {
  $("lista-abnt").innerHTML = estudo.abnt.map(g => `<section><h2>${e(g.grupo)}</h2><ul>${g.normas.map(([n, t]) => `<li><b>${e(n)}</b><span>${e(t)}</span></li>`).join("")}</ul></section>`).join("");
}
const FONTES = { mma: ["Ministério do Meio Ambiente, Painel de Legislação", "https://www.gov.br/mma/pt-br/centrais-de-conteudo/legislacao"], senado: ["Senado Federal, leis e decretos", "https://legis.senado.leg.br/dadosabertos/docs/"], conama: ["CONAMA", "https://conama.mma.gov.br/"], cnrh: ["Conselho Nacional de Recursos Hídricos", "https://www.gov.br/mdr/pt-br/assuntos/seguranca-hidrica/cnrh"], ana: ["ANA, resoluções regulatórias", "https://www.gov.br/ana/pt-br/legislacao/resolucoes/resolucoes-regulatorias"], anm: ["Agência Nacional de Mineração", "https://anmlegis.datalegis.net/"], anvisa: ["Anvisa", "https://anvisalegis.datalegis.net/"], tocantins: ["Assembleia Legislativa do Tocantins", "https://www.al.to.leg.br/legislacaoEstadual"],
  semarh: ["Semarh do Tocantins, com as resoluções do COEMA e do CERH", "https://www.to.gov.br/semarh/conselhos"], municipios: ["Câmaras e prefeituras do Tocantins"], naturatins: ["Naturatins, portarias e instruções normativas", "https://www.to.gov.br/naturatins"],
  projetos_camara: ["Câmara dos Deputados, projetos em discussão", "https://dadosabertos.camara.leg.br/"], projetos_senado: ["Senado Federal, projetos em discussão", "https://legis.senado.leg.br/dadosabertos/docs/"],
  projetos_tocantins: ["Assembleia do Tocantins, projetos em discussão", "https://sapl.al.to.leg.br/"], projetos_palmas: ["Câmara de Palmas, projetos em discussão", "https://palmas.nexlegis.com.br/materias"],
  unidades: ["Cadastro Nacional de Unidades de Conservação", "https://dados.mma.gov.br/dataset/unidadesdeconservacao"], especies: ["Ministério do Meio Ambiente, espécies ameaçadas", "https://dados.mma.gov.br/dataset/especies-ameacadas"] };
function pintarSobre() {
  $("fontes").innerHTML = `<div class="rolagem" tabindex="0" role="region" aria-label="Fontes e última atualização"><table><thead><tr><th scope="col">Fonte</th><th scope="col" class="n">Itens</th><th scope="col">Atualizada em</th></tr></thead><tbody>${Object.entries(FONTES).map(([k, [nome, url]]) => { const f = resumo.fontes[k] || {}; return `<tr><th scope="row">${url ? `<a href="${url}">${nome}</a>` : nome}</th><td class="n">${numero(f.total || 0)}</td><td>${f.sucesso ? dataHora(f.sucesso) : "Ainda não coletada"}${f.erro ? "<br><small>A última tentativa falhou. Os dados anteriores foram mantidos.</small>" : ""}</td></tr>`; }).join("")}<tr><th scope="row">Seleção manual (Palmas e casos avulsos)</th><td class="n">${resumo.curadas}</td><td>dezembro de 2026</td></tr></tbody></table></div><p class="nota">A mesma norma pode estar em mais de uma fonte. Depois de juntar as repetidas, o acervo tem ${numero(resumo.todas.total)} normas.</p>`;
  const tabela = (alvo, titulo, nome, lugares) => { $(alvo).innerHTML = `<div class="rolagem" tabindex="0" role="region" aria-label="${titulo}"><table><caption>${titulo}</caption><thead><tr><th scope="col">${nome}</th><th scope="col" class="n">Normas</th><th scope="col">Última leitura</th></tr></thead><tbody>${Object.values(lugares).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map(l => `<tr><th scope="row">${l.link ? `<a href="${e(l.link)}">${e(l.nome)}</a>` : e(l.nome)}</th><td class="n">${l.total == null ? "Só link" : numero(l.total)}</td><td>${l.lido ? dataHora(l.lido) : l.total ? "Seleção manual" : "Sem coleta"}</td></tr>`).join("")}</tbody></table></div>`; };
  tabela("fontes-municipios", "Municípios do Tocantins no acervo", "Município", resumo.municipios);
  tabela("fontes-estados", "Outros estados, fora da contagem", "Estado", resumo.estados);
  $("situacoes").innerHTML = SITUACOES.map((s, i) => `<dt>${selo(i)}</dt><dd>${s.explica}</dd>`).join("");
}

// ------------------------------------------------------------ reportar erro
let reportada = null;
function mensagemReporte() {
  const n = reportada, linhas = n ? [`Norma: ${n.titulo}`, `Código no a-Cervo: ${n.id}`, `Situação mostrada: ${SITUACOES[n.situacao].nome}`, `Fonte dos dados: ${n.fonte}`, `Link da fonte: ${n.link || "não informado"}`] : [];
  return [`Problema: ${$("r-tipo").value}`, ...linhas, `\nExplicação: ${$("r-texto").value.trim() || "(não informada)"}`, `Link que comprova: ${$("r-link").value.trim() || "(não informado)"}`].join("\n");
}
function montarReporte() {
  const assunto = `Erro no a-Cervo: ${reportada ? reportada.titulo : $("r-tipo").value}`;
  $("enviar-reporte").href = `mailto:${CONTATO}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(mensagemReporte().replace(/\n/g, "\r\n"))}`;
}
function abrirReporte(id) {
  reportada = id ? norma(id) : null;
  $("form-reporte").reset(); $("aviso-reporte").textContent = "";
  $("alvo-reporte").textContent = reportada ? reportada.titulo : ""; $("alvo-reporte").hidden = !reportada;
  // Falta de norma só faz sentido no aviso geral; situação e texto, só no de uma norma.
  for (const o of $("r-tipo").options) o.hidden = o.disabled = !!o.dataset.para && o.dataset.para !== (reportada ? "norma" : "geral");
  $("r-tipo").value = [...$("r-tipo").options].find(o => !o.disabled).value;
  montarReporte();
  // Quem entrou na conta envia por aqui e acompanha a resposta; os outros mandam por e-mail.
  const naConta = COM_CONTA && dentro();
  $("por-email").hidden = $("nota-email").hidden = naConta; $("registrar").hidden = $("nota-registro").hidden = !naConta;
  for (const c of ["texto", "link"]) { $("r-erro-" + c).textContent = ""; $("r-" + c).removeAttribute("aria-invalid"); }
  $("reportar").showModal();
}

async function registrarReporte() {
  const texto = $("r-texto").value.trim(), link = $("r-link").value.trim(), tipo = $("r-tipo").value, botao = $("registrar-reporte");
  const erros = { texto: texto.length < 10 ? "Explique um pouco mais o que está errado." : "", link: linkValido(link) ? "" : "O link precisa começar com https:// e não ter espaços." };
  for (const [c, t] of Object.entries(erros)) { $("r-erro-" + c).textContent = t; t ? $("r-" + c).setAttribute("aria-invalid", "true") : $("r-" + c).removeAttribute("aria-invalid"); }
  if (erros.texto || erros.link) return $(erros.texto ? "r-texto" : "r-link").focus();
  if (botao.disabled) return;
  botao.disabled = true; $("aviso-reporte").textContent = "Enviando…";
  try { await contribuir({ classe: "erro", tipo, norma: reportada?.id || null, titulo: reportada ? reportada.titulo.slice(0, 300) : tipo, texto, link: link || null }); $("reportar").close(); contarAcao("reportou erro"); }
  catch (x) { $("aviso-reporte").textContent = motivoDe(x); }
  botao.disabled = false;
}

// ------------------------------------------------------------ citação
function abrirLeitor(endereco, titulo) {
  const { url, pdf } = paraModal(endereco), semPdf = pdf && navigator.pdfViewerEnabled === false;
  $("h-leitor").textContent = titulo;
  $("fora-leitor").href = url;
  if (semPdf) {
    // Em muitos celulares o PDF seria baixado ou ficaria em branco: melhor avisar e oferecer a outra aba.
    $("aviso-leitor").textContent = "";
    const p = document.createElement("p"); p.textContent = "Este aparelho não mostra PDF dentro da página. Toque em “Abrir em outra aba” para ler o documento."; $("moldura").replaceChildren(p);
  } else {
    $("aviso-leitor").textContent = "Carregando o documento…";
    const f = document.createElement("iframe");
    f.title = "Documento: " + titulo; f.referrerPolicy = "no-referrer";
    // As páginas do Planalto são só texto: dispensam programas. Nos outros, a restrição impediria a leitura do PDF.
    if (new URL(url).hostname === "www.planalto.gov.br") f.sandbox = "allow-same-origin allow-popups";
    // Alguns sites oficiais demoram: depois de 8 segundos a página oferece a saída.
    const espera = setTimeout(() => { if (f.isConnected) $("aviso-leitor").textContent = "O site oficial está demorando. Aguarde ou use “Abrir em outra aba”."; }, 8000);
    f.onload = () => { clearTimeout(espera); $("aviso-leitor").textContent = "Se o documento não aparecer, use “Abrir em outra aba”."; };
    f.src = url; $("moldura").replaceChildren(f);
  }
  $("leitor").showModal();
  (semPdf ? $("fora-leitor") : $("fechar-leitor")).focus();
}
async function copiar(texto, html) {
  try {
    if (html && self.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([texto], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
    else await navigator.clipboard.writeText(texto);
    return true;
  } catch { return false; }
}
function abrirCitacao(id) {
  const n = norma(id), c = citar(n, resumo.autorias);
  const html = `${e(c.antes)}<strong>${e(c.titulo)}</strong>${e(c.depois)}`;
  $("referencia").innerHTML = html;
  $("chamada").textContent = c.chamada;
  $("nota-citar").textContent = (c.semEmenta ? "A ementa oficial não está disponível aqui. Complete a referência com a ementa do texto. " : "") + "Se citar mais de uma norma do mesmo ano, acrescente letras: 2010a, 2010b.";
  $("copiado").textContent = "";
  const aviso = ok => $("copiado").textContent = ok ? "Copiado." : "O navegador não permitiu copiar. Selecione o texto e copie.";
  $("copiar-ref").onclick = async () => aviso(await copiar(c.texto, html));
  $("copiar-cha").onclick = async () => aviso(await copiar(c.chamada));
  contarAcao("citação", n.titulo);
  $("citar").showModal();
}

// ------------------------------------------------------------ navegação
const DADOS = { trilha: pintarTrilha, disciplinas: pintarDisciplinas, linha: pintarLinha, glossario: pintarGlossario, documentos: pintarDocumentos, tecnicas: pintarTecnicas };
let primeira = true;
const origem = { buscar: "painel", estados: "painel", unidades: "painel", especies: "painel", norma: "" };
const RECOLHER = { buscar: "mais-filtros", estados: "mais-filtros-estados", unidades: "u-filtros", especies: "s-filtros" };
const voltar = v => `<a class="realce" href="#${v}">← Voltar<span class="so-leitor">: ${v === "painel" ? "Página inicial" : $("t-" + v).dataset.titulo || $("t-" + v).textContent}</span></a>`;
async function navegar() {
  let alvo = decodeURIComponent(location.hash.slice(1));
  if (alvo === "conteudo") return;
  navegar.hash = location.hash;
  if (COM_CONTA) {
    if (alvo === "favoritos" || VISTAS_CONTA.includes(alvo)) {
      const certo = await destinoConta(alvo, new URLSearchParams(location.search).has("favoritos"));
      if (location.hash !== navegar.hash) return; // a pessoa já foi para outra página
      if (certo !== alvo) { history.replaceState(null, "", location.pathname + "#" + certo); navegar.hash = location.hash; alvo = certo; }
    }
    trocarRecado(); pintarIcone();
  }
  const id = alvo.startsWith("norma-") ? alvo.slice(6) : "";
  const vista = id ? "norma" : VISTAS.includes(alvo) && (COM_CONTA || !VISTAS_CONTA.includes(alvo)) ? alvo : "painel", focar = !primeira;
  primeira = false;
  $("navegacao").classList.remove("aberto"); $("menu").setAttribute("aria-expanded", "false"); $("dica").hidden = true;
  // A trilha começa pelo primeiro módulo; ao voltar de uma norma, mantém o módulo em que o aluno estava.
  const voltaDaNorma = !$("v-norma").hidden;
  if (id && !voltaDaNorma) estado.deFavoritos = !$("v-favoritos").hidden || !$("v-biblioteca").hidden;
  if (vista === "trilha" && !voltaDaNorma) estado.modulo = 0;
  // "Voltar" leva à tela de onde o aluno veio. Uma norma não conta como origem, nem os outros estados para a busca: elas já voltam para lá, e os links fariam um círculo.
  const anterior = VISTAS.find(v => !$("v-" + v).hidden);
  if (vista in origem && anterior && ![vista, "norma"].includes(anterior) && !(vista === "buscar" && anterior === "estados")) {
    origem[vista] = anterior;
    if (RECOLHER[vista]) $(RECOLHER[vista]).open = false; // cada busca nova começa com os filtros recolhidos
  }
  if (vista === "projetos" && anterior && ![vista, "norma"].includes(anterior)) $("mais-filtros-projetos").open = false;
  if (RECOLHER[vista]) $("voltar-" + vista).innerHTML = voltar(origem[vista]);
  for (const v of VISTAS) $("v-" + v).hidden = v !== vista;
  // A busca começa no Painel: nos resultados e na página de uma norma, é o logo, que leva a ele, que fica marcado.
  const naBusca = (id && !estado.deFavoritos) || vista in RECOLHER, marcada = naBusca ? "painel" : id ? dentro() ? "biblioteca" : "favoritos" : ["contribuicoes", "administracao"].includes(vista) ? "dados" : vista;
  for (const a of document.querySelectorAll(".marca, #navegacao a, #ir-favoritos, #ir-conta")) a.getAttribute("href") === "#" + marcada ? a.setAttribute("aria-current", marcada === vista ? "page" : "true") : a.removeAttribute("aria-current");
  if (focar) scrollTo(0, vista === "buscar" ? navegar.rolagem || 0 : vista === "estados" && voltaDaNorma ? navegar.rolagemEstados || 0 : LISTAS[vista]?.pronta && voltaDaNorma && !navegar.nova ? LISTAS[vista].estado.rolagem || 0 : 0);
  if (id) return abrirNorma(id);
  // Nas telas da conta, o título à vista é o nome da pessoa: para a aba e para a contagem vai um nome fixo.
  const titulo = $("t-" + vista), nome = titulo.dataset.titulo || titulo.textContent;
  document.title = vista === "painel" ? "a-Cervo" : `${nome} | a-Cervo`;
  if (vista !== "administracao") contarPagina(vista === "painel" ? "/" : "/" + vista, vista === "painel" ? "Página inicial" : nome);
  if (VISTAS_CONTA.includes(vista)) pintarConta(vista);
  if (vista === "painel") { pintarPainel(); if (anterior !== "painel") montarGraficos(); }
  if (vista === "sobre") pintarSobre();
  if (vista === "projetos") await pintarProjetos();
  // Ao voltar de uma norma, a lista continua como estava.
  if (vista === "estados" && !(voltaDaNorma && filtroEstado.achados.length)) await pintarEstados();
  if (LISTAS[vista] && !(voltaDaNorma && LISTAS[vista].pronta && !navegar.nova)) await LISTAS[vista].pintar();
  navegar.nova = false;
  if (vista === "favoritos") await pintarFavoritos();
  if (vista === "buscar") { mostrarFiltros(); if (!estado.achados.length || navegar.refazer) await pesquisar(); else gravarEndereco(); navegar.refazer = false; }
  if (DADOS[vista]) {
    try {
      await carregarEstudo(); DADOS[vista]();
      if (vista === "glossario") glossarioDaConta();
      if (vista === "trilha" && voltaDaNorma && estado.modulo > 0) document.querySelectorAll(".modulo")[estado.modulo].scrollIntoView();
      if (vista === "documentos" && voltaDaNorma) estado.documento?.scrollIntoView();
    }
    catch { titulo.insertAdjacentHTML("afterend", '<p class="aviso" role="alert">Não foi possível carregar esta parte. Verifique a conexão e recarregue a página.</p>'); }
  }
  if (focar) titulo.focus({ preventScroll: true });
  if (navegar.medicao) { navegar.medicao = false; mostrarMedicao(); }
  if (vista === "painel") { if (navegar.ajuda) comecar(); else convidar(); }
  navegar.ajuda = false;
}
/** O link do rodapé leva direto ao trecho de "Sobre os dados" que explica a medição. */
const mostrarMedicao = () => { $("medicao").scrollIntoView(); $("h-medicao").focus({ preventScroll: true }); };
const contarFiltro = s => { if (s.value && s.labels[0]) contarAcao("filtro", `${s.labels[0].textContent.toLowerCase()} = ${s.selectedOptions[0].textContent}`); };
/** Links do tipo ?tema=agua#buscar mudam os filtros sem recarregar a página. */
function irParaBusca(filtros, admin) {
  estado.filtros = { ordem: "relevancia", ...filtros };
  estado.admin = admin;
  navegar.refazer = true; navegar.rolagem = 0;
  if (location.hash === "#buscar") navegar(); else location.hash = "buscar";
}

function ligar() {
  if (ligada()) {
    $("medicao").hidden = $("rodape-medicao").hidden = false;
    $("nao-medir").checked = recusou();
    $("nao-medir").onchange = ev => { $("aviso-medir").textContent = !recusar(ev.target.checked) ? "Este navegador não deixa guardar a escolha." : ev.target.checked ? "Pronto: suas visitas neste navegador não são mais contadas." : "Suas visitas voltaram a ser contadas."; };
    $("ver-medicao").onclick = ev => { if (!$("v-sobre").hidden) { ev.preventDefault(); mostrarMedicao(); } else navegar.medicao = true; };
    addEventListener("pagehide", contarPendente);
  }
  // Ao voltar de um link com filtros, alguns navegadores avisam só por popstate; o segundo aviso é ignorado.
  for (const aviso of ["hashchange", "popstate"]) addEventListener(aviso, () => { if (location.hash !== navegar.hash) navegar(); });
  addEventListener("scroll", () => { if (!$("v-buscar").hidden) navegar.rolagem = scrollY; if (!$("v-estados").hidden) navegar.rolagemEstados = scrollY; for (const [v, l] of Object.entries(LISTAS)) if (!$("v-" + v).hidden) l.estado.rolagem = scrollY; }, { passive: true });
  for (const aviso of ["scroll", "resize"]) addEventListener(aviso, acompanharGraficos, { passive: true });
  for (const g of GRAFICOS) $(g.id).addEventListener("focusin", () => avancar(g, 1));
  $("menu").onclick = () => { const aberto = $("navegacao").classList.toggle("aberto"); $("menu").setAttribute("aria-expanded", aberto); };
  document.addEventListener("click", ev => {
    const link = ev.target.closest('a[href^="http"]');
    // Os links da biblioteca e das contribuições são da pessoa: não entram na contagem.
    if (link && !link.closest("#v-biblioteca, #v-contribuicoes, #v-administracao")) link.dataset.doc ? contarAcao("documento", link.dataset.doc) : contarAcao("site externo", link.hostname);
    const c = ev.target.closest("[data-citar]"); if (c) return abrirCitacao(c.dataset.citar);
    const r = ev.target.closest("[data-reportar]"); if (r) return abrirReporte(r.dataset.reportar);
    const f = ev.target.closest("[data-favorito]"); if (f) return alternarFavorito(f.dataset.favorito);
    const d = ev.target.closest("a[data-doc]"); if (d && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) { ev.preventDefault(); return abrirLeitor(d.href, d.dataset.doc); }
    // Documentos e sites externos abrem em outra aba, e a página do aluno fica onde estava. Dentro de outra página, quem a hospeda já faz isso.
    const fora = ev.target.closest('a[href^="http"]'); if (fora && self === top) { fora.target = "_blank"; fora.rel = "noopener"; }
    const a = ev.target.closest('a[href^="?"]');
    if (a && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
      ev.preventDefault();
      if (["#projetos", "#estados", "#unidades", "#especies"].includes(a.hash)) { navegar.nova = true; history.pushState(null, "", a.getAttribute("href")); navegar(); scrollTo(0, 0); return; }
      const p = new URLSearchParams(a.getAttribute("href").split("#")[0]);
      irParaBusca(Object.fromEntries(CAMPOS.map(k => [k, p.get(k) || ""])), p.get("admin") === "1");
    }
  });
  document.addEventListener("keydown", ev => { if (ev.key === "Escape") { $("dica").hidden = true; if ($("navegacao").classList.contains("aberto")) { $("menu").click(); $("menu").focus(); } } });
  document.addEventListener("change", ev => {
    if (ev.target.matches("#v-buscar select, #v-estados select, #v-unidades select, #v-especies select, #v-projetos select") && !ev.target.closest(".ordem")) contarFiltro(ev.target);
    const id = ev.target.dataset?.lida; if (!id) return;
    const s = lidas.ler(); ev.target.checked ? s.add(id) : s.delete(id); lidas.gravar(s); pintarProgresso();
  });
  $("busca-rapida").onsubmit = ev => { 
    ev.preventDefault();
    // Com a busca avançada fechada, os filtros dela não valem: o aluno não os veria.
    const q = $("q-rapida").value.trim(), usar = $("avancada").open;
    if (usar) document.querySelectorAll("#avancada select").forEach(contarFiltro);
    irParaBusca({ q, ...(usar && Object.fromEntries(CAMPOS.slice(1).map(c => [c, $("a-" + c).value]))) }, usar ? $("a-admin").checked : estado.admin);
  };
  $("admin-painel").onchange = ev => { estado.admin = $("a-admin").checked = ev.target.checked; navegar.refazer = true; gravarEndereco(); pintarPainel(); };
  const mudou = () => { for (const c of CAMPOS.slice(1)) estado.filtros[c] = $("f-" + c).value; estado.filtros.q = $("q").value.trim(); estado.admin = $("f-admin").checked; pesquisar(); };
  let espera;
  $("q").oninput = () => { clearTimeout(espera); espera = setTimeout(mudou, 250); };
  $("filtros").onsubmit = ev => { ev.preventDefault(); clearTimeout(espera); mudou(); };
  $("mais-filtros").onchange = () => { travarFiltros("f-"); mudou(); };
  $("a-municipio").onchange = () => travarFiltros("a-");
  let esperaEstados;
  $("e-q").oninput = () => { clearTimeout(esperaEstados); esperaEstados = setTimeout(mudarEstados, 250); };
  $("filtros-estados").onsubmit = ev => { ev.preventDefault(); clearTimeout(esperaEstados); mudarEstados();
    // Sem estado não há o que buscar: abre os filtros no campo que falta.
    if (!filtroEstado.uf) { $("mais-filtros-estados").open = true; $("e-uf").focus(); }
  };
  for (const c of ["uf", "tema", "situacao", "de", "ate", "ordem"]) $("e-" + c).onchange = mudarEstados;
  $("e-limpar").onclick = () => { clearTimeout(esperaEstados); for (const c of ["q", "uf", "tema", "situacao", "de", "ate"]) $("e-" + c).value = ""; mudarEstados(); $("e-q").focus(); };
  $("mais-estados").onclick = () => { const de = filtroEstado.mostrar; filtroEstado.mostrar += 20; listarEstado(); $("lista-estados").children[de]?.querySelector("a").focus(); };
  $("csv-estados").onclick = () => baixarCsv(filtroEstado.achados, `a-cervo-${filtroEstado.uf}.csv`);
  for (const l of Object.values(LISTAS)) l.ligar();
  $("limpar").onclick = () => { estado.filtros = { ordem: "relevancia" }; estado.admin = false; mostrarFiltros(); pesquisar(); $("q").focus(); };
  $("ordem").onchange = ev => { estado.filtros.ordem = ev.target.value; pesquisar(); };
  $("mais").onclick = () => { const de = estado.mostrar; estado.mostrar += 20; listar(); $("resultados").children[de]?.querySelector("a").focus(); };
  $("csv").onclick = () => baixarCsv(estado.achados, "a-cervo.csv");
  $("q-glossario").oninput = pintarGlossario;
  let esperaProjetos;
  $("pq").oninput = () => { clearTimeout(esperaProjetos); esperaProjetos = setTimeout(mudarProjetos, 250); };
  $("filtros-projetos").onsubmit = ev => { ev.preventDefault(); clearTimeout(esperaProjetos); mudarProjetos(); };
  for (const c of ["p-casa", "p-fase", "p-tema", "p-ordem"]) $(c).onchange = mudarProjetos;
  $("p-limpar").onclick = () => { for (const c of ["pq", "p-casa", "p-fase", "p-tema"]) $(c).value = ""; filtroProjetos.muda = ""; mudarProjetos(); $("pq").focus(); };
  $("mais-projetos").onclick = () => { const de = filtroProjetos.mostrar; filtroProjetos.mostrar += 20; listarProjetos(); $("lista-projetos").children[de]?.querySelector("a").focus(); };
  addEventListener("storage", pintarEstrelas); // lista mudada em outra aba
  $("aceitar-lista").onclick = () => { if (dentro()) return receber(recebidas()); const guardou = favoritos.gravar([...recebidas(), ...favoritos.ler()]); sairDoLink(); pintarEstrelas(); pintarFavoritos().then(() => { if (!guardou) $("aviso-favoritos").textContent = AVISO_SEM_MEMORIA; $("t-favoritos").focus(); }); };
  $("recusar-lista").onclick = () => { sairDoLink(); pintarFavoritos(); $("t-favoritos").focus(); };
  $("copiar-lista").onclick = async () => {
    const link = `${location.origin}${location.pathname}?favoritos=${favoritos.ler().map(encodeURIComponent).join(",")}#favoritos`;
    $("copiar-lista").textContent = await copiar(link) ? "Link copiado" : "O navegador não permitiu copiar";
    setTimeout(() => { $("copiar-lista").textContent = "Copiar link da minha lista"; }, 4000);
  };
  $("abrir-termo").onclick = abrirFormTermo;
  $("form-termo").onsubmit = salvarTermo;
  $("t-definicao").oninput = contarDefinicao;
  $("cancelar-termo").onclick = () => { $("form-termo").hidden = true; pintarGlossario(); $("q-glossario").focus(); };
  $("termos").onclick = async ev => {
    const s = ev.target.closest("[data-sugerir]");
    if (s) {
      const [titulo, texto, ids] = lerMeus().find(x => x[0] === s.dataset.sugerir); s.disabled = true;
      if (texto.length > 2000) { $("n-glossario").textContent = "Para enviar, a definição pode ter até 2.000 letras."; s.disabled = false; return; }
      try { await contribuir({ classe: "termo", titulo, texto, norma: ids?.[0] || null }); contarAcao("sugeriu termo"); pintarGlossario(); } catch (x) { $("n-glossario").textContent = motivoDe(x); s.disabled = false; }
      return;
    }
    const t = ev.target.closest("[data-remover-termo]")?.dataset.removerTermo; if (t === undefined) return;
    gravarMeus(lerMeus().filter(x => x[0] !== t)); pintarGlossario();
    $("n-glossario").textContent = `“${t}” foi removido.`; $("q-glossario").focus();
  };
  $("fechar-leitor").onclick = () => $("leitor").close();
  $("leitor").onclick = ev => { if (ev.target === $("leitor")) $("leitor").close(); };
  $("leitor").onclose = () => $("moldura").replaceChildren();
  // A ajuda percorre a página inicial: de outra página, primeiro volta para ela.
  $("ir-ajuda").onclick = () => { if (!$("v-painel").hidden) return comecar(); navegar.ajuda = true; location.hash = "#painel"; };
  $("enviar-reporte").onclick = () => contarAcao("reportou erro"); // só que houve um aviso: o texto dele não é enviado
  $("form-reporte").oninput = montarReporte;
  $("form-reporte").onsubmit = ev => { ev.preventDefault(); if (COM_CONTA && dentro()) registrarReporte(); };
  $("copiar-reporte").onclick = async () => { $("aviso-reporte").textContent = await copiar(`Para: ${CONTATO}\n\n${mensagemReporte()}`) ? "Mensagem copiada. Cole em um e-mail e envie." : "Não foi possível copiar. Use o botão de e-mail."; };
  $("fechar-reporte").onclick = () => $("reportar").close();
  $("reportar").onclick = ev => { if (ev.target === $("reportar")) $("reportar").close(); };
  $("fechar-citar").onclick = () => $("citar").close();
  $("citar").onclick = ev => { if (ev.target === $("citar")) $("citar").close(); };
  // Detalhamento por situação ao passar o mouse ou focar uma barra.
  const dica = $("dica");
  const mostrar = ev => {
    const a = ev.target.closest?.("[data-dica]"); if (!a) { dica.hidden = true; return; }
    dica.textContent = a.dataset.dica; dica.hidden = false;
    // O balão acompanha o mouse; pelo teclado, fica parado embaixo do item. Nos ícones e no logo do topo, ele é claro. Nos ícones, abre para a esquerda e abaixo dos desenhos, para não esconder os vizinhos.
    const icone = a.matches("#ir-conta, #ir-favoritos, #ir-ajuda"), noTopo = icone || a.matches(".marca"); dica.classList.toggle("clara", noTopo);
    dica.style.left = 0; // medir longe da borda, que espremeria o texto
    const r = a.getBoundingClientRect(), parado = ev.type === "focusin", x = icone ? (parado ? r.right : ev.clientX - 14) - dica.offsetWidth : parado ? r.left + (noTopo ? 0 : 40) : ev.clientX + 14,
      y = parado ? r.bottom + 6 : icone ? Math.max(ev.clientY + 16, r.bottom - 4) : ev.clientY + 16;
    dica.style.left = Math.max(8, Math.min(x, innerWidth - dica.offsetWidth - 8)) + "px";
    dica.style.top = (y + dica.offsetHeight > innerHeight ? Math.max(8, r.top - dica.offsetHeight - 8) : y) + "px";
  };
  if (matchMedia("(hover:hover)").matches) document.addEventListener("pointermove", mostrar);
  document.addEventListener("focusin", mostrar);
}

async function iniciar() {
  try { resumo = await buscarJson("resumo"); for (const x of [resumo.municipios, resumo.estados]) Object.setPrototypeOf(x, null); /* o endereço pode trazer qualquer nome de lugar */ }
  catch { $("carregando").textContent = "Não foi possível carregar o acervo. Verifique a conexão e recarregue a página."; return; }
  $("carregando").hidden = true;
  const dias = Math.floor((Date.now() - new Date(resumo.atualizado)) / 864e5), data = dataHora(resumo.atualizado);
  $("atualizacao").innerHTML = `Última atualização: <b>${data}</b>.<br>${dias > 10 ? `Faz ${dias} dias: a atualização automática pode ter falhado.` : "Verificação semanal."}`;
  $("rodape-data").innerHTML = `Dados atualizados em: ${e(data)}.`;
  lerEndereco(); preencherFiltros(); ligar(); ligarAjuda();
  if (COM_CONTA) ligarConta({ navegar, norma, selo, cortar, carregarNormas, pintarEstrelas, contaMudou: () => { pintarEstrelas(); glossarioDaConta(); }, aparelho: () => favoritos.aparelho(), termos: () => carregarEstudo().then(() => estudo.glossario.map(t => t[0])) });
  pintarEstrelas(); navegar();
}
iniciar();
