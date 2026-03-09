export interface NativeHelperRequest {
  method: string;
  params?: Record<string, unknown> | undefined;
}

export interface NativeHelperResponse {
  ok: boolean;
  result?: Record<string, unknown> | undefined;
  error?: {
    code: string;
    message: string;
  } | undefined;
}
