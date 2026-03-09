import type { EdgeStatus, ReceiptTemplate } from '../app/types';

type EdgeListener = (status: EdgeStatus) => void;

export class LocalEdgeConnectorClient {
  private readonly listeners = new Set<EdgeListener>();
  private socket: WebSocket | null = null;
  private status: EdgeStatus = {
    connected: false,
    lastError: null
  };

  public constructor(private readonly url: string) {}

  public connect(): void {
    if (typeof WebSocket === 'undefined') {
      this.publish({
        connected: false,
        lastError: 'WebSocket transport is unavailable in this browser.'
      });
      return;
    }

    try {
      this.socket = new WebSocket(this.url);
      this.socket.addEventListener('open', () => {
        this.publish({
          connected: true,
          lastError: null
        });
      });
      this.socket.addEventListener('close', () => {
        this.publish({
          connected: false,
          lastError: this.status.lastError
        });
      });
      this.socket.addEventListener('error', () => {
        this.publish({
          connected: false,
          lastError: 'Edge connector is not reachable.'
        });
      });
    } catch (error) {
      this.publish({
        connected: false,
        lastError: error instanceof Error ? error.message : 'Unable to connect to edge.'
      });
    }
  }

  public close(): void {
    this.socket?.close();
    this.socket = null;
  }

  public subscribe(listener: EdgeListener): () => void {
    this.listeners.add(listener);
    listener(this.status);

    return () => {
      this.listeners.delete(listener);
    };
  }

  public async printReceipt(input: {
    content: string;
    receiptId: string;
    template: ReceiptTemplate;
  }): Promise<boolean> {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }

    this.socket.send(
      JSON.stringify({
        id: crypto.randomUUID(),
        jsonrpc: '2.0',
        method: 'print.receipt',
        params: input
      })
    );

    return true;
  }

  private publish(nextStatus: EdgeStatus): void {
    this.status = nextStatus;

    for (const listener of this.listeners) {
      listener(nextStatus);
    }
  }
}
