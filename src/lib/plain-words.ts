/** Small helpers for writing numbers and lists the way people say them. */

/** `plural(1, "report")` is "1 report"; `plural(2, "person has", "people have")` is "2 people have". */
export function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "a", "a and b", "a, b and c": a short list written the way people say it. */
export function listInWords(items: string[], and: string = "and"): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} ${and} ${items[items.length - 1]}`;
}
