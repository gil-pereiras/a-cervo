"""Leitores dos portais: exemplos curtos do formato de cada um, sem acessar a internet."""
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import portais
from lugares import ESTADOS, MUNICIPIOS


def ler(servico, pagina, **lugar):
    with mock.patch.object(portais, "_calma", lambda sistema, url, *a, **k: pagina(url) if callable(pagina) else pagina):
        return portais.LEITORES[servico]({"site": "https://www.exemplo.to.gov.br", "link": "https://www.exemplo.to.gov.br/?meio=1", **lugar}, None)[0]


class Portais(unittest.TestCase):
    def test_todo_servico_tem_leitor(self):
        import locais
        for l in [*MUNICIPIOS.values(), *ESTADOS.values()]:
            self.assertTrue(l.get("servico") is None or l["servico"] in locais.PROPRIOS, l["nome"])
        self.assertEqual(len(MUNICIPIOS), 138)  # com Palmas, os 139 municípios do Tocantins

    def test_titulo_abreviado(self):
        self.assertEqual(portais._titulo("Lei Ord. nº 10.142, de 19/12/2016"), ("Lei Ordinária", "10142", "2016", "2016-12-19"))

    def test_tabela_da_prefeitura(self):
        linha = "<tr><td>{}</td><td>11/06/2026</td><td>ADM</td><td>{}</td><td>{}</td></tr>"
        pagina = '<div id="tabelaExportLegislacao"><table>' + linha.format("971/2026", "Lei Municipal", "Institui a Política Municipal de Meio Ambiente") + linha.format("5/2026", "Portaria", "Licença ambiental") + linha.format("7/2026", "Lei Municipal", "Denomina rua") + "</table></div>"
        [n] = ler("tabela", pagina)
        self.assertEqual((n["numero"], n["ano"], n["data"]), ("971", "2026", "2026-06-11"))
        self.assertTrue(n["link"].endswith("&numero=971%2F2026"))

    def test_publicacoes_da_prefeitura(self):
        [n] = ler("publicacoes", '<a class="x" href="https://a/legislacao/?let_codigo=9"><strong>Decreto <i></i></strong></a> Número: <strong>0015</strong> Data: <strong>08/04/2026</strong> <hr><div>(Conselho)</div><div>Nomeia o Conselho Municipal de Meio Ambiente</div><hr><a href="https://a/legislacao/detalhe/735">')
        self.assertEqual((n["tipo"], n["numero"], n["link"]), ("Decreto", "0015", "https://www.exemplo.to.gov.br/legislacao/detalhe/735"))

    def test_atos_em_cartoes(self):
        cartao = '<span>30/12/2024</span><span>LEI</span><p>Histórico</p><p>Cria a taxa de coleta de resíduos sólidos.</p><p>Ver anexos (1)</p><p>Lei Nº 1.112-2024 de 30 de dezembro.pdf</p><a href="https://x/storage/pautas/18/abc.pdf">'
        [n] = ler("atos", lambda url: cartao if "tipo=" in url else '<option value="243" >LEI</option><option value="245" >PROJETO DE LEI</option>', lista="atos")
        self.assertEqual((n["numero"], n["ano"], n["ementa"]), ("1112", "2024", "Cria a taxa de coleta de resíduos sólidos."))

    def test_atos_de_pessoal_ficam_de_fora(self):
        from comum import ato_de_pessoal
        for fora in ("Conceder Licença para Tratamento de Saúde ao Servidor FULANO, lotado na Secretaria de Saneamento", "Nomear FULANA para o cargo de Secretária de Meio Ambiente", "Dispõe sobre a exoneração do chefe de meio ambiente"):
            self.assertTrue(ato_de_pessoal(fora), fora)
        for dentro in ("Nomeia os membros do Conselho Municipal de Meio Ambiente", "Designa área para o aterro sanitário", "Altera os limites da Área de Proteção Ambiental", "Dispõe sobre a licença ambiental de atividades"):
            self.assertFalse(ato_de_pessoal(dentro), dentro)

    def test_pagina_sem_normas_e_falha(self):
        # Portal que mudou de formato não pode apagar o que já foi lido.
        with self.assertRaises(RuntimeError):
            ler("tabela", "<p>Em manutenção</p>")


if __name__ == "__main__":
    unittest.main()
