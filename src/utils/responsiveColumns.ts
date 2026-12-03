// Utility to compute responsive number of columns for FlatList grids
// Exported for reuse across screens.
export const getNumColumns = (width: number): number => {
  if (width < 360) return 1; // very small phones
  if (width < 720) return 2; // typical phones
  if (width < 1024) return 3; // tablets / small desktops
  return 4; // large desktops
};

export const getGridCardWidth = (
  containerWidth: number,
  numColumns: number,
  horizontalPadding = 16,
  gap = 12
): number => {
  const safeColumns = Math.max(1, Math.floor(numColumns));
  const totalSpacing = horizontalPadding * 2 + gap * (safeColumns - 1);
  return Math.max(0, Math.floor((containerWidth - totalSpacing) / safeColumns));
};
