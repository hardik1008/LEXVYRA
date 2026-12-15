import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/tenancy/context";
import { Monogram, Wordmark } from "@/components/brand";
import { buttonClass } from "@/components/ui/button";

const pillars = [
  {
    title: "One legal workspace",
    body: "Matters, contracts, entities, obligations and approvals in a single, permission-aware system of record.",
  },
  {
    title: "Confidential by construction",
    body: "Tenant isolation enforced in the database. Restricted work stays restricted — even from administrators.",
  },
  {
    title: "Evidence over confidence",
    body: "VYRA answers only from authorised company context, cites what it used, and never acts without a human.",
  },
];

export default async function Landing() {
  if (await getSessionUser()) redirect("/home");
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="mx-auto w-full max-w-6xl px-6 h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <Monogram />
          <Wordmark className="text-[15px]" />
        </Link>
        <nav className="flex items-center gap-2">
          <Link href="/sign-in" className={buttonClass("ghost", "sm")}>Sign in</Link>
          <Link href="/sign-up" className={buttonClass("primary", "sm")}>Create account</Link>
        </nav>
      </header>
      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-6 pt-20 pb-24 sm:pt-28">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-forest mb-6">Legal operating system</p>
          <h1 className="text-[40px] sm:text-[56px] leading-[1.05] max-w-3xl">
            Run your organisation&rsquo;s legal work with clarity, control and evidence.
          </h1>
          <p className="mt-6 text-[17px] text-muted max-w-2xl leading-relaxed">
            LEXVYRA brings matters, contracts, corporate entities, playbooks, approvals and company knowledge
            into one secure workspace — with VYRA, an intelligence layer that works only from what you&rsquo;re
            authorised to see.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/sign-up" className={buttonClass("primary", "md", "h-11 px-6 text-[15px]")}>Create your workspace</Link>
            <Link href="/sign-in" className={buttonClass("secondary", "md", "h-11 px-6 text-[15px]")}>Sign in</Link>
          </div>
        </section>
        <section className="border-t border-line bg-surface/70">
          <div className="mx-auto max-w-6xl px-6 py-16 grid gap-10 sm:grid-cols-3">
            {pillars.map((p) => (
              <div key={p.title}>
                <h2 className="text-[19px] mb-2">{p.title}</h2>
                <p className="text-muted leading-relaxed">{p.body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto max-w-6xl px-6 py-6 text-xs text-muted flex flex-wrap gap-x-6 gap-y-2 justify-between">
          <span>© {new Date().getUTCFullYear()} LEXVYRA</span>
          <span>LEXVYRA is software, not a law firm, and does not provide legal advice.</span>
        </div>
      </footer>
    </div>
  );
}
