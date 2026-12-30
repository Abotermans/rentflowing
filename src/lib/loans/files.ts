import { leaseDocumentMimeType } from "../leaseDocuments";

export const categories = ["contract", "schedule", "statement", "insurance", "other"] as const;
export type Category = (typeof categories)[number];

export function loanFile(file: File, category: Category) {
  const type = leaseDocumentMimeType(file.name, file.type);
  if (!file.size || file.size > 20971520 || !type) throw Error("invalidFile");
  const dot = file.name.lastIndexOf(".");
  const base =
    file.name
      .slice(0, dot)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .slice(0, 120) || "document";
  const name = base + file.name.slice(dot).toLowerCase();
  return { type, key: crypto.randomUUID() + "_" + category + "_" + name };
}

export function readKey(key: string) {
  const [, tag, ...rest] = key.split("_");
  const category = categories.find((c) => c === tag) ?? "other";
  return { category, filename: rest.join("_") };
}
