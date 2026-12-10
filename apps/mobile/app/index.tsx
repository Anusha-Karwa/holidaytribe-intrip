import { Redirect } from 'expo-router';
import { LoadingScreen } from '../src/components/ui';
import { useAuth } from '../src/stores/auth';

export default function Index() {
  const { hydrated, accessToken, profile } = useAuth();
  if (!hydrated) return <LoadingScreen />;
  if (!accessToken) return <Redirect href="/login" />;
  if (!profile?.onboardedAt) return <Redirect href="/welcome" />;
  return <Redirect href="/trip" />;
}
