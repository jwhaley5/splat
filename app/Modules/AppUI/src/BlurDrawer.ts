import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { BlurDrawerView } from './BlurDrawerView.nitro'

interface BlurDrawerHostProps extends SharedViewProps {
  isOpen?: boolean
  onOpenChange?: (open: boolean) => void
  tint?: string
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    BlurDrawerView: { view: BlurDrawerView; props: BlurDrawerHostProps }
  }
}

/** See `BlurDrawerView`: the first child is the page, the second the menu panel. */
export const BlurDrawerHost = registerView('BlurDrawerView', () => new BlurDrawerView(), {
  ...viewPropsSetters,
  isOpen(view, value) {
    view.isOpen = value ?? false
  },
  onOpenChange(view, value) {
    view.onOpenChange = value
  },
  tint(view, value) {
    view.tint = value ?? '#00000000'
  },
})
