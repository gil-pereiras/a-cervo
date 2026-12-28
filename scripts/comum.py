"""Funções usadas por todos os coletores e pelo gerador do site."""
import gzip
import html
import json
import re
import time
import unicodedata
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
BRUTOS = RAIZ / "dados" / "brutos"
CURADORIA = RAIZ / "dados" / "curadoria"
SITE_DADOS = RAIZ / "site" / "dados"
AGENTE = "Mozilla/5.0 (compatible; acervo-legislacao-ambiental/1.0)"

MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho",
         "agosto", "setembro", "outubro", "novembro", "dezembro"]


# Normas da planilha "Legislação Ambiental" do Arquivo do Senado que ficam fora dos anos ou das palavras procuradas.
SEMPRE = [("LEI", "601", "1850"), ("LEI", "3311", "1886"), ("DEC", "8843", "1911"), ("DPL", "4421", "1921"), ("DEC", "23672", "1934"),
          ("DEC", "1713", "1937"), ("LEI", "6453", "1977"), ("LEI", "7803", "1989"), ("DLG", "2", "1994"),
          ("DEC", "45954", "1959"), ("DEC", "73684", "1974"), ("DEC", "84019", "1979")]  # estes três criaram unidades de conservação


def baixar(url, tentativas=3, espera=40, corpo=None, cabecalhos=None, contexto=None):
    """Baixa uma URL e devolve os bytes, repetindo em caso de falha passageira. Com corpo, envia uma consulta em JSON."""
    erro = None
    for n in range(tentativas):
        try:
            pedido = urllib.request.Request(url, data=corpo, headers={"User-Agent": AGENTE, "Accept": "*/*", **(cabecalhos or {})})
            with urllib.request.urlopen(pedido, timeout=espera, context=contexto) as resposta:
                conteudo = resposta.read()
                return gzip.decompress(conteudo) if conteudo[:2] == b"\x1f\x8b" else conteudo  # há quem comprima sem perguntar
        except Exception as e:  # rede instável: qualquer falha merece nova tentativa
            erro = e
            if getattr(e, "code", None) in (400, 401, 403, 404):
                break
            time.sleep(1.5 * (n + 1))
    raise RuntimeError(f"{url}: {erro}")


def em_paralelo(funcao, itens, trabalhadores=5):
    """Executa em paralelo, com poucos trabalhadores para não sobrecarregar os sites."""
    with ThreadPoolExecutor(trabalhadores) as grupo:
        return list(grupo.map(funcao, itens))


def _acento(m):
    """Há portais que passam a ementa toda para maiúsculas, com os códigos juntos: "B&AACUTE;SICO"."""
    certo = f"&{m[1][0]}{m[1][1:].lower()};"
    return certo if html.unescape(certo) != certo else m[0].lower()


def limpar(texto):
    """Remove marcação HTML e espaços repetidos."""
    texto = re.sub(r"<(script|style)\b.*?</\1>", " ", texto or "", flags=re.S | re.I)
    texto = html.unescape(re.sub(r"&([A-Z]{3,7});", _acento, re.sub(r"<[^>]+>", " ", texto))).replace("\xa0", " ")
    texto = " ".join(texto.split())
    return re.sub(r"\s+([,.;:)])", r"\1", texto).strip()


def normalizar(texto):
    """Minúsculas e sem acentos, para comparar e buscar."""
    texto = unicodedata.normalize("NFD", texto or "")
    return "".join(c for c in texto if unicodedata.category(c) != "Mn").lower()


NOMES = ("Palmas", "Tocantins", "Lei", "Plano Diretor", "Poder Executivo", "Poder Público", "Câmara Municipal", "Lixo Zero", "Cerrado", "Taquaruçu",
         "Praia Limpa", "IPTU", "Naturatins", "COEMA", "CERH", "CAR", "APA", "ICMS", "COVID", "SIGAM", "CJAI", "PAT", "NUCON", "PDRIS", "PAE", "CEFAU",
         "Piracema", "Jalapão", "Lajeado", "Cantão", "Ilha do Bananal", "Ilha Bananal", "Meio Norte", "Rio Caiapó", "Rio Araguaia", "Rio Formoso", "Estado do Tocantins", "Serra do Lajeado", "UC", "ASAS", "Araguaína", "Araguatins",
         "Arraias", "Portaria", "Resolução", "Decreto", "Parque Estadual", "Monumento Natural", "Conselho Gestor", "Mergus octosetaceus", "Syngonanthus nitens", "PPA")


def sem_caixa_alta(ementa):
    """Ementa toda em maiúsculas é difícil de ler: passa para minúsculas e mantém os nomes mais comuns."""
    ementa = limpar(ementa)
    if sum(c.isupper() for c in ementa) < 0.6 * sum(c.isalpha() for c in ementa):
        return ementa
    ementa = ementa[:1].upper() + ementa[1:].lower()
    for nome in NOMES:
        ementa = re.sub(rf"\b{nome}\b", nome, ementa, flags=re.I)
    return re.sub(r"([-/–] ?|\b[dn]o )to\b|\bto(?=-\d{3}\b)", r"\1TO", ementa)


def data_por_extenso(texto):
    """Extrai a primeira data ('5 de janeiro de 2007' ou '05/01/2007') como AAAA-MM-DD."""
    base = normalizar(texto)
    m = re.search(r"\b(\d{1,2})\s*[ºo°]?\s*(?:de\s+)?([a-z]{4,9})\s+(?:de\s+)?(\d{4})\b", base)
    if m:
        meses = [normalizar(x) for x in MESES]
        if m[2] in meses and 1 <= int(m[1]) <= 31:
            return f"{m[3]}-{meses.index(m[2]) + 1:02d}-{int(m[1]):02d}"
    m = re.search(r"\b(\d{1,2})/(\d{1,2})/(\d{4})\b", base)
    if m and 1 <= int(m[2]) <= 12 and 1 <= int(m[1]) <= 31:
        return f"{m[3]}-{int(m[2]):02d}-{int(m[1]):02d}"
    return None


def numero_limpo(texto):
    """'12.305' -> '12305'; '006' -> '6'; '14-A' -> '14-a'."""
    n = normalizar(str(texto or "")).replace(".", "").strip()
    m = re.match(r"0*(\d+)(-[a-z])?", n)
    return (m[1] + (m[2] or "")) if m else ""


def ler_json(caminho, padrao=None):
    try:
        return json.loads(Path(caminho).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return padrao


# Alguns atos antigos trazem CPF na ementa; o acervo não precisa dele.
CPF = re.compile(r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b")


def gravar_json(caminho, dados, compacto=False):
    Path(caminho).parent.mkdir(parents=True, exist_ok=True)
    opcoes = {"separators": (",", ":")} if compacto else {"indent": 1}
    # Grava ao lado e só depois troca: se a coleta for interrompida no meio, o arquivo antigo continua inteiro.
    novo = Path(f"{caminho}.novo")
    novo.write_text(CPF.sub("[CPF oculto]", json.dumps(dados, ensure_ascii=False, **opcoes)) + "\n", encoding="utf-8")
    novo.replace(caminho)


# Palavras que indicam matéria ambiental em ementas de fontes gerais
# (Senado, Assembleia do Tocantins e Anvisa publicam sobre todos os assuntos).
AMBIENTAL = re.compile(
    r"meio ambiente|ambienta(l|is)\b|ecolog|florest|\bfauna\b|\bflora\b|silvestre|biodiversidade|"
    r"diversidade biologica|unidades? de conservacao|parques? (naciona|estadua|natura|ecolog)|"
    r"reservas? (biologic|extrativist|particular|natura)|monumentos? natura(l|is)|estac(ao|oes) ecologic|"
    r"areas? de (protecao|preservacao|relevante interesse)|\bapa\b|\bpesca|pesqueir|aquicultura|"
    r"recursos hidricos|codigo de aguas|aguas subterraneas|bacias? hidrografic|seguranca de barragens|"
    r"saneamento|abastecimento de agua|esgot(o|amento sanitario)|residuos|\blixo|reciclag|logistica reversa|agrotoxic|"
    r"poluic|poluent|poluidor|mudancas? (do clima|climatic)|efeito estufa|carbono|ozonio|"
    r"desertific|codigo de min(as|eracao)|garimp|radioativ|gerenciamento costeiro|"
    r"zona costeira|mata atlantica|\bcerrado\b|pantanal|patrimonio genetico|geneticamente modificad|"
    r"biosseguranca|substancias (quimicas|toxicas|perigosas)|produtos perigosos|mercurio|amianto|"
    r"asbesto|queimad|incendios florestais|desmatament|reflorestament|recursos naturais|sustentabilidade|"
    r"desenvolvimento sustentavel|caca\b|cetaceo|baleia|extrativis|solo agricola|conservacao do solo|"
    r"biocombustive|eficiencia energetica|energia (solar|eolica|renovavel)|fontes renovaveis|"
    r"patrimonio espeleologic|cavidades naturais|ordenamento territorial|zoneamento|maus.tratos (a|contra) (os )?anima|"
    r"vazamento de oleo|poluicao por oleo|bioeconomia|servicos ambientais|quilombol|terras indigenas|"
    r"estatuto da cidade|parcelamento do solo|politica urbana|arborizac|nascentes|veredas|manancia")
NAO_AMBIENTAL = re.compile(
    r"captacao ambiental|insurreicao|reserva de vagas|interesse social, para fins de desapropriacao|creditos? (suplementar|especia|extraordinari|adiciona)|abre ao|abertura de credito|"
    r"\bpesquisar\b|\blavrar\b|lavra de|declara de utilidade publica|utilidade publica|"
    r"cargos? (em comissao|de provimento|efetiv)|quadro de pessoal|remuneracao|vencimentos|"
    r"plano de carreira|denominac|denomina |titulo de cidada|orcamento|concurso publico|"
    r"estrutura regimental|funcoes gratificadas|ambiente de trabalho|ambiente escolar|"
    r"cavalgada|passeio ciclistico|calendario (cultural|turistico|oficial)|festejo|torneio|call center|"
    r"autoriza o poder executivo a (doar|ceder|contrair|dispor|transferir)|aporte de capital|doacao de cabelo|"
    r"disque denuncia|dia estadual|dia nacional|semana (estadual|nacional) d|\bferiado|gratificacao")


# Vida funcional de servidores: não é legislação ambiental e traz nome, saúde e matrícula de pessoas. Não é guardada.
PESSOAL = re.compile(
    r"licenca[ -]*(maternidade|paternidade|premio|medica|gestante|para tratamento|por motivo|sem (vencimento|remuneracao)|para (tratar|acompanhar|capacitacao|atividade politica))"
    r"|\bferias\b|exonera|\bdemi(ti|ssao)|aposentadoria|luto oficial|portadora? d[ao] (cpf|cedula|carteira|rg)|contratos? temporarios? d|que nomeou|alterar a lotacao|(conced\w*|autoriza\w*|pagamento de) .{0,40}\bdiarias?\b"
    r"|credenciamento dos representantes|movimentarao as contas|\bservidor[ae]?s?\b.*\b(lotad[ao]|matricula|mat)\b|\bcede(r|ncia)?\b.{0,30}\b(servidor|praca d|oficial d|policia|funcionari|militar)")
NOMEACAO = re.compile(r"\b(nome(ar?|ia|acao|ad[ao]s?|ou)|designa(r|cao|da|do)?|reintegra\w*)\b")
COLEGIADO = re.compile(r"\b(conselho|membro|comissao|comite|forum|camara tecnica|areas?\b|brigad|grupo)")


def ato_de_pessoal(ementa):
    ementa = normalizar(ementa)
    return bool(PESSOAL.search(ementa) or NOMEACAO.search(ementa) and not COLEGIADO.search(ementa))


def materia_ambiental(ementa):
    texto = normalizar(ementa)
    return bool(AMBIENTAL.search(texto)) and not NAO_AMBIENTAL.search(texto)
