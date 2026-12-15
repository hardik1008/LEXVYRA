import clsx, { type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Compose class names; later Tailwind utilities override conflicting earlier ones (e.g. w-full → w-40). */
export const cn = (...v: ClassValue[]) => twMerge(clsx(v));
