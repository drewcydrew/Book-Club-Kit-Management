import { Link, type Href } from 'expo-router';
import React from 'react';
import { fonts } from '../theme/fonts';
import { useTheme } from '../theme/theme-provider';

export function TextLink({ href, children }: { href: Href; children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Link href={href} style={{ color: colors.primaryText, fontFamily: fonts.semibold, textDecorationLine: 'underline', paddingVertical: 12, alignSelf: 'flex-start' }}>{children}</Link>;
}
