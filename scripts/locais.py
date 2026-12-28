"""Normas ambientais de outros municípios do Tocantins e de outros estados.

Ficam em arquivos próprios e fora da contagem do acervo. Cada lugar guarda a data da última leitura completa:
na atualização semanal só se leem as normas novas, e um lugar fora do ar mantém o que já tinha.
"""
import json
import re
import threading
import time
from datetime import date, datetime, timedelta, timezone
from urllib.parse import quote

from comum import BRUTOS, baixar, em_paralelo, gravar_json, ler_json, limpar, materia_ambiental, normalizar
from lugares import ESTADOS, MUNICIPIOS
import portais

# As câmaras e várias assembleias dividem o mesmo servidor do Interlegis, que limita as consultas: uma por vez, com pausa.
PAUSA = 2.5
_vez, _ultima = threading.Lock(), [0.0]


def _json(url, **opcoes):
    return json.loads(baixar(url, 4, 60, **opcoes))


def _json_interlegis(url):
    """Quando o servidor pede calma (429), espera cada vez mais; se não adiantar, desiste do lugar até a próxima coleta."""
    for espera in (20, 40, 80, None):
        with _vez:
            time.sleep(max(0, _ultima[0] + PAUSA - time.monotonic()))
            try:
                return json.loads(baixar(url, 1, 60))
            except RuntimeError as e:
                if espera is None or re.search(r"HTTP Error (400|401|403|404)", str(e)):
                    raise
            finally:
                _ultima[0] = time.monotonic()
        time.sleep(espera)


def _item(id_, tipo, numero, ano, data, ementa, link, situacao=""):
    return {"id": id_, "tipo": limpar(tipo), "numero": str(numero or "").strip(), "ano": str(ano or ""), "data": data or "",
            "ementa": limpar(ementa), "link": (link or "").replace("http://", "https://"), "situacao": situacao}


# ---------------------------------------------------------------- SAPL (câmaras, assembleias)
def sapl(lugar, conhecido):
    """conhecido: maior código já lido, para buscar só o que veio depois; None lê tudo."""
    base, ler = f"https://{lugar['sapl']}", _json_interlegis if lugar.get("interlegis", True) else _json
    itens, maior, pagina, lidas = [], conhecido or 0, 1, 0
    while True:
        # Do mais novo para o mais antigo: na leitura semanal, para na primeira norma já conhecida.
        d = ler(f"{base}/api/norma/normajuridica/?page_size=100&page={pagina}&o=-id&format=json")
        novos = [r for r in d["results"] if r["id"] > (conhecido or 0)]
        lidas += len(novos)
        maior = max([maior, *(r["id"] for r in novos)])
        for r in novos:
            if materia_ambiental(r["ementa"]):
                tipo = re.split(r"\s+n[º°o.]", r["__str__"], flags=re.I)[0]
                itens.append(_item(r["id"], tipo, r["numero"], r["ano"], r["data"], r["ementa"],
                                   r["texto_integral"] or f"{base}/norma/{r['id']}"))
        if len(novos) < len(d["results"]) or not d["pagination"]["next_page"]:
            break
        pagina += 1
    return itens, {"maior": maior, "lidas": lidas}


def sapl_revogadas(lugar):
    """Códigos das normas que o SAPL registra como revogadas por inteiro."""
    base, ler = f"https://{lugar['sapl']}", _json_interlegis if lugar.get("interlegis", True) else _json
    achadas, pagina, tipos = set(), 1, None
    while True:
        d = ler(f"{base}/api/norma/normarelacionada/?page_size=100&page={pagina}&format=json")
        if d["results"] and tipos is None:
            vinculos = ler(f"{base}/api/norma/tipovinculonormajuridica/?page_size=100&format=json")["results"]
            tipos = {v["id"] for v in vinculos if normalizar(v["__str__"]).startswith("revoga integralmente")}
        achadas |= {r["norma_relacionada"] for r in d["results"] if r["tipo_vinculo"] in tipos}
        if not d["pagination"]["next_page"]:
            return achadas
        pagina += 1


# ---------------------------------------------------------------- serviços próprios de cada estado
# Pará e Goiás são consultados por assunto; quem decide se a norma é ambiental é a mesma regra usada no resto do acervo.
ASSUNTOS = ["ambiental", "ambiente", "florest", "fauna", "flora", "hídricos", "bacia hidrográfica", "resíduos", "lixo", "saneamento", "esgot", "pesca",
            "pesqueir", "conservação", "parque estadual", "poluição", "agrotóxic", "clima", "desmatamento", "queimada", "animais", "silvestre",
            "zoneamento", "sustentável", "ecológic", "abastecimento de água", "carbono", "quilombol"]


# A busca de Goiás só encontra palavras inteiras: "florest" não traz nada.
PALAVRAS_GO = ["ambiental", "ambiente", "fauna", "flora", "hídricos", "bacia hidrográfica", "resíduos", "lixo", "saneamento", "pesca", "conservação",
               "parque estadual", "poluição", "clima", "desmatamento", "queimada", "animais", "silvestre", "zoneamento", "sustentável",
               "abastecimento de água", "carbono", "ambientais", "florestal", "florestais", "floresta", "florestas", "vegetação", "cerrado", "hídrico", "bacias", "nascentes",
               "mananciais", "barragens", "água", "águas", "reciclagem", "esgoto", "esgotamento", "pesqueiro", "aquicultura", "piscicultura",
               "ecológico", "ecológica", "agrotóxicos", "climáticas", "queimadas", "incêndios", "silvestres", "quilombolas", "mineração", "biodiversidade"]


def goias(lugar, desde):
    """Uma consulta por vez e com pausa: o serviço recusa quem pergunta rápido demais."""
    base, estados = "https://legisla.casacivil.go.gov.br", {"em vigor": "vigente", "revogado": "revogada", "revogada": "revogada", "caducada": "encerrada", "caducado": "encerrada"}

    recusas = []

    def consultar(filtro, pagina):
        url = f"{base}/api/v2/pesquisa/legislacoes?{filtro}page={pagina}&qtd_por_pagina=100"
        while True:
            time.sleep(8)
            try:
                return json.loads(baixar(url, 1, 60))
            except RuntimeError:
                # O limite de ritmo passa em um minuto. Na terceira recusa, a leitura para e fica para a próxima coleta.
                recusas.append(url)
                if len(recusas) > 2:
                    raise
                time.sleep(120)
    achadas, lidas = {}, 0
    # As mais novas vêm primeiro; a leitura semanal relê as 300 últimas, de qualquer assunto.
    for filtro in [""] if desde else [f"ementa={quote(q)}&" for q in PALAVRAS_GO]:
        pagina, paginas = 1, 1
        while pagina <= paginas:
            d = consultar(filtro, pagina)
            paginas = 3 if desde else -(-d["total_resultados"] // 100)
            lidas += len(d["resultados"])
            for r in d["resultados"]:
                if materia_ambiental(r["ementa"]):
                    situacao = r["estado_legislacao"]["nome"]
                    achadas[r["id"]] = _item(r["id"], r["tipo_legislacao"]["nome"], r["numero"], r["ano"], "-".join(reversed(r["data_legislacao"].split("/"))),
                                             r["ementa"], f"{base}/pesquisa_legislacao/{r['id']}", estados.get(normalizar(situacao), situacao))
            pagina += 1
    return list(achadas.values()), {"lidas": lidas}


def para(lugar, desde):
    """O serviço devolve no máximo 50 normas por consulta: uma pergunta por assunto e, se encher, uma por ano."""
    api = "https://bancodeleis.alepa.pa.gov.br/api/leis.php"

    def buscar(q, ano=None):
        return _json(f"{api}?q={quote(q)}" + (f"&ano={ano}" if ano else ""))["resultados"]
    hoje, achadas = date.today().year, {}
    if desde:
        consultas = [(q, a) for q in ASSUNTOS for a in (hoje, hoje - 1)]
    else:
        consultas = [(q, a) for q, r in zip(ASSUNTOS, em_paralelo(buscar, ASSUNTOS, 3)) for a in (range(1970, hoje + 1) if len(r) >= 50 else [None])]
    for r in (r for parte in em_paralelo(lambda c: buscar(*c), consultas, 3) for r in parte):
        if materia_ambiental(r["ementa"]):
            achadas[r["id"]] = _item(r["id"], r["tipo"], r["numero"], r["ano"], "", r["ementa"], r["link_pdf"])
    return list(achadas.values()), {"lidas": len(consultas)}


def distrito_federal(lugar, desde):
    api = "https://ple.cl.df.gov.br/pleservico/api/public/norma/buscar"

    def pagina(tipo, n):
        return _json(f"{api}?page={n}&size=100", corpo=json.dumps({"operadorLogico": "OR", "tipoNorma": tipo}).encode(), cabecalhos={"Content-Type": "application/json"})
    itens, lidas = [], 0
    for tipo in ("Lei", "Lei Complementar"):
        primeira = pagina(tipo, 0)
        total = min(3, primeira["totalPages"]) if desde else primeira["totalPages"]
        registros = primeira["content"] + [r for d in em_paralelo(lambda n: pagina(tipo, n), range(1, total), 3) for r in d["content"]]
        lidas += len(registros)
        itens += [_item(r["id"], tipo, re.search(r"(\d+)/\d{4}$", r["siglaNumeroAno"])[1], r["ano"], r["dataAssinatura"], r["ementa"],
                        f"https://ple.cl.df.gov.br/#/norma/{r['id']}/consultar")
                  for r in registros if re.search(r"\d/\d{4}$", r["siglaNumeroAno"] or "") and materia_ambiental(r["ementa"])]
    return itens, {"lidas": lidas}


PROPRIOS = {"goias": goias, "para": para, "distrito_federal": distrito_federal, **portais.LEITORES}
DIAS_COMPLETA = 28  # de tempos em tempos um portal é relido por inteiro, para pegar revogações e leis antigas cadastradas depois


# ---------------------------------------------------------------- coleta de cada grupo
def _ler_lugar(lugar, antes, completo):
    agora = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    antes = {} if completo else antes
    guardados = {i["id"]: i for i in antes.get("itens", [])}
    if "sapl" in lugar:
        novos, extra = sapl(lugar, antes.get("maior"))
        revogadas = sapl_revogadas(lugar)
        guardados.update({i["id"]: i for i in novos})
        for i in guardados.values():
            i["situacao"] = "revogada" if i["id"] in revogadas else ""
    else:
        inteira = antes.get("inteira") or ("" if lugar["servico"] in portais.LEITORES else antes.get("lido", ""))
        velha = lugar["servico"] in portais.LEITORES and inteira[:10] < (date.today() - timedelta(days=DIAS_COMPLETA)).isoformat()
        novos, extra = PROPRIOS[lugar["servico"]](lugar, None if velha else antes.get("lido"))
        if velha:
            extra["inteira"] = agora
        elif antes.get("inteira"):
            extra["inteira"] = antes["inteira"]
        guardados.update({i["id"]: i for i in novos})
    print(f"  {lugar['nome']}: {len(guardados)} normas ambientais ({extra['lidas']} lidas)", flush=True)
    return {"lido": agora, **{c: extra[c] for c in ("maior", "inteira") if c in extra}, "itens": sorted(guardados.values(), key=lambda i: i["id"])}


def _coletar(nome, lugares, completo):
    anteriores = {l["lugar"]: l for l in (ler_json(BRUTOS / f"{nome}.json") or {}).get("itens", [])}
    prontos, trava, falhas = dict(anteriores), threading.Lock(), {}

    def um(par):
        chave, lugar = par
        antes = anteriores.get(chave, {})
        try:
            novo = _ler_lugar(lugar, antes, completo)
            if len(novo["itens"]) < 0.7 * len(antes.get("itens", [])):
                raise RuntimeError(f"resultado suspeito: {len(novo['itens'])} normas, contra {len(antes['itens'])} antes")
            with trava:  # a leitura completa demora: guarda cada lugar assim que termina
                prontos[chave] = {"lugar": chave, **novo}
                gravar_json(BRUTOS / f"{nome}.json", {"itens": [prontos[c] for c in lugares if c in prontos]})
        except Exception as e:
            falhas[chave] = str(e)[:200]
            print(f"  {lugar['nome']}: FALHOU, mantido o que havia ({e})", flush=True)
    com_fonte = [(c, l) for c, l in lugares.items() if "sapl" in l or "servico" in l]
    # Quem está no servidor do Interlegis espera a vez e não pode segurar a fila dos demais.
    lentos = [p for p in com_fonte if "sapl" in p[1]]
    fila = threading.Thread(target=em_paralelo, args=(um, lentos, 3))
    fila.start()
    em_paralelo(um, [p for p in com_fonte if "sapl" not in p[1]], 8)
    fila.join()
    if len(falhas) == len(com_fonte):
        raise RuntimeError(f"nenhum lugar respondeu: {next(iter(falhas.values()))}")
    return [prontos[c] for c in lugares if c in prontos], {"falhas": falhas}


def municipios(completo):
    return _coletar("municipios", MUNICIPIOS, completo)


def estados(completo):
    return _coletar("estados", ESTADOS, completo)
