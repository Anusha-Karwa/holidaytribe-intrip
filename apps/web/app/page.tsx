export default function Home() {
  return (
    <main className="mx-auto max-w-xl p-10">
      <p className="text-sm font-medium uppercase tracking-wide text-avni">Holiday Tribe</p>
      <h1 className="mt-2 text-3xl font-semibold text-primary">
        Avni planned your trip. Now she travels with you.
      </h1>
      <p className="mt-4 text-ink-muted">
        This server hosts the in-trip companion API and the Ops Console (arriving in Phase 5).
      </p>
      <p className="mt-6">
        <a className="text-primary underline" href="/api/health">
          API health
        </a>
      </p>
    </main>
  );
}
