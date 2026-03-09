import type {
  CompleteSalePayload,
  RefreshCatalogPayload,
  SaleDraft,
  SaleReceipt,
  SyncAction,
  SyncResult
} from '../app/types';

const toErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Unknown sync error';

export const createCompleteSaleAction = (sale: SaleDraft, receipt: SaleReceipt): SyncAction<CompleteSalePayload> => ({
  attempts: 0,
  createdAt: new Date().toISOString(),
  id: crypto.randomUUID(),
  lastError: null,
  payload: {
    receiptId: receipt.id,
    sale
  },
  type: 'complete-sale'
});

export const createRefreshCatalogAction = (
  payload: RefreshCatalogPayload
): SyncAction<RefreshCatalogPayload> => ({
  attempts: 0,
  createdAt: new Date().toISOString(),
  id: crypto.randomUUID(),
  lastError: null,
  payload,
  type: 'refresh-catalog'
});

export const sortSyncActions = (actions: SyncAction[]): SyncAction[] =>
  [...actions].sort((left, right) => left.createdAt.localeCompare(right.createdAt));

export const flushSyncActions = async (
  actions: SyncAction[],
  processor: (action: SyncAction) => Promise<void>
): Promise<SyncResult> => {
  const failed: SyncAction[] = [];
  const succeeded: SyncAction[] = [];

  for (const action of sortSyncActions(actions)) {
    try {
      await processor(action);
      succeeded.push(action);
    } catch (error) {
      failed.push({
        ...action,
        attempts: action.attempts + 1,
        lastError: toErrorMessage(error)
      });
    }
  }

  return {
    failed,
    succeeded
  };
};
