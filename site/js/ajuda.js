// Ajuda guiada da página inicial: destaca uma parte por vez, escurece o resto e explica em poucas palavras.
import { ligada } from "./conta.js";

const $ = id => document.getElementById(id);
const visivel = el => el && el.getClientRects().length > 0;

// Cada passo aponta para um ou mais elementos; valem os que estiverem visíveis na tela (no celular, o botão Menu substitui o menu).
export const PASSOS = [
  [["#busca-rapida .campo"], "Busca", "Digite o número, o apelido ou o assunto da norma e escolha “Buscar”. Exemplos: 12.305, código florestal, outorga."],
  [["#avancada summary"], "Busca avançada", "Abra esta opção para filtrar por esfera, situação, tipo, órgão, tema e ano antes de buscar. Dá também para escolher um município do Tocantins."],
  [["#navegacao", "#menu"], "Menu", "Leva às outras partes da plataforma: projetos de lei, linha do tempo, trilha de estudo, documentos, disciplinas, glossário, normas ABNT e sobre os dados."],
  [["#ir-favoritos"], "Meus Favoritos", "Toque na estrela de uma norma para guardá-la. Esta estrela abre a sua lista, que fica só neste aparelho e não exige cadastro." + (ligada() ? " Se quiser a mesma lista em outros aparelhos, entre pelo ícone de pessoa, ao lado." : "")],
  [["label:has(#admin-painel)"], "Atos internos", "Nomeações, delegações e rotinas dos órgãos ficam fora da conta. Marque aqui para incluí-las nos números e na busca."],
  [["section:has(>#g-situacao)"], "Situação das normas", "Mostra quantas normas estão vigentes, revogadas ou sem confirmação. Toque em um número para ver a lista. Se não consta revogação expressa, confira antes de usar."],
  [["section:has(>#g-esfera)"], "Esfera de governo", "Separa as normas federais, do Tocantins e dos municípios. Toque em um quadro para ver as normas."],
  [["section:has(>#t-proj)"], "Projetos de lei", "São propostas que ainda não viraram lei. Você pode acompanhar cada uma e dar sua opinião nos canais oficiais."],
  [["section:has(>#g-tipo)", "section:has(>#g-orgao)"], "Tipo, órgão e tema", "As barras mostram os cinco maiores de cada grupo. Toque em uma delas para ver as normas, ou em “Ver os outros” para abrir o resto."],
  [["section:has(>#g-decada)"], "Década de publicação", "Mostra quando as normas foram publicadas. Toque em uma coluna para ver as daquele período. Logo depois, “Ver os números em tabela” traz os totais."],
  [["footer .reportar"], "Reportar erro", "Achou uma informação errada, ou sabe que uma norma foi revogada? Avise por aqui. O mesmo botão aparece em cada norma."],
  [["#ir-ajuda"], "Ajuda", "Pronto! Para rever estes passos, toque no “?” quando quiser."],
];

// Sem acesso ao armazenamento (navegação privada), a escolha vale só até a página ser recarregada.
const memoria = {};
const guardar = (onde, valor) => { memoria[onde] = valor; try { self[onde].setItem("ajuda", valor); } catch { /* fica na memória */ } };
const ler = onde => { try { return self[onde].getItem("ajuda") || memoria[onde]; } catch { return memoria[onde]; } };

let atual = -1; // -1 é o convite
const FOLGA = 12;

function alvos() {
  const achados = PASSOS[atual][0].map(s => document.querySelector(s)).filter(visivel);
  // Partes empilhadas no celular não cabem juntas: fica só a primeira.
  return uniao(achados).height > innerHeight * .55 ? achados.slice(0, 1) : achados;
}
function uniao(els) {
  const r = els.map(el => el.getBoundingClientRect()), left = Math.min(...r.map(x => x.left)), top = Math.min(...r.map(x => x.top));
  return { left, top, width: Math.max(...r.map(x => x.right)) - left, height: Math.max(...r.map(x => x.bottom)) - top };
}
function posicionar() {
  const foco = $("ajuda-foco").style, balao = $("ajuda-balao"), largura = $("ajuda").clientWidth, altura = $("ajuda").clientHeight;
  if (atual < 0) {
    Object.assign(foco, { left: "50%", top: "50%", width: 0, height: 0 });
    Object.assign(balao.style, { left: (largura - balao.offsetWidth) / 2 + "px", top: Math.max(FOLGA, (altura - balao.offsetHeight) / 2) + "px" });
    return;
  }
  // Itens baixos têm vizinhos colados: margem menor para não mostrar um pedaço deles.
  const r = uniao(alvos()), margem = r.height > 80 ? 8 : 3, left = Math.max(4, r.left - 8), top = Math.max(4, r.top - margem), right = Math.min(largura - 4, r.left + r.width + 8);
  let bottom = Math.min(altura - 4, r.top + r.height + margem);
  const h = balao.offsetHeight, acima = top - FOLGA - h;
  let y = bottom + FOLGA;
  // Em telas baixas, sem espaço nem abaixo nem acima, o destaque encolhe para o balão não cobri-lo.
  if (y + h > altura - 4) { if (acima >= 4) y = acima; else { y = altura - h - 4; bottom = y - FOLGA; } }
  Object.assign(foco, { left: left + "px", top: top + "px", width: right - left + "px", height: Math.max(0, bottom - top) + "px" });
  balao.style.top = y + "px";
  balao.style.left = Math.max(FOLGA, Math.min(left, largura - balao.offsetWidth - FOLGA)) + "px";
}
function mostrar(n) {
  atual = n;
  const convite = n < 0, ultimo = n === PASSOS.length - 1;
  $("ajuda-titulo").textContent = convite ? "Boas-vindas ao a-Cervo" : PASSOS[n][1];
  $("ajuda-texto").textContent = convite ? `Quer conhecer a página inicial? São ${PASSOS.length} passos curtos. Você pode sair quando quiser e recomeçar pelo “?”, no alto da página.` : PASSOS[n][2];
  $("ajuda-conta").innerHTML = convite ? "" : `<span aria-hidden="true">${n + 1}/${PASSOS.length}</span><span class="so-leitor">Passo ${n + 1} de ${PASSOS.length}</span>`;
  $("ajuda-barra").hidden = $("ajuda-topo").hidden = convite;
  $("ajuda-barra").max = PASSOS.length; $("ajuda-barra").value = n + 1;
  $("ajuda-nunca").hidden = !convite;
  $("ajuda-voltar").hidden = n < 1;
  $("ajuda-sair").textContent = convite ? "Agora não" : "Sair da ajuda";
  $("ajuda-sair").hidden = ultimo;
  $("ajuda-seguir").textContent = convite ? "Começar" : ultimo ? "Concluir" : "Próximo";
  if (!convite) {
    const els = alvos();
    if (!els[0].closest(".topo")) {
      // Se a parte e a explicação já cabem na tela, a página não se move; senão, ficam juntas no meio, abaixo da barra fixa.
      const r = uniao(els), barra = document.querySelector(".topo").offsetHeight - 50, h = $("ajuda-balao").offsetHeight + 28, sobra = innerHeight - barra - r.height - h;
      if (r.top < document.querySelector(".topo").getBoundingClientRect().bottom + 8 || r.top + r.height + h > innerHeight) scrollTo({ top: scrollY + r.top - barra - Math.max(16, sobra / 2), behavior: "instant" });
      // No fim da página não há como subir mais o rodapé: se a explicação não coube embaixo, a página volta um pouco e ela fica acima.
      const depois = uniao(els), falta = h - depois.top;
      if (falta > 0 && depois.top + depois.height + h > innerHeight && h + depois.height + 12 <= innerHeight) scrollBy({ top: -falta, behavior: "instant" });
    }
  }
  posicionar();
  $("ajuda-seguir").focus({ preventScroll: true });
}
function abrir(n) {
  guardar("sessionStorage", "vista");
  $("dica").hidden = true;
  $("navegacao").classList.remove("aberto"); $("menu").setAttribute("aria-expanded", "false");
  if (!$("ajuda").open) $("ajuda").showModal();
  mostrar(n);
}

/** Começa do primeiro passo. Só faz sentido com a página inicial na tela. */
export const comecar = () => abrir(0);
/** Convida uma vez a cada acesso, a menos que a pessoa tenha pedido para não ver mais. */
export const convidar = () => { if (ler("sessionStorage") !== "vista" && ler("localStorage") !== "nunca") { $("ajuda-dispensar").checked = false; abrir(-1); } };

export function ligarAjuda() {
  $("ajuda-seguir").onclick = () => {
    if (atual < PASSOS.length - 1) return mostrar(atual + 1);
    $("ajuda").close(); scrollTo({ top: 0, behavior: "instant" });
  };
  $("ajuda-voltar").onclick = () => mostrar(atual - 1);
  $("ajuda-sair").onclick = () => $("ajuda").close();
  $("ajuda-dispensar").onchange = ev => guardar("localStorage", ev.target.checked ? "nunca" : "");
  $("ajuda").onkeydown = ev => {
    if (atual < 0 || ev.target.matches("input")) return;
    if (ev.key === "ArrowRight" && atual < PASSOS.length - 1) mostrar(atual + 1);
    if (ev.key === "ArrowLeft" && atual > 0) mostrar(atual - 1);
  };
  const refazer = () => { if ($("ajuda").open) posicionar(); };
  addEventListener("scroll", refazer, { passive: true }); addEventListener("resize", refazer);
}
