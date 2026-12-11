import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
})

// jsdom's `Blob` has no `arrayBuffer` (every browser does): it is read with its `FileReader`.
if (typeof Blob !== 'undefined' && typeof FileReader !== 'undefined' && typeof Blob.prototype.arrayBuffer !== 'function') {
  Blob.prototype.arrayBuffer = function (this: Blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as ArrayBuffer)
      reader.onerror = () => reject(reader.error ?? new Error('The blob could not be read.'))
      reader.readAsArrayBuffer(this)
    })
  }
}
