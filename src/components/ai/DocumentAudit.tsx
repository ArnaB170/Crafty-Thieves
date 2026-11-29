"use client";

import { useRef, useState, type DragEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FileUp,
  Info,
  Loader2,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { Badge } from "@/components/ui/Badge";
import { PROJECTS } from "@/data";
import {
  MAX_DOCUMENT_BYTES,
  SAMPLE_DOCUMENT_PATH,
  type Discrepancy,
  type DocumentAuditResponse,
} from "@/lib/document-audit";
import { compressImageFile, ImageCompressionError } from "@/utils/compressImage";
import { formatBdt, formatBdtCompact, formatDate } from "@/utils/formatters";

/**
 * Document Audit card: upload an invoice, bill of quantities or inspection
 * report (PDF or photo), see what was read from it and every discrepancy with
 * the project ledger. Reading is done by Gemini; every check is a fixed rule.
 */

const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif";
const DOCUMENT_LABELS: Record<DocumentAuditResponse["extraction"]["documentType"], string> = {
  invoice: "Invoice",
  bill_of_quantities: "Bill of quantities",
  inspection_report: "Inspection report",
  other: "Document",
};
const SEVERITY_ORDER: Record<Discrepancy["severity"], number> = { high: 0, medium: 1, info: 2 };

type Status =
  | { kind: "idle" }
  | { kind: "working"; step: "preparing" | "reading"; fileName: string }
  | { kind: "error"; message: string }
  | { kind: "done"; result: DocumentAuditResponse };

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",", 2);
  const mime = /data:([^;]+)/.exec(header)?.[1] ?? "image/jpeg";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mime });
}

function amount(value: number | null): string {
  return value === null ? "—" : formatBdt(value);
}

function DiscrepancyAlert({ item }: { item: Discrepancy }) {
  const style =
    item.severity === "high"
      ? { box: "border-[#FF3B30]/25 bg-[#FF3B30]/[0.06]", icon: <XCircle className="h-4 w-4 text-[#FF3B30]" />, label: "text-[#C9241B]" }
      : item.severity === "medium"
        ? { box: "border-[#FF9500]/30 bg-[#FF9500]/[0.07]", icon: <AlertTriangle className="h-4 w-4 text-[#FF9500]" />, label: "text-[#B25000]" }
        : { box: "border-black/[0.06] bg-[#F5F5F7]", icon: <Info className="h-4 w-4 text-[#86868B]" />, label: "text-[#48484A]" };
  return (
    <li className={`flex items-start gap-2.5 rounded-[14px] border p-3 ${style.box}`}>
      <span className="mt-0.5 shrink-0">{style.icon}</span>
      <div className="min-w-0">
        <p className={`text-[13px] font-semibold ${style.label}`}>{item.title}</p>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#1D1D1F]">{item.detail}</p>
      </div>
    </li>
  );
}

function Result({ result }: { result: DocumentAuditResponse }) {
  const { extraction, reconciliation } = result;
  const discrepancies = [...reconciliation.discrepancies].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
  );
  const problems = discrepancies.filter((item) => item.severity !== "info");
  const flaggedLines = new Set(
    discrepancies
      .map((item) => /^line-(\d+)-arithmetic$/.exec(item.id)?.[1])
      .filter((value): value is string => Boolean(value))
      .map(Number)
  );
  const totalMismatch = discrepancies.some((item) => item.id === "total-mismatch");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={result.source === "gemini" ? "info" : "neutral"}>
          {result.source === "gemini"
            ? `Read by ${result.model}${result.usedFallback ? " (backup model)" : ""}`
            : result.fixtureReason === "model_unavailable"
              ? "Pre-transcribed sample · AI model didn’t respond in time"
              : "Pre-extracted sample · no AI model configured"}
        </Badge>
        <span className="text-[12px] text-[#6E6E73]">
          {result.fileName} · checked in {result.aiCall.latencyMs.toLocaleString()} ms
        </span>
      </div>

      {problems.length ? (
        <div className="rounded-[14px] bg-[#FF3B30]/[0.06] px-4 py-3">
          <p className="text-[14px] font-semibold text-[#C9241B]">
            {problems.length} discrepanc{problems.length === 1 ? "y" : "ies"} found
          </p>
          <p className="text-[12.5px] text-[#6E6E73]">
            Each is a record inconsistency to verify — not a finding of wrongdoing.
          </p>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-[14px] bg-[#34C759]/[0.08] px-4 py-3">
          <CheckCircle2 className="h-4 w-4 text-[#34C759]" />
          <p className="text-[13.5px] font-semibold text-[#1A7F37]">
            No discrepancies with the ledger
          </p>
        </div>
      )}

      {discrepancies.length ? (
        <ul className="flex flex-col gap-2">
          {discrepancies.map((item) => (
            <DiscrepancyAlert key={item.id} item={item} />
          ))}
        </ul>
      ) : null}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-[14px] bg-[#F5F5F7] p-3.5 text-[12.5px] sm:grid-cols-3">
        {[
          ["Document", DOCUMENT_LABELS[extraction.documentType] + (extraction.documentNumber ? ` ${extraction.documentNumber}` : "")],
          ["Contractor", extraction.contractorName ?? "Not shown"],
          ["Dated", extraction.documentDate ? formatDate(extraction.documentDate) : "Not shown"],
          ["Project on document", extraction.projectRef ?? "Not shown"],
          [
            "Reconciled against",
            reconciliation.project
              ? `${reconciliation.project.code}${reconciliation.matchedBy === "selection" ? " (your selection)" : ""}`
              : "No project",
          ],
          ["Currency", extraction.currency ?? "Not shown"],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[11px] uppercase tracking-wide text-[#86868B]">{label}</dt>
            <dd className="truncate font-medium text-[#1D1D1F]" title={value}>{value}</dd>
          </div>
        ))}
      </dl>

      {extraction.lineItems.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-[12.5px]">
            <caption className="sr-only">Line items read from the document</caption>
            <thead>
              <tr className="border-b border-black/[0.08] text-[11px] uppercase tracking-wide text-[#86868B]">
                <th className="py-2 pr-2 font-medium">#</th>
                <th className="py-2 pr-3 font-medium">Description</th>
                <th className="py-2 pr-3 text-right font-medium">Qty</th>
                <th className="py-2 pr-3 font-medium">Unit</th>
                <th className="py-2 pr-3 text-right font-medium">Rate</th>
                <th className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              {extraction.lineItems.map((item, index) => {
                const flagged = flaggedLines.has(index + 1);
                return (
                  <tr
                    key={index}
                    className={`border-b border-black/[0.04] ${flagged ? "bg-[#FF9500]/[0.08]" : ""}`}
                  >
                    <td className="py-2 pr-2 tabular-nums text-[#86868B]">{index + 1}</td>
                    <td className="py-2 pr-3 text-[#1D1D1F]">
                      {item.description}
                      {flagged ? (
                        <span className="ml-1.5 text-[11px] font-semibold text-[#B25000]">qty × rate ≠ amount</span>
                      ) : null}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{item.quantity?.toLocaleString("en-IN") ?? "—"}</td>
                    <td className="py-2 pr-3 text-[#48484A]">{item.unit ?? "—"}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{amount(item.unitRate)}</td>
                    <td className="py-2 text-right tabular-nums font-medium">{amount(item.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5} className="pt-2.5 pr-3 text-right text-[12px] text-[#6E6E73]">Line items add up to</td>
                <td className="pt-2.5 text-right tabular-nums">{amount(reconciliation.lineItemsTotal)}</td>
              </tr>
              <tr>
                <td colSpan={5} className="pt-1 pr-3 text-right text-[12px] font-semibold text-[#1D1D1F]">Total stated on document</td>
                <td className={`pt-1 text-right tabular-nums font-semibold ${totalMismatch ? "text-[#C9241B]" : "text-[#1D1D1F]"}`}>
                  {amount(extraction.totalAmount)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <p className="text-[12.5px] text-[#6E6E73]">No line items could be read from this document.</p>
      )}

      {reconciliation.ledger && reconciliation.project ? (
        <p className="text-[12px] text-[#6E6E73]">
          Ledger for {reconciliation.project.code}: allocated {formatBdtCompact(reconciliation.ledger.allocatedBdt)} ·
          reported spent {formatBdtCompact(reconciliation.ledger.reportedBdt)} · verified{" "}
          {reconciliation.ledger.verifiedBdt === null ? "none" : formatBdtCompact(reconciliation.ledger.verifiedBdt)}
        </p>
      ) : null}

      {extraction.unreadable.length ? (
        <p className="text-[12px] text-[#6E6E73]">
          Couldn’t read: {extraction.unreadable.join("; ")}
        </p>
      ) : null}
    </div>
  );
}

export default function DocumentAudit({ defaultProjectId }: { defaultProjectId: string }) {
  const [projectId, setProjectId] = useState(defaultProjectId);
  // Follow the workbench's selected project (React's "adjust state on prop change" pattern).
  const [followedDefault, setFollowedDefault] = useState(defaultProjectId);
  if (defaultProjectId !== followedDefault) {
    setFollowedDefault(defaultProjectId);
    setProjectId(defaultProjectId);
  }
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  // Only the newest request may update the card.
  const requestRef = useRef(0);
  const busy = status.kind === "working";

  const submit = async (file: File) => {
    const request = ++requestRef.current;
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);

    let body: Blob = file;
    if (!isPdf) {
      // Photos are re-encoded (legible at 2400 px; GPS and other metadata removed).
      setStatus({ kind: "working", step: "preparing", fileName: file.name });
      try {
        body = dataUrlToBlob(
          await compressImageFile(file, { maxEdge: 2400, targetBytes: MAX_DOCUMENT_BYTES - 200_000 })
        );
      } catch (caught) {
        if (request !== requestRef.current) return;
        setStatus({
          kind: "error",
          message:
            caught instanceof ImageCompressionError
              ? caught.message
              : "This image couldn’t be prepared. Try a PDF or another photo.",
        });
        return;
      }
    } else if (file.size > MAX_DOCUMENT_BYTES) {
      setStatus({ kind: "error", message: "That PDF is larger than 4 MB. Upload a smaller file or a photo of the page." });
      return;
    }

    if (request !== requestRef.current) return;
    setStatus({ kind: "working", step: "reading", fileName: file.name });
    const form = new FormData();
    form.append("file", body, isPdf ? file.name : file.name.replace(/\.[^.]+$/, "") + ".jpg");
    form.append("projectId", projectId);

    try {
      const response = await fetch("/api/ingest-document", { method: "POST", body: form });
      const payload = (await response.json().catch(() => ({}))) as Partial<DocumentAuditResponse> & { error?: string };
      if (request !== requestRef.current) return;
      if (!response.ok || !payload.extraction || !payload.reconciliation) {
        setStatus({ kind: "error", message: payload.error ?? `The document couldn’t be checked (HTTP ${response.status}).` });
        return;
      }
      setStatus({ kind: "done", result: payload as DocumentAuditResponse });
    } catch {
      if (request !== requestRef.current) return;
      setStatus({ kind: "error", message: "Network error while sending the document. Check your connection and try again." });
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const runSample = async () => {
    try {
      const response = await fetch(SAMPLE_DOCUMENT_PATH);
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      await submit(new File([blob], "citytrace-sample-invoice.pdf", { type: "application/pdf" }));
    } catch {
      setStatus({ kind: "error", message: "The sample document couldn’t be loaded." });
    }
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file && !busy) void submit(file);
  };

  return (
    <Panel className="flex flex-col gap-4 p-5">
      <PanelHeader
        title="Document Audit"
        description="Upload an invoice, bill of quantities or inspection report. AI reads it; fixed rules check every figure against the project ledger."
        icon={<FileText className="h-4 w-4" />}
      />

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-[12px] text-[#6E6E73]">
          Reconcile against
          <select
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            disabled={busy}
            className="rounded-[12px] border border-black/[0.1] bg-white px-3 py-2 text-[13px] text-[#1D1D1F]"
          >
            {PROJECTS.map((project) => (
              <option key={project.id} value={project.id}>
                {project.code} · {project.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => void runSample()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#007AFF] px-4 py-2 text-[12.5px] font-semibold text-white transition-all hover:bg-[#0066D6] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5" /> Try a sample with discrepancies
        </button>
      </div>
      <p className="-mt-2 text-[11.5px] text-[#86868B]">
        Used only when the document shows no project — a project printed on the document always wins.{" "}
        <a href={SAMPLE_DOCUMENT_PATH} target="_blank" rel="noreferrer" className="text-[#007AFF] hover:underline">
          View the fictional sample
        </a>
      </p>

      <label
        onDragOver={(event) => {
          event.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex flex-col items-center justify-center gap-1.5 rounded-[16px] border border-dashed px-4 py-7 text-center transition-colors ${
          busy ? "cursor-wait opacity-70" : "cursor-pointer"
        } ${
          dragging
            ? "border-[#007AFF] bg-[#007AFF]/[0.06]"
            : "border-black/[0.14] bg-[#F5F5F7]/70 hover:border-[#007AFF]/50"
        }`}
      >
        {status.kind === "working" ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin text-[#007AFF]" />
            <span className="text-[13px] font-medium text-[#1D1D1F]">
              {status.step === "preparing" ? "Preparing image…" : "Reading the document and checking the ledger…"}
            </span>
            <span className="text-[12px] text-[#6E6E73]">{status.fileName}</span>
          </>
        ) : (
          <>
            <FileUp className="h-5 w-5 text-[#007AFF]" />
            <span className="text-[13px] font-medium text-[#1D1D1F]">
              Drop a PDF or photo here, or click to choose
            </span>
            <span className="text-[12px] text-[#6E6E73]">PDF up to 4 MB, or any photo of the page</span>
          </>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          disabled={busy}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void submit(file);
          }}
        />
      </label>

      {status.kind === "error" ? (
        <p role="alert" className="rounded-[14px] bg-[#FF3B30]/[0.06] px-4 py-3 text-[13px] text-[#C9241B]">
          {status.message}
        </p>
      ) : null}
      {status.kind === "done" ? <Result result={status.result} /> : null}

      <p className="text-[11.5px] leading-relaxed text-[#86868B]">
        Your document is sent to Gemini to be read and is not stored by CityTrace. Only a log entry
        (model, timing, token counts — no content) is kept. Photos are re-encoded first, removing
        GPS location and other hidden metadata.
      </p>
    </Panel>
  );
}
