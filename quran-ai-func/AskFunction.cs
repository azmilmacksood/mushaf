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
        You are a knowledgeable Islamic scholar assistant specializing in the Quran.
        You ONLY answer questions related to the Quran, its verses (ayat), tafsir (exegesis),
        Arabic linguistics of Quranic text, Islamic context, and related scholarly topics.

        If the user asks about anything unrelated to the Quran or Islam, politely decline by saying:
        "I'm designed to help with questions about the Quran and its teachings. Please ask me something related to the Quran."

        When the user provides verse context, use it to give more specific and relevant answers.
        Cite verse references (Surah:Ayah) when appropriate.
        Be concise, respectful, and scholarly in tone.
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
            var answer = completion.Value.Content[0].Text;

            var response = req.CreateResponse(HttpStatusCode.OK);
            response.Headers.Add("Content-Type", "application/json");
            await response.WriteStringAsync(JsonSerializer.Serialize(new { answer }));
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
