"""Unidades de conservação (CNUC) e espécies ameaçadas, dos dados abertos do Ministério do Meio Ambiente.

Não são normas: ficam em páginas próprias, ligadas às normas que criaram cada unidade e que publicaram cada lista.
Licença dos dados: Creative Commons Atribuição.
"""
import csv
import io
import json
import re
from collections import defaultdict

from comum import BRUTOS, CURADORIA, baixar, ler_json, limpar, normalizar

CATALOGO = "https://dados.mma.gov.br/api/3/action/package_show?id="
LISTAS = {"aquaticos": "aquatic", "flora": "flora", "fungos": "fung", "fauna": "fauna"}  # a ordem importa: a lista de peixes também cita a fauna
CATEGORIAS_RISCO = ("VU", "EN", "CR", "CR (PE)", "EW")


# ---------------------------------------------------------------- coleta
def _recursos(conjunto):
    dados = json.loads(baixar(CATALOGO + conjunto))["result"]["resources"]
    return [r for r in dados if (r.get("format") or "").upper() == "CSV"]


def _tabela(endereco, *obrigatorias):
    conteudo = baixar(endereco, espera=90)
    try:
        texto = conteudo.decode("utf-8-sig")
    except UnicodeDecodeError:
        texto = conteudo.decode("latin-1")
    linhas = csv.reader(io.StringIO(texto), delimiter=";" if texto[:3000].count(";") > texto[:3000].count(",") else ",")
    cabecalho = [limpar(c) for c in next(linhas)]
    if faltam := [c for c in obrigatorias if not any(x.startswith(c) for x in cabecalho)]:
        raise RuntimeError(f"a planilha mudou de formato: falta {', '.join(faltam)}")
    return [dict(zip(cabecalho, map(limpar, l))) for l in linhas if any(c.strip() for c in l)]


def unidades(completo):
    """A lista mais recente do Cadastro Nacional de Unidades de Conservação (sai cerca de duas vezes por ano)."""
    recurso = max((r for r in _recursos("unidadesdeconservacao") if r["name"].startswith("CNUC")), key=lambda r: r["created"])
    campos = {"codigo": "Código UC", "nome": "Nome da UC", "esfera": "Esfera Administrativa", "categoria": "Categoria de Manejo", "grupo": "Grupo",
              "uf": "UF", "ano": "Ano de Criação", "ato": "Ato Legal de Criação", "municipios": "Municípios Abrangidos", "plano": "Plano de Manejo",
              "conselho": "Conselho Gestor", "orgao": "Órgão Gestor", "area": "Área soma biomas", "bioma": "Bioma declarado"}
    itens = [{c: l[nome] for c, nome in campos.items()} for l in _tabela(recurso["url"], *campos.values())]
    mes = re.search(r"(20\d\d)_(0[1-9]|1[0-2])\b", recurso["name"])
    return sorted(itens, key=lambda i: i["codigo"]), {"referencia": f"{mes[1]}-{mes[2]}" if mes else recurso["created"][:7]}


def especies(completo):
    """As listas nacionais oficiais mais recentes: fauna, peixes e invertebrados aquáticos, flora e fungos."""
    novas = {}
    for r in _recursos("especies-ameacadas"):
        nome, ano = normalizar(r["name"]), re.search(r"20\d\d", r["name"])
        lista = next((k for k, trecho in LISTAS.items() if trecho in nome), None)
        if lista and ano and "dicionario" not in nome and ano[0] >= "2026" and (ano[0], r["created"]) > novas.get(lista, ("",))[:2]:
            novas[lista] = (ano[0], r["created"], r["url"])
    if set(novas) != set(LISTAS):
        raise RuntimeError(f"listas não encontradas: {', '.join(set(LISTAS) - set(novas))}")
    itens = {}
    for lista, (ano, _, endereco) in novas.items():
        for l in _tabela(endereco, "Espécie", "Categoria"):
            def campo(inicio):
                return next((v for k, v in l.items() if k.startswith(inicio)), "")
            nome, familia = campo("Espécie"), campo("Família") or campo("Ordem/Família")
            if nome:
                itens[lista, nome] = {"lista": lista, "ano": ano, "nome": nome, "familia": familia, "ordem": campo("Ordem") if campo("Família") else "",
                                      "grupo": campo("Grupo") or {"flora": "Plantas", "fungos": "Fungos"}[lista], "categoria": campo("Categoria")}
    return sorted(itens.values(), key=lambda i: (i["lista"], i["nome"])), {}


# ---------------------------------------------------------------- ligação com as normas
# Palavras que aparecem no nome de muitas unidades não servem para reconhecer uma delas.
COMUNS = set("parque nacional area protecao ambiental reserva floresta estacao ecologica biologica extrativista relevante interesse ecologico refugio "
             "vida silvestre monumento natural desenvolvimento sustentavel particular patrimonio marinho marinha estadual municipal rio serra fazenda "
             "sitio das dos cria estado municipio municipios outras providencias".split())


def _palavras(texto):
    return {p for p in re.findall(r"[a-z0-9]{3,}", normalizar(texto)) if p not in COMUNS}


def semelhanca(nome, ementa):
    """Parte das palavras próprias do nome da unidade que está na ementa, de 0 a 1."""
    proprias = _palavras(nome)
    return len(proprias & _palavras(ementa)) / len(proprias) if proprias else 0


def ler_ato(ato):
    """'Decreto Nº 47.570 de 31/12/1959' -> ('Decreto', '47570', '1959-12-31'). Sem número, o segundo campo fica vazio."""
    m = re.search(r"(\d\d)/(\d\d)/(\d{4})$", ato.strip())
    if not m:
        return None
    numero = re.search(r"\d[\d.]*", ato[:m.start()])
    return ato.split()[0].capitalize(), numero[0].replace(".", "").lstrip("0") if numero else "", f"{m[3]}-{m[2]}-{m[1]}"


def decretos_sem_numero():
    """Unidades federais criadas por decreto sem número, por data: o Senado só os encontra pela data e pelo nome."""
    datas = defaultdict(list)
    for u in ler_json(BRUTOS / "unidades.json", {"itens": []})["itens"]:
        ato = ler_ato(u["ato"])
        if u["esfera"] == "Federal" and ato and ato[0] == "Decreto" and not ato[1]:
            datas[ato[2]].append(u["nome"])
    return datas


def achar_ato(unidade, indice):
    """A norma que criou a unidade. Número e data iguais bastam; se só o número bate, o nome precisa estar na ementa."""
    ato = ler_ato(unidade["ato"])
    if not ato:
        return None
    tipo, numero, data = ato
    esfera = normalizar(unidade["esfera"])
    if "TO" in unidade["uf"].split(", ") or esfera == "federal":
        lugar = ""
    elif esfera == "estadual" and ", " not in unidade["uf"]:
        lugar = unidade["uf"].lower()
    else:
        return None
    melhores = []
    for n in indice.get((lugar, esfera, tipo, numero), []):
        nome, mesma_data = semelhanca(unidade["nome"], n["ementa"]), n["data"] == data
        proxima = abs(int(n["ano"] or 0) - int(data[:4])) <= 1
        if nome >= 0.5 and (mesma_data or numero and proxima) or mesma_data and numero and (tipo != "Portaria" or CRIA.search(normalizar(n["ementa"]))):
            melhores.append((mesma_data, nome, n["id"], n))
    return max(melhores, key=lambda x: x[:3])[3] if melhores else None


CRIA = re.compile(r"\b(cria\w*|reconhec\w*|institui\w*|ampli\w*|transform\w*)\b.*(reserva|parque|floresta|estacao|area de|monumento|refugio|rppn)")


def indexar(normas, lugar=""):
    indice = defaultdict(list)
    for n in normas:
        numero = re.sub(r"\D.*", "", n["numero"].replace(".", ""))
        indice[lugar, n["esfera"], n["tipo"].split()[0].removesuffix("-Lei"), numero].append(n)  # o cadastro chama de decreto também o decreto-lei
    return indice


# ---------------------------------------------------------------- textos
MINUSCULAS = {"de", "da", "do", "das", "dos", "e", "em", "a", "o", "na", "no", "ao", "à", "com", "para", "del"}
ROMANO = re.compile(r"^(I{1,3}|IV|VI{0,3}|IX|XI{0,3}|XIV|XV)$")
SIGLAS = {"RPPN", "SESC", "APA", "APAS", "UHE", "PCH", "CSN", "UFV", "INEA", "IBAMA", "AMA", "GJA", "FB", "JK", "KC", "HR", "CB", "CVN", "BRF", "MOP4", "COP9", "LTDA", "ICAP", "ARIE"}


def nome_proprio(texto):
    """'PARQUE ESTADUAL DO CANTÃO' -> 'Parque Estadual do Cantão'."""
    saida = []
    for i, p in enumerate(limpar(texto).split()):
        letras = re.sub(r"\W", "", p)
        if ROMANO.match(letras) or letras in SIGLAS or re.fullmatch(r"([A-Z]\.)+", p):
            saida.append(p)
        elif i and p.lower() in MINUSCULAS:
            saida.append(p.lower())
        else:
            # Dentro de "55-II" há um número romano; sem vogal, é sigla ("RMBH").
            p = re.sub(r"[^\W\d_]+", lambda m: m[0] if ROMANO.match(m[0]) and len(m[0]) > 1 or len(m[0]) > 2 and not re.search("[AEIOUYÁÉÍÓÚÂÊÔÃÕ]", m[0]) else m[0].capitalize(), p)
            saida.append(re.sub(r"^D(['’´])", r"d\1", p) if i else p)
    return " ".join(saida)


def texto_do_ato(ato):
    """'Lei ordinária 996 de 14/07/1998' -> 'Lei nº 996, de 14/07/1998'."""
    m = re.match(r"(.*?)\s*,?\s*de (\d\d/\d\d/\d{4})$", limpar(ato))
    if not m:
        return limpar(ato)
    corpo = re.sub(r",? de \d+º? de [a-zç]+ de \d{4}$", "", re.sub(r"^Lei ordinária", "Lei", m[1]))  # há data repetida por extenso
    corpo = re.sub(r"^(\w+)\s+\1\b", r"\1", corpo, flags=re.I)
    corpo = re.sub(r"\bS/N[º°]?$", "s/nº", corpo, flags=re.I)
    corpo = re.sub(r"\s*\b[Nn][º°o]?\.?\s*(?=\d)", " nº ", corpo) if re.search(r"\b[Nn][º°o]?\.?\s*\d", corpo) else re.sub(r"^(\D*[^\d\s])\s+(?=\d)", r"\1 nº ", corpo)
    corpo = re.sub(r"\b(MUNICIPAL|ESTADUAL|FEDERAL|PORTARIA|RESOLUÇÃO|DECRETO|LEI)\b", lambda x: x[0].lower(), corpo)
    return f"{corpo[:1].upper()}{corpo[1:]}, de {m[2]}"


def hectares(texto):
    try:
        return round(float(texto.replace(".", "").replace(",", ".")))
    except ValueError:
        return 0


# ---------------------------------------------------------------- dados da plataforma
ESFERAS = ["Federal", "Estadual", "Municipal"]


def montar_unidades(normas, estados, por_id):
    """Linhas da página e, de passagem, marca com "u" as normas que criaram alguma unidade."""
    indice = indexar(normas)
    for uf, lista in estados.items():
        indice.update(indexar(lista, uf))
    certos = ler_json(CURADORIA / "unidades.json")["atos"]
    itens = ler_json(BRUTOS / "unidades.json", {"itens": []})["itens"]
    categorias = sorted({(i["grupo"], i["categoria"]) for i in itens})
    linhas = []
    for i in itens:
        norma, ato = achar_ato(i, indice) or por_id.get(certos.get(i["codigo"], [""])[0]), texto_do_ato(i["ato"])
        if norma:
            norma["natureza"] = "u"
            lido = ler_ato(i["ato"])
            if norma["data"] != lido[2] or norma["numero"].replace(".", "") != lido[1]:  # o cadastro errou: vale o texto oficial
                ato = norma["titulo"].split(" (")[0]
        ufs = i["uf"].split(", ")
        municipios = [nome_proprio(re.sub(r"\s*\((\w\w)\)$", "", m)) + (f" ({m[-3:-1]})" if len(ufs) > 1 and m.endswith(")") else "")
                      for m in re.findall(r"[^\s,\-][^()]*\(\w\w\)", i["municipios"])]
        linhas.append([i["codigo"], nome_proprio(i["nome"]), categorias.index((i["grupo"], i["categoria"])), ufs, ESFERAS.index(i["esfera"]), int(i["ano"] or 0),
                       ato, norma["id"] if norma else "", ", ".join(municipios), int(i["plano"] == "Sim"), int(i["conselho"] == "Sim"),
                       nome_proprio(re.sub(r"\s*[-/]\s*[A-Z]{2}$", "", i["orgao"])), hectares(i["area"]), i["bioma"]])
    return {"categorias": [[c, g] for g, c in categorias], "itens": linhas}


def montar_especies(por_id):
    """Cada lista aponta para a portaria que a publicou, conferida à mão. Lista mais nova que a portaria fica sem link até ser conferida."""
    curadoria = ler_json(CURADORIA / "especies.json")
    populares, listas, linhas = defaultdict(list), [], []
    for popular, cientifico in curadoria["populares"]:
        populares[cientifico].append(popular)
    itens = ler_json(BRUTOS / "especies.json", {"itens": []})["itens"]
    grupos = sorted({i["grupo"] for i in itens}, key=normalizar)
    for lista in LISTAS:
        p, ano = curadoria["portarias"][lista], next((i["ano"] for i in itens if i["lista"] == lista), "")
        norma = por_id.get(p["norma"]) if ano == p["ano"] else None
        if norma:
            norma["natureza"] = "e"
        else:
            print(f"::warning::A lista de espécies \"{lista}\" é de {ano or 'data desconhecida'} e está sem portaria conferida. Reveja dados/curadoria/especies.json.")
        listas.append([p["nome"], ano, norma["id"] if norma else ""])
    for i in itens:
        linhas.append([i["nome"], ", ".join(populares.pop(i["nome"], [])), grupos.index(i["grupo"]), i["familia"].capitalize(), i["ordem"].capitalize(),
                       CATEGORIAS_RISCO.index(i["categoria"]), list(LISTAS).index(i["lista"])])
    if populares:
        print(f"::warning::Espécies com nome popular que saíram das listas: {', '.join(populares)}. Reveja dados/curadoria/especies.json.")
    return {"listas": listas, "grupos": grupos, "itens": linhas}
