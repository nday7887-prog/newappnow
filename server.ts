import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const port = Number(process.env.PORT) || 3000;
const distDir = path.resolve(__dirname, 'dist');
const distIndexPath = path.join(distDir, 'index.html');

const DEFAULT_APP_TITLE = 'ប្រព័ន្ធចុះវត្តមានឌីជីថល - Digital Attendance';
const DEFAULT_APP_DESC =
  'ប្រព័ន្ធចុះវត្តមានឌីជីថល កត់ត្រាហត្ថលេខា បង្កើត QR Code ចែករំលែក និងទាញយករបាយការណ៍ PDF / Word / Excel ជាមួយការរក្សាទុកលើ Cloud។';

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSafeOrigin(req: express.Request): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim();
  const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : req.protocol;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${port}`)
    .split(',')[0]
    .trim()
    .replace(/[^\w.:-]/g, '');
  return `${proto}://${host}`;
}

export function injectSocialMetaTags(
  html: string,
  opts: {
    origin: string;
    pageUrl: string;
    title?: string;
    location?: string;
    date?: string;
  }
): string {
  const rawTitle = (opts.title || '').trim().slice(0, 140);
  const rawLocation = (opts.location || '').trim().slice(0, 120);
  const rawDate = (opts.date || '').trim().slice(0, 80);

  const shareTitle = rawTitle ? `${rawTitle} | ${DEFAULT_APP_TITLE}` : DEFAULT_APP_TITLE;
  const detailParts: string[] = [];
  if (rawLocation) detailParts.push(`📍 ${rawLocation}`);
  if (rawDate) detailParts.push(`📅 ${rawDate}`);
  const shareDescription =
    detailParts.length > 0 ? `${detailParts.join(' · ')} — ${DEFAULT_APP_TITLE}` : DEFAULT_APP_DESC;

  const cleanOrigin = opts.origin.replace(/\/+$/, '');
  const ogImageUrl = `${cleanOrigin}/og-share.png`;
  const safePageUrl = /^https?:\/\//i.test(opts.pageUrl) ? opts.pageUrl : `${cleanOrigin}/`;

  const eTitle = escapeHtmlAttr(shareTitle);
  const eDesc = escapeHtmlAttr(shareDescription);
  const eImg = escapeHtmlAttr(ogImageUrl);
  const eUrl = escapeHtmlAttr(safePageUrl);

  const replaceMeta = (input: string, regex: RegExp, replacement: string) =>
    regex.test(input) ? input.replace(regex, replacement) : input;

  let out = html;
  out = replaceMeta(out, /<title>[\s\S]*?<\/title>/i, `<title>${eTitle}</title>`);
  out = replaceMeta(
    out,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${eDesc}" />`
  );
  out = replaceMeta(
    out,
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${eUrl}" />`
  );
  out = replaceMeta(
    out,
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${eTitle}" />`
  );
  out = replaceMeta(
    out,
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${eDesc}" />`
  );
  out = replaceMeta(
    out,
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image" content="${eImg}" />`
  );
  out = replaceMeta(
    out,
    /<meta\s+property="og:image:secure_url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image:secure_url" content="${eImg}" />`
  );
  out = replaceMeta(
    out,
    /<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image:alt" content="${eTitle}" />`
  );
  out = replaceMeta(
    out,
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${eTitle}" />`
  );
  out = replaceMeta(
    out,
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${eDesc}" />`
  );
  out = replaceMeta(
    out,
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image" content="${eImg}" />`
  );
  return out;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.get('/healthz', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  if (fs.existsSync(distIndexPath)) {
    const templateHtml = fs.readFileSync(distIndexPath, 'utf8');

    const sendDynamicIndex = (req: express.Request, res: express.Response) => {
      const origin = getSafeOrigin(req);
      const qTitle = typeof req.query.title === 'string' ? req.query.title : '';
      const qLocation = typeof req.query.location === 'string' ? req.query.location : '';
      const qDate = typeof req.query.date === 'string' ? req.query.date : '';
      const html = injectSocialMetaTags(templateHtml, {
        origin,
        pageUrl: `${origin}${req.originalUrl}`,
        title: qTitle,
        location: qLocation,
        date: qDate,
      });
      res.setHeader('Cache-Control', 'no-cache');
      res.status(200).type('html').send(html);
    };

    app.get('/', sendDynamicIndex);
    app.get('/index.html', sendDynamicIndex);

    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
      })
    );

    app.get('*', sendDynamicIndex);
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
