// Loaded with `node --import` before cli.js: answers from ANSWER, no network.
const { status, body, tty } = JSON.parse(process.env.ANSWER);
process.stdout.isTTY = tty;
globalThis.fetch = async (url) => {
  process.stderr.write(`GET ${url}\n`);
  return new Response(JSON.stringify(body), { status });
};
