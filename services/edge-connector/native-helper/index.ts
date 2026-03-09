import { createDeviceRegistry } from '../drivers/registry';
import type { NativeHelperRequest, NativeHelperResponse } from './protocol';

const registry = createDeviceRegistry();

const main = async (): Promise<void> => {
  const payloadIndex = process.argv.indexOf('--json');

  if (payloadIndex === -1 || !process.argv[payloadIndex + 1]) {
    throw new Error('native-helper requires a --json payload.');
  }

  const request = JSON.parse(process.argv[payloadIndex + 1]!) as NativeHelperRequest;
  const response = await dispatch(request);
  process.stdout.write(JSON.stringify(response));
};

const dispatch = async (request: NativeHelperRequest): Promise<NativeHelperResponse> => {
  switch (request.method) {
    case 'device.list':
      return {
        ok: true,
        result: {
          items: registry.listDevices()
        }
      };
    case 'receipt.print': {
      const result = await registry.printer.printReceipt({
        lines: [],
        openDrawer: false,
        printerId: registry.printer.descriptor.id,
        template: 'thermal'
      });
      return {
        ok: true,
        result: {
          bytesWritten: result.bytesWritten,
          printerId: result.printerId
        }
      };
    }
    case 'cashDrawer.kick': {
      const result = await registry.cashDrawer.kick();
      return {
        ok: true,
        result: {
          drawerId: result.drawerId,
          kickedAt: result.kickedAt.toISOString()
        }
      };
    }
    case 'scale.readWeight': {
      const result = await registry.scale.readWeight();
      return {
        ok: true,
        result: {
          scaleId: result.scaleId,
          weight: result.weight
        }
      };
    }
    default:
      return {
        error: {
          code: 'method_not_supported',
          message: `Unsupported native helper method: ${request.method}`
        },
        ok: false
      };
  }
};

void main().catch((error: unknown) => {
  const response: NativeHelperResponse = {
    error: {
      code: 'native_helper_error',
      message: error instanceof Error ? error.message : 'Native helper execution failed.'
    },
    ok: false
  };

  process.stdout.write(JSON.stringify(response));
  process.exitCode = 1;
});
