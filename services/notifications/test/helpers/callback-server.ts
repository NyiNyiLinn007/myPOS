import { createServer, type IncomingHttpHeaders, type Server } from 'http';

export interface CallbackRequestRecord {
  body: string;
  headers: IncomingHttpHeaders;
  json: unknown;
  method: string;
  path: string;
}

export interface CallbackServer {
  clear: () => void;
  getCalls: (path: string) => CallbackRequestRecord[];
  setResponseSequence: (path: string, statuses: number[]) => void;
  stop: () => Promise<void>;
  url: (path: string) => string;
}

export const startCallbackServer = async (): Promise<CallbackServer> => {
  const requests = new Map<string, CallbackRequestRecord[]>();
  const sequences = new Map<string, number[]>();

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    const chunks: Buffer[] = [];

    request.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });

    request.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const record: CallbackRequestRecord = {
        body,
        headers: request.headers,
        json: parseJson(body),
        method: request.method ?? 'POST',
        path: url.pathname
      };

      requests.set(url.pathname, [...(requests.get(url.pathname) ?? []), record]);

      const nextStatuses = sequences.get(url.pathname) ?? [];
      const status = nextStatuses.length > 0 ? nextStatuses.shift()! : 200;
      sequences.set(url.pathname, nextStatuses);

      response.statusCode = status;
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ ok: status >= 200 && status < 300, status }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Failed to determine callback server address.');
  }

  return {
    clear: () => {
      requests.clear();
      sequences.clear();
    },
    getCalls: (path: string) => structuredClone(requests.get(path) ?? []),
    setResponseSequence: (path: string, statuses: number[]) => {
      sequences.set(path, [...statuses]);
    },
    stop: async () => stopServer(server),
    url: (path: string) => `http://127.0.0.1:${address.port}${path}`
  };
};

const parseJson = (body: string): unknown => {
  if (body.length === 0) {
    return null;
  }

  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
};

const stopServer = async (server: Server): Promise<void> =>
  new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
