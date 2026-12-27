import { useWindowDimensions } from 'react-native';

// Wide layouts kick in from this window width (iPad portrait is ~744-1032pt,
// a phone is at most ~440pt). Read from useWindowDimensions so layouts update
// when an iPad rotates or its window is resized.
export const WIDE_BREAKPOINT = 700;
export const XWIDE_BREAKPOINT = 1000;

// Readable widths for content on large screens.
export const MAX_CONTENT_WIDTH = 1100;
export const MAX_FORM_WIDTH = 520;
export const MAX_COLUMN_WIDTH = 720;
// Bottom sheets sit centred at this width on tablets instead of spanning the screen.
export const MAX_SHEET_WIDTH = 640;

export function useLayout() {
  const { width, height } = useWindowDimensions();
  const isWide = width >= WIDE_BREAKPOINT;
  const isXWide = width >= XWIDE_BREAKPOINT;
  return {
    width,
    height,
    isWide,
    isXWide,
    isLandscape: width > height,
    /** Columns for card/list grids: 1 on phones, 2 on tablets, 3 on wide tablets. */
    gridColumns: isXWide ? 3 : isWide ? 2 : 1,
  };
}
