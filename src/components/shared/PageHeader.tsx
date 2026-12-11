import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import CountLine, { type CountState } from './CountLine'

/* Porta de projeto-original/src/components/shared/PageHeader.jsx. */
export default function PageHeader({
  title,
  subtitle,
  actionLabel,
  onAction,
  icon: Icon,
  actionTour,
  tools,
  count,
}: {
  title: string
  subtitle?: string
  /*
    A linha de contagem (prototypes/contagens.html, padrão A): substitui o
    subtítulo, no mesmo `<p>` e no mesmo lugar. Com ela, `subtitle` é ignorado.
  */
  count?: CountState
  actionLabel?: string
  onAction?: () => void
  icon?: LucideIcon
  /* `data-tour` do botão de ação, para o tour guiado da tela. */
  actionTour?: string
  /*
    A barra do padrão de filtro (prototypes/filtros.html): Busca, Período e
    Filtros na linha do título, à esquerda da ação primária. Com ela, o
    cabeçalho assume a forma do protótipo (`.page-head`): título que encolhe,
    ferramentas à direita, 20px até a fileira de status; no celular a ação sobe
    para o topo e a barra ocupa a largura toda. Sem ela, nada muda.
  */
  tools?: ReactNode
}) {
  const action = actionLabel ? (
    <motion.div
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
      className={tools ? 'ml-2 max-sm:order-first max-sm:ml-0 max-sm:self-start' : undefined}
    >
      {/*
        `shadow-slate-900/20` fica: é sombra projetada, não superfície. Sombra
        escura funciona nos dois temas (no escuro ela desaparece no fundo),
        enquanto `shadow-primary/20` viraria um halo claro em volta do botão —
        invenção que o original não tem.
      */}
      <Button
        onClick={onAction}
        data-tour={actionTour}
        className={`bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg shadow-slate-900/20 transition-all hover:shadow-xl hover:shadow-slate-900/30${tools ? ' h-9' : ''}`}
      >
        {Icon ? <Icon className="w-4 h-4 mr-2" /> : <Plus className="w-4 h-4 mr-2" />}
        {actionLabel}
      </Button>
    </motion.div>
  ) : null

  if (tools) {
    return (
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 max-sm:gap-3"
      >
        <div className="min-w-0 flex-[1_1_14rem]">
          <h1 className="text-2xl font-bold text-foreground tracking-tight">{title}</h1>
          {count ? (
            <CountLine count={count} />
          ) : (
            subtitle && <p className="text-muted-foreground mt-1">{subtitle}</p>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 max-sm:flex-[1_1_100%] max-sm:flex-col max-sm:items-stretch">
          {tools}
          {action}
        </div>
      </motion.div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8"
    >
      <div>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">{title}</h1>
        {count ? (
          <CountLine count={count} />
        ) : (
          subtitle && <p className="text-muted-foreground mt-1">{subtitle}</p>
        )}
      </div>
      {action}
    </motion.div>
  )
}
