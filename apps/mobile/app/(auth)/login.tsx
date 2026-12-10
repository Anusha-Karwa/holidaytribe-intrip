import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AvniAvatar } from '../../src/components/Chat';
import { Card, PrimaryButton, Screen, SecondaryButton, T } from '../../src/components/ui';
import { api, ApiError } from '../../src/lib/api';
import { DEMO_MODE } from '../../src/lib/config';
import { useAuth, type Profile } from '../../src/stores/auth';
import { inputStyle } from '../../src/theme/styles';
import { colors, spacing } from '../../src/theme/tokens';

type LoginRes = { accessToken: string; refreshToken: string; profile: Profile };

export default function Login() {
  const { t } = useTranslation();
  const signIn = useAuth((s) => s.signIn);
  const [phone, setPhone] = useState('+91');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sendCode = async () => {
    setBusy('otp');
    setError(null);
    try {
      await api('/api/auth/otp/request', { body: { phone }, auth: false });
      router.push({ pathname: '/verify', params: { phone } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('common.errorBody'));
    } finally {
      setBusy(null);
    }
  };

  const demo = async (persona: 'priya' | 'arjun') => {
    setBusy(persona);
    setError(null);
    try {
      const r = await api<LoginRes>('/api/auth/demo-login', { body: { persona }, auth: false });
      await signIn(r);
      router.replace('/');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('common.errorBody'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: spacing.md, marginTop: spacing.xxl }}>
        <AvniAvatar size={64} />
        <T variant="display" style={{ textAlign: 'center' }}>
          {t('auth.welcome')}
        </T>
        <T color={colors.inkMuted} style={{ textAlign: 'center' }}>
          {t('auth.subtitle')}
        </T>
      </View>
      <Card>
        <T variant="label" color={colors.inkMuted}>
          {t('auth.phoneLabel')}
        </T>
        <TextInput
          testID="phone-input"
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          autoComplete="tel"
          placeholder={t('auth.phonePlaceholder')}
          accessibilityLabel={t('auth.phoneLabel')}
          style={inputStyle}
        />
        <PrimaryButton
          testID="send-code"
          title={t('auth.sendCode')}
          onPress={sendCode}
          loading={busy === 'otp'}
          disabled={phone.length < 8}
        />
        {error ? (
          <T variant="label" color={colors.danger}>
            {error}
          </T>
        ) : null}
      </Card>
      {DEMO_MODE ? (
        <Card tone="avni">
          <T variant="heading">{t('auth.demoTitle')}</T>
          <PrimaryButton
            testID="demo-priya"
            tone="avni"
            title={t('auth.demoPriya')}
            onPress={() => demo('priya')}
            loading={busy === 'priya'}
          />
          <SecondaryButton
            testID="demo-arjun"
            title={t('auth.demoArjun')}
            onPress={() => demo('arjun')}
            color={colors.avniInk}
          />
          <T variant="caption" color={colors.inkMuted}>
            {t('auth.demoHint')}
          </T>
        </Card>
      ) : null}
      <SecondaryButton
        testID="sos-logged-out"
        title={t('auth.emergencyNoLogin')}
        onPress={() => router.push('/sos')}
        icon="warning"
        color={colors.danger}
      />
    </Screen>
  );
}
