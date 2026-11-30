import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// 沿用 shadcn/ui 的组合式按钮结构，视觉样式由站点主题统一管理。
const buttonVariants = cva("button", {
  variants: {
    variant: {
      default: "button-default",
      outline: "button-outline",
      ghost: "button-ghost",
    },
    size: {
      default: "button-size-default",
      icon: "button-size-icon",
      sm: "button-size-sm",
    },
  },
  defaultVariants: { variant: "default", size: "default" },
});

/** 支持链接复用按钮外观，避免交互元素嵌套。 */
export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}
