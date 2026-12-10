import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Card, PrimaryButton, Screen, T } from '../../src/components/ui';
import { api, ApiError } from '../../src/lib/api';
import { DEMO_MODE } from '../../src/lib/config';
import { useAuth, type Profile } from '../../src/stores/auth';
import { inputStyle } from '../../src/theme/styles';
import { colors } from '../../src/theme/tokens';

export default function Verify() {
  const { t } = useTranslation();
  const { phone } = useLocalSearchParams<{ phone: string }>();
  const signIn = useAuth((s) => s.signIn);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verify = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ accessToken: string; refreshToken: string; profile: Profile }>(
        '/api/auth/otp/verify',
        { body: { phone, code }, auth: false },
      );
      await signIn(r);
      router.replace('/');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <T variant="title">{t('auth.codeLabel')}</T>
      <T color={colors.inkMuted}>{t('auth.codeSent', { phone })}</T>
      <Card>
        <TextInput
          testID="otp-input"
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          accessibilityLabel={t('auth.codeLabel')}
          style={[inputStyle, { fontSize: 28, letterSpacing: 8, textAlign: 'center' }]}
        />
        <PrimaryButton
          testID="verify"
          title={t('auth.verify')}
          onPress={verify}
          loading={busy}
          disabled={code.length !== 6}
        />
        {error ? (
          <T variant="label" color={colors.danger}>
            {error}
          </T>
        ) : null}
        {DEMO_MODE ? (
          <T variant="caption" color={colors.inkMuted}>
            {t('auth.demoHint')}
          </T>
        ) : null}
      </Card>
    </Screen>
  );
}
