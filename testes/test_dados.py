"""Confere os dados que o site publica. Rode antes: python3 scripts/gerar.py"""
import json
import re
import unittest
from collections import Counter
from pathlib import Path

PASTA = Path(__file__).resolve().parent.parent / "site" / "dados"
ler = lambda nome: json.loads((PASTA / f"{nome}.json").read_text(encoding="utf-8"))


class Dados(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.resumo, cls.estudo = ler("resumo"), ler("estudo")
        cls.publicas, cls.internas = ler("normas"), ler("normas-admin")
        cls.colunas = cls.resumo["colunas"]
        cls.normas = {l[0]: dict(zip(cls.colunas, l)) for l in cls.publicas + cls.internas}
        cls.situacao = lambda self, i: self.resumo["situacoes"][self.normas[i]["situacao"]]

    def test_totais_batem_com_as_listas(self):
        for bloco, linhas in (("publicas", self.publicas), ("todas", self.publicas + self.internas)):
            r = self.resumo[bloco]
            self.assertEqual(r["total"], len(linhas))
            self.assertEqual(r["situacao"], [sum(l[8] == s for l in linhas) for s in range(5)])
            for campo, coluna in (("esfera", 5), ("tipo", 3), ("orgao", 4)):
                self.assertEqual({k: sum(v) for k, v in r[campo].items()}, dict(Counter(l[coluna] for l in linhas)))

    def test_identificadores_unicos(self):
        self.assertEqual(len(self.normas), len(self.publicas) + len(self.internas))

    def test_acervo_nao_encolheu(self):
        self.assertGreater(len(self.publicas), 8000)
        self.assertGreater(sum(self.resumo["publicas"]["esfera"]["estadual"]), 350)
        orgaos = self.resumo["todas"]["orgao"]
        for orgao, minimo in (("COEMA/TO", 150), ("CERH/TO", 170), ("Naturatins", 160), ("Governo do Tocantins", 30)):
            self.assertGreaterEqual(sum(orgaos[orgao]), minimo, orgao)
        self.assertGreaterEqual(sum(self.resumo["todas"]["esfera"]["municipal"]), 11)

    def test_projetos_de_lei(self):
        projetos = ler("projetos")
        self.assertEqual(self.resumo["projetos"]["total"], len(projetos))
        self.assertEqual(self.resumo["projetos"]["casas"], dict(Counter(l[1] for l in projetos)))
        self.assertEqual(len({(l[1], l[0]) for l in projetos}), len(projetos), "projeto repetido")
        for l in projetos:
            _, casa, sigla, numero, ano, ementa, data, fase, situacao, movimento, temas, muda, texto = l
            self.assertTrue(sigla and numero and ementa, l)
            self.assertRegex(data + movimento, r"^\d{4}-\d\d-\d\d\d{4}-\d\d-\d\d$", l)
            self.assertTrue(1988 <= ano <= 2100 and 0 <= fase < 7 and temas, l)
            self.assertFalse(re.search(r"(?i)arquivad|transformad", situacao), l)
            self.assertTrue(texto == "" or re.match(r"https?://", texto), l)
            self.assertTrue(all(i in self.normas for i in muda), l)

    def test_campos_validos(self):
        for n in self.normas.values():
            self.assertTrue(n["titulo"] and n["tipo"] and n["orgao"], n["id"])
            self.assertIn(n["esfera"], ("federal", "estadual", "municipal"))
            self.assertRegex(n["data"], r"^(\d{4}(-\d\d-\d\d)?)?$", n["id"])
            self.assertTrue(not n["link"] or re.match(r"https?://\S+$", n["link"]), (n["id"], n["link"]))
            self.assertTrue(set(n["temas"]) <= set(self.resumo["temas"]) and 1 <= len(n["temas"]) <= 3, n["id"])
            self.assertRegex(n["id"], r"^[a-z0-9-]+$")

    def test_relacoes_apontam_para_normas_existentes_e_tem_volta(self):
        volta = {"revoga": "revogada por", "revoga em parte": "revogada em parte por", "altera": "alterada por", "regulamenta": "regulamentada por"}
        for n in self.normas.values():
            for r, alvo, texto in n["relacoes"]:
                self.assertTrue(alvo or texto, n["id"])
                if alvo:
                    self.assertIn(alvo, self.normas)
                    self.assertNotEqual(alvo, n["id"])
                    if r in volta:
                        self.assertIn(volta[r], [x[0] for x in self.normas[alvo]["relacoes"] if x[1] == n["id"]], (n["id"], alvo))

    def test_situacoes_conhecidas(self):
        esperado = {"lei-4771-1965": "revogada", "lei-7802-1989": "revogada", "conama-resolucao-430-2011": "revogada",
                    "decreto-7404-2010": "revogada", "conama-resolucao-20-1986": "revogada"}
        for i, s in esperado.items():
            self.assertEqual(self.situacao(i), s, i)
        for i in ("lei-6938-1981", "lei-9433-1997", "lei-12305-2010", "lei-12651-2012", "lei-15190-2025",
                  # A CONAMA 500/2020 tentou revogar estas duas, mas foi derrubada no STF.
                  "conama-resolucao-302-2002", "conama-resolucao-303-2002"):
            self.assertIn(self.situacao(i), ("vigente", "sem_revogacao"), i)

    def test_normas_do_governo_do_tocantins(self):
        estaduais = [n for n in self.normas.values() if n["fonte"].startswith(("Semarh", "Naturatins"))]
        self.assertGreater(len(estaduais), 500)
        for n in estaduais:
            self.assertNotRegex(n["ementa"], r"(?i)^(\W|de \d|doe\b|\d+ de )|\.pdf|^\d{3}\b", n["id"])
            self.assertNotRegex(n["titulo"], r"nº 0\b", n["id"])
            self.assertTrue(n["data"] or not n["numero"], n["id"])
        for i, s in {"to-decreto-2432-2005": "revogada", "to-coema-resolucao-73-2017": "revogada", "to-coema-resolucao-27-2011": "revogada",
                     "to-naturatins-portaria-44-2017": "revogada", "to-lei-3804-2021": "nao_informada", "to-cerh-resolucao-154-2025": "nao_informada"}.items():
            self.assertEqual(self.situacao(i), s, i)
        # Mesma norma em duas fontes vira uma só; ato conjunto tem numeração própria.
        chaves = Counter((n["orgao"], n["tipo"], n["numero"], n["data"][:4], "Conjunta" in n["titulo"]) for n in self.normas.values() if n["esfera"] == "estadual" and n["numero"])
        self.assertEqual([c for c, q in chaves.items() if q > 1], [])

    def test_orientacoes_e_normas_operacionais(self):
        visiveis, internos = self.resumo["publicas"]["tipo"], self.resumo["todas"]["tipo"]
        self.assertGreater(sum(visiveis["Orientação"]), 50)
        self.assertIn("Norma de Execução", visiveis)
        self.assertGreaterEqual(sum(internos["Norma Operacional"]), 9)
        ids = {l[0] for l in self.publicas}
        self.assertTrue([i for i in ids if "Orientação Jurídica-Normativa nº 52/2015" == self.normas[i]["titulo"]])

    def test_atos_distintos_nao_sao_juntados(self):
        for i in ("conama-resolucao-1-1986", "conama-resolucao-1-a-1986", "conama-resolucao-2-1993", "conama-resolucao-2-a-1993",
                  "decreto-2619-1998"):
            self.assertIn(i, self.normas)
        self.assertIn("perigosos", self.normas["conama-resolucao-1-a-1986"]["ementa"])
        # O título da fonte traz 6.578, mas o link oficial é o da Lei 6.607: é a mesma lei.
        self.assertNotIn("lei-6578-1978", self.normas)

    def test_leis_que_criaram_os_orgaos_aparecem_por_padrao(self):
        for i in ("lei-7735-1989", "lei-11516-2007", "lei-9984-2000", "decreto-lei-289-1967"):
            self.assertIn(i, [l[0] for l in self.publicas])

    def test_selecao_historica_do_senado(self):
        for i in ("lei-601-1850", "lei-3311-1886", "decreto-8843-1911", "decreto-4421-1921", "decreto-23672-1934", "decreto-1713-1937",
                  "lei-6453-1977", "lei-7803-1989", "decreto-legislativo-2-1994"):
            self.assertIn(i, [l[0] for l in self.publicas])

    def test_nenhum_link_sem_destino(self):
        self.assertEqual([n["id"] for n in self.normas.values() if n["link"].endswith("=")], [])

    def test_correcoes_feitas_a_mao(self):
        for c in json.loads((PASTA.parent.parent / "dados/curadoria/correcoes.json").read_text(encoding="utf-8"))["itens"]:
            self.assertIn("conferido à mão", self.normas[c["id"]]["detalhe"])

    def test_nenhum_cpf_publicado(self):
        for arquivo in [*PASTA.glob("*.json"), *(PASTA.parent.parent / "dados").rglob("*.json")]:
            self.assertNotRegex(arquivo.read_text(encoding="utf-8"), r"\b\d{3}\.\d{3}\.\d{3}-\d{2}\b", arquivo.name)

    def test_municipios_do_tocantins_contam_e_outros_estados_nao(self):
        municipios, estados, temas = self.resumo["municipios"], self.resumo["estados"], set(self.resumo["temas"])
        dono = lambda i: (re.match("([a-z]+)--", i) or [None, ""])[1]
        locais = [n for n in self.publicas if n[5] == "municipal"]
        por_municipio = Counter(dono(n[0]) or "palmas" for n in locais)
        self.assertEqual(sum(self.resumo["publicas"]["esfera"]["municipal"]), len(locais))
        self.assertGreater(len(locais), 140)
        for chave, m in municipios.items():
            self.assertEqual(m["total"] or 0, por_municipio[chave], chave)  # vazio: portal ainda sem leitura
        self.assertEqual(len(estados), 26)  # todos os estados e o DF, menos o Tocantins
        self.assertFalse([i for i in self.normas if dono(i) in estados])
        contados = set()
        for arquivo in sorted((PASTA / "locais").glob("*.json")):
            normas = json.loads(arquivo.read_text(encoding="utf-8"))
            self.assertEqual(estados[arquivo.stem]["total"], len(normas))
            for n in normas:
                self.assertEqual((dono(n[0]), n[5]), (arquivo.stem, "estadual"))
                self.assertTrue(n[1].endswith(")") and n[2] and set(n[9]) <= temas, n)
                self.assertRegex(n[10], r"^(https://[^/]+\.(gov|leg)\.br/|$)")  # vazio: a fonte não informa link
                self.assertNotIn(n[0], contados)
                contados.add(n[0])
        self.assertGreater(len(contados), 1000)
        for l in [*estados.values(), *(m for c, m in municipios.items() if c != "palmas")]:
            self.assertTrue(l["link"].startswith("https://"))

    def test_trilha(self):
        normas = [n for m in self.estudo["trilha"] for n in m["normas"]]
        self.assertTrue(30 <= len(normas) <= 40, len(normas))
        for n in normas:
            self.assertTrue(n["resumo"] and n["observe"])

    def test_documentos(self):
        grupos = self.estudo["documentos"]
        self.assertEqual({g["ambito"] for g in grupos}, {"mundo", "brasil"})
        itens = [d for g in grupos for d in g["itens"]]
        self.assertEqual(len(itens), len({d["titulo"] for d in itens}))
        for g in grupos:
            datas = [d["data"] for d in g["itens"]]
            self.assertEqual(datas, sorted(datas), g["grupo"])  # do mais antigo ao mais recente
        for d in itens:
            self.assertRegex(d["data"], r"^\d{4}(-\d{2}){0,2}$")
            self.assertTrue(d.get("url") or d.get("norma") or "biblioteca" in d["texto"], d["titulo"])
            self.assertIn(d["valor"], ("lei", "pendente", "compromisso", "sociedade", "estudo", "plano", "manual"))
            if d.get("url"):
                self.assertRegex(d["url"], r"^https?://\S+$")
            if d.get("norma"):
                self.assertIn(d["norma"], self.estudo["normas"])

    def test_zoneamentos(self):
        lista = self.estudo["zoneamentos"]
        item = next(d for g in self.estudo["documentos"] for d in g["itens"] if d.get("lista") == "zoneamentos")
        self.assertIn(f"reúne {len(lista)} zoneamentos", item["texto"])
        self.assertEqual(sum(z["lugar"] == "Tocantins" for z in lista), 2)
        locais = {n[0] for f in (PASTA / "locais").glob("*.json") for n in json.loads(f.read_text(encoding="utf-8"))}
        for z in lista:
            self.assertTrue(z["nome"] and z["escala"] and 1990 <= z["ano"] <= 2026, z)
            for nome, *norma in z["atos"]:
                self.assertRegex(nome, r"nº [\d.]+/\d{4}$")
                self.assertTrue(set(norma) <= locais | set(self.normas), nome)

    def test_cadeias_de_revogacao_registradas(self):
        for c in self.estudo["linha"]["cadeias"]:
            for antiga, nova in zip(c["normas"], c["normas"][1:]):
                self.assertIn(antiga, [r[1] for r in self.normas[nova]["relacoes"] if r[0].startswith("revoga")], c["tema"])


if __name__ == "__main__":
    unittest.main()
