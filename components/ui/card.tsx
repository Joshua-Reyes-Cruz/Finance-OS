import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border bg-white shadow-[0_2px_8px_rgba(16,35,63,0.04)]",
        className,
      )}
      {...props}
    />
  );
}
