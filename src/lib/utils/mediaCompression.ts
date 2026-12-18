const PHOTO_MAX_BYTES = 500 * 1024;
const VIDEO_MAX_BYTES = 12 * 1024 * 1024;
const VIDEO_MAX_DURATION = 60;
const VIDEO_AUDIO_BITRATE = 96000;
const VIDEO_MAX_BITRATE = 5000000;

export class MediaUserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaUserError';
  }
}

export interface CompressedMedia {
  blob: Blob;
  extension: 'webp' | 'webm';
  mimeType: string;
}

export interface VideoCompressionUpdate {
  progress: number;
  processedTime: number;
  duration: number;
  resolution: string;
  retrying: boolean;
}

async function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
}

function drawScaled(bitmap: ImageBitmap, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new MediaUserError('No se pudo procesar la imagen.');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function compressPhotoToWebp(file: File): Promise<CompressedMedia> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new MediaUserError('No se pudo leer la imagen. Prueba con una foto JPG, PNG o WebP.');
  }

  try {
    const maxSide = 1920;
    let scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 12; attempt++) {
      const canvas = drawScaled(bitmap, scale);
      let quality = 0.85;
      for (let q = 0; q < 6; q++) {
        const blob = await canvasToBlob(canvas, quality);
        if (!blob) throw new MediaUserError('No se pudo comprimir la imagen.');
        if (blob.type !== 'image/webp') {
          throw new MediaUserError('Este navegador no puede convertir fotos a WebP.');
        }
        if (blob.size <= PHOTO_MAX_BYTES) {
          return { blob, extension: 'webp', mimeType: 'image/webp' };
        }
        quality = Math.max(0.35, quality - 0.1);
      }
      scale *= 0.8;
    }
  } finally {
    bitmap.close();
  }

  throw new MediaUserError('La foto no se pudo reducir por debajo de 500 KB.');
}

function fitDimensions(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  };
}

export async function compressVideoToWebm(
  file: File,
  onProgress?: (update: VideoCompressionUpdate) => void,
  signal?: AbortSignal
): Promise<CompressedMedia> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') {
    throw new MediaUserError('Este navegador no puede comprimir videos. Usa Chrome, Edge o Firefox actualizado.');
  }

  const {
    ALL_FORMATS,
    BlobSource,
    BufferTarget,
    Conversion,
    Input,
    Output,
    Quality,
    WebMOutputFormat,
    getFirstEncodableAudioCodec,
    getFirstEncodableVideoCodec
  } = await import('mediabunny');

  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });

  try {
    if (!(await input.canRead())) {
      throw new MediaUserError('Formato de video no compatible.');
    }
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) throw new MediaUserError('El archivo no contiene video.');

    const duration = await input.computeDuration();
    if (!duration || !Number.isFinite(duration) || duration <= 0) {
      throw new MediaUserError('No se pudo leer la duración del video.');
    }
    if (duration > VIDEO_MAX_DURATION) {
      throw new MediaUserError(`El video dura ${Math.ceil(duration)} s y el máximo permitido es ${VIDEO_MAX_DURATION} s. Recórtalo antes de subirlo.`);
    }

    const sourceWidth = await videoTrack.getDisplayWidth();
    const sourceHeight = await videoTrack.getDisplayHeight();
    const hasAudio = (await input.getAudioTracks()).length > 0;
    const audioBitrate = VIDEO_AUDIO_BITRATE;
    const attempts = [
      { maxSide: 1280, budgetFactor: 1 },
      { maxSide: 960, budgetFactor: 0.78 },
      { maxSide: 640, budgetFactor: 0.6 }
    ];

    for (let attemptIndex = 0; attemptIndex < attempts.length; attemptIndex++) {
      if (signal?.aborted) throw new DOMException('Compresión cancelada.', 'AbortError');
      const { maxSide, budgetFactor } = attempts[attemptIndex];
      const { width, height } = fitDimensions(sourceWidth, sourceHeight, maxSide);
      const targetBits = VIDEO_MAX_BYTES * 0.92 * 8;
      const availableBitrate = targetBits / duration - (hasAudio ? audioBitrate : 0);
      const videoBitrate = Math.floor(Math.min(VIDEO_MAX_BITRATE, availableBitrate * budgetFactor));
      if (videoBitrate < 40000) continue;

      const resolution = `${width}×${height}`;
      const videoCodec = await getFirstEncodableVideoCodec(['vp8', 'vp9'], {
        width,
        height,
        bitrate: videoBitrate
      });
      if (!videoCodec) {
        throw new MediaUserError('Este navegador no puede codificar video en WebM.');
      }

      const audioCodec = hasAudio
        ? await getFirstEncodableAudioCodec(['opus'], { bitrate: audioBitrate })
        : null;

      const target = new BufferTarget();
      const output = new Output({ format: new WebMOutputFormat(), target });
      const conversion = await Conversion.init({
        input,
        output,
        copy: false,
        video: {
          codec: videoCodec,
          width,
          height,
          fit: 'contain',
          frameRate: 30,
          quality: new Quality({ bitrate: videoBitrate, bitrateMode: 'variable' })
        },
        audio: hasAudio && audioCodec
          ? {
              codec: audioCodec,
              quality: new Quality({ bitrate: audioBitrate })
            }
          : { discard: true }
      });

      if (!conversion.isValid) continue;

      const retrying = attemptIndex > 0;
      const isCanceled = () => signal?.aborted === true;
      const abortHandler = () => { void conversion.cancel(); };
      signal?.addEventListener('abort', abortHandler, { once: true });
      conversion.onProgress = (progress, processedTime) => {
        onProgress?.({ progress, processedTime, duration, resolution, retrying });
      };
      onProgress?.({ progress: 0, processedTime: 0, duration, resolution, retrying });
      try {
        await conversion.execute();
      } catch (error) {
        if (isCanceled()) throw new DOMException('Compresión cancelada.', 'AbortError');
        throw error;
      } finally {
        signal?.removeEventListener('abort', abortHandler);
      }
      if (isCanceled()) throw new DOMException('Compresión cancelada.', 'AbortError');

      const buffer = target.buffer;
      if (!buffer) throw new MediaUserError('No se pudo generar el video comprimido.');
      if (buffer.byteLength <= VIDEO_MAX_BYTES) {
        return { blob: new Blob([buffer], { type: 'video/webm' }), extension: 'webm', mimeType: 'video/webm' };
      }
      if (attemptIndex < attempts.length - 1) {
        const next = attempts[attemptIndex + 1];
        const nextDims = fitDimensions(sourceWidth, sourceHeight, next.maxSide);
        onProgress?.({
          progress: 0,
          processedTime: 0,
          duration,
          resolution: `${nextDims.width}×${nextDims.height}`,
          retrying: true
        });
      }
    }
  } finally {
    input.dispose();
  }

  throw new MediaUserError('El video no se pudo reducir por debajo de 12 MB. Prueba con un video más corto.');
}
