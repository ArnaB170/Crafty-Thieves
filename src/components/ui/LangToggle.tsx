import Link from "next/link";
import { COPY, type Language } from "@/lib/citizen-copy";

/**
 * English | বাংলা. Plain links, so it works without JavaScript and the chosen
 * language lives in the address (?lang=bn), which can be shared.
 */
export default function LangToggle({
  lang,
  hrefFor,
}: {
  lang: Language;
  hrefFor: (language: Language) => string;
}) {
  return (
    <div role="group" aria-label={COPY[lang].language.label} className="ct-segmented w-fit">
      {(["en", "bn"] as const).map((code) => (
        <Link
          key={code}
          href={hrefFor(code)}
          lang={code}
          hrefLang={code}
          aria-current={lang === code ? "page" : undefined}
          className="ct-segmented-item inline-flex min-h-[40px] items-center px-4"
        >
          {COPY[lang].language[code]}
        </Link>
      ))}
    </div>
  );
}
