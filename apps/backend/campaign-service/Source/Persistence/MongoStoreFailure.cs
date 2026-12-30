using MongoDB.Driver;

namespace Tdn.Campaigns.Persistence;

internal static class MongoStoreFailure
{
    internal static bool IsDependencyError(Exception error) =>
        error is MongoException or TimeoutException;
}
