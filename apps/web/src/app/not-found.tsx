import Link from "next/link";
export default function NotFound() {
  return (
    <main className="session-loading">
      <h1>Page not found</h1>
      <Link className="text-link" href="/overview">
        Go to overview
      </Link>
    </main>
  );
}
