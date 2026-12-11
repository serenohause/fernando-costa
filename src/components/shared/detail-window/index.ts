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
export { FilteredSection, joinHighlighted, useListFilter, type ListFilter } from './ListFilter'
export { MIN_FILTER_ITEMS, type ListFilterChip, type ListFilterConfig } from './list-filter-core'
