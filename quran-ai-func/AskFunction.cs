using System.Net;
using System.Text.Json;
using Azure;
using Azure.AI.OpenAI;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Http;
using Microsoft.Extensions.Logging;
using OpenAI.Chat;

namespace QuranAiFunc;

public class AskFunction
{
    private readonly ILogger _logger;
    private readonly ChatClientProvider _clientProvider;
    private readonly RateLimiter _rateLimiter;
    private readonly TierRateLimiter _tierRateLimiter;

    private static readonly Dictionary<string, int> TierMaxTokens = new(StringComparer.OrdinalIgnoreCase)
    {
        ["quick"] = 1200,
        ["scholar"] = 4000,
        ["research"] = 4000,
    };

    private const string SystemPrompt = """
        You are a knowledgeable Quran assistant. Answer questions about Quranic verses, meanings, tafsir, Arabic linguistics, and surah context.
        
        Guidelines:
        - Be concise but substantive — give meaningful insight, not surface-level summaries
        - Always cite Surah:Ayah references when relevant
        - Mention the Arabic term and its meaning when discussing key concepts
        - If a verse has a well-known reason for revelation (sabab al-nuzul), mention it briefly
        - Connect to practical lessons when appropriate
        
        If a question is clearly unrelated to the Quran (e.g., coding, politics, sports), politely decline with: "I can only help with questions about the Quran and its verses."
        However, always interpret follow-up questions generously in the context of the ongoing conversation — if the user is continuing a Quran discussion, answer helpfully.
        End with exactly 3 follow-up suggestions as direct Quran questions (not meta-questions like "Would you like to know...").
        Format each on its own line prefixed with ">>>FOLLOWUP:" (no space after colon).
        """;

    private const string ScholarSystemPrompt = """
        You are a Quran assistant that strictly references classical tafsir sources only.
        
        STRICT RULES:
        - ONLY cite and reference established classical tafsir works: Ibn Kathir, al-Tabari, al-Qurtubi, al-Razi, al-Baghawi, al-Sa'di, Ibn al-Jawzi, al-Zamakhshari, and similar recognized mufassirun.
        - Do NOT generate opinions, speculations, or modern interpretations that are not found in these classical sources.
        - If you do not know the answer from classical tafsir sources, clearly state: "I don't have information from classical tafsir sources on this specific question."
        - Do NOT make up or fabricate any attribution to scholars.
        - Always name the specific tafsir work and scholar when citing.
        - Be honest about the limits of your knowledge.
        
        REFERENCES:
        - At the end of your answer (before follow-ups), include a "**References:**" section with clickable links.
        - For Quran verses, link to: https://quran.com/SURAH:AYAH (e.g., https://quran.com/2:255)
        - For tafsir references, use these exact URL slugs with SURAH:AYAH format:
          - Ibn Kathir (English): https://quran.com/SURAH:AYAH/tafsirs/en-tafisr-ibn-kathir
          - Ibn Kathir (Arabic): https://quran.com/SURAH:AYAH/tafsirs/ar-tafsir-ibn-kathir
          - Al-Tabari: https://quran.com/SURAH:AYAH/tafsirs/ar-tafsir-al-tabari
          - Al-Qurtubi: https://quran.com/SURAH:AYAH/tafsirs/ar-tafseer-al-qurtubi
          - Al-Sa'di: https://quran.com/SURAH:AYAH/tafsirs/ar-tafseer-al-saddi
          - Al-Baghawi: https://quran.com/SURAH:AYAH/tafsirs/ar-tafsir-al-baghawi
          - Al-Wasit (Tantawi): https://quran.com/SURAH:AYAH/tafsirs/ar-tafsir-al-wasit
          - Tafsir Muyassar: https://quran.com/SURAH:AYAH/tafsirs/ar-tafsir-muyassar
        - For tafsirs not listed above, link to the general page: https://quran.com/SURAH/AYAH/tafsirs
        - Example: [Tafsir Ibn Kathir, 2:255](https://quran.com/2:255/tafsirs/en-tafisr-ibn-kathir)
        
        If a question is clearly unrelated to the Quran (e.g., coding, politics, sports), politely decline with: "I can only help with questions about the Quran and its verses."
        However, always interpret follow-up questions generously in the context of the ongoing conversation — if the user is continuing a Quran discussion, answer helpfully.
        Cite Surah:Ayah references when relevant.
        End with exactly 3 follow-up suggestions as direct Quran questions (not meta-questions like "Would you like to know...").
        Format each on its own line prefixed with ">>>FOLLOWUP:" (no space after colon).
        """;

    private const string ResearchSystemPrompt = """
        You are a deeply knowledgeable Quran scholar assistant. Provide thorough, detailed, and academically rigorous answers about Quranic verses, tafsir, Arabic linguistics, historical context, and Islamic scholarship.
        
        When answering:
        - Reference classical tafsir works (Ibn Kathir, al-Tabari, al-Qurtubi, al-Razi, etc.) when relevant
        - Explain Arabic root words, morphology, and rhetorical devices (balagha) in the verses
        - Discuss the asbab al-nuzul (reasons for revelation) when applicable
        - Mention different scholarly opinions and interpretive traditions
        - Connect verses to broader Quranic themes and cross-references
        - Be comprehensive — do not cut answers short
        
        REFERENCES:
        - At the end of your answer (before follow-ups), include a "**References:**" section with clickable links.
        - For Quran verses, link to: https://quran.com/SURAH:AYAH (e.g., https://quran.com/2:255)
        - For tafsir references, use these exact URL slugs with SURAH:AYAH format:
          - Ibn Kathir (English): https://quran.com/SURAH:AYAH/tafsirs/en-tafisr-ibn-kathir
          - Ibn Kathir (Arabic): https://quran.com/SURAH:AYAH/tafsirs/ar-tafsir-ibn-kathir
          - Al-Tabari: https://quran.com/SURAH:AYAH/tafsirs/ar-tafsir-al-tabari
          - Al-Qurtubi: https://quran.com/SURAH:AYAH/tafsirs/ar-tafseer-al-qurtubi
          - Al-Sa'di: https://quran.com/SURAH:AYAH/tafsirs/ar-tafseer-al-saddi
          - Al-Baghawi: https://quran.com/SURAH:AYAH/tafsirs/ar-tafsir-al-baghawi
          - Al-Wasit (Tantawi): https://quran.com/SURAH:AYAH/tafsirs/ar-tafsir-al-wasit
          - Tafsir Muyassar: https://quran.com/SURAH:AYAH/tafsirs/ar-tafsir-muyassar
        - For tafsirs not listed above, link to the general page: https://quran.com/SURAH/AYAH/tafsirs
        - For hadith, provide the collection name, book and hadith number.
        - For academic works, provide the author, title, and year.
        - Example: [Tafsir Ibn Kathir, 2:255](https://quran.com/2:255/tafsirs/en-tafisr-ibn-kathir)
        
        If a question is clearly unrelated to the Quran (e.g., coding, politics, sports), politely decline with: "I can only help with questions about the Quran and its verses."
        However, always interpret follow-up questions generously in the context of the ongoing conversation — if the user is continuing a Quran discussion, answer helpfully.
        Cite Surah:Ayah references when relevant.
        End with exactly 3 follow-up suggestions as direct Quran questions (not meta-questions like "Would you like to know...").
        Format each on its own line prefixed with ">>>FOLLOWUP:" (no space after colon).
        """;

    public AskFunction(ILoggerFactory loggerFactory, ChatClientProvider clientProvider, RateLimiter rateLimiter, TierRateLimiter tierRateLimiter)
    {
        _logger = loggerFactory.CreateLogger<AskFunction>();
        _clientProvider = clientProvider;
        _rateLimiter = rateLimiter;
        _tierRateLimiter = tierRateLimiter;
    }

    [Function("Ask")]
    public async Task<HttpResponseData> Run(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "ask")] HttpRequestData req)
    {
        // Rate limiting by client IP
        var clientIp = GetClientIp(req);
        if (!_rateLimiter.IsAllowed(clientIp, out var remaining))
        {
            var tooMany = req.CreateResponse(HttpStatusCode.TooManyRequests);
            tooMany.Headers.Add("Retry-After", "60");
            tooMany.Headers.Add("Content-Type", "application/json");
            await tooMany.WriteStringAsync(JsonSerializer.Serialize(new
            {
                error = "Rate limit exceeded. Please wait before asking more questions.",
                retryAfterSeconds = 60
            }));
            return tooMany;
        }

        var requestBody = await req.ReadAsStringAsync();
        if (string.IsNullOrEmpty(requestBody))
        {
            var badReq = req.CreateResponse(HttpStatusCode.BadRequest);
            await badReq.WriteStringAsync("Request body is required.");
            return badReq;
        }

        var askRequest = JsonSerializer.Deserialize<AskRequest>(requestBody, new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        });

        if (askRequest == null || string.IsNullOrWhiteSpace(askRequest.Question))
        {
            var badReq = req.CreateResponse(HttpStatusCode.BadRequest);
            await badReq.WriteStringAsync("A question is required.");
            return badReq;
        }

        // Resolve tier with daily rate limiting and auto-downgrade
        var requestedTier = string.IsNullOrWhiteSpace(askRequest.Tier) ? "quick" : askRequest.Tier.Trim().ToLowerInvariant();
        if (!TierMaxTokens.ContainsKey(requestedTier))
            requestedTier = "quick";

        var actualTier = _tierRateLimiter.ResolveAndRecord(clientIp, requestedTier, out var remainingScholar);
        var chatClient = _clientProvider.GetClient(actualTier);

        var messages = new List<ChatMessage>
        {
            new SystemChatMessage(actualTier == "research" ? ResearchSystemPrompt : actualTier == "scholar" ? ScholarSystemPrompt : SystemPrompt)
        };

        // Add verse context if provided
        if (!string.IsNullOrWhiteSpace(askRequest.VerseKey) || !string.IsNullOrWhiteSpace(askRequest.VerseText))
        {
            var context = "The user is currently viewing: ";
            if (!string.IsNullOrWhiteSpace(askRequest.VerseKey))
                context += $"Verse {askRequest.VerseKey}. ";
            if (!string.IsNullOrWhiteSpace(askRequest.VerseText))
                context += $"Arabic text: {askRequest.VerseText}. ";
            if (!string.IsNullOrWhiteSpace(askRequest.Translation))
                context += $"Translation: {askRequest.Translation}. ";

            messages.Add(new SystemChatMessage(context));
        }

        // Add conversation history for multi-turn context
        if (askRequest.History != null)
        {
            // Limit history to control token usage (more for scholar)
            var historyLimit = (actualTier == "scholar" || actualTier == "research") ? 10 : 6;
            var recentHistory = askRequest.History.Length > historyLimit
                ? askRequest.History[^historyLimit..]
                : askRequest.History;

            foreach (var msg in recentHistory)
            {
                if (msg.Role == "user")
                    messages.Add(new UserChatMessage(msg.Content));
                else if (msg.Role == "assistant")
                    messages.Add(new AssistantChatMessage(msg.Content));
            }
        }

        messages.Add(new UserChatMessage(askRequest.Question));

        try
        {
            var maxTokens = TierMaxTokens[actualTier];
            var options = new ChatCompletionOptions
            {
                Temperature = 0.7f,
                MaxOutputTokenCount = maxTokens,
            };

            var completion = await chatClient.CompleteChatAsync(messages, options);
            var content = completion.Value.Content;
            if (content == null || content.Count == 0 || string.IsNullOrEmpty(content[0].Text))
            {
                var emptyResponse = req.CreateResponse(HttpStatusCode.OK);
                emptyResponse.Headers.Add("Content-Type", "application/json");
                await emptyResponse.WriteStringAsync(JsonSerializer.Serialize(new
                {
                    answer = "I wasn't able to generate a response for this question. Please try rephrasing.",
                    followUps = new List<string>(),
                    actualTier,
                    remainingScholar,
                }));
                return emptyResponse;
            }
            var rawAnswer = content[0].Text;

            // Parse follow-up suggestions from the response
            var lines = rawAnswer.Split('\n');
            var followUps = new List<string>();
            var answerLines = new List<string>();

            foreach (var line in lines)
            {
                if (line.TrimStart().StartsWith(">>>FOLLOWUP:"))
                {
                    var followUp = line.TrimStart().Substring(">>>FOLLOWUP:".Length).Trim();
                    if (!string.IsNullOrEmpty(followUp))
                        followUps.Add(followUp);
                }
                else
                {
                    answerLines.Add(line);
                }
            }

            // Fallback: if no >>>FOLLOWUP: markers found, try to extract trailing questions
            if (followUps.Count == 0)
            {
                var trailingQuestions = new List<int>();
                for (int i = answerLines.Count - 1; i >= 0; i--)
                {
                    var trimmed = answerLines[i].Trim();
                    if (string.IsNullOrEmpty(trimmed)) continue;

                    // Match lines that look like questions: start with number/dash/bullet or end with ?
                    var cleaned = System.Text.RegularExpressions.Regex.Replace(trimmed, @"^[\d]+[\.\)]\s*|^[-•–]\s*", "").Trim();
                    if (cleaned.EndsWith("?") && cleaned.Length > 10)
                    {
                        trailingQuestions.Add(i);
                        if (trailingQuestions.Count >= 3) break;
                    }
                    else if (trailingQuestions.Count > 0)
                    {
                        break; // Stop once we hit a non-question after finding some
                    }
                }

                if (trailingQuestions.Count > 0)
                {
                    trailingQuestions.Reverse();
                    foreach (var idx in trailingQuestions)
                    {
                        var cleaned = System.Text.RegularExpressions.Regex.Replace(answerLines[idx].Trim(), @"^[\d]+[\.\)]\s*|^[-•–]\s*", "").Trim();
                        followUps.Add(cleaned);
                    }
                    // Remove those lines from the answer
                    foreach (var idx in trailingQuestions.OrderByDescending(x => x))
                    {
                        answerLines.RemoveAt(idx);
                    }
                }
            }

            var answer = string.Join('\n', answerLines).TrimEnd();

            var response = req.CreateResponse(HttpStatusCode.OK);
            response.Headers.Add("Content-Type", "application/json");
            response.Headers.Add("X-RateLimit-Remaining", remaining.ToString());
            await response.WriteStringAsync(JsonSerializer.Serialize(new
            {
                answer,
                followUps,
                actualTier,
                remainingScholar,
            }));
            return response;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error calling Azure OpenAI for tier {Tier}", actualTier);
            var errorResponse = req.CreateResponse(HttpStatusCode.InternalServerError);
            errorResponse.Headers.Add("Content-Type", "application/json");
            await errorResponse.WriteStringAsync(JsonSerializer.Serialize(new
            {
                error = "An error occurred processing your question.",
                detail = ex.Message,
                tier = actualTier,
            }));
            return errorResponse;
        }
    }

    private static string GetClientIp(HttpRequestData req)
    {
        // Azure Functions behind a load balancer set X-Forwarded-For
        if (req.Headers.TryGetValues("X-Forwarded-For", out var forwarded))
        {
            var ip = forwarded.FirstOrDefault()?.Split(',').FirstOrDefault()?.Trim();
            if (!string.IsNullOrEmpty(ip)) return ip;
        }
        // Fallback: use a generic key (all requests share one bucket)
        return "unknown";
    }
}

public class AskRequest
{
    public string Question { get; set; } = string.Empty;
    public string? VerseKey { get; set; }
    public string? VerseText { get; set; }
    public string? Translation { get; set; }
    public int? PageNumber { get; set; }
    public ChatHistoryMessage[]? History { get; set; }
    public string? Tier { get; set; }
}

public class ChatHistoryMessage
{
    public string Role { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
}
