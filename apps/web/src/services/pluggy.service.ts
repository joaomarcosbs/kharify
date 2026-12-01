import { api } from '@/lib/api';
import type { PluggyItem } from '@/types/entities';

type ApiPayload = Record<string, unknown>;

export interface RegisterItemDto {
  itemId: string;
  connectorId?: number;
  connectorName?: string;
}

// Syncing waits for Pluggy to finish collecting bank data, so it can take a while.
const SYNC_TIMEOUT_MS = 120000;

export function pluggyErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { message?: string | string[] } }; message?: string };
  const msg = e?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  return msg || e?.message || 'Erro inesperado ao falar com a Pluggy.';
}

export interface SyncResponse {
  success: boolean;
  syncedAccounts: number;
  syncedTransactions: number;
  sandbox?: boolean;
}

export const pluggyService = {
  registerItem: async (dto: RegisterItemDto): Promise<PluggyItem> => {
    const resp = await api.post<ApiPayload>('/pluggy/items', dto, { timeout: SYNC_TIMEOUT_MS });
    return (resp.data.data ?? resp.data) as PluggyItem;
  },

  getItems: async (): Promise<PluggyItem[]> => {
    try {
      const resp = await api.get<ApiPayload | PluggyItem[]>('/pluggy/items');
      const raw = resp.data;
      if (Array.isArray(raw)) return raw;
      if (raw && !Array.isArray(raw) && Array.isArray(raw.data)) return raw.data as PluggyItem[];
      return [];
    } catch {
      return [];
    }
  },

  syncItem: async (id: string): Promise<SyncResponse> => {
    const resp = await api.post<ApiPayload>(`/pluggy/items/${id}/sync`, undefined, {
      timeout: SYNC_TIMEOUT_MS,
    });
    return (resp.data.data ?? resp.data) as SyncResponse;
  },

  deleteItem: async (id: string): Promise<{ message: string }> => {
    const resp = await api.delete<ApiPayload>(`/pluggy/items/${id}`);
    return (resp.data.data ?? resp.data) as { message: string };
  },
};
