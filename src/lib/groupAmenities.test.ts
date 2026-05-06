// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createCanvas, Image as CanvasImage } from 'canvas'
import { resizePhotoIfNeeded } from './groupAmenities'

const TWO_MB = 2 * 1024 * 1024

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('resizePhotoIfNeeded', () => {
  it('returns the file unchanged when size is ≤2MB', async () => {
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:mock'),
      writable: true,
      configurable: true,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      writable: true,
      configurable: true,
    })
    const small = new File(['x'], 'photo.jpg', { type: 'image/jpeg' })
    expect(small.size).toBeLessThanOrEqual(TWO_MB)
    const result = await resizePhotoIfNeeded(small)
    expect(result).toBe(small)
  })

  it('returns a Blob ≤2MB when the file exceeds 2MB', async () => {
    // Build a 2000×1500 random-noise JPEG using node-canvas.
    // Random noise is incompressible by JPEG, so quality=1 produces a file well over 2MB.
    const src = createCanvas(2000, 1500)
    const ctx2d = src.getContext('2d')
    const imgData = ctx2d.createImageData(2000, 1500)
    for (let i = 0; i < imgData.data.length; i++) imgData.data[i] = (Math.random() * 256) | 0
    ctx2d.putImageData(imgData, 0, 0)

    const jpegBuf = src.toBuffer('image/jpeg', { quality: 1 })
    // Confirm the fixture is actually over 2MB before trusting the test result
    expect(jpegBuf.byteLength).toBeGreaterThan(TWO_MB)

    // Encode as data URL so node-canvas Image can load it (data URLs are supported)
    const dataUrl = `data:image/jpeg;base64,${jpegBuf.toString('base64')}`

    // URL.createObjectURL must return something Image can load; use the data URL directly
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => dataUrl),
      writable: true,
      configurable: true,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      writable: true,
      configurable: true,
    })

    // Replace global Image with node-canvas Image so it loads the data URL,
    // populates naturalWidth/naturalHeight, and fires onload for real
    vi.stubGlobal('Image', CanvasImage)

    const bigFile = new File([jpegBuf], 'large.jpg', { type: 'image/jpeg' })
    expect(bigFile.size).toBeGreaterThan(TWO_MB)

    // Real Image loading + real canvas drawImage + real toBlob(jpeg, 0.85)
    const result = await resizePhotoIfNeeded(bigFile)
    expect(result.size).toBeLessThanOrEqual(TWO_MB)
  }, 60000) // canvas JPEG encoding is CPU-intensive; allow up to 60s

  it('resolves even when canvas cannot produce a small enough blob (min scale fallback)', async () => {
    // This test is intentionally mock-based: it drives the loop-termination path
    // (scale <= 0.15 cutoff) which requires toBlob to always return a large blob.
    // It verifies behavioral correctness of the loop, not the AC3 size guarantee.
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:mock'),
      writable: true,
      configurable: true,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      writable: true,
      configurable: true,
    })

    class FakeImage {
      naturalWidth = 100
      naturalHeight = 100
      onload?: () => void
      onerror?: () => void
      set src(_: string) {
        setTimeout(() => this.onload?.(), 0)
      }
    }
    vi.stubGlobal('Image', FakeImage)

    const stubbornBlob = new Blob([new ArrayBuffer(3 * 1024 * 1024)], { type: 'image/jpeg' })
    const mockCtx = { drawImage: vi.fn() }
    let callCount = 0
    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => mockCtx),
      toBlob: vi.fn((cb: (b: Blob | null) => void) => {
        callCount++
        cb(stubbornBlob)
      }),
    }
    const origCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') return mockCanvas as unknown as HTMLCanvasElement
      return origCreate(tag)
    })

    const bigFile = new File([new ArrayBuffer(3 * 1024 * 1024)], 'immovable.jpg', {
      type: 'image/jpeg',
    })
    const result = await resizePhotoIfNeeded(bigFile)
    expect(result).toBeTruthy()
    expect(callCount).toBeGreaterThan(1)
  })
})
