using Tdn.Campaigns.Access;
using Tdn.Campaigns.Bestiary;
using Tdn.Campaigns.Characters;
using Tdn.Campaigns.Common;

namespace Tdn.Campaigns.Sheets;

public enum SheetOwner
{
    Character,
    Creature
}

public sealed class SheetEditingService(
    ICharacterAccess characters,
    ICharacterStore characterStore,
    ICreatureAccess creatures,
    ICreatureStore creatureStore,
    ITemplateReader templates,
    ISheetDataStore data,
    IMarkdownFiles files)
{
    private readonly MarkdownDocuments documents = new(files);

    public async Task PatchFieldsAsync(
        Subject? subject,
        int campaignId,
        SheetOwner owner,
        Guid id,
        IReadOnlyList<FieldChange> changes,
        CancellationToken cancellationToken)
    {
        await RequireOwnerAsync(subject, campaignId, owner, id, true, cancellationToken);
        await WithOwnerLockAsync(campaignId, owner, id, true, async ct =>
        {
            await RequireOwnerAsync(subject, campaignId, owner, id, true, ct);
            if (changes.Count == 0)
                return true;

            var template = await templates.GetTemplateAsync(campaignId, ct);
            PreparedFieldChange[] prepared;
            if (owner == SheetOwner.Character)
            {
                prepared = NamedResourceRules.ValidateDomain(
                    () => SheetFields.PrepareCharacterChanges(template, changes));
            }
            else if (owner == SheetOwner.Creature)
            {
                var creature = await data.GetCreatureAsync(id, ct);
                prepared = NamedResourceRules.ValidateDomain(
                    () => SheetFields.PrepareCreatureChanges(template, creature, changes));
            }
            else
            {
                throw InvalidOwner(owner);
            }
            if (owner == SheetOwner.Character)
                await data.ChangeCharacterAsync(id, prepared, ct);
            else
                await data.ChangeCreatureAsync(id, prepared, ct);
            return true;
        }, cancellationToken);
    }

    public async Task<byte[]> GetDocumentAsync(
        Subject? subject,
        int campaignId,
        SheetOwner owner,
        Guid id,
        CancellationToken cancellationToken)
    {
        var page = Page(campaignId, owner, id);
        return await documents.GetAsync(
            page,
            ct => RequireOwnerAsync(subject, campaignId, owner, id, false, ct),
            cancellationToken);
    }

    public async Task PutDocumentAsync(
        Subject? subject,
        int campaignId,
        SheetOwner owner,
        Guid id,
        byte[] content,
        CancellationToken cancellationToken)
    {
        await documents.PutAsync(
            Page(campaignId, owner, id),
            content,
            ct => RequireOwnerAsync(subject, campaignId, owner, id, true, ct),
            async (action, ct) =>
            {
                await WithOwnerLockAsync(campaignId, owner, id, false, async lockCt =>
                {
                    await action(lockCt);
                    return true;
                }, ct);
            },
            cancellationToken);
    }

    private Task<TResult> WithOwnerLockAsync<TResult>(
        int campaignId,
        SheetOwner owner,
        Guid id,
        bool lockTemplate,
        Func<CancellationToken, Task<TResult>> operation,
        CancellationToken ct) =>
        owner switch
        {
            SheetOwner.Character => characterStore.WithCharacterLockAsync(
                campaignId, id, lockTemplate, operation, ct),
            SheetOwner.Creature => creatureStore.WithCreatureLockAsync(
                campaignId, id, lockTemplate, operation, ct),
            _ => throw InvalidOwner(owner)
        };

    private Task RequireOwnerAsync(
        Subject? subject,
        int campaignId,
        SheetOwner owner,
        Guid id,
        bool write,
        CancellationToken ct) =>
        owner switch
        {
            SheetOwner.Character => characters.RequireAsync(subject, campaignId, id, write, ct),
            SheetOwner.Creature => creatures.RequireAsync(subject, campaignId, id, ct),
            _ => throw InvalidOwner(owner)
        };

    private static MarkdownPage Page(int campaignId, SheetOwner owner, Guid id) =>
        new(campaignId, id, owner switch
        {
            SheetOwner.Character => MarkdownOwner.Character,
            SheetOwner.Creature => MarkdownOwner.Creature,
            _ => throw InvalidOwner(owner)
        });

    private static ArgumentOutOfRangeException InvalidOwner(SheetOwner owner) =>
        new(nameof(owner), owner, "Unknown sheet owner.");
}
