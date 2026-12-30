import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/BlurDrawerView'

/**
 * A menu that slides in from the left over a progressively blurred page, and over an open keyboard.
 * The first child is the page and the second is the menu panel, laid out over the whole view. The drag,
 * spring and blur run natively; JavaScript sets `isOpen` and hears drags and taps through `onOpenChange`.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridBlurDrawerView' } })
export declare class BlurDrawerView extends View {
  public constructor()
  /** Springs the drawer open or closed. Setting the value it already has does nothing. */
  isOpen: boolean
  /** Called when an edge drag, a flick or a tap beside the panel opens or closes the drawer. */
  onOpenChange?: (open: boolean) => void
  /** Colour over the blur at the panel's side as `#RRGGBBAA`, fading to clear at the far side. */
  tint: string
}
