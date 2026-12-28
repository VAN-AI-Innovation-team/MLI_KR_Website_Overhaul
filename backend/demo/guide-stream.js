export async function consumeEvents(response, handle) {
  if (!response.ok || !response.body || !response.headers.get('content-type')?.startsWith('text/event-stream')) throw new Error('Invalid stream');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let completed = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) !== -1) {
        const packet = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const type = packet.match(/^event: ([a-z]+)$/m)?.[1];
        const data = packet.match(/^data: (.+)$/m)?.[1];
        if (!type || !data) continue;
        if (type === 'error') throw new Error('Guide error');
        if (type === 'done') completed = true;
        handle(type, JSON.parse(data));
      }
      if (done) break;
    }
    if (!completed) throw new Error('Incomplete stream');
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
