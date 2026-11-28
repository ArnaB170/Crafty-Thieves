import type { IssueCategory } from "@/types/citytrace";
import type { Language } from "@/lib/bangla";

const BANGLA_DIGITS = "\u09E6\u09E7\u09E8\u09E9\u09EA\u09EB\u09EC\u09ED\u09EE\u09EF";

function toBanglaDigits(value: number): string {
  return String(value).replace(/[0-9]/g, (digit) => BANGLA_DIGITS[Number(digit)]);
}

/**
 * Report form text in English and Bangla. The language toggle only changes
 * this interface text — the server detects the language of what the citizen
 * writes, so a Bangla report is handled the same way from either interface.
 */

export interface ReportFormStrings {
  languageLabel: string;
  languageNote: string;
  filingAs: string;
  viewProfile: string;
  pinnedFrom: string;
  clearPin: string;
  titleLabel: string;
  titlePlaceholder: string;
  categoryLabel: string;
  categories: Record<IssueCategory, string>;
  sectorLabel: string;
  locationLabel: string;
  quickSelect: string;
  locationPlaceholder: string;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  descriptionHint: string;
  photoLabel: string;
  photoAttach: string;
  photoPreparing: string;
  photoStoredNote: string;
  photoRemove: string;
  photoPreviewAlt: string;
  photoError: string;
  permanentNote: string;
  cancel: string;
  submit: string;
  submitting: string;
  fieldErrors: {
    title: string;
    description: string;
    location: string;
    sectorId: string;
    category: string;
    photo: string;
  };
  validationFailed: string;
  signInRequired: string;
  submitFailed: (status: number) => string;
  networkError: string;
  triage: {
    heading: string;
    checking: string;
    defect: string;
    category: string;
    severity: string;
    severityLevels: Record<1 | 2 | 3 | 4 | 5, string>;
    confidence: (percent: number) => string;
    filled: (fields: string) => string;
    titleField: string;
    categoryField: string;
    notFilledLowConfidence: string;
    notCivic: string;
    noteSuggestionsOnly: string;
    unavailable: string;
    undo: string;
  };
  duplicates: {
    heading: (count: number) => string;
    intro: string;
    metres: (m: number) => string;
    sameLocation: string;
    similarLocation: string;
    reports: (n: number) => string;
    confirmInstead: string;
    keepFiling: string;
  };
}

export const REPORT_FORM_STRINGS: Record<Language, ReportFormStrings> = {
  en: {
    languageLabel: "Form language",
    languageNote: "You can write your report in English or বাংলা.",
    filingAs: "Filing publicly as",
    viewProfile: "View profile",
    pinnedFrom: "Pinned from City Explorer",
    clearPin: "Clear pin",
    titleLabel: "Issue title *",
    titlePlaceholder: "e.g. Deep pothole blocking the left lane",
    categoryLabel: "Category *",
    categories: {
      road: "Road",
      drainage: "Drainage",
      streetlight: "Streetlight",
      waste: "Waste",
      water: "Water",
      "public-safety": "Public Safety",
    },
    sectorLabel: "Sector *",
    locationLabel: "Street or landmark *",
    quickSelect: "Quick select:",
    locationPlaceholder: "e.g. Begum Rokeya Sarani Link Road, near the junction",
    descriptionLabel: "Description *",
    descriptionPlaceholder:
      "Describe what you observe, how long it has persisted, and who it affects.",
    descriptionHint: "Be specific — this becomes part of the permanent civic record.",
    photoLabel: "Photograph (optional)",
    photoAttach: "Attach a photograph (any phone photo — resized automatically)",
    photoPreparing: "Preparing photo…",
    photoStoredNote: "Stored with the report as unverified citizen evidence.",
    photoRemove: "Remove",
    photoPreviewAlt: "Attached photograph preview",
    photoError: "This photo couldn't be prepared. Try another one.",
    permanentNote: "Reports are permanent — updates append rather than overwrite.",
    cancel: "Cancel",
    submit: "Submit report",
    submitting: "Submitting…",
    fieldErrors: {
      title: "Give the issue a title of at least 4 characters.",
      description: "Describe the problem in at least 10 characters.",
      location: "Add a street or landmark.",
      sectorId: "Choose a valid sector.",
      category: "Choose a valid category.",
      photo: "The photo couldn't be accepted. Use a JPG, PNG or WebP photo.",
    },
    validationFailed: "Some details need fixing — see the highlighted fields.",
    signInRequired: "Please sign in to file a civic report.",
    submitFailed: (status) => `Submission failed (HTTP ${status}).`,
    networkError: "Network error while submitting. Check your connection and try again.",
    triage: {
      heading: "AI Pre-Assessment",
      checking: "Looking at your photo…",
      defect: "Looks like",
      category: "Category",
      severity: "Estimated severity",
      severityLevels: {
        1: "1/5 · minor",
        2: "2/5 · nuisance",
        3: "3/5 · significant",
        4: "4/5 · serious hazard",
        5: "5/5 · immediate danger",
      },
      confidence: (percent) => `Model's own confidence: ${percent}%`,
      filled: (fields) => `Filled in for you: ${fields}. Check and edit before filing.`,
      titleField: "title",
      categoryField: "category",
      notFilledLowConfidence: "Confidence is low, so nothing was filled in — use these only as hints.",
      notCivic: "This photo may not show a public-infrastructure problem. Nothing was filled in.",
      noteSuggestionsOnly:
        "Suggestions only. Official severity is set by reviewers, not by AI. The photo is not stored by this check.",
      unavailable: "AI pre-assessment isn't available right now — you can file the report as usual.",
      undo: "Undo",
    },
    duplicates: {
      heading: (count) =>
        count === 1 ? "A similar open issue is already reported nearby" : `${count} similar open issues are already reported nearby`,
      intro: "If it's the same problem, confirming it adds weight to the existing report instead of splitting it.",
      metres: (m) => `${m} m away`,
      sameLocation: "Same location",
      similarLocation: "Similar street name",
      reports: (n) => (n === 1 ? "1 report" : `${n} reports`),
      confirmInstead: "Open & confirm this one",
      keepFiling: "It's a different problem — keep filing",
    },
  },
  bn: {
    languageLabel: "ফর্মের ভাষা",
    languageNote:
      "বাংলায় লিখুন। অভ্যন্তরীণ রেকর্ডের জন্য এআই একটি ইংরেজি অনুবাদ তৈরি করবে, আর আপনার মূল লেখাটিই প্রদর্শিত হবে। ফোন নম্বর ও ইমেইল স্বয়ংক্রিয়ভাবে সরিয়ে ফেলা হয়।",
    filingAs: "প্রকাশ্যে জমা দিচ্ছেন",
    viewProfile: "প্রোফাইল দেখুন",
    pinnedFrom: "সিটি এক্সপ্লোরার থেকে চিহ্নিত স্থান",
    clearPin: "পিন সরান",
    titleLabel: "সমস্যার শিরোনাম *",
    titlePlaceholder: "যেমন: বাম লেনে গভীর গর্ত, গাড়ি চলতে পারছে না",
    categoryLabel: "ধরন *",
    categories: {
      road: "সড়ক",
      drainage: "ড্রেনেজ ও নিষ্কাশন",
      streetlight: "সড়কবাতি",
      waste: "বর্জ্য ও আবর্জনা",
      water: "পানি সরবরাহ",
      "public-safety": "জননিরাপত্তা",
    },
    sectorLabel: "সেক্টর *",
    locationLabel: "রাস্তা বা পরিচিত স্থান *",
    quickSelect: "দ্রুত বাছাই:",
    locationPlaceholder: "যেমন: বেগম রোকেয়া সরণি লিংক রোড, মোড়ের কাছে",
    descriptionLabel: "বিবরণ *",
    descriptionPlaceholder:
      "আপনি কী দেখছেন, সমস্যাটি কতদিন ধরে আছে এবং কারা ক্ষতিগ্রস্ত হচ্ছেন তা লিখুন।",
    descriptionHint: "নির্দিষ্ট করে লিখুন — এটি স্থায়ী নাগরিক রেকর্ডের অংশ হবে।",
    photoLabel: "ছবি (ঐচ্ছিক)",
    photoAttach: "একটি ছবি যুক্ত করুন (যেকোনো ফোনের ছবি — স্বয়ংক্রিয়ভাবে ছোট করা হবে)",
    photoPreparing: "ছবি প্রস্তুত হচ্ছে…",
    photoStoredNote: "অযাচাইকৃত নাগরিক প্রমাণ হিসেবে রিপোর্টের সঙ্গে সংরক্ষিত হবে।",
    photoRemove: "সরান",
    photoPreviewAlt: "যুক্ত করা ছবির প্রিভিউ",
    photoError: "এই ছবিটি প্রস্তুত করা যায়নি। অন্য একটি ছবি চেষ্টা করুন।",
    permanentNote: "রিপোর্ট স্থায়ী — হালনাগাদ যুক্ত হয়, আগের তথ্য মুছে যায় না।",
    cancel: "বাতিল",
    submit: "রিপোর্ট জমা দিন",
    submitting: "জমা ও অনুবাদ হচ্ছে…",
    fieldErrors: {
      title: "অন্তত ৪ অক্ষরের একটি শিরোনাম দিন।",
      description: "অন্তত ১০ অক্ষরে সমস্যাটি বর্ণনা করুন।",
      location: "একটি রাস্তা বা পরিচিত স্থানের নাম দিন।",
      sectorId: "একটি সঠিক সেক্টর বেছে নিন।",
      category: "একটি সঠিক ধরন বেছে নিন।",
      photo: "ছবিটি গ্রহণ করা যায়নি। JPG, PNG বা WebP ছবি দিন।",
    },
    validationFailed: "কিছু তথ্য ঠিক নেই — চিহ্নিত ঘরগুলো দেখুন।",
    signInRequired: "রিপোর্ট জমা দিতে অনুগ্রহ করে সাইন ইন করুন।",
    submitFailed: (status) => `রিপোর্ট জমা দেওয়া যায়নি (HTTP ${status})।`,
    networkError: "নেটওয়ার্ক সমস্যার কারণে জমা দেওয়া যায়নি। সংযোগ দেখে আবার চেষ্টা করুন।",
    triage: {
      heading: "AI প্রাথমিক মূল্যায়ন",
      checking: "আপনার ছবিটি দেখা হচ্ছে…",
      defect: "দেখে মনে হচ্ছে",
      category: "ধরন",
      severity: "আনুমানিক গুরুত্ব",
      severityLevels: {
        1: "১/৫ · সামান্য",
        2: "২/৫ · অসুবিধাজনক",
        3: "৩/৫ · উল্লেখযোগ্য",
        4: "৪/৫ · গুরুতর ঝুঁকি",
        5: "৫/৫ · তাৎক্ষণিক বিপদ",
      },
      confidence: (percent) => `মডেলের নিজস্ব আস্থা: ${toBanglaDigits(percent)}%`,
      filled: (fields) => `আপনার জন্য পূরণ করা হয়েছে: ${fields}। জমা দেওয়ার আগে দেখে নিন ও দরকার হলে বদলান।`,
      titleField: "শিরোনাম",
      categoryField: "ধরন",
      notFilledLowConfidence: "আস্থা কম, তাই কিছু পূরণ করা হয়নি — এগুলো শুধু ইঙ্গিত হিসেবে ব্যবহার করুন।",
      notCivic: "ছবিটিতে হয়তো কোনো গণ-অবকাঠামোর সমস্যা নেই। কিছু পূরণ করা হয়নি।",
      noteSuggestionsOnly:
        "এগুলো শুধু পরামর্শ। আনুষ্ঠানিক গুরুত্ব নির্ধারণ করেন পর্যালোচকরা, AI নয়। এই যাচাইয়ে ছবিটি সংরক্ষণ করা হয় না।",
      unavailable: "AI প্রাথমিক মূল্যায়ন এখন পাওয়া যাচ্ছে না — আপনি স্বাভাবিকভাবে রিপোর্ট জমা দিতে পারেন।",
      undo: "ফিরিয়ে নিন",
    },
    duplicates: {
      heading: (count) =>
        count === 1
          ? "কাছেই একই ধরনের একটি খোলা সমস্যা আগেই জানানো হয়েছে"
          : `কাছেই একই ধরনের ${toBanglaDigits(count)}টি খোলা সমস্যা আগেই জানানো হয়েছে`,
      intro: "একই সমস্যা হলে নতুন রিপোর্ট না করে আগেরটি নিশ্চিত করুন — এতে রিপোর্টটি আরও জোরালো হয়।",
      metres: (m) => `${toBanglaDigits(m)} মিটার দূরে`,
      sameLocation: "একই স্থান",
      similarLocation: "রাস্তার নাম মিলছে",
      reports: (n) => `${toBanglaDigits(n)}টি রিপোর্ট`,
      confirmInstead: "খুলুন ও নিশ্চিত করুন",
      keepFiling: "এটি ভিন্ন সমস্যা — রিপোর্ট চালিয়ে যান",
    },
  },
};

export const LANGUAGE_STORAGE_KEY = "citytrace.formLanguage";
