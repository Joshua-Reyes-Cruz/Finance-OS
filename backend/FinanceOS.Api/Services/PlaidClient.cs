using System.Net.Http.Json;
using System.Text.Json;

namespace FinanceOS.Api.Services;

public sealed class PlaidOptions
{
    public string ClientId { get; set; } = string.Empty;
    public string Secret { get; set; } = string.Empty;
    public string Environment { get; set; } = "sandbox";
    public string ClientName { get; set; } = "Finance OS";
    public string[] Products { get; set; } = ["transactions"];
    public string[] AdditionalConsentedProducts { get; set; } = ["investments"];
    public string[] CountryCodes { get; set; } = ["US"];

    public string BaseUrl => Environment.ToLowerInvariant() switch
    {
        "production" => "https://production.plaid.com",
        "development" => "https://development.plaid.com",
        _ => "https://sandbox.plaid.com",
    };
}

public interface IPlaidClient
{
    Task<JsonDocument> PostAsync(string path, object payload, CancellationToken cancellationToken = default);
}

public sealed class PlaidClient(
    HttpClient httpClient,
    Microsoft.Extensions.Options.IOptions<PlaidOptions> options) : IPlaidClient
{
    private readonly PlaidOptions _options = options.Value;

    public async Task<JsonDocument> PostAsync(
        string path,
        object payload,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(_options.ClientId) ||
            string.IsNullOrWhiteSpace(_options.Secret))
        {
            throw new InvalidOperationException(
                "Plaid credentials are not configured. Set PLAID_CLIENT_ID and PLAID_SECRET.");
        }

        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            new Uri(new Uri(_options.BaseUrl), path));
        request.Content = JsonContent.Create(MergeCredentials(payload));

        using var response = await httpClient.SendAsync(request, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
        {
            throw new InvalidOperationException(
                $"Plaid request failed with status {(int)response.StatusCode}: {body}");
        }

        return JsonDocument.Parse(body);
    }

    private Dictionary<string, object?> MergeCredentials(object payload)
    {
        var serialized = JsonSerializer.SerializeToElement(payload);
        var values = serialized.EnumerateObject()
            .ToDictionary(property => property.Name, property => (object?)property.Value.Clone());
        values["client_id"] = _options.ClientId;
        values["secret"] = _options.Secret;
        return values;
    }
}
