export interface CompressImageOptions {
  /** Sisi maksimum (px) setelah diperkecil secara proporsional. Default 1280px. */
  maxDimension?: number;
  /** Jika true, foto dipotong persegi di tengah (cocok untuk foto profil). */
  cropSquare?: boolean;
  /** Batas panjang karakter string data URL hasil kompresi (default ~320 KB). */
  maxDataUrlLength?: number;
  /** Daftar tingkat kualitas JPEG yang dicoba berurutan dari tinggi ke rendah. */
  qualities?: number[];
  /** Jika true dan tetap terlalu besar setelah kualitas terendah, lempar error. */
  strictLimit?: boolean;
}

export interface CompressedImageResult {
  dataUrl: string;
  base64Data: string;
  mimeType: string;
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
}

const DEFAULT_QUALITIES = [0.82, 0.72, 0.62, 0.5, 0.4];

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64Length = commaIdx === -1 ? dataUrl.length : dataUrl.length - commaIdx - 1;
  return Math.floor((base64Length * 3) / 4);
}

/**
 * Mengompresi setiap gambar yang diunggah agar ukuran file jauh lebih ringan,
 * hemat kuota, cepat dimuat di HP, dan tidak membebani penyimpanan/server.
 */
export async function compressImageFile(
  file: File,
  options: CompressImageOptions = {}
): Promise<CompressedImageResult> {
  const {
    maxDimension = 1280,
    cropSquare = false,
    maxDataUrlLength = 320_000,
    qualities = DEFAULT_QUALITIES,
    strictLimit = false,
  } = options;

  if (!file.type.startsWith('image/')) {
    throw new Error('Berkas yang dipilih bukan gambar yang valid.');
  }

  // SVG tidak perlu dikonversi canvas agar tetap tajam
  if (file.type === 'image/svg+xml') {
    const rawDataUrl = await readFileAsDataUrl(file);
    const commaIdx = rawDataUrl.indexOf(',');
    return {
      dataUrl: rawDataUrl,
      base64Data: commaIdx === -1 ? '' : rawDataUrl.slice(commaIdx + 1),
      mimeType: file.type,
      width: 0,
      height: 0,
      originalBytes: file.size,
      compressedBytes: file.size,
    };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error('Gagal membaca gambar. Coba pilih file JPG, PNG, atau WebP lain.'));
      image.src = objectUrl;
    });

    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;
    if (!naturalWidth || !naturalHeight) {
      throw new Error('Dimensi gambar tidak valid.');
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan kompresi gambar.');
    }

    let currentMaxDim = maxDimension;
    let bestDataUrl = '';
    let finalWidth = naturalWidth;
    let finalHeight = naturalHeight;

    // Maksimal 3 langkah penurunan dimensi jika foto sangat detail
    for (let scaleStep = 0; scaleStep < 3; scaleStep++) {
      let sx = 0;
      let sy = 0;
      let sw = naturalWidth;
      let sh = naturalHeight;
      let dw = naturalWidth;
      let dh = naturalHeight;

      if (cropSquare) {
        const minSide = Math.min(naturalWidth, naturalHeight);
        sx = Math.max(0, (naturalWidth - minSide) / 2);
        sy = Math.max(0, (naturalHeight - minSide) / 2);
        sw = minSide;
        sh = minSide;
        dw = Math.min(minSide, currentMaxDim);
        dh = dw;
      } else {
        const maxSide = Math.max(naturalWidth, naturalHeight);
        if (maxSide > currentMaxDim) {
          const ratio = currentMaxDim / maxSide;
          dw = Math.max(1, Math.round(naturalWidth * ratio));
          dh = Math.max(1, Math.round(naturalHeight * ratio));
        }
      }

      canvas.width = dw;
      canvas.height = dh;
      finalWidth = dw;
      finalHeight = dh;

      // Isi latar putih agar gambar PNG transparan tidak berubah hitam saat ke JPEG
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, dw, dh);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

      for (const quality of qualities) {
        const candidate = canvas.toDataURL('image/jpeg', quality);
        bestDataUrl = candidate;
        if (candidate.length <= maxDataUrlLength) {
          const commaIdx = candidate.indexOf(',');
          return {
            dataUrl: candidate,
            base64Data: commaIdx === -1 ? '' : candidate.slice(commaIdx + 1),
            mimeType: 'image/jpeg',
            width: finalWidth,
            height: finalHeight,
            originalBytes: file.size,
            compressedBytes: estimateDataUrlBytes(candidate),
          };
        }
      }

      currentMaxDim = Math.max(200, Math.round(currentMaxDim * 0.72));
    }

    if (strictLimit && bestDataUrl.length > maxDataUrlLength) {
      throw new Error(
        'Ukuran foto terlalu besar setelah dikompresi. Pilih foto lain yang lebih ringan.'
      );
    }

    const commaIdx = bestDataUrl.indexOf(',');
    return {
      dataUrl: bestDataUrl,
      base64Data: commaIdx === -1 ? '' : bestDataUrl.slice(commaIdx + 1),
      mimeType: 'image/jpeg',
      width: finalWidth,
      height: finalHeight,
      originalBytes: file.size,
      compressedBytes: estimateDataUrlBytes(bestDataUrl),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result || !result.includes(',')) {
        reject(new Error('Gagal membaca berkas gambar.'));
        return;
      }
      resolve(result);
    };
    reader.onerror = () => reject(new Error('Tidak dapat membaca berkas dari perangkat.'));
    reader.readAsDataURL(file);
  });
}
