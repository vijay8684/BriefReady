/**
 * Manual AI integration smoke test for BriefReady.
 *
 * Usage (requires GEMINI_API_KEY in your local environment; never commit keys):
 *   node scripts/smoke-test-gemini.mjs
 *
 * Optionally point at a running server:
 *   BRIEFREADY_BASE_URL=http://127.0.0.1:3000 node scripts/smoke-test-gemini.mjs
 */

const baseUrl = process.env.BRIEFREADY_BASE_URL ?? "http://127.0.0.1:3000";

async function main() {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    console.log(
      "SKIPPED: GEMINI_API_KEY is not set in this environment. Set it locally before running this manual smoke test."
    );
    process.exit(0);
  }

  const healthRes = await fetch(`${baseUrl}/api/health`);
  const health = await healthRes.json();
  console.log("Health:", JSON.stringify(health, null, 2));

  if (!health?.data?.geminiConfigured) {
    console.error("Server does not report geminiConfigured=true.");
    process.exit(1);
  }

  const requestText = [
    "We need a booking website for BrightSmile Dental Clinic.",
    "Include Home, Services, Our Dentists, and Contact pages.",
    "Patients must be able to book appointments online and receive confirmation emails.",
    "Do not integrate Stripe payments in phase one.",
    "Maybe add a patient portal later.",
    "Target launch June 15. Actually early July is fine if our new dentist starts then.",
  ].join(" ");

  const analyzeRes = await fetch(`${baseUrl}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requestText }),
  });

  const payload = await analyzeRes.json();
  if (!analyzeRes.ok || !payload.ok) {
    console.error(`Analyze failed (${analyzeRes.status}):`, JSON.stringify(payload, null, 2));
    process.exit(1);
  }

  const d = payload.data;
  console.log(
    "Analyze summary:",
    JSON.stringify(
      {
        projectTitle: d.projectTitle,
        modelUsed: d.modelUsed,
        confirmedCount: d.confirmedRequirements.length,
        unclearCount: d.unclearRequirements.length,
        missingCount: d.missingDecisions.length,
        contradictionsCount: d.contradictions.length,
        deliverablesCount: d.deliverables.length,
        questionsCount: d.clientQuestions.length,
        metadata: d.metadata,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("Smoke test error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
