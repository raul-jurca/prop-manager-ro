import type { TenantBranding } from "@/types/tenant-branding.types";
import { cn } from "@/lib/utils";

type Size = "sm" | "md" | "lg";

const SIZE_PX: Record<Size, number> = { sm: 32, md: 48, lg: 64 };
const TEXT_CLS: Record<Size, string> = {
  sm: "text-xs",
  md: "text-base",
  lg: "text-xl",
};

interface Props {
  branding: TenantBranding;
  size?: Size;
  showName?: boolean;
  className?: string;
}

export function LogoBrand({
  branding,
  size = "md",
  showName = true,
  className,
}: Props) {
  const px = SIZE_PX[size];

  return (
    <div className={cn("flex flex-col items-center", className)}>
      {branding.logoUrl ? (
        <img
          src={branding.logoUrl}
          alt={branding.logoAltText}
          style={{ height: px }}
          className="w-auto object-contain"
        />
      ) : (
        <div
          style={{
            width: px,
            height: px,
            backgroundColor: branding.primaryColor,
          }}
          className={cn(
            "flex items-center justify-center rounded-lg font-bold text-white",
            TEXT_CLS[size],
          )}
          aria-label={branding.logoAltText}
        >
          {branding.organizationName.slice(0, 2).toUpperCase()}
        </div>
      )}
      {showName && (
        <div className="mt-1 text-center text-sm text-gray-500">
          {branding.organizationName}
        </div>
      )}
    </div>
  );
}
