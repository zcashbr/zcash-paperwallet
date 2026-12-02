// Where the end-to-end tests serve and open the site.
//
// 4173 unless PW_PORT says otherwise. A developer machine may already have
// something else on that port, and the tests must not be pointed at it:
// they would be measuring another site.

const DEFAULT_PORT = 4173;

function readPort(value) {
  if (value === undefined || value === '') return DEFAULT_PORT;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`PW_PORT must be a port from 1024 to 65535, got "${value}"`);
  }
  return port;
}

const PORT = readPort(process.env.PW_PORT);
const ORIGIN = `http://127.0.0.1:${PORT}`;

module.exports = { DEFAULT_PORT, PORT, ORIGIN, readPort };
