"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { compressImageFile, ImageCompressionError } from "@/utils/compressImage";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  LogIn,
  MapPin,
  Send,
  UserPlus,
  X,
} from "lucide-react";
import { SECTORS } from "@/data";
import { canUserPerform } from "@/lib/permissions";
import { RolePill, UserAvatar } from "@/components/ui/UserAvatar";
import PermissionLockBanner from "@/components/governance/PermissionLockBanner";
import type { Language } from "@/lib/bangla";
import {
  LANGUAGE_STORAGE_KEY,
  REPORT_FORM_STRINGS,
  type ReportFormStrings,
} from "@/components/issues/reportFormStrings";
import {
  DuplicateSuggestions,
  PREFILL_MIN_CONFIDENCE,
  PhotoTriagePanel,
  type TriageState,
} from "@/components/issues/ReportAssistPanels";
import type { PhotoAssessment } from "@/lib/photo-triage";
import type { DuplicateCandidate } from "@/lib/issue-store";
import {
  ISSUE_CATEGORIES,
  type IssueCategory,
  type MapPosition,
  type PublicUser,
} from "@/types/citytrace";


const CORRIDOR_PRESETS: {
  label: string;
  location: string;
  sectorId: string;
  locationKey: string;
}[] = [
  {
    label: "Begum Rokeya Link Road",
    location: "Begum Rokeya Sarani Link Road, junction approach",
    sectorId: "S04",
    locationKey: "begum-rokeya-sarani-junction",
  },
  {
    label: "Canal West blocks A–D",
    location: "Canal West blocks A–D",
    sectorId: "S02",
    locationKey: "west-canal-outfall",
  },
  {
    label: "Market Lane, North Gate",
    location: "Market Lane, North Gate",
    sectorId: "S07",
    locationKey: "north-gate-market-lane",
  },
  {
    label: "Civic Core Intersection",
    location: "Civic Core Main Intersection, Ward 12",
    sectorId: "S06",
    locationKey: "civic-core-junction",
  },
];

/* Form language: remembered per browser; the server always renders English. */
const LANGUAGE_EVENT = "citytrace:form-language";

function readLanguage(): Language {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === "bn" ? "bn" : "en";
  } catch {
    return "en";
  }
}

function subscribeLanguage(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(LANGUAGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(LANGUAGE_EVENT, onChange);
  };
}

function saveLanguage(language: Language) {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Storage unavailable (private mode): the choice still applies via the event below.
  }
  window.dispatchEvent(new Event(LANGUAGE_EVENT));
}

function LanguageToggle({
  language,
  strings,
  onChange,
  disabled,
}: {
  language: Language;
  strings: ReportFormStrings;
  onChange: (language: Language) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={strings.languageLabel}
      className="inline-flex rounded-full border border-black/[0.08] bg-[#F5F5F7] p-0.5"
    >
      {(
        [
          ["en", "English"],
          ["bn", "বাংলা"],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={language === value}
          lang={value}
          disabled={disabled}
          onClick={() => onChange(value)}
          className={`rounded-full px-3.5 py-1 text-[12.5px] font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed ${
            language === value
              ? "bg-white text-[#1D1D1F] shadow-xs"
              : "text-[#6E6E73] hover:text-[#1D1D1F]"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

interface FieldErrors {
  title?: string;
  description?: string;
  location?: string;
  sectorId?: string;
  category?: string;
  photo?: string;
}

export default function ReportIssueForm({
  initialSectorId,
  initialLocation,
  initialCoordinates,
  currentUser = null,
}: {
  initialSectorId?: string;
  initialLocation?: string;
  initialCoordinates?: MapPosition;
  currentUser?: PublicUser | null;
} = {}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const language = useSyncExternalStore<Language>(subscribeLanguage, readLanguage, () => "en");
  const t = REPORT_FORM_STRINGS[language];

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<IssueCategory>("road");
  const [sectorId, setSectorId] = useState(initialSectorId ?? SECTORS[0].id);
  const [location, setLocation] = useState(initialLocation ?? "");
  const [locationKey, setLocationKey] = useState<string | undefined>(undefined);
  const [pinnedCoordinates, setPinnedCoordinates] = useState<MapPosition | undefined>(
    initialCoordinates
  );
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<{ name: string; dataUrl: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  // Increments on every pick/remove, so a slow earlier photo can't replace a newer choice.
  const photoPickRef = useRef(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  /* AI pre-assessment of the attached photo (suggestions only). */
  const [triage, setTriage] = useState<TriageState>({ status: "idle" });
  const [categoryTouched, setCategoryTouched] = useState(false);
  // Latest values for the async triage result, which may arrive after the citizen typed.
  const latest = useRef({ title, category, categoryTouched, language });
  useEffect(() => {
    latest.current = { title, category, categoryTouched, language };
  }, [title, category, categoryTouched, language]);

  const suggestedTitle = (assessment: PhotoAssessment, lang: Language) =>
    lang === "bn" && assessment.suggestedTitle.bn
      ? assessment.suggestedTitle.bn
      : assessment.suggestedTitle.en;

  // Switching language swaps an AI-filled title the citizen hasn't edited.
  const [triageLanguage, setTriageLanguage] = useState<Language>(language);
  if (triageLanguage !== language) {
    setTriageLanguage(language);
    if (
      triage.status === "done" &&
      triage.filled.title &&
      title === suggestedTitle(triage.assessment, triageLanguage)
    ) {
      setTitle(suggestedTitle(triage.assessment, language));
    }
  }

  const runTriage = async (dataUrl: string, pick: number) => {
    setTriage({ status: "checking" });
    try {
      const response = await fetch("/api/triage-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoDataUrl: dataUrl }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        assessment?: PhotoAssessment | null;
      };
      if (pick !== photoPickRef.current) return;
      const assessment = response.ok ? payload.assessment : null;
      if (!assessment) {
        setTriage({ status: "unavailable" });
        return;
      }

      // Fill only empty / untouched fields, and only when the model is fairly sure.
      const filled: Extract<TriageState, { status: "done" }>["filled"] = {};
      if (assessment.isCivicIssue && assessment.confidence >= PREFILL_MIN_CONFIDENCE) {
        if (!latest.current.title.trim()) {
          filled.title = { previous: latest.current.title };
          setTitle(suggestedTitle(assessment, latest.current.language));
        }
        if (!latest.current.categoryTouched) {
          filled.category = { previous: latest.current.category };
          setCategory(assessment.suggestedCategory);
        }
      }
      setTriage({ status: "done", assessment, filled });
    } catch {
      if (pick === photoPickRef.current) setTriage({ status: "unavailable" });
    }
  };

  const undoTriage = () => {
    if (triage.status !== "done") return;
    if (triage.filled.title) setTitle(triage.filled.title.previous);
    if (triage.filled.category) setCategory(triage.filled.category.previous as IssueCategory);
    setTriage({ ...triage, filled: {} });
  };

  /* Possible duplicates: deterministic, no AI. Re-checked as category/location change. */
  const duplicateQuery = (() => {
    if (!pinnedCoordinates && !locationKey && location.trim().length < 3) return null;
    const params = new URLSearchParams({ sectorId, category, location: location.trim() });
    if (locationKey) params.set("locationKey", locationKey);
    if (pinnedCoordinates) {
      params.set("x", String(pinnedCoordinates[0]));
      params.set("z", String(pinnedCoordinates[1]));
    }
    return params.toString();
  })();
  const [nearby, setNearby] = useState<{ query: string; candidates: DuplicateCandidate[] } | null>(
    null
  );
  const [dismissedQuery, setDismissedQuery] = useState<string | null>(null);
  useEffect(() => {
    if (!duplicateQuery) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/issues/nearby?${duplicateQuery}`, {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const payload = (await response.json()) as { candidates?: DuplicateCandidate[] };
        setNearby({ query: duplicateQuery, candidates: payload.candidates ?? [] });
      } catch {
        // Aborted or offline: the suggestion is optional.
      }
    }, 500);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [duplicateQuery]);
  const duplicates =
    duplicateQuery && nearby?.query === duplicateQuery && dismissedQuery !== duplicateQuery
      ? nearby.candidates
      : [];

  const onPickFile = async (file: File | null) => {
    const pick = ++photoPickRef.current;
    setErrors((previous) => ({ ...previous, photo: undefined }));
    if (!file) {
      setPhoto(null);
      setPreparingPhoto(false);
      setTriage({ status: "idle" });
      return;
    }

    // Any phone photo works: it is resized to 1600 px and re-encoded as JPEG
    // (which also strips GPS location and other metadata) before upload.
    setPreparingPhoto(true);
    try {
      const dataUrl = await compressImageFile(file);
      if (pick !== photoPickRef.current) return;
      setPhoto({ name: file.name, dataUrl });
      void runTriage(dataUrl, pick);
    } catch (caught) {
      if (pick !== photoPickRef.current) return;
      setPhoto(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setErrors((previous) => ({
        ...previous,
        photo:
          caught instanceof ImageCompressionError && language === "en"
            ? caught.message
            : t.photoError,
      }));
    } finally {
      if (pick === photoPickRef.current) setPreparingPhoto(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setErrors({});
    setFormError(null);

    try {
      const response = await fetch("/api/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category,
          sectorId,
          location,
          locationKey,
          coordinates: pinnedCoordinates,
          description,
          photoDataUrl: photo?.dataUrl,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        issue?: { id: string };
        error?: string;
        code?: string;
        fields?: FieldErrors;
      };

      if (!response.ok || !payload.issue) {
        const fields = payload.fields ?? {};
        // In Bangla, show Bangla messages for the fields the server flagged.
        setErrors(
          language === "bn"
            ? Object.fromEntries(
                Object.keys(fields).map((key) => [key, t.fieldErrors[key as keyof FieldErrors]])
              )
            : fields
        );
        setFormError(
          response.status === 422 && payload.fields
            ? language === "bn"
              ? t.validationFailed
              : payload.error === "Validation failed."
                ? t.validationFailed
                : (payload.error ?? t.validationFailed)
            : response.status === 401
              ? t.signInRequired
              : language === "bn"
                ? t.submitFailed(response.status)
                : (payload.error ?? t.submitFailed(response.status))
        );
        return;
      }

      router.push(`/civic-issues/${payload.issue.id}`);
    } catch (caught) {
      setFormError(t.networkError);
    } finally {
      setSubmitting(false);
    }
  };

  const fieldClasses =
    "w-full rounded-[12px] border border-black/[0.08] bg-[#F5F5F7] px-3.5 py-2.5 text-[13.5px] text-[#1D1D1F] placeholder:text-[#86868B] transition-colors focus:border-[#007AFF] focus:bg-white focus:outline-none";

  if (!currentUser) {
    return (
      <div className="flex flex-col items-start gap-5 py-2">
        <div className="flex items-start gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#007AFF]/[0.1] text-[#007AFF]">
            <LogIn className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[#1D1D1F]">
              Sign in to file an attributed civic report
            </h2>
            <p className="mt-1 max-w-xl text-[13.5px] leading-relaxed text-[#6E6E73]">
              CityTrace links every street complaint to a named resident, verifier, or
              municipal profile so neighbours and investigators can see who reported the hazard.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/login?next=/civic-issues/report"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#007AFF] px-5 py-2.5 text-[13.5px] font-semibold text-white shadow-[0_4px_14px_-4px_rgba(0,122,255,0.45)] transition-all hover:bg-[#0066D6]"
          >
            <LogIn className="h-4 w-4" />
            Sign in to report
          </Link>
          <Link
            href="/register?next=/civic-issues/report"
            className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-5 py-2.5 text-[13.5px] font-semibold text-[#1D1D1F] shadow-xs transition-colors hover:bg-[#F5F5F7]"
          >
            <UserPlus className="h-4 w-4 text-[#007AFF]" />
            Create account
          </Link>
        </div>
      </div>
    );
  }

  const reportPerm = canUserPerform(currentUser, "report_issue");
  if (!reportPerm.allowed) {
    return (
      <PermissionLockBanner
        title="Citizen or Verifier Role Required"
        reason={reportPerm.reason ?? "Official accounts cannot submit resident complaints."}
        requiredRole="citizen"
      />
    );
  }

  return (
    <form onSubmit={submit} lang={language} className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-xl text-[12px] leading-relaxed text-[#6E6E73]">{t.languageNote}</p>
        <LanguageToggle
          language={language}
          strings={t}
          onChange={saveLanguage}
          disabled={submitting}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-black/[0.06] bg-[#F5F5F7] px-3.5 py-2.5">
        <div className="flex items-center gap-2.5">
          <UserAvatar
            initials={currentUser.initials}
            color={currentUser.avatarColor}
            size="sm"
          />
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className="text-[#6E6E73]">{t.filingAs}</span>
            <span className="font-semibold text-[#1D1D1F]">{currentUser.name}</span>
            <RolePill role={currentUser.role} />
          </div>
        </div>
        <Link href="/profile" className="text-[12px] font-medium text-[#007AFF] hover:underline">
          {t.viewProfile}
        </Link>
      </div>
      {pinnedCoordinates ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[#007AFF]/20 bg-[#007AFF]/[0.07] px-3.5 py-2.5">
          <span className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[#0055CC] tabular-nums">
            <MapPin className="h-3.5 w-3.5 text-[#007AFF]" />
            {t.pinnedFrom} ({pinnedCoordinates[0]}, {pinnedCoordinates[1]})
          </span>
          <button
            type="button"
            onClick={() => setPinnedCoordinates(undefined)}
            className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-[#6E6E73] shadow-xs hover:text-[#1D1D1F] cursor-pointer"
          >
            <X className="h-3 w-3" /> {t.clearPin}
          </button>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="issue-title" className="text-[12.5px] font-medium text-[#1D1D1F]">
            {t.titleLabel}
          </label>
          <input
            id="issue-title"
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={120}
            placeholder={t.titlePlaceholder}
            className={fieldClasses}
          />
          {errors.title ? (
            <span className="text-[12px] text-[#C9241B]">{errors.title}</span>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="issue-category" className="text-[12.5px] font-medium text-[#1D1D1F]">
            {t.categoryLabel}
          </label>
          <select
            id="issue-category"
            required
            value={category}
            onChange={(event) => {
              setCategory(event.target.value as IssueCategory);
              setCategoryTouched(true);
            }}
            className={fieldClasses}
          >
            {ISSUE_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {t.categories[value]}
              </option>
            ))}
          </select>
          {errors.category ? (
            <span className="text-[12px] text-[#C9241B]">{errors.category}</span>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="issue-sector" className="text-[12.5px] font-medium text-[#1D1D1F]">
            {t.sectorLabel}
          </label>
          <select
            id="issue-sector"
            required
            value={sectorId}
            onChange={(event) => setSectorId(event.target.value)}
            className={fieldClasses}
          >
            {SECTORS.map((sector) => (
              <option key={sector.id} value={sector.id}>
                {sector.code} — {sector.name} ({sector.ward})
              </option>
            ))}
          </select>
          {errors.sectorId ? (
            <span className="text-[12px] text-[#C9241B]">{errors.sectorId}</span>
          ) : null}
        </div>

        <div className="flex flex-col gap-2 sm:col-span-2">
          <label htmlFor="issue-location" className="text-[12.5px] font-medium text-[#1D1D1F]">
            {t.locationLabel}
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] text-[#6E6E73]">{t.quickSelect}</span>
            {CORRIDOR_PRESETS.map((preset) => {
              const active = locationKey === preset.locationKey;
              return (
                <button
                  key={preset.locationKey}
                  type="button"
                  onClick={() => {
                    setLocation(preset.location);
                    setSectorId(preset.sectorId);
                    setLocationKey(preset.locationKey);
                  }}
                  className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[#1D1D1F] text-white"
                      : "bg-[#F0F2F5] text-[#48484A] hover:bg-black/[0.08]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
          <input
            id="issue-location"
            required
            value={location}
            onChange={(event) => {
              setLocation(event.target.value);
              setLocationKey(undefined);
            }}
            maxLength={200}
            placeholder={t.locationPlaceholder}
            className={fieldClasses}
          />
          {errors.location ? (
            <span className="text-[12px] text-[#C9241B]">{errors.location}</span>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="issue-description" className="text-[12.5px] font-medium text-[#1D1D1F]">
            {t.descriptionLabel}
          </label>
          <textarea
            id="issue-description"
            required
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={4}
            maxLength={2000}
            placeholder={t.descriptionPlaceholder}
            className={`${fieldClasses} resize-y`}
          />
          <span className="flex items-center justify-between text-[12px] text-[#6E6E73]">
            <span>
              {errors.description ? (
                <span className="text-[#C9241B]">{errors.description}</span>
              ) : (
                t.descriptionHint
              )}
            </span>
            <span className="tabular-nums">{description.length}/2000</span>
          </span>
        </div>
      </div>

      {/* Photo attachment */}
      <div className="flex flex-col gap-2">
        <span className="text-[12.5px] font-medium text-[#1D1D1F]">
          {t.photoLabel}
        </span>

        {photo ? (
          <div className="flex items-start gap-3 rounded-[14px] border border-black/[0.06] bg-[#F5F5F7] p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.dataUrl}
              alt={t.photoPreviewAlt}
              className="h-20 w-32 shrink-0 rounded-xl border border-black/[0.08] object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-[#1D1D1F]">{photo.name}</p>
              <p className="mt-0.5 text-[12px] text-[#6E6E73]">
                {t.photoStoredNote}
              </p>
              <button
                type="button"
                onClick={() => {
                  photoPickRef.current += 1;
                  setPhoto(null);
                  setTriage({ status: "idle" });
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="mt-2 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#1D1D1F] shadow-sm hover:text-[#C9241B] cursor-pointer"
              >
                <X className="h-3 w-3" /> {t.photoRemove}
              </button>
            </div>
          </div>
        ) : (
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-[14px] border border-dashed border-black/[0.14] bg-[#F5F5F7]/70 px-4 py-5 text-[13px] font-medium text-[#6E6E73] transition-colors hover:border-[#007AFF]/50 hover:text-[#007AFF]">
            {preparingPhoto ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> {t.photoPreparing}
              </>
            ) : (
              <>
                <Camera className="h-4 w-4" /> {t.photoAttach}
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              disabled={preparingPhoto}
              className="sr-only"
              onChange={(event) => void onPickFile(event.target.files?.[0] ?? null)}
            />
          </label>
        )}
        {errors.photo ? (
          <span className="text-[12px] text-[#C9241B]">{errors.photo}</span>
        ) : null}
        <PhotoTriagePanel state={triage} t={t} onUndo={undoTriage} />
      </div>

      <DuplicateSuggestions
        candidates={duplicates}
        t={t}
        onDismiss={() => setDismissedQuery(duplicateQuery)}
      />

      {formError ? (
        <p className="flex items-start gap-2 rounded-[14px] border border-[#FF3B30]/20 bg-[#FF3B30]/[0.08] px-3.5 py-2.5 text-[13px] text-[#C9241B]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {formError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-4">
        <p className="flex items-center gap-1.5 text-[12px] text-[#6E6E73]">
          <CheckCircle2 className="h-3.5 w-3.5 text-[#34C759]" />
          {t.permanentNote}
        </p>
        <div className="flex items-center gap-2.5">
          <Link
            href="/civic-issues"
            className="rounded-full border border-black/[0.08] bg-white px-4 py-2 text-[13px] font-medium text-[#1D1D1F] hover:bg-[#F5F5F7]"
          >
            {t.cancel}
          </Link>
          <button
            type="submit"
            disabled={submitting || preparingPhoto}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#007AFF] px-5 py-2 text-[13px] font-semibold text-white shadow-[0_2px_8px_-2px_rgba(0,122,255,0.45)] transition-all hover:bg-[#0066D6] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> {t.submitting}
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" /> {t.submit}
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
