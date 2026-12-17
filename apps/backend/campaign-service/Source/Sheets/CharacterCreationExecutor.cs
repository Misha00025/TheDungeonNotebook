using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;
using StackExchange.Redis;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Configuration;
using Tdn.Campaigns.Operations;

namespace Tdn.Campaigns.Sheets;

public sealed class CharacterCreationExecutor(
    Lazy<IConnectionMultiplexer> redis,
    IOptions<CharacterCreationOptions> options,
    SheetService sheets)
{
    private const string OperationScope = "characters.create";
    private readonly RedisOperationExecutor operations = new(redis, options);

    public async Task<CharacterMetadataDto> CreateAsync(Subject? subject, int campaignId, CharacterCreateRequest request, CancellationToken cancellationToken)
    {
        var command = await sheets.PrepareCharacterCreationAsync(subject, campaignId, request, cancellationToken);
        var acceptedSubject = await sheets.RequireAdminSubjectAsync(subject, campaignId, cancellationToken);
        var fingerprint = Fingerprint(command);
        return await ExecuteAsync(
            OperationScope,
            campaignId,
            acceptedSubject,
            command.RequestId,
            fingerprint,
            (resourceId, ensureLeaseAsync, token) =>
                sheets.PublishCharacterCreationAsync(campaignId, command, resourceId, ensureLeaseAsync, token),
            cancellationToken);
    }

    internal Task<CharacterMetadataDto> ExecuteAsync(
        string scope,
        int campaignId,
        Subject subject,
        Guid requestId,
        string fingerprint,
        Func<Guid, Func<CancellationToken, Task>, CancellationToken, Task<CharacterMetadataDto>> publishAsync,
        CancellationToken cancellationToken) =>
        operations.ExecuteAsync(scope, campaignId, subject, requestId, fingerprint, publishAsync, cancellationToken);

    private static string Fingerprint(CharacterCreationCommand command)
    {
        var canonical = JsonSerializer.Serialize(new { command.Name, Importance = (int)command.Importance });
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(canonical)));
    }
}
