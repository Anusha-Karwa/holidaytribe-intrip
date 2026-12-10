import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Modal, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import { useTranslation } from 'react-i18next';
import {
  Card,
  EmptyState,
  IconButton,
  LoadingScreen,
  PrimaryButton,
  Screen,
  SecondaryButton,
  T,
} from '../src/components/ui';
import { toast } from '../src/components/Toast';
import {
  MAX_STORY_PHOTOS,
  SLIDE_MS,
  dayCaptions,
  dayForPhoto,
  routeMap,
  shareMessage,
  storyStats,
  type RoutePoint,
} from '../src/features/story';
import { usePack } from '../src/features/trip';
import { api } from '../src/lib/api';
import { useApp } from '../src/stores/app';
import { colors, radius, spacing } from '../src/theme/tokens';

const MAP_W = 300;
const MAP_H = 180;

/**
 * Trip Story (§15): up to 12 photos + auto stats + route map → a short preview and a shareable card.
 * Photos stay on the device; only the rendered card image is shared, and only when the traveller taps share.
 */
export default function Story() {
  const { t } = useTranslation();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId);
  const [photos, setPhotos] = useState<string[]>([]);
  const [endCard, setEndCard] = useState(true);
  const [slide, setSlide] = useState<number | null>(null);
  const [sharing, setSharing] = useState(false);
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const me = useQuery({
    queryKey: ['referrals-me'],
    queryFn: () => api<{ url: string }>('/api/referrals/me'),
    retry: false,
  });

  const data = pack.data;
  const stats = useMemo(() => (data ? storyStats(data) : null), [data]);
  const route = useMemo(() => (data ? routeMap(data, MAP_W, MAP_H) : []), [data]);
  const captions = useMemo(() => (data ? dayCaptions(data) : []), [data]);
  const place = data
    ? data.trip.destinationCities.includes('Ubud')
      ? 'Bali'
      : (data.trip.destinationCities[0] ?? data.trip.destinationCountry)
    : '';
  const slides = photos.length + (endCard ? 1 : 0);

  // Auto-advance the preview.
  useEffect(() => {
    if (slide === null) return;
    const id = setTimeout(() => setSlide((s) => (s === null || s + 1 >= slides ? null : s + 1)), SLIDE_MS);
    return () => {
      clearTimeout(id);
    };
  }, [slide, slides]);

  const pick = useCallback(async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast(t('story.permission'));
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: MAX_STORY_PHOTOS - photos.length,
      quality: 0.7,
    });
    if (res.canceled) return;
    setPhotos((p) => [...p, ...res.assets.map((a) => a.uri)].slice(0, MAX_STORY_PHOTOS));
  }, [photos.length, t]);

  const share = useCallback(async () => {
    if (!stats || !tripId) return;
    setSharing(true);
    const message = shareMessage(stats, place, me.data?.url ?? null);
    try {
      let uri: string | null = null;
      if (Platform.OS !== 'web') uri = await captureRef(cardRef, { format: 'png', quality: 0.95 });
      if (uri && Platform.OS === 'android' && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: message });
      } else if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.share) {
        await Clipboard.setStringAsync(message);
        toast(t('story.copied'));
      } else {
        await Share.share(uri ? { url: uri, message } : { message });
      }
      void api('/api/analytics', {
        body: { name: 'story_shared', tripId, props: { photos: photos.length, endCard } },
      }).catch(() => {});
      toast(t('story.shared'));
    } catch {
      // Share sheet dismissed: nothing to do.
    } finally {
      setSharing(false);
    }
  }, [stats, tripId, place, me.data?.url, photos.length, endCard, t]);

  if (pack.isLoading) return <LoadingScreen />;
  if (!data || !stats) {
    return (
      <Screen edges={[]}>
        <EmptyState icon="film" title={t('story.title')} body={t('common.nothingHere')} />
      </Screen>
    );
  }

  const days = stats.days;
  const showingEnd = slide !== null && slide >= photos.length;

  return (
    <>
      <Stack.Screen options={{ title: t('story.title') }} />
      <Screen edges={[]}>
        <Modal visible={slide !== null} animationType="fade" onRequestClose={() => setSlide(null)}>
          <View style={styles.player} testID="story-player">
            {slide === null ? null : showingEnd ? (
              <EndCard stats={stats} route={route} place={place} />
            ) : (
              <KenBurns key={slide} uri={photos[slide]!} />
            )}
            {slide !== null && !showingEnd && (
              <View style={styles.captionBar}>
                <T color="#fff" variant="heading" testID="story-caption">
                  {t('story.dayCaption', {
                    n: dayForPhoto(slide, photos.length, days) + 1,
                    place: captions[dayForPhoto(slide, photos.length, days)] ?? place,
                  })}
                </T>
              </View>
            )}
            <View style={styles.progress}>
              {Array.from({ length: slides }, (_, i) => (
                <View
                  key={i}
                  style={[
                    styles.tick,
                    {
                      opacity: slide !== null && i <= slide ? 1 : 0.4,
                      backgroundColor: showingEnd ? colors.ink : '#fff',
                    },
                  ]}
                />
              ))}
            </View>
            <View style={styles.close}>
              <IconButton
                icon="close"
                label={t('story.stop')}
                color={showingEnd ? colors.ink : '#fff'}
                onPress={() => setSlide(null)}
              />
            </View>
          </View>
        </Modal>

        <View ref={cardRef} style={styles.shareCard} testID="story-card" collapsable={false}>
          <T variant="title">{data.trip.title}</T>
          <StatRow stats={stats} />
          <RouteMap route={route} />
          {photos.length > 0 ? (
            <View style={styles.strip}>
              {photos.slice(0, 4).map((u) => (
                <Image key={u} source={{ uri: u }} style={styles.stripImg} contentFit="cover" />
              ))}
            </View>
          ) : null}
          {endCard ? (
            <T variant="label" color={colors.avniInk} testID="story-endcard">
              {t('story.endCard')}
            </T>
          ) : null}
        </View>

        <Card>
          <View style={styles.rowBetween}>
            <T variant="heading">{t('story.photos', { count: photos.length })}</T>
            {photos.length > 0 ? (
              <IconButton icon="trash-outline" label={t('story.clear')} onPress={() => setPhotos([])} />
            ) : null}
          </View>
          {photos.length > 0 ? (
            <View style={styles.grid}>
              {photos.map((u, i) => (
                <Pressable
                  key={u}
                  accessibilityRole="button"
                  accessibilityLabel={t('story.removePhoto')}
                  onPress={() => setPhotos((p) => p.filter((_, j) => j !== i))}
                >
                  <Image source={{ uri: u }} style={styles.thumb} contentFit="cover" />
                </Pressable>
              ))}
            </View>
          ) : null}
          <SecondaryButton
            testID="story-pick"
            icon="images-outline"
            title={t('story.pick')}
            disabled={photos.length >= MAX_STORY_PHOTOS}
            onPress={() => void pick()}
          />
          <T variant="caption" color={colors.inkMuted}>
            {t('story.privacy')}
          </T>
        </Card>

        <PrimaryButton
          testID="story-play"
          icon="play"
          tone="avni"
          title={slide === null && photos.length > 0 ? t('story.play') : t('story.replay')}
          disabled={slides === 0}
          onPress={() => setSlide(0)}
        />
        <SecondaryButton
          testID="story-toggle-end"
          icon={endCard ? 'close-circle-outline' : 'add-circle-outline'}
          title={endCard ? t('story.removeEnd') : t('story.addEnd')}
          onPress={() => setEndCard((v) => !v)}
        />
        <PrimaryButton
          testID="story-share"
          icon="share-social"
          title={t('story.shareCard')}
          loading={sharing}
          onPress={() => void share()}
        />
      </Screen>
    </>
  );
}

/** Slow zoom on one photo (still when the OS asks for reduced motion). */
function KenBurns({ uri }: { uri: string }) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!reduce) scale.value = withTiming(1.12, { duration: SLIDE_MS, easing: Easing.linear });
    return () => {
      cancelAnimation(scale);
    };
  }, [reduce, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
    </Animated.View>
  );
}

function EndCard({
  stats,
  route,
  place,
}: {
  stats: ReturnType<typeof storyStats>;
  route: RoutePoint[];
  place: string;
}) {
  const { t } = useTranslation();
  return (
    <View style={[StyleSheet.absoluteFill, styles.endCard]}>
      <T variant="title">{place}</T>
      <StatRow stats={stats} />
      <RouteMap route={route} />
      <T variant="heading" color={colors.avniInk}>
        {t('story.endCard')}
      </T>
    </View>
  );
}

function StatRow({ stats }: { stats: ReturnType<typeof storyStats> }) {
  const { t } = useTranslation();
  const items: [string, number][] = [
    [t('story.days'), stats.days],
    [t('story.cities'), stats.cities],
    [t('story.activities'), stats.activities],
    [t('story.km'), stats.km],
  ];
  return (
    <View style={styles.stats}>
      {items.map(([label, n]) => (
        <View key={label} style={styles.stat}>
          <T variant="number">{n.toLocaleString('en-IN')}</T>
          <T variant="caption" color={colors.inkMuted}>
            {label}
          </T>
        </View>
      ))}
    </View>
  );
}

function RouteMap({ route }: { route: RoutePoint[] }) {
  const { t } = useTranslation();
  if (route.length === 0) {
    return (
      <T variant="caption" color={colors.inkMuted}>
        {t('story.noRoute')}
      </T>
    );
  }
  const first = route[0]!;
  const last = route[route.length - 1]!;
  return (
    <View accessible accessibilityLabel={`${t('story.route')}: ${route.map((p) => p.label).join(' → ')}`}>
      <Svg width="100%" height={MAP_H} viewBox={`0 0 ${MAP_W} ${MAP_H}`}>
        <Polyline
          points={route.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={colors.primary}
          strokeWidth={2}
          strokeDasharray="6 4"
          strokeLinejoin="round"
        />
        {route.map((p, i) => (
          <Circle
            key={`${p.x}-${p.y}-${i}`}
            cx={p.x}
            cy={p.y}
            r={i === 0 || i === route.length - 1 ? 6 : 4}
            fill={i === route.length - 1 ? colors.avni : colors.primary}
            stroke={colors.surface}
            strokeWidth={2}
          />
        ))}
      </Svg>
      <T variant="caption" color={colors.inkMuted} numberOfLines={1}>
        {route.length > 1 ? t('story.routeFromTo', { from: first.label, to: last.label }) : first.label}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  player: { flex: 1, overflow: 'hidden', backgroundColor: colors.ink },
  close: { position: 'absolute', top: spacing.lg, right: spacing.sm },
  captionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.xl,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  progress: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    right: 64,
    flexDirection: 'row',
    gap: 4,
  },
  tick: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#fff' },
  endCard: { backgroundColor: colors.bg, padding: spacing.xl, gap: spacing.md, justifyContent: 'center' },
  shareCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  stats: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { alignItems: 'center', flex: 1 },
  strip: { flexDirection: 'row', gap: spacing.xs },
  stripImg: { flex: 1, aspectRatio: 1, borderRadius: radius.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  thumb: { width: 72, height: 72, borderRadius: radius.sm },
});
