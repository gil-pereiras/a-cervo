// Telas da conta: entrar, primeiro acesso, biblioteca e meus dados. Os dados e os pedidos ao serviço ficam em conta.js.
import { ESTADOS, escapar as e, normalizar } from "./comum.js";
import { conta, dentro, entrar, abrir, sair, criarPerfil, salvarPerfil, excluirConta, copiaDosDados, itemDe, juntar, adicionar, mudar, retirar, devolver, atualizar, normasGuardadas, LIMITE } from "./conta.js";

const $ = id => document.getElementById(id);
export const VISTAS_CONTA = ["entrar", "boas-vindas", "biblioteca", "dados", "privacidade"];
const USOS = [["estudante", "Para estudar (estudante)"], ["docente", "Para ensinar ou pesquisar (docente ou pesquisador)"], ["profissional", "No trabalho, em empresa ou por conta própria (profissional)"], ["servidor", "No serviço público (servidor)"], ["outro", "Outro"]];
const TIPOS = { artigo: "Artigo", livro: "Livro ou capítulo", norma: "Norma de outra fonte", academico: "Trabalho acadêmico", pagina: "Página da internet", outro: "Outro" };
const UFS = Object.entries(ESTADOS).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
const FALHAS = {
  conexao: "O serviço de contas não respondeu. Verifique a conexão e tente de novo.",
  sessao: "Sua entrada venceu. Entre de novo para continuar.",
  limite: `Sua biblioteca chega até ${LIMITE} itens. Retire algum para guardar outro.`,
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
  apagar = setTimeout(() => r.replaceChildren(), desfazer ? 9000 : 6000);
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
  if (dentro()) return vista === "dados" || vista === "favoritos" && comLista ? vista : "biblioteca";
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
  dados() { cabeca("dados"); $("meus-dados").innerHTML = campos(conta.pessoa) + `${FALHOU}<div class="acoes"><button type="submit">Salvar mudanças</button></div>`; },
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
  async sair() { await sair(); app.pintarEstrelas(); pintarIcone(); ir("entrar", "Você saiu da conta."); },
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
  baixar() { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(copiaDosDados(), null, 2)], { type: "application/json" })); a.download = "a-cervo-meus-dados.json"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); },
  excluir() {
    const n = conta.itens.length;
    abrirJanela(`<h2 id="h-janela">Excluir sua conta?</h2><p>Seus dados${n ? `, sua biblioteca com ${plural(n, "item", "itens")}` : ""} e suas anotações serão apagados. Não dá para desfazer.</p>${FALHOU}
      <div class="acoes"><button type="button" class="leve" data-conta="fechar" autofocus>Manter minha conta</button><button type="button" class="perigo-cheio" data-conta="excluir-mesmo">Excluir de vez</button></div>`);
  },
  async "excluir-mesmo"(b) { b.disabled = true; if (await tentar(excluirConta, x => { $("janela").querySelector(".falha").textContent = motivo(x); })) { fechar(); app.pintarEstrelas(); pintarIcone(); ir("entrar", "Sua conta foi excluída."); } b.disabled = false; },
};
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
  document.addEventListener("input", ev => { const c = ev.target; if (c.getAttribute("aria-invalid") && c.closest("[data-form]")) { c.removeAttribute("aria-invalid"); $(c.getAttribute("aria-describedby")).textContent = ""; } });
  $("b-q").oninput = ev => { filtro.q = ev.target.value; listar(); };
  $("b-tipo").onchange = ev => { filtro.tipo = ev.target.value; listar(); };
  // Ao fechar, o foco volta para quem abriu; se a lista foi refeita, quem salvou já escolheu o lugar.
  $("janela").addEventListener("close", () => { $("janela").replaceChildren(); if (quemAbriu?.isConnected) quemAbriu.focus({ preventScroll: true }); if (!dentro() && !$("v-biblioteca").hidden) app.navegar(); });
  conta.aoMudar = porque => {
    if (porque === "expirou") seguinte = FALHAS.sessao;
    if (porque === "expirou" && $("janela").open) return; // o que a pessoa escreveu continua na janela, que mostra o motivo
    app.pintarEstrelas(); pintarIcone(); filtro = { q: "", tipo: "" };
    if (VISTAS_CONTA.some(v => v !== "privacidade" && !$("v-" + v).hidden)) app.navegar(); else trocarRecado();
  };
  abrir(); pintarIcone(); conta.pronta.then(() => { app.pintarEstrelas(); pintarIcone(); });
}
