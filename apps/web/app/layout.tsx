import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Holiday Tribe · Ops Console',
  description: 'Holiday Tribe in-trip companion: API and Ops Console',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-bg text-ink antialiased">{children}</body>
    </html>
  );
}
