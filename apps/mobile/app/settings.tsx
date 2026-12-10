import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { Switch, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { toast } from '../src/components/Toast';
import {
  Card,
  Divider,
  Pill,
  PrimaryButton,
  Row,
  Screen,
  SecondaryButton,
  StatusChip,
  T,
} from '../src/components/ui';
import { usePack, usePackMeta, useNow } from '../src/features/trip';
import { api } from '../src/lib/api';
import { DEMO_MODE } from '../src/lib/config';
import { fmtDayTime } from '../src/lib/format';
import { clearAll } from '../src/offline/db';
import { syncPack } from '../src/offline/sync';
import { useApp } from '../src/stores/app';
import { useAuth, type Profile } from '../src/stores/auth';
import { inputStyle } from '../src/theme/styles';
import { colors, spacing } from '../src/theme/tokens';

const PRESETS = ['day-14', 'day-1', 'arrival', 'day3-1400', 'after-return', 'reset'] as const;

export default function Settings() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const profile = useAuth((s) => s.profile);
  const setProfile = useAuth((s) => s.setProfile);
  const signOut = useAuth((s) => s.signOut);
  const { activeTripId: tripId, forceOffline, setForceOffline, setLanguage } = useApp();
  const meta = usePackMeta(tripId).data;
  const tz = usePack(tripId).data?.trip.timezone ?? 'Asia/Kolkata';
  const now = useNow();
  const [ecName, setEcName] = useState(profile?.emergencyContactName ?? '');
  const [ecPhone, setEcPhone] = useState(profile?.emergencyContactPhone ?? '');

  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ profile: Profile }>('/api/me', { method: 'PATCH', body }),
    onSuccess: async (r) => {
      await setProfile(r.profile);
      toast(t('settings.saved'));
    },
  });
  const redownload = useMutation({
    mutationFn: () => syncPack(tripId!, { force: true }),
    onSuccess: () =>
      qc
        .invalidateQueries({ queryKey: ['pack', tripId] })
        .then(() => qc.invalidateQueries({ queryKey: ['packMeta', tripId] })),
  });
  const clock = useMutation({
    mutationFn: (preset: string) =>
      api('/api/demo/clock', { body: preset === 'reset' ? { tripId, reset: true } : { tripId, preset } }),
    onSuccess: () => qc.invalidateQueries(),
  });

  const lang = (l: 'en' | 'hi') => {
    setLanguage(l);
    void i18n.changeLanguage(l);
    patch.mutate({ preferredLanguage: l });
  };

  return (
    <>
      <Stack.Screen options={{ title: t('settings.title') }} />
      <Screen edges={[]}>
        <Card>
          <T variant="heading">{t('settings.language')}</T>
          <Row>
            <Pill
              testID="lang-en"
              label={t('settings.english')}
              selected={i18n.language === 'en'}
              onPress={() => lang('en')}
            />
            <Pill
              testID="lang-hi"
              label={t('settings.hindi')}
              selected={i18n.language === 'hi'}
              onPress={() => lang('hi')}
            />
          </Row>
        </Card>
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="heading">{t('settings.offline')}</T>
            {meta ? <StatusChip kind="savedOffline" /> : null}
          </Row>
          {meta ? (
            <T
              variant="label"
              color={colors.inkMuted}
            >{`v${meta.version} · ${fmtDayTime(meta.downloadedAt, tz)}`}</T>
          ) : null}
          <SecondaryButton
            title={t('common.retry')}
            icon="cloud-download"
            onPress={() => redownload.mutate()}
            disabled={!tripId || redownload.isPending}
          />
        </Card>
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <T style={{ flex: 1 }}>{t('settings.location')}</T>
            <Switch
              testID="location-toggle"
              value={!!profile?.locationConsent}
              onValueChange={(v) => patch.mutate({ locationConsent: v })}
            />
          </Row>
        </Card>
        <Card>
          <T variant="heading">{t('settings.emergency')}</T>
          <TextInput
            style={inputStyle}
            value={ecName}
            onChangeText={setEcName}
            placeholder={t('settings.emergency')}
          />
          <TextInput
            style={inputStyle}
            value={ecPhone}
            onChangeText={setEcPhone}
            keyboardType="phone-pad"
            placeholder="+91…"
          />
          <PrimaryButton
            title={t('settings.save')}
            onPress={() => patch.mutate({ emergencyContactName: ecName, emergencyContactPhone: ecPhone })}
            loading={patch.isPending}
          />
        </Card>
        <Card>
          {(['documents', 'visa', 'kit', 'circle', 'inbox'] as const).map((k) => (
            <View key={k}>
              <SecondaryButton title={t(`settings.${k}`)} onPress={() => router.push(`/${k}`)} />
              <Divider />
            </View>
          ))}
        </Card>
        {DEMO_MODE ? (
          <Card tone="avni">
            <T variant="heading">{t('settings.demo')}</T>
            <T variant="label">{t('settings.now', { time: fmtDayTime(now, tz) })}</T>
            <T variant="bodyBold">{t('settings.demoClock')}</T>
            <Row style={{ flexWrap: 'wrap', gap: spacing.sm }}>
              {PRESETS.map((p) => (
                <Pill
                  key={p}
                  testID={`preset-${p}`}
                  label={t(`settings.presets.${p}`)}
                  onPress={() => clock.mutate(p)}
                />
              ))}
            </Row>
            <Row style={{ justifyContent: 'space-between' }}>
              <T>{t('settings.forceOffline')}</T>
              <Switch testID="force-offline" value={forceOffline} onValueChange={setForceOffline} />
            </Row>
          </Card>
        ) : null}
        <SecondaryButton
          title={t('auth.signOut')}
          icon="log-out"
          color={colors.danger}
          onPress={async () => {
            await clearAll();
            qc.clear();
            await signOut();
            router.replace('/login');
          }}
        />
      </Screen>
    </>
  );
}
