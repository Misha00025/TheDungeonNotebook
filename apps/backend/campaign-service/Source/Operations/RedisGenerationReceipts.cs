using System.Text.Json;
using System.Text.Json.Serialization;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;

namespace Tdn.Campaigns.Operations;

public sealed class RedisGenerationReceipts(
    RedisOperationExecutor operations,
    CharacterApplicationService characters) : IGenerationReceipts
{
    private static readonly JsonSerializerOptions ReadOptions = new(CampaignJsonOptions.Web)
    {
        PropertyNameCaseInsensitive = false,
        NumberHandling = JsonNumberHandling.Strict,
        RespectRequiredConstructorParameters = true,
        RespectNullableAnnotations = true,
        AllowDuplicateProperties = false,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow
    };

    public Task<CharacterFull> ExecuteAsync(
        Tdn.Campaigns.Access.Subject subject,
        int campaignId,
        GenerateCharacter request,
        Func<Guid, Func<CancellationToken, Task>, CancellationToken, Task<CharacterFull>> publish,
        CancellationToken ct)
    {
        var fingerprint = Fingerprint(request, request.Importance);
        return operations.ExecuteAsync<CharacterFull>(
            "bestiary.characters.create",
            campaignId,
            subject,
            request.RequestId,
            fingerprint,
            publish,
            ct,
            (storedFingerprint, result, token) =>
                ReadCompletedAsync(storedFingerprint, fingerprint, result, subject, campaignId, request, token));
    }

    private async Task<CharacterFull> ReadCompletedAsync(
        string storedFingerprint,
        string fingerprint,
        JsonElement result,
        Tdn.Campaigns.Access.Subject subject,
        int campaignId,
        GenerateCharacter request,
        CancellationToken ct)
    {
        if (result.ValueKind != JsonValueKind.Object)
            throw RedisOperationExecutor.OperationUnknown(request.RequestId);

        if (result.TryGetProperty("metadata", out var metadata))
        {
            if (!string.Equals(storedFingerprint, fingerprint, StringComparison.Ordinal))
                throw RedisOperationExecutor.AlreadyPublished(request.RequestId);
            return ReadNewCharacter(result, metadata, campaignId, request, request.RequestId);
        }

        LegacyMetadata legacy;
        try
        {
            legacy = result.Deserialize<LegacyMetadata>(ReadOptions)
                ?? throw RedisOperationExecutor.OperationUnknown(request.RequestId);
        }
        catch (JsonException)
        {
            throw RedisOperationExecutor.OperationUnknown(request.RequestId);
        }

        if (legacy.Id == Guid.Empty || legacy.CampaignId != campaignId ||
            string.IsNullOrWhiteSpace(legacy.Name) ||
            !Enum.IsDefined(legacy.Importance) || legacy.MetadataRevision <= 0)
            throw RedisOperationExecutor.OperationUnknown(request.RequestId, legacy.Id);

        var legacyFingerprint = Fingerprint(request, request.Importance ?? legacy.Importance);
        if (!string.Equals(storedFingerprint, legacyFingerprint, StringComparison.Ordinal))
            throw RedisOperationExecutor.AlreadyPublished(request.RequestId);
        if (!string.Equals(legacy.Name, request.Name, StringComparison.Ordinal) ||
            request.Importance is { } importance && legacy.Importance != importance)
            throw RedisOperationExecutor.OperationUnknown(request.RequestId, legacy.Id);

        try
        {
            var current = await characters.GetAsync(subject, campaignId, legacy.Id, ct);
            return current.Metadata.Id == legacy.Id && current.Metadata.CampaignId == campaignId
                ? current
                : throw RedisOperationExecutor.OperationUnknown(request.RequestId, legacy.Id);
        }
        catch (ApplicationFailureException exception) when (exception.Category == ApplicationFailureCategory.NotFound)
        {
            throw RedisOperationExecutor.OperationUnknown(request.RequestId, legacy.Id);
        }
        catch (DomainException exception) when (exception.StatusCode == 404)
        {
            throw RedisOperationExecutor.OperationUnknown(request.RequestId, legacy.Id);
        }
    }

    private static CharacterFull ReadNewCharacter(
        JsonElement result, JsonElement metadata, int campaignId, GenerateCharacter request, Guid requestId)
    {
        if (metadata.ValueKind != JsonValueKind.Object ||
            !metadata.TryGetProperty("id", out _) ||
            !metadata.TryGetProperty("campaignId", out _) ||
            !metadata.TryGetProperty("description", out _) ||
            !metadata.TryGetProperty("importance", out _))
            throw RedisOperationExecutor.OperationUnknown(requestId);

        CharacterFull character;
        try
        {
            character = result.Deserialize<CharacterFull>(ReadOptions)
                ?? throw RedisOperationExecutor.OperationUnknown(requestId);
        }
        catch (JsonException)
        {
            throw RedisOperationExecutor.OperationUnknown(requestId);
        }

        if (character.Metadata is null || character.Metadata.Id == Guid.Empty ||
            character.Metadata.CampaignId != campaignId ||
            string.IsNullOrWhiteSpace(character.Metadata.Name) ||
            !string.Equals(character.Metadata.Name, request.Name, StringComparison.Ordinal) ||
            !Enum.IsDefined(character.Metadata.Importance) ||
            request.Importance is { } importance && character.Metadata.Importance != importance ||
            character.Permissions is null ||
            character.Data is null ||
            character.Data.BaseValues is null ||
            !ValidBaseValues(character.Data.BaseValues))
            throw RedisOperationExecutor.OperationUnknown(requestId, character.Metadata?.Id);

        return character;
    }

    private static bool ValidBaseValues(BaseValue[] values)
    {
        var keys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var value in values)
            if (value is null ||
                string.IsNullOrWhiteSpace(value.Key) ||
                !keys.Add(value.Key) ||
                value.TypeRevision <= 0 ||
                !Enum.IsDefined(value.ValueType) ||
                value.Value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
                return false;
        return true;
    }

    private static string Fingerprint(GenerateCharacter request, Importance? importance) =>
        CanonicalJsonFingerprint.Compute(JsonSerializer.SerializeToElement(new
        {
            creatureId = request.CreatureId,
            name = request.Name,
            importance = (int?)importance
        }));

    private sealed record LegacyMetadata(
        Guid Id,
        int CampaignId,
        string Name,
        Importance Importance,
        long MetadataRevision);
}
