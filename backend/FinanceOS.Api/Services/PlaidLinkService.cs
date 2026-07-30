using System.Text.Json;
using FinanceOS.Api.Contracts;
using FinanceOS.Api.Data;
using FinanceOS.Api.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace FinanceOS.Api.Services;

public sealed class PlaidLinkService(
    IPlaidClient plaid,
    IOptions<PlaidOptions> options,
    FinanceDbContext db,
    PlaidTokenProtector tokenProtector)
{
    private readonly PlaidOptions _options = options.Value;

    public async Task<LinkTokenResponse> CreateLinkTokenAsync(
        CancellationToken cancellationToken = default)
    {
        using var response = await plaid.PostAsync(
            "/link/token/create",
            new
            {
                user = new { client_user_id = FinanceUser.LocalUserId.ToString() },
                client_name = _options.ClientName,
                products = _options.Products,
                additional_consented_products =
                    _options.AdditionalConsentedProducts,
                country_codes = _options.CountryCodes,
                language = "en",
            },
            cancellationToken);

        return new LinkTokenResponse(
            response.RootElement.GetProperty("link_token").GetString()
            ?? throw new InvalidOperationException("Plaid did not return a link token."));
    }

    public async Task<Guid> ExchangePublicTokenAsync(
        string publicToken,
        CancellationToken cancellationToken = default)
    {
        using var exchange = await plaid.PostAsync(
            "/item/public_token/exchange",
            new { public_token = publicToken },
            cancellationToken);

        var accessToken = exchange.RootElement.GetProperty("access_token").GetString()
            ?? throw new InvalidOperationException("Plaid did not return an access token.");
        var itemId = exchange.RootElement.GetProperty("item_id").GetString()
            ?? throw new InvalidOperationException("Plaid did not return an item id.");

        using var itemResponse = await plaid.PostAsync(
            "/item/get",
            new { access_token = accessToken },
            cancellationToken);

        var institutionId = itemResponse.RootElement
            .GetProperty("item")
            .TryGetProperty("institution_id", out var institutionIdElement)
            ? institutionIdElement.GetString()
            : null;

        var institutionName = "Connected institution";
        if (!string.IsNullOrWhiteSpace(institutionId))
        {
            using var institutionResponse = await plaid.PostAsync(
                "/institutions/get_by_id",
                new
                {
                    institution_id = institutionId,
                    country_codes = _options.CountryCodes,
                },
                cancellationToken);
            institutionName = institutionResponse.RootElement
                .GetProperty("institution")
                .GetProperty("name")
                .GetString() ?? institutionName;
        }

        var institution = await db.Institutions
            .SingleOrDefaultAsync(x => x.PlaidItemId == itemId, cancellationToken);

        if (institution is null)
        {
            institution = new Institution
            {
                UserId = FinanceUser.LocalUserId,
                Name = institutionName,
                PlaidInstitutionId = institutionId,
                PlaidItemId = itemId,
                PlaidAccessToken = tokenProtector.Protect(accessToken),
            };
            db.Institutions.Add(institution);
        }
        else
        {
            institution.Name = institutionName;
            institution.PlaidAccessToken = tokenProtector.Protect(accessToken);
            institution.PlaidInstitutionId = institutionId;
        }

        await db.SaveChangesAsync(cancellationToken);
        return institution.Id;
    }
}
