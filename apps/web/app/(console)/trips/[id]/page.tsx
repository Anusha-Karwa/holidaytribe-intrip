import { TripDetail } from './TripDetail';

export const metadata = { title: 'Trip · Holiday Tribe Ops' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <TripDetail id={(await params).id} />;
}
