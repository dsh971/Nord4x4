// Checks and compares the G7c screenshots. Both modes take <expected>, a file naming one picture a
// line (e2e/screens.sh writes it from e2e/screens.txt), and fail unless each folder holds exactly
// those pictures, every one readable:
//   compare-screens check <expected> <dir>
//   compare-screens compare <expected> <baselines> <shots> <diffs>
// A picture fails the compare when more than MAX_CHANGED_PIXELS differ by more than
// CHANNEL_TOLERANCE in any channel, outside the home indicator. Each failure writes a diff (the
// baseline faded, changed pixels red) to <diffs>. Exits 1 on any failure, 2 on bad arguments.
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

// Repeat captures of an unchanged screen differ by a few anti-aliased pixels at most; a label moved
// 4 pt changes thousands (both measured on 2026-12-03).
let CHANNEL_TOLERANCE = 16
let MAX_CHANGED_PIXELS = 200

// The home indicator, which iOS shows or hides on its own, on the iPhone 16e at 3×. The dev client's
// floating Tools button is turned off at launch instead (capture-state.yaml), so no corner is hidden.
func homeIndicator(width: Int, height: Int) -> CGRect {
  CGRect(x: width / 4, y: height - 60, width: width / 2, height: 60)
}

struct Pixels {
  let width: Int
  let height: Int
  let rgba: [UInt8]
}

func load(_ url: URL) -> Pixels? {
  guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
    let image = CGImageSourceCreateImageAtIndex(source, 0, nil)
  else { return nil }
  let width = image.width
  let height = image.height
  var rgba = [UInt8](repeating: 0, count: width * height * 4)
  // The context draws through its buffer, so the pointer has to outlive the draw: a bare `&rgba` is
  // valid only for the CGContext call.
  let isDrawn = rgba.withUnsafeMutableBytes { buffer -> Bool in
    guard
      let context = CGContext(
        data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
        bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return false }
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    return true
  }
  guard isDrawn else { return nil }
  return Pixels(width: width, height: height, rgba: rgba)
}

func save(_ pixels: Pixels, to url: URL) -> Bool {
  var rgba = pixels.rgba
  // The context and its image are made inside the closure, while the buffer's pointer is valid.
  let image = rgba.withUnsafeMutableBytes { buffer -> CGImage? in
    CGContext(
      data: buffer.baseAddress, width: pixels.width, height: pixels.height, bitsPerComponent: 8,
      bytesPerRow: pixels.width * 4, space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)?.makeImage()
  }
  guard
    let image,
    let destination = CGImageDestinationCreateWithURL(
      url as CFURL, UTType.png.identifier as CFString, 1, nil)
  else { return false }
  CGImageDestinationAddImage(destination, image, nil)
  return CGImageDestinationFinalize(destination)
}

/// The number of pixels that changed outside the home indicator, and a diff picture showing them.
func compare(_ baseline: Pixels, _ shot: Pixels) -> (changed: Int, diff: Pixels) {
  let mask = homeIndicator(width: baseline.width, height: baseline.height)
  var diff = baseline.rgba
  var changed = 0
  for y in 0..<baseline.height {
    for x in 0..<baseline.width {
      let i = (y * baseline.width + x) * 4
      let point = CGPoint(x: x, y: y)
      let isMasked = mask.contains(point)
      let isChanged =
        !isMasked
        && (0..<3).contains { abs(Int(baseline.rgba[i + $0]) - Int(shot.rgba[i + $0])) > CHANNEL_TOLERANCE }
      if isChanged {
        changed += 1
        diff[i] = 255
        diff[i + 1] = 0
        diff[i + 2] = 0
      } else {
        for c in 0..<3 { diff[i + c] = UInt8(155 + Int(baseline.rgba[i + c]) * 100 / 255) }
      }
    }
  }
  return (changed, Pixels(width: baseline.width, height: baseline.height, rgba: diff))
}

func fail(_ message: String, code: Int32 = 1) -> Never {
  FileHandle.standardError.write("\(message)\n".data(using: .utf8)!)
  exit(code)
}

let usage = """
  usage: compare-screens check <expected> <dir>
         compare-screens compare <expected> <baselines> <shots> <diffs>
  """
let files = FileManager.default

/// The picture names in the expected list; exits when it can't be read or names nothing.
func expectedNames(in url: URL) -> [String] {
  guard let text = try? String(contentsOf: url, encoding: .utf8) else {
    fail("Couldn't read the expected picture list \(url.path)")
  }
  let names = text.split(whereSeparator: \.isNewline).map(String.init).filter { !$0.isEmpty }
  guard !names.isEmpty else { fail("The expected picture list \(url.path) names no pictures") }
  guard Set(names).count == names.count else { fail("The expected picture list \(url.path) repeats a name") }
  return names
}

/// The pictures in `directory`, each loaded, or a failure for every one missing, extra or unreadable.
func loadSet(_ expected: [String], in directory: URL) -> (pictures: [String: Pixels], failures: [String]) {
  let found: [String]
  do {
    found = try files.contentsOfDirectory(atPath: directory.path).filter { $0.hasSuffix(".png") }
  } catch {
    return ([:], ["\(directory.path): couldn't be read (\(error.localizedDescription))"])
  }
  var failures = Set(found).subtracting(expected).sorted().map {
    "\(directory.path)/\($0): not in the expected list (e2e/screens.txt)"
  }
  var pictures: [String: Pixels] = [:]
  for name in expected {
    if !found.contains(name) {
      failures.append("\(directory.path)/\(name): missing")
    } else if let picture = load(directory.appendingPathComponent(name)) {
      pictures[name] = picture
    } else {
      failures.append("\(directory.path)/\(name): couldn't read the picture")
    }
  }
  return (pictures, failures)
}

func finish(_ failures: [String], passed: String) -> Never {
  for failure in failures { print("FAIL \(failure)") }
  if failures.isEmpty { print(passed) }
  exit(failures.isEmpty ? 0 : 1)
}

let arguments = Array(CommandLine.arguments.dropFirst())
switch (arguments.first, arguments.count) {
case ("check", 3):
  let expected = expectedNames(in: URL(fileURLWithPath: arguments[1]))
  let (_, failures) = loadSet(expected, in: URL(fileURLWithPath: arguments[2]))
  finish(failures, passed: "All \(expected.count) pictures taken")

case ("compare", 5):
  let expected = expectedNames(in: URL(fileURLWithPath: arguments[1]))
  let baselines = loadSet(expected, in: URL(fileURLWithPath: arguments[2]))
  let shots = loadSet(expected, in: URL(fileURLWithPath: arguments[3]))
  let diffs = URL(fileURLWithPath: arguments[4])
  var failures = baselines.failures + shots.failures
  do {
    try files.createDirectory(at: diffs, withIntermediateDirectories: true)
  } catch {
    failures.append("\(diffs.path): couldn't be created (\(error.localizedDescription))")
  }
  var compared = 0
  for name in expected {
    guard let baseline = baselines.pictures[name], let shot = shots.pictures[name] else { continue }
    compared += 1
    guard baseline.width == shot.width, baseline.height == shot.height else {
      failures.append("\(name): \(shot.width)×\(shot.height), baseline \(baseline.width)×\(baseline.height)")
      continue
    }
    let (changed, diff) = compare(baseline, shot)
    if changed > MAX_CHANGED_PIXELS {
      let diffURL = diffs.appendingPathComponent(name)
      let wrote = save(diff, to: diffURL)
      failures.append("\(name): \(changed) pixels changed; diff \(wrote ? diffURL.path : "couldn't be written")")
    } else {
      print("\(name): matches (\(changed) pixels within noise)")
    }
  }
  if compared == 0 {
    failures.append("no picture was compared")
  }
  finish(failures, passed: "All \(compared) pictures match their baselines")

default:
  fail(usage, code: 2)
}
