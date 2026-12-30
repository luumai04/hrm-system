import * as React from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"

import { cn } from "@/lib/utils"

const Tabs = TabsPrimitive.Root

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      "flex h-10 max-md:h-11 w-full items-end justify-start gap-1 overflow-x-auto overflow-y-hidden border-b text-muted-foreground",
      // Chỉ có một tab thì thanh tab không giúp gì.
      "has-[>:only-child]:hidden",
      className
    )}
    {...props}
  />
))
TabsList.displayName = TabsPrimitive.List.displayName

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, onMouseDown, onKeyDown, onBlur, ...props }, ref) => (
  // Radix tự gọi focus() khi nhấn chuột nên trình duyệt vẽ viền như đang dùng bàn phím: đánh dấu để chỉ hiện viền khi dùng bàn phím.
  <TabsPrimitive.Trigger
    ref={ref}
    onMouseDown={(event) => { event.currentTarget.dataset.mouse = ""; onMouseDown?.(event) }}
    onKeyDown={(event) => { delete event.currentTarget.dataset.mouse; onKeyDown?.(event) }}
    onBlur={(event) => { delete event.currentTarget.dataset.mouse; onBlur?.(event) }}
    className={cn(
      "-mb-px inline-flex h-10 max-md:h-11 cursor-pointer items-center justify-center whitespace-nowrap border-b-2 border-transparent px-3 text-sm font-medium transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[mouse]:focus-visible:ring-0 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:border-primary data-[state=active]:text-primary",
      className
    )}
    {...props}
  />
))
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-4 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className
    )}
    {...props}
  />
))
TabsContent.displayName = TabsPrimitive.Content.displayName

export { Tabs, TabsList, TabsTrigger, TabsContent }
