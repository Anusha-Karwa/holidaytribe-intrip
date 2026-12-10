import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { Stack } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import {
  Card,
  ErrorState,
  LoadingScreen,
  Row,
  Screen,
  SecondaryButton,
  StatusChip,
  T,
} from '../src/components/ui';
import { toast } from '../src/components/Toast';
import { usePack, usePackMeta } from '../src/features/trip';
import { api, ApiError, fileUrl } from '../src/lib/api';
import { useOnline } from '../src/hooks/useOnline';
import { useApp } from '../src/stores/app';
import { colors } from '../src/theme/tokens';

export default function Documents() {
  const { t } = useTranslation();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId);
  const meta = usePackMeta(tripId);
  const online = useOnline();
  const qc = useQueryClient();
  const upload = useMutation({
    mutationFn: async (memberId: string) => {
      const pick = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
      if (pick.canceled || !pick.assets[0]) return null;
      const a = pick.assets[0];
      const form = new FormData();
      const blob = await (await fetch(a.uri)).blob();
      form.append('file', blob as Blob, a.fileName ?? 'passport.jpg');
      form.append('kind', 'passport');
      form.append('memberId', memberId);
      return api(`/api/trips/${tripId}/documents`, { form });
    },
    onSuccess: (r) => {
      if (r) {
        toast(t('documents.uploaded'));
        void qc.invalidateQueries({ queryKey: ['pack', tripId] });
        void qc.invalidateQueries({ queryKey: ['home', tripId] });
      }
    },
    onError: (e) => toast(e instanceof ApiError ? e.message : t('common.errorBody')),
  });
  if (pack.isLoading) return <LoadingScreen />;
  if (!pack.data)
    return (
      <Screen>
        <ErrorState onRetry={() => pack.refetch()} />
      </Screen>
    );
  const p = pack.data;
  const open = (url: string | null) => url && WebBrowser.openBrowserAsync(fileUrl(url)!);
  return (
    <>
      <Stack.Screen options={{ title: t('documents.title') }} />
      <Screen edges={[]}>
        {p.members.map((m) => {
          const pp = p.documents.filter((d) => d.kind === 'passport' && d.memberId === m.id);
          return (
            <Card key={m.id}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="bodyBold">{t('documents.forMember', { name: m.name })}</T>
                {pp.length ? (
                  <StatusChip kind="confirmed" label={t('documents.uploaded')} />
                ) : (
                  <StatusChip kind="actionNeeded" label={t('documents.missing')} />
                )}
              </Row>
              {pp.map((d) => (
                <Row key={d.id} style={{ justifyContent: 'space-between' }}>
                  <T variant="label" color={colors.inkMuted}>
                    {d.expiresOn ? t('documents.expires', { date: d.expiresOn }) : d.title}
                  </T>
                  <SecondaryButton
                    title={t('documents.view')}
                    onPress={() => open(d.url)}
                    disabled={!online}
                  />
                </Row>
              ))}
              {!pp.length ? (
                <SecondaryButton
                  testID={`upload-${m.id}`}
                  title={
                    upload.isPending && upload.variables === m.id
                      ? t('documents.uploading')
                      : t('documents.upload')
                  }
                  icon="camera"
                  disabled={!online || upload.isPending}
                  onPress={() => upload.mutate(m.id)}
                />
              ) : null}
            </Card>
          );
        })}
        <T variant="heading">{t('documents.trip')}</T>
        {p.documents
          .filter((d) => d.kind !== 'passport')
          .map((d) => (
            <Card key={d.id} onPress={() => open(d.url)} accessibilityLabel={d.title}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T style={{ flex: 1 }}>{d.title}</T>
                {meta.data ? <StatusChip kind="savedOffline" /> : null}
              </Row>
            </Card>
          ))}
      </Screen>
    </>
  );
}
