import { z } from "zod";

/**
 * The slide outline Claude returns. Shared by the API route (as the structured-output
 * format) and the browser generator (to type the reply). Limits like "at most 5 bullets"
 * live in the prompt and are enforced again in code, since the schema can't express them.
 */
export const DeckOutlineSchema = z.object({
  title: z.string().describe("Deck title, short."),
  occasion: z.string().describe("Where or to whom it is presented, e.g. 'Seed pitch · 5 min'."),
  slides: z.array(
    z.object({
      section: z.string().describe("Short uppercase label, e.g. PROBLEM."),
      title: z.string().describe("The slide headline."),
      subtitle: z.string().describe("One supporting sentence, or empty."),
      bullets: z.array(z.string()).describe("0-5 short bullets."),
      stats: z
        .array(
          z.object({
            label: z.string().describe("1-3 words, e.g. 'MRR' or 'Kitchens onboarded'."),
            value: z.string(),
            delta: z.string().describe("Change, e.g. '+82% vs Q3', or empty."),
          })
        )
        .describe("0-3 headline numbers, copied from the metrics files. Never invented."),
      speakerNotes: z.string().describe("What the presenter says on this slide."),
      topicKeywords: z
        .array(z.string())
        .describe("2-5 lowercase words a presenter might say to jump here, e.g. 'pricing'."),
      layout: z.enum(["cover", "thesis", "metrics-callout"]),
      metricsFile: z
        .string()
        .nullable()
        .describe("Exact file name of the metrics file this slide's numbers come from, or null."),
    })
  ),
});

export type DeckOutline = z.infer<typeof DeckOutlineSchema>;
