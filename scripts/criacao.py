"""Leis e decretos estaduais que criaram unidades de conservação, procurados um a um pelo número nos portais que aceitam essa consulta.

A leitura geral de cada estado procura por palavras da ementa e perde parte deles. Aqui só se pergunta pelo ato que o cadastro nacional cita,
e ele só entra se a data ou o nome da unidade confirmar. O que foi achado fica guardado; o que não foi é procurado de novo de tempos em tempos.
"""
import json
import re
import threading
from collections import defaultdict
from datetime import date, timedelta
from urllib.parse import urlencode

import natureza
from comum import BRUTOS, em_paralelo, ler_json, normalizar
from locais import _item, _json, _json_interlegis
from lugares import ESTADOS
from portais import TIPOS_MG, _dia, decretos_pernambuco, pesquisar_parana

DIAS_ATE_REPETIR = 28


def minas(numero, ano, **_):
    d = _json(f"https://dadosabertos.almg.gov.br/api/v2/legislacao/mineira/pesquisa/direcionada?{urlencode({'num': numero, 'ano': ano, 'tp': 20, 'formato': 'json'})}")["resultado"]
    return [_item(r["numDoc"], TIPOS_MG[r["tipo"]], r["numero"], r["ano"], f"{r['data'][:4]}-{r['data'][4:6]}-{r['data'][6:]}", r.get("ementa"),
                  f"https://www.almg.gov.br/legislacao-mineira/{r['tipo']}/{r['numero']}/{r['ano']}/", "revogada" if "REVOGAD" in (r.get("situacao") or "") else "")
            for r in d.get("listaItem") or [] if r["tipo"] in TIPOS_MG]


def sao_paulo(numero, ano, **_):
    d = _json(f"https://baleg-api-prd.al.sp.gov.br/normas?{urlencode({'numero': numero, 'ano': ano, 'page': 0, 'size': 50})}")
    return [_item(r["idNorma"], r["tipo"], r["nuNorma"], r["data"][-4:], _dia(r["data"]), r["dsEmenta"], f"https://www.al.sp.gov.br/norma/{r['idNorma']}") for r in d["content"]]


def distrito_federal(numero, ano, **_):
    d = _json("https://ple.cl.df.gov.br/pleservico/api/public/norma/buscar?page=0&size=50", cabecalhos={"Content-Type": "application/json"},
              corpo=json.dumps({"operadorLogico": "AND", "numero": numero, "ano": ano}).encode())
    return [_item(r["id"], r["tipoNorma"], numero, r["ano"], r["dataAssinatura"], r["ementa"], f"https://ple.cl.df.gov.br/#/norma/{r['id']}/consultar")
            for r in d["content"] if re.search(rf"\b{numero}/{ano}$", r["siglaNumeroAno"] or "")]


def sapl(numero, ano, lugar, **_):
    base, ler = f"https://{lugar['sapl']}", _json_interlegis if lugar.get("interlegis", True) else _json
    return [_item(r["id"], re.split(r"\s+n[º°o.]", r["__str__"], flags=re.I)[0], r["numero"], r["ano"], r["data"], r["ementa"], r["texto_integral"] or f"{base}/norma/{r['id']}")
            for r in ler(f"{base}/api/norma/normajuridica/?{urlencode({'numero': numero, 'ano': ano, 'format': 'json'})}")["results"]]


def parana(ano, nomes, **_):
    """O portal só atende à busca por palavra: pergunta pela mais longa do nome próprio de cada unidade."""
    achadas = []
    for nome in nomes:
        proprias = [p for p in re.findall(r"\w+", nome) if normalizar(p) in natureza._palavras(nome)]
        if proprias:
            achadas += pesquisar_parana(max(proprias, key=len), int(ano) - 1, int(ano) + 1)
    return achadas


_listas, _trava_listas = {}, threading.Lock()


def pernambuco(ano, **_):
    """Uma lista de decretos por ano, com alguns megabytes: cada uma é lida uma só vez."""
    with _trava_listas:
        if not _listas:
            _listas.update(decretos_pernambuco())
        if ano in _listas and callable(_listas[ano]):
            _listas[ano] = _listas[ano]()
        return _listas.get(ano, [])


PORTAIS = {"mg": minas, "sp": sao_paulo, "df": distrito_federal, "pr": parana, "pe": pernambuco, "al": sapl}


def escolher(nomes, ato, normas):
    """Número igual e nome da unidade na ementa; ou número e data iguais, se só há uma norma assim. Com o nome, um erro no tipo ou no ano passa."""
    tipo, numero, data = ato
    iguais = [n for n in normas if re.sub(r"\D.*", "", n["numero"].replace(".", "")) == numero]
    com_nome = [n for n in iguais if any(natureza.semelhanca(nome, n["ementa"]) >= 0.5 for nome in nomes)]
    do_dia = [n for n in iguais if n["data"] == data]
    do_tipo = [n for n in do_dia if n["tipo"].split()[0].removesuffix("-Lei") == tipo]
    certas = [n for n in com_nome if n in do_dia] or [n for n in com_nome if n["tipo"].split()[0].removesuffix("-Lei") == tipo] or (do_tipo if len(do_tipo) == 1 else [])
    return certas[:1]


def estados_atos(completo):
    guardado = ler_json(BRUTOS / "estados_atos.json") or {"itens": []}
    antes = {i["procura"]: i for i in guardado["itens"]}
    conhecidas = {(l["lugar"], re.sub(r"\D.*", "", i["numero"].replace(".", "")), i["ano"]) for l in (ler_json(BRUTOS / "estados.json") or {"itens": []})["itens"] for i in l["itens"]}
    atos = defaultdict(set)
    for u in ler_json(BRUTOS / "unidades.json")["itens"]:
        ato, uf = natureza.ler_ato(u["ato"]), u["uf"].lower()
        if u["esfera"] == "Estadual" and uf in PORTAIS and ato and ato[1] and ato[0] in ("Lei", "Decreto") and (uf, ato[1], ato[2][:4]) not in conhecidas:
            atos[(uf, *ato)].add(u["nome"])
    velho, falhas, trava = (date.today() - timedelta(days=DIAS_ATE_REPETIR)).isoformat(), [], threading.Lock()

    def procurar(ato):
        uf, tipo, numero, data = ato
        procura = f"{uf} {tipo} {numero} {data}"
        i = antes.get(procura)
        if i and not completo and (i["normas"] or i["lido"] > velho):
            return i
        try:
            normas = []
            for ano in dict.fromkeys((data[:4], str(int(data[:4]) - 1), str(int(data[:4]) + 1))):  # há cadastro com o ano da publicação
                normas = escolher(atos[ato], ato[1:], PORTAIS[uf](numero=numero, ano=ano, lugar=ESTADOS[uf], nomes=atos[ato]))
                if normas or uf not in ("mg", "sp", "df"):  # nos outros, uma pergunta por ato: ou são lentos, ou já respondem por três anos
                    break
            return {"procura": procura, "lugar": uf, "normas": normas, "lido": date.today().isoformat()}
        except Exception as e:
            with trava:
                falhas.append(f"{procura}: {e}")
            return i
    itens = [i for i in em_paralelo(procurar, sorted(atos), 4) if i]
    if atos and len(falhas) == len(atos):
        raise RuntimeError(f"nenhum portal respondeu: {falhas[0]}")
    for f in falhas[:10]:
        print(f"  atos das unidades: {f}", flush=True)
    return itens, {"falhas": len(falhas)}
