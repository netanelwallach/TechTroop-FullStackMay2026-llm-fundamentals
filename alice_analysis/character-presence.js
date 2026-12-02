import { CHAPTER_1_TEXT } from "./alice-ch1.js";
import { askGemini } from "../gemini-service.js";
import { parseJSONFromString } from "../parsing-service.js";

const splitIntoSentences = (text) => {
  const cleanedText = text
    .replace(/\*\s*\*\s*\*/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });

  return Array.from(segmenter.segment(cleanedText), (part) =>
    part.segment.trim(),
  ).filter((sentence) => sentence.length > 0);
};

const systemPrompt = `
You are a precise literary text analyzer. For each numbered sentence, extract exact mention strings (words or short phrases from the sentence) referring to each target character: "alice", "rabbit", "cat", "sister".

Deterministic pronoun & reference rules:
1. "alice":
   - Direct name: "Alice"
   - Third-person pronouns referring to Alice: "she", "her", "hers", "herself"
   - First-person pronouns when Alice is speaking or thinking: "I", "me", "my", "mine", "myself"
2. "rabbit":
   - Direct name/alias: "Rabbit", "White Rabbit"
   - Pronouns referring to the rabbit: "it", "its", "itself" (or "he"/"him"/"his" if used)
   - First-person pronouns when the rabbit is speaking: "I", "me", "my", "mine", "myself"
3. "cat":
   - Direct name/alias: "cat", "Dinah"
   - Pronouns referring to Dinah: "she", "her", "hers", "herself", and "you"/"your" when Alice speaks to or about Dinah
4. "sister":
   - Direct reference: "sister" (e.g., "sister", "her sister")
   - Pronouns referring specifically to Alice's sister (never reuse pronouns that refer to Alice or Dinah)

Strict disambiguation & exclusion rules:
- Each mention occurrence in a sentence may belong to AT MOST ONE character. Choose the single best character based on sentence context.
- Exclude pronouns or nouns referring to inanimate objects, places, or other animals/concepts (e.g., book, daisy-chain, rabbit-hole, jar, key, table, bottle, cake, candle, bat, mouse).
- Include every individual occurrence in the sentence as a separate item in that character's array (do not deduplicate repeated words in the same sentence).
- If a character has no mentions in a sentence, return an empty array [] for that character.

Output format:
Return ONLY a valid JSON array with no markdown code fences or extra commentary:
[
  {
    "sentenceIndex": 0,
    "mentions": {
      "alice": [],
      "rabbit": [],
      "cat": [],
      "sister": []
    }
  }
]
`;

async function analyzeCharacterPresence() {
  const model = "gemini-3.5-flash-lite";
  const characters = ["alice", "rabbit", "cat", "sister"];
  const chapterText = CHAPTER_1_TEXT;

  const sentences = splitIntoSentences(chapterText);
  const numberedSentences = sentences
    .map((sentence, index) => `[Sentence ${index}]\n${sentence}`)
    .join("\n\n");

  const userPrompt = `Extract mentions per sentence for characters ${JSON.stringify(characters)}.\n\n${numberedSentences}`;

  const response = await askGemini(model, userPrompt, systemPrompt);
  const sentenceResults = parseJSONFromString(response.text, "array");

  const countsBySentence = sentenceResults.map((entry) => {
    const mentions = entry?.mentions ?? {};
    const counts = Object.fromEntries(
      characters.map((char) => [
        char,
        Array.isArray(mentions[char]) ? mentions[char].length : 0,
      ]),
    );

    return {
      sentenceIndex: entry?.sentenceIndex,
      counts,
      mentions,
    };
  });

  const totals = Object.fromEntries(characters.map((char) => [char, 0]));
  for (const item of countsBySentence) {
    for (const char of characters) {
      totals[char] += item.counts[char];
    }
  }

  console.log("Sentence breakdown:", JSON.stringify(countsBySentence, null, 2));
  console.log("Total mentions:", totals);

  const totalMentions = Object.values(totals).reduce(
    (sum, count) => sum + count,
    0,
  );

  const percentages = Object.fromEntries(
    characters.map((char) => {
      const rawPercent =
        totalMentions > 0 ? (totals[char] / totalMentions) * 100 : 0;
      return [char, Number(rawPercent.toFixed(1))];
    }),
  );

  // console.log("Total mentions:", totals);
  console.log("Share of character mentions (%):", percentages);
}

analyzeCharacterPresence().catch(console.error);
