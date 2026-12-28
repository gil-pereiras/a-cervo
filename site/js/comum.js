// Funções puras, sem acesso à página: também são usadas pelos testes.
export const SITUACOES = [
  { chave: "vigente", nome: "Vigente", explica: "A fonte oficial informa que a norma está em vigor." },
  { chave: "sem_revogacao", nome: "Não consta revogação expressa", explica: "Nenhuma norma posterior registrada diz que esta foi revogada. Pode estar valendo, mas também pode ter sido superada por outra sobre o mesmo assunto. Confirme antes de usar." },
  { chave: "revogada", nome: "Revogada", explica: "Outra norma retirou esta de vigor. Serve para pesquisa histórica, não como base legal atual." },
  { chave: "encerrada", nome: "Sem efeito ou finalidade cumprida", explica: "Não foi revogada, mas deixou de produzir efeitos: o prazo acabou, o objetivo foi cumprido ou o ato foi anulado." },
  { chave: "nao_informada", nome: "Não informada pela fonte", explica: "A fonte não diz se a norma está em vigor. É preciso conferir no texto ou com o órgão." },
];
export const ESFERAS = { federal: "Federal", estadual: "Estadual (Tocantins)", municipal: "Municipal (Tocantins)" };
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const ABREVIADOS = ["jan.", "fev.", "mar.", "abr.", "maio", "jun.", "jul.", "ago.", "set.", "out.", "nov.", "dez."];
const COLUNAS = ["id", "titulo", "ementa", "tipo", "orgao", "esfera", "numero", "data", "situacao", "temas", "link", "relacoes", "detalhe", "fonte", "marcas"];
// As normas de outros estados e dos municípios do Tocantins, menos Palmas, têm o lugar no começo do identificador: "go--lei-estadual-18104-2013".
export const localDe = id => /^([a-z]+)--/.exec(id)?.[1] || "";
export const esferaDe = n => n.lugar ? n.esfera === "municipal" ? `Municipal (${n.lugar.nome})` : n.lugar.nome === "Distrito Federal" ? "Distrital" : `Estadual (${n.lugar.nome})` : n.esfera === "municipal" ? "Municipal (Palmas)" : ESFERAS[n.esfera];

export const paraNorma = linha => Object.fromEntries(COLUNAS.map((c, i) => [c, linha[i]]));
export const escapar = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const numero = n => n.toLocaleString("pt-BR");
export const ano = n => n.data.slice(0, 4);

export function normalizar(texto) {
  return String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/(\d)\.(?=\d{3}(?!\d))/g, "$1").replace(/[ºª°]/g, "");
}

export function porExtenso(iso) {
  const [a, m, d] = iso.split("-");
  return d ? `${+d === 1 ? "1º" : +d} de ${MESES[m - 1]} de ${a}` : a;
}

const VAZIAS = new Set(["a", "o", "as", "os", "de", "da", "do", "das", "dos", "e", "em", "no", "na", "nos", "nas", "n", "para", "sobre", "com", "por", "que"]);
// "237/97" vira "237/1997".
const anoCompleto = t => t.replace(/(\d)\/(\d\d)(?!\d)/g, (_, n, a) => `${n}/${a > "30" ? 19 : 20}${a}`);
export const termosDe = consulta => anoCompleto(normalizar(consulta)).split(/[^a-z0-9]+/).filter(t => t && !VAZIAS.has(t));

const PESO_TIPO = { "Constituição": 9, "Lei Complementar": 7, "Lei": 7, "Decreto-Lei": 5, "Decreto": 4, "Resolução": 4, "Instrução Normativa": 2 };

/** Prepara o texto pesquisável de uma norma. */
export function indexar(n, apelido, temas) {
  n.apelido = apelido || "";
  n._titulo = normalizar(`${n.titulo} ${n.orgao} ${ano(n)}`);
  n._apelido = normalizar(n.apelido);
  n._tudo = ` ${n._titulo} ${n._apelido} ${normalizar(n.ementa)} ${normalizar(n.temas.map(t => temas[t]).join(" "))} ${normalizar(n.numero)}`;
  return n;
}

function pontuar(n, termos) {
  let p = 0;
  for (const t of termos) {
    if (/^\d+$/.test(t)) {
      // Números precisam bater inteiros: "357" não deve trazer "1357".
      if (normalizar(n.numero) === t) p += 60;
      else if (ano(n) === t) p += 15;
      else if (new RegExp(`(^|\\D)${t}(\\D|$)`).test(n._tudo)) p += 2;
      else return -1;
    } else {
      // Tolera plural simples: "barragens" encontra "barragem".
      const raiz = t.length > 5 ? t.replace(/(oes|ais|eis|ens|es|s)$/, "") : t;
      const onde = n._tudo.indexOf(` ${raiz}`);
      if (onde < 0 && !(raiz.length > 3 && n._tudo.includes(raiz))) return -1;
      if (n._apelido.includes(raiz)) p += 40;
      if (n._titulo.includes(raiz)) p += 12;
      p += onde >= 0 ? 4 : 1;
    }
  }
  if (n._apelido) p += 12;
  // Norma fora de vigor desce na lista; a pontuação mínima é zero para não sumir do resultado.
  return Math.max(0, p + (PESO_TIPO[n.tipo] || 0) + (n.situacao === 2 || n.situacao === 3 ? -30 : 0));
}

/** Aplica filtros, busca e ordenação. Todos os termos precisam aparecer. */
export function filtrar(normas, f) {
  const termos = termosDe(f.q || ""), saida = [];
  for (const n of normas) {
    if (f.municipio && (n.esfera !== "municipal" || (localDe(n.id) || "palmas") !== f.municipio)) continue;
    if (f.esfera && n.esfera !== f.esfera) continue;
    if (f.situacao && SITUACOES[n.situacao].chave !== f.situacao) continue;
    if (f.tipo && n.tipo !== f.tipo) continue;
    if (f.orgao && n.orgao !== f.orgao) continue;
    if (f.tema && !n.temas.includes(f.tema)) continue;
    if (f.de && (!n.data || ano(n) < f.de)) continue;
    if (f.ate && (!n.data || ano(n) > f.ate)) continue;
    const p = termos.length ? pontuar(n, termos) : 0;
    if (p >= 0) saida.push([p, n]);
  }
  const recente = (a, b) => b[1].data.localeCompare(a[1].data);
  if (f.ordem === "antigas") saida.sort((a, b) => (a[1].data || "9").localeCompare(b[1].data || "9"));
  else if (f.ordem === "recentes" || !termos.length) saida.sort(recente);
  else saida.sort((a, b) => b[0] - a[0] || recente(a, b));
  return saida.map(x => x[1]);
}

/** Monta referência (NBR 6023) e chamada no texto (NBR 10520). A parte em negrito vem separada. */
export function citar(n, autorias, hoje = new Date()) {
  const a = ano(n), federal = n.esfera === "federal";
  const fora = n.lugar, df = fora?.nome === "Distrito Federal";
  const lugar = fora ? fora.nome.toUpperCase() + (fora.uf ? ` (${fora.uf})` : "") : federal ? "BRASIL" : n.esfera === "estadual" ? "TOCANTINS" : "PALMAS (TO)";
  const orgao = /\bDNPM\b/.test(n.titulo) ? "Departamento Nacional de Produção Mineral" : autorias[n.orgao];
  const cidade = fora ? fora.capital || fora.nome : federal ? "Brasília, DF" : "Palmas";
  const editor = orgao || (federal ? "Presidência da República" : df ? "Governo do Distrito Federal" : n.esfera === "estadual" ? "Governo do Estado" : "Prefeitura Municipal");
  // O lugar entre parênteses, no fim do título, só serve à plataforma: na referência ele já abre a linha.
  let antes = `${lugar}. ${orgao ? orgao + ". " : ""}`, titulo = fora ? n.titulo.replace(/ \([^()]*\)$/, "") : n.titulo, ementa = "";
  if (n.tipo === "Constituição") {
    antes = "BRASIL. [Constituição (1988)]. ";
    titulo = "Constituição da República Federativa do Brasil de 1988";
  } else if (!n.marcas.includes("d") && !/^(Sem ementa|Ementa não)/.test(n.ementa)) {
    // Algumas fontes anotam a revogação dentro da ementa; isso não faz parte da referência.
    ementa = n.ementa.replace(/[\s\-–(.]*(REVOGAD[OA]\b|RETIFICAÇÃO|(Revogad|REVOGAD|Alterad)[oa]s? pel[oa]\b)[^]*$/, "").replace(/[\s.;,]+$/, "");
    if (ementa) ementa += ". ";
  }
  const acesso = `${hoje.getDate()} ${ABREVIADOS[hoje.getMonth()]} ${hoje.getFullYear()}`;
  const depois = `. ${ementa}${cidade}: ${editor}, ${a || "[s. d.]"}.${n.link ? ` Disponível em: ${n.link}. Acesso em: ${acesso}.` : ""}`;
  return { antes, titulo, depois, texto: antes + titulo + depois,
    chamada: `(${fora ? fora.nome : { BRASIL: "Brasil", TOCANTINS: "Tocantins", "PALMAS (TO)": "Palmas" }[lugar]}, ${a || "[s. d.]"})`,
    semEmenta: !ementa && n.tipo !== "Constituição" };
}

export function planilha(cabecalho, linhas) {
  // Células que começam com = + - @ seriam lidas como fórmula pela planilha.
  const c = v => `"${String(v ?? "").replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  return "\ufeff" + [cabecalho, ...linhas].map(l => l.map(c).join(";")).join("\r\n");
}
export const csv = (normas, temas) => planilha(["Norma", "Tipo", "Órgão", "Esfera", "Data", "Situação", "Temas", "Ementa", "Link", "Fonte"],
  normas.map(n => [n.titulo, n.tipo, n.orgao, esferaDe(n), n.data, SITUACOES[n.situacao].nome, n.temas.map(t => temas[t]).join("; "), n.ementa, n.link, n.fonte]));

// ------------------------------------------------------------ projetos de lei
export const CASAS = { camara: "Câmara dos Deputados", senado: "Senado Federal", tocantins: "Assembleia do Tocantins", palmas: "Câmara de Palmas" };
export const FASES = ["Aguardando encaminhamento", "Em análise nas comissões", "Perto da votação", "Tramita junto com outro projeto", "Em análise na outra Casa", "Aprovado, na etapa final", "Fase não informada pela fonte"];
const COLUNAS_PROJETO = ["id", "casa", "sigla", "numero", "ano", "ementa", "data", "fase", "situacao", "movimento", "temas", "muda", "texto"];
const NOMES_PROJETO = { PL: "Projeto de Lei", PLP: "Projeto de Lei Complementar", PEC: "Proposta de Emenda à Constituição", PLS: "Projeto de Lei do Senado", PLC: "Projeto de Lei Complementar" };

export function paraProjeto(linha, temas) {
  const p = Object.fromEntries(COLUNAS_PROJETO.map((c, i) => [c, linha[i]]));
  p.titulo = `${p.sigla} ${String(p.numero).replace(/\B(?=(\d{3})+$)/g, ".")}/${p.ano}`;
  p.nome = NOMES_PROJETO[p.sigla.split(" ")[0]] || "Projeto";
  p._tudo = ` ${normalizar(`${p.sigla} ${p.numero} ${p.ano} ${p.nome} ${p.ementa} ${p.temas.map(t => temas[t]).join(" ")}`)} `;
  return p;
}
/** Página oficial e canal de participação de cada projeto. */
export function enderecos(p) {
  if (p.casa === "camara") return { pagina: `https://www.camara.leg.br/propostas-legislativas/${p.id}`, opinar: `https://www.camara.leg.br/enquetes/${p.id}`, canal: "Votar na enquete da Câmara" };
  if (p.casa === "senado") return { pagina: `https://www25.senado.leg.br/web/atividade/materias/-/materia/${p.id}`, opinar: `https://www12.senado.leg.br/ecidadania/visualizacaomateria?id=${p.id}`, canal: "Opinar na consulta do Senado" };
  return { pagina: p.casa === "tocantins" ? `https://sapl.al.to.leg.br/materia/${p.id}` : `https://palmas.nexlegis.com.br/materias/${p.id}` };
}
// Endereços que permitem abrir o documento dentro de outra página, conferidos em dezembro de 2026. O valor diz se o documento é PDF.
// Senado, Ibama, normas.leg.br, gov.br, ANM, Anvisa e Assembleia (leis) proíbem: esses continuam em outra aba.
const ABRE_NO_MODAL = {
  "www.camara.leg.br": true, "sapl.al.to.leg.br": true, "nexlegis.s3.us-east-2.amazonaws.com": true, "conama.mma.gov.br": true, "pesquisa.in.gov.br": true,
  "www.planalto.gov.br": false, "www.in.gov.br": false, "in.gov.br": false, "www2.camara.leg.br": false,
};
/** Para o texto de uma norma ou projeto: o endereço seguro e se é PDF, ou null quando o documento não abre no modal. */
export function paraModal(endereco) {
  let u; try { u = new URL(endereco); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !Object.hasOwn(ABRE_NO_MODAL, u.hostname)) return null;
  u.protocol = "https:"; // uma página segura não mostra documento por endereço http
  return { url: u.href, pdf: ABRE_NO_MODAL[u.hostname] };
}
/** Confere se todas as palavras da consulta estão no texto. Números precisam bater inteiros. */
function procura(consulta) {
  const termos = termosDe(consulta || "").map(t => /^\d+$/.test(t) ? new RegExp(`(^|\\D)${t}(\\D|$)`) : t.length > 5 ? t.replace(/(oes|ais|eis|ens|es|s)$/, "") : ` ${t}`);
  return texto => termos.every(t => t instanceof RegExp ? t.test(texto) : texto.includes(t));
}
export function filtrarProjetos(projetos, f) {
  const serve = procura(f.q), saida = projetos.filter(p => (!f.casa || p.casa === f.casa) && (!f.fase || p.fase === +f.fase) && (!f.tema || p.temas.includes(f.tema)) &&
    (!f.muda || p.muda.includes(f.muda)) && serve(p._tudo));
  return f.ordem === "novos" ? saida.sort((a, b) => b.data.localeCompare(a.data)) : saida;
}

// ------------------------------------------------------------ unidades de conservação e espécies ameaçadas
export const ESTADOS = { AC: "Acre", AL: "Alagoas", AM: "Amazonas", AP: "Amapá", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MG: "Minas Gerais", MS: "Mato Grosso do Sul", MT: "Mato Grosso",
  PA: "Pará", PB: "Paraíba", PE: "Pernambuco", PI: "Piauí", PR: "Paraná", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RO: "Rondônia", RR: "Roraima", RS: "Rio Grande do Sul", SC: "Santa Catarina", SE: "Sergipe", SP: "São Paulo", TO: "Tocantins" };
export const ESFERAS_UC = ["Federal", "Estadual", "Municipal"];
export const RISCOS = [["VU", "Vulnerável"], ["EN", "Em perigo"], ["CR", "Criticamente em perigo"], ["CR (PE)", "Possivelmente extinta"], ["EW", "Extinta na natureza"]];
const COLUNAS_UNIDADE = ["codigo", "nome", "categoria", "ufs", "esfera", "ano", "ato", "norma", "municipios", "plano", "conselho", "orgao", "area", "bioma", "copia"];
const COLUNAS_ESPECIE = ["nome", "popular", "grupo", "familia", "ordemBio", "risco", "lista"];
const comColunas = (linha, colunas) => Object.fromEntries(colunas.map((c, i) => [c, linha[i]]));
// A busca trata hífen e apóstrofo como espaço: "onca pintada" encontra "onça-pintada".
const pesquisavel = t => ` ${normalizar(t).replace(/[-'’´/(),]+/g, " ")} `;

export function paraUnidade(linha, categorias) {
  const u = comColunas(linha, COLUNAS_UNIDADE);
  [u.tipo, u.grupo] = categorias[u.categoria];
  // Um número é a cópia do ato guardada no cadastro nacional; um texto é o endereço informado pelo órgão gestor ou, com "=" na frente, o do portal oficial da cidade.
  u.link = typeof u.copia === "number" ? `https://cnuc-backend.mma.gov.br/api/v1/anexo/atolegal/${u.copia}` : (u.copia || "").replace(/^=/, "");
  u.origem = !u.link ? "" : typeof u.copia === "number" ? "cópia guardada no cadastro nacional" : u.copia[0] === "=" ? "portal oficial do município" : "endereço informado no cadastro nacional";
  u._tudo = pesquisavel(`${u.nome} ${u.tipo} ${u.municipios} ${u.ufs.map(x => ESTADOS[x]).join(" ")} ${u.ato} ${u.bioma} ${u.orgao}`);
  // O nome sem a categoria, para a ordem alfabética não juntar todos os parques.
  u._ordem = normalizar(u.nome).replace(/^(reserva particular do patrimonio natural|area de protecao ambiental|area de relevante interesse ecologico|refugio de vida silvestre|reserva de desenvolvimento sustentavel|estacao ecologica|reserva (biologica|extrativista)|monumento natural|parque|floresta)\s+((nacional|estadual|municipal|natural)\s+)*((d[aeo]s?|e)\s+)?/, "");
  return u;
}
export function filtrarUnidades(unidades, f) {
  const serve = procura(f.q), saida = unidades.filter(u => (!f.uf || u.ufs.includes(f.uf)) && (!f.categoria || u.tipo === f.categoria) && (!f.grupo || u.grupo === f.grupo) &&
    (!f.bioma || u.bioma === f.bioma) && (!f.esfera || ESFERAS_UC[u.esfera] === f.esfera) && (!f.norma || u.norma === f.norma) && serve(u._tudo));
  const nome = (a, b) => a._ordem.localeCompare(b._ordem);
  return saida.sort(f.ordem === "nome" ? nome : f.ordem === "maiores" ? (a, b) => b.area - a.area || nome(a, b) : (a, b) => b.ano - a.ano || nome(a, b));
}
export function paraEspecie(linha, { grupos, listas }) {
  const x = comColunas(linha, COLUNAS_ESPECIE);
  x.grupo = grupos[x.grupo]; [x.nomeLista, x.anoLista, x.norma] = listas[x.lista];
  x._tudo = pesquisavel(`${x.nome} ${x.popular} ${x.grupo} ${x.familia} ${x.ordemBio}`);
  return x;
}
export function filtrarEspecies(especies, f) {
  const serve = procura(f.q);
  return especies.filter(x => (!f.grupo || x.grupo === f.grupo) && (!f.risco || RISCOS[x.risco][0] === f.risco) && (!f.norma || x.norma === f.norma) && serve(x._tudo))
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

// ------------------------------------------------------------ glossário
// Termos enviados por usuários seguem o padrão dos termos do acervo: nome curto e definição com ao menos 40 letras. Não há máximo: cortar um conceito legal pode mudar o sentido dele.
export const DEFINICAO = { min: 40 };
const maiuscula = t => t.charAt(0).toUpperCase() + t.slice(1);
// "APP (Área de Preservação Permanente)" também responde por "APP" e por "Área de Preservação Permanente".
const nomesDe = t => [t, ...t.split(/[()]/)].map(x => normalizar(x).trim()).filter(Boolean);
export function conferirTermo(nome, definicao, existentes) {
  const limpar = t => String(t ?? "").replace(/\s+/g, " ").trim(), erros = {};
  nome = maiuscula(limpar(nome).replace(/[.,;:]+$/, ""));
  definicao = maiuscula(limpar(definicao));
  if (definicao && !/[.!?]$/.test(definicao)) definicao = definicao.replace(/[,;:]+$/, "") + ".";
  const letras = t => t.replace(/[^\p{L}]/gu, ""), gritado = t => letras(t).length > 12 && letras(t) === letras(t).toUpperCase();
  const improprio = t => /https?:|www\.|\S@\S|[<>]/i.test(t);
  const meus = nomesDe(nome), igual = existentes.find(x => nomesDe(x).some(n => meus.includes(n)));
  if (letras(nome).length < 2) erros.nome = "Escreva o termo.";
  else if (nome.length > 60) erros.nome = "Use no máximo 60 letras no termo.";
  else if (improprio(nome)) erros.nome = "Escreva só o termo, sem links nem e-mail.";
  else if (gritado(nome)) erros.nome = "Não escreva tudo em maiúsculas. Só siglas ficam assim.";
  else if (igual) erros.nome = `Este termo já está no glossário: ${igual}.`;
  const d = normalizar(definicao), repete = meus.some(n => d === n || d.startsWith(n + " "));
  if (!definicao) erros.definicao = "Escreva a definição.";
  else if (improprio(definicao)) erros.definicao = "Escreva só a explicação, sem links nem e-mail.";
  else if (gritado(definicao)) erros.definicao = "Não escreva tudo em maiúsculas.";
  else if (repete || /^(é|são|significa|trata-se)\s/i.test(definicao)) erros.definicao = "Comece direto pela explicação, sem repetir o termo nem usar “é”. Exemplo: “Área em que toda a água da chuva escoa para um mesmo rio ou lago.”";
  else if (definicao.length < DEFINICAO.min) erros.definicao = `Explique um pouco mais: a definição precisa ter ao menos ${DEFINICAO.min} letras.`;
  return { nome, definicao, erros };
}

// Palavras-chave da página da norma. Só entra termo escrito na ementa ou no apelido, para que a busca por ele sempre encontre a própria norma.
const TERMOS = ("agrotóxicos|água subterrânea|água potável|águas residuárias|Amazônia Legal|animais silvestres|animais domésticos|aquicultura|aquífero|arborização|área de preservação permanente|"
  + "área de proteção ambiental|áreas contaminadas|áreas degradadas|assoreamento|aterro sanitário|auto de infração|avaliação de impacto|bacia hidrográfica|balneabilidade|barragens|biodiversidade|biocombustíveis|"
  + "biossegurança|caatinga|caça|cadastro ambiental rural|camada de ozônio|carbono|carvão|catadores|cavernas|cerrado|coleta seletiva|combustíveis|comitê de bacia|compensação ambiental|comunidades tradicionais|"
  + "condicionantes|conservação do solo|corredores ecológicos|corte de árvores|crédito rural|crimes ambientais|defensivos agrícolas|defeso|desastres|desenvolvimento sustentável|desertificação|desmatamento|diversidade biológica|drenagem|"
  + "economia solidária|ecoturismo|educação ambiental|efeito estufa|efluentes|embalagens|emissões|energia elétrica|energia eólica|energia nuclear|energia solar|esgotamento sanitário|esgoto|espécies ameaçadas|espécies exóticas|"
  + "estação ecológica|estudo de impacto ambiental|eventos críticos|extração mineral|fauna silvestre|fertilizantes|floresta nacional|floresta plantada|florestas públicas|fogo|fundo clima|gás natural|garimpo|gerenciamento costeiro|gestão ambiental|"
  + "ICMS ecológico|impacto ambiental|incêndios florestais|infrações|inspeção veicular|lixo|licença ambiental|licenciamento ambiental|limpeza urbana|logística reversa|loteamento|madeira|mananciais|manejo florestal|"
  + "manguezal|mar territorial|Mata Atlântica|material genético|matas ciliares|mineração|monitoramento|monumento natural|mudança do clima|multas|nascentes|óleo|organismos geneticamente modificados|orla|ozônio|outorga|padrões de qualidade|"
  + "pagamento por serviços ambientais|Pantanal|parcelamento do solo|parque estadual|parque municipal|parque nacional|patrimônio genético|perfuração de poços|pesca|petróleo|pilhas e baterias|piracema|piscicultura|plano de manejo|"
  + "plano diretor|plásticos|pneus|poços|política nacional do meio ambiente|poluição|poluição atmosférica|poluição do ar|poluição sonora|população indígena|povos indígenas|praias|produtos perigosos|produtos químicos|queimadas|qualidade da água|"
  + "qualidade do ar|quilombolas|radioativos|reciclagem|recuperação ambiental|recursos hídricos|recursos pesqueiros|reflorestamento|regularização ambiental|regularização fundiária|reposição florestal|reserva biológica|reserva extrativista|reserva legal|"
  + "reserva particular do patrimônio natural|resíduos de serviços de saúde|resíduos da construção civil|resíduos perigosos|resíduos sólidos|reuso de água|Rio Tocantins|Rio Araguaia|ruído|sacolas plásticas|saneamento básico|sanções administrativas|segurança de barragens|"
  + "sementes|serviços ambientais|substâncias|supressão de vegetação|terras indígenas|transporte|tratamento de esgoto|turismo|unidades de conservação|uso do solo|uso da água|usinas|vegetação nativa|veículos|veredas|vigilância sanitária|zona costeira|zona de amortecimento|zoneamento|zoneamento ecológico-econômico|"
  + "abastecimento de água|agricultura|biomas|conselho consultivo|conselho deliberativo|conselho gestor|energias renováveis|fiscalização|flora|fauna|florestas|fundo municipal de meio ambiente|incentivos fiscais|irrigação|pecuária|processo administrativo|taxa de controle|cavidades naturais|sítios arqueológicos|maus-tratos|importação|exportação|minério|navegação").split("|");
const raizDe = t => t.length > 5 ? t.replace(/(oes|ais|eis|ens|es|s)$/, "") : t;
const PADROES = TERMOS.map(t => [t[0].toUpperCase() + t.slice(1), new RegExp("\\b" + termosDe(t).map(raizDe).join("[a-z]*(?: (?:d[aeo]s?|e|em|n[ao]s?|a|ao|por|para))* ") + "[a-z]*")]);

/** Até quatro palavras-chave: termos da ementa, na ordem em que aparecem, completados pelos temas. "serve" recusa a que não leva a mais nada. */
export function palavrasChave(n, temas, serve = () => true) {
  const texto = normalizar(`${n.apelido || ""}. ${n.ementa}`).replace(/-/g, " "), achados = [];
  for (const [nome, padrao] of PADROES) { const m = padrao.exec(texto); if (m) achados.push({ nome, busca: { q: nome.toLowerCase() }, de: m.index, ate: m.index + m[0].length }); }
  // "Resíduos sólidos" dispensa "resíduos"; o termo mais longo fica.
  const saida = achados.filter(a => !achados.some(b => b !== a && b.de <= a.de && b.ate >= a.ate && b.ate - b.de > a.ate - a.de)).sort((a, b) => a.de - b.de);
  const iguais = (a, b) => termosDe(a).map(raizDe).join() === termosDe(b).map(raizDe).join();
  for (const t of n.temas) if (t !== "outros" && !saida.some(p => iguais(p.nome, temas[t]))) saida.push({ nome: temas[t], busca: { tema: t } });
  const quatro = [];
  for (const p of saida) if (quatro.length < 4 && serve(p.busca)) quatro.push({ nome: p.nome, busca: p.busca });
  return quatro;
}
