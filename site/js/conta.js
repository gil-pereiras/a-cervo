// Conta opcional: entrada com o Google e a biblioteca de cada pessoa, guardadas no Supabase.
// Aqui ficam só os pedidos e os dados; as telas estão em telas-conta.js e as regras de acesso, em banco/.
import { ligada as publicada } from "./medir.js";

/** Endereço e chave pública do projeto. As duas são feitas para aparecer no navegador: quem protege os dados são as regras do banco. */
const SERVICO = "https://iixzdhzcwduwlnnqdppz.supabase.co", CHAVE = "sb_publishable_mhnQPoPoeKLWFEX4H6A_ZQ_w-0FZfsx";
/** O login está aberto a todos. Com false, ele só aparece no navegador que abriu a plataforma uma vez com ?conta=teste. */
export const ABERTA = true;
/** Versão do aviso de privacidade que a pessoa aceita ao criar a conta. Mude quando o texto mudar. */
export const AVISO = "2026-12-31";
export const LIMITE = 500;

const SESSAO = "a-cervo-conta", TESTE = "a-cervo-conta-teste", IDA = "a-cervo-entrada", ESPERA = 15000;
const NORMA = /^[a-z0-9-]{1,200}$/;
const lerDe = (onde, k) => { try { return JSON.parse(self[onde].getItem(k)); } catch { return null; } };
const gravarEm = (onde, k, v) => { try { v == null ? self[onde].removeItem(k) : self[onde].setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

let teste = false;
export function ligada() {
  if (!publicada()) return false;
  if (new URLSearchParams(location.search).get("conta") === "teste") { teste = true; gravarEm("localStorage", TESTE, true); }
  return ABERTA || teste || lerDe("localStorage", TESTE) === true;
}

// ------------------------------------------------------------ sessão
/** envios: o que a pessoa enviou, ou null antes de carregar. pendentes: quantos envios esperam resposta, só para quem administra (null para os outros).
    situacao: "fora", "abrindo", "sem-perfil" (entrou, mas ainda não criou a conta), "dentro" ou "erro" (há sessão, mas o serviço não respondeu). */
export const conta = { situacao: "fora", pessoa: null, itens: [], envios: null, pendentes: null, pronta: Promise.resolve(), aoMudar: () => {} };
let sessao = null, lida = 0;
export const dentro = () => conta.situacao === "dentro";

/** Falha com um motivo que a tela sabe explicar: "conexao", "sessao", "limite", "envios" ou "outro". */
class Falha extends Error { constructor(motivo, detalhe = "") { super(detalhe || motivo); this.motivo = motivo; } }
async function pedir(caminho, { metodo = "GET", corpo, ficha, prefere } = {}) {
  let r;
  try {
    r = await fetch(SERVICO + caminho, { method: metodo, signal: AbortSignal.timeout(ESPERA), cache: "no-store", referrerPolicy: "origin",
      headers: { apikey: CHAVE, ...(ficha && { Authorization: `Bearer ${ficha}` }), ...(corpo && { "Content-Type": "application/json" }), ...(prefere && { Prefer: prefere }) }, body: corpo && JSON.stringify(corpo) });
  } catch { throw new Falha("conexao"); }
  const texto = await r.text().catch(() => ""); let dados = null;
  try { dados = texto ? JSON.parse(texto) : null; } catch { /* página de erro, não dados */ }
  if (r.ok) return dados;
  const f = new Falha(r.status >= 500 || r.status === 429 ? "conexao" : /^limite de .* envios/.test(dados?.message) ? "envios" : dados?.message?.startsWith("limite de") ? "limite" : "outro", dados?.message || dados?.msg || String(r.status));
  f.status = r.status; throw f;
}
function guardarSessao(d) {
  // Só o necessário: a ficha que o Google devolve para outros usos dele não é guardada.
  const u = d.user || {}, m = u.user_metadata || {};
  sessao = { ficha: d.access_token, renovar: d.refresh_token, ate: Date.now() + (d.expires_in || 3600) * 1000, id: u.id || sessao?.id, email: u.email || sessao?.email || "", nome: m.full_name || m.name || sessao?.nome || "" };
  gravarEm("localStorage", SESSAO, sessao);
}
const VAZIA = { situacao: "fora", pessoa: null, itens: [], envios: null, pendentes: null };
function encerrar() {
  sessao = null; lida = 0; gravarEm("localStorage", SESSAO, null);
  Object.assign(conta, VAZIA);
}
/** Uma aba renova por vez: a ficha de renovação só vale uma vez, e a outra aba aproveita a nova. */
const emFila = f => navigator.locks ? navigator.locks.request(SESSAO, f) : f();
async function ficha(forcar) {
  if (!sessao) throw new Falha("sessao");
  if (!forcar && sessao.ate - Date.now() > 60000) return sessao.ficha;
  const velha = sessao.ficha;
  return emFila(async () => {
    if (!sessao) throw new Falha("sessao");
    const guardada = lerDe("localStorage", SESSAO);
    if (guardada?.id === sessao.id && guardada.ficha !== velha && guardada.ate - Date.now() > 60000) { sessao = guardada; return sessao.ficha; }
    try { guardarSessao(await pedir("/auth/v1/token?grant_type=refresh_token", { metodo: "POST", corpo: { refresh_token: sessao.renovar } })); }
    catch (x) { if (x.motivo === "conexao") throw x; const abrindo = conta.situacao === "abrindo"; encerrar(); if (!abrindo) conta.aoMudar("expirou"); throw new Falha("sessao"); }
    return sessao.ficha;
  });
}
async function banco(caminho, opcoes) {
  try { return await pedir("/rest/v1/" + caminho, { ...opcoes, ficha: await ficha() }); }
  catch (x) { if (x.status !== 401) throw x; return pedir("/rest/v1/" + caminho, { ...opcoes, ficha: await ficha(true) }); }
}

const funcao = (nome, corpo = {}) => banco("rpc/" + nome, { metodo: "POST", corpo });

// ------------------------------------------------------------ entrar e sair
const base64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** Leva ao Google. O segredo criado aqui fica na aba: sem ele, o código que volta no endereço não serve para ninguém. */
export async function entrar() {
  const segredo = base64(crypto.getRandomValues(new Uint8Array(48)));
  if (!gravarEm("sessionStorage", IDA, segredo)) return false;
  const p = new URLSearchParams({ provider: "google", redirect_to: location.origin + location.pathname, code_challenge: base64(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(segredo))), code_challenge_method: "s256", prompt: "select_account" });
  location.assign(`${SERVICO}/auth/v1/authorize?${p}`);
  return true;
}
/** Na volta do Google, troca o código do endereço pela sessão. Devolve "entrou", "desistiu", "falhou" ou "". */
async function voltarDoGoogle() {
  const p = new URLSearchParams(location.search), codigo = p.get("code"), erro = p.get("error") || new URLSearchParams(location.hash.slice(1)).get("error"), segredo = lerDe("sessionStorage", IDA);
  if (!segredo || !(codigo || erro)) return "";
  gravarEm("sessionStorage", IDA, null);
  history.replaceState(null, "", location.pathname + "#entrar"); // o código não fica no endereço nem no histórico
  if (erro) return erro === "access_denied" ? "desistiu" : "falhou";
  try { encerrar(); guardarSessao(await pedir("/auth/v1/token?grant_type=pkce", { metodo: "POST", corpo: { auth_code: codigo, code_verifier: segredo } })); return "entrou"; }
  catch { return "falhou"; }
}
/** Abre a conta guardada neste navegador, se houver. Quem não entrou não faz nenhum pedido ao serviço. */
export function abrir() {
  conta.pronta = (async () => {
    const volta = await voltarDoGoogle();
    sessao ||= lerDe("localStorage", SESSAO);
    if (!sessao?.renovar) { sessao = null; conta.situacao = "fora"; return volta; }
    conta.situacao = "abrindo";
    try { await carregar(); } catch (x) { if (sessao) conta.situacao = "erro"; return x.motivo === "sessao" ? "expirou" : volta && "falhou"; }
    return volta;
  })();
  return conta.pronta;
}
async function carregar() {
  const quem = sessao.id, [p] = await banco("perfis?select=nome,uso,uf,cidade,aviso,criado_em,visto_em");
  if (!p) { conta.pessoa = { nome: sessao.nome.slice(0, 80), email: sessao.email, uso: "", uf: "", cidade: "" }; conta.itens = []; conta.situacao = "sem-perfil"; return; }
  // Quem não administra recebe vazio. Se esta pergunta falhar, a conta abre do mesmo jeito.
  const [itens, pendentes] = await Promise.all([banco(LISTA), funcao("pendencias_admin").catch(() => null)]);
  if (sessao?.id !== quem) return;
  conta.pessoa = { ...p, email: sessao.email }; conta.itens = itens; conta.pendentes = pendentes; lida = Date.now(); conta.situacao = "dentro";
  // O dia do último uso, sem a hora: serve para contar quantas contas estão ativas.
  const hoje = new Date().toISOString().slice(0, 10);
  if (p.visto_em !== hoje) banco("perfis?id=eq." + quem, { metodo: "PATCH", corpo: { visto_em: hoje } }).catch(() => {});
}
export async function sair() {
  const f = sessao?.ficha; encerrar();
  if (f) await pedir("/auth/v1/logout?scope=local", { metodo: "POST", ficha: f }).catch(() => {});
}
// Entrou ou saiu em outra aba: esta acompanha.
addEventListener("storage", ev => {
  if (ev.key !== SESSAO) return;
  const nova = lerDe("localStorage", SESSAO);
  if (nova && nova.id === sessao?.id) { sessao = nova; return; }
  if (!nova && !sessao) return;
  sessao = null; Object.assign(conta, VAZIA); abrir().then(() => conta.aoMudar("outra-aba"));
});

// ------------------------------------------------------------ perfil
const limpo = p => ({ nome: p.nome.trim(), uso: p.uso || null, uf: p.uf || null, cidade: p.cidade.trim() || null });
export async function criarPerfil(p, normas) {
  try { await banco("perfis", { metodo: "POST", corpo: { ...limpo(p), aviso: AVISO } }); }
  catch (x) { if (x.status !== 409) throw x; } // já criado em outra aba
  await carregar();
  if (normas.length) await juntar(normas);
}
export async function salvarPerfil(p) {
  await banco("perfis?id=eq." + sessao.id, { metodo: "PATCH", corpo: limpo(p) });
  Object.assign(conta.pessoa, limpo(p));
}
export async function aceitarAviso() { await banco("perfis?id=eq." + sessao.id, { metodo: "PATCH", corpo: { aviso: AVISO } }); conta.pessoa.aviso = AVISO; }
/** Apaga o cadastro de entrada; perfil e biblioteca vão junto, no banco. */
export async function excluirConta() { await funcao("excluir_minha_conta"); encerrar(); }
/** Chame depois de carregarEnvios. */
export const copiaDosDados = () => { const { nome, email, uso, uf, cidade, criado_em, visto_em, aviso } = conta.pessoa;
  return { plataforma: "a-Cervo", copia_feita_em: new Date().toISOString(), perfil: { nome, email, uso, uf, cidade, conta_criada_em: criado_em, ultimo_uso: visto_em, aviso_de_privacidade: aviso }, biblioteca: conta.itens.map(({ id, ...x }) => x), contribuicoes: conta.envios.map(({ id, ...x }) => x) }; };

// ------------------------------------------------------------ biblioteca
const COLUNAS = "select=id,norma,tipo,titulo,link,nota,criado_em", LISTA = `biblioteca?${COLUNAS}&order=criado_em.desc,id.desc`;
// Uma mudança por vez, na ordem em que a pessoa pediu.
let fila = Promise.resolve();
const naFila = f => { const p = fila.then(f); fila = p.catch(() => {}); return p; };
export const normasGuardadas = () => conta.itens.filter(x => x.norma).map(x => x.norma);
export const itemDe = id => conta.itens.find(x => x.id === id);
/** Busca de novo se a lista já tem mais de meio minuto: a pessoa pode ter mudado algo em outro aparelho. */
export const atualizar = () => naFila(async () => { if (!dentro() || Date.now() - lida < 30000) return; const l = await banco(LISTA); if (dentro()) { conta.itens = l; lida = Date.now(); } });
/** Leva normas para a conta; as que já estão lá são ignoradas. A primeira da lista fica no alto. */
export const juntar = ids => naFila(async () => {
  const novas = [...new Set(ids)].filter(i => NORMA.test(i) && !normasGuardadas().includes(i));
  if (conta.itens.length + novas.length > LIMITE) throw new Falha("limite");
  if (!novas.length) return 0;
  const postas = await banco(`biblioteca?on_conflict=dono,norma&columns=norma&${COLUNAS}`, { metodo: "POST", corpo: novas.reverse().map(norma => ({ norma })), prefere: "resolution=ignore-duplicates,return=representation" });
  // Alguma já tinha sido guardada em outro aparelho: a lista de lá é a que vale.
  if (postas.length !== novas.length) { conta.itens = await banco(LISTA); lida = Date.now(); }
  else conta.itens = [...postas.sort((a, b) => b.id - a.id), ...conta.itens];
  return novas.length;
});
export const adicionar = d => naFila(async () => {
  const [x] = await banco("biblioteca?" + COLUNAS, { metodo: "POST", corpo: d, prefere: "return=representation" });
  conta.itens = [x, ...conta.itens.filter(y => y.id !== x.id)]; return x;
});
export const mudar = (id, d) => naFila(async () => {
  const [x] = await banco(`biblioteca?id=eq.${id}&${COLUNAS}`, { metodo: "PATCH", corpo: d, prefere: "return=representation" });
  if (!x) { conta.itens = conta.itens.filter(y => y.id !== id); throw new Falha("sumiu"); }
  conta.itens = conta.itens.map(y => y.id === id ? x : y);
});
export const retirar = id => naFila(async () => {
  await banco("biblioteca?id=eq." + id, { metodo: "DELETE" });
  conta.itens = conta.itens.filter(y => y.id !== id);
});
/** Põe de volta o que acabou de sair, com a anotação. */
export const devolver = x => adicionar(x.norma ? { norma: x.norma, nota: x.nota } : { tipo: x.tipo, titulo: x.titulo, link: x.link, nota: x.nota });

// ------------------------------------------------------------ contribuições
const DO_ENVIO = "select=id,classe,tipo,norma,titulo,texto,link,situacao,resposta,criado_em,respondido_em";
export async function carregarEnvios() { const l = await banco(`contribuicoes?${DO_ENVIO}&order=id.desc`); if (dentro()) conta.envios = l; }
/** d: classe, titulo e texto, com tipo, norma e link quando houver. */
export const enviar = d => naFila(async () => {
  const [x] = await banco("contribuicoes?" + DO_ENVIO, { metodo: "POST", corpo: d, prefere: "return=representation" });
  if (conta.envios) conta.envios = [x, ...conta.envios];
  if (conta.pendentes != null) conta.pendentes++;
});
// Depois que a análise começa, o banco não deixa mais mudar nem retirar: nada volta, e a lista é lida de novo.
export const corrigirEnvio = (id, d) => naFila(async () => {
  const l = await banco(`contribuicoes?id=eq.${id}&${DO_ENVIO}`, { metodo: "PATCH", corpo: d, prefere: "return=representation" });
  await carregarEnvios(); if (!l.length) throw new Falha("analise");
});
export const retirarEnvio = id => naFila(async () => {
  const l = await banco(`contribuicoes?id=eq.${id}&select=id`, { metodo: "DELETE", prefere: "return=representation" });
  await carregarEnvios(); if (!l.length) throw new Falha("analise");
  if (conta.pendentes != null) conta.pendentes--;
});

// ------------------------------------------------------------ administração (o banco confere a permissão em cada pedido)
export async function painelAdmin(qual) {
  const [resumo, lista] = await Promise.all([funcao("resumo_admin"), funcao("listar_contribuicoes", { qual })]);
  if (dentro()) conta.pendentes = resumo.pendentes;
  return { resumo, lista };
}
export const responder = (id, situacao, resposta) => naFila(() => funcao("responder_contribuicao", { qual: id, nova: situacao, mensagem: resposta }));
