using System.Globalization;
using System.Text.RegularExpressions;

namespace FinanceOS.Api.Services;

public static partial class MerchantNormalizer
{
    private static readonly (string Match, string Name)[] KnownMerchants =
    [
        ("CHIPOTLE", "Chipotle"),
        ("AMAZON", "Amazon"),
        ("WHOLE FOODS", "Whole Foods"),
        ("MICROSOFT", "Microsoft"),
        ("SPOTIFY", "Spotify"),
        ("CHATGPT", "ChatGPT"),
        ("OPENAI", "OpenAI"),
        ("UNITED AIRLINES", "United Airlines"),
        ("UBER", "Uber"),
        ("GOOGLE PHOTOS", "Google Photos"),
        ("ICLOUD", "iCloud+"),
    ];

    public static string Normalize(string? merchantName, string rawName)
    {
        var candidate = string.IsNullOrWhiteSpace(merchantName)
            ? rawName
            : merchantName;
        candidate = SquarePrefix().Replace(candidate.Trim(), string.Empty);

        var known = KnownMerchants.FirstOrDefault(x =>
            candidate.Contains(x.Match, StringComparison.OrdinalIgnoreCase));
        if (!string.IsNullOrWhiteSpace(known.Name)) return known.Name;

        candidate = StoreNumberSuffix().Replace(candidate, string.Empty).Trim();
        if (candidate.All(character =>
                !char.IsLetter(character) || char.IsUpper(character)))
        {
            candidate = CultureInfo.InvariantCulture.TextInfo.ToTitleCase(
                candidate.ToLowerInvariant());
        }

        return candidate;
    }

    [GeneratedRegex(@"^(SQ \*|TST\*|PP\*)\s*", RegexOptions.IgnoreCase)]
    private static partial Regex SquarePrefix();

    [GeneratedRegex(@"\s+(#?\d{3,}|\d{2,}-\d{2,})$")]
    private static partial Regex StoreNumberSuffix();
}
