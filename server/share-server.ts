import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { networkInterfaces } from "node:os";
import { extname } from "node:path";
import { VIDEO_EXTENSIONS } from "../shared/formats";

const LINK_TTL_MS = 60 * 60 * 1000;
const MIME: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  ogv: "video/ogg",
};

interface Link {
  path: string;
  expires: number;
}

/** A lazily started HTTP server that streams shared videos, with Range support so seeking works. */
export class ShareServer {
  private server: Server | null = null;
  private port = 0;
  private readonly links = new Map<string, Link>();

  async share(path: string) {
    const ext = extname(path).slice(1).toLowerCase();
    if (!(VIDEO_EXTENSIONS as readonly string[]).includes(ext)) throw new Error("Only video files can be shared.");
    const info = await stat(path);
    if (!info.isFile()) throw new Error("Not a file.");
    await this.start();
    this.prune();
    const token = randomBytes(24).toString("base64url");
    const expires = Date.now() + LINK_TTL_MS;
    this.links.set(token, { path, expires });
    const name = encodeURIComponent(path.slice(path.lastIndexOf("/") + 1));
    const urls = lanAddresses().map(({ address, label }) => ({
      url: `http://${address}:${this.port}/v/${token}/${name}`,
      label,
    }));
    if (urls.length === 0) throw new Error("This computer has no local network address.");
    return { urls, expiresAt: new Date(expires).toISOString() };
  }

  close() {
    this.links.clear();
    this.server?.close();
    this.server = null;
  }

  private prune() {
    const now = Date.now();
    for (const [token, link] of this.links) if (link.expires < now) this.links.delete(token);
  }

  private start(): Promise<void> {
    if (this.server) return Promise.resolve();
    const server = createServer((req, res) => {
      const match = /^\/v\/([A-Za-z0-9_-]+)\//.exec(req.url ?? "");
      const link = match ? this.links.get(match[1]) : undefined;
      if (!link || link.expires < Date.now() || (req.method !== "GET" && req.method !== "HEAD")) {
        res.writeHead(404).end();
        return;
      }
      void stat(link.path)
        .then((info) => {
          const type = MIME[extname(link.path).slice(1).toLowerCase()] ?? "application/octet-stream";
          const size = info.size;
          const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
          let start = 0;
          let end = size - 1;
          if (range) {
            if (range[1]) start = Number(range[1]);
            if (range[2]) end = range[1] ? Math.min(Number(range[2]), size - 1) : size - 1;
            if (!range[1] && range[2]) start = Math.max(0, size - Number(range[2]));
            if (start > end || start >= size) {
              res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
              return;
            }
          }
          const headers = {
            "Content-Type": type,
            "Content-Length": String(end - start + 1),
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
          };
          res.writeHead(range ? 206 : 200, headers);
          if (req.method === "HEAD") return void res.end();
          createReadStream(link.path, { start, end }).on("error", () => res.destroy()).pipe(res);
        })
        .catch(() => res.writeHead(404).end());
    });
    this.server = server;
    return new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "0.0.0.0", () => {
        const address = server.address();
        this.port = typeof address === "object" && address ? address.port : 0;
        console.log(`video share server listening on port ${this.port}`);
        resolve();
      });
    });
  }
}

/** Private IPv4 addresses, Wi-Fi/Ethernet first, then Tailscale (100.64.0.0/10). */
function lanAddresses() {
  const found: { address: string; label: string; rank: number }[] = [];
  for (const [name, entries] of Object.entries(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family !== "IPv4" || entry.internal) continue;
      const [a, b] = entry.address.split(".").map(Number);
      const tailscale = a === 100 && b >= 64 && b < 128;
      const lan = a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b < 32);
      if (!tailscale && !lan) continue;
      const wifi = name.startsWith("en") || name.startsWith("eth") || name.startsWith("wl");
      found.push({
        address: entry.address,
        label: tailscale ? `Tailscale (${entry.address})` : `${wifi ? "Local network" : name} (${entry.address})`,
        rank: tailscale ? 2 : wifi ? 0 : 1,
      });
    }
  }
  return found.sort((x, y) => x.rank - y.rank);
}
