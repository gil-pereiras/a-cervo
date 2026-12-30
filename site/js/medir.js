// Conta o uso da plataforma no GoatCounter, sem cookies e sem identificar ninguém.
// Só totais: páginas abertas, palavras buscadas, documentos, filtros e favoritos.
import { normalizar } from "./comum.js";

/** O nome escolhido no GoatCounter (o começo de https://NOME.goatcounter.com). Vazio, nada é contado. */
export const CODIGO = "a-cervo";
/** Só o endereço publicado conta: cópias, testes e a versão aberta dentro de outra página ficam de fora. */
const ENDERECO = "gil-pereiras.github.io";
const RECUSA = "nao-medir", ESPERA = 2500;

export const ligada = () => !!CODIGO && self === top && location.hostname === ENDERECO;
export const recusou = () => { try { return localStorage.getItem(RECUSA) === "sim"; } catch { return false; } };
export const recusar = sim => { try { sim ? localStorage.setItem(RECUSA, "sim") : localStorage.removeItem(RECUSA); return true; } catch { return false; } };

/** A busca como ela é contada: sem acento nem maiúscula, para juntar as iguais. O que parece dado pessoal ou link não é enviado. */
export function termoContado(q) {
  if (/https?:|www\.|\S@\S/i.test(q) || q.replace(/\D/g, "").length > 9) return "";
  const t = normalizar(q).replace(/(\d)\.(?=\d{3})/g, "$1").replace(/[^a-z0-9/.\-]+/g, " ").trim();
  return t.length > 2 ? t.slice(0, 60).trim() : "";
}

let pagina = "", primeira = true, espera, pendente = null;
const contadas = new Set();
function enviar(dados) {
  if (!ligada() || recusou()) return;
  const p = new URLSearchParams({ ...dados, s: `${screen.width},${screen.height},${devicePixelRatio || 1}`, rnd: Math.random().toString(36).slice(2, 7) });
  if (navigator.webdriver) p.set("b", "153"); // robô: o GoatCounter separa
  const url = `https://${CODIGO}.goatcounter.com/count?${p}`;
  try { if (navigator.sendBeacon?.(url)) return; } catch { /* bloqueado: tenta como imagem */ }
  new Image().src = url;
}

export function contarPagina(caminho, titulo) {
  contarPendente();
  if (caminho === pagina) return;
  pagina = caminho;
  const dados = { p: caminho, t: titulo };
  if (primeira) {
    // De onde a pessoa veio: o site anterior e, nos links de divulgação, o nome da campanha (?utm_campaign=...).
    // A volta do login não é uma visita vinda de outro site.
    if (document.referrer && new URL(document.referrer).host !== location.host && !/^accounts\.google\.|\.supabase\.co$/.test(new URL(document.referrer).host)) dados.r = document.referrer;
    const campanha = [...new URLSearchParams(location.search)].filter(([k]) => /^utm_(campaign|source|medium)$/.test(k));
    if (campanha.length) dados.q = "?" + new URLSearchParams(campanha);
    primeira = false;
  }
  enviar(dados);
}
export const contarAcao = (acao, qual) => enviar({ p: qual ? `${acao}: ${qual}`.slice(0, 200) : acao, e: "true" });

/** A lista muda a cada letra: a busca só conta quando a pessoa para de digitar ou sai da lista, e uma vez por acesso. */
export function contarBusca(onde, q, total) {
  clearTimeout(espera);
  const termo = termoContado(q || "");
  pendente = termo ? [`busca${onde ? " em " + onde : ""}${total ? "" : " sem resultado"}`, termo] : null;
  if (pendente) espera = setTimeout(contarPendente, ESPERA);
}
export function contarPendente() {
  clearTimeout(espera);
  if (!pendente) return;
  const chave = pendente.join(": ");
  if (!contadas.has(chave)) { contadas.add(chave); contarAcao(...pendente); }
  pendente = null;
}
