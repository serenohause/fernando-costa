export { default as DetailWindowHost } from './DetailWindowHost'
export { DetailWindowProvider, useDetailWindow, useOpenDetail } from './context'
export { ClickableStat, EntityLink, RowHit } from './EntityLink'
export * from './parts'
export {
  DETAIL_KINDS,
  parseFicha,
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
