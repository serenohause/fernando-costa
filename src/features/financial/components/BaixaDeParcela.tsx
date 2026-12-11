import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { cobrancaQueAindaPodeSerPaga } from '@/features/asaas/baixa-manual'
import { useCobrancasPorParcela } from '@/features/asaas/cobranca'
import type { AsaasLiveCharge } from '@/features/asaas/types'
import { describeDatabaseError, useMarkReceivablePaid } from '../hooks'
import type { ReceivableRow } from '../types'

/*
  "MARCAR COMO PAGO" DE UMA PARCELA — o gesto inteiro, com a pergunta da
  cobrança aberta no Asaas. Saiu de AccountsReceivable.tsx quando a ficha da
  parcela (janela de detalhe) passou a oferecer o mesmo botão: duas cópias do
  aviso seriam duas frases para desalinhar.

  O BURACO QUE A PERGUNTA TAPA: baixar a parcela aqui não cancela a cobrança no
  Asaas, e o link continua na mão do cliente. Sem o aviso, o escritório fecha a
  parcela e o cliente paga de novo pelo link.

  SÓ PERGUNTA QUANDO HÁ MOTIVO. Parcela sem cobrança, ou com cobrança que o
  cliente já não consegue pagar, baixa no clique como sempre fez. O segundo
  caso não é teórico: enquanto o aviso de pagamento não está registrado, a baixa
  manual de uma cobrança JÁ PAGA é justamente o caminho certo, e mandar cancelar
  ali seria conselho errado.
*/
export function useBaixaDeParcela(): {
  marcar: (account: ReceivableRow) => void
  pendente: boolean
  dialogo: ReactNode
} {
  const cobrancasQuery = useCobrancasPorParcela()
  const markPaidMutation = useMarkReceivablePaid()
  /* A parcela e a cobrança que provocou a pergunta, guardadas juntas: o
     diálogo precisa das duas depois de a lista se atualizar embaixo dele. */
  const [cobrancaAberta, setCobrancaAberta] = useState<{
    account: ReceivableRow
    cobranca: AsaasLiveCharge
  } | null>(null)

  const baixarParcela = (account: ReceivableRow) => {
    markPaidMutation.mutate(account.id, {
      onSuccess: () => toast.success('Marcado como pago!'),
      onError: (error) => toast.error('Erro ao marcar como pago: ' + describeDatabaseError(error)),
    })
  }

  const marcar = (account: ReceivableRow) => {
    const cobranca = cobrancaQueAindaPodeSerPaga(cobrancasQuery.data, account.id)
    if (cobranca !== null) {
      setCobrancaAberta({ account, cobranca })
      return
    }
    baixarParcela(account)
  }

  /* A frase é a do protótipo aprovado (asaas-cobranca.html), palavra por
     palavra. O botão continua esmeralda, como o resto do caminho de pagamento:
     o aviso é sobre o que fazer antes, não sobre a ação ser perigosa. */
  const dialogo = (
    <AlertDialog
      open={cobrancaAberta !== null}
      onOpenChange={(open) => {
        if (!open) setCobrancaAberta(null)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Marcar como pago?</AlertDialogTitle>
          <AlertDialogDescription>
            Esta parcela tem cobrança em aberto no Asaas. Marcar como paga aqui não cancela a
            cobrança, e o cliente continua conseguindo pagar pelo link. Cancele a cobrança no
            painel do Asaas antes de confirmar.
            {/* O identificador não está no protótipo: entrou por decisão do
                usuário em 03/11/2026, porque a frase manda cancelar a cobrança
                e sem ele não diz qual é. `font-mono` porque é código para
                comparar caractere a caractere do outro lado, e `select-all`
                para o clique pegar o valor inteiro. */}
            <span className="block pt-3 font-mono text-xs text-foreground select-all">
              {cobrancaAberta?.cobranca.asaas_payment_id}
            </span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              const alvo = cobrancaAberta
              setCobrancaAberta(null)
              if (alvo !== null) baixarParcela(alvo.account)
            }}
            className="bg-emerald-600 text-white hover:bg-emerald-700"
          >
            Marcar como pago
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { marcar, pendente: markPaidMutation.isPending, dialogo }
}
