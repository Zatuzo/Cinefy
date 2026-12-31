import test from 'node:test';
import assert from 'node:assert/strict';
import { createCSVParser, parseAndValidateCSVChunks } from './letterboxdCsv.js';
import { CSVEncodingError, decodeCSVByteStream } from './csvStream.js';

function streamFromBytes(bytes, chunkSize = 1) {
  return new ReadableStream({
    start(controller) {
      for (let index = 0; index < bytes.length; index += chunkSize) {
        controller.enqueue(bytes.subarray(index, index + chunkSize));
      }
      controller.close();
    }
  });
}

async function decode(bytes) {
  const text = [];
  for await (const chunk of decodeCSVByteStream(streamFromBytes(bytes))) text.push(chunk);
  return text.join('');
}

test('parses quoted fields and escaped quotes across chunk boundaries', () => {
  const parser = createCSVParser();
  ['Name,Review\r', '\n"Amélie","A ""great"" film"\r', '\n'].forEach((chunk) => parser.write(chunk));
  const { records, issues } = parser.finish();

  assert.deepEqual(issues, []);
  assert.deepEqual(records.map(({ values }) => values), [
    ['Name', 'Review'],
    ['Amélie', 'A "great" film']
  ]);
});

test('reports malformed row shapes and missing required row values', () => {
  const result = parseAndValidateCSVChunks([
    'Name,Year\n',
    'Valid Film,2001\n',
    'Wrong Shape\n',
    ',2002\n'
  ], 'diary.csv');

  assert.deepEqual(result.rows, [{ Name: 'Valid Film', Year: '2001' }]);
  assert.deepEqual(result.issues.map(({ type, line }) => [type, line]), [
    ['row-shape', 3],
    ['row-validation', 4]
  ]);
});

test('reports malformed quoting and skips the affected row', () => {
  const result = parseAndValidateCSVChunks([
    'Name,Year\n',
    'Bad" Film,1999\n',
    'Valid Film,2000\n'
  ], 'diary.csv');

  assert.deepEqual(result.rows, [{ Name: 'Valid Film', Year: '2000' }]);
  assert.ok(result.issues.some((issue) =>
    issue.type === 'malformed-quote' && issue.line === 2
  ));
});

test('reports missing schema columns and empty files', () => {
  const schemaResult = parseAndValidateCSVChunks(['Title,Year\nFilm,2000\n'], 'diary.csv');
  assert.equal(schemaResult.rows.length, 0);
  assert.ok(schemaResult.issues.some((issue) =>
    issue.type === 'schema' && issue.message.includes('Name')
  ));

  const emptyResult = parseAndValidateCSVChunks(['\uFEFF', '\r\n'], 'watchlist.csv');
  assert.deepEqual(emptyResult.rows, []);
  assert.equal(emptyResult.issues[0].type, 'empty-file');
});

test('decodes UTF-8 BOM and both UTF-16 byte orders incrementally', async () => {
  const utf8 = new TextEncoder().encode('\uFEFFName,Review\nFilm,Café');
  assert.equal(await decode(utf8), 'Name,Review\nFilm,Café');

  const text = 'Name,Review\nFilm,Café';
  const codeUnits = [...text].map((character) => character.charCodeAt(0));
  const littleEndian = Uint8Array.from([0xff, 0xfe, ...codeUnits.flatMap((unit) => [unit & 0xff, unit >> 8])]);
  const bigEndian = Uint8Array.from([0xfe, 0xff, ...codeUnits.flatMap((unit) => [unit >> 8, unit & 0xff])]);
  assert.equal(await decode(littleEndian), text);
  assert.equal(await decode(bigEndian), text);
});

test('rejects invalid UTF-8 rather than silently replacing bytes', async () => {
  await assert.rejects(
    decode(Uint8Array.from([0x4e, 0x61, 0x6d, 0x65, 0xff])),
    CSVEncodingError
  );
});
