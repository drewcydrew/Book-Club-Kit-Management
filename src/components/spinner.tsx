import { ActivityIndicator, type ActivityIndicatorProps } from 'react-native';
import { useTheme } from '../theme/theme-provider';

export function Spinner(props: ActivityIndicatorProps) {
  const { colors } = useTheme();
  return <ActivityIndicator color={colors.primaryText} {...props} />;
}
