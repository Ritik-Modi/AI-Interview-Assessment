import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/app/src/lib/utils"
import { Slot } from "radix-ui"

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
        secondary:
          "bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90",
        destructive:
          "bg-destructive text-white focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40 [a&]:hover:bg-destructive/90",
        outline:
          "border-border text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
        ghost: "[a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
        link: "text-primary underline-offset-4 [a&]:hover:underline",
        // Paper Lab: one tint per skill area / status
        yellow: "border-[#f5d76e] bg-brand-yellow-soft text-[#7a5b00]",
        pink: "border-[#f9b4dc] bg-brand-pink-soft text-[#9d174d]",
        blue: "border-[#b9c7ff] bg-brand-blue-soft text-[#2f45b5]",
        violet: "border-[#d3c0ff] bg-brand-violet-soft text-[#5b21b6]",
        lime: "border-[#cdeb94] bg-brand-lime-soft text-[#3f6212]",
        orange: "border-[#ffc9a3] bg-brand-orange-soft text-[#9a3412]",
        teal: "border-[#9be3da] bg-brand-teal-soft text-[#0f766e]",
        // Rotated "NEW" sticker
        sticker: "rotate-[-3deg] rounded-md border-2 border-ink bg-brand-pink px-1.5 text-[11px] font-bold text-ink shadow-pop-sm",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
