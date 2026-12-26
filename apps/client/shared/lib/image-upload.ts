const OPTIMIZABLE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DEFAULT_MAX_DIMENSION = 2048;
const DEFAULT_WEBP_QUALITY = 0.85;

export const MAX_UPLOAD_TOTAL_BYTES = 4 * 1024 * 1024;

type LoadedImageSource = {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
};

const toWebpFileName = (name: string) => {
  const replaced = name.replace(/\.(jpe?g|png|webp)$/i, '.webp');
  return replaced.endsWith('.webp') ? replaced : `${replaced}.webp`;
};

const loadImageSource = async (file: File): Promise<LoadedImageSource | null> => {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close()
      };
    } catch {
      // createImageBitmap 실패 시 Image 엘리먼트 경로로 폴백합니다.
    }
  }

  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null;
  }

  const objectUrl = URL.createObjectURL(file);
  return new Promise<LoadedImageSource | null>((resolve) => {
    let settled = false;
    const finish = (result: LoadedImageSource | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!result) URL.revokeObjectURL(objectUrl);
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), 500);
    const img = new Image();
    img.onload = () => {
      finish({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl)
      });
    };
    img.onerror = () => finish(null);
    img.src = objectUrl;
  });
};

/**
 * 업로드 대상 이미지(JPG·PNG·WebP)를 영수증·명세서 가독성을 유지하는 범위(최대 2048px)에서 WebP로 변환해 용량을 줄입니다.
 * 비이미지 파일이거나 변환 결과가 원본보다 크거나 브라우저가 WebP 인코딩을 지원하지 않으면 원본 파일을 그대로 반환합니다.
 */
export const optimizeUploadImage = async (file: File, options?: { maxDimension?: number; quality?: number }): Promise<File> => {
  if (!OPTIMIZABLE_IMAGE_TYPES.has(file.type) || typeof document === 'undefined') {
    return file;
  }

  let canvas: HTMLCanvasElement;
  let context: CanvasRenderingContext2D | null = null;
  try {
    canvas = document.createElement('canvas');
    context = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  } catch {
    return file;
  }
  if (!context || typeof canvas.toBlob !== 'function') {
    return file;
  }

  const loaded = await loadImageSource(file);
  if (!loaded) return file;

  try {
    const maxDimension = options?.maxDimension ?? DEFAULT_MAX_DIMENSION;
    const quality = options?.quality ?? DEFAULT_WEBP_QUALITY;
    const longestSide = Math.max(loaded.width, loaded.height);
    const scale = longestSide > maxDimension ? maxDimension / longestSide : 1;
    const targetWidth = Math.max(1, Math.round(loaded.width * scale));
    const targetHeight = Math.max(1, Math.round(loaded.height * scale));

    canvas.width = targetWidth;
    canvas.height = targetHeight;
    context.drawImage(loaded.source, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/webp', quality);
    });

    if (!blob || blob.type !== 'image/webp' || blob.size >= file.size) {
      return file;
    }

    return new File([blob], toWebpFileName(file.name), {
      type: 'image/webp',
      lastModified: file.lastModified
    });
  } catch {
    return file;
  } finally {
    loaded.cleanup();
  }
};
