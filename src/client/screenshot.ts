import { toPng } from 'html-to-image';

export interface ScreenshotResult {
  screenshot: string; // base64 PNG (without data URI prefix)
  width: number;
  height: number;
}

export async function captureScreenshot(options: {
  selector?: string;
  fullPage?: boolean;
}): Promise<ScreenshotResult> {
  let target: HTMLElement;

  if (options.selector) {
    const el = document.querySelector(options.selector) as HTMLElement;
    if (!el) {
      throw new Error(`Element not found: ${options.selector}`);
    }
    target = el;
  } else {
    target = document.documentElement;
  }

  const dataUrl = await toPng(target, {
    quality: 0.85,
    pixelRatio: 1, // 1x for smaller payload; AI doesn't need retina
    cacheBust: true,
    skipAutoScale: true,
  });

  // Strip the data:image/png;base64, prefix
  const base64 = dataUrl.split(',')[1] || dataUrl;

  return {
    screenshot: base64,
    width: target.scrollWidth,
    height: target.scrollHeight,
  };
}
