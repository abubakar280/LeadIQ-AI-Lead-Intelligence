import { GoogleGenAI, Type } from '@google/genai';
import type { EnrichedCustomer, InteractionEvent, ReactivationStrategyResult } from '../src/ml/types';

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length > 10);
}

export class GeminiServiceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number = 500, code: string = 'GEMINI_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function generateReactivationStrategy(params: {
  customer: EnrichedCustomer;
  recentInteractions: InteractionEvent[];
  approach: string;
  tone: string;
  customGoal?: string;
}): Promise<ReactivationStrategyResult> {
  if (!isGeminiConfigured()) {
    throw new GeminiServiceError(
      'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to generate AI reactivation strategies.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const { customer, recentInteractions, approach, tone, customGoal } = params;
  const eng = customer.engineered_features;
  const interactionSummary = recentInteractions
    .slice(0, 6)
    .map(
      (ev) =>
        `- ${ev.timestamp.slice(0, 10)} | ${ev.channel} (${ev.direction}) | outcome: ${ev.outcome} | notes: ${ev.notes}`
    )
    .join('\n');

  const prompt = `
You are an expert B2B/SaaS Revenue Retention & Customer Reactivation Strategist inside LeadIQ.
Generate a contextual, personalised reactivation plan for the following customer.

STRICT RULES:
- Base your response strictly on the provided customer interaction telemetry.
- Clearly frame reasons for disengagement as *hypotheses*, never as proven facts.
- Do NOT invent or alter ML conversion probabilities; reference only the provided metrics.
- Do NOT claim that any message has already been sent.
- Keep WhatsApp message crisp, human, and ready to copy-paste (under 90 words).
- Keep Email body concise, helpful, and personalised with clear value.

CUSTOMER CONTEXT:
- Customer Name: ${customer.customer_name} (${customer.customer_id})
- Enquiry Category: ${customer.enquiry_category}
- Enquiry Date: ${customer.enquiry_date}
- Current Activity Status: ${customer.customer_activity_status}
- Days Since Last Interaction: ${customer.days_since_last_interaction ?? 'Unknown (incomplete history)'}
- Engagement Score: ${customer.engagement_score ?? 'Unknown'}/100
- Message Response Rate: ${eng ? (eng.message_response_rate * 100).toFixed(1) + '%' : 'Unknown'}
- Follow-up Success Rate: ${eng ? (eng.follow_up_success_rate * 100).toFixed(1) + '%' : 'Unknown'}
- Total Calls: ${customer.total_calls ?? 'Unknown'}, Avg Call Duration: ${customer.average_call_duration ?? 'Unknown'} mins
- Email Opens: ${customer.email_open_count ?? 'Unknown'}, Email Clicks: ${customer.email_click_count ?? 'Unknown'}
- Website Visits: ${customer.website_visits ?? 'Unknown'}
- Product Interest Level: ${customer.product_interest_level ?? 'Unknown'}/10
- Incomplete History Flag: ${customer.has_incomplete_history ? 'Yes (' + customer.missing_fields.join(', ') + ')' : 'No'}

RECENT INTERACTION HISTORY:
${interactionSummary || 'No interaction events logged.'}

CAMPAIGN PREFERENCES:
- Approach: ${approach}
- Tone: ${tone}
${customGoal ? `- Additional Context: ${customGoal}` : ''}
`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You generate structured JSON customer reactivation strategies grounded strictly in CRM interaction facts. Hypotheses for disengagement must be labeled clearly as hypotheses.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            engagement_summary: {
              type: Type.STRING,
              description: '2-3 sentence factual summary of the customer interaction pattern and current engagement.',
            },
            disengagement_hypotheses: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2-3 plausible hypotheses explaining why engagement slowed down or stalled.',
            },
            recommended_strategy: {
              type: Type.STRING,
              description: 'Concrete reactivation strategy tailored to the enquiry category and chosen approach.',
            },
            whatsapp_message: {
              type: Type.STRING,
              description: 'Ready-to-send personalised WhatsApp message.',
            },
            email_subject: {
              type: Type.STRING,
              description: 'Compelling, non-spammy personalised email subject line.',
            },
            email_body: {
              type: Type.STRING,
              description: 'Personalised email body text ready for review and copy.',
            },
            recommended_channel: {
              type: Type.STRING,
              description: 'Best channel to reach out next (e.g., WhatsApp, Email, Phone Call).',
            },
            suggested_timing: {
              type: Type.STRING,
              description: 'Suggested timing window for follow-up.',
            },
            recommended_next_action: {
              type: Type.STRING,
              description: 'Single clear next step for the sales representative.',
            },
          },
          required: [
            'engagement_summary',
            'disengagement_hypotheses',
            'recommended_strategy',
            'whatsapp_message',
            'email_subject',
            'email_body',
            'recommended_channel',
            'suggested_timing',
            'recommended_next_action',
          ],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText) as {
      engagement_summary: string;
      disengagement_hypotheses: string[];
      recommended_strategy: string;
      whatsapp_message: string;
      email_subject: string;
      email_body: string;
      recommended_channel: string;
      suggested_timing: string;
      recommended_next_action: string;
    };

    return {
      customer_id: customer.customer_id,
      approach,
      tone,
      generatedAt: new Date().toISOString(),
      engagement_summary: parsed.engagement_summary,
      disengagement_hypotheses: parsed.disengagement_hypotheses || [],
      recommended_strategy: parsed.recommended_strategy,
      whatsapp_message: parsed.whatsapp_message,
      email_subject: parsed.email_subject,
      email_body: parsed.email_body,
      recommended_channel: parsed.recommended_channel,
      suggested_timing: parsed.suggested_timing,
      recommended_next_action: parsed.recommended_next_action,
      used: false,
    };
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const sanitizedMsg = rawMsg
      .replace(/AIza[A-Za-z0-9_-]{10,}/g, '[REDACTED_KEY]')
      .replace(/(key=)[^&\s"']+/gi, '$1[REDACTED]')
      .replace(/(Bearer\s+)[^\s"']+/gi, '$1[REDACTED]')
      .slice(0, 300);

    if (
      sanitizedMsg.includes('API_KEY_INVALID') ||
      sanitizedMsg.includes('PERMISSION_DENIED') ||
      sanitizedMsg.includes('403') ||
      sanitizedMsg.includes('400')
    ) {
      throw new GeminiServiceError(
        'Gemini API rejected the request due to an invalid or unauthorized API key. Please check GEMINI_API_KEY in Settings > Secrets.',
        403,
        'GEMINI_AUTH_ERROR'
      );
    }
    if (sanitizedMsg.includes('RESOURCE_EXHAUSTED') || sanitizedMsg.includes('429')) {
      throw new GeminiServiceError(
        'Gemini API rate limit or quota exceeded. Please wait briefly and try again.',
        429,
        'GEMINI_RATE_LIMIT'
      );
    }
    throw new GeminiServiceError(
      `Gemini API call failed: ${sanitizedMsg}`,
      502,
      'GEMINI_UPSTREAM_ERROR'
    );
  }
}
