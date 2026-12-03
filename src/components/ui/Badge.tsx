/**
 * Composant Badge
 * Badge de statut, type ou indicateur
 */

import React from 'react';
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { type ThemePalette } from '../../theme/colors';
import { useThemeColors } from '../../theme/useThemedStyles';
import { TYPOGRAPHY_TOKENS } from '../../theme/tokens/typography';
import { RADIUS, SPACING } from '../../theme/spacing';

export type BadgeVariant = 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'neutral' | 'premium' | 'featured';
export type BadgeSize = 'sm' | 'md' | 'lg';

type BadgeProps = {
  label: string;
  variant?: BadgeVariant;
  size?: BadgeSize;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
};

const Badge: React.FC<BadgeProps> = ({
  label,
  variant = 'primary',
  size = 'md',
  icon,
  style,
  textStyle,
  testID,
}) => {
  const themeColors = useThemeColors() as ThemePalette;
  const styles = getBadgeStyles(themeColors);

  const variantStyle = styles.variants[variant];
  const sizeStyle = styles.sizes[size];
  const textColor = getTextColor(variant, themeColors);

  return (
    <View
      style={[
        styles.base,
        variantStyle,
        sizeStyle,
        style,
      ]}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      testID={testID}
    >
      {icon}
      <Text
        style={[styles.label, { color: textColor }, textStyle]}
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {label}
      </Text>
    </View>
  );
};

function getTextColor(variant: BadgeVariant, colors: ThemePalette): string {
  switch (variant) {
    case 'primary':
      return getContrastingTextColor(colors.primary, colors.black, colors.white);
    case 'secondary':
    case 'neutral':
      return colors.onSurface;
    case 'success':
      return colors.success;
    case 'warning':
      return colors.warning;
    case 'danger':
      return colors.danger;
    case 'premium':
      return colors.premiumDarkBlue;
    case 'featured':
      return colors.gold;
    default:
      return colors.onSurface;
  }
}

function getContrastingTextColor(backgroundColor: string, darkText: string, lightText: string): string {
  const color = backgroundColor.replace('#', '').slice(0, 6);
  if (color.length !== 6) return lightText;

  const channels = [0, 2, 4].map(offset => {
    const channel = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.179 ? darkText : lightText;
}

type BadgeSizeStyles = {
  sm: ViewStyle;
  md: ViewStyle;
  lg: ViewStyle;
};

type BadgeVariantStyles = Record<BadgeVariant, ViewStyle>;

type BadgeStyles = {
  base: ViewStyle;
  sizes: BadgeSizeStyles;
  variants: BadgeVariantStyles;
  label: TextStyle;
};

function getBadgeStyles(themeColors: ThemePalette): BadgeStyles {
  return {
    base: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.xs,
      borderRadius: RADIUS.full,
      alignSelf: 'flex-start',
      maxWidth: '100%',
    },
    sizes: {
      sm: {
        minHeight: 26,
        paddingHorizontal: SPACING.sm,
        paddingVertical: SPACING.xs,
      },
      md: {
        minHeight: 32,
        paddingHorizontal: SPACING.sm,
        paddingVertical: 6,
      },
      lg: {
        minHeight: 40,
        paddingHorizontal: SPACING.md,
        paddingVertical: SPACING.sm,
      },
    },
    variants: {
      primary: {
        backgroundColor: themeColors.primary,
      },
      secondary: {
        backgroundColor: themeColors.surface,
        borderWidth: 1,
        borderColor: themeColors.border,
      },
      success: {
        backgroundColor: themeColors.successContainer,
      },
      warning: {
        backgroundColor: themeColors.warningContainer,
      },
      danger: {
        backgroundColor: themeColors.dangerContainer,
      },
      neutral: {
        backgroundColor: themeColors.surfaceMuted,
      },
      premium: {
        backgroundColor: themeColors.premiumGold,
      },
      featured: {
        backgroundColor: themeColors.overlaySlate70,
      },
    },
    label: {
      ...TYPOGRAPHY_TOKENS.caption,
      fontSize: 11,
      lineHeight: 14,
      fontWeight: '700',
    },
  };
}

export default React.memo(Badge);
