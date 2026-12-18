import Foundation
import CoreText
import CoreGraphics

let text = String(decoding: FileHandle.standardInput.readDataToEndOfFile(), as: UTF8.self)
let path = URL(fileURLWithPath: CommandLine.arguments[1])
var page = CGRect(x: 0, y: 0, width: 595, height: 842)
guard let pdf = CGContext(path as CFURL, mediaBox: &page, nil) else { exit(1) }
let fontKey = NSAttributedString.Key(kCTFontAttributeName as String)
let body = NSMutableAttributedString(string: text, attributes: [fontKey: CTFontCreateWithName("PingFangSC-Regular" as CFString, 13, nil)])
if let title = text.components(separatedBy: .newlines).first, title.count <= 48 {
    body.addAttribute(fontKey, value: CTFontCreateWithName("PingFangSC-Semibold" as CFString, 19, nil), range: NSRange(location: 0, length: title.utf16.count))
}
var spacing: CGFloat = 8
let style = withUnsafePointer(to: &spacing) { pointer -> CTParagraphStyle in
    var setting = CTParagraphStyleSetting(spec: .lineSpacingAdjustment, valueSize: MemoryLayout<CGFloat>.size, value: pointer)
    return CTParagraphStyleCreate(&setting, 1)
}
body.addAttribute(NSAttributedString.Key(kCTParagraphStyleAttributeName as String), value: style, range: NSRange(location: 0, length: body.length))
let typesetter = CTFramesetterCreateWithAttributedString(body)
let bounds = CGPath(rect: page.insetBy(dx: 54, dy: 58), transform: nil)
var offset = 0
while offset < body.length {
    let frame = CTFramesetterCreateFrame(typesetter, CFRangeMake(offset, 0), bounds, nil)
    let count = CTFrameGetVisibleStringRange(frame).length
    guard count > 0 else { exit(2) }
    pdf.beginPDFPage(nil)
    CTFrameDraw(frame, pdf)
    pdf.endPDFPage()
    offset += count
}
pdf.closePDF()
