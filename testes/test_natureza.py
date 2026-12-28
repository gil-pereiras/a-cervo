"""Unidades de conservação e espécies ameaçadas: leitura dos atos, ligação com as normas e dados publicados."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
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

    def test_monumento_natural_e_materia_ambiental(self):
        self.assertTrue(materia_ambiental("Cria, na área que especifica, o Monumento Natural das Árvores Fossilizadas do Estado do Tocantins."))

    def test_unidades_publicadas(self):
        dados, resumo = ler("unidades"), ler("resumo")
        normas = {l[0]: l for l in ler("normas") + ler("normas-admin")}
        self.assertGreater(len(dados["itens"]), 3400)
        self.assertEqual(resumo["natureza"]["unidades"], len(dados["itens"]))
        self.assertEqual(len({u[0] for u in dados["itens"]}), len(dados["itens"]))
        federais = [u for u in dados["itens"] if u[4] == 0]
        self.assertGreater(sum(bool(u[7]) for u in federais), 0.8 * len(federais))
        self.assertGreaterEqual(sum(bool(u[7]) for u in dados["itens"] if "TO" in u[3]), 35)  # todas as do Tocantins em dezembro de 2026
        for u in dados["itens"]:
            self.assertTrue(u[1] and u[6] and u[8] and u[13] and 0 <= u[2] < len(dados["categorias"]) and 1900 < u[5] < 2100, u)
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
