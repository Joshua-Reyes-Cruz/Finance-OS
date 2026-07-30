import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(
  value: number,
  options: Intl.NumberFormatOptions = {},
) {
  const maximumFractionDigits =
    options.maximumFractionDigits ??
    options.minimumFractionDigits ??
    0;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits,
    ...options,
  }).format(value);
}

export function formatSignedCurrency(value: number) {
  return `${value > 0 ? "+" : ""}${formatCurrency(value, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
