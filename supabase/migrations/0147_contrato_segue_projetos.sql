-- O STATUS DO CONTRATO SEGUE OS PROJETOS DELE (decisão do usuário, 2026-12-11).
--
-- Contrato assinado (approved, in_progress, completed):
--   - algum projeto aberto (qualquer status menos completed; suspended conta
--     como aberto, porque pode voltar) → in_progress ("Em execução");
--   - todos os projetos concluídos → completed ("Concluído");
--   - nenhum projeto → não mexe (contrato aprovado que ainda não ganhou
--     projeto não pode virar "Concluído").
-- negotiating e terminated nunca mudam por aqui.
--
-- Dois gatilhos:
--   - em projects (criar, mudar status, trocar de contrato, apagar): recalcula
--     o contrato de antes e o de depois;
--   - em contracts (BEFORE UPDATE OF status): quem marca à mão Aprovado ou
--     Concluído com projeto aberto fica com Em execução — a regra vale também
--     para a mudança manual. Inclui o approve_contract_proposal, que marca
--     Aprovado e em seguida põe o projeto em desenvolvimento.
-- No fim, corrige os contratos que já existem.

create or replace function public.contract_status_from_projects(p_contract_id uuid)
returns public.contract_status
language sql
stable
security definer
set search_path to ''
as $$
  select case
    when count(*) = 0 then null
    when bool_or(p.status <> 'completed') then 'in_progress'::public.contract_status
    else 'completed'::public.contract_status
  end
  from public.projects p
  where p.contract_id = p_contract_id
$$;

revoke all on function public.contract_status_from_projects(uuid) from public, anon;
grant execute on function public.contract_status_from_projects(uuid) to authenticated;

create or replace function public.contracts_status_follows_projects()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_target public.contract_status;
begin
  if new.status in ('approved', 'in_progress', 'completed') then
    v_target := public.contract_status_from_projects(new.id);
    if v_target is not null then
      new.status := v_target;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists contracts_status_follows_projects on public.contracts;
create trigger contracts_status_follows_projects
  before update of status on public.contracts
  for each row execute function public.contracts_status_follows_projects();

create or replace function public.sync_contract_status(p_contract_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_target public.contract_status;
begin
  if p_contract_id is null then
    return;
  end if;
  v_target := public.contract_status_from_projects(p_contract_id);
  if v_target is null then
    return;
  end if;
  update public.contracts
     set status = v_target
   where id = p_contract_id
     and status in ('approved', 'in_progress', 'completed')
     and status <> v_target;
end;
$$;

revoke all on function public.sync_contract_status(uuid) from public, anon, authenticated;

create or replace function public.projects_sync_contract_status()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.sync_contract_status(new.contract_id);
  elsif tg_op = 'DELETE' then
    perform public.sync_contract_status(old.contract_id);
  else
    perform public.sync_contract_status(old.contract_id);
    if new.contract_id is distinct from old.contract_id then
      perform public.sync_contract_status(new.contract_id);
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists projects_sync_contract_status on public.projects;
create trigger projects_sync_contract_status
  after insert or update of status, contract_id or delete on public.projects
  for each row execute function public.projects_sync_contract_status();

-- Os contratos que já existem.
update public.contracts c
   set status = public.contract_status_from_projects(c.id)
 where c.status in ('approved', 'in_progress', 'completed')
   and public.contract_status_from_projects(c.id) is not null
   and c.status <> public.contract_status_from_projects(c.id);
