package com.margelo.nitro.app.splatview

class HybridSplatView : HybridSplatViewSpec() {
  override fun getMessage(): String = "Hello from SplatView"

  companion object : HybridSplatViewSpec.Companion {
    override fun constructor() = HybridSplatView()
  }
}
