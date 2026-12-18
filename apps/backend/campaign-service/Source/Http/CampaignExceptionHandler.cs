using System.Data.Common;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Persistence;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Journal;

namespace Tdn.Campaigns.Http;

public sealed class CampaignExceptionHandler : IExceptionHandler
{
    private readonly ILogger<CampaignExceptionHandler>? _logger;

    public CampaignExceptionHandler(ILogger<CampaignExceptionHandler>? logger = null)
    {
        _logger = logger;
    }

    public async ValueTask<bool> TryHandleAsync(HttpContext httpContext, Exception exception, CancellationToken cancellationToken)
    {
        if (exception is OperationCanceledException && httpContext.RequestAborted.IsCancellationRequested)
            return false;

        var (status, code, title, message, resourceId, requestId) = exception switch
        {
            DomainException domain => (domain.StatusCode, domain.Code, domain.Message, domain.Message, domain.ResourceId, domain.RequestId),
            JournalDeadlineConflictException => (409, "journal_deadline_conflict", "Calendar change blocked", "The proposed calendar would invalidate a deadline.", (object?)null, (Guid?)null),
            CampaignStoreException store => (503, store.WriteOutcomeUnknown ? "write_outcome_unknown" : "dependency_unavailable", "Service unavailable", "The campaign store is temporarily unavailable.", (object?)null, (Guid?)null),
            DbUpdateException => (503, "write_outcome_unknown", "Service unavailable", "The write outcome could not be confirmed.", (object?)null, (Guid?)null),
            DbException => (503, "dependency_unavailable", "Service unavailable", "The campaign store is temporarily unavailable.", (object?)null, (Guid?)null),
            ContentStoreException content => (503, content.WriteOutcomeUnknown ? "content_write_outcome_unknown" : "dependency_unavailable", "Service unavailable", "The content store is temporarily unavailable.", (object?)null, (Guid?)null),
            MongoDB.Driver.MongoException => (503, "dependency_unavailable", "Service unavailable", "The content store is temporarily unavailable.", (object?)null, (Guid?)null),
            _ => (500, "internal_error", "Internal server error", "The request could not be completed.", (object?)null, (Guid?)null)
        };

        if (status == 500)
            _logger?.LogError(exception, "Unhandled exception for {HttpMethod} {Path}", httpContext.Request.Method, httpContext.Request.Path);

        httpContext.Response.StatusCode = status;
        httpContext.Response.ContentType = "application/problem+json";
        var problem = new ProblemDetails { Status = status, Title = title, Detail = message };
        problem.Extensions["code"] = code;
        if (resourceId is not null)
            problem.Extensions["resourceId"] = resourceId;
        if (requestId is not null)
            problem.Extensions["requestId"] = requestId;
        if (exception is JournalDeadlineConflictException deadlineConflict)
            problem.Extensions["blockers"] = deadlineConflict.Blockers;
        await httpContext.Response.WriteAsJsonAsync(problem, options: null, contentType: "application/problem+json", cancellationToken: cancellationToken);
        return true;
    }
}
