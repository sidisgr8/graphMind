import type { StoredPaper } from "@/types/api";

function getAuthorsList(paper: StoredPaper): string[] {
  return (paper.authors || [])
    .slice()
    .sort((a, b) => a.author_order - b.author_order)
    .map((a) => a.author_name.trim())
    .filter(Boolean);
}

function lastFirstInitials(fullName: string): string {
  const parts = fullName.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName;
  const last = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((p) => `${p[0].toUpperCase()}.`)
    .join(" ");
  return `${last}, ${initials}`;
}

function initialsLast(fullName: string): string {
  const parts = fullName.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName;
  const last = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((p) => `${p[0].toUpperCase()}.`)
    .join(" ");
  return `${initials} ${last}`;
}

export function formatAPA(paper: StoredPaper): string {
  const authors = getAuthorsList(paper).map(lastFirstInitials);
  let authorStr = "";
  if (authors.length === 1) authorStr = authors[0];
  else if (authors.length === 2) authorStr = `${authors[0]}, & ${authors[1]}`;
  else if (authors.length > 2) {
    const shown = authors.slice(0, 6);
    authorStr = `${shown.slice(0, -1).join(", ")}, & ${shown[shown.length - 1]}`;
    if (authors.length > 6) authorStr = `${authors.slice(0, 6).join(", ")}, et al.`;
  }
  const year = paper.publication_year ? `(${paper.publication_year}).` : "(n.d.).";
  const venue = paper.venue ? ` ${paper.venue}.` : "";
  const idPart = paper.doi
    ? ` https://doi.org/${paper.doi}`
    : paper.external_url
      ? ` ${paper.external_url}`
      : "";
  return `${authorStr ? authorStr + " " : ""}${year} ${paper.title}.${venue}${idPart}`.trim();
}

export function formatIEEE(paper: StoredPaper): string {
  const authors = getAuthorsList(paper).map(initialsLast);
  let authorStr = "";
  if (authors.length === 1) authorStr = authors[0];
  else if (authors.length === 2) authorStr = `${authors[0]} and ${authors[1]}`;
  else if (authors.length > 2 && authors.length <= 6) {
    authorStr = `${authors.slice(0, -1).join(", ")}, and ${authors[authors.length - 1]}`;
  } else if (authors.length > 6) {
    authorStr = `${authors[0]} et al.`;
  }
  const venue = paper.venue ? `, ${paper.venue}` : "";
  const year = paper.publication_year ? `, ${paper.publication_year}` : "";
  const doi = paper.doi ? `, doi: ${paper.doi}` : "";
  return `${authorStr ? authorStr + ", " : ""}"${paper.title}"${venue}${year}${doi}.`.trim();
}

export function formatBibTeX(paper: StoredPaper): string {
  const authors = getAuthorsList(paper);
  const firstLast = (authors[0] || "paper").split(/\s+/).pop() || "paper";
  const cleanKey = firstLast.toLowerCase().replace(/[^a-z0-9]/g, "") || "paper";
  const yearStr = paper.publication_year ? String(paper.publication_year) : "nd";
  const titleWord =
    paper.title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .find((w) => w.length > 3) || "work";
  const citeKey = `${cleanKey}${yearStr}${titleWord}`;
  const lines = [
    `@article{${citeKey},`,
    `  title = {${paper.title}},`,
    ...(authors.length ? [`  author = {${authors.join(" and ")}},`] : []),
    ...(paper.publication_year ? [`  year = {${paper.publication_year}},`] : []),
    ...(paper.venue ? [`  journal = {${paper.venue}},`] : []),
    ...(paper.doi ? [`  doi = {${paper.doi}},`] : []),
    ...(paper.external_url ? [`  url = {${paper.external_url}},`] : []),
    `}`,
  ];
  return lines.join("\n");
}

export function downloadBibTeX(paper: StoredPaper): void {
  const blob = new Blob([formatBibTeX(paper)], { type: "application/x-bibtex;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const slug = paper.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  a.href = url;
  a.download = `${slug || "paper"}.bib`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
