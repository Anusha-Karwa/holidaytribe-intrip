import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Card, PrimaryButton, Screen, SecondaryButton, T } from '../../src/components/ui';
import { api, ApiError } from '../../src/lib/api';
import { useApp } from '../../src/stores/app';
import { inputStyle } from '../../src/theme/styles';
import { colors } from '../../src/theme/tokens';

/** Invite co-travellers by phone (view-only). */
export default function Circle() {
  const { t } = useTranslation();
  const tripId = useApp((s) => s.activeTripId);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+91');
  const [done, setDone] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const invite = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/trips/${tripId}/members`, { body: { name, phone } });
      setDone((d) => [...d, name]);
      setName('');
      setPhone('+91');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen>
      <T variant="title">{t('onboarding.circleTitle')}</T>
      <T color={colors.inkMuted}>{t('onboarding.circleBody')}</T>
      <Card>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={t('onboarding.name')}
          accessibilityLabel={t('onboarding.name')}
          style={inputStyle}
        />
        <TextInput
          value={phone}
          onChangeText={setPhone}
          keyboardType="phone-pad"
          placeholder={t('onboarding.phone')}
          accessibilityLabel={t('onboarding.phone')}
          style={inputStyle}
        />
        <SecondaryButton
          title={t('onboarding.invite')}
          icon="person-add"
          onPress={invite}
          disabled={!name || phone.length < 8 || busy}
        />
        {done.map((n) => (
          <T key={n} variant="label" color={colors.successInk}>
            {t('onboarding.invited', { name: n })}
          </T>
        ))}
        {error ? (
          <T variant="label" color={colors.danger}>
            {error}
          </T>
        ) : null}
      </Card>
      <PrimaryButton
        testID="circle-next"
        title={done.length ? t('common.continue') : t('onboarding.skip')}
        onPress={() => router.push('/onboarding/permissions')}
      />
    </Screen>
  );
}
