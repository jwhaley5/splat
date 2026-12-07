import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/KeyboardInsetView'

/**
 * Keeps a screen clear of the keyboard in UIKit's own layout pass, so it moves with the keyboard's curve
 * and with interactive dismissal. The last child rides on top of the keyboard, the first scroll view
 * inside gains the covered height as bottom inset (UIKit then scrolls a focused field into view), and
 * Return closes the keyboard from single-line fields inside it. Lay children out for no keyboard.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridKeyboardInsetView' } })
export declare class KeyboardInsetView extends View {
  public constructor()
}
