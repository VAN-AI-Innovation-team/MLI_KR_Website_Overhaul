import worker from './worker.js';

// This entry point is loaded by the isolated local simulator only.
export default {
  fetch(request, env) {
    return worker.fetch(request, {
      ...env,
      AI: {
        async run(model, input) {
          const reply = await env.GUIDE_FIXTURE.fetch('http://guide-fixture/', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model, input }),
          });
          if (!reply.ok) throw Object.assign(new Error('Fixture unavailable'), { status: reply.status });
          return reply.json();
        },
      },
    });
  },
};
