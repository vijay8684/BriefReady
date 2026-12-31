import React from "react";
import type {
  BriefAnalysisResult,
  OwnerShareStatus,
  ProjectEstimate,
} from "@/types";

export function buildPdfFilename(projectTitle: string): string {
  const slug = projectTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${slug || "project"}-briefready.pdf`;
}

/**
 * Generates a PDF blob from the latest edited BriefAnalysisResult, optional
 * edited ProjectEstimate, and optional client clarification responses.
 */
export async function generateBriefPdfBlob(
  analysis: BriefAnalysisResult,
  extras?: {
    estimate?: ProjectEstimate | null;
    shareStatus?: OwnerShareStatus | null;
  }
): Promise<Blob> {
  const [{ pdf }, { BriefPdfDocument }] = await Promise.all([
    import("@react-pdf/renderer"),
    import("@/lib/pdf/BriefPdfDocument"),
  ]);
  const doc = React.createElement(BriefPdfDocument, {
    analysis,
    estimate: extras?.estimate ?? null,
    shareStatus: extras?.shareStatus ?? null,
  });
  return await pdf(doc as Parameters<typeof pdf>[0]).toBlob();
}

export async function downloadBriefPdf(
  analysis: BriefAnalysisResult,
  extras?: {
    estimate?: ProjectEstimate | null;
    shareStatus?: OwnerShareStatus | null;
  }
): Promise<void> {
  const blob = await generateBriefPdfBlob(analysis, extras);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = buildPdfFilename(analysis.projectTitle);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
