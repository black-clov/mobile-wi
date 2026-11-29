import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="max-w-md rounded-2xl border border-line bg-surface p-8 text-center">
        <p className="font-heading text-5xl font-bold text-ink">404</p>
        <h1 className="mt-2 text-xl font-bold">Page introuvable · Page not found</h1>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 text-sm font-semibold text-ink"
        >
          WIRKY Connect
        </Link>
      </div>
    </main>
  );
}
