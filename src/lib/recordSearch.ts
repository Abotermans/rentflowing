function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export function matchesRecord(query: string, ...fields: (string | null | undefined)[]) {
  if (!query) return true;
  const text = normalize(fields.join(" "));
  return normalize(query).split(/\s+/).every(word => text.includes(word));
}

export interface SearchRecord {
  href: string;
  label: string;
  context?: string;
  keywords?: string;
}

export function searchRecords(records: SearchRecord[], query: string) {
  const term = normalize(query);
  if (!term) return records.slice(0, 3);
  const hits = records.filter(record => matchesRecord(term, record.label, record.context, record.keywords));
  const score = ({ label }: SearchRecord) => {
    const name = normalize(label);
    return name === term ? 0 : name.startsWith(term) ? 1 : 2;
  };
  return hits.sort((a, b) => score(a) - score(b)).slice(0, 20);
}
