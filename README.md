# a-Cervo

Painel e repositório da legislação ambiental brasileira para estudantes de Engenharia Ambiental. Reúne normas federais, do Tocantins e de seus municípios, com busca, filtros, trilha de estudo, linha do tempo, glossário e citação em ABNT. Uma seção de documentos traz tratados, declarações, relatórios, planos e manuais que não são leis, do mundo e do Brasil. Traz também os projetos de lei ambientais em discussão, com os canais para o estudante participar. Cada pessoa pode guardar normas favoritas, sem login: a lista fica no navegador dela e vai para outro aparelho por um link. Quem quiser pode entrar com a conta Google para ter a mesma biblioteca, com anotações, em qualquer aparelho (em teste). Os textos abrem em um modal, por cima da página, quando o site oficial permite; os demais abrem em outra aba. A lista de endereços que permitem está em `site/js/comum.js` (`ABRE_NO_MODAL`).

Idealizado por Gil Pereira, acadêmico de Engenharia Ambiental da UFT. Não é um instrumento oficial da Universidade Federal do Tocantins nem tem vínculo com órgãos públicos. O conteúdo é público e pode ser usado; ao usar, mencione o a-Cervo.

Confirme sempre a situação da norma no texto oficial.

## Como publicar (uma vez só)

1. Junte este código ao branch `main`. A atualização semanal só roda a partir dele.
2. Em **Settings > General**, torne o repositório público. O GitHub Pages gratuito exige isso.
3. Em **Settings > Pages**, no campo *Source*, escolha **GitHub Actions**.
4. Em **Actions > Atualizar e publicar**, clique em **Run workflow**.

O endereço da plataforma aparece ao fim da execução. Depois disso, tudo é refeito toda segunda-feira de madrugada.

## Como abrir no computador

```bash
python3 scripts/gerar.py
```

```bash
python3 -m http.server 8000 --directory site
```

Abra `http://localhost:8000`. Abrir o `index.html` direto da pasta não funciona, porque o navegador bloqueia a leitura dos dados.

## Como o uso é medido

A plataforma conta as visitas no [GoatCounter](https://www.goatcounter.com/), sem cookies e só em totais. O código está em `site/js/medir.js`: `CODIGO` guarda o nome da conta (o começo de `https://NOME.goatcounter.com`) e, vazio, desliga tudo. Só o endereço publicado no GitHub Pages é contado.

No painel do GoatCounter, o campo de filtro separa os números pelo começo do nome:

- `/norma/`: normas mais abertas; os outros nomes com `/` são as páginas;
- `busca`: palavras buscadas, com `sem resultado` nas que não acharam nada;
- `documento`, `site externo`, `filtro`, `favoritou`, `citação`, `planilha`, `reportou erro` e `sugeriu termo`: o que as pessoas fizeram.

Para o painel mostrar os estados do Brasil, inclua `BR` na lista de países com região, nas configurações de coleta. Deixe desligada a opção de guardar cada visita em separado: o texto de "Sobre os dados" promete que só os totais ficam guardados. Quem mudar o que é contado precisa mudar também esse texto.

Links de divulgação podem levar o nome da campanha: `?utm_campaign=sala`.

## A conta opcional

Quem entra com o Google guarda normas, documentos e anotações no [Supabase](https://supabase.com/). A consulta não depende disso: se o serviço parar, só a conta fica fora do ar.

- **Aberta a todos:** `ABERTA = true` em `site/js/conta.js`. Para esconder o login em uma emergência, mude para `false`: ele passa a aparecer só no navegador que abriu a plataforma uma vez com `?conta=teste`.
- **Banco:** os roteiros de `banco/` criam as tabelas e as regras de acesso. Rode cada um, em ordem, no SQL Editor do Supabase, antes de publicar a versão que os usa.
- **Administração:** só quem está na tabela `administradores` vê a tela. A inclusão é feita no SQL Editor, com o e-mail da conta Google da pessoa, que precisa já ter entrado uma vez.
- **Termos aceitos:** a coleta semanal busca os termos sugeridos e aceitos, sem o nome de ninguém, e grava em `dados/brutos/termos.json`. O `gerar.py` os junta ao glossário e deixa de fora os repetidos.
- **Chaves:** o endereço e a chave `sb_publishable_…` são públicos. A chave `sb_secret_…`, a senha do banco e o segredo do Google nunca entram neste repositório.
- **Aviso de privacidade:** o texto está em `site/index.html`. Ao mudar o que ele diz, mude também `AVISO` em `site/js/conta.js`, que registra a versão aceita por cada pessoa.

O teste `node testes/conta.cjs` percorre as telas com um serviço imitado e não envia nada para fora.

## Como está organizado

| Pasta | Conteúdo |
|---|---|
| `scripts/coletar.py` | Lê as fontes oficiais e grava em `dados/brutos/`. Se uma fonte falha, mantém os dados anteriores. |
| `scripts/lugares.py`, `scripts/locais.py` | Municípios do Tocantins e outros estados: a lista dos lugares, com o portal oficial de cada um, e a leitura deles. |
| `scripts/natureza.py` | Unidades de conservação e espécies ameaçadas: a leitura dos dados abertos e a ligação com as normas. |
| `scripts/gerar.py` | Junta as repetidas, liga as normas entre si, classifica por tema e grava `site/dados/`. |
| `dados/curadoria/` | O que é escrito à mão: trilha, glossário, linha do tempo, disciplinas, apelidos, normas da ABNT, tratados e documentos (`documentos.json`), a lista de zoneamentos (`zoneamentos.json`) e normas sem fonte automática. |
| `site/` | A plataforma, em HTML, CSS e JavaScript puros. Não há etapa de compilação. |
| `site/js/ajuda.js` | A ajuda guiada da página inicial. Os passos e seus textos ficam na lista `PASSOS`. |
| `site/js/conta.js`, `site/js/telas-conta.js` | A conta opcional: os pedidos ao serviço e as telas. |
| `banco/` | Tabelas e regras de acesso da conta, para rodar no Supabase. |
| `testes/` | Conferência dos dados, das funções e da plataforma no navegador. |

Para corrigir um resumo ou incluir uma norma de Palmas, edite o arquivo certo em `dados/curadoria/`. O `gerar.py` avisa se uma norma citada não existir na base.

### Corrigir uma norma à mão

Os botões "Reportar erro" abrem um e-mail pronto, com o código da norma. Depois de conferir o aviso numa fonte oficial, acrescente um item em `dados/curadoria/correcoes.json`. A correção vale sobre os dados coletados e não se perde na atualização semanal:

```json
{"id": "lei-0000-0000", "situacao": "revogada", "nota": "Revogada pela Lei nº ...", "fonte": "https://www.planalto.gov.br/...", "conferido_em": "2026-12-28"}
```

## Fontes

Ministério do Meio Ambiente (Painel de Legislação; se ele falhar, a planilha anual de dados abertos), Senado Federal, CONAMA, CNRH, ANA, ANM, Anvisa, Assembleia Legislativa do Tocantins, Semarh do Tocantins (com as resoluções do COEMA e do CERH) e Naturatins. Os limites de cada uma estão na página **Sobre os dados** da plataforma.

As normas de Palmas são incluídas à mão em `dados/curadoria/outras.json`, porque os sites da Prefeitura, do Diário Oficial e da Câmara recusam consulta automática. Elas **não** entram na atualização semanal. O mesmo arquivo guarda nove atos que criaram unidades de conservação do Tocantins e resumos de algumas normas estaduais; quando a norma também vem da coleta, prevalecem a ementa e o link oficiais.

### Municípios do Tocantins e outros estados

As normas dos **municípios do Tocantins** entram no acervo e na contagem da esfera municipal. Vêm do portal da câmara ou, quando ela não oferece as leis para consulta, do portal da prefeitura. Atos de rotina ficam entre os internos. O filtro "Município do Tocantins" mostra um só.

Cada município tem uma linha em `scripts/lugares.py`, no grupo do sistema que o portal dele usa. Os leitores de cada sistema estão em `scripts/portais.py`; o do SAPL, em `scripts/locais.py`. Quem está no grupo "Sem coleta" aparece só com o link oficial: quando o portal passar a aceitar consulta, basta mover a linha para o grupo certo.

As normas de **outros estados** ficam na página `#estados`, em busca à parte, e **não** entram na contagem. Cada estado tem um arquivo em `site/dados/locais/`, baixado só quando alguém o escolhe. Estados sem consulta automática aparecem com o link do portal oficial.

A coleta lê devagar, porque os sistemas limitam as consultas. Toda semana, os portais que não ordenam por alteração têm só as páginas mais recentes relidas, e a leitura completa se repete a cada 28 dias. Se um lugar recusar, os dados anteriores dele são mantidos e a próxima atualização tenta de novo.

### Unidades de conservação e espécies ameaçadas

Vêm dos dados abertos do Ministério do Meio Ambiente, com licença Creative Commons Atribuição, e ficam nas páginas `#unidades` e `#especies`. Não entram na contagem das normas. Cada unidade é ligada ao ato que a criou pelo número, pela data e pelo nome; os decretos sem número que criaram unidades federais são trazidos do Senado só por causa dela. Quando o cadastro traz o ato errado, a correção fica em `dados/curadoria/unidades.json`.

O ato que não está no acervo é procurado em três lugares:

- `estados_atos` (em `scripts/criacao.py`) pergunta pelo número da lei ou do decreto aos portais de Alagoas, Distrito Federal, Minas Gerais, Paraná, Pernambuco e São Paulo. O que é achado entra na busca de outros estados.
- `unidades_atos` (em `scripts/natureza.py`) lê a ficha pública de cada unidade no cadastro e guarda onde está a cópia do ato ou o endereço informado pelo órgão gestor. A cada semana são relidas 900 fichas.
- `municipios_atos` (em `scripts/criacao.py`) cuida das unidades municipais que continuam sem cópia e sem endereço. Pergunta pelo número da lei ou do decreto ao sistema da câmara (`sapl.cidade.uf.leg.br`) e ao portal de acesso à informação da prefeitura (`acessoainformacao.cidade.uf.gov.br`), quando eles existem e o `robots.txt` permite. O ato só é aceito se o número, o ano e o assunto baterem e se a data ou o nome da unidade confirmar. O que não foi achado é procurado de novo a cada 28 dias.

Os atos municipais conferidos em outros portais oficiais ficam em `enderecos`, no arquivo `dados/curadoria/unidades.json`: código da unidade no cadastro e endereço da página.

As listas de espécies só trazem nomes científicos. Os nomes populares e a portaria de cada lista estão em `dados/curadoria/especies.json`. Quando sai uma lista nova, a execução em **Actions** avisa que falta conferir a portaria.

## O que continua manual

Estes arquivos de `dados/curadoria/` não mudam sozinhos e pedem revisão de tempos em tempos: `outras.json` (Palmas e casos avulsos), `abnt.json`, `documentos.json`, `zoneamentos.json`, `linha.json`, `trilha.json`, `disciplinas.json`, `glossario.json`, `especies.json` e `apelidos.json`. As correções vindas de "Reportar erro" vão em `correcoes.json`.

Os projetos de lei vêm da Câmara dos Deputados (tema Meio Ambiente), do Senado, da Assembleia Legislativa do Tocantins e da Câmara Municipal de Palmas, e são atualizados toda semana. Ficam em página própria e não entram na contagem das normas. A plataforma não toma posição sobre nenhum deles.

## Testes

```bash
python3 -m unittest testes/test_dados.py testes/test_portais.py testes/test_natureza.py testes/test_termos.py
```

```bash
node --test testes/funcoes.test.mjs
```

```bash
node testes/navegador.cjs
```

O último precisa do pacote `playwright`. Se uma norma da trilha for revogada, a plataforma mostra a nova situação e a execução em **Actions** exibe um aviso para que alguém reveja a trilha.

## Licenças

A fonte Figtree usa a SIL Open Font License (`site/fontes/LICENCA-figtree.txt`).
