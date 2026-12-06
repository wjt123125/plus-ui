/**
 * 文件卡共用的元信息：大小、扩展名、彩色类型图标。
 *
 * 运行文件入参（FileInputFields）与会话附件卡（AgentFileCard → DbFileCard）共用同一套，
 * 保证同一份文件在两处显示一致；图标集合随本模块一并注册，调用方无需再手动 import。
 */
import './fileIcons';

/** 字节数转可读大小：空值不显示 */
export function formatFileSize(bytes?: number): string {
  if (!bytes) {
    return '';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 从文件名取扩展名（大写，最多 4 位）；取不到返回空串 */
export function fileExtFromName(name?: string): string {
  const matched = /\.([a-z0-9]+)$/i.exec(name ?? '');
  return matched ? matched[1].toUpperCase().slice(0, 4) : '';
}

/** 从 MIME 子类型取扩展名：image/png → PNG，application/pdf → PDF */
export function fileExtFromMime(mimeType?: string): string {
  const sub = mimeType?.split('/')[1];
  return sub ? sub.toUpperCase().slice(0, 4) : '';
}

/**
 * 图标取 vscode-icons（VS Code 官方彩色文件类型图标，见 fileIcons.ts），按扩展名匹配；
 * 图标 body 自带品牌色，不需要再按类型着色。图片优先用图片图标，未登记的走通用文件。
 */
const EXT_ICONS: Record<string, string> = {
  PDF: 'vscode-icons:file-type-pdf2',
  DOC: 'vscode-icons:file-type-word',
  DOCX: 'vscode-icons:file-type-word',
  RTF: 'vscode-icons:file-type-word',
  WPS: 'vscode-icons:file-type-word',
  XLS: 'vscode-icons:file-type-excel',
  XLSX: 'vscode-icons:file-type-excel',
  CSV: 'vscode-icons:file-type-csv',
  PPT: 'vscode-icons:file-type-powerpoint',
  PPTX: 'vscode-icons:file-type-powerpoint',
  MD: 'vscode-icons:file-type-markdown',
  MARKDOWN: 'vscode-icons:file-type-markdown',
  TXT: 'vscode-icons:file-type-text',
  LOG: 'vscode-icons:file-type-text',
  HTML: 'vscode-icons:file-type-html',
  HTM: 'vscode-icons:file-type-html',
  JSON: 'vscode-icons:file-type-json',
  JS: 'vscode-icons:file-type-js',
  MJS: 'vscode-icons:file-type-js',
  CJS: 'vscode-icons:file-type-js',
  TS: 'vscode-icons:file-type-typescript',
  TSX: 'vscode-icons:file-type-typescript',
  XML: 'vscode-icons:file-type-xml',
  YML: 'vscode-icons:file-type-yaml',
  YAML: 'vscode-icons:file-type-yaml',
  MP3: 'vscode-icons:file-type-audio',
  WAV: 'vscode-icons:file-type-audio',
  MP4: 'vscode-icons:file-type-video',
  MOV: 'vscode-icons:file-type-video'
};

/** 文件卡左侧图标：图片按 MIME 走图片图标，其余按扩展名匹配 */
export function fileGlyphIcon(ext?: string, mimeType?: string): string {
  if (mimeType?.startsWith('image/')) {
    return 'vscode-icons:file-type-image';
  }
  return EXT_ICONS[(ext ?? '').toUpperCase()] ?? 'vscode-icons:default-file';
}