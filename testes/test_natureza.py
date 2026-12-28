"""Unidades de conservação e espécies ameaçadas: leitura dos atos, ligação com as normas e dados publicados."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import criacao
import natureza
from comum import materia_ambiental

PASTA = Path(__file__).resolve().parent.parent / "site" / "dados"
ler = lambda nome: json.loads((PASTA / f"{nome}.json").read_text(encoding="utf-8"))


def norma(id, tipo, numero, data, ementa, esfera="federal"):
    return {"id": id, "tipo": tipo, "numero": numero, "data": data, "ano": data[:4], "ementa": ementa, "esfera": esfera}


class Natureza(unittest.TestCase):
    def test_textos(self):
        self.assertEqual(natureza.ler_ato("Decreto Nº 47.570 de 31/12/1959"), ("Decreto", "47570", "1959-12-31"))
        self.assertEqual(natureza.ler_ato("Decreto S/N de 28/05/2001"), ("Decreto", "", "2001-05-28"))
        for bruto, certo in (("Lei ordinária 996 de 14/07/1998", "Lei nº 996, de 14/07/1998"), ("Decreto S/N de 28/05/2001", "Decreto s/nº, de 28/05/2001"),
                             ("Portaria 105/96-N de 26/11/1996", "Portaria nº 105/96-N, de 26/11/1996"), ("Decreto Nº 47.570 de 31/12/1959", "Decreto nº 47.570, de 31/12/1959")):
            self.assertEqual(natureza.texto_do_ato(bruto), certo)
        self.assertEqual(natureza.nome_proprio("PARQUE NATURAL DA MÃE D'ÁGUA II"), "Parque Natural da Mãe d'Água II")
        self.assertEqual(natureza.nome_proprio("RANCHO 55-II DO SESC"), "Rancho 55-II do SESC")

    def test_acha_o_ato_certo(self):
        murici = norma("a", "Decreto", "", "2001-05-28", "CRIA A ESTAÇÃO ECOLOGICA DE MURICI, NO ESTADO DE ALAGOAS.")
        outra = norma("b", "Decreto", "", "2001-05-28", "CRIA A FLORESTA NACIONAL DE GOYTACAZES.")
        jau = norma("c", "Decreto", "85200", "1980-09-25", "Cria, no Estado do Amazonas, o Parque Nacional do Jaú.")
        estranha = norma("d", "Portaria", "9", "2001-02-03", "Aprova o calendário de reuniões.")
        indice = natureza.indexar([outra, murici, jau, estranha])
        achar = lambda nome, ato: (natureza.achar_ato({"nome": nome, "ato": ato, "esfera": "Federal", "uf": "AL"}, indice) or {}).get("id")
        self.assertEqual(achar("ESTAÇÃO ECOLÓGICA DE MURICI", "Decreto S/N de 28/05/2001"), "a")
        self.assertIsNone(achar("ESTAÇÃO ECOLÓGICA DE CARACARAÍ", "Decreto S/N de 28/05/2001"))
        self.assertEqual(achar("PARQUE NACIONAL DO JAÚ", "Decreto Nº 85.200 de 24/09/1980"), "c")  # um dia de diferença, mas o nome confirma
        self.assertIsNone(achar("RESERVA PARTICULAR DO PATRIMÔNIO NATURAL SOSSEGO", "Portaria 9 de 03/02/2001"))

    def test_escolhe_a_norma_procurada(self):
        cria = norma("a", "Decreto", "45472", "2010-09-21", "CRIA O MONUMENTO NATURAL ESTADUAL DA SERRA DA MOEDA.")
        lei = norma("b", "Lei", "1292", "1953-10-12", "Cria, nas terras denominadas Vila Velha e Lagoa Dourada, um parque.")
        cargos = [norma(i, "Decreto", "21363", "1952-04-29", "Dispõe sobre relotação de cargo.") for i in "cd"]
        achar = lambda nome, ato, *normas: [n["id"] for n in criacao.escolher({nome}, ato, normas)]
        self.assertEqual(achar("Monumento Natural Estadual Serra da Moeda", ("Decreto", "45472", "2010-10-21"), cargos[0], cria), ["a"])  # o mês errado não impede
        self.assertEqual(achar("Parque Estadual de Vila Velha", ("Decreto", "1292", "1953-10-12"), lei), ["b"])
        self.assertEqual(achar("Estação Ecológica de Bauru", ("Decreto", "21363", "1952-04-29"), *cargos), [])  # duas iguais: não dá para saber
        self.assertEqual(achar("Estação Ecológica de Bauru", ("Decreto", "21363", "1952-04-29"), cargos[0]), ["c"])
        self.assertEqual(achar("Estação Ecológica de Bauru", ("Decreto", "21363", "1987-01-01"), cargos[0]), [])

    def test_escolhe_o_ato_municipal(self):
        def achar(nome, ato, *normas):
            return criacao.escolher_municipal(nome, ato, [dict(zip(("numero", "data", "ementa", "link"), n)) for n in normas])
        cria, exonera = ("208A", "2019-12-12", "CRIA O PARQUE NATURAL MUNICIPAL DO CÓRREGO MIMOSO", "a"), ("208", "2019-09-16", "NOMEIA SERVIDOR PÚBLICO", "b")
        ato = ("Decreto", "208", "2019-12-12")
        self.assertEqual(achar("PARQUE NATURAL MUNICIPAL DO CÓRREGO MIMOSO", ato, exonera, cria), "a")
        self.assertEqual(achar("PARQUE NATURAL MUNICIPAL DO CÓRREGO MIMOSO", ato, exonera), "")
        self.assertEqual(achar("PARQUE NATURAL MUNICIPAL DO CÓRREGO MIMOSO", ("Decreto", "208", "2019-11-12"), cria), "a")  # o mês errado não impede se o nome confirma
        self.assertEqual(achar("PARQUE DAS ORQUÍDEAS", ("Decreto", "208", "2019-11-12"), cria), "")
        self.assertEqual(achar("PARQUE NATURAL MUNICIPAL DO CÓRREGO MIMOSO", ("Decreto", "208", "2018-12-12"), cria), "")
        self.assertEqual(achar("PARQUE DAS ORQUÍDEAS", ato, cria, (*cria[:3], "c")), "")  # duas iguais: não dá para saber
        self.assertEqual(achar("PARQUE DAS ORQUÍDEAS", ato, ("208", "2019-12-12", "Institui a semana da criança", "d")), "")
        self.assertEqual(criacao.apelidos("PETROLINA DE GOIÁS", "go"), ["petrolinadegoias", "petrolina"])
        self.assertEqual(criacao.apelidos("SÃO JOSÉ DO VALE DO RIO PRETO", "rj"), ["saojosedovaledoriopreto"])

    def test_portal_ausente_ou_fechado(self):
        original, pedidos = criacao.baixar, []
        def falso(url, *_, **__):
            pedidos.append(url)
            if "ausente" in url:
                raise RuntimeError(f"{url}: <urlopen error [Errno -2] Name or service not known>")
            if "fora" in url:
                raise RuntimeError(f"{url}: timed out")
            if "sem-regras" in url:
                raise RuntimeError(f"{url}: HTTP Error 404: Not Found")
            return b"User-agent: *\nDisallow: /api/" if "fechado" in url else b"User-agent: *\nDisallow: /admin/"
        criacao.baixar = falso
        try:
            self.assertEqual([criacao._aceita(f"https://{x}.br") for x in ("ausente", "fechado", "sem-regras", "aberto")], [False, False, True, True])
            for _ in range(2):  # a falha é lembrada: o portal não é procurado duas vezes
                self.assertRaises(RuntimeError, criacao._aceita, "https://fora.br")
            self.assertEqual(sum("fora" in p for p in pedidos), 1)
        finally:
            criacao.baixar = original
            criacao._aberto.cache_clear()

    def test_onde_ler_o_ato(self):
        ler_ficha = lambda *atos: natureza.ler_ficha({"atos_legais": [{"tipo": t, "docleg_id": i, "docleg_link": l} for t, i, l in atos]})
        self.assertEqual(ler_ficha(("ampliacao", 1, "x"), ("criacao", 2, None), ("criacao", 3, " https://a.br/b ")), (3, "https://a.br/b"))
        self.assertEqual(ler_ficha(), (0, ""))
        self.assertEqual(ler_ficha(("criacao", 4, "file:///C:/ato.pdf")), (4, ""))
        onde = lambda link, copia=0: natureza.onde_ler({"copia": copia, "link": link})
        self.assertEqual(onde("https://www.sema.ce.gov.br/decreto.pdf", 77), 77)
        self.assertEqual(onde("www.sema.ce.gov.br/decreto.pdf"), "https://www.sema.ce.gov.br/decreto.pdf")
        for ruim in ("", "http://www.inea.rj.gov.br/NucleoRPPN/conteudo.asp", "www.ilheus.ba.gov.br", "http://www.siam.mg.gov.br/sla/action/Consulta.do", "javascript:alert(1)//abcd", "Diário Oficial de 1998"):
            self.assertEqual(onde(ruim), "", ruim)

    def test_monumento_natural_e_materia_ambiental(self):
        self.assertTrue(materia_ambiental("Cria, na área que especifica, o Monumento Natural das Árvores Fossilizadas do Estado do Tocantins."))

    def test_unidades_publicadas(self):
        dados, resumo = ler("unidades"), ler("resumo")
        normas = {l[0]: l for l in ler("normas") + ler("normas-admin")}
        self.assertGreater(len(dados["itens"]), 3400)
        self.assertEqual(resumo["natureza"]["unidades"], len(dados["itens"]))
        self.assertEqual(len({u[0] for u in dados["itens"]}), len(dados["itens"]))
        oficiais = [u for u in dados["itens"] if str(u[14]).startswith("=")]
        self.assertGreaterEqual(len(oficiais), 40)
        for u in oficiais:
            self.assertRegex(u[14], r"^=https?://[^/ ]+\.br/\S+$")
            self.assertEqual((u[4], u[7]), (2, ""), u[1])
        federais = [u for u in dados["itens"] if u[4] == 0]
        self.assertGreater(sum(bool(u[7]) for u in federais), 0.8 * len(federais))
        self.assertGreaterEqual(sum(bool(u[7]) for u in dados["itens"] if "TO" in u[3]), 35)  # todas as do Tocantins em dezembro de 2026
        estaduais = [u for u in dados["itens"] if u[4] == 1]
        self.assertGreater(sum(bool(u[7] or u[14]) for u in estaduais), 0.7 * len(estaduais))
        for u in dados["itens"]:
            self.assertTrue(u[1] and u[6] and u[8] and u[13] and 0 <= u[2] < len(dados["categorias"]) and 1900 < u[5] < 2100, u)
            self.assertTrue(u[14] == "" or not u[7] and (isinstance(u[14], int) or u[14].removeprefix("=").startswith(("https://", "http://"))), u)
            if u[7] and u[7] in normas:
                self.assertIn("u", normas[u[7]][14], u)

    def test_especies_publicadas(self):
        dados = ler("especies")
        normas = {l[0]: l for l in ler("normas")}
        self.assertGreater(len(dados["itens"]), 4500)
        self.assertEqual(len(dados["listas"]), 4)
        for _, _, id in dados["listas"]:
            if id:
                self.assertIn("e", normas[id][14])
        por_nome = {x[0]: x for x in dados["itens"]}
        self.assertEqual(por_nome["Panthera onca"][1], "onça-pintada")
        for x in dados["itens"]:
            self.assertTrue(x[0] and x[3] and 0 <= x[5] < 5 and 0 <= x[2] < len(dados["grupos"]), x)


if __name__ == "__main__":
    unittest.main()
