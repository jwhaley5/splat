import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { KeyboardInsetView } from './KeyboardInsetView.nitro'

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    KeyboardInsetView: { view: KeyboardInsetView; props: SharedViewProps }
  }
}

/** See `KeyboardInsetView`: the last child rides the keyboard and the first scroll view gains inset. */
export const KeyboardInset = registerView('KeyboardInsetView', () => new KeyboardInsetView(), viewPropsSetters)
