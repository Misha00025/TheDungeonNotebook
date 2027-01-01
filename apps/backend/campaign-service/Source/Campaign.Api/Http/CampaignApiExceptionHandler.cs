using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Tdn.Campaigns.Campaigns;
using Tdn.Campaigns.Calendars;
using Tdn.Campaigns.Common;
using Tdn.Campaigns.Access;
using Tdn.Campaigns.Journal;
using Tdn.Campaigns.Materials;
using Tdn.Campaigns.Sheets;
using Tdn.Campaigns.Bestiary;

namespace Tdn.Campaigns.Http;

public sealed class CampaignApiExceptionHandler : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(
        HttpContext httpContext,
        Exception exception,
        CancellationToken cancellationToken)
    {
        if (exception is OperationCanceledException)
            return false;

        int status;
        string code;
        string title;
        string detail;
        switch (exception)
        {
            case GenerationOutcomeUnknownException:
                (status, code, title, detail) =
                    (503, "publication_outcome_unknown", "Service unavailable", "The character publication outcome could not be confirmed.");
                break;
            case ApplicationFailureException failure:
                (status, code, title, detail) = Map(failure);
                break;
            case CampaignSettingsStoreException settings:
                (status, code, title, detail) = settings.Unavailable
                    ? (503, settings.WriteOutcomeUnknown ? "write_outcome_unknown" : "dependency_unavailable", "Service unavailable", "Campaign settings could not be read or written.")
                    : (500, "internal_error", "Internal server error", "Campaign settings are invalid.");
                break;
            case CampaignCalendarStoreException calendar:
                (status, code, title, detail) = calendar.Unavailable
                    ? (503, calendar.WriteOutcomeUnknown ? "write_outcome_unknown" : "dependency_unavailable", "Service unavailable", "The calendar store could not be read or written.")
                    : (500, "internal_error", "Internal server error", "The stored calendar is invalid.");
                break;
            case JournalStoreException journal:
                (status, code, title, detail) = (503,
                    journal.WriteOutcomeUnknown ? "write_outcome_unknown" : "dependency_unavailable",
                    "Service unavailable",
                    "The journal SQL store is temporarily unavailable.");
                break;
            case JournalDataStoreException data:
                (status, code, title, detail) = (503,
                    data.WriteOutcomeUnknown ? "write_outcome_unknown" : "dependency_unavailable",
                    "Service unavailable",
                    "The journal Data store is temporarily unavailable.");
                break;
            case SheetStoreException sheet:
                (status, code, title, detail) = sheet.WriteOutcomeUnknown
                    ? (503, "write_outcome_unknown", "Service unavailable", "A stored request could not be confirmed.")
                    : sheet.Unavailable
                        ? (503, "dependency_unavailable", "Service unavailable", "A required data store is temporarily unavailable.")
                        : (500, "internal_error", "Internal server error", "Stored data is invalid.");
                break;
            case InvalidSubjectHeaderException invalidSubject:
                (status, code, title, detail) = (400, "invalid_subject", "Invalid request", invalidSubject.Message);
                break;
            case CampaignApiInputException input:
                (status, code, title, detail) = (400, input.Code, "Invalid request", input.Message);
                break;
            default:
                return false;
        }

        httpContext.Response.StatusCode = status;
        httpContext.Response.ContentType = "application/problem+json";
        var problem = new ProblemDetails
        {
            Status = status,
            Title = title,
            Detail = detail
        };
        problem.Extensions["code"] = code;
        if (exception is SettingOptionInUseException inUse)
        {
            problem.Extensions["key"] = inUse.Key;
            problem.Extensions["usageCount"] = inUse.UsageCount;
        }
        if (exception is GenerationOutcomeUnknownException generation)
            problem.Extensions["resourceId"] = generation.CharacterId;
        await httpContext.Response.WriteAsJsonAsync(
            problem,
            options: null,
            contentType: "application/problem+json",
            cancellationToken: cancellationToken);
        return true;
    }

    private static (int Status, string Code, string Title, string Detail) Map(ApplicationFailureException failure) =>
        failure.Category switch
        {
            ApplicationFailureCategory.Unauthenticated => (401, failure.Code, "Unauthorized", failure.Message),
            ApplicationFailureCategory.Forbidden => (403, failure.Code, "Forbidden", failure.Message),
            ApplicationFailureCategory.NotFound => (404, failure.Code, "Not found", failure.Message),
            ApplicationFailureCategory.InvalidInput => (400, failure.Code, "Invalid request", failure.Message),
            ApplicationFailureCategory.Conflict => (409, failure.Code, "Conflict", failure.Message),
            _ => (500, "internal_error", "Internal server error", "The request could not be completed.")
        };
}
