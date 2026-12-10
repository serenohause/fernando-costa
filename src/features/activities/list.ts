import { format, isBefore, parseISO, startOfDay } from 'date-fns'
import type { PriorityLevel } from '@/lib/enums'
import type { ActivityRow } from './types'

/*
  A ordenação, os filtros e os contadores das telas de atividades, fora do
  componente.

  UMA TRADUÇÃO VALE PARA O ARQUIVO INTEIRO: `start_date` e `end_date` são colunas
  `date` e chegam como "2026-07-20". O original faz `new Date(a.prazo_termino)`,
  que lê string só-data como MEIA-NOITE EM UTC — em qualquer fuso negativo,
  Goiânia inclusive, o prazo passa a valer um dia antes do gravado, e "atrasada"
  acende um dia cedo. `parseISO` lê como meia-noite LOCAL, que é a data gravada.
  É a mesma correção já registrada em src/lib/format.ts, e pelo mesmo motivo: não
  é ajuste de layout, é dado errado na tela.
*/

/* Atividades.jsx:44-49, usada como último critério de desempate. */
const PRIORITY_ORDER: Record<PriorityLevel, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
}

/*
  O PARÂMETRO É ESTRUTURAL, e não `ActivityRow`, desde o módulo 10: o Painel
  Executivo conta atividades atrasadas a partir de uma linha enxuta (sem os
  quatro embeds que as telas de atividade precisam). Exigir a linha inteira ali
  obrigaria o painel a baixar nome de colaborador, de coordenador, de projeto e
  de cliente para somar um número — ou a escrever a regra de atraso pela segunda
  vez, que é o que este arquivo existe para evitar.
*/
export function isOverdue(
  activity: Pick<ActivityRow, 'status' | 'end_date'>,
  now: Date = new Date(),
): boolean {
  if (activity.status === 'completed') return false
  return isBefore(parseISO(activity.end_date), startOfDay(now))
}

/* "Data Finalização" da tela gerencial é dd/MM (Atividades.jsx:402); as outras
   duas telas mostram dd/MM/yyyy, que é `formatDateBR` de src/lib/format.ts. */
export function formatDayMonth(value: string): string {
  try {
    return format(parseISO(value), 'dd/MM')
  } catch {
    return value
  }
}

/* ── Escopo ──────────────────────────────────────────────────────────── */

/*
  O ESCOPO DA TELA — o que era o interruptor "Visão Gerencial" do original
  (Atividades.jsx:214-231), e que voltou porque a ausência dele virou bug no
  escritório: todo mundo via as atividades de todos, o tempo todo.

  Por que a ausência produziu isso: a lista que chega do banco já vem recortada
  pela PERMISSÃO DE MENU (policy `activities_select_own_or_activities_viewer`,
  0059), e a importação do base44 trouxe `can_view` em "Atividades" para 13 dos
  16 colaboradores. Lá isso não significava ver tudo — a tela filtrava por
  pessoa, e o interruptor, desligado por padrão, era o que abria. A permissão
  governava a TELA; o recorte de quem aparece era outra coisa.

  DESLIGADO devolve:
    - as atividades da própria pessoa;
    - mais as que ela COORDENA, quando `coordinator_id` aponta para ela.

  O segundo caso é o ramo do Coordenador do original, e aqui ele é exato: lá o
  filtro era pela FUNÇÃO do responsável (Arquiteto/Estagiário/Coordenador), uma
  aproximação de "quem eu coordeno" que trazia gente de outra equipe e deixava
  de fora quem tinha a função "errada". A coluna responde a pergunta certa.

  Isto é filtro de TELA, e não de segurança — quem faz o recorte que ninguém
  contorna é a policy. Aqui a pergunta é outra: o que a pessoa quer ver quando
  abre a página.
*/
export function scopeActivitiesToPerson(
  activities: ActivityRow[],
  collaboratorId: string | null | undefined,
): ActivityRow[] {
  /* Sem colaborador identificado não há "minhas": devolver a lista inteira
     seria abrir mais do que o padrão promete, e devolver vazio esconderia o
     trabalho de quem está esperando a tela carregar. A tela só chama isto com
     a sessão resolvida. */
  if (!collaboratorId) return activities

  return activities.filter(
    (activity) =>
      activity.collaborator_id === collaboratorId || activity.coordinator_id === collaboratorId,
  )
}

/* ── Ordenações ────────────────────────────────────────────────────────── */

/*
  A ORDEM DA TELA DE ATIVIDADES DEPOIS DO PADRÃO DE FILTRO
  (prototypes/filtros.html), e também um pedido antigo do escritório: ordem
  cronológica, com as concluídas à parte.

  - Abertas, Não iniciadas, Em andamento, Atrasadas: PRAZO CRESCENTE, sem
    prazo no fim. A atrasada vem primeiro sem regra própria — o prazo dela é o
    mais antigo.
  - Concluídas: DATA DE CONCLUSÃO decrescente (a última concluída em cima).

  E A FILA DE EXECUÇÃO (`execution_order`, o "Reordenar")? Ela deixou de mandar
  na ordem da LISTA e virou desempate entre atividades do mesmo prazo, seguida
  da prioridade. A fila continua existindo, gravada e editada como antes no
  diálogo Reordenar, e o número dela continua no quadrado da linha; o que mudou
  é que a lista geral responde "o que vence primeiro", e a fila responde "em
  que ordem cada pessoa vai fazer".

  A ordem antiga ("ordenação inteligente" do original, Atividades.jsx:275-296:
  atrasada, fila, prazo, prioridade) saiu junto com as abas Hoje/Semana e os
  filtros em memória (`sortActivities`, `filterActivities`, `countActivities`):
  a tela era a única que os usava.
*/
export function sortByDeadline<T extends Pick<ActivityRow, 'end_date' | 'execution_order' | 'priority'>>(
  activities: T[],
): T[] {
  return [...activities].sort((a, b) => {
    if (a.end_date !== b.end_date) {
      if (!a.end_date) return 1
      if (!b.end_date) return -1
      return a.end_date < b.end_date ? -1 : 1
    }
    if (a.execution_order && b.execution_order) return a.execution_order - b.execution_order
    if (a.execution_order) return -1
    if (b.execution_order) return 1
    return PRIORITY_ORDER[b.priority] - PRIORITY_ORDER[a.priority]
  })
}

export function sortByCompletion<T extends Pick<ActivityRow, 'completed_at'>>(activities: T[]): T[] {
  return [...activities].sort((a, b) => {
    if (a.completed_at === b.completed_at) return 0
    if (!a.completed_at) return 1
    if (!b.completed_at) return -1
    return a.completed_at < b.completed_at ? 1 : -1
  })
}

/*
  A ordenação de "Minhas Atividades" (MinhasAtividades.jsx:150-164): atrasada
  primeiro, depois o prazo mais próximo. NÃO usa `execution_order` — é a mesma
  lista, com outra ordem, como no original.

  Os dois desvios do original ali (`if (!a.prazo_termino) return 1`) não foram
  portados: `end_date` é NOT NULL na migration 0037, então aqueles ramos não
  alcançam linha nenhuma.
*/
export function sortMyActivities(activities: ActivityRow[], now: Date = new Date()): ActivityRow[] {
  return [...activities].sort((a, b) => {
    const aLate = isOverdue(a, now)
    const bLate = isOverdue(b, now)
    if (aLate && !bLate) return -1
    if (!aLate && bLate) return 1
    return parseISO(a.end_date).getTime() - parseISO(b.end_date).getTime()
  })
}

/*
  A fila de UMA pessoa, como ReordenarAtividades.jsx a monta (linhas 37-47):
  atividades abertas daquele responsável, na posição gravada, e as sem posição
  pelo prazo de término.

  Concluída fica de fora, e é o mesmo motivo do check da migration 0037 para a
  excluída: posição ocupada por linha que a tela não mostra colide na próxima
  reordenação, com erro sem causa visível.
*/
export function queueOf(activities: ActivityRow[], collaboratorId: string): ActivityRow[] {
  return activities
    .filter(
      (activity) => activity.collaborator_id === collaboratorId && activity.status !== 'completed',
    )
    .sort((a, b) => {
      if (a.execution_order && b.execution_order) return a.execution_order - b.execution_order
      if (a.execution_order) return -1
      if (b.execution_order) return 1
      return parseISO(a.end_date).getTime() - parseISO(b.end_date).getTime()
    })
}
