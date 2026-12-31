// Telas da conta: entrar, primeiro acesso, biblioteca e meus dados. Os dados e os pedidos ao serviço ficam em conta.js.
import { ESTADOS, escapar as e, normalizar, conferirTermo } from "./comum.js";
import { conta, dentro, entrar, abrir, sair, criarPerfil, salvarPerfil, excluirConta, copiaDosDados, itemDe, juntar, adicionar, mudar, retirar, devolver, atualizar, normasGuardadas, aceitarAviso, carregarEnvios, enviar, corrigirEnvio, retirarEnvio, painelAdmin, responder, LIMITE, AVISO } from "./conta.js";

const $ = id => document.getElementById(id);
export const VISTAS_CONTA = ["entrar", "boas-vindas", "biblioteca", "contribuicoes", "dados", "administracao", "privacidade"];
const ABAS = [["biblioteca", "Biblioteca"], ["contribuicoes", "Contribuições"], ["dados", "Meus dados"], ["administracao", "Administração"]];
// Cada situação tem um desenho próprio, para não depender só da cor.
const SITUACOES = {
  recebido: ["Recebido", "#6e5c3d", '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'],
  analise: ["Em análise", "#9a6d00", '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>'],
  aceito: ["Aceito", "#4a7a0c", '<circle cx="12" cy="12" r="9"/><path d="m8 12.300 2.800 2.700L16 9.500"/>'],
  recusado: ["Recusado", "#a8322a", '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>'] };
const CLASSES = { erro: "Erro reportado", termo: "Termo para o glossário" };
const PERFIS = { estudante: "Estudantes", docente: "Docentes ou pesquisadores", profissional: "Profissionais", servidor: "Servidores públicos" };
const USOS = [["estudante", "Para estudar (estudante)"], ["docente", "Para ensinar ou pesquisar (docente ou pesquisador)"], ["profissional", "No trabalho, em empresa ou por conta própria (profissional)"], ["servidor", "No serviço público (servidor)"], ["outro", "Outro"]];
const TIPOS = { artigo: "Artigo", livro: "Livro ou capítulo", norma: "Norma de outra fonte", academico: "Trabalho acadêmico", pagina: "Página da internet", outro: "Outro" };
const UFS = Object.entries(ESTADOS).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
const FALHAS = {
  conexao: "O serviço de contas não respondeu. Verifique a conexão e tente de novo.",
  sessao: "Sua entrada venceu. Entre de novo para continuar.",
  limite: `Sua biblioteca chega até ${LIMITE} itens. Retire algum para guardar outro.`,
  envios: "Você já tem 20 envios à espera de resposta. Aguarde alguma resposta para enviar outro.",
  analise: "Este envio já começou a ser analisado e não pode mais ser mudado.",
  sumiu: "Este item já tinha sido apagado em outro aparelho.",
};
const motivo = x => FALHAS[x.motivo] || "Não deu certo. Tente de novo e, se continuar, use “Reportar erro”.";
const TRATADAS = "a-cervo-favoritos-tratados"; // favoritos do aparelho que a pessoa já trouxe ou preferiu não trazer
let app, filtro = { q: "", tipo: "" };

// ------------------------------------------------------------ peças
const iniciais = n => { const p = n.trim().split(/\s+/), letra = x => [...(x || "")][0] || ""; return (letra(p[0]) + (p.length > 1 ? letra(p.at(-1)) : "")).toUpperCase(); };
const lugar = p => [p.cidade, ESTADOS[p.uf]].filter(Boolean).join(", ");
const opcoes = (l, v, vazio) => (vazio === undefined ? "" : `<option value="">${vazio}</option>`) + l.map(([k, t]) => `<option value="${e(k)}"${k === v ? " selected" : ""}>${e(t)}</option>`).join("");
const dia = iso => new Date(iso).toLocaleDateString("pt-BR");
const LINK = /^https?:\/\/\S+\.\S+$/i;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
let apagar, seguinte = "";
/** Recado curto no pé da tela, com "Desfazer" quando dá para voltar atrás. */
export function avisar(texto, desfazer) {
  clearTimeout(apagar);
  const r = $("recado"); r.replaceChildren(Object.assign(document.createElement("span"), { textContent: texto }));
  if (desfazer) { const b = Object.assign(document.createElement("button"), { type: "button", textContent: "Desfazer" }); b.onclick = () => { r.replaceChildren(); desfazer(); }; r.append(b); }
  apagar = setTimeout(() => r.replaceChildren(), desfazer ? 9000 : 6000); assentar();
}
/** O balão fica sempre sobre a parte branca: quando o rodapé aparece na tela, ele sobe junto. */
function assentar() {
  const r = $("recado"); if (!r.childElementCount) return;
  const teto = innerHeight - r.offsetHeight - 12;
  r.style.bottom = Math.max(22, Math.min(teto, innerHeight - document.querySelector("footer").getBoundingClientRect().top + 14)) + "px";
}
/** O recado de uma tela não segue para a próxima, a não ser o que fala da própria mudança de tela. */
export function trocarRecado() { if ($("janela").open) fechar(); if (seguinte) avisar(seguinte); else $("recado").replaceChildren(); seguinte = ""; }
function ir(vista, recado = "") { seguinte = recado; if (location.hash === "#" + vista) app.navegar(); else location.hash = vista; }
const tentar = async (f, aoFalhar = x => avisar(motivo(x))) => { try { await f(); return true; } catch (x) { aoFalhar(x); return false; } };

export function pintarIcone() {
  const c = $("ir-conta"), p = conta.pessoa, s = conta.situacao;
  c.innerHTML = dentro() ? `<span class="iniciais" aria-hidden="true">${e(iniciais(p.nome))}</span>` : '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="12" cy="8" r="4.200"/><path d="M3.800 21c.8-4.300 4-6.500 8.200-6.500s7.400 2.200 8.200 6.500"/></svg>';
  c.setAttribute("aria-label", dentro() ? `Minha conta: ${p.nome}` : "Entrar"); c.dataset.dica = dentro() ? "Minha conta" : "Entrar";
  c.setAttribute("href", dentro() ? "#dados" : s === "sem-perfil" ? "#boas-vindas" : "#entrar");
  const f = $("ir-favoritos"); f.setAttribute("href", dentro() ? "#biblioteca" : "#favoritos"); f.dataset.dica = dentro() ? "Minha biblioteca" : "Favoritos";
}
/** A tela certa para a situação da conta: quem não entrou não abre a biblioteca, e quem entrou não vê de novo a tela de entrada. */
export async function destino(vista, comLista) {
  if (vista === "privacidade") return vista;
  if (conta.situacao === "abrindo") { $("carregando").textContent = "Abrindo sua conta…"; $("carregando").hidden = false; }
  const volta = await conta.pronta; conta.pronta = Promise.resolve(""); $("carregando").hidden = true;
  if (volta) seguinte = { entrou: dentro() ? "Você entrou na sua conta." : "", desistiu: "Você não entrou. A consulta continua aberta.", falhou: "Não foi possível entrar. Tente de novo.", expirou: FALHAS.sessao }[volta] || "";
  if (dentro()) return ["dados", "contribuicoes"].includes(vista) || vista === "administracao" && conta.pendentes != null || vista === "favoritos" && comLista ? vista : "biblioteca";
  if (vista === "favoritos") return vista;
  return conta.situacao === "sem-perfil" ? "boas-vindas" : "entrar";
}

// ------------------------------------------------------------ telas
const campos = p => `<div><label for="c-nome">Nome</label><input id="c-nome" autocomplete="name" maxlength="80" value="${e(p.nome)}" aria-describedby="c-erro-nome"><p class="erro" id="c-erro-nome"></p></div>
  <div><label for="c-email">E-mail</label><input id="c-email" type="email" readonly value="${e(p.email)}" aria-describedby="c-nota-email"><p class="nota" id="c-nota-email">Vem da sua conta Google e não pode ser mudado aqui.</p></div>
  <div><label for="c-uso">Como você mais usa a plataforma? <span class="opcional">(opcional)</span></label><select id="c-uso">${opcoes(USOS, p.uso, "Prefiro não dizer")}</select></div>
  <div class="grade"><div><label for="c-uf">Estado <span class="opcional">(opcional)</span></label><select id="c-uf">${opcoes(UFS, p.uf, "Prefiro não dizer")}</select></div>
    <div><label for="c-cidade">Cidade <span class="opcional">(opcional)</span></label><input id="c-cidade" maxlength="60" autocomplete="address-level2" value="${e(p.cidade || "")}"></div></div>`;
const FALHOU = '<p class="erro falha" role="alert"></p>';
function cabeca(vista) {
  const p = conta.pessoa, alvo = $("v-" + vista);
  $("t-" + vista).textContent = p.nome; alvo.querySelector(".iniciais").textContent = iniciais(p.nome); alvo.querySelector(".quem p").textContent = lugar(p);
  alvo.querySelector(".abas").innerHTML = ABAS.filter(([k]) => k !== "administracao" || conta.pendentes != null).map(([k, t]) => `<a href="#${k}"${k === vista ? ' aria-current="page"' : ""}>${t}${k === "administracao" && conta.pendentes ? ` <b>${conta.pendentes}<span class="so-leitor"> para responder</span></b>` : ""}</a>`).join("");
  alvo.querySelector(".novo-aviso").hidden = p.aviso === AVISO;
}
const TELAS = {
  entrar() { $("sem-servico").hidden = conta.situacao !== "erro"; $("entrada").hidden = conta.situacao === "erro"; },
  "boas-vindas"() {
    const p = conta.pessoa, n = app.aparelho().length;
    $("t-boas-vindas").textContent = p.nome ? `Falta pouco, ${p.nome.split(" ")[0]}` : "Falta pouco";
    $("criar-conta").innerHTML = campos(p) + (n ? `<div class="quadro"><label class="chave alta"><input type="checkbox" id="c-juntar" checked> <span>${n === 1 ? "Trazer a norma favorita guardada" : `Trazer as ${n} normas favoritas guardadas`} neste aparelho</span></label></div>` : "") + `
      <div><label class="chave alta"><input type="checkbox" id="c-aceite" aria-describedby="c-erro-aceite"> <span>Li o aviso de privacidade e concordo em guardar esses dados na minha conta</span></label><p class="erro" id="c-erro-aceite"></p>
        <button type="button" class="texto" data-conta="privacidade">Ler o aviso de privacidade</button></div>
      ${FALHOU}<div class="acoes"><button type="submit">Criar minha conta</button><button type="button" class="leve" data-conta="desistir">Cancelar</button></div>`;
  },
  async biblioteca() {
    cabeca("biblioteca"); $("b-q").value = filtro.q; $("b-tipo").value = filtro.tipo;
    listar.normas = false; listar();
    await tentar(atualizar, x => { if (x.motivo !== "sessao") avisar("Não foi possível conferir se há novidades de outro aparelho."); });
    if (!dentro()) return;
    app.pintarEstrelas();
    listar.normas = await app.carregarNormas(normasGuardadas()).then(() => true, () => "falhou"); listar();
  },
  async contribuicoes() {
    cabeca("contribuicoes"); if (conta.envios) listarEnvios(); else { $("k-lista").replaceChildren(); $("k-vazio").hidden = true; $("k-aviso").textContent = "Carregando…"; }
    await tentar(carregarEnvios, x => { $("k-aviso").textContent = motivo(x); }) && listarEnvios();
  },
  async administracao() { cabeca("administracao"); if (!admin.lista) $("m-aviso").textContent = "Carregando…"; $("m-situacao").value = admin.qual; await recarregarAdmin(); },
  dados() { cabeca("dados"); $("zona-excluir").hidden = conta.pendentes != null; $("meus-dados").innerHTML = campos(conta.pessoa) + `${FALHOU}<div class="acoes"><button type="submit">Salvar mudanças</button></div>`; },
  privacidade() {},
};
/** Os dois formulários de perfil têm os mesmos campos: só um deles fica na página de cada vez. */
export const pintar = vista => { $("criar-conta").replaceChildren(); $("meus-dados").replaceChildren(); return TELAS[vista](); };

const pendentes = () => { const l = tratadas(); return app.aparelho().filter(i => !l.includes(i) && !normasGuardadas().includes(i)); };
const tratadas = () => { try { const l = JSON.parse(localStorage.getItem(TRATADAS)); return Array.isArray(l) ? l : []; } catch { return []; } };
const tratar = ids => { try { localStorage.setItem(TRATADAS, JSON.stringify([...new Set([...tratadas(), ...ids])])); } catch { /* pergunta de novo */ } };
/** O que aparece de cada item. A norma vem do acervo; o documento, do que a pessoa escreveu. */
function ver(x) {
  if (!x.norma) return { titulo: x.titulo, tipo: TIPOS[x.tipo], texto: "", link: LINK.test(x.link || "") ? x.link : "" };
  const n = app.norma(x.norma);
  if (n) return { titulo: n.titulo, tipo: "Norma do acervo", texto: n.ementa || "", apelido: n.apelido || "", n };
  return { titulo: x.norma, tipo: "Norma do acervo", texto: listar.normas === true ? "Esta norma não está no acervo atual." : listar.normas ? "Não foi possível carregar os dados desta norma. Verifique a conexão e recarregue a página." : "Carregando…" };
}
function listar() {
  if (!dentro() || $("v-biblioteca").hidden) return;
  const termos = normalizar(filtro.q).split(/\s+/).filter(Boolean), faltam = pendentes();
  $("b-trazer").hidden = !faltam.length;
  $("b-t-trazer").textContent = faltam.length === 1 ? "Este aparelho tem 1 norma favorita fora da sua biblioteca." : `Este aparelho tem ${faltam.length} normas favoritas fora da sua biblioteca.`;
  const l = conta.itens.map(x => [x, ver(x)]).filter(([x, v]) => (!filtro.tipo || (filtro.tipo === "normas") === !!x.norma) && termos.every(t => normalizar(`${v.titulo} ${v.apelido || ""} ${v.texto} ${v.tipo} ${x.nota}`).includes(t)));
  $("b-conta").textContent = l.length ? plural(l.length, "item", "itens") + (l.length < conta.itens.length ? ` de ${conta.itens.length}` : "") : conta.itens.length ? "Nada encontrado. Tente outra palavra ou mostre tudo." : "Sua biblioteca está vazia. Toque na estrela de uma norma ou adicione um documento.";
  $("b-lista").innerHTML = l.map(([x, v]) => {
    const nome = `<span class="so-leitor">: ${e(v.titulo)}</span>`;
    return `<li data-item="${x.id}"><h2>${x.norma ? `<a href="#norma-${e(x.norma)}">${e(v.titulo)}</a>` : v.link ? `<a href="${e(v.link)}">${e(v.titulo)}</a>` : e(v.titulo)}</h2>${v.apelido ? `<p class="apelido">${e(v.apelido)}</p>` : ""}
      <p class="meta">${v.n ? app.selo(v.n.situacao) : ""}<span>${e(v.tipo)}</span><span>Guardado em ${dia(x.criado_em)}</span></p>${v.texto ? `<p>${e(app.cortar(v.texto))}</p>` : ""}${x.nota ? `<p class="anotacao">${e(x.nota)}</p>` : ""}
      <p class="acoes"><button type="button" class="texto" data-conta="documento" data-id="${x.id}">${x.norma ? x.nota ? "Editar anotação" : "Anotar" : "Editar"}${nome}</button><button type="button" class="texto perigo" data-conta="remover" data-id="${x.id}">${x.norma ? "Retirar" : "Excluir"}${nome}</button></p></li>`; }).join("");
}

// ------------------------------------------------------------ contribuições
const estado = k => `<p><span class="estado"><svg viewBox="0 0 24 24" fill="none" stroke="${SITUACOES[k][1]}" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SITUACOES[k][2]}</svg>${SITUACOES[k][0]}</span></p>`;
/** O que é igual para quem enviou e para quem responde. O título leva à norma, quando o envio é sobre uma. */
const corpoEnvio = c => `<h2>${c.norma && c.classe === "erro" ? `<a href="#norma-${e(c.norma)}">${e(c.titulo)}</a>` : e(c.titulo)}</h2>${c.tipo && c.tipo !== c.titulo ? `<p class="apelido">${e(c.tipo)}</p>` : ""}<p>${e(c.texto)}</p>
  ${c.norma && c.classe === "termo" ? `<p class="nota"><a href="#norma-${e(c.norma)}">Ver a norma relacionada</a></p>` : ""}${LINK.test(c.link || "") ? `<p class="nota"><a href="${e(c.link)}">Abrir o link enviado</a></p>` : ""}${estado(c.situacao)}`;
function listarEnvios() {
  if (!dentro() || !conta.envios || $("v-contribuicoes").hidden) return;
  const l = conta.envios; $("k-vazio").hidden = !!l.length; $("k-aviso").textContent = l.length ? plural(l.length, "envio", "envios") : "";
  $("k-lista").innerHTML = l.map(c => `<li data-envio="${c.id}"><p class="meta"><span>${CLASSES[c.classe]}</span><span>Enviado em ${dia(c.criado_em)}</span></p>${corpoEnvio(c)}
    ${c.resposta ? `<div class="resposta"><b>Resposta da plataforma</b>${e(c.resposta)}</div>` : ""}
    ${c.situacao === "recebido" ? `<p class="acoes"><button type="button" class="texto" data-conta="editar-envio" data-id="${c.id}">Editar<span class="so-leitor">: ${e(c.titulo)}</span></button><button type="button" class="texto perigo" data-conta="retirar-envio" data-id="${c.id}">Retirar<span class="so-leitor">: ${e(c.titulo)}</span></button></p>` : ""}</li>`).join("");
}
/** Envia um erro ou um termo. Usada também pela janela "Reportar erro" e pelo glossário. */
export async function contribuir(d) { await enviar({ tipo: null, norma: null, link: null, ...d }); listarEnvios(); avisar("Enviado. Acompanhe a resposta em “Contribuições”, na sua conta."); }
export const motivoDe = motivo, linkValido = t => !t || LINK.test(t);
/** Para o glossário não oferecer de novo um termo que a pessoa já enviou. */
export const termoEnviado = nome => !!conta.envios?.some(c => c.classe === "termo" && c.situacao !== "recusado" && normalizar(c.titulo) === normalizar(nome));

// ------------------------------------------------------------ administração
const VAZIO = () => ({ qual: "abertas", resumo: null, lista: null, rascunhos: {} });
let admin = VAZIO();
async function recarregarAdmin() {
  const qual = admin.qual;
  const ok = await tentar(async () => { const r = await painelAdmin(qual); if (admin.qual === qual) Object.assign(admin, r); }, x => { $("m-aviso").textContent = motivo(x); });
  if (ok && admin.qual === qual && dentro() && !$("v-administracao").hidden) { $("m-aviso").textContent = ""; cabeca("administracao"); pintarAdmin(); }
}
const barras = (titulo, l) => { const maior = Math.max(1, ...l.map(x => x[1])); return `<div><h3>${titulo}</h3><ul class="linhas">${l.map(([t, n]) => `<li><span>${e(t)}</span><i style="width:${n / maior * 100}%"></i><b>${n}</b></li>`).join("")}</ul></div>`; };
/** Do maior para o menor; o que sobra do limite, "outro" e quem não informou ficam juntos no fim. */
function grupos(totais, nomes, resto, limite) {
  const l = Object.entries(totais).filter(([k]) => nomes[k]).sort((a, b) => b[1] - a[1]), fora = Object.entries(totais).filter(([k]) => !nomes[k]).concat(l.slice(limite)).reduce((s, x) => s + x[1], 0);
  return [...l.slice(0, limite).map(([k, n]) => [nomes[k], n]), ...(fora ? [[resto, fora]] : [])];
}
function pintarAdmin() {
  const r = admin.resumo; $("m-uso").hidden = $("m-envios").hidden = false;
  $("m-uso").querySelector(".uso").innerHTML = `<dl>${[["Contas criadas", r.contas], ["Usaram em 30 dias", r.ativas], ["Itens guardados", r.itens], ["Contribuições", r.envios]].map(([t, n]) => `<div><dt>${t}</dt><dd>${n}</dd></div>`).join("")}</dl>
    ${barras("Contas por perfil", grupos(r.usos, PERFIS, "Outro ou não informado", 4))}${barras("Contas por estado", grupos(r.estados, ESTADOS, "Outros ou não informado", 5))}`;
  $("m-lista").innerHTML = admin.lista.map(c => {
    const aberta = ["recebido", "analise"].includes(c.situacao), quem = c.nome || "Conta excluída";
    return `<li><p class="meta"><span>${CLASSES[c.classe]}</span><span>${e(quem)}${c.nome && lugar(c) ? ", de " + e(lugar(c)) : ""}</span><span>${dia(c.criado_em)}</span></p>${corpoEnvio(c)}
      ${aberta ? `<div><label for="m-r-${c.id}">Resposta para ${e(quem.split(" ")[0])} <span class="opcional">(obrigatória para recusar)</span></label><textarea id="m-r-${c.id}" data-rascunho="${c.id}" rows="2" maxlength="600" aria-describedby="m-e-${c.id}">${e(admin.rascunhos[c.id] || "")}</textarea><p class="erro" id="m-e-${c.id}"></p></div>
      <p class="acoes julgar"><button type="button" data-conta="julgar" data-para="aceito" data-id="${c.id}">Aceitar</button><button type="button" class="leve" data-conta="julgar" data-para="recusado" data-id="${c.id}">Recusar</button>${c.situacao === "recebido" ? `<button type="button" class="leve" data-conta="julgar" data-para="analise" data-id="${c.id}">Pôr em análise</button>` : ""}</p>`
      : `${c.resposta ? `<div class="resposta"><b>Sua resposta</b>${e(c.resposta)}</div>` : ""}<p class="acoes"><button type="button" class="texto" data-conta="julgar" data-para="analise" data-id="${c.id}">Reabrir<span class="so-leitor">: ${e(c.titulo)}</span></button></p>`}</li>`; }).join("") || '<li><p>Nenhuma contribuição nesta situação.</p></li>';
  if (admin.lista.length === 200) $("m-aviso").textContent = "A lista mostra 200 envios. Use o campo “Mostrar” para ver os outros.";
}

// ------------------------------------------------------------ janelas
let quemAbriu = null;
function abrirJanela(html) { quemAbriu = document.activeElement; $("janela").innerHTML = html; $("janela").showModal(); }
const fechar = () => $("janela").close();
const focarItem = id => (document.querySelector(`[data-item="${id}"] button`) || $("b-q")).focus();

/** Tira um item e oferece voltar atrás: a anotação sai junto, e um toque sem querer não pode apagá-la. */
async function tirar(x, texto) {
  if (!await tentar(() => retirar(x.id))) return;
  app.pintarEstrelas(); listar();
  avisar(texto, () => tentar(async () => { await devolver(x); app.pintarEstrelas(); listar(); avisar("De volta à sua biblioteca."); }));
}
/** A estrela das normas, para quem entrou. Devolve true quando guardou. */
export async function alternar(id) {
  if (conta.situacao === "abrindo") await conta.pronta;
  if (!dentro()) { avisar(conta.situacao === "erro" ? FALHAS.conexao : FALHAS.sessao); app.pintarEstrelas(); return false; }
  const x = conta.itens.find(y => y.norma === id);
  if (x) { await tirar(x, x.nota ? "Norma e anotação retiradas da biblioteca." : "Norma retirada da biblioteca."); return false; }
  const ok = await tentar(() => juntar([id])); app.pintarEstrelas();
  if (ok) avisar("Norma guardada na sua biblioteca.");
  return ok;
}
/** Leva uma lista de normas para a conta e mostra a biblioteca. */
export const receber = async ids => { if (await tentar(() => juntar(ids))) { app.pintarEstrelas(); ir("biblioteca", "Normas guardadas na sua biblioteca."); } };

const ACOES = {
  async google() { if (!await entrar().catch(() => false)) avisar("Este navegador não deixa guardar a entrada. Saia da navegação privada e tente de novo."); },
  fechar,
  async repetir(b) { b.disabled = true; abrir(); await conta.pronta; b.disabled = false; if (conta.situacao === "erro") return avisar(FALHAS.conexao); app.pintarEstrelas(); pintarIcone(); ir("biblioteca"); },
  async sair() { await sair(); admin = VAZIO(); app.pintarEstrelas(); pintarIcone(); ir("entrar", "Você saiu da conta."); },
  async desistir(b) { b.disabled = true; if (await tentar(excluirConta)) { pintarIcone(); ir("entrar", "Nada foi guardado."); } else b.disabled = false; },
  privacidade() { abrirJanela(`<h2 id="h-janela">Aviso de privacidade</h2><div class="texto-longo">${$("texto-privacidade").innerHTML.replace(/<(\/?)h2/g, "<$1h3")}</div><button type="button" data-conta="fechar">Fechar</button>`); $("janela").scrollTop = 0; },
  documento(b) {
    const x = b.dataset.id && itemDe(+b.dataset.id), norma = x?.norma;
    abrirJanela(`<h2 id="h-janela">${norma ? "Anotação" : x ? "Editar documento" : "Adicionar documento"}</h2>${norma ? `<p>${e(ver(x).titulo)}</p>` : ""}
      <form data-form="documento" data-id="${x?.id || ""}" novalidate>${norma ? "" : `
        <div><label for="d-titulo">Título</label><input id="d-titulo" maxlength="160" value="${e(x?.titulo || "")}" aria-describedby="d-erro-titulo" autocomplete="off" autofocus><p class="erro" id="d-erro-titulo"></p></div>
        <div><label for="d-tipo">Tipo</label><select id="d-tipo">${opcoes(Object.entries(TIPOS), x?.tipo || "artigo")}</select></div>
        <div><label for="d-link">Link <span class="opcional">(opcional)</span></label><input id="d-link" type="url" inputmode="url" maxlength="400" placeholder="https://" value="${e(x?.link || "")}" aria-describedby="d-erro-link" autocomplete="off"><p class="erro" id="d-erro-link"></p></div>`}
        <div><label for="d-nota">Anotação${norma ? "" : ' <span class="opcional">(opcional)</span>'}</label><textarea id="d-nota" rows="4" maxlength="1000"${norma ? " autofocus" : ""}>${e(x?.nota || "")}</textarea></div>
        <p class="nota">Sua biblioteca não aparece para outras pessoas.</p>${FALHOU}
        <div class="acoes"><button type="submit">Salvar</button><button type="button" class="leve" data-conta="fechar">Cancelar</button></div></form>`);
  },
  async remover(b) { b.disabled = true; const x = itemDe(+b.dataset.id); await tirar(x, x.norma ? "Norma retirada." : "Documento excluído."); if (b.isConnected) b.disabled = false; else $("b-q").focus(); },
  async trazer(b) { const l = pendentes(); b.disabled = true; if (await tentar(() => juntar(l))) { tratar(l); app.pintarEstrelas(); await TELAS.biblioteca(); avisar(l.length === 1 ? "Norma guardada na sua biblioteca." : "Normas guardadas na sua biblioteca."); $("b-q").focus(); } b.disabled = false; },
  "nao-trazer"() { tratar(pendentes()); listar(); $("b-q").focus(); },
  async "aceitar-aviso"(b) { b.disabled = true; if (await tentar(aceitarAviso)) { for (const q of document.querySelectorAll(".novo-aviso")) q.hidden = true; avisar("Obrigado. Sua resposta foi guardada."); document.querySelector("main section:not([hidden]) h1").focus(); } b.disabled = false; },
  termo() { formTermo(); },
  "editar-envio"(b) { const c = conta.envios.find(x => x.id === +b.dataset.id); c.classe === "termo" ? formTermo(c) : formErro(c); },
  async "retirar-envio"(b) {
    const c = conta.envios.find(x => x.id === +b.dataset.id); b.disabled = true;
    const ok = await tentar(() => retirarEnvio(c.id)); listarEnvios(); $("t-contribuicoes").focus({ preventScroll: true });
    if (ok) avisar("Envio retirado.", () => tentar(async () => { const { classe, tipo, norma, titulo, texto, link } = c; await enviar({ classe, tipo, norma, titulo, texto, link }); listarEnvios(); avisar("Enviado de novo."); }));
  },
  async julgar(b) {
    const id = +b.dataset.id, para = b.dataset.para, c = admin.lista.find(x => x.id === id), texto = ($("m-r-" + id)?.value ?? c.resposta).trim();
    if (para === "recusado" && !texto) { erro("m-r-" + id, "m-e-" + id, "Explique o motivo: a pessoa vai ler esta resposta."); return $("m-r-" + id).focus(); }
    b.disabled = true;
    // Em análise, a pessoa ainda não vê resposta: o que já foi escrito fica como rascunho nesta página.
    const ok = await tentar(() => responder(id, para, para === "analise" ? "" : texto)); b.disabled = false; if (!ok) return;
    if (para === "analise") admin.rascunhos[id] = texto; else delete admin.rascunhos[id];
    await recarregarAdmin(); $("h-envios").focus({ preventScroll: true });
    avisar(para === "analise" ? "Em análise." : para === "recusado" ? "Recusado. A pessoa já vê a sua resposta." : c.classe === "termo" ? "Aceito. O termo entra no glossário na próxima atualização semanal." : "Aceito. A pessoa já vê a sua resposta.",
      () => tentar(async () => { await responder(id, c.situacao, c.resposta); if (!c.resposta) admin.rascunhos[id] = texto; await recarregarAdmin(); avisar("Mudança desfeita."); }));
  },
  async baixar() { if (!await tentar(carregarEnvios)) return; const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(copiaDosDados(), null, 2)], { type: "application/json" })); a.download = "a-cervo-meus-dados.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); },
  excluir() {
    const n = conta.itens.length;
    abrirJanela(`<h2 id="h-janela">Excluir sua conta?</h2><p>Seus dados${n ? `, sua biblioteca com ${plural(n, "item", "itens")}` : ""} suas anotações e suas contribuições serão apagados. Os termos já aceitos continuam no glossário, sem o seu nome. Não dá para desfazer.</p>${FALHOU}
      <div class="acoes"><button type="button" class="leve" data-conta="fechar" autofocus>Manter minha conta</button><button type="button" class="perigo-cheio" data-conta="excluir-mesmo">Excluir de vez</button></div>`);
  },
  async "excluir-mesmo"(b) { b.disabled = true; if (await tentar(excluirConta, x => { $("janela").querySelector(".falha").textContent = motivo(x); })) { fechar(); app.pintarEstrelas(); pintarIcone(); ir("entrar", "Sua conta foi excluída."); } b.disabled = false; },
};
const janelaDeEnvio = (titulo, id, classe, campos, nota) => abrirJanela(`<h2 id="h-janela">${titulo}</h2><form data-form="envio" data-id="${id || ""}" data-classe="${classe}" novalidate>${campos}
  <p class="nota">${nota} Quem administra a plataforma vê seu nome, sua cidade e este envio.</p>${FALHOU}<div class="acoes"><button type="submit">${id ? "Salvar" : "Enviar"}</button><button type="button" class="leve" data-conta="fechar">Cancelar</button></div></form>`);
const campoLink = (rotulo, v) => `<div><label for="d-link">${rotulo} <span class="opcional">(opcional)</span></label><input id="d-link" type="url" inputmode="url" maxlength="400" placeholder="https://" value="${e(v || "")}" aria-describedby="d-erro-link" autocomplete="off"><p class="erro" id="d-erro-link"></p></div>`;
const campoTexto = (rotulo, v, foco) => `<div><label for="d-texto">${rotulo}</label><textarea id="d-texto" rows="4" maxlength="2000" aria-describedby="d-erro-texto"${foco ? " autofocus" : ""}>${e(v || "")}</textarea><p class="erro" id="d-erro-texto"></p></div>`;
const formTermo = c => janelaDeEnvio(c ? "Editar envio" : "Sugerir termo para o glossário", c?.id, "termo", `<div><label for="d-titulo">Termo</label><input id="d-titulo" maxlength="60" value="${e(c?.titulo || "")}" aria-describedby="d-erro-titulo" autocomplete="off" autofocus><p class="erro" id="d-erro-titulo"></p></div>${campoTexto("Definição", c?.texto)}${campoLink("Link da fonte", c?.link)}`, "O termo é conferido antes de entrar no glossário de todos, sem o seu nome.");
const formErro = c => janelaDeEnvio("Editar envio", c.id, "erro", `<p>${e(c.titulo)}</p>${campoTexto("O que está errado?", c.texto, true)}${campoLink("Link oficial que comprova", c.link)}`, "Cada envio é conferido em fonte oficial.");
const erro = (campo, onde, texto) => { $(onde).textContent = texto; texto ? $(campo).setAttribute("aria-invalid", "true") : $(campo).removeAttribute("aria-invalid"); return texto && campo; };
function lerPessoa(aceite) {
  const ruim = [erro("c-nome", "c-erro-nome", $("c-nome").value.trim() ? "" : "Escreva seu nome."), aceite && erro("c-aceite", "c-erro-aceite", $("c-aceite").checked ? "" : "Marque para criar a conta.")].find(Boolean);
  if (ruim) { $(ruim).focus(); return null; }
  return { nome: $("c-nome").value, uso: $("c-uso").value, uf: $("c-uf").value, cidade: $("c-cidade").value };
}
const FORMAS = {
  async criar() {
    const p = lerPessoa(true); if (!p) return;
    const l = app.aparelho(), levar = $("c-juntar")?.checked; let faltou = false;
    // A conta já existe mesmo que as normas não cheguem: nesse caso, a biblioteca oferece trazê-las de novo.
    await criarPerfil(p, levar ? l : []).catch(x => { if (!dentro()) throw x; faltou = true; });
    if (!faltou) tratar(l);
    app.pintarEstrelas(); pintarIcone(); ir("biblioteca", levar && !faltou ? "Conta criada. Os favoritos deste aparelho já estão aqui." : "Conta criada.");
  },
  async salvar() { const p = lerPessoa(); if (!p) return; await salvarPerfil(p); cabeca("dados"); pintarIcone(); avisar("Mudanças salvas."); },
  async envio(f) {
    const id = +f.dataset.id, termo = f.dataset.classe === "termo", link = $("d-link").value.trim(), d = { texto: $("d-texto").value.trim(), link: link || null }; let r = { erros: {} };
    // O mesmo cuidado do glossário: definição clara, sem repetir o termo, e nada que já esteja na lista.
    if (termo) { r = conferirTermo($("d-titulo").value, d.texto, await app.termos()); Object.assign(d, { titulo: r.nome, texto: r.definicao }); if (!r.erros.nome && !id && termoEnviado(r.nome)) r.erros.nome = "Você já enviou este termo."; }
    const ruim = [termo && erro("d-titulo", "d-erro-titulo", r.erros.nome || ""), erro("d-texto", "d-erro-texto", r.erros.definicao || (d.texto.length < 10 ? "Explique um pouco mais." : "")), erro("d-link", "d-erro-link", linkValido(link) ? "" : "O link precisa começar com https:// e não ter espaços.")].find(Boolean);
    if (ruim) return $(ruim).focus();
    if (id) await corrigirEnvio(id, d); else await enviar({ classe: "termo", tipo: null, norma: null, ...d });
    quemAbriu = null; fechar(); listarEnvios(); $("t-contribuicoes").focus({ preventScroll: true }); avisar(id ? "Mudanças salvas." : "Enviado. Acompanhe a resposta aqui.");
  },
  async documento(f) {
    const x = f.dataset.id && itemDe(+f.dataset.id), d = { nota: $("d-nota").value.trim() };
    if (!x?.norma) {
      const link = $("d-link").value.trim(), ruim = [erro("d-titulo", "d-erro-titulo", $("d-titulo").value.trim() ? "" : "Escreva o título."), erro("d-link", "d-erro-link", !link || LINK.test(link) ? "" : "O link precisa começar com https:// e não ter espaços.")].find(Boolean);
      if (ruim) return $(ruim).focus();
      Object.assign(d, { titulo: $("d-titulo").value.trim(), tipo: $("d-tipo").value, link: link || null });
    }
    let id = x?.id;
    if (x) await mudar(id, d); else { id = (await adicionar(d)).id; filtro = { q: "", tipo: "" }; $("b-q").value = $("b-tipo").value = ""; }
    quemAbriu = null; fechar(); listar(); focarItem(id); avisar(x ? "Mudanças salvas." : "Documento adicionado.");
  },
};

/** Liga os botões e abre a conta guardada neste navegador. "a" traz o que estas telas usam do resto da plataforma. */
export function ligar(a) {
  app = a; document.documentElement.classList.add("com-conta");
  $("ir-conta").hidden = $("convite-conta").hidden = $("rodape-privacidade").hidden = false;
  document.addEventListener("click", ev => {
    if (ev.target === $("janela")) return fechar();
    const b = ev.target.closest("[data-conta]"); if (b) ACOES[b.dataset.conta](b);
  });
  document.addEventListener("submit", async ev => {
    const f = ev.target, forma = FORMAS[f.dataset.form]; if (!forma) return;
    ev.preventDefault(); const b = f.querySelector("[type=submit]"); if (b.disabled) return; // um toque duplo não cria dois
    f.querySelector(".falha").textContent = ""; b.disabled = true;
    await tentar(() => forma(f), x => { const onde = f.querySelector(".falha"); onde ? onde.textContent = motivo(x) : avisar(motivo(x)); }); b.disabled = false;
  });
  // O aviso de campo errado some quando a pessoa começa a corrigir.
  document.addEventListener("input", ev => { const c = ev.target; if (c.getAttribute("aria-invalid") && c.closest("[data-form], #form-reporte, #m-lista")) { c.removeAttribute("aria-invalid"); $(c.getAttribute("aria-describedby")).textContent = ""; } });
  $("b-q").oninput = ev => { filtro.q = ev.target.value; listar(); };
  $("b-tipo").onchange = ev => { filtro.tipo = ev.target.value; listar(); };
  // Ao fechar, o foco volta para quem abriu; se a lista foi refeita, quem salvou já escolheu o lugar.
  $("janela").addEventListener("close", () => { $("janela").replaceChildren(); if (quemAbriu?.isConnected) quemAbriu.focus({ preventScroll: true }); if (conta.situacao === "fora" && VISTAS_CONTA.some(v => !["entrar", "privacidade"].includes(v) && !$("v-" + v).hidden)) app.navegar(); listarEnvios(); });
  $("m-situacao").onchange = async ev => { admin.qual = ev.target.value; await recarregarAdmin(); };
  $("m-lista").addEventListener("input", ev => { if (ev.target.dataset.rascunho) admin.rascunhos[ev.target.dataset.rascunho] = ev.target.value; });
  conta.aoMudar = porque => {
    if (porque === "expirou") seguinte = FALHAS.sessao;
    if (porque === "expirou" && $("janela").open) return; // o que a pessoa escreveu continua na janela, que mostra o motivo
    app.contaMudou(); pintarIcone(); filtro = { q: "", tipo: "" }; admin = VAZIO();
    if (VISTAS_CONTA.some(v => v !== "privacidade" && !$("v-" + v).hidden)) app.navegar(); else trocarRecado();
  };
  addEventListener("scroll", assentar, { passive: true }); addEventListener("resize", assentar);
  abrir(); pintarIcone(); conta.pronta.then(() => { app.contaMudou(); pintarIcone(); });
}
