import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import type { Package } from '../../api/orders';

export function usePackages() {
  return useQuery({ queryKey: ['packages'], staleTime: 10 * 60_000, queryFn: () => api<Package[]>('/packages') });
}
