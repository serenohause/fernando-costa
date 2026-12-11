import { MASK, isPrivate } from '@/lib/privacy'
import { toast } from 'sonner'
import { describeDatabaseError, useMarkNegotiationWon, useUndoMarkNegotiationWon } from '../hooks'
import { needsValueToWin } from '../filters'
import type { NegotiationRow } from '../types'

/*
  "MARCAR COMO GANHA" — o gesto da aba Ativas do Pipeline, com as mesmas
  mensagens, para ser o mesmo gesto na ficha da negociação: encerra, cria o
  briefing, copia o link e oferece "Desfazer" no aviso.

  A conferência do cliente acontece antes da mutação (e não só dentro dela):
  pelo quadro ela precisa acontecer antes de o cartão sair do lugar, e o
  motivo está no comentário de `useMarkNegotiationWon`.

  O VALOR TAMBÉM: negociação que gera contrato e está sem valor não chama o
  banco — avisa e devolve para `onNeedsValue`, que abre a edição com o campo
  marcado (`needsValueToWin`).
*/
export const NEEDS_VALUE_MESSAGE =
  'Informe o valor estimado antes de marcar como Ganha: o contrato nasce com esse valor.'

export function useGanharNegociacao(onNeedsValue?: (negotiation: NegotiationRow) => void) {
  const markWon = useMarkNegotiationWon()
  const undoMarkWonMutation = useUndoMarkNegotiationWon()

  return (negotiation: NegotiationRow) => {
    if (!negotiation.client_id) {
      toast.error(
        'Vincule um cliente à negociação antes de marcá-la como Ganha. ' +
          'O formulário de briefing é enviado para ele.',
      )
      return
    }

    if (needsValueToWin(negotiation)) {
      toast.error(NEEDS_VALUE_MESSAGE)
      onNeedsValue?.(negotiation)
      return
    }

    markWon(
      { negotiation },
      {
        onSuccess: (result) => {
          void navigator.clipboard.writeText(result.link)
          /* Modo privacidade: copia o link real, o toast mostra a máscara. */
          toast.success(`Link copiado! Envie ao cliente: ${isPrivate() ? MASK.link : result.link}`, {
            duration: 10_000,
            action: {
              label: 'Desfazer',
              onClick: () =>
                undoMarkWonMutation.mutate(result, {
                  onSuccess: () => toast.success('Negociação devolvida ao funil e link do formulário cancelado.'),
                  onError: (error) => toast.error('Não deu para desfazer: ' + describeDatabaseError(error)),
                }),
            },
          })
        },
        onError: (error) => toast.error(describeDatabaseError(error)),
      },
    )
  }
}
