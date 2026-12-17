import { cn } from "@/app/src/lib/utils"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-[#ebe6da]", className)}
      {...props}
    />
  )
}

export { Skeleton }
