import { useOrganization } from "@/context/OrganizationContext";
import { apiErrorMessage } from "@/lib/api-client";

/** Error handler that demotes the optimistic admin hint on 403 and always toasts. */
export function useHandleMutationError() {
  const { demoteRole } = useOrganization();
  return (error: unknown) => {
    const status = (error as { response?: { status?: number } })?.response?.status;
    if (status === 403) demoteRole();
    return apiErrorMessage(error);
  };
}
