import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCategoryCounts,
  generateExpandedCatalog,
  parseBulkCatalogText,
  sortCatalogItems,
} from './bulkCatalog';

test('generateExpandedCatalog creates 10,000 indexed entries rapidly across all categories', () => {
  const items = generateExpandedCatalog(10000);
  assert.equal(items.length, 10000);
  const counts = computeCategoryCounts(items);
  assert.equal(counts.all, 10000);
  assert.ok(counts['homebrew-games'] > 500);
  assert.ok(counts.retro > 3000);
  assert.ok(counts.classics > 1500);
  assert.ok(counts.apps > 500);
  assert.ok(counts.themes > 500);
});

test('sortCatalogItems orders 10,000 items cleanly by size and title', () => {
  const items = generateExpandedCatalog(10000);
  const bySizeAsc = sortCatalogItems(items, 'size-asc');
  assert.ok(bySizeAsc[0].sizeMb <= bySizeAsc[bySizeAsc.length - 1].sizeMb);

  const byTitleAsc = sortCatalogItems(items, 'title-asc');
  assert.ok(byTitleAsc[0].title.localeCompare(byTitleAsc[byTitleAsc.length - 1].title) <= 0);
});

test('parseBulkCatalogText parses CSV and TSV repository feeds', () => {
  const csv = [
    'title,titleId,category,region,formats,sizeMb',
    'OpenTyrian PS3,TYRN00001,homebrew-games,ALL,PKG|ISO,28',
    'RetroArch Pack,RARCH0002,retro,EUR,PKG|ROM,190',
  ].join('\n');

  const csvRes = parseBulkCatalogText(csv, 'csv-test');
  assert.equal(csvRes.ok, true);
  if (csvRes.ok) {
    assert.equal(csvRes.detectedFormat, 'csv');
    assert.equal(csvRes.items.length, 2);
    assert.deepEqual(csvRes.items[0].formats, ['PKG', 'ISO']);
    assert.equal(csvRes.items[1].category, 'retro');
  }

  const tsv = 'NPEB00123\tEU\tHomebrew Demo Pack\thttp://example.invalid/demo.pkg\t\tCID\t2025-01-01\t104857600';
  const tsvRes = parseBulkCatalogText(tsv, 'tsv-test');
  assert.equal(tsvRes.ok, true);
  if (tsvRes.ok) {
    assert.equal(tsvRes.detectedFormat, 'tsv');
    assert.equal(tsvRes.items[0].titleId, 'NPEB00123');
    assert.equal(tsvRes.items[0].region, 'EUR');
    assert.equal(tsvRes.items[0].sizeMb, 100);
    assert.equal(tsvRes.items[0].downloadUrl, 'http://example.invalid/demo.pkg');
  }
});
