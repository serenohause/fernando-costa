import { forwardRef } from 'react'
import { AlertCircle, X } from 'lucide-react'
import type { PhaseKey } from '@/lib/enums'

export type BlockAlert = { fromPhase: PhaseKey; toPhase: PhaseKey; pending: string[] }

/*
  O AVISO DA TRAVA DE ETAPA — o bloco rosa do quadro, agora em dois lugares: em
  cima do quadro, quando o arraste é barrado, e no topo do cartão aberto, quando
  o seletor de etapa é (prototypes/fluxo-etapa.html: "o aviso rosa do quadro").
  Um componente só, para o texto e o desenho não variarem conforme o caminho.
*/
const MoveBlockedAlert = forwardRef<
  HTMLDivElement,
  {
    alert: BlockAlert
    phaseLabel: (phase: PhaseKey | null) => string
    onClose: () => void
    className?: string
  }
>(function MoveBlockedAlert({ alert, phaseLabel, onClose, className = '' }, ref) {
  return (
    <div
      ref={ref}
      role="alert"
      className={`${className} p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg`}
    >
      <div className="flex items-start gap-3">
        <div className="p-2 bg-rose-100 dark:bg-rose-900/40 rounded-lg">
          <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
        </div>
        <div className="flex-1">
          <h3 className="font-semibold text-rose-900 dark:text-rose-200 mb-1">
            Não é possível avançar para "{phaseLabel(alert.toPhase)}"
          </h3>
          <p className="text-sm text-rose-700 dark:text-rose-300 mb-2">
            Complete os itens obrigatórios da etapa "{phaseLabel(alert.fromPhase)}" antes de avançar:
          </p>
          <pre className="font-sans text-xs text-rose-600 dark:text-rose-400 whitespace-pre-wrap font-medium">
            {alert.pending.map((title) => `• ${title}`).join('\n')}
          </pre>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar aviso"
          className="p-1 hover:bg-rose-100 dark:hover:bg-rose-900/40 rounded"
        >
          <X className="w-4 h-4 text-rose-600 dark:text-rose-400" />
        </button>
      </div>
    </div>
  )
})

export default MoveBlockedAlert
