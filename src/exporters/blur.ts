/** Blur and saturation for browsers whose canvas has no filter (Safari). Works on RGBA pixels in place. */

/** Averages every pixel with its neighbours in one direction. The edge pixels are repeated outwards. */
function pass(from: Uint8ClampedArray, to: Uint8ClampedArray, count: number, length: number, step: number, line: number, radius: number): void {
  const size = 2 * radius + 1;
  for (let l = 0; l < count; l++) {
    const start = l * line, last = start + (length - 1) * step;
    for (let c = 0; c < 4; c++) {
      let sum = from[start + c] * radius;
      for (let i = 0; i <= radius; i++) sum += from[Math.min(start + i * step, last) + c];
      for (let i = 0; i < length; i++) {
        const at = start + i * step;
        to[at + c] = sum / size;
        sum += from[Math.min(at + (radius + 1) * step, last) + c] - from[Math.max(at - radius * step, start) + c];
      }
    }
  }
}

/** Three averages in a row come close to a Gaussian blur with this standard deviation. */
export function blurPixels(data: Uint8ClampedArray, w: number, h: number, sigma: number): void {
  const radius = Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2);
  if (radius < 1) return;
  const other = new Uint8ClampedArray(data.length);
  for (let i = 0; i < 3; i++) {
    pass(data, other, h, w, 4, w * 4, radius);
    pass(other, data, w, h, w * 4, 4, radius);
  }
}

/** The same sums as the CSS filter saturate(). */
export function saturatePixels(data: Uint8ClampedArray, s: number): void {
  if (s === 1) return;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2], grey = 0.213 * r + 0.715 * g + 0.072 * b;
    data[i] = grey + (r - grey) * s;
    data[i + 1] = grey + (g - grey) * s;
    data[i + 2] = grey + (b - grey) * s;
  }
}

let filters: boolean | undefined;
/** Some browsers have the property but ignore it, so this looks at what is really drawn. */
export function canvasFilters(): boolean {
  if (filters !== undefined) return filters;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 9;
  const ctx = canvas.getContext('2d')!;
  ctx.filter = 'blur(2px)';
  ctx.fillRect(4, 4, 1, 1);
  return (filters = ctx.getImageData(4, 4, 1, 1).data[3] < 200);
}

/** The averages reach a whole number of pixels, so only some sizes come out exact. This one does, with a reach of 4. */
export const EXACT = Math.sqrt(20);

/** A blurred copy of the canvas, made at a smaller size because the detail is lost anyway. */
export function blurredCopy(source: HTMLCanvasElement, sigma: number, saturation: number): HTMLCanvasElement {
  const shrink = Math.max(1, sigma / EXACT), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width / shrink));
  canvas.height = Math.max(1, Math.round(source.height / shrink));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  blurPixels(image.data, canvas.width, canvas.height, sigma / shrink);
  saturatePixels(image.data, saturation);
  ctx.putImageData(image, 0, 0);
  return canvas;
}
