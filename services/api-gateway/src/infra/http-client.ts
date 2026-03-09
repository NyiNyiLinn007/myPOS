import type { AppConfig } from '../config/env';
import { badGateway, gatewayTimeout } from '../domain/errors';
import type { HttpResponsePayload } from '../domain/models';

export interface HttpRequestInput {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string | Buffer | undefined;
}

export interface HttpClient {
  request(input: HttpRequestInput): Promise<HttpResponsePayload>;
}

const normalizeHeaders = (headers: Headers): Record<string, string> => {
  const result: Record<string, string> = {};

  headers.forEach((value, key) => {
    result[key] = value;
  });

  return result;
};

export class FetchHttpClient implements HttpClient {
  public constructor(private readonly config: Pick<AppConfig, 'outboundTimeoutMs'>) {}

  public async request(input: HttpRequestInput): Promise<HttpResponsePayload> {
    const startedAt = Date.now();
    const requestInit: RequestInit = {
      headers: input.headers,
      method: input.method,
      signal: AbortSignal.timeout(this.config.outboundTimeoutMs)
    };

    if (input.body !== undefined) {
      requestInit.body = input.body as BodyInit;
    }

    try {
      const response = await fetch(input.url, requestInit);

      return {
        body: Buffer.from(await response.arrayBuffer()),
        durationMs: Date.now() - startedAt,
        headers: normalizeHeaders(response.headers),
        statusCode: response.status
      };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'TimeoutError') {
        throw gatewayTimeout();
      }

      if (error instanceof Error && error.name === 'AbortError') {
        throw gatewayTimeout();
      }

      throw badGateway(error instanceof Error ? error.message : 'The upstream request failed.');
    }
  }
}
