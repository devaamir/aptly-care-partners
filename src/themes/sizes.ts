import { Dimensions, PixelRatio } from 'react-native';

const screen = Dimensions.get('screen');
const window = Dimensions.get('window');

// Designs were made for a 420pt-wide phone. SIZE() scales from the device's
// shorter screen side, so the value does not change when the device rotates
// or an iPad window is resized. The scale stops at MAX_BASE_WIDTH: on phones
// nothing changes, while on tablets text and spacing stay phone-like instead
// of growing 2-3x. Tablets use the extra room through layout (columns,
// max widths), see src/themes/layout.ts.
const DESIGN_WIDTH = 420;
const MAX_BASE_WIDTH = 480;
const baseWidth = Math.min(
  Math.min(screen.width, screen.height),
  MAX_BASE_WIDTH,
);

export const SIZES = {
  width: window.width,
  height: window.height,
};

export const SIZE = (size: number) =>
  PixelRatio.roundToNearestPixel((size * baseWidth) / DESIGN_WIDTH);
