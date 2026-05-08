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

// Register Azure OpenAI ChatClient — defaults to gpt-4o-mini for cost efficiency
builder.Services.AddSingleton<ChatClient>(_ =>
{
    var endpoint = Environment.GetEnvironmentVariable("AZURE_OPENAI_ENDPOINT")
        ?? "https://mazmil-openai-ne.openai.azure.com/";
    var apiKey = Environment.GetEnvironmentVariable("AZURE_OPENAI_KEY")
        ?? throw new InvalidOperationException("AZURE_OPENAI_KEY is required");
    var deployment = Environment.GetEnvironmentVariable("AZURE_OPENAI_DEPLOYMENT") ?? "gpt-4o-mini";

    var client = new AzureOpenAIClient(new Uri(endpoint), new AzureKeyCredential(apiKey));
    return client.GetChatClient(deployment);
});

// Register rate limiter (shared across requests)
builder.Services.AddSingleton<RateLimiter>();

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
