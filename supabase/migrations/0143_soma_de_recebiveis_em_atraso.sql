-- Quantidade e soma das parcelas a receber EM ATRASO do escritorio, calculadas
-- no banco - o ladrilho "Contas em atraso" da Visao Geral (prototypes/paineis.html).
--
-- O PROBLEMA QUE ISTO RESOLVE
--   useOverdueReceivablesTotal (src/features/dashboards/hooks.ts) soma `value`
--   no navegador sobre no maximo 500 parcelas, porque o PostgREST nao agrega
--   sem view ou funcao. A contagem ao lado (useOverdueReceivablesCount) e
--   exata; a soma tem teto. O comentario do hook ja apontava a correcao: uma
--   view de totais.
--
-- O MESMO WHERE, LITERALMENTE
--   O hook filtra accounts_receivable_status.is_overdue. Esta view agrega a
--   PROPRIA view accounts_receivable_status pelo mesmo is_overdue, e nao repete
--   o predicado: "em atraso" continua morando so em is_financial_overdue (0046:
--   nao pago e due_date < current_date). Se a regra mudar ali, contagem da tela,
--   filtro da lista e este total mudam juntos.
--
--   A regra nao depende do relogio do navegador: current_date e do banco, e e a
--   mesma referencia que o hook de contagem ja usa hoje. overdueUtcDateBound
--   (dashboards/list.ts) e a regua de tarefas e do pipeline, e nao entra aqui.
--
-- RLS
--   security_invoker = true, como accounts_receivable_status (0043) e as views
--   de totais da 0051: a policy accounts_receivable_select_active_collaborator
--   (0042) vale para quem consulta. Colaborador active ve a linha do proprio
--   escritorio; Afastado, usuario sem vinculo e anon nao veem nada.
--
-- UMA LINHA POR ESCRITORIO, E ZERO LINHAS QUANDO NAO HA ATRASO
--   group by tenant_id, e nao um agregado sem grupo. Sem o grupo a view
--   devolveria uma linha com zero mesmo para quem nao le nada, e, consultada
--   por service_role (que bypassa RLS), somaria todos os escritorios numa linha
--   so, sem dizer de quem e. Com o grupo, cada linha diz de qual escritorio e,
--   e a tela trata "nenhuma linha" como zero parcelas e R$ 0.

create view public.accounts_receivable_overdue_totals
with (security_invoker = true) as
select
  s.tenant_id,
  count(*)::int as overdue_count,
  sum(s.value)::numeric(14, 2) as overdue_total
from public.accounts_receivable_status s
where s.is_overdue
group by s.tenant_id;

comment on view public.accounts_receivable_overdue_totals is
  'Quantidade e soma das parcelas a receber em atraso, uma linha por escritorio. MESMO conjunto do filtro is_overdue de accounts_receivable_status (a regra e is_financial_overdue, 0046), para que o numero e o valor do ladrilho "Contas em atraso" falem das mesmas parcelas e a soma nao tenha o teto de linhas do PostgREST. SECURITY INVOKER - a RLS de accounts_receivable vale para quem consulta: o usuario ve so a linha do proprio escritorio. Escritorio sem parcela em atraso nao tem linha (leia como 0 e R$ 0).';

comment on column public.accounts_receivable_overdue_totals.overdue_count is
  'Quantas parcelas nao pagas com vencimento antes de hoje (current_date do banco). Igual ao count exato de useOverdueReceivablesCount.';

comment on column public.accounts_receivable_overdue_totals.overdue_total is
  'Soma de value dessas parcelas, sem teto de linhas. Nunca nulo: so existe linha quando ha pelo menos uma parcela, e value e NOT NULL.';

revoke all on table public.accounts_receivable_overdue_totals from anon, authenticated;

grant select on table public.accounts_receivable_overdue_totals to authenticated;
