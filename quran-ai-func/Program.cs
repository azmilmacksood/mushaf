using System;
using System.Collections.Concurrent;
using Azure;
using Azure.AI.OpenAI;
using Microsoft.Azure.Functions.Worker;
using Microsoft.Azure.Functions.Worker.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using OpenAI.Chat;

var builder = FunctionsApplication.CreateBuilder(args);

builder.ConfigureFunctionsWebApplication();

// Register ChatClientProvider with per-tier ChatClients
builder.Services.AddSingleton<ChatClientProvider>(_ =>
{
    var endpoint = Environment.GetEnvironmentVariable("AZURE_OPENAI_ENDPOINT")
        ?? "https://mazmil-openai-ne.openai.azure.com/";
    var apiKey = Environment.GetEnvironmentVariable("AZURE_OPENAI_KEY")
        ?? throw new InvalidOperationException("AZURE_OPENAI_KEY is required");

    var aoaiClient = new AzureOpenAIClient(new Uri(endpoint), new AzureKeyCredential(apiKey));

    // Quick tier: gpt-4o-mini
    var quickDeployment = Environment.GetEnvironmentVariable("AZURE_OPENAI_DEPLOYMENT") ?? "gpt-4o-mini";
    var quickClient = aoaiClient.GetChatClient(quickDeployment);

    // Scholar tier: gpt-4o
    var scholarDeployment = Environment.GetEnvironmentVariable("AZURE_OPENAI_DEPLOYMENT_SCHOLAR") ?? "gpt-4o";
    var scholarClient = aoaiClient.GetChatClient(scholarDeployment);

    return new ChatClientProvider(quickClient, scholarClient);
});

// Keep singleton ChatClient for backward compatibility (points to quick tier)
builder.Services.AddSingleton<ChatClient>(sp => sp.GetRequiredService<ChatClientProvider>().GetClient("quick"));

// Register rate limiters (shared across requests)
builder.Services.AddSingleton<RateLimiter>();
builder.Services.AddSingleton<TierRateLimiter>();

builder.Build().Run();

/// <summary>
/// Provides ChatClient instances keyed by tier name (quick / scholar / research).
/// </summary>
public class ChatClientProvider
{
    private readonly Dictionary<string, ChatClient> _clients;

    public ChatClientProvider(ChatClient quick, ChatClient scholar)
    {
        _clients = new Dictionary<string, ChatClient>(StringComparer.OrdinalIgnoreCase)
        {
            ["quick"] = quick,
            ["scholar"] = scholar,
            ["research"] = scholar,
        };
    }

    public ChatClient GetClient(string tier) =>
        _clients.TryGetValue(tier, out var client) ? client : _clients["quick"];
}

/// <summary>
/// Simple sliding-window rate limiter per IP address.
/// Configurable via RATE_LIMIT_MAX_REQUESTS (default 30) and RATE_LIMIT_WINDOW_MINUTES (default 60).
/// </summary>
public class RateLimiter
{
    private readonly ConcurrentDictionary<string, List<DateTimeOffset>> _requests = new();
    private readonly int _maxRequests;
    private readonly TimeSpan _window;

    public RateLimiter()
    {
        _maxRequests = int.TryParse(Environment.GetEnvironmentVariable("RATE_LIMIT_MAX_REQUESTS"), out var max) ? max : 30;
        var windowMinutes = int.TryParse(Environment.GetEnvironmentVariable("RATE_LIMIT_WINDOW_MINUTES"), out var win) ? win : 60;
        _window = TimeSpan.FromMinutes(windowMinutes);
    }

    public bool IsAllowed(string clientIp, out int remaining)
    {
        var now = DateTimeOffset.UtcNow;
        var cutoff = now - _window;

        var timestamps = _requests.GetOrAdd(clientIp, _ => new List<DateTimeOffset>());
        lock (timestamps)
        {
            timestamps.RemoveAll(t => t < cutoff);
            remaining = Math.Max(0, _maxRequests - timestamps.Count);
            if (timestamps.Count >= _maxRequests)
                return false;
            timestamps.Add(now);
            remaining = Math.Max(0, _maxRequests - timestamps.Count);
            return true;
        }
    }
}

/// <summary>
/// Per-tier daily rate limiter. Tracks scholar/research usage per IP with midnight UTC reset.
/// </summary>
public class TierRateLimiter
{
    private readonly ConcurrentDictionary<string, TierUsage> _usage = new();
    private const int ScholarDailyLimit = 10;

    /// <summary>
    /// Checks if the requested tier is allowed. If not, downgrades to quick.
    /// Records usage for the tier that is ultimately used.
    /// </summary>
    public string ResolveAndRecord(string clientIp, string requestedTier, out int remainingScholar)
    {
        var usage = _usage.GetOrAdd(clientIp, _ => new TierUsage());
        lock (usage)
        {
            usage.ResetIfNewDay();

            var tier = requestedTier.ToLowerInvariant();

            // Both scholar and research share the same daily limit
            if ((tier == "scholar" || tier == "research") && usage.ScholarCount >= ScholarDailyLimit)
                tier = "quick";

            if (tier == "scholar" || tier == "research")
                usage.ScholarCount++;

            remainingScholar = Math.Max(0, ScholarDailyLimit - usage.ScholarCount);
            return tier;
        }
    }

    public int GetRemainingScholar(string clientIp)
    {
        if (!_usage.TryGetValue(clientIp, out var usage))
            return ScholarDailyLimit;

        lock (usage)
        {
            usage.ResetIfNewDay();
            return Math.Max(0, ScholarDailyLimit - usage.ScholarCount);
        }
    }

    private class TierUsage
    {
        public int ScholarCount;
        public DateTime LastResetDate = DateTime.UtcNow.Date;

        public void ResetIfNewDay()
        {
            var today = DateTime.UtcNow.Date;
            if (today > LastResetDate)
            {
                ScholarCount = 0;
                LastResetDate = today;
            }
        }
    }
}
