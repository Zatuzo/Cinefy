import { detectCSVEncoding } from './letterboxdCsv.js';

export class CSVEncodingError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'CSVEncodingError';
  }
}

/**
 * Decode a ReadableStream of CSV bytes incrementally.
 *
 * UTF-8 is the default; UTF-8, UTF-16LE and UTF-16BE byte-order marks are
 * recognized. Invalid byte sequences fail explicitly instead of being
 * silently replaced with the Unicode replacement character.
 *
 * @param {ReadableStream<Uint8Array>} stream
 * @param {(byteCount: number) => void} [onBytes]
 * @returns {AsyncGenerator<string>}
 */
export async function* decodeCSVByteStream(stream, onBytes = () => {}) {
  const reader = stream.getReader();
  try {
    const prefix = [];
    let prefixLength = 0;
    let ended = false;
    while (prefixLength < 3) {
      const { value, done } = await reader.read();
      if (done) {
        ended = true;
        break;
      }
      prefix.push(value);
      prefixLength += value.byteLength;
    }

    const firstBytes = new Uint8Array(prefixLength);
    let offset = 0;
    prefix.forEach((chunk) => {
      firstBytes.set(chunk, offset);
      offset += chunk.byteLength;
    });
    const { encoding, bomLength } = detectCSVEncoding(firstBytes);
    let decoder;
    try {
      decoder = new TextDecoder(encoding, { fatal: true });
    } catch (error) {
      throw new CSVEncodingError('CSV encoding is unsupported.', { cause: error });
    }
    const decode = (bytes, options) => {
      try {
        return decoder.decode(bytes, options);
      } catch (error) {
        throw new CSVEncodingError('CSV contains invalid encoded bytes.', { cause: error });
      }
    };
    if (prefixLength > bomLength) {
      const bytes = firstBytes.subarray(bomLength);
      onBytes(bytes.byteLength);
      const text = decode(bytes, { stream: true });
      if (text) yield text;
    }

    while (!ended) {
      const { value, done } = await reader.read();
      if (done) break;
      onBytes(value.byteLength);
      const text = decode(value, { stream: true });
      if (text) yield text;
    }
    const finalText = decode();
    if (finalText) yield finalText;
  } finally {
    reader.releaseLock();
  }
}
