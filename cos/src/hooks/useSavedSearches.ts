import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useAuthStore } from "@/store/auth"
import {
  fetchSavedSearches, createSavedSearch, deleteSavedSearch,
  fetchCarAlerts, createCarAlert, deleteCarAlert,
  type SearchFilters,
} from "@/api/savedSearches"

const STALE = 1000 * 60 * 5

export function useSavedSearches() {
  const { user, isAuthenticated } = useAuthStore()
  return useQuery({
    queryKey: ["saved-searches", user?.email],
    queryFn: fetchSavedSearches,
    enabled: isAuthenticated,
    staleTime: STALE,
  })
}

export function useCarAlerts() {
  const { user, isAuthenticated } = useAuthStore()
  return useQuery({
    queryKey: ["car-alerts", user?.email],
    queryFn: fetchCarAlerts,
    enabled: isAuthenticated,
    staleTime: STALE,
  })
}

export function useSavedSearchActions() {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["saved-searches"] }),
      queryClient.invalidateQueries({ queryKey: ["car-alerts"] }),
    ])

  const save = useMutation({
    mutationFn: ({ title, filters }: { title: string; filters: SearchFilters }) =>
      createSavedSearch(user?.email ?? "", title, filters),
    onSuccess: refresh,
  })
  const remove = useMutation({ mutationFn: deleteSavedSearch, onSuccess: refresh })
  const addAlert = useMutation({
    mutationFn: (savedSearch: string) => createCarAlert(user?.email ?? "", savedSearch),
    onSuccess: refresh,
  })
  const removeAlert = useMutation({ mutationFn: deleteCarAlert, onSuccess: refresh })

  return { save, remove, addAlert, removeAlert, userEmail: user?.email ?? "" }
}
