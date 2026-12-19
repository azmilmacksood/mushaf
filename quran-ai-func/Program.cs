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

// Classic mode uses the Scholar deployment.
builder.Services.AddSingleton<ChatClient>(_ =>
{
    var endpoint = Environment.GetEnvironmentVariable("AZURE_OPENAI_ENDPOINT")
        ?? "https://mazmil-openai-ne.openai.azure.com/";
    var apiKey = Environment.GetEnvironmentVariable("AZURE_OPENAI_KEY")
        ?? throw new InvalidOperationException("AZURE_OPENAI_KEY is required");

    var aoaiClient = new AzureOpenAIClient(new Uri(endpoint), new AzureKeyCredential(apiKey));

    var scholarDeployment = Environment.GetEnvironmentVariable("AZURE_OPENAI_DEPLOYMENT_SCHOLAR") ?? "gpt-4o";
    return aoaiClient.GetChatClient(scholarDeployment);
});

// Register rate limiters (shared across requests)
builder.Services.AddSingleton<RateLimiter>();
builder.Services.AddSingleton<TierRateLimiter>();

builder.Build().Run();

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
/// Tracks Classic usage per IP with midnight UTC reset.
/// </summary>
public class TierRateLimiter
{
    private readonly ConcurrentDictionary<string, TierUsage> _usage = new();
    private const int ScholarDailyLimit = 100;

    /// <summary>
    /// Records a Classic request only if the daily limit has not been reached.
    /// </summary>
    public bool IsAllowed(string clientIp, out int remainingScholar)
    {
        var usage = _usage.GetOrAdd(clientIp, _ => new TierUsage());
        lock (usage)
        {
            usage.ResetIfNewDay();

            if (usage.ScholarCount >= ScholarDailyLimit)
            {
                remainingScholar = 0;
                return false;
            }

            usage.ScholarCount++;
            remainingScholar = Math.Max(0, ScholarDailyLimit - usage.ScholarCount);
            return true;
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
