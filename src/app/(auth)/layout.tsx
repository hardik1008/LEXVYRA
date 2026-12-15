import Link from "next/link";
import { Monogram, Wordmark } from "@/components/brand";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh flex flex-col">
      <header className="px-6 h-16 flex items-center">
        <Link href="/" className="flex items-center gap-2.5">
          <Monogram />
          <Wordmark className="text-[15px]" />
        </Link>
      </header>
      <main className="flex-1 flex items-start sm:items-center justify-center px-6 pb-16 pt-6">
        <div className="w-full max-w-[400px]">{children}</div>
      </main>
    </div>
  );
}
