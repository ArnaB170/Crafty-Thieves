import type { IssueCategory } from "@/types/citytrace";
import { formatBdtCompact, formatDate } from "@/utils/formatters";
import type { Language } from "./bangla";

/**
 * Words for the citizen's home and "my area", in English and Bangla.
 *
 * Every sentence is written by hand, once, for both languages, so the two
 * always say the same thing. Bangla uses Bangla numerals and dates. The Bangla
 * is a careful first draft: have a native speaker read it before a public launch.
 */

export type { Language };

/** `?lang=bn` selects Bangla; anything else is English. */
export function parseLang(value: string | string[] | undefined): Language {
  return (Array.isArray(value) ? value[0] : value) === "bn" ? "bn" : "en";
}

const BN_COUNT = new Intl.NumberFormat("bn-BD");
const BN_MONEY = new Intl.NumberFormat("bn-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const BN_DATE = new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** A whole number in the reader's own digits. */
export function num(value: number, lang: Language): string {
  return lang === "bn" ? BN_COUNT.format(value) : String(value);
}

/** A date-only string (YYYY-MM-DD) in the reader's own language and digits. */
export function dateText(iso: string, lang: Language): string {
  if (lang === "en") return formatDate(iso);
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? iso : BN_DATE.format(parsed);
}

/** A taka amount in short words: ৳ 1.90 Cr, or ১.৯০ কোটি টাকা. */
export function takaText(amount: number, lang: Language): string {
  if (lang === "en") return formatBdtCompact(amount);
  if (amount >= 10_000_000) return `${BN_MONEY.format(amount / 10_000_000)} কোটি টাকা`;
  if (amount >= 100_000) return `${BN_MONEY.format(amount / 100_000)} লাখ টাকা`;
  return `${BN_COUNT.format(Math.round(amount))} টাকা`;
}

export const AND_WORD: Record<Language, string> = { en: "and", bn: "এবং" };

export const CATEGORY_NAME: Record<Language, Record<IssueCategory, string>> = {
  en: {
    road: "Road",
    drainage: "Drainage",
    streetlight: "Street light",
    waste: "Waste",
    water: "Water",
    "public-safety": "Public safety",
  },
  bn: {
    road: "সড়ক",
    drainage: "নালা",
    streetlight: "রাস্তার বাতি",
    waste: "আবর্জনা",
    water: "পানি",
    "public-safety": "জননিরাপত্তা",
  },
};

/** Words on the pages themselves. Functions are for sentences with a number or a name in them. */
export interface PageCopy {
  language: { en: string; bn: string; label: string };
  my: {
    eyebrow: string;
    hello: (name: string) => string;
    reportKicker: string;
    reportTitle: string;
    reportText: string;
    reportButton: string;
    yourReports: string;
    emptyTitle: string;
    emptyText: string;
    confirmedTitle: string;
    neighbourhood: string;
    news: string;
    unread: (count: number) => string;
    caughtUp: string;
    newsEmpty: string;
    newBadge: string;
    followTitle: string;
    followHint: string;
    followEmpty: string;
    account: string;
  };
  card: {
    open: string;
    sentLine: (date: string, people: number) => string;
  };
  tracker: { label: string; done: string; now: string; next: string };
  area: {
    kicker: string;
    title: string;
    intro: string;
    homeNote: string;
    chooserLabel: string;
    pickTitle: string;
    pickText: (open: number) => string;
    worstTitle: string;
    reportedBy: (people: number) => string;
    waiting: string;
    beingFixed: string;
    cameBack: string;
    fixed: string;
    seeAll: (name: string) => string;
  };
}

export const COPY: Record<Language, PageCopy> = {
  en: {
    language: { en: "English", bn: "বাংলা", label: "Language" },
    my: {
      eyebrow: "My CityTrace",
      hello: (name) => `Hello, ${name}`,
      reportKicker: "See something broken?",
      reportTitle: "Tell the city. It takes about a minute.",
      reportText: "Take a photo, say where it is, and we will show you every step until it is fixed.",
      reportButton: "Report a problem",
      yourReports: "Your reports",
      emptyTitle: "You have not sent a report yet",
      emptyText: "When you do, you will see it here, step by step: sent, checked, being fixed, fixed.",
      confirmedTitle: "Problems you said “me too” to",
      neighbourhood: "Your neighbourhood",
      news: "What is new",
      unread: (count) => `${count} you have not read`,
      caughtUp: "You are all caught up.",
      newsEmpty: "Nothing yet. When the city or a checker acts on a problem you follow, you will see it here.",
      newBadge: "New",
      followTitle: "Places and problems you follow",
      followHint: "Follow anything to hear when it changes.",
      followEmpty: "Open any problem or project and press Follow.",
      account: "Account, votes and full history",
    },
    card: {
      open: "Open",
      sentLine: (date, people) => `Sent ${date} · ${people} ${people === 1 ? "person has" : "people have"} reported this`,
    },
    tracker: { label: "How far this report has got", done: "Done", now: "Now", next: "Next" },
    area: {
      kicker: "Near you",
      title: "What is happening on your street?",
      intro: "Pick your neighbourhood. You do not need to sign in.",
      homeNote: "This is the area you chose when you joined.",
      chooserLabel: "Choose your neighbourhood",
      pickTitle: "Pick a neighbourhood above.",
      pickText: (open) =>
        `Across the whole city, ${open} ${open === 1 ? "problem is" : "problems are"} still open. Choose your area to see the ones near you.`,
      worstTitle: "The biggest problems right now",
      reportedBy: (people) => `${people} ${people === 1 ? "person has" : "people have"} reported it`,
      waiting: "Waiting",
      beingFixed: "Being fixed",
      cameBack: "Came back",
      fixed: "Fixed",
      seeAll: (name) => `See every problem in ${name}`,
    },
  },
  bn: {
    language: { en: "English", bn: "বাংলা", label: "ভাষা" },
    my: {
      eyebrow: "আমার সিটিট্রেস",
      hello: (name) => `হ্যালো, ${name}`,
      reportKicker: "কিছু ভাঙা দেখছেন?",
      reportTitle: "সিটিকে জানান। এক মিনিটের মতো লাগে।",
      reportText: "একটি ছবি তুলুন, জায়গাটি বলুন। ঠিক না হওয়া পর্যন্ত আমরা প্রতিটি ধাপ দেখাব।",
      reportButton: "সমস্যা জানান",
      yourReports: "আপনার রিপোর্ট",
      emptyTitle: "আপনি এখনও কোনো রিপোর্ট পাঠাননি",
      emptyText: "পাঠালে এখানে ধাপে ধাপে দেখতে পাবেন: পাঠানো, যাচাই, মেরামত, ঠিক হওয়া।",
      confirmedTitle: "যেসব সমস্যায় আপনি “আমিও দেখেছি” বলেছেন",
      neighbourhood: "আপনার এলাকা",
      news: "নতুন কী",
      unread: (count) => `${BN_COUNT.format(count)}টি পড়া হয়নি`,
      caughtUp: "সব দেখা হয়ে গেছে।",
      newsEmpty: "এখনও কিছু নেই। আপনি যে সমস্যা অনুসরণ করছেন তাতে সিটি বা যাচাইকারী কিছু করলে এখানে দেখতে পাবেন।",
      newBadge: "নতুন",
      followTitle: "যে এলাকা ও সমস্যা আপনি অনুসরণ করছেন",
      followHint: "যেকোনো কিছু অনুসরণ করুন, বদলালে জানতে পারবেন।",
      followEmpty: "যেকোনো সমস্যা বা প্রকল্প খুলে “অনুসরণ করুন” চাপুন।",
      account: "অ্যাকাউন্ট, ভোট ও পুরো ইতিহাস",
    },
    card: {
      open: "খুলুন",
      sentLine: (date, people) => `${date} তারিখে পাঠানো · ${BN_COUNT.format(people)} জন এটি জানিয়েছেন`,
    },
    tracker: { label: "রিপোর্টটি কতদূর এগিয়েছে", done: "শেষ", now: "এখন", next: "পরে" },
    area: {
      kicker: "আপনার কাছে",
      title: "আপনার এলাকায় কী হচ্ছে?",
      intro: "আপনার এলাকা বেছে নিন। সাইন ইন করতে হবে না।",
      homeNote: "যোগ দেওয়ার সময় আপনি এই এলাকাটি বেছেছিলেন।",
      chooserLabel: "আপনার এলাকা বেছে নিন",
      pickTitle: "উপরে একটি এলাকা বেছে নিন।",
      pickText: (open) =>
        `পুরো শহরে এখনও ${BN_COUNT.format(open)}টি সমস্যা খোলা আছে। আপনার কাছের সমস্যাগুলো দেখতে এলাকা বেছে নিন।`,
      worstTitle: "এই মুহূর্তের সবচেয়ে বড় সমস্যা",
      reportedBy: (people) => `${BN_COUNT.format(people)} জন জানিয়েছেন`,
      waiting: "অপেক্ষায়",
      beingFixed: "মেরামত চলছে",
      cameBack: "ফিরে এসেছে",
      fixed: "ঠিক হয়েছে",
      seeAll: (name) => `${name}-এর সব সমস্যা দেখুন`,
    },
  },
};
