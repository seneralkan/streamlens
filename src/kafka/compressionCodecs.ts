import { CompressionCodecs, CompressionTypes } from "kafkajs";
import SnappyJS from "snappyjs";

/**
 * Registers additional pure-JS compression codecs with KafkaJS. gzip and none
 * are built in; this adds Snappy via the pure-JS `snappyjs` library so no
 * native modules are required. Call once at extension activation before any
 * producer/consumer runs — the codecs are shared process-wide and are needed on
 * both the produce (compress) and consume (decompress) paths.
 *
 * LZ4 and ZSTD are intentionally not registered: the maintained codecs pull in
 * native or external-wasm dependencies, which conflict with this project's
 * pure-JS, single-bundle design.
 */
export function registerCompressionCodecs(): void {
  CompressionCodecs[CompressionTypes.Snappy] = () => ({
    async compress(encoder: { buffer: Buffer }): Promise<Buffer> {
      return Buffer.from(SnappyJS.compress(encoder.buffer));
    },
    async decompress(buffer: Buffer): Promise<Buffer> {
      return Buffer.from(SnappyJS.uncompress(buffer));
    },
  });
}
