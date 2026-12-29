import Foundation

// The Mac calls the actual delegate with each answer. The walk opens Files on the simulator.
protocol UIDocumentPickerDelegate: AnyObject {}
protocol UIAdaptivePresentationControllerDelegate: AnyObject {}
class UIPresentationController {
    unowned let presentedViewController: UIDocumentPickerViewController
    weak var delegate: UIAdaptivePresentationControllerDelegate?
    init(_ controller: UIDocumentPickerViewController) {
        presentedViewController = controller
    }
}
class UIDocumentPickerViewController {
    let files: [URL]
    let copy: Bool
    weak var delegate: UIDocumentPickerDelegate?
    lazy var presentationController: UIPresentationController? = UIPresentationController(self)

    init(forExporting files: [URL], asCopy: Bool) {
        self.files = files
        self.copy = asCopy
    }
}

@main struct SaveDialogTest {
    @MainActor static func main() {
        let file = URL(fileURLWithPath: "/private/ticket.pdf")
        let target = URL(fileURLWithPath: "/chosen/ticket.pdf")
        for result in ["saved", "cancelled", "empty", "many", "dismissed", "no file"] {
            var answers: [SaveDialog.Answer] = []
            let dialog = SaveDialog(file: file) { answers.append($0) }
            let picker = dialog.picker
            precondition(picker.files == [file] && picker.copy && picker.delegate === dialog)
            let other = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
            dialog.documentPickerWasCancelled(other)
            precondition(answers.isEmpty)
            switch result {
            case "saved": dialog.documentPicker(picker, didPickDocumentsAt: [target])
            case "cancelled": dialog.documentPickerWasCancelled(picker)
            case "empty": dialog.documentPicker(picker, didPickDocumentsAt: [])
            case "many": dialog.documentPicker(picker, didPickDocumentsAt: [target, target])
            case "no file": dialog.documentPicker(picker, didPickDocumentsAt: [URL(string: "about:blank")!])
            default:
                let presentation = picker.presentationController!
                picker.presentationController = nil
                dialog.presentationControllerDidDismiss(presentation)
            }
            dialog.documentPickerWasCancelled(picker)
            dialog.documentPicker(picker, didPickDocumentsAt: [target])
            switch result {
            case "saved": precondition(answers == [.saved])
            case "cancelled", "dismissed": precondition(answers == [.cancelled])
            default: precondition(answers == [.failed])
            }
        }
        print("OK  Files answers once for save, cancel, dismissal and missing or extra files")
    }
}
