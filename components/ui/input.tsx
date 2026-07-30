import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "h-10 w-full rounded-lg border bg-white px-3 text-sm text-[#10233f] placeholder:text-[#8d98a5] focus:border-[#168467] focus:outline-none focus:ring-2 focus:ring-[#168467]/15",
        className,
      )}
      {...props}
    />
  );
}
