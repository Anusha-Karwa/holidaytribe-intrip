import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Card, PrimaryButton, Row, Screen, SecondaryButton, T } from '../../src/components/ui';
import { registerForPush } from '../../src/features/push';
import { api } from '../../src/lib/api';
import { useAuth, type Profile } from '../../src/stores/auth';
import { colors } from '../../src/theme/tokens';

export default function Permissions() {
  const { t } = useTranslation();
  const setProfile = useAuth((s) => s.setProfile);
  const [notif, setNotif] = useState<boolean | null>(null);
  const [loc, setLoc] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  const finish = async () => {
    setBusy(true);
    try {
      const r = await api<{ profile: Profile }>('/api/me', {
        method: 'PATCH',
        body: { onboarded: true, locationConsent: !!loc },
      });
      await setProfile(r.profile);
      void api('/api/analytics', { body: { name: 'onboarding_completed' } }).catch(() => {});
    } catch {
      const p = useAuth.getState().profile;
      if (p) await setProfile({ ...p, onboardedAt: new Date().toISOString() });
    }
    setBusy(false);
    router.replace('/trip');
  };

  return (
    <Screen>
      <T variant="title">{t('onboarding.permTitle')}</T>
      <Card>
        <T variant="heading">{t('onboarding.notifTitle')}</T>
        <T color={colors.inkMuted}>{t('onboarding.notifBody')}</T>
        <Row>
          <SecondaryButton
            title={notif ? '✓' : t('onboarding.allow')}
            onPress={async () => setNotif(await registerForPush())}
          />
          <SecondaryButton
            title={t('onboarding.notNow')}
            onPress={() => setNotif(false)}
            color={colors.inkMuted}
          />
        </Row>
      </Card>
      <Card>
        <T variant="heading">{t('onboarding.locTitle')}</T>
        <T color={colors.inkMuted}>{t('onboarding.locBody')}</T>
        <Row>
          <SecondaryButton
            title={loc ? '✓' : t('onboarding.allow')}
            onPress={async () => {
              if (Platform.OS === 'web') return setLoc(true);
              const r = await Location.requestForegroundPermissionsAsync();
              setLoc(r.granted);
            }}
          />
          <SecondaryButton
            title={t('onboarding.notNow')}
            onPress={() => setLoc(false)}
            color={colors.inkMuted}
          />
        </Row>
      </Card>
      <PrimaryButton
        testID="onboarding-finish"
        title={t('onboarding.finish')}
        onPress={finish}
        loading={busy}
      />
    </Screen>
  );
}
