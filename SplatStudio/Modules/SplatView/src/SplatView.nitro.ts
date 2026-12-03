import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/SplatView'

@iOS({ language: 'swift', implementation: { className: 'HybridSplatView' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridSplatView' } })
export declare class SplatView extends HybridObject {
  public constructor()
  getMessage(): string
}
