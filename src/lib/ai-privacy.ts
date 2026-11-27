import { SEEDED_PUBLIC_USERS } from "./auth-store";
import type { Evidence, Issue, UserRole } from "@/types/citytrace";

/**
 * Keeps account holders' names out of everything sent to the AI model.
 *
 * Names reach the records in several ways: uploads store "Name (role)" as the
 * evidence `source`, and the system writes notes such as "Filed by Name through
 * the CityTrace civic register." Before any record goes into a prompt, every
 * known account name is replaced with the person's role ("a citizen",
 * "an official"), and account-linked sources become role labels.
 *
 * Known names = the seeded demo accounts plus every person referenced in the
 * issues and evidence (reporters, uploaders, verifiers, voters, history actors).
 * Free text a person types about someone else cannot be detected this way and
 * is sent as written.
 */

const ROLE_SOURCES: Record<UserRole, string> = {
  citizen: "Citizen upload",
  official: "Department official upload",
  verifier: "Civic verifier upload",
};

const ROLE_NOUNS: Record<UserRole, string> = {
  citizen: "a citizen",
  official: "an official",
  verifier: "a civic verifier",
};

const ROLES = new Set<string>(["citizen", "official", "verifier"]);

function isRole(value: unknown): value is UserRole {
  return typeof value === "string" && ROLES.has(value);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface PeopleRedactor {
  /** Replaces every known account name in `text` with that person's role. */
  text(value: string): string;
  text(value: string | undefined): string | undefined;
  /** Evidence source safe to send: role label for uploads, institution otherwise. */
  source(item: Pick<Evidence, "source" | "uploadedBy">): string;
}

/** Collects every person referenced anywhere inside the given records. */
function collectPeople(records: unknown[]): Map<string, UserRole | undefined> {
  const people = new Map<string, UserRole | undefined>();
  const add = (name: unknown, role: unknown) => {
    if (typeof name !== "string") return;
    const trimmed = name.trim();
    // Skip very short strings so redaction can't mangle ordinary words.
    if (trimmed.length < 3) return;
    const known = people.get(trimmed);
    people.set(trimmed, isRole(role) ? role : known);
  };

  for (const user of SEEDED_PUBLIC_USERS) add(user.name, user.role);

  const seen = new Set<object>();
  const walk = (value: unknown) => {
    if (!value || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    const record = value as Record<string, unknown>;
    // UserRef / PublicUser shape: { name, role, ... }
    if (typeof record.name === "string" && isRole(record.role)) add(record.name, record.role);
    if (typeof record.actorName === "string") add(record.actorName, record.actorRole);
    if (typeof record.userName === "string") add(record.userName, record.userRole ?? record.role);
    for (const child of Object.values(record)) walk(child);
  };
  for (const record of records) walk(record);
  return people;
}

/** Builds a redactor for one prompt from the issues and evidence it will contain. */
export function createPeopleRedactor(issues: Issue[], evidence: Evidence[]): PeopleRedactor {
  const people = collectPeople([issues, evidence]);
  // Longest names first, so "Farhana Rahman Khan" is replaced before "Farhana Rahman".
  const names = [...people.keys()].sort((a, b) => b.length - a.length);
  const pattern = names.length
    ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}])`, "giu")
    : null;
  const lookup = new Map([...people].map(([name, role]) => [name.toLowerCase(), role]));

  function text(value: string): string;
  function text(value: string | undefined): string | undefined;
  function text(value: string | undefined): string | undefined {
    if (!value || !pattern) return value;
    return value.replace(pattern, (match) => {
      const role = lookup.get(match.toLowerCase());
      return role ? ROLE_NOUNS[role] : "a CityTrace user";
    });
  }

  return {
    text,
    source(item) {
      const name = item.uploadedBy?.name?.trim();
      // Every evidence record carries an uploader account (seed records are
      // assigned demo accounts), but only uploads made through an account put
      // a name into `source`. Those become a role label; institutions stay.
      if (item.uploadedBy && name && item.source.toLowerCase().includes(name.toLowerCase())) {
        return ROLE_SOURCES[item.uploadedBy.role] ?? "Account upload";
      }
      return text(item.source);
    },
  };
}
