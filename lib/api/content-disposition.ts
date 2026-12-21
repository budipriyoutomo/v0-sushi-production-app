/**
 * Nama berkas dari header `Content-Disposition` unduhan server (.xlsx).
 *
 * `fallback` dipakai kalau header tidak sampai — di balik proxy yang menyaring
 * header, unduhan tetap harus punya nama yang masuk akal.
 */
export function filenameFromDisposition(disposition: string | undefined, fallback: string): string {
  if (!disposition) return fallback

  // `filename*=UTF-8''...` didahulukan: itu bentuk yang membawa karakter non-ASCII.
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim())
    } catch {
      // Header rusak — pakai cadangan, bukan nama setengah ter-decode.
    }
  }

  const plain = /filename="?([^"';]+)"?/i.exec(disposition)

  return plain ? plain[1].trim() : fallback
}
