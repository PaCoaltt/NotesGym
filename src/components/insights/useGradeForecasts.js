import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";

export const gradeForecastQueryKey = accountId => ["grade-forecasts", accountId];

export function useGradeForecasts() {
  const { user } = useAuth();
  const accountId = user?.id;
  const query = useQuery({
    queryKey: gradeForecastQueryKey(accountId),
    queryFn: () => base44.gradeForecasts.list(),
    enabled: Boolean(accountId),
  });
  return { ...query, accountId };
}
