export { default as DetailWindowHost } from './DetailWindowHost'
export { DetailWindowProvider, FICHA_ATTR, useDetailWindow, useOpenDetail } from './context'
export { ClickableStat, EntityLink } from './EntityLink'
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
  DetailExternalProps,
  DetailLabel,
  DetailRenderer,
  DetailRenderers,
  DetailViewProps,
  DetailWindowApi,
} from './types'
