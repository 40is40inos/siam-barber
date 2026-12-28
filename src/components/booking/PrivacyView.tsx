"use client";

import Link from "next/link";
import { BrandMark } from "@/components/BrandMark";
import { useLang } from "@/components/LangProvider";
import { LangToggle } from "@/components/LangToggle";
import { shop } from "@/lib/config";
import { privacy } from "@/lib/privacy";
import { formatPhone } from "@/lib/validate";

export function PrivacyView() {
  const { lang, t } = useLang();
  const p = privacy[lang];
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4 py-5 sm:px-6">
      <header className="flex items-center justify-between">
        <Link href="/" aria-label={shop.name}>
          <BrandMark />
        </Link>
        <LangToggle />
      </header>
      <h1 className="mt-10 font-display text-3xl font-bold tracking-tight">{p.title}</h1>
      <p className="mt-2 text-sm text-muted">{p.updated}</p>
      <div className="mt-8 flex flex-col gap-8 pb-12 leading-relaxed">
        {p.sections.map((s) => (
          <section key={s.title}>
            <h2 className="font-display text-lg font-bold tracking-tight">{s.title}</h2>
            {s.text && <p className="mt-2 text-muted">{s.text}</p>}
            {s.list && (
              <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-muted">
                {s.list.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <section>
          <h2 className="font-display text-lg font-bold tracking-tight">{p.contactTitle}</h2>
          <p className="mt-2 text-muted">
            {p.contact}{" "}
            <a href={`tel:${shop.phone}`} className="whitespace-nowrap text-ink link-draw tabular">
              {formatPhone(shop.phone)}
            </a>
            .
          </p>
        </section>
        <Link href="/" className="btn btn--ghost h-11 self-start px-5 text-sm">
          {t.privacyBack}
        </Link>
      </div>
    </main>
  );
}
