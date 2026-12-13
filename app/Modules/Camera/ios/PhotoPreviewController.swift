internal import QuickLook
internal import UIKit

final class PhotoPreviewController: QLPreviewController, QLPreviewControllerDataSource {
  private let photoURL: URL

  init(url: URL) {
    photoURL = url
    super.init(nibName: nil, bundle: nil)
    dataSource = self
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }
  func numberOfPreviewItems(in controller: QLPreviewController) -> Int { 1 }
  func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> any QLPreviewItem {
    photoURL as NSURL
  }
}
