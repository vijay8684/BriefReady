import React from "react";
import type { BriefAnalysisResult } from "@/types";

export function buildPdfFilename(projectTitle: string): string {
  const slug = projectTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${slug || "project"}-briefready.pdf`;
}

/**
 * Generates a PDF blob from the latest edited BriefAnalysisResult state
 * using @react-pdf/renderer (dynamically imported to keep initial bundle lean).
 */
export async function generateBriefPdfBlob(
  analysis: BriefAnalysisResult
): Promise<Blob> {
  const [{ pdf }, { BriefPdfDocument }] = await Promise.all([
    import("@react-pdf/renderer"),
    import("@/lib/pdf/BriefPdfDocument"),
  ]);
  const doc = React.createElement(BriefPdfDocument, { analysis });
  // React-PDF's pdf() accepts a ReactElement whose root is <Document>.
  return await pdf(doc as Parameters<typeof pdf>[0]).toBlob();
}

export async function downloadBriefPdf(
  analysis: BriefAnalysisResult
): Promise<void> {
  const blob = await generateBriefPdfBlob(analysis);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = buildPdfFilename(analysis.projectTitle);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
