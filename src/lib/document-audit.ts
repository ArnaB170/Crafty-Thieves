import { PROJECTS } from "@/data";
import type { Project } from "@/types/citytrace";
import { formatBdt, formatBdtCompact, formatDate } from "@/utils/formatters";

/**
 * Document Audit: reconciles a municipal document (invoice, bill of
 * quantities, inspection report) against the project ledger.
 *
 * The AI model only *reads* the document — it returns the fields below. Every
 * discrepancy is computed here, by fixed rules, from those fields and the
 * stored ledger. The model is never asked whether anything is wrong.
 */

export type DocumentKind = "invoice" | "bill_of_quantities" | "inspection_report" | "other";

export interface ExtractedLineItem {
  description: string;
  quantity: number | null;
  unit: string | null;
  unitRate: number | null;
  /** Line total in BDT. */
  amount: number | null;
}

export interface DocumentExtraction {
  documentType: DocumentKind;
  documentNumber: string | null;
  contractorName: string | null;
  /** Project id or code exactly as printed on the document, if any. */
  projectRef: string | null;
  /** ISO date (YYYY-MM-DD) printed on the document, if any. */
  documentDate: string | null;
  /** ISO 4217 code as printed, e.g. "BDT". */
  currency: string | null;
  lineItems: ExtractedLineItem[];
  /** Grand total in BDT as printed. */
  totalAmount: number | null;
  /** Anything the reader could not make out. */
  unreadable: string[];
}

export type DiscrepancySeverity = "high" | "medium" | "info";

export interface Discrepancy {
  id: string;
  severity: DiscrepancySeverity;
  title: string;
  detail: string;
  /** Size of the gap in BDT, where the check produces one. */
  amountBdt?: number;
}

export interface ReconciliationResult {
  /** Project the document was reconciled against, if any. */
  project: { id: string; code: string; name: string } | null;
  /** How the project was chosen. */
  matchedBy: "document" | "selection" | "none";
  ledger: {
    allocatedBdt: number;
    reportedBdt: number;
    verifiedBdt: number | null;
  } | null;
  lineItemsTotal: number | null;
  discrepancies: Discrepancy[];
}

const MAX_LINE_ITEMS = 100;
const KINDS: DocumentKind[] = ["invoice", "bill_of_quantities", "inspection_report", "other"];

/* ------------------------------------------------------------------ */
/* Cleaning model output                                               */
/* ------------------------------------------------------------------ */

function cleanText(value: unknown, max = 200): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

/** Accepts numbers and numeric strings ("1,23,00,000", "৳ 12.3"); rejects anything else. */
function cleanAmount(value: unknown): number | null {
  let number: number | null = null;
  if (typeof value === "number") number = value;
  else if (typeof value === "string") {
    const stripped = value.replace(/[৳,\s]|BDT|Tk\.?/gi, "");
    if (/^-?\d+(\.\d+)?$/.test(stripped)) number = Number(stripped);
  }
  if (number === null || !Number.isFinite(number) || number < 0 || number > 1e13) return null;
  return Math.round(number * 100) / 100;
}

function cleanDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!match) return null;
  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : `${match[1]}-${match[2]}-${match[3]}`;
}

/**
 * Turns whatever the model returned into a safe, typed extraction. Anything
 * malformed becomes null instead of being trusted. Returns null if the result
 * holds nothing usable at all.
 */
export function sanitizeExtraction(raw: unknown): DocumentExtraction | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;

  const items = Array.isArray(source.line_items) ? source.line_items : [];
  const lineItems: ExtractedLineItem[] = [];
  for (const entry of items.slice(0, MAX_LINE_ITEMS)) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const description = cleanText(item.description, 160);
    const amount = cleanAmount(item.amount);
    if (!description && amount === null) continue;
    lineItems.push({
      description: description ?? "(no description)",
      quantity: cleanAmount(item.quantity),
      unit: cleanText(item.unit, 24),
      unitRate: cleanAmount(item.unit_rate),
      amount,
    });
  }

  const kind = typeof source.document_type === "string" ? source.document_type : "other";
  const extraction: DocumentExtraction = {
    documentType: (KINDS as string[]).includes(kind) ? (kind as DocumentKind) : "other",
    documentNumber: cleanText(source.document_number, 60),
    contractorName: cleanText(source.contractor_name, 120),
    projectRef: cleanText(source.project_id, 40),
    documentDate: cleanDate(source.document_date),
    currency: cleanText(source.currency, 8)?.toUpperCase() ?? null,
    lineItems,
    totalAmount: cleanAmount(source.total_amount),
    unreadable: Array.isArray(source.unreadable)
      ? source.unreadable
          .map((entry) => cleanText(entry, 160))
          .filter((entry): entry is string => entry !== null)
          .slice(0, 10)
      : [],
  };

  const empty =
    extraction.totalAmount === null &&
    extraction.lineItems.length === 0 &&
    !extraction.contractorName &&
    !extraction.projectRef;
  return empty ? null : extraction;
}

/* ------------------------------------------------------------------ */
/* Reconciliation                                                      */
/* ------------------------------------------------------------------ */

function normalizeRef(ref: string): string {
  return ref.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Finds a project by id ("P-R01") or code ("CT-DH-R01"), ignoring spaces, dashes and case. */
export function findProjectByRef(ref: string | null): Project | undefined {
  if (!ref) return undefined;
  const wanted = normalizeRef(ref);
  if (!wanted) return undefined;
  return PROJECTS.find(
    (project) => normalizeRef(project.id) === wanted || normalizeRef(project.code) === wanted
  );
}

/** Two amounts differ meaningfully: by more than ৳1 and more than 0.5%. */
function differs(a: number, b: number): boolean {
  const gap = Math.abs(a - b);
  return gap > 1 && gap > Math.max(a, b) * 0.005;
}

const money = formatBdtCompact;

export function reconcileDocument(
  extraction: DocumentExtraction,
  selectedProjectId?: string | null
): ReconciliationResult {
  const discrepancies: Discrepancy[] = [];
  const add = (item: Discrepancy) => discrepancies.push(item);

  // --- Which project? -------------------------------------------------
  const fromDocument = findProjectByRef(extraction.projectRef);
  const selected = selectedProjectId
    ? PROJECTS.find((project) => project.id === selectedProjectId)
    : undefined;

  if (extraction.projectRef && !fromDocument) {
    add({
      id: "project-unknown",
      severity: "high",
      title: "Project reference not in the ledger",
      detail: `The document references “${extraction.projectRef}”, which matches no project in the CityTrace ledger.${
        selected ? ` Reconciled against the selected project ${selected.code} instead.` : ""
      }`,
    });
  }
  if (fromDocument && selected && fromDocument.id !== selected.id) {
    add({
      id: "project-mismatch",
      severity: "high",
      title: "Document is for a different project",
      detail: `The document references ${fromDocument.code} (${fromDocument.name}), not the selected ${selected.code}. Reconciled against ${fromDocument.code}, the project printed on the document.`,
    });
  }

  const project = fromDocument ?? selected;
  const matchedBy: ReconciliationResult["matchedBy"] = fromDocument
    ? "document"
    : selected
      ? "selection"
      : "none";

  // --- Internal arithmetic (needs no ledger) -------------------------
  const amounts = extraction.lineItems
    .map((item) => item.amount)
    .filter((amount): amount is number => amount !== null);
  const lineItemsTotal = amounts.length
    ? Math.round(amounts.reduce((sum, amount) => sum + amount, 0) * 100) / 100
    : null;

  if (lineItemsTotal !== null && extraction.totalAmount !== null && differs(lineItemsTotal, extraction.totalAmount)) {
    const gap = extraction.totalAmount - lineItemsTotal;
    add({
      id: "total-mismatch",
      severity: "high",
      title: "Line items don’t add up to the stated total",
      detail: `Line items sum to ${formatBdt(lineItemsTotal)}, but the document states a total of ${formatBdt(extraction.totalAmount)} — ${gap > 0 ? "overstated" : "understated"} by ${formatBdt(Math.abs(gap))}.`,
      amountBdt: Math.abs(gap),
    });
  }

  extraction.lineItems.forEach((item, index) => {
    if (item.quantity === null || item.unitRate === null || item.amount === null) return;
    const expected = Math.round(item.quantity * item.unitRate * 100) / 100;
    if (differs(expected, item.amount)) {
      add({
        id: `line-${index + 1}-arithmetic`,
        severity: "medium",
        title: `Line ${index + 1}: quantity × rate ≠ amount`,
        detail: `“${item.description}”: ${item.quantity}${item.unit ? ` ${item.unit}` : ""} × ${formatBdt(item.unitRate)} = ${formatBdt(expected)}, but the line shows ${formatBdt(item.amount)} (difference ${formatBdt(Math.abs(item.amount - expected))}).`,
        amountBdt: Math.abs(item.amount - expected),
      });
    }
  });

  if (extraction.currency && extraction.currency !== "BDT") {
    add({
      id: "currency",
      severity: "medium",
      title: "Amounts are not in Taka",
      detail: `The document is in ${extraction.currency}; the ledger is in BDT, so budget checks below compare unconverted figures.`,
    });
  }
  if (extraction.totalAmount === null) {
    add({
      id: "no-total",
      severity: "info",
      title: "No total found",
      detail: "No grand total could be read from the document, so budget checks were skipped.",
    });
  }

  if (!project) {
    add({
      id: "no-project",
      severity: "info",
      title: "No project to reconcile against",
      detail: "The document shows no project id or code. Select a project to compare it with the ledger.",
    });
    return { project: null, matchedBy, ledger: null, lineItemsTotal, discrepancies };
  }

  // --- Ledger checks --------------------------------------------------
  const allocated = project.allocatedBudgetBdt;
  const reported = project.reportedExpenditureBdt;
  const verified = project.verifiedExpenditureBdt ?? null;
  const total = extraction.totalAmount;

  if (total !== null) {
    if (total > allocated) {
      add({
        id: "exceeds-allocation",
        severity: "high",
        title: "Document total exceeds the project’s entire budget",
        detail: `Document shows ${money(total)}; ${project.code}’s whole allocation is ${money(allocated)} — discrepancy ${money(total - allocated)}.`,
        amountBdt: total - allocated,
      });
    } else if (reported + total > allocated) {
      add({
        id: "exceeds-headroom",
        severity: "high",
        title: "Would push spending past the allocation",
        detail: `${money(reported)} is already reported spent of ${money(allocated)} (${money(allocated - reported)} left). If this ${money(total)} is not yet included, recorded spend would reach ${money(reported + total)} — ${money(reported + total - allocated)} over budget.`,
        amountBdt: reported + total - allocated,
      });
    }

    if (verified === null && reported === 0) {
      add({
        id: "no-recorded-spend",
        severity: "info",
        title: "No spending recorded yet",
        detail: `${project.code} has no reported or verified spend in the ledger, so this is the first claim against its ${money(allocated)} allocation.`,
      });
    } else if (verified === null) {
      add({
        id: "no-verified-spend",
        severity: "medium",
        title: "Project has no independently verified spend",
        detail: `None of ${project.code}’s ${money(reported)} reported spend has been independently verified, so this document cannot be checked against verified figures.`,
      });
    } else if (reported - verified > allocated * 0.2) {
      add({
        id: "unverified-backlog",
        severity: "info",
        title: "Large unverified balance on this project",
        detail: `Only ${money(verified)} of ${money(reported)} reported spend is independently verified; ${money(reported - verified)} is still unverified.`,
        amountBdt: reported - verified,
      });
    }
  }

  if (extraction.documentDate) {
    const end = project.actualCompletionDate ?? project.plannedCompletionDate;
    if (extraction.documentDate < project.startDate) {
      add({
        id: "date-before-start",
        severity: "medium",
        title: "Dated before the project started",
        detail: `Document dated ${formatDate(extraction.documentDate)}; ${project.code} started ${formatDate(project.startDate)}.`,
      });
    } else if (extraction.documentDate > end) {
      add({
        id: "date-after-end",
        severity: project.actualCompletionDate ? "medium" : "info",
        title: project.actualCompletionDate ? "Dated after completion" : "Dated after the planned completion",
        detail: `Document dated ${formatDate(extraction.documentDate)}; ${project.code} was ${
          project.actualCompletionDate ? "completed" : "due to complete"
        } ${formatDate(end)}.`,
      });
    }
  }

  return {
    project: { id: project.id, code: project.code, name: project.name },
    matchedBy,
    ledger: { allocatedBdt: allocated, reportedBdt: reported, verifiedBdt: verified },
    lineItemsTotal,
    discrepancies,
  };
}

/* ------------------------------------------------------------------ */
/* Bundled sample                                                      */
/* ------------------------------------------------------------------ */

/** Largest accepted document: under Vercel's 4.5 MB request limit, with room for form encoding. */
export const MAX_DOCUMENT_BYTES = 4_000_000;

/** Public path of the fictional sample invoice used by the 1-click test. */
export const SAMPLE_DOCUMENT_PATH = "/samples/citytrace-sample-invoice.pdf";

/** SHA-256 of the bundled sample file; the offline fixture is used only for this exact file. */
export const SAMPLE_DOCUMENT_SHA256 =
  "d0911f0826232a52a551a101bf7d1fb7b1a5fa978179f56115ebe6d7a237e9ab";

/**
 * What the bundled sample says, transcribed in advance. Used only when no
 * Gemini key is configured (e.g. the offline laptop demo) and the uploaded
 * file is byte-for-byte the sample. Labelled as a fixture in the UI and log —
 * never presented as AI output.
 */
export const SAMPLE_EXTRACTION: DocumentExtraction = {
  documentType: "invoice",
  documentNumber: "SRB-RA-07",
  contractorName: "Shapla Road Builders Ltd. (fictional)",
  projectRef: "CT-DH-R01",
  documentDate: "2025-03-10",
  currency: "BDT",
  lineItems: [
    { description: "Bituminous wearing course, 50 mm", quantity: 6400, unit: "sq m", unitRate: 950, amount: 6_080_000 },
    { description: "Pothole patching, cold mix", quantity: 1250, unit: "sq m", unitRate: 1400, amount: 1_750_000 },
    { description: "Kerb and channel repair", quantity: 820, unit: "m", unitRate: 2100, amount: 1_972_000 },
    { description: "Thermoplastic road marking", quantity: 3600, unit: "sq m", unitRate: 380, amount: 1_368_000 },
    { description: "Traffic management and site safety", quantity: 1, unit: "lot", unitRate: 960_000, amount: 960_000 },
  ],
  totalAmount: 12_300_000,
  unreadable: [],
};

/** What POST /api/ingest-document returns on success. */
export interface DocumentAuditResponse {
  /** "gemini" when the model read the document; "fixture" for the offline sample. */
  source: "gemini" | "fixture";
  /** Model that actually read the document. */
  model: string;
  /** True when the first-choice model failed and the second one read it. */
  usedFallback?: boolean;
  /** Why the pre-transcribed sample was used instead of a model. */
  fixtureReason?: "no_key" | "model_unavailable";
  fileName: string;
  fileType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  extraction: DocumentExtraction;
  reconciliation: ReconciliationResult;
  aiCall: import("@/types/citytrace").AiCallRecord;
}
