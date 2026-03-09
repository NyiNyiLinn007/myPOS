export type DeviceType = 'printer' | 'scanner' | 'cash_drawer' | 'scale' | 'terminal';
export type DeviceStatus = 'online' | 'degraded' | 'offline';
export type AuditStatus = 'success' | 'failed' | 'rejected';
export type AuditDeviceType = DeviceType | 'system';

export interface EdgeClientRecord {
  id: string;
  workstationId: string;
  clientName: string;
  allowedOrigins: string[];
  scopes: string[];
  tokenHash: string;
  lastUsedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface EdgeSessionRecord {
  id: string;
  clientId: string;
  sessionHash: string;
  expiresAt: Date;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

export interface EdgeSessionContext {
  client: EdgeClientRecord;
  session: EdgeSessionRecord;
}

export interface CommandAuditInput {
  clientId: string | null;
  sessionId: string | null;
  commandName: string;
  deviceType: AuditDeviceType;
  deviceId: string;
  status: AuditStatus;
  requestPayload: Record<string, unknown>;
  responsePayload: Record<string, unknown> | null;
  errorCode: string | null;
}

export interface CommandAuditRecord extends CommandAuditInput {
  eventId: string;
  occurredAt: Date;
  previousChecksum: string | null;
  checksum: string;
}

export interface DeviceDescriptor {
  id: string;
  type: DeviceType;
  status: DeviceStatus;
  capabilities: string[];
  metadata: Record<string, unknown>;
}

export type ReceiptLine =
  | {
      type: 'text';
      value: string;
      align?: 'left' | 'center' | 'right' | undefined;
      emphasized?: boolean | undefined;
    }
  | {
      type: 'separator';
      value?: string | undefined;
    }
  | {
      type: 'qr';
      value: string;
    };

export interface ReceiptPrintInput {
  printerId: string;
  template: 'thermal' | 'full';
  lines: ReceiptLine[];
  cutPaper?: boolean | undefined;
  openDrawer?: boolean | undefined;
}

export interface PrintReceiptResult {
  printerId: string;
  bytesWritten: number;
  preview: string;
  printedAt: Date;
}

export interface CashDrawerKickResult {
  drawerId: string;
  kickedAt: Date;
}

export interface ScaleReading {
  scaleId: string;
  weight: number;
  unit: 'kg' | 'lb';
  stable: boolean;
  measuredAt: Date;
}

export interface TerminalAuthorizationInput {
  terminalId: string;
  amountMinor: number;
  currencyCode: string;
  orderId: string;
  captureMode: 'automatic' | 'manual';
}

export interface TerminalAuthorizationResult {
  terminalId: string;
  providerReference: string;
  status: 'authorized' | 'captured' | 'declined';
  authorizedMinor: number;
  capturedMinor: number;
  cardToken: string | null;
}

export interface TerminalCaptureInput {
  terminalId: string;
  providerReference: string;
  amountMinor: number;
}

export interface TerminalCaptureResult {
  terminalId: string;
  providerReference: string;
  status: 'captured';
  capturedMinor: number;
}

export interface ScannerEvent {
  deviceId: string;
  value: string;
  symbology: 'ean13' | 'code128' | 'qr' | 'manual';
  scannedAt: Date;
}
