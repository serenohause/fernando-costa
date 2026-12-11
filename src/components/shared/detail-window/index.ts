export { default as DetailWindowHost } from './DetailWindowHost'
export { DetailWindowProvider, FICHA_ATTR, useDetailWindow, useOpenDetail } from './context'
export { ClickableStat, EntityLink, PlainLink, RowHit } from './EntityLink'
export * from './parts'
export {
  DETAIL_KINDS,
  parseFicha,
  refKey,
  serializeFicha,
  type DetailKind,
  type DetailRef,
} from './refs'
export type {
  DetailLabel,
  DetailRenderer,
  DetailRenderers,
  DetailViewProps,
  DetailWindowApi,
} from './types'
export { FilteredCut, FilteredSection, joinHighlighted, type RenderList } from './ListFilter'
export { useListFilter, type ListFilter } from '@/components/shared/list-filter'
export {
  MIN_FILTER_ITEMS,
  type FilterDim,
  type FilterOption,
  type FilterSort,
  type ListFilterConfig,
  type ScreenMap,
} from '@/lib/list-filter'
