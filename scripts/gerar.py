"""Une as fontes coletadas e a curadoria e grava os arquivos lidos pelo site.

Uso: python scripts/gerar.py
"""
import re
import sys
import zlib
from collections import Counter, defaultdict
from datetime import date

import natureza
from comum import (BRUTOS, CURADORIA, MESES, RAIZ, SEMPRE, SITE_DADOS, data_por_extenso, gravar_json, ler_json,
                   limpar, materia_ambiental, normalizar, numero_limpo, sem_caixa_alta, ato_de_pessoal)
from lugares import ESTADOS, MUNICIPIOS

SITUACOES = ["vigente", "sem_revogacao", "revogada", "encerrada", "nao_informada"]

TEMAS = {
    "politica": "Política e gestão ambiental", "licenciamento": "Licenciamento e impacto",
    "fiscalizacao": "Fiscalização e infrações", "agua": "Recursos hídricos",
    "saneamento": "Saneamento", "residuos": "Resíduos sólidos", "flora": "Flora e florestas",
    "fauna": "Fauna e biodiversidade", "uc": "Unidades de conservação", "pesca": "Pesca e aquicultura",
    "clima": "Clima", "ar": "Ar, ruído e emissões", "quimicos": "Químicos e agrotóxicos",
    "energia": "Energia", "mineracao": "Mineração", "urbano": "Cidade e território",
    "genetico": "Patrimônio genético", "povos": "Povos e comunidades", "educacao": "Educação ambiental",
    "costeiro": "Zona costeira e mar", "outros": "Outros temas",
}
# Assuntos da planilha do MMA -> temas do site.
ASSUNTOS = {
    "AREAS PROTEGIDAS": "uc", "UNIDADES DE CONSERVACAO": "uc", "PLANO DE MANEJO": "uc", "TURISMO": "uc",
    "BIODIVERSIDADE": "fauna", "LICENCIAMENTO": "licenciamento", "COMPENSACAO": "licenciamento",
    "QUEIMADAS": "flora", "FLORESTA": "flora", "FLORESTAIS": "flora", "RECUPERACAO DE AREA": "flora",
    "FISCALIZACAO": "fiscalizacao", "RECURSOS GENETICOS": "genetico", "PESCA": "pesca", "CLIMA": "clima",
    "AGROTOXICOS": "quimicos", "SEGURANCA QUIMICA": "quimicos", "EDUCACAO AMBIENTAL": "educacao",
    "POLUICAO MARINHA": "costeiro", "GERENCIAMENTO COSTEIRO": "costeiro", "RECURSOS HIDRICOS": "agua",
    "COMUNIDADES TRADICIONAIS": "povos", "SISNAMA": "politica", "EMERGENCIA AMBIENTAL": "fiscalizacao",
    "PETROLEO": "energia", "ZONEAMENTO": "urbano", "RESIDUOS": "residuos",
}
PALAVRAS = {
    "licenciamento": r"licenciamento ambiental|licenca ambiental|impactos? ambienta|audiencias? publicas? ambienta|eia/?rima|compensacao ambiental",
    "agua": r"recursos hidricos|outorga|bacias? hidrografic|\brios?\b|corpos de agua|reservatorio|aquifer|aguas subterran|balneabilidade|classificacao das aguas|efluentes|codigo de aguas|seguranca de barrage|uso da agua",
    "saneamento": r"saneamento|esgot|abastecimento de agua|potabilidade|\blodos?\b|biossolido|efluentes|reuso",
    "residuos": r"residuos|\blixo|recicla|logistica reversa|aterro|pneus|pilhas e baterias|oleo lubrificante|coprocessamento|rejeitos? radioativ|importacao de residu|movimento transfronteirico",
    "flora": r"florest|\bflora\b|vegetacao|supressao|madeir|desmatament|queima(da|\b)|incendio|carvao vegetal|reserva legal|preservacao permanente|mata atlantica|reflorest|seringu|castanh|palmito|manejo integrado do fogo|estagios? sucessiona",
    "fauna": r"\bfauna\b|silvestre|especies? (ameacad|exotic|migrat|invasor)|biodiversidade|diversidade biologica|\baves?\b|tartaruga|baleia|golfinho|cetaceo|mamifero|primata|\bcaca\b|papagaio|onca|\bjavali|animais|zoologic|abelhas",
    "uc": r"unidades? de conservacao|parques? (nacional|nacionais|estadua)|reservas? (biologic|extrativist|particular|de desenvolvimento)|estac(ao|oes) ecologic|areas? de protecao ambiental|\bapa\b|\brppn\b|floresta nacional|refugio de vida|monumento natural|area de relevante interesse|zona de amortecimento|\bsnuc\b|areas protegidas",
    "pesca": r"\bpesca|pesqueir|aquicultura|piscicultura|\bdefeso\b|lagosta|sardinha|camarao|caranguejo|\bpeixes?\b",
    "clima": r"mudancas? (do|sobre a mudanca do) clima|mudancas climaticas|efeito estufa|carbono|\bozonio\b|climatic|redd",
    "ar": r"qualidade do ar|poluicao (do ar|atmosferic|sonora)|emissao de (poluentes|ruido|gases)|emissoes|ruido|atmosferic|proconve|promot\b|veiculos automotores|controle da poluicao do ar",
    "quimicos": r"agrotoxic|substancias? (quimic|perigos|toxic)|produtos (quimicos|perigosos|toxicos|remediadores)|mercurio|amianto|asbesto|ascarel|\bpcbs?\b|preservativos? de madeira|dispersante|domissanitari|saneantes|poluentes organicos persistentes|areas contaminadas|qualidade do solo|radioativ",
    "energia": r"energia|eolic|solar|biocombustiv|biodiesel|etanol|petroleo|gas natural|termeletric|hidreletric|usina",
    "mineracao": r"minera(c|l|is)|garimp|\blavra\b|barragens? de (minerac|rejeit)|jazida|recursos minerais|direitos? minerar|espeleolog|cavidades naturais",
    "urbano": r"estatuto da cidade|politica urbana|parcelamento do solo|plano diretor|arboriza|urban[oa]|ordenamento territorial|zoneamento",
    "genetico": r"patrimonio genetico|recursos geneticos|conhecimento tradicional associado|geneticamente modificad|biosseguranca|acesso e (a )?reparticao|bioprospeccao",
    "povos": r"indigena|quilombol|povos e comunidades|comunidades tradicionais|extrativistas|patrimonio (historico|arqueologic|cultural)",
    "educacao": r"educacao ambiental|\becologia e meio ambiente nas escolas",
    "costeiro": r"costeir|marinh[ao]|\bmar\b|praia|mangue|\brecif|antartic|navios|lancamento de oleo|poluicao por oleo|restinga|arquipelago|\bilhas?\b",
    "fiscalizacao": r"infrac(ao|oes)|sanc(ao|oes)|fiscalizacao|\bmultas?\b|crimes? ambienta|auto de infracao|embargo|cadastro tecnico (federal|estadual)|taxa de controle|\btcfa\b|conversao de multa",
    "politica": r"politica ambiental|politica (nacional|estadual) (do|de) meio ambiente|protecao ambiental|preservacao ambiental|adequacao ambiental|servicos ambientais|sistema nacional do meio ambiente|sisnama|conselho (nacional|estadual) do meio ambiente|fundo (nacional|estadual) (do|de) meio ambiente|protecao ao meio ambiente|entidades ambientalistas|desenvolvimento sustentavel|gestao ambiental|regimento interno|camaras? tecnicas?",
}
PALAVRAS = {k: re.compile(v) for k, v in PALAVRAS.items()}
ADMINISTRATIVO = re.compile(
    r"^(\W|resolve)*(designa|nomea|nomeia|exonera|dispensa (o |a )?servidor|delega|subdelega|constitui comissao)|"
    r"calendario d(e|as) reuni|composicao da camara|recondu(z|cao)|mandato d[eo]s? (membros|conselheiros)|"
    r"licenca para (capacitacao|tratar)|plano anual de contratac|desenvolvimento de pessoas|teletrabalho|"
    r"comissao permanente de avaliacao de documentos|comite interno|competencias das diretorias|ajuda de custo|"
    r"(?<!sete )passagens|diarias|estagi(o|arios) |ponto eletronico|boletim de servico|avaliacao de desempenho|uso de veiculos oficiais")

CRIA_ORGAO = re.compile(r"\bcria(cao d)?\W*[oa] (instituto (brasileiro d[oe] (meio ambiente|desenvolvimento florestal)|chico mendes)|agencia nacional de aguas)")

SIGLAS = {
    "ibama": "IBAMA", "icmbio": "ICMBio", "mma": "MMA", "jbrj": "JBRJ", "sfb": "SFB", "cgen": "CGen",
    "conaveg": "CONAVEG", "conabio": "CONABIO", "conaredd+": "CONAREDD+", "cnbio": "CNBio", "cnpct": "CNPCT",
    "comif": "COMIF", "cnzu": "CNZU", "conama": "CONAMA", "ana": "ANA",
}
AUTORIAS = {  # entrada de autoria para a referência ABNT
    "MMA": "Ministério do Meio Ambiente", "CONAMA": "Conselho Nacional do Meio Ambiente",
    "IBAMA": "Instituto Brasileiro do Meio Ambiente e dos Recursos Naturais Renováveis",
    "ICMBio": "Instituto Chico Mendes de Conservação da Biodiversidade",
    "JBRJ": "Instituto de Pesquisas Jardim Botânico do Rio de Janeiro", "SFB": "Serviço Florestal Brasileiro",
    "CGen": "Conselho de Gestão do Patrimônio Genético", "CNRH": "Conselho Nacional de Recursos Hídricos",
    "ANA": "Agência Nacional de Águas e Saneamento Básico", "ANM": "Agência Nacional de Mineração",
    "Anvisa": "Agência Nacional de Vigilância Sanitária", "ANTT": "Agência Nacional de Transportes Terrestres",
    "Iphan": "Instituto do Patrimônio Histórico e Artístico Nacional",
    "Incra": "Instituto Nacional de Colonização e Reforma Agrária", "Funai": "Fundação Nacional dos Povos Indígenas",
    "CNEN / ANSN": "Comissão Nacional de Energia Nuclear", "Ministério da Saúde": "Ministério da Saúde",
    "COEMA/TO": "Conselho Estadual do Meio Ambiente", "CERH/TO": "Conselho Estadual de Recursos Hídricos",
    "Naturatins": "Instituto Natureza do Tocantins",
}

TIPOS = [("medida provis", "Medida Provisória"), ("lei complementar", "Lei Complementar"), ("decreto-lei", "Decreto-Lei"), ("decreto legislativo", "Decreto Legislativo"),
         ("decreto", "Decreto"), ("lei", "Lei"), ("instrucao", "Instrução Normativa"), ("portaria", "Portaria"),
         ("reso", "Resolução"), ("deliberacao", "Deliberação"), ("mocao", "Moção"), ("recomendacao", "Recomendação"),
         ("parecer", "Parecer"), ("proposicao", "Proposição"), ("constituicao", "Constituição"),
         ("orientacao", "Orientação"), ("norma operacional", "Norma Operacional"), ("norma de execucao", "Norma de Execução")]
# O nome completo ("Orientação Jurídica-Normativa") diz mais do que o tipo: estes ficam com o título da fonte.
TITULO_DA_FONTE = ("Outros atos", "Orientação", "Norma Operacional", "Norma de Execução")


def tipo_de(titulo):
    base = normalizar(titulo).strip()
    return next((nome for inicio, nome in TIPOS if base.startswith(inicio)), "Outros atos")


def slug(texto):
    return re.sub(r"[^a-z0-9]+", "-", normalizar(texto)).strip("-")


def com_ponto(numero):
    m = re.match(r"(\d+)(.*)", numero)
    return f"{int(m[1]):,}".replace(",", ".") + m[2].upper() if m else numero


def extenso(iso):
    a, m, d = iso.split("-")
    return f"{'1º' if d == '01' else int(d)} de {MESES[int(m) - 1]} de {a}"


def numero_mma(item, titulo):
    """Quando a coluna Nº e o título discordam, vale o número que estiver no link oficial; sem isso, o do título,
    porque a coluna às vezes traz o número de outro ato e perde a letra (1-A)."""
    coluna = numero_limpo(item["numero"])
    # "94-N" só quer dizer portaria normativa: esse N não faz parte do número.
    m = re.search(r"\bn\s*[ºo°.ª]*s?\.?\s*0*(\d+(?:[.,]\d{3})*)\s*-?\s*([A-MO-Z])?(?=[\s,/.]|$)", titulo, re.I)
    if not m:
        return coluna
    numero = re.sub(r"\D", "", m[1])
    if coluna and re.sub(r"-[a-z]$", "", coluna) != numero:
        no_link = re.findall(r"\d+", re.sub(r"[?#].*", "", item["link"]))
        if coluna in no_link and numero not in no_link:
            return coluna
    return numero + (f"-{m[2].lower()}" if m[2] else "")


def numero_do_titulo(titulo):
    m = re.search(r"\bn\s*[ºo°.ª]*s?\.?\s*([\d.]+(?:\s*-\s*[A-Z]\b)?)", titulo, re.I)
    return numero_limpo(m[1].replace(" ", "")) if m else ""


def nova(tipo, orgao, numero, data, titulo, ementa, situacao, link, fonte, esfera="federal", **extra):
    ementa = re.sub(r"\s*-?\s*Data da legisla[çc][ãa]o:.*$", "", ementa or "").strip().strip('"').strip()
    link = re.sub(r"\s+|#:~:.*", "", link) if re.match(r"\s*https?://", link or "") else ""
    if "planalto.gov.br" in link:
        link = re.sub(r"(?<!:)/{2,}", "/", link).replace("http://", "https://")
    ano = extra.pop("ano", None) or (data[:4] if data else "")
    if not ano:
        m = re.search(r"\b(19[3-9]\d|20[0-3]\d)\b", titulo)
        ano = m[1] if m else ""
    return {"tipo": tipo, "orgao": orgao, "numero": numero, "ano": ano, "data": data or "", "titulo": titulo,
            "ementa": ementa, "situacao": situacao, "link": link, "fonte": fonte, "esfera": esfera,
            "temas": [], "admin": False, "relacoes": [], "detalhe": "", "revoga_texto": "", **extra}


# ---------------------------------------------------------------- leitura de cada fonte
def situacao_mma(status):
    s = normalizar(status)
    if s.startswith("vigente"):
        return "vigente"
    if "nao consta" in s:
        return "sem_revogacao"
    if s.startswith("revoga"):
        return "revogada"
    return "encerrada" if s else "nao_informada"


def orgao_mma(item, tipo):
    doc, titulo = normalizar(item["documento"]), item["titulo"]
    if tipo in ("Decreto Legislativo", "Lei", "Lei Complementar"):
        return "Congresso Nacional"
    if tipo in ("Decreto", "Decreto-Lei", "Medida Provisória", "Constituição"):
        return "Presidência da República"
    if "interministerial" in doc or "conjunta" in doc or re.search(r"conjunt|interministerial|interinstitucional", normalizar(titulo)):
        return "Atos conjuntos"
    base = " " + re.sub(r"[/\-,]", " ", normalizar(titulo[:70])) + " "
    for sigla, nome in SIGLAS.items():
        if f" {sigla} " in base and sigla != "mma":
            return nome
    for sigla in ("ibama", "icmbio", "jbrj", "sfb", "conama"):
        if sigla in doc and "outros atos" not in doc:
            return SIGLAS[sigla]
    if "outros atos - ibama" in doc:
        area = item["area"]
        return SIGLAS.get(normalizar(area), "MMA")
    if "colegiados" in doc or doc == "recomendacao":
        return "Outros colegiados"
    if "outros orgaos" in doc:
        return "Outros órgãos"
    return "MMA"


def do_mma():
    for i in ler_json(BRUTOS / "mma.json", {"itens": []})["itens"]:
        titulo = limpar(i["titulo"]).rstrip(".")
        if not titulo:
            continue
        tipo = tipo_de(i["documento"] if tipo_de(titulo) == "Outros atos" else titulo)
        assunto = normalizar(i["assunto"]).upper()
        n = nova(tipo, orgao_mma(i, tipo), numero_mma(i, titulo),
                 data_por_extenso(titulo), titulo, i["ementa"], situacao_mma(i["status"]), i["link"], "MMA",
                 ano=i["ano"] if re.fullmatch(r"\d{4}", i["ano"]) else None)
        n["temas"] = list(dict.fromkeys(t for k, t in ASSUNTOS.items() if k in assunto))
        # O MMA marca como gestão administrativa as orientações jurídicas e normas de execução do IBAMA e do ICMBio,
        # que interpretam a legislação (multas, APP, licenciamento) e interessam a quem estuda.
        n["admin"] = "GESTAO ADMINISTRATIVA" in assunto and not re.match(r"orientacao juridica|norma de execucao", normalizar(titulo))
        n["detalhe"] = i["status"].capitalize() if n["situacao"] == "encerrada" or "TÁCITA" in i["status"] else ""
        n["revoga_texto"] = i["revoga"]
        n["_no_mma"] = True
        yield n


def do_senado():
    nomes = {"LEI": "Lei", "LCP": "Lei Complementar", "DEC": "Decreto", "DEL": "Decreto-Lei",
             "DPL": "Decreto", "DSN": "Decreto", "DLG": "Decreto Legislativo"}
    for i in ler_json(BRUTOS / "senado.json", {"itens": []})["itens"]:
        tipo = nomes[i["tipo"]]
        n = nova(tipo, "Congresso Nacional" if tipo.startswith("Lei") or i["tipo"] in ("DPL", "DLG") else "Presidência da República",
                 numero_limpo(i["numero"]), data_por_extenso(i["data"]), i["titulo"] if i["tipo"] != "DSN" else f"Decreto s/nº, de {extenso(data_por_extenso(i['data']))}", i["ementa"],
                 "revogada" if i["situacao"] == "R" else "sem_revogacao", i["link"], "Senado")
        n["relacoes"] = [(r, None, nome) for r, nome in i["relacoes"]]
        n["_ambiental"] = i["tipo"] == "DSN" or (i["tipo"], n["numero"], i["ano"]) in SEMPRE or materia_ambiental(i["ementa"] + " " + i["apelido"])
        yield n


def do_conama():
    for i in ler_json(BRUTOS / "conama.json", {"itens": []})["itens"]:
        s = normalizar(i["status"])
        conjunta = re.match(r"RESOLUÇÃO CONJUNTA (CNRH/CONAMA)", i["ementa"])
        if re.search(r"\brevogada pel|^revogada\b", s):
            situacao = "revogada"
        elif re.search(r"finalidade cumprida|perdeu o objeto|sem efeito|inconstitucional", s):
            situacao = "encerrada"
        else:
            situacao = "vigente" if re.match(r"vigente|repristinada", s) else "sem_revogacao"
        numero, titulo = numero_limpo(i["numero"]), f"{i['tipo']} CONAMA nº {com_ponto(numero_limpo(i['numero']))}, de {i['ano']}"
        data = data_por_extenso((re.search(r"Data da legisla[çc][ãa]o:\s*([\d/]+)", i["ementa"]) or ["", ""])[1])
        ementa = i["ementa"]
        if conjunta:
            data = data_por_extenso(ementa.lower())
            titulo, ementa = f"Resolução Conjunta CNRH/CONAMA nº {numero}, de {i['ano']}", re.sub(r"^.*?\d{4}\s*-\s*", "", ementa)
        n = nova(tipo_de(i["tipo"]), "Atos conjuntos" if conjunta else "CONAMA", numero, data, titulo, ementa,
                 situacao, i["link"], "CONAMA", ano=i["ano"])
        n["detalhe"] = i["status"][:400]
        n["revoga_texto"] = " ".join(re.findall(r"\bRevoga (?:as?|os?) .*?(?=;|\.\s*[A-Z]|$)", i["status"]))
        m = re.search(r"[Rr]evogada pelas? ([^.;]+)", i["status"])
        n["_revogada_por"] = m[1] if m else ""
        m = re.search(r"[Aa]lterada pelas? ([^.;]+)", i["status"])
        n["_alterada_por"] = m[1] if m else ""
        yield n


def do_cnrh():
    for i in ler_json(BRUTOS / "cnrh.json", {"itens": []})["itens"]:
        texto = i["texto"]
        do_arquivo = re.search(r"resolucao_0*(\d+)", i["arquivo"])
        cabecalhos = list(re.finditer(
            r"RESOLU[ÇC][ÃA]O\s+(?:CNRH\s+)?N\s*[ºo°O.]*\s*([\d.]+)\s*,?\s*DE\s+(\d{1,2}\s*[ºo°]?\s+(?:DE\s+)?\w+\s+(?:DE\s+)?\d{4})",
            texto.replace("DEZEMBO", "DEZEMBRO"), re.I))
        numero = numero_limpo(do_arquivo[1]) if do_arquivo else (numero_limpo(cabecalhos[0][1]) if cabecalhos else "")
        if not numero:
            continue
        # O texto cita outras resoluções; vale o último cabeçalho com o número do próprio arquivo.
        proprios = [c for c in cabecalhos if numero_limpo(c[1]) == numero and c.start() < 900]
        m = proprios[-1] if proprios else None
        data = data_por_extenso(m[2]) if m else None
        ementa = ""
        if m:
            resto = re.sub(r"^\s*(\([^)]*\)\s*|\*+\s*|Publicad[ao][^.]*?\d{4}\)?\s*)+", "", texto[m.end():])
            fim = re.search(r"\b[OA]S? (?:CONSELHO NACIONAL|PRESIDENTE|MINISTR|SECRET)|\bO Conselho Nacional de Recursos H", resto)
            ementa = resto[:fim.start()].strip(" .-") if fim else ""
            if not 15 < len(ementa) < 900 or "http" in ementa:
                artigo = re.search(r"Art\.? 1\s*[ºo°]\s*.{20,260}", resto)
                ementa = f"Sem ementa na fonte. Início do texto: {artigo[0].strip()}…" if artigo else ""
            elif ementa[-1] not in ".;":
                ementa += "."
        if not ementa:
            assunto = re.sub(r"resolucao_?\s*0*\d+|\.pdf|_|--", " ", i["arquivo"]).strip()
            ementa = f"Ementa não extraída do PDF. Nome do arquivo na fonte: {' '.join(assunto.split())}." if assunto else ""
        n = nova("Resolução", "CNRH", numero, data, f"Resolução CNRH nº {numero}", ementa, "nao_informada",
                 i["link"], "CNRH")
        if re.search(r"\bREVOGADA PEL", texto):
            n["situacao"] = "revogada"
            n["_revogada_por"] = re.search(r"REVOGADA PEL.(.{0,80})", texto)[1]
        yield n


def do_ana():
    for i in ler_json(BRUTOS / "ana.json", {"itens": []})["itens"]:
        t, base = i["titulo"], normalizar(i["resto"])
        m = re.match(r"\s*(?:Resolu\w+|Portaria|Instru\w+(?: normativa)?)\s+(?:conjunta\s+)?(.*?)\s*N", t, re.I)
        conjunta = "conjunta" in normalizar(t) or (m and "/" in m[1])
        n = nova(tipo_de(t), "Atos conjuntos" if conjunta else "ANA", numero_do_titulo(t), data_por_extenso(t), t,
                 i["ementa"], "revogada" if re.match(r"\W*revogad[ao] pel", base) else "sem_revogacao", i["link"], "ANA")
        if n["situacao"] == "revogada":
            m = re.match(r"\W*revogad[ao] pel[ao]s? (.{0,160}?\b(?:19|20)\d{2}\b)\W*", i["resto"], re.I)
            n["_revogada_por"] = m[1] if m else ""
            n["ementa"] = re.sub(r"^\W*revogad[ao] pel[ao]s? .{0,160}?\b(?:19|20)\d{2}\b[).\s]*", "", n["ementa"], flags=re.I)
        yield n


def do_anm():
    for i in ler_json(BRUTOS / "anm.json", {"itens": []})["itens"]:
        t = i["titulo"]
        orgao = "Atos conjuntos" if "CONJUNTA" in t else "ANM"
        n = nova(tipo_de(t), orgao, numero_do_titulo(t), data_por_extenso(t), t, i["ementa"],
                 "revogada" if i["situacao"] == "revogado" else "vigente", i["link"], "ANM")
        n["temas"] = ["mineracao"]
        m = re.search(r"[Rr]evogad[ao] pel[ao] (.*)", i["nota"])
        n["_revogada_por"] = m[1] if m else ""
        yield n


def do_anvisa():
    for i in ler_json(BRUTOS / "anvisa.json", {"itens": []})["itens"]:
        t = re.sub(r"^Resolução da Diretoria Colegiada - RDC", "Resolução RDC Anvisa", i["titulo"])
        t = re.sub(r"^Instrução Normativa - IN\b", "Instrução Normativa Anvisa", t)
        conjunta = "conjunta" in normalizar(t)
        yield nova(tipo_de(t), "Atos conjuntos" if conjunta else "Anvisa", numero_do_titulo(t), data_por_extenso(t), t,
                   i["ementa"], "vigente", i["link"], "Anvisa")


def do_tocantins():
    for i in ler_json(BRUTOS / "tocantins.json", {"itens": []})["itens"]:
        if not materia_ambiental(i["ementa"]):
            continue
        numero, ano = numero_do_titulo(i["titulo"]), re.search(r"de (\d{4})", i["titulo"])[1]
        # O site marca algumas leis complementares como ordinárias; a numeração baixa em anos recentes as denuncia.
        complementar = "complementar" in i["titulo"] or (int(numero) < 1000 and ano > "2000")
        tipo = "Lei Complementar" if complementar else "Lei"
        data = i["data"] if i["data"][:4] == ano else ""
        ementa, _, nota = i["ementa"].partition("*")
        n = nova(tipo, "Assembleia Legislativa do Tocantins", numero, data, f"{tipo} Estadual nº {com_ponto(numero)}, de {ano}", ementa.strip(),
                 "revogada" if re.search(r"^\W*revogada pel", normalizar(nota)) else "nao_informada", i["link"],
                 "Assembleia do Tocantins", esfera="estadual", ano=ano)
        n["detalhe"] = nota.strip()
        n["_revogada_por"] = re.sub(r"^\W*Revogada pel[ao]\s*", "", nota) if n["situacao"] == "revogada" else ""
        yield n


TIPO_TO = r"(?:lei complementar|lei|decreto|medida provis[óo]ria|resolu[çc][ãa]o|recomenda[çc][ãa]o|mo[çc][ãa]o|instru[çc][ãa]o normativa|portaria|in\b)"
CABECALHO_TO = re.compile(rf"^(?P<tipo>{TIPO_TO})(?P<meio>[^\d]*?)(?:\bN\s*[º°o]?\.?)?\s*(?P<numero>\d{{1,3}}(?:\.\d{{3}})+(?!\d)|\d+)(?:(?:\s*[._/–-]\s*|\s+)(?P<ano>(?:19|20)\d\d)\b(?!/))?"
                          r"(?:,?\s*de\s*(?P<data>\d\d[/ ]\d\d[/ ]\d{4}|\d{1,2}º? de [a-zç]+ de \d{4}|\d{4}))?", re.I)
# Situação que a Semarh anota no fim da ementa, muitas vezes sem espaço: "…providências.Revogada pela Resolução…".
NOTA_TO = re.compile(r"(?<=[\w.)\"”])\s*(?=(?:Revogad[ao]|Revogou|Consolidad[ao]|Alterad[ao]|Foi Alterad[ao]|Republicad[ao]|Revogadou|(?:Par[áa]grafo|O inciso|O item|Item|Art\.?|§)[^.;]{0,70}\b(?:revogad|alterad))[ao]?\b)")
INTERNO_TO = re.compile(  # nomeações, calendários, contas dos fundos e rotinas dos órgãos
    r"composicao (d[aeo]s? (camara|camera|conselho|comissao|ctp)|\(|do conselho)|(bienio|mandato) |^nomea|^designa|designar|designacao de servidores|"
    r"calendario de reuni|recadastramento|homologacao d[aeo]s? (cadastr|entidade|eleicao|edital)|substituicao d[aeo]|"
    r"regimento de uniformes|escala de trabalho|identidades? funciona|identidade visual|logomarca|metas individuais|\badaa\b|indicacao e atribuicoes|"
    r"patrimonio mobiliario|ponto focal|servicos continuos|plano plurianual 2024|retifica (a )?portaria|reunioes virtuais|assuntos disciplinares|"
    r"doacao de bens|unidade tecnica executiva|grupo tecnico para|escritorios regionais|comissao eleitoral|comissao para acompanhar|cria o conselho tecnico|"
    r"^conselho (consultivo|deliberativo|gestor) d|(instalacao d|sobre )o conselho consultivo|grupo de trabalho para atualizacao|regimento interno do conselho d|aplauso|"
    r"mocao de reconhecimento|nomes dos servidores|madeira apreendida|suspensao de \(30 dias\)|estrutura organizacional|celebracao, acompanhamento e execucao de convenios|"
    r"concessao, aplicacao e comprovacao|secad/ ?sefaz|grupo de assessoria tecnica|prestacao de contas|percentual de desembolso|gastos (realizados|do progestao)|(avaliacao|alcance|quadros?|aprovacao) das? metas|quadros de metas|"
    r"^referendar|plano plurianual do programa|plano de aplicacao|"
    r"homologar as? resoluc|camara tecnica temporaria|instituir a camara tecnica")


def do_estado():
    """Legislação reunida pela Semarh (com as resoluções do COEMA e do CERH) e atos do Naturatins."""
    itens = [x for f in ("semarh", "naturatins") for x in ler_json(BRUTOS / f"{f}.json", {"itens": []})["itens"]]
    todos = " ".join(x["texto"] for x in itens)
    for i in itens:
        texto = re.sub(r"\s*\.(pdf|docx?)$", "", limpar(i["texto"]), flags=re.I).replace("_", " ")
        texto = re.sub(r"^NATURATINS\s*[-–]?\s*(?=INSTRU|PORTARIA)", "", re.sub(r"\s+", " ", texto), flags=re.I)
        if "GASEC" in texto:  # ato do Gabinete do Governador sobre o retorno ao trabalho presencial
            continue
        m = CABECALHO_TO.match(texto)
        if not m and not re.match(TIPO_TO, texto, re.I):
            print(f"::warning::Item do governo do Tocantins não reconhecido: {texto[:120]}")
            continue
        tipo = tipo_de("Instrução" if re.match(r"in\b", texto, re.I) else texto)
        numero = numero_limpo(m["numero"]) if m else ""
        data = data_por_extenso((m and m["data"] or "").replace(" ", "/") if m and re.match(r"\d\d[ /]", m["data"] or "") else (m and m["data"] or "")) or ""
        try:
            data and date.fromisoformat(data)
        except ValueError:  # a fonte tem um "31/04"
            data = ""
        pasta = re.findall(r"(?:19|20)\d\d", i["pagina"].split("/")[-2])
        ano = data[:4] or (m and (m["ano"] or re.search(r"\d{4}$", m["data"] or "") and m["data"][-4:])) or (pasta[0] if len(pasta) == 1 else "")
        if not ano and numero and tipo in ("Lei", "Lei Complementar", "Decreto"):  # outro ato costuma citar a data completa
            citada = re.search(rf"{com_ponto(numero)}, de (\d{{1,2}} de [a-zç]+ de (\d{{4}}))", todos)
            data, ano = (data_por_extenso(citada[1]) or "", citada[2]) if citada else (data, ano)
        resto = texto[m.end():] if m else re.sub(rf"^{TIPO_TO}\s*", "", texto, flags=re.I)
        # Texto repetido dentro do próprio link.
        inicio = texto[:m.end("numero")] if m else texto
        if texto.find(inicio, 18) > 0:
            resto = texto[m.end():texto.find(inicio, 18)]
        resto = re.sub(r"^[\s,.;–-]*(?:SGD\s*(?:n[º°]\s*)?[\d/]+)?[\s,.;–-]*(?:DOE\s*(?:n\s*[º°o]\s*)?[\d.]*\d)?[\s,.;:–-]*", "", resto, flags=re.I)
        resto = re.sub(r"^\(?referente ao Processo sob o SGD n[º°] [\d/]+,\s*", "", resto, flags=re.I)
        # "Portaria Piracema nº 215/2024": o assunto vem antes do número.
        antes = re.sub(r"\b(naturatins|nat|conjunta|coema|cerh|to|sgd|e|adetuc|cge|sefaz|seplan)\b|[/–-]", " ", m["meio"], flags=re.I).strip() if m else ""
        revogada = re.match(r"\(REVOGADA\s*(?:PELA\s*([^)]*))?\)\s*[-–]?\s*", resto)
        if revogada:
            resto = resto[revogada.end():]
        resto = re.sub(r"^\(?(Republica\w*)( para correção)?\)?\s*[-–]?\s*|^que\s+", "", resto, flags=re.I).strip(" –-\"")
        partes = NOTA_TO.split(resto, maxsplit=1)
        nota = partes[1].strip() if len(partes) > 1 and len(partes[0]) > 12 else ""
        ementa = sem_caixa_alta(partes[0] if nota else resto).strip(" –-;")
        ementa = re.sub(r"(?<=[\w)]\.)\"?(?=[A-ZÀ-Ú][a-zà-ú]{2}|§)", " ", ementa).lstrip(" .")
        so_nome = CABECALHO_TO.match(ementa)
        if so_nome and len(ementa) - so_nome.end() < 5:  # a fonte só repetiu o nome do ato
            data, ementa = data or data_por_extenso(ementa) or "", ""
        ementa = limpar(f"{antes} {ementa}") if antes else ementa
        ementa = ementa[:1].upper() + ementa[1:]
        orgao = {"Lei": "Assembleia Legislativa do Tocantins", "Lei Complementar": "Assembleia Legislativa do Tocantins",
                 "Decreto": "Governo do Tocantins", "Medida Provisória": "Governo do Tocantins"}.get(tipo, i["orgao"])
        if not ano and any(c["tipo"] == tipo and c["orgao"] == orgao and c["numero"] == numero for c in ler_json(CURADORIA / "outras.json")["itens"]):
            continue  # o Naturatins não informa o ano; a ficha feita à mão informa
        nome = f"{tipo} Estadual" if orgao in ("Assembleia Legislativa do Tocantins", "Governo do Tocantins") else f"{tipo} {orgao}"
        conjunta = bool(m and re.search("conjunta", m["meio"], re.I))
        if conjunta:  # numeração própria, separada da numeração dos atos só do órgão
            nome = f"{tipo} Conjunta {orgao}"
        titulo = nome + (f" nº {com_ponto(numero)}" if numero else "") + (f", de {ano}" if ano else "")
        revogacao = re.findall(r"(?:^|[;.]\s*)Revogad[ao] pel[ao] (.+?)(?=;|$)", nota)
        n = nova(tipo, orgao, numero, data, titulo, ementa, "revogada" if revogada or revogacao else "nao_informada", i["link"],
                 "Semarh" if i["orgao"] != "Naturatins" else "Naturatins", esfera="estadual", ano=ano)
        n["_revogada_por"] = sem_caixa_alta((revogada[1] or "").split(" no Di")[0]) if revogada else (revogacao[-1] if revogacao else "")
        n["detalhe"] = nota if not revogacao or len(revogacao[0]) < len(nota) - 16 else ""
        n["revoga_texto"] = "; ".join(p for p in re.split(r";\s*", nota) if re.match(r"Revog(ou|adou)\b", p))
        if conjunta:
            n["_id"] = f"to-{slug(orgao)}-{slug(tipo)}-conjunta-{numero}-{ano}"
        n["admin"] = tipo not in ("Lei", "Lei Complementar", "Decreto", "Medida Provisória") and bool(INTERNO_TO.search(normalizar(ementa)))
        yield n


def da_curadoria():
    for i in ler_json(CURADORIA / "outras.json")["itens"]:
        data = i["data"]
        n = nova(i["tipo"], i["orgao"], i["numero"], "" if i.get("so_ano") else data, i["titulo"], i["ementa"],
                 i.get("situacao", "nao_informada"), i["link"], "Curadoria", esfera=i["esfera"], ano=data[:4])
        n.update(temas=i["temas"], detalhe=i.get("nota", ""), descricao=bool(i.get("descricao")),
                 _revogada_por=i.get("revogada_por", ""), _id=i.get("id", ""), _titulo_fixo=True)
        yield n


# ---------------------------------------------------------------- junção
def chave(n):
    if not n["numero"]:
        return ("sn", n["orgao"], n["tipo"], n["data"], slug(n["ementa"])[:60] or slug(n["titulo"]))
    orgao = n["orgao"] if n["orgao"] not in ("Atos conjuntos", "Outros colegiados", "Outros órgãos", "MMA") else slug(re.split(r"\s+n\s*[ºo°.ª]", n["titulo"], flags=re.I)[0])
    # A letra (1-A) fica fora da chave: juntar() compara as ementas para saber se é outro ato ou o mesmo republicado.
    return (n["esfera"], orgao, n["tipo"], re.sub(r"-[a-z]$", "", n["numero"]), n["ano"], n["esfera"] == "estadual" and "Conjunta" in n["titulo"])


PESO = {"revogada": 4, "encerrada": 3, "vigente": 2, "sem_revogacao": 1, "nao_informada": 0}


VAZIAS = {"para", "pela", "pelo", "como", "outras", "providencias", "sobre", "dispoe", "portaria", "resolucao", "instrucao", "normativa",
          "publicada", "diario", "oficial", "uniao", "processo", "nacional", "institui", "aprova", "ibama", "icmbio"}


def outro_ato(a, b):
    """Mesmo número e mesma data, mas assuntos diferentes. Retificações e ementas vazias contam como o mesmo ato."""
    if a["numero"] == b["numero"] and not a["fonte"] == b["fonte"] == "MMA":
        return False
    if a["numero"] != b["numero"] and "-" in a["numero"] and "-" in b["numero"]:  # 59-B e 59-C
        return True
    # Sem ementa, a norma que revogou cada um mostra se são atos diferentes.
    revogadoras = [re.match(r"revogad[ao] p\w+ (.+)", normalizar(n["ementa"])) for n in (a, b)]
    if all(revogadoras):
        return revogadoras[0][1] != revogadoras[1][1]
    palavras = []
    for n in (a, b):
        # Uma norma que só menciona a própria retificação, depois da ementa, continua sendo a norma.
        ementa = normalizar(n["ementa"])
        texto = normalizar(n["titulo"]) + " " + (ementa if re.match(r"\W*(n[ao]s? |os? |r ?e ?t|onde )", ementa) else ementa[:60])
        if re.search(r"retifica|onde se le|leia-se|\br ?e ?t ?i ?f ?i ?c|anexos.{0,40}foram publicados", texto):
            return False
        palavras.append({p[:6] for p in re.findall(r"[a-z]{4,}", normalizar(n["ementa"])) if p not in VAZIAS})
    return min(map(len, palavras)) >= 2 and len(palavras[0] & palavras[1]) < 0.4 * min(map(len, palavras))


def juntar(fontes):
    grupos = defaultdict(list)
    for n in fontes:
        for igual in grupos[chave(n)]:
            if outro_ato(igual, n):
                continue
            if not (igual["data"] and n["data"] and igual["data"][5:] != n["data"][5:]) or n["esfera"] == "estadual" or n["orgao"] in ("Congresso Nacional", "CONAMA", "Presidência da República"):
                break
        else:
            grupos[chave(n)].append(n)
            continue
        # Mesma norma em duas fontes: completa os vazios e fica com a situação mais informativa.
        if PESO[n["situacao"]] > PESO[igual["situacao"]]:
            igual["situacao"] = n["situacao"]
            igual["detalhe"] = n["detalhe"] or igual["detalhe"]
        if not igual["ementa"]:
            igual["descricao"] = n.get("descricao")
        for campo in ("data", "ementa", "link", "revoga_texto", "_revogada_por", "_alterada_por", "_no_mma", "_ambiental", "detalhe"):
            if not igual.get(campo) and n.get(campo):
                igual[campo] = n[campo]
        # Para estudar, o texto compilado do Planalto é melhor que a ficha de publicação.
        if "planalto.gov.br" in n["link"] and "orig" not in n["link"] and "planalto.gov.br" not in igual["link"]:
            igual["link"] = n["link"]
        igual["relacoes"] = igual["relacoes"] + n["relacoes"]
        igual["temas"] = list(dict.fromkeys(igual["temas"] + n["temas"]))
        igual["admin"] = igual["admin"] or n["admin"]
        if n["fonte"] not in igual["fonte"]:
            igual["fonte"] += f" e {n['fonte']}"
    return [n for lista in grupos.values() for n in lista]


def titular(n):
    """Padroniza o título das normas que têm número e data."""
    if n.get("_titulo_fixo"):
        return n["titulo"]
    if n["numero"] and n["data"] and n["orgao"] not in ("Atos conjuntos", "Outros colegiados", "Outros órgãos", "Anvisa", "MMA"):
        sem_sigla = n["orgao"] in ("Congresso Nacional", "Presidência da República", "Assembleia Legislativa do Tocantins", "Governo do Tocantins")
        nome = f"{n['tipo']} Estadual" if n["orgao"].endswith(" do Tocantins") else n["tipo"]
        if n["tipo"] not in TITULO_DA_FONTE:
            sigla = "DNPM" if n["orgao"] == "ANM" and n["data"] < "2018-12-05" else n["orgao"]
            return f"{nome}{'' if sem_sigla else ' ' + sigla} nº {com_ponto(n['numero'])}, de {extenso(n['data'])}"
    titulo = n["titulo"]
    letras = [c for c in titulo if c.isalpha()]
    if letras and sum(c.isupper() for c in letras) > 0.7 * len(letras) and n["data"] and n["numero"]:
        prefixo = re.split(r"\s+N\s*[º°oO.]", titulo)[0]
        for alto, baixo in (("RESOLUÇÃO", "Resolução"), ("CONJUNTA", "Conjunta"), ("PORTARIA", "Portaria"),
                            ("INSTRUÇÃO", "Instrução"), ("NORMATIVA", "Normativa"), ("INTERMINISTERIAL", "Interministerial"), ("CIRCULAR", "Circular")):
            prefixo = prefixo.replace(alto, baixo)
        return f"{prefixo} nº {com_ponto(n['numero'])}, de {extenso(n['data'])}"
    return re.sub(r"(\d{2}/\d{2}/\d{4})$", lambda m: extenso(data_por_extenso(m[1])), titulo)


def identificar(normas):
    usados = Counter()
    for n in sorted(normas, key=lambda x: (x["data"] or x["ano"], x["titulo"])):
        if n.get("_id"):
            base = n["_id"]
        else:
            prefixo = {"Congresso Nacional": "", "Presidência da República": "", "Assembleia Legislativa do Tocantins": "to-",
                       "Governo do Tocantins": "to-", "COEMA/TO": "to-coema-", "CERH/TO": "to-cerh-", "Naturatins": "to-naturatins-",
                       "Prefeitura de Palmas": "palmas-"}.get(n["orgao"], slug(n["orgao"]) + "-")
            if n["numero"]:
                meio = slug(re.split(r"\s+n\s*[ºo°.ª]", n["titulo"], flags=re.I)[0]) if n["orgao"] in ("Atos conjuntos", "Outros colegiados", "Outros órgãos") else slug(n["tipo"])
                base = f"{prefixo}{meio}-{slug(n['numero'])}-{n['ano']}"
            else:
                marca = zlib.crc32((n["titulo"] + n["ementa"]).encode()) % 100000
                base = f"{prefixo}{slug(n['tipo'])}-sn-{n['data'] or n['ano']}-{marca}"
        if usados[base]:
            base_nova = f"{base}-{n['data'][5:]}" if n["data"] and not usados[f"{base}-{n['data'][5:]}"] else f"{base}-{usados[base] + 1}"
            usados[base] += 1
            base = base_nova
        usados[base] += 1
        n["id"] = base


# ---------------------------------------------------------------- relações entre normas
NOME_TIPO = (r"(?P<tipo>Lei Complementar|Lei|Decreto-Lei|Decreto Legislativo|Decreto|Medida Provisória|Instruç(?:ão|ões) Normativas?|"
             r"Portarias?|Resoluç(?:ão|ões)|Deliberaç(?:ão|ões)|Leis|Decretos|IN\b)")
MES = "janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro"
REFERENCIA = re.compile(
    NOME_TIPO + r"(?P<orgao>[^,;:\d]{0,45}?)(?=\s*(?:\bn\s*[ºo°.s]|\d))|"
    r"(?:(?P<marca>\bn\s*[ºo°.]*\s*s?[ºo°.]*\s*)|(?<=\s)|(?<=^))(?P<numero>\d{1,3}(?:\.\d{3})+|\d{1,6})(?P<letra>-[A-Z]\b)?"
    r"(?:\s*[/–-]\s*(?P<ano1>(?:19|20)\d{2})\b|"
    r"\s*,?\s*de\s*(?P<data>(?:\d{1,2}[ºo°]?\s*(?:de\s+)?(?:" + MES + r")\s+(?:de\s+)?|\d{1,2}/\d{1,2}/)?(?P<ano2>(?:19|20)\d{2})\b))", re.I)
# Palavras que podem ficar entre "revoga" e o nome da norma sem indicar revogação parcial.
INTEIRA = re.compile(r"^[\s:,;.()–\-]*((as?|os?|e|se|ficam?|sao|expressamente|integralmente|seguintes|portarias|resolucoes|instrucoes normativas|atos?|normativos?|normas?|"
                     r"disposicoes em contrario|especialmente|do ministerio do meio ambiente|do ibama|do icmbio|em especial|"
                     r"[ivx]+|\d+)\b[\s:,;.()–\-]*)*$")
PARTE = re.compile(r"\b(arts?|artigos?|incisos?|anexos?|paragrafos?|itens|item|alineas?|dispositivos?)\b|§")
VERBO = re.compile(r"\b(revoga\w*|altera\w*|modifica\w*|acresc\w*|acrescenta\w*|d[áa] nova redaç[ãa]o|regulamenta\w*|prorroga\w*)\b", re.I)
ORIGEM = {"revog": "revoga", "alter": "altera", "modif": "altera", "acres": "altera", "da no": "altera", "regul": "regulamenta", "prorr": "altera"}


def referencias(texto):
    """Lista as normas citadas: (tipo, texto do órgão, número, ano, é parcial?, data completa)."""
    tipo = orgao = None
    fim, parcial, lista_parcial, ignorar, achadas = 0, False, False, False, []
    for m in REFERENCIA.finditer(texto):
        entre = normalizar(texto[fim:m.start()])
        if m["tipo"]:
            pedacos = re.split(r"revog\w*", re.sub(r"(revogacao) d([ao]s?)\b", r"\1 \2", entre))
            if len(pedacos) > 1:  # logo depois do verbo: só artigos e enumeração indicam a norma inteira
                parcial = not INTEIRA.match(pedacos[-1])
                lista_parcial = parcial and bool(re.search(r":\s*([ivx]+\s*[-–])?\s*(as?|os?)?\s*$", pedacos[-1]))
            else:
                parcial = lista_parcial or bool(PARTE.search(entre))
            ignorar = bool(re.search(r"(alterad|modificad|prorrogad|instituid|criad|conferid|dada|de que trata|nos termos|conforme|por forca|descumprimento|cumprimento|com base)[^;]*$|\bpel[ao]s?\s*$", entre))
            base = normalizar(m["tipo"])
            tipo = ("Instrução Normativa" if base.startswith("in") else "Lei" if base == "leis" else
                    "Lei Complementar" if "complementar" in base else tipo_de(m["tipo"]))
            orgao = m["orgao"]
        elif tipo and not ignorar:
            publicacao = re.search(r"oficial|boletim|d\.?\s*o\.?\s*u|edicao|secao|pagina|processo", entre)
            colado = re.match(r"^[\s,;e]*((as?|os?)\s+)?$", entre)
            if publicacao or not (m["marca"] or colado):
                fim = m.end()
                continue
            ano = m["ano1"] or m["ano2"]
            completa = data_por_extenso(m["data"]) if m["data"] and len(m["data"]) > 4 else None
            achadas.append((tipo, normalizar(orgao or ""), numero_limpo(m["numero"] + (m["letra"] or "")), ano, parcial, completa))
        fim = m.end()
    return achadas


def frases(ementa):
    """Divide a ementa por verbo: 'altera a Lei X e revoga a Lei Y' vira dois trechos."""
    marcas = list(VERBO.finditer(ementa))
    for n, m in enumerate(marcas):
        antes = normalizar(ementa[max(0, m.start() - 14):m.start()])
        trecho = ementa[m.start():marcas[n + 1].start() if n + 1 < len(marcas) else len(ementa)]
        if re.search(r"\b(que|qual|quais)\s+(se\s+)?$", antes) or re.match(r"(altera[çd]|revoga[çd]|regulamenta[çd]|prorroga[çd]|modifica[çd])", normalizar(m[0])):
            continue
        # O que vem depois de "que dispõe sobre..." descreve a outra norma.
        trecho = re.split(r",?\s+que\s+(?!revoga|altera)", trecho)[0]
        yield ORIGEM[normalizar(m[0])[:5]], trecho


def relacionar(normas):
    indice, por_id = defaultdict(list), {}
    for n in normas:
        indice[(n["tipo"], n["numero"], n["ano"])].append(n)
        por_id[n["id"]] = n

    def achar(ref, origem):
        tipo, orgao, numero, ano, _, data = ref
        orgao = orgao.replace("instituto chico mendes", "icmbio")
        lista = [x for x in indice.get((tipo, numero, ano), []) if x is not origem]
        # Números se repetem no mesmo ano; a data citada precisa ser a mesma (tolerância de poucos dias).
        if data:
            lista = [x for x in lista if not x["data"] or (x["data"][:7] == data[:7] and abs(int(x["data"][8:]) - int(data[8:])) <= 5)]
        if tipo in ("Lei", "Lei Complementar", "Decreto", "Decreto Legislativo", "Decreto-Lei", "Medida Provisória"):
            lista = [x for x in lista if x["esfera"] == origem["esfera"]] or (
                [x for x in lista if x["esfera"] == "federal"] if origem["esfera"] == "federal" else [])
        else:
            citado = [x for x in lista if normalizar(x["orgao"]).split("/")[0] in orgao and x["orgao"] != "Atos conjuntos"] if orgao.strip() else []
            lista = citado or ([x for x in lista if x["orgao"] == origem["orgao"]] if not re.search(r"[a-z]{3}", orgao.replace("conjunta", "").replace("normativa", "")) else [])
        return lista[0] if len(lista) == 1 else None

    ligacoes = {}  # (origem, destino) -> (relação, declarada pela fonte?)

    def ligar(origem, relacao, destino, declarada):
        if origem is destino or (origem["ano"] and destino["ano"] and origem["ano"] < destino["ano"]):
            return
        atual = ligacoes.get((origem["id"], destino["id"]))
        forca = {"revoga": 3, "revoga em parte": 2, "altera": 1, "regulamenta": 0}
        if not atual or forca[relacao] > forca[atual[0]]:
            ligacoes[(origem["id"], destino["id"])] = (relacao, declarada)

    for n in normas:
        for texto, padrao in ((n["revoga_texto"], "revoga"), (n["ementa"], None)):
            trechos = [(padrao, texto)] if padrao else list(frases(texto))
            for relacao, trecho in trechos:
                for ref in referencias(trecho):
                    alvo = achar(ref, n)
                    if alvo:
                        ligar(n, "revoga em parte" if relacao == "revoga" and ref[4] else relacao, alvo, False)
        soltas = []
        for campo, relacao in (("_revogada_por", "revoga"), ("_alterada_por", "altera")):
            texto = n.get(campo) or ""
            for ref in referencias(("Resolução " if re.match(r"\s*n[ºo°s]", texto) or not re.search(NOME_TIPO, texto, re.I) else "") + texto):
                autor = achar(ref, n)
                if autor:
                    ligar(autor, relacao, n, True)
            if texto and campo == "_revogada_por" and not any(d == n["id"] and r[0] == "revoga" for (o, d), r in ligacoes.items() if d == n["id"]):
                soltas.append(("revogada por", None, limpar(texto).strip(" .")[:160]))
        for relacao, _, nome in n["relacoes"]:  # vínculos publicados pelo Senado
            ref = next(iter(referencias(nome)), None)
            autor = achar(ref, n) if ref else None
            r = {"revogada_por": "revoga", "revogada_parcialmente_por": "revoga em parte", "alterada_por": "altera",
                 "regulamentada_por": "regulamenta"}[relacao]
            if autor:
                ligar(autor, r, n, True)
            else:
                data = data_por_extenso(nome)
                nome = re.sub(r" de \d{2}/\d{2}/\d{4}$", f", de {extenso(data)}", nome) if data else nome
                soltas.append(({"revoga": "revogada por", "revoga em parte": "revogada em parte por", "altera": "alterada por",
                                "regulamenta": "regulamentada por"}[r], None, nome))
        n["relacoes"] = list(dict.fromkeys(soltas))

    inversa = {"revoga": "revogada por", "revoga em parte": "revogada em parte por", "altera": "alterada por",
               "regulamenta": "regulamentada por"}
    ajustadas = 0
    for (o, d), (relacao, declarada) in ligacoes.items():
        origem, destino = por_id[o], por_id[d]
        origem["relacoes"].append((relacao, d, destino["titulo"]))
        destino["relacoes"].append((inversa[relacao], o, origem["titulo"]))
        if relacao == "revoga" and destino["situacao"] in ("vigente", "sem_revogacao", "nao_informada") \
                and (origem["situacao"] in ("vigente", "sem_revogacao") or origem["esfera"] == "estadual") and "epristinad" not in destino["detalhe"] + destino["ementa"]:
            destino["situacao"] = "revogada"
            destino["inferida"] = not declarada
            destino["detalhe"] = f"Situação identificada pelo a-Cervo a partir do texto da norma que a revogou: {origem['titulo']}."
            ajustadas += 1
    ordem = list(inversa) + list(inversa.values())
    for n in normas:
        n["relacoes"].sort(key=lambda r: (ordem.index(r[0]), r[2]))
    return len(ligacoes), ajustadas


# ---------------------------------------------------------------- classificação e gravação
def classificar(n):
    texto = normalizar(n["ementa"] + " " + (n["titulo"] if n["orgao"] == "Outros colegiados" else ""))
    texto = texto.replace("do conselho nacional do meio ambiente", "")
    temas = list(n["temas"])
    if n["fonte"] != "Curadoria":
        achados = sorted(((m.start(), t) for t, r in PALAVRAS.items() if (m := r.search(texto))))
        temas += [t for _, t in achados if t not in temas]
        if n["orgao"] in ("CNRH", "ANA") and "agua" not in temas:
            temas.insert(0, "agua")
        if n["orgao"] == "CGen" and "genetico" not in temas:
            temas.insert(0, "genetico")
        n["admin"] = n["admin"] or bool(n["fonte"].split(" e ")[0] not in ("Semarh", "Naturatins") and ADMINISTRATIVO.search(texto)) or bool(
            re.match(r"(despacho|oficio|ordem de servico|norma operacional|orientacao sobre|edital|extrato da ata|plano (anual|de desenv))", normalizar(n["titulo"])))
        # As leis que criaram os órgãos ambientais são matéria de estudo, embora o MMA as trate como gestão administrativa.
        if n.get("tipo") in ("Lei", "Decreto-Lei") and CRIA_ORGAO.search(normalizar(n["ementa"])):
            n["admin"] = False
    n["temas"] = temas[:3] or ["outros"]


COLUNAS = ["id", "titulo", "ementa", "tipo", "orgao", "esfera", "numero", "data", "situacao", "temas", "link",
           "relacoes", "detalhe", "fonte", "marcas"]


def linha(n):
    marcas = ("d" if n.get("descricao") else "") + ("i" if n.get("inferida") else "") + n.get("natureza", "")  # "u": criou uma unidade de conservação; "e": publicou uma lista de espécies
    return [n["id"], n["titulo"], n["ementa"], n["tipo"], n["orgao"], n["esfera"], com_ponto(n["numero"]),
            n["data"] or n["ano"], SITUACOES.index(n["situacao"]), n["temas"], n["link"],
            [[r, i or "", "" if i else t] for r, i, t in n["relacoes"]], n["detalhe"], n["fonte"], marcas]


# ---------------------------------------------------------------- projetos de lei
# Fases em linguagem simples; a situação oficial também aparece no site.
FASES = ["inicio", "comissao", "votacao", "junto", "outra_casa", "sancao", "sem_fase"]
CASAS = {"projetos_camara": "camara", "projetos_senado": "senado", "projetos_tocantins": "tocantins", "projetos_palmas": "palmas"}


def fase(situacao):
    s = normalizar(situacao)
    if not s:
        return "sem_fase"
    if re.search(r"em conjunto|apensa", s):
        return "junto"
    if re.search(r"sancao|autografo|redacao final|veto", s):
        return "sancao"
    if re.search(r"apreciacao pelo senado|envio ao senado|remetid[ao] a camara", s):
        return "outra_casa"
    if re.search(r"plenario|ordem do dia|pronta para (a )?pauta|incluida na pauta|deliberacao|vista concedid|1.? turno", s):
        return "votacao"
    if re.search(r"relator|parecer|audiencia|emendas|comissao|comissoes|reuniao", s):
        return "comissao"
    return "inicio"


def projetos(por_id):
    """Projetos em discussão. Não são normas: ficam em arquivo próprio e fora dos totais do acervo."""
    linhas = []
    listas = {casa: (ler_json(BRUTOS / f"{fonte}.json") or {}).get("itens", []) for fonte, casa in CASAS.items()}
    no_senado = {(i["sigla"], i["numero"], i["ano"]) for i in listas["senado"]}
    for casa, itens in listas.items():
        for i in itens:
            f = fase(i["situacao"])
            # Aprovado na Câmara e já em análise no Senado: fica só o registro do Senado.
            if casa == "camara" and f == "outra_casa" and (i["sigla"], i["numero"], i["ano"]) in no_senado:
                continue
            n = {"ementa": i["ementa"], "titulo": "", "orgao": "", "temas": [], "fonte": casa, "admin": False}
            classificar(n)
            muda = []
            for relacao, trecho in frases(i["ementa"]):
                for tipo, _, numero, ano, _, _ in referencias(trecho) if relacao in ("altera", "revoga") else []:
                    ref = f"{'to-' if casa == 'tocantins' else 'palmas-' if casa == 'palmas' else ''}{slug(tipo)}-{numero}-{ano}"
                    if ref in por_id and ref not in muda:
                        muda.append(ref)
            linhas.append([i["id"], casa, i["sigla"], i["numero"], i["ano"], i["ementa"], i["data"], FASES.index(f), i["situacao"],
                           i["movimento"], n["temas"], muda, i["texto"]])
    linhas.sort(key=lambda l: (l[9], l[4], l[3]), reverse=True)
    return linhas


# ---------------------------------------------------------------- municípios do Tocantins e outros estados
# Portarias, resoluções e decretos legislativos das câmaras tratam do funcionamento delas.
TIPOS_LOCAIS = re.compile(r"^(lei|decreto(?! legislativo)|constituicao|emenda|medida provisoria)")
FORA_DO_ASSUNTO = re.compile(r"modalidade esportiva|empregos? em comissao|indices de ocupacao|comarca de queimadas|pantanal de cima|portal do cerrado|(agroflorestal|reciclagens?)\b[^.]*\bltda")
# Rotina das prefeituras: fica entre os atos internos, ocultos por padrão.
INTERNO_LOCAL = re.compile(r"inexigibilidade de licitacao|dispensa de licitacao|\bcovid|coronavirus|relacoes etnico|\btrabalho tecnico\b|projeto politico pedagogico|barreiras arquitetonicas|^homologa o decreto|nomes d[aeo]s? (instituicoes|membros)|ajuste d[aeo]s? (obras|fontes)|auxilio de cr|\bnome(i|ar)\w*|\bquadros? de detalhamento|\baprova(do)? .{0,40}termo (aditivo|de (convenio|cooperacao))|reconhece o curso|auxilio financeiro|\bnomeacao|\bexonera|\bdesigna(?!cao de area)|diaria a servidor|\bdemi(ti|ssao)|\bcede(ncia)? .*(servidor|policia|praca)|credito (suplementar|adicional|especial)|(conversao|remanejamento) .*(fontes? de recurso|orcament)|recursos no valor|suplementacao|orcamento (geral|fiscal|programa)|abertura de credito|contratacao (temporaria|de pessoal|de encarregado)|(cria o cargo|criando os cargos|criacao de cargos)|aluguel de imovel|fixa a despesa|lei orcamentaria|plano plurianual")
GESTAO_LOCAL = re.compile(r"(politica|conselho|fundo|sistema|codigo|secretari[ao])\b.*\b(meio ambiente|ambiental)")


CABECALHO = re.compile(r"^\W*(?:l\s*e\s*i|d\s*e\s*c\s*r\s*e\s*t\s*o)(?:\s+complementar)?\s+n?[^\w]*[º°o]?\W*[\d.]+[\s,*]*(de\s+\d{1,2}\S?\s+(?:de\s+)?\w+\s+de\s+\d{4})[.*\s]*", re.I)
REVOGACAO = re.compile(r"\*?\s*(?:est[ea]\s+)?(?:lei|decreto)\s+(?:foi\s+)?revogad[oa]\s+(?:pel|através\s+d)([oa])\s+((?:lei|decreto)[^*]*?\bde\s+\d{4})(?:,\s*publicad[oa] no doe[^*]*?\d{4})?\.?\s*", re.I)


def limpar_para(ementa):
    """O Banco de Leis do Pará começa muitas ementas pelo cabeçalho da norma e anota nelas quem a revogou."""
    data, nota = "", ""
    m = CABECALHO.match(ementa)
    if m:
        data, ementa = data_por_extenso(m[1]) or "", ementa[m.end():]
    # Só o aviso sobre a norma inteira: os que falam de um artigo não começam por "Esta Lei" ou "Decreto".
    m = REVOGACAO.search(ementa)
    if m:
        nota = f"O Banco de Leis do Pará informa: revogada pel{m[1].lower()} {m[2].capitalize()}."
        ementa = ementa.replace(m[0], " ")
    return ementa.strip(" *"), data, nota


def de_fora():
    """Os municípios do Tocantins entram no acervo; os outros estados ficam em arquivos próprios, para uma busca à parte."""
    grupos, criaram = {}, defaultdict(list)
    for achado in ler_json(BRUTOS / "estados_atos.json", {"itens": []})["itens"]:
        for i in achado["normas"]:
            criaram[achado["lugar"]].append({**i, "procura": achado["procura"]})
    for nome, lugares, esfera in (("municipios", MUNICIPIOS, "municipal"), ("estados", ESTADOS, "estadual")):
        grupos[nome] = []
        for l in ler_json(BRUTOS / f"{nome}.json", {"itens": []})["itens"]:
            chave, lugar = l["lugar"], lugares[l["lugar"]]
            casa = "Câmara Municipal" if esfera == "municipal" else "Assembleia Legislativa"
            onde = f"{lugar['nome']}, TO" if esfera == "municipal" else lugar["nome"]
            vistas = {}
            # Primeiro a leitura geral, depois as que o cadastro de unidades cita: estas entram mesmo que a ementa não fale de ambiente.
            for i in sorted(l["itens"], key=lambda i: i["id"]) + (criaram[chave] if nome == "estados" else []):
                criou = i.get("procura")
                ementa, data_lida, nota = limpar_para(i["ementa"]) if chave == "pa" else (i["ementa"], "", "")
                ementa = re.sub(r"^Leis? Sancionadas? n\W*[\d.]+-\d+\W*", "", ementa, flags=re.I)
                ementa = sem_caixa_alta(ementa).strip(' "“”')
                if ementa != i["ementa"]:  # estava em maiúsculas: devolve a inicial e o nome do lugar
                    ementa = re.sub(rf"\b(d[aeo]|em) {lugar['nome']}\b", lambda m: f"{m[1].lower()} {lugar['nome']}", ementa, flags=re.I)
                ementa = ementa[:1].upper() + ementa[1:]
                if not criou and (not TIPOS_LOCAIS.match(normalizar(i["tipo"])) or not materia_ambiental(re.sub("Floresta do Araguaia|Nova Floresta", "", ementa, flags=re.I)) or FORA_DO_ASSUNTO.search(normalizar(ementa)) or ato_de_pessoal(ementa)):
                    continue
                tipo, numero, ano = tipo_de(i["tipo"]), numero_limpo(i["numero"]), i["ano"]
                data = i["data"] or data_lida
                data = data if data[:4] == ano else ""
                publicada = data if chave == "pe" else ""  # o portal de Pernambuco só informa o dia da publicação, que não é o da norma
                if publicada:
                    data = criou.split()[-1] if criou else ""
                nome_tipo = i["tipo"] if tipo == "Outros atos" else tipo
                if tipo != "Outros atos" and tipo != "Constituição":
                    nome_tipo += {"municipal": " Municipal", "estadual": " Distrital" if chave == "df" else " Estadual"}[esfera]
                titulo = nome_tipo + (f" nº {com_ponto(numero)}" if numero else "") + (f", de {extenso(data) if data else ano}" if ano else "") + f" ({onde})"
                n = nova(tipo, f"Prefeitura de {lugar['nome']}" if esfera == "municipal" else f"{casa} ({lugar['nome']})" if tipo.startswith("Lei") or tipo == "Outros atos" else f"Governo ({lugar['nome']})", numero, data, titulo, ementa,
                         i["situacao"] if i["situacao"] in SITUACOES else "revogada" if normalizar(i["situacao"]).startswith("revogad") else "nao_informada",
                         i["link"], lugar.get("fonte", f"{casa} de {lugar['nome']} (SAPL)"), esfera=esfera, ano=ano)
                classificar(n)
                n["publicada"] = publicada
                if criou:
                    n["temas"], n["criou"] = (["uc"] + [x for x in n["temas"] if x not in ("uc", "outros")])[:3], criou
                if n["temas"] == ["outros"] and GESTAO_LOCAL.search(normalizar(ementa)):
                    n["temas"] = ["politica"]
                n["admin"] = not criou and (n["admin"] or bool(INTERNO_LOCAL.search(normalizar(ementa))))
                if n["admin"] and esfera == "estadual":
                    continue
                if n["situacao"] == "revogada" and "sapl" in lugar:
                    n["detalhe"] = "O sistema da própria casa legislativa registra que outra norma revogou esta por inteiro."
                elif n["situacao"] in ("revogada", "encerrada") and i["situacao"]:
                    n["detalhe"] = "O portal oficial registra que esta norma " + ("foi revogada." if n["situacao"] == "revogada" else "já produziu todos os seus efeitos ou teve o prazo de vigência encerrado.")
                if nota:
                    n["situacao"], n["detalhe"] = "revogada", nota
                n["id"] = f"{chave}--{slug(nome_tipo)}-{slug(numero) or i['id']}-{ano}"
                # O mesmo ato cadastrado duas vezes: fica o registro mais novo.
                vistas[n["id"]] = n
            grupos[nome].append((chave, l["lido"], sorted(vistas.values(), key=lambda n: (n["data"] or n["ano"], n["titulo"]), reverse=True)))
    return grupos


def contar(normas, campo):
    tabela = defaultdict(lambda: [0] * len(SITUACOES))
    for n in normas:
        for valor in (n[campo] if isinstance(n[campo], list) else [n[campo]]):
            tabela[valor][SITUACOES.index(n["situacao"])] += 1
    return dict(sorted(tabela.items(), key=lambda x: -sum(x[1])))


def resumir(normas):
    return {"total": len(normas), "situacao": [sum(n["situacao"] == s for n in normas) for s in SITUACOES],
            "esfera": contar(normas, "esfera"), "tipo": contar(normas, "tipo"), "orgao": contar(normas, "orgao"),
            "temas": contar(normas, "temas"),
            "ano": dict(sorted(Counter(n["ano"] for n in normas if n["ano"]).items()))}


def corrigir(normas):
    """Aplica as correções feitas à mão, que prevalecem sobre as fontes."""
    por_id = {n["id"]: n for n in normas}
    for c in ler_json(CURADORIA / "correcoes.json")["itens"]:
        n = por_id.get(c["id"])
        if not n or c.get("situacao", "vigente") not in SITUACOES or not c.get("fonte", "").startswith("http"):
            sys.exit(f"Correção inválida em correcoes.json: {c}")
        n.update({k: c[k] for k in ("situacao", "ementa", "link") if c.get(k)})
        n["inferida"] = False
        dia = "/".join(reversed(c["conferido_em"].split("-")))
        n["detalhe"] = " ".join(x for x in (c.get("nota", ""), f"Dado conferido à mão pelo a-Cervo em {dia}.") if x)


def montar():
    fontes = [*do_conama(), *do_senado(), *do_mma(), *do_cnrh(), *do_ana(), *do_anm(), *do_anvisa(), *do_tocantins(), *do_estado(), *da_curadoria()]
    normas = [n for n in juntar(fontes) if n.get("_no_mma") or n.get("_ambiental", True)]
    for n in normas:
        n["titulo"] = titular(n)
    identificar(normas)
    ligacoes, ajustadas = relacionar(normas)
    for n in normas:
        classificar(n)
    corrigir(normas)
    normas.sort(key=lambda n: (n["data"] or n["ano"] or "0", n["titulo"]), reverse=True)
    return normas, ligacoes, ajustadas


def termos_aceitos(glossario, por_id):
    """Os termos sugeridos e aceitos que ainda não estão no glossário. O 1 no fim os separa dos escritos na curadoria."""
    nomes, novos = {normalizar(p).strip() for t in glossario for p in [t[0], *re.split(r"[()]", t[0])]} - {""}, []
    for t in (ler_json(BRUTOS / "termos.json") or {}).get("itens", []):
        nome, chave = t["titulo"], normalizar(t["titulo"]).strip()
        if not chave or chave in nomes or len(nome) > 60 or len(t["texto"]) < 10 or re.search(r"[<>]|https?:", nome + t["texto"], re.I):
            print(f"::warning::O termo aceito “{re.sub(r'[^\w ()-]', '', nome)[:60]}” ficou fora: já existe no glossário ou está fora do padrão.")
            continue
        nomes.add(chave)
        novos.append([nome, t["texto"], [t["norma"]] if t["norma"] in por_id else [], 1])
    return novos


def main():
    normas, ligacoes, ajustadas = montar()
    por_id = {n["id"]: n for n in normas}
    trilha, disciplinas = ler_json(CURADORIA / "trilha.json"), ler_json(CURADORIA / "disciplinas.json")
    linha_do_tempo, glossario = ler_json(CURADORIA / "linha.json"), ler_json(CURADORIA / "glossario.json")
    glossario += termos_aceitos(glossario, por_id)
    # A curadoria aponta para normas pelo identificador; um erro aqui quebraria links do site.
    citados = [x["id"] for m in trilha for x in m["normas"]] + [i for d in disciplinas["itens"] for i in d["normas"]]
    citados += [i for t in glossario for i in t[2]] + [e["id"] for e in linha_do_tempo["marcos"] if e.get("id")]
    citados += [i for c in linha_do_tempo["cadeias"] for i in c["normas"]]
    apelidos = ler_json(CURADORIA / "apelidos.json")
    citados += list(apelidos)
    documentos = ler_json(CURADORIA / "documentos.json")
    citados += [d["norma"] for g in documentos for d in g["itens"] if d.get("norma")]
    faltam = sorted({i for i in citados if i not in por_id})
    if faltam:
        sys.exit("Normas citadas na curadoria e ausentes da base: " + ", ".join(faltam))

    for x in (x for m in trilha for x in m["normas"]):
        if por_id[x["id"]]["situacao"] in ("revogada", "encerrada"):
            # Formato que o GitHub Actions destaca na tela da execução.
            print(f"::warning::A trilha cita {por_id[x['id']]['titulo']}, que saiu de vigor. Reveja dados/curadoria/trilha.json.")

    fora = de_fora()
    normas += [n for _, _, normas_ in fora["municipios"] for n in normas_]
    # Os zoneamentos apontam para normas de outros estados, que podem sair da coleta: sem a norma, fica só o nome dela.
    existe = set(por_id) | {n["id"] for _, _, normas_ in fora["estados"] for n in normas_}
    zoneamentos = [dict(z, atos=[a if a[-1] in existe else a[:1] for a in z["atos"]]) for z in ler_json(CURADORIA / "zoneamentos.json")]
    unidades = natureza.montar_unidades(normas, {chave: normas_ for chave, _, normas_ in fora["estados"]}, por_id)
    especies = natureza.montar_especies(por_id)
    publicas, internas = [n for n in normas if not n["admin"]], [n for n in normas if n["admin"]]
    estado = ler_json(RAIZ / "dados" / "estado.json", {})
    sucessos = [f["sucesso"] for nome, f in estado.items() if f.get("sucesso") and nome != "termos"]
    if estado.get("municipios"):
        estado["municipios"]["total"] = sum(len(normas_) for _, _, normas_ in fora["municipios"])
    for velho in (SITE_DADOS / "locais").glob("*.json"):
        velho.unlink()
    for chave, _, normas_ in fora["estados"]:
        gravar_json(SITE_DADOS / "locais" / f"{chave}.json", [linha(n) for n in normas_], compacto=True)

    def ficha(lugares, grupo, uf):
        lidos = {chave: ([n for n in normas_ if not n["admin"]], lido) for chave, lido, normas_ in grupo}
        # "ate" é o ano da norma mais nova: mostra quando o sistema de um lugar parou de ser alimentado.
        return {chave: {"nome": l["nome"], "uf": uf, "capital": l.get("capital", ""), "link": l["link"],
                        "total": len(lidos[chave][0]) if chave in lidos else None, "lido": lidos[chave][1] if chave in lidos else "",
                        "ate": max((n["ano"] for n in lidos[chave][0]), default="") if chave in lidos else "",
                        "decretos": chave in lidos and any(n["tipo"] == "Decreto" for n in lidos[chave][0])} for chave, l in lugares.items()}
    municipios, estados = ficha(MUNICIPIOS, fora["municipios"], "TO"), ficha(ESTADOS, fora["estados"], "")
    de_palmas = [n for n in publicas if n["esfera"] == "municipal" and n["orgao"] == "Prefeitura de Palmas"]
    municipios["palmas"] = {"nome": "Palmas", "uf": "TO", "capital": "", "link": "", "total": len(de_palmas), "lido": "", "ate": ""}
    for n in publicas:  # incluídas à mão em municípios cujo portal não aceita consulta
        lugar = municipios.get(n["id"].split("--")[0])
        if lugar and n["fonte"] == "Curadoria" and "--" in n["id"]:
            lugar["total"] = (lugar["total"] or 0) + 1
    fixos = {i: linha(por_id[i]) for i in dict.fromkeys(citados)}
    em_discussao = projetos(por_id)
    gravar_json(SITE_DADOS / "resumo.json", {
        "gerado": date.today().isoformat(), "atualizado": max(sucessos, default=""), "situacoes": SITUACOES,
        "temas": TEMAS, "autorias": AUTORIAS, "colunas": COLUNAS, "publicas": resumir(publicas), "todas": resumir(normas),
        "apelidos": apelidos, "municipios": municipios, "estados": estados, "relacoes": ligacoes, "ajustadas": ajustadas, "fontes": estado,
        "curadas": sum(n["fonte"] == "Curadoria" for n in normas),
        "natureza": {"unidades": len(unidades["itens"]), "tocantins": sum("TO" in u[3] for u in unidades["itens"]),
                     "referencia": estado.get("unidades", {}).get("referencia", ""), "especies": len(especies["itens"])},
        "projetos": {"total": len(em_discussao), "casas": dict(Counter(l[1] for l in em_discussao))}}, compacto=True)
    gravar_json(SITE_DADOS / "estudo.json", {
        "trilha": trilha, "disciplinas": disciplinas, "linha": linha_do_tempo, "glossario": glossario,
        "abnt": ler_json(CURADORIA / "abnt.json"), "documentos": documentos, "zoneamentos": zoneamentos, "normas": fixos}, compacto=True)
    gravar_json(SITE_DADOS / "projetos.json", em_discussao, compacto=True)
    gravar_json(SITE_DADOS / "unidades.json", unidades, compacto=True)
    gravar_json(SITE_DADOS / "especies.json", especies, compacto=True)
    gravar_json(SITE_DADOS / "normas.json", [linha(n) for n in publicas], compacto=True)
    gravar_json(SITE_DADOS / "normas-admin.json", [linha(n) for n in internas], compacto=True)
    print(f"{len(normas)} normas ({len(publicas)} públicas, {len(internas)} administrativas), "
          f"{ligacoes} relações, {ajustadas} situações ajustadas, {len(em_discussao)} projetos de lei, "
          f"{sum(l['total'] or 0 for l in municipios.values())} normas de municípios, {sum(l['total'] or 0 for l in estados.values())} de outros estados à parte")
    return normas


if __name__ == "__main__":
    main()
