import 'server-only'

import { GoogleGenAI } from '@google/genai'

export const DEFAULT_EU_VERTEX_LOCATION = 'europe-north1'

export type GenAiResidencyMode =
  | 'eu-vertex-hamina'
  | 'eu-vertex'
  | 'global-api-key'
  | 'unconfigured'

export interface GenAiResidencyStatus {
  configured: boolean
  mode: GenAiResidencyMode
  vertexai: boolean
  location: string | null
  euDataResidencyGuaranteed: boolean
}

function isVertexAiEnabled(): boolean {
  const flag = process.env.GOOGLE_GENAI_USE_VERTEXAI?.trim().toLowerCase()
  return flag === 'true' || flag === '1' || flag === 'yes'
}

export function getGenAiResidencyStatus(): GenAiResidencyStatus {
  const project = process.env.GOOGLE_CLOUD_PROJECT?.trim() || ''
  const location = process.env.GOOGLE_CLOUD_LOCATION?.trim() || DEFAULT_EU_VERTEX_LOCATION

  if (isVertexAiEnabled() && project) {
    const isEu = location.toLowerCase().startsWith('europe-') || location.toLowerCase() === 'eu'
    const isHamina = location.toLowerCase() === 'europe-north1'
    return {
      configured: true,
      mode: isHamina ? 'eu-vertex-hamina' : isEu ? 'eu-vertex' : 'global-api-key',
      vertexai: true,
      location,
      euDataResidencyGuaranteed: isEu,
    }
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || ''
  if (apiKey) {
    return {
      configured: true,
      mode: 'global-api-key',
      vertexai: false,
      location: null,
      euDataResidencyGuaranteed: false,
    }
  }

  return {
    configured: false,
    mode: 'unconfigured',
    vertexai: false,
    location: null,
    euDataResidencyGuaranteed: false,
  }
}

export function isAgGenAiConfigured(): boolean {
  return getGenAiResidencyStatus().configured
}

/**
 * Creates a `@google/genai` client prioritizing EU-sovereign Vertex AI
 * (`GOOGLE_GENAI_USE_VERTEXAI=true`, `GOOGLE_CLOUD_PROJECT`, default `europe-north1` Hamina)
 * and falling back to `GEMINI_API_KEY` / `GOOGLE_API_KEY` when Vertex AI is not enabled.
 */
export function createAgGenAiClient(): GoogleGenAI | null {
  const project = process.env.GOOGLE_CLOUD_PROJECT?.trim() || ''
  const location = process.env.GOOGLE_CLOUD_LOCATION?.trim() || DEFAULT_EU_VERTEX_LOCATION

  if (isVertexAiEnabled() && project) {
    return new GoogleGenAI({
      vertexai: true,
      project,
      location,
    })
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || ''
  if (!apiKey) return null

  return new GoogleGenAI({ apiKey })
}
