using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Mvc;
using Tdn.Accounts.Configuration;
using Tdn.Accounts.Persistence;
using Tdn.Accounts.Security;

namespace Tdn.Accounts.Controllers;

public sealed record CreatePatRequest(string? Name, int? CampaignId, string[]? Permissions);
public sealed record UpdatePatRequest(string[]? Permissions);

[ApiController]
public sealed class PatManagementController(
    PatService pats,
    AuthenticationService authentication,
    IAccountStore accounts,
    PatManagementKey managementKey) : ControllerBase
{
    [HttpGet("/internal/account/pats")]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var accountId = await AuthenticateOwner(ct);
        if (accountId.Result is not null) return accountId.Result;
        try { return Ok(await pats.ListAsync(accountId.Id!.Value, ct)); }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch { return Unavailable(); }
    }

    [HttpPost("/internal/account/pats")]
    public async Task<IActionResult> Create([FromBody] CreatePatRequest request, CancellationToken ct)
    {
        var accountId = await AuthenticateOwner(ct);
        if (accountId.Result is not null) return accountId.Result;
        if (request is null || string.IsNullOrWhiteSpace(request.Name) || request.CampaignId is <= 0 ||
            !PatService.TryNormalizePermissions(request.Permissions, out _)) return BadRequest();
        try
        {
            var created = await pats.CreateAsync(accountId.Id!.Value, request.Name, request.CampaignId, request.Permissions!, ct);
            return StatusCode(201, created);
        }
        catch (ArgumentException) { return BadRequest(); }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch { return Unavailable(); }
    }

    [HttpPut("/internal/account/pats/{id:guid}")]
    public async Task<IActionResult> ReplacePermissions(Guid id, [FromBody] UpdatePatRequest request, CancellationToken ct)
    {
        var accountId = await AuthenticateOwner(ct);
        if (accountId.Result is not null) return accountId.Result;
        if (request is null || !PatService.TryNormalizePermissions(request.Permissions, out _)) return BadRequest();
        try
        {
            return await pats.ReplacePermissionsAsync(accountId.Id!.Value, id, request.Permissions!, ct) ? NoContent() : NotFound();
        }
        catch (ArgumentException) { return BadRequest(); }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch { return Unavailable(); }
    }

    [HttpDelete("/internal/account/pats/{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        var accountId = await AuthenticateOwner(ct);
        if (accountId.Result is not null) return accountId.Result;
        try { await pats.RevokeAsync(accountId.Id!.Value, id, ct); return NoContent(); }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch { return Unavailable(); }
    }

    private async Task<(int? Id, IActionResult? Result)> AuthenticateOwner(CancellationToken ct)
    {
        Response.Headers.CacheControl = "no-store";
        if (managementKey.Value is null) return (null, Unavailable());
        var supplied = Encoding.UTF8.GetBytes(Request.Headers["X-Pat-Management-Key"].ToString());
        var expected = Encoding.UTF8.GetBytes(managementKey.Value);
        if (supplied.Length != expected.Length || !CryptographicOperations.FixedTimeEquals(supplied, expected))
            return (null, Unauthorized());
        var header = Request.Headers.Authorization.ToString();
        if (!header.StartsWith("Bearer ", StringComparison.Ordinal) || header.Length <= 7 || header[7..].Contains(' ') || header[7..].Length > 16384)
            return (null, Unauthorized());
        try
        {
            var result = await authentication.ValidateAsync(header[7..], ct);
            if (result.Status == TokenValidationStatus.InsufficientScope) return (null, StatusCode(403));
            if (result.Status != TokenValidationStatus.Valid || result.Identity is null || result.Group is not null)
                return (null, Unauthorized());
            return (await accounts.ResolveOrCreateAsync(result.Identity, ct), null);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
        catch { return (null, Unavailable()); }
    }

    private ObjectResult Unavailable() => StatusCode(503, new { error = "dependency_unavailable" });
}
