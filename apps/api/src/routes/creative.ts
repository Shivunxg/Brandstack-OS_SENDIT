import { FastifyPluginAsync } from "fastify";
import { z } from "zod";

// POST /creative/generate — AI-powered ad copy generator.
// Calls Anthropic Messages API (claude-haiku-4-5) to generate platform-native ad copy
// given a product context, platform, and tone angle.
// Returns { headline, body, cta, hashtags, platform, tone }

const PLATFORM_SPECS: Record<string, { maxHeadline: number; maxBody: number; note: string }> = {
  META_FEED:     { maxHeadline: 40,  maxBody: 125, note: "Facebook/Instagram feed post. Primary text shown above image." },
  META_STORY:    { maxHeadline: 25,  maxBody: 60,  note: "Instagram/Facebook Story. Very short — viewer swipes quickly." },
  GOOGLE_DISPLAY:{ maxHeadline: 30,  maxBody: 90,  note: "Google Display Network. Clear headline + supporting description." },
  GOOGLE_SEARCH: { maxHeadline: 30,  maxBody: 90,  note: "Google Search ad. Headline must include the core keyword benefit." },
  WHATSAPP:      { maxHeadline: 60,  maxBody: 200, note: "WhatsApp broadcast. Conversational, friendly. No hard sell." },
};

const TONE_PROMPTS: Record<string, string> = {
  URGENCY:      "Create urgency and scarcity (limited stock, offer ends soon). Push the customer to act NOW.",
  SOCIAL_PROOF: "Lead with social proof — customer count, reviews, trust signals. Build credibility.",
  OFFER_LED:    "Lead with the discount or offer. Make the saving unmissable.",
  STORYTELLING: "Tell a mini story — paint the before/after transformation. Emotional, relatable.",
  BENEFIT_LED:  "Focus on the single most compelling product benefit. What problem does it solve?",
};

export const creativeRoutes: FastifyPluginAsync = async (fastify) => {

  fastify.post("/generate", {
    preHandler: [fastify.authenticate],
    config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const schema = z.object({
      productName:    z.string().min(1).max(200),
      productDesc:    z.string().max(500).optional(),
      price:          z.number().positive().optional(),
      comparePrice:   z.number().positive().optional(),
      category:       z.string().max(80).optional(),
      platform:       z.enum(["META_FEED", "META_STORY", "GOOGLE_DISPLAY", "GOOGLE_SEARCH", "WHATSAPP"]),
      tone:           z.enum(["URGENCY", "SOCIAL_PROOF", "OFFER_LED", "STORYTELLING", "BENEFIT_LED"]),
      language:       z.enum(["EN", "HI", "HINGLISH"]).default("EN"),
      storeName:      z.string().max(80).optional(),
      count:          z.number().int().min(1).max(3).default(1),
    });

    const parsed = schema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.flatten() });

    const p     = parsed.data;
    const spec  = PLATFORM_SPECS[p.platform]!;
    const tone  = TONE_PROMPTS[p.tone]!;
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) return reply.code(503).send({ ok: false, error: "AI creative generation not configured (ANTHROPIC_API_KEY missing)" });

    const discount = p.comparePrice && p.price && p.comparePrice > p.price
      ? Math.round(((p.comparePrice - p.price) / p.comparePrice) * 100)
      : null;

    const langInstructions: Record<string, string> = {
      EN:       "Write in English.",
      HI:       "Write in Hindi (Devanagari script).",
      HINGLISH: "Write in Hinglish — natural mix of Hindi and English as used in Indian social media.",
    };

    const systemPrompt = `You are a performance-marketing copywriter for Indian D2C brands.
You write concise, punchy ad copy that converts. You understand Indian consumer psychology —
value-consciousness, trust signals, and aspirational appeal.

Always respond with valid JSON only — no markdown, no prose outside the JSON.`;

    const userPrompt = `Write ${p.count === 1 ? "one ad creative" : `${p.count} ad creative variants`} for:

Product: ${p.productName}
${p.productDesc ? `Description: ${p.productDesc}` : ""}
Price: ${p.price ? `₹${p.price}` : "not specified"}${discount ? ` (${discount}% off ₹${p.comparePrice})` : ""}
${p.category ? `Category: ${p.category}` : ""}
${p.storeName ? `Brand: ${p.storeName}` : ""}

Platform: ${p.platform.replace("_", " ")} — ${spec.note}
Headline limit: ${spec.maxHeadline} characters
Body limit: ${spec.maxBody} characters

Tone instruction: ${tone}

${langInstructions[p.language]}

Return JSON in this exact shape:
{
  "creatives": [
    {
      "headline": "<max ${spec.maxHeadline} chars>",
      "body": "<max ${spec.maxBody} chars>",
      "cta": "<3-5 word call to action e.g. Shop Now>",
      "hashtags": ["<tag1>", "<tag2>", "<tag3>"]
    }
  ]
}

Rules:
- Never exceed the character limits
- hashtags: 3–5 relevant tags, no # prefix, lowercase
- cta must be an imperative phrase, 2–5 words
- Each variant must be meaningfully different${p.count > 1 ? ` (try different angles within the ${p.tone} tone)` : ""}`;

    let raw: string;
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key":         apiKey,
          "anthropic-version": "2023-06-01",
          "content-type":      "application/json",
        },
        body: JSON.stringify({
          model:      "claude-haiku-4-5-20251001",
          max_tokens: 800,
          system:     systemPrompt,
          messages:   [{ role: "user", content: userPrompt }],
        }),
        signal: AbortSignal.timeout(30_000),
      });

      if (!res.ok) {
        const err = await res.text();
        throw new Error(`Anthropic API error ${res.status}: ${err.slice(0, 200)}`);
      }

      const data = await res.json() as {
        content: { type: string; text: string }[];
      };
      raw = data.content.find((b) => b.type === "text")?.text ?? "";
    } catch (err) {
      fastify.log.error({ err }, "Creative generation failed");
      return reply.code(502).send({ ok: false, error: "AI generation failed — try again shortly" });
    }

    // Parse JSON from response
    let creatives: { headline: string; body: string; cta: string; hashtags: string[] }[];
    try {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error("No JSON in response");
      const parsed2 = JSON.parse(jsonMatch[0]) as { creatives: typeof creatives };
      creatives = parsed2.creatives ?? [];
      if (!creatives.length) throw new Error("Empty creatives array");
    } catch {
      // Fallback: return raw text as a single body
      creatives = [{
        headline: p.productName.slice(0, spec.maxHeadline),
        body: raw.slice(0, spec.maxBody),
        cta: "Shop Now",
        hashtags: [],
      }];
    }

    return reply.send({
      ok: true,
      data: {
        creatives,
        platform: p.platform,
        tone:     p.tone,
        language: p.language,
      },
    });
  });
};
