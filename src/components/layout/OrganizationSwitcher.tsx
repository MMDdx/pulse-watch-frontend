import { useNavigate } from "react-router-dom";
import { Building2, ChevronsUpDown } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-client";
import type { Organization } from "@/types/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { useOrganization } from "@/context/OrganizationContext";

export function OrganizationSwitcher() {
  const { data: organizations = [] } = useQuery<Organization[]>({
    queryKey: queryKeys.organizations,
    queryFn: async () => (await api.get<Organization[]>("/organization")).data,
  });

  const { organizationId, selectOrganization } = useOrganization();
  const navigate = useNavigate();
  const current = organizations.find((org) => org.id === organizationId);

  return (
    <Select
      value={organizationId ?? undefined}
      onValueChange={(value) => {
        selectOrganization(value);
        navigate(`/app/${value}/dashboard`);
      }}
    >
      <SelectTrigger className="h-9 w-[170px] sm:w-[240px]" aria-label="Switch organization">
        <span className="flex min-w-0 items-center gap-2">
          <Building2 className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate text-xs sm:text-sm" title={current?.name}>
            {current?.name ?? "No organization"}
          </span>
          <ChevronsUpDown className="h-3 w-3 shrink-0 opacity-50" />
        </span>
      </SelectTrigger>
      <SelectContent>
        {organizations.length === 0 && (
          <div className="px-2 py-1.5 text-xs text-muted-foreground">No organizations yet</div>
        )}
        {organizations.map((org) => (
          <SelectItem key={org.id} value={org.id}>
            {org.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
