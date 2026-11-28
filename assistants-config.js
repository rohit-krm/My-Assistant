// =========================================================
// assistants-config.js - Assistant Themes, Icon Mapper & Text Formatting
// =========================================================

const MAX_FILE_BYTES = 30 * 1024 * 1024; // 30 MB Max
const MAX_PDF_PAGES = 300;              // 300 Pages Max
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// Maps Google Material Icon names (from Sheet) to valid Lucide Icon names
const ICON_ALIAS_MAP = {
  'spa': 'flower-2',
  'explore': 'compass',
  'eco': 'leaf',
  'local_florist': 'flower',
  'self_improvement': 'heart-pulse',
  'home': 'home',
  'yard': 'sprout',
  'psychiatry': 'sprout',
  'healing': 'heart-pulse'
};

const ASSISTANT_PALETTES = {
  'ACU': {
    headerBg: '#075e54',
    accentBg: '#00a884',
    chatCanvas: '#e8e2d7',
    userBubble: '#dcf8c6',
    chipBg: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    sideActive: 'bg-emerald-50 border-emerald-200',
    sideBadge: 'bg-emerald-700',
    defaultIcon: 'heart-pulse'
  },
  'VASTU': {
    headerBg: '#9a3412',
    accentBg: '#c2410c',
    chatCanvas: '#f3ebe3',
    userBubble: '#ffedd5',
    chipBg: 'bg-amber-50 text-amber-900 border-amber-200',
    sideActive: 'bg-amber-50 border-amber-200',
    sideBadge: 'bg-amber-700',
    defaultIcon: 'compass'
  },
  'GARDEN': {
    headerBg: '#15803d',
    accentBg: '#16a34a',
    chatCanvas: '#eef5ee',
    userBubble: '#dcfce7',
    chipBg: 'bg-green-50 text-green-900 border-green-200',
    sideActive: 'bg-green-50 border-green-200',
    sideBadge: 'bg-green-700',
    defaultIcon: 'sprout'
  }
};

function getPalette(astId) {
  const key = (astId || 'ACU').toUpperCase();
  return ASSISTANT_PALETTES[key] || {
    headerBg: '#1e3a8a',
    accentBg: '#2563eb',
    chatCanvas: '#e6ecf2',
    userBubble: '#dbeafe',
    chipBg: 'bg-blue-50 text-blue-900 border-blue-200',
    sideActive: 'bg-blue-50 border-blue-200',
    sideBadge: 'bg-blue-700',
    defaultIcon: 'sparkles'
  };
}

function formatDisplayName(ast) {
  if (!ast || !ast.id) return 'Saarthi Assistant';
  const id = ast.id.toUpperCase();
  if (id === 'ACU') return 'Acupressure Assistant';
  if (id === 'VASTU') return 'Vastu Assistant';
  return ast.name;
}

function getAssistantIcon(ast) {
  const p = getPalette(ast ? ast.id : 'ACU');
  const fallback = p.defaultIcon || 'sprout';
  if (!ast || !ast.icon || !ast.icon.trim()) return fallback;

  const raw = ast.icon.trim().toLowerCase();
  const mapped = ICON_ALIAS_MAP[raw] || raw;

  // Convert kebab-case (e.g. 'flower-2') to PascalCase ('Flower2') to verify in lucide.icons
  if (window.lucide && lucide.icons) {
    const pascalKey = mapped
      .split('-')
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join('');
    if (!lucide.icons[pascalKey] && !lucide.icons[mapped]) {
      return fallback;
    }
  }
  return mapped;
}

function escapeHtml(s) {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function escapeJs(s) {
  return (s || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function formatRichText(text) {
  let safe = escapeHtml(text);

  // Strip stray horizontal divider lines (---) before citations
  safe = safe.replace(/\n\s*---+\s*\n/g, '\n\n');

  // Render any "संदर्भ: ..." citation line in small, subtle muted italic text
  safe = safe.replace(/(?:^|\n)[*_]*(संदर्भ\s*:[^\n*_]+)[*_]*\s*$/g, '\n<span class="ai-ref-note">$1</span>');

  const lines = safe.split('\n');
  if (lines.length > 2) {
    const lastLine = lines[lines.length - 1].trim();
    if (/^\*\*[^*]+\*\*$/.test(lastLine)) {
      lines[lines.length - 1] = lastLine.replace(/^\*\*|\*\*$/g, '');
      safe = lines.join('\n');
    }
  }

  safe = safe.replace(/^#{1,4}\s+(.+)$/gm, '<span class="ai-heading">$1</span>');
  safe = safe.replace(/\*\*(.*?)\*\*/g, '<b>$1</b>');
  safe = safe.replace(/(?<!\w)\*([^*\n]+)\*(?!\w)/g, '<b>$1</b>');
  safe = safe.replace(/(?<!\w)_([^_\n]+)_(?!\w)/g, '<em>$1</em>');
  safe = safe.replace(/^[*-]\s+(.+)$/gm, '• $1');
  return safe;
}
