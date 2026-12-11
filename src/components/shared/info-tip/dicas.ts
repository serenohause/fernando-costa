/*
  O TEXTO DE CADA DICA "i" — o inventário aprovado de prototypes/dicas.html,
  palavra por palavra (93 dicas). Cada frase segue a regra do código que
  calcula o número; mudar a regra é mudar a frase aqui.

  `rotulo` é o que o leitor de tela anuncia ("Sobre: <rotulo>") quando quem usa
  não passa um `label` próprio.

  Ajustes sobre o inventário, decididos com o usuário:
  - `pl-ganho30`: "Ganho (30 dias)" fica fixo em 30 dias; a linha cinza diz que
    não segue o período.
  - `pl-ticket`: o cartão do Pipeline virou "Ticket médio das ganhas" (o do
    Painel Comercial continua "Ticket médio", das ativas com valor).
*/
export type Dica = {
  rotulo: string
  texto: string
  /* A linha cinza: "Período: …", "Segue a busca e os Filtros"… */
  meta?: string
}

export const DICAS = {
  /* Visão Geral (/Dashboard) */
  'vg-atraso': { rotulo: 'Contas em atraso', texto: 'Parcelas a receber com vencimento antes de hoje que ainda não foram pagas. O valor é a soma delas.', meta: 'Escritório todo · não segue o período' },
  'vg-risco': { rotulo: 'Projetos em risco', texto: 'Projetos ativos com pelo menos uma tarefa atrasada no Fluxo do Projeto.', meta: '"de N ativos": fora concluídos, suspensos e finalizados · não segue o período' },
  'vg-paradas': { rotulo: 'Negociações paradas +30 dias', texto: 'Negociações ativas sem nenhuma alteração há mais de 30 dias. O valor é a soma do valor estimado.', meta: 'Não segue o período' },
  'vg-recebido': { rotulo: 'Recebido', texto: 'Parcelas a receber pagas, pela data do pagamento dentro do período.', meta: 'Seta: comparado ao mesmo trecho do período anterior' },
  'vg-vencendo': { rotulo: 'Vencendo no mês', texto: 'Tudo o que vence no período, pago ou não.', meta: 'Período: pela data de vencimento' },
  'vg-pago': { rotulo: 'Pago', texto: 'Contas a pagar quitadas, pela data do pagamento dentro do período.', meta: 'Seta verde quando cai: gastar menos é melhor' },
  'vg-resultado': { rotulo: 'Resultado (recebido − pago)', texto: 'Recebido menos Pago no período, os dois pela data do pagamento.', meta: 'O que só venceu e não foi pago não entra' },
  'vg-fluxo': { rotulo: 'Fluxo de caixa', texto: 'Recebido e pago em cada mês, pela data do pagamento, nos 6 meses que terminam no período escolhido.', meta: 'Mês em andamento: até hoje, em trecho tracejado' },
  'vg-contratos': { rotulo: 'Contratos fechados', texto: 'Contratos com data de assinatura no período, menos os em negociação e os rescindidos.' },
  'vg-valor-fechado': { rotulo: 'Valor fechado', texto: 'Soma do valor total dos contratos fechados no período.', meta: 'Mesma regra de Contratos fechados' },
  'vg-conversao': { rotulo: 'Conversão', texto: 'Das negociações fechadas no período, a parte que foi ganha: ganhas ÷ (ganhas + perdidas).', meta: 'Período: pela data de fechamento · sem fechamento, mostra —' },
  'vg-etapas': { rotulo: 'Projetos por etapa', texto: 'Todos os projetos da lista, cada um em uma etapa só: Finalizado (concluído ou na fase Finalizado), Não iniciado, e Em andamento para o resto.', meta: 'Suspensos contam em Em andamento · não segue o período' },
  'vg-entregas': { rotulo: 'Próximas entregas · 15 dias', texto: 'Tarefas não concluídas com prazo nos próximos 15 dias, da mais próxima para a mais distante.', meta: 'A lista mostra até 10; o número conta todas' },
  /* Painel Executivo (/DashboardExecutivo) */
  'ex-risco': { rotulo: 'Em risco', texto: 'Projetos ativos com pelo menos uma tarefa atrasada no Fluxo do Projeto.', meta: 'Segue os filtros de projeto e colaborador · retrato de agora' },
  'ex-bloqueados': { rotulo: 'Bloqueados', texto: 'Projetos ativos com item obrigatório do checklist ainda em aberto.', meta: 'Segue os filtros de projeto e colaborador' },
  'ex-aguardando': { rotulo: 'Aguardando cliente', texto: 'Projetos ativos com tarefa aberta marcada como Aguardando Cliente.', meta: 'Segue os filtros de projeto e colaborador' },
  'ex-atrasadas': { rotulo: 'Atividades atrasadas', texto: 'Atividades não concluídas com prazo vencido no fim do período (hoje, no mês corrente). A janela lista as atividades.', meta: 'Segue o período e os filtros da tela' },
  'ex-sem-resp': { rotulo: 'Sem responsável', texto: 'Projetos ativos sem ninguém como responsável no card do Fluxo do Projeto.', meta: 'Segue os filtros da tela' },
  'ex-atencao': { rotulo: 'Precisa de atenção', texto: 'Projetos em risco ou bloqueados. Projeto nos dois casos aparece uma vez, como Bloqueado.', meta: 'Mais tempo parado primeiro' },
  'ex-parado-ha': { rotulo: 'Parado há', texto: 'Dias desde a última alteração no projeto, nas tarefas dele ou nos objetivos dessas tarefas.' },
  'ex-capacidade': { rotulo: 'Capacidade do time', texto: 'Atividades abertas de cada pessoa no fim do período; a parte vermelha são as atrasadas.', meta: 'Segue o período e os filtros · mais carregado primeiro' },
  'ex-fases': { rotulo: 'Distribuição por fase', texto: 'Projetos ativos pela fase atual no quadro, da maior para a menor. Fases sem projeto vão para a nota de baixo.', meta: 'Segue os filtros de projeto e colaborador' },
  'ex-progresso': { rotulo: 'Progresso dos projetos', texto: 'Cada projeto vale 100% quando todas as tarefas estão concluídas; senão, o percentual da fase mais avançada entre as tarefas.', meta: 'Progresso médio: média dos projetos ativos da lista' },
  'ex-prod-andamento': { rotulo: 'Em andamento', texto: 'Atividades já iniciadas e não concluídas no fim do período.' },
  'ex-prod-concluidas': { rotulo: 'Concluídas', texto: 'Atividades com data de conclusão dentro do período.' },
  'ex-prod-pct': { rotulo: 'Produtividade', texto: 'Das atividades com prazo no período, a parte que foi concluída.', meta: 'Seta em pontos percentuais' },
  /* Painel Comercial (/DashboardComercial) */
  'cm-ativas': { rotulo: 'Negociações ativas', texto: 'Negociações em andamento no funil neste momento.', meta: 'Não segue o período · seta: comparado a 30 dias atrás' },
  'cm-valor': { rotulo: 'Valor em negociação', texto: 'Soma do valor estimado das negociações ativas.', meta: 'Não segue o período · seta: comparado a 30 dias atrás' },
  'cm-ticket': { rotulo: 'Ticket médio', texto: 'Valor médio das negociações ativas que têm valor; as sem valor ficam fora da conta.', meta: 'Não segue o período · seta: comparado a 30 dias atrás' },
  'cm-risco': { rotulo: 'Em risco', texto: 'Negociações ativas com a previsão de fechamento vencida.', meta: 'Não segue o período · seta: comparado a 30 dias atrás' },
  'cm-funil': { rotulo: 'Funil por etapa', texto: 'Negociações ativas em cada etapa, com quantidade e valor estimado. Entre as barras, a parte que passou para a etapa seguinte nos últimos 12 meses.', meta: 'Com menos de 5 negociações na etapa, aparece "amostra pequena"' },
  'cm-paradas': { rotulo: 'Negociações paradas +30 dias', texto: 'Negociações ativas sem nenhuma alteração há mais de 30 dias.', meta: 'No Pipeline o aviso de parada começa em 5 dias' },
  'cm-parada-ha': { rotulo: 'Parada há', texto: 'Dias desde a última alteração na negociação.' },
  'cm-ganhas': { rotulo: 'Ganhas', texto: 'Negociações ganhas com data de fechamento no período. O valor é a soma do valor estimado.', meta: 'Período: pela data de fechamento' },
  'cm-perdidas': { rotulo: 'Perdidas', texto: 'Negociações perdidas com data de fechamento no período. O valor é a soma do valor estimado.', meta: 'Período: pela data de fechamento' },
  'cm-conversao': { rotulo: 'Taxa de conversão', texto: 'Ganhas ÷ (ganhas + perdidas), das fechadas no período.', meta: 'Sem nenhum fechamento no período, mostra —' },
  'cm-tempo': { rotulo: 'Tempo médio de fechamento', texto: 'Média de dias entre a entrada no funil e o fechamento, das negociações ganhas no período.', meta: 'Ganha sem data de entrada no funil fica fora da média' },
  'cm-ganho-perdido': { rotulo: 'Ganho x perdido', texto: 'Valor estimado ganho e perdido em cada mês, pela data de fechamento, nos 6 meses que terminam no período.', meta: 'Mês em andamento: até hoje' },
  /* Pipeline (/Negociacoes) */
  'pl-ativas': { rotulo: 'Negociações Ativas', texto: 'Negociações ativas da lista.', meta: 'Segue a busca, o período e os Filtros' },
  'pl-valor': { rotulo: 'Valor em Negociação', texto: 'Soma do valor estimado das negociações ativas da lista.', meta: 'Segue a busca, o período e os Filtros' },
  'pl-ganho30': { rotulo: 'Ganho (30 dias)', texto: 'Negociações ganhas com data de fechamento nos últimos 30 dias, e a soma do valor estimado delas.', meta: 'Segue a busca e os Filtros · não segue o período' },
  'pl-conversao': { rotulo: 'Taxa de Conversão', texto: 'Ganhas ÷ (ganhas + perdidas) da lista.', meta: 'Ganhas e perdidas: período pela data de fechamento' },
  'pl-ticket': { rotulo: 'Ticket médio das ganhas', texto: 'Valor médio das negociações ganhas da lista.', meta: 'Ganhas: período pela data de fechamento' },
  'pl-col-valor': { rotulo: 'Valor', texto: 'Valor estimado da negociação, informado no cadastro. Não é o valor do contrato.' },
  'pl-col-prob': { rotulo: 'Prob.', texto: 'Chance de fechar informada na negociação. "-" quando ninguém informou.' },
  'pl-col-prev': { rotulo: 'Previsão', texto: 'Data prevista de fechamento. Vencida, a negociação conta como Em risco no Painel Comercial.' },
  /* Recebíveis (/ContasReceber) */
  'rc-total': { rotulo: 'Total', texto: 'Soma de todas as parcelas da lista.', meta: 'Segue a busca, o período, o status e os Filtros' },
  'rc-recebido': { rotulo: 'Recebido', texto: 'Parcelas da lista já pagas.', meta: 'Período pela data escolhida: vencimento (padrão) ou pagamento' },
  'rc-previsto': { rotulo: 'Previsto', texto: 'Parcelas da lista não pagas que ainda não venceram.', meta: 'Segue a busca, o período, o status e os Filtros' },
  'rc-atraso': { rotulo: 'Em atraso', texto: 'Parcelas da lista não pagas com vencimento antes de hoje (dia de Brasília).', meta: 'Segue a busca, o período, o status e os Filtros' },
  'rc-status': { rotulo: 'Status', texto: 'Em cima, a situação da parcela; embaixo, a da cobrança no Asaas, quando há uma.' },
  /* Contas a Pagar (/ContasPagar) */
  'cp-total': { rotulo: 'Total', texto: 'Soma de todas as contas da lista.', meta: 'Segue a busca, o período, o status e os Filtros' },
  'cp-pago': { rotulo: 'Pago', texto: 'Contas da lista já pagas.', meta: 'Período pela data escolhida: vencimento (padrão) ou pagamento' },
  'cp-previsto': { rotulo: 'Previsto', texto: 'Contas da lista não pagas que ainda não venceram.', meta: 'Segue a busca, o período, o status e os Filtros' },
  'cp-atraso': { rotulo: 'Em atraso', texto: 'Contas da lista não pagas com vencimento antes de hoje (dia de Brasília).', meta: 'Segue a busca, o período, o status e os Filtros' },
  /* Minhas Atividades (/MinhasAtividades) */
  'ma-hoje': { rotulo: 'Atividades de Hoje', texto: 'Suas atividades com prazo hoje.', meta: 'Inclui as já concluídas' },
  'ma-exec': { rotulo: 'Em Execução', texto: 'Suas atividades com status Em andamento.' },
  'ma-atraso': { rotulo: 'Em Atraso', texto: 'Suas atividades não concluídas com prazo antes de hoje.' },
  'ma-semana': { rotulo: 'Concluídas na Semana', texto: 'Suas atividades concluídas nos últimos 7 dias.', meta: 'Não é a semana do calendário' },
  /* Atividades (/Atividades) */
  'at-col-fim': { rotulo: 'Data Finalização', texto: 'É o prazo da atividade, não o dia em que ela foi concluída. Fica vermelha quando venceu.' },
  /* Relatório de Produtividade (/RelatorioProdutividade) */
  'rp-total': { rotulo: 'Total de Atividades', texto: 'Atividades concluídas no período, pela data de conclusão.', meta: 'Segue o período e os Filtros' },
  'rp-tempo': { rotulo: 'Tempo Total', texto: 'Soma do tempo entre o início e a conclusão de cada atividade.', meta: 'Segue o período e os Filtros' },
  'rp-medio': { rotulo: 'Tempo Médio', texto: 'Tempo total dividido pelo número de atividades.', meta: 'Segue o período e os Filtros' },
  'rp-atraso': { rotulo: 'Taxa de Atraso', texto: 'Parte das concluídas que terminou depois do fim do dia do prazo.', meta: 'Segue o período e os Filtros' },
  'rp-ranking': { rotulo: 'Produtividade por Colaborador', texto: 'Cada pessoa com as atividades que concluiu no período, quem concluiu mais primeiro.', meta: 'Atividade sem responsável fica em "Sem responsável"' },
  'rp-col-exec': { rotulo: 'Tempo Execução', texto: 'Tempo entre o início e a conclusão da atividade.' },
  'rp-col-prazo': { rotulo: 'Status Prazo', texto: 'Atrasada quando a conclusão veio depois do fim do dia do prazo.' },
  /* Detalhe do cliente (/CRM/:id) */
  'cl-projetos': { rotulo: 'Projetos', texto: 'Todos os projetos ligados a este cliente, em qualquer situação.' },
  'cl-faturado': { rotulo: 'Valor Total Faturado', texto: 'Soma das parcelas pagas do cliente, em todo o histórico.', meta: 'Inclui parcela paga que não aponta para projeto' },
  'cl-ticket': { rotulo: 'Ticket Médio', texto: 'Valor total faturado dividido pelo número de projetos.' },
  'cl-relacao': { rotulo: 'Status do Relacionamento', texto: 'Calculado pelos projetos e pagamentos do cliente.', meta: 'Sem projeto: Novo · 2 ou mais: Recorrente · com 1: Ativo se em desenvolvimento/aprovação ou pago há até 180 dias, senão Inativo' },
  'cl-col-faturado': { rotulo: 'Valor Faturado', texto: 'Parcelas pagas deste projeto.' },
  'cl-col-ultima': { rotulo: 'Última Atividade', texto: 'Data do último pagamento do projeto; sem pagamento, a última alteração nele.' },
  'cl-avencer': { rotulo: 'A vencer', texto: 'Parcelas do cliente não pagas que ainda não venceram.', meta: 'Segue o filtro da lista de baixo' },
  'cl-atraso': { rotulo: 'Em atraso', texto: 'Parcelas do cliente não pagas com vencimento antes de hoje (dia de Brasília).', meta: 'Segue o filtro da lista de baixo' },
  /* Orçamento por Cliente (/OrcamentoCliente (detalhe do checklist)) */
  'or-progresso': { rotulo: 'itens finalizados', texto: 'Itens aprovados ou cancelados sobre o total de itens do checklist.' },
  'or-estimado': { rotulo: 'Total Estimado', texto: 'Soma do valor estimado de todos os itens.' },
  'or-aprovado': { rotulo: 'Total Aprovado', texto: 'Soma do valor aprovado dos itens.' },
  'or-com-prev': { rotulo: 'Comissão Prevista', texto: 'Soma da comissão de cada item, calculada pelo sistema.' },
  'or-com-rec': { rotulo: 'Comissão Recebida', texto: 'Comissão só dos itens marcados como recebida.' },
  /* Janelas (fichas e recortes) (?ficha=…) */
  'jr-recebido': { rotulo: 'Recebido · Pago', texto: 'Soma do que foi pago, pela data do pagamento, no intervalo escrito acima.', meta: 'Conta o recorte inteiro; a busca da janela só filtra a lista' },
  'jr-previsto': { rotulo: 'Previsto · A vencer', texto: 'Soma do que não foi pago e ainda não venceu, no intervalo escrito acima.', meta: 'Conta o recorte inteiro; a busca da janela só filtra a lista' },
  'jr-atraso': { rotulo: 'Em atraso', texto: 'Soma do que não foi pago e venceu antes de hoje (dia de Brasília).', meta: 'Conta o recorte inteiro; a busca da janela só filtra a lista' },
  'jr-todas': { rotulo: 'Total', texto: 'Soma de tudo o que vence no intervalo escrito acima, pago ou não.', meta: 'Conta o recorte inteiro; a busca da janela só filtra a lista' },
  'jr-neg-ativas': { rotulo: 'Valor em negociação', texto: 'Soma do valor estimado das negociações desta lista.', meta: 'Conta o recorte inteiro; a busca da janela só filtra a lista' },
  'jr-neg-ganho': { rotulo: 'Valor ganho · Valor perdido', texto: 'Soma do valor estimado das negociações ganhas (ou perdidas) com fechamento no intervalo acima.', meta: 'Conta o recorte inteiro; a busca da janela só filtra a lista' },
  'jr-neg-fechado': { rotulo: 'Valor fechado', texto: 'Soma do valor estimado das ganhas e perdidas com fechamento no intervalo acima.', meta: 'Conta o recorte inteiro; a busca da janela só filtra a lista' },
  'jr-contratos': { rotulo: 'Valor fechado', texto: 'Soma do valor total dos contratos assinados no período, menos os em negociação e os rescindidos.', meta: 'Conta o recorte inteiro; a busca da janela só filtra a lista' },
  'jr-projetos': { rotulo: '(rótulo do recorte) · Progresso médio', texto: 'Projetos que entram na regra escrita no subtítulo; o progresso médio é a média deles.', meta: 'Conta o recorte inteiro; a busca da janela só filtra a lista' },
  'jr-ativ-atraso': { rotulo: 'Em atraso', texto: 'Atividades não concluídas com prazo vencido no dia escrito acima.', meta: 'Conta o recorte inteiro; a busca da janela só filtra a lista' },
  'jr-ativ-tempo': { rotulo: 'Tempo total', texto: 'Soma do tempo entre o início e a conclusão das atividades da lista.' },
  'jf-projeto': { rotulo: 'Financeiro', texto: 'Parcelas a receber deste projeto, em todo o histórico: recebido pela data do pagamento; previsto e em atraso pelo vencimento.' },
  'jf-colab': { rotulo: 'Atividades', texto: 'Abertas: não iniciadas e em andamento. Em atraso: abertas com prazo antes de hoje.' },
} satisfies Record<string, Dica>

export type DicaId = keyof typeof DICAS
