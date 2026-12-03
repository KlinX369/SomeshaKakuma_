# Backend configuration

## Course-material AI assistant

Course Q&A uses an OpenAI-compatible embeddings and chat API. Configure these values in the backend environment; do not put API keys in frontend configuration:

```env
AI_API_KEY=<provider key>
AI_EMBEDDING_MODEL=<embedding model>
AI_CHAT_MODEL=<chat model>
AI_EMBEDDING_DIMENSIONS=1536
AI_BASE_URL=<optional OpenAI-compatible API URL>
ATLAS_VECTOR_INDEX_NAME=course_material_vector
AI_TRANSCRIPTION_MODEL=whisper-1
```

`AI_API_KEY` may instead be supplied as `OPENAI_API_KEY` or `OPENROUTER_API_KEY`. When using OpenRouter, the service selects its OpenAI-compatible base URL unless `AI_BASE_URL` is set. Set `AI_EMBEDDING_DIMENSIONS` to the exact output dimension of the selected embedding model.

Create an Atlas Vector Search index on the `materialchunks` collection. Use the configured dimensions and include the three filter paths:

```json
{
  "fields": [
    { "type": "vector", "path": "embedding", "numDimensions": 1536, "similarity": "cosine" },
    { "type": "filter", "path": "schoolId" },
    { "type": "filter", "path": "classSubjectId" },
    { "type": "filter", "path": "materialId" }
  ]
}
```

If the vector index has a different name or dimension, update the matching environment values. Course files are indexed when an instructor saves them as material. Students can retrieve context only from published materials belonging to subjects they are enrolled in.

Course file study tools also support PNG, JPEG, and WebP image text extraction, plus MP4/WebM audio transcription. Image extraction requires a multimodal chat model; video transcription uses `AI_TRANSCRIPTION_MODEL` (default `whisper-1`). The AI indexing pipeline currently accepts files up to 30 MB, with images limited to 10 MB. On successful indexing it stores a short summary and flashcards on the material. The per-file student assistant retrieves excerpts only from the selected published material; student access is checked against enrolled subjects.

## Verified documents

Set a stable, private signing secret before issuing documents:

```env
DOCUMENT_SIGNING_SECRET=<random secret of at least 32 characters>
FRONTEND_URL=<public frontend URL>
```

`DOCUMENT_SIGNING_SECRET` is used to sign immutable document snapshots. The service falls back to `JWT_SECRET` if it is unset, but a dedicated stable secret avoids invalidating verification signatures when authentication keys rotate. Never expose either secret to the frontend or commit real values.

Report-card emails include a colored PDF attachment rendered from the school's active report-card template. Each issuance gets a verification reference in the form `SK-<school-tag>-<random-token>`: the school tag is derived with HMAC from the signing secret and school ID, and the token contains 128 random bits. The PDF includes this reference and a QR code that opens the read-only verification page. Existing `SK-<random-token>` references remain verifiable.

Email delivery uses the existing SMTP settings (`EMAIL_USER` and `EMAIL_APP_PASSWORD`). The PDF and QR tests use generated sample data and a mocked mail transport; they do not send email or write to MongoDB.
