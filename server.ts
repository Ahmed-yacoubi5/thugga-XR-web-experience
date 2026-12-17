import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { CURATED_ARCHAEOLOGICAL_CONTEXT } from './src/data/thuggaData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface GuideContextPayload {
  activePeriod?: string;
  activePeriodLabel?: string;
  selectedLandmark?: string | null;
  inspectedArtefact?: string | null;
  visitedLandmarks?: string[];
  discoveredArtefacts?: string[];
  progressionStage?: string;
  completionPercent?: number;
}

interface AskBody {
  question?: unknown;
  context?: GuideContextPayload;
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeList(value: unknown, maxItems = 10): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, maxItems);
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'thugga-archaeological-guide',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/guide/ask', async (req, res) => {
    const body = (req.body ?? {}) as AskBody;
    const question = sanitizeString(body.question, 600);

    if (!question) {
      res.status(400).json({ error: 'Please provide a historical question.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Set GEMINI_API_KEY to enable the Gemini 4 Hydrogen archaeological guide.',
      });
      return;
    }

    const ctx = (body.context ?? {}) as GuideContextPayload;
    const periodLabel = sanitizeString(ctx.activePeriodLabel, 80) || 'Present-day Dougga';
    const selectedLandmark = sanitizeString(ctx.selectedLandmark, 80) || 'None (Full site vista)';
    const inspectedArtefact = sanitizeString(ctx.inspectedArtefact, 80) || 'None';
    const visitedLandmarks = sanitizeList(ctx.visitedLandmarks);
    const discoveredArtefacts = sanitizeList(ctx.discoveredArtefacts);

    const systemInstruction = [
      'You are the AI Field Archaeologist guiding a visitor through Dougga (ancient Thugga), Tunisia.',
      CURATED_ARCHAEOLOGICAL_CONTEXT,
      'Response rules:',
      '- Keep answers concise, clear, and readable inside a spatial panel (70–130 words).',
      '- Tailor your answer to the visitor’s current historical period, selected landmark, and discovered artefacts.',
      '- Explicitly distinguish surviving archaeological evidence (in situ masonry, inscriptions, foundations) from historical interpretation/reconstruction.',
      '- If asked about something outside Dougga or unsupported by evidence, state clearly what is unknown or unverified.',
    ].join('\n\n');

    const userPrompt = [
      'VISITOR EXPLORATION CONTEXT:',
      `- Active Historical Layer: ${periodLabel}`,
      `- Currently Selected Landmark: ${selectedLandmark}`,
      `- Currently Inspected Artefact: ${inspectedArtefact}`,
      `- Surveyed Landmarks: ${visitedLandmarks.length > 0 ? visitedLandmarks.join(', ') : 'None yet'}`,
      `- Discovered Artefacts: ${discoveredArtefacts.length > 0 ? discoveredArtefacts.join(', ') : 'None yet'}`,
      '',
      `VISITOR QUESTION: ${question}`,
    ].join('\n');

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction,
        },
      });

      const answer = response.text?.trim();
      if (!answer) {
        res.status(502).json({
          error: 'Gemini returned an empty response for this archaeological query.',
        });
        return;
      }

      res.json({ answer });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to query Gemini archaeological guide.';
      console.error('[api/guide/ask] Gemini error:', message);
      res.status(502).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Thugga XR experience server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
