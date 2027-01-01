export type HttpResponse = {
  readonly status: number;
  readonly isSuccess: boolean;
  readonly headers: Headers;
  readonly body: string;
  readonly json: unknown;
};

type RequestOptions = {
  readonly timeoutMilliseconds: number;
  readonly bearerToken?: string;
  readonly headers?: Readonly<Record<string, string>>;
};

type GetOptions = RequestOptions & {
  readonly cache?: "no-store";
  // A redirect is answered as it is, with its Location header.
  readonly redirect?: "manual";
};

type PostOptions = RequestOptions & {
  readonly bodyType?: "json" | "form";
};

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function toHttpResponse(response: Response, body: string): HttpResponse {
  return {
    status: response.status,
    isSuccess: response.ok,
    headers: response.headers,
    body,
    json: parseJson(body),
  };
}

function requestHeaders(options: RequestOptions): Record<string, string> {
  return options.bearerToken === undefined
    ? { ...options.headers }
    : { ...options.headers, Authorization: `Bearer ${options.bearerToken}` };
}

// The time limit covers the whole answer, body included. Whatever fetch or the
// reading throws goes up unchanged, so each caller words its own error.
async function sendRequest(
  address: string,
  init: Omit<RequestInit, "signal">,
  options: RequestOptions,
): Promise<HttpResponse> {
  const response = await fetch(address, {
    ...init,
    signal: AbortSignal.timeout(options.timeoutMilliseconds),
  });
  return toHttpResponse(response, await response.text());
}

export function get(
  address: string,
  options: GetOptions,
): Promise<HttpResponse> {
  const headers = requestHeaders(options);
  const { cache, redirect } = options;
  return sendRequest(
    address,
    { method: "GET", headers, cache, redirect },
    options,
  );
}

export type HttpStreamResponse = {
  readonly status: number;
  readonly headers: Headers;
  readonly body: AsyncIterable<Uint8Array>;
};

// For an answer too large to hold: its body comes as it is read. The time limit
// covers that too, up to the body's end.
export async function getStream(
  address: string,
  options: RequestOptions,
): Promise<HttpStreamResponse> {
  const response = await fetch(address, {
    method: "GET",
    headers: requestHeaders(options),
    signal: AbortSignal.timeout(options.timeoutMilliseconds),
  });
  const { status, headers } = response;
  return { status, headers, body: response.body ?? new Blob([]).stream() };
}

export function post(
  address: string,
  body: unknown,
  options: PostOptions,
): Promise<HttpResponse> {
  if (body === undefined) {
    return sendRequest(
      address,
      { method: "POST", headers: requestHeaders(options) },
      options,
    );
  }
  const isForm = options.bodyType === "form";
  return sendRequest(
    address,
    {
      method: "POST",
      headers: {
        ...requestHeaders(options),
        "Content-Type": isForm
          ? "application/x-www-form-urlencoded"
          : "application/json",
      },
      body: isForm
        ? new URLSearchParams(body as Record<string, string>)
        : JSON.stringify(body),
    },
    options,
  );
}
