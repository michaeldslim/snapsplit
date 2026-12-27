import { useSafeAreaInsets, SafeAreaView } from 'react-native-safe-area-context';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ViewProps,
} from 'react-native';
import { colors } from '@/theme/colors';

type Props = ViewProps & {
  scroll?: boolean;
  padded?: boolean;
  /** 폼 입력 시 키보드에 가리지 않도록 보정 */
  keyboard?: boolean;
  /** false면 하단 safe area 여백 생략 (기본: 홈 인디케이터 + 10px) */
  safeBottom?: boolean;
};

const BOTTOM_GAP = 10;

export function Screen({
  children,
  scroll,
  padded = true,
  keyboard = false,
  safeBottom = true,
  style,
  ...rest
}: Props) {
  const insets = useSafeAreaInsets();
  const horizontal = padded ? 20 : 0;
  const contentBottom = safeBottom ? insets.bottom + BOTTOM_GAP : BOTTOM_GAP;

  const main = scroll ? (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingHorizontal: horizontal, paddingBottom: contentBottom },
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets={keyboard}
      contentInsetAdjustmentBehavior="automatic"
      showsVerticalScrollIndicator
    >
      <View style={style} {...rest}>
        {children}
      </View>
    </ScrollView>
  ) : (
    <View
      style={[styles.flex, { paddingHorizontal: horizontal, paddingBottom: contentBottom }, style]}
      {...rest}
    >
      {children}
    </View>
  );

  const body = keyboard ? (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 4 : 0}
    >
      {main}
    </KeyboardAvoidingView>
  ) : (
    main
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {body}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
});