import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import type { z } from 'zod'
import {
  PERIOD_PARAM_KEYS,
  periodFromParams,
  periodToParams,
  samePeriod,
  todayLocal,
  type Period,
  type PresetOptions,
} from '@/lib/period'

/*
  O ESTADO DO FILTRO MORA NA URL (protótipo, item 8).

  Link copiado abre a mesma lista, voltar do detalhe devolve o recorte, e F5 não
  apaga o que a pessoa montou. Três regras, as do protótipo:

  - O PADRÃO SOME DA URL. Tela no estado de fábrica tem endereço limpo, e o que
    aparece na barra é exatamente o que foi mexido.
  - VALOR INVÁLIDO CAI NO PADRÃO. Cada campo passa pelo Zod da tela; `status=xyz`
    ou `mes=2026-13` não quebram nada, só são ignorados.
  - OUTROS PARÂMETROS FICAM. `?focus=<id>` (useFocusParam) convive com o filtro.

  As trocas usam `replace`: cada tecla da busca ou clique num chip não vira uma
  entrada no histórico, e o "voltar" do navegador continua levando à tela
  anterior.

  O PERÍODO É TRATADO À PARTE porque não é um campo só: é `periodo`, ou `mes`, ou
  `de`+`ate` (src/lib/period.ts).
*/

type Scalar = string | boolean
type FlatDefaults = Record<string, Scalar>

function readValue(raw: string | null, fallback: Scalar, field: z.ZodType): Scalar {
  if (raw === null) return fallback
  const candidate = typeof fallback === 'boolean' ? raw === '1' : raw
  const parsed = field.safeParse(candidate)
  return parsed.success ? (parsed.data as Scalar) : fallback
}

export function useFilterParams<T extends FlatDefaults>(
  schema: z.ZodObject<{ [K in keyof T]: z.ZodType }>,
  defaults: T,
  periodConfig?: { default: Period; options: PresetOptions },
) {
  const [searchParams, setSearchParams] = useSearchParams()
  const today = todayLocal()

  const values = useMemo(() => {
    const out = {} as T
    for (const key of Object.keys(defaults) as (keyof T & string)[]) {
      out[key] = readValue(searchParams.get(key), defaults[key], schema.shape[key]) as T[typeof key]
    }
    return out
    /* `defaults` e `schema` são constantes de módulo nas telas. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const periodDefault = periodConfig?.default
  const periodOptions = periodConfig?.options
  const period = useMemo<Period | null>(() => {
    if (!periodDefault || !periodOptions) return null
    return periodFromParams((key) => searchParams.get(key), periodDefault, today, periodOptions)
  }, [searchParams, periodDefault, periodOptions, today])

  const write = useCallback(
    (patch: Partial<T>, nextPeriod?: Period | null) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          for (const [key, value] of Object.entries(patch) as [keyof T & string, Scalar][]) {
            if (value === defaults[key] || value === '' || value === false) next.delete(key)
            else next.set(key, value === true ? '1' : String(value))
          }
          if (nextPeriod !== undefined && periodDefault) {
            for (const key of PERIOD_PARAM_KEYS) next.delete(key)
            if (nextPeriod && !samePeriod(nextPeriod, periodDefault)) {
              for (const [key, value] of Object.entries(periodToParams(nextPeriod, today))) {
                next.set(key, value)
              }
            }
          }
          return next
        },
        { replace: true },
      )
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setSearchParams, periodDefault, today],
  )

  const set = useCallback((patch: Partial<T>) => write(patch), [write])
  const setPeriod = useCallback((next: Period) => write({}, next), [write])

  /* "Limpar filtros" do estado vazio: tudo de volta ao padrão da tela. */
  const reset = useCallback(() => write({ ...defaults }, null), [write, defaults])

  const isDefault =
    (Object.keys(defaults) as (keyof T)[]).every((key) => values[key] === defaults[key]) &&
    (!period || !periodDefault || samePeriod(period, periodDefault))

  return { values, period, set, setPeriod, reset, isDefault, today }
}
