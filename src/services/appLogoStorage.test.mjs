import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  MAX_LOGO_SIZE_BYTES,
  computeLogoLayout,
  detectLogoMimeFromBytes,
  parseSvgViewBoxDimensions,
  sanitizeSvgMarkup,
  validateAndPrepareLogoFile,
} from './appLogoStorage.js'

function mockFile(bytes, name, type = '') {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  return {
    name,
    type,
    size: arr.byteLength,
    arrayBuffer: async () => arr.buffer.slice(arr.byteOffset, arr.byteOffset + arr.byteLength),
  }
}

test('detectLogoMimeFromBytes identifies PNG, JPEG, WEBP, and SVG by file bytes, ignoring extension spoofing', () => {
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00])
  const jpgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
  const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])
  const svgBytes = new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>')
  const textBytes = new TextEncoder().encode('hello world not an image')

  assert.equal(detectLogoMimeFromBytes(pngBytes), 'image/png')
  assert.equal(detectLogoMimeFromBytes(jpgBytes), 'image/jpeg')
  assert.equal(detectLogoMimeFromBytes(webpBytes), 'image/webp')
  assert.equal(detectLogoMimeFromBytes(svgBytes), 'image/svg+xml')
  assert.equal(detectLogoMimeFromBytes(textBytes), '')
})

test('sanitizeSvgMarkup strips scripts, foreignObject, and inline event handlers', () => {
  const unsafe = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><foreignObject><div>x</div></foreignObject><circle cx="10" cy="10" r="8" onclick="evil()"/></svg>'
  const clean = sanitizeSvgMarkup(unsafe)
  assert.equal(clean.includes('<script'), false)
  assert.equal(clean.includes('<foreignObject'), false)
  assert.equal(clean.includes('onload='), false)
  assert.equal(clean.includes('onclick='), false)
  assert.equal(clean.includes('<circle'), true)
})

test('validateAndPrepareLogoFile rejects empty, oversized, and spoofed files', async () => {
  await assert.rejects(() => validateAndPrepareLogoFile(null), /Please choose an image/)
  await assert.rejects(() => validateAndPrepareLogoFile(mockFile([], 'empty.png', 'image/png')), /empty/)

  const oversized = new Uint8Array(MAX_LOGO_SIZE_BYTES + 1)
  oversized.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  await assert.rejects(() => validateAndPrepareLogoFile(mockFile(oversized, 'huge.png', 'image/png')), /2 MB/)

  const spoofedPng = mockFile(new TextEncoder().encode('not-a-png'), 'fake.png', 'image/png')
  await assert.rejects(() => validateAndPrepareLogoFile(spoofedPng), /Unsupported file format/)

  const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00])
  const prepared = await validateAndPrepareLogoFile(mockFile(validPng, 'logo.png', 'image/png'))
  assert.equal(prepared.mimeType, 'image/png')
  assert.equal(prepared.fileName, 'logo.png')
})

test('parseSvgViewBoxDimensions extracts dimensions from viewBox and attributes', () => {
  assert.deepEqual(
    parseSvgViewBoxDimensions('<svg viewBox="0 0 300 100"><rect width="300" height="100"/></svg>'),
    { width: 300, height: 100 }
  )
  assert.deepEqual(
    parseSvgViewBoxDimensions('<svg width="447px" height="447px"><circle r="10"/></svg>'),
    { width: 447, height: 447 }
  )
  assert.deepEqual(parseSvgViewBoxDimensions('<svg><rect/></svg>'), { width: 0, height: 0 })
})

test('computeLogoLayout scales square, horizontal, vertical, and trimmed images without distortion', () => {
  for (const size of [64, 128, 256, 447, 512, 1024]) {
    const preview = computeLogoLayout({ naturalWidth: size, naturalHeight: size }, { maxWidth: 260, maxHeight: 116 })
    assert.equal(preview.containerStyle.width, '116px')
    assert.equal(preview.containerStyle.aspectRatio, `${size} / ${size}`)
    assert.equal(preview.imgStyle.objectFit, 'contain')
  }

  const horizontal = computeLogoLayout({ naturalWidth: 300, naturalHeight: 100 }, { maxWidth: 260, maxHeight: 116 })
  assert.equal(horizontal.containerStyle.width, '260px')
  assert.equal(horizontal.containerStyle.aspectRatio, '300 / 100')

  const sidebarHorizontal = computeLogoLayout({ naturalWidth: 300, naturalHeight: 100 }, { maxWidth: 110, maxHeight: 44 })
  assert.equal(sidebarHorizontal.containerStyle.width, '110px')
  assert.equal(sidebarHorizontal.containerStyle.aspectRatio, '300 / 100')

  const vertical = computeLogoLayout({ naturalWidth: 100, naturalHeight: 300 }, { maxWidth: 260, maxHeight: 116 })
  assert.equal(vertical.containerStyle.width, '39px')
  assert.equal(vertical.containerStyle.aspectRatio, '100 / 300')

  const trimmed = computeLogoLayout(
    {
      naturalWidth: 400,
      naturalHeight: 400,
      contentWidth: 300,
      contentHeight: 150,
      leftFrac: 0.125,
      topFrac: 0.3125,
      widthFrac: 0.75,
      heightFrac: 0.375,
      trimmed: true,
    },
    { maxWidth: 260, maxHeight: 116 }
  )
  assert.equal(trimmed.containerStyle.width, '232px')
  assert.equal(trimmed.containerStyle.aspectRatio, '300 / 150')
  assert.equal(trimmed.imgStyle.position, 'absolute')
})
