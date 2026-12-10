import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { formatSupportSms, localHour } from '@ht/shared';
import { toast } from '../src/components/Toast';
import { Card, PrimaryButton, Row, Screen, SecondaryButton, T, type IconName } from '../src/components/ui';
import { buildSosInfo, type SosInfo } from '../src/features/sos';
import { composeSms, getSosLocation, sendHelp, type Coords } from '../src/features/support';
import { SUPPORT_CALL_NUMBER, SUPPORT_SMS_NUMBER } from '../src/lib/config';
import { mapsUrl } from '../src/lib/format';
import { anyPack, loadPack } from '../src/offline/db';
import type { TripPack } from '../src/offline/types';
import { deviceNow, useApp } from '../src/stores/app';
import { useAuth } from '../src/stores/auth';
import { colors, radius, spacing, TOUCH } from '../src/theme/tokens';

const call = (n: string) => Linking.openURL(`tel:${n.replace(/\s/g, '')}`);

function Tile({
  icon,
  title,
  subtitle,
  onPress,
  tone = 'default',
  testID,
}: {
  icon: IconName;
  title: string;
  subtitle?: string | null;
  onPress: () => void;
  tone?: 'danger' | 'default';
  testID?: string;
}) {
  const danger = tone === 'danger';
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => ({
        minHeight: TOUCH + 28,
        borderRadius: radius.lg,
        padding: spacing.lg,
        backgroundColor: danger ? colors.danger : colors.surface,
        borderWidth: danger ? 0 : 1,
        borderColor: colors.border,
        opacity: pressed ? 0.85 : 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
      })}
    >
      <Ionicons name={icon} size={28} color={danger ? '#fff' : colors.danger} />
      <View style={{ flex: 1 }}>
        <T variant="bodyBold" color={danger ? '#fff' : colors.ink}>
          {title}
        </T>
        {subtitle ? (
          <T variant="label" color={danger ? '#fff' : colors.inkMuted}>
            {subtitle}
          </T>
        ) : null}
      </View>
    </Pressable>
  );
}

/**
 * SOS (BUILD_SPEC §8.2): works logged-out and offline. Reads the saved trip (SQLite) and falls back to
 * the bundled sos-fallback.json. Nothing on this screen waits for the network.
 */
export default function Sos() {
  const { t } = useTranslation();
  const { alerted } = useLocalSearchParams<{ alerted?: string }>();
  const tripId = useApp((s) => s.activeTripId);
  const profile = useAuth((s) => s.profile);
  const [pack, setPack] = useState<TripPack | null>(null);
  const [coords, setCoords] = useState<Coords | null>(null);
  const [locating, setLocating] = useState(false);
  const [alertState, setAlertState] = useState<'idle' | 'sending' | 'sent' | 'sms' | 'copy'>(
    alerted ? 'sent' : 'idle',
  );
  const [smsBody, setSmsBody] = useState('');

  useEffect(() => {
    void (tripId ? loadPack(tripId) : anyPack()).then((p) => setPack(p ?? null)).catch(() => setPack(null));
  }, [tripId]);

  const info: SosInfo = buildSosInfo(pack, deviceNow(), coords);
  const locate = async () => {
    setLocating(true);
    setCoords(await getSosLocation(true));
    setLocating(false);
  };
  useEffect(() => {
    void locate();
  }, []);

  const locText = coords ? `${coords.lat.toFixed(5)},${coords.lng.toFixed(5)}` : t('sos.locationUnavailable');

  const alertHT = async () => {
    setAlertState('sending');
    const here = coords ?? (await getSosLocation(false));
    if (profile && pack) {
      try {
        const r = await sendHelp(
          {
            tripId: pack.trip.id,
            tripCode: pack.emergency.tripCode,
            issue: 'sos',
            text: 'SOS',
            coords: here,
            phone: profile.phone,
          },
          { inTrip: true, localHour: localHour(deviceNow(), pack.trip.timezone) },
        );
        if (r.mode === 'ticket') return setAlertState('sent');
        setSmsBody(r.body);
        return setAlertState(r.composerOpened ? 'sms' : 'copy');
      } catch {
        /* fall through to SMS */
      }
    }
    const body = formatSupportSms({
      tripCode: info.tripCode ?? 'UNKNOWN',
      issueType: 'sos',
      severity: 'SEV1',
      lat: here?.lat,
      lng: here?.lng,
      text: 'SOS',
      phone: profile?.phone,
    });
    setSmsBody(body);
    setAlertState((await composeSms(SUPPORT_SMS_NUMBER, body).catch(() => false)) ? 'sms' : 'copy');
  };

  const alertContact = async () => {
    const to = profile?.emergencyContactPhone;
    if (!to) return;
    const body = t('sos.contactSms', {
      loc: coords ? `https://maps.google.com/?q=${locText}` : locText,
      name: profile.fullName,
      code: info.tripCode ?? '',
    });
    if (!(await composeSms(to, body).catch(() => false))) {
      await Clipboard.setStringAsync(body);
      toast(t('common.copied'));
    }
  };

  const local = info.numbers[0];
  return (
    <>
      <Stack.Screen options={{ title: t('sos.title') }} />
      <Screen edges={['bottom']}>
        <T variant="title" color={colors.danger}>
          {t('sos.title')}
        </T>
        <T color={colors.inkMuted}>{t('sos.subtitle')}</T>
        {info.source === 'fallback' ? (
          <Card tone="warning">
            <T variant="label">{t('sos.genericInfo')}</T>
          </Card>
        ) : null}

        {alertState === 'sent' ? (
          <Card tone="success" style={{ gap: 4 }}>
            <Row>
              <Ionicons name="checkmark-circle" size={22} color={colors.success} />
              <T variant="bodyBold" style={{ flex: 1 }}>
                {t('sos.alertSent')}
              </T>
            </Row>
          </Card>
        ) : null}
        {alertState === 'sms' ? (
          <Card tone="warning">
            <T>{t('sos.smsReady')}</T>
          </Card>
        ) : null}
        {alertState === 'copy' ? (
          <Card tone="warning" style={{ gap: spacing.sm }}>
            <T>{t('sos.noSms')}</T>
            <T variant="label" style={{ fontFamily: 'monospace' }}>
              {smsBody}
            </T>
            <Row>
              <SecondaryButton
                title={t('sos.copyText')}
                icon="copy"
                onPress={() => void Clipboard.setStringAsync(smsBody).then(() => toast(t('common.copied')))}
              />
              <SecondaryButton
                title={t('sos.callTeamInstead')}
                icon="call"
                onPress={() => call(SUPPORT_CALL_NUMBER)}
              />
            </Row>
          </Card>
        ) : null}

        {local ? (
          <Tile
            testID="sos-call-local"
            tone="danger"
            icon="call"
            title={t('sos.callLocal', { n: local.number })}
            subtitle={info.numbers
              .slice(1)
              .map((n) => `${n.label} ${n.number}`)
              .join(' · ')}
            onPress={() => call(local.number)}
          />
        ) : null}
        <Tile
          testID="sos-alert-ht"
          icon="megaphone"
          title={alertState === 'sending' ? t('sos.alerting') : t('sos.alertHT')}
          subtitle={info.tripCode}
          onPress={() => void alertHT()}
        />
        <Tile
          testID="sos-call-ht"
          icon="headset"
          title={t('sos.callHT')}
          subtitle={SUPPORT_CALL_NUMBER}
          onPress={() => call(SUPPORT_CALL_NUMBER)}
        />
        {info.hotel?.phone ? (
          <Tile
            icon="bed"
            title={t('sos.callHotel')}
            subtitle={info.hotel.name}
            onPress={() => call(info.hotel!.phone!)}
          />
        ) : null}
        {info.hospitals[0] ? (
          <Card style={{ gap: spacing.sm }}>
            <Row>
              <Ionicons name="medkit" size={22} color={colors.danger} />
              <T variant="bodyBold">{t('sos.hospital')}</T>
            </Row>
            <T>{info.hospitals[0].name}</T>
            {info.hospitals[0].distanceKm != null ? (
              <T variant="label" color={colors.inkMuted}>
                {t('sos.away', { km: info.hospitals[0].distanceKm.toFixed(1) })}
              </T>
            ) : null}
            <Row>
              {info.hospitals[0].phone ? (
                <SecondaryButton
                  title={t('common.call')}
                  icon="call"
                  onPress={() => call(info.hospitals[0]!.phone!)}
                />
              ) : null}
              <SecondaryButton
                title={t('common.openMaps')}
                icon="map"
                onPress={() => Linking.openURL(mapsUrl(info.hospitals[0]!.lat!, info.hospitals[0]!.lng!))}
              />
            </Row>
          </Card>
        ) : null}
        {info.embassy ? (
          <Card style={{ gap: spacing.sm }}>
            <Row>
              <Ionicons name="flag" size={22} color={colors.primary} />
              <T variant="bodyBold">{t('sos.embassy')}</T>
            </Row>
            <T>{info.embassy.name}</T>
            {info.embassy.address ? (
              <T variant="label" color={colors.inkMuted}>
                {info.embassy.address}
              </T>
            ) : null}
            {info.embassy.verify ? (
              <T variant="caption" color={colors.warningInk}>
                {t('sos.verifyNote')}
              </T>
            ) : null}
            {info.embassy.phone ? (
              <SecondaryButton
                title={`${t('common.call')} ${info.embassy.phone}`}
                icon="call"
                onPress={() => call(info.embassy!.phone!)}
              />
            ) : null}
          </Card>
        ) : null}
        <Card style={{ gap: spacing.sm }}>
          <Row>
            <Ionicons name="locate" size={22} color={colors.primary} />
            <T variant="bodyBold">{t('sos.myLocation')}</T>
          </Row>
          <T testID="sos-location" style={{ fontFamily: 'monospace' }}>
            {locating ? t('sos.locating') : locText}
          </T>
          <Row>
            {coords ? (
              <SecondaryButton
                title={t('common.copy')}
                icon="copy"
                onPress={() => void Clipboard.setStringAsync(locText).then(() => toast(t('common.copied')))}
              />
            ) : null}
            <SecondaryButton title={t('common.retry')} icon="refresh" onPress={() => void locate()} />
          </Row>
        </Card>
        {profile?.emergencyContactPhone ? (
          <PrimaryButton
            title={`${t('sos.alertContact')} · ${profile.emergencyContactName ?? profile.emergencyContactPhone}`}
            icon="people"
            tone="danger"
            onPress={() => void alertContact()}
          />
        ) : null}
        {info.expert ? (
          <SecondaryButton
            title={t('sos.expert', { name: info.expert.name })}
            icon="call"
            onPress={() => call(info.expert!.phone)}
          />
        ) : null}
      </Screen>
    </>
  );
}
