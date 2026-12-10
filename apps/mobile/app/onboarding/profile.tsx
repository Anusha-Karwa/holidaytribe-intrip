import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AvniBubble, UserBubble } from '../../src/components/Chat';
import { Pill, PrimaryButton, Screen, T } from '../../src/components/ui';
import { usePack } from '../../src/features/trip';
import { api } from '../../src/lib/api';
import { useApp } from '../../src/stores/app';
import { useAuth, type Profile } from '../../src/stores/auth';
import { spacing } from '../../src/theme/tokens';

const FOODS = ['veg', 'jain', 'non_veg', 'eggetarian', 'halal'] as const;
const WHO = ['kids', 'elders', 'couple', 'friends'] as const;
const PACES = ['relaxed', 'balanced', 'packed'] as const;

/** Chat-style onboarding, 3 taps max. "Who's travelling" is pre-filled from the booking. */
export default function OnboardingProfile() {
  const { t } = useTranslation();
  const tripId = useApp((s) => s.activeTripId);
  const pack = usePack(tripId).data;
  const setProfile = useAuth((s) => s.setProfile);
  const [food, setFood] = useState<(typeof FOODS)[number] | null>(null);
  const prefilled = pack
    ? [
        ...(pack.trip.hasKids ? ['kids'] : []),
        ...(pack.trip.hasElders ? ['elders'] : []),
        ...(pack.trip.occasion ? ['couple'] : []),
      ]
    : [];
  const [who, setWho] = useState<string[] | null>(null);
  const whoSel = who ?? prefilled;
  const [pace, setPace] = useState<(typeof PACES)[number] | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const r = await api<{ profile: Profile }>('/api/me', {
        method: 'PATCH',
        body: { foodPref: food ?? undefined, pace: pace ?? undefined },
      });
      await setProfile(r.profile);
    } catch {
      /* continue; can be set later in Settings */
    }
    setSaving(false);
    router.push('/onboarding/circle');
  };

  return (
    <Screen>
      <View style={{ gap: spacing.md }}>
        <AvniBubble>
          <T>{t('onboarding.foodQ')}</T>
        </AvniBubble>
        {food ? (
          <UserBubble text={t(`onboarding.food.${food}`)} />
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {FOODS.map((f) => (
              <Pill
                key={f}
                testID={`food-${f}`}
                label={t(`onboarding.food.${f}`)}
                onPress={() => setFood(f)}
              />
            ))}
          </View>
        )}
        {food ? (
          <>
            <AvniBubble>
              <T>{t('onboarding.whoQ')}</T>
            </AvniBubble>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {WHO.map((w) => (
                <Pill
                  key={w}
                  testID={`who-${w}`}
                  label={t(`onboarding.who.${w}`)}
                  selected={whoSel.includes(w)}
                  onPress={() => setWho(whoSel.includes(w) ? whoSel.filter((x) => x !== w) : [...whoSel, w])}
                />
              ))}
            </View>
            <AvniBubble>
              <T>{t('onboarding.paceQ')}</T>
            </AvniBubble>
            {pace ? (
              <UserBubble text={t(`onboarding.pace.${pace}`)} />
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                {PACES.map((p) => (
                  <Pill
                    key={p}
                    testID={`pace-${p}`}
                    label={t(`onboarding.pace.${p}`)}
                    onPress={() => setPace(p)}
                  />
                ))}
              </View>
            )}
          </>
        ) : null}
        {food && pace ? (
          <AvniBubble>
            <T>{t('onboarding.avniAck')}</T>
          </AvniBubble>
        ) : null}
      </View>
      {food && pace ? (
        <PrimaryButton
          testID="onboarding-next"
          title={t('common.continue')}
          onPress={save}
          loading={saving}
        />
      ) : null}
    </Screen>
  );
}
