"""Coleta as normas nas fontes oficiais e grava em dados/brutos/.

Uso:
  python scripts/coletar.py                 # atualização semanal (incremental onde dá)
  python scripts/coletar.py --completo      # refaz tudo desde o começo
  python scripts/coletar.py mma conama      # só as fontes indicadas

Se uma fonte falhar, o arquivo anterior dela é mantido e o erro fica registrado
em dados/estado.json, que o site mostra na página "Sobre os dados".
"""
import base64
import csv
import io
import json
import re
import sys
import threading
import traceback
from datetime import date, datetime, timedelta, timezone
from urllib.parse import unquote

import criacao
import locais
import natureza
from comum import (BRUTOS, RAIZ, SEMPRE, baixar, data_por_extenso, em_paralelo, gravar_json, ler_json,
                   limpar, materia_ambiental, normalizar, sem_caixa_alta, numero_limpo)

ESTADO = RAIZ / "dados" / "estado.json"
SENADO = "https://legis.senado.leg.br/dadosabertos/legislacao"


def anteriores(fonte):
    return (ler_json(BRUTOS / f"{fonte}.json") or {}).get("itens", [])


# ---------------------------------------------------------------- MMA
# O painel público do MMA é atualizado o ano todo; a planilha de dados abertos sai uma vez por ano, com as mesmas colunas.
PAINEL = "https://www.gov.br/mma/pt-br/centrais-de-conteudo/legislacao"
POWER_BI = "https://wabi-brazil-south-b-primary-api.analysis.windows.net/public/reports/"
COLUNAS_PAINEL = {"ano": "ANO", "documento": "DOCUMENTO", "numero": "Nº ", "titulo": "ATO NORMATIVO", "ementa": "EMENTA",
                  "area": "ÁREA MMA", "assunto": "ASSUNTO", "link": "LINK", "status": "STATUS", "revoga": "REVOGA"}


def linhas_power_bi(resposta):
    """Desfaz a compactação das respostas do Power BI: valores repetidos da linha anterior, vazios e dicionários."""
    dados = resposta["results"][0]["result"]["data"]["dsr"]["DS"][0]
    if dados.get("RT"):
        raise RuntimeError("o painel devolveu só parte das linhas")
    dicionarios, esquema, anterior = dados.get("ValueDicts", {}), [], []
    for linha in dados["PH"][0]["DM0"]:
        esquema = linha.get("S", esquema)
        valores, atual = iter(linha.get("C", [])), []
        for i, coluna in enumerate(esquema):
            if linha.get("R", 0) >> i & 1:
                atual.append(anterior[i])
            elif linha.get("Ø", 0) >> i & 1:
                atual.append(None)
            else:
                valor = next(valores)
                atual.append(dicionarios[coluna["DN"]][valor] if "DN" in coluna and isinstance(valor, int) else valor)
        anterior = atual
        yield atual


def painel_mma():
    pagina = baixar(PAINEL).decode("utf-8", "ignore")
    achado = re.search(r'app\.powerbi\.com/view\?r=([\w%=-]+)', pagina)
    if not achado:
        raise RuntimeError("a página do MMA não traz mais o painel")
    codigo = unquote(achado[1])
    chave = json.loads(base64.b64decode(codigo + "=" * (-len(codigo) % 4)))["k"]
    cabecalhos = {"X-PowerBI-ResourceKey": chave, "Content-Type": "application/json"}
    modelo = json.loads(baixar(f"{POWER_BI}{chave}/modelsAndExploration?preferReadOnlySession=true", cabecalhos=cabecalhos))["models"][0]["id"]

    def consultar(selecao, **limite):
        consulta = {"Query": {"Version": 2, "From": [{"Name": "e", "Entity": "em vigor", "Type": 0}], "Select": selecao},
                    "Binding": {"Primary": {"Groupings": [{"Projections": list(range(len(selecao)))}]},
                                "DataReduction": {"DataVolume": 4, "Primary": limite}, "Version": 1}, "ExecutionMetricsKind": 1}
        corpo = {"version": "1.0.0", "queries": [{"Query": {"Commands": [{"SemanticQueryDataShapeCommand": consulta}]}}],
                 "cancelQueries": [], "modelId": modelo}
        return json.loads(baixar(POWER_BI + "querydata", espera=90, corpo=json.dumps(corpo).encode(), cabecalhos=cabecalhos))

    def campo(especie, nome):
        return {especie: {"Expression": {"SourceRef": {"Source": "e"}}, "Property": nome}, "Name": nome}

    total = consultar([campo("Measure", "Atos Normativos")], Top={})["results"][0]["result"]["data"]["dsr"]["DS"][0]["PH"][0]["DM0"][0]["M0"]
    linhas = linhas_power_bi(consultar([campo("Column", c) for c in COLUNAS_PAINEL.values()], Window={"Count": 30000}))
    itens = [{k: " ".join(str(v if v is not None else "").split()) for k, v in zip(COLUNAS_PAINEL, linha)} for linha in linhas]
    itens = [i for i in itens if any(i.values())]
    # O painel junta linhas idênticas; fora isso, a lista tem de fechar com o total que ele mostra.
    if not 0.99 * total <= len(itens) <= total:
        raise RuntimeError(f"vieram {len(itens)} de {total} atos do painel")
    return sorted(itens, key=lambda i: tuple(i.values())), total


def mma(completo):
    try:
        itens, total = painel_mma()
        return itens, {"arquivo": "Painel de Legislação", "publicado_em": date.today().isoformat(), "no_painel": total, "aviso": None}
    except Exception as erro:
        motivo = str(erro)[:200]
    # Sem o painel, a planilha anual só serve se for mais nova do que a última leitura dele.
    itens, extra = planilha_mma()
    ultima = ler_json(ESTADO, {}).get("mma", {})
    if ultima.get("arquivo") == "Painel de Legislação" and ultima.get("publicado_em", "") >= extra["publicado_em"]:
        raise RuntimeError(f"painel do MMA fora do ar ({motivo}); a planilha aberta é mais antiga")
    return itens, {**extra, "no_painel": None, "aviso": f"painel do MMA fora do ar: {motivo}"}


def planilha_mma():
    pacote = json.loads(baixar("https://dados.mma.gov.br/api/3/action/package_show?id=legislacao-ambiental-brasileira"))
    planilhas = [r for r in pacote["result"]["resources"] if r["format"].upper() == "CSV"]
    recente = max(planilhas, key=lambda r: r.get("last_modified") or r["created"])
    texto = baixar(recente["url"], espera=90).decode("utf-8-sig")
    linhas = csv.reader(io.StringIO(texto, newline=""), delimiter=";")
    colunas = [c.strip() for c in next(linhas)]
    exigidas = {"ANO", "DOCUMENTO", "ATO NORMATIVO", "EMENTA", "ASSUNTO", "LINK", "STATUS"}
    if not exigidas <= set(colunas):
        raise RuntimeError(f"colunas mudaram: {colunas}")
    itens = []
    for linha in linhas:
        if not any(c.strip() for c in linha):
            continue
        d = {k: " ".join(v.split()) for k, v in zip(colunas, linha)}
        itens.append({"ano": d["ANO"], "documento": d["DOCUMENTO"], "numero": d.get("Nº", ""),
                      "titulo": d["ATO NORMATIVO"], "ementa": d["EMENTA"], "area": d.get("ÁREA MMA", ""),
                      "assunto": d["ASSUNTO"], "link": d["LINK"], "status": d["STATUS"],
                      "revoga": d.get("REVOGA", "")})
    return itens, {"arquivo": recente["name"], "publicado_em": (recente.get("last_modified") or "")[:10]}


# ---------------------------------------------------------------- Senado
def _senado_lista(par):
    tipo, ano, *numero = par
    dados = json.loads(baixar(f"{SENADO}/lista.json?tipo={tipo}&ano={ano}" + (f"&numero={numero[0]}" if numero else ""), espera=60))
    docs = ((dados.get("ListaDocumento") or {}).get("documentos") or {}).get("documento") or []
    docs = docs if isinstance(docs, list) else [docs]
    # "DSN" é o decreto sem número: só interessa o que criou uma unidade de conservação.
    return [{"id": d["id"], "tipo": tipo if d.get("numero") else "DSN", "numero": d.get("numero", ""), "ano": d["anoassinatura"],
             "titulo": d["normaNome"], "ementa": " ".join((d.get("ementa") or "").split()),
             "apelido": d.get("apelido", ""), "data": d.get("dataassinatura", "")}
            for d in docs if (d.get("numero") and not d["tipo"].endswith("-sn")) or tipo == "DEC"]


RELACOES_SENADO = [("Revogação Permanente da Norma no Todo", "revogada_por"),
                   ("Revogação Parcial", "revogada_parcialmente_por"),
                   ("Revogação Permanente", "revogada_parcialmente_por"),
                   ("Alteração Permanente", "alterada_por"),
                   ("Regulamentação Permanente", "regulamentada_por")]


def _senado_detalhe(item):
    try:
        dados = json.loads(baixar(f"{SENADO}/{item['id']}.json", espera=60))
        doc = dados["DetalheDocumento"]["documentos"]["documento"]
        doc = doc[0] if isinstance(doc, list) else doc
    except Exception:
        return None
    vides = (doc.get("vides") or {}).get("vide") or []
    vides = vides if isinstance(vides, list) else [vides]
    relacoes = []
    for v in vides:
        comentario = v.get("comentario") or ""
        for trecho, tipo in RELACOES_SENADO:
            if trecho in comentario:
                r = [tipo, limpar(v.get("nomeNormaPosterior"))]
                if r[1] and r not in relacoes:
                    relacoes.append(r)
                break
    ident = doc["identificacao"]
    return {**item, "situacao": ident.get("situacao", ""), "link": link if (link := ident.get("urlDocumento") or "") and not link.endswith("urn=") else f"https://legis.senado.leg.br/norma/{item['id']}",
            "data": ident.get("dataassinatura", ""), "relacoes": relacoes}


def senado(completo):
    """Leis, leis complementares e decretos-lei desde 1934; decretos desde 1981 (ano da PNMA)."""
    hoje = date.today().year
    antigos = {i["id"]: i for i in anteriores("senado")}
    inicio = None if (completo or not antigos) else hoje - 1
    pares = [("LEI", a) for a in range(inicio or 1934, hoje + 1)]
    pares += [("LCP", a) for a in range(inicio or 1967, hoje + 1)]
    pares += [("DEC", a) for a in range(inicio or 1981, hoje + 1)]
    if inicio is None:
        pares += [("DEL", a) for a in list(range(1937, 1947)) + list(range(1965, 1989))]
    # Leis e decretos da planilha do MMA entram mesmo sem palavra-chave na ementa.
    tipos = {"LEI": "LEI", "DECRETO": "DEC", "DECRETO-LEI": "DEL"}
    do_mma = {(tipos[i["documento"]], numero_limpo(i["numero"]), i["ano"])
              for i in anteriores("mma") if i["documento"] in tipos}
    achados, sem_numero = dict(antigos), natureza.decretos_sem_numero()
    for lista in em_paralelo(_senado_lista, pares, 6):
        for d in lista:
            if d["tipo"] == "DSN":
                if any(natureza.semelhanca(nome, d["ementa"]) >= 0.5 for nome in sem_numero.get("-".join(reversed(d["data"].split("/"))), [])):
                    achados[d["id"]] = {**antigos.get(d["id"], {}), **d}
            elif materia_ambiental(d["ementa"] + " " + d["apelido"]) or (d["tipo"], numero_limpo(d["numero"]), d["ano"]) in do_mma:
                achados[d["id"]] = {**antigos.get(d["id"], {}), **d}
    for tipo, numero, ano in SEMPRE:
        if not any((i["tipo"], numero_limpo(i["numero"]), i["ano"]) == (tipo, numero, ano) for i in achados.values()):
            achados.update((d["id"], d) for d in _senado_lista((tipo, ano, numero)))
    # A situação muda com o tempo; por isso os detalhes de todas são relidos.
    detalhes = em_paralelo(_senado_detalhe, list(achados.values()), 6)
    itens = [novo or velho for novo, velho in zip(detalhes, achados.values()) if novo or "situacao" in velho]
    falhas = sum(1 for d in detalhes if d is None)
    if falhas > 0.1 * max(1, len(detalhes)):
        raise RuntimeError(f"{falhas} de {len(detalhes)} normas sem resposta")
    return sorted(itens, key=lambda i: int(i["id"])), {"sem_resposta": falhas}


# ---------------------------------------------------------------- CONAMA
def conama(completo):
    base = "https://conama.mma.gov.br/?option=com_sisconama&task="
    dados = json.loads(baixar(base + "atosnormativos.getList&order=asc&offset=0&limit=5000", espera=60))["data"]
    itens = [{"id": r["id"], "tipo": r["nomeato"], "numero": r["numero"], "ano": str(r["ano"]),
              "ementa": limpar(r["descricao"]), "status": limpar(r["status"] or ""),
              "link": base + f"arquivo.download&id={r['aid']}" if r.get("aid") else
              f"https://conama.mma.gov.br/index.php?option=com_sisconama&view=atonormativo&id={r['id']}"}
             for r in dados["rows"]]
    if len(itens) != int(dados["total"]):
        raise RuntimeError(f"vieram {len(itens)} de {dados['total']}")
    return itens, {}


# ---------------------------------------------------------------- CNRH
def _cnrh_pdf(link):
    from pypdf import PdfReader
    try:
        pdf = PdfReader(io.BytesIO(baixar(link.removesuffix("/view"), espera=60)))
        texto = " ".join("\n".join((p.extract_text() or "") for p in pdf.pages[:2]).split())
    except Exception:
        return {"link": link, "texto": ""}
    return {"link": link, "texto": texto[:2500]}


def cnrh(completo):
    base = "https://www.gov.br/mdr/pt-br/assuntos/seguranca-hidrica/cnrh/deliberacoes-cnrh-1/resolucoes"
    achados = {}
    for inicio in range(0, 600, 20):
        pagina = baixar(f"{base}?b_start:int={inicio}").decode("utf-8", "replace")
        novos = re.findall(r'<a href="([^"]+/resolucoes/[^"]+/view)"[^>]*class="[^"]*state-published[^"]*"[^>]*>(.*?)</a>', pagina, re.S)
        novos = [(u, limpar(t)) for u, t in novos if u not in achados]
        if not novos:
            break
        achados.update(novos)
    antigos = {} if completo else {i["link"]: i for i in anteriores("cnrh") if i.get("texto")}
    faltam = [u for u in achados if u not in antigos]
    textos = {**antigos, **{r["link"]: r for r in em_paralelo(_cnrh_pdf, faltam, 5)}}
    return [{"link": u, "arquivo": nome, "texto": textos[u]["texto"]} for u, nome in achados.items()], {}


# ---------------------------------------------------------------- ANA
def ana(completo):
    url = "https://www.gov.br/ana/pt-br/legislacao/resolucoes/resolucoes-regulatorias"
    pagina = baixar(url, espera=60).decode("utf-8", "replace")
    pagina = re.sub(r"<(script|style)\b.*?</\1>", "", pagina, flags=re.S)
    itens, vistos = [], set()
    for bloco in re.split(r"<hr\s*/?>", pagina):
        m = re.search(r'<a[^>]*href="([^"]+)"[^>]*>\s*((?:<[^>]+>\s*)*RESOLU(?:Ç|&Ccedil;)(?:Ã|&Atilde;)O.*?)</a>(.*)', bloco, re.S | re.I)
        if not m:
            continue
        titulo, resto = limpar(m[2]), limpar(m[3])
        ementa = re.split(r"Publicad[ao] no (?:DOU|BPS|Diário)", resto)[0].strip()
        if titulo in vistos or not re.search(r"\d{4}", titulo):
            continue
        vistos.add(titulo)
        itens.append({"titulo": titulo, "ementa": ementa[:1500], "resto": resto[:600],
                      "link": re.sub(r"^.*resolveuid/", "https://www.gov.br/ana/resolveuid/", m[1])})
    return itens, {"endereco": url}


# ---------------------------------------------------------------- ANM
ANM_TIPOS = {"RESOLU": "RES", "PORTARIA": "POR", "INSTRU": "INM"}


def _anm_ementa(paragrafos):
    """A ementa vem entre o título e o preâmbulo; pareceres a trazem depois de 'EMENTA:'."""
    for n, p in enumerate(paragrafos):
        if re.match(r"EMENTA\b", p):
            return re.sub(r"^EMENTA:?\s*", "", p) or next(iter(paragrafos[n + 1:]), "")
        if re.match(r"Art\.? 1|[OA]S? (SUPERINTEND|SECRET|MINISTR|DIRETOR|PRESIDENT|CHEFE|COORDENA|SUBSTITUT|AGÊNCIA)", p):
            candidato = paragrafos[n - 1] if n else ""
            if len(candidato) > 25 and candidato != candidato.upper() and not re.match(r"Nota:|\(|Publicad|D\.?O\.?U|DOU|Revogad", candidato):
                return candidato
            artigo = next((x for x in paragrafos[n:] if re.match(r"Art\.? 1", x)), "")
            return f"Sem ementa na fonte. Início do texto: {artigo[:300]}" if artigo else ""
    return ""


def anm(completo):
    """Estoque regulatório da ANM: atos em vigor e índice dos revogados."""
    portal, paginas = "https://anmlegis.datalegis.net/action", []
    for situacao, tematica in (("vigente", 25191040), ("revogado", 21458958)):
        url = f"{portal}/TematicaAction.php?acao=abrirVinculos&cotematica={tematica}&cod_menu=7347&cod_modulo=414"
        paginas.append((situacao, url, baixar(url, espera=90).decode("cp1252", "replace")))
    # O link de cada ato exige a sigla do órgão, que só aparece nas citações entre atos.
    orgaos = {}
    for _, _, pagina in paginas:
        for tipo, numero, ano, orgao in re.findall(r"LinkTexto\('(\w+)','(\d+)','000','(\d{4})','([^']+)'", pagina):
            orgaos.setdefault((tipo, int(numero), ano), orgao)
    itens = []
    for situacao, url, pagina in paginas:
        for bloco in re.split(r"<strong>Ato:\s*", pagina)[1:]:
            titulo = limpar(bloco.split("</strong>")[0])
            corpo = bloco.split('id="detalharAto">', 1)[-1][:20000]
            paragrafos = [p for p in map(limpar, re.findall(r"<p[^>]*>(.*?)</p>", corpo, re.S)) if p]
            nota = next((p for p in paragrafos[:12] if re.match(r"(Nota:\s*)?(Revogad|Tornad|Alterad)", p)), "")
            sigla = next((v for k, v in ANM_TIPOS.items() if titulo.startswith(k)), "")
            m = re.search(r"N[ºo°]\s*([\d.]+).*?\b(\d{4})\b", titulo)
            chave = (sigla, int(m[1].replace(".", "") or 0), m[2]) if m else None
            link = (f"{portal}/ActionDatalegis.php?acao=abrirTextoAto&tipo={sigla}&numeroAto={chave[1]:08d}&seqAto=000"
                    f"&valorAno={chave[2]}&orgao={orgaos[chave]}&cod_modulo=414&cod_menu=7347") if chave in orgaos else url
            itens.append({"titulo": titulo, "ementa": _anm_ementa(paragrafos[:60])[:1200],
                          "nota": nota[:400], "situacao": situacao, "link": link})
    return itens, {}


# ---------------------------------------------------------------- Anvisa
ANVISA = "https://anvisalegis.datalegis.net"


def _anvisa_ano(tematica):
    # O portal só entrega a paginação de um ano depois que a página dele é aberta.
    baixar(f"{ANVISA}/action/ActionDatalegis.php?acao=recuperarTematicasCollapse&cod_modulo=310"
           f"&cod_menu=8542&co_tematica={tematica}")
    achados, n = [], 1
    while True:
        pagina = baixar(f"{ANVISA}/action/ActionDatalegis.php?acao=paginaVinculosCollapse&cod_modulo=310"
                        f"&cod_menu=8542&co_tematica={tematica}&exibirAtoInterno=false&qtd_pagina=50&pagina={n}")
        novos = re.findall(r'<a[^>]*href="([^"]*abrirTextoAto[^"]*)"[^>]*>(.*?)</a>',
                           pagina.decode("cp1252", "replace"), re.S)
        achados += novos
        if len(novos) < 50:
            return achados
        n += 1


def anvisa(completo):
    """Normas em vigor da Anvisa cuja ementa trata de matéria ambiental."""
    indice = baixar(f"{ANVISA}/action/ActionDatalegis.php?acao=recuperarTematicasCollapse"
                    "&cod_modulo=310&cod_menu=8542").decode("cp1252", "replace")
    anos = sorted(set(re.findall(r"letra=\d{4} \(\d+\)&(?:amp;)?co_tematica=(\d+)", indice)))
    lidas = [x for lista in em_paralelo(_anvisa_ano, anos, 4) for x in lista]
    if len(lidas) < 500:
        raise RuntimeError(f"só {len(lidas)} normas lidas")
    itens = []
    for u, t in lidas:
        t = re.sub(r"\s*\d{2}/\d{2}/\d{4} \| .*$", "", limpar(t)).removesuffix("-->").strip()
        m = re.match(r"(.*?)\s*((?:Resolu|Instru|Portaria).*?\d{2}/\d{2}/\d{4})\s*(.*)", t)
        if m and materia_ambiental(m[3]):
            itens.append({"marcador": m[1], "titulo": m[2], "ementa": m[3], "link": ANVISA + limpar(u)})
    return itens, {"lidas": len(lidas)}


# ---------------------------------------------------------------- Assembleia do Tocantins
def _al_ano(ano):
    """O site limita cada busca a 50 páginas; por isso a leitura é feita ano a ano."""
    itens, n, total = [], 1, 1
    while n <= total:
        pagina = baixar(f"https://www.al.to.leg.br/legislacaoEstadual?pagPaginaAtual={n}&documento.ano={ano}",
                        espera=60).decode("utf-8", "replace")
        m = re.search(r"página \d+ de ([\d.]+)", limpar(pagina))
        total = int(m[1].replace(".", "")) if m else 1
        for artigo in re.findall(r'<article class="resultado">(.*?)</article>', pagina, re.S):
            a = re.search(r'href="(/arquivo/\d+)[^"]*"[^>]*>(.*?)</a>', artigo, re.S)
            e = re.search(r'resultado-ementa">(.*?)</p>', artigo, re.S)
            d = re.search(r'datetime="([\d-]+)"', artigo)
            if a:
                itens.append({"titulo": limpar(a[2]), "ementa": limpar(e[1]) if e else "",
                              "data": d[1] if d else "", "link": "https://www.al.to.leg.br" + a[1]})
        n += 1
    return itens


def tocantins(completo):
    """Leis estaduais desde 1989, primeiro ano de funcionamento do Estado."""
    hoje = date.today().year
    antigos = [] if completo else anteriores("tocantins")
    listas = em_paralelo(_al_ano, range(hoje - 1 if antigos else 1989, hoje + 1), 6)
    lidas = sum(map(len, listas))
    if not lidas:
        raise RuntimeError("nenhuma lei lida")
    achados = {i["link"]: i for i in antigos}
    achados.update((i["link"], i) for lista in listas for i in lista if materia_ambiental(i["ementa"]))
    return sorted(achados.values(), key=lambda i: i["data"], reverse=True), {"lidas": lidas}


# ---------------------------------------------------------------- Governo do Tocantins (Semarh, conselhos e Naturatins)
TO = "https://www.to.gov.br/"
# Partes do endereço que levam a normas. Atas, calendários, decisões de recursos e notícias ficam de fora, e também
# as portarias da Semarh (só trocam conselheiros) e as da Gerência de Recursos Hídricos (outorgas individuais).
PAGINA_DE_NORMAS = re.compile(r"/(leis|decretos?|medida-provisoria|resolucao|resolucoes|resolucao-coema|resolucoes-e-outros-atos|recomendac(?:ao|oes)|"
                              r"moca?o|mocoes|instrucoes-normativas(?:-estaduais)?|(?<=naturatins/)portarias(?!-da-gerencia-de-recursos)[a-z-]*|(?:ano-)?(?:19|20)\d\d(?:-(?:19|20)\d\d)?)/[a-z0-9]+$")


def _to_pagina(endereco):
    """Links do miolo de uma página: os que levam a outras páginas de normas e os que são documentos."""
    html = baixar(endereco, 4, 60).decode("utf-8", "replace")
    miolo = html.partition('class="page_main_content"')[2].partition("<footer")[0]
    if not miolo:
        raise RuntimeError(f"a página mudou de formato: {endereco}")
    paginas, documentos = [], []
    for link, texto in re.findall(r'<a\b[^>]*?href="([^"]+)"[^>]*>(.*?)</a>', miolo, re.S):
        link = link.strip().replace("http://", "https://")
        texto = re.sub(r"^(file_open|link)\s+", "", limpar(texto))
        if re.match(r"https://central\d*\.to\.gov\.br/", link) and texto:
            documentos.append((texto, link))
        elif link.startswith(TO) and PAGINA_DE_NORMAS.search(link):
            paginas.append(link)
    return paginas, documentos


def _to_varrer(inicio, orgao):
    itens, vistas, nivel = {}, {inicio}, [inicio]
    while nivel:
        proximas = []
        for pagina, (paginas, documentos) in zip(nivel, em_paralelo(_to_pagina, nivel, 4)):
            for texto, link in documentos:
                itens.setdefault((texto, link), {"orgao": orgao, "texto": texto, "link": link, "pagina": pagina})
            for p in paginas:
                if p not in vistas:
                    vistas.add(p)
                    proximas.append(p)
        nivel = proximas
    return list(itens.values())


def _to_link(pagina, trecho):
    """O fim do endereço é um código que pode mudar; por isso ele é lido da página inicial do órgão."""
    achado = re.search(rf'href="(https?://www\.to\.gov\.br/{trecho}/[a-z0-9]+)"', baixar(pagina, 4, 60).decode("utf-8", "replace"))
    if not achado:
        raise RuntimeError(f"página não encontrada no menu: {trecho}")
    return achado[1].replace("http://", "https://")


def semarh(completo):
    """Resoluções do COEMA e do CERH e a legislação que a Secretaria do Meio Ambiente reúne."""
    conselhos = _to_link(TO + "semarh", "semarh/conselhos")
    itens = []
    for orgao, trecho in (("COEMA/TO", "semarh/coema-conselho-estadual-de-meio-ambiente"), ("CERH/TO", "semarh/cerh-conselho-estadual-de-recursos-hidricos")):
        achados = _to_varrer(_to_link(conselhos, trecho), orgao)
        if len(achados) < 50:
            raise RuntimeError(f"{orgao}: só {len(achados)} documentos")
        itens += achados
    return itens, {}


def naturatins(completo):
    itens = []
    for trecho in ("instrucoes-normativas-estaduais", "portarias-naturatins"):
        achados = _to_varrer(_to_link(TO + "naturatins", "naturatins/" + trecho), "Naturatins")
        if len(achados) < 10:
            raise RuntimeError(f"{trecho}: só {len(achados)} documentos")
        itens += achados
    return itens, {}


# ---------------------------------------------------------------- Projetos de lei em discussão
CAMARA = "https://dadosabertos.camara.leg.br/api/v2/proposicoes"
ENCERRADO = re.compile(r"arquivad|transformad|retirad|devolvid|vetad|perdeu a eficacia|prejudicad|rejeitad|encerrad|tramitacao finalizada")


def _camara_lista(filtro):
    """Projetos de lei, de lei complementar e emendas à Constituição do tema Meio Ambiente (48)."""
    achados, pagina = [], 1
    while True:
        d = json.loads(baixar(f"{CAMARA}?codTema=48&siglaTipo=PL,PLP,PEC&{filtro}&itens=100&pagina={pagina}", 5, 60))
        achados += d["dados"]
        if not any(l["rel"] == "next" for l in d["links"]):
            return achados
        pagina += 1


def _camara_detalhe(item):
    try:
        d = json.loads(baixar(f"{CAMARA}/{item['id']}", 4, 60))["dados"]
    except Exception:
        return item["id"], None
    s = d["statusProposicao"]
    return item["id"], {"id": d["id"], "sigla": d["siglaTipo"], "numero": d["numero"], "ano": d["ano"],
                        "ementa": limpar(d["ementa"]), "data": d["dataApresentacao"][:10],
                        "situacao": s.get("descricaoSituacao") or "", "orgao": s.get("siglaOrgao") or "",
                        "movimento": (s.get("dataHora") or "")[:10], "texto": d.get("urlInteiroTeor") or ""}


def projetos_camara(completo):
    """Na atualização semanal, só relê os projetos que andaram desde a última coleta."""
    antigos = {} if completo else {i["id"]: i for i in anteriores("projetos_camara")}
    if antigos:
        ultima = datetime.fromisoformat(ler_json(ESTADO, {})["projetos_camara"]["sucesso"].replace("Z", "+00:00")).date()
        filtros = [f"dataInicio={ultima - timedelta(days=10)}"]
    else:
        filtros = [f"ano={a}" for a in range(1988, date.today().year + 1)]
    lista = {i["id"]: i for parte in em_paralelo(_camara_lista, filtros, 6) for i in parte}
    detalhes = dict(em_paralelo(_camara_detalhe, list(lista.values()), 8))
    falhas = sum(d is None for d in detalhes.values())
    if falhas > 0.1 * max(1, len(detalhes)):
        raise RuntimeError(f"{falhas} de {len(detalhes)} projetos sem resposta")
    achados = {**antigos, **{i: d for i, d in detalhes.items() if d}}
    itens = [i for i in achados.values() if not ENCERRADO.search(normalizar(i["situacao"]))]
    return sorted(itens, key=lambda i: i["id"]), {"lidas": len(lista), "sem_resposta": falhas}


def projetos_senado(completo):
    itens = {}
    for lista in em_paralelo(lambda s: json.loads(baixar(
            f"https://legis.senado.leg.br/dadosabertos/processo?sigla={s}&tramitando=S", 5, 90)), ["PL", "PLP", "PEC", "PLS", "PLC"], 3):
        for d in lista:
            m = re.fullmatch(r"(\w+) (\d+)/(\d{4})", d["identificacao"])  # deixa de fora emendas e substitutivos
            if m and materia_ambiental(d.get("ementa")) and not ENCERRADO.search(normalizar(d.get("situacaoAtual"))):
                itens[d["codigoMateria"]] = {
                    "id": d["codigoMateria"], "sigla": m[1], "numero": int(m[2]), "ano": int(m[3]), "ementa": limpar(d["ementa"]),
                    "data": d["dataApresentacao"], "situacao": d.get("situacaoAtual") or "",
                    "movimento": d.get("dataSituacaoAtual") or d["dataApresentacao"], "texto": d.get("urlDocumento") or ""}
    return sorted(itens.values(), key=lambda i: i["id"]), {}


# Na Assembleia e na Câmara de Palmas, projeto aprovado já saiu do debate.
ENCERRADO_LOCAL = re.compile(ENCERRADO.pattern + r"|aprovad[ao]$|2.? turno|promulga|sancionad|cancelamento|deferid")
FORA_DO_TEMA = re.compile(r"^requer|papanicolau|cancer|carteira de identidade|obesidade|som automotivo|debitos de fornecimento")
SAPL = "https://sapl.al.to.leg.br/api/materia"
TIPOS_TO = {1: "PL", 2: "PL do Executivo", 26: "PLC", 3: "PLC do Executivo", 4: "PEC", 36: "PEC", 5: "PEC do Executivo"}
PALMAS = "https://palmas.nexlegis.com.br/api/materias"
TIPOS_PALMAS = {4: "PL", 233: "PL do Executivo", 10: "PLC"}


def _paginas(endereco, ler):
    """Lê a primeira página e, em paralelo, as demais."""
    primeira = json.loads(baixar(f"{endereco}&page=1", 4, 60))
    itens, total = ler(primeira)
    for parte in em_paralelo(lambda p: ler(json.loads(baixar(f"{endereco}&page={p}", 4, 60)))[0], range(2, total + 1), 4):
        itens += parte
    return itens


def projetos_tocantins(completo):
    def situacao(m):
        r = json.loads(baixar(f"{SAPL}/tramitacao/?materia={m['id']}&o=-data_tramitacao,-id&page_size=1&format=json", 4, 60))["results"]
        return (r[0]["__str__"].split(" | ")[1], r[0]["data_tramitacao"]) if r else ("", m["data_apresentacao"])
    materias = [(sigla, m) for tipo, sigla in TIPOS_TO.items() for m in
                _paginas(f"{SAPL}/materialegislativa/?em_tramitacao=True&tipo={tipo}&page_size=100&o=id&format=json",
                         lambda d: (d["results"], d["pagination"]["total_pages"]))]
    alvo = [(s, m) for s, m in materias if materia_ambiental(m["ementa"]) and not FORA_DO_TEMA.search(normalizar(m["ementa"]))]
    itens = [{"id": m["id"], "sigla": s, "numero": m["numero"], "ano": m["ano"], "ementa": sem_caixa_alta(m["ementa"]),
              "data": m["data_apresentacao"], "situacao": sit, "movimento": quando,
              "texto": (m["texto_original"] or "").replace("http://", "https://")}
             for (s, m), (sit, quando) in zip(alvo, em_paralelo(lambda x: situacao(x[1]), alvo, 4))]
    return [i for i in itens if not ENCERRADO_LOCAL.search(normalizar(i["situacao"]))], {"lidas": len(materias)}


def projetos_palmas(completo):
    """Só a legislatura atual (quatro anos): o sistema não marca quais projetos antigos ainda valem."""
    inicio = date.today().year - (date.today().year - 1) % 4
    itens, lidas = [], 0
    for tipo, sigla in TIPOS_PALMAS.items():
        materias = _paginas(f"{PALMAS}?tipo={tipo}&per_page=100", lambda d: (d["data"], d["last_page"]))
        lidas += len(materias)
        for m in materias:
            ementa, situacao = m["ementa"] or "", m["situacao"] or ""
            if (m["ano"] < inicio or not materia_ambiental(ementa) or FORA_DO_TEMA.search(normalizar(ementa))
                    or ENCERRADO_LOCAL.search(normalizar(situacao))):
                continue
            datas = sorted(d for d in (m["data_publicacao"], m["ultima_movimentacao"]) if d)
            itens.append({"id": m["id"], "sigla": sigla, "numero": int(re.sub(r"\D", "", m["numero"]) or 0), "ano": m["ano"],
                          "ementa": sem_caixa_alta(ementa), "data": datas[0], "situacao": situacao, "movimento": datas[-1],
                          "texto": m["midias"][0]["url"] if m["midias"] else ""})
    return sorted(itens, key=lambda i: i["id"]), {"lidas": lidas}


# ---------------------------------------------------------------- termos do glossário
def termos(completo):
    """Termos sugeridos por quem usa a plataforma e já aceitos. Vêm sem o nome de ninguém; o endereço e a chave são os públicos, de site/js/conta.js."""
    servico, chave = re.search(r'SERVICO = "(https://[a-z]+\.supabase\.co)", CHAVE = "(sb_publishable_[\w-]+)"',
                               (RAIZ / "site" / "js" / "conta.js").read_text(encoding="utf-8")).groups()
    lidos = json.loads(baixar(f"{servico}/rest/v1/rpc/termos_aceitos", cabecalhos={"apikey": chave}))
    return [{"id": t["id"], "titulo": limpar(t["titulo"]), "texto": limpar(t["texto"]), "norma": t.get("norma") or ""} for t in lidos], {}


FONTES = {"mma": mma, "senado": senado, "conama": conama, "cnrh": cnrh, "ana": ana, "anm": anm,
          "anvisa": anvisa, "tocantins": tocantins, "semarh": semarh, "naturatins": naturatins, "projetos_camara": projetos_camara, "projetos_senado": projetos_senado,
          "projetos_tocantins": projetos_tocantins, "projetos_palmas": projetos_palmas,
          "municipios": locais.municipios, "estados": locais.estados,
          "unidades": natureza.unidades, "unidades_atos": natureza.unidades_atos, "estados_atos": criacao.estados_atos, "municipios_atos": criacao.municipios_atos, "especies": natureza.especies, "termos": termos}
# No fim de cada legislatura, muitos projetos são arquivados de uma vez: a queda é esperada.
QUEDA_ACEITA = {"projetos_camara": 0.1, "projetos_senado": 0.1, "projetos_tocantins": 0, "projetos_palmas": 0, "termos": 0}
PODE_VAZIA = {"termos"}  # pode não haver nenhum termo aceito


def main():
    argumentos = sys.argv[1:]
    completo = "--completo" in argumentos
    pedidas = [a for a in argumentos if not a.startswith("--")] or list(FONTES)
    estado = ler_json(ESTADO, {})
    agora = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    trava = threading.Lock()

    def executar(nome):
        antes = len(anteriores(nome))
        registro = dict(estado.get(nome, {}), tentativa=agora)
        try:
            itens, extra = FONTES[nome](completo)
            if len(itens) < QUEDA_ACEITA.get(nome, 0.7) * antes or (not itens and nome not in PODE_VAZIA):
                raise RuntimeError(f"resultado suspeito: {len(itens)} itens, contra {antes} na coleta anterior")
            gravar_json(BRUTOS / f"{nome}.json", {"itens": itens})
            registro.update({"sucesso": agora, "total": len(itens), "erro": None, **extra})
            print(f"{nome}: {len(itens)} itens (antes: {antes})", flush=True)
        except Exception as e:
            registro["erro"] = str(e)[:300]
            print(f"{nome}: FALHOU, mantidos os dados anteriores ({e})", flush=True)
            traceback.print_exc()
        with trava:
            estado[nome] = registro
            gravar_json(ESTADO, estado)

    # O Senado usa a planilha do MMA, então ela vem primeiro; as demais rodam juntas.
    if "mma" in pedidas:
        executar("mma")
    em_paralelo(executar, [n for n in pedidas if n != "mma"], len(FONTES))
    # Só acusa erro se nada funcionou: uma fonte fora do ar não deve impedir as outras.
    if all(estado[n].get("erro") for n in pedidas):
        sys.exit(1)


if __name__ == "__main__":
    main()
