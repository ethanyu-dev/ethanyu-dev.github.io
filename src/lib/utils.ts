import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** 合并组件样式，保留 shadcn 组件的可组合接口。 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
