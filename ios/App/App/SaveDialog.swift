import Foundation
#if canImport(UIKit)
import UIKit
#endif

/// Files owns the destination. It confirms the export with one URL, which stays here.
@MainActor final class SaveDialog: NSObject, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
    enum Answer { case saved, cancelled, failed }
    let picker: UIDocumentPickerViewController
    private var reply: ((Answer) -> Void)?

    init(file: URL, reply: @escaping (Answer) -> Void) {
        picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
        self.reply = reply
        super.init()
        picker.delegate = self
    }

    private func finish(_ answer: Answer) {
        let callback = reply
        reply = nil
        callback?(answer)
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        if controller === picker { finish(urls.count == 1 && urls[0].isFileURL ? .saved : .failed) }
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        if controller === picker { finish(.cancelled) }
    }

    func presentationControllerDidDismiss(_ controller: UIPresentationController) {
        if controller.presentedViewController === picker { finish(.cancelled) }
    }
}
