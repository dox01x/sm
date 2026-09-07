import { Badge } from "@/components/ui/badge";
import { ROLE_COLORS, ROLE_LABELS_EN, type UserRole } from "@/lib/rbac";

export function UserRoleBadge({ role }: { role: UserRole | string }) {
  const label = ROLE_LABELS_EN[role as keyof typeof ROLE_LABELS_EN] || role;
  const colorClass = ROLE_COLORS[role as keyof typeof ROLE_COLORS] || "bg-secondary text-secondary-foreground border-border";

  return (
    <Badge variant="outline" className={`font-medium text-[11px] capitalize ${colorClass}`}>
      {label}
    </Badge>
  );
}
