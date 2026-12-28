"""Leitores dos portais de legislação que não usam o SAPL: um para cada estado e um para cada sistema usado pelas câmaras do Tocantins.

Todos recebem (lugar, desde). "desde" é a data da última leitura: com ela, leem-se só as páginas mais novas; sem ela, tudo.
Devolvem a lista de normas e {"lidas": quantas foram examinadas}. Quem decide se a norma é ambiental é a mesma regra do resto do acervo.
"""
import base64
import http.cookiejar
import json
import re
import ssl
import threading
import time
import urllib.request
from datetime import date
from html import unescape
from urllib.parse import quote, urlencode, urljoin

from comum import AGENTE, ato_de_pessoal, baixar, data_por_extenso, em_paralelo, limpar, materia_ambiental, normalizar

# Palavras usadas nos portais que só respondem a buscas por texto.
PALAVRAS = ["ambiental", "ambientais", "meio ambiente", "florestal", "florestais", "floresta", "fauna", "flora", "hídricos", "bacia hidrográfica", "bacias hidrográficas",
            "resíduos", "lixo", "saneamento", "esgotamento", "pesca", "conservação", "parque estadual", "poluição", "agrotóxicos", "climáticas", "desmatamento",
            "queimadas", "silvestres", "zoneamento", "ecológico", "ecológica", "abastecimento de água", "carbono", "quilombolas", "reciclagem", "nascentes", "mananciais"]


def _html(url, espera=90, tentativas=5, **opcoes):
    dados = baixar(url, tentativas, espera, **opcoes)
    try:
        return dados.decode("utf-8")
    except UnicodeDecodeError:
        return dados.decode("cp1252", "replace")


def _dia(texto):
    """Data em 'dd/mm/aaaa', 'dd.mm.aaaa' ou por extenso."""
    return data_por_extenso(re.sub(r"\b(\d{1,2})[.-](\d{1,2})[.-](\d{4})\b", r"\1/\2/\3", texto)) or ""


def _titulo(texto):
    """'LEI Nº 15.267 DE 22 DE DEZEMBRO DE 2026' -> tipo, número, ano, data. None quando não é um título de norma."""
    texto = re.sub(r"\bOrd\.", "Ordinária", re.sub(r"\bComp\.", "Complementar", limpar(texto).strip("(*) ."), flags=re.I), flags=re.I)
    m = re.match(r"([A-Za-zÀ-ú][A-Za-zÀ-ú\- ]*?)[\s,]*(?:n\s*[.º°ª\s]*[º°ª]?\s*|\s)(\d[\d.]*)(?:-?[A-Z]\b)?(?:\s*/\s*(\d{4}))?", texto, re.I)
    if not m:
        return None
    data = _dia(texto)
    ano = m[3] or data[:4] or (re.findall(r"\b(1[89]\d\d|20\d\d)\b", texto[m.end():]) or [""])[0]
    return m[1].strip(), m[2].strip(".").replace(".", ""), ano, data if data[:4] == ano else ""


def _norma(id_, tipo, numero, ano, data, ementa, link, situacao=""):
    return {"id": str(id_), "tipo": limpar(tipo), "numero": str(numero or "").strip(), "ano": str(ano or ""), "data": data or "",
            "ementa": limpar(ementa), "link": link.replace("http://", "https://"), "situacao": situacao}


def _ambientais(normas):
    """Fica com as normas de matéria ambiental, uma vez cada."""
    return list({n["id"]: n for n in normas if n and materia_ambiental(n["ementa"]) and not ato_de_pessoal(n["ementa"])}.values())


def _varrer(pagina, consultas, desde, trabalhadores=3):
    """pagina(consulta, número) devolve (normas, total de páginas). Lê a primeira de cada consulta e, na leitura completa, as demais."""
    consultas = list(consultas)
    primeiras = em_paralelo(lambda c: pagina(c, 1), consultas, trabalhadores)
    normas = [n for itens, _ in primeiras for n in itens]
    if not desde:
        resto = [(c, p) for c, (_, paginas) in zip(consultas, primeiras) for p in range(2, paginas + 1)]

        perdidas = []

        def seguinte(x):
            try:
                return pagina(*x)
            except RuntimeError as e:
                if "HTTP Error 404" in str(e):  # a busca anuncia mais páginas do que entrega
                    return [], 0
                perdidas.append(x)  # uma ou outra página que dá erro no servidor não invalida a leitura
                if len(perdidas) > max(2, len(resto) // 20):
                    raise
                print(f"    página pulada: {e}", flush=True)
                return [], 0
        normas += [n for itens, _ in em_paralelo(seguinte, resto, trabalhadores) for n in itens]
    return _ambientais(normas), {"lidas": len(normas)}


# ---------------------------------------------------------------- estados
TIPOS_MG = {"LEI": "Lei", "LCP": "Lei Complementar", "LC": "Lei Complementar", "DEC": "Decreto", "DEL": "Decreto-Lei", "LDL": "Lei Delegada", "EMC": "Emenda à Constituição"}


def minas(lugar, desde):
    api = "https://dadosabertos.almg.gov.br/api/v2/legislacao/mineira/pesquisa/direcionada"

    def pagina(assunto, p):
        d = json.loads(baixar(f"{api}?{urlencode({'tp': 100, 'p': p, 'ass': assunto, 'resumido': 'true', 'formato': 'json'})}", 4, 90))["resultado"]
        normas = [_norma(r["numDoc"], TIPOS_MG[r["tipo"]], r["numero"], r["ano"], f"{r['data'][:4]}-{r['data'][4:6]}-{r['data'][6:]}", r.get("ementa"),
                         f"https://www.almg.gov.br/legislacao-mineira/{r['tipo']}/{r['numero']}/{r['ano']}/", "revogada" if "REVOGAD" in (r.get("situacao") or "") else "")
                  for r in d.get("listaItem") or [] if r["tipo"] in TIPOS_MG]
        return normas, -(-int(d["noDocumentos"]) // 100)
    return _varrer(pagina, ["MEIO AMBIENTE", "RECURSOS HÍDRICOS", "SANEAMENTO", "FAUNA", "FLORESTA", "RESÍDUOS"], desde)


def sao_paulo(lugar, desde):
    """O serviço da Assembleia separa por tema e por situação. Temas: meio ambiente, defesa animal, agricultura, energia, desenvolvimento urbano e saúde."""
    api, temas = "https://baleg-api-prd.al.sp.gov.br/normas", ["346", "1003", "593", "425", "1006", "356"]

    def pagina(consulta, p):
        d = json.loads(baixar(f"{api}?{urlencode({**consulta, 'page': p - 1, 'size': 100})}", 4, 90))
        normas = [_norma(r["idNorma"], r["tipo"], r["nuNorma"], r["data"][-4:], _dia(r["data"]), r["dsEmenta"], f"https://www.al.sp.gov.br/norma/{r['idNorma']}") for r in d["content"]]
        return normas, d["totalPages"]
    consultas = [{"idsTema": t} for t in temas]
    normas, extra = _varrer(pagina, consultas, desde)
    todas = {n["id"]: {**n, "situacao": "sem_revogacao"} for n in normas}
    # As que saíram de vigor são relidas por inteiro: uma norma antiga pode ter sido revogada ontem. 4 é eficácia exaurida; 5, revogada.
    for codigo, situacao in ((4, "encerrada"), (5, "revogada")):
        fora, _ = _varrer(pagina, [{**c, "idsSituacao": codigo} for c in consultas], None)
        todas |= {n["id"]: {**n, "situacao": situacao} for n in fora}
    return list(todas.values()), extra


def rio_de_janeiro(lugar, desde):
    """Lista completa, 500 leis por página, com a situação de cada uma. O portal recebe em base64 o endereço da lista."""
    portal = "https://www3.alerj.rj.gov.br/lotus_notes/default.asp?id=2&url="

    def link(caminho):
        return portal + quote(base64.b64encode(caminho.encode()).decode())
    normas, lidas = [], 0
    for tipo, lista in (("Lei", "LeiOrdInt"), ("Lei Complementar", "LeiCompInt")):
        inicio, antes = 1, None
        while True:
            pagina = _html(link(f"/CONTLEI.NSF/{lista}?OpenForm&Start={inicio}&Count=500"))
            linhas = re.findall(r'(?s)data-role="(/CONTLEI\.NSF/\w+/(\w{32})\?OpenDocument)[^>]*>([^<]*)</a>(.*?)</tr>', pagina, re.I)
            if not linhas or linhas[0][1] == antes:
                break
            antes, lidas = linhas[0][1], lidas + len(linhas)
            for caminho, codigo, numero, resto in linhas:
                celulas = [limpar(c) for c in re.findall(r"(?s)<td[^>]*>(.*?)</td>", resto)]
                ano = next((c for c in celulas if re.fullmatch(r"\d{4}", c)), "")
                situacao = next((s for c in celulas[:4] for s in [normalizar(c)] if len(c) < 60 and re.search(r"vigor|revogad|inconstituc|suspens", s)), "")
                ementa = max(celulas[1:-1] or [""], key=len)
                normas.append(_norma(codigo, tipo, numero.strip(), ano, "", ementa, link(caminho),
                                     "vigente" if situacao == "em vigor" else "revogada" if situacao.startswith("revogad") else ""))
            if desde or len(linhas) < 490:
                break
            inicio += len(linhas) - 1  # a lista repete a última linha da página anterior
    return _ambientais(normas), {"lidas": lidas}


def _ano_a_ano(codigo, tipo):
    """Os anos da lista de um tipo de norma e a função que lê cada um; escolher o ano é enviar o formulário da página."""
    url = f"https://legis.alepe.pe.gov.br/lista.aspx?tiponorma={codigo}"
    inicial = _html(url)
    campos = {m[0]: unescape(m[1]) for m in re.findall(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', inicial)}

    def linhas(pagina):
        return [_norma(c, tipo, re.sub(r"\D", "", n), d[-4:], _dia(d), e, f"https://legis.alepe.pe.gov.br/texto.aspx?id={c}&tipo=")
                for c, n, d, e in re.findall(r"(?s)nome-norma\"><a href='texto\.aspx\?id=(\d+)[^>]*>[^<]*?n°\s*([\d.]+)[^<]*</a>.*?DOE\s*(\d\d/\d\d/\d{4}).*?</ul>.*?<td[^>]*>(.*?)</td>", pagina)]

    def do_ano(ano):
        corpo = urlencode({**campos, "__EVENTTARGET": "ctl00$conteudo$ddlAno", "ctl00$conteudo$ddlAno": ano}).encode()
        return linhas(_html(url, corpo=corpo))
    return re.findall(r'<option[^>]*value="(\d{4})"', inicial), do_ano, linhas(inicial)


def pernambuco(lugar, desde):
    """Uma lista por ano. Só leis: a lista de decretos passa de 7 MB por ano."""
    normas, lidas = [], 0
    for codigo, tipo in ((1, "Lei"), (2, "Lei Complementar")):
        anos, do_ano, atual = _ano_a_ano(codigo, tipo)
        achadas = [n for parte in em_paralelo(do_ano, anos[1:2] if desde else anos[1:], 3) for n in parte] + atual
        lidas += len(achadas)
        normas += achadas
    return _ambientais(normas), {"lidas": lidas}


def decretos_pernambuco():
    """Por ano, a função que lê os decretos: só servem para achar os que criaram unidades de conservação."""
    anos, do_ano, _ = _ano_a_ano(6, "Decreto")
    return {ano: lambda ano=ano: do_ano(ano) for ano in anos}


def bahia(lugar, desde):
    # O servidor só aceita uma cifra que o Python deixa de fora por padrão. O certificado continua sendo conferido.
    base, contexto = "https://www.legislabahia.ba.gov.br", ssl.create_default_context()
    contexto.set_ciphers("ECDHE+AESGCM:AES256-GCM-SHA384")
    # "parque estadual" e "abastecimento de água" trariam milhares de normas de outros assuntos, em mais de cem páginas.
    curtas = {"parque estadual": "parque", "abastecimento de água": "abastecimento"}
    limite = time.monotonic() + 30 * 60  # um portal instável não pode segurar a atualização inteira

    def pagina(palavra, p):
        if time.monotonic() > limite:
            raise RuntimeError("a leitura passou de 30 minutos")
        texto = _calma("bahia", f"{base}/documentos?{urlencode({'ementa': palavra, 'page': p - 1})}", 1.5, 40, tentativas=8, contexto=contexto)  # o servidor falha em boa parte dos pedidos
        normas = []
        for caminho, titulo, ementa, categoria in re.findall(r'(?s)<b class="clearfix"><a href="(/documentos/[^"]+)"[^>]*>(.*?)</a></b></a>(.*?)</span>.*?<td[^>]*>(.*?)</td>', texto):
            t = _titulo(titulo)
            if t and not limpar(categoria).startswith(("Portaria", "Instru", "Decretos Simples", "Decretos Financeiros")):
                normas.append(_norma(caminho.rsplit("/", 1)[1], *t, ementa, base + caminho))
        total = re.search(r"\d+ - \d+ de (\d+)", texto)
        return normas, -(-int(total[1]) // 20) if total else 1
    return _varrer(pagina, [curtas.get(p, p) for p in PALAVRAS], desde, 1)  # com dois pedidos ao mesmo tempo, o servidor responde com erro


def rondonia(lugar, desde):
    """Uma página por ano, com todas as normas e ementas."""
    base = "https://ditel.casacivil.ro.gov.br/COTEL/Livros/"
    anos = range(date.today().year - 1 if desde else 1982, date.today().year + 1)

    def do_ano(consulta):
        lista, tipo, ano = consulta
        texto = _html(f"{base}{lista}.aspx?ano={ano}")
        normas = []
        for codigo, titulo, ementa in re.findall(r'(?s)detalhes\.aspx\?coddoc=(\d+)"[^>]*>(.*?)</a>.*?ementadoc\w*"[^>]*>(.*?)</span>', texto):
            t = _titulo(titulo)
            if t:
                normas.append(_norma(codigo, tipo, t[1], t[2] or ano, t[3], ementa, f"{base}detalhes.aspx?coddoc={codigo}"))
        return normas
    consultas = [(l, t, a) for l, t in (("listleiord", "Lei"), ("listleicomp", "Lei Complementar"), ("listdecnum", "Decreto")) for a in anos]
    normas = [n for parte in em_paralelo(do_ano, consultas, 3) for n in parte]
    return _ambientais(normas), {"lidas": len(normas)}


def rio_grande_do_norte(lugar, desde):
    def pagina(tipo, p):
        texto = _html(f"https://www.al.rn.leg.br/legislacao/{tipo}?page={p}")
        normas = []
        for url, titulo, ementa in re.findall(r"""(?s)<li[^>]*>\s*<a href=['"]([^'"]+)['"][^>]*>(.*?)</a>(.*?)</li>""", texto):
            t = _titulo(titulo)
            if t and "/storage/" in url:
                normas.append(_norma(url.rsplit("/", 1)[1].split(".")[0], *t, ementa, url))
        return normas, max([1, *map(int, re.findall(r"[?&]page=(\d+)", texto))])
    return _varrer(pagina, ["leis-ordinarias", "leis-complementares"], desde, 2)


def ceara(lugar, desde):
    """As leis já vêm separadas por assunto; leem-se os dois que tratam de meio ambiente."""
    base = "https://belt.al.ce.gov.br"

    def pagina(assunto, p):
        texto = _html(f"{base}/index.php/legislacao-do-ceara/organizacao-tematica/{assunto}?start={(p - 1) * passo}")
        normas = []
        for caminho, titulo, resto in re.findall(r'(?s)<h3 class="catItemTitle">\s*<a href="([^"]+)"[^>]*>(.*?)</a>(.*?)(?=<h3 class="catItemTitle"|$)', texto):
            t, ementa = _titulo(titulo), re.search(r'(?s)catItemExtraFieldsValue">(.*?)</li>', resto) or re.search(r'(?s)catItemIntroText">(.*?)</div>', resto)
            if t and ementa:
                normas.append(_norma(re.search(r"/item/(\d+)", caminho)[1], *t, ementa[1], base + caminho))
        ultima = max([0, *map(int, re.findall(r"[?&;]start=(\d+)", texto))])
        return normas, ultima // passo + 1
    passo = 14
    return _varrer(pagina, ["meio-ambiente-e-desenvolvimento-do-semiarido", "desenv-regional-recursos-hidricos-minas-e-pesca"], desde, 2)


def santa_catarina(lugar, desde):
    """Leis da Assembleia e decretos do Executivo. A busca não ordena por data: lê tudo a cada vez."""
    base, hoje = "https://leis.alesc.sc.gov.br", date.today().isoformat()

    def pagina(consulta, p):
        parte, palavra = consulta
        texto = _html(f"{base}/{parte}?{urlencode({'search': palavra, 'page': p})}")
        normas = []
        for cartao in texto.split('<div class="card-title h5">')[1:]:
            m, ementa = re.search(r'<a href="/ato-normativo/(\d+)">(.*?)</a>', cartao), re.search(r'(?s)resultado-ementa">(.*?)</p>', cartao)
            if not m or not ementa:
                continue
            decreto = re.match(r"DEC-0*(\d+)\s+(\d\d/\d\d/(\d{4}))", m[2])
            t = ("Decreto", decreto[1], decreto[3], _dia(decreto[2])) if decreto else _titulo(m[2])
            fim = re.search(r"Vigência\s*\d\d/\d\d/\d{4}\s*-\s*(\d\d/\d\d/\d{4})", limpar(cartao))
            if t:
                normas.append(_norma(m[1], *t, ementa[1], f"{base}/ato-normativo/{m[1]}", "encerrada" if fim and _dia(fim[1]) < hoje else ""))
        total = re.search(r"Exibindo\s*\d+\s*-\s*\d+\s*de\s*([\d.]+)", limpar(texto))
        return normas, -(-int(total[1].replace(".", "")) // 5) if total else 1
    palavras = ["meio ambiente", "ambiental", "recursos hídricos", "resíduos sólidos", "saneamento", "fauna", "florestal", "poluição", "pesca", "unidade de conservação"]
    return _varrer(pagina, [(parte, f'"{p}"' if " " in p else p) for parte in ("legislativo", "executivo") for p in palavras], None)


PARANA = "https://www.legislacao.pr.gov.br/legislacao/pesquisarAto.do"
_parana, _vez_parana = [], threading.Lock()


def pesquisar_parana(palavra, ano_inicial, ano_final):
    """Leis e decretos com a palavra na súmula. O portal exige uma sessão, aberta com a página de pesquisa."""
    def abrir(url, corpo=None):
        for n in range(3):
            try:
                return _parana[0].open(url, corpo, timeout=90).read().decode("utf-8", "replace")
            except OSError:
                if n == 2:
                    raise
                time.sleep(5 * (n + 1))
    with _vez_parana:
        if not _parana:
            _parana.append(urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())))
            _parana[0].addheaders = [("User-Agent", AGENTE)]
            abrir(f"{PARANA}?action=iniciarProcesso&retiraLista=true&site=1")
        campos = [("pesquisou", ""), ("opcaoAno", 2), ("opcaoNro", 1), ("optTexto", 1), ("texto", palavra), ("anoInicialAto", ano_inicial), ("anoFinalAto", ano_final),
                  ("nroInicialAto", ""), ("nroFinalAto", ""), ("tiposAto", 1), ("tiposAto", 3), ("tiposAto", 11), ("site", 1)]  # leis, leis complementares e decretos
        texto = abrir(f"{PARANA}?action=listar&opt=t&site=1", urlencode(campos, encoding="cp1252", errors="replace").encode())
        time.sleep(1)
    return [_norma(id_, *t, ementa, f"{PARANA}?action=exibir&codAto={id_}")
            for id_, titulo, ementa in re.findall(r'(?s)<div id="(\d+)_epigrafeAto">(.*?)</div>.*?_descricaoItemAto">(.*?)</div>', texto) if (t := _titulo(titulo))]


def parana(lugar, desde):
    hoje = date.today().year
    normas = [n for palavra in PALAVRAS for n in pesquisar_parana(palavra, hoje - 1 if desde else 1947, hoje)]
    return _ambientais(normas), {"lidas": len(normas)}


def amazonas(lugar, desde):
    """A busca devolve só trechos do texto: para ter a ementa, abre-se a página de cada lei encontrada."""
    base = "https://legisla.imprensaoficial.am.gov.br"

    def achar(palavra, p):
        try:
            texto = _html(f"{base}/diario_am/pesquisar?{urlencode({'q': palavra, 'page': p})}")
        except RuntimeError as e:
            if "404" in str(e):  # a busca anuncia mais páginas do que entrega
                return [], 0
            raise
        blocos = re.findall(r'(?s)<h4>(.*?)</h4>.*?href="(/diario_am/\d+/\d{4}/\d+/\d+)', texto)
        total = re.search(r"([\d.]+) lei\(s\) encontrada", texto)
        return [(limpar(t), c) for t, c in blocos if normalizar(limpar(t)).strip("(* )").startswith("lei")], -(-int(total[1].replace(".", "")) // 10) if total else 1
    palavras = ["meio ambiente", "ambiental", "recursos hídricos", "resíduos sólidos", "unidade de conservação", "fauna", "pesca", "florestal", "saneamento", "poluição"]
    primeiras = em_paralelo(lambda p: achar(p, 1), palavras, 3)
    achadas = {c: t for lista, _ in primeiras for t, c in lista}
    if not desde:
        resto = [(q, p) for q, (_, paginas) in zip(palavras, primeiras) for p in range(2, paginas + 1)]
        achadas |= {c: t for lista, _ in em_paralelo(lambda x: achar(*x), resto, 3) for t, c in lista}

    def abrir(par):
        caminho, titulo = par
        t = _titulo(titulo)
        texto = limpar(_html(base + caminho))
        # A ementa fica entre a última repetição do título e a fórmula de promulgação.
        m = re.search(r"\d{4}\W+((?:(?!DE \d{4}\b).){15,900}?)\s*(?:FA[ÇC]O SABER|O (?:PRESIDENTE|GOVERNADOR)|A (?:MESA|ASSEMBLEIA)|O POVO)", texto)
        return t and m and _norma(caminho.rsplit("/", 1)[1], *t, m[1], base + caminho)
    normas = [n for n in em_paralelo(abrir, sorted(achadas.items()), 3) if n]
    return _ambientais(normas), {"lidas": len(achadas)}


# ---------------------------------------------------------------- câmaras do Tocantins
# Muitas câmaras dividem o mesmo servidor: poucas visitas por vez em cada sistema, com pausa.
_travas = {"megasoft": threading.Semaphore(2), "datalins": threading.Semaphore(2)}


def _calma(sistema, url, pausa=0.7, espera=90, **opcoes):
    trava = _travas.setdefault(sistema, threading.Lock())
    with trava:
        time.sleep(pausa)
        return _html(url, espera, **opcoes)


def megasoft(lugar, desde):
    """Portal com cartões em /legislacao: tipo e número, data, título e ementa; quarenta por página."""
    base, normas, p, paginas = lugar["site"], [], 1, 1
    while p <= paginas:
        texto = _calma("megasoft", f"{base}/legislacao/t/t/t/t/t/t/t/{p}")
        paginas = 1 if desde else max([1, *map(int, re.findall(r"/legislacao/(?:t/){7}(\d+)", texto))])
        for url, corpo in re.findall(r'(?s)<!-- Card do documento -->\s*<a href="([^"]+)"(.*?)(?=<!-- Card do documento -->|<!-- Paginação|<footer|$)', texto):
            etiqueta = limpar((re.search(r"(?s)<!-- Tags -->.*?<span[^>]*>(.*?)</span>", corpo) or ["", ""])[1])
            titulo = limpar((re.search(r"(?s)<h3[^>]*>(.*?)</h3>", corpo) or ["", ""])[1])
            ementa = limpar((re.search(r"(?s)<!-- Ementa -->\s*<p[^>]*>(.*?)</p>", corpo) or ["", ""])[1])
            data = _dia((re.search(r"\d\d/\d\d/\d{4}", corpo) or [""])[0])
            m = re.match(r"(.*?)\s*N[º°o]\s*([\d.]+)", etiqueta)
            t = _titulo(titulo)
            tipo, numero = (m[1], m[2].replace(".", "")) if m else (t[:2] if t else (etiqueta, ""))
            ano = t[2] if t and t[2] else data[:4]
            # Algumas leis só existem no diário oficial do próprio portal: o código leva junto o nome da página.
            normas.append(_norma("-".join(url.rstrip("/").split("/")[-2:]), tipo, numero, ano, data, _sem_titulo(ementa, titulo), urljoin(base, url)))
        p += 1
    return _ambientais(normas), {"lidas": len(normas)}


def _sem_titulo(ementa, titulo=""):
    """Tira do começo da ementa a repetição do título: 'Lei nº 12/2024 - Dispõe sobre…'."""
    limpa = re.sub(r"^\W*(?:lei|decreto)(?: \w+)?\s+n?[º°o.\s]*\d[\d.]*(?:\s*/\s*\d{2,4})?(?:,?\s*de\s+\d+[º°]?\s+de\s+\w+\s+de\s+\d{4})?\s*[-–:.,]*\s*(?=\w{4})", "", ementa, flags=re.I)
    return limpa if len(limpa) > 20 else ementa or titulo


def datalins(lugar, desde):
    """Portal com uma tabela por tipo de documento, em /documentos?tipo=. Sem o período, ele mostra só os últimos três anos."""
    base, normas, periodo = lugar["site"], [], f"data1=1900-01-01&data2={date.today().isoformat()}"
    inicial = _calma("datalins", f"{base}/documentos?tipo=4&{periodo}")
    opcoes = re.findall(r'<option[^>]*value="?(\d+)"?[^>]*>\s*([^<]*?)\s*</option>', inicial)
    tipos = {c: t for c, t in opcoes if re.fullmatch(r"(lei|leis|decreto|decretos|lei(s)? (complementar(es)?|municipa(l|is)|ordinarias?|organica|do plano diretor)|codigos?)", normalizar(unescape(t)))} or {"4": "Lei"}
    for codigo, tipo in tipos.items():
        p, paginas = 1, 1
        while p <= paginas:
            texto = inicial if (codigo, p) == ("4", 1) else _calma("datalins", f"{base}/documentos?tipo={codigo}&{periodo}&page={p}")
            paginas = 1 if desde else max([paginas, *map(int, re.findall(r"[?&;]page=(\d+)", texto))])
            for data, numero, ementa, link in re.findall(r'(?s)<td[^>]*>\s*(\d\d/\d\d/\d{4})\s*</td>\s*<td[^>]*>(.*?)</td>\s*<td[^>]*>(.*?)</td>.*?href="([^"]*documentos/[^"]+)"', texto):
                n = re.search(r"([\d.]+)\s*(?:/\s*(\d{4}))?", limpar(numero))
                if n:
                    singular = re.sub(r"^Leis", "Lei", re.sub(r"^Decretos", "Decreto", unescape(tipo)))
                    normas.append(_norma(link.split("documentos/")[1], singular, n[1].replace(".", ""), n[2] or data[-4:], _dia(data), _sem_titulo(limpar(ementa)), urljoin(base + "/", link)))
            p += 1
    return _ambientais(normas), {"lidas": len(normas)}


def nucleogov(lugar, desde):
    """Portal de acesso à informação que responde em JSON à própria página."""
    base, normas, inicio = lugar["site"], [], 0
    while True:
        d = json.loads(_calma("nucleogov", f"{base}/api/leis", corpo=urlencode({"acao": "listar", "limit": f"{inicio}, 200"}).encode()))
        for r in d["dados"]:
            data = (r["data_publicacao"] or "")[:10]
            n = re.search(r"(\d[\d.]*)(?:\s*/\s*(\d{4}))?", r["numero"] or "")
            normas.append(_norma(r["id"], {"2": "Lei Complementar", "3": "Emenda à Lei Orgânica"}.get(r["tipo"], "Lei"), n[1].replace(".", "") if n else "",
                                 (n and n[2]) or data[:4], data, _sem_titulo(limpar(r["ementa"])), f"{base}/cidadao/legislacao/lei/id={r['id']}"))
        inicio += len(d["dados"])
        if desde or not d["dados"] or inicio >= int(d["total"]):
            return _ambientais(normas), {"lidas": inicio}


def acervo(lugar, desde):
    """Portal com a lista em /legislacao, um cartão por norma."""
    base, normas, p, paginas = lugar["site"], [], 1, 1
    while p <= paginas:
        texto = _calma("acervo", f"{base}/legislacao?pagina={p}")
        paginas = 1 if desde else max([paginas, *map(int, re.findall(r"[?&;]pagina=(\d+)", texto))])
        for cartao in re.findall(r'(?s)<article class="pg-acervo-card">(.*?)</article>', texto):
            m = re.search(r'(?s)<a href="([^"]*/norma/([^"]+))"[^>]*>(.*?)</a>', cartao)
            t, ementa = m and _titulo(m[3]), re.search(r'(?s)card__description">(.*?)</p>', cartao)
            if t and ementa:
                data = _dia(limpar(cartao.split("card__meta")[-1]))
                normas.append(_norma(m[2], t[0], t[1], t[2] or data[:4], data, ementa[1], urljoin(base, m[1])))
        p += 1
    return _ambientais(normas), {"lidas": len(normas)}


def documentos(lugar, desde):
    """Portal com uma tabela única em /documentos/leis; o resumo de muitas leis fica em branco."""
    base, normas, p, paginas = lugar["site"], [], 1, 1
    while p <= paginas:
        texto = _calma("documentos", f"{base}/documentos/leis?pagina={p}")
        paginas = 1 if desde else max([paginas, *map(int, re.findall(r"[?&;]pagina=(\d+)", texto))])
        for data, url, titulo, ementa in re.findall(r'(?s)<tr>\s*<td>([^<]*)</td>\s*<td><a href="([^"]+)">(.*?)</a>.*?</td>\s*<td>(.*?)</td>', texto):
            t = _titulo(titulo)
            if t:
                normas.append(_norma(url.rsplit("/", 1)[1], t[0], t[1], t[2] or data[-4:], t[3], re.sub(r"^Assunto:\s*", "", limpar(ementa)) or titulo, url))
        p += 1
    return _ambientais(normas), {"lidas": len(normas)}


def atos(lugar, desde):
    """Portal da transparência com os 'Atos normativos próprios' em cartões; lê só leis e decretos.
    O número da norma só aparece no nome do arquivo anexado."""
    normas, lidas, lista = [], 0, lugar["site"] + "/transparencia/informacoes-institucionais/" + lugar["lista"]
    inicial = _calma("megasoft", lista)
    tipos = {c: limpar(t) for c, t in re.findall(r'(?s)[?&;]tipo=(\d+)[^"]*"[^>]*>(.*?)</a>', inicial) + re.findall(r'<option value="(\d{2,})"[^>]*>([^<]*)', inicial)}
    for codigo, tipo in tipos.items():
        if not re.fullmatch(r"(leis?|decretos?|lei (complementar|municipal|ordinaria|organica))", normalizar(tipo)):
            continue
        p, paginas = 1, 1
        while p <= paginas:
            texto = _calma("megasoft", f"{lista}?tipo={codigo}&page={p}")
            paginas = 1 if desde else max([paginas, *map(int, re.findall(rf"tipo={codigo}&(?:amp;)?page=(\d+)", texto))])
            for linha in re.findall(r"(?s)<tr[^>]*>(.*?)</tr>", texto):  # portais que ainda usam a tabela
                c = [limpar(x) for x in re.findall(r"(?s)<td[^>]*>(.*?)</td>", linha)]
                url, n = re.search(r'href="([^"]*/documentos/(\d+)/download/\d+)"', linha), re.search(r"(\d[\d.]*)(?:\s*/\s*(\d{4}))?", c[1]) if len(c) > 3 else None
                lidas += len(c) > 3
                if url and n:
                    normas.append(_norma(url[2], re.sub(r"s$", "", tipo.capitalize()), n[1].replace(".", ""), n[2] or c[0][-4:], _dia(c[0]), _sem_titulo(c[3]), url[1]))
            for cartao in re.split(r"(?=<span[^>]*>\s*\d\d/\d\d/\d{4}\s*</span>)", texto)[1:]:
                lidas += 1
                data, url = _dia(limpar(cartao[:200])[:10]), re.search(r'href="([^"]+/storage/[^"]+)"', cartao)
                m = re.search(r"Histórico\s*(.*?)\s*Ver anexos\s*\(\d+\)\s*(.*?\.pdf)", limpar(cartao), re.S)
                n = m and re.search(r"(\d[\d.]*)\s*[-/_]\s*(\d{4}|\d\d)\b", m[2])
                if url and n:  # cartão
                    normas.append(_norma(url[1].rsplit("/", 1)[1].split(".")[0], re.sub(r"s$", "", tipo.capitalize()), n[1].strip(".").replace(".", ""), n[2] if len(n[2]) == 4 else "20" + n[2], data, _sem_titulo(m[1]), url[1]))
            p += 1
    return _ambientais(normas), {"lidas": lidas}


def _conferido(leitor):
    """Uma página que mudou de formato devolve zero normas sem dar erro: melhor avisar e manter o que havia."""
    def ler(lugar, desde):
        normas, extra = leitor(lugar, desde)
        if not extra["lidas"]:
            raise RuntimeError("nenhuma norma na página: o portal pode ter mudado de formato")
        return normas, extra
    return ler


def tabela(lugar, desde):
    """Portal de prefeitura que traz na própria página a tabela completa, usada pelos botões de Excel e PDF."""
    texto = _calma("tabela", lugar["link"], espera=120)
    normas, lidas = [], 0
    for linha in re.findall(r"(?s)<tr[^>]*>(.*?)</tr>", texto.split('id="tabelaExportLegislacao"')[-1].split("</table>")[0]):
        c = [limpar(x) for x in re.findall(r"(?s)<td[^>]*>(.*?)</td>", linha)]
        n = re.match(r"([\d.]+)(?:\s*/\s*(\d{4}))?", c[0]) if len(c) == 5 else None
        lidas += len(c) == 5
        if n and re.match(r"(lei|decreto)", normalizar(c[3])):
            tipo, ano = re.sub(r"^Leis Municipais", "Lei", re.sub(r"^Decretos", "Decreto", c[3], flags=re.I), flags=re.I), n[2] or c[1][-4:]
            normas.append(_norma(f"{normalizar(tipo).replace(' ', '-')}-{n[1]}-{ano}", tipo, n[1].replace(".", ""), ano, _dia(c[1]), _sem_titulo(c[4]), f"{lugar['link']}&numero={quote(c[0], safe='')}"))
    return _ambientais(normas), {"lidas": lidas}


def publicacoes(lugar, desde):
    """Portal de prefeitura com as publicações em /legislacao, doze por página; só interessam leis e decretos."""
    base, normas, lidas, inicio, ultimo = lugar["site"], [], 0, 0, 0
    while inicio <= ultimo:
        texto = _calma("publicacoes", f"{base}/legislacao{f'/{inicio}' if inicio else ''}")
        ultimo = 24 if desde else max([ultimo, *map(int, re.findall(r'/legislacao/(\d+)"', texto))])
        for cartao in re.split(r'(?=<a [^>]*/legislacao/\?let_codigo=\d+"><strong>)', texto)[1:]:
            tipo, numero, data = (re.search(p, cartao, re.S) for p in (r"<strong>(.*?)</strong>", r"Número:\s*<strong>(.*?)</strong>", r"Data:\s*<strong>(.*?)</strong>"))
            codigo, ementa = re.search(r"/legislacao/detalhe/(\d+)", cartao), re.search(r"(?s)<hr>(.*?)<hr>", cartao)
            lidas += 1
            n = numero and re.search(r"(\d[\d.]*)(?:\s*/\s*(\d{4}))?", limpar(numero[1]))
            if n and codigo and ementa and data and re.match(r"(lei|decreto)", normalizar(limpar(tipo[1]))):
                partes = [limpar(x).strip("()") for x in re.findall(r"(?s)<div[^>]*>(.*?)</div>", ementa[1])]
                dia = _dia(limpar(data[1]))
                normas.append(_norma(codigo[1], tipo[1], n[1].replace(".", ""), n[2] or dia[:4], dia, max(partes, key=len, default=""), f"{base}/legislacao/detalhe/{codigo[1]}"))
        inicio += 12
    return _ambientais(normas), {"lidas": lidas}


LEITORES = {f.__name__: _conferido(f) for f in (minas, sao_paulo, rio_de_janeiro, pernambuco, bahia, rondonia, rio_grande_do_norte, ceara, santa_catarina,
                                    parana, amazonas, megasoft, datalins, nucleogov, acervo, documentos, atos, tabela, publicacoes)}
