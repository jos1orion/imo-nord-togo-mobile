import React from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { formatPrice } from '../../utils/format';
import { type ThemePalette } from '../../theme/colors';
import { SPACING } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useThemeColors } from '../../theme/useThemedStyles';

export type PriceTagSize = 'sm' | 'md' | 'lg';

export type PriceTagProps = {
  price?: number | string | null;
  currency?: string | null;
  size?: PriceTagSize;
  style?: StyleProp<TextStyle>;
  testID?: string;
};

const sizeStyles: Record<PriceTagSize, TextStyle> = {
  sm: {
    ...typography.body,
    fontSize: 12,
    fontWeight: '700',
  },
  md: {
    ...typography.title,
    fontSize: 18,
    fontWeight: '800',
  },
  lg: {
    ...typography.heroTitle,
    fontSize: 22,
    fontWeight: '800',
  },
};

const parsePrice = (price?: number | string | null): number | null => {
  if (typeof price === 'number') return Number.isFinite(price) ? price : null;
  if (typeof price !== 'string' || price.trim().length === 0) return null;

  const parsed = Number(price.trim());
  return Number.isFinite(parsed) ? parsed : null;
};

const DEFAULT_CURRENCY = 'FCFA';

export const formatPriceTagValue = (
  price?: number | string | null,
  currency?: string | null
): string => {
  const parsedPrice = parsePrice(price);
  if (parsedPrice === null) return '—';

  const formattedPrice = formatPrice(parsedPrice).replace(/ FCFA$/, '');
  const currencyLabel = currency?.trim() || DEFAULT_CURRENCY;
  return `${formattedPrice} ${currencyLabel}`;
};

const PriceTag: React.FC<PriceTagProps> = ({
  price,
  currency,
  size = 'md',
  style,
  testID,
}) => {
  const themeColors = useThemeColors() as ThemePalette;
  const parsedPrice = parsePrice(price);
  const isUnavailable = parsedPrice === null;
  const label = formatPriceTagValue(price, currency);
  const styles = getStyles(themeColors);

  return (
    <Text
      style={[
        styles.base,
        sizeStyles[size],
        isUnavailable && styles.unavailable,
        style,
      ]}
      numberOfLines={1}
      ellipsizeMode="tail"
      accessibilityRole="text"
      accessibilityLabel={isUnavailable ? 'Prix indisponible' : label}
      testID={testID}
    >
      {label}
    </Text>
  );
};

const getStyles = (themeColors: ThemePalette) => StyleSheet.create({
  base: {
    ...typography.title,
    color: themeColors.primary,
    fontWeight: '800',
    paddingVertical: SPACING.xs,
    flexShrink: 1,
  },
  unavailable: {
    color: themeColors.onSurfaceMuted,
    fontWeight: '600',
  },
});

export default PriceTag;
