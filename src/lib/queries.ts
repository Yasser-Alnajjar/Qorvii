import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export const queryKeys = {
  appInfo: ["app_info"] as const,
};

export function useAppInfo() {
  return useQuery({ queryKey: queryKeys.appInfo, queryFn: api.appInfo, staleTime: Infinity });
}
