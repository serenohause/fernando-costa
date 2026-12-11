import {
  addDays,
  differenceInCalendarDays,
  endOfDay,
  format,
  parseISO,
  startOfDay,
} from "date-fns";
import type { MonthYear } from "@/features/financial/types";
import type { CollaboratorRole } from "@/lib/enums";
import type { Period } from "@/lib/period";
import type {
  ProjectProgress,
  ProjectRow,
  TaskRow,
} from "@/features/projects/types";
import { isTaskOverdue } from "../projects/list.ts";
import { comparisonWindow, plural, type ComparisonWindow } from "./overview.ts";
import type {
  CollaboratorLoad,
  DashboardActivity,
  PhaseCount,
  ProjectResponsible,
} from "./types";

/*
  AS CONTAS NOVAS DO "PAINEL EXECUTIVO" redesenhado (prototypes/paineis.html,
  tela #executivo, aprovada pelo usuário).

  Mesmo motivo de overview.ts para ser arquivo próprio: list.ts importa o
  client do Supabase por tabela, e nenhum teste em Node o carrega. Aqui só há
  `import type`, date-fns e dois módulos puros (overview.ts e projects/list.ts),
  então tests/painel-executivo.mjs importa este arquivo de verdade.

  ═══ O QUE O SELETOR DE MÊS ALCANÇA (decisão registrada) ═══

  Projeto é ESTADO ATUAL e não tem mês: Em risco, Bloqueados, Aguardando
  cliente, "Precisa de atenção", a coluna "projetos" da capacidade, a
  distribuição por fase e o progresso olham o agora, em qualquer mês escolhido.

  Atividade tem data, e o mês alcança tudo o que é dela, sempre pela mesma
  régua — a FOTOGRAFIA NO FIM DO PERÍODO (`ActivityWindow.to`): hoje, no mês
  corrente e em todo recorte que chega a hoje (Últimos N dias); o último dia
  do recorte, num mês passado, em Ontem ou num Personalizado fechado.

  - Atrasada no fim do período: prazo (`end_date`) antes do dia de corte e não
    concluída até o fim dele. No mês corrente é exatamente a "atrasada" de
    sempre (`isOverdue`, activities/list.ts).
  - Aberta no fim do período (capacidade): início planejado (`start_date`) até
    o dia de corte e não concluída até o fim dele. O início planejado é a única
    data que toda atividade tem; `created_at` das linhas importadas do base44
    é o dia da importação, e usá-lo esvaziaria qualquer mês anterior a ela.
  - Em andamento no fim do período: começada (`started_at`, gravado pelo botão
    Começar) até o fim do dia de corte e não concluída até lá.
  - Concluídas: `completed_at` dentro do período.
  - Produtividade: das atividades com prazo dentro do período, quantas foram
    concluídas até o fim dele.

  "Não concluída até o fim do dia X" é `status != completed OU completed_at >
  fim de X`. A linha importada concluída sem data (migration 0062) conta como
  concluída sempre — é o que o base44 sabia dela.

  O delta da produtividade compara com o MESMO PERÍODO do mês anterior quando o
  mês é o corrente, com o mês anterior inteiro num mês passado e com o período
  anterior de mesmo tamanho nos outros recortes — a mesma janela da Visão Geral
  (`comparisonWindow`).
*/

/* ═══ A janela de atividade ═════════════════════════════════════════════ */

export type ActivityWindow = {
  /* Primeiro dia e dia de corte, `YYYY-MM-DD`, fuso local. */
  from: string;
  to: string;
  /* Início do primeiro dia e fim do dia de corte, em ISO — o que vai para o
     WHERE das colunas `timestamptz`. */
  startIso: string;
  endIso: string;
  /* "30/11" — como a tela escreve o dia de corte. */
  cutoffLabel: string;
};

function windowOf(from: string, to: string): ActivityWindow {
  return {
    from,
    to,
    startIso: startOfDay(parseISO(from)).toISOString(),
    endIso: endOfDay(parseISO(to)).toISOString(),
    cutoffLabel: format(parseISO(to), "dd/MM"),
  };
}

export type ActivityWindows = {
  comparison: ComparisonWindow;
  current: ActivityWindow;
  previous: ActivityWindow;
};

export function activityWindows(
  period: MonthYear | Period,
  now: Date = new Date(),
): ActivityWindows {
  const comparison = comparisonWindow(period, now);
  return {
    comparison,
    current: windowOf(comparison.current.from, comparison.current.to),
    previous: windowOf(comparison.previous.from, comparison.previous.to),
  };
}

/* ═══ As réguas da fotografia, em memória ═══════════════════════════════ */

/*
  As mesmas três perguntas que hooks.ts faz no banco (`useActivityCounts`),
  escritas para a lista — a capacidade do time agrega POR PESSOA, e isso o
  `count` com WHERE não faz. Comparação por Date, e não por texto: o PostgREST
  devolve `+00:00` e `toISOString` escreve `Z`.
*/
type SnapshotActivity = Pick<
  DashboardActivity,
  "status" | "start_date" | "end_date" | "completed_at"
>;

export function completedBy(
  activity: SnapshotActivity,
  window: ActivityWindow,
): boolean {
  if (activity.status !== "completed") return false;
  if (!activity.completed_at) return true;
  return (
    new Date(activity.completed_at).getTime() <=
    new Date(window.endIso).getTime()
  );
}

export function openAt(
  activity: SnapshotActivity,
  window: ActivityWindow,
): boolean {
  return !completedBy(activity, window) && activity.start_date <= window.to;
}

export function lateAt(
  activity: SnapshotActivity,
  window: ActivityWindow,
): boolean {
  return !completedBy(activity, window) && activity.end_date < window.to;
}

/* ═══ Faixa de alerta e "Precisa de atenção" ════════════════════════════ */

/*
  "Bloqueados": checklist obrigatório incompleto, lido da view
  `project_progress` — a mesma conta do contador "X de Y itens obrigatórios"
  do kanban.

  Projeto sem linha na view não existe — ela devolve uma por projeto. O
  `undefined` aqui é o projeto que não veio na página de 500 linhas, e nesse
  caso não bloqueia, como não bloqueia projeto sem item.
*/
export function isProjectBlocked(
  progress: ProjectProgress | undefined,
): boolean {
  const total = progress?.required_items_total ?? 0;
  const done = progress?.required_items_completed ?? 0;
  return total > 0 && done < total;
}

export type AttentionRow = {
  project: ProjectRow;
  status: "blocked" | "risk";
  reason: string;
  responsible: ProjectResponsible | null;
  idleDays: number;
};

/* A entrega "chegando" — o mesmo limiar de 3 dias do aviso das Próximas
   entregas da Visão Geral. */
const DELIVERY_SOON_DAYS = 3;

/*
  A TABELA "PRECISA DE ATENÇÃO": projetos ativos do recorte que estão em risco
  (alguma tarefa atrasada, `useAtRiskProjectIds`) ou bloqueados (checklist
  obrigatório incompleto). O protótipo pede MOTIVO e PARADO HÁ, e o schema não
  tem nenhum dos dois como campo. Os dois são DERIVADOS, sem schema novo:

  MOTIVO — escrito a partir do que deixou o projeto ali:
  - bloqueado: "N itens obrigatórios pendentes" (view `project_progress`);
  - em risco: "N tarefas atrasadas" (régua `isTaskOverdue`, a do crachá
    vermelho do kanban), precedido de "Entrega em N dias" quando alguma tarefa
    aberta vence nos próximos 3 dias. Se a tarefa atrasada não veio na página
    de 500 tarefas, a frase cai para "Tarefa atrasada no Fluxo do Projeto".
  O texto livre do protótipo ("Aguardando parecer da prefeitura") não tem
  fonte: ninguém escreve o porquê de um bloqueio em lugar nenhum do sistema.

  PARADO HÁ — dias desde a ÚLTIMA MEXIDA no projeto: o maior `updated_at`
  entre o projeto, as tarefas dele e os objetivos (checklist) dessas tarefas.
  As três colunas têm gatilho `set_updated_at` (migration 0032), então qualquer
  gesto no Fluxo — mover, concluir objetivo, trocar prazo — zera a contagem.

  Projeto bloqueado E em risco aparece uma vez, como Bloqueado (o nível
  crítico), com os dois motivos.

  Mais tempo parado primeiro; empate por nome.
*/
export function attentionRows(
  projects: ProjectRow[],
  {
    atRiskIds,
    progressByProject,
    tasks,
    responsibleByProject,
    now = new Date(),
  }: {
    atRiskIds: Set<string>;
    progressByProject: Map<string, ProjectProgress>;
    tasks: TaskRow[];
    responsibleByProject: Map<string, ProjectResponsible>;
    now?: Date;
  },
): AttentionRow[] {
  const today = startOfDay(now);
  const soonLimit = format(addDays(today, DELIVERY_SOON_DAYS), "yyyy-MM-dd");
  const todayText = format(today, "yyyy-MM-dd");

  const tasksByProject = new Map<string, TaskRow[]>();
  for (const task of tasks) {
    if (!task.project_id) continue;
    const list = tasksByProject.get(task.project_id) ?? [];
    list.push(task);
    tasksByProject.set(task.project_id, list);
  }

  const rows: AttentionRow[] = [];

  for (const project of projects) {
    const progress = progressByProject.get(project.id);
    const blocked = isProjectBlocked(progress);
    const risk = atRiskIds.has(project.id);
    if (!blocked && !risk) continue;

    const ofProject = tasksByProject.get(project.id) ?? [];
    const reasons: string[] = [];

    if (blocked) {
      const pending =
        (progress?.required_items_total ?? 0) -
        (progress?.required_items_completed ?? 0);
      reasons.push(
        pending === 1
          ? "1 item obrigatório pendente"
          : `${pending} itens obrigatórios pendentes`,
      );
    }

    if (risk) {
      const soon = ofProject
        .filter(
          (task) =>
            task.status !== "completed" &&
            task.due_date != null &&
            task.due_date >= todayText &&
            task.due_date <= soonLimit,
        )
        .map((task) =>
          differenceInCalendarDays(parseISO(task.due_date!), today),
        )
        .sort((a, b) => a - b)[0];
      if (soon !== undefined) {
        reasons.push(
          soon === 0
            ? "Entrega hoje"
            : `Entrega em ${plural(soon, "dia", "dias")}`,
        );
      }
      const overdue = ofProject.filter((task) =>
        isTaskOverdue(task, now),
      ).length;
      reasons.push(
        overdue > 0
          ? plural(overdue, "tarefa atrasada", "tarefas atrasadas")
          : "Tarefa atrasada no Fluxo do Projeto",
      );
    }

    rows.push({
      project,
      status: blocked ? "blocked" : "risk",
      reason: reasons.join(", "),
      responsible: responsibleByProject.get(project.id) ?? null,
      idleDays: idleDaysOf(project, ofProject, now),
    });
  }

  return rows.sort(
    (a, b) =>
      b.idleDays - a.idleDays || a.project.name.localeCompare(b.project.name),
  );
}

/* Dias inteiros desde a última mexida — ver `attentionRows`. Nunca negativo. */
export function idleDaysOf(
  project: Pick<ProjectRow, "updated_at">,
  tasks: Pick<TaskRow, "updated_at" | "checklist">[],
  now: Date = new Date(),
): number {
  let last = new Date(project.updated_at).getTime();
  for (const task of tasks) {
    last = Math.max(last, new Date(task.updated_at).getTime());
    for (const item of task.checklist ?? []) {
      if (item.updated_at)
        last = Math.max(last, new Date(item.updated_at).getTime());
    }
  }
  return Math.max(0, differenceInCalendarDays(now, new Date(last)));
}

/* ═══ Capacidade do time ════════════════════════════════════════════════ */

export type CapacityRow = {
  load: CollaboratorLoad;
  open: number;
  late: number;
};

/*
  UMA LINHA POR PESSOA que executa projeto (Arquiteto, Estagiário ou
  Coordenador ativo) com projeto no recorte OU atividade aberta no fim do
  período — quem não tem nenhum dos dois não ocupa linha, como no painel antigo.

  - projetos: os do recorte com ela como responsável no Fluxo (`teamMetrics`),
    estado atual;
  - abertas e atrasadas: as atividades dela no fim do período (`openAt` e
    `lateAt`). Atrasada é sempre parte das abertas: o prazo nunca vem antes do
    início (check `activities_end_date_not_before_start_date_check`).

  Mais abertas primeiro; empate por projetos e depois por nome.

  O BALDE "Sem responsável no Fluxo do Projeto" (`teamMetrics`) continua, no
  fim da lista: ele existe para a diretoria ver quantos projetos ninguém está
  tocando. Não tem atividade, porque não é pessoa.
*/
export function teamCapacity(
  collaborators: { id: string; name: string; role: CollaboratorRole }[],
  loads: CollaboratorLoad[],
  activities: (SnapshotActivity & { collaborator_id: string | null })[],
  window: ActivityWindow,
): CapacityRow[] {
  const open = new Map<string, number>();
  const late = new Map<string, number>();
  for (const activity of activities) {
    if (!activity.collaborator_id || !openAt(activity, window)) continue;
    open.set(
      activity.collaborator_id,
      (open.get(activity.collaborator_id) ?? 0) + 1,
    );
    if (lateAt(activity, window)) {
      late.set(
        activity.collaborator_id,
        (late.get(activity.collaborator_id) ?? 0) + 1,
      );
    }
  }

  const loadById = new Map(loads.map((load) => [load.id, load]));

  const rows: CapacityRow[] = collaborators
    .map((collaborator) => ({
      load: loadById.get(collaborator.id) ?? {
        id: collaborator.id,
        name: collaborator.name,
        role: collaborator.role,
        projectCount: 0,
        projects: [],
        needsAction: false,
      },
      open: open.get(collaborator.id) ?? 0,
      late: late.get(collaborator.id) ?? 0,
    }))
    .filter((row) => row.load.projectCount > 0 || row.open > 0)
    .sort(
      (a, b) =>
        b.open - a.open ||
        b.load.projectCount - a.load.projectCount ||
        a.load.name.localeCompare(b.load.name),
    );

  const unassigned = loads.find((load) => load.needsAction);
  if (unassigned) rows.push({ load: unassigned, open: 0, late: 0 });

  return rows;
}

/* ═══ Distribuição por fase ═════════════════════════════════════════════ */

/*
  As barras do protótipo: só fases com projeto, da maior para a menor (empate
  na ordem do quadro), e a lista das fases vazias para a nota de rodapé. Os
  rótulos são os do quadro do escritório — inclusive etapa renomeada ou criada
  (migration 0094) —, que é o que `operationalMetrics` já entrega.
*/
export function phaseBars(byPhase: PhaseCount[]): {
  bars: PhaseCount[];
  empty: string[];
} {
  return {
    bars: byPhase
      .map((phase, index) => ({ phase, index }))
      .filter(({ phase }) => phase.count > 0)
      .sort((a, b) => b.phase.count - a.phase.count || a.index - b.index)
      .map(({ phase }) => phase),
    empty: byPhase
      .filter((phase) => phase.count === 0)
      .map((phase) => phase.label),
  };
}

/* ═══ Produtividade ═════════════════════════════════════════════════════ */

/* "Concluídas / previstas" do período, em %. 0 sem nada previsto. */
export function productivityPercent(
  forecast: number,
  forecastCompleted: number,
): number {
  return forecast > 0 ? Math.round((forecastCompleted / forecast) * 100) : 0;
}
