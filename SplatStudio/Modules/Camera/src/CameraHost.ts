import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import type { Camera } from './Camera.nitro'

interface CameraHostProps extends SharedViewProps {
  camera: Camera
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    SplatCamera: { view: Camera; props: CameraHostProps }
  }
}

export const CameraHost = registerView('SplatCamera', (props) => props.camera, viewPropsSetters)
