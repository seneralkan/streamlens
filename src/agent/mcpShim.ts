/**
 * stdio MCP entry point (`dist/mcp.js`). Relays newline-delimited JSON-RPC
 * between the MCP client and the StreamLens extension host over the private
 * socket named in the env. Has no Kafka code of its own.
 */
import * as net from "net";

const socketPath = process.env.STREAMLENS_MCP_SOCKET;
const token = process.env.STREAMLENS_MCP_TOKEN;

if (!socketPath || !token) {
  process.stderr.write(
    "streamlens-mcp: start it from the StreamLens VS Code extension (headless mode is not available yet).\n"
  );
  process.exit(1);
}

const socket = net.connect(socketPath, () => {
  socket.write(token + "\n");
  process.stdin.pipe(socket);
  socket.pipe(process.stdout);
});
socket.on("error", (err) => {
  process.stderr.write(`streamlens-mcp: cannot reach VS Code (${err.message}). Is the window still open?\n`);
  process.exit(1);
});
socket.on("close", () => process.exit(0));
process.stdin.on("end", () => socket.end());
