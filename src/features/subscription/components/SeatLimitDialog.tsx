import { useNavigate } from 'react-router'
import { CreditCard } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { seatLimitAdvice, seatLimitSentence, type SeatLimit } from '../model'
import SeatsBar from './SeatsBar'

/*
  O PLANO CHEGOU AO LIMITE (prototypes/assinatura.html, tela 9).

  Abre no lugar do formulário quando o Diretor tenta pôr mais alguém em
  atividade com o plano cheio: Novo Membro, aprovação em Controle de Acesso e
  volta de Férias/Afastado para Ativo (decisão do usuário). O botão que o
  abriu continua igual e clicável: desabilitado, o Diretor não saberia por
  quê. Mesmo tamanho do CollaboratorForm (max-w-lg).
*/
export default function SeatLimitDialog({
  open,
  onOpenChange,
  limit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  limit: SeatLimit | null
}) {
  const navigate = useNavigate()
  if (!limit) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>O plano chegou ao limite</DialogTitle>
          <DialogDescription>{seatLimitSentence(limit)}</DialogDescription>
        </DialogHeader>
        <SeatsBar used={limit.activeCount} max={limit.maxUsers} />
        <p className="text-sm text-soft">{seatLimitAdvice(limit)}</p>
        {/* O conteúdo é grade gap-4 (1rem); o rodapé do protótipo fica a 1,5rem. */}
        <DialogFooter className="mt-2 gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Agora não
          </Button>
          <Button
            onClick={() => {
              onOpenChange(false)
              navigate('/Settings?section=subscription')
            }}
          >
            <CreditCard className="w-4 h-4" />
            Ver assinatura
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
