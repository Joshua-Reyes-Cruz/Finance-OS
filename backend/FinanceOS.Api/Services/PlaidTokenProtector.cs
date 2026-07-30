using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;

namespace FinanceOS.Api.Services;

public sealed class PlaidTokenProtector(IDataProtectionProvider provider)
{
    private const string Prefix = "enc:v1:";
    private readonly IDataProtector _protector =
        provider.CreateProtector("FinanceOS.PlaidAccessToken.v1");

    public string Protect(string accessToken) =>
        accessToken.StartsWith(Prefix, StringComparison.Ordinal)
            ? accessToken
            : $"{Prefix}{_protector.Protect(accessToken)}";

    public string Unprotect(string storedToken)
    {
        if (!storedToken.StartsWith(Prefix, StringComparison.Ordinal))
        {
            // Local databases created before token protection are upgraded on
            // the next successful Link exchange without breaking existing Items.
            return storedToken;
        }

        try
        {
            return _protector.Unprotect(storedToken[Prefix.Length..]);
        }
        catch (CryptographicException exception)
        {
            throw new InvalidOperationException(
                "The encrypted Plaid token cannot be read. Reconnect this institution.",
                exception);
        }
    }
}
