import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, ChevronsUpDown, Plus } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-client";
import type { Organization } from "@/types/api";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
} from "@/components/ui/select";
import { useOrganization } from "@/context/OrganizationContext";
import { CreateOrganizationDialog } from "@/features/organizations/components/CreateOrganizationDialog";

/**
 * Sentinel value for the "Create organization" action inside the switcher.
 * Radix Select commits whatever value an item carries, so the action is a
 * regular item whose value is intercepted in onValueChange before any
 * switching happens. Never a real organization id.
 */
const CREATE_ORGANIZATION = "__create__";

export function OrganizationSwitcher() {
  const { data: organizations = [] } = useQuery<Organization[]>({
    queryKey: queryKeys.organizations,
    queryFn: async () => (await api.get<Organization[]>("/organization")).data,
  });

  const { organizationId, selectOrganization } = useOrganization();
  const navigate = useNavigate();
  const [createOpen, setCreateOpen] = useState(false);
  const current = organizations.find((org) => org.id === organizationId);

  return (
    <>
      <Select
        value={organizationId ?? undefined}
        onValueChange={(value) => {
          if (value === CREATE_ORGANIZATION) {
            // The select has closed itself (Radix closes on selection);
            // the trigger keeps showing the current organization because
            // the controlled value never changes to the sentinel.
            setCreateOpen(true);
            return;
          }
          selectOrganization(value);
          navigate(`/app/${value}/dashboard`);
        }}
      >
        <SelectTrigger
          className="h-9 w-[110px] min-w-0 sm:w-[240px]"
          aria-label="Switch organization"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Building2 className="h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="truncate text-xs sm:text-sm" title={current?.name}>
              {current?.name ?? "No organization"}
            </span>
            <ChevronsUpDown className="h-3 w-3 shrink-0 opacity-50" />
          </span>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>Your organizations</SelectLabel>
            {organizations.length === 0 && (
              <div className="px-2 py-1.5 text-xs text-muted-foreground">No organizations yet</div>
            )}
            {organizations.map((org) => (
              <SelectItem key={org.id} value={org.id}>
                {org.name}
              </SelectItem>
            ))}
          </SelectGroup>
          <SelectSeparator />
          <SelectItem value={CREATE_ORGANIZATION}>
            <span className="flex items-center gap-2 text-primary">
              <Plus className="h-3.5 w-3.5" /> Create organization
            </span>
          </SelectItem>
        </SelectContent>
      </Select>

      <CreateOrganizationDialog open={createOpen} onOpenChange={setCreateOpen} />
    </>
  );
}
