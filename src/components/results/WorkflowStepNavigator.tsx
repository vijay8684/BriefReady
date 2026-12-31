"use client";

import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Circle,
  Clock,
} from "lucide-react";
import type {
  WorkflowStepId,
  WorkflowStepState,
} from "@/features/execution-plan/types/plan";
import { cn } from "@/lib/utils/cn";

export interface WorkflowStepDefinition {
  id: WorkflowStepId;
  number: number;
  label: string;
  shortLabel: string;
  state: WorkflowStepState;
  detail: string;
}

interface WorkflowStepNavigatorProps {
  steps: WorkflowStepDefinition[];
  activeStep: WorkflowStepId;
  onSelectStep: (id: WorkflowStepId) => void;
}

function StepIcon({ state }: { state: WorkflowStepState }) {
  switch (state) {
    case "completed":
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-confirmed" aria-hidden="true" />;
    case "needs_attention":
      return <AlertCircle className="h-3.5 w-3.5 shrink-0 text-unclear" aria-hidden="true" />;
    case "blocked":
      return <Ban className="h-3.5 w-3.5 shrink-0 text-missing" aria-hidden="true" />;
    case "in_progress":
      return <Clock className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />;
    default:
      return <Circle className="h-3.5 w-3.5 shrink-0 text-border-strong" aria-hidden="true" />;
  }
}

const STATE_LABEL: Record<WorkflowStepState, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  needs_attention: "Needs attention",
  completed: "Completed",
  blocked: "Blocked",
};

export function WorkflowStepNavigator({
  steps,
  activeStep,
  onSelectStep,
}: WorkflowStepNavigatorProps) {
  return (
    <nav
      aria-label="Project workflow steps"
      className="rounded-lg border border-border bg-surface p-2 shadow-xs"
    >
      <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
        {steps.map((step) => {
          const isActive = step.id === activeStep;
          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => onSelectStep(step.id)}
                aria-current={isActive ? "step" : undefined}
                title={`${step.label} — ${STATE_LABEL[step.state]}: ${step.detail}`}
                className={cn(
                  "flex w-full cursor-pointer flex-col items-start rounded-md border px-2.5 py-2 text-left transition-colors",
                  isActive
                    ? "border-primary bg-primary-soft/60 text-foreground"
                    : "border-transparent bg-transparent text-muted-foreground hover:border-border hover:bg-surface-subtle hover:text-foreground"
                )}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Step {step.number}
                  </span>
                  <StepIcon state={step.state} />
                </div>
                <span
                  className={cn(
                    "mt-0.5 truncate w-full text-xs font-medium",
                    isActive ? "text-primary" : "text-foreground"
                  )}
                >
                  {step.shortLabel}
                </span>
                <span className="mt-0.5 truncate w-full text-[10px] text-muted-foreground">
                  {step.detail}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
