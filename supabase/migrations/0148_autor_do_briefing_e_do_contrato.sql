-- 0148 — Quem enviou o briefing e quem gerou o contrato.
--
-- O histórico da ficha da negociação (prototypes/historico-lead.html, regra 6)
-- mostra "por X" em toda linha com autor. "Briefing enviado" e "Contrato
-- gerado" não tinham autor gravado. Mesmo desenho do changed_by_id da 0141:
--   - preenchido SÓ pelo gatilho, com auth_collaborator_id(), e só quando o
--     tenant do JWT é o da linha; o valor que vier do cliente é descartado;
--   - nunca muda depois do INSERT;
--   - nulo em linha antiga, importação, service_role ou painel: inventar autor
--     é pior do que não ter;
--   - colaborador apagado deixa o autor nulo, não trava a exclusão.

alter table public.client_intakes add column created_by_id uuid;
alter table public.contracts add column created_by_id uuid;

alter table public.client_intakes
  add constraint client_intakes_created_by_id_fkey
  foreign key (created_by_id, tenant_id)
  references public.collaborators (id, tenant_id)
  on delete set null (created_by_id);

alter table public.contracts
  add constraint contracts_created_by_id_fkey
  foreign key (created_by_id, tenant_id)
  references public.collaborators (id, tenant_id)
  on delete set null (created_by_id);

create index client_intakes_tenant_id_created_by_id_idx
  on public.client_intakes (tenant_id, created_by_id)
  where created_by_id is not null;

create index contracts_tenant_id_created_by_id_idx
  on public.contracts (tenant_id, created_by_id)
  where created_by_id is not null;

create or replace function public.set_created_by_collaborator()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- Única troca aceita: virar nulo porque o colaborador foi apagado (o
    -- ON DELETE SET NULL da FK). Qualquer outra volta ao valor antigo.
    if not (new.created_by_id is null
            and not exists (select 1 from public.collaborators c where c.id = old.created_by_id)) then
      new.created_by_id := old.created_by_id;
    end if;
    return new;
  end if;

  new.created_by_id := null;
  if public.auth_tenant_id() is not distinct from new.tenant_id then
    new.created_by_id := public.auth_collaborator_id();
  end if;
  return new;
end;
$$;

revoke all on function public.set_created_by_collaborator() from public, anon, authenticated;

create trigger client_intakes_set_created_by
  before insert or update of created_by_id on public.client_intakes
  for each row execute function public.set_created_by_collaborator();

create trigger contracts_set_created_by
  before insert or update of created_by_id on public.contracts
  for each row execute function public.set_created_by_collaborator();

comment on column public.client_intakes.created_by_id is
  'Colaborador que criou o briefing (enviou o link ao cliente). Escrito só pelo gatilho client_intakes_set_created_by via auth_collaborator_id(); imutável. Nulo em linhas anteriores à 0148, importação ou service_role.';

comment on column public.contracts.created_by_id is
  'Colaborador que gerou o contrato. Escrito só pelo gatilho contracts_set_created_by via auth_collaborator_id(); imutável. Nulo em linhas anteriores à 0148, importação ou service_role.';
