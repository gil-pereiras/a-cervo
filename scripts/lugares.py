"""Municípios do Tocantins e estados que podem ser pesquisados à parte do acervo.

"sapl": endereço do SAPL da câmara ou assembleia. "servico": leitor próprio, em locais.py ou portais.py. Sem nenhum dos dois, só há o link oficial.
"""


def _nomes(texto):
    """Cada linha: endereço da câmara e nome do município."""
    return [l.strip().split(" ", 1) for l in texto.strip().splitlines()]


def _camaras(texto):
    return {c.split(".")[0]: {"nome": n, "sapl": f"sapl.{c}.to.leg.br"} for c, n in _nomes(texto)}


def _portais(servico, texto, site="https://www.{}.to.leg.br", pagina=""):
    """Câmaras que usam o mesmo sistema: "site" é onde ele fica e "pagina", a lista de leis que a pessoa pode abrir."""
    return {c: {"nome": n, "servico": servico, "site": site.format(c), "link": site.format(c) + pagina, "fonte": f"Câmara Municipal de {n} (portal oficial)"} for c, n in _nomes(texto)}


MUNICIPIOS = _camaras("""
    abreulandia Abreulândia
    aliancadotocantins Aliança do Tocantins
    alvorada Alvorada
    barrolandia Barrolândia
    cariridotocantins Cariri do Tocantins
    caseara Caseara
    chapadadanatividade Chapada da Natividade
    crixasdotocantins Crixás do Tocantins
    divinopolisdotocantins Divinópolis do Tocantins
    doisirmaosdotocantins Dois Irmãos do Tocantins
    fatima Fátima
    figueiropolis Figueirópolis
    formosodoaraguaia Formoso do Araguaia
    gurupi Gurupi
    lagoadaconfusao Lagoa da Confusão
    marianopolisdotocantins Marianópolis do Tocantins
    montedocarmo Monte do Carmo
    montesantodotocantins Monte Santo do Tocantins
    oliveiradefatima Oliveira de Fátima
    peixe Peixe
    portonacional Porto Nacional
    presidentekennedy Presidente Kennedy
    riodaconceicao Rio da Conceição
    riodosbois Rio dos Bois
    sampaio Sampaio
    sandolandia Sandolândia
    santaritadotocantins Santa Rita do Tocantins
    santaterezadotocantins Santa Tereza do Tocantins
    saosalvadordotocantins São Salvador do Tocantins
    sucupira Sucupira
    talisma Talismã
    tupirama Tupirama
""")

# Outros sistemas usados pelas câmaras; cada um tem o seu leitor em portais.py.
MUNICIPIOS |= _portais("megasoft", """
    angico Angico
    arapoema Arapoema
    bandeirantesdotocantins Bandeirantes do Tocantins
    barradoouro Barra do Ouro
    bernardosayao Bernardo Sayão
    bomjesusdotocantins Bom Jesus do Tocantins
    colinasdotocantins Colinas do Tocantins
    coutodemagalhaes Couto Magalhães
    dianopolis Dianópolis
    filadelfia Filadélfia
    goianorte Goianorte
    goiatins Goiatins
    guarai Guaraí
    itacaja Itacajá
    itaporadotocantins Itaporã do Tocantins
    miracemadotocantins Miracema do Tocantins
    muricilandia Muricilândia
    paudarco Pau D'Arco
    pequizeiro Pequizeiro
    piraque Piraquê
    santafedoaraguaia Santa Fé do Araguaia
    santaterezinhadotocantins Santa Terezinha do Tocantins
    saovaleriodanatividade São Valério
""", pagina="/legislacao")
MUNICIPIOS |= _portais("datalins", """
    augustinopolis Augustinópolis
    axixadotocantins Axixá do Tocantins
    buritidotocantins Buriti do Tocantins
    carrascobonito Carrasco Bonito
    darcinopolis Darcinópolis
    esperantina Esperantina
    maurilandiadotocantins Maurilândia do Tocantins
    praianorte Praia Norte
    saosebastiaodotocantins São Sebastião do Tocantins
    sitionovodotocantins Sítio Novo do Tocantins
    tocantinopolis Tocantinópolis
""", pagina="/documentos?tipo=4&data1=1900-01-01")
MUNICIPIOS |= _portais("nucleogov", """
    araguacema Araguacema
    araguaina Araguaína
    brejinhodenazare Brejinho de Nazaré
    cachoeirinha Cachoeirinha
    ipueiras Ipueiras
    jaudotocantins Jaú do Tocantins
    palmeiropolis Palmeirópolis
    paraisodotocantins Paraíso do Tocantins
    parana Paranã
    pontealtadotocantins Ponte Alta do Tocantins
    saomigueldotocantins São Miguel do Tocantins
    tupiratins Tupiratins
""", "https://acessoainformacao.{}.to.leg.br", "/cidadao/legislacao/leis")
MUNICIPIOS |= _portais("acervo", """
    juarina Juarina
    wanderlandia Wanderlândia
""", pagina="/legislacao")
MUNICIPIOS |= _portais("documentos", """
    aragominas Aragominas
    araguana Araguanã
""", "https://{}.to.leg.br", "/documentos/leis")
for _lista, _texto in {
    "atos-normativos-proprios": "taguatinga Taguatinga",
    "atos-normativos-proprios-a-partir-de-2024": """
    almas Almas
    arraias Arraias
    auroradotocantins Aurora do Tocantins
    combinado Combinado
    lavandeira Lavandeira
    """,
    "atos-normativos-proprios-a-partir-de-2025": "babaculandia Babaçulândia",
}.items():
    MUNICIPIOS |= {c: {**l, "lista": _lista} for c, l in _portais("atos", _texto, pagina=f"/transparencia/informacoes-institucionais/{_lista}").items()}

# Prefeituras, nos municípios em que a câmara não oferece as leis para consulta. Os sistemas são os mesmos.
def _prefeituras(servico, texto, site="https://www.{}.to.gov.br", pagina=""):
    return {c: {**l, "fonte": f"Prefeitura de {l['nome']} (portal oficial)"} for c, l in _portais(servico, texto, site, pagina).items()}


MUNICIPIOS |= _prefeituras("megasoft", """
    aguiarnopolis Aguiarnópolis
    ananas Ananás
    araguatins Araguatins
    camposlindos Campos Lindos
    colmeia Colméia
    itaguatins Itaguatins
    lizarda Lizarda
    luzinopolis Luzinópolis
    novaolinda Nova Olinda
    palmeirante Palmeirante
    tocantinia Tocantínia
""", pagina="/legislacao")
MUNICIPIOS |= _prefeituras("datalins", """
    riachinho Riachinho
    saobentodotocantins São Bento do Tocantins
""", pagina="/documentos?tipo=4&data1=1900-01-01")
MUNICIPIOS |= _prefeituras("nucleogov", """
    duere Dueré
    natividade Natividade
    xambioa Xambioá
""", "https://acessoainformacao.{}.to.gov.br", "/cidadao/legislacao/leis")
MUNICIPIOS |= _prefeituras("tabela", "cristalandia Cristalândia", pagina="/?meio=15469")
MUNICIPIOS |= _prefeituras("tabela", "pium Pium", pagina="/?meio=171522")
MUNICIPIOS |= _prefeituras("publicacoes", "lagoadotocantins Lagoa do Tocantins", "https://lagoadotocantins.to.gov.br", "/legislacao")

# Sem coleta: os portais da câmara e da prefeitura recusam robôs, estão fora do ar ou não publicam as leis em lista. Fica só o endereço oficial.
MUNICIPIOS |= {c: {"nome": n, "link": f"https://www.{c}.to.leg.br/"} for c, n in _nomes("""
    aparecidadorionegro Aparecida do Rio Negro
    araguacu Araguaçu
    brasilandiadotocantins Brasilândia do Tocantins
    carmolandia Carmolândia
    centenario Centenário
    chapadadeareia Chapada de Areia
    conceicaodotocantins Conceição do Tocantins
    itapiratins Itapiratins
    lajeado Lajeado
    mateiros Mateiros
    miranorte Miranorte
    nazare Nazaré
    novarosalandia Nova Rosalândia
    novoacordo Novo Acordo
    novoalegre Novo Alegre
    novojardim Novo Jardim
    palmeirasdotocantins Palmeiras do Tocantins
    pedroafonso Pedro Afonso
    pindoramadotocantins Pindorama do Tocantins
    pontealtadobomjesus Ponte Alta do Bom Jesus
    portoalegredotocantins Porto Alegre do Tocantins
    pugmil Pugmil
    recursolandia Recursolândia
    riosono Rio Sono
    santamariadotocantins Santa Maria do Tocantins
    santarosadotocantins Santa Rosa do Tocantins
    saofelixdotocantins São Félix do Tocantins
    silvanopolis Silvanópolis
    tabocao Tabocão
    taipasdotocantins Taipas do Tocantins
""")}

# "link": página oficial de pesquisa, para onde a plataforma manda quem quer mais ou quando não há coleta.
ESTADOS = {
    "ac": {"nome": "Acre", "capital": "Rio Branco", "sapl": "sapl.al.ac.leg.br"},
    "al": {"nome": "Alagoas", "capital": "Maceió", "sapl": "sapl.al.al.leg.br"},
    "ap": {"nome": "Amapá", "link": "https://elegis.al.ap.leg.br/"},
    "am": {"nome": "Amazonas", "capital": "Manaus", "servico": "amazonas", "fonte": "Imprensa Oficial do Amazonas (Legisla AM)", "link": "https://legisla.imprensaoficial.am.gov.br/"},
    "ba": {"nome": "Bahia", "capital": "Salvador", "servico": "bahia", "fonte": "Casa Civil da Bahia (Legisla Bahia)", "link": "https://www.legislabahia.ba.gov.br/"},
    "ce": {"nome": "Ceará", "capital": "Fortaleza", "servico": "ceara", "fonte": "Assembleia Legislativa do Ceará (Belt)", "link": "https://belt.al.ce.gov.br/"},
    "df": {"nome": "Distrito Federal", "capital": "Brasília, DF", "servico": "distrito_federal", "fonte": "Câmara Legislativa do Distrito Federal", "link": "https://ple.cl.df.gov.br/#/norma/buscar"},
    "es": {"nome": "Espírito Santo", "link": "https://www3.al.es.gov.br/legislacao/"},
    "go": {"nome": "Goiás", "capital": "Goiânia", "servico": "goias", "fonte": "Casa Civil de Goiás (Legisla Goiás)", "link": "https://legisla.casacivil.go.gov.br/"},
    "ma": {"nome": "Maranhão", "link": "https://www.al.ma.leg.br/"},
    "mt": {"nome": "Mato Grosso", "link": "https://www.al.mt.gov.br/norma-juridica"},
    "ms": {"nome": "Mato Grosso do Sul", "capital": "Campo Grande", "link": "https://www.imasul.ms.gov.br/legislacao/"},
    "mg": {"nome": "Minas Gerais", "capital": "Belo Horizonte", "servico": "minas", "fonte": "Assembleia Legislativa de Minas Gerais", "link": "https://www.almg.gov.br/atividade-parlamentar/leis/legislacao-mineira"},
    "pa": {"nome": "Pará", "capital": "Belém", "servico": "para", "fonte": "Assembleia Legislativa do Pará (Banco de Leis)", "link": "https://bancodeleis.alepa.pa.gov.br/"},
    "pb": {"nome": "Paraíba", "capital": "João Pessoa", "sapl": "sapl3.al.pb.leg.br", "interlegis": False},
    "pr": {"nome": "Paraná", "capital": "Curitiba", "servico": "parana", "fonte": "Casa Civil do Paraná (Sistema Estadual de Legislação)", "link": "https://www.legislacao.pr.gov.br/legislacao/pesquisarAto.do?action=exibir"},
    "pe": {"nome": "Pernambuco", "capital": "Recife", "servico": "pernambuco", "fonte": "Assembleia Legislativa de Pernambuco (Alepe Legis)", "link": "https://legis.alepe.pe.gov.br/"},
    "pi": {"nome": "Piauí", "capital": "Teresina", "sapl": "sapl.al.pi.leg.br"},
    "rj": {"nome": "Rio de Janeiro", "capital": "Rio de Janeiro", "servico": "rio_de_janeiro", "fonte": "Assembleia Legislativa do Rio de Janeiro", "link": "https://www.alerj.rj.gov.br/"},
    "rn": {"nome": "Rio Grande do Norte", "capital": "Natal", "servico": "rio_grande_do_norte", "fonte": "Assembleia Legislativa do Rio Grande do Norte", "link": "https://www.al.rn.leg.br/legislacao/legislacao-estadual"},
    "rs": {"nome": "Rio Grande do Sul", "link": "https://ww4.al.rs.gov.br/legislacao-estadual"},
    "ro": {"nome": "Rondônia", "capital": "Porto Velho", "servico": "rondonia", "fonte": "Casa Civil de Rondônia (Ditel)", "link": "https://ditel.casacivil.ro.gov.br/COTEL/Livros/"},
    "rr": {"nome": "Roraima", "link": "https://sapl.al.rr.leg.br/"},
    "sc": {"nome": "Santa Catarina", "capital": "Florianópolis", "servico": "santa_catarina", "fonte": "Assembleia Legislativa de Santa Catarina", "link": "https://leis.alesc.sc.gov.br/"},
    "sp": {"nome": "São Paulo", "capital": "São Paulo", "servico": "sao_paulo", "fonte": "Assembleia Legislativa de São Paulo", "link": "https://www.al.sp.gov.br/norma/pesquisa"},
    "se": {"nome": "Sergipe", "link": "https://aleselegis.al.se.leg.br/"},
}
for _grupo in (MUNICIPIOS, ESTADOS):
    for _l in _grupo.values():
        if "sapl" in _l:
            _l.setdefault("link", f"https://{_l['sapl']}/norma/pesquisar")
