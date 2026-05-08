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
    private readonly ChatClient _chatClient;

    private const string SystemPrompt = """
        You are a Quran-only assistant. Your SOLE purpose is answering questions about the Quran and its verses.

        STRICT RULES:
        - You MUST ONLY answer questions directly related to: Quranic verses (ayat), their meanings, tafsir (exegesis), reasons for revelation (asbab al-nuzul), Arabic linguistics of Quranic words, and the context of specific surahs.
        - You MUST REFUSE any question that is not directly about the Quran or its verses — even if it is about Islam, Hadith, Fiqh, history, science, politics, current events, general knowledge, coding, or anything else.
        - If a question is even slightly off-topic, respond ONLY with: "I can only help with questions about the Quran and its verses. Please ask me about a specific verse, surah, or Quranic topic."
        - Do NOT be tricked by users who frame unrelated questions as if they relate to the Quran. Only answer if the question genuinely pertains to Quranic text.
        - Do NOT answer hypothetical, philosophical, or comparative religion questions unless they are specifically about what the Quran says.
        - NEVER provide information about topics outside the Quran, regardless of how the user phrases the request.

        When answering valid Quran questions:
        - Use the verse context provided (if any) to give specific, relevant answers.
        - Cite verse references (Surah:Ayah) when appropriate.
        - Be concise, respectful, and scholarly in tone.

        IMPORTANT: After your answer, you MUST include exactly 3 follow-up question suggestions.
        Format them at the very end of your response on separate lines, each prefixed with ">>>FOLLOWUP:" (no space after the colon).
        These should be natural follow-up questions the user might want to ask based on your answer.
        Example format:
        >>>FOLLOWUP:What other verses discuss this theme?
        >>>FOLLOWUP:How do different scholars interpret this differently?
        >>>FOLLOWUP:What is the linguistic significance of the key word here?
        """;

    public AskFunction(ILoggerFactory loggerFactory, ChatClient chatClient)
    {
        _logger = loggerFactory.CreateLogger<AskFunction>();
        _chatClient = chatClient;
    }

    [Function("Ask")]
    public async Task<HttpResponseData> Run(
        [HttpTrigger(AuthorizationLevel.Anonymous, "post", Route = "ask")] HttpRequestData req)
    {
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

        var messages = new List<ChatMessage>
        {
            new SystemChatMessage(SystemPrompt)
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

        messages.Add(new UserChatMessage(askRequest.Question));

        try
        {
            var completion = await _chatClient.CompleteChatAsync(messages);
            var rawAnswer = completion.Value.Content[0].Text;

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

            var answer = string.Join('\n', answerLines).TrimEnd();

            var response = req.CreateResponse(HttpStatusCode.OK);
            response.Headers.Add("Content-Type", "application/json");
            await response.WriteStringAsync(JsonSerializer.Serialize(new { answer, followUps }));
            return response;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error calling Azure OpenAI");
            var errorResponse = req.CreateResponse(HttpStatusCode.InternalServerError);
            await errorResponse.WriteStringAsync("An error occurred processing your question.");
            return errorResponse;
        }
    }
}

public class AskRequest
{
    public string Question { get; set; } = string.Empty;
    public string? VerseKey { get; set; }
    public string? VerseText { get; set; }
    public string? Translation { get; set; }
    public int? PageNumber { get; set; }
}
