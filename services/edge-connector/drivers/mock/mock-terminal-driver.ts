import { randomUUID } from 'crypto';

import type {
  DeviceDescriptor,
  TerminalAuthorizationInput,
  TerminalAuthorizationResult,
  TerminalCaptureInput,
  TerminalCaptureResult
} from '../../app/domain/models';
import type { TerminalDriver } from '../contracts';

export class MockTerminalDriver implements TerminalDriver {
  public readonly descriptor: DeviceDescriptor = {
    capabilities: ['terminal.authorize', 'terminal.capture'],
    id: 'terminal-main',
    metadata: {
      driver: 'mock-terminal',
      provider: 'simulated-terminal'
    },
    status: 'online',
    type: 'terminal'
  };

  public async authorize(
    input: TerminalAuthorizationInput
  ): Promise<TerminalAuthorizationResult> {
    const providerReference = `term_${randomUUID()}`;
    const autoCapture = input.captureMode === 'automatic';

    return {
      authorizedMinor: input.amountMinor,
      capturedMinor: autoCapture ? input.amountMinor : 0,
      cardToken: `tok_${randomUUID()}`,
      providerReference,
      status: autoCapture ? 'captured' : 'authorized',
      terminalId: this.descriptor.id
    };
  }

  public async capture(input: TerminalCaptureInput): Promise<TerminalCaptureResult> {
    return {
      capturedMinor: input.amountMinor,
      providerReference: input.providerReference,
      status: 'captured',
      terminalId: this.descriptor.id
    };
  }
}
