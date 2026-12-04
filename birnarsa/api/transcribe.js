import formidable from 'formidable';
import fs from 'node:fs';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Faqat POST so‘rovi qabul qilinadi' });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'Serverda OPENAI_API_KEY sozlanmagan.',
    });
  }

  const form = formidable({
    multiples: false,
    maxFileSize: 25 * 1024 * 1024,
  });

  const parsed = await new Promise((resolve, reject) => {
    form.parse(req, (error, parsedFields, parsedFiles) => {
      if (error) reject(error);
      else resolve({ fields: parsedFields, files: parsedFiles });
    });
  }).catch((error) => ({ parseError: error }));

  if (parsed.parseError) {
    return res.status(400).json({
      error: `Yuklangan faylni o‘qib bo‘lmadi: ${parsed.parseError.message}`,
    });
  }

  const { fields, files } = parsed;
  const audioFile = Array.isArray(files.audio) ? files.audio[0] : files.audio;
  if (!audioFile) {
    return res.status(400).json({ error: 'Audio yoki video fayl topilmadi' });
  }

  const languageValue = Array.isArray(fields.language) ? fields.language[0] : fields.language;
  let tempPath;

  try {
    tempPath = audioFile.filepath;
    const blob = new Blob([fs.readFileSync(tempPath)], {
      type: audioFile.mimetype || 'application/octet-stream',
    });
    const formData = new FormData();
    formData.append('file', blob, audioFile.originalFilename || 'media.mp4');
    formData.append('model', 'whisper-1');
    formData.append('response_format', 'verbose_json');
    formData.append('timestamp_granularities[]', 'segment');
    if (languageValue && languageValue !== 'auto') {
      formData.append('language', languageValue);
    }

    const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
    });

    const result = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: result.error?.message || 'Speech-to-Text API xatosi',
      });
    }

    return res.status(200).json({
      language: result.language || languageValue || 'auto',
      text: result.text || '',
      segments: (result.segments || []).map((segment, index) => ({
        id: index + 1,
        start: segment.start,
        end: segment.end,
        text: String(segment.text || '').trim(),
      })),
    });
  } catch (error) {
    return res.status(500).json({
      error: `Server ichki xatosi: ${error.message}`,
    });
  } finally {
    if (tempPath) fs.unlink(tempPath, () => {});
  }
}
