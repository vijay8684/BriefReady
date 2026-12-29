import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils/cn";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs font-medium leading-4 whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "border-border bg-surface-subtle text-foreground",
        confirmed: "border-confirmed-border bg-confirmed-bg text-confirmed-text",
        unclear: "border-unclear-border bg-unclear-bg text-unclear-text",
        missing: "border-missing-border bg-missing-bg text-missing-text",
        accent: "border-indigo-200 bg-primary-soft text-primary",
        outline: "border-border bg-surface text-muted-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { badgeVariants };
