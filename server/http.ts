export const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
export const fail = (status: number) => new Response(null, { status, headers });

export async function boundedJson(message: Request | Response, limit: number) {
  if (!message.body) throw Error();
  const bytes = new Uint8Array(limit);
  let size = 0;
  for await (const chunk of message.body) {
    if (size + chunk.length > limit) throw RangeError();
    bytes.set(chunk, size);
    size += chunk.length;
  }
  return JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)),
  ) as unknown;
}
