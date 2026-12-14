import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { INITIAL_CATALOG } from './src/data/catalog';
import { generateExpandedCatalog } from './src/utils/bulkCatalog';
import { buildAutoBuildPkgFromCatalog } from './src/utils/packageBuilder';
import { inspectAutoPkgEntries } from './src/utils/pkgPacker';
import type { CatalogItem, GitHubProjectConfig } from './src/types/ps3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_WEBMAN_PREFIXES = [
  '/cpursx.ps3',
  '/mount.ps3',
  '/led.ps3',
  '/syscall.ps3mapi',
  '/install.ps3',
  '/restart.ps3',
  '/shutdown.ps3',
  '/pad.ps3',
  '/popup.ps3',
];

function isPrivateLanIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return false;

  const [a, b] = nums;
  if (a === 10) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function isAllowedWebmanPath(cmdPath: string): boolean {
  if (!cmdPath.startsWith('/') || cmdPath.includes('..') || cmdPath.includes('\r') || cmdPath.includes('\n')) {
    return false;
  }
  return ALLOWED_WEBMAN_PREFIXES.some((prefix) => cmdPath.startsWith(prefix));
}

function isPublicHttpUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'رابط غير صالح.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'يُسمح فقط ببروتوكول HTTP أو HTTPS.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.startsWith('127.') ||
    host.startsWith('169.254.') ||
    isPrivateLanIpv4(host)
  ) {
    return { ok: false, error: 'لا يُسمح بجلب الروابط من عناوين الشبكة الداخلية أو المحجوزة.' };
  }
  return { ok: true, url: parsed };
}

const SUPPORTED_EXT_MAP: Record<
  string,
  { format: 'PKG' | 'ISO' | 'ROM' | 'PS2BIN'; category: 'homebrew-games' | 'retro' | 'classics' | 'apps'; systemLabel: string }
> = {
  '.pkg': { format: 'PKG', category: 'apps', systemLabel: 'PS3 PKG Package' },
  '.iso': { format: 'ISO', category: 'homebrew-games', systemLabel: 'PS3 / Optical ISO' },
  '.cso': { format: 'ISO', category: 'classics', systemLabel: 'PSP Compressed ISO' },
  '.bin': { format: 'PS2BIN', category: 'classics', systemLabel: 'PS1 / PS2 Binary' },
  '.nes': { format: 'ROM', category: 'retro', systemLabel: 'NES / Famicom' },
  '.sfc': { format: 'ROM', category: 'retro', systemLabel: 'SNES / Super Famicom' },
  '.smc': { format: 'ROM', category: 'retro', systemLabel: 'SNES / Super Famicom' },
  '.gba': { format: 'ROM', category: 'retro', systemLabel: 'Game Boy Advance' },
  '.gbc': { format: 'ROM', category: 'retro', systemLabel: 'Game Boy Color' },
  '.gb': { format: 'ROM', category: 'retro', systemLabel: 'Game Boy' },
  '.md': { format: 'ROM', category: 'retro', systemLabel: 'Sega Mega Drive' },
  '.gen': { format: 'ROM', category: 'retro', systemLabel: 'Sega Genesis' },
  '.zip': { format: 'ROM', category: 'retro', systemLabel: 'Arcade / Retro Archive' },
  '.7z': { format: 'ROM', category: 'retro', systemLabel: 'Compressed Retro ROM' },
};

async function scanPs3Folder(rootDir: string, maxItems: number) {
  const results: Array<{
    id: string;
    title: string;
    titleAr: string;
    titleId: string;
    category: 'homebrew-games' | 'retro' | 'classics' | 'apps';
    systemLabel: string;
    region: 'ALL';
    formats: Array<'PKG' | 'ISO' | 'JB' | 'ROM' | 'PS2BIN'>;
    firmware: 'CFW & HEN';
    sizeMb: number;
    version: string;
    streamable: boolean;
    coverAccent: string;
    summaryAr: string;
    sourceNote: string;
    defaultMods: [];
  }> = [];

  async function walk(dir: string, depth: number) {
    if (depth > 3 || results.length >= maxItems) return;
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (results.length >= maxItems) break;
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);

      if (entry.isDirectory()) {
        const jbSfo = path.join(fullPath, 'PS3_GAME', 'PARAM.SFO');
        if (fs.existsSync(jbSfo)) {
          const idNum = String(results.length + 1).padStart(5, '0');
          results.push({
            id: `local-jb-${results.length + 1}`,
            title: entry.name,
            titleAr: entry.name,
            titleId: `JB${idNum.slice(-5)}00`,
            category: 'homebrew-games',
            systemLabel: 'PS3 JB Folder',
            region: 'ALL',
            formats: ['JB'],
            firmware: 'CFW & HEN',
            sizeMb: 512,
            version: '01.00',
            streamable: true,
            coverAccent: '#2563EB',
            summaryAr: `مجلد JB محلي ممسوح من: ${fullPath}`,
            sourceNote: `مسح مجلد محلي (${fullPath})`,
            defaultMods: [],
          });
          continue;
        }
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        const meta = SUPPORTED_EXT_MAP[ext];
        if (!meta) continue;

        let sizeMb = 16;
        try {
          const st = await fs.promises.stat(fullPath);
          sizeMb = Math.max(1, Math.round(st.size / (1024 * 1024)));
        } catch {
          // keep default size
        }

        const upperDir = path.basename(dir).toUpperCase();
        const category =
          upperDir.includes('PS2') || upperDir.includes('PSX') || upperDir.includes('PSP')
            ? 'classics'
            : meta.category;
        const baseName = path.basename(entry.name, ext);
        const idNum = String(results.length + 1).padStart(5, '0');

        results.push({
          id: `local-${results.length + 1}`,
          title: baseName,
          titleAr: baseName,
          titleId: `LOCL${idNum}`,
          category,
          systemLabel: meta.systemLabel,
          region: 'ALL',
          formats: [meta.format],
          firmware: 'CFW & HEN',
          sizeMb,
          version: '01.00',
          streamable: meta.format !== 'PKG',
          coverAccent: meta.format === 'ROM' ? '#D97706' : '#2563EB',
          summaryAr: `ملف محلي ممسوح من القرص (${meta.format}) جاهز للبث عبر ps3netsrv.`,
          sourceNote: fullPath,
          defaultMods: [],
        });
      }
    }
  }

  await walk(rootDir, 0);
  return results;
}

const DEFAULT_PROJECT_CONFIG: GitHubProjectConfig = {
  repoName: 'cellxmb-ps3-pkg',
  appName: 'CellXMB Studio',
  titleId: 'CELLXMB01',
  version: '01.00',
  firmwareTarget: 'CFW & HEN Universal',
  defaultRepoUrl: 'https://raw.githubusercontent.com/your-user/your-repo/main/repos.example.json',
  includeNetsrvClient: true,
  includeWebmanBridge: true,
  includeSfoPatcher: true,
  includeRetroLauncher: true,
  includeThemeEngine: true,
};

interface CachedAutoBuild {
  filename: string;
  bytes: Uint8Array;
  repoCacheJson: string;
  sha1Hex: string;
  trailerSha1Hex: string;
  catalogCount: number;
  itemCount: number;
  hasEboot: boolean;
  revision: 'debug' | 'retail';
  builtAt: string;
  entries: Array<{ path: string; sizeBytes: number; flagsHex: string; isDir: boolean; isExec: boolean }>;
}

let cachedAutoBuild: CachedAutoBuild | null = null;
const SERVER_BUILTIN_10K = generateExpandedCatalog(10000, 'builtin-scale-10k');

function runServerAutoPkgBuild(params: {
  config?: Partial<GitHubProjectConfig>;
  accentHex?: string;
  revision?: 'debug' | 'retail';
  includeBuiltins?: boolean;
  customItems?: CatalogItem[];
  ebootBytes?: Uint8Array;
}): CachedAutoBuild {
  const mergedConfig: GitHubProjectConfig = {
    ...DEFAULT_PROJECT_CONFIG,
    ...(params.config ?? {}),
  };
  const includeBuiltins = params.includeBuiltins !== false;
  const customList = Array.isArray(params.customItems) ? params.customItems : [];
  const items = includeBuiltins
    ? [...customList, ...INITIAL_CATALOG, ...SERVER_BUILTIN_10K]
    : customList.length > 0
    ? customList
    : INITIAL_CATALOG;

  const built = buildAutoBuildPkgFromCatalog(
    items,
    mergedConfig,
    params.accentHex || '#2563EB',
    {
      revision: params.revision === 'retail' ? 'retail' : 'debug',
      ebootBytes: params.ebootBytes,
      includeFullCatalog: true,
    }
  );
  const verified = inspectAutoPkgEntries(built.bytes);

  const cached: CachedAutoBuild = {
    filename: built.filename,
    bytes: built.bytes,
    repoCacheJson: built.repoCacheJson,
    sha1Hex: built.sha1Hex,
    trailerSha1Hex: built.trailerSha1Hex,
    catalogCount: built.catalogCount,
    itemCount: built.itemCount,
    hasEboot: built.hasEboot,
    revision: built.revision,
    builtAt: new Date().toISOString(),
    entries: built.entries,
  };
  if (!verified.valid || !verified.trailerSha1Valid) {
    throw new Error('PKG self-verification failed after build.');
  }
  cachedAutoBuild = cached;
  return cached;
}

async function startServer() {
  const app = express();
  const largeJsonParser = express.json({ limit: '12mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/pkg/auto-build') {
      return largeJsonParser(req, res, next);
    }
    return express.json({ limit: '128kb' })(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'cellxmb-ps3-bridge' });
  });

  app.post('/api/pkg/auto-build', (req, res) => {
    try {
      const body = req.body ?? {};
      let ebootBytes: Uint8Array | undefined;
      if (typeof body.ebootBase64 === 'string' && body.ebootBase64.trim().length > 0) {
        const buf = Buffer.from(body.ebootBase64.trim(), 'base64');
        if (buf.length > 8 * 1024 * 1024) {
          res.status(413).json({ ok: false, error: 'حجم ملف EBOOT.BIN يتجاوز الحد الأقصى (8 ميجابايت).' });
          return;
        }
        ebootBytes = new Uint8Array(buf);
      }

      const started = Date.now();
      const built = runServerAutoPkgBuild({
        config: body.config,
        accentHex: typeof body.accentHex === 'string' ? body.accentHex : '#2563EB',
        revision: body.revision === 'retail' ? 'retail' : 'debug',
        includeBuiltins: body.includeBuiltins !== false,
        customItems: Array.isArray(body.customItems) ? body.customItems.slice(0, 2000) : [],
        ebootBytes,
      });
      const durationMs = Math.max(1, Date.now() - started);

      res.json({
        ok: true,
        filename: built.filename,
        sizeBytes: built.bytes.length,
        sha1Hex: built.sha1Hex,
        trailerSha1Hex: built.trailerSha1Hex,
        catalogCount: built.catalogCount,
        itemCount: built.itemCount,
        hasEboot: built.hasEboot,
        revision: built.revision,
        builtAt: built.builtAt,
        durationMs,
        downloadUrl: '/api/pkg/latest.pkg',
        repoCacheUrl: '/api/pkg/repo_cache.json',
        entries: built.entries,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'فشل البناء التلقائي لحزمة PKG.',
      });
    }
  });

  app.get('/api/pkg/latest.pkg', (_req, res) => {
    const active = cachedAutoBuild ?? runServerAutoPkgBuild({});
    const safeName = active.filename.replace(/[^A-Za-z0-9_.-]/g, '_');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('X-PKG-SHA1', active.sha1Hex);
    res.send(Buffer.from(active.bytes));
  });

  app.get('/api/pkg/repo_cache.json', (_req, res) => {
    const active = cachedAutoBuild ?? runServerAutoPkgBuild({});
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.send(active.repoCacheJson);
  });

  app.get('/api/github/status', async (req, res) => {
    const rawRepo = typeof req.query?.repo === 'string' ? req.query.repo.trim() : '';
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(rawRepo)) {
      res.status(400).json({
        ok: false,
        error: 'أدخل اسم المستودع بصيغة owner/repo (مثل user/cellxmb-ps3-pkg).',
      });
      return;
    }

    try {
      const headers = {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'CellXMB-Studio-AutoBuilder',
      };
      const [relResp, runsResp] = await Promise.all([
        fetch(`https://api.github.com/repos/${rawRepo}/releases?per_page=3`, {
          headers,
          signal: AbortSignal.timeout(6000),
        }),
        fetch(`https://api.github.com/repos/${rawRepo}/actions/runs?per_page=3`, {
          headers,
          signal: AbortSignal.timeout(6000),
        }),
      ]);

      if (relResp.status === 404) {
        res.status(404).json({
          ok: false,
          error: `المستودع ${rawRepo} غير موجود أو خاص (Private).`,
        });
        return;
      }

      const releases = relResp.ok ? ((await relResp.json()) as Array<Record<string, unknown>>) : [];
      const runsPayload = runsResp.ok ? ((await runsResp.json()) as { workflow_runs?: Array<Record<string, unknown>> }) : {};
      const runs = Array.isArray(runsPayload.workflow_runs) ? runsPayload.workflow_runs : [];

      let pkgAsset: {
        name: string;
        size: number;
        downloadUrl: string;
        tagName: string;
        publishedAt: string;
      } | null = null;

      for (const rel of releases) {
        const assets = Array.isArray(rel.assets) ? (rel.assets as Array<Record<string, unknown>>) : [];
        const match = assets.find(
          (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.pkg')
        );
        if (match && typeof match.browser_download_url === 'string') {
          pkgAsset = {
            name: String(match.name),
            size: Number(match.size) || 0,
            downloadUrl: match.browser_download_url,
            tagName: String(rel.tag_name || 'latest'),
            publishedAt: String(rel.published_at || ''),
          };
          break;
        }
      }

      const latestRun = runs[0]
        ? {
            id: Number(runs[0].id) || 0,
            name: String(runs[0].name || 'Build PS3 Homebrew PKG'),
            status: String(runs[0].status || 'unknown'),
            conclusion: runs[0].conclusion ? String(runs[0].conclusion) : null,
            htmlUrl: String(runs[0].html_url || `https://github.com/${rawRepo}/actions`),
            updatedAt: String(runs[0].updated_at || ''),
          }
        : null;

      res.json({
        ok: true,
        repo: rawRepo,
        actionsUrl: `https://github.com/${rawRepo}/actions`,
        releasesUrl: `https://github.com/${rawRepo}/releases`,
        latestRun,
        pkgAsset,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: 'تعذر الاتصال بـ GitHub API حالياً. تحقق من الاتصال بالإنترنت.',
        detail: err instanceof Error ? err.message : 'GitHub API error',
      });
    }
  });

  app.post('/api/library/scan-folder', async (req, res) => {
    const rawFolder = typeof req.body?.folderPath === 'string' ? req.body.folderPath.trim() : '';
    const maxItems = Math.min(15000, Math.max(1, Number(req.body?.maxItems) || 15000));

    if (!rawFolder) {
      res.status(400).json({ ok: false, error: 'يرجى إدخال مسار المجلد المحلي المطلوب فحصه.' });
      return;
    }

    const resolved = path.resolve(rawFolder);
    if (
      resolved === '/' ||
      resolved.startsWith('/proc') ||
      resolved.startsWith('/sys') ||
      resolved.startsWith('/dev')
    ) {
      res.status(400).json({ ok: false, error: 'لا يُسمح بفحص مجلدات النظام المحمية.' });
      return;
    }

    try {
      const stat = await fs.promises.stat(resolved);
      if (!stat.isDirectory()) {
        res.status(400).json({ ok: false, error: 'المسار المحدد ليس مجلداً صالحاً.' });
        return;
      }
      const items = await scanPs3Folder(resolved, maxItems);
      res.json({ ok: true, folderPath: resolved, count: items.length, items });
    } catch {
      res.status(404).json({
        ok: false,
        error: 'المجلد غير موجود على الجهاز الذي يشغّل الخادم حالياً.',
      });
    }
  });

  app.post('/api/library/fetch-feed', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const check = isPublicHttpUrl(rawUrl);
    if (!check.ok) {
      res.status(400).json({ ok: false, error: check.error });
      return;
    }

    try {
      const response = await fetch(check.url.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        res.status(502).json({
          ok: false,
          error: `استجاب الخادم الخارجي برمز خطأ HTTP ${response.status}.`,
        });
        return;
      }
      const text = await response.text();
      if (text.length > 15 * 1024 * 1024) {
        res.status(413).json({
          ok: false,
          error: 'يتجاوز حجم الملف الحد الأقصى المسموح به (15 ميجابايت).',
        });
        return;
      }
      res.json({ ok: true, url: check.url.toString(), bytes: text.length, content: text });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: 'تعذر جلب القائمة من الرابط المحدد. تأكد من اتصالك بالإنترنت وصحة الرابط.',
        detail: err instanceof Error ? err.message : 'Fetch error',
      });
    }
  });

  app.post('/api/ps3/webman', async (req, res) => {
    const ip = typeof req.body?.ip === 'string' ? req.body.ip.trim() : '';
    const commandPath = typeof req.body?.path === 'string' ? req.body.path.trim() : '';

    if (!isPrivateLanIpv4(ip)) {
      res.status(400).json({
        reachable: false,
        error: 'عنوان IP غير صالح. يُسمح فقط بعناوين الشبكة المحلية (مثل 192.168.x.x أو 10.x.x.x).',
      });
      return;
    }

    if (!isAllowedWebmanPath(commandPath)) {
      res.status(400).json({
        reachable: false,
        error: 'أمر webMAN غير مصرح به.',
      });
      return;
    }

    const targetUrl = `http://${ip}${commandPath}`;
    try {
      const response = await fetch(targetUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(2500),
      });
      const text = await response.text();
      res.json({
        reachable: true,
        status: response.status,
        url: targetUrl,
        preview: text.slice(0, 400),
      });
    } catch (err) {
      res.status(200).json({
        reachable: false,
        url: targetUrl,
        error:
          'تعذر الوصول إلى جهاز PS3 على هذه الشبكة (طبيعي عند التشغيل السحابي؛ يعمل عند تشغيل التطبيق محلياً على نفس شبكة الواي فاي مع تفعيل webMAN MOD).',
        detail: err instanceof Error ? err.message : 'Connection timeout',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist'));
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`CellXMB Studio server running on http://0.0.0.0:${port}`);
  });
}

startServer();
