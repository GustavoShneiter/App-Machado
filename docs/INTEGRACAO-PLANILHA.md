# Planilha de caixa

A planilha de produção pertence a dionemachado0000@gmail.com.

[Abrir o fluxo de caixa](https://docs.google.com/spreadsheets/d/1kxn8fonORDOZVPbAA_fyytS6v8GtT8x58qmZ0Oy9OjE/edit).

## Operação

Menu → Relatórios → Planilha de caixa permite abrir, editar, baixar Excel, pausar a sincronização, vincular serviços e planos e retomar campos manuais.

A conexão foi preparada para 2026, com início em 19/11/2026. Uma fotografia dos dados do app no momento da conexão define o ponto de partida. A integração acrescenta as diferenças posteriores, preservando os valores já existentes na planilha.

O conector é instalado no Apps Script da conta proprietária, com acesso explícito ao identificador da planilha. Ele pode ser usado como projeto independente quando o editor de Extensões apresentar problemas com várias contas conectadas. Execute instalarMachado e autorize os acessos solicitados pelo Google. O acionador de aproximadamente um minuto consulta o servidor da Contabo com credencial exclusiva da unidade. A execução depende das permissões e dos limites do Google.

O código privado do conector contém uma credencial. Guarde-o em local privado. O app oferece gerar um novo conector, revogando o anterior.

## Dados automáticos

- Quantidades e valores dos serviços em atendimentos concluídos.
- Produtos incluídos nas comandas concluídas.
- Descontos e gorjetas.
- Vendas de pacotes, contabilizadas na venda. Resgates de sessões são excluídos para evitar uma nova receita.
- Repasses efetivamente pagos aos profissionais.

As despesas continuam nos campos manuais da planilha. Os planos históricos Prata, Ouro e Diamante permanecem nos meses copiados. Quando forem cadastrados no app, os vínculos podem ser reconhecidos pelo nome ou escolhidos na configuração.

A aba mensal de lançamentos reúne os serviços a partir de E, em ordem alfabética. Os planos aparecem na sequência, antes de Produtos. Um serviço ativo entra na próxima sincronização mesmo antes da primeira venda. A mudança vale para o mês em aberto e para janeiro do próximo arquivo anual já conectado. Meses encerrados conservam a ordem anterior. A aba **Conferência AAAA-MM** mostra os serviços em ordem alfabética e reúne os planos ao final. A lista usa referências às colunas mensais existentes. O total considera os preços cobrados em cada venda e os acréscimos registrados. O conector desativa somente os vínculos antigos de ajustes que consegue identificar.

## Prioridade manual

As células vinculadas usam a base histórica mais a contribuição do app. O conector atualiza somente sua base auxiliar. Substituir uma fórmula vinculada por um valor ou uma fórmula própria torna aquele campo manual. A sincronização registra os campos protegidos no app.

Retomar automático exige escolher explicitamente o campo na configuração. Para campos numéricos, a retomada mantém o valor atual e acrescenta as próximas diferenças. Fórmulas próprias e textos permanecem protegidos.

As páginas auxiliares _Machado Dados e _Machado Controle guardam os dados e os vínculos, respectivamente. Elas ficam ocultas para preservar a navegação diária.

Alterações manuais na planilha pertencem à planilha. Elas não alteram serviços, pagamentos ou registros históricos do banco do aplicativo.

## Verificação

O teste scripts/test-spreadsheet-sync.mjs executa o código real do conector em um adaptador de planilha para conferir histórico, repetição, preços, novos serviços, planos, prioridade manual, retomada, pausas e exclusões.

O teste de banco scripts/test-professional-payments.mjs também confere o esquema de integração, o ponto de partida e o isolamento por unidade em banco descartável.

A ativação real deve ser confirmada por uma execução bem-sucedida no Google e pelo horário de última sincronização apresentado no app.

## Ativação de produção

Em 19/11/2026, a conta proprietária autorizou o projeto Machado — Integração do Caixa. A instalação e a primeira execução agendada concluíram com sucesso. O servidor confirmou 475 campos vinculados, sem erros nem campos manuais inesperados.

As fórmulas geradas respeitam o separador brasileiro. Os resumos históricos de novembro e dezembro foram comparados aos valores originais e permaneceram iguais. Um teste real na célula futura e zerada DEZEMBRO!E34 confirmou a preservação de alteração manual e a retomada automática pelo servidor. Ao final, a fórmula e o valor zero foram restaurados, sem campos manuais nem solicitações de retomada pendentes. A última confirmação desse teste ocorreu às 11:45 de Brasília.

[Gerenciar o acionador Google](https://script.google.com/home/projects/1PEVG9fqtCYXozMtRnatJTxhJCF0dY8rQyPe2tSxTCDSyL85-rPsv5Qs5/triggers).


## Atualização de 20/11/2026

- Cada ano tem uma conexão independente. O seletor em Relatórios permite abrir 2026 ou 2027 sem revogar a credencial anterior.
- A sincronização inclui comandas abertas, itens adicionados/removidos e ajustes de desconto/gorjeta, sem depender do recebimento ou fechamento do caixa. Esses totais representam lançamentos, não somente dinheiro recebido.
- O intervalo do acionador Google continua sendo aproximadamente um minuto; não é uma transmissão instantânea.
- O cadastro de serviços e planos aparece em **Serviços e preços**. Mudanças de nome, preço, duração e situação são atualizadas sem reprecificar atendimentos já registrados. As tabelas de referência mensais preservam o histórico; diferenças dos preços cobrados continuam conciliadas por AJUSTES DO APP.
- Na virada do mês, as contribuições já publicadas ficam preservadas. Correções em registros de meses anteriores não recalculam as abas encerradas. O mês atual e os futuros continuam automáticos.
- Campos manuais, inclusive no cadastro de preços, permanecem protegidos. Ao retomar um campo de cadastro, o valor vigente do aplicativo volta a ser a referência.
- A planilha de 2027 usa cópias das abas originais de 2026, preservando formatação e organização. Os lançamentos e nomes de repasses são limpos, os calendários passam para 2027 e os blocos de despesas fixas, variáveis, manutenção e investimentos são removidos somente na cópia nova.
- O preparo anual só executa para um ano futuro, recusa lançamentos não zerados no destino e guarda marcadores para não repetir a cópia. As planilhas de origem não são alteradas.

Em 20/11, ambas as conexões foram confirmadas sem erros e sem campos manuais inesperados. O acionador compara a versão dos dados antes de reescrever a planilha; consultas sem mudanças apenas confirmam a conexão. Uma revisão completa periódica e toda mudança de origem reavaliam a proteção manual. Os testes cobrem também as datas convertidas automaticamente pelo Google.


## Atualização da conferência diária de dezembro de 2026

Este procedimento descreve a atualização do código. A publicação e a primeira execução no Google precisam de verificação própria.

### Leitura da conferência

- **G** soma pagamentos ativos por data de recebimento em São Paulo e vendas de convênios por data da venda. As parcelas de uma comanda dividida entram uma vez cada. Estornos, vendas de planos canceladas e resgates ficam fora dessa soma.
- **H** referencia o total diário da coluna TOTAL da aba mensal. **I** calcula H menos G. O sinal positivo indica que a planilha está acima dos recebimentos do período.
- Se as colunas J e K estiverem livres, **J** mostra serviços cobrados, convênios vendidos, produtos e acréscimos, deduzidos os descontos da publicação. **K** calcula H menos J. Uma diferença em K pode corresponder a um lançamento manual. Confira as células antes de concluir a causa.
- Uma diferença entre J e G pode refletir a data do atendimento, o dia de pagamento ou um caixa ainda aberto. A configuração da unidade determina quando os itens são publicados. O recebimento é apurado diretamente no banco. Se o cabeçalho em G indicar **Itens (R$)**, a versão do servidor ainda não enviou a referência independente.
- Use os títulos da linha 3, pois as letras mudam com o cadastro. O modelo histórico soma Produtos e Outros e deduz Descontos. O modelo anual com Saídas manuais deduz Descontos e Saídas manuais. Ao reordenar, o conector move quantidades, preços e fórmulas pelo serviço e atualiza os endereços em _Machado Controle. O lançamento manual do dia 11 permanece em Produtos na linha 14.
- A aba de conferência é atualizada no mês corrente quando a integração cobre o mês inteiro. Os meses encerrados ficam preservados. A expansão da lista de serviços desloca o resumo **Composição do app** em A:D e mantém o quadro diário em F:K. A planilha do Google é a fonte da exportação para Excel. O arquivo baixado representa o momento da exportação.

### Atualização da conexão existente

1. Testar em ambiente isolado com `node scripts/test-spreadsheet-sync.mjs`. Para o projeto autônomo do instalador, gerar o pacote com `node scripts/build-google-sheet-installer.mjs` e testar com `node scripts/test-google-sheet-installer.mjs`. O pacote criado em `.private/google-installer` serve ao instalador de novas unidades.
2. Antes da publicação autorizada, registrar uma versão recuperável da planilha e do Apps Script e confirmar o backup do servidor. Publicar a versão de `server/spreadsheets.mjs` que fornece `receipts` junto do arquivo `server/sheets-connector.gs`. A alteração do servidor por si só não atualiza um Apps Script já instalado.
3. Para a conexão histórica, abrir o projeto **Machado — Integração do Caixa** na conta proprietária pelo [painel de acionadores](https://script.google.com/home/projects/1PEVG9fqtCYXozMtRnatJTxhJCF0dY8rQyPe2tSxTCDSyL85-rPsv5Qs5/triggers). Confirmar a função agendada `sincronizarMachado` e os identificadores de 2026 e 2027. Manter a declaração privada `const MACHADO` completa, inclusive suas conexões, e atualizar o corpo do conector a partir de `const DATA_SHEET`. O marcador `/*MACHADO_CONNECTION*/` do repositório não contém as credenciais da conta. Não copiar as credenciais para mensagens, logs ou repositórios.
4. Salvar e executar `sincronizarMachado` uma vez. Manter um único acionador. Usar `instalarMachado` se faltar o acionador. Se o projeto encontrado usar `sincronizarUnidadesMachado`, trata-se do instalador autônomo. Nesse caso preservar as propriedades por usuário e atualizar o pacote gerado no próprio projeto autônomo.
5. Conferir o resultado nas execuções do Apps Script e o horário no app, em **Relatórios → Planilha de caixa**. Verificar a aba de conferência, os totais do mesmo intervalo, os campos manuais, as fórmulas do resumo e a próxima execução programada. O caso de referência em **DEZEMBRO, linha 14 de Produtos** (R14 na versão anterior) tem R$ 45,00 informados manualmente e R$ 5,00 no aplicativo. Preservar a edição e conferir os R$ 40,00 de diferença no dia 11, sem compensação financeira automática.
6. Se surgir erro, interromper o acionador afetado e conferir a execução antes de repetir a sincronização. Restaurar a versão anterior do código se necessário. Comparar qualquer restauração da planilha com os lançamentos posteriores ao backup para preservar as alterações feitas desde então.
