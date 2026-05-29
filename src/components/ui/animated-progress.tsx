import * as React from "react";
import confetti from "canvas-confetti";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

interface AnimatedProgressProps {
  value: number;
  className?: string;
  /** Trigger confetti + green flash when value reaches 100. */
  celebrateAt100?: boolean;
}

/**
 * Wraps shadcn <Progress /> with a smooth width transition and
 * fires a confetti burst the first time it hits 100%.
 */
export function AnimatedProgress({
  value,
  className,
  celebrateAt100 = true,
}: AnimatedProgressProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const wasComplete = React.useRef(value >= 100);
  const [flash, setFlash] = React.useState(false);

  React.useEffect(() => {
    if (!celebrateAt100) return;
    if (value >= 100 && !wasComplete.current) {
      wasComplete.current = true;
      setFlash(true);
      const t = setTimeout(() => setFlash(false), 900);

      // Confetti origin: center of the progress bar if possible.
      const rect = ref.current?.getBoundingClientRect();
      const origin = rect
        ? {
            x: (rect.left + rect.width / 2) / window.innerWidth,
            y: (rect.top + rect.height / 2) / window.innerHeight,
          }
        : { x: 0.5, y: 0.6 };
      confetti({
        particleCount: 80,
        spread: 70,
        startVelocity: 35,
        origin,
        scalar: 0.9,
      });
      return () => clearTimeout(t);
    }
    if (value < 100) wasComplete.current = false;
  }, [value, celebrateAt100]);

  return (
    <div
      ref={ref}
      className={cn(
        "progress-smooth rounded-full",
        flash && "progress-flash",
        className,
      )}
    >
      <Progress
        value={value}
        className={cn(
          value >= 100 && "[&>div]:!bg-green-500",
        )}
      />
    </div>
  );
}
