/**
 * Strict upload validation and sanitization for BPMN, DMN, and Form JSON files.
 * Enforces file size limits, blocks XML DTD/entity declarations (XXE / entity expansion),
 * removes embedded scripts, disallowed processing instructions, inline event handlers,
 * unsafe URI schemes, and strips JSON prototype-pollution keys.
 */

export const MAX_MODEL_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB hard limit
const MAX_XML_ELEMENTS = 25000;
const MAX_JSON_DEPTH = 40;

const BLOCKED_XML_TAGS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'applet',
  'foreignobject',
  'link',
  'meta',
  'base',
]);

const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const DANGEROUS_URI_REGEX = /^\s*(?:javascript|vbscript|data\s*:\s*text\/html|data\s*:\s*application\/xhtml)/i;

const BLOCKED_HTML_EMBEDDED_SELECTOR =
  'script, iframe, object, embed, applet, foreignobject, link, meta, base, style';

/**
 * Strips embedded dangerous HTML elements (such as <script>, including malformed
 * end tags like </script\t\n bar> or </script foo="bar">) using the browser's
 * HTML5 DOMParser rather than regular expressions. Loops until a clean pass is
 * reached so nested payloads cannot reconstruct active tags, while preserving
 * benign text such as FEEL expressions ("amount < 100 && count > 0").
 */
function stripInlineScriptTags(input: string): { value: string; changed: boolean } {
  if (!input.includes('<')) {
    return { value: input, changed: false };
  }

  // Fallback for non-DOM environments
  if (typeof DOMParser === 'undefined') {
    const escaped = input.replace(/<|>/g, '');
    return { value: escaped, changed: escaped !== input };
  }

  let out = input;
  let changed = false;

  for (let pass = 0; pass < 5; pass++) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(out, 'text/html');
    let passMutated = false;

    const blockedNodes = Array.from(doc.querySelectorAll(BLOCKED_HTML_EMBEDDED_SELECTOR));
    if (blockedNodes.length > 0) {
      blockedNodes.forEach((node) => node.remove());
      passMutated = true;
    }

    const allElements = Array.from(doc.querySelectorAll('body *'));
    for (const el of allElements) {
      for (const attr of Array.from(el.attributes)) {
        const attrName = attr.name.toLowerCase();
        const attrVal = attr.value || '';
        if (/^on[a-z]{2,}$/.test(attrName) || DANGEROUS_URI_REGEX.test(attrVal)) {
          el.removeAttribute(attr.name);
          passMutated = true;
        }
      }
    }

    if (!passMutated) {
      break;
    }

    changed = true;
    const nextText = doc.body.textContent ?? '';
    if (nextText === out) {
      break;
    }
    out = nextText;
    if (!out.includes('<')) {
      break;
    }
  }

  return { value: out, changed };
}

/**
 * Repeatedly removes disallowed XML processing instructions until fixed point,
 * preserving only standard <?xml ...?> declarations.
 */
function stripDisallowedProcessingInstructions(input: string): { value: string; removedCount: number } {
  let out = input;
  let previous: string;
  let removedCount = 0;
  do {
    previous = out;
    out = out.replace(/<\?(?!xml(?:\s|\?>))[\s\S]*?\?>/gi, () => {
      removedCount++;
      return '';
    });
  } while (out !== previous);

  return { value: out, removedCount };
}

/**
 * Repeatedly strips inline event handler attributes (e.g. onclick=...) until fixed point.
 */
function stripInlineEventAttrs(input: string): { value: string; changed: boolean } {
  let out = input;
  let previous: string;
  do {
    previous = out;
    out = out.replace(/\bon[a-z]{2,}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  } while (out !== previous);

  return { value: out, changed: out !== input };
}

/**
 * Repeatedly neutralizes unsafe URI schemes until fixed point.
 */
function neutralizeUnsafeUris(input: string): { value: string; changed: boolean } {
  let out = input;
  let previous: string;
  do {
    previous = out;
    out = out.replace(/(?:javascript|vbscript)\s*:|data\s*:\s*text\/html/gi, 'blocked:');
  } while (out !== previous);

  return { value: out, changed: out !== input };
}

export interface UploadSizeResult {
  ok: boolean;
  error?: string;
}

export interface SanitizedXmlResult {
  ok: boolean;
  sanitized?: string;
  warnings: string[];
  error?: string;
}

export interface SanitizedJsonResult {
  ok: boolean;
  sanitizedJson?: string;
  parsed?: any;
  warnings: string[];
  error?: string;
}

export function formatUploadBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Checks upload File size before FileReader allocates memory for it.
 */
export function validateUploadFileSize(
  file: File,
  maxBytes: number = MAX_MODEL_UPLOAD_BYTES
): UploadSizeResult {
  if (!file) {
    return { ok: false, error: 'No file provided.' };
  }
  if (file.size === 0) {
    return { ok: false, error: `File "${file.name}" is empty.` };
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `File "${file.name}" (${formatUploadBytes(file.size)}) exceeds the maximum allowed size of ${formatUploadBytes(maxBytes)}.`,
    };
  }
  return { ok: true };
}

/**
 * Sanitizes and hardens uploaded BPMN or DMN XML payloads prior to validation and rendering.
 */
export function sanitizeUploadedXml(
  rawXml: string,
  kind: 'bpmn' | 'dmn',
  maxBytes: number = MAX_MODEL_UPLOAD_BYTES
): SanitizedXmlResult {
  const warnings: string[] = [];

  if (typeof rawXml !== 'string' || rawXml.trim().length === 0) {
    return { ok: false, warnings, error: `${kind.toUpperCase()} file is empty.` };
  }

  const payloadBytes = new Blob([rawXml]).size;
  if (payloadBytes > maxBytes) {
    return {
      ok: false,
      warnings,
      error: `XML payload (${formatUploadBytes(payloadBytes)}) exceeds maximum allowed size (${formatUploadBytes(maxBytes)}).`,
    };
  }

  // Strip UTF-8 BOM and null bytes
  let cleaned = rawXml.replace(/^\uFEFF/, '').replace(/\u0000/g, '');

  // Block DTD / ENTITY declarations completely (valid BPMN 2.0 / DMN 1.3 files do not use DTDs)
  if (/<!\s*(?:DOCTYPE|ENTITY|ELEMENT|ATTLIST|NOTATION)\b/i.test(cleaned)) {
    return {
      ok: false,
      warnings,
      error: 'Blocked unsafe XML: DOCTYPE and custom ENTITY declarations are not permitted.',
    };
  }

  // Repeatedly strip non-declaration processing instructions (e.g. <?xml-stylesheet ...?>, <?php ...?>)
  const piResult = stripDisallowedProcessingInstructions(cleaned);
  if (piResult.removedCount > 0) {
    warnings.push(`Removed ${piResult.removedCount} disallowed XML processing instruction(s).`);
  }
  cleaned = piResult.value;

  // Parse structurally with DOMParser and strip unsafe tags, event attributes, and dangerous URIs
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(cleaned, 'application/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
      return {
        ok: false,
        warnings,
        error: `Malformed ${kind.toUpperCase()} XML: ${parseErr.textContent?.slice(0, 160) || 'Syntax error'}`,
      };
    }

    const allNodes = Array.from(doc.getElementsByTagName('*'));
    if (allNodes.length > MAX_XML_ELEMENTS) {
      return {
        ok: false,
        warnings,
        error: `XML contains ${allNodes.length.toLocaleString()} elements, exceeding the ${MAX_XML_ELEMENTS.toLocaleString()}-element safety limit.`,
      };
    }

    let removedDangerousElements = 0;
    let removedDangerousAttrs = 0;

    for (const el of allNodes) {
      const localName = (el.localName || el.tagName.replace(/^.*:/, '')).toLowerCase();
      if (BLOCKED_XML_TAGS.has(localName)) {
        el.parentNode?.removeChild(el);
        removedDangerousElements++;
        continue;
      }

      const attrs = Array.from(el.attributes);
      for (const attr of attrs) {
        const attrName = attr.name.toLowerCase();
        const attrVal = attr.value || '';

        if (/^on[a-z]{2,}$/.test(attrName)) {
          el.removeAttribute(attr.name);
          removedDangerousAttrs++;
          continue;
        }

        if (DANGEROUS_URI_REGEX.test(attrVal)) {
          el.removeAttribute(attr.name);
          removedDangerousAttrs++;
          continue;
        }
      }
    }

    // Repeatedly strip any inline <script> blocks or dangling script tags inside CDATA / text nodes
    const walker = doc.createTreeWalker(doc.documentElement, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_CDATA_SECTION);
    let textNode = walker.nextNode();
    while (textNode) {
      const original = textNode.nodeValue || '';
      const scriptClean = stripInlineScriptTags(original);
      if (scriptClean.changed) {
        textNode.nodeValue = scriptClean.value;
        removedDangerousElements++;
      }
      textNode = walker.nextNode();
    }

    if (removedDangerousElements > 0) {
      warnings.push(`Removed ${removedDangerousElements} unsafe script/embedded element(s).`);
    }
    if (removedDangerousAttrs > 0) {
      warnings.push(`Stripped ${removedDangerousAttrs} unsafe event handler or URI attribute(s).`);
    }

    const serialized = new XMLSerializer().serializeToString(doc);
    return {
      ok: true,
      sanitized: serialized,
      warnings,
    };
  } catch (err: any) {
    return {
      ok: false,
      warnings,
      error: `Failed to sanitize ${kind.toUpperCase()} XML: ${err?.message || 'Unknown error'}`,
    };
  }
}

function sanitizeJsonString(value: string, stats: { stripped: number }): string {
  let out = value;

  const scriptClean = stripInlineScriptTags(out);
  if (scriptClean.changed) {
    out = scriptClean.value;
    stats.stripped++;
  }

  const eventClean = stripInlineEventAttrs(out);
  if (eventClean.changed) {
    out = eventClean.value;
    stats.stripped++;
  }

  const uriClean = neutralizeUnsafeUris(out);
  if (uriClean.changed) {
    out = uriClean.value;
    stats.stripped++;
  }

  return out;
}

function deepSanitizeJsonValue(
  value: any,
  depth: number,
  stats: { stripped: number; protoKeysRemoved: number }
): any {
  if (depth > MAX_JSON_DEPTH) {
    throw new Error(`JSON nesting exceeds maximum allowed depth of ${MAX_JSON_DEPTH}.`);
  }

  if (typeof value === 'string') {
    return sanitizeJsonString(value, stats);
  }

  if (Array.isArray(value)) {
    return value.map((item) => deepSanitizeJsonValue(item, depth + 1, stats));
  }

  if (value && typeof value === 'object') {
    const cleanObj: Record<string, any> = {};
    for (const [key, val] of Object.entries(value)) {
      if (FORBIDDEN_JSON_KEYS.has(key)) {
        stats.protoKeysRemoved++;
        continue;
      }
      cleanObj[key] = deepSanitizeJsonValue(val, depth + 1, stats);
    }
    return cleanObj;
  }

  return value;
}

/**
 * Sanitizes and hardens uploaded Form JSON payloads before schema validation and editor import.
 */
export function sanitizeUploadedFormJson(
  rawJson: string,
  maxBytes: number = MAX_MODEL_UPLOAD_BYTES
): SanitizedJsonResult {
  const warnings: string[] = [];

  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    return { ok: false, warnings, error: 'Form JSON file is empty.' };
  }

  const payloadBytes = new Blob([rawJson]).size;
  if (payloadBytes > maxBytes) {
    return {
      ok: false,
      warnings,
      error: `JSON payload (${formatUploadBytes(payloadBytes)}) exceeds maximum allowed size (${formatUploadBytes(maxBytes)}).`,
    };
  }

  const cleanedRaw = rawJson.replace(/^\uFEFF/, '').replace(/\u0000/g, '');

  try {
    const parsed = JSON.parse(cleanedRaw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        warnings,
        error: 'Invalid Form JSON: root payload must be a JSON object.',
      };
    }

    const stats = { stripped: 0, protoKeysRemoved: 0 };
    const sanitizedParsed = deepSanitizeJsonValue(parsed, 0, stats);

    if (stats.protoKeysRemoved > 0) {
      warnings.push(`Removed ${stats.protoKeysRemoved} unsafe prototype key(s).`);
    }
    if (stats.stripped > 0) {
      warnings.push(`Sanitized ${stats.stripped} potentially unsafe script/URI string(s).`);
    }

    return {
      ok: true,
      parsed: sanitizedParsed,
      sanitizedJson: JSON.stringify(sanitizedParsed, null, 2),
      warnings,
    };
  } catch (err: any) {
    return {
      ok: false,
      warnings,
      error: `Invalid Form JSON: ${err?.message || 'Parse error'}`,
    };
  }
}

const BLOCKED_SVG_TAGS = new Set([
  'script',
  'iframe',
  'object',
  'embed',
  'applet',
  'foreignobject',
  'link',
  'meta',
  'base',
  'animate',
  'set',
  'animatemotion',
  'animatetransform',
  'handler',
]);

/**
 * Escapes HTML special characters for safe fallback display.
 */
export function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Allows only safe raster image base64 data URLs (blocks SVG/HTML data URLs).
 */
export function isSafeRasterDataUrl(value: string | undefined | null): boolean {
  if (typeof value !== 'string') return false;
  return /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(value.trim());
}

/**
 * Strictly sanitizes inline SVG markup before rendering preview thumbnails.
 * Strips active elements (<script>, <foreignObject>, animations), inline `on*`
 * event handlers, and unsafe/external URI references.
 */
export function sanitizeSvgMarkup(rawSvg: string | undefined | null): string {
  if (typeof rawSvg !== 'string' || !rawSvg.trim()) return '';
  const cleaned = rawSvg.replace(/^\uFEFF/, '').replace(/\u0000/g, '').trim();
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(cleaned)) return '';

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(cleaned, 'image/svg+xml');
    if (doc.querySelector('parsererror')) return '';
    const root = doc.documentElement;
    if (!root || root.localName.toLowerCase() !== 'svg') return '';

    const nodes = Array.from(doc.getElementsByTagName('*'));
    for (const el of nodes) {
      const localName = (el.localName || el.tagName.replace(/^.*:/, '')).toLowerCase();
      if (BLOCKED_SVG_TAGS.has(localName)) {
        el.parentNode?.removeChild(el);
        continue;
      }

      for (const attr of Array.from(el.attributes)) {
        const attrName = attr.name.toLowerCase();
        const attrVal = (attr.value || '').trim();
        if (/^on[a-z]{2,}$/.test(attrName)) {
          el.removeAttribute(attr.name);
          continue;
        }
        if (attrName === 'href' || attrName === 'xlink:href' || attrName === 'src') {
          // Only allow local fragment references (#id) inside preview SVGs
          if (!attrVal.startsWith('#')) {
            el.removeAttribute(attr.name);
          }
          continue;
        }
        if (DANGEROUS_URI_REGEX.test(attrVal) || /url\s*\(\s*["']?\s*(?:javascript|vbscript|data:|https?:)/i.test(attrVal)) {
          el.removeAttribute(attr.name);
        }
      }
    }

    return new XMLSerializer().serializeToString(root);
  } catch {
    return '';
  }
}

