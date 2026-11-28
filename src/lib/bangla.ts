/**
 * Bangla (Bengali) language helpers, shared by the browser and the server.
 *
 *  - detectLanguage: is a piece of text written in Bangla?
 *  - toAsciiDigits: ০১২৩৪৫৬৭৮৯ → 0123456789
 *  - scrubContactDetails: removes phone numbers and email addresses
 *  - normalizeBanglaQuestion: maps a Bangla question onto the English keywords
 *    the offline rules engine understands (used only when no AI model is
 *    available — Gemini reads Bangla directly).
 *
 * No dependencies, so it can be imported anywhere.
 */

export type Language = "en" | "bn";

/** Bengali-script letters and signs — digits (U+09E6–U+09EF) excluded, so "১২৩" alone is not Bangla text. */
const BENGALI_LETTER = /[\u0980-\u09E5\u09F0-\u09FF]/g;
const LATIN_LETTER = /[A-Za-z]/g;
const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";

/**
 * "bn" when at least 30% of the letters are Bengali script (so mixed text like
 * "রাস্তায় pothole হয়েছে" counts), otherwise "en".
 */
export function detectLanguage(text: string): Language {
  const bengali = text.match(BENGALI_LETTER)?.length ?? 0;
  if (bengali < 2) return "en";
  const latin = text.match(LATIN_LETTER)?.length ?? 0;
  return bengali / (bengali + latin) >= 0.3 ? "bn" : "en";
}

export function toAsciiDigits(text: string): string {
  return text.replace(/[০-৯]/g, (digit) => String(BANGLA_DIGITS.indexOf(digit)));
}

/* ------------------------------------------------------------------ */
/* Contact details                                                     */
/* ------------------------------------------------------------------ */

const DIGIT = "[0-9০-৯]";
const SEP = "[\\s.-]?";
/** Bangladeshi mobiles (01XXXXXXXXX, +880 / 880 prefix, Bangla or ASCII digits, optional separators) and other long numbers that look like phones. */
const PHONE = new RegExp(
  `(?<![0-9০-৯])(?:(?:\\+|00)?(?:88|৮৮)${SEP})?(?:0|০)(?:1|১)${DIGIT}(?:${SEP}${DIGIT}){8}(?![0-9০-৯])`,
  "g"
);
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

const REMOVED = {
  en: { phone: "[phone number removed]", email: "[email removed]" },
  bn: { phone: "[ফোন নম্বর সরানো হয়েছে]", email: "[ইমেইল সরানো হয়েছে]" },
} as const;

/**
 * Removes phone numbers and email addresses from public report text. (Names
 * cannot be detected reliably by pattern; the AI normalisation step handles
 * those in the English version.)
 */
export function scrubContactDetails(text: string, language: Language = detectLanguage(text)) {
  let removed = 0;
  const words = REMOVED[language];
  const cleaned = text
    .replace(PHONE, () => {
      removed += 1;
      return words.phone;
    })
    .replace(EMAIL, () => {
      removed += 1;
      return words.email;
    });
  return { text: cleaned, removed };
}

/* ------------------------------------------------------------------ */
/* Question normalisation for the offline rules engine                 */
/* ------------------------------------------------------------------ */

/**
 * Bangla term (or stem) → English keywords the rules engine recognises.
 * Patterns are compiled after Unicode NFC normalisation, as is the question,
 * so য় typed as one character (U+09DF) or as য + nukta matches either way.
 */
const KEYWORD_SOURCES: [string, string][] = [
  // intents
  ["বারবার|বার বার|আবার|পুনরায়|মেরামত|সংস্কার|গর্ত|খানাখন্দ|একই জায়গা", "repeat repaired pothole"],
  ["বিলম্ব|দেরি|দেরী|পিছিয়ে|সময়মতো|সময় মতো|মেয়াদ", "delay"],
  ["বাজেট|খরচ|ব্যয়|টাকা|অর্থ|বরাদ্দ|কোটি|লাখ|লক্ষ", "budget"],
  ["প্রমাণ|যাচাই|নথি|কাগজ|দলিল|অনুপস্থিত", "missing evidence verified"],
  ["সবচেয়ে|সর্বোচ্চ|সবথেকে|সব থেকে|খারাপ|শীর্ষ", "most"],
  ["প্রকল্প|প্রজেক্ট|চুক্তি|ঠিকাদার", "project"],
  ["সমস্যা|অভিযোগ|রিপোর্ট|অমীমাংসিত|সমাধান", "issues problem"],
  // categories
  ["রাস্তা|সড়ক|রোড", "road"],
  ["ড্রেন|নর্দমা|নালা|জলাবদ্ধতা|নিষ্কাশন", "drainage"],
  ["বাতি|স্ট্রিটলাইট|ল্যাম্প|আলো", "streetlight"],
  ["ময়লা|আবর্জনা|বর্জ্য", "waste"],
  ["পানি সরবরাহ|খাবার পানি|পানির লাইন|ওয়াসা", "water"],
  ["নিরাপত্তা", "public safety"],
  // sector names as people write them in Bangla
  ["সেন্ট্রাল[\\s-]?ওয়েস্ট", "central-west"],
  ["নর্থ\\s?গেট|উত্তর ফটক", "north gate"],
  ["ইস্ট\\s?বুলেভার্ড", "east boulevard"],
  ["ক্যান[াে]ল\\s?ওয়েস্ট|খাল পশ্চিম|পশ্চিম খাল", "canal west"],
  ["সাউথ\\s?মার্কেট|দক্ষিণ বাজার", "south market"],
  ["সিভিক\\s?কোর", "civic core"],
];

const KEYWORDS: [RegExp, string][] = KEYWORD_SOURCES.map(([source, english]) => [
  new RegExp(source.normalize("NFC"), "u"),
  english,
]);

const SECTOR_NUMBER = new RegExp("(?:সেক্টর|sector)\\s*-?\\s*[sS]?\\s*(\\d{1,2})".normalize("NFC"), "gu");
const WARD_NUMBER = new RegExp("(?:ওয়ার্ড|ward)\\s*-?\\s*(\\d{1,2})".normalize("NFC"), "gu");

/**
 * Turns a Bangla question into text the English keyword rules can match:
 * the original (with ASCII digits) plus the English keywords for every Bangla
 * term found, and "s04" / "ward 14" for sector and ward numbers.
 */
export function normalizeBanglaQuestion(question: string): string {
  const ascii = toAsciiDigits(question.normalize("NFC"));
  const extras: string[] = [];
  for (const [pattern, english] of KEYWORDS) {
    if (pattern.test(ascii)) extras.push(english);
  }
  for (const match of ascii.matchAll(SECTOR_NUMBER)) {
    extras.push(`s${match[1].padStart(2, "0")}`);
  }
  for (const match of ascii.matchAll(WARD_NUMBER)) {
    extras.push(`ward ${match[1].padStart(2, "0")}`);
  }
  return extras.length ? `${ascii} ${extras.join(" ")}` : ascii;
}
