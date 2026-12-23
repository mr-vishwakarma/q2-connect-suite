/**
 * Gemini Multimodal Document Extraction Service (@google/genai + Zod)
 *
 * STRICT BOUNDARIES:
 * - Used ONLY during Hostel Owner document image upload or explicit re-extraction.
 * - NEVER invoked when students view documents, on navigation, for manual text entry, or in chatbot responses.
 * - Extracts verbatim visible text faithfully into structured sections without inventing or altering clauses.
 * - Flags unreadable / uncertain text passages for mandatory manual review.
 * - Never logs GEMINI_API_KEY or raw base64 payloads.
 */

const { GoogleGenAI, Type } = require('@google/genai');
const { z } = require('zod');

const MAX_IMAGES_PER_REQUEST = 10;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB per page image
const MAX_TOTAL_BYTES = 25 * 1024 * 1024; // 25MB combined
const EXTRACTION_TIMEOUT_MS = 45000;

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const ExtractedSectionSchema = z.object({
  heading: z.string().default('General Provisions'),
  subheading: z.string().optional().default(''),
  paragraphs: z.array(z.string()).optional().default([]),
  numberedPoints: z.array(z.string()).optional().default([]),
  bulletPoints: z.array(z.string()).optional().default([]),
  pageNumber: z.number().int().min(1).optional().default(1),
});

const UncertainPassageSchema = z.object({
  pageNumber: z.number().int().min(1).optional().default(1),
  excerpt: z.string().default(''),
  reason: z.string().default('Partially unclear or blurry text'),
});

const ExtractedDocumentSchema = z.object({
  title: z.string().min(1).default('Hostel Document'),
  category: z.string().optional().default(''),
  introduction: z.string().optional().default(''),
  sections: z.array(ExtractedSectionSchema).default([]),
  importantNotices: z.array(z.string()).optional().default([]),
  uncertainPassages: z.array(UncertainPassageSchema).optional().default([]),
  warnings: z.array(z.string()).optional().default([]),
});

function getConfiguredGeminiModel() {
  const configured = (process.env.GEMINI_MODEL || '').trim();
  return configured || 'gemini-3.5-flash';
}

function getFallbackGeminiModel(primaryModel) {
  return primaryModel === 'gemini-3.5-flash-lite' ? 'gemini-3.5-flash' : 'gemini-3.5-flash-lite';
}

/**
 * Validates image magic bytes to verify genuine JPEG, PNG, or WebP payloads.
 */
function detectImageMimeFromBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  // WebP: RIFF .... WEBP
  if (
    buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
    buffer.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Validates uploaded image array before calling storage or Gemini.
 */
function validatePolicyImageFiles(files) {
  if (!Array.isArray(files) || files.length === 0) {
    const err = new Error('At least one policy document image (JPEG, PNG, or WebP) is required.');
    err.statusCode = 400;
    throw err;
  }

  if (files.length > MAX_IMAGES_PER_REQUEST) {
    const err = new Error(`Too many pages. Maximum ${MAX_IMAGES_PER_REQUEST} images allowed per extraction.`);
    err.statusCode = 400;
    throw err;
  }

  let totalBytes = 0;
  const validated = [];

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const buffer = f.buffer;
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      const err = new Error(`Uploaded image on page ${i + 1} is empty or unreadable.`);
      err.statusCode = 400;
      throw err;
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      const err = new Error(`Page ${i + 1} (${f.originalname || 'image'}) exceeds the 5MB per-image size limit.`);
      err.statusCode = 400;
      throw err;
    }

    const detectedMime = detectImageMimeFromBytes(buffer);
    if (!detectedMime || !ALLOWED_IMAGE_MIMES.has(detectedMime)) {
      const err = new Error(`Page ${i + 1} (${f.originalname || 'file'}) is not a valid JPEG, PNG, or WebP image.`);
      err.statusCode = 400;
      throw err;
    }

    totalBytes += buffer.length;
    if (totalBytes > MAX_TOTAL_BYTES) {
      const err = new Error('Combined image upload size exceeds 25MB limit.');
      err.statusCode = 400;
      throw err;
    }

    validated.push({
      pageNumber: i + 1,
      buffer,
      mimeType: detectedMime,
      originalName: f.originalname || `page_${i + 1}.${detectedMime.split('/')[1]}`,
      sizeBytes: buffer.length,
    });
  }

  return validated;
}

function normalizeTextForComparison(text) {
  return String(text || '')
    .trim()
    .replace(/^(\d+(?:\.\d+)*[.)]\s+|\([a-z0-9ivx]+\)\s+|[a-z]\)\s+|[•\-*\u2022\u25E6]+\s+)/i, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function dedupePreserveOrder(items, seenSet = new Set()) {
  const out = [];
  for (const raw of items || []) {
    const cleaned = String(raw || '').trim();
    if (!cleaned) continue;
    const key = normalizeTextForComparison(cleaned);
    if (!key || seenSet.has(key)) continue;
    seenSet.add(key);
    out.push(cleaned);
  }
  return out;
}

/**
 * Builds canonical block representation (`heading`, `subheading`, `paragraph`, `numbered_list`, `bullet_list`)
 * so renderers display every item strictly once.
 */
function buildSectionCanonicalBlocks({ heading, subheading, paragraphs, numberedPoints, bulletPoints, clauses }) {
  const blocks = [];
  if (heading) {
    blocks.push({ type: 'heading', level: 2, text: heading });
  }
  if (subheading) {
    blocks.push({ type: 'subheading', level: 3, text: subheading });
  }
  for (const p of paragraphs || []) {
    blocks.push({ type: 'paragraph', text: p });
  }
  if (numberedPoints && numberedPoints.length > 0) {
    blocks.push({ type: 'numbered_list', items: numberedPoints });
  }
  if (bulletPoints && bulletPoints.length > 0) {
    blocks.push({ type: 'bullet_list', items: bulletPoints });
  }
  if ((!numberedPoints || numberedPoints.length === 0) && (!bulletPoints || bulletPoints.length === 0) && clauses && clauses.length > 0) {
    blocks.push({ type: 'bullet_list', items: clauses });
  }
  return blocks;
}

/**
 * Normalizes structured content so each clause appears strictly once across paragraphs,
 * numberedPoints, bulletPoints, legacy clauses, and canonical `blocks`.
 */
function normalizeStructuredContent(input, { defaultTitle = 'Hostel Document', category = '' } = {}) {
  const title = String(input?.title || defaultTitle).trim() || defaultTitle;
  const introduction = String(input?.introduction || input?.summary || '').trim();
  const importantNotices = dedupePreserveOrder(Array.isArray(input?.importantNotices) ? input.importantNotices : []);
  const effectiveDate = input?.effectiveDate ? String(input.effectiveDate).trim() : '';

  const rawSections = Array.isArray(input?.sections) ? input.sections : [];
  const sections = rawSections
    .map((sec) => {
      const seenInSection = new Set();

      // Priority: keep explicit numberedPoints first, then unique bulletPoints, then unique paragraphs.
      const numberedPoints = dedupePreserveOrder(sec?.numberedPoints, seenInSection);
      const bulletPoints = dedupePreserveOrder(sec?.bulletPoints, seenInSection);
      const paragraphs = dedupePreserveOrder(sec?.paragraphs, seenInSection);
      const fallbackClauses =
        numberedPoints.length === 0 && bulletPoints.length === 0
          ? dedupePreserveOrder(sec?.clauses, seenInSection)
          : [];

      const heading = String(sec?.heading || 'General Provisions').trim();
      const subheading = String(sec?.subheading || '').trim();
      const clauses =
        numberedPoints.length > 0 || bulletPoints.length > 0
          ? [...numberedPoints, ...bulletPoints]
          : fallbackClauses;

      const blocks = buildSectionCanonicalBlocks({
        heading,
        subheading,
        paragraphs,
        numberedPoints,
        bulletPoints,
        clauses: fallbackClauses,
      });

      return {
        heading,
        subheading,
        paragraphs,
        numberedPoints,
        bulletPoints,
        clauses,
        blocks,
        pageNumber: Number.isFinite(Number(sec?.pageNumber)) ? Number(sec.pageNumber) : 1,
      };
    })
    .filter(
      (sec) =>
        sec.heading ||
        sec.paragraphs.length > 0 ||
        sec.numberedPoints.length > 0 ||
        sec.bulletPoints.length > 0 ||
        sec.clauses.length > 0
    );

  return {
    title,
    category: String(input?.category || category || '').trim(),
    introduction,
    summary: introduction,
    importantNotices,
    effectiveDate,
    sections,
    blocks: sections.flatMap((s) => s.blocks || []),
  };
}

/**
 * Deterministically serializes structuredContent into canonical plain/formatted text.
 */
function isAlreadyNormalized(sc) {
  return Boolean(
    sc &&
      typeof sc === 'object' &&
      Array.isArray(sc.sections) &&
      Array.isArray(sc.blocks) &&
      sc.blocks.length > 0 &&
      Array.isArray(sc.importantNotices)
  );
}

function serializeStructuredContentToText(structuredContent) {
  if (!structuredContent) return '';
  const sc = isAlreadyNormalized(structuredContent)
    ? structuredContent
    : normalizeStructuredContent(structuredContent);
  const lines = [];

  if (sc.title) {
    lines.push(sc.title);
    lines.push('');
  }
  if (sc.introduction) {
    lines.push(sc.introduction);
    lines.push('');
  }
  if (sc.importantNotices.length > 0) {
    lines.push('IMPORTANT NOTICES');
    sc.importantNotices.forEach((notice) => lines.push(`• ${notice}`));
    lines.push('');
  }

  sc.sections.forEach((sec, idx) => {
    if (sec.heading) {
      lines.push(`${idx + 1}. ${sec.heading}`);
    }
    if (sec.subheading) {
      lines.push(sec.subheading);
    }
    sec.paragraphs.forEach((p) => lines.push(p));
    if (sec.numberedPoints.length > 0) {
      sec.numberedPoints.forEach((pt, pIdx) => {
        const cleaned = pt.replace(/^\d+[.)]\s+/, '');
        lines.push(`${idx + 1}.${pIdx + 1} ${cleaned}`);
      });
    }
    if (sec.bulletPoints.length > 0) {
      sec.bulletPoints.forEach((b) => {
        const cleaned = b.replace(/^[•\-*]\s+/, '');
        lines.push(`• ${cleaned}`);
      });
    }
    if (sec.numberedPoints.length === 0 && sec.bulletPoints.length === 0 && sec.clauses.length > 0) {
      sec.clauses.forEach((c) => lines.push(`• ${c}`));
    }
    lines.push('');
  });

  return lines.join('\n').trim();
}

const GEMINI_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Document title visible on the page(s)' },
    category: { type: Type.STRING, description: 'Document category matching the requested category' },
    introduction: { type: Type.STRING, description: 'Opening introductory text or preamble, if present' },
    sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          heading: { type: Type.STRING, description: 'Section heading verbatim' },
          subheading: { type: Type.STRING, description: 'Optional subheading verbatim' },
          paragraphs: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Prose paragraphs only (never duplicate numberedPoints or bulletPoints here)' },
          numberedPoints: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Numbered points ONLY (leave [] if items are unnumbered bullets)' },
          bulletPoints: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Bulleted points ONLY (leave [] if already captured in numberedPoints)' },
          pageNumber: { type: Type.INTEGER, description: '1-based source image page number' },
        },
        required: ['heading', 'pageNumber'],
      },
    },
    importantNotices: { type: Type.ARRAY, items: { type: Type.STRING } },
    uncertainPassages: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          pageNumber: { type: Type.INTEGER },
          excerpt: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ['pageNumber', 'excerpt', 'reason'],
      },
    },
    warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['title', 'sections', 'importantNotices', 'uncertainPassages', 'warnings'],
};

function buildExtractionPrompt({ categoryLabel, expectedTitle, pageCount }) {
  return [
    `You are performing literal, faithful optical text extraction and structural formatting for a hostel document (${categoryLabel || 'Hostel Document'}).`,
    `Title hint if none is printed clearly: "${expectedTitle || 'Hostel Document'}".`,
    `You have ${pageCount} ordered page image(s) (Page 1 to Page ${pageCount}).`,
    '',
    'CRITICAL LEGAL ACCURACY RULES:',
    '1. Extract ONLY text genuinely visible in the provided image(s). Preserve exact original wording, numbers, rupee amounts, timings, dates, and penalties verbatim.',
    '2. Organize the content into clear sections preserving page order (`pageNumber` starting at 1).',
    '3. Separate section headings, subheadings, numberedPoints, bulletPoints, paragraphs, and highlighted importantNotices accurately.',
    '   IMPORTANT: Place each rule or point in ONLY ONE list (`numberedPoints` OR `bulletPoints` OR `paragraphs`) — NEVER duplicate the same sentence across both `numberedPoints` and `bulletPoints`. Leave `bulletPoints` as [] if the items are numbered, and leave `numberedPoints` as [] if the items are bullets.',
    '4. NEVER invent, add, assume, summarize away, or rewrite legal clauses or financial obligations.',
    '5. NEVER delete restrictions or obligations printed in the images.',
    '6. If any line, word, handwriting, stamp, or smudge is blurry or unreadable, mark `[UNCLEAR]` inline ONLY where unreadable and add an entry in `uncertainPassages` and `warnings` explaining what the Hostel Owner must verify manually.',
    '7. Return strictly valid JSON matching the configured schema.',
  ].join('\n');
}

async function callGeminiOnce({ ai, model, parts }) {
  const controller = new AbortController();
  let timer = null;

  const generatePromise = ai.models.generateContent({
    model,
    contents: [{ role: 'user', parts }],
    config: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: GEMINI_RESPONSE_SCHEMA,
      abortSignal: controller.signal,
    },
  });

  try {
    return await Promise.race([
      generatePromise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          const timeoutErr = new Error('Gemini document extraction timed out. Please try fewer or clearer images.');
          timeoutErr.statusCode = 504;
          reject(timeoutErr);
        }, EXTRACTION_TIMEOUT_MS);
        if (typeof timer.unref === 'function') timer.unref();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Extracts and structures multi-page document images using Google Gemini API.
 * Strictly server-side. Fails explicitly if GEMINI_API_KEY is absent or extraction fails.
 */
async function extractStructuredDocumentFromImages(
  validatedImages,
  { category = '', categoryLabel = '', expectedTitle = 'Hostel Document', mockExtractor = null } = {}
) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const primaryModel = getConfiguredGeminiModel();
  const startedAt = Date.now();

  if (typeof mockExtractor === 'function') {
    const mocked = await mockExtractor(validatedImages, { category, expectedTitle });
    const parsed = ExtractedDocumentSchema.parse(mocked);
    const structuredContent = normalizeStructuredContent(parsed, {
      defaultTitle: expectedTitle,
      category,
    });
    const rawText = serializeStructuredContentToText(structuredContent);
    return {
      structuredContent,
      rawText,
      extractionMetadata: {
        provider: 'GEMINI',
        model: primaryModel,
        extractedAt: new Date(),
        durationMs: Date.now() - startedAt,
        status: (parsed.uncertainPassages?.length || 0) > 0 || (parsed.warnings?.length || 0) > 0 ? 'PARTIAL_WARNING' : 'SUCCESS',
        uncertainPassages: parsed.uncertainPassages || [],
        warnings: parsed.warnings || [],
      },
    };
  }

  if (!apiKey) {
    const err = new Error('Gemini document extraction is not configured on the server (GEMINI_API_KEY missing).');
    err.statusCode = 503;
    err.code = 'GEMINI_NOT_CONFIGURED';
    throw err;
  }

  const ai = new GoogleGenAI({ apiKey });
  const parts = [
    { text: buildExtractionPrompt({ categoryLabel, expectedTitle, pageCount: validatedImages.length }) },
  ];

  for (const img of validatedImages) {
    parts.push({ text: `--- Page ${img.pageNumber} ---` });
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.buffer.toString('base64'),
      },
    });
  }

  let response = null;
  let usedModel = primaryModel;
  let lastError = null;

  const candidateModels = [primaryModel, getFallbackGeminiModel(primaryModel)];
  for (let i = 0; i < candidateModels.length; i++) {
    const model = candidateModels[i];
    try {
      response = await callGeminiOnce({ ai, model, parts });
      usedModel = model;
      break;
    } catch (err) {
      lastError = err;
      const status = err?.status || err?.statusCode || 0;
      const isRetryable = status === 404 || status === 429 || status >= 500 || String(err.message).includes('TIMEOUT');
      if (!isRetryable || i === candidateModels.length - 1) {
        const wrapped = new Error(`Document extraction failed: ${err.message || 'AI extraction error'}`);
        wrapped.statusCode = status >= 400 && status < 600 ? status : 502;
        wrapped.code = 'GEMINI_EXTRACTION_FAILED';
        throw wrapped;
      }
    }
  }

  if (!response || !response.text) {
    const err = new Error(lastError?.message || 'Gemini returned an empty extraction response.');
    err.statusCode = 502;
    err.code = 'GEMINI_EMPTY_RESPONSE';
    throw err;
  }

  let parsedJson;
  try {
    parsedJson = JSON.parse(response.text);
  } catch (parseErr) {
    const err = new Error('Gemini returned malformed JSON during extraction. Please retry or use manual text entry.');
    err.statusCode = 502;
    err.code = 'GEMINI_INVALID_JSON';
    throw err;
  }

  const validatedOutput = ExtractedDocumentSchema.safeParse(parsedJson);
  if (!validatedOutput.success) {
    const err = new Error('Extracted document failed schema verification. Please retry with clearer images.');
    err.statusCode = 422;
    err.code = 'EXTRACTION_SCHEMA_INVALID';
    throw err;
  }

  const data = validatedOutput.data;
  const structuredContent = normalizeStructuredContent(data, {
    defaultTitle: expectedTitle,
    category,
  });
  const rawText = serializeStructuredContentToText(structuredContent);

  if (!rawText || structuredContent.sections.length === 0) {
    const warnings = [
      ...(data.warnings || []),
      'No clear text sections could be extracted from these images. Please upload sharper photos or enter text manually.',
    ];
    return {
      structuredContent,
      rawText: rawText || '',
      extractionMetadata: {
        provider: 'GEMINI',
        model: usedModel,
        extractedAt: new Date(),
        durationMs: Date.now() - startedAt,
        status: 'PARTIAL_WARNING',
        uncertainPassages: data.uncertainPassages || [],
        warnings,
      },
    };
  }

  const hasWarnings = (data.uncertainPassages?.length || 0) > 0 || (data.warnings?.length || 0) > 0;

  return {
    structuredContent,
    rawText,
    extractionMetadata: {
      provider: 'GEMINI',
      model: usedModel,
      extractedAt: new Date(),
      durationMs: Date.now() - startedAt,
      status: hasWarnings ? 'PARTIAL_WARNING' : 'SUCCESS',
      uncertainPassages: data.uncertainPassages || [],
      warnings: data.warnings || [],
    },
  };
}

module.exports = {
  MAX_IMAGES_PER_REQUEST,
  MAX_IMAGE_BYTES,
  MAX_TOTAL_BYTES,
  ExtractedDocumentSchema,
  getConfiguredGeminiModel,
  detectImageMimeFromBytes,
  validatePolicyImageFiles,
  normalizeTextForComparison,
  normalizeStructuredContent,
  serializeStructuredContentToText,
  extractStructuredDocumentFromImages,
};
