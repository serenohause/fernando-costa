import { useState } from 'react'
import { PrivacyFormGate } from '@/components/shared/Sigilo'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useGenerateContractInstallments } from '@/features/financial/hooks'
import {
  describeInstallmentPlan,
  describeInstallmentValue,
  splitInstallments,
} from '@/features/financial/installments'
import { INSTALLMENT_FREQUENCY, labelOf } from '@/lib/enums'
/* Real: o diálogo só aparece depois do "Mostrar só neste formulário". */
import { formatCurrencyBRLReal as formatCurrencyBRL, formatDateBR } from '@/lib/format'
import { describeDatabaseError, useUpdateContract } from '../hooks'
import { toContractInput, toFormValues } from './ContractForm'
import type { ContractRow } from '../types'

/*
  O DIÁLOGO "GERAR PARCELAS" da tela de Contratos, tirado de dentro dela para
  ser o MESMO gesto na ficha do contrato (janela de detalhe). Layout, microcopy
  e as duas escritas são os de antes, sem mudança.

  `contract` é o contrato VIVO (a linha que volta do banco depois de gravar o
  plano), e não o congelado no clique — ver o comentário em Contracts.tsx. Nulo
  fecha o diálogo.
*/
export default function GerarParcelasDialog({
  contract,
  onClose,
}: {
  contract: ContractRow | null
  onClose: () => void
}) {
  /* Os dois campos do diálogo quando o contrato ainda não tem plano salvo, com
     os mesmos valores iniciais do original (Contracts.jsx:49-50). */
  const [installmentsCount, setInstallmentsCount] = useState(4)
  const [firstDueDate, setFirstDueDate] = useState('')
  /*
    BONIFICAÇÃO: serviço entregue sem cobrança (migration 0095). Só aparece
    quando o contrato vale zero — é a única situação em que o banco a aceita, e
    oferecê-la fora dela seria oferecer um caminho que sempre falha.
  */
  const [complimentary, setComplimentary] = useState(false)

  const updateMutation = useUpdateContract()
  const generateInstallmentsMutation = useGenerateContractInstallments()

  /* Fechar devolve os campos ao estado inicial: o número digitado para um
     contrato não segue para o próximo. O original zera `firstDueDate` depois de
     gerar (Contracts.jsx:715). */
  const close = () => {
    setInstallmentsCount(4)
    setFirstDueDate('')
    /* Some junto com o diálogo, e isso não é higiene: bonificação marcada que
       sobrevivesse ao fechamento seria aplicada ao PRÓXIMO contrato aberto. */
    setComplimentary(false)
    onClose()
  }

  /*
    A recusa por permissão CHEGA AQUI COMO ERRO, e é mostrada como tal.

    `generate_contract_installments` é SECURITY DEFINER e confere
    `can_edit_menu('receivables')` por dentro (migration 0044): quem enxerga o
    contrato pode não poder gerar parcela nenhuma. Por isso o diálogo fica ABERTO
    quando falha: a mensagem aparece e a ação continua ao alcance.

    `planWasJustSaved` MUDA A MENSAGEM DE ERRO: quando o plano acabou de ser
    gravado no contrato e a geração falhou, o contrato ficou com o parcelamento
    salvo e SEM parcelas — estado recuperável, mas só se a mensagem disser isso.
  */
  const generateInstallments = (target: ContractRow, planWasJustSaved: boolean) => {
    generateInstallmentsMutation.mutate({ contractId: target.id, complimentary }, {
      onSuccess: (result) => {
        close()
        toast.success(`${result.installmentCount} parcelas geradas com sucesso!`)
      },
      onError: (error) =>
        toast.error(
          planWasJustSaved
            ? 'O parcelamento foi salvo no contrato, mas as parcelas NÃO foram geradas: ' +
                describeDatabaseError(error) +
                ' Abra "Gerar Parcelas" de novo para tentar outra vez.'
            : 'Erro ao gerar parcelas: ' + describeDatabaseError(error),
        ),
    })
  }

  /* A condição do original (Contracts.jsx:1052) é quantidade E primeiro
     vencimento. A periodicidade não entra porque o check
     `contracts_installment_plan_all_or_none_check` (0029) já a amarra às outras
     duas. */
  const installmentCount = contract?.installment_count ?? null
  const hasInstallmentPlan = installmentCount != null && contract?.first_due_date != null

  /* Zero EXATO, e não "valor faltando": contrato sem valor preenchido chega
     como nulo e continua caindo na recusa de sempre, com a frase de sempre. */
  const isZeroValueContract = Number(contract?.total_value) === 0

  /* As duas prévias fazem a conta do BANCO, e não a divisão simples do original.
     O porquê está em src/features/financial/installments.ts. */
  const savedPlanSplit = splitInstallments(contract?.total_value, installmentCount)
  const typedPlanSplit = splitInstallments(contract?.total_value, installmentsCount)

  /*
    DOIS PASSOS quando o contrato ainda não tem plano salvo, nesta ordem: GRAVAR o
    plano no contrato e só então gerar as parcelas (migration 0044). Se a gravação
    falhar, a função NÃO é chamada. A gravação passa pelo mesmo
    `useUpdateContract` do formulário, com as mesmas colunas (`toContractInput`),
    para que salvar o plano por aqui não apague nada do que estava gravado.
  */
  const confirm = () => {
    const target = contract
    if (!target) return

    if (hasInstallmentPlan) {
      generateInstallments(target, false)
      return
    }

    /* A frase é a do original (Contracts.jsx:673). */
    if (!firstDueDate) {
      toast.error('Informe a data de vencimento da primeira parcela')
      return
    }

    updateMutation.mutate(
      {
        id: target.id,
        input: {
          ...toContractInput(toFormValues(target)),
          installment_count: installmentsCount,
          first_due_date: firstDueDate,
          /* Mensal quando o contrato não diz outra coisa, como no original
             (Contracts.jsx:670) — o diálogo não pergunta periodicidade, e o
             banco exige os três campos ou nenhum (migration 0029). */
          installment_frequency: 'monthly',
        },
      },
      {
        onSuccess: () => generateInstallments(target, true),
        onError: (error) =>
          toast.error('Erro ao salvar o parcelamento no contrato: ' + describeDatabaseError(error)),
      },
    )
  }

  return (
    <Dialog
      open={contract !== null}
      onOpenChange={(open) => {
        if (open) return
        close()
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Gerar Parcelas</DialogTitle>
        </DialogHeader>
        {/* Modo privacidade: capa "Mostrar só neste formulário" (decisão 4). */}
        <PrivacyFormGate onCancel={close}>
          <div className="space-y-4 py-4">
            <p className="text-sm text-soft">
              Contrato: <strong>{contract?.contract_number}</strong>
            </p>
            <p className="text-sm text-soft">
              Valor total: <strong>{formatCurrencyBRL(contract?.total_value)}</strong>
            </p>

            {/*
              O CHECKBOX SÓ EXISTE NO CONTRATO DE VALOR ZERO, e a razão é a
              mesma pela qual o banco recusa o contrário: bonificação num
              contrato COM valor geraria todas as parcelas valendo zero e
              ligaria a bandeira de "geradas", apagando a cobrança inteira sem
              erro nenhum. A guarda de verdade é `complimentary_requires_zero_total`
              (migration 0095); aqui a tela só evita oferecer o gesto.

              E o inverso também: contrato de valor zero SEM esta marca continua
              recusado, porque zero por esquecimento e zero por decisão precisam
              ser coisas diferentes.
            */}
            {isZeroValueContract && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2">
                <div className="flex items-start gap-3">
                  <Checkbox
                    id="installments_complimentary"
                    checked={complimentary}
                    onCheckedChange={(checked) => setComplimentary(checked === true)}
                    className="mt-0.5"
                  />
                  <div>
                    <Label
                      htmlFor="installments_complimentary"
                      className="text-sm font-medium text-amber-800 dark:text-amber-300"
                    >
                      Bonificação
                    </Label>
                    <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
                      Este contrato vale R$ 0,00. Marque para registrar que o serviço foi entregue
                      sem cobrança — a parcela entra zerada e já quitada, e não vai para a lista de
                      atrasados.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {hasInstallmentPlan ? (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg">
                <p className="text-sm text-emerald-800 dark:text-emerald-300 font-medium mb-1">
                  Configuração salva no contrato:
                </p>
                {/*
                  A conta é a de `generate_contract_installments` (migration
                  0044), e não a divisão simples do original: centavos inteiros
                  com o resto na PRIMEIRA parcela. Quando a primeira difere das
                  demais, a linha diz as duas — divergência consciente,
                  explicada em src/features/financial/installments.ts.
                */}
                <p className="text-sm text-emerald-700 dark:text-emerald-400">
                  • {describeInstallmentPlan(savedPlanSplit, formatCurrencyBRL)}
                </p>
                <p className="text-sm text-emerald-700 dark:text-emerald-400">
                  • Primeiro vencimento: {formatDateBR(contract?.first_due_date)}
                </p>
                <p className="text-sm text-emerald-700 dark:text-emerald-400">
                  • Periodicidade:{' '}
                  {labelOf(INSTALLMENT_FREQUENCY, contract?.installment_frequency)}
                </p>
              </div>
            ) : (
              /*
                Os campos do original (Contracts.jsx:1068-1093), com o mesmo
                layout e o mesmo microcopy. A frase sob a data continua sendo a de
                lá: os campos do formulário do contrato são o que fica valendo
                como padrão para as próximas vezes — o que se digita aqui vale
                para ESTA geração, e é gravado no contrato junto com ela.
              */
              <>
                <div className="space-y-2">
                  <Label htmlFor="installments_count">Número de parcelas</Label>
                  <Input
                    id="installments_count"
                    type="number"
                    min="1"
                    max="24"
                    value={installmentsCount}
                    onChange={(e) =>
                      setInstallmentsCount(Number.parseInt(e.target.value, 10) || 1)
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="installments_first_due_date">
                    Data de vencimento da 1ª parcela
                  </Label>
                  <Input
                    id="installments_first_due_date"
                    type="date"
                    value={firstDueDate}
                    onChange={(e) => setFirstDueDate(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Configure estes campos no formulário do contrato para salvar como padrão
                  </p>
                </div>
                <p className="text-sm text-muted-foreground">
                  Valor por parcela: {describeInstallmentValue(typedPlanSplit, formatCurrencyBRL)}
                </p>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              Cancelar
            </Button>
            {/* Desabilitado só enquanto uma das duas escritas está em curso —
                gravar o plano é a primeira delas. */}
            <Button
              onClick={confirm}
              /* Contrato de valor zero sem a marca é recusado pelo banco. Barrar
                 aqui troca uma mensagem de erro por um caminho que se explica
                 sozinho — o texto do checkbox está logo acima. */
              disabled={
                updateMutation.isPending ||
                generateInstallmentsMutation.isPending ||
                (isZeroValueContract && !complimentary)
              }
              className="bg-primary text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="w-4 h-4 mr-2" />
              {complimentary ? 'Registrar Bonificação' : 'Gerar Parcelas'}
            </Button>
          </DialogFooter>
        </PrivacyFormGate>
      </DialogContent>
    </Dialog>
  )
}
