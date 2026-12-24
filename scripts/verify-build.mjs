// filepath: /scripts/verify-build.mjs
import fs from 'node:fs';
import path from 'node:path';

const MIN_BYTES = 10 * 1024;
const MAX_BYTES = 250 * 1024;
const ROOT_DIR = process.cwd();
const SRC_DIR = path.resolve(ROOT_DIR, 'src');
const STYLES_PATH = path.resolve(SRC_DIR, 'styles.css');
const DOCS_DIR = path.resolve(ROOT_DIR, 'docs');
const INDEX_HTML_PATH = path.join(DOCS_DIR, 'index.html');
const NOJEKYLL_PATH = path.join(DOCS_DIR, '.nojekyll');
const PKG_PATH = path.resolve(ROOT_DIR, 'package.json');
const GITIGNORE_PATH = path.resolve(ROOT_DIR, '.gitignore');

const checks = [];
const errors = [];

function pass(message) {
  checks.push(`PASS: ${message}`);
}

function fail(message) {
  errors.push(`FAIL: ${message}`);
}

function walkFilesRecursive(dirPath, collected = []) {
  if (!fs.existsSync(dirPath)) return collected;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFilesRecursive(fullPath, collected);
    } else if (entry.isFile()) {
      collected.push(fullPath);
    }
  }
  return collected;
}

// 1. package.json: type=module, scripts dev/build/preview/verify, sin three
if (!fs.existsSync(PKG_PATH)) {
  fail('package.json no existe.');
} else {
  const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
  const requiredScripts = ['dev', 'build', 'preview', 'verify'];
  const missingScripts = requiredScripts.filter(
    (key) => !pkg.scripts || typeof pkg.scripts[key] !== 'string'
  );
  const hasThreeDep = Boolean(
    pkg.dependencies && Object.prototype.hasOwnProperty.call(pkg.dependencies, 'three')
  );
  const hasThreeDev = Boolean(
    pkg.devDependencies && Object.prototype.hasOwnProperty.call(pkg.devDependencies, 'three')
  );

  if (pkg.type !== 'module') {
    fail('package.json debe definir "type": "module".');
  } else if (missingScripts.length > 0) {
    fail(`package.json no contiene los scripts obligatorios: ${missingScripts.join(', ')}.`);
  } else if (hasThreeDep || hasThreeDev) {
    fail('package.json contiene "three" en dependencies o devDependencies.');
  } else {
    pass('package.json válido (ESM, 4 scripts obligatorios y sin "three").');
  }
}

// 2. Auditoría recursiva de src/: prohibido shadowBlur, .filter =, .roundRect(
if (!fs.existsSync(SRC_DIR)) {
  fail('El directorio src/ no existe.');
} else {
  const srcFiles = walkFilesRecursive(SRC_DIR);
  const forbiddenPatterns = [
    { name: 'shadowBlur', regex: /\bshadowBlur\b/ },
    { name: '.filter =', regex: /\.filter\s*=/ },
    { name: '.roundRect(', regex: /\.roundRect\s*\(/ },
  ];
  const srcViolations = [];
  for (const filePath of srcFiles) {
    const content = fs.readFileSync(filePath, 'utf8');
    const relPath = path.relative(ROOT_DIR, filePath);
    for (const rule of forbiddenPatterns) {
      if (rule.regex.test(content)) {
        srcViolations.push(`${relPath} (${rule.name})`);
      }
    }
  }
  if (srcViolations.length > 0) {
    fail(`Patrones prohibidos encontrados en src/: ${srcViolations.join(', ')}`);
  } else {
    pass(`Auditoría recursiva de src/ limpia (${srcFiles.length} archivos verificados).`);
  }
}

// 3. src/styles.css NO debe contener filter: ni backdrop-filter:
if (!fs.existsSync(STYLES_PATH)) {
  fail('src/styles.css no existe.');
} else {
  const cssContent = fs.readFileSync(STYLES_PATH, 'utf8');
  if (/\b(backdrop-)?filter\s*:/i.test(cssContent)) {
    fail('src/styles.css contiene filter: o backdrop-filter: prohibido.');
  } else {
    pass('src/styles.css sin filter: ni backdrop-filter:.');
  }
}

// 4. docs/ contiene ÚNICAMENTE index.html y .nojekyll
if (!fs.existsSync(DOCS_DIR) || !fs.statSync(DOCS_DIR).isDirectory()) {
  fail('El directorio docs/ no existe.');
} else {
  const entries = fs.readdirSync(DOCS_DIR).sort();
  const expected = ['.nojekyll', 'index.html'];
  const exactMatch =
    entries.length === expected.length &&
    entries.every((entry, idx) => entry === expected[idx]);
  if (!exactMatch) {
    fail(`docs/ debe contener únicamente ${expected.join(', ')}. Encontrado: [${entries.join(', ')}]`);
  } else {
    pass('docs/ contiene únicamente index.html y .nojekyll.');
  }
}

// 5. docs/index.html existe y pesa entre 10 KB y 250 KB
let htmlContent = '';
if (!fs.existsSync(INDEX_HTML_PATH)) {
  fail('docs/index.html no existe.');
} else {
  const sizeBytes = fs.statSync(INDEX_HTML_PATH).size;
  const sizeKB = (sizeBytes / 1024).toFixed(2);
  if (sizeBytes < MIN_BYTES || sizeBytes > MAX_BYTES) {
    fail(`docs/index.html fuera de presupuesto (10 KB–250 KB): ${sizeBytes} bytes (${sizeKB} KB).`);
  } else {
    pass(`docs/index.html existe y pesa ${sizeBytes} bytes (${sizeKB} KB, dentro de 10 KB–250 KB).`);
  }
  htmlContent = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
}

if (!fs.existsSync(NOJEKYLL_PATH)) {
  fail('docs/.nojekyll no existe.');
}

// 6. .gitignore existe, ignora node_modules/ y NO ignora docs/
if (!fs.existsSync(GITIGNORE_PATH)) {
  fail('.gitignore no existe.');
} else {
  const lines = fs
    .readFileSync(GITIGNORE_PATH, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim());
  const ignoresNodeModules = lines.some((line) => line === 'node_modules/' || line === 'node_modules');
  const ignoresDocs = lines.some(
    (line) => line === 'docs' || line === 'docs/' || line === '/docs' || line === '/docs/'
  );
  if (!ignoresNodeModules) {
    fail('.gitignore no ignora node_modules/.');
  } else if (ignoresDocs) {
    fail('.gitignore no debe ignorar docs/.');
  } else {
    pass('.gitignore existe, ignora node_modules/ y conserva docs/.');
  }
}

// 7, 8 y 9. Contenido estricto de docs/index.html
if (htmlContent) {
  const hasTitle = /<title>\s*送给你的小礼物\s*<\/title>/.test(htmlContent);
  const linkTags = htmlContent.match(/<link\b[^>]*>/gi) || [];
  const hasFavicon = linkTags.some(
    (tag) => /\brel=["']icon["']/i.test(tag) && /\bhref=["']data:,["']/i.test(tag)
  );

  if (!hasTitle || !hasFavicon) {
    fail(
      `Faltan etiquetas obligatorias en docs/index.html (title=${hasTitle}, favicon data:,=${hasFavicon}).`
    );
  } else {
    pass('docs/index.html contiene <title>送给你的小礼物</title> y <link rel="icon" href="data:,">.');
  }

  const devRouteRegex = /<(script|link)[^>]+(src|href)=["'][^"']*\/src\//i;
  if (devRouteRegex.test(htmlContent)) {
    fail('docs/index.html contiene etiquetas con rutas de desarrollo (/src/).');
  } else {
    pass('docs/index.html no contiene rutas de desarrollo (/src/).');
  }

  const externalRules = [
    { name: 'script externo', regex: /<script[^>]+src=["']https?:\/\//i },
    { name: 'link externo', regex: /<link[^>]+href=["']https?:\/\//i },
    { name: 'CSS url() externa', regex: /url\(["']?https?:\/\//i },
    { name: 'fetch() externo', regex: /fetch\(["']https?:\/\//i },
    {
      name: 'dominios externos prohibidos',
      regex:
        /(fonts\.googleapis|fonts\.gstatic|unpkg\.com|cdn\.jsdelivr|cdnjs\.cloudflare|esm\.sh)/i,
    },
  ];

  const externalViolations = [];
  for (const rule of externalRules) {
    const match = htmlContent.match(rule.regex);
    if (match) {
      externalViolations.push(`${rule.name} (${match[0].slice(0, 80)})`);
    }
  }

  if (externalViolations.length > 0) {
    fail(`docs/index.html contiene cargas externas prohibidas: ${externalViolations.join('; ')}.`);
  } else {
    pass('docs/index.html no contiene cargas ni dominios externos.');
  }

  // 10. Texto 100 % en chino (圣诞快乐 + 满怀心意送给你的小礼物, sin inglés ni texto legado)
  const hasMainZh = htmlContent.includes('圣诞快乐');
  const hasSubZh = htmlContent.includes('满怀心意送给你的小礼物');
  const hasForbiddenEn = /Merry\s+Christmas/i.test(htmlContent);
  const hasForbiddenLegacy = htmlContent.includes('平安喜乐');

  if (!hasMainZh || !hasSubZh || hasForbiddenEn || hasForbiddenLegacy) {
    fail(
      `Texto final chino inválido (圣诞快乐=${hasMainZh}, 满怀心意送给你的小礼物=${hasSubZh}, forbiddenEn=${hasForbiddenEn}, forbiddenLegacy=${hasForbiddenLegacy}).`
    );
  } else {
    pass('docs/index.html contiene texto 100 % en chino (圣诞快乐 + 满怀心意送给你的小礼物).');
  }
}

for (const line of checks) {
  console.log(line);
}

if (errors.length > 0) {
  for (const line of errors) {
    console.error(line);
  }
  console.error(`\nAuditoría v21 fallida con ${errors.length} error(es).`);
  process.exit(1);
}

console.log('\nAuditoría v21 completada: las 10 comprobaciones pasaron.');
