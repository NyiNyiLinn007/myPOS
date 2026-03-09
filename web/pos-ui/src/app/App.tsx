import {
  startTransition,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useRef,
  useState
} from 'react';

import {
  addCatalogItemToCart,
  calculateCartLineAmounts,
  calculateCartSummary,
  formatMoney,
  removeCartLine,
  updateCartLineQuantity
} from './cart';
import { buildAllDemoCatalog, demoStores } from './demo-data';
import type {
  CatalogItem,
  EdgeStatus,
  PaymentProvider,
  ReceiptTemplate,
  SaleDraft,
  SaleReceipt,
  SyncAction
} from './types';
import {
  enqueueSyncAction,
  listRecentReceipts,
  listSyncActions,
  removeSyncAction,
  replaceSyncAction,
  saveCatalogItems,
  saveReceipt,
  searchCatalogItems,
  seedCatalogIfEmpty
} from '../offline/indexed-db';
import {
  createCompleteSaleAction,
  createRefreshCatalogAction,
  flushSyncActions
} from '../offline/sync-queue';
import { PrintPreview } from '../print/PrintPreview';
import { renderReceipt } from '../print/receipt-templates';
import { readDevAuthConfig } from '../services/auth-headers';
import { ApiRequestError, PosApiClient } from '../services/api-client';
import { LocalEdgeConnectorClient } from '../services/edge-client';
import { buildQueuedReceipt, SaleWorkflowService } from '../services/sale-workflow';
import { registerServiceWorker } from '../workers/register-service-worker';

const defaultStore =
  demoStores.find((store) => store.id === import.meta.env.VITE_DEFAULT_STORE_ID) ?? demoStores[0]!;
const defaultCurrency =
  defaultStore.currencyCodes.find((currency) => currency === import.meta.env.VITE_DEFAULT_CURRENCY) ??
  defaultStore.currencyCodes[0]!;

export const App = () => {
  const [selectedStoreId, setSelectedStoreId] = useState(defaultStore.id);
  const [currencyCode, setCurrencyCode] = useState(defaultCurrency);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [cart, setCart] = useState<SaleDraft['lines']>([]);
  const [searchText, setSearchText] = useState('');
  const [note, setNote] = useState('');
  const [activity, setActivity] = useState('Warm start ready. Scan or search to begin.');
  const [offlineOverride, setOfflineOverride] = useState(false);
  const [navigatorOnline, setNavigatorOnline] = useState(() => navigator.onLine);
  const [receiptTemplate, setReceiptTemplate] = useState<ReceiptTemplate>('thermal');
  const [currentReceipt, setCurrentReceipt] = useState<SaleReceipt | null>(null);
  const [recentReceipts, setRecentReceipts] = useState<SaleReceipt[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [refreshingCatalog, setRefreshingCatalog] = useState(false);
  const [edgeStatus, setEdgeStatus] = useState<EdgeStatus>({
    connected: false,
    lastError: null
  });
  const [modeLabel, setModeLabel] = useState<'demo' | 'live' | 'queued'>('demo');
  const deferredSearchText = useDeferredValue(searchText);
  const searchRef = useRef<HTMLInputElement>(null);
  const selectedStore = demoStores.find((store) => store.id === selectedStoreId) ?? demoStores[0]!;
  const paymentProvider = (import.meta.env.VITE_PAYMENT_PROVIDER ?? 'psp-sim') as PaymentProvider;
  const paymentToken = import.meta.env.VITE_PAYMENT_TOKEN ?? 'sim_tok_pos_ui';
  const apiClient = useState(
    () =>
      new PosApiClient({
        auth: readDevAuthConfig(import.meta.env),
        baseUrl: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000'
      })
  )[0];
  const workflow = useState(() => new SaleWorkflowService(apiClient))[0];
  const edgeClient = useState(
    () =>
      new LocalEdgeConnectorClient(import.meta.env.VITE_EDGE_WS_URL ?? 'ws://127.0.0.1:4107/ws')
  )[0];
  const offlineMode = offlineOverride || !navigatorOnline;
  const summary = calculateCartSummary(cart);

  const refreshSnapshot = useEffectEvent(async () => {
    await seedCatalogIfEmpty(buildAllDemoCatalog());
    const [items, receipts, actions] = await Promise.all([
      searchCatalogItems({
        currencyCode,
        q: deferredSearchText,
        storeId: selectedStore.id
      }),
      listRecentReceipts(),
      listSyncActions()
    ]);

    startTransition(() => {
      setCatalog(items);
      setRecentReceipts(receipts);
      setPendingCount(actions.length);
    });
  });

  const queueSale = useEffectEvent(async (sale: SaleDraft) => {
    const queuedReceipt = buildQueuedReceipt(sale);

    await saveReceipt(queuedReceipt);
    await enqueueSyncAction(createCompleteSaleAction(sale, queuedReceipt));
    await refreshSnapshot();

    setCurrentReceipt(queuedReceipt);
    setCart([]);
    setNote('');
    setModeLabel('queued');
    setActivity('Offline-safe sale queued. It will retry when sync runs.');
  });

  const refreshCatalog = useEffectEvent(async () => {
    if (offlineMode) {
      await enqueueSyncAction(
        createRefreshCatalogAction({
          barcode: '',
          currencyCode,
          q: deferredSearchText,
          storeId: selectedStore.id
        })
      );
      await refreshSnapshot();
      setModeLabel('queued');
      setActivity('Catalog refresh queued for the next reconnect.');
      return;
    }

    setRefreshingCatalog(true);

    try {
      const remoteItems = await apiClient.searchCatalog({
        currencyCode,
        q: deferredSearchText,
        storeId: selectedStore.id
      });

      if (remoteItems.length > 0) {
        await saveCatalogItems(remoteItems);
        setModeLabel('live');
        setActivity(`Live catalog refreshed with ${remoteItems.length} matching items.`);
      } else {
        setActivity('Live catalog returned no items. Cached catalog remains available.');
      }
    } catch (error) {
      setModeLabel('demo');
      setActivity(
        error instanceof Error
          ? `Live catalog unavailable: ${error.message}`
          : 'Live catalog unavailable.'
      );
    } finally {
      setRefreshingCatalog(false);
      await refreshSnapshot();
    }
  });

  const syncNow = useEffectEvent(async () => {
    if (offlineMode) {
      setActivity('Reconnect or disable offline mode to flush the sync queue.');
      return;
    }

    const actions = await listSyncActions();

    if (actions.length === 0) {
      setPendingCount(0);
      setActivity('Sync queue is already clear.');
      return;
    }

    setSyncing(true);

    try {
      const result = await flushSyncActions(actions, async (action) => {
        if (action.type === 'complete-sale') {
          const queuedSale = action as SyncAction<{ receiptId: string; sale: SaleDraft }>;
          const receipt = await workflow.completeSale(queuedSale.payload.sale);
          await saveReceipt({
            ...receipt,
            id: queuedSale.payload.receiptId
          });
          return;
        }

        const refreshAction = action as SyncAction<{
          barcode: string;
          currencyCode: string;
          q: string;
          storeId: string;
        }>;
        const remoteItems = await apiClient.searchCatalog(refreshAction.payload);
        await saveCatalogItems(remoteItems);
      });

      for (const succeeded of result.succeeded) {
        await removeSyncAction(succeeded.id);
      }

      for (const failed of result.failed) {
        await replaceSyncAction(failed);
      }

      await refreshSnapshot();
      setModeLabel(result.failed.length === 0 ? 'live' : 'queued');
      setActivity(
        result.failed.length === 0
          ? `Sync cleared ${result.succeeded.length} queued task(s).`
          : `${result.succeeded.length} task(s) synced, ${result.failed.length} still pending.`
      );
    } finally {
      setSyncing(false);
    }
  });

  const completeSale = useEffectEvent(async () => {
    if (cart.length === 0) {
      setActivity('Add at least one item before taking payment.');
      return;
    }

    const sale: SaleDraft = {
      clientSaleId: crypto.randomUUID(),
      currencyCode,
      lines: cart,
      note,
      paymentProvider,
      paymentToken,
      store: selectedStore
    };

    if (offlineMode) {
      await queueSale(sale);
      return;
    }

    try {
      const receipt = await workflow.completeSale(sale);
      await saveReceipt(receipt);
      await refreshSnapshot();

      setCurrentReceipt(receipt);
      setCart([]);
      setNote('');
      setModeLabel('live');
      setActivity('Sale captured and receipt is ready to print.');
    } catch (error) {
      if (error instanceof ApiRequestError && error.recoverable) {
        await queueSale(sale);
        return;
      }

      setActivity(error instanceof Error ? error.message : 'Checkout failed.');
    }
  });

  const printReceipt = useEffectEvent(async () => {
    if (!currentReceipt) {
      setActivity('No receipt is selected yet.');
      return;
    }

    const sentToEdge = await edgeClient.printReceipt({
      content: renderReceipt(currentReceipt, receiptTemplate),
      receiptId: currentReceipt.id,
      template: receiptTemplate
    });

    if (!sentToEdge && typeof window.print === 'function') {
      window.print();
    }

    setActivity(
      sentToEdge
        ? 'Receipt sent to the local edge connector.'
        : 'Edge connector unavailable. Browser print dialog opened instead.'
    );
  });

  const handleHotkeys = useEffectEvent((event: KeyboardEvent) => {
    if (event.target instanceof HTMLTextAreaElement) {
      return;
    }

    if (event.key === 'F2') {
      event.preventDefault();
      searchRef.current?.focus();
      return;
    }

    if (event.key === 'F4') {
      event.preventDefault();
      void completeSale();
      return;
    }

    if (event.key === 'F6') {
      event.preventDefault();
      void syncNow();
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') {
      event.preventDefault();
      void printReceipt();
    }
  });

  useEffect(() => {
    void registerServiceWorker();
    const unsubscribe = edgeClient.subscribe(setEdgeStatus);
    edgeClient.connect();

    return () => {
      unsubscribe();
      edgeClient.close();
    };
  }, [edgeClient]);

  useEffect(() => {
    const handleOnline = () => {
      setNavigatorOnline(true);
      void syncNow();
    };
    const handleOffline = () => setNavigatorOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('keydown', handleHotkeys);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('keydown', handleHotkeys);
    };
  }, [handleHotkeys, syncNow]);

  useEffect(() => {
    void refreshSnapshot();
  }, [currencyCode, deferredSearchText, refreshSnapshot, selectedStore.id]);

  return (
    <main className="pos-shell">
      <section className="hero-panel">
        <div>
          <p className="eyebrow">Enterprise POS</p>
          <h1>Cashier cockpit for fast lanes, graceful reconnects, and local printing.</h1>
          <p className="hero-copy">
            Search by keyboard, drive checkout with F-keys, cache the product grid locally, and
            push queued sales upstream when the network comes back.
          </p>
        </div>

        <div className="hero-controls">
          <label>
            Store
            <select
              aria-label="Store selector"
              value={selectedStore.id}
              onChange={(event) => {
                const nextStore = demoStores.find((store) => store.id === event.target.value) ?? demoStores[0]!;
                setSelectedStoreId(nextStore.id);
                setCurrencyCode(nextStore.currencyCodes[0]!);
              }}
            >
              {demoStores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </label>

          <div className="currency-strip" aria-label="Currency selector">
            {selectedStore.currencyCodes.map((currency) => (
              <button
                key={currency}
                className={currencyCode === currency ? 'is-active' : ''}
                onClick={() => setCurrencyCode(currency)}
                type="button"
              >
                {currency}
              </button>
            ))}
          </div>

          <label className="toggle">
            <input
              checked={offlineOverride}
              onChange={(event) => setOfflineOverride(event.target.checked)}
              type="checkbox"
            />
            Simulate offline lane
          </label>
        </div>
      </section>

      <section className="status-ribbon">
        <span className={`pill ${offlineMode ? 'is-warning' : 'is-success'}`}>
          {offlineMode ? 'Offline queueing' : 'Online checkout'}
        </span>
        <span className="pill">Mode: {modeLabel}</span>
        <span className="pill">Pending sync: {pendingCount}</span>
        <span className={`pill ${edgeStatus.connected ? 'is-success' : 'is-muted'}`}>
          Edge: {edgeStatus.connected ? 'connected' : 'standby'}
        </span>
        <span className="activity-text">{activity}</span>
      </section>

      <section className="workspace-grid">
        <div className="catalog-column">
          <div className="panel-card search-panel">
            <div className="panel-heading">
              <div>
                <h2>Catalog lane</h2>
                <p>{selectedStore.regionLabel}</p>
              </div>
              <div className="button-row">
                <button
                  onClick={() => void refreshCatalog()}
                  type="button"
                  disabled={refreshingCatalog}
                >
                  {refreshingCatalog ? 'Refreshing...' : 'Refresh live catalog'}
                </button>
                <button onClick={() => void syncNow()} type="button" disabled={syncing}>
                  {syncing ? 'Syncing...' : 'Sync queue'}
                </button>
              </div>
            </div>

            <label>
              Search or scan
              <input
                ref={searchRef}
                aria-label="Search or scan"
                autoComplete="off"
                onChange={(event) => setSearchText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    const exactMatch = catalog.find(
                      (item) =>
                        item.barcode === searchText.trim() ||
                        item.sku.toLowerCase() === searchText.trim().toLowerCase()
                    );

                    if (exactMatch) {
                      setCart((lines) => addCatalogItemToCart(lines, exactMatch));
                      setSearchText('');
                    }
                  }
                }}
                placeholder="F2 focus, barcode scan, SKU, or name"
                value={searchText}
              />
            </label>

            <div className="catalog-grid" data-testid="catalog-grid">
              {catalog.map((item) => (
                <button
                  key={`${item.storeId}-${item.currencyCode}-${item.id}`}
                  className="product-card"
                  onClick={() => setCart((lines) => addCatalogItemToCart(lines, item))}
                  type="button"
                >
                  <div className="product-card-top">
                    <span className="product-sku">{item.sku}</span>
                    <span className="product-stock">{item.availableQty} ready</span>
                  </div>
                  <strong>{item.name}</strong>
                  <p>{item.description ?? `${item.unitOfMeasure} | ${item.taxRateCode}`}</p>
                  <div className="product-card-bottom">
                    <span>{formatMoney(item.amountMinor, item.currencyCode)}</span>
                    <span>{item.source === 'remote' ? 'Live' : 'Cached'}</span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="panel-card shortcuts-panel">
            <h3>Fast keys</h3>
            <div className="shortcut-grid">
              <span>F2 Search</span>
              <span>F4 Checkout</span>
              <span>F6 Sync</span>
              <span>Ctrl/Cmd+P Print</span>
            </div>
          </div>
        </div>

        <div className="checkout-column">
          <section className="panel-card cart-panel">
            <div className="panel-heading">
              <div>
                <h2>Current basket</h2>
                <p>{summary.quantity} unit(s)</p>
              </div>
              <button onClick={() => setCart([])} type="button" disabled={cart.length === 0}>
                Clear basket
              </button>
            </div>

            <div className="cart-lines" data-testid="cart-lines">
              {cart.length === 0 ? (
                <div className="empty-state">
                  <p>Scan an item or tap a product card to start the sale.</p>
                </div>
              ) : (
                cart.map((line) => {
                  const amounts = calculateCartLineAmounts(line);

                  return (
                    <article className="cart-line" key={line.lineId}>
                      <div>
                        <strong>{line.name}</strong>
                        <p>{line.sku}</p>
                      </div>

                      <div className="quantity-stepper">
                        <button
                          aria-label={`Decrease ${line.name}`}
                          onClick={() =>
                            setCart((lines) =>
                              updateCartLineQuantity(lines, line.lineId, line.quantity - 1)
                            )
                          }
                          type="button"
                        >
                          -
                        </button>
                        <span>{line.quantity}</span>
                        <button
                          aria-label={`Increase ${line.name}`}
                          onClick={() =>
                            setCart((lines) =>
                              updateCartLineQuantity(lines, line.lineId, line.quantity + 1)
                            )
                          }
                          type="button"
                        >
                          +
                        </button>
                      </div>

                      <div className="line-pricing">
                        <strong>{formatMoney(amounts.totalMinor, line.currencyCode)}</strong>
                        <button
                          aria-label={`Remove ${line.name}`}
                          onClick={() => setCart((lines) => removeCartLine(lines, line.lineId))}
                          type="button"
                        >
                          Remove
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            <label>
              Order note
              <textarea
                aria-label="Order note"
                onChange={(event) => setNote(event.target.value)}
                placeholder="Delivery note, table number, or cashier note"
                rows={3}
                value={note}
              />
            </label>

            <div className="summary-card">
              <div>
                <span>Subtotal</span>
                <strong>{formatMoney(summary.subtotalMinor, currencyCode)}</strong>
              </div>
              <div>
                <span>Tax</span>
                <strong>{formatMoney(summary.taxMinor, currencyCode)}</strong>
              </div>
              <div className="summary-total">
                <span>Total</span>
                <strong data-testid="cart-total">{formatMoney(summary.totalMinor, currencyCode)}</strong>
              </div>
            </div>

            <div className="button-row">
              <button className="primary-action" onClick={() => void completeSale()} type="button">
                {offlineMode ? 'Queue sale (F4)' : 'Take payment (F4)'}
              </button>
              <button onClick={() => void printReceipt()} type="button">
                Print preview
              </button>
            </div>
          </section>

          <PrintPreview
            onTemplateChange={setReceiptTemplate}
            receipt={currentReceipt}
            template={receiptTemplate}
          />
        </div>
      </section>

      <section className="panel-card receipts-panel">
        <div className="panel-heading">
          <div>
            <h2>Recent receipts</h2>
            <p>Queued and synced slips are kept locally for offline recovery.</p>
          </div>
        </div>

        <div className="receipt-list">
          {recentReceipts.map((receipt) => (
            <button
              className="receipt-chip"
              key={receipt.id}
              onClick={() => setCurrentReceipt(receipt)}
              type="button"
            >
              <strong>{receipt.orderNumber}</strong>
              <span>{formatMoney(receipt.totalMinor, receipt.currencyCode)}</span>
              <em>{receipt.syncState}</em>
            </button>
          ))}
        </div>
      </section>
    </main>
  );
};
