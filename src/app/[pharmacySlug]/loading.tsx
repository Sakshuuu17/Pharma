export default function StorefrontLoading() {
  return (
    <div
      className="min-h-screen bg-background text-ink"
      role="status"
      aria-live="polite"
      aria-label="Loading pharmacy storefront"
    >
      <div className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5 lg:px-8">
          <div className="h-5 w-48 animate-pulse rounded-sm bg-line" />
          <div className="h-5 w-20 animate-pulse rounded-sm bg-line" />
        </div>
      </div>

      <main className="mx-auto max-w-5xl space-y-6 px-5 py-8 lg:px-8">
        <div className="h-44 animate-pulse rounded-md border border-line bg-surface" />
        <div className="grid gap-5 md:grid-cols-2">
          <div className="h-36 animate-pulse rounded-md border border-line bg-surface" />
          <div className="h-36 animate-pulse rounded-md border border-line bg-surface" />
        </div>
        <div className="h-64 animate-pulse rounded-md border border-line bg-surface" />
      </main>
    </div>
  );
}
