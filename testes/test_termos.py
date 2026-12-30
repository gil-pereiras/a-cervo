"""Termos sugeridos por quem usa a plataforma: da coleta ao glossário, sem acessar a internet."""
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import coletar
import gerar

GLOSSARIO = [["APP (Área de Preservação Permanente)", "Definição.", []]]


def juntar(*itens):
    lidos = {"itens": [{"id": n, "norma": "", "texto": "Uma definição com tamanho bom.", **i} for n, i in enumerate(itens)]}
    with mock.patch.object(gerar, "ler_json", lambda *a: lidos), mock.patch("builtins.print"):
        return gerar.termos_aceitos(GLOSSARIO, {"lei-1": {}})


class Termos(unittest.TestCase):
    def test_entra_marcado_e_com_a_norma_que_existe(self):
        self.assertEqual(juntar({"titulo": "Jusante", "norma": "lei-1"}, {"titulo": "Montante", "norma": "sumiu"}),
                         [["Jusante", "Uma definição com tamanho bom.", ["lei-1"], 1], ["Montante", "Uma definição com tamanho bom.", [], 1]])

    def test_fica_de_fora_o_repetido_e_o_fora_do_padrao(self):
        self.assertEqual(juntar({"titulo": "app"}, {"titulo": "Área de preservação permanente"}, {"titulo": "<b>x</b>"}, {"titulo": "a" * 61},
                                {"titulo": "Link", "texto": "Veja em https://exemplo.br agora"}), [])
        self.assertEqual(len(juntar({"titulo": "Jusante"}, {"titulo": "JUSANTE"})), 1)

    def test_sem_arquivo_nao_muda_nada(self):
        with mock.patch.object(gerar, "ler_json", lambda *a: None):
            self.assertEqual(gerar.termos_aceitos(GLOSSARIO, {}), [])

    def test_coleta_usa_so_a_chave_publica(self):
        with mock.patch.object(coletar, "baixar", return_value=json.dumps([{"id": 1, "titulo": " Jusante ", "texto": "Lado do rio.", "norma": None}]).encode()) as b:
            self.assertEqual(coletar.termos(False)[0], [{"id": 1, "titulo": "Jusante", "texto": "Lado do rio.", "norma": ""}])
        self.assertTrue(b.call_args.args[0].endswith("/rest/v1/rpc/termos_aceitos"))
        self.assertTrue(b.call_args.kwargs["cabecalhos"]["apikey"].startswith("sb_publishable_"))


if __name__ == "__main__":
    unittest.main()
