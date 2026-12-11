-- Contrato com parcelas geradas nao muda valor total nem numero de parcelas.
--
-- O PROBLEMA
--   generate_contract_installments (0044+) divide total_value em
--   installment_count parcelas e liga installments_generated. Depois disso os
--   dois campos continuavam editaveis no formulario: mudar o total de R$ 84.000
--   para R$ 90.000 deixava seis parcelas somando 84.000 debaixo de um contrato
--   de 90.000, e nada no sistema avisava. O painel soma um, Contas a Receber
--   soma o outro.
--
-- A TRAVA
--   BEFORE UPDATE: com installments_generated = true (no estado ANTERIOR da
--   linha), mudar total_value ou installment_count e recusado com
--   'contract_installments_locked' (P0001). Os outros campos seguem livres.
--
--   Nenhum fluxo legitimo do banco mexe nesses dois campos depois da geracao:
--   generate_contract_installments so liga a bandeira, approve_contract_proposal
--   so muda o status, e nada desliga installments_generated. Renegociacao e
--   feita nas PARCELAS (status renegotiated + parcela nova), nao no contrato.
--   Se um dia o produto quiser "regerar parcelas", o caminho e esse fluxo
--   desligar a bandeira na mesma transacao - o teste aqui olha OLD.

create or replace function public.contracts_lock_installment_plan()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if old.installments_generated
     and (new.total_value is distinct from old.total_value
          or new.installment_count is distinct from old.installment_count) then
    raise exception 'contract_installments_locked' using
      errcode = 'P0001',
      detail = 'Este contrato já tem parcelas geradas em Contas a Receber: o valor total e o número de parcelas não podem mais ser alterados aqui.';
  end if;
  return new;
end;
$$;

comment on function public.contracts_lock_installment_plan() is
  'Trava de contracts: com installments_generated ligado, total_value e installment_count nao mudam (contract_installments_locked). Sem ela a soma das parcelas divergia do total do contrato.';

revoke all on function public.contracts_lock_installment_plan() from public, anon, authenticated;

create trigger contracts_lock_installment_plan
  before update of total_value, installment_count on public.contracts
  for each row
  execute function public.contracts_lock_installment_plan();
