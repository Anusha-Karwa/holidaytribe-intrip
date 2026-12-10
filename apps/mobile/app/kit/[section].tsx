import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Card, LoadingScreen, Pill, Row, Screen, SecondaryButton, T } from '../../src/components/ui';
import { usePack } from '../../src/features/trip';
import { mapsUrl } from '../../src/lib/format';
import { useApp } from '../../src/stores/app';
import { useAuth } from '../../src/stores/auth';
import { colors, spacing } from '../../src/theme/tokens';

type Restaurant = { name: string; area: string; lat: number; lng: number; tags: string[]; note: string };

export default function KitSection() {
  const { t } = useTranslation();
  const { section } = useLocalSearchParams<{ section: string }>();
  const tripId = useApp((s) => s.activeTripId);
  const markForex = useApp((s) => s.markForex);
  const pack = usePack(tripId).data;
  const food = useAuth((s) => s.profile?.foodPref);
  const [filter, setFilter] = useState<string | null>(
    food === 'jain' ? 'jain' : food === 'veg' ? 'veg' : null,
  );
  const [city, setCity] = useState<string | null>(null);
  useEffect(() => {
    if (section === 'forex' && tripId) markForex(tripId);
  }, [section, tripId, markForex]);
  if (!pack) return <LoadingScreen />;
  const items = pack.kit.filter((k) => k.section === section);
  const title = t(`kit.sections.${section}`);

  if (section === 'food') {
    const cities = items.map((k) => k.city ?? '').filter(Boolean);
    const active = city ?? cities[0] ?? null;
    const list = (items.find((k) => k.city === active)?.content.restaurants ?? []) as Restaurant[];
    const shown = filter ? list.filter((r) => r.tags.includes(filter)) : list;
    return (
      <>
        <Stack.Screen options={{ title }} />
        <Screen edges={[]}>
          <Card tone="warning">
            <T variant="label">{t('kit.sampleData')}</T>
          </Card>
          <Row style={{ flexWrap: 'wrap' }}>
            {cities.map((c) => (
              <Pill key={c} label={c} selected={c === active} onPress={() => setCity(c)} />
            ))}
          </Row>
          <Row style={{ flexWrap: 'wrap' }}>
            {(['veg', 'jain', 'indian'] as const).map((f) => (
              <Pill
                key={f}
                testID={`filter-${f}`}
                label={t(`kit.filters.${f}`)}
                selected={filter === f}
                onPress={() => setFilter(filter === f ? null : f)}
              />
            ))}
          </Row>
          {shown.map((r) => (
            <Card key={r.name}>
              <T variant="bodyBold">{r.name}</T>
              <T variant="label" color={colors.inkMuted}>
                {r.note}
              </T>
              <T variant="caption" color={colors.avniInk}>
                {r.tags.map((x) => t(`kit.filters.${x}`, { defaultValue: x })).join(' · ')} ·{' '}
                {t('common.sample')}
              </T>
              <SecondaryButton
                title={t('common.openMaps')}
                icon="map"
                onPress={() => Linking.openURL(mapsUrl(r.lat, r.lng))}
              />
            </Card>
          ))}
        </Screen>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title }} />
      <Screen edges={[]}>
        {items.map((k) => {
          const c = k.content;
          return (
            <View key={k.id} style={{ gap: spacing.md }}>
              {k.isSample || c.verifyBeforeLaunch ? (
                <Card tone="warning">
                  <T variant="label">{c.note ?? t('common.verify')}</T>
                </Card>
              ) : null}
              {c.currency ? (
                <Card>
                  <T variant="heading">{c.currency}</T>
                  {c.rateHint ? <T color={colors.inkMuted}>{c.rateHint}</T> : null}
                </Card>
              ) : null}
              {c.type ? (
                <Card>
                  <T variant="heading">{c.type}</T>
                  <T>{c.voltage}</T>
                </Card>
              ) : null}
              {c.numbers ? (
                <Card>
                  {(c.numbers as { label: string; number: string }[]).map((n) => (
                    <SecondaryButton
                      key={n.label}
                      testID={`call-${n.number}`}
                      title={`${n.label}: ${n.number}`}
                      icon="call"
                      color={colors.danger}
                      onPress={() => Linking.openURL(`tel:${n.number}`)}
                    />
                  ))}
                </Card>
              ) : null}
              {c.hospitals ? (
                <Card>
                  <T variant="heading">{t('kit.hospitals')}</T>
                  {(c.hospitals as { name: string; phone: string; lat: number; lng: number }[]).map((h) => (
                    <View key={h.name} style={{ gap: 4 }}>
                      <T variant="bodyBold">{h.name}</T>
                      <Row>
                        <SecondaryButton
                          title={t('common.call')}
                          icon="call"
                          onPress={() => Linking.openURL(`tel:${h.phone}`)}
                        />
                        <SecondaryButton
                          title={t('common.openMaps')}
                          icon="map"
                          onPress={() => Linking.openURL(mapsUrl(h.lat, h.lng))}
                        />
                      </Row>
                    </View>
                  ))}
                </Card>
              ) : null}
              {c.name && c.address ? (
                <Card>
                  <T variant="heading">{c.name}</T>
                  <T>{c.address}</T>
                  {c.phone ? (
                    <SecondaryButton
                      title={`${t('common.call')} ${c.phone}`}
                      icon="call"
                      onPress={() => Linking.openURL(`tel:${c.phone}`)}
                    />
                  ) : null}
                </Card>
              ) : null}
              {c.phrases ? (
                <Card>
                  {(c.phrases as { en: string; local: string; say: string }[]).map((p) => (
                    <View key={p.en} style={{ paddingVertical: 6 }}>
                      <T variant="label" color={colors.inkMuted}>
                        {p.en}
                      </T>
                      <T variant="bodyBold">{p.local}</T>
                      <T variant="caption" color={colors.avniInk}>
                        {p.say}
                      </T>
                    </View>
                  ))}
                </Card>
              ) : null}
              {c.tips ? (
                <Card>
                  {(c.tips as string[]).map((tip) => (
                    <T key={tip}>{`• ${tip}`}</T>
                  ))}
                </Card>
              ) : null}
            </View>
          );
        })}
      </Screen>
    </>
  );
}
