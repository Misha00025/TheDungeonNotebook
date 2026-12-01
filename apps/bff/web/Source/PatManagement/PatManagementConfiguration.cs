using System.Text;

namespace Tdn.Bff.PatManagement;

public sealed record PatManagementConfiguration(bool Enabled, Uri? AccountServiceAddress, string? ApiKey)
{
    public static PatManagementConfiguration Load(IConfiguration configuration)
    {
        var section = configuration.GetSection("PatManagement");
        var addressText = section["AccountServiceUrl"];
        var directKey = section["ApiKey"];
        var keyFile = section["ApiKeyFile"];
        if (string.IsNullOrWhiteSpace(addressText) && string.IsNullOrWhiteSpace(directKey) && string.IsNullOrWhiteSpace(keyFile))
            return new(false, null, null);

        if (!string.IsNullOrWhiteSpace(directKey) && !string.IsNullOrWhiteSpace(keyFile))
            throw new InvalidOperationException("Configure only one PatManagement API key source.");
        var key = string.IsNullOrWhiteSpace(directKey)
            ? string.IsNullOrWhiteSpace(keyFile) ? null : File.ReadAllText(keyFile).TrimEnd('\r', '\n')
            : directKey;
        if (!Uri.TryCreate(addressText, UriKind.Absolute, out var address) ||
            address.Scheme is not ("http" or "https") || string.IsNullOrEmpty(address.Host) ||
            !string.IsNullOrEmpty(address.UserInfo) || !string.IsNullOrEmpty(address.Query) ||
            !string.IsNullOrEmpty(address.Fragment) || string.IsNullOrWhiteSpace(key) ||
            Encoding.UTF8.GetByteCount(key) < 32 || key.Any(char.IsControl))
            throw new InvalidOperationException("PatManagement requires a valid AccountServiceUrl and an API key of at least 32 bytes.");

        var builder = new UriBuilder(address) { Path = address.AbsolutePath.TrimEnd('/') + "/", Query = "", Fragment = "" };
        return new(true, builder.Uri, key);
    }
}
