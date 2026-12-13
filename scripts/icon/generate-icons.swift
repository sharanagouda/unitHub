// Renders the UnitHub app icon at every size iOS and Android need.
// Usage: swift scripts/icon/generate-icons.swift   (from repo root)
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

func rgb(_ hex: UInt32, _ a: CGFloat = 1) -> CGColor {
  CGColor(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
          blue: CGFloat(hex & 0xFF) / 255, alpha: a)
}
let gradTop = rgb(0x14B886), gradBottom = rgb(0x05704C)
let brand = rgb(0x079568), white = rgb(0xFFFFFF)
let space = CGColorSpaceCreateDeviceRGB()

enum Shape { case fullBleed, roundedRect, circle, none }

func drawBackground(_ c: CGContext, _ s: CGFloat, _ shape: Shape) {
  guard shape != .none else { return }
  c.saveGState()
  let r = CGRect(x: 0, y: 0, width: s, height: s)
  switch shape {
  case .roundedRect:
    let inset = r.insetBy(dx: s * 0.04, dy: s * 0.04)
    c.addPath(CGPath(roundedRect: inset, cornerWidth: s * 0.2, cornerHeight: s * 0.2, transform: nil)); c.clip()
  case .circle:
    c.addEllipse(in: r.insetBy(dx: s * 0.02, dy: s * 0.02)); c.clip()
  default: break
  }
  let g = CGGradient(colorsSpace: space, colors: [gradTop, gradBottom] as CFArray, locations: [0, 1])!
  c.drawLinearGradient(g, start: CGPoint(x: 0, y: 0), end: CGPoint(x: s * 0.3, y: s), options: [])
  c.restoreGState()
}

// House glyph in a unit box (y down), placed in `box`.
func drawGlyph(_ c: CGContext, _ box: CGRect) {
  func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: box.minX + x * box.width, y: box.minY + y * box.height) }
  let w = box.width
  let house = CGMutablePath()
  house.move(to: p(0.5, 0.03)); house.addLine(to: p(0.97, 0.45)); house.addLine(to: p(0.86, 0.45))
  house.addLine(to: p(0.86, 0.98)); house.addLine(to: p(0.14, 0.98)); house.addLine(to: p(0.14, 0.45))
  house.addLine(to: p(0.03, 0.45)); house.closeSubpath()
  c.saveGState()
  c.setShadow(offset: CGSize(width: 0, height: w * 0.025), blur: w * 0.05, color: rgb(0x003322, 0.28))
  c.setFillColor(white); c.setStrokeColor(white)
  c.setLineJoin(.round); c.setLineWidth(w * 0.06)
  c.addPath(house); c.drawPath(using: .fillStroke)
  c.restoreGState()
  // 2x2 "units" windows
  c.setFillColor(brand)
  let ws: CGFloat = 0.19, gap: CGFloat = 0.07, x0 = 0.5 - ws - gap / 2
  for (row, y) in [0.50, 0.76].enumerated() {
    for col in 0..<2 {
      let x = x0 + CGFloat(col) * (ws + gap)
      let rect = CGRect(origin: p(x, CGFloat(y)), size: CGSize(width: ws * w, height: ws * box.height))
      c.addPath(CGPath(roundedRect: rect, cornerWidth: w * 0.04, cornerHeight: w * 0.04, transform: nil))
      _ = row
    }
  }
  c.fillPath()
}

func render(_ px: Int, shape: Shape, glyphFrac: CGFloat, opaque: Bool, to path: String) {
  let s = CGFloat(px)
  let info = opaque ? CGImageAlphaInfo.noneSkipLast.rawValue : CGImageAlphaInfo.premultipliedLast.rawValue
  let c = CGContext(data: nil, width: px, height: px, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: info)!
  c.translateBy(x: 0, y: s); c.scaleBy(x: 1, y: -1) // y down
  c.interpolationQuality = .high; c.setShouldAntialias(true)
  if opaque { c.setFillColor(gradBottom); c.fill(CGRect(x: 0, y: 0, width: s, height: s)) }
  drawBackground(c, s, shape)
  let g = s * glyphFrac
  drawGlyph(c, CGRect(x: (s - g) / 2, y: (s - g) / 2 - s * 0.01, width: g, height: g))
  let url = URL(fileURLWithPath: path)
  try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
  let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)!
  CGImageDestinationAddImage(dest, c.makeImage()!, nil); CGImageDestinationFinalize(dest)
  print("wrote \(path) (\(px)px)")
}

let root = FileManager.default.currentDirectoryPath
// iOS: full-bleed opaque squares (iOS applies its own mask)
let ios = "\(root)/ios/UnitHub/Images.xcassets/AppIcon.appiconset"
for (name, px) in [("Icon-40", 40), ("Icon-60", 60), ("Icon-58", 58), ("Icon-87", 87), ("Icon-80", 80),
                   ("Icon-120", 120), ("Icon-180", 180), ("Icon-1024", 1024)] {
  render(px, shape: .fullBleed, glyphFrac: 0.56, opaque: true, to: "\(ios)/\(name).png")
}
// Android legacy + round + adaptive foreground
let res = "\(root)/android/app/src/main/res"
for (d, px) in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)] {
  render(px, shape: .roundedRect, glyphFrac: 0.52, opaque: false, to: "\(res)/mipmap-\(d)/ic_launcher.png")
  render(px, shape: .circle, glyphFrac: 0.50, opaque: false, to: "\(res)/mipmap-\(d)/ic_launcher_round.png")
  render(px * 9 / 4, shape: .none, glyphFrac: 0.42, opaque: false, to: "\(res)/mipmap-\(d)/ic_launcher_foreground.png")
}
// Play Store listing icon + a master for reference
render(512, shape: .fullBleed, glyphFrac: 0.56, opaque: true, to: "\(root)/scripts/icon/play-store-512.png")
render(1024, shape: .fullBleed, glyphFrac: 0.56, opaque: true, to: "\(root)/scripts/icon/master-1024.png")
