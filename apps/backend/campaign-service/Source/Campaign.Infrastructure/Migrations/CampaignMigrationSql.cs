using System.Data;
using System.Data.Common;

namespace Tdn.Campaigns.Persistence.Migrations;

internal sealed record CampaignSqlParameter(string Name, object? Value, DbType? Type = null);

internal static class CampaignMigrationSql
{
    public static async Task<int> ExecuteAsync(
        DbConnection connection,
        string commandText,
        CancellationToken cancellationToken,
        params CampaignSqlParameter[] parameters)
    {
        await using var command = CreateCommand(connection, commandText, parameters);
        return await command.ExecuteNonQueryAsync(cancellationToken);
    }

    public static async Task<object?> ScalarAsync(
        DbConnection connection,
        string commandText,
        CancellationToken cancellationToken,
        params CampaignSqlParameter[] parameters)
    {
        await using var command = CreateCommand(connection, commandText, parameters);
        return await command.ExecuteScalarAsync(cancellationToken);
    }

    public static async Task<IReadOnlyList<T>> ReadAsync<T>(
        DbConnection connection,
        string commandText,
        Func<DbDataReader, T> read,
        CancellationToken cancellationToken,
        params CampaignSqlParameter[] parameters)
    {
        await using var command = CreateCommand(connection, commandText, parameters);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var result = new List<T>();
        while (await reader.ReadAsync(cancellationToken))
            result.Add(read(reader));
        return result;
    }

    private static DbCommand CreateCommand(
        DbConnection connection,
        string commandText,
        IReadOnlyList<CampaignSqlParameter> parameters)
    {
        if (connection.State != ConnectionState.Open)
            throw new InvalidOperationException("The campaign migration connection is not open.");

        var command = connection.CreateCommand();
        command.CommandText = commandText;
        foreach (var item in parameters)
        {
            var parameter = command.CreateParameter();
            parameter.ParameterName = item.Name;
            parameter.Value = item.Value ?? DBNull.Value;
            if (item.Type is DbType type)
                parameter.DbType = type;
            command.Parameters.Add(parameter);
        }
        return command;
    }
}
