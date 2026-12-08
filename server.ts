import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '15mb' }));

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

app.post('/api/ocr-measurement', async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'Image data is required.' });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: 'GEMINI_API_KEY is missing. Please add it in Settings > Secrets.',
      });
    }

    const base64Clean = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType || 'image/jpeg',
              data: base64Clean,
            },
          },
          {
            text:
              'Extract the garment measurement chart / spec sheet from this image accurately. ' +
              'Identify measurement unit ("cm" or "inch"), the list of size column headers in order (e.g., ["S","M","L","XL","XXL"] or ["36","38","40","42","44"]), ' +
              'and every measurement point row. For each row: put ONLY the clean measurement point description in "name" WITHOUT any leading serial numbers like "1.", "01", "2)"; ' +
              'extract minus tolerance "tolMinus" and plus tolerance "tolPlus" (e.g. if "+/- 1.0" set both to "1.0", if empty return ""); ' +
              'and extract the Actual Meas / Spec value for each size column in exact left-to-right order inside "specs" (one string per size).',
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            unit: { type: Type.STRING, description: '"cm" or "inch"' },
            sizes: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Ordered size names across the columns.',
            },
            points: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: {
                    type: Type.STRING,
                    description: 'Measurement point name without serial number.',
                  },
                  tolMinus: { type: Type.STRING },
                  tolPlus: { type: Type.STRING },
                  specs: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Spec / Actual Meas value corresponding to each size column.',
                  },
                },
              },
            },
          },
        },
      },
    });

    const raw = (response.text ?? '{}').trim();
    const parsed = JSON.parse(raw);
    return res.json(parsed);
  } catch (err: any) {
    console.error('OCR Measurement Error:', err);
    return res.status(500).json({
      error: err?.message || 'Failed to read measurement chart from image.',
    });
  }
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
