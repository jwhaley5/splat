import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import type { SplatView } from './SplatView.nitro'

interface SplatViewHostProps extends SharedViewProps {
  splatView: SplatView
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    SplatViewHost: { view: SplatView; props: SplatViewHostProps }
  }
}

export const SplatViewHost = registerView('SplatViewHost', (props) => props.splatView, viewPropsSetters)
