import { TicketView } from './TicketView';

export const metadata = { title: 'Ticket · Holiday Tribe Ops' };

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  return <TicketView id={(await params).id} />;
}
