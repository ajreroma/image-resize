/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ImagePage, FormatterMode } from '../types';

/**
 * Loads an image from an Object URL of a file and returns an HTMLImageElement
 */
export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(new Error('Failed to load image: ' + err));
    img.src = url;
  });
}

/**
 * Renders an ImagePage onto a 1920x1080 canvas.
 * Handles background blur fit and direct cover cropping depending on mode and page specs.
 */
export async function renderPageToCanvas(
  page: ImagePage,
  canvas: HTMLCanvasElement
): Promise<void> {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not obtain 2D canvas context');
  }

  // Set explicit high-resolution dimensions
  canvas.width = 1920;
  canvas.height = 1080;

  // Clear canvas
  ctx.clearRect(0, 0, 1920, 1080);

  // Load the image source
  const img = await loadImage(page.objectUrl);

  const imgW = img.naturalWidth || page.width;
  const imgH = img.naturalHeight || page.height;

  if (page.mode === 'cropped-cover') {
    // Mode: Crop image to cover 1920x1080 fully, maintaining aspect ratio.
    const scale = Math.max(1920 / imgW, 1080 / imgH);
    const w = imgW * scale;
    const h = imgH * scale;

    // Determine coordinate alignment based on crop position
    let x = (1920 - w) / 2;
    let y = (1080 - h) / 2;

    if (page.cropPosition === 'top') {
      y = 0;
    } else if (page.cropPosition === 'bottom') {
      y = 1080 - h;
    } else if (page.cropPosition === 'left') {
      x = 0;
    } else if (page.cropPosition === 'right') {
      x = 1920 - w;
    }

    ctx.save();
    // No blur filter for cropped-cover
    ctx.filter = 'none';
    // Draw centered cover cropping
    ctx.drawImage(img, x, y, w, h);
    ctx.restore();

  } else {
    // Mode: blur-fit
    // 1. Draw blurred cover background
    const scaleCover = Math.max(1920 / imgW, 1080 / imgH);
    // Expand background scaling slightly (1.08x) to avoid blurred margins displaying white gaps
    const bgScale = scaleCover * 1.08;
    const wBg = imgW * bgScale;
    const hBg = imgH * bgScale;
    const xBg = (1920 - wBg) / 2;
    const yBg = (1080 - hBg) / 2;

    ctx.save();
    // Apply blur and brightness filter
    ctx.filter = `blur(${page.blurRadius}px) brightness(${page.blurBrightness}%)`;
    ctx.drawImage(img, xBg, yBg, wBg, hBg);
    ctx.restore();

    // 2. Draw modern translucent solid darkening overlay to increase pop and uniformity
    if (page.blurOpacity > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(15, 23, 42, ${page.blurOpacity})`; // deep slate translucent filter
      ctx.fillRect(0, 0, 1920, 1080);
      ctx.restore();
    }

    // 3. Draw foreground image (contained beautifully within 1920x1080 frame)
    const scaleContain = Math.min(1920 / imgW, 1080 / imgH);
    const wFg = imgW * scaleContain;
    const hFg = imgH * scaleContain;
    const xFg = (1920 - wFg) / 2;
    const yFg = (1080 - hFg) / 2;

    ctx.save();
    ctx.filter = 'none';
    // Draw standard drop shadow behind the foreground to enhance visual premium separation
    ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 10;
    ctx.drawImage(img, xFg, yFg, wFg, hFg);
    ctx.restore();
  }
}

/**
 * Automatically decides the initial mode of an image based on its dimensions.
 * Core rule:
 * - If smaller than 1920 x 1080 (both dimensions under standard HD boundaries): 'blur-fit'
 * - If larger than 1920 x 1080 (at least one dimension meets or exceeds standard HD boundaries): 'cropped-cover'
 */
export function determineInitialMode(width: number, height: number): FormatterMode {
  // Always fit portrait images with background blur to prevent cropping out key areas
  if (height > width) {
    return 'blur-fit';
  }
  if (width < 1920 && height < 1080) {
    return 'blur-fit';
  }
  return 'cropped-cover';
}
