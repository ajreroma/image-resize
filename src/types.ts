/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type FormatterMode = 'blur-fit' | 'cropped-cover';

export interface ImagePage {
  id: string;
  name: string;
  file: File;
  objectUrl: string;
  width: number;
  height: number;
  mode: FormatterMode;
  blurRadius: number;      // default: 40
  blurOpacity: number;     // default: 0.25 (dark overlay opacity)
  blurBrightness: number;  // default: 100 (%)
  cropPosition: 'center' | 'top' | 'bottom' | 'left' | 'right'; // default center
  zoom: number;            // override scale if needed, standard 1.0
  aspectRatioLabel: string;
  originalSizeLabel: string;
}
