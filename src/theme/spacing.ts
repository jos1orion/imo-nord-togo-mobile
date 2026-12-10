import { Platform, type ViewStyle } from 'react-native';

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const RADIUS = {
  sm: 8,
  md: 12,
  lg: 18,
  xl: 24,
  full: 999,
} as const;

export const getShadowStyle = (
  color: string,
  offsetY = 4,
  radius = 12,
  opacity = 0.08,
  elevation = 3
): ViewStyle =>
  Platform.OS === 'web'
    ? ({ boxShadow: `0px ${offsetY}px ${radius}px rgba(15, 23, 42, ${opacity})` } as ViewStyle)
    : {
        shadowColor: color,
        shadowOffset: { width: 0, height: offsetY },
        shadowOpacity: opacity,
        shadowRadius: radius,
        elevation,
      };
